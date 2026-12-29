"""特效库 (effects library): the catalogs in library/effects/*.toml, checked against the renderer.

    python3 studio/pipeline/fxlib.py --check   # catalogs and renderer list the same names; every example is valid
    python3 studio/pipeline/fxlib.py --doc     # rewrite library/effects/README.md (中文 + English) from the catalogs
    python3 studio/pipeline/fxlib.py --list    # one line per entry

Three kinds, each one catalog and one place in the renderer:
    transitions  transition = "iris"                       library/effects/transitions.toml  render/src/fx/transitions.tsx
    overlays     [[overlays]] type = "quote"               library/effects/overlays.toml     render/src/overlays.tsx + fx/texts.tsx
    looks        look = ["paper", {kind = "spotlight"}]    library/effects/looks.toml        render/src/fx/looks.tsx
and the 火柴人 vocabulary (bg, props, poses, faces, costumes, accessories, little fx) of `template = "stick"` shots:
                 [params] bg / props / actors / fx / flyers    library/effects/stick.toml        render/src/stick.tsx (STICK_*)

build.py calls check_shot() for every shot file, so a misspelt name or a bad parameter stops the build with a hint
instead of silently doing nothing.
"""
import difflib
import re
import sys
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LIB = ROOT / "library" / "effects"
SRC = ROOT / "studio" / "render" / "src"
NAMED_COLORS = {"green", "red", "gold", "blue", "ink", "purple"}

KINDS = {
    "transitions": {"file": "transitions.toml", "zh": "转场", "en": "Transitions", "key": "kind",
                    "common": {"len": {"type": "number", "min": 1, "max": 90, "zh": "时长（帧，30 帧 = 1 秒），不写用默认", "en": "Length in frames (30 = 1 s)"}}},
    "overlays": {"file": "overlays.toml", "zh": "画面文字", "en": "On-screen text", "key": "type",
                 "common": {"at": {"type": "number", "min": 0, "max": 1, "zh": "什么时候出现（镜头的几分之几）", "en": "When it appears (fraction of the shot)"},
                            "until": {"type": "number", "min": 0, "max": 1, "zh": "什么时候消失（不写 = 到镜头结束）", "en": "When it goes (default: end of shot)"},
                            "hit": {"type": "enum", "values": ["none", "soft", "hard"], "default": "none",
                                    "zh": "重击（fx/hit.tsx）：hard = 白闪 + 震屏 + 冲击波光环 + 背景压暗 + 火星 + 重击声，一集只给最关键的 5–8 处；soft = 收敛版（压下来 + 小光环 + 轻压暗），牌匾、名片用",
                                    "en": "Hit (fx/hit.tsx): hard = flash, shake, shockwave ring, dimmed picture, sparks and a slam sound, for the 5–8 key words of an episode; soft = the landing, a small ring and a light dim"}}},
    "looks": {"file": "looks.toml", "zh": "背景氛围", "en": "Looks", "key": "kind",
              "common": {"at": {"type": "number", "min": 0, "max": 1, "zh": "什么时候淡入（镜头的几分之几）", "en": "When it fades in (fraction of the shot)"}}},
}


@lru_cache(None)
def catalog(kind):
    return tomllib.loads((LIB / KINDS[kind]["file"]).read_text(encoding="utf-8"))


def transitions():
    return catalog("transitions")


def clear():
    catalog.cache_clear()
    stick.cache_clear()


def kind(tr):
    """'iris' / {kind = 'iris', ...} / None -> 'iris' / 'cut'."""
    if not tr:
        return "cut"
    return tr if isinstance(tr, str) else tr.get("kind", "cut")


def tr_len(tr):
    """How many frames a shot's transition takes (its own len, or the catalog default; a cut takes none)."""
    if isinstance(tr, dict) and tr.get("len") is not None:
        return int(tr["len"])
    return int(transitions().get(kind(tr), {}).get("len", 0) or 0)


def needs_prev(tr):
    return bool(transitions().get(kind(tr), {}).get("prev"))


def _near(name, pool):
    m = difflib.get_close_matches(str(name), list(pool), n=3, cutoff=0.4)
    return f"（是不是 {' / '.join(m)}？）" if m else ""


