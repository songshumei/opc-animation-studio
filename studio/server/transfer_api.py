"""项目导入导出：把一个项目打成一个 zip，带到另一台机器上接着编辑。

zip 里有：
  projects/<p>/…            项目本身（剧本、分镜、镜头、封面、项目自己的图片）
  library/assets/<id>/…     项目用到的资产库素材（资产库是几个项目共用的：只带用到的）
  media/…                   项目用到的配乐、参考图（项目文件里写到的 media 路径）
  cache/<e>/voice/…         当前用到的配音（总是带：新机器上不用一句句重新合成，时长也和原来一模一样，
                            否则重新合成的配音长短稍有不同，时间轴一动，带过去的镜头就对不上了）
  cache/<e>/shots/…         （勾选时）已经渲染好的镜头，新机器上不用重渲
  history.bundle            修改历史：改过这个项目的每一次提交（说明、作者、时间不变），导入时接到那台机器的历史后面
  manifest.json             内容版本号、每个文件的修改时间（还原后镜头缓存的指纹才对得上）、资产卡

草稿、静帧不带：新机器上会自己重新生成。导入先上传、看清楚会发生什么，再确认。"""
from __future__ import annotations

import json
import os
import re
import secrets
import shutil
import subprocess
import time
import zipfile
import zlib
from datetime import datetime
from pathlib import Path, PurePosixPath

import tomlkit
from fastapi import APIRouter, Body, HTTPException, Request
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from . import hub, workspace
from .config import CACHE, MEDIA, PROJECTS, ROOT, WS

try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

import assets as A  # noqa: E402  (studio/pipeline is on sys.path via config)

router = APIRouter()
FORMAT = 1
TMP = CACHE / "transfer"
STORED = {".mp4", ".png", ".jpg", ".jpeg", ".webp", ".mp3", ".m4a", ".ogg", ".wav", ".zip", ".woff2"}   # already compressed
MAX_UPLOAD = 20 * 2**30


def _actor(request: Request) -> str:
    from .app import actor
    return actor(request)


def _clean_tmp():
    TMP.mkdir(parents=True, exist_ok=True)
    for f in TMP.iterdir():
        if time.time() - f.stat().st_mtime > 86400:
            f.unlink(missing_ok=True)


def _program_version() -> str | None:
    try:
        r = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, timeout=20)
        return r.stdout.strip() or None
    except (OSError, subprocess.SubprocessError):
        return None


