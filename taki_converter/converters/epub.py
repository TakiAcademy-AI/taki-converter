"""EPUB → PDF/HTML/TXT; Markdown/HTML → EPUB (F16)."""
from __future__ import annotations

import re
import shutil
import zipfile
from pathlib import Path

from .base import ConvertError, Ctx, out, parse_pages, run_cmd


def drm_status(path: Path) -> dict:
    try:
        with zipfile.ZipFile(path) as z:
            names = z.namelist()
            if "META-INF/rights.xml" in names:
                return {"drm": True, "detail": "Có rights.xml (DRM Adobe)"}
            if "META-INF/encryption.xml" in names:
                enc = z.read("META-INF/encryption.xml").decode("utf-8", "ignore")
                algos = set(re.findall(r'Algorithm="([^"]+)"', enc))
                font_only = algos <= {"http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"}
                if font_only:
                    return {"drm": False, "detail": "Chỉ làm rối font nhúng"}
                return {"drm": True, "detail": "Nội dung được mã hóa"}
    except zipfile.BadZipFile as e:
        raise ConvertError("E_CORRUPT", "EPUB hỏng (không phải zip hợp lệ)") from e
    return {"drm": False}


def _check_drm(src: Path, ctx: Ctx):
    st = drm_status(src)
    if st["drm"]:
        raise ConvertError("E_DRM", "EPUB có DRM — không thể chuyển nội dung đã mã hóa",
                           "Dùng bản EPUB không DRM mà bạn có quyền sử dụng")
    if st.get("detail"):
        ctx.warn(st["detail"], kind="epub", severity="info")


def info(src: Path) -> dict:
    import pymupdf
    doc = pymupdf.open(str(src))
    doc.layout(width=420, height=595, fontsize=11)
    toc = doc.get_toc()
    chapters = []
    for ch in range(doc.chapter_count):
        chapters.append({"index": ch + 1, "pages": doc.chapter_page_count(ch)})
    meta = {k: v for k, v in (doc.metadata or {}).items() if v}
    doc.close()
    return {"metadata": meta, "toc": [{"level": a, "title": b, "page": c} for a, b, c in toc],
            "chapters": chapters, **drm_status(src)}


