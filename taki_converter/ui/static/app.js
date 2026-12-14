/* TAKI CONVERTER — lõi giao diện: khung, router, thành phần dùng chung (theo bộ thiết kế D01–D56). */
"use strict";
const TOKEN = document.body.dataset.token;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fmtSize = (n) => n == null || n === "" ? "—" : n < 1024 ? n + " B" : n < 1048576 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1).replace(".", ",") + " MB";
const fmtTime = (t) => { if (!t) return ""; const d = new Date(t * 1000), now = new Date(); const hm = d.toLocaleTimeString("vi-VN", {hour: "2-digit", minute: "2-digit"});
  if (d.toDateString() === now.toDateString()) return "Hôm nay, " + hm; const y = new Date(now - 864e5); if (d.toDateString() === y.toDateString()) return "Hôm qua, " + hm;
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}, ${hm}`; };
const fmtClock = (t) => t ? new Date(t * 1000).toLocaleTimeString("vi-VN", {hour: "2-digit", minute: "2-digit"}) : "";
const base = (p) => String(p || "").split(/[\\/]/).pop();
const stem = (p) => base(p).replace(/\.[^.]+$/, "");
const shortPath = (p) => { const parts = String(p || "").split(/[\\/]/).filter(Boolean); return parts.slice(-3).join(" / ") || "—"; };
const qs = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

async function api(path, opts = {}) {
  const o = {headers: {"X-Taki-Token": TOKEN}, ...opts};
  if (o.body && !(o.body instanceof FormData) && typeof o.body !== "string") { o.body = JSON.stringify(o.body); o.headers["Content-Type"] = "application/json"; }
  const r = await fetch("/api" + path, o);
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  if (!r.ok) { const e = new Error((data && (data.detail || data.message)) || r.statusText); e.data = data; e.status = r.status; throw e; }
  return data;
}
const url = (path, params = {}) => `/api${path}?${qs({...params, token: TOKEN})}`;
function toast(msg, err = false, ms = 4200) { const t = document.createElement("div"); t.className = "toast" + (err ? " err" : ""); t.setAttribute("role", "status"); t.textContent = msg; $("#toasts").append(t); setTimeout(() => t.remove(), ms); }
async function guard(fn) { try { return await fn(); } catch (e) { toast((e.data && e.data.hint) ? `${e.message} — ${e.data.hint}` : e.message, true, 7000); console.error(e); } }
/* Xuất tệp (BUG-1469): trước đây tải blob / điều hướng tới URL CSV — cửa sổ ứng dụng (pywebview, WebKitGTK) không hỏi nơi lưu
   và không báo gì, nên các nút Báo cáo CSV, Xuất lịch sử, Xuất preset, Xuất nhật ký… như không chạy. Giờ hỏi thư mục bằng
   trình chọn của app, ghi tệp qua /api/export/save rồi báo đường dẫn. content: chuỗi hoặc hàm trả chuỗi (đọc sau khi chọn nơi lưu). */
async function saveExport(name, content) {
  const start = localStorage.getItem("taki.exportdir") || (state.output && state.output.dir) || "";
  const dir = await pickOne({files: false, title: `Chọn thư mục lưu “${name}”`, start}); if (!dir) return null;
  const r = await guard(async () => { const text = typeof content === "function" ? await content() : content;
    return api("/export/save", {method: "POST", body: {dir, name, text}}); });
  if (r) { localStorage.setItem("taki.exportdir", r.dir); toast(`Đã lưu ${r.name} vào ${r.dir}`, false, 8000); }
  return r;
}
function download(name, text) { return saveExport(name, text); }
// Tệp do server dựng (CSV báo cáo / lịch sử, JSON preset): đọc nội dung qua API rồi lưu như trên
const exportFromApi = (name, path) => saveExport(name, async () => { const d = await api(path); return typeof d === "string" ? d : JSON.stringify(d, null, 2); });

/* ------------------------------------------------------------------ biểu tượng (nét, 16px) */
const ICONS = {
  home: "M3 10.5 12 3l9 7.5M5 9v11h14V9", batch: "M20 11a8 8 0 1 1-2.3-5.7M20 4v5h-5", pdf: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5",
  ocr: "M4 4h16v16H4zM9 9h6v6H9z", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2", grid: "M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16",
  arrow: "M4 12h15M14 7l5 5-5 5", gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  plus: "M12 5v14M5 12h14", folder: "M4 7h6l2 2h8v10H4zM4 7V5h6", up: "M12 19V5M6 11l6-6 6 6", down: "M12 5v14M6 13l6 6 6-6",
  star: "M12 4l2.4 5 5.6.6-4.2 3.8 1.2 5.6L12 16.3 7 19l1.2-5.6L4 9.6 9.6 9z", chev: "M6 9l6 6 6-6", chevl: "M15 6l-6 6 6 6", chevr: "M9 6l6 6-6 6",
  check: "M5 12.5 10 17l9-10", x: "M6 6l12 12M18 6 6 18", ext: "M7 17 17 7M9 7h8v8", play: "M7 5l12 7-12 7z", search: "M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM16 16l4.5 4.5",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3", target: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  warn: "M12 4 21 19H3zM12 10v4M12 17h0", info: "M7 17 17 7M9 7h8v8", alert: "M12 5v9M12 18v.5", erase: "M20 5H9l-6 7 6 7h11zM12 9l6 6M18 9l-6 6",
  layers: "M4 6h16v12H4zM8 6v12", pencil: "M5 19l1-4L16 5l3 3L9 18zM14 7l3 3", copy: "M8 8h11v11H8zM5 15V5h10", file: "M6 3h9l4 4v14H6zM15 3v4h4",
  list: "M5 7h14M5 12h14M5 17h14", sliders: "M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6", diamond: "M12 3l8 9-8 9-8-9z", crop: "M7 3v14h14M3 7h14v14",
  rotate: "M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5", moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z", image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4", spark: "M12 3v6M12 15v6M3 12h6M15 12h6", doc: "M7 4h10v16H7zM9.5 8h5M9.5 11h5M9.5 14h3",
};
const ic = (n, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n] || ICONS.info}"/></svg>`;
const LOGO = `<span class="logo"><svg viewBox="0 0 24 24"><path d="M5 3h8v14H5zM13 9h6v12h-8v-4M8 20h3"/></svg></span>`;