def _strings(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from _strings(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from _strings(v)


def _media_refs(pdir: Path) -> list[str]:
    """media/… files the project's own files name (配乐 bgm/…, 参考图 refs/…)."""
    out = set()
    root = MEDIA.resolve()
    for f in list(pdir.rglob("*.toml")) + list(pdir.rglob("*.json")):
        try:
            text = f.read_text(encoding="utf-8")
            data = tomllib.loads(text) if f.suffix == ".toml" else json.loads(text)
        except Exception:  # noqa: BLE001 - an unreadable file names nothing
            continue
        for s in _strings(data):
            if 2 < len(s) < 300 and "\n" not in s and not s.startswith(("/", "\\")) and "." in s:
                q = (MEDIA / s).resolve()
                if q.is_file() and root in q.parents:
                    out.add(q.relative_to(root).as_posix())
    return sorted(out)


def _asset_ids(pid: str) -> list[str]:
    used = A.usage(PROJECTS)
    ids = {aid for aid, uses in used.items() if any(u["project"] == pid for u in uses)}
    lib = A.load()["assets"]
    ids |= {aid for aid, a in lib.items() if a.get("scope") == pid or a.get("project") == pid}
    return sorted(i for i in ids if i in lib)


def _files(base: Path):
    return sorted(f for f in base.rglob("*") if f.is_file()) if base.is_dir() else []


def _render_files(pid: str) -> list[tuple[Path, str]]:
    """Rendered full-size shots: cache/projects/<p>/<e>/shots/*.mp4 + their .fp fingerprints."""
    out = []
    for sh in sorted((CACHE / "projects" / pid).glob("*/shots")):
        for f in sorted(sh.iterdir()):
            if f.suffix in (".mp4", ".fp") and f.is_file():
                out.append((f, f"cache/{sh.parent.name}/shots/{f.name}"))
    return out


def _voice_files(pid: str) -> list[tuple[Path, str]]:
    """The voice-over each episode uses now (cache/projects/<p>/<e>/voice/*.mp3), not the older takes of edited lines."""
    import build  # studio/pipeline
    out = []
    edir = PROJECTS / pid / "episodes"
    for ep in sorted(edir.iterdir()) if edir.is_dir() else []:
        if not (ep / "script.toml").is_file():
            continue
        try:
            P = build.plan(pid, ep.name, draft=True)
        except Exception:  # noqa: BLE001  (an episode that does not build yet: its voice is made on the other machine)
            continue
        for tm in P.timing.values():
            f = tm.get("audio")
            if f and Path(f).is_file():
                out.append((Path(f), f"cache/{ep.name}/voice/{Path(f).name}"))
    return out


def _plan(pid: str, renders: bool) -> list[tuple[Path, str]]:
    pdir = PROJECTS / pid
    items = [(f, f"projects/{pid}/{f.relative_to(pdir).as_posix()}") for f in _files(pdir)]
    for aid in _asset_ids(pid):
        d = A.ROOT_DIR / aid
        items += [(f, f"library/assets/{aid}/{f.relative_to(d).as_posix()}") for f in _files(d)]
    items += [(MEDIA / m, f"media/{m}") for m in _media_refs(pdir)]
    items += _voice_files(pid)
    if renders:
        items += _render_files(pid)
    return items


def _project_title(pdir: Path) -> str:
    try:
        return tomllib.loads((pdir / "project.toml").read_text(encoding="utf-8")).get("title") or pdir.name
    except Exception:  # noqa: BLE001
        return pdir.name


def _check_project(p: str) -> Path:
    workspace.check_id(p, "项目编号")
    d = PROJECTS / p
    if not d.is_dir():
        raise HTTPException(404, f"没有这个项目：{p}")
    return d


@router.get("/api/projects/{p}/export/size")
def export_size(p: str):
    """How big the zip will be, with and without the rendered shots (MB)."""
    _check_project(p)
    base = sum(f.stat().st_size for f, _ in _plan(p, False))
    rend = sum(f.stat().st_size for f, _ in _render_files(p))
    return {"base_mb": round(base / 2**20, 1), "renders_mb": round(rend / 2**20, 1), "renders": sum(1 for f, _ in _render_files(p) if f.suffix == ".mp4"),
            # the 版本号 the zip will be named with, as it is now (the page's project list may be older: 2026-12-16 it showed v16 for a v18)
            "num": workspace.version_num(p), "dirty": workspace.dirty(p)}


@router.get("/api/projects/{p}/export")
def export_project(p: str, renders: int = 0):
    pdir = _check_project(p)
    _clean_tmp()
    items = _plan(p, bool(renders))
    lib = A.load()
    aids = _asset_ids(p)
    groups = {a.get("group") for k, a in lib["assets"].items() if k in aids} - {None}
    title = _project_title(pdir)
    manifest = {
        "format": FORMAT, "project": p, "title": title, "exported": datetime.now().astimezone().isoformat(timespec="seconds"),
        "studio": _program_version(), "renders": bool(renders), "version": workspace.content_version(p),
        "num": workspace.version_num(p), "dirty": workspace.dirty(p),
        "assets": {k: lib["assets"][k] for k in aids},
        "groups": [g for g in lib.get("groups", []) if isinstance(g, dict) and g.get("id") in groups],
        "styles": lib.get("styles", {}),
        "mtimes": {arc: f.stat().st_mtime for f, arc in items},
    }
    out = TMP / f"export-{p}-{secrets.token_hex(4)}.zip"
    hb = TMP / f"history-{secrets.token_hex(4)}.bundle"
    try:
        manifest["history"] = _history_bundle(p, hb)
    except Exception as e:  # noqa: BLE001  (no git here, or a broken repo: the project still goes, without its history)
        manifest["history"], manifest["history_error"] = 0, str(e)[:200]
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for f, arc in items:
            z.write(f, arc, compress_type=zipfile.ZIP_STORED if f.suffix.lower() in STORED else zipfile.ZIP_DEFLATED)
        if manifest["history"] and hb.exists():
            z.write(hb, "history.bundle", compress_type=zipfile.ZIP_STORED)
        z.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=1))
    hb.unlink(missing_ok=True)
    safe = re.sub(r'[\\/:*?"<>|]+', "_", title)
    name = f"{safe}-v{manifest['num']}{'-未提交' if manifest['dirty'] else ''}-{datetime.now():%Y-%m-%d}.zip"   # 版本号 in the name: which copy it is, at a glance
    return FileResponse(out, media_type="application/zip", filename=name, background=BackgroundTask(lambda: out.unlink(missing_ok=True)))