def _check_value(label, p, v, d):
    alts = d.get("type", "").split("|")
    if v is False and "false" in alts:
        return []
    if "number" in alts:
        if isinstance(v, bool) or not isinstance(v, (int, float)):
            return [f"{label} 的 {p} 要是数字"]
        if "min" in d and v < d["min"] or "max" in d and v > d["max"]:
            return [f"{label} 的 {p} = {v} 超出范围 {d.get('min', '')}–{d.get('max', '')}"]
    elif "enum" in alts and v not in d["values"]:
        return [f"{label} 的 {p} 只能是 {' / '.join(d['values'])}"]
    elif "text" in alts and not isinstance(v, str):
        return [f"{label} 的 {p} 要是文字"]
    elif "bool" in alts and not isinstance(v, bool):
        return [f"{label} 的 {p} 要是 true 或 false"]
    elif "list" in alts and not isinstance(v, list):
        return [f"{label} 的 {p} 要是列表 [...]"]
    elif "color" in alts and not (isinstance(v, str) and (re.fullmatch(r"#[0-9a-fA-F]{3,8}", v) or v in NAMED_COLORS)):
        return [f"{label} 的 {p} 要是颜色，例如 \"#c8332b\"" + (" 或 false" if "false" in alts else "")]
    return []


def check_item(k, value):
    """Problems with one transition / overlay / look value, in Chinese (empty = fine)."""
    cfg = KINDS[k]
    cat = catalog(k)
    key = cfg["key"]
    if isinstance(value, str) and k != "overlays":
        value = {key: value}
    if not isinstance(value, dict):
        return [f"{cfg['zh']}要写成名字或 {{{key} = ...}}，不是 {value!r}"]
    n = value.get(key)
    if n not in cat:
        return [f"没有这个{cfg['zh']}：{n}{_near(n, cat)}；全部见 library/effects/README.md"]
    label = f"{cfg['zh']} {n}"
    spec = {**cfg["common"], **cat[n].get("params", {})}
    errs = [f"{label} 缺参数 {p}（{d['zh']}）" for p, d in spec.items() if d.get("required") and p not in value]
    for p, v in value.items():
        if p == key:
            continue
        if p not in spec:
            errs.append(f"{label} 没有参数 {p}{_near(p, spec)}")
            continue
        errs += _check_value(label, p, v, spec[p])
    return errs


# ---- 火柴人 vocabulary ----
STICK = {"bg": ("背景", "STICK_BG"), "prop": ("道具", "STICK_PROPS"), "pose": ("姿势", "STICK_POSES"), "face": ("表情", "STICK_FACES"),
         "look": ("服饰", "STICK_LOOKS"), "acc": ("配饰", "STICK_ACC"), "fx": ("小特效", "STICK_FX")}


@lru_cache(None)
def stick():
    return tomllib.loads((LIB / "stick.toml").read_text(encoding="utf-8"))


def _stick_name(cat, v, where):
    names = stick()[cat]
    if v in names:
        return []
    return [f"火柴人{STICK[cat][0]}没有 {v!r}{_near(v, names)}（{where}）；全部见 library/effects/README.md"]


def check_stick(p):
    """Names in a 火柴人 shot's [params] that the engine does not draw (it would silently skip them)."""
    errs = []
    if "bg" in p:
        errs += _stick_name("bg", p["bg"], "bg")
    for x in p.get("props", []):
        errs += _stick_name("prop", x.get("kind"), "props")
    for x in p.get("fx", []):
        errs += _stick_name("fx", x.get("kind"), "fx")
    for x in p.get("flyers", []):
        errs += _stick_name("prop", x.get("kind"), "flyers")
    for a in p.get("actors", []):
        who = a.get("name") or a.get("asset") or "actor"
        if a.get("look") and not _carded(a):   # (a card's looks are the card's own names: cards.py checks them)
            errs += _stick_name("look", a["look"], f"{who} 的 look")
        for c in a.get("acc", []):
            errs += _stick_name("acc", c, f"{who} 的 acc")
        errs += _looks_like(a, who)
        for ac in a.get("acts", []):
            if "pose" in ac:
                errs += _stick_name("pose", ac["pose"], f"{who} 的 pose")
            if "face" in ac:
                errs += _stick_name("face", ac["face"], f"{who} 的 face")
            if ac.get("hold"):
                errs += _stick_name("prop", ac["hold"], f"{who} 的 hold")
    return errs


# 2026-12-22: a soldier's mother was drawn with a beard (acc "old" is an old man's beard). Who a character is (sex, age)
# must show in the look; checked from the name, since that is all a shot says about who they are
FEMALE_WORDS = ("母", "妻", "女", "妇", "婆", "娘", "嫂", "姐", "妹", "皇后", "王后", "太后", "夫人", "公主")
MALE_ONLY_ACC = ("beard",)


RULES_OFF = set()   # check rules the project's genres switched off (build.plan sets it; ids in library/checks.toml)


