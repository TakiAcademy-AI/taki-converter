/* Trang chủ, onboarding, năng lực, cài đặt (F01, F10 gói OCR, F17, F18 kết nối TAKI). */
"use strict";

route("home", async (main) => {
  const st = state.status;
  const jobs = await api("/jobs?limit=6");
  const sum = st.capability_summary;
  const quick = [
    ["⇄", "Chuyển đổi lô", "Word, Excel, Slide, ảnh, PDF… sang định dạng khác", "#/workspace"],
    ["▤", "Công cụ PDF", "Gộp, tách, xoay, nén, đóng dấu, che, mật khẩu", "#/pdf"],
    ["◎", "OCR tiếng Việt", "Scan → PDF tìm kiếm được, TXT, DOCX; rà soát hai pane", "#/ocr"],
    ["▦", "Trích bảng", "Bảng trong PDF/scan → XLSX, CSV", "#/tables"],
    ["★", "Preset", "Đóng gói khóa học, tài liệu cho AI Agent, số hóa hồ sơ…", "#/presets"],
    ["◉", "Thư mục theo dõi", "Tự chuyển tệp mới khi đã ổn định", "#/watch"],
  ];
  main.innerHTML = `
  <div class="row"><div><h1>Xin chào 👋</h1><p class="sub">Thêm tệp → kiểm trước → chọn đầu ra → xem thử → chạy lô → kiểm kết quả → mở thư mục.</p></div><span class="spacer"></span>
    <span class="badge ok" title="Không gửi tệp ra ngoài">● Xử lý offline trên máy</span>
    <span class="badge ${sum.needs_component ? "warn" : "ok"}">${sum.ready} tuyến sẵn sàng${sum.needs_component ? ` · ${sum.needs_component} cần thành phần` : ""}${sum.unverified ? ` · ${sum.unverified} chưa xác minh` : ""}</span></div>
  <div class="drop" id="home-drop" tabindex="0" aria-label="Vùng kéo thả tệp">
    <div class="big">Kéo thả tệp hoặc thư mục vào đây</div>
    <div class="muted">DOCX · DOC · ODT · RTF · TXT · MD · HTML · XLSX · XLS · ODS · CSV · TSV · JSON · PPTX · PPT · ODP · PDF · PNG · JPG · TIFF · EPUB</div>
    <div class="row" style="justify-content:center;margin-top:14px">
      <button class="primary" id="pick-local">📂 Chọn tệp/thư mục trên máy <kbd>Ctrl+O</kbd></button>
      <label class="btn">⬆ Tải tệp vào ứng dụng<input type="file" multiple hidden id="up-files"></label>
      <label class="btn">⬆ Tải thư mục<input type="file" webkitdirectory hidden id="up-dir"></label>
    </div>
    <p class="small muted" style="margin-top:10px">Chọn trên máy giữ đường dẫn thật → có thể lưu cạnh tệp nguồn và dựng lại cây thư mục.</p>
  </div>
  <h2 style="margin-top:22px">Bắt đầu nhanh</h2>
  <div class="grid g3">${quick.map(q => `<a class="tile" href="${q[3]}"><span class="ic">${q[0]}</span><b>${q[1]}</b><small>${q[2]}</small></a>`).join("")}</div>
  <div class="grid g2" style="margin-top:18px">
    <div class="card"><div class="row"><h2>Lô gần đây</h2><span class="spacer"></span><a href="#/jobs">Xem tất cả →</a></div>
      ${jobs.length ? `<table><tbody>${jobs.map(j => `<tr><td><a href="#/jobs/${j.id}">${esc(j.name)}</a><div class="small muted">${fmtTime(j.created_at)}</div></td><td>${badge(j.status)}</td><td class="small muted">${j.total} tác vụ</td></tr>`).join("")}</tbody></table>` : `<div class="empty">Chưa có lô nào. Thêm tệp để bắt đầu.</div>`}</div>
    <div class="card"><div class="row"><h2>Thành phần trên máy</h2><span class="spacer"></span><a href="#/capabilities">Năng lực →</a></div>
      <table><tbody>${st.checks.map(c => `<tr><td>${esc(c.label)}</td><td>${c.ok ? '<span class="badge ok">Có</span>' : `<span class="badge ${c.optional ? "info" : "warn"}">${c.optional ? "Chưa có (tùy chọn)" : "Thiếu"}</span>`}</td><td class="small muted">${esc(c.detail || "")}</td></tr>`).join("")}</tbody></table></div>
  </div>`;
  bindDrop($("#home-drop"));
  $("#pick-local").onclick = async () => { const p = await pickPaths(); if (p) { await addPaths(p); location.hash = "#/workspace"; } };
  $("#up-files").onchange = async (e) => { await uploadFiles(e.target.files); location.hash = "#/workspace"; };
  $("#up-dir").onchange = async (e) => { await uploadFiles(e.target.files); location.hash = "#/workspace"; };
  if (!st.settings.onboarding_done) onboarding();
});

