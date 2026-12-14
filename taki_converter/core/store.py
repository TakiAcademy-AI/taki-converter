"""Lưu job/task/sự kiện/preset/thư mục theo dõi bằng SQLite có migration (F13, F15, F18)."""
from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from pathlib import Path

from .. import SCHEMA_VERSION
from .config import app_data_dir

FINAL_JOB = ("done", "warning", "error", "cancelled", "partial")
# config của lô được lưu bằng json.dumps mặc định (", " / ": ") → khớp chuỗi này khi lô chạy lúc tắt lưu lịch sử
NO_HISTORY_MARK = '%"keep_history": false%'

MIGRATIONS = {
    1: """
    CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS jobs(
        id TEXT PRIMARY KEY, name TEXT, created_at REAL, updated_at REAL, status TEXT,
        preset_id TEXT, config TEXT, schema_version INTEGER, source TEXT, total INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS tasks(
        id TEXT PRIMARY KEY, job_id TEXT, seq INTEGER, inputs TEXT, input_meta TEXT, status TEXT,
        attempt INTEGER DEFAULT 0, progress_done INTEGER DEFAULT 0, progress_total INTEGER DEFAULT 0,
        progress_label TEXT, planned TEXT, outputs TEXT, warnings TEXT, error_code TEXT, error_message TEXT,
        error_hint TEXT, started_at REAL, finished_at REAL, size_in INTEGER, size_out INTEGER);
    CREATE INDEX IF NOT EXISTS idx_tasks_job ON tasks(job_id);
    CREATE TABLE IF NOT EXISTS events(
        id INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT, task_id TEXT, ts REAL, phase TEXT, level TEXT,
        message TEXT, action TEXT);
    CREATE INDEX IF NOT EXISTS idx_events_job ON events(job_id);
    CREATE TABLE IF NOT EXISTS presets(
        id TEXT PRIMARY KEY, name TEXT, version INTEGER, schema_version INTEGER, data TEXT, builtin INTEGER,
        created_at REAL, updated_at REAL);
    CREATE TABLE IF NOT EXISTS preset_versions(preset_id TEXT, version INTEGER, data TEXT, created_at REAL,
        PRIMARY KEY(preset_id, version));
    """,
    2: """
    CREATE TABLE IF NOT EXISTS watch_rules(
        id TEXT PRIMARY KEY, name TEXT, folder TEXT, config TEXT, enabled INTEGER, created_at REAL,
        last_scan REAL, last_error TEXT);
    CREATE TABLE IF NOT EXISTS watch_seen(
        rule_id TEXT, fingerprint TEXT, path TEXT, processed_at REAL, job_id TEXT, status TEXT,
        PRIMARY KEY(rule_id, fingerprint));
    """,
    3: """
    ALTER TABLE tasks ADD COLUMN committed TEXT;
    ALTER TABLE jobs ADD COLUMN paused INTEGER DEFAULT 0;
    """,
}


