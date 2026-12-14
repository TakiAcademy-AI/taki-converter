/* OCR & trích dữ liệu: D20 kiểm PDF theo trang, D30 làm sạch, D31 soát/sửa (D31-low-confidence), D32 PDF tìm kiếm được, D33 khoanh vùng bảng, D34 soát bảng. */
"use strict";

route("ocr", async (sub, arg) => {
  if (sub === "pages") return ocrPages(arg);
  if (sub === "clean") return ocrClean(arg);
  if (sub === "review") return ocrReview(arg);
  if (sub === "export") return ocrExport(arg);
  const f = sourceFile(["pdf", "png", "jpg", "tiff"]);
  if (f) return ocrPages(f.path);
  const c = page({nav: "ocr", crumb: ["OCR & trích dữ liệu"]});
  c.innerHTML = ph("OCR & trích dữ liệu", "Nhận diện chữ tiếng Việt và tiếng Anh, trích bảng — xử lý trên máy.") + `<div class="grid g2">
    <div class="card"><div class="row" style="margin-bottom:10px"><span class="ico">${ic("ocr")}</span><b style="font-size:15px">Kiểm tra PDF theo trang</b></div><p class="muted">Phân loại trang có chữ, scan, trống rồi chỉ OCR trang cần thiết.</p><button class="btn soft" id="o-pick">${ic("plus")}Chọn PDF hoặc ảnh scan</button></div>
    <div class="card"><div class="row" style="margin-bottom:10px"><span class="ico">${ic("grid")}</span><b style="font-size:15px">Khoanh vùng bảng</b></div><p class="muted">Bảng trong PDF có chữ hoặc scan → XLSX, CSV.</p><a class="btn soft" href="#/tables">${ic("arrow")}Mở trích bảng</a></div></div>`;
  $("#o-pick").onclick = async () => { const p = await pickPaths({dirs: false, title: "Chọn PDF hoặc ảnh scan"}); if (!p) return; await addPaths(p); state.sel = p[0]; ocrPages(p[0]); };
});

/* D20 · Kiểm tra PDF theo trang */
async function ocrPages(path) {
  const c = page({nav: "ocr", crumb: ["Kiểm tra PDF theo trang"]});
  let f = state.files.find(x => x.path === path); if (!f) { await addPaths([path]); f = state.files.find(x => x.path === path); }
  if (!f) return;
  if (f.status === "needs_password" && !state.passwords[f.path]) { if (!(await askPassword(f.path))) return; }
  let kinds;
  if (f.format === "pdf") { const r = await guard(() => api("/pdf/classify", {method: "POST", body: {path: f.path, password: state.passwords[f.path]}})); if (!r) return; kinds = r.pages; f.pageKinds = kinds; f.scanPages = kinds.filter(k => k.type !== "text").length; }
  else kinds = [...Array(unitsOf(f)).keys()].map(i => ({page: i + 1, type: "scan"}));
  const scans = kinds.filter(k => k.type === "scan" || k.type === "mixed").map(k => k.page);
  const sel = state.ocrSel && state.ocrSel.path === f.path ? state.ocrSel.pages : new Set(scans);
  state.ocrSel = {path: f.path, pages: sel};
  const cnt = (t) => kinds.filter(k => k.type === t).length;
  const lab = {text: "Có chữ", scan: "Scan", mixed: "Hỗn hợp", blank: "Trống"};
  const draw = () => {
    const r = compressRanges([...sel].sort((a, b) => a - b));
    c.innerHTML = ph("Kiểm tra PDF theo trang", esc(f.name), `<button class="btn soft lg" id="pg-scan">${ic("check")}Chọn trang ${esc(compressRanges(scans).replace(/-/g, "–") || "scan")}</button><button class="btn pri" id="pg-ocr" ${sel.size ? "" : "disabled"}>${ic("ocr")}Cấu hình OCR</button>`) +
      `<div class="pills">${pill(`${kinds.length} trang`, "info")}${pill(`${cnt("text")} trang có chữ`, "ok")}${pill(`${cnt("scan") + cnt("mixed")} trang scan`, "warn")}${pill(`${cnt("blank")} trang trống`, "")}</div>
      <div class="thumbs" style="grid-template-columns:repeat(auto-fill,minmax(222px,1fr))">${kinds.slice(0, 120).map(k => `<figure class="th ${sel.has(k.page) ? "sel" : ""}" data-pg="${k.page}" tabindex="0" role="checkbox" aria-checked="${sel.has(k.page)}" style="margin:0"><img loading="lazy" alt="Trang ${k.page}" src="${url("/preview/thumb", {path: f.path, page: k.page, w: 440, password: state.passwords[f.path]})}"><div class="cap">Trang ${k.page} · ${lab[k.type]}</div></figure>`).join("")}</div>
      <p class="small muted" style="margin-top:14px">Đã chọn: ${r || "chưa chọn trang"} · OCR chỉ chạy trên các trang đã chọn.</p>`;
    $$(".th", c).forEach(t => { const tog = () => { const p = +t.dataset.pg; sel.has(p) ? sel.delete(p) : sel.add(p); draw(); }; t.onclick = tog; t.onkeydown = (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); tog(); } }; });
    $("#pg-scan").onclick = () => { sel.clear(); scans.forEach(p => sel.add(p)); draw(); };
    $("#pg-ocr").onclick = () => { state.sel = f.path; state.pipelines = [[{op: "ocr.to_pdf", options: {pages: compressRanges([...sel].sort((a, b) => a - b)), lang: "vie+eng", deskew: true, denoise: true, contrast: true}}]]; state.scope = "all"; location.hash = "#/workspace"; };
  };
  draw();
}

