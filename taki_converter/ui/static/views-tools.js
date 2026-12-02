/* Trích bảng (F11), PDF/A · EPUB · Metadata (F16), Preset (F15), Thư mục theo dõi (F18). */
"use strict";

route("tables", async (main) => {
  const pdfs = state.files.filter(f => f.format === "pdf");
  main.innerHTML = `<h1>Trích bảng</h1><p class="sub">Khoanh vùng trên trang, nhận diện lưới, chỉnh ranh giới cột/hàng, gộp/tách ô, sửa ô, định kiểu cột rồi xuất XLSX/CSV.</p>
  <div class="grid g2"><div class="card">
    <div class="row"><select id="t-file" style="flex:1;width:auto">${pdfs.map(f => `<option value="${esc(f.path)}">${esc(f.name)}</option>`).join("")}<option value="">— Chọn PDF khác… —</option></select>
      <label class="small">Trang <input type="number" id="t-page" value="1" min="1" style="width:70px"></label>
      <label class="check small" style="margin:0"><input type="checkbox" id="t-ocr"> Bắt buộc OCR</label></div>
    <p class="small muted">Kéo chuột trên trang để khoanh vùng bảng (bỏ trống = tự tìm bảng).</p>
    <div class="ocr-img" id="t-imgbox" style="margin-top:6px"></div>
    <div class="row" style="margin-top:8px"><button class="primary" id="t-detect">▦ Nhận diện bảng</button><span class="small muted" id="t-reg"></span></div>
  </div>
  <div class="card"><div class="row"><h2 style="margin:0">Lưới bảng</h2><span class="spacer"></span><span id="t-stat" class="small"></span></div><div id="t-grid" class="empty">Chưa có bảng.</div></div></div>
  <div class="card" style="margin-top:12px"><div class="row"><h2 style="margin:0">Bảng đã thêm vào xuất (<span id="t-n">0</span>)</h2><span class="spacer"></span>
    <select id="t-target" style="width:auto"><option value="xlsx">XLSX (mỗi bảng một sheet + sheet Nguồn)</option><option value="csv">CSV (mỗi bảng một tệp)</option></select><button class="primary" id="t-export">Xuất</button></div><div id="t-list" class="small"></div></div>`;
  state.tGrids = state.tGrids || [];
  let region = null, grid = null, msel = null;
  const file = () => $("#t-file").value;
  const showPage = () => {
    const p = file(); if (!p) return;
    region = null; $("#t-reg").textContent = "";
    $("#t-imgbox").innerHTML = `<img id="t-img" src="${url("/preview/thumb", {path: p, page: $("#t-page").value, w: 900, password: state.passwords[p]})}" alt="" draggable="false" style="max-width:100%">`;
    const box = $("#t-imgbox"); let st = null, sel = null;
    box.onmousedown = (e) => { const r = box.getBoundingClientRect(); st = [e.clientX - r.left, e.clientY - r.top]; sel && sel.remove(); sel = document.createElement("div"); sel.className = "ocr-sel"; box.append(sel); e.preventDefault(); };
    box.onmousemove = (e) => { if (!st) return; const r = box.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; Object.assign(sel.style, {left: Math.min(x, st[0]) + "px", top: Math.min(y, st[1]) + "px", width: Math.abs(x - st[0]) + "px", height: Math.abs(y - st[1]) + "px"}); };
    box.onmouseup = async (e) => { if (!st) return; const r = box.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
      const inf = await api("/preview/info?" + qs({path: p, password: state.passwords[p]})); const sz = (inf.page_sizes || [])[+$("#t-page").value - 1] || [595, 842]; const s = sz[0] / r.width;
      region = [Math.min(x, st[0]) * s, Math.min(y, st[1]) * s, Math.max(x, st[0]) * s, Math.max(y, st[1]) * s]; st = null;
      if (region[2] - region[0] < 8) { region = null; sel.remove(); } $("#t-reg").textContent = region ? `Vùng: ${region.map(v => Math.round(v)).join(", ")} pt` : ""; };
  };
  const TY = {text: "Chữ", code: "Mã (giữ 0 đầu)", number: "Số", date: "Ngày"};
  const drawGrid = () => {
    if (!grid) return;
    const flags = {}; (grid.flags || []).forEach(f => { if (f.row != null) flags[`${f.row},${f.col}`] = f.reason; });
    const ncol = (grid.cells[0] || []).length;
    $("#t-stat").innerHTML = `${grid.cells.length} dòng × ${ncol} cột · nguồn chữ: ${grid.source === "ocr" ? '<span class="badge warn">OCR</span>' : '<span class="badge ok">lớp chữ PDF</span>'} · ${Object.keys(flags).length} ô cần rà`;
    $("#t-grid").className = "";
    $("#t-grid").innerHTML = `<div class="row small" style="margin-bottom:6px"><label>Ranh cột (pt) <input id="g-cols" class="mono" value="${grid.cols.map(v => Math.round(v * 10) / 10).join(", ")}"></label></div>
      <div class="row small" style="margin-bottom:6px"><label>Ranh hàng (pt) <input id="g-rows" class="mono" value="${grid.rows.map(v => Math.round(v * 10) / 10).join(", ")}"></label><button class="small" id="g-apply">Áp dụng ranh giới</button></div>
      <div class="row small" style="margin-bottom:6px"><button class="small" id="g-merge">Gộp ô đã chọn</button><button class="small" id="g-unmerge">Tách tất cả ô gộp</button><span class="muted">Shift+bấm để chọn vùng ô</span></div>
      <div style="overflow:auto;max-height:52vh"><table class="grid-ed"><thead><tr>${[...Array(ncol).keys()].map(c => `<th><select data-ct="${c}" class="small">${Object.entries(TY).map(([k, v]) => `<option value="${k}" ${grid.types[c] === k ? "selected" : ""}>${v}</option>`).join("")}</select></th>`).join("")}</tr></thead>
      <tbody>${grid.cells.map((row, r) => `<tr>${row.map((v, c) => `<td class="${flags[`${r},${c}`] ? "flag" : ""}" title="${esc(flags[`${r},${c}`] || "")}" data-rc="${r},${c}"><input value="${esc(v)}" data-cell="${r},${c}"></td>`).join("")}</tr>`).join("")}</tbody></table></div>
      ${(grid.merges || []).length ? `<p class="small muted">Ô gộp: ${grid.merges.map(m => `[${m.join(",")}]`).join(" ")}</p>` : ""}
      ${(grid.flags || []).filter(f => f.row == null).map(f => `<p class="small"><span class="badge warn">Cột ${f.col + 1}</span> ${esc(f.reason)}</p>`).join("")}
      <div class="row" style="margin-top:8px"><label class="small">Tên sheet <input id="g-name" value="${esc(grid.sheet_name || `Trang${grid.page}`)}" style="width:160px"></label><button class="primary" id="g-add">＋ Thêm vào danh sách xuất</button></div>`;
    const refresh = async () => { const g = await guard(() => api("/tables/refresh", {method: "POST", body: grid})); if (g) { grid = g; drawGrid(); } };
    $("#g-apply").onclick = () => { grid.cols = $("#g-cols").value.split(",").map(Number).filter(v => !isNaN(v)).sort((a, b) => a - b); grid.rows = $("#g-rows").value.split(",").map(Number).filter(v => !isNaN(v)).sort((a, b) => a - b); grid.edits = {}; refresh(); };
    $$("[data-ct]").forEach(s => s.onchange = () => { grid.col_types = {...(grid.col_types || {}), [s.dataset.ct]: s.value}; refresh(); });
    $$("[data-cell]").forEach(i => i.onchange = () => { grid.edits = {...(grid.edits || {}), [i.dataset.cell]: i.value}; grid.cells[+i.dataset.cell.split(",")[0]][+i.dataset.cell.split(",")[1]] = i.value; });
    $$("[data-rc]").forEach(td => td.onclick = (e) => { const [r, c] = td.dataset.rc.split(",").map(Number); if (e.shiftKey && msel) { msel = [Math.min(msel[0], r), Math.min(msel[1], c), Math.max(msel[2], r), Math.max(msel[3], c)]; } else msel = [r, c, r, c];
      $$("[data-rc]").forEach(x => { const [rr, cc] = x.dataset.rc.split(",").map(Number); x.classList.toggle("msel", rr >= msel[0] && rr <= msel[2] && cc >= msel[1] && cc <= msel[3]); }); });
    $("#g-merge").onclick = () => { if (!msel || (msel[0] === msel[2] && msel[1] === msel[3])) return toast("Chọn vùng nhiều ô (Shift+bấm)", true); grid.merges = [...(grid.merges || []), msel]; refresh(); };
    $("#g-unmerge").onclick = () => { grid.merges = []; refresh(); };
    $("#g-add").onclick = () => { grid.sheet_name = $("#g-name").value; state.tGrids.push(JSON.parse(JSON.stringify(grid))); drawList(); toast("Đã thêm bảng"); };
  };
  const drawList = () => { $("#t-n").textContent = state.tGrids.length; $("#t-list").innerHTML = state.tGrids.map((g, i) => `<div class="row">• <b>${esc(g.sheet_name)}</b> — ${esc(base(g.source_file))} trang ${g.page}, ${g.cells.length} dòng <button class="small ghost" data-tr="${i}">✕</button></div>`).join("") || "Chưa có bảng."; $$("[data-tr]").forEach(b => b.onclick = () => { state.tGrids.splice(+b.dataset.tr, 1); drawList(); }); };
  $("#t-file").onchange = async () => { if (!file()) { const p = await pickOne({dirs: false}); if (p) { await addPaths([p]); render(); } } else showPage(); };
  $("#t-page").onchange = showPage;
  $("#t-detect").onclick = async () => { const p = file(); if (!p) return; $("#t-grid").innerHTML = "Đang nhận diện…";
    const g = await guard(() => api("/tables/detect", {method: "POST", body: {path: p, page: +$("#t-page").value, region, force_ocr: $("#t-ocr").checked, password: state.passwords[p]}}));
    if (g) { grid = g; drawGrid(); } else $("#t-grid").innerHTML = ""; };
  $("#t-export").onclick = async () => { if (!state.tGrids.length) return toast("Chưa có bảng nào", true);
    const p = state.tGrids[0].source_file;
    const r = await guard(() => api("/tables/export", {method: "POST", body: {grids: state.tGrids, target: $("#t-target").value, output: state.output, passwords: state.passwords[p] ? {[p]: state.passwords[p]} : {}}}));
    if (r) { state.tGrids = []; location.hash = "#/jobs/" + r.id; } };
  drawList();
  if (file()) showPage();
});

