#!/usr/bin/env python3
"""Smoke test of an installed studio (CI runs it on Linux, macOS and Windows after the one-line install).

  <venv python> studio/tools/smoke.py          网页、示例项目、帮助、配音、静帧渲染、质检
  <venv python> studio/tools/smoke.py --full   再加：出整集草稿（渲染 + 拼接 + 混音），慢

The server must be running (studio.py start). Exits non-zero at the first failure.
"""
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.stdout.reconfigure(encoding="utf-8", errors="replace")   # Windows: a pipe is cp1252 otherwise
os.environ["PYTHONUTF8"] = "1"   # and for the build.py it starts
sys.path.insert(0, str(ROOT / "studio" / "pipeline"))
sys.path.insert(0, str(ROOT / "studio" / "tools"))
import studio as launcher  # noqa: E402

BASE = launcher.url()
P, E = "demo-zhou", "ep01"
failed = []


def step(name):
    def wrap(fn):
        t0 = time.time()
        try:
            note = fn()
            print(f"✓ {name}  ({time.time() - t0:.1f}s){'  ' + note if note else ''}", flush=True)
        except Exception as e:  # noqa: BLE001
            print(f"✗ {name}: {type(e).__name__}: {e}", flush=True)
            failed.append(name)
        return fn
    return wrap


def get(path, raw=False):
    with urllib.request.urlopen(BASE + path, timeout=60) as r:
        b = r.read()
    return b if raw else json.loads(b)


@step("网页首页")
def _():
    html = get("/", raw=True).decode("utf-8")
    assert "<div id=\"root\"" in html or "id=root" in html or "<script" in html, html[:200]


@step("项目列表里有示例")
def _():
    names = json.dumps(get("/api/projects"), ensure_ascii=False)
    assert P in names, names[:300]


@step("帮助：使用手册")
def _():
    for lang, head in (("zh-CN", "# 使用手册"), ("en", "# User guide")):
        t = get(f"/files/docs/{lang}/user-guide.md", raw=True).decode("utf-8")
        assert t.startswith(head), (lang, t[:80])


@step("制作流程：示例前几步已确认")
def _():
    f = get(f"/api/wb/{P}")["flow"]
    ok = {n["key"] for n in f["project"] + f["episodes"][0]["nodes"] if n.get("approved")}
    want = {"knowledge", "story", f"{E}.segments", f"{E}.scenes", f"{E}.lines"}
    assert want <= ok, f"没确认：{want - ok}"


def build(*args, timeout=3600):
    r = subprocess.run([sys.executable, str(ROOT / "studio/pipeline/build.py"), f"{P}/{E}", "--no-image", *args],
                       cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    if r.returncode:
        raise RuntimeError((r.stdout + r.stderr)[-1500:])
    return r.stdout


@step("配音 + 渲染静帧（edge-tts、Node、Remotion、Chrome）")
def _():
    out = build("--stills")
    from paths import episode_cache
    pngs = list((episode_cache(P, E) / "stills").glob("*.png"))
    voices = list(episode_cache(P, E).rglob("*.mp3")) + list(episode_cache(P, E).rglob("*.wav"))
    assert len(pngs) >= 9, f"只有 {len(pngs)} 张静帧\n{out[-800:]}"
    assert voices, "没有配音文件"
    return f"{len(pngs)} 张静帧，{len(voices)} 个音频"


@step("质检（计划部分）：字体字符表、白板账本")
def _():
    import qc
    qc.run(P, E, plan_only=True)
    from paths import episode_cache
    res = json.loads((episode_cache(P, E) / "qc.json").read_text(encoding="utf-8"))["results"]
    bad = [r for r in res if "读不出" in json.dumps(r, ensure_ascii=False)]
    assert not bad, bad
    for font in qc.FONTS.values() if isinstance(qc.FONTS, dict) else qc.FONTS:
        assert len(qc.charset(font)) > 5000, f"{font.name} 字符表读不出来"
    return f"{len(res)} 条结果"


if "--full" in sys.argv:
    @step("整集草稿：渲染 + 拼接 + 混音")
    def _():
        build("--draft")
        from paths import episode_cache
        v = episode_cache(P, E) / "ep-draft.mp4"
        assert v.is_file() and v.stat().st_size > 100_000, v
        import qc
        dur, has_v, has_a = qc.probe(v)
        assert has_v and has_a and 40 < dur < 60, (dur, has_v, has_a)
        return f"{dur:.1f} 秒，有画面有声音"


@step("版本管理（工作区 git）")
def _():
    r = subprocess.run(["git", "-C", str(launcher.WS), "log", "--oneline", "-1"], capture_output=True, text=True, encoding="utf-8")
    assert r.returncode == 0 and "工作区初始版本" in r.stdout, r.stdout + r.stderr


print(f"\n{'全部通过' if not failed else '失败：' + '、'.join(failed)}")
sys.exit(1 if failed else 0)
