"""Sinh bộ dữ liệu MẪU để chạy thử/kiểm thử. Tất cả nội dung là dữ liệu minh họa, không phải dữ liệu thật."""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "samples" / "demo")
NOTE = "DỮ LIỆU MẪU — chỉ dùng để minh họa"


def font():
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from taki_converter.core.engines import find_font
    return find_font()


def docx(p: Path, missing_font=False):
    from docx import Document
    from docx.shared import Pt
    d = Document()
    d.add_heading("Báo cáo tổng kết khóa học AI — " + NOTE, 0)
    d.add_heading("1. Giới thiệu", 1)
    para = d.add_paragraph("Tài liệu tiếng Việt có dấu: Đây là nội dung kiểm thử chuyển đổi hàng loạt. ")
    r = para.add_run("Đoạn chữ dùng font hiếm.")
    if missing_font:
        r.font.name = "Taki Missing Font Pro"
    r.font.size = Pt(13)
    d.add_heading("2. Bảng số liệu", 1)
    t = d.add_table(rows=4, cols=3)
    t.style = "Table Grid"
    for i, row in enumerate([["Mã", "Tên học viên", "Điểm"], ["00123", "Nguyễn Văn A", "8,5"],
                             ["00456", "Trần Thị B", "9,0"], ["00789", "Lê Văn C", "7,25"]]):
        for j, v in enumerate(row):
            t.cell(i, j).text = v
    d.add_heading("3. Liên kết", 1)
    d.add_paragraph("Xem thêm tại https://example.com/tai-lieu (liên kết mẫu).")
    for i in range(3):
        d.add_paragraph(f"Đoạn văn số {i + 1}: Lorem ipsum tiếng Việt — học máy, xử lý ngôn ngữ tự nhiên.")
    d.save(str(p))


def xlsx(p: Path):
    import openpyxl
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Học viên"
    ws.append(["Mã", "Họ tên", "Ngày sinh", "Điểm", "Ghi chú"])
    ws.append(["00123", "Nguyễn Văn Ánh", "01/02/1990", 8.5, "Dòng 1\nDòng 2 nhiều dòng"])
    ws.append(["00456", "Trần Thị Bích", "15/11/1992", 9, "Ghi chú, có dấu phẩy"])
    ws.append(["00789", "Lê Đức Cường", "30/04/1995", 7.25, '"Trích dẫn"'])
    for c in ws["A"]:
        c.number_format = "@"
    ws2 = wb.create_sheet("Doanh thu")
    ws2.append(["Tháng", "Doanh thu (VNĐ)", "Tăng trưởng"])
    for m in range(1, 13):
        ws2.append([f"Tháng {m}", 100_000_000 + m * 5_000_000, f"{m}%"])
    ws2.append(["Tổng", "=SUM(B2:B13)", ""])
    ws3 = wb.create_sheet("Ghi chú")
    ws3.append(["Nội dung"])
    ws3.append([NOTE])
    ws3.append(["=1+1 (chuỗi giống công thức)"])
    wb.save(str(p))


def pptx(p: Path):
    from pptx import Presentation
    from pptx.util import Inches, Pt
    prs = Presentation()
    for i in range(1, 6):
        s = prs.slides.add_slide(prs.slide_layouts[1])
        s.shapes.title.text = f"Slide {i}: Chủ đề Nội dung số {i}"
        s.placeholders[1].text = f"Ý chính tiếng Việt số {i}\n{NOTE}"
        s.notes_slide.notes_text_frame.text = f"Ghi chú diễn giả cho slide {i}"
    prs.save(str(p))


def pdf_text(p: Path, pages=4, bookmarks=True):
    import pymupdf
    f = font()
    doc = pymupdf.open()
    toc = []
    for i in range(pages):
        pg = doc.new_page()
        pg.insert_text((72, 90), f"Chương {i + 1}: Tài liệu PDF có lớp chữ", fontsize=20, fontfile=f, fontname="F0")
        y = 130
        for k in range(12):
            pg.insert_text((72, y), f"Dòng {k + 1} trang {i + 1}: Cộng hòa xã hội chủ nghĩa Việt Nam — mẫu.",
                           fontsize=11, fontfile=f, fontname="F0")
            y += 18
        if i == 1:
            pg.insert_text((72, y + 20), "Số CCCD bí mật: 001099012345 — Nguyễn Văn Mật", fontsize=11, fontfile=f,
                           fontname="F0")
        toc.append([1, f"Chương {i + 1}", i + 1])
    if bookmarks:
        doc.set_toc(toc)
    doc.set_metadata({"title": "Tài liệu mẫu", "author": "TAKI (mẫu)", "subject": NOTE})
    doc.save(str(p))


