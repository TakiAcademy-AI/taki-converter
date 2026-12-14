/* Công cụ PDF (D22–D25, D28, D35, D46, D48) và trang tuyến chi tiết (D12, D13, D16, D17, D47). */
"use strict";

/* Chọn tệp nguồn cho trang công cụ: ưu tiên tệp đang chọn trong lô có định dạng phù hợp. */
function sourceFile(fmts) {
  const ok = (f) => fmts.includes(f.format) && !["corrupt", "unsupported", "missing"].includes(f.status);
  const sel = state.files.find(f => f.path === state.sel);
  return sel && ok(sel) ? sel : state.files.find(ok);
}
async function pickSource(c, fmts, title) {
  c.innerHTML += `<div class="card empty"><span class="ico">${ic("file")}</span><h3>Chọn tệp ${esc(fmts.map(f => f.toUpperCase()).join(", "))}</h3><p>${esc(title)}</p><button class="btn pri" id="ps-pick">${ic("plus")}Chọn tệp</button></div>`;
  $("#ps-pick").onclick = async () => { const p = await pickPaths({dirs: false, title: "Chọn tệp nguồn"}); if (!p) return; await addPaths(p); const f = state.files.find(x => p.includes(x.path)); if (f) state.sel = f.path; render(); };
}
async function runSteps(files, steps, name, extra = {}) {
  const r = await guard(() => api("/jobs", {method: "POST", body: {files: files.map(f => ({path: f.path, root: f.root, rel: f.rel})),
    config: {steps, output: state.output, ...extra}, passwords: state.passwords, name}}));
  if (r) location.hash = "#/job/" + r.id;
  return r;
}
const fileSub = (f) => `${esc(f.name)}`;
const pdfInfo = (f) => api("/preview/info?" + qs({path: f.path, password: state.passwords[f.path]}));
const paperImg = (path, page = 1, w = 760, extra = "") => `<img class="paper doc-img" style="width:100%" loading="lazy" alt="Trang ${page}" src="${url("/preview/thumb", {path, page, w, password: state.passwords[path]})}" ${extra}>`;

/* ---------------- Công cụ PDF (trung tâm) */
route("pdf", async (tool, arg) => {
  if (tool && PDF_TOOLS[tool]) return PDF_TOOLS[tool](arg);
  const c = page({nav: "pdf", crumb: ["Công cụ PDF"]});
  const tools = [["organize", "layers", "Tổ chức và gộp PDF", "Kéo sắp xếp trang, xoay, bỏ, chèn trang trắng, gộp nhiều tài liệu"], ["split", "copy", "Tách hoặc trích trang", "Theo bookmark, khoảng trang, mỗi N trang, lẻ/chẵn"],
    ["bookmarks", "list", "Mục lục và bookmark", "Tạo điều hướng trong PDF gộp"], ["compress", "down", "Nén PDF", "Email · Màn hình · Bản in hoặc dung lượng mục tiêu"],
    ["ws:pdf.watermark", "pencil", "Watermark và số trang", "Chữ hoặc logo, độ mờ, vị trí, đánh số trang"], ["ws:pdf.redact", "erase", "Che dữ liệu", "Che có kiểm chứng lớp chữ, metadata, ảnh xem trước"],
    ["protect", "lock", "Bảo vệ PDF", "Mật khẩu mở tệp, kiểm chữ ký số"], ["extract", "image", "Trích nội dung PDF", "Ảnh, văn bản, bookmark, tệp đính kèm"],
    ["ws:pdf.to_docx", "doc", "PDF → Word / văn bản / ảnh", "Giữ bố cục hoặc ưu tiên chỉnh sửa"], ["pdfa", "target", "PDF/A và xác thực", "Tạo và kiểm định lưu trữ"], ["metadata", "sliders", "Chỉnh metadata", "Sửa, giữ hoặc xóa trường thông tin"]];
  c.innerHTML = ph("Công cụ PDF", "Tệp gốc luôn được giữ nguyên; bản xuất được ghi tạm, kiểm định rồi mới lưu.") + `<div class="grid g3">${tools.map(([k, i, t, s]) =>
    `<div class="card"><div class="row" style="margin-bottom:10px"><span class="ico">${ic(i)}</span><b style="font-size:15px">${t}</b></div><p class="muted" style="margin:0 0 14px">${s}</p><button class="btn soft" data-t="${k}">${ic("arrow")}Mở</button></div>`).join("")}</div>`;
  $$("[data-t]", c).forEach(b => b.onclick = async () => { const t = b.dataset.t;
    if (t.startsWith("ws:")) { const op = t.slice(3); if (!sourceFile(["pdf"])) { const p = await pickPaths({dirs: false, title: "Chọn PDF"}); if (!p) return; await addPaths(p); }
      const f = sourceFile(["pdf"]); if (f) state.sel = f.path; state.pipelines = [[{op, options: {}}]]; state.scope = "all"; location.hash = "#/workspace"; }
    else location.hash = "#/pdf/" + t; });
});
const PDF_TOOLS = {};

