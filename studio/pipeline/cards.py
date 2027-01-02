"""Character cards, costumes, faces, places: names in a shot -> plain data for the renderer (templates actor and army3d).

    place = "战国·军营"                                   library/places.toml
    actors / leaders = [{asset = "<id or name>", look = "战场", acts = [{do = "stand", face = "怒"}]}]
    actors / armies  = [{costume = "战国·士兵甲"}]        library/costumes.toml, nobody in particular

A character card is the "card" field of a 角色 in the asset library (workspace/library/assets/assets.json):
    {"mark": "#8e2b2b",                                   the person's own colour, in every outfit
     "build": {"h": 1.06, "w": 1.08},                     height and width, 1 = average
     "face": {"brow": 7, "beard": "short", "scar": true, "hair": "#2a2228", "jaw": 1.1, ...},   what never changes (wardrobe.tsx Look)
     "manner": {"lean": -3, "pace": 0.9, "swing": 0.8},   how they stand and walk
     "looks": {"战场": {"costume": "warring-general"}, "晚年": {"costume": "...", "face": {"hair": "#d8d4cc"}}}}
A shot says who, which look, what they do and feel; it cannot change the face, the build or the colour: that is what keeps
a person the same in every shot, in 2D and in 3D. previews() draws the gallery pictures. render(ids) draws the card's sheet, to be confirmed (定稿) in 资产.
"""
import colorsys
import hashlib
import json
import math
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import assets as A  # noqa: E402
from paths import NODE, PUBLIC_LIBRARY, RENDER, node_env  # noqa: E402

try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

STYLE = "actor"
TEMPLATES = ("actor", "army3d", "floodcity3d", "jinyang3d")
MEN = {"floodcity3d": "战国·士兵甲", "jinyang3d": "战国·士兵甲"}   # scenes with soldiers of their own: what they wear (params.men = another costume)
MOODS = {"plain": "平静", "fierce": "怒", "happy": "喜", "sad": "哀", "scared": "惧"}
STYLE_INFO = {"name": "会演戏的小人（引擎画，不花钱）", "engine": "actor", "figure": "", "scene": ""}
PREVIEWS = PUBLIC_LIBRARY / "previews"   # pictures for the picker: costumes/<id>.jpg, places/<id>.jpg, _index.json (what they were drawn from)
TONE = ("face", "act", "grin", "blush", "sat", "light", "sky")   # what a tone sets, and a scene or shot may fine-tune
DRILL = ("lunge", "block", "guard", "shoot")   # what a body of soldiers does as one
LEG = 0.86   # metres to a leg length (Army.tsx)
ON_OFF = {"mount": 2.4, "dismount": 2.4, "fall": 1.6}   # gets on, gets off, is thrown off: at least so many seconds
HORSE = ("walk", "trot", "gallop", "rear", *ON_OFF)   # what the horse does (horse.ts); without it what goes with the speed
COATS = ("bay", "chestnut", "black", "white", "dun", "grey")
HEAD = ("nod", "shake", "down", "up", "left", "right")   # the head on its own (Army.tsx HEADS)
HELD = ("sit", "fall-off", "wall-fall", "kneel", "think", "lie-down", "fall", "collapse", "face-plant", "slip", "slam", "smash")   # written again in the next act: they stay so, they do not sit down twice
FIXED = ("_look", "_costume", "_wide", "scarf", "skin", "color")


def lib(name):
    return tomllib.loads((PUBLIC_LIBRARY / f"{name}.toml").read_text(encoding="utf-8"))


def pick(table, name, what):
    """An entry by id or by its Chinese / English name."""
    if name in table:
        return name, table[name]
    for k, v in table.items():
        if name in (v.get("zh"), v.get("en")):
            return k, v
    raise RuntimeError(f"没有这个{what}：{name}（有：{'、'.join(v.get('zh', k) for k, v in table.items())}）")


def costume(name, mark=None):
    cid, c = pick(lib("costumes"), name, "服饰")
    m = mark or c["mark"]

    def fill(v):
        return m if v == "@mark" else {k: fill(x) for k, x in v.items()} if isinstance(v, dict) else v
    return cid, {k: fill(v) for k, v in c.items() if k not in ("zh", "en", "era", "occasion", "mark", "source", "guess")}


def tone(t):
    """tone = "喜庆" or {name = "喜庆", face = 0.7} -> the numbers the renderer plays the scene by (library/tones.toml)."""
    over = dict(t) if isinstance(t, dict) else {"name": t}
    v = pick(lib("tones"), over.pop("name", "平实"), "调子")[1]
    bad = [k for k in over if k not in TONE]
    if bad:
        raise RuntimeError(f"调子里没有这一项：{'、'.join(bad)}（可以细调：{'、'.join(TONE)}）")
    return {k: over.get(k, v[k]) for k in TONE}


def feelings(acts):
    F = lib("faces")
    out = []
    for a in acts or []:
        if isinstance(a.get("face"), str):
            v = pick(F, a["face"], "表情")[1]
            a = {**a, "face": {k: x for k, x in v.items() if k != "zh"}}
        out.append(a)
    return out


