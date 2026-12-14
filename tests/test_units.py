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


def test_organize_compose_exports_dragged_order(tmp_path):
    """BUG-1467: thứ tự trang sau khi kéo thả (gửi dạng thao tác compose) phải đúng trong PDF xuất ra."""
    import pymupdf

    from conftest import run_op
    src = tmp_path / "Phụ lục 3 trang.pdf"
    d = pymupdf.open()
    for i in range(3):
        d.new_page().insert_text((72, 72), f"TRANG {i + 1}")
    d.save(src)
    d.close()
    r = run_op("pdf.organize", [src], tmp_path / "o",
               {"operations": [{"op": "compose", "pages": [{"src": 3, "rot": 0}, {"src": 1, "rot": 0}, {"src": 2, "rot": 0}]}]})
    with pymupdf.open(r["outputs"][0]["path"]) as out:
        assert [p.get_text().strip() for p in out] == ["TRANG 3", "TRANG 1", "TRANG 2"]


def test_input_check_reports_file_over_size_limit(tmp_path, monkeypatch):
    """BUG-1480: Kiểm tra đầu vào phải báo ngay tệp vượt "Kích thước tệp tối đa" trong Cài đặt (trước chỉ lỗi lúc chạy),
    và lô bỏ qua tệp đó kèm lý do, tệp khác vẫn chạy."""
    from pathlib import Path

    import pymupdf

    from taki_converter.core import config
    from taki_converter.core.formats import apply_input_limits, inspect_file
    from taki_converter.core.jobs import plan
    big, small = tmp_path / "Báo cáo nặng.pdf", tmp_path / "Phụ lục.pdf"
    for p, n in ((big, 1), (small, 1)):
        d = pymupdf.open()
        for _ in range(n):
            d.new_page()
        d.save(p)
        d.close()
    with open(big, "ab") as fh:          # đệm cho tệp > 1 MB mà PDF vẫn mở được
        fh.write(b"%" + b"0" * (1_300_000) + b"\n")
    settings = {**config.load_settings(), "max_file_mb": 1}
    info = apply_input_limits(inspect_file(big), settings)
    assert info["status"] == "too_large" and "vượt giới hạn 1 MB" in info["issues"][-1]
    assert apply_input_limits(inspect_file(small), settings)["status"] == "ok"
    pages = apply_input_limits(inspect_file(small), {"max_file_mb": 0, "max_pages": 0})
    assert pages["status"] == "ok"
    monkeypatch.setattr("taki_converter.core.jobs.load_settings", lambda: settings)
    p = plan([{"path": str(big)}, {"path": str(small)}],
             {"pipelines": [[{"op": "pdf.compress", "options": {}}]], "output": {"mode": "folder", "dir": str(tmp_path / "o")}})
    st = {Path(t["inputs"][0]).name: t for t in p["tasks"]}
    assert st["Báo cáo nặng.pdf"]["status"] == "skipped"
    assert any("vượt giới hạn" in r for r in st["Báo cáo nặng.pdf"]["meta"]["reasons"])
    assert st["Phụ lục.pdf"]["status"] == "queued"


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


def test_engine_errors_shown_in_vietnamese_with_technical_detail_kept(tmp_path):
    """BUG-1475: lỗi cho người dùng là tiếng Việt dễ hiểu; stderr tiếng Anh của Pandoc / mã định dạng nội bộ chỉ nằm ở detail."""
    from conftest import run_op
    from taki_converter.converters.text import pandoc_error
    for raw in ("The extension footnotes is not supported for gfm", "Unknown option --split-level.\nTry pandoc --help"):
        e = pandoc_error(raw)
        assert e.code == "E_ENGINE_VERSION" and "Pandoc trên máy" in e.message and raw not in e.message
        assert raw.splitlines()[0] in e.detail and e.hint
    e = pandoc_error("pandoc: parse failure")
    assert e.code == "E_CONVERT" and "parse" not in e.message and "parse failure" in e.detail
    blob = tmp_path / "du-lieu.bin"
    blob.write_bytes(bytes(range(256)) * 8)
    with pytest.raises(ConvertError) as ei:
        run_op("auto.to_pdf", [blob], tmp_path / "o")
    assert "BINARY" not in ei.value.message.upper() and "du-lieu.bin" in ei.value.message and ei.value.hint


