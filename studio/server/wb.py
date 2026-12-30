"""The workbench's reads and writes: one project, every level (系列 → 集 → 段 → 场 → 句), with undo / redo.

Where things live (one home each):
  系列  title, pitch ...            projects/<p>/project.toml
        系列主线, 衔接与伏笔          projects/<p>/story.md (its other chapters are generated, see story.py)
  集    title                       episodes/<e>/script.toml [episode]
  段    title                       script.toml [segments] (the HUD shows it)
        plan: question, content ... script.toml [[segment]]
  场    role, point, visual ...     script.toml [[scene]]
  句    text, quote, refs ...       script.toml [[line]] (line.scene says which 场)

Every write keeps a snapshot (the files before and after) under var/undo/<token>.json. Undo puts the "before"
back if the files are still as the write left them; redo puts the "after" back if they are still as undo left them."""
import json
import re
import secrets
import shutil
import time
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

import tomlkit

import project as projcfg
import genres

from . import story, workspace
from .config import PROJECTS, VAR, episode_dir

UNDO = VAR / "undo"
ROLES = ["钩子", "铺垫", "解释", "冲突", "反转", "悬念", "梗"]
# the fields every line / scene has; the project's genres add theirs (history: year, quote; news: date, source …)
LINE_FIELDS = {"en", "text", "seg", "hold", "pause", "opens", "closes", "speak", "refs", "scene"}
SCENE_FIELDS = {"role", "point", "visual", "assets", "seg", "tone", "tone_why"}   # tone: how it is played (library/tones.toml); tone_why: the reason, one line


def _genre_fields(p):
    """(line fields, scene fields) the project's genres add: {key: field}."""
    g = genres.for_project(p)
    return genres.field_keys(g["fields"]), genres.field_keys(g["scene_fields"])
PLAN_FIELDS = {"question", "content", "notes", "ids", "memes", "cliffhanger", "secs"}


def _episodes(p):
    return [e["id"] for e in next((x["episodes"] for x in workspace.projects() if x["id"] == p), [])]


def load(p: str):
    workspace.check_id(p)
    cfg = projcfg.load(p)
    sf = story.path(p)
    st = sf.read_text(encoding="utf-8") if sf.exists() else ""
    k = next((PROJECTS / p / n for n in ("knowledge.md", "research/01-knowledge-map.md") if (PROJECTS / p / n).exists()), PROJECTS / p / "knowledge.md")
    eps = []
    for e in _episodes(p):
        d = workspace.episode(p, e)
        raw = tomllib.loads((episode_dir(p, e) / "script.toml").read_text(encoding="utf-8"))
        d["plans"] = raw.get("segment", [])
        d["scenes"] = raw.get("scene", [])
        eps.append(d)
    return {"project": p, "config": cfg, "project_version": workspace.version_of(projcfg.path(p)),
            "story": {"main": story.section(st, "main"), "links": story.section(st, "links"),
                      "version": workspace.version_of(sf), "path": workspace.rel(sf) if sf.exists() else None},
            "knowledge": k.read_text(encoding="utf-8") if k.exists() else "", "knowledge_version": workspace.version_of(k),
            "knowledge_path": workspace.rel(k), "episodes": eps}


# ---------------- snapshots / undo ----------------

def _write_all(files: dict, label: str, actor: str, p: str):
    """files: {Path: new text, or None to delete it}. Writes and records an undo snapshot (no version: that is 提交). -> (token, None)"""
    snap = []
    for f, text in files.items():
        before = f.read_text(encoding="utf-8") if f.exists() else None
        if before == text:
            continue
        snap.append({"path": workspace.rel(f), "before": before, "after": text})
        if text is None:
            f.unlink()
        else:
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_text(text, encoding="utf-8")
    if not snap:
        return None, None
    workspace.note_own(files)
    c = workspace.commit(list(files), label, actor)
    UNDO.mkdir(parents=True, exist_ok=True)
    token = f"{int(time.time())}-{secrets.token_hex(4)}"
    (UNDO / f"{token}.json").write_text(json.dumps({"label": label, "project": p, "files": snap, "actor": actor}, ensure_ascii=False), encoding="utf-8")
    return token, c


