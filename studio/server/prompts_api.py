"""提示词 API: the dimension vocabulary for the prompt generators, and the paid AI helpers (polish / translate).

The vocabulary is workspace/library/prompts/vocab.toml (shared by every story, editable).
AI helpers call DeepSeek and cost money: the page must confirm first (confirm_cost); every call is logged
to cache/llm/deepseek.jsonl with its token counts and an estimated cost.
"""
import json
import time
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib
import urllib.request

from fastapi import APIRouter, Body, HTTPException, Request

from .config import CACHE

from paths import LIBRARY, env  # noqa: E402  (studio/pipeline, on sys.path via config)

router = APIRouter()
VOCAB = LIBRARY / "prompts" / "vocab.toml"
LOG = CACHE / "llm" / "deepseek.jsonl"
URL = "https://api.deepseek.com/chat/completions"
# CNY per million tokens (deepseek-chat list price, estimate): input 2, output 8
PRICE_IN, PRICE_OUT = 2.0, 8.0


def _actor(request: Request) -> str:
    from .app import actor
    return actor(request)


@router.get("/api/prompts/vocab")
def vocab():
    if not VOCAB.exists():
        return {}
    try:
        d = tomllib.loads(VOCAB.read_text(encoding="utf-8"))
    except tomllib.TOMLDecodeError as e:
        raise HTTPException(400, f"维度词库 vocab.toml 写错了：{e}")
    out = {}
    for kind, v in d.items():
        # 原型卡片 (presets): each card is also an option of the dimension marked preset = true
        presets = []
        for c in v.get("presets", []):
            roles = []
            for r in c.get("roles", []):
                r = list(r) + [""] * (5 - len(r))
                fill = dict(kv.split("=", 1) for kv in r[4].split(";") if "=" in kv)
                roles.append({"emo": r[0], "name": r[1], "cn": r[2], "en": r[3], "fill": fill, "cat": c.get("cat", "")})
            presets.append({"cat": c.get("cat", ""), "emo": c.get("emo", ""), "roles": roles})
        dims = []
        for x in v.get("dims", []):
            opts = []
            if x.get("preset"):
                opts = [{"v": r["name"], "cn": r["cn"], "en": r["en"], "tag": "", "stick": ""} for c in presets for r in c["roles"]]
            for o in x.get("options", []):
                o = list(o) + [""] * (5 - len(o))
                opts.append({"v": o[0], "cn": o[1], "en": o[2], "tag": o[3], "stick": o[4]})
            dims.append({"key": x["key"], "stick": bool(x.get("stick")), "preset": bool(x.get("preset")), "options": opts})
        sheet = None
        if v.get("sheet_styles"):
            sh = v["sheet_styles"][0]
            trip = lambda xs: [{"v": a, "cn": b, "en": c} for a, b, c in ((list(x) + ["", ""])[:3] for x in xs)]
            sheet = {"styles": trip(sh.get("items", [])), "backgrounds": trip(sh.get("backgrounds", [])),
                     "ratios": trip(sh.get("ratios", [])), "cn": sh.get("cn", ""), "en": sh.get("en", "")}
        out[kind] = {"dims": dims, "segments": v.get("segments", []), "presets": presets, "sheet": sheet}
    return out


SYSTEM = {
    "polish": "你是 AI 绘画和 AI 视频的提示词编辑。用户给你一段按维度拼起来的{kind}描述，有点像清单。"
              "把它改写成一段通顺、具体、有画面感的中文提示词：保留每一个信息点，不删、不改意思，不新增外观设定，"
              "不加画风、镜头、光线（这些在别处写）。只输出改写后的提示词本身，不要解释，不要引号。",
    "translate": "You translate Chinese prompts for AI image / video generation into English. Keep every detail and its meaning; "
                 "use natural, concrete prompt phrasing (comma-separated phrases are fine); do not add style, camera or lighting. "
                 "Output only the English prompt, no quotes, no notes.",
}


@router.post("/api/prompts/ai")
def ai(request: Request, body: dict = Body(...)):
    """op = polish | translate; text = the Chinese prompt. Costs money: needs confirm_cost = true."""
    who = _actor(request)
    if body.get("confirm_cost") is not True:
        raise HTTPException(400, "要花钱：需要在页面上确认后再调用（confirm_cost）")
    op, text = body.get("op"), (body.get("text") or "").strip()
    if op not in SYSTEM or not text:
        raise HTTPException(400, "op 只能是 polish / translate，text 不能空")
    key = env("DEEPSEEK_API_KEY")
    if not key:
        raise HTTPException(400, "没有配置 DEEPSEEK_API_KEY")
    req = urllib.request.Request(URL, method="POST", headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                                 data=json.dumps({"model": "deepseek-chat", "temperature": 0.6 if op == "polish" else 0.2, "messages": [
                                     {"role": "system", "content": SYSTEM[op].format(kind=body.get("kind") or "人物")},
                                     {"role": "user", "content": text}]}).encode())
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            d = json.load(r)
    except Exception as e:  # the key is never part of the message
        raise HTTPException(502, f"DeepSeek 调用失败：{type(e).__name__} {getattr(e, 'code', '')}".strip())
    out = d["choices"][0]["message"]["content"].strip().strip('"“”')
    u = d.get("usage", {})
    cny = (u.get("prompt_tokens", 0) * PRICE_IN + u.get("completion_tokens", 0) * PRICE_OUT) / 1e6
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(json.dumps({"t": time.time(), "who": who, "op": op, "in": u.get("prompt_tokens"), "out": u.get("completion_tokens"), "cny": round(cny, 5)}) + "\n")
    return {"text": out, "cny": round(cny, 4)}
