/* Quản lý: D43–D45 preset & chuỗi, D49–D51 cài đặt & engine, D52–D54 tự động hóa & dòng lệnh, D55 tích hợp TAKI, D56 chẩn đoán, thư viện thiết kế. */
"use strict";

const P_ICON = {"khoa-hoc": "layers", "ai-agent": "spark", "so-hoa": "ocr", "boc-bang": "grid", email: "target", "slide-content": "image"};
function applyPreset(p) {
  state.presetId = p.id; state.pipelines = JSON.parse(JSON.stringify(p.data.pipelines)); state.combine = !!p.data.combine; state.scope = "all";
  state.presetPipes = pipeOps(state.pipelines);   // đổi tuyến sau đó thì lô không còn tính là dùng preset (BUG-1471)
  state.output = {...state.output, ...(p.data.output || {})}; if (!state.output.dir) state.output.dir = state.status.settings.default_output_dir;
  state.errorPolicy = p.data.error_policy || "continue";
  toast(`Đã áp dụng preset “${p.name}”`);
  location.hash = state.files.length ? "#/workspace" : "#/batch";
}
const stepSummary = (s) => { const o = s.options || {}; const c = state.capIndex[s.op] || {};
  switch (s.op) { case "ocr.to_pdf": case "ocr.to_txt": case "ocr.to_docx": case "ocr.to_md": return `Trang scan · ${o.lang === "vie" ? "Việt" : o.lang === "eng" ? "Anh" : "Việt/Anh"}`;
    case "pdf.compress": return `Mức ${({email: "Email", screen: "Màn hình", print: "Bản in"})[o.preset || "email"]}${o.target_kb ? ` · ${Math.round(o.target_kb / 1024)} MB` : ""}`;
    case "pdf.watermark": return `${o.image ? "Logo" : `“${o.text || "BẢN NỘI BỘ"}”`} · ${({center: "giữa trang", "bottom-right": "góc dưới"})[o.position || "center"] || o.position}`;
    case "pdf.page_numbers": return `Số trang · ${o.format || "{n}"}`; case "office.doc_to_pdf": case "auto.to_pdf": return "Giữ bố cục";
    case "pdf.to_docx": return o.mode === "edit" ? "Ưu tiên chỉnh sửa" : "Giữ bố cục"; case "pdfa.create": return o.profile || "PDF/A-2b";
    case "slides.to_png": case "slides.to_jpg": return `${o.width_px ? o.width_px + " px" : "150 dpi"}${o.slides ? " · slide " + o.slides : ""}`;
    default: return c.target ? `→ ${c.target.toUpperCase()}` : ""; } };
const STEP_ICON = (op) => /^ocr/.test(op) ? "ocr" : /compress/.test(op) ? "list" : /watermark|page_numbers/.test(op) ? "pencil" : /slides|images|png|jpg/.test(op) ? "image" : /pdfa/.test(op) ? "target" : /md|tables|data|sheet/.test(op) ? "grid" : "doc";

/* D43 · Thư viện preset */
route("presets", async (sub, id) => {
  if (sub === "edit") return presetEdit(id);
  if (sub === "chain") return presetChain(id);
  const c = page({nav: "presets", crumb: ["Thư viện preset"]});
  const list = await api("/presets");
  c.innerHTML = ph("Thư viện preset", "Dùng cấu hình có sẵn cho các công việc lặp lại.", `<label class="btn lg">${ic("up")}Nhập preset<input type="file" accept=".json" hidden id="ps-imp"></label><a class="btn pri" href="#/presets/edit/new">${ic("plus")}Tạo preset</a>`) +
    `<div class="grid g3">${list.map(p => `<div class="card" style="position:relative"><div class="row" style="margin-bottom:12px;flex-wrap:nowrap"><span class="ico">${ic(P_ICON[p.id] || STEP_ICON(((p.data.pipelines || [[]])[0][0] || {}).op || ""))}</span><b style="font-size:15px;flex:1">${esc(p.name)}</b>
      <a class="icon-btn plain" href="#/presets/edit/${p.id}" aria-label="Sửa preset ${esc(p.name)}">${ic("pencil")}</a></div>
      <p class="muted" style="margin:0 0 14px;font-size:14.5px">${esc(p.data.short || (p.data.pipelines || []).map(pl => pl.map(s => (state.capIndex[s.op] || {}).label || s.op).join(" → ")).join(" · "))}</p>
      <div class="row"><button class="btn soft" data-use="${p.id}">${ic("arrow")}Dùng preset</button>${p.check.ok ? "" : pill("Thiếu thành phần", "warn")}${p.builtin ? "" : pill("v" + p.version, "plain")}</div></div>`).join("")}</div>`;
  const byId = Object.fromEntries(list.map(p => [p.id, p]));
  $$("[data-use]", c).forEach(b => b.onclick = () => applyPreset(byId[b.dataset.use]));
  $("#ps-imp").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const r = await guard(async () => api("/presets/import", {method: "POST", body: JSON.parse(await f.text())}));
    if (r) { toast(r.check.ok ? "Đã nhập preset" : "Đã nhập preset — có bước thiếu thành phần"); location.hash = "#/presets/edit/" + r.preset.id; } };
});

