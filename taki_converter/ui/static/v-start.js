/* D01–D08: chào mừng, kiểm tra thành phần, trang chủ, thêm tệp, quét thư mục, kiểm tra đầu vào, chọn định dạng đích. */
"use strict";

/* D01 · Chào mừng */
route("welcome", async () => {
  const el = bare();
  const cards = [["docx", "pdf", "Giáo án"], ["pdf", "docx", "Biên tập PDF"], ["pdf", "xlsx", "Trích bảng"], ["png", "pdf", "Hồ sơ scan"]];
  el.innerHTML = `<div class="welcome"><div class="l"><span class="brand">${LOGO}<span>TAKI CONVERTER</span></span>
    <div class="mid"><h1>Chuyển đổi<br>tài liệu trên máy.</h1><p class="muted" style="font-size:15px;margin:0 0 22px">Gộp PDF, đổi định dạng và nhận diện chữ tiếng Việt. Xử lý nhiều tệp trong một lô.</p>
    <div class="row"><button class="btn pri" id="w-open">${ic("arrow")}Mở workspace</button><a class="btn lg" href="#/check">${ic("gear")}Kiểm tra thành phần</a></div></div></div>
    <div class="r" aria-hidden="true"><div class="tilt">${cards.map(([a, b, t]) => `<div class="card"><div class="row">${ft(a)}${ic("arrow")}${ft(b)}</div><b>${t}</b><span class="muted">Tài liệu xử lý trên thiết bị.</span></div>`).join("")}</div></div></div>`;
  $("#w-open").onclick = async () => { sessionStorage.setItem("taki.skipWelcome", "1"); await guard(() => api("/settings", {method: "PUT", body: {onboarding_done: true}})); state.status.settings.onboarding_done = true; location.hash = "#/"; render(); };
});

/* D02 · Kiểm tra thành phần */
route("check", async () => {
  const c = page({nav: "home", crumb: ["Kiểm tra thành phần"]});
  const st = await loadBase(true);
  const E = st.engines, langs = st.ocr_languages, chk = Object.fromEntries(st.checks.map(x => [x.id, x]));
  const rows = [
    ["doc", "Chuyển đổi Office", "DOCX, XLSX, PPTX → PDF", E.libreoffice.available ? ["Đã xác thực", "ok"] : ["Cần cài LibreOffice", "warn"]],
    ["image", "PDF và hình ảnh", "Gộp, xoay, trích và xuất PDF", E.pymupdf.available ? ["Sẵn sàng", "ok"] : ["Thiếu thành phần", "err"]],
    ["ocr", "OCR tiếng Việt", "Gói ngôn ngữ vi", langs.includes("vie") && E.tesseract.available ? ["Sẵn sàng", "ok"] : ["Có thể cài", "warn"]],
    ["ocr", "OCR tiếng Anh", "Gói ngôn ngữ en", langs.includes("eng") && E.tesseract.available ? ["Sẵn sàng", "ok"] : ["Có thể cài", "warn"]],
    ["list", "Markdown, HTML, EPUB", "Pandoc", E.pandoc.available ? ["Sẵn sàng", "ok"] : ["Có thể cài", "warn"]],
    ["layers", "Nén PDF và PDF/A", "Ghostscript", E.ghostscript.available ? ["Sẵn sàng", "ok"] : ["Có thể cài", "warn"]],
    ["target", "Quyền ghi", "Thư mục tạm và đầu ra", chk.tmp.ok && chk.out.ok ? ["Đã kiểm tra", "ok"] : ["Không ghi được", "err"]],
  ];
  c.innerHTML = ph("Kiểm tra thành phần", "Kiểm khả năng chạy trên thiết bị trước khi tạo lô.") + `<div class="grid g-main"><div class="card" style="padding:12px 16px">${rows.map(([i, t, s, [p, k]]) =>
    `<div class="li"><span class="ico">${ic(i)}</span><div class="t"><b>${t}</b><small>${s}</small></div>${pill(p, k)}</div>`).join("")}</div>
    <div class="card"><h2>Thiết lập offline</h2>${alertBox("Các tài liệu được xử lý trên máy.", "ok")}
    <div class="row"><button class="btn lg" id="ck-pack">${ic("up")}Cài từ gói offline</button><button class="btn pri" id="ck-open">${ic("arrow")}Mở ứng dụng</button></div>
    <p class="small muted" style="margin:14px 0 0">Thiếu thành phần chỉ ẩn các tuyến liên quan. Hướng dẫn cài ở <a href="#/settings/engines">Engine và gói OCR</a>.</p></div></div>`;
  $("#ck-pack").onclick = installOcrPack;
  $("#ck-open").onclick = async () => { await guard(() => api("/settings", {method: "PUT", body: {onboarding_done: true}})); state.status.settings.onboarding_done = true; location.hash = "#/"; };
});
async function installOcrPack() {
  const p = await pickOne({dirs: false, title: "Chọn tệp gói ngôn ngữ .traineddata"});
  if (!p) return;
  const r = await guard(() => api("/ocr/packs/install", {method: "POST", body: {path: p}}));
  if (r) { toast(`Đã cài gói ${r.code} · kiểm mẫu ${r.test.ok ? "đạt" : "chưa đạt"}`); await loadBase(true); render(); }
}

