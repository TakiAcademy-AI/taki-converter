"""OCR offline Việt/Anh bằng Tesseract; phiên rà soát & hiệu đính; PDF tìm kiếm được (F10)."""
from __future__ import annotations

import csv
import io
import json
import math
import os
import uuid
from pathlib import Path

from .base import ConvertError, Ctx, open_pdf, out, parse_pages, run_cmd


# ------------------------------------------------------------------ tiền xử lý
def estimate_skew(img) -> float:
    """Ước lượng góc nghiêng (độ) bằng phương sai hình chiếu ngang."""
    from PIL import Image, ImageOps
    g = ImageOps.grayscale(img)
    g.thumbnail((900, 900))
    bw = g.point(lambda v: 255 if v < 140 else 0)
    best, best_score = 0.0, -1.0
    for a10 in range(-50, 51, 5):
        a = a10 / 10
        r = bw.rotate(a, resample=Image.NEAREST, fillcolor=0)
        w, h = r.size
        data = r.tobytes()
        sums = [sum(data[y * w:(y + 1) * w]) for y in range(h)]
        mean = sum(sums) / h
        score = sum((s - mean) ** 2 for s in sums)
        if score > best_score:
            best, best_score = a, score
    return best


def preprocess(img, opts: dict) -> tuple:
    """Trả về (ảnh đã xử lý, transform) — transform dùng để ánh xạ tọa độ về ảnh gốc."""
    from PIL import ImageFilter, ImageOps
    W, H = img.size
    tf = {"rot90": 0, "angle": 0.0, "crop": (0, 0), "size": (W, H)}
    im = img.convert("RGB")
    rot = int(opts.get("rotate") or 0) % 360
    if rot:
        im = im.rotate(-rot, expand=True)
        tf["rot90"] = rot
    tf["size_r"] = im.size
    if opts.get("angle") not in (None, ""):          # góc chỉnh tay (độ), thay cho tự nhận
        a = float(opts["angle"])
        if abs(a) >= 0.05:
            im = im.rotate(a, expand=False, fillcolor="white")
            tf["angle"] = a
    elif opts.get("deskew"):
        a = estimate_skew(im)
        if abs(a) >= 0.3:
            im = im.rotate(a, expand=False, fillcolor="white")
            tf["angle"] = a
    g = ImageOps.grayscale(im)
    if opts.get("denoise"):
        g = g.filter(ImageFilter.MedianFilter(3))
    if opts.get("contrast"):
        g = ImageOps.autocontrast(g, cutoff=1)
    if opts.get("crop_border"):
        inv = ImageOps.invert(g.point(lambda v: 255 if v > 200 else v))
        box = inv.getbbox()
        if box:
            pad = 10
            box = (max(0, box[0] - pad), max(0, box[1] - pad), min(g.width, box[2] + pad), min(g.height, box[3] + pad))
            g = g.crop(box)
            tf["crop"] = (box[0], box[1])
    if opts.get("binarize"):
        g = g.point(lambda v: 255 if v > 160 else 0)
    return g, tf


def map_back(x: float, y: float, tf: dict) -> tuple[float, float]:
    x += tf["crop"][0]
    y += tf["crop"][1]
    if tf["angle"]:
        cw, ch = tf["size_r"]
        cx, cy = cw / 2, ch / 2
        a = math.radians(tf["angle"])  # PIL rotate(a) quay ngược chiều kim đồng hồ
        dx, dy = x - cx, y - cy
        x = cx + dx * math.cos(a) - dy * math.sin(a)
        y = cy + dx * math.sin(a) + dy * math.cos(a)
    r = tf["rot90"]
    W, H = tf["size"]
    if r == 90:
        x, y = y, H - x
    elif r == 180:
        x, y = W - x, H - y
    elif r == 270:
        x, y = W - y, x
    return x, y


def map_bbox(b, tf):
    pts = [map_back(b[0], b[1], tf), map_back(b[2], b[1], tf), map_back(b[0], b[3], tf), map_back(b[2], b[3], tf)]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return [min(xs), min(ys), max(xs), max(ys)]


