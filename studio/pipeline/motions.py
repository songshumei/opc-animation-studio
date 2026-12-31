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

import choreo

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


def load(path, look=False):
    """BVH -> (joint names, positions [frame, joint, xyz]) at 30 fps. look: one more joint, Look, a hand in front of the face."""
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
    if look:
        h = names.index("Head")
        names, pos = names + ["Look"], np.concatenate([pos, (pos[:, h] + G[h][:, :, 2] * 3)[:, None]], 1)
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
    c = P[-1 if m.get("reverse") else 0, 0, [0, 2]] if not n_loop else P[:, 0, [0, 2]].mean(0)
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
    return {"loop": bool(n_loop), "stride": round(stride, 3), "frames": Q}



# ---- since 2026-12-30: free motions. One more joint (Look: which way the face points), the body may turn, lie down or stand on its head ----
RSH, REL, RHA, LSH, LEL, LHA, RHP, RKN, RAN, RTO, LHP, LKN, LAN, LTO, LOOK = range(4, 19)


def legs_of(names, pos):
    return sum(np.linalg.norm(pos[0, names.index(p)] - pos[0, names.index(q)]) for p, q in (("LeftUpLeg", "LeftLeg"), ("LeftLeg", "LeftFoot")))


def facing(P, n=8):
    """The way the hips look (x, z), over the first frames."""
    lr = (P[:n, LHP] - P[:n, RHP]).mean(0)
    d = np.array([-lr[2], lr[0]])
    toe = (P[:n, RTO] - P[:n, RAN] + P[:n, LTO] - P[:n, LAN]).mean(0)[[0, 2]]
    d = d * (1 if d @ toe >= 0 else -1)
    return d / np.hypot(*d)


def take(src, clip, a, b, leg=None):
    names, pos = load(src / f"{clip}.bvh", True)
    leg = leg or legs_of(names, pos)
    ix = [names.index(j) for j in JOINTS + ["Look"]]
    a, b = int(round(a * FPS)), min(int(round(b * FPS)) + 1, len(pos))
    P = pos[a:b][:, ix] / leg
    P[:, :, 1] -= np.minimum(pos[a:b, names.index("LeftToeBase"), 1], pos[a:b, names.index("RightToeBase"), 1]).min() / leg
    return P


def put(P, c, d):
    """c (x, z) to the origin, the way d to +z."""
    x, z = P[:, :, 0] - c[0], P[:, :, 2] - c[1]
    return np.stack([x * d[1] - z * d[0], P[:, :, 1], x * d[0] + z * d[1]], 2)


def ease(w):
    w = np.clip(w, 0, 1)
    return w * w * (3 - 2 * w)


def join(Q, n=10):
    Q = Q.copy()
    for k in range(n):
        w = ease((k + 1) / (n + 1))
        Q[len(Q) - n + k] = Q[len(Q) - n + k] * (1 - w) + Q[0] * w
    return Q


def reach(a, c, l1, l2, pole):
    """Where the elbow (knee) is, when the hand (foot) is at c: (elbow, hand)."""
    v = c - a
    d = np.linalg.norm(v)
    if d > (l1 + l2) * 0.995:
        c = a + v / d * (l1 + l2) * 0.995
        v, d = c - a, (l1 + l2) * 0.995
    u = v / d
    k = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    p = pole - u * (pole @ u)
    return a + u * k + p / np.linalg.norm(p) * np.sqrt(max(0, l1 * l1 - k * k)), c


def clasp(f, w, out=0.5, lift=0.0):
    """Both hands before the chest, one in the other."""
    up = f[2] - f[1]
    up /= np.linalg.norm(up)
    side = f[LSH] - f[RSH]
    side /= np.linalg.norm(side)
    fw = np.cross(side, up)
    t = f[2] - up * (0.16 - lift) + fw * out
    for sh, el, ha, k in ((RSH, REL, RHA, -1), (LSH, LEL, LHA, 1)):
        e, h = reach(f[sh], t + side * k * 0.035, np.linalg.norm(f[el] - f[sh]), np.linalg.norm(f[ha] - f[el]), -up * 0.8 + side * k)
        f[el], f[ha] = f[el] * (1 - w) + e * w, f[ha] * (1 - w) + h * w