def test_design_gallery_only_in_dev(monkeypatch):
    """BUG-1475: màn "Thiết kế màn hình" không có ở bản phát hành; chỉ bật khi chạy từ mã nguồn với TAKI_CONVERTER_DEV=1."""
    from taki_converter.server.app import design_gallery_enabled
    monkeypatch.delenv("TAKI_CONVERTER_DEV", raising=False)
    assert design_gallery_enabled() is False
    monkeypatch.setenv("TAKI_CONVERTER_DEV", "1")
    assert design_gallery_enabled() is True


def test_mono_font_stack_covers_vietnamese_before_generic():
    """BUG-1474: 'monospace' trên Ubuntu là DejaVu Sans Mono (thiếu U+1EA0–1EF9) → dấu tiếng Việt bị tách lệch ở khung xem trước TXT.
    Chuỗi --mono phải có font mono đủ tiếng Việt sẵn trên Linux trước họ chung."""
    import re
    from pathlib import Path
    css = (Path(__file__).resolve().parents[1] / "taki_converter" / "ui" / "static" / "app.css").read_text("utf-8")
    stack = [f.strip().strip('"') for f in re.search(r"--mono:([^;]*);", css).group(1).split(",")]
    assert stack[-1] == "monospace"
    assert {"Liberation Mono", "Noto Sans Mono"} <= set(stack[:-1])


def test_workspace_grid_does_not_overflow_narrow_window():
    """BUG-1473: lưới .ws phải khai cột minmax(0,1fr); cột ngầm 'auto' nở theo thanh công cụ → cửa sổ 768 px tràn ngang."""
    import re
    from pathlib import Path
    css = (Path(__file__).resolve().parents[1] / "taki_converter" / "ui" / "static" / "app.css").read_text("utf-8")
    rule = re.search(r"(?m)^\.ws\{([^}]*)\}", css)
    assert rule and "grid-template-columns:minmax(0,1fr)" in rule.group(1)


def test_split_by_bookmark_names_match_preview(tmp_path):
    """BUG-1472: mẫu mặc định của màn Tách ({index:02}_{name}.pdf) phải ra tên chương như xem trước, không phải tên tệp gốc."""
    import pymupdf

    from pathlib import Path

    from conftest import run_op
    src = tmp_path / "Tài liệu 10 trang có bookmark.pdf"
    doc = pymupdf.open()
    for _ in range(10):
        doc.new_page()
    doc.set_toc([[1, "Chương 1: Phần 1", 1], [1, "Chương 2: Phần 2", 4], [1, "Chương 3: Phần 3", 7], [1, "Chương 4: Phần 4", 10]])
    doc.save(src)
    doc.close()
    r = run_op("pdf.split", [src], tmp_path / "out", {"mode": "bookmarks", "level": 1, "name_template": "{index:02}_{name}.pdf"})
    names = [Path(o["path"]).name for o in r["outputs"]]
    assert names == ["01_Chương 1_ Phần 1.pdf", "02_Chương 2_ Phần 2.pdf", "03_Chương 3_ Phần 3.pdf", "04_Chương 4_ Phần 4.pdf"]
    assert [o["pages"] for o in r["outputs"]] == [[1, 2, 3], [4, 5, 6], [7, 8, 9], [10]]
    # {title} vẫn là tên chương; mẫu không có token tiêu đề thì giữ nguyên
    r = run_op("pdf.split", [src], tmp_path / "out2", {"mode": "bookmarks", "level": 1, "name_template": "{title}_{from}-{to}"})
    assert Path(r["outputs"][0]["path"]).name == "Chương 1_ Phần 1_1-3.pdf"
