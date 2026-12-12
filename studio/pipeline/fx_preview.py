"""Preview strips for the effects library: every transition between the same two sample shots.

    python3 studio/pipeline/fx_preview.py                 # all transitions -> library/effects/previews/<name>.png
    python3 studio/pipeline/fx_preview.py iris ink        # only these
    python3 studio/pipeline/fx_preview.py --video iris    # also a short mp4 of the transition
    python3 studio/pipeline/fx_preview.py --overlays [names]   # on-screen text -> previews/overlays/<name>.png (3 moments)
    python3 studio/pipeline/fx_preview.py --looks [names]      # looks -> previews/looks/<name>.png (without | with)

The sample pair is library/effects/previews/_pair.json ({"a": spec, "b": spec}, two 火柴人 shots of the Zhou demo).
Each strip shows the transition at 1/6 … 5/6 of its length. Renders locally, costs nothing.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import fxlib  # noqa: E402
from paths import FFMPEG, NODE, RENDER, node_env, render_env  # noqa: E402

OUT = fxlib.LIB / "previews"
STEPS = [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6]


def _render(jobs, tmp):
    jf = tmp / "jobs.json"
    jf.write_text(json.dumps(jobs, ensure_ascii=False), encoding="utf-8")
    subprocess.run([NODE, "scripts/render-shots.mjs", str(jf), "--stills"], cwd=RENDER, env=node_env(**render_env(None)), check=True)


def _strip(files, out):
    out.parent.mkdir(parents=True, exist_ok=True)
    ins = sum((["-i", str(f)] for f in files), [])
    n = len(files)
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", *ins, "-filter_complex",
                    "".join(f"[{i}:v]pad=iw+8:ih:0:0:white[p{i}];" for i in range(n)) + "".join(f"[p{i}]" for i in range(n)) + f"hstack=inputs={n}",
                    str(out)], check=True)
    print(f"✓ {out}")


MAP_OVERLAYS = {"route", "regions"}


def others(kind, names):
    """Overlays: the catalog example on the sample shot at 3 moments. Looks: the sample shot without | with."""
    pair = json.loads((OUT / "_pair.json").read_text(encoding="utf-8"))
    b = {**pair["b"], "subtitle": None, "subtitles": [], "transition": "cut", "dur": 90}
    k = "overlays" if kind == "--overlays" else "looks"
    names = names or list(fxlib.catalog(k))
    tmp = Path(tempfile.mkdtemp(prefix="fxprev-"))
    jobs, plan = [], {}
    for n in names:
        ex = fxlib.examples(k, fxlib.catalog(k)[n])
        if k == "overlays":
            spec = {**b, "id": f"fx-{n}", "overlays": [{**o, "at": 0, **({"strike_at": 0.55} if "strike_at" in o else {})} for o in ex]}
            if n in MAP_OVERLAYS:  # maps read as maps on plain paper, without the sample's figure in the way
                spec["params"] = {**b.get("params", {}), "bg": "paper", "actors": [], "props": [], "fx": []}
            frames = [10, 30, 75]
            specs = [spec] * 3
        else:
            look = [{**x, "at": 0} if isinstance(x, dict) else x for x in ex]
            specs = [{**b, "id": f"fx-{n}-0"}, {**b, "id": f"fx-{n}", "look": look}]
            frames = [40, 40]
        plan[n] = []
        for i, (sp, fr) in enumerate(zip(specs, frames)):
            f = tmp / f"{n}-{i}.png"
            jobs.append({"id": f"{n}-{i}", "out": str(f), "spec": sp, "at": (fr + 0.01) / sp["dur"], "scale": 0.3})
            plan[n].append(f)
    _render(jobs, tmp)
    for n, files in plan.items():
        _strip(files, fxlib.preview_path(k, n))


# 火柴人 vocabulary sheets: one cell per name, [crop w, h, x, y] at half scale, columns
STICK_CELL = {"pose": (420, 300, 250, 185, 6), "face": (220, 200, 370, 120, 9), "look": (260, 270, 350, 185, 6),
              "acc": (260, 270, 350, 185, 7), "prop": (400, 330, 280, 130, 6), "fx": (300, 240, 330, 170, 8), "bg": (960, 540, 0, 0, 5)}


def stick_sheets(cats):
    """previews/stick/<cat>.png: every name of a 火柴人 category in a labelled grid."""
    pair = json.loads((OUT / "_pair.json").read_text(encoding="utf-8"))
    base = {k: v for k, v in pair["b"].items() if k not in ("camera", "look", "overlays", "transition", "prev", "grade")}
    base.update(template="stick", subtitle=None, subtitles=[], dur=60, overlays=[])
    tmp = Path(tempfile.mkdtemp(prefix="stickprev-"))
    cats = cats or list(fxlib.STICK)
    jobs, cells = [], {}
    for cat in cats:
        cells[cat] = []
        for i, n in enumerate(fxlib.stick()[cat]):
            actor = {"x": 960, "y": 860, "s": 1.4, "look": "bun", "acts": [{"at": 0, "pose": "stand", "face": "happy"}]}
            p = {"q": True, "bg": "white", "tags": False, "bounce": 0, "actors": [actor]}
            if cat == "pose": actor["acts"] = [{"at": 0, "pose": n, "face": "plain"}]
            elif cat == "face": actor.update(s=2.0, acts=[{"at": 0, "face": n}])
            elif cat == "look": actor["look"] = n
            elif cat == "acc": actor.update(look="stick", acc=[n])
            elif cat == "prop": p.update(actors=[], props=[{"kind": n, "x": 960, "y": 860, "s": 0.8, "text": "周", "lit": True, "w": 300, "n": 3,
                                                       "marks": [{"x": 0.3, "y": 0.4, "text": "岐"}, {"x": 0.7, "y": 0.6, "text": "镐"}]}])
            elif cat == "fx": p.update(actors=[], fx=[{"at": 0, "kind": n, "x": 960, "y": 600, "s": 1.5, "len": 1}])
            elif cat == "bg": p.update(actors=[], bg=n)
            out = tmp / f"{cat}-{i}.png"
            jobs.append({"id": f"{cat}-{i}", "out": str(out), "spec": {**base, "id": f"st-{cat}-{i}", "params": p}, "at": 20.01 / 60, "scale": 0.5})
            cells[cat].append((n, out))
    _render(jobs, tmp)
    for cat in cats:
        w, h, x, y, cols = STICK_CELL[cat]
        sc = "scale=480:270," if cat == "bg" else ""
        lab = []
        for i, (n, f) in enumerate(cells[cat]):
            o = tmp / f"{cat}-{i}-c.png"
            txt = n.replace("!", "\\!").replace("?", "\\?") if False else n
            subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", str(f), "-vf",
                            f"crop={w}:{h}:{x}:{y},{sc}pad=iw+6:ih+34:3:0:white,drawtext=text='{txt}':x=(w-tw)/2:y=h-28:fontsize=22:fontcolor=0x2b2b33",
                            str(o)], check=True)
            lab.append(o)
        rows = [lab[i:i + cols] for i in range(0, len(lab), cols)]
        rowfiles = []
        for r, row in enumerate(rows):
            rf = tmp / f"{cat}-row{r}.png"
            ins = sum((["-i", str(f)] for f in row), [])
            pad = len(rows) > 1 and len(row) < cols
            fc = ("".join(f"[{i}:v]" for i in range(len(row))) + f"hstack=inputs={len(row)}" if len(row) > 1 else "[0:v]null")
            cw = (480 if cat == "bg" else w) + 6
            fc += f",pad={cw * cols}:ih:0:0:white" if pad else ""
            subprocess.run([FFMPEG, "-y", "-loglevel", "error", *ins, "-filter_complex", fc, str(rf)], check=True)
            rowfiles.append(rf)
        dst = OUT / "stick" / f"{cat}.png"
        dst.parent.mkdir(parents=True, exist_ok=True)
        ins = sum((["-i", str(f)] for f in rowfiles), [])
        fc = "".join(f"[{i}:v]" for i in range(len(rowfiles))) + f"vstack=inputs={len(rowfiles)}" if len(rowfiles) > 1 else "[0:v]null"
        subprocess.run([FFMPEG, "-y", "-loglevel", "error", *ins, "-filter_complex", fc, str(dst)], check=True)
        print(f"✓ {dst}")


def main(args):
    if "--stick" in args:
        return stick_sheets([a for a in args if not a.startswith("--")])
    if "--overlays" in args or "--looks" in args:
        kind = "--overlays" if "--overlays" in args else "--looks"
        return others(kind, [a for a in args if not a.startswith("--")])
    video = "--video" in args
    names = [a for a in args if not a.startswith("--")] or list(fxlib.transitions())
    pair = json.loads((OUT / "_pair.json").read_text(encoding="utf-8"))
    a, b = pair["a"], pair["b"]
    prev = {k: a[k] for k in ("template", "dur", "camera", "params", "freeze", "grade") if k in a}
    tmp = Path(tempfile.mkdtemp(prefix="fxprev-"))
    jobs, vjobs = [], []
    for n in names:
        e = fxlib.transitions()[n]
        ln = max(1, e["len"])
        spec = {**b, "id": f"fx-{n}", "transition": n, "prev": prev, "subtitle": None, "subtitles": [], "dur": max(b["dur"], ln + 10)}
        for i, k in enumerate(STEPS):
            fr = max(0, min(ln - 1, round(ln * k))) if e["len"] else 0
            jobs.append({"id": f"{n}-{i}", "out": str(tmp / f"{n}-{i}.png"), "spec": spec, "at": (fr + 0.01) / spec["dur"], "scale": 0.25})
        if video:
            vjobs.append({"id": n, "out": str(OUT / f"{n}.mp4"), "spec": {**spec, "dur": ln + 20}, "scale": 0.5})
    jf = tmp / "jobs.json"
    jf.write_text(json.dumps(jobs, ensure_ascii=False), encoding="utf-8")
    subprocess.run([NODE, "scripts/render-shots.mjs", str(jf), "--stills"], cwd=RENDER, env=node_env(**render_env(None)), check=True)
    if vjobs:
        vf = tmp / "vjobs.json"
        vf.write_text(json.dumps(vjobs, ensure_ascii=False), encoding="utf-8")
        subprocess.run([NODE, "scripts/render-shots.mjs", str(vf)], cwd=RENDER, env=node_env(**render_env(None)), check=True)
    OUT.mkdir(parents=True, exist_ok=True)
    for n in names:
        ins = sum((["-i", str(tmp / f"{n}-{i}.png")] for i in range(len(STEPS))), [])
        subprocess.run([FFMPEG, "-y", "-loglevel", "error", *ins, "-filter_complex",
                        "".join(f"[{i}:v]pad=iw+8:ih:0:0:white[p{i}];" for i in range(len(STEPS))) + "".join(f"[p{i}]" for i in range(len(STEPS))) + f"hstack=inputs={len(STEPS)}",
                        str(OUT / f"{n}.png")], check=True)
        print(f"✓ {OUT / (n + '.png')}")


if __name__ == "__main__":
    main(sys.argv[1:])
