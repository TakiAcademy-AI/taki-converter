"""Thư mục theo dõi: lọc định dạng, đợi tệp ổn định, tránh vòng lặp, lưu dấu đã xử lý (F18)."""
from __future__ import annotations

import os
import threading
import time
from pathlib import Path

from .formats import EXT_MAP
from .fsutil import fingerprint

TEMP_SUFFIX = (".tmp", ".part", ".crdownload", ".download", ".partial", ".swp")


def _inside(child: Path, parent: Path) -> bool:
    try:
        child.resolve().relative_to(parent.resolve())
        return True
    except ValueError:
        return False


def _is_locked(p: Path) -> bool:
    """Tệp đang được ghi (Windows khóa độc quyền) — thử mở để đọc+ghi."""
    try:
        with open(p, "rb+"):
            return False
    except PermissionError:
        return True
    except OSError:
        return True


class Watcher:
    def __init__(self, manager, interval: float = 2.0):
        self.m = manager
        self.store = manager.store
        self.interval = interval
        self._obs: dict[tuple, tuple] = {}     # (rule, path) -> (size, mtime, first_seen_stable)
        self._stop = threading.Event()
        self._thread = None
        self.paused = False

    def start(self):
        self._thread = threading.Thread(target=self._loop, daemon=True, name="taki-watch")
        self._thread.start()

    def stop(self):
        self._stop.set()

    def _loop(self):
        while not self._stop.is_set():
            if not self.paused:
                for rule in self.store.watch_rules():
                    if rule["enabled"]:
                        try:
                            self.scan_rule(rule, submit=True)
                        except Exception as e:  # noqa: BLE001
                            self.store._exec("UPDATE watch_rules SET last_error=? WHERE id=?", (str(e)[:300], rule["id"]))
            self._stop.wait(self.interval)

    def candidates(self, rule: dict) -> list[Path]:
        cfg = rule.get("config") or {}
        folder = Path(rule["folder"])
        if not folder.exists():
            return []
        exts = set(cfg.get("formats") or [])
        out_dir = cfg.get("output", {}).get("dir")
        recursive = cfg.get("recursive", False)
        it = folder.rglob("*") if recursive else folder.iterdir()
        res = []
        for p in it:
            if not p.is_file() or p.name.startswith((".", "~$")) or p.name.lower().endswith(TEMP_SUFFIX):
                continue
            if ".taki-tmp" in str(p) or p.name == "manifest.taki.json":
                continue
            if out_dir and _inside(p, Path(out_dir)):
                continue  # tránh vòng xử lý: không đọc lại thư mục đích
            fmt = EXT_MAP.get(p.suffix.lower().lstrip("."))
            if not fmt or (exts and fmt not in exts):
                continue
            res.append(p)
        return sorted(res)

    def scan_rule(self, rule: dict, submit: bool = True) -> list[dict]:
        cfg = rule.get("config") or {}
        stable_sec = float(cfg.get("stable_sec", 3))
        now = time.time()
        ready, pending = [], []
        for p in self.candidates(rule):
            try:
                st = p.stat()
            except OSError:
                continue
            key = (rule["id"], str(p))
            prev = self._obs.get(key)
            sig = (st.st_size, st.st_mtime)
            if not prev or prev[0] != sig:
                self._obs[key] = (sig, now)
                pending.append({"path": str(p), "state": "đang chờ ổn định"})
                continue
            if now - prev[1] < stable_sec or now - st.st_mtime < stable_sec or st.st_size == 0 or _is_locked(p):
                pending.append({"path": str(p), "state": "đang chờ ổn định"})
                continue
            fp = fingerprint(p)
            if self.store.seen(rule["id"], fp):
                continue
            ready.append((p, fp))
        if submit and ready:
            files = [{"path": str(p), "root": rule["folder"]} for p, _ in ready]
            job_cfg = self._job_config(rule)
            jid = self.m.submit(files, job_cfg, name=f"Theo dõi: {rule['name']}", source="watch",
                                preset_id=cfg.get("preset_id"))
            for p, fp in ready:
                self.store.mark_seen(rule["id"], fp, str(p), jid)
                self._obs.pop((rule["id"], str(p)), None)
            self.store._exec("UPDATE watch_rules SET last_scan=?, last_error=NULL WHERE id=?", (now, rule["id"]))
        return [{"path": str(p), "state": "sẵn sàng"} for p, _ in ready] + pending

    def _job_config(self, rule: dict) -> dict:
        cfg = dict(rule.get("config") or {})
        if cfg.get("preset_id"):
            p = self.store.preset(cfg["preset_id"])
            if p:
                base = p["data"]
                cfg = {**base, **{k: v for k, v in cfg.items() if k not in ("pipelines",) or v}}
                cfg["output"] = {**base.get("output", {}), **(rule.get("config", {}).get("output") or {})}
        out = cfg.setdefault("output", {})
        if not out.get("dir"):
            out["dir"] = str(Path(rule["folder"]) / "_TAKI_ket_qua")
            out["mode"] = "folder"
        out["conflict"] = out.get("conflict", "suffix")
        return cfg

    def preview(self, rule: dict) -> dict:
        """Xem trước tác vụ dự kiến mà không chạy."""
        from .jobs import plan
        files = [{"path": str(p), "root": rule["folder"]} for p in self.candidates(rule)]
        done = []
        todo = []
        for f in files:
            fp = fingerprint(Path(f["path"]))
            (done if self.store.seen(rule["id"], fp) else todo).append(f)
        p = plan(todo, self._job_config(rule)) if todo else {"tasks": [], "summary": {}}
        return {"pending": [{"input": t["inputs"][0], "output": t["planned"]["path"], "status": t["status"],
                             "reasons": t["meta"].get("reasons")} for t in p["tasks"]],
                "already_processed": len(done)}


def ensure_out_dir_safe(folder: str, out_dir: str | None) -> str | None:
    if out_dir and Path(out_dir).resolve() == Path(folder).resolve():
        return "Thư mục đích không được trùng thư mục theo dõi (sẽ gây vòng xử lý)"
    return None
