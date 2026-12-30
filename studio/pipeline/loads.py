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
        f = ridden(S, g)
        side, up = v3(1, 0, 0), unit(g[2] - g[0])
        fw = unit(np.cross(side, up))
        for right, k in ((True, -1), (False, 1)):
            hand(g, S, right, g[0] + side * k * .33 + up * .14 + fw * .02, side * k * .7 - fw)
        for j in (3, LOOK):                                  # who makes room for it
            g[j] += side * .07
        A.append(f)
        B.append(g)
    return [{"loop": True, "stride": r["stride"], "frames": np.array(x), "aboard": x is A} for x in (A, B)]


def ridden(S, g):
    """Who hangs on the back of g."""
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
    for hp, kn, an, to, k in LEGS:                       # round his waist
        f[hp] = f[0] + side * k * abs(S[hp][0]) + d * (S[hp][1] - S[0][1])
        f[kn], f[an] = reach(f[hp], g[0] + side * k * .36 - Y * .24 + Z * .2, M.dist(S, hp, kn), M.dist(S, kn, an), Z + side * k * .5 + Y * .4)
        f[to] = f[an] + unit(v3(0, -.6, .8)) * M.dist(S, an, to)
    return f


TREE = ((0, 1), (1, 2), (2, 3), (2, LOOK), (2, RSH), (RSH, REL), (REL, RHA), (2, LSH), (LSH, LEL), (LEL, LHA), (0, RHP), (0, LHP))


def between(p, q, w, S):
    """From one pose to another with the bones as long as they are: the body and arms turn, the feet go straight there."""
    f = p.copy()
    f[0] = p[0] * (1 - w) + q[0] * w
    for a, b in TREE:
        d = (p[b] - p[a]) * (1 - w) + (q[b] - q[a]) * w
        f[b] = f[a] + d / max(1e-6, np.linalg.norm(d)) * (np.linalg.norm(p[b] - p[a]) * (1 - w) + np.linalg.norm(q[b] - q[a]) * w)
    for hp, kn, an, to, _ in LEGS:
        at, k = p[an] * (1 - w) + q[an] * w, p[kn] * (1 - w) + q[kn] * w
        f[kn], f[an] = reach(f[hp], at, M.dist(S, hp, kn), M.dist(S, kn, an), k - (f[hp] + at) / 2 + Z * .05)
        d = (p[to] - p[an]) * (1 - w) + (q[to] - q[an]) * w
        f[to] = f[an] + unit(d) * M.dist(S, an, to)
    return f


def piggyback_up(m, src):
    """背上去: they stand face to face; the second one turns round and goes down, the first one leans on their back, up they get. It ends as piggyback begins.
    down = true: the same backwards."""
    S = M._stander(src)
    b0 = piggyback(m, src)[1]["frames"][0].copy()
    for hp, kn, an, to, _ in LEGS:                           # stands still: the feet under the hips (Army.tsx does the same when they stop)
        for j in (kn, an, to):
            b0[j] = v3(b0[0][0] + S[j][0] - S[0][0], S[j][1], b0[0][2] + S[j][2] - S[0][2])
        b0[kn], b0[an] = reach(b0[hp], b0[an].copy(), M.dist(S, hp, kn), M.dist(S, kn, an), v3(0, .1, 1))
    hang = dict(rh=(.24, -.5, .12), lh=(.24, -.5, .12))
    carrier = M.choreo.perform([
        dict(t=0, hip=(0, 0, .98), yaw=180, lean=2, twist=0, R=(.14, 0), L=(-.14, 0), **hang),
        dict(t=.15),
        dict(t=.75, yaw=0, R=(-.15, .02), L=(.15, -.02)),
        dict(t=1.2, hip=(0, .04, .6), lean=40, R=(-.17, .16), L=(.17, -.1), rh=(.3, -.5, -.16), lh=(.3, -.5, -.16), nod=-26),
        dict(t=3.1)], S, reach)[:, :19]
    rider = M.choreo.perform([
        dict(t=0, hip=(0, -1.1, .98), yaw=0, lean=2, twist=0, R=(-.14, -1.1), L=(.14, -1.1), **hang),
        dict(t=.8),
        dict(t=1.25, hip=(0, -.66, .94), lean=20, R=(-.16, -.72), L=(.16, -.66), rh=(.16, -.02, .46), lh=(.16, -.02, .46)),
        dict(t=3.1)], S, reach)[:, :19]
    A, B = [], []
    for i, (a, b) in enumerate(zip(rider, carrier)):
        t = i / M.FPS
        g = between(b, b0, ease((t - 1.9) / .8), S)
        w = ease((t - 1.3) / .5)
        if w > 0:                                            # holds the other one's legs
            for right, k in ((True, -1), (False, 1)):
                h, up = g.copy(), unit(g[2] - g[0])
                fw = unit(np.cross(v3(1, 0, 0), up))
                hand(h, S, right, g[0] + v3(k * .33, 0, 0) + up * .14 + fw * .02, v3(k * .7, 0, 0) - fw)
                s, e, x, _ = ARMS[0 if right else 1]
                v = g[x] * (1 - w) + h[x] * w
                hand(g, S, right, v, v3(k * .7, 0, 0) - fw)
        f = between(a, ridden(S, g), w, S)
        if 0 < w < 1:                                        # a little hop
            f += Y * .1 * np.sin(np.pi * w)
        A.append(f)
        B.append(g * [-1, 1, -1])                            # (seen from the second one, who stands turned round)
    A, B = np.array(A), np.array(B)
    return [{"loop": False, "stride": 0.0, "frames": x[::-1] if m.get("down") else x} for x in (A, B)]


