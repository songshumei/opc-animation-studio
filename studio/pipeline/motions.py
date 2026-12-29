"""Bake the motion library: motion-capture clips (BVH) -> joint angles seen from the side.

  $PY studio/pipeline/motions.py <dir with the .bvh files>

Clips are listed in library/motions/motions.toml (CMU Graphics Lab Motion Capture Database, no restrictions on use;
BVH version by Bruce Hahne, mirrored at github.com/una-dinosauria/cmu-mocap, data/<subject>/<clip>.bvh).
Writes studio/render/src/actor-motions.json: {id: {fps, loop, events, frames: [[angle ...] ...]}}, angles in degrees
in the order of CH. The person faces right. Arms, legs: 0 = straight down, + = forward. Spine, head: 0 = straight up, + = forward.
Only angles are kept: the render side builds the figure with its own proportions and finds where the feet carry it.
"""
import json
import sys
import tomllib
from pathlib import Path

import numpy as np

STUDIO = Path(__file__).resolve().parent.parent
LIST = STUDIO.parent / "library" / "motions" / "motions.toml"
OUT = STUDIO / "render" / "src" / "actor-motions.json"   # in src: a new motion re-renders the shots
FPS = 30
# n = near side, f = far side: upper arm, forearm, thigh, shin, foot
CH = ["sp1", "sp2", "head", "nua", "nfa", "fua", "ffa", "nth", "nsh", "nft", "fth", "fsh", "fft"]
SEG = {"sp1": ("Hips", "Spine1"), "sp2": ("Spine1", "Neck1"), "head": ("Neck1", "Head_end"),
       "nua": ("RightArm", "RightForeArm"), "nfa": ("RightForeArm", "RightHand"), "fua": ("LeftArm", "LeftForeArm"), "ffa": ("LeftForeArm", "LeftHand"),
       "nth": ("RightUpLeg", "RightLeg"), "nsh": ("RightLeg", "RightFoot"), "nft": ("RightFoot", "RightToeBase"),
       "fth": ("LeftUpLeg", "LeftLeg"), "fsh": ("LeftLeg", "LeftFoot"), "fft": ("LeftFoot", "LeftToeBase")}
UP = {"sp1", "sp2", "head"}


def load(path):
    """BVH -> (joint names, positions [frame, joint, xyz]) at 30 fps."""
    head, motion = path.read_text().split("MOTION")
    names, par, off, chans, stack, cur = [], [], [], [], [], None
    for ln in head.splitlines():
        w = ln.split()
        if not w:
            continue
        if w[0] in ("ROOT", "JOINT", "End"):
            names.append(names[cur] + "_end" if w[0] == "End" else w[1])
            par.append(stack[-1] if stack else -1)
            off.append(None)
            chans.append([])
            cur = len(names) - 1
        elif w[0] == "{":
            stack.append(cur)
        elif w[0] == "}":
            stack.pop()
        elif w[0] == "OFFSET":
            off[cur] = np.array([float(x) for x in w[1:4]])
        elif w[0] == "CHANNELS":
            chans[cur] = w[2:]
    ft, rows = motion.split("Frame Time:")[1].split("\n", 1)
    data = np.array([[float(x) for x in r.split()] for r in rows.splitlines() if r.strip()])
    data = data[1::max(1, round(1 / FPS / float(ft)))]   # frame 0 is a T pose
    F, c = len(data), 0
    G, pos = [None] * len(names), np.zeros((len(data), len(names), 3))
    for j in range(len(names)):
        R, T = np.repeat(np.eye(3)[None], F, 0), np.repeat(off[j][None], F, 0)
        for ch in chans[j]:
            v, c, ax = data[:, c], c + 1, "XYZ".index(ch[0])
            if ch.endswith("position"):
                T[:, ax] = v
            else:
                R = R @ _rot(ax, v)
        if par[j] < 0:
            pos[:, j], G[j] = T, R
        else:
            pos[:, j] = pos[:, par[j]] + np.einsum("fij,fj->fi", G[par[j]], T)
            G[j] = G[par[j]] @ R
    return names, pos


