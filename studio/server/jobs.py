"""The job queue and the derived state of every episode.

One worker thread runs one job at a time (the machine has 2 CPU cores; renders use both).
Kinds, by default priority (lower runs first):
  refresh   10  voice changed lines, lay out the timeline, work out which shots are stale; then queue drafts
  draft     20  render draft clips (720p, 15 fps, block-out 3D) for the given shots
  full      40  render full clips (1080p, 30 fps, real assets)
  assemble  30  join clips + mix audio into ep-draft.mp4 (draft) or exports/.../ep.mp4 (full)
  qc        50  成片质检 (pipeline/qc.py): plan checks + the exported ep.mp4 -> cache/.../qc.json; queued after a whole-episode export
  export    60  full render of every stale shot, then assemble
"""
import json
import os
import re
import threading
import time
import traceback
from urllib.parse import quote

from . import db, hub, workspace
from .config import CACHE, EXPORTS, PUBLIC, VAR, episode_cache

import build  # studio/pipeline/build.py (on sys.path via config)
import names  # studio/pipeline/names.py


PRIORITY = {"refresh": 10, "draft": 20, "assemble": 30, "full": 40, "qc": 50, "export": 60}
_status: dict[tuple, dict] = {}        # (project, episode) -> status shown in the UI
_current = {"job": None, "proc": None, "cancel": False}
_wake = threading.Event()


# ---------------- queue ----------------

# the order waiting jobs run in, and the list shows them in (until 2026-12-31 the list showed equal priorities backwards)
ORDER = "priority, COALESCE(ord, id), id"


def enqueue(kind, project, episode, args=None, actor="系统", priority=None):
    args = args or {}
    # don't stack identical work: merge shot lists into a queued job of the same kind
    same = db.one("SELECT * FROM jobs WHERE state='queued' AND kind=? AND project=? AND episode=?", kind, project, episode)
    if same and kind == "export" and {k: v for k, v in json.loads(same["args"] or "{}").items() if k in ("seg", "nosub", "version")} != {k: v for k, v in args.items() if k in ("seg", "nosub", "version")}:
        same = None
    if same:
        a = json.loads(same["args"] or "{}")
        if "shots" in args or "shots" in a:
            a["shots"] = sorted(set(a.get("shots", [])) | set(args.get("shots", [])))
        a.update({k: v for k, v in args.items() if k != "shots"})
        db.run("UPDATE jobs SET args=? WHERE id=?", json.dumps(a, ensure_ascii=False), same["id"])
        _wake.set()
        return same["id"]
    jid = db.run("INSERT INTO jobs(kind, project, episode, args, priority, actor, created) VALUES (?,?,?,?,?,?,?)",
                 kind, project, episode, json.dumps(args, ensure_ascii=False), priority or PRIORITY[kind], actor, time.time())
    hub.publish({"type": "jobs"})
    _wake.set()
    return jid


def list_jobs(limit=40):
    rows = db.q("SELECT * FROM jobs WHERE state='running'") + db.q(f"SELECT * FROM jobs WHERE state='queued' ORDER BY {ORDER}")
    rows += db.q("SELECT * FROM jobs WHERE state NOT IN ('running', 'queued') ORDER BY COALESCE(finished, created) DESC, id DESC LIMIT ?", limit)
    for r in rows:
        r["args"] = json.loads(r["args"] or "{}")
        r["progress"] = json.loads(r["progress"]) if r["progress"] else None
    return rows


def cancel(jid):
    j = db.one("SELECT * FROM jobs WHERE id=?", jid)
    if not j:
        return False
    if j["state"] == "queued":
        db.run("UPDATE jobs SET state='cancelled', finished=? WHERE id=?", time.time(), jid)
    elif j["state"] == "running" and _current["job"] == jid:
        _current["cancel"] = True
        if _current["proc"]:
            _current["proc"].kill()
    hub.publish({"type": "jobs"})
    return True


_move_lock = threading.Lock()


