"""字幕文件 (YouTube CC): .srt per language, timed from the narration (the same timeline the video uses).

  GET /api/episodes/<p>/<e>/subtitles            -> {count, missing: {en: [line ids without a translation]}, nosub_url, nosub_time}
  GET /api/episodes/<p>/<e>/subtitles.srt?lang=zh|en[&seg=02]   seg: that segment's own file, timed from the start of its video
The series' own language comes from the line text (【】 marks dropped); the other one from the line's translation
field (`en` in a Chinese series, `zh` in an English one). Long lines are cut into several cues
(at punctuation, time shared by length), so each cue stays within two short lines on screen.
"""
import re
import time
from urllib.parse import quote
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from . import workspace
from .config import episode_dir

import build  # noqa: E402  (studio/pipeline)
import project as projcfg  # noqa: E402
import names  # noqa: E402

router = APIRouter()
FPS = 30
LIMIT = {"zh": 22, "en": 84}   # characters per cue (en: two lines of ~42)


def _main(p):
    """The series' language: its line text is in this language."""
    return projcfg.load(p).get("lang", "zh")


def _lines(p, e):
    workspace.check_id(p)
    workspace.check_id(e)
    f = episode_dir(p, e) / "script.toml"
    if not f.exists():
        raise HTTPException(404, "没有这一集")
    return [l for l in tomllib.loads(f.read_text(encoding="utf-8")).get("line", []) if l.get("speak", True) and l.get("text")]


