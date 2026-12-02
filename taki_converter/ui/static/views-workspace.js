/* Workspace ba vùng: hàng đợi tệp · xem trước · cấu hình đích (F02, F03, F04–F09, F12, F14). */
"use strict";

function fileFormats(files) { return [...new Set(files.map(f => f.format).filter(Boolean))]; }
function routesFor(formats) {
  if (!formats.length) return state.caps;
  const all = state.caps.filter(c => formats.every(f => c.sources.includes(f)));
  const partial = state.caps.filter(c => !all.includes(c) && formats.some(f => c.sources.includes(f))).map(c => ({...c, partial: true}));
  return [...all, ...partial];
}
function suggestPipeline() {
  const fmts = fileFormats(state.files);
  let op = null;
  if (fmts.length === 1) {
    const pref = {docx: "office.doc_to_pdf", doc: "office.doc_to_pdf", odt: "office.doc_to_pdf", rtf: "office.doc_to_pdf", xlsx: "sheet.to_pdf",
      xls: "sheet.to_pdf", ods: "sheet.to_pdf", pptx: "slides.to_pdf", ppt: "slides.to_pdf", odp: "slides.to_pdf", csv: "data.to_xlsx", tsv: "data.to_xlsx",
      json: "data.to_xlsx", pdf: "pdf.to_docx", png: "images.to_pdf", jpg: "images.to_pdf", tiff: "images.to_pdf", md: "text.to_docx", html: "text.to_pdf",
      txt: "text.to_docx", epub: "epub.to_pdf"}[fmts[0]];
    op = pref;
  } else if (fmts.length > 1) op = "auto.to_pdf";
  if (op && state.capIndex[op] && state.capIndex[op].status !== "needs_component") state.pipelines = [[{op, options: {}}]];
}
function scopeFiles() {
  if (state.scope === "file") return state.files.filter(f => f.path === state.sel);
  if (state.scope === "group") { const sel = state.files.find(f => f.path === state.sel); const g = sel && GROUP_OF[sel.format]; return state.files.filter(f => GROUP_OF[f.format] === g); }
  return state.files.filter(f => !["corrupt", "unsupported", "missing"].includes(f.status));
}
function editablePipelines() {
  if (state.scope === "file" && state.sel) {
    const pf = state.perFile[state.sel];
    if (!pf) state.perFile[state.sel] = {steps: JSON.parse(JSON.stringify(state.pipelines[0] || []))};
    return [state.perFile[state.sel].steps];
  }
  return state.pipelines;
}
function buildConfig(extra = {}) {
  const perGroup = {};
  for (const [g, o] of Object.entries(state.perGroup)) if (Object.keys(o).length) perGroup[g] = o;
  return {pipelines: state.pipelines.filter(p => p.length), output: state.output, per_file: state.perFile, per_group: perGroup,
    error_policy: state.errorPolicy || "continue", max_retries: 1, combine: state.combine, ...extra};
}
const runnableFiles = () => state.files.map(f => ({path: f.path, root: f.root, rel: f.rel}));

route("workspace", async (main) => {
  const tool = state.toolOp ? state.capIndex[state.toolOp] : null;
  main.innerHTML = `
  <div class="row" style="margin-bottom:10px"><h1 style="margin:0">${tool ? esc(tool.label) : "Chuyển đổi lô"}</h1>
    ${tool ? `<span class="badge info">Công cụ PDF</span><button class="small ghost" id="exit-tool">✕ Thoát chế độ công cụ</button>` : ""}
    <span class="spacer"></span>
    <button class="drawer-btn" data-drawer="ws-left">☰ Tệp</button><button class="drawer-btn" data-drawer="ws-right">⚙ Cấu hình</button>
  </div>
  <div class="ws">
    <section class="pane drawer" id="ws-left" aria-label="Hàng đợi tệp">
      <header><h2>Tệp (<span id="q-count">0</span>)</h2><span class="spacer"></span>
        <button class="small" id="q-add" title="Ctrl+O">＋ Thêm</button>
        <label class="btn small" title="Tải tệp vào ứng dụng">⬆<input type="file" multiple hidden id="q-up"></label>
        <button class="small ghost" id="q-clear" title="Xóa danh sách">🗑</button><button class="small ghost drawer-btn" data-drawer="ws-left" aria-label="Đóng">✕</button></header>
      <div class="body" id="q-drop">
        <div class="row" style="margin-bottom:8px"><input id="q-filter" placeholder="Lọc theo tên…" style="flex:1;width:auto" aria-label="Lọc tệp">
          <select id="q-sort" style="width:auto" aria-label="Sắp xếp"><option value="">Thứ tự thêm</option><option value="name">Tên</option><option value="format">Định dạng</option><option value="status">Trạng thái</option><option value="size">Kích thước</option></select></div>
        <div id="q-list"></div>
      </div>
      <footer class="small muted" id="q-foot"></footer>
    </section>
    <section class="pane" aria-label="Xem trước">
      <header><div class="tabs" style="margin:0;border:0" role="tablist">
        <button data-tab="pages">Trang</button><button data-tab="info">Thông tin</button><button data-tab="data">Dữ liệu</button><button data-tab="text">Văn bản</button><button data-tab="plan">Kế hoạch & kiểm trước</button></div></header>
      <div class="body" id="pv"></div>
    </section>
    <section class="pane drawer right" id="ws-right" aria-label="Cấu hình đầu ra">
      <header><h2>Đầu ra</h2><span class="spacer"></span><select id="scope" style="width:auto" aria-label="Phạm vi áp dụng"></select><button class="small ghost drawer-btn" data-drawer="ws-right" aria-label="Đóng">✕</button></header>
      <div class="body" id="cfg"></div>
      <footer class="sticky-run">
        <span class="small" id="run-info"></span><span class="spacer"></span>
        <button id="btn-sample" title="Chạy thử 1 tệp đầu">Chạy thử</button>
        <button class="primary" id="btn-run" title="Ctrl+Enter">▶ Chạy lô</button>
      </footer>
    </section>
  </div>`;
  $$("[data-drawer]").forEach(b => b.onclick = () => $("#" + b.dataset.drawer).classList.toggle("open"));
  if (tool) $("#exit-tool").onclick = () => { state.toolOp = null; state.pipelines = [[]]; suggestPipeline(); render(); };
  bindDrop($("#q-drop"));
  $("#q-add").onclick = async () => { const p = await pickPaths(); if (p) { await addPaths(p); drawAll(); } };
  $("#q-up").onchange = async (e) => { await uploadFiles(e.target.files); drawAll(); };
  $("#q-clear").onclick = async () => { if (state.files.length && await confirmBox("Xóa danh sách", "Bỏ tất cả tệp khỏi lô? (Tệp trên đĩa không bị xóa)")) { state.files = []; state.sel = null; state.perFile = {}; drawAll(); } };
  $("#q-filter").oninput = drawQueue; $("#q-sort").onchange = drawQueue;
  $$("[data-tab]").forEach(b => b.onclick = () => { state.previewTab = b.dataset.tab; drawPreview(); });
  $("#scope").onchange = (e) => { state.scope = e.target.value; drawConfig(); };
  $("#btn-run").onclick = () => runBatch(false);
  $("#btn-sample").onclick = () => runBatch(true);
  drawAll();
});

