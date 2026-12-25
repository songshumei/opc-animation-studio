"""Picture blocks (画面积木): library/blocks.toml lists every whole-picture template a shot may use (template = "…"):
its name, 2D/3D, the genres it suits, and whether it is common or one project's own.

A new block (particles, a chip cutaway, a code diff …) is a render component registered in studio/render/src/scenes.tsx
SCENES plus one entry in library/blocks.toml; nothing else changes. `python3 studio/pipeline/blocks.py` checks that the
two agree and that genre packs suggest only blocks that exist.
"""
import re
from pathlib import Path
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "library" / "blocks.toml"
SCENES = ROOT / "studio" / "render" / "src" / "scenes.tsx"
OVERLAYS = ROOT / "library" / "effects" / "overlays.toml"
_cat = {}


def templates() -> dict:
    """{id: entry} of the catalog, plus the stick version of every 3D block (stick<id>)."""
    key = CATALOG.stat().st_mtime if CATALOG.exists() else 0
    if key not in _cat:
        t = tomllib.loads(CATALOG.read_text(encoding="utf-8")).get("template", {}) if CATALOG.exists() else {}
        for k, v in list(t.items()):
            if v.get("dim") == "3d" and not k.startswith("stick") and f"stick{k}" not in t:
                t[f"stick{k}"] = {**v, "zh": "火柴人·" + v.get("zh", k), "en": (v.get("en", k) + ", stick"), "stick_of": k}
        _cat.clear()
        _cat[key] = t
    return _cat[key]


PARAM_TYPES = ("number", "time", "text", "enum", "bool", "list", "color")


def common3d() -> dict:
    """Parameters every 3D block takes ([common3d.params]: light, walkers, ground marks …)."""
    return tomllib.loads(CATALOG.read_text(encoding="utf-8")).get("common3d", {}).get("params", {}) if CATALOG.exists() else {}


def params(tid: str) -> dict:
    """{name: {type, default?, values?, group?, zh, en}} a shot of this block may set in [params] (3D blocks: plus common3d)."""
    v = templates().get(tid, {})
    own = dict(v.get("params", {}))
    return {**own, **{k: d for k, d in common3d().items() if k not in own}} if v.get("dim") == "3d" else own


def check_params(tid: str, vals: dict) -> list:
    """Problems with values for a block's declared parameters (unknown names are left alone)."""
    out = []
    for k, x in vals.items():
        d = params(tid).get(k)
        if d is None or x is None:
            continue
        t = d.get("type")
        if t in ("number", "time") and (isinstance(x, bool) or not isinstance(x, (int, float))):
            out.append(f"{d.get('zh', k)}（{k}）要填数字")
        elif t == "time" and not 0 <= x <= 1:
            out.append(f"{d.get('zh', k)}（{k}）是镜头里的时刻，要在 0 到 1 之间")
        elif t == "enum" and str(x) not in [str(v) for v in d.get("values", [])]:
            out.append(f"{d.get('zh', k)}（{k}）只能是 {' / '.join(map(str, d.get('values', [])))}")
        elif t == "bool" and not isinstance(x, bool):
            out.append(f"{d.get('zh', k)}（{k}）要填 true 或 false")
    return out


def label(tid: str, lang: str = "zh") -> str:
    return templates().get(tid, {}).get(lang) or tid


def registered() -> set:
    """Template ids registered in scenes.tsx SCENES (the stick versions are made there automatically)."""
    src = SCENES.read_text(encoding="utf-8")
    body = src[src.index("export const SCENES"):]
    body = body[:body.index("};")]
    return set(re.findall(r"^\s*(\w+):\s*\w+,?", body, re.M))


def check() -> list:
    out = []
    cat = {k for k, v in templates().items() if "stick_of" not in v}
    reg = registered()
    out += [f"scenes.tsx 注册了 {t}，library/blocks.toml 没有登记" for t in sorted(reg - cat)]
    out += [f"library/blocks.toml 登记了 {t}，scenes.tsx 没有注册" for t in sorted(cat - reg)]
    for k, v in templates().items():
        if v.get("dim") not in ("2d", "3d"):
            out.append(f"{k}: dim 要写 2d 或 3d")
        if v.get("scope") not in ("common", "project"):
            out.append(f"{k}: scope 要写 common 或 project")
        for n, d in params(k).items():
            if d.get("type") not in PARAM_TYPES:
                out.append(f"{k}: 参数 {n} 的 type 要写 {' / '.join(PARAM_TYPES)}")
            if d.get("type") == "enum" and not d.get("values"):
                out.append(f"{k}: 参数 {n} 是 enum，要写 values")
            if not d.get("zh"):
                out.append(f"{k}: 参数 {n} 缺 zh 说明")
    # genre packs: suggested blocks must exist (a template here, or an on-screen text type)
    import genres
    overlays = set(tomllib.loads(OVERLAYS.read_text(encoding="utf-8")).keys()) if OVERLAYS.exists() else set()
    for gid, _ in genres.available():
        for b in genres.one(gid).get("blocks", {}).get("prefer", []):
            if b not in templates() and b not in overlays:
                out.append(f"题材 {gid} 推荐的积木「{b}」不在 library/blocks.toml，也不是画面文字（以后要做的先别写进 prefer）")
    return out


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    bad = check()
    print("\n".join(bad) if bad else f"积木目录和 scenes.tsx 对得上（{len(templates())} 块，含火柴人版）")
    sys.exit(1 if bad else 0)
