#!/usr/bin/env python3
"""Historical borders -> a hex grid that changes owner over time (疆域格子地图).

  python3 -I studio/pipeline/hexmap.py <cliopatria.geojson> <natural-earth-geojson-dir> [name]

Reads library/geo/hexmap/<name>.toml (default zhou): the grid, state names / colours / capitals, city coordinates,
[[fix]] re-divisions by city ownership, [[check]] historical assertions.
Writes studio/render/public/geo/hexmap-<name>.json (for the hexmap template) and library/geo/hexmap/<name>-check.md
(the check report). Borders: Seshat Cliopatria (CC BY 4.0); land and rivers: Natural Earth (public domain).
No third-party geometry library: point-in-polygon by ray casting with bounding-box prefilters.
"""
import json
import re
import math
import sys
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from paths import PUBLIC, STUDIO  # noqa: E402

LIB = STUDIO.parent / "library" / "geo" / "hexmap"
# owner of a cell: one char of CHARS ("." = nobody), or two when more than len(CHARS) states are used
CHARS = "".join(chr(c) for c in range(33, 127) if chr(c) not in '."\\')
NEUTRAL = "#9a917f"   # neighbours the source draws without a colour


def rings_of(geom):
    """[(bbox, [outer, hole, ...])] for a Polygon / MultiPolygon, rings as lists of (lon, lat)."""
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    out = []
    for poly in polys:
        rs = [[(p[0], p[1]) for p in r] for r in poly]
        xs = [p[0] for p in rs[0]]
        ys = [p[1] for p in rs[0]]
        out.append(((min(xs), min(ys), max(xs), max(ys)), rs))
    return out


