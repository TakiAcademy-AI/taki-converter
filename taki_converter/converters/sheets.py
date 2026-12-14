"""Bảng tính và dữ liệu: XLSX/XLS/ODS → CSV/TSV, CSV/TSV/JSON ↔ XLSX/CSV/JSON/Markdown (F05)."""
from __future__ import annotations

import csv
import datetime as _dt
import io
import json
import re
from pathlib import Path

from .base import ConvertError, Ctx, out, safe_stem
from ..core.formats import read_text_any, sniff_delimiter

FORMULA_LIKE = re.compile(r"^[=+\-@\t\r]")
LEADING_ZERO = re.compile(r"^0\d+$")
VN_NUMBER = re.compile(r"^-?\d{1,3}(\.\d{3})+(,\d+)?$|^-?\d+,\d+$")
EN_NUMBER = re.compile(r"^-?\d{1,3}(,\d{3})+(\.\d+)?$|^-?\d+\.\d+$|^-?\d+$")
DATE_DMY = re.compile(r"^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$")
DATE_ISO = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")


# ---------------------------------------------------------------- đọc bảng
def read_table(src: Path, opts: dict, ctx: Ctx) -> list[dict]:
    """Trả về danh sách bảng {name, rows(list[list[str|Any]]), header?}."""
    fmt = opts.get("_src_format") or src.suffix.lower().lstrip(".")
    if fmt in ("csv", "tsv", "txt"):
        text, enc = read_text_any(src, opts.get("encoding", "auto"))
        text = text.lstrip("\ufeff")
        delim = opts.get("delimiter") or ("\t" if fmt == "tsv" else sniff_delimiter(text))
        if delim == "\\t":
            delim = "\t"
        quote = opts.get("quotechar") or '"'
        rows = list(csv.reader(io.StringIO(text, newline=""), delimiter=delim, quotechar=quote))
        widths = {len(r) for r in rows if r}
        if len(widths) > 1:
            maxw = max(widths)
            bad = [i + 1 for i, r in enumerate(rows) if r and len(r) != maxw]
            if bad:
                ctx.warn(f"{len(bad)} dòng có số cột khác nhau (ví dụ dòng {', '.join(map(str, bad[:5]))})",
                         kind="data_row")
        return [{"name": src.stem, "rows": rows, "encoding": enc, "delimiter": delim}]
    if fmt in ("xlsx", "xls", "ods"):
        from .office import ensure_xlsx
        import openpyxl
        x = ensure_xlsx(src, ctx)
        values_mode = opts.get("values", "computed")  # computed | formulas
        wb = openpyxl.load_workbook(x, data_only=(values_mode == "computed"), read_only=False)
        want = opts.get("sheets") or wb.sheetnames
        tables = []
        missing_cache = 0
        for name in want:
            if name not in wb.sheetnames:
                raise ConvertError("E_SHEET", f"Không có sheet “{name}”")
            ws = wb[name]
            rows = []
            for r in ws.iter_rows(values_only=True):
                rows.append(list(r))
            while rows and all(v is None for v in rows[-1]):
                rows.pop()
            tables.append({"name": name, "rows": rows})
        if values_mode == "computed":
            wbf = openpyxl.load_workbook(x, data_only=False)
            for t in tables:
                ws = wbf[t["name"]]
                for r_i, r in enumerate(ws.iter_rows(values_only=True)):
                    for c_i, v in enumerate(r):
                        if isinstance(v, str) and v.startswith("=") and r_i < len(t["rows"]) and \
                                c_i < len(t["rows"][r_i]) and t["rows"][r_i][c_i] is None:
                            missing_cache += 1
        if missing_cache:
            ctx.warn(f"{missing_cache} ô công thức chưa có giá trị đã tính (tệp chưa được lưu bởi Excel) — "
                     "đầu ra để trống các ô đó", kind="formula")
        return tables
    if fmt == "json":
        return [json_to_table(src, opts, ctx)]
    raise ConvertError("E_UNSUPPORTED", f"Không đọc được bảng từ .{fmt}")


def _get_path(obj, path: str):
    if not path:
        return obj
    for part in path.strip("$.").split("."):
        if part == "":
            continue
        if isinstance(obj, list):
            obj = obj[int(part)]
        else:
            obj = obj[part]
    return obj