/* D44 · Sửa và trao đổi preset */
async function presetEdit(id) {
  const c = page({nav: "presets", crumb: ["Sửa và trao đổi preset"]});
  const list = await api("/presets"); let p = list.find(x => x.id === id);
  const isNew = !p; const d = p ? JSON.parse(JSON.stringify(p.data)) : {name: "Preset mới", pipelines: [[{op: "auto.to_pdf", options: {}}]], output: {mode: "folder", template: "{name}.{format}"}};
  let scrub = true;
  const check = p ? p.check : (await api("/pipeline/check", {method: "POST", body: {steps: d.pipelines[0]}})) && {ok: true, steps: [], problems: []};
  const missing = (check.steps || []).filter(s => !["ready", "unverified"].includes(s.status));
  c.innerHTML = ph("Sửa và trao đổi preset", `${esc(d.name)} · Phiên bản ${p ? p.version : 1}`, `${p && !p.builtin ? `<button class="btn ghost danger" id="pe-del">${ic("x")}Xóa</button>` : ""}${p ? `<button class="btn lg" id="pe-dup">${ic("copy")}Nhân bản</button><button class="btn lg" id="pe-ver">${ic("clock")}Phiên bản</button>` : ""}<button class="btn pri" id="pe-save">${ic("check")}Lưu preset</button>`) +
    `<div class="grid g2" style="align-items:start"><div class="card"><h2>Thiết lập preset</h2>${fInput("name", "Tên preset", d.name)}${fInput("inputs_desc", "Đầu vào", d.inputs_desc || "", "text", 'placeholder="vd DOCX, PPTX, PDF và ảnh"')}
      ${fInput("short", "Đầu ra", d.short || d.description || "", "text", 'placeholder="vd PDF gộp có mục lục"')}${fInput("schema", "Phiên bản schema", p ? p.schema_version : 3, "text", "readonly")}
      <label class="chk"><input type="checkbox" id="pe-scrub" checked> Không kèm đường dẫn cá nhân</label></div>
    <div class="card"><h2>Kiểm tra khi nhập</h2>${missing.length ? alertBox(`Máy này thiếu thành phần cho ${missing.length} bước. Vẫn có thể lưu preset và cài bổ sung sau.`, "warn") : alertBox("Mọi bước đều chạy được trên máy này.", "ok")}
      ${(check.steps || []).map(s => `<div class="li"><span class="ico">${ic(STEP_ICON(s.op))}</span><div class="t"><b>Bước ${s.step}${d.pipelines.length > 1 ? ` · đầu ra ${s.pipeline + 1}` : ""}: ${esc(s.label || s.op)}</b><small>${esc(s.hint || (s.status === "unverified" ? "Chưa xác minh trên hệ này" : "Sẵn sàng trên máy này"))}</small></div>${pill(STATUS[s.status] ? (s.status === "needs_component" ? "Thiếu thành phần" : STATUS[s.status][0]) : s.status, s.status === "ready" ? "ok" : s.status === "unverified" ? "info" : "warn")}</div>`).join("")}
      ${(check.problems || []).map(x => alertBox(esc(x.message), "warn")).join("")}
      <div class="row" style="margin:14px 0"><label class="btn">${ic("up")}Nhập preset<input type="file" accept=".json" hidden id="pe-imp"></label>${p ? `<button class="btn" id="pe-exp">${ic("down")}Xuất preset</button>` : ""}</div>
      <button class="btn pri block" id="pe-chain">${ic("arrow")}Mở chuỗi xử lý</button></div></div>`;
  const collect = () => ({...d, ...readForm(c), id: isNew ? undefined : p.id, scrub_private: $("#pe-scrub").checked});
  const save = async () => { const v = collect(); delete v.schema; const r = await guard(() => api("/presets", {method: "POST", body: v})); if (r) { toast("Đã lưu preset"); return r; } };
  $("#pe-save").onclick = async () => { const r = await save(); if (r) location.hash = "#/presets/edit/" + r.id; };
  $("#pe-chain").onclick = async () => { const r = isNew ? await save() : p; if (r) { state.chainDraft = null; location.hash = "#/presets/chain/" + r.id; } };
  $("#pe-imp").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const r = await guard(async () => api("/presets/import", {method: "POST", body: JSON.parse(await f.text())})); if (r) location.hash = "#/presets/edit/" + r.preset.id; };
  if ($("#pe-exp")) $("#pe-exp").onclick = () => exportFromApi(`taki-preset-${(p.name || p.id).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}.json`, `/presets/${p.id}/export`);
  if (p) {
    $("#pe-dup").onclick = async () => { const r = await api(`/presets/${p.id}/duplicate`, {method: "POST"}); location.hash = "#/presets/edit/" + r.id; };
    $("#pe-ver").onclick = async () => { const v = await api(`/presets/${p.id}/versions`);
      modal("Lịch sử phiên bản", `<div class="tbl dense"><table><thead><tr><th>Phiên bản</th><th>Thời gian</th><th>Chuỗi</th><th></th></tr></thead><tbody>${v.map(x => `<tr><td class="b">v${x.version}</td><td>${fmtTime(x.created_at)}</td><td class="small">${esc((x.data.pipelines || []).map(pl => pl.map(s => (state.capIndex[s.op] || {}).label || s.op).join(" → ")).join(" · "))}</td><td><button class="btn xs" data-r="${x.version}">Khôi phục</button></td></tr>`).join("")}</tbody></table></div>`,
        [{label: "Đóng"}], {size: "xwide", onOpen: (bg, close) => $$("[data-r]", bg).forEach(b => b.onclick = async () => { const dd = v.find(x => x.version == b.dataset.r).data; await api("/presets", {method: "POST", body: {...dd, id: p.id}}); close(); toast("Đã khôi phục thành phiên bản mới"); render(); })}); };
    const del = $("#pe-del"); if (del) del.onclick = async () => { if (await confirmBox("Xóa preset", `Xóa preset “${esc(p.name)}”?`, "Xóa", true)) { await api("/presets/" + p.id, {method: "DELETE"}); location.hash = "#/presets"; } };
  }
}

/* D45 · Trình dựng chuỗi chuyển đổi */
async function presetChain(id) {
  const c = page({nav: "presets", crumb: ["Chuỗi chuyển đổi"]});
  const p = (await api("/presets")).find(x => x.id === id); if (!p) { location.hash = "#/presets"; return; }
  const d = state.chainDraft && state.chainDraft.id === id ? state.chainDraft.data : JSON.parse(JSON.stringify(p.data)); state.chainDraft = {id, data: d};
  let pi = 0;
  const draw = async () => {
    const steps = d.pipelines[pi] || []; const probs = (await api("/pipeline/check", {method: "POST", body: {steps}})).problems;
    const outMode = {beside: "Cạnh nguồn", folder: "Một thư mục", mirror: "Giữ cây thư mục"}[(d.output || {}).mode || "folder"];
    const pairs = steps.slice(1).map((s, i) => { const prev = state.capIndex[steps[i].op] || {}; const cur = state.capIndex[s.op] || {}; const bad = probs.find(x => x.step === i + 2);
      return {t: `${String(prev.target || "?").toUpperCase()} đầu ra của bước ${i + 1}`, s: `Dùng làm đầu vào ${cur.label || s.op}`, bad}; });
    c.innerHTML = ph("Chuỗi chuyển đổi", `Preset ${esc(p.name)}`, `<button class="btn pri" id="ch-save">${ic("check")}Lưu chuỗi</button>`) +
      (d.pipelines.length > 1 ? `<div class="pills">${d.pipelines.map((_, i) => `<button class="pill tab ${i === pi ? "on" : ""}" data-pi="${i}">Đầu ra ${i + 1}</button>`).join("")}</div>` : "") +
      `<div class="grid g5" style="margin-bottom:16px">${steps.map((s, i) => `<div class="card" style="min-height:108px;cursor:pointer" data-step="${i}" tabindex="0" role="button"><div class="row" style="margin-bottom:6px;flex-wrap:nowrap"><span class="ico">${ic(STEP_ICON(s.op))}</span><b style="font-size:15px">${esc((state.capIndex[s.op] || {}).label || s.op)}</b></div><span class="muted" style="font-size:14.5px">${esc(stepSummary(s))}</span></div>`).join("")}
        <div class="card" style="min-height:108px"><div class="row" style="margin-bottom:6px"><span class="ico">${ic("folder")}</span><b style="font-size:15px">Lưu kết quả</b></div><span class="muted" style="font-size:14.5px">${outMode}</span></div>
        <button class="card" id="ch-add" style="min-height:108px;border-style:dashed;cursor:pointer;color:var(--brand);font-weight:700;background:var(--surface)">${ic("plus")} Thêm bước</button></div>
      <div class="grid g-main" style="align-items:start"><div class="card"><h2>Kiểm tương thích</h2>${pairs.length ? pairs.map(x => `<div class="li"><span class="ico">${ic(x.bad ? "alert" : "check")}</span><div class="t"><b>${esc(x.t)}</b><small>${esc(x.bad ? x.bad.message : x.s)}</small></div>${pill(x.bad ? "Không hợp lệ" : "Hợp lệ", x.bad ? "err" : "ok")}</div>`).join("") : `<p class="muted">Chuỗi một bước — không cần kiểm nối tiếp.</p>`}
        ${probs.filter(x => x.kind === "missing_engine").map(x => alertBox(esc(x.message), "warn")).join("")}</div>
      <div class="card"><h2>Quy tắc xử lý</h2>${fSelect("err", "Khi có lỗi", [["continue", "Bỏ mục lỗi, tiếp tục lô"], ["stop", "Dừng cả lô"]], d.error_policy || "continue")}
        ${fSelect("mode", "Lưu kết quả", [["folder", "Một thư mục"], ["mirror", "Giữ cây thư mục"], ["beside", "Cạnh tệp nguồn"]], (d.output || {}).mode || "folder")}<button class="btn pri" id="ch-try">${ic("play")}Thử một tệp</button></div></div>`;
    $$("[data-pi]", c).forEach(b => b.onclick = () => { pi = +b.dataset.pi; draw(); });
    $("[data-k=err]", c).onchange = (e) => d.error_policy = e.target.value;
    $("[data-k=mode]", c).onchange = (e) => { d.output = {...(d.output || {}), mode: e.target.value}; draw(); };
    $$("[data-step]", c).forEach(el => { const go = () => editStep(steps, +el.dataset.step).then(draw); el.onclick = go; el.onkeydown = (e) => e.key === "Enter" && go(); });
    $("#ch-add").onclick = async () => { const last = state.capIndex[(steps[steps.length - 1] || {}).op]; const cands = state.caps.filter(cc => !last || cc.sources.includes(last.target));
      const v = await modal("Thêm bước", fSelect("op", "Bước tiếp theo", cands.map(cc => [cc.id, `${cc.label}${cc.status === "needs_component" ? " (thiếu thành phần)" : ""}`]), (cands[0] || {}).id), [{label: "Hủy"}, {label: "Thêm", cls: "pri", value: (bg) => readForm(bg).op}]);
      if (typeof v === "string" && state.capIndex[v]) { steps.push({op: v, options: {}}); draw(); } };
    $("#ch-save").onclick = async () => { const r = await guard(() => api("/presets", {method: "POST", body: {...d, id: p.builtin ? undefined : p.id}})); if (r) { toast(p.builtin ? "Đã lưu thành preset tùy chỉnh mới" : "Đã lưu chuỗi"); state.chainDraft = null; location.hash = "#/presets/edit/" + r.id; } };
    $("#ch-try").onclick = async () => { let f = state.files[0]; if (!f) { const x = await pickOne({dirs: false, title: "Chọn một tệp để thử chuỗi"}); if (!x) return; await addPaths([x]); f = state.files.find(y => y.path === x); }
      const r = await guard(() => api("/jobs", {method: "POST", body: {files: [{path: f.path, root: f.root}], config: {...d, output: {...state.output, ...(d.output || {}), dir: state.output.dir}}, name: `Thử preset · ${p.name}`, preset_id: p.id, passwords: state.passwords}}));
      if (r) location.hash = "#/job/" + r.id; };
  };
  draw();
}
async function editStep(steps, i) {
  const s = steps[i]; const cdef = state.capIndex[s.op] || {options: []};
  const v = await modal(cdef.label || s.op, (cdef.options || []).map(o => genericField(o, (s.options || {})[o.key] ?? o.default)).join("") || `<p class="muted">Bước này không có tùy chọn.</p>`,
    [{label: "Bỏ bước", cls: "danger", icon: "x", value: () => "rm"}, {label: "Lưu bước", cls: "pri", icon: "check", value: (bg) => readForm(bg)}], {size: "wide", onOpen: (bg) => bindPaths(bg)});
  if (v === "rm") steps.splice(i, 1); else if (v && typeof v === "object") s.options = v;
}

