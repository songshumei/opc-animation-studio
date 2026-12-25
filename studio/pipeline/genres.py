"""Genres (题材): what kind of video a project makes — history, tech, news, and later others.

A genre is a pack in library/genres/<id>/genre.toml (the repo's library; a pack of the same id in the workspace
library wins, so a workspace can add or change genres without touching the code). The engine never names a genre:
it only reads what the project's genres declare —

  [line.fields]   extra columns on each narration line (history: year, quote; news: date, source, claim)
  [defaults]      project defaults (art style, music, voice …) a new project of this genre starts from
  [writing]       which writing guides the skills read (paths inside skills/<skill>/references/<lang>/)
  [blocks]        which picture blocks (templates, overlays, props) the storyboard suggests first; never a limit
  [checks]        rules to switch off or on (script_check, shot checks), by rule id
  [workflow]      steps where the AI stops for a person, and genre steps such as a legal check

A project names one or more genres (project.toml genre = "history" or ["tech", "history"]). Several genres stack:
fields, guides, blocks and checks are joined; where two disagree the first genre named wins. No genre written means
"history" (every project before 2026-12-25 was history).
"""
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

from pathlib import Path

DEFAULT = ["history"]
DIRS = None   # where packs are looked up, first wins; None = the workspace library, then the repo's (a tool may set it)
_cache = {}


def _dirs():
    if DIRS:
        return DIRS
    try:
        from paths import LIBRARY, PUBLIC_LIBRARY
        return [LIBRARY / "genres", PUBLIC_LIBRARY / "genres"]   # workspace first: it may change a pack
    except Exception:  # noqa: BLE001  outside the studio's venv (script_check is standard library only): the repo's packs
        return [Path(__file__).resolve().parents[2] / "library" / "genres"]


def rules():
    """{rule id: {what, tool}} from library/checks.toml: every check rule a genre may switch off or on."""
    f = Path(__file__).resolve().parents[2] / "library" / "checks.toml"
    return tomllib.loads(f.read_text(encoding="utf-8")).get("rule", {}) if f.exists() else {}


def validate() -> list:
    """Problems in the genre packs: rule ids that are not in library/checks.toml, unknown field kinds."""
    known, out = rules(), []
    for gid, _ in available():
        g = one(gid)
        for k in ("off", "on"):
            out += [f"{gid}: [checks] {k} 里的「{r}」不是检查规则（library/checks.toml）" for r in g.get("checks", {}).get(k, [])
                    if r not in known and not r.startswith("缺")]
        for sec in ("line", "scene"):
            for fk, f in g.get(sec, {}).get("fields", {}).items():
                if f.get("kind", "text") not in ("year", "date", "text", "source", "enum"):
                    out.append(f"{gid}: {sec}.fields.{fk} 的 kind「{f.get('kind')}」不认识（year / date / text / source / enum）")
    return out


def available():
    """[(id, name)] of every genre pack, in the order of their `order` key."""
    seen = {}
    for d in _dirs():
        for f in sorted(d.glob("*/genre.toml")) if d.exists() else []:
            if f.parent.name not in seen:
                seen[f.parent.name] = one(f.parent.name)
    return [(g["id"], g.get("name", g["id"])) for g in sorted(seen.values(), key=lambda g: (g.get("order", 99), g["id"]))]


def one(gid: str) -> dict:
    """One genre pack as written (empty dict when there is no such pack)."""
    for d in _dirs():
        f = d / gid / "genre.toml"
        if f.exists():
            key = (str(f), f.stat().st_mtime)
            if key not in _cache:
                g = tomllib.loads(f.read_text(encoding="utf-8"))
                g.setdefault("id", gid)
                _cache[key] = g
            return _cache[key]
    return {}


def ids(value) -> list:
    """project.toml genre (a string, a list or nothing) -> list of known genre ids, never empty."""
    v = [value] if isinstance(value, str) else list(value or [])
    known = [g for g in v if one(g)]
    return known or list(DEFAULT)


