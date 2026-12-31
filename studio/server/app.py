"""Studio web server: the operations API, live events, media files and the web app.

  .venv/bin/python -m uvicorn server.app:app --app-dir studio      (use studio/tools/start.sh)
"""
import asyncio
import json
import os
import secrets
import re

from fastapi import Body, FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

from . import auth, chat, db, hub, jobs, vc, watcher, wb, workflow, workspace
from .config import CACHE, EXPORTS, MEDIA, PROJECTS, PUBLIC, ROOT, WEB_DIST, episode_dir

import project  # noqa: E402  (studio/pipeline, on sys.path via config)
import genres  # noqa: E402
import blocks  # noqa: E402
import fxlib  # noqa: E402

app = FastAPI(title="Studio", docs_url=None, redoc_url=None, openapi_url=None)
COOKIE = "studio_session"
OPEN_PATHS = {"/login", "/api/login", "/favicon.ico"}


# ---------------- auth ----------------

@app.middleware("http")
async def require_login(request: Request, call_next):
    path = request.url.path
    if path in OPEN_PATHS or path.startswith("/assets/login"):
        return await call_next(request)
    user = auth.user_for(request.cookies.get(COOKIE))
    if not user:
        if path.startswith(("/api/", "/files/", "/rp/")):
            return JSONResponse({"error": "请先登录"}, status_code=401)
        return RedirectResponse("/login")
    request.state.user = user
    r = await call_next(request)
    if path == "/" and (tok := request.cookies.get(COOKIE)):   # each visit: the login lasts on from here
        _keep(r, request, tok)
    # only for who is logged in: a proxy in front (Cloudflare keeps pictures and videos by itself) must not store it
    cc = r.headers.get("cache-control", "").replace("public, ", "")
    r.headers["Cache-Control"] = f"private, {cc}" if cc else "private"
    return r


def _keep(r, request, tok):
    r.set_cookie(COOKIE, tok, httponly=True, samesite="lax", secure=request.url.scheme == "https", max_age=auth.SESSION_DAYS * 86400)


def _block_opt(k, v):
    """One block for the page (积木箱 picker): its tags, preview, anchors and parameter names."""
    pv = blocks.preview(k)
    return {**{x: v.get(x) for x in ("zh", "en", "dim", "genres", "scope", "project", "shelves", "layer", "what", "anchors", "stick_of")},
            "preview": f"/files/blocks/{pv.relative_to(blocks.BOX).as_posix()}" if pv else None,
            "params": {n: d.get("zh", n) for n, d in blocks.params(k).items()}, "example": blocks.example(k)}

def actor(request: Request, write=True) -> str:
    u = request.state.user
    if write and u["role"] == "viewer":
        raise HTTPException(403, "只读账号不能修改")
    return u["display"] or u["name"]


def via(request: Request) -> str:
    return request.headers.get("x-studio-via", "web")


@app.get("/login")
def login_page():
    from .config import NO_LOGIN
    if NO_LOGIN:
        return RedirectResponse("/")
    return HTMLResponse(LOGIN_HTML)


@app.post("/api/login")
def api_login(request: Request, body: dict = Body(...)):
    ip = auth.address(request)
    tok = auth.login(str(body.get("name", "")), str(body.get("password", ""))[:200], ip)
    if not tok:
        wait = auth.locked(ip)
        raise HTTPException(429 if wait else 401, f"密码错的次数太多，{wait} 分钟后再试 · Too many attempts, try again in {wait} min" if wait else "用户名或密码不对 · Wrong name or password")
    r = JSONResponse({"ok": True})
    _keep(r, request, tok)
    return r


@app.post("/api/logout")
def api_logout(request: Request):
    auth.logout(request.cookies.get(COOKIE, ""))
    r = JSONResponse({"ok": True})
    r.delete_cookie(COOKIE)
    return r


@app.get("/api/me")
def me(request: Request):
    return request.state.user


@app.post("/api/password")
def change_password(request: Request, body: dict = Body(...)):
    u = request.state.user
    row = db.one("SELECT pw_hash FROM users WHERE name=?", u["name"])
    if not row or not auth.check_pw(body.get("old", ""), row["pw_hash"]):
        raise HTTPException(403, "原密码不对")
    new = body.get("new", "")
    if len(new) < 10:
        raise HTTPException(400, "新密码至少 10 位")
    auth.set_password(u["name"], new)  # also signs out every session of this user
    tok = auth.login(u["name"], new, auth.address(request))
    r = JSONResponse({"ok": True})
    _keep(r, request, tok)
    return r


# ---------------- errors ----------------

@app.exception_handler(workspace.Conflict)
def on_conflict(_, e: workspace.Conflict):
    return JSONResponse({"error": str(e), "conflict": True, "current": e.current}, status_code=409)


@app.exception_handler(workspace.Invalid)
def on_invalid(_, e: workspace.Invalid):
    return JSONResponse({"error": str(e)}, status_code=400)


def _op(request, op, target, detail, result):
    db.log_op(actor(request), via(request), op, target, detail, (result or {}).get("commit") if isinstance(result, dict) else result)
    hub.publish({"type": "history"})
    return result


# ---------------- workspace ----------------

@app.get("/api/projects")
def api_projects():
    return workspace.projects()


@app.post("/api/projects")
def api_new_project(request: Request, body: dict = Body(...)):
    # the folder name is an internal short random id; people only see the title
    title = (body.get("title") or "").strip()
    if not title:
        raise workspace.Invalid("请填项目名称")
    if any(p["title"] == title for p in workspace.projects()):
        raise workspace.Invalid(f"已经有叫「{title}」的项目了")
    while True:
        pid = "p" + secrets.token_hex(4)
        d = PROJECTS / pid
        if not d.exists():
            break
    (d / "episodes").mkdir(parents=True)
    fields = {k: body[k] for k in ("pitch", "episodes", "minutes", "lang", "genre") if body.get(k) not in (None, "")}
    if fields.get("lang", "zh") not in dict(project.LANGS):
        raise workspace.Invalid("不支持的语言")
    f = project.create(pid, title or pid, **fields)
    return _op(request, "new_project", pid, body, {"id": pid, "title": title, "commit": None})


