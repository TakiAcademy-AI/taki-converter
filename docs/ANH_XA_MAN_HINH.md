# Ánh xạ màn hình

Đặc tả 01 tham chiếu tệp `TAKI_CONVERTER_02_MASTER_PROMPT_VE_FULL_MAN_HINH.md`, trong đó có các màn hình D01–D56. **Tệp này chưa được
cung cấp khi xây bản 1.0.0**, nên chưa ánh xạ được sang mã D. Bảng dưới liệt kê màn hình đã có trong ứng dụng (mã S) kèm tính năng
tương ứng. Khi có tệp 02, chỉ cần điền thêm cột “Mã D”.

| Mã S | Màn hình / thành phần | Đường dẫn UI | Tính năng | Mã D |
|---|---|---|---|---|
| S01 | Trang chủ: kéo thả, chọn tệp/thư mục, bắt đầu nhanh, lô gần đây, thành phần trên máy, trạng thái offline | `#/` | F01, F02 | (chờ tệp 02) |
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
