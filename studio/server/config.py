import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
from paths import (CACHE, EXPORTS, PROJECTS, LIBRARY, MEDIA, PUBLIC, RENDER, ROOT, STUDIO, VAR, WS,  # noqa: E402,F401
                   episode_cache, episode_dir, episode_export, env)

WEB_DIST = STUDIO / "web" / "dist"
HOST = env("STUDIO_HOST", "127.0.0.1")
PORT = int(env("STUDIO_PORT", "8686"))
# Login: STUDIO_LOGIN = on | off. Unset: off when the server only listens on this machine (one person, no network
# exposure), on otherwise. With login off every request acts as the local admin.
PUBLIC_PORT = int(env("STUDIO_PUBLIC_PORT", "") or 0)   # https for the internet (server/run.py); login cannot be switched off then
NO_LOGIN = not PUBLIC_PORT and (env("STUDIO_LOGIN", "") or ("off" if HOST in ("127.0.0.1", "localhost", "::1") else "on")).lower() == "off"
AUTO_DRAFT_DELAY = 3.0   # seconds of quiet after an edit before drafts are queued