/* D22 · Tổ chức và gộp PDF (và D22-signed) */
PDF_TOOLS.organize = async () => {
  const c = page({nav: "pdf", crumb: ["Tổ chức và gộp PDF"]});
  const srcs = state.orgSrc = (state.orgSrc || state.files.filter(f => ["pdf", "docx", "doc", "odt", "rtf", "png", "jpg", "tiff", "xlsx", "pptx", "md", "txt", "html"].includes(f.format) && !["corrupt", "unsupported", "needs_password"].includes(fileStatus(f))).map(f => f.path))
    .filter(p => state.files.find(f => f.path === p));
  if (!srcs.length) { c.innerHTML = ph("Tổ chức và gộp PDF", "Kéo sắp xếp các trang trước khi xuất."); return pickSource(c, ["pdf", "docx", "png"], "Thêm tài liệu cần tổ chức hoặc gộp."); }
  c.innerHTML = ph("Tổ chức và gộp PDF", "Kéo sắp xếp các trang trước khi xuất.") + `<div class="card empty"><p>Đang đọc số trang…</p></div>`;
  const info = {};
  for (const p of srcs) { const f = state.files.find(x => x.path === p); const inf = await pdfInfo(f).catch(() => ({}));
    info[p] = {f, n: f.format === "pdf" ? (inf.pages || []).length || 1 : ["png", "jpg"].includes(f.format) ? 1 : f.format === "tiff" ? ((inf.image || {}).frames || 1) : (inf.pdf_pages || (f.units || {}).count || 1), signed: !!(f.pdf && f.pdf.signed)}; }
  if (!state.org || state.org.key !== srcs.join("|")) {
    state.org = {key: srcs.join("|"), name: (srcs.length > 1 ? stem(srcs[0]) + "_gop" : stem(srcs[0]) + "_to-chuc") + ".pdf", bookmarks: srcs.length > 1, pages: []};
    srcs.forEach(p => { for (let i = 1; i <= info[p].n; i++) state.org.pages.push({src: p, page: i, rot: 0, sel: false}); });
  }
  const org = state.org; let dragI = null;
  const draw = () => {
    const order = [...new Set(org.pages.map(x => x.src))];
    const cap = (pg) => `${(info[pg.src].f.format || "").toUpperCase()} · ${esc(stem(pg.src).slice(0, 18))}${info[pg.src].n > 1 ? " · Trang " + pg.page : ""}`;
    c.innerHTML = ph("Tổ chức và gộp PDF", "Kéo sắp xếp các trang trước khi xuất.") +
      `<div class="row" style="margin-bottom:16px"><button class="btn lg" id="og-add">${ic("plus")}Thêm tài liệu</button><button class="btn lg" id="og-rot">${ic("rotate")}Xoay trang</button><button class="btn lg" id="og-del">${ic("erase")}Bỏ trang</button>
       <button class="btn lg" id="og-blank">${ic("doc")}Chèn trang trắng</button><span class="sp"></span><button class="btn soft lg" id="og-bm" aria-pressed="${org.bookmarks}">${ic("ext")}${org.bookmarks ? "Đã bật bookmark" : "Tạo bookmark"}</button></div>
      <div class="thumbs reorder" id="og-thumbs" style="grid-template-columns:repeat(auto-fill,minmax(232px,1fr));margin-bottom:18px">${org.pages.slice(0, 120).map((pg, i) => `<figure class="th ${pg.sel ? "sel" : ""}" data-i="${i}" style="margin:0" title="Kéo để đổi thứ tự · bấm để chọn">
        ${pg.blank ? `<div style="aspect-ratio:.72;background:#fff;border:1px dashed var(--line)"></div>` : `<img alt="${cap(pg)}" loading="lazy" draggable="false" style="transform:rotate(${pg.rot}deg)" src="${url("/preview/thumb", {path: pg.src, page: pg.page, w: 440, password: state.passwords[pg.src]})}">`}
        <div class="cap">${pg.blank ? "Trang trắng" : cap(pg)}${pg.rot ? ` · ${pg.rot}°` : ""}</div></figure>`).join("")}</div>
      <div class="grid g-main" style="align-items:start"><div class="card" style="padding-bottom:8px"><h2>Thứ tự xuất</h2>${order.map((p, k) => { const cnt = org.pages.filter(x => x.src === p).length;
        return `<div class="li" draggable="true" data-src="${esc(p)}"><span class="ico">${ic(["png", "jpg", "tiff"].includes(info[p].f.format) ? "image" : "doc")}</span><div class="t"><b>${esc(stem(p))}</b><small>${cnt} trang · ${esc((info[p].f.format || "").toUpperCase())}</small></div>
        <button class="icon-btn plain" data-mv="${k}|-1" aria-label="Lên">${ic("up")}</button><button class="icon-btn plain" data-mv="${k}|1" aria-label="Xuống">${ic("down")}</button></div>`; }).join("")}</div>
      <div class="card"><h2>Thông tin bản gộp</h2>${fInput("name", "Tên PDF", org.name)}${fPath("dir", "Thư mục đầu ra", state.output.dir)}
        ${Object.values(info).some(x => x.signed) ? alertBox("Có PDF mang chữ ký số — bản xuất mới có thể làm mất hiệu lực chữ ký.", "warn") : ""}
        <button class="btn pri" id="og-go">${ic("batch")}${order.length > 1 ? "Gộp PDF" : "Xuất PDF đã sắp xếp"}</button></div></div>`;
    bindPaths(c, (k, v) => { state.output = {...state.output, dir: v, mode: "folder"}; });
    $("[data-k=name]", c).onchange = (e) => org.name = e.target.value;
    // BUG-1467: kéo thẻ trang bằng pointer events. Trước dùng HTML5 drag-and-drop (draggable/ondrop) — chạy ở Chrome nhưng
    // cửa sổ ứng dụng (pywebview/WebKitGTK) không đổi được thứ tự: dragstart không setData, ảnh trong thẻ bị kéo thay thẻ.
    let justDragged = false;
    $$("#og-thumbs .th", c).forEach(t => { t.onclick = () => { if (justDragged) return; org.pages[+t.dataset.i].sel = !org.pages[+t.dataset.i].sel; draw(); };
      t.onpointerdown = (e) => { if (e.button !== 0) return; dragI = +t.dataset.i; const x0 = e.clientX, y0 = e.clientY; let moving = false, drop = null;
        const clear = () => $$("#og-thumbs .drop-before, #og-thumbs .drop-after", c).forEach(x => x.classList.remove("drop-before", "drop-after"));
        const mv = (ev) => { if (!moving && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
          if (!moving) { moving = true; t.classList.add("drag-src"); }
          clear(); drop = null; const over = document.elementFromPoint(ev.clientX, ev.clientY); const tg = over && over.closest("#og-thumbs .th");
          if (tg && tg !== t) { const r = tg.getBoundingClientRect(); const after = ev.clientX > r.left + r.width / 2; tg.classList.add(after ? "drop-after" : "drop-before"); drop = +tg.dataset.i + (after ? 1 : 0); } };
        const up = () => { document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); document.removeEventListener("pointercancel", up);
          t.classList.remove("drag-src"); clear(); if (!moving) return;
          justDragged = true; setTimeout(() => { justDragged = false; }, 0);
          if (drop === null) return; let to = drop > dragI ? drop - 1 : drop; if (to === dragI) return;
          const [m] = org.pages.splice(dragI, 1); org.pages.splice(to, 0, m); draw(); };
        document.addEventListener("pointermove", mv); document.addEventListener("pointerup", up); document.addEventListener("pointercancel", up); }; });
    $$("[data-mv]", c).forEach(b => b.onclick = () => { const [k, d] = b.dataset.mv.split("|").map(Number); const ord = [...new Set(org.pages.map(x => x.src))]; const j = k + d; if (j < 0 || j >= ord.length) return;
      [ord[k], ord[j]] = [ord[j], ord[k]]; org.pages = ord.flatMap(s => org.pages.filter(x => x.src === s)); draw(); });
    const sel = () => org.pages.filter(x => x.sel);
    $("#og-rot").onclick = () => { if (!sel().length) return toast("Chọn trang trước", true); sel().forEach(x => x.rot = (x.rot + 90) % 360); draw(); };
    $("#og-del").onclick = () => { if (!sel().length) return toast("Chọn trang trước", true); org.pages = org.pages.filter(x => !x.sel); draw(); };
    $("#og-blank").onclick = () => { const i = org.pages.findIndex(x => x.sel); org.pages.splice(i < 0 ? org.pages.length : i + 1, 0, {blank: true, src: (org.pages[Math.max(i, 0)] || {}).src || srcs[0], rot: 0}); draw(); };
    $("#og-bm").onclick = () => { org.bookmarks = !org.bookmarks; draw(); };
    $("#og-add").onclick = async () => { const p = await pickPaths({title: "Thêm tài liệu"}); if (!p) return; await addPaths(p); state.orgSrc = [...srcs, ...p.filter(x => state.files.find(f => f.path === x))]; state.org = null; PDF_TOOLS.organize(); };
    $("#og-go").onclick = () => runOrganize(info);
  };
  draw();
};
async function runOrganize(info) {
  const org = state.org; const order = [...new Set(org.pages.filter(x => !x.blank).map(x => x.src))];
  if (Object.values(info).some(x => x.signed) && !(await signedDialog())) return;
  // vị trí trang toàn cục sau khi gộp theo thứ tự nguồn
  const start = {}; let acc = 0; order.forEach(s => { start[s] = acc; acc += info[s].n; });
  const natural = order.flatMap(s => [...Array(info[s].n).keys()].map(i => ({src: s, page: i + 1})));
  const changed = org.pages.length !== natural.length || org.pages.some((x, i) => x.blank || x.rot || x.src !== natural[i].src || x.page !== natural[i].page);
  const steps = [];
  const files = order.map(p => info[p].f);
  if (order.length > 1) steps.push({op: "pdf.merge", options: {output_name: org.name.replace(/\.pdf$/i, ""), bookmarks: org.bookmarks && !changed}});
  if (changed) {
    steps.push({op: "pdf.organize", options: {operations: [{op: "compose", pages: org.pages.map(x => x.blank ? {blank: true} : {src: start[x.src] + x.page, rot: x.rot})}]}});
    if (org.bookmarks && order.length > 1) { const toc = []; org.pages.forEach((x, i) => { if (!x.blank && !toc.find(t => t.src === x.src)) toc.push({src: x.src, level: 1, title: stem(x.src), page: i + 1}); });
      steps.push({op: "pdf.bookmarks", options: {toc: toc.map(({level, title, page}) => ({level, title, page})), auto: false}}); }
  }
  if (!steps.length) steps.push({op: "auto.to_pdf", options: {}});
  if (order.length === 1 && info[order[0]].f.format !== "pdf") steps.unshift({op: "auto.to_pdf", options: {}});
  const out = {...state.output, template: org.name.replace(/\.pdf$/i, "") + ".{format}"};
  const r = await guard(() => api("/jobs", {method: "POST", body: {files: files.map(f => ({path: f.path, root: f.root})), config: {steps, output: out}, passwords: state.passwords, name: "Gộp PDF · " + org.name}}));
  if (r) location.hash = "#/job/" + r.id;
}

