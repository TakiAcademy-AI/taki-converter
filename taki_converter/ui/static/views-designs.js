/* Bộ 72 màn hình thiết kế (D01–D56 + 16 trạng thái): thư viện ảnh, xem chi tiết, liên kết sang màn hình thực tế. */
"use strict";

let DESIGNS = null;
async function loadDesigns() {
  if (!DESIGNS) { const r = await fetch("/static/designs/manifest.json"); DESIGNS = await r.json(); }
  return DESIGNS;
}
const ROUTE_VI = {"#/": "Trang chủ", "#/workspace": "Chuyển đổi lô", "#/pdf": "Công cụ PDF", "#/ocr": "OCR & rà soát", "#/tables": "Trích bảng",
  "#/jobs": "Hàng đợi & lịch sử", "#/presets": "Preset & quy trình", "#/archive": "PDF/A · EPUB · Metadata", "#/watch": "Thư mục theo dõi",
  "#/capabilities": "Năng lực", "#/settings": "Cài đặt"};
const imgSrc = (d) => "/static/" + d.image;

route("designs", async (main, id) => {
  const m = await loadDesigns();
  const f = state.designFilter || {q: "", feat: "", kind: ""};
  const feats = [...new Set(m.screens.flatMap(s => s.features))].sort();
  main.innerHTML = `<div class="row"><div><h1>Thiết kế màn hình</h1><p class="sub">Bộ ${m.screens.length} ảnh thiết kế: ${m.screens.filter(s => !s.is_state).length} màn hình chính D01–D56 và ${m.screens.filter(s => s.is_state).length} trạng thái. Bấm ảnh để xem lớn, đối chiếu và mở màn hình thật tương ứng.</p></div>
    <span class="spacer"></span><button id="d-ov">Ảnh tổng quan</button></div>
  <div class="card" style="margin-bottom:12px"><div class="row">
    <input id="d-q" placeholder="Tìm theo mã hoặc tên (vd D31, OCR, Excel)…" value="${esc(f.q)}" style="flex:1;width:auto" aria-label="Tìm thiết kế">
    <select id="d-feat" style="width:auto" aria-label="Lọc theo tính năng"><option value="">Mọi tính năng</option>${feats.map(x => `<option ${f.feat === x ? "selected" : ""}>${x}</option>`).join("")}</select>
    <select id="d-kind" style="width:auto" aria-label="Loại"><option value="">Chính + trạng thái</option><option value="main" ${f.kind === "main" ? "selected" : ""}>Chỉ màn hình chính</option><option value="state" ${f.kind === "state" ? "selected" : ""}>Chỉ trạng thái</option></select>
    <span class="small muted" id="d-count"></span></div></div>
  <div class="thumbs" id="d-grid" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr))"></div>`;
  const draw = () => {
    state.designFilter = {q: $("#d-q").value, feat: $("#d-feat").value, kind: $("#d-kind").value};
    const q = state.designFilter.q.trim().toLowerCase();
    const list = m.screens.filter(s => (!q || s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || s.state.toLowerCase().includes(q))
      && (!state.designFilter.feat || s.features.includes(state.designFilter.feat))
      && (!state.designFilter.kind || (state.designFilter.kind === "state") === s.is_state));
    $("#d-count").textContent = `${list.length} ảnh`;
    $("#d-grid").innerHTML = list.map(s => `<figure class="thumb" data-d="${esc(s.id)}" tabindex="0" role="button" aria-label="${esc(s.id + " " + s.name)}">
      <img loading="lazy" src="${imgSrc(s)}" alt="Thiết kế ${esc(s.id)}">
      <div class="cap" style="text-align:left"><b style="color:var(--text)">${esc(s.id)}</b> · ${esc(s.name)}${s.is_state ? ' <span class="badge info">trạng thái</span>' : ""}<br>${s.features.map(x => `<span class="badge">${x}</span>`).join(" ")}</div></figure>`).join("") || `<div class="empty">Không có ảnh phù hợp.</div>`;
    $$("#d-grid .thumb").forEach(t => { t.onclick = () => showDesign(t.dataset.d, list.map(x => x.id)); t.onkeydown = (e) => { if (e.key === "Enter") t.click(); }; });
  };
  $("#d-q").oninput = draw; $("#d-feat").onchange = draw; $("#d-kind").onchange = draw;
  $("#d-ov").onclick = () => modal("Tổng quan bộ màn hình", `<div class="viewer"><img src="/static/${m.overview}" alt="Tổng quan"></div>`, [{label: "Đóng"}], {wide: true});
  draw();
  if (id) showDesign(id, m.screens.map(x => x.id));
});

