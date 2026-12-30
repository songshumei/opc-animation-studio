"""Swordplay, set by hand: nobody recorded it freely enough (the CMU clips are people waving a stick), so the forms are written as
key poses, each with its wind-up, its strike and a moment held, and the body is built on them (motions.py bakes the result).

A key: t seconds; hip (x, z, height); yaw degrees the body turns (0 = towards the other one, +z); lean forward, twist of the chest
(+ = right shoulder forward); R, L the feet (x, z[, height]), the right one is at -x; rh, lh the hands from the middle of the shoulders
(outwards, up, forwards), seen from the chest; bl = where the blade points, the same way, or to = a point it passes through (x, y, z).
rp, lp instead: a point in space for the hand (x, y, z); nod, turn, tilt: the head, degrees down, round to the left, over to the left; shr: the shoulders up.
Whatever a key leaves out stays as it was. ease = "snap" strikes: fast, then it settles. Everything in leg lengths.
"""
import numpy as np

G = dict(lean=4, twist=20, rh=(.12, -.18, .42), bl=(0, .45, 1), lh=(.32, .0, -.12))      # on guard

SWORD = [
    dict(t=0, hip=(0, 0, .98), yaw=0, lean=0, twist=0, R=(-.13, 0), L=(.13, 0), rh=(.22, -.5, .12), bl=(0, -.45, 1), lh=(.2, -.52, .08)),
    dict(t=.7, hip=(0, 0, .99), rh=(.06, .02, .38), bl=(0, 1, .08), lh=(.02, -.06, .42)),                       # the salute
    dict(t=1.05, hip=(0, 0, .98)),
    dict(t=1.5, hip=(0, -.12, .8), lean=-4, twist=-42, rh=(.38, -.08, -.18), bl=(-.1, .06, 1), lh=(.0, .06, .58), L=(.16, -.1)),   # draws back
    dict(t=1.72, ease="snap", hip=(0, .5, .6), lean=14, twist=42, R=(-.08, 1.02), L=(.18, -.3), rh=(.0, .06, .64), bl=(0, .02, 1), lh=(.5, .16, -.42)),   # 刺 lunge and thrust
    dict(t=2.35, hip=(0, .52, .58)),
    dict(t=2.75, hip=(0, .4, .78), lean=8, twist=-30, rh=(.42, -.42, -.1), bl=(.25, -.75, -.5), lh=(.12, .1, .5)),
    dict(t=2.98, ease="snap", hip=(0, .42, .96), lean=-8, twist=25, rh=(.16, .5, .4), bl=(.1, .95, .35), lh=(.5, -.18, -.25)),     # 撩 cut upwards
    dict(t=3.4, hip=(0, .4, .97)),
    dict(t=3.75, hip=(.02, .15, .92), yaw=95, lean=0, twist=-20, rh=(.22, .56, -.05), bl=(0, .75, -.7), lh=(.3, .25, .4), R=(.0, .55, .12), L=(.15, -.2)),
    dict(t=4.0, ease="snap", hip=(.05, -.4, .62), yaw=180, lean=20, twist=35, R=(.13, -.95), L=(-.12, .3), rh=(.02, -.08, .62), bl=(0, -.12, 1), lh=(.5, .3, -.3)),   # 劈 turn and chop
    dict(t=4.55, hip=(.05, -.42, .6)),
    dict(t=4.95, hip=(.0, -.2, .55), yaw=215, lean=18, twist=-45, rh=(.55, -.25, .05), bl=(1, -.2, -.1), lh=(.3, .1, .4), R=(.05, -.7), L=(.1, .2)),
    dict(t=5.3, ease="snap", hip=(.12, -.1, .42), yaw=360, lean=26, twist=30, R=(-.72, .1), L=(.22, -.2), rh=(-.25, -.3, .5), bl=(-.75, -.12, .7), lh=(.55, .3, -.2)),   # 扫 low sweep
    dict(t=5.75, hip=(.13, -.1, .4)),
    dict(t=6.3, ease="snap", hip=(.1, 0, 1.0), lean=-4, twist=-20, R=(-.12, .3, .52), L=(.12, -.02), rh=(.2, .62, .0), bl=(-.1, .02, 1), lh=(.0, .08, .62)),   # 提膝亮剑 on one leg
    dict(t=7.3, hip=(.1, 0, .99)),
    dict(t=7.9, hip=(0, 0, .98), lean=0, twist=0, R=(-.13, 0), L=(.13, 0), rh=(.22, -.5, .12), bl=(0, -.45, 1), lh=(.2, -.52, .08)),
    dict(t=8.4),
]

