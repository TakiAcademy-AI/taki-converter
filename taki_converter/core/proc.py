"""Tham số chung cho tiến trình con.

Trên Windows, bản đóng gói chạy dạng cửa sổ (không có console); mỗi lần gọi engine dòng lệnh (LibreOffice, Tesseract,
Ghostscript, Pandoc) hoặc worker sẽ bật lên một cửa sổ console đen nếu không đặt CREATE_NO_WINDOW.
"""
from __future__ import annotations

import os

NO_WINDOW: dict = {"creationflags": 0x08000000} if os.name == "nt" else {}