# ---------------- import: upload → look → apply ----------------

# ---------------- 修改历史 (git) ----------------
# The workspace is one git repo for every project. A project's history goes along as a chain of commits whose tree is the
# project folder only (same messages, authors, times); importing replays that chain on top of the other machine's history,
# with projects/<id>/ set to each commit's folder and the rest of that repo as it is. Nothing there is rewritten or lost.

def _wgit(*args, env=None, inp=None, check=True) -> str:
    e = {**os.environ, **(env or {})}
    r = subprocess.run(["git", "-c", "core.quotepath=off", *args], cwd=WS, capture_output=True, env=e, input=inp, timeout=300)
    if check and r.returncode != 0:
        raise workspace.Invalid("git：" + r.stderr.decode("utf-8", "replace").strip()[:300])
    return r.stdout.decode("utf-8", "replace").strip()


def _has_git() -> bool:
    return (WS / ".git").exists() and bool(shutil.which("git"))


_META = "%an%x00%ae%x00%ad%x00%cn%x00%ce%x00%cd%x00%B"


def _meta_env(c: str) -> tuple[dict, bytes]:
    an, ae, ad, cn, ce, cd, msg = _wgit("show", "-s", "--date=raw", f"--format={_META}", c).split("\0", 6)
    return ({"GIT_AUTHOR_NAME": an, "GIT_AUTHOR_EMAIL": ae, "GIT_AUTHOR_DATE": ad,
             "GIT_COMMITTER_NAME": cn, "GIT_COMMITTER_EMAIL": ce, "GIT_COMMITTER_DATE": cd}, (msg.strip() + "\n").encode("utf-8"))


def _history_bundle(pid: str, out: Path) -> int:
    """The project's commits as a bundle file; returns how many (0: no history, no file)."""
    if not _has_git() or not _wgit("rev-parse", "-q", "--verify", "HEAD", check=False):
        return 0
    commits = _wgit("rev-list", "--reverse", "HEAD", "--", f"projects/{pid}").split()
    prev, n = None, 0
    for c in commits:
        sub = _wgit("rev-parse", "-q", "--verify", f"{c}:projects/{pid}", check=False)
        if not sub:   # the project was deleted in this commit: nothing to carry
            continue
        env, msg = _meta_env(c)
        prev = _wgit("commit-tree", sub, *(["-p", prev] if prev else []), env=env, inp=msg)
        n += 1
    if not prev:
        return 0
    ref = f"refs/css-export/{secrets.token_hex(4)}"
    _wgit("update-ref", ref, prev)
    try:
        _wgit("bundle", "create", str(out), ref)
    finally:
        _wgit("update-ref", "-d", ref, check=False)
    return n