def undo(token: str, redo: bool, actor: str):
    if not re.fullmatch(r"\d+-[0-9a-f]{8}", token or ""):
        raise workspace.Invalid("撤销记录不对")
    f = UNDO / f"{token}.json"
    if not f.exists():
        raise workspace.Invalid("找不到这条撤销记录（可能太旧了）")
    s = json.loads(f.read_text(encoding="utf-8"))
    want, put = ("before", "after") if redo else ("after", "before")
    paths = []
    for x in s["files"]:
        fp = workspace.WS / x["path"]
        if "before_file" in x:   # a binary file of a deleted project (image, audio): kept in the undo store, checked by being there
            ok = fp.exists() if want == "before" else not fp.exists()
        else:
            cur = fp.read_text(encoding="utf-8") if fp.exists() else None
            ok = cur == x[want]
        if not ok:
            raise workspace.Invalid(f"「{s['label']}」之后 {x['path'].split('/')[-1]} 又被改过，不能{'重做' if redo else '撤销'}；请先撤销后面的修改")
    for x in s["files"]:
        fp = workspace.WS / x["path"]
        if put == "before" and "before_file" in x:
            fp.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(UNDO / x["before_file"], fp)
        elif x[put] is None:
            fp.unlink(missing_ok=True)
        else:
            fp.parent.mkdir(parents=True, exist_ok=True)  # undoing a deleted episode brings its folders back
            fp.write_text(x[put], encoding="utf-8")
        paths.append(fp)
    if put == "after":   # a redone project deletion leaves no empty folders behind
        for x in s["files"]:
            d = (workspace.WS / x["path"]).parent
            while d != PROJECTS and d.is_dir() and not any(d.iterdir()):
                d.rmdir()
                d = d.parent
    c = workspace.commit(paths, f"{'重做' if redo else '撤销'}：{s['label']}", actor)
    eps = {x["path"].split("/")[3] for x in s["files"] if re.match(r"projects/[^/]+/episodes/[^/]+/", x["path"])}
    return {"label": s["label"], "commit": c, "project": s["project"], "episodes": sorted(e for e in eps if (episode_dir(s["project"], e) / "script.toml").exists())}


# ---------------- series-level edits ----------------

SETTING_NAMES = {"title": "名称", "genre": "题材", "pitch": "一句话目标", "audience": "目标观众", "lang": "语言", "episodes": "计划集数", "minutes": "每集时长",
                 "generate.tone": "口吻", "generate.humor": "幽默程度", "generate.memes": "网络梗密度", "generate.hook": "钩子补充说明", "generate.hook_secs": "钩子时限", "generate.hook_kinds": "钩子类型", "langs": "其他语言版本",
                 "generate.notes": "其他要求", "generate.gates": "人工把关", "defaults.voice": "配音", "defaults.rate": "语速",
                 "defaults.bgm": "背景音乐", "defaults.bgm_volume": "配乐音量", "defaults.beat_sync": "对拍", "defaults.heads": "头身比例", "defaults.style": "统一画风",
                 "defaults.sub_font": "字幕字体", "defaults.sub_size": "字幕字号",
                 "defaults.watermark": "隐藏水印", "defaults.watermark_alpha": "水印强度", "defaults.progress_bar": "进度条"}


SUB_FONTS = ("sans", "serif", "kai")   # 字幕字体（render/src/theme.ts SUB_FONTS）


def _setting(k, v):
    if k == "episodes":
        return max(1, round(float(v or 1)))
    if k == "minutes":
        return max(0.5, float(v or 1))
    if k in ("defaults.beat_sync", "defaults.progress_bar"):
        return bool(v)
    if k == "defaults.heads":   # one size for the whole film (three-dimensional people)
        return v if v in ("big", "real") else "big"
    if k == "defaults.sub_font":
        return v if v in SUB_FONTS else "sans"
    if k == "defaults.watermark":   # 隐藏水印：一行字，空 = 不加
        return " ".join(str(v or "").split())[:40]
    if k == "defaults.watermark_alpha":
        return min(0.15, max(0.02, round(float(v or 0.03), 3)))
    if k == "defaults.sub_size":
        return min(96, max(24, round(float(v or 44))))
    if k == "defaults.bgm_volume":
        return min(1.0, max(0.0, float(v or 0)))
    if k == "generate.hook_secs":
        return max(1, round(float(v or 10)))
    if k == "generate.hook_kinds":
        return [x for x in projcfg.HOOK_KINDS if x in (v or [])]
    if k == "langs":
        return [c for c, _ in projcfg.LANGS if c in (v or [])]
    if k == "genre":   # one id, or several in the order given (the first wins where two genres disagree)
        known = dict(genres.available())
        v = [v] if isinstance(v, str) else list(v or [])
        bad = [x for x in v if x not in known]
        if bad or not v:
            raise workspace.Invalid(f"题材只能是：{'、'.join(f'{k}（{n}）' for k, n in known.items())}")
        v = list(dict.fromkeys(v))
        return v[0] if len(v) == 1 else v
    if k == "generate.gates":
        known = [g for g, _ in projcfg.GATES]
        return [g for g in known if g in (v or [])]
    if k in ("generate.humor", "generate.memes") and v not in projcfg.LEVELS:
        raise workspace.Invalid(f"只能是：{'、'.join(projcfg.LEVELS)}")
    return str(v).strip() if "\n" not in str(v).strip() else str(v).strip("\n")


def set_project(p, fields: dict, base, actor):
    """Series settings (project.toml). Each field is set on its own, so base may be None (other fields are kept)."""
    bad = set(fields) - set(SETTING_NAMES)
    if bad:
        raise workspace.Invalid(f"不认识的设置：{'、'.join(bad)}")
    f = projcfg.path(p)
    if not f.exists():
        projcfg.create(p, p)
    workspace._check_base(f, base)
    doc = tomlkit.parse(f.read_text(encoding="utf-8"))
    projcfg.update_doc(doc, {k: _setting(k, v) for k, v in fields.items()})
    label = f"系列设置：改{'、'.join(SETTING_NAMES[k] for k in fields)}"
    token, c = _write_all({f: tomlkit.dumps(doc)}, label, actor, p)
    return {"undo": token, "commit": c, "label": label, "defaults": any(k.startswith("defaults.") for k in fields)}


