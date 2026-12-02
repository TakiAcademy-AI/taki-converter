"""PDF → DOCX/TXT/HTML/Markdown/PNG/JPG; phân loại trang (F07)."""
from __future__ import annotations

import html as _html
import shutil
from pathlib import Path

from .base import ConvertError, Ctx, open_pdf, out, parse_pages
from .text import front_matter


def classify_page(page) -> dict:
    """text | scan | mixed | blank, kèm số ký tự và tỷ lệ phủ ảnh."""
    text = page.get_text("text") or ""
    chars = len("".join(text.split()))
    area = abs(page.rect) or 1
    cover = 0.0
    try:
        for info in page.get_image_info():
            r = page.rect & __import__("pymupdf").Rect(info["bbox"])
            cover += abs(r) / area
    except Exception:  # noqa: BLE001
        pass
    cover = min(cover, 1.0)
    drawings = 0
    try:
        drawings = len(page.get_drawings()) if chars < 5 and cover < 0.05 else 0
    except Exception:  # noqa: BLE001
        pass
    if chars < 5 and cover < 0.05 and drawings < 3:
        kind = "blank"
    elif chars < 20 and cover >= 0.4:
        kind = "scan"
    elif cover >= 0.4 and chars >= 20:
        kind = "mixed"
    else:
        kind = "text"
    return {"type": kind, "chars": chars, "image_cover": round(cover, 2)}


def classify_pdf(path: Path, password: str | None = None) -> list[dict]:
    ctx = Ctx(passwords={str(path): password} if password else {})
    doc = open_pdf(path, ctx)
    res = [{"page": i + 1, **classify_page(doc[i])} for i in range(doc.page_count)]
    doc.close()
    return res


def _warn_scans(doc, sel, ctx: Ctx):
    scans = [p + 1 for p in sel if classify_page(doc[p])["type"] == "scan"]
    if scans:
        ctx.warn(f"Trang {', '.join(map(str, scans[:20]))} chỉ có ảnh — nên chạy OCR để lấy chữ", kind="needs_ocr",
                 predicted=True, pages=scans)
    return scans


def _blocks(page):
    d = page.get_text("dict", sort=True)
    for b in d["blocks"]:
        if b.get("type") == 0:
            spans = [s for ln in b["lines"] for s in ln["spans"] if s["text"].strip()]
            if not spans:
                continue
            size = max(s["size"] for s in spans)
            bold = any("bold" in s["font"].lower() or (s["flags"] & 16) for s in spans)
            text = "\n".join("".join(s["text"] for s in ln["spans"]) for ln in b["lines"]).strip()
            yield {"type": "text", "bbox": b["bbox"], "size": size, "bold": bold, "text": text}
        elif b.get("type") == 1:
            yield {"type": "image", "bbox": b["bbox"], "ext": b.get("ext", "png"), "image": b.get("image")}


def _body_size(doc, sel) -> float:
    from collections import Counter
    c = Counter()
    for p in sel[:30]:
        for b in _blocks(doc[p]):
            if b["type"] == "text":
                c[round(b["size"])] += len(b["text"])
    return c.most_common(1)[0][0] if c else 11


def _heading_level(b, body) -> int:
    if b["type"] != "text" or len(b["text"]) > 200 or "\n" in b["text"].strip():
        return 0
    if b["size"] >= body * 1.6:
        return 1
    if b["size"] >= body * 1.3:
        return 2
    if b["size"] >= body * 1.12 or (b["bold"] and len(b["text"]) < 90 and b["size"] >= body):
        return 3
    return 0


def _detect_columns(page) -> bool:
    blocks = [b for b in page.get_text("blocks") if b[6] == 0 and len(b[4].strip()) > 40]
    if len(blocks) < 4:
        return False
    mid = page.rect.width / 2
    left = [b for b in blocks if b[2] < mid + 10]
    right = [b for b in blocks if b[0] > mid - 10]
    return len(left) >= 2 and len(right) >= 2