NEW_SCRIPT = '''[episode]
title = "{title}"
code = "{title}"
# 配音、语速、配乐、画风没写的，用项目设置里的默认值；要单独设置就在这里写 voice / rate / bgm / bgm_volume

[style]
prompt = ""   # 留空 = 用项目的统一画风

[segments]   # 段的标题（编号 → 标题）；段的规划在下面的 [[segment]]，场在 [[scene]]，旁白在 [[line]]

[questions]
'''


@app.get("/api/projects/{p}")
def api_project(p: str):
    workspace.check_id(p)
    f = project.path(p)
    if not (PROJECTS / p).is_dir():
        raise HTTPException(404, "没有这个项目")
    eps = []
    for e in next((x["episodes"] for x in workspace.projects() if x["id"] == p), []):
        st = jobs._status.get((p, e["id"]))
        sh = (st or {}).get("shots", [])
        eps.append({**e, "shots": len(sh), "approved": sum(1 for x in sh if x.get("approved")),
                    "stale": sum(1 for x in sh if x.get("draft") != "fresh"), "total": (st or {}).get("total"),
                    "exported": bool((st or {}).get("ep_full_url"))})
    fl = workflow.flow(p)
    bgms = sorted(str(x.relative_to(MEDIA)) for x in (MEDIA / "bgm").glob("*") if x.suffix.lower() in (".mp3", ".m4a", ".wav", ".ogg"))
    return {"id": p, "config": project.load(p), "version": workspace.version_of(f), "path": workspace.rel(f) if f.exists() else None,
            "episodes": eps,
            "flow": fl, "hint": workflow.hint(fl["next"]),
            "options": {"voices": project.VOICES, "gates": project.GATES, "levels": project.LEVELS, "bgms": bgms,
                        "hook_kinds": project.HOOK_KINDS, "langs": project.LANGS, "genres": genres.available(),
                        "blocks": {k: _block_opt(k, v) for k, v in blocks.templates().items()},
                        "block_shelves": blocks.shelves()},
            "genre": genres.for_project(p)}


# ---------------- AI conversation (shared file, see server/chat.py) ----------------

@app.get("/api/chat")
def api_chat(after: int = 0):
    return {"messages": chat.read(after), "agent": chat.agent()}


@app.post("/api/chat")
def api_chat_send(request: Request, body: dict = Body(...)):
    text = (body.get("text") or "").strip()
    if not text:
        raise workspace.Invalid("消息是空的")
    if len(text) > 20000:
        raise workspace.Invalid("消息太长")
    ctx = {k: v for k, v in (body.get("context") or {}).items() if k in ("project", "episode", "scene", "line", "shot", "path", "where") and isinstance(v, str)}
    m = chat.append("user", actor(request), text, ctx)
    hub.publish({"type": "chat"})
    return m


@app.get("/api/voice-sample")
def voice_sample(voice: str, rate: str = "+0%"):
    """A short sample of a narrator voice, generated once and cached."""
    import hashlib
    from voice import tts
    if voice not in {v for v, _ in project.VOICES} or not re.fullmatch(r"[+-]\d{1,2}%", rate):
        raise workspace.Invalid("不支持的声音或语速")
    f = CACHE / "voice-samples" / f"{hashlib.sha1(f'{voice}{rate}'.encode()).hexdigest()[:12]}.mp3"
    text = {"en": "Three thousand years ago, a man ordered the death of his own brother. And it all began with a locked bronze box."}
    tts(text.get(project.voice_lang(voice), "三千年前，一个男人下令，处死了自己的亲哥哥。而这一切，要从一只被锁起来的铜匣子说起。"), f, voice, rate)
    return {"url": f"/files/cache/{f.relative_to(CACHE)}"}


# ---------------- workbench (系列 → 集 → 段 → 场 → 句 on one page, with undo) ----------------

@app.get("/api/wb/{p}")
def api_wb(p: str):
    out = wb.load(p)
    info = api_project(p)
    out["flow"], out["hint"], out["options"], out["genre"] = info["flow"], info["hint"], info["options"], info["genre"]
    out["own_settings"] = {}
    for ep in out["episodes"]:
        ep["status"] = jobs.status(p, ep["episode"])
        ep["status_error"] = None if ep["status"] else jobs.status_error(p, ep["episode"])
        own = wb.own_settings(p, ep["episode"])
        if own:   # shown in 系列设置: the project default for these does not reach this episode
            out["own_settings"][ep["episode"]] = own
    return out


@app.post("/api/episodes/{p}/{e}/follow-defaults")
def api_follow_defaults(p: str, e: str, request: Request, body: dict = Body(...)):
    """keys: which of voice / rate / bgm / bgm_volume the episode stops setting itself."""
    _ep(p, e)
    r = wb.follow_defaults(p, e, list(body.get("keys") or []), actor(request))
    jobs.enqueue("refresh", p, e, {"auto_draft": False}, actor(request))
    return _op(request, "follow_defaults", f"{p}/{e}", body, r)


@app.post("/api/wb/{p}/ops/{e}")
def api_wb_ops(p: str, e: str, request: Request, body: dict = Body(...)):
    _ep(p, e)
    r = wb.apply_ops(p, e, body.get("ops") or [], body.get("base"), actor(request))
    if any(str(o.get("op", "")).startswith("music_") for o in body.get("ops") or []):
        jobs.enqueue("refresh", p, e, {"auto_draft": False}, actor=actor(request))   # the clips move on the timeline at once
    return _op(request, "wb_ops", f"{p}/{e}", body.get("ops"), r)


@app.post("/api/wb/{p}/shots/{e}")
def api_wb_shots(p: str, e: str, request: Request, body: dict = Body(...)):
    """The timeline edits objects inside shots: {shots: {id: [ops]}, label} (see wb.patch_shots)."""
    _ep(p, e)
    r = wb.patch_shots(p, e, body.get("shots") or {}, body.get("label") or "", actor(request))
    jobs.enqueue("refresh", p, e, {"auto_draft": False}, actor=actor(request))
    return _op(request, "wb_shots", f"{p}/{e}", body.get("shots"), r)