def dress(x, db, notes, seen, key):
    """One person (or one army) of a shot, with card, costume and faces filled in."""
    x = dict(x)
    if isinstance(x.get("face"), str):
        x["face"] = {k: v for k, v in pick(lib("faces"), x["face"], "表情")[1].items() if k != "zh"}
    if "acts" in x:
        x["acts"] = feelings(x["acts"])
    who = x.pop("asset", None)
    look = x.pop("look", None)
    if not who:
        if x.get("costume"):
            x["_cid"], x["_costume"] = costume(x.pop("costume"), x.get("color"))
        return x
    aid = A.find(who)
    a = db.get(aid) or {}
    card = a.get("card")
    if not card:
        raise RuntimeError(f"「{who}」没有角色卡（资产库里这个角色缺 card）")
    name = a["name"]
    st = A.state(aid, STYLE)
    if st != "final":
        notes.append(f"角色卡{'还没有定稿图' if st == 'missing' else '未定稿'}：{name}")
    changed = [k for k in FIXED if k in x] + (["costume"] if "costume" in x else [])
    if changed:
        notes.append(f"{name} 的长相、衣服只能在角色卡上改，镜头里写的 {'、'.join(changed)} 没有用")
        for k in changed:
            x.pop(k)
    looks = card["looks"]
    look = look or next(iter(looks))
    if look not in looks:
        raise RuntimeError(f"{name} 的角色卡没有「{look}」这个造型（有：{'、'.join(looks)}）")
    L = looks[look]
    x["_cid"], x["_costume"] = costume(L["costume"], card.get("mark"))
    x["_look"] = {**card.get("face", {}), **L.get("face", {})}
    b, m = card.get("build", {}), card.get("manner", {})
    x["_wide"] = b.get("w", 1)
    x["s"] = round(x.get("s", 1) * b.get("h", 1), 3)
    x["_who"] = aid
    if card.get("badge"):
        x.setdefault("badge", card["badge"])        # (badge = false in the shot: without it)
    x["acts"] = [{**t, **({"lean": t.get("lean", 0) + m["lean"]} if m.get("lean") and t.get("do") in ("stand", "walk", "command", None) else {}),
                  **({"rate": round(t.get("rate", 1) * m["pace"], 3)} if m.get("pace") and str(t.get("do", "")).startswith("walk") else {}),
                  **({"swing": m["swing"]} if m.get("swing") and "swing" not in t and str(t.get("do", "")).startswith("walk") else {})}
                 for t in x.get("acts", [])]
    # the same scene: the same clothes from shot to shot
    if seen.get((key, aid), look) != look:
        notes.append(f"同一场戏里 {name} 换了造型：{seen[(key, aid)]} → {look}（换场景再换衣服，或者交代一下）")
    seen[(key, aid)] = look
    return x


def has_card(x, db):
    """A person of a shot who is dressed from the libraries: a character card, or a costume by name."""
    return bool(x.get("costume") or (x.get("asset") and (db.get(A.find(x["asset"])) or {}).get("card")))


def _mixed(people, db, notes):
    for i, a in enumerate(people):
        for b in people[i + 1:]:
            if db[a]["card"].get("badge") and db[a]["card"].get("badge") == db[b]["card"].get("badge"):
                continue   # the same badge: one side, dressed alike on purpose
            if close(db[a]["card"].get("mark", "#888888"), db[b]["card"].get("mark", "#888888")):
                notes.append(f"{db[a]['name']} 和 {db[b]['name']} 的标志色太接近，远看分不清")


def apply_stick(params, notes, seen, scene=""):
    """The comic figure (template stick): people with a card or a costume get the same data; their poses and faces stay the
    comic figure's own words, and everybody else in the shot is left alone (stick_cast.py)."""
    db, out = A.load()["assets"], []
    for x in params.get("actors", []):
        if has_card(x, db):
            y = dress({k: v for k, v in x.items() if k != "acts"}, db, notes, seen, scene)
            y["acts"] = x.get("acts", [])
            if "name" not in y:
                y["name"] = db[y["_who"]]["name"] if y.get("_who") else ""
            x = y
        out.append(x)
    _mixed(list(dict.fromkeys(x["_who"] for x in out if x.get("_who"))), db, notes)
    return {**params, "actors": out}


def close(c1, c2):
    """Two marks that are easy to mix up at a distance."""
    def lab(c):
        h, l, s = colorsys.rgb_to_hls(*(int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)))
        return h, l, s
    a, b = lab(c1), lab(c2)
    dh = min(abs(a[0] - b[0]), 1 - abs(a[0] - b[0]))
    return (dh < 0.07 and min(a[2], b[2]) >= 0.12 or max(a[2], b[2]) < 0.25) and abs(a[1] - b[1]) < 0.16


def moves3():
    """The 3D motions: {id: {once, arms, legs, frames, ...}} (pipeline/motions.py), read again when they were baked again."""
    f = RENDER / "src/three/army-motions.json"
    t = f.stat().st_mtime_ns
    if _MOVES.get("t") != t:
        d = json.loads(f.read_text(encoding="utf-8"))
        _MOVES.update(t=t, m=d["motions"], unit=d["unit"])
    return _MOVES["m"]


_MOVES = {}


def _at(m, secs, end):
    """Where the hips are (x, z in leg lengths) at the start of a motion, or `secs` seconds into it."""
    F = m["frames"]
    n, i = len(F), 0
    if end:
        i = int(secs * 30)
        i = min(i, n - 1) if m.get("once") else (i % (2 * n - 2) if m.get("sway") else i % n)
        i = 2 * n - 2 - i if i >= n else i
    return F[i][0] / _MOVES["unit"], F[i][2] / _MOVES["unit"]


def _go_together(act, who):
    """Unknown motions, and upper bodies on legs they do not go with: say so before the shot is drawn."""
    M = moves3()
    names = [k for k in M if not k.endswith((".a", ".b", ".c"))]
    do, arms = act.get("do") or "stand", act.get("arms")
    for k, v in (("do", do), ("arms", arms), ("gait", act.get("gait"))):
        if v and v not in M and not (k == "do" and v == "command"):
            raise RuntimeError(f"{who}：没有「{v}」这个动作（{k}）。" + ("双人动作写在 duos 里。" if v + ".a" in M else f"有：{'、'.join(names)}"))
    if act.get("prop"):
        have = re.findall(r"^  (\w+): \{how:", (RENDER / "src/three/Army.tsx").read_text(encoding="utf-8"), re.M)
        if act["prop"] not in have:
            raise RuntimeError(f"{who}：没有「{act['prop']}」这种道具。有：{'、'.join(have)}（空着手写 prop = \"\"）")
    if act.get("head") and act["head"] not in HEAD:
        raise RuntimeError(f"{who}：head 只能是 {'、'.join(HEAD)}")
    if act.get("horse") and act["horse"] not in HORSE:
        raise RuntimeError(f"{who}：horse 只能是 {'、'.join(HORSE)}")
    if act.get("gait") and not M[act["gait"]]["loop"]:
        raise RuntimeError(f"{who}：gait 只能是走法：{'、'.join(k for k in names if M[k]['loop'])}")
    if arms:
        if not M[arms].get("arms"):
            raise RuntimeError(f"{who}：「{arms}」要全身一起做，不能只给上身。能配上身的：{'、'.join(k for k in names if M[k].get('arms'))}")
        if do == "command" or not (M[do].get("legs") or M[do]["loop"]):
            raise RuntimeError(f"{who}：做「{do}」的时候上身换不成别的。能换上身的：{'、'.join(k for k in names if M[k].get('legs') or M[k]['loop'])}")


