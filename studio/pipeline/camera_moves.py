"""Camera moves (运镜) by name -> keyframes for the flat styles (火柴人 …).

The catalog is library/camera.toml. A shot asks for moves in [camera]:

    [camera]
    moves = ["全景", "快推→智伯:特写@0.6", "震@0.62"]

One entry is  name[→target][:size][@start[~end]]  or a table {move, to, size, at, end, len, r}.
Targets: an actor's name in this shot, 左 中 右 上 下, or [x, y] (1920×1080 picture coordinates).
Times are fractions of the shot. A combo name ([combo.*]) expands to its moves; a target given to the combo goes to
each of its moves that has none.

expand(cam, params) returns the camera with keys = [{at, z, x, y, r?, ease?}] for shot.tsx (KeyCamera) and, for 震,
shakeAt. It reads where the actors are (their x, y, scale and walks), so moving a figure in the workbench moves the
framing with it. Names that are not in the catalog, or that the flat styles cannot do (d2 = "no"), are reported in
the returned notes and skipped.
"""
import math
import re
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

from paths import ROOT

CATALOG = ROOT / "library" / "camera.toml"   # the repo's library (like library/effects), not the workspace one

GROUND = 860           # stick.tsx: the ground line; a y below it is squeezed by half when drawn
H_CHIBI, H_NORMAL = 266, 284   # stick.tsx CHIBI / NORMAL builds: feet to the top of the head at s = 1
SIZES = {"全景": None, "远景": None, "中景": 2.4, "近景": 1.3, "特写": 0.7, "微距": 0.35}   # picture height / figure height
FOCUS = {"中景": 0.55, "近景": 0.72, "特写": 0.78, "微距": 0.78}   # how far up the figure the picture centre sits
TIGHTER = ["全景", "中景", "近景", "特写"]
Z_MAX = 5.0
SPOT = {"左": (480, 540), "中": (960, 540), "右": (1440, 540), "上": (960, 300), "下": (960, 760)}
ENTRY = re.compile(r"^\s*([^→:@\s]+)\s*(?:→\s*([^:@]+?))?\s*(?::\s*([^@\s]+))?\s*(?:@\s*([\d.]+)\s*(?:~\s*([\d.]+))?)?\s*$")

_cat = None


def catalog():
    global _cat
    if _cat is None:
        with open(CATALOG, "rb") as f:
            _cat = tomllib.load(f)
    return _cat


def parse(entry):
    """'快推→智伯:特写@0.6~0.7' or a table -> {move, to?, size?, at?, end?, ...}."""
    if isinstance(entry, dict):
        e = dict(entry)
        e.setdefault("move", e.pop("name", ""))
        return e
    m = ENTRY.match(str(entry))
    if not m:
        return {"move": str(entry), "_bad": True}
    name, to, size, at, end = m.groups()
    e = {"move": name}
    if to:
        to = to.strip()
        if to.startswith("["):
            try:
                to = [float(v) for v in to.strip("[]").split(",")]
            except ValueError:
                pass
        e["to"] = to
    if size:
        e["size"] = size
    if at:
        e["at"] = float(at)
    if end:
        e["end"] = float(end)
    return e


def flatten(entries, notes):
    """Combos -> their moves (the combo's target, size and timing go to moves that have none)."""
    cat = catalog()
    out = []
    for raw in entries:
        e = parse(raw)
        if e.get("_bad"):
            notes.append(f"运镜写法看不懂：{raw}")
            continue
        combo = cat.get("combo", {}).get(e["move"])
        if combo:
            for sub in combo["moves"]:
                s = parse(sub)
                if "to" in e and "to" not in s:
                    s["to"] = e["to"]
                out.append(s)
        else:
            out.append(e)
    return out


def _actor_xy(a, t):
    """Where an actor's feet are drawn at shot time t (0..1): its walks (acts with to / move) are followed."""
    x = float(a.get("x", 960))
    for act in sorted(a.get("acts", []), key=lambda k: k.get("at", 0)):
        to = act.get("to")
        if isinstance(to, (int, float)):
            at, mv = act.get("at", 0), act.get("move", 0.3)
            if t >= at + mv:
                x = float(to)
            elif t > at:
                x = x + (float(to) - x) * (t - at) / max(1e-6, mv)
                break
            else:
                break
    y = float(a.get("y", GROUND))
    if y > GROUND:
        y = GROUND + (y - GROUND) / 2
    return x, y


