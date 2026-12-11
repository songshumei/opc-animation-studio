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
import threading
import time
import traceback

from . import db, hub, workspace
from .config import CACHE, EXPORTS, PUBLIC, episode_cache

import build  # studio/pipeline/build.py (on sys.path via config)
import voice  # studio/pipeline/voice.py

_BGM_LEN = {}


def _bgm_len(rel):
    """Music length in frames (30 fps), so the preview can loop it like the final render's -stream_loop."""
    if rel not in _BGM_LEN:
        _BGM_LEN[rel] = int(voice.duration(build.MEDIA / rel) * 30)
    return _BGM_LEN[rel]

PRIORITY = {"refresh": 10, "draft": 20, "assemble": 30, "full": 40, "qc": 50, "export": 60}
_status: dict[tuple, dict] = {}        # (project, episode) -> status shown in the UI
_current = {"job": None, "proc": None, "cancel": False}
_wake = threading.Event()


# ---------------- queue ----------------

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
    rows = db.q("SELECT * FROM jobs ORDER BY CASE state WHEN 'running' THEN 0 WHEN 'queued' THEN 1 ELSE 2 END, "
                "CASE WHEN state='queued' THEN priority ELSE 0 END, id DESC LIMIT ?", limit)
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


def bump(jid):
    """Run this job next."""
    db.run("UPDATE jobs SET priority=0 WHERE id=? AND state='queued'", jid)
    hub.publish({"type": "jobs"})


# ---------------- episode state ----------------

def _url(p):
    p = p.resolve()
    for root, prefix in ((CACHE, "/files/cache"), (EXPORTS, "/files/exports"), (PUBLIC, "/rp")):
        if root in p.parents:
            return f"{prefix}/{p.relative_to(root)}" + (f"?v={int(p.stat().st_mtime)}" if p.exists() else "")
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


def _make_status(P, rendering=None):
    appr = workspace.approvals(P.proj, P.ep)
    shots = []
    for s in P.shots:
        full_clip = P.out / "shots" / f"{s['id']}.mp4"
        draft_clip = P.out / "draft" / f"{s['id']}.mp4"
        a = appr.get(s["id"])
        shots.append({
            "id": s["id"], "line": s["line"], "template": s["template"], "render_template": s["_render_template"],
            "from": s["_from"], "dur": s["_dur"], "lint": s["_lint"], "notes": s["_notes"], "image": s["_img"],
            "draft": "fresh" if s["_fresh"] else "stale", "full": "fresh" if s["_full_fresh"] else "stale",
            "approved": bool(a and a["fp"] == s["_fp_full"]), "approved_by": a["by"] if a else None,
            "approved_stale": bool(a and a["fp"] != s["_fp_full"]),
            "fp": s["_fp_full"], "spec": s["_full_spec"], "board": s.get("board") or {}, "note": _shot_note(P, s["id"]),
            "draft_url": _url(draft_clip) if draft_clip.exists() else None,
            "full_url": _url(full_clip) if full_clip.exists() else None,
        })
    lines = []
    for lid, tm in P.timing.items():
        lines.append({"id": lid, "from": tm["from"], "to": tm["to"], "speech": tm["speech"],
                      "audio": _url(tm["audio"]) if tm["audio"] else None, "text": tm["line"].get("text", ""),
                      "seg": tm["line"].get("seg")})
    ep_draft = P.out / "ep-draft.mp4"
    ep_full = EXPORTS / P.proj / P.ep / "ep.mp4"
    return {
        "project": P.proj, "episode": P.ep, "total": P.total, "fps": 30, "shots": shots, "lines": lines,
        "missing_lines": P.missing_lines,
        "sfx": [{"name": n, "from": f, "volume": v, "url": f"/rp/sfx/{n}.wav"} for n, f, v in P.sfx_events],
        "bgm": _music(P.meta),
        "ep_draft_url": _url(ep_draft) if ep_draft.exists() else None,
        "ep_full_url": _url(ep_full) if ep_full.exists() else None,
        "updated": time.time(),
    }


def _music(meta):
    return {"url": f"/files/media/{meta['bgm']}", "volume": meta.get("bgm_volume", 0.08), "len": _bgm_len(meta["bgm"])} if meta.get("bgm") else None