/* ------------------------------------------------------------------ thành phần */
const STATUS = {queued: ["Chờ", ""], running: ["Đang chuyển", "run"], verifying: ["Đang kiểm định", "run"], committing: ["Đang ghi", "run"],
  done: ["Hoàn tất", "ok"], warning: ["Có cảnh báo", "warn"], error: ["Lỗi", "err"], cancelled: ["Đã hủy", ""], skipped: ["Đã bỏ qua", ""],
  needs_password: ["Cần mật khẩu", "warn"], partial: ["Lỗi một phần", "warn"], ok: ["Sẵn sàng", "ok"], corrupt: ["Tệp hỏng", "err"],
  unsupported: ["Không hỗ trợ", "err"], mismatch: ["Sai phần mở rộng", "warn"], no_permission: ["Thiếu quyền đọc", "err"], not_ready: ["Chưa sẵn sàng", "warn"],
  missing: ["Không thấy tệp", "err"], ready: ["Sẵn sàng", "ok"], needs_component: ["Thiếu thành phần", "warn"], unverified: ["Chưa xác minh", "info"],
  unavailable: ["Không khả dụng", "err"], verified: ["Đã xác minh", "ok"]};
const pill = (text, kind = "") => `<span class="pill ${kind}">${esc(text)}</span>`;
const statusPill = (s) => { const [t, c] = STATUS[s] || [s, ""]; return pill(t, c); };
const ft = (f) => `<span class="ft ${esc(f || "")}">${esc(String(f || "?").toUpperCase().slice(0, 4))}</span>`;
const ph = (title, sub = "", acts = "") => `<div class="ph"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div>${acts ? `<div class="acts">${acts}</div>` : ""}</div>`;
const alertBox = (text, kind = "", icon) => `<div class="alert ${kind}">${ic(icon || {ok: "check", warn: "diamond", err: "alert"}[kind] || "info")}<div>${text}</div></div>`;
const opt = (v, l, cur) => `<option value="${esc(v)}" ${String(v) === String(cur ?? "") ? "selected" : ""}>${esc(l)}</option>`;
const fSelect = (k, label, options, value, hot = false) => `<label class="f"><span>${esc(label)}</span><select class="in ${hot ? "hot" : ""}" data-k="${k}">${options.map(o => Array.isArray(o) ? opt(o[0], o[1], value) : opt(o, o, value)).join("")}</select></label>`;
const fInput = (k, label, value = "", type = "text", extra = "") => `<label class="f"><span>${esc(label)}</span><input class="in" data-k="${k}" type="${type}" value="${esc(value ?? "")}" ${type === "number" ? 'step="any"' : ""} autocomplete="off" ${extra}></label>`;
const fCheck = (k, label, checked) => `<label class="chk"><input type="checkbox" data-k="${k}" ${checked ? "checked" : ""}> ${esc(label)}</label>`;
const fPath = (k, label, value, dirs = true) => `<label class="f"><span>${esc(label)}</span><div class="pathbox" data-path="${k}" data-dirs="${dirs ? 1 : 0}" tabindex="0" role="button" title="${esc(value || "")}"><div class="in" data-k="${k}" data-v="${esc(value || "")}">${esc(shortPath(value))}</div></div></label>`;
function readForm(el) {
  const o = {};
  $$("[data-k]", el).forEach(x => { const k = x.dataset.k;
    if (x.dataset.v !== undefined) o[k] = x.dataset.v;
    else if (x.type === "checkbox") o[k] = x.checked;
    else if (x.type === "number") o[k] = x.value === "" ? "" : Number(x.value);
    else if (x.dataset.t === "json") { try { o[k] = x.value.trim() ? JSON.parse(x.value) : null; } catch { o[k] = x.value; } }
    else if (x.dataset.t === "list") o[k] = x.value.split(",").map(s => s.trim()).filter(Boolean);
    else o[k] = x.value; });
  return o;
}
function bindPaths(el, onChange) {
  $$("[data-path]", el).forEach(b => { const go = async () => { const p = await pickOne({files: b.dataset.dirs !== "1", dirs: b.dataset.dirs === "1", title: b.dataset.dirs === "1" ? "Chọn thư mục" : "Chọn tệp"});
    if (!p) return; const box = $("[data-v]", b); box.dataset.v = p; box.textContent = shortPath(p); b.title = p; if (onChange) onChange(b.dataset.path, p); };
    b.onclick = go; b.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }; });
}