def set_story(p, key: str, text: str, base, actor):
    if key not in story.KEYS:
        raise workspace.Invalid("只能改「系列主线」和「衔接与伏笔」")
    f = story.path(p)
    workspace._check_base(f, base)
    cur = f.read_text(encoding="utf-8") if f.exists() else f"# {p} · 系列故事脚本\n\n"
    token, c = _write_all({f: story.set_section(cur, key, text, p)}, f"系列：改{'系列主线' if key == 'main' else '衔接与伏笔'}", actor, p)
    return {"undo": token, "commit": c}


def new_episode(p, eid, text, actor):
    f = episode_dir(p, eid) / "script.toml"
    label = f"新建 {eid}"
    token, c = _write_all({f: text}, label, actor, p)
    return {"undo": token, "commit": c, "label": label}


OWN = ("voice", "rate", "bgm", "bgm_volume")   # episode settings that win over the project's [defaults]


def own_settings(p, e) -> dict:
    """The settings an episode sets itself in [episode] (so the project's default for them does not apply to it)."""
    try:
        em = tomllib.loads((episode_dir(p, e) / "script.toml").read_text(encoding="utf-8")).get("episode", {})
    except Exception:  # noqa: BLE001
        return {}
    return {k: em[k] for k in OWN if k in em}


def follow_defaults(p, e, keys, actor):
    """Drop an episode's own voice / rate / music settings, so it follows the project settings again. Undoable."""
    import tomlkit
    f = episode_dir(p, e) / "script.toml"
    doc = tomlkit.parse(f.read_text(encoding="utf-8"))
    em = doc.get("episode")
    gone = [k for k in keys if k in OWN and em is not None and k in em]
    if not gone:
        raise workspace.Invalid("这一集没有单独设置这些")
    for k in gone:
        del em[k]
    label = f"{e} 跟随项目设置（{'、'.join(gone)}）"
    token, c = _write_all({f: tomlkit.dumps(doc)}, label, actor, p)
    return {"undo": token, "commit": c, "label": label}


def split_episode(p, e, seg, new, title, actor):
    """Move segment `seg` and every segment after it, with their lines, scenes and shots, into a new episode `new`.
    Ids stay as they are, so the voice-over and rendered clips move along and are used as they are (no re-render).
    Episode settings (voice, music, style, questions) are copied. Undoable (Ctrl+Z); the moved cache stays in `new`."""
    import os
    import tomlkit
    from .config import episode_cache
    src = episode_dir(p, e)
    dst = episode_dir(p, new)
    sf = src / "script.toml"
    if not sf.exists():
        raise workspace.Invalid(f"没有这一集：{e}")
    later = sorted(x.name for x in src.parent.iterdir() if x.name > e and (x / "script.toml").is_file())
    if later:   # the new episode would sort after them: episodes play, export and carry questions in id order
        raise workspace.Invalid(f"只能拆最后一集：{e} 后面还有 {'、'.join(later)}，拆出来的新一集会排到它们后面，顺序就乱了")
    if new <= e:
        raise workspace.Invalid(f"新一集的编号要排在 {e} 后面")
    if (dst / "script.toml").exists():   # (an empty folder is what undoing a split leaves behind)
        raise workspace.Invalid(f"{new} 已经有了，换一个编号")
    text = sf.read_text(encoding="utf-8")
    old, neu = tomlkit.parse(text), tomlkit.parse(text)
    order = [str(g["id"]) for g in old.get("segment", [])] or [str(k) for k in old.get("segments", {})]
    if seg not in order:
        raise workspace.Invalid(f"{e} 里没有第 {seg} 段")
    i = order.index(seg)
    if i == 0:
        raise workspace.Invalid("从第一段起拆，原来这一集就空了：选后面的某一段")
    moved = set(order[i:])
    for doc, keep in ((old, lambda s: s not in moved), (neu, lambda s: s in moved)):
        for key, field in (("line", "seg"), ("scene", "seg"), ("segment", "id")):
            aot = doc.get(key)
            for k in range(len(aot) - 1, -1, -1) if aot is not None else []:
                if not keep(str(aot[k].get(field, ""))):
                    del aot[k]
        segs = doc.get("segments")
        for k in [k for k in (segs or {}) if not keep(str(k))]:
            del segs[k]
    lines = {str(x["id"]) for x in neu.get("line", [])}
    if title:
        neu["episode"]["title"] = title
    # shots go with their line
    files = {sf: tomlkit.dumps(old), dst / "script.toml": tomlkit.dumps(neu)}
    shots = set()
    for f in sorted((src / "shots").glob("*.toml")):
        t = f.read_text(encoding="utf-8")
        try:
            line = str(tomllib.loads(t).get("line", ""))
        except Exception:  # noqa: BLE001
            continue
        if line in lines:
            files[f] = None
            files[dst / "shots" / f.name] = t
            shots.add(f.stem)
    (dst / "shots").mkdir(parents=True, exist_ok=True)
    label = f"拆分：{e} 第 {seg} 段起 → {new}"
    token, c = _write_all(files, label, actor, p)
    # the voice-over (cache/<e>/[en/]voice/<line>-<hash>.mp3) and the clips (cache/<e>/[en/]<kind>/<shot>.*) move along
    cs, cd = episode_cache(p, e), episode_cache(p, new)
    n = 0
    for f in sorted(cs.rglob("*")) if cs.is_dir() else []:
        if not f.is_file():
            continue
        name = f.name.split(".")[0]
        hit = (f.parent.name == "voice" and name.rsplit("-", 1)[0] in lines) or (f.parent.name != "voice" and name in shots)
        if hit:
            to = cd / f.relative_to(cs)
            to.parent.mkdir(parents=True, exist_ok=True)
            os.replace(f, to)
            n += 1
    return {"undo": token, "commit": c, "label": label, "id": new, "segments": len(moved), "lines": len(lines), "shots": len(shots), "cached": n}


