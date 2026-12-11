"""Where a project stands in the production flow, for the flow chart on the project page.

The steps follow the workbench's levels:
Project:  settings → knowledge map → 系列主线
Episode:  分段 (segments) → 分场 (scenes) → 旁白 (lines) → 分镜 (shots) → 逐镜确认 → 导出

Stage approvals (the human gates) live in projects/<p>/workflow.json:
    {"approved": {"story": {"by": .., "at": .., "version": ..}, "ep01.scenes": {...}}}
An approval is kept only while what was approved is unchanged: each step has its own fingerprint
(the knowledge file; the 系列主线 + 衔接 chapters; an episode's segment plans / scenes / narration / shot list)."""
import difflib
import hashlib
import json
import subprocess
import time
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

import project as projcfg

from . import jobs, knowledge, story, workspace
from .config import PROJECTS, VAR, WS, episode_dir

SNAP = VAR / "approvals"  # what the levels above looked like when a step was approved (for 「让 AI 对照修改」)

KNOWLEDGE = ["knowledge.md", "research/01-knowledge-map.md"]


def _wf_path(p):
    return PROJECTS / p / "workflow.json"


def _approvals(p):
    f = _wf_path(p)
    try:
        return json.loads(f.read_text(encoding="utf-8")).get("approved", {})
    except (OSError, json.JSONDecodeError):
        return {}


def _first(p, names):
    for n in names:
        f = PROJECTS / p / n
        if f.exists():
            return f
    return None


def estimate(p):
    """Narration length the knowledge map implies, per episode, against the project's target."""
    k = _first(p, KNOWLEDGE)
    if not k:
        return None
    cfg = projcfg.load(p)
    est = knowledge.estimate(k.read_text(encoding="utf-8"), int(cfg.get("episodes") or 1), float(cfg.get("minutes") or 5))
    return {**est, "path": workspace.rel(k)}


def approve(p, key, on, actor):
    f = _wf_path(p)
    data = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {"approved": {}}
    v = _version(p, key)
    if on:
        if not v:
            raise workspace.Invalid("这一步还没有产出，不能确认")
        # remember what the levels above looked like: if one of them changes later, this step needs a second look
        up = {k: _version(p, k) for k in _upstream(key)}
        data["approved"][key] = {"by": actor, "at": round(time.time()), "version": v, "up": {k: x for k, x in up.items() if x}}
        snap = {k: _text(p, k) for k in up if up[k]}
        snap["_self"] = _text(p, key)  # (for 「让 AI 对照下层」 when this step changes later)
        (SNAP / p).mkdir(parents=True, exist_ok=True)
        (SNAP / p / f"{key}.json").write_text(json.dumps(snap, ensure_ascii=False), encoding="utf-8")
    else:
        data["approved"].pop(key, None)
    from . import wb  # (wb doesn't import this module)
    label = f"{'确认' if on else '取消确认'}：{_name(key)}"
    token, c = wb._write_all({f: json.dumps(data, ensure_ascii=False, indent=1) + "\n"}, label, actor, p)
    return {"commit": c, "undo": token, "label": label}


NAMES = {"knowledge": "知识地图", "story": "系列主线", "segments": "分段", "scenes": "分场", "lines": "旁白", "shots": "分镜"}
EP_STEPS = ["segments", "scenes", "lines"]


def _name(key):
    ep, _, step = key.rpartition(".")
    return f"{(ep + ' ') if ep else ''}{NAMES.get(step, step)}"


def _upstream(key):
    """The approvable steps above this one: knowledge → story → each episode's segments → scenes → lines."""
    if key == "knowledge":
        return []
    if key == "story":
        return ["knowledge"]
    ep, _, step = key.rpartition(".")
    above = EP_STEPS[:EP_STEPS.index(step)] if step in EP_STEPS else EP_STEPS
    return ["knowledge", "story"] + [f"{ep}.{s}" for s in above]


def _script(p, ep):
    f = episode_dir(p, ep) / "script.toml"
    try:
        import tomllib
    except ModuleNotFoundError:   # Python 3.10
        import tomli as tomllib
    return tomllib.loads(f.read_text(encoding="utf-8")) if f.exists() else None


def _fp(obj) -> str:
    return hashlib.sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:12]