route("archive", async (main) => {
  const pdfs = state.files.filter(f => f.format === "pdf");
  const epubs = state.files.filter(f => f.format === "epub");
  main.innerHTML = `<h1>PDF/A · EPUB · Metadata</h1><p class="sub">Tạo tệp và kiểm định được báo cáo riêng. Khi chưa có veraPDF, kết quả kiểm định đến từ bộ kiểm nội bộ và được ghi rõ là chưa xác thực độc lập.</p>
  <div class="grid g2">
  <div class="card"><h2>Kiểm định PDF/A</h2><div class="row"><select id="a-file" style="flex:1;width:auto">${pdfs.map(f => `<option value="${esc(f.path)}">${esc(f.name)}</option>`).join("")}<option value="">— Chọn PDF… —</option></select>
    <select id="a-prof" style="width:auto">${["PDF/A-2b", "PDF/A-1b", "PDF/A-3b", "PDF/A-2u"].map(p => `<option>${p}</option>`).join("")}</select></div>
    <div class="row" style="margin-top:8px"><button id="a-val">Kiểm định</button><button class="primary" id="a-make">Tạo PDF/A (qua hàng đợi)</button></div><div id="a-res" style="margin-top:8px"></div></div>
  <div class="card"><h2>Metadata PDF</h2><div id="m-box" class="small muted">Chọn PDF ở ô bên trái.</div></div>
  <div class="card"><h2>EPUB</h2><div class="row"><select id="e-file" style="flex:1;width:auto">${epubs.map(f => `<option value="${esc(f.path)}">${esc(f.name)}</option>`).join("")}<option value="">— Chọn EPUB… —</option></select></div><div id="e-res" class="small" style="margin-top:8px"></div></div>
  <div class="card"><h2>Tạo EPUB từ Markdown/HTML</h2><p class="small">Thêm tệp .md/.html vào lô, chọn tuyến “Markdown/HTML → EPUB”, bật “Gộp tất cả thành một tệp” để ghép nhiều chương. Sau khi tạo, bấm ⇆ trong hàng đợi để xem trước EPUB.</p><button id="go-epub">Mở Chuyển đổi lô với tuyến EPUB</button></div></div>`;
  const pick = async (sel, fmt) => { if (!$(sel).value) { const p = await pickOne({dirs: false}); if (p) { await addPaths([p]); render(); } return null; } return $(sel).value; };
  const showMeta = async () => { const p = $("#a-file").value; if (!p) return;
    const m = await guard(() => api("/pdf/metadata?" + qs({path: p, password: state.passwords[p]}))); if (!m) return;
    $("#m-box").innerHTML = `<dl class="kv">${Object.entries(m.info).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}<dt>XMP</dt><dd>${m.xmp_present ? `có (${m.xmp_size} byte)` : "không"}</dd></dl>
      <div class="grid g2" style="margin-top:8px">${["title", "author", "subject", "keywords"].map(k => `<label class="f"><span>${k}</span><input data-mk="${k}" value="${esc(m.info[k] || "")}"></label>`).join("")}</div>
      <label class="check"><input type="checkbox" id="m-strip"> Xóa metadata không cần thiết trước khi ghi</label><button class="primary" id="m-save">Ghi bản mới (so sánh trước/sau trong hàng đợi)</button>`;
    $("#m-save").onclick = async () => { const fields = {}; $$("[data-mk]").forEach(i => { if (i.value) fields[i.dataset.mk] = i.value; });
      const r = await guard(() => api("/jobs", {method: "POST", body: {files: [{path: p}], config: {steps: [{op: "pdf.metadata", options: {fields, strip: $("#m-strip").checked}}], output: state.output}, name: "Metadata: " + base(p), passwords: state.passwords}}));
      if (r) location.hash = "#/jobs/" + r.id; };
  };
  $("#a-file").onchange = async () => { if (await pick("#a-file")) showMeta(); };
  $("#a-val").onclick = async () => { const p = $("#a-file").value; if (!p) return;
    const r = await guard(() => api("/pdfa/validate", {method: "POST", body: {path: p, profile: $("#a-prof").value}})); if (!r) return;
    $("#a-res").innerHTML = `<p>${esc(r.profile)} — ${r.passed ? '<span class="badge ok">ĐẠT</span>' : '<span class="badge err">KHÔNG ĐẠT</span>'} <span class="badge ${r.independent ? "ok" : "info"}">${esc(r.validator)}${r.independent ? "" : " · chưa xác thực độc lập"}</span></p>
      <table class="small"><tbody>${r.items.map(i => `<tr><td>${i.ok ? "✓" : "✕"}</td><td>${esc(i.label)}</td><td class="muted">${esc(i.detail || "")}</td></tr>`).join("")}</tbody></table>`; };
  $("#a-make").onclick = async () => { const p = $("#a-file").value; if (!p) return;
    const r = await guard(() => api("/jobs", {method: "POST", body: {files: [{path: p}], config: {steps: [{op: "pdfa.create", options: {profile: $("#a-prof").value}}], output: state.output}, name: "PDF/A: " + base(p), passwords: state.passwords}}));
    if (r) location.hash = "#/jobs/" + r.id; };
  $("#e-file").onchange = async () => { const p = await pick("#e-file"); if (!p) return;
    const r = await guard(() => api("/epub/info?" + qs({path: p}))); if (!r) return;
    $("#e-res").innerHTML = `${r.drm ? '<p class="badge err">EPUB có DRM — không thể chuyển nội dung mã hóa</p>' : ""}<dl class="kv">${Object.entries(r.metadata).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}<dt>Chương</dt><dd>${r.chapters.length}</dd></dl>
      <h3 style="margin-top:8px">Mục lục</h3>${r.toc.map(t => `<div>${"&nbsp;".repeat((t.level - 1) * 4)}• ${esc(t.title)} <span class="muted">tr. ${t.page}</span></div>`).join("") || "<span class='muted'>Không có</span>"}
      <div class="thumbs" style="margin-top:8px">${[1, 2, 3].map(i => `<figure class="thumb"><img src="${url("/preview/thumb", {path: p, page: i, w: 220})}" alt=""><div class="cap">Trang ${i}</div></figure>`).join("")}</div>`; };
  $("#go-epub").onclick = () => { state.pipelines = [[{op: "epub.create", options: {}}]]; state.toolOp = null; location.hash = "#/workspace"; };
  if ($("#a-file").value) showMeta();
  if ($("#e-file").value) $("#e-file").onchange();
});

