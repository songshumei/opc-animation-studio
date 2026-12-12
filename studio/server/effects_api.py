"""特效库 (effects library) for the workbench: the transition catalog, its previews, and setting a shot's transition."""
import tomllib

import tomlkit
from fastapi import APIRouter, Body, Request

from . import jobs, workspace
from .app import _ep, _op, actor  # app.py imports this module after defining them
from .config import episode_dir

import fxlib  # noqa: E402  (studio/pipeline, on sys.path via config)

router = APIRouter()


@router.get("/api/effects/transitions")
def api_transitions():
    """The catalog (library/effects/transitions.toml) as a list, with each entry's preview strip URL when there is one."""
    fxlib.transitions.cache_clear()
    out = []
    for n, e in fxlib.transitions().items():
        prev = fxlib.LIB / "previews" / f"{n}.png"
        out.append({"name": n, **e, "preview": f"/files/effects/previews/{n}.png" if prev.exists() else None})
    return out


@router.post("/api/episodes/{p}/{e}/shots/{sid}/transition")
def api_shot_transition(p: str, e: str, sid: str, request: Request, body: dict = Body(...)):
    """body {transition: "iris" | {kind, ...} | null, base?}: write it into the shot file (null / "cut" removes it)."""
    _ep(p, e)
    workspace.check_id(sid, "镜头编号")
    f = episode_dir(p, e) / "shots" / f"{sid}.toml"
    if not f.exists():
        raise workspace.Invalid(f"没有这个镜头：{sid}")
    tr = body.get("transition")
    bad = fxlib.check_transition(tr)
    if bad:
        raise workspace.Invalid("；".join(bad))
    doc = tomlkit.parse(f.read_text(encoding="utf-8"))
    if not tr or tr == "cut":
        doc.pop("transition", None)
    elif isinstance(tr, str):
        doc["transition"] = tr
    else:
        t = tomlkit.inline_table()
        t.update(tr)
        doc["transition"] = t
    text = tomlkit.dumps(doc)
    tomllib.loads(text)
    r = workspace.write_file(workspace.rel(f), text, body.get("base"), actor(request), f"{e} 镜头 {sid} 转场：{fxlib.kind(tr)}")
    jobs.enqueue("refresh", p, e, {"auto_draft": False}, actor=actor(request))
    return _op(request, "transition", f"{p}/{e}/{sid}", body, r)