def salute(m, src):
    """拱手: the bow of the capture, half as deep, the hands clasped."""
    P = take(src, m["clip"], m["from"], m["to"])
    Q = put(P, P[0, 0, [0, 2]], facing(P))
    Q = Q[0] + (Q - Q[0]) * m.get("size", 0.6)
    for i, f in enumerate(Q):
        u = i / len(Q)
        clasp(f, ease(i / 12) * (1 - ease((i - len(Q) + 14) / 12)), 0.42 + 0.2 * ease((u - 0.12) / 0.2) * (1 - ease((u - 0.72) / 0.15)), 0.2 * ease(u / 0.2) * (1 - ease((u - 0.72) / 0.15)))
    return held(join(Q), [[1.35, 0.5]])


def kowtow(m, src):
    """磕头: nobody was recorded doing it. Built from key poses on the body of the standing man: down on both knees, twice the forehead to the ground."""
    S = take(src, m["clip"], m["from"], m["from"] + 0.2)
    S = put(S, S[0, 0, [0, 2]], facing(S))[0]
    ln = lambda a, b: np.linalg.norm(S[a] - S[b])
    th, sh, tor = ln(RHP, RKN), ln(RKN, RAN), ln(1, 2) + ln(0, 1)
    out, T = [], [0, 1.25, 1.7, 2.5, 3.0, 3.8, 4.1, 4.9, 5.4, 6.3]
    bow = [0, 0, 0, 1, 1, 0, 0, 1, 1, 0]
    for i in range(int(T[-1] * FPS) + 1):
        t = i / FPS
        k = max(j for j in range(len(T)) if t >= T[j])
        b = bow[k] if k == len(T) - 1 else bow[k] + (bow[k + 1] - bow[k]) * ease((t - T[k]) / (T[k + 1] - T[k]))
        kn, f = ease(t / 1.15), S.copy()
        ph, th0 = np.radians(8 + 62 * b), np.radians(4 + 100 * b)           # thighs back over the heels, the back down
        hip = np.array([0, 0.07 + th * np.cos(ph), 0.12 - th * np.sin(ph)])
        lift = S[0] * (1 - kn) + hip * kn
        f[0] = lift
        for hp, k_, an, to, first in ((RHP, RKN, RAN, RTO, 0.0), (LHP, LKN, LAN, LTO, 0.25)):
            x = S[hp][0]
            f[hp] = lift + (S[hp] - S[0])
            q = ease((t - first) / 0.9)
            foot = S[an] * (1 - q) + np.array([x, 0.08, 0.12 - sh]) * q + np.array([0, 0.10 * np.sin(np.pi * q), 0])
            f[k_], f[an] = reach(f[hp], foot, th, sh, np.array([0, 0.15, 1.0]))
            g = ease((t - first - 0.75) / 0.25)                             # the knee is on the ground: it stays there
            f[k_] = f[k_] * (1 - g) + np.array([x, 0.07, 0.12]) * g
            f[to] = f[an] + (S[to] - S[an]) * (1 - q) + np.array([0, -0.05, -np.linalg.norm(S[to] - S[an])]) * q
        ax = lambda a: np.array([0, np.cos(a), np.sin(a)])
        lean = th0 * kn
        f[1] = f[0] + ax(lean * 0.9) * ln(0, 1)
        f[2] = f[1] + ax(lean) * ln(1, 2)
        f[3] = f[2] + ax(lean + 0.25 * b) * ln(2, 3)
        f[LOOK] = f[2] + ax(lean + 0.25 * b) * 0.12 + ax(lean + 0.25 * b + np.pi / 2) * 0.22
        for s0, e0, h0, d in ((RSH, REL, RHA, -1), (LSH, LEL, LHA, 1)):
            sd = np.sign(S[s0][0]) or d
            f[s0] = f[2] + np.array([S[s0][0], 0, 0]) + ax(lean) * (S[s0][1] - S[2][1])
            l1, l2 = ln(s0, e0), ln(e0, h0)
            rest = f[s0] + (S[h0] - S[s0])
            chest = f[2] - ax(lean) * 0.16 + ax(lean + np.pi / 2) * 0.46 + np.array([sd * 0.035, 0, 0])
            floor = np.array([sd * 0.3, 0.05, f[2][2] + 0.2])
            c = ease((t - 0.3) / 0.8)
            hand = (rest * (1 - c) + chest * c) * (1 - b) + floor * b
            f[e0], f[h0] = reach(f[s0], hand, l1, l2, np.array([sd * 1.0, -0.35, -0.2]))
        out.append(f)
    return np.array(out)