/* D03 · Trang chủ (và D03-empty) */
route("home", async () => {
  const c = page({nav: "home", crumb: ["Trang chủ"]});
  const [jobs, presets] = await Promise.all([api("/jobs?limit=5"), api("/presets")]);
  const empty = !jobs.length;
  const popular = [["docx", "pdf", "Word sang PDF", "office.doc_to_pdf"], ["pdf", "docx", "PDF sang Word", "pdf.to_docx"], ["pdf", "xlsx", "Trích bảng", "#/tables"], ["pptx", "png", "Xuất slide thành ảnh", "slides.to_png"]];
  const recent = [];
  for (const j of jobs.slice(0, 3)) { const d = await api("/jobs/" + j.id).catch(() => null); const o = d && d.tasks.flatMap(t => t.outputs || [])[0];
    recent.push({j, name: o ? base(o.path) : (d && d.tasks[0] ? base(d.tasks[0].inputs[0]) : j.name), fmt: o ? o.format : (d && d.tasks[0] ? (d.tasks[0].input_meta.formats || [])[0] : "")}); }
  const pIcon = {"khoa-hoc": "layers", "so-hoa": "ocr", "ai-agent": "spark", "boc-bang": "grid", email: "target", "slide-content": "image"};
  c.innerHTML = `<section class="hero"><div><h1>Chuyển đổi tài liệu hàng loạt</h1><p>Đổi định dạng, xử lý PDF và OCR tiếng Việt trong cùng một lô.</p>
    <div class="row"><button class="btn on" id="h-files">${ic("plus")}Thêm tệp</button><button class="btn" id="h-dir">${ic("folder")}Thêm thư mục</button>${empty ? `<button class="btn" id="h-demo">${ic("list")}Dùng tệp demo</button>` : ""}</div></div>
    <div class="drop" id="h-drop"><span class="up">${ic("up")}</span><h3>Kéo tệp hoặc thư mục vào đây</h3><p>PDF · Word · Excel · PowerPoint · Ảnh</p><label class="btn">${ic("plus")}Chọn tệp<input type="file" multiple hidden id="h-up"></label></div></section>
    <h2 class="sec-t">Chuyển đổi phổ biến</h2><div class="grid g4" style="margin-bottom:28px">${popular.map(([a, b, t, op]) => `<div class="card conv" data-op="${op}" tabindex="0" role="button"><div class="row">${ft(a)}${ic("arrow")}${ft(b)}</div><b>${t}</b><span class="open">${ic("ext")}Mở</span></div>`).join("")}</div>
    <h2 class="sec-t">Gần đây và preset</h2><div class="grid g-main" style="align-items:start">
    <div class="card" style="padding:${empty ? "16px" : "8px 16px"}">${empty ? `<div class="empty"><span class="ico">${ic("clock")}</span><h3>Chưa có lần chuyển đổi</h3><p>Kéo tệp vào vùng trên để bắt đầu.</p><button class="btn soft" id="h-demo2">${ic("list")}Mở tệp demo</button></div>`
      : recent.map(({j, name, fmt}) => `<a class="li click" href="#/job/${j.id}" style="color:inherit;text-decoration:none">${ft(fmt)}<div class="t"><b>${esc(name)}</b><small>${esc(j.name)} · ${fmtTime(j.created_at)}</small></div>${statusPill(j.status)}</a>`).join("")}</div>
    <div class="card"><h2>Preset làm việc</h2>${presets.slice(0, 2).map(p => `<div class="li click" data-preset="${p.id}"><span class="ico">${ic(pIcon[p.id] || "grid")}</span><div class="t"><b>${esc(p.name)}</b><small>${esc(p.data.description || "")}</small></div></div>`).join("")}</div></div>`;
  bindDrop($("#h-drop"), () => location.hash = "#/inputs");
  $("#h-up").onchange = async (e) => { await uploadFiles(e.target.files); location.hash = "#/inputs"; };
  $("#h-files").onclick = async () => { const p = await pickPaths({dirs: false, title: "Thêm tệp"}); if (p) { await addPaths(p); location.hash = "#/inputs"; } };
  $("#h-dir").onclick = () => location.hash = "#/scan";
  const demo = async () => { toast("Đang tạo bộ tệp demo (dữ liệu mẫu)…"); const r = await guard(() => api("/demo", {method: "POST"})); if (r) { state.batchName = "Lô demo"; await addPaths([r.root]); location.hash = "#/inputs"; } };
  if ($("#h-demo")) $("#h-demo").onclick = demo; if ($("#h-demo2")) $("#h-demo2").onclick = demo;
  $$(".conv").forEach(x => { const go = async () => { const op = x.dataset.op; if (op.startsWith("#")) { location.hash = op; return; }
    state.pipelines = [[{op, options: {}}]]; if (!state.files.length) { const p = await pickPaths({title: "Chọn tệp nguồn"}); if (!p) return; await addPaths(p); state.pipelines = [[{op, options: {}}]]; } location.hash = "#/workspace"; };
    x.onclick = go; x.onkeydown = (e) => e.key === "Enter" && go(); });
  $$("[data-preset]").forEach(x => x.onclick = () => { const p = presets.find(y => y.id === x.dataset.preset); applyPreset(p); });
});

