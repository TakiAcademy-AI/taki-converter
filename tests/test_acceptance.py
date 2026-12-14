"""Kịch bản nghiệm thu AC01–AC18 (tự động hóa trên hệ đang chạy)."""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import pymupdf
import pytest

from conftest import ROOT, run_op

needs_lo = pytest.mark.skipif(not shutil.which("soffice") and not os.environ.get("TAKI_SOFFICE"), reason="cần LibreOffice")
needs_tess = pytest.mark.skipif(not shutil.which("tesseract") and not os.environ.get("TAKI_TESSERACT"), reason="cần Tesseract")
needs_gs = pytest.mark.skipif(not shutil.which("gs"), reason="cần Ghostscript")


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def files(*paths):
    return [{"path": str(p)} for p in paths]


# --------------------------------------------------------------------------- AC01
@needs_lo
def test_ac01_offline_office_batch_to_pdf(samples, manager, tmp_path, monkeypatch):
    for v in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy"):
        monkeypatch.setenv(v, "http://127.0.0.1:9")   # mọi truy cập mạng sẽ thất bại
    out = tmp_path / "out"
    jid = manager.submit(files(samples / "Báo cáo khóa học.docx", samples / "Danh sách học viên.xlsx",
                               samples / "Bài giảng.pptx"), {"op": "auto.to_pdf", "output": {"mode": "folder", "dir": str(out)}})
    j = manager.wait(jid, 300)
    assert j["status"] in ("done", "warning")
    pdfs = sorted(out.glob("*.pdf"))
    assert len(pdfs) == 3
    for p in pdfs:
        with pymupdf.open(p) as d:
            assert d.page_count >= 1


# --------------------------------------------------------------------------- AC02
def test_ac02_nested_vietnamese_and_case(samples, tmp_path):
    from taki_converter.core.fsutil import scan_inputs
    from taki_converter.core.jobs import plan
    sc = scan_inputs([str(samples)], exts={"docx"})
    rels = {Path(f["rel"]).as_posix() for f in sc["files"]}  # Windows trả "rel" với dấu "\\"
    assert "Hồ sơ/Năm 2026/Quý I/Tài liệu thiếu font.docx" in rels
    assert "Hồ sơ/năm 2026 bản sao/Báo Cáo Khóa Học.docx" in rels
    p = plan(sc["files"], {"op": "office.doc_to_pdf", "output": {"mode": "mirror", "dir": str(tmp_path / "m")}})
    outs = {t["planned"]["path"] for t in p["tasks"]}
    assert str(tmp_path / "m" / "Hồ sơ" / "Năm 2026" / "Quý I" / "Tài liệu thiếu font.pdf") in outs
    # chế độ một thư mục: “Báo cáo khóa học” và “Báo Cáo Khóa Học” không được đè nhau (FS không phân biệt hoa/thường)
    p2 = plan(sc["files"], {"op": "office.doc_to_pdf", "output": {"mode": "folder", "dir": str(tmp_path / "f")}})
    names = [Path(t["planned"]["path"]).name.lower() for t in p2["tasks"]]
    assert len(names) == len(set(names))
    assert any("(1)" in n for n in names)