def music_changed(project, episodes):
    """Only the project's music (or its volume) changed: the preview plays the music file itself, so put the new one
    into each episode's status right away instead of waiting for a whole refresh."""
    import project as projcfg
    try:
        import tomllib
    except ModuleNotFoundError:  # Python 3.10
        import tomli as tomllib
    for e in episodes:
        st = _status.get((project, e))
        if not st:
            continue
        try:
            script = tomllib.loads((build.PROJECTS / project / "episodes" / e / "script.toml").read_text(encoding="utf-8"))
            st["bgm"] = _music(projcfg.episode_meta(project, script)[0])
        except Exception:  # noqa: BLE001 - the queued refresh still brings it
            continue
        st["updated"] = time.time()
        hub.publish({"type": "status", "project": project, "episode": e})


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
    if old is None or {k: v for k, v in old.items() if k != "updated"} != {k: v for k, v in st.items() if k != "updated"}:
        hub.publish({"type": "status", "project": project, "episode": episode})   # (nothing new: the page need not reload)
    # auto_draft is ignored since 2026-12-07: the workbench preview is drawn live in the browser from the shot specs,
    # so videos are rendered only when someone asks (a shot's 出草稿 / 导出正式版), never as a side effect of an edit.
    return P


# ---------------- worker ----------------

def _progress(jid, project, episode):
    # whole-job position: i shots of n finished, phase 渲染 / 拼接 (set by the caller via on_line.state / on_line.phase)
    state = {"i": 0, "n": 0, "phase": "", "active": {}}   # active: shot id -> [frames done, frames], while it renders

    def send(prog):
        prog = {**prog, "i": state["i"], "n": state["n"], "phase": state["phase"], "plan": state.get("plan"),
                "active": [[k, d, t] for k, (d, t) in state["active"].items()]}
        db.run("UPDATE jobs SET progress=? WHERE id=?", json.dumps(prog, ensure_ascii=False), jid)
        hub.publish({"type": "progress", "job": jid, "project": project, "episode": episode, **prog})

    def on_line(line):
        line = line.strip()
        if line.startswith("渲染："):   # the renderer starts: show how it uses this machine (cores, half / full speed, GPU)
            from paths import render_plan  # studio/pipeline
            state["plan"] = render_plan(getattr(on_line, "speed", None))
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
        ns = bool(args.get("nosub"))  # YouTube 版: no burnt-in narration subtitles -> exports/<p>/<e>/ep-nosub.mp4
        seg = args.get("seg")         # one segment only -> exports/<p>/<e>/seg-<seg>[-nosub].mp4
        ver = args.get("version")     # a language version (en) -> exports/<p>/<e>/ep-en.mp4, its own caches
        P = build.plan(p, e, draft=False, nosub=ns, version=ver)
        if P.missing_lines and not seg:
            raise RuntimeError("这些旁白还没有镜头：" + "、".join(P.missing_lines))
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
        job = db.one("SELECT * FROM jobs WHERE state='queued' ORDER BY priority, id LIMIT 1")
        if not job:
            _wake.wait(5)
            _wake.clear()
            continue
        db.run("UPDATE jobs SET state='running', started=? WHERE id=?", time.time(), job["id"])
        _current.update(job=job["id"], proc=None, cancel=False)
        hub.publish({"type": "jobs"})
        try:
            _run(job)
            db.run("UPDATE jobs SET state='done', finished=? WHERE id=?", time.time(), job["id"])
        except Exception as ex:  # noqa: BLE001
            state = "cancelled" if _current["cancel"] else "failed"
            db.run("UPDATE jobs SET state=?, finished=?, error=? WHERE id=?", state, time.time(),
                   "" if state == "cancelled" else f"{ex}\n{traceback.format_exc()[-1500:]}", job["id"])
        _current.update(job=None, proc=None)
        hub.publish({"type": "jobs"})


def start():
    threading.Thread(target=worker, daemon=True, name="jobs").start()
    # initial state of every episode (no drafts queued at start-up)
    for pr in workspace.projects():
        for ep in pr["episodes"]:
            enqueue("refresh", pr["id"], ep["id"], {"auto_draft": False})
