"""Hạ tầng chung cho các bộ chuyển đổi."""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from ..core.proc import NO_WINDOW


class ConvertError(Exception):
    """Lỗi có mã dễ hiểu cho người dùng."""

    def __init__(self, code: str, message: str, hint: str = "", detail: str = ""):
        super().__init__(message)
        self.code = code
        self.message = message
        self.hint = hint
        self.detail = detail   # chữ kỹ thuật (stderr của engine…): chỉ ghi vào nhật ký chẩn đoán, không hiện làm thông điệp lỗi


@dataclass
class Ctx:
    options: dict = field(default_factory=dict)
    passwords: dict = field(default_factory=dict)       # path -> password (chỉ trong phiên)
    settings: dict = field(default_factory=dict)
    warnings: list = field(default_factory=list)
    on_progress: Callable[[int, int, str], None] | None = None
    work_dir: Path | None = None

    def warn(self, message: str, *, kind: str = "general", page: int | None = None, severity: str = "warning",
             predicted: bool = False, **extra):
        w = {"message": message, "kind": kind, "severity": severity,
             "phase": "dự báo" if predicted else "sau xuất"}
        if page is not None:
            w["page"] = page
        w.update(extra)
        if w not in self.warnings:
            self.warnings.append(w)

    def progress(self, done: int, total: int, label: str = ""):
        if self.on_progress:
            self.on_progress(done, total, label)

    def password_for(self, path: Path | str) -> str | None:
        return self.passwords.get(str(path)) or self.passwords.get("*")

    def tmp(self, suffix: str = "") -> Path:
        base = self.work_dir or Path(tempfile.gettempdir())
        d = base / f"w-{uuid.uuid4().hex[:8]}"
        d.mkdir(parents=True, exist_ok=True)
        return d / f"tmp{suffix}" if suffix else d


def out(path: Path, fmt: str, **meta) -> dict:
    return {"path": str(path), "format": fmt, **meta}


def run_cmd(cmd: list[str], timeout: int = 600, cwd: str | None = None, env: dict | None = None) -> subprocess.CompletedProcess:
    try:
        r = subprocess.run(cmd, capture_output=True, timeout=timeout, cwd=cwd,
                           env={**os.environ, **(env or {})}, **NO_WINDOW)
    except subprocess.TimeoutExpired as e:
        raise ConvertError("E_TIMEOUT", f"Engine {Path(cmd[0]).name} quá thời gian {timeout}s",
                           "Tăng thời gian chờ trong Cài đặt hoặc chia nhỏ tệp") from e
    except FileNotFoundError as e:
        raise ConvertError("E_ENGINE_MISSING", f"Không tìm thấy engine {cmd[0]}",
                           "Cài thành phần trong màn hình Năng lực") from e
    return r


def soffice_convert(src: Path, out_dir: Path, target: str, timeout: int = 600, filter_opts: str | None = None) -> Path:
    """Gọi LibreOffice headless với hồ sơ người dùng riêng (cho phép chạy song song)."""
    from ..core.engines import soffice_path
    so = soffice_path()
    if not so:
        raise ConvertError("E_ENGINE_MISSING", "Chưa cài LibreOffice", "Cài LibreOffice rồi bấm Kiểm tra lại engine")
    profile = Path(tempfile.mkdtemp(prefix="taki-lo-"))
    out_dir.mkdir(parents=True, exist_ok=True)
    conv = target + (f":{filter_opts}" if filter_opts else "")
    try:
        r = run_cmd([so, f"-env:UserInstallation={profile.as_uri()}", "--headless", "--norestore", "--nolockcheck",
                     "--convert-to", conv, "--outdir", str(out_dir), str(src)], timeout=timeout)
    finally:
        shutil.rmtree(profile, ignore_errors=True)
    ext = target.split(":")[0]
    produced = out_dir / f"{src.stem}.{ext}"
    if not produced.exists() or produced.stat().st_size == 0:
        msg = (r.stderr or b"").decode("utf-8", "ignore").strip()[-300:]
        raise ConvertError("E_CONVERT", f"LibreOffice không tạo được {ext.upper()}" + (f": {msg}" if msg else ""),
                           "Tệp có thể hỏng, có mật khẩu hoặc chứa thành phần không hỗ trợ")
    return produced


def parse_pages(spec: str | None, total: int) -> list[int]:
    """'1-3,5,8-' → danh sách trang 0-based. Rỗng/'all' = tất cả. Hỗ trợ 'odd', 'even'."""
    if not spec or str(spec).strip().lower() in ("all", "*", "tất cả"):
        return list(range(total))
    s = str(spec).strip().lower()
    if s in ("odd", "lẻ"):
        return list(range(0, total, 2))
    if s in ("even", "chẵn"):
        return list(range(1, total, 2))
    pages: list[int] = []
    for part in s.replace(" ", "").split(","):
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            start = int(a) if a else 1
            end = int(b) if b else total
            step = 1 if end >= start else -1
            rng = range(start, end + step, step)
        else:
            rng = [int(part)]
        for n in rng:
            if 1 <= n <= total:
                pages.append(n - 1)
            else:
                raise ConvertError("E_PAGE_RANGE", f"Trang {n} vượt quá tổng {total} trang")
    return pages


def open_pdf(path: Path, ctx: Ctx):
    import pymupdf
    try:
        doc = pymupdf.open(str(path))
    except Exception as e:  # noqa: BLE001
        raise ConvertError("E_CORRUPT", f"Không mở được PDF: {e}") from e
    if doc.needs_pass:
        pw = ctx.password_for(path)
        if not pw or not doc.authenticate(pw):
            doc.close()
            raise ConvertError("E_PASSWORD", "PDF có khóa: thiếu hoặc sai mật khẩu", "Nhập mật khẩu ở hàng đợi")
    return doc


def safe_stem(s: str) -> str:
    from ..core.naming import sanitize_component
    return sanitize_component(s)[0]