/* D23 · Tách hoặc trích trang */
PDF_TOOLS.split = async () => {
  const c = page({nav: "pdf", crumb: ["Tách hoặc trích trang"]});
  const f = sourceFile(["pdf"]); if (!f) { c.innerHTML = ph("Tách hoặc trích trang", "Chọn PDF cần tách."); return pickSource(c, ["pdf"], "Tách theo bookmark, khoảng trang, số trang hoặc lẻ/chẵn."); }
  const inf = await pdfInfo(f); const n = (inf.pages || []).length; const toc = (inf.toc || []).filter(t => t[0] === 1 && t[2] > 0);
  const s = state.splitCfg = state.splitCfg || {mode: toc.length ? "bookmarks" : "ranges", ranges: "", every: 1, tpl: "{index:02}_{name}.pdf"};
  const plan = () => { const out = [];
    if (s.mode === "bookmarks") toc.forEach((t, i) => out.push({name: s.tpl.replace(/\{index(?::0?(\d+))?\}/, (_, d) => String(i + 1).padStart(+(d || 1), "0")).replace("{name}", t[1]).replace("{title}", t[1]), a: t[2], b: i + 1 < toc.length ? toc[i + 1][2] - 1 : n, src: "Bookmark"}));
    else if (s.mode === "every") for (let i = 1, k = 1; i <= n; i += +s.every || 1, k++) out.push({name: s.tpl.replace(/\{index(?::0?(\d+))?\}/, (_, d) => String(k).padStart(+(d || 1), "0")).replace(/\{(name|title)\}/g, stem(f.name)), a: i, b: Math.min(n, i + (+s.every || 1) - 1), src: `Mỗi ${s.every} trang`});
    else if (s.mode === "odd_even") out.push({name: stem(f.name) + "_trang-le.pdf", a: 1, b: n, src: "Trang lẻ"}, {name: stem(f.name) + "_trang-chan.pdf", a: 2, b: n, src: "Trang chẵn"});
    else String(s.ranges).split(/[;\n]/).filter(x => x.trim()).forEach((r, i) => { const [a, b] = r.split("-").map(x => parseInt(x)); out.push({name: s.tpl.replace(/\{index(?::0?(\d+))?\}/, (_, d) => String(i + 1).padStart(+(d || 1), "0")).replace(/\{(name|title)\}/g, stem(f.name)), a: a || 1, b: b || a || n, src: "Khoảng trang"}); });
    // ký tự cấm trong tên tệp được server thay bằng _ (core/naming.py FORBIDDEN) — xem trước thay giống để tên khớp tệp ra
    return out.map(o => { const nm = o.name.replace(/\.pdf$/i, "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_"); return {...o, name: nm + ".pdf"}; }); };
  const nums = ["Không", "Một", "Hai", "Ba", "Bốn", "Năm", "Sáu", "Bảy", "Tám", "Chín", "Mười"];
  const draw = () => { const p = plan();
    c.innerHTML = ph("Tách hoặc trích trang", fileSub(f), `<button class="btn pri" id="sp-go" ${p.length ? "" : "disabled"}>${ic("arrow")}Tách PDF</button>`) + `<div class="grid g2" style="align-items:start">
      <div class="card"><h2>Quy tắc tách</h2>${fSelect("mode", "Cách tách", [["bookmarks", "Theo bookmark" + (toc.length ? "" : " (tệp không có bookmark)")], ["ranges", "Khoảng trang"], ["every", "Mỗi N trang"], ["odd_even", "Trang lẻ/chẵn"]], s.mode)}
        <div class="pills">${[["ranges", "Khoảng trang"], ["every", "Mỗi N trang"], ["odd_even", "Trang lẻ/chẵn"], ["bookmarks", "Theo bookmark"]].filter(([k]) => k !== s.mode).map(([k, l]) => `<button class="pill tab" data-m="${k}">${l}</button>`).join("")}</div>
        ${s.mode === "ranges" ? fInput("ranges", "Khoảng (cách nhau bằng ;)", s.ranges, "text", 'placeholder="vd 1-12; 13-14; 15-18"') : s.mode === "every" ? fInput("every", "Số trang mỗi tệp", s.every, "number") : ""}
        ${s.mode !== "odd_even" ? fInput("tpl", "Mẫu tên", s.tpl) : ""}${fPath("dir", "Thư mục đầu ra", state.output.dir)}</div>
      <div class="card"><h2>${p.length <= 10 ? nums[p.length] : p.length} tệp sẽ được tạo</h2>${p.length ? `<div class="tbl inner dense"><table><thead><tr><th>Đầu ra dự kiến</th><th>Từ trang</th><th>Đến trang</th><th>Nguồn tách</th></tr></thead><tbody>${p.slice(0, 50).map(o => `<tr><td class="b">${esc(o.name)}</td><td>${o.a}</td><td>${o.b}</td><td>${esc(o.src)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Nhập quy tắc tách để xem trước.</p>`}</div></div>`;
    bindPaths(c, (k, v) => { state.output = {...state.output, dir: v, mode: "folder"}; });
    $$("[data-k]", c).forEach(x => x.onchange = () => { s[x.dataset.k] = x.value; draw(); });
    $$("[data-m]", c).forEach(b => b.onclick = () => { s.mode = b.dataset.m; draw(); });
    $("#sp-go").onclick = () => runSteps([f], [{op: "pdf.split", options: {mode: s.mode, ranges: s.ranges, every: +s.every || 1, level: 1, name_template: s.mode === "odd_even" ? "" : s.tpl}}], "Tách PDF · " + f.name);
  };
  draw();
};

/* D24 · Mục lục và bookmark */
PDF_TOOLS.bookmarks = async () => {
  const c = page({nav: "pdf", crumb: ["Mục lục và bookmark"]});
  const f = sourceFile(["pdf"]); if (!f) { c.innerHTML = ph("Mục lục và bookmark", "Tạo điều hướng trong PDF gộp."); return pickSource(c, ["pdf"], "Chọn PDF (thường là bản gộp) để tạo mục lục."); }
  const inf = await pdfInfo(f); const n = (inf.pages || []).length;
  let toc = state.bmEdit && state.bmEdit.path === f.path ? state.bmEdit.toc : (inf.toc || []).map(([level, title, pg]) => ({level, title, page: pg}));
  state.bmEdit = {path: f.path, toc}; let sel = 0;
  const draw = () => {
    c.innerHTML = ph("Mục lục và bookmark", "Tạo điều hướng trong PDF gộp.", `<button class="btn pri" id="bm-save" ${toc.length ? "" : "disabled"}>${ic("check")}Lưu mục lục</button>`) + `<div class="grid g2" style="align-items:start">
      <div class="card"><h2>Cấu trúc bookmark</h2><div class="tree" style="margin-bottom:14px"><div>${ic("doc")}${esc(stem(f.name))}</div>${toc.map((t, i) => `<div style="padding-left:${t.level * 18}px;cursor:pointer;${i === sel ? "font-weight:700" : ""}" data-i="${i}">${ic("grid")}${String(i + 1).padStart(2, "0")} · ${esc(t.title)} → trang ${t.page}</div>`).join("") || `<div class="muted">Chưa có mục nào.</div>`}</div>
        <div class="row"><button class="btn" id="bm-auto">${ic("rotate")}Tự tạo từ nguồn</button><button class="btn" id="bm-ren" ${toc.length ? "" : "disabled"}>${ic("pencil")}Đổi tên</button><button class="btn" id="bm-go" ${toc.length ? "" : "disabled"}>${ic("ext")}Mở trang đích</button><button class="btn" id="bm-add">${ic("plus")}Thêm mục</button><button class="btn ghost" id="bm-del" ${toc.length ? "" : "disabled"}>${ic("x")}Xóa mục</button></div></div>
      <div class="card"><h2>Xem trước mục lục</h2><div class="paper" style="max-width:400px;padding:38px 32px 24px;color:#13213f;min-height:470px;background:#fff"><div style="font-size:9.5px;font-weight:800;letter-spacing:1px;color:#2b4fa8;border-bottom:2px solid #2b4fa8;padding-bottom:9px">TAKI CONVERTER · MỤC LỤC</div>
        <h3 style="font-size:21px;margin:18px 0 10px">Mục lục ${esc(stem(f.name))}</h3>${toc.map((t, i) => `<div style="display:flex;justify-content:space-between;padding:12px 0 ${12}px ${(t.level - 1) * 14}px;border-bottom:1px solid #e6eaf2;font-weight:700;font-size:14px"><span>${String(i + 1).padStart(2, "0")} · ${esc(t.title)}</span><span>${String(t.page).padStart(2, "0")}</span></div>`).join("")}</div></div></div>`;
    $$("[data-i]", c).forEach(x => x.onclick = () => { sel = +x.dataset.i; draw(); });
    $("#bm-auto").onclick = async () => { toast("Đang đọc tiêu đề từ các trang…"); const r = await guard(() => api("/preview/convert", {method: "POST", body: {path: f.path, op: "pdf.bookmarks", options: {auto: true, toc: []}, password: state.passwords[f.path]}}));
      if (!r) return; const i2 = await api("/preview/info?" + qs({path: r.outputs[0].path})); toc = (i2.toc || []).map(([level, title, pg]) => ({level, title, page: pg})); state.bmEdit = {path: f.path, toc}; draw(); };
    $("#bm-ren").onclick = async () => { const t = await promptBox("Đổi tên mục", "Tiêu đề", toc[sel].title); if (t) { toc[sel].title = t; draw(); } };
    $("#bm-go").onclick = () => modal(`Trang ${toc[sel].page} · ${toc[sel].title}`, `<div style="max-width:560px;margin:auto">${paperImg(f.path, toc[sel].page, 1000)}</div>`, [{label: "Đóng"}], {size: "wide"});
    $("#bm-add").onclick = async () => { const t = await promptBox("Thêm mục", "Tiêu đề"); if (!t) return; const pg = parseInt(await promptBox("Trang đích", `Trang (1–${n})`, "1")) || 1; toc.push({level: 1, title: t, page: Math.min(Math.max(1, pg), n)}); toc.sort((a, b) => a.page - b.page); draw(); };
    $("#bm-del").onclick = () => { toc.splice(sel, 1); sel = 0; draw(); };
    $("#bm-save").onclick = () => runSteps([f], [{op: "pdf.bookmarks", options: {toc, auto: false}}], "Mục lục · " + f.name);
  };
  draw();
};

/* D25 · Nén PDF */
PDF_TOOLS.compress = async () => {
  const c = page({nav: "pdf", crumb: ["Nén PDF"]});
  const f = sourceFile(["pdf"]); if (!f) { c.innerHTML = ph("Nén PDF", "Chọn PDF cần nén."); return pickSource(c, ["pdf"], "Nén theo Email, Màn hình, Bản in hoặc dung lượng mục tiêu."); }
  const s = state.cmpCfg = state.cmpCfg || {preset: "email", target: ""};
  let res = null, busy = false;
  const dpi = {email: 120, screen: 72, print: 300};
  const run = async () => { busy = true; draw();
    res = await guard(() => api("/preview/convert", {method: "POST", body: {path: f.path, op: "pdf.compress", options: {preset: s.preset, target_kb: s.target ? Math.round(parseFloat(String(s.target).replace(",", ".")) * 1024) : ""}, password: state.passwords[f.path]}}));
    busy = false; draw(); };
  const draw = () => { const o = res && res.outputs[0]; const miss = res && res.warnings.find(w => w.kind === "compress_target"); const q = o ? Math.round(100 * (o.dpi || dpi[s.preset]) / 300) : Math.round(100 * dpi[s.preset] / 300);
    c.innerHTML = ph("Nén PDF", fileSub(f), `<button class="btn pri" id="cp-save">${ic("down")}Lưu bản nén</button>`) + `<div class="grid g3" style="align-items:start">
      <div class="card" style="padding:12px 11px"><h2 style="margin:2px 0 10px">Nguồn · ${fmtSize(f.size)}</h2>${paperImg(f.path, 1, 700)}</div>
      <div class="card" style="padding:12px 11px"><h2 style="margin:2px 0 10px">Bản nén · ${o ? fmtSize(o.size_after) : busy ? "đang tính…" : "—"}</h2>${o ? paperImg(o.path, 1, 700) : `<div class="empty">${busy ? `<div class="progress indet"><i></i></div><p>Đang nén thử…</p>` : "Bấm Nén thử để xem kết quả."}</div>`}</div>
      <div class="card"><h2>Cấu hình nén</h2><div class="pills">${[["email", "Email"], ["screen", "Màn hình"], ["print", "Bản in"]].map(([k, l]) => `<button class="pill tab ${s.preset === k ? "on" : ""}" data-p="${k}">${l}</button>`).join("")}</div>
        ${fInput("target", "Dung lượng mục tiêu (MB)", s.target, "text", 'placeholder="Không đặt (vd 5)"')}<label class="f"><span>Chất lượng ảnh · ${q}%</span><div class="progress" style="height:6px"><i style="width:${q}%"></i></div></label>
        ${miss ? alertBox(`Chưa đạt mục tiêu. Kết quả thử là ${fmtSize(o.size_after)}.`, "warn") : o ? alertBox(`Giảm ${Math.max(0, Math.round(100 - 100 * o.size_after / o.size_before))}% (${fmtSize(o.size_before)} → ${fmtSize(o.size_after)}).`, "ok") : ""}
        ${fPath("dir", "Thư mục đầu ra", state.output.dir)}<button class="btn block" id="cp-try" ${busy ? "disabled" : ""}>${ic("play")}Nén thử</button></div></div>`;
    bindPaths(c, (k, v) => { state.output = {...state.output, dir: v, mode: "folder"}; });
    $$("[data-p]", c).forEach(b => b.onclick = () => { s.preset = b.dataset.p; res = null; run(); });
    $("[data-k=target]", c).onchange = (e) => { s.target = e.target.value; res = null; run(); };
    $("#cp-try").onclick = run;
    $("#cp-save").onclick = () => runSteps([f], [{op: "pdf.compress", options: {preset: s.preset, target_kb: s.target ? Math.round(parseFloat(String(s.target).replace(",", ".")) * 1024) : ""}}], "Nén PDF · " + f.name);
  };
  draw(); run();
};

/* D28 · Bảo vệ PDF và kiểm chữ ký */
PDF_TOOLS.protect = async () => {
  const c = page({nav: "pdf", crumb: ["Bảo vệ PDF"]});
  const f = sourceFile(["pdf"]); if (!f) { c.innerHTML = ph("Bảo vệ PDF", "Tạo bản PDF mới có mật khẩu."); return pickSource(c, ["pdf"], "Chọn PDF cần đặt mật khẩu."); }
  const signed = !!(f.pdf && f.pdf.signed);
  c.innerHTML = ph("Bảo vệ PDF", "Tạo bản PDF mới có mật khẩu.", `<button class="btn pri" id="pr-go">${ic("target")}Lưu PDF bảo vệ</button>`) + `<div class="grid g2" style="align-items:start">
    <div class="card"><h2>Tệp nguồn</h2><div class="li">${ft("pdf")}<div class="t"><b>${esc(f.name)}</b><small>PDF · ${signed ? "Có chữ ký số" : "Không có chữ ký số"}</small></div></div>
      ${signed ? alertBox("Thay đổi tài liệu có thể ảnh hưởng hiệu lực chữ ký ở bản xuất.", "warn") : alertBox("Không phát hiện chữ ký số trong tệp.", "ok")}<button class="btn" id="pr-open">${ic("ext")}Mở bản gốc</button></div>
    <div class="card"><h2>Bảo vệ bản đầu ra</h2>${fInput("pw1", "Mật khẩu mở tệp", "", "password")}<label class="f"><span>Nhập lại mật khẩu</span><div style="position:relative"><input class="in" type="password" data-k="pw2" autocomplete="off"><span id="pr-ok" style="position:absolute;right:14px;top:13px;color:var(--ok)"></span></div></label>
      <label class="chk" title="Bản gốc luôn được giữ"><input type="checkbox" checked disabled> Lưu thành file mới</label>${fCheck("allow_print", "Cho phép in", true)}${fCheck("allow_copy", "Cho phép sao chép nội dung", false)}
      ${fPath("dir", "Thư mục đầu ra", state.output.dir)}</div></div>`;
  bindPaths(c, (k, v) => { state.output = {...state.output, dir: v, mode: "folder"}; });
  const chk = () => { const a = $("[data-k=pw1]", c).value, b = $("[data-k=pw2]", c).value; $("#pr-ok").innerHTML = a && a === b ? ic("check") : ""; };
  $$("[data-k=pw1],[data-k=pw2]", c).forEach(x => x.oninput = chk);
  $("#pr-open").onclick = () => guard(() => api("/open", {method: "POST", body: {path: f.path}})).then(r => r && !r.ok && toast(r.message, true));
  $("#pr-go").onclick = async () => { const o = readForm(c); if (!o.pw1) return toast("Nhập mật khẩu mở tệp", true); if (o.pw1 !== o.pw2) return toast("Hai mật khẩu chưa khớp", true);
    if (signed && !(await signedDialog())) return;
    runSteps([f], [{op: "pdf.protect", options: {user_password: o.pw1, owner_password: o.pw1, allow_print: o.allow_print, allow_copy: o.allow_copy}}], "Bảo vệ PDF · " + f.name); };
};

/* D35 · Trích nội dung PDF */
PDF_TOOLS.extract = async () => {
  const c = page({nav: "pdf", crumb: ["Trích nội dung PDF"]});
  const f = sourceFile(["pdf"]); if (!f) { c.innerHTML = ph("Trích nội dung PDF", "Chọn PDF."); return pickSource(c, ["pdf"], "Trích ảnh, văn bản, bookmark và tệp đính kèm."); }
  const L = await guard(() => api("/pdf/extract-list", {method: "POST", body: {path: f.path, password: state.passwords[f.path]}})); if (!L) return;
  let tab = "images"; const chosen = new Set(L.images.map(i => i.xref));
  const draw = () => {
    const items = tab === "images" ? L.images.map(i => ({k: i.xref, name: `trang${String(i.page).padStart(3, "0")}_anh_${i.xref}.${i.ext}`, sub: `${i.ext.toUpperCase()} · Trang ${i.page} · ${i.width}×${i.height}${i.size ? " · " + fmtSize(i.size) : ""}`, fmt: i.ext === "jpg" ? "jpg" : "png", img: i.xref}))
      : tab === "text" ? [{k: "text", name: `${stem(f.name)}.txt`, sub: `TXT · ${L.text_pages}/${L.pages} trang có chữ`, fmt: "txt"}]
      : tab === "bookmarks" ? L.bookmarks.map((b, i) => ({k: "bm" + i, name: b.title, sub: `Cấp ${b.level} · Trang ${b.page}`, fmt: "md", ro: true}))
      : L.attachments.map((a, i) => ({k: "att" + i, name: a.name, sub: `Tệp đính kèm · ${fmtSize(a.size)}`, fmt: (a.name.split(".").pop() || "").toLowerCase()}));
    const sel = tab === "images" ? chosen.size : items.length;
    c.innerHTML = ph("Trích nội dung PDF", fileSub(f)) + `<div class="tabs">${[["images", "Ảnh"], ["text", "Văn bản"], ["bookmarks", "Bookmark"], ["attachments", "Đính kèm"]].map(([k, l]) => `<button class="${k === tab ? "on" : ""}" data-tab="${k}">${l}</button>`).join("")}</div>
      <div class="grid g-main" style="align-items:start"><div class="card" style="padding-bottom:8px"><h2>${items.length} kết quả</h2>${items.length ? items.map(it => `<div class="li">${it.img ? `<img src="${url("/pdf/xref-image", {path: f.path, xref: it.img, password: state.passwords[f.path]})}" alt="" style="width:39px;height:34px;object-fit:cover;border-radius:7px;border:1px solid var(--line)">` : ft(it.fmt)}<div class="t"><b>${esc(it.name)}</b><small>${esc(it.sub)}</small></div>
        ${tab === "images" ? `<input type="checkbox" data-x="${it.k}" ${chosen.has(it.k) ? "checked" : ""} aria-label="Chọn ${esc(it.name)}" style="width:16px;height:16px;accent-color:var(--brand)">` : ""}</div>`).join("") : `<p class="muted">Không có nội dung loại này trong tệp.</p>`}</div>
      <div class="card"><h2>Đích lưu</h2>${fPath("dir", "Thư mục đầu ra", state.output.dir)}${alertBox(`${sel} ${tab === "bookmarks" ? "mục" : "tệp"} được chọn`, "", "info")}<button class="btn pri" id="ex-go" ${sel ? "" : "disabled"}>${ic("down")}Trích tệp</button></div></div>`;
    bindPaths(c, (k, v) => { state.output = {...state.output, dir: v, mode: "folder"}; });
    $$("[data-tab]", c).forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
    $$("[data-x]", c).forEach(x => x.onchange = () => { x.checked ? chosen.add(+x.dataset.x) : chosen.delete(+x.dataset.x); draw(); });
    $("#ex-go").onclick = () => runSteps([f], [{op: "pdf.extract", options: {what: [tab], xrefs: tab === "images" ? [...chosen] : []}}], "Trích nội dung · " + f.name);
  };
  draw();
};

/* D46 · PDF/A và xác thực (và D46-invalid) */
PDF_TOOLS.pdfa = async (jid) => {
  const c = page({nav: "pdf", crumb: ["PDF/A và xác thực"]});
  const f = sourceFile(["pdf"]); if (!f) { c.innerHTML = ph("PDF/A và xác thực", "Chọn PDF."); return pickSource(c, ["pdf"], "Tạo PDF/A và kiểm định riêng."); }
  const s = state.pdfaCfg = state.pdfaCfg || {profile: "PDF/A-2b", name: stem(f.name) + "_pdfa.pdf"};
  let created = null, val = null;
  if (jid) { const j = await api("/jobs/" + jid).catch(() => null); const o = j && j.tasks[0] && (j.tasks[0].outputs || [])[0];
    if (j && ["running", "queued"].includes(j.status)) { pollTimer = setTimeout(() => PDF_TOOLS.pdfa(jid), 1200); }
    if (o) { created = o; val = o.validation; } else if (j && j.tasks[0] && j.tasks[0].status === "error") created = {error: j.tasks[0].error_message}; }
  const draw = () => {
    c.innerHTML = ph("PDF/A và xác thực", fileSub(f)) + `<div class="grid g2" style="align-items:start"><div class="card"><h2>Cấu hình lưu trữ</h2>
      ${fSelect("profile", "Profile", [["PDF/A-2b", "PDF/A-2b"], ["PDF/A-1b", "PDF/A-1b"], ["PDF/A-3b", "PDF/A-3b"], ["PDF/A-2u", "PDF/A-2u"]], s.profile)}${fInput("name", "Tệp kết quả", s.name)}${fPath("dir", "Thư mục đầu ra", state.output.dir)}
      ${created && !created.error ? `<span class="pill ok bar" style="margin-bottom:12px">Đã tạo PDF</span>` : created && created.error ? `<span class="pill err bar" style="margin-bottom:12px">Chưa tạo được PDF: ${esc(created.error)}</span>` : ""}
      ${val ? `<span class="pill ${val.passed ? "ok" : "err"} bar" style="margin-bottom:14px">${val.passed ? "Đã đạt " + esc(val.profile) : "Chưa đạt " + esc(val.profile)}${val.independent ? "" : " · kiểm nội bộ, chưa xác thực độc lập"}</span>` : ""}
      ${jid && !created ? `<div class="progress indet" style="margin-bottom:14px"><i></i></div>` : ""}
      <div class="row"><button class="btn pri" id="pa-make">${ic("batch")}Tạo PDF/A</button><button class="btn" id="pa-val">${ic("rotate")}${created ? "Chạy kiểm định lại" : "Chỉ kiểm định tệp nguồn"}</button></div></div>
      <div class="card"><h2>Kết quả kiểm định</h2>${val ? `<div class="tbl inner dense"><table><thead><tr><th>Hạng mục xác thực</th><th>Kết quả</th><th>Chi tiết</th></tr></thead><tbody>${val.items.map(i => `<tr><td class="b">${esc(i.label)}</td><td>${pill(i.ok ? "Đạt" : "Không đạt", i.ok ? "ok" : "err")}</td><td>${esc(i.detail || "")}</td></tr>`).join("")}</tbody></table></div>
        <p class="small muted">Bộ kiểm: ${esc(val.validator)}${val.independent ? "" : " — cài veraPDF để xác thực độc lập"}.</p><button class="btn" id="pa-rep">${ic("down")}Xuất báo cáo</button>` : `<p class="muted">Tạo PDF/A hoặc kiểm định để xem kết quả từng hạng mục.</p>`}</div></div>`;
    bindPaths(c, (k, v) => { state.output = {...state.output, dir: v, mode: "folder"}; });
    $$("[data-k=profile],[data-k=name]", c).forEach(x => x.onchange = () => { s[x.dataset.k] = x.value; });
    $("#pa-make").onclick = async () => { const r = await guard(() => api("/jobs", {method: "POST", body: {files: [{path: f.path}], config: {steps: [{op: "pdfa.create", options: {profile: s.profile}}], output: {...state.output, template: s.name.replace(/\.pdf$/i, "") + ".{format}"}}, passwords: state.passwords, name: "PDF/A · " + f.name}}));
      if (r) location.hash = "#/pdf/pdfa/" + r.id; };
    $("#pa-val").onclick = async () => { const target = created && created.path ? created.path : f.path; val = await guard(() => api("/pdfa/validate", {method: "POST", body: {path: target, profile: s.profile}})); draw(); };
    const rep = $("#pa-rep"); if (rep) rep.onclick = () => download(`bao-cao-${s.profile.replace("/", "")}-${stem(f.name)}.json`, JSON.stringify(val, null, 2));
  };
  draw();
};

/* D48 · Chỉnh metadata */
PDF_TOOLS.metadata = async () => {
  const c = page({nav: "batch", crumb: ["Chỉnh metadata"]});
  const f = sourceFile(["pdf"]); if (!f) { c.innerHTML = ph("Chỉnh metadata", "Thay đổi áp dụng cho bản kết quả."); return pickSource(c, ["pdf"], "Chọn PDF cần sửa metadata."); }
  const m = await guard(() => api("/pdf/metadata?" + qs({path: f.path, password: state.passwords[f.path]}))); if (!m) return;
  const F = [["title", "Tiêu đề"], ["author", "Tác giả"], ["subject", "Chủ đề"], ["keywords", "Từ khóa"], ["creator", "Phần mềm tạo"], ["producer", "Bộ tạo PDF"]];
  const rows = F.map(([k, l]) => ({k, l, src: m.info[k] || "", out: m.info[k] || "", act: "keep"}));
  let strip = true;
  const draw = () => {
    c.innerHTML = ph("Chỉnh metadata", "Thay đổi áp dụng cho bản kết quả.", `<button class="btn pri" id="md-go">${ic("check")}Áp dụng cho bản xuất</button>`) +
      `<div class="tbl" style="margin-bottom:16px"><table><thead><tr><th>Trường</th><th>Nguồn</th><th style="width:34%">Bản xuất</th><th>Thao tác</th></tr></thead><tbody>${rows.map((r, i) => `<tr><td class="b">${r.l}</td><td>${esc(r.src) || "—"}</td>
        <td>${r.act === "del" ? "—" : `<input class="in" style="height:38px" data-i="${i}" value="${esc(r.out)}" aria-label="${r.l} bản xuất">`}</td>
        <td><button class="pill tab ${r.act === "del" ? "warn" : r.out !== r.src ? "info" : "ok"}" data-a="${i}" title="Bấm để đổi: Giữ / Xóa">${r.act === "del" ? "Xóa" : r.out !== r.src ? "Đã sửa" : "Giữ"}</button></td></tr>`).join("")}</tbody></table></div>
      <label class="chk"><input type="checkbox" id="md-strip" ${strip ? "checked" : ""}> Bỏ các trường tùy chỉnh không được chọn (XMP)</label><p class="small muted">Nguồn: ${esc(f.name)} · XMP ${m.xmp_present ? `có (${m.xmp_size} byte)` : "không có"}</p>`;
    $$("[data-i]", c).forEach(x => x.oninput = () => { rows[+x.dataset.i].out = x.value; const b = $(`[data-a="${x.dataset.i}"]`, c); b.textContent = x.value !== rows[+x.dataset.i].src ? "Đã sửa" : "Giữ"; b.className = "pill tab " + (x.value !== rows[+x.dataset.i].src ? "info" : "ok"); });
    $$("[data-a]", c).forEach(b => b.onclick = () => { const r = rows[+b.dataset.a]; r.act = r.act === "del" ? "keep" : "del"; draw(); });
    $("#md-strip").onchange = (e) => strip = e.target.checked;
    $("#md-go").onclick = () => { const fields = {}, remove = []; rows.forEach(r => { if (r.act === "del") remove.push(r.k); else if (r.out !== r.src) fields[r.k] = r.out; });
      runSteps([f], [{op: "pdf.metadata", options: {fields, remove, strip: false, ...(strip ? {} : {})}}, ...(strip ? [] : [])], "Metadata · " + f.name); };
  };
  draw();
};

/* ---------------- Trang tuyến chi tiết */
route("route", async (kind) => (ROUTE_PAGES[kind] || ROUTE_PAGES["docx-md"])());
const ROUTE_PAGES = {};
const prepareExport = (steps, f) => { state.pipelines = [steps]; state.scope = "all"; if (f) state.sel = f.path; location.hash = "#/output"; };

/* D12 · Word → Markdown hoặc HTML */
ROUTE_PAGES["docx-md"] = async () => {
  const c = page({nav: "batch", crumb: ["Word →", "Markdown hoặc HTML"]});
  const f = sourceFile(["docx"]); if (!f) { c.innerHTML = ph("Word → Markdown hoặc HTML", "Chọn tệp Word."); return pickSource(c, ["docx"], "Giữ heading, danh sách, bảng, ảnh và liên kết."); }
  const s = state.mdCfg = state.mdCfg || {op: "text.docx_to_md", assets: true, source: true};
  const draw = async () => {
    c.innerHTML = ph("Word → Markdown hoặc HTML", fileSub(f), `<button class="btn pri" id="md-go">${ic("arrow")}Chuẩn bị xuất</button>`) + `<div class="grid g2" style="align-items:start">
      <div class="card"><h2>Cấu trúc tài liệu</h2><div style="max-width:400px">${paperImg(f.path, 1, 800)}</div></div>
      <div class="card"><h2>Xem trước ${{"text.docx_to_md": "Markdown", "text.docx_to_html": "HTML", "text.docx_to_txt": "TXT"}[s.op]}</h2><pre class="code" id="md-pre" style="max-height:330px;overflow:auto">Đang chuyển thử…</pre>
        ${fSelect("op", "Định dạng đích", [["text.docx_to_md", "Markdown"], ["text.docx_to_html", "HTML"], ["text.docx_to_txt", "TXT"]], s.op, true)}
        ${s.op !== "text.docx_to_txt" ? fCheck("assets", "Xuất ảnh vào thư mục assets", s.assets) : ""}${s.op === "text.docx_to_md" ? fCheck("source", "Ghi tên tài liệu nguồn", s.source) : ""}${fPath("dir", "Thư mục đầu ra", state.output.dir)}</div></div>`;
    bindPaths(c, (k, v) => { state.output = {...state.output, dir: v, mode: "folder"}; });
    $$("[data-k]", c).forEach(x => x.onchange = () => { s[x.dataset.k] = x.type === "checkbox" ? x.checked : x.value; draw(); });
    const opts = () => ({assets: s.assets ? "separate" : "none", source_header: s.source});
    $("#md-go").onclick = () => prepareExport([{op: s.op, options: opts()}], f);
    const r = await guard(() => api("/preview/convert", {method: "POST", body: {path: f.path, op: s.op, options: opts()}}));
    const pre = $("#md-pre"); if (pre && r) pre.textContent = (r.outputs.find(o => o.text !== undefined) || {}).text || "(không có nội dung chữ)";
  };
  draw();
};

/* D13 · Tài liệu văn bản → Word hoặc PDF */
ROUTE_PAGES.text = async () => {
  const c = page({nav: "batch", crumb: ["Tài liệu văn bản →", "Word hoặc PDF"]});
  const f = sourceFile(["md", "txt", "html"]); if (!f) { c.innerHTML = ph("Tài liệu văn bản → Word hoặc PDF", "Markdown · TXT · HTML"); return pickSource(c, ["md", "txt", "html"], "Chuyển văn bản thành DOCX hoặc PDF theo mẫu."); }
  const s = state.txtCfg = state.txtCfg || {target: "text.to_docx", template: "", encoding: "auto", local_images: true};
  const draw = async () => {
    const inf = await api("/preview/info?" + qs({path: f.path})).catch(() => ({}));
    c.innerHTML = ph("Tài liệu văn bản → Word hoặc PDF", "Markdown · TXT · HTML", `<button class="btn pri" id="tx-go">${ic("arrow")}Chuẩn bị xuất</button>`) + `<div class="grid g3" style="align-items:start">
      <div class="card"><h2>Văn bản nguồn</h2><pre class="code" style="max-height:460px;overflow:auto">${esc((inf.text || "").slice(0, 6000))}</pre></div>
      <div class="card"><h2>Trang theo mẫu</h2><div id="tx-prev" class="empty">Đang dựng trang mẫu…</div></div>
      <div class="card"><h2>Định dạng</h2>${fSelect("target", "Định dạng đích", [["text.to_docx", "DOCX"], ["text.to_pdf", "PDF"]], s.target, true)}
        ${fSelect("tplsel", "Mẫu", [["", "Mặc định TAKI"], ...(s.template ? [[s.template, base(s.template)]] : []), ["__pick", "Chọn tệp mẫu .docx…"]], s.template)}
        ${fSelect("encoding", "Mã hóa", [["auto", "Tự nhận"], ["utf-8", "UTF-8"], ["utf-16", "UTF-16"], ["cp1258", "Windows-1258"], ["windows-1252", "Windows-1252"]], s.encoding)}
        ${fCheck("local_images", "Dùng ảnh cục bộ", s.local_images)}${fPath("dir", "Thư mục đầu ra", state.output.dir)}</div></div>`;
    bindPaths(c, (k, v) => { state.output = {...state.output, dir: v, mode: "folder"}; });
    $$("[data-k]", c).forEach(x => x.onchange = async () => { const k = x.dataset.k; if (k === "tplsel") { if (x.value === "__pick") { const p = await pickOne({dirs: false, title: "Chọn mẫu .docx"}); s.template = p || s.template; } else s.template = x.value; } else s[k] = x.type === "checkbox" ? x.checked : x.value; draw(); });
    const opts = () => ({template: s.template, encoding: s.encoding, local_images: s.local_images});
    $("#tx-go").onclick = () => prepareExport([{op: s.target, options: opts()}], f);
    const r = await guard(() => api("/preview/convert", {method: "POST", body: {path: f.path, op: s.target, options: opts()}}));
    const box = $("#tx-prev"); if (box && r) { box.className = ""; box.innerHTML = paperImg(r.outputs[0].path, 1, 760); }
  };
  draw();
};

/* D16 · CSV/TSV → Excel (và D16-encoding) */
ROUTE_PAGES.csv = async () => {
  const c = page({nav: "batch", crumb: ["CSV →", "Excel"]});
  const f = sourceFile(["csv", "tsv"]); if (!f) { c.innerHTML = ph("CSV → Excel", "Ánh xạ cột và xem trước dữ liệu."); return pickSource(c, ["csv", "tsv"], "Chọn CSV/TSV cần chuyển sang Excel."); }
  const s = state.csvCfg && state.csvCfg.path === f.path ? state.csvCfg : (state.csvCfg = {path: f.path, encoding: "auto", delimiter: "", types: {}});
  const raw = await fetch(url("/file", {path: f.path})).then(r => r.arrayBuffer()).catch(() => null);
  const draw = async () => {
    const d = await guard(() => api("/preview/table?" + qs({path: f.path, encoding: s.encoding, delimiter: s.delimiter}))); if (!d) return;
    const t = d.tables[0]; const hdr = t.rows[0] || [];
    let rawText = ""; try { rawText = new TextDecoder(s.encoding === "auto" ? "utf-8" : (s.encoding === "cp1258" ? "windows-1258" : s.encoding)).decode(raw).split(/\r?\n/).slice(0, 8).join("\n"); } catch { rawText = ""; }
    const broken = /�|Ã|Æ°|á»/.test(t.rows.flat().join(" "));
    const TY = [["code", "Văn bản · giữ số 0 đầu"], ["number", "Số thập phân"], ["date", "Ngày"], ["text", "Văn bản"]];
    c.innerHTML = ph("CSV → Excel", "Bước 2 / 3 · Ánh xạ cột và xem trước dữ liệu") + `<div class="grid g2" style="align-items:start">
      <div class="card"><h2>Dữ liệu gốc</h2><pre class="code">${esc(rawText)}</pre>${broken ? alertBox("Chữ tiếng Việt hiển thị sai. Chọn lại mã hóa rồi kiểm tra kiểu cột.", "warn") : ""}
        ${fSelect("encoding", "Mã hóa", [["auto", `Tự nhận${t.encoding ? " (" + t.encoding + ")" : ""}`], ["utf-8", "UTF-8"], ["utf-16", "UTF-16"], ["cp1258", "Windows-1258"], ["windows-1252", "Windows-1252"]], s.encoding, broken)}
        ${fSelect("delimiter", "Dấu phân cách", [["", `Tự nhận (${t.delimiter === "\t" ? "Tab" : t.delimiter || ","})`], [",", "Dấu phẩy"], [";", "Dấu chấm phẩy"], ["tab", "Tab"], ["|", "Gạch đứng"]], s.delimiter)}</div>
      <div class="card"><h2>Xem trước sau ánh xạ</h2><div class="tbl inner" style="margin-bottom:14px;overflow:auto"><table><thead><tr>${hdr.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.slice(1, 6).map(r => `<tr>${r.map((x, i) => `<td class="${i === 0 ? "b" : ""}" style="height:46px">${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        ${hdr.slice(0, 8).map((h, i) => fSelect("ty:" + h, h, TY, s.types[h] || t.types[i])).join("")}
        <button class="btn pri" id="cv-go">${ic("check")}Xác nhận kiểu cột</button></div></div>`;
    $$("[data-k]", c).forEach(x => x.onchange = () => { const k = x.dataset.k; if (k.startsWith("ty:")) s.types[k.slice(3)] = x.value; else s[k] = x.value; draw(); });
    $("#cv-go").onclick = () => prepareExport([{op: "data.to_xlsx", options: {encoding: s.encoding, delimiter: s.delimiter === "tab" ? "\\t" : s.delimiter, column_types: s.types}}], f);
  };
  draw();
};

/* D17 · Trải phẳng JSON thành bảng */
ROUTE_PAGES.json = async () => {
  const c = page({nav: "batch", crumb: ["Trải phẳng JSON thành bảng"]});
  const f = sourceFile(["json"]); if (!f) { c.innerHTML = ph("Trải phẳng JSON thành bảng", "Chọn tệp JSON."); return pickSource(c, ["json"], "Chọn đường dẫn mảng, quy tắc trải phẳng và xuất bảng."); }
  const s = state.jsonCfg && state.jsonCfg.path === f.path ? state.jsonCfg : (state.jsonCfg = {path: f.path, array_path: "", target: "data.to_xlsx", mode: "index"});
  const raw = await fetch(url("/file", {path: f.path})).then(r => r.text()).catch(() => "{}");
  let data = {}; try { data = JSON.parse(raw); } catch { /* bỏ qua */ }
  const get = (p) => p.replace(/^\$\.?/, "").split(".").filter(Boolean).reduce((o, k) => (o || {})[k], data);
  const treeOf = (o, name, d = 0, last = true) => { const pre = "   ".repeat(Math.max(0, d - 1)) + (d ? (last ? "└─ " : "├─ ") : "");
    if (Array.isArray(o)) return `${pre}${name} [${o.length}]\n` + (o.length && typeof o[0] === "object" ? Object.entries(o[0]).map(([k, v], i, a) => treeOf(v, k, d + 1, i === a.length - 1)).join("") : "");
    if (o && typeof o === "object") return `${pre}${name}\n` + Object.entries(o).map(([k, v], i, a) => treeOf(v, k, d + 1, i === a.length - 1)).join("");
    return `${pre}${name}: ${JSON.stringify(o)}\n`; };
  const draw = async () => {
    const d = await guard(() => api("/preview/table?" + qs({path: f.path, array_path: s.array_path}))); if (!d) return;
    const t = d.tables[0]; if (!s.array_path) s.array_path = t.array_path || "$";
    const cands = d.array_candidates || [];
    c.innerHTML = ph("Trải phẳng JSON thành bảng", fileSub(f), `<button class="btn pri" id="js-go">${ic("arrow")}Xuất bảng</button>`) + `<div class="grid g2" style="align-items:start">
      <div class="card"><h2>Cây cấu trúc</h2><pre class="code" style="max-height:300px;overflow:auto">${esc(treeOf(get(s.array_path), s.array_path.replace(/^\$\.?/, "") || "$"))}</pre>
        ${fSelect("array_path", "Đường dẫn mảng", cands.map(x => [x.path, `${x.path} (${x.count} bản ghi)`]).concat(cands.find(x => x.path === s.array_path) ? [] : [[s.array_path, s.array_path]]), s.array_path)}
        ${fSelect("mode", "Mảng lồng bên trong", [["index", "Tách cột theo chỉ số [0], [1]…"], ["join", "Nối giá trị bằng dấu ;"], ["json", "Giữ nguyên JSON"]], s.mode)}</div>
      <div class="card"><h2>Dữ liệu đầu ra</h2><div class="tbl inner" style="margin-bottom:14px;overflow:auto"><table><thead><tr>${(t.rows[0] || []).map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.slice(1, 8).map(r => `<tr>${r.map((x, i) => `<td class="${i === 0 ? "b" : ""}" style="height:46px">${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        ${d.warnings.filter(w => /json/.test(w.kind)).map(w => alertBox(esc(w.message), "warn")).join("")}
        ${fSelect("target", "Định dạng đích", [["data.to_xlsx", "XLSX"], ["sheet.to_csv", "CSV"]], s.target, true)}</div></div>`;
    $$("[data-k]", c).forEach(x => x.onchange = () => { s[x.dataset.k] = x.value; draw(); });
    $("#js-go").onclick = () => prepareExport([{op: s.target, options: {array_path: s.array_path, array_mode: s.mode}}], f);
  };
  draw();
};

/* D47 · EPUB và mục lục */
ROUTE_PAGES.epub = async () => {
  const c = page({nav: "batch", crumb: ["EPUB và mục lục"]});
  const f = sourceFile(["epub"]); if (!f) { c.innerHTML = ph("EPUB và mục lục", "Chọn tệp EPUB."); return pickSource(c, ["epub"], "Chuyển cả sách hoặc từng chương ra PDF, HTML, TXT."); }
  const e = await guard(() => api("/epub/info?" + qs({path: f.path}))); if (!e) return;
  const s = state.epubCfg && state.epubCfg.path === f.path ? state.epubCfg : (state.epubCfg = {path: f.path, op: "epub.to_pdf", chapters: "", keep: true, meta: {}});
  let ch = 1;
  const draw = () => {
    const startPage = e.chapters.slice(0, ch - 1).reduce((a, x) => a + x.pages, 0) + 1;
    c.innerHTML = ph("EPUB và mục lục", fileSub(f), `<button class="btn pri" id="ep-go">${ic("arrow")}Chuyển đổi</button>`) + (e.drm ? alertBox("EPUB có DRM — không thể chuyển nội dung đã mã hóa.", "err") : "") + `<div class="grid g3" style="align-items:start">
      <div class="card"><h2>Mục lục</h2><div class="tree"><div>${ic("doc")}${esc(e.metadata.title || stem(f.name))}</div>${e.toc.map(t => `<div style="padding-left:${t.level * 18}px">${ic("grid")}${esc(t.title)} <span class="muted small">tr. ${t.page}</span></div>`).join("") || `<div class="muted">Không có mục lục</div>`}</div></div>
      <div class="card"><h2>Xem trước chương</h2><div class="row" style="margin-bottom:10px"><button class="btn xs" id="ep-prev">${ic("chevl")}</button><b class="small">Chương ${ch} / ${e.chapters.length}</b><button class="btn xs" id="ep-next">${ic("chevr")}</button></div>${paperImg(f.path, startPage, 760)}</div>
      <div class="card"><h2>Xuất EPUB</h2>${fSelect("op", "Định dạng đích", [["epub.to_pdf", "PDF"], ["epub.to_html", "HTML"], ["epub.to_txt", "TXT"]], s.op, true)}
        ${fSelect("chapters", "Phạm vi", [["", "Toàn bộ sách"], ...e.chapters.map(x => [String(x.index), `Chương ${String(x.index).padStart(2, "0")}`])], s.chapters)}
        ${s.op === "epub.to_pdf" ? fCheck("keep", "Giữ mục lục và ảnh", s.keep) : ""}<button class="btn block" id="ep-meta" style="margin-bottom:16px">${ic("pencil")}Sửa metadata</button>${fPath("dir", "Thư mục đầu ra", state.output.dir)}</div></div>`;
    bindPaths(c, (k, v) => { state.output = {...state.output, dir: v, mode: "folder"}; });
    $$("[data-k]", c).forEach(x => x.onchange = () => { s[x.dataset.k] = x.type === "checkbox" ? x.checked : x.value; if (x.dataset.k === "chapters" && x.value) ch = +x.value; draw(); });
    $("#ep-prev").onclick = () => { ch = Math.max(1, ch - 1); draw(); }; $("#ep-next").onclick = () => { ch = Math.min(e.chapters.length, ch + 1); draw(); };
    $("#ep-meta").onclick = async () => { const v = await modal("Sửa metadata bản xuất", `${fInput("title", "Tiêu đề", s.meta.title ?? e.metadata.title ?? "")}${fInput("author", "Tác giả", s.meta.author ?? e.metadata.author ?? "")}<p class="small muted">Áp dụng cho bản PDF xuất ra.</p>`,
      [{label: "Hủy"}, {label: "Lưu", cls: "pri", value: (bg) => readForm(bg)}]); if (v && typeof v === "object") { s.meta = v; toast("Đã lưu metadata cho bản xuất"); } };
    $("#ep-go").onclick = () => { const steps = [{op: s.op, options: {chapters: s.chapters}}]; if (s.op === "epub.to_pdf" && Object.values(s.meta).some(Boolean)) steps.push({op: "pdf.metadata", options: {fields: s.meta}});
      runSteps([f], steps, "EPUB · " + f.name); };
  };
  draw();
};
