/* Hàng đợi, lịch sử, báo cáo, so sánh trước/sau (F12, F13, F18 gửi sang TAKI). */
"use strict";

route("jobs", async (main, id) => {
  if (id) return jobDetail(main, id);
  const presets = await api("/presets");
  const f = state.jobFilter || {};
  const q = {limit: 300, since: f.since ? new Date(f.since).getTime() / 1000 : "", until: f.until ? new Date(f.until).getTime() / 1000 + 86400 : "", status: f.status, preset: f.preset, route: f.route};
  const jobs = await api("/jobs?" + qs(q));
  const queue = await api("/queue", {method: "POST", body: {}});
  main.innerHTML = `<div class="row"><div><h1>Hàng đợi & lịch sử</h1><p class="sub">Job cha gồm các task con theo đầu vào/đầu ra. Mở lại ứng dụng sẽ tiếp tục phần chưa xong mà không tạo bản trùng.</p></div><span class="spacer"></span>
    <label class="small">Worker <input type="number" id="wk" min="1" max="16" value="${queue.workers}" style="width:64px"></label>
    <button id="qpause">${queue.paused ? "▶ Tiếp tục nhận tác vụ" : "⏸ Tạm dừng nhận tác vụ"}</button></div>
  <div class="card" style="margin-bottom:12px"><div class="row">
    <label class="small">Từ ngày <input type="date" id="f-since" value="${esc(f.since || "")}" style="width:auto"></label>
    <label class="small">Đến <input type="date" id="f-until" value="${esc(f.until || "")}" style="width:auto"></label>
    <label class="small">Kết quả <select id="f-status" style="width:auto"><option value="">Tất cả</option>${["done", "warning", "partial", "error", "cancelled", "running", "queued", "needs_password"].map(s => `<option value="${s}" ${f.status === s ? "selected" : ""}>${STATUS[s][0]}</option>`).join("")}</select></label>
    <label class="small">Preset <select id="f-preset" style="width:auto"><option value="">Tất cả</option>${presets.map(p => `<option value="${p.id}" ${f.preset === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
    <label class="small">Tuyến <select id="f-route" style="width:auto"><option value="">Tất cả</option>${state.caps.map(c => `<option value="${c.id}" ${f.route === c.id ? "selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label>
    <span class="spacer"></span><label class="check small"><input type="checkbox" id="hide"> Ẩn đường dẫn</label><button id="exp">⬇ Xuất CSV lịch sử</button></div></div>
  <div class="card">${jobs.length ? `<table><thead><tr><th>Lô</th><th>Thời gian</th><th>Nguồn</th><th>Trạng thái</th><th>Tác vụ</th><th></th></tr></thead><tbody>
    ${jobs.map(j => { const c = j.counts; const done = (c.done || 0) + (c.warning || 0); return `<tr><td><a href="#/jobs/${j.id}"><b>${esc(j.name)}</b></a><div class="small mono muted">${esc(j.id)}</div></td><td class="small">${fmtTime(j.created_at)}</td>
      <td class="small">${{ui: "Giao diện", cli: "CLI", watch: "Thư mục theo dõi"}[j.source] || esc(j.source)}</td><td>${badge(j.status)}${j.paused ? ' <span class="badge">tạm dừng</span>' : ""}</td>
      <td class="small">${done}/${j.total} xong${c.error ? ` · ${c.error} lỗi` : ""}${c.skipped ? ` · ${c.skipped} bỏ qua` : ""}${c.needs_password ? ` · ${c.needs_password} cần mật khẩu` : ""}</td>
      <td><button class="small ghost" data-del="${j.id}" aria-label="Xóa khỏi lịch sử">🗑</button></td></tr>`; }).join("")}</tbody></table>` : `<div class="empty">Chưa có lô nào phù hợp.</div>`}</div>`;
  const refilter = () => { state.jobFilter = {since: $("#f-since").value, until: $("#f-until").value, status: $("#f-status").value, preset: $("#f-preset").value, route: $("#f-route").value}; render(); };
  ["#f-since", "#f-until", "#f-status", "#f-preset", "#f-route"].forEach(s => $(s).onchange = refilter);
  $("#exp").onclick = () => { location.href = url("/history.csv", {hide_paths: $("#hide").checked ? 1 : "", since: q.since, until: q.until, status: q.status, preset: q.preset}); };
  $("#wk").onchange = async (e) => { await api("/queue", {method: "POST", body: {workers: +e.target.value}}); toast(`Số worker: ${e.target.value}`); };
  $("#qpause").onclick = async () => { await api("/queue", {method: "POST", body: {paused: !queue.paused}}); render(); };
  $$("[data-del]").forEach(b => b.onclick = async () => { if (await confirmBox("Xóa khỏi lịch sử", "Chỉ xóa bản ghi lịch sử; tệp đầu ra trên đĩa được giữ nguyên.")) { await api("/jobs/" + b.dataset.del, {method: "DELETE"}); render(); } });
  pollTimer = setInterval(async () => { if (location.hash === "#/jobs" && jobs.some(j => ["running", "queued"].includes(j.status))) render(); }, 2500);
});

async function jobDetail(main, id) {
  const j = await guard(() => api("/jobs/" + id));
  if (!j) return;
  const c = j.counts;
  const active = (c.queued || 0) + (c.running || 0) + (c.verifying || 0) + (c.committing || 0);
  const total = j.tasks.length;
  const finished = j.tasks.filter(t => ["done", "warning", "error", "skipped", "cancelled"].includes(t.status)).length;
  const outFiles = j.tasks.flatMap(t => (t.outputs || []).map(o => o.path));
  const cfg = j.config || {};
  main.innerHTML = `<div class="row"><a href="#/jobs">← Hàng đợi</a></div>
  <div class="row" style="margin:6px 0 12px"><div><h1>${esc(j.name)}</h1><div class="small muted mono">${esc(j.id)} · ${fmtTime(j.created_at)} · schema v${j.schema_version}</div></div><span class="spacer"></span>${badge(j.status)}</div>
  <div class="card" style="margin-bottom:12px">
    <div class="row"><b>${finished}/${total} tác vụ kết thúc</b><span class="muted small">${active ? `${active} đang chờ/xử lý` : ""}</span><span class="spacer"></span>
      ${active ? `<button id="pause">${j.paused ? "▶ Tiếp tục" : "⏸ Tạm dừng nhận thêm"}</button><button class="danger" id="cancel">■ Hủy</button>` : ""}
      ${c.error || c.cancelled ? `<button id="retry">↻ Chạy lại mục lỗi/hủy</button>` : ""}${j.status === "cancelled" ? `<button id="resume">▶ Tiếp tục phần chưa xong</button>` : ""}
      <label class="check small" style="margin:0"><input type="checkbox" id="hide"> Ẩn đường dẫn</label><button id="csv">⬇ Báo cáo CSV</button>
      ${outFiles.length ? `<button id="open-dir">📂 Mở thư mục kết quả</button><button id="send">↗ Gửi sang TAKI…</button>` : ""}</div>
    <div class="progress" style="margin-top:8px"><i style="width:${total ? Math.round(100 * finished / total) : 0}%"></i></div>
    <p class="small muted" style="margin:6px 0 0">Chuỗi: ${esc((cfg.pipelines || []).map(p => p.map(s => (state.capIndex[s.op] || {}).label || s.op).join(" → ")).join(" | "))} · Lưu: ${esc({beside: "cạnh nguồn", folder: "thư mục", mirror: "dựng lại cây"}[(cfg.output || {}).mode] || "")} ${esc((cfg.output || {}).mode !== "beside" ? (cfg.output || {}).dir || "" : "")}</p>
  </div>
  <div class="card"><table><thead><tr><th style="width:28%">Nguồn</th><th>Trạng thái</th><th style="width:30%">Đầu ra</th><th>Chi tiết</th></tr></thead><tbody>
  ${j.tasks.map(t => `<tr><td>${t.inputs.map(i => `<div title="${esc(i)}">${esc(base(i))}</div>`).join("")}<div class="small muted">${esc((t.input_meta || {}).route || "")}</div></td>
    <td>${badge(t.status)}${t.attempt > 1 ? ` <span class="small muted">lần ${t.attempt}</span>` : ""}<div style="margin-top:4px;min-width:120px">${progressBar(t)}</div>
      <div class="small muted">${esc(t.progress_label || "")}${["running"].includes(t.status) && !t.progress_total ? " · đang chờ engine (chưa đo được)" : ""}</div>
      ${t.started_at && t.finished_at ? `<div class="small muted">${(t.finished_at - t.started_at).toFixed(1)} giây</div>` : ""}</td>
    <td>${(t.outputs || []).map(o => `<div class="row" style="gap:4px"><a href="#" data-open="${esc(o.path)}" title="${esc(o.path)}">${esc(base(o.path))}</a>
      ${o.verification ? `<span class="badge ${o.verification.ok ? "ok" : "err"}" title="${esc((o.verification.checks || []).map(c => (c.ok ? "✓ " : "✕ ") + c.label + " " + (c.detail || "")).join("\n"))}">${o.verification.ok ? "đã kiểm định" : "không đạt"}</span>` : ""}
      ${["png", "jpg", "pdf"].includes(o.format) ? `<button class="small ghost" data-cmp="${esc(t.inputs[0])}|${esc(o.path)}" title="So sánh trước/sau">⇆</button>` : ""}</div>
      ${o.size_before ? `<div class="small">Nén: ${fmtSize(o.size_before)} → <b>${fmtSize(o.size_after)}</b> (${Math.round(100 * o.size_after / o.size_before)}%)</div>` : ""}
      ${o.validation ? `<div class="small">${o.pdfa_created ? "Tạo tệp: <span class='badge ok'>thành công</span><br>" : ""}Kiểm định ${esc(o.validation.profile)} (${esc(o.validation.validator)}): ${o.validation.passed ? '<span class="badge ok">đạt</span>' : '<span class="badge err">không đạt</span>'}${o.validation.independent ? "" : ' <span class="badge info">chưa xác thực độc lập</span>'}
        <details><summary>Hạng mục</summary>${o.validation.items.map(i => `<div>${i.ok ? "✓" : "✕"} ${esc(i.label)} <span class="muted">${esc(i.detail || "")}</span></div>`).join("")}</details></div>` : ""}
      ${o.verification && o.verification.checks && o.redactions !== undefined ? "" : ""}
      ${o.redactions !== undefined ? `<div class="small">Đã che ${o.redactions} vùng · kiểm chứng: ${o.verification_report ? "" : ""}${(o.verification && o.verification.ok) ? "" : ""}</div>` : ""}
      ${o.mean_conf ? `<div class="small">OCR tin cậy TB: ${o.mean_conf}</div>` : ""}`).join("")}${t.status === "skipped" || t.status === "needs_password" ? "" : ""}</td>
    <td class="small">${t.error_message ? `<div style="color:var(--err)"><b>${esc(t.error_code || "")}</b> ${esc(t.error_message)}</div>${t.error_hint ? `<div class="muted">→ ${esc(t.error_hint)}</div>` : ""}` : ""}
      ${t.status === "needs_password" ? t.inputs.map(p => `<button class="small" data-jpw="${esc(p)}">🔑 Nhập mật khẩu ${esc(base(p))}</button>`).join(" ") : ""}
      ${t.status === "error" ? `<button class="small" data-retry="${t.id}">↻ Thử lại</button>` : ""}
      ${warnList(t.warnings)}</td></tr>`).join("")}</tbody></table></div>
  <details class="card" style="margin-top:12px"><summary><b>Nhật ký sự kiện</b> (${j.events.length})</summary><table class="small"><tbody>${j.events.map(e => `<tr><td class="muted">${fmtTime(e.ts)}</td><td>${esc(e.phase)}</td><td><span class="badge ${e.level === "error" ? "err" : e.level === "warning" ? "warn" : ""}">${esc(e.level)}</span></td><td>${esc(e.message)}${e.action ? `<div class="muted">→ ${esc(e.action)}</div>` : ""}</td></tr>`).join("")}</tbody></table></details>`;
  const P = (a, body = {}) => guard(() => api(`/jobs/${id}/${a}`, {method: "POST", body}));
  const b = (s, fn) => { const el = $(s); if (el) el.onclick = fn; };
  b("#pause", async () => { await P(j.paused ? "resume" : "pause"); render(); });
  b("#cancel", async () => { if (await confirmBox("Hủy lô", "Dừng tác vụ đang chạy và bỏ các tác vụ đang chờ. Đầu ra đã hoàn tất được giữ nguyên.", "Hủy lô", true)) { const r = await P("cancel"); if (r) toast(`Đã hủy — giữ ${r.kept_done} đầu ra đã hoàn tất`); render(); } });
  b("#retry", async () => { const r = await P("retry"); if (r) toast(`Chạy lại ${r.retried} tác vụ`); render(); });
  b("#resume", async () => { const r = await P("resume"); if (r) toast(`Tiếp tục ${r.resumed} tác vụ chưa xong`); render(); });
  b("#csv", () => { location.href = url(`/jobs/${id}/report.csv`, {hide_paths: $("#hide").checked ? 1 : ""}); });
  b("#open-dir", () => guard(() => api("/open", {method: "POST", body: {path: outFiles[0], reveal: true}})).then(r => r && !r.ok && toast(r.message, true)));
  b("#send", () => sendToTaki(outFiles));
  $$("[data-open]").forEach(a => a.onclick = async (e) => { e.preventDefault(); const r = await guard(() => api("/open", {method: "POST", body: {path: a.dataset.open}})); if (r && !r.ok) toast(r.message, true); });
  $$("[data-retry]").forEach(x => x.onclick = async () => { await P("retry", {task_ids: [x.dataset.retry]}); render(); });
  $$("[data-jpw]").forEach(x => x.onclick = async () => { const pw = await promptBox("Mật khẩu PDF", `Mật khẩu cho ${base(x.dataset.jpw)} (chỉ giữ trong phiên)`, "password"); if (pw) { const r = await P("password", {path: x.dataset.jpw, password: pw}); if (r) { toast("Đã nhận mật khẩu — tác vụ chạy lại"); render(); } } });
  $$("[data-cmp]").forEach(x => x.onclick = () => { const [a, bb] = x.dataset.cmp.split("|"); compareView(a, bb); });
  if (active) pollTimer = setInterval(() => { if (location.hash === "#/jobs/" + id) jobDetail(main, id); }, 1200);
}

async function compareView(src, out) {
  let page = 1, mode = "side";
  const pw = state.passwords[src];
  const body = () => `<div class="row" style="margin-bottom:8px"><button class="small" data-m="side">Song song</button><button class="small" data-m="overlay">Chồng lớp (khác biệt)</button><button class="small" data-m="flip">Lật trước/sau</button>
    <span class="spacer"></span><button class="small" data-p="-1">◀</button><span>Trang ${page}</span><button class="small" data-p="1">▶</button></div>
    ${mode === "side" ? `<div class="compare"><figure><img src="${url("/preview/thumb", {path: src, page, w: 700, password: pw})}" alt="Trước"><figcaption>Trước: ${esc(base(src))}</figcaption></figure><figure><img src="${url("/preview/thumb", {path: out, page, w: 700})}" alt="Sau"><figcaption>Sau: ${esc(base(out))}</figcaption></figure></div>`
    : mode === "overlay" ? `<div class="compare overlay"><figure><div class="ov"><img src="${url("/preview/thumb", {path: src, page, w: 900, password: pw})}" alt=""><img class="top" src="${url("/preview/thumb", {path: out, page, w: 900})}" alt=""></div><figcaption>Vùng sáng = khác biệt giữa trước và sau</figcaption></figure></div>`
    : `<div class="compare overlay"><figure><img id="flip" src="${url("/preview/thumb", {path: src, page, w: 900, password: pw})}" alt=""><figcaption id="flipcap">Trước — bấm vào ảnh để lật</figcaption></figure></div>`}`;
  modal("So sánh trước / sau", `<div id="cmpbox">${body()}</div>`, [{label: "Đóng"}], {wide: true, onOpen: (bg) => {
    const wire = () => {
      $$("[data-m]", bg).forEach(b => b.onclick = () => { mode = b.dataset.m; $("#cmpbox", bg).innerHTML = body(); wire(); });
      $$("[data-p]", bg).forEach(b => b.onclick = () => { page = Math.max(1, page + +b.dataset.p); $("#cmpbox", bg).innerHTML = body(); wire(); });
      const fl = $("#flip", bg); if (fl) { let after = false; fl.onclick = () => { after = !after; fl.src = after ? url("/preview/thumb", {path: out, page, w: 900}) : url("/preview/thumb", {path: src, page, w: 900, password: pw}); $("#flipcap", bg).textContent = after ? "Sau — bấm để lật" : "Trước — bấm để lật"; }; }
    };
    wire();
  }});
}

async function sendToTaki(files) {
  const st = await api("/taki/status");
  const v = await modal("Gửi sang ứng dụng TAKI", `<p class="small">Nếu ứng dụng đích chưa cài, TAKI CONVERTER tạo gói .zip thủ công và mở thư mục.</p>
    ${Object.entries(st).map(([k, a]) => `<label class="step" style="display:block;cursor:pointer"><input type="radio" name="tk" value="${k}"> <b>${esc(a.label)}</b> ${a.installed ? '<span class="badge ok">đã cài</span>' : '<span class="badge">chưa cài</span>'}
    <div class="small muted">${{office_viet: "Mở tài liệu kết quả (DOCX, XLSX, PDF, MD…)", image_batch: "Gửi ảnh PNG/JPG để xử lý hàng loạt", knowledge_os: "Xuất Markdown có nguồn vào kho tri thức"}[k]}</div></label>`).join("")}`,
    [{label: "Hủy"}, {label: "Gửi", cls: "primary", value: (bg) => { const r = $("input[name=tk]:checked", bg); return r ? r.value : false; }}]);
  if (!v) return;
  const r = await guard(() => api("/taki/send", {method: "POST", body: {app: v, files}}));
  if (r) toast(r.message, !r.ok);
}

/* ------------------------------------------------------------------ OCR & rà soát */
route("ocr", async (main, sid) => {
  if (sid) return ocrReview(main, sid);
  const pdfs = state.files.filter(f => ["pdf", "png", "jpg", "tiff"].includes(f.format)).sort((a, b) => (a.status === "needs_password" && !state.passwords[a.path]) - (b.status === "needs_password" && !state.passwords[b.path]));
  const ocrOpts = (state.capIndex["ocr.to_pdf"] || {}).options || [];
  main.innerHTML = `<h1>OCR offline & rà soát scan</h1><p class="sub">Việt, Anh hoặc Việt + Anh. Chỉ xử lý trang được chọn; kết quả gốc và bản hiệu đính được lưu trong phiên làm việc.</p>
  <div class="grid g2"><div class="card"><h2>1. Chọn tệp scan</h2>
    <div class="row"><select id="ocr-file" style="flex:1;width:auto">${pdfs.map(f => `<option value="${esc(f.path)}" ${state.ocrFile === f.path ? "selected" : ""}>${esc(f.name)}</option>`).join("")}<option value="">— Chọn tệp khác trên máy… —</option></select><button id="ocr-pick">…</button></div>
    <div id="ocr-pages" style="margin-top:10px"></div></div>
  <div class="card"><h2>2. Tiền xử lý & ngôn ngữ</h2><div id="ocr-opts">${ocrOpts.map(f => optionField(f, undefined, "oc")).join("")}</div>
    <div class="row"><button id="ocr-prev">Xem trước trước/sau tiền xử lý</button><button class="primary" id="ocr-run">◎ Chạy OCR & mở rà soát</button></div>
    <p class="small muted">Hoặc chạy cả lô không cần rà: chọn tuyến “OCR → …” trong Chuyển đổi lô.</p></div></div>
  <div class="card" style="margin-top:12px"><h2>Phiên gần đây</h2><div id="ocr-recent" class="small muted">Các phiên OCR được lưu trên máy trong thư mục dữ liệu ứng dụng.</div></div>`;
  const sel = () => $("#ocr-file").value;
  const showPages = async () => {
    const p = sel(); if (!p) return;
    const f = state.files.find(x => x.path === p) || {format: p.split(".").pop().toLowerCase()};
    if (p.toLowerCase().endsWith(".pdf")) {
      const ff = state.files.find(x => x.path === p);
      if (ff && ff.status === "needs_password" && !state.passwords[p]) { $("#ocr-pages").innerHTML = `<p class="small">PDF có khóa. <button id="ocr-pw">🔑 Nhập mật khẩu</button></p>`; $("#ocr-pw").onclick = async () => { await askPassword(p); showPages(); }; return; }
      const r = await guard(() => api("/pdf/classify", {method: "POST", body: {path: p, password: state.passwords[p]}}));
      if (!r) return;
      const scans = r.pages.filter(x => x.type !== "text").map(x => x.page);
      $("#ocr-pages").innerHTML = `<p class="small">${r.pages.length} trang · ${scans.length} trang cần OCR (scan/hỗn hợp/trống). Bấm để chọn/bỏ.</p><div class="thumbs">${r.pages.map(x => `<figure class="thumb ${x.type !== "text" ? "sel" : ""}" data-pg="${x.page}"><span class="tag badge ${x.type === "text" ? "ok" : "warn"}">${{text: "có chữ", scan: "scan", mixed: "hỗn hợp", blank: "trống"}[x.type]}</span><img loading="lazy" src="${url("/preview/thumb", {path: p, page: x.page, w: 200, password: state.passwords[p]})}" alt=""><div class="cap">Trang ${x.page}</div></figure>`).join("")}</div>`;
      $$("#ocr-pages .thumb").forEach(t => t.onclick = () => { t.classList.toggle("sel"); });
    } else $("#ocr-pages").innerHTML = `<div class="viewer"><img src="${url("/preview/thumb", {path: p, w: 500})}" alt=""></div>`;
  };
  $("#ocr-file").onchange = async () => { if (!sel()) { const p = await pickOne({dirs: false}); if (p) { await addPaths([p]); state.ocrFile = p; render(); } } else showPages(); };
  $("#ocr-pick").onclick = async () => { const p = await pickOne({dirs: false}); if (p) { await addPaths([p]); state.ocrFile = p; render(); } };
  const opts = () => { const o = readOptions($("#ocr-opts")); const pages = $$("#ocr-pages .thumb.sel").map(t => +t.dataset.pg); if (pages.length) o.pages = compressRanges(pages); o.skip_text_pages = false; return o; };
  $("#ocr-prev").onclick = async () => {
    const p = sel(); if (!p) return;
    const o = opts(); const first = (o.pages || "1").split(/[,-]/)[0];
    toast("Đang OCR thử trang " + first + "…");
    const r = await guard(() => api("/ocr/session", {method: "POST", body: {path: p, options: {...o, pages: first}, password: state.passwords[p]}}));
    if (!r) return;
    const wait = async () => { const s = await api("/ocr/session/" + r.id); if (s.status === "running") return setTimeout(wait, 700); if (s.status === "error") return toast(s.error, true);
      modal("Trước / sau tiền xử lý — trang " + first, `<div class="compare"><figure><img src="${url(`/ocr/session/${r.id}/image/${first}`)}" alt=""><figcaption>Gốc</figcaption></figure><figure><img src="${url(`/ocr/session/${r.id}/image/${first}`, {proc: 1})}" alt=""><figcaption>Sau tiền xử lý (đưa vào OCR)</figcaption></figure></div>`, [{label: "Đóng"}], {wide: true}); };
    wait();
  };
  $("#ocr-run").onclick = async () => {
    const p = sel(); if (!p) { toast("Chọn tệp trước", true); return; }
    const r = await guard(() => api("/ocr/session", {method: "POST", body: {path: p, options: opts(), password: state.passwords[p]}}));
    if (r) { state.ocrPw = state.passwords[p]; location.hash = "#/ocr/" + r.id; }
  };
  if (sel()) showPages();
});

async function ocrReview(main, sid) {
  const s0 = await guard(() => api("/ocr/session/" + sid));
  if (!s0) return;
  if (s0.status === "running") {
    main.innerHTML = `<h1>Đang OCR…</h1><div class="card"><div class="progress ${s0.total ? "" : "indet"}"><i style="width:${s0.total ? Math.round(100 * s0.done / s0.total) : 0}%"></i></div><p>${esc(s0.label || "")} ${s0.total ? `(${s0.done}/${s0.total} trang — đo được)` : "(đang chờ engine)"}</p></div>`;
    pollTimer = setInterval(() => { if (location.hash === "#/ocr/" + sid) render(); }, 900);
    return;
  }
  if (s0.status === "error") { main.innerHTML = `<div class="card"><h2>OCR lỗi</h2><p>${esc(s0.error)}</p><p class="muted">${esc(s0.hint || "")}</p><a href="#/ocr">← Quay lại</a></div>`; return; }
  const s = s0.session;
  const pages = Object.values(s.pages).sort((a, b) => a.page - b.page);
  let cur = state.ocrPage && s.pages[state.ocrPage] ? state.ocrPage : (pages.find(p => !p.skipped) || pages[0]).page;
  main.innerHTML = `<div class="row"><a href="#/ocr">← OCR</a><h1 style="margin:0 10px">Rà soát OCR</h1><span class="muted small">${esc(base(s.source))} · ${esc(s.lang)} · ${s.dpi} dpi</span><span class="spacer"></span>
    <select id="pg" style="width:auto" aria-label="Trang">${pages.map(p => `<option value="${p.page}" ${p.page == cur ? "selected" : ""}>Trang ${p.page}${p.skipped ? " (có chữ sẵn)" : p.mean_conf != null ? ` · tin cậy ${p.mean_conf}` : ""}</option>`).join("")}</select>
    <button id="rerun-page">↻ Chạy lại trang</button><label class="check small" style="margin:0"><input type="checkbox" id="only-low"> Chỉ dòng cần soát</label>
    <select id="exp-t" style="width:auto"><option value="pdf">PDF tìm kiếm được</option><option value="txt">TXT (giữ ngắt trang)</option><option value="docx">DOCX dựng lại</option><option value="md">Markdown có nguồn</option></select><button class="primary" id="export">Xuất</button></div>
  <p class="small muted">Bấm dòng chữ để làm nổi vùng ảnh nguồn; bấm vùng trên ảnh để tới dòng. Kéo chuột trên ảnh để chọn vùng rồi “Chạy lại vùng”. Sửa trực tiếp — lưu tự động.</p>
  <div class="ocr"><div class="pane"><div class="body" id="ocr-img"></div></div><div class="pane"><div class="body" id="ocr-text"></div></div></div>`;
  const drawPage = async () => {
    const data = (await api("/ocr/session/" + sid)).session;
    const pg = data.pages[cur];
    state.ocrPage = cur;
    if (pg.skipped) { $("#ocr-img").innerHTML = `<div class="empty">Trang ${cur} đã có lớp chữ — không OCR.<br><button id="force">Vẫn OCR trang này</button></div>`; $("#ocr-text").innerHTML = ""; $("#force").onclick = rerunPage; return; }
    const W = pg.width, H = pg.height;
    $("#ocr-img").innerHTML = `<div class="ocr-img" id="oi"><img src="${url(`/ocr/session/${sid}/image/${cur}`)}" alt="Trang ${cur}" draggable="false">
      ${pg.lines.map(l => `<div class="ocr-box ${l.conf < 70 || l.flagged ? "low" : ""}" data-l="${l.id}" style="left:${100 * l.bbox[0] / W}%;top:${100 * l.bbox[1] / H}%;width:${100 * (l.bbox[2] - l.bbox[0]) / W}%;height:${100 * (l.bbox[3] - l.bbox[1]) / H}%" title="${esc(l.text)} (${l.conf})"></div>`).join("")}</div>
      <div class="row" style="margin-top:8px"><button class="small" id="rerun-region" disabled>↻ Chạy lại vùng đã chọn</button><span class="small muted" id="region-info"></span></div>`;
    const onlyLow = $("#only-low").checked;
    $("#ocr-text").innerHTML = pg.lines.filter(l => !onlyLow || l.conf < 70 || l.flagged).map(l => `<div class="ocr-line ${l.conf < 70 || l.flagged ? "low" : ""} ${l.corrected != null ? "edited" : ""}" data-l="${l.id}">
      <span class="conf" title="Độ tin cậy">${Math.round(l.conf)}</span><input value="${esc(l.corrected ?? l.text)}" aria-label="Dòng OCR" data-orig="${esc(l.text)}">
      <button class="small ghost" data-flag="${l.id}" title="Đánh dấu cần soát">${l.flagged ? "⚑" : "⚐"}</button></div>`).join("") || `<div class="empty">Không nhận được chữ trên trang này.</div>`;
    const hl = (id, scroll) => { $$(".hl").forEach(x => x.classList.remove("hl")); $$(`[data-l="${id}"]`).forEach(x => { x.classList.add("hl"); if (scroll) x.scrollIntoView({block: "center", behavior: "smooth"}); }); };
    $$("#ocr-text .ocr-line").forEach(el => { const inp = $("input", el);
      inp.onfocus = () => hl(el.dataset.l, false); el.onclick = () => hl(el.dataset.l, false);
      inp.onchange = async () => { await api(`/ocr/session/${sid}/line`, {method: "POST", body: {page: cur, line_id: el.dataset.l, text: inp.value}}); el.classList.toggle("edited", inp.value !== inp.dataset.orig); toast("Đã lưu hiệu đính"); }; });
    $$("[data-flag]").forEach(b => b.onclick = async (e) => { e.stopPropagation(); const on = b.textContent === "⚐"; await api(`/ocr/session/${sid}/line`, {method: "POST", body: {page: cur, line_id: b.dataset.flag, flagged: on}}); drawPage(); });
    $$("#oi .ocr-box").forEach(b => b.onclick = () => { hl(b.dataset.l, true); const inp = $(`#ocr-text [data-l="${b.dataset.l}"] input`); if (inp) inp.focus(); });
    // chọn vùng
    const oi = $("#oi"); let start = null, box = null, rect = null;
    oi.onmousedown = (e) => { if (e.target.classList.contains("ocr-box")) return; const r = oi.getBoundingClientRect(); start = [e.clientX - r.left, e.clientY - r.top]; box && box.remove(); box = document.createElement("div"); box.className = "ocr-sel"; oi.append(box); e.preventDefault(); };
    oi.onmousemove = (e) => { if (!start) return; const r = oi.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
      Object.assign(box.style, {left: Math.min(x, start[0]) + "px", top: Math.min(y, start[1]) + "px", width: Math.abs(x - start[0]) + "px", height: Math.abs(y - start[1]) + "px"}); };
    oi.onmouseup = (e) => { if (!start) return; const r = oi.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; const sx = W / r.width, sy = H / r.height;
      rect = [Math.min(x, start[0]) * sx, Math.min(y, start[1]) * sy, Math.max(x, start[0]) * sx, Math.max(y, start[1]) * sy]; start = null;
      if (rect[2] - rect[0] > 10 && rect[3] - rect[1] > 8) { $("#rerun-region").disabled = false; $("#region-info").textContent = `Vùng ${Math.round(rect[2] - rect[0])}×${Math.round(rect[3] - rect[1])} px`; } };
    $("#rerun-region").onclick = async () => { toast("Đang chạy lại vùng…"); const r = await guard(() => api(`/ocr/session/${sid}/rerun`, {method: "POST", body: {page: cur, rect, password: state.ocrPw}})); if (r) drawPage(); };
  };
  const rerunPage = async () => { toast("Đang chạy lại trang " + cur + "…"); const r = await guard(() => api(`/ocr/session/${sid}/rerun`, {method: "POST", body: {page: cur, password: state.ocrPw}})); if (r) drawPage(); };
  $("#pg").onchange = (e) => { cur = e.target.value; drawPage(); };
  $("#only-low").onchange = drawPage;
  $("#rerun-page").onclick = rerunPage;
  $("#export").onclick = async () => {
    const t = $("#exp-t").value;
    const cfg = {steps: [{op: `ocr.to_${t}`, options: {session_id: sid}}], output: state.output};
    const r = await guard(() => api("/jobs", {method: "POST", body: {files: [{path: s.source}], config: cfg, name: `OCR: ${base(s.source)}`, passwords: state.ocrPw ? {[s.source]: state.ocrPw} : {}}}));
    if (r) { toast("Đang xuất (có kiểm định)…"); location.hash = "#/jobs/" + r.id; }
  };
  drawPage();
}