def pdf_to_text(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    target = opts.get("_target", "txt")
    doc = open_pdf(src, ctx)
    sel = parse_pages(opts.get("pages"), doc.page_count)
    _warn_scans(doc, sel, ctx)
    page_breaks = opts.get("page_breaks", True)
    body = _body_size(doc, sel)
    assets = out_dir / f"{src.stem}_assets"
    extract_images = opts.get("extract_images", target != "txt")
    img_n = 0
    parts: list[str] = []
    for k, p in enumerate(sel, 1):
        page = doc[p]
        if _detect_columns(page):
            ctx.warn("Trang có nhiều cột — kiểm tra thứ tự đọc", kind="reading_order", page=p + 1)
        if target == "txt":
            txt = page.get_text("text", sort=True)
            parts.append((f"\n----- Trang {p + 1} -----\n" if page_breaks else "") + txt.rstrip() + "\n")
            if page_breaks:
                parts.append("\f")
        else:
            chunk = []
            if target == "md":
                chunk.append(f"\n<!-- trang: {p + 1} -->\n" if page_breaks else "")
            else:
                chunk.append(f'<section class="page" id="trang-{p + 1}" data-page="{p + 1}">')
            for b in _blocks(page):
                if b["type"] == "image":
                    if not extract_images or not b.get("image"):
                        continue
                    assets.mkdir(exist_ok=True)
                    img_n += 1
                    name = f"trang{p + 1:03d}_anh{img_n:03d}.{b['ext']}"
                    (assets / name).write_bytes(b["image"])
                    rel = f"{assets.name}/{name}"
                    chunk.append(f"![ảnh trang {p + 1}]({rel})\n" if target == "md"
                                 else f'<img src="{rel}" alt="ảnh trang {p + 1}">')
                    continue
                lvl = _heading_level(b, body)
                t = b["text"]
                if target == "md":
                    t1 = " ".join(t.split())
                    chunk.append(("#" * lvl + " " + t1) if lvl else t.replace("\n", " "))
                    chunk.append("")
                else:
                    e = _html.escape(t).replace("\n", " ")
                    chunk.append(f"<h{lvl}>{e}</h{lvl}>" if lvl else f"<p>{e}</p>")
            for link in page.get_links():
                if link.get("uri"):
                    u = link["uri"]
                    chunk.append(f"<{u}>\n" if target == "md" else f'<p class="link"><a href="{_html.escape(u)}">{_html.escape(u)}</a></p>')
            if target == "html":
                chunk.append("</section>")
            parts.append("\n".join(chunk))
        ctx.progress(k, len(sel), f"Trang {p + 1}")
    doc.close()
    dst = out_dir / f"{src.stem}.{target}"
    if target == "txt":
        dst.write_text("".join(parts).rstrip("\f"), "utf-8")
    elif target == "md":
        fm = front_matter(src, {"pages": opts.get("pages") or "all"}) if opts.get("source_header", True) else ""
        dst.write_text(fm + "\n".join(parts).strip() + "\n", "utf-8")
    else:
        css = ("body{font-family:system-ui,sans-serif;max-width:860px;margin:2rem auto;line-height:1.55}"
               ".page{border-bottom:1px dashed #bbb;padding:1rem 0}img{max-width:100%}")
        dst.write_text(f'<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>{_html.escape(src.stem)}'
                       f'</title><meta name="source" content="{_html.escape(src.name)}"><style>{css}</style></head><body>'
                       + "\n".join(parts) + "</body></html>", "utf-8")
    res = [out(dst, target)]
    if assets.exists():
        res.append(out(assets, "dir"))
    return res


def pdf_to_images(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    from .office import render_pdf_pages
    src = Path(inputs[0])
    return render_pdf_pages(src, out_dir, src.stem, opts.get("_target", "png"), opts, ctx)


def pdf_to_docx(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    mode = opts.get("mode", "layout")   # layout | edit
    doc = open_pdf(src, ctx)
    sel = parse_pages(opts.get("pages"), doc.page_count)
    _warn_scans(doc, sel, ctx)
    # cảnh báo dự báo: cột, bảng, font
    from .office import has_font
    fonts_warned = set()
    for p in sel:
        page = doc[p]
        if _detect_columns(page):
            ctx.warn("Trang có nhiều cột — cần rà bố cục", kind="columns", page=p + 1, predicted=True)
        try:
            if page.find_tables().tables:
                ctx.warn("Trang có bảng — cần rà ranh giới ô", kind="table", page=p + 1, predicted=True)
        except Exception:  # noqa: BLE001
            pass
        for f in page.get_fonts():
            base = f[3].split("+")[-1]
            if base and f[1] in ("n/a", "") and not has_font(base) and base not in fonts_warned:
                fonts_warned.add(base)
                ctx.warn(f"Font “{base}” không có trên máy — sẽ dùng font thay thế", kind="font", page=p + 1,
                         predicted=True)
    dst = out_dir / f"{src.stem}.docx"
    if mode == "layout":
        work = src
        if doc.needs_pass or doc.is_encrypted or len(sel) != doc.page_count:
            work = ctx.tmp(".pdf")
            doc.select(sel)
            doc.save(str(work))
        doc.close()
        try:
            from pdf2docx import Converter
        except ImportError as e:
            raise ConvertError("E_ENGINE_MISSING", "Thiếu pdf2docx cho chế độ Giữ bố cục",
                               "Chọn chế độ Ưu tiên chỉnh sửa hoặc cài pdf2docx") from e
        import logging
        logging.getLogger().setLevel(logging.ERROR)
        cv = Converter(str(work))
        try:
            cv.convert(str(dst), multi_processing=False)
        finally:
            cv.close()
        return [out(dst, "docx")]
    # chế độ ưu tiên chỉnh sửa: dòng chảy văn bản, heading, bảng
    from docx import Document
    from docx.enum.text import WD_BREAK
    d = Document()
    body = _body_size(doc, sel)
    for k, p in enumerate(sel, 1):
        page = doc[p]
        tables = []
        try:
            tables = page.find_tables().tables
        except Exception:  # noqa: BLE001
            pass
        tboxes = [__import__("pymupdf").Rect(t.bbox) for t in tables]
        items = []
        for b in _blocks(page):
            r = __import__("pymupdf").Rect(b["bbox"])
            if any(r.intersects(tb) for tb in tboxes):
                continue
            items.append((b["bbox"][1], "block", b))
        for t, tb in zip(tables, tboxes):
            items.append((tb.y0, "table", t))
        items.sort(key=lambda x: x[0])
        for _, kind, obj in items:
            if kind == "table":
                data = obj.extract()
                if not data:
                    continue
                ncol = max(len(r) for r in data)
                tbl = d.add_table(rows=len(data), cols=ncol)
                tbl.style = "Table Grid"
                for i, row in enumerate(data):
                    for j, v in enumerate(row):
                        tbl.cell(i, j).text = "" if v is None else str(v)
                continue
            b = obj
            if b["type"] == "image":
                if b.get("image"):
                    import io
                    try:
                        from docx.shared import Inches
                        w = min(6.0, (b["bbox"][2] - b["bbox"][0]) / 72)
                        d.add_picture(io.BytesIO(b["image"]), width=Inches(max(w, 0.5)))
                    except Exception:  # noqa: BLE001
                        ctx.warn("Bỏ qua ảnh không đọc được", kind="image", page=p + 1)
                continue
            lvl = _heading_level(b, body)
            if lvl:
                d.add_heading(" ".join(b["text"].split()), level=lvl)
            else:
                d.add_paragraph(b["text"].replace("\n", " "))
        if k < len(sel):
            d.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
        ctx.progress(k, len(sel), f"Trang {p + 1}")
    doc.close()
    d.save(str(dst))
    ctx.warn("Chế độ Ưu tiên chỉnh sửa: vị trí tuyệt đối và cột được chuyển thành dòng chảy văn bản",
             kind="layout", severity="info")
    return [out(dst, "docx")]