# ------------------------------------------------------------------ tesseract
def tesseract_tsv(img, lang: str, psm: int = 3, timeout: int = 300) -> list[dict]:
    from ..core.engines import tessdata_for, tesseract_path
    tp = tesseract_path()
    if not tp:
        raise ConvertError("E_ENGINE_MISSING", "Chưa cài Tesseract OCR", "Cài Tesseract và gói ngôn ngữ vie/eng")
    td = tessdata_for(lang)
    if not td:
        raise ConvertError("E_OCR_LANG", f"Thiếu gói ngôn ngữ OCR: {lang}",
                           "Vào Cài đặt → Gói OCR để cài từ tệp .traineddata offline")
    import tempfile
    with tempfile.TemporaryDirectory(prefix="taki-ocr-") as d:
        p = Path(d) / "in.png"
        img.save(p)
        r = run_cmd([tp, str(p), "stdout", "-l", lang, "--psm", str(psm), "--tessdata-dir", td, "tsv"],
                    timeout=timeout, env={"OMP_THREAD_LIMIT": "1"})
    if r.returncode != 0:
        raise ConvertError("E_OCR", "Tesseract lỗi: " + r.stderr.decode("utf-8", "ignore")[-300:])
    rows = list(csv.DictReader(io.StringIO(r.stdout.decode("utf-8", "ignore")), delimiter="\t",
                               quoting=csv.QUOTE_NONE))
    words = []
    for row in rows:
        try:
            if row.get("level") != "5" or not (row.get("text") or "").strip():
                continue
            l, t, w, h = (int(row[k]) for k in ("left", "top", "width", "height"))
            words.append({"text": row["text"], "bbox": [l, t, l + w, t + h], "conf": float(row["conf"]),
                          "key": (int(row["block_num"]), int(row["par_num"]), int(row["line_num"]))})
        except (KeyError, ValueError, TypeError):
            continue
    return words


def words_to_lines(words: list[dict], tf: dict, page_no: int) -> list[dict]:
    lines: dict[tuple, list] = {}
    for w in words:
        lines.setdefault(w["key"], []).append(w)
    res = []
    for i, (key, ws) in enumerate(sorted(lines.items(), key=lambda kv: kv[0]), 1):
        ws.sort(key=lambda w: w["bbox"][0])
        x0 = min(w["bbox"][0] for w in ws)
        y0 = min(w["bbox"][1] for w in ws)
        x1 = max(w["bbox"][2] for w in ws)
        y1 = max(w["bbox"][3] for w in ws)
        conf = sum(w["conf"] for w in ws) / len(ws)
        text = " ".join(w["text"] for w in ws)
        res.append({"id": f"p{page_no}-l{i}", "block": key[0], "par": key[1], "bbox": map_bbox([x0, y0, x1, y1], tf),
                    "text": text, "conf": round(conf, 1), "corrected": None,
                    "flagged": conf < 70 or any(c in text for c in "�"),
                    "words": [{"text": w["text"], "conf": w["conf"], "bbox": map_bbox(w["bbox"], tf)} for w in ws]})
    return res


# ------------------------------------------------------------------ nguồn trang
def page_images(src: Path, ctx: Ctx, pages_spec: str | None, dpi: int):
    """Sinh (số trang 1-based, PIL ảnh, kích thước trang pt, loại trang) cho PDF hoặc ảnh."""
    from PIL import Image
    fmt = src.suffix.lower().lstrip(".")
    if fmt == "pdf":
        import pymupdf
        from .pdf_convert import classify_page
        doc = open_pdf(src, ctx)
        sel = parse_pages(pages_spec, doc.page_count)
        for p in sel:
            page = doc[p]
            pix = page.get_pixmap(matrix=pymupdf.Matrix(dpi / 72, dpi / 72))
            im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            yield p + 1, im, (page.rect.width, page.rect.height), classify_page(page)["type"]
        doc.close()
    else:
        from .images import iter_frames
        frames = list(iter_frames([src], ctx))
        sel = parse_pages(pages_spec, len(frames))
        for i in sel:
            _, im = frames[i]
            yield i + 1, im, None, "scan"


# ------------------------------------------------------------------ phiên OCR
def sessions_dir() -> Path:
    from ..core.config import app_data_dir
    d = app_data_dir() / "sessions"
    d.mkdir(exist_ok=True)
    return d


def load_session(sid: str) -> dict:
    p = sessions_dir() / f"{sid}.json"
    if not p.exists():
        raise ConvertError("E_SESSION", "Không tìm thấy phiên OCR")
    return json.loads(p.read_text("utf-8"))


