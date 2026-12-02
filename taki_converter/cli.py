"""CLI dùng chung registry tuyến, preset và báo cáo với ứng dụng (F18).

Mã thoát: 0 = thành công (kể cả có cảnh báo) · 1 = lỗi một phần/toàn bộ tác vụ · 2 = lỗi cấu hình/tham số.
"""
from __future__ import annotations

import argparse
import getpass
import json
import os
import sys
from pathlib import Path

from . import APP_NAME, __version__

EXIT_OK, EXIT_PARTIAL, EXIT_CONFIG = 0, 1, 2
PREFERRED_GROUPS = ["document", "sheet", "slide", "image", "pdf", "ebook", "ocr", "table", "auto"]


def _out(obj, as_json: bool):
    if as_json:
        print(json.dumps(obj, ensure_ascii=False, indent=2, default=str))
    else:
        print(obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False, indent=2, default=str))


def _parse_opts(pairs: list[str]) -> dict:
    o = {}
    for p in pairs or []:
        if "=" not in p:
            raise ValueError(f"Tùy chọn phải dạng khóa=giá_trị: {p}")
        k, v = p.split("=", 1)
        try:
            o[k] = json.loads(v)
        except ValueError:
            o[k] = v
    return o


def resolve_op(formats: list[str], to: str) -> str | None:
    from .core.capability import capabilities
    cands = [c for c in capabilities() if c["target"] == to and all(f in c["sources"] for f in formats)
             and c["group"] not in ("pdftool", "archive") and c["status"] != "needs_component"]
    if not cands:
        return None
    cands.sort(key=lambda c: PREFERRED_GROUPS.index(c["group"]) if c["group"] in PREFERRED_GROUPS else 99)
    return cands[0]["id"]


def _password(args) -> dict:
    """Mật khẩu không nhận qua tham số dòng lệnh (tránh lưu vào lịch sử shell)."""
    pw = None
    if args.password_env:
        pw = os.environ.get(args.password_env)
        if pw is None:
            raise ValueError(f"Biến môi trường {args.password_env} không tồn tại")
    elif args.password_stdin:
        pw = sys.stdin.readline().rstrip("\r\n")
    elif args.ask_password:
        pw = getpass.getpass("Mật khẩu PDF: ")
    return {"*": pw} if pw else {}


