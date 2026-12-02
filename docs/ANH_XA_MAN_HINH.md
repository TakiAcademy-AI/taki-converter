# Ánh xạ màn hình

Bộ thiết kế `TAKI_CONVERTER_BO_72_MAN_HINH.zip` (56 màn hình chính D01–D56 và 16 trạng thái) nằm ở
`taki_converter/ui/static/designs/` và xem được trong app tại `#/designs` (tìm kiếm, lọc theo F, xem lớn, nút **Mở màn hình thật**).

Từ phiên bản này, giao diện được **dựng lại theo đúng bộ 72 ảnh**: cùng hệ thiết kế (thanh bên navy với nhóm *Chuyển đổi* /
*Quản lý*, thanh trên có breadcrumb `TAKI CONVERTER › …`, nhãn *Xử lý trên máy*, nút *Tạo lô*; tiêu đề trang lớn, thẻ, bảng,
nhãn trạng thái có chấm màu, chip loại tệp), workspace không thanh bên (Tệp nguồn · xem trước trang · cấu hình theo tuyến ·
thanh dưới *N tệp · M đầu ra dự kiến* với *Chạy thử*), chế độ tối (D09-dark) và bố cục gọn dưới 1400 px với ngăn cấu hình
dạng drawer (D09-compact). Mỗi màn hình D và mỗi trạng thái có một màn hình thật tương ứng, nối với backend thật
(không phải ảnh tĩnh). Mã nguồn giao diện:

| Tệp | Màn hình |
|---|---|
| `app.js` | lõi: shell, router, hộp thoại mật khẩu (D07), trùng tên (D42), chữ ký số (D22-signed), khởi chạy lô |
| `v-start.js` | D01 Chào mừng, D02 Kiểm tra thành phần, D03 Trang chủ (+ D03-empty có tệp demo), D04, D05 (+ scanning), D06, D08 |
| `v-workspace.js` | D09/D10/D11/D14/D15/D18/D19/D21/D26/D27/D29 workspace theo tuyến, D41 Vị trí & tên đầu ra (+ no-space) |
| `v-pages.js` | Công cụ PDF D22–D25, D28, D35, D46, D48; trang tuyến D12, D13, D16 (+ encoding), D17, D47 |
| `v-ocr.js` | D20, D30, D31 (+ low-confidence), D32, D33, D34 |
| `v-jobs.js` | D36 So sánh, D37 Đang chuyển đổi (+ paused), D38 Kết quả (+ recovered), D39 Chi tiết lỗi, D40 Lịch sử |
| `v-manage.js` | D43–D45 Preset, D49–D51, D55, D56 Cài đặt, D52 (+ loop) D53 Thư mục theo dõi, D54 CLI, thư viện thiết kế |

Mức độ khớp: bố cục, thành phần, nhãn và luồng bám theo ảnh; số liệu, tên tệp và nội dung xem trước là dữ liệu thật của máy
nên khác ảnh mẫu. Font dùng font hệ thống (ứng dụng offline, không tải web font), nên độ rộng chữ có thể lệch vài px.

## Ánh xạ D01–D56 và trạng thái → màn hình ứng dụng