/* D30 · Làm sạch bản scan */
async function ocrClean(path) {
  const c = page({nav: "ocr", crumb: ["Làm sạch bản scan"]});
  const f = state.files.find(x => x.path === path); if (!f) { location.hash = "#/ocr"; return; }
  const step = (state.pipelines[0] || []).find(s => /^ocr\./.test(s.op)) || {op: "ocr.to_pdf", options: {}};
  const o = step.options = {deskew: true, denoise: true, contrast: true, crop_border: false, lang: "vie+eng", ...step.options};
  const pages = rangeList(o.pages, unitsOf(f)); let pg = pages[0] || 1; let applyAll = true; let res = null;
  const draw = () => {
    c.innerHTML = ph("Làm sạch bản scan", `${esc(f.name)} · Trang ${pg}`, `<button class="btn lg" id="cl-batch" title="Chạy OCR cho mọi tệp phù hợp trong lô, không qua bước soát">${ic("batch")}Chạy OCR cả lô</button><button class="btn pri" id="cl-run">${ic("ocr")}Chạy OCR</button>`) + `<div class="grid g3" style="align-items:start">
      <div class="card" style="padding:12px 11px"><h2 style="margin:2px 0 10px">Ảnh scan gốc</h2>${paperImg(f.path, pg, 700)}</div>
      <div class="card" style="padding:12px 11px"><h2 style="margin:2px 0 10px">Sau làm sạch</h2>${res ? `<img class="paper doc-img" style="width:100%" alt="Trang sau làm sạch" src="${res.image}">` : `<div class="empty"><div class="progress indet"><i></i></div><p>Đang làm sạch…</p></div>`}</div>
      <div class="card"><h2>Tiền xử lý</h2>${fInput("angle", "Góc xoay (độ)", o.angle ?? "", "text", `placeholder="Tự động${res ? ` (${res.auto_angle > 0 ? "+" : ""}${String(res.auto_angle).replace(".", ",")}°)` : ""}"`)}
        ${fSelect("contrast", "Tương phản", [["1", "Tự động tăng"], ["", "Giữ nguyên"]], o.contrast ? "1" : "")}${fCheck("crop_border", "Cắt viền tự động", o.crop_border)}${fCheck("denoise", "Giảm nhiễu", o.denoise)}
        ${fSelect("apply", "Áp dụng", [["all", `Tất cả trang đã chọn · ${compressRanges(pages).replace(/-/g, "–")}`], ["one", `Chỉ trang ${pg}`]], applyAll ? "all" : "one")}
        <div class="row"><button class="btn xs" id="cl-prev" aria-label="Trang trước">${ic("chevl")}</button><span class="small b">Trang ${pg}</span><button class="btn xs" id="cl-next" aria-label="Trang sau">${ic("chevr")}</button></div></div></div>`;
    $$("[data-k]", c).forEach(x => x.onchange = () => { const k = x.dataset.k; if (k === "apply") applyAll = x.value === "all"; else if (k === "contrast") o.contrast = !!x.value;
      else if (k === "angle") { const v = x.value.replace(",", ".").replace("°", "").trim(); if (v === "" || isNaN(+v)) delete o.angle; else o.angle = +v; } else o[k] = x.checked; res = null; draw(); load(); });
    $("#cl-prev").onclick = () => { const i = pages.indexOf(pg); if (i > 0) { pg = pages[i - 1]; res = null; draw(); load(); } };
    $("#cl-next").onclick = () => { const i = pages.indexOf(pg); if (i < pages.length - 1) { pg = pages[i + 1]; res = null; draw(); load(); } };
    $("#cl-batch").onclick = () => { step.options = {...o}; startBatch(); };
    $("#cl-run").onclick = async () => { const opts = {...o, pages: applyAll ? (o.pages || "") : String(pg), skip_text_pages: false};
      const r = await guard(() => api("/ocr/session", {method: "POST", body: {path: f.path, options: opts, password: state.passwords[f.path]}}));
      if (r) { state.ocrPw = state.passwords[f.path]; state.ocrTarget = step.op; location.hash = "#/ocr/review/" + r.id; } };
  };
  const load = async () => { const r = await guard(() => api("/ocr/preprocess", {method: "POST", body: {path: f.path, page: pg, options: o, password: state.passwords[f.path]}})); if (r && location.hash.startsWith("#/ocr/clean")) { res = r; draw(); } };
  draw(); load();
}

