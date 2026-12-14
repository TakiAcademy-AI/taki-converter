"""Registry tuyến xử lý và năng lực theo nền tảng (F01, F03)."""
from __future__ import annotations

import importlib
from copy import deepcopy

from .config import platform_key
from .engines import detect_engines

# Nền tảng đã chạy bộ kiểm thử tự động (cập nhật khi CI chạy trên hệ khác).
VERIFIED_PLATFORMS = {"linux"}

PAGES = {"key": "pages", "label": "Trang (vd 1-3,5; trống = tất cả)", "type": "text", "default": ""}
PAPER = {"key": "paper", "label": "Khổ giấy", "type": "select", "choices": ["", "A4", "A3", "A5", "Letter", "Legal"],
         "default": ""}
ORIENT = {"key": "orientation", "label": "Hướng", "type": "select", "choices": ["", "portrait", "landscape"],
          "default": ""}
MARGIN = {"key": "margin_mm", "label": "Lề (mm)", "type": "number", "default": ""}
ENCODING = {"key": "encoding", "label": "Mã hóa đầu vào", "type": "select",
            "choices": ["auto", "utf-8", "utf-16", "cp1258", "windows-1252", "latin-1"], "default": "auto"}
DPI = {"key": "dpi", "label": "DPI", "type": "number", "default": 150}
WIDTH = {"key": "width_px", "label": "Chiều rộng pixel (thay DPI)", "type": "number", "default": ""}
QUALITY = {"key": "quality", "label": "Chất lượng JPG", "type": "number", "default": 90}
PAD = {"key": "index_pad", "label": "Số chữ số đệm", "type": "number", "default": 3}
OCR_FIELDS = [
    {"key": "lang", "label": "Ngôn ngữ OCR", "type": "select", "choices": ["vie+eng", "vie", "eng"], "default": "vie+eng"},
    {"key": "dpi", "label": "DPI OCR", "type": "number", "default": 300},
    {"key": "deskew", "label": "Chỉnh nghiêng", "type": "bool", "default": True},
    {"key": "rotate", "label": "Xoay (độ)", "type": "select", "choices": [0, 90, 180, 270], "default": 0},
    {"key": "crop_border", "label": "Cắt viền", "type": "bool", "default": False},
    {"key": "denoise", "label": "Giảm nhiễu", "type": "bool", "default": True},
    {"key": "contrast", "label": "Tăng tương phản", "type": "bool", "default": True},
    {"key": "skip_text_pages", "label": "Bỏ qua trang đã có chữ", "type": "bool", "default": True},
    PAGES,
]

