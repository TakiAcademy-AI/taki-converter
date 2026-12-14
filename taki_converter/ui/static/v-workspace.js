/* Workspace ba vùng (D09–D11, D14–D15, D18–D19, D21, D26–D27, D29; D10 nhiều đầu ra; D09-compact/dark; D11-font; D29-missing) và D41 Vị trí và tên đầu ra. */
"use strict";

const ws = {preview: null, previewKey: "", showPreview: false, regions: {}, previewBusy: false};
const ROUTE_TITLE = (op, f) => {
  const src = f ? (FMT_LABEL[f.format] || (f.format || "").toUpperCase()) : "Tài liệu";
  return {"office.doc_to_pdf": `${src} → PDF`, "auto.to_pdf": `${src} → PDF`, "text.to_pdf": `${src} → PDF`, "sheet.to_pdf": "Excel → PDF", "sheet.to_csv": "Excel → CSV / TSV",
    "sheet.to_tsv": "Excel → CSV / TSV", "slides.to_pdf": "Slide → PDF và ảnh", "slides.to_png": "Slide → PDF và ảnh", "slides.to_jpg": "Slide → PDF và ảnh",
    "images.to_pdf": "Ảnh → PDF hoặc PPTX", "images.to_pptx": "Ảnh → PDF hoặc PPTX", "pdf.to_docx": "PDF → Word", "pdf.watermark": "Watermark và số trang",
    "pdf.page_numbers": "Watermark và số trang", "pdf.redact": "Che dữ liệu", "ocr.to_pdf": "Cấu hình OCR", "ocr.to_txt": "Cấu hình OCR", "ocr.to_docx": "Cấu hình OCR",
    "ocr.to_md": "Cấu hình OCR"}[op] || (state.capIndex[op] || {}).label || "Cấu hình đầu ra"; };
const PRIMARY = (op) => ({"images.to_pdf": state.combine ? "Đưa vào PDF gộp" : "Chuyển đổi tất cả", "pdf.watermark": "Áp dụng cho bản xuất", "pdf.page_numbers": "Áp dụng cho bản xuất",
  "pdf.redact": "Xuất bản chia sẻ"}[op] || (op && op.startsWith("ocr.") ? "Làm sạch ảnh scan" : "Chuyển đổi tất cả"));
const curSel = () => state.files.find(f => f.path === state.sel) || state.files[0];
const editable = () => { const f = curSel(); if (state.scope === "file" && f) { if (!state.perFile[f.path]) state.perFile[f.path] = {steps: JSON.parse(JSON.stringify(state.pipelines[0] || []))}; return [state.perFile[f.path].steps]; } return state.pipelines; };
const mainStep = () => (editable()[0] || [])[0] || null;
const setOpt = (k, v, step = mainStep()) => { if (!step) return; step.options = step.options || {}; if (v === "" || v === undefined) delete step.options[k]; else step.options[k] = v; };
const getOpt = (k, step = mainStep()) => { if (!step) return undefined; const v = (step.options || {})[k]; if (v !== undefined) return v; const f = ((state.capIndex[step.op] || {}).options || []).find(o => o.key === k); return f ? f.default : undefined; };

route("workspace", async () => {
  currentLayout = "ws";
  const app = $("#app");
  if (!state.files.length) { location.hash = "#/batch"; return; }
  if (!state.sel || !state.files.find(f => f.path === state.sel)) state.sel = state.files[0].path;
  app.innerHTML = `<div class="ws"><header class="ws-top"><a class="brand" href="#/">${LOGO}<span>TAKI CONVERTER</span></a>
      <div class="crumb"><a href="#/" class="muted" style="color:var(--muted)">Trang chủ›</a><b>${esc(batchName())}</b></div><span class="sp"></span>
      <span class="local">Xử lý trên máy</span><a class="btn lg" href="#/output">${ic("folder")}Vị trí lưu</a></header>
    <div class="ws-bar"><button class="btn" id="w-add" title="Thêm tệp" aria-label="Thêm tệp">${ic("plus")}<span class="lbl">Thêm tệp</span></button><button class="btn" id="w-dir" title="Thêm thư mục" aria-label="Thêm thư mục">${ic("folder")}<span class="lbl">Thêm thư mục</span></button>
      <a class="btn" href="#/targets" title="Định dạng đích" aria-label="Định dạng đích">${ic("chev")}<span class="lbl">Định dạng đích</span></a><button class="btn ghost" id="w-preset" title="Lưu preset" aria-label="Lưu preset">${ic("star")}<span class="lbl">Lưu preset</span></button><span class="sp"></span>
      <a class="btn ghost" href="#/inputs" title="Kiểm tra đầu vào" aria-label="Kiểm tra đầu vào">${ic("check")}<span class="lbl">Kiểm tra đầu vào</span></a><button class="icon-btn plain" id="w-theme" aria-label="Đổi sáng/tối" title="Đổi sáng/tối">${ic("moon")}</button></div>
    <div class="ws-main"><aside class="ws-left" id="w-left"><div class="hd"><h2>Tệp nguồn</h2><button class="icon-btn" id="w-add2" aria-label="Thêm tệp">${ic("plus")}</button></div>
        <div class="search">${ic("search")}<input class="in" id="w-filter" placeholder="Lọc tệp trong lô" aria-label="Lọc tệp trong lô"></div><div class="list" id="w-list"></div></aside>
      <section class="ws-center"><div class="hd" id="w-chd"></div><div class="view" id="w-view"></div></section>
      <aside class="ws-right" id="w-right" aria-label="Cấu hình đầu ra"></aside></div>
    <footer class="ws-foot" id="w-foot"></footer></div>`;
  bindDrop($("#w-left"), () => drawAll());
  const add = () => addFilesFlow("#/workspace").then(drawAll);
  $("#w-add").onclick = add; $("#w-add2").onclick = add;
  $("#w-dir").onclick = () => location.hash = "#/scan";
  $("#w-preset").onclick = savePresetFromWorkspace;
  $("#w-theme").onclick = toggleTheme;
  $("#w-filter").oninput = drawList;
  document.onkeydown = (e) => { if (!location.hash.startsWith("#/workspace") || e.target.matches("input,textarea,select")) return;
    if (e.key === "ArrowRight" || e.key === "PageDown") { state.page++; drawCenter(); } if (e.key === "ArrowLeft" || e.key === "PageUp") { state.page = Math.max(1, state.page - 1); drawCenter(); }
    if (e.key === "Delete" && curSel()) { removeFile(curSel().path); drawAll(); } };
  drawAll();
});
function toggleTheme() { const cur = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; applyTheme(cur); api("/settings", {method: "PUT", body: {theme: cur}}); }
function drawAll() { drawList(); drawCenter(); drawRight(); drawFoot(); }

/* ---------------- cột trái: tệp nguồn */
function drawList() {
  const el = $("#w-list"); if (!el) return;
  const q = ($("#w-filter").value || "").toLowerCase();
  el.innerHTML = state.files.filter(f => !q || (f.rel || f.name).toLowerCase().includes(q)).map(f => {
    const s = fileStatus(f); const sel = f.path === state.sel;
    const st = sel ? `<span class="st ok">● Đã chọn</span>` : s === "needs_password" ? `<span class="st warn">● Mật khẩu</span>` : ["corrupt", "unsupported"].includes(s) ? `<span class="st err">● Lỗi</span>` : s === "dup" ? `<span class="st warn">● Trùng</span>` : state.perFile[f.path] ? `<span class="st ok">● Riêng</span>` : "";
    return `<div class="q ${sel ? "sel" : ""}" data-p="${esc(f.path)}" tabindex="0" title="${esc(f.rel || f.path)}">${ft(f.format)}<div class="t"><b>${esc(f.name)}</b><small>${esc(unitText(f))}</small></div>${st}<button class="x" data-rm="${esc(f.path)}" aria-label="Bỏ khỏi lô">${ic("x")}</button></div>`; }).join("");
  $$(".q", el).forEach(x => { x.onclick = async (e) => { if (e.target.closest("[data-rm]")) { removeFile(x.dataset.p); return drawAll(); }
    const f = state.files.find(y => y.path === x.dataset.p); state.sel = f.path; state.page = 1; ws.showPreview = false;
    if (f.status === "needs_password" && !state.passwords[f.path]) await askPassword(f.path);
    if ($("#w-left").classList.contains("open")) $("#w-left").classList.remove("open"); drawAll(); };
    x.onkeydown = (e) => { if (e.key === "Enter") x.click(); }; });
}

