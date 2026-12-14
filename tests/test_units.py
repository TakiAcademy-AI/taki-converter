"""Kiểm thử đơn vị: đặt tên, khoảng trang, nhận định dạng, dữ liệu."""
import json

import pytest

from taki_converter.converters.base import ConvertError, parse_pages
from taki_converter.converters.sheets import flatten, infer_column_types, parse_number
from taki_converter.core.formats import inspect_file, sniff
from taki_converter.core.naming import render_template, sanitize_component, unique_path


def test_parse_pages():
    assert parse_pages("1-3,5", 10) == [0, 1, 2, 4]
    assert parse_pages("", 3) == [0, 1, 2]
    assert parse_pages("odd", 5) == [0, 2, 4]
    assert parse_pages("8-", 9) == [7, 8]
    with pytest.raises(ConvertError):
        parse_pages("12", 3)


def test_template_and_sanitize():
    assert render_template("{name}_{index:03}.{format}", name="Báo cáo", fmt="pdf", index=7) == "Báo cáo_007.pdf"
    n, notes = sanitize_component('a<b>:c?.pdf')
    assert n == "a_b__c_.pdf" and notes
    n, _ = sanitize_component("Tài liệu.pdf", ascii_only=True)
    assert n == "Tai lieu.pdf"
    n, _ = sanitize_component("CON.pdf")
    assert n.startswith("_")


def test_unique_path_case_insensitive(tmp_path):
    (tmp_path / "Báo Cáo.pdf").write_text("x")
    p = unique_path(tmp_path / "báo cáo.pdf")
    assert p.name == "báo cáo (1).pdf"


def test_sniff_and_mismatch(samples):
    assert sniff(samples / "Sai đuôi.docx") == "pdf"
    r = inspect_file(samples / "Sai đuôi.docx")
    assert r["status"] == "mismatch"
    assert inspect_file(samples / "Tệp hỏng.docx")["status"] == "corrupt"
    assert inspect_file(samples / "Tài liệu khóa (mk taki123).pdf")["status"] == "needs_password"
    assert inspect_file(samples / "Tài liệu khóa (mk taki123).pdf", "taki123")["status"] == "ok"


def test_flatten_and_types():
    f = flatten({"a": {"b": 1}, "t": ["x", "y"]}, array_mode="join")
    assert f == {"a.b": 1, "t": "x; y"}
    types = infer_column_types([["Mã", "Tiền", "Ngày"], ["00123", "1.234,5", "01/02/2026"]], "vi")
    assert types == ["code", "number", "date"]
    assert parse_number("1.234.567,5", "vi") == 1234567.5


def test_html_sanitize():
    from taki_converter.converters.base import Ctx
    from taki_converter.converters.text import sanitize_html
    ctx = Ctx()
    out = sanitize_html("<p onclick='x()'>a</p><script>alert(1)</script><img src='http://e.com/a.png'>", __import__("pathlib").Path("."), True, ctx)
    assert "<script" not in out and "onclick" not in out and "src=\"http" not in out and "<img" not in out


def test_office_preview_concurrent_requests(samples):
    """Nhiều yêu cầu thumbnail cùng lúc cho một tệp Office không được làm hỏng lẫn nhau (lỗi 422 trước đây)."""
    from concurrent.futures import ThreadPoolExecutor

    from taki_converter.converters import previews
    from taki_converter.core.engines import soffice_path
    if not soffice_path():
        pytest.skip("Chưa có LibreOffice")
    src = next(p for p in samples.rglob("*.pptx"))
    with ThreadPoolExecutor(4) as ex:
        res = list(ex.map(lambda i: previews.thumb(src, page=i % 3 + 1, width=200), range(6)))
    assert all(r[:8] == b"\x89PNG\r\n\x1a\n" for r in res)
    assert not list((previews.app_data_dir() / "cache" / "preview").glob("w-*"))