OPS: list[dict] = [
    # ---------------- Tổng hợp
    {"id": "auto.to_pdf", "label": "Bất kỳ → PDF (tự chọn tuyến)", "group": "auto",
     "sources": ["docx", "doc", "odt", "rtf", "xlsx", "xls", "ods", "pptx", "ppt", "odp", "txt", "md", "html", "png",
                 "jpg", "tiff", "epub", "pdf"],
     "target": "pdf", "fn": "auto:any_to_pdf", "engines": ["pymupdf"], "optional_engines": ["libreoffice", "pandoc"],
     "fidelity": "theo tuyến", "options": []},
    {"id": "auto.to_md", "label": "Bất kỳ → Markdown có nguồn (AI Agent)", "group": "auto",
     "sources": ["docx", "doc", "odt", "rtf", "xlsx", "xls", "ods", "csv", "tsv", "json", "pptx", "ppt", "odp", "pdf",
                 "png", "jpg", "tiff", "html", "md", "txt", "epub"],
     "target": "md", "fn": "auto:any_to_md", "engines": ["pymupdf"],
     "optional_engines": ["pandoc", "libreoffice", "tesseract"], "fidelity": "theo tuyến",
     "options": [{"key": "auto_ocr", "label": "Tự OCR khi PDF là scan", "type": "bool", "default": True},
                 {"key": "lang", "label": "Ngôn ngữ OCR", "type": "select", "choices": ["vie+eng", "vie", "eng"],
                  "default": "vie+eng"}]},
    # ---------------- Văn bản / Word
    {"id": "office.doc_to_pdf", "label": "Tài liệu → PDF", "group": "document", "sources": ["docx", "doc", "odt", "rtf"],
     "target": "pdf", "fn": "office:doc_to_pdf", "engines": ["libreoffice"], "fidelity": "cao",
     "notes": "Giữ trang, bảng, font, ảnh, header/footer, liên kết; báo font thay thế",
     "options": [PAPER, ORIENT, MARGIN, PAGES]},
    {"id": "office.doc_to_docx", "label": "DOC/ODT/RTF → DOCX", "group": "document", "sources": ["doc", "odt", "rtf"],
     "target": "docx", "fn": "office:doc_to_docx", "engines": ["libreoffice"], "fidelity": "cao", "options": []},
    {"id": "text.docx_to_md", "label": "DOCX → Markdown", "group": "document", "sources": ["docx"], "target": "md",
     "fn": "text:docx_to_text", "engines": ["pandoc"], "fidelity": "trung bình",
     "options": [{"key": "assets", "label": "Ảnh", "type": "select", "choices": ["separate", "none"], "default": "separate"},
                 {"key": "source_header", "label": "Ghi nguồn (front matter)", "type": "bool", "default": True}]},
    {"id": "text.docx_to_html", "label": "DOCX → HTML", "group": "document", "sources": ["docx"], "target": "html",
     "fn": "text:docx_to_text", "engines": ["pandoc"], "fidelity": "trung bình",
     "options": [{"key": "assets", "label": "Ảnh", "type": "select", "choices": ["separate", "embed", "none"],
                  "default": "separate"}]},
    {"id": "text.docx_to_txt", "label": "DOCX → TXT", "group": "document", "sources": ["docx"], "target": "txt",
     "fn": "text:docx_to_text", "engines": ["pandoc"], "fidelity": "thấp", "options": []},
    {"id": "text.to_docx", "label": "Văn bản → DOCX", "group": "document", "sources": ["txt", "md", "html"],
     "target": "docx", "fn": "text:text_to_docx", "engines": ["pandoc"], "fidelity": "trung bình",
     "options": [ENCODING, {"key": "template", "label": "Mẫu thiết kế (.docx)", "type": "path", "default": ""},
                 {"key": "toc", "label": "Mục lục", "type": "bool", "default": False},
                 {"key": "heading_shift", "label": "Dịch cấp heading", "type": "number", "default": 0},
                 {"key": "local_images", "label": "Lấy ảnh cục bộ", "type": "bool", "default": True},
                 PAPER, ORIENT, MARGIN]},
    {"id": "text.to_pdf", "label": "Văn bản → PDF", "group": "document", "sources": ["txt", "md", "html"],
     "target": "pdf", "fn": "text:text_to_pdf", "engines": ["pandoc", "libreoffice"], "fidelity": "trung bình",
     "options": [ENCODING, {"key": "template", "label": "Mẫu thiết kế (.docx)", "type": "path", "default": ""},
                 {"key": "toc", "label": "Mục lục", "type": "bool", "default": False},
                 {"key": "local_images", "label": "Lấy ảnh cục bộ", "type": "bool", "default": True},
                 PAPER, ORIENT, MARGIN]},
    # ---------------- Bảng tính & dữ liệu
    {"id": "sheet.to_pdf", "label": "Bảng tính → PDF", "group": "sheet", "sources": ["xlsx", "xls", "ods"],
     "target": "pdf", "fn": "office:sheet_to_pdf", "engines": ["libreoffice"], "fidelity": "cao",
     "options": [{"key": "sheets", "label": "Sheet (để trống = tất cả)", "type": "list", "default": []},
                 {"key": "per_sheet", "label": "Mỗi sheet một tệp PDF", "type": "bool", "default": False},
                 {"key": "print_area", "label": "Vùng in (vd A1:F40)", "type": "text", "default": ""},
                 {"key": "fit_width", "label": "Vừa 1 trang ngang", "type": "bool", "default": False},
                 {"key": "repeat_header_rows", "label": "Lặp dòng tiêu đề (vd 1:1)", "type": "text", "default": ""},
                 ORIENT, {**PAPER, "choices": ["", "A4", "A3", "Letter"]}, MARGIN]},
    {"id": "sheet.to_csv", "label": "Bảng tính → CSV", "group": "sheet", "sources": ["xlsx", "xls", "ods", "json", "tsv"],
     "target": "csv", "fn": "sheets:table_convert", "engines": ["openpyxl"], "fidelity": "cao",
     "options": [{"key": "sheets", "label": "Sheet (mỗi sheet một CSV)", "type": "list", "default": []},
                 {"key": "values", "label": "Giá trị", "type": "select", "choices": ["computed", "formulas"],
                  "default": "computed"},
                 {"key": "out_delimiter", "label": "Dấu phân cách", "type": "select", "choices": [",", ";", "|"],
                  "default": ","},
                 {"key": "bom", "label": "Ghi BOM UTF-8 (Excel đọc đúng tiếng Việt)", "type": "bool", "default": True},
                 {"key": "array_path", "label": "Đường dẫn mảng JSON", "type": "text", "default": None},
                 {"key": "array_mode", "label": "Trải phẳng mảng lồng", "type": "select",
                  "choices": ["index", "join", "json"], "default": "index"}]},
    {"id": "sheet.to_tsv", "label": "Bảng tính → TSV", "group": "sheet", "sources": ["xlsx", "xls", "ods", "csv"],
     "target": "tsv", "fn": "sheets:table_convert", "engines": ["openpyxl"], "fidelity": "cao",
     "options": [{"key": "sheets", "label": "Sheet", "type": "list", "default": []},
                 {"key": "values", "label": "Giá trị", "type": "select", "choices": ["computed", "formulas"],
                  "default": "computed"}]},
    {"id": "data.to_xlsx", "label": "Dữ liệu → XLSX", "group": "sheet", "sources": ["csv", "tsv", "json"],
     "target": "xlsx", "fn": "sheets:table_convert", "engines": ["openpyxl"], "fidelity": "cao",
     "options": [ENCODING,
                 {"key": "delimiter", "label": "Dấu phân cách", "type": "select", "choices": ["", ",", ";", "\\t", "|"],
                  "default": ""},
                 {"key": "quotechar", "label": "Ký tự quote", "type": "text", "default": '"'},
                 {"key": "locale", "label": "Vùng số/ngày", "type": "select", "choices": ["vi", "en"], "default": "vi"},
                 {"key": "has_header", "label": "Dòng đầu là tiêu đề", "type": "bool", "default": True},
                 {"key": "column_types", "label": "Kiểu cột (JSON {cột: text|code|number|date})", "type": "json",
                  "default": {}},
                 {"key": "formula_like", "label": "Ô giống công thức", "type": "select", "choices": ["escape", "raw"],
                  "default": "escape"},
                 {"key": "array_path", "label": "Đường dẫn mảng JSON", "type": "text", "default": None},
                 {"key": "array_mode", "label": "Trải phẳng mảng lồng", "type": "select",
                  "choices": ["index", "join", "json"], "default": "index"}]},
    {"id": "data.to_json", "label": "Bảng → JSON", "group": "sheet", "sources": ["csv", "tsv", "xlsx"], "target": "json",
     "fn": "sheets:table_convert", "engines": ["openpyxl"], "fidelity": "cao",
     "options": [ENCODING, {"key": "has_header", "label": "Dòng đầu là tiêu đề", "type": "bool", "default": True},
                 {"key": "sheets", "label": "Sheet", "type": "list", "default": []}]},
    {"id": "data.to_md", "label": "Bảng → Markdown table", "group": "sheet", "sources": ["csv", "tsv", "xlsx"],
     "target": "md", "fn": "sheets:table_convert", "engines": ["openpyxl"], "fidelity": "cao",
     "options": [ENCODING, {"key": "sheets", "label": "Sheet", "type": "list", "default": []}]},
    # ---------------- Slide
    {"id": "slides.to_pdf", "label": "Slide → PDF", "group": "slide", "sources": ["pptx", "ppt", "odp"], "target": "pdf",
     "fn": "office:slides_to_pdf", "engines": ["libreoffice"], "fidelity": "cao",
     "options": [{"key": "slides", "label": "Slide (vd 2-4)", "type": "text", "default": ""},
                 {"key": "export_notes", "label": "Xuất trang ghi chú diễn giả", "type": "bool", "default": False}]},
    {"id": "slides.to_png", "label": "Slide → PNG", "group": "slide", "sources": ["pptx", "ppt", "odp"], "target": "png",
     "fn": "office:slides_to_images", "engines": ["libreoffice", "pymupdf"], "fidelity": "cao",
     "options": [{"key": "slides", "label": "Slide (vd 2-4)", "type": "text", "default": ""}, DPI, WIDTH, PAD,
                 {"key": "background", "label": "Nền", "type": "select", "choices": ["", "transparent"], "default": ""}]},
    {"id": "slides.to_jpg", "label": "Slide → JPG", "group": "slide", "sources": ["pptx", "ppt", "odp"], "target": "jpg",
     "fn": "office:slides_to_images", "engines": ["libreoffice", "pymupdf"], "fidelity": "cao",
     "options": [{"key": "slides", "label": "Slide (vd 2-4)", "type": "text", "default": ""}, DPI, WIDTH, QUALITY, PAD]},
    # ---------------- Ảnh
    {"id": "images.to_pdf", "label": "Ảnh → PDF", "group": "image", "sources": ["png", "jpg", "tiff"], "target": "pdf",
     "fn": "images:images_to_pdf", "engines": ["pillow", "pymupdf"], "fidelity": "cao", "multi_input": "optional",
     "options": [{"key": "page_mode", "label": "Kích thước trang", "type": "select", "choices": ["image", "paper"],
                  "default": "image"},
                 {**PAPER, "choices": ["A4", "A3", "A5", "Letter"], "default": "A4"},
                 {"key": "orientation", "label": "Hướng", "type": "select", "choices": ["auto", "portrait", "landscape"],
                  "default": "auto"},
                 {"key": "fit", "label": "Vừa trang / cắt lấp đầy", "type": "select", "choices": ["fit", "fill"],
                  "default": "fit"}, MARGIN,
                 {"key": "dpi", "label": "DPI ảnh (chế độ theo ảnh)", "type": "number", "default": 150}]},
    {"id": "images.to_pptx", "label": "Ảnh → PPTX", "group": "image", "sources": ["png", "jpg", "tiff"],
     "target": "pptx", "fn": "images:images_to_pptx", "engines": ["python-pptx", "pillow"], "fidelity": "cao",
     "multi_input": "optional",
     "options": [{"key": "slide_ratio", "label": "Tỷ lệ slide", "type": "select", "choices": ["16:9", "4:3"],
                  "default": "16:9"},
                 {"key": "fit", "label": "Vừa / lấp đầy", "type": "select", "choices": ["fit", "fill"], "default": "fit"}]},
    # ---------------- PDF → khác
    {"id": "pdf.to_docx", "label": "PDF → DOCX", "group": "pdf", "sources": ["pdf"], "target": "docx",
     "fn": "pdf_convert:pdf_to_docx", "engines": ["pymupdf"], "optional_engines": ["pdf2docx"], "fidelity": "trung bình",
     "options": [{"key": "mode", "label": "Chế độ", "type": "select", "choices": ["layout", "edit"], "default": "layout",
                  "help": "layout = Giữ bố cục; edit = Ưu tiên chỉnh sửa"}, PAGES]},
    {"id": "pdf.to_txt", "label": "PDF → TXT", "group": "pdf", "sources": ["pdf"], "target": "txt",
     "fn": "pdf_convert:pdf_to_text", "engines": ["pymupdf"], "fidelity": "cao",
     "options": [PAGES, {"key": "page_breaks", "label": "Giữ ngắt trang", "type": "bool", "default": True}]},
    {"id": "pdf.to_html", "label": "PDF → HTML", "group": "pdf", "sources": ["pdf"], "target": "html",
     "fn": "pdf_convert:pdf_to_text", "engines": ["pymupdf"], "fidelity": "trung bình",
     "options": [PAGES, {"key": "extract_images", "label": "Trích ảnh", "type": "bool", "default": True}]},
    {"id": "pdf.to_md", "label": "PDF → Markdown (có nguồn)", "group": "pdf", "sources": ["pdf"], "target": "md",
     "fn": "pdf_convert:pdf_to_text", "engines": ["pymupdf"], "fidelity": "trung bình",
     "options": [PAGES, {"key": "page_breaks", "label": "Đánh dấu trang", "type": "bool", "default": True},
                 {"key": "extract_images", "label": "Trích ảnh", "type": "bool", "default": True},
                 {"key": "source_header", "label": "Ghi nguồn", "type": "bool", "default": True}]},
    {"id": "pdf.to_png", "label": "PDF → PNG", "group": "pdf", "sources": ["pdf"], "target": "png",
     "fn": "pdf_convert:pdf_to_images", "engines": ["pymupdf"], "fidelity": "cao", "options": [PAGES, DPI, WIDTH, PAD]},
    {"id": "pdf.to_jpg", "label": "PDF → JPG", "group": "pdf", "sources": ["pdf"], "target": "jpg",
     "fn": "pdf_convert:pdf_to_images", "engines": ["pymupdf"], "fidelity": "cao",
     "options": [PAGES, DPI, WIDTH, QUALITY, PAD]},
    # ---------------- OCR
    {"id": "ocr.to_pdf", "label": "OCR → PDF tìm kiếm được", "group": "ocr", "sources": ["pdf", "png", "jpg", "tiff"],
     "target": "pdf", "fn": "ocr:ocr_pdf", "engines": ["tesseract", "pymupdf"], "fidelity": "cao", "options": OCR_FIELDS},
    {"id": "ocr.to_txt", "label": "OCR → TXT", "group": "ocr", "sources": ["pdf", "png", "jpg", "tiff"],
     "target": "txt", "fn": "ocr:ocr_pdf", "engines": ["tesseract"], "fidelity": "trung bình", "options": OCR_FIELDS},
    {"id": "ocr.to_docx", "label": "OCR → DOCX", "group": "ocr", "sources": ["pdf", "png", "jpg", "tiff"],
     "target": "docx", "fn": "ocr:ocr_pdf", "engines": ["tesseract", "python-docx"], "fidelity": "thấp",
     "options": OCR_FIELDS},
    {"id": "ocr.to_md", "label": "OCR → Markdown có nguồn", "group": "ocr", "sources": ["pdf", "png", "jpg", "tiff"],
     "target": "md", "fn": "ocr:ocr_pdf", "engines": ["tesseract"], "fidelity": "trung bình", "options": OCR_FIELDS},
    # ---------------- Bảng
    {"id": "tables.to_xlsx", "label": "Trích bảng → XLSX", "group": "table", "sources": ["pdf"], "target": "xlsx",
     "fn": "tables:extract_tables", "engines": ["pymupdf", "openpyxl"], "optional_engines": ["tesseract"],
     "fidelity": "trung bình",
     "options": [PAGES, {"key": "force_ocr", "label": "Bắt buộc OCR", "type": "bool", "default": False},
                 {"key": "lang", "label": "Ngôn ngữ OCR", "type": "select", "choices": ["vie+eng", "vie", "eng"],
                  "default": "vie+eng"}]},
    {"id": "tables.to_csv", "label": "Trích bảng → CSV", "group": "table", "sources": ["pdf"], "target": "csv",
     "fn": "tables:extract_tables", "engines": ["pymupdf"], "optional_engines": ["tesseract"],
     "fidelity": "trung bình", "options": [PAGES, {"key": "force_ocr", "label": "Bắt buộc OCR", "type": "bool",
                                                  "default": False}]},
    # ---------------- Công cụ PDF
    {"id": "pdf.merge", "label": "Gộp PDF / tài liệu / ảnh", "group": "pdftool",
     "sources": ["pdf", "docx", "doc", "odt", "rtf", "xlsx", "pptx", "png", "jpg", "tiff", "md", "txt", "html"],
     "target": "pdf", "fn": "pdf_ops:merge", "engines": ["pymupdf"], "optional_engines": ["libreoffice"],
     "fidelity": "cao", "multi_input": "required",
     "options": [{"key": "output_name", "label": "Tên tệp gộp", "type": "text", "default": ""},
                 {"key": "bookmarks", "label": "Tạo bookmark theo tên nguồn", "type": "bool", "default": True},
                 {"key": "keep_bookmarks", "label": "Giữ bookmark cũ", "type": "bool", "default": True},
                 {"key": "groups", "label": "Gom chương (JSON)", "type": "json", "default": []}]},
    {"id": "pdf.split", "label": "Tách PDF", "group": "pdftool", "sources": ["pdf"], "target": "pdf",
     "fn": "pdf_ops:split", "engines": ["pymupdf"], "fidelity": "cao", "multi_output": True,
     "options": [{"key": "mode", "label": "Cách tách", "type": "select",
                  "choices": ["ranges", "every", "bookmarks", "odd_even"], "default": "ranges"},
                 {"key": "ranges", "label": "Khoảng (vd 1-3;4-6)", "type": "text", "default": ""},
                 {"key": "every", "label": "Số trang mỗi tệp", "type": "number", "default": 1},
                 {"key": "level", "label": "Cấp bookmark", "type": "number", "default": 1},
                 {"key": "name_template", "label": "Mẫu tên ({index:02}, {name}, {title})", "type": "text", "default": ""}]},
    {"id": "pdf.organize", "label": "Tổ chức trang", "group": "pdftool", "sources": ["pdf"], "target": "pdf",
     "fn": "pdf_ops:organize", "engines": ["pymupdf"], "fidelity": "cao",
     "options": [{"key": "operations", "label": "Thao tác (JSON)", "type": "json", "default": []}]},
    {"id": "pdf.rotate", "label": "Xoay trang", "group": "pdftool", "sources": ["pdf"], "target": "pdf",
     "fn": "pdf_ops:rotate", "engines": ["pymupdf"], "fidelity": "cao",
     "options": [PAGES, {"key": "angle", "label": "Góc", "type": "select", "choices": [90, 180, 270], "default": 90}]},
    {"id": "pdf.compress", "label": "Nén PDF", "group": "pdftool", "sources": ["pdf"], "target": "pdf",
     "fn": "pdf_ops:compress", "engines": ["pymupdf"], "optional_engines": ["ghostscript"], "fidelity": "cao",
     "options": [{"key": "preset", "label": "Mức", "type": "select", "choices": ["email", "screen", "print"],
                  "default": "email"},
                 {"key": "target_kb", "label": "Kích thước mục tiêu (KB)", "type": "number", "default": ""}]},
    {"id": "pdf.watermark", "label": "Đóng dấu (watermark)", "group": "pdftool", "sources": ["pdf"], "target": "pdf",
     "fn": "pdf_ops:watermark", "engines": ["pymupdf"], "fidelity": "cao",
     "options": [{"key": "text", "label": "Chữ", "type": "text", "default": "BẢN NỘI BỘ"},
                 {"key": "image", "label": "Logo (đường dẫn ảnh)", "type": "path", "default": ""},
                 {"key": "opacity", "label": "Độ mờ (0-1)", "type": "number", "default": 0.25},
                 {"key": "color", "label": "Màu", "type": "color", "default": "#c0392b"},
                 {"key": "angle", "label": "Góc", "type": "number", "default": 45},
                 {"key": "font_size", "label": "Cỡ chữ", "type": "number", "default": 48},
                 {"key": "position", "label": "Vị trí", "type": "select",
                  "choices": ["center", "top-left", "top-center", "top-right", "bottom-left", "bottom-center",
                              "bottom-right"], "default": "center"}, PAGES]},
    {"id": "pdf.page_numbers", "label": "Đánh số trang / header-footer", "group": "pdftool", "sources": ["pdf"],
     "target": "pdf", "fn": "pdf_ops:page_numbers", "engines": ["pymupdf"], "fidelity": "cao",
     "options": [{"key": "format", "label": "Mẫu số", "type": "text", "default": "Trang {n}/{total}"},
                 {"key": "start", "label": "Số bắt đầu", "type": "number", "default": 1},
                 {"key": "skip_first", "label": "Bỏ qua N trang đầu (bìa)", "type": "number", "default": 0},
                 {"key": "position", "label": "Vị trí", "type": "select",
                  "choices": ["bottom-center", "bottom-right", "bottom-left", "top-right", "top-center"],
                  "default": "bottom-center"},
                 {"key": "header_text", "label": "Header", "type": "text", "default": ""},
                 {"key": "footer_text", "label": "Footer", "type": "text", "default": ""},
                 {"key": "font_size", "label": "Cỡ chữ", "type": "number", "default": 10}]},
    {"id": "pdf.protect", "label": "Đặt mật khẩu", "group": "pdftool", "sources": ["pdf"], "target": "pdf",
     "fn": "pdf_ops:protect", "engines": ["pymupdf"], "fidelity": "cao", "secret_options": ["user_password", "owner_password"],
     "options": [{"key": "user_password", "label": "Mật khẩu mở", "type": "password", "default": ""},
                 {"key": "owner_password", "label": "Mật khẩu quyền", "type": "password", "default": ""},
                 {"key": "allow_print", "label": "Cho in", "type": "bool", "default": True},
                 {"key": "allow_copy", "label": "Cho sao chép", "type": "bool", "default": False}]},
    {"id": "pdf.unlock", "label": "Gỡ mật khẩu (cần mật khẩu đúng)", "group": "pdftool", "sources": ["pdf"],
     "target": "pdf", "fn": "pdf_ops:unlock", "engines": ["pymupdf"], "fidelity": "cao", "options": []},
    {"id": "pdf.redact", "label": "Che thông tin (redaction)", "group": "pdftool", "sources": ["pdf"], "target": "pdf",
     "fn": "pdf_ops:redact", "engines": ["pymupdf"], "fidelity": "cao",
     "options": [{"key": "terms", "label": "Chuỗi cần che (mỗi dòng một chuỗi)", "type": "textarea", "default": ""},
                 {"key": "regex", "label": "Mẫu regex", "type": "list", "default": []},
                 {"key": "areas", "label": "Vùng che (JSON)", "type": "json", "default": []},
                 {"key": "rasterize", "label": "Raster hóa trang sau khi che", "type": "bool", "default": False},
                 {"key": "rebuild_ocr", "label": "Dựng lại lớp chữ an toàn bằng OCR", "type": "bool", "default": False}]},
    {"id": "pdf.metadata", "label": "Metadata", "group": "pdftool", "sources": ["pdf"], "target": "pdf",
     "fn": "pdf_ops:metadata", "engines": ["pymupdf"], "fidelity": "cao",
     "options": [{"key": "strip", "label": "Xóa metadata", "type": "bool", "default": False},
                 {"key": "fields", "label": "Trường (JSON: title, author, subject, keywords)", "type": "json",
                  "default": {}}]},
    {"id": "pdf.bookmarks", "label": "Mục lục và bookmark", "group": "pdftool", "sources": ["pdf"], "target": "pdf",
     "fn": "pdf_ops:bookmarks", "engines": ["pymupdf"], "fidelity": "cao",
     "options": [{"key": "toc", "label": "Mục lục (JSON [{level,title,page}])", "type": "json", "default": []},
                 {"key": "auto", "label": "Tự tạo từ tiêu đề trang khi trống", "type": "bool", "default": True}]},
    {"id": "pdf.extract", "label": "Trích ảnh / tệp đính kèm / bookmark", "group": "pdftool", "sources": ["pdf"],
     "target": "dir", "fn": "pdf_ops:extract", "engines": ["pymupdf"], "fidelity": "cao", "multi_output": True,
     "options": [{"key": "what", "label": "Nội dung", "type": "list", "default": ["images", "attachments", "bookmarks"]},
                 PAGES]},
    # ---------------- PDF/A & EPUB
    {"id": "pdfa.create", "label": "PDF → PDF/A", "group": "archive", "sources": ["pdf"], "target": "pdf",
     "fn": "pdfa:to_pdfa", "engines": ["ghostscript", "pymupdf"], "validation_engine": "verapdf", "fidelity": "cao",
     "options": [{"key": "profile", "label": "Profile", "type": "select",
                  "choices": ["PDF/A-2b", "PDF/A-1b", "PDF/A-3b", "PDF/A-2u"], "default": "PDF/A-2b"}]},
    {"id": "pdfa.validate", "label": "Kiểm định PDF/A", "group": "archive", "sources": ["pdf"], "target": "json",
     "fn": "pdfa:validate_op", "engines": ["pymupdf"], "validation_engine": "verapdf", "fidelity": "cao",
     "options": [{"key": "profile", "label": "Profile", "type": "select",
                  "choices": ["PDF/A-2b", "PDF/A-1b", "PDF/A-3b", "PDF/A-2u"], "default": "PDF/A-2b"}]},
    {"id": "epub.to_pdf", "label": "EPUB → PDF", "group": "ebook", "sources": ["epub"], "target": "pdf",
     "fn": "epub:epub_to_pdf", "engines": ["pymupdf"], "fidelity": "trung bình",
     "options": [{"key": "chapters", "label": "Chương (vd 1-3)", "type": "text", "default": ""},
                 {"key": "paper", "label": "Khổ", "type": "select", "choices": ["A5", "A4", "Letter"], "default": "A5"},
                 {"key": "font_size", "label": "Cỡ chữ", "type": "number", "default": 11}]},
    {"id": "epub.to_html", "label": "EPUB → HTML", "group": "ebook", "sources": ["epub"], "target": "html",
     "fn": "epub:epub_to_text", "engines": ["pandoc"], "fidelity": "cao",
     "options": [{"key": "chapters", "label": "Chương", "type": "text", "default": ""}]},
    {"id": "epub.to_txt", "label": "EPUB → TXT", "group": "ebook", "sources": ["epub"], "target": "txt",
     "fn": "epub:epub_to_text", "engines": ["pymupdf"], "fidelity": "trung bình",
     "options": [{"key": "chapters", "label": "Chương", "type": "text", "default": ""}]},
    {"id": "epub.create", "label": "Markdown/HTML → EPUB", "group": "ebook", "sources": ["md", "html"],
     "target": "epub", "fn": "epub:to_epub", "engines": ["pandoc"], "fidelity": "cao", "multi_input": "optional",
     "options": [{"key": "title", "label": "Tiêu đề", "type": "text", "default": ""},
                 {"key": "author", "label": "Tác giả", "type": "text", "default": ""},
                 {"key": "cover", "label": "Ảnh bìa", "type": "path", "default": ""},
                 {"key": "chapter_level", "label": "Cấp heading tách chương", "type": "number", "default": 1}]},
]