def sword(m, src):
    return choreo.perform(choreo.SWORD, _stander(src), reach)


def dist(S, a, b):
    return float(np.linalg.norm(S[a] - S[b]))


def _stander(src):
    S = take(src, "111_08", 11.5, 11.7)
    return put(S, S[0, 0, [0, 2]], facing(S))[0]


def held(Q, at):
    """A strike is seen when it stops: at = [[seconds, how long]]."""
    t, src = [], np.arange(len(Q), dtype=float)
    for i in range(len(Q)):
        t.append(i)
        for a, d in at:
            if i == int(a * FPS):
                t += [i + 0.6 * (k + 1) / int(d * FPS) for k in range(int(d * FPS))]
    i = np.clip(np.array(t), 0, len(Q) - 1.001)
    k = i.astype(int)
    return Q[k] + (Q[k + 1] - Q[k]) * (i - k)[:, None, None]


def poses(name, src):
    """Key poses of library/motions/poses.toml -> one person's frames, or two people's."""
    d = tomllib.loads(LIST.with_name("poses.toml").read_text(encoding="utf-8"))[name]
    S = _stander(src)
    out = [choreo.perform([{"yaw": 0, **k} if n == 0 else k for n, k in enumerate(d[p])], S, reach)[:, :20 if any("bl" in k for k in d[p]) else 19] for p in (("a", "b") if "a" in d else ("keys",))]
    return out if len(out) == 2 else out[0]


