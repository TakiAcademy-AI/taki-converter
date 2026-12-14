"""Gộp/tách/tổ chức trang, nén, watermark, đánh số, mật khẩu, che thông tin, metadata, trích xuất (F08, F09, F11, F16)."""
from __future__ import annotations

import io
import json
import re
import shutil
from pathlib import Path

from .base import ConvertError, Ctx, open_pdf, out, parse_pages, safe_stem, soffice_convert


def _font_args(ctx: Ctx) -> dict:
    from ..core.engines import find_font
    f = find_font(ctx.settings.get("fallback_font", "DejaVu Sans"))
    return {"fontfile": f, "fontname": "takifont"} if f else {"fontname": "helv"}


def _signed_warn(doc, ctx: Ctx):
    try:
        if doc.get_sigflags() > 0:
            ctx.warn("PDF có chữ ký số — thao tác này làm thay đổi tệp và có thể làm mất hiệu lực chữ ký",
                     kind="signature", severity="warning", predicted=True)
    except Exception:  # noqa: BLE001
        pass


def _save(doc, dst: Path, garbage: int = 3):
    doc.save(str(dst), garbage=garbage, deflate=True)


# ------------------------------------------------------------------ gộp
def to_pdf_any(src: Path, ctx: Ctx) -> Path:
    fmt = src.suffix.lower().lstrip(".")
    if fmt == "pdf":
        return src
    if fmt in ("png", "jpg", "jpeg", "tif", "tiff"):
        from .images import images_to_pdf
        return Path(images_to_pdf([src], ctx.tmp(), {"page_mode": "paper", "paper": "A4", "_out_stem": src.stem},
                                  ctx)[0]["path"])
    if fmt in ("md", "txt", "html", "htm"):
        from .text import text_to_pdf
        return Path(text_to_pdf([src], ctx.tmp(), {}, ctx)[0]["path"])
    return soffice_convert(src, ctx.tmp(), "pdf")


