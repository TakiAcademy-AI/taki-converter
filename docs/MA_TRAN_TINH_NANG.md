# Ma trận tính năng → tuyến → màn hình → dữ liệu → nền tảng → nghiệm thu

Ký hiệu trạng thái: ✅ đã làm và có kiểm thử tự động · 🟡 đã làm, mới kiểm thủ công hoặc kiểm một phần · ⚠️ làm một phần hoặc có giới
hạn đã ghi rõ · ⛔ chưa làm.

Cột màn hình dùng mã nhóm S01–S13; giao diện thật đã dựng theo thiết kế D01–D56, đường dẫn từng màn hình ở `ANH_XA_MAN_HINH.md`.

| Mã | Tuyến / module | Màn hình | Dữ liệu | Điều kiện nền tảng | Nghiệm thu | TT |
|---|---|---|---|---|---|---|
| F01 Trang chủ, onboarding, năng lực | `server/app.py /api/status`, `capability.capabilities()` | S01, S02, S12 | settings.json, Capability | Phát hiện engine theo đường dẫn từng hệ + biến `TAKI_*` | AC18 (CLI `routes`, `doctor`) | ✅ |
| F02 Nhập & kiểm nguồn | `fsutil.scan_inputs`, `formats.inspect_file`, `/api/inspect`, `/api/upload` | S03 (cột trái) | Input | Tệp ẩn Windows qua thuộc tính; symlink theo (dev, inode) | AC02, AC03 | ✅ |
| F03 Workspace ba vùng | `jobs.plan` (per_file / per_group / pipelines), `/api/plan` | S03 | Job.config | Drawer khi cửa sổ < 1080px | AC06 (nhiều đầu ra), AC03 | ✅ |
| F04 Word & văn bản | `office.doc_to_pdf/doc_to_docx`, `text.*` | S03 | Task.warnings (font) | LibreOffice, Pandoc | AC01, AC04 | ✅ |
| F05 Bảng tính & dữ liệu | `office.sheet_to_pdf`, `sheets.table_convert` | S03 (tab Dữ liệu) | — | openpyxl; XLS/ODS cần LibreOffice | AC05 | ✅ |
| F06 Slide & ảnh | `office.slides_to_pdf/slides_to_images`, `images.*` | S03 | manifest | LibreOffice | AC06 | ✅ |
| F07 PDF → khác | `pdf_convert.*` (classify, DOCX hai chế độ, TXT/HTML/MD, ảnh) | S03 (tab Trang có nhãn loại trang) | — | pdf2docx cho chế độ giữ bố cục | AC07 (phân loại) | ✅ |
| F08 Gộp, tách, tổ chức | `pdf_ops.merge/split/organize` | S04 → S03 (trình tổ chức trang kéo thả) | bookmarks | — | AC10 | ✅ |
| F09 Nén, đóng dấu, che, bảo vệ | `pdf_ops.compress/watermark/page_numbers/protect/redact` | S04, S08 (so sánh trước/sau) | verification report | Ghostscript (dự phòng PyMuPDF) | AC11, AC12 | ✅ |
| F10 OCR & rà soát | `ocr.*`, `/api/ocr/*` | S05, S06 | OCR session (gốc + hiệu đính) | Tesseract + vie/eng | AC07, AC08 | ✅ |
| F11 Trích bảng, đính kèm | `tables.*`, `pdf_ops.extract` | S07 | grid JSON | OCR cho bảng scan | AC09 | ✅ |
| F12 Xem trước & kiểm định | `previews.*`, `verify.verify_output` | S03, S08 | Output.verification | — | AC01, AC04, AC08 | ✅ |
| F13 Hàng đợi, phục hồi, báo cáo | `JobManager`, `report.*` | S08 | Job, Task, Event | — | AC13, AC14 | ✅ |
| F14 Lưu đích & tên | `naming.*`, `fsutil.commit/StagingArea/write_manifest` | S03 (Lưu đích & tên, Kế hoạch) | planned/committed | So khớp tên không phân biệt hoa/thường; Windows reserved names | AC02, AC13, AC14 | ✅ |
| F15 Preset & quy trình | `presets.*`, `capability.validate_pipeline` | S09 | Preset + preset_versions | — | AC15, test_f15 | ✅ |
| F16 PDF/A, EPUB, metadata | `pdfa.*`, `epub.*`, `pdf_ops.metadata` | S10 | validation report | Ghostscript; veraPDF tùy chọn | AC16 | ⚠️ kiểm định độc lập cần veraPDF |
| F17 Nền tảng, offline, riêng tư | `worker.py` (giới hạn), `config.py`, `/api/cache/clear`, `/api/diagnostics` | S13 | settings | RLIMIT_AS chỉ có trên POSIX; Windows dựa vào timeout | AC01, AC18 | ⚠️ chưa kiểm Windows/macOS |
| F18 Tự động hóa & TAKI | `watch.Watcher`, `cli.py`, `integrations.*` | S11, S08 (Gửi sang TAKI) | watch_rules, watch_seen | Quét định kỳ (polling) | AC17, AC18 | ✅ (tích hợp TAKI: 🟡) |

