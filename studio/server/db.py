"""SQLite: users, sessions, jobs and the operation log. Rebuildable state only — creative data lives in workspace/."""
import json
import sqlite3
import threading
import time

from .config import VAR

_local = threading.local()
SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  name TEXT PRIMARY KEY, display TEXT, role TEXT NOT NULL DEFAULT 'editor',  -- admin | editor | viewer
  pw_hash TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user TEXT NOT NULL, created REAL NOT NULL, seen REAL NOT NULL);
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, project TEXT, episode TEXT, args TEXT,
  priority INTEGER NOT NULL DEFAULT 50, state TEXT NOT NULL DEFAULT 'queued',  -- queued | running | done | failed | cancelled
  actor TEXT, created REAL NOT NULL, started REAL, finished REAL, progress TEXT, error TEXT,
  ord REAL);   -- place among jobs of the same priority (none: the id), see jobs.move
CREATE TABLE IF NOT EXISTS ops (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL NOT NULL, actor TEXT NOT NULL, via TEXT NOT NULL,
  op TEXT NOT NULL, target TEXT, detail TEXT, commit_sha TEXT);
"""


_init_lock = threading.Lock()
_ready = False


def conn():
    """One connection per thread. The first one creates the database (WAL mode + tables) while the others wait:
    on a brand-new file two threads switching to WAL at once fail with "database is locked"."""
    global _ready
    c = getattr(_local, "c", None)
    if c is None:
        with _init_lock:
            VAR.mkdir(parents=True, exist_ok=True)
            c = sqlite3.connect(VAR / "studio.db", timeout=30, isolation_level=None)
            c.row_factory = sqlite3.Row
            if not _ready:
                c.execute("PRAGMA journal_mode=WAL")
                c.executescript(SCHEMA)
                if "ord" not in {r["name"] for r in c.execute("PRAGMA table_info(jobs)")}:   # a database from before 2026-12-31
                    c.execute("ALTER TABLE jobs ADD COLUMN ord REAL")
                _ready = True
        _local.c = c
    return c


def q(sql, *args):
    return [dict(r) for r in conn().execute(sql, args).fetchall()]


def one(sql, *args):
    r = conn().execute(sql, args).fetchone()
    return dict(r) if r else None


def run(sql, *args):
    return conn().execute(sql, args).lastrowid


def log_op(actor, via, op, target, detail=None, commit=None):
    run("INSERT INTO ops(ts, actor, via, op, target, detail, commit_sha) VALUES (?,?,?,?,?,?,?)",
        time.time(), actor, via, op, target, json.dumps(detail, ensure_ascii=False) if detail is not None else None, commit)
