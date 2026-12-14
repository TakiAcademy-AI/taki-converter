/* Hàng đợi & kết quả: D37 đang chuyển (D37-paused), D38 kết quả lô (D38-recovered), D39 chi tiết lỗi, D36 so sánh, D40 lịch sử. */
"use strict";

const SPECIAL_ROUTE = {"ocr.to_pdf": "PDF OCR", "pdf.compress": "PDF nén", "pdfa.create": "PDF/A", "pdf.redact": "PDF đã che", "pdf.watermark": "PDF đóng dấu", "pdf.page_numbers": "PDF đánh số",
  "pdf.protect": "PDF bảo vệ", "pdf.metadata": "PDF metadata", "pdf.bookmarks": "PDF mục lục", "pdf.organize": "PDF sắp xếp"};
function routeShort(t) {
  const steps = (t.input_meta || {}).steps || []; const fmts = (t.input_meta || {}).formats || [];
  const first = steps[0] && steps[0].op; const last = steps.length && steps[steps.length - 1].op; const c = state.capIndex[last] || {};
  if (first === "pdf.merge") return "Gộp PDF"; if (first === "pdf.split") return "Tách PDF"; if (first === "pdf.extract") return "Trích nội dung";
  const sf = !fmts[0] || ["binary", "unknown"].includes(fmts[0]) || String(fmts[0]).startsWith("corrupt") ? "Tệp lạ" : String(fmts[0]).toUpperCase();
  return `${sf} → ${SPECIAL_ROUTE[last] || String(c.target || "?").toUpperCase()}`;
}
const ACTIVE = ["queued", "running", "verifying", "committing"];

route("job", async (id, sub, tid) => {
  if (sub === "task") return taskDetail(id, tid);
  if (sub === "compare") return comparePage(id, tid);
  const j = await guard(() => api("/jobs/" + id)); if (!j) return;
  const active = j.tasks.some(t => ACTIVE.includes(t.status));
  return active ? running(j) : results(j);
});

/* D37 · Đang chuyển đổi (và D37-paused) */
function running(j) {
  const c = page({nav: "batch", crumb: ["Đang chuyển đổi"]});
  const rows = j.tasks.flatMap(t => { const outs = t.outputs && t.outputs.length ? t.outputs : null;
    if (outs) return outs.filter(o => o.format !== "dir").map(o => ({t, name: base(o.path)}));
    return [{t, name: base((t.planned || {}).path || t.inputs[0])}]; });
  const total = rows.length; const done = rows.filter(r => ["done", "warning"].includes(r.t.status)).length;
  const runningN = j.tasks.filter(t => ["running", "verifying", "committing"].includes(t.status)).length; const waiting = j.tasks.filter(t => t.status === "queued").length;
  const paused = !!j.paused;
  c.innerHTML = ph("Đang chuyển đổi", esc(j.name), `<button class="btn lg" id="r-pause">${ic(paused ? "play" : "clock")}${paused ? "Tiếp tục" : "Tạm dừng"}</button><button class="btn ghost danger" id="r-cancel">${ic("x")}Hủy</button><a class="btn pri" href="#/job/${j.id}?view=results" id="r-res">${ic("arrow")}Xem kết quả</a>`) +
    `<div class="card" style="margin-bottom:16px"><h2>Tiến độ · ${done} / ${total} đầu ra</h2><div class="progress" style="height:5px;margin-bottom:10px"><i style="width:${total ? Math.round(100 * done / total) : 0}%"></i></div>
      <p class="muted" style="margin:0 0 10px">${runningN} tác vụ đang chạy · ${waiting} chờ</p>
      ${paused ? `${alertBox("Đã tạm dừng nhận tác vụ mới. Các tác vụ đang chạy vẫn hoàn tất bình thường.", "warn")}` : alertBox("Đang chạy trên máy. Tiến độ được tính theo từng đầu ra.", "", "info")}</div>
    <div class="tbl"><table><thead><tr><th style="width:36%">Tệp đầu ra</th><th>Tuyến</th><th>Trạng thái</th><th>Tiến độ</th><th></th></tr></thead><tbody>${rows.map(({t, name}) => {
      const pct = ["done", "warning"].includes(t.status) ? 100 : t.progress_total ? Math.round(100 * t.progress_done / t.progress_total) : 0;
      const ind = ["running", "verifying", "committing"].includes(t.status) && !t.progress_total;
      return `<tr><td class="b">${esc(name)}</td><td>${esc(routeShort(t))}</td><td>${statusPill(t.status)}</td><td><div class="progress ${ind ? "indet" : ""}" style="width:98px" title="${ind ? "Đang chờ engine — chưa đo được" : pct + "%"}"><i style="width:${pct}%"></i></div></td>
        <td><a href="#/job/${j.id}/task/${t.id}" class="b" style="color:var(--text)">${ic("ext")} Chi tiết</a></td></tr>`; }).join("")}</tbody></table></div>`;
  $("#r-pause").onclick = async () => { await api(`/jobs/${j.id}/${paused ? "resume" : "pause"}`, {method: "POST", body: {}}); render(); };
  $("#r-cancel").onclick = async () => { if (await confirmBox("Hủy lô", "Dừng tác vụ đang chạy và bỏ tác vụ đang chờ. Đầu ra đã hoàn tất được giữ nguyên.", "Hủy lô", true)) { const r = await api(`/jobs/${j.id}/cancel`, {method: "POST", body: {}}); toast(`Đã hủy — giữ ${r.kept_done} đầu ra đã hoàn tất`); render(); } };
  $("#r-res").onclick = (e) => { e.preventDefault(); results(j); };
  pollTimer = setTimeout(() => { if (location.hash === "#/job/" + j.id && !$(".mbg")) render(); }, 1200);
}

