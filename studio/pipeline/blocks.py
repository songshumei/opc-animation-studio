"""Picture blocks (画面积木): library/blocks/ is the block box. Each whole-picture template a shot may use (template = "…")
has a folder library/blocks/<id>/ with block.toml (name, layer, shelves, 2D/3D, genres, common or one project's own,
parameters) and preview.png. _shelves.toml lists the shelves (what a shot is for), _common3d.toml the parameters every 3D
block takes. See library/blocks/README.md.

A new block is a render component registered in studio/render/src/scenes.tsx SCENES plus its folder here; nothing else
changes. `python3 studio/pipeline/blocks.py` checks that the two agree, that every shelf exists, and that genre packs
suggest only blocks that exist.
"""
import re
from pathlib import Path
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

ROOT = Path(__file__).resolve().parents[2]
BOX = ROOT / "library" / "blocks"
SCENES = ROOT / "studio" / "render" / "src" / "scenes.tsx"
OVERLAYS = ROOT / "library" / "effects" / "overlays.toml"
LAYERS = ("scene", "part")
_cat = {}


def _files():
    return sorted(BOX.glob("*/block.toml")) if BOX.exists() else []


def _load(name):
    f = BOX / name
    return tomllib.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def templates() -> dict:
    """{id: entry} of the box, plus the stick version of every 3D block (stick<id>)."""
    fs = _files()
    key = (len(fs), max((f.stat().st_mtime for f in fs), default=0))
    if key not in _cat:
        t = {f.parent.name: tomllib.loads(f.read_text(encoding="utf-8")) for f in fs}
        for k, v in list(t.items()):
            if v.get("dim") == "3d" and not k.startswith("stick") and f"stick{k}" not in t:
                t[f"stick{k}"] = {**v, "zh": "火柴人·" + v.get("zh", k), "en": (v.get("en", k) + ", stick"), "stick_of": k}
        _cat.clear()
        _cat[key] = t
    return _cat[key]


def shelves() -> list:
    """[{id, zh, en, ask, examples}] in order (library/blocks/_shelves.toml)."""
    return _load("_shelves.toml").get("shelf", [])


def preview(tid: str):
    """The block's preview strip (a stick version shows its 3D block's), or None."""
    f = BOX / templates().get(tid, {}).get("stick_of", tid) / "preview.png"
    return f if f.exists() else None


def example(tid: str) -> str:
    """The block's example shot (library/blocks/<id>/example.toml, a stick version shows its 3D block's), or ""."""
    f = BOX / templates().get(tid, {}).get("stick_of", tid) / "example.toml"
    return f.read_text(encoding="utf-8") if f.exists() else ""


PARAM_TYPES = ("number", "time", "text", "enum", "bool", "list", "color")


def common3d() -> dict:
    """Parameters every 3D block takes (_common3d.toml: light, walkers, ground marks …)."""
    return _load("_common3d.toml").get("params", {})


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
    out += [f"scenes.tsx 注册了 {t}，积木箱没有登记（建 library/blocks/{t}/block.toml）" for t in sorted(reg - cat)]
    out += [f"积木箱登记了 {t}（library/blocks/{t}），scenes.tsx 没有注册" for t in sorted(cat - reg)]
    shelf_ids = [x.get("id") for x in shelves()]
    if len(set(shelf_ids)) != len(shelf_ids) or not all(shelf_ids):
        out.append("library/blocks/_shelves.toml：每个货架要有 id，而且不能重复")
    for k, v in templates().items():
        if "stick_of" not in v:
            if v.get("layer") not in LAYERS:
                out.append(f"{k}: layer 要写 {' / '.join(LAYERS)}")
            if not v.get("shelves"):
                out.append(f"{k}: 要写 shelves（放在哪个货架，见 library/blocks/_shelves.toml）")
            out += [f"{k}: 货架「{x}」不在 library/blocks/_shelves.toml（新货架先在那里加）" for x in v.get("shelves", []) if x not in shelf_ids]
        ex = example(k) if "stick_of" not in v else ""
        if ex:
            try:
                et = tomllib.loads(ex).get("template")
                if et != k:
                    out.append(f"{k}: example.toml 的 template 要写 \"{k}\"（现在是 {et!r}）")
            except tomllib.TOMLDecodeError as e:
                out.append(f"{k}: example.toml 读不了：{e}")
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
                out.append(f"题材 {gid} 推荐的积木「{b}」不在积木箱（library/blocks/），也不是画面文字（以后要做的先别写进 prefer）")
    return out


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    bad = check()
    print("\n".join(bad) if bad else f"积木箱和 scenes.tsx 对得上（{len(templates())} 块，含火柴人版；{len(shelves())} 个货架）")
    todo = [k for k, v in templates().items() if v.get("scope") == "common" and "stick_of" not in v and not preview(k)]
    if not bad and todo:
        print("建议：这些公共积木还没有预览图 preview.png：" + "、".join(todo))
    sys.exit(1 if bad else 0)