def _carded(a):
    if a.get("costume"):
        return True
    if not a.get("asset"):
        return False
    import assets
    return bool((assets.load()["assets"].get(assets.find(a["asset"])) or {}).get("card"))


def _looks_like(a, who):
    if a.get("costume"):
        return []
    if "造型对身份" in RULES_OFF:
        return []
    look, acc, name = a.get("look"), a.get("acc", []), a.get("name") or ""
    errs = []
    if look == "woman":
        errs += [f"{who} 是女性造型（look = woman），却加了 acc = \"{c}\"（胡子）：删掉它；老年女性用 \"old\"，画成白发" for c in acc if c in MALE_ONLY_ACC]
    elif not a.get("asset") and any(w in name for w in FEMALE_WORDS):
        errs.append(f"{who} 听名字是女性，造型却是 look = \"{look or 'stick'}\"：改成 look = \"woman\"（老年加 acc = [\"old\"] 画白发）")
    return errs


def check_transition(tr):
    return [] if tr is None else check_item("transitions", tr)


def check_shot(s):
    """Every problem in one shot file's transition, [[overlays]] and look."""
    errs = check_transition(s.get("transition"))
    for o in s.get("overlays", []):
        errs += check_item("overlays", o)
    look = s.get("look")
    for x in (look if isinstance(look, list) else [look] if look else []):
        errs += check_item("looks", x)
    if s.get("template") == "stick":
        errs += check_stick(s.get("params", {}))
    if s.get("template") == "code":
        errs += _code_fits(s.get("params", {}))
    return errs


CODE_MAX_LINES, CODE_MAX_COLS = 14, 44   # what the code block shows at a readable size (render/src/code.tsx)


def _code_fits(p):
    """2026-12-25: code on screen must be readable: at most 14 lines, 44 characters a line (tech.md)."""
    if "代码太长" in RULES_OFF:
        return []
    lines = p.get("lines") or []
    errs = []
    if len(lines) > CODE_MAX_LINES:
        errs.append(f"代码 {len(lines)} 行，一屏最多 {CODE_MAX_LINES} 行：省掉的部分写成「// ...」，完整代码放进事实表")
    long = [i + 1 for i, l in enumerate(lines) if len(str(l)) > CODE_MAX_COLS]
    if long:
        errs.append(f"代码第 {'、'.join(map(str, long))} 行超过 {CODE_MAX_COLS} 个字符：拆行或缩短变量名")
    return errs


# ---- the renderer's registries ----

def _keys(path, name):
    """Keys of `export const NAME ... = {a: A, b: B, ...X};` written on one line."""
    src = (SRC / path).read_text(encoding="utf-8")
    m = re.search(rf"export const {name}\b[^\n]*?= \{{(.*)\}};", src)
    return {re.sub(r"['\"]", "", x.split(":")[0].strip()) for x in m.group(1).split(",") if ":" in x} if m else set()


def renderer_names(k):
    if k == "transitions":
        src = (SRC / "fx" / "transitions.tsx").read_text(encoding="utf-8")
        body = src[src.index("export const TRANSITIONS"):]
        return {n: (int(ln), pr == "true") for n, ln, pr in re.findall(r"^  '?([a-z][a-z-]*)'?: \{len: (\d+), prev: (true|false)", body, re.M)}
    if k == "overlays":
        return {n: None for n in _keys("overlays.tsx", "OVERLAYS") | _keys("fx/texts.tsx", "TEXTS") | _keys("fx/maps.tsx", "MAPS")}
    return {n: None for n in _keys("fx/looks.tsx", "LOOKS")}


def examples(k, e):
    d = tomllib.loads(e.get("example", ""))
    if k == "transitions":
        return [d["transition"]] if "transition" in d else []
    if k == "overlays":
        return d.get("overlays", [])
    return d.get("look", [])