def save_session(s: dict):
    p = sessions_dir() / f"{s['id']}.json"
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(s, ensure_ascii=False), "utf-8")
    os.replace(tmp, p)


def run_ocr_session(src: Path, opts: dict, ctx: Ctx, sid: str | None = None, new_id: str | None = None) -> dict:
    """Chạy OCR (chỉ các trang được chọn) và lưu dữ liệu nhận dạng gốc trong phiên."""
    lang = opts.get("lang") or ctx.settings.get("ocr_lang", "vie+eng")
    dpi = int(opts.get("dpi") or ctx.settings.get("ocr_dpi", 300))
    s = load_session(sid) if sid else {"id": new_id or uuid.uuid4().hex[:12], "source": str(src), "lang": lang, "dpi": dpi,
                                        "options": {k: v for k, v in opts.items() if not k.startswith("_")},
                                        "pages": {}}
    img_dir = sessions_dir() / s["id"]
    img_dir.mkdir(exist_ok=True)
    items = list(page_images(src, ctx, opts.get("pages"), dpi))
    for k, (pno, im, size_pt, ptype) in enumerate(items, 1):
        if ptype == "text" and opts.get("skip_text_pages", True):
            s["pages"][str(pno)] = {"page": pno, "skipped": True, "type": ptype, "lines": []}
            ctx.progress(k, len(items), f"Trang {pno} có chữ — bỏ qua OCR")
            continue
        proc, tf = preprocess(im, opts)
        words = tesseract_tsv(proc, lang, int(opts.get("psm", 3)))
        lines = words_to_lines(words, tf, pno)
        prev = im.copy()
        prev.thumbnail((1400, 1400))
        prev_scale = prev.width / im.width
        prev.save(img_dir / f"p{pno}.png")
        pproc = proc.copy()
        pproc.thumbnail((1400, 1400))
        pproc.save(img_dir / f"p{pno}_proc.png")
        s["pages"][str(pno)] = {"page": pno, "type": ptype, "width": im.width, "height": im.height,
                                "size_pt": size_pt, "preview_scale": prev_scale, "transform": tf, "lines": lines,
                                "mean_conf": round(sum(l["conf"] for l in lines) / len(lines), 1) if lines else None}
        ctx.progress(k, len(items), f"OCR trang {pno}")
    save_session(s)
    return s


def rerun_region(sid: str, page: int, rect: list[float] | None, opts: dict, ctx: Ctx) -> dict:
    """Chạy lại OCR cho cả trang hoặc một vùng (tọa độ ảnh gốc)."""
    s = load_session(sid)
    src = Path(s["source"])
    o = {**s.get("options", {}), **opts, "pages": str(page)}
    pno, im, size_pt, ptype = next(iter(page_images(src, ctx, str(page), s["dpi"])))
    pg = s["pages"].get(str(page)) or {"page": page, "lines": []}
    lang = opts.get("lang") or s["lang"]
    if rect:
        x0, y0, x1, y1 = (int(v) for v in rect)
        crop = im.crop((x0, y0, x1, y1))
        proc, tf = preprocess(crop, {**o, "crop_border": False, "deskew": False})
        lines = words_to_lines(tesseract_tsv(proc, lang, int(opts.get("psm", 6))), tf, page)
        for ln in lines:
            ln["bbox"] = [ln["bbox"][0] + x0, ln["bbox"][1] + y0, ln["bbox"][2] + x0, ln["bbox"][3] + y0]
            ln["id"] = f"p{page}-r{uuid.uuid4().hex[:6]}"
        keep = [l for l in pg["lines"] if not _inside(l["bbox"], rect)]
        pg["lines"] = sorted(keep + lines, key=lambda l: (l["bbox"][1], l["bbox"][0]))
    else:
        proc, tf = preprocess(im, o)
        pg.update({"lines": words_to_lines(tesseract_tsv(proc, lang, int(o.get("psm", 3))), tf, page),
                   "skipped": False, "width": im.width, "height": im.height, "size_pt": size_pt, "type": ptype})
    s["pages"][str(page)] = pg
    save_session(s)
    return pg


def _inside(b, r):
    cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
    return r[0] <= cx <= r[2] and r[1] <= cy <= r[3]


def line_text(l: dict) -> str:
    return l["corrected"] if l.get("corrected") is not None else l["text"]