function drawAll() { drawQueue(); drawPreview(); drawConfig(); }

function drawQueue() {
  const list = $("#q-list"); if (!list) return;
  let files = state.files.map((f, i) => ({...f, _i: i}));
  const flt = ($("#q-filter").value || "").toLowerCase();
  if (flt) files = files.filter(f => (f.rel || f.name).toLowerCase().includes(flt));
  const s = $("#q-sort").value;
  if (s) files.sort((a, b) => s === "size" ? (b.size || 0) - (a.size || 0) : String(a[s === "name" ? "name" : s] || "").localeCompare(String(b[s === "name" ? "name" : s] || ""), "vi"));
  $("#q-count").textContent = state.files.length;
  list.innerHTML = files.length ? files.map(f => `
    <div class="qitem ${f.path === state.sel ? "sel" : ""}" data-p="${esc(f.path)}" tabindex="0" title="${esc((f.issues || []).join("\n"))}">
      ${fmtTag(f.format)}
      <div style="min-width:0"><div class="nm">${esc(f.name)}</div><div class="rel">${esc(f.rel && f.rel !== f.name ? f.rel : fmtSize(f.size))}${state.perFile[f.path] ? ' · <b>cấu hình riêng</b>' : ""}</div>
        ${(f.issues || []).length ? `<div class="small" style="color:var(--warn)">${esc(f.issues[0])}</div>` : ""}</div>
      <div class="row" style="gap:4px">${badge(state.passwords[f.path] && f.status === "needs_password" ? "ok" : f.status)}
        ${f.status === "needs_password" ? `<button class="small" data-pw="${esc(f.path)}" title="Nhập mật khẩu">🔑</button>` : ""}
        <button class="small ghost" data-up="${f._i}" aria-label="Lên">↑</button><button class="small ghost" data-rm="${f._i}" aria-label="Bỏ khỏi lô">✕</button></div>
    </div>`).join("") : `<div class="empty">Kéo thả tệp vào đây hoặc bấm ＋ Thêm.<br><small>Thư mục con được thêm đệ quy; tệp ẩn ${state.status.settings.include_hidden_files ? "được" : "không được"} thêm.</small></div>`;
  $$(".qitem", list).forEach(el => {
    el.onclick = (e) => { if (e.target.closest("button")) return; state.sel = el.dataset.p; drawQueue(); drawPreview(); if (state.scope !== "all") drawConfig(); };
    el.onkeydown = (e) => {
      const i = state.files.findIndex(f => f.path === el.dataset.p);
      if (e.key === "Delete") { state.files.splice(i, 1); drawAll(); }
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { const j = i + (e.key === "ArrowUp" ? -1 : 1); if (j >= 0 && j < state.files.length) { [state.files[i], state.files[j]] = [state.files[j], state.files[i]]; drawQueue(); $(`.qitem[data-p="${CSS.escape(el.dataset.p)}"]`).focus(); } }
      if (e.key === "Enter") el.click();
    };
  });
  $$("[data-rm]", list).forEach(b => b.onclick = () => { const f = state.files.splice(+b.dataset.rm, 1)[0]; delete state.perFile[f.path]; if (state.sel === f.path) state.sel = state.files[0] && state.files[0].path; drawAll(); });
  $$("[data-up]", list).forEach(b => b.onclick = () => { const i = +b.dataset.up; if (i > 0) { [state.files[i - 1], state.files[i]] = [state.files[i], state.files[i - 1]]; drawQueue(); } });
  $$("[data-pw]", list).forEach(b => b.onclick = () => askPassword(b.dataset.pw));
  const c = {};
  state.files.forEach(f => c[f.status] = (c[f.status] || 0) + 1);
  $("#q-foot").innerHTML = Object.entries(c).map(([k, v]) => `${badge(k)} ${v}`).join(" ") || "";
}

async function askPassword(path) {
  const pw = await promptBox("Mật khẩu PDF", `Nhập mật khẩu cho “${base(path)}” (chỉ giữ trong phiên, không lưu vào lịch sử/preset/báo cáo)`, "password");
  if (!pw) return;
  const r = await guard(() => api("/password/check", {method: "POST", body: {path, password: pw}}));
  if (r && r.ok) { state.passwords[path] = pw; const f = state.files.find(x => x.path === path); if (f) { f.status = "ok"; f.issues = (f.issues || []).filter(i => !/mật khẩu/i.test(i)); f.units = {unit: "trang", count: r.pages}; } toast("Mật khẩu hợp lệ"); drawAll(); }
  else if (r) toast("Mật khẩu không đúng", true);
}

