"""特效库 (effects library) for the workbench: the three catalogs with previews, and reading / writing a shot's transition, on-screen text and looks."""
import tomllib

import tomlkit
from fastapi import APIRouter, Body, Request

from . import jobs, workspace
from .app import _ep, _op, actor  # app.py imports this module after defining them
from .config import episode_dir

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
    return out


def _item(v):
    """Lists and tables nested in an overlay stay inline ({...} / [...]) instead of becoming [[overlays.nodes]] tables."""
    if isinstance(v, dict):
        t = tomlkit.inline_table()
        for k, x in v.items():
            t[k] = _item(x)
        return t
    if isinstance(v, list):
        a = tomlkit.array()
        for x in v:
            a.append(_item(x))
        if len(v) > 2 and any(isinstance(x, dict) for x in v):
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
    return {"transition": s.get("transition"), "overlays": s.get("overlays", []), "look": s.get("look", [])}


@router.post("/api/episodes/{p}/{e}/shots/{sid}/effects")
def api_set_shot_effects(p: str, e: str, sid: str, request: Request, body: dict = Body(...)):
    """body {transition?, overlays?, look?, base?}: each given field replaces the shot file's (null / empty removes it)."""
    f = _shot_file(p, e, sid)
    doc = tomlkit.parse(f.read_text(encoding="utf-8"))
    new = {k: body[k] for k in ("transition", "overlays", "look") if k in body}
    bad = fxlib.check_shot({k: v for k, v in new.items() if v})
    if bad:
        raise workspace.Invalid("；".join(bad))
    changed = []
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
