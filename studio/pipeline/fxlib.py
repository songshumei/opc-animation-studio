"""特效库 (effects library): the catalog in library/effects/*.toml, checked against the renderer.

    python3 studio/pipeline/fxlib.py --check   # catalog and renderer (render/src/fx/transitions.tsx) list the same names
    python3 studio/pipeline/fxlib.py --doc     # rewrite library/effects/README.md (中文 + English) from the catalog
    python3 studio/pipeline/fxlib.py --list    # one line per transition

build.py calls check_transition() for every shot, so a misspelt name or a bad parameter stops the build with a hint
instead of silently becoming a straight cut.
"""
import difflib
import re
import sys
import tomllib
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LIB = ROOT / "library" / "effects"
TS = ROOT / "studio" / "render" / "src" / "fx" / "transitions.tsx"
COMMON = {"len": {"type": "number", "min": 1, "max": 90, "zh": "时长（帧，30 帧 = 1 秒），不写用默认", "en": "Length in frames (30 = 1 s); default when left out"}}


@lru_cache(None)
def transitions():
    return tomllib.loads((LIB / "transitions.toml").read_text(encoding="utf-8"))


def kind(tr):
    """'iris' / {kind = 'iris', ...} / None -> 'iris' / 'cut'."""
    if not tr:
        return "cut"
    return tr if isinstance(tr, str) else tr.get("kind", "cut")


def needs_prev(tr):
    return bool(transitions().get(kind(tr), {}).get("prev"))


def _near(name, pool):
    m = difflib.get_close_matches(name, list(pool), n=3, cutoff=0.4)
    return f"（是不是 {' / '.join(m)}？）" if m else ""


def check_transition(tr):
    """Problems with one shot's transition value, in Chinese (empty = fine)."""
    if tr is None:
        return []
    cat = transitions()
    if not isinstance(tr, (str, dict)):
        return [f"transition 要写成名字或 {{kind = ...}}，不是 {tr!r}"]
    k = kind(tr)
    if k not in cat:
        return [f"没有这个转场：{k}{_near(k, cat)}；全部见 library/effects/README.md"]
    if isinstance(tr, str):
        return []
    errs = []
    spec = {**COMMON, **cat[k].get("params", {})}
    for p, v in tr.items():
        if p == "kind":
            continue
        if p not in spec:
            errs.append(f"转场 {k} 没有参数 {p}{_near(p, spec)}")
            continue
        d = spec[p]
        t = d.get("type", "")
        if t == "number" and not isinstance(v, (int, float)):
            errs.append(f"转场 {k} 的 {p} 要是数字")
        elif t == "number":
            if "min" in d and v < d["min"] or "max" in d and v > d["max"]:
                errs.append(f"转场 {k} 的 {p} = {v} 超出范围 {d.get('min', '')}–{d.get('max', '')}")
        elif t == "enum" and v not in d["values"]:
            errs.append(f"转场 {k} 的 {p} 只能是 {' / '.join(d['values'])}")
        elif t == "text" and not isinstance(v, str):
            errs.append(f"转场 {k} 的 {p} 要是文字")
        elif t.startswith("color") and not (isinstance(v, str) and re.fullmatch(r"#[0-9a-fA-F]{3,8}", v) or (v is False and "false" in t)):
            errs.append(f"转场 {k} 的 {p} 要是颜色，例如 \"#c8332b\"")
    return errs


def renderer_names():
    src = TS.read_text(encoding="utf-8")
    body = src[src.index("export const TRANSITIONS"):]
    return {n: (int(l), pr == "true") for n, l, pr in re.findall(r"^  '?([a-z][a-z-]*)'?: \{len: (\d+), prev: (true|false)", body, re.M)}