@app.get("/api/sounds")
def api_sounds():
    """The music library (media/bgm, with tempo and length when a beat map exists) and the sound effects (render/public/sfx)."""
    import beats
    music = []
    for x in sorted((MEDIA / "bgm").glob("*")):
        if x.suffix.lower() not in (".mp3", ".m4a", ".wav", ".ogg"):
            continue
        side = beats.sidecar(x)
        bm = {}
        if side.is_file():
            try:
                bm = json.loads(side.read_text(encoding="utf-8"))
            except ValueError:
                bm = {}
        music.append({"file": str(x.relative_to(MEDIA)), "name": x.stem, "url": f"/files/media/{x.relative_to(MEDIA)}",
                      "bpm": bm.get("bpm"), "secs": bm.get("duration")})
    sfx, secs = [], {}
    import wave
    for x in sorted((PUBLIC / "sfx").glob("*.wav")):
        sfx.append(x.stem)
        try:   # how long each sound plays: the timeline stacks sounds that overlap onto separate tracks
            with wave.open(str(x)) as w:
                secs[x.stem] = round(w.getnframes() / (w.getframerate() or 1), 3)
        except (wave.Error, EOFError, OSError):
            pass
    return {"music": music, "sfx": sfx, "sfx_secs": secs}


@app.post("/api/wb/{p}/project")
def api_wb_project(p: str, request: Request, body: dict = Body(...)):
    r = wb.set_project(p, body.get("fields") or {}, body.get("base"), actor(request))
    if r.pop("defaults"):  # voice / music / style feed every episode: recompute their status (no auto re-render)
        for e in wb._episodes(p):
            jobs.enqueue("refresh", p, e, {"auto_draft": False}, actor=actor(request))
    return _op(request, "wb_project", p, body.get("fields"), r)


@app.post("/api/wb/{p}/story")
def api_wb_story(p: str, request: Request, body: dict = Body(...)):
    r = wb.set_story(p, body.get("key", ""), body.get("text", ""), body.get("base"), actor(request))
    return _op(request, "wb_story", f"{p}/{body.get('key')}", None, r)


@app.post("/api/wb/{p}/knowledge")
def api_wb_knowledge(p: str, request: Request, body: dict = Body(...)):
    workspace.check_id(p)
    r = wb.set_knowledge(p, body.get("text", ""), body.get("base"), actor(request))
    return _op(request, "wb_knowledge", p, None, r)


@app.post("/api/wb/undo")
def api_wb_undo(request: Request, body: dict = Body(...)):
    r = wb.undo(body.get("token", ""), bool(body.get("redo")), actor(request))
    for e in r["episodes"]:
        jobs.enqueue("refresh", r["project"], e, {"auto_draft": False}, actor=actor(request))   # as after the edit itself: what the page shows of the shots
    return _op(request, "wb_redo" if body.get("redo") else "wb_undo", r["project"], r["label"], r)


@app.get("/api/projects/{p}/estimate")
def api_project_estimate(p: str):
    workspace.check_id(p)
    return workflow.estimate(p)


@app.get("/api/projects/{p}/upstream-diff")
def api_upstream_diff(p: str, step: str):
    return {"step": step, "name": workflow._name(step), "changes": workflow.upstream_diff(p, step)}


@app.get("/api/projects/{p}/downstream-diff")
def api_downstream_diff(p: str, step: str):
    return {"step": step, "name": workflow._name(step), **workflow.self_diff(p, step)}


@app.post("/api/projects/{p}/approve")
def api_project_approve(p: str, request: Request, body: dict = Body(...)):
    """Approve (or un-approve) a stage: body {step: "story" | "knowledge" | "ep01.segments" | "ep01.scenes" | "ep01.lines" | "ep01.shots", on: bool}"""
    workspace.check_id(p)
    r = workflow.approve(p, body.get("step", ""), bool(body.get("on")), actor(request))
    return _op(request, "approve_stage", f"{p}:{body.get('step')}", body, r)


@app.put("/api/projects/{p}")
def api_project_save(p: str, request: Request, body: dict = Body(...)):
    """body: {fields: {"title": .., "generate.humor": .., "defaults.voice": ..}, base: version}"""
    import tomlkit
    workspace.check_id(p)
    f = project.path(p)
    if not f.exists():
        project.create(p, p)
    doc = tomlkit.parse(f.read_text(encoding="utf-8"))
    fields = body.get("fields") or {}
    allowed = {"title", "pitch", "lang", "audience", "episodes", "minutes"} | {f"generate.{k}" for k in project.DEFAULTS["generate"]} \
        | {f"defaults.{k}" for k in project.DEFAULTS["defaults"]}
    bad = set(fields) - allowed
    if bad:
        raise workspace.Invalid(f"不认识的设置：{'、'.join(sorted(bad))}")
    if "lang" in fields:
        if fields["lang"] not in dict(project.LANGS):
            raise workspace.Invalid("不支持的语言")
        cur = fields.get("defaults.voice") or doc.get("defaults", {}).get("voice", "")
        if project.voice_lang(cur) != fields["lang"]:   # a Chinese voice can't read an English script: switch to that language's voice
            fields = {**fields, "defaults.voice": project.VOICE_DEFAULT[fields["lang"]]}
    project.update_doc(doc, fields)
    r = workspace.write_file(workspace.rel(f), tomlkit.dumps(doc), body.get("base"), actor(request),
                             f"项目 {p} 设置：改 " + "、".join(fields)[:80])
    # defaults (voice, music, style) feed every episode: recompute their status (no auto re-render)
    for e in next((x["episodes"] for x in workspace.projects() if x["id"] == p), []):
        jobs.enqueue("refresh", p, e["id"], {"auto_draft": False}, actor=actor(request))
    return _op(request, "project_settings", p, body, r)