/* ------------------------------------------------------------------ hộp thoại */
function modal(title, bodyHtml, buttons = [{label: "Đóng"}], o = {}) {
  return new Promise(resolve => {
    const bg = document.createElement("div");
    bg.className = "mbg";
    bg.innerHTML = `<div class="modal ${o.size || ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2><button class="icon-btn plain" data-x aria-label="Đóng">${ic("x")}</button></header>
      <div class="body">${bodyHtml}</div>${buttons.length ? `<footer>${buttons.map((b, i) => `<button data-i="${i}" class="btn ${b.cls || ""}">${b.icon ? ic(b.icon) : ""}${esc(b.label)}</button>`).join("")}</footer>` : ""}</div>`;
    $("#modal-root").append(bg);
    const prev = document.activeElement;
    const close = (v) => { bg.remove(); if (prev && prev.focus) prev.focus(); resolve(v); };
    bg.addEventListener("mousedown", e => { if (e.target === bg) close(null); });
    $("[data-x]", bg).onclick = () => close(null);
    $$("footer button", bg).forEach(b => b.onclick = async () => { const btn = buttons[+b.dataset.i]; const v = btn.value ? await btn.value(bg, close) : btn.label; if (v !== false) close(v); });
    bg.addEventListener("keydown", e => { if (e.key === "Escape") close(null); });
    if (o.onOpen) o.onOpen(bg, close);
    setTimeout(() => { const f = $(".body input:not([type=checkbox]),.body select,.body textarea", bg) || $("footer .pri", bg) || $("button", bg); if (f) f.focus(); }, 30);
  });
}
const confirmBox = (title, msg, okLabel = "Đồng ý", danger = false) => modal(title, `<p>${msg}</p>`, [{label: "Hủy"}, {label: okLabel, cls: danger ? "danger" : "pri", value: () => true}]).then(v => v === true);
const promptBox = (title, label, value = "", type = "text") => modal(title, `<label class="f"><span>${esc(label)}</span><input id="pb" class="in" type="${type}" value="${esc(value)}" autocomplete="off"></label>`,
  [{label: "Hủy"}, {label: "OK", cls: "pri", value: (bg) => $("#pb", bg).value}], {onOpen: (bg, close) => $("#pb", bg).addEventListener("keydown", e => { if (e.key === "Enter") close($("#pb", bg).value); })});

