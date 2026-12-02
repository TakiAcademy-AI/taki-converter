import os
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


@pytest.fixture(scope="session")
def samples(tmp_path_factory):
    d = tmp_path_factory.mktemp("samples") / "demo"
    subprocess.run([sys.executable, str(ROOT / "scripts" / "make_samples.py"), str(d)], check=True,
                   capture_output=True)
    return d


@pytest.fixture(autouse=True)
def isolated_home(tmp_path, monkeypatch):
    home = tmp_path / "app-home"
    monkeypatch.setenv("TAKI_CONVERTER_HOME", str(home))
    from taki_converter.core import engines
    engines.detect_engines.cache_clear()
    yield home


@pytest.fixture
def manager(isolated_home):
    from taki_converter.core.jobs import JobManager
    m = JobManager()
    m.start()
    yield m
    m.stop()


def run_op(op, inputs, out_dir, options=None, passwords=None):
    from taki_converter.worker import run
    return run({"inputs": [str(i) for i in inputs], "steps": [{"op": op, "options": options or {}}],
                "staging": str(out_dir), "settings": {}, "passwords": passwords or {}})
