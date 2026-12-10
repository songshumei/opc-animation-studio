"""Q版火柴人 characters as library assets (art style "stick": drawn by render/src/stick.tsx, free, local).

An asset's  "stick" field (assets.json) is the character's whole look in this style:
    {"look": "bun", "color": "#…", "acc": ["beard"], "s": 1.05, "tag": "古公亶父",
     "pose": "gong", "hold": "box", "face": "smug"}        # pose/hold/face: the third figure of the sheet
    {"prop": "baby"}                                         # a character drawn as a prop (后稷 as a newborn)
render(ids) draws <id>/stick/sheet.png (facing right, facing left talking, signature pose) and front.png,
and resets "final": a changed look must be confirmed again in 资产.
A 火柴人 shot points an actor at it with  asset = "<id>"; build.py fills look/color/acc/name from here
(apply()), and the shot's own s multiplies the asset's s (depth in the shot × the character's size).
"""
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import assets as A  # noqa: E402
from paths import NODE, RENDER, node_env  # noqa: E402

STYLE = "stick"
LOOK_KEYS = ("look", "color", "acc")  # q (Q build) stays the shot's


def spec(aid):
    return (A.load()["assets"].get(aid) or {}).get("stick")


def apply(actor, lib=None):
    """A shot's actor with its asset's look filled in (the shot keeps x/y/acts/dir; s = asset s × shot s)."""
    aid = actor.get("asset")
    if not aid:
        return actor
    a = (lib or A.load()["assets"]).get(aid) or {}
    sp = a.get("stick")
    if not sp:
        return actor
    out = {k: v for k, v in actor.items() if k not in LOOK_KEYS}
    out.update({k: sp[k] for k in LOOK_KEYS if k in sp})
    if actor.get("acc"):  # a shot may add things for the moment (墨镜、金链子) on top of the asset's own
        out["acc"] = list(dict.fromkeys([*sp.get("acc", []), *actor["acc"]]))
    out["s"] = round(sp.get("s", 1) * actor.get("s", 1), 3)
    if "name" not in actor:
        out["name"] = sp.get("tag", a.get("name", ""))
    return out


def _sheet_spec(aid, a, sp):
    name = sp.get("tag", a["name"])
    k = 1.6
    if sp.get("prop"):
        params = {"bg": "white", "props": [{"kind": sp["prop"], "x": 960, "y": 760, "s": 5}]}
    else:
        base = {"name": name, "look": sp.get("look", "bun"), "y": 940, "s": round(sp.get("s", 1) * k, 3),
                **{x: sp[x] for x in ("color", "acc", "q") if x in sp}}
        sig = {"at": 0, "pose": sp.get("pose", "cheer"), "face": sp.get("face", "happy")}
        if sp.get("hold"):
            sig["hold"] = sp["hold"]
        params = {"bg": "white", "tags": True, "q": sp.get("q", True), "actors": [  # ep01 is Q版: big heads

            {**base, "x": 420, "acts": [{"at": 0, "pose": "stand", "face": "plain"}]},
            {**base, "x": 960, "dir": -1, "acts": [{"at": 0, "pose": "point", "face": "talk"}]},
            {**base, "x": 1500, "acts": [sig]}]}
    return {"id": f"asset-{aid}", "template": "stick", "dur": 60, "transition": "cut", "camera": {}, "params": params,
            "overlays": []}


def render(ids):
    from PIL import Image
    lib = A.load()["assets"]
    todo = [(aid, lib[aid], lib[aid]["stick"]) for aid in ids if lib.get(aid, {}).get("stick")]
    if not todo:
        return []
    tmp = Path(tempfile.mkdtemp(prefix="stick-cast-"))
    jobs = [{"id": aid, "out": str(tmp / f"{aid}.png"), "at": 0.5, "scale": 1, "spec": _sheet_spec(aid, a, sp)} for aid, a, sp in todo]
    (tmp / "jobs.json").write_text(json.dumps(jobs, ensure_ascii=False), encoding="utf-8")
    subprocess.run([NODE, "scripts/render-shots.mjs", str(tmp / "jobs.json"), "--stills"], cwd=RENDER, env=node_env(),
                   check=True, stdout=subprocess.DEVNULL)
    done = []
    for aid, a, sp in todo:
        out = A.adir(aid, STYLE)
        out.mkdir(parents=True, exist_ok=True)
        im = Image.open(tmp / f"{aid}.png").convert("RGB")
        im.save(out / "sheet.png")
        (im.crop((660, 120, 1260, 1000)) if sp.get("prop") else im.crop((160, 120, 680, 1000))).save(out / "front.png")
        m = A.meta(aid, STYLE)
        info = {"engine": "火柴人引擎（render/src/stick.tsx，本地渲染，不花钱）", "stick": sp, "t": time.strftime("%Y-%m-%d %H:%M:%S")}
        if m.get("final") and (m.get("images", {}).get("sheet.png") or {}).get("stick") != sp:
            m["final"], m["by"] = False, None  # the look changed: confirm again
        m["images"] = {"sheet.png": info, "front.png": {**info, "from": "sheet.png 左边那个"}}
        A._meta_save(aid, STYLE, m)
        done.append(aid)
    return done


if __name__ == "__main__":
    ids = sys.argv[1:] or [k for k, v in A.load()["assets"].items() if v.get("stick")]
    print(" ".join(render(ids)))