def flatten(obj, prefix="", sep=".", array_mode="index") -> dict:
    flat = {}
    if isinstance(obj, dict):
        for k, v in obj.items():
            flat.update(flatten(v, f"{prefix}{sep}{k}" if prefix else str(k), sep, array_mode))
    elif isinstance(obj, list):
        if array_mode == "json":
            flat[prefix] = json.dumps(obj, ensure_ascii=False)
        elif array_mode == "join" and all(not isinstance(x, (dict, list)) for x in obj):
            flat[prefix] = "; ".join("" if x is None else str(x) for x in obj)
        else:
            for i, v in enumerate(obj):
                flat.update(flatten(v, f"{prefix}[{i}]", sep, array_mode))
    else:
        flat[prefix or "value"] = obj
    return flat


def find_record_arrays(obj, path="$", found=None) -> list[dict]:
    found = found if found is not None else []
    if isinstance(obj, list) and obj and all(isinstance(x, dict) for x in obj[:20]):
        found.append({"path": path, "count": len(obj)})
    if isinstance(obj, dict):
        for k, v in obj.items():
            find_record_arrays(v, f"{path}.{k}", found)
    return found


def json_to_table(src: Path, opts: dict, ctx: Ctx) -> dict:
    text, _ = read_text_any(src)
    try:
        data = json.loads(text)
    except ValueError as e:
        raise ConvertError("E_CORRUPT", f"JSON không hợp lệ: {e}") from e
    arr_path = opts.get("array_path")
    if arr_path is None:
        cands = find_record_arrays(data)
        arr_path = cands[0]["path"] if cands else "$"
        if len(cands) > 1:
            ctx.warn(f"Có {len(cands)} mảng bản ghi; dùng {arr_path}. Chọn đường dẫn khác nếu cần.",
                     kind="json_path", predicted=True)
    try:
        records = _get_path(data, arr_path)
    except (KeyError, IndexError, ValueError, TypeError) as e:
        raise ConvertError("E_JSON_PATH", f"Không tìm thấy đường dẫn mảng {arr_path}") from e
    if isinstance(records, dict):
        records = [records]
    if not isinstance(records, list):
        records = [{"value": records}]
    sep = opts.get("flatten_sep", ".")
    mode = opts.get("array_mode", "index")
    flat = [flatten(r, sep=sep, array_mode=mode) if isinstance(r, (dict, list)) else {"value": r} for r in records]
    cols: list[str] = []
    for r in flat:
        for k in r:
            if k not in cols:
                cols.append(k)
    max_cols = int(opts.get("max_columns") or 500)
    if len(cols) > max_cols:
        ctx.warn(f"{len(cols) - max_cols} cột vượt giới hạn {max_cols} không được ánh xạ", kind="json_unmapped")
        cols = cols[:max_cols]
    # tên cột trùng sau khi chuẩn hóa (khác hoa/thường)
    seen = {}
    header = []
    for c in cols:
        k = c.lower()
        if k in seen:
            seen[k] += 1
            header.append(f"{c}_{seen[k]}")
            ctx.warn(f"Tên cột trùng “{c}” → đổi thành “{c}_{seen[k]}”", kind="json_dup")
        else:
            seen[k] = 0
            header.append(c)
    rows = [header] + [[r.get(c) for c in cols] for r in flat]
    return {"name": src.stem, "rows": rows, "array_path": arr_path}


# ---------------------------------------------------------------- kiểu dữ liệu
def header_row_count(rows: list[list], merges: list | None = None, max_rows: int = 4) -> int:
    """Số dòng tiêu đề của bảng (BUG-1478). Tiêu đề nhiều dòng thường gặp ở bảng trích từ PDF: ô gộp ở dòng đầu
    ("Quý III" trải hai cột, "Khu vực" trải hai dòng) và dòng dưới chứa tiêu đề con ("Số đơn", "Doanh thu").
    = dòng cuối của ô gộp bắt đầu từ dòng 0, nối thêm các dòng đầu không có ô nào giống số (khi phía dưới còn dòng có số);
    ít nhất 1, chừa lại ≥ 1 dòng dữ liệu. Dòng chỉ có chữ bị tính nhầm là tiêu đề không hại: nó vẫn được ghi dạng chữ."""
    if not rows:
        return 0
    n = 1 + max([m[2] for m in (merges or []) if m and m[0] == 0] or [0])
    limit = max(1, min(max_rows, len(rows) - 1))

    def numeric_like(v) -> bool:
        s = str(v).strip()
        return bool(s) and (re.match(r"^-?\d+$", s) or VN_NUMBER.match(s) or EN_NUMBER.match(s)
                            or DATE_DMY.match(s) or DATE_ISO.match(s)) is not None

    while n < limit and any(str(v).strip() for v in rows[n]) and not any(numeric_like(v) for v in rows[n]) \
            and any(numeric_like(v) for r in rows[n + 1:] for v in r):
        n += 1
    return min(n, limit)