/* D31 · Soát và sửa OCR (và D31-low-confidence) */
async function ocrReview(sid) {
  const c = page({nav: "ocr", crumb: ["Soát và sửa OCR"]});
  const s0 = await guard(() => api("/ocr/session/" + sid)); if (!s0) return;
  if (s0.status === "running") { c.innerHTML = ph("Đang OCR…", "Nhận diện chữ trên máy") + `<div class="card"><div class="progress ${s0.total ? "" : "indet"}"><i style="width:${s0.total ? Math.round(100 * s0.done / s0.total) : 0}%"></i></div><p class="muted">${esc(s0.label || "")} ${s0.total ? `· ${s0.done}/${s0.total} trang` : "· đang chờ engine"}</p></div>`; pollTimer = setTimeout(() => ocrReview(sid), 900); return; }
  if (s0.status === "error") { c.innerHTML = ph("Soát và sửa OCR", "") + alertBox(`${esc(s0.error)}${s0.hint ? " — " + esc(s0.hint) : ""}`, "err") + `<a class="btn" href="#/ocr">${ic("chevl")}Quay lại</a>`; return; }
  const s = s0.session; const pages = Object.values(s.pages).filter(p => !p.skipped).sort((a, b) => a.page - b.page);
  if (!pages.length) { c.innerHTML = ph("Soát và sửa OCR", esc(base(s.source))) + alertBox("Các trang đã chọn đều có lớp chữ sẵn — không cần OCR.", "ok"); return; }
  let cur = state.ocrPage && s.pages[state.ocrPage] && !s.pages[state.ocrPage].skipped ? +state.ocrPage : pages[0].page; let onlyLow = false, active = null, saved = false;   // saved: giờ lưu hiệu đính gần nhất của trang đang xem
  const low = (l) => l.conf < 70 || l.flagged;
  const draw = () => {
    const pg = s.pages[cur]; const W = pg.width, H = pg.height; const lows = pg.lines.filter(low);
    const list = onlyLow ? lows : pg.lines;
    c.innerHTML = ph("Soát và sửa OCR", esc(base(s.source)), `<select class="in" id="rv-pg" style="width:auto;height:40px">${pages.map(p => opt(p.page, `Trang ${p.page}${p.mean_conf != null ? ` · tin cậy ${Math.round(p.mean_conf)}` : ""}`, cur)).join("")}</select><a class="btn pri" href="#/ocr/export/${sid}">${ic("arrow")}Xem trước bản xuất</a>`) + `<div class="grid g2" style="align-items:start">
      <div class="card"><h2>Ảnh nguồn · Trang ${cur}</h2><div class="ocr-wrap paper" id="rv-img" style="max-width:420px"><img src="${url(`/ocr/session/${sid}/image/${cur}`)}" alt="Trang ${cur}" draggable="false">
        ${pg.lines.map(l => `<div class="obox ${low(l) ? "low" : ""} ${l.id === active ? "hl" : ""}" data-l="${l.id}" style="left:${100 * l.bbox[0] / W}%;top:${100 * l.bbox[1] / H}%;width:${100 * (l.bbox[2] - l.bbox[0]) / W}%;height:${100 * (l.bbox[3] - l.bbox[1]) / H}%" title="${esc(l.text)} · tin cậy ${Math.round(l.conf)}"></div>`).join("")}</div>
        <div class="row" style="margin-top:12px"><button class="btn" id="rv-rerun">${ic("rotate")}Chạy lại trang</button><button class="btn" id="rv-region" disabled>${ic("crop")}Chạy lại vùng đã khoanh</button></div><p class="small muted">Kéo chuột trên ảnh để khoanh vùng cần nhận diện lại.</p></div>
      <div class="card"><h2>Văn bản OCR · Trang ${cur}</h2><div class="row" style="margin-bottom:14px">${lows.length ? pill(`Cần soát ${lows.length} vùng`, "warn") : pill("Không có vùng cần soát", "ok")}<button class="btn" id="rv-next" ${lows.length ? "" : "disabled"}>${ic("chevr")}Vùng tiếp theo</button>
          <label class="chk" style="margin:0 0 0 auto"><input type="checkbox" id="rv-low" ${onlyLow ? "checked" : ""}> Chỉ vùng cần soát</label></div>
        <div class="ocr-edit" id="rv-text">${list.map(l => `<div class="oline ${low(l) ? "low" : ""} ${l.corrected != null ? "edited" : ""} ${l.id === active ? "hl" : ""}" data-l="${l.id}"><span class="cf" title="Độ tin cậy">${Math.round(l.conf)}</span><input value="${esc(l.corrected ?? l.text)}" data-orig="${esc(l.text)}" aria-label="Dòng OCR"></div>`).join("") || `<p class="muted">Không nhận được chữ trên trang này.</p>`}</div>
        ${saved ? alertBox(`Đã lưu hiệu đính trang ${cur} lúc ${saved}. Bản xuất PDF/TXT sẽ dùng chữ đã sửa.`, "ok") : ""}
        <div class="row"><button class="btn lg" id="rv-prev">${ic("chevl")}Soát trang trước</button><button class="btn pri" id="rv-save">${ic("check")}Lưu hiệu đính</button></div></div></div>`;
    const focusLine = (id, scroll) => { active = id; $$(".hl", c).forEach(x => x.classList.remove("hl")); $$(`[data-l="${id}"]`, c).forEach(x => { x.classList.add("hl"); if (scroll && x.classList.contains("oline")) x.scrollIntoView({block: "center"}); }); };
    $$("#rv-text .oline", c).forEach(el => { const i = $("input", el); i.onfocus = () => focusLine(el.dataset.l); i.onchange = async () => { await api(`/ocr/session/${sid}/line`, {method: "POST", body: {page: cur, line_id: el.dataset.l, text: i.value}});
      const l = pg.lines.find(x => x.id === el.dataset.l); l.corrected = i.value === l.text ? null : i.value; el.classList.toggle("edited", l.corrected != null); }; });
    $$("#rv-img .obox", c).forEach(b => b.onclick = () => { focusLine(b.dataset.l, true); const i = $(`#rv-text [data-l="${b.dataset.l}"] input`, c); if (i) i.focus(); });
    $("#rv-pg").onchange = (e) => { cur = +e.target.value; state.ocrPage = cur; active = null; saved = false; draw(); };
    $("#rv-low").onchange = (e) => { onlyLow = e.target.checked; draw(); };
    $("#rv-next").onclick = () => { const ids = lows.map(l => l.id); const i = ids.indexOf(active); const nx = ids[(i + 1) % ids.length]; focusLine(nx, true); const inp = $(`#rv-text [data-l="${nx}"] input`, c); if (inp) inp.focus(); };
    $("#rv-prev").onclick = () => { const i = pages.findIndex(p => p.page === cur); if (i > 0) { cur = pages[i - 1].page; state.ocrPage = cur; saved = false; draw(); } else toast("Đây là trang đầu"); };
    // BUG-1476: trước đây chỉ bật một khung "Đã cập nhật chữ ở vùng đang chọn" — đã hiện từ lần lưu trước thì bấm lại không đổi gì,
    // chữ cũng không nói "đã lưu", lỗi API thì im lặng → người dùng tưởng không lưu. Giờ: khóa nút khi đang lưu, toast + giờ lưu, lỗi báo qua guard.
    $("#rv-save").onclick = async () => { const btn = $("#rv-save"); btn.disabled = true;
      const ok = await guard(async () => { for (const el of $$("#rv-text .oline", c)) { const i = $("input", el); const l = pg.lines.find(x => x.id === el.dataset.l); const v = i.value === l.text ? null : i.value;
        if (v !== l.corrected || (v === null && l.corrected !== null)) { await api(`/ocr/session/${sid}/line`, {method: "POST", body: {page: cur, line_id: l.id, text: i.value, flagged: false}}); l.corrected = v; } l.flagged = false; }
        return true; });
      btn.disabled = false; if (!ok) return;
      const n = pg.lines.filter(l => l.corrected != null).length;
      saved = new Date().toLocaleTimeString("vi-VN"); draw(); toast(`Đã lưu hiệu đính trang ${cur}${n ? ` · ${n} dòng đã sửa` : ""}`); };
    $("#rv-rerun").onclick = async () => { toast("Đang nhận diện lại trang…"); const r = await guard(() => api(`/ocr/session/${sid}/rerun`, {method: "POST", body: {page: cur, password: state.ocrPw}})); if (r) { s.pages[cur] = r; draw(); } };
    const box = $("#rv-img"); let st = null, sel = null, rect = null;
    box.onmousedown = (e) => { if (e.target.classList.contains("obox")) return; const r = box.getBoundingClientRect(); st = [e.clientX - r.left, e.clientY - r.top]; sel && sel.remove(); sel = document.createElement("div"); sel.className = "osel"; box.append(sel); e.preventDefault(); };
    box.onmousemove = (e) => { if (!st) return; const r = box.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; Object.assign(sel.style, {left: Math.min(x, st[0]) + "px", top: Math.min(y, st[1]) + "px", width: Math.abs(x - st[0]) + "px", height: Math.abs(y - st[1]) + "px"}); };
    box.onmouseup = (e) => { if (!st) return; const r = box.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; const k = W / r.width; rect = [Math.min(x, st[0]) * k, Math.min(y, st[1]) * k, Math.max(x, st[0]) * k, Math.max(y, st[1]) * k]; st = null; $("#rv-region").disabled = rect[2] - rect[0] < 10; };
    $("#rv-region").onclick = async () => { const r = await guard(() => api(`/ocr/session/${sid}/rerun`, {method: "POST", body: {page: cur, rect, password: state.ocrPw}})); if (r) { s.pages[cur] = r; draw(); } };
  };
  draw();
}

