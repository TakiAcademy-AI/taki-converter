"""Ảnh (PNG/JPEG/TIFF nhiều trang) → PDF/PPTX (F06)."""
from __future__ import annotations

import io
from pathlib import Path

from .base import ConvertError, Ctx, out

PAGE_PT = {"A4": (595.28, 841.89), "A3": (841.89, 1190.55), "A5": (419.53, 595.28), "Letter": (612, 792)}


def iter_frames(paths: list[Path], ctx: Ctx, rotations: dict | None = None):
    """Mỗi khung ảnh (kể cả từng trang TIFF) → (nhãn, PIL.Image RGB)."""
    from PIL import Image, ImageOps
    rotations = rotations or {}
    for p in paths:
        try:
            im = Image.open(p)
        except Exception as e:  # noqa: BLE001
            raise ConvertError("E_CORRUPT", f"Không mở được ảnh {Path(p).name}: {e}") from e
        n = getattr(im, "n_frames", 1)
        for i in range(n):
            im.seek(i)
            fr = ImageOps.exif_transpose(im.copy())
            if fr.mode in ("RGBA", "LA", "P"):
                bg = Image.new("RGB", fr.size, "white")
                fr = fr.convert("RGBA")
                bg.paste(fr, mask=fr.split()[-1])
                fr = bg
            elif fr.mode != "RGB":
                fr = fr.convert("RGB")
            rot = int(rotations.get(f"{Path(p).name}#{i + 1}", rotations.get(Path(p).name, 0)) or 0)
            if rot:
                fr = fr.rotate(-rot, expand=True)
            yield (f"{Path(p).name}" + (f" trang {i + 1}" if n > 1 else ""), fr)


def images_to_pdf(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    import pymupdf
    paths = [Path(p) for p in inputs]
    order = opts.get("order")
    if order:
        byname = {p.name: p for p in paths}
        paths = [byname[n] for n in order if n in byname] + [p for p in paths if p.name not in order]
    mode = opts.get("page_mode", "image")   # image | paper
    paper = opts.get("paper", "A4")
    fit = opts.get("fit", "fit")             # fit | fill
    margin = float(opts.get("margin_mm") or 0) * 72 / 25.4
    land = opts.get("orientation") == "landscape"
    quality = int(opts.get("quality") or 90)
    doc = pymupdf.open()
    frames = list(iter_frames(paths, ctx, opts.get("rotations")))
    for k, (label, im) in enumerate(frames, 1):
        w_px, h_px = im.size
        dpi = float(opts.get("dpi") or 150)
        if mode == "image":
            pw, ph = w_px * 72 / dpi + 2 * margin, h_px * 72 / dpi + 2 * margin
        else:
            pw, ph = PAGE_PT.get(paper, PAGE_PT["A4"])
            if land or (opts.get("orientation") == "auto" and w_px > h_px):
                pw, ph = ph, pw
        page = doc.new_page(width=pw, height=ph)
        box = pymupdf.Rect(margin, margin, pw - margin, ph - margin)
        rect = box
        if mode != "image":
            ir, br = w_px / h_px, box.width / box.height
            if fit == "fill":  # cắt lấp đầy: cắt ảnh theo tỷ lệ khung
                if ir > br:
                    nw = int(h_px * br)
                    im = im.crop(((w_px - nw) // 2, 0, (w_px - nw) // 2 + nw, h_px))
                else:
                    nh = int(w_px / br)
                    im = im.crop((0, (h_px - nh) // 2, w_px, (h_px - nh) // 2 + nh))
            elif ir > br:
                h = box.width / ir
                rect = pymupdf.Rect(box.x0, box.y0 + (box.height - h) / 2, box.x1, box.y0 + (box.height + h) / 2)
            else:
                w = box.height * ir
                rect = pymupdf.Rect(box.x0 + (box.width - w) / 2, box.y0, box.x0 + (box.width + w) / 2, box.y1)
        buf = io.BytesIO()
        if opts.get("jpeg", False):
            im.save(buf, format="JPEG", quality=quality)
        else:
            im.save(buf, format="PNG")
        page.insert_image(rect, stream=buf.getvalue(), keep_proportion=False)
        ctx.progress(k, len(frames), label)
    name = opts.get("_out_stem") or (paths[0].stem if len(paths) == 1 else f"{paths[0].stem}_gop")
    dst = out_dir / f"{name}.pdf"
    doc.save(str(dst), garbage=3, deflate=True)
    n = doc.page_count
    doc.close()
    return [out(dst, "pdf", units=n)]


def images_to_pptx(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    from pptx import Presentation
    from pptx.util import Emu
    paths = [Path(p) for p in inputs]
    prs = Presentation()
    ratio = opts.get("slide_ratio", "16:9")
    if ratio == "16:9":
        prs.slide_width, prs.slide_height = Emu(12192000), Emu(6858000)
    else:
        prs.slide_width, prs.slide_height = Emu(9144000), Emu(6858000)
    fit = opts.get("fit", "fit")
    blank = prs.slide_layouts[6]
    frames = list(iter_frames(paths, ctx, opts.get("rotations")))
    tmpd = ctx.tmp()
    for k, (label, im) in enumerate(frames, 1):
        p = tmpd / f"f{k}.png"
        im.save(p)
        s = prs.slides.add_slide(blank)
        sw, sh = prs.slide_width, prs.slide_height
        ir = im.size[0] / im.size[1]
        sr = sw / sh
        if (fit == "fit") == (ir > sr):
            w, h = sw, int(sw / ir)
        else:
            w, h = int(sh * ir), sh
        pic = s.shapes.add_picture(str(p), int((sw - w) / 2), int((sh - h) / 2), w, h)
        if fit == "fill":  # cắt phần tràn
            if w > sw:
                crop = (w - sw) / w / 2
                pic.crop_left = pic.crop_right = crop
                pic.left, pic.width = 0, sw
            if h > sh:
                crop = (h - sh) / h / 2
                pic.crop_top = pic.crop_bottom = crop
                pic.top, pic.height = 0, sh
        ctx.progress(k, len(frames), label)
    name = opts.get("_out_stem") or (paths[0].stem if len(paths) == 1 else f"{paths[0].stem}_gop")
    dst = out_dir / f"{name}.pptx"
    prs.save(str(dst))
    return [out(dst, "pptx", units=len(frames))]


def thumbnails(path: Path, max_px: int = 240) -> list[bytes]:
    from PIL import Image
    res = []
    for _, im in iter_frames([path], Ctx()):
        im.thumbnail((max_px, max_px))
        b = io.BytesIO()
        im.save(b, "PNG")
        res.append(b.getvalue())
    return res
