"""Mẫu tên đầu ra, chuẩn hóa ký tự, xử lý trùng tên (F14)."""
from __future__ import annotations

import datetime as _dt
import re
import unicodedata
from pathlib import Path

FORBIDDEN = '<>:"/\\|?*'
WINDOWS_RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
MAX_NAME_BYTES = 240
_TOKEN = re.compile(r"\{(name|page|sheet|slide|format|date|time|index|ext|chapter|source_dir)(?::([^}]*))?\}")


def strip_accents(s: str) -> str:
    s = s.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def sanitize_component(name: str, ascii_only: bool = False) -> tuple[str, list[str]]:
    """Chuẩn hóa một thành phần tên tệp; trả về (tên, ghi chú thay đổi)."""
    notes = []
    n = unicodedata.normalize("NFC", name)
    if ascii_only:
        n2 = strip_accents(n)
        if n2 != n:
            notes.append("Bỏ dấu tiếng Việt")
        n = n2
    out = []
    for c in n:
        if c in FORBIDDEN or ord(c) < 32:
            out.append("_")
        else:
            out.append(c)
    n2 = "".join(out)
    if n2 != n:
        notes.append("Thay ký tự cấm bằng _")
    n = n2.strip().rstrip(".")
    if not n:
        n = "untitled"
        notes.append("Tên rỗng → untitled")
    stem = n.split(".")[0].upper()
    if stem in WINDOWS_RESERVED:
        n = "_" + n
        notes.append("Tên trùng tên hệ thống Windows")
    b = n.encode("utf-8")
    if len(b) > MAX_NAME_BYTES:
        p = Path(n)
        suf = p.suffix
        stem_b = p.stem.encode("utf-8")[: MAX_NAME_BYTES - len(suf.encode()) - 1]
        n = stem_b.decode("utf-8", "ignore") + suf
        notes.append("Rút gọn tên quá dài")
    return n, notes


def render_template(template: str, *, name: str, fmt: str, index: int = 1, page: int | None = None,
                    sheet: str | None = None, slide: int | None = None, chapter: str | None = None,
                    now: _dt.datetime | None = None) -> str:
    now = now or _dt.datetime.now()

    def rep(m: re.Match) -> str:
        key, spec = m.group(1), m.group(2)
        if key == "name":
            return name
        if key in ("format", "ext"):
            return fmt
        if key == "date":
            return now.strftime(spec or "%Y-%m-%d")
        if key == "time":
            return now.strftime(spec or "%H%M%S")
        if key in ("index", "page", "slide"):
            val = {"index": index, "page": page if page is not None else index,
                   "slide": slide if slide is not None else index}[key]
            if spec and spec.isdigit():
                return str(val).zfill(int(spec))
            return str(val)
        if key == "sheet":
            return sheet or ""
        if key == "chapter":
            return chapter or ""
        return m.group(0)

    out = _TOKEN.sub(rep, template)
    if not out.lower().endswith("." + fmt.lower()):
        out = f"{out}.{fmt}"
    return out


def render_sheet_name(spec: dict, sheet: str) -> str:
    """Tên tệp của một sheet khi mẫu tên có {sheet} (mỗi sheet một tệp). spec do plan() lưu trong planned."""
    raw = render_template(spec["template"], name=spec["name"], fmt=spec["fmt"], index=spec.get("index", 1), sheet=sheet)
    return sanitize_component(raw, spec.get("ascii_only", False))[0]


def unique_path(target: Path, taken: set[str] | None = None, case_insensitive: bool = True) -> Path:
    """Thêm hậu tố (1), (2)... nếu trùng trên đĩa hoặc trong lô (so sánh không phân biệt hoa/thường)."""
    taken = taken if taken is not None else set()

    def key(p: Path) -> str:
        s = unicodedata.normalize("NFC", str(p))
        return s.lower() if case_insensitive else s

    def exists(p: Path) -> bool:
        if key(p) in taken:
            return True
        if p.exists():
            return True
        if case_insensitive and p.parent.exists():
            low = p.name.lower()
            try:
                return any(c.name.lower() == low for c in p.parent.iterdir())
            except OSError:
                return False
        return False

    if not exists(target):
        taken.add(key(target))
        return target
    stem, suf = target.stem, target.suffix
    i = 1
    while True:
        cand = target.with_name(f"{stem} ({i}){suf}")
        if not exists(cand):
            taken.add(key(cand))
            return cand
        i += 1


def same_physical(a: Path, b: Path) -> bool:
    try:
        return a.exists() and b.exists() and a.samefile(b)
    except OSError:
        return False


def plan_output(src: Path, *, fmt: str, mode: str, out_dir: str | None, root: str | None,
                template: str, index: int = 1, ascii_only: bool = False, extra: dict | None = None) -> dict:
    """Tính đường dẫn đích cuối cùng + ghi chú chuẩn hóa (dùng cho preview & job)."""
    extra = extra or {}
    raw = render_template(template, name=src.stem, fmt=fmt, index=index, **extra)
    clean, notes = sanitize_component(raw, ascii_only)
    if mode == "beside":
        folder = src.parent
    elif mode == "mirror" and root:
        try:
            rel = src.parent.resolve().relative_to(Path(root).resolve())
        except ValueError:
            rel = Path()
        folder = Path(out_dir or src.parent) / rel
    else:
        folder = Path(out_dir) if out_dir else src.parent
    return {"dir": str(folder), "name": clean, "path": str(folder / clean), "notes": notes}