/* D32 · PDF tìm kiếm được */
async function ocrExport(sid) {
  const c = page({nav: "ocr", crumb: ["PDF tìm kiếm được"]});
  const s0 = await guard(() => api("/ocr/session/" + sid)); if (!s0 || !s0.session) return;
  const s = s0.session; const done = Object.values(s.pages).filter(p => !p.skipped);
  c.innerHTML = ph("PDF tìm kiếm được", esc(base(s.source))) + `<div class="card empty"><div class="progress indet"><i></i></div><p>Đang dựng bản xem trước có lớp chữ…</p></div>`;
  const r = await guard(() => api("/preview/convert", {method: "POST", body: {path: s.source, op: "ocr.to_pdf", options: {session_id: sid}, password: state.ocrPw}})); if (!r) return;
  const out = r.outputs[0].path; const first = done.map(p => p.lines.find(l => (l.corrected ?? l.text).trim().length > 6)).find(Boolean);
  let q = first ? (first.corrected ?? first.text) : ""; let hits = null, page_ = done[0] ? done[0].page : 1;
  const o = state.ocrOut = state.ocrOut || {op: state.ocrTarget || "ocr.to_pdf", txt: true};
  const search = async () => { hits = q ? await guard(() => api("/pdf/search", {method: "POST", body: {path: out, query: q}})) : null; if (hits && hits.hits.length) page_ = hits.hits[0].page; draw(); };
  const draw = () => {
    const h = hits ? hits.hits.filter(x => x.page === page_) : [];
    c.innerHTML = ph("PDF tìm kiếm được", esc(base(s.source))) + `<div class="grid g2" style="align-items:start">
      <div class="card"><h2>Xem trước trang có lớp chữ</h2><div class="search" style="position:relative;margin-bottom:14px">${ic("search")}<input class="in hot" id="ex-q" value="${esc(q)}" placeholder="Tìm chữ trong bản xuất" style="padding-left:40px" aria-label="Tìm chữ"></div>
        <div style="position:relative;max-width:400px">${paperImg(out, page_, 800)}${h.map(x => `<div class="hl-box" style="left:${100 * x.rect[0] / x.size[0]}%;top:${100 * x.rect[1] / x.size[1]}%;width:${100 * (x.rect[2] - x.rect[0]) / x.size[0]}%;height:${100 * (x.rect[3] - x.rect[1]) / x.size[1]}%"></div>`).join("")}</div></div>
      <div class="card"><h2>Đầu ra đã kiểm tra</h2>${hits ? (hits.hits.length ? alertBox(`Tìm thấy ${hits.hits.length} kết quả tại trang ${[...new Set(hits.hits.map(x => x.page))].join(", ")}.`, "ok") : alertBox("Không tìm thấy chuỗi trong lớp chữ.", "warn")) : ""}
        ${fInput("pages", "Trang đã OCR", `${done.length} / ${hits ? hits.pages : Object.keys(s.pages).length}`, "text", "readonly")}
        ${fSelect("op", "Định dạng đích", [["ocr.to_pdf", "PDF tìm kiếm được"], ["ocr.to_docx", "DOCX dựng lại"], ["ocr.to_md", "Markdown có nguồn"], ["ocr.to_txt", "TXT"]], o.op, true)}
        ${o.op !== "ocr.to_txt" ? fCheck("txt", "Xuất thêm TXT", o.txt) : ""}${fPath("dir", "Thư mục đầu ra", state.output.dir)}<button class="btn pri block" id="ex-go">${ic("down")}Xuất ${{"ocr.to_pdf": "PDF", "ocr.to_docx": "DOCX", "ocr.to_md": "Markdown", "ocr.to_txt": "TXT"}[o.op]}</button></div></div>`;
    bindPaths(c, (k, v) => { state.output = {...state.output, dir: v, mode: "folder"}; });
    $("#ex-q").onkeydown = (e) => { if (e.key === "Enter") { q = e.target.value; search(); } };
    $$("[data-k=op],[data-k=txt]", c).forEach(x => x.onchange = () => { o[x.dataset.k] = x.type === "checkbox" ? x.checked : x.value; draw(); });
    $("#ex-go").onclick = async () => { const pipes = [[{op: o.op, options: {session_id: sid}}]]; if (o.txt && o.op !== "ocr.to_txt") pipes.push([{op: "ocr.to_txt", options: {session_id: sid}}]);
      const r2 = await guard(() => api("/jobs", {method: "POST", body: {files: [{path: s.source}], config: {pipelines: pipes, output: state.output}, passwords: state.ocrPw ? {[s.source]: state.ocrPw} : {}, name: "OCR · " + base(s.source)}}));
      if (r2) location.hash = "#/job/" + r2.id; };
  };
  search();
}

