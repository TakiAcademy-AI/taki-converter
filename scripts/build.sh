#!/usr/bin/env bash
# Đóng gói bản desktop (macOS/Linux). Yêu cầu: Python 3.10+, pip install -e ".[dev,desktop]"
set -euo pipefail
cd "$(dirname "$0")/.."
python -m pytest -q
cd packaging && pyinstaller --noconfirm taki-converter.spec
echo "Bản build nằm trong packaging/dist/"