def move(jid, after=None):
    """Put a waiting job right behind another waiting one; after=None, or one that is no longer waiting: first.
    It takes its new neighbour's priority, so any job can stand anywhere; jobs added later still go to their usual place."""
    with _move_lock:
        rest = [r for r in db.q(f"SELECT id, priority, COALESCE(ord, id) AS ord FROM jobs WHERE state='queued' ORDER BY {ORDER}") if r["id"] != jid]
        k = next((i for i, r in enumerate(rest) if r["id"] == after), None)
        if rest:
            a = rest[0] if k is None else rest[k]
            if k is None:
                o = a["ord"] - 1
            else:
                n = rest[k + 1] if k + 1 < len(rest) else None
                o = (a["ord"] + n["ord"]) / 2 if n and n["priority"] == a["priority"] else a["ord"] + 0.5
            db.run("UPDATE jobs SET priority=?, ord=? WHERE id=? AND state='queued'", a["priority"], o, jid)
    hub.publish({"type": "jobs"})


# ---------------- episode state ----------------

def _url(p):
    p = p.resolve()
    for root, prefix in ((CACHE, "/files/cache"), (EXPORTS, "/files/exports"), (PUBLIC, "/rp")):
        if root in p.parents:
            return f"{prefix}/{quote(p.relative_to(root).as_posix())}" + (f"?v={int(p.stat().st_mtime)}" if p.exists() else "")
    return None


def _shot_note(P, sid):
    """The 导演备注 in a shot file's header comments (older shots keep their picture description there)."""
    from .config import episode_dir
    f = episode_dir(P.proj, P.ep) / "shots" / f"{sid}.toml"
    out, on = [], False
    if not f.exists():
        return ""
    for ln in f.read_text(encoding="utf-8").splitlines():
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


def _approval_holds(a, s) -> bool:
    """A shot's 确认 holds while its content is unchanged. The stored fp is "<full>.<spec>": full = content + renderer code,
    spec = content alone, so a change only to the renderer code (all shots' full fingerprints move) keeps it.
    Old approvals hold only the full one."""
    if not a or not a.get("fp"):
        return False
    full, _, spec = str(a["fp"]).partition(".")
    return full == s["_fp_full"] or (bool(spec) and spec == s["_fp_spec"])


def _make_status(P, rendering=None):
    appr = workspace.approvals(P.proj, P.ep)
    shots = []
    for s in P.shots:
        full_clip = P.out / "shots" / f"{s['id']}.mp4"
        draft_clip = P.out / "draft" / f"{s['id']}.mp4"
        a = appr.get(s["id"])
        ok = _approval_holds(a, s)
        shots.append({
            "id": s["id"], "line": s["line"], "template": s["template"], "render_template": s["_render_template"],
            "from": s["_from"], "dur": s["_dur"], "lint": s["_lint"], "notes": s["_notes"], "image": s["_img"],
            "draft": "fresh" if s["_fresh"] else "stale", "full": "fresh" if s["_full_fresh"] else "stale",
            "approved": ok, "approved_by": a["by"] if a else None,
            "approved_stale": bool(a and not ok),
            "fp": f"{s['_fp_full']}.{s['_fp_spec']}", "spec": s["_full_spec"], "board": s.get("board") or {}, "note": _shot_note(P, s["id"]),
            # as written in the shot file (the spec's overlays may sit on beats): what the timeline edits
            "raw": {"sfx": s.get("sfx", []), "overlays": s.get("overlays", []), "weight": s.get("weight", 1.0)},
            "draft_url": _url(draft_clip) if draft_clip.exists() else None,
            "full_url": _url(full_clip) if full_clip.exists() else None,
        })
    lines = []
    for lid, tm in P.timing.items():
        lines.append({"id": lid, "from": tm["from"], "to": tm["to"], "speech": tm["speech"],
                      "audio": _url(tm["audio"]) if tm["audio"] else None, "text": tm["line"].get("text", ""),
                      "seg": tm["line"].get("seg")})
    ep_draft = P.out / "ep-draft.mp4"
    ep_full = names.find(P.proj, P.ep, "ep")
    return {
        "project": P.proj, "episode": P.ep, "total": P.total, "fps": 30, "shots": shots, "lines": lines,
        "missing_lines": P.missing_lines,
        "sfx": [{"name": n, "from": f, "volume": v, "url": f"/rp/sfx/{n}.wav"} for n, f, v in P.sfx_events],
        "music": _music(P),
        "ducks": [list(d) for d in getattr(P, "ducks", [])],   # 重击: the music dips before each hit (player.tsx)
        "beats": _beats(P),
        "beat_sync": bool(P.meta.get("beat_sync")),
        "sub_font": P.meta.get("sub_font", "sans"), "sub_size": int(P.meta.get("sub_size", 44)),
        # 进度条 (系列设置): the segments along the bottom of the preview (render/src/progress.tsx)
        "progress": {"segs": build.progress_segments(P)} if P.meta.get("progress_bar") else None,
        "preview_audio": _preview_audio(P),
        # the export opens on the episode cover for INTRO_FRAMES: the preview shows it too (player.tsx)
        "cover": ({"url": f"/api/episodes/{P.proj}/{P.ep}/cover/h?v={ci.stat().st_mtime_ns}", "frames": build.INTRO_FRAMES}
                  if (ci := build.cover_image(P)) else None),
        "ep_draft_url": _url(ep_draft) if ep_draft.exists() else None,
        "ep_full_url": _url(ep_full) if ep_full else None,
        "updated": time.time(),
    }