/* D33 · Khoanh vùng bảng */
route("tables", async (sub) => {
  if (sub === "grid") return tableGrid();
  const c = page({nav: "ocr", crumb: ["Khoanh vùng bảng"]});
  const f = sourceFile(["pdf"]); if (!f) { c.innerHTML = ph("Khoanh vùng bảng", "Chọn PDF có bảng."); return pickSource(c, ["pdf"], "Nhận diện lưới bảng trong PDF có chữ hoặc scan."); }
  const t = state.tbl && state.tbl.path === f.path ? state.tbl : (state.tbl = {path: f.path, page: 1, region: null, grid: null, showCols: true, markLow: true, ocr: false});
  const inf = await pdfInfo(f); const n = (inf.pages || []).length || 1; const sizes = inf.page_sizes || [];
  const detect = async () => { t.grid = await guard(() => api("/tables/detect", {method: "POST", body: {path: f.path, page: t.page, region: t.region, force_ocr: t.ocr, password: state.passwords[f.path]}})); draw(); };
  const draw = () => {
    const g = t.grid; const sz = sizes[t.page - 1] || [595, 842]; const reg = t.region || (g && g.region);
    const pct = (r) => `left:${100 * r[0] / sz[0]}%;top:${100 * r[1] / sz[1]}%;width:${100 * (r[2] - r[0]) / sz[0]}%;height:${100 * (r[3] - r[1]) / sz[1]}%`;
    c.innerHTML = ph("Khoanh vùng bảng", esc(f.name)) + `<div class="grid g2" style="align-items:start">
      <div class="card"><h2>Trang PDF và vùng nhận diện</h2><div style="position:relative;max-width:400px" id="tb-pg">${paperImg(f.path, t.page, 800, 'draggable="false"')}
        ${reg ? `<div class="region" style="${pct(reg)}"></div>` : ""}${g && t.showCols ? g.cols.slice(1, -1).map(x => `<div style="position:absolute;left:${100 * x / sz[0]}%;top:${100 * reg[1] / sz[1]}%;height:${100 * (reg[3] - reg[1]) / sz[1]}%;border-left:1px dashed var(--brand)"></div>`).join("") : ""}</div>
        <p class="small muted">Kéo chuột trên trang để khoanh vùng bảng; bỏ trống để tự tìm.</p></div>
      <div class="card"><h2>Nhận diện lưới</h2>${fSelect("page", "Trang", [...Array(n).keys()].map(i => [i + 1, `${i + 1} / ${n}`]), t.page)}
        ${g ? alertBox(`Đã nhận ${g.cols.length - 1} cột, ${g.rows.length - 1} hàng${g.merges.length ? `. Kiểm tra ${g.merges.length} ô gộp (hàng tiêu đề/tổng)` : ""}${g.source === "ocr" ? " · chữ lấy từ OCR" : ""}.`, g.merges.length || g.source === "ocr" ? "warn" : "ok") : alertBox("Chưa nhận diện. Bấm Nhận diện lưới.", "", "info")}
        ${fCheck("showCols", "Hiện ranh giới cột", t.showCols)}${fCheck("markLow", "Đánh dấu dữ liệu mờ", t.markLow)}${fCheck("ocr", "Bắt buộc OCR (bảng scan)", t.ocr)}
        <div class="row" style="margin-bottom:14px"><button class="btn" id="tb-edit" ${g ? "" : "disabled"}>${ic("pencil")}Sửa ranh giới</button><button class="btn" id="tb-split" ${g && g.merges.length ? "" : "disabled"}>${ic("grid")}Tách ô</button><button class="btn" id="tb-det">${ic("rotate")}Nhận diện lưới</button></div>
        <button class="btn pri block" id="tb-open" ${g ? "" : "disabled"}>${ic("arrow")}Mở lưới dữ liệu</button></div></div>`;
    $$("[data-k]", c).forEach(x => x.onchange = () => { const k = x.dataset.k; if (k === "page") { t.page = +x.value; t.region = null; t.grid = null; detect(); } else { t[k] = x.checked; if (k === "ocr") detect(); else draw(); } });
    $("#tb-det").onclick = detect;
    $("#tb-split").onclick = async () => { t.grid.merges = []; t.grid = await api("/tables/refresh", {method: "POST", body: t.grid}); draw(); };
    $("#tb-edit").onclick = async () => { const v = await modal("Sửa ranh giới", `<label class="f"><span>Ranh cột (pt, cách nhau dấu phẩy)</span><input class="in mono" id="e-c" value="${t.grid.cols.map(x => Math.round(x)).join(", ")}"></label><label class="f"><span>Ranh hàng (pt)</span><input class="in mono" id="e-r" value="${t.grid.rows.map(x => Math.round(x)).join(", ")}"></label>`,
      [{label: "Hủy"}, {label: "Áp dụng", cls: "pri", value: (bg) => ({c: $("#e-c", bg).value, r: $("#e-r", bg).value})}]);
      if (v && v.c) { t.grid.cols = v.c.split(",").map(Number).filter(x => !isNaN(x)).sort((a, b) => a - b); t.grid.rows = v.r.split(",").map(Number).filter(x => !isNaN(x)).sort((a, b) => a - b); t.grid.edits = {}; t.grid = await api("/tables/refresh", {method: "POST", body: t.grid}); draw(); } };
    $("#tb-open").onclick = () => location.hash = "#/tables/grid";
    const box = $("#tb-pg"); let st = null, sel = null;
    box.onmousedown = (e) => { const r = box.getBoundingClientRect(); st = [e.clientX - r.left, e.clientY - r.top]; sel = document.createElement("div"); sel.className = "osel"; box.append(sel); e.preventDefault(); };
    box.onmousemove = (e) => { if (!st) return; const r = box.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; Object.assign(sel.style, {left: Math.min(x, st[0]) + "px", top: Math.min(y, st[1]) + "px", width: Math.abs(x - st[0]) + "px", height: Math.abs(y - st[1]) + "px"}); };
    box.onmouseup = (e) => { if (!st) return; const r = box.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; const k = sz[0] / r.width; const a = [Math.min(x, st[0]) * k, Math.min(y, st[1]) * k, Math.max(x, st[0]) * k, Math.max(y, st[1]) * k]; st = null; sel.remove();
      if (a[2] - a[0] > 12 && a[3] - a[1] > 8) { t.region = a; detect(); } };
  };
  draw(); if (!t.grid) detect();
});