def check():
    ok = True

    def bad(msg):
        nonlocal ok
        print("✘ " + msg)
        ok = False
    for k, cfg in KINDS.items():
        cat, ts = catalog(k), renderer_names(k)
        for n in sorted(set(ts) - set(cat)):
            bad(f"{cfg['zh']}：渲染器有、目录里没有：{n}（在 library/effects/{cfg['file']} 补一条）")
        for n in sorted(set(cat) - set(ts)):
            bad(f"{cfg['zh']}：目录里有、渲染器没有：{n}")
        for n, e in cat.items():
            need = ("zh", "en", "what_zh", "what_en", "use_zh", "use_en", "example") + (("len", "prev") if k == "transitions" else ())
            for f in need:
                if f not in e:
                    bad(f"{cfg['zh']} {n} 缺字段 {f}")
            if k == "transitions" and n in ts and ts[n] != (e.get("len"), e.get("prev")):
                bad(f"转场 {n}：渲染器 len/prev = {ts[n]}，目录写的是 {(e.get('len'), e.get('prev'))}")
            exs = examples(k, e)
            if not exs:
                bad(f"{cfg['zh']} {n} 的 example 里没有用法")
            for x in exs:
                for msg in check_item(k, x):
                    bad(f"{cfg['zh']} {n} 的 example 不对：{msg}")
        print(f"{'✓' if ok else '·'} {cfg['zh']} {len(cat)} 个")
    src = (SRC / "stick.tsx").read_text(encoding="utf-8")
    for cat, (zh, const) in STICK.items():
        m = re.search(rf"export const {const} = \[(.*)\];", src)
        ts = set(re.findall(r"'([^']+)'", m.group(1))) if m else set()
        cc = set(stick().get(cat, {}))
        for n in sorted(ts - cc):
            bad(f"火柴人{zh}：引擎有、目录里没有：{n}（在 library/effects/stick.toml [{cat}] 补一条）")
        for n in sorted(cc - ts):
            bad(f"火柴人{zh}：目录里有、引擎没有：{n}")
        for n, e in stick().get(cat, {}).items():
            if "zh" not in e or "en" not in e:
                bad(f"火柴人{zh} {n} 缺 zh / en")
    print(f"{'✓' if ok else '·'} 火柴人词汇 {sum(len(stick()[c]) for c in STICK)} 个")
    return ok


def preview_path(k, n):
    return LIB / "previews" / (f"{n}.png" if k == "transitions" else f"{k}/{n}.png")