@app.post("/api/projects/{p}/episodes")
def api_new_episode(p: str, request: Request, body: dict = Body(...)):
    eid, title = body.get("id", ""), body.get("title", "")
    workspace.check_id(p)
    workspace.check_id(eid, "剧集编号")
    d = episode_dir(p, eid)
    if d.exists():
        raise workspace.Invalid(f"剧集 {eid} 已存在")
    (d / "shots").mkdir(parents=True)
    r = wb.new_episode(p, eid, NEW_SCRIPT.format(title=(title or eid).replace('"', "'")), actor(request))
    return _op(request, "new_episode", f"{p}/{eid}", body, r)


@app.post("/api/episodes/{p}/{e}/split")
def api_split_episode(p: str, e: str, request: Request, body: dict = Body(...)):
    """From segment `seg` on, into a new episode `id` (title optional)."""
    _ep(p, e)
    new = body.get("id", "")
    workspace.check_id(new, "剧集编号")
    r = wb.split_episode(p, e, str(body.get("seg", "")), new, (body.get("title") or "").strip(), actor(request))
    for x in (e, new):
        jobs.enqueue("refresh", p, x, {"auto_draft": False}, actor(request))
    return _op(request, "split_episode", f"{p}/{e}", body, r)


def _dir_mb(d) -> float:
    return sum(f.stat().st_size for f in d.rglob("*") if f.is_file()) / 2**20 if d.is_dir() else 0.0


def _project_jobs(p: str):
    """Render / export jobs of this project that are running or waiting (refresh jobs don't count: they are dropped)."""
    return db.q("SELECT id, kind, state FROM jobs WHERE project=? AND state IN ('running','queued') AND kind != 'refresh'", p)


@app.get("/api/projects/{p}/delete-info")
def api_project_delete_info(p: str):
    """What deleting a project removes: sizes of its rendered cache and exported videos, and any job in the way."""
    workspace.check_id(p, "项目编号")
    from .config import CACHE, EXPORTS
    d = workspace.PROJECTS / p
    if not d.is_dir():
        raise workspace.Invalid(f"没有这个项目：{p}")
    return {"title": workspace.project_title(p), "files": sum(1 for f in d.rglob("*") if f.is_file()),
            "files_mb": round(_dir_mb(d), 1), "cache_mb": round(_dir_mb(CACHE / "projects" / p), 1),
            "exports_mb": round(_dir_mb(EXPORTS / p), 1), "jobs": _project_jobs(p)}


@app.post("/api/projects/{p}/delete")
def api_project_delete(p: str, request: Request, body: dict = Body(...)):
    """Delete a project (body {confirm: the project's name}). Its files: undoable; its cache and exported videos: gone."""
    workspace.check_id(p, "项目编号")
    import shutil
    from .config import CACHE, EXPORTS, PUBLIC
    title = workspace.project_title(p)
    if (body.get("confirm") or "").strip() != title:
        raise workspace.Invalid("输入的项目名称不对，没有删除")
    if _project_jobs(p):
        raise workspace.Invalid("这个项目还有正在渲染或排队的任务：先在任务列表里取消，再删除")
    db.run("DELETE FROM jobs WHERE project=? AND state='queued' AND kind='refresh'", p)
    r = wb.delete_project(p, actor(request))
    freed = _dir_mb(CACHE / "projects" / p) + _dir_mb(EXPORTS / p)
    for x in (CACHE / "projects" / p, EXPORTS / p, PUBLIC / "proj" / p):
        shutil.rmtree(x, ignore_errors=True)
    hub.publish({"type": "projects"})
    return _op(request, "delete_project", p, None, {**r, "freed_mb": round(freed, 1)})


@app.delete("/api/projects/{p}/episodes/{eid}")
def api_del_episode(p: str, eid: str, request: Request):
    workspace.check_id(p)
    workspace.check_id(eid, "剧集编号")
    r = wb.delete_episode(p, eid, actor(request))
    return _op(request, "delete_episode", f"{p}/{eid}", None, r)


@app.get("/api/tree")
def api_tree():
    return workspace.tree()


@app.get("/api/file")
def api_file(path: str):
    return workspace.read_file(path)


@app.put("/api/file")
def api_write_file(request: Request, body: dict = Body(...)):
    r = workspace.write_file(body["path"], body["text"], body.get("base"), actor(request), body.get("message"))
    pe = re.match(r"projects/([^/]+)/episodes/([^/]+)/", str(body["path"]).replace(chr(92), "/"))
    if pe:   # an edit in the script editor: the timeline follows at once, not after the watcher's quiet period
        jobs.enqueue("refresh", pe[1], pe[2], {"auto_draft": False}, actor=actor(request))
    return _op(request, "write_file", body["path"], None, r)


# ---------------- 版本 ----------------

@app.get("/api/vc/status")
def api_vc_status():
    return vc.status()


@app.post("/api/vc/commit")
def api_vc_commit(request: Request, body: dict = Body(...)):
    r = vc.commit(body.get("message", ""), actor(request), body.get("project"), bool(body.get("shared")))
    return _op(request, "commit", body.get("project") or "*", {"message": r["message"]}, r)


@app.get("/api/vc/log")
def api_vc_log(skip: int = 0, limit: int = 100, project: str = ""):
    if project:
        workspace.check_id(project, "项目编号")
    return vc.log(min(max(limit, 1), 500), max(skip, 0), project or None)


@app.get("/api/vc/commit/{cid}")
def api_vc_commit_files(cid: str):
    return vc.commit_files(cid)


@app.get("/api/vc/file")
def api_vc_file(path: str, ref: str):
    return {"text": vc.file_text(path, ref)}


@app.post("/api/vc/discard")
def api_vc_discard(request: Request, body: dict = Body(...)):
    return _op(request, "discard", ",".join(body.get("paths", []))[:200], None, vc.discard(body.get("paths", [])))


@app.post("/api/vc/restore")
def api_vc_restore(request: Request, body: dict = Body(...)):
    r = vc.restore(body["commit"], body.get("path"))
    hub.publish({"type": "fs", "paths": []})
    return _op(request, "restore", f"{body['commit']}:{body.get('path') or '*'}", None, {"count": r["count"]})


