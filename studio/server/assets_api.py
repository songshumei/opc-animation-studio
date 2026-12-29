"""资产库 API: the global asset library (studio/pipeline/assets.py) for the 资产 panel and asset tabs.

Images are made in background threads (one at a time per asset); the page hears {"type": "assets"} when anything changes.
"""
import threading
import time

from fastapi import APIRouter, Body, HTTPException, Request
from fastapi.responses import FileResponse, Response

from . import hub
from .config import PROJECTS

import assets as A  # noqa: E402  (studio/pipeline, on sys.path via config)

router = APIRouter()
_busy: dict[str, dict] = {}   # "<id>/<style>" -> {"what": "...", "since": t} while an image is being made
_errors: dict[str, str] = {}  # "<id>/<style>" -> last error


def _actor(request: Request) -> str:
    from .app import actor
    return actor(request)


def _changed():
    hub.publish({"type": "assets"})
    hub.publish({"type": "history"})  # the library is in the workspace: 版本 shows the change


def _wrap(fn):
    try:
        return fn()
    except A.AssetError as e:
        raise HTTPException(400, str(e))


def _view(aid, a, style, used):
    out = {"id": aid, **a, "used": used.get(aid, []), "styles": {}}
    for st in A.load()["styles"]:
        m = A.meta(aid, st)
        out["styles"][st] = {"state": A.state(aid, st), "images": A.images(aid, st), "by": m.get("by"),
                             "info": m.get("images", {}), "busy": _busy.get(f"{aid}/{st}"), "error": _errors.get(f"{aid}/{st}")}
    return out


@router.get("/api/assets")
def list_assets(project: str | None = None):
    d = A.load()
    used = A.usage(PROJECTS)
    style = A.style_of_project(project) if project else None
    # what the project's scenes ask for by name (script.toml [[scene]] assets) and whether the library has it
    wanted = {}
    if project:
        try:
            import tomllib
        except ModuleNotFoundError:   # Python 3.10
            import tomli as tomllib
        for f in (PROJECTS / project / "episodes").glob("*/script.toml"):
            try:
                sc = tomllib.loads(f.read_text(encoding="utf-8")).get("scene", [])
            except Exception:
                continue
            for s in sc:
                for n in s.get("assets", []):
                    wanted.setdefault(n, {"name": n, "id": A.find(n), "scenes": []})["scenes"].append(f"{f.parent.name}/{s['id']}")
    # a project drawn with 火柴人 shots judges its characters in the "stick" style (the engine draws them), whatever its art_style
    char_style = None
    if project and any('template = "stick"' in f.read_text(encoding="utf-8")
                       for f in (PROJECTS / project / "episodes").glob("*/shots/*.toml")):
        char_style = "stick"
    elif project and any('asset = "' in t and ('template = "actor"' in t or 'template = "army3d"' in t)
                         for t in (f.read_text(encoding="utf-8") for f in (PROJECTS / project / "episodes").glob("*/shots/*.toml"))):
        char_style = "actor"   # people with a character card (cards.py)
    return {"styles": d["styles"], "groups": d["groups"], "style": style, "char_style": char_style,
            "assets": [_view(k, v, style, used) for k, v in d["assets"].items()], "wanted": list(wanted.values())}


@router.post("/api/assets")
def create_asset(request: Request, body: dict = Body(...)):
    _actor(request)
    aid = _wrap(lambda: A.create(body.get("kind", "角色"), body.get("name", ""), body.get("look", ""), body.get("scope", "公共"),
                                 body.get("en", ""), body.get("era", ""), body.get("group"), aid=body.get("id") or None,
                                 extra=body.get("extra")))
    _changed()
    return {"id": aid}


@router.patch("/api/assets/{aid}")
def update_asset(aid: str, request: Request, body: dict = Body(...)):
    _actor(request)
    _wrap(lambda: A.update(aid, body))
    _changed()
    return {"ok": True}


@router.post("/api/assets/{aid}/final")
def final_asset(aid: str, request: Request, body: dict = Body(...)):
    who = _actor(request)
    _wrap(lambda: A.set_final(aid, body["style"], bool(body.get("on", True)), who))
    _changed()
    return {"ok": True}