/* D04 · Thêm tệp vào lô */
route("batch", async (sub) => {
  // #/batch/new = nút "Tạo lô": mở lô trống (BUG-1477); lô chưa chạy thì hỏi trước khi bỏ tệp
  if (sub === "new") { await startNewBatch(); history.replaceState(null, "", "#/batch"); return render(); }
  const c = page({nav: "batch", crumb: ["Thêm tệp vào lô"]});
  const fs = state.files;
  c.innerHTML = ph("Thêm tệp vào lô", esc(batchName()), `<button class="btn pri" id="b-next" ${fs.length ? "" : "disabled"}>${ic("arrow")}Tiếp tục</button>`) +
    `<div class="grid g-main" style="align-items:start"><div class="card" style="padding-bottom:10px"><div class="row" style="justify-content:space-between;align-items:center"><h2>${fs.length} tệp đã chọn</h2>${fs.length > 1 ? `<button class="btn ghost" id="b-clear">${ic("x")}Bỏ hết</button>` : ""}</div>
    ${fs.length ? fs.map(f => `<div class="li ${f.path === state.sel ? "sel" : ""} click" data-p="${esc(f.path)}">${ft(f.format)}<div class="t"><b>${esc(f.name)}</b><small>${esc(unitText(f))}</small></div>${f.path === state.sel ? `<span class="pill info plain" style="background:none">● Đã chọn</span>` : ""}<button class="icon-btn plain" data-rm="${esc(f.path)}" aria-label="Bỏ khỏi lô">${ic("x")}</button></div>`).join("")
      : `<div class="empty" style="padding:30px"><p>Chưa có tệp. Kéo tệp vào ô bên phải hoặc chọn từ máy.</p></div>`}</div>
    <div class="stack"><div class="drop-light" id="b-drop"><span class="ico">${ic("up")}</span><h3>Thêm tài liệu</h3><p class="muted" style="margin:0 0 12px">Kéo tệp PDF, Office hoặc ảnh vào lô.</p>
      <div class="row" style="justify-content:center"><button class="btn" id="b-pick">${ic("plus")}Chọn tệp</button><button class="btn" id="b-dir">${ic("folder")}Quét thư mục</button></div></div>
    <div><h2 class="sec-t" style="margin-bottom:10px">Kiểm tra đầu vào</h2>${alertBox(fs.length ? `Đã đọc định dạng thực của ${fs.length} tệp. <a href="#/inputs">Xem kết quả kiểm</a>` : "Định dạng thực được đọc ngay khi thêm tệp.", "", "info")}
    <label class="f"><span>Tên lô</span><input class="in" id="b-name" value="${esc(batchName())}"></label></div></div></div>`;
  bindDrop($("#b-drop"), render);
  $("#b-pick").onclick = () => addFilesFlow("#/batch");
  $("#b-dir").onclick = () => location.hash = "#/scan";
  $("#b-name").onchange = (e) => { state.batchName = e.target.value; };
  $("#b-next").onclick = () => location.hash = "#/inputs";
  $$("[data-p]").forEach(x => x.onclick = (e) => { if (e.target.closest("[data-rm]")) return; state.sel = x.dataset.p; render(); });
  $$("[data-rm]").forEach(x => x.onclick = () => { removeFile(x.dataset.rm); render(); });
  if ($("#b-clear")) $("#b-clear").onclick = async () => { if (await confirmBox("Bỏ hết tệp", `Bỏ cả ${fs.length} tệp khỏi lô? Tệp trên máy không bị xóa.`, "Bỏ hết", true)) { clearFiles(); render(); } };
});

