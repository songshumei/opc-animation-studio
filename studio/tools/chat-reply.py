#!/usr/bin/env python3
"""For the AI session: append a reply to the shared conversation. Text comes from stdin.
    python3 studio/tools/chat-reply.py [--to 12] [--thinking] < reply.md
--thinking only marks the AI as busy (no message)."""
import argparse, json, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import chat  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--to", type=int)
ap.add_argument("--thinking", action="store_true")
a = ap.parse_args()
st = {"seen": time.time(), "who": "AI 助手", "state": "thinking" if a.thinking else "idle", "on": a.to}
if not a.thinking:
    text = sys.stdin.read().strip()
    if not text:
        sys.exit("空回复")
    m = chat.append("ai", "AI 助手", text, reply_to=a.to)
    print(f"已回复 #{m['id']}")
chat.DIR.mkdir(parents=True, exist_ok=True)
chat.AGENT.write_text(json.dumps(st, ensure_ascii=False), encoding="utf-8")