# --------------------------------------------------------------------------- AC03
def test_ac03_mixed_bad_inputs(samples, manager, tmp_path):
    out = tmp_path / "o3"
    jid = manager.submit(files(samples / "Tệp hỏng.docx", samples / "Sai đuôi.docx",
                               samples / "Tài liệu khóa (mk taki123).pdf", samples / "Tài liệu có chữ.pdf"),
                         {"op": "pdf.to_txt", "output": {"mode": "folder", "dir": str(out)}})
    manager.wait(jid, 120)
    st = {Path(t["inputs"][0]).name: t["status"] for t in manager.store.tasks(jid)}
    assert st["Tệp hỏng.docx"] == "skipped"
    assert st["Tài liệu khóa (mk taki123).pdf"] == "needs_password"
    assert st["Tài liệu có chữ.pdf"] in ("done", "warning")
    assert st["Sai đuôi.docx"] in ("done", "warning")   # nội dung thực là PDF → chạy theo định dạng thực
    # nhập mật khẩu → chạy tiếp
    assert manager.set_password(jid, str(samples / "Tài liệu khóa (mk taki123).pdf"), "taki123")
    manager.wait(jid, 120)
    st = {Path(t["inputs"][0]).name: t["status"] for t in manager.store.tasks(jid)}
    assert st["Tài liệu khóa (mk taki123).pdf"] in ("done", "warning")
    # mật khẩu không lọt vào DB
    raw = (Path(os.environ["TAKI_CONVERTER_HOME"]) / "taki.db").read_bytes()
    assert b"taki123" not in raw.replace("mk taki123".encode(), b"")


# --------------------------------------------------------------------------- AC04
@needs_lo
def test_ac04_missing_font_warning(samples, tmp_path):
    src = samples / "Hồ sơ" / "Năm 2026" / "Quý I" / "Tài liệu thiếu font.docx"
    before = sha(src)
    r = run_op("office.doc_to_pdf", [src], tmp_path / "s")
    fonts = [w for w in r["warnings"] if w["kind"] == "font"]
    assert any("Taki Missing Font Pro" in w["message"] for w in fonts)
    assert sha(src) == before


# --------------------------------------------------------------------------- AC05
def test_ac05_sheets_to_csv_and_back(samples, tmp_path):
    import openpyxl
    r = run_op("sheet.to_csv", [samples / "Danh sách học viên.xlsx"], tmp_path / "a")
    csvs = [Path(o["path"]) for o in r["outputs"]]
    assert len(csvs) == 3
    hv = next(c for c in csvs if "Học viên" in c.name)
    text = hv.read_text("utf-8-sig")
    assert "Nguyễn Văn Ánh" in text and "00123" in text and "Dòng 1\nDòng 2" in text
    r2 = run_op("data.to_xlsx", [hv], tmp_path / "b", {"column_types": {"Mã": "code"}})
    wb = openpyxl.load_workbook(r2["outputs"][0]["path"])
    ws = wb.active
    assert ws["A2"].value == "00123" and ws["A2"].data_type == "s"
    assert ws["E2"].value == "Dòng 1\nDòng 2 nhiều dòng"
    assert ws["B2"].value == "Nguyễn Văn Ánh"


# --------------------------------------------------------------------------- AC06
@needs_lo
def test_ac06_slides_png_and_pdf_same_source(samples, manager, tmp_path):
    out = tmp_path / "o6"
    jid = manager.submit(files(samples / "Bài giảng.pptx"), {"pipelines": [
        [{"op": "slides.to_png", "options": {"slides": "2-4", "dpi": 60}}], [{"op": "slides.to_pdf"}]],
        "output": {"mode": "folder", "dir": str(out)}})
    j = manager.wait(jid, 300)
    assert j["status"] in ("done", "warning")
    pngs = sorted((out / "Bài giảng_png").glob("*.png"))
    assert [p.name for p in pngs] == ["Bài giảng_002.png", "Bài giảng_003.png", "Bài giảng_004.png"]
    assert (out / "Bài giảng_png" / "manifest.taki.json").exists()
    assert (out / "Bài giảng.pdf").exists()


# --------------------------------------------------------------------------- AC07
@needs_tess
def test_ac07_classify_and_ocr_selected_pages(samples):
    from taki_converter.converters.base import Ctx
    from taki_converter.converters.ocr import run_ocr_session
    from taki_converter.converters.pdf_convert import classify_pdf
    kinds = [p["type"] for p in classify_pdf(samples / "Hồ sơ hỗn hợp.pdf")]
    assert kinds == ["text", "scan", "scan"]
    s = run_ocr_session(samples / "Hồ sơ hỗn hợp.pdf", {"pages": "2", "lang": "vie+eng"}, Ctx())
    assert list(s["pages"].keys()) == ["2"]
    assert any("Trần Thị Lan" in l["text"] for l in s["pages"]["2"]["lines"])