/* D05 · Quét thư mục (và D05-scanning) */
route("scan", async () => {
  const c = page({nav: "batch", crumb: ["Quét thư mục"]});
  const sc = state.scanCfg = state.scanCfg || {src: "", recursive: true, keep: true, groups: {pdf: true, office: true, image: true}};
  const G = {pdf: ["pdf"], office: ["docx", "doc", "odt", "rtf", "xlsx", "xls", "ods", "pptx", "ppt", "odp", "csv", "tsv", "json", "txt", "md", "html", "epub"], image: ["png", "jpg", "jpeg", "tif", "tiff"]};
  let result = null, ctrl = null;
  const formats = () => Object.entries(sc.groups).filter(([, v]) => v).flatMap(([k]) => G[k]);
  const outDir = state.output.mode !== "beside" ? state.output.dir : "";
  const draw = (scanning = false) => {
    const tree = result ? buildTree(result.files.map(f => f.rel), base(sc.src)) : "";
    const skippedDirs = result ? result.skipped.filter(s => /đầu ra|symlink|quyền/.test(s.reason)) : [];
    c.innerHTML = ph("Quét thư mục", "Chọn nguồn, bộ lọc và cách giữ cây thư mục.") + `<div class="grid g-main" style="align-items:start">
      <div class="card"><h2>Cây thư mục nguồn</h2>${scanning ? `<div class="tree"><p class="b" style="margin:4px 0 10px">Đang quét… <span id="sc-n">đang đếm tệp</span></p><div class="progress indet"><i></i></div>
        <button class="btn" id="sc-stop" style="margin-top:14px">${ic("x")}Dừng quét</button></div>` : result ? `<div class="tree">${tree}${skippedDirs.map(s => `<div class="muted">${ic("folder")}${esc(base(s.path))} · bỏ qua</div>`).join("")}</div>`
        : `<div class="tree"><span class="muted">Chọn thư mục nguồn ở bên phải.</span></div>`}</div>
      <div class="card"><h2>Cấu hình quét</h2>${fPath("src", "Nguồn", sc.src)}
        ${fCheck("recursive", "Quét thư mục con", sc.recursive)}${fCheck("keep", "Giữ cấu trúc thư mục", sc.keep)}
        <div class="pills">${[["pdf", "PDF"], ["office", "Office"], ["image", "Ảnh"]].map(([k, l]) => `<button class="pill tab ${sc.groups[k] ? "on" : ""}" data-g="${k}">${l}</button>`).join("")}</div>
        ${result ? alertBox(`${result.files.length} tệp sẽ nhập${skippedDirs.length ? ` · ${skippedDirs.length} thư mục bị bỏ qua (thư mục đích/vòng lặp/thiếu quyền)` : ""}.`, "ok") : ""}
        <button class="btn pri block" id="sc-add" ${result && result.files.length ? "" : "disabled"}>${ic("arrow")}Thêm ${result ? result.files.length : 0} tệp</button></div></div>`;
    bindPaths(c, (k, v) => { sc.src = v; doScan(); });
    $$("[data-k=recursive],[data-k=keep]", c).forEach(x => x.onchange = () => { sc[x.dataset.k] = x.checked; if (sc.src) doScan(); });
    $$("[data-g]", c).forEach(b => b.onclick = () => { sc.groups[b.dataset.g] = !sc.groups[b.dataset.g]; if (sc.src) doScan(); else draw(); });
    if ($("#sc-stop")) $("#sc-stop").onclick = () => { ctrl && ctrl.abort(); result = null; draw(); };
    $("#sc-add").onclick = async () => { if (!sc.keep && state.output.mode === "mirror") state.output.mode = "folder"; if (sc.keep && state.output.mode === "folder") state.output.mode = "mirror";
      await addPaths([sc.src], {recursive: sc.recursive, formats: formats()}); location.hash = "#/inputs"; };
  };
  const doScan = async () => {
    if (!sc.src) return draw();
    draw(true); ctrl = new AbortController();
    try { result = await api("/scan", {method: "POST", body: {paths: [sc.src], recursive: sc.recursive, formats: formats(), exclude_dirs: outDir ? [outDir] : []}, signal: ctrl.signal}); }
    catch (e) { if (e.name !== "AbortError") toast(e.message, true); result = null; }
    draw();
  };
  if (sc.src) doScan(); else { draw(); const p = await pickOne({files: false, title: "Chọn thư mục nguồn"}); if (p) { sc.src = p; doScan(); } }
});
function buildTree(rels, rootName) {
  const root = {};
  for (const r of rels) { let n = root; const parts = r.split(/[\\/]/); parts.forEach((p, i) => { n[p] = n[p] || (i === parts.length - 1 ? null : {}); if (n[p]) n = n[p]; }); }
  const rows = [`<div>${ic("folder")}${esc(rootName)}</div>`];
  const walk = (node, d) => Object.keys(node).sort((a, b) => (node[a] === null) - (node[b] === null) || a.localeCompare(b, "vi")).forEach(k => {
    rows.push(`<div style="padding-left:${d * 18}px">${node[k] === null ? ic("doc") : ic("folder")}${esc(k)}</div>`); if (node[k]) walk(node[k], d + 1); });
  walk(root, 1);
  return rows.slice(0, 400).join("");
}

