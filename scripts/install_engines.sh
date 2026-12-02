#!/usr/bin/env bash
# Cài engine ngoài (cần mạng một lần; sau đó ứng dụng chạy offline).
set -euo pipefail
case "$(uname -s)" in
  Linux)
    sudo apt-get update
    sudo apt-get install -y libreoffice-core libreoffice-writer libreoffice-calc libreoffice-impress \
      tesseract-ocr tesseract-ocr-vie tesseract-ocr-eng pandoc ghostscript qpdf fonts-dejavu ;;
  Darwin)
    brew install --cask libreoffice
    brew install tesseract tesseract-lang pandoc ghostscript qpdf ;;
  *) echo "Windows: chạy scripts/install_engines.ps1"; exit 1 ;;
esac
