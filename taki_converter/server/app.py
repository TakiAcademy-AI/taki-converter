"""API cục bộ (127.0.0.1) cho giao diện desktop. Có token phiên + kiểm Host để chống truy cập chéo."""
from __future__ import annotations

import hashlib
import io
import json
import secrets
import shutil
import threading
import time
import uuid
from pathlib import Path


def design_gallery_enabled() -> bool:
    """Màn "Thiết kế màn hình" (bộ ảnh D01–D56 nội bộ) chỉ cho dev: chạy từ mã nguồn với TAKI_CONVERTER_DEV=1 (BUG-1475)."""
    import os
    return os.environ.get("TAKI_CONVERTER_DEV", "").lower() in ("1", "true", "yes") and \
        (Path(__file__).resolve().parents[1] / "ui" / "static" / "designs" / "manifest.json").is_file()

from fastapi import Body, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response

from .. import APP_NAME, __version__
from ..converters.base import ConvertError, Ctx
from ..core import capability, config, engines, integrations, presets, report
from ..core.formats import FORMAT_LABEL, apply_input_limits, inspect_file, sniff
from ..core.fsutil import fingerprint, open_in_os, scan_inputs
from ..core.jobs import JobManager, plan
from ..core.watch import Watcher, ensure_out_dir_safe

STATIC = Path(__file__).resolve().parent.parent / "ui" / "static"
TOKEN = secrets.token_urlsafe(24)


class State:
    manager: JobManager | None = None
    watcher: Watcher | None = None
    ocr_jobs: dict = {}


S = State()


