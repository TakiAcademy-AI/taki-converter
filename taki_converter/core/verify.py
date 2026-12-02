"""Kiểm định đầu ra: loại file thực, mở lại, số đơn vị, nội dung tối thiểu (F12)."""
from __future__ import annotations

import json
import zipfile
from pathlib import Path

from .formats import sniff


def verify_output(path: str | Path, expected_fmt: str, meta: dict | None = None, password: str | None = None) -> dict:
    p = Path(path)
    meta = meta or {}
    checks: list[dict] = []
    warnings: list[str] = []

    def chk(label, ok, detail=""):
        checks.append({"label": label, "ok": bool(ok), "detail": detail})
        return ok

    if expected_fmt == "dir":
        ok = p.is_dir() and any(p.rglob("*"))
        chk("Thư mục có nội dung", ok)
        return {"ok": ok, "checks": checks, "warnings": warnings, "units": sum(1 for _ in p.rglob("*") if _.is_file())}
    if not chk("Tệp tồn tại", p.exists()):
        return {"ok": False, "checks": checks, "warnings": warnings}
    size = p.stat().st_size
    if not chk("Kích thước > 0", size > 0, f"{size} byte"):
        return {"ok": False, "checks": checks, "warnings": warnings}
    real = sniff(p)
    fam_ok = real == expected_fmt or (expected_fmt in ("txt", "md", "csv", "tsv", "html") and real in
                                      ("txt", "md", "csv", "tsv", "html"))
    chk("Định dạng thực đúng", fam_ok, f"thực tế: {real}")
    units = None
    try:
        if expected_fmt == "pdf":
            import pymupdf
            doc = pymupdf.open(str(p))
            if doc.needs_pass:
                ok_pw = bool(password and doc.authenticate(password)) or bool(meta.get("encrypted"))
                chk("Mở lại (có mật khẩu)", ok_pw)
                if not password:
                    units = None
                    doc.close()
                    return {"ok": all(c["ok"] for c in checks), "checks": checks, "warnings": warnings, "units": None}
            units = doc.page_count
            chk("Mở lại được, có trang", units > 0, f"{units} trang")
            # render thử trang đầu
            try:
                doc[0].get_pixmap(dpi=20)
                chk("Render trang đầu", True)
            except Exception as e:  # noqa: BLE001
                chk("Render trang đầu", False, str(e))
            if meta.get("searchable"):
                has_text = any(doc[i].get_text().strip() for i in range(min(units, 50)))
                chk("Có lớp chữ tìm kiếm", has_text)
            doc.close()
        elif expected_fmt == "docx":
            from docx import Document
            d = Document(str(p))
            units = len(d.paragraphs) + len(d.tables)
            chk("Mở lại DOCX", True, f"{len(d.paragraphs)} đoạn, {len(d.tables)} bảng")
            if units == 0:
                warnings.append("DOCX không có đoạn văn nào")
        elif expected_fmt == "xlsx":
            import openpyxl
            wb = openpyxl.load_workbook(p, read_only=True)
            units = len(wb.sheetnames)
            chk("Mở lại XLSX", units > 0, f"{units} sheet")
            wb.close()
        elif expected_fmt == "pptx":
            from pptx import Presentation
            units = len(Presentation(str(p)).slides)
            chk("Mở lại PPTX", units > 0, f"{units} slide")
        elif expected_fmt in ("png", "jpg"):
            from PIL import Image
            with Image.open(p) as im:
                im.verify()
            with Image.open(p) as im:
                units = 1
                chk("Mở lại ảnh", True, f"{im.width}×{im.height}")
        elif expected_fmt == "epub":
            with zipfile.ZipFile(p) as z:
                mt = z.read("mimetype").decode().strip()
                chk("Mimetype EPUB", mt == "application/epub+zip")
                units = sum(1 for n in z.namelist() if n.endswith((".xhtml", ".html")))
        elif expected_fmt == "json":
            data = json.loads(p.read_text("utf-8"))
            units = len(data) if isinstance(data, (list, dict)) else 1
            chk("JSON hợp lệ", True, f"{units} phần tử")
        elif expected_fmt in ("csv", "tsv", "txt", "md", "html"):
            t = p.read_text("utf-8-sig")
            units = t.count("\n") + 1
            chk("Đọc được UTF-8", True, f"{units} dòng")
            if not t.strip():
                warnings.append("Tệp văn bản rỗng")
        else:
            chk("Kiểm tra cơ bản", True)
    except Exception as e:  # noqa: BLE001
        chk("Mở lại tệp", False, str(e)[:200])
    exp_units = meta.get("units")
    if exp_units and units and expected_fmt == "pdf" and exp_units != units:
        warnings.append(f"Số trang {units} khác dự kiến {exp_units}")
    return {"ok": all(c["ok"] for c in checks), "checks": checks, "warnings": warnings, "units": units, "size": size,
            "real_format": real}