# ------------------------------------------------------------------ xuất
def _add_text_layer(page, lines: list[dict], img_w: int, img_h: int, fontfile: str | None):
    import pymupdf
    sx = page.rect.width / img_w if page.rotation in (0, 180) else page.rect.height / img_w
    sy = page.rect.height / img_h if page.rotation in (0, 180) else page.rect.width / img_h
    fa = {"fontfile": fontfile, "fontname": "ocrfont"} if fontfile else {"fontname": "helv"}
    font = pymupdf.Font(fontfile=fontfile) if fontfile else pymupdf.Font("helv")
    for l in lines:
        t = line_text(l)
        if not t.strip():
            continue
        x0, y0, x1, y1 = l["bbox"]
        r = pymupdf.Rect(x0 * sx, y0 * sy, x1 * sx, y1 * sy) * page.derotation_matrix
        h = max(r.height, 2)
        fs = h * 0.85
        tl = font.text_length(t, fontsize=fs) or 1
        stretch = max(r.width / tl, 0.05)
        pt = pymupdf.Point(r.x0, r.y1 - h * 0.18)
        page.insert_text(pt, t, fontsize=fs, render_mode=3, morph=(pt, pymupdf.Matrix(stretch, 1)), **fa)


def export_session(s: dict, out_dir: Path, target: str, ctx: Ctx, stem: str | None = None) -> list[dict]:
    import pymupdf
    from ..core.engines import find_font
    src = Path(s["source"])
    stem = stem or src.stem
    pages = sorted((p for p in s["pages"].values()), key=lambda p: p["page"])
    if target == "txt":
        parts = []
        for p in pages:
            if p.get("skipped"):
                parts.append(f"----- Trang {p['page']} (có sẵn lớp chữ) -----\n" + _orig_text(src, p["page"], ctx))
            else:
                parts.append(f"----- Trang {p['page']} -----\n" + _join_lines(p["lines"]))
        dst = out_dir / f"{stem}.txt"
        dst.write_text("\n\f".join(parts), "utf-8")
        return [out(dst, "txt")]
    if target == "docx":
        from docx import Document
        from docx.enum.text import WD_BREAK
        d = Document()
        for i, p in enumerate(pages):
            text = _orig_text(src, p["page"], ctx) if p.get("skipped") else _join_lines(p["lines"])
            for para in text.split("\n\n"):
                if para.strip():
                    d.add_paragraph(para.replace("\n", " "))
            if i < len(pages) - 1:
                d.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
        dst = out_dir / f"{stem}.docx"
        d.save(str(dst))
        ctx.warn("DOCX dựng lại từ OCR: bố cục được đơn giản hóa thành đoạn văn", kind="layout", severity="info")
        return [out(dst, "docx")]
    if target == "md":
        from .text import front_matter
        parts = [front_matter(src, {"ocr_lang": s["lang"]})]
        for p in pages:
            text = _orig_text(src, p["page"], ctx) if p.get("skipped") else _join_lines(p["lines"])
            parts.append(f"<!-- trang: {p['page']} -->\n\n{text}\n")
        dst = out_dir / f"{stem}.md"
        dst.write_text("\n".join(parts), "utf-8")
        return [out(dst, "md")]
    # PDF tìm kiếm được: giữ ảnh gốc, thêm lớp chữ ẩn đúng trang
    font = find_font(ctx.settings.get("fallback_font", "DejaVu Sans"))
    fmt = src.suffix.lower().lstrip(".")
    if fmt == "pdf":
        doc = open_pdf(src, ctx)
        wanted = [p["page"] - 1 for p in pages]
        if s.get("options", {}).get("pages") and opts_only_selected(s):
            doc.select(wanted)
            index = {pg: i for i, pg in enumerate(wanted)}
        else:
            index = {pg: pg for pg in wanted}
    else:
        from .images import iter_frames
        doc = pymupdf.open()
        frames = list(iter_frames([src], ctx))
        index = {}
        for p in pages:
            _, im = frames[p["page"] - 1]
            buf = io.BytesIO()
            im.save(buf, "JPEG", quality=88)
            dpi = float((im.info.get("dpi") or (300,))[0] or 300)
            pg = doc.new_page(width=im.width * 72 / dpi, height=im.height * 72 / dpi)
            pg.insert_image(pg.rect, stream=buf.getvalue())
            index[p["page"] - 1] = doc.page_count - 1
    for p in pages:
        if p.get("skipped"):
            continue
        page = doc[index[p["page"] - 1]]
        _add_text_layer(page, p["lines"], p["width"], p["height"], font)
    if not font:
        ctx.warn("Không tìm thấy font Unicode — dấu tiếng Việt trong lớp chữ có thể sai", kind="font")
    dst = out_dir / f"{stem}.pdf"
    doc.save(str(dst), garbage=3, deflate=True)
    doc.close()
    return [out(dst, "pdf", searchable=True)]


