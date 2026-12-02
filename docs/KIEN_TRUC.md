# Kiến trúc TAKI CONVERTER

## Lựa chọn stack

Repo khởi đầu trống. Stack được chọn theo năng lực engine tài liệu mạnh nhất có thể chạy offline trên cả ba hệ:

| Lớp | Công nghệ | Lý do |
|---|---|---|
| UI desktop | HTML/CSS/JS thuần, hiển thị trong cửa sổ pywebview (dự phòng: trình duyệt) | Không cần bước build; chạy giống nhau trên 3 hệ; hỗ trợ DPI, sáng/tối và phím tắt |
| Dịch vụ cục bộ | FastAPI + Uvicorn, chỉ nghe `127.0.0.1`, token phiên, kiểm Host | Tách UI khỏi xử lý; CLI dùng chung lõi |
| Registry tuyến | `core/capability.py` | Một nguồn duy nhất cho UI, CLI, preset và kiểm tương thích |
| Worker | Tiến trình con riêng cho từng task (`taki_converter.worker`), giao tiếp bằng JSON lines | Cô lập lỗi parser; giới hạn thời gian và bộ nhớ; lỗi một task không chặn task khác |
| Engine | LibreOffice (headless, hồ sơ riêng mỗi lần chạy), PyMuPDF, pdfplumber, pdf2docx, Pandoc, Tesseract, Ghostscript, openpyxl, python-docx, python-pptx, Pillow | Chất lượng cao nhất trong nhóm chạy offline; xem giấy phép tại `GIAY_PHEP.md` |
| Lưu trữ | SQLite (WAL) có migration theo phiên bản schema | Job, task, sự kiện, preset (có phiên bản), quy tắc theo dõi |

## Sơ đồ xử lý

```mermaid
flowchart LR
  UI[UI desktop<br/>ui/static] -- REST + token --> API[server/app.py]
  CLI[cli.py] --> JM
  API --> JM[JobManager<br/>core/jobs.py]
  API --> REG[Registry tuyến<br/>core/capability.py]
  JM -- plan / preflight --> FS[formats · naming · fsutil]
  JM -- task JSON --> W1[[Worker tiến trình con]]
  W1 --> CONV[converters/*<br/>office · text · sheets · images · pdf_* · ocr · tables · pdfa · epub · auto]
  CONV --> ENG[(LibreOffice · Tesseract · Pandoc · Ghostscript · PyMuPDF…)]
  W1 -- outputs trong .taki-tmp --> V[Kiểm định<br/>core/verify.py]
  V --> C[Commit nguyên tử<br/>os.replace + manifest]
  JM <--> DB[(SQLite<br/>core/store.py)]
  WATCH[core/watch.py] --> JM
```

## Vòng đời một task

1. **Lập kế hoạch** (`jobs.plan`): kiểm nguồn theo định dạng thực (`formats.inspect_file`), áp cấu hình cả lô, theo nhóm hoặc
   riêng tệp, kiểm tương thích chuỗi bước, tính đích cuối (mẫu tên, chuẩn hóa, trùng tên không phân biệt hoa/thường), kiểm quyền
   ghi, dung lượng, chặn đích trùng tệp nguồn vật lý và dự báo thay font. Cấu hình được **đóng băng** vào job.
2. **Chạy**: dispatcher lấy task `queued` theo số worker. Mỗi task chạy trong tiến trình con, ghi vào `.taki-tmp-<task>-xxxx` nằm
   **cùng filesystem với đích**. Mỗi task có thư mục tạm riêng nên các job chạy đồng thời không đụng nhau.
3. **Tiến độ**: worker gửi `progress` theo trang/sheet/slide. Khi engine chưa báo được tiến độ, UI hiển thị “đang chờ engine”
   thay cho phần trăm.
4. **Kiểm định**: mở lại tệp, kiểm loại thực, đếm số đơn vị, render trang đầu, kiểm lớp chữ khi cần. Tệp không đạt thì task bị
   đánh lỗi, không tính là hoàn tất.
