"""Khởi chạy ứng dụng desktop: dịch vụ cục bộ 127.0.0.1 + cửa sổ (pywebview nếu có, không thì trình duyệt)."""
from __future__ import annotations

import socket
import sys
import threading
import time
import urllib.request
import webbrowser


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def run_desktop(port: int = 0, open_window: bool = True, browser: bool = False) -> int:
    import uvicorn
    from . import APP_NAME
    from .server.app import create_app
    port = port or _free_port()
    app = create_app()
    cfg = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning", access_log=False)
    server = uvicorn.Server(cfg)
    th = threading.Thread(target=server.run, daemon=True)
    th.start()
    base = f"http://127.0.0.1:{port}/"
    for _ in range(100):
        try:
            urllib.request.urlopen(base, timeout=0.5)
            break
        except OSError:
            time.sleep(0.1)
    print(f"{APP_NAME} đang chạy tại {base}", file=sys.stderr)
    if open_window and not browser:
        try:
            import webview  # pywebview (tùy chọn: pip install taki-converter[desktop])
            # Mặc định pywebview chặn tải xuống: các nút “Xuất nhật ký”, “Xuất báo cáo”… (tải blob) sẽ không làm gì.
            # Bật lên thì pywebview hỏi nơi lưu bằng hộp thoại của hệ điều hành.
            webview.settings["ALLOW_DOWNLOADS"] = True
            webview.create_window(APP_NAME, base, width=1440, height=900, min_size=(900, 600))
            webview.start()
            server.should_exit = True
            return 0
        except Exception as e:  # thiếu pywebview, thiếu WebView2/WebKit… → mở bằng trình duyệt mặc định
            print(f"Không mở được cửa sổ riêng ({type(e).__name__}: {e}); dùng trình duyệt.", file=sys.stderr)
    if open_window:
        webbrowser.open(base)
    try:
        while th.is_alive():
            time.sleep(0.5)
    except KeyboardInterrupt:
        server.should_exit = True
    return 0