/* D38 · Kết quả lô (và D38-recovered) */
async function results(j) {
  const c = page({nav: "batch", crumb: ["Kết quả lô"]});
  let filter = state.resFilter || "all";
  const rows = j.tasks.flatMap(t => { const outs = (t.outputs || []).filter(o => o.format !== "dir");
    if (outs.length) return outs.map(o => ({t, o, name: base(o.path), size: (o.verification || {}).size, status: t.status}));
    return [{t, o: null, name: t.status === "skipped" || t.status === "needs_password" || t.status === "error" ? base((t.planned || {}).path || t.inputs[0]) : base(t.inputs[0]), size: null, status: t.status}]; });
  const cnt = (s) => rows.filter(r => s.includes(r.status)).length;
  const ok = cnt(["done"]), warn = cnt(["warning"]), err = cnt(["error", "needs_password"]), skip = cnt(["skipped", "cancelled"]);
  const recovered = j.events.some(e => e.phase === "recover");
  const out = rows.find(r => r.o); const unfinished = j.tasks.filter(t => ["cancelled", "queued"].includes(t.status)).length;
  const draw = () => {
    const shown = rows.filter(r => filter === "all" || (filter === "ok" && r.status === "done") || (filter === "warn" && r.status === "warning") || (filter === "err" && ["error", "needs_password"].includes(r.status)) || (filter === "skip" && ["skipped", "cancelled"].includes(r.status)));
    c.innerHTML = ph("Kết quả lô", esc(j.name), `<label class="chk" style="margin:0" title="Ẩn đường dẫn trong báo cáo"><input type="checkbox" id="rs-hide"> Ẩn đường dẫn</label><button class="btn lg" id="rs-csv">${ic("down")}Báo cáo CSV</button>${out ? `<button class="btn pri" id="rs-open">${ic("folder")}Mở thư mục đầu ra</button>` : ""}`) +
      (recovered ? alertBox(`Ứng dụng đã mở lại sau gián đoạn. ${ok + warn} đầu ra đã hoàn tất được giữ, không tạo bản trùng${unfinished ? `; còn ${unfinished} tác vụ có thể tiếp tục` : ""}.${unfinished ? ` <a href="#" id="rs-resume">Tiếp tục phần còn lại</a>` : ""}`, "", "info") : "") +
      `<div class="grid g3" style="margin-bottom:18px">${[["check", "Hoàn tất", ok, "Đầu ra đã kiểm định"], ["diamond", "Cảnh báo", warn, "Mở để xem chi tiết"], ["rotate", "Lỗi", err, "Đầu ra cần xử lý"]].map(([i, l, n, s]) =>
        `<div class="card stat"><div class="row"><span class="ico">${ic(i)}</span><span class="muted">${l}</span></div><div class="n">${n}</div><span class="muted" style="font-size:14.5px">${s}</span></div>`).join("")}</div>
      <div class="row" style="margin-bottom:14px"><div class="pills" style="margin:0">${[["all", `Tất cả · ${rows.length}`, "info"], ["ok", `Hoàn tất · ${ok}`, "ok"], ["warn", `Cảnh báo · ${warn}`, "warn"], ["err", `Lỗi · ${err}`, "err"], ...(skip ? [["skip", `Bỏ qua · ${skip}`, ""]] : [])].map(([k, l, cl]) => `<button class="pill ${cl} tab" style="${filter === k ? "outline:2px solid currentColor" : ""}" data-f="${k}">${l}</button>`).join("")}</div>
        <span class="sp"></span>${err ? `<button class="btn lg" id="rs-retry">${ic("rotate")}Chạy lại tệp lỗi</button>` : ""}${out ? `<a class="btn lg" href="#/settings/taki?job=${j.id}">${ic("ext")}Gửi sang TAKI</a>` : ""}</div>
      <div class="tbl"><table><thead><tr><th style="width:38%">Tệp đầu ra</th><th>Tuyến chuyển đổi</th><th>Dung lượng</th><th>Trạng thái</th><th></th></tr></thead><tbody>${shown.map(r => {
        const act = r.status === "needs_password" ? `<button class="btn" data-pw="${esc(r.t.inputs[0])}">${ic("target")}Nhập mật khẩu</button>`
          : ["error", "skipped"].includes(r.status) ? `<a class="b" style="color:var(--text)" href="#/job/${j.id}/task/${r.t.id}">${ic("ext")} Xem</a>`
          : r.o && ["pdf", "png", "jpg", "docx", "xlsx", "pptx"].includes(r.o.format) ? `<a class="b" style="color:var(--text)" href="#/job/${j.id}/compare/${r.t.id}">${ic("ext")} Xem</a>` : r.o ? `<a class="b" href="#" style="color:var(--text)" data-open="${esc(r.o.path)}">${ic("ext")} Mở</a>` : "";
        return `<tr><td class="b" title="${esc(r.o ? r.o.path : r.t.inputs.join(", "))}">${esc(r.name)}</td><td>${esc(routeShort(r.t))}</td><td>${r.size ? fmtSize(r.size) : "—"}</td><td>${statusPill(r.status)}</td><td>${act}</td></tr>`; }).join("")}</tbody></table></div>`;
    $$("[data-f]", c).forEach(b => b.onclick = () => { filter = state.resFilter = b.dataset.f; draw(); });
    $("#rs-csv").onclick = () => exportFromApi(`bao-cao-${j.id}.csv`, `/jobs/${j.id}/report.csv?` + qs({hide_paths: $("#rs-hide").checked ? 1 : ""}));
    const op = $("#rs-open"); if (op) op.onclick = () => guard(() => api("/open", {method: "POST", body: {path: out.o.path, reveal: true}})).then(r => r && !r.ok && toast(r.message, true));
    const rt = $("#rs-retry"); if (rt) rt.onclick = async () => { const r = await api(`/jobs/${j.id}/retry`, {method: "POST", body: {}}); toast(`Chạy lại ${r.retried} tác vụ`); render(); };
    const rsm = $("#rs-resume"); if (rsm) rsm.onclick = async (e) => { e.preventDefault(); await api(`/jobs/${j.id}/resume`, {method: "POST", body: {}}); render(); };
    $$("[data-open]", c).forEach(a => a.onclick = (e) => { e.preventDefault(); guard(() => api("/open", {method: "POST", body: {path: a.dataset.open}})).then(r => r && !r.ok && toast(r.message, true)); });
    $$("[data-pw]", c).forEach(b => b.onclick = async () => { const pw = await promptBox("Mở PDF có mật khẩu", `Mật khẩu cho ${base(b.dataset.pw)} (chỉ dùng trong phiên)`, "", "password");
      if (pw) { const r = await guard(() => api(`/jobs/${j.id}/password`, {method: "POST", body: {path: b.dataset.pw, password: pw}})); if (r) { toast("Đã nhận mật khẩu — tác vụ chạy lại"); render(); } } });
  };
  draw();
}