/* ------------------------------------------------------------------ Preset */
route("presets", async (main) => {
  const list = await api("/presets");
  main.innerHTML = `<div class="row"><div><h1>Preset & quy trình nhiều bước</h1><p class="sub">Preset nhập từ máy khác vẫn được lưu khi thiếu thành phần — các bước thiếu được đánh dấu kèm cách bổ sung. Mật khẩu và đường dẫn riêng bị loại khỏi tệp xuất.</p></div><span class="spacer"></span>
    <label class="btn">⬆ Nhập preset<input type="file" accept=".json" hidden id="imp"></label><button class="primary" id="new">＋ Preset mới</button></div>
  <div class="grid g2">${list.map(p => `<div class="card"><div class="row"><h2 style="margin:0">${esc(p.name)}</h2>${p.builtin ? '<span class="badge info">mẫu</span>' : ""}${p.data.imported ? '<span class="badge">đã nhập</span>' : ""}<span class="spacer"></span><span class="small muted">v${p.version}</span></div>
    <p class="small muted">${esc(p.data.description || "")}</p>
    ${(p.data.pipelines || []).map((pl, i) => `<div class="small">${(p.data.pipelines.length > 1 ? `Đầu ra ${i + 1}: ` : "")}${pl.map(s => { const st = p.check.steps.find(x => x.pipeline === i && x.op === s.op) || {}; return `<span class="badge ${st.status === "ready" ? "ok" : st.status === "unverified" ? "info" : "warn"}" title="${esc(st.hint || "")}">${esc(st.label || s.op)}</span>`; }).join(" → ")}</div>`).join("")}
    ${p.check.ok ? "" : `<div class="small" style="margin-top:6px;color:var(--warn)">${p.check.steps.filter(s => !["ready", "unverified"].includes(s.status)).map(s => `Bước ${s.step}: ${esc(s.hint || s.status)}`).concat(p.check.problems.map(x => esc(x.message))).join("<br>")}</div>`}
    <div class="row" style="margin-top:10px"><button class="primary small" data-use="${p.id}">Dùng</button><button class="small" data-edit="${p.id}">Sửa</button><button class="small" data-dup="${p.id}">Nhân bản</button>
      <a class="btn small" href="${url(`/presets/${p.id}/export`)}">Xuất</a><button class="small" data-ver="${p.id}">Phiên bản</button><button class="small" data-test="${p.id}">Chạy thử 1 mẫu</button>${p.builtin ? "" : `<button class="small danger" data-del="${p.id}">Xóa</button>`}</div></div>`).join("")}</div>`;
  const byId = Object.fromEntries(list.map(p => [p.id, p]));
  $$("[data-use]").forEach(b => b.onclick = () => applyPreset(byId[b.dataset.use]));
  $$("[data-dup]").forEach(b => b.onclick = async () => { await api(`/presets/${b.dataset.dup}/duplicate`, {method: "POST"}); render(); });
  $$("[data-del]").forEach(b => b.onclick = async () => { if (await confirmBox("Xóa preset", "Xóa preset này?", "Xóa", true)) { await api("/presets/" + b.dataset.del, {method: "DELETE"}); render(); } });
  $$("[data-ver]").forEach(b => b.onclick = async () => { const v = await api(`/presets/${b.dataset.ver}/versions`); modal("Lịch sử phiên bản", `<table class="small"><tbody>${v.map(x => `<tr><td>v${x.version}</td><td>${fmtTime(x.created_at)}</td><td class="mono">${esc(JSON.stringify(x.data.pipelines))}</td><td><button class="small" data-restore="${x.version}">Khôi phục</button></td></tr>`).join("")}</tbody></table>`, [{label: "Đóng"}], {wide: true, onOpen: (bg, close) => $$("[data-restore]", bg).forEach(r => r.onclick = async () => { const d = v.find(x => x.version == r.dataset.restore).data; await api("/presets", {method: "POST", body: {...d, id: b.dataset.ver}}); close(); render(); toast("Đã khôi phục thành phiên bản mới"); })}); });
  $$("[data-test]").forEach(b => b.onclick = async () => { const p = byId[b.dataset.test]; if (!state.files.length) { const f = await pickOne({dirs: false, title: "Chọn 1 tệp mẫu để chạy thử"}); if (!f) return; await addPaths([f]); }
    const files = [state.files.find(f => f.path === state.sel) || state.files[0]];
    const r = await guard(() => api("/jobs", {method: "POST", body: {files: files.map(f => ({path: f.path, root: f.root})), config: {...p.data, output: {...state.output, ...(p.data.output || {}), dir: state.output.dir}}, name: `Chạy thử preset: ${p.name}`, preset_id: p.id, passwords: state.passwords}}));
    if (r) location.hash = "#/jobs/" + r.id; });
  $("#imp").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const r = await guard(async () => api("/presets/import", {method: "POST", body: JSON.parse(await f.text())})); if (r) { toast(r.check.ok ? "Đã nhập preset" : "Đã nhập preset — có bước thiếu thành phần, xem chi tiết trên thẻ"); render(); } };
  const editor = async (p) => {
    const d = p ? JSON.parse(JSON.stringify(p.data)) : {name: "", description: "", pipelines: [[{op: "auto.to_pdf", options: {}}]], output: {mode: "folder", template: "{name}.{format}"}};
    const v = await modal(p ? "Sửa preset" : "Preset mới", `<label class="f"><span>Tên</span><input id="pe-name" value="${esc(d.name)}"></label><label class="f"><span>Mô tả</span><input id="pe-desc" value="${esc(d.description || "")}"></label>
      <label class="f"><span>Chuỗi bước (JSON: danh sách đầu ra, mỗi đầu ra là danh sách bước {op, options})</span><textarea id="pe-pipe" class="mono" style="min-height:200px">${esc(JSON.stringify(d.pipelines, null, 2))}</textarea></label>
      <label class="f"><span>Lưu đích (JSON)</span><input id="pe-out" class="mono" value="${esc(JSON.stringify(d.output || {}))}"></label>
      <label class="f"><span>Khi có lỗi</span><select id="pe-err"><option value="continue">Bỏ mục lỗi, tiếp tục</option><option value="stop">Dừng</option></select></label>
      <div id="pe-check" class="small"></div><p class="small muted">Tuyến hợp lệ: ${state.caps.map(c => `<span class="mono">${c.id}</span>`).join(", ")}</p>`,
      [{label: "Hủy"}, {label: "Kiểm tương thích", value: async (bg) => { try { const pl = JSON.parse($("#pe-pipe", bg).value); const probs = []; for (const s of pl) probs.push(...(await api("/pipeline/check", {method: "POST", body: {steps: s}})).problems); $("#pe-check", bg).innerHTML = probs.length ? probs.map(x => `<div style="color:var(--warn)">• ${esc(x.message)}</div>`).join("") : '<span class="badge ok">Các bước tương thích</span>'; } catch (e) { $("#pe-check", bg).textContent = "JSON lỗi: " + e.message; } return false; }},
       {label: "Lưu", cls: "primary", value: (bg) => { try { return {...d, id: p && p.id, name: $("#pe-name", bg).value, description: $("#pe-desc", bg).value, pipelines: JSON.parse($("#pe-pipe", bg).value), output: JSON.parse($("#pe-out", bg).value || "{}"), error_policy: $("#pe-err", bg).value}; } catch (e) { toast("JSON lỗi: " + e.message, true); return false; } }}], {wide: true});
    if (v) { const r = await guard(() => api("/presets", {method: "POST", body: v})); if (r) { toast(r.check.ok ? "Đã lưu" : "Đã lưu — có bước cần thành phần/không tương thích"); render(); } }
  };
  $("#new").onclick = () => editor(null);
  $$("[data-edit]").forEach(b => b.onclick = () => editor(byId[b.dataset.edit]));
});