| Mã D | Tên | Tính năng | Loại | Đường dẫn màn hình thật |
|---|---|---|---|---|
| D01 | Chào mừng | F01 F17 | Chính | `#/welcome` |
| D02 | Kiểm tra thành phần | F01 F17 | Chính | `#/check` |
| D03 | Trang chủ | F01 | Chính | `#/` |
| D04 | Thêm tệp hỗn hợp | F02 | Chính | `#/batch` |
| D05 | Quét thư mục | F02 F14 | Chính | `#/scan` |
| D06 | Kiểm tra đầu vào | F02 F12 | Chính | `#/inputs` |
| D07 | Mở PDF có mật khẩu | F02 | Chính | `#/inputs` |
| D08 | Chọn định dạng đích | F01 F03 | Chính | `#/targets` |
| D09 | Workspace ba vùng | F03 F12 | Chính | `#/workspace` |
| D10 | Đầu ra đa định dạng | F03 F14 | Chính | `#/workspace` |
| D11 | Word → PDF | F04 | Chính | `#/workspace` |
| D12 | Word → Markdown/HTML | F04 | Chính | `#/route/docx-md` |
| D13 | TXT/Markdown/HTML → Word/PDF | F04 | Chính | `#/route/text` |
| D14 | Excel → PDF | F05 | Chính | `#/workspace` |
| D15 | Excel → CSV/TSV | F05 | Chính | `#/workspace` |
| D16 | CSV/TSV → Excel | F05 | Chính | `#/route/csv` |
| D17 | JSON và dữ liệu dạng bảng | F05 | Chính | `#/route/json` |
| D18 | Slide → PDF/Ảnh | F06 | Chính | `#/workspace` |
| D19 | Ảnh → PDF/PPTX | F06 | Chính | `#/workspace` |
| D20 | Kiểm tra PDF theo trang | F07 F10 | Chính | `#/ocr` |
| D21 | PDF → Word/văn bản/ảnh | F07 | Chính | `#/workspace` |
| D22 | Tổ chức và gộp trang | F08 | Chính | `#/pdf/organize` |
| D23 | Tách hoặc trích trang | F08 | Chính | `#/pdf/split` |
| D24 | Mục lục và bookmark | F08 | Chính | `#/pdf/bookmarks` |
| D25 | Nén PDF | F09 F12 | Chính | `#/pdf/compress` |
| D26 | Watermark và số trang | F09 | Chính | `#/workspace` |
| D27 | Che dữ liệu | F09 | Chính | `#/workspace` |
| D28 | Bảo vệ PDF và kiểm chữ ký | F08 F09 | Chính | `#/pdf/protect` |
| D29 | Cấu hình OCR | F10 | Chính | `#/workspace` |
| D30 | Làm sạch bản scan | F10 | Chính | `#/ocr` |
| D31 | Soát và sửa OCR | F10 | Chính | `#/ocr` |
| D32 | Xuất PDF tìm kiếm được | F10 F12 | Chính | `#/ocr` |
| D33 | Vùng trích bảng | F11 | Chính | `#/tables` |
| D34 | Soát bảng và xuất Excel | F11 | Chính | `#/tables/grid` |
| D35 | Trích nội dung và tệp đính kèm | F11 | Chính | `#/pdf/extract` |
| D36 | So sánh và kiểm chất lượng | F12 | Chính | `#/history` |
| D37 | Đang chuyển đổi | F13 | Chính | `#/history` |
| D38 | Kết quả lô | F12 F13 | Chính | `#/history` |
| D39 | Chi tiết lỗi và chạy lại | F13 F17 | Chính | `#/history` |
| D40 | Lịch sử chuyển đổi | F13 | Chính | `#/history` |
| D41 | Vị trí và tên đầu ra | F14 | Chính | `#/output` |
| D42 | Trùng tên đầu ra | F14 | Chính | `#/output` |
| D43 | Thư viện preset | F15 | Chính | `#/presets` |
| D44 | Sửa và trao đổi preset | F15 | Chính | `#/presets` |
| D45 | Trình dựng chuỗi chuyển đổi | F15 | Chính | `#/presets` |
| D46 | PDF/A và xác thực | F16 | Chính | `#/pdf/pdfa` |
| D47 | EPUB và mục lục | F16 | Chính | `#/route/epub` |
| D48 | Chỉnh metadata | F16 | Chính | `#/pdf/metadata` |
| D49 | Cài đặt hiệu năng | F17 | Chính | `#/settings` |
| D50 | Quyền riêng tư và lịch sử | F17 | Chính | `#/settings/privacy` |
| D51 | Engine và gói OCR offline | F01 F10 F17 | Chính | `#/settings/engines` |
| D52 | Thư mục theo dõi | F18 | Chính | `#/watch` |
| D53 | Nhật ký tự động | F18 | Chính | `#/watch` |
| D54 | CLI và chạy thử | F18 | Chính | `#/watch/cli` |
| D55 | Tích hợp bộ TAKI | F18 | Chính | `#/settings/taki` |
| D56 | Chẩn đoán ứng dụng | F12 F17 | Chính | `#/settings/diagnostics` |
| D03-empty | Trang chủ | F01 | Trạng thái: Lần đầu mở app, lịch sử trống, dropzone là hành động chính và có tệp demo. | `#/` |
| D05-scanning | Quét thư mục | F02 F14 | Trạng thái: Đang quét thư mục, hiện số tệp đã phát hiện, tiến độ không xác định, cho dừng quét. | `#/scan` |
| D07-incorrect | Mở PDF có mật khẩu | F02 | Trạng thái: Mật khẩu không đúng, giữ tên tài liệu, focus trường nhập, có phương án bỏ qua. | `#/inputs` |
| D09-compact | Workspace ba vùng | F03 F12 | Trạng thái: 1280 × 800, queue thu gọn, inspector drawer, nút Chuyển đổi tất cả còn thấy. | `#/workspace` |
| D09-dark | Workspace ba vùng | F03 F12 | Trạng thái: Workspace tối, tài liệu preview giữ màu, cảnh báo và focus dễ phân biệt. | `#/workspace` |
| D11-font | Word → PDF | F04 | Trạng thái: Thiếu font ở trang 4, tên font thay thế và hành động so sánh trang đó. | `#/workspace` |
| D16-encoding | CSV/TSV → Excel | F05 | Trạng thái: Chữ tiếng Việt hiển thị sai, chọn encoding, preview cập nhật và xác nhận lại kiểu cột. | `#/route/csv` |
| D22-signed | Tổ chức và gộp trang | F08 | Trạng thái: PDF có chữ ký số, hộp xác nhận về bản xuất và mở lại bản gốc. | `#/pdf/organize` |
| D27-check-failed | Che dữ liệu | F09 | Trạng thái: Kiểm redaction chưa đạt, nêu hạng mục cần xử lý, dẫn về rà vùng che. | `#/workspace` |
| D29-missing | Cấu hình OCR | F10 | Trạng thái: Gói OCR Việt chưa có, chọn cài offline hoặc bỏ các trang scan khỏi tác vụ OCR. | `#/workspace` |
| D31-low-confidence | Soát và sửa OCR | F10 | Trạng thái: Trang dài có nhiều vùng chưa chắc, bật bộ lọc và đưa focus vào từ tiếp theo cần sửa. | `#/ocr` |
| D37-paused | Đang chuyển đổi | F13 | Trạng thái: Hàng đợi tạm dừng lấy tác vụ mới, các tác vụ đang chạy vẫn hiển thị, nút tiếp tục. | `#/history` |
| D38-recovered | Kết quả lô | F12 F13 | Trạng thái: Sau mở lại, các đầu ra đã hoàn tất được giữ; các task gián đoạn có thể tiếp tục. | `#/history` |
| D41-no-space | Vị trí và tên đầu ra | F14 | Trạng thái: Thiếu dung lượng ở đích, hiện dung lượng khả dụng và lựa chọn đổi thư mục. | `#/output` |
| D46-invalid | PDF/A và xác thực | F16 | Trạng thái: Đã tạo PDF, chưa đạt PDF/A, chỉ rõ hạng mục lỗi và cho xuất báo cáo kiểm định. | `#/pdf/pdfa` |
| D52-loop | Thư mục theo dõi | F18 | Trạng thái: Đích nằm trong nguồn, hiện cách loại thư mục đích khỏi máy quét hoặc chọn đường dẫn khác. | `#/watch` |
