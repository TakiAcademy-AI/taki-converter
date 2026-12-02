"""Thư mục dữ liệu ứng dụng và cài đặt (F17)."""
from __future__ import annotations

import json
import os
import platform
import sys
import threading
from pathlib import Path

_LOCK = threading.Lock()

DEFAULT_SETTINGS = {
    "language": "vi",
    "theme": "system",          # system | light | dark
    "workers": max(1, min(4, (os.cpu_count() or 2) // 2)),
    "task_timeout_sec": 900,
    "max_file_mb": 1024,
    "max_pages": 5000,
    "max_container_depth": 3,
    "memory_limit_mb": 2048,
    "temp_quota_mb": 4096,
    "history_days": 180,
    "keep_temp_on_error": False,   # chế độ chẩn đoán
    "fallback_font": "DejaVu Sans",
    "ocr_lang": "vie+eng",
    "ocr_dpi": 300,
    "log_redact_paths": True,
    "include_hidden_files": False,
    "default_output_mode": "beside",   # beside | folder | mirror
    "default_output_dir": "",
    "name_template": "{name}.{format}",
    "conflict_policy": "suffix",       # suffix | skip | overwrite
    "allow_online_downloads": False,
    "onboarding_done": False,
    "font_size": 14,
    "report_hide_paths": True,
    "taki_apps": {"office_viet": "", "image_batch": "", "knowledge_os_inbox": ""},
}


def platform_key() -> str:
    s = sys.platform
    if s.startswith("win"):
        return "windows"
    if s == "darwin":
        return "macos"
    return "linux"


def app_data_dir() -> Path:
    override = os.environ.get("TAKI_CONVERTER_HOME")
    if override:
        p = Path(override)
    else:
        pk = platform_key()
        home = Path.home()
        if pk == "windows":
            p = Path(os.environ.get("APPDATA", home / "AppData" / "Roaming")) / "TAKI Converter"
        elif pk == "macos":
            p = home / "Library" / "Application Support" / "TAKI Converter"
        else:
            p = Path(os.environ.get("XDG_DATA_HOME", home / ".local" / "share")) / "taki-converter"
    p.mkdir(parents=True, exist_ok=True)
    for sub in ("cache", "tmp", "logs", "ocr-packs", "uploads", "outputs", "sessions"):
        (p / sub).mkdir(exist_ok=True)
    return p


def settings_path() -> Path:
    return app_data_dir() / "settings.json"


def load_settings() -> dict:
    with _LOCK:
        data = dict(DEFAULT_SETTINGS)
        sp = settings_path()
        if sp.exists():
            try:
                stored = json.loads(sp.read_text("utf-8"))
                data.update({k: v for k, v in stored.items() if k in DEFAULT_SETTINGS})
            except (OSError, ValueError):
                pass
        if not data["default_output_dir"]:
            data["default_output_dir"] = str(app_data_dir() / "outputs")
        return data


def save_settings(patch: dict) -> dict:
    cur = load_settings()
    for k, v in patch.items():
        if k in DEFAULT_SETTINGS:
            cur[k] = v
    with _LOCK:
        tmp = settings_path().with_suffix(".tmp")
        tmp.write_text(json.dumps(cur, ensure_ascii=False, indent=2), "utf-8")
        os.replace(tmp, settings_path())
    return cur


def system_info() -> dict:
    return {
        "platform": platform_key(),
        "os": platform.platform(),
        "python": platform.python_version(),
        "machine": platform.machine(),
        "data_dir": str(app_data_dir()),
    }