def epub_to_pdf(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    import pymupdf
    src = Path(inputs[0])
    _check_drm(src, ctx)
    doc = pymupdf.open(str(src))
    w, h = {"A4": (595, 842), "A5": (420, 595), "Letter": (612, 792)}.get(opts.get("paper", "A5"), (420, 595))
    doc.layout(width=w, height=h, fontsize=float(opts.get("font_size", 11)))
    toc = doc.get_toc()
    pdf_bytes = doc.convert_to_pdf()
    chap_sel = opts.get("chapters")
    pdf = pymupdf.open("pdf", pdf_bytes)
    if chap_sel:
        starts, acc = [], 0
        for ch in range(doc.chapter_count):
            starts.append((acc, acc + doc.chapter_page_count(ch)))
            acc += doc.chapter_page_count(ch)
        keep = []
        for c in parse_pages(str(chap_sel), doc.chapter_count):
            keep += list(range(*starts[c]))
        pdf.select(keep)
        toc = []
        ctx.warn("Chuyển một phần chương — mục lục gốc không được giữ", kind="epub")
    if toc:
        try:
            pdf.set_toc(toc)
        except Exception:  # noqa: BLE001
            ctx.warn("Không dựng lại được mục lục", kind="toc")
    m = {k: v for k, v in (doc.metadata or {}).items() if v and k in ("title", "author", "subject", "keywords")}
    pdf.set_metadata(m)
    dst = out_dir / f"{src.stem}.pdf"
    pdf.save(str(dst), garbage=3, deflate=True)
    n = pdf.page_count
    pdf.close()
    doc.close()
    return [out(dst, "pdf", units=n)]


def epub_to_text(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    _check_drm(src, ctx)
    target = opts.get("_target", "html")
    if target == "txt" or opts.get("chapters"):
        import pymupdf
        doc = pymupdf.open(str(src))
        doc.layout(width=420, height=595, fontsize=11)
        chs = parse_pages(str(opts.get("chapters")) if opts.get("chapters") else None, doc.chapter_count)
        parts = []
        for c in chs:
            t = "".join(doc.load_page((c, i)).get_text() for i in range(doc.chapter_page_count(c)))
            parts.append(f"===== Chương {c + 1} =====\n{t}")
        doc.close()
        if target == "txt":
            dst = out_dir / f"{src.stem}.txt"
            dst.write_text("\n\n".join(parts), "utf-8")
            return [out(dst, "txt")]
        ctx.warn("Chọn chương với HTML: xuất dạng văn bản đơn giản theo chương", kind="epub")
        import html
        dst = out_dir / f"{src.stem}.html"
        body = "".join(f"<section><pre style='white-space:pre-wrap'>{html.escape(p)}</pre></section>" for p in parts)
        dst.write_text(f"<!doctype html><meta charset='utf-8'><title>{html.escape(src.stem)}</title>{body}", "utf-8")
        return [out(dst, "html")]
    pandoc = shutil.which("pandoc")
    if not pandoc:
        raise ConvertError("E_ENGINE_MISSING", "Cần Pandoc cho EPUB → HTML")
    dst = out_dir / f"{src.stem}.{target}"
    assets = f"{src.stem}_assets"
    args = [pandoc, "-f", "epub", str(src), "-o", str(dst), "--wrap=none", f"--extract-media={assets}"]
    if target == "html":
        args += ["-s", "--toc", "--metadata", "toc-title=Mục lục"]
    else:
        args += ["-t", "gfm"]
    r = run_cmd(args, cwd=str(out_dir))
    if r.returncode != 0:
        from .text import pandoc_error
        raise pandoc_error(r.stderr.decode("utf-8", "ignore"))
    res = [out(dst, target)]
    if (out_dir / assets).exists():
        res.append(out(out_dir / assets, "dir"))
    return res


def to_epub(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    pandoc = shutil.which("pandoc")
    if not pandoc:
        raise ConvertError("E_ENGINE_MISSING", "Cần Pandoc để tạo EPUB")
    paths = [Path(p) for p in inputs]
    src = paths[0]
    name = opts.get("output_name") or src.stem
    dst = out_dir / f"{name}.epub"
    from .text import pandoc_at_least
    # --split-level chỉ có từ Pandoc 3.0; Pandoc 2.x (Ubuntu 22.04 cài 2.9) dùng --epub-chapter-level (BUG-1470)
    split = "--split-level" if pandoc_at_least(3) else "--epub-chapter-level"
    args = [pandoc, *map(str, paths), "-o", str(dst), "--toc", f"--toc-depth={int(opts.get('toc_depth', 2))}",
            f"{split}={int(opts.get('chapter_level', 1))}", "--metadata", f"lang={opts.get('lang', 'vi')}",
            "--metadata", f"title={opts.get('title') or src.stem}", f"--resource-path={src.parent}"]
    if opts.get("author"):
        args += ["--metadata", f"author={opts['author']}"]
    if opts.get("cover") and Path(opts["cover"]).exists():
        args += [f"--epub-cover-image={opts['cover']}"]
    fmt = src.suffix.lower().lstrip(".")
    if fmt in ("html", "htm"):
        from .text import sanitize_html
        from ..core.formats import read_text_any
        clean = ctx.tmp(".html")
        clean.write_text(sanitize_html(read_text_any(src)[0], src.parent, True, ctx), "utf-8")
        args[1] = str(clean)
        args += ["-f", "html"]
    r = run_cmd(args, cwd=str(src.parent))
    if r.returncode != 0:
        from .text import pandoc_error
        raise pandoc_error(r.stderr.decode("utf-8", "ignore"))
    for line in r.stderr.decode("utf-8", "ignore").splitlines():
        if "WARNING" in line:
            ctx.warn(line.replace("[WARNING]", "").strip()[:200], kind="epub")
    return [out(dst, "epub")]