def _replay_history(bundle: Path, target: str) -> int:
    """Import side: append the bundle's commits to this repo's history, projects/<target>/ = each commit's tree."""
    if not _has_git():
        return 0
    heads = _wgit("bundle", "list-heads", str(bundle)).split()
    if len(heads) < 2:
        return 0
    tmp_ref = f"refs/css-import/{secrets.token_hex(4)}"
    idx = TMP / f"index-{secrets.token_hex(4)}"
    with workspace._git_lock:
        _wgit("fetch", "-q", "--no-tags", str(bundle), f"{heads[1]}:{tmp_ref}")
        try:
            parent = _wgit("rev-parse", "-q", "--verify", "HEAD", check=False) or None
            old = parent
            ienv = {"GIT_INDEX_FILE": str(idx)}
            # commits this machine already has (an earlier import of the same project): same message and author time
            have = set(_wgit("log", "--format=%ad%x1f%s", "--date=raw", "--", f"projects/{target}", check=False).splitlines()) if parent else set()
            n = 0
            for c in _wgit("rev-list", "--reverse", tmp_ref).split():
                if _wgit("show", "-s", "--format=%ad%x1f%s", "--date=raw", c) in have:
                    continue
                if parent:
                    _wgit("read-tree", parent, env=ienv)
                else:
                    _wgit("read-tree", "--empty", env=ienv)
                _wgit("rm", "-r", "-q", "-f", "--cached", "--ignore-unmatch", "--", f"projects/{target}", env=ienv)
                _wgit("read-tree", f"--prefix=projects/{target}/", f"{c}^{{tree}}", env=ienv)
                tree = _wgit("write-tree", env=ienv)
                env, msg = _meta_env(c)
                parent = _wgit("commit-tree", tree, *(["-p", parent] if parent else []), env=env, inp=msg)
                n += 1
            if n:
                _wgit("update-ref", "HEAD", parent, *([old] if old else []))
                # the real index still holds the old projects/<target>: match it to the new HEAD (files on disk untouched),
                # so 版本 shows only what really differs from the last commit
                _wgit("reset", "-q", "HEAD", "--", f"projects/{target}", check=False)
            return n
        finally:
            _wgit("update-ref", "-d", tmp_ref, check=False)
            idx.unlink(missing_ok=True)


def _safe(name: str) -> bool:
    p = PurePosixPath(name)
    return not p.is_absolute() and ".." not in p.parts and "\\" not in name and ":" not in name


def _crc(f: Path) -> int:
    c = 0
    with open(f, "rb") as h:
        for b in iter(lambda: h.read(1 << 20), b""):
            c = zlib.crc32(b, c)
    return c


def _read(token: str):
    if not re.fullmatch(r"[0-9a-f]{16}", token or ""):
        raise HTTPException(400, "导入编号不对")
    f = TMP / f"import-{token}.zip"
    if not f.exists():
        raise HTTPException(410, "上传的文件已经过期了，请重新导入")
    z = zipfile.ZipFile(f)
    try:
        m = json.loads(z.read("manifest.json"))
    except (KeyError, ValueError):
        z.close()
        raise workspace.Invalid("这不是导出的项目文件（里面没有 manifest.json）")
    if m.get("format") != FORMAT:
        z.close()
        raise workspace.Invalid("这个项目文件是更新版本的程序导出的：先更新程序再导入")
    pid = m.get("project") or ""
    workspace.check_id(pid, "项目编号")
    for n in z.namelist():
        ok = _safe(n) and (n in ("manifest.json", "history.bundle") or n.startswith((f"projects/{pid}/", "library/assets/", "media/", "cache/")))
        if not ok:
            z.close()
            raise workspace.Invalid(f"项目文件里有不该有的路径：{n}")
    return f, z, m