class Store:
    def __init__(self, path: Path | None = None):
        self.path = Path(path) if path else app_data_dir() / "taki.db"
        self._local = threading.local()
        self._lock = threading.RLock()
        self.migrate()

    @property
    def db(self) -> sqlite3.Connection:
        c = getattr(self._local, "conn", None)
        if c is None:
            c = sqlite3.connect(str(self.path), timeout=30, check_same_thread=False)
            c.row_factory = sqlite3.Row
            c.execute("PRAGMA journal_mode=WAL")
            c.execute("PRAGMA synchronous=NORMAL")
            self._local.conn = c
        return c

    def migrate(self):
        with self._lock:
            self.db.execute("CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT)")
            row = self.db.execute("SELECT value FROM meta WHERE key='schema_version'").fetchone()
            cur = int(row[0]) if row else 0
            for v in sorted(MIGRATIONS):
                if v > cur:
                    self.db.executescript(MIGRATIONS[v])
                    self.db.execute("INSERT OR REPLACE INTO meta VALUES('schema_version', ?)", (str(v),))
                    self.db.commit()
            assert max(MIGRATIONS) == SCHEMA_VERSION

    def schema_version(self) -> int:
        return int(self.db.execute("SELECT value FROM meta WHERE key='schema_version'").fetchone()[0])

    # ---------------------------------------------------------- tiện ích
    def _exec(self, sql, args=()):
        with self._lock:
            cur = self.db.execute(sql, args)
            self.db.commit()
            return cur

    @staticmethod
    def _row(r: sqlite3.Row | None, json_cols=()) -> dict | None:
        if r is None:
            return None
        d = dict(r)
        for c in json_cols:
            if d.get(c):
                try:
                    d[c] = json.loads(d[c])
                except ValueError:
                    pass
        return d

    # ---------------------------------------------------------- jobs
    def create_job(self, name: str, config: dict, tasks: list[dict], source: str = "ui", preset_id: str | None = None) -> str:
        jid = time.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:6]
        now = time.time()
        with self._lock:
            self.db.execute("INSERT INTO jobs(id,name,created_at,updated_at,status,preset_id,config,schema_version,source,total)"
                            " VALUES(?,?,?,?,?,?,?,?,?,?)",
                            (jid, name, now, now, "queued", preset_id, json.dumps(config, ensure_ascii=False),
                             SCHEMA_VERSION, source, len(tasks)))
            for i, t in enumerate(tasks):
                self.db.execute("INSERT INTO tasks(id,job_id,seq,inputs,input_meta,status,planned,size_in) "
                                "VALUES(?,?,?,?,?,?,?,?)",
                                (f"{jid}-{i + 1:04d}", jid, i + 1, json.dumps(t["inputs"], ensure_ascii=False),
                                 json.dumps(t.get("meta", {}), ensure_ascii=False), t.get("status", "queued"),
                                 json.dumps(t.get("planned", {}), ensure_ascii=False), t.get("size_in", 0)))
            self.db.commit()
        self.event(jid, None, "plan", "info", f"Tạo lô {len(tasks)} tác vụ")
        return jid

    def job(self, jid: str) -> dict | None:
        return self._row(self.db.execute("SELECT * FROM jobs WHERE id=?", (jid,)).fetchone(), ["config"])

    def jobs(self, limit=100, q: dict | None = None) -> list[dict]:
        q = q or {}
        sql, args = "SELECT * FROM jobs WHERE 1=1", []
        if q.get("since"):
            sql += " AND created_at>=?"
            args.append(float(q["since"]))
        if q.get("until"):
            sql += " AND created_at<=?"
            args.append(float(q["until"]))
        if q.get("preset"):
            sql += " AND preset_id=?"
            args.append(q["preset"])
        if q.get("status"):
            sql += " AND status=?"
            args.append(q["status"])
        if q.get("route"):
            sql += " AND config LIKE ?"
            args.append(f'%"op": "{q["route"]}"%')
        if q.get("history"):
            # Lô chạy khi đã tắt "Lưu lịch sử trên máy" không hiện trong Lịch sử khi đã xong (BUG-1471); lô đang chạy vẫn hiện
            sql += f" AND NOT (config LIKE ? AND status IN ({','.join('?' * len(FINAL_JOB))}))"
            args += [NO_HISTORY_MARK, *FINAL_JOB]
        sql += " ORDER BY created_at DESC LIMIT ?"
        args.append(limit)
        return [self._row(r, ["config"]) for r in self.db.execute(sql, args).fetchall()]

    def update_job(self, jid: str, **kw):
        kw["updated_at"] = time.time()
        sets = ",".join(f"{k}=?" for k in kw)
        self._exec(f"UPDATE jobs SET {sets} WHERE id=?", (*kw.values(), jid))

    def delete_job(self, jid: str):
        with self._lock:
            for t in ("tasks", "events"):
                self.db.execute(f"DELETE FROM {t} WHERE job_id=?", (jid,))
            self.db.execute("DELETE FROM jobs WHERE id=?", (jid,))
            self.db.commit()

    # ---------------------------------------------------------- tasks
    TASK_JSON = ["inputs", "input_meta", "planned", "outputs", "warnings", "committed"]

    def tasks(self, jid: str) -> list[dict]:
        return [self._row(r, self.TASK_JSON) for r in
                self.db.execute("SELECT * FROM tasks WHERE job_id=? ORDER BY seq", (jid,)).fetchall()]

    def task(self, tid: str) -> dict | None:
        return self._row(self.db.execute("SELECT * FROM tasks WHERE id=?", (tid,)).fetchone(), self.TASK_JSON)

    def update_task(self, tid: str, **kw):
        for k in list(kw):
            if k in self.TASK_JSON and not isinstance(kw[k], str) and kw[k] is not None:
                kw[k] = json.dumps(kw[k], ensure_ascii=False)
        sets = ",".join(f"{k}=?" for k in kw)
        self._exec(f"UPDATE tasks SET {sets} WHERE id=?", (*kw.values(), tid))

    def counts(self, jid: str) -> dict:
        rows = self.db.execute("SELECT status, COUNT(*) n FROM tasks WHERE job_id=? GROUP BY status", (jid,)).fetchall()
        return {r["status"]: r["n"] for r in rows}

    # ---------------------------------------------------------- events
    def event(self, jid, tid, phase, level, message, action=None):
        self._exec("INSERT INTO events(job_id,task_id,ts,phase,level,message,action) VALUES(?,?,?,?,?,?,?)",
                   (jid, tid, time.time(), phase, level, message, action))

    def events(self, jid: str, limit: int = 500) -> list[dict]:
        return [dict(r) for r in self.db.execute("SELECT * FROM events WHERE job_id=? ORDER BY id DESC LIMIT ?",
                                                 (jid, limit)).fetchall()]

    # ---------------------------------------------------------- presets
    def presets(self) -> list[dict]:
        return [self._row(r, ["data"]) for r in self.db.execute("SELECT * FROM presets ORDER BY builtin DESC, name")]

    def preset(self, pid: str) -> dict | None:
        return self._row(self.db.execute("SELECT * FROM presets WHERE id=?", (pid,)).fetchone(), ["data"])

    def save_preset(self, data: dict, pid: str | None = None, builtin: bool = False) -> dict:
        now = time.time()
        pid = pid or data.get("id") or uuid.uuid4().hex[:10]
        cur = self.preset(pid)
        version = (cur["version"] + 1) if cur else 1
        data = {**data, "id": pid, "version": version}
        with self._lock:
            if cur:
                self.db.execute("UPDATE presets SET name=?, version=?, data=?, updated_at=?, schema_version=? WHERE id=?",
                                (data["name"], version, json.dumps(data, ensure_ascii=False), now, SCHEMA_VERSION, pid))
            else:
                self.db.execute("INSERT INTO presets VALUES(?,?,?,?,?,?,?,?)",
                                (pid, data["name"], version, SCHEMA_VERSION, json.dumps(data, ensure_ascii=False),
                                 1 if builtin else 0, now, now))
            self.db.execute("INSERT OR REPLACE INTO preset_versions VALUES(?,?,?,?)",
                            (pid, version, json.dumps(data, ensure_ascii=False), now))
            self.db.commit()
        return self.preset(pid)

    def preset_versions(self, pid: str) -> list[dict]:
        return [self._row(r, ["data"]) for r in self.db.execute(
            "SELECT * FROM preset_versions WHERE preset_id=? ORDER BY version DESC", (pid,))]

    def delete_preset(self, pid: str):
        with self._lock:
            self.db.execute("DELETE FROM presets WHERE id=? AND builtin=0", (pid,))
            self.db.commit()

    # ---------------------------------------------------------- watch
    def watch_rules(self) -> list[dict]:
        return [self._row(r, ["config"]) for r in self.db.execute("SELECT * FROM watch_rules ORDER BY created_at")]

    def save_watch_rule(self, rule: dict) -> dict:
        rid = rule.get("id") or uuid.uuid4().hex[:10]
        cfg = {k: v for k, v in rule.items() if k not in ("id", "name", "folder", "enabled")}
        self._exec("INSERT OR REPLACE INTO watch_rules(id,name,folder,config,enabled,created_at) VALUES(?,?,?,?,?,?)",
                   (rid, rule.get("name") or Path(rule["folder"]).name, rule["folder"],
                    json.dumps(cfg, ensure_ascii=False), 1 if rule.get("enabled", True) else 0, time.time()))
        return self._row(self.db.execute("SELECT * FROM watch_rules WHERE id=?", (rid,)).fetchone(), ["config"])

    def delete_watch_rule(self, rid: str):
        with self._lock:
            self.db.execute("DELETE FROM watch_rules WHERE id=?", (rid,))
            self.db.execute("DELETE FROM watch_seen WHERE rule_id=?", (rid,))
            self.db.commit()

    def seen(self, rid: str, fp: str) -> bool:
        return self.db.execute("SELECT 1 FROM watch_seen WHERE rule_id=? AND fingerprint=?", (rid, fp)).fetchone() is not None

    def mark_seen(self, rid, fp, path, job_id, status="queued"):
        self._exec("INSERT OR REPLACE INTO watch_seen VALUES(?,?,?,?,?,?)", (rid, fp, path, time.time(), job_id, status))

    def seen_list(self, rid: str, limit=200) -> list[dict]:
        return [dict(r) for r in self.db.execute(
            "SELECT * FROM watch_seen WHERE rule_id=? ORDER BY processed_at DESC LIMIT ?", (rid, limit))]

    def purge_unkept(self):
        """Xoá hẳn các lô đã xong được chạy khi tắt "Lưu lịch sử trên máy" (gọi lúc mở ứng dụng)."""
        rows = self.db.execute(f"SELECT id FROM jobs WHERE config LIKE ? AND status IN ({','.join('?' * len(FINAL_JOB))})",
                               (NO_HISTORY_MARK, *FINAL_JOB)).fetchall()
        for j in rows:
            self.delete_job(j["id"])
        return len(rows)

    def purge_history(self, days: int):
        cutoff = time.time() - days * 86400
        for j in self.db.execute("SELECT id FROM jobs WHERE created_at<?", (cutoff,)).fetchall():
            self.delete_job(j["id"])
