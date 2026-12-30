"""人物与布景 (cast and place) for the workbench: the costume, place and face libraries with their pictures, and who is in a shot,
by the names the shot file uses. The panel writes names back with POST /api/wb/{p}/shots/{e} (wb.patch_shots, one undo step)."""
import json
from functools import lru_cache

try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

from fastapi import APIRouter

from . import workspace
from .app import _ep  # app.py imports this module after defining it
from .config import episode_dir

import assets as A  # noqa: E402  (studio/pipeline, on sys.path via config)
import cards  # noqa: E402

router = APIRouter()


def _entries(kind):
    out = []
    for k, v in cards.lib(kind).items():
        f = cards.PREVIEWS / kind / f"{k}.jpg"
        out.append({"id": k, "zh": v["zh"], "en": v.get("en", v["zh"]), "era": v.get("era", ""), "source": v.get("source", ""), "guess": v.get("guess", ""),
                    "three": bool(v.get("three")), "preview": f"/files/cast/{kind}/{k}.jpg?{int(f.stat().st_mtime)}" if f.exists() else None})
    return out


@router.get("/api/cast")
def api_cast():
    """{costumes: [...], places: [...], faces: [{id, zh}]}: read from the library files each time, new entries just appear."""
    return {"costumes": _entries("costumes"), "places": _entries("places"),
            "faces": [{"id": k, "zh": v["zh"], "en": k} for k, v in cards.lib("faces").items()]}


@lru_cache(maxsize=1)
def _lengths():
    d = json.loads((cards.RENDER / "src/actor-motions.json").read_text(encoding="utf-8"))
    return {k: len(m["frames"]) / 30 for k, m in d["motions"].items()}


def _secs(a, pace):
    """How long an act lasts (as actSecs in render/src/actor.tsx)."""
    if a.get("secs") is not None:
        return a["secs"]
    do = a.get("do")
    rate = abs(a.get("rate", 1)) * (pace if str(do).startswith("walk") else 1) * (1 - 0.32 * a.get("load", 0))
    return {"stow": 1.1, "hold": 1}.get(do) or _lengths().get(do, 1) / max(rate, 0.05)


def _known(kind, what, name):
    """(id, shown name) of a library entry a shot names; id = None when the library has no such entry."""
    try:
        k, v = cards.pick(cards.lib(kind), name, what)
        return {"id": k, "name": v["zh"]}
    except RuntimeError:
        return {"id": None, "name": str(name)}


def _person(x, path, db):
    r = {"path": path, "name": "", "extra": bool(x.get("extra"))}
    card = None
    if x.get("asset"):
        aid = A.find(x["asset"])
        a = db.get(aid) or {}
        card = a.get("card")
        r.update(name=a.get("name", x["asset"]), card=True, color=(card or {}).get("mark"), looks=list((card or {}).get("looks", {})),
                 look=x.get("look") or next(iter((card or {}).get("looks", {})), ""), final=A.state(aid, cards.STYLE) == "final" if a else False)
    else:
        r["card"] = False
        r["costume"] = _known("costumes", "服饰", x["costume"]) if x.get("costume") else None
        r["color"] = x.get("color") or (cards.lib("costumes")[r["costume"]["id"]]["mark"] if r["costume"] and r["costume"]["id"] else x.get("scarf"))
    pace, t, acts = ((card or {}).get("manner") or {}).get("pace", 1), 0.0, []
    for i, a in enumerate(x.get("acts") or []):
        n, f = _secs(a, pace), a.get("face")
        start = a["at"] if isinstance(a.get("at"), (int, float)) else t   # (3D leaders give the start of an act themselves)
        acts.append({"i": i, "from": round(start, 1), "to": round(start + n, 1), "do": a.get("do", ""),
                     "face": None if f is None else _known("faces", "表情", f) if isinstance(f, str) else {"id": None, "name": "自定"}})
        t = start + n
    r["acts"] = acts
    return r


@router.get("/api/episodes/{p}/{e}/shots/{sid}/cast")
def api_shot_cast(p: str, e: str, sid: str):
    """{template, place, people: [{path, name, card, look, looks, costume, acts}]}; null for a block without costumes and places."""
    _ep(p, e)
    workspace.check_id(sid, "镜头编号")
    f = episode_dir(p, e) / "shots" / f"{sid}.toml"
    if not f.exists():
        raise workspace.Invalid(f"没有这个镜头：{sid}")
    s = tomllib.loads(f.read_text(encoding="utf-8"))
    pr, db, people = s.get("params", {}), A.load()["assets"], []
    if s.get("template") == "stick":   # the comic figure: only people dressed from the libraries; its faces and backgrounds have their own page (特效)
        people = [{**_person({k: v for k, v in x.items() if k != "acts"}, ["params", "actors", i], db), "army": False}
                  for i, x in enumerate(pr.get("actors") or []) if cards.has_card(x, db)]
        return {"template": "stick", "place": None, "people": people} if people else None
    if s.get("template") not in cards.TEMPLATES:
        return None
    for k in ("leaders", "actors", "armies"):
        for i, x in enumerate(pr.get(k) or []):
            people.append({**_person(x, ["params", k, i], db), "army": k == "armies"})
    for i, d in enumerate(pr.get("duos") or []):   # two people who play together: who they are; what they do is written for both (acts of the duo)
        for j, x in enumerate(d.get("who") or []):
            people.append({**_person({k: v for k, v in x.items() if k != "acts"}, ["params", "duos", i, "who", j], db), "army": False})
    if not pr.get("actors") and s["template"] == "actor":   # the only person, described by [params] itself
        people.append({**_person(pr, ["params"], db), "army": False})
    elif not pr.get("armies") and s["template"] == "army3d" and pr.get("n", 0 if pr.get("duos") else 1):
        people.append({**_person({k: v for k, v in pr.items() if k in ("costume", "color")}, ["params"], db), "army": True})
    return {"template": s["template"], "place": _known("places", "布景", pr["place"]) if pr.get("place") else None, "people": people}