/* D39 · Chi tiết lỗi và chạy lại */
async function taskDetail(jid, tid) {
  const c = page({nav: "history", crumb: ["Chi tiết lỗi"]});
  const j = await guard(() => api("/jobs/" + jid)); if (!j) return;
  const t = j.tasks.find(x => x.id === tid); if (!t) return;
  const TITLE = {E_WRITE: "Không thể ghi đầu ra", E_PASSWORD: "Cần mật khẩu để mở tệp", E_VERIFY: "Đầu ra không đạt kiểm định", E_TIMEOUT: "Engine chạy quá thời gian", E_PREFLIGHT: "Tệp bị bỏ qua khi kiểm trước",
    E_ENGINE_MISSING: "Thiếu thành phần xử lý", E_REDACT_VERIFY: "Kiểm tra che dữ liệu chưa đạt", E_CORRUPT: "Tệp nguồn bị hỏng", E_LIMIT_SIZE: "Tệp vượt giới hạn"};
  const STAGE = {E_WRITE: "Ghi tệp kết quả", E_VERIFY: "Kiểm định đầu ra", E_TIMEOUT: "Chạy engine", E_PREFLIGHT: "Kiểm trước", E_PASSWORD: "Mở tệp nguồn", E_REDACT_VERIFY: "Kiểm tra bản chia sẻ", E_ENGINE_MISSING: "Chuẩn bị engine"};
  const ev = j.events.filter(e => e.task_id === tid || (!e.task_id && e.phase !== "plan")).slice().reverse();
  const strip = (m) => String(m || "").replace(/(\/[^\s:]+\/)+([^\s/]+)/g, "…/$2").replace(/[A-Z]:\\[^\s]+\\([^\s\\]+)/g, "…\\$1");
  const log = ev.map(e => `[${new Date(e.ts * 1000).toLocaleTimeString("vi-VN")}] ${e.phase}${e.level !== "info" ? " · " + e.level : ""} · ${strip(e.message)}`).join("\n");
  const ok = ["done", "warning"].includes(t.status);
  c.innerHTML = ph(ok ? "Chi tiết tác vụ" : "Chi tiết lỗi", esc(base(t.inputs[0]))) + `<div class="grid g2" style="align-items:start">
    <div class="card"><h2>${ok ? "Tác vụ hoàn tất" : esc(TITLE[t.error_code] || "Không thể chuyển đổi")}</h2>${ok ? alertBox("Đầu ra đã được kiểm định và lưu.", "ok") : alertBox(esc(t.error_message || STATUS[t.status][0]), t.status === "skipped" ? "warn" : "err", "alert")}
      ${t.error_hint ? `<p class="muted" style="margin:-4px 0 14px">→ ${esc(t.error_hint)}</p>` : ""}
      ${fInput("stage", "Giai đoạn", STAGE[t.error_code] || (ok ? "Hoàn tất" : "Chuyển đổi"), "text", "readonly")}${fInput("dest", "Đích hiện tại", shortPath((t.planned || {}).dir), "text", "readonly")}
      ${(t.warnings || []).length ? `<div style="margin-bottom:14px">${t.warnings.slice(0, 8).map(w => alertBox(`${w.page ? `Trang ${w.page}: ` : ""}${esc(w.message)}`, w.severity === "info" ? "" : "warn", w.severity === "info" ? "info" : "diamond")).join("")}</div>` : ""}
      ${ok ? "" : `<div class="row"><button class="btn lg" id="td-dir">${ic("folder")}Đổi thư mục</button><button class="btn pri" id="td-retry" ${t.status === "skipped" ? "disabled" : ""}>${ic("rotate")}Thử lại mục này</button></div>`}</div>
    <div class="card"><h2>Chẩn đoán đã lọc</h2><pre class="code" style="max-height:340px;overflow:auto">${esc(log || "(chưa có sự kiện)")}</pre><button class="btn" id="td-log">${ic("down")}Xuất nhật ký</button></div></div>`;
  $("#td-log").onclick = () => download(`nhat-ky-${tid}.txt`, log, "text/plain");
  const rt = $("#td-retry"); if (rt) rt.onclick = async () => { await api(`/jobs/${jid}/retry`, {method: "POST", body: {task_ids: [tid]}}); toast("Đang thử lại"); location.hash = "#/job/" + jid; };
  const dr = $("#td-dir"); if (dr) dr.onclick = async () => { const d = await pickOne({files: false, title: "Chọn thư mục đích mới"}); if (!d) return;
    const cfg = {...j.config, output: {...j.config.output, dir: d, mode: "folder"}};
    const r = await guard(() => api("/jobs", {method: "POST", body: {files: t.inputs.map(p => ({path: p})), config: cfg, passwords: state.passwords, name: j.name + " · chạy lại"}})); if (r) location.hash = "#/job/" + r.id; };
}

