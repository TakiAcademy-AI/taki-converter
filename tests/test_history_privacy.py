"""BUG-1471: tắt "Lưu lịch sử trên máy" (history_days = 0) thì lô chạy sau đó không vào Lịch sử."""
import pymupdf

from taki_converter.core import config


def _pdf(path):
    d = pymupdf.open()
    d.new_page()
    d.save(path)
    d.close()
    return path


def _cfg(out):
    return {"pipelines": [[{"op": "pdf.compress", "options": {}}]], "output": {"mode": "folder", "dir": str(out)}}


def test_batch_not_listed_in_history_when_history_off(manager, tmp_path):
    src = _pdf(tmp_path / "a.pdf")
    kept = manager.wait(manager.submit([{"path": str(src)}], _cfg(tmp_path / "o1"), name="Lô có lịch sử"), 120)
    config.save_settings({"history_days": 0})
    hidden = manager.wait(manager.submit([{"path": str(src)}], _cfg(tmp_path / "o2"), name="Lô không lưu"), 120)
    assert hidden["status"] in ("done", "warning")
    listed = [j["id"] for j in manager.store.jobs(100, {"history": True})]
    assert kept["id"] in listed and hidden["id"] not in listed
    assert manager.job_detail(hidden["id"])        # màn kết quả ngay sau khi chạy vẫn mở được
    assert manager.store.purge_unkept() == 1       # lần mở app sau: xoá hẳn
    assert manager.store.job(hidden["id"]) is None and manager.store.job(kept["id"])
    config.save_settings({"history_days": 30})
    again = manager.wait(manager.submit([{"path": str(src)}], _cfg(tmp_path / "o3")), 120)
    assert again["id"] in [j["id"] for j in manager.store.jobs(100, {"history": True})]
