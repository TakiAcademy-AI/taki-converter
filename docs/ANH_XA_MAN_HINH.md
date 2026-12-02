# Ánh xạ màn hình

Bộ thiết kế `TAKI_CONVERTER_BO_72_MAN_HINH.zip` (56 màn hình chính D01–D56 và 16 trạng thái) đã được đưa vào ứng dụng tại
`taki_converter/ui/static/designs/`. Xem trong app ở menu **Thiết kế màn hình** (`#/designs`): có tìm kiếm, lọc theo F, xem lớn,
chuyển qua lại giữa các trạng thái và liên quan, mở màn hình thật tương ứng. Trên mỗi màn hình thật, nút **🖼 Thiết kế** ở thanh bên
mở các ảnh D thuộc màn hình đó. Ảnh là thiết kế tham chiếu; giao diện thực tế hiện theo bố cục mã S bên dưới và chưa được dựng lại
theo từng điểm ảnh của thiết kế.

| Mã S | Màn hình / thành phần | Đường dẫn UI | Tính năng | Ghi chú |
|---|---|---|---|---|
| S01 | Trang chủ: kéo thả, chọn tệp/thư mục, bắt đầu nhanh, lô gần đây, thành phần trên máy, trạng thái offline | `#/` | F01, F02 | |
| S02 | Onboarding: kiểm engine, gói OCR, thư mục tạm, quyền ghi, ngôn ngữ, giao diện, “vào app ở chế độ hiện có” | hộp thoại lần đầu | F01 | |
| S03 | Workspace ba vùng: danh sách tệp (lọc, sắp xếp, đổi thứ tự, mật khẩu), xem trước (Trang/Thông tin/Dữ liệu/Văn bản/Kế hoạch & kiểm trước), cấu hình (phạm vi cả lô/nhóm/tệp, chuỗi bước, nhiều đầu ra, lưu đích & tên, chạy thử, lưu preset) | `#/workspace` | F02–F07, F12, F14 | |
| S03a | Trình chọn tệp/thư mục trên máy | hộp thoại (Ctrl+O) | F02 | |
| S03b | Trình tổ chức trang PDF (kéo thả, xoay, xóa, trang trắng, đảo) | `#/workspace` khi chọn công cụ Tổ chức trang | F08 | |
| S04 | Công cụ PDF (16 công cụ) | `#/pdf` | F07–F10, F16 | |
| S05 | OCR: chọn tệp, chọn trang theo phân loại, tiền xử lý, xem trước/sau | `#/ocr` | F10 | |
| S06 | Rà soát OCR hai pane: ảnh có khung dòng, chữ sửa được, đánh dấu, chạy lại trang/vùng, xuất | `#/ocr/<phiên>` | F10 | |
| S07 | Trích bảng: khoanh vùng, lưới, ranh giới, gộp ô, kiểu cột, cờ cần rà, danh sách xuất | `#/tables` | F11 | |
| S08 | Hàng đợi & lịch sử: lọc, worker, tạm dừng; chi tiết lô: tiến độ, kiểm định, cảnh báo theo trang, mật khẩu, thử lại, hủy, tiếp tục, CSV, mở thư mục, gửi TAKI, so sánh trước/sau | `#/jobs`, `#/jobs/<id>` | F12, F13, F18 | |
| S09 | Preset & quy trình: 6 preset mẫu, sửa, nhân bản, xuất/nhập, phiên bản, chạy thử, kiểm tương thích | `#/presets` | F15 | |
| S10 | PDF/A · EPUB · Metadata | `#/archive` | F16 | |
| S11 | Thư mục theo dõi: quy tắc, xem trước tác vụ, nhật ký đã xử lý | `#/watch` | F18 | |
| S12 | Năng lực: engine, tuyến theo nhóm, ma trận nền tảng, hướng dẫn cài | `#/capabilities` | F01, F17 | |
| S13 | Cài đặt: chung, hiệu năng & giới hạn, riêng tư & chẩn đoán, gói OCR, kết nối TAKI, phím tắt | `#/settings` | F10, F17, F18 | |

## Ánh xạ D01–D56 và trạng thái → màn hình ứng dụng