def _chunks(text, lang):
    """Cut a line into cues no longer than LIMIT[lang], preferring sentence / clause punctuation."""
    lim = LIMIT[lang]
    if len(text) <= lim:
        return [text]
    if lang == "zh":
        parts = [x for x in re.split(r"(?<=[。！？；：，、])", text) if x]
    else:
        parts = [x for x in re.split(r"(?<=[.!?;:,])\s+", text) if x]
    out, cur = [], ""
    for x in parts:
        if cur and len(cur) + len(x) + (0 if lang == "zh" else 1) > lim:
            out.append(cur)
            cur = x
        else:
            cur = (cur + ("" if lang == "zh" or not cur else " ") + x) if cur else x
    if cur:
        out.append(cur)
    res = []
    for x in out:   # a single clause still too long: hard split (zh by characters, en at the last space)
        while len(x) > lim:
            cut = lim if lang == "zh" else (x.rfind(" ", 0, lim) if x.rfind(" ", 0, lim) > lim // 2 else lim)
            res.append(x[:cut].strip())
            x = x[cut:].strip()
        if x:
            res.append(x)
    if lang == "zh":   # no trailing comma-type punctuation on a subtitle cue
        res = [re.sub(r"[，、；：]$", "", x) for x in res]
    return res


def _wrap_en(x):
    """Two balanced lines for a long English cue."""
    if len(x) <= 42:
        return x
    mid = len(x) // 2
    l, r = x.rfind(" ", 0, mid), x.find(" ", mid)
    cut = l if r < 0 or (l >= 0 and mid - l <= r - mid) else r
    return x[:cut] + "\n" + x[cut + 1:] if cut > 0 else x


def _ts(fr):
    ms = round(fr / FPS * 1000)
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def _intro(P, seg=None):
    """Frames of cover at the start of the exported video (YouTube 版 first, the subtitled one otherwise)."""
    for ns in (True, False):
        f = names.find(P.proj, P.ep, names.key(seg, getattr(P, "version", None), ns))
        if f and (n := names.intro(f)) is not None:
            return n
    return build.INTRO_FRAMES if (seg and build.seg_cover_image(P, seg)) or build.cover_image(P) else 0


def _cues(p, e, lang, version=None, seg=None):
    P = build.plan(p, e, version=version)   # an English version has its own timing
    main = _main(p)
    off, end = _intro(P, seg), None
    if seg:   # the segment's video starts at its first shot
        shots = build.seg_shots(P, seg)
        if not shots:
            return []
        end = off + shots[-1]["_from"] + shots[-1]["_dur"] - shots[0]["_from"]
        off -= shots[0]["_from"]
    cues = []
    for l in _lines(p, e):
        if seg and str(l.get("seg")) != seg:
            continue
        tm = P.timing.get(l["id"])
        if not tm:
            continue
        text = re.sub(r"[【】]", "", l["text"]).strip() if lang == main else l.get(lang, "").strip()
        if version:
            text = l.get(version, "").strip()
        if not text:
            continue
        a, b = tm["from"] + off, tm["from"] + off + tm["speech"] + 6
        parts = _chunks(" ".join(text.split()) if lang == "en" else text, lang)
        w = [max(1, len(x)) for x in parts]
        t = a
        for x, k in zip(parts, w):
            d = (b - a) * k / sum(w)
            cues.append((round(t), round(t + d), _wrap_en(x) if lang == "en" else x))
            t += d
    return [(a, min(b, end), x) for a, b, x in cues if a < end] if seg else cues


@router.get("/api/episodes/{p}/{e}/subtitles")
def subs_info(p: str, e: str):
    ls = _lines(p, e)
    f = names.find(p, e, "ep-nosub")
    main = _main(p)
    return {"count": len(ls), "main": main, "missing": {"en": [l["id"] for l in ls if not l.get("en", "").strip()]} if main == "zh" else {},
            "nosub_url": f"/files/exports/{p}/{e}/{quote(f.name)}" if f else None,
            "nosub_name": names.video_name(p, e, "ep-nosub"),
            "nosub_time": time.strftime("%m-%d %H:%M", time.localtime(f.stat().st_mtime)) if f else None}


@router.get("/api/episodes/{p}/{e}/exports")
def exports(p: str, e: str):
    """Finished videos of the episode by key (ep, ep-nosub, seg-03, seg-03-nosub …); name = what it is saved as."""
    _lines(p, e)
    out = {}
    for k, f in names.exported(p, e).items():
        st = f.stat()
        out[k] = {"name": names.video_name(p, e, k), "url": f"/files/exports/{p}/{e}/{quote(f.name)}", "time": time.strftime("%m-%d %H:%M", time.localtime(st.st_mtime)), "mb": round(st.st_size / 1048576, 1)}
    return {"files": out}


@router.get("/api/episodes/{p}/{e}/version/{v}")
def version_info(p: str, e: str, v: str):
    """What the language version still lacks: lines without a translation, on-screen text missing from the lookup table."""
    if v != "en":
        raise HTTPException(400, "只有英文版（en）")
    script, shots = build.load(episode_dir(p, e))
    _, _, no_line, no_text = build.language_version(p, script, shots, v)
    f = build.screen_table_path(p, v)
    exp = names.find(p, e, f"ep-{v}")
    return {"missing_lines": no_line, "missing_text": no_text, "table": workspace.rel(f) if f.exists() else None,
            "table_path": f"projects/{p}/screen.{v}.toml", "exported": bool(exp)}


@router.get("/api/episodes/{p}/{e}/subtitles.srt")
def subs_srt(p: str, e: str, lang: str = "zh", version: str | None = None, seg: str | None = None):
    if lang not in LIMIT or version not in (None, "en"):
        raise HTTPException(400, "只有 zh（中文）和 en（英文）")
    if version:
        lang = version
    _lines(p, e)
    if seg and seg not in dict(names.segments(p, e)):
        raise HTTPException(404, "没有这一段")
    cues = _cues(p, e, lang, version, seg)
    if not cues:
        raise HTTPException(400, "没有可以导出的字幕" + ("" if lang == _main(p) else "（还没有英文译文）" if lang == "en" else "（还没有中文译文）"))
    body = "\n".join(f"{i}\n{_ts(a)} --> {_ts(b)}\n{t}\n" for i, (a, b, t) in enumerate(cues, 1))
    name = names.name(p, e, "中文字幕" if lang == "zh" else "英文字幕", "srt", seg)
    return Response(("﻿" if lang == "zh" else "") + body, media_type="application/x-subrip; charset=utf-8",
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"})