def merge(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    import pymupdf
    paths = [Path(p) for p in inputs]
    result = pymupdf.open()
    toc: list[list] = []
    groups = opts.get("groups") or []     # [{"title": "Chương 1", "files": ["a.pdf", "b.docx"]}]
    group_of = {f: g["title"] for g in groups for f in g.get("files", [])}
    current_group = None
    bookmarks = opts.get("bookmarks", True)
    for k, p in enumerate(paths, 1):
        pdf = to_pdf_any(p, ctx)
        doc = open_pdf(pdf, ctx)
        _signed_warn(doc, ctx)
        start = result.page_count
        sel = opts.get("pages", {}).get(p.name) if isinstance(opts.get("pages"), dict) else None
        if sel:
            doc.select(parse_pages(sel, doc.page_count))
        old_toc = doc.get_toc(simple=False) if opts.get("keep_bookmarks", True) else []
        result.insert_pdf(doc)
        g = group_of.get(p.name)
        base_lvl = 1
        if g:
            if g != current_group:
                toc.append([1, g, start + 1])
                current_group = g
            base_lvl = 2
        if bookmarks:
            toc.append([base_lvl, p.stem, start + 1])
        kept = lost = 0
        for item in old_toc:
            lvl, title, pg = item[0], item[1], item[2]
            if pg and pg > 0:
                toc.append([lvl + base_lvl if bookmarks else lvl + base_lvl - 1, title, start + pg])
                kept += 1
            else:
                lost += 1
        if lost:
            ctx.warn(f"{lost} bookmark của {p.name} không xác định được đích — đã bỏ", kind="bookmark")
        doc.close()
        ctx.progress(k, len(paths), p.name)
    # chuẩn hóa cấp TOC (pymupdf yêu cầu cấp tăng tối đa 1)
    fixed, prev = [], 0
    for lvl, title, pg in toc:
        lvl = max(1, min(lvl, prev + 1))
        fixed.append([lvl, title, pg])
        prev = lvl
    if fixed:
        result.set_toc(fixed)
    name = safe_stem(opts.get("output_name") or f"{paths[0].stem}_gop")
    dst = out_dir / f"{name}.pdf"
    _save(result, dst)
    n = result.page_count
    result.close()
    return [out(dst, "pdf", units=n, bookmarks=len(fixed))]


# ------------------------------------------------------------------ tách
def split(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    import pymupdf
    src = Path(inputs[0])
    doc = open_pdf(src, ctx)
    n = doc.page_count
    mode = opts.get("mode", "ranges")   # ranges | every | bookmarks | odd_even
    chunks: list[tuple[str, list[int]]] = []
    if mode == "every":
        step = max(1, int(opts.get("every") or 1))
        for i in range(0, n, step):
            chunks.append((f"{src.stem}_trang{i + 1:03d}-{min(i + step, n):03d}", list(range(i, min(i + step, n)))))
    elif mode == "bookmarks":
        level = int(opts.get("level") or 1)
        toc = [t for t in doc.get_toc() if t[0] == level and t[2] > 0]
        if not toc:
            raise ConvertError("E_NO_BOOKMARK", f"PDF không có bookmark cấp {level} để tách")
        for i, (_, title, pg) in enumerate(toc):
            end = toc[i + 1][2] - 1 if i + 1 < len(toc) else n
            chunks.append((f"{i + 1:02d}_{safe_stem(title)}", list(range(pg - 1, max(pg, end)))))
        if toc[0][2] > 1:
            chunks.insert(0, ("00_phan-dau", list(range(0, toc[0][2] - 1))))
    elif mode == "odd_even":
        chunks = [(f"{src.stem}_trang-le", list(range(0, n, 2))), (f"{src.stem}_trang-chan", list(range(1, n, 2)))]
    else:
        spec = str(opts.get("ranges") or "")
        if not spec:
            raise ConvertError("E_OPTIONS", "Cần nhập khoảng trang, ví dụ 1-3;4-6")
        for i, part in enumerate(re.split(r"[;\n]", spec), 1):
            if part.strip():
                chunks.append((f"{src.stem}_phan{i:02d}", parse_pages(part, n)))
    res = []
    tpl = opts.get("name_template")
    for k, (name, pages) in enumerate(chunks, 1):
        if not pages:
            continue
        if tpl:
            import re as _re
            title = name.split("_", 1)[1] if mode == "bookmarks" and "_" in name else name
            # Theo bookmark, {name} là tên chương (như bảng xem trước của màn Tách), không phải tên tệp gốc
            base_name = title if mode == "bookmarks" else src.stem
            name = _re.sub(r"\{index(?::0?(\d+))?\}", lambda m: str(k).zfill(int(m.group(1) or 1)), tpl)
            name = name.replace("{name}", base_name).replace("{title}", title).replace("{from}", str(pages[0] + 1)).replace("{to}", str(pages[-1] + 1))
            name = name[:-4] if name.lower().endswith(".pdf") else name
        part = pymupdf.open()
        for pno in pages:
            part.insert_pdf(doc, from_page=pno, to_page=pno)
        dst = out_dir / f"{safe_stem(name)}.pdf"
        _save(part, dst)
        part.close()
        res.append(out(dst, "pdf", pages=[p + 1 for p in pages], units=len(pages)))
        ctx.progress(k, len(chunks), name)
    doc.close()
    return res


# ------------------------------------------------------------------ tổ chức trang
def organize(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    doc = open_pdf(src, ctx)
    _signed_warn(doc, ctx)
    for step in opts.get("operations") or []:
        op = step.get("op")
        n = doc.page_count
        if op == "delete":
            doc.delete_pages(sorted(set(parse_pages(step.get("pages"), n))))
        elif op == "extract" or op == "keep":
            doc.select(parse_pages(step.get("pages"), n))
        elif op == "rotate":
            for p in parse_pages(step.get("pages"), n):
                doc[p].set_rotation((doc[p].rotation + int(step.get("angle", 90))) % 360)
        elif op == "reverse":
            doc.select(list(range(n - 1, -1, -1)))
        elif op == "move" or op == "reorder":
            order = [int(x) - 1 for x in step.get("order", [])]
            if sorted(order) != list(range(n)):
                raise ConvertError("E_OPTIONS", "Thứ tự trang phải chứa đủ mỗi trang một lần")
            doc.select(order)
        elif op == "compose":   # dựng lại toàn bộ: [{"src": 3, "rot": 90}, {"blank": true}, ...]
            import pymupdf
            new = pymupdf.open()
            ref = doc[0].rect if n else pymupdf.Rect(0, 0, 595, 842)
            for item in step.get("pages") or []:
                if item.get("blank"):
                    new.new_page(width=ref.width, height=ref.height)
                    continue
                src_no = int(item["src"]) - 1
                if not 0 <= src_no < n:
                    raise ConvertError("E_PAGE_RANGE", f"Trang {src_no + 1} không tồn tại")
                new.insert_pdf(doc, from_page=src_no, to_page=src_no)
                if item.get("rot"):
                    pg = new[new.page_count - 1]
                    pg.set_rotation((pg.rotation + int(item["rot"])) % 360)
                ref = doc[src_no].rect
            if new.page_count == 0:
                raise ConvertError("E_OPTIONS", "Không còn trang nào sau khi tổ chức")
            doc.close()
            doc = new
        elif op == "insert_blank":
            after = int(step.get("after", n))
            ref = doc[min(max(after - 1, 0), n - 1)].rect if n else None
            doc.new_page(pno=after, width=ref.width if ref else 595, height=ref.height if ref else 842)
        else:
            raise ConvertError("E_OPTIONS", f"Thao tác trang không hỗ trợ: {op}")
    dst = out_dir / f"{src.stem}.pdf"
    _save(doc, dst)
    n = doc.page_count
    doc.close()
    return [out(dst, "pdf", units=n)]


def rotate(inputs, out_dir, opts, ctx):
    return organize(inputs, out_dir, {"operations": [{"op": "rotate", "pages": opts.get("pages"),
                                                      "angle": opts.get("angle", 90)}]}, ctx)


# ------------------------------------------------------------------ nén
GS_PRESETS = {"screen": ("/screen", 72), "email": ("/ebook", 120), "print": ("/printer", 300), "prepress": ("/prepress", 300)}


def _gs_compress(src: Path, dst: Path, preset: str, dpi: int | None, password: str | None = None):
    from ..core.engines import gs_path
    gs = gs_path()
    if not gs:
        return False
    from .base import run_cmd
    setting, default_dpi = GS_PRESETS.get(preset, GS_PRESETS["email"])
    d = int(dpi or default_dpi)
    cmd = [gs, "-sDEVICE=pdfwrite", "-dCompatibilityLevel=1.6", f"-dPDFSETTINGS={setting}", "-dNOPAUSE", "-dBATCH",
           "-dQUIET", "-dSAFER", "-dDetectDuplicateImages=true", "-dCompressFonts=true",
           "-dDownsampleColorImages=true", "-dDownsampleGrayImages=true", "-dDownsampleMonoImages=true",
           f"-dColorImageResolution={d}", f"-dGrayImageResolution={d}", f"-dMonoImageResolution={max(d, 150)}",
           "-dColorImageDownsampleThreshold=1.0", "-dGrayImageDownsampleThreshold=1.0"]
    if password:
        cmd.append(f"-sPDFPassword={password}")
    cmd += [f"-sOutputFile={dst}", str(src)]
    r = run_cmd(cmd, timeout=900)
    return r.returncode == 0 and dst.exists() and dst.stat().st_size > 0


def _mupdf_compress(src: Path, dst: Path, dpi: int, quality: int, ctx: Ctx):
    doc = open_pdf(src, ctx)
    try:
        doc.rewrite_images(dpi_threshold=dpi + 10, dpi_target=dpi, quality=quality, lossy=True, lossless=True,
                           bitonal=True, color=True, gray=True, set_to_gray=False)
    except (AttributeError, TypeError):
        pass
    try:
        doc.subset_fonts()
    except Exception:  # noqa: BLE001
        pass
    doc.save(str(dst), garbage=4, deflate=True, deflate_images=True, deflate_fonts=True, clean=True, use_objstms=1)
    doc.close()


def compress(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    before = src.stat().st_size
    preset = opts.get("preset", "email")
    target_kb = float(opts.get("target_kb") or 0)
    pw = ctx.password_for(src)
    dst = out_dir / f"{src.stem}.pdf"
    tmpd = ctx.tmp()
    attempts = []
    dpis = [int(opts.get("dpi") or GS_PRESETS.get(preset, ("", 120))[1])]
    if target_kb:
        dpis = [200, 150, 120, 96, 72, 50, 36]
    best = None
    for i, dpi in enumerate(dpis):
        cand = tmpd / f"c{i}.pdf"
        ok = _gs_compress(src, cand, "screen" if dpi <= 72 else preset, dpi, pw)
        engine = "ghostscript"
        if not ok:
            _mupdf_compress(src, cand, dpi, 60 if dpi <= 96 else 80, ctx)
            engine = "pymupdf"
        size = cand.stat().st_size
        attempts.append({"dpi": dpi, "size": size, "engine": engine})
        if best is None or size < best[1]:
            best = (cand, size, dpi, engine)
        if not target_kb or size <= target_kb * 1024:
            if target_kb:
                best = (cand, size, dpi, engine)
            break
        ctx.progress(i + 1, len(dpis), f"Thử {dpi} dpi")
    cand, size, dpi, engine = best
    if size >= before:
        shutil.copy2(src, dst)
        size = before
        ctx.warn("Không giảm được dung lượng — giữ nguyên nội dung gốc", kind="compress")
    else:
        shutil.move(str(cand), dst)
    if target_kb and size > target_kb * 1024:
        ctx.warn(f"Chưa đạt mục tiêu {target_kb:.0f} KB — kích thước thực {size / 1024:.0f} KB "
                 f"(đã thử tới {attempts[-1]['dpi']} dpi)", kind="compress_target", severity="warning")
    if pw:
        ctx.warn("Bản nén không còn mật khẩu — dùng bước Bảo vệ để đặt lại", kind="security")
    return [out(dst, "pdf", size_before=before, size_after=size, ratio=round(size / before, 3) if before else None,
                dpi=dpi, engine=engine, attempts=attempts)]


# ------------------------------------------------------------------ watermark, đánh số
POSITIONS = {"center", "top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"}


def _hex_rgb(h: str):
    h = (h or "#999999").lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def _anchor(rect, pos: str, w: float, h: float, margin: float):
    x = {"left": rect.x0 + margin, "center": rect.x0 + (rect.width - w) / 2, "right": rect.x1 - margin - w}
    y = {"top": rect.y0 + margin + h, "center": rect.y0 + (rect.height + h) / 2, "bottom": rect.y1 - margin}
    if pos == "center":
        return x["center"], y["center"]
    v, hz = pos.split("-")
    return x[hz], y[v]


def watermark(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    import pymupdf
    src = Path(inputs[0])
    doc = open_pdf(src, ctx)
    _signed_warn(doc, ctx)
    sel = parse_pages(opts.get("pages"), doc.page_count)
    text = opts.get("text")
    image = opts.get("image")
    opacity = float(opts.get("opacity", 0.25))
    angle = float(opts.get("angle", 45))
    color = _hex_rgb(opts.get("color", "#c0392b"))
    size = float(opts.get("font_size", 48))
    pos = opts.get("position", "center")
    fa = _font_args(ctx)
    img_bytes = None
    if image:
        from PIL import Image
        im = Image.open(image).convert("RGBA")
        a = im.split()[-1].point(lambda v: int(v * opacity))
        im.putalpha(a)
        scale = float(opts.get("image_scale", 0.4))
        buf = io.BytesIO()
        im.save(buf, "PNG")
        img_bytes = (buf.getvalue(), im.size, scale)
    for k, p in enumerate(sel, 1):
        page = doc[p]
        r = page.rect
        if text:
            font = pymupdf.Font(fontfile=fa["fontfile"]) if fa.get("fontfile") else pymupdf.Font("helv")
            tw = font.text_length(text, fontsize=size)
            x, y = _anchor(r, pos, tw, size, 36)
            center = pymupdf.Point(x + tw / 2, y - size / 3)
            page.insert_text(pymupdf.Point(x, y), text, fontsize=size, color=color, fill_opacity=opacity,
                             stroke_opacity=opacity, morph=(center, pymupdf.Matrix(-angle)), overlay=True, **fa)
        if img_bytes:
            data, (iw, ih), scale = img_bytes
            w = r.width * scale
            h = w * ih / iw
            x, y = _anchor(r, pos, w, h, 36)
            page.insert_image(pymupdf.Rect(x, y - h, x + w, y), stream=data, overlay=True)
        ctx.progress(k, len(sel))
    dst = out_dir / f"{src.stem}.pdf"
    _save(doc, dst)
    doc.close()
    return [out(dst, "pdf")]


def page_numbers(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    import pymupdf
    src = Path(inputs[0])
    doc = open_pdf(src, ctx)
    _signed_warn(doc, ctx)
    n = doc.page_count
    skip = int(opts.get("skip_first", 0))
    start = int(opts.get("start", 1))
    fmt = opts.get("format", "{n}")
    pos = opts.get("position", "bottom-center")
    size = float(opts.get("font_size", 10))
    header = opts.get("header_text")
    footer = opts.get("footer_text")
    fa = _font_args(ctx)
    font = pymupdf.Font(fontfile=fa["fontfile"]) if fa.get("fontfile") else pymupdf.Font("helv")
    total = n - skip
    overlaps = []
    margin = float(opts.get("margin", 24))
    for p in range(n):
        page = doc[p]
        r = page.rect
        items = []
        if p >= skip:
            items.append((fmt.replace("{n}", str(start + p - skip)).replace("{total}", str(total + start - 1)), pos))
        if header and p >= skip:
            items.append((header, "top-center"))
        if footer and p >= skip:
            items.append((footer, "bottom-left" if pos == "bottom-center" else "bottom-center"))
        for txt, ps in items:
            tw = font.text_length(txt, fontsize=size)
            x, y = _anchor(r, ps, tw, size, margin)
            box = pymupdf.Rect(x - 2, y - size, x + tw + 2, y + 3)
            if page.get_text("words", clip=box):
                overlaps.append(p + 1)
            page.insert_text(pymupdf.Point(x, y), txt, fontsize=size, color=_hex_rgb(opts.get("color", "#333333")),
                             **fa)
    if overlaps:
        ctx.warn(f"Số trang/header có thể đè nội dung ở trang {', '.join(map(str, sorted(set(overlaps))[:15]))}",
                 kind="overlap", pages=sorted(set(overlaps)))
    dst = out_dir / f"{src.stem}.pdf"
    _save(doc, dst)
    doc.close()
    return [out(dst, "pdf")]


# ------------------------------------------------------------------ mật khẩu
def protect(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    import pymupdf
    src = Path(inputs[0])
    doc = open_pdf(src, ctx)
    user_pw = opts.get("user_password") or ctx.passwords.get("__output__")
    owner_pw = opts.get("owner_password") or user_pw
    if not user_pw and not owner_pw:
        raise ConvertError("E_OPTIONS", "Cần nhập mật khẩu đầu ra")
    perm = pymupdf.PDF_PERM_ACCESSIBILITY
    if opts.get("allow_print", True):
        perm |= pymupdf.PDF_PERM_PRINT | pymupdf.PDF_PERM_PRINT_HQ
    if opts.get("allow_copy", False):
        perm |= pymupdf.PDF_PERM_COPY
    if opts.get("allow_edit", False):
        perm |= pymupdf.PDF_PERM_MODIFY | pymupdf.PDF_PERM_ANNOTATE | pymupdf.PDF_PERM_FORM
    dst = out_dir / f"{src.stem}.pdf"
    doc.save(str(dst), encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw=user_pw or "", owner_pw=owner_pw,
             permissions=perm, garbage=3, deflate=True)
    doc.close()
    return [out(dst, "pdf", encrypted=True)]


def unlock(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    doc = open_pdf(src, ctx)
    dst = out_dir / f"{src.stem}.pdf"
    _save(doc, dst)
    doc.close()
    return [out(dst, "pdf")]


# ------------------------------------------------------------------ che thông tin
def _terms(opts) -> list[str]:
    t = opts.get("terms") or []
    if isinstance(t, str):
        t = [x for x in re.split(r"[\n;]", t) if x.strip()]
    return [x.strip() for x in t if x.strip()]


def redact(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    import pymupdf
    src = Path(inputs[0])
    doc = open_pdf(src, ctx)
    _signed_warn(doc, ctx)
    terms = _terms(opts)
    patterns = [re.compile(p) for p in (opts.get("regex") or []) if p]
    areas = opts.get("areas") or []    # [{"page":1,"rect":[x0,y0,x1,y1]}]
    hits = 0
    found_terms = set()
    for pno in range(doc.page_count):
        page = doc[pno]
        for t in terms:
            for q in page.search_for(t, quads=False):
                page.add_redact_annot(q, fill=(0, 0, 0))
                hits += 1
                found_terms.add(t)
        if patterns:
            text = page.get_text("text")
            for pat in patterns:
                for m in set(pat.findall(text)):
                    s = m if isinstance(m, str) else m[0]
                    for q in page.search_for(s):
                        page.add_redact_annot(q, fill=(0, 0, 0))
                        hits += 1
                        found_terms.add(s)
        for a in areas:
            if int(a.get("page", 0)) - 1 == pno:
                page.add_redact_annot(pymupdf.Rect(a["rect"]), fill=(0, 0, 0))
                hits += 1
        kw = {"images": getattr(pymupdf, "PDF_REDACT_IMAGE_PIXELS", 2)}
        if hasattr(pymupdf, "PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED"):
            kw["graphics"] = pymupdf.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED
        if hasattr(pymupdf, "PDF_REDACT_TEXT_REMOVE"):
            kw["text"] = pymupdf.PDF_REDACT_TEXT_REMOVE
        page.apply_redactions(**kw)
        ctx.progress(pno + 1, doc.page_count)
    all_terms = terms + sorted(found_terms - set(terms))
    # loại metadata, XMP, chú thích, tệp đính kèm, thumbnail, bookmark chứa chuỗi che
    doc.set_metadata({})
    try:
        doc.del_xml_metadata()
    except Exception:  # noqa: BLE001
        pass
    for pno in range(doc.page_count):
        page = doc[pno]
        for an in list(page.annots() or []):
            page.delete_annot(an)
        try:
            xref = page.xref
            if doc.xref_get_key(xref, "Thumb")[0] != "null":
                doc.xref_set_key(xref, "Thumb", "null")
        except Exception:  # noqa: BLE001
            pass
    for name in list(doc.embfile_names()):
        doc.embfile_del(name)
    toc = doc.get_toc()
    if toc and all_terms:
        doc.set_toc([[lv, _mask(t, all_terms), pg] for lv, t, pg in toc])
    if opts.get("rasterize"):
        doc = _rasterize(doc, ctx, int(opts.get("raster_dpi", 200)))
    dst = out_dir / f"{src.stem}.pdf"
    doc.save(str(dst), garbage=4, deflate=True, clean=True)
    doc.close()
    if opts.get("rebuild_ocr") and opts.get("rasterize"):
        from .ocr import ocr_pdf
        tmp = ctx.tmp()
        r = ocr_pdf([dst], tmp, {"lang": ctx.settings.get("ocr_lang", "vie+eng"), "_target": "pdf"}, ctx)
        shutil.move(r[0]["path"], dst)
        # OCR có thể đọc lại chữ còn sót trong ảnh — kiểm lại bên dưới
    report = verify_redaction(dst, all_terms)
    if not report["passed"]:
        raise ConvertError("E_REDACT_VERIFY", "Kiểm chứng che thông tin KHÔNG đạt: còn chuỗi trong " +
                           ", ".join(report["leaks"]), "Bật Raster hóa trang hoặc kiểm tra lại vùng che")
    if hits == 0:
        ctx.warn("Không tìm thấy chuỗi/vùng nào để che", kind="redact")
    return [out(dst, "pdf", redactions=hits, verification=report)]


def _mask(s: str, terms: list[str]) -> str:
    for t in terms:
        s = re.sub(re.escape(t), "█" * len(t), s, flags=re.I)
    return s


def _rasterize(doc, ctx: Ctx, dpi: int):
    import pymupdf
    new = pymupdf.open()
    for page in doc:
        pix = page.get_pixmap(dpi=dpi)
        np_ = new.new_page(width=page.rect.width, height=page.rect.height)
        np_.insert_image(np_.rect, pixmap=pix)
    doc.close()
    ctx.warn("Trang đã được raster hóa: lớp chữ gốc bị loại bỏ", kind="redact", severity="info")
    return new


def verify_redaction(path: Path, terms: list[str]) -> dict:
    """Kiểm bản chia sẻ: lớp chữ, metadata, XMP, bookmark, chú thích, tệp đính kèm, thumbnail."""
    import pymupdf
    doc = pymupdf.open(str(path))
    leaks = []
    checks = {}
    low_terms = [t.lower() for t in terms]

    def has(s: str) -> bool:
        s = (s or "").lower()
        return any(t in s for t in low_terms)

    text = "".join(p.get_text("text") for p in doc)
    norm = re.sub(r"\s+", " ", text)
    checks["text_layer"] = not (has(text) or has(norm))
    meta = json.dumps(doc.metadata or {}, ensure_ascii=False)
    xmp = doc.get_xml_metadata() or ""
    checks["metadata"] = not (has(meta) or has(xmp))
    checks["bookmarks"] = not any(has(t[1]) for t in doc.get_toc())
    checks["annotations"] = not any(has((a.info or {}).get("content", "")) for p in doc for a in (p.annots() or []))
    checks["attachments"] = doc.embfile_count() == 0
    thumbs = 0
    for p in doc:
        try:
            if doc.xref_get_key(p.xref, "Thumb")[0] not in ("null",):
                thumbs += 1
        except Exception:  # noqa: BLE001
            pass
    checks["thumbnails"] = thumbs == 0
    raw = path.read_bytes()
    checks["raw_bytes"] = not any(t.encode("utf-8") in raw or t.encode("utf-16-be") in raw for t in terms if len(t) > 2)
    doc.close()
    for k, v in checks.items():
        if not v:
            leaks.append(k)
    return {"passed": not leaks, "checks": checks, "leaks": leaks, "terms_checked": len(terms)}


# ------------------------------------------------------------------ metadata
def read_metadata(path: Path, ctx: Ctx | None = None) -> dict:
    doc = open_pdf(path, ctx or Ctx())
    m = dict(doc.metadata or {})
    xmp = doc.get_xml_metadata() or ""
    doc.close()
    return {"info": m, "xmp_present": bool(xmp), "xmp_size": len(xmp)}


def metadata(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    doc = open_pdf(src, ctx)
    before = dict(doc.metadata or {})
    if opts.get("strip"):
        doc.set_metadata({})
        try:
            doc.del_xml_metadata()
        except Exception:  # noqa: BLE001
            pass
    allowed = ("title", "author", "subject", "keywords", "creator", "producer")
    fields = {k: v for k, v in (opts.get("fields") or {}).items() if k in allowed}
    remove = [k for k in (opts.get("remove") or []) if k in allowed]
    if fields or remove:
        m = {k: v for k, v in (doc.metadata or {}).items() if k in allowed} if not opts.get("strip") else {}
        m.update(fields)
        for k in remove:
            m[k] = ""
        doc.set_metadata(m)
        if remove:
            try:
                doc.del_xml_metadata()   # XMP có thể còn bản sao trường đã xóa
            except Exception:  # noqa: BLE001
                pass
    dst = out_dir / f"{src.stem}.pdf"
    _save(doc, dst)
    after = dict(doc.metadata or {})
    doc.close()
    return [out(dst, "pdf", metadata_before=before, metadata_after=after)]


def bookmarks(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    """Đặt mục lục/bookmark: danh sách [{level, title, page}] hoặc tự tạo từ tiêu đề lớn của từng trang."""
    src = Path(inputs[0])
    doc = open_pdf(src, ctx)
    toc = opts.get("toc")
    if not toc and opts.get("auto", True):
        toc = []
        for i, page in enumerate(doc):
            best = None
            for b in page.get_text("dict")["blocks"]:
                for ln in b.get("lines", []):
                    for sp in ln["spans"]:
                        t = sp["text"].strip()
                        if len(t) > 3 and (best is None or sp["size"] > best[0]):
                            best = (sp["size"], t)
            if best and best[0] >= 14:
                toc.append({"level": 1, "title": best[1][:120], "page": i + 1})
    items, prev = [], 0
    for t in toc or []:
        lvl = max(1, min(int(t.get("level", 1)), prev + 1))
        page = max(1, min(int(t.get("page", 1)), doc.page_count))
        items.append([lvl, str(t.get("title") or f"Trang {page}"), page])
        prev = lvl
    if not items:
        raise ConvertError("E_NO_BOOKMARK", "Không có mục lục để ghi", "Thêm mục hoặc bật tự tạo từ nguồn")
    doc.set_toc(items)
    dst = out_dir / f"{src.stem}.pdf"
    _save(doc, dst)
    doc.close()
    return [out(dst, "pdf", bookmarks=len(items))]


def list_extractable(path: Path, ctx: Ctx | None = None) -> dict:
    """Liệt kê nội dung có thể trích: ảnh (xref, trang, kích thước), tệp đính kèm, bookmark, số trang chữ."""
    doc = open_pdf(path, ctx or Ctx())
    images, seen = [], set()
    for p in range(doc.page_count):
        for img in doc[p].get_images(full=True):
            xref = img[0]
            if xref in seen:
                continue
            seen.add(xref)
            w, h = img[2], img[3]
            if w < 32 or h < 32:
                continue
            try:
                size = len(doc.xref_stream_raw(xref) or b"")
            except Exception:  # noqa: BLE001
                size = None
            images.append({"xref": xref, "page": p + 1, "width": w, "height": h, "size": size,
                           "ext": {"DCTDecode": "jpg", "JPXDecode": "jp2"}.get(img[8], "png")})
    atts = []
    for name in doc.embfile_names():
        info = doc.embfile_info(name)
        atts.append({"name": info.get("filename") or name, "size": info.get("size")})
    toc = [{"level": a, "title": b, "page": c} for a, b, c in doc.get_toc()]
    text_pages = sum(1 for p in doc if p.get_text().strip())
    n = doc.page_count
    doc.close()
    return {"images": images, "attachments": atts, "bookmarks": toc, "text_pages": text_pages, "pages": n}


# ------------------------------------------------------------------ trích xuất
def extract(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    doc = open_pdf(src, ctx)
    what = opts.get("what") or ["images", "attachments", "bookmarks"]
    folder = out_dir / f"{src.stem}_trich-xuat"
    folder.mkdir(exist_ok=True)
    res = []
    min_px = int(opts.get("min_image_px", 32))
    sel = parse_pages(opts.get("pages"), doc.page_count)
    only_xrefs = set(int(x) for x in (opts.get("xrefs") or []))
    if "images" in what:
        seen = set()
        for p in sel:
            for img in doc[p].get_images(full=True):
                xref = img[0]
                if xref in seen or (only_xrefs and xref not in only_xrefs):
                    continue
                seen.add(xref)
                try:
                    info = doc.extract_image(xref)
                except Exception:  # noqa: BLE001
                    continue
                if not info or info["width"] < min_px or info["height"] < min_px:
                    continue
                name = f"trang{p + 1:03d}_anh{len(seen):03d}.{info['ext']}"
                (folder / name).write_bytes(info["image"])
                res.append(out(folder / name, info["ext"], page=p + 1))
    if "attachments" in what:
        for name in doc.embfile_names():
            data = doc.embfile_get(name)
            info = doc.embfile_info(name)
            fname = safe_stem(Path(info.get("filename") or name).name)
            target = folder / "dinh-kem" / fname
            target.parent.mkdir(exist_ok=True)
            target.write_bytes(data)
            res.append(out(target, Path(fname).suffix.lstrip(".") or "bin", attachment=True))
        for p in sel:
            for an in doc[p].annots() or []:
                if an.type[0] == 17:  # FileAttachment
                    fi = an.file_info
                    fname = safe_stem(fi.get("filename") or f"tep_trang{p + 1}")
                    target = folder / "dinh-kem" / fname
                    target.parent.mkdir(exist_ok=True)
                    target.write_bytes(an.get_file())
                    res.append(out(target, Path(fname).suffix.lstrip(".") or "bin", page=p + 1, attachment=True))
    if "bookmarks" in what:
        toc = doc.get_toc()
        (folder / "bookmarks.json").write_text(json.dumps([{"level": a, "title": b, "page": c} for a, b, c in toc],
                                                          ensure_ascii=False, indent=2), "utf-8")
        md = "\n".join(f"{'  ' * (a - 1)}- {b} (trang {c})" for a, b, c in toc)
        (folder / "bookmarks.md").write_text(md or "_(không có bookmark)_", "utf-8")
        res.append(out(folder / "bookmarks.json", "json"))
    if "text" in what:
        t = "\n\f".join(doc[p].get_text("text", sort=True) for p in sel)
        (folder / f"{src.stem}.txt").write_text(t, "utf-8")
        res.append(out(folder / f"{src.stem}.txt", "txt"))
    doc.close()
    if not res:
        ctx.warn("Không có nội dung phù hợp để trích xuất", kind="extract")
    return [out(folder, "dir", count=len(res), items=[r["path"] for r in res][:200])]
