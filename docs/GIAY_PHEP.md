# Giấy phép engine và phân phối

Mã nguồn TAKI CONVERTER phát hành theo **GNU Affero General Public License phiên bản 3 (AGPL-3.0)**, toàn văn ở tệp
[LICENSE](../LICENSE). Lý do: bản cài đóng kèm PyMuPDF (AGPL-3.0), nên mã nguồn được công bố công khai tại
https://github.com/TakiAcademy-AI/taki-converter và bản cài phát ở https://github.com/TakiAcademy-AI/taki-converter-releases.

Bảng dưới tóm tắt giấy phép của các thành phần, cần xác minh lại với văn bản chính thức trước khi phát hành:

| Thành phần | Giấy phép (tóm tắt) | Ảnh hưởng khi phân phối |
|---|---|---|
| PyMuPDF / MuPDF | AGPL-3.0 hoặc giấy phép thương mại (Artifex) | Phân phối bản đóng mã cần giấy phép thương mại; nếu dùng AGPL thì phải công bố mã nguồn |
| pdf2docx | GPL-3.0 | Ảnh hưởng tương tự (copyleft) |
| Ghostscript | AGPL-3.0 hoặc thương mại (Artifex) | Gọi như chương trình ngoài; nếu nhúng vào bộ cài thì phải tuân thủ AGPL |
| LibreOffice | MPL-2.0 | Gọi như chương trình ngoài; không nhúng |
| Tesseract | Apache-2.0 | Thoải mái |
| Pandoc | GPL-2.0+ | Gọi như chương trình ngoài; không nhúng |
| veraPDF (tùy chọn) | GPL-3.0+ / MPL-2.0 | Gọi như chương trình ngoài |
| pdfplumber, openpyxl, python-docx, python-pptx, Pillow, FastAPI, Uvicorn, BeautifulSoup, lxml | MIT / BSD / HPND / Apache | Thoải mái |

Khuyến nghị: nếu TAKI CONVERTER là sản phẩm thương mại đóng mã, hãy (1) mua giấy phép thương mại PyMuPDF, hoặc thay bằng
`pypdfium2` + `pypdf` cho phần đọc/ghi/render, và (2) thay hoặc bỏ pdf2docx khỏi chế độ “Giữ bố cục”. Chế độ “Ưu tiên chỉnh sửa”
không dùng pdf2docx.
