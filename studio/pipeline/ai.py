"""AI services: which providers this computer can call, which one each use goes to, and what the calls cost.

- Settings (not secret): STUDIO_LOCAL/ai.json  {providers: [...], routes: {use: {provider, model} | {manual: true}}}
- Keys (secret): local.env, one line per provider: AI_KEY_<PROVIDER ID>=...  The older names DEEPSEEK_API_KEY,
  SILICONFLOW_API_KEY and ANTHROPIC_API_KEY still work. Keys are never logged, returned or printed whole.
- Every paid call is appended to STUDIO_LOCAL/var/ai_usage.jsonl with its tokens and an estimated cost.

Two kinds of provider: "openai" (any OpenAI-compatible service: DeepSeek, SiliconFlow, Qwen, Kimi, OpenAI, ...)
and "anthropic". Calls go straight over HTTPS (urllib), so no SDK is needed.
"""
import json
import re
import time
import urllib.error
import urllib.request

from paths import LOCAL, ROOT, VAR, env

CONFIG = LOCAL / "ai.json"
USAGE = VAR / "ai_usage.jsonl"
ENV_FILE = ROOT / "local.env"

# what the studio uses AI for; "chat": text in, text out; "image": text to picture
USES = {
    "script": {"name": "剧本引擎（规划、旁白、分镜）", "kind": "chat", "manual": True},
    "polish": {"name": "提示词润色 / 翻译", "kind": "chat"},
    "image": {"name": "生成图片", "kind": "image"},
}
OLD_KEYS = {"deepseek": "DEEPSEEK_API_KEY", "siliconflow": "SILICONFLOW_API_KEY", "anthropic": "ANTHROPIC_API_KEY"}

DEFAULT = {
    "providers": [
        # thinking: the service takes {"thinking": {"type": "enabled" | "disabled"}} (DeepSeek; on by default there)
        {"id": "deepseek", "name": "DeepSeek", "type": "openai", "base_url": "https://api.deepseek.com", "thinking": True,
         # models and peak-hour USD prices per 1M tokens (cache miss) from api-docs.deepseek.com/quick_start/pricing, 2026-12;
         # off-peak is half, so the logged cost is an upper bound
         "models": ["deepseek-flash", "deepseek-v4-pro"],
         "prices": {"deepseek-flash": {"in": 0.3, "out": 1.2}, "deepseek-v4-pro": {"in": 1.32, "out": 3.96}}, "unit": "USD"},
        {"id": "siliconflow", "name": "硅基流动", "type": "openai", "base_url": "https://api.siliconflow.cn/v1",
         "models": ["Qwen/Qwen-Image", "Tongyi-MAI/Z-Image-Turbo", "Qwen/Qwen-Image-Edit-2509"],
         "image_models": ["Qwen/Qwen-Image", "Tongyi-MAI/Z-Image-Turbo", "Qwen/Qwen-Image-Edit-2509"], "prices": {}, "unit": "CNY"},
        {"id": "anthropic", "name": "Anthropic", "type": "anthropic", "base_url": "https://api.anthropic.com",
         "models": [], "prices": {}, "unit": "USD"},   # add the model names you use on the page
    ],
    "routes": {
        "script": {"manual": True},
        "polish": {"provider": "deepseek", "model": "deepseek-flash", "thinking": "off"},
        "image": {"provider": "siliconflow", "model": "Qwen/Qwen-Image"},
    },
}


class AIError(Exception):
    """A call that could not be made or failed; the message never contains a key."""


# ---------- settings ----------
def load() -> dict:
    if CONFIG.exists():
        try:
            d = json.loads(CONFIG.read_text(encoding="utf-8"))
            d.setdefault("providers", [])
            d.setdefault("routes", {})
            for p in d["providers"]:
                p.setdefault("image_models", [])
            for k, v in DEFAULT["routes"].items():
                d["routes"].setdefault(k, v)
            return d
        except ValueError:
            pass
    return json.loads(json.dumps(DEFAULT))


def save(d: dict):
    ids = set()
    for p in d.get("providers", []):
        if not re.fullmatch(r"[a-z0-9_-]{1,32}", p.get("id", "")):
            raise AIError(f"服务编号只能用小写字母、数字、- 和 _：{p.get('id')!r}")
        if p["id"] in ids:
            raise AIError(f"服务编号重复：{p['id']}")
        ids.add(p["id"])
        if p.get("type") not in ("openai", "anthropic"):
            raise AIError(f"{p['id']}：类型只能是 openai（OpenAI 兼容）或 anthropic")
        if not str(p.get("base_url", "")).startswith(("https://", "http://")):
            raise AIError(f"{p['id']}：地址要以 https:// 开头")
    for use, r in d.get("routes", {}).items():
        if use not in USES:
            raise AIError(f"没有这个用途：{use}")
        if not r.get("manual") and r.get("provider") not in ids:
            raise AIError(f"{USES[use]['name']}：选的服务不存在")
        if not r.get("manual"):
            p = next(x for x in d["providers"] if x["id"] == r["provider"])
            is_img = r.get("model") in (p.get("image_models") or [])
            if is_img != (USES[use]["kind"] == "image"):
                raise AIError(f"{USES[use]['name']}：要选{'图片' if USES[use]['kind'] == 'image' else '文字'}模型")
    CONFIG.parent.mkdir(parents=True, exist_ok=True)
    CONFIG.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def provider(pid: str) -> dict:
    for p in load()["providers"]:
        if p["id"] == pid:
            return p
    raise AIError(f"没有这个服务：{pid}")


# ---------- keys (local.env) ----------
def _key_name(pid: str) -> str:
    return "AI_KEY_" + re.sub(r"[^A-Z0-9]", "_", pid.upper())


