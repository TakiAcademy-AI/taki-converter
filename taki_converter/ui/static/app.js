/* TAKI CONVERTER — giao diện desktop (vanilla JS, không cần build). */
"use strict";
const TOKEN = document.body.dataset.token;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fmtSize = (n) => n == null || n === "" ? "" : n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB";
const fmtTime = (t) => t ? new Date(t * 1000).toLocaleString("vi-VN") : "";
const base = (p) => String(p || "").split(/[\\/]/).pop();
const qs = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
const STATUS = {queued: ["Chờ", ""], running: ["Đang xử lý", "run"], verifying: ["Đang kiểm định", "run"], committing: ["Đang ghi", "run"],
  done: ["Hoàn tất", "ok"], warning: ["Có cảnh báo", "warn"], error: ["Lỗi", "err"], cancelled: ["Đã hủy", ""], skipped: ["Đã bỏ qua", ""],
  needs_password: ["Cần mật khẩu", "warn"], partial: ["Lỗi một phần", "warn"], ok: ["Hợp lệ", "ok"], corrupt: ["Hỏng", "err"],
  unsupported: ["Không hỗ trợ", "err"], mismatch: ["Sai định dạng", "warn"], no_permission: ["Thiếu quyền", "err"], not_ready: ["Chưa sẵn sàng", "warn"],
  missing: ["Không thấy tệp", "err"], ready: ["Sẵn sàng", "ok"], needs_component: ["Cần thành phần", "warn"], unverified: ["Chưa xác minh", "info"], unavailable: ["Không khả dụng", "err"]};
const badge = (s) => { const [t, c] = STATUS[s] || [s, ""]; return `<span class="badge ${c}">${esc(t)}</span>`; };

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
function toast(msg, err = false, ms = 4200) { const t = document.createElement("div"); t.className = "toast" + (err ? " err" : ""); t.textContent = msg; $("#toasts").append(t); setTimeout(() => t.remove(), ms); }
async function guard(fn) { try { return await fn(); } catch (e) { toast((e.data && e.data.hint) ? `${e.message} — ${e.data.hint}` : e.message, true, 7000); console.error(e); } }