/* D06 · Kiểm tra đầu vào (mở D07 khi cần mật khẩu) */
route("inputs", async () => {
  const c = page({nav: "batch", crumb: ["Kiểm tra đầu vào"]});
  const R = {ok: ["Sẵn sàng", "ok"], needs_password: ["Cần mật khẩu", "warn"], mismatch: ["Sai phần mở rộng", "warn"], corrupt: ["Tệp hỏng", "err"], dup: ["Trùng một tệp", "warn"],
    unsupported: ["Không hỗ trợ", "err"], no_permission: ["Thiếu quyền đọc", "err"], not_ready: ["Chưa sẵn sàng", "warn"], missing: ["Không thấy tệp", "err"],
    too_large: ["Vượt giới hạn", "err"]};
  const draw = () => {
    c.innerHTML = ph("Kiểm tra đầu vào", "Tệp hợp lệ có thể tiếp tục khi tệp khác cần xử lý.", `<button class="btn lg" id="in-add">${ic("plus")}Thêm tệp</button><button class="btn pri" id="in-ws" ${state.files.length ? "" : "disabled"}>${ic("arrow")}Mở workspace</button>`) +
      (state.files.length ? `<div class="tbl"><table><thead><tr><th style="width:36%">Tệp nguồn</th><th>Loại thực</th><th>Kết quả kiểm</th><th>Hành động</th></tr></thead><tbody>${state.files.map(f => {
        const s = fileStatus(f); let [t, k] = R[s] || [s, ""];
        if (s === "ok" && f.scanPages) { t = `${f.scanPages} trang scan`; k = "info"; }
        const real = ["corrupt", "unsupported"].includes(s) ? (s === "corrupt" ? "Không đọc được" : (f.ext_format || "?").toUpperCase()) : (f.format || "").toUpperCase();
        const act = s === "needs_password" ? `<button class="btn" data-pw="${esc(f.path)}">${ic("target")}Nhập mật khẩu</button>`
          : s === "mismatch" ? `<button class="btn" data-type="${esc(f.path)}">${ic("gear")}Chọn lại loại</button>`
          : s === "dup" ? `<button class="btn" data-rm="${esc(f.path)}">${ic("x")}Bỏ bản sao</button>`
          : s === "too_large" ? `<button class="btn" data-rm="${esc(f.path)}">${ic("erase")}Bỏ khỏi lô</button><a class="btn ghost" href="#/settings">${ic("gear")}Đổi giới hạn</a>`
          : ["corrupt", "unsupported", "missing", "no_permission", "not_ready"].includes(s) ? `<button class="btn" data-rm="${esc(f.path)}">${ic("erase")}Bỏ khỏi lô</button>`
          : f.scanPages ? `<a class="btn ghost" href="#/ocr/pages/${encodeURIComponent(f.path)}">${ic("ext")}Kiểm trang</a>` : `<button class="btn ghost" data-view="${esc(f.path)}">${ic("ext")}Xem trước</button>`;
        return `<tr><td class="b" title="${esc(f.path)}">${esc(f.rel || f.name)}</td><td>${esc(real)}</td><td>${pill(t, k)}${s === "too_large" && f.issues && f.issues.length ? `<div class="small muted" style="margin-top:4px">${esc(f.issues[f.issues.length - 1])}</div>` : ""}</td><td>${act}</td></tr>`; }).join("")}</tbody></table></div>`
      : `<div class="card empty"><span class="ico">${ic("up")}</span><h3>Chưa có tệp trong lô</h3><p>Thêm tệp hoặc quét thư mục để bắt đầu.</p><a class="btn soft" href="#/batch">${ic("plus")}Thêm tệp</a></div>`);
    $("#in-add").onclick = () => addFilesFlow("#/inputs");
    $("#in-ws").onclick = () => location.hash = "#/workspace";
    $$("[data-pw]", c).forEach(b => b.onclick = async () => { await askPassword(b.dataset.pw); draw(); });
    $$("[data-rm]", c).forEach(b => b.onclick = () => { removeFile(b.dataset.rm); draw(); });
    $$("[data-view]", c).forEach(b => b.onclick = () => { state.sel = b.dataset.view; location.hash = "#/workspace"; });
    $$("[data-type]", c).forEach(b => b.onclick = async () => { const f = state.files.find(x => x.path === b.dataset.type);
      const v = await modal("Chọn lại loại tệp", `<p>Tệp <b>${esc(f.name)}</b> có phần mở rộng <b>.${esc(f.ext_format)}</b> nhưng nội dung thực là <b>${esc((f.format || "").toUpperCase())}</b>.</p><p class="muted">TAKI xử lý theo loại thực để tránh lỗi. Bạn có thể giữ hoặc bỏ tệp khỏi lô.</p>`,
        [{label: "Bỏ khỏi lô", icon: "erase", value: () => "rm"}, {label: `Dùng loại thực ${(f.format || "").toUpperCase()}`, cls: "pri", icon: "check", value: () => "ok"}]);
      if (v === "rm") removeFile(f.path); if (v === "ok") { f.status = "ok"; f.issues = []; } draw(); });
  };
  draw();
  setTimeout(() => { if (location.hash === "#/inputs" && !$(".mbg")) draw(); }, 1200);   // cập nhật số trang scan khi đã đếm xong
});

