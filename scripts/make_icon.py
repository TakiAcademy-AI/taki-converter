"""Sinh biểu tượng ứng dụng (PNG, ICO cho Windows, ICNS cho macOS) từ logo trong giao diện.

    python scripts/make_icon.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / "packaging" / "icons"
BRAND = (36, 86, 214)


def draw(size: int = 1024) -> Image.Image:
    """Hai trang tài liệu chồng nhau (nguồn → đích) trên nền xanh thương hiệu; vẽ ở 4× rồi thu nhỏ cho mịn cạnh."""
    k = 4
    S = size * k
    u = S / 100                                      # lưới 100 đơn vị
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([4 * u, 4 * u, 96 * u, 96 * u], radius=22 * u, fill=BRAND)
    white = (255, 255, 255)
    d.rounded_rectangle([24 * u, 20 * u, 58 * u, 64 * u], radius=5 * u, outline=white, width=round(5.5 * u))
    d.rounded_rectangle([40 * u, 36 * u, 76 * u, 82 * u], radius=5 * u, fill=white)
    for y in (48, 57, 66):
        d.rounded_rectangle([48 * u, y * u, (68 if y != 66 else 60) * u, (y + 4) * u], radius=2 * u, fill=BRAND)
    return im.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    big = draw(1024)
    big.save(OUT / "taki.png")
    big.save(OUT / "taki.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    big.save(OUT / "taki.icns")
    print("Đã ghi", OUT)


if __name__ == "__main__":
    main()