def delete_episode(p, eid, actor):
    """Delete an episode's folder (script, shots, drafts). Undoable: every file goes into the undo snapshot."""
    d = episode_dir(p, eid)
    if not d.is_dir():
        raise workspace.Invalid(f"没有这一集：{eid}")
    files = sorted(x for x in d.rglob("*") if x.is_file())
    snap = []
    for f in files:
        try:
            snap.append({"path": workspace.rel(f), "before": f.read_text(encoding="utf-8"), "after": None})
        except UnicodeDecodeError:
            raise workspace.Invalid(f"{eid} 里有非文本文件（{f.name}），为安全起见不在网页上删，请联系管理员")
    label = f"删除 {eid}"
    for f in files:
        f.unlink()
    for x in sorted((x for x in d.rglob("*") if x.is_dir()), key=lambda x: -len(x.parts)) + [d]:
        x.rmdir()
    UNDO.mkdir(parents=True, exist_ok=True)
    token = f"{int(time.time())}-{secrets.token_hex(4)}"
    (UNDO / f"{token}.json").write_text(json.dumps({"label": label, "project": p, "files": snap, "actor": actor}, ensure_ascii=False), encoding="utf-8")
    return {"undo": token, "commit": None, "label": label}


def delete_project(p, actor):
    """Delete a whole project folder, undoable like any edit: text files go into the undo snapshot, other files (images,
    audio) are moved into the undo store (var/undo/files/<token>/) and come back on 撤销. Until 提交 it is only an edit;
    after 提交 the files are still in the history. (2026-12-15)"""
    d = PROJECTS / p
    if not d.is_dir():
        raise workspace.Invalid(f"没有这个项目：{p}")
    title = workspace.project_title(p)
    token = f"{int(time.time())}-{secrets.token_hex(4)}"
    store = UNDO / "files" / token
    snap = []
    for f in sorted(x for x in d.rglob("*") if x.is_file()):
        rel = workspace.rel(f)
        try:
            snap.append({"path": rel, "before": f.read_text(encoding="utf-8"), "after": None})
        except UnicodeDecodeError:
            keep = store / f.relative_to(d)
            keep.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, keep)
            snap.append({"path": rel, "before": None, "before_file": keep.relative_to(UNDO).as_posix(), "after": None})
    UNDO.mkdir(parents=True, exist_ok=True)
    label = f"删除项目「{title}」"
    (UNDO / f"{token}.json").write_text(json.dumps({"label": label, "project": p, "files": snap, "actor": actor}, ensure_ascii=False), encoding="utf-8")
    shutil.rmtree(d)
    return {"undo": token, "commit": None, "label": label, "files": len(snap)}


def set_knowledge(p, text: str, base, actor):
    k = next((PROJECTS / p / n for n in ("knowledge.md", "research/01-knowledge-map.md") if (PROJECTS / p / n).exists()), PROJECTS / p / "knowledge.md")
    workspace._check_base(k, base)
    token, c = _write_all({k: text.rstrip() + "\n"}, "系列：改知识地图", actor, p)
    return {"undo": token, "commit": c}


# ---------------- episode edits (a list of ops, applied together) ----------------

def _find(arr, i, what):
    for x in arr:
        if x.get("id") == i:
            return x
    raise workspace.Invalid(f"没有这个{what}：{i}")


def _aot(doc, key):
    if key not in doc:
        doc[key] = tomlkit.aot()
    return doc[key]


