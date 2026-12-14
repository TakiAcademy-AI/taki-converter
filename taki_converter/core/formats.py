"""Nhận diện định dạng thực và kiểm tra nguồn (F02)."""
from __future__ import annotations

import csv
import io
import json
import os
import zipfile
from pathlib import Path

EXT_MAP = {
    "docx": "docx", "doc": "doc", "odt": "odt", "rtf": "rtf", "txt": "txt", "text": "txt",
    "md": "md", "markdown": "md", "html": "html", "htm": "html", "xhtml": "html",
    "xlsx": "xlsx", "xlsm": "xlsx", "xls": "xls", "ods": "ods", "csv": "csv", "tsv": "tsv",
    "json": "json", "pptx": "pptx", "ppt": "ppt", "odp": "odp", "pdf": "pdf",
    "png": "png", "jpg": "jpg", "jpeg": "jpg", "tif": "tiff", "tiff": "tiff", "epub": "epub",
}
FORMAT_LABEL = {
    "docx": "Word DOCX", "doc": "Word 97-2003", "odt": "OpenDocument Text", "rtf": "RTF", "txt": "Văn bản",
    "md": "Markdown", "html": "HTML", "xlsx": "Excel XLSX", "xls": "Excel 97-2003", "ods": "OpenDocument Sheet",
    "csv": "CSV", "tsv": "TSV", "json": "JSON", "pptx": "PowerPoint PPTX", "ppt": "PowerPoint 97-2003",
    "odp": "OpenDocument Slide", "pdf": "PDF", "png": "PNG", "jpg": "JPEG", "tiff": "TIFF", "epub": "EPUB",
}
GROUPS = {
    "document": ["docx", "doc", "odt", "rtf", "txt", "md", "html"],
    "sheet": ["xlsx", "xls", "ods", "csv", "tsv", "json"],
    "slide": ["pptx", "ppt", "odp"],
    "pdf": ["pdf"],
    "image": ["png", "jpg", "tiff"],
    "ebook": ["epub"],
}
TEXTUAL = {"txt", "md", "html", "csv", "tsv", "json", "rtf"}


def group_of(fmt: str) -> str:
    for g, fs in GROUPS.items():
        if fmt in fs:
            return g
    return "other"


def ext_format(path: str | Path) -> str | None:
    return EXT_MAP.get(Path(path).suffix.lower().lstrip("."))


def _zip_kind(path: Path) -> str | None:
    try:
        with zipfile.ZipFile(path) as z:
            names = set(z.namelist())
            if "mimetype" in names:
                mt = z.read("mimetype").decode("ascii", "ignore").strip()
                return {
                    "application/epub+zip": "epub",
                    "application/vnd.oasis.opendocument.text": "odt",
                    "application/vnd.oasis.opendocument.spreadsheet": "ods",
                    "application/vnd.oasis.opendocument.presentation": "odp",
                }.get(mt, "zip")
            if any(n.startswith("word/") for n in names):
                return "docx"
            if any(n.startswith("xl/") for n in names):
                return "xlsx"
            if any(n.startswith("ppt/") for n in names):
                return "pptx"
            return "zip"
    except (zipfile.BadZipFile, OSError):
        return "corrupt-zip"


def _ole_kind(path: Path) -> str:
    """OLE2 (doc/xls/ppt): đoán theo stream name trong 64KB đầu."""
    try:
        data = path.read_bytes()[: 1 << 20]
    except OSError:
        return "ole"
    u = data.decode("utf-16-le", "ignore")
    if "WordDocument" in u:
        return "doc"
    if "Workbook" in u or "Book" in u:
        return "xls"
    if "PowerPoint Document" in u:
        return "ppt"
    if "EncryptedPackage" in u:
        return "office-encrypted"
    return "ole"


def sniff(path: str | Path) -> str | None:
    """Trả về mã định dạng thực theo nội dung (magic bytes)."""
    p = Path(path)
    try:
        with open(p, "rb") as f:
            head = f.read(8192)
    except OSError:
        return None
    if not head:
        return "empty"
    if head.startswith(b"%PDF") or b"%PDF-" in head[:1024]:
        return "pdf"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if head.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if head[:4] in (b"II*\x00", b"MM\x00*"):
        return "tiff"
    if head.startswith(b"PK\x03\x04") or head.startswith(b"PK\x05\x06"):
        return _zip_kind(p)
    if head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        return _ole_kind(p)
    if head.startswith(b"{\\rtf"):
        return "rtf"
    if b"\x00" in head[:4096] and not head.startswith((b"\xff\xfe", b"\xfe\xff")):
        return "binary"
    # văn bản: phân biệt html/json/csv/tsv/md/txt theo nội dung + extension
    text = head.decode("utf-8", "ignore").lstrip("﻿").lstrip()
    low = text[:512].lower()
    ext = ext_format(p)
    if low.startswith("<!doctype html") or low.startswith("<html") or ("<body" in low and "<" in low[:5]):
        return "html"
    if text[:1] in "[{":
        try:
            json.loads(p.read_text("utf-8-sig"))
            return "json"
        except (ValueError, OSError, UnicodeDecodeError):
            if ext == "json":
                return "corrupt-json"
    if ext in ("csv", "tsv", "md", "txt", "html", "json"):
        if ext == "json":
            return "corrupt-json"
        return ext
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t|")
        if text.count("\n") >= 1:
            return "tsv" if dialect.delimiter == "\t" else "csv"
    except csv.Error:
        pass
    return "txt"