def cmd_convert(args) -> int:
    from .core.config import load_settings
    from .core.fsutil import scan_inputs
    from .core.jobs import JobManager, plan
    from .core.report import job_report_json
    from .core.formats import inspect_file
    try:
        passwords = _password(args)
        opts = _parse_opts(args.opt)
    except ValueError as e:
        _out({"ok": False, "error": str(e), "exit_code": EXIT_CONFIG}, args.json)
        return EXIT_CONFIG
    sc = scan_inputs(args.inputs, recursive=args.recursive, include_hidden=args.hidden)
    if not sc["files"]:
        _out({"ok": False, "error": "Không có tệp đầu vào hợp lệ", "skipped": sc["skipped"], "exit_code": EXIT_CONFIG}, args.json)
        return EXIT_CONFIG
    m = JobManager()
    from .core.presets import ensure_builtin
    ensure_builtin(m.store)
    if args.preset:
        p = m.store.preset(args.preset) or next((x for x in m.store.presets() if x["name"] == args.preset), None)
        if not p:
            _out({"ok": False, "error": f"Không có preset {args.preset}", "exit_code": EXIT_CONFIG}, args.json)
            return EXIT_CONFIG
        cfg = dict(p["data"])
    else:
        op = args.op
        if not op:
            if not args.to:
                _out({"ok": False, "error": "Cần --to, --op hoặc --preset", "exit_code": EXIT_CONFIG}, args.json)
                return EXIT_CONFIG
            from .core.formats import EXT_MAP
            known = set(EXT_MAP.values())
            fmts = sorted({i.get("format") for i in (inspect_file(f["path"]) for f in sc["files"])
                           if i.get("format") in known and i["status"] not in ("corrupt", "unsupported")})
            op = resolve_op(fmts, args.to)
            if not op:
                _out({"ok": False, "error": f"Không có tuyến {', '.join(fmts)} → {args.to}", "exit_code": EXIT_CONFIG}, args.json)
                return EXIT_CONFIG
        steps = [{"op": op, "options": opts}] + [{"op": s, "options": {}} for s in (args.then or [])]
        cfg = {"pipelines": [steps]}
    settings = load_settings()
    cfg["output"] = {**(cfg.get("output") or {}),
                     **{k: v for k, v in {"mode": args.mode or ("folder" if args.out else None), "dir": args.out,
                                          "template": args.template, "conflict": args.conflict}.items() if v}}
    cfg.setdefault("output", {}).setdefault("dir", settings["default_output_dir"])
    cfg["combine"] = args.combine or cfg.get("combine", False)
    cfg["error_policy"] = "stop" if args.stop_on_error else cfg.get("error_policy", "continue")
    if args.dry_run:
        p = plan(sc["files"], cfg, passwords)
        res = {"ok": True, "dry_run": True, "summary": p["summary"],
               "tasks": [{"inputs": t["inputs"], "output": t["planned"]["path"], "status": t["status"],
                          "route": t["meta"]["route"], "reasons": t["meta"]["reasons"]} for t in p["tasks"]]}
        _out(res, args.json) if args.json else _print_plan(res)
        return EXIT_OK if p["summary"]["runnable"] else EXIT_PARTIAL
    if args.workers:
        m.set_workers(args.workers)
    m.start()
    try:
        jid = m.submit(sc["files"], cfg, name=args.name or "CLI", passwords=passwords, source="cli",
                       preset_id=args.preset, confirm_overwrite=args.yes)
    except PermissionError as e:
        _out({"ok": False, "error": str(e) + " — thêm --yes để xác nhận ghi đè", "exit_code": EXIT_CONFIG}, args.json)
        m.stop()
        return EXIT_CONFIG
    if not args.json:
        print(f"{APP_NAME}: lô {jid} — đang chạy…", file=sys.stderr)
    m.wait(jid, timeout=args.timeout)
    m.stop(kill=False)
    rep = job_report_json(m.store, jid, args.hide_paths)
    c = rep["counts"]
    failed = c.get("error", 0) + c.get("needs_password", 0) + c.get("skipped", 0)
    code = EXIT_OK if not failed else EXIT_PARTIAL
    rep["exit_code"] = code
    rep["ok"] = code == EXIT_OK
    if args.report:
        from .core.report import job_report_csv
        Path(args.report).write_text(job_report_csv(m.store, jid, args.hide_paths), "utf-8")
    if args.json:
        _out(rep, True)
    else:
        for t in rep["tasks"]:
            mark = {"done": "✓", "warning": "!", "error": "✕", "skipped": "-", "needs_password": "🔑"}.get(t["status"], "?")
            print(f"{mark} {', '.join(t['inputs'])} → {', '.join(t['outputs']) or (t['error'] or {}).get('message', '')}")
            for w in t["warnings"][:5]:
                print(f"    ! {w.get('message')}")
        print(f"Kết quả: {json.dumps(c, ensure_ascii=False)} (mã thoát {code})")
    return code


def _print_plan(res):
    for t in res["tasks"]:
        print(f"[{t['status']}] {', '.join(t['inputs'])}\n    → {t['output']}  ({t['route']})")
        for r in t["reasons"]:
            print(f"    • {r}")
    print(json.dumps(res["summary"], ensure_ascii=False))


def cmd_routes(args) -> int:
    from .core.capability import capabilities
    caps = capabilities()
    if args.format:
        caps = [c for c in caps if args.format in c["sources"]]
    if args.json:
        _out([{k: c[k] for k in ("id", "label", "sources", "target", "status", "hint", "fidelity")} for c in caps], True)
    else:
        for c in caps:
            print(f"{c['id']:22s} {c['status']:16s} {','.join(c['sources'])} → {c['target']}  {c['label']}")
    return EXIT_OK


def cmd_doctor(args) -> int:
    from .core.config import system_info
    from .core.engines import detect_engines, ocr_languages
    eng = detect_engines()
    info = {"version": __version__, "system": system_info(),
            "engines": {k: {"available": v["available"], "version": v["version"], "path": v["path"]} for k, v in eng.items()},
            "ocr_languages": [l["code"] for l in ocr_languages()]}
    _out(info, True)
    core = ["libreoffice", "pymupdf"]
    return EXIT_OK if all(eng[k]["available"] for k in core) else EXIT_PARTIAL


