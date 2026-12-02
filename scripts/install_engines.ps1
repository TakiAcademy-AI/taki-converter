# Cài engine ngoài trên Windows bằng winget (cần mạng một lần).
winget install --id TheDocumentFoundation.LibreOffice -e
winget install --id UB-Mannheim.TesseractOCR -e
winget install --id JohnMacFarlane.Pandoc -e
winget install --id ArtifexSoftware.GhostScript -e
Write-Host "Tesseract: chọn thêm gói Vietnamese khi cài, hoặc cài tệp vie.traineddata trong Cài đặt → Gói OCR."
Read-Host "Xong. Nhấn Enter để đóng"