def climb_over(m, src):
    """翻过墙头: from the last rung over the edge, until they stand on the wall. Seen from where they stand in the end; over = [how far up, how far ahead]."""
    S = M._stander(src)
    c, rise, far = S[0][1] / .985, 1.645, 1.22               # the wall is so much higher than the feet on the ladder
    first = ladder(m, src)["frames"][0]
    on = lambda d, y: (d, AWAY - .13 + y * SLOPE, y)   # noqa: E731  a foot on the ladder
    F = M.choreo.perform([
        dict(t=0, hip=(0, 0, 1.0 / c), yaw=0, lean=9, twist=0, R=on(-.13, 0), L=on(.13, .36), rp=(-.2, 1.44, .6), lp=(.2, 1.8, .66), nod=-16),
        dict(t=.5, hip=(0, .06, 1.3 / c), lean=14, R=on(-.13, .72), rp=(-.24, rise + .06, .84), lp=(.24, rise + .06, .84)),
        dict(t=1.0, hip=(0, .26, 1.85 / c), lean=42, L=on(.13, 1.08), nod=-30),
        dict(t=1.5, hip=(0, .6, 2.2 / c), lean=48, R=(-.18, .98, rise), rp=(-.26, rise + .06, 1.05), lp=(.26, rise + .06, 1.05)),
        dict(t=2.0, hip=(0, .98, 2.42 / c), lean=34, L=(.16, 1.3, rise), rh=(.34, -.3, .3), lh=(.34, -.3, .3), nod=-14),
        dict(t=2.6, hip=(0, far, (rise + S[0][1]) / c), lean=0, R=(-.13, far, rise), L=(.13, far, rise), rh=(.24, -.5, .12), lh=(.24, -.5, .12), nod=0),
        dict(t=2.8)], S, reach)[:, :19]
    out = []
    for i, f in enumerate(F):
        f = between(first, f, ease(i / 9), S)
        for hp, kn, an, to, d in LEGS:                       # flat on the wall
            w = ease((f[an][1] - rise + .06) / .1) if f[an][2] > .75 else 0
            f[to] = f[an] + unit((f[to] - f[an]) * (1 - w) + v3(d * .02, -.06, .16) * w) * M.dist(S, an, to)
        out.append(f - [0, rise, far])
    return {"loop": False, "stride": 0.0, "over": [rise, far], "frames": np.array(out)}


def stretcher(m, src, far=1.98):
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