# --------------------------------------------------------------------------- AC08
@needs_tess
def test_ac08_corrected_ocr_searchable_on_right_page(samples, tmp_path):
    from taki_converter.converters.base import Ctx
    from taki_converter.converters.ocr import export_session, run_ocr_session, save_session
    s = run_ocr_session(samples / "Biên bản scan.pdf", {"lang": "vie+eng"}, Ctx())
    line = next(l for l in s["pages"]["1"]["lines"] if "Hùng" in l["text"])
    line["corrected"] = "Bên A: Nguyễn Văn Hùng Đã Hiệu Đính"
    save_session(s)
    out = export_session(s, tmp_path, "pdf", Ctx())
    with pymupdf.open(out[0]["path"]) as d:
        assert d[0].search_for("Hùng Đã Hiệu Đính")
        assert not d[1].search_for("Hùng Đã Hiệu Đính")
        assert d[0].get_images()   # giữ ảnh gốc


# --------------------------------------------------------------------------- AC09
def test_ac09_table_with_merged_cells(samples, tmp_path):
    import openpyxl
    from taki_converter.converters.base import Ctx
    from taki_converter.converters.tables import detect, export, refresh
    g = detect(samples / "Bảng điểm.pdf", 1, None, Ctx())
    assert g["cells"][0][:2] == ["Mã", "Họ tên"]
    assert g["merges"], "phải nhận diện ô gộp"
    g["col_types"] = {"0": "code", "3": "number"}
    g = refresh(g)
    out = export([g], tmp_path, "xlsx", Ctx(), "bang")
    wb = openpyxl.load_workbook(out[0]["path"])
    ws = wb.worksheets[0]
    assert ws["A2"].value == "00123" and ws["A2"].data_type == "s"
    assert ws["D2"].value == 8.5
    assert ws.merged_cells.ranges
    assert wb["Nguồn"]["B2"].value == "Bảng điểm.pdf"


# --------------------------------------------------------------------------- AC10
@needs_lo
def test_ac10_merge_then_split_by_bookmark(samples, tmp_path):
    r = run_op("pdf.merge", [samples / "Báo cáo khóa học.docx", samples / "Tài liệu có chữ.pdf", samples / "anh" / "anh-1.png"],
               tmp_path / "m", {"output_name": "gop"})
    merged = Path(r["outputs"][0]["path"])
    with pymupdf.open(merged) as d:
        toc = d.get_toc()
    top = [t[1] for t in toc if t[0] == 1]
    assert top == ["Báo cáo khóa học", "Tài liệu có chữ", "anh-1"]
    assert any(t[0] == 2 and t[1] == "Chương 1" for t in toc)   # giữ bookmark cũ
    r2 = run_op("pdf.split", [merged], tmp_path / "s", {"mode": "bookmarks", "level": 1})
    assert len(r2["outputs"]) == 3
    with pymupdf.open(r2["outputs"][1]["path"]) as d:
        assert d.page_count == 4


# --------------------------------------------------------------------------- AC11
def test_ac11_unreachable_compression_target(samples, tmp_path):
    r = run_op("pdf.compress", [samples / "Tài liệu có chữ.pdf"], tmp_path / "c", {"target_kb": 1})
    o = r["outputs"][0]
    assert o["size_after"] == Path(o["path"]).stat().st_size
    assert any(w["kind"] in ("compress_target", "compress") for w in r["warnings"])


