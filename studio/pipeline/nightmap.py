#!/usr/bin/env python3
"""Night map data (夜景地图): Natural Earth land / countries / places + NASA night lights, cut to one region.

  $PY studio/pipeline/nightmap.py <natural-earth-geojson-dir> <night-lights.jpg> [region ...]

Regions are listed in library/geo/nightmap/regions.toml (name -> bbox [lon0, lat0, lon1, lat1]).
Writes, per region, studio/render/public/geo/nightmap-<region>.json (land, countries, places; lon/lat, simplified)
and nightmap-<region>-lights-<row>-<col>.png (the night lights of the same box, warm, with alpha; equirectangular like the json, in tiles).
Sources: Natural Earth 10m (public domain); NASA Earth Observatory Black Marble 2016 (public domain),
the 13500x6750 equirectangular colour image ("The earth at night", Wikimedia Commons copy).
No third-party geometry library: rectangle clipping (Sutherland-Hodgman) and Douglas-Peucker by hand.
"""
import json
import math
import sys
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from paths import PUBLIC, STUDIO  # noqa: E402

LIB = STUDIO.parent / "library" / "geo" / "nightmap"
EPS = 0.012      # simplification tolerance, degrees (~1.3 km)
MIN_AREA = 0.0004
TILE = 2048      # largest lights tile, px
UP = 3           # the lights image is drawn this many times finer than the source pixels  # rings smaller than this (deg^2) are dropped (rocks)


def polys_of(geom):
    if not geom:
        return []
    return geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]] if geom["type"] == "Polygon" else []