def _climbs(x, who, alone=True):
    """Stairs, ladders and horses: what goes with what. alone = a single person, not one of a duo or an army."""
    M, last, rungs = moves3(), None, 0
    A = x.get("acts") or []
    on = next((0 if a["horse"] == "mount" else 1 for a in A if a.get("horse") in ON_OFF), 1)   # 0 beside the horse, 1 in the saddle, 2 on the ground
    if x.get("mount"):
        if x["mount"] != "horse":
            raise RuntimeError(f"{who}：mount 现在只有 horse（马）")
        if x.get("coat") and x["coat"] not in COATS:
            raise RuntimeError(f"{who}：马的毛色 coat 只能是 {'、'.join(COATS)}")
    for i, a in enumerate(A):
        for h in [a["arrow"]] if isinstance(a.get("arrow"), (int, float, dict)) else a.get("arrow", []):
            at = h.get("at", .1) if isinstance(h, dict) else h
            if not isinstance(at, (int, float)) or not (-9 if i == 0 else 0) <= at < a.get("secs", 99):   # below 0 in the first act: hit before the shot began
                raise RuntimeError(f"{who}：arrow 写这一段里第几秒中箭，要小于这一段的 secs")
        if "reach" in a and (not any("shoot" in str(a.get(k)) for k in ("do", "arms")) or not 3 <= a["reach"] <= 200):
            raise RuntimeError(f"{who}：reach 是箭飞多少米落地（3 到 200），只和 shoot、shoot-high 一起写")
    if x.get("on"):
        if x["on"] != "wall" or not alone or x.get("mount"):
            raise RuntimeError(f"{who}：on 只能写 \"wall\"（一开始就站在墙头），写在 leaders 里，不能骑马")
        if not 1.5 <= x.get("up", 3.2) <= 6:
            raise RuntimeError(f"{who}：墙高 up 写 1.5 到 6 米")
    for n, a in enumerate(A):
        g, do = a.get("gait"), a.get("do") or "stand"
        if x.get("on") and g and "rise" in M.get(g, {}):
            raise RuntimeError(f"{who} 站在墙头上，不能写「{g}」")
        if do == "wall-fall" and not (n and A[n - 1].get("do") == "wall-fall"):
            if x.get("on") != "wall" or any((b.get("go") or [0, 0])[1] or b.get("do") == "wall-fall" for b in A[:n]):
                raise RuntimeError(f"{who}：「wall-fall」要先站在墙头边上（人物上写 on = \"wall\"），前面只能左右走，不能往前后走")
        elif n and A[n - 1].get("do") == "wall-fall" and do not in ("wall-fall", "get-up"):
            raise RuntimeError(f"{who} 摔在地上了：下一段写 do = \"wall-fall\" 接着躺，或者 do = \"get-up\" 爬起来")
        up = bool(g) and "rise" in M.get(g, {})
        h = a.get("horse")
        if x.get("mount") and h in ON_OFF:
            if h == "mount" and any(b.get("horse") in ON_OFF for b in A[:n]) and on in (0, 3):
                raise RuntimeError(f"{who}：一个镜头里只能上一次马；下马以后再上，另开一个镜头")
            if on != (h != "mount"):
                raise RuntimeError(f"{who}：{'已经在马上了' if on == 1 else '已经不在马上了'}，不能写 horse = \"{h}\"")
            if a.get("go") or g or do != "stand" or a.get("arms"):
                raise RuntimeError(f"{who}：上马、下马、落马自成一段，不能再写 go、gait、do、arms")
            if a.get("secs", 4) < ON_OFF[h]:
                raise RuntimeError(f"{who}：horse = \"{h}\" 至少要 {ON_OFF[h]} 秒")
            on = {"mount": 1, "dismount": 0, "fall": 2}[h]
            a["_on"] = 2 if h == "fall" else 1
        elif x.get("mount") and on != 1:
            a["_on"] = on
            if h:
                raise RuntimeError(f"{who} 不在马上，不能写 horse = \"{h}\"；先写一段 horse = \"mount\" 上马")
            if on == 2 and do == "get-up" and not (a.get("go") or g or a.get("arms")):
                on = a["_on"] = 3   # up again, where they fell
                a["_up"] = True
            elif on == 2 and (a.get("go") or g or do != "stand" or a.get("arms")):
                raise RuntimeError(f"{who} 摔在地上了：接着躺（只换 face、head），或者写 do = \"get-up\" 爬起来，再做别的")
        elif x.get("mount"):
            if g:
                raise RuntimeError(f"{who} 骑着马，不能写 gait；马怎么走写 horse = \"walk / trot / gallop\"，或者只写 go 和 move，按快慢自己选")
            if do not in ("stand", "command", "guard", "lunge") and not M[do].get("arms"):
                raise RuntimeError(f"{who} 骑着马，做不了「{do}」。能做：stand、command、guard、lunge，和 {'、'.join(k for k in M if M[k].get('arms'))}")
        elif a.get("horse"):
            raise RuntimeError(f"{who} 没有骑马（人物上写 mount = \"horse\"），不能写 horse")
        if a.get("steps") and not up:
            raise RuntimeError(f"{who}：steps 要和 gait = \"stairs-up / stairs-down / ladder\" 一起写")
        if up:
            if not alone:
                raise RuntimeError(f"{who}：上楼梯、爬梯子写在 leaders 里，一个人一个")
            if "ladder" not in M[g] and not (isinstance(a.get("steps"), int) and a["steps"] > 0):
                raise RuntimeError(f"{who}：「{g}」要写 steps = 几级（正整数）；往下走用 stairs-down")
            if a.get("go"):
                raise RuntimeError(f"{who}：「{g}」不用写 go，走多远由 steps 定，朝人面对的方向")
            if "ladder" in M[g] and (a.get("arms") or do != "stand"):
                raise RuntimeError(f"{who}：爬梯子两只手都占着，不能再写 arms 或 do")
        if do == "climb-over":
            if last != "ladder" or not alone:
                raise RuntimeError(f"{who}：「climb-over」要接在 gait = \"ladder\" 后面，写在 leaders 里")
            a["_tied"] = True
            if rungs % 2:
                a["mirror"] = True   # the other foot is up
            g = None
        elif do == "fall-off":
            if not (n and A[n - 1].get("do") == "fall-off"):   # (written again: still lies there)
                if last != "ladder" or not alone or rungs <= 0:
                    raise RuntimeError(f"{who}：「fall-off」要接在往上爬的 gait = \"ladder\" 后面，写在 leaders 里")
                a["_tied"] = True
                if rungs % 2:
                    a["mirror"] = True
            g = None
        elif n and A[n - 1].get("do") == "fall-off" and do != "get-up":
            raise RuntimeError(f"{who} 摔在地上了：下一段写 do = \"fall-off\" 接着躺，或者 do = \"get-up\" 爬起来")
        elif last == "ladder" and g != "ladder":
            raise RuntimeError(f"{who}：人还在梯子上，下一段只能继续写 gait = \"ladder\"（不写 steps 就是停在上面），或者 do = \"climb-over\" 翻过墙头、do = \"fall-off\" 摔下来；要做别的，另开一个镜头")
        rungs = rungs + a.get("steps", 0) if g == "ladder" else 0
        last = g


