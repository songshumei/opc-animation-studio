"""Clean up the background of a generated character / prop picture:

1. fake transparency: image models sometimes paint a grey/white checkerboard (or plain white) instead of a real
   transparent background. The near-white / light-grey area connected to the picture's border is cleared; white parts
   inside the outline (faces, fists, clouds) stay, because the dark outline encloses them.
2. trapped background: background showing through a closed loop (an arm on the hip, the gap between a hand and the body)
   is not connected to the border. It is cleared when it is a checkerboard (two tones that alternate), or with --holes
   also when it is plain and exactly the background colour. A white face is never cleared this way unless --holes is
   given, so check the preview.
3. specks: tiny separate bits left from the old background (smaller than --speck, a share of the picture) are removed.

usage: python3 studio/tools/clear_bg.py in.png out.png [--tolerance 22] [--min 190] [--holes] [--speck 0.0004] [--preview check.jpg]
Also works on a picture that already has transparency (it only adds to it).
"""
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter


def regions(mask):
    """4-connected regions of a boolean mask -> label array (0 = none) and count."""
    H, W = mask.shape
    lab = np.zeros(mask.shape, dtype=np.int32)
    n = 0
    for y0, x0 in zip(*np.nonzero(mask)):
        if lab[y0, x0]:
            continue
        n += 1
        lab[y0, x0] = n
        q = deque([(y0, x0)])
        while q:
            y, x = q.popleft()
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = n
                    q.append((ny, nx))
    return lab, n


def clear(src, dst, tol=22, lo=190, holes=False, speck=0.0004, preview=None):
    im = Image.open(src).convert("RGBA")
    a = np.array(im)
    rgb = a[..., :3].astype(int)
    lum = rgb.mean(axis=2)
    bgish = (rgb.min(axis=2) >= lo) & (rgb.max(axis=2) - rgb.min(axis=2) <= tol)   # light and nearly grey
    if a[..., 3].min() < 255:
        bgish |= a[..., 3] < 20
    H, W = bgish.shape
    lab, n = regions(bgish)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    clear_mask = np.isin(lab, list(edge)) if edge else np.zeros_like(bgish)
    # the background's tones: a checkerboard has two (e.g. 255 and 204), plain has one
    outer = lum[clear_mask & (a[..., 3] >= 20)]
    tones = []
    if outer.size:
        hist = np.bincount(np.clip(outer, 0, 255).astype(int) // 4, minlength=64)
        peaks = [i for i in np.argsort(-hist)[:6] if hist[i] > 0.12 * outer.size]
        tones = sorted({p * 4 + 2 for p in peaks})
    checker = len(tones) >= 2 and max(tones) - min(tones) >= 12
    trapped = 0
    for r in range(1, n + 1):
        if r in edge:
            continue
        m = lab == r
        cnt = int(m.sum())
        if cnt < 30:
            continue
        v = lum[m]
        if checker:
            near = [np.mean(np.abs(v - t) <= 6) for t in tones[:2]]
            if min(near) >= 0.15 and sum(near) >= 0.8:
                clear_mask |= m
                trapped += 1
                continue
        if holes and tones and np.mean(np.abs(v - tones[0]) <= 4) >= 0.9:
            clear_mask |= m
            trapped += 1
    alpha = np.where(clear_mask, 0, a[..., 3]).astype(np.uint8)
    # specks: tiny separate opaque bits
    solid = alpha > 40
    slab, sn = regions(solid)
    removed = 0
    if sn > 1:
        sizes = np.bincount(slab.ravel())
        small = [i for i in range(1, sn + 1) if sizes[i] < speck * H * W]
        if small:
            alpha[np.isin(slab, small)] = 0
            removed = len(small)
    # soften the cut edge by one pixel
    m = Image.fromarray(alpha).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    a[..., 3] = np.minimum(alpha, np.array(m))
    Image.fromarray(a).save(dst)
    print(dst, f"清掉 {(a[..., 3] < 20).mean() * 100:.0f}%（背景{'是棋盘格' if checker else '是纯色'}，"
               f"圈住的背景 {trapped} 块，零碎小点 {removed} 个）")
    if preview:
        bg = Image.new("RGBA", im.size, (232, 150, 150, 255))
        bg.alpha_composite(Image.fromarray(a))
        bg.convert("RGB").save(preview, quality=85)
        print("预览（粉色是透明的地方）:", preview)


if __name__ == "__main__":
    args = sys.argv[1:]
    if len(args) < 2:
        sys.exit(__doc__)
    kw = {}
    for flag, key, cast in (("--tolerance", "tol", int), ("--min", "lo", int), ("--speck", "speck", float), ("--preview", "preview", str)):
        if flag in args:
            kw[key] = cast(args[args.index(flag) + 1])
    clear(args[0], args[1], holes="--holes" in args, **kw)