# --------------------------------------------------------------------------- AC12
def test_ac12_redaction_verified(samples, tmp_path):
    from taki_converter.converters.pdf_ops import verify_redaction
    src = samples / "Tài liệu có chữ.pdf"
    terms = ["001099012345", "Nguyễn Văn Mật"]
    assert not verify_redaction(src, terms)["passed"]
    r = run_op("pdf.redact", [src], tmp_path / "r", {"terms": "\n".join(terms)})
    out = Path(r["outputs"][0]["path"])
    rep = verify_redaction(out, terms)
    assert rep["passed"], rep
    with pymupdf.open(out) as d:
        assert "001099012345" not in "".join(p.get_text() for p in d)
        assert not any(v for v in (d.metadata or {}).values() if v and "Mật" in v)
    assert b"001099012345" not in out.read_bytes()


# --------------------------------------------------------------------------- AC13
def test_ac13_resume_after_crash_no_duplicates(samples, tmp_path, isolated_home):
    from taki_converter.core.jobs import JobManager
    out = tmp_path / "o13"
    srcs = [samples / "Tài liệu có chữ.pdf", samples / "Bảng điểm.pdf", samples / "Hồ sơ hỗn hợp.pdf",
            samples / "Biên bản scan.pdf"]
    m1 = JobManager()
    m1.set_workers(1)
    m1.start()
    jid = m1.submit(files(*srcs), {"op": "pdf.to_png", "options": {"dpi": 40}, "output": {"mode": "folder", "dir": str(out)}})
    for _ in range(300):
        if any(t["status"] == "done" for t in m1.store.tasks(jid)):
            break
        time.sleep(0.05)
    m1.stop(kill=True)                       # mô phỏng đóng app đột ngột
    time.sleep(0.5)
    done_before = {t["id"] for t in m1.store.tasks(jid) if t["status"] in ("done", "warning")}
    assert done_before
    m2 = JobManager()                        # mở lại
    m2.start()
    j = m2.wait(jid, 180)
    m2.stop()
    assert j["status"] in ("done", "warning")
    dirs = sorted(p.name for p in out.iterdir())
    assert not any("(1)" in d for d in dirs), dirs
    assert len(dirs) == 4
    assert not list(out.glob(".taki-tmp-*"))


# --------------------------------------------------------------------------- AC14
def test_ac14_locked_destination_keeps_old_and_others_run(samples, manager, tmp_path):
    out = tmp_path / "o14"
    out.mkdir()
    blocker = out / "Bảng điểm.txt"
    blocker.mkdir()                          # đích bị “khóa”: một thư mục cùng tên
    (blocker / "du-lieu-cu.txt").write_text("cũ")
    jid = manager.submit(files(samples / "Bảng điểm.pdf", samples / "Tài liệu có chữ.pdf"),
                         {"op": "pdf.to_txt", "output": {"mode": "folder", "dir": str(out), "conflict": "overwrite"}},
                         confirm_overwrite=True)
    manager.wait(jid, 120)
    st = {Path(t["inputs"][0]).name: t for t in manager.store.tasks(jid)}
    assert st["Bảng điểm.pdf"]["status"] == "error" and st["Bảng điểm.pdf"]["error_code"] == "E_WRITE"
    assert (blocker / "du-lieu-cu.txt").read_text() == "cũ"
    assert st["Tài liệu có chữ.pdf"]["status"] in ("done", "warning")
    assert not list(out.glob(".taki-tmp-*"))


def test_ac14_low_disk_space_preflight(samples, tmp_path, monkeypatch):
    from taki_converter.core import jobs
    monkeypatch.setattr(jobs, "free_space", lambda p: 1024)
    p = jobs.plan(files(samples / "Tài liệu có chữ.pdf"), {"op": "pdf.to_txt", "output": {"mode": "folder", "dir": str(tmp_path)}})
    assert any("dung lượng" in r for r in p["tasks"][0]["meta"]["reasons"])