def _abreast(a, k, g, way, secs):
    """People who walk as one (arm in arm, one carries the other): what the k-th of them does. Every second one looks the other way (turn + 180), so for them the
    way there is the other way round."""
    s = -1 if k % 2 else 1
    x = {"do": "stand", "gait": f"{a['do']}.{'abc'[k]}", "_pace": [s * v for v in way], "secs": secs}
    if any(g):
        x.update(go=[s * v for v in g], move=a.get("move", secs))
    return x


def _trio(d):
    """Three people with a stretcher: the one who lies on it, the bearer in front, the bearer behind."""
    M, who, way = moves3(), d["who"], [0, 1]
    A, one = [[], [], []], lambda v, k: v[k] if isinstance(v, list) else v
    does = [a.get("do") for a in d.get("acts", [])]
    for n, a in enumerate(d.get("acts", [])):
        if not isinstance(a.get("do"), str) or a["do"] + ".c" not in M:
            raise RuntimeError(f"三个人的 duos 只能做：{'、'.join(k[:-2] for k in M if k.endswith('.c'))}")
        g = a.get("go") or [0, 0]
        if a["do"] != "stretcher":   # up or down
            was, nxt = (does[n - 1] if n else None), (does[n + 1] if n + 1 < len(does) else None)
            if any(g):
                raise RuntimeError(f"「{a['do']}」在原地做，不写 go")
            if a["do"] == "stretcher-load" and (was is not None or nxt not in (None, "stretcher-up")):
                raise RuntimeError("「stretcher-load」放在第一段，后面只能接 stretcher-up")
            if a["do"] == "stretcher-up" and (was not in (None, "stretcher-load") or nxt not in (None, "stretcher")):
                raise RuntimeError("「stretcher-up」放在第一段或者 stretcher-load 后面，后面只能接 stretcher")
            if a["do"] == "stretcher-down" and (was not in (None, "stretcher") or nxt is not None):
                raise RuntimeError("「stretcher-down」放在最后一段，前面只能是 stretcher")
            for k in range(3):
                A[k].append({**{f: one(a[f], k) for f in ("face", "head") if a.get(f) and one(a[f], k)}, "do": f"{a['do']}.{'abc'[k]}", "_tied": True, "secs": a.get("secs", 4)})
            continue
        if any(g) and {"stretcher-up", "stretcher-down"} & set(does) and (g[0] or g[1] < 0):
            raise RuntimeError("有抬起、放下担架的镜头，go 只能写 [0, 几米]；要往别处走，用 turn 转整组人")
        way = g if any(g) else way
        if n and d["acts"][n - 1].get("go") and any(g):
            raise RuntimeError(f"「{a['do']}」走完以后只能停在原地；要接着走，把两段合成一段")
        for k in range(3):
            A[k].append({**{f: one(a[f], k) for f in ("face", "head") if a.get(f) and one(a[f], k)}, **({"prop": a["prop"]} if "prop" in a else {}), **_abreast(a, k, g, way, a.get("secs", 4))})
    base = {k: v for k, v in d.items() if k not in ("who", "acts")}
    return [{**base, **w, "turn": base.get("turn", 0) + 180 * k, "acts": A[k]} for k, w in enumerate(who)]


def _held(a, last):
    """The same posture as in the act before (sits, and now weeps): how long it has lasted already (_since), else None."""
    if last and a.get("do") in HELD and last.get("do") == a["do"] and not a.get("form") and not a.get("go"):
        return round(last.get("_since", 0) + last.get("secs", 4) * last.get("speed", 1), 2)


def _stand(acts):
    """Where a fall or a rise leaves somebody, there the next act goes on (_base, leg lengths)."""
    M, out, b = moves3(), [], None
    for a in acts:
        a = dict(a)
        if a.get("form"):
            b = None
        since = _held(a, out[-1] if out else None)
        if since:
            out.append({**a, "_since": since, **({"_base": out[-1]["_base"]} if "_base" in out[-1] else {})})
            continue
        if b and "_base" not in a:
            a["_base"] = b
        m = M.get(a.get("do") or "stand")
        if m and m.get("once") and not a.get("arms"):
            e = _at(m, a.get("secs", 4) * a.get("speed", 1), True)
            o = a.get("_base", [0, 0])
            b = [round(o[0] + e[0] * (-1 if a.get("mirror") else 1), 2), round(o[1] + e[1], 2)]
        out.append(a)
    return out


def _stool(acts, k):
    """Where the first (k = 0) or second person of a duo has to stand to sit down on the stool of the next motion for two; None = anywhere."""
    M, sits = moves3(), None
    for a in acts:
        do = a.get("do", "stand")
        if isinstance(do, str) and do + ".a" in M:
            seat = M[f"{do}.{('ba' if a.get('swap') else 'ab')[k]}"].get("seat")
            return [seat[0] - sits[0], seat[2] - sits[2]] if sits and seat else None
        m = M.get(do[k] if isinstance(do, list) else do) or {}
        if sits and not m.get("seat"):   # up again in between
            return None
        sits = sits or m.get("seat")


