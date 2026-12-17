"""封面 API: each episode's cover settings and images.

  episodes/<e>/cover.toml     title / subtitle / badge (text on the picture), prompt_bg / prompt_fg / negative (image prompts),
                              notes, [layout.<kind>] (the cover editor's placement of each object, per finished cover)
  episodes/<e>/cover/h.<ext>  YouTube 横版 16:9 (the export opens on it); dh = 抖音横版 16:9; v = 抖音竖版 9:16
  episodes/<e>/cover/seg/<段>-<dh|v>.jpg  抖音 per-segment covers: the 抖音 cover with the segment's number in a red seal
                              (made by the editor with the big one; a segment export opens on its -dh one)
  episodes/<e>/cover/bg.<ext> the editor's 背景图; fg-src.<ext> its 内容图 as uploaded, fg.png the same with the white
                              background cleared (tools/clear_bg.py)
The finished covers are composed in the browser (封面编辑器: the same drawing for preview and export) and uploaded.
Edits go through wb._write_all (undo + 版本 like every other edit). No image API is called here: pictures are uploaded.
"""
import base64
import importlib.util
import math
import time
from urllib.parse import quote
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

import tomlkit
from fastapi import APIRouter, Body, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, Response

from . import hub, wb, workspace
from .config import MEDIA, PUBLIC, STUDIO, episode_dir

router = APIRouter()
FIELDS = {"title": "主标题", "subtitle": "副标题", "badge": "角标", "prompt_bg": "背景提示词", "prompt_fg": "内容提示词",
          "prompt_h": "横屏提示词", "prompt_v": "竖屏提示词", "negative": "负面提示词", "notes": "备注"}
# finished covers: name, ratio, size, and the platform's crop (the safe frame the editor draws; None = no crop)
KINDS = {"h": ("YouTube 横版", "16:9", (1920, 1080), None),
         "dh": ("抖音横版", "16:9", (1920, 1080), (4, 3)),
         "v": ("抖音竖版", "9:16", (1080, 1920), (3, 4))}
SOURCES = {"bg": "背景图", "fg": "内容图"}           # the editor's pictures (fg is stored cut: fg.png, plus fg-src.<ext>)
# x, y = top-left in the cover's pixels; w = picture width; size = font size; lock = the series' standard size;
# brk = the text with "/" where a line breaks (ignored once the text no longer matches)
LAYOUT_OBJS = {"bg": ("x", "y", "w"), "fg": ("x", "y", "w"), "title": ("x", "y", "size", "brk", "lock"),
               "sub": ("x", "y", "size", "brk", "lock"), "no": ("x", "y", "size")}   # no = the 编号印章 (size = its diameter)
SEG_KINDS = ("dh", "v")   # the per-segment covers are for 抖音 only (user 2026-12-17)
# the title font for every dynasty's cover (docs/封面规格.md): 阿里妈妈方圆体 when it is in media/fonts, else 思源黑体
FONT_NAMES = ("AlimamaFangYuanTiVF-Thin", "AlimamaFangYuanTiVF", "AlimamaFangYuanTi")
EXTS = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}
MAX = 20 * 1024 * 1024


def _actor(request: Request) -> str:
    from .app import actor
    return actor(request)


def _dir(p, e):
    workspace.check_id(p)
    workspace.check_id(e)
    d = episode_dir(p, e)
    if not (d / "script.toml").exists():
        raise HTTPException(404, "没有这一集")
    return d


def _as_jpg(f, limit=None) -> bytes:
    """The picture as JPG bytes (transparency onto white); quality lowered until it fits `limit` bytes."""
    import io
    from PIL import Image
    im = Image.open(f)
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, "white")
        bg.paste(im, mask=im.getchannel("A"))
        im = bg
    im = im.convert("RGB")
    for q in (92, 88, 84, 80, 75, 70, 60):
        b = io.BytesIO()
        im.save(b, "JPEG", quality=q, optimize=True)
        if not limit or b.tell() <= limit:
            break
    return b.getvalue()