def pdf_info(path: str | Path, password: str | None = None) -> dict:
    import pymupdf
    info = {"encrypted": False, "needs_password": False, "pages": 0, "signed": False, "ok": True}
    try:
        doc = pymupdf.open(str(path))
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": f"PDF hỏng hoặc không đọc được: {e}"}
    try:
        info["encrypted"] = bool(doc.is_encrypted or doc.needs_pass)
        if doc.needs_pass:
            if not password or not doc.authenticate(password):
                info["needs_password"] = True
                info["password_ok"] = False if password else None
                return info
            info["password_ok"] = True
        info["pages"] = doc.page_count
        try:
            info["signed"] = bool(doc.get_sigflags() and doc.get_sigflags() > 0)
        except Exception:  # noqa: BLE001
            pass
        info["metadata"] = {k: v for k, v in (doc.metadata or {}).items() if v}
        info["has_toc"] = bool(doc.get_toc())
    finally:
        doc.close()
    return info


def count_units(path: Path, fmt: str) -> dict:
    """Số trang/sheet/slide (ước tính nhanh, không cần engine nặng)."""
    try:
        if fmt == "pdf":
            import pymupdf
            with pymupdf.open(str(path)) as d:
                return {"unit": "trang", "count": d.page_count if not d.needs_pass else None}
        if fmt == "xlsx":
            import openpyxl
            wb = openpyxl.load_workbook(path, read_only=True)
            names = wb.sheetnames
            wb.close()
            return {"unit": "sheet", "count": len(names), "names": names}
        if fmt == "pptx":
            from pptx import Presentation
            return {"unit": "slide", "count": len(Presentation(str(path)).slides)}
        if fmt == "docx":
            with zipfile.ZipFile(path) as z:
                app = z.read("docProps/app.xml").decode("utf-8", "ignore") if "docProps/app.xml" in z.namelist() else ""
            import re
            m = re.search(r"<Pages>(\d+)</Pages>", app)
            return {"unit": "trang", "count": int(m.group(1)) if m else None, "estimated": True}
        if fmt == "tiff":
            from PIL import Image
            with Image.open(path) as im:
                return {"unit": "trang", "count": getattr(im, "n_frames", 1)}
        if fmt in ("png", "jpg"):
            return {"unit": "ảnh", "count": 1}
        if fmt == "epub":
            import pymupdf
            with pymupdf.open(str(path)) as d:
                return {"unit": "chương", "count": d.chapter_count}
    except Exception:  # noqa: BLE001
        return {"unit": None, "count": None}
    return {"unit": None, "count": None}


BLOCKED_STATUSES = ("corrupt", "unsupported", "missing", "no_permission", "not_ready", "too_large")


def apply_input_limits(info: dict, settings: dict) -> dict:
    """Giới hạn an toàn trong Cài đặt (kích thước tệp, số trang PDF) áp ngay lúc kiểm đầu vào — trước đây chỉ worker kiểm
    lúc chạy nên Kiểm tra đầu vào ghi "Sẵn sàng" cho tệp vượt giới hạn (BUG-1480). Cùng ngưỡng với worker.check_input_limits."""
    if info.get("status") in BLOCKED_STATUSES:
        return info
    max_mb = float(settings.get("max_file_mb") or 0)
    size = info.get("size") or 0
    if max_mb and size > max_mb * 1024 * 1024:
        info["status"] = "too_large"
        info["issues"] = info.get("issues", []) + [
            f"Tệp {size / 1048576:.1f} MB vượt giới hạn {max_mb:g} MB trong Cài đặt — tăng giới hạn hoặc bỏ tệp khỏi lô".replace(".", ",", 1)]
        return info
    pages = (info.get("pdf") or {}).get("pages")
    max_pages = int(settings.get("max_pages") or 0)
    if max_pages and pages and pages > max_pages:
        info["status"] = "too_large"
        info["issues"] = info.get("issues", []) + [
            f"Tệp có {pages} trang, vượt giới hạn {max_pages} trang trong Cài đặt — tăng giới hạn hoặc bỏ tệp khỏi lô"]
    return info