5. **Commit**: ghi kế hoạch commit kèm sha256 vào DB (`status=committing`), rồi `os.replace` từng tệp, rồi `status=done|warning`.
   Đầu ra nhiều tệp có `manifest.taki.json`.
6. **Phục hồi** (`JobManager.recover`): task đang `running/verifying` thì xóa thư mục tạm và chạy lại. Task đang `committing` thì
   đối chiếu sha256 để hoàn tất commit, không tạo bản trùng. Task đã `done` được giữ nguyên.

## Hợp đồng dữ liệu

| Thực thể | Lưu ở | Trường chính |
|---|---|---|
| Capability | `capability.OPS` + `op_status()` | `id`, `sources`, `target`, `engines`/`optional_engines` (kèm phiên bản), `platform`, `options`, `status` (ready / needs_component / unverified / unavailable), `fidelity`, `validation` |
| Input | kết quả `inspect_file` + `scan_inputs` | `path`, `root`, `rel`, fingerprint, `format` thực, `ext_format`, `units` (trang/sheet/slide), `status`, `issues`, `pdf.signed` |
| Job | bảng `jobs` | `schema_version`, `config` đóng băng (pipelines, output, per_file, per_group, error_policy, max_retries), `source` (ui/cli/watch), `preset_id`, `paused` |
| Task / Output | bảng `tasks` | `inputs`, `input_meta` (steps, route, reasons, checks, predicted), `attempt`, `status`, `planned`, `committed` (tmp→final+sha256), `outputs` (kèm `verification`), `warnings` theo trang, `error_code/message/hint` |
| OCR | `sessions/<id>.json` | nguồn, ngôn ngữ, dpi, từng trang: transform, dòng (`bbox`, `text`, `conf`, `corrected`, `flagged`), từ |
| Bảng | grid JSON | `source_file`, `page`, `region`, `source` (text/ocr), `words`, `cols`, `rows`, `merges`, `edits`, `col_types`, `flags` |
| Sự kiện | bảng `events` | `job_id`, `task_id`, `ts`, `phase`, `level`, `message`, `action` (hướng khắc phục) |

Mật khẩu chỉ nằm trong bộ nhớ của tiến trình (`JobManager.passwords`) và trong JSON stdin gửi cho worker. Mật khẩu không được ghi
vào DB, preset, lịch sử, báo cáo hay log. Có test kiểm điều này (`test_ac03`).

## Bảo mật cục bộ

- API chỉ nghe `127.0.0.1`, yêu cầu token sinh ngẫu nhiên mỗi lần chạy (chèn vào trang) và từ chối Host khác `localhost`/`127.0.0.1`
  (chống DNS rebinding).
- HTML nhập vào được làm sạch: bỏ script, iframe, handler `on*` và tài nguyên mạng, sau đó mới đưa cho Pandoc/LibreOffice. Khi xem
  trước, HTML hiển thị dạng chữ thuần. Endpoint trả tệp gắn CSP `sandbox`.
- Khi xuất bảng tính, ô trông như công thức (`= + - @`) mặc định giữ dạng chữ. Người dùng có thể chọn xuất thô có chủ đích.
- Worker kiểm giới hạn kích thước, số trang, tỷ lệ giải nén zip (chống zip bomb) và độ sâu cấu trúc. Trên POSIX, worker còn đặt
  `RLIMIT_AS`.

## Mã lỗi chính

`E_ENGINE_MISSING`, `E_PASSWORD`, `E_CORRUPT`, `E_CONVERT`, `E_TIMEOUT`, `E_LIMIT_SIZE`, `E_LIMIT_PAGES`, `E_LIMIT_ZIP`, `E_VERIFY`,
`E_WRITE`, `E_PREFLIGHT`, `E_PIPELINE`, `E_REDACT_VERIFY`, `E_PDFA_CREATE`, `E_DRM`, `E_OCR_LANG`, `E_NO_TABLE`, `E_MEMORY`,
`E_WORKER`. Mỗi lỗi kèm `hint` (hướng khắc phục) và hiển thị trong hàng đợi.