/* ------------------------------------------------------------------ Thư mục theo dõi */
route("watch", async (main) => {
  const w = await api("/watch");
  const presets = await api("/presets");
  main.innerHTML = `<div class="row"><div><h1>Thư mục theo dõi</h1><p class="sub">Tệp mới chỉ được xử lý sau khi kích thước/thời gian sửa ổn định; thư mục đích bị loại khỏi phạm vi quét để tránh vòng xử lý; dấu đã xử lý được lưu theo nội dung.</p></div><span class="spacer"></span>
    <button id="wpause">${w.paused ? "▶ Tiếp tục theo dõi" : "⏸ Tạm dừng tất cả"}</button><button class="primary" id="wnew">＋ Thêm quy tắc</button></div>
  ${w.rules.length ? w.rules.map(r => `<div class="card" style="margin-bottom:10px"><div class="row"><h2 style="margin:0">${esc(r.name)}</h2>${r.enabled ? '<span class="badge ok">đang theo dõi</span>' : '<span class="badge">tắt</span>'}${r.last_error ? `<span class="badge err" title="${esc(r.last_error)}">lỗi</span>` : ""}<span class="spacer"></span>
    <button class="small" data-prev="${r.id}">Xem trước tác vụ</button><button class="small" data-tog="${r.id}">${r.enabled ? "Tắt" : "Bật"}</button><button class="small danger" data-wdel="${r.id}">Xóa</button></div>
    <dl class="kv small" style="margin-top:8px"><dt>Thư mục</dt><dd class="mono">${esc(r.folder)}</dd><dt>Định dạng</dt><dd>${esc((r.config.formats || []).join(", ") || "tất cả hỗ trợ")}</dd>
    <dt>Xử lý</dt><dd>${r.config.preset_id ? `Preset: ${esc((presets.find(p => p.id === r.config.preset_id) || {}).name || r.config.preset_id)}` : esc(((r.config.pipelines || [[]])[0] || []).map(s => s.op).join(" → "))}</dd>
    <dt>Đích</dt><dd class="mono">${esc((r.config.output || {}).dir || "(thư mục _TAKI_ket_qua trong thư mục theo dõi)")}</dd><dt>Đợi ổn định</dt><dd>${r.config.stable_sec || 3} giây</dd><dt>Lần quét cuối</dt><dd>${fmtTime(r.last_scan) || "—"}</dd></dl>
    ${r.seen.length ? `<details><summary class="small">Đã xử lý ${r.seen.length} tệp gần đây</summary><table class="small"><tbody>${r.seen.map(s => `<tr><td>${esc(base(s.path))}</td><td>${fmtTime(s.processed_at)}</td><td><a href="#/jobs/${s.job_id}">lô</a></td></tr>`).join("")}</tbody></table></details>` : ""}</div>`).join("") : `<div class="card empty">Chưa có quy tắc nào.</div>`}`;
  $("#wpause").onclick = async () => { await api("/watch/pause", {method: "POST", body: {paused: !w.paused}}); render(); };
  const byId = Object.fromEntries(w.rules.map(r => [r.id, r]));
  $$("[data-wdel]").forEach(b => b.onclick = async () => { if (await confirmBox("Xóa quy tắc", "Xóa quy tắc theo dõi (không xóa tệp)?", "Xóa", true)) { await api("/watch/" + b.dataset.wdel, {method: "DELETE"}); render(); } });
  $$("[data-tog]").forEach(b => b.onclick = async () => { const r = byId[b.dataset.tog]; await api("/watch", {method: "POST", body: {...r.config, id: r.id, name: r.name, folder: r.folder, enabled: !r.enabled}}); render(); });
  $$("[data-prev]").forEach(b => b.onclick = async () => { const p = await guard(() => api(`/watch/${b.dataset.prev}/preview`)); if (p) modal("Tác vụ dự kiến", `<p class="small">${p.already_processed} tệp đã xử lý trước đó (bỏ qua).</p><table class="small"><thead><tr><th>Nguồn</th><th>Đích</th><th>Trạng thái</th></tr></thead><tbody>${p.pending.map(t => `<tr><td>${esc(base(t.input))}</td><td class="mono">${esc(t.output)}</td><td>${badge(t.status)} ${esc((t.reasons || []).join("; "))}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">Không có tệp mới.</td></tr>`}</tbody></table>`, [{label: "Đóng"}], {wide: true}); });
  $("#wnew").onclick = async () => {
    const v = await modal("Quy tắc theo dõi mới", `<label class="f"><span>Thư mục theo dõi</span><div class="row"><input id="w-f" style="flex:1;width:auto"><button id="w-fp">…</button></div></label>
      <label class="f"><span>Tên</span><input id="w-n"></label>
      <label class="f"><span>Chỉ các định dạng (phân tách dấu phẩy, để trống = tất cả)</span><input id="w-x" placeholder="docx, pdf, jpg"></label>
      <label class="f"><span>Xử lý bằng preset</span><select id="w-p"><option value="">— Dùng tuyến đơn —</option>${presets.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></label>
      <label class="f"><span>…hoặc tuyến đơn</span><select id="w-o">${state.caps.filter(c => c.status !== "needs_component").map(c => `<option value="${c.id}" ${c.id === "auto.to_pdf" ? "selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label>
      <label class="f"><span>Thư mục đích (không được trùng thư mục theo dõi)</span><div class="row"><input id="w-d" style="flex:1;width:auto" placeholder="Để trống = _TAKI_ket_qua bên trong"><button id="w-dp">…</button></div></label>
      <div class="grid g2"><label class="f"><span>Đợi ổn định (giây)</span><input id="w-s" type="number" value="3"></label><label class="check" style="margin-top:22px"><input type="checkbox" id="w-r"> Bao gồm thư mục con</label></div>`,
      [{label: "Hủy"}, {label: "Lưu", cls: "primary", value: (bg) => ({folder: $("#w-f", bg).value, name: $("#w-n", bg).value || base($("#w-f", bg).value), formats: $("#w-x", bg).value.split(",").map(s => s.trim().toLowerCase()).filter(Boolean),
        preset_id: $("#w-p", bg).value || null, pipelines: $("#w-p", bg).value ? null : [[{op: $("#w-o", bg).value, options: {}}]], output: $("#w-d", bg).value ? {dir: $("#w-d", bg).value, mode: "folder"} : {}, stable_sec: +$("#w-s", bg).value, recursive: $("#w-r", bg).checked, enabled: true})}],
      {onOpen: (bg) => { $("#w-fp", bg).onclick = async () => { const p = await pickOne({files: false}); if (p) $("#w-f", bg).value = p; }; $("#w-dp", bg).onclick = async () => { const p = await pickOne({files: false}); if (p) $("#w-d", bg).value = p; }; }});
    if (v) { const r = await guard(() => api("/watch", {method: "POST", body: v})); if (r) { toast("Đã thêm quy tắc"); render(); } }
  };
  pollTimer = setInterval(() => { if (location.hash === "#/watch" && !$(".modal-bg")) render(); }, 8000);
});

/* ------------------------------------------------------------------ khởi động */
document.addEventListener("keydown", (e) => {
  if (e.target.matches("input,textarea,select") && !(e.ctrlKey || e.metaKey)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") { e.preventDefault(); pickPaths().then(async p => { if (p) { await addPaths(p); location.hash = "#/workspace"; render(); } }); }
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && location.hash.startsWith("#/workspace")) { e.preventDefault(); runBatch(false); }
  if (e.altKey && /^[1-9]$/.test(e.key)) { const a = $$(".sidebar a")[+e.key - 1]; if (a) { e.preventDefault(); location.hash = a.getAttribute("href"); } }
});
$("#theme-toggle").onclick = async () => { const cur = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; applyTheme(cur); await api("/settings", {method: "PUT", body: {theme: cur}}); };
$("#ver").textContent = "v" + document.body.dataset.version;
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme());
loadBase().then(() => applyTheme()).catch(() => {});
render();
