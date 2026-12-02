"""TAKI CONVERTER — chuyển đổi tài liệu hàng loạt, xử lý cục bộ (offline)."""
__version__ = "1.0.0"
APP_NAME = "TAKI CONVERTER"
SCHEMA_VERSION = 3

import warnings as _w

_w.filterwarnings("ignore", category=FutureWarning, module="fitz")
_w.filterwarnings("ignore", message=".*fitz.*deprecated.*")
