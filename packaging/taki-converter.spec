# PyInstaller spec — đóng gói TAKI CONVERTER (một thư mục) cho macOS / Windows / Linux.
#
#   cd packaging && pyinstaller --noconfirm taki-converter.spec
#
# Kết quả trong packaging/dist/:
#   Windows : taki-converter/  gồm "TAKI Converter.exe" (ứng dụng, không console) và "taki-converter.exe" (CLI)
#   macOS   : "TAKI Converter.app" (CLI nằm ở Contents/MacOS/taki-converter)
#   Linux   : taki-converter/taki-converter
#
# Engine ngoài (LibreOffice, Tesseract, Pandoc, Ghostscript) KHÔNG được nhúng: cài riêng hoặc đặt đường dẫn
# qua biến môi trường TAKI_SOFFICE / TAKI_TESSERACT / TAKI_GS / TAKI_PANDOC. Xem docs/DONG_GOI.md.
import os
import sys

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

ROOT = os.path.abspath(os.path.join(SPECPATH, ".."))  # noqa: F821  (SPECPATH do PyInstaller cung cấp)
ICONS = os.path.join(SPECPATH, "icons")  # noqa: F821
VERSION = "1.0.0"
for line in open(os.path.join(ROOT, "taki_converter", "__init__.py"), encoding="utf-8"):
    if line.startswith("__version__"):
        VERSION = line.split("=", 1)[1].strip().strip("\"'")

hidden = collect_submodules("taki_converter") + collect_submodules("uvicorn") + ["pdf2docx", "pdfplumber"]
# Giao diện: chép tệp trong ui/static, BỎ ui/static/designs (bộ ảnh thiết kế nội bộ, không phát hành — BUG-1475)
_static = os.path.join(ROOT, "taki_converter", "ui", "static")
datas = [(os.path.join(_static, f), os.path.join("taki_converter", "ui", "static")) for f in sorted(os.listdir(_static))
         if os.path.isfile(os.path.join(_static, f))]
datas += collect_data_files("pdf2docx")
# python-pptx / python-docx đọc template qua đường dẫn kiểu "pptx/oxml/../templates/notesMaster.xml" (BUG-1444):
# - tự gom template, không dựa vào hook của pyinstaller-hooks-contrib (hook-pptx chỉ có từ bản 2024.4);
# - gom thêm tệp .py ra đĩa ("pyz+py") để các thư mục pptx/oxml, docx/parts... tồn tại thật — nếu chỉ nằm trong
#   PYZ thì Linux/macOS không mở được đường dẫn có ".." đi qua thư mục không có.
datas += collect_data_files("pptx") + collect_data_files("docx")
MODULE_MODES = {"pptx": "pyz+py", "docx": "pyz+py"}
try:
    datas += collect_data_files("webview")
    hidden += collect_submodules("webview")
except Exception:  # pywebview là tùy chọn; không có thì app mở bằng trình duyệt
    pass

a = Analysis([os.path.join(ROOT, "taki_converter", "__main__.py")], pathex=[ROOT], datas=datas, hiddenimports=hidden,
             excludes=["tkinter", "matplotlib", "pytest", "IPython"], noarchive=False,
             module_collection_mode=MODULE_MODES)
pyz = PYZ(a.pure)

WIN = sys.platform == "win32"
MAC = sys.platform == "darwin"
icon = os.path.join(ICONS, "taki.ico" if WIN else "taki.icns")

exes = []
if WIN:
    # Ứng dụng dạng cửa sổ: không bật console; worker chạy lại chính tệp này với --worker.
    exes.append(EXE(pyz, a.scripts, [], exclude_binaries=True, name="TAKI Converter", console=False, icon=icon))
    # CLI cho dòng lệnh và tự động hóa (D54).
    exes.append(EXE(pyz, a.scripts, [], exclude_binaries=True, name="taki-converter", console=True, icon=icon))
else:
    exes.append(EXE(pyz, a.scripts, [], exclude_binaries=True, name="taki-converter", console=not MAC,
                    icon=icon if MAC else None, argv_emulation=False))

coll = COLLECT(*exes, a.binaries, a.datas, name="taki-converter")

if MAC:
    app = BUNDLE(coll, name="TAKI Converter.app", icon=icon, bundle_identifier="vn.taki.converter", version=VERSION,
                 info_plist={"CFBundleDisplayName": "TAKI Converter", "CFBundleName": "TAKI Converter",
                             "CFBundleShortVersionString": VERSION, "CFBundleVersion": VERSION,
                             "NSHighResolutionCapable": True, "LSMinimumSystemVersion": "11.0",
                             "NSHumanReadableCopyright": "TAKI CONVERTER — xử lý tài liệu offline"})
