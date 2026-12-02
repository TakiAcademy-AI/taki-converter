# Kết quả kiểm thử: F01–F18, AC01–AC18

Môi trường chạy: Linux x86_64 (container), Python 3.13, LibreOffice 24.2, Tesseract 5.3.4 (vie, eng), Pandoc 3.1.3,
Ghostscript 10.02, PyMuPDF 2.2 (MuPDF 1.28.6). Không có veraPDF.

Lệnh: `python -m pytest -q` → **30 passed** (≈ 2 phút 25 giây).

Giao diện: chạy tour Playwright qua toàn bộ 72 màn hình/trạng thái ở 1600×1000, 1280×800 (gọn) và chế độ tối; không có lỗi JavaScript và không có phản hồi HTTP lỗi nào. So sánh trực quan với ảnh thiết kế: bố cục và thành phần khớp, dữ liệu hiển thị là dữ liệu thật.

## Kịch bản nghiệm thu

| Mã | Test tự động | Linux | Windows | macOS | Ghi chú |
|---|---|---|---|---|---|
| AC01 | `test_ac01_offline_office_batch_to_pdf` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Chặn mạng bằng proxy hỏng; DOCX/XLSX/PPTX → PDF mở lại được |
| AC02 | `test_ac02_nested_vietnamese_and_case` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Cây nhiều cấp tiếng Việt; tên khác hoa/thường không đè nhau |
| AC03 | `test_ac03_mixed_bad_inputs` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Hỏng → bỏ qua; khóa → cần mật khẩu → chạy được; mật khẩu không vào DB |
| AC04 | `test_ac04_missing_font_warning` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Cảnh báo thay font; bản gốc không đổi (so sha256) |
| AC05 | `test_ac05_sheets_to_csv_and_back` | ✅ Đạt | Chưa xác minh | Chưa xác minh | 3 sheet → 3 CSV; nhập lại giữ 00123 dạng chữ, ô nhiều dòng, dấu tiếng Việt |
| AC06 | `test_ac06_slides_png_and_pdf_same_source` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Slide 2–4 → `_002/_003/_004.png` + PDF trong cùng lô, có manifest |
| AC07 | `test_ac07_classify_and_ocr_selected_pages` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Phân loại text/scan/scan; OCR chỉ chạy trang 2 |
| AC08 | `test_ac08_corrected_ocr_searchable_on_right_page` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Đoạn đã sửa tìm được ở trang 1, không xuất hiện ở trang 2; giữ ảnh gốc |
| AC09 | `test_ac09_table_with_merged_cells` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Nhận ô gộp; mã giữ dạng chữ, điểm thành số; sheet “Nguồn” |
| AC10 | `test_ac10_merge_then_split_by_bookmark` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Gộp Word + PDF + ảnh, bookmark theo nguồn + giữ bookmark cũ; tách theo bookmark ra 3 tệp |
| AC11 | `test_ac11_unreachable_compression_target` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Mục tiêu 1 KB → báo chưa đạt + kích thước thực; so sánh ảnh trong UI (⇆) |
| AC12 | `test_ac12_redaction_verified` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Không còn chuỗi trong lớp chữ, metadata, XMP, bookmark, chú thích, tệp nhúng, thumbnail, byte thô |
| AC13 | `test_ac13_resume_after_crash_no_duplicates` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Giết worker giữa chừng → mở lại → hoàn tất, không có bản “(1)”, không sót thư mục tạm |
| AC14 | `test_ac14_locked_destination_keeps_old_and_others_run`, `test_ac14_low_disk_space_preflight` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Đích bị chặn → `E_WRITE`, dữ liệu cũ nguyên vẹn, task khác vẫn chạy; thiếu dung lượng → cảnh báo khi kiểm trước |
| AC15 | `test_ac15_import_preset_missing_engine` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Mô phỏng thiếu Tesseract: preset vẫn lưu và mở lại được, chỉ rõ bước thiếu; đã loại mật khẩu và đường dẫn riêng |
| AC16 | `test_ac16_pdfa_create_and_validation_reported_separately` | ✅ Đạt* | Chưa xác minh | Chưa xác minh | *Kiểm định bằng bộ kiểm nội bộ; **chưa xác thực độc lập** vì máy không có veraPDF |
| AC17 | `test_ac17_watch_folder_waits_for_stable_file` | ✅ Đạt | Chưa xác minh | Chưa xác minh | Tệp đang ghi chưa được xử lý; sau khi ổn định tạo đúng 1 job và 1 đầu ra; quét lại không lặp |
| AC18 | `test_ac18_cli_codes_json_password_and_unicode`, `test_ac18_upgrade_keeps_presets_and_history` | ✅ Đạt (Linux) | Chưa xác minh | Chưa xác minh | CLI: JSON, mã thoát 0/1/2, mật khẩu qua biến môi trường, tên Unicode; nâng cấp schema giữ dữ liệu. **Cài sạch bản đóng gói, DPI và mở thư mục trên 3 hệ chưa kiểm** |

Test bổ sung: `test_f15_multistep_pipeline_*` (Word → PDF → đánh số → watermark → nén, kèm kiểm tương thích bước),
`test_api_requires_token_and_localhost`, cùng 6 test đơn vị.

## Kiểm thủ công giao diện (Playwright, Chromium headless, 1440×900 và 900×800)

Các luồng đã chạy và chụp màn hình: onboarding, trang chủ, chọn thư mục trên máy (Ctrl+O), workspace ba vùng với 23 tệp mẫu, kế
hoạch & kiểm trước, chạy lô Office → PDF, nhập mật khẩu PDF ở hàng đợi rồi chạy tiếp, OCR → rà soát hai pane → sửa dòng (lưu tự
động), trích bảng có ô gộp, năng lực, cài đặt, preset, công cụ PDF, PDF/A·EPUB, thư mục theo dõi. Ở bản cuối không còn lỗi
JavaScript. Bố cục hẹp chuyển sang drawer.

## Hạng mục chưa xác minh / còn thiếu

1. **Windows, macOS**: chưa chạy. Workflow `.github/workflows/ci.yml` đã chuẩn bị ma trận 3 hệ nhưng chưa có lần chạy.
2. **Bản đóng gói PyInstaller**: spec/script đã có, chưa build và chưa kiểm cài sạch.
3. **veraPDF**: chưa có trên máy kiểm, nên PDF/A chỉ được kiểm bằng bộ kiểm nội bộ.
4. **pywebview**: chưa thử cửa sổ native. Đã thử chế độ trình duyệt.
5. **Màn hình D01–D56**: 72 ảnh thiết kế đã nhúng vào app và ánh xạ sang màn hình thật (`ANH_XA_MAN_HINH.md`). Giao diện thực tế chưa được dựng lại khớp từng chi tiết với thiết kế.
6. **Tích hợp ứng dụng TAKI thật**: chưa thử với bản cài thật; nhánh dự phòng (tạo gói `.zip` thủ công) đã chạy.
