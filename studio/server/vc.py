"""版本 (version control) for workspace/, like VS Code's Source Control.

Edits (workbench, AI, hand edits) only change files; undo/redo works on those operations.
A version is made only when a person presses 提交: the uncommitted changes become one commit.
回退 never rewrites history: it puts an old version's files back as uncommitted changes, which are then committed.
"""
import json
import re
import subprocess

import tomlkit

from . import workspace
from .config import VAR, WS

UNDO = VAR / "undo"
ROOTS = ["projects", "library", "media"]
_SHA = re.compile(r"[0-9a-f]{4,40}")


def _git(*args, check=True, raw=False):
    r = subprocess.run(["git", "-c", "core.quotepath=off", *args], cwd=WS, capture_output=True)
    if check and r.returncode != 0:
        raise workspace.Invalid(r.stderr.decode("utf-8", "replace").strip() or "git 出错")
    return r.stdout if raw else r.stdout.decode("utf-8", "replace")


def _titles():
    return {p["id"]: p["title"] for p in workspace.projects()}


def describe(path: str, titles=None):
    """A workspace path as people say it: (group, label)."""
    titles = titles if titles is not None else _titles()
    parts = path.split("/")
    if parts[0] == "projects" and len(parts) > 2:
        p, rest = parts[1], parts[2:]
        group = titles.get(p, p)
        name = rest[-1]
        if rest == ["project.toml"]:
            return group, "设置"
        if rest == ["story.md"]:
            return group, "系列主线与衔接"
        if name in ("knowledge.md", "01-knowledge-map.md"):
            return group, "知识地图"
        if rest == ["workflow.json"]:
            return group, "流程确认"
        if rest[0] == "episodes" and len(rest) >= 3:
            e = rest[1]
            if rest[2:] == ["script.toml"]:
                return group, f"{e} 剧本"
            if rest[2] == "shots" and name == "approvals.json":
                return group, f"{e} 逐镜确认"
            if rest[2] == "shots" and name.endswith(".toml"):
                return group, f"{e} 镜头 {name[:-5]}"
            return group, f"{e} · {'/'.join(rest[2:])}"
        return group, "/".join(rest)
    if parts[0] == "library":
        return "素材库", "/".join(parts[1:])
    if parts[0] == "media":
        return "参考素材", "/".join(parts[1:])
    return "其他", path


def _project_of(path):
    parts = path.split("/")
    return parts[1] if parts[0] == "projects" and len(parts) > 2 else None


def status():
    """Uncommitted changes, grouped; plus what was done since the last commit (the undo labels)."""
    out = _git("status", "--porcelain=v1", "-z", "--untracked-files=all", "--", *ROOTS)
    titles = _titles()
    items = []
    toks = out.split("\0")
    i = 0
    while i < len(toks):
        t = toks[i]
        i += 1
        if len(t) < 4:
            continue
        xy, path = t[:2], t[3:]
        if "R" in xy:  # rename: the old path follows
            i += 1
        st = "U" if xy == "??" or "A" in xy else "D" if "D" in xy else "M"
        group, label = describe(path, titles)
        items.append({"path": path, "status": st, "group": group, "label": label, "project": _project_of(path),
                      "text": path.rsplit(".", 1)[-1] in ("toml", "md", "json", "txt")})
    items.sort(key=lambda x: (x["group"], x["label"]))
    head = log(1)
    since = head[0]["time"] if head else 0
    done = []
    if UNDO.exists():
        for f in sorted(UNDO.glob("*.json")):
            try:
                ts = int(f.stem.split("-")[0])
            except ValueError:
                continue
            if ts > since:
                d = json.loads(f.read_text(encoding="utf-8"))
                done.append({"label": d.get("label"), "project": d.get("project"), "time": ts, "actor": d.get("actor")})
    return {"count": len(items), "changes": items, "done": done[-200:], "head": head[0] if head else None}


