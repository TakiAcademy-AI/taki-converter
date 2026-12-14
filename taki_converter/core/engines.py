"""Phát hiện engine cục bộ và phiên bản (F01, F17)."""
from __future__ import annotations

import functools
import importlib
import os
import shutil
import subprocess
from pathlib import Path

from .config import app_data_dir, platform_key
from .proc import NO_WINDOW

_SOFFICE_CANDIDATES = {
    "macos": ["/Applications/LibreOffice.app/Contents/MacOS/soffice"],
    "windows": [r"C:\Program Files\LibreOffice\program\soffice.exe",
                r"C:\Program Files (x86)\LibreOffice\program\soffice.exe"],
    "linux": ["/usr/bin/soffice", "/usr/lib/libreoffice/program/soffice", "/opt/libreoffice/program/soffice",
              "/snap/bin/libreoffice"],
}
_TESS_CANDIDATES = {
    "windows": [r"C:\Program Files\Tesseract-OCR\tesseract.exe"],
    "macos": ["/opt/homebrew/bin/tesseract", "/usr/local/bin/tesseract"],
    "linux": [],
}
_GS_NAMES = {"windows": ["gswin64c", "gswin32c", "gs"], "macos": ["gs"], "linux": ["gs"]}


def _run(cmd: list[str], timeout: int = 20) -> str:
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, **NO_WINDOW)
        return (r.stdout or "") + (r.stderr or "")
    except (OSError, subprocess.SubprocessError):
        return ""


def _which(names: list[str], extra: list[str] | None = None, env: str | None = None) -> str | None:
    if env and os.environ.get(env) and Path(os.environ[env]).exists():
        return os.environ[env]
    for n in names:
        p = shutil.which(n)
        if p:
            return p
    for c in extra or []:
        if Path(c).exists():
            return c
    return None


def soffice_path() -> str | None:
    return _which(["soffice", "libreoffice"], _SOFFICE_CANDIDATES.get(platform_key()), "TAKI_SOFFICE")


def tesseract_path() -> str | None:
    return _which(["tesseract"], _TESS_CANDIDATES.get(platform_key()), "TAKI_TESSERACT")


def gs_path() -> str | None:
    return _which(_GS_NAMES[platform_key()], None, "TAKI_GS")


def verapdf_path() -> str | None:
    """Chỉ tìm veraPDF. Dùng trong worker thay cho detect_engines(): hàm đó import pdf2docx → OpenCV + numpy/OpenBLAS để đọc
    phiên bản, đủ làm worker (có giới hạn bộ nhớ) chết không để lại lỗi — "Worker lỗi:" trống khi tạo PDF/A (BUG-1468)."""
    return _which(["verapdf"], None, "TAKI_VERAPDF")


def tessdata_dirs() -> list[Path]:
    dirs = [app_data_dir() / "ocr-packs"]
    if os.environ.get("TESSDATA_PREFIX"):
        dirs.append(Path(os.environ["TESSDATA_PREFIX"]))
    for d in ("/usr/share/tesseract-ocr/5/tessdata", "/usr/share/tesseract-ocr/4.00/tessdata",
              "/usr/share/tessdata", "/opt/homebrew/share/tessdata", "/usr/local/share/tessdata",
              r"C:\Program Files\Tesseract-OCR\tessdata"):
        dirs.append(Path(d))
    return [d for d in dirs if d.exists()]


def ocr_languages() -> list[dict]:
    """Gói ngôn ngữ OCR: mã, vị trí, kích thước, nguồn (hệ thống/ứng dụng)."""
    seen: dict[str, dict] = {}
    for d in tessdata_dirs():
        for f in sorted(d.glob("*.traineddata")):
            code = f.stem
            if code in seen:
                continue
            seen[code] = {"code": code, "path": str(f), "size": f.stat().st_size,
                          "source": "app" if d == app_data_dir() / "ocr-packs" else "system"}
    return list(seen.values())