def doc():
    E = {"low": "低 low", "mid": "中 mid", "high": "高 high"}
    out = ["# 特效库 · Effects library", "",
           "> 由 `studio/pipeline/fxlib.py --doc` 从 `transitions.toml`、`overlays.toml`、`looks.toml` 生成，不要手改。",
           "> Generated by `studio/pipeline/fxlib.py --doc` from the three catalogs; do not edit by hand.", "",
           "镜头文件（`shots/*.toml`）里用名字加参数调用，不用写代码 · Shots use these by name and parameters, no code:", "",
           "```toml",
           'transition = {kind = "iris", x = 1180, y = 420}         # 转场（这一镜开头）· transition (start of this shot)',
           'look = ["paper", {kind = "spotlight", x = 560, y = 700}]  # 背景氛围 · looks', "",
           "[[overlays]]                                              # 画面文字 · on-screen text", 'type = "tag"', 'text = "天命"', "at = 0.3", "```", "",
           "- 坐标是画面像素：横屏 1920×1080 · Coordinates are frame pixels (1920×1080).",
           "- `at` / `until` 是镜头的几分之几（0–1）· `at` / `until` are fractions of the shot (0–1).",
           "- 名字或参数写错，构建会停下并提示 · A wrong name or parameter stops the build with a hint.",
           "- 画面文字不重复字幕 · On-screen text never repeats the subtitle.", ""]
    for k, cfg in KINDS.items():
        out.append(f"- {cfg['zh']} · {cfg['en']}：{len(catalog(k))} 个（`{cfg['file']}`）")
    out.append("")
    for k, cfg in KINDS.items():
        cat = catalog(k)
        out += [f"# {cfg['zh']} · {cfg['en']}", ""]
        if k == "transitions":
            out += ["转场在**写它的那个镜头的开头**播放；「带前镜」= 过渡中能看到上一镜（定格在最后一帧），构建时自动接上。",
                    "A transition plays at the **start of the shot it is written in**; \"prev\" = the previous shot shows during it (frozen on its last frame).", "",
                    "| 名字 name | 中文 | English | 能量 energy | 带前镜 prev | 默认帧 len |", "|---|---|---|---|---|---|"]
            out += [f"| `{n}` | {e['zh']} | {e['en']} | {E.get(e.get('energy'), '')} | {'✓' if e['prev'] else ''} | {e['len']} |" for n, e in cat.items()]
        else:
            out += ["| 名字 name | 中文 | English | 何时用 |", "|---|---|---|---|"]
            out += [f"| `{n}` | {e['zh']} | {e['en']} | {e['use_zh']} |" for n, e in cat.items()]
        out += ["", "每个都还可以加 · Every one also takes: " + ", ".join(f"`{p}` ({d['zh']})" for p, d in cfg["common"].items()), ""]
        for n, e in cat.items():
            img = preview_path(k, n)
            out += [f"## `{n}` — {e['zh']} · {e['en']}", ""] + ([f"![{n}]({img.relative_to(LIB).as_posix()})", ""] if img.exists() else []) + [
                f"- **画面**：{e['what_zh']}", f"- **What**: {e['what_en']}",
                f"- **何时用**：{e['use_zh']}", f"- **Use**: {e['use_en']}"]
            if e.get("avoid_zh"):
                out += [f"- **别用于**：{e['avoid_zh']}", f"- **Avoid**: {e['avoid_en']}"]
            ps = e.get("params", {})
            if ps:
                out += ["", "| 参数 param | 类型 type | 默认 default | 说明 | Meaning |", "|---|---|---|---|---|"]
                for p, d in ps.items():
                    t = d.get("type", "") + (f" ({' / '.join(d['values'])})" if "values" in d else "") + (f" {d.get('min', '')}–{d.get('max', '')}" if "min" in d or "max" in d else "") + (" **必填 required**" if d.get("required") else "")
                    out.append(f"| `{p}` | {t} | {d.get('default', '')} | {d['zh']} | {d['en']} |")
            out += ["", "```toml", e["example"].strip(), "```", "", f"<sub>来源 source: {e.get('source', '')}</sub>", ""]
    out += ["# 火柴人词汇 · 火柴人 vocabulary", "",
            "`template = \"stick\"` 镜头的 `[params]` 里能用的名字（写错构建会停下）· Names a 火柴人 shot may use in `[params]` (a wrong one stops the build).", "",
            "```toml", "[params]", "q = true", 'bg = "palace"', 'props = [{kind = "throne", x = 960, y = 860}, {kind = "banner", text = "周", x = 1500, y = 860, at = 0.3}]',
            'actors = [{name = "姬发", look = "zhuhou", acc = ["cape"], x = 700, acts = [{at = 0, pose = "stand", face = "plain"}, {at = 0.4, pose = "cheer", face = "happy", to = 1100, move = 0.3}]}]',
            'fx = [{at = 0.4, kind = "bang", x = 1100, y = 600}]', 'flyers = [{kind = "star", from = [300, 200], to = [1100, 500], at = 0.2, len = 0.3}]', "```", "",
            "- 时间（at until len move）是镜头的几分之几；地面线 y = 860 · Times are fractions of the shot; the ground is y = 860.",
            "- 镜头开关 · switches: `q = true` Q版大头 · `bounce` 0–1.5 动作弹性（默认 1）· `twos = true` 一拍二 · `tags = false` 不显示名牌 · `figure = \"cover\"` 封面风小人", ""]
    where = {"bg": "bg = \"…\"", "prop": "props = [{kind, x, y, s?, at?, until?, dir?, …}]（hold ✓ = 能拿在手里、能当 flyers）", "pose": "acts = [{at, pose}]",
             "face": "acts = [{at, face}]", "look": "actors = [{look}]", "acc": "actors = [{acc = [...]}]", "fx": "fx = [{at, kind, x, y, s?, len?}]"}
    for cat, (zh, _) in STICK.items():
        items = stick()[cat]
        img = LIB / "previews" / "stick" / f"{cat}.png"
        out += [f"## {zh} · {cat}", "", f"`{where[cat]}`", ""] + ([f"![{cat}]({img.relative_to(LIB).as_posix()})", ""] if img.exists() else [])
        cols = cat == "prop"
        out += ["| 名字 name | 中文 | English | 说明 note |" + (" 参数 params | hold |" if cols else ""), "|---|---|---|---|" + ("---|---|" if cols else "")]
        for n, e in items.items():
            note = " · ".join(x for x in (e.get("note_zh"), e.get("note_en")) if x)
            row = f"| `{n}` | {e['zh']} | {e['en']} | {note} |"
            if cols:
                row += " " + ", ".join(f"`{k}` {v}" for k, v in e.get("params", {}).items()) + f" | {'✓' if e.get('hold') else ''} |"
            out.append(row)
        out.append("")
    (LIB / "README.md").write_text("\n".join(out), encoding="utf-8")
    print(f"✓ 写好 {LIB / 'README.md'}")


if __name__ == "__main__":
    a = sys.argv[1:]
    if "--check" in a:
        ok = check()
        if "--doc" in a:
            doc()
        sys.exit(0 if ok else 1)
    elif "--doc" in a:
        doc()
    elif "--list" in a:
        for k, cfg in KINDS.items():
            print(f"── {cfg['zh']} {cfg['en']}")
            for n, e in catalog(k).items():
                print(f"  {n:10} {e['zh']:8} {e['en']}")
    else:
        print(__doc__)