def _rot(i, deg):
    a = np.radians(deg)
    c, s, R = np.cos(a), np.sin(a), np.zeros((len(a), 3, 3))
    j, k = (i + 1) % 3, (i + 2) % 3
    R[:, i, i], R[:, j, j], R[:, k, k], R[:, j, k], R[:, k, j] = 1, c, c, -s, s
    return R


def _smooth(z, w, sigma):
    """Gaussian smoothing of a direction (complex), weighted by how long the bone looks: pointing at us it says little."""
    r = int(3 * sigma) + 1
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    pad = lambda a: np.pad(a, r, mode="edge")
    return np.convolve(pad(z * w), k, "valid") / np.maximum(np.convolve(pad(w), k, "valid"), 1e-6)


def bake(m, src):
    names, pos = load(src / f"{m['clip']}.bvh")
    a, b = int(m["from"] * FPS), min(int(m["to"] * FPS) + 1, len(pos))
    ix = {n: i for i, n in enumerate(names)}
    flat = lambda n: pos[a:b, ix[n]][:, [0, 2]]
    # the way the body faces: square to the hips, on the side of the toes; a walk goes where it goes
    lr = flat("LeftUpLeg") - flat("RightUpLeg")
    fac = np.stack([-lr[:, 1], lr[:, 0]], 1).mean(0)
    toe = (flat("LeftToeBase") - flat("LeftFoot") + flat("RightToeBase") - flat("RightFoot")).mean(0)
    fac = fac * (1 if fac @ toe >= 0 else -1)
    if m.get("loop"):
        fac = flat("Hips")[-1] - flat("Hips")[0]
    d = fac / np.hypot(*fac) * (-1 if m.get("flip") else 1)
    cols = []
    for ch in CH:
        p, q = SEG[ch]
        v = pos[a:b, ix[q]] - pos[a:b, ix[p]]
        x, y = v[:, [0, 2]] @ d, v[:, 1]
        z = x + 1j * (y if ch in UP else -y)              # angle from straight up / straight down
        z = _smooth(z / np.maximum(np.abs(z), 1e-6), (np.abs(z) / np.linalg.norm(v, axis=1)) ** 2, 1.2)
        cols.append(np.degrees(np.unwrap(np.arctan2(z.real, z.imag))))
    A = np.stack(cols, 1)
    A -= np.round(A[0] / 360) * 360
    c = {n: i for i, n in enumerate(CH)}
    for s in "nf":                                         # knees and elbows only bend one way
        A[:, c[s + "sh"]] = np.minimum(A[:, c[s + "sh"]], A[:, c[s + "th"]] - 2)
        A[:, c[s + "fa"]] = np.maximum(A[:, c[s + "fa"]], A[:, c[s + "ua"]] + 4)
    if m.get("reverse"):
        A = A[::-1]
    if m.get("loop"):
        best = None
        for i in range(2, len(A) - 26):
            for n in range(24, min(60, len(A) - i - 6)):
                e = np.abs(A[i:i + 5] - A[i + n:i + n + 5]).mean()
                if best is None or e < best[0]:
                    best = (e, i, n)
        e, i, n = best
        L = A[i:i + n].copy()
        for k in range(8):                                # ease the end into the frames before the start
            w = (k + 1) / 9
            if i - 8 + k >= 0:
                L[n - 8 + k] = L[n - 8 + k] * (1 - w) + A[i - 8 + k] * w
        print(f"    loop {n / FPS:.2f}s, join error {e:.1f} deg")
        A = L
    return {"fps": FPS, "loop": bool(m.get("loop")), "events": m.get("events", {}), "frames": [[round(float(x), 1) for x in r] for r in A]}


def main():
    src = Path(sys.argv[1])
    out = {}
    for k, m in tomllib.loads(LIST.read_text(encoding="utf-8")).items():
        print(k, m["clip"])
        out[k] = bake(m, src)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"channels": CH, "motions": out}, separators=(",", ":")))
    print(OUT, OUT.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
