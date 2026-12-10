"""The series story script, projects/<p>/story.md.

Two of its chapters are written by people (系列主线, 上下集衔接与伏笔) and edited in the workbench as markdown.
The per-episode chapters are generated from each episode's script.toml ([[segment]] plans), so the segment plan
has one home; story.md stays a readable whole for reviewing the series."""
import re
import tomllib

from .config import PROJECTS

CN = "一二三四五六七八九十"
EP_HEAD = re.compile(r"^[一二三四五六七八九十]+、.+?（约\s*\d+\s*秒）")
GEN_NOTE = "> 这一章由工作台根据 `episodes/{ep}/script.toml` 自动生成：要改，请在工作台里改这一集的段。"
KEYS = {"main": ("系列主线", "Series arc"), "links": ("衔接", "伏笔", "Between episodes")}


def path(p):
    return PROJECTS / p / "story.md"


def split(text: str):
    """-> (header, [(heading, body)]) for the ## chapters."""
    parts = re.split(r"^## ", text, flags=re.M)
    out = []
    for part in parts[1:]:
        head, _, body = part.partition("\n")
        out.append((head.strip(), body))
    return parts[0], out


def join(header: str, chapters) -> str:
    return header + "".join(f"## {h}\n{b if b.endswith(chr(10)) else b + chr(10)}" for h, b in chapters)


def _is(head: str, key: str) -> bool:
    return any(w in head for w in KEYS[key])


def section(text: str, key: str) -> str:
    _, ch = split(text)
    for h, b in ch:
        if _is(h, key):
            return b.strip().removesuffix("---").strip()
    return ""


def set_section(text: str, key: str, body: str) -> str:
    header, ch = split(text)
    body = body.strip() + "\n\n---\n\n"
    for i, (h, b) in enumerate(ch):
        if _is(h, key):
            ch[i] = (h, "\n" + body)
            return join(header, ch)
    name = "一、系列主线" if key == "main" else "上下集衔接与伏笔"
    ch.insert(0 if key == "main" else len(ch), (name, "\n" + body))
    return join(header, ch)


def _field(name: str, value: str) -> str:
    value = (value or "").strip()
    if not value:
        return ""
    lines = value.split("\n")
    if re.match(r"^(\d+[.、)]|[-*])\s", lines[0]):  # a list: start it on its own line
        lines = [""] + lines
    first, *rest = lines
    return f"- **{name}**：{first}\n" + "".join(f"  {r}\n" if r.strip() else "\n" for r in rest)


def episode_chapter(p: str, ep: str, script: dict, no: int) -> tuple[str, str]:
    titles = script.get("segments", {})
    plans = {s["id"]: s for s in script.get("segment", [])}
    secs = sum(int(s.get("secs", 0)) for s in plans.values())
    head = f"{CN[no]}、{script.get('episode', {}).get('title', ep)}（约 {secs} 秒）"
    out = ["", GEN_NOTE.format(ep=ep), ""]
    for sid in sorted(set(titles) | set(plans)):
        pl = plans.get(sid, {})
        out.append(f"### {titles.get(sid, sid)}" + (f" · 约 {pl['secs']} 秒" if pl.get("secs") else ""))
        out.append("")
        body = _field("这段的问题", pl.get("question", "")) + _field("内容", pl.get("content", ""))
        if pl.get("notes", "").strip():
            body += pl["notes"].strip() + "\n"
        body += _field("编号", pl.get("ids", "")) + _field("梗与画面", pl.get("memes", "")) + _field("段尾悬念", pl.get("cliffhanger", ""))
        out.append(body)
    out.append("---\n")
    return head, "\n".join(out)


def render(p: str, episodes: list[str], override: dict | None = None) -> str:
    """story.md with its episode chapters regenerated from the scripts (the other chapters kept as they are)."""
    f = path(p)
    text = f.read_text(encoding="utf-8") if f.exists() else f"# {p} · 系列故事脚本\n\n"
    header, ch = split(text)
    gen = []
    for i, ep in enumerate(episodes):
        sp = PROJECTS / p / "episodes" / ep / "script.toml"
        src = (override or {}).get(ep) or (sp.read_text(encoding="utf-8") if sp.exists() else None)
        if src:
            gen.append(episode_chapter(p, ep, tomllib.loads(src), i + 1))
    keep = [(h, b) for h, b in ch if not EP_HEAD.match(h)]
    at = next((i for i, (h, _) in enumerate(ch) if EP_HEAD.match(h)), None)
    if at is None:
        at = next((i + 1 for i, (h, _) in enumerate(keep) if _is(h, "main")), 0)
    else:
        at = sum(1 for h, _ in ch[:at] if not EP_HEAD.match(h))
    return join(header, keep[:at] + gen + keep[at:])
