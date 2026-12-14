"""BUG-1468: tạo PDF/A báo "Worker lỗi:" trống. Bước kiểm định trong worker gọi detect_engines() chỉ để biết có veraPDF
không, kéo theo import pdf2docx → OpenCV + numpy/OpenBLAS; worker chạy với giới hạn bộ nhớ (RLIMIT_AS) nên trên máy nhiều lõi
chết ngay khi nạp OpenCV (cùng cơ chế BUG-1445) mà không gửi lỗi. Đường PDF/A không được nạp các thư viện nặng đó."""
import json
import subprocess
import sys

import pytest

from conftest import ROOT

CHECK = r'''
import json, sys
from pathlib import Path
import pymupdf
from taki_converter.worker import run
work = Path(sys.argv[1])
src = work / "Tai lieu 10 trang.pdf"
d = pymupdf.open()
for i in range(10):
    d.new_page().insert_text((72, 72), f"Chuong {i + 1}")
d.set_toc([[1, "Chuong 1", 1], [1, "Chuong 2", 4]])
d.save(src)
d.close()
res = run({"inputs": [str(src)], "steps": [{"op": "pdfa.create", "options": {"profile": sys.argv[2]}}],
           "staging": str(work / "st"), "settings": {}, "passwords": {}})
heavy = sorted({m.split(".")[0] for m in sys.modules} & {"cv2", "pdf2docx", "numpy"})
print(json.dumps({"outputs": len(res["outputs"]), "heavy": heavy}))
'''


@pytest.mark.parametrize("profile", ["PDF/A-2b", "PDF/A-1b"])
def test_pdfa_worker_does_not_load_opencv(tmp_path, profile):
    from taki_converter.core.engines import gs_path
    if not gs_path():
        pytest.skip("cần Ghostscript")
    r = subprocess.run([sys.executable, "-c", CHECK, str(tmp_path), profile], cwd=str(ROOT), capture_output=True,
                       text=True, timeout=300)
    assert r.returncode == 0, r.stderr[-800:]
    out = json.loads(r.stdout.strip().splitlines()[-1])
    assert out["outputs"] >= 1
    assert out["heavy"] == [], f"đường PDF/A nạp {out['heavy']} trong worker"