def key(pid: str) -> str | None:
    return env(_key_name(pid)) or (env(OLD_KEYS[pid]) if pid in OLD_KEYS else None)


def masked(pid: str) -> str | None:
    k = key(pid)
    if not k:
        return None
    return (k[:3] + "…" + k[-4:]) if len(k) > 10 else "…" + k[-2:]


def set_key(pid: str, value: str | None):
    """Write (or with an empty value, remove) the provider's key line in local.env, keeping every other line."""
    name = _key_name(pid)
    value = (value or "").strip()
    if any(c in value for c in "\r\n"):
        raise AIError("key 里不能有换行")
    lines = ENV_FILE.read_text(encoding="utf-8").splitlines() if ENV_FILE.exists() else []
    lines = [l for l in lines if not l.strip().startswith(name + "=")]
    if value:
        lines.append(f"{name}={value}")
    ENV_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")
    try:
        ENV_FILE.chmod(0o600)
    except OSError:
        pass
    import os
    os.environ.pop(name, None)   # env() looks at the environment first: let the file win from now on


# ---------- calls ----------
def route(use: str) -> dict:
    r = load()["routes"].get(use) or {}
    if r.get("manual"):
        return {"manual": True}
    p = provider(r.get("provider", ""))
    return {"provider": p, "model": r.get("model") or (p.get("models") or [""])[0], "thinking": r.get("thinking") or "default"}


def _post(url: str, headers: dict, body: dict, timeout: int):
    req = urllib.request.Request(url, method="POST", data=json.dumps(body).encode(), headers={"Content-Type": "application/json", **headers})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            msg = json.load(e).get("error", {})
            msg = msg.get("message") if isinstance(msg, dict) else str(msg)
        except Exception:
            msg = ""
        raise AIError(f"服务返回 {e.code}{'：' + msg[:200] if msg else ''}")
    except urllib.error.URLError as e:
        raise AIError(f"连不上服务：{e.reason}")
    except TimeoutError:
        raise AIError("服务超时没有回应")


def cost(p: dict, model: str, tin: int, tout: int) -> float | None:
    pr = (p.get("prices") or {}).get(model)
    if not pr:
        return None
    return round((tin * pr.get("in", 0) + tout * pr.get("out", 0)) / 1e6, 6)


def log(use: str, p: dict, model: str, tin: int, tout: int, who: str = "", secs: float = 0, note: str = ""):
    c = cost(p, model, tin, tout)
    USAGE.parent.mkdir(parents=True, exist_ok=True)
    with USAGE.open("a", encoding="utf-8") as f:
        f.write(json.dumps({"t": round(time.time()), "use": use, "provider": p["id"], "model": model, "in": tin, "out": tout,
                            "cost": c, "unit": p.get("unit", "CNY"), "who": who, "secs": round(secs, 1), "note": note}, ensure_ascii=False) + "\n")
    return c


def chat(use: str, system: str, user: str, *, json_out=False, temperature=None, max_tokens=8000, who="", timeout=300,
         provider_id: str | None = None, model: str | None = None, thinking: str | None = None) -> dict:
    """One text call for `use` (or the given provider and model). Returns {text, in, out, cost, unit, model, provider}.
    thinking: "off" | "on" | "default" (the use's setting when not given); sent only to services marked as taking it."""
    if provider_id:
        p, m = provider(provider_id), model or ""
        thinking = thinking or "default"
    else:
        r = route(use)
        if r.get("manual"):
            raise AIError(f"{USES[use]['name']} 设成了「手动」，不调 API")
        p, m = r["provider"], model or r["model"]
        thinking = thinking or r.get("thinking") or "default"
    k = key(p["id"])
    if not k:
        raise AIError(f"{p['name']} 还没有填 key（设置 › AI 接入）")
    t0 = time.time()
    base = p["base_url"].rstrip("/")
    if p["type"] == "anthropic":
        body = {"model": m, "max_tokens": max_tokens, "system": system, "messages": [{"role": "user", "content": user}]}
        if temperature is not None:
            body["temperature"] = temperature
        d = _post(base + "/v1/messages", {"x-api-key": k, "anthropic-version": "2023-06-01"}, body, timeout)
        text = "".join(b.get("text", "") for b in d.get("content", []) if b.get("type") == "text")
        u = d.get("usage", {})
        tin, tout = u.get("input_tokens", 0), u.get("output_tokens", 0)
    else:
        body = {"model": m, "max_tokens": max_tokens, "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
        if temperature is not None:
            body["temperature"] = temperature
        if json_out:
            body["response_format"] = {"type": "json_object"}
        if p.get("thinking") and thinking in ("on", "off"):
            body["thinking"] = {"type": "enabled" if thinking == "on" else "disabled"}
        if p.get("thinking") and thinking != "off":   # the reasoning counts as output: leave room for the answer after it
            body["max_tokens"] = max(max_tokens, 32000)
        d = _post(base + "/chat/completions", {"Authorization": f"Bearer {k}"}, body, timeout)
        try:
            text = d["choices"][0]["message"]["content"] or ""
        except (KeyError, IndexError):
            raise AIError("服务的回答格式不对（没有 choices）")
        u = d.get("usage", {})
        tin, tout = u.get("prompt_tokens", 0), u.get("completion_tokens", 0)
    c = log(use, p, m, tin, tout, who, time.time() - t0)
    return {"text": text, "in": tin, "out": tout, "cost": c, "unit": p.get("unit", "CNY"), "model": m, "provider": p["id"], "secs": round(time.time() - t0, 1)}


def usage(days: int = 31) -> list[dict]:
    if not USAGE.exists():
        return []
    since = time.time() - days * 86400
    out = []
    for line in USAGE.read_text(encoding="utf-8").splitlines():
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if r.get("t", 0) >= since:
            out.append(r)
    return out
