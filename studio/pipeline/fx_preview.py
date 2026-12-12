"""Preview strips for the effects library: every transition between the same two sample shots.

    python3 studio/pipeline/fx_preview.py                 # all transitions -> library/effects/previews/<name>.png
    python3 studio/pipeline/fx_preview.py iris ink        # only these
    python3 studio/pipeline/fx_preview.py --video iris    # also a short mp4 of the transition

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


def main(args):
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
