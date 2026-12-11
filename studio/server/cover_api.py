"""封面 API: each episode's cover settings and images.

  episodes/<e>/cover.toml     title / subtitle / badge (text added on top of the picture), prompt_h / prompt_v / negative (image prompts), notes
  episodes/<e>/cover/h.<ext>  横屏 16:9 picture (uploaded); cover/v.<ext> 竖屏 9:16
Edits go through wb._write_all (undo + 版本 like every other edit). No image API is called here: pictures are uploaded.
"""
import time
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

import tomlkit
from fastapi import APIRouter, Body, HTTPException, Request
from fastapi.responses import FileResponse

from . import hub, wb, workspace
from .config import episode_dir

router = APIRouter()
FIELDS = {"title": "主标题", "subtitle": "副标题", "badge": "角标", "prompt_h": "横屏提示词", "prompt_v": "竖屏提示词",
          "negative": "负面提示词", "notes": "备注"}
KINDS = {"h": ("横屏", "16:9", (1920, 1080)), "v": ("竖屏", "9:16", (1080, 1920))}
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


def _img(d, k):
    return next((f for f in sorted((d / "cover").glob(f"{k}.*")) if f.suffix[1:] in EXTS.values()), None)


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
    for k, (name, ratio, want) in KINDS.items():
        g = _img(d, k)
        if g:
            wh = _info(g)
            warn = None
            if wh and abs(wh[0] / wh[1] - want[0] / want[1]) > 0.03:
                warn = f"比例不是 {ratio}（现在 {wh[0]}×{wh[1]}），平台会裁掉一部分"
            elif wh and wh[0] < want[0] * 0.66:
                warn = f"有点小（{wh[0]}×{wh[1]}），建议至少 {want[0]}×{want[1]}"
            imgs[k] = {"url": f"/api/episodes/{p}/{e}/cover/{k}?v={g.stat().st_mtime_ns}", "file": g.name, "size": wh, "kb": g.stat().st_size // 1024, "warn": warn}
        else:
            imgs[k] = None
    return {"fields": {k: data.get(k, "") for k in FIELDS}, "images": imgs, "kinds": {k: {"name": v[0], "ratio": v[1], "size": v[2]} for k, v in KINDS.items()}}


@router.patch("/api/episodes/{p}/{e}/cover")
def set_cover(p: str, e: str, request: Request, body: dict = Body(...)):
    who = _actor(request)
    d = _dir(p, e)
    fields = body.get("fields") or {}
    bad = set(fields) - set(FIELDS)
    if bad:
        raise HTTPException(400, f"不认识的封面设置：{'、'.join(bad)}")
    f = d / "cover.toml"
    doc = tomlkit.parse(f.read_text(encoding="utf-8")) if f.exists() else tomlkit.parse(
        f"# {e} 封面：标题字（后期加在图上）和出图提示词。图放在 cover/h.png（横屏 16:9）、cover/v.png（竖屏 9:16）。\n")
    for k, v in fields.items():
        v = str(v).strip()
        if "\n" in v:
            doc[k] = tomlkit.string(v + "\n", multiline=True)
        else:
            doc[k] = v
    label = f"{e} 封面：改{'、'.join(FIELDS[k] for k in fields)}"
    token, c = wb._write_all({f: tomlkit.dumps(doc)}, label, who, p)
    hub.publish({"type": "cover", "project": p, "episode": e})
    return {"undo": token, "commit": c, "label": label}


@router.post("/api/episodes/{p}/{e}/cover/{k}")
async def upload_cover(p: str, e: str, k: str, request: Request):
    who = _actor(request)
    if k not in KINDS:
        raise HTTPException(400, "只有横屏 h 和竖屏 v")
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
    old = _img(d, k)
    if old:
        old.unlink()
    out = d / "cover" / f"{k}.{EXTS[ct]}"
    out.write_bytes(data)
    workspace.commit([out] + ([old] if old and old != out else []), f"{e} 封面：换{KINDS[k][0]}图", who)
    hub.publish({"type": "cover", "project": p, "episode": e})
    return {"ok": True, "size": _info(out)}


@router.delete("/api/episodes/{p}/{e}/cover/{k}")
def delete_cover(p: str, e: str, k: str, request: Request):
    who = _actor(request)
    d = _dir(p, e)
    g = _img(d, k) if k in KINDS else None
    if not g:
        raise HTTPException(404, "没有这张图")
    g.unlink()
    workspace.commit([g], f"{e} 封面：删掉{KINDS[k][0]}图", who)
    hub.publish({"type": "cover", "project": p, "episode": e})
    return {"ok": True}


@router.get("/api/episodes/{p}/{e}/cover/{k}")
def cover_file(p: str, e: str, k: str, download: int = 0):
    d = _dir(p, e)
    g = _img(d, k) if k in KINDS else None
    if not g:
        raise HTTPException(404, "没有这张图")
    name = f"{p}-{e}-封面-{KINDS[k][0]}{g.suffix}"
    return FileResponse(g, headers={"Cache-Control": "no-cache"}, filename=name if download else None,
                        content_disposition_type="attachment" if download else "inline")