def opts_only_selected(s: dict) -> bool:
    return bool(s.get("options", {}).get("only_selected_output", False))


def _join_lines(lines: list[dict]) -> str:
    out_lines, prev = [], None
    for l in sorted(lines, key=lambda l: (l.get("block", 0), l.get("par", 0), l["bbox"][1])):
        key = (l.get("block"), l.get("par"))
        if prev is not None and key != prev:
            out_lines.append("")
        out_lines.append(line_text(l))
        prev = key
    return "\n".join(out_lines)


def _orig_text(src: Path, page: int, ctx: Ctx) -> str:
    if src.suffix.lower() != ".pdf":
        return ""
    doc = open_pdf(src, ctx)
    t = doc[page - 1].get_text("text", sort=True)
    doc.close()
    return t


def ocr_pdf(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    """Op dùng trong hàng đợi: OCR rồi xuất PDF tìm kiếm được / TXT / DOCX / MD."""
    src = Path(inputs[0])
    target = opts.get("_target", "pdf")
    if opts.get("session_id"):
        s = load_session(opts["session_id"])
    else:
        s = run_ocr_session(src, opts, ctx)
    res = export_session(s, out_dir, target, ctx)
    confs = [p.get("mean_conf") for p in s["pages"].values() if p.get("mean_conf") is not None]
    low = [p["page"] for p in s["pages"].values() if p.get("mean_conf") is not None and p["mean_conf"] < 70]
    if low:
        ctx.warn(f"Độ tin cậy OCR thấp ở trang {', '.join(map(str, sorted(low)))} — nên rà soát", kind="ocr_conf",
                 pages=sorted(low))
    skipped = [p["page"] for p in s["pages"].values() if p.get("skipped")]
    if skipped:
        ctx.warn(f"Trang {', '.join(map(str, sorted(skipped)))} đã có lớp chữ — không OCR", kind="ocr_skip",
                 severity="info")
    res[0]["ocr_session"] = s["id"]
    res[0]["mean_conf"] = round(sum(confs) / len(confs), 1) if confs else None
    return res


def install_language_pack(file_path: str) -> dict:
    """Cài gói .traineddata từ tệp offline vào thư mục gói của ứng dụng, kèm kiểm mẫu."""
    from ..core.config import app_data_dir
    from ..core.engines import refresh_engines
    p = Path(file_path)
    if p.suffix != ".traineddata" or not p.exists():
        raise ConvertError("E_OCR_PACK", "Cần tệp .traineddata hợp lệ")
    data = p.read_bytes()
    if len(data) < 10000:
        raise ConvertError("E_OCR_PACK", "Tệp gói ngôn ngữ quá nhỏ — có thể hỏng")
    dst = app_data_dir() / "ocr-packs" / p.name
    dst.write_bytes(data)
    refresh_engines()
    return {"code": p.stem, "path": str(dst), "size": len(data), "test": test_language(p.stem)}


def test_language(code: str) -> dict:
    """Kiểm mẫu: dựng ảnh chữ và OCR lại."""
    from PIL import Image, ImageDraw, ImageFont
    from ..core.engines import find_font
    sample = {"vie": "Cộng hòa xã hội chủ nghĩa Việt Nam", "eng": "The quick brown fox"}.get(code, "Sample 123")
    img = Image.new("RGB", (1400, 140), "white")
    f = find_font()
    font = ImageFont.truetype(f, 54) if f else ImageFont.load_default()
    ImageDraw.Draw(img).text((20, 30), sample, fill="black", font=font)
    try:
        words = tesseract_tsv(img, code, 7)
        got = " ".join(w["text"] for w in words)
        ok = sum(1 for a, b in zip(got, sample) if a == b) / max(len(sample), 1) > 0.6
        return {"ok": ok, "expected": sample, "got": got}
    except ConvertError as e:
        return {"ok": False, "error": e.message}
