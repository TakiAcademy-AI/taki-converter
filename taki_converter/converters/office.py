"""Office/ODF/RTF → PDF/DOCX; bảng tính → PDF; slide → PDF/PNG/JPG (F04, F05, F06)."""
from __future__ import annotations

import functools
import re
import shutil
import subprocess
import zipfile
from pathlib import Path

from .base import ConvertError, Ctx, open_pdf, out, parse_pages, safe_stem, soffice_convert
from ..core.proc import NO_WINDOW

PAPER_MM = {"A3": (297, 420), "A4": (210, 297), "A5": (148, 210), "Letter": (215.9, 279.4), "Legal": (215.9, 355.6)}


@functools.lru_cache(maxsize=1)
def installed_font_families() -> set[str]:
    fams: set[str] = set()
    fc = shutil.which("fc-list")
    if fc:
        try:
            r = subprocess.run([fc, ":", "family"], capture_output=True, text=True, timeout=30, **NO_WINDOW)
            for line in r.stdout.splitlines():
                for f in line.split(","):
                    fams.add(f.strip().lower())
        except (OSError, subprocess.SubprocessError):
            pass
    else:  # Windows/macOS không có fontconfig: quét thư mục font
        for d in (Path("C:/Windows/Fonts"), Path("/Library/Fonts"), Path("/System/Library/Fonts"),
                  Path.home() / "Library/Fonts"):
            if d.exists():
                for f in d.rglob("*.tt[fc]"):
                    fams.add(re.sub(r"[-_ ]?(bold|italic|regular|light|medium|bd|it|bi)$", "", f.stem.lower()))
    return fams


def substitute_for(font: str) -> str:
    fc = shutil.which("fc-match")
    if fc:
        try:
            return subprocess.run([fc, "-f", "%{family[0]}", font], capture_output=True, text=True,
                                  timeout=10, **NO_WINDOW).stdout.strip() or "font mặc định"
        except (OSError, subprocess.SubprocessError):
            pass
    return "font mặc định"


def fonts_in_ooxml(path: Path) -> set[str]:
    fonts: set[str] = set()
    try:
        with zipfile.ZipFile(path) as z:
            for n in z.namelist():
                if not n.endswith(".xml") or not (n.startswith(("word/", "ppt/slides/", "ppt/theme", "xl/styles",
                                                                "ppt/slideLayouts", "ppt/slideMasters"))):
                    continue
                x = z.read(n).decode("utf-8", "ignore")
                fonts.update(re.findall(r'w:(?:ascii|hAnsi|cs)="([^"]+)"', x))
                fonts.update(re.findall(r'<a:(?:latin|ea|cs) typeface="([^"+][^"]*)"', x))
                fonts.update(re.findall(r'<name val="([^"]+)"', x))
    except (zipfile.BadZipFile, OSError):
        pass
    return {f for f in fonts if f and not f.startswith("+")}


# Font thay thế tương thích số đo (giữ nguyên ngắt dòng/trang)
METRIC_COMPATIBLE = {"calibri": "carlito", "cambria": "caladea", "arial": "liberation sans",
                     "times new roman": "liberation serif", "courier new": "liberation mono",
                     "helvetica": "liberation sans", "times": "liberation serif", "courier": "liberation mono"}
_STYLE_WORDS = re.compile(r"(book|regular|roman|bold|italic|oblique|light|medium|semibold|black|condensed|psmt|mt|ps)$")


def norm_font(name: str) -> str:
    n = name.lower().split("+")[-1]
    n = re.sub(r"[\s_\-,]", "", n)
    prev = None
    while prev != n:
        prev = n
        n = _STYLE_WORDS.sub("", n)
    return n


def has_font(name: str) -> bool:
    have = installed_font_families()
    if not have:
        return True
    key = norm_font(name)
    return any(norm_font(h) == key for h in have) if key else True