def commit(message: str, actor: str, project: str | None = None, shared: bool = False):
    """Commit every change (or only one project's; shared: plus the files of no project — 素材库、配乐)."""
    st = status()
    paths = [c["path"] for c in st["changes"] if not project or c["project"] == project or (shared and not c["project"])]
    if not paths:
        raise workspace.Invalid("没有需要提交的改动")
    msg = (message or "").strip()
    if not msg:
        done = [d["label"] for d in st["done"] if not project or d["project"] == project]
        uniq = list(dict.fromkeys(done))
        msg = "；".join(uniq[:6]) + (f" 等 {len(uniq)} 处" if len(uniq) > 6 else "") if uniq else \
            "修改 " + "、".join(dict.fromkeys(describe(p)[1] for p in paths[:6]))
    email = f"{re.sub(r'[^A-Za-z0-9]', '', actor) or 'user'}@studio.local"
    # 版本号: every project this 提交 changes goes up by one (project.toml `version`), in this same commit
    bumped = {}
    for p in dict.fromkeys(c["project"] for c in st["changes"] if c["path"] in paths and c["project"]):
        pf = workspace.PROJECTS / p / "project.toml"
        if not pf.is_file():
            continue
        n = workspace.version_num(p) + 1
        doc = tomlkit.parse(pf.read_text(encoding="utf-8"))
        doc["version"] = n
        pf.write_text(tomlkit.dumps(doc), encoding="utf-8")
        bumped[p] = n
        rel = f"projects/{p}/project.toml"
        if rel not in paths:
            paths.append(rel)
    if len(bumped) == 1:
        msg = f"v{next(iter(bumped.values()))}：{msg}"
    elif bumped:
        titles = _titles()
        msg = "（" + "、".join(f"{titles.get(p, p)} v{n}" for p, n in bumped.items()) + "）" + msg
    with workspace._git_lock:
        # a path that is gone from disk AND already staged as deleted is unknown to `git add` ("pathspec did not match"):
        # stage what exists with add, record what is gone with rm --cached (--ignore-unmatch covers already-staged deletions)
        here = [x for x in paths if (WS / x).exists()]
        gone = [x for x in paths if not (WS / x).exists()]
        for i in range(0, len(here), 200):
            _git("add", "-A", "--", *here[i:i + 200])
        for i in range(0, len(gone), 200):
            _git("rm", "-q", "--cached", "--ignore-unmatch", "--", *gone[i:i + 200])
        if project:  # only this project's files go in; anything else staged stays staged for later
            _git("-c", f"user.name={actor}", "-c", f"user.email={email}", "commit", "-q", "-m", msg, "--", *paths)
        else:
            _git("-c", f"user.name={actor}", "-c", f"user.email={email}", "commit", "-q", "-m", msg)
    return {"commit": _git("rev-parse", "--short", "HEAD").strip(), "message": msg, "versions": bumped}


def log(limit=100, skip=0, project: str | None = None):
    """Commits, newest first; project: only those that changed that project (版本 view scoped to the open project)."""
    where = ["--", f"projects/{project}"] if project else []
    out = _git("log", f"--max-count={limit}", f"--skip={skip}", "--pretty=format:%h%x1f%an%x1f%at%x1f%s%x1f%p", *where, check=False)
    res = []
    for l in out.splitlines():
        h, a, t, s, par = (l.split("\x1f") + [""] * 5)[:5]
        res.append({"id": h, "actor": a, "time": int(t or 0), "message": s, "parents": par.split()})
    return res


def commit_files(cid: str):
    if not _SHA.fullmatch(cid or ""):
        raise workspace.Invalid("提交号不对")
    out = _git("show", "--name-status", "--pretty=format:", "-z", cid)
    toks = [t for t in out.replace("\n", "").split("\0") if t != ""]
    titles = _titles()
    items, i = [], 0
    while i < len(toks):
        st = toks[i]
        i += 1
        if st.startswith(("R", "C")):
            i += 1
        path = toks[i] if i < len(toks) else ""
        i += 1
        group, label = describe(path, titles)
        items.append({"path": path, "status": st[0], "group": group, "label": label,
                      "text": path.rsplit(".", 1)[-1] in ("toml", "md", "json", "txt")})
    return items


def file_text(path: str, ref: str):
    """ref: 'work' (the file now), 'HEAD', a commit id, or '<id>^' (just before it). Missing → ''."""
    if ".." in path.split("/"):
        raise workspace.Invalid("路径不对")
    if ref == "work":
        f = WS / path
        return f.read_text(encoding="utf-8") if f.exists() else ""
    base = ref[:-1] if ref.endswith("^") else ref
    if base != "HEAD" and not _SHA.fullmatch(base):
        raise workspace.Invalid("版本号不对")
    b = _git("show", f"{ref}:{path}", check=False, raw=True)
    return b.decode("utf-8", "replace")


def discard(paths: list[str]):
    """Put files back as they were at the last commit (new files are deleted)."""
    st = {c["path"]: c for c in status()["changes"]}
    todo = [p for p in paths if p in st]
    if not todo:
        return {"n": 0}
    with workspace._git_lock:
        new = [p for p in todo if st[p]["status"] == "U" and not _git("ls-files", "--", p).strip()]
        old = [p for p in todo if p not in new]
        if old:
            _git("restore", "--source=HEAD", "--staged", "--worktree", "--", *old)
        for p in new:
            _git("rm", "-q", "--cached", "--ignore-unmatch", "--", p, check=False)
            (WS / p).unlink(missing_ok=True)
    return {"n": len(todo)}


def restore(cid: str, path: str | None = None):
    """Bring back the files of version `cid` (one file, or everything) as uncommitted changes."""
    if not _SHA.fullmatch(cid or ""):
        raise workspace.Invalid("提交号不对")
    with workspace._git_lock:
        if path:
            if subprocess.run(["git", "cat-file", "-e", f"{cid}:{path}"], cwd=WS, capture_output=True).returncode != 0:
                (WS / path).unlink(missing_ok=True)  # the file didn't exist in that version
            else:
                _git("restore", f"--source={cid}", "--worktree", "--", path)
        else:
            _git("restore", f"--source={cid}", "--worktree", "--", *[r for r in ROOTS if (WS / r).exists()])
    return status()