def infer_column_types(rows: list[list], locale: str = "vi", has_header: bool = True, header_rows: int | None = None) -> list[str]:
    if header_rows is None:
        header_rows = 1 if has_header else 0
    body = rows[header_rows:]
    ncol = max((len(r) for r in rows), default=0)
    types = []
    for c in range(ncol):
        vals = [str(r[c]).strip() for r in body if c < len(r) and r[c] not in (None, "")]
        if not vals:
            types.append("text")
            continue
        if any(LEADING_ZERO.match(v) for v in vals):
            types.append("code")
            continue
        if all(DATE_DMY.match(v) or DATE_ISO.match(v) for v in vals):
            types.append("date")
            continue
        num_re = VN_NUMBER if locale == "vi" else EN_NUMBER
        if all(re.match(r"^-?\d+$", v) or num_re.match(v) for v in vals):
            types.append("number")
            continue
        types.append("text")
    return types


def parse_number(v: str, locale: str):
    s = v.strip().replace("\u00a0", "").replace(" ", "")
    if locale == "vi" and ("," in s or re.search(r"\.\d{3}(\D|$)", s)):
        s = s.replace(".", "").replace(",", ".")
    else:
        s = s.replace(",", "")
    try:
        f = float(s)
        return int(f) if f.is_integer() and "." not in s else f
    except ValueError:
        return v


def parse_date(v: str):
    m = DATE_DMY.match(v.strip())
    if m:
        d, mth, y = map(int, m.groups())
        try:
            return _dt.date(y, mth, d)
        except ValueError:
            return v
    m = DATE_ISO.match(v.strip())
    if m:
        try:
            return _dt.date(*map(int, m.groups()))
        except ValueError:
            return v
    return v


def write_xlsx(tables: list[dict], dst: Path, opts: dict, ctx: Ctx):
    import openpyxl
    from openpyxl.utils import get_column_letter
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    locale = opts.get("locale", "vi")
    has_header = opts.get("has_header", True)
    forced = opts.get("column_types") or {}
    formula_mode = opts.get("formula_like", "escape")  # escape | raw
    formula_hits = 0
    used = set()
    for t in tables:
        name = re.sub(r"[\[\]:*?/\\]", "_", str(t["name"]))[:31] or "Sheet"
        base, i = name, 1
        while name.lower() in used:
            name = f"{base[:28]}_{i}"
            i += 1
        used.add(name.lower())
        ws = wb.create_sheet(name)
        rows = t["rows"]
        types = t.get("types") or infer_column_types(
            [[("" if v is None else str(v)) for v in r] for r in rows], locale, has_header)
        header = rows[0] if (rows and has_header) else []
        for c_i, h in enumerate(header):
            if str(h) in forced:
                types[c_i] = forced[str(h)]
        for r_i, r in enumerate(rows):
            for c_i, v in enumerate(r):
                cell = ws.cell(row=r_i + 1, column=c_i + 1)
                if v is None or v == "":
                    continue
                if has_header and r_i == 0:
                    cell.value = str(v)
                    continue
                typ = types[c_i] if c_i < len(types) else "text"
                if not isinstance(v, str):
                    cell.value = v
                    continue
                if typ == "number":
                    cell.value = parse_number(v, locale)
                elif typ == "date":
                    dv = parse_date(v)
                    cell.value = dv
                    if isinstance(dv, _dt.date):
                        cell.number_format = "dd/mm/yyyy"
                else:
                    if FORMULA_LIKE.match(v) and len(v) > 1:
                        formula_hits += 1
                        if formula_mode == "escape":
                            cell.value = v
                            cell.data_type = "s"
                            cell.quotePrefix = True
                            continue
                    cell.value = v
                    cell.data_type = "s"
                    if typ == "code":
                        cell.number_format = "@"
        for c_i, typ in enumerate(types):
            if typ == "code":
                ws.column_dimensions[get_column_letter(c_i + 1)].number_format = "@"
        if has_header and rows:
            ws.freeze_panes = "A2"
        t["types"] = types
    if formula_hits:
        ctx.warn(f"{formula_hits} ô trông giống công thức (=,+,-,@) được giữ dạng chữ để tránh thực thi"
                 if formula_mode == "escape" else f"{formula_hits} ô dạng công thức được xuất thô theo lựa chọn",
                 kind="formula_injection")
    wb.save(str(dst))


