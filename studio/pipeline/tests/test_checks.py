"""python3 pipeline/tests/test_checks.py — the v2 fixture should pass; damaged copies should fail."""
import copy
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
import checks  # noqa: E402
import schemas  # noqa: E402

base = json.loads((Path(__file__).parent / "fixtures" / "zhou-ep01-v2.json").read_text(encoding="utf-8"))


def fails(script):
    _, out, metrics, _ = checks.analyze(script, "zh", 6)
    return {r for l, r, _ in out if l == "fail"}, out, metrics


def damaged(fn):
    s = copy.deepcopy(base)
    fn(s)
    return s


assert not schemas.validate(base, schemas.SCRIPT), schemas.validate(base, schemas.SCRIPT)
f, out, metrics = fails(base)
print(checks.checks_md(out, metrics))
assert not f, f"v2 should pass, failed: {f}"

seg = lambda s, i: next(x for x in s["segments"] if x["id"] == i)
cases = {
    "前 15 秒": lambda s: seg(s, "01").update(hook_types=["mystery_object"]),
    "段尾钩子": lambda s: seg(s, "04").update(end_hook=""),
    "延迟揭示": lambda s: (seg(s, "09").update(closes=["q6", "q9"]), seg(s, "04").update(closes=["q5", "q4"])),
    "伏笔回收": lambda s: seg(s, "09").update(pays=[]),
    "结尾开放问题": lambda s: (seg(s, "10").update(opens=[]), seg(s, "11").update(opens=[])),
    "回扣": lambda s: s["callback"].update(ending_segment="02"),
    "讲解段": lambda s: seg(s, "08").update(narration=seg(s, "08")["narration"] * 3),
    "流失风险": lambda s: seg(s, "08").update(churn_risk=.6),
    "悬念真空": lambda s: [x.update(opens=[], closes=[]) for x in s["segments"]],
}
for rule, fn in cases.items():
    f, *_ = fails(damaged(fn))
    assert rule in f, f"damaging for '{rule}' was not caught (failed: {f})"
    print(f"✔ 能抓到：{rule}")
# the preview tells every shot its clock (2027-01-02: without it the block look ran shots at twice the speed, subtitles gone halfway)
import pathlib, re
pv = (pathlib.Path(__file__).resolve().parents[2] / "web" / "src" / "player.tsx").read_text(encoding="utf-8")
n = len(re.findall(r"draft: blocks", pv))
assert n == 2 and "draft: true" not in pv and len(re.findall(r"draft: blocks, step: STEP", pv)) == n, "player.tsx: a shot is drawn without step: STEP"
print("✔ 预览里每个镜头的时钟和播放器一致")
# hopping and clapping for joy is counted, whoever does it and with the whole body or only the arms (2027-01-02)
import qc
man = lambda **a: {"id": "x", "_spec": {"template": "army3d", "params": {"leaders": [{"acts": [a]}]}}}
assert len(qc.glee_shots([man(do="cheer"), man(do="sit", arms="cheer"), man(do=["bow", "jump"]), man(do="bow"), man(do="stand", arms="wave")])) == 3
print("✔ 蹦跳拍手的镜头数得对")
print("全部通过")