def create_app(start_workers: bool = True) -> FastAPI:
    app = FastAPI(title=APP_NAME, version=__version__, docs_url=None, redoc_url=None)
    S.manager = JobManager()
    presets.ensure_builtin(S.manager.store)
    S.watcher = Watcher(S.manager)
    if start_workers:
        S.manager.start()
        S.watcher.start()
        days = config.load_settings().get("history_days") or 0
        threading.Thread(target=S.manager.store.purge_unkept, daemon=True).start()   # lô chạy khi tắt lưu lịch sử
        if days:
            threading.Thread(target=S.manager.store.purge_history, args=(int(days),), daemon=True).start()

    @app.middleware("http")
    async def guard(request: Request, call_next):
        host = (request.headers.get("host") or "").split(":")[0]
        if host not in ("127.0.0.1", "localhost", "testserver", "[::1]"):
            return JSONResponse({"detail": "Host không hợp lệ"}, status_code=403)
        if request.url.path.startswith("/api/"):
            tok = request.headers.get("x-taki-token") or request.query_params.get("token")
            if tok != TOKEN:
                return JSONResponse({"detail": "Thiếu token phiên"}, status_code=401)
        resp = await call_next(request)
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["Referrer-Policy"] = "no-referrer"
        return resp

    @app.exception_handler(ConvertError)
    async def conv_err(_, e: ConvertError):
        return JSONResponse({"code": e.code, "detail": e.message, "hint": e.hint}, status_code=422)

    # ------------------------------------------------------------------ giao diện
    @app.get("/", response_class=HTMLResponse)
    def index():
        html = (STATIC / "index.html").read_text("utf-8")
        return html.replace("__TAKI_TOKEN__", TOKEN).replace("__TAKI_VERSION__", __version__)

    @app.get("/static/{name:path}")
    def static(name: str):
        p = (STATIC / name).resolve()
        if STATIC.resolve() not in p.parents or not p.is_file():
            raise HTTPException(404)
        cache = "max-age=86400" if name.startswith("designs/") else "no-cache"
        return FileResponse(p, headers={"Cache-Control": cache})

    # ------------------------------------------------------------------ trạng thái, năng lực
    @app.get("/api/status")
    def status():
        st = config.load_settings()
        eng = engines.detect_engines()
        tmp = config.app_data_dir() / "tmp"
        try:
            probe = tmp / f"probe-{uuid.uuid4().hex[:6]}"
            probe.write_text("ok")
            probe.unlink()
            tmp_ok = True
        except OSError:
            tmp_ok = False
        langs = [l["code"] for l in engines.ocr_languages()]
        checks = [
            {"id": "libreoffice", "label": "LibreOffice (Office → PDF)", "ok": eng["libreoffice"]["available"],
             "detail": eng["libreoffice"]["version"]},
            {"id": "tesseract", "label": "Tesseract OCR", "ok": eng["tesseract"]["available"],
             "detail": eng["tesseract"]["version"]},
            {"id": "ocr_vie", "label": "Gói OCR tiếng Việt (vie)", "ok": "vie" in langs},
            {"id": "ocr_eng", "label": "Gói OCR tiếng Anh (eng)", "ok": "eng" in langs},
            {"id": "pandoc", "label": "Pandoc (Markdown/HTML/EPUB)", "ok": eng["pandoc"]["available"],
             "detail": eng["pandoc"]["version"]},
            {"id": "ghostscript", "label": "Ghostscript (nén, PDF/A)", "ok": eng["ghostscript"]["available"]},
            {"id": "verapdf", "label": "veraPDF (xác thực PDF/A độc lập — tùy chọn)", "ok": eng["verapdf"]["available"],
             "optional": True},
            {"id": "tmp", "label": "Thư mục tạm ghi được", "ok": tmp_ok, "detail": str(tmp)},
            {"id": "out", "label": "Thư mục đầu ra mặc định ghi được", "ok": _writable(st["default_output_dir"]),
             "detail": st["default_output_dir"]},
        ]
        caps = capability.capabilities()
        return {"app": APP_NAME, "version": __version__, "system": config.system_info(), "settings": st,
                "engines": eng, "checks": checks, "offline": True, "ocr_languages": langs,
                "capability_summary": {s: sum(1 for c in caps if c["status"] == s)
                                       for s in ("ready", "needs_component", "unverified", "unavailable")},
                "formats": FORMAT_LABEL, "token_ok": True, "design_gallery": design_gallery_enabled()}

    @app.get("/api/capabilities")
    def caps():
        return capability.capabilities()

    @app.get("/api/routes")
    def routes(formats: str = ""):
        fs = [f for f in formats.split(",") if f]
        caps = capability.capabilities()
        if not fs:
            return caps
        return [c for c in caps if all(f in c["sources"] for f in fs)] or \
            [c for c in caps if any(f in c["sources"] for f in fs)]

    @app.post("/api/engines/refresh")
    def refresh():
        engines.refresh_engines()
        return {"engines": engines.detect_engines()}

    @app.get("/api/settings")
    def get_settings():
        return config.load_settings()

    @app.put("/api/settings")
    def put_settings(patch: dict = Body(...)):
        st = config.save_settings(patch)
        if "workers" in patch:
            S.manager.set_workers(int(patch["workers"]))
        return st

    # ------------------------------------------------------------------ tệp
    @app.get("/api/fs/list")
    def fs_list(path: str = "", show_hidden: bool = False):
        p = Path(path).expanduser() if path else Path.home()
        if not p.exists() or not p.is_dir():
            raise HTTPException(404, "Thư mục không tồn tại")
        items = []
        try:
            for c in sorted(p.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower())):
                if not show_hidden and c.name.startswith("."):
                    continue
                try:
                    items.append({"name": c.name, "path": str(c), "dir": c.is_dir(),
                                  "size": c.stat().st_size if c.is_file() else None})
                except OSError:
                    continue
        except PermissionError:
            raise HTTPException(403, "Thiếu quyền đọc thư mục")
        roots = [str(Path.home())]
        if config.platform_key() == "windows":
            import string
            roots += [f"{d}:\\" for d in string.ascii_uppercase if Path(f"{d}:\\").exists()]
        else:
            roots += ["/"] + [str(x) for x in (Path("/Volumes"), Path("/media"), Path("/mnt")) if x.exists()]
        return {"path": str(p), "parent": str(p.parent) if p.parent != p else None, "items": items[:3000],
                "roots": roots}

    @app.post("/api/upload")
    async def upload(files: list[UploadFile] = File(...), relpaths: str = Form("[]")):
        rels = json.loads(relpaths or "[]")
        batch = config.app_data_dir() / "uploads" / (time.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4])
        res = []
        for i, f in enumerate(files):
            rel = rels[i] if i < len(rels) and rels[i] else f.filename
            rel = "/".join(x for x in Path(rel).parts if x not in ("..", "/", "\\"))
            dst = batch / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            with open(dst, "wb") as out:
                shutil.copyfileobj(f.file, out)
            res.append({"path": str(dst), "root": str(batch), "rel": rel})
        return {"files": res, "root": str(batch)}

    @app.post("/api/inspect")
    def inspect(body: dict = Body(...)):
        sc = scan_inputs(body.get("paths", []), recursive=body.get("recursive", True),
                         include_hidden=body.get("include_hidden", config.load_settings()["include_hidden_files"]),
                         exts=set(body.get("formats") or []) or None, exclude_dirs=body.get("exclude_dirs"))
        pw = body.get("passwords") or {}
        roots = {f["path"]: f for f in (body.get("files") or [])}
        files = sc["files"]
        settings = config.load_settings()
        for f in files:
            if f["path"] in roots:
                f.update(root=roots[f["path"]].get("root", f["root"]), rel=roots[f["path"]].get("rel", f["rel"]))
            info = apply_input_limits(inspect_file(f["path"], pw.get(f["path"])), settings)
            f.update(info)
            f["routes"] = [c["id"] for c in capability.routes_for(info.get("format") or "")]
        # trùng nội dung
        seen = {}
        for f in files:
            if f.get("size"):
                try:
                    fp = fingerprint(Path(f["path"]))
                except OSError:
                    continue
                if fp in seen:
                    f["issues"] = f.get("issues", []) + [f"Trùng nội dung với {Path(seen[fp]).name}"]
                    f["duplicate_of"] = seen[fp]
                else:
                    seen[fp] = f["path"]
        return {"files": files, "skipped": sc["skipped"], "truncated": sc["truncated"]}

    @app.post("/api/password/check")
    def check_pw(body: dict = Body(...)):
        from ..core.formats import pdf_info
        info = pdf_info(body["path"], body.get("password"))
        return {"ok": not info.get("needs_password") and info.get("ok", True), "pages": info.get("pages")}

    @app.post("/api/export/save")
    def export_save(body: dict = Body(...)):
        """Ghi tệp xuất (báo cáo CSV, lịch sử, preset, nhật ký…) vào thư mục người dùng chọn và trả đường dẫn đã lưu.
        Các nút xuất trước dựa vào tải xuống của trình duyệt (blob / điều hướng tới CSV); cửa sổ ứng dụng (pywebview,
        WebKitGTK trên Linux) không hỏi nơi lưu cũng không báo gì nên các nút như không chạy (BUG-1469)."""
        from ..core.naming import sanitize_component, unique_path
        d = Path(str(body.get("dir") or "")).expanduser()
        if not d.is_dir():
            raise HTTPException(400, "Thư mục lưu không tồn tại — chọn thư mục khác")
        if not _writable(str(d)):
            raise HTTPException(400, "Không ghi được vào thư mục này — chọn thư mục khác")
        name = sanitize_component(str(body.get("name") or "taki-converter.txt"))[0]
        dst = unique_path(d / name)
        dst.write_bytes(str(body.get("text") or "").encode("utf-8"))   # giữ nguyên xuống dòng (CSV dùng \r\n)
        return {"path": str(dst), "name": dst.name, "dir": str(d)}

    @app.post("/api/open")
    def open_path(body: dict = Body(...)):
        ok = open_in_os(body["path"], reveal=body.get("reveal", False))
        return {"ok": ok, "message": "" if ok else "Không mở được trên hệ này (thiếu trình mở mặc định)"}

    @app.get("/api/file")
    def get_file(path: str, download: bool = False):
        p = Path(path)
        if not p.is_file():
            raise HTTPException(404)
        fmt = sniff(p)
        media = {"pdf": "application/pdf", "png": "image/png", "jpg": "image/jpeg", "txt": "text/plain; charset=utf-8",
                 "md": "text/plain; charset=utf-8", "csv": "text/plain; charset=utf-8", "json": "application/json",
                 "html": "text/plain; charset=utf-8"}.get(fmt, "application/octet-stream")
        headers = {"Content-Security-Policy": "sandbox; default-src 'none'"}
        return FileResponse(p, media_type=media, filename=p.name if download else None, headers=headers)

    # ------------------------------------------------------------------ xem trước
    @app.get("/api/preview/info")
    def preview_info(path: str, password: str | None = None):
        from ..converters import previews
        return previews.info(Path(path), password)

    @app.get("/api/preview/thumb")
    def preview_thumb(path: str, page: int = 1, w: int = 300, password: str | None = None, proc: str = "",
                      sheet: str = ""):
        from ..converters import previews
        png = previews.thumb(Path(path), page, w, password, sheet or None)
        return Response(png, media_type="image/png", headers={"Cache-Control": "max-age=60"})

    @app.get("/api/preview/table")
    def preview_table(path: str, sheet: str = "", delimiter: str = "", encoding: str = "auto", array_path: str = "",
                      locale: str = "vi"):
        from ..converters.sheets import preview_table as pt
        opts = {"encoding": encoding, "locale": locale}
        if sheet:
            opts["sheets"] = [sheet]
        if delimiter:
            opts["delimiter"] = "\t" if delimiter in ("\\t", "tab") else delimiter
        if array_path:
            opts["array_path"] = array_path
        opts["_src_format"] = sniff(path)
        return pt(Path(path), opts)

    @app.post("/api/pdf/classify")
    def classify(body: dict = Body(...)):
        from ..converters.pdf_convert import classify_pdf
        return {"pages": classify_pdf(Path(body["path"]), body.get("password"))}

    @app.get("/api/pdf/metadata")
    def pdf_meta(path: str, password: str | None = None):
        from ..converters.pdf_ops import read_metadata
        return read_metadata(Path(path), Ctx(passwords={path: password} if password else {}))

    @app.post("/api/pdf/verify-redaction")
    def verify_red(body: dict = Body(...)):
        from ..converters.pdf_ops import verify_redaction
        terms = body.get("terms") or []
        if isinstance(terms, str):
            terms = [t for t in terms.splitlines() if t.strip()]
        return verify_redaction(Path(body["path"]), terms)

    @app.post("/api/pdfa/validate")
    def pdfa_validate(body: dict = Body(...)):
        from ..converters.pdfa import validate
        return validate(Path(body["path"]), body.get("profile", "PDF/A-2b"))

    @app.get("/api/epub/info")
    def epub_info(path: str):
        from ..converters.epub import info
        return info(Path(path))

    @app.post("/api/naming/preview")
    def naming_preview(body: dict = Body(...)):
        p = plan(body.get("files", []), body.get("config", {}), body.get("passwords"))
        return {"items": [{"inputs": t["inputs"], "output": t["planned"]["path"], "notes": t["planned"]["notes"],
                           "conflict": t["planned"].get("conflict")} for t in p["tasks"]]}

    # ------------------------------------------------------------------ job
    @app.post("/api/plan")
    def plan_ep(body: dict = Body(...)):
        p = plan(body.get("files", []), body.get("config", {}), body.get("passwords"))
        p.pop("inspected", None)
        return p

    @app.post("/api/jobs")
    def create_job(body: dict = Body(...)):
        try:
            jid = S.manager.submit(body.get("files", []), body.get("config", {}), body.get("name", ""),
                                   body.get("passwords"), "ui", body.get("preset_id"),
                                   body.get("confirm_overwrite", False))
        except PermissionError as e:
            raise HTTPException(409, str(e))
        return {"id": jid}

    @app.get("/api/jobs")
    def list_jobs(limit: int = 100, since: float | None = None, until: float | None = None, preset: str = "",
                  status: str = "", route: str = ""):
        jobs = S.manager.store.jobs(limit, {"since": since, "until": until, "preset": preset or None,
                                            "status": status or None, "route": route or None, "history": True})
        for j in jobs:
            j["counts"] = S.manager.store.counts(j["id"])
            j.pop("config", None)
        return jobs

    @app.get("/api/jobs/{jid}")
    def job_detail(jid: str):
        d = S.manager.job_detail(jid)
        if not d:
            raise HTTPException(404)
        return d

    @app.post("/api/jobs/{jid}/{action}")
    def job_action(jid: str, action: str, body: dict = Body(default={})):
        m = S.manager
        if action == "cancel":
            return m.cancel(jid)
        if action == "pause":
            m.pause(jid, True)
            return {"ok": True}
        if action == "resume":
            m.pause(jid, False)
            return {"resumed": m.resume_job(jid)}
        if action == "retry":
            return {"retried": m.retry(jid, body.get("task_ids"))}
        if action == "password":
            ok = m.set_password(jid, body["path"], body["password"])
            if not ok:
                raise HTTPException(400, "Mật khẩu không đúng")
            return {"ok": True}
        raise HTTPException(404)

    @app.delete("/api/jobs/{jid}")
    def delete_job(jid: str):
        S.manager.store.delete_job(jid)
        return {"ok": True}

    @app.get("/api/jobs/{jid}/report.csv")
    def job_csv(jid: str, hide_paths: bool = False):
        return Response(report.job_report_csv(S.manager.store, jid, hide_paths), media_type="text/csv; charset=utf-8",
                        headers={"Content-Disposition": f'attachment; filename="bao-cao-{jid}.csv"'})

    @app.get("/api/history.csv")
    def history_csv(hide_paths: bool = False, since: float | None = None, until: float | None = None,
                    status: str = "", preset: str = ""):
        jobs = S.manager.store.jobs(1000, {"since": since, "until": until, "status": status or None,
                                           "preset": preset or None, "history": True})
        return Response(report.history_csv(S.manager.store, jobs, hide_paths), media_type="text/csv; charset=utf-8",
                        headers={"Content-Disposition": 'attachment; filename="lich-su-taki-converter.csv"'})

    @app.post("/api/queue")
    def queue_ctl(body: dict = Body(...)):
        if "workers" in body:
            S.manager.set_workers(int(body["workers"]))
            config.save_settings({"workers": int(body["workers"])})
        if "paused" in body:
            S.manager.pause(None, bool(body["paused"]))
        return {"workers": S.manager.workers, "paused": S.manager.paused_global, "running": len(S.manager.running)}

    # ------------------------------------------------------------------ OCR
    @app.post("/api/ocr/session")
    def ocr_start(body: dict = Body(...)):
        from ..converters import ocr
        sid = uuid.uuid4().hex[:12]
        S.ocr_jobs[sid] = {"status": "running", "done": 0, "total": 0, "label": "Đang chuẩn bị"}
        path = Path(body["path"])
        pw = body.get("password")

        def work():
            def prog(d, t, label=""):
                S.ocr_jobs[sid].update(done=d, total=t, label=label)
            ctx = Ctx(passwords={str(path): pw} if pw else {}, settings=config.load_settings(), on_progress=prog,
                      work_dir=config.app_data_dir() / "tmp")
            try:
                ocr.run_ocr_session(path, body.get("options") or {}, ctx, new_id=sid)
                S.ocr_jobs[sid].update(status="done")
            except ConvertError as e:
                S.ocr_jobs[sid].update(status="error", error=e.message, hint=e.hint)
            except Exception as e:  # noqa: BLE001
                S.ocr_jobs[sid].update(status="error", error=str(e))
        threading.Thread(target=work, daemon=True).start()
        return {"id": sid}

    @app.get("/api/ocr/session/{sid}")
    def ocr_get(sid: str):
        from ..converters import ocr
        st = S.ocr_jobs.get(sid, {"status": "done"})
        if st["status"] != "done":
            return {"id": sid, **st}
        try:
            return {"id": sid, "status": "done", "session": ocr.load_session(sid)}
        except ConvertError:
            raise HTTPException(404, "Không tìm thấy phiên OCR")

    @app.get("/api/ocr/session/{sid}/image/{page}")
    def ocr_img(sid: str, page: int, proc: bool = False):
        from ..converters import ocr
        p = ocr.sessions_dir() / sid / (f"p{page}_proc.png" if proc else f"p{page}.png")
        if not p.exists():
            raise HTTPException(404)
        return FileResponse(p, media_type="image/png")

    @app.post("/api/ocr/session/{sid}/line")
    def ocr_edit(sid: str, body: dict = Body(...)):
        from ..converters import ocr
        s = ocr.load_session(sid)
        pg = s["pages"][str(body["page"])]
        for l in pg["lines"]:
            if l["id"] == body["line_id"]:
                if "text" in body:
                    l["corrected"] = None if body["text"] == l["text"] else body["text"]
                if "flagged" in body:
                    l["flagged"] = bool(body["flagged"])
        s["edited_at"] = time.time()
        ocr.save_session(s)
        return {"ok": True}

    @app.post("/api/ocr/session/{sid}/rerun")
    def ocr_rerun(sid: str, body: dict = Body(...)):
        from ..converters import ocr
        s = ocr.load_session(sid)
        pw = body.get("password")
        ctx = Ctx(passwords={s["source"]: pw} if pw else {}, settings=config.load_settings())
        return ocr.rerun_region(sid, int(body["page"]), body.get("rect"), body.get("options") or {}, ctx)

    @app.get("/api/ocr/packs")
    def ocr_packs():
        return {"packs": engines.ocr_languages(), "dirs": [str(d) for d in engines.tessdata_dirs()],
                "app_dir": str(config.app_data_dir() / "ocr-packs")}

    @app.post("/api/ocr/packs/install")
    def ocr_install(body: dict = Body(...)):
        from ..converters.ocr import install_language_pack
        return install_language_pack(body["path"])

    @app.post("/api/ocr/packs/test")
    def ocr_test(body: dict = Body(...)):
        from ..converters.ocr import test_language
        return test_language(body["code"])

    # ------------------------------------------------------------------ bảng
    @app.post("/api/tables/detect")
    def tables_detect(body: dict = Body(...)):
        from ..converters import tables
        pw = body.get("password")
        ctx = Ctx(passwords={body["path"]: pw} if pw else {}, settings=config.load_settings())
        return tables.detect(Path(body["path"]), int(body.get("page", 1)), body.get("region"), ctx,
                             body.get("lang", "vie+eng"), body.get("force_ocr", False))

    @app.post("/api/tables/refresh")
    def tables_refresh(grid: dict = Body(...)):
        from ..converters import tables
        return tables.refresh(grid)

    @app.post("/api/tables/export")
    def tables_export(body: dict = Body(...)):
        from ..converters import ocr
        grids = body["grids"]
        gf = ocr.sessions_dir() / f"grid-{uuid.uuid4().hex[:8]}.json"
        gf.write_text(json.dumps(grids, ensure_ascii=False), "utf-8")
        target = body.get("target", "xlsx")
        src = grids[0]["source_file"]
        cfg = {"steps": [{"op": f"tables.to_{target}", "options": {"grid_file": str(gf)}}],
               "output": body.get("output") or {}}
        jid = S.manager.submit([{"path": src}], cfg, name=f"Trích bảng: {Path(src).name}",
                               passwords=body.get("passwords"))
        return {"id": jid}

    # ------------------------------------------------------------------ preset
    @app.get("/api/presets")
    def list_presets():
        res = []
        for p in S.manager.store.presets():
            p["check"] = presets.preset_check(p["data"])
            res.append(p)
        return res

    @app.post("/api/presets")
    def save_preset(body: dict = Body(...)):
        pid = body.get("id")
        data = {k: v for k, v in body.items() if k != "id"}
        if not data.get("name"):
            raise HTTPException(400, "Cần tên preset")
        cur = S.manager.store.preset(pid) if pid else None
        if cur and cur["builtin"]:
            pid = None
            data["name"] = data["name"] if data["name"] != cur["name"] else data["name"] + " (tùy chỉnh)"
        data = presets._scrub(data) if body.get("scrub_private", True) else data
        p = S.manager.store.save_preset(data, pid)
        return {**p, "check": presets.preset_check(p["data"])}

    @app.post("/api/presets/{pid}/duplicate")
    def dup(pid: str):
        return presets.duplicate(S.manager.store, pid)

    @app.get("/api/presets/{pid}/export")
    def export_p(pid: str):
        data = presets.export_preset(S.manager.store, pid)
        name = hashlib.md5(pid.encode()).hexdigest()[:6]
        return Response(json.dumps(data, ensure_ascii=False, indent=2), media_type="application/json",
                        headers={"Content-Disposition": f'attachment; filename="taki-preset-{name}.json"'})

    @app.post("/api/presets/import")
    def import_p(body: dict = Body(...)):
        try:
            return presets.import_preset(S.manager.store, body)
        except ValueError as e:
            raise HTTPException(400, str(e))

    @app.get("/api/presets/{pid}/versions")
    def versions(pid: str):
        return S.manager.store.preset_versions(pid)

    @app.delete("/api/presets/{pid}")
    def del_preset(pid: str):
        S.manager.store.delete_preset(pid)
        return {"ok": True}

    @app.post("/api/pipeline/check")
    def pipe_check(body: dict = Body(...)):
        return {"problems": capability.validate_pipeline(body.get("steps", []), body.get("source_format"))}

    # ------------------------------------------------------------------ theo dõi thư mục
    @app.get("/api/watch")
    def watch_list():
        rules = S.manager.store.watch_rules()
        for r in rules:
            r["seen"] = S.manager.store.seen_list(r["id"], 20)
        return {"rules": rules, "paused": S.watcher.paused}

    @app.post("/api/watch")
    def watch_save(body: dict = Body(...)):
        if not body.get("folder") or not Path(body["folder"]).is_dir():
            raise HTTPException(400, "Thư mục theo dõi không tồn tại")
        err = ensure_out_dir_safe(body["folder"], (body.get("output") or {}).get("dir"))
        if err:
            raise HTTPException(400, err)
        return S.manager.store.save_watch_rule(body)

    @app.delete("/api/watch/{rid}")
    def watch_del(rid: str):
        S.manager.store.delete_watch_rule(rid)
        return {"ok": True}

    @app.get("/api/watch/{rid}/preview")
    def watch_preview(rid: str):
        rule = next((r for r in S.manager.store.watch_rules() if r["id"] == rid), None)
        if not rule:
            raise HTTPException(404)
        return S.watcher.preview(rule)

    @app.post("/api/watch/pause")
    def watch_pause(body: dict = Body(...)):
        S.watcher.paused = bool(body.get("paused"))
        return {"paused": S.watcher.paused}

    # ------------------------------------------------------------------ TAKI
    @app.get("/api/taki/status")
    def taki_status():
        return integrations.status()

    @app.post("/api/taki/send")
    def taki_send(body: dict = Body(...)):
        return integrations.send(body["app"], body.get("files", []), body.get("dest_dir"))

    # ------------------------------------------------------------------ chẩn đoán
    @app.post("/api/cache/clear")
    def clear_cache():
        freed = 0
        for sub in ("cache", "tmp"):
            d = config.app_data_dir() / sub
            for f in d.rglob("*"):
                if f.is_file():
                    freed += f.stat().st_size
            shutil.rmtree(d, ignore_errors=True)
            d.mkdir(exist_ok=True)
        return {"freed": freed}

    @app.get("/api/diagnostics")
    def diagnostics():
        st = config.load_settings()
        info = {"system": config.system_info(), "engines": engines.detect_engines(),
                "schema_version": S.manager.store.schema_version(), "workers": S.manager.workers}
        if st.get("log_redact_paths"):
            home = str(Path.home())
            info = json.loads(json.dumps(info, ensure_ascii=False).replace(home, "~"))
        return info

    # ------------------------------------------------------------------ bổ sung cho giao diện D01–D56
    @app.post("/api/scan")
    def scan(body: dict = Body(...)):
        """Quét thư mục (chưa kiểm định dạng) để xem trước cây nguồn — D05."""
        sc = scan_inputs(body.get("paths", []), recursive=body.get("recursive", True),
                         include_hidden=body.get("include_hidden", False),
                         exts=set(body.get("formats") or []) or None, exclude_dirs=body.get("exclude_dirs"),
                         max_files=int(body.get("max_files", 20000)))
        return sc

    @app.post("/api/preview/convert")
    def preview_convert(body: dict = Body(...)):
        """Chạy thử một tuyến trên một tệp vào vùng cache (không ghi ra đích) để xem trước bản xuất."""
        from ..worker import run as worker_run
        path = body["path"]
        steps = body.get("steps") or [{"op": body.get("op"), "options": body.get("options") or {}}]
        if any(st.get("op") not in capability.OP_INDEX for st in steps):
            raise HTTPException(400, "Tuyến không hợp lệ")
        opts = steps
        key = hashlib.sha256(json.dumps([path, steps, fingerprint(Path(path))], sort_keys=True,
                                        ensure_ascii=False).encode()).hexdigest()[:16]
        stage = config.app_data_dir() / "cache" / "preview-convert" / key
        manifest = stage / "result.json"
        from ..converters.previews import key_lock
        with key_lock("preview-convert:" + key):
            if manifest.exists():
                res = json.loads(manifest.read_text("utf-8"))
            else:
                shutil.rmtree(stage, ignore_errors=True)
                stage.mkdir(parents=True)
                pw = body.get("password")
                res = worker_run({"inputs": [path], "steps": steps, "staging": str(stage),
                                  "settings": config.load_settings(), "passwords": {path: pw} if pw else {}})
                manifest.write_text(json.dumps(res, ensure_ascii=False, default=str), "utf-8")
        outs = []
        for o in res["outputs"]:
            item = {k: v for k, v in o.items() if k in ("path", "format", "page", "sheet", "units", "size_before",
                                                         "size_after", "verification", "validation", "redactions")}
            p2 = Path(o["path"])
            if o["format"] in ("md", "txt", "html", "csv", "tsv", "json") and p2.is_file():
                item["text"] = p2.read_text("utf-8", errors="replace")[:8000]
            outs.append(item)
        return {"outputs": outs, "warnings": res.get("warnings", [])}

    @app.post("/api/pdf/search")
    def pdf_search(body: dict = Body(...)):
        """Tìm chữ trong lớp chữ PDF (kiểm PDF tìm kiếm được — D32)."""
        import pymupdf
        from ..converters.base import open_pdf
        q = (body.get("query") or "").strip()
        pw = body.get("password")
        doc = open_pdf(Path(body["path"]), Ctx(passwords={body["path"]: pw} if pw else {}))
        hits = []
        if q:
            for i, page in enumerate(doc):
                for r in page.search_for(q):
                    hits.append({"page": i + 1, "rect": [r.x0, r.y0, r.x1, r.y1],
                                 "size": [page.rect.width, page.rect.height]})
        n = doc.page_count
        with_text = sum(1 for p in doc if p.get_text().strip())
        doc.close()
        return {"hits": hits, "pages": n, "pages_with_text": with_text}

    @app.post("/api/pdf/extract-list")
    def extract_list(body: dict = Body(...)):
        from ..converters.pdf_ops import list_extractable
        pw = body.get("password")
        return list_extractable(Path(body["path"]), Ctx(passwords={body["path"]: pw} if pw else {}))

    @app.get("/api/pdf/xref-image")
    def xref_image(path: str, xref: int, password: str | None = None):
        import pymupdf
        from ..converters.base import open_pdf
        doc = open_pdf(Path(path), Ctx(passwords={path: password} if password else {}))
        pix = pymupdf.Pixmap(doc, int(xref))
        if pix.n - pix.alpha >= 4:
            pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
        data = pix.tobytes("png")
        doc.close()
        return Response(data, media_type="image/png")

    @app.get("/api/watch/{rid}/log")
    def watch_log(rid: str):
        """Nhật ký tự động — D53: tệp đã xử lý (kèm trạng thái task) và tệp đang chờ ổn định."""
        st = S.manager.store
        rule = next((r for r in st.watch_rules() if r["id"] == rid), None)
        if not rule:
            raise HTTPException(404)
        rows = []
        for s0 in st.seen_list(rid, 300):
            task = next((t for t in st.tasks(s0["job_id"]) if s0["path"] in t["inputs"]), None) if s0["job_id"] else None
            rows.append({"time": s0["processed_at"], "path": s0["path"], "job_id": s0["job_id"],
                         "status": task["status"] if task else s0["status"],
                         "route": (task.get("input_meta") or {}).get("route") if task else None,
                         "output": (task.get("outputs") or [{}])[0].get("path") if task and task.get("outputs") else None,
                         "error": task.get("error_message") if task else None, "task_id": task["id"] if task else None})
        try:
            pending = [p for p in S.watcher.scan_rule(rule, submit=False) if p["state"] != "sẵn sàng"]
        except Exception:  # noqa: BLE001
            pending = []
        return {"rule": rule, "rows": rows, "pending": pending}

    @app.post("/api/diagnostics/run")
    def diagnostics_run():
        """Chạy kiểm tra mẫu thật trên máy — D56."""
        import tempfile
        items = []
        st = config.load_settings()
        items.append({"label": "Giao diện desktop", "status": "ok", "detail": f"Dịch vụ cục bộ · {config.platform_key()}"})
        with tempfile.TemporaryDirectory(prefix="taki-diag-") as d:
            d = Path(d)
            try:
                from docx import Document
                doc = Document()
                doc.add_heading("Kiểm tra TAKI CONVERTER", 1)
                doc.add_paragraph("Tiếng Việt có dấu: Cộng hòa xã hội chủ nghĩa Việt Nam.")
                src = d / "kiem-tra.docx"
                doc.save(str(src))
                from ..worker import run as worker_run
                from ..core.verify import verify_output
                r = worker_run({"inputs": [str(src)], "steps": [{"op": "office.doc_to_pdf"}], "staging": str(d / "o"),
                                "settings": st})
                v = verify_output(r["outputs"][0]["path"], "pdf")
                items.append({"label": "Office → PDF", "status": "verified" if v["ok"] else "error",
                              "detail": "Đọc lại được kết quả mẫu" if v["ok"] else "Không đọc lại được"})
            except Exception as e:  # noqa: BLE001
                items.append({"label": "Office → PDF", "status": "error", "detail": str(getattr(e, "message", e))[:200]})
        from ..converters.ocr import test_language
        langs = [l["code"] for l in engines.ocr_languages()]
        res = [test_language(c) for c in ("vie", "eng") if c in langs]
        ok = res and all(x.get("ok") for x in res)
        items.append({"label": "OCR Việt + Anh", "status": "verified" if ok else ("warning" if res else "error"),
                      "detail": "; ".join(f"{x.get('got', x.get('error', ''))[:60]}" for x in res) or "Thiếu gói OCR"})
        tmp = config.app_data_dir() / "tmp"
        free = shutil.disk_usage(tmp).free
        items.append({"label": "Dung lượng tạm", "status": "ok" if free > 1 << 30 else "warning",
                      "detail": f"{free / (1 << 30):.1f} GB khả dụng"})
        last = S.manager.store.jobs(1)
        if last:
            j = last[0]
            items.append({"label": "Lô gần nhất", "status": {"done": "ok", "warning": "warning"}.get(j["status"], j["status"]),
                          "detail": j["name"]})
        return {"items": items}

    @app.post("/api/ocr/preprocess")
    def ocr_preprocess(body: dict = Body(...)):
        """Xem trước làm sạch bản scan (D30): ảnh sau tiền xử lý + góc nghiêng tự nhận."""
        import base64
        from ..converters import ocr
        path, pageno = Path(body["path"]), int(body.get("page", 1))
        pw = body.get("password")
        ctx = Ctx(passwords={str(path): pw} if pw else {})
        _, im, _, ptype = next(iter(ocr.page_images(path, ctx, str(pageno), int(body.get("dpi", 150)))))
        opts = body.get("options") or {}
        auto = ocr.estimate_skew(im)
        proc, tf = ocr.preprocess(im, opts)
        proc.thumbnail((1400, 1400))
        buf = io.BytesIO()
        proc.save(buf, "PNG")
        return {"image": "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode(), "auto_angle": round(auto, 1),
                "applied_angle": round(tf.get("angle", 0), 1), "page_type": ptype}

    @app.get("/api/cache/size")
    def cache_size():
        total = 0
        for sub in ("cache", "tmp"):
            for f in (config.app_data_dir() / sub).rglob("*"):
                if f.is_file():
                    try:
                        total += f.stat().st_size
                    except OSError:
                        pass
        return {"bytes": total}

    @app.post("/api/demo")
    def demo():
        """Tạo bộ dữ liệu MẪU trong thư mục dữ liệu ứng dụng — nút “Dùng tệp demo” (D03-empty)."""
        from ..demo import main as make_demo
        root = config.app_data_dir() / "demo"
        try:
            make_demo(root)
        except Exception as e:  # noqa: BLE001  — báo lỗi rõ cho giao diện thay vì 500 trống (BUG-1444)
            import logging
            logging.getLogger("uvicorn.error").exception("Không tạo được bộ tệp demo")
            shutil.rmtree(root, ignore_errors=True)  # không để lại bộ tệp mẫu tạo dở
            raise ConvertError("E_DEMO", "Không tạo được bộ tệp demo", f"Chi tiết lỗi: {e}"[:300]) from e
        return {"root": str(root)}

    @app.get("/api/jobs/{jid}/reopen")
    def reopen(jid: str):
        """Mở lại lô từ lịch sử: trả lại danh sách nguồn và cấu hình đã đóng băng — D40."""
        job = S.manager.store.job(jid)
        if not job:
            raise HTTPException(404)
        files, seen = [], set()
        for t in S.manager.store.tasks(jid):
            for p in t["inputs"]:
                if p not in seen and Path(p).exists():
                    seen.add(p)
                    files.append(p)
        return {"files": files, "config": job["config"], "name": job["name"], "preset_id": job["preset_id"]}

    return app


def _writable(d: str) -> bool:
    try:
        Path(d).mkdir(parents=True, exist_ok=True)
        p = Path(d) / f".probe-{uuid.uuid4().hex[:6]}"
        p.write_text("x")
        p.unlink()
        return True
    except OSError:
        return False