A = [
    dict(t=0, hip=(0, -1.3, .84), yaw=0, R=(-.13, -.98), L=(.17, -1.55), **G),
    dict(t=.55, hip=(.03, -1.34, .8)),
    dict(t=.85, hip=(0, -1.38, .76), lean=-4, twist=-42, rh=(.38, -.08, -.16), bl=(-.08, .05, 1), lh=(0, .06, .58)),
    dict(t=1.05, ease="snap", hip=(0, -.8, .6), lean=14, twist=42, R=(-.08, -.28), L=(.18, -1.5), rh=(0, .04, .64), to=(0, 1.2, .42), lh=(.5, .16, -.42)),   # thrust
    dict(t=1.3, rh=(.3, .0, .55), bl=(.6, .15, 1)),                                                                # put aside
    dict(t=1.7, hip=(0, -1.02, .8), lean=0, twist=5, R=(-.16, -.62), L=(.2, -1.35), rh=(.3, .2, .3), bl=(-.6, .6, .5), lh=(.3, .1, .2)),
    dict(t=1.92, ease="snap", hip=(0, -1.04, .74), lean=-6, twist=0, rh=(.26, .48, .36), bl=(-1, .1, .12), lh=(.12, .5, .34)),   # holds it off overhead
    dict(t=2.25, hip=(0, -1.06, .64), lean=2),
    dict(t=2.5, ease="snap", hip=(0, -.98, .86), lean=8, rh=(.2, .5, .5), bl=(-.8, .5, .4)),                                      # throws it off
    dict(t=2.75, hip=(0, -.95, .6), yaw=60, lean=14, twist=-45, rh=(.55, -.28, .1), bl=(1, -.15, 0), lh=(.3, .15, .4), R=(-.1, -.65), L=(.18, -1.2)),
    dict(t=3.1, ease="snap", hip=(0, -.9, .5), yaw=360, lean=22, twist=25, R=(-.55, -.6), L=(.2, -1.15), rh=(-.2, -.32, .52), bl=(-.55, -.2, .85), lh=(.55, .3, -.2)),   # turns, sweeps low
    dict(t=3.4),
    dict(t=3.75, hip=(0, -1.05, .82), lean=-2, twist=-35, R=(-.14, -.75), L=(.17, -1.35), rh=(.36, .3, -.05), bl=(.1, .9, -.3), lh=(.1, .1, .5)),
    dict(t=3.98, ease="snap", hip=(0, -.74, .72), lean=16, twist=22, R=(-.12, -.3), L=(.18, -1.25), rh=(.1, .02, .46), to=(0, 1.72, 0), lh=(.42, .05, -.2)),    # blade on blade
    dict(t=4.3, hip=(0, -.7, .68), lean=20), dict(t=4.55, hip=(0, -.76, .7), lean=16), dict(t=4.8, hip=(0, -.69, .67), lean=21),
    dict(t=5.05, ease="snap", hip=(0, -1.32, .84), R=(-.13, -1.0), L=(.17, -1.6), **G),                                           # both spring back
    dict(t=5.45, hip=(0, -1.34, .8)),
    dict(t=5.7, hip=(.3, -1.15, .74), lean=6, twist=-20, R=(.1, -.8), L=(.45, -1.4), rh=(.3, .1, .3), bl=(-.7, -.3, .8), lh=(.3, .1, .3)),   # out of the way
    dict(t=5.95, hip=(.26, -1.0, .72), rh=(.0, -.1, .48), to=(.05, 1.05, .1)),                                                       # beats it down
    dict(t=6.3, ease="snap", hip=(.12, -.72, .62), lean=12, twist=40, R=(.0, -.2), L=(.3, -1.35), rh=(.0, .14, .64), to=(.12, 1.5, .85), lh=(.5, .2, -.42)),   # to the throat, and no further
    dict(t=7.6, hip=(.12, -.71, .61)),
    dict(t=8.3, hip=(0, -1.2, .98), lean=0, twist=0, R=(-.13, -1.2), L=(.13, -1.2), rh=(.22, -.5, .12), bl=(0, -.45, 1), lh=(.2, -.52, .08)),
    dict(t=8.6),
]
B = [
    dict(t=0, hip=(0, -1.3, .84), yaw=0, R=(-.13, -.98), L=(.17, -1.55), **G),
    dict(t=.6, hip=(-.03, -1.27, .81)),
    dict(t=.85, hip=(0, -1.3, .84)),
    dict(t=1.05, ease="snap", hip=(0, -1.42, .78), lean=-10, twist=10, R=(-.13, -1.15), L=(.17, -1.85), rh=(.12, .02, .46), to=(0, 1.2, -.42), lh=(.45, .1, -.1)),   # parries
    dict(t=1.3, rh=(.42, .02, .4), bl=(.6, .3, .8)),
    dict(t=1.7, hip=(0, -1.15, .96), lean=-8, twist=-30, R=(-.1, -.85, .14), L=(.17, -1.55), rh=(.2, .62, -.08), bl=(0, .55, -.85), lh=(.1, .3, .45)),
    dict(t=1.92, ease="snap", hip=(0, -.82, .72), lean=16, twist=32, R=(-.1, -.38), L=(.18, -1.45), rh=(.04, .24, .56), to=(-.12, 1.78, .66), lh=(.5, .2, -.3)),   # 劈
    dict(t=2.25, hip=(0, -.78, .69), lean=20),
    dict(t=2.5, ease="snap", hip=(0, -1.12, .86), lean=-14, twist=0, R=(-.13, -.95), L=(.17, -1.5), rh=(.3, .5, .1), bl=(.2, .9, -.2), lh=(.5, .2, .1)),
    dict(t=2.72, hip=(0, -1.18, .62), lean=16, rh=(.4, .0, .2), bl=(.3, .5, .6)),
    dict(t=2.95, ease="snap", hip=(0, -1.2, 1.32), lean=6, R=(-.16, -1.05, .72), L=(.2, -1.3, .66), rh=(.4, .52, .1), bl=(.4, .85, .1), lh=(.55, .4, .1)),   # over the blade
    dict(t=3.12),
    dict(t=3.35, hip=(0, -1.2, .58), lean=20, R=(-.16, -1.0), L=(.2, -1.45), rh=(.35, .0, .2), bl=(.2, .6, .7), lh=(.45, -.1, .1)),
    dict(t=3.75, hip=(0, -1.05, .82), lean=-2, twist=-35, R=(-.14, -.75), L=(.17, -1.35), rh=(.36, .3, -.05), bl=(.1, .9, -.3), lh=(.1, .1, .5)),
    dict(t=3.98, ease="snap", hip=(0, -.74, .72), lean=16, twist=22, R=(-.12, -.3), L=(.18, -1.25), rh=(.1, .02, .46), to=(0, 1.72, 0), lh=(.42, .05, -.2)),
    dict(t=4.3, hip=(0, -.78, .7), lean=16), dict(t=4.55, hip=(0, -.7, .67), lean=21), dict(t=4.8, hip=(0, -.79, .7), lean=15),
    dict(t=5.05, ease="snap", hip=(0, -1.32, .84), R=(-.13, -1.0), L=(.17, -1.6), **G),
    dict(t=5.45, hip=(0, -1.38, .76), lean=-4, twist=-42, rh=(.38, -.08, -.16), bl=(-.08, .05, 1), lh=(0, .06, .58)),
    dict(t=5.66, ease="snap", hip=(0, -.95, .62), lean=14, twist=42, R=(-.08, -.42), L=(.18, -1.6), rh=(0, .04, .62), bl=(.05, .02, 1), lh=(.5, .16, -.42)),   # thrusts, into nothing
    dict(t=5.95, rh=(.12, -.22, .55), to=(-.05, 1.05, -.1)),
    dict(t=6.3, ease="snap", hip=(0, -1.35, .8), lean=-16, twist=-10, R=(-.15, -1.1), L=(.2, -1.75), rh=(.5, -.36, .1), bl=(.5, -.8, .4), lh=(.55, -.1, .15)),
    dict(t=7.6, hip=(0, -1.36, .79), lean=-17),
    dict(t=8.3, hip=(0, -1.2, .98), lean=0, twist=0, R=(-.13, -1.2), L=(.13, -1.2), rh=(.22, -.5, .12), bl=(0, -.45, 1), lh=(.2, -.52, .08)),
    dict(t=8.6),
]
HITS = [[1.05, 0, 1.2, .42], [1.92, .12, 1.78, -.66], [3.98, 0, 1.72, 0], [5.95, .05, 1.05, .1]]   # seconds, and where (as the first of the two sees it)