/* D36 · So sánh và kiểm chất lượng */
async function comparePage(jid, tid) {
  const c = page({nav: "batch", crumb: ["So sánh và kiểm chất lượng"]});
  const j = await guard(() => api("/jobs/" + jid)); if (!j) return;
  const t = j.tasks.find(x => x.id === tid); const o = (t.outputs || []).find(x => x.format !== "dir"); if (!o) return;
  const src = t.inputs[0]; const warns = (t.warnings || []).filter(w => w.kind === "font" || w.page);
  let pg = (warns.find(w => w.page) || {}).page || 1, mode = "side", sync = true, pgOut = pg, flip = false;
  const sf = String(((t.input_meta || {}).formats || [])[0] || "").toUpperCase(), tf = String(o.format).toUpperCase();
  const draw = () => {
    const ps = sync ? pg : pg, po = sync ? pg : pgOut;
    c.innerHTML = ph("So sánh và kiểm chất lượng", esc(base(src)), `<a class="btn lg" href="#/job/${jid}/task/${tid}">${ic("gear")}Chẩn đoán</a><a class="btn pri" href="#/job/${jid}">${ic("check")}Duyệt cấu hình</a>`) +
      `<div class="row" style="margin-bottom:16px"><button class="btn ${mode === "side" ? "soft" : ""}" data-m="side">${ic("list")}Song song</button><button class="btn ${mode === "over" ? "soft" : ""}" data-m="over">${ic("copy")}Chồng lớp</button><button class="btn ${mode === "flip" ? "soft" : ""}" data-m="flip">${ic("rotate")}Lật trước / sau</button>
        <label class="chk" style="margin:0 0 0 6px"><input type="checkbox" id="cp-sync" ${sync ? "checked" : ""}> Đồng bộ vị trí trang</label><span class="sp"></span><button class="btn xs" id="cp-prev">${ic("chevl")}</button><b class="small">Trang ${pg}</b><button class="btn xs" id="cp-next">${ic("chevr")}</button></div>
      ${mode === "side" ? `<div class="grid g2" style="margin-bottom:16px"><div class="card" style="padding:12px 11px"><h2 style="margin:2px 0 12px">Nguồn ${sf} · Trang ${ps}</h2>${paperImg(src, ps, 900)}</div><div class="card" style="padding:12px 11px"><h2 style="margin:2px 0 12px">Bản xuất ${tf} · Trang ${po}</h2>${paperImg(o.path, po, 900)}</div></div>`
      : mode === "over" ? `<div class="card" style="max-width:700px;margin:0 auto 16px"><h2>Chồng lớp · Trang ${pg}</h2><div style="position:relative">${paperImg(src, pg, 900)}<img style="position:absolute;inset:0;width:100%;mix-blend-mode:difference" alt="" src="${url("/preview/thumb", {path: o.path, page: pg, w: 900})}"></div><p class="small muted">Vùng sáng là khác biệt giữa nguồn và bản xuất.</p></div>`
      : `<div class="card" style="max-width:700px;margin:0 auto 16px"><h2>${flip ? `Bản xuất ${tf}` : `Nguồn ${sf}`} · Trang ${pg}</h2><div id="cp-flip" style="cursor:pointer">${paperImg(flip ? o.path : src, pg, 900)}</div><p class="small muted">Bấm vào trang để lật trước / sau.</p></div>`}
      ${warns.length ? warns.slice(0, 5).map(w => alertBox(`${w.page ? `Trang ${w.page} · ` : ""}${w.font ? `${esc(w.font)} → ${esc(w.substitute)}. ` : ""}${w.font ? (o.verification && o.verification.ok ? "Đã mở lại được " + tf + "." : "") : esc(w.message)}`, "warn")).join("")
        : alertBox(`Không có cảnh báo cho tệp này. ${o.verification && o.verification.ok ? "Đã mở lại được " + tf + "." : ""}`, "ok")}`;
    $$("[data-m]", c).forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
    $("#cp-sync").onchange = (e) => { sync = e.target.checked; draw(); };
    $("#cp-prev").onclick = () => { pg = Math.max(1, pg - 1); pgOut = pg; draw(); }; $("#cp-next").onclick = () => { pg++; pgOut = pg; draw(); };
    const fl = $("#cp-flip"); if (fl) fl.onclick = () => { flip = !flip; draw(); };
  };
  draw();
}