def _read_spec():
    """Chạy packaging/taki-converter.spec với Analysis/EXE/... giả để đọc cấu hình đóng gói, không build thật."""
    import os
    import pathlib

    pytest.importorskip("PyInstaller")
    spec = pathlib.Path(__file__).resolve().parents[1] / "packaging" / "taki-converter.spec"
    seen = {}

    class Analysis:
        def __init__(self, *a, **kw):
            seen.update(kw)
            self.pure = self.scripts = self.binaries = self.datas = []

    stub = lambda *a, **kw: None  # noqa: E731
    g = {"__file__": str(spec), "SPECPATH": str(spec.parent), "Analysis": Analysis, "PYZ": stub, "EXE": stub,
         "COLLECT": stub, "BUNDLE": stub}
    exec(compile(spec.read_text("utf-8"), str(spec), "exec"), g)
    return seen, {(os.path.basename(src), dest.replace(os.sep, "/")) for src, dest in seen["datas"]}


def test_spec_bundles_office_templates():
    """BUG-1444: bản đóng gói thiếu template python-pptx nên “Dùng tệp demo” lỗi 500 khi tạo tệp PowerPoint.

    python-pptx / python-docx mở template qua đường dẫn kiểu ``pptx/oxml/../templates/notesMaster.xml``: cần có
    tệp template VÀ thư mục ``pptx/oxml`` thật trên đĩa (Linux/macOS không bỏ qua ``..`` của thư mục không tồn tại).
    """
    kw, datas = _read_spec()
    for need in [("notesMaster.xml", "pptx/templates"), ("default.pptx", "pptx/templates"),
                 ("default.docx", "docx/templates"), ("default-styles.xml", "docx/templates"),
                 ("default-header.xml", "docx/templates")]:
        assert need in datas, need
    modes = kw.get("module_collection_mode") or {}
    for pkg in ("pptx", "docx"):
        assert "py" in modes.get(pkg, ""), f"{pkg}: cần gom cả tệp .py để thư mục gói có trên đĩa"


def test_api_demo_error_is_readable(isolated_home, monkeypatch):
    """BUG-1444: tạo tệp demo lỗi thì trả lỗi rõ (JSON có detail/hint) thay vì 500 “Internal Server Error”."""
    from fastapi.testclient import TestClient

    from taki_converter import demo
    from taki_converter.server.app import TOKEN, create_app

    def boom(p):
        raise FileNotFoundError(2, "No such file or directory", "pptx/oxml/../templates/notesMaster.xml")
    monkeypatch.setattr(demo, "pptx", boom)
    c = TestClient(create_app(start_workers=False), raise_server_exceptions=False)
    r = c.post("/api/demo", headers={"X-Taki-Token": TOKEN})
    assert r.status_code == 422
    body = r.json()
    assert "demo" in body["detail"] and "notesMaster.xml" in body["hint"]
    assert not (isolated_home / "demo").exists()  # không để lại bộ tệp mẫu tạo dở


def _encode_cp1258(text: str) -> bytes:
    """Mã hoá như Windows: chữ không có sẵn trong cp1258 → chữ gốc có sẵn + dấu thanh kết hợp (vd ễ = ê + 0xDE)."""
    import unicodedata
    out = b""
    for ch in text:
        try:
            out += ch.encode("cp1258")
        except UnicodeEncodeError:
            d = unicodedata.normalize("NFD", ch)
            out += unicodedata.normalize("NFC", d[:-1]).encode("cp1258") + d[-1].encode("cp1258")
    return out


def test_cp1258_csv_to_xlsx_is_nfc(tmp_path):
    """BUG-1479: CSV Windows-1258 → XLSX phải ra chữ dựng sẵn (NFC), tìm/lọc theo tên gõ bình thường khớp được."""
    import unicodedata

    import openpyxl

    from conftest import run_op
    from taki_converter.core.formats import read_text_any
    name = "Nguyễn Văn Thử"
    src = tmp_path / "Khách hàng Windows-1258.csv"
    src.write_bytes(_encode_cp1258(f"Mã;Họ tên;Địa chỉ\n001;{name};Hồ Chí Minh\n"))
    text, enc = read_text_any(src)
    assert enc in ("cp1258", "windows-1258") and unicodedata.is_normalized("NFC", text) and name in text
    text, _ = read_text_any(src, "cp1258")
    assert unicodedata.is_normalized("NFC", text)
    r = run_op("data.to_xlsx", [src], tmp_path / "o")
    ws = openpyxl.load_workbook(r["outputs"][0]["path"]).worksheets[0]
    values = [c.value for row in ws.iter_rows() for c in row if isinstance(c.value, str)]
    assert name in values and "Hồ Chí Minh" in values
    assert all(unicodedata.is_normalized("NFC", v) for v in values)