/* ------------------------------------------------------------------ modal */
function modal(title, bodyHtml, buttons = [{label: "Đóng"}], opts = {}) {
  return new Promise(resolve => {
    const root = $("#modal-root");
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}" style="${opts.wide ? "width:min(1100px,96vw)" : ""}">
      <header><h2>${esc(title)}</h2><button class="ghost" data-x aria-label="Đóng">✕</button></header>
      <div class="body">${bodyHtml}</div><footer>${buttons.map((b, i) => `<button data-i="${i}" class="${b.cls || ""}">${esc(b.label)}</button>`).join("")}</footer></div>`;
    root.append(bg);
    const prevFocus = document.activeElement;
    const close = (v) => { bg.remove(); if (prevFocus && prevFocus.focus) prevFocus.focus(); resolve(v); };
    bg.addEventListener("click", e => { if (e.target === bg) close(null); });
    $("[data-x]", bg).onclick = () => close(null);
    $$("footer button", bg).forEach(b => b.onclick = async () => { const btn = buttons[+b.dataset.i]; const v = btn.value ? await btn.value(bg) : btn.label; if (v !== false) close(v); });
    bg.addEventListener("keydown", e => { if (e.key === "Escape") close(null); });
    if (opts.onOpen) opts.onOpen(bg, close);
    setTimeout(() => { const f = $(".body input,.body select,.body textarea", bg) || $("button.primary", bg) || $("button", bg); if (f) f.focus(); }, 30);
  });
}
const confirmBox = (title, msg, okLabel = "Đồng ý", danger = false) => modal(title, `<p>${msg}</p>`, [{label: "Hủy"}, {label: okLabel, cls: danger ? "danger" : "primary", value: () => true}]).then(v => v === true);
async function promptBox(title, label, type = "text", value = "") {
  return modal(title, `<label class="f"><span>${esc(label)}</span><input id="pb" type="${type}" value="${esc(value)}" autocomplete="off"></label>`,
    [{label: "Hủy"}, {label: "OK", cls: "primary", value: (bg) => $("#pb", bg).value}],
    {onOpen: (bg, close) => $("#pb", bg).addEventListener("keydown", e => { if (e.key === "Enter") close($("#pb", bg).value); })});
}

/* Trình chọn tệp/thư mục trên máy (đường dẫn thật → lưu cạnh nguồn, dựng lại cây thư mục). */
async function pickPaths({dirs = true, files = true, multi = true, title = "Chọn tệp hoặc thư mục trên máy", start = ""} = {}) {
  let cur = start || localStorage.getItem("taki.lastdir") || "";
  const chosen = new Set();
  return modal(title, `<div class="row" style="margin-bottom:8px"><select id="fs-roots" style="width:auto" aria-label="Ổ đĩa"></select><input id="fs-path" class="mono" style="flex:1;width:auto" aria-label="Đường dẫn"><button id="fs-go">Mở</button><button id="fs-up">↑ Lên</button></div>
    <div class="fs-list" id="fs-list"></div><p class="small muted">Bấm để chọn, bấm đúp để mở thư mục.${dirs ? " Có thể chọn cả thư mục (thêm toàn bộ thư mục con)." : ""}</p><div id="fs-chosen" class="small"></div>`,
    [{label: "Hủy"}, ...(dirs ? [{label: "Chọn thư mục đang mở", value: () => [cur]}] : []), {label: "Thêm mục đã chọn", cls: "primary", value: () => chosen.size ? [...chosen] : false}],
    {wide: true, onOpen: (bg) => {
      const load = async (p) => {
        const d = await guard(() => api("/fs/list?" + qs({path: p})));
        if (!d) return;
        cur = d.path; localStorage.setItem("taki.lastdir", cur);
        $("#fs-path", bg).value = d.path;
        $("#fs-roots", bg).innerHTML = d.roots.map(r => `<option ${d.path.startsWith(r) ? "" : ""}>${esc(r)}</option>`).join("");
        $("#fs-up", bg).onclick = () => d.parent && load(d.parent);
        $("#fs-list", bg).innerHTML = d.items.map(it => `<div data-p="${esc(it.path)}" data-d="${it.dir ? 1 : 0}" tabindex="0"><span>${it.dir ? "📁" : "📄"}</span><span style="flex:1">${esc(it.name)}</span><span class="muted small">${it.dir ? "" : fmtSize(it.size)}</span></div>`).join("") || `<div class="muted">Thư mục trống</div>`;
        $$("#fs-list [data-p]", bg).forEach(el => {
          const toggle = () => { const p = el.dataset.p; const isDir = el.dataset.d === "1"; if ((isDir && !dirs) || (!isDir && !files)) return;
            if (!multi) { chosen.clear(); $$("#fs-list .sel", bg).forEach(x => x.classList.remove("sel")); }
            if (chosen.has(p)) { chosen.delete(p); el.classList.remove("sel"); } else { chosen.add(p); el.classList.add("sel"); }
            $("#fs-chosen", bg).textContent = chosen.size ? `Đã chọn ${chosen.size} mục` : ""; };
          el.onclick = toggle;
          el.ondblclick = () => el.dataset.d === "1" && load(el.dataset.p);
          el.onkeydown = (e) => { if (e.key === " ") { e.preventDefault(); toggle(); } if (e.key === "Enter" && el.dataset.d === "1") load(el.dataset.p); };
        });
      };
      $("#fs-go", bg).onclick = () => load($("#fs-path", bg).value);
      $("#fs-path", bg).addEventListener("keydown", e => e.key === "Enter" && load($("#fs-path", bg).value));
      $("#fs-roots", bg).onchange = (e) => load(e.target.value);
      load(cur);
    }});
}
async function pickOne(opts) { const r = await pickPaths({multi: false, ...opts}); return r && r[0]; }

/* ------------------------------------------------------------------ trạng thái chung */
const state = {status: null, caps: [], capIndex: {}, files: [], sel: null, passwords: {}, pipelines: [[]], scope: "all", perFile: {}, perGroup: {},
  output: null, presetId: null, combine: false, lastPlan: null, previewTab: "pages", toolOp: null, pageSel: new Set()};
const GROUP_OF = {docx: "document", doc: "document", odt: "document", rtf: "document", txt: "document", md: "document", html: "document",
  xlsx: "sheet", xls: "sheet", ods: "sheet", csv: "sheet", tsv: "sheet", json: "sheet", pptx: "slide", ppt: "slide", odp: "slide",
  pdf: "pdf", png: "image", jpg: "image", tiff: "image", epub: "ebook"};
const GROUP_VI = {document: "Văn bản", sheet: "Bảng tính & dữ liệu", slide: "Slide", pdf: "PDF", image: "Ảnh", ebook: "EPUB", auto: "Tổng hợp",
  ocr: "OCR", table: "Trích bảng", pdftool: "Công cụ PDF", archive: "Lưu trữ PDF/A"};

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

/* ------------------------------------------------------------------ nhập tệp */
async function addPaths(paths, extra = {}) {
  if (!paths || !paths.length) return;
  const r = await guard(() => api("/inspect", {method: "POST", body: {paths, passwords: state.passwords,
    exclude_dirs: state.output && state.output.mode !== "beside" ? [state.output.dir] : [], ...extra}}));
  if (!r) return;
  const have = new Set(state.files.map(f => f.path));
  let added = 0;
  for (const f of r.files) if (!have.has(f.path)) { state.files.push(f); added++; }
  if (!state.sel && state.files.length) state.sel = state.files[0].path;
  const sk = r.skipped.filter(s => !/lọc/.test(s.reason));
  toast(`Đã thêm ${added} tệp` + (sk.length ? ` · bỏ qua ${sk.length} mục (${[...new Set(sk.map(s => s.reason))].slice(0, 2).join("; ")})` : ""));
  if (!state.pipelines[0].length) suggestPipeline();
}
async function uploadFiles(fileList) {
  const fd = new FormData();
  const rels = [];
  for (const f of fileList) { fd.append("files", f, f.name); rels.push(f.webkitRelativePath || f._rel || f.name); }
  fd.append("relpaths", JSON.stringify(rels));
  const r = await guard(() => api("/upload", {method: "POST", body: fd}));
  if (!r) return;
  toast("Tệp kéo thả được sao chép vào vùng làm việc của ứng dụng; đầu ra mặc định lưu vào thư mục đã chọn.");
  if (state.output.mode === "beside") state.output.mode = "mirror";
  await addPaths([r.root], {files: r.files});
}
async function readDropped(e) {
  const items = [...(e.dataTransfer.items || [])];
  const out = [];
  const walk = (entry, path) => new Promise(res => {
    if (entry.isFile) entry.file(f => { f._rel = path + f.name; out.push(f); res(); });
    else if (entry.isDirectory) { const rd = entry.createReader(); const all = [];
      const next = () => rd.readEntries(async ents => { if (!ents.length) { for (const en of all) await walk(en, path + entry.name + "/"); res(); } else { all.push(...ents); next(); } });
      next(); } else res();
  });
  if (items.length && items[0].webkitGetAsEntry) { for (const it of items) { const en = it.webkitGetAsEntry(); if (en) await walk(en, ""); } }
  else out.push(...e.dataTransfer.files);
  return out;
}
function bindDrop(el) {
  el.addEventListener("dragover", e => { e.preventDefault(); el.classList.add("over"); });
  el.addEventListener("dragleave", () => el.classList.remove("over"));
  el.addEventListener("drop", async e => { e.preventDefault(); el.classList.remove("over"); const fs = await readDropped(e); if (fs.length) { await uploadFiles(fs); if (location.hash !== "#/workspace") location.hash = "#/workspace"; else render(); } });
}

/* ------------------------------------------------------------------ router */
const routes = {};
function route(name, fn) { routes[name] = fn; }
let pollTimer = null;
async function render() {
  clearInterval(pollTimer);
  const [, name = "", arg] = (location.hash || "#/").split("/");
  $$(".sidebar a").forEach(a => a.classList.toggle("active", a.dataset.nav === (name || "home")));
  const main = $("#main");
  try { await loadBase(); } catch (e) { main.innerHTML = `<div class="card"><h2>Không kết nối được dịch vụ cục bộ</h2><p>${esc(e.message)}</p></div>`; return; }
  const fn = routes[name || "home"] || routes.home;
  await fn(main, arg ? decodeURIComponent(arg) : undefined);
  if (typeof designChip === "function") designChip(routes[name] ? name : "home");
}
window.addEventListener("hashchange", render);

/* ------------------------------------------------------------------ tiện ích hiển thị */
function fmtTag(f) { return `<span class="fmt ${esc(f || "")}">${esc((f || "?").toUpperCase())}</span>`; }
function opOptions(opId) { return (state.capIndex[opId] || {}).options || []; }
function optionField(f, val, prefix = "") {
  const id = `${prefix}${f.key}`;
  const v = val === undefined ? f.default : val;
  const help = f.help ? `<small class="muted">${esc(f.help)}</small>` : "";
  if (f.type === "bool") return `<label class="check"><input type="checkbox" data-k="${f.key}" id="${id}" ${v ? "checked" : ""}> ${esc(f.label)}</label>`;
  if (f.type === "select") return `<label class="f"><span>${esc(f.label)}</span><select data-k="${f.key}" id="${id}">${f.choices.map(c => `<option value="${esc(c)}" ${String(c) === String(v ?? "") ? "selected" : ""}>${esc(LABELS[c] || (c === "" ? "(giữ như nguồn)" : c))}</option>`).join("")}</select>${help}</label>`;
  if (f.type === "textarea") return `<label class="f"><span>${esc(f.label)}</span><textarea data-k="${f.key}" id="${id}">${esc(v || "")}</textarea></label>`;
  if (f.type === "json" || f.type === "list") return `<label class="f"><span>${esc(f.label)}${f.type === "list" ? " (phân tách bằng dấu phẩy)" : ""}</span><input data-k="${f.key}" data-t="${f.type}" id="${id}" class="mono" value="${esc(f.type === "list" ? (v || []).join(", ") : JSON.stringify(v ?? (f.default ?? {})))}"></label>`;
  if (f.type === "path") return `<label class="f"><span>${esc(f.label)}</span><div class="row"><input data-k="${f.key}" id="${id}" value="${esc(v || "")}" style="flex:1;width:auto"><button type="button" data-pick="${id}">…</button></div></label>`;
  const t = f.type === "number" ? "number" : f.type === "password" ? "password" : f.type === "color" ? "color" : "text";
  return `<label class="f"><span>${esc(f.label)}</span><input type="${t}" data-k="${f.key}" id="${id}" value="${esc(v ?? "")}" ${t === "number" ? 'step="any"' : ""} autocomplete="off"></label>`;
}
const LABELS = {layout: "Giữ bố cục", edit: "Ưu tiên chỉnh sửa", computed: "Giá trị đã tính", formulas: "Biểu thức dạng chữ", escape: "Giữ dạng chữ (an toàn)", raw: "Xuất thô có chủ đích",
  separate: "Tách thư mục assets", embed: "Nhúng vào tệp", none: "Bỏ ảnh", image: "Theo ảnh", paper: "Theo khổ giấy", fit: "Vừa trang", fill: "Cắt lấp đầy",
  auto: "Tự động", portrait: "Dọc", landscape: "Ngang", ranges: "Theo khoảng trang", every: "Mỗi N trang", bookmarks: "Theo bookmark", odd_even: "Trang lẻ/chẵn",
  email: "Email", screen: "Màn hình", print: "Bản in", index: "Theo chỉ số [0]", join: "Nối bằng ;", json: "Giữ JSON", transparent: "Trong suốt",
  "vie+eng": "Việt + Anh", vie: "Tiếng Việt", eng: "Tiếng Anh", vi: "Việt Nam (1.234,5 · dd/mm/yyyy)", en: "Quốc tế (1,234.5)",
  center: "Giữa", "top-left": "Trên trái", "top-center": "Trên giữa", "top-right": "Trên phải", "bottom-left": "Dưới trái", "bottom-center": "Dưới giữa", "bottom-right": "Dưới phải"};
function readOptions(container) {
  const o = {};
  $$("[data-k]", container).forEach(el => {
    const k = el.dataset.k;
    if (el.type === "checkbox") o[k] = el.checked;
    else if (el.dataset.t === "json") { try { o[k] = el.value.trim() ? JSON.parse(el.value) : null; } catch { o[k] = el.value; } }
    else if (el.dataset.t === "list") o[k] = el.value.split(",").map(s => s.trim()).filter(Boolean);
    else if (el.type === "number") o[k] = el.value === "" ? "" : Number(el.value);
    else o[k] = el.value;
  });
  return o;
}
function bindPickers(container) {
  $$("[data-pick]", container).forEach(b => b.onclick = async () => { const p = await pickOne({dirs: false}); if (p) $("#" + b.dataset.pick, container).value = p; });
}
function progressBar(t) {
  if (["running", "verifying", "committing"].includes(t.status) && !t.progress_total) return `<div class="progress indet" title="Đang chờ engine — chưa đo được tiến độ"><i></i></div>`;
  const pct = t.progress_total ? Math.round(100 * t.progress_done / t.progress_total) : (["done", "warning"].includes(t.status) ? 100 : 0);
  return `<div class="progress" title="${pct}% (đo được)"><i style="width:${pct}%"></i></div>`;
}
function warnList(ws, limit = 50) {
  if (!ws || !ws.length) return "";
  return `<ul class="warnlist small">${ws.slice(0, limit).map(w => `<li><span class="badge ${w.severity === "info" ? "info" : "warn"}">${esc(w.phase || "")}</span> ${w.page ? `<b>Trang ${w.page}:</b> ` : ""}${esc(w.message)}${w.step ? ` <span class="muted">(${esc(w.step)})</span>` : ""}</li>`).join("")}</ul>`;
}