def scan_image(text_lines: list[str], size=(1654, 2339)):
    from PIL import Image, ImageDraw, ImageFont
    im = Image.new("RGB", size, "white")
    dr = ImageDraw.Draw(im)
    f = ImageFont.truetype(font(), 42)
    y = 160
    for ln in text_lines:
        dr.text((150, y), ln, fill=(20, 20, 20), font=f)
        y += 75
    return im.rotate(1.2, fillcolor="white", expand=False)


SCAN_LINES = ["CÔNG TY TNHH MẪU TAKI", "Biên bản bàn giao tài liệu", "Ngày 15 tháng 3 năm 2026",
              "Bên A: Nguyễn Văn Hùng", "Bên B: Trần Thị Lan", "Nội dung: Bàn giao hồ sơ số hóa",
              "Số lượng: 125 bộ hồ sơ", "Ghi chú: dữ liệu minh họa"]


def pdf_scan(p: Path, mixed=False):
    import io
    import pymupdf
    doc = pymupdf.open()
    if mixed:
        pg = doc.new_page()
        pg.insert_text((72, 90), "Trang có lớp chữ sẵn — không cần OCR.", fontsize=14, fontfile=font(), fontname="F0")
    for k in range(2):
        im = scan_image(SCAN_LINES if k == 0 else [ln.upper() for ln in SCAN_LINES[:4]])
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=85)
        pg = doc.new_page(width=595, height=842)
        pg.insert_image(pg.rect, stream=buf.getvalue())
    doc.save(str(p))


def pdf_table(p: Path):
    import pymupdf
    f = font()
    doc = pymupdf.open()
    pg = doc.new_page()
    pg.insert_text((72, 70), "Bảng điểm (mẫu)", fontsize=16, fontfile=f, fontname="F0")
    rows = [["Mã", "Họ tên", "Ngày", "Điểm"], ["00123", "Nguyễn An", "01/02/2026", "8,5"],
            ["00456", "Trần Bình", "05/03/2026", "9,0"], ["00789", "Lê Chi", "10/04/2026", "7,25"]]
    x0, y0, cw, rh = 72, 90, [80, 160, 100, 70], 26
    for r, row in enumerate(rows):
        x = x0
        for c, v in enumerate(row):
            rect = pymupdf.Rect(x, y0 + r * rh, x + cw[c], y0 + (r + 1) * rh)
            pg.draw_rect(rect, color=(0, 0, 0), width=0.8)
            pg.insert_text((x + 4, y0 + r * rh + 17), v, fontsize=11, fontfile=f, fontname="F0")
            x += cw[c]
    # hàng gộp ô: tổng cộng chiếm 3 cột
    y = y0 + len(rows) * rh
    pg.draw_rect(pymupdf.Rect(x0, y, x0 + sum(cw[:3]), y + rh), color=(0, 0, 0), width=0.8)
    pg.insert_text((x0 + 4, y + 17), "Trung bình", fontsize=11, fontfile=f, fontname="F0")
    pg.draw_rect(pymupdf.Rect(x0 + sum(cw[:3]), y, x0 + sum(cw), y + rh), color=(0, 0, 0), width=0.8)
    pg.insert_text((x0 + sum(cw[:3]) + 4, y + 17), "8,25", fontsize=11, fontfile=f, fontname="F0")
    doc.save(str(p))