def _preview_audio(P):
    """The export's own sound for the preview (build.preview_audio): {key, url (None while it is being mixed), pre}."""
    try:
        key, pre = build.preview_audio_key(P)
    except Exception:  # noqa: BLE001  (a missing voice file etc.: the preview plays the pieces)
        return None
    f = P.out / "preview-audio" / f"{key}.m4a"
    return {"key": key, "pre": pre, "url": _url(f) if f.exists() else None}


# the preview's sound is mixed on its own thread (not the job queue: a long export must not hold it up); the newest
# request per episode wins, older ones are dropped
_pa_want: dict[tuple, tuple] = {}   # (project, episode) -> (key, the Plan the refresh made: only read here)
_pa_wake = threading.Event()


def _want_preview_audio(P, st):
    pa = st.get("preview_audio")
    if pa and not pa["url"]:
        _pa_want[(P.proj, P.ep)] = (pa["key"], P)
        _pa_wake.set()


def _preview_audio_worker():
    while True:
        _pa_wake.wait(10)
        _pa_wake.clear()
        while _pa_want:
            ep, (key, P) = next(iter(_pa_want.items()))
            try:
                build.preview_audio(P, key)
                st = _status.get(ep)
                if st and st.get("preview_audio") and st["preview_audio"]["key"] == key:
                    st["preview_audio"] = {**st["preview_audio"], "url": _url(P.out / "preview-audio" / f"{key}.m4a")}
                    hub.publish({"type": "status", "project": ep[0], "episode": ep[1]})
            except Exception:  # noqa: BLE001
                traceback.print_exc()
            if _pa_want.get(ep, (None,))[0] == key:   # (a newer request for this episode stays queued)
                _pa_want.pop(ep, None)


def _music(P):
    """The music clips for the timeline and the preview (frames at 30 fps; len = the track's length, it loops)."""
    out = []
    for c, (fi, fo) in zip(P.music, build.music_fades(P.music, P.total)):
        out.append({"i": c["i"], "track": c["track"], "file": c["file"], "url": f"/files/media/{c['file']}",
                    "from": c["_from"], "to": c["_to"], "in": c["in"], "volume": c["volume"], "gain": round(c["gain"], 5),
                    "len": round(c["len"] * 30), "fade_in": round(fi * 30), "fade_out": round(fo * 30),
                    "start": c["start"], "end": c["end"], "legacy": c["legacy"], "broken": bool(c.get("broken")), "muted": c["muted"],
                    "bpm": (c["map"] or {}).get("bpm")})
    return out


def _beats(P):
    """The episode's beats and bar lines (frames), from the clips' beat maps: the timeline's ruler and its snapping."""
    T = P.total / 30
    return {"beats": [round(x * 30) for x in P.beatline.times("beats", 0, T)],
            "bars": [round(x * 30) for x in P.beatline.times("bars", 0, T)]} if P.beatline else {"beats": [], "bars": []}


def status(project, episode):
    return _status.get((project, episode))


_status_err = {}   # (project, episode) -> why its status could not be worked out (shown in the workbench, not left blank)


def status_error(project, episode):
    return _status_err.get((project, episode))


def _refresh(project, episode, auto_draft=True, actor="系统"):
    try:
        P = build.plan(project, episode, draft=True)
        st = _make_status(P)
    except Exception as e:  # noqa: BLE001
        _status_err[(project, episode)] = f"{type(e).__name__}: {e}"[:800]
        hub.publish({"type": "status", "project": project, "episode": episode})
        raise
    _status_err.pop((project, episode), None)
    old = _status.get((project, episode))
    _status[(project, episode)] = st
    _want_preview_audio(P, st)
    if old is None or {k: v for k, v in old.items() if k != "updated"} != {k: v for k, v in st.items() if k != "updated"}:
        hub.publish({"type": "status", "project": project, "episode": episode})   # (nothing new: the page need not reload)
    # auto_draft is ignored since 2026-12-07: the workbench preview is drawn live in the browser from the shot specs,
    # so videos are rendered only when someone asks (a shot's 出草稿 / 导出正式版), never as a side effect of an edit.
    return P


