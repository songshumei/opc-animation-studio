"""成片质检结果（studio/pipeline/qc.py 写的 cache/projects/<p>/<e>/qc.json）。

  GET /api/episodes/<p>/<e>/qc  -> {results: [{level, rule, msg, shot}], style, time, stale}
                                   没跑过 -> {results: null}；stale = 成片比质检结果新（导出后还没重新质检）
重新质检：POST /api/episodes/<p>/<e>/run {kind: "qc"}（整集导出完也会自动排一次）。
"""
import json
import time

from . import workspace
from .config import episode_cache

from paths import episode_export  # noqa: E402  (studio/pipeline)
from fastapi import APIRouter

router = APIRouter()


@router.get("/api/episodes/{p}/{e}/qc")
def qc_result(p: str, e: str):
    workspace.check_id(p)
    workspace.check_id(e)
    f = episode_cache(p, e) / "qc.json"
    if not f.exists():
        return {"results": None}
    d = json.loads(f.read_text(encoding="utf-8"))
    v = episode_export(p, e) / "ep.mp4"
    t = f.stat().st_mtime
    return {"results": d["results"], "style": d.get("style"), "time": time.strftime("%m-%d %H:%M", time.localtime(t)),
            "stale": v.exists() and v.stat().st_mtime > t}
