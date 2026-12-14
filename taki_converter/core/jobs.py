"""Lập kế hoạch lô, preflight, hàng đợi worker, kiểm định, commit an toàn, phục hồi (F03, F13, F14)."""
from __future__ import annotations

import json
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

from .capability import OP_INDEX, op_status
from .config import load_settings
from .formats import BLOCKED_STATUSES, apply_input_limits, inspect_file
from .fsutil import StagingArea, can_write, commit, free_space, sha256, write_manifest
from .naming import plan_output, render_sheet_name, same_physical, unique_path
from .proc import NO_WINDOW
from .store import Store
from .verify import verify_output

FINAL = {"done", "warning", "error", "cancelled", "skipped"}
STATUS_VI = {"queued": "Chờ", "running": "Đang xử lý", "verifying": "Đang kiểm định", "committing": "Đang ghi",
             "done": "Hoàn tất", "warning": "Có cảnh báo", "error": "Lỗi", "cancelled": "Đã hủy",
             "skipped": "Đã bỏ qua", "needs_password": "Cần mật khẩu"}
MODIFIES_PDF = {"pdf.merge", "pdf.organize", "pdf.rotate", "pdf.compress", "pdf.watermark", "pdf.page_numbers",
                "pdf.redact", "pdf.metadata", "pdfa.create", "pdf.protect", "ocr.to_pdf"}


# =================================================================== lập kế hoạch
def normalize_config(cfg: dict) -> dict:
    """Cấu hình đóng băng của job: pipelines, output, chính sách lỗi."""
    settings = load_settings()
    pipelines = cfg.get("pipelines")
    if not pipelines:
        steps = cfg.get("steps") or ([{"op": cfg["op"], "options": cfg.get("options", {})}] if cfg.get("op") else [])
        pipelines = [steps]
    out = {"mode": settings["default_output_mode"], "dir": settings["default_output_dir"],
           "template": settings["name_template"], "conflict": settings["conflict_policy"], "ascii_only": False,
           **(cfg.get("output") or {})}
    return {"pipelines": pipelines, "output": out, "per_file": cfg.get("per_file") or {},
            "per_group": cfg.get("per_group") or {}, "error_policy": cfg.get("error_policy", "continue"),
            "max_retries": int(cfg.get("max_retries", 1)), "combine": bool(cfg.get("combine", False)),
            "sample": cfg.get("sample")}


def _effective_steps(steps: list[dict], path: str, fmt: str | None, cfg: dict) -> list[dict]:
    from .formats import group_of
    pf = cfg["per_file"].get(path)
    if pf and pf.get("steps"):
        return pf["steps"]
    steps = json.loads(json.dumps(steps))
    g = cfg["per_group"].get(group_of(fmt or ""))
    if g and steps:
        steps[0]["options"] = {**steps[0].get("options", {}), **g}
    if pf and pf.get("options") and steps:
        steps[0]["options"] = {**steps[0].get("options", {}), **pf["options"]}
    return steps


