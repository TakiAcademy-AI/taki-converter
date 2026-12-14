"""Trích bảng từ PDF có chữ hoặc scan → XLSX/CSV, có chỉnh lưới và kiểu cột (F11)."""
from __future__ import annotations

import json
import re
import uuid
from pathlib import Path

from .base import ConvertError, Ctx, open_pdf, out, parse_pages, safe_stem

CONFUSABLE = re.compile(r"[OoIlSB]")


def _words_text_pdf(page, clip=None) -> list[dict]:
    return [{"text": w[4], "bbox": [w[0], w[1], w[2], w[3]], "conf": 100.0}
            for w in page.get_text("words", clip=clip)]


def _words_ocr(page, clip, ctx: Ctx, lang: str, dpi: int = 300) -> list[dict]:
    import pymupdf
    from PIL import Image
    from .ocr import preprocess, tesseract_tsv
    zoom = dpi / 72
    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=clip)
    im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    proc, _ = preprocess(im, {"contrast": True})
    words = tesseract_tsv(proc, lang, 6)
    ox, oy = (clip.x0, clip.y0) if clip else (0, 0)
    return [{"text": w["text"], "conf": w["conf"],
             "bbox": [ox + w["bbox"][0] / zoom, oy + w["bbox"][1] / zoom, ox + w["bbox"][2] / zoom,
                      oy + w["bbox"][3] / zoom]} for w in words]


def _cluster(values: list[tuple[float, float]], gap: float) -> list[float]:
    """Từ các khoảng [a,b] → ranh giới giữa các cụm."""
    if not values:
        return []
    values = sorted(values)
    groups = [[values[0][0], values[0][1]]]
    for a, b in values[1:]:
        if a <= groups[-1][1] + gap:
            groups[-1][1] = max(groups[-1][1], b)
        else:
            groups.append([a, b])
    bounds = [groups[0][0] - 1]
    for g1, g2 in zip(groups, groups[1:]):
        bounds.append((g1[1] + g2[0]) / 2)
    bounds.append(groups[-1][1] + 1)
    return bounds