/* Trình chọn tệp/thư mục trên máy (giữ đường dẫn thật → lưu cạnh nguồn, dựng lại cây). */
async function pickPaths({dirs = true, files = true, multi = true, title = "Chọn tệp hoặc thư mục trên máy", start = ""} = {}) {
  let cur = start || localStorage.getItem("taki.lastdir") || "";
  const chosen = new Set();
  return modal(title, `<div class="row" style="margin-bottom:10px;flex-wrap:nowrap"><select id="fs-roots" class="in" style="width:auto" aria-label="Ổ đĩa"></select><input id="fs-path" class="in mono" style="flex:1" aria-label="Đường dẫn"><button class="btn" id="fs-up">${ic("up")}Lên</button></div>
    <div class="fs-list" id="fs-list"></div><p class="small muted" style="margin:10px 0 0">Bấm để chọn, bấm đúp để mở thư mục.</p><div id="fs-chosen" class="small b" style="margin-top:4px"></div>`,
    [{label: "Hủy"}, ...(dirs ? [{label: "Chọn thư mục đang mở", icon: "folder", value: () => [cur]}] : []), {label: "Thêm mục đã chọn", cls: "pri", icon: "check", value: () => chosen.size ? [...chosen] : false}],
    {size: "xwide", onOpen: (bg) => {
      const load = async (p) => {
        const d = await guard(() => api("/fs/list?" + qs({path: p}))); if (!d) return;
        cur = d.path; localStorage.setItem("taki.lastdir", cur); $("#fs-path", bg).value = d.path;
        $("#fs-roots", bg).innerHTML = d.roots.map(r => `<option>${esc(r)}</option>`).join("");
        $("#fs-up", bg).onclick = () => d.parent && load(d.parent);
        $("#fs-list", bg).innerHTML = d.items.map(it => `<div data-p="${esc(it.path)}" data-d="${it.dir ? 1 : 0}" tabindex="0">${it.dir ? ic("folder") : ft(it.name.split(".").pop().toLowerCase())}<span style="flex:1">${esc(it.name)}</span><span class="muted small">${it.dir ? "" : fmtSize(it.size)}</span></div>`).join("") || `<div class="muted">Thư mục trống</div>`;
        $$("#fs-list [data-p]", bg).forEach(el => {
          const toggle = () => { const p2 = el.dataset.p, isDir = el.dataset.d === "1"; if ((isDir && !dirs) || (!isDir && !files)) return;
            if (!multi) { chosen.clear(); $$("#fs-list .sel", bg).forEach(x => x.classList.remove("sel")); }
            if (chosen.has(p2)) { chosen.delete(p2); el.classList.remove("sel"); } else { chosen.add(p2); el.classList.add("sel"); }
            $("#fs-chosen", bg).textContent = chosen.size ? `Đã chọn ${chosen.size} mục` : ""; };
          el.onclick = toggle; el.ondblclick = () => el.dataset.d === "1" && load(el.dataset.p);
          el.onkeydown = (e) => { if (e.key === " ") { e.preventDefault(); toggle(); } if (e.key === "Enter" && el.dataset.d === "1") load(el.dataset.p); };
        });
      };
      $("#fs-path", bg).addEventListener("keydown", e => e.key === "Enter" && load($("#fs-path", bg).value));
      $("#fs-roots", bg).onchange = (e) => load(e.target.value);
      load(cur);
    }});
}
async function pickOne(o) { const r = await pickPaths({multi: false, ...o}); return r && r[0]; }

/* ------------------------------------------------------------------ trạng thái chung */
const state = {status: null, caps: [], capIndex: {}, files: [], sel: null, passwords: {}, pipelines: [[]], scope: "all", perFile: {}, perGroup: {},
  output: null, presetId: null, combine: false, batchName: "", errorPolicy: "continue", page: 1, zoom: 100, gridView: false, pageSel: new Set()};
const GROUP_OF = {docx: "document", doc: "document", odt: "document", rtf: "document", txt: "document", md: "document", html: "document",
  xlsx: "sheet", xls: "sheet", ods: "sheet", csv: "sheet", tsv: "sheet", json: "sheet", pptx: "slide", ppt: "slide", odp: "slide",
  pdf: "pdf", png: "image", jpg: "image", tiff: "image", epub: "ebook"};
const FMT_LABEL = {docx: "Word", doc: "Word", odt: "ODT", rtf: "RTF", txt: "TXT", md: "Markdown", html: "HTML", xlsx: "Excel", xls: "Excel", ods: "ODS", csv: "CSV",
  tsv: "TSV", json: "JSON", pptx: "Slide", ppt: "Slide", odp: "Slide", pdf: "PDF", png: "Ảnh", jpg: "Ảnh", tiff: "Ảnh", epub: "EPUB"};

async function loadBase(force = false) {
  if (!state.status || force) {
    state.status = await api("/status");
    state.caps = await api("/capabilities");
    state.capIndex = Object.fromEntries(state.caps.map(c => [c.id, c]));
    if (!state.output) state.output = {mode: state.status.settings.default_output_mode, dir: state.status.settings.default_output_dir,
      template: state.status.settings.name_template, conflict: state.status.settings.conflict_policy, ascii_only: false};
  }
  return state.status;
}
const batchName = () => state.batchName || `Lô ${new Date().toLocaleDateString("vi-VN")}`;
const unitText = (f) => { const u = f.units || {}; if (["png", "jpg"].includes(f.format)) return `Ảnh tài liệu · ${fmtSize(f.size)}`;
  return `${u.count != null ? `${u.count} ${u.unit || ""}` : FMT_LABEL[f.format] || (f.format || "").toUpperCase()}${f.scanPages ? ` · ${f.scanPages} trang scan` : ""} · ${fmtSize(f.size)}`; };