/* D08 · Chọn định dạng đích */
route("targets", async () => {
  const c = page({nav: "batch", crumb: ["Chọn định dạng đích"]});
  const sel = state.files.find(f => f.path === state.sel) || state.files[0];
  const fmts = sel ? [sel.format] : [];
  const scan = state.files.find(f => f.scanPages);
  const T = [["pdf", "PDF"], ["docx", "DOCX"], ["png", "PNG"], ["xlsx", "XLSX"], ["md", "Markdown"], ["epub", "EPUB"], ["txt", "TXT"], ["csv", "CSV"], ["jpg", "JPG"], ["html", "HTML"], ["pptx", "PPTX"], ["json", "JSON"]];
  const opsFor = (t) => state.caps.filter(cp => cp.target === t && fmts.every(f => cp.sources.includes(f)) && cp.group !== "pdftool" && cp.group !== "archive");
  const note = (t, ops) => { if (!sel) return "Thêm tệp để xem khả năng";
    if (!ops.length) return "Không khả dụng cho nguồn hiện tại"; const o = ops[0];
    if (o.status === "needs_component") return o.hint;
    if (sel.format === "pdf" && sel.scanPages && t === "docx") return "PDF scan cần OCR";
    if (t === "xlsx" && sel.format === "pdf") return "Mở công cụ trích bảng";
    if (t === "png" || t === "jpg") return "Xuất từng trang";
    if (t === "md") return "Giữ heading và nguồn";
    return `Sẵn sàng · ${o.fidelity === "cao" ? "giữ bố cục" : "mức trung thực " + o.fidelity}`; };
  const cur = (state.pipelines[0][0] || {}).op;
  let chosen = new Set(state.pipelines.filter(p => p[0]).map(p => (state.capIndex[p[0].op] || {}).target));
  const draw = () => {
    c.innerHTML = ph("Chọn định dạng đích", "Áp dụng cho tệp được chọn hoặc các tệp tương thích trong lô.", `<button class="btn pri" id="tg-apply">${ic("check")}Áp dụng</button>`) +
      (scan ? alertBox(`${esc(scan.name)} có ${scan.scanPages} trang scan. Gợi ý PDF tìm kiếm được.`, "", "info") : "") +
      `<div class="grid g3" style="margin-bottom:16px">${T.map(([t, l]) => { const ops = opsFor(t); const dis = !ops.length || ops[0].status === "needs_component";
        return `<label class="choice ${chosen.has(t) ? "on" : ""}" style="margin:0;${dis ? "opacity:.65" : ""}"><span class="chk" style="margin:0 0 10px"><input type="checkbox" data-t="${t}" ${chosen.has(t) ? "checked" : ""} ${dis ? "disabled" : ""}> ${l}</span><small>${esc(note(t, ops))}</small></label>`; }).join("")}</div>
      ${fSelect("scope", "Phạm vi áp dụng", [["all", "Các tệp tương thích trong lô"], ["file", "Chỉ tệp đang chọn" + (sel ? ` (${sel.name})` : "")]], state.scope === "file" ? "file" : "all")}`;
    $$("[data-t]", c).forEach(x => x.onchange = () => { x.checked ? chosen.add(x.dataset.t) : chosen.delete(x.dataset.t); draw(); });
    $("#tg-apply").onclick = () => {
      const scope = $("[data-k=scope]", c).value;
      const pipes = [...chosen].map(t => { const o = t === "xlsx" && sel && sel.format === "pdf" ? "tables.to_xlsx" : (t === "pdf" && sel && sel.scanPages && sel.format === "pdf") ? "ocr.to_pdf" : (opsFor(t)[0] || {}).id; return o ? [{op: o, options: {}}] : null; }).filter(Boolean);
      if (!pipes.length) return toast("Chọn ít nhất một định dạng", true);
      if (scope === "file" && sel) { state.perFile[sel.path] = {steps: pipes[0]}; state.scope = "file"; } else { state.pipelines = pipes; state.scope = "all"; }
      location.hash = "#/workspace";
    };
  };
  if (!chosen.size && cur) chosen.add((state.capIndex[cur] || {}).target);
  draw();
});