def _img(d, k):
    return next((f for f in sorted((d / "cover").glob(f"{k}.*")) if f.suffix[1:] in EXTS.values()), None)


_CN = "零一二三四五六七八九"


def cn_num(n: int) -> str:
    """1 -> 一, 10 -> 十, 12 -> 十二, 20 -> 二十, 21 -> 二十一 (up to 99)."""
    if n < 10:
        return _CN[n]
    t, u = divmod(n, 10)
    return ("" if t == 1 else _CN[t]) + "十" + (_CN[u] if u else "")


def _segs_of(p, e) -> list[tuple[str, str]]:
    """(id, title) of the episode's segments that have lines, in the script's order."""
    raw = tomllib.loads((episode_dir(p, e) / "script.toml").read_text(encoding="utf-8"))
    used = {str(l.get("seg")) for l in raw.get("line", []) if l.get("seg") is not None}
    return [(str(k), str(t)) for k, t in (raw.get("segments") or {}).items() if str(k) in used]


def numbering(p, e) -> dict:
    """The numbers on the covers (user 2026-12-17): an episode is numbered in Chinese (一、二 …) only when the series has
    more than one; segments in Arabic numbers, counted on through the whole series (ep02's first follows ep01's last)."""
    eps = wb._episodes(p)
    n0 = 0
    for x in eps:
        if x == e:
            break
        try:
            n0 += len(_segs_of(p, x))
        except (OSError, ValueError):
            pass
    return {"ep": cn_num(eps.index(e) + 1) if len(eps) > 1 and e in eps else None,
            "segs": [{"id": k, "n": n0 + i + 1, "title": t} for i, (k, t) in enumerate(_segs_of(p, e))]}


def seg_image(d, sid, k):
    return next((f for f in sorted((d / "cover" / "seg").glob(f"{sid}-{k}.*")) if f.suffix[1:] in EXTS.values()), None)


def _font():
    """(path, name, is the chosen font) of the cover title font."""
    for n in FONT_NAMES:
        for ext in ("woff2", "ttf", "otf", "woff"):
            f = MEDIA / "fonts" / f"{n}.{ext}"
            if f.exists():
                return f, "阿里妈妈方圆体", True
    return PUBLIC / "fonts" / "NotoSansSC.ttf", "思源黑体（还没放阿里妈妈方圆体）", False