def _clean(k, v):
    if v is None:
        return None
    if k == "tone":
        return tone(v)
    if k == "text":
        return workspace.clean_text(v)
    if k in ("refs", "assets", "opens", "closes"):
        if isinstance(v, str):
            v = [x for x in re.split(r"[\s,，、]+", v) if x]
        return [str(x) for x in v]
    if k in ("pause", "hold"):   # seconds (句后停顿 / 无旁白停顿)
        if v == "" or v is None:
            return None
        return max(0.0, min(30.0, round(float(v), 2))) or None
    if k in ("year", "secs"):
        if v == "" or v is None:
            return None
        return int(v)
    if k == "role" and v not in ROLES:
        raise workspace.Invalid(f"场的作用只能是：{'、'.join(ROLES)}")
    if isinstance(v, str):
        v = v.strip("\n") if "\n" in v.strip() else v.strip()
        if "\n" in v:
            return tomlkit.string(v + "\n", multiline=True)
    return v


def tone(v):
    """A tone as it is written into a scene or a shot: the name alone, or {name, face …} when it is fine-tuned."""
    import cards
    if not v:
        return None
    if isinstance(v, dict):
        v = {k: round(float(x), 2) if isinstance(x, (int, float)) and not isinstance(x, bool) else x for k, x in v.items()}
        if len(v) == 1 and "name" in v:
            v = v["name"]
    try:
        cards.tone(v)
    except RuntimeError as err:
        raise workspace.Invalid(str(err))
    if isinstance(v, str):
        return v
    t = tomlkit.inline_table()
    t.update(v)
    return t


def _set(tbl, fields, allowed, what, extra=None):
    """extra: the genre's fields {key: field}; they are allowed too, and checked by their kind."""
    extra = extra or {}
    for k, v in fields.items():
        if k not in allowed and k not in extra:
            raise workspace.Invalid(f"{what}没有这个字段：{k}")
        if k in extra and extra[k].get("kind") in ("year", "date", "enum"):
            try:
                v = genres.clean(extra[k], v)
            except ValueError as err:
                raise workspace.Invalid(str(err))
        else:
            v = _clean(k, v)
        if v is None or v == "" or v == []:
            tbl.pop(k, None)
        else:
            tbl[k] = v


def _new_scene_id(doc):
    n = [int(m.group(1)) for s in doc.get("scene", []) if (m := re.fullmatch(r"s(\d+)", str(s["id"])))]
    return f"s{max(n, default=0) + 1:02d}"


def _scene_lines(doc, sid):
    return [ln for ln in _aot(doc, "line") if ln.get("scene") == sid]


MUSIC_FIELDS = {"track", "file", "start", "end", "in", "volume"}


def _anchor(v, line_ids, what):
    """{line, off}: a music clip's start or end, tied to a line (so re-voicing never shifts the music off its line)."""
    if not isinstance(v, dict) or v.get("line") not in line_ids:
        raise workspace.Invalid(f"配乐片段的{what}要落在一句上（没有这一句：{(v or {}).get('line') if isinstance(v, dict) else v}）")
    t = tomlkit.inline_table()
    t["line"] = str(v["line"])
    t["off"] = round(float(v.get("off") or 0), 3)
    return t


def _music_op(doc, kind, op) -> str:
    """[[music]]: the episode's music clips (see build.music_clips)."""
    from paths import MEDIA
    if kind == "music_mute":   # {track, on}: the track's clips stay, silent (and out of the beat sync)
        t, on = int(op["track"]), bool(op.get("on"))
        cur = {int(x) for x in doc.get("music_muted", [])}
        cur = cur | {t} if on else cur - {t}
        if cur:
            arr = tomlkit.array()
            arr.extend(sorted(cur))
            doc["music_muted"] = arr
        else:
            doc.pop("music_muted", None)
        return f"配乐 {t} {'静音' if on else '取消静音'}"
    clips = _aot(doc, "music")
    ids = {str(x["id"]) for x in _aot(doc, "line")}
    if kind == "music_del":
        i = int(op["i"])
        if not 0 <= i < len(clips):
            raise workspace.Invalid("没有这段配乐")
        name = clips[i].get("file", "")
        del clips[i]
        return f"删除配乐 {str(name).split('/')[-1]}"
    f = op.get("fields") or {}
    if set(f) - MUSIC_FIELDS:
        raise workspace.Invalid(f"配乐片段没有这个字段：{'、'.join(set(f) - MUSIC_FIELDS)}")
    if kind == "music_add":
        t = tomlkit.table()
        clips.append(t)
        for k in ("file", "start"):
            if not f.get(k):
                raise workspace.Invalid("新的配乐片段要有曲子和开始的句子")
    else:
        i = int(op["i"])
        if not 0 <= i < len(clips):
            raise workspace.Invalid("没有这段配乐")
        t = clips[i]
    for k, v in f.items():
        if k == "file":
            v = str(v)
            if ".." in v or not (MEDIA / v).is_file():
                raise workspace.Invalid(f"找不到这首曲子：{v}")
        elif k in ("start", "end"):
            if v is None:
                t.pop(k, None)
                continue
            v = _anchor(v, ids, "开始" if k == "start" else "结束")
        elif k == "track":
            v = max(1, min(20, int(v)))
        elif k == "in":
            v = round(max(0.0, float(v)), 3)
        elif k == "volume":
            v = round(max(0.0, min(4.0, float(v))), 3)
        t[k] = v
    return ("新增配乐 " if kind == "music_add" else "调整配乐 ") + str(t.get("file", "")).split("/")[-1]


