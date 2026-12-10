#!/usr/bin/env python3
"""Reproject Web-Mercator hillshade tiles into the map's world frame (see geo.py).

  python3 -I pipeline/relief.py <tile-dir> <zoom> [region]

Tiles: 江山时序 Jiangshan Atlas (GPL-3.0), rendered from public-domain SRTM / GMTED2010 / ETOPO1.
https://github.com/DeanChensj/jiangshan-map — credit it wherever the relief is shown.
"""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from paths import PUBLIC, ROOT as ANIM  # noqa: E402
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402


def main(tiles, z, region="north-china"):
    geo = json.loads((PUBLIC / "geo" / f"{region}.json").read_text(encoding="utf-8"))
    lon0, lon1, lat0, lat1 = geo["bbox"]
    W, H, K, cx = geo["width"], geo["height"], geo["K"], geo["cx"]
    tx = lambda lon: (lon + 180) / 360 * 2 ** z
    ty = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** z
    x0, x1, y0, y1 = int(tx(lon0)), int(tx(lon1)), int(ty(lat1)), int(ty(lat0))
    T = 256
    mosaic = Image.new("RGBA", ((x1 - x0 + 1) * T, (y1 - y0 + 1) * T), (0, 0, 0, 0))
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            f = Path(tiles) / f"{z}_{x}_{y}.webp"
            if f.exists():
                im = Image.open(f).convert("RGBA")
                if im.size != (T, T):
                    im = im.resize((T, T))
                mosaic.paste(im, ((x - x0) * T, (y - y0) * T))
    M = np.array(mosaic)
    # output pixel -> lon/lat -> mosaic pixel
    xs = np.arange(W) / (K * cx) + lon0
    ys = lat1 - np.arange(H) / K
    mx = ((np.vectorize(tx)(xs) - x0) * T).clip(0, M.shape[1] - 1).astype(int)
    my = ((np.vectorize(ty)(ys) - y0) * T).clip(0, M.shape[0] - 1).astype(int)
    out = M[my[:, None], mx[None, :]]
    dst = PUBLIC / "geo" / f"{region}-relief.png"
    Image.fromarray(out, "RGBA").save(dst, optimize=True)
    print(f"✔ {dst.relative_to(ANIM)} {W}×{H}, {dst.stat().st_size // 1024} KB, mode of tiles {mosaic.mode}")


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]), *(sys.argv[3:4]))
