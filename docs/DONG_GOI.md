# Đóng gói & phát hành

## Bản Python (khuyến nghị cho nội bộ)

```bash
pip install -e ".[desktop]"
```

```bash
taki-converter
```

## Bản desktop bằng PyInstaller

```bash
pip install -e ".[dev,desktop]"
```

```bash
./scripts/build.sh
```

Trên Windows dùng `scripts\build.ps1`. Kết quả nằm trong `packaging/dist/taki-converter/`; trên macOS có thêm `TAKI Converter.app`.
Bản đóng gói chạy worker bằng chính tệp thực thi (`taki-converter --worker`).

Bản đóng gói **chưa được build và kiểm thử** trong lần bàn giao này. Spec và script đã có sẵn; cần chạy trên từng hệ đích, sau đó
kiểm theo AC18 (cài sạch, nâng cấp giữ preset/lịch sử, Unicode, DPI, offline, mở thư mục, CLI).

## Engine ngoài

Bộ cài không nhúng LibreOffice, Tesseract, Pandoc hay Ghostscript (xem `GIAY_PHEP.md`). Có hai cách cung cấp:

1. Cài engine bằng `scripts/install_engines.sh` hoặc `scripts/install_engines.ps1` (cần mạng một lần).
2. Phân phối kèm thư mục engine và đặt biến môi trường `TAKI_SOFFICE`, `TAKI_TESSERACT`, `TAKI_GS`, `TAKI_PANDOC`. Gói OCR
   `.traineddata` cài offline trong **Cài đặt → Gói OCR**.

## Nâng cấp

`taki.db` có migration theo `schema_version` (`core/store.py: MIGRATIONS`), nên nâng cấp giữ nguyên preset, lịch sử và cài đặt. Có
test kiểm điều này (`test_ac18_upgrade_keeps_presets_and_history`). Preset mẫu chỉ được thêm khi chưa có, không ghi đè bản người
dùng đã sửa.