def _figure_h(a, params):
    q = a.get("q", params.get("q") is True or params.get("style") == "q")
    return (H_CHIBI if q else H_NORMAL) * float(a.get("s", 1))


def _target(to, params, t, notes):
    """-> (x, y, figure height or None) of a target at time t."""
    if to is None:
        return None
    if isinstance(to, (list, tuple)) and len(to) == 2:
        return float(to[0]), float(to[1]), None
    if isinstance(to, str) and to in SPOT:
        return (*SPOT[to], None)
    # a picture block may name its own spots: params.anchors = {name = [x, y]}, or nodes with an id / label and x, y
    anc = params.get("anchors") or {}
    if isinstance(to, str) and isinstance(anc.get(to), (list, tuple)) and len(anc[to]) >= 2:
        return float(anc[to][0]), float(anc[to][1]), None
    for n in params.get("nodes") or []:
        if isinstance(n, dict) and to in (n.get("id"), n.get("label")) and "x" in n and "y" in n:
            return float(n["x"]), float(n["y"]), None
    actors = [a for a in params.get("actors", []) if a.get("name") == to]
    if actors:
        a = actors[0]
        x, y = _actor_xy(a, t)
        return x, y, _figure_h(a, params)
    notes.append(f"运镜目标「{to}」不在这个镜头里（人物名、左中右上下、画面的锚点、或 [x, y]）")
    return None


def _fit(params, to):
    """「装下」 in 2D -> (z, x, y): the box of an anchor [x0, y0, x1, y1], else of all nodes (设备连线), else the whole picture."""
    anc = (params.get("anchors") or {}).get(to) if isinstance(to, str) else None
    if isinstance(anc, (list, tuple)) and len(anc) == 4:
        x0, y0, x1, y1 = map(float, anc)
    else:
        pts = [(float(n["x"]), float(n["y"])) for n in params.get("nodes") or [] if isinstance(n, dict) and "x" in n and "y" in n]
        if not pts:
            return 1.0, 960.0, 540.0
        pad = 200   # an icon and its label around each node
        x0, x1 = min(p[0] for p in pts) - pad, max(p[0] for p in pts) + pad
        y0, y1 = min(p[1] for p in pts) - pad, max(p[1] for p in pts) + pad
    z = max(1.0, min(Z_MAX, min(1920 / max(1.0, x1 - x0), 1080 / max(1.0, y1 - y0))))
    return z, (x0 + x1) / 2, (y0 + y1) / 2


_FIT = {}   # the shot's params and target while expand() runs, for 「装下」


def _frame(size, tgt):
    if size == "装下":
        return _fit(_FIT.get("params", {}), _FIT.get("to"))
    """A size on a target -> (z, x, y). A full shot (or no target) is the whole picture."""
    ratio = SIZES.get(size)
    if ratio is None or tgt is None:
        return 1.0, 960.0, 540.0
    x, y, h = tgt
    if h is None:   # a point: frame it as if a figure of ordinary size stood there, centred on the point
        h, fy = H_CHIBI, y
    else:
        fy = y - h * FOCUS.get(size, 0.6)
    z = max(1.0, min(Z_MAX, 1080 / (h * ratio)))
    return z, x, fy


def _clamp(z, x, y):
    return z, min(1920 - 960 / z, max(960 / z, x)), min(1080 - 540 / z, max(540 / z, y))


def _size_of(z):
    """The nearest named size for a zoom (used by 推 / 拉 without a size: one step tighter / to the full shot)."""
    best, d = "全景", abs(z - 1)
    for name in ("中景", "近景", "特写"):
        zz = 1080 / (H_CHIBI * SIZES[name])
        if abs(z - zz) < d:
            best, d = name, abs(z - zz)
    return best


