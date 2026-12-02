"""Quét thư mục an toàn, ghi tạm-rồi-commit, manifest, mở thư mục theo nền tảng (F02, F14)."""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import uuid
from pathlib import Path

from .config import platform_key
from .formats import EXT_MAP


def fingerprint(path: Path, full: bool = False) -> str:
    """Dấu vân tay nhanh: size + mtime + băm 1MB đầu/cuối (hoặc toàn bộ)."""
    st = path.stat()
    h = hashlib.sha256(f"{st.st_size}:{int(st.st_mtime)}".encode())
    with open(path, "rb") as f:
        if full or st.st_size <= 4 << 20:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        else:
            h.update(f.read(1 << 20))
            f.seek(-(1 << 20), os.SEEK_END)
            h.update(f.read(1 << 20))
    return h.hexdigest()[:32]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def scan_inputs(paths: list[str], *, recursive: bool = True, include_hidden: bool = False,
                exts: set[str] | None = None, exclude_dirs: list[str] | None = None,
                max_files: int = 20000) -> dict:
    """Mở rộng file/thư mục thành danh sách file; chống vòng lặp symlink và loại thư mục đầu ra."""
    files: list[dict] = []
    skipped: list[dict] = []
    seen_real: set[str] = set()
    visited_dirs: set[tuple] = set()
    excl = {str(Path(e).resolve()) for e in (exclude_dirs or []) if e}

    def is_hidden(p: Path) -> bool:
        if p.name.startswith("."):
            return True
        if platform_key() == "windows":
            try:
                import stat
                return bool(p.stat().st_file_attributes & stat.FILE_ATTRIBUTE_HIDDEN)  # type: ignore[attr-defined]
            except (OSError, AttributeError):
                return False
        return False

    def add_file(p: Path, root: Path | None):
        try:
            real = str(p.resolve())
        except OSError:
            skipped.append({"path": str(p), "reason": "Không phân giải được đường dẫn"})
            return
        if real in seen_real:
            skipped.append({"path": str(p), "reason": "Trùng tệp (cùng tệp vật lý)"})
            return
        ext = p.suffix.lower().lstrip(".")
        if exts and EXT_MAP.get(ext) not in exts and ext not in exts:
            skipped.append({"path": str(p), "reason": "Bị lọc theo định dạng"})
            return
        seen_real.add(real)
        rel = str(p.relative_to(root)) if root else p.name
        files.append({"path": str(p), "root": str(root) if root else str(p.parent), "rel": rel})

    for raw in paths:
        p = Path(raw).expanduser()
        if not p.exists():
            skipped.append({"path": raw, "reason": "Không tồn tại"})
            continue
        if p.is_file():
            add_file(p, None)
            continue
        root = p
        stack = [p]
        while stack and len(files) < max_files:
            d = stack.pop()
            try:
                st = d.stat()
            except OSError:
                continue
            ident = (st.st_dev, st.st_ino)
            if ident in visited_dirs:
                skipped.append({"path": str(d), "reason": "Vòng lặp symlink — bỏ qua"})
                continue
            visited_dirs.add(ident)
            if str(d.resolve()) in excl:
                skipped.append({"path": str(d), "reason": "Thư mục đầu ra nằm trong cây nguồn — bỏ qua"})
                continue
            try:
                entries = sorted(d.iterdir(), key=lambda x: x.name.lower())
            except PermissionError:
                skipped.append({"path": str(d), "reason": "Thiếu quyền đọc thư mục"})
                continue
            for e in entries:
                if not include_hidden and is_hidden(e):
                    continue
                if e.name.startswith(".taki-tmp"):
                    continue
                if e.is_dir():
                    if recursive:
                        stack.append(e)
                elif e.is_file():
                    add_file(e, root)
    return {"files": files, "skipped": skipped, "truncated": len(files) >= max_files}


class StagingArea:
    """Thư mục tạm cùng filesystem với đích; cô lập theo task."""

    def __init__(self, dest_dir: Path, task_id: str):
        self.dest_dir = Path(dest_dir)
        self.dest_dir.mkdir(parents=True, exist_ok=True)
        self.path = self.dest_dir / f".taki-tmp-{task_id}-{uuid.uuid4().hex[:6]}"
        self.path.mkdir()

    def cleanup(self):
        shutil.rmtree(self.path, ignore_errors=True)


def free_space(path: Path) -> int:
    p = Path(path)
    while not p.exists() and p != p.parent:
        p = p.parent
    try:
        return shutil.disk_usage(p).free
    except OSError:
        return -1


def can_write(dir_path: Path) -> tuple[bool, str]:
    d = Path(dir_path)
    probe = d
    while not probe.exists() and probe != probe.parent:
        probe = probe.parent
    if not os.access(probe, os.W_OK):
        return False, f"Không có quyền ghi vào {probe}"
    return True, ""


def commit(tmp_file: Path, final: Path, policy: str = "suffix", taken: set | None = None) -> Path | None:
    """Đưa tệp từ vùng tạm sang đích: rename nguyên tử; xử lý trùng theo policy."""
    from .naming import unique_path
    final = Path(final)
    final.parent.mkdir(parents=True, exist_ok=True)
    if final.exists():
        if policy == "skip":
            return None
        if policy == "suffix":
            final = unique_path(final, taken)
    os.replace(tmp_file, final)  # ghi đè nguyên tử nếu policy=overwrite
    return final


def write_manifest(folder: Path, entries: list[dict], meta: dict) -> Path:
    m = folder / "manifest.taki.json"
    tmp = m.with_suffix(".tmp")
    tmp.write_text(json.dumps({**meta, "files": entries}, ensure_ascii=False, indent=2), "utf-8")
    os.replace(tmp, m)
    return m


def open_in_os(path: str, reveal: bool = False) -> bool:
    p = Path(path)
    if not p.exists():
        return False
    pk = platform_key()
    try:
        if pk == "windows":
            if reveal and p.is_file():
                subprocess.Popen(["explorer", "/select,", str(p)])
            else:
                os.startfile(str(p))  # type: ignore[attr-defined]
        elif pk == "macos":
            subprocess.Popen(["open", "-R", str(p)] if reveal and p.is_file() else ["open", str(p)])
        else:
            target = p.parent if reveal and p.is_file() else p
            opener = shutil.which("xdg-open") or shutil.which("gio")
            if not opener:
                return False
            subprocess.Popen([opener, str(target)] if "xdg" in opener else [opener, "open", str(target)],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return True
    except OSError:
        return False
