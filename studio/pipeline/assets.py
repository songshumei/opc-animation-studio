"""Global asset library: characters, scenes and props, shared by every series.

workspace/library/assets/
  assets.json                 styles, groups, and every asset's identity (name, kind, scope, look, seed, group)
  <id>/<style>/               the asset drawn in one art style:
      meta.json               {"final": bool, "by": who confirmed, "images": {file: how it was made}}
      角色: sheet.png (turnaround) + front.png side.png back.png (cut-outs) + pose-<name>.png
      场景: main.png + view-<name>.png (same place, another camera)
      道具: main.png (on white) + cut.png (cut-out)

Rules (see README.md next to assets.json):
  * one asset per real thing; the name is checked for duplicates when creating;
  * scope: "公共" (historical people, real places, artefacts, generic extras) or a project id (series-only things);
  * groups are only for tidying the list; they carry no meaning;
  * every image of an asset in a style is derived from that style's first image (edit model), never re-drawn from
    text, so the face / the place stays the same; a new style is derived from the old style's image too;
  * a shot may use an asset only in the project's art style; build.py notes anything missing or not yet final.
"""
import json
import re
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from paths import LIBRARY  # noqa: E402

ROOT_DIR = LIBRARY / "assets"
INDEX = ROOT_DIR / "assets.json"
KINDS = ["角色", "场景", "道具"]
_lock = threading.RLock()


class AssetError(Exception):
    pass


# ---------------- index ----------------

def load() -> dict:
    if not INDEX.exists():
        return {"styles": {}, "groups": [], "assets": {}}
    return json.loads(INDEX.read_text(encoding="utf-8"))


def save(d: dict):
    ROOT_DIR.mkdir(parents=True, exist_ok=True)
    INDEX.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def style_of_project(pid: str) -> str | None:
    """The project's art style id ([defaults] art_style in project.toml)."""
    import project
    return (project.load(pid).get("defaults") or {}).get("art_style") or None


def adir(aid: str, style: str) -> Path:
    return ROOT_DIR / aid / style


def meta(aid: str, style: str) -> dict:
    p = adir(aid, style) / "meta.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"final": False, "images": {}}