def expand(cam, params, start=None):
    """[camera] with moves -> keys (+ shakeAt). Returns (camera, notes).
    start = (z, x, y) where the shot before ended, for a straight cut inside the same place: the shot picks up the
    framing there (a size given at the start of the shot overrides it). This is how a scene gets back to a wide
    shot by pulling out (拉) instead of jumping back with a cut."""
    notes = []
    cat = catalog().get("move", {})
    moves = flatten(cam.get("moves") or [], notes)
    out = {k: v for k, v in cam.items() if k not in ("moves", "zoom", "pan")}
    z, x, y, r = (float(start[0]), float(start[1]), float(start[2]), 0.0) if start else (1.0, 960.0, 540.0, 0.0)
    size, target = _size_of(z), None
    keys = [{"at": 0.0, "z": round(z, 4), "x": round(x, 1), "y": round(y, 1)}]
    cur = 0.0
    first = True

    rkeys = [{"at": 0.0, "r": 0.0}]   # the tilt is its own track, so 倾斜 can run while 推 runs

    def key(at, ease=None):
        """A framing key. Moves on the framing track run one after another: one that starts before the last key
        starts there instead."""
        zz, xx, yy = _clamp(z, x, y)
        at = max(keys[-1]["at"], min(1.0, max(0.0, at)))
        k = {"at": round(at, 4), "z": round(zz, 4), "x": round(xx, 1), "y": round(yy, 1)}
        if ease and ease != "smooth":
            k["ease"] = ease
        if abs(keys[-1]["at"] - k["at"]) < 1e-4 and len(keys) > 1:   # same time: an instant framing replaces it
            keys[-1] = k
        elif abs(keys[-1]["at"] - k["at"]) < 1e-4:
            keys[0] = {**k, "at": 0.0}
        else:
            keys.append(k)

    def rkey(at, ease=None):
        at = max(rkeys[-1]["at"], min(1.0, max(0.0, at)))
        k = {"at": round(at, 4), "r": round(r, 2)}
        if ease and ease != "smooth":
            k["ease"] = ease
        rkeys.append(k)

    for e in moves:
        name = e["move"]
        spec = cat.get(name)
        if spec is None:
            notes.append(f"运镜库里没有「{name}」（library/camera.toml）")
            continue
        if str(spec.get("d2", "")).startswith("no"):
            how = str(spec["d2"])[3:].lstrip("：: ")
            notes.append(f"「{name}」平面画风做不了{('（' + how + '）') if how else ''}：用 3D 模板或 Seedance")
            continue
        at = float(e.get("at", cur))
        ln = float(e.get("len", spec.get("len", 1.0 - at)))
        end = float(e.get("end", min(1.0, at + ln)))
        if "to" in e:
            target = e["to"]
        fit = name == "装下" or e.get("size") == "装下"
        _FIT.update(params=params, to=target)
        tgt = _target(target, params, end, notes) if target is not None and not fit else None
        if fit:
            tgt = (960.0, 540.0, None)   # 「装下」 works out its own box (_fit); this only keeps the move going
        ease = e.get("ease", spec.get("ease"))
        kind = spec.get("kind")
        if kind == "framing":
            size = name
            z, x, y = _frame(size, tgt)
            if first and at <= 0.001:
                keys[0] = {"at": 0.0, **dict(zip(("z", "x", "y"), map(lambda v: round(v, 4), _clamp(z, x, y))))}
            else:
                key(at, "snap")   # a framing in the middle of a shot: a jump (like a cut)
            cur = at
        elif name == "定":
            key(end)
            cur = end
        elif name == "呼吸":
            key(at)
            z *= 1.03
            x += 12
            key(end, "linear")
            cur = end
        elif name in ("推", "快推"):
            key(at)
            nxt = e.get("size") or spec.get("size") or TIGHTER[min(len(TIGHTER) - 1, TIGHTER.index(_size_of(z)) + 1)]
            size = nxt
            if tgt:
                z, x, y = _frame(size, tgt)
            else:   # no target: tighten on the picture's current centre
                z = max(z, min(Z_MAX, 1080 / (H_CHIBI * SIZES[size])))
            key(end, ease)
            cur = end
        elif name in ("拉", "快拉"):
            key(at)
            size = e.get("size") or spec.get("size") or "全景"
            z, x, y = _frame(size, tgt)
            key(end, ease)
            cur = end
        elif name in ("移", "摇", "甩"):
            key(at)
            if tgt:
                zz, x, y = _frame(size, tgt) if size not in ("全景", "远景") else (z, tgt[0], tgt[1] - (tgt[2] or 0) * 0.5)
                z = max(z, zz) if size not in ("全景", "远景") else max(z, 1.25)   # room to move: a full shot cannot pan
            else:
                notes.append(f"「{name}」要写目标：{name}→人物名")
            key(end, ease)
            cur = end
        elif name == "跟":
            if not tgt:
                notes.append("「跟」要写目标人物：跟→人物名")
                continue
            if z < 1.2:
                z = 1.4
            key(at)
            n = max(2, int((end - at) / 0.1))
            for i in range(1, n + 1):
                t = at + (end - at) * i / n
                p = _target(target, params, t, [])
                if p:
                    _, x, y = _frame(size if size not in ("全景", "远景") else "中景", p)
                key(t, "linear")
            cur = end
        elif name in ("升", "降"):
            if z < 1.25:
                z = 1.25
            key(at)
            y += -220 if name == "升" else 220
            if name == "降":   # start high, land here: jump up first
                y0 = y - 440
                keys[-1]["y"] = round(_clamp(z, x, y0)[2], 1)
            key(end, ease)
            cur = end
        elif name == "倾斜":
            rkey(at)
            r = float(e.get("r", spec.get("r", 8)))
            rkey(end, ease)
        elif name == "回正":
            rkey(at)
            r = 0.0
            rkey(end, ease)
        elif name == "震":
            out["shakeAt"] = round(at, 3)
        elif name == "平视":
            pass
        else:
            notes.append(f"「{name}」还没有平面画风的做法")
        first = False
    if keys[-1]["at"] < 1:
        key(1.0, "linear")
    out["keys"] = keys
    if len(rkeys) > 1:
        out["rkeys"] = rkeys
    return out, notes


