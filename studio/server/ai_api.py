"""AI 接入: the admin page's API. Providers, keys (masked; stored in local.env), which model each use goes to, a test call,
and what the calls cost. Only admins; keys never leave the server whole."""
from fastapi import APIRouter, Body, HTTPException, Request

import ai  # noqa: E402  (studio/pipeline, on sys.path via config)
from . import config  # noqa: F401

router = APIRouter()


def _admin(request: Request) -> str:
    u = request.state.user
    if u.get("role") != "admin":
        raise HTTPException(403, "只有管理员能管理 AI 接入")
    return u.get("display") or u["name"]


def _view() -> dict:
    d = ai.load()
    return {
        "providers": [{**p, "key": ai.masked(p["id"])} for p in d["providers"]],
        "routes": d["routes"],
        "uses": ai.USES,
    }


@router.get("/api/ai")
def get_ai(request: Request):
    _admin(request)
    return _view()


@router.put("/api/ai")
def put_ai(request: Request, body: dict = Body(...)):
    """body: {providers: [...], routes: {...}} (no keys here)."""
    _admin(request)
    provs = [{k: v for k, v in p.items() if k != "key"} for p in body.get("providers", [])]
    try:
        ai.save({"providers": provs, "routes": body.get("routes", {})})
    except ai.AIError as e:
        raise HTTPException(400, str(e))
    return _view()


@router.put("/api/ai/key")
def put_key(request: Request, body: dict = Body(...)):
    """body: {provider, key}; an empty key removes it."""
    _admin(request)
    pid = body.get("provider", "")
    try:
        ai.provider(pid)
        ai.set_key(pid, body.get("key"))
    except ai.AIError as e:
        raise HTTPException(400, str(e))
    return {"key": ai.masked(pid)}


@router.post("/api/ai/test")
def test(request: Request, body: dict = Body(...)):
    """A one-line call to see that the provider answers. Costs a little: confirm_cost must be true."""
    who = _admin(request)
    if body.get("confirm_cost") is not True:
        raise HTTPException(400, "测试会花一点钱：需要在页面上确认（confirm_cost）")
    pid, model = body.get("provider", ""), body.get("model", "")
    try:
        p = ai.provider(pid)
        if not model:
            raise ai.AIError("先选一个模型")
        if model in (p.get("image_models") or []):
            raise ai.AIError("图片模型不在这里测（会生成一张图、花钱更多）；文字模型才能测")
        r = ai.chat("test", "你是连接测试。只回答：好", "回答一个字：好", provider_id=pid, model=model, max_tokens=16, who=who, timeout=60, thinking="off")
    except ai.AIError as e:
        return {"ok": False, "error": str(e)}
    return {"ok": True, "text": r["text"].strip()[:40], "secs": r["secs"], "cost": r["cost"], "unit": r["unit"]}


@router.get("/api/ai/usage")
def get_usage(request: Request, days: int = 31):
    _admin(request)
    rows = ai.usage(days)
    return {"rows": rows[-500:], "days": days}