def check_fonts(path: Path, ctx: Ctx):
    """Dự báo thay font: font được tài liệu dùng nhưng máy không có."""
    if not installed_font_families():
        return []
    missing = []
    for f in sorted(fonts_in_ooxml(path)):
        if not has_font(f):
            sub = substitute_for(f)
            compat = METRIC_COMPATIBLE.get(f.lower()) == sub.lower()
            missing.append({"font": f, "substitute": sub, "metric_compatible": compat})
            if compat:
                ctx.warn(f"Font “{f}” được thay bằng “{sub}” (tương thích kích thước)", kind="font", predicted=True,
                         severity="info", font=f, substitute=sub)
            else:
                ctx.warn(f"Thiếu font “{f}” — sẽ thay bằng “{sub}”, bố cục có thể lệch", kind="font",
                         predicted=True, font=f, substitute=sub)
    return missing


def _apply_docx_page(src: Path, opts: dict, ctx: Ctx) -> Path:
    keys = ("paper", "orientation", "margin_mm")
    if not any(opts.get(k) for k in keys):
        return src
    from docx import Document
    from docx.enum.section import WD_ORIENT
    from docx.shared import Mm
    d = Document(str(src))
    for s in d.sections:
        if opts.get("paper") in PAPER_MM:
            w, h = PAPER_MM[opts["paper"]]
            s.page_width, s.page_height = Mm(w), Mm(h)
        if opts.get("orientation") in ("landscape", "portrait"):
            land = opts["orientation"] == "landscape"
            s.orientation = WD_ORIENT.LANDSCAPE if land else WD_ORIENT.PORTRAIT
            w, h = s.page_width, s.page_height
            if (land and w < h) or (not land and w > h):
                s.page_width, s.page_height = h, w
        if opts.get("margin_mm") not in (None, ""):
            m = Mm(float(opts["margin_mm"]))
            s.left_margin = s.right_margin = s.top_margin = s.bottom_margin = m
    tmp = ctx.tmp(".docx").with_name(src.stem + ".docx")
    d.save(str(tmp))
    return tmp


