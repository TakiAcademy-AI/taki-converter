"""Báo cáo lô dạng CSV (F13) — có lựa chọn ẩn đường dẫn."""
from __future__ import annotations

import csv
import datetime as _dt
import io
import json
from pathlib import Path

from .jobs import STATUS_VI


def _p(path: str, hide: bool) -> str:
    return Path(path).name if hide else path


def job_report_rows(store, jid: str, hide_paths: bool = False) -> list[list]:
    job = store.job(jid)
    rows = [["Lô", "Tác vụ", "Tuyến", "Nguồn", "Đích", "Trạng thái", "Kích thước nguồn (byte)",
             "Kích thước đích (byte)", "Bắt đầu", "Kết thúc", "Thời gian (giây)", "Lỗi", "Cảnh báo"]]
    for t in store.tasks(jid):
        outs = t.get("outputs") or []
        warns = t.get("warnings") or []
        st, fin = t.get("started_at"), t.get("finished_at")
        rows.append([
            job["name"], t["id"], (t.get("input_meta") or {}).get("route", ""),
            " | ".join(_p(i, hide_paths) for i in t["inputs"]),
            " | ".join(_p(o["path"], hide_paths) for o in outs),
            STATUS_VI.get(t["status"], t["status"]), t.get("size_in") or "", t.get("size_out") or "",
            _dt.datetime.fromtimestamp(st).isoformat(timespec="seconds") if st else "",
            _dt.datetime.fromtimestamp(fin).isoformat(timespec="seconds") if fin else "",
            round(fin - st, 2) if st and fin else "",
            f"{t.get('error_code') or ''} {t.get('error_message') or ''}".strip(),
            " ; ".join((f"[trang {w['page']}] " if w.get("page") else "") + w["message"] for w in warns),
        ])
    return rows


def job_report_csv(store, jid: str, hide_paths: bool = False) -> str:
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\r\n")
    for r in job_report_rows(store, jid, hide_paths):
        w.writerow(r)
    return "﻿" + buf.getvalue()


def job_report_json(store, jid: str, hide_paths: bool = False) -> dict:
    job = store.job(jid)
    tasks = []
    for t in store.tasks(jid):
        tasks.append({"id": t["id"], "status": t["status"], "route": (t.get("input_meta") or {}).get("route"),
                      "inputs": [_p(i, hide_paths) for i in t["inputs"]],
                      "outputs": [_p(o["path"], hide_paths) for o in (t.get("outputs") or [])],
                      "error": {"code": t.get("error_code"), "message": t.get("error_message"),
                                "hint": t.get("error_hint")} if t.get("error_code") else None,
                      "warnings": t.get("warnings") or []})
    return {"job": job["id"], "name": job["name"], "status": job["status"], "counts": store.counts(jid),
            "tasks": tasks}


def history_csv(store, jobs: list[dict], hide_paths: bool = False) -> str:
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\r\n")
    first = True
    for j in jobs:
        rows = job_report_rows(store, j["id"], hide_paths)
        for i, r in enumerate(rows):
            if i == 0 and not first:
                continue
            w.writerow(r)
        first = False
    return "﻿" + buf.getvalue()


def dumps(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, indent=2)
