"""Motions with something under the feet or on the back: stairs, a ladder, a man on another one's back, a stretcher. The body comes from a recorded
walk; where the feet and hands go is worked out here, so that they stand on the step, hold the rung, hold the poles. motions.py bakes them.

Frames are in leg lengths, +z ahead. On stairs and ladders the climb itself is taken out (rise = how far up one cycle goes, stride = how far ahead); the
renderer puts it back and draws steps and rungs from the same numbers (Army.tsx)."""
import numpy as np

import motions as M
from motions import LAN, LEL, LHA, LHP, LKN, LOOK, LSH, LTO, RAN, REL, RHA, RHP, RKN, RSH, RTO, ease, reach

UP = [1, 2, 3, LOOK, RSH, REL, RHA, LSH, LEL, LHA]
ARMS = ((RSH, REL, RHA, -1), (LSH, LEL, LHA, 1))
LEGS = ((RHP, RKN, RAN, RTO, -1), (LHP, LKN, LAN, LTO, 1))
Y, Z = np.array([0, 1.0, 0]), np.array([0, 0, 1.0])
v3 = lambda *a: np.array(a, float)   # noqa: E731
unit = lambda v: v / np.linalg.norm(v)   # noqa: E731
STEP = (0.2, 0.34)                   # one step of the stairs: how high, how deep
RUNG, SLOPE, AWAY, HIGH = 0.36, 0.18, 0.36, 4   # ladder: between two rungs; how it leans; how far before the hips; the hands so many rungs above the feet


def walk(src, clip="91_14", a=3.4, b=9.0):
    return M.free({"clip": clip, "from": a, "to": b, "loop": True}, src)


def lean(f, js, o, deg):
    a = np.radians(deg)
    for j in js:
        v = f[j] - f[o]
        f[j] = f[o] + [v[0], v[1] * np.cos(a) - v[2] * np.sin(a), v[1] * np.sin(a) + v[2] * np.cos(a)]


def lower(f, by, S):
    """The hips down, the feet where they are."""
    f[[0, RHP, LHP, *UP]] -= [0, by, 0]
    for hp, kn, an, _, _ in LEGS:
        f[kn], f[an] = reach(f[hp], f[an].copy(), M.dist(S, hp, kn), M.dist(S, kn, an), v3(0, .1, 1))


def hand(f, S, right, at, pole):
    s, e, h, d = ARMS[0 if right else 1]
    f[e], f[h] = reach(f[s], at, M.dist(S, s, e), M.dist(S, e, h), pole)


def piggyback(m, src):
    """背人: [the one who is carried, the one who carries], both from the same point."""
    S, r = M._stander(src), walk(src)
    A, B = [], []
    for g in r["frames"]:
        g = g.copy()
        lower(g, .08, S)
        lean(g, UP, 0, 24)
        lean(g, [3, LOOK], 2, -44)                           # looks where he goes
        side, up = v3(1, 0, 0), unit(g[2] - g[0])
        fw = unit(np.cross(side, up))
        f = S.copy()
        f[0] = g[0] + up * .2 - fw * .37 + Y * .06 - side * .05
        d = unit(up * .15 + Y - side * .34)                  # his head over the other's right shoulder
        f[1], f[2] = f[0] + d * M.dist(S, 0, 1), f[0] + d * (M.dist(S, 0, 1) + M.dist(S, 1, 2))
        hd = unit(Y + Z * .22 - side * .3)
        f[3], f[LOOK] = f[2] + hd * M.dist(S, 2, 3), f[2] + hd * .12 + unit(Z - Y * .22) * .22
        for s, e, h, k in ARMS:                              # round the neck of the other
            f[s] = f[2] + side * k * abs(S[s][0]) + d * (S[s][1] - S[2][1])
            f[e], f[h] = reach(f[s], g[2] + side * k * .07 - up * .2 + fw * .27, M.dist(S, s, e), M.dist(S, e, h), side * k - Y * .5)
            hand(g, S, k < 0, g[0] + side * k * .33 + up * .14 + fw * .02, side * k * .7 - fw)
        for hp, kn, an, to, k in LEGS:                       # round his waist
            f[hp] = f[0] + side * k * abs(S[hp][0]) + d * (S[hp][1] - S[0][1])
            f[kn], f[an] = reach(f[hp], g[0] + side * k * .36 - Y * .24 + Z * .2, M.dist(S, hp, kn), M.dist(S, kn, an), Z + side * k * .5 + Y * .4)
            f[to] = f[an] + unit(v3(0, -.6, .8)) * M.dist(S, an, to)
        for j in (3, LOOK):                                  # who makes room for it
            g[j] += side * .07
        A.append(f)
        B.append(g)
    return [{"loop": True, "stride": r["stride"], "frames": np.array(x), "aboard": x is A} for x in (A, B)]