# --------------------------------------------------------------------------- AC15
def test_ac15_import_preset_missing_engine(monkeypatch):
    from taki_converter.core import engines, presets
    from taki_converter.core.store import Store
    real = engines.detect_engines()
    fake = {k: dict(v) for k, v in real.items()}
    fake["tesseract"]["available"] = False
    monkeypatch.setattr("taki_converter.core.capability.detect_engines", lambda: fake)
    st = Store()
    payload = {"taki_preset": 1, "preset": {"name": "Số hóa từ máy khác", "pipelines": [
        [{"op": "ocr.to_pdf", "options": {"user_password": "bi-mat"}}, {"op": "pdf.compress"}]],
        "output": {"dir": "/home/nguoi-khac/rieng"}}}
    r = presets.import_preset(st, payload)
    assert not r["check"]["ok"]
    missing = [s for s in r["check"]["steps"] if s["status"] == "needs_component"]
    assert missing and missing[0]["op"] == "ocr.to_pdf" and "Tesseract" in missing[0]["hint"]
    again = Store().preset(r["preset"]["id"])          # mở lại được
    assert again["name"] == "Số hóa từ máy khác"
    assert "bi-mat" not in json.dumps(again["data"]) and "/home/nguoi-khac" not in json.dumps(again["data"])


# --------------------------------------------------------------------------- AC16
@needs_gs
def test_ac16_pdfa_create_and_validation_reported_separately(samples, tmp_path):
    from taki_converter.converters.pdfa import validate
    r = run_op("pdfa.create", [samples / "Tài liệu có chữ.pdf"], tmp_path / "a", {"profile": "PDF/A-2b"})
    o = r["outputs"][0]
    assert o["pdfa_created"] is True
    assert o["validation"]["passed"] is True
    bad = validate(samples / "Tài liệu có chữ.pdf", "PDF/A-2b")
    assert bad["passed"] is False
    failed = [i["label"] for i in bad["items"] if not i["ok"]]
    assert any("pdfaid" in f for f in failed) and any("OutputIntent" in f for f in failed)