def main():
    if ROOT.exists():
        shutil.rmtree(ROOT)
    (ROOT / "Hồ sơ" / "Năm 2026" / "Quý I").mkdir(parents=True)
    (ROOT / "Hồ sơ" / "năm 2026 bản sao").mkdir(parents=True)
    (ROOT / "anh").mkdir()
    (ROOT / "README-MAU.txt").write_text(NOTE + "\nThư mục này do scripts/make_samples.py sinh ra.\n", "utf-8")
    docx(ROOT / "Báo cáo khóa học.docx")
    docx(ROOT / "Hồ sơ" / "Năm 2026" / "Quý I" / "Tài liệu thiếu font.docx", missing_font=True)
    docx(ROOT / "Hồ sơ" / "năm 2026 bản sao" / "Báo Cáo Khóa Học.docx")
    xlsx(ROOT / "Danh sách học viên.xlsx")
    pptx(ROOT / "Bài giảng.pptx")
    pdf_text(ROOT / "Tài liệu có chữ.pdf")
    pdf_scan(ROOT / "Biên bản scan.pdf")
    pdf_scan(ROOT / "Hồ sơ hỗn hợp.pdf", mixed=True)
    pdf_table(ROOT / "Bảng điểm.pdf")
    import pymupdf
    d = pymupdf.open(str(ROOT / "Tài liệu có chữ.pdf"))
    d.save(str(ROOT / "Tài liệu khóa (mk taki123).pdf"), encryption=pymupdf.PDF_ENCRYPT_AES_256,
           user_pw="taki123", owner_pw="taki123")
    (ROOT / "Tệp hỏng.docx").write_bytes(b"PK\x03\x04 day khong phai docx that")
    shutil.copy(ROOT / "Tài liệu có chữ.pdf", ROOT / "Sai đuôi.docx")
    (ROOT / "du-lieu.csv").write_text(
        "Mã;Họ tên;Ngày;Số tiền;Ghi chú\r\n00123;Nguyễn Văn Ánh;01/02/2026;1.234.567,5;\"Dòng 1\nDòng 2\"\r\n"
        "00456;Trần Thị Bích;15/03/2026;2.000.000;\"Có; chấm phẩy\"\r\n00789;Lê Cường;30/04/2026;350.000;=SUM(A1)\r\n",
        "utf-8-sig")
    (ROOT / "du-lieu.json").write_text(json.dumps({"meta": {"nguon": NOTE}, "khach_hang": [
        {"ma": "00123", "ten": "Nguyễn An", "lien_he": {"email": "an@example.com", "sdt": "0900000001"},
         "the": ["vip", "mới"]},
        {"ma": "00456", "ten": "Trần Bình", "lien_he": {"email": "binh@example.com"}, "the": []}]},
        ensure_ascii=False, indent=2), "utf-8")
    (ROOT / "ghi-chu.md").write_text(f"# Ghi chú khóa học\n\n> {NOTE}\n\n## Chương 1\n\nNội dung **tiếng Việt**.\n\n"
                                     "| Cột A | Cột B |\n|---|---|\n| 1 | 2 |\n\n## Chương 2\n\n- Mục một\n- Mục hai\n",
                                     "utf-8")
    (ROOT / "trang.html").write_text("<html><body><h1>Trang HTML mẫu</h1><script>alert(1)</script>"
                                     "<p onclick='x()'>Đoạn văn <b>đậm</b>.</p><img src='https://example.com/a.png'>"
                                     "</body></html>", "utf-8")
    (ROOT / "van-ban-cp1258.txt").write_bytes("Văn bản mã hóa Windows-1258\nDòng hai".encode("cp1258", "replace"))
    from PIL import Image
    for i in range(3):
        im = scan_image([f"Ảnh số {i + 1}", "Hình minh họa mẫu"], size=(1200, 800))
        im.save(ROOT / "anh" / f"anh-{i + 1}.png" if i < 2 else ROOT / "anh" / f"anh-{i + 1}.jpg")
    frames = [scan_image(SCAN_LINES[:3]), scan_image(SCAN_LINES[3:6])]
    frames[0].save(ROOT / "anh" / "scan-nhieu-trang.tiff", save_all=True, append_images=frames[1:])
    if shutil.which("pandoc"):
        subprocess.run(["pandoc", str(ROOT / "ghi-chu.md"), "-o", str(ROOT / "sach-mau.epub"), "--metadata",
                        "title=Sách mẫu", "--toc"], check=False)
    print(f"Đã tạo dữ liệu mẫu tại {ROOT}")


if __name__ == "__main__":
    main()