def _duo(d, i):
    """A duo -> two leaders who play together."""
    M, who = moves3(), d.get("who") or []
    if len(who) == 3:
        return _trio(d)
    if len(who) != 2:
        raise RuntimeError("duos 里的 who 要写两个人（抬担架写三个：躺着的、前面抬的、后面抬的）")
    three = [a["do"] for a in d.get("acts", []) if isinstance(a.get("do"), str) and a["do"] + ".c" in M]
    if three:
        raise RuntimeError(f"「{three[0]}」要三个人：who = [躺着的, 前面抬的, 后面抬的]")
    two = lambda v, k: v[k] if isinstance(v, list) else v
    each = lambda v, k: v[k] if isinstance(v[0], list) else v   # go = [x, z] for both, [[x, z], [x, z]] for each   # noqa: E731
    gone, way = [False, False], [0, 1]
    A, first = [[], []], next((a for a in d.get("acts", []) if isinstance(a.get("do"), str) and a["do"] + ".a" in M and not M[a["do"] + ".a"]["loop"]), None)
    start = [list(_at(M[f"{first['do']}.{s}"], 0, False)) if first else [0, -0.75] for s in "ab"]
    at = [list(x) for x in start]
    for n, a in enumerate(d.get("acts", [])):
        pair = isinstance(a.get("do"), str) and a["do"] + ".a" in M
        arm = pair and M[a["do"] + ".a"]["loop"]
        was, nxt = (d["acts"][n - 1].get("do") if n else None), (d["acts"][n + 1].get("do") if n + 1 < len(d["acts"]) else None)
        if a.get("do") == "piggyback-up" and nxt not in (None, "piggyback", "piggyback-down"):
            raise RuntimeError("「piggyback-up」以后人在背上，下一段只能写 piggyback（背着走、停着）或 piggyback-down（放下）")
        if a.get("do") == "piggyback-down" and was not in (None, "piggyback", "piggyback-up"):
            raise RuntimeError("「piggyback-down」要接在 piggyback 后面（或者放在第一段）")
        if a.get("do") == "piggyback" and was and was not in ("piggyback", "piggyback-up"):
            raise RuntimeError("「piggyback」前面先写一段 piggyback-up 把人背上，或者从 piggyback 开始这个镜头")
        if a.get("do") in ("piggyback-up", "piggyback-down") and a.get("swap"):
            raise RuntimeError("背人不能写 swap，把 who 里两个人换个位置")
        if pair and any(gone):
            raise RuntimeError(f"双人动作「{a['do']}」前面有人走开了，两个人接不上；另开一个镜头，或者先演完再走开")
        since = [None if pair else _held({"do": two(a.get("do", "stand"), k)}, A[k][-1] if A[k] else None) for k in (0, 1)]
        ab = "ba" if a.get("swap") else "ab"   # swap = true: the second one plays the first part
        want = [_at(M[f"{a['do']}.{s}"], 0, False) if pair else at[k] for k, s in enumerate(ab)]
        for k in (0, 1):   # who sits down, and still sits in what they do together next: on the same stool, and standing before it until then
            spot = None if pair or since[k] else _stool(d["acts"][n:], k)
            want[k] = spot or want[k]
        if a.get("gap") and not pair:   # so many metres between the two; who has to stay where they are stays, the other one makes room
            g = a["gap"] / LEG
            k = 0 if since[0] or want[0] != at[0] else 1 if since[1] or want[1] != at[1] else None
            if k is None:
                want = [[0, -g / 2], [0, -g / 2]]
            else:
                want[1 - k] = [-want[k][0], -(want[k][1] + g)]
        if not n:
            at = [list(x) for x in want]   # the first act: they stand there already
        far = max(((want[k][0] - at[k][0]) ** 2 + (want[k][1] - at[k][1]) ** 2) ** 0.5 for k in (0, 1)) if n else 0
        step = round(max(0.4, far / 1.3), 2) if far > 0.12 else 0
        for k, s in enumerate(ab):
            x = {**a, **{f: two(a[f], k) for f in ("face", "arms", "head", "size", "mirror", "speed", "gait", "move", "prop") if f in a}, **({"go": each(a["go"], k)} if a.get("go") else {}), "do": f"{a['do']}.{s}" if pair else two(a.get("do", "stand"), k)}
            if pair and a.get("mirror"):
                raise RuntimeError("双人动作不能 mirror（两个人会错开），把 duos 的 turn 加 180 就行")
            secs, m = a.get("secs", 4), M.get(x["do"])
            if m and m.get("tied"):
                x["_tied"] = True
            for f in [f for f in ("arms", "head", "gait", "face") if x.get(f) == ""] + (["go"] if x.get("go") == [0, 0] else []):
                x.pop(f)   # "" or [0, 0]: nothing for this one
            if not x.get("go"):
                x.pop("move", None)
            if arm:   # side by side, one step for both; seen from the second one the way there is the other way round
                g = a.get("go") or [0, 0]
                f = [g[0], g[1]] if any(g) else way   # stopped: they still look where they were going
                if k:
                    way = f
                x.pop("go", None)
                x.update(_abreast(a, k, g, f, secs), gait=f"{a['do']}.{s}")
                if any(g):
                    if n + 1 < len(d["acts"]) and d["acts"][n + 1].get("do") != a["do"] + "-down" and not (d["acts"][n + 1].get("do") == a["do"] and not d["acts"][n + 1].get("go")):
                        raise RuntimeError(f"「{a['do']}」走完以后只能停在原地（再写一段不带 go 的 {a['do']}）；要做别的，另开一个镜头")
                A[k].append(x)
                continue
            gone[k] = gone[k] or bool(x.get("go"))
            if pair:
                e = _at(m, max(0, secs - step) * x.get("speed", 1), True)
                at[k] = list(e)
            elif since[k]:
                x.update(_since=since[k], **({"_base": A[k][-1]["_base"]} if "_base" in A[k][-1] else {}))
            else:
                at[k] = list(want[k])
                x["_base"] = [round(v, 2) for v in at[k]]
                if m and m.get("once"):
                    e = _at(m, max(0, secs - step) * x.get("speed", 1), True)
                    at[k] = [at[k][0] + e[0], at[k][1] + e[1]]
            if step:
                x["_step"] = step
                if m and m.get("seat") and A[k] and (M.get(A[k][-1]["do"]) or {}).get("seat"):
                    x["_stay"] = True   # sits already, and waits for the other one to come
            A[k].append(x)
    base = {k: v for k, v in d.items() if k not in ("who", "acts")}
    return [{**base, **w, "turn": base.get("turn", 0) + 180 * k, "acts": A[k]} for k, w in enumerate(who)]