def tessdata_for(langs: str) -> str | None:
    """Thư mục tessdata chứa đủ các ngôn ngữ yêu cầu (ưu tiên gói của ứng dụng)."""
    need = [x for x in langs.split("+") if x]
    for d in tessdata_dirs():
        if all((d / f"{x}.traineddata").exists() for x in need):
            return str(d)
    return None


def _py_version(mod: str, attr: str = "__version__") -> str | None:
    try:
        m = importlib.import_module(mod)
    except Exception:
        return None
    v = getattr(m, attr, None)
    if mod == "pymupdf":
        v = getattr(m, "VersionBind", None) or v
    return str(v) if v else "có"


def find_font(family: str = "DejaVu Sans") -> str | None:
    """Tìm file font hỗ trợ tiếng Việt cho lớp chữ OCR / watermark."""
    env = os.environ.get("TAKI_FONT")
    if env and Path(env).exists():
        return env
    fc = shutil.which("fc-match")
    if fc:
        out = _run([fc, "-f", "%{file}", family]).strip()
        if out and Path(out).exists():
            return out
    for c in ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/Library/Fonts/Arial Unicode.ttf",
              "/System/Library/Fonts/Supplemental/Arial.ttf", r"C:\Windows\Fonts\arial.ttf",
              r"C:\Windows\Fonts\segoeui.ttf"):
        if Path(c).exists():
            return c
    return None


@functools.lru_cache(maxsize=1)
def detect_engines() -> dict:
    eng: dict[str, dict] = {}

    def add(key, label, path, version, purpose, required_for):
        eng[key] = {"id": key, "label": label, "available": bool(path or version), "path": path,
                    "version": version, "purpose": purpose, "required_for": required_for}

    so = soffice_path()
    so_v = None
    if so:
        so_v = _run([so, "--version"], 60).strip().split("\n")[0][:80] or "không đọc được phiên bản"
    add("libreoffice", "LibreOffice (headless)", so, so_v, "Office/ODF/RTF ↔ PDF/DOCX, bảng tính, slide",
        ["office", "sheet-legacy", "slides"])
    tp = tesseract_path()
    add("tesseract", "Tesseract OCR", tp, (_run([tp, "--version"]).split("\n")[0] if tp else None),
        "OCR Việt/Anh offline", ["ocr"])
    pd = shutil.which("pandoc") or os.environ.get("TAKI_PANDOC")
    add("pandoc", "Pandoc", pd, (_run([pd, "--version"]).split("\n")[0] if pd else None),
        "DOCX/Markdown/HTML/EPUB", ["text", "epub"])
    g = gs_path()
    add("ghostscript", "Ghostscript", g, (_run([g, "--version"]).strip() if g else None),
        "Nén PDF, tạo PDF/A", ["compress-gs", "pdfa"])
    q = shutil.which("qpdf")
    add("qpdf", "qpdf", q, (_run([q, "--version"]).split("\n")[0] if q else None),
        "Kiểm cấu trúc PDF", ["pdf-check"])
    vp = verapdf_path()
    add("verapdf", "veraPDF", vp, ("có" if vp else None), "Xác thực PDF/A độc lập", ["pdfa-validate"])
    for key, mod, label, purpose in (
        ("pymupdf", "pymupdf", "PyMuPDF (MuPDF)", "Đọc/ghi/render PDF, EPUB"),
        ("pdfplumber", "pdfplumber", "pdfplumber", "Nhận diện bảng trong PDF"),
        ("pdf2docx", "pdf2docx", "pdf2docx", "PDF → DOCX giữ bố cục"),
        ("openpyxl", "openpyxl", "openpyxl", "Đọc/ghi XLSX"),
        ("python-docx", "docx", "python-docx", "Đọc/ghi DOCX"),
        ("python-pptx", "pptx", "python-pptx", "Đọc/ghi PPTX"),
        ("pillow", "PIL", "Pillow", "Xử lý ảnh"),
    ):
        v = _py_version(mod)
        add(key, label, mod if v else None, v, purpose, [])
    return eng


def refresh_engines() -> dict:
    detect_engines.cache_clear()
    return detect_engines()


def has(engine: str) -> bool:
    return detect_engines().get(engine, {}).get("available", False)