def plan(files: list[dict], cfg: dict, passwords: dict | None = None) -> dict:
    """files: [{path, root?, rel?}] → tasks + preflight. Không ghi gì xuống đĩa."""
    cfg = normalize_config(cfg)
    settings = load_settings()
    passwords = passwords or {}
    out = cfg["output"]
    taken: set[str] = set()
    tasks, issues = [], []
    inspected = {}
    for f in files:
        inspected[f["path"]] = apply_input_limits(inspect_file(f["path"], passwords.get(f["path"]) or passwords.get("*")), settings)
    if cfg.get("sample"):
        n = int(cfg["sample"])
        files = files[:n]
    for pi, steps in enumerate(cfg["pipelines"]):
        if not steps:
            continue
        first = OP_INDEX.get(steps[0]["op"])
        if not first:
            issues.append({"level": "error", "message": f"Tuyến không tồn tại: {steps[0]['op']}"})
            continue
        last = OP_INDEX[steps[-1]["op"]]
        multi_in = first.get("multi_input") == "required" or (first.get("multi_input") == "optional" and cfg["combine"])
        groups = [files] if multi_in else [[f] for f in files]
        for idx, grp in enumerate(groups, 1):
            metas = [inspected[f["path"]] for f in grp]
            fmt0 = metas[0].get("format")
            t = {"inputs": [f["path"] for f in grp], "meta": {"pipeline": pi, "steps": [], "checks": []},
                 "size_in": sum(m.get("size", 0) for m in metas)}
            eff = _effective_steps(steps, grp[0]["path"], fmt0, cfg) if not multi_in else steps
            t["meta"]["steps"] = eff
            t["meta"]["route"] = " → ".join(OP_INDEX[s["op"]]["label"] for s in eff if s["op"] in OP_INDEX)
            t["meta"]["formats"] = [m.get("format") for m in metas]
            status, reasons = "queued", []
            for m in metas:
                st = m["status"]
                if st in BLOCKED_STATUSES:
                    status = "skipped"
                    reasons += m["issues"]
                elif st == "needs_password":
                    status = "needs_password"
                    reasons += m["issues"]
                elif st == "mismatch":
                    reasons += m["issues"]
                if m.get("format") and m["format"] not in OP_INDEX[eff[0]["op"]]["sources"] and status == "queued":
                    status = "skipped"
                    reasons.append(f"Tuyến “{OP_INDEX[eff[0]['op']]['label']}” không nhận {m['format'].upper()}")
                if m.get("pdf", {}).get("signed") and any(s["op"] in MODIFIES_PDF for s in eff):
                    reasons.append("Thao tác có thể làm mất hiệu lực chữ ký số")
            from .capability import validate_pipeline
            known = fmt0 if fmt0 in OP_INDEX[eff[0]["op"]]["sources"] else None
            for pb in validate_pipeline(eff, known):
                reasons.append(pb["message"])
                if pb.get("kind") == "missing_engine" and status == "queued":
                    status = "skipped"
            ost = op_status(OP_INDEX[eff[0]["op"]])
            if ost["status"] == "needs_component" and status == "queued":
                status = "skipped"
            # đích
            src = Path(grp[0]["path"])
            root = grp[0].get("root")
            last_op = OP_INDEX[eff[-1]["op"]]
            target_fmt = last_op["target"]
            multi_out = bool(last_op.get("multi_output")) or (last_op["id"].startswith(("slides.to_png", "slides.to_jpg",
                                                                                          "pdf.to_png", "pdf.to_jpg")))
            name_stem_src = src
            if multi_in:
                stem = (eff[0].get("options") or {}).get("output_name") or f"{src.stem}_gop"
                name_stem_src = src.with_name(stem + src.suffix)
            fmt_for_name = "dir" if target_fmt == "dir" else target_fmt
            # {sheet}: 1 sheet → điền tên sheet; nhiều sheet + mẫu có {sheet} → mỗi sheet một tệp, đặt tên lúc ghi
            sheet_extra, sheet_spec, sheet_paths = {}, None, []
            if last_op["group"] == "sheet" and fmt0 in ("xlsx", "xls", "ods") and not multi_in:
                chosen = list((eff[-1].get("options") or {}).get("sheets") or [])
                known = chosen or (metas[0].get("units") or {}).get("names") or []
                if len(known) == 1:
                    sheet_extra = {"sheet": known[0]}
                if "{sheet" in out["template"]:
                    sheet_spec = {"template": out["template"], "name": src.stem, "fmt": fmt_for_name, "index": idx,
                                  "ascii_only": out.get("ascii_only", False)}
                    if last_op["id"] == "sheet.to_pdf" and len(known) != 1:
                        eff = [*eff[:-1], {**eff[-1], "options": {**(eff[-1].get("options") or {}), "per_sheet": True}}]
                        t["meta"]["steps"] = eff
            po = plan_output(name_stem_src, fmt=fmt_for_name, mode=out["mode"], out_dir=out.get("dir"), root=root,
                             template=out["template"] if not multi_out else "{name}_" + target_fmt,
                             index=idx, ascii_only=out.get("ascii_only", False), extra=sheet_extra)
            if sheet_spec:
                po["sheet_name"] = sheet_spec
                if len(known) > 1:
                    sheet_paths = [Path(po["dir"]) / render_sheet_name(sheet_spec, s) for s in known]
                    po["path"], po["name"] = str(sheet_paths[0]), sheet_paths[0].name
            if multi_out:
                po["name"] = Path(po["name"]).stem if po["name"].endswith("." + fmt_for_name) else po["name"]
                po["path"] = str(Path(po["dir"]) / po["name"])
            final = Path(po["path"])
            checks = []
            if any(same_physical(final, Path(i)) for i in t["inputs"]) or any(
                    os.path.normcase(str(final.resolve())) == os.path.normcase(str(Path(i).resolve())) for i in t["inputs"]):
                status = "skipped"
                reasons.append("Đầu ra trùng tệp nguồn vật lý — bị chặn")
            ok, why = can_write(Path(po["dir"]))
            checks.append({"label": "Quyền ghi đích", "ok": ok, "detail": why})
            if not ok and status == "queued":
                status = "skipped"
                reasons.append(why)
            need = t["size_in"] * 3 + (50 << 20)
            fs = free_space(Path(po["dir"]))
            checks.append({"label": "Dung lượng trống", "ok": fs < 0 or fs > need, "detail": f"{fs >> 20} MB"})
            if 0 <= fs < need:
                reasons.append(f"Có thể thiếu dung lượng ở đích (còn {fs >> 20} MB)")
            conflict = None
            exists = final.exists() or (final.with_suffix("").exists() if multi_out else False)
            key = str(final).lower()
            if sheet_paths:   # mỗi sheet một tệp: trùng tên xử lý từng tệp lúc ghi theo cùng quy tắc
                hit = [p for p in sheet_paths if p.exists() or str(p).lower() in taken]
                taken.update(str(p).lower() for p in sheet_paths)
                if hit:
                    conflict = out["conflict"]
                    po["conflict_with"] = str(hit[0])
                    if conflict == "overwrite":
                        reasons.append("Sẽ GHI ĐÈ đầu ra đã có (cần xác nhận)")
            elif exists or key in taken:
                conflict = out["conflict"]
                po["conflict_with"] = str(final)
                if conflict == "suffix":
                    final = unique_path(final, taken)
                    po["path"] = str(final)
                    po["name"] = final.name
                elif conflict == "skip" and exists:
                    status = "skipped"
                    reasons.append("Đích đã tồn tại — bỏ qua theo quy tắc")
                elif conflict == "overwrite":
                    reasons.append("Sẽ GHI ĐÈ đầu ra đã có (cần xác nhận)")
            else:
                taken.add(key)
            if len(str(final)) > 255:
                reasons.append("Đường dẫn đích dài hơn 255 ký tự — có thể lỗi trên Windows")
            po.update(multi=multi_out, target=target_fmt, conflict=conflict)
            t["planned"] = po
            t["status"] = status
            t["meta"]["reasons"] = reasons
            t["meta"]["checks"] = checks
            t["meta"]["fidelity"] = last_op.get("fidelity")
            t["meta"]["predicted"] = _predict(metas, eff)
            tasks.append(t)
    summary = {"total": len(tasks), "runnable": sum(1 for t in tasks if t["status"] == "queued"),
               "skipped": sum(1 for t in tasks if t["status"] == "skipped"),
               "needs_password": sum(1 for t in tasks if t["status"] == "needs_password"),
               "overwrite": sum(1 for t in tasks if t["planned"].get("conflict") == "overwrite")}
    return {"config": cfg, "tasks": tasks, "issues": issues, "summary": summary, "inspected": inspected}


