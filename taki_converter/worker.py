"""Worker độc lập: chạy một task (chuỗi bước) trong tiến trình riêng, giao tiếp qua JSON lines (F17)."""
from __future__ import annotations

import json
import sys
import traceback
from pathlib import Path


_EMIT = False   # chỉ in JSON lines khi chạy như tiến trình worker riêng


def emit(obj: dict):
    if not _EMIT:
        return
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def apply_limits(settings: dict):
    try:
        import resource
    except ImportError:  # Windows: giới hạn do tiến trình cha theo dõi thời gian
        return
    mem = int(settings.get("memory_limit_mb") or 0)
    if mem > 0:
        try:
            soft = mem * 1024 * 1024
            resource.setrlimit(resource.RLIMIT_AS, (soft, soft))
        except (ValueError, OSError):
            pass


def check_input_limits(paths: list[str], settings: dict):
    from .converters.base import ConvertError
    from .core.formats import sniff
    max_mb = float(settings.get("max_file_mb") or 0)
    for p in paths:
        pp = Path(p)
        if pp.is_file() and max_mb and pp.stat().st_size > max_mb * 1024 * 1024:
            raise ConvertError("E_LIMIT_SIZE", f"{pp.name} vượt giới hạn {max_mb:.0f} MB",
                               "Tăng giới hạn trong Cài đặt")
        if pp.is_file() and sniff(pp) == "pdf" and settings.get("max_pages"):
            import pymupdf
            try:
                with pymupdf.open(str(pp)) as d:
                    if not d.needs_pass and d.page_count > int(settings["max_pages"]):
                        raise ConvertError("E_LIMIT_PAGES", f"{pp.name} có {d.page_count} trang, vượt giới hạn "
                                                            f"{settings['max_pages']}")
            except ConvertError:
                raise
            except Exception:  # noqa: BLE001
                pass
        if pp.is_file() and pp.suffix.lower() in (".docx", ".xlsx", ".pptx", ".epub", ".odt", ".ods", ".odp"):
            import zipfile
            try:
                with zipfile.ZipFile(pp) as z:
                    total = sum(i.file_size for i in z.infolist())
                    if total > max(200 << 20, pp.stat().st_size * 200):
                        raise ConvertError("E_LIMIT_ZIP", f"{pp.name}: nội dung giải nén bất thường ({total >> 20} MB)",
                                           "Có thể là zip bomb — tệp bị chặn")
                    depth = max((n.count("/") for n in z.namelist()), default=0)
                    if depth > 12 * int(settings.get("max_container_depth", 3)):
                        raise ConvertError("E_LIMIT_DEPTH", f"{pp.name}: cấu trúc lồng quá sâu")
            except zipfile.BadZipFile:
                pass


def run(spec: dict) -> dict:
    from .converters.base import ConvertError, Ctx
    from .core.capability import OP_INDEX, default_options, resolve_fn
    from .core.formats import sniff
    settings = spec.get("settings", {})
    staging = Path(spec["staging"])
    inputs = list(spec["inputs"])
    steps = spec["steps"]
    passwords = spec.get("passwords", {})
    all_warnings = []
    check_input_limits(inputs, settings)
    outputs: list[dict] = []
    for i, step in enumerate(steps, 1):
        op = OP_INDEX[step["op"]]
        last = i == len(steps)
        out_dir = staging / ("final" if last else f"s{i}")
        out_dir.mkdir(parents=True, exist_ok=True)
        opts = {**default_options(step["op"]), **(step.get("options") or {})}
        opts["_target"] = op["target"]
        opts["_src_format"] = sniff(inputs[0]) if Path(inputs[0]).is_file() else None
        if spec.get("out_stem") and last and not op.get("multi_output"):
            opts.setdefault("_out_stem", spec["out_stem"])

        def prog(done, total, label="", _i=i):
            emit({"type": "progress", "step": _i, "steps": len(steps), "done": done, "total": total, "label": label})

        ctx = Ctx(options=opts, passwords=passwords, settings=settings, on_progress=prog, work_dir=staging / "work")
        emit({"type": "progress", "step": i, "steps": len(steps), "done": 0, "total": 0, "label": op["label"]})
        res = resolve_fn(step["op"])(inputs, out_dir, opts, ctx)
        for w in ctx.warnings:
            w["step"] = op["label"]
        all_warnings += ctx.warnings
        if last:
            outputs = res
        else:
            nxt = OP_INDEX[steps[i]["op"]]
            files = [r["path"] for r in res if r["format"] in nxt["sources"]]
            if not files:
                raise ConvertError("E_PIPELINE", f"Bước {i} không tạo đầu ra phù hợp cho bước {i + 1}")
            inputs = files
            passwords = {**passwords, **{f: passwords.get("*") for f in files if passwords.get("*")}}
    return {"outputs": outputs, "warnings": all_warnings}


def main():
    global _EMIT
    _EMIT = True
    spec = json.loads(sys.stdin.read())
    apply_limits(spec.get("settings", {}))
    from .converters.base import ConvertError
    try:
        res = run(spec)
        emit({"type": "result", **res})
        return 0
    except ConvertError as e:
        emit({"type": "error", "code": e.code, "message": e.message, "hint": e.hint, "detail": e.detail})
        return 2
    except MemoryError:
        emit({"type": "error", "code": "E_MEMORY", "message": "Vượt giới hạn bộ nhớ của worker",
              "hint": "Tăng giới hạn bộ nhớ trong Cài đặt hoặc giảm DPI"})
        return 2
    except Exception as e:  # noqa: BLE001
        emit({"type": "error", "code": "E_INTERNAL", "message": f"Lỗi xử lý: {type(e).__name__}: {e}",
              "hint": "Xem nhật ký chẩn đoán", "trace": traceback.format_exc()[-2000:]})
        return 3


if __name__ == "__main__":
    import taki_converter  # noqa: F401  (tắt cảnh báo fitz)
    raise SystemExit(main())