# --------------------------------------------------------------------------- AC17
def test_ac17_watch_folder_waits_for_stable_file(samples, manager, tmp_path):
    from taki_converter.core.watch import Watcher
    inbox = tmp_path / "inbox"
    inbox.mkdir()
    out = tmp_path / "ket-qua"
    rule = manager.store.save_watch_rule({"name": "hộp thư", "folder": str(inbox), "formats": ["pdf"],
                                          "pipelines": [[{"op": "pdf.to_txt"}]], "stable_sec": 0.6,
                                          "output": {"dir": str(out), "mode": "folder"}})
    w = Watcher(manager)
    data = (samples / "Tài liệu có chữ.pdf").read_bytes()
    target = inbox / "đang chép.pdf"
    with open(target, "wb") as f:                       # đang được ghi dở
        f.write(data[: len(data) // 2])
        f.flush()
        assert all(x["state"] != "sẵn sàng" for x in w.scan_rule(rule))
        time.sleep(0.3)
        assert all(x["state"] != "sẵn sàng" for x in w.scan_rule(rule))
        f.write(data[len(data) // 2:])
    jobs_before = len(manager.store.jobs())
    ready = []
    for _ in range(20):
        ready = [x for x in w.scan_rule(rule) if x["state"] == "sẵn sàng"]
        if ready:
            break
        time.sleep(0.4)
    assert len(ready) == 1
    assert len(manager.store.jobs()) == jobs_before + 1
    for _ in range(5):                                  # quét lại: không xử lý lặp
        w.scan_rule(rule)
        time.sleep(0.2)
    assert len(manager.store.jobs()) == jobs_before + 1
    jid = manager.store.jobs()[0]["id"]
    manager.wait(jid, 60)
    assert len(list(out.glob("*.txt"))) == 1


# --------------------------------------------------------------------------- AC18
def _cli(*args, env=None, inp=None):
    return subprocess.run([sys.executable, "-m", "taki_converter", *args], capture_output=True, text=True,
                          cwd=ROOT, env={**os.environ, **(env or {})}, input=inp, timeout=600)


def test_ac18_cli_codes_json_password_and_unicode(samples, tmp_path):
    r = _cli("routes", "--json")
    assert r.returncode == 0 and any(x["id"] == "pdf.to_txt" for x in json.loads(r.stdout))
    r = _cli("convert", str(samples / "Tài liệu có chữ.pdf"), "--to", "khong-co", "--json")
    assert r.returncode == 2
    r = _cli("convert", str(samples / "Tài liệu có chữ.pdf"), "--to", "txt", "--out", str(tmp_path / "x"), "--dry-run", "--json")
    assert r.returncode == 0 and json.loads(r.stdout)["dry_run"] and not (tmp_path / "x").exists()
    r = _cli("convert", str(samples / "Tài liệu khóa (mk taki123).pdf"), "--to", "txt", "--out", str(tmp_path / "y"),
             "--password-env", "PDF_PW", "--json", env={"PDF_PW": "taki123"})
    assert r.returncode == 0, r.stdout + r.stderr
    rep = json.loads(r.stdout)
    assert rep["ok"] and (tmp_path / "y" / "Tài liệu khóa (mk taki123).txt").exists()
    r = _cli("convert", str(samples / "Tệp hỏng.docx"), str(samples / "Tài liệu có chữ.pdf"), "--to", "txt",
             "--out", str(tmp_path / "z"), "--json")
    assert r.returncode == 1   # lỗi một phần


def test_ac18_upgrade_keeps_presets_and_history(tmp_path):
    import sqlite3
    from taki_converter.core import store as S
    db = tmp_path / "old.db"
    con = sqlite3.connect(db)
    con.executescript(S.MIGRATIONS[1])
    con.execute("INSERT INTO meta VALUES('schema_version','1')")
    con.execute("INSERT INTO presets VALUES('p1','Preset cũ',1,1,'{\"name\":\"Preset cũ\",\"pipelines\":[]}',0,0,0)")
    con.execute("INSERT INTO jobs(id,name,created_at,updated_at,status,config,schema_version,source,total) VALUES('j1','Lô cũ',0,0,'done','{}',1,'ui',0)")
    con.commit()
    con.close()
    st = S.Store(db)
    assert st.schema_version() == S.SCHEMA_VERSION
    assert st.preset("p1")["name"] == "Preset cũ"
    assert st.job("j1")["name"] == "Lô cũ"


def test_api_requires_token_and_localhost():
    from fastapi.testclient import TestClient
    from taki_converter.server.app import TOKEN, create_app
    c = TestClient(create_app(start_workers=False))
    assert c.get("/api/status").status_code == 401
    assert c.get("/api/status", headers={"X-Taki-Token": TOKEN}).status_code == 200
    assert c.get("/api/status", headers={"X-Taki-Token": TOKEN, "Host": "evil.example"}).status_code == 403
    assert "__TAKI_TOKEN__" not in c.get("/").text


# --------------------------------------------------------------------------- F15 quy trình nhiều bước
@needs_lo
def test_f15_multistep_pipeline_word_pdf_numbers_watermark_compress(samples, manager, tmp_path):
    from taki_converter.core.capability import validate_pipeline
    steps = [{"op": "office.doc_to_pdf"}, {"op": "pdf.page_numbers"}, {"op": "pdf.watermark", "options": {"text": "MẪU"}},
             {"op": "pdf.compress"}]
    assert validate_pipeline(steps, "docx") == []
    assert validate_pipeline([{"op": "pdf.to_txt"}, {"op": "pdf.compress"}], "pdf")   # TXT không vào được bước nén PDF
    out = tmp_path / "p"
    jid = manager.submit(files(samples / "Báo cáo khóa học.docx"), {"steps": steps, "output": {"mode": "folder", "dir": str(out)}})
    j = manager.wait(jid, 300)
    assert j["status"] in ("done", "warning")
    pdf = out / "Báo cáo khóa học.pdf"
    with pymupdf.open(pdf) as d:
        text = d[0].get_text()
    assert "MẪU" in text and "Trang 1/1" in text


def test_design_screens_embedded_and_served():
    from fastapi.testclient import TestClient
    from taki_converter.server.app import create_app
    c = TestClient(create_app(start_workers=False))
    m = c.get("/static/designs/manifest.json").json()
    assert len(m["screens"]) == 72
    assert {s["id"] for s in m["screens"] if not s["is_state"]} == {f"D{i:02d}" for i in range(1, 57)}
    r = c.get("/static/" + m["screens"][0]["image"])
    assert r.status_code == 200 and r.content[:8] == b"\x89PNG\r\n\x1a\n"
    assert c.get("/static/../server/app.py").status_code == 404
    assert c.get("/static/%2e%2e/server/app.py").status_code == 404


# --------------------------------------------------------------------------- BUG-1445
def test_bug1445_pdf_to_docx_layout_under_default_memory_limit(samples, manager, tmp_path):
    """Giữ bố cục (pdf2docx → opencv) với giới hạn bộ nhớ mặc định 2048 MB: OpenBLAS mở luồng theo số lõi, mỗi luồng
    giữ vùng nhớ ảo lớn, vượt RLIMIT_AS → worker segfault khi nạp cv2."""
    pytest.importorskip("pdf2docx")
    from taki_converter.core.config import load_settings
    assert load_settings()["memory_limit_mb"] == 2048
    out = tmp_path / "w"
    jid = manager.submit(files(samples / "Tài liệu có chữ.pdf"),
                         {"op": "pdf.to_docx", "options": {"mode": "layout"}, "output": {"mode": "folder", "dir": str(out)}})
    manager.wait(jid, 300)
    t = manager.store.tasks(jid)[0]
    assert t["status"] in ("done", "warning"), (t["error_code"], t["error_message"])
    assert (out / "Tài liệu có chữ.docx").is_file()


@pytest.mark.skipif(os.name == "nt", reason="cần tín hiệu POSIX")
def test_bug1445_worker_crash_message_not_empty(samples, manager, tmp_path, monkeypatch):
    """Worker chết vì tín hiệu, stderr trống: thông báo lỗi vẫn phải có mã thoát."""
    from taki_converter.core import jobs
    real = jobs.subprocess.Popen
    crash = "import os, signal, sys; sys.stdin.read(); os.kill(os.getpid(), signal.SIGSEGV)"
    monkeypatch.setattr(jobs.subprocess, "Popen", lambda cmd, **kw: real([sys.executable, "-c", crash], **kw))
    jid = manager.submit(files(samples / "Tài liệu có chữ.pdf"),
                         {"op": "pdf.to_txt", "max_retries": 0, "output": {"mode": "folder", "dir": str(tmp_path / "c")}})
    manager.wait(jid, 60)
    t = manager.store.tasks(jid)[0]
    assert t["error_code"] == "E_WORKER"
    assert "-11" in t["error_message"] and "SIGSEGV" in t["error_message"], t["error_message"]


def test_bug1445_desktop_window_allows_downloads(monkeypatch):
    """Nút “Xuất nhật ký” tải tệp qua blob; pywebview chặn tải xuống nếu không bật ALLOW_DOWNLOADS."""
    import types
    from taki_converter import desktop
    seen = {}
    fake = types.ModuleType("webview")
    fake.settings = {"ALLOW_DOWNLOADS": False}
    fake.create_window = lambda *a, **k: None
    fake.start = lambda *a, **k: seen.setdefault("allow", fake.settings["ALLOW_DOWNLOADS"])
    monkeypatch.setitem(sys.modules, "webview", fake)
    assert desktop.run_desktop() == 0
    assert seen["allow"] is True