def cmd_presets(args) -> int:
    from .core import presets as P
    from .core.store import Store
    st = Store()
    P.ensure_builtin(st)
    if args.action == "list":
        rows = [{"id": p["id"], "name": p["name"], "version": p["version"], "ok": P.preset_check(p["data"])["ok"]}
                for p in st.presets()]
        if args.json:
            _out(rows, True)
        else:
            for r in rows:
                print(f"{r['id']:14s} v{r['version']:<3} {'✓' if r['ok'] else '!'} {r['name']}")
    elif args.action == "export":
        data = P.export_preset(st, args.target)
        Path(args.file).write_text(json.dumps(data, ensure_ascii=False, indent=2), "utf-8") if args.file else _out(data, True)
    elif args.action == "import":
        r = P.import_preset(st, Path(args.target).read_text("utf-8"))
        _out({"id": r["preset"]["id"], "name": r["preset"]["name"], "check": r["check"]}, True)
        return EXIT_OK if r["check"]["ok"] else EXIT_PARTIAL
    return EXIT_OK


def cmd_jobs(args) -> int:
    from .core.report import job_report_csv, job_report_json
    from .core.store import Store
    st = Store()
    if args.action == "list":
        rows = [{"id": j["id"], "name": j["name"], "status": j["status"], "total": j["total"]} for j in st.jobs(args.limit)]
        _out(rows, True) if args.json else [print(f"{r['id']}  {r['status']:14s} {r['total']:4d}  {r['name']}") for r in rows]
    elif args.action == "show":
        _out(job_report_json(st, args.target, args.hide_paths), True)
    elif args.action == "report":
        print(job_report_csv(st, args.target, args.hide_paths))
    elif args.action == "resume":
        from .core.jobs import JobManager
        m = JobManager(st)
        m.start()
        m.resume_job(args.target)
        j = m.wait(args.target)
        m.stop(kill=False)
        _out({"id": args.target, "status": j["status"], "counts": st.counts(args.target)}, True)
    return EXIT_OK


def cmd_ocr_pack(args) -> int:
    from .core.engines import ocr_languages
    if args.action == "list":
        _out(ocr_languages(), True)
        return EXIT_OK
    from .converters.ocr import install_language_pack
    from .converters.base import ConvertError
    try:
        _out(install_language_pack(args.file), True)
    except ConvertError as e:
        _out({"ok": False, "error": e.message}, True)
        return EXIT_CONFIG
    return EXIT_OK