/* D49 · Cài đặt hiệu năng */
route("settings", async (sub) => {
  if (sub && SETTINGS_PAGES[sub]) return SETTINGS_PAGES[sub]();
  const c = page({nav: "settings", crumb: ["Cài đặt hiệu năng"]});
  const s = await api("/settings");
  c.innerHTML = ph("Cài đặt hiệu năng", "Thiết lập tài nguyên và hiển thị trên thiết bị.", `<button class="btn pri" id="st-save">${ic("check")}Lưu cài đặt</button>`) + `<div class="grid g2" style="align-items:start">
    <div class="stack"><div class="card"><h2>Hiệu năng</h2>${fSelect("workers", "Worker đồng thời", [1, 2, 3, 4, 6, 8].map(n => [n, String(n)]), s.workers)}
      ${fSelect("memory_limit_mb", "Giới hạn bộ nhớ", [[0, "Không giới hạn"], [1024, "1 GB"], [2048, "2 GB"], [4096, "4 GB"], [8192, "8 GB"]], s.memory_limit_mb)}
      ${fInput("tmpdir", "Thư mục tạm", shortPath(state.status.system.data_dir + "/tmp"), "text", `readonly title="${esc(state.status.system.data_dir)}/tmp"`)}
      ${fSelect("temp_quota_mb", "Dung lượng tạm", [[2048, "Tối đa 2 GB"], [4096, "Tối đa 4 GB"], [8192, "Tối đa 8 GB"], [16384, "Tối đa 16 GB"]], s.temp_quota_mb)}</div>
    <div class="card"><h2>Giới hạn an toàn</h2>${fInput("task_timeout_sec", "Thời gian tối đa mỗi bước (giây)", s.task_timeout_sec, "number")}${fInput("max_file_mb", "Kích thước tệp tối đa (MB)", s.max_file_mb, "number")}
      ${fInput("max_pages", "Số trang tối đa", s.max_pages, "number")}${fInput("max_container_depth", "Độ sâu container tối đa", s.max_container_depth, "number")}${fCheck("include_hidden_files", "Bao gồm tệp ẩn khi thêm thư mục", s.include_hidden_files)}</div></div>
    <div class="card"><h2>Giao diện và thành phần</h2>${fSelect("theme", "Giao diện", [["light", "Sáng"], ["dark", "Tối"], ["system", "Theo hệ thống"]], s.theme)}
      ${fSelect("font_size", "Cỡ chữ", [[13, "Nhỏ · 13 px"], [14, "Chuẩn · 14 px"], [16, "Lớn · 16 px"]], s.font_size)}
      <button class="btn block" id="st-dark" style="margin-bottom:14px">${ic("ext")}Xem chế độ ${document.documentElement.dataset.theme === "dark" ? "sáng" : "tối"}</button>
      ${[["gear", "Engine và OCR", "Xem các khả năng đã được kiểm", "#/settings/engines"], ["target", "Quyền riêng tư", "Lưu lịch sử và cấu hình báo cáo", "#/settings/privacy"],
         ["folder", "Vị trí và tên đầu ra", "Thư mục, mẫu tên, xử lý trùng tên", "#/output"], ["ext", "Tích hợp bộ TAKI", "Office Việt, Image Batch, Knowledge OS", "#/settings/taki"],
         ["sliders", "Chẩn đoán ứng dụng", "Chạy kiểm tra mẫu, xuất log đã lọc", "#/settings/diagnostics"],
         ...(state.status && state.status.design_gallery ? [["image", "Thiết kế màn hình", "Bộ ảnh thiết kế nội bộ (chỉ bản dev)", "#/designs"]] : [])].map(([i, t, d, h]) =>
        `<a class="li click" href="${h}" style="color:inherit;text-decoration:none"><span class="ico">${ic(i)}</span><div class="t"><b>${t}</b><small>${d}</small></div></a>`).join("")}</div></div>`;
  $("#st-dark").onclick = () => { const cur = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; applyTheme(cur); render(); };
  $("#st-save").onclick = async () => { const v = readForm(c); delete v.tmpdir; ["workers", "memory_limit_mb", "temp_quota_mb", "font_size"].forEach(k => v[k] = Number(v[k]));
    const r = await guard(() => api("/settings", {method: "PUT", body: v})); if (r) { await loadBase(true); applyTheme(); toast("Đã lưu cài đặt"); } };
});
const SETTINGS_PAGES = {};

