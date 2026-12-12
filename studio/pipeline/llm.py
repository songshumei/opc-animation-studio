"""Model backends.

- ManualBackend: writes each request to <dir>/_requests/<step>.prompt.md and waits
  for <step>.response.json (or .md). Someone (a person, or an AI coding assistant
  in a session) writes the response. Costs nothing; used for validation.
- ApiBackend: calls a model through the Anthropic SDK (LLM_MODEL in .env). Needs `pip install anthropic`
  and credentials (`ant auth login`, or ANTHROPIC_API_KEY).
"""
import json
import time
from pathlib import Path

from paths import env  # noqa: E402

MODEL = env("LLM_MODEL")   # the model name: set LLM_MODEL in .env (see .env.example)


class Waiting(Exception):
    """Raised when a manual-mode response file has not been written yet."""


class ManualBackend:
    name = "manual"

    def call(self, *, step, system, user, schema=None, web=False, effort="high", workdir: Path):
        req = workdir / "_requests"
        req.mkdir(parents=True, exist_ok=True)
        ext = "json" if schema else "md"
        resp = req / f"{step}.response.{ext}"
        if resp.exists() and resp.stat().st_size > 0:
            return resp.read_text(encoding="utf-8")
        parts = [
            f"# 请求：{step}",
            f"- 回答写到：`{resp}`",
            f"- 格式：{'JSON，必须符合下面的 schema' if schema else 'Markdown'}",
            f"- 联网搜索：{'需要' if web else '不需要'}",
            f"- 思考强度：{effort}",
            "", "## System", "", system, "", "## User", "", user,
        ]
        if schema:
            parts += ["", "## Schema", "", "```json", json.dumps(schema, ensure_ascii=False, indent=1), "```"]
        (req / f"{step}.prompt.md").write_text("\n".join(parts), encoding="utf-8")
        raise Waiting(str(resp))


class ApiBackend:
    name = "api"

    def __init__(self, model=MODEL):
        if not model:
            raise SystemExit("API 模式要先在 .env 写 LLM_MODEL=<模型名>（见 .env.example）")
        import anthropic  # imported here so manual mode works without the SDK
        self.anthropic = anthropic
        self.client = anthropic.Anthropic()
        self.model = model

    def call(self, *, step, system, user, schema=None, web=False, effort="high", workdir: Path):
        a = self.anthropic
        kwargs = dict(
            model=self.model,
            max_tokens=64000,
            # Stable system prompt (role + hook toolbox + templates) is cached and
            # shared by every step of every series.
            system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            thinking={"type": "adaptive"},
            output_config={"effort": effort},
            # Server-side refusal fallback: if the model declines, the API re-runs
            # the request on a fallback model chosen by refusal category.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
        if schema:
            kwargs["output_config"]["format"] = {"type": "json_schema", "schema": schema}
        if web:
            kwargs["tools"] = [{"type": "web_search_20260318", "name": "web_search", "max_uses": 20}]

        messages = [{"role": "user", "content": user}]
        container = None
        t0 = time.time()
        for _ in range(6):  # resumes for pause_turn
            if container:
                kwargs["container"] = container
            try:
                with self.client.beta.messages.stream(messages=messages, **kwargs) as stream:
                    msg = stream.get_final_message()
            except a.AuthenticationError:
                raise SystemExit("API 认证失败：运行 `ant auth login`，或设置 ANTHROPIC_API_KEY")
            except a.RateLimitError:
                raise SystemExit("API 限流（SDK 已自动重试），稍后再跑")
            except a.APIStatusError as e:
                raise SystemExit(f"API 错误 {e.status_code}: {e.message}")
            except a.APIConnectionError:
                raise SystemExit("连不上 API，检查网络")
            if getattr(msg, "container", None):
                container = msg.container.id
            if msg.stop_reason != "pause_turn":
                break
            messages.append({"role": "assistant", "content": msg.content})

        self._log(workdir, step, msg, time.time() - t0)
        if msg.stop_reason == "refusal":
            d = msg.stop_details
            raise SystemExit(f"{step}: 模型拒绝了这个请求（{d.category if d else '未知'}）")
        if msg.stop_reason == "max_tokens":
            raise SystemExit(f"{step}: 输出被 max_tokens 截断")
        if msg.stop_reason == "pause_turn":
            raise SystemExit(f"{step}: 联网搜索恢复 6 次后仍未完成")
        return "".join(b.text for b in msg.content if b.type == "text")

    def _log(self, workdir, step, msg, secs):
        u = msg.usage
        row = {
            "step": step, "model": msg.model, "secs": round(secs, 1), "request_id": msg._request_id,
            "input": u.input_tokens, "output": u.output_tokens,
            "cache_read": u.cache_read_input_tokens or 0, "cache_write": u.cache_creation_input_tokens or 0,
        }
        with open(workdir / "_usage.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(row) + "\n")


class OpenAIBackend:
    """Any OpenAI-compatible service (DeepSeek, Qwen, Kimi, ...), chosen in 设置 › AI 接入 for the 剧本引擎 use.
    JSON steps ask for a JSON object (the schema goes in the system prompt); there is no web search, so a step that
    wants one is told to answer from what the model knows and mark what it is unsure of."""
    name = "api"

    def __init__(self, provider_id, model, thinking="default"):
        self.pid, self.model, self.thinking = provider_id, model, thinking

    def call(self, *, step, system, user, schema=None, web=False, effort="high", workdir: Path):
        import ai
        if schema:
            system += ("\n\n## 输出格式\n只输出一个 JSON 对象（不要 Markdown 代码块、不要解释），必须符合这个 JSON Schema：\n"
                       + json.dumps(schema, ensure_ascii=False))
        if web:
            user += "\n\n（注意：这一步本该联网查资料，但这个模型不能联网。只凭你已有的知识回答，不确定的地方明确标出来。）"
        try:
            r = ai.chat("script", system, user, json_out=bool(schema), max_tokens=8000, who="engine",
                        provider_id=self.pid, model=self.model, timeout=600, thinking=self.thinking)
        except ai.AIError as e:
            raise SystemExit(f"{step}: {e}")
        with open(workdir / "_usage.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps({"step": step, "model": r["model"], "secs": r["secs"], "input": r["in"], "output": r["out"],
                                "cost": r["cost"], "unit": r["unit"]}) + "\n")
        text = r["text"].strip()
        if schema and text.startswith("```"):   # some models wrap JSON in a code block anyway
            text = text.strip("`").removeprefix("json").strip()
        return text


def make(name):
    """manual: requests as files, answered by a person or an AI session. api: the service chosen for 剧本引擎 in
    设置 › AI 接入 (an Anthropic one goes through the SDK as before; any other through the OpenAI-compatible API)."""
    if name != "api":
        return ManualBackend()
    import os
    import ai
    try:
        r = ai.route("script")
    except ai.AIError as e:
        raise SystemExit(f"剧本引擎：{e}")
    if r.get("manual"):
        if MODEL:   # the older setup: LLM_MODEL in .env + Anthropic credentials
            return ApiBackend()
        raise SystemExit("剧本引擎在 设置 › AI 接入 里设成了「手动」：选一个服务和模型，或者不加 --backend api")
    p, model = r["provider"], r["model"]
    if p["type"] == "anthropic":
        k = ai.key(p["id"])
        if k:
            os.environ["ANTHROPIC_API_KEY"] = k
        if p["base_url"].rstrip("/") != "https://api.anthropic.com":
            os.environ["ANTHROPIC_BASE_URL"] = p["base_url"]
        return ApiBackend(model)
    return OpenAIBackend(p["id"], model, r.get("thinking", "default"))