@app.get("/api/history")
def api_history(path: str | None = None, limit: int = 50):
    return workspace.history(path, limit)


@app.get("/api/file-at")
def api_file_at(path: str, commit: str):
    return {"path": path, "commit": commit, "text": workspace.file_at(path, commit)}


@app.get("/api/ops")
def api_ops(limit: int = 100):
    return db.q("SELECT * FROM ops ORDER BY id DESC LIMIT ?", limit)


# ---------------- episodes ----------------

def _ep(p, e):
    workspace.check_id(p)
    workspace.check_id(e)
    return p, e


@app.get("/api/episodes/{p}/{e}")
def api_episode(p: str, e: str):
    _ep(p, e)
    out = workspace.episode(p, e)
    out["status"] = jobs.status(p, e)
    return out


@app.get("/api/episodes/{p}/{e}/status")
def api_status(p: str, e: str):
    _ep(p, e)
    st = jobs.status(p, e)
    if st is None:
        jobs.enqueue("refresh", p, e, {"auto_draft": False})
    return st or {"pending": True}


@app.get("/api/episodes/{p}/{e}/script.csv")
def api_script_csv(p: str, e: str):
    """The episode's narration as a spreadsheet (UTF-8 with BOM so Excel / WPS open the Chinese correctly)."""
    import csv
    import io
    try:
        import tomllib
    except ModuleNotFoundError:   # Python 3.10
        import tomli as tomllib
    from urllib.parse import quote
    _ep(p, e)
    d = tomllib.loads((episode_dir(p, e) / "script.toml").read_text(encoding="utf-8"))
    segs = d.get("segments", {})
    scenes = {s["id"]: s for s in d.get("scene", [])}
    st = jobs.status(p, e) or {}
    tm = {l["id"]: l for l in st.get("lines", [])}
    shots = {}
    nos = shot_numbers(st, {l["id"]: l for l in d.get("line", [])})
    lnos = line_numbers(d.get("line", []))
    for sh in st.get("shots", []):
        shots.setdefault(sh.get("line"), []).append(sh["id"])
    hms = lambda f: f"{int(f // 1800):02d}:{int(f / 30 % 60):02d}"
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["序号", "句号", "段", "场", "场的要点", "类型", "说话人", "台词", "成语", "成语出处", "原文", "原文出处", "开始", "时长(秒)", "镜头", "内部 ID"])
    for i, l in enumerate(d.get("line", []), 1):
        kind = "旁白自问" if l.get("ask") else ("角色台词" if l.get("who") and l["who"] != "旁白" else "旁白")
        sc = scenes.get(l.get("scene", ""), {})
        t = tm.get(l["id"])
        w.writerow([i, lnos.get(l["id"], l["id"]), f'{l.get("seg", "")} {segs.get(l.get("seg", ""), "")}'.strip(), l.get("scene", ""), sc.get("point", ""), kind,
                    l.get("who", "") if kind == "角色台词" else "", l.get("text", ""), l.get("idiom", ""), l.get("idiom_src", ""),
                    l.get("quote", ""), l.get("quote_src", ""), hms(t["from"]) if t else "", round(t["speech"] / 30, 1) if t else "",
                    " ".join(nos.get(x, x) for x in shots.get(l["id"], [])), l["id"]])
    title = d.get("episode", {}).get("title") or e
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(f'{title}-脚本.csv')}"})




def shot_numbers(st, lines) -> dict:
    """镜头编号 as people see them: {shot id: "2-05"} = segment 2, its 5th shot in story order (the web's shotno.ts does
    the same). Worked out from the order every time, never stored."""
    out, n = {}, {}
    for sh in sorted(st.get("shots", []), key=lambda s: s["from"]):
        seg = str(lines.get(sh.get("line"), {}).get("seg", ""))
        if not seg:
            continue
        k = str(int(seg)) if seg.isdigit() else seg
        n[k] = n.get(k, 0) + 1
        out[sh["id"]] = f"{k}-{n[k]:02d}"
    return out


def line_numbers(lines) -> dict:
    """句号 as people see them: {line id: "2-05"} = segment 2, its 5th line in story (file) order (web shotno.ts)."""
    out, n = {}, {}
    for l in lines:
        seg = str(l.get("seg", ""))
        if not seg:
            continue
        k = str(int(seg)) if seg.isdigit() else seg
        n[k] = n.get(k, 0) + 1
        out[l["id"]] = f"{k}-{n[k]:02d}"
    return out


def _shot_note(sid_path):
    """The 导演备注 a shot file carries in its header comments (what the picture should show)."""
    out, on = [], False
    for ln in sid_path.read_text(encoding="utf-8").splitlines():
        if not ln.startswith("#"):
            break
        t = ln[1:].strip()
        if t.startswith("导演备注："):
            on, t = True, t[len("导演备注："):]
        elif on and (not t or t.startswith("（")):
            break
        if on:
            out.append(t)
    return "\n".join(out)