def apply_ops(p, e, ops: list, base, actor):
    workspace.check_id(p)
    workspace.check_id(e)
    sp = episode_dir(p, e) / "script.toml"
    workspace._check_base(sp, base)
    doc = tomlkit.parse(sp.read_text(encoding="utf-8"))
    labels, story_dirty, new_ids = [], False, []
    gline, gscene = _genre_fields(p)
    for op in ops:
        kind = op.get("op")
        if kind == "set":
            what, i, fields = op["kind"], op.get("id"), op.get("fields") or {}
            if what == "line":
                _set(_find(_aot(doc, "line"), i, "句"), fields, LINE_FIELDS, "句", gline)
                labels.append(f"句 {i}")
            elif what == "scene":
                _set(_find(doc.get("scene", []), i, "场"), fields, SCENE_FIELDS, "场", gscene)
                labels.append(f"场 {i}")
            elif what == "plan":
                plans = _aot(doc, "segment")
                pl = next((x for x in plans if x["id"] == i), None)
                if pl is None:
                    pl = tomlkit.table()
                    pl["id"] = i
                    plans.append(pl)
                _set(pl, fields, PLAN_FIELDS, "段")
                labels.append(f"段 {i} 的规划")
                story_dirty = True
            elif what == "segment":
                if "title" in fields:
                    doc.setdefault("segments", tomlkit.table())[i] = str(fields["title"]).strip()
                labels.append(f"段 {i} 的标题")
                story_dirty = True
            elif what == "question":  # the questions a line opens / closes: {id: text}
                qs = doc.setdefault("questions", tomlkit.table())
                if fields.get("text"):
                    qs[i] = str(fields["text"]).strip()
                else:
                    qs.pop(i, None)
                labels.append(f"问题 {i}")
            elif what == "episode":
                if "title" in fields:
                    doc["episode"]["title"] = str(fields["title"]).strip()
                labels.append("集的标题")
                story_dirty = True
            else:
                raise workspace.Invalid(f"不认识的修改：{what}")
        elif kind == "add_line":
            lines = _aot(doc, "line")
            ref = _find(lines, op["after"], "句") if op.get("after") else None
            seg = op.get("seg") or (ref["seg"] if ref else "01")
            nums = [int(m.group(1)) for ln in lines if (m := re.fullmatch(rf"{re.escape(seg)}-(\d+)", str(ln["id"])))]
            t = tomlkit.table()
            t["id"], t["seg"], t["text"] = f"{seg}-{max(nums, default=0) + 1}", seg, workspace.clean_text(op.get("text", "") or "（新的一句）")
            sc = op.get("scene") or (ref.get("scene") if ref else None)
            if sc:
                t["scene"] = sc
            if ref:
                idx = lines.index(ref) + 1
            else:  # after the last line of this segment (or of the segments before it)
                so = {x["id"]: k for k, x in enumerate(doc.get("scene", []))}
                idx = max((k + 1 for k, x in enumerate(lines) if str(x["seg"]) < seg or (str(x["seg"]) == seg and (
                    not sc or so.get(x.get("scene"), -1) <= so.get(sc, 10 ** 6)))), default=0)
            lines.insert(idx, t)
            new_ids.append(t["id"])
            labels.append(f"新增句 {t['id']}")
        elif kind == "del_line":
            i = op["id"]
            shots = [f.stem for f in (episode_dir(p, e) / "shots").glob("*.toml")
                     if tomllib.loads(f.read_text(encoding="utf-8")).get("line") == i]
            if shots:
                raise workspace.Invalid(f"句 {i} 还有镜头（{'、'.join(shots)}），先删镜头")
            lines = _aot(doc, "line")
            del lines[lines.index(_find(lines, i, "句"))]
            labels.append(f"删除句 {i}")
        elif kind == "move_line":
            lines = _aot(doc, "line")
            ln = _find(lines, op["id"], "句")
            a = lines.index(ln)
            b = a + (1 if op.get("dir", 1) > 0 else -1)
            if not 0 <= b < len(lines):
                raise workspace.Invalid("已经到头了")
            other = lines[b]
            if other.get("scene") != ln.get("scene") or other["seg"] != ln["seg"]:
                # crossing a boundary: the line joins the neighbouring scene instead of jumping over it
                ln["seg"] = other["seg"]
                if other.get("scene"):
                    ln["scene"] = other["scene"]
                else:
                    ln.pop("scene", None)
            else:
                lines[a], lines[b] = other, ln
            labels.append(f"移动句 {op['id']}")
        elif kind == "split_scene":
            lines = _aot(doc, "line")
            ln = _find(lines, op["at"], "句")
            old = ln.get("scene")
            nid = _new_scene_id(doc)
            t = tomlkit.table()
            t["id"], t["seg"], t["role"], t["point"] = nid, ln["seg"], op.get("role", "解释"), op.get("point", "（这一场要讲明白什么？）")
            scenes = _aot(doc, "scene")
            pos = next((k + 1 for k, s in enumerate(scenes) if s["id"] == old), len(scenes))
            scenes.insert(pos, t)
            started = False
            for x in lines:
                if x is ln:
                    started = True
                if started:
                    if x.get("scene") != old or x["seg"] != ln["seg"]:
                        break
                    x["scene"] = nid
            new_ids.append(nid)
            labels.append(f"从 {op['at']} 开始分出新的一场")
        elif kind == "add_scene":
            scenes = _aot(doc, "scene")
            seg = op.get("seg")
            if not seg:
                raise workspace.Invalid("加场要说明在哪一段")
            nid = _new_scene_id(doc)
            t = tomlkit.table()
            t["id"], t["seg"] = nid, seg
            _set(t, {"role": op.get("role") or "解释", "point": op.get("point") or "（这一场要讲明白什么？）",
                     **{k: op[k] for k in ("visual", "assets", *gscene) if op.get(k) not in (None, "")}}, SCENE_FIELDS, "场", gscene)
            if op.get("after"):
                pos = scenes.index(_find(scenes, op["after"], "场")) + 1
            else:  # after the segment's last scene, or where its segment starts
                pos = max((k + 1 for k, x in enumerate(scenes) if str(x["seg"]) <= seg), default=0)
            scenes.insert(pos, t)
            new_ids.append(nid)
            labels.append(f"段 {seg} 新增场 {nid}")
        elif kind == "del_scene":
            scenes = _aot(doc, "scene")
            sc = _find(scenes, op["id"], "场")
            if _scene_lines(doc, sc["id"]):
                raise workspace.Invalid("这一场还有句子：先删掉句子，或者用「并入上一场」")
            del scenes[scenes.index(sc)]
            labels.append(f"删除场 {op['id']}")
        elif kind == "merge_scene":
            scenes = doc.get("scene", [])
            sc = _find(scenes, op["id"], "场")
            k = scenes.index(sc)
            if k == 0 or scenes[k - 1]["seg"] != sc["seg"]:
                raise workspace.Invalid("这是这一段的第一场，没有上一场可以合并")
            prev = scenes[k - 1]
            for x in _scene_lines(doc, sc["id"]):
                x["scene"] = prev["id"]
            del scenes[k]
            labels.append(f"把场 {op['id']} 并入上一场")
        elif kind == "add_segment":
            segs = doc.setdefault("segments", tomlkit.table())
            nid = f"{max([int(x) for x in segs if str(x).isdigit()], default=0) + 1:02d}"
            segs[nid] = op.get("title") or f"{'①②③④⑤⑥⑦⑧⑨⑩'[min(int(nid) - 1, 9)]} 新的一段"
            new_ids.append(nid)
            labels.append(f"新增段 {nid}")
            story_dirty = True
        elif kind == "del_segment":
            i = op["id"]
            if any(ln["seg"] == i for ln in _aot(doc, "line")):
                raise workspace.Invalid("这一段还有句子，先把句子删掉或移走")
            doc.get("segments", {}).pop(i, None)
            plans = doc.get("segment", [])
            for k, x in enumerate(list(plans)):
                if x["id"] == i:
                    del plans[k]
            scenes = doc.get("scene", [])
            for k in reversed(range(len(scenes))):
                if scenes[k]["seg"] == i:
                    del scenes[k]
            labels.append(f"删除段 {i}")
            story_dirty = True
        elif kind in ("music_add", "music_set", "music_del", "music_mute"):
            labels.append(_music_op(doc, kind, op))
        else:
            raise workspace.Invalid(f"不认识的操作：{kind}")
    files = {sp: tomlkit.dumps(doc)}
    tomllib.loads(files[sp])  # never write a file that doesn't parse
    if story_dirty:
        files[story.path(p)] = story.render(p, _episodes(p), {e: files[sp]})
    token, c = _write_all(files, f"{e}：" + "、".join(dict.fromkeys(labels)), actor, p)
    return {"undo": token, "commit": c, "new": new_ids, "version": workspace.version_of(sp)}


