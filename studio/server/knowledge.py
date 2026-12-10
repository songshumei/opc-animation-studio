"""Read the numbered items of a knowledge map (markdown tables with 编号 and 秒 columns) and estimate
how long each episode's narration would run, so the page can warn when the plan doesn't fit the target length.

Which episode a row belongs to: its 剧集 / 集 / 用在 cell if that names 上集/下集/第N集/epNN, else the nearest heading that does.
上集 = 1st episode, 下集 = 2nd (中集 = 2nd of 3)."""
import re

OVERHEAD = 40  # seconds per episode for the opening hook, transitions and the ending

_EP_WORDS = {"上集": 1, "下集": -1, "中集": 2}


def _ep_of(text: str, n_eps: int):
    m = re.search(r"ep(\d+)", text)
    if m:
        return int(m.group(1))
    m = re.search(r"第\s*([一二三四五六七八九十\d]+)\s*集", text)
    if m:
        v = m.group(1)
        return int(v) if v.isdigit() else "一二三四五六七八九十".index(v) + 1
    for w, i in _EP_WORDS.items():
        if w in text:
            return n_eps if i == -1 else i
    return None


def parse(text: str, n_eps: int = 2):
    items, ctx_ep, header = [], None, None
    for line in text.splitlines():
        if line.startswith("#"):
            e = _ep_of(line, n_eps)
            ctx_ep = e  # a heading without an episode resets the context
            header = None
            continue
        if not line.startswith("|"):
            header = None
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if header is None:
            header = cells
            continue
        if set("".join(cells)) <= set("-: "):
            continue
        if "编号" not in header:
            continue
        row = dict(zip(header, cells))
        sec = row.get("秒", "")
        ep = next((_ep_of(row[h], n_eps) for h in ("剧集", "集", "用在") if row.get(h) and _ep_of(row[h], n_eps)), None)
        items.append({
            "id": row["编号"],
            "title": re.sub(r"\*\*", "", cells[2] if header[1] in ("年份",) and len(cells) > 2 else cells[1])[:60],
            "ep": ep or ctx_ep,
            "secs": float(sec) if re.fullmatch(r"\d+(\.\d+)?", sec) else 0.0,
        })
    return items


def estimate(text: str, n_eps: int, target_minutes: float):
    items = parse(text, n_eps)
    ids = [i["id"] for i in items]
    dup = sorted({x for x in ids if ids.count(x) > 1})
    per = []
    for e in range(1, n_eps + 1):
        mine = [i for i in items if i["ep"] == e]
        secs = sum(i["secs"] for i in mine) + (OVERHEAD if mine else 0)
        ratio = secs / (target_minutes * 60) if target_minutes else 0
        level = "ok" if 0.85 <= ratio <= 1.15 else ("short" if ratio < 0.85 else "long")
        per.append({"ep": f"ep{e:02d}", "items": len(mine), "secs": round(secs), "minutes": round(secs / 60, 1),
                    "target": target_minutes, "level": level})
    orphan = [i["id"] for i in items if not i["ep"] or i["ep"] > n_eps]
    return {"episodes": per, "items": len(items), "duplicates": dup, "unassigned": orphan, "overhead": OVERHEAD}