| Mã D | Tên | Tính năng | Loại | Màn hình ứng dụng | Đường dẫn |
|---|---|---|---|---|---|
| D01 | Chào mừng | F01 F17 | Chính | S01/S02 Trang chủ, onboarding | `#/` |
| D02 | Kiểm tra thành phần | F01 F17 | Chính | S01/S02 Trang chủ, onboarding | `#/` |
| D03 | Trang chủ | F01 | Chính | S01/S02 Trang chủ, onboarding | `#/` |
| D04 | Thêm tệp hỗn hợp | F02 | Chính | S01/S02 Trang chủ, onboarding | `#/` |
| D05 | Quét thư mục | F02 F14 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D06 | Kiểm tra đầu vào | F02 F12 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D07 | Mở PDF có mật khẩu | F02 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D08 | Chọn định dạng đích | F01 F03 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D09 | Workspace ba vùng | F03 F12 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D10 | Đầu ra đa định dạng | F03 F14 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D11 | Word → PDF | F04 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D12 | Word → Markdown/HTML | F04 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D13 | TXT/Markdown/HTML → Word/PDF | F04 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D14 | Excel → PDF | F05 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D15 | Excel → CSV/TSV | F05 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D16 | CSV/TSV → Excel | F05 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D17 | JSON và dữ liệu dạng bảng | F05 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D18 | Slide → PDF/Ảnh | F06 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D19 | Ảnh → PDF/PPTX | F06 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D20 | Kiểm tra PDF theo trang | F07 F10 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D21 | PDF → Word/văn bản/ảnh | F07 | Chính | S04 Công cụ PDF (→ S03) | `#/pdf` |
| D22 | Tổ chức và gộp trang | F08 | Chính | S04 Công cụ PDF (→ S03) | `#/pdf` |
| D23 | Tách hoặc trích trang | F08 | Chính | S04 Công cụ PDF (→ S03) | `#/pdf` |
| D24 | Mục lục và bookmark | F08 | Chính | S04 Công cụ PDF (→ S03) | `#/pdf` |
| D25 | Nén PDF | F09 F12 | Chính | S04 Công cụ PDF (→ S03) | `#/pdf` |
| D26 | Watermark và số trang | F09 | Chính | S04 Công cụ PDF (→ S03) | `#/pdf` |
| D27 | Che dữ liệu | F09 | Chính | S04 Công cụ PDF (→ S03) | `#/pdf` |
| D28 | Bảo vệ PDF và kiểm chữ ký | F08 F09 | Chính | S04 Công cụ PDF (→ S03) | `#/pdf` |
| D29 | Cấu hình OCR | F10 | Chính | S05/S06 OCR & rà soát | `#/ocr` |
| D30 | Làm sạch bản scan | F10 | Chính | S05/S06 OCR & rà soát | `#/ocr` |
| D31 | Soát và sửa OCR | F10 | Chính | S05/S06 OCR & rà soát | `#/ocr` |
| D32 | Xuất PDF tìm kiếm được | F10 F12 | Chính | S05/S06 OCR & rà soát | `#/ocr` |
| D33 | Vùng trích bảng | F11 | Chính | S07 Trích bảng | `#/tables` |
| D34 | Soát bảng và xuất Excel | F11 | Chính | S07 Trích bảng | `#/tables` |
| D35 | Trích nội dung và tệp đính kèm | F11 | Chính | S04 Công cụ PDF (→ S03) | `#/pdf` |
| D36 | So sánh và kiểm chất lượng | F12 | Chính | S08 Hàng đợi & lịch sử | `#/jobs` |
| D37 | Đang chuyển đổi | F13 | Chính | S08 Hàng đợi & lịch sử | `#/jobs` |
| D38 | Kết quả lô | F12 F13 | Chính | S08 Hàng đợi & lịch sử | `#/jobs` |
| D39 | Chi tiết lỗi và chạy lại | F13 F17 | Chính | S08 Hàng đợi & lịch sử | `#/jobs` |
| D40 | Lịch sử chuyển đổi | F13 | Chính | S08 Hàng đợi & lịch sử | `#/jobs` |
| D41 | Vị trí và tên đầu ra | F14 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D42 | Trùng tên đầu ra | F14 | Chính | S03 Chuyển đổi lô | `#/workspace` |
| D43 | Thư viện preset | F15 | Chính | S09 Preset | `#/presets` |
| D44 | Sửa và trao đổi preset | F15 | Chính | S09 Preset | `#/presets` |
| D45 | Trình dựng chuỗi chuyển đổi | F15 | Chính | S09 Preset | `#/presets` |
| D46 | PDF/A và xác thực | F16 | Chính | S10 PDF/A · EPUB · Metadata | `#/archive` |
| D47 | EPUB và mục lục | F16 | Chính | S10 PDF/A · EPUB · Metadata | `#/archive` |
| D48 | Chỉnh metadata | F16 | Chính | S10 PDF/A · EPUB · Metadata | `#/archive` |
| D49 | Cài đặt hiệu năng | F17 | Chính | S13 Cài đặt | `#/settings` |
| D50 | Quyền riêng tư và lịch sử | F17 | Chính | S13 Cài đặt | `#/settings` |
| D51 | Engine và gói OCR offline | F01 F10 F17 | Chính | S12 Năng lực | `#/capabilities` |
| D52 | Thư mục theo dõi | F18 | Chính | S11 Thư mục theo dõi | `#/watch` |
| D53 | Nhật ký tự động | F18 | Chính | S11 Thư mục theo dõi | `#/watch` |
| D54 | CLI và chạy thử | F18 | Chính | CLI `taki-converter` (không có màn hình) | `-` |
| D55 | Tích hợp bộ TAKI | F18 | Chính | S13 Cài đặt | `#/settings` |
| D56 | Chẩn đoán ứng dụng | F12 F17 | Chính | S13 Cài đặt | `#/settings` |
| D03-empty | Trang chủ | F01 | Trạng thái: Lần đầu mở app, lịch sử trống, dropzone là hành động chính và có tệp demo. | S01/S02 Trang chủ, onboarding | `#/` |
| D05-scanning | Quét thư mục | F02 F14 | Trạng thái: Đang quét thư mục, hiện số tệp đã phát hiện, tiến độ không xác định, cho dừng quét. | S03 Chuyển đổi lô | `#/workspace` |
| D07-incorrect | Mở PDF có mật khẩu | F02 | Trạng thái: Mật khẩu không đúng, giữ tên tài liệu, focus trường nhập, có phương án bỏ qua. | S03 Chuyển đổi lô | `#/workspace` |
| D09-compact | Workspace ba vùng | F03 F12 | Trạng thái: 1280 × 800, queue thu gọn, inspector drawer, nút Chuyển đổi tất cả còn thấy. | S03 Chuyển đổi lô | `#/workspace` |
| D09-dark | Workspace ba vùng | F03 F12 | Trạng thái: Workspace tối, tài liệu preview giữ màu, cảnh báo và focus dễ phân biệt. | S03 Chuyển đổi lô | `#/workspace` |
| D11-font | Word → PDF | F04 | Trạng thái: Thiếu font ở trang 4, tên font thay thế và hành động so sánh trang đó. | S03 Chuyển đổi lô | `#/workspace` |
| D16-encoding | CSV/TSV → Excel | F05 | Trạng thái: Chữ tiếng Việt hiển thị sai, chọn encoding, preview cập nhật và xác nhận lại kiểu cột. | S03 Chuyển đổi lô | `#/workspace` |
| D22-signed | Tổ chức và gộp trang | F08 | Trạng thái: PDF có chữ ký số, hộp xác nhận về bản xuất và mở lại bản gốc. | S04 Công cụ PDF (→ S03) | `#/pdf` |
| D27-check-failed | Che dữ liệu | F09 | Trạng thái: Kiểm redaction chưa đạt, nêu hạng mục cần xử lý, dẫn về rà vùng che. | S04 Công cụ PDF (→ S03) | `#/pdf` |
| D29-missing | Cấu hình OCR | F10 | Trạng thái: Gói OCR Việt chưa có, chọn cài offline hoặc bỏ các trang scan khỏi tác vụ OCR. | S05/S06 OCR & rà soát | `#/ocr` |
| D31-low-confidence | Soát và sửa OCR | F10 | Trạng thái: Trang dài có nhiều vùng chưa chắc, bật bộ lọc và đưa focus vào từ tiếp theo cần sửa. | S05/S06 OCR & rà soát | `#/ocr` |
| D37-paused | Đang chuyển đổi | F13 | Trạng thái: Hàng đợi tạm dừng lấy tác vụ mới, các tác vụ đang chạy vẫn hiển thị, nút tiếp tục. | S08 Hàng đợi & lịch sử | `#/jobs` |
| D38-recovered | Kết quả lô | F12 F13 | Trạng thái: Sau mở lại, các đầu ra đã hoàn tất được giữ; các task gián đoạn có thể tiếp tục. | S08 Hàng đợi & lịch sử | `#/jobs` |
| D41-no-space | Vị trí và tên đầu ra | F14 | Trạng thái: Thiếu dung lượng ở đích, hiện dung lượng khả dụng và lựa chọn đổi thư mục. | S03 Chuyển đổi lô | `#/workspace` |
| D46-invalid | PDF/A và xác thực | F16 | Trạng thái: Đã tạo PDF, chưa đạt PDF/A, chỉ rõ hạng mục lỗi và cho xuất báo cáo kiểm định. | S10 PDF/A · EPUB · Metadata | `#/archive` |
| D52-loop | Thư mục theo dõi | F18 | Trạng thái: Đích nằm trong nguồn, hiện cách loại thư mục đích khỏi máy quét hoặc chọn đường dẫn khác. | S11 Thư mục theo dõi | `#/watch` |