OP_INDEX = {o["id"]: o for o in OPS}


def resolve_fn(op_id: str):
    op = OP_INDEX[op_id]
    mod, fn = op["fn"].split(":")
    return getattr(importlib.import_module(f"taki_converter.converters.{mod}"), fn)


def op_status(op: dict) -> dict:
    eng = detect_engines()
    missing = [e for e in op.get("engines", []) if not eng.get(e, {}).get("available")]
    optional_missing = [e for e in op.get("optional_engines", []) if not eng.get(e, {}).get("available")]
    pk = platform_key()
    if missing:
        status, hint = "needs_component", "Cần cài: " + ", ".join(eng.get(m, {}).get("label", m) for m in missing)
    elif pk not in VERIFIED_PLATFORMS:
        status, hint = "unverified", f"Chưa chạy bộ kiểm thử trên {pk}"
    else:
        status, hint = "ready", ""
    notes = []
    if optional_missing:
        notes.append("Tính năng bổ sung chưa có: " + ", ".join(eng.get(m, {}).get("label", m) for m in optional_missing))
    ve = op.get("validation_engine")
    validation = None
    if ve:
        validation = "independent" if eng.get(ve, {}).get("available") else "internal"
        if validation == "internal":
            notes.append("Xác thực PDF/A độc lập cần veraPDF — hiện dùng bộ kiểm nội bộ (chưa xác minh độc lập)")
    return {"status": status, "missing": missing, "optional_missing": optional_missing, "hint": hint, "notes": notes,
            "validation": validation,
            "engine_versions": {e: eng.get(e, {}).get("version") for e in op.get("engines", []) +
                                op.get("optional_engines", [])}}