# ---------------- the timeline: objects inside shots ----------------
# What a shot file holds that the timeline shows and edits: overlays, sound effects, the 火柴人 actors / props / effects,
# the camera, and the weight (its share of its line's time). Anything else is left to the shot editor.
SHOT_ROOTS = [("overlays",), ("sfx",), ("camera",), ("weight",), ("params", "actors"), ("params", "props"), ("params", "fx"),
              ("params", "place"), ("params", "costume"), ("params", "look"), ("params", "acts"), ("params", "armies"), ("params", "leaders"), ("params", "duos"), ("params", "tone"), ("board", "desc")]


def _shot_value(v, inline: bool):
    """A JSON value as TOML: tables inside arrays written inline (as the shot files do), lists of numbers kept short."""
    if isinstance(v, dict):
        t = tomlkit.inline_table() if inline else tomlkit.table()
        for k, x in v.items():
            if x is not None:
                t[k] = _shot_value(x, True)
        return t
    if isinstance(v, list):
        a = tomlkit.array()
        for x in v:
            a.append(_shot_value(x, True))
        return a
    if isinstance(v, float):
        return round(v, 4)
    return v


def _walk(doc, path, make=False):
    """The container at path (a list of keys / indexes) inside a shot document."""
    cur = doc
    for k in path:
        if isinstance(k, int):
            if not 0 <= k < len(cur):
                raise workspace.Invalid("镜头里没有这一项（可能刚被别处改过，刷新后再试）")
            cur = cur[k]
        else:
            if k not in cur:
                if not make:
                    raise workspace.Invalid(f"镜头里没有 {k}")
                cur[k] = tomlkit.table()
            cur = cur[k]
    return cur


