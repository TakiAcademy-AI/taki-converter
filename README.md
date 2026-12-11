# TAKI CONVERTER

Ứng dụng desktop chuyển tài liệu hàng loạt bằng tiếng Việt cho **macOS, Windows, Linux**. Mọi tác vụ cốt lõi chạy **offline trên máy**
sau khi đã có engine và gói ngôn ngữ.

Luồng chính: **Thêm tệp → kiểm trước → chọn đầu ra → xem thử → chạy lô → kiểm kết quả → mở thư mục.**

> Trạng thái: bản 1.0.0. Bộ kiểm thử (30 test, bao phủ AC01–AC18) **đạt trên Linux**. **Windows và macOS chưa được xác minh**: mã đã
> xử lý khác biệt giữa các nền tảng và có sẵn CI ba hệ, nhưng chưa có lần chạy nào trên hai hệ này.
> Chi tiết: [docs/KET_QUA_KIEM_THU.md](docs/KET_QUA_KIEM_THU.md).
>
> Giao diện đã được dựng lại theo bộ 72 ảnh thiết kế (D01–D56 + 16 trạng thái), gồm chế độ tối và bố cục gọn;
> bảng đối chiếu từng màn hình ở [docs/ANH_XA_MAN_HINH.md](docs/ANH_XA_MAN_HINH.md).

## Tải về và cài đặt

