"""Read and write the creative data in workspace/ (files are the source of truth; versions are made only by 提交, see vc.py).

Versions: an object's version is a short hash of its file's bytes. A write must name the version it was based on;
if the file changed in between (someone else, an AI, or a hand edit), the write is refused with a conflict.
"""
import hashlib
import json
import re
import secrets
import subprocess
import threading
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib
from pathlib import Path

import tomlkit

from .config import LIBRARY, PROJECTS, WS, episode_dir

_git_lock = threading.Lock()
EDITABLE_ROOTS = (PROJECTS, LIBRARY)   # raw file editing is limited to these
TEXT_SUFFIXES = {".toml", ".md", ".json", ".txt"}
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_\-]{0,63}$")


class Conflict(Exception):
    def __init__(self, path, current):
        super().__init__(f"{path} 已被别人改过（当前版本 {current}），请刷新后再改")
        self.current = current


class Invalid(Exception):
    pass


def version_of(p: Path) -> str | None:
    return hashlib.sha256(p.read_bytes()).hexdigest()[:12] if p.exists() else None


def rel(p: Path) -> str:
    return str(p.resolve().relative_to(WS))


def safe_path(relpath: str) -> Path:
    """workspace-relative path -> absolute, refusing anything outside the editable roots."""
    p = (WS / relpath).resolve()
    if not any(p == r or r in p.parents for r in EDITABLE_ROOTS):
        raise Invalid("只能编辑 projects/ 和 library/ 下的文件")
    if p.suffix not in TEXT_SUFFIXES:
        raise Invalid("只能编辑文本文件（toml / md / json / txt）")
    return p


def check_id(x: str, what="编号"):
    if not ID_RE.match(x or ""):
        raise Invalid(f"{what}只能用字母、数字、- 和 _：{x!r}")


# ---------------- git ----------------

