"""Push events to every open browser tab (WebSocket). Safe to call from worker threads."""
import asyncio
import json

_clients: set = set()
_loop: asyncio.AbstractEventLoop | None = None


def bind(loop):
    global _loop
    _loop = loop


async def register(ws):
    _clients.add(ws)


def unregister(ws):
    _clients.discard(ws)


async def _send_all(msg: str):
    dead = []
    for ws in list(_clients):
        try:
            await ws.send_text(msg)
        except Exception:
            dead.append(ws)
    for ws in dead:
        _clients.discard(ws)


def publish(event: dict):
    if _loop is None:
        return
    msg = json.dumps(event, ensure_ascii=False, default=str)
    asyncio.run_coroutine_threadsafe(_send_all(msg), _loop)