/* D40 · Lịch sử chuyển đổi */
route("history", async () => {
  const c = page({nav: "history", crumb: ["Lịch sử chuyển đổi"]});
  const presets = await api("/presets"); const pname = Object.fromEntries(presets.map(p => [p.id, p.name]));
  const f = state.histF = state.histF || {q: "", when: "", preset: "", status: ""};
  const draw = async () => {
    const since = f.when ? Date.now() / 1000 - {today: (Date.now() / 1000) % 86400, d7: 7 * 86400, d30: 30 * 86400}[f.when] : "";
    let jobs = await api("/jobs?" + qs({limit: 300, since, preset: f.preset, status: f.status}));
    if (f.q) jobs = jobs.filter(j => j.name.toLowerCase().includes(f.q.toLowerCase()));
    c.innerHTML = ph("Lịch sử chuyển đổi", "Tra cứu và mở lại các lô trên thiết bị.", `<button class="btn lg" id="hs-exp">${ic("down")}Xuất lịch sử</button>`) +
      `<div class="row" style="margin-bottom:16px"><div style="position:relative">${ic("search")}<input class="in" id="hs-q" placeholder="Tìm lô…" value="${esc(f.q)}" style="width:200px;height:40px;padding-left:36px;margin-left:-26px" aria-label="Tìm lô"></div>
        <select class="in" data-f="when" style="width:auto;height:34px;font-weight:700;font-size:13px" aria-label="Thời gian">${[["", "Thời gian"], ["today", "Hôm nay"], ["d7", "7 ngày"], ["d30", "30 ngày"]].map(([v, l]) => opt(v, l, f.when)).join("")}</select>
        <select class="in" data-f="preset" style="width:auto;height:34px;font-weight:700;font-size:13px" aria-label="Preset">${[["", "Preset"], ...presets.map(p => [p.id, p.name])].map(([v, l]) => opt(v, l, f.preset)).join("")}</select>
        <select class="in" data-f="status" style="width:auto;height:34px;font-weight:700;font-size:13px" aria-label="Kết quả">${[["", "Kết quả"], ["done", "Hoàn tất"], ["warning", "Có cảnh báo"], ["partial", "Lỗi một phần"], ["error", "Lỗi"], ["cancelled", "Đã hủy"]].map(([v, l]) => opt(v, l, f.status)).join("")}</select></div>
      ${jobs.length ? `<div class="tbl"><table><thead><tr><th style="width:28%">Tên lô</th><th>Thời gian</th><th>Preset</th><th>Đầu ra</th><th>Kết quả</th><th></th></tr></thead><tbody>${jobs.map(j => { const n = (j.counts.done || 0) + (j.counts.warning || 0);
        return `<tr><td><a class="b" style="color:var(--text)" href="#/job/${j.id}">${esc(j.name)}</a></td><td>${fmtTime(j.created_at)}</td><td>${esc(pname[j.preset_id] || (j.source === "watch" ? "Thư mục theo dõi" : j.source === "cli" ? "Dòng lệnh" : "—"))}</td><td>${n}</td><td>${statusPill(j.status)}</td>
          <td><a href="#" class="b" style="color:var(--text)" data-re="${j.id}">${ic("ext")} Mở lại</a></td></tr>`; }).join("")}</tbody></table></div>` : `<div class="card empty"><span class="ico">${ic("clock")}</span><h3>Chưa có lô phù hợp</h3><p>Các lô đã chạy trên máy sẽ hiện ở đây.</p></div>`}`;
    $("#hs-q").onchange = (e) => { f.q = e.target.value; draw(); };
    $$("[data-f]", c).forEach(s => s.onchange = () => { f[s.dataset.f] = s.value; draw(); });
    $("#hs-exp").onclick = () => exportFromApi("lich-su-taki-converter.csv", "/history.csv?" + qs({since, status: f.status, preset: f.preset}));
    $$("[data-re]", c).forEach(a => a.onclick = async (e) => { e.preventDefault(); const r = await guard(() => api(`/jobs/${a.dataset.re}/reopen`)); if (!r) return;
      if (!r.files.length) return toast("Tệp nguồn của lô này không còn trên máy", true);
      state.files = []; state.perFile = r.config.per_file || {}; state.perGroup = r.config.per_group || {}; await addPaths(r.files);
      state.pipelines = r.config.pipelines; state.output = r.config.output; state.combine = !!r.config.combine; state.presetId = r.preset_id; state.presetPipes = pipeOps(state.pipelines); state.batchName = r.name; location.hash = "#/workspace"; });
  };
  draw();
});
