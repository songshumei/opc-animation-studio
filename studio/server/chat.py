"""The shared conversation: var/chat/main.jsonl, one message per line.

The web page appends the user's messages; an AI session (an AI coding assistant, watching the file with
studio/tools/chat-watch.py) appends its replies with studio/tools/chat-reply.py. The file is plain text,
so any tool that can append a JSON line can take part. var/chat/agent.json is the AI side's heartbeat:
{"seen": <unix time>, "state": "idle" | "thinking", "on": <message id>}.
"""
import json
import threading
import time

from .config import VAR

DIR = VAR / "chat"
LOG = DIR / "main.jsonl"
AGENT = DIR / "agent.json"
_lock = threading.Lock()


def read(after: int = 0, limit: int = 300) -> list[dict]:
    if not LOG.exists():
        return []
    out = []
    for line in LOG.read_text(encoding="utf-8").splitlines():
        try:
            m = json.loads(line)
        except json.JSONDecodeError:
            continue
        if m.get("id", 0) > after:
            out.append(m)
    return out[-limit:]


def append(role: str, who: str, text: str, context: dict | None = None, reply_to: int | None = None) -> dict:
    DIR.mkdir(parents=True, exist_ok=True)
    with _lock:
        last = read(limit=1)
        m = {"id": (last[-1]["id"] + 1) if last else 1, "ts": round(time.time(), 1), "role": role, "who": who, "text": text}
        if context:
            m["context"] = context
        if reply_to:
            m["reply_to"] = reply_to
        with LOG.open("a", encoding="utf-8") as f:
            f.write(json.dumps(m, ensure_ascii=False) + "\n")
    return m


def agent() -> dict:
    try:
        a = json.loads(AGENT.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"online": False, "state": "offline"}
    online = time.time() - a.get("seen", 0) < 45
    return {**a, "online": online, "state": a.get("state", "idle") if online else "offline"}


def mtime() -> tuple:
    return tuple(p.stat().st_mtime_ns if p.exists() else 0 for p in (LOG, AGENT))