def _meta_save(aid, style, m):
    d = adir(aid, style)
    d.mkdir(parents=True, exist_ok=True)
    (d / "meta.json").write_text(json.dumps(m, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def images(aid: str, style: str) -> list[str]:
    """Files of an asset in one style, main image first."""
    d = adir(aid, style)
    if not d.exists():
        return []
    order = {"sheet.png": 0, "main.png": 0, "front.png": 1, "cut.png": 1, "side.png": 2, "back.png": 3}
    fs = [f.name for f in d.glob("*.png") if not f.name.startswith("_")]
    return sorted(fs, key=lambda n: (order.get(n, 5), n))


def main_image(a: dict) -> str:
    return "sheet.png" if a["kind"] == "角色" else "main.png"


def state(aid: str, style: str) -> str:
    """'final' | 'draft' (has images, not confirmed) | 'missing'."""
    a = load()["assets"].get(aid)
    if not a or not (adir(aid, style) / main_image(a)).exists():
        return "missing"
    return "final" if meta(aid, style).get("final") else "draft"


def find(name_or_id: str) -> str | None:
    """Asset id for an id or a (Chinese) name; scenes in script.toml list assets by name."""
    d = load()["assets"]
    if name_or_id in d:
        return name_or_id
    for aid, a in d.items():
        names = {a["name"], a["name"].split(" ")[0], *a.get("aliases", [])}
        if name_or_id in names:
            return aid
    return None


def _slug(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or "a"


def create(kind, name, look, scope="公共", en="", era="", group=None, seed=None, aid=None, extra=None) -> str:
    if kind not in KINDS:
        raise AssetError(f"类型只能是 {'/'.join(KINDS)}")
    name = (name or "").strip()
    if not name:
        raise AssetError("要有名称")
    with _lock:
        d = load()
        dup = find(name)
        if dup:
            raise AssetError(f"已经有「{d['assets'][dup]['name']}」（{dup}），直接用它，或换个名字")
        aid = aid or _slug(en) if (aid or en) else None
        if not aid or aid in d["assets"]:
            aid = (aid or "a") + "-" + format(int(time.time() * 1000) % 0xFFFFFF, "x")
        d["assets"][aid] = {"kind": kind, "name": name, "en": en, "era": era, "scope": scope, "group": group,
                            "look": look, "seed": seed if seed is not None else int(time.time()) % 100000}
        for k, v in (extra or {}).items():  # prompt-card fields (see update)
            if k in {"dims", "prompt", "prompt_segs", "prompt_en", "en_src", "tags", "from", "aliases"}:
                d["assets"][aid][k] = v
        save(d)
        return aid


def update(aid: str, fields: dict):
    allowed = {"name", "en", "era", "scope", "group", "look", "aliases", "note",
               # 提示词卡: generator dimensions, the final Chinese prompt (editable), what each segment was when generated
               # (to tell hand edits apart), the English prompt and the Chinese text it was made from, tags, parent card
               "dims", "prompt", "prompt_segs", "prompt_en", "en_src", "tags", "from",
               "stick",  # Q版火柴人 look (stick_cast.py)
               "card"}   # character card: face, build, colour, outfits (cards.py)
    with _lock:
        d = load()
        if aid not in d["assets"]:
            raise AssetError(f"没有资产 {aid}")
        bad = set(fields) - allowed
        if bad:
            raise AssetError("不能改：" + "、".join(bad))
        if "name" in fields:
            other = find(fields["name"])
            if other and other != aid:
                raise AssetError(f"「{fields['name']}」已经被 {other} 用了")
        if "group" in fields and fields["group"] and fields["group"] not in {g["id"] for g in d["groups"]}:
            raise AssetError("没有这个分组")
        d["assets"][aid].update(fields)
        save(d)


def set_final(aid: str, style: str, on: bool, by: str):
    with _lock:
        if state(aid, style) == "missing":
            raise AssetError("这个画风下还没有图，先生成")
        m = meta(aid, style)
        m["final"], m["by"] = bool(on), by if on else None
        _meta_save(aid, style, m)


# ---------------- groups (pure tidying, no meaning) ----------------

def group_add(name: str) -> str:
    with _lock:
        d = load()
        if any(g["name"] == name for g in d["groups"]):
            raise AssetError("已经有这个分组")
        gid = "g" + format(int(time.time() * 1000) % 0xFFFFFFF, "x")
        d["groups"].append({"id": gid, "name": name})
        save(d)
        return gid


def group_rename(gid: str, name: str):
    with _lock:
        d = load()
        for g in d["groups"]:
            if g["id"] == gid:
                g["name"] = name
                save(d)
                return
        raise AssetError("没有这个分组")


def group_delete(gid: str):
    """Assets in it become 未分组; nothing else changes."""
    with _lock:
        d = load()
        d["groups"] = [g for g in d["groups"] if g["id"] != gid]
        for a in d["assets"].values():
            if a.get("group") == gid:
                a["group"] = None
        save(d)


def group_move(gid: str, delta: int):
    with _lock:
        d = load()
        gs = d["groups"]
        i = next((k for k, g in enumerate(gs) if g["id"] == gid), None)
        if i is None:
            raise AssetError("没有这个分组")
        j = max(0, min(len(gs) - 1, i + delta))
        gs.insert(j, gs.pop(i))
        save(d)


# ---------------- making images ----------------

SHEET = ("Character turnaround reference sheet of one character. The same character drawn three times side by side, "
         "evenly spaced and not overlapping: front view, side view facing right, back view. Full body from head to feet, "
         "standing, neutral pose, identical proportions and colors in all three views, plain pure white background, "
         "no outline around the figures, no sticker border, no text.")


def _style(style: str) -> dict:
    s = load()["styles"].get(style)
    if not s:
        raise AssetError(f"没有画风 {style}")
    return s


def _source_style(aid: str, style: str) -> str | None:
    """Another style that already has this asset's main image (to keep the identity when drawing a new style)."""
    a = load()["assets"][aid]
    for st in sorted(load()["styles"], key=lambda s: state(aid, s) != "final"):
        if st != style and (adir(aid, st) / main_image(a)).exists():
            return st
    return None


def _record(aid, style, file, info):
    m = meta(aid, style)
    m["images"][file] = {**info, "t": time.strftime("%F %T")}
    m["final"] = False  # a changed asset needs a new confirmation
    _meta_save(aid, style, m)


def generate(aid: str, style: str, seed: int | None = None):
    """Draw the asset's main image in a style (and cut-outs). Keeps the identity if another style has it."""
    if (load()["styles"].get(style) or {}).get("engine") == "stick":  # drawn by the 火柴人 engine: free, local
        import stick_cast
        if not stick_cast.render([aid]):
            raise AssetError("这个角色还没写火柴人造型（assets.json 里的 stick 字段）")
        return
    from imagegen import generate as gen
    from characters import cutout, figures, largest
    from PIL import Image
    with _lock:
        d = load()
        a = d["assets"][aid]
    st = _style(style)
    out = adir(aid, style)
    out.mkdir(parents=True, exist_ok=True)
    src = _source_style(aid, style)
    seed = a["seed"] if seed is None else seed
    main = out / main_image(a)
    if a["kind"] == "角色":
        if src:
            prompt = (f"Redraw this exact character turnaround sheet (same person, same face, hair, beard, costume, colors, "
                      f"same three views in the same order) in this art style: {st['figure']} Plain pure white background, no text.")
            gen(prompt, main, model="Qwen/Qwen-Image-Edit-2509", refs=[adir(aid, src) / "sheet.png"], seed=seed)
        else:
            prompt = f"{SHEET} The character: {a.get('en') or a['name']}, {a['look']}. Art style: {st['figure']}"
            gen(prompt, main, model="Qwen/Qwen-Image", size="1664x928", seed=seed)
        views = figures(cutout(Image.open(main)))
        for f in ("front.png", "side.png", "back.png"):
            (out / f).unlink(missing_ok=True)
        for name, im in zip(["front", "side", "back"], views):
            im.save(out / f"{name}.png")
        info = {"model": "Qwen/Qwen-Image-Edit-2509" if src else "Qwen/Qwen-Image", "seed": seed, "prompt": prompt,
                **({"from_style": src} if src else {}), "views": len(views)}
    elif a["kind"] == "场景":
        if src:
            prompt = f"Redraw this exact same place (same layout, buildings, objects and camera) in this art style: {st['scene']} No people, no text."
            gen(prompt, main, model="Qwen/Qwen-Image-Edit-2509", refs=[adir(aid, src) / "main.png"], seed=seed)
        else:
            from build import split_prompt
            pos, neg = split_prompt(a["look"])
            prompt = f"{pos}\n画面里没有任何人物、没有文字。\n{st['scene']}"
            neg = "，".join(x for x in (neg, "人物，人影，文字，水印") if x)
            gen(prompt, main, model="Qwen/Qwen-Image", size="1664x928", seed=seed, negative=neg)
        info = {"model": "Qwen/Qwen-Image-Edit-2509" if src else "Qwen/Qwen-Image", "seed": seed, "prompt": prompt,
                **({"from_style": src} if src else {})}
    else:  # 道具
        if src:
            prompt = f"Redraw this exact same object in this art style: {st['figure']} Plain pure white background, no text."
            gen(prompt, main, model="Qwen/Qwen-Image-Edit-2509", refs=[adir(aid, src) / "main.png"], seed=seed)
        else:
            prompt = (f"A single object, centered, whole object visible, plain pure white background, no text: "
                      f"{a.get('en') or a['name']}, {a['look']}. Art style: {st['figure']}")
            gen(prompt, main, model="Qwen/Qwen-Image", size="1328x1328", seed=seed)
        largest(cutout(Image.open(main))).save(out / "cut.png")
        info = {"model": "Qwen/Qwen-Image-Edit-2509" if src else "Qwen/Qwen-Image", "seed": seed, "prompt": prompt}
    _record(aid, style, main.name, info)
    return images(aid, style)


def recut(aid: str, style: str):
    """Cut the figures out of the existing main image again (after the cut-out code improved). Free: no generation."""
    from characters import cutout, figures, largest
    from PIL import Image
    a = load()["assets"][aid]
    out = adir(aid, style)
    if a["kind"] == "角色":
        views = figures(cutout(Image.open(out / "sheet.png")))
        for name, im in zip(["front", "side", "back"], views):
            im.save(out / f"{name}.png")
    elif a["kind"] == "道具":
        largest(cutout(Image.open(out / "main.png"))).save(out / "cut.png")
    return images(aid, style)


def variant(aid: str, style: str, name: str, change: str):
    """A pose (角色) or another camera on the same place (场景), drawn from the main image with the edit model."""
    from imagegen import generate as gen
    from characters import cutout, largest
    from PIL import Image
    name = _slug(name)
    a = load()["assets"][aid]
    st = _style(style)
    out = adir(aid, style)
    if a["kind"] == "角色":
        ref = Image.open(out / "front.png")
        bg = Image.new("RGB", (max(ref.width + 200, 900), max(ref.height + 120, 1100)), "white")
        bg.paste(ref, ((bg.width - ref.width) // 2, (bg.height - ref.height) // 2), ref)
        refp = out / "_ref-front.png"
        bg.save(refp)
        prompt = (f"Redraw this exact same character with the identical face, hair, beard, hat, costume, colors and drawing style. "
                  f"Change only this: {change}. Single full-body figure, centered, plain pure white background, no text. {st['figure']}")
        raw = out / f"_raw-pose-{name}.png"
        gen(prompt, raw, model="Qwen/Qwen-Image-Edit-2509", refs=[refp], seed=a["seed"])
        largest(cutout(Image.open(raw))).save(out / f"pose-{name}.png")
        file = f"pose-{name}.png"
    elif a["kind"] == "场景":
        prompt = (f"The exact same place as this picture (same buildings, objects, colors, lighting and art style), seen from "
                  f"another camera: {change}. No people, no text.")
        file = f"view-{name}.png"
        gen(prompt, out / file, model="Qwen/Qwen-Image-Edit-2509", refs=[out / "main.png"], seed=a["seed"])
    else:
        raise AssetError("道具没有变体，改描述后重新生成即可")
    _record(aid, style, file, {"model": "Qwen/Qwen-Image-Edit-2509", "prompt": prompt, "change": change})
    return images(aid, style)


def delete_image(aid: str, style: str, file: str):
    if "/" in file or not file.endswith(".png"):
        raise AssetError("文件名不对")
    a = load()["assets"][aid]
    if file == main_image(a):
        raise AssetError("主图不能单独删；要换就重新生成")
    (adir(aid, style) / file).unlink(missing_ok=True)
    m = meta(aid, style)
    m["images"].pop(file, None)
    _meta_save(aid, style, m)


# ---------------- use in shots ----------------

def resolve(aid: str, style: str, file: str) -> Path | None:
    p = adir(aid, style) / file
    return p if p.exists() else None


def usage(projects_dir: Path) -> dict[str, list[dict]]:
    """asset id -> [{project, episode, shot}] for every shot that uses it (characters or [image] scene/prop)."""
    try:
        import tomllib
    except ModuleNotFoundError:   # Python 3.10
        import tomli as tomllib
    out: dict[str, list[dict]] = {}
    for f in projects_dir.glob("*/episodes/*/shots/*.toml"):
        try:
            s = tomllib.loads(f.read_text(encoding="utf-8"))
        except Exception:
            continue
        ids = {c.get("id") for c in s.get("characters", [])}
        stick = {x.get("asset") for x in (s.get("params") or {}).get("actors", [])} - {None}  # 火柴人 actors: style "stick"
        img = s.get("image") or {}
        ids |= {img.get("scene"), *[p.get("id") for p in s.get("props", [])]}
        for i in ids - {None}:
            out.setdefault(i, []).append({"project": f.parents[3].name, "episode": f.parents[1].name, "shot": f.stem})
        for i in stick:
            out.setdefault(i, []).append({"project": f.parents[3].name, "episode": f.parents[1].name, "shot": f.stem, "style": "stick"})
    return out
