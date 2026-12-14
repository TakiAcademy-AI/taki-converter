"""Tuyến tổng hợp: tự chọn bộ chuyển theo định dạng thực (dùng cho preset nhiều loại nguồn)."""
from __future__ import annotations

import shutil
from pathlib import Path

from .base import ConvertError, Ctx, out
from ..core.formats import sniff

TO_PDF = {
    "docx": "office:doc_to_pdf", "doc": "office:doc_to_pdf", "odt": "office:doc_to_pdf", "rtf": "office:doc_to_pdf",
    "xlsx": "office:sheet_to_pdf", "xls": "office:sheet_to_pdf", "ods": "office:sheet_to_pdf",
    "pptx": "office:slides_to_pdf", "ppt": "office:slides_to_pdf", "odp": "office:slides_to_pdf",
    "txt": "text:text_to_pdf", "md": "text:text_to_pdf", "html": "text:text_to_pdf",
    "png": "images:images_to_pdf", "jpg": "images:images_to_pdf", "tiff": "images:images_to_pdf",
    "epub": "epub:epub_to_pdf",
}


def _call(ref: str, *a):
    import importlib
    mod, fn = ref.split(":")
    return getattr(importlib.import_module(f"taki_converter.converters.{mod}"), fn)(*a)


def _unsupported(fmt, src: Path, target: str) -> ConvertError:
    """Không có tuyến: nói bằng lời thường — "binary"/không rõ là mã nội bộ, không đưa ra cho người dùng (BUG-1475)."""
    if not fmt or fmt in ("binary", "unknown", "zip", "ole") or str(fmt).startswith("corrupt"):
        return ConvertError("E_UNSUPPORTED", f"Không nhận ra loại tệp {src.name} nên chưa chuyển sang {target} được",
                            "Kiểm tra tệp có mở được bằng ứng dụng gốc không, hoặc đổi đúng đuôi tệp rồi thêm lại",
                            detail=f"định dạng nhận được: {fmt}")
    return ConvertError("E_UNSUPPORTED", f"Chưa hỗ trợ chuyển tệp {str(fmt).upper()} sang {target}",
                        "Chọn định dạng đích khác trong Định dạng đích")


def any_to_pdf(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    fmt = sniff(src)
    if fmt == "pdf":
        dst = out_dir / src.name
        from .base import open_pdf
        doc = open_pdf(src, ctx)
        doc.save(str(dst), garbage=3, deflate=True)
        doc.close()
        return [out(dst, "pdf")]
    ref = TO_PDF.get(fmt)
    if not ref:
        raise _unsupported(fmt, src, "PDF")
    o = {**opts, "_src_format": fmt}
    if fmt in ("png", "jpg", "tiff"):
        o.setdefault("page_mode", "paper")
    res = _call(ref, [src], out_dir, o, ctx)
    return [r for r in res if r["format"] == "pdf"][:1] or res


def any_to_md(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    """Markdown có nguồn cho AI Agent / TAKI Knowledge OS."""
    src = Path(inputs[0])
    fmt = sniff(src)
    o = {**opts, "_target": "md", "_src_format": fmt, "source_header": True}
    if fmt == "docx":
        return _call("text:docx_to_text", [src], out_dir, o, ctx)
    if fmt in ("doc", "odt", "rtf"):
        tmp = _call("office:doc_to_docx", [src], ctx.tmp(), {}, ctx)[0]["path"]
        res = _call("text:docx_to_text", [tmp], out_dir, o, ctx)
        _fix_source(res, src)
        return res
    if fmt in ("xlsx", "xls", "ods", "csv", "tsv", "json"):
        return _call("sheets:table_convert", [src], out_dir, o, ctx)
    if fmt == "pdf":
        from .pdf_convert import classify_pdf
        kinds = [p["type"] for p in classify_pdf(src, ctx.password_for(src))]
        if kinds and sum(k == "scan" for k in kinds) > len(kinds) / 2 and opts.get("auto_ocr", True):
            ctx.warn("PDF chủ yếu là scan — dùng OCR để lấy chữ", kind="needs_ocr", severity="info")
            return _call("ocr:ocr_pdf", [src], out_dir, {**o, "lang": opts.get("lang", "vie+eng")}, ctx)
        return _call("pdf_convert:pdf_to_text", [src], out_dir, o, ctx)
    if fmt in ("png", "jpg", "tiff"):
        return _call("ocr:ocr_pdf", [src], out_dir, {**o, "lang": opts.get("lang", "vie+eng")}, ctx)
    if fmt in ("pptx", "ppt", "odp"):
        pdf = _call("office:slides_to_pdf", [src], ctx.tmp(), {}, ctx)[0]["path"]
        res = _call("pdf_convert:pdf_to_text", [pdf], out_dir, {**o, "extract_images": False}, ctx)
        _fix_source(res, src)
        return res
    if fmt in ("html", "md", "txt"):
        if fmt == "md":
            dst = out_dir / src.name
            shutil.copy2(src, dst)
            return [out(dst, "md")]
        from .text import front_matter
        from .base import run_cmd
        dst = out_dir / f"{src.stem}.md"
        if fmt == "html":
            from .text import sanitize_html
            from ..core.formats import read_text_any
            clean = ctx.tmp(".html")
            clean.write_text(sanitize_html(read_text_any(src)[0], src.parent, False, ctx), "utf-8")
            r = run_cmd([shutil.which("pandoc") or "pandoc", "-f", "html", "-t", "gfm", str(clean), "-o", str(dst)])
            if r.returncode != 0:
                from .text import pandoc_error
                raise pandoc_error(r.stderr.decode("utf-8", "ignore"))
            dst.write_text(front_matter(src) + dst.read_text("utf-8"), "utf-8")
        else:
            from ..core.formats import read_text_any
            dst.write_text(front_matter(src) + read_text_any(src, opts.get("encoding", "auto"))[0], "utf-8")
        return [out(dst, "md")]
    if fmt == "epub":
        return _call("epub:epub_to_text", [src], out_dir, o, ctx)
    raise _unsupported(fmt, src, "Markdown")


def _fix_source(res, src: Path):
    for r in res:
        p = Path(r["path"])
        if p.suffix == ".md" and p.exists():
            t = p.read_text("utf-8")
            import re
            t = re.sub(r'^source: ".*"$', f'source: "{src.name}"', t, count=1, flags=re.M)
            p.write_text(t, "utf-8")