def stretcher_up(m, src, down=.74):
    """抬起来: the stretcher lies on the ground, both bearers squat, take the poles and get up. It ends as stretcher begins. down = true: backwards."""
    S = M._stander(src)
    a0, b0, c0 = (x["frames"][0].copy() for x in stretcher(m, src))
    for g in (b0, c0):                                       # stands still: the feet under the hips (Army.tsx does the same when they stop)
        for hp, kn, an, to, _ in LEGS:
            for j in (kn, an, to):
                g[j] = v3(g[0][0] + S[j][0] - S[0][0], S[j][1], g[0][2] + S[j][2] - S[0][2])
            g[kn], g[an] = reach(g[hp], g[an].copy(), M.dist(S, hp, kn), M.dist(S, kn, an), v3(0, .1, 1))
    out = [[], [], []]
    for i in range(int(2.6 * M.FPS) + 1):
        t = i / M.FPS
        up = ease((t - 1.05) / 1.2)
        low, grip = ease(t / .85) * (1 - up), ease((t - .2) / .6)
        dy = down * (1 - up)
        for n, g0 in ((1, b0), (2, c0)):
            g = g0.copy()
            lower(g, .66 * low, S)
            lean(g, UP, 0, 46 * low)
            lean(g, [3, LOOK], 2, -30 * low)
            for right, k in ((True, -1), (False, 1)):
                s = g[RSH if right else LSH]
                hand(g, S, right, (s + v3(k * .1, -.6, .06)) * (1 - grip) + v3(k * .3, .93 - dy, g0[0][2] + .03) * grip, v3(k * .5, 0, -1))
            out[n].append(g * [-1, 1, -1] if n == 1 else g)   # (seen from the first bearer, who stands turned round)
        f = a0 - [0, dy, 0]
        s, e, h, k = ARMS[0]
        f[e], f[h] = reach(f[s], v3(f[h][0], max(f[h][1], .06), f[h][2]), M.dist(S, s, e), M.dist(S, e, h), v3(k, .6, .2))
        out[0].append(f)
    return [{"loop": False, "stride": 0.0, "frames": np.array(x[::-1] if m.get("down") else x)} for x in out]