@app.get("/api/episodes/{p}/{e}/storyboard.csv")
def api_storyboard_csv(p: str, e: str):
    """基础分镜表: one row per shot - which lines it covers, what the picture shows, what text is on screen. For review in Excel / WPS."""
    import csv
    import io
    try:
        import tomllib
    except ModuleNotFoundError:   # Python 3.10
        import tomli as tomllib
    from urllib.parse import quote
    _ep(p, e)
    d = tomllib.loads((episode_dir(p, e) / "script.toml").read_text(encoding="utf-8"))
    lines = {l["id"]: l for l in d.get("line", [])}
    segs = d.get("segments", {})
    st = jobs.status(p, e) or {}
    hms = lambda f: f"{int(f // 1800):02d}:{int(f / 30 % 60):02d}"
    tm = sorted(st.get("lines", []), key=lambda l: l["from"])
    nos = shot_numbers(st, lines)
    lnos = line_numbers(d.get("line", []))
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["序号", "镜头编号", "段", "开始", "时长(秒)", "覆盖的句子", "旁白", "画面类型", "画面内容", "素材（场景/人物）", "屏幕文字", "已确认", "你的意见", "内部 ID"])
    for i, sh in enumerate(sorted(st.get("shots", []), key=lambda s: s["from"]), 1):
        f0, f1 = sh["from"], sh["from"] + sh["dur"]
        cov = [l["id"] for l in tm if f0 <= l["from"] < f1 - 1] or [sh["line"]]
        spec = sh.get("spec") or {}
        prm = spec.get("params") or {}
        txt = []
        for lid in cov:
            l = lines.get(lid, {})
            if l.get("ask"):
                txt.append(f"〔问句〕{l.get('text', '')}")
            elif l.get("who") and l["who"] not in ("旁白", "观众"):
                txt.append(f"〔{l['who']}·气泡〕{l.get('text', '')}")
            if l.get("idiom"):
                txt.append(f"〔成语〕{l['idiom']}" + (f"（{l['idiom_src']}）" if l.get("idiom_src") else ""))
        for o in spec.get("overlays") or []:
            t = o.get("type")
            if t == "card":
                txt.append(f"〔卡片〕{o.get('title', '')}" + (f"：{o['body']}".replace("\n", " / ") if o.get("body") else ""))
            elif t in ("stamp", "seal"):
                txt.append(f"〔{'标注' if t == 'stamp' else '印章'}〕{o.get('text', '')}")
            elif t == "name":
                txt.append(f"〔人名〕{o.get('name', '')}")
        for m in prm.get("msgs") or []:
            txt.append(f"〔群聊〕{(m.get('who') + '：') if m.get('who') else ''}{m.get('text', '')}")
        sf = episode_dir(p, e) / "shots" / f"{sh['id']}.toml"
        src = tomllib.loads(sf.read_text(encoding="utf-8")) if sf.exists() else {}
        assets = ([src["image"]["scene"]] if src.get("image", {}).get("scene") else []) + [c["id"] for c in src.get("characters", []) if c.get("id")]
        seg = lines.get(sh["line"], {}).get("seg", "")
        w.writerow([i, nos.get(sh["id"], sh["id"]), f"{seg} {segs.get(seg, '')}".strip(), hms(f0), round(sh["dur"] / 30, 1), " ".join(lnos.get(x, x) for x in cov),
                    "\n".join(lines[x].get("text", "") for x in cov if x in lines), blocks.label(sh["template"]),
                    _shot_note(sf) if sf.exists() else "", " ".join(assets), "\n".join(txt), "是" if sh.get("approved") else "", "", sh["id"]])
    title = d.get("episode", {}).get("title") or e
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(f'{title}-分镜表.csv')}"})


@app.patch("/api/episodes/{p}/{e}/lines/{lid}")
def api_set_line(p: str, e: str, lid: str, request: Request, body: dict = Body(...)):
    _ep(p, e)
    r = workspace.set_line(p, e, lid, body["fields"], body.get("base"), actor(request))
    return _op(request, "set_line", f"{p}/{e}/{lid}", body["fields"], r)


@app.post("/api/episodes/{p}/{e}/lines")
def api_add_line(p: str, e: str, request: Request, body: dict = Body(...)):
    _ep(p, e)
    r = workspace.add_line(p, e, body.get("after"), body["seg"], body.get("text", ""), body.get("base"), actor(request))
    return _op(request, "add_line", f"{p}/{e}/{r['id']}", body, r)


@app.delete("/api/episodes/{p}/{e}/lines/{lid}")
def api_del_line(p: str, e: str, lid: str, request: Request, base: str | None = None):
    _ep(p, e)
    return _op(request, "delete_line", f"{p}/{e}/{lid}", None, workspace.delete_line(p, e, lid, base, actor(request)))


@app.post("/api/episodes/{p}/{e}/shots")
def api_add_shot(p: str, e: str, request: Request, body: dict = Body(...)):
    _ep(p, e)
    r = workspace.add_shot(p, e, body["line"], body.get("template", "stage"), actor(request), body.get("id"))
    return _op(request, "add_shot", f"{p}/{e}/{r['id']}", body, r)


@app.delete("/api/episodes/{p}/{e}/shots/{sid}")
def api_del_shot(p: str, e: str, sid: str, request: Request, base: str | None = None):
    _ep(p, e)
    return _op(request, "delete_shot", f"{p}/{e}/{sid}", None, workspace.delete_shot(p, e, sid, base, actor(request)))


@app.post("/api/episodes/{p}/{e}/shots/{sid}/board")
def api_shot_board(p: str, e: str, sid: str, request: Request, body: dict = Body(...)):
    """分镜框里的「同意」和「意见」: stored in the shot file's [board] table; a comment also goes to the AI chat so it gets handled."""
    import tomlkit
    _ep(p, e)
    workspace.check_id(sid, "镜头编号")
    f = episode_dir(p, e) / "shots" / f"{sid}.toml"
    if not f.exists():
        raise workspace.Invalid(f"没有这个镜头：{sid}")
    doc = tomlkit.parse(f.read_text(encoding="utf-8"))
    if "board" not in doc:
        doc["board"] = tomlkit.table()
    b = doc["board"]
    who = actor(request)
    if "agreed" in body:
        b["agreed"] = bool(body["agreed"])
        if body["agreed"]:
            b["agreed_by"] = who
    if "comment" in body:
        c = (body.get("comment") or "").strip()
        b["comment"] = c
        b["comment_state"] = "待处理" if c else ""
        if c:
            b["agreed"] = False
            chat.append("user", who, f"【分镜意见】{e} 镜头 {sid}：{c}", {"project": p, "episode": e, "shot": sid, "kind": "board"})
    f.write_text(tomlkit.dumps(doc), encoding="utf-8")
    # show it at once: patch the cached status (the full refresh below takes several seconds, and a click that sees
    # the old state would toggle 同意 straight back off)
    board = json.loads(json.dumps(b.unwrap(), ensure_ascii=False))
    st = jobs.status(p, e)
    if st:
        for s in st["shots"]:
            if s["id"] == sid:
                s["board"] = board
        hub.publish({"type": "status", "project": p, "episode": e})
    jobs.enqueue("refresh", p, e, {"auto_draft": False})
    return _op(request, "board", f"{p}/{e}/{sid}", body, {"ok": True, "board": board})


