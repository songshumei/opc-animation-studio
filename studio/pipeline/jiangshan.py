#!/usr/bin/env python3
"""江山时序 (DeanChensj/jiangshan-map, GPL-3.0) polity snapshots -> a GeoJSON of dated borders that hexmap.py reads.

  python3 -I studio/pipeline/jiangshan.py <repo>/js/atlas_snapshots.js <repo>/js/map_data.js out.geojson

Reads the data only (never runs the site's JavaScript): the data literal is JSON, rings are zig-zag VLQ deltas / 100.
Only the polity layer is kept. The Warring States snapshots and the prefecture / region layers come from CHGIS / Hartwell
(academic, non-commercial use only) and are skipped. Each feature: Name, FromYear, ToYear, Tint, Snap.
"""
import json
import sys

A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-"
RV = {c: i for i, c in enumerate(A)}
SKIP = ("s_zhanguo",)          # non-commercial layers


def literal(src, start, open_, close):
    i = src.find(start)
    if i < 0:
        sys.exit(f"找不到 {start!r}")
    i += len(start)
    depth = 0
    for n in range(i, len(src)):
        ch = src[n]
        if ch == '"':                       # skip strings (they may hold brackets)
            continue
        if ch == open_:
            depth += 1
        elif ch == close:
            depth -= 1
            if depth == 0:
                return json.loads(src[i:n + 1])
    sys.exit("数据没有结尾")


def decode_ring(s):
    i, x, y, out = 0, 0, 0, []

    def vlq():
        nonlocal i
        v = sh = 0
        while True:
            b = RV[s[i]]
            i += 1
            v |= (b & 31) << sh
            sh += 5
            if b < 32:
                return ~(v >> 1) if v & 1 else v >> 1
    while i < len(s):
        x += vlq()
        y += vlq()
        out.append([x / 100, y / 100])
    return out


def main():
    snaps_js, data_js, dst = sys.argv[1:4]
    D = literal(open(snaps_js, encoding="utf-8").read(), "const D = ", "{", "}")
    dyn = literal(open(data_js, encoding="utf-8").read(), "window.DYNASTY_DATA = ", "[", "]")
    rings = {}

    def ring(k):
        if k not in rings:
            rings[k] = decode_ring(D["r"][k])
        return rings[k]
    feats = []
    for d in dyn:
        phases = d.get("phases") or []
        start = d["fromYear"]
        for n, ph in enumerate(phases):
            end = ph["until"] if n + 1 < len(phases) else d["toYear"]   # a phase holds until the next one starts
            snap = ph["snap"]
            frm, to = start, end - 1
            start = end
            if snap.startswith(SKIP) or snap not in D["d"]:
                continue
            s = D["d"][snap]
            for fi in s.get("polities", []) if isinstance(s, dict) else []:
                f = D["f"][fi]
                sh = f.get("shape") or {}
                if "_p" in sh:
                    g = {"type": "Polygon", "coordinates": [ring(k) for k in sh["_p"]]}
                elif "_m" in sh:
                    g = {"type": "MultiPolygon", "coordinates": [[ring(k) for k in p] for p in sh["_m"]]}
                else:
                    continue
                feats.append({"type": "Feature", "geometry": g,
                              "properties": {"Name": f.get("title"), "FromYear": frm, "ToYear": to, "Tint": f.get("tint"),
                                             "Snap": snap, "Dynasty": d["title"], "Caption": s.get("caption")}})
    json.dump({"type": "FeatureCollection", "features": feats}, open(dst, "w", encoding="utf-8"), ensure_ascii=False)
    print(f"✓ {len(feats)} 个政权切片 → {dst}")


if __name__ == "__main__":
    main()