def _summary(z: zipfile.ZipFile, m: dict) -> dict:
    pid = m["project"]
    lib = A.load()["assets"]
    # an asset differs when its card or any of its files differ
    by_asset: dict[str, list[zipfile.ZipInfo]] = {}
    for i in z.infolist():
        parts = i.filename.split("/")
        if parts[:2] == ["library", "assets"] and len(parts) > 3 and not i.is_dir():
            by_asset.setdefault(parts[2], []).append(i)
    new, same, diff = [], [], []
    for aid, card in (m.get("assets") or {}).items():
        if aid not in lib:
            new.append(aid)
            continue
        d = A.ROOT_DIR / aid
        mine = {f.relative_to(d).as_posix(): f for f in _files(d)}
        theirs = {"/".join(i.filename.split("/")[3:]): i for i in by_asset.get(aid, [])}
        differs = {k: v for k, v in lib[aid].items()} != card or set(mine) != set(theirs) or any(
            mine[k].stat().st_size != theirs[k].file_size or _crc(mine[k]) != theirs[k].CRC for k in theirs)
        (diff if differs else same).append(aid)
    media_new = [n for n in z.namelist() if n.startswith("media/") and not (MEDIA / n[6:]).exists()]
    here = PROJECTS / pid
    v = m.get("studio")
    newer = False
    if v:
        try:
            r = subprocess.run(["git", "merge-base", "--is-ancestor", v, "HEAD"], cwd=ROOT, capture_output=True, timeout=20)
            newer = r.returncode != 0
        except (OSError, subprocess.SubprocessError):
            pass
    titles = {p["title"] for p in workspace.projects()}
    return {
        "project": pid, "title": m.get("title") or pid, "exported": m.get("exported"), "version": m.get("version"),
        "history": m.get("history", 0) if "history.bundle" in z.namelist() else 0,
        "here_version": workspace.content_version(pid) if here.is_dir() else None,
        "num": m.get("num"), "dirty": bool(m.get("dirty")),
        "here_num": workspace.version_num(pid) if here.is_dir() else None, "here_dirty": workspace.dirty(pid) if here.is_dir() else False,
        "exists": here.is_dir(), "here_title": _project_title(here) if here.is_dir() else None,
        "title_taken": (m.get("title") in titles) and not here.is_dir(),
        "files": sum(1 for n in z.namelist() if n.startswith(f"projects/{pid}/")),
        "assets_new": [{"id": a, "name": m["assets"][a].get("name", a)} for a in new],
        "assets_same": len(same),
        "assets_diff": [{"id": a, "name": m["assets"][a].get("name", a)} for a in diff],
        "media_new": len(media_new),
        "renders": sum(1 for n in z.namelist() if n.startswith("cache/") and n.endswith(".mp4")),
        "voice": sum(1 for n in z.namelist() if n.startswith("cache/") and "/voice/" in n),
        "newer_program": newer,
    }


@router.post("/api/projects/import")
async def import_upload(request: Request):
    """Step 1: the zip is uploaded (streamed to a temp file); answers what importing it would do."""
    _clean_tmp()
    token = secrets.token_hex(8)
    f = TMP / f"import-{token}.zip"
    n = 0
    with open(f, "wb") as h:
        async for chunk in request.stream():
            n += len(chunk)
            if n > MAX_UPLOAD:
                h.close()
                f.unlink(missing_ok=True)
                raise HTTPException(413, "文件太大")
            h.write(chunk)
    if not n:
        f.unlink(missing_ok=True)
        raise workspace.Invalid("文件是空的")
    if not zipfile.is_zipfile(f):
        f.unlink(missing_ok=True)
        raise workspace.Invalid("这不是 zip 文件：请选「导出项目」得到的 .zip")
    try:
        _, z, m = _read(token)
    except Exception:
        f.unlink(missing_ok=True)
        raise
    with z:
        return {"token": token, **_summary(z, m)}


