# Đóng gói & phát hành

## Bản Python (khuyến nghị cho nội bộ)

```bash
pip install -e ".[desktop]"
```

```bash
taki-converter
```

## Bộ cài Windows và macOS (GitHub Actions)

Workflow `.github/workflows/release.yml` build trên máy Windows và macOS thật của GitHub:

| Tệp | Hệ | Ghi chú |
|---|---|---|
| `TAKI-Converter-<ver>-Windows-x64-Setup.exe` | Windows 10/11 64-bit | Bộ cài Inno Setup; mặc định cài cho người dùng hiện tại (không cần quyền admin), có lối tắt Start menu, màn hình, *Cài engine*, tùy chọn thêm CLI vào PATH |
| `TAKI-Converter-<ver>-Windows-x64-portable.zip` | Windows 10/11 64-bit | Giải nén rồi chạy `TAKI Converter.exe` |
| `TAKI-Converter-<ver>-macOS-arm64.dmg` | macOS 11+ Apple Silicon | Kéo vào Applications |
| `TAKI-Converter-<ver>-macOS-x86_64.dmg` | macOS 11+ Intel | Kéo vào Applications |

Phát hành bản mới: tăng `__version__` trong `taki_converter/__init__.py` và `version` trong `pyproject.toml`, đẩy lên `main`,
rồi tạo tag `v<phiên bản>` bằng một trong hai cách:

- Trên máy: `git tag v1.0.1` rồi `git push origin v1.0.1`.
- Trên web GitHub: **Releases → Draft a new release → Choose a tag → gõ `v1.0.1` → Create new tag → Publish release**.
  Workflow sẽ tải tệp cài vào Release vừa tạo.

Workflow build, kiểm khói (chạy `--version`, `doctor`, chuyển CSV → XLSX có tên tiếng Việt qua worker đóng gói, mở dịch vụ
giao diện, cài im lặng rồi gỡ trên Windows, mount .dmg trên macOS) rồi tạo GitHub Release kèm bốn tệp trên. Chạy tay ở tab
Actions (*Run workflow*) thì chỉ build và lưu tệp ở mục Artifacts.

Trong bản đóng gói:

- Windows có hai tệp thực thi: `TAKI Converter.exe` (ứng dụng, không bật console) và `taki-converter.exe` (CLI). Các engine và
  worker được gọi với `CREATE_NO_WINDOW` nên không nháy cửa sổ đen; luồng vào/ra luôn UTF-8 để giữ tên tệp tiếng Việt.
- macOS: CLI nằm ở `TAKI Converter.app/Contents/MacOS/taki-converter`.
- Cửa sổ ứng dụng dùng pywebview (WebView2 trên Windows, WebKit trên macOS); nếu không mở được, app tự mở bằng trình duyệt.
- Dữ liệu người dùng (preset, lịch sử, cài đặt) nằm ngoài thư mục cài nên được giữ khi nâng cấp hoặc gỡ.

### Chưa ký số

Bộ cài chưa ký bằng chứng thư Authenticode (Windows) hay Apple Developer ID (macOS):

- Windows SmartScreen có thể hiện “Windows protected your PC” → **More info** → **Run anyway**.
- macOS: lần đầu mở bấm chuột phải vào app → **Mở** → **Mở**. Nếu báo “đã hỏng”, chạy
  `xattr -dr com.apple.quarantine "/Applications/TAKI Converter.app"`.

Muốn bỏ cảnh báo cần mua chứng thư và thêm bước ký (signtool / `codesign` + notarize) vào workflow.

## Build thủ công bằng PyInstaller

```bash
pip install -e ".[dev,desktop]"
```

```bash
./scripts/build.sh
```

Trên Windows dùng `scripts\build.ps1`, sau đó có thể tạo bộ cài bằng Inno Setup 6:
`iscc packaging\windows\taki-converter.iss`. Trên macOS tạo .dmg bằng `packaging/macos/make_dmg.sh`. Biểu tượng sinh bằng
`python scripts/make_icon.py`.

## Engine ngoài

Bộ cài không nhúng LibreOffice, Tesseract, Pandoc hay Ghostscript (xem `GIAY_PHEP.md`). Có hai cách cung cấp:

1. Cài engine bằng `scripts/install_engines.sh` hoặc `scripts/install_engines.ps1` (cần mạng một lần).
2. Phân phối kèm thư mục engine và đặt biến môi trường `TAKI_SOFFICE`, `TAKI_TESSERACT`, `TAKI_GS`, `TAKI_PANDOC`. Gói OCR
   `.traineddata` cài offline trong **Cài đặt → Gói OCR**.

## Nâng cấp

`taki.db` có migration theo `schema_version` (`core/store.py: MIGRATIONS`), nên nâng cấp giữ nguyên preset, lịch sử và cài đặt. Có
test kiểm điều này (`test_ac18_upgrade_keeps_presets_and_history`). Preset mẫu chỉ được thêm khi chưa có, không ghi đè bản người
dùng đã sửa.