def in_ring(x, y, r):
    c = False
    j = len(r) - 1
    for i in range(len(r)):
        xi, yi = r[i]
        xj, yj = r[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


def in_shape(x, y, shape):
    for (x0, y0, x1, y1), rs in shape:
        if x0 <= x <= x1 and y0 <= y <= y1 and in_ring(x, y, rs[0]) and not any(in_ring(x, y, h) for h in rs[1:]):
            return True
    return False


def area(shape):
    a = 0.0
    for _, rs in shape:
        r = rs[0]
        a += abs(sum(r[i][0] * r[i - 1][1] - r[i - 1][0] * r[i][1] for i in range(len(r)))) / 2
    return a


def km(a, b):
    mx = math.cos(math.radians((a[1] + b[1]) / 2))
    return 111.0 * math.hypot((a[0] - b[0]) * mx, a[1] - b[1])


def main():
    clio_path, ne_dir = Path(sys.argv[1]), Path(sys.argv[2])
    name = sys.argv[3] if len(sys.argv) > 3 else "zhou"
    cfg = tomllib.loads((LIB / f"{name}.toml").read_text(encoding="utf-8"))
    g = cfg["grid"]
    lon0, lon1, lat0, lat1 = g["bbox"]
    K, R = g["K"], g["R"]
    cx = math.cos(math.radians((lat0 + lat1) / 2))
    W, H = (lon1 - lon0) * K * cx, (lat1 - lat0) * K
    proj = lambda lon, lat: ((lon - lon0) * K * cx, (lat1 - lat) * K)          # noqa: E731
    unproj = lambda x, y: (lon0 + x / (K * cx), lat1 - y / K)                  # noqa: E731
    places = cfg["places"]
    states_cfg = cfg["states"]

    # land
    land = []
    for f in json.loads((ne_dir / "ne_50m_land.geojson").read_text(encoding="utf-8"))["features"]:
        for bb, rs in rings_of(f["geometry"]):
            if bb[2] > lon0 and bb[0] < lon1 and bb[3] > lat0 and bb[1] < lat1:
                land.append((bb, rs))
    # the grid: pointy-top hexes, rows 1.5 R apart, columns √3 R apart, odd rows shifted half a column
    cells = []
    dx, dy = math.sqrt(3) * R, 1.5 * R
    row = 0
    y = R
    while y < H:
        x = dx / 2 + (dx / 2 if row % 2 else 0)
        while x < W:
            lon, lat = unproj(x, y)
            if in_shape(lon, lat, land):
                cells.append((round(x, 1), round(y, 1), lon, lat, row, round((x - dx / 2 - (dx / 2 if row % 2 else 0)) / dx)))
            x += dx
        y += dy
        row += 1
    print(f"格子：{len(cells)} 个陆地格（半径 {R}px）")

    # Cliopatria polities around here, inside the years asked for
    y0, y1 = g["years"]
    pol = []
    auto = g.get("auto_states", False)    # states not in [states] get their name and the source's tint
    for f in json.loads(clio_path.read_text(encoding="utf-8"))["features"]:
        p = f["properties"]
        if p["FromYear"] > y1 or p["ToYear"] < y0 or not f["geometry"]:
            continue
        shape = rings_of(f["geometry"])
        bx0 = min(b[0] for b, _ in shape); by0 = min(b[1] for b, _ in shape)
        bx1 = max(b[2] for b, _ in shape); by1 = max(b[3] for b, _ in shape)
        if bx1 < lon0 or bx0 > lon1 or by1 < lat0 or by0 > lat1:
            continue
        pol.append({"name": p["Name"], "from": p["FromYear"], "to": p["ToYear"], "shape": shape, "area": area(shape),
                    "minor": p["Name"].startswith("(")})
        if auto and p["Name"] not in states_cfg:
            short = re.sub(r"[（(].*?[)）]|\s*·.*", "", p["Name"]).strip() or p["Name"]
            states_cfg[p["Name"]] = {"zh": short, "color": p.get("Tint") or NEUTRAL, "minor": not p.get("Tint")}
    known = set(states_cfg)
    unknown = sorted({p["name"] for p in pol if p["name"] not in known and (p["from"] <= -200)})
    pol = [p for p in pol if p["name"] in known]
    # a snapshot wherever a Cliopatria slice starts, a fix starts or ends, or a city changes hands inside a fix
    marks = set()
    for f in cfg.get("fix", []):
        marks |= {f["years"][0], f["years"][1] + 1}
        for c in f.get("cities", []):
            if isinstance(c, dict):
                marks |= {c[k] + (k == "to") for k in ("from", "to") if k in c}
    years = sorted(({p["from"] for p in pol} | marks | {f["make_snapshot"] for f in cfg.get("fix", []) if "make_snapshot" in f})
                   & set(range(y0, y1 + 1)))


    def owners_at(year):
        act = [p for p in pol if p["from"] <= year <= p["to"]]
        act.sort(key=lambda p: (p["minor"], p["area"]))   # a state before the umbrella; the smaller (more specific) first
        out = []
        for _, _, lon, lat, *_ in cells:
            o = None
            for p in act:
                if in_shape(lon, lat, p["shape"]):
                    o = p["name"]
                    break
            out.append(o)
        return out

    def apply_fix(fx, year, own):
        kind = fx.get("kind", "divide")
        if kind == "merge":       # 整国并入: every cell of `from` becomes `to`
            src = set(fx["from"]) if isinstance(fx["from"], list) else {fx["from"]}
            return [fx["to"] if o in src else o for o in own]
        if kind == "claim":       # 城邑认领: cells within km of the cities go to `state` (only from `take` owners, if given)
            pts = [places[c] for c in fx["cities"]]
            take = fx.get("take")
            r = fx["km"]
            for i, (_, _, lon, lat, *_) in enumerate(cells):
                if (take is None or own[i] in take or (own[i] is None and "none" in take)) and min(km((lon, lat), p) for p in pts) <= r:
                    own[i] = fx["state"]
            return own
        if kind == "hold":        # 延续: cells `state` held in base_year stay its own (the source's phase is too coarse)
            base = owners_at(fx["base_year"])
            return [fx["state"] if b == fx["state"] else o for o, b in zip(own, base)]
        if kind == "limit":       # 收缩: cells of `state` farther than km from its cities go to `rest` (default nobody)
            pts = [places[c] for c in fx["cities"]]
            for i, (_, _, lon, lat, *_) in enumerate(cells):
                if own[i] == fx["state"] and min(km((lon, lat), p) for p in pts) > fx["km"]:
                    own[i] = fx.get("rest")
            return own
        # divide: the cells of the `area` states are shared out to the nearest city that belongs to someone that year
        live = [c for c in fx["cities"] if c.get("from", -9999) <= year <= c.get("to", 9999)]
        pts = [(places[c["city"]], c["state"]) for c in live]
        area_ = set(fx["area"])
        for i, (_, _, lon, lat, *_) in enumerate(cells):
            if own[i] not in area_:
                continue
            d, s = min((km((lon, lat), p), s) for p, s in pts)
            own[i] = s if d <= fx.get("max_km", 1e9) else (fx.get("rest", own[i]) or None)   # rest = "" → nobody
        return own

    snaps = []
    fixes = cfg.get("fix", [])
    for year in years:
        made = next((f for f in fixes if f.get("make_snapshot") == year), None)
        own = owners_at(made["base_year"] if made else year)
        applied = []
        for fx in fixes:
            if fx["years"][0] <= year <= fx["years"][1]:
                own = apply_fix(fx, year, own)
                applied.append(fx["id"])
        snaps.append({"year": year, "fixes": applied, "own": own})
    # the same picture twice in a row is one snapshot
    dedup = []
    for s in snaps:
        if dedup and dedup[-1]["own"] == s["own"]:
            continue
        dedup.append(s)
    snaps = dedup

    pos = {(c[4], c[5]): i for i, c in enumerate(cells)}

    def nbrs(i):
        r, c = cells[i][4], cells[i][5]
        o = 1 if r % 2 else 0
        for rr, cc in ((r, c - 1), (r, c + 1), (r - 1, c - 1 + o), (r - 1, c + o), (r + 1, c - 1 + o), (r + 1, c + o)):
            yield pos.get((rr, cc))

    def labels(own):
        """state -> [x, y, cells]: the cell farthest from its border (ties: nearest the middle), on its biggest piece."""
        dist = [0] * len(cells)
        q = []
        for i, o in enumerate(own):
            if o and any(j is None or own[j] != o for j in nbrs(i)):
                dist[i] = 1
                q.append(i)
        for i in q:                                        # breadth first, inward
            for j in nbrs(i):
                if j is not None and own[j] == own[i] and not dist[j]:
                    dist[j] = dist[i] + 1
                    q.append(j)
        out, groups = {}, {}
        for i, o in enumerate(own):
            if o:
                groups.setdefault(o, []).append(i)
        for o, idx in groups.items():
            mx = sum(cells[i][0] for i in idx) / len(idx)
            my = sum(cells[i][1] for i in idx) / len(idx)
            b = max(idx, key=lambda i: (dist[i], -math.hypot(cells[i][0] - mx, cells[i][1] - my)))
            out[o] = [cells[b][0], cells[b][1], len(idx), dist[b]]
        return out

    def owner_of(year, city):
        s = [x for x in snaps if x["year"] <= year]
        if not s:
            return None
        lon, lat = places[city]
        i = min(range(len(cells)), key=lambda k: (cells[k][2] - lon) ** 2 + (cells[k][3] - lat) ** 2)
        o = s[-1]["own"][i]
        return states_cfg.get(o, {}).get("zh") if o else None

    # report
    meta = cfg.get("meta", {})
    rep = [f"# {meta.get('title', '疆域格子地图')} · 校对报告（{name}）", "",
           f"{meta.get('source_zh', '疆域：Seshat Cliopatria（CC BY 4.0）')}；陆地与河流：Natural Earth（公有领域）。由 `studio/pipeline/hexmap.py` 生成，不要手改。", "",
           f"- 格子：{len(cells)} 个陆地格", f"- 快照：{len(snaps)} 个（年份：{'、'.join(str(s['year']) for s in snaps)}）", ""]
    if unknown:
        rep += [f"- 范围内没有收进 [states] 的政权（没上色）：{'、'.join(unknown)}", ""]
    rep += ["## 修正", ""]
    for fx in fixes:
        rep += [f"- **{fx.get('label', fx['id'])}**（{fx['years'][0]} 至 {fx['years'][1]}）：{fx.get('note', '')}。依据：{fx.get('source', '')}"]
    rep += ["", "## 校对", "", "| 年份 | 城邑 | 应属 | 数据里 | |", "|---|---|---|---|---|"]
    bad = 0
    for ck in cfg.get("check", []):
        for city, want in ck["items"]:
            got = owner_of(ck["year"], city)
            ok = got == want
            bad += not ok
            rep.append(f"| {ck['year']} | {city} | {want} | {got or '（无）'} | {'✓' if ok else '✗ ' + ck.get('source', '')} |")
    rep += ["", f"共 {sum(len(c['items']) for c in cfg.get('check', []))} 条，{bad} 条不符。"]
    (LIB / f"{name}-check.md").write_text("\n".join(rep) + "\n", encoding="utf-8")
    print("\n".join(rep[-1:]))

    # rivers (major ones), projected and thinned
    rivers = []
    for f in json.loads((ne_dir / "ne_50m_rivers_lake_centerlines.geojson").read_text(encoding="utf-8"))["features"]:
        geom = f["geometry"]
        if not geom or f["properties"].get("scalerank", 9) > 6:
            continue
        lines = geom["coordinates"] if geom["type"] == "MultiLineString" else [geom["coordinates"]]
        for ln in lines:
            pts, last = [], None
            for lon, lat in ln:
                if not (lon0 - 1 < lon < lon1 + 1 and lat0 - 1 < lat < lat1 + 1):
                    continue
                p = proj(lon, lat)
                if last is None or abs(p[0] - last[0]) + abs(p[1] - last[1]) >= 4:
                    pts.append(p)
                    last = p
            if len(pts) > 2:
                rivers.append("M" + " L".join(f"{x:.0f} {y:.0f}" for x, y in pts))

    sidx = {s: i for i, s in enumerate(states_cfg)}
    # land outline (Natural Earth), projected and thinned: open land is drawn flat, only states are hexes
    land_d = []
    for bb, rs in land:
        for r in rs[:1]:
            pts, last = [], None
            for lon, lat in r:
                p = proj(max(lon0 - 2, min(lon1 + 2, lon)), max(lat0 - 2, min(lat1 + 2, lat)))
                if last is None or abs(p[0] - last[0]) + abs(p[1] - last[1]) >= 3:
                    pts.append(p)
                    last = p
            if len(pts) > 3:
                land_d.append("M" + " L".join(f"{x:.0f} {y:.0f}" for x, y in pts) + "Z")

    used = sorted({o for s in snaps for o in s["own"] if o}, key=lambda s: sidx[s])
    uidx = {s: i for i, s in enumerate(used)}
    width = 1 if len(used) <= len(CHARS) else 2
    enc = (lambda k: CHARS[k]) if width == 1 else (lambda k: CHARS[k // len(CHARS)] + CHARS[k % len(CHARS)])
    out = {
        "name": name, "bbox": g["bbox"], "K": K, "cx": cx, "R": R, "W": round(W), "H": round(H),
        "source": cfg.get("meta", {}).get("source", "Borders: Seshat Cliopatria (CC BY 4.0), re-divided where noted (library/geo/hexmap). Land, rivers: Natural Earth."),
        "license": cfg.get("meta", {}).get("license", "CC BY 4.0"),
        "chars": CHARS, "width": width,
        "cells": [[c[0], c[1]] for c in cells],
        "states": [{"id": s, "zh": states_cfg[s]["zh"], "color": states_cfg[s]["color"], "minor": bool(states_cfg[s].get("minor")),
                    "capital": [round(v, 1) for v in proj(*places[states_cfg[s]["capital"]])] if states_cfg[s].get("capital") in places else None}
                   for s in used],
        "places": {k: [round(v, 1) for v in proj(*p)] for k, p in places.items()},
        "snaps": [{"year": s["year"], "fixes": s["fixes"], "own": "".join(enc(uidx[o]) if o else "." * width for o in s["own"]),
                   "labels": {str(uidx[o]): v for o, v in labels(s["own"]).items()}} for s in snaps],
        "rivers": rivers,
        "land": "".join(land_d),
    }
    dst = PUBLIC / "geo" / f"hexmap-{name}.json"
    dst.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"✓ 写好 {dst}（{dst.stat().st_size // 1024} KB）和 {LIB / f'{name}-check.md'}")


if __name__ == "__main__":
    main()