const fileStatus = (f) => f.duplicate_of ? "dup" : (f.status === "needs_password" && state.passwords[f.path]) ? "ok" : f.status;

/* ------------------------------------------------------------------ nhập tệp */
async function addPaths(paths, extra = {}) {
  if (!paths || !paths.length) return 0;
  const r = await guard(() => api("/inspect", {method: "POST", body: {paths, passwords: state.passwords,
    exclude_dirs: state.output && state.output.mode !== "beside" ? [state.output.dir] : [], ...extra}}));
  if (!r) return 0;
  const have = new Set(state.files.map(f => f.path));
  let added = 0;
  for (const f of r.files) if (!have.has(f.path)) { state.files.push(f); added++; }
  state.lastAddSkipped = r.files.length - added;   // tệp đã có trong lô: báo cho người dùng thay vì bỏ qua im lặng
  if (!state.sel && state.files.length) state.sel = state.files[0].path;
  if (!state.pipelines[0].length) suggestPipeline();
  // đếm trang scan cho PDF (phục vụ nhãn “7 trang scan”)
  for (const f of state.files.filter(x => x.format === "pdf" && x.scanPages === undefined && x.status !== "needs_password")) {
    api("/pdf/classify", {method: "POST", body: {path: f.path}}).then(c => { f.pageKinds = c.pages; f.scanPages = c.pages.filter(p => p.type !== "text").length; }).catch(() => {});
  }
  return added;
}
async function uploadFiles(fileList) {
  const fd = new FormData(); const rels = [];
  for (const f of fileList) { fd.append("files", f, f.name); rels.push(f.webkitRelativePath || f._rel || f.name); }
  fd.append("relpaths", JSON.stringify(rels));
  const r = await guard(() => api("/upload", {method: "POST", body: fd}));
  if (!r) return 0;
  if (state.output.mode === "beside") state.output.mode = "mirror";
  return addPaths([r.root], {files: r.files});
}
async function readDropped(e) {
  const items = [...(e.dataTransfer.items || [])]; const out = [];
  const walk = (entry, path) => new Promise(res => {
    if (entry.isFile) entry.file(f => { f._rel = path + f.name; out.push(f); res(); });
    else if (entry.isDirectory) { const rd = entry.createReader(); const all = [];
      const next = () => rd.readEntries(async ents => { if (!ents.length) { for (const en of all) await walk(en, path + entry.name + "/"); res(); } else { all.push(...ents); next(); } }); next(); }
    else res();
  });
  if (items.length && items[0].webkitGetAsEntry) { for (const it of items) { const en = it.webkitGetAsEntry(); if (en) await walk(en, ""); } } else out.push(...e.dataTransfer.files);
  return out;
}
function bindDrop(el, after) {
  el.addEventListener("dragover", e => { e.preventDefault(); el.classList.add("over"); });
  el.addEventListener("dragleave", () => el.classList.remove("over"));
  el.addEventListener("drop", async e => { e.preventDefault(); el.classList.remove("over"); const fs = await readDropped(e); if (fs.length) { const n = await uploadFiles(fs); toast(addedMsg(n)); if (after) after(); } });
}
async function addFilesFlow(after = "#/batch") { const p = await pickPaths({title: "Thêm tệp"}); if (!p) return; const n = await addPaths(p); toast(addedMsg(n)); if (location.hash === after) render(); else location.hash = after; }