def _version(p, key):
    """Fingerprint of what a step produced (None = nothing yet)."""
    if key == "knowledge":
        f = _first(p, KNOWLEDGE)
        return workspace.version_of(f) if f else None
    if key == "story":
        f = story.path(p)
        if not f.exists():
            return None
        t = f.read_text(encoding="utf-8")
        return _fp([story.section(t, "main"), story.section(t, "links")])
    ep, _, step = key.partition(".")
    d = _script(p, ep)
    if d is None:
        return None
    lines = d.get("line", [])
    if step == "segments":
        return _fp([d.get("segments", {}), d.get("segment", [])]) if d.get("segment") else None
    if step == "scenes":
        return _fp(d.get("scene", [])) if d.get("scene") else None  # (not which lines are in it: writing the narration isn't changing the outline)
    if step in ("lines", "narration"):
        return _fp([(l["id"], l.get("text")) for l in lines]) if lines else None
    if step == "shots":
        sh = sorted((f.stem, f.read_text(encoding="utf-8")) for f in (episode_dir(p, ep) / "shots").glob("*.toml"))
        return _fp(sh) if sh else None
    return None


def _text(p, key, read=None):
    """A step's output as readable text (to show what changed). read(relpath) -> text|None lets it read an old version."""
    read = read or (lambda rel: (WS / rel).read_text(encoding="utf-8") if (WS / rel).exists() else None)
    proj = f"projects/{p}"
    if key == "knowledge":
        for n in KNOWLEDGE:
            t = read(f"{proj}/{n}")
            if t is not None:
                return t
        return ""
    if key == "story":
        t = read(f"{proj}/story.md") or ""
        return f"【系列主线】\n{story.section(t, 'main')}\n\n【上下集衔接与伏笔】\n{story.section(t, 'links')}"
    ep, _, step = key.partition(".")
    t = read(f"{proj}/episodes/{ep}/script.toml")
    d = tomllib.loads(t) if t else {}
    if step == "segments":
        titles = d.get("segments", {})
        out = []
        for g in d.get("segment", []):
            out.append(f"【段 {g.get('id')} {titles.get(g.get('id'), '')}】")
            out += [f"{k}：{v}" for k, v in g.items() if k != "id"]
        return "\n".join(out)
    if step == "scenes":
        return "\n".join(f"【场 {x.get('id')} · 段 {x.get('seg')} · {x.get('role', '')}】要点：{x.get('point', '')}；画面：{x.get('visual', '')}"
                         for x in d.get("scene", []))
    if step == "lines":
        return "\n".join(f"{x.get('id')}：{x.get('text', '')}" for x in d.get("line", []))
    return ""


def _at_head(rel):
    r = subprocess.run(["git", "show", f"HEAD:{rel}"], cwd=WS, capture_output=True)
    return r.stdout.decode("utf-8", "replace") if r.returncode == 0 else None


def upstream_diff(p, key):
    """For a step whose approval went stale because a level above changed: what changed up there, as diffs.
    Compared with how it looked when the step was approved (or, for old approvals, with the last 提交)."""
    a = _approvals(p).get(key) or {}
    f = SNAP / p / f"{key}.json"
    snap = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    out = []
    for k, old_v in (a.get("up") or {}).items():
        if _version(p, k) == old_v:
            continue
        before, since = (snap[k], "确认这一步的时候") if k in snap else (_text(p, k, _at_head), "最后一次提交")
        now = _text(p, k)
        diff = "\n".join(difflib.unified_diff(before.splitlines(), now.splitlines(), f"{since}", "现在", n=1, lineterm=""))
        out.append({"key": k, "name": _name(k), "since": since, "diff": diff or "（找不到之前的样子，只知道改过）"})
    return out


def _file_of(p, key):
    if key == "knowledge":
        f = _first(p, KNOWLEDGE)
        return workspace.rel(f) if f else None
    if key == "story":
        return f"projects/{p}/story.md"
    ep = key.partition(".")[0]
    return f"projects/{p}/episodes/{ep}/script.toml"


def downstream(p, key):
    """The steps below this one that already have something written (what a change here may need to reach)."""
    eps = [e["id"] for e in next((x["episodes"] for x in workspace.projects() if x["id"] == p), [])]
    below = []
    if key == "knowledge":
        below.append("story")
    if key in ("knowledge", "story"):
        below += [f"{e}.{s}" for e in eps for s in EP_STEPS]
    else:
        ep, _, step = key.rpartition(".")
        if step in EP_STEPS:
            below += [f"{ep}.{s}" for s in EP_STEPS[EP_STEPS.index(step) + 1:]]
    return [k for k in below if _version(p, k)]