def _rematch(doc, path, match: dict):
    """The timeline names an item by its place in a list (overlays[2]) and sends what it saw there (type, text, name...).
    If the file changed since (an edit in the script, another page), find the item those fields describe instead."""
    pi = next((i for i, k in enumerate(path) if isinstance(k, int)), None)
    if pi is None:
        return path
    try:
        lst = _walk(doc, path[:pi])
    except workspace.Invalid:
        lst = []

    def same(x):
        return hasattr(x, "get") and all(str(x.get(k, "")) == str("" if v is None else v) for k, v in match.items())
    idx = path[pi]
    if 0 <= idx < len(lst) and same(lst[idx]):
        return path
    hits = [i for i, x in enumerate(lst) if same(x)]
    if not hits:
        raise workspace.Invalid("这一项已经不在镜头里了（刚被脚本或别处改过），轨道马上会刷新")
    best = min(hits, key=lambda i: abs(i - idx))
    return path[:pi] + [best] + path[pi + 1:]


def patch_shots(p, e, shots: dict, label: str, actor):
    """shots: {shot id: [ops]}; op = {op: set | del | add, path: [...], value}. set path = the key to set (the last item);
    add path = the list to append to; del path = the item to remove. One request = one undo step (a sound effect moved
    from one shot to the next is a del in one and an add in the other)."""
    files = {}
    for sid, ops in shots.items():
        workspace.check_id(sid, "镜头编号")
        f = episode_dir(p, e) / "shots" / f"{sid}.toml"
        if not f.exists():
            raise workspace.Invalid(f"没有这个镜头：{sid}")
        doc = tomlkit.parse(f.read_text(encoding="utf-8"))
        for op in ops:
            path = list(op.get("path") or [])
            if not any(tuple(path[:len(r)]) == r for r in SHOT_ROOTS):
                raise workspace.Invalid(f"时间轴不能改镜头的这一项：{'.'.join(map(str, path))}")
            if op.get("match"):
                path = _rematch(doc, path, op["match"])
            kind = op.get("op")
            if kind == "set":
                if len(path) == 1 and path[0] == "weight":
                    doc["weight"] = round(max(0.05, float(op["value"])), 3)
                    continue
                if path == ["board", "desc"] and len(str(op.get("value") or "")) > 2000:
                    raise workspace.Invalid("镜头描述太长了：一个镜头一两句话，长的拆成几个镜头")
                parent = _walk(doc, path[:-1], make=True)
                k = path[-1]
                if op.get("value") is None:
                    if isinstance(k, int):
                        raise workspace.Invalid("要删一项请用 del")
                    parent.pop(k, None)
                else:
                    parent[k] = tone(op["value"]) if path == ["params", "tone"] else _shot_value(op["value"], inline=isinstance(parent, (tomlkit.items.InlineTable, tomlkit.items.Array)))
            elif kind == "add":
                lst = doc.get(path[0]) if len(path) == 1 else None
                if len(path) == 1 and path[0] in ("overlays", "sfx"):   # [[overlays]] / [[sfx]]: arrays of tables
                    if lst is None:
                        doc[path[0]] = tomlkit.aot()
                        lst = doc[path[0]]
                    lst.append(_shot_value(op["value"], inline=False))
                else:
                    try:
                        lst = _walk(doc, path)
                    except workspace.Invalid:
                        parent = _walk(doc, path[:-1], make=True)
                        parent[path[-1]] = tomlkit.array()
                        lst = parent[path[-1]]
                    lst.append(_shot_value(op["value"], inline=True))
            elif kind == "del":
                parent = _walk(doc, path[:-1])
                k = path[-1]
                if isinstance(k, int):
                    if not 0 <= k < len(parent):
                        raise workspace.Invalid("镜头里没有这一项（可能刚被别处改过，刷新后再试）")
                    del parent[k]
                    if not len(parent) and len(path) >= 2:   # the last one gone: drop the key (no `overlays = []` left behind)
                        _walk(doc, path[:-2]).pop(path[-2], None)
                else:
                    parent.pop(k, None)
            else:
                raise workspace.Invalid(f"不认识的操作：{kind}")
        text = tomlkit.dumps(doc)
        tomllib.loads(text)   # never write a file that doesn't parse
        files[f] = text
    lab = f"{e}：{label or '时间轴'}"
    token, c = _write_all(files, lab, actor, p)
    return {"undo": token, "commit": c, "label": lab}