def stretcher_load(m, src):
    """抱上担架: the hurt one lies beside the stretcher; the two others, side by side, take them up in their arms, two steps, down on the stretcher,
    and go to its ends. It ends as stretcher_up begins."""
    S = M._stander(src)
    a1, b1, c1 = (x["frames"][0] for x in stretcher_up(m, src))
    b1 = b1 * [-1, 1, -1]                                    # (as everybody else sees it)
    far, side, hang = .95, .62, dict(rh=(.24, -.5, .12), lh=(.24, -.5, .12))
    x0 = far + side

    def bearer(z, walk):
        ft = lambda x: dict(R=(x, z - .14), L=(x, z + .14))   # noqa: E731
        hold = lambda x, y: dict(rp=(x, y, z - .2), lp=(x, y, z + .2))   # noqa: E731
        return M.choreo.perform([
            dict(t=0, hip=(x0, z, .98), yaw=-90, lean=2, twist=0, nod=0, **ft(x0), **hang),
            dict(t=.9, hip=(x0, z, .43), lean=44, nod=-14, **hold(far + .1, .16)),
            dict(t=1.05),
            dict(t=1.8, hip=(x0, z, .84), lean=16, nod=8, **hold(far + .13, .64)),
            dict(t=2.15, hip=(x0 - .3, z, .84), R=(x0 - .5, z - .14), **hold(far - .17, .64)),
            dict(t=2.55, hip=(x0 - .7, z, .84), L=(side, z + .14), **hold(far - .57, .64)),
            dict(t=2.85, hip=(side, z, .84), R=(side, z - .14), **hold(.13, .64)),
            dict(t=3.7, hip=(side, z, .43), lean=44, nod=-14, **hold(.1, .21)),
            dict(t=3.85),
            dict(t=4.6, hip=(side, z, .98), lean=2, nod=0, **hang), *walk], S, reach)[:, :19]

    foot = lambda x, z, deg: {"R": (x - .13 * np.cos(np.radians(deg)), z + .13 * np.sin(np.radians(deg))), "L": (x + .13 * np.cos(np.radians(deg)), z - .13 * np.sin(np.radians(deg)))}   # noqa: E731
    c = bearer(-.5, [                                       # to the head end, and round
        dict(t=4.95, hip=(.56, -.7, .97), yaw=-150, R=foot(.52, -.95, -160)["R"]),
        dict(t=5.3, hip=(.46, -1.15, .97), yaw=-165, L=foot(.42, -1.45, -165)["L"]),
        dict(t=5.65, hip=(.28, -1.6, .97), yaw=-110, R=foot(.12, -1.9, -90)["R"]),
        dict(t=6.0, hip=(.1, -1.9, .97), yaw=-50, L=foot(0, -1.98, -30)["L"]),
        dict(t=6.35, hip=(0, -1.98, .98), yaw=0, R=foot(0, -1.98, 0)["R"]),
        dict(t=6.6, L=foot(0, -1.98, 0)["L"]), dict(t=6.9)])
    b = bearer(.52, [                                         # to the other end, looking where they will go
        dict(t=4.95, hip=(.58, .75, .97), yaw=-40, L=foot(.54, 1.0, -20)["L"]),
        dict(t=5.3, hip=(.48, 1.2, .97), yaw=-22, R=foot(.42, 1.5, -20)["R"]),
        dict(t=5.65, hip=(.28, 1.6, .97), yaw=-20, L=foot(.14, 1.9, -15)["L"]),
        dict(t=6.0, hip=(.08, 1.92, .98), yaw=-8, R=foot(0, 1.98, 0)["R"]),
        dict(t=6.35, hip=(0, 1.98, .98), yaw=0, L=foot(0, 1.98, 0)["L"]), dict(t=6.9)])
    A, B, C = [], [], []
    for i, (g, h) in enumerate(zip(b, c)):
        t = i / M.FPS
        # who is carried lies in the four hands
        hx, hy = np.mean([x[j][0] for x in (g, h) for j in (RHA, LHA)]), np.mean([x[j][1] for x in (g, h) for j in (RHA, LHA)])
        q = min(ease((t - .9) / .2), 1 - ease((t - 3.65) / .2))
        rest = v3(far, -.05, 0) if t < 2.5 else v3(0, 0, 0)
        d = rest * (1 - q) + v3(hx - .12, max(-.05, hy - .21), 0) * q
        f, sag = a1 + d, .1 * ease((d[1] - .1) / .4)
        f[[0, RHP, LHP]] -= [0, sag * .5, 0]
        for hp, kn, an, to, k in LEGS:                       # the legs hang a little
            toe = f[to] - f[an]
            f[kn], f[an] = reach(f[hp], f[an] - [0, sag * 2.4, 0], M.dist(S, hp, kn), M.dist(S, kn, an), Y)
            f[to] = f[an] + toe
        s, e, w_, k = ARMS[0]
        f[e], f[w_] = reach(f[s], v3(f[s][0] - .2 - .06 * (1 - sag * 10), max(.05, a1[w_][1] + d[1] - sag * 2), f[w_][2]), M.dist(S, s, e), M.dist(S, e, w_), v3(k, .6, .2))
        A.append(f)
        w = ease((t - 6.4) / .45)
        B.append(between(g, b1, w, S) * [-1, 1, -1])
        C.append(between(h, c1, w, S))
    return [{"loop": False, "stride": 0.0, "frames": np.array(x)} for x in (A, B, C)]


