# Ma trận năng lực

Sinh tự động bởi `scripts/gen_capability_matrix.py` trên **linux** (Linux-6.18.44-fc-v1098-x86_64-with-glibc2.39).

Cột Linux phản ánh lần chạy thực tế; cột Windows/macOS ghi **Chưa xác minh** cho đến khi bộ test chạy trên hệ đó (CI `.github/workflows/ci.yml`).

## Engine phát hiện được

| Engine | Có | Phiên bản |
|---|---|---|
| LibreOffice (headless) | ✅ | LibreOffice 24.2.7.2 420(Build:2) |
| Tesseract OCR | ✅ | tesseract 5.3.4 |
| Pandoc | ✅ | pandoc 3.1.3 |
| Ghostscript | ✅ | 10.02.1 |
| qpdf | ✅ | qpdf version 11.9.0 |
| veraPDF | ❌ |  |
| PyMuPDF (MuPDF) | ✅ | 2.2 |
| pdfplumber | ✅ | 0.11.10 |
| pdf2docx | ✅ | có |
| openpyxl | ✅ | 3.1.5 |
| python-docx | ✅ | 1.2.0 |
| python-pptx | ✅ | 1.0.2 |
| Pillow | ✅ | 13.0.0 |

## Tuyến xử lý

| Mã tuyến | Tên | Nguồn → Đích | Engine bắt buộc | Mức trung thực | Linux | Windows | macOS | Ghi chú |
|---|---|---|---|---|---|---|---|---|
| `auto.to_pdf` | Bất kỳ → PDF (tự chọn tuyến) | DOCX, DOC, ODT, RTF, XLSX, XLS, ODS, PPTX, PPT, ODP, TXT, MD, HTML, PNG, JPG, TIFF, EPUB, PDF → PDF | pymupdf (+libreoffice, pandoc) | theo tuyến | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `auto.to_md` | Bất kỳ → Markdown có nguồn (AI Agent) | DOCX, DOC, ODT, RTF, XLSX, XLS, ODS, CSV, TSV, JSON, PPTX, PPT, ODP, PDF, PNG, JPG, TIFF, HTML, MD, TXT, EPUB → MD | pymupdf (+pandoc, libreoffice, tesseract) | theo tuyến | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `office.doc_to_pdf` | Tài liệu → PDF | DOCX, DOC, ODT, RTF → PDF | libreoffice | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `office.doc_to_docx` | DOC/ODT/RTF → DOCX | DOC, ODT, RTF → DOCX | libreoffice | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `text.docx_to_md` | DOCX → Markdown | DOCX → MD | pandoc | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `text.docx_to_html` | DOCX → HTML | DOCX → HTML | pandoc | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `text.docx_to_txt` | DOCX → TXT | DOCX → TXT | pandoc | thấp | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `text.to_docx` | Văn bản → DOCX | TXT, MD, HTML → DOCX | pandoc | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `text.to_pdf` | Văn bản → PDF | TXT, MD, HTML → PDF | pandoc, libreoffice | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `sheet.to_pdf` | Bảng tính → PDF | XLSX, XLS, ODS → PDF | libreoffice | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `sheet.to_csv` | Bảng tính → CSV | XLSX, XLS, ODS, JSON, TSV → CSV | openpyxl | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `sheet.to_tsv` | Bảng tính → TSV | XLSX, XLS, ODS, CSV → TSV | openpyxl | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `data.to_xlsx` | Dữ liệu → XLSX | CSV, TSV, JSON → XLSX | openpyxl | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `data.to_json` | Bảng → JSON | CSV, TSV, XLSX → JSON | openpyxl | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `data.to_md` | Bảng → Markdown table | CSV, TSV, XLSX → MD | openpyxl | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `slides.to_pdf` | Slide → PDF | PPTX, PPT, ODP → PDF | libreoffice | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `slides.to_png` | Slide → PNG | PPTX, PPT, ODP → PNG | libreoffice, pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `slides.to_jpg` | Slide → JPG | PPTX, PPT, ODP → JPG | libreoffice, pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `images.to_pdf` | Ảnh → PDF | PNG, JPG, TIFF → PDF | pillow, pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `images.to_pptx` | Ảnh → PPTX | PNG, JPG, TIFF → PPTX | python-pptx, pillow | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.to_docx` | PDF → DOCX | PDF → DOCX | pymupdf (+pdf2docx) | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.to_txt` | PDF → TXT | PDF → TXT | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.to_html` | PDF → HTML | PDF → HTML | pymupdf | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.to_md` | PDF → Markdown (có nguồn) | PDF → MD | pymupdf | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.to_png` | PDF → PNG | PDF → PNG | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.to_jpg` | PDF → JPG | PDF → JPG | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `ocr.to_pdf` | OCR → PDF tìm kiếm được | PDF, PNG, JPG, TIFF → PDF | tesseract, pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `ocr.to_txt` | OCR → TXT | PDF, PNG, JPG, TIFF → TXT | tesseract | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `ocr.to_docx` | OCR → DOCX | PDF, PNG, JPG, TIFF → DOCX | tesseract, python-docx | thấp | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `ocr.to_md` | OCR → Markdown có nguồn | PDF, PNG, JPG, TIFF → MD | tesseract | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `tables.to_xlsx` | Trích bảng → XLSX | PDF → XLSX | pymupdf, openpyxl (+tesseract) | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `tables.to_csv` | Trích bảng → CSV | PDF → CSV | pymupdf (+tesseract) | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.merge` | Gộp PDF / tài liệu / ảnh | PDF, DOCX, DOC, ODT, RTF, XLSX, PPTX, PNG, JPG, TIFF, MD, TXT, HTML → PDF | pymupdf (+libreoffice) | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.split` | Tách PDF | PDF → PDF | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.organize` | Tổ chức trang | PDF → PDF | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.rotate` | Xoay trang | PDF → PDF | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.compress` | Nén PDF | PDF → PDF | pymupdf (+ghostscript) | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.watermark` | Đóng dấu (watermark) | PDF → PDF | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.page_numbers` | Đánh số trang / header-footer | PDF → PDF | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.protect` | Đặt mật khẩu | PDF → PDF | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.unlock` | Gỡ mật khẩu (cần mật khẩu đúng) | PDF → PDF | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.redact` | Che thông tin (redaction) | PDF → PDF | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.metadata` | Metadata | PDF → PDF | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdf.extract` | Trích ảnh / tệp đính kèm / bookmark | PDF → DIR | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `pdfa.create` | PDF → PDF/A | PDF → PDF | ghostscript, pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh | Xác thực PDF/A độc lập cần veraPDF — hiện dùng bộ kiểm nội bộ (chưa xác minh độc lập) |
| `pdfa.validate` | Kiểm định PDF/A | PDF → JSON | pymupdf | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh | Xác thực PDF/A độc lập cần veraPDF — hiện dùng bộ kiểm nội bộ (chưa xác minh độc lập) |
| `epub.to_pdf` | EPUB → PDF | EPUB → PDF | pymupdf | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `epub.to_html` | EPUB → HTML | EPUB → HTML | pandoc | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `epub.to_txt` | EPUB → TXT | EPUB → TXT | pymupdf | trung bình | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
| `epub.create` | Markdown/HTML → EPUB | MD, HTML → EPUB | pandoc | cao | Sẵn sàng | Chưa xác minh | Chưa xác minh |  |