/* ---------------- giữa: xem trước */
function unitsOf(f) { return (f.units && f.units.count) || (f.pageKinds && f.pageKinds.length) || 1; }
function drawCenter() {
  const hd = $("#w-chd"), v = $("#w-view"); if (!hd) return;
  const f = curSel(); if (!f) { hd.innerHTML = ""; v.innerHTML = `<div class="empty">Chưa có tệp.</div>`; return; }
  const step = mainStep(); const op = step ? step.op : "";
  const n = unitsOf(f); state.page = Math.min(Math.max(1, state.page), n);
  const isSlide = ["pptx", "ppt", "odp"].includes(f.format), isImg = ["png", "jpg", "tiff"].includes(f.format);
  const tableMode = ["csv", "tsv", "json"].includes(f.format) || (["xlsx", "xls", "ods"].includes(f.format) && /to_csv|to_tsv|to_json|to_md|data\./.test(op));
  const textMode = ["txt", "md", "html"].includes(f.format);
  const sheet = ["xlsx", "xls", "ods"].includes(f.format) ? (getOpt("sheets") || [])[0] : undefined;   // chỉ in sheet đang chọn
  let tag = `${isSlide ? "Slide" : "Trang"} ${state.page} / ${n}`;
  if (isSlide && /slides\.to_(png|jpg)/.test(op)) tag = `Slide ${getOpt("slides") || "tất cả"}`;
  if (["xlsx", "xls", "ods"].includes(f.format)) { const sh = (getOpt("sheets") || []); tag = tableMode ? `${sh.length || (f.units || {}).count || 1} sheet đã chọn` : `${sh[0] || "Tất cả sheet"} · Trang ${state.page}`; }
  if (isImg) { const imgs = state.files.filter(x => ["png", "jpg", "tiff"].includes(x.format)); tag = `Trang ${imgs.indexOf(f) + 1} / ${imgs.length}`; }
  hd.innerHTML = `<button class="icon-btn plain drawer-only" id="w-lt" aria-label="Danh sách tệp">${ic("list")}</button>${ic("doc")}<b>${esc(f.name)}</b><span class="pill info">${esc(tag)}</span>
    ${ws.preview && ws.preview.path === f.path ? `<div class="pills" style="margin:0 0 0 6px"><button class="pill tab ${ws.showPreview ? "" : "on"}" id="w-src">Nguồn</button><button class="pill tab ${ws.showPreview ? "on" : ""}" id="w-prv">Bản xem thử</button></div>` : ""}
    <span class="sp"></span>${tableMode || textMode ? "" : `<button class="icon-btn" id="w-prev" aria-label="Trang trước">${ic("chevl")}</button><button class="icon-btn" id="w-next" aria-label="Trang sau">${ic("chevr")}</button>
    <select class="in" id="w-zoom" style="width:96px;height:34px;font-weight:700;font-size:13px" aria-label="Thu phóng">${[50, 75, 100, 125, 150, 200].map(z => opt(z, z + "%", state.zoom)).join("")}</select>
    <button class="icon-btn" id="w-grid" aria-label="Xem lưới trang" aria-pressed="${state.gridView}">${ic("grid")}</button>`}<button class="icon-btn drawer-only" id="w-rt" aria-label="Cấu hình">${ic("sliders")}</button>`;
  const pw = state.passwords[f.path];
  const pwPx = Math.round(4 * state.zoom);
  if (f.status === "needs_password" && !pw) { v.innerHTML = `<div class="card empty" style="max-width:520px"><span class="ico">${ic("lock")}</span><h3>PDF có mật khẩu</h3><p>Nhập mật khẩu để xem trước và xử lý tệp này.</p><button class="btn pri" id="w-pw">${ic("target")}Nhập mật khẩu</button></div>`; $("#w-pw").onclick = async () => { await askPassword(f.path); drawAll(); }; }
  else if (["corrupt", "unsupported", "missing"].includes(f.status)) { v.innerHTML = `<div class="card empty" style="max-width:520px"><span class="ico">${ic("alert")}</span><h3>${esc(STATUS[f.status][0])}</h3><p>${esc((f.issues || []).join("; "))}</p><button class="btn" id="w-rm">${ic("erase")}Bỏ khỏi lô</button></div>`; $("#w-rm").onclick = () => { removeFile(f.path); drawAll(); }; }
  else if (ws.showPreview && ws.preview && ws.preview.path === f.path) drawPreviewResult(v);
  else if (state.gridView && !tableMode && !textMode) {
    v.innerHTML = `<div class="thumbs" style="width:100%">${[...Array(Math.min(n, 80)).keys()].map(i => i + 1).map(p => { const k = f.pageKinds && f.pageKinds[p - 1];
      return `<figure class="th ${state.pageSel.has(p) ? "sel" : ""}" data-pg="${p}" style="margin:0"><img loading="lazy" alt="Trang ${p}" src="${url("/preview/thumb", {path: f.path, page: p, w: 360, password: pw, sheet})}"><div class="cap">${isSlide ? "Slide" : "Trang"} ${p}${k ? " · " + {text: "Có chữ", scan: "Scan", mixed: "Hỗn hợp", blank: "Trống"}[k.type] : ""}</div></figure>`; }).join("")}</div>
      <p class="small muted">Bấm để chọn trang cho phạm vi xử lý · bấm đúp để mở trang.</p>`;
    $$(".th", v).forEach(t => { t.onclick = () => { const p = +t.dataset.pg; state.pageSel.has(p) ? state.pageSel.delete(p) : state.pageSel.add(p); t.classList.toggle("sel"); const r = compressRanges([...state.pageSel].sort((a, b) => a - b)); setOpt(isSlide ? "slides" : "pages", r); drawRight(); drawFoot(); };
      t.ondblclick = () => { state.page = +t.dataset.pg; state.gridView = false; drawCenter(); }; });
  } else if (tableMode) drawTableCenter(v, f);
  else if (textMode) { api("/preview/info?" + qs({path: f.path})).then(inf => { v.innerHTML = `<div class="datacard"><h3>Văn bản nguồn</h3><pre class="code">${esc((inf.text || "").slice(0, 12000))}</pre><p class="small muted">Mã hóa: ${esc(inf.encoding || "")} · HTML hiển thị dạng chữ thuần, đã loại script.</p></div>`; }); }
  else {
    let top = "";
    if (isSlide && /slides\.to_(png|jpg)/.test(op)) { const sl = rangeList(getOpt("slides"), n).slice(0, 8); if (sl.length && !sl.includes(state.page)) state.page = sl[0];
      top = `<div class="mini-slides">${sl.map(p => `<figure class="th ${p === state.page ? "sel" : ""}" data-go="${p}" style="margin:0"><img alt="" src="${url("/preview/thumb", {path: f.path, page: p, w: 400})}"><div class="cap">Slide ${p}</div></figure>`).join("")}</div>`; }
    if (isImg) { const imgs = state.files.filter(x => ["png", "jpg", "tiff"].includes(x.format)).slice(0, 8);
      top = `<div class="mini-slides">${imgs.map(x => `<figure class="th ${x.path === f.path ? "sel" : ""}" data-img="${esc(x.path)}" style="margin:0;width:300px"><img alt="" src="${url("/preview/thumb", {path: x.path, w: 600})}"><div class="cap">${esc(x.name)}</div></figure>`).join("")}</div>`; }
    const rot = isImg ? ((getOpt("rotations") || {})[f.name] || 0) : 0;
    v.innerHTML = `${top}<div style="position:relative;width:${pwPx}px;max-width:100%" id="w-pg"><img class="paper doc-img" style="width:100%;transform:rotate(${rot}deg)" alt="${esc(f.name)} trang ${state.page}" src="${url("/preview/thumb", {path: f.path, page: state.page, w: Math.min(2000, pwPx * 2), password: pw, sheet})}">${redactOverlay(f)}</div>`;
    $$("[data-go]", v).forEach(t => t.onclick = () => { state.page = +t.dataset.go; drawCenter(); });
    $$("[data-img]", v).forEach(t => t.onclick = () => { state.sel = t.dataset.img; drawAll(); });
    if (op === "pdf.redact") bindRedactDraw(f);
  }
  const b = (id, fn) => { const x = $(id); if (x) x.onclick = fn; };
  b("#w-prev", () => { state.page = Math.max(1, state.page - 1); drawCenter(); }); b("#w-next", () => { state.page++; drawCenter(); });
  b("#w-grid", () => { state.gridView = !state.gridView; drawCenter(); });
  b("#w-src", () => { ws.showPreview = false; drawCenter(); }); b("#w-prv", () => { ws.showPreview = true; drawCenter(); });
  b("#w-rt", () => $("#w-right").classList.toggle("open")); b("#w-lt", () => $("#w-left").classList.toggle("open"));
  const z = $("#w-zoom"); if (z) z.onchange = () => { state.zoom = +z.value; drawCenter(); };
}
const rangeList = (spec, n) => { if (!spec) return [...Array(n).keys()].map(i => i + 1); const out = []; String(spec).split(",").forEach(p => { const [a, b] = p.split("-").map(x => x.trim());
  const s = +a || 1, e = b === "" ? n : (+b || s); for (let i = s; i <= Math.min(e, n); i++) out.push(i); }); return out; };