/* D07 · Mở PDF có mật khẩu (kèm trạng thái D07-incorrect) */
async function askPassword(path) {
  let wrong = false;
  const body = () => `<div class="li" style="padding:6px 12px 14px">${ft("pdf")}<div class="t"><b>${esc(base(path))}</b><small>PDF có mật khẩu</small></div></div>
    <label class="f" style="margin-top:14px"><span>Mật khẩu</span><input id="pw" class="in" type="password" placeholder="Nhập mật khẩu" autocomplete="off" aria-invalid="${wrong}"></label>
    <div id="pw-msg">${wrong ? alertBox("Mật khẩu không đúng. Kiểm tra lại hoặc bỏ tệp khỏi lô.", "err") : `<p class="muted" style="margin:0">Mật khẩu chỉ dùng trong phiên xử lý hiện tại.</p>`}</div>`;
  const r = await modal("Mở PDF có mật khẩu", `<div id="pwb">${body()}</div>`, [
    {label: "Bỏ tệp khỏi lô", icon: "x", value: () => "remove"},
    {label: "Mở tệp", cls: "pri", icon: "target", value: async (bg) => {
      const pw = $("#pw", bg).value; if (!pw) { $("#pw", bg).focus(); return false; }
      const c = await guard(() => api("/password/check", {method: "POST", body: {path, password: pw}}));
      if (c && c.ok) { state.passwords[path] = pw; const f = state.files.find(x => x.path === path); if (f) { f.status = "ok"; f.units = {unit: "trang", count: c.pages}; f.issues = []; } return "ok"; }
      wrong = true; $("#pwb", bg).innerHTML = body(); const i = $("#pw", bg); i.classList.add("hot"); i.focus(); return false; }}],
    {onOpen: (bg) => bg.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "pw") $("footer .pri", bg).click(); })});
  if (r === "remove") removeFile(path);
  return r === "ok";
}
/* Lô mới (BUG-1477): trước đây nút "Tạo lô" chỉ mở lại #/batch nên lô vừa chạy vẫn còn nguyên tệp + tên lô cũ. */
function newBatch() {
  Object.assign(state, {files: [], sel: null, pipelines: [[]], scope: "all", perFile: {}, perGroup: {}, presetId: null, combine: false,
    batchName: "", page: 1, pageSel: new Set(), batchStarted: false});
}
async function startNewBatch() {
  const n = state.files.length;
  if (n && !state.batchStarted && !(await confirmBox("Tạo lô mới", `Lô hiện tại có ${n} tệp chưa chạy. Bỏ các tệp này để tạo lô mới?`, "Tạo lô mới"))) return false;
  newBatch(); return true;
}
function clearFiles() { state.files = []; state.sel = null; state.perFile = {}; }
const addedMsg = (n) => `Đã thêm ${n} tệp vào lô${state.lastAddSkipped ? ` · ${state.lastAddSkipped} tệp đã có trong lô nên bỏ qua` : ""}`;
function removeFile(path) { state.files = state.files.filter(f => f.path !== path); delete state.perFile[path]; if (state.sel === path) state.sel = state.files[0] && state.files[0].path; }

/* ------------------------------------------------------------------ khung trang */
const NAV = [["CHUYỂN ĐỔI", [["home", "home", "Trang chủ", "#/"], ["batch", "batch", "Lô chuyển đổi", "#/batch"], ["pdf", "pdf", "Công cụ PDF", "#/pdf"],
  ["ocr", "ocr", "OCR & trích dữ liệu", "#/ocr"], ["history", "clock", "Lịch sử", "#/history"]]],
  ["QUẢN LÝ", [["presets", "grid", "Preset", "#/presets"], ["auto", "arrow", "Tự động hóa", "#/watch"], ["settings", "gear", "Cài đặt", "#/settings"]]]];
let currentLayout = "";
function page({nav = "", crumb = []} = {}) {
  const app = $("#app");
  if (currentLayout !== "shell") {
    currentLayout = "shell";
    app.innerHTML = `<div class="shell"><nav class="nav" aria-label="Điều hướng chính"><a class="brand" href="#/">${LOGO}<span>TAKI CONVERTER</span></a>
      ${NAV.map(([h, items]) => `<h6>${h}</h6>${items.map(([k, i, l, href]) => `<a class="item" data-nav="${k}" href="${href}">${ic(i)}<span>${l}</span></a>`).join("")}`).join("")}
      <div class="dev"><span class="av">TK</span><div><b>Thiết bị này</b><small>Xử lý tài liệu offline</small></div></div></nav>
      <div class="page"><header class="top"><div class="crumb" id="crumb"></div><span class="sp"></span><span class="local" title="Mọi xử lý chạy trên máy, không gửi tệp ra ngoài">Xử lý trên máy</span>
      <a class="btn pri" href="#/batch/new" style="height:40px">${ic("plus")}Tạo lô</a><a class="icon-btn plain" href="#/settings" aria-label="Cài đặt">${ic("gear")}</a></header>
      <main class="content" id="main" tabindex="-1"><div class="wrap" id="content"></div></main></div></div>`;
  }
  $$(".nav .item").forEach(a => a.classList.toggle("on", a.dataset.nav === nav));
  $("#crumb").innerHTML = ["TAKI CONVERTER", ...crumb].map((c, i, a) => i === a.length - 1 ? `<b>${esc(c)}</b>` : `<span>${esc(c)}</span><span class="sep">›</span>`).join("");
  const c = $("#content"); c.innerHTML = ""; $("#main").scrollTop = 0;
  document.title = (crumb[crumb.length - 1] || "Trang chủ") + " · TAKI CONVERTER";
  return c;
}
function bare() { currentLayout = "bare"; const app = $("#app"); app.innerHTML = ""; return app; }