def merged(value) -> dict:
    """The project's genres stacked into one: the first genre named wins where two disagree."""
    gs = [one(g) for g in ids(value)]
    out = {"ids": [g["id"] for g in gs], "name": " + ".join(g.get("name", g["id"]) for g in gs),
           "fields": {}, "scene_fields": {}, "defaults": {}, "writing": {}, "blocks": {"prefer": []}, "checks": {"off": [], "on": []},
           "workflow": {}}
    for g in reversed(gs):   # later genres first, so the first one named overwrites
        out["fields"].update(g.get("line", {}).get("fields", {}))
        out["scene_fields"].update(g.get("scene", {}).get("fields", {}))
        out["defaults"].update(g.get("defaults", {}))
        out["workflow"].update(g.get("workflow", {}))
        for k, v in g.get("writing", {}).items():
            out["writing"][k] = list(dict.fromkeys([*(v if isinstance(v, list) else [v]), *out["writing"].get(k, [])]))
    for g in gs:   # lists: joined in the order the genres are named
        out["blocks"]["prefer"] += [b for b in g.get("blocks", {}).get("prefer", []) if b not in out["blocks"]["prefer"]]
        for k in ("off", "on"):
            out["checks"][k] += [r for r in g.get("checks", {}).get(k, []) if r not in out["checks"][k]]
    # a rule one genre needs on is never switched off by another (科技史: history keeps 含糊词 on, news may not)
    out["checks"]["off"] = [r for r in out["checks"]["off"] if r not in out["checks"]["on"]]
    # field order: the first genre's fields first
    for key, sec in (("fields", "line"), ("scene_fields", "scene")):
        order = [k for g in gs for k in g.get(sec, {}).get("fields", {})]
        out[key] = {k: out[key][k] for k in dict.fromkeys(order)}
    return out


def for_project(pid: str) -> dict:
    import project
    return merged(project.load(pid).get("genre"))


def field_keys(fields: dict) -> dict:
    """{key: field} for the keys a line (or scene) may hold for these fields: a source field also has <key>_src
    (where the words come from: a book, an outlet and date, a document)."""
    out = {}
    for k, f in fields.items():
        out[k] = f
        if f.get("kind") == "source":
            out[f"{k}_src"] = {"label": f.get("label", k) + "出处", "kind": "text"}
    return out


def clean(field: dict, v):
    """A value typed into a genre field -> what goes into the file (None = remove). Raises ValueError with a message."""
    import re
    if v is None or (isinstance(v, str) and not v.strip()):
        return None
    kind = field.get("kind", "text")
    if kind == "year":
        try:
            return int(v)
        except (TypeError, ValueError):
            raise ValueError(f"{field.get('label', '年份')}要写整数，公元前写负数：-403")
    if kind == "date":
        v = str(v).strip()
        if not re.fullmatch(r"\d{4}(-\d{2}(-\d{2})?)?", v):
            raise ValueError(f"{field.get('label', '日期')}写成 2026-12-25（也可以只写到月 2026-12 或年 2026）")
        return v
    if kind == "enum":
        if v not in field.get("values", []):
            raise ValueError(f"{field.get('label', '')}只能是：{'、'.join(field.get('values', []))}")
        return v
    return v   # text, source: the caller tidies strings as for any other text


def check_on(rule: str, g: dict) -> bool:
    """Is this check rule on for these (merged) genres? Rules are on unless a genre switches them off."""
    return rule not in g["checks"]["off"]


if __name__ == "__main__":
    import json, sys
    if len(sys.argv) > 1:
        print(json.dumps(merged(sys.argv[1].split(",")), ensure_ascii=False, indent=1))
    else:
        print(available())
        bad = validate()
        print("\n".join(bad) if bad else "题材包没有问题")
        sys.exit(1 if bad else 0)