async function showDesign(id, order) {
  const m = await loadDesigns();
  order = order && order.length ? order : m.screens.map(x => x.id);
  let i = Math.max(0, order.indexOf(id));
  const body = () => {
    const s = m.screens.find(x => x.id === order[i]);
    const states = m.screens.filter(x => x.base === s.base && x.id !== s.id);
    return `<div class="row" style="margin-bottom:8px"><b>${esc(s.id)} · ${esc(s.name)}</b>${s.features.map(x => `<span class="badge">${x}</span>`).join("")}<span class="badge">${esc(s.size)}</span>
      <span class="spacer"></span><button class="small" data-nav-d="-1" aria-label="Ảnh trước">◀</button><span class="small muted">${i + 1}/${order.length}</span><button class="small" data-nav-d="1" aria-label="Ảnh sau">▶</button></div>
      ${s.is_state ? `<p class="small"><span class="badge info">Trạng thái</span> ${esc(s.state)}</p>` : ""}
      <div class="viewer"><img src="${imgSrc(s)}" alt="Thiết kế ${esc(s.id)}" style="max-height:66vh;object-fit:contain"></div>
      <div class="row small" style="margin-top:10px">
        ${s.route ? `<span>Màn hình thực tế: <a href="${s.route}" data-go>${esc(ROUTE_VI[s.route] || s.route)} →</a></span>` : `<span class="muted">Không có màn hình riêng: dùng lệnh <span class="mono">taki-converter</span> trong terminal (xem README).</span>`}
        <span class="spacer"></span>
        ${states.length ? `Trạng thái khác: ${states.map(x => `<a href="#" data-jump="${esc(x.id)}">${esc(x.id)}</a>`).join(" ")}` : ""}
        ${s.related.length ? ` · Liên quan: ${s.related.map(x => `<a href="#" data-jump="${esc(x)}">${esc(x)}</a>`).join(" ")}` : ""}</div>`;
  };
  modal("Thiết kế màn hình", `<div id="dz">${body()}</div>`, [{label: "Đóng"}], {wide: true, onOpen: (bg, close) => {
    const wire = () => {
      $$("[data-nav-d]", bg).forEach(b => b.onclick = () => { i = (i + +b.dataset.navD + order.length) % order.length; $("#dz", bg).innerHTML = body(); wire(); });
      $$("[data-jump]", bg).forEach(a => a.onclick = (e) => { e.preventDefault(); const j = order.indexOf(a.dataset.jump);
        if (j < 0) { order = m.screens.map(x => x.id); i = order.indexOf(a.dataset.jump); } else i = j; $("#dz", bg).innerHTML = body(); wire(); });
      const go = $("[data-go]", bg); if (go) go.onclick = () => close(null);
    };
    bg.addEventListener("keydown", (e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { i = (i + (e.key === "ArrowRight" ? 1 : -1) + order.length) % order.length; $("#dz", bg).innerHTML = body(); wire(); } });
    wire();
  }});
}

/* Nút nổi “Thiết kế Dxx” trên từng màn hình thật → mở ảnh thiết kế tương ứng. */
async function designChip(name) {
  const old = $("#design-chip"); if (old) old.remove();
  if (name === "designs") return;
  const m = await loadDesigns().catch(() => null);
  if (!m) return;
  const r = "#/" + (name === "home" ? "" : name);
  const list = m.screens.filter(s => s.route === r);
  if (!list.length) return;
  const b = document.createElement("button");
  b.id = "design-chip";
  b.className = "small";
  b.style.cssText = "margin:6px 8px;justify-content:center";
  b.title = `Xem ảnh thiết kế của màn hình này: ${list.map(s => s.id).join(", ")}`;
  b.innerHTML = `🖼 <span>Thiết kế (${list.length})</span>`;
  b.onclick = () => showDesign(list[0].id, list.map(s => s.id));
  $(".side-foot").before(b);
}