## Tuyến chuyển đổi theo mục 2 của đặc tả

| Nguồn → Đích (đặc tả) | Mã tuyến | TT |
|---|---|---|
| DOCX/DOC/ODT/RTF → PDF; DOC/ODT/RTF → DOCX | `office.doc_to_pdf`, `office.doc_to_docx` | ✅ |
| DOCX → TXT/HTML/MD (có assets) | `text.docx_to_txt/html/md` | ✅ |
| TXT/MD/HTML/RTF → DOCX/PDF | `text.to_docx`, `text.to_pdf` (RTF đi qua LibreOffice) | ✅ |
| XLSX/XLS/ODS → PDF/CSV/TSV | `sheet.to_pdf`, `sheet.to_csv`, `sheet.to_tsv` | ✅ |
| CSV/TSV → XLSX | `data.to_xlsx` | ✅ |
| CSV/XLSX/JSON ↔ CSV/XLSX/JSON; Markdown table | `sheet.to_csv`, `data.to_xlsx`, `data.to_json`, `data.to_md` | ✅ |
| PPTX/PPT/ODP → PDF/PNG/JPG | `slides.to_pdf/png/jpg` | ✅ |
| PNG/JPEG/TIFF → PDF/PPTX | `images.to_pdf`, `images.to_pptx` | ✅ |
| PDF có chữ → DOCX/TXT/HTML/MD/PNG/JPG | `pdf.to_*` | ✅ |
| PDF scan/ảnh → PDF tìm kiếm được/TXT/DOCX | `ocr.to_pdf/txt/docx/md` | ✅ |
| Bảng trong PDF/scan → XLSX/CSV | `tables.to_xlsx/csv` | ✅ |
| PDF → PDF/A | `pdfa.create`, `pdfa.validate` | ⚠️ (xem F16) |
| EPUB → PDF/HTML/TXT; MD/HTML → EPUB | `epub.*` | ✅ (chọn chương với HTML xuất dạng chữ đơn giản) |

## Giới hạn đã biết (báo cáo trung thực)

- **Windows/macOS chưa xác minh**: chưa có lần chạy test nào trên hai hệ này. Workflow CI ba hệ đã có sẵn trong repo nhưng chưa chạy.
- **PDF/A**: tạo tệp bằng Ghostscript đã kiểm. Phần kiểm định mặc định dùng bộ kiểm nội bộ (XMP pdfaid, OutputIntent, font nhúng,
  không mã hóa, không JS, tệp nhúng, trong suốt cho A-1), **không thay thế** xác thực độc lập. Cài veraPDF thì ứng dụng tự dùng
  veraPDF.
- **Tệp Office có mật khẩu** (DOCX/XLSX mã hóa): phát hiện được và báo rõ, chưa giải mã được.
- **Ngôn ngữ giao diện**: chỉ tiếng Việt. Tùy chọn English được lưu nhưng giao diện chưa dịch.
- **Tải engine qua mạng**: chưa có trình tải trong ứng dụng. Hiện cài bằng trình quản lý gói (`scripts/install_engines.*`) và gói
  OCR cài offline từ tệp.
- **Tích hợp TAKI**: chạy ứng dụng đích theo đường dẫn cấu hình hoặc tên lệnh dự kiến. Nếu không có thì tạo gói `.zip` thủ công.
  Chưa thử với bản cài thật của TAKI Office Việt, Image Batch hay Knowledge OS.
- **Thư mục theo dõi** dùng quét định kỳ (2 giây), không dùng sự kiện hệ điều hành.
- **Chỉnh nghiêng OCR** dùng phương pháp chiếu ngang (±5°). Chưa có khử cong trang.