def wall_fall(m, src):
    """从墙头摔下来: hit, bends, tips over the edge before them, once over in the air, flat on the back at the foot of the wall. Ends as get-up begins."""
    S = M._stander(src)
    lie = M.free({"clip": "140_08", "from": .8, "to": 5.8}, src)["frames"][0]
    turn = lambda f, a, o: (f - o) @ np.array([[1, 0, 0], [0, np.cos(a), np.sin(a)], [0, -np.sin(a), np.cos(a)]]) + o   # noqa: E731  forward, over the feet
    t0, t1, edge, out = .95, 1.75, .2, []
    lieb = turn(lie, -1.5 * np.pi, lie[0])                   # as it would stand
    lieb = lieb - lieb[0] + S[0]
    tip0 = np.radians(58)
    for i in range(int(2.5 * M.FPS) + 1):
        t = i / M.FPS
        air = np.clip((t - t0) / (t1 - t0), 0, 1)
        hit = ease(t / .14) * (1 - ease((t - .2) / .4))
        f = between(S, lieb, ease((air - .45) / .55), S)
        bend = 34 * ease((t - .25) / .5) * (1 - ease((air - .4) / .5)) - 16 * hit
        lean(f, UP, 0, bend)
        clutch, flail = ease(t / .2) * (1 - ease((t - .75) / .25)), np.sin(np.pi * np.clip((t - .7) / (t1 - .72), 0, 1))
        for s, e, h, k in ARMS:                              # the hands to the chest, then into the air
            up = unit(f[2] - f[0])
            fw = np.cross(v3(1, 0, 0), up)
            at = f[h] * (1 - clutch) + (f[1] * .4 + f[2] * .6 + fw * .2 + v3(k * .06, 0, 0)) * clutch
            wild = f[s] + v3(k * (.34 + .1 * np.sin(t * 15 + k)), 0, 0) + up * (.3 + .16 * np.sin(t * 17 + 2 * k)) + fw * .22
            f[e], f[h] = reach(f[s], at * (1 - flail) + wild * flail, M.dist(S, s, e), M.dist(S, e, h), v3(k, -.4, -.3))
        for hp, kn, an, to, k in LEGS:                       # the knees draw up while they turn over
            tuck, toe = np.sin(np.pi * air) * (.42 + .1 * k), f[to] - f[an]
            f[kn], f[an] = reach(f[hp], f[an] + v3(k * .04, tuck, .3 * tuck), M.dist(S, hp, kn), M.dist(S, kn, an), v3(0, .1, 1))
            f[to] = f[an] + toe
        if t < t0:                                           # over the toes
            f = turn(f, tip0 * ease((t - .3) / .75) ** 1.6 / ease((t0 - .3) / .75) ** 1.6, v3(0, 0, edge)) if t > .3 else f
        else:
            h0 = turn(S.copy(), tip0, v3(0, 0, edge))[0]
            f = turn(f, tip0 + (1.5 * np.pi - tip0) * air, f[0])
            f = f - f[0] + h0 * (1 - air) + v3(0, lie[0][1], 1.75) * air
        late = t - t1
        if late > 0:
            f = f + Y * .06 * abs(np.sin(late * 12)) * np.exp(-late * 8)
        out.append(f)
    return {"loop": False, "stride": 0.0, "plunge": [t0, t1], "frames": np.array(out)}


def fall_off(m, src):
    """从梯子上摔下来: loses hold, over backwards, flat on the back. plunge = from when to when they are in the air (Army.tsx lets them drop as far as the
    ladder was high). It ends as get-up begins."""
    S = M._stander(src)
    first, lie = ladder(m, src)["frames"][0], M.free({"clip": "140_08", "from": .8, "to": 5.8}, src)["frames"][0] + [0, 0, -1.15]
    t0, t1, out = .3, .92, []
    for i in range(int(1.7 * M.FPS) + 1):
        t = i / M.FPS
        w = .12 * ease(t / t0) + .88 * np.clip((t - t0) / (t1 - t0), 0, 1) ** 1.25
        f, air = between(first, lie, w, S), np.sin(np.pi * np.clip((t - .1) / (t1 - .06), 0, 1))
        for s, e, h, k in ARMS:                              # grabs at the air
            at = f[s] + v3(k * (.3 + .1 * np.sin(t * 17 + k)), .32 + .14 * np.sin(t * 15 + 2 * k), .34)
            f[e], f[h] = reach(f[s], f[h] * (1 - air) + at * air, M.dist(S, s, e), M.dist(S, e, h), v3(k, -.3, -.3))
        for hp, kn, an, to, k in LEGS:                       # the feet fly up
            toe = f[to] - f[an]
            f[kn], f[an] = reach(f[hp], f[an] + v3(k * .06, .5 + .12 * k, .1) * air ** 1.5, M.dist(S, hp, kn), M.dist(S, kn, an), v3(0, 1, .6))
            f[to] = f[an] + unit(toe + v3(0, .12, 0) * air) * M.dist(S, an, to)
        late = t - t1
        if late > 0:                                         # knocked up a little once more
            f = f + Y * .05 * abs(np.sin(late * 13)) * np.exp(-late * 9)
        out.append(f)
    return {"loop": False, "stride": 0.0, "plunge": [t0, t1], "frames": np.array(out)}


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