def self_diff(p, key):
    """What changed in this step: against how it was when last approved, else against the version before the last 提交 that touched it."""
    f = SNAP / p / f"{key}.json"
    snap = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    now = _text(p, key)
    if "_self" in snap:
        before, since = snap["_self"], "上次确认的时候"
    else:
        rel = _file_of(p, key)
        head = _text(p, key, _at_head)
        if head != now:
            before, since = head, "最后一次提交"
        else:
            r = subprocess.run(["git", "log", "-1", "--format=%h", "--", rel], cwd=WS, capture_output=True, text=True, encoding="utf-8", errors="replace")
            c = r.stdout.strip()
            def at_parent(x, c=c):
                q = subprocess.run(["git", "show", f"{c}^:{x}"], cwd=WS, capture_output=True)
                return q.stdout.decode("utf-8", "replace") if q.returncode == 0 else None
            before, since = (_text(p, key, at_parent), f"提交 {c} 之前") if c else (now, "")
    diff = "\n".join(difflib.unified_diff(before.splitlines(), now.splitlines(), since, "现在", n=1, lineterm=""))
    return {"since": since, "diff": diff, "down": [{"key": k, "name": _name(k)} for k in downstream(p, key)]}


def _approval(p, key, appr):
    a = appr.get(key)
    v = _version(p, key)
    if not a or not v:
        return None
    if a.get("version") != v:
        return {**a, "stale": True, "why": "这一步自己改过了"}
    for k, old in (a.get("up") or {}).items():
        if _version(p, k) != old:
            return {**a, "stale": True, "why": f"上层「{_name(k)}」改过了，看看这一步要不要跟着改", "upstream": True}
    return a


def flow(p):
    cfg = projcfg.load(p)
    appr = _approvals(p)
    gates = set(cfg["generate"].get("gates", []))
    rel = lambda f: workspace.rel(f) if f and f.exists() else None  # noqa: E731

    def node(key, title, state, sub="", path=None, gate=None, open_=None):
        a = _approval(p, key, appr) if gate else None
        if gate and gate in gates and state == "done" and not (a and not a.get("stale")):
            state = "review"  # produced, waiting for a person
        return {"key": key, "title": title, "state": state, "sub": sub, "path": path, "gate": bool(gate and gate in gates),
                "approved": a, "open": open_, "down": len(downstream(p, key)) if gate and a and a.get("stale") and not a.get("upstream") else 0}

    nodes = []
    s_ok = bool(cfg.get("pitch")) and bool(cfg.get("title"))
    nodes.append(node("settings", "项目设置", "done" if s_ok else "todo",
                      "名称、目标、集数" if s_ok else "先填一句话目标", path=rel(projcfg.path(p)), open_="settings"))
    k = _first(p, KNOWLEDGE)
    est = estimate(p) if k else None
    ksub = ("估算 " + " / ".join(f"{e['minutes']}" for e in est["episodes"]) + " 分钟") if est and est["items"] else "资料、争议、能画的点"
    nodes.append(node("knowledge", "知识地图", "done" if k else "todo", ksub if k else "未开始", path=rel(k), gate="explore"))
    st = story.path(p)
    has_main = st.exists() and bool(story.section(st.read_text(encoding="utf-8"), "main"))
    nodes.append(node("story", "系列主线", "done" if has_main else "todo",
                      "主线问题、贯穿的比喻、上下集衔接" if has_main else "未开始", path=rel(st), gate="segments"))

    eps = []
    names = [e["id"] for e in next((x["episodes"] for x in workspace.projects() if x["id"] == p), [])]
    planned = [f"ep{i:02d}" for i in range(1, int(cfg.get("episodes") or 1) + 1)]
    target_s = float(cfg.get("minutes") or 5) * 60
    for e in planned + [x for x in names if x not in planned]:
        if e not in names:
            eps.append({"id": e, "title": None, "exists": False, "nodes": []})
            continue
        d = episode_dir(p, e)
        stt = jobs._status.get((p, e)) or {}
        shots = stt.get("shots", [])
        lines = stt.get("lines", [])
        dur = (stt.get("total") or 0) / 30 if lines else 0
        missing = stt.get("missing_lines") or []
        approved = sum(1 for x in shots if x.get("approved"))
        doc = _script(p, e) or {}
        plans, scenes, slines = doc.get("segment", []), doc.get("scene", []), doc.get("line", [])
        en = []
        psecs = sum(int(x.get("secs", 0)) for x in plans)
        en.append(node(f"{e}.segments", "分段", "done" if plans else "todo",
                       f"{len(plans)} 段 · 规划 {psecs // 60}:{psecs % 60:02d}" if plans else "未开始", gate="segments", open_="episode"))
        unscened = sum(1 for x in slines if not x.get("scene"))
        sc_state = "todo" if not scenes else ("doing" if unscened else "done")
        en.append(node(f"{e}.scenes", "分场", sc_state,
                       (f"{len(scenes)} 场" + (f" · {unscened} 句未分场" if unscened else "")) if scenes else
                       (f"{unscened} 句未分场" if unscened else "未开始"), gate="scenes", open_="episode"))
        n_state = "todo" if not lines else ("done" if dur >= target_s * 0.85 else "doing")
        en.append(node(f"{e}.lines", "旁白", n_state, f"{len(lines)} 句 · {int(dur // 60)}:{int(dur % 60):02d} / {int(target_s // 60)}:{int(target_s % 60):02d}",
                       path=rel(d / "script.toml"), gate="lines", open_="episode"))
        sh_state = "todo" if not shots else ("doing" if missing or n_state != "done" else "done")
        en.append(node(f"{e}.shots", "分镜", sh_state, f"{len(shots)} 镜" + (f" · {len(missing)} 句缺镜头" if missing else ""), open_="episode"))
        r_state = "todo" if not shots else ("done" if approved == len(shots) and sh_state == "done" else "doing")
        en.append(node(f"{e}.review", "逐镜确认", r_state, f"{approved}/{len(shots)} 已确认", open_="episode"))
        fresh = shots and all(x.get("full") == "fresh" for x in shots)
        x_state = "done" if stt.get("ep_full_url") and fresh and r_state == "done" else ("doing" if stt.get("ep_full_url") else "todo")
        en.append(node(f"{e}.export", "导出成片", x_state, "已导出" if stt.get("ep_full_url") else "未导出",
                       open_="episode"))
        meta_title = next((x["title"] for x in workspace.projects() if x["id"] == p for x in x["episodes"] if x["id"] == e), e)
        eps.append({"id": e, "title": meta_title, "exists": True, "nodes": en})

    # the next thing to do: first project node not done, else first episode node not done
    nxt = None
    for n in nodes:
        if n["state"] != "done":
            nxt = {"where": None, **n}
            break
    if not nxt:
        for ep in eps:
            if not ep["exists"]:
                nxt = {"where": ep["id"], "key": f"{ep['id']}.create", "title": "创建剧集", "state": "todo"}
                break
            for n in ep["nodes"]:
                if n["state"] not in ("done", "skip"):
                    nxt = {"where": ep["id"], **n}
                    break
            if nxt:
                break
    return {"project": nodes, "episodes": eps, "next": nxt, "gates": sorted(gates), "estimate": est if k else None}