def infer_grid(words: list[dict]) -> tuple[list[float], list[float]]:
    if not words:
        return [], []
    hs = sorted(w["bbox"][3] - w["bbox"][1] for w in words)
    h = hs[len(hs) // 2] or 8
    rows = _cluster([(w["bbox"][1] + h * 0.25, w["bbox"][3] - h * 0.25) for w in words], h * 0.2)
    cols = _cluster([(w["bbox"][0], w["bbox"][2]) for w in words], h * 0.9)
    return cols, rows


def assign(words, cols, rows, merges=None):
    nr, nc = max(len(rows) - 1, 0), max(len(cols) - 1, 0)
    cells = [[[] for _ in range(nc)] for _ in range(nr)]
    confs = [[[] for _ in range(nc)] for _ in range(nr)]

    def idx(bounds, v):
        for i in range(len(bounds) - 1):
            if bounds[i] <= v < bounds[i + 1]:
                return i
        return None

    for w in sorted(words, key=lambda w: (w["bbox"][1], w["bbox"][0])):
        cx, cy = (w["bbox"][0] + w["bbox"][2]) / 2, (w["bbox"][1] + w["bbox"][3]) / 2
        r, c = idx(rows, cy), idx(cols, cx)
        if r is None or c is None:
            continue
        cells[r][c].append(w["text"])
        confs[r][c].append(w["conf"])
    for m in merges or []:   # gộp ô: nội dung về ô đầu
        r0, c0, r1, c1 = m
        acc = []
        for r in range(r0, r1 + 1):
            for c in range(c0, c1 + 1):
                if (r, c) != (r0, c0) and r < nr and c < nc:
                    acc += cells[r][c]
                    cells[r][c] = []
        if r0 < nr and c0 < nc:
            cells[r0][c0] += acc
    text = [[" ".join(x) for x in row] for row in cells]
    conf = [[round(min(x), 1) if x else None for x in row] for row in confs]
    return text, conf


def detect(src: Path, page_no: int, region: list[float] | None, ctx: Ctx, lang: str = "vie+eng",
           force_ocr: bool = False) -> dict:
    import pymupdf
    from .pdf_convert import classify_page
    doc = open_pdf(src, ctx)
    page = doc[page_no - 1]
    clip = pymupdf.Rect(region) if region else None
    ptype = classify_page(page)["type"]
    source = "ocr" if (force_ocr or ptype == "scan") else "text"
    words = _words_ocr(page, clip or page.rect, ctx, lang) if source == "ocr" else _words_text_pdf(page, clip)
    cols = rows = None
    merges = []
    if source == "text":
        try:
            tabs = page.find_tables(clip=clip) if clip else page.find_tables()
            if tabs.tables:
                t = tabs.tables[0]
                xs = sorted({round(c[0], 1) for c in t.cells if c} | {round(c[2], 1) for c in t.cells if c})
                ys = sorted({round(c[1], 1) for c in t.cells if c} | {round(c[3], 1) for c in t.cells if c})
                cols, rows = _dedupe(xs), _dedupe(ys)
                # ô gộp: cell trải nhiều cột/hàng
                for c in t.cells:
                    if not c:
                        continue
                    c0, c1 = _span(cols, c[0], c[2])
                    r0, r1 = _span(rows, c[1], c[3])
                    if c1 > c0 or r1 > r0:
                        merges.append([r0, c0, r1, c1])
                if not region:
                    region = list(t.bbox)
                    words = _words_text_pdf(page, pymupdf.Rect(t.bbox))
        except Exception:  # noqa: BLE001
            pass
    if cols is None:
        cols, rows = infer_grid(words)
    doc.close()
    g = {"id": uuid.uuid4().hex[:10], "source_file": str(src), "page": page_no, "region": region,
         "source": source, "words": words, "cols": cols, "rows": rows, "merges": merges, "col_types": {}}
    return refresh(g)


def _dedupe(vals, tol=2.0):
    res = []
    for v in sorted(vals):
        if not res or v - res[-1] > tol:
            res.append(v)
    return res


def _span(bounds, a, b):
    i0 = min(range(len(bounds)), key=lambda i: abs(bounds[i] - a))
    i1 = min(range(len(bounds)), key=lambda i: abs(bounds[i] - b))
    return i0, max(i0, i1 - 1)


def refresh(g: dict) -> dict:
    text, conf = assign(g["words"], g["cols"], g["rows"], g.get("merges"))
    edits = g.get("edits") or {}
    for key, v in edits.items():
        r, c = map(int, key.split(","))
        if r < len(text) and c < len(text[r]):
            text[r][c] = v
    g["cells"] = text
    g["conf"] = conf
    from .sheets import header_row_count, infer_column_types
    # tiêu đề có thể nhiều dòng (ô gộp "Quý III" trên "Số đơn / Doanh thu"): coi dòng 2 là dữ liệu thì cột số thành Text (BUG-1478)
    g["header_rows"] = header_row_count(text, g.get("merges"))
    types = infer_column_types(text, "vi", header_rows=g["header_rows"])
    types = [g.get("col_types", {}).get(str(i), t) for i, t in enumerate(types)]
    g["types"] = types
    flags = []
    for r, row in enumerate(text):
        for c, v in enumerate(row):
            cf = conf[r][c]
            if cf is not None and cf < 75:
                flags.append({"row": r, "col": c, "reason": f"OCR chưa chắc ({cf})"})
            if c < len(types) and types[c] in ("number", "code") and v and CONFUSABLE.search(v) and re.search(r"\d", v):
                flags.append({"row": r, "col": c, "reason": "Ký tự dễ nhầm với số (O/0, l/1, S/5, B/8)"})
    for c, t in enumerate(types):
        if t == "code":
            flags.append({"row": None, "col": c, "reason": "Cột mã có số 0 đầu — giữ dạng văn bản"})
    g["flags"] = flags
    return g


def export(grids: list[dict], out_dir: Path, target: str, ctx: Ctx, stem: str) -> list[dict]:
    res = []
    if target == "csv":
        from .sheets import write_csv
        for i, g in enumerate(grids, 1):
            dst = out_dir / f"{stem}_trang{g['page']:03d}_bang{i:02d}.csv"
            write_csv(g["cells"], dst)
            res.append(out(dst, "csv", page=g["page"], rows=len(g["cells"])))
        return res
    import openpyxl
    from openpyxl.comments import Comment
    from .sheets import parse_date, parse_number
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    src_ws_rows = [["Bảng", "Tệp nguồn", "Trang", "Nguồn chữ", "Số dòng", "Cảnh báo còn lại"]]
    for i, g in enumerate(grids, 1):
        name = (g.get("sheet_name") or f"Trang{g['page']}_Bang{i}")[:31]
        name = re.sub(r"[\[\]:*?/\\]", "_", name)
        ws = wb.create_sheet(name)
        types = g.get("types") or []
        hdr = g.get("header_rows") or 1
        for r, row in enumerate(g["cells"]):
            for c, v in enumerate(row):
                if v in (None, ""):
                    continue
                cell = ws.cell(row=r + 1, column=c + 1)
                t = types[c] if c < len(types) and r >= hdr else "text"
                if t == "number":
                    pv = parse_number(v, "vi")
                    cell.value = pv
                elif t == "date":
                    cell.value = parse_date(v)
                    cell.number_format = "dd/mm/yyyy"
                else:
                    cell.value = str(v)
                    cell.data_type = "s"
                    if t == "code":
                        cell.number_format = "@"
                cf = g["conf"][r][c] if r < len(g["conf"]) and c < len(g["conf"][r]) else None
                if cf is not None and cf < 75:
                    cell.comment = Comment(f"OCR tin cậy {cf}", "TAKI")
        for m in g.get("merges") or []:
            r0, c0, r1, c1 = m
            if r1 > r0 or c1 > c0:
                ws.merge_cells(start_row=r0 + 1, start_column=c0 + 1, end_row=r1 + 1, end_column=c1 + 1)
        src_ws_rows.append([name, Path(g["source_file"]).name, g["page"], g["source"], len(g["cells"]),
                            len([f for f in g.get("flags", []) if f["row"] is not None])])
    ws = wb.create_sheet("Nguồn")
    for row in src_ws_rows:
        ws.append(row)
    dst = out_dir / f"{stem}_bang.xlsx"
    wb.save(str(dst))
    return [out(dst, "xlsx", tables=len(grids))]


def extract_tables(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    """Op hàng đợi: tự nhận diện bảng trên các trang chọn (hoặc dùng lưới đã hiệu đính)."""
    src = Path(inputs[0])
    target = opts.get("_target", "xlsx")
    grids = opts.get("grids")
    if opts.get("grid_file"):
        grids = json.loads(Path(opts["grid_file"]).read_text("utf-8"))
    if not grids:
        doc = open_pdf(src, ctx)
        sel = parse_pages(opts.get("pages"), doc.page_count)
        doc.close()
        grids = []
        for k, p in enumerate(sel, 1):
            g = detect(src, p + 1, None, ctx, opts.get("lang", "vie+eng"), opts.get("force_ocr", False))
            if g["cells"] and len(g["cells"]) >= 2 and len(g["cells"][0]) >= 2:
                grids.append(g)
            ctx.progress(k, len(sel), f"Trang {p + 1}")
    else:
        grids = [refresh(g) for g in grids]
    if not grids:
        raise ConvertError("E_NO_TABLE", "Không nhận diện được bảng trên các trang đã chọn",
                           "Khoanh vùng bảng thủ công trong màn hình Trích bảng")
    remaining = sum(len([f for f in g["flags"] if f["row"] is not None]) for g in grids)
    if remaining:
        ctx.warn(f"Còn {remaining} ô cần rà (OCR chưa chắc / ký tự dễ nhầm)", kind="table_review")
    return export(grids, out_dir, target, ctx, safe_stem(src.stem))