def doc_to_pdf(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    fmt = opts.get("_src_format") or src.suffix.lower().lstrip(".")
    if fmt in ("docx",):
        check_fonts(src, ctx)
        try:
            src = _apply_docx_page(src, opts, ctx)
        except Exception as e:  # noqa: BLE001
            ctx.warn(f"Không áp dụng được tùy chọn trang: {e}", kind="layout")
    ctx.progress(0, 1, "LibreOffice đang chuyển")
    pdf = soffice_convert(src, out_dir, "pdf", timeout=ctx.settings.get("task_timeout_sec", 900))
    pdf = _maybe_subset(pdf, opts.get("pages"), ctx)
    ctx.progress(1, 1)
    return [out(pdf, "pdf")]


def _maybe_subset(pdf: Path, spec: str | None, ctx: Ctx) -> Path:
    if not spec:
        return pdf
    doc = open_pdf(pdf, ctx)
    sel = parse_pages(spec, doc.page_count)
    doc.select(sel)
    tmp = pdf.with_suffix(".sel.pdf")
    doc.save(str(tmp), garbage=3, deflate=True)
    doc.close()
    tmp.replace(pdf)
    return pdf


def doc_to_docx(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    res = soffice_convert(src, out_dir, "docx:MS Word 2007 XML")
    check_fonts(res, ctx)
    return [out(res, "docx")]


def _xlsx_has_drawings(p: Path) -> bool:
    try:
        with zipfile.ZipFile(p) as z:
            return any(n.startswith(("xl/charts/", "xl/drawings/", "xl/media/")) for n in z.namelist())
    except zipfile.BadZipFile:
        return False


def ensure_xlsx(src: Path, ctx: Ctx) -> Path:
    fmt = src.suffix.lower().lstrip(".")
    if fmt in ("xlsx", "xlsm"):
        return src
    d = ctx.tmp()
    return soffice_convert(src, d, "xlsx:Calc MS Excel 2007 XML")


def sheet_to_pdf(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    sheets = list(opts.get("sheets") or [])
    if not opts.get("per_sheet"):
        return [_sheet_pdf(src, src.stem, sheets, out_dir, opts, ctx)]
    # mỗi sheet một PDF (sheet ẩn LibreOffice không in nên bỏ qua khi chọn “Tất cả sheet”)
    import openpyxl
    x = ensure_xlsx(src, ctx)
    wb = openpyxl.load_workbook(x, read_only=True)
    visible = [n for n in wb.sheetnames if wb[n].sheet_state == "visible"]
    wb.close()
    targets = sheets or visible
    res = []
    for i, name in enumerate(targets, 1):
        res.append(_sheet_pdf(x, f"{src.stem}_{safe_stem(name)}", [name], out_dir, opts, ctx))
        ctx.progress(i, len(targets), name)
    return res


def _sheet_pdf(src: Path, stem: str, sheets: list[str], out_dir: Path, opts: dict, ctx: Ctx) -> dict:
    need_prep = bool(sheets or opts.get("print_area") or opts.get("fit_width") or opts.get("repeat_header_rows")
                     or opts.get("orientation") or opts.get("margin_mm") not in (None, ""))
    work = src
    if need_prep:
        import openpyxl
        from openpyxl.worksheet.properties import PageSetupProperties
        x = ensure_xlsx(src, ctx)
        if _xlsx_has_drawings(x):
            ctx.warn("Bảng tính có biểu đồ/ảnh: khi áp dụng tùy chọn in, biểu đồ có thể bị lược bỏ hoặc ảnh hóa",
                     kind="chart", predicted=True)
        wb = openpyxl.load_workbook(x)
        if sheets:
            unknown = [s for s in sheets if s not in wb.sheetnames]
            if unknown:
                raise ConvertError("E_SHEET", f"Không có sheet: {', '.join(unknown)}")
            for name in list(wb.sheetnames):
                if name not in sheets:
                    del wb[name]
        for ws in wb.worksheets:
            if opts.get("print_area"):
                ws.print_area = opts["print_area"]
            if opts.get("fit_width"):
                ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
                ws.page_setup.fitToWidth = 1
                ws.page_setup.fitToHeight = 0
            if opts.get("repeat_header_rows"):
                ws.print_title_rows = str(opts["repeat_header_rows"])  # ví dụ "1:1"
            if opts.get("orientation") in ("landscape", "portrait"):
                ws.page_setup.orientation = opts["orientation"]
            if opts.get("paper") in ("A4", "A3", "Letter"):
                ws.page_setup.paperSize = {"A4": 9, "A3": 8, "Letter": 1}[opts["paper"]]
            if opts.get("margin_mm") not in (None, ""):
                inch = float(opts["margin_mm"]) / 25.4
                ws.page_margins.left = ws.page_margins.right = ws.page_margins.top = ws.page_margins.bottom = inch
        work = ctx.tmp(".xlsx").with_name(stem + ".xlsx")
        wb.save(str(work))
    else:
        check_fonts(src, ctx) if src.suffix.lower() == ".xlsx" else None
    pdf = soffice_convert(work, out_dir, "pdf")
    doc = open_pdf(pdf, ctx)
    n = doc.page_count
    doc.close()
    return out(pdf, "pdf", units=n, **({"sheet": sheets[0]} if len(sheets) == 1 else {}))


def _slides_pdf(src: Path, ctx: Ctx) -> Path:
    if src.suffix.lower() == ".pptx":
        check_fonts(src, ctx)
        try:
            from pptx import Presentation
            prs = Presentation(str(src))
            for i, s in enumerate(prs.slides, 1):
                for shp in s.shapes:
                    if shp.shape_type in (7, 16) or getattr(shp, "has_chart", False) and shp.has_chart:
                        ctx.warn("Slide có biểu đồ/đối tượng nhúng — có thể bị ảnh hóa", kind="embed",
                                 page=i, predicted=True)
                        break
                if s.element.find(".//{http://schemas.openxmlformats.org/presentationml/2006/main}timing") is not None:
                    ctx.warn("Hiệu ứng/chuyển động sẽ không giữ trong PDF/ảnh", kind="animation", page=i,
                             predicted=True)
        except Exception:  # noqa: BLE001
            pass
    d = ctx.tmp()
    return soffice_convert(src, d, "pdf")


def slides_to_pdf(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    pdf = _slides_pdf(src, ctx)
    pdf = _maybe_subset(pdf, opts.get("slides") or opts.get("pages"), ctx)
    final = out_dir / f"{src.stem}.pdf"
    shutil.move(str(pdf), final)
    res = [out(final, "pdf")]
    if opts.get("export_notes"):
        res += export_notes(src, out_dir, ctx)
    return res


def export_notes(src: Path, out_dir: Path, ctx: Ctx):
    """Xuất trang ghi chú diễn giả. Thử bộ lọc LibreOffice; nếu không có, xuất Markdown ghi chú."""
    filt = ('pdf:impress_pdf_Export:{"ExportNotesPages":{"type":"boolean","value":"true"},'
            '"ExportOnlyNotesPages":{"type":"boolean","value":"true"}}')
    d = ctx.tmp()
    try:
        p = soffice_convert(src, d, filt)
        final = out_dir / f"{src.stem}_ghi-chu.pdf"
        shutil.move(str(p), final)
        return [out(final, "pdf", label="Trang ghi chú")]
    except ConvertError:
        pass
    if src.suffix.lower() != ".pptx":
        ctx.warn("Tuyến hiện tại không xuất được ghi chú cho định dạng này", kind="notes")
        return []
    from pptx import Presentation
    prs = Presentation(str(src))
    lines = [f"# Ghi chú diễn giả — {src.name}", ""]
    for i, s in enumerate(prs.slides, 1):
        note = s.notes_slide.notes_text_frame.text if s.has_notes_slide else ""
        lines += [f"## Slide {i}", note or "_(không có ghi chú)_", ""]
    p = out_dir / f"{src.stem}_ghi-chu.md"
    p.write_text("\n".join(lines), "utf-8")
    ctx.warn("Xuất ghi chú dạng Markdown (bộ lọc trang ghi chú không khả dụng)", kind="notes")
    return [out(p, "md", label="Ghi chú")]


def render_pdf_pages(pdf: Path, out_dir: Path, stem: str, fmt: str, opts: dict, ctx: Ctx, sel: list[int] | None = None):
    import pymupdf
    doc = open_pdf(pdf, ctx)
    sel = sel if sel is not None else parse_pages(opts.get("pages") or opts.get("slides"), doc.page_count)
    dpi = int(opts.get("dpi") or 150)
    width_px = int(opts.get("width_px") or 0)
    quality = int(opts.get("quality") or 90)
    pad = int(opts.get("index_pad") or 3)
    tpl = opts.get("image_name") or "{name}_{index}"
    bg = opts.get("background")
    res = []
    for k, pno in enumerate(sel, 1):
        page = doc[pno]
        if width_px:
            zoom = width_px / page.rect.width
            mat = pymupdf.Matrix(zoom, zoom)
        else:
            mat = pymupdf.Matrix(dpi / 72, dpi / 72)
        alpha = fmt == "png" and bg == "transparent"
        pix = page.get_pixmap(matrix=mat, alpha=alpha)
        name = tpl.replace("{name}", stem).replace("{index}", str(pno + 1).zfill(pad)).replace(
            "{n}", str(k).zfill(pad))
        p = out_dir / f"{name}.{fmt}"
        if fmt == "jpg":
            pix.save(str(p), output="jpeg", jpg_quality=quality)
        else:
            pix.save(str(p))
        res.append(out(p, fmt, page=pno + 1))
        ctx.progress(k, len(sel), f"Trang {pno + 1}")
    doc.close()
    return res


def slides_to_images(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    fmt = opts.get("_target", "png")
    pdf = _slides_pdf(src, ctx)
    return render_pdf_pages(pdf, out_dir, src.stem, fmt, opts, ctx)