def _ry(p, deg):
    a = np.radians(deg)
    return np.array([p[0] * np.cos(a) + p[2] * np.sin(a), p[1], -p[0] * np.sin(a) + p[2] * np.cos(a)])


def perform(keys, S, reach, fps=30):
    """Key poses -> frames [joint, xyz], 20 joints (the last two: where the face looks, the tip of the sword). S = the standing man."""
    ln = lambda a, b: float(np.linalg.norm(S[a] - S[b]))
    th, sh, foot = ln(10, 11), ln(11, 12), ln(12, 13)
    full, cur = [], {}
    for k in keys:
        cur = {**cur, **k}
        for a, b in (("bl", "to"), ("to", "bl"), ("rh", "rp"), ("rp", "rh"), ("lh", "lp"), ("lp", "lh")):          # one or the other
            if a in k:
                cur.pop(b, None)
        full.append({**cur, "ease": k.get("ease")})
    build = [_body(k, S, reach, ln, th, sh, foot, k) for k in full]
    out = []
    for i in range(int(round(keys[-1]["t"] * fps)) + 1):
        t = i / fps
        n = max(j for j in range(len(full)) if t >= full[j]["t"] - 1e-9)
        if n == len(full) - 1:
            out.append(build[-1][0])
            continue
        p, q = full[n], full[n + 1]
        u = (t - p["t"]) / (q["t"] - p["t"])
        w = 1 - (1 - u) ** 2.6 if q["ease"] == "snap" else u * u * (3 - 2 * u)
        mix = lambda a, b: np.asarray(a, float) * (1 - w) + np.asarray(b, float) * w
        f3 = lambda v: (*v, 0.0) if len(v) == 2 else v
        k = {x: mix(p.get(x, 0), q.get(x, 0)) for x in ("hip", "yaw", "lean", "twist", "nod", "turn", "tilt", "shr")}
        for x, j in (("r", 6), ("l", 9)):                   # a hand: seen from the chest, or a point in space; from one to the other in space
            if x + "h" in p and x + "h" in q:
                k[x + "h"] = mix(p[x + "h"], q[x + "h"])
            else:
                k[x + "p"] = mix(p.get(x + "p", build[n][0][j]), q.get(x + "p", build[n + 1][0][j]))
        for x in "RL":
            a, b = np.array(f3(p[x]), float), np.array(f3(q[x]), float)
            k[x] = a * (1 - w) + b * w
            k[x][2] += np.sin(np.pi * w) * min(0.16, 0.22 * np.hypot(*(b - a)[:2]))      # a foot that goes somewhere is lifted
        d0, d1 = build[n][1], build[n + 1][1]                                               # the blade swings the way it turns with the body
        d = _ry(d0, -float(p["yaw"])) * (1 - w) + _ry(d1, -float(q["yaw"])) * w
        k["dir"] = _ry(d / max(1e-6, np.linalg.norm(d)), float(k["yaw"]))
        out.append(_body(k, S, reach, ln, th, sh, foot, k)[0])
    return np.array(out)


