# Đóng gói bản desktop cho Windows. Yêu cầu: Python 3.10+, pip install -e ".[dev,desktop]"
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
python -m pytest -q
Set-Location packaging
pyinstaller --noconfirm taki-converter.spec
Write-Host "Bản build nằm trong packaging\dist\"
