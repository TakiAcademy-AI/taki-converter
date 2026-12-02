"""Sinh bộ dữ liệu MẪU để chạy thử/kiểm thử. Tất cả nội dung là dữ liệu minh họa, không phải dữ liệu thật."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from taki_converter.demo import main  # noqa: E402

if __name__ == "__main__":
    out = main(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "samples" / "demo")
    print(f"Đã tạo dữ liệu mẫu tại {out}")