@router.post("/api/projects/import/apply")
def import_apply(request: Request, body: dict = Body(...)):
    """Step 2: body {token, mode: "new" | "overwrite", assets: "keep" | "theirs"}."""
    f, z, m = _read(body.get("token", ""))
    who = _actor(request)
    with z:
        s = _summary(z, m)
        pid, mode = m["project"], body.get("mode") or "new"
        target, title = pid, s["title"]
        if s["exists"] and mode != "overwrite":
            while (PROJECTS / target).exists():
                target = "p" + secrets.token_hex(4)
        if target != pid or s["title_taken"]:
            titles = {p["title"] for p in workspace.projects()} - ({s["here_title"]} if mode == "overwrite" else set())
            base, k = f"{title}（导入）", 2
            title = base
            while title in titles:
                title, k = f"{base[:-1]} {k}）", k + 1
        mt = m.get("mtimes") or {}

        def put(info: zipfile.ZipInfo, dst: Path):
            dst.parent.mkdir(parents=True, exist_ok=True)
            with z.open(info) as a, open(dst, "wb") as b:
                shutil.copyfileobj(a, b)
            if info.filename in mt:   # the same modification time: rendered shots' fingerprints stay valid
                os.utime(dst, (mt[info.filename], mt[info.filename]))

        pdir = PROJECTS / target
        if mode == "overwrite" and s["exists"]:
            shutil.rmtree(pdir)
        theirs = body.get("assets") == "theirs"
        take = {a["id"] for a in s["assets_new"]} | ({a["id"] for a in s["assets_diff"]} if theirs else set())
        for aid in take:
            shutil.rmtree(A.ROOT_DIR / aid, ignore_errors=True)
        for info in z.infolist():
            n = info.filename
            if info.is_dir() or n in ("manifest.json", "history.bundle"):
                continue
            parts = n.split("/")
            if parts[0] == "projects":
                put(info, pdir / Path(*parts[2:]))
            elif parts[:2] == ["library", "assets"] and parts[2] in take:
                put(info, A.ROOT_DIR / Path(*parts[2:]))
            elif parts[0] == "media" and not (MEDIA / Path(*parts[1:])).exists():
                put(info, MEDIA / Path(*parts[1:]))
            elif parts[0] == "cache" and len(parts) == 4 and parts[2] in ("shots", "voice"):
                put(info, CACHE / "projects" / target / parts[1] / parts[2] / parts[3])
        if take:
            with A._lock:
                d = A.load()
                for aid in take:
                    d["assets"][aid] = m["assets"][aid]
                have = {g.get("id") for g in d.get("groups", []) if isinstance(g, dict)}
                d.setdefault("groups", []).extend(g for g in m.get("groups", []) if g.get("id") not in have)
                for k, v in (m.get("styles") or {}).items():
                    d.setdefault("styles", {}).setdefault(k, v)
                A.save(d)
        if title != s["title"]:
            pf = pdir / "project.toml"
            doc = tomlkit.parse(pf.read_text(encoding="utf-8"))
            doc["title"] = title
            pf.write_text(tomlkit.dumps(doc), encoding="utf-8")
    from . import jobs
    for e in sorted((pdir / "episodes").glob("*/script.toml")):
        jobs.enqueue("refresh", target, e.parent.name, {"auto_draft": False}, actor=who)
    hub.publish({"type": "projects"})
    hist, hist_err = 0, ""
    if s.get("history"):
        hb = TMP / f"history-{secrets.token_hex(4)}.bundle"
        try:
            with zipfile.ZipFile(f) as z2, z2.open("history.bundle") as a, open(hb, "wb") as b:
                shutil.copyfileobj(a, b)
            hist = _replay_history(hb, target)
        except Exception as e:  # noqa: BLE001  (the files are in; only the history could not be added)
            hist = -1
            hist_err = str(e)[:200]
        finally:
            hb.unlink(missing_ok=True)
    f.unlink(missing_ok=True)   # only now: the history above is read from this zip (2026-12-15: it was deleted first)
    ver = workspace.content_version(target)
    want = m.get("version")
    workspace.commit([pdir], f"导入项目「{title}」" + (f"（版本 {ver}）" if ver else ""), who)
    # the check: the project as it now is here has the version it had when exported (zips from older programs carry none)
    return {"id": target, "title": title, "version": ver, "expected": want, "num": workspace.version_num(target), "want_num": m.get("num"), "version_ok": (ver == want) if want else None,
            "history": hist, **({"history_error": hist_err} if hist == -1 else {})}