async function onboarding() {
  const st = await loadBase(true);
  const rows = st.checks.map(c => `<tr><td>${c.ok ? "✅" : c.optional ? "➖" : "⚠️"}</td><td>${esc(c.label)}<div class="small muted">${esc(c.detail || "")}</div></td></tr>`).join("");
  const missing = st.checks.filter(c => !c.ok && !c.optional);
  const v = await modal("Chào mừng đến TAKI CONVERTER", `
    <p>Ứng dụng chuyển tài liệu hàng loạt <b>xử lý hoàn toàn trên máy</b>. Kiểm tra nhanh các thành phần:</p>
    <table><tbody>${rows}</tbody></table>
    ${missing.length ? `<p class="small">Thiếu thành phần chỉ làm ẩn các tuyến liên quan. Hướng dẫn cài đặt nằm trong màn hình <b>Năng lực</b>. Bạn vẫn có thể dùng app với các tuyến hiện có.</p>` : `<p class="badge ok">Đủ thành phần cho các tuyến cốt lõi.</p>`}
    <div class="grid g2"><label class="f"><span>Ngôn ngữ</span><select id="ob-lang"><option value="vi">Tiếng Việt</option><option value="en">English (giao diện chưa dịch)</option></select></label>
    <label class="f"><span>Giao diện</span><select id="ob-theme"><option value="system">Theo hệ thống</option><option value="light">Sáng</option><option value="dark">Tối</option></select></label></div>
    <p class="small muted">Thư mục dữ liệu: <span class="mono">${esc(st.system.data_dir)}</span></p>`,
    [{label: "Kiểm tra lại", value: async () => { await api("/engines/refresh", {method: "POST"}); onboarding(); return true; }},
     {label: missing.length ? "Vào app ở chế độ hiện có" : "Bắt đầu", cls: "primary", value: (bg) => ({lang: $("#ob-lang", bg).value, theme: $("#ob-theme", bg).value})}]);
  if (v && v.lang) { await api("/settings", {method: "PUT", body: {onboarding_done: true, language: v.lang, theme: v.theme}}); applyTheme(v.theme); state.status.settings.onboarding_done = true; }
}

