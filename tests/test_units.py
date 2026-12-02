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