def support(m, src, wide=0.8):
    """搀着走: two people who were recorded walking arm in arm (their steps fall together); the first one is hurt: bent, the head down, an arm round the
    other's neck, who holds them round the back. Each frame has the middle of the two at the origin and both walking towards +z."""
    L = [legs_of(*load(src / f"{c}.bvh")) for c in m["pair"]]
    P = [take(src, c, m["from"], m["to"], sum(L) / 2) for c in m["pair"]]
    err, i, n = cycle(P[0], 26, 45)
    print(f"    {m['pair']} cycle {n / FPS:.2f}s, join error {err:.3f}")
    P = [p[i:i + n].copy() for p in P]
    go = (P[0][-1, 0] - P[0][0, 0])[[0, 2]] * n / (n - 1)
    d = go / np.hypot(*go)
    for p in P:
        p[:, :, [0, 2]] -= (np.arange(n) / n)[:, None, None] * go
    Q = [put(p, (P[0][:, 0] + P[1][:, 0]).mean(0)[[0, 2]] / 2, d) for p in P]
    side = np.sign(Q[0][:, 0, 0].mean() - Q[1][:, 0, 0].mean())   # the hurt one walks on this side (+x = their left)
    for q, s in zip(Q, (side, -side)):
        q[:, :, 0] += s * wide / 2 - q[:, 0, 0].mean()
        q[:, :, 2] -= q[:, 0, 2].mean()
    A, B = (join(q, 5) for q in Q)
    ln = lambda f, a, b: np.linalg.norm(f[a] - f[b])
    near = lambda s: (RSH, REL, RHA) if s > 0 else (LSH, LEL, LHA)   # (the right arm is at -x: the inner one of whoever walks on the left)
    up, low = [1, 2, 3, LOOK, RSH, REL, RHA, LSH, LEL, LHA], 0.07
    for f, g in zip(A, B):
        hurt = f.copy()
        f[:10] -= [0, low, 0]
        f[LOOK] -= [0, low, 0]
        for hp, kn, an in ((RHP, RKN, RAN), (LHP, LKN, LAN)):          # knees bent
            l1, l2 = ln(hurt, hp, kn), ln(hurt, kn, an)
            f[hp] = hurt[hp] - [0, low, 0]
            f[kn], f[an] = reach(f[hp], hurt[an], l1, l2, np.array([0, 0.1, 1.0]))
        for deg, js, o, ax in ((17, up, 0, "x"), (6 * side, up, 0, "z"), (24, [3, LOOK], 2, "x")):   # bent forward, towards the helper, the head hangs
            a = np.radians(deg)
            for j in js:
                v = f[j] - f[o]
                f[j] = f[o] + ([v[0], v[1] * np.cos(a) - v[2] * np.sin(a), v[1] * np.sin(a) + v[2] * np.cos(a)] if ax == "x" else [v[0] * np.cos(a) - v[1] * np.sin(a), v[0] * np.sin(a) + v[1] * np.cos(a), v[2]])
        s0, e0, h0 = near(side)
        l1, l2 = ln(hurt, s0, e0), ln(hurt, e0, h0)
        far = g[LSH if side < 0 else RSH]                               # the helper's outer shoulder
        neck = (g[2] + far) / 2
        f[e0], f[h0] = reach(f[s0], neck + [0, 0.06, 0.16], l1, l2, np.array([0, 0.5, -1.0]))
        s1, e1, h1 = near(-side)
        l1, l2 = ln(g, s1, e1), ln(g, e1, h1)
        g[e1], g[h1] = reach(g[s1], f[1] + [side * 0.1, -0.12, -0.24], l1, l2, np.array([0, -0.4, -1.0]))
    return [{"loop": True, "stride": round(float(np.hypot(*go)), 3), "frames": x} for x in (A, B)]


MADE = {"salute": salute, "kowtow": kowtow, "sword": sword}


def cycle(P, lo=20, hi=62):
    """The stretch of a walk that joins best with itself (start, length): the same pose again, facing the same way, some way on."""
    Q, best = P.copy(), None
    Q[:, :, [0, 2]] -= P[:, :1, [0, 2]]
    for n in range(lo, min(hi, len(P) - 6)):
        e = np.abs(Q[:-n] - Q[n:]).mean((1, 2))
        e = np.convolve(e, np.ones(5) / 5, "valid")
        far = np.linalg.norm((P[n:, 0] - P[:-n, 0])[:, [0, 2]], axis=1)[:len(e)]
        e = np.where(far > 0.25, e, 9)
        i = int(e.argmin())
        if best is None or e[i] < best[0]:
            best = (float(e[i]), i, n)
    return best


def free(m, src, at=None):
    """One person."""
    if m.get("made"):
        return {"frames": MADE[m["made"]](m, src)}
    a, b = m["from"], m["to"]
    if at:
        a, b = a + at[0] / FPS, a + (at[0] + at[1] - 1) / FPS
    P = take(src, m["clip"], a, b)
    if m.get("loop") and not at:
        err, i, n = cycle(P, *m.get("cycle", (20, 62)))
        print(f"    {m['clip']} cycle {n / FPS:.2f}s from {a + i / FPS:.1f}, join error {err:.3f}")
        P, at = P[i:i + n], (i, n)
    if not at:
        if m.get("rate"):
            i = np.arange(0, len(P) - 1, m["rate"])
            k = i.astype(int)
            P = P[k] + (P[k + 1] - P[k]) * (i - k)[:, None, None]
        d = (P[-1, 0] - P[0, 0])[[0, 2]] if m.get("way") == "go" else facing(P, m.get("face_frames", 8))
        Q = put(P, P[0, 0, [0, 2]], d / np.hypot(*d))
        Q = held(Q, m["hold"]) if m.get("hold") else Q
        return {"frames": Q if m.get("once") else join(Q)}
    go = (P[-1, 0] - P[0, 0])[[0, 2]] * len(P) / (len(P) - 1)
    P[:, :, [0, 2]] -= (np.arange(len(P)) / len(P))[:, None, None] * go
    return {"loop": True, "stride": round(float(np.hypot(*go)), 3), "frames": join(put(P, P[:, 0, [0, 2]].mean(0), go / np.hypot(*go) * (-1 if m.get("back") else 1)), 5)}