def _clear_bg():
    spec = importlib.util.spec_from_file_location("clear_bg", STUDIO / "tools" / "clear_bg.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m.clear


def _cut(d, holes=False):
    """内容图: clear the plain background around the drawing (fg-src.* -> fg.png)."""
    src = _img(d, "fg-src")
    if not src:
        raise HTTPException(404, "还没有上传内容图")
    out = d / "cover" / "fg.png"
    _clear_bg()(str(src), str(out), holes=holes)
    return out


def _info(f):
    """(width, height) from the file header, without image libraries (png / jpeg / webp)."""
    b = f.read_bytes()[:65536]
    try:
        if b[:8] == b"\x89PNG\r\n\x1a\n":
            return int.from_bytes(b[16:20], "big"), int.from_bytes(b[20:24], "big")
        if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
            if b[12:16] == b"VP8X":
                return 1 + int.from_bytes(b[24:27], "little"), 1 + int.from_bytes(b[27:30], "little")
            if b[12:16] == b"VP8 ":
                return int.from_bytes(b[26:28], "little") & 0x3FFF, int.from_bytes(b[28:30], "little") & 0x3FFF
            if b[12:16] == b"VP8L":
                v = int.from_bytes(b[21:25], "little")
                return (v & 0x3FFF) + 1, ((v >> 14) & 0x3FFF) + 1
        if b[:2] == b"\xff\xd8":
            i = 2
            while i < len(b) - 9:
                if b[i] != 0xFF:
                    i += 1
                    continue
                m = b[i + 1]
                if 0xC0 <= m <= 0xCF and m not in (0xC4, 0xC8, 0xCC):
                    return int.from_bytes(b[i + 7:i + 9], "big"), int.from_bytes(b[i + 5:i + 7], "big")
                i += 2 + int.from_bytes(b[i + 2:i + 4], "big")
    except Exception:
        pass
    return None


@router.get("/api/episodes/{p}/{e}/cover")
def get_cover(p: str, e: str):
    d = _dir(p, e)
    f = d / "cover.toml"
    data = tomllib.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    imgs = {}
    for k, (name, ratio, want, _crop) in KINDS.items():
        g = _img(d, k)
        if g:
            wh = _info(g)
            warn = None
            if wh and abs(wh[0] / wh[1] - want[0] / want[1]) > 0.03:
                warn = f"比例不是 {ratio}（现在 {wh[0]}×{wh[1]}），平台会裁掉一部分"
            elif wh and wh[0] < want[0] * 0.66:
                warn = f"有点小（{wh[0]}×{wh[1]}），建议至少 {want[0]}×{want[1]}"
            elif k == "h" and g.stat().st_size > 2 * 1024 * 1024:
                warn = "超过 2 MB，YouTube 传不上去：存成 JPG"
            imgs[k] = {"url": f"/api/episodes/{p}/{e}/cover/{k}?v={g.stat().st_mtime_ns}", "file": g.name, "size": wh, "kb": g.stat().st_size // 1024, "warn": warn}
        else:
            imgs[k] = None
    src = {}
    for k in SOURCES:
        g = _img(d, k)
        raw = _img(d, "fg-src") if k == "fg" else None
        src[k] = {"url": f"/api/episodes/{p}/{e}/cover/{k}?v={g.stat().st_mtime_ns}", "size": _info(g),
                  "src_url": f"/api/episodes/{p}/{e}/cover/fg-src?v={raw.stat().st_mtime_ns}" if raw else None} if g else None
    ff, fname, fok = _font()
    num = numbering(p, e)
    seg_imgs = {}
    for g in num["segs"]:
        for k in SEG_KINDS:
            f2 = seg_image(d, g["id"], k)
            seg_imgs.setdefault(g["id"], {})[k] = f"/api/episodes/{p}/{e}/cover/seg/{g['id']}/{k}?v={f2.stat().st_mtime_ns}" if f2 else None
    return {"numbers": num, "seg_images": seg_imgs, "fields": {k: data.get(k, "") for k in FIELDS}, "images": imgs, "sources": src,
            "layout": {k: v for k, v in (data.get("layout") or {}).items() if k in KINDS},
            "kinds": {k: {"name": v[0], "ratio": v[1], "size": v[2], "crop": v[3]} for k, v in KINDS.items()},
            "font": {"url": f"/api/cover-font?v={ff.stat().st_mtime_ns}", "name": fname, "ok": fok}}


@router.patch("/api/episodes/{p}/{e}/cover")
def set_cover(p: str, e: str, request: Request, body: dict = Body(...)):
    who = _actor(request)
    d = _dir(p, e)
    fields = body.get("fields") or {}
    bad = set(fields) - set(FIELDS)
    if bad:
        raise HTTPException(400, f"不认识的封面设置：{'、'.join(bad)}")
    layout = body.get("layout") or {}
    clean = {}
    for k, objs in layout.items():
        if k not in KINDS or not isinstance(objs, dict):
            raise HTTPException(400, f"不认识的封面版本：{k}")
        clean[k] = {}
        for o, v in objs.items():
            if o not in LAYOUT_OBJS or not isinstance(v, dict):
                raise HTTPException(400, f"不认识的封面对象：{o}")
            t = {}
            for a in LAYOUT_OBJS[o]:
                if a not in v:
                    continue
                x = v[a]
                if a == "lock":
                    t[a] = bool(x)
                elif a == "brk":
                    if not isinstance(x, str) or len(x) > 200 or "\n" in x:
                        raise HTTPException(400, f"封面排版的分行不对：{o}")
                    t[a] = x
                elif isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) and abs(x) < 100000:
                    t[a] = round(float(x), 1)
                else:
                    raise HTTPException(400, f"封面排版的数不对：{o}.{a}")
            clean[k][o] = t
    if not fields and not clean:
        raise HTTPException(400, "没有要改的")
    f = d / "cover.toml"
    doc = tomlkit.parse(f.read_text(encoding="utf-8")) if f.exists() else tomlkit.parse(
        f"# {e} 封面：标题字（后期加在图上）和出图提示词。图放在 cover/h.png（横屏 16:9）、cover/v.png（竖屏 9:16）。\n")
    for k, v in fields.items():
        v = str(v).strip()
        if "\n" in v:
            doc[k] = tomlkit.string(v + "\n", multiline=True)
        else:
            doc[k] = v
    if clean:
        lay = doc.get("layout")
        if lay is None:
            lay = tomlkit.table(is_super_table=True)
            doc["layout"] = lay
        for k, objs in clean.items():
            t = tomlkit.table(is_super_table=True)
            for o, v in objs.items():
                it = tomlkit.inline_table()
                it.update(v)
                t[o] = it
            lay[k] = t
    what = [FIELDS[k] for k in fields] + [f"{KINDS[k][0]}排版" for k in clean]
    label = f"{e} 封面：改{'、'.join(what)}"
    token, c = wb._write_all({f: tomlkit.dumps(doc)}, label, who, p)
    hub.publish({"type": "cover", "project": p, "episode": e})
    return {"undo": token, "commit": c, "label": label}


@router.post("/api/episodes/{p}/{e}/cover/{k}")
async def upload_cover(p: str, e: str, k: str, request: Request):
    who = _actor(request)
    if k not in KINDS and k not in SOURCES:
        raise HTTPException(400, "只有 h（YouTube 横版）、dh（抖音横版）、v（抖音竖版）、bg（背景图）、fg（内容图）")
    d = _dir(p, e)
    ct = (request.headers.get("content-type") or "").split(";")[0].strip()
    if ct not in EXTS:
        raise HTTPException(400, "只收 PNG、JPG、WebP 图片")
    data = await request.body()
    if not data:
        raise HTTPException(400, "文件是空的")
    if len(data) > MAX:
        raise HTTPException(400, "图片太大（超过 20 MB）")
    (d / "cover").mkdir(exist_ok=True)
    name = KINDS[k][0] if k in KINDS else SOURCES[k]
    stem = "fg-src" if k == "fg" else k
    old = _img(d, stem)
    if old:
        old.unlink()
    out = d / "cover" / f"{stem}.{EXTS[ct]}"
    out.write_bytes(data)
    if k == "fg":   # the drawing on a plain white background: clear it, the editor uses fg.png
        out = await run_in_threadpool(_cut, d)
    workspace.commit([out] + ([old] if old and old != out else []), f"{e} 封面：换{name}", who)
    hub.publish({"type": "cover", "project": p, "episode": e})
    return {"ok": True, "size": _info(out)}


@router.post("/api/episodes/{p}/{e}/cover/{k}/segs")
def upload_seg_covers(p: str, e: str, k: str, request: Request, body: dict = Body(...)):
    """The 抖音 per-segment covers of one kind, all at once: body {images: {<段 id>: <JPG as base64>}}. Covers of
    segments not in the set (deleted or emptied since) are removed."""
    who = _actor(request)
    if k not in SEG_KINDS:
        raise HTTPException(400, "分段封面只有 dh（抖音横版）和 v（抖音竖版）")
    d = _dir(p, e)
    imgs = body.get("images") or {}
    ids = {g["id"] for g in numbering(p, e)["segs"]}
    if not isinstance(imgs, dict) or not imgs or set(imgs) - ids:
        raise HTTPException(400, f"分段不对：{'、'.join(sorted(set(imgs) - ids)) if isinstance(imgs, dict) else imgs}")
    out = d / "cover" / "seg"
    out.mkdir(parents=True, exist_ok=True)
    touched = []
    for sid, b64 in imgs.items():
        data = base64.b64decode(str(b64).split(",", 1)[-1], validate=False)
        if data[:2] != b"\xff\xd8" or len(data) > MAX:
            raise HTTPException(400, f"第 {sid} 段的封面不是 JPG 或太大")
        f = out / f"{sid}-{k}.jpg"
        f.write_bytes(data)
        touched.append(f)
    for f in out.glob(f"*-{k}.*"):
        if f.name.split("-", 1)[0] not in imgs:
            f.unlink()
            touched.append(f)
    workspace.commit(touched, f"{e} 封面：{KINDS[k][0]}分段封面 {len(imgs)} 张", who)
    hub.publish({"type": "cover", "project": p, "episode": e})
    return {"ok": True, "count": len(imgs)}


@router.get("/api/episodes/{p}/{e}/cover/seg/{sid}/{k}")
def seg_cover_file(p: str, e: str, sid: str, k: str, download: int = 0):
    d = _dir(p, e)
    g = seg_image(d, sid, k) if k in SEG_KINDS and sid.isalnum() else None
    if not g:
        raise HTTPException(404, "没有这张分段封面")
    n = next((x["n"] for x in numbering(p, e)["segs"] if x["id"] == sid), sid)
    name = f"{p}-{e}-第{n}段封面-{KINDS[k][0]}{g.suffix}"
    return FileResponse(g, headers={"Cache-Control": "no-cache"}, filename=name if download else None,
                        content_disposition_type="attachment" if download else "inline")


@router.post("/api/episodes/{p}/{e}/cover/fg/cut")
async def recut_cover(p: str, e: str, body: dict = Body(default={})):
    """抠图 again: holes=True also clears the white enclosed by the drawing when it is exactly the background (arm gaps)."""
    d = _dir(p, e)
    out = await run_in_threadpool(_cut, d, bool(body.get("holes")))
    hub.publish({"type": "cover", "project": p, "episode": e})
    return {"ok": True, "size": _info(out)}


@router.get("/api/cover-font")
def cover_font():
    f, _name, _ok = _font()
    return FileResponse(f, headers={"Cache-Control": "max-age=86400"})


@router.delete("/api/episodes/{p}/{e}/cover/{k}")
def delete_cover(p: str, e: str, k: str, request: Request):
    who = _actor(request)
    d = _dir(p, e)
    gs = [_img(d, s) for s in (("fg", "fg-src") if k == "fg" else (k,))] if k in KINDS or k in SOURCES else []
    gs = [g for g in gs if g]
    if not gs:
        raise HTTPException(404, "没有这张图")
    for g in gs:
        g.unlink()
    workspace.commit(gs, f"{e} 封面：删掉{KINDS[k][0] if k in KINDS else SOURCES[k]}", who)
    hub.publish({"type": "cover", "project": p, "episode": e})
    return {"ok": True}


@router.get("/api/episodes/{p}/{e}/cover/{k}")
def cover_file(p: str, e: str, k: str, download: int = 0):
    d = _dir(p, e)
    g = _img(d, k) if k in KINDS or k in SOURCES or k == "fg-src" else None
    if not g:
        raise HTTPException(404, "没有这张图")
    name = f"{p}-{e}-封面-{KINDS[k][0] if k in KINDS else SOURCES.get(k, '内容图原图')}{g.suffix}"
    if download and k in KINDS:   # a finished cover always downloads as .jpg (the platforms take JPG; YouTube ≤ 2 MB)
        name = name.rsplit(".", 1)[0] + ".jpg"
        if g.suffix.lower() not in (".jpg", ".jpeg"):
            return Response(_as_jpg(g, 1_950_000 if k == "h" else None), media_type="image/jpeg", headers={
                "Cache-Control": "no-cache", "Content-Disposition": f"attachment; filename*=utf-8''{quote(name)}"})
    return FileResponse(g, headers={"Cache-Control": "no-cache"}, filename=name if download else None,
                        content_disposition_type="attachment" if download else "inline")
