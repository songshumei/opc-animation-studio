#!/usr/bin/env python3
"""Cut-out helpers for the asset library, and a small command line for it.

  python3 studio/pipeline/characters.py build <asset id> [--style cinema]          # draw (or redraw) the main image
  python3 studio/pipeline/characters.py pose <asset id> <name> "<what changes>" [--style cinema]
  python3 studio/pipeline/characters.py list

The library itself (styles, groups, every asset) is pipeline/assets.py; see workspace/library/assets/README.md.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import numpy as np  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402


def cutout(img, thresh=34):
    """Remove the background connected to the image border. Returns RGBA.

    Pass 1 removes a plain light background (white or light grey). Some sheets come back as "stickers": figures with a
    white ring on a grey ground; pass 2 then removes the white ring too (it touches the removed background)."""
    im = img.convert("RGB")
    w, h = im.size
    sentinel = (1, 254, 3)
    probe = im.copy()
    pts = [(x, y) for x in range(0, w, 24) for y in (0, h - 1)] + [(x, y) for y in range(0, h, 24) for x in (0, w - 1)]
    for p in pts:
        px = probe.getpixel(p)
        if px != sentinel and min(px) > 170 and max(px) - min(px) < 30:  # light and grey-ish
            ImageDraw.floodfill(probe, p, sentinel, thresh=thresh)
    a = np.array(probe)
    bg = (a[:, :, 0] == 1) & (a[:, :, 1] == 254) & (a[:, :, 2] == 3)
    # pass 2: a near-white ring hugging the removed background
    rgb = np.array(im)
    white = rgb.min(axis=2) > 225
    ring = white & ~bg
    border = np.median([min(im.getpixel(p)) for p in pts])
    sticker = border < 225  # grey ground (sticker sheets) rather than the plain white sheet we ask for
    if sticker and ring.sum() > 0.002 * w * h:
        # sticker sheets often sit on a grey ground with a gradient / floor shadow that the flood fill above stops at:
        # also take every flat grey (low-saturation, not near-white) pixel connected to the border. The figures are safe:
        # the white ring separates them from the ground.
        grey = ((rgb.max(axis=2).astype(int) - rgb.min(axis=2)) < 16) & (rgb.min(axis=2) > 90) & (rgb.min(axis=2) <= 236)
        m = Image.fromarray(np.where(grey | bg, 255, 0).astype(np.uint8), "L").copy()  # (fromarray images are read-only: floodfill would do nothing)
        for p in pts:
            if m.getpixel(p) == 255:
                ImageDraw.floodfill(m, p, 128)
        bg |= np.array(m) == 128
        ring = white & ~bg
        grow = bg.copy()
        for _ in range(40):  # grow the background into near-white pixels that touch it
            nb = np.zeros_like(grow)
            nb[1:] |= grow[:-1]; nb[:-1] |= grow[1:]; nb[:, 1:] |= grow[:, :-1]; nb[:, :-1] |= grow[:, 1:]
            new = nb & ring & ~grow
            if not new.any():
                break
            grow |= new
        bg = grow
        nb = bg.copy()  # eat one more pixel of edge: the last faint halo line
        nb[1:] |= bg[:-1]; nb[:-1] |= bg[1:]; nb[:, 1:] |= bg[:, :-1]; nb[:, :-1] |= bg[:, 1:]
        bg = nb
    elif ring.sum() > 0.002 * w * h:  # light sheet with a white sticker ring: grow the background through the ring
        grow = bg.copy()
        for _ in range(40):
            nb = np.zeros_like(grow)
            nb[1:] |= grow[:-1]; nb[:-1] |= grow[1:]; nb[:, 1:] |= grow[:, :-1]; nb[:, :-1] |= grow[:, 1:]
            new = nb & ring & ~grow
            if not new.any():
                break
            grow |= new
        bg = grow
    rgba = np.dstack([rgb, np.where(bg, 0, 255).astype(np.uint8)])
    return Image.fromarray(rgba, "RGBA")


def figures(rgba, n=3, min_frac=0.02):
    """Split a cut-out sheet into its n largest horizontal figure runs (left to right)."""
    a = np.array(rgba)[:, :, 3] > 0
    h = a.shape[0]
    cols = a.sum(0) > h * min_frac
    runs, start = [], None
    for x, v in enumerate(list(cols) + [False]):
        if v and start is None:
            start = x
        elif not v and start is not None:
            runs.append([start, x])
            start = None
    merged = []
    for r in runs:  # join runs separated by small gaps (sleeves, props)
        if merged and r[0] - merged[-1][1] < 25:
            merged[-1][1] = r[1]
        else:
            merged.append(r)
    merged = sorted(sorted(merged, key=lambda r: r[1] - r[0], reverse=True)[:n])
    out = []
    for x0, x1 in merged:
        sub = a[:, x0:x1]
        ys = np.where(sub.sum(1) > 0)[0]
        box = (max(0, x0 - 6), max(0, ys[0] - 6), min(a.shape[1], x1 + 6), min(h, ys[-1] + 6))
        out.append(rgba.crop(box))
    return out


def largest(rgba):
    return figures(rgba, n=1, min_frac=0.03)[0]



if __name__ == "__main__":
    import assets
    a = sys.argv[1:]
    style = a[a.index("--style") + 1] if "--style" in a else "cinema"
    if a[0] == "build":
        print(assets.generate(a[1], style))
    elif a[0] == "pose":
        print(assets.variant(a[1], style, a[2], a[3]))
    elif a[0] == "list":
        for k, v in assets.load()["assets"].items():
            print(k, v["kind"], v["name"], {s: assets.state(k, s) for s in assets.load()["styles"]})