function compressRanges(nums) { const out = []; let s = null, p = null; for (const n of nums) { if (s === null) { s = p = n; } else if (n === p + 1) p = n; else { out.push(s === p ? `${s}` : `${s}-${p}`); s = p = n; } } if (s !== null) out.push(s === p ? `${s}` : `${s}-${p}`); return out.join(","); }

async function drawTableCenter(v, f) {
  const sh = getOpt("sheets") || [];
  const d = await guard(() => api("/preview/table?" + qs({path: f.path, sheet: sh[0] || "", encoding: getOpt("encoding") || "auto"})));
  if (!d || !$("#w-view")) return;
  const t = d.tables[0]; const codes = t.types.map((x, i) => x === "code" ? t.rows[0][i] : null).filter(Boolean);
  v.innerHTML = `<div class="datacard"><h3>Dữ liệu ${["csv", "tsv", "json"].includes(f.format) ? esc(f.name) : "sheet " + esc(t.name)}</h3><div class="tbl inner"><table><thead><tr>${(t.rows[0] || []).map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead>
    <tbody>${t.rows.slice(1, 40).map(r => `<tr>${r.map((x, i) => `<td class="${i === 0 ? "b" : ""}" style="height:46px;white-space:pre-wrap">${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="muted" style="margin:14px 0 0">${codes.length ? `Cột ${esc(codes.join(", "))} có số 0 đầu, được giữ dạng văn bản.` : `${t.total_rows} dòng · ${(t.rows[0] || []).length} cột`}${t.encoding ? ` · mã hóa ${esc(t.encoding)}` : ""}</p></div>`;
}
function drawPreviewResult(v) {
  const p = ws.preview; const o = p.outputs.find(x => x.format !== "dir") || p.outputs[0];
  if (!o) { v.innerHTML = `<div class="empty">Không có bản xem thử.</div>`; return; }
  if (o.text !== undefined) { v.innerHTML = `<div class="datacard" style="max-width:820px"><h3>Bản xem thử · ${esc(base(o.path))}</h3><pre class="code">${esc(o.text)}</pre></div>`; return; }
  const imgs = p.outputs.filter(x => ["png", "jpg"].includes(x.format));
  if (imgs.length) { v.innerHTML = `<div class="mini-slides">${imgs.slice(0, 6).map(x => `<figure class="th" style="margin:0;width:260px"><img alt="" src="${url("/preview/thumb", {path: x.path, w: 520})}"><div class="cap">${esc(base(x.path))}</div></figure>`).join("")}</div>`; return; }
  if (["pdf", "docx", "xlsx", "pptx", "epub"].includes(o.format)) v.innerHTML = `<div style="width:${Math.round(4 * state.zoom)}px;max-width:100%"><img class="paper doc-img" style="width:100%" alt="Bản xem thử" src="${url("/preview/thumb", {path: o.path, page: state.page, w: 1000})}"></div><p class="small muted">Bản xem thử · ${esc(base(o.path))} — chưa ghi ra thư mục đích.</p>`;
  else v.innerHTML = `<div class="datacard"><h3>Bản xem thử</h3><p>${esc(base(o.path))}</p></div>`;
}

/* che dữ liệu: vẽ vùng trên trang */
function redactOverlay(f) { const areas = ((getOpt("areas") || [])).filter(a => a.page === state.page);
  return areas.map(a => `<div style="position:absolute;background:#13213f;left:${a._pct[0]}%;top:${a._pct[1]}%;width:${a._pct[2]}%;height:${a._pct[3]}%"></div>`).join(""); }
function bindRedactDraw(f) {
  const box = $("#w-pg"); if (!box) return; let st = null, sel = null; box.style.cursor = "crosshair";
  box.onmousedown = (e) => { const r = box.getBoundingClientRect(); st = [e.clientX - r.left, e.clientY - r.top]; sel = document.createElement("div"); sel.className = "osel"; box.append(sel); e.preventDefault(); };
  box.onmousemove = (e) => { if (!st) return; const r = box.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; Object.assign(sel.style, {left: Math.min(x, st[0]) + "px", top: Math.min(y, st[1]) + "px", width: Math.abs(x - st[0]) + "px", height: Math.abs(y - st[1]) + "px"}); };
  box.onmouseup = async (e) => { if (!st) return; const r = box.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; const a = [Math.min(x, st[0]), Math.min(y, st[1]), Math.max(x, st[0]), Math.max(y, st[1])]; st = null; sel.remove();
    if (a[2] - a[0] < 6 || a[3] - a[1] < 4) return;
    const inf = await api("/preview/info?" + qs({path: f.path, password: state.passwords[f.path]})); const sz = (inf.page_sizes || [])[state.page - 1] || [595, 842]; const k = sz[0] / r.width;
    const areas = getOpt("areas") || []; areas.push({page: state.page, rect: a.map(v => Math.round(v * k * 10) / 10), _pct: [a[0] / r.width * 100, a[1] / r.height * 100, (a[2] - a[0]) / r.width * 100, (a[3] - a[1]) / r.height * 100]});
    setOpt("areas", areas); ws.verify = null; drawAll(); };
}

/* ---------------- phải: cấu hình theo tuyến */
const opsForFile = (f) => state.caps.filter(c => f && c.sources.includes(f.format) && c.status !== "needs_component");
function scopePills(f) {
  return `<div class="pills" style="margin:-4px 0 16px"><button class="pill tab ${state.scope !== "file" ? "on" : ""}" data-scope="all">Cả lô</button><button class="pill tab ${state.scope === "file" ? "on" : ""}" data-scope="file">Riêng tệp</button></div>`;
}
const outDirField = () => state.output.mode === "beside" ? `<label class="f"><span>Thư mục đầu ra</span><a class="in" href="#/output" style="display:flex;align-items:center;color:var(--text)">Cạnh tệp nguồn</a></label>` : fPath("outdir", "Thư mục đầu ra", state.output.dir);
function targetSelect(f, hot = true) {
  const st = mainStep(); const list = opsForFile(f); if (st && !list.find(c => c.id === st.op) && state.capIndex[st.op]) list.unshift(state.capIndex[st.op]);
  return `<label class="f"><span>Định dạng đích</span><select class="in ${hot ? "hot" : ""}" id="r-op">${list.map(c => `<option value="${c.id}" ${st && c.id === st.op ? "selected" : ""}>${esc(c.target.toUpperCase())} · ${esc(c.label)}</option>`).join("")}</select></label>`;
}
function drawRight() {
  const el = $("#w-right"); if (!el) return;
  const f = curSel(); const pipes = editable(); const step = mainStep(); const op = step ? step.op : "";
  if (!f) { el.innerHTML = ""; return; }
  let h = "";
  if (state.scope !== "file" && state.pipelines.filter(p => p.length).length > 1) {          // D10 · nhiều đầu ra
    h = `<h2>Nhiều đầu ra</h2>${state.pipelines.map((p, i) => { const c = state.capIndex[(p[0] || {}).op] || {}; const o = (p[0] || {}).options || {};
      const scope = o.slides || o.pages ? `${o.slides ? "Slide" : "Trang"} ${o.slides || o.pages}` : "Tất cả";
      const cnt = /png|jpg/.test(c.target) ? `${rangeList(o.slides || o.pages, unitsOf(f)).length} tệp` : "1 tệp";
      return `<div class="subcard"><div class="row"><h3 style="margin:0;flex:1">Đầu ra ${i + 1}</h3><button class="icon-btn plain" data-rmp="${i}" aria-label="Bỏ đầu ra">${ic("x")}</button></div>
        <div class="li" style="padding:10px 0 4px;border:0">${ft(c.target)}<div class="t"><small style="font-size:14.5px">${esc(scope)} · ${cnt} · ${esc(c.label || "")}</small></div></div>
        ${/png|jpg/.test(c.target) ? fSelect(`size${i}`, "Kích thước", [["1920", "1920 × 1080 px"], ["1280", "1280 × 720 px"], ["3840", "3840 × 2160 px"], ["", "Theo DPI (150)"]], o.width_px ?? "") : ""}</div>`; }).join("")}
      <a class="btn block" href="#/targets" style="margin-bottom:16px">${ic("plus")}Thêm đầu ra</a>${outDirField()}`;
  } else if (/^(office\.doc_to_pdf|auto\.to_pdf|text\.to_pdf)$/.test(op)) {                       // D09 / D11
    const n = unitsOf(f); const paper = getOpt("paper") || ""; const ori = getOpt("orientation") || "";
    h = `<h2>${esc(ROUTE_TITLE(op, f))}</h2>${targetSelect(f)}${scopePills(f)}
      ${fSelect("paperori", "Khổ giấy", [["|", "Theo tài liệu"], ["A4|portrait", "A4 · Dọc"], ["A4|landscape", "A4 · Ngang"], ["A3|landscape", "A3 · Ngang"], ["A5|portrait", "A5 · Dọc"], ["Letter|portrait", "Letter · Dọc"]], `${paper}|${ori}`)}
      ${fSelect("pages", "Phạm vi trang", [["", `Tất cả · ${n} trang`], ...(getOpt("pages") ? [[getOpt("pages"), `Trang ${getOpt("pages")}`]] : []), ["__custom", "Chọn trang…"]], getOpt("pages") || "")}
      ${fSelect("margin_mm", "Cấu hình", [["", "Giữ bố cục"], ["12", "Lề 12 mm"], ["20", "Lề 20 mm"], ["25", "Lề 25 mm"]], getOpt("margin_mm") ?? "")}
      <label class="chk" title="LibreOffice luôn giữ liên kết trong PDF"><input type="checkbox" checked disabled> Giữ liên kết</label>${outDirField()}${fontAlert(f)}`;
  } else if (op === "sheet.to_pdf") {                                                             // D14
    const sheets = (f.units || {}).names || [];
    const allSheets = !(getOpt("sheets") || []).length && sheets.length !== 1;
    h = `<h2>Excel → PDF</h2>${targetSelect(f)}${fSelect("sheet1", "Sheet", [["", "Tất cả sheet"], ...sheets.map(s => [s, s])], (getOpt("sheets") || [])[0] || "")}
      ${!allSheets ? "" : tplHasSheet() ? alertBox("Mẫu tên có {sheet}: mỗi sheet xuất một tệp PDF.", "", "info") : fCheck("per_sheet", "Mỗi sheet một tệp PDF", getOpt("per_sheet"))}
      ${fInput("print_area", "Vùng in", getOpt("print_area") || "", "text", 'placeholder="Toàn bộ vùng có dữ liệu (vd A1:H28)"')}
      ${fSelect("paperori", "Khổ giấy", [["|", "Theo cài đặt tệp"], ["A4|portrait", "A4 dọc"], ["A4|landscape", "A4 ngang"], ["A3|landscape", "A3 ngang"], ["Letter|portrait", "Letter dọc"]], `${getOpt("paper") || ""}|${getOpt("orientation") || ""}`)}
      ${fCheck("fit_width", "Vừa chiều ngang trang", getOpt("fit_width"))}${fCheck("repeat_header", "Lặp dòng tiêu đề", !!getOpt("repeat_header_rows"))}
      ${ws.preview && ws.preview.path === f.path && ws.preview.outputs[0] ? alertBox(`Dự kiến ${ws.preview.outputs[0].units || "?"} trang`, "", "info") : alertBox("Bấm Chạy thử để biết số trang dự kiến.", "", "info")}${outDirField()}`;
  } else if (op === "sheet.to_csv" || op === "sheet.to_tsv") {                                     // D15
    const sheets = (f.units || {}).names || []; const chosen = getOpt("sheets") || [];
    const pick = chosen.length ? chosen : sheets;
    h = `<h2>Excel → CSV / TSV</h2><label class="f"><span>Định dạng đích</span><select class="in hot" id="r-op">${opt("sheet.to_csv", "CSV", op)}${opt("sheet.to_tsv", "TSV", op)}</select></label>
      ${sheets.map(s => `<label class="chk"><input type="checkbox" data-sheet="${esc(s)}" ${pick.includes(s) ? "checked" : ""}> ${esc(s)}</label>`).join("")}
      ${op === "sheet.to_csv" ? fSelect("out_delimiter", "Dấu phân cách", [[",", "Dấu phẩy"], [";", "Dấu chấm phẩy"], ["|", "Gạch đứng"]], getOpt("out_delimiter")) : ""}
      ${fCheck("bom", "UTF-8 có BOM", getOpt("bom"))}${fSelect("values", "Giá trị công thức", [["computed", "Giá trị đã tính"], ["formulas", "Biểu thức dạng chữ"]], getOpt("values"))}
      <h2 style="margin-top:6px">${pick.length} đầu ra dự kiến</h2>${pick.map(s => `<p class="muted" style="margin:0 0 12px">${esc(stem(f.name))}_${esc(s.replace(/\s+/g, "_"))}.${op === "sheet.to_tsv" ? "tsv" : "csv"}</p>`).join("")}${outDirField()}`;
  } else if (/^slides\.to_/.test(op)) {                                                           // D18
    const imgOp = state.pipelines.flat().find(s => /slides\.to_(png|jpg)/.test(s.op)); const pdfOn = state.pipelines.some(p => p[0] && p[0].op === "slides.to_pdf");
    const combo = imgOp && pdfOn ? "pdf+" + imgOp.op.slice(-3) : imgOp ? imgOp.op.slice(-3) : "pdf";
    h = `<h2>Slide → PDF và ảnh</h2><label class="f"><span>Định dạng đích</span><select class="in hot" id="r-slide">${[["pdf+png", "PDF + PNG"], ["png", "PNG"], ["jpg", "JPG"], ["pdf", "PDF"], ["pdf+jpg", "PDF + JPG"]].map(([v, l]) => opt(v, l, combo)).join("")}</select></label>
      ${fInput("slides", "Phạm vi", getOpt("slides") || "", "text", `placeholder="Tất cả · ${unitsOf(f)} slide (vd 2-4)"`)}
      ${combo !== "pdf" ? `${fSelect("width_px", "Kích thước ảnh", [["1920", "1920 × 1080 px"], ["1280", "1280 × 720 px"], ["3840", "3840 × 2160 px"], ["", "Theo DPI (150)"]], getOpt("width_px", imgOp) ?? "")}
        ${fSelect("quality", "Chất lượng", combo.endsWith("png") ? [["", "PNG · Không mất dữ liệu"]] : [["95", "JPG · 95%"], ["90", "JPG · 90%"], ["75", "JPG · 75%"]], getOpt("quality", imgOp) ?? "")}
        ${fInput("image_name", "Mẫu tên", (getOpt("image_name", imgOp) || "{name}_{index}").replace("{index}", "{index:03}"))}` : fCheck("export_notes", "Xuất trang ghi chú diễn giả", getOpt("export_notes"))}
      ${combo.includes("+") ? `<label class="chk"><input type="checkbox" id="r-pdfalso" checked> Xuất PDF cùng lúc</label>` : ""}${outDirField()}`;
  } else if (/^images\.to_/.test(op)) {                                                           // D19
    h = `<h2>Ảnh → PDF hoặc PPTX</h2><label class="f"><span>Định dạng đích</span><select class="in hot" id="r-op">${opt("images.to_pdf", "PDF", op)}${opt("images.to_pptx", "PPTX", op)}</select></label>
      <div class="pills" style="margin:-4px 0 16px"><button class="pill tab ${getOpt("fit") !== "fill" ? "on" : ""}" data-fit="fit">Vừa trang</button><button class="pill tab ${getOpt("fit") === "fill" ? "on" : ""}" data-fit="fill">Cắt lấp đầy</button></div>
      ${op === "images.to_pdf" ? `${fSelect("paperimg", "Khổ giấy", [["A4", "A4"], ["A5", "A5"], ["A3", "A3"], ["Letter", "Letter"], ["image", "Theo kích thước ảnh"]], getOpt("page_mode") === "image" ? "image" : (getOpt("paper") || "A4"))}
      ${fSelect("margin_mm", "Lề", [["0", "Không lề"], ["6", "6 mm"], ["12", "12 mm"], ["20", "20 mm"]], String(getOpt("margin_mm") ?? "12"))}
      ${fSelect("orientation", "Hướng", [["auto", "Tự động theo ảnh"], ["portrait", "Dọc"], ["landscape", "Ngang"]], getOpt("orientation"))}` : fSelect("slide_ratio", "Tỷ lệ slide", [["16:9", "16:9"], ["4:3", "4:3"]], getOpt("slide_ratio"))}
      <button class="btn block" id="r-rot" style="margin-bottom:16px">${ic("rotate")}Xoay ảnh</button>
      <label class="chk"><input type="checkbox" id="r-combine" ${state.combine ? "checked" : ""}> Gộp tất cả ảnh thành một tệp</label>${outDirField()}`;
  } else if (op === "pdf.to_docx") {                                                              // D21
    const mode = getOpt("mode") || "layout"; const tbl = (ws.preview && ws.preview.path === f.path ? ws.preview.warnings : []).filter(w => w.kind === "table" || w.kind === "columns");
    h = `<h2>PDF → Word</h2>${targetSelect(f)}
      <label class="choice ${mode === "layout" ? "on" : ""}" data-mode="layout"><span class="chk"><input type="checkbox" ${mode === "layout" ? "checked" : ""} tabindex="-1"> Giữ bố cục</span><small>Ưu tiên vị trí hình và bảng.</small></label>
      <label class="choice ${mode === "edit" ? "on" : ""}" data-mode="edit"><span class="chk"><input type="checkbox" ${mode === "edit" ? "checked" : ""} tabindex="-1"> Ưu tiên chỉnh sửa</span><small>Ưu tiên đoạn, heading và bảng có thể sửa.</small></label>
      ${fInput("pages", "Phạm vi", getOpt("pages") || "", "text", `placeholder="Tất cả · ${unitsOf(f)} trang"`)}
      ${f.scanPages ? alertBox(`${f.scanPages} trang chỉ có ảnh — nên chạy OCR trước. <a href="#/ocr/pages/${encodeURIComponent(f.path)}">Kiểm trang</a>`, "warn") : ""}
      ${tbl.map(w => alertBox(`${w.page ? `Trang ${w.page} ` : ""}${esc(w.message.replace(/^Trang có /, "có ").replace(/ — /, ", "))}.`, "warn")).join("")}${outDirField()}`;
  } else if (op === "pdf.watermark" || op === "pdf.page_numbers") {                               // D26
    const wm = pipes[0].find(s => s.op === "pdf.watermark"); const pn = pipes[0].find(s => s.op === "pdf.page_numbers");
    const wmo = (wm || {}).options || {}; const kind = wmo.image ? "logo" : wm ? "text" : "none";
    h = `<h2>Watermark và số trang</h2>${fSelect("wmkind", "Watermark", [["text", "Chữ"], ["logo", "Logo từ tệp ảnh"], ["none", "Không đóng dấu"]], kind)}
      ${kind === "text" ? fInput("wmtext", "Nội dung", wmo.text ?? "BẢN NỘI BỘ") : kind === "logo" ? fPath("wmimg", "Tệp logo", wmo.image || "", false) : ""}
      ${kind !== "none" ? `${fSelect("wmpos", "Vị trí", [["center", "Giữa trang"], ["bottom-right", "Góc dưới bên phải"], ["bottom-left", "Góc dưới bên trái"], ["top-right", "Góc trên bên phải"], ["top-left", "Góc trên bên trái"]], wmo.position || "center")}
      ${fInput("wmop", "Độ mờ (%)", Math.round((wmo.opacity ?? .25) * 100), "number", 'min="0" max="100"')}${fInput("wmpages", "Phạm vi", wmo.pages || "", "text", 'placeholder="Tất cả trang (vd 2-12)"')}` : ""}
      ${fSelect("pnmode", "Số bắt đầu", [["", "Không đánh số"], ["1|bottom-center", "01 · Chân trang"], ["1|bottom-right", "01 · Góc dưới phải"], ["1|top-right", "01 · Đầu trang phải"]], pn ? `${(pn.options || {}).start || 1}|${(pn.options || {}).position || "bottom-center"}` : "")}
      ${pn ? fCheck("skipcover", "Bỏ qua bìa", ((pn.options || {}).skip_first || 0) > 0) : ""}${outDirField()}`;
  } else if (op === "pdf.redact") {                                                               // D27 / D27-check-failed
    const areas = getOpt("areas") || []; const v = ws.verify && ws.verify.path === f.path ? ws.verify : null;
    h = `<h2>Che dữ liệu</h2>${v ? (v.ok ? `<span class="pill ok bar" style="margin-bottom:12px">Đã kiểm tra bản chia sẻ</span>${alertBox("Bản chia sẻ đã loại lớp chữ và ảnh xem trước liên quan.", "ok")}`
        : `<span class="pill err bar" style="margin-bottom:12px">Kiểm tra chưa đạt</span>${alertBox(`Còn dữ liệu bị che ở: ${esc(v.leaks.join(", "))}. Rà lại vùng che hoặc bật raster hóa trang.`, "err")}`) : ""}
      ${areas.map((a, i) => `<div class="li" style="background:var(--brand-soft);border-radius:9px;margin-bottom:8px;border:0"><span class="ico" style="background:transparent">${ic("target")}</span><div class="t"><b>Vùng che ${i + 1}</b><small>Trang ${a.page} · 1 vùng được chọn</small></div><button class="icon-btn plain" data-rma="${i}" aria-label="Bỏ vùng">${ic("x")}</button></div>`).join("")}
      ${!areas.length ? `<p class="muted small" style="margin:0 0 14px">Kéo chuột trên trang để khoanh vùng cần che, hoặc nhập chuỗi bên dưới.</p>` : ""}
      <label class="f"><span>Chuỗi cần che (mỗi dòng một chuỗi)</span><textarea class="in" data-k="terms" rows="3">${esc(getOpt("terms") || "")}</textarea></label>
      ${fCheck("rasterize", "Raster hóa trang sau khi che", getOpt("rasterize"))}
      <div class="small muted" style="margin:-6px 0 14px">Bản xuất luôn được kiểm: lớp chữ, metadata, bookmark, chú thích, tệp đính kèm, ảnh xem trước.</div>
      ${v ? `<div class="small" style="margin:0 0 14px">${Object.entries(v.checks || {}).map(([k, ok]) => `<div>${ok ? "✓" : "✕"} ${({text_layer: "Kiểm tra lớp chữ", metadata: "Metadata", bookmarks: "Bookmark", annotations: "Chú thích", attachments: "Tệp đính kèm", thumbnails: "Kiểm tra ảnh xem trước", raw_bytes: "Dữ liệu thô"})[k] || k}</div>`).join("")}</div>` : ""}${outDirField()}`;
  } else if (/^ocr\./.test(op)) {                                                                 // D29 / D29-missing
    const langs = state.status.ocr_languages; const lang = getOpt("lang") || "vie+eng"; const need = lang.split("+");
    const missing = need.filter(l => !langs.includes(l)); const scans = f.pageKinds ? f.pageKinds.filter(p => p.type !== "text").map(p => p.page) : [];
    const extra = state.pipelines.slice(1).map(p => (p[0] || {}).op);
    h = `<h2>Cấu hình OCR</h2>${fSelect("lang", "Ngôn ngữ", [["vie+eng", "Tiếng Việt + Tiếng Anh"], ["vie", "Tiếng Việt"], ["eng", "Tiếng Anh"]], lang, true)}
      ${fSelect("pages", "Trang cần xử lý", [["", scans.length ? "Tất cả trang scan" : "Tất cả trang"], ...(scans.length ? [[compressRanges(scans), compressRanges(scans).replace(/-/g, "–")]] : []), ...(getOpt("pages") && getOpt("pages") !== compressRanges(scans) ? [[getOpt("pages"), getOpt("pages")]] : []), ["__custom", "Chọn trang…"]], getOpt("pages") || "")}
      <label class="f"><span>Định dạng đích</span><select class="in hot" id="r-op">${[["ocr.to_pdf", "PDF tìm kiếm được"], ["ocr.to_txt", "TXT"], ["ocr.to_docx", "DOCX"], ["ocr.to_md", "Markdown có nguồn"]].map(([v, l]) => opt(v, l, op)).join("")}</select></label>
      <div class="pills" style="margin:-4px 0 16px">${[["ocr.to_txt", "TXT"], ["ocr.to_docx", "DOCX"]].filter(([v]) => v !== op).map(([v, l]) => `<button class="pill tab ${extra.includes(v) ? "on" : ""}" data-extra="${v}">${l}</button>`).join("")}</div>
      ${missing.length ? `${alertBox(`Thiếu gói ${missing.map(m => ({vie: "tiếng Việt", eng: "tiếng Anh"})[m] || "ngôn ngữ " + m).join(", ")}. Cài từ tệp offline hoặc bỏ các trang scan khỏi tác vụ.`, "warn")}<button class="btn soft block" id="r-pack" style="margin-bottom:12px">${ic("up")}Cài từ tệp offline</button><button class="btn block" id="r-noscan" style="margin-bottom:16px">${ic("x")}Bỏ các trang scan</button>`
        : alertBox(`Gói nhận diện ${need.map(m => ({vie: "Việt", eng: "Anh"})[m] || m).join(" và ")} đã sẵn sàng.`, "ok")}
      ${fCheck("deskew", "Chỉnh nghiêng", getOpt("deskew"))}${fCheck("denoise", "Giảm nhiễu", getOpt("denoise"))}
      <label class="chk" title="PDF tìm kiếm được luôn giữ ảnh gốc, chỉ thêm lớp chữ ẩn"><input type="checkbox" checked disabled> Giữ ảnh scan trong đầu ra</label>${outDirField()}`;
  } else {                                                                                        // tuyến khác: biểu mẫu chung
    const c = state.capIndex[op] || {};
    h = `<h2>${esc(ROUTE_TITLE(op, f))}</h2>${targetSelect(f)}${scopePills(f)}${(c.options || []).map(o => genericField(o, getOpt(o.key))).join("")}${outDirField()}
      ${dedicatedLink(op)}`;
  }
  const c = state.capIndex[op] || {};
  if (c.status && c.status !== "ready") h = alertBox(esc(c.hint || STATUS[c.status][0]), c.status === "needs_component" ? "warn" : "", "info") + h;
  if (ws.preview && ws.preview.path === f.path && op !== "pdf.redact") { const w = ws.preview.warnings.filter(x => x.severity !== "info" && !/^font$/.test(x.kind)); if (w.length) h += `<div style="margin-top:6px">${w.slice(0, 4).map(x => alertBox(`${x.page ? `Trang ${x.page}: ` : ""}${esc(x.message)}`, "warn")).join("")}</div>`; }
  el.innerHTML = h;
  bindRight(el, f);
}
function dedicatedLink(op) {
  const m = {"pdf.split": "#/pdf/split", "pdf.merge": "#/pdf/organize", "pdf.organize": "#/pdf/organize", "pdf.compress": "#/pdf/compress", "pdf.protect": "#/pdf/protect", "pdf.bookmarks": "#/pdf/bookmarks",
    "pdf.extract": "#/pdf/extract", "pdfa.create": "#/pdf/pdfa", "pdfa.validate": "#/pdf/pdfa", "pdf.metadata": "#/pdf/metadata", "epub.to_pdf": "#/route/epub", "epub.to_html": "#/route/epub", "epub.to_txt": "#/route/epub",
    "text.docx_to_md": "#/route/docx-md", "text.docx_to_html": "#/route/docx-md", "text.to_docx": "#/route/text", "data.to_xlsx": "#/route/csv", "tables.to_xlsx": "#/tables", "tables.to_csv": "#/tables"}[op];
  return m ? `<a class="btn block" href="${m}">${ic("ext")}Mở màn hình chi tiết</a>` : "";
}
function genericField(o, v) {
  if (o.type === "bool") return fCheck(o.key, o.label, v);
  if (o.type === "select") return fSelect(o.key, o.label, o.choices.map(c => [c, c === "" ? "(như nguồn)" : String(c)]), v);
  if (o.type === "path") return fPath(o.key, o.label, v || "", false);
  if (o.type === "json" || o.type === "list") return `<label class="f"><span>${esc(o.label)}</span><input class="in mono" data-k="${o.key}" data-t="${o.type}" value="${esc(o.type === "list" ? (v || []).join(", ") : JSON.stringify(v ?? o.default ?? null))}"></label>`;
  if (o.type === "textarea") return `<label class="f"><span>${esc(o.label)}</span><textarea class="in" data-k="${o.key}">${esc(v || "")}</textarea></label>`;
  return fInput(o.key, o.label, v ?? "", o.type === "number" ? "number" : o.type === "password" ? "password" : "text");
}
function fontAlert(f) {
  const p = ws.preview && ws.preview.path === f.path ? ws.preview.warnings.filter(w => w.kind === "font" && w.severity !== "info") : [];
  if (!p.length) return "";
  return p.slice(0, 3).map(w => alertBox(`${esc(w.font)} → ${esc(w.substitute)}. Bố cục có thể lệch nhẹ.`, "warn")).join("") + `<button class="btn block" id="r-compare" style="margin-bottom:14px">${ic("layers")}So sánh trang</button>`;
}
function bindRight(el, f) {
  const step = mainStep(); const reflow = () => { ws.preview = null; ws.showPreview = false; drawRight(); drawFoot(); drawCenter(); };
  bindPaths(el, (k, v) => { if (k === "outdir") { state.output = {...state.output, dir: v, mode: state.output.mode === "beside" ? "folder" : state.output.mode}; drawFoot(); }
    else if (k === "wmimg") { const wm = editable()[0].find(s => s.op === "pdf.watermark"); wm.options = {...wm.options, image: v, text: ""}; } else setOpt(k, v); });
  $$("[data-scope]", el).forEach(b => b.onclick = () => { state.scope = b.dataset.scope; drawAll(); });
  const rop = $("#r-op", el); if (rop) rop.onchange = () => { const pipes = editable(); pipes[0] = [{op: rop.value, options: {}}]; if (state.scope !== "file") state.pipelines = pipes; reflow(); };
  $$("[data-k]", el).forEach(x => x.addEventListener("change", () => {
    const k = x.dataset.k, v = x.type === "checkbox" ? x.checked : x.value;
    const pipes = editable(); const op = step && step.op;
    if (k === "paperori") { const [p, o] = v.split("|"); setOpt("paper", p); setOpt("orientation", o); }
    else if (k === "pages" && v === "__custom") { promptBox("Chọn trang", "Trang (vd 1-3,5)", "").then(r => { if (r) setOpt("pages", r); drawRight(); drawFoot(); }); return; }
    else if (k === "sheet1") setOpt("sheets", v ? [v] : []);
    else if (k === "repeat_header") setOpt("repeat_header_rows", v ? "1:1" : "");
    else if (k === "paperimg") { if (v === "image") setOpt("page_mode", "image"); else { setOpt("page_mode", "paper"); setOpt("paper", v); } }
    else if (["width_px", "quality", "image_name"].includes(k)) { const imgSteps = state.pipelines.flat().filter(s => /slides\.to_(png|jpg)/.test(s.op)); imgSteps.forEach(s => setOpt(k, k === "image_name" ? v.replace("{index:03}", "{index}") : v === "" ? "" : Number(v), s)); }
    else if (k === "slides") state.pipelines.flat().filter(s => /^slides\./.test(s.op)).forEach(s => setOpt("slides", v, s));
    else if (/^size\d+$/.test(k)) setOpt("width_px", v === "" ? "" : Number(v), state.pipelines[+k.slice(4)][0]);
    else if (["wmkind", "wmtext", "wmpos", "wmop", "wmpages", "pnmode", "skipcover"].includes(k)) {
      const p0 = pipes[0]; let wm = p0.find(s => s.op === "pdf.watermark"); let pn = p0.find(s => s.op === "pdf.page_numbers");
      if (k === "wmkind") { if (v === "none") { pipes[0] = p0.filter(s => s.op !== "pdf.watermark"); } else { if (!wm) { wm = {op: "pdf.watermark", options: {}}; pipes[0] = [wm, ...p0.filter(s => s.op !== "pdf.watermark")]; } if (v === "text") { wm.options.image = ""; wm.options.text = wm.options.text || "BẢN NỘI BỘ"; } }
        if (!pipes[0].length) pipes[0] = [{op: "pdf.page_numbers", options: {}}]; }
      if (wm && k === "wmtext") wm.options.text = v; if (wm && k === "wmpos") wm.options.position = v; if (wm && k === "wmop") wm.options.opacity = Math.max(0, Math.min(1, Number(v) / 100)); if (wm && k === "wmpages") wm.options.pages = v;
      if (k === "pnmode") { if (!v) pipes[0] = pipes[0].filter(s => s.op !== "pdf.page_numbers"); else { const [s0, pos] = v.split("|"); if (!pn) { pn = {op: "pdf.page_numbers", options: {format: "{n}"}}; pipes[0].push(pn); } pn.options.start = +s0; pn.options.position = pos; } }
      if (pn && k === "skipcover") pn.options.skip_first = v ? 1 : 0;
      if (state.scope !== "file") state.pipelines = pipes;
      if (!pipes[0].length) pipes[0] = [{op: "pdf.watermark", options: {}}];
    }
    else if (x.dataset.t === "json") { try { setOpt(k, x.value.trim() ? JSON.parse(x.value) : null); } catch { toast("JSON không hợp lệ", true); } }
    else if (x.dataset.t === "list") setOpt(k, x.value.split(",").map(s => s.trim()).filter(Boolean));
    else if (x.type === "number") setOpt(k, x.value === "" ? "" : Number(x.value));
    else setOpt(k, v);
    ws.preview = null; ws.verify = null;
    if (["paperori", "sheet1", "slides", "pnmode", "wmkind", "lang", "mode"].includes(k)) drawAll(); else drawFoot();
  }));
  $$("[data-sheet]", el).forEach(x => x.onchange = () => { const all = $$("[data-sheet]", el).filter(y => y.checked).map(y => y.dataset.sheet); setOpt("sheets", all.length === $$("[data-sheet]", el).length ? [] : all); drawRight(); drawFoot(); });
  $$("[data-mode]", el).forEach(x => x.onclick = (e) => { e.preventDefault(); setOpt("mode", x.dataset.mode); reflow(); });
  $$("[data-fit]", el).forEach(x => x.onclick = () => { setOpt("fit", x.dataset.fit); drawRight(); });
  $$("[data-rmp]", el).forEach(x => x.onclick = () => { state.pipelines.splice(+x.dataset.rmp, 1); if (!state.pipelines.length) state.pipelines = [[]]; drawAll(); });
  $$("[data-rma]", el).forEach(x => x.onclick = () => { const a = getOpt("areas") || []; a.splice(+x.dataset.rma, 1); setOpt("areas", a); ws.verify = null; drawAll(); });
  $$("[data-extra]", el).forEach(x => x.onclick = () => { const op = x.dataset.extra; const i = state.pipelines.findIndex((p, j) => j > 0 && p[0] && p[0].op === op);
    if (i > 0) state.pipelines.splice(i, 1); else state.pipelines.push([{op, options: {...(state.pipelines[0][0] || {}).options}}]); drawRight(); drawFoot(); });
  const rs = $("#r-slide", el); if (rs) rs.onchange = () => { const v = rs.value; const o = {...((state.pipelines.flat().find(s => /^slides\./.test(s.op)) || {}).options || {})};
    const pipes = []; if (v.includes("png") || v.includes("jpg")) pipes.push([{op: "slides.to_" + (v.includes("jpg") ? "jpg" : "png"), options: {width_px: 1920, ...o}}]); if (v.includes("pdf")) pipes.push([{op: "slides.to_pdf", options: {slides: o.slides || ""}}]);
    state.pipelines = pipes; state.scope = "all"; reflow(); };
  const pa = $("#r-pdfalso", el); if (pa) pa.onchange = () => { if (!pa.checked) state.pipelines = state.pipelines.filter(p => p[0].op !== "slides.to_pdf"); reflow(); };
  const rc = $("#r-combine", el); if (rc) rc.onchange = () => { state.combine = rc.checked; drawFoot(); };
  const rr = $("#r-rot", el); if (rr) rr.onclick = () => { const r = {...(getOpt("rotations") || {})}; r[f.name] = ((r[f.name] || 0) + 90) % 360; setOpt("rotations", r); drawCenter(); };
  const rp = $("#r-pack", el); if (rp) rp.onclick = installOcrPack;
  const rn = $("#r-noscan", el); if (rn) rn.onclick = () => { const txt = (f.pageKinds || []).filter(p => p.type === "text").map(p => p.page); if (!txt.length) { removeFile(f.path); toast("Đã bỏ tệp scan khỏi tác vụ OCR"); } else { setOpt("pages", compressRanges(txt)); toast("Đã bỏ các trang scan khỏi tác vụ"); } drawAll(); };
  const cmp = $("#r-compare", el); if (cmp) cmp.onclick = () => compareModal(f.path, ws.preview.outputs[0].path, (ws.preview.warnings.find(w => w.page) || {}).page || 1, ws.preview.warnings.filter(w => w.kind === "font"));
}

/* ---------------- thanh dưới */
const tplHasSheet = () => /\{sheet/.test((state.output || {}).template || "");
function estimateOutputs() {
  let n = 0; const files = state.files.filter(f => !["corrupt", "unsupported", "missing"].includes(f.status) && !f.duplicate_of);
  for (const p of state.pipelines.filter(p => p.length)) { const last = state.capIndex[p[p.length - 1].op] || {}; const o = p[0].options || {};
    if ((last.multi_input === "required") || (last.multi_input === "optional" && state.combine)) { n += 1; continue; }
    for (const f of files) { if (!(last.sources || []).length || !(state.capIndex[p[0].op] || {sources: []}).sources.includes(f.format)) continue;
      if (/png|jpg/.test(last.target) && last.id !== "images.to_pdf") n += rangeList(o.slides || o.pages, unitsOf(f)).length;
      else if (/sheet\.to_(csv|tsv)/.test(last.id) || (last.id === "sheet.to_pdf" && (o.per_sheet || tplHasSheet()))) n += (o.sheets || []).length || (f.units || {}).count || 1; else n += 1; } }
  return {files: files.length, outputs: n};
}
function drawFoot() {
  const el = $("#w-foot"); if (!el) return;
  const e = estimateOutputs(); const op = (mainStep() || {}).op || "";
  const f = curSel(); const warns = state.files.filter(x => ["needs_password", "mismatch", "corrupt"].includes(fileStatus(x)) || x.duplicate_of).length;
  const label = /^ocr\./.test(op) && f && f.scanPages ? `${f.scanPages} trang scan được chọn` : op === "pdf.redact" ? `${(getOpt("areas") || []).length} vùng che${(getOpt("areas") || []).length ? " · Trang " + [...new Set((getOpt("areas") || []).map(a => a.page))].join(", ") : ""}${String(getOpt("terms") || "").trim() ? ` · ${String(getOpt("terms")).split("\n").filter(x => x.trim()).length} chuỗi` : ""}` : `${e.files} tệp · ${e.outputs} đầu ra dự kiến`;
  el.innerHTML = `<b>${label}</b>${warns ? pill(`${warns} cảnh báo`, "warn") : pill(`Đích: ${state.output.mode === "beside" ? "cạnh nguồn" : base(state.output.dir)}`, "info")}<span class="sp"></span>
    <button class="btn lg" id="f-try" ${ws.previewBusy ? "disabled" : ""}>${ic("play")}${ws.previewBusy ? "Đang chạy thử…" : "Chạy thử"}</button><button class="btn pri" id="f-run" ${e.files && op ? "" : "disabled"}>${ic("batch")}${esc(PRIMARY(op))}</button>`;
  $("#f-try").onclick = tryRun;
  $("#f-run").onclick = () => { if (/^ocr\./.test(op) && f) { location.hash = "#/ocr/clean/" + encodeURIComponent(f.path); return; } startBatch(); };
}
async function tryRun() {
  const f = curSel(); const pipe = editable()[0]; if (!f || !pipe || !pipe.length) return;
  ws.previewBusy = true; drawFoot();
  const r = await guard(() => api("/preview/convert", {method: "POST", body: {path: f.path, steps: pipe.map(s => ({op: s.op, options: s.options || {}})), password: state.passwords[f.path]}}));
  ws.previewBusy = false;
  if (r) { ws.preview = {...r, path: f.path}; ws.showPreview = true;
    if (pipe[0].op === "pdf.redact") { const terms = String(getOpt("terms") || "").split("\n").filter(Boolean); const vr = await guard(() => api("/pdf/verify-redaction", {method: "POST", body: {path: r.outputs[0].path, terms}}));
      ws.verify = vr ? {path: f.path, ok: vr.passed, leaks: vr.leaks, checks: vr.checks} : null; }
    toast("Đã chạy thử trên tệp đang chọn — chưa ghi ra thư mục đích"); }
  drawAll();
}
async function savePresetFromWorkspace() {
  const name = await promptBox("Lưu preset", "Tên preset"); if (!name) return;
  const out = {...state.output}; delete out.dir;
  const r = await guard(() => api("/presets", {method: "POST", body: {name, description: state.pipelines.map(p => p.map(s => (state.capIndex[s.op] || {}).label).join(" → ")).join(" · "), pipelines: state.pipelines.filter(p => p.length), output: out, combine: state.combine}}));
  if (r) toast(`Đã lưu preset “${name}”`);
}

/* So sánh trang nguồn và bản xuất (dùng ở D11-font, D36) */
function compareModal(src, out, page = 1, notes = []) {
  let pg = page, mode = "side";
  const pw = state.passwords[src];
  const body = () => `<div class="pills"><button class="pill tab ${mode === "side" ? "on" : ""}" data-m="side">Song song</button><button class="pill tab ${mode === "over" ? "on" : ""}" data-m="over">Chồng lớp</button><button class="pill tab ${mode === "flip" ? "on" : ""}" data-m="flip">Lật trước / sau</button>
    <span class="sp"></span><button class="btn xs" data-p="-1">${ic("chevl")}</button><b class="small">Trang ${pg}</b><button class="btn xs" data-p="1">${ic("chevr")}</button></div>
    ${mode === "side" ? `<div class="grid g2"><div class="card"><h2>Nguồn · Trang ${pg}</h2><img class="paper doc-img" style="width:100%" src="${url("/preview/thumb", {path: src, page: pg, w: 800, password: pw})}" alt=""></div><div class="card"><h2>Bản thử · Trang ${pg}</h2><img class="paper doc-img" style="width:100%" src="${url("/preview/thumb", {path: out, page: pg, w: 800})}" alt=""></div></div>`
    : mode === "over" ? `<div style="position:relative;max-width:640px;margin:auto"><img class="paper doc-img" style="width:100%" src="${url("/preview/thumb", {path: src, page: pg, w: 800, password: pw})}" alt=""><img style="position:absolute;inset:0;width:100%;mix-blend-mode:difference" src="${url("/preview/thumb", {path: out, page: pg, w: 800})}" alt=""></div><p class="small muted" style="text-align:center">Vùng sáng là khác biệt giữa nguồn và bản thử.</p>`
    : `<div style="max-width:640px;margin:auto"><img id="flip" class="paper doc-img" style="width:100%;cursor:pointer" src="${url("/preview/thumb", {path: src, page: pg, w: 800, password: pw})}" alt=""><p class="small muted" id="flipcap" style="text-align:center">Nguồn — bấm ảnh để lật</p></div>`}
    ${notes.length ? alertBox(notes.map(n => esc(n.message)).join("<br>"), "warn") : ""}`;
  return modal("So sánh và kiểm chất lượng", `<div id="cmp">${body()}</div>`, [{label: "Đóng"}], {size: "xwide", onOpen: (bg) => {
    const wire = () => { $$("[data-m]", bg).forEach(b => b.onclick = () => { mode = b.dataset.m; $("#cmp", bg).innerHTML = body(); wire(); });
      $$("[data-p]", bg).forEach(b => b.onclick = () => { pg = Math.max(1, pg + +b.dataset.p); $("#cmp", bg).innerHTML = body(); wire(); });
      const fl = $("#flip", bg); if (fl) { let after = false; fl.onclick = () => { after = !after; fl.src = after ? url("/preview/thumb", {path: out, page: pg, w: 800}) : url("/preview/thumb", {path: src, page: pg, w: 800, password: pw}); $("#flipcap", bg).textContent = after ? "Bản thử — bấm ảnh để lật" : "Nguồn — bấm ảnh để lật"; }; } };
    wire(); }});
}

/* ---------------- D41 · Vị trí và tên đầu ra (và D41-no-space) */
route("output", async () => {
  const c = page({nav: "batch", crumb: ["Vị trí và tên đầu ra"]});
  const draw = async () => {
    const o = state.output;
    c.innerHTML = ph("Vị trí và tên đầu ra", "Kiểm trước đường dẫn sau khi chuẩn hóa tên.", `<button class="btn pri" id="o-run" ${state.files.length ? "" : "disabled"}>${ic("play")}Xác nhận và chạy</button>`) +
      `<div class="grid g2" style="align-items:start"><div class="card"><h2>Quy tắc lưu</h2><div class="pills" style="margin-bottom:14px"><button class="pill tab ${o.mode !== "beside" ? "on" : ""}" data-mode="folder">Thư mục chỉ định</button><button class="pill tab ${o.mode === "beside" ? "on" : ""}" data-mode="beside">Cạnh nguồn</button></div>
      ${o.mode !== "beside" ? fPath("dir", "Thư mục đầu ra", o.dir) + fCheck("mirror", "Giữ cây thư mục nguồn", o.mode === "mirror") : ""}
      ${fInput("template", "Mẫu tên", o.template)}<div class="row small" style="margin:-6px 0 14px">${["{name}", "{index:03}", "{date}", "{format}", "{page}", "{sheet}"].map(t => `<button class="btn xs" data-tok="${t}">${t}</button>`).join("")}</div>
      ${fSelect("conflict", "Nếu trùng tên", [["suffix", "Thêm hậu tố"], ["skip", "Bỏ qua"], ["overwrite", "Ghi đè (cần xác nhận)"]], o.conflict)}${fCheck("ascii_only", "Bỏ dấu tiếng Việt trong tên tệp", o.ascii_only)}
      <div id="o-check">${state.files.length ? alertBox("Đang kiểm dung lượng và quyền ghi…", "", "info") : ""}</div></div>
      <div class="card"><h2>Xem trước cây đích</h2><div class="tree" id="o-tree"><span class="muted">${state.files.length ? "Đang lập kế hoạch…" : "Thêm tệp để xem cây đích."}</span></div><div id="o-notes" style="margin-top:14px"></div></div></div>`;
    bindPaths(c, (k, v) => { state.output.dir = v; draw(); });
    $$("[data-mode]", c).forEach(b => b.onclick = () => { state.output.mode = b.dataset.mode === "beside" ? "beside" : (state.output.mode === "mirror" ? "mirror" : "folder"); draw(); });
    $$("[data-tok]", c).forEach(b => b.onclick = () => { const i = $("[data-k=template]", c); i.value = i.value.replace(/\.\{format\}$/, "") + "_" + b.dataset.tok + (b.dataset.tok === "{format}" ? "" : ".{format}"); i.dispatchEvent(new Event("change")); });
    $$("[data-k]", c).forEach(x => x.addEventListener("change", () => { const k = x.dataset.k;
      if (k === "mirror") state.output.mode = x.checked ? "mirror" : "folder"; else if (k === "dir") return; else state.output[k] = x.type === "checkbox" ? x.checked : x.value; draw(); }));
    $("#o-run").onclick = () => startBatch();
    if (!state.files.length || !state.pipelines.some(p => p.length)) { if (state.files.length) $("#o-check").innerHTML = alertBox("Chưa chọn định dạng đích. <a href='#/targets'>Chọn định dạng</a>", "warn"); return; }
    const p = await guard(() => api("/plan", {method: "POST", body: {files: runnableFiles(), config: buildConfig(), passwords: state.passwords}}));
    if (!p || !$("#o-tree")) return;
    const paths = p.tasks.filter(t => t.status !== "skipped").map(t => t.planned.path);
    const common = commonDir(paths);
    $("#o-tree").innerHTML = paths.length ? buildTree(paths.map(x => x.slice(common.length).replace(/^[\\/]/, "")), shortPath(common)) : `<span class="muted">Không có đầu ra hợp lệ.</span>`;
    const space = p.tasks.flatMap(t => t.meta.checks || []).find(x => x.label === "Dung lượng trống" && !x.ok);
    const perm = p.tasks.flatMap(t => t.meta.checks || []).find(x => x.label === "Quyền ghi đích" && !x.ok);
    $("#o-check").innerHTML = space ? `${alertBox(`Thiếu dung lượng ở đích. Khả dụng: ${esc(space.detail)}. Chọn thư mục khác hoặc giải phóng dung lượng.`, "warn")}<button class="btn" id="o-change">${ic("folder")}Đổi thư mục</button>`
      : perm ? alertBox(esc(perm.detail || "Không có quyền ghi thư mục đích"), "err") : alertBox("Đủ dung lượng · Có quyền ghi", "ok");
    const ch = $("#o-change"); if (ch) ch.onclick = async () => { const d = await pickOne({files: false, title: "Chọn thư mục đích khác"}); if (d) { state.output.dir = d; state.output.mode = "folder"; draw(); } };
    const notes = [...new Set(p.tasks.flatMap(t => t.planned.notes || []))]; const conf = p.tasks.filter(t => t.planned.conflict).length;
    $("#o-notes").innerHTML = notes.map(n => alertBox(esc(n) + (n.includes("ký tự cấm") ? " (ví dụ dấu hai chấm được thay bằng dấu gạch)" : "") + ".", "", "info")).join("") + (conf ? alertBox(`${conf} tên trùng với tệp đã có — áp dụng quy tắc “${{suffix: "thêm hậu tố", skip: "bỏ qua", overwrite: "ghi đè"}[state.output.conflict]}”.`, "warn") : "");
  };
  draw();
});
function commonDir(paths) { if (!paths.length) return ""; const split = paths.map(p => p.split(/[\\/]/).slice(0, -1)); let i = 0;
  while (split.every(s => s[i] !== undefined && s[i] === split[0][i])) i++; return split[0].slice(0, i).join("/") || "/"; }
