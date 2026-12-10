#!/usr/bin/env python3
"""For the AI session (an AI coding assistant): watch the shared conversation and print each new user message as one line.
Keeps var/chat/agent.json fresh so the page shows the AI as online. Run under a monitor:
    python3 studio/tools/chat-watch.py
Messages already printed are remembered in var/chat/.cursor, so a restart doesn't repeat them;
messages that arrived while nobody was watching are printed on start."""
import json, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import chat  # noqa: E402

CUR = chat.DIR / ".cursor"


def beat(state=None, on=None):
    chat.DIR.mkdir(parents=True, exist_ok=True)
    try:
        a = json.loads(chat.AGENT.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        a = {}
    a["seen"] = time.time()
    a["who"] = "AI 助手"
    if state:
        a["state"], a["on"] = state, on
    a.setdefault("state", "idle")
    chat.AGENT.write_text(json.dumps(a, ensure_ascii=False), encoding="utf-8")


cursor = int(CUR.read_text(encoding="utf-8")) if CUR.exists() else 0
last_beat = 0
while True:
    new = [m for m in chat.read(cursor) if m["role"] == "user"]
    for m in new:
        ctx = m.get("context") or {}
        ids = ",".join(f"{k}={ctx[k]}" for k in ("project", "episode", "scene", "line", "shot") if ctx.get(k))
        where = (f"{ctx['where']} [{ids}]" if ctx.get("where") else "/".join(x for x in (ctx.get("project"), ctx.get("episode"), ctx.get("shot")) if x)) or ctx.get("path", "")
        text = m["text"].replace("\n", " ⏎ ")
        print(f"CHAT #{m['id']} {m['who']}{' @' + where if where else ''}: {text}", flush=True)
        beat("thinking", m["id"])
        last_beat = time.time()
    msgs = chat.read(cursor)
    if msgs:
        cursor = msgs[-1]["id"]
        CUR.write_text(str(cursor), encoding="utf-8")
    if time.time() - last_beat > 10:
        beat()
        last_beat = time.time()
    time.sleep(1)