# ---------------- worker ----------------

JOB_LOGS = VAR / "logs" / "jobs"   # one file per render / export job: plan, each shot's time, errors (2026-12-15: a slow
                                   # export on Windows could not be looked into, nothing of the renderer was kept)


def job_log(jid, text: str):
    try:
        JOB_LOGS.mkdir(parents=True, exist_ok=True)
        with open(JOB_LOGS / f"job-{jid}.log", "a", encoding="utf-8") as h:
            h.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')}  {text.rstrip()}\n")
    except OSError:
        pass


def _progress(jid, project, episode):
    # whole-job position: i shots of n finished, phase 渲染 / 拼接 (set by the caller via on_line.state / on_line.phase)
    state = {"i": 0, "n": 0, "phase": "", "active": {}}   # active: shot id -> [frames done, frames], while it renders

    def send(prog):
        prog = {**prog, "i": state["i"], "n": state["n"], "phase": state["phase"], "plan": state.get("plan"), "reused": state.get("reused", 0),
                "active": [[k, d, t] for k, (d, t) in state["active"].items()]}
        db.run("UPDATE jobs SET progress=? WHERE id=?", json.dumps(prog, ensure_ascii=False), jid)
        hub.publish({"type": "progress", "job": jid, "project": project, "episode": episode, **prog})

    def on_line(line):
        line = line.strip()
        bare = re.sub(r"\x1b\[[0-9;]*m", "", line).strip()   # Windows: the renderer colours its lines
        if bare and not bare.startswith(("PROGRESS ", "[Tab ", "Tab ")):   # per-frame progress and empty browser console lines stay out
            job_log(jid, bare)
        if line.startswith("渲染："):   # the renderer starts: show how it uses this machine (cores, half / full speed, GPU)
            from paths import render_plan  # studio/pipeline
            state["plan"] = render_plan(getattr(on_line, "speed", None))
            prog = {"shot": "", "done": 0, "total": 0}
        elif line.startswith("REUSED "):   # shots already rendered: the progress counts the whole episode, not only what's left
            _, k, _all = line.split()
            state["reused"] = int(k)
            prog = {"shot": "", "done": 0, "total": 0}
        elif line.startswith("PROGRESS "):
            _, sid, done, total = line.split()
            state["active"][sid] = (int(done), int(total))
            prog = {"shot": sid, "done": int(done), "total": int(total)}
        elif line.startswith("[") and "]" in line:   # "[i/n] id 12.3s" -> one shot finished
            try:
                i, n = line[1:line.index("]")].split("/")
                state["i"], state["n"] = int(i), max(state["n"], int(n))
            except ValueError:
                pass
            prog = {"finished": line}
            st = _status.get((project, episode))
            parts = line.split()
            if len(parts) > 1:
                state["active"].pop(parts[1], None)
            if st and len(parts) > 1:  # flip that shot to fresh right away, so "N 镜待更新" counts down as drafts land
                for x in st["shots"]:
                    if x["id"] == parts[1] and x.get("draft") == "stale":
                        x["draft"] = "fresh"
                        hub.publish({"type": "status", "project": project, "episode": episode})
        else:
            return
        send(prog)

    def phase(name, n=None):
        state["phase"] = name
        if n is not None:
            state["n"] = n
        send({"shot": "", "done": 0, "total": 0})
    on_line.phase = phase
    return on_line


