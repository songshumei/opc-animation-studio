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


def bake(m, src, clip=None, line=None):
    """line = the way from this person to the other one (two people recorded together)."""
    names, pos = load(src / f"{clip or m['clip']}.bvh")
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
    turned = line is not None and fac @ line < 0           # stands with the back to the other
    if line is not None:
        fac = line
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
    for s in "" if turned else "nf":                       # knees and elbows only bend one way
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
        A, i0 = L, i
    # how high the hips are (1 = standing), so that a crouch or a kneel gets all the way down
    H = pos[:, names.index("Hips"), 1] - np.minimum(pos[:, names.index("LeftToeBase"), 1], pos[:, names.index("RightToeBase"), 1]).min()
    leg = sum(np.linalg.norm(pos[0, ix[p]] - pos[0, ix[q]]) for p, q in (("LeftUpLeg", "LeftLeg"), ("LeftLeg", "LeftFoot")))
    hips = (H[a:b] / leg)[::-1 if m.get("reverse") else 1]
    if m.get("loop"):
        hips = hips[i0:i0 + len(A)]
    return {"at": [i0, len(A)] if m.get("loop") else None, "hips": [round(float(h), 2) for h in hips], "fps": FPS, "loop": bool(m.get("loop")), "events": m.get("events", {}), "frames": [[round(float(x), 1) for x in r] for r in A]}


def bake_pair(m, src):
    """Both people square to the line between them. gap = how far apart the hips are at the start and the end, in leg lengths."""
    P = []
    for c in m["pair"]:
        names, pos = load(src / f"{c}.bvh")
        a, b = int(m["from"] * FPS), int(m["to"] * FPS) + 1
        P.append(pos[a:b, names.index("Hips")][:, [0, 2]])
        leg = sum(np.linalg.norm(pos[0, names.index(p)] - pos[0, names.index(q)]) for p, q in (("LeftUpLeg", "LeftLeg"), ("LeftLeg", "LeftFoot")))
    n = min(map(len, P))
    v = P[1][:n] - P[0][:n]
    line = v.mean(0)
    gap = v @ line / np.hypot(*line) / leg * m.get("reach", 1)
    A, B = bake(m, src, m["pair"][0], line), bake(m, src, m["pair"][1], -line)
    for x in (A, B):
        x["gap"] = [round(float(gap[0]), 2), round(float(gap[-1]), 2)]
        x["gaps"] = [round(float(g), 2) for g in gap]
    return A, B


# the 3D army plays these: whole joint positions, the body facing +z, hips over the origin, in leg lengths
ARMY = ["stand", "march", "run", "guard", "lunge", "block", "kneel", "bow", "laugh", "cheer", "jump", "chicken", "squat-dance", "slip",
        "walk-sad", "cry", "collapse", "rise", "fall"]
JOINTS = ["Hips", "Spine1", "Neck1", "Head_end", "RightArm", "RightForeArm", "RightHand", "LeftArm", "LeftForeArm", "LeftHand",
          "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase", "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase"]
OUT3 = STUDIO / "render" / "src" / "three" / "army-motions.json"


def bake3(m, src, n_loop):
    """stride = how far one cycle of a loop carries the body (leg lengths)."""
    names, pos = load(src / f"{m['clip']}.bvh")
    a, b = int(m["from"] * FPS), min(int(m["to"] * FPS) + 1, len(pos))
    ix = [names.index(j) for j in JOINTS]
    leg = sum(np.linalg.norm(pos[0, names.index(p)] - pos[0, names.index(q)]) for p, q in (("LeftUpLeg", "LeftLeg"), ("LeftLeg", "LeftFoot")))
    floor = np.minimum(pos[:, names.index("LeftToeBase"), 1], pos[:, names.index("RightToeBase"), 1]).min()
    if n_loop:
        a, b = a + n_loop[0], a + n_loop[0] + n_loop[1]
    P = pos[a:b][:, ix] / leg
    P[:, :, 1] -= floor / leg
    lr = P[:, JOINTS.index("LeftUpLeg")] - P[:, JOINTS.index("RightUpLeg")]
    d = np.array([-lr[:, 2].mean(), lr[:, 0].mean()])
    toe = (P[:, 13] - P[:, 12] + P[:, 17] - P[:, 16]).mean(0)[[0, 2]]
    d *= 1 if d @ toe >= 0 else -1
    stride = 0.0
    if n_loop:
        go = (P[-1, 0] - P[0, 0])[[0, 2]] * len(P) / (len(P) - 1)
        stride, d = float(np.hypot(*go)), go
        P[:, :, [0, 2]] -= (np.arange(len(P)) / len(P))[:, None, None] * go
    d /= np.hypot(*d)
    c = P[0, 0, [0, 2]] if not n_loop else P[:, 0, [0, 2]].mean(0)
    x, z = P[:, :, 0] - c[0], P[:, :, 2] - c[1]
    Q = np.stack([x * d[1] - z * d[0], P[:, :, 1], x * d[0] + z * d[1]], 2)
    if m.get("reverse"):
        Q = Q[::-1]
    if n_loop:                                             # ease the end into the start
        for k in range(5):
            w = (k + 1) / 6
            Q[len(Q) - 5 + k] = Q[len(Q) - 5 + k] * (1 - w) + Q[0] * w
    if m.get("join"):                                      # it repeats: the last third of a second leads back to the start
        for k in range(10):
            w = (k + 1) / 11
            w = w * w * (3 - 2 * w)
            Q[len(Q) - 10 + k] = Q[len(Q) - 10 + k] * (1 - w) + Q[0] * w
    return {"loop": bool(n_loop), "stride": round(stride, 3), "frames": [[round(float(v), 2) for v in f.reshape(-1)] for f in Q]}


def main():
    src = Path(sys.argv[1])
    out = {}
    for k, m in tomllib.loads(LIST.read_text(encoding="utf-8")).items():
        print(k, m.get("clip") or m["pair"])
        if m.get("dim") == "3d":
            continue
        if "pair" in m:
            out[k + ".a"], out[k + ".b"] = bake_pair(m, src)
            print("    gap", out[k + ".a"]["gap"])
        else:
            out[k] = bake(m, src)
    defs = tomllib.loads(LIST.read_text(encoding="utf-8"))
    army = {k: bake3(defs[k], src, out.get(k, {}).get("at")) for k in ARMY}
    for v in out.values():
        v.pop("at", None)
    OUT3.write_text(json.dumps({"joints": JOINTS, "motions": army}, separators=(",", ":")))
    print(OUT3.name, OUT3.stat().st_size // 1024, "KB", {k: v["stride"] for k, v in army.items() if v["loop"]})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"channels": CH, "motions": out}, separators=(",", ":")))
    print(OUT, OUT.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