def two(m, src):
    """Two people in one space: the middle between them is the origin; each in their own view, the other one towards +z.
    pair = recorded together;  cast = two solo clips put opposite each other, `gap` leg lengths apart, their moments (hits) set to fall together."""
    if m.get("made") == "duel":
        S = _stander(src)
        return [choreo.perform(k, S, reach) for k in (choreo.A, choreo.B)]
    if "cast" in m:
        P = [take(src, c["clip"], c["from"], c["from"] + m["secs"]) for c in m["cast"]]
        Q = []
        for p in P:
            q = put(p, p[0, 0, [0, 2]], facing(p))
            q[:, :, 2] -= m["gap"] / 2
            Q.append(q)
    else:
        L = [legs_of(*load(src / f"{c}.bvh")) for c in m["pair"]]
        P = [take(src, c, m["from"], m.get("to3", m["to"]), sum(L) / 2) for c in m["pair"]]
        n = min(map(len, P))
        P = [p[:n] for p in P]
        line = (P[1][:, 0] - P[0][:, 0])[:5 if m.get("line") == "start" else None].mean(0)[[0, 2]]
        line /= np.hypot(*line)
        mid = (P[0][:, 0] + P[1][:, 0]).mean(0)[[0, 2]] / 2
        Q = [put(P[0], mid, line), put(P[1], mid, -line)]
    if m.get("line") == "start":                           # they circle: apart along the line between them at every moment
        v = Q[1][:, 0, [0, 2]] * -1 - Q[0][:, 0, [0, 2]]
        far = np.linalg.norm(v, axis=1, keepdims=True)
        more = v / np.maximum(far, 0.3) * np.clip(m.get("room", 1.0) - far, 0, 1) / 2
        k = np.ones(9) / 9
        more = np.stack([np.convolve(np.pad(more[:, c], 4, mode="edge"), k, "valid") for c in (0, 1)], 1)
        for q in Q:                                         # (each in their own view: the same shift reads the same way in both)
            q[:, :, [0, 2]] -= more[:, None]
    elif m.get("apart"):                                   # big heads need more room than the two had
        for q in Q:
            q[:, :, 2] -= m["apart"] / 2
    if m.get("touch"):                                     # the wrists were recorded, the hands meet between them
        turn = np.array([-1, 1, -1])
        for f, g in zip(*Q):
            a, b = f[RHA].copy(), g[RHA] * turn
            d = np.linalg.norm(b - a)
            w = ease((0.8 + m.get("apart", 0) - d) / 0.3)
            for q, c in ((f, (a + b) / 2 - (b - a) / d * 0.06), (g, ((a + b) / 2 + (b - a) / d * 0.06) * turn)):
                l1, l2 = np.linalg.norm(q[REL] - q[RSH]), np.linalg.norm(q[RHA] - q[REL])
                e, h = reach(q[RSH].copy(), c, l1, l2, q[REL] - q[RSH])
                q[REL], q[RHA] = q[REL] * (1 - w) + e * w, q[RHA] * (1 - w) + h * w
        n = int(1.3 * FPS)                                  # and shake: three times, less and less
        for i, q in enumerate(Q):
            more = np.repeat(q[-1:], n, 0)
            for j in range(n):
                y = 0.09 * np.sin(j / FPS * 2 * np.pi * 2.4) * (1 - j / n)
                more[j, RHA, 1] += y
                more[j, REL, 1] += y * 0.45
            Q[i] = np.concatenate([q, more])
    return [held(q, m["hold"]) for q in Q] if m.get("hold") else Q


UNIT = 1000                                                # positions are written as whole thousandths of a leg: with two decimals the face shook by 2-3 degrees