def _run(job):
    kind, p, e = job["kind"], job["project"], job["episode"]
    args = json.loads(job["args"] or "{}")
    on_line = _progress(job["id"], p, e)
    on_line.speed = sp = args.get("speed")   # half / full, chosen in the export dialog (None: local.env)
    on_proc = lambda proc: _current.update(proc=proc)  # noqa: E731
    if kind == "refresh":
        _refresh(p, e, auto_draft=args.get("auto_draft", True), actor=job["actor"])
    elif kind in ("draft", "full"):
        P = build.plan(p, e, draft=(kind == "draft"))
        want = set(args.get("shots") or [s["id"] for s in P.shots])
        ids = [s["id"] for s in P.shots if s["id"] in want and (not s["_fresh"] or args.get("force"))]
        if ids:
            build.render(P, ids=ids, on_line=on_line, on_proc=on_proc, speed=sp)
        _refresh(p, e, auto_draft=False)
    elif kind == "assemble":
        P = build.plan(p, e, draft=args.get("draft", True))
        if not build.assemble(P):
            raise RuntimeError("还有镜头没渲染，不能拼接")
        _refresh(p, e, auto_draft=False)
    elif kind == "export":
        ns = bool(args.get("nosub"))  # YouTube 版: no burnt-in narration subtitles (file names: pipeline/names.py)
        seg = args.get("seg")         # one segment only
        ver = args.get("version")     # a language version (en) with its own caches
        P = build.plan(p, e, draft=False, nosub=ns, version=ver)
        if miss := build.missing_in(P, seg):
            raise RuntimeError(f"{len(miss)} 句旁白还没有镜头：" + "、".join(miss[:20]) + (" …" if len(miss) > 20 else ""))
        if ver and P.version_missing_lines:
            raise RuntimeError(f"这些旁白还没有英文译文：" + "、".join(P.version_missing_lines[:20]))
        scope = build.seg_shots(P, seg) if seg else P.shots
        if seg and not scope:
            raise RuntimeError(f"没有第 {seg} 段的镜头")
        ids = [s["id"] for s in scope if not s["_fresh"]]
        if ids:
            on_line.phase("渲染", len(ids))
            build.render(P, ids=ids, on_line=on_line, on_proc=on_proc, speed=sp)
        on_line.phase("拼接")
        P = build.plan(p, e, draft=False, nosub=ns, version=ver)
        if not build.assemble(P, seg=seg):
            raise RuntimeError("还有镜头没渲染好，没能拼接")
        _refresh(p, e, auto_draft=False)
        if not seg and not ns and not ver:
            enqueue("qc", p, e, actor="系统")
    elif kind == "qc":
        import qc  # studio/pipeline/qc.py
        on_line.phase("质检")
        qc.run(p, e)


def worker():
    db.run("UPDATE jobs SET state='failed', error='服务重启时中断' WHERE state='running'")
    while True:
        job = db.one("SELECT * FROM jobs WHERE state='queued' ORDER BY " + ORDER + " LIMIT 1")
        if not job:
            _wake.wait(5)
            _wake.clear()
            continue
        t0 = time.time()
        db.run("UPDATE jobs SET state='running', started=? WHERE id=?", t0, job["id"])
        _current.update(job=job["id"], proc=None, cancel=False)
        hub.publish({"type": "jobs"})
        logged = job["kind"] != "refresh"   # refresh runs after every edit: no file for it
        if logged:
            from paths import render_plan  # studio/pipeline
            import platform
            job_log(job["id"], f"开始 {job['kind']} {job['project']}/{job['episode']} {job['args'] or ''} · {platform.platform()} · "
                               f"{os.cpu_count()} 核 · 渲染设置 {render_plan(json.loads(job['args'] or '{}').get('speed'))}")
        try:
            _run(job)
            db.run("UPDATE jobs SET state='done', finished=? WHERE id=?", time.time(), job["id"])
            if logged:
                job_log(job["id"], f"完成，用时 {time.time() - t0:.0f} 秒")
        except (Exception, SystemExit) as ex:  # noqa: BLE001   (build.py leaves with sys.exit on a broken shot file: that ended this thread, and every job after it waited for ever)
            if logged:
                job_log(job["id"], f"{'取消' if _current['cancel'] else '失败'}，用时 {time.time() - t0:.0f} 秒：{ex}\n{traceback.format_exc()[-3000:]}")
            state = "cancelled" if _current["cancel"] else "failed"
            db.run("UPDATE jobs SET state=?, finished=?, error=? WHERE id=?", state, time.time(),
                   "" if state == "cancelled" else f"{ex}\n{traceback.format_exc()[-1500:]}", job["id"])
        _current.update(job=None, proc=None)
        hub.publish({"type": "jobs"})


def start():
    threading.Thread(target=worker, daemon=True, name="jobs").start()
    threading.Thread(target=_preview_audio_worker, daemon=True, name="preview-audio").start()
    # initial state of every episode (no drafts queued at start-up)
    for pr in workspace.projects():
        for ep in pr["episodes"]:
            enqueue("refresh", pr["id"], ep["id"], {"auto_draft": False})