/* D50 · Quyền riêng tư và lịch sử */
SETTINGS_PAGES.privacy = async () => {
  const c = page({nav: "settings", crumb: ["Quyền riêng tư và lịch sử"]});
  const [s, cs] = await Promise.all([api("/settings"), api("/cache/size")]);
  c.innerHTML = ph("Quyền riêng tư và lịch sử", "Quản lý thông tin lưu cục bộ sau chuyển đổi.", `<button class="btn pri" id="pv-save">${ic("check")}Lưu</button>`) + `<div class="grid g2" style="align-items:start">
    <div class="card"><h2>Lịch sử và báo cáo</h2><label class="chk"><input type="checkbox" data-k="keep_history" ${s.history_days > 0 ? "checked" : ""}> Lưu lịch sử trên máy</label>
      ${fCheck("report_hide_paths", "Ẩn đường dẫn trong báo cáo", s.report_hide_paths)}${fCheck("log_redact_paths", "Ẩn tên tệp trong log chẩn đoán", s.log_redact_paths)}
      ${fSelect("history_days", "Thời gian lưu", [[7, "7 ngày"], [30, "30 ngày"], [90, "90 ngày"], [180, "180 ngày"], [365, "365 ngày"]], s.history_days || 30)}
      ${fCheck("allow_online_downloads", "Cho phép tải gói engine/OCR qua mạng (mặc định tắt)", s.allow_online_downloads)}</div>
    <div class="card"><h2>Dữ liệu tạm</h2>${fInput("size", "Kích thước hiện tại", fmtSize(cs.bytes), "text", "readonly")}<label class="chk"><input type="checkbox" data-k="clean_tmp" ${s.keep_temp_on_error ? "" : "checked"}> Dọn file tạm sau khi xong</label>
      <button class="btn block" id="pv-clear" style="margin-bottom:12px">${ic("erase")}Dọn cache</button><a class="btn block" href="#/settings/diagnostics">${ic("gear")}Xem chẩn đoán</a></div></div>`;
  $("#pv-clear").onclick = async () => { const r = await guard(() => api("/cache/clear", {method: "POST"})); if (r) { toast(`Đã dọn ${fmtSize(r.freed)}`); render(); } };
  $("#pv-save").onclick = async () => { const v = readForm(c); const body = {report_hide_paths: v.report_hide_paths, log_redact_paths: v.log_redact_paths, allow_online_downloads: v.allow_online_downloads,
    history_days: v.keep_history ? Number(v.history_days) : 0, keep_temp_on_error: !v.clean_tmp}; const r = await guard(() => api("/settings", {method: "PUT", body})); if (r) toast("Đã lưu"); };
};

/* D51 · Engine và gói OCR offline */
SETTINGS_PAGES.engines = async () => {
  const c = page({nav: "settings", crumb: ["Engine và gói OCR offline"]});
  const st = await loadBase(true); const E = st.engines; const packs = (await api("/ocr/packs")).packs; const plat = st.system.platform;
  const rows = [["Chuyển Office", "libreoffice", "Office → PDF, bảng tính, slide"], ["Markdown, HTML, EPUB", "pandoc", "Văn bản và sách điện tử"], ["Nén và PDF/A", "ghostscript", "Nén PDF, tạo PDF/A"], ["PDF và hình ảnh", "pymupdf", "Đọc, ghi, render PDF"]];
  c.innerHTML = ph("Engine và gói OCR offline", "Kiểm năng lực và cài thành phần bổ sung.", `<button class="btn pri" id="en-inst">${ic("up")}Cài từ tệp</button>`) +
    `<div class="tbl" style="margin-bottom:14px"><table><thead><tr><th>Thành phần</th><th>Nền tảng</th><th>Khả năng</th><th>Trạng thái</th><th></th></tr></thead><tbody>
    ${rows.map(([t, k, cap]) => `<tr><td class="b">${t}</td><td>Thiết bị này · ${esc(plat)}</td><td>${cap}</td><td>${E[k].available ? pill("Đã kiểm trên thiết bị", "ok") : pill("Chưa cài", "warn")}</td><td><button class="btn" data-eng="${k}">${ic("ext")}Chi tiết</button></td></tr>`).join("")}
    ${["vie", "eng"].map(code => { const pk = packs.find(x => x.code === code); return `<tr><td class="b">OCR ${code === "vie" ? "Việt · vi" : "Anh · en"}</td><td>Thiết bị này</td><td>Nhận diện tiếng ${code === "vie" ? "Việt" : "Anh"}</td><td>${pk && E.tesseract.available ? pill("Sẵn sàng", "ok") : pill(E.tesseract.available ? "Thiếu gói" : "Thiếu Tesseract", "warn")}</td>
      <td>${pk ? `<button class="btn" data-test="${code}">${ic("play")}Thử OCR mẫu</button>` : `<button class="btn" data-inst="1">${ic("up")}Cài gói</button>`}</td></tr>`; }).join("")}
    ${packs.filter(x => !["vie", "eng", "osd"].includes(x.code)).map(pk => `<tr><td class="b">OCR · ${esc(pk.code)}</td><td>${pk.source === "app" ? "Gói của ứng dụng" : "Hệ thống"}</td><td>Gói ngôn ngữ bổ sung</td><td>${pill("Sẵn sàng", "ok")}</td><td><button class="btn" data-test="${esc(pk.code)}">${ic("play")}Thử OCR mẫu</button></td></tr>`).join("")}
    <tr><td class="b">PDF/A</td><td>Thiết bị này</td><td>Xác thực PDF/A</td><td>${E.verapdf.available ? pill("Sẵn sàng · veraPDF", "ok") : pill("Kiểm tra cơ bản · chưa có veraPDF", "warn")}</td><td><button class="btn" id="en-pdfa">${ic("ext")}Xem profile</button></td></tr></tbody></table></div>
    ${alertBox("Có thể cài nhận diện từ gói tệp trên máy (.traineddata). Gói được chép vào thư mục dữ liệu ứng dụng và ưu tiên dùng.", "", "info")}
    <details class="card" style="margin-top:6px"><summary class="b" style="cursor:pointer">Ma trận năng lực theo tuyến (${state.caps.length} tuyến)</summary><div class="tbl dense" style="margin-top:14px"><table><thead><tr><th>Tuyến</th><th>Nguồn → đích</th><th>Trạng thái</th><th>Trung thực</th></tr></thead><tbody>
      ${state.caps.map(cp => `<tr><td class="b">${esc(cp.label)}<div class="small muted mono">${esc(cp.id)}</div></td><td class="small">${cp.sources.map(x => x.toUpperCase()).join(", ")} → ${cp.target.toUpperCase()}</td><td>${statusPill(cp.status)}</td><td>${esc(cp.fidelity || "")}</td></tr>`).join("")}</tbody></table></div>
      <p class="small muted">Windows và macOS: chưa xác minh — chờ chạy bộ kiểm thử trên hệ tương ứng.</p></details>`;
  $("#en-inst").onclick = installOcrPack; $$("[data-inst]", c).forEach(b => b.onclick = installOcrPack);
  $$("[data-eng]", c).forEach(b => b.onclick = () => { const e = E[b.dataset.eng]; modal(e.label, `<dl class="kv"><dt>Trạng thái</dt><dd>${e.available ? "Có trên máy" : "Chưa cài"}</dd><dt>Phiên bản</dt><dd>${esc(e.version || "—")}</dd><dt>Đường dẫn</dt><dd class="mono">${esc(e.path || "—")}</dd><dt>Dùng cho</dt><dd>${esc(e.purpose)}</dd></dl>
    ${e.available ? "" : `<p class="small muted" style="margin-top:14px">Linux: <span class="mono">sudo apt install libreoffice tesseract-ocr tesseract-ocr-vie pandoc ghostscript</span> · macOS: <span class="mono">brew install --cask libreoffice; brew install tesseract tesseract-lang pandoc ghostscript</span> · Windows: <span class="mono">scripts\\install_engines.ps1</span>. Đặt đường dẫn bằng biến TAKI_SOFFICE, TAKI_TESSERACT, TAKI_GS, TAKI_PANDOC.</p>`}`); });
  $$("[data-test]", c).forEach(b => b.onclick = async () => { b.disabled = true; const r = await guard(() => api("/ocr/packs/test", {method: "POST", body: {code: b.dataset.test}})); b.disabled = false;
    if (r) modal("Thử OCR mẫu", `${alertBox(r.ok ? "Gói nhận diện hoạt động đúng." : "Kết quả chưa khớp mẫu.", r.ok ? "ok" : "warn")}<dl class="kv"><dt>Mẫu</dt><dd>${esc(r.expected || "")}</dd><dt>Nhận dạng</dt><dd>${esc(r.got || r.error || "")}</dd></dl>`); });
  $("#en-pdfa").onclick = () => modal("Profile PDF/A", `<div class="tbl dense"><table><thead><tr><th>Profile</th><th>Tạo tệp</th><th>Kiểm định</th></tr></thead><tbody>${["PDF/A-1b", "PDF/A-2b", "PDF/A-2u", "PDF/A-3b"].map(x => `<tr><td class="b">${x}</td><td>${E.ghostscript.available ? pill("Ghostscript", "ok") : pill("Thiếu Ghostscript", "warn")}</td><td>${E.verapdf.available ? pill("veraPDF", "ok") : pill("Nội bộ", "info")}</td></tr>`).join("")}</tbody></table></div>
    <p class="small muted">Bộ kiểm nội bộ xem XMP pdfaid, OutputIntent, font nhúng, mã hóa, JavaScript, tệp nhúng, trong suốt (A-1). Cài veraPDF để xác thực độc lập.</p>`, [{label: "Đóng"}], {size: "wide"});
};