def inspect_file(path: str | Path, password: str | None = None) -> dict:
    """Kiểm nguồn: định dạng thực vs extension, hỏng, khóa, quyền đọc, file chưa sẵn sàng."""
    p = Path(path)
    r: dict = {"path": str(p), "name": p.name, "ext_format": ext_format(p), "issues": [], "status": "ok"}
    if not p.exists():
        r.update(status="missing", issues=["Không tìm thấy tệp"])
        return r
    if not os.access(p, os.R_OK):
        r.update(status="no_permission", issues=["Thiếu quyền đọc tệp"])
        return r
    st = p.stat()
    r["size"] = st.st_size
    r["mtime"] = st.st_mtime
    if p.name.startswith("~$") or p.suffix.lower() in (".crdownload", ".part", ".tmp", ".download"):
        r.update(status="not_ready", issues=["Tệp tạm/đang tải hoặc đang được mở bởi ứng dụng khác"])
        return r
    real = sniff(p)
    r["format"] = real
    if real in ("empty",):
        r.update(status="corrupt", issues=["Tệp rỗng (0 byte)"])
        return r
    if real in ("corrupt-zip", "corrupt-json", "binary", "zip", "ole", None):
        r.update(status="corrupt" if real and real.startswith("corrupt") else "unsupported",
                 issues=["Tệp hỏng hoặc không đọc được cấu trúc" if real and real.startswith("corrupt")
                         else "Định dạng không được hỗ trợ"])
        return r
    if real == "office-encrypted":
        r.update(status="needs_password", format=r["ext_format"],
                 issues=["Tệp Office được mã hóa bằng mật khẩu — hiện chưa hỗ trợ giải mã Office"])
        return r
    if r["ext_format"] and r["ext_format"] != real and not (
            {r["ext_format"], real} <= {"txt", "md", "csv", "tsv"}):
        r["issues"].append(f"Phần mở rộng .{p.suffix.lstrip('.')} nhưng nội dung thực là {FORMAT_LABEL.get(real, real)}")
        r["status"] = "mismatch"
    r["group"] = group_of(real)
    if real == "pdf":
        info = pdf_info(p, password)
        r["pdf"] = info
        if not info.get("ok", True):
            r.update(status="corrupt", issues=r["issues"] + [info.get("error", "PDF hỏng")])
            return r
        if info.get("needs_password"):
            r["status"] = "needs_password"
            r["issues"].append("PDF có khóa — cần nhập mật khẩu" if info.get("password_ok") is None
                               else "Mật khẩu PDF không đúng")
            return r
        if info.get("signed"):
            r["issues"].append("PDF có chữ ký số — thao tác chỉnh sửa có thể làm mất hiệu lực chữ ký")
        r["units"] = {"unit": "trang", "count": info.get("pages")}
    else:
        r["units"] = count_units(p, real)
        if real in ("docx", "xlsx", "pptx") and r["units"].get("count") is None and real != "docx":
            r.update(status="corrupt", issues=r["issues"] + ["Không mở được cấu trúc Office"])
    if real == "epub":
        try:
            with zipfile.ZipFile(p) as z:
                if "META-INF/encryption.xml" in z.namelist() or "META-INF/rights.xml" in z.namelist():
                    r["issues"].append("EPUB có DRM/mã hóa — chỉ xử lý được phần không mã hóa")
                    r["drm"] = True
        except zipfile.BadZipFile:
            pass
    return r


def read_text_any(path: Path, encoding: str = "auto") -> tuple[str, str]:
    """Đọc văn bản với mã hóa chỉ định hoặc tự nhận (utf-8, utf-16, cp1258, windows-1252...).

    Windows-1258 ghi chữ Việt bằng chữ gốc + dấu thanh kết hợp (ễ = ê + U+0303), nên giải mã ra chuỗi dấu rời: nhìn giống
    nhưng tìm / lọc theo chữ gõ bình thường không khớp (BUG-1479). Chuẩn hoá NFC (chữ dựng sẵn) cho riêng mã này."""
    text, enc = _decode_text(Path(path).read_bytes(), encoding)
    if str(enc).lower().replace("_", "-") in ("cp1258", "windows-1258"):
        import unicodedata
        text = unicodedata.normalize("NFC", text)
    return text, enc


def _decode_text(raw: bytes, encoding: str = "auto") -> tuple[str, str]:
    if encoding and encoding != "auto":
        return raw.decode(encoding, errors="replace"), encoding
    for bom, enc in ((b"\xef\xbb\xbf", "utf-8-sig"), (b"\xff\xfe", "utf-16"), (b"\xfe\xff", "utf-16")):
        if raw.startswith(bom):
            return raw.decode(enc), enc
    try:
        return raw.decode("utf-8"), "utf-8"
    except UnicodeDecodeError:
        pass
    try:
        from charset_normalizer import from_bytes
        best = from_bytes(raw).best()
        if best:
            return str(best), best.encoding
    except ImportError:
        pass
    return raw.decode("cp1258", errors="replace"), "cp1258"


def sniff_delimiter(sample: str) -> str:
    try:
        return csv.Sniffer().sniff(sample[:8192], delimiters=",;\t|").delimiter
    except csv.Error:
        return "\t" if sample.count("\t") > sample.count(",") else ","


def is_probably_text(b: bytes) -> bool:
    try:
        io.StringIO(b.decode("utf-8"))
        return True
    except UnicodeDecodeError:
        return False