def check():
    cat, ts = set(transitions()), renderer_names()
    ts_names = set(ts)
    ok = True
    for n in sorted(ts_names - cat):
        print(f"✘ 渲染器有、目录里没有：{n}（在 library/effects/transitions.toml 补一条）")
        ok = False
    for n in sorted(cat - ts_names):
        print(f"✘ 目录里有、渲染器没有：{n}（在 fx/transitions.tsx 实现）")
        ok = False
    for n in sorted(cat & set(ts)):
        e = transitions()[n]
        if ts[n] != (e.get("len"), e.get("prev")):
            print(f"✘ {n}：渲染器 len/prev = {ts[n]}，目录写的是 {(e.get('len'), e.get('prev'))}")
            ok = False
    for n, e in transitions().items():
        for f in ("zh", "en", "what_zh", "what_en", "use_zh", "use_en", "len", "prev", "example"):
            if f not in e:
                print(f"✘ {n} 缺字段 {f}")
                ok = False
        ex = tomllib.loads(e.get("example", ""))
        for msg in check_transition(ex.get("transition")):
            print(f"✘ {n} 的 example 不对：{msg}")
            ok = False
    if ok:
        print(f"✓ 转场 {len(cat)} 个，目录和渲染器一致")
    return ok


def doc():
    cat = transitions()
    E = {"low": ("低", "low"), "mid": ("中", "mid"), "high": ("高", "high")}
    out = ["# 特效库 · Effects library", "",
           "> 由 `studio/pipeline/fxlib.py --doc` 从 `transitions.toml` 生成，不要手改。",
           "> Generated from `transitions.toml` by `studio/pipeline/fxlib.py --doc`; do not edit by hand.", "",
           "## 怎么用 · How to use", "",
           "在镜头文件（`shots/*.toml`）里写一行 · Write one line in the shot file:", "",
           "```toml", 'transition = "iris"                              # 用默认参数 · defaults',
           'transition = {kind = "iris", x = 1180, y = 420}  # 带参数 · with parameters', "```", "",
           "- 转场在**写它的那个镜头的开头**播放 · A transition plays at the **start of the shot it is written in**.",
           "- 「带前镜」= 过渡中能看到上一个镜头（定格在最后一帧），构建时自动接上 · \"Shows previous\" = the previous shot is visible (frozen on its last frame); the build wires it up.",
           "- 坐标是画面像素：横屏 1920×1080，竖屏 1080×1920 · Coordinates are frame pixels.",
           "- 每个转场都可以加 `len`（帧数，30 帧 = 1 秒）· Every transition also takes `len` (frames, 30 = 1 s).",
           "- 名字或参数写错，构建会停下并提示 · A wrong name or parameter stops the build with a hint.", "",
           "## 一览 · Overview", "",
           "| 名字 name | 中文 | English | 能量 energy | 带前镜 prev | 默认帧 len |", "|---|---|---|---|---|---|"]
    for n, e in cat.items():
        out.append(f"| `{n}` | {e['zh']} | {e['en']} | {E.get(e.get('energy'), ('', ''))[0]} {e.get('energy', '')} | {'✓' if e['prev'] else ''} | {e['len']} |")
    out.append("")
    for n, e in cat.items():
        out += [f"## `{n}` — {e['zh']} · {e['en']}", ""] + ([f"![{n}](previews/{n}.png)", ""] if (LIB / "previews" / f"{n}.png").exists() else []) + [
                f"- **画面**：{e['what_zh']}", f"- **What**: {e['what_en']}",
                f"- **何时用**：{e['use_zh']}", f"- **Use**: {e['use_en']}"]
        if e.get("avoid_zh"):
            out += [f"- **别用于**：{e['avoid_zh']}", f"- **Avoid**: {e['avoid_en']}"]
        ps = e.get("params", {})
        if ps:
            out += ["", "| 参数 param | 类型 type | 默认 default | 说明 | Meaning |", "|---|---|---|---|---|"]
            for p, d in ps.items():
                t = d.get("type", "") + (f" ({' / '.join(d['values'])})" if "values" in d else "") + (f" {d['min']}–{d['max']}" if "min" in d else "")
                out.append(f"| `{p}` | {t} | {d.get('default', '')} | {d['zh']} | {d['en']} |")
        out += ["", "```toml", e["example"], "```", "", f"<sub>来源 source: {e.get('source', '')}</sub>", ""]
    (LIB / "README.md").write_text("\n".join(out), encoding="utf-8")
    print(f"✓ 写好 {LIB / 'README.md'}")


if __name__ == "__main__":
    a = sys.argv[1:]
    if "--check" in a:
        sys.exit(0 if check() else 1)
    elif "--doc" in a:
        doc()
    elif "--list" in a:
        for n, e in transitions().items():
            print(f"{n:10} {e['zh']:6} {e['en']:22} len={e['len']:<3} {'prev' if e['prev'] else ''}")
    else:
        print(__doc__)
