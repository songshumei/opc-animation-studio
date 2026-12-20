"""Local (no model) analysis of a script JSON:
timing estimate -> timeline -> hook-toolbox rule checks -> ECG data + Markdown.
"""
import re

# Expected tension curves, x = progress 0..1. Names match skills/script-writing/references/zh-CN/structures.md.
TEMPLATES = {
    "onion": [[0, 7], [.08, 5], [.3, 6], [.33, 5], [.6, 8], [.63, 6], [.8, 8], [.88, 10], [.94, 7], [1, 6]],
    "escalation": [[0, 7], [.06, 4], [.2, 5], [.4, 7], [.6, 8], [.8, 10], [.92, 7], [1, 6]],
    "qa_chain": [[0, 7], [.07, 5], [.28, 6], [.32, 7], [.5, 8], [.77, 9], [.82, 7], [1, 7]],
    "turning_point": [[0, 7], [.1, 5], [.35, 7], [.55, 9], [.7, 8], [.88, 7], [1, 8]],
    "cold_open_braid": [[0, 9], [.1, 6], [.3, 7], [.45, 9], [.55, 8], [.7, 7], [.8, 10], [.9, 9], [1, 8]],
}

PARADOX = {"paradox", "stakes", "cold_open", "悖论", "赌注", "冷开场"}
PROMISE = {"promise", "承诺"}


def seg_seconds(seg, lang):
    text = "".join(seg["narration"])
    lines = len(seg["narration"])
    if lang.startswith("zh"):
        chars = len(re.sub(r"[\s，。、：；！？“”‘’（）《》…—,.!?:;\"'()\-]", "", text))
        return chars / 3.8 + 0.6 * lines + 1.0
    words = len(text.split())
    return words / 145 * 60 + 0.4 * lines + 1.0


def interp(points, x):
    for a, b in zip(points, points[1:]):
        if x <= b[0]:
            return a[1] + (b[1] - a[1]) * (x - a[0]) / ((b[0] - a[0]) or 1)
    return points[-1][1]


def timeline(script, lang):
    t, segs = 0.0, []
    for s in script["segments"]:
        d = seg_seconds(s, lang)
        segs.append({**s, "start": t, "dur": d, "end": t + d})
        t += d
    return segs, t