/* D55 · Tích hợp bộ TAKI */
SETTINGS_PAGES.taki = async () => {
  const c = page({nav: "settings", crumb: ["Tích hợp bộ TAKI"]});
  const jid = (location.hash.split("?job=")[1] || ""); const [st, s, jobs] = await Promise.all([api("/taki/status"), api("/settings"), api("/jobs?limit=20")]);
  const j = jid ? await api("/jobs/" + jid).catch(() => null) : null;
  const src = j || (jobs.find(x => ["done", "warning", "partial"].includes(x.status)) ? await api("/jobs/" + jobs.find(x => ["done", "warning", "partial"].includes(x.status)).id) : null);
  const outs = src ? src.tasks.flatMap(t => (t.outputs || []).map(o => o.path)) : [];
  const has = (re) => outs.filter(p => re.test(p));
  const cards = [["office_viet", "TAKI Office Việt", "grid", "Mở bản tài liệu đầu ra để biên tập.", "Mở kết quả", "ext", has(/\.(docx|xlsx|pptx|pdf|md|txt|csv)$/i)],
    ["image_batch", "TAKI Image Batch", "image", "Đưa ảnh từ slide sang xử lý hàng loạt.", "Mở thư mục ảnh", "folder", has(/\.(png|jpe?g|tiff?)$/i)],
    ["knowledge_os", "TAKI Knowledge OS", "list", "Nhận gói Markdown có nguồn và tài nguyên kèm.", "Tạo gói Markdown", "down", has(/\.md$/i)]];
  c.innerHTML = ph("Tích hợp bộ TAKI", "Dùng kết quả ở bước tiếp theo trong quy trình.") + (src ? alertBox(`Kết quả dùng để gửi: lô “${esc(src.name)}” · ${outs.length} tệp.`, "", "info") : alertBox("Chưa có lô hoàn tất để gửi.", "warn")) +
    `<div class="grid g3" style="margin-bottom:16px">${cards.map(([k, t, i, d, b, bi, files]) => { const a = st[k]; const p = a.installed ? ["Đã phát hiện", "ok"] : k === "knowledge_os" ? ["Có thể xuất gói", "info"] : ["Chưa cài", "warn"];
      return `<div class="card"><h2>${t}</h2><span class="ico" style="margin-bottom:12px">${ic(i)}</span><p class="muted" style="margin:0 0 6px;font-size:14.5px">${d}</p>${pill(p[0], p[1])}<div style="margin-top:14px"><button class="btn" data-send="${k}" ${files.length ? "" : "disabled"} title="${files.length} tệp phù hợp">${ic(bi)}${b}</button></div></div>`; }).join("")}</div>
    <details class="card"><summary class="b" style="cursor:pointer">Đường dẫn ứng dụng TAKI</summary><div style="margin-top:14px">${fPath("office_viet", "TAKI Office Việt", s.taki_apps.office_viet, false)}${fPath("image_batch", "TAKI Image Batch", s.taki_apps.image_batch, false)}${fPath("knowledge_os_inbox", "Hộp thư TAKI Knowledge OS (thư mục nhận Markdown)", s.taki_apps.knowledge_os_inbox)}
      <p class="small muted">Khi ứng dụng đích chưa cài, TAKI CONVERTER hỏi nơi lưu rồi tạo gói .zip thủ công ở đó.</p></div></details>`;
  bindPaths(c, async (k, v) => { await api("/settings", {method: "PUT", body: {taki_apps: {...s.taki_apps, [k]: v}}}); s.taki_apps[k] = v; toast("Đã lưu đường dẫn"); });
  $$("[data-send]", c).forEach(b => b.onclick = async () => { const k = b.dataset.send, card = cards.find(x => x[0] === k), a = st[k];
    // Ứng dụng đích chưa cài (và Knowledge OS chưa đặt hộp thư) → tạo gói .zip: hỏi nơi lưu trước (BUG-1469)
    let dest_dir; if (!a.installed && !(k === "knowledge_os" && a.inbox)) {
      dest_dir = await pickOne({files: false, title: "Chọn thư mục lưu gói", start: localStorage.getItem("taki.exportdir") || (state.output && state.output.dir) || ""}); if (!dest_dir) return;
      localStorage.setItem("taki.exportdir", dest_dir); }
    const r = await guard(() => api("/taki/send", {method: "POST", body: {app: k, files: card[6], dest_dir}})); if (r) toast(r.message, !r.ok, 8000); });
};

/* D56 · Chẩn đoán ứng dụng */
SETTINGS_PAGES.diagnostics = async () => {
  const c = page({nav: "settings", crumb: ["Chẩn đoán ứng dụng"]});
  const st = state.status; const s = await api("/settings"); let items = null, busy = false;
  const base0 = () => [{label: "Giao diện desktop", status: "ok", detail: `${window.innerWidth} × ${window.innerHeight} · Cỡ chữ ${s.font_size === 14 ? "chuẩn" : s.font_size + " px"}`},
    ...st.checks.filter(x => !x.optional).map(x => ({label: x.label, status: x.ok ? "ok" : "warning", detail: x.detail || ""}))];
  const SP = {ok: ["OK", "ok"], verified: ["Đã xác minh", "ok"], warning: ["Có cảnh báo", "warn"], error: ["Lỗi", "err"], done: ["OK", "ok"], partial: ["Lỗi một phần", "warn"]};
  const draw = () => { const rows = items || base0();
    c.innerHTML = ph("Chẩn đoán ứng dụng", "Kiểm đầu ra mẫu và các thành phần đã cấu hình.", `<button class="btn lg" id="dg-log">${ic("down")}Xuất log đã lọc</button><button class="btn pri" id="dg-run" ${busy ? "disabled" : ""}>${ic("play")}${busy ? "Đang kiểm…" : "Chạy kiểm tra mẫu"}</button>`) +
      `<div class="tbl" style="margin-bottom:16px"><table><thead><tr><th>Hạng mục</th><th>Trạng thái</th><th>Chi tiết</th></tr></thead><tbody>${rows.map(r => { const [t, k] = SP[r.status] || [r.status, ""]; return `<tr><td class="b">${esc(r.label)}</td><td>${pill(t, k)}</td><td title="${esc(r.detail)}">${esc(/^([A-Za-z]:)?[\\/]/.test(r.detail || "") ? "… / " + shortPath(r.detail) : r.detail)}</td></tr>`; }).join("")}</tbody></table></div>
      <div class="card"><h2>Thông tin kỹ thuật</h2>${fInput("eo", "Engine Office", st.engines.libreoffice.version || "Chưa cài", "text", "readonly")}${fInput("wo", "Worker OCR", st.ocr_languages.length ? `Gói ${st.ocr_languages.filter(x => x !== "osd").join(" + ")} đã nạp · ${st.engines.tesseract.version || ""}` : "Chưa có gói OCR", "text", "readonly")}
        ${fInput("sys", "Hệ thống", `${st.system.os} · Python ${st.system.python} · TAKI CONVERTER ${st.version}`, "text", "readonly")}<label class="chk"><input type="checkbox" id="dg-redact" ${s.log_redact_paths ? "checked" : ""}> Ẩn đường dẫn riêng khỏi log</label></div>`;
    $("#dg-run").onclick = async () => { busy = true; draw(); const r = await guard(() => api("/diagnostics/run", {method: "POST"})); busy = false; if (r) items = r.items; draw(); };
    $("#dg-log").onclick = async () => { const d = await api("/diagnostics"); download("chan-doan-taki-converter.json", JSON.stringify({...d, checks: rows}, null, 2)); };
    $("#dg-redact").onchange = (e) => api("/settings", {method: "PUT", body: {log_redact_paths: e.target.checked}});
  };
  draw();
};