def calm(Q, loop=False, quick=3, slow=7):
    """Without the tremble of the capture: each frame from a cubic through its neighbours (that many on
    either side): it keeps the strokes of a saw, about 3 a second, which an average would flatten. Tremble shows when a part hardly moves: there much of it,
    in a blow or a leap little, so they stay sharp."""
    def soft(X, r):
        u = np.arange(-r, r + 1) / (r + 1)
        w = (1 - np.abs(u) ** 3) ** 3                       # the near ones count more
        V = np.vander(u, 4, increasing=True)
        k = np.linalg.solve(V.T @ (V * w[:, None]), V.T * w)[0]
        i = np.arange(len(X))[:, None] + np.arange(-r, r + 1)
        if loop:
            Y = X[i % len(X)]
        else:                                               # beyond the ends it goes on as it was going: first and last pose stay
            n = len(X) - 1
            Y = X[np.clip(np.where(i < 0, -i, np.where(i > n, 2 * n - i, i)), 0, n)]
            lo, hi = (i < 0)[(...,) + (None,) * (X.ndim - 1)], (i > n)[(...,) + (None,) * (X.ndim - 1)]
            Y = np.where(lo, 2 * X[0] - Y, np.where(hi, 2 * X[-1] - Y, Y))
        return np.einsum("k,fk...->f...", k, Y)
    i = np.arange(len(Q))[:, None] + np.arange(-3, 4)      # a joint the capture lost for a frame or three: from its neighbours in time
    mid = np.median(Q[i % len(Q) if loop else np.clip(i, 0, len(Q) - 1)], 1)
    off = np.linalg.norm(Q - mid, axis=-1, keepdims=True)
    n = np.arange(len(Q))
    still = np.linalg.norm(mid[np.minimum(n + 3, len(Q) - 1)] - mid[np.maximum(n - 3, 0)], axis=-1, keepdims=True) < 0.25   # (a leap moves on: that is no slip)
    Q = np.where((off > 0.3) & still & (np.abs(np.arange(len(Q)) - (len(Q) - 1) / 2) < len(Q) / 2 - 3)[:, None, None], mid, Q)

    def by_speed(X, lo, hi):                               # lo, hi: leg lengths a frame
        A, B = soft(X, quick), soft(X, slow)
        v = np.linalg.norm(np.roll(B, -1, 0) - np.roll(B, 1, 0), axis=-1, keepdims=True) / 2 if loop else np.linalg.norm(np.gradient(B, axis=0), axis=-1, keepdims=True)
        w = soft(ease((v - lo) / (hi - lo)), 5)
        return B + (A - B) * np.clip(w, 0, 1)
    P = by_speed(Q, 0.008, 0.035)
    for a, b in ((1, 2), (2, 3)) + (((2, LOOK),) if Q.shape[1] > LOOK else ()):   # neck, head and face: short bones, a big head at the end of them
        P[:, b] = P[:, a] + by_speed(Q[:, b] - Q[:, a], 0.004, 0.02)
    return P


def tremble(F):
    """How much the head shakes, from the numbers as they are written: degrees off the curve through the two frames before and the two after (turning is no shaking)."""
    A = np.array(F, float).reshape(len(F), -1, 3)
    v = A[:, 3] - A[:, 2]
    v /= np.linalg.norm(v, axis=1, keepdims=True)
    off = np.degrees(np.linalg.norm(v[2:-2] - (4 * (v[1:-3] + v[3:-1]) - v[:-4] - v[4:]) / 6, axis=1))
    return float(np.median(off))