@app.post("/api/episodes/{p}/{e}/shots/{sid}/approve")
def api_approve(p: str, e: str, sid: str, request: Request, body: dict = Body(...)):
    _ep(p, e)
    import json as _json
    f = episode_dir(p, e) / "approvals.json"
    a = workspace.approvals(p, e)
    fp = body.get("fp")
    if fp:
        a[sid] = {"fp": fp, "by": actor(request)}
    else:
        a.pop(sid, None)
    label = f"{e} {'确认' if fp else '取消确认'}镜头 {sid}"
    token, c = wb._write_all({f: _json.dumps(a, ensure_ascii=False, indent=1, sort_keys=True)}, label, actor(request), p)
    jobs.enqueue("refresh", p, e, {"auto_draft": False}, actor=actor(request))
    return _op(request, "approve" if fp else "unapprove", f"{p}/{e}/{sid}", None, {"commit": c, "undo": token, "label": label})


@app.post("/api/episodes/{p}/{e}/approve_many")
def api_approve_many(p: str, e: str, request: Request, body: dict = Body(...)):
    """高层级的「全部审核 / 全部取消审核」（确认这一镜）：body {shots: [{id, fp}…], on: bool}。一次写、一次提交，Ctrl+Z 一步撤销。"""
    import json as _json
    _ep(p, e)
    items = body.get("shots") or []
    if not isinstance(items, list) or not items:
        raise workspace.Invalid("没有要改的镜头")
    on = bool(body.get("on"))
    f = episode_dir(p, e) / "approvals.json"
    a = workspace.approvals(p, e)
    who = actor(request)
    for it in items:
        sid = str(it.get("id", ""))
        workspace.check_id(sid, "镜头编号")
        if on and it.get("fp"):
            a[sid] = {"fp": it["fp"], "by": who}
        elif not on:
            a.pop(sid, None)
    label = f"{e} {'审核' if on else '取消审核'} {len(items)} 个镜头"
    token, c = wb._write_all({f: _json.dumps(a, ensure_ascii=False, indent=1, sort_keys=True)}, label, who, p)
    jobs.enqueue("refresh", p, e, {"auto_draft": False}, actor=who)
    return _op(request, "approve_many", f"{p}/{e}", {"n": len(items), "on": on}, {"commit": c, "undo": token, "label": label})


@app.post("/api/episodes/{p}/{e}/board_many")
def api_board_many(p: str, e: str, request: Request, body: dict = Body(...)):
    """高层级（系列 / 集 / 段 / 场）的「同意 / 不同意」：一批镜头的分镜一起改。body {shots: [sid…], agreed: bool}。
    一次写、一次提交，Ctrl+Z 一步撤销。写过的意见不动。"""
    import json as _json
    import tomlkit
    _ep(p, e)
    ids = body.get("shots") or []
    if not isinstance(ids, list) or not ids:
        raise workspace.Invalid("没有要改的镜头")
    on = bool(body.get("agreed"))
    who = actor(request)
    files, boards = {}, {}
    for sid in ids:
        workspace.check_id(sid, "镜头编号")
        f = episode_dir(p, e) / "shots" / f"{sid}.toml"
        if not f.exists():
            raise workspace.Invalid(f"没有这个镜头：{sid}")
        doc = tomlkit.parse(f.read_text(encoding="utf-8"))
        if "board" not in doc:
            doc["board"] = tomlkit.table()
        bd = doc["board"]
        bd["agreed"] = on
        if on:
            bd["agreed_by"] = who
        files[f] = tomlkit.dumps(doc)
        boards[sid] = _json.loads(_json.dumps(bd.unwrap(), ensure_ascii=False))
    label = f"{e} 同意 {len(ids)} 个分镜" if on else f"{e} 取消同意 {len(ids)} 个分镜（改回待审）"
    token, c = wb._write_all(files, label, who, p)
    st = jobs.status(p, e)   # show it at once, as the single 同意 does
    if st:
        for x in st["shots"]:
            if x["id"] in boards:
                x["board"] = boards[x["id"]]
        hub.publish({"type": "status", "project": p, "episode": e})
    jobs.enqueue("refresh", p, e, {"auto_draft": False}, actor=who)
    return _op(request, "board_many", f"{p}/{e}", {"n": len(ids), "agreed": on}, {"commit": c, "undo": token, "label": label})


@app.get("/api/render/plan")
def api_render_plan():
    """How a render would use this computer at half and at full speed, and which one local.env picks by default."""
    import paths
    return {"half": paths.render_plan("half"), "full": paths.render_plan("full"),
            "default": "full" if paths.render_plan()["full"] else "half"}


@app.post("/api/episodes/{p}/{e}/run")
def api_run(p: str, e: str, request: Request, body: dict = Body(...)):
    """kind: refresh | draft | full | assemble | qc | export.  shots: [...] (draft/full), draft: bool (assemble)."""
    _ep(p, e)
    kind = body.get("kind")
    if kind not in jobs.PRIORITY:
        raise workspace.Invalid(f"不认识的任务：{kind}")
    args = {k: body[k] for k in ("shots", "draft", "force", "auto_draft", "nosub", "seg", "version", "speed") if k in body}
    if args.get("version") not in (None, "en"):
        raise workspace.Invalid("只有英文版（en）")
    if args.get("speed") not in (None, "half", "full"):
        raise workspace.Invalid("渲染速度只有 half / full")
    jid = jobs.enqueue(kind, p, e, args, actor(request), priority=5 if body.get("now") else None)
    db.log_op(actor(request), via(request), f"run_{kind}", f"{p}/{e}", args)
    return {"job": jid}


@app.get("/api/jobs")
def api_jobs():
    return jobs.list_jobs()


@app.post("/api/jobs/{jid}/cancel")
def api_cancel(jid: int, request: Request):
    actor(request)
    return {"ok": jobs.cancel(jid)}


