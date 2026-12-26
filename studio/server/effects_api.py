"""特效库 (effects library) for the workbench: the catalogs with previews, and reading / writing a shot's transition, on-screen text,
looks and (火柴人 shots) the stick vocabulary in [params]: bg, props, fx, actors."""
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

import tomlkit
from fastapi import APIRouter, Body, Request

from . import jobs, workspace
from .app import _ep, _op, actor  # app.py imports this module after defining them
from .config import episode_dir

import blocks  # noqa: E402
import camera_moves  # noqa: E402
import fxlib  # noqa: E402  (studio/pipeline, on sys.path via config)

router = APIRouter()


@router.get("/api/effects")
def api_effects():
    """All three catalogs: {transitions: [...], overlays: [...], looks: [...]}, each entry with its preview URL (or null)."""
    fxlib.clear()
    out = {}
    for k in fxlib.KINDS:
        out[k] = []
        for n, e in fxlib.catalog(k).items():
            pv = fxlib.preview_path(k, n)
            out[k].append({"name": n, **e, "examples": fxlib.examples(k, e), "common": fxlib.KINDS[k]["common"],
                           "preview": f"/files/effects/{pv.relative_to(fxlib.LIB).as_posix()}" if pv.exists() else None})
    st = {c: [{"name": n, **e} for n, e in fxlib.stick()[c].items()] for c in fxlib.STICK}
    st["sheets"] = {c: f"/files/effects/previews/stick/{c}.png" for c in fxlib.STICK if (fxlib.LIB / "previews" / "stick" / f"{c}.png").exists()}
    out["stick"] = st
    # picture blocks that declare parameters (library/blocks/): the 「画面」 tab
    bl = {}
    for tid, v in blocks.templates().items():
        ps = blocks.params(tid)
        if ps:
            pv = blocks.preview(tid)
            bl[tid] = {"zh": v.get("zh", tid), "en": v.get("en", tid), "what": v.get("what", ""), "params": ps,
                       "preview": f"/files/blocks/{pv.relative_to(blocks.BOX).as_posix()}" if pv else None}
    out["blocks"] = bl
    return out


def _item(v, inline=False):
    """Lists and tables nested in an overlay stay inline ({...} / [...]) instead of becoming [[overlays.nodes]] tables.
    Only a list that is not inside an inline table may span lines (TOML 1.0 forbids newlines inside {...})."""
    if isinstance(v, dict):
        t = tomlkit.inline_table()
        for k, x in v.items():
            t[k] = _item(x, True)
        return t
    if isinstance(v, list):
        a = tomlkit.array()
        for x in v:
            a.append(_item(x, inline))
        if not inline and len(v) > 2 and any(isinstance(x, dict) for x in v):
            a.multiline(True)
        return a
    return v


def _shot_file(p, e, sid):
    _ep(p, e)
    workspace.check_id(sid, "镜头编号")
    f = episode_dir(p, e) / "shots" / f"{sid}.toml"
    if not f.exists():
        raise workspace.Invalid(f"没有这个镜头：{sid}")
    return f


@router.get("/api/episodes/{p}/{e}/shots/{sid}/effects")
def api_shot_effects(p: str, e: str, sid: str):
    """The shot file's own transition / overlays / look (not the build's beat-adjusted copy)."""
    s = tomllib.loads(_shot_file(p, e, sid).read_text(encoding="utf-8"))
    r = {"transition": s.get("transition"), "overlays": s.get("overlays", []), "look": s.get("look", [])}
    if s.get("template") == "stick":
        pr = s.get("params", {})
        r["stick"] = {k: pr.get(k, [] if k != "bg" else "sky") for k in STICK_KEYS}
    ps = blocks.params(s.get("template", ""))
    if ps:   # the block's own parameters, as the shot file has them
        r["template"] = s.get("template")
        r["block"] = {k: v for k, v in s.get("params", {}).items() if k in ps}
    return r


STICK_KEYS = ("bg", "props", "fx", "actors")


