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


def main(args):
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