NO_3D = {"拉焦"}   # no depth of field in the 3D scenes yet


def plan3d(cam):
    """[camera] moves -> the plan a 3D scene's camera runs (render/src/three/kit.tsx planner): combos expanded,
    every step timed. Returns (plan, notes). Targets: [camera] anchors = {name = [x, y, z, height]} name points;
    中 左 右 上 下 are around where the scene's own camera looks; [x, y, z] is a point."""
    notes = []
    cat = catalog().get("move", {})
    steps, cur = [], 0.0
    plan = {}
    for e in flatten(cam.get("moves") or [], notes):
        name = e["move"]
        spec = cat.get(name)
        if spec is None:
            notes.append(f"运镜库里没有「{name}」（library/camera.toml）")
            continue
        if name in NO_3D:
            notes.append(f"「{name}」3D 场景还做不了")
            continue
        at = float(e.get("at", cur))
        if name == "震":
            plan["shakeAt"] = round(at, 3)
            continue
        kind = spec.get("kind")
        if kind == "framing" or (kind == "angle" and "len" not in e and "end" not in e):
            end = at   # a size or an angle given on its own is where the camera is, not a move
        else:
            ln = float(e.get("len", spec.get("len", 1.0 - at)))
            end = float(e.get("end", min(1.0, at + ln)))
        st = {"move": name, "kind": kind, "at": round(at, 4), "end": round(max(at, end), 4)}
        for k in ("to", "size", "r"):
            if k in e:
                st[k] = e[k]
        ease = e.get("ease", spec.get("ease"))
        if ease:
            st["ease"] = ease
        if name == "倾斜" and "r" not in st and "r" in spec:
            st["r"] = spec["r"]
        steps.append(st)
        if name not in ("倾斜", "回正"):
            cur = st["end"]
    plan["steps"] = steps
    for k in ("anchors", "ground", "box"):
        if k in cam:
            plan[k] = cam[k]
    return plan, notes


def check():
    """The catalog: every move has the fields the docs need, and every combo uses moves that exist."""
    cat, errs = catalog(), []
    moves = cat.get("move", {})
    for name, m in moves.items():
        for k in ("kind", "en", "feel", "use", "d2", "d3", "seedance"):
            if k not in m:
                errs.append(f"move.{name}: 缺 {k}")
        if m.get("kind") not in ("framing", "move", "angle"):
            errs.append(f"move.{name}: kind 只能是 framing / move / angle")
        if m.get("ease") and m["ease"] not in ("smooth", "linear", "in", "out", "snap", "whip"):
            errs.append(f"move.{name}: ease 不认识：{m['ease']}")
    for name, c in cat.get("combo", {}).items():
        for k in ("feel", "use", "moves"):
            if k not in c:
                errs.append(f"combo.{name}: 缺 {k}")
        for e in c.get("moves", []):
            if parse(e)["move"] not in moves:
                errs.append(f"combo.{name}: 没有这个运镜：{e}")
    return errs


if __name__ == "__main__":
    import sys
    if "--check" in sys.argv:
        errs = check()
        print("\n".join(errs) if errs else f"✓ 运镜 {len(catalog().get('move', {}))} 个，组合 {len(catalog().get('combo', {}))} 个")
        sys.exit(1 if errs else 0)
    print(__doc__)