def _predict(metas, steps) -> list[str]:
    """Dự báo nhanh (không chạy engine) về mức giữ bố cục."""
    pred = []
    ops = [s["op"] for s in steps]
    for m in metas:
        f = m.get("format")
        if f == "docx" and "office.doc_to_pdf" in ops:
            try:
                from ..converters.base import Ctx
                from ..converters.office import check_fonts
                c = Ctx()
                miss = check_fonts(Path(m["path"]), c)
                pred += [f"Thay font “{x['font']}” → “{x['substitute']}”" for x in miss]
            except Exception:  # noqa: BLE001
                pass
        if f == "pdf" and "pdf.to_docx" in ops:
            pred.append("PDF → DOCX: cần rà bố cục cột/bảng sau khi xuất")
        if f in ("doc", "ppt", "xls"):
            pred.append("Định dạng cũ: có thể thay đổi bố cục nhỏ")
    return pred


def _worker_crash_message(code: int | None, stderr: str) -> str:
    """Worker chết mà không gửi kết quả: luôn ghi mã thoát (kèm tên tín hiệu) và đuôi stderr nếu có."""
    why = f"mã thoát {code}"
    if code is not None and code < 0:
        try:
            why += f", {signal.Signals(-code).name}"
        except ValueError:
            pass
    return f"Worker dừng đột ngột ({why})" + (f": {stderr}" if stderr else "")