route("capabilities", async (main) => {
  const st = state.status;
  const caps = await api("/capabilities");
  const groups = {};
  caps.forEach(c => (groups[c.group] = groups[c.group] || []).push(c));
  main.innerHTML = `<div class="row"><div><h1>Năng lực trên máy này</h1><p class="sub">Hệ: <b>${esc(st.system.platform)}</b> · ${esc(st.system.os)}. Chỉ tuyến khả dụng được hiển thị trong workspace; tuyến thiếu thành phần có hướng dẫn bổ sung.</p></div><span class="spacer"></span><button id="re">↻ Kiểm tra lại engine</button></div>
  <div class="card" style="margin-bottom:14px"><h2>Engine</h2><table><thead><tr><th>Engine</th><th>Trạng thái</th><th>Phiên bản</th><th>Dùng cho</th></tr></thead><tbody>
  ${Object.values(st.engines).map(e => `<tr><td>${esc(e.label)}</td><td>${e.available ? '<span class="badge ok">Có</span>' : '<span class="badge warn">Chưa cài</span>'}</td><td class="small mono">${esc(e.version || "")}</td><td class="small">${esc(e.purpose)}</td></tr>`).join("")}</tbody></table>
  <details style="margin-top:10px"><summary>Hướng dẫn cài thành phần còn thiếu</summary><div class="small">
  <p><b>Windows:</b> cài LibreOffice (libreoffice.org), Tesseract (UB Mannheim build, chọn gói Vietnamese), Pandoc, Ghostscript. Có thể đặt đường dẫn bằng biến môi trường TAKI_SOFFICE, TAKI_TESSERACT, TAKI_GS.</p>
  <p><b>macOS:</b> <span class="mono">brew install --cask libreoffice</span>; <span class="mono">brew install tesseract tesseract-lang pandoc ghostscript</span>.</p>
  <p><b>Linux (Debian/Ubuntu):</b> <span class="mono">sudo apt install libreoffice tesseract-ocr tesseract-ocr-vie pandoc ghostscript qpdf</span>.</p>
  <p>Gói OCR có thể cài <b>offline</b> từ tệp .traineddata trong Cài đặt → Gói OCR. veraPDF (tùy chọn) để xác thực PDF/A độc lập.</p></div></details></div>
  ${Object.entries(groups).map(([g, list]) => `<div class="card" style="margin-bottom:12px"><h2>${esc(GROUP_VI[g] || g)}</h2><table><thead><tr><th>Tuyến</th><th>Nguồn → đích</th><th>Trạng thái</th><th>Engine</th><th>Mức trung thực</th><th>Ghi chú</th></tr></thead><tbody>
  ${list.map(c => `<tr><td><b>${esc(c.label)}</b><div class="small mono muted">${esc(c.id)}</div></td><td class="small">${c.sources.map(s => s.toUpperCase()).join(", ")} → ${c.target.toUpperCase()}</td><td>${badge(c.status)}${c.hint ? `<div class="small muted">${esc(c.hint)}</div>` : ""}</td>
  <td class="small">${Object.entries(c.engine_versions || {}).map(([k, v]) => `${esc(k)}${v ? ` <span class="muted">${esc(String(v).slice(0, 24))}</span>` : ' <span class="badge warn">thiếu</span>'}`).join("<br>")}</td><td>${esc(c.fidelity || "")}</td><td class="small">${(c.notes || []).map(esc).join("<br>")}${c.notes_text ? esc(c.notes_text) : ""}</td></tr>`).join("")}</tbody></table></div>`).join("")}
  <div class="card"><h2>Ma trận nền tảng</h2><p class="small">Trạng thái kiểm thử tự động theo hệ điều hành (cập nhật khi chạy bộ test trên hệ tương ứng):</p>
  <table><thead><tr><th>Hệ</th><th>Trạng thái</th></tr></thead><tbody>
  <tr><td>Linux</td><td><span class="badge ok">Đã kiểm (bộ test tự động)</span></td></tr>
  <tr><td>Windows</td><td><span class="badge info">Chưa xác minh — đang chờ chạy test</span></td></tr>
  <tr><td>macOS</td><td><span class="badge info">Chưa xác minh — đang chờ chạy test</span></td></tr></tbody></table></div>`;
  $("#re").onclick = async () => { await api("/engines/refresh", {method: "POST"}); await loadBase(true); render(); toast("Đã kiểm tra lại engine"); };
});

