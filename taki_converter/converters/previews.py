"""Xem trước: thông tin đơn vị (trang/sheet/slide), thumbnail, đoạn văn bản an toàn (F12)."""
from __future__ import annotations

import hashlib
import io
import shutil
import tempfile
import threading
from pathlib import Path

from .base import ConvertError, Ctx, open_pdf, soffice_convert
from ..core.config import app_data_dir
from ..core.formats import inspect_file, read_text_any, sniff
from ..core.fsutil import fingerprint

OFFICE = {"docx", "doc", "odt", "rtf", "xlsx", "xls", "ods", "pptx", "ppt", "odp"}


_LOCKS: dict[str, threading.Lock] = {}
_LOCKS_GUARD = threading.Lock()


def key_lock(key: str) -> threading.Lock:
    """Khóa theo khóa cache: các yêu cầu đồng thời cho cùng tệp chờ nhau và dùng lại kết quả, không chạy LibreOffice song song
    ghi đè lên nhau."""
    with _LOCKS_GUARD:
        return _LOCKS.setdefault(key, threading.Lock())


def _office_pdf(path: Path, sheet: str | None = None) -> Path:
    """PDF xem trước của tệp Office; sheet: chỉ in sheet đó (bảng tính)."""
    cache = app_data_dir() / "cache" / "preview"
    cache.mkdir(parents=True, exist_ok=True)
    key = fingerprint(path)
    if sheet:
        key += "-" + hashlib.sha256(sheet.encode("utf-8")).hexdigest()[:12]
    out = cache / f"{key}.pdf"
    if out.exists():
        return out
    with key_lock("office-pdf:" + key):
        if out.exists():
            return out
        d = Path(tempfile.mkdtemp(prefix=f"w-{key[:16]}-", dir=cache))
        try:
            if sheet:
                from .office import sheet_to_pdf
                pdf = Path(sheet_to_pdf([path], d / "o", {"sheets": [sheet]}, Ctx(work_dir=d))[0]["path"])
            else:
                pdf = soffice_convert(path, d, "pdf", timeout=180)
            pdf.replace(out)
        finally:
            shutil.rmtree(d, ignore_errors=True)
    return out


def _pdf_for(path: Path, fmt: str, sheet: str | None = None) -> Path | None:
    if fmt == "pdf":
        return path
    if fmt in OFFICE:
        return _office_pdf(path, sheet if fmt in ("xlsx", "xls", "ods") else None)
    return None


def info(path: Path, password: str | None = None) -> dict:
    fmt = sniff(path)
    base = inspect_file(path, password)
    res = {"format": fmt, "inspect": base}
    if base["status"] in ("corrupt", "unsupported", "missing", "no_permission"):
        return res
    try:
        if fmt == "pdf" and base["status"] != "needs_password":
            from .pdf_convert import classify_pdf
            res["pages"] = classify_pdf(path, password)
            doc = open_pdf(path, Ctx(passwords={str(path): password} if password else {}))
            res["toc"] = doc.get_toc()
            res["metadata"] = {k: v for k, v in (doc.metadata or {}).items() if v}
            res["page_sizes"] = [[round(p.rect.width), round(p.rect.height)] for p in doc][:500]
            doc.close()
        elif fmt in OFFICE:
            res["units"] = base.get("units")
            try:
                import pymupdf
                with pymupdf.open(str(_office_pdf(path))) as d:
                    res["pdf_pages"] = d.page_count
            except Exception:  # noqa: BLE001
                pass
            if fmt in ("xlsx",):
                res["sheets"] = (base.get("units") or {}).get("names")
            if fmt == "pptx":
                from pptx import Presentation
                prs = Presentation(str(path))
                res["notes"] = [s.notes_slide.notes_text_frame.text if s.has_notes_slide else "" for s in prs.slides]
        elif fmt in ("png", "jpg", "tiff"):
            from PIL import Image
            with Image.open(path) as im:
                res["image"] = {"width": im.width, "height": im.height, "frames": getattr(im, "n_frames", 1),
                                "mode": im.mode}
        elif fmt in ("txt", "md", "html"):
            text, enc = read_text_any(path)
            if fmt == "html":
                from bs4 import BeautifulSoup
                soup = BeautifulSoup(text, "lxml")
                for t in soup(["script", "style", "iframe", "object"]):
                    t.decompose()
                text = soup.get_text("\n")
            res["text"] = text[:20000]
            res["encoding"] = enc
        elif fmt in ("csv", "tsv", "json"):
            from .sheets import preview_table
            res["table"] = preview_table(path, {"_src_format": fmt})
        elif fmt == "epub":
            from .epub import info as einfo
            res["epub"] = einfo(path)
    except ConvertError as e:
        res["error"] = e.message
    return res


def thumb(path: Path, page: int = 1, width: int = 300, password: str | None = None, sheet: str | None = None) -> bytes:
    import pymupdf
    fmt = sniff(path)
    width = max(40, min(int(width), 2400))
    if fmt in ("png", "jpg", "tiff"):
        from PIL import Image, ImageOps
        with Image.open(path) as im:
            if getattr(im, "n_frames", 1) > 1:
                im.seek(max(0, min(page - 1, im.n_frames - 1)))
            fr = ImageOps.exif_transpose(im.copy()).convert("RGB")
        fr.thumbnail((width, width * 3))
        b = io.BytesIO()
        fr.save(b, "PNG")
        return b.getvalue()
    if fmt == "epub":
        doc = pymupdf.open(str(path))
        doc.layout(width=420, height=595, fontsize=11)
    else:
        pdf = _pdf_for(path, fmt, sheet)
        if not pdf:
            return _placeholder(fmt or "?", width)
        doc = open_pdf(pdf, Ctx(passwords={str(pdf): password} if password else {}))
    page = max(1, min(page, doc.page_count))
    p = doc[page - 1]
    zoom = width / p.rect.width
    pix = p.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom))
    data = pix.tobytes("png")
    doc.close()
    return data


def _placeholder(label: str, width: int) -> bytes:
    from PIL import Image, ImageDraw
    h = int(width * 1.3)
    im = Image.new("RGB", (width, h), (242, 244, 247))
    d = ImageDraw.Draw(im)
    d.rectangle([4, 4, width - 5, h - 5], outline=(200, 205, 212), width=2)
    d.text((width // 2 - 12, h // 2 - 6), label.upper(), fill=(90, 98, 110))
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()
