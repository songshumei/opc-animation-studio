#!/usr/bin/env python3
"""Natural Earth (public domain) -> projected SVG paths for Remotion map scenes.

  python3 -I pipeline/geo.py <natural-earth-geojson-dir> [region]

Writes anim/public/geo/<region>.json. World units: K px per degree of latitude,
longitude scaled by cos(mid-latitude). The map component zooms with an SVG viewBox,
so one file serves every zoom level of the region.
"""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from paths import PUBLIC, ROOT as ANIM  # noqa: E402
REGIONS = {
    # lon0, lon1, lat0, lat1
    "north-china": (100.0, 126.0, 28.0, 43.0),
}
K = 100.0
RIVERS_ZH = {"Huang": "黄河", "Wei": "渭河", "Fen": "汾河", "Huai": "淮河", "Han": "汉水", "Chang Jiang": "长江", "Yangtze": "长江",
             "Jing": "泾河", "Qin": "沁河", "Zhang": "漳河", "Hai": "海河", "Luan": "滦河", "Yongding": "永定河", "Sanggan": "桑干河",
             "Wuding": "无定河", "Dan": "丹江", "Ying": "颍河", "Yi": "沂河"}
RELIEF = {"Taihang Mts.": "太行山", "Qinling Mountains": "秦岭", "Lüliang Mts.": "吕梁山", "Yin Mts.": "阴山", "Dabie Mts.": "大别山",
          "Loess Plateau": "黄土高原", "NORTH CHINA PLAIN": "华北平原", "Shandong Pen.": "山东半岛", "Mu Us Desert": "毛乌素沙地"}


def make(src, region):
    lon0, lon1, lat0, lat1 = REGIONS[region]
    cx = math.cos(math.radians((lat0 + lat1) / 2))
    W, H = (lon1 - lon0) * K * cx, (lat1 - lat0) * K
    M = 40  # clamp margin in px

    def P(lon, lat):
        x = (lon - lon0) * K * cx
        y = (lat1 - lat) * K
        return min(max(x, -M), W + M), min(max(y, -M), H + M)

    def inside(lon, lat, pad=1.0):
        return lon0 - pad < lon < lon1 + pad and lat0 - pad < lat < lat1 + pad

    def path(coords, closed=False, step=2.5):
        pts, last = [], None
        for lon, lat in coords:
            p = P(lon, lat)
            if last is None or abs(p[0] - last[0]) + abs(p[1] - last[1]) >= step:
                pts.append(p)
                last = p
        if len(pts) < 2:
            return ""
        d = "M" + " L".join(f"{x:.0f} {y:.0f}" for x, y in pts)
        return d + (" Z" if closed else "")

    def lines(geom):
        return geom["coordinates"] if geom["type"] == "MultiLineString" else [geom["coordinates"]]

    def polys(geom):
        return geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]

    load = lambda n: json.loads((Path(src) / f"{n}.geojson").read_text(encoding="utf-8"))
    out = {"region": region, "bbox": [lon0, lon1, lat0, lat1], "K": K, "cx": cx, "width": round(W), "height": round(H),
           "source": "Natural Earth 1:10m (public domain), naturalearthdata.com", "land": [], "lakes": [], "rivers": [], "relief": []}
    for f in load("ne_10m_land")["features"]:
        for poly in polys(f["geometry"]):
            ring = poly[0]
            if any(inside(x, y, 3) for x, y in ring[::20]):
                d = path([c for c in ring], closed=True, step=3)
                if d:
                    out["land"].append(d)
    for f in load("ne_10m_lakes")["features"]:
        for poly in polys(f["geometry"]):
            if any(inside(x, y) for x, y in poly[0]):
                out["lakes"].append(path(poly[0], closed=True))
    for f in load("ne_10m_rivers_lake_centerlines")["features"]:
        name = f["properties"].get("name")
        rank = f["properties"].get("scalerank") or 9
        for ln in lines(f["geometry"]):
            if not any(inside(x, y) for x, y in ln):
                continue
            ln = [c for c in ln if inside(*c, pad=2)]
            d = path(ln)
            if d:
                mid = P(*ln[len(ln) // 2])
                out["rivers"].append({"name": RIVERS_ZH.get(name, name), "en": name, "rank": rank, "d": d,
                                      "label": [round(mid[0]), round(mid[1])]})
    for f in load("ne_10m_geography_regions_polys")["features"]:
        nm = f["properties"].get("NAME")
        if nm not in RELIEF:
            continue
        ds, xs, ys = [], [], []
        for poly in polys(f["geometry"]):
            ds.append(path(poly[0], closed=True, step=4))
            for lon, lat in poly[0]:
                x, y = P(lon, lat)
                xs.append(x)
                ys.append(y)
        kind = f["properties"].get("FEATURECLA")
        out["relief"].append({"name": RELIEF[nm], "en": nm, "kind": kind, "d": " ".join(ds),
                              "label": [round(sum(xs) / len(xs)), round(sum(ys) / len(ys))]})
    dst = PUBLIC / "geo" / f"{region}.json"
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print(f"✔ {dst.relative_to(ANIM)}：陆地 {len(out['land'])}，湖 {len(out['lakes'])}，河 {len(out['rivers'])}，地形区 {len(out['relief'])}，"
          f"{dst.stat().st_size // 1024} KB，{out['width']}×{out['height']}")


if __name__ == "__main__":
    make(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "north-china")