@router.post("/api/episodes/{p}/{e}/shots/{sid}/effects")
def api_set_shot_effects(p: str, e: str, sid: str, request: Request, body: dict = Body(...)):
    """body {transition?, overlays?, look?, stick?: {bg?, props?, fx?, actors?}, block?: {name: value}, base?}: each given field
    replaces the shot file's (null / empty removes it). block = the picture block's declared parameters (library/blocks/)."""
    f = _shot_file(p, e, sid)
    doc = tomlkit.parse(f.read_text(encoding="utf-8"))
    new = {k: body[k] for k in ("transition", "overlays", "look") if k in body}
    bad = fxlib.check_shot({k: v for k, v in new.items() if v})
    stick = {k: v for k, v in (body.get("stick") or {}).items() if k in STICK_KEYS}
    if stick:
        if doc.get("template") != "stick":
            raise workspace.Invalid("这一镜不是火柴人镜头")
        bad += fxlib.check_stick({k: v for k, v in stick.items() if v})
    block = body.get("block")
    if block is not None:
        ps = blocks.params(doc.get("template", ""))
        if not ps:
            raise workspace.Invalid("这一镜的积木没有登记参数（library/blocks/）")
        block = {k: v for k, v in block.items() if k in ps}
        bad += blocks.check_params(doc.get("template", ""), {k: v for k, v in block.items() if v not in (None, "")})
    if bad:
        raise workspace.Invalid("；".join(bad))
    changed = []
    if block is not None:   # every declared parameter: the given value, or removed (= the block's default)
        pr = doc.setdefault("params", tomlkit.table())
        for k in blocks.params(doc.get("template", "")):
            v = block.get(k)
            if v in (None, "") or (isinstance(v, (list, dict)) and not v and k not in pr):
                pr.pop(k, None)
            else:
                pr[k] = _item(v)
        changed.append("画面参数")
    if stick:
        pr = doc.setdefault("params", tomlkit.table())
        for k, v in stick.items():
            if v in (None, "", []):
                pr.pop(k, None)
            elif k == "bg":
                pr[k] = v
            else:
                a = _item(v)
                a.multiline(True)
                pr[k] = a
        changed.append("火柴人 " + "、".join(stick))
    if "transition" in new:
        tr = new["transition"]
        if not tr or tr == "cut":
            doc.pop("transition", None)
        elif isinstance(tr, str):
            doc["transition"] = tr
        else:
            doc["transition"] = _item(tr)
        changed.append(f"转场 {fxlib.kind(tr)}")
    if "look" in new:
        if new["look"]:
            doc["look"] = _item(new["look"])
        else:
            doc.pop("look", None)
        changed.append("背景氛围")
    if "overlays" in new:
        doc.pop("overlays", None)
        if new["overlays"]:
            aot = tomlkit.aot()
            for o in new["overlays"]:
                t = tomlkit.table()
                for k, v in o.items():
                    t[k] = _item(v)
                aot.append(t)
            doc["overlays"] = aot
        changed.append("画面文字")
    text = tomlkit.dumps(doc)
    tomllib.loads(text)
    r = workspace.write_file(workspace.rel(f), text, body.get("base"), actor(request), f"{e} 镜头 {sid}：改" + "、".join(changed))
    jobs.enqueue("refresh", p, e, {"auto_draft": False}, actor=actor(request))
    return _op(request, "effects", f"{p}/{e}/{sid}", body, r)


SPOTS = {"中", "左", "右", "上", "下"}   # targets every block has (camera_moves.SPOT, kit planner spot())


def _switch_plan(doc, new):
    """What switching this shot to block `new` does: the [params] that go (everything the old block used, except the
    parameters every 3D block takes when the new one is 3D too), the ones kept, and camera targets the new block lacks."""
    nb = blocks.templates()[new]
    c3 = set(blocks.common3d()) if nb.get("dim") == "3d" else set()
    pr = doc.get("params") or {}
    base = lambda t: blocks.templates().get(t, {}).get("stick_of", t)
    same = base(doc.get("template", "")) == base(new)   # a block and its stick version: the same scene, same parameters
    remove = [] if same else [k for k in pr if k not in c3]
    keep = list(pr) if same else [k for k in pr if k in c3]
    cam = doc.get("camera") or {}
    names = []
    for e in camera_moves.flatten(list(cam.get("moves") or []), []):
        if isinstance(e.get("to"), str):
            names.append(e["to"])
    known = SPOTS | set(cam.get("anchors") or {}) | set(nb.get("anchors") or [])
    odd = sorted({n for n in names if n not in known})
    # a 3D block's points are all listed (anchors); a 2D block aims at things in its own [params] (nodes, anchors, actors)
    return {"from": doc.get("template", ""), "to": new, "remove": remove, "keep": keep,
            "missing": odd if nb.get("dim") == "3d" else [], "unchecked": [] if nb.get("dim") == "3d" else odd}


@router.post("/api/episodes/{p}/{e}/shots/{sid}/template")
def api_set_shot_template(p: str, e: str, sid: str, request: Request, body: dict = Body(...)):
    """body {template, dry?, base?}: switch the shot to another picture block (积木箱). dry = only say what would change
    ({from, to, remove, keep, missing, unchecked}); otherwise the old block's [params] go and the template is written."""
    new = body.get("template") or ""
    if new not in blocks.templates():
        raise workspace.Invalid(f"积木箱里没有「{new}」")
    f = _shot_file(p, e, sid)
    doc = tomlkit.parse(f.read_text(encoding="utf-8"))
    plan = _switch_plan(doc, new)
    if body.get("dry"):
        return plan
    if plan["from"] == new:
        raise workspace.Invalid("这一镜已经是这块积木")
    doc["template"] = new
    pr = doc.get("params")
    if pr is not None:
        for k in plan["remove"]:
            pr.pop(k, None)
        if not pr:
            doc.pop("params", None)
    text = tomlkit.dumps(doc)
    tomllib.loads(text)
    r = workspace.write_file(workspace.rel(f), text, body.get("base"), actor(request),
                             f"{e} 镜头 {sid}：换画面积木 {blocks.label(plan['from'])} → {blocks.label(new)}")
    jobs.enqueue("refresh", p, e, {"auto_draft": False}, actor=actor(request))
    return _op(request, "template", f"{p}/{e}/{sid}", body, r)