def _body(k, S, reach, ln, th, sh, foot, _):
    yaw, lean, tw = float(k["yaw"]), np.radians(float(k["lean"])), float(k["twist"])
    f = np.zeros((20, 3))
    hx, hz, hh = k["hip"]
    f[0] = (hx, hh * float(S[0][1]) / 0.985, hz)                                             # .985 = standing
    up = _ry(np.array([0, np.cos(lean), np.sin(lean)]), yaw)
    f[1] = f[0] + up * ln(0, 1)
    f[2] = f[1] + up * ln(1, 2)
    nod, turn = lean * .4 + np.radians(float(k.get("nod", 0))), yaw + float(k.get("turn", 0))
    tilt = np.radians(float(k.get("tilt", 0)))
    hd = _ry(np.array([np.sin(tilt), np.cos(nod) * np.cos(tilt), np.sin(nod) * np.cos(tilt)]), turn)
    f[3] = f[2] + hd * ln(2, 3)
    down = np.radians(float(k.get("nod", 0)))
    f[18] = f[2] + hd * .12 + _ry(np.array([0, -np.sin(down) * .22, np.cos(down) * .22]), turn)
    cy = yaw + tw
    fw, side = _ry(np.array([0, 0, 1.0]), cy), _ry(np.array([1.0, 0, 0]), cy)
    fw = fw - up * (fw @ up)
    fw /= np.linalg.norm(fw)
    mid = f[2] + up * float((S[4][1] + S[7][1]) / 2 - S[2][1])
    for s0, e0, h0, d, name in ((4, 5, 6, -1, "rh"), (7, 8, 9, 1, "lh")):
        f[s0] = mid + side * d * abs(float(S[s0][0])) + up * float(k.get("shr", 0))
        if name[0] + "p" in k:
            want = np.array(k[name[0] + "p"], float)
        else:
            o, u, a = k[name]
            want = mid + side * d * o + up * u + fw * a
        f[e0], f[h0] = reach(f[s0], want, ln(s0, e0), ln(e0, h0), side * d * .6 - up * .8 - fw * .2)
    for hp, kn, an, to, d, name in ((10, 11, 12, 13, -1, "R"), (14, 15, 16, 17, 1, "L")):
        f[hp] = f[0] + _ry(np.array([d * abs(float(S[hp][0])), float(S[hp][1] - S[0][1]), 0]), yaw)
        p = k[name]
        a = np.array([p[0], .08 + (p[2] if len(p) > 2 else 0), p[1]], float)
        out_ = _ry(np.array([d * (.75 if name == "L" else .15), 0, 1.0]), yaw)
        out_ /= np.linalg.norm(out_)
        f[kn], f[an] = reach(f[hp], a, th, sh, out_ + np.array([0, .15, 0]))
        high = p[2] if len(p) > 2 else 0
        f[to] = f[an] + (out_ * .9 + np.array([0, -.35 - min(.6, high), 0])) * foot / np.linalg.norm(out_ * .9 + np.array([0, -.35 - min(.6, high), 0]))
    if "bl" not in k and "to" not in k and "dir" not in k:   # no sword
        v = np.array([0, 0, 1.0])
    elif "dir" in k:
        v = k["dir"]
    elif "to" in k:
        v = np.array(k["to"], float) - f[6]
        v /= np.linalg.norm(v)
    else:
        o, u, a = k["bl"]
        v = side * -o + up * u + fw * a
        v /= np.linalg.norm(v)
    f[19] = f[6] + v
    return f, v