/* ------------------------------------------------------------------ router */
const routes = {};
function route(name, fn) { routes[name] = fn; }
let pollTimer = null;
async function render() {
  clearInterval(pollTimer); clearTimeout(pollTimer);
  const parts = (location.hash || "#/").replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  const name = parts[0] || "home";
  try { await loadBase(); } catch (e) { bare().innerHTML = `<div class="content"><div class="card"><h2>Không kết nối được dịch vụ cục bộ</h2><p>${esc(e.message)}</p></div></div>`; return; }
  if (name === "home" && !state.status.settings.onboarding_done && !sessionStorage.getItem("taki.skipWelcome")) return routes.welcome();
  const fn = routes[name] || routes.home;
  try { await fn(...parts.slice(1)); } catch (e) { console.error(e); toast(e.message, true); }
}
window.addEventListener("hashchange", render);

/* ------------------------------------------------------------------ chạy lô (dùng chung) */
function suggestPipeline() {
  const fmts = [...new Set(state.files.map(f => f.format).filter(f => GROUP_OF[f]))];
  const pref = {docx: "office.doc_to_pdf", doc: "office.doc_to_pdf", odt: "office.doc_to_pdf", rtf: "office.doc_to_pdf", xlsx: "sheet.to_pdf", xls: "sheet.to_pdf",
    ods: "sheet.to_pdf", pptx: "slides.to_pdf", ppt: "slides.to_pdf", odp: "slides.to_pdf", csv: "data.to_xlsx", tsv: "data.to_xlsx", json: "data.to_xlsx",
    pdf: "pdf.to_docx", png: "images.to_pdf", jpg: "images.to_pdf", tiff: "images.to_pdf", md: "text.to_docx", html: "text.to_pdf", txt: "text.to_docx", epub: "epub.to_pdf"};
  const op = fmts.length === 1 ? pref[fmts[0]] : fmts.length ? "auto.to_pdf" : null;
  if (op && state.capIndex[op] && state.capIndex[op].status !== "needs_component") state.pipelines = [[{op, options: {}}]];
}
function buildConfig(extra = {}) {
  const perGroup = {};
  for (const [g, o] of Object.entries(state.perGroup)) if (Object.keys(o).length) perGroup[g] = o;
  return {pipelines: state.pipelines.filter(p => p.length), output: state.output, per_file: state.perFile, per_group: perGroup,
    error_policy: state.errorPolicy || "continue", max_retries: 1, combine: state.combine, ...extra};
}
const runnableFiles = () => state.files.filter(f => !f.duplicate_of).map(f => ({path: f.path, root: f.root, rel: f.rel}));

/* D42 · Trùng tên đầu ra */
async function conflictDialog(t) {
  const existing = t.planned.path_original || t.planned.path;
  const choices = [["suffix", "Thêm hậu tố"], ["skip", "Bỏ qua"], ["rename", "Đổi tên"], ["overwrite", "Ghi đè đầu ra"]];
  let pick = "suffix";
  const draw = (bg) => {
    $$("[data-c]", bg).forEach(b => b.className = "pill tab " + (b.dataset.c === pick ? "on" : ""));
    const nm = $("#cf-name", bg); nm.readOnly = pick !== "rename";
    nm.value = pick === "suffix" ? base(t.planned.path) : pick === "skip" ? "(không tạo đầu ra)" : pick === "overwrite" ? base(existing) : nm.value;
    $("footer .pri", bg).lastChild.textContent = {suffix: "Dùng tên đã thêm hậu tố", skip: "Bỏ qua tệp trùng", rename: "Dùng tên mới", overwrite: "Ghi đè sau khi kiểm định"}[pick];
  };
  return modal("Trùng tên đầu ra", `<div class="grid g2" style="margin-bottom:14px"><div class="card"><h2>Tệp đang có</h2><div class="li">${ft(t.planned.target)}<div class="t"><b>${esc(base(t.planned.conflict_with || t.planned.path))}</b><small>Đã có ở thư mục đích</small></div></div></div>
    <div class="card"><h2>Tệp mới</h2><div class="li">${ft(t.planned.target)}<div class="t"><b>${esc(base(t.inputs[0]))}</b><small>Đầu ra dự kiến · ${esc(t.meta.route)}</small></div></div></div></div>
    <div class="pills">${choices.map(([k, l]) => `<button class="pill tab" data-c="${k}">${l}</button>`).join("")}</div>
    <label class="f"><span>Tên dự kiến</span><input id="cf-name" class="in"></label>`,
    [{label: "Quay lại", icon: "chevl", value: () => null}, {label: "Dùng tên đã thêm hậu tố", cls: "pri", icon: "check", value: (bg) => ({policy: pick, name: $("#cf-name", bg).value})}],
    {size: "wide", onOpen: (bg) => { $$("[data-c]", bg).forEach(b => b.onclick = () => { pick = b.dataset.c; draw(bg); }); draw(bg); }});
}