# =================================================================== quản lý hàng đợi
class JobManager:
    def __init__(self, store: Store | None = None):
        self.store = store or Store()
        self.settings = load_settings()
        self.workers = int(self.settings["workers"])
        self.passwords: dict[str, dict] = {}       # job_id -> {path: pw} — chỉ trong bộ nhớ
        self.procs: dict[str, subprocess.Popen] = {}
        self.running: set[str] = set()
        self.paused_global = False
        self._lock = threading.RLock()
        self._stop = threading.Event()
        self._wake = threading.Event()
        self._thread: threading.Thread | None = None
        self.listeners: list = []

    # ------------------------------------------------------------ vòng đời
    def start(self):
        self.recover()
        self._thread = threading.Thread(target=self._loop, daemon=True, name="taki-dispatch")
        self._thread.start()

    def stop(self, kill=True):
        self._stop.set()
        self._wake.set()
        if kill:
            for p in list(self.procs.values()):
                try:
                    p.kill()
                except OSError:
                    pass

    def recover(self):
        """Sau khi ứng dụng đóng đột ngột: giữ đầu ra đã commit, chạy lại phần dở, không tạo bản trùng."""
        for job in self.store.jobs(limit=500):
            if job["status"] in ("done", "cancelled", "warning", "error"):
                continue
            for t in self.store.tasks(job["id"]):
                st = t["status"]
                if st in ("running", "verifying"):
                    self._cleanup_staging(t)
                    self.store.update_task(t["id"], status="queued", progress_label="Khôi phục sau gián đoạn")
                    self.store.event(job["id"], t["id"], "recover", "info", "Chạy lại tác vụ dở dang sau khi mở lại")
                elif st == "committing":
                    self._finish_commit_recovery(job["id"], t)
            self._refresh_job(job["id"])

    def _finish_commit_recovery(self, jid, t):
        mapping = t.get("committed") or []
        ok = True
        for m in mapping:
            final, tmp, digest = Path(m["final"]), Path(m["tmp"]), m.get("sha256")
            if final.exists() and (not digest or (final.is_file() and sha256(final) == digest) or final.is_dir()):
                continue
            if tmp.exists():
                os.replace(tmp, final)
                continue
            ok = False
        if ok and mapping:
            self.store.update_task(t["id"], status=t.get("warnings") and "warning" or "done", finished_at=time.time())
            self.store.event(jid, t["id"], "recover", "info", "Hoàn tất commit còn dở — không tạo bản trùng")
        else:
            self.store.update_task(t["id"], status="queued")
        self._cleanup_staging(t)

    def _cleanup_staging(self, t):
        d = Path((t.get("planned") or {}).get("dir") or ".")
        if d.exists():
            for s in d.glob(f".taki-tmp-{t['id']}-*"):
                shutil.rmtree(s, ignore_errors=True)

    # ------------------------------------------------------------ API
    def submit(self, files: list[dict], cfg: dict, name: str = "", passwords: dict | None = None,
               source: str = "ui", preset_id: str | None = None, confirm_overwrite: bool = False) -> str:
        p = plan(files, cfg, passwords)
        if p["summary"]["overwrite"] and not confirm_overwrite:
            raise PermissionError("Có tệp sẽ bị ghi đè — cần xác nhận (confirm_overwrite)")
        cfg_frozen = p["config"]
        # "Lưu lịch sử trên máy" tắt (history_days = 0): đánh dấu lô để Lịch sử không liệt kê và lần mở app sau xoá hẳn.
        # Trước đây cài đặt này chỉ dùng cho việc dọn lịch sử cũ, lô mới vẫn hiện trong Lịch sử (BUG-1471).
        if not int(load_settings().get("history_days") or 0):
            cfg_frozen = {**cfg_frozen, "keep_history": False}
        jid = self.store.create_job(name or f"Lô {time.strftime('%d/%m %H:%M')}", cfg_frozen, p["tasks"], source,
                                    preset_id)
        if passwords:
            self.passwords[jid] = dict(passwords)
        for t in self.store.tasks(jid):
            if t["status"] in ("skipped", "needs_password"):
                reasons = (t["input_meta"] or {}).get("reasons") or []
                self.store.update_task(t["id"], error_message="; ".join(reasons)[:1000],
                                       error_code="E_PREFLIGHT" if t["status"] == "skipped" else "E_PASSWORD")
        self._refresh_job(jid)
        self._wake.set()
        return jid

    def set_password(self, jid: str, path: str, pw: str) -> bool:
        from .formats import pdf_info
        info = pdf_info(path, pw)
        if info.get("needs_password"):
            return False
        self.passwords.setdefault(jid, {})[path] = pw
        for t in self.store.tasks(jid):
            if t["status"] in ("needs_password", "error") and path in t["inputs"]:
                self.store.update_task(t["id"], status="queued", error_code=None, error_message=None)
        self._refresh_job(jid)
        self._wake.set()
        return True

    def cancel(self, jid: str) -> dict:
        done = 0
        for t in self.store.tasks(jid):
            if t["status"] == "queued" or t["status"] == "needs_password":
                self.store.update_task(t["id"], status="cancelled")
            elif t["status"] in ("running", "verifying"):
                p = self.procs.get(t["id"])
                if p:
                    try:
                        p.kill()
                    except OSError:
                        pass
                self.store.update_task(t["id"], status="cancelled")
            elif t["status"] in ("done", "warning"):
                done += 1
        self.store.update_job(jid, status="cancelled")
        self.store.event(jid, None, "cancel", "warning", f"Đã hủy lô — {done} tác vụ hoàn tất được giữ nguyên")
        return {"kept_done": done}

    def pause(self, jid: str | None = None, paused: bool = True):
        if jid:
            self.store.update_job(jid, paused=1 if paused else 0)
            self.store.event(jid, None, "pause", "info", "Tạm dừng nhận tác vụ mới" if paused else "Tiếp tục")
        else:
            self.paused_global = paused
        self._wake.set()

    def retry(self, jid: str, task_ids: list[str] | None = None) -> int:
        n = 0
        for t in self.store.tasks(jid):
            if (task_ids and t["id"] in task_ids) or (not task_ids and t["status"] in ("error", "cancelled")):
                if t["status"] in ("done", "warning"):
                    continue
                self.store.update_task(t["id"], status="queued", error_code=None, error_message=None,
                                       error_hint=None, progress_done=0, progress_total=0)
                n += 1
        if n:
            self.store.update_job(jid, status="queued")
            self.store.event(jid, None, "retry", "info", f"Chạy lại {n} tác vụ")
        self._wake.set()
        return n

    def resume_job(self, jid: str) -> int:
        """Tiếp tục phần chưa xong (kể cả lô đã hủy): chỉ chạy task chưa hoàn tất."""
        n = 0
        for t in self.store.tasks(jid):
            if t["status"] in ("cancelled", "queued"):
                self.store.update_task(t["id"], status="queued")
                n += 1
        self.store.update_job(jid, status="queued", paused=0)
        self._wake.set()
        return n

    def set_workers(self, n: int):
        self.workers = max(1, min(int(n), 16))
        self._wake.set()

    def wait(self, jid: str, timeout: float = 3600) -> dict:
        end = time.time() + timeout
        while time.time() < end:
            j = self.store.job(jid)
            if j and j["status"] in ("done", "warning", "error", "cancelled", "partial"):
                return j
            time.sleep(0.2)
        return self.store.job(jid)

    # ------------------------------------------------------------ vòng điều phối
    def _next_task(self):
        if self.paused_global:
            return None
        for job in reversed(self.store.jobs(limit=200)):
            if job["status"] in ("done", "cancelled", "warning", "error", "partial") or job.get("paused"):
                continue
            for t in self.store.tasks(job["id"]):
                if t["status"] == "queued" and t["id"] not in self.running:
                    return job, t
        return None

    def _loop(self):
        while not self._stop.is_set():
            with self._lock:
                while len(self.running) < self.workers:
                    nxt = self._next_task()
                    if not nxt:
                        break
                    job, t = nxt
                    self.running.add(t["id"])
                    self.store.update_task(t["id"], status="running", started_at=time.time(),
                                           attempt=(t["attempt"] or 0) + 1)
                    threading.Thread(target=self._run_task, args=(job, t), daemon=True).start()
            self._wake.wait(0.5)
            self._wake.clear()

    def _run_task(self, job: dict, t: dict):
        jid, tid = job["id"], t["id"]
        try:
            self._execute(job, t)
        except Exception as e:  # noqa: BLE001
            self.store.update_task(tid, status="error", error_code="E_INTERNAL", error_message=str(e)[:500],
                                   finished_at=time.time())
            self.store.event(jid, tid, "run", "error", str(e)[:500])
        finally:
            with self._lock:
                self.running.discard(tid)
                self.procs.pop(tid, None)
            self._refresh_job(jid)
            cur = self.store.task(tid)
            if cur and cur["status"] == "error" and (job.get("config") or {}).get("error_policy") == "stop":
                for x in self.store.tasks(jid):
                    if x["status"] == "queued":
                        self.store.update_task(x["id"], status="cancelled")
                self.store.event(jid, None, "policy", "warning", "Dừng lô do lỗi (chính sách: dừng khi lỗi)")
                self._refresh_job(jid)
            self._wake.set()

    def _execute(self, job: dict, t: dict):
        jid, tid = job["id"], t["id"]
        settings = load_settings()
        planned = t["planned"]
        meta = t["input_meta"] or {}
        steps = meta.get("steps") or []
        stage = StagingArea(Path(planned["dir"]), tid)
        pw = self.passwords.get(jid, {})
        out_stem = Path(planned["name"]).stem if not planned.get("multi") else None
        spec = {"inputs": t["inputs"], "steps": steps, "staging": str(stage.path), "passwords": pw,
                "settings": settings, "out_stem": out_stem}
        self.store.event(jid, tid, "run", "info", f"Bắt đầu: {meta.get('route', '')} (lần {t['attempt'] + 1})")
        timeout = float(settings.get("task_timeout_sec") or 900) * max(1, len(steps))
        cmd = [sys.executable, "--worker"] if getattr(sys, "frozen", False) else [sys.executable, "-m", "taki_converter.worker"]
        # OpenBLAS (của numpy và bản kèm opencv mà pdf2docx dùng) mở một luồng cho mỗi lõi CPU, mỗi luồng giữ hàng
        # trăm MB bộ nhớ ảo. Máy nhiều lõi sẽ vượt RLIMIT_AS (memory_limit_mb) ngay khi nạp cv2 → worker segfault.
        # Mỗi worker chỉ chạy một task; song song đã nằm ở số worker nên BLAS một luồng là đủ.
        env = {**os.environ, "PYTHONIOENCODING": "utf-8", "OPENBLAS_NUM_THREADS": "1"}
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                env=env, cwd=str(Path(__file__).resolve().parents[2]), **NO_WINDOW)
        self.procs[tid] = proc
        proc.stdin.write(json.dumps(spec, ensure_ascii=False).encode("utf-8"))
        proc.stdin.close()
        killer = threading.Timer(timeout, lambda: proc.kill())
        killer.start()
        result, error = None, None
        try:
            for raw in proc.stdout:
                try:
                    msg = json.loads(raw.decode("utf-8"))
                except ValueError:
                    continue
                if msg["type"] == "progress":
                    lbl = msg.get("label", "")
                    if msg.get("steps", 1) > 1:
                        lbl = f"Bước {msg['step']}/{msg['steps']}: {lbl}"
                    self.store.update_task(tid, progress_done=msg["done"], progress_total=msg["total"],
                                           progress_label=lbl)
                elif msg["type"] == "result":
                    result = msg
                elif msg["type"] == "error":
                    error = msg
            proc.wait()
        finally:
            killer.cancel()
        cur = self.store.task(tid)
        if cur and cur["status"] == "cancelled":
            stage.cleanup()
            return
        if result is None and error is None:
            err = proc.stderr.read().decode("utf-8", "ignore").strip()[-400:]
            error = {"code": "E_WORKER", "message": ("Worker dừng bất thường (quá thời gian hoặc bị hủy)"
                                                     if proc.returncode in (-9, 137) else _worker_crash_message(proc.returncode, err)),
                     "hint": "Kiểm tra giới hạn thời gian/bộ nhớ trong Cài đặt"}
        if error:
            self._fail(jid, tid, stage, error, settings)
            return
        # -------- kiểm định
        self.store.update_task(tid, status="verifying", progress_label="Đang kiểm định đầu ra")
        warnings = result.get("warnings", [])
        verified, failed = [], []
        out_pw = None
        for s in steps:
            if s["op"] == "pdf.protect":
                out_pw = (s.get("options") or {}).get("user_password")
        for o in result["outputs"]:
            v = verify_output(o["path"], o["format"], o, out_pw)
            o["verification"] = v
            for w in v.get("warnings", []):
                warnings.append({"message": w, "kind": "verify", "severity": "warning", "phase": "sau xuất"})
            (verified if v["ok"] else failed).append(o)
        if failed or not verified:
            self._fail(jid, tid, stage, {"code": "E_VERIFY", "message": "Đầu ra không đạt kiểm định: " + "; ".join(
                f"{Path(f['path']).name}: " + ", ".join(c["label"] for c in f["verification"]["checks"] if not c["ok"])
                for f in failed) if failed else "Không có đầu ra", "hint": "Xem chi tiết kiểm định"}, settings)
            return
        # -------- commit nguyên tử (ghi kế hoạch trước, rồi rename)
        policy = (job.get("config") or {}).get("output", {}).get("conflict", "suffix")
        mapping = self._commit_plan(planned, verified, stage.path)
        for m in mapping:
            if Path(m["tmp"]).is_file():
                m["sha256"] = sha256(Path(m["tmp"]))
        self.store.update_task(tid, status="committing", committed=mapping)
        committed, taken = [], set()
        try:
            for m in mapping:
                final = Path(m["final"])
                if final.exists() and final.is_dir() and Path(m["tmp"]).is_dir():
                    if policy == "overwrite":
                        shutil.rmtree(final)
                    elif policy == "skip":
                        continue
                    else:
                        final = unique_path(final, taken)
                    final.parent.mkdir(parents=True, exist_ok=True)
                    os.replace(m["tmp"], final)
                    res = final
                else:
                    res = commit(Path(m["tmp"]), final, policy, taken)
                if res is None:
                    warnings.append({"message": f"Bỏ qua {final.name} vì đã tồn tại", "kind": "conflict",
                                     "severity": "info", "phase": "sau xuất"})
                    continue
                m["final"] = str(res)
                committed.append(m)
        except OSError as e:
            self._fail(jid, tid, stage, {"code": "E_WRITE", "message": f"Không ghi được đích: {e}",
                                         "hint": "Kiểm tra quyền ghi, khóa tệp hoặc dung lượng; đích cũ được giữ nguyên"},
                       settings)
            return
        if planned.get("multi") and committed:
            folder = Path(committed[0]["final"]).parent
            write_manifest(folder, [{"file": Path(m["final"]).name, "sha256": m.get("sha256"),
                                     **{k: v for k, v in m.items() if k in ("page", "sheet")}} for m in committed],
                           {"job": jid, "task": tid, "source": t["inputs"], "route": meta.get("route")})
        stage.cleanup()
        outs = []
        for m in committed:
            o = dict(m["output"])
            o["path"] = m["final"]
            outs.append(o)
        size_out = sum(Path(m["final"]).stat().st_size for m in committed if Path(m["final"]).is_file())
        status = "warning" if any(w.get("severity", "warning") == "warning" for w in warnings) else "done"
        self.store.update_task(tid, status=status, outputs=outs, warnings=warnings, finished_at=time.time(),
                               size_out=size_out, committed=committed, progress_label="Hoàn tất")
        self.store.event(jid, tid, "commit", "info", f"Đã ghi {len(committed)} tệp đầu ra")

    def _commit_plan(self, planned: dict, outputs: list[dict], staging: Path) -> list[dict]:
        mapping = []
        primary = [o for o in outputs if o["format"] != "dir"]
        spec = planned.get("sheet_name")
        if spec and primary and all(o.get("sheet") for o in primary):   # mẫu tên có {sheet}: tên theo từng sheet
            for o in outputs:
                name = render_sheet_name(spec, o["sheet"]) if o.get("sheet") else Path(o["path"]).name
                mapping.append({"tmp": o["path"], "final": str(Path(planned["dir"]) / name), "output": o,
                                "sheet": o.get("sheet")})
        elif planned.get("multi") or len(primary) > 1:
            folder = Path(planned["path"]) if planned.get("multi") else Path(planned["dir"]) / Path(planned["name"]).stem
            for o in outputs:
                mapping.append({"tmp": o["path"], "final": str(folder / Path(o["path"]).name), "output": o,
                                "page": o.get("page"), "sheet": o.get("sheet")})
        else:
            final = Path(planned["path"])
            for o in outputs:
                if o["format"] == "dir":
                    mapping.append({"tmp": o["path"], "final": str(final.parent / Path(o["path"]).name), "output": o})
                else:
                    mapping.append({"tmp": o["path"], "final": str(final), "output": o})
        return mapping

    def _fail(self, jid, tid, stage: StagingArea, error: dict, settings: dict):
        if settings.get("keep_temp_on_error"):
            self.store.event(jid, tid, "diagnostic", "info", f"Giữ tệp tạm để chẩn đoán: {stage.path}")
        else:
            stage.cleanup()
        cur = self.store.task(tid)
        status = "needs_password" if error.get("code") == "E_PASSWORD" else "error"
        self.store.update_task(tid, status=status, error_code=error.get("code"), error_message=error.get("message"),
                               error_hint=error.get("hint"), finished_at=time.time())
        self.store.event(jid, tid, "run", "error", f"{error.get('code')}: {error.get('message')}", error.get("hint"))
        if error.get("detail"):
            self.store.event(jid, tid, "diagnostic", "info", "Chi tiết kỹ thuật: " + str(error["detail"])[:500])
        job = self.store.job(jid)
        retries = (job.get("config") or {}).get("max_retries", 0) if job else 0
        if status == "error" and cur and (cur["attempt"] or 1) <= retries and error.get("code") in ("E_WORKER", "E_TIMEOUT"):
            self.store.update_task(tid, status="queued")
            self.store.event(jid, tid, "retry", "info", "Tự động thử lại")

    def _refresh_job(self, jid: str):
        job = self.store.job(jid)
        if not job:
            return
        c = self.store.counts(jid)
        active = sum(c.get(s, 0) for s in ("queued", "running", "verifying", "committing"))
        if job["status"] == "cancelled" and not active:
            return
        if active:
            status = "running" if any(c.get(s) for s in ("running", "verifying", "committing")) else "queued"
        elif c.get("needs_password"):
            status = "needs_password"
        elif c.get("error"):
            status = "partial" if (c.get("done") or c.get("warning")) else "error"
        elif c.get("warning"):
            status = "warning"
        elif c.get("done"):
            status = "done"
        elif c.get("cancelled"):
            status = "cancelled"
        else:
            status = "error" if c.get("skipped") else "done"
        self.store.update_job(jid, status=status)

    # ------------------------------------------------------------ xem
    def job_detail(self, jid: str) -> dict | None:
        job = self.store.job(jid)
        if not job:
            return None
        tasks = self.store.tasks(jid)
        for t in tasks:
            t["status_vi"] = STATUS_VI.get(t["status"], t["status"])
            t["measured"] = bool(t.get("progress_total"))
            t["needs_password_paths"] = [p for p in t["inputs"] if p not in self.passwords.get(jid, {})] \
                if t["status"] == "needs_password" else []
        job["tasks"] = tasks
        job["counts"] = self.store.counts(jid)
        job["events"] = self.store.events(jid, 200)
        job["has_passwords"] = bool(self.passwords.get(jid))
        return job
