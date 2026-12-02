# PyInstaller spec — đóng gói TAKI CONVERTER (một thư mục) cho macOS / Windows / Linux.
# Engine ngoài (LibreOffice, Tesseract, Pandoc, Ghostscript) KHÔNG được nhúng: cài riêng hoặc đặt đường dẫn
# qua biến môi trường TAKI_SOFFICE / TAKI_TESSERACT / TAKI_GS / TAKI_PANDOC. Xem docs/DONG_GOI.md.
import sys
from PyInstaller.utils.hooks import collect_submodules, collect_data_files

hidden = collect_submodules("taki_converter") + collect_submodules("uvicorn") + ["pdf2docx", "pdfplumber"]
datas = [("../taki_converter/ui/static", "taki_converter/ui/static")] + collect_data_files("pdf2docx")

a = Analysis(["../taki_converter/__main__.py"], pathex=[".."], datas=datas, hiddenimports=hidden,
             excludes=["tkinter", "matplotlib"], noarchive=False)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="taki-converter", console=sys.platform != "win32",
          icon=None)
coll = COLLECT(exe, a.binaries, a.datas, name="taki-converter")
if sys.platform == "darwin":
    app = BUNDLE(coll, name="TAKI Converter.app", bundle_identifier="vn.taki.converter",
                 info_plist={"CFBundleDisplayName": "TAKI Converter", "NSHighResolutionCapable": True})
