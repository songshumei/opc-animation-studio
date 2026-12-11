"""Notice every change to the workspace — from the web page, an AI (MCP or editing files), or a hand edit —
and propagate it the same way: commit stray edits, refresh the affected episode (status only: the preview is drawn live; videos are rendered on request)."""
import threading
import time
from pathlib import Path

from . import chat, hub, jobs, workspace
from .config import AUTO_DRAFT_DELAY, LIBRARY, PROJECTS, RENDER

POLL = 1.5


def _code_snapshot():
    out = {}
    for f in (RENDER / "src").rglob("*.ts*"):
        out[str(f)] = f.stat().st_mtime_ns
    return out


def _episode_of(path: str):
    p = Path(path)
    try:
        parts = p.relative_to(PROJECTS).parts
    except ValueError:
        return None
    if len(parts) >= 3 and parts[1] == "episodes":
        return parts[0], parts[2]
    return None


def loop():
    snap = {**workspace.snapshot_mtimes(), **_code_snapshot()}
    pending: set[str] = set()
    last_change = 0.0
    chat_m = chat.mtime()
    while True:
        time.sleep(POLL)
        cm = chat.mtime()
        if cm != chat_m:  # a reply (or heartbeat) from the AI side
            if cm[0] != chat_m[0]:
                hub.publish({"type": "chat"})
            if cm[1] != chat_m[1]:
                hub.publish({"type": "chat_agent", "agent": chat.agent()})
            chat_m = cm
        cur = {**workspace.snapshot_mtimes(), **_code_snapshot()}
        changed = {k for k in cur.keys() | snap.keys() if cur.get(k) != snap.get(k)}
        snap = cur
        if changed:
            pending |= changed
            last_change = time.time()
            own = all(c in workspace.OWN_WRITES and workspace.OWN_WRITES[c] == cur.get(c) for c in changed)
            for c in changed:
                workspace.OWN_WRITES.pop(c, None)
            hub.publish({"type": "fs", "own": own, "paths": [str(Path(c).relative_to(PROJECTS.parent.parent)) for c in changed][:50]})
            continue
        if not pending or time.time() - last_change < AUTO_DRAFT_DELAY:
            continue
        # quiet for a while: settle the batch
        hub.publish({"type": "history"})  # (the 版本 view lists the uncommitted changes; nothing is committed here)
        eps = {e for e in map(_episode_of, pending) if e}
        for x in pending:  # project settings (defaults) feed every episode of the project
            xp = Path(x)
            if xp.name == "project.toml" and xp.parent.parent == PROJECTS:
                for pr in workspace.projects():
                    if pr["id"] == xp.parent.name:
                        eps |= {(pr["id"], ep["id"]) for ep in pr["episodes"]}
        global_change = any(str(LIBRARY) in p or str(RENDER) in p for p in pending)
        if global_change:
            for pr in workspace.projects():
                for ep in pr["episodes"]:
                    eps.add((pr["id"], ep["id"]))
        for (p, e) in eps:
            jobs.enqueue("refresh", p, e, {"auto_draft": False})  # preview is live: only refresh the status
        pending.clear()


def start():
    threading.Thread(target=loop, daemon=True, name="watcher").start()