/* D34 · Soát bảng và xuất Excel */
async function tableGrid() {
  const c = page({nav: "ocr", crumb: ["Soát bảng và xuất Excel"]});
  const t = state.tbl; if (!t || !t.grid) { location.hash = "#/tables"; return; }
  const g = t.grid; const f = state.files.find(x => x.path === t.path) || {name: base(t.path)};
  t.out = t.out || {target: "xlsx", sheet: `Trang${g.page}`}; let ms = null;
  const TY = [["code", "Text · giữ số 0 đầu"], ["text", "Text"], ["number", "Số thập phân"], ["date", "Ngày"]];
  const tyName = {code: "Text", text: "Text", number: "Số", date: "Ngày"};
  const draw = () => {
    const flags = {}; if (t.markLow) (g.flags || []).forEach(x => { if (x.row != null) flags[`${x.row},${x.col}`] = x.reason; });
    const hdr = g.cells[0] || [];
    c.innerHTML = ph("Soát bảng và xuất Excel", `Bảng 1 · ${esc(f.name)} · Trang ${g.page}`, `<button class="btn pri" id="tg-go">${ic("down")}Xuất bảng</button>`) + `<div class="grid g-main" style="align-items:start">
      <div class="card"><h2>Lưới có thể chỉnh sửa</h2><div class="tbl inner" style="overflow:auto;margin-bottom:14px"><table class="grid-ed"><thead><tr>${hdr.map((h, i) => `<th>${esc(h || "Cột " + (i + 1))} · ${tyName[g.types[i]] || "Text"}</th>`).join("")}</tr></thead>
        <tbody>${g.cells.slice(1).map((row, r) => `<tr>${row.map((v, ci) => `<td class="${flags[`${r + 1},${ci}`] ? "flag" : ""}" title="${esc(flags[`${r + 1},${ci}`] || "")}" data-rc="${r + 1},${ci}"><input value="${esc(v)}" data-cell="${r + 1},${ci}" aria-label="Ô hàng ${r + 2} cột ${ci + 1}"></td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <div class="row" style="margin-bottom:18px"><button class="btn" id="tg-merge">${ic("copy")}Gộp ô</button><button class="btn" id="tg-split">${ic("grid")}Tách ô</button><button class="btn" id="tg-type">${ic("pencil")}Sửa kiểu cột</button><span class="small muted">Shift + bấm để chọn vùng ô</span></div>
        <h2>Truy vết nguồn</h2><div class="li" style="border:0;padding-left:12px">${ft("pdf")}<div class="t"><b>${esc(f.name)}</b><small>Trang ${g.page} · Vùng bảng${g.source === "ocr" ? " · chữ từ OCR" : ""}</small></div></div></div>
      <div class="card"><h2>Định dạng đầu ra</h2>${fSelect("target", "Định dạng đích", [["xlsx", "XLSX"], ["csv", "CSV"], ["both", "XLSX + CSV"]], t.out.target, true)}${fInput("sheet", "Tên worksheet", t.out.sheet)}
        ${hdr.slice(0, 4).map((h, i) => fSelect("ty" + i, "Cột " + (h || i + 1), TY, (g.col_types || {})[i] || g.types[i])).join("")}${fPath("dir", "Thư mục đầu ra", state.output.dir)}</div></div>`;
    bindPaths(c, (k, v) => { state.output = {...state.output, dir: v, mode: "folder"}; });
    $$("[data-cell]", c).forEach(i => i.onchange = () => { g.edits = {...(g.edits || {}), [i.dataset.cell]: i.value}; const [r, ci] = i.dataset.cell.split(",").map(Number); g.cells[r][ci] = i.value; });
    $$("[data-rc]", c).forEach(td => td.onclick = (e) => { const [r, ci] = td.dataset.rc.split(",").map(Number); ms = e.shiftKey && ms ? [Math.min(ms[0], r), Math.min(ms[1], ci), Math.max(ms[2], r), Math.max(ms[3], ci)] : [r, ci, r, ci];
      $$("[data-rc]", c).forEach(x => { const [rr, cc] = x.dataset.rc.split(",").map(Number); x.classList.toggle("ms", rr >= ms[0] && rr <= ms[2] && cc >= ms[1] && cc <= ms[3]); }); });
    const refresh = async () => { Object.assign(g, await api("/tables/refresh", {method: "POST", body: g})); draw(); };
    $("#tg-merge").onclick = () => { if (!ms || (ms[0] === ms[2] && ms[1] === ms[3])) return toast("Chọn vùng nhiều ô (Shift + bấm)", true); g.merges = [...(g.merges || []), ms]; refresh(); };
    $("#tg-split").onclick = () => { g.merges = []; refresh(); };
    $("#tg-type").onclick = () => { const s = $("[data-k=ty0]", c); if (s) s.focus(); };
    $$("[data-k]", c).forEach(x => x.onchange = () => { const k = x.dataset.k; if (k.startsWith("ty")) { g.col_types = {...(g.col_types || {}), [k.slice(2)]: x.value}; refresh(); } else t.out[k] = x.value; });
    $("#tg-go").onclick = async () => { g.sheet_name = t.out.sheet; const targets = t.out.target === "both" ? ["xlsx", "csv"] : [t.out.target]; let last;
      for (const tg of targets) last = await guard(() => api("/tables/export", {method: "POST", body: {grids: [g], target: tg, output: state.output, passwords: state.passwords[t.path] ? {[t.path]: state.passwords[t.path]} : {}}}));
      if (last) location.hash = "#/job/" + last.id; };
  };
  draw();
}
