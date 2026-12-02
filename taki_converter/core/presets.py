"""Preset mẫu, xuất/nhập, phiên bản, kiểm thiếu thành phần (F15)."""
from __future__ import annotations

import json
from copy import deepcopy

from .. import SCHEMA_VERSION
from .capability import OP_INDEX, op_status, validate_pipeline
from .store import Store

BUILTIN = [
    {"id": "khoa-hoc", "name": "Đóng gói khóa học", "short": "Word + Slide + Ảnh → PDF có số trang",
     "description": "Word/Slide/Excel → PDF, đánh số trang, đóng dấu bản quyền (dùng thêm Công cụ PDF → Gộp để ra một bộ có bookmark)",
     "pipelines": [[{"op": "auto.to_pdf"}, {"op": "pdf.page_numbers", "options": {"format": "Trang {n}/{total}"}},
                    {"op": "pdf.watermark", "options": {"text": "TAKI Academy", "opacity": 0.12, "font_size": 40}}]],
     "output": {"mode": "folder", "template": "{name}.{format}"}},
    {"id": "ai-agent", "name": "Tài liệu cho AI Agent", "short": "Tài liệu → Markdown có nguồn",
     "description": "Mọi tài liệu → Markdown có ghi nguồn, đánh dấu trang, tự OCR bản scan",
     "pipelines": [[{"op": "auto.to_md", "options": {"auto_ocr": True}}]],
     "output": {"mode": "mirror", "template": "{name}.{format}"}},
    {"id": "so-hoa", "name": "Số hóa hồ sơ", "short": "Scan → PDF tìm kiếm được",
     "description": "Scan/ảnh → OCR Việt+Anh → PDF tìm kiếm được → nén → PDF/A-2b",
     "pipelines": [[{"op": "ocr.to_pdf", "options": {"lang": "vie+eng", "deskew": True}},
                    {"op": "pdf.compress", "options": {"preset": "print"}},
                    {"op": "pdfa.create", "options": {"profile": "PDF/A-2b"}}]],
     "output": {"mode": "mirror", "template": "{name}_so-hoa.{format}"}},
    {"id": "boc-bang", "name": "Bóc bảng báo cáo", "short": "PDF → XLSX",
     "description": "Trích bảng từ PDF có chữ hoặc scan → XLSX, giữ mã có số 0 đầu",
     "pipelines": [[{"op": "tables.to_xlsx"}]], "output": {"mode": "folder", "template": "{name}.{format}"}},
    {"id": "email", "name": "Gửi hồ sơ qua email", "short": "Tài liệu → PDF → Nén PDF",
     "description": "Chuyển về PDF và nén dưới 5 MB mỗi tệp",
     "pipelines": [[{"op": "auto.to_pdf"}, {"op": "pdf.compress", "options": {"preset": "email", "target_kb": 5000}}]],
     "output": {"mode": "folder", "template": "{name}_email.{format}"}},
    {"id": "slide-content", "name": "Xuất slide cho Content", "short": "PPTX → PNG theo slide",
     "description": "Slide → PNG 1920px (đánh số 001…) và PDF từ cùng nguồn",
     "pipelines": [[{"op": "slides.to_png", "options": {"width_px": 1920}}], [{"op": "slides.to_pdf"}]],
     "output": {"mode": "folder", "template": "{name}.{format}"}},
]
PRIVATE_KEYS = {"user_password", "owner_password", "password", "dir", "default_output_dir", "template_path"}


def ensure_builtin(store: Store):
    have = {p["id"] for p in store.presets()}
    for p in BUILTIN:
        if p["id"] not in have:
            store.save_preset(deepcopy(p), p["id"], builtin=True)


def preset_check(data: dict) -> dict:
    """Bước nào thiếu thành phần / không tương thích — preset vẫn được lưu và mở lại."""
    problems = []
    steps_status = []
    for pi, steps in enumerate(data.get("pipelines") or []):
        for i, st in enumerate(steps, 1):
            op = OP_INDEX.get(st.get("op"))
            if not op:
                steps_status.append({"pipeline": pi, "step": i, "op": st.get("op"), "status": "unavailable",
                                     "hint": "Tuyến không có trong phiên bản này"})
                continue
            s = op_status(op)
            steps_status.append({"pipeline": pi, "step": i, "op": op["id"], "label": op["label"],
                                 "status": s["status"], "hint": s["hint"], "missing": s["missing"]})
        problems += [{"pipeline": pi, **p} for p in validate_pipeline(steps)]
    return {"ok": not problems and all(s["status"] in ("ready", "unverified") for s in steps_status),
            "steps": steps_status, "problems": problems}


def _scrub(obj):
    if isinstance(obj, dict):
        return {k: _scrub(v) for k, v in obj.items() if k not in PRIVATE_KEYS}
    if isinstance(obj, list):
        return [_scrub(x) for x in obj]
    return obj


def export_preset(store: Store, pid: str) -> dict:
    p = store.preset(pid)
    if not p:
        raise KeyError(pid)
    data = _scrub(deepcopy(p["data"]))
    data.pop("id", None)
    return {"taki_preset": 1, "schema_version": SCHEMA_VERSION, "exported_version": p["version"], "preset": data}


def import_preset(store: Store, payload: dict | str) -> dict:
    if isinstance(payload, str):
        payload = json.loads(payload)
    data = payload.get("preset") if "preset" in payload else payload
    if not data or not data.get("name") or "pipelines" not in data:
        raise ValueError("Tệp preset không hợp lệ (thiếu tên hoặc pipelines)")
    data = _scrub(data)
    data.pop("id", None)
    data["imported"] = True
    saved = store.save_preset(data)
    return {"preset": saved, "check": preset_check(saved["data"])}


def duplicate(store: Store, pid: str) -> dict:
    p = store.preset(pid)
    d = deepcopy(p["data"])
    d.pop("id", None)
    d["name"] = d["name"] + " (bản sao)"
    return store.save_preset(d)
