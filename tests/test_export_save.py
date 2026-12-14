"""BUG-1469: các nút xuất (báo cáo CSV, lịch sử, preset, nhật ký, log, gói Markdown) lưu tệp vào thư mục người dùng chọn
và trả lại đường dẫn — không dựa vào tải xuống của trình duyệt (cửa sổ ứng dụng không hỏi nơi lưu, không báo gì)."""
from pathlib import Path

from fastapi.testclient import TestClient


def _client():
    from taki_converter.server.app import TOKEN, create_app
    return TestClient(create_app(start_workers=False), raise_server_exceptions=False), {"X-Taki-Token": TOKEN}


def test_export_save_writes_into_chosen_folder(tmp_path):
    c, h = _client()
    csv = "Tên;Kết quả\r\nBáo cáo.pdf;Hoàn tất\r\n"
    r = c.post("/api/export/save", headers=h, json={"dir": str(tmp_path), "name": "lich-su-taki-converter.csv", "text": csv})
    assert r.status_code == 200
    p = Path(r.json()["path"])
    assert p.parent == tmp_path and p.read_bytes().decode("utf-8") == csv
    r2 = c.post("/api/export/save", headers=h, json={"dir": str(tmp_path), "name": "lich-su-taki-converter.csv", "text": "x"})
    assert Path(r2.json()["path"]) != p and p.read_bytes().decode("utf-8") == csv          # không ghi đè tệp đã có
    r3 = c.post("/api/export/save", headers=h, json={"dir": str(tmp_path), "name": "../../thoat:ra.json", "text": "{}"})
    assert Path(r3.json()["path"]).parent == tmp_path                           # tên tệp không thoát khỏi thư mục chọn
    bad = c.post("/api/export/save", headers=h, json={"dir": str(tmp_path / "khong-co"), "name": "a.txt", "text": "x"})
    assert bad.status_code == 400 and "không tồn tại" in bad.json()["detail"]
    assert c.post("/api/export/save", json={"dir": str(tmp_path), "name": "a.txt", "text": "x"}).status_code in (401, 403)


def test_markdown_package_saved_where_user_chose(tmp_path):
    from taki_converter.core import integrations
    md = tmp_path / "Ghi chú.md"
    md.write_text("# Ghi chú\n", "utf-8")
    dest = tmp_path / "goi"
    dest.mkdir()
    r = integrations.send("knowledge_os", [str(md)], str(dest))
    assert r["mode"] == "package" and Path(r["path"]).parent == dest and Path(r["path"]).is_file()
    assert str(dest) in r["message"]