route("settings", async (main) => {
  const s = await api("/settings");
  const packs = await api("/ocr/packs");
  const taki = await api("/taki/status");
  const f = (k, label, type = "text", extra = "") => `<label class="f"><span>${label}</span><input data-s="${k}" type="${type}" value="${esc(s[k] ?? "")}" ${extra}></label>`;
  main.innerHTML = `<h1>Cài đặt</h1><p class="sub">Mọi cài đặt lưu cục bộ. Nâng cấp ứng dụng giữ nguyên preset, lịch sử và cài đặt.</p>
  <div class="grid g2">
  <div class="card"><h2>Chung</h2>
    <label class="f"><span>Ngôn ngữ</span><select data-s="language"><option value="vi" ${s.language === "vi" ? "selected" : ""}>Tiếng Việt</option><option value="en" ${s.language === "en" ? "selected" : ""}>English (giao diện chưa dịch)</option></select></label>
    <label class="f"><span>Giao diện</span><select data-s="theme">${["system", "light", "dark"].map(t => `<option value="${t}" ${s.theme === t ? "selected" : ""}>${{system: "Theo hệ thống", light: "Sáng", dark: "Tối"}[t]}</option>`).join("")}</select></label>
    <label class="f"><span>Lưu đầu ra mặc định</span><select data-s="default_output_mode">${["beside", "folder", "mirror"].map(t => `<option value="${t}" ${s.default_output_mode === t ? "selected" : ""}>${{beside: "Cạnh tệp nguồn", folder: "Vào một thư mục", mirror: "Dựng lại cây thư mục"}[t]}</option>`).join("")}</select></label>
    ${f("default_output_dir", "Thư mục đầu ra mặc định")}
    ${f("name_template", "Mẫu tên mặc định")}
    <label class="f"><span>Khi trùng tên</span><select data-s="conflict_policy">${["suffix", "skip", "overwrite"].map(t => `<option value="${t}" ${s.conflict_policy === t ? "selected" : ""}>${{suffix: "Thêm hậu tố (1), (2)…", skip: "Bỏ qua", overwrite: "Ghi đè (cần xác nhận)"}[t]}</option>`).join("")}</select></label>
    <label class="check"><input type="checkbox" data-s="include_hidden_files" ${s.include_hidden_files ? "checked" : ""}> Bao gồm tệp ẩn khi thêm thư mục</label>
  </div>
  <div class="card"><h2>Hiệu năng & giới hạn</h2>
    ${f("workers", "Số worker song song", "number", 'min="1" max="16"')}
    ${f("task_timeout_sec", "Thời gian tối đa mỗi bước (giây)", "number")}
    ${f("memory_limit_mb", "Giới hạn bộ nhớ mỗi worker (MB, 0 = không giới hạn)", "number")}
    ${f("max_file_mb", "Kích thước tệp tối đa (MB)", "number")}
    ${f("max_pages", "Số trang tối đa", "number")}
    ${f("max_container_depth", "Độ sâu container tối đa", "number")}
    ${f("temp_quota_mb", "Dung lượng tạm tối đa (MB)", "number")}
    ${f("history_days", "Giữ lịch sử (ngày)", "number")}
  </div>
  <div class="card"><h2>Riêng tư & chẩn đoán</h2>
    <label class="check"><input type="checkbox" data-s="log_redact_paths" ${s.log_redact_paths ? "checked" : ""}> Lọc đường dẫn cá nhân khỏi nhật ký chẩn đoán</label>
    <label class="check"><input type="checkbox" data-s="keep_temp_on_error" ${s.keep_temp_on_error ? "checked" : ""}> Giữ tệp tạm khi lỗi (chế độ chẩn đoán)</label>
    <label class="check"><input type="checkbox" data-s="allow_online_downloads" ${s.allow_online_downloads ? "checked" : ""}> Cho phép tải gói engine/OCR qua mạng (mặc định tắt)</label>
    ${f("fallback_font", "Font thay thế (chữ Việt)")}
    <div class="row"><button id="clear-cache">Dọn cache & tệp tạm</button><button id="diag">Xem thông tin chẩn đoán</button></div>
    <p class="small muted">Dữ liệu: <span class="mono">${esc(state.status.system.data_dir)}</span></p>
  </div>
  <div class="card"><h2>Gói ngôn ngữ OCR</h2>
    <table><thead><tr><th>Mã</th><th>Nguồn</th><th>Kích thước</th><th></th></tr></thead><tbody>${packs.packs.map(p => `<tr><td><b>${esc(p.code)}</b></td><td>${p.source === "app" ? "Ứng dụng" : "Hệ thống"}<div class="small mono muted">${esc(p.path)}</div></td><td>${fmtSize(p.size)}</td><td><button class="small" data-test="${esc(p.code)}">Kiểm mẫu</button></td></tr>`).join("")}</tbody></table>
    ${["vie", "eng"].filter(c => !packs.packs.some(p => p.code === c)).map(c => `<p class="badge warn">Thiếu gói ${c}</p>`).join(" ")}
    <div class="row" style="margin-top:8px"><button id="install-pack">Cài từ tệp .traineddata (offline)</button></div>
    <p class="small muted">Gói được chép vào <span class="mono">${esc(packs.app_dir)}</span> và ưu tiên dùng.</p>
  </div>
  <div class="card"><h2>Kết nối bộ TAKI</h2>
    ${Object.entries(taki).map(([k, v]) => `<p>${esc(v.label)}: ${v.installed ? `<span class="badge ok">Đã cài</span> <span class="small mono">${esc(v.path)}</span>` : '<span class="badge">Chưa cài — sẽ mở thư mục / tạo gói thủ công</span>'}</p>`).join("")}
    <label class="f"><span>Đường dẫn TAKI Office Việt</span><input data-taki="office_viet" value="${esc(s.taki_apps.office_viet || "")}"></label>
    <label class="f"><span>Đường dẫn TAKI Image Batch</span><input data-taki="image_batch" value="${esc(s.taki_apps.image_batch || "")}"></label>
    <label class="f"><span>Hộp thư TAKI Knowledge OS (thư mục nhận Markdown)</span><input data-taki="knowledge_os_inbox" value="${esc(s.taki_apps.knowledge_os_inbox || "")}"></label>
  </div>
  <div class="card"><h2>Phím tắt</h2><table class="small"><tbody>
    <tr><td><kbd>Ctrl/⌘ + O</kbd></td><td>Thêm tệp/thư mục</td></tr><tr><td><kbd>Ctrl/⌘ + Enter</kbd></td><td>Chạy lô (trong workspace)</td></tr>
    <tr><td><kbd>Alt + 1…9</kbd></td><td>Chuyển màn hình</td></tr><tr><td><kbd>Delete</kbd></td><td>Bỏ tệp đang chọn khỏi lô</td></tr>
    <tr><td><kbd>Alt + ↑/↓</kbd></td><td>Đổi thứ tự tệp đang chọn</td></tr><tr><td><kbd>Esc</kbd></td><td>Đóng hộp thoại</td></tr></tbody></table></div>
  </div>
  <div class="sticky-run" style="margin-top:14px;padding:10px 0"><button class="primary" id="save">Lưu cài đặt</button><span class="muted small">Một số thay đổi (worker) áp dụng ngay; giới hạn áp dụng cho tác vụ mới.</span></div>`;
  $("#save").onclick = async () => {
    const patch = {};
    $$("[data-s]").forEach(el => { const k = el.dataset.s; patch[k] = el.type === "checkbox" ? el.checked : el.type === "number" ? Number(el.value) : el.value; });
    patch.taki_apps = {...s.taki_apps};
    $$("[data-taki]").forEach(el => patch.taki_apps[el.dataset.taki] = el.value);
    await guard(async () => { await api("/settings", {method: "PUT", body: patch}); applyTheme(patch.theme); await loadBase(true); toast("Đã lưu cài đặt"); });
  };
  $("#clear-cache").onclick = async () => { const r = await guard(() => api("/cache/clear", {method: "POST"})); if (r) toast(`Đã dọn ${fmtSize(r.freed)}`); };
  $("#diag").onclick = async () => { const d = await api("/diagnostics"); modal("Thông tin chẩn đoán", `<pre class="mono" style="white-space:pre-wrap">${esc(JSON.stringify(d, null, 2))}</pre>`); };
  $("#install-pack").onclick = async () => { const p = await pickOne({dirs: false, title: "Chọn tệp .traineddata"}); if (!p) return;
    const r = await guard(() => api("/ocr/packs/install", {method: "POST", body: {path: p}})); if (r) { toast(`Đã cài gói ${r.code} — kiểm mẫu: ${r.test.ok ? "đạt" : "chưa đạt"}`); render(); } };
  $$("[data-test]").forEach(b => b.onclick = async () => { const r = await guard(() => api("/ocr/packs/test", {method: "POST", body: {code: b.dataset.test}}));
    if (r) modal("Kiểm mẫu gói OCR", `<p>Kết quả: ${r.ok ? '<span class="badge ok">Đạt</span>' : '<span class="badge warn">Chưa đạt</span>'}</p><dl class="kv"><dt>Mẫu</dt><dd>${esc(r.expected || "")}</dd><dt>Nhận dạng</dt><dd>${esc(r.got || r.error || "")}</dd></dl>`); });
});

function applyTheme(t) {
  const theme = t || (state.status && state.status.settings.theme) || "system";
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