// Preset chỉ ghi cho lô khi tuyến chuyển đổi vẫn đúng như lúc áp preset: trước đây state.presetId giữ mãi sau khi dùng
// một preset nên Lịch sử ghi "Đóng gói khóa học" cho cả các lô sau không dùng preset (BUG-1471).
// So theo chuỗi thao tác (op), không theo tuỳ chọn: chỉnh tuỳ chọn trong preset vẫn tính là dùng preset.
const pipeOps = (pipes) => JSON.stringify((pipes || []).map(p => (p || []).map(s => s.op)));
const activePresetId = () => state.presetId && state.presetPipes === pipeOps(state.pipelines) ? state.presetId : null;
async function startBatch({sample = false, extra = {}} = {}) {
  if (!state.pipelines.some(p => p.length)) { toast("Chọn định dạng đích trước", true); return; }
  let cfg = buildConfig({...(sample ? {sample: 1} : {}), ...extra});
  const p = await guard(() => api("/plan", {method: "POST", body: {files: runnableFiles(), config: cfg, passwords: state.passwords}}));
  if (!p) return;
  const lowSpace = p.tasks.find(t => (t.meta.checks || []).some(c => c.label === "Dung lượng trống" && !c.ok));
  if (lowSpace) { location.hash = "#/output"; toast("Thiếu dung lượng ở thư mục đích", true); return; }
  const conflicts = p.tasks.filter(t => t.planned.conflict && t.status === "queued");
  if (conflicts.length && state.output.conflict !== "overwrite" && !sessionStorage.getItem("taki.conflictOk")) {
    const r = await conflictDialog(conflicts[0]);
    if (!r) return;
    if (r.policy === "rename") { state.output = {...state.output, template: r.name.replace(/\.[^.]+$/, "") + "_{index:02}.{format}"}; }
    else state.output = {...state.output, conflict: r.policy};
    cfg = buildConfig({...(sample ? {sample: 1} : {}), ...extra});
  }
  let confirmOverwrite = false;
  if (state.output.conflict === "overwrite" && p.summary.overwrite) {
    confirmOverwrite = await confirmBox("Xác nhận ghi đè", `${p.summary.overwrite} đầu ra sẽ ghi đè tệp đã có. Bản mới được kiểm định trước khi thay thế.`, "Ghi đè", true);
    if (!confirmOverwrite) return;
  }
  if (!p.summary.runnable) { toast("Không có tác vụ nào chạy được. Xem Kiểm tra đầu vào.", true); location.hash = "#/inputs"; return; }
  const signed = p.tasks.some(t => (t.meta.reasons || []).some(r => /chữ ký số/.test(r)));
  if (signed && !(await signedDialog())) return;
  const r = await guard(() => api("/jobs", {method: "POST", body: {files: runnableFiles(), config: cfg, passwords: state.passwords,
    name: sample ? `Chạy thử · ${batchName()}` : batchName(), preset_id: activePresetId(), confirm_overwrite: confirmOverwrite}}));
  if (r && !sample) state.batchStarted = true;   // lô đã chạy: "Tạo lô" sau đó mở lô trống không cần hỏi
  if (r) location.hash = "#/job/" + r.id;
}
/* D22-signed · xác nhận khi PDF có chữ ký số */
function signedDialog() {
  return modal("PDF có chữ ký số", `${alertBox("Thay đổi tài liệu có thể ảnh hưởng hiệu lực chữ ký ở bản xuất. Bản gốc luôn được giữ nguyên.", "warn")}
    <p class="muted" style="margin:0">TAKI tạo bản xuất mới; chữ ký trong bản xuất có thể không còn hợp lệ.</p>`,
    [{label: "Mở lại bản gốc", icon: "ext", value: () => false}, {label: "Tạo bản xuất mới", cls: "pri", icon: "check", value: () => true}]).then(v => v === true);
}

/* ------------------------------------------------------------------ phím tắt, giao diện */
function applyTheme(t) {
  const theme = t || (state.status && state.status.settings.theme) || "system";
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") { e.preventDefault(); addFilesFlow(location.hash.startsWith("#/workspace") ? "#/workspace" : "#/batch"); }
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && location.hash.startsWith("#/workspace")) { e.preventDefault(); startBatch(); }
});
