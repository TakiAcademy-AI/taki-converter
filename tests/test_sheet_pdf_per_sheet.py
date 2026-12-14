"""BUG-1446: Excel → PDF không xuất mỗi sheet một tệp, biến {sheet} trong mẫu tên luôn trống."""
import os
import shutil
from pathlib import Path

import pymupdf
import pytest

needs_lo = pytest.mark.skipif(not shutil.which("soffice") and not os.environ.get("TAKI_SOFFICE"), reason="cần LibreOffice")

SHEETS = ("Tháng 10", "Tháng 11", "Tháng 12")
TPL = "{name}_{sheet}.{format}"


@pytest.fixture
def workbook(tmp_path):
    import openpyxl
    src = tmp_path / "src" / "Báo cáo doanh số Quý IV.xlsx"
    src.parent.mkdir()
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for s in SHEETS:
        ws = wb.create_sheet(s)
        ws.append(["Mã KH", "Ghi chú"])
        ws.append(["00123", "DULIEU-" + s.replace(" ", "")])
    wb.save(src)
    return src


def _cfg(op, out, **opts):
    return {"op": op, "options": opts, "output": {"mode": "folder", "dir": str(out), "template": TPL}}


def _pdf_text(p: Path) -> str:
    with pymupdf.open(p) as d:
        return "".join(pg.get_text() for pg in d)


@pytest.mark.parametrize("op,fmt", [("sheet.to_pdf", "pdf"), ("sheet.to_csv", "csv")])
def test_one_sheet_fills_sheet_token_in_planned_name(workbook, tmp_path, op, fmt):
    from taki_converter.core.jobs import plan
    p = plan([{"path": str(workbook)}], _cfg(op, tmp_path / "o", sheets=["Tháng 11"]))
    assert Path(p["tasks"][0]["planned"]["path"]).name == f"Báo cáo doanh số Quý IV_Tháng 11.{fmt}"


@needs_lo
def test_one_sheet_pdf_named_by_sheet(workbook, manager, tmp_path):
    out = tmp_path / "one"
    j = manager.wait(manager.submit([{"path": str(workbook)}], _cfg("sheet.to_pdf", out, sheets=["Tháng 11"])), 300)
    assert j["status"] in ("done", "warning")
    pdfs = [p.name for p in out.rglob("*.pdf")]
    assert pdfs == ["Báo cáo doanh số Quý IV_Tháng 11.pdf"]
    assert "DULIEU-Tháng11" in _pdf_text(out / pdfs[0])


@needs_lo
def test_all_sheets_with_sheet_token_one_pdf_per_sheet(workbook, manager, tmp_path):
    out = tmp_path / "all"
    j = manager.wait(manager.submit([{"path": str(workbook)}], _cfg("sheet.to_pdf", out)), 300)
    assert j["status"] in ("done", "warning")
    got = sorted(str(p.relative_to(out)) for p in out.rglob("*.pdf"))
    assert got == [f"Báo cáo doanh số Quý IV_{s}.pdf" for s in SHEETS]
    for s in SHEETS:
        text = _pdf_text(out / f"Báo cáo doanh số Quý IV_{s}.pdf")
        assert "DULIEU-" + s.replace(" ", "") in text
        assert all("DULIEU-" + o.replace(" ", "") not in text for o in SHEETS if o != s)


@needs_lo
def test_per_sheet_option_without_sheet_token(workbook, tmp_path):
    from conftest import run_op
    r = run_op("sheet.to_pdf", [workbook], tmp_path / "w", {"per_sheet": True})
    assert sorted(o["sheet"] for o in r["outputs"]) == sorted(SHEETS)
    assert all(o["units"] == 1 for o in r["outputs"])


@needs_lo
def test_preview_thumb_shows_chosen_sheet(workbook):
    from taki_converter.converters.previews import _office_pdf, thumb
    text = _pdf_text(_office_pdf(workbook, sheet="Tháng 11"))
    assert "DULIEU-Tháng11" in text and "DULIEU-Tháng10" not in text
    assert thumb(workbook, 1, 300, sheet="Tháng 11") != thumb(workbook, 1, 300)   # trang 1 bản gộp là Tháng 10