def cmd_gui(args) -> int:
    from .desktop import run_desktop
    return run_desktop(port=args.port, open_window=not args.no_window, browser=args.browser)


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="taki-converter", description=f"{APP_NAME} {__version__} — chuyển tài liệu hàng loạt, xử lý offline")
    ap.add_argument("--version", action="version", version=__version__)
    sub = ap.add_subparsers(dest="cmd")
    g = sub.add_parser("gui", help="Mở ứng dụng desktop (mặc định)")
    g.add_argument("--port", type=int, default=0)
    g.add_argument("--no-window", action="store_true", help="Chỉ chạy dịch vụ cục bộ")
    g.add_argument("--browser", action="store_true", help="Mở bằng trình duyệt thay vì cửa sổ riêng")
    c = sub.add_parser("convert", help="Chuyển đổi tệp/thư mục")
    c.add_argument("inputs", nargs="+")
    c.add_argument("--to", help="Định dạng đích: pdf, docx, xlsx, csv, png, md…")
    c.add_argument("--op", help="Mã tuyến cụ thể (xem `routes`)")
    c.add_argument("--then", action="append", help="Thêm bước sau (mã tuyến), có thể lặp lại")
    c.add_argument("--opt", action="append", help="Tùy chọn bước đầu: khóa=giá_trị (JSON được)")
    c.add_argument("--preset", help="ID hoặc tên preset")
    c.add_argument("--out", help="Thư mục đích")
    c.add_argument("--mode", choices=["beside", "folder", "mirror"])
    c.add_argument("--template", help="Mẫu tên, vd {name}_{date}.{format}")
    c.add_argument("--conflict", choices=["suffix", "skip", "overwrite"])
    c.add_argument("--yes", action="store_true", help="Xác nhận ghi đè")
    c.add_argument("--combine", action="store_true", help="Gộp nhiều nguồn thành một đầu ra (ảnh → PDF…)")
    c.add_argument("--recursive", action="store_true", default=True)
    c.add_argument("--hidden", action="store_true", help="Bao gồm tệp ẩn")
    c.add_argument("--workers", type=int)
    c.add_argument("--dry-run", action="store_true", help="Chạy thử: chỉ lập kế hoạch, không ghi tệp")
    c.add_argument("--json", action="store_true", help="Kết quả JSON")
    c.add_argument("--report", help="Ghi báo cáo CSV")
    c.add_argument("--hide-paths", action="store_true")
    c.add_argument("--stop-on-error", action="store_true")
    c.add_argument("--timeout", type=float, default=7200)
    c.add_argument("--name")
    pw = c.add_mutually_exclusive_group()
    pw.add_argument("--password-stdin", action="store_true", help="Đọc mật khẩu PDF từ stdin")
    pw.add_argument("--password-env", metavar="BIEN", help="Đọc mật khẩu từ biến môi trường")
    pw.add_argument("--ask-password", action="store_true", help="Hỏi mật khẩu (không hiện trên màn hình)")
    r = sub.add_parser("routes", help="Liệt kê tuyến và trạng thái năng lực")
    r.add_argument("--format")
    r.add_argument("--json", action="store_true")
    sub.add_parser("doctor", help="Kiểm tra engine trên máy")
    p = sub.add_parser("presets", help="Quản lý preset")
    p.add_argument("action", choices=["list", "export", "import"])
    p.add_argument("target", nargs="?")
    p.add_argument("--file")
    p.add_argument("--json", action="store_true")
    j = sub.add_parser("jobs", help="Lịch sử lô")
    j.add_argument("action", choices=["list", "show", "report", "resume"])
    j.add_argument("target", nargs="?")
    j.add_argument("--limit", type=int, default=30)
    j.add_argument("--json", action="store_true")
    j.add_argument("--hide-paths", action="store_true")
    o = sub.add_parser("ocr-pack", help="Gói ngôn ngữ OCR")
    o.add_argument("action", choices=["list", "install"])
    o.add_argument("file", nargs="?")
    return ap


def _ensure_stdio() -> None:
    """Bản Windows dạng cửa sổ không có console: sys.stdout/stderr là None, ghi log sẽ lỗi. Khi được gọi qua ống (worker),
    các luồng này hợp lệ và giữ nguyên."""
    for name in ("stdout", "stderr"):
        if getattr(sys, name) is None:
            setattr(sys, name, open(os.devnull, "w", encoding="utf-8"))
    # Ống/tệp trên Windows mặc định dùng cp1252 → tên tệp tiếng Việt giữa app và worker sẽ hỏng. Luôn dùng UTF-8
    # (console thật của Windows đã là Unicode nên không bị ảnh hưởng).
    for name in ("stdin", "stdout", "stderr"):
        st = getattr(sys, name)
        if st is not None and hasattr(st, "reconfigure") and (st.encoding or "").lower().replace("-", "") != "utf8":
            try:
                st.reconfigure(encoding="utf-8", errors="replace" if name != "stdin" else "strict")
            except (ValueError, OSError):
                pass


def main(argv: list[str] | None = None) -> int:
    import taki_converter  # noqa: F401
    _ensure_stdio()
    raw = sys.argv[1:] if argv is None else argv
    if raw[:1] == ["--worker"]:            # bản đóng gói: tiến trình worker dùng chung tệp thực thi
        from .worker import main as worker_main
        return worker_main()
    ap = build_parser()
    args = ap.parse_args(argv)
    handlers = {"convert": cmd_convert, "routes": cmd_routes, "doctor": cmd_doctor, "presets": cmd_presets,
                "jobs": cmd_jobs, "ocr-pack": cmd_ocr_pack, "gui": cmd_gui}
    if not args.cmd:
        args = ap.parse_args(["gui"] + (argv or []))
    try:
        return handlers[args.cmd](args)
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
