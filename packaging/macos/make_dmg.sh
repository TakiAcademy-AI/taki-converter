#!/usr/bin/env bash
# Tạo tệp .dmg từ "TAKI Converter.app" (chạy trên macOS sau khi pyinstaller build xong).
#
#   packaging/macos/make_dmg.sh <thư-mục-dist> <phiên-bản> <kiến-trúc> <thư-mục-ra>
#
# Bản chưa ký số Apple Developer ID: lần đầu mở cần chuột phải → Mở (xem docs/DONG_GOI.md).
set -euo pipefail
DIST="$1"; VER="$2"; ARCH="$3"; OUT="$4"
APP="$DIST/TAKI Converter.app"
[ -d "$APP" ] || { echo "Không thấy $APP" >&2; exit 1; }
# Ký ad-hoc để macOS Apple Silicon chịu chạy mã đã đóng gói (không thay cho chữ ký Developer ID).
codesign --force --deep --sign - "$APP"
STAGE="$(mktemp -d)"
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
cat > "$STAGE/Đọc trước khi cài.txt" <<'TXT'
TAKI Converter — cài đặt trên macOS

1. Kéo "TAKI Converter" vào thư mục Applications.
2. Lần đầu mở: chuột phải (hoặc Control + bấm) vào ứng dụng → Mở → Mở.
   Bản này chưa ký số bằng Apple Developer ID nên macOS sẽ hỏi xác nhận một lần.
   Nếu macOS báo "đã hỏng": mở Terminal và chạy
       xattr -dr com.apple.quarantine "/Applications/TAKI Converter.app"
3. Cài engine (một lần, cần mạng): LibreOffice, Tesseract (kèm tiếng Việt), Pandoc, Ghostscript, ví dụ
       brew install tesseract tesseract-lang pandoc ghostscript && brew install --cask libreoffice
   Ứng dụng có màn hình "Kiểm tra thành phần" cho biết còn thiếu gì.
4. Dùng dòng lệnh:
       "/Applications/TAKI Converter.app/Contents/MacOS/taki-converter" --help
TXT
mkdir -p "$OUT"
DMG="$OUT/TAKI-Converter-$VER-macOS-$ARCH.dmg"
rm -f "$DMG"
hdiutil create -volname "TAKI Converter $VER" -srcfolder "$STAGE" -fs HFS+ -format UDZO -ov "$DMG"
rm -rf "$STAGE"
echo "$DMG"