def fidget(F, fps=FPS):
    """A hand that works in tiny quick strokes looks like a cramp, however real the recording: how many a second, if they are shorter than 12 cm (else 0)."""
    A, top = np.array(F, float).reshape(len(F), -1, 3), 0.0
    for h in (RHA, LHA):
        x = (A[:, h] - A[:, 0]) / UNIT * 0.86
        n = 9
        slow = np.stack([np.convolve(np.pad(x[:, c], n, mode="edge"), np.ones(2 * n + 1) / (2 * n + 1), "valid") for c in range(3)], 1)
        s = (x - slow) @ np.linalg.svd(x - slow, full_matrices=False)[2][0]
        at = [i for i in range(1, len(s) - 1) if (s[i] - s[i - 1]) * (s[i + 1] - s[i]) < 0]
        go = [g for a, b in zip(at, at[1:]) if (g := abs(s[b] - s[a])) > 0.01]
        if len(go) > 3 and np.median(go) < 0.12:
            top = max(top, len(go) / 2 / (len(A) / fps))
    return top


def pack(Q):
    return [[round(float(v) * UNIT) for v in f.reshape(-1)] for f in Q]


META = ("once", "arms", "legs", "hands", "blade", "hits", "sway", "exact", "back", "prop", "impact", "give", "drop", "tied", "tip", "release", "loft")
people = lambda m: ".a .b .c".split() if m.get("three") else [".a", ".b"] if both(m) else [""]   # noqa: E731
both = lambda m: "pair" in m or "cast" in m or m.get("made") == "duel" or m.get("two")   # noqa: E731  for two people


DOC = STUDIO.parent / "skills" / "animation-studio" / "references" / "zh-CN" / "acting.md"
PROP = {"axe": "斧", "hoe": "锄", "broom": "扫帚", "oar": "桨", "sapling": "树苗", "hammer": "锤", "saw": "锯", "brush": "毛笔", "rod": "鱼竿", "needle": "布", "cup": "杯",
        "bowl": "碗", "baby": "襁褓", "board": "砧板和桌", "dough": "面团和桌", "qin": "琴和桌", "drum": "鼓", "crate": "箱子", "bow": "弓箭", "paper": "纸笔和案", "desk": "桌子", "scroll": "竹简", "vase": "陶罐", "feast": "摆着碗碟的桌子", "stretcher": "担架"}


def catalogue(defs, army):
    """The table of motions in acting.md, written again from what there is."""
    order, rows = [], {}
    for k, m in defs.items():
        v = army.get(k) or army[k + ".a"]
        two_ = k not in army
        t = ["三人一组，写在 duos" if m.get("three") else "两人一组，写在 duos"] if two_ else []
        if v["loop"] and two_:
            t.append("一起走，要给 `go` 和 `move`；第一个是伤者")
        elif "rise" in v:
            t.append("写在 `gait`，给 `steps`（几级）；" + ("梯子" if "ladder" in v else "楼梯") + "自动搭好")
        elif v["loop"]:
            t.append("走法，写在 `gait`；能换上身" + ("；面朝前、往后退" if m.get("back") else ""))
        t += ["能配在别的下身上"] if m.get("arms") else []
        t += ["能换上身"] if m.get("legs") else []
        t += ["做完停在最后一个姿势"] if m.get("once") and not two_ else []
        t += ["自带" + PROP[m["prop"]]] if m.get("prop") else []
        t += ["配 `weapon = \"sword\"`"] if m.get("blade") else []
        t += ["会自动放凳子"] if m.get("seat") else []
        rows.setdefault(m["group"], []).append(f"`{k}` {m['zh']} | {len(v['frames']) / FPS:.1f} 秒；{'、'.join(t) or '全身一起做'} |")
    head = "| 类别 | 动作 | 说明 |\n|---|---|---|\n"
    s = DOC.read_text(encoding="utf-8")
    i = s.index(head) + len(head)
    j = s.index("\n\n", i)
    out = [f"| {g if n == 0 else ''} | {r}" for g, L in rows.items() for n, r in enumerate(L)]
    DOC.write_text(s[:i] + "\n".join(out) + s[j:], encoding="utf-8")
    print(DOC.name, len(defs), "motions")