/* D52 · Thư mục theo dõi (và D52-loop), D53 · Nhật ký tự động, D54 · Dòng lệnh và chạy thử */
route("watch", async (sub, id) => {
  if (sub === "log") return watchLog(id);
  if (sub === "cli") return cliPage();
  const c = page({nav: "auto", crumb: ["Thư mục theo dõi"]});
  const [w, presets] = await Promise.all([api("/watch"), api("/presets")]);
  const F = {office_pdf: ["DOCX, PPTX và PDF", ["docx", "pptx", "pdf"]], all: ["Tất cả định dạng hỗ trợ", []], pdf: ["Chỉ PDF", ["pdf"]], scan: ["Ảnh scan và PDF", ["pdf", "png", "jpg", "tiff"]], office: ["Tài liệu Office", ["docx", "doc", "xlsx", "xls", "pptx", "ppt", "odt", "ods", "odp", "rtf"]]};
  const r = state.watchDraft = state.watchDraft || {name: "", folder: "", out: "", filter: "office_pdf", preset: (presets[0] || {}).id, wait: true, skipOut: true};
  const inside = (a, b) => a && b && (a === b || a.startsWith(b.replace(/[\\/]$/, "") + "/") || a.startsWith(b.replace(/[\\/]$/, "") + "\\"));
  const draw = () => {
    const same = r.folder && r.out && r.folder === r.out; const loop = !same && inside(r.out, r.folder);
    const blocked = same || (loop && !r.skipOut) || !r.folder;
    c.innerHTML = ph("Thư mục theo dõi", "Tự chạy preset khi có tài liệu mới.", `<a class="btn lg" href="#/watch/cli">${ic("list")}Dòng lệnh</a>`) + `<div class="grid g2" style="align-items:start;margin-bottom:18px">
      <div class="card"><h2>Cấu hình quy tắc</h2>${fInput("name", "Tên quy tắc", r.name, "text", 'placeholder="vd Tự động đóng gói tài liệu"')}${fPath("folder", "Thư mục vào", r.folder)}${fPath("out", "Thư mục ra", r.out)}
        ${fSelect("filter", "Bộ lọc", Object.entries(F).map(([k, v]) => [k, v[0]]), r.filter)}${fSelect("preset", "Preset", presets.map(p => [p.id, p.name]), r.preset)}${fCheck("wait", "Chờ tệp sao chép xong", r.wait)}</div>
      <div class="card"><h2>Kiểm tra trước khi bật</h2>${!r.folder ? alertBox("Chọn thư mục vào để kiểm tra.", "", "info") : same ? alertBox("Thư mục ra trùng thư mục vào — sẽ gây vòng xử lý. Chọn đường dẫn khác.", "err") : loop ? alertBox(`Thư mục ra nằm trong thư mục vào. ${r.skipOut ? "TAKI sẽ loại thư mục ra khỏi máy quét để tránh vòng lặp." : "Bật “Bỏ qua nội dung trong thư mục đầu ra” hoặc chọn đường dẫn khác."}`, r.skipOut ? "warn" : "err") : alertBox("Nguồn và đầu ra tách biệt. Không phát hiện vòng lặp.", "ok")}
        <label class="chk"><input type="checkbox" data-k="skipOut" ${r.skipOut ? "checked" : ""}> Bỏ qua nội dung trong thư mục đầu ra</label>${loop || same ? `<button class="btn block" id="wt-other" style="margin-bottom:12px">${ic("folder")}Chọn đường dẫn khác</button>` : ""}
        <button class="btn block" id="wt-try" style="margin-bottom:12px" ${r.folder ? "" : "disabled"}>${ic("play")}Chạy thử</button><button class="btn pri block" id="wt-on" ${blocked ? "disabled" : ""}>${ic("check")}Bật quy tắc</button></div></div>
      <h2 class="sec-t">Quy tắc đang có</h2>${w.rules.length ? `<div class="tbl"><table><thead><tr><th>Quy tắc</th><th>Thư mục vào</th><th>Preset</th><th>Trạng thái</th><th></th></tr></thead><tbody>${w.rules.map(x => `<tr><td class="b">${esc(x.name)}</td><td title="${esc(x.folder)}">${esc(shortPath(x.folder))}</td><td>${esc((presets.find(p => p.id === x.config.preset_id) || {}).name || "—")}</td>
        <td>${x.last_error ? pill("Có lỗi", "err") : x.enabled ? pill("Đang theo dõi", "ok") : pill("Đã tắt", "")}</td><td><div class="row"><a class="btn" href="#/watch/log/${x.id}">${ic("clock")}Nhật ký</a><button class="btn" data-tog="${x.id}">${x.enabled ? "Tắt" : "Bật"}</button><button class="btn ghost danger" data-del="${x.id}" aria-label="Xóa">${ic("x")}</button></div></td></tr>`).join("")}</tbody></table></div>`
        : `<div class="card empty" style="padding:30px"><p>Chưa có quy tắc. Cấu hình ở trên rồi bấm Bật quy tắc.</p></div>`}`;
    bindPaths(c, (k, v) => { r[k] = v; if (k === "folder" && !r.name) r.name = "Theo dõi " + base(v); draw(); });
    $$("[data-k]", c).forEach(x => x.onchange = () => { r[x.dataset.k] = x.type === "checkbox" ? x.checked : x.value; if (x.type === "checkbox" || x.tagName === "SELECT") draw(); });
    const ot = $("#wt-other"); if (ot) ot.onclick = async () => { const d = await pickOne({files: false, title: "Chọn thư mục ra"}); if (d) { r.out = d; draw(); } };
    const body = () => ({name: r.name || "Theo dõi " + base(r.folder), folder: r.folder, formats: F[r.filter][1], preset_id: r.preset, stable_sec: r.wait ? 5 : 1, recursive: true, enabled: true, output: r.out ? {dir: r.out, mode: "folder", conflict: "suffix"} : {}});
    $("#wt-try").onclick = async () => { const saved = await guard(() => api("/watch", {method: "POST", body: {...body(), enabled: false}})); if (!saved) return;
      const p = await guard(() => api(`/watch/${saved.id}/preview`)); await api("/watch/" + saved.id, {method: "DELETE"});
      if (p) modal("Tác vụ dự kiến", `<p class="muted">${p.already_processed} tệp đã xử lý trước đó sẽ bỏ qua.</p><div class="tbl dense"><table><thead><tr><th>Nguồn</th><th>Đích</th><th>Trạng thái</th></tr></thead><tbody>${p.pending.map(t => `<tr><td>${esc(base(t.input))}</td><td title="${esc(t.output)}">${esc(shortPath(t.output))}</td><td>${statusPill(t.status)}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">Không có tệp phù hợp.</td></tr>`}</tbody></table></div>`, [{label: "Đóng"}], {size: "xwide"}); };
    $("#wt-on").onclick = async () => { const saved = await guard(() => api("/watch", {method: "POST", body: body()})); if (saved) { toast("Đã bật quy tắc"); state.watchDraft = null; render(); } };
    $$("[data-tog]", c).forEach(b => b.onclick = async () => { const x = w.rules.find(y => y.id === b.dataset.tog); await api("/watch", {method: "POST", body: {...x.config, id: x.id, name: x.name, folder: x.folder, enabled: !x.enabled}}); render(); });
    $$("[data-del]", c).forEach(b => b.onclick = async () => { if (await confirmBox("Xóa quy tắc", "Xóa quy tắc theo dõi (không xóa tệp)?", "Xóa", true)) { await api("/watch/" + b.dataset.del, {method: "DELETE"}); render(); } });
  };
  draw();
});
async function watchLog(rid) {
  const c = page({nav: "auto", crumb: ["Nhật ký tự động"]});
  const d = await guard(() => api(`/watch/${rid}/log`)); if (!d) return;
  let f = "all";
  const rows = [...d.pending.map(p => ({time: null, path: p.path, job: "Chờ file ổn định", status: "copying", out: null})),
    ...d.rows.map(x => ({time: x.time, path: x.path, job: x.route ? x.route.replace(/^.*→\s*/, "Chuyển ") : "Chuyển đổi", status: x.status, out: x.output, task: x.task_id, jid: x.job_id, err: x.error}))];
  const ST = {copying: ["Đang sao chép", "info"], done: ["Đã xử lý", "ok"], warning: ["Đã xử lý · cảnh báo", "ok"], error: ["Lỗi", "err"], queued: ["Chờ", ""], running: ["Đang chuyển", "info"], skipped: ["Đã bỏ qua", ""], needs_password: ["Cần mật khẩu", "warn"]};
  const draw = () => { const shown = rows.filter(r => f === "all" || (f === "watch" && r.status !== "error") || (f === "err" && r.status === "error"));
    c.innerHTML = ph("Nhật ký tự động", `Quy tắc ${esc(d.rule.name)}`, `<a class="btn lg" href="#/history">${ic("clock")}Mở lịch sử</a>`) +
      `<div class="pills">${[["all", "Tất cả", "info"], ["watch", "Đang theo dõi", "ok"], ["err", "Có lỗi", "err"]].map(([k, l, cl]) => `<button class="pill ${cl} tab" style="${f === k ? "outline:2px solid currentColor" : ""}" data-f="${k}">${l}</button>`).join("")}</div>
      ${shown.length ? `<div class="tbl"><table><thead><tr><th>Thời điểm</th><th style="width:34%">Tệp</th><th>Công việc</th><th>Trạng thái</th><th>Đích</th></tr></thead><tbody>${shown.map(r => { const [t, k] = ST[r.status] || [r.status, ""];
        return `<tr><td class="b">${r.time ? fmtClock(r.time) : "—"}</td><td title="${esc(r.path)}">${esc(base(r.path))}</td><td>${esc(r.job)}</td><td>${pill(r.status === "error" && /ghi|write/i.test(r.err || "") ? "Lỗi quyền ghi" : t, k)}</td>
          <td>${r.status === "error" ? `<button class="btn" data-retry="${r.jid}|${r.task}">${ic("rotate")}Thử lại</button>` : r.out ? esc(shortPath(r.out.replace(/[\\/][^\\/]+$/, ""))) : "—"}</td></tr>`; }).join("")}</tbody></table></div>`
        : `<div class="card empty"><p>Chưa có tệp nào được xử lý bởi quy tắc này.</p></div>`}`;
    $$("[data-f]", c).forEach(b => b.onclick = () => { f = b.dataset.f; draw(); });
    $$("[data-retry]", c).forEach(b => b.onclick = async () => { const [jid, tid] = b.dataset.retry.split("|"); await api(`/jobs/${jid}/retry`, {method: "POST", body: {task_ids: [tid]}}); toast("Đang thử lại"); setTimeout(render, 1500); });
  };
  draw();
  pollTimer = setTimeout(() => { if (location.hash.startsWith("#/watch/log/") && !$(".mbg")) render(); }, 6000);
}
async function cliPage() {
  const c = page({nav: "auto", crumb: ["Dòng lệnh và chạy thử"]});
  const presets = await api("/presets"); let os = state.status.system.platform === "windows" ? "win" : "unix"; let preset = (presets[0] || {}).id; let input = state.cliInput || ""; let result = null;
  const cmd = () => { const p = input || (os === "win" ? ".\\Tai lieu" : "./Tai lieu"); return os === "win"
    ? `taki-converter.exe convert "${p}" --preset ${preset} ^\n  --dry-run --json` : `taki-converter convert "${p}" --preset ${preset} \\\n  --dry-run --json`; };
  const draw = () => {
    c.innerHTML = ph("Dòng lệnh và chạy thử", "Cùng preset, khả năng và báo cáo với giao diện.") + `<div class="grid g2" style="align-items:start">
      <div class="card"><h2>Lệnh theo hệ</h2><div class="tabs" style="margin-bottom:18px"><button class="${os === "unix" ? "on" : ""}" data-os="unix">macOS / Linux</button><button class="${os === "win" ? "on" : ""}" data-os="win">Windows</button></div>
        ${fSelect("preset", "Preset", presets.map(p => [p.id, p.name]), preset)}${fPath("input", "Thư mục đầu vào để chạy thử", input)}<pre class="code" id="cli-cmd">${esc(cmd())}</pre>
        <button class="btn block" id="cli-copy" style="margin-bottom:12px">${ic("copy")}Sao chép lệnh</button><button class="btn pri block" id="cli-run">${ic("play")}Chạy thử</button>
        <p class="small muted" style="margin:12px 0 0">Mật khẩu PDF chỉ nhận qua <span class="mono">--password-env</span>, <span class="mono">--password-stdin</span> hoặc <span class="mono">--ask-password</span> để không lưu vào lịch sử lệnh.</p></div>
      <div class="card"><h2>Kết quả chạy thử</h2><pre class="code">${esc(result ? JSON.stringify(result, null, 2) : "{\n  \"status\": \"chưa chạy\"\n}")}</pre><h2>Mã thoát</h2>
        <p class="muted" style="margin:0 0 8px;font-size:14.5px">0 · Thành công (kể cả có cảnh báo)</p><p class="muted" style="margin:0 0 8px;font-size:14.5px">1 · Lỗi một phần (có tác vụ lỗi hoặc bỏ qua)</p><p class="muted" style="margin:0;font-size:14.5px">2 · Lỗi cấu hình hoặc tham số</p></div></div>`;
    bindPaths(c, (k, v) => { input = state.cliInput = v; draw(); });
    $$("[data-os]", c).forEach(b => b.onclick = () => { os = b.dataset.os; draw(); });
    $("[data-k=preset]", c).onchange = (e) => { preset = e.target.value; draw(); };
    $("#cli-copy").onclick = async () => { try { await navigator.clipboard.writeText(cmd().replace(/ [\\^]\n\s+/g, " ")); toast("Đã sao chép lệnh"); } catch { toast("Không sao chép được — hãy chọn và sao chép thủ công", true); } };
    $("#cli-run").onclick = async () => { if (!input) { const d = await pickOne({files: false, title: "Chọn thư mục đầu vào"}); if (!d) return; input = state.cliInput = d; }
      const p = presets.find(x => x.id === preset); const sc = await guard(() => api("/scan", {method: "POST", body: {paths: [input]}})); if (!sc) return;
      const pl = await guard(() => api("/plan", {method: "POST", body: {files: sc.files, config: {...p.data, output: {...state.output, ...(p.data.output || {}), dir: state.output.dir}}}})); if (!pl) return;
      result = {status: pl.summary.runnable ? "ready" : "blocked", inputs: sc.files.length, plannedOutputs: pl.summary.runnable, skipped: pl.summary.skipped, blockingErrors: pl.issues.length, exitCode: pl.summary.runnable ? 0 : 1}; draw(); };
  };
  draw();
}

/* Thư viện thiết kế màn hình (72 ảnh) */
let DESIGNS = null;
const loadDesigns = async () => DESIGNS || (DESIGNS = await (await fetch("/static/designs/manifest.json")).json());
const ROUTE_VI = {"#/": "Trang chủ", "#/workspace": "Workspace", "#/pdf": "Công cụ PDF", "#/ocr": "OCR & trích dữ liệu", "#/tables": "Trích bảng", "#/jobs": "Kết quả lô", "#/presets": "Preset", "#/archive": "PDF/A · EPUB · Metadata", "#/watch": "Tự động hóa", "#/capabilities": "Engine", "#/settings": "Cài đặt"};
const DESIGN_ROUTE = {D01: "#/welcome", D02: "#/check", D03: "#/", D04: "#/batch", D05: "#/scan", D06: "#/inputs", D07: "#/inputs", D08: "#/targets", D09: "#/workspace", D10: "#/workspace", D11: "#/workspace", D12: "#/route/docx-md", D13: "#/route/text",
  D14: "#/workspace", D15: "#/workspace", D16: "#/route/csv", D17: "#/route/json", D18: "#/workspace", D19: "#/workspace", D20: "#/ocr", D21: "#/workspace", D22: "#/pdf/organize", D23: "#/pdf/split", D24: "#/pdf/bookmarks", D25: "#/pdf/compress",
  D26: "#/workspace", D27: "#/workspace", D28: "#/pdf/protect", D29: "#/workspace", D30: "#/ocr", D31: "#/ocr", D32: "#/ocr", D33: "#/tables", D34: "#/tables/grid", D35: "#/pdf/extract", D36: "#/history", D37: "#/history", D38: "#/history", D39: "#/history",
  D40: "#/history", D41: "#/output", D42: "#/output", D43: "#/presets", D44: "#/presets", D45: "#/presets", D46: "#/pdf/pdfa", D47: "#/route/epub", D48: "#/pdf/metadata", D49: "#/settings", D50: "#/settings/privacy", D51: "#/settings/engines",
  D52: "#/watch", D53: "#/watch", D54: "#/watch/cli", D55: "#/settings/taki", D56: "#/settings/diagnostics"};
route("designs", async (id) => {
  if (!(await loadBase()).design_gallery) { location.hash = "#/settings"; return; }   // bản phát hành không có màn thiết kế nội bộ (BUG-1475)
  const c = page({nav: "settings", crumb: ["Thiết kế màn hình"]});
  const m = await loadDesigns(); const f = state.designF = state.designF || {q: "", feat: "", kind: ""};
  const feats = [...new Set(m.screens.flatMap(s => s.features))].sort();
  c.innerHTML = ph("Thiết kế màn hình", `Bộ ${m.screens.length} ảnh: ${m.screens.filter(s => !s.is_state).length} màn hình chính D01–D56 và ${m.screens.filter(s => s.is_state).length} trạng thái. Bấm ảnh để xem lớn và mở màn hình thật.`, `<button class="btn lg" id="dz-ov">${ic("image")}Ảnh tổng quan</button>`) +
    `<div class="row" style="margin-bottom:16px"><input class="in" id="dz-q" placeholder="Tìm theo mã hoặc tên (vd D31, OCR)" value="${esc(f.q)}" style="flex:1;min-width:220px" aria-label="Tìm thiết kế">
      <select class="in" id="dz-f" style="width:auto">${[["", "Mọi tính năng"], ...feats.map(x => [x, x])].map(([v, l]) => opt(v, l, f.feat)).join("")}</select><select class="in" id="dz-k" style="width:auto">${[["", "Chính + trạng thái"], ["main", "Màn hình chính"], ["state", "Trạng thái"]].map(([v, l]) => opt(v, l, f.kind)).join("")}</select><span class="small muted" id="dz-n"></span></div><div class="thumbs" id="dz-g" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr))"></div>`;
  const draw = () => { f.q = $("#dz-q").value; f.feat = $("#dz-f").value; f.kind = $("#dz-k").value; const q = f.q.toLowerCase();
    const list = m.screens.filter(s => (!q || (s.id + " " + s.name + " " + s.state).toLowerCase().includes(q)) && (!f.feat || s.features.includes(f.feat)) && (!f.kind || (f.kind === "state") === s.is_state));
    $("#dz-n").textContent = `${list.length} ảnh`;
    $("#dz-g").innerHTML = list.map(s => `<figure class="th" data-d="${esc(s.id)}" tabindex="0" role="button" style="margin:0;text-align:left"><img loading="lazy" src="/static/${s.image}" alt="Thiết kế ${esc(s.id)}"><div class="cap"><b style="color:var(--text)">${esc(s.id)}</b> · ${esc(s.name)} ${s.is_state ? pill("trạng thái", "info") : ""}</div></figure>`).join("");
    $$("#dz-g .th").forEach(t => { t.onclick = () => showDesign(t.dataset.d, list.map(x => x.id)); t.onkeydown = (e) => e.key === "Enter" && t.click(); }); };
  $("#dz-q").oninput = draw; $("#dz-f").onchange = draw; $("#dz-k").onchange = draw;
  $("#dz-ov").onclick = () => modal("Tổng quan bộ màn hình", `<img src="/static/${m.overview}" alt="" style="width:100%">`, [{label: "Đóng"}], {size: "xwide"});
  draw(); if (id) showDesign(id, m.screens.map(x => x.id));
});
async function showDesign(id, order) {
  const m = await loadDesigns(); let i = Math.max(0, order.indexOf(id));
  const body = () => { const s = m.screens.find(x => x.id === order[i]); const r = DESIGN_ROUTE[s.base];
    return `<div class="row" style="margin-bottom:10px"><b>${esc(s.id)} · ${esc(s.name)}</b>${s.features.map(x => pill(x, "plain")).join("")}<span class="sp"></span><button class="btn xs" data-n="-1">${ic("chevl")}</button><span class="small muted">${i + 1}/${order.length}</span><button class="btn xs" data-n="1">${ic("chevr")}</button></div>
      ${s.is_state ? alertBox(esc(s.state), "", "info") : ""}<img src="/static/${s.image}" alt="Thiết kế ${esc(s.id)}" style="width:100%;max-height:66vh;object-fit:contain;border:1px solid var(--line);border-radius:8px">
      <div class="row" style="margin-top:12px"><a class="btn soft" href="${r}" data-go>${ic("ext")}Mở màn hình thật</a>${s.related.length ? `<span class="small muted">Liên quan: ${s.related.map(x => `<a href="#" data-j="${esc(x)}">${esc(x)}</a>`).join(" ")}</span>` : ""}</div>`; };
  modal("Thiết kế màn hình", `<div id="dz">${body()}</div>`, [{label: "Đóng"}], {size: "xwide", onOpen: (bg, close) => {
    const wire = () => { $$("[data-n]", bg).forEach(b => b.onclick = () => { i = (i + +b.dataset.n + order.length) % order.length; $("#dz", bg).innerHTML = body(); wire(); });
      $$("[data-j]", bg).forEach(a => a.onclick = (e) => { e.preventDefault(); let j = order.indexOf(a.dataset.j); if (j < 0) { order = m.screens.map(x => x.id); j = order.indexOf(a.dataset.j); } i = j; $("#dz", bg).innerHTML = body(); wire(); });
      $("[data-go]", bg).onclick = () => close(null); };
    bg.addEventListener("keydown", (e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { i = (i + (e.key === "ArrowRight" ? 1 : -1) + order.length) % order.length; $("#dz", bg).innerHTML = body(); wire(); } });
    wire(); }});
}

/* ------------------------------------------------------------------ khởi động */
const _applyTheme = applyTheme;
applyTheme = function (t) { _applyTheme(t); const fs = state.status && state.status.settings.font_size; document.body.style.zoom = fs && fs !== 14 ? String(fs / 14) : ""; };
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme());
loadBase().then(() => applyTheme()).catch(() => {});
render();