def stretcher(m, src, far=1.72):
    """抬担架: [who lies on it, the bearer in front, the bearer behind], from the middle of the stretcher."""
    S, r = M._stander(src), walk(src)
    Q = r["frames"]
    n = len(Q)
    front, back = Q.copy() + [0, 0, far], np.roll(Q, int(n * .4), 0) - [0, 0, far]
    A = []
    for g, h in zip(front, back):
        for x in (g, h):
            for right, k in ((True, -1), (False, 1)):
                hand(x, S, right, v3(k * .3, .93, x[0][2] + .03), v3(k * .5, 0, -1))
        bob = ((g[0] + h[0]) / 2 - S[0])[1] * .6
        f = S.copy()
        f[0] = v3(0, 1.1 + bob, .12)
        d, hd = unit(v3(0, .2, -1)), unit(v3(0, .5, -1))
        f[1], f[2] = f[0] + d * M.dist(S, 0, 1), f[0] + d * (M.dist(S, 0, 1) + M.dist(S, 1, 2))
        f[3], f[LOOK] = f[2] + hd * M.dist(S, 2, 3), f[2] + hd * .12 + unit(v3(0, 1, .5)) * .22
        for s, e, h_, k in ARMS:                             # one hand on the belly, the other one hangs down
            f[s] = f[2] + v3(k * abs(S[s][0]), 0, 0) + d * (S[s][1] - S[2][1])
            f[e], f[h_] = reach(f[s], v3(.03, 1.34 + bob, .02) if k > 0 else v3(-.42, .66 + bob, -.3), M.dist(S, s, e), M.dist(S, e, h_), v3(k, .1, .2))
        for hp, kn, an, to, k in LEGS:
            f[hp] = f[0] + v3(k * abs(S[hp][0]), 0, 0)
            f[kn], f[an] = reach(f[hp], v3(k * .17, 1.02 + bob, 1.0 if k > 0 else .84), M.dist(S, hp, kn), M.dist(S, kn, an), Y)
            f[to] = f[an] + unit(v3(k * .25, .9, .3)) * M.dist(S, an, to)
        A.append(f)
    return [{"loop": True, "stride": r["stride"], "frames": np.array(x), "aboard": x is A} for x in (A, front, back)]


def tread(p, odd, on=.65):
    """Which step a foot stands on when the body is over step p (a number between two steps: on the way), and how far through its swing it is (0 = stands).
    It stands on step i from .55 before the body is there; Army.tsx rungOf is the same for the hands on a ladder."""
    q = p - odd
    i = np.floor((q + .55) / 2) * 2
    u = q - i
    return (i + odd, 0.0, u) if u < on else (i + odd, (u - on) / (1.45 - on), u)


def stairs(m, src):
    """上下楼梯: each foot comes down on the middle of its step."""
    S, r = M._stander(src), walk(src, "91_29", 3.4, 8.2)
    Q, n = r["frames"], 36
    down = -1 if m.get("down") else 1
    h, run = STEP[0] * down, STEP[1]
    first = int(Q[:, RAN, 2].argmax())                       # the right heel comes down
    out = []
    for k in range(n):
        p = 2 * k / n
        x = (first + (p - 1.45) / 2 * len(Q)) % len(Q)
        i, w = int(x), x % 1
        f = Q[i] * (1 - w) + Q[(i + 1) % len(Q)] * w
        f[[0, RHP, LHP, *UP]] -= [0, .06, 0]
        lean(f, UP, 0, 9 if down > 0 else -1)
        lean(f, [3, LOOK], 2, 0 if down > 0 else 16)         # looks where the feet go
        for hp, kn, an, to, d in LEGS:
            i, v, u = tread(p, 0 if d < 0 else 1)
            e = ease(v)
            zz = (i + 2 * e - p) * run - .02
            yy = (i + 2 * (v ** .6 if down > 0 else v ** 1.7) - p) * h + .16 * np.sin(np.pi * v)
            heel = .13 * ease((u - .2) / .45) * (1 - ease(v / .5)) + (.09 * (ease((v - .7) / .3) if v else 1 - ease((u + .55) / .3)) if down < 0 else 0)
            f[kn], f[an] = reach(f[hp], v3(d * .14, yy + .08 + heel, zz), M.dist(S, hp, kn), M.dist(S, kn, an), v3(d * .12, .1, 1))
            f[to] = f[an] + unit(v3(0, -.06 - heel - .05 * np.sin(np.pi * v), .16)) * M.dist(S, an, to)
        out.append(f)
    return {"loop": True, "stride": 2 * run, "rise": 2 * h, "frames": np.array(out)}


def ladder(m, src):
    """爬梯子: right foot with left hand, then the other two, two rungs at a time."""
    S, n, out = M._stander(src), 40, []
    for k in range(n):
        p, f = 2 * k / n, S.copy()
        sway = .045 * np.sin(np.pi * (p + .4))
        f[[0, RHP, LHP, *UP]] += [sway, -.17, -.02]
        lean(f, UP, 0, 9)
        lean(f, [3, LOOK], 2, -26)                           # looks up
        for hp, kn, an, to, d in LEGS:
            i, v, _ = tread(p, 0 if d < 0 else 1)
            y = (i + 2 * ease(v) - p) * RUNG
            f[kn], f[an] = reach(f[hp], v3(d * .13, y + .07, AWAY - .13 + y * SLOPE - .1 * np.sin(np.pi * v)), M.dist(S, hp, kn), M.dist(S, kn, an), v3(d * .7, .1, 1))
            f[to] = f[an] + unit(v3(0, -.15, 1)) * M.dist(S, an, to)
        for s, e, h, d in ARMS:
            i, v, _ = tread(p, 1 if d < 0 else 0)
            y = (i + HIGH + 2 * ease(v) - p) * RUNG
            hand(f, S, d < 0, v3(d * .19, y, AWAY + y * SLOPE - .1 * np.sin(np.pi * v)), v3(d, -.8, -.4))
        out.append(f)
    return {"loop": True, "stride": 2 * RUNG * SLOPE, "rise": 2 * RUNG, "ladder": [AWAY, SLOPE, HIGH], "frames": np.array(out)}