def _acting(p):
    """duos -> leaders; what everybody does is something that can be done."""
    out = dict(p)
    if out.get("duos"):
        out["leaders"] = [*out.get("leaders", []), *(x for i, d in enumerate(out.pop("duos")) for x in _duo(d, i))]
        if not out.get("armies"):
            out.setdefault("n", 0)   # two people, not two people and an army
    if out.get("leaders") and not any(k in out for k in ("armies", "n", "acts", "costume", "color", "form")):
        out["n"] = 0   # nobody said a word about an army: then there is none
    if out.get("acts") and not out.get("armies"):
        for a in out["acts"]:
            _go_together(a, "acts")
        out["acts"] = _stand(out["acts"])
    for k in ("armies", "leaders"):
        L = []
        for x in out.get(k) or []:
            if x.get("acts"):
                x = {**x, "acts": [dict(a) for a in x["acts"]]}
            for a in x.get("acts", []):
                if not str(a.get("do", "")).endswith((".a", ".b", ".c")) and not a.get("_pace"):
                    _go_together(a, x.get("asset") or x.get("costume") or k)
            _climbs(x, x.get("asset") or x.get("costume") or k, k == "leaders" and not any("_base" in a for a in x.get("acts", [])))
            L.append({**x, "acts": _stand(x["acts"])} if x.get("acts") and not any("_base" in a or str(a.get("do", "")).endswith((".a", ".b", ".c")) for a in x["acts"]) else x)
        if L:
            out[k] = L
    return out


# what stands in a room (render/src/three/Places.tsx): half its width, half its depth, how far its middle is from the back wall
SOLID = {"desk": (0.95, 0.34, 2.05, "书案"), "map-table": (1.15, 0.62, 2.75, "地图案"), "dais": (0.85, 0.28, 2.85, "台上的案"), "couch": (1.1, 0.5, 0.85, "榻")}


def _inside(p, notes):
    """In a room or a street: nobody walks through the back or side wall, nobody stops inside a table or a stall."""
    pl, L = p["_place"], p.get("leaders") or []
    three, at = pl.get("three", []), []
    for x in L:
        a, gx, gz = math.radians(x.get("turn", 0)), 0, 0
        way = [(0, 0)]
        for c in x.get("acts", []):
            if c.get("go"):
                gx, gz = gx + c["go"][0], gz + c["go"][1]
                way.append((gx, gz))
        at.append((x.get("asset") or x.get("costume") or "", [(x.get("x", 0) + u * math.cos(a) + v * math.sin(a), x.get("z", 0) - u * math.sin(a) + v * math.cos(a)) for u, v in way]))
    if not at:
        return
    first, seen = [w[0] for _, w in at], set()

    def say(n, what):
        if (n, what) not in seen:
            seen.add((n, what))
            notes.append(f"布景「{pl.get('zh')}」：{n} {what}")
    if pl.get("room"):
        w, d, _ = pl["room"]
        hw, back = max(w / 2, max(abs(x) for x, _ in first) + 1.4), -max(d * 0.6, 1.2 - min(z for _, z in first))
        for n, way in at:
            for x, z in way:
                if abs(x) > hw - 0.3 or z < back + 0.3:
                    say(n, f"走到墙外去了（{x:.1f}, {z:.1f}）：左右到 ±{hw - 0.3:.1f}，往里到 {back + 0.3:.1f}；要出门就往镜头这边走（z 往大）")
                for k in three:
                    if k in SOLID and abs(x) < SOLID[k][0] and abs(z - back - SOLID[k][2]) < SOLID[k][1]:
                        say(n, f"站进{SOLID[k][3]}里了（{x:.1f}, {z:.1f}）：它在 x ±{SOLID[k][0]}、z {back + SOLID[k][2] - SOLID[k][1]:.1f} 到 {back + SOLID[k][2] + SOLID[k][1]:.1f}")
    elif "stalls" in three:
        lane = max(3.4, 1.4 - min(z for _, z in first))
        for n, way in at:
            for x, z in way:
                if z < -lane + 0.3:
                    say(n, f"走进摊子里了（{x:.1f}, {z:.1f}）：往里到 {-lane + 0.3:.1f}")
    elif "lanes" in three:
        edge = -max(4.8, 2.4 - min(z for _, z in first)) + 1.6
        for n, way in at:
            for x, z in way:
                if z < edge:
                    say(n, f"走进路边的沟里了（{x:.1f}, {z:.1f}）：往里到 {edge:.1f}")


THINGS = {"stove", "tree", "bed", "cart", "chest", "tally", "notice", "desk", "jars", "water", "mound", "glow", "badge"}   # render/src/three/Items.tsx


def apply(params, template, notes, seen, scene=""):
    """Names -> data. `seen` is kept by the caller through the episode; `scene` = the script's scene id of the shot."""
    if template not in TEMPLATES:
        return params
    p = dict(params)
    if template in MEN:   # "%mark": the renderer puts in the colour of each side
        p["_men"] = {"costume": costume(p.pop("men", MEN[template]), "%mark")[1], "tone": tone(p.pop("tone", "平实")),
                     "faces": {k: {a: b for a, b in pick(lib("faces"), v, "表情")[1].items() if a != "zh"} for k, v in MOODS.items()}}
        if template == "floodcity3d" and p.get("view") == "inside":   # the people in the street
            p["_folk"] = {**p["_men"], "costume": costume("战国·平民", "%mark")[1]}
        return p
    if p.get("place"):
        p["_place"] = {k: v for k, v in pick(lib("places"), p["place"], "布景")[1].items() if k not in ("en", "era", "source", "guess")}
        if template == "army3d" and not p["_place"].get("three"):
            notes.append(f"布景「{p['_place'].get('zh')}」还没有三维的样子，这里只会是空地")
    if template == "army3d":
        for x in p.get("things") or []:
            if x.get("kind") not in THINGS:
                raise RuntimeError(f"things：没有「{x.get('kind')}」这种东西。有：{'、'.join(sorted(THINGS))}")
        for x in p.get("armies") or [p]:
            late = [a["do"] for a in x.get("acts", []) if a.get("wave") and a.get("do") in DRILL]
            if late:
                notes.append(f"队列动作「{late[0]}」写了 wave：士兵会一排比一排晚，不是一起动。要整齐就去掉 wave")
        p = _acting(p)
        if p.get("_place"):
            _inside(p, notes)
        if p.get("tone"):
            p["_tone"] = tone(p.pop("tone"))
        if p.pop("heads", "real") == "big":
            p["_big"] = True
    db = A.load()["assets"]
    for k in ("actors", "armies", "leaders"):
        if p.get(k):
            p[k] = [dress(x, db, notes, seen, (scene, params.get("place"))) for x in p[k]]   # (elsewhere they may have changed)
    if template == "actor" and not p.get("actors") and (p.get("asset") or p.get("costume")):
        p = dress(p, db, notes, seen, scene)
    elif template == "army3d" and not p.get("armies") and p.get("costume"):
        p["_cid"], p["_costume"] = costume(p.pop("costume"), p.get("color"))
    people = list(dict.fromkeys(x["_who"] for k in ("actors", "leaders") for x in p.get(k, []) if x.get("_who")))
    _mixed(people, db, notes)
    return p


