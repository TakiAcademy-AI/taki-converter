"""BUG-1470: Ubuntu 22.04 cài Pandoc 2.9.2.1 — DOCX → Markdown (gfm+footnotes) và MD/HTML → EPUB (--split-level) phải chạy được.

Máy CI không chắc có đúng Pandoc 2.9, nên dùng một `pandoc` giả lập đúng các lỗi Pandoc 2.9 trả về (thông điệp nguyên văn
trong báo cáo lỗi) và ghi lại tham số được gọi."""
import json
import os
import stat
import sys

import pytest

FAKE = r'''#!{py}
import json, os, sys
args = sys.argv[1:]
ver = os.environ.get("FAKE_PANDOC_VERSION", "2.9.2.1")
log = os.environ["FAKE_PANDOC_LOG"]
with open(log, "a", encoding="utf-8") as fh:
    fh.write(json.dumps(args) + "\n")
if args[:1] == ["--version"]:
    print(f"pandoc {{ver}}\nCompiled with pandoc-types ...")
    sys.exit(0)
old = int(ver.split(".")[0]) < 3
if old and any("gfm+footnotes" in a for a in args):
    sys.stderr.write("The extension footnotes is not supported for gfm\n"); sys.exit(23)
for opt in ("--split-level", "--embed-resources"):
    if old and any(a.startswith(opt) for a in args):
        sys.stderr.write(f"Unknown option {{opt}}.\nTry pandoc --help for more information.\n"); sys.exit(2)
out = args[args.index("-o") + 1]
with open(out, "w", encoding="utf-8") as fh:
    fh.write("# Ra tu pandoc gia lap\n")
'''


@pytest.fixture
def fake_pandoc(tmp_path, monkeypatch):
    bindir = tmp_path / "bin"
    bindir.mkdir()
    exe = bindir / "pandoc"
    exe.write_text(FAKE.format(py=sys.executable), "utf-8")
    exe.chmod(exe.stat().st_mode | stat.S_IEXEC | stat.S_IXGRP | stat.S_IXOTH)
    log = tmp_path / "calls.jsonl"
    monkeypatch.setenv("PATH", f"{bindir}{os.pathsep}{os.environ.get('PATH', '')}")
    monkeypatch.setenv("FAKE_PANDOC_LOG", str(log))
    from taki_converter.converters import text
    if hasattr(text, "_pandoc_version_of"):     # bộ nhớ đệm phiên bản / khả năng của pandoc theo đường dẫn
        text._pandoc_version_of.cache_clear()
        text._GFM_NO_FOOTNOTES.clear()

    def calls():
        return [json.loads(x) for x in log.read_text("utf-8").splitlines()] if log.exists() else []
    return calls


def _docx(path):
    import docx
    d = docx.Document()
    d.add_heading("Hợp đồng thuê văn phòng", 1)
    d.add_paragraph("Điều 1. Nội dung")
    d.save(path)
    return path


@pytest.mark.skipif(sys.platform == "win32", reason="pandoc giả lập là script shebang")
def test_pandoc_29_docx_to_markdown_and_epub(fake_pandoc, tmp_path):
    from conftest import run_op
    r = run_op("text.docx_to_md", [_docx(tmp_path / "Hợp đồng.docx")], tmp_path / "md")
    assert r["outputs"][0]["path"].endswith(".md")
    md_calls = [c for c in fake_pandoc() if "-t" in c]
    assert md_calls[-1][md_calls[-1].index("-t") + 1] == "gfm+pipe_tables"
    assert any(w["kind"] == "engine" for w in r["warnings"])
    md = tmp_path / "Ghi chú họp.md"
    md.write_text("# Chương 1\n\nNội dung\n", "utf-8")
    r = run_op("epub.create", [md], tmp_path / "epub")
    assert r["outputs"][0]["path"].endswith(".epub")
    epub_call = [c for c in fake_pandoc() if any(a.endswith(".epub") for a in c)][-1]
    assert "--epub-chapter-level=1" in epub_call and not any(a.startswith("--split-level") for a in epub_call)


@pytest.mark.skipif(sys.platform == "win32", reason="pandoc giả lập là script shebang")
def test_pandoc_3_keeps_modern_options(fake_pandoc, tmp_path, monkeypatch):
    from conftest import run_op
    monkeypatch.setenv("FAKE_PANDOC_VERSION", "3.1.3")
    run_op("text.docx_to_md", [_docx(tmp_path / "Hợp đồng.docx")], tmp_path / "md")
    md_call = [c for c in fake_pandoc() if "-t" in c][-1]
    assert md_call[md_call.index("-t") + 1] == "gfm+footnotes+pipe_tables"
    md = tmp_path / "a.md"
    md.write_text("# A\n", "utf-8")
    run_op("epub.create", [md], tmp_path / "epub")
    epub_call = [c for c in fake_pandoc() if any(a.endswith(".epub") for a in c)][-1]
    assert "--split-level=1" in epub_call