/* ------------------------------------------------------------------ xem trước */
async function drawPreview() {
  const pv = $("#pv"); if (!pv) return;
  $$("[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === state.previewTab));
  const f = state.files.find(x => x.path === state.sel);
  if (state.previewTab === "plan") return drawPlan(pv);
  if (!f) { pv.innerHTML = `<div class="empty">Chọn một tệp để xem trước.</div>`; return; }
  const pw = state.passwords[f.path];
  if (state.toolOp === "pdf.organize" && f.format === "pdf" && state.previewTab === "pages") return drawOrganizer(pv, f);
  if (state.previewTab === "pages") {
    if (["corrupt", "unsupported", "missing"].includes(f.status)) { pv.innerHTML = `<div class="empty">${badge(f.status)}<p>${esc((f.issues || []).join("; "))}</p></div>`; return; }
    if (f.status === "needs_password" && !pw) { pv.innerHTML = `<div class="empty">PDF có khóa. <button data-pw2>🔑 Nhập mật khẩu</button></div>`; $("[data-pw2]").onclick = () => askPassword(f.path); return; }
    if (["txt", "md", "html", "csv", "tsv", "json"].includes(f.format)) { state.previewTab = ["csv", "tsv", "json"].includes(f.format) ? "data" : "text"; return drawPreview(); }
    let n = (f.units && f.units.count) || 1;
    let classes = null;
    pv.innerHTML = `<div class="muted small">Đang tạo bản xem trước…</div>`;
    if (f.format === "pdf") { const r = await guard(() => api("/pdf/classify", {method: "POST", body: {path: f.path, password: pw}})); if (r) { classes = r.pages; n = r.pages.length; } }
    if (!pv.isConnected || state.sel !== f.path) return;
    if (["xlsx", "xls", "ods", "docx", "doc", "odt", "rtf", "pptx", "ppt", "odp", "epub"].includes(f.format)) {
      const inf = await guard(() => api("/preview/info?" + qs({path: f.path})));
      if (inf && inf.units && inf.units.count && f.format !== "xlsx") n = inf.units.count;
    }
    if (f.format === "tiff" && f.units) n = f.units.count;
    if (!pv.isConnected || state.sel !== f.path || state.previewTab !== "pages") return;
    const maxShow = Math.min(n || 1, 60);
    const zoom = state.zoom || 170;
    const pages = [...Array(maxShow).keys()].map(i => i + 1);
    const typeVi = {text: ["có chữ", "ok"], scan: ["scan", "warn"], mixed: ["hỗn hợp", "info"], blank: ["trống", ""]};
    pv.innerHTML = `<div class="row" style="margin-bottom:8px"><b>${esc(f.name)}</b><span class="muted small">${n ? `${n} ${esc((f.units && f.units.unit) || "trang")}` : ""}</span><span class="spacer"></span>
      ${classes ? `<span class="small">${Object.entries(classes.reduce((a, p) => (a[p.type] = (a[p.type] || 0) + 1, a), {})).map(([k, v]) => `<span class="badge ${typeVi[k][1]}">${v} trang ${typeVi[k][0]}</span>`).join(" ")}</span>` : ""}
      <label class="small">Zoom <input type="range" min="100" max="420" value="${zoom}" id="zoom" style="width:110px"></label></div>
      ${classes && classes.some(p => p.type === "scan") ? `<p class="small"><span class="badge warn">Gợi ý</span> Có trang chỉ có ảnh — dùng tuyến OCR để lấy chữ. <a href="#/ocr" id="go-ocr">Mở OCR →</a></p>` : ""}
      <div class="thumbs" style="grid-template-columns:repeat(auto-fill,minmax(${zoom}px,1fr))">${pages.map(p => `<figure class="thumb ${state.pageSel.has(p) ? "sel" : ""}" data-pg="${p}" tabindex="0">
        ${classes ? `<span class="tag badge ${typeVi[classes[p - 1].type][1]}">${typeVi[classes[p - 1].type][0]}</span>` : ""}
        <img loading="lazy" alt="Trang ${p}" src="${url("/preview/thumb", {path: f.path, page: p, w: zoom * 2, password: pw})}"><div class="cap">${f.format === "pptx" || f.format === "ppt" || f.format === "odp" ? "Slide" : f.format === "xlsx" ? "Trang in" : "Trang"} ${p}</div></figure>`).join("")}</div>
      ${n > maxShow ? `<p class="muted small">Hiển thị ${maxShow}/${n} trang đầu.</p>` : ""}
      <p class="small muted">Bấm để chọn trang (điền vào ô “Trang” của bước đầu tiên). Bấm đúp để phóng to.</p>`;
    $("#zoom").oninput = (e) => { state.zoom = +e.target.value; drawPreview(); };
    const goOcr = $("#go-ocr"); if (goOcr) goOcr.onclick = () => { state.ocrFile = f.path; };
    $$(".thumb", pv).forEach(t => {
      t.onclick = () => { const p = +t.dataset.pg; state.pageSel.has(p) ? state.pageSel.delete(p) : state.pageSel.add(p); t.classList.toggle("sel"); syncPageSelection(); };
      t.ondblclick = () => modal(`${f.name} — trang ${t.dataset.pg}`, `<div class="viewer"><img src="${url("/preview/thumb", {path: f.path, page: t.dataset.pg, w: 1400, password: pw})}" alt=""></div>`, [{label: "Đóng"}], {wide: true});
    });
    return;
  }
  const inf = await guard(() => api("/preview/info?" + qs({path: f.path, password: pw})));
  if (!inf || !pv.isConnected || state.sel !== f.path) return;
  if (state.previewTab === "info") {
    const i = inf.inspect;
    pv.innerHTML = `<h3>${esc(f.name)}</h3><dl class="kv">
      <dt>Đường dẫn</dt><dd class="mono">${esc(f.path)}</dd><dt>Thư mục gốc</dt><dd class="mono">${esc(f.root || "")}</dd><dt>Đường dẫn tương đối</dt><dd>${esc(f.rel || "")}</dd>
      <dt>Định dạng thực</dt><dd>${fmtTag(i.format)} ${esc(state.status.formats[i.format] || "")} ${i.ext_format && i.ext_format !== i.format ? `<span class="badge warn">phần mở rộng: ${esc(i.ext_format)}</span>` : ""}</dd>
      <dt>Trạng thái</dt><dd>${badge(i.status)} ${esc((i.issues || []).join("; "))}</dd><dt>Kích thước</dt><dd>${fmtSize(i.size)}</dd>
      <dt>Đơn vị</dt><dd>${esc(i.units ? `${i.units.count ?? "?"} ${i.units.unit || ""}${i.units.estimated ? " (ước tính)" : ""}` : "")}</dd>
      ${inf.metadata ? `<dt>Metadata</dt><dd>${Object.entries(inf.metadata).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join("<br>")}</dd>` : ""}
      ${inf.toc && inf.toc.length ? `<dt>Bookmark</dt><dd>${inf.toc.slice(0, 30).map(t => `${"&nbsp;".repeat((t[0] - 1) * 3)}• ${esc(t[1])} <span class="muted">(tr. ${t[2]})</span>`).join("<br>")}</dd>` : ""}
      ${inf.sheets ? `<dt>Sheet</dt><dd>${inf.sheets.map(esc).join(", ")}</dd>` : ""}
      ${inf.notes ? `<dt>Ghi chú diễn giả</dt><dd>${inf.notes.map((n, k) => n ? `Slide ${k + 1}: ${esc(n)}` : "").filter(Boolean).join("<br>") || "Không có"}</dd>` : ""}
      ${inf.epub ? `<dt>EPUB</dt><dd>${inf.epub.chapters.length} chương ${inf.epub.drm ? '<span class="badge err">DRM</span>' : ""}<br>${inf.epub.toc.slice(0, 20).map(t => esc(t.title)).join("<br>")}</dd>` : ""}
      ${inf.image ? `<dt>Ảnh</dt><dd>${inf.image.width}×${inf.image.height}, ${inf.image.frames} khung</dd>` : ""}
      ${i.pdf && i.pdf.signed ? `<dt>Chữ ký số</dt><dd><span class="badge warn">Có chữ ký — thao tác sửa có thể làm mất hiệu lực</span></dd>` : ""}
    </dl>`;
    return;
  }
  if (state.previewTab === "data") {
    if (!["csv", "tsv", "json", "xlsx", "xls", "ods"].includes(f.format)) { pv.innerHTML = `<div class="empty">Tệp không phải dạng bảng.</div>`; return; }
    const sheets = inf.sheets || [];
    pv.innerHTML = `<div class="row" style="margin-bottom:8px">
      ${sheets.length ? `<label class="small">Sheet <select id="d-sheet" style="width:auto">${sheets.map(s => `<option>${esc(s)}</option>`).join("")}</select></label>` : ""}
      ${["csv", "tsv"].includes(f.format) ? `<label class="small">Dấu phân cách <select id="d-delim" style="width:auto"><option value="">Tự nhận</option><option>,</option><option>;</option><option value="tab">Tab</option><option>|</option></select></label>
      <label class="small">Mã hóa <select id="d-enc" style="width:auto"><option>auto</option><option>utf-8</option><option>utf-16</option><option>cp1258</option><option>windows-1252</option></select></label>` : ""}
      ${f.format === "json" ? `<label class="small">Mảng JSON <select id="d-arr" style="width:auto">${((inf.table && inf.table.array_candidates) || []).map(a => `<option>${esc(a.path)}</option>`).join("")}</select></label>` : ""}
      <label class="small">Vùng <select id="d-loc" style="width:auto"><option value="vi">Việt Nam</option><option value="en">Quốc tế</option></select></label></div><div id="d-table"></div>`;
    const load = async () => {
      const d = await guard(() => api("/preview/table?" + qs({path: f.path, sheet: $("#d-sheet") ? $("#d-sheet").value : "", delimiter: $("#d-delim") ? $("#d-delim").value : "",
        encoding: $("#d-enc") ? $("#d-enc").value : "auto", array_path: $("#d-arr") ? $("#d-arr").value : "", locale: $("#d-loc").value})));
      if (!d) return;
      const t = d.tables[0];
      const TY = {text: "Chữ", code: "Mã (giữ 0 đầu)", number: "Số", date: "Ngày"};
      $("#d-table").innerHTML = `<p class="small muted">${t.total_rows} dòng${t.encoding ? ` · mã hóa ${esc(t.encoding)}` : ""}${t.delimiter ? ` · phân cách “${t.delimiter === "\t" ? "Tab" : esc(t.delimiter)}”` : ""}${t.array_path ? ` · mảng ${esc(t.array_path)}` : ""}</p>
        ${warnList(d.warnings)}
        <div style="overflow:auto"><table class="small"><thead><tr>${(t.rows[0] || []).map((h, k) => `<th>${esc(h)}<div><span class="badge ${t.types[k] === "code" ? "warn" : "info"}">${TY[t.types[k]] || ""}</span></div></th>`).join("")}</tr></thead>
        <tbody>${t.rows.slice(1).map(r => `<tr>${r.map(v => `<td style="white-space:pre-wrap">${v === "" ? '<span class="muted">∅</span>' : esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    };
    $$("#pv select").forEach(s => s.onchange = load);
    load();
    return;
  }
  if (state.previewTab === "text") {
    pv.innerHTML = inf.text !== undefined ? `<p class="small muted">Mã hóa: ${esc(inf.encoding)} · Nội dung HTML được hiển thị dạng chữ thuần (đã loại script).</p><pre style="white-space:pre-wrap" class="mono">${esc(inf.text)}</pre>` : `<div class="empty">Chọn tab Trang để xem tệp này.</div>`;
  }
}

function syncPageSelection() {
  const pages = [...state.pageSel].sort((a, b) => a - b);
  const pip = editablePipelines()[0];
  if (!pip || !pip.length) return;
  const op = state.capIndex[pip[0].op];
  const key = (op.options || []).find(o => o.key === "pages") ? "pages" : (op.options || []).find(o => o.key === "slides") ? "slides" : null;
  if (!key) return;
  pip[0].options = pip[0].options || {};
  pip[0].options[key] = compressRanges(pages);
  drawConfig();
}
function compressRanges(nums) {
  const out = []; let s = null, p = null;
  for (const n of nums) { if (s === null) { s = p = n; } else if (n === p + 1) { p = n; } else { out.push(s === p ? `${s}` : `${s}-${p}`); s = p = n; } }
  if (s !== null) out.push(s === p ? `${s}` : `${s}-${p}`);
  return out.join(",");
}

/* Trình tổ chức trang trực quan cho pdf.organize */
async function drawOrganizer(pv, f) {
  const pw = state.passwords[f.path];
  const r = await guard(() => api("/pdf/classify", {method: "POST", body: {path: f.path, password: pw}}));
  if (!r) return;
  if (!state.org || state.org.path !== f.path) state.org = {path: f.path, pages: r.pages.map(p => ({src: p.page, rot: 0, del: false, blank: false}))};
  const org = state.org;
  const apply = () => {
    const pages = org.pages.filter(p => !p.del).map(p => p.blank ? {blank: true} : {src: p.src, rot: p.rot || 0});
    state.pipelines = [[{op: "pdf.organize", options: {operations: [{op: "compose", pages}]}}]];
    drawConfig();
  };
  const draw = () => {
    pv.innerHTML = `<div class="row" style="margin-bottom:8px"><b>Tổ chức trang — ${esc(f.name)}</b><span class="spacer"></span>
      <button class="small" id="o-rot">⟳ Xoay trang chọn</button><button class="small" id="o-del">✕ Xóa/khôi phục</button><button class="small" id="o-blank">＋ Trang trắng sau trang chọn</button>
      <button class="small" id="o-rev">⇅ Đảo thứ tự</button><button class="small" id="o-reset">↺ Đặt lại</button></div>
      <p class="small muted">Kéo thả để đổi thứ tự. Bấm để chọn nhiều trang.</p>
      <div class="thumbs">${org.pages.map((p, i) => `<figure class="thumb ${p.sel ? "sel" : ""}" draggable="true" data-i="${i}" style="${p.del ? "opacity:.35" : ""}">
        ${p.blank ? `<div style="aspect-ratio:.7;background:#fff;border:1px dashed #aaa"></div>` : `<img alt="Trang ${p.src}" style="transform:rotate(${p.rot}deg)" src="${url("/preview/thumb", {path: f.path, page: p.src, w: 220, password: pw})}">`}
        <div class="cap">${p.blank ? "Trang trắng" : `Gốc ${p.src}`} → vị trí ${i + 1}${p.del ? " · xóa" : ""}${p.rot ? ` · ${p.rot}°` : ""}</div></figure>`).join("")}</div>`;
    let dragI = null;
    $$(".thumb", pv).forEach(t => {
      t.onclick = () => { org.pages[+t.dataset.i].sel = !org.pages[+t.dataset.i].sel; draw(); };
      t.ondragstart = () => { dragI = +t.dataset.i; t.classList.add("drag"); };
      t.ondragover = (e) => e.preventDefault();
      t.ondrop = (e) => { e.preventDefault(); const to = +t.dataset.i; const [m] = org.pages.splice(dragI, 1); org.pages.splice(to, 0, m); draw(); apply(); };
    });
    const sel = () => org.pages.filter(p => p.sel);
    $("#o-rot").onclick = () => { sel().forEach(p => p.rot = (p.rot + 90) % 360); draw(); apply(); };
    $("#o-del").onclick = () => { sel().forEach(p => p.del = !p.del); draw(); apply(); };
    $("#o-blank").onclick = () => { const i = org.pages.findIndex(p => p.sel); org.pages.splice(i < 0 ? org.pages.length : i + 1, 0, {blank: true, rot: 0, src: 0}); draw(); apply(); };
    $("#o-rev").onclick = () => { org.pages.reverse(); draw(); apply(); };
    $("#o-reset").onclick = () => { state.org = null; drawOrganizer(pv, f); };
  };
  draw();
}

/* ------------------------------------------------------------------ cấu hình */
function drawConfig() {
  const cfg = $("#cfg"); if (!cfg) return;
  const sel = state.files.find(f => f.path === state.sel);
  $("#scope").innerHTML = `<option value="all">Áp dụng cả lô</option>${sel ? `<option value="group">Nhóm ${esc(GROUP_VI[GROUP_OF[sel.format]] || "")}</option><option value="file">Riêng tệp này</option>` : ""}`;
  $("#scope").value = sel ? state.scope : "all";
  const files = scopeFiles();
  const fmts = fileFormats(files);
  const avail = routesFor(fmts);
  const pipes = editablePipelines();
  const opSelect = (cur, list, idx) => `<select data-op="${idx}">${!cur ? '<option value="">— Chọn định dạng đích —</option>' : ""}${Object.entries(list.reduce((a, c) => { const g = c.partial ? "~partial" : c.group; (a[g] = a[g] || []).push(c); return a; }, {})).map(([g, cs]) => g === "~partial" ?
      `<optgroup label="Áp dụng một phần (tệp không hợp tuyến sẽ bị bỏ qua)">${cs.map(c => `<option value="${c.id}" ${c.id === cur ? "selected" : ""} ${c.status === "needs_component" ? "disabled" : ""}>${esc(c.label)} — nhận ${esc(c.sources.join(", "))}</option>`).join("")}</optgroup>` :
      `<optgroup label="${esc(GROUP_VI[g] || g)}">${cs.map(c => `<option value="${c.id}" ${c.id === cur ? "selected" : ""} ${c.status === "needs_component" ? "disabled" : ""}>${esc(c.label)}${c.status === "needs_component" ? " (cần thành phần)" : c.status === "unverified" ? " (chưa xác minh)" : ""}</option>`).join("")}</optgroup>`).join("")}</select>`;
  const groupOpts = state.scope === "group" && sel ? (state.perGroup[GROUP_OF[sel.format]] = state.perGroup[GROUP_OF[sel.format]] || {}) : null;
  cfg.innerHTML = `
    ${state.scope === "file" ? `<p class="small"><span class="badge info">Riêng tệp</span> ${esc(sel.name)} — chuỗi bước riêng thay cho cấu hình chung. <button class="small" id="clear-pf">Bỏ cấu hình riêng</button></p>` : ""}
    ${state.scope === "group" ? `<p class="small"><span class="badge info">Theo nhóm</span> Tùy chọn dưới đây ghi đè bước đầu cho mọi tệp ${esc(GROUP_VI[GROUP_OF[sel.format]])}.</p>` : ""}
    ${!state.files.length ? `<div class="empty">Thêm tệp để chọn tuyến khả dụng.</div>` : ""}
    <div class="steps">${pipes.map((steps, pi) => `
      <div class="card" style="padding:10px"><div class="row"><b>${pipes.length > 1 ? `Đầu ra ${pi + 1}` : "Chuỗi xử lý"}</b><span class="spacer"></span>${pipes.length > 1 ? `<button class="small ghost" data-rmpipe="${pi}">✕</button>` : ""}</div>
      ${steps.length ? "" : `<div style="margin-top:6px">${opSelect("", avail, `${pi}:0`)}</div>`}
      ${steps.map((st, si) => {
        const prevTarget = si ? (state.capIndex[steps[si - 1].op] || {}).target : null;
        const list = si ? state.caps.filter(c => c.sources.includes(prevTarget)) : avail;
        const c = state.capIndex[st.op] || {};
        const opts = st.options || {};
        const gv = (k) => groupOpts && groupOpts[k] !== undefined ? groupOpts[k] : opts[k];
        return `<div class="step" style="margin-top:8px"><header><span class="badge">${si + 1}</span>${opSelect(st.op, list, `${pi}:${si}`)}
          <button class="small ghost" data-rmstep="${pi}:${si}" aria-label="Bỏ bước">✕</button></header>
          ${c.status && c.status !== "ready" ? `<p class="small">${badge(c.status)} ${esc(c.hint || "")}</p>` : ""}
          ${(c.notes || []).map(n => `<p class="small muted">ℹ ${esc(n)}</p>`).join("")}
          <p class="small muted">Mức trung thực: ${esc(c.fidelity || "")} ${c.notes_text || ""}</p>
          <details ${si === steps.length - 1 || (c.options || []).length < 5 ? "open" : ""}><summary class="small">Tùy chọn</summary><div data-opts="${pi}:${si}">${(c.options || []).map(f => optionField(f, gv(f.key), `o${pi}${si}`)).join("")}</div></details></div>`;
      }).join("")}
      ${steps.length ? `<button class="small" data-addstep="${pi}" style="margin-top:6px">＋ Thêm bước (vd → OCR → Nén → Watermark)</button>` : ""}
      </div>`).join("")}</div>
    ${state.scope === "all" ? `<button class="small" id="add-pipe" style="margin:8px 0">＋ Thêm đầu ra khác từ cùng nguồn</button>` : ""}
    ${pipes[0] && pipes[0][0] && (state.capIndex[pipes[0][0].op] || {}).multi_input === "optional" ? `<label class="check"><input type="checkbox" id="combine" ${state.combine ? "checked" : ""}> Gộp tất cả thành một tệp (thứ tự theo danh sách)</label>` : ""}
    ${pipes[0] && pipes[0][0] && (state.capIndex[pipes[0][0].op] || {}).multi_input === "required" ? `<p class="small"><span class="badge info">Gộp</span> Tất cả tệp hợp lệ gộp theo thứ tự danh sách bên trái.</p>` : ""}
    <h3 style="margin-top:14px">Lưu đích & tên</h3>
    <label class="f"><span>Nơi lưu</span><select id="o-mode"><option value="beside">Cạnh tệp nguồn</option><option value="folder">Vào một thư mục</option><option value="mirror">Dựng lại cây thư mục nguồn</option></select></label>
    <label class="f" id="o-dir-wrap"><span>Thư mục đích</span><div class="row"><input id="o-dir" value="${esc(state.output.dir)}" style="flex:1;width:auto"><button id="o-dir-pick">…</button></div></label>
    <label class="f"><span>Mẫu tên</span><input id="o-tpl" class="mono" value="${esc(state.output.template)}"></label>
    <div class="row small" style="margin:-4px 0 10px">${["{name}", "{format}", "{date}", "{index:03}", "{page}", "{sheet}"].map(t => `<button class="small" data-tok="${t}">${t}</button>`).join("")}</div>
    <label class="f"><span>Khi trùng tên</span><select id="o-conf"><option value="suffix">Thêm hậu tố (1), (2)…</option><option value="skip">Bỏ qua</option><option value="overwrite">Ghi đè (cần xác nhận)</option></select></label>
    <label class="check"><input type="checkbox" id="o-ascii" ${state.output.ascii_only ? "checked" : ""}> Bỏ dấu tiếng Việt trong tên tệp</label>
    <label class="f"><span>Khi có lỗi</span><select id="o-err"><option value="continue">Bỏ mục lỗi, tiếp tục</option><option value="stop">Dừng lô</option></select></label>
    <div class="row" style="margin-top:8px"><button id="btn-plan">🔍 Kiểm trước</button><button id="btn-preset">★ Lưu thành preset</button><button id="btn-load-preset">Dùng preset…</button></div>`;
  $("#o-mode").value = state.output.mode; $("#o-conf").value = state.output.conflict; $("#o-err").value = state.errorPolicy || "continue";
  $("#o-dir-wrap").style.display = state.output.mode === "beside" ? "none" : "";
  const syncOut = () => { state.output = {mode: $("#o-mode").value, dir: $("#o-dir").value, template: $("#o-tpl").value, conflict: $("#o-conf").value, ascii_only: $("#o-ascii").checked}; state.errorPolicy = $("#o-err").value; $("#o-dir-wrap").style.display = state.output.mode === "beside" ? "none" : ""; updateRunInfo(); };
  ["#o-mode", "#o-dir", "#o-tpl", "#o-conf", "#o-ascii", "#o-err"].forEach(s => $(s).onchange = syncOut);
  $("#o-dir-pick").onclick = async () => { const p = await pickOne({files: false, title: "Chọn thư mục đích"}); if (p) { $("#o-dir").value = p; syncOut(); } };
  $$("[data-tok]").forEach(b => b.onclick = () => { const i = $("#o-tpl"); i.value = i.value.replace(/\.\{format\}$/, "") + "_" + b.dataset.tok + (b.dataset.tok === "{format}" ? "" : ".{format}"); syncOut(); });
  $$("[data-op]").forEach(s => s.onchange = () => { const [pi, si] = s.dataset.op.split(":").map(Number); pipes[pi][si] = {op: s.value, options: {}}; pipes[pi].length = si + 1; drawConfig(); updateRunInfo(); });
  $$("[data-opts]").forEach(box => {
    const [pi, si] = box.dataset.opts.split(":").map(Number);
    bindPickers(box);
    box.addEventListener("change", () => {
      const o = readOptions(box);
      if (groupOpts && si === 0) Object.assign(groupOpts, o); else pipes[pi][si].options = o;
    });
    box.addEventListener("input", () => { const o = readOptions(box); if (groupOpts && si === 0) Object.assign(groupOpts, o); else pipes[pi][si].options = o; });
  });
  $$("[data-addstep]").forEach(b => b.onclick = () => { const pi = +b.dataset.addstep; const last = state.capIndex[pipes[pi][pipes[pi].length - 1].op]; const next = state.caps.find(c => c.sources.includes(last.target) && c.group === "pdftool") || state.caps.find(c => c.sources.includes(last.target)); if (next) pipes[pi].push({op: next.id, options: {}}); drawConfig(); });
  $$("[data-rmstep]").forEach(b => b.onclick = () => { const [pi, si] = b.dataset.rmstep.split(":").map(Number); pipes[pi].splice(si, 1); drawConfig(); updateRunInfo(); });
  $$("[data-rmpipe]").forEach(b => b.onclick = () => { state.pipelines.splice(+b.dataset.rmpipe, 1); drawConfig(); });
  const ap = $("#add-pipe"); if (ap) ap.onclick = () => { state.pipelines.push([]); drawConfig(); };
  const cb = $("#combine"); if (cb) cb.onchange = () => { state.combine = cb.checked; };
  const cpf = $("#clear-pf"); if (cpf) cpf.onclick = () => { delete state.perFile[state.sel]; state.scope = "all"; drawConfig(); drawQueue(); };
  $("#btn-plan").onclick = () => { state.previewTab = "plan"; drawPreview(); };
  $("#btn-preset").onclick = savePresetFromWorkspace;
  $("#btn-load-preset").onclick = choosePreset;
  updateRunInfo();
}

function updateRunInfo() {
  const el = $("#run-info"); if (!el) return;
  const valid = state.files.filter(f => !["corrupt", "unsupported", "missing", "no_permission"].includes(f.status));
  const locked = state.files.filter(f => f.status === "needs_password" && !state.passwords[f.path]).length;
  const npipe = state.pipelines.filter(p => p.length).length;
  el.innerHTML = `${valid.length}/${state.files.length} tệp hợp lệ${npipe > 1 ? ` · ${npipe} đầu ra mỗi tệp` : ""}${locked ? ` · <span style="color:var(--warn)">${locked} cần mật khẩu</span>` : ""}`;
  const run = $("#btn-run"); if (run) run.disabled = !valid.length || !npipe;
}

async function drawPlan(pv) {
  if (!state.files.length || !state.pipelines.some(p => p.length)) { pv.innerHTML = `<div class="empty">Thêm tệp và chọn đầu ra để kiểm trước.</div>`; return; }
  pv.innerHTML = `<div class="muted">Đang kiểm trước (định dạng, mật khẩu, quyền ghi, dung lượng, font, tên đích)…</div>`;
  const p = await guard(() => api("/plan", {method: "POST", body: {files: runnableFiles(), config: buildConfig(), passwords: state.passwords}}));
  if (!p || !pv.isConnected) return;
  state.lastPlan = p;
  const s = p.summary;
  pv.innerHTML = `<div class="row"><h3 style="margin:0">Kiểm trước</h3><span class="badge ok">${s.runnable} sẽ chạy</span>${s.skipped ? `<span class="badge">${s.skipped} bỏ qua</span>` : ""}${s.needs_password ? `<span class="badge warn">${s.needs_password} cần mật khẩu</span>` : ""}${s.overwrite ? `<span class="badge err">${s.overwrite} sẽ ghi đè</span>` : ""}</div>
    ${p.issues.map(i => `<p class="badge err">${esc(i.message)}</p>`).join("")}
    <table class="small" style="margin-top:8px"><thead><tr><th>Nguồn</th><th>Tuyến</th><th>Đích (đã chuẩn hóa)</th><th>Trạng thái</th><th>Ghi chú / dự báo</th></tr></thead><tbody>
    ${p.tasks.map(t => `<tr><td>${t.inputs.map(i => esc(base(i))).join("<br>")}</td><td style="min-width:110px">${esc(t.meta.route)}<div class="muted">trung thực: ${esc(t.meta.fidelity || "")}</div></td>
      <td class="mono" style="word-break:break-all;min-width:180px">${esc(t.planned.path)}${t.planned.notes.length ? `<div class="muted">${esc(t.planned.notes.join("; "))}</div>` : ""}${t.planned.conflict ? `<div><span class="badge warn">trùng: ${esc({suffix: "thêm hậu tố", skip: "bỏ qua", overwrite: "ghi đè"}[t.planned.conflict])}</span></div>` : ""}</td>
      <td>${badge(t.status)}</td><td>${(t.meta.reasons || []).map(r => `<div>• ${esc(r)}</div>`).join("")}${(t.meta.predicted || []).map(r => `<div class="muted">◦ dự báo: ${esc(r)}</div>`).join("")}
      ${(t.meta.checks || []).filter(c => !c.ok).map(c => `<div style="color:var(--err)">✕ ${esc(c.label)} ${esc(c.detail)}</div>`).join("")}</td></tr>`).join("")}</tbody></table>`;
}

async function runBatch(sample) {
  if (!state.pipelines.some(p => p.length)) { toast("Chọn định dạng đích trước", true); return; }
  const cfg = buildConfig(sample ? {sample: 1} : {});
  const p = await guard(() => api("/plan", {method: "POST", body: {files: runnableFiles(), config: cfg, passwords: state.passwords}}));
  if (!p) return;
  let confirmOverwrite = false;
  if (p.summary.overwrite) {
    confirmOverwrite = await confirmBox("Xác nhận ghi đè", `${p.summary.overwrite} đầu ra sẽ <b>ghi đè</b> tệp đã có. Đầu ra mới được ghi tạm và kiểm định trước khi thay thế. Tiếp tục?`, "Ghi đè", true);
    if (!confirmOverwrite) return;
  }
  if (!p.summary.runnable) { toast("Không có tác vụ nào chạy được — xem tab Kế hoạch & kiểm trước", true); state.previewTab = "plan"; drawPreview(); return; }
  const signed = p.tasks.some(t => (t.meta.reasons || []).some(r => /chữ ký số/.test(r)));
  if (signed && !(await confirmBox("Chữ ký số", "Một số PDF có chữ ký số; thao tác này có thể làm mất hiệu lực chữ ký. Tệp gốc vẫn được giữ nguyên. Tiếp tục?", "Tiếp tục"))) return;
  const r = await guard(() => api("/jobs", {method: "POST", body: {files: runnableFiles(), config: cfg, passwords: state.passwords, name: sample ? "Chạy thử" : "", preset_id: state.presetId, confirm_overwrite: confirmOverwrite}}));
  if (r) { toast(sample ? "Đã bắt đầu chạy thử 1 tệp" : "Đã bắt đầu chạy lô"); location.hash = "#/jobs/" + r.id; }
}

async function savePresetFromWorkspace() {
  const name = await promptBox("Lưu preset", "Tên preset");
  if (!name) return;
  const out = {...state.output}; delete out.dir;
  const r = await guard(() => api("/presets", {method: "POST", body: {name, description: "", pipelines: state.pipelines.filter(p => p.length), output: out, combine: state.combine}}));
  if (r) toast(`Đã lưu preset “${name}”${r.check.ok ? "" : " (có bước cần thành phần)"}`);
}
async function choosePreset() {
  const list = await api("/presets");
  const v = await modal("Dùng preset", `<div class="steps">${list.map(p => `<label class="step" style="display:block;cursor:pointer"><input type="radio" name="pp" value="${p.id}"> <b>${esc(p.name)}</b> ${p.check.ok ? "" : '<span class="badge warn">thiếu thành phần</span>'}<div class="small muted">${esc(p.data.description || "")}</div></label>`).join("")}</div>`,
    [{label: "Hủy"}, {label: "Áp dụng", cls: "primary", value: (bg) => { const r = $("input[name=pp]:checked", bg); return r ? r.value : false; }}]);
  if (v) applyPreset(list.find(p => p.id === v));
}
function applyPreset(p) {
  state.presetId = p.id;
  state.pipelines = JSON.parse(JSON.stringify(p.data.pipelines));
  state.combine = !!p.data.combine;
  state.output = {...state.output, ...(p.data.output || {})};
  if (!state.output.dir) state.output.dir = state.status.settings.default_output_dir;
  state.toolOp = null;
  toast(`Đã áp dụng preset “${p.name}”`);
  if (location.hash !== "#/workspace") location.hash = "#/workspace"; else drawAll();
}

/* ------------------------------------------------------------------ Công cụ PDF */
route("pdf", async (main) => {
  const tools = [
    ["pdf.merge", "⊕", "Gộp", "PDF, Word, ảnh… thành một PDF, có bookmark theo nguồn"], ["pdf.split", "✂", "Tách", "Theo khoảng, số trang, bookmark, lẻ/chẵn"],
    ["pdf.organize", "▦", "Tổ chức trang", "Kéo đổi thứ tự, xoay, xóa, chèn trang trắng"], ["pdf.rotate", "⟳", "Xoay", "Xoay trang chọn"],
    ["pdf.compress", "⇲", "Nén", "Email, màn hình, bản in hoặc kích thước mục tiêu"], ["pdf.watermark", "◬", "Đóng dấu", "Chữ hoặc logo, độ mờ, góc, vị trí"],
    ["pdf.page_numbers", "#", "Đánh số trang", "Số bắt đầu, bỏ qua bìa, header/footer"], ["pdf.protect", "🔒", "Đặt mật khẩu", "AES-256, quyền in/sao chép"],
    ["pdf.unlock", "🔓", "Gỡ mật khẩu", "Cần mật khẩu đúng"], ["pdf.redact", "▮", "Che thông tin", "Redaction có kiểm chứng lớp chữ, metadata, thumbnail"],
    ["pdf.extract", "⇪", "Trích xuất", "Ảnh, tệp đính kèm, bookmark"], ["pdf.metadata", "ⓘ", "Metadata", "Xem, sửa, xóa metadata"],
    ["pdf.to_docx", "W", "PDF → Word", "Giữ bố cục hoặc ưu tiên chỉnh sửa"], ["pdf.to_png", "▣", "PDF → ảnh", "PNG/JPG theo DPI"],
    ["pdfa.create", "A", "PDF/A", "Tạo và kiểm định riêng"], ["ocr.to_pdf", "◎", "OCR → PDF tìm kiếm được", "Tiếng Việt + Anh"],
  ];
  main.innerHTML = `<h1>Công cụ PDF</h1><p class="sub">Tệp gốc luôn được giữ nguyên; đầu ra ghi tạm, kiểm định rồi mới lưu.</p>
    <div class="grid g4">${tools.map(t => { const c = state.capIndex[t[0]] || {}; return `<button class="tile" data-tool="${t[0]}" ${c.status === "needs_component" ? "disabled" : ""}><span class="ic">${t[1]}</span><b>${t[2]}</b><small>${t[3]}</small>${c.status && c.status !== "ready" ? badge(c.status) : ""}</button>`; }).join("")}</div>`;
  $$("[data-tool]").forEach(b => b.onclick = () => {
    state.toolOp = b.dataset.tool; state.pipelines = [[{op: b.dataset.tool, options: {}}]]; state.org = null;
    if (b.dataset.tool === "pdf.merge") toast("Thêm các tệp cần gộp; kéo ↑ để đổi thứ tự.");
    location.hash = "#/workspace";
  });
});