HINTS = {
    "settings": "点「系列」那一行右边的设置图标，填好名称和一句话目标。",
    "knowledge": "在 AI 对话里说「做知识地图」，AI 会整理这个题目的资料、争议和能画出来的点。",
    "story": "在 AI 对话里说「写系列主线和分段」，AI 写出全系列的主线、上下集衔接，以及每集分几段、每段讲什么。",
    "segments": "在 AI 对话里说「给 {ep} 分段」，AI 按系列主线写出这一集每段的规划卡；也可以在工作台里自己加段。",
    "scenes": "在 AI 对话里说「给 {ep} 分场」，AI 把每段分成几场，写出每场的作用、要点和画面意思（这就是大纲）。",
    "lines": "在 AI 对话里说「写 {ep} 旁白」，AI 按每场的要点写句子；也可以在工作台里直接写。",
    "shots": "在 AI 对话里说「给 {ep} 配分镜」，或在工作台的句子上加镜头。",
    "review": "在工作台展开到「镜头」，逐个看草稿，满意就确认这一镜。",
    "export": "全部确认后导出正式版。",
    "create": "在 AI 对话里说「新建 {ep}」，或在设置里把计划集数调大后创建。",
}


def hint(nxt):
    if not nxt:
        return "全部完成。"
    kind = nxt["key"].split(".")[-1]
    h = HINTS.get(kind, "")
    a = nxt.get("approved") or {}
    if nxt.get("state") == "review" and a.get("stale") and a.get("upstream"):
        h = f"{a.get('why')}。点「让 AI 对照修改」让 AI 列出要跟着改的地方；看过觉得不用改，就点「上层改过，复核」。"
    elif nxt.get("state") == "review" and a.get("stale"):
        h = (f"你改过「{nxt['title']}」。下层已经写好的 {nxt.get('down')} 处可能要跟着改：先点「让 AI 对照下层」，再点「改过了，重新确认」。"
             if nxt.get("down") else f"你改过「{nxt['title']}」，看过没问题就点「改过了，重新确认」。")
    elif nxt.get("state") == "review":
        h = "AI 已经写好，等你看过后点「确认」（这是你在「设置 → 人工把关」里勾选的步骤）。"
    return h.replace("{ep}", nxt.get("where") or "")