Bộ cài ở trang [Releases](https://github.com/TakiAcademy-AI/taki-converter-releases/releases/latest):

- **Windows 10/11:** `TAKI-Converter-…-Windows-x64-Setup.exe` (hoặc bản `portable.zip`)
- **macOS Apple Silicon:** `TAKI-Converter-…-macOS-arm64.dmg` · **macOS Intel:** `…-macOS-x86_64.dmg`

Sau khi cài, mở app và làm theo màn hình *Kiểm tra thành phần* để cài engine (LibreOffice, Tesseract, Pandoc, Ghostscript).
Bộ cài chưa ký số nên lần đầu mở có cảnh báo; cách xử lý ở [docs/DONG_GOI.md](docs/DONG_GOI.md).

## Hình ảnh

| | |
|---|---|
| ![Trang chủ](docs/hinh-anh/D03.png) | ![Workspace ba vùng](docs/hinh-anh/D09.png) |
| Trang chủ | Workspace ba vùng (Word → PDF) |
| ![Workspace tối](docs/hinh-anh/D09-dark.png) | ![Tổ chức trang PDF](docs/hinh-anh/D22.png) |
| Chế độ tối | Tổ chức và gộp trang PDF |
| ![Soát OCR](docs/hinh-anh/D31.png) | ![Soát bảng](docs/hinh-anh/D34.png) |
| Soát và sửa OCR | Soát bảng và xuất Excel |
| ![Kết quả lô](docs/hinh-anh/D38.png) | ![Preset](docs/hinh-anh/D43.png) |
| Kết quả lô | Thư viện preset |

Toàn bộ 67 ảnh chụp màn hình: [docs/HINH_ANH.md](docs/HINH_ANH.md).

## Tính năng

| Mã | Nhóm | Tóm tắt |
|---|---|---|
| F01 | Trang chủ, onboarding, năng lực | Kéo thả, kiểm engine/gói OCR/thư mục tạm/quyền ghi, ma trận năng lực theo tuyến, sáng/tối, phím tắt |
| F02 | Nhập & kiểm nguồn | Thêm thư mục đệ quy, lọc, tệp ẩn, chống vòng symlink, loại thư mục đích; phát hiện tệp hỏng, sai đuôi, khóa, trùng, chưa sẵn sàng |
| F03 | Workspace ba vùng | Danh sách tệp · xem trước · cấu hình; áp dụng cho cả lô / theo nhóm / từng tệp; nhiều đầu ra từ một nguồn; kiểm trước; chạy thử |
| F04 | Word & văn bản | DOCX/DOC/ODT/RTF → PDF/DOCX; DOCX → TXT/HTML/MD; TXT/MD/HTML → DOCX/PDF có mẫu, mục lục, mã hóa |
| F05 | Bảng tính & dữ liệu | Excel → PDF (sheet, vùng in, vừa ngang, lặp tiêu đề), CSV/TSV mỗi sheet; CSV/TSV/JSON ↔ XLSX/CSV/JSON/MD; giữ mã 00123 |
| F06 | Slide & ảnh | Slide → PDF/PNG/JPG theo DPI/px, đặt tên đánh số có số 0 đệm, trang ghi chú diễn giả; ảnh/TIFF nhiều trang → PDF/PPTX |
| F07 | PDF → định dạng khác | Phân loại từng trang; DOCX (giữ bố cục / ưu tiên chỉnh sửa); TXT/HTML/MD có ngắt trang; PNG/JPG |
| F08 | Gộp, tách, tổ chức | Gộp PDF + Word + ảnh có bookmark; tách theo khoảng/số trang/bookmark/lẻ-chẵn; kéo đổi thứ tự, xoay, xóa, chèn trang trắng |
| F09 | Nén, đóng dấu, che, bảo vệ | Nén theo mức hoặc theo kích thước mục tiêu; watermark; đánh số trang; mật khẩu AES-256; che thông tin có kiểm chứng |
| F10 | OCR & rà soát | Tesseract Việt/Anh, tiền xử lý, rà soát hai pane, sửa tay, chạy lại theo vùng/trang, PDF tìm kiếm được, gói OCR offline |
| F11 | Trích bảng, đính kèm | Khoanh vùng, chỉnh lưới, gộp ô, định kiểu cột → XLSX/CSV; trích ảnh, tệp đính kèm, bookmark |
| F12 | Xem trước & kiểm định | Thumbnail, zoom, so sánh song song/chồng lớp/lật; cảnh báo theo trang (dự báo/sau xuất); kiểm định đầu ra |
| F13 | Hàng đợi, phục hồi, báo cáo | Job/task, worker song song, tạm dừng, hủy, thử lại, phục hồi sau khi tắt đột ngột, báo cáo CSV ẩn được đường dẫn |
| F14 | Lưu đích & tên | Lưu cạnh nguồn / một thư mục / dựng lại cây; mẫu tên; chuẩn hóa ký tự; xử lý trùng; ghi tạm rồi commit; manifest |
| F15 | Preset & quy trình | 6 preset mẫu, tạo/nhân bản/xuất/nhập/phiên bản, chuỗi nhiều bước có kiểm tương thích |
| F16 | PDF/A, EPUB, metadata | Tạo PDF/A và kiểm định báo cáo riêng; EPUB ↔ PDF/HTML/TXT/MD; xem/sửa/xóa metadata |
| F17 | Nền tảng & riêng tư | Worker độc lập có giới hạn thời gian/bộ nhớ/kích thước/trang; mã lỗi dễ hiểu; dọn cache; nâng cấp giữ dữ liệu |
| F18 | Tự động hóa & TAKI | Thư mục theo dõi; CLI JSON + mã thoát; gửi sang TAKI Office Việt / Image Batch / Knowledge OS (có gói thủ công) |

Ma trận đầy đủ tính năng → tuyến → màn hình → dữ liệu → nghiệm thu: [docs/MA_TRAN_TINH_NANG.md](docs/MA_TRAN_TINH_NANG.md).

## Cài đặt

### 1. Engine ngoài (cần mạng một lần)

| Engine | Dùng cho | Bắt buộc |
|---|---|---|
| LibreOffice | Office/ODF/RTF → PDF/DOCX, bảng tính, slide | Cho tuyến Office |
| Tesseract + gói `vie`, `eng` | OCR | Cho tuyến OCR |
| Pandoc | DOCX ↔ Markdown/HTML, EPUB | Cho tuyến văn bản/EPUB |
| Ghostscript | Nén mạnh, PDF/A | Cho PDF/A; nén có phương án dự phòng |
| veraPDF | Xác thực PDF/A độc lập | Tùy chọn |

```bash
./scripts/install_engines.sh
```

Trên Windows dùng `scripts/install_engines.ps1` (winget). Có thể chỉ đường dẫn engine bằng biến môi trường `TAKI_SOFFICE`,
`TAKI_TESSERACT`, `TAKI_GS`, `TAKI_PANDOC`, `TAKI_VERAPDF`. Gói OCR `.traineddata` cài offline được trong **Cài đặt → Gói OCR**
hoặc bằng `taki-converter ocr-pack install vie.traineddata`.

### 2. Ứng dụng

```bash
python -m venv .venv
```

```bash
source .venv/bin/activate
```

```bash
pip install -e ".[desktop]"
```

## Chạy

```bash
taki-converter
```

Lệnh này mở cửa sổ desktop (dùng pywebview; nếu chưa cài thì mở trình duyệt). Dịch vụ chỉ lắng nghe `127.0.0.1`, mọi API yêu cầu
token phiên và từ chối Host lạ.

```bash
taki-converter gui --browser
```

### CLI (dùng chung registry tuyến, preset và báo cáo với ứng dụng)

```bash
taki-converter routes --format docx
```

```bash
taki-converter convert ~/HoSo --to pdf --mode mirror --out ~/KetQua --json
```

```bash
taki-converter convert slide.pptx --op slides.to_png --opt slides=2-4 --opt width_px=1920 --out ./png
```

```bash
taki-converter convert scan.pdf --op ocr.to_pdf --then pdf.compress --then pdfa.create --out ./so-hoa
```

```bash
taki-converter convert ho-so --preset so-hoa --dry-run
```

```bash
PDF_PW='...' taki-converter convert khoa.pdf --to txt --password-env PDF_PW
```

Mã thoát: `0` thành công (kể cả có cảnh báo), `1` có tác vụ lỗi/bỏ qua, `2` lỗi cấu hình/tham số. Mật khẩu chỉ nhận qua
`--password-env`, `--password-stdin` hoặc `--ask-password`, không bao giờ qua tham số dòng lệnh.

## Kiểm thử

```bash
pip install -e ".[dev]"
```

```bash
python scripts/make_samples.py samples/demo
```

```bash
python -m pytest -q
```

`scripts/make_samples.py` sinh bộ **dữ liệu mẫu**, mọi tệp đều ghi rõ “DỮ LIỆU MẪU”. Bộ mẫu gồm thư mục nhiều cấp tên tiếng Việt,
tên chỉ khác hoa/thường, tệp hỏng, tệp sai đuôi, PDF khóa (mật khẩu `taki123`), PDF scan, PDF hỗn hợp, bảng có ô gộp, CSV dấu `;`,
JSON lồng, TXT mã hóa cp1258, HTML có script, TIFF nhiều trang và EPUB.

## Đóng gói

```bash
./scripts/build.sh
```

Trên Windows dùng `scripts\build.ps1`. Chi tiết, giới hạn và lưu ý giấy phép xem [docs/DONG_GOI.md](docs/DONG_GOI.md) và
[docs/GIAY_PHEP.md](docs/GIAY_PHEP.md). PyMuPDF và Ghostscript dùng giấy phép AGPL, nên mã nguồn TAKI CONVERTER cũng phát hành theo AGPL-3.0 (xem [LICENSE](LICENSE)).

## Tài liệu

- [docs/KIEN_TRUC.md](docs/KIEN_TRUC.md): kiến trúc, sơ đồ xử lý, hợp đồng dữ liệu
- [docs/MA_TRAN_TINH_NANG.md](docs/MA_TRAN_TINH_NANG.md): F01–F18 ánh xạ tuyến, màn hình, dữ liệu, điều kiện nền tảng, nghiệm thu
- [docs/MA_TRAN_NANG_LUC.md](docs/MA_TRAN_NANG_LUC.md): năng lực theo tuyến và hệ điều hành (sinh tự động)
- [docs/KET_QUA_KIEM_THU.md](docs/KET_QUA_KIEM_THU.md): kết quả AC01–AC18, những gì đã thử, chưa xác minh, còn thiếu
- [docs/HINH_ANH.md](docs/HINH_ANH.md): 67 ảnh chụp giao diện thật, mỗi màn hình D01–D56 và trạng thái
- [docs/ANH_XA_MAN_HINH.md](docs/ANH_XA_MAN_HINH.md): ánh xạ 72 ảnh thiết kế D01–D56 sang màn hình thật đã dựng theo thiết kế (thư viện ảnh trong app: `#/designs`)
- [examples/](examples/): cấu hình mẫu (preset, quy tắc thư mục theo dõi)

## Dữ liệu trên máy

| Hệ | Thư mục dữ liệu |
|---|---|
| Windows | `%APPDATA%\TAKI Converter` |
| macOS | `~/Library/Application Support/TAKI Converter` |
| Linux | `~/.local/share/taki-converter` |

Đổi vị trí bằng biến `TAKI_CONVERTER_HOME`. Thư mục gồm `taki.db` (job, preset, lịch sử, có migration), `settings.json`,
`sessions/` (phiên OCR: dữ liệu nhận dạng gốc và bản hiệu đính), `ocr-packs/`, `cache/` và `tmp/`.

## Giấy phép

GNU Affero General Public License phiên bản 3 (AGPL-3.0). Toàn văn ở [LICENSE](LICENSE); giấy phép của từng thành phần ở
[docs/GIAY_PHEP.md](docs/GIAY_PHEP.md).
