#!/usr/bin/env python3
"""Thin SiliconFlow image client: text-to-image and reference edits, cached and cost-logged.

Identical requests are served from cache (anim/assets/_cache), so re-running a build costs nothing.
Every paid call is appended to anim/assets/_imagegen_log.jsonl with an estimated cost.
"""
import base64
import hashlib
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from paths import CACHE as _C, ROOT as ANIM  # noqa: E402
CACHE = _C / "imagegen" / "files"
LOG = _C / "imagegen" / "log.jsonl"
URL = "https://api.siliconflow.cn/v1/images/generations"
# USD per image, from SiliconFlow's published prices (estimates).
PRICE = {"Tongyi-MAI/Z-Image-Turbo": 0.005, "Qwen/Qwen-Image": 0.042,
         "Qwen/Qwen-Image-Edit-2509": 0.042, "Qwen/Qwen-Image-Edit": 0.042}
BUDGET_USD = float(os.environ.get("IMAGEGEN_BUDGET_USD", "2.0"))


def _key():
    """The image service's key (设置 › AI 接入, route "image"); SILICONFLOW_API_KEY still works."""
    import ai
    try:
        r = ai.route("image")
        if not r.get("manual"):
            return ai.key(r["provider"]["id"])
    except ai.AIError:
        pass
    from paths import env
    return env("SILICONFLOW_API_KEY")


def _url():
    import ai
    try:
        r = ai.route("image")
        if not r.get("manual"):
            return r["provider"]["base_url"].rstrip("/") + "/images/generations"
    except ai.AIError:
        pass
    return URL


def spent():
    if not LOG.exists():
        return 0.0
    return sum(json.loads(l)["usd"] for l in LOG.read_text(encoding="utf-8").splitlines() if l.strip())


def _data_uri(path):
    b = Path(path).read_bytes()
    return "data:image/png;base64," + base64.b64encode(b).decode()


def generate(prompt, out, model="Qwen/Qwen-Image", size="1664x928", seed=None, negative="", refs=(), steps=None, cfg=None):
    """Write one image to `out`. refs: up to 3 local image paths (edit models only)."""
    out = Path(out)
    body = {"model": model, "prompt": prompt, "batch_size": 1}
    if not refs:
        body["image_size"] = size
    if negative:
        body["negative_prompt"] = negative
    if seed is not None:
        body["seed"] = seed
    if steps:
        body["num_inference_steps"] = steps
    if cfg:
        body["cfg"] = cfg
    for i, r in enumerate(refs):
        body["image" if i == 0 else f"image{i + 1}"] = _data_uri(r)
    h = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()[:20]
    cached = CACHE / f"{h}.png"
    if cached.exists():
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(cached.read_bytes())
        return out
    usd = PRICE.get(model, 0.05)
    if spent() + usd > BUDGET_USD:
        raise RuntimeError(f"生图预算用完：已花 {spent():.3f} 美元，上限 {BUDGET_USD} 美元（IMAGEGEN_BUDGET_USD）")
    req = urllib.request.Request(_url(), data=json.dumps(body).encode(), method="POST",
                                 headers={"Authorization": f"Bearer {_key()}", "Content-Type": "application/json"})
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=300) as r:
        res = json.load(r)
    img_url = res["images"][0]["url"]
    with urllib.request.urlopen(img_url, timeout=120) as r:
        data = r.read()
    CACHE.mkdir(parents=True, exist_ok=True)
    cached.write_bytes(data)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(data)
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(json.dumps({"t": time.strftime("%F %T"), "model": model, "out": str(out),
                            "seed": res.get("seed"), "usd": usd, "secs": round(time.time() - t0, 1)}, ensure_ascii=False) + "\n")
    return out