def render(ids):
    """The sheet of each card: every look side by side with a few faces, the same person in 3D, and as the comic figure."""
    from PIL import Image
    d = A.load()
    if STYLE not in d["styles"]:
        d["styles"][STYLE] = STYLE_INFO
        A.save(d)
    db = d["assets"]
    tmp = Path(tempfile.mkdtemp(prefix="cards-"))
    jobs, done = [], []
    for aid in ids:
        looks = list(db[aid]["card"]["looks"])
        faces = ["calm", "anger", "joy", "fear", "resolve", "shock"]
        full = [{"asset": aid, "look": k, "x": i * 330, "acts": [{"do": "stand", "secs": 9, "face": faces[i % 6], "gap": 330}]} for i, k in enumerate((looks * 3)[:3])]
        head = [{"asset": aid, "look": looks[0], "x": i * 150, "acts": [{"do": "stand", "secs": 9, "face": faces[i], "gap": 150, **({"turn": 1} if i == 5 else {})}]} for i in range(6)]
        for n, tpl, par in (("full", "actor", {"mood": "dawn", "actors": full, "zoom": [1.75, 1.75], "rise": 200}),
                            ("head", "actor", {"mood": "dawn", "actors": head, "zoom": [2.0, 2.0], "rise": 330}),
                            ("three", "army3d", {"sky": "dawn", "n": 0, "leaders": [{"asset": aid, "look": k, "x": (i - (len(looks) - 1) / 2) * 1.5, "acts": [{"do": "stand", "secs": 9}]} for i, k in enumerate(looks)],
                                                 "cams": [{"t": 0, "pos": [0.9, 1.5, 4.6], "look": [0, 0.95, 0], "fov": 34}, {"t": 1, "pos": [0.9, 1.5, 4.6], "look": [0, 0.95, 0], "fov": 34}]})):
            spec = {"id": f"card-{aid}-{n}", "template": tpl, "dur": 60, "transition": "cut", "camera": {}, "overlays": [], "params": apply(par, tpl, [], {})}
            jobs.append({"id": f"{aid}-{n}", "out": str(tmp / f"{aid}-{n}.png"), "at": 0.8, "scale": 0.5, "spec": spec})
        comic = [{"asset": aid, "look": looks[i % len(looks)], "x": 330 + i * 420, "y": 1010, "s": 1.35, "tag": False, **({"dir": -1} if i == 3 else {}),
                  "acts": [{"at": 0, "pose": q, "face": f}]} for i, (q, f) in enumerate((("stand", "plain"), ("cheer", "happy"), ("angry", "angry"), ("point", "shock")))]
        par = apply_stick({"bg": "white", "palette": "vivid", "figure": "cover", "actors": comic}, [], {})
        jobs.append({"id": f"{aid}-comic", "out": str(tmp / f"{aid}-comic.png"), "at": 0.8, "scale": 1,
                     "spec": {"id": f"card-{aid}-comic", "template": "stick", "dur": 60, "transition": "cut", "camera": {}, "overlays": [], "params": par}})
    (tmp / "jobs.json").write_text(json.dumps(jobs, ensure_ascii=False), encoding="utf-8")
    subprocess.run([NODE, "scripts/render-shots.mjs", str(tmp / "jobs.json"), "--stills"], cwd=RENDER, env=node_env(), check=True, stdout=subprocess.DEVNULL)
    for aid in ids:
        W = Image.new("RGB", (1920, 1680), (18, 18, 24))
        W.paste(Image.open(tmp / f"{aid}-comic.png").convert("RGB").crop((0, 440, 1920, 1040)), (0, 1080))
        for i, n in enumerate(("full", "three", "head")):
            im = Image.open(tmp / f"{aid}-{n}.png").convert("RGB")
            W.paste(im if n != "head" else im.resize((1920, 1080)).crop((0, 250, 1920, 790)), ((i % 2) * 960, (i // 2) * 540))
        out = A.adir(aid, STYLE)
        out.mkdir(parents=True, exist_ok=True)
        W.save(out / "sheet.png")
        m = A.meta(aid, STYLE)
        info = {"engine": "render/src/wardrobe.tsx", "card": db[aid]["card"], "t": time.strftime("%Y-%m-%d %H:%M:%S")}
        if m.get("final") and (m.get("images", {}).get("sheet.png") or {}).get("card") != db[aid]["card"]:
            m["final"], m["by"] = False, None   # the card changed: confirm again
        m["images"] = {"sheet.png": info}
        A._meta_save(aid, STYLE, m)
        done.append(aid)
    return done


def _stamp(kind, k):
    v = lib(kind)[k]
    return hashlib.sha1((json.dumps(v, ensure_ascii=False, sort_keys=True) + ("3d" if v.get("three") else "")).encode()).hexdigest()[:12]


def _portrait(k):
    """A place for the gallery: in 3D as the shots show it, two people of the time in it for the size of things."""
    v = lib("places")[k]
    era = (v.get("era") or "").split()
    who = [c for c, x in lib("costumes").items() if x["era"] in era][:2] or ["warring-commoner"]
    who = (who * 2)[:2]
    if not v.get("three"):
        return "actor", {"place": k, "zoom": [1, 1], "actors": [{"costume": who[0], "acts": [{"do": "stand", "secs": 9}]}]}
    room = v.get("room")
    pos, look, fov, z = ([1.3, 1.9, room[1] * 0.4 + 1.2], [0, room[2] * 0.33, -2.5], 52, -0.6) if room else ([2.6, 2.2, 8.5], [0, 2.1, -3], 46, 0.4)
    cam = {"pos": pos, "look": look, "fov": fov}
    return "army3d", {"place": k, "leaders": [{"costume": c, "x": s * 0.8, "z": z, "turn": -s * 50, "acts": [{"do": "stand", "secs": 9}]} for c, s in zip(who, (-1, 1))],
                      "cams": [{"t": 0, **cam}, {"t": 1, **cam}]}


def previews(every=False):
    """A picture of each costume and place for the workbench's gallery; only the new and changed ones unless `every`."""
    from PIL import Image
    idx = PREVIEWS / "_index.json"
    have = json.loads(idx.read_text()) if idx.exists() else {}
    todo = [(kind, k) for kind in ("costumes", "places") for k in lib(kind) if every or have.get(f"{kind}/{k}") != _stamp(kind, k) or not (PREVIEWS / kind / f"{k}.jpg").exists()]
    if not todo:
        return []
    tmp, jobs = Path(tempfile.mkdtemp(prefix="previews-")), []
    for kind, k in todo:
        tpl = "actor"
        if kind == "costumes":
            par = {"mood": "day", "zoom": [2.1, 2.1], "rise": 205, "lead": 0, "actors": [{"costume": k, "acts": [{"do": "stand", "secs": 9}]}]}
        else:
            tpl, par = _portrait(k)
        jobs.append({"id": f"{kind}-{k}", "out": str(tmp / f"{kind}-{k}.png"), "at": 0.5, "scale": 0.5,
                     "spec": {"id": f"pv-{k}", "template": tpl, "dur": 60, "transition": "cut", "camera": {}, "overlays": [], "params": apply(par, tpl, [], {})}})
    (tmp / "jobs.json").write_text(json.dumps(jobs, ensure_ascii=False), encoding="utf-8")
    subprocess.run([NODE, "scripts/render-shots.mjs", str(tmp / "jobs.json"), "--stills"], cwd=RENDER, env=node_env(), check=True, stdout=subprocess.DEVNULL)
    for kind, k in todo:
        im = Image.open(tmp / f"{kind}-{k}.png").convert("RGB")
        im = im.crop((280, 0, 680, 540)).resize((240, 324)) if kind == "costumes" else im.resize((480, 270))
        (PREVIEWS / kind).mkdir(parents=True, exist_ok=True)
        im.save(PREVIEWS / kind / f"{k}.jpg", quality=86)
        have[f"{kind}/{k}"] = _stamp(kind, k)
    idx.write_text(json.dumps(dict(sorted(have.items())), indent=1) + "\n")
    return [f"{a}/{b}" for a, b in todo]


def check():
    """The libraries themselves: every outfit complete and with its source, every place drawable."""
    bad = []
    for k in lib("costumes"):
        c = lib("costumes")[k]
        bad += [f"costumes.toml [{k}] 缺 {f}" for f in ("zh", "era", "occasion", "mark", "robe", "trim", "inner", "len", "sleeve", "pants", "boots", "hat", "source") if f not in c]
    hats = set(re.findall(r"hat\.kind === '(\w+)'", (RENDER / "src/wardrobe.tsx").read_text(encoding="utf-8"))) | {"knot"}
    bad += [f"costumes.toml [{k}] 没有这种帽子：{c['hat']['kind']}（有：{'、'.join(sorted(hats))}）" for k, c in lib("costumes").items() if c.get("hat", {}).get("kind") not in hats]
    src = (RENDER / "src/places.tsx").read_text(encoding="utf-8")
    kinds = set(re.findall(r"^  (\w+): \(", src, re.M))
    kinds3 = set(re.findall(r"has\('([\w-]+)'\)", (RENDER / "src/three/Place3d.tsx").read_text(encoding="utf-8") + (RENDER / "src/three/Places.tsx").read_text(encoding="utf-8")))
    for k, p in lib("places").items():
        bad += [f"places.toml [{k}] 没有这种图层：{x['kind']}" for x in p.get("layers", []) if x["kind"] not in kinds]
        bad += [f"places.toml [{k}] three 里没有：{x}" for x in p.get("three", []) if x not in kinds3]
    for k, p in lib("places").items():
        bad += [f"places.toml [{k}] 缺 {f}" for f in ("zh", "ground", "layers", "source") if f not in p]
    skies = set(re.findall(r"^  (\w+): \{top:", (RENDER / "src/three/Army.tsx").read_text(encoding="utf-8"), re.M)) | {""}
    moves = set(json.loads((RENDER / "src/three/army-motions.json").read_text())["motions"]) | {"command"}
    bad += [f"places.toml [{k}] 没有这种天色：{p['sky3']}" for k, p in lib("places").items() if p.get("sky3", "") not in skies]
    bad += [f"places.toml [{k}] room 要写 [宽, 深, 高]，还要有 hall 或 canvas" for k, p in lib("places").items() if "room" in p and (len(p["room"]) != 3 or not {"hall", "canvas"} & set(p.get("three", [])))]
    names = {v["zh"] for v in lib("faces").values()}
    for k, t in lib("tones").items():
        bad += [f"tones.toml [{k}] 缺 {f}" for f in ("zh", "en", "when", "acts", "faces", "avoid", *TONE) if f not in t]
        bad += [f"tones.toml [{k}] 没有这种天色：{t['sky']}"] if t.get("sky") not in skies else []
        bad += [f"tones.toml [{k}] 没有这个动作：{x}" for x in t.get("acts", []) if x not in moves]
        bad += [f"tones.toml [{k}] 没有这个表情：{x}" for x in t.get("faces", []) if x not in names]
    have = json.loads((PREVIEWS / "_index.json").read_text()) if (PREVIEWS / "_index.json").exists() else {}
    old = [f"{kind}/{k}" for kind in ("costumes", "places") for k in lib(kind) if have.get(f"{kind}/{k}") != _stamp(kind, k)]
    if old:
        bad.append(f"图库里这些图没画或过期了，跑 cards.py previews：{'、'.join(old)}")
    return bad


if __name__ == "__main__":
    if sys.argv[1:2] == ["check"]:
        b = check()
        print("\n".join(b) or "服饰、表情、布景库没有问题")
        sys.exit(1 if b else 0)
    if sys.argv[1:2] == ["previews"]:
        print(" ".join(previews("--all" in sys.argv)) or "图库的图都是最新的")
        sys.exit(0)
    print(" ".join(render(sys.argv[1:] or [k for k, v in A.load()["assets"].items() if v.get("card")])))