def git(*args, check=True) -> str:
    r = subprocess.run(["git", *args], cwd=WS, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if check and r.returncode != 0:
        raise RuntimeError(r.stderr.strip())
    return r.stdout.strip()


def commit(paths: list[Path], message: str, actor: str) -> str | None:
    """Edits no longer make versions by themselves: a person presses 提交 in the 版本 view (vc.commit).
    Kept so callers stay simple; returns None."""
    return None


def history(relpath: str | None = None, limit=50):
    args = ["log", f"-{limit}", "--date=iso-strict", "--pretty=format:%h\x1f%an\x1f%ad\x1f%s"]
    if relpath:
        args += ["--", relpath]
    out = git(*args, check=False)
    return [dict(zip(("commit", "actor", "date", "message"), l.split("\x1f"))) for l in out.splitlines() if l]


def file_at(relpath: str, commit_id: str) -> str:
    if not re.fullmatch(r"[0-9a-f]{4,40}", commit_id):
        raise Invalid("提交号不对")
    return git("show", f"{commit_id}:{relpath}")


# ---------------- reading ----------------

_ver_cache: dict = {}
TEXT_SUFFIX = {".toml", ".md", ".json", ".txt", ".csv", ".srt", ".yaml", ".yml"}


def content_version(pid: str) -> str:
    """内容版本号: 8 hex of a hash over every file of the project (path + bytes), the same on any machine that has the same
    content, so 导出 / 导入 can be checked by this one number (2026-12-15, 用户：只看版本号就知道导入对不对).
    Left out: the project's title (an import may rename it), line endings of text files (Windows git may turn LF into CRLF)."""
    d = PROJECTS / pid
    files = sorted(f for f in d.rglob("*") if f.is_file()) if d.is_dir() else []
    key = tuple((f.as_posix(), f.stat().st_mtime_ns, f.stat().st_size) for f in files)
    hit = _ver_cache.get(pid)
    if hit and hit[0] == key:
        return hit[1]
    h = hashlib.sha256()
    for f in files:
        rel = f.relative_to(d).as_posix()
        b = f.read_bytes()
        if f.suffix.lower() in TEXT_SUFFIX:
            b = b.replace(b"\r\n", b"\n")
        if rel == "project.toml":
            b = re.sub(rb"(?m)^title\s*=.*\n?", b"", b, count=1)
        h.update(rel.encode("utf-8") + b"\0" + str(len(b)).encode() + b"\0" + b)
    v = h.hexdigest()[:8]
    _ver_cache[pid] = (key, v)
    return v


def project_title(pid: str) -> str:
    f = PROJECTS / pid / "project.toml"
    try:
        return tomllib.loads(f.read_text(encoding="utf-8")).get("title") or pid
    except Exception:  # noqa: BLE001
        return pid


def version_num(pid: str) -> int:
    """版本号 v1, v2 …: project.toml `version`, +1 at every 提交 of this project (vc.commit). Before the first such 提交 it is
    1 — never counted from git: two machines' histories differ, so a count would not match (2026-12-15: an import showed v46)."""
    pf = PROJECTS / pid / "project.toml"
    try:
        v = tomllib.loads(pf.read_text(encoding="utf-8")).get("version")
        if isinstance(v, int) and v > 0:
            return v
    except Exception:  # noqa: BLE001
        pass
    return 1


def dirty(pid: str) -> bool:
    """The project has changes not yet 提交 (so it is no longer exactly its 版本号)."""
    return bool(git("status", "--porcelain", "--untracked-files=all", "--", f"projects/{pid}", check=False))


def projects():
    out = []
    for d in sorted(PROJECTS.iterdir()):
        if not d.is_dir():
            continue
        title = d.name
        if (d / "project.toml").exists():
            title = tomllib.loads((d / "project.toml").read_text(encoding="utf-8")).get("title", d.name)
        elif (d / "topic.json").exists():
            title = json.loads((d / "topic.json").read_text(encoding="utf-8")).get("topic", d.name)
        eps = []
        for e in sorted((d / "episodes").glob("*/script.toml")):
            meta = tomllib.loads(e.read_text(encoding="utf-8")).get("episode", {})
            eps.append({"id": e.parent.name, "title": meta.get("title", e.parent.name)})
        out.append({"id": d.name, "title": title, "episodes": eps, "ver": content_version(d.name),
                    "vnum": version_num(d.name), "dirty": dirty(d.name)})
    return out


def episode(proj: str, ep: str):
    d = episode_dir(proj, ep)
    sp = d / "script.toml"
    if not sp.exists():
        raise Invalid(f"没有这一集：{proj}/{ep}")
    script = tomllib.loads(sp.read_text(encoding="utf-8"))
    shots = []
    for f in sorted((d / "shots").glob("*.toml")):
        s = tomllib.loads(f.read_text(encoding="utf-8"))
        shots.append({"id": f.stem, "line": s.get("line"), "template": s.get("template"), "version": version_of(f),
                      "path": rel(f), "prompt": (s.get("image") or {}).get("prompt", ""), "carry": s.get("carry")})
    return {"project": proj, "episode": ep, "meta": script.get("episode", {}), "segments": script.get("segments", {}),
            "questions": script.get("questions", {}), "lines": script.get("line", []), "shots": shots,
            "script_version": version_of(sp), "script_path": rel(sp)}


def read_file(relpath: str):
    p = safe_path(relpath)
    if not p.exists():
        raise Invalid(f"没有这个文件：{relpath}")
    return {"path": relpath, "text": p.read_text(encoding="utf-8"), "version": version_of(p)}


def tree():
    """Workspace file tree for the explorer (projects + library), text files only."""
    def walk(d: Path):
        items = []
        for c in sorted(d.iterdir(), key=lambda x: (x.is_file(), x.name)):
            if c.name.startswith((".", "_")) or c.name == "__pycache__":
                continue
            if c.is_dir():
                kids = walk(c)
                if kids:
                    items.append({"name": c.name, "path": rel(c), "dir": True, "children": kids})
            elif c.suffix in TEXT_SUFFIXES:
                items.append({"name": c.name, "path": rel(c), "dir": False})
        return items
    return [{"name": "projects", "path": "projects", "dir": True, "children": walk(PROJECTS)},
            {"name": "library", "path": "library", "dir": True, "children": walk(LIBRARY)}]


# ---------------- writing ----------------

def _check_base(p: Path, base: str | None):
    cur = version_of(p)
    if base is not None and cur != base:
        raise Conflict(rel(p), cur)


def write_file(relpath: str, text: str, base: str | None, actor: str, message: str | None = None):
    p = safe_path(relpath)
    _check_base(p, base)
    if p.suffix == ".toml":
        try:
            tomllib.loads(text)
        except tomllib.TOMLDecodeError as e:
            raise Invalid(f"TOML 格式错误：{e}")
    if p.suffix == ".json":
        try:
            json.loads(text)
        except json.JSONDecodeError as e:
            raise Invalid(f"JSON 格式错误：{e}")
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")
    c = commit([p], message or f"修改 {relpath}", actor)
    return {"version": version_of(p), "commit": c}


def _script_doc(proj, ep):
    p = episode_dir(proj, ep) / "script.toml"
    return p, tomlkit.parse(p.read_text(encoding="utf-8"))


END_PUNCT = re.compile(r"[。，；、,.;]+(?=】?\s*$)")


def clean_text(t: str) -> str:
    """Narration lines carry no full stop at the end (subtitles show them as written)."""
    return END_PUNCT.sub("", t.strip())


def _genre_line_keys(proj):
    import genres
    return genres.field_keys(genres.for_project(proj)["fields"])


def set_line(proj, ep, line_id, fields: dict, base, actor):
    """Change a narration line (text / seg / hold / opens / closes / year / speak)."""
    p, doc = _script_doc(proj, ep)
    _check_base(p, base)
    for ln in doc["line"]:
        if ln["id"] == line_id:
            for k, v in fields.items():
                if k not in {"text", "seg", "hold", "pause", "opens", "closes", "speak"} and k not in _genre_line_keys(proj):
                    raise Invalid(f"旁白没有这个字段：{k}")
                if v is None:
                    ln.pop(k, None)
                else:
                    ln[k] = clean_text(v) if k == "text" and isinstance(v, str) else v
            break
    else:
        raise Invalid(f"没有这句旁白：{line_id}")
    p.write_text(tomlkit.dumps(doc), encoding="utf-8")
    what = "、".join(fields)
    return {"version": version_of(p), "commit": commit([p], f"{ep} 旁白 {line_id}：改{what}", actor)}


def add_line(proj, ep, after: str | None, seg: str, text: str, base, actor):
    """Insert a new narration line after `after` (or at the end). Its id is <seg>-<n>."""
    p, doc = _script_doc(proj, ep)
    _check_base(p, base)
    lines = doc["line"]
    nums = [int(m.group(1)) for ln in lines if (m := re.fullmatch(rf"{re.escape(seg)}-(\d+)", str(ln["id"])))]
    new_id = f"{seg}-{max(nums, default=0) + 1}"
    t = tomlkit.table()
    t["id"], t["seg"], t["text"] = new_id, seg, clean_text(text)
    idx = len(lines)
    if after:
        idx = next((i + 1 for i, ln in enumerate(lines) if ln["id"] == after), len(lines))
    lines.insert(idx, t)
    p.write_text(tomlkit.dumps(doc), encoding="utf-8")
    return {"id": new_id, "version": version_of(p), "commit": commit([p], f"{ep} 新增旁白 {new_id}", actor)}


def delete_line(proj, ep, line_id, base, actor):
    p, doc = _script_doc(proj, ep)
    _check_base(p, base)
    shots = [f.stem for f in (episode_dir(proj, ep) / "shots").glob("*.toml")
             if tomllib.loads(f.read_text(encoding="utf-8")).get("line") == line_id]
    if shots:
        raise Invalid(f"这句旁白还有镜头（{'、'.join(shots)}），先删镜头或把镜头挂到别的旁白上")
    lines = doc["line"]
    for i, ln in enumerate(lines):
        if ln["id"] == line_id:
            del lines[i]
            break
    else:
        raise Invalid(f"没有这句旁白：{line_id}")
    p.write_text(tomlkit.dumps(doc), encoding="utf-8")
    return {"version": version_of(p), "commit": commit([p], f"{ep} 删除旁白 {line_id}", actor)}


SHOT_TEMPLATE = '''# 镜头 {sid} ｜ 旁白 {line}
# 在网页上保存后，会自动重新出这一镜的草稿。

line = "{line}"
transition = "cut"    # 入场转场：特效库里的名字（library/effects/README.md），如 cut / fade / iris / ink
template = "{template}"   # 2D：stage / eyes / counter / box / slips / dig / gui / geo / set / timeline / chat / zongfa；3D：well3d / battle3d / palace3d / weishui3d / hall3d / mengjin3d / ligui3d / shapan3d / lutai3d / shouyang3d / jinteng3d / luoyi3d / liyue3d / fenghuo3d

[image]
use = "none"          # plate（AI 整幅画面）/ background（模板背景）/ none（不用图）
prompt = """
【景别机位】
【主体】
【环境】
【光线】
【色彩】
【信息点】
1.
2.
3.
4.
5.
【氛围】
【合成留白】
【禁止】文字，水印
"""

[camera]   # zoom = [起, 止] 推拉；pan = [[x,y],[x,y]] 平移；shakeAt = 震屏时刻(0~1)

[params]   # 模板参数
'''


SHOT_ID_CHARS = "abcdefghjkmnpqrstuvwxyz23456789"   # no 0/o, 1/l/i


def new_shot_id(d) -> str:
    """A shot's internal id (its file name): short, random, unique. It says nothing about order on purpose: people
    see the shot's number (段号-段内序号, worked out from the order; app.shot_numbers / web shotno.ts)."""
    existing = {f.stem for f in Path(d).glob("*.toml")}
    while True:
        sid = "s" + "".join(secrets.choice(SHOT_ID_CHARS) for _ in range(4))
        if sid not in existing:
            return sid


def _line_shots(d, line_id):
    """The order values of the shots already on a line (0 when a shot does not set one)."""
    out = []
    for f in Path(d).glob("*.toml"):
        try:
            s = tomllib.loads(f.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            continue
        if s.get("line") == line_id:
            out.append(int(s.get("order", 0)))
    return out


def add_shot(proj, ep, line_id, template, actor, sid=None):
    d = episode_dir(proj, ep) / "shots"
    if not sid:
        sid = new_shot_id(d)
    check_id(sid, "镜头 ID")
    p = d / f"{sid}.toml"
    if p.exists():
        raise Invalid(f"镜头 {sid} 已存在")
    text = SHOT_TEMPLATE.format(sid=sid, line=line_id, template=template or "stage")
    # after the line's other shots (they sort by order, then file name)
    mine = [s for s in _line_shots(d, line_id)]
    if mine:
        text = text.replace(f'line = "{line_id}"\n', f'line = "{line_id}"\norder = {max(mine) + 1}   # 同一句里的先后\n', 1)
    p.write_text(text, encoding="utf-8")
    return {"id": sid, "path": rel(p), "version": version_of(p), "commit": commit([p], f"{ep} 新增镜头 {sid}", actor)}


def delete_shot(proj, ep, sid, base, actor):
    check_id(sid, "镜头编号")
    p = episode_dir(proj, ep) / "shots" / f"{sid}.toml"
    _check_base(p, base)
    if not p.exists():
        raise Invalid(f"没有镜头 {sid}")
    p.unlink()
    return {"commit": commit([p], f"{ep} 删除镜头 {sid}", actor)}


# ---------------- approvals ----------------
# A shot is approved at a given content fingerprint; editing the shot afterwards clears the approval by itself.

def approvals(proj, ep) -> dict:
    p = episode_dir(proj, ep) / "approvals.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def set_approval(proj, ep, sid, fp: str | None, actor):
    p = episode_dir(proj, ep) / "approvals.json"
    a = approvals(proj, ep)
    if fp:
        a[sid] = {"fp": fp, "by": actor}
    else:
        a.pop(sid, None)
    p.write_text(json.dumps(a, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    return commit([p], f"{ep} {'确认' if fp else '取消确认'}镜头 {sid}", actor)


OWN_WRITES: dict[str, int | None] = {}   # path -> mtime_ns the app itself just wrote (None: it deleted it)


def note_own(paths):
    """Called after the app writes files itself (the page that saved already reloads; the watcher need not make it reload again)."""
    for f in paths:
        try:
            OWN_WRITES[str(f)] = Path(f).stat().st_mtime_ns
        except FileNotFoundError:
            OWN_WRITES[str(f)] = None


def snapshot_mtimes() -> dict:
    """Cheap change detection for the watcher."""
    out = {}
    for root in (PROJECTS, LIBRARY):
        for f in root.rglob("*"):
            if f.is_file() and ".git" not in f.parts:
                try:
                    out[str(f)] = f.stat().st_mtime_ns
                except FileNotFoundError:
                    pass
    return out
