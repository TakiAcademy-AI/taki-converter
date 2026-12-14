"""BUG-1478: bảng có tiêu đề nhiều dòng (ô gộp "Quý III" phía trên "Số đơn / Doanh thu") — cột số phải được nhận là số."""
from pathlib import Path

import pymupdf


def _two_row_header_pdf(dst: Path) -> Path:
    """Bảng kẻ ô: Khu vực | Mã CH | Quý III (gộp 2 cột: Số đơn, Doanh thu); hai dòng tiêu đề, ba dòng số liệu."""
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    xs = [50, 150, 250, 350, 470]
    ys = [100, 125, 150, 175, 200, 225]
    font = pymupdf.Font("helv")
    draw = page.new_shape()
    # đường ngang: dòng giữa hai hàng tiêu đề chỉ kẻ ở vùng Quý III; các cột Khu vực/Mã CH gộp dọc
    for i, y in enumerate(ys):
        x0 = xs[2] if i == 1 else xs[0]
        draw.draw_line((x0, y), (xs[-1], y))
    # đường dọc: giữa Số đơn / Doanh thu không kẻ ở hàng tiêu đề đầu (ô gộp ngang)
    for j, x in enumerate(xs):
        y0 = ys[1] if j == 3 else ys[0]
        draw.draw_line((x, y0), (x, ys[-1]))
    draw.finish(color=(0, 0, 0), width=0.8)
    draw.commit()
    cells = [
        (0, 0, "Khu vuc"), (0, 1, "Ma CH"), (0, 2, "Quy III"),
        (1, 2, "So don"), (1, 3, "Doanh thu"),
        (2, 0, "Mien Bac"), (2, 1, "00123"), (2, 2, "120"), (2, 3, "45.600.000"),
        (3, 0, "Mien Nam"), (3, 1, "00201"), (3, 2, "210"), (3, 3, "79.800.000"),
        (4, 0, "Tong cong"), (4, 2, "330"), (4, 3, "125.400.000"),
    ]
    for r, c, text in cells:
        tw = pymupdf.TextWriter(page.rect)
        tw.append((xs[c] + 6, ys[r] + 17), text, font=font, fontsize=10)
        tw.write_text(page)
    doc.save(dst)
    doc.close()
    return dst


def test_multi_row_header_numeric_columns_exported_as_numbers(tmp_path):
    import openpyxl
    from taki_converter.converters.base import Ctx
    from taki_converter.converters.tables import detect, export

    g = detect(_two_row_header_pdf(tmp_path / "bang.pdf"), 1, None, Ctx())
    assert g["cells"][1][2:4] == ["So don", "Doanh thu"]
    assert g["header_rows"] == 2
    assert g["types"][1] == "code"                       # Mã CH: giữ số 0 đầu
    assert g["types"][2] == "number" and g["types"][3] == "number"
    out = export([g], tmp_path, "xlsx", Ctx(), "bang")
    ws = openpyxl.load_workbook(out[0]["path"]).worksheets[0]
    assert ws["C2"].value == "So don" and ws["D2"].value == "Doanh thu"   # tiêu đề vẫn là chữ
    assert ws["C3"].value == 120 and ws["D3"].value == 45600000
    assert ws["D5"].value == 125400000
    assert ws["B3"].value == "00123" and ws["B3"].data_type == "s"


def test_header_row_count_single_header():
    from taki_converter.converters.sheets import header_row_count, infer_column_types
    rows = [["Mã", "Điểm"], ["00123", "8,5"], ["00124", "7"]]
    assert header_row_count(rows, []) == 1
    assert infer_column_types(rows, "vi", True) == ["code", "number"]