@app.post("/api/jobs/{jid}/move")
def api_move(jid: int, request: Request, body: dict = Body(...)):
    """after = the waiting job it goes behind (null: first)."""
    actor(request)
    after = body.get("after")
    jobs.move(jid, int(after) if after else None)
    return {"ok": True}


# ---------------- live events ----------------

@app.websocket("/api/ws")
async def ws_events(ws: WebSocket):
    if not auth.user_for(ws.cookies.get(COOKIE)):
        await ws.close(code=4401)
        return
    await ws.accept()
    await hub.register(ws)
    try:
        while True:
            await ws.receive_text()   # keep-alive pings from the page
    except WebSocketDisconnect:
        hub.unregister(ws)


from . import assets_api  # noqa: E402
app.include_router(assets_api.router)
from . import prompts_api, ai_api  # noqa: E402
app.include_router(prompts_api.router)
app.include_router(ai_api.router)
from . import cover_api  # noqa: E402
app.include_router(cover_api.router)
from . import subs_api  # noqa: E402
app.include_router(subs_api.router)
from . import qc_api  # noqa: E402
from . import effects_api  # noqa: E402
app.include_router(qc_api.router)
app.include_router(effects_api.router)
from . import cast_api  # noqa: E402
app.include_router(cast_api.router)
from . import transfer_api  # noqa: E402
app.include_router(transfer_api.router)

# ---------------- files ----------------

app.mount("/files/cache", StaticFiles(directory=CACHE, check_dir=False), name="cache")
app.mount("/files/exports", StaticFiles(directory=EXPORTS, check_dir=False), name="exports")
app.mount("/files/media", StaticFiles(directory=MEDIA, check_dir=False), name="media")
app.mount("/rp", StaticFiles(directory=PUBLIC), name="render-public")   # Remotion staticFile() base (window.remotion_staticBase)
app.mount("/files/blocks", StaticFiles(directory=blocks.BOX, check_dir=False), name="blocks")   # 积木箱 previews (repo library/blocks)
app.mount("/files/cast", StaticFiles(directory=cast_api.cards.PREVIEWS, check_dir=False), name="cast")   # pictures of the costumes and places
app.mount("/files/effects", StaticFiles(directory=fxlib.LIB, check_dir=False), name="effects")   # 特效库 previews (repo library/effects: tied to the renderer code)
app.mount("/files/docs", StaticFiles(directory=ROOT / "docs", check_dir=False), name="docs")   # 使用手册 (the 帮助 tab) and its pictures
@app.get("/assets/{name:path}")
def web_asset(name: str, request: Request):
    """Built files carry a content hash in their name: cache forever, and send the pre-gzipped copy when there is one."""
    base = (WEB_DIST / "assets").resolve()
    f = (base / name).resolve()
    if base not in f.parents or not f.is_file():
        raise HTTPException(404)
    headers = {"Cache-Control": "public, max-age=31536000, immutable"}
    gz = f.with_name(f.name + ".gz")
    if gz.exists() and "gzip" in request.headers.get("accept-encoding", ""):
        import mimetypes
        headers |= {"Content-Encoding": "gzip", "Vary": "Accept-Encoding"}
        return FileResponse(gz, headers=headers, media_type=mimetypes.guess_type(f.name)[0] or "application/octet-stream")
    return FileResponse(f, headers=headers)


@app.get("/{rest:path}")
def spa(rest: str):
    idx = WEB_DIST / "index.html"
    if not idx.exists():
        return HTMLResponse("<p style='font-family:sans-serif'>网页还没编译：运行 studio/tools/build-web.sh</p>")
    if rest and re.fullmatch(r"[\w\-./]+\.(png|svg|ico|ttf|woff2?)", rest) and (WEB_DIST / rest).exists():
        return FileResponse(WEB_DIST / rest)
    return FileResponse(idx)


def _console_title():
    """Windows: the server's console window (python.exe) shows what it is instead of the interpreter's path (2026-12-15)."""
    if os.name != "nt":
        return
    try:
        import ctypes
        from .config import PORT
        k = ctypes.windll.kernel32
        if k.GetConsoleWindow():
            k.SetConsoleTitleW(f"动画工作室 Animation Studio · http://127.0.0.1:{PORT}")
    except Exception:  # noqa: BLE001  (only a window title)
        pass


@app.on_event("startup")
async def _startup():
    _console_title()
    hub.bind(asyncio.get_running_loop())
    jobs.start()
    watcher.start()


LOGIN_HTML = """<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Animation Studio</title><style>
body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#1e1e1e;color:#ccc;
font:13px -apple-system,"Segoe UI","Microsoft YaHei","PingFang SC",sans-serif}
form{width:300px;background:#252526;border:1px solid #3c3c3c;padding:28px 26px;box-shadow:0 8px 24px rgba(0,0,0,.4)}
h1{font-size:15px;font-weight:600;margin:0 0 18px;color:#fff}label{display:block;margin:12px 0 4px;color:#9d9d9d}
input{width:100%;box-sizing:border-box;background:#3c3c3c;border:1px solid #3c3c3c;color:#ccc;padding:6px 8px;font:inherit;outline:none}
input:focus{border-color:#007fd4}button{margin-top:20px;width:100%;background:#0e639c;color:#fff;border:0;padding:7px;font:inherit;cursor:pointer}
button:hover{background:#1177bb}#err{color:#f14c4c;min-height:18px;margin-top:10px}</style></head><body>
<form id="f"><h1>Animation Studio · 动画工作室</h1><label>用户名 · User name</label><input id="n" autocomplete="username" autofocus>
<label>密码 · Password</label><input id="p" type="password" autocomplete="current-password"><button>登录 · Log in</button><div id="err"></div></form>
<script>f.onsubmit=async e=>{e.preventDefault();err.textContent='';const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},
body:JSON.stringify({name:n.value,password:p.value})});if(r.ok)location.href='/';else err.textContent=(await r.json()).detail||'登录失败 · Login failed'}</script></body></html>"""