def clip(ring, box):
    """Sutherland-Hodgman: a closed ring clipped to the rectangle box = (x0, y0, x1, y1)."""
    x0, y0, x1, y1 = box
    edges = [(lambda p: p[0] >= x0, lambda a, b: (x0, a[1] + (b[1] - a[1]) * (x0 - a[0]) / (b[0] - a[0]))),
             (lambda p: p[0] <= x1, lambda a, b: (x1, a[1] + (b[1] - a[1]) * (x1 - a[0]) / (b[0] - a[0]))),
             (lambda p: p[1] >= y0, lambda a, b: (a[0] + (b[0] - a[0]) * (y0 - a[1]) / (b[1] - a[1]), y0)),
             (lambda p: p[1] <= y1, lambda a, b: (a[0] + (b[0] - a[0]) * (y1 - a[1]) / (b[1] - a[1]), y1))]
    out = [tuple(p[:2]) for p in ring]
    for inside, cut in edges:
        if not out:
            break
        src, out = out, []
        prev = src[-1]
        for cur in src:
            if inside(cur):
                if not inside(prev):
                    out.append(cut(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(cut(prev, cur))
            prev = cur
    return out


def dp(pts, eps):
    """Douglas-Peucker on an open polyline (iterative)."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        n = math.hypot(dx, dy) or 1e-12
        best, bi = -1.0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            d = abs(dy * px - dx * py + bx * ay - by * ax) / n if (dx or dy) else math.hypot(px - ax, py - ay)
            if d > best:
                best, bi = d, i
        if best > eps:
            keep[bi] = True
            stack += [(a, bi), (bi, b)]
    return [p for p, k in zip(pts, keep) if k]


def area(r):
    return abs(sum(r[i][0] * r[i - 1][1] - r[i - 1][0] * r[i][1] for i in range(len(r)))) / 2


def ring_out(ring, box):
    r = clip(ring, box)
    if len(r) < 3 or area(r) < MIN_AREA:
        return None
    # simplify as an open line through the farthest-apart split so the ring stays closed
    r = dp(r + [r[0]], EPS)[:-1]
    if len(r) < 3:
        return None
    return [[round(x, 3), round(y, 3)] for x, y in r]


def bbox_hit(poly, box):
    xs = [p[0] for p in poly[0]]
    ys = [p[1] for p in poly[0]]
    return not (max(xs) < box[0] or min(xs) > box[2] or max(ys) < box[1] or min(ys) > box[3])


def label_point(rings):
    """Centre of the biggest ring's bounding box nudged to the ring's area centroid."""
    big = max(rings, key=area)
    a = cx = cy = 0.0
    for i in range(len(big)):
        x0, y0 = big[i - 1]
        x1, y1 = big[i]
        c = x0 * y1 - x1 * y0
        a += c
        cx += (x0 + x1) * c
        cy += (y0 + y1) * c
    if abs(a) < 1e-9:
        return big[0]
    return [round(cx / (3 * a), 3), round(cy / (3 * a), 3)]


def lights(jpg, box, out):
    from PIL import Image
    import numpy as np
    Image.MAX_IMAGE_PIXELS = None
    im = Image.open(jpg)
    W, H = im.size
    x0 = int((box[0] + 180) / 360 * W)
    x1 = int(math.ceil((box[2] + 180) / 360 * W))
    y0 = int((90 - box[3]) / 180 * H)
    y1 = int(math.ceil((90 - box[1]) / 180 * H))
    crop = np.asarray(im.crop((x0, y0, x1, y1)).convert("RGB")).astype(np.float32) / 255
    # city light is warm (red >= blue); the blue land and sea tint of the colour image is not light
    lum = 0.6 * crop[..., 0] + 0.35 * crop[..., 1] + 0.05 * crop[..., 2]
    warm = np.clip((crop[..., 0] - crop[..., 2]) * 4 + 0.35, 0, 1)
    v = np.power(np.clip((lum - 0.24) / 0.65, 0, 1) * warm, 1.3)
    # drawn as dots on a grid UP times finer: a lit pixel becomes a soft round point, bigger when brighter, so a
    # zoomed-in view shows specks of light like a night photo, not a blurred smear
    h, w = v.shape
    big = np.zeros((h * UP, w * UP), np.float32)
    yy, xx = np.mgrid[0:UP * 2 + 1, 0:UP * 2 + 1] - UP
    rng = np.random.default_rng(7)   # fixed seed: the same data every run
    ys, xs = np.nonzero(v > 0.03)
    jit = rng.uniform(-0.45, 0.45, (len(ys), 2)) * UP
    var = rng.uniform(0.7, 1.25, len(ys))
    for (y, x), (jy, jx), k in zip(zip(ys, xs), jit, var):
        val = v[y, x]
        rad = (0.3 + 0.8 * math.sqrt(val) * UP / 2) * k
        rr = np.sqrt((xx - jx) ** 2 + (yy - jy) ** 2)
        dot = np.clip(rad + 0.5 - rr, 0, 1) * min(1.0, 0.15 + 1.3 * val ** 1.3)
        Y0, X0 = y * UP + UP // 2 - UP, x * UP + UP // 2 - UP
        a0, b0 = max(0, Y0), max(0, X0)
        a1, b1 = min(h * UP, Y0 + 2 * UP + 1), min(w * UP, X0 + 2 * UP + 1)
        sub = big[a0:a1, b0:b1]
        np.maximum(sub, dot[a0 - Y0:a1 - Y0, b0 - X0:b1 - X0], out=sub)
    # a soft glow round the bright cores, under the specks
    from PIL import ImageFilter
    halo = Image.fromarray((np.clip(v * 1.4, 0, 1) * 255).astype(np.uint8)).resize((w * UP, h * UP), Image.BILINEAR)
    halo = np.asarray(halo.filter(ImageFilter.GaussianBlur(UP * 2.5))).astype(np.float32) / 255
    big = np.maximum(big, halo * 0.4)
    a = np.clip(big, 0, 1)
    rgb = np.stack([np.full_like(a, 1.0), 0.6 + 0.3 * a, 0.22 + 0.45 * a * a], -1)
    rgba = np.concatenate([rgb, a[..., None]], -1)
    img = Image.fromarray((rgba * 255).astype(np.uint8), "RGBA")
    # cut into tiles no bigger than TILE px: Chrome drops a very large image under a 3D transform
    lon0, lat1 = x0 / W * 360 - 180, 90 - y0 / H * 180
    dl = 360 / W / UP   # degrees per output pixel
    tiles = []
    bw, bh = img.size
    for old in out.parent.glob(out.stem + "-*.png"):
        old.unlink()
    for ty in range(0, bh, TILE):
        for tx in range(0, bw, TILE):
            tw, th = min(TILE, bw - tx), min(TILE, bh - ty)
            fn = out.parent / f"{out.stem}-{ty // TILE}-{tx // TILE}.png"
            img.crop((tx, ty, tx + tw, ty + th)).save(fn, optimize=True)
            tiles.append({"src": f"geo/{fn.name}", "box": [round(lon0 + tx * dl, 5), round(lat1 - (ty + th) * dl, 5),
                                                           round(lon0 + (tx + tw) * dl, 5), round(lat1 - ty * dl, 5)]})
    return tiles


def build(ne, jpg, name, box):
    pad = 2.0
    cbox = (box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad)
    land = []
    for fn in ("ne_10m_land", "ne_10m_minor_islands"):
        for f in json.load(open(ne / f"{fn}.geojson"))["features"]:
            for poly in polys_of(f["geometry"]):
                if bbox_hit(poly, cbox):
                    r = ring_out(poly[0], cbox)
                    if r:
                        land.append(r)
    countries = {}
    for f in json.load(open(ne / "ne_10m_admin_0_countries.geojson"))["features"]:
        p = f["properties"]
        rings = [r for poly in polys_of(f["geometry"]) if bbox_hit(poly, cbox) for r in [ring_out(poly[0], cbox)] if r]
        if not rings:
            continue
        iso = p.get("ADM0_A3") or p.get("ISO_A3")
        countries[iso] = {"en": p.get("NAME_EN") or p.get("NAME"), "zh": p.get("NAME_ZH") or p.get("NAME"),
                          "c": label_point(rings), "rings": rings}
    places = {}
    for f in json.load(open(ne / "ne_10m_populated_places.geojson"))["features"]:
        p = f["properties"]
        lon, lat = f["geometry"]["coordinates"][:2]
        if not (box[0] <= lon <= box[2] and box[1] <= lat <= box[3]) or p.get("SCALERANK", 10) > 8:
            continue
        rec = [round(lon, 3), round(lat, 3), p.get("SCALERANK", 10)]
        for k in (p.get("NAME_ZH"), p.get("NAME_EN"), p.get("NAME")):
            if k and (k not in places or places[k][2] > rec[2]):
                places[k] = rec
    png = PUBLIC / "geo" / f"nightmap-{name}-lights.png"
    tiles = lights(jpg, box, png)
    data = {"region": name, "bbox": box, "clip": list(cbox), "lights": tiles,
            "source": "Natural Earth 10m (public domain); NASA Black Marble 2016 (public domain)",
            "land": land, "countries": countries, "places": places}
    out = PUBLIC / "geo" / f"nightmap-{name}.json"
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{out.name}: {len(land)} land rings, {len(countries)} countries, {len(places)} place names, "
          f"{out.stat().st_size // 1024} KB; {len(tiles)} lights tiles "
          f"{sum((PUBLIC / t['src']).stat().st_size for t in tiles) // 1024} KB")


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    ne, jpg = Path(sys.argv[1]), Path(sys.argv[2])
    regions = tomllib.loads((LIB / "regions.toml").read_text(encoding="utf-8"))
    for name in sys.argv[3:] or list(regions):
        build(ne, jpg, name, regions[name]["bbox"])


if __name__ == "__main__":
    main()
