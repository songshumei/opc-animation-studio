"""One naming for everything that leaves the studio: videos, covers, subtitle files (user 2026-12-31: 导出的文件和封面规格不一致).

    <series>-第3段-正式版.mp4      <series>-第3段-抖音横版封面.jpg      <series>-整集-中文字幕.srt
    an English series: <series>-part3-final.mp4, <series>-part3-douyin-wide-cover.jpg, <series>-full-subtitles-zh.srt

A segment's number is the one in the red seal of its cover: counted on through the whole series. With more than one
episode, the whole episode is 第二集 instead of 整集.

Finished videos lie in exports/<p>/<e>/ under these names. The program knows them by a key that never changes
(ep, ep-nosub, ep-en, seg-03, seg-03-nosub); exports/<p>/<e>/_files.json says which file belongs to which key, so a
series can be renamed. Files from before (seg-03.mp4 with seg-03.intro) are found too, and replaced by the next export.
"""
import json
import re
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

import project
from paths import episode_dir, episode_export

_CN = "零一二三四五六七八九"
KEY = re.compile(r"^(?:ep|seg-(?P<seg>\w+?))(?:-(?P<version>en))?(?P<nosub>-nosub)?$")
EN = {"正式版": "final", "无字幕版": "no-subtitles", "英文版": "english", "英文无字幕版": "english-no-subtitles", "YouTube 横版封面": "youtube-cover",
      "抖音横版封面": "douyin-wide-cover", "抖音竖版封面": "douyin-tall-cover", "中文字幕": "subtitles-zh", "英文字幕": "subtitles-en",
      "背景图": "background", "内容图": "content", "内容图原图": "content-original"}


def cn_num(n: int) -> str:
    """1 -> 一, 10 -> 十, 12 -> 十二, 20 -> 二十, 21 -> 二十一 (up to 99)."""
    if n < 10:
        return _CN[n]
    t, u = divmod(n, 10)
    return ("" if t == 1 else _CN[t]) + "十" + (_CN[u] if u else "")


def episodes(p) -> list[str]:
    return sorted(f.parent.name for f in episode_dir(p, "x").parent.glob("*/script.toml"))


def segments(p, e) -> list[tuple[str, str]]:
    """(id, title) of the episode's segments that have lines, in the script's order."""
    raw = tomllib.loads((episode_dir(p, e) / "script.toml").read_text(encoding="utf-8"))
    used = {str(l.get("seg")) for l in raw.get("line", []) if l.get("seg") is not None}
    return [(str(k), str(t)) for k, t in (raw.get("segments") or {}).items() if str(k) in used]


def numbering(p, e) -> dict:
    """The numbers on the covers (user 2026-12-17): an episode is numbered in Chinese (一、二 …) only when the series has
    more than one; segments in Arabic numbers, counted on through the whole series (ep02's first follows ep01's last)."""
    eps, n0 = episodes(p), 0
    for x in eps:
        if x == e:
            break
        try:
            n0 += len(segments(p, x))
        except (OSError, ValueError):
            pass
    return {"ep": cn_num(eps.index(e) + 1) if len(eps) > 1 and e in eps else None,
            "segs": [{"id": k, "n": n0 + i + 1, "title": t} for i, (k, t) in enumerate(segments(p, e))]}


def name(p, e, what, ext, seg=None) -> str:
    """What the file is called; what = 正式版, 抖音横版封面 … (the keys of EN)."""
    cfg, num = project.load(p), numbering(p, e)
    title = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', " ", str(cfg.get("title") or p)).strip(" .") or p
    n = next((g["n"] for g in num["segs"] if g["id"] == str(seg)), seg) if seg else None
    if str(cfg.get("lang") or "zh").startswith("en"):
        part = f"part{n}" if seg else f"episode{episodes(p).index(e) + 1}" if num["ep"] else "full"
        what = EN.get(what, what)
    else:
        part = f"第{n}段" if seg else f"第{num['ep']}集" if num["ep"] else "整集"
        what = what.replace(" ", "")
    return f"{title}-{part}-{what}.{ext.lstrip('.')}"


def key(seg=None, version=None, nosub=False) -> str:
    return (f"seg-{seg}" if seg else "ep") + (f"-{version}" if version else "") + ("-nosub" if nosub else "")


def video_name(p, e, k) -> str:
    m = KEY.match(k)
    if not m:
        return f"{k}.mp4"
    what = ("英文无字幕版" if m["nosub"] else "英文版") if m["version"] else "无字幕版" if m["nosub"] else "正式版"
    return name(p, e, what, "mp4", m["seg"])


def _read(d) -> dict:
    try:
        return json.loads((d / "_files.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def find(p, e, k):
    """The finished video with this key, or None."""
    d = episode_export(p, e)
    f = d / _read(d).get(k, {}).get("file", f"{k}.mp4")
    return f if f.is_file() else None


def exported(p, e) -> dict:
    """{key: file} of everything finished."""
    d = episode_export(p, e)
    keys = [*_read(d), *(f.stem for f in sorted(d.glob("*.mp4")) if KEY.match(f.stem))] if d.is_dir() else []
    return {k: f for k in sorted(set(keys)) if (f := find(p, e, k))}


def intro(f):
    """How many cover frames a finished video starts with (None: not known)."""
    n = next((x.get("intro") for x in _read(f.parent).values() if x.get("file") == f.name), None)
    old = f.with_suffix(".intro")
    return n if n is not None else int(old.read_text(encoding="utf-8").strip() or 0) if old.is_file() else None


def record(p, e, k, f, frames):
    """f has just been written for this key: note it, and drop the file it replaces when that had another name."""
    d, old = episode_export(p, e), find(p, e, k)
    t = {**_read(d), k: {"file": f.name, "intro": frames}}
    tmp = d / "_files.json.tmp"
    tmp.write_text(json.dumps(t, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(d / "_files.json")
    try:
        if old and old.name != f.name and old.name not in {x["file"] for x in t.values()}:
            old.unlink()
        (d / f"{k}.intro").unlink(missing_ok=True)
        if f.name != f"{k}.mp4":
            (d / f"{k}.mp4").unlink(missing_ok=True)
    except OSError:   # open in a player (Windows): it stays, nobody asks for it any more
        pass