@router.post("/api/assets-final")
def final_many(request: Request, body: dict = Body(...)):
    """批量定稿 / 取消定稿: {"items": [{"id", "style"}], "on": bool}. Assets with no image in that style are skipped."""
    who = _actor(request)
    on, done, skipped = bool(body.get("on", True)), [], []
    for it in body.get("items") or []:
        try:
            A.set_final(it["id"], it["style"], on, who)
            done.append(it["id"])
        except (A.AssetError, KeyError):
            skipped.append(it.get("id"))
    _changed()
    return {"done": done, "skipped": skipped}


COST_MSG = "生图要花钱：需要在页面上确认后再调用（confirm_cost）"


def _run(aid, style, what, fn):
    key = f"{aid}/{style}"
    if key in _busy:
        raise HTTPException(409, f"这个资产正在{_busy[key]['what']}，等它做完")
    _busy[key] = {"what": what, "since": time.time()}
    _errors.pop(key, None)
    hub.publish({"type": "assets"})

    def go():
        try:
            fn()
        except Exception as e:  # balance, network, budget, cut-out failure
            msg = str(e)
            if "402" in msg or "balance" in msg.lower():
                msg = "生图余额不足"
            _errors[key] = msg[:200]
        finally:
            _busy.pop(key, None)
            _changed()

    threading.Thread(target=go, daemon=True).start()
    return {"started": True}


@router.post("/api/assets/{aid}/generate")
def generate_asset(aid: str, request: Request, body: dict = Body(...)):
    _actor(request)
    engine = (A.load()["styles"].get(body.get("style")) or {}).get("engine")
    if body.get("confirm_cost") is not True and not engine:  # an engine style renders locally: no cost
        raise HTTPException(400, COST_MSG)
    if aid not in A.load()["assets"]:
        raise HTTPException(404, "没有这个资产")
    style, seed = body["style"], body.get("seed")
    return _run(aid, style, "生成", lambda: A.generate(aid, style, seed))


@router.post("/api/assets/{aid}/variant")
def variant_asset(aid: str, request: Request, body: dict = Body(...)):
    _actor(request)
    if body.get("confirm_cost") is not True:
        raise HTTPException(400, COST_MSG)
    style, name, change = body["style"], (body.get("name") or "").strip(), (body.get("change") or "").strip()
    if (A.load()["styles"].get(style) or {}).get("engine"):
        raise HTTPException(400, "火柴人画风的姿势由引擎现场摆，不需要加变体")
    if not name or not change:
        raise HTTPException(400, "要写名字和要改什么")
    if A.state(aid, style) == "missing":
        raise HTTPException(400, "先生成主图")
    return _run(aid, style, "加变体", lambda: A.variant(aid, style, name, change))


@router.delete("/api/assets/{aid}/image")
def delete_image(aid: str, style: str, file: str, request: Request):
    _actor(request)
    _wrap(lambda: A.delete_image(aid, style, file))
    _changed()
    return {"ok": True}


@router.get("/api/assets/{aid}/{style}/{file}")
def asset_file(aid: str, style: str, file: str, request: Request):
    if "/" in file or ".." in aid + style + file:
        raise HTTPException(400, "路径不对")
    p = A.resolve(aid, style, file)
    if not p:
        raise HTTPException(404, "没有这张图")
    # pictures are big (often ~2 MB): when the page asks again and the file has not changed, answer "not modified"
    # instead of sending it all again (each reload of the workbench re-asks for every picture it shows)
    st = p.stat()
    etag = f'"{st.st_mtime_ns:x}-{st.st_size:x}"'
    headers = {"Cache-Control": "no-cache", "ETag": etag}
    if etag in request.headers.get("if-none-match", ""):
        return Response(status_code=304, headers=headers)
    return FileResponse(p, headers=headers)


# ---------------- groups ----------------

@router.post("/api/asset-groups")
def add_group(request: Request, body: dict = Body(...)):
    _actor(request)
    gid = _wrap(lambda: A.group_add((body.get("name") or "").strip() or "新分组"))
    _changed()
    return {"id": gid}


@router.patch("/api/asset-groups/{gid}")
def edit_group(gid: str, request: Request, body: dict = Body(...)):
    _actor(request)
    if "name" in body:
        _wrap(lambda: A.group_rename(gid, body["name"].strip()))
    if "move" in body:
        _wrap(lambda: A.group_move(gid, int(body["move"])))
    _changed()
    return {"ok": True}


@router.delete("/api/asset-groups/{gid}")
def del_group(gid: str, request: Request):
    _actor(request)
    _wrap(lambda: A.group_delete(gid))
    _changed()
    return {"ok": True}