def _cell_str(v) -> str:
    if v is None:
        return ""
    if isinstance(v, _dt.datetime):
        return v.strftime("%Y-%m-%d %H:%M:%S") if (v.hour or v.minute or v.second) else v.strftime("%Y-%m-%d")
    if isinstance(v, _dt.date):
        return v.isoformat()
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def write_csv(rows, dst: Path, delimiter=",", bom=True, escape_formulas=False):
    with open(dst, "w", encoding="utf-8-sig" if bom else "utf-8", newline="") as f:
        w = csv.writer(f, delimiter=delimiter, quoting=csv.QUOTE_MINIMAL, lineterminator="\r\n")
        for r in rows:
            vals = [_cell_str(v) for v in r]
            if escape_formulas:
                vals = ["'" + v if FORMULA_LIKE.match(v) and len(v) > 1 else v for v in vals]
            w.writerow(vals)


def table_convert(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    target = opts.get("_target", "csv")
    tables = read_table(src, opts, ctx)
    results = []
    multi = len(tables) > 1
    for i, t in enumerate(tables, 1):
        rows = t["rows"]
        stem = f"{src.stem}_{safe_stem(t['name'])}" if multi else src.stem
        if target in ("csv", "tsv"):
            dst = out_dir / f"{stem}.{target}"
            write_csv(rows, dst, "\t" if target == "tsv" else (opts.get("out_delimiter") or ","),
                      bom=opts.get("bom", True), escape_formulas=opts.get("escape_formulas_csv", False))
            results.append(out(dst, target, sheet=t["name"], rows=len(rows)))
        elif target == "json":
            dst = out_dir / f"{stem}.json"
            has_header = opts.get("has_header", True)
            if has_header and rows:
                hdr = [str(h) if h is not None else f"col{j + 1}" for j, h in enumerate(rows[0])]
                data = [{hdr[j]: (_json_val(v)) for j, v in enumerate(r) if j < len(hdr)} for r in rows[1:]]
            else:
                data = [[_json_val(v) for v in r] for r in rows]
            dst.write_text(json.dumps(data, ensure_ascii=False, indent=2), "utf-8")
            results.append(out(dst, "json", sheet=t["name"], rows=len(data)))
        elif target == "md":
            dst = out_dir / f"{stem}.md"
            dst.write_text(rows_to_markdown(rows, title=t["name"] if multi else None, source=src.name), "utf-8")
            results.append(out(dst, "md", sheet=t["name"]))
        elif target == "xlsx":
            continue
        ctx.progress(i, len(tables), t["name"])
    if target == "xlsx":
        dst = out_dir / f"{src.stem}.xlsx"
        write_xlsx(tables, dst, opts, ctx)
        results.append(out(dst, "xlsx", sheets=len(tables), types=tables[0].get("types")))
    empty = sum(1 for t in tables for r in t["rows"][1:] for v in r if v in (None, ""))
    if empty:
        ctx.warn(f"{empty} ô rỗng được giữ rỗng", kind="empty_cells", severity="info")
    return results


def _json_val(v):
    if isinstance(v, (_dt.date, _dt.datetime)):
        return v.isoformat()
    return v


def _md_escape(v) -> str:
    return _cell_str(v).replace("|", "\\|").replace("\r\n", "<br>").replace("\n", "<br>")


def rows_to_markdown(rows, title=None, source=None) -> str:
    if not rows:
        return ""
    w = max(len(r) for r in rows)
    norm = [list(r) + [""] * (w - len(r)) for r in rows]
    lines = []
    if title:
        lines += [f"## {title}", ""]
    lines.append("| " + " | ".join(_md_escape(v) for v in norm[0]) + " |")
    lines.append("|" + "---|" * w)
    for r in norm[1:]:
        lines.append("| " + " | ".join(_md_escape(v) for v in r) + " |")
    if source:
        lines += ["", f"<!-- nguồn: {source} -->"]
    return "\n".join(lines) + "\n"


def preview_table(src: Path, opts: dict, limit: int = 50) -> dict:
    ctx = Ctx(options=opts)
    tables = read_table(src, opts, ctx)
    res = []
    for t in tables:
        rows = [[_cell_str(v) for v in r] for r in t["rows"][: limit + 1]]
        types = infer_column_types([[_cell_str(v) for v in r] for r in t["rows"]], opts.get("locale", "vi"))
        res.append({"name": t["name"], "rows": rows, "total_rows": len(t["rows"]), "types": types,
                    "delimiter": t.get("delimiter"), "encoding": t.get("encoding"), "array_path": t.get("array_path")})
    extra = {}
    if (opts.get("_src_format") or src.suffix.lower().lstrip(".")) == "json":
        text, _ = read_text_any(src)
        extra["array_candidates"] = find_record_arrays(json.loads(text))
    return {"tables": res, "warnings": ctx.warnings, **extra}