def analyze(script, lang, target_minutes=None):
    segs, dur = timeline(script, lang)
    first_end = segs[0]["end"] if segs else 0
    qinfo = {q["id"]: q for q in script["questions"]}
    opened, closed = {}, {}
    for i, s in enumerate(segs):
        answer_at = s["start"] + s["dur"] * 0.6
        for q in s["closes"]:
            closed[q] = answer_at
        for q in s["opens"]:
            # Cold open: questions land at once. A segment that answers something opens its
            # new questions with the answer (reveal spawns question). Otherwise: on the end hook.
            at = s["start"] if i == 0 else answer_at if s["closes"] else max(s["start"], s["end"] - 3)
            opened.setdefault(q, at)
    qs = []
    for qid, q in qinfo.items():
        if qid not in opened:
            continue
        kind = {"false_lead": "false", "series": "main"}.get(q["kind"], q["kind"])
        qs.append([q["text"], round(opened[qid]), round(closed[qid]) if qid in closed else None, kind])

    planted, paid = {}, {}
    for s in segs:
        for p in s["plants"]:
            planted.setdefault(p, s["start"])
        for p in s["pays"]:
            paid[p] = s["start"]
    labels = {x["id"]: x["label"] for x in script["setups"]}
    setups = [[labels.get(k, k), round(v), round(paid[k])] for k, v in planted.items() if k in paid]

    bands, cur = [], None
    for s in segs:
        if cur and cur[0] == s["layer"]:
            cur[2] = round(s["end"])
        else:
            cur = [s["layer"], round(s["start"]), round(s["end"])]
            bands.append(cur)
    tpl = TEMPLATES.get(script["template"], TEMPLATES["onion"])
    data = {
        "title": script["title"], "dur": round(dur), "tpl": script["template"], "bands": bands,
        "exp": [[round(x * dur), y] for x, y in tpl],
        "beats": [[round(s["start"]), s["beat_label"], s["tension"], s["narration"][0] if s["narration"] else ""] for s in segs],
        "qs": qs, "setups": setups,
        "risk": [[round(s["start"]), s["churn_risk"]] for s in segs] + [[round(dur), segs[-1]["churn_risk"] if segs else 0]],
    }

    # ---- checks: (level, rule, message); level = fail | warn | ok
    out = []

    def add(ok, rule, good, bad, level="fail"):
        out.append(("ok" if ok else level, rule, good if ok else bad))

    def concurrent(t):
        return sum(1 for q in qs if q[1] <= t and (q[2] is None or q[2] > t))

    early = [s for s in segs if s["start"] < 15]
    hooks = {h.lower() for s in early for h in s["hook_types"]}
    add(bool(hooks & PARADOX) and bool(hooks & PROMISE) and all(s["visual"] for s in early), "前 15 秒",
        "有悖论/赌注、承诺和具体画面",
        f"前 15 秒缺：{'悖论或赌注 ' if not hooks & PARADOX else ''}{'承诺 ' if not hooks & PROMISE else ''}（钩子标注：{sorted(hooks)}）")
    if first_end > 45:
        out.append(("warn", "前 15 秒", f"第一段长 {first_end:.0f} 秒，承诺可能落在 15 秒之后，人工确认"))

    weak = [s["id"] for s in segs if not s["end_hook"].strip()]
    add(not weak, "段尾钩子", "每段结尾都有钩子", f"这些段结尾没有钩子：{', '.join(weak)}")

    dead, n, last = [], 0, 0
    ev = sorted([(q[1], 1) for q in qs] + [(q[2] if q[2] is not None else dur + 1, -1) for q in qs])
    for t, v in ev:
        if n == 0 and t > last + 3 and t <= dur:
            dead.append((last, t))
        n += v
        last = t
    if n == 0 and last < dur - 3:  # nothing left open at the end (or no questions at all)
        dead.append((last, dur))
    add(not dead, "悬念真空", "全程至少一个未解问题",
        "没有未解问题的时间段：" + "，".join(f"{mmss(a)}–{mmss(b)}" for a, b in dead))

    # Middle = 20%..70%: after 70% the big answers are supposed to land.
    mid = [concurrent(t) for t in range(int(dur * .2), int(dur * .7), 5)] or [0]
    add(min(mid) >= 2, "并行悬念", f"中段最少同时 {min(mid)} 个未解问题",
        f"中段最少只有 {min(mid)} 个未解问题（要求 ≥2）")

    reveals = {q[2] for q in qs if q[2] is not None}
    for s in segs:
        n = len(s["reveals"])
        reveals |= {round(s["start"] + s["dur"] * (k + 1) / (n + 1)) for k in range(n)}
    reveals = sorted(reveals)
    pts = [0] + reveals + [round(dur)]
    gap, at = max(((b - a, a) for a, b in zip(pts, pts[1:])), default=(0, 0))
    add(gap <= 45, "揭示频率", f"最长 {gap} 秒内必有揭示", f"{mmss(at)} 起 {gap} 秒没有任何揭示（要求 ≤45）")

    mains = [q for q in script["questions"] if q["kind"] == "main" and q["id"] in closed]
    if mains:
        top = max(mains, key=lambda q: q["strength"])
        pos = closed[top["id"]] / dur
        add(pos >= .7, "延迟揭示", f"最强问题“{top['text']}”在 {pos:.0%} 处揭晓",
            f"最强问题“{top['text']}”在 {pos:.0%} 处就揭晓了（要求 ≥70%）")

    layers = {}
    for s in segs:
        layers.setdefault(s["layer"], []).append(s["tension"])
    flat = [k for k, v in layers.items() if max(v) < 7 and len(v) > 1]
    add(not flat, "情绪峰", "每一层都有张力 ≥7 的节拍", f"这些层没有情绪峰：{', '.join(flat)}", "warn")

    cb = script["callback"]
    add(bool(cb["opening_element"].strip()) and any(s["id"] == cb["ending_segment"] for s in segs[len(segs) // 2:]),
        "回扣", f"后半段 {cb['ending_segment']} 回扣开场的“{cb['opening_element']}”", "结尾没有回扣开场")

    long_ex = [f"{s['id']}（{s['dur']:.0f} 秒）" for s in segs if s["kind"] == "exposition" and s["dur"] > 35]
    add(not long_ex, "讲解段", "讲解段都在 35 秒内", "讲解段超过 35 秒：" + "，".join(long_ex))

    unpaid = [labels.get(k, k) for k in planted if k not in paid]
    add(not unpaid, "伏笔回收", f"{len(setups)} 个伏笔全部回收", "伏笔没有回收：" + "，".join(unpaid))

    carry = [q[0] for q in qs if q[2] is None]
    add(bool(carry), "结尾开放问题", f"结尾留了 {len(carry)} 个问题", "结尾没有留下开放问题")
    orphan = [qid for qid in closed if qid not in opened]
    if orphan:
        out.append(("fail", "问题标注", f"这些问题被解开但从未抛出：{', '.join(orphan)}"))

    bg, bat = max(((b["start"] - a["start"], a["start"]) for a, b in zip(segs, segs[1:])), default=(0, 0))
    add(bg <= 40, "节拍间隔", f"节拍最大间隔 {bg:.0f} 秒", f"{mmss(bat)} 起节拍间隔 {bg:.0f} 秒（要求 ≤40）", "warn")

    hi = [s["id"] for s in segs if s["churn_risk"] >= .5]
    add(not hi, "流失风险", "没有高流失风险段", f"预测流失风险 ≥0.5 的段：{', '.join(hi)}")

    dev, wt = 0, 0
    for s in segs:
        e = interp(tpl, s["start"] / dur if dur else 0)
        if abs(s["tension"] - e) > abs(dev):
            dev, wt = s["tension"] - e, s["start"]
    add(abs(dev) < 2.5, "模板偏差", f"和模板最大偏差 {dev:+.1f}",
        f"{mmss(wt)} 张力和模板偏差 {dev:+.1f}，确认是有意为之", "warn")

    if target_minutes:
        r = dur / (target_minutes * 60)
        add(.85 <= r <= 1.15, "时长", f"估算 {mmss(dur)}，目标 {target_minutes} 分钟",
            f"估算 {mmss(dur)}，目标 {target_minutes} 分钟，相差 {abs(r - 1):.0%}", "warn")

    samples = [concurrent(t) for t in range(0, int(dur), 5)] or [0]
    metrics = {"duration": mmss(dur), "questions": len(qs),
               "avg_open": round(sum(samples) / len(samples), 1), "mid_min_open": min(mid),
               "longest_exposition": round(max([s["dur"] for s in segs if s["kind"] == "exposition"] or [0]))}
    return data, out, metrics, segs


def mmss(t):
    return f"{int(t // 60)}:{int(round(t % 60)):02d}"


def checks_md(out, metrics):
    icon = {"ok": "✅", "warn": "⚠️", "fail": "❌"}
    lines = ["# 自动检查", "", "| | 规则 | 结果 |", "|---|---|---|"]
    lines += [f"| {icon[l]} | {r} | {m} |" for l, r, m in out]
    lines += ["", "## 指标", "", "| 指标 | 值 |", "|---|---|",
              f"| 时长（估算） | {metrics['duration']} |", f"| 抛出的问题数 | {metrics['questions']} |",
              f"| 平均同时未解的问题 | {metrics['avg_open']} |", f"| 中段最少同时未解的问题 | {metrics['mid_min_open']} |",
              f"| 最长讲解段 | {metrics['longest_exposition']} 秒 |"]
    return "\n".join(lines) + "\n"


def failures_text(out):
    bad = [f"- [{l}] {r}：{m}" for l, r, m in out if l != "ok"]
    return "\n".join(bad) if bad else "（全部通过）"


def script_md(script, segs):
    q = {x["id"]: x["text"] for x in script["questions"]}
    L = [f"# {script['title']}", "", f"- 一句话：{script['logline']}", f"- 结构模板：{script['template']}",
         f"- 时长（估算）：{mmss(segs[-1]['end']) if segs else '0:00'}", "", "---", ""]
    for s in segs:
        L += [f"## {s['id']} {s['name']} `{s['layer']}` · {mmss(s['start'])}", "", f"[Visual] {s['visual']}", ""]
        L += s["narration"] + [""]
        if s["opens"]:
            L.append("> 抛出：" + "；".join(q.get(i, i) for i in s["opens"]))
        if s["closes"]:
            L.append("> 解开：" + "；".join(q.get(i, i) for i in s["closes"]))
        L.append("")
    if script["fact_flags"]:
        L += ["---", "", "## 事实标注", "", "| 说法 | 状态 | 出处 |", "|---|---|---|"]
        L += [f"| {f['claim']} | {f['status']} | {f['source']} |" for f in script["fact_flags"]]
    return "\n".join(L) + "\n"