def main():
    import loads   # (it needs the functions above)
    src = Path(sys.argv[1])
    out = {}
    defs = tomllib.loads(LIST.read_text(encoding="utf-8"))
    for k, m in defs.items():
        if m.get("dim") == "3d":
            continue
        print(k, m.get("clip") or m["pair"])
        if "pair" in m:
            out[k + ".a"], out[k + ".b"] = bake_pair(m, src)
            print("    gap", out[k + ".a"]["gap"])
        else:
            out[k] = bake(m, src)
    army = {k: bake3(defs[k], src, out.get(k, {}).get("at")) for k in ARMY}
    for k, m in defs.items():
        if k in army:
            continue
        if m.get("made") in ("support", "piggyback", "piggyback_up", "stretcher", "stairs", "ladder", "climb_over", "stretcher_up", "stretcher_load", "fall_off", "wall_fall"):
            r = support(m, src) if m["made"] == "support" else getattr(loads, m["made"])(m, src)
            for s, x in zip(people(m), r if isinstance(r, list) else [r]):
                army[k + s] = x
        elif m.get("made") == "poses" and not m.get("two"):
            army[k] = {"loop": False, "stride": 0.0, "frames": poses(k, src)}
        elif both(m):
            for s, Q in zip("ab", poses(k, src) if m.get("made") == "poses" else two(m, src)):
                army[f"{k}.{s}"] = {"loop": False, "stride": 0.0, "frames": Q}
        else:
            r = free(m, src, out.get(k, {}).get("at"))
            army[k] = {"loop": r.get("loop", False), "stride": r.get("stride", 0.0), "frames": r["frames"]}
    for k, m in defs.items():                              # (what is made here, not recorded, has no tremble, and its blows are meant to be sharp)
        for n in ([k + s for s in people(m)] if k not in army else [k]):
            army[n]["frames"] = np.array(army[n]["frames"], float).reshape(len(army[n]["frames"]), -1, 3)
            Q = army[n]["frames"]
            if not army[n]["loop"] and not m.get("once") and not m.get("sway") and k not in ("kneel", "stand", "guard") and np.linalg.norm(Q[0] - Q[-1], axis=1).max() > 0.1:
                army[n]["frames"] = join(Q)                 # a drill is done again and again: back to its start, not with a jump
            if not m.get("made"):
                army[n]["frames"] = calm(army[n]["frames"], army[n]["loop"], slow=m.get("calm", 7))
    for k, m in defs.items():
        for n in [k + s for s in people(m)]:
            v = army[n]
            v.update({x: m[x] for x in META if x in m})
            if m.get("made") == "duel":
                v["hits"] = choreo.HITS
            if m.get("prop"):                            # where the hands work: how high, how far in front
                H = v["frames"].reshape(len(v["frames"]), -1)
                v["work"] = [round(float(np.percentile(np.minimum(H[:, RHA * 3 + 1], H[:, LHA * 3 + 1]), 15)), 2), round(float(np.median(H[:, RHA * 3 + 2] + H[:, LHA * 3 + 2]) / 2), 2)]
                v["work"] = m.get("work", v["work"])
            if m.get("seat") in (True, n[-1:]):          # where the stool stands: under the hips when they are lowest
                H = v["frames"][:, 0]
                low = H[H[:, 1] < H[:, 1].min() + 0.06].mean(0)
                v["seat"] = [round(float(x), 2) for x in low]
    for v in out.values():
        v.pop("at", None)
    for v in army.values():
        v["frames"] = pack(v["frames"])
    bad = {k: round(t, 2) for k, v in army.items() if (t := tremble(v["frames"])) > 0.6}
    if bad:
        raise SystemExit(f"these shake (degrees a frame): {bad}")
    cramp = {k: round(f, 1) for k, v in army.items() if not v["loop"] and (f := fidget(v["frames"])) > 3}
    if cramp:
        raise SystemExit(f"tiny quick strokes, it will look like a cramp (a second): {cramp}: write them as key poses (poses.toml)")
    OUT3.write_text(json.dumps({"unit": UNIT, "joints": JOINTS, "motions": army}, separators=(",", ":")))
    print(OUT3.name, OUT3.stat().st_size // 1024, "KB", len(army), {k: v["stride"] for k, v in army.items() if v["loop"]})
    catalogue(defs, army)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"channels": CH, "motions": out}, separators=(",", ":")))
    print(OUT, OUT.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