def capabilities() -> list[dict]:
    pk = platform_key()
    res = []
    for op in OPS:
        o = {k: v for k, v in op.items() if k != "fn"}
        o.update(op_status(op))
        o["platform"] = pk
        res.append(deepcopy(o))
    return res


def routes_for(fmt: str) -> list[dict]:
    return [c for c in capabilities() if fmt in c["sources"]]


def default_options(op_id: str) -> dict:
    return {f["key"]: deepcopy(f.get("default")) for f in OP_INDEX[op_id].get("options", [])}


def validate_pipeline(steps: list[dict], src_fmt: str | None = None) -> list[dict]:
    """Kiểm tương thích giữa các bước: đầu ra bước trước phải là đầu vào hợp lệ của bước sau."""
    problems = []
    cur = src_fmt
    for i, st in enumerate(steps, 1):
        op = OP_INDEX.get(st.get("op", ""))
        if not op:
            problems.append({"step": i, "message": f"Bước {i}: không có tuyến {st.get('op')}"})
            cur = None
            continue
        if cur and cur not in op["sources"]:
            problems.append({"step": i, "message": f"Bước {i} ({op['label']}) không nhận đầu vào {cur.upper()}"})
        stt = op_status(op)
        if stt["status"] == "needs_component":
            problems.append({"step": i, "message": f"Bước {i} ({op['label']}) thiếu thành phần: {stt['hint']}",
                             "missing": stt["missing"], "kind": "missing_engine"})
        if op.get("multi_output") and i < len(steps):
            problems.append({"step": i, "message": f"Bước {i} tạo nhiều tệp — chỉ được đặt ở cuối chuỗi"})
        cur = op["target"]
    return problems
