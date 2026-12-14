"""Kết nối bộ TAKI: TAKI Office Việt, TAKI Image Batch, TAKI Knowledge OS (F18).
Khi ứng dụng đích chưa cài: mở thư mục hoặc tạo gói thủ công (.zip)."""
from __future__ import annotations

import datetime as _dt
import shutil
import subprocess
import zipfile
from pathlib import Path

from .config import app_data_dir, load_settings, platform_key
from .fsutil import open_in_os

APPS = {
    "office_viet": {"label": "TAKI Office Việt", "exe": ["taki-office-viet", "TAKI Office Việt", "taki-office"],
                    "accepts": ["docx", "xlsx", "pptx", "pdf", "md", "txt", "csv"]},
    "image_batch": {"label": "TAKI Image Batch", "exe": ["taki-image-batch", "TAKI Image Batch"],
                    "accepts": ["png", "jpg", "jpeg", "tiff"]},
    "knowledge_os": {"label": "TAKI Knowledge OS", "exe": ["taki-knowledge-os"], "accepts": ["md"]},
}


def _find_exe(key: str) -> str | None:
    s = load_settings().get("taki_apps", {})
    configured = s.get(key)
    if configured and Path(configured).exists():
        return configured
    for name in APPS[key]["exe"]:
        p = shutil.which(name)
        if p:
            return p
    if platform_key() == "macos":
        for name in APPS[key]["exe"]:
            app = Path("/Applications") / f"{name}.app"
            if app.exists():
                return str(app)
    return None


def status() -> dict:
    s = load_settings().get("taki_apps", {})
    return {k: {"label": v["label"], "installed": bool(_find_exe(k)), "path": _find_exe(k),
                "inbox": s.get("knowledge_os_inbox") if k == "knowledge_os" else None} for k, v in APPS.items()}


def _package(files: list[str], name: str, dest_dir: str | None = None) -> Path:
    # Trước đây luôn ghi vào thư mục dữ liệu ẩn của app → người dùng không tìm thấy gói (BUG-1469); nay ưu tiên nơi họ chọn
    d = Path(dest_dir).expanduser() if dest_dir else app_data_dir() / "outputs" / "goi-taki"
    d.mkdir(parents=True, exist_ok=True)
    z = d / f"{name}_{_dt.datetime.now():%Y%m%d-%H%M%S}.zip"
    with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in files:
            p = Path(f)
            if p.is_dir():
                for x in p.rglob("*"):
                    if x.is_file():
                        zf.write(x, x.relative_to(p.parent))
            elif p.exists():
                zf.write(p, p.name)
    return z


def send(key: str, files: list[str], dest_dir: str | None = None) -> dict:
    if key not in APPS:
        raise ValueError("Ứng dụng TAKI không hợp lệ")
    app = APPS[key]
    files = [f for f in files if Path(f).exists() and (Path(f).is_dir() or
                                                         Path(f).suffix.lower().lstrip(".") in app["accepts"])]
    if not files:
        return {"ok": False, "message": f"Không có tệp phù hợp để gửi sang {app['label']}"}
    if key == "knowledge_os":
        inbox = load_settings().get("taki_apps", {}).get("knowledge_os_inbox")
        if inbox:
            Path(inbox).mkdir(parents=True, exist_ok=True)
            for f in files:
                shutil.copy2(f, Path(inbox) / Path(f).name)
            return {"ok": True, "mode": "inbox", "message": f"Đã chép {len(files)} tệp Markdown vào hộp thư Knowledge OS",
                    "path": inbox}
    exe = _find_exe(key)
    if exe:
        try:
            if exe.endswith(".app"):
                subprocess.Popen(["open", "-a", exe, *files])
            else:
                subprocess.Popen([exe, *files])
            return {"ok": True, "mode": "app", "message": f"Đã mở trong {app['label']}"}
        except OSError as e:
            return {"ok": False, "message": f"Không mở được {app['label']}: {e}"}
    z = _package(files, key, dest_dir)
    opened = open_in_os(str(z), reveal=True)
    return {"ok": True, "mode": "package", "path": str(z),
            "message": f"{app['label']} chưa cài — đã tạo gói thủ công {z.name} tại {z.parent}"
                       + ("" if opened else " (không tự mở được thư mục trên máy này)")}
