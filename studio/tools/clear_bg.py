"""Make the background of a generated picture really transparent: image models sometimes paint a fake grey/white
checkerboard (or plain white) instead of transparency. Clears the near-white / light-grey area connected to the
picture's border; white parts inside the outline (faces, fists, clouds) stay, because the dark outline encloses them.

usage: python3 studio/tools/clear_bg.py in.png out.png [--tolerance 22] [--min 190]
"""
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter


def clear(src, dst, tol=22, lo=190):
    im = Image.open(src).convert("RGBA")
    a = np.array(im)
    rgb = a[..., :3].astype(int)
    bgish = (rgb.min(axis=2) >= lo) & (rgb.max(axis=2) - rgb.min(axis=2) <= tol)   # light and nearly grey
    if a[..., 3].min() < 255:
        bgish |= a[..., 3] < 20
    H, W = bgish.shape
    seen = np.zeros_like(bgish)
    q = deque()
    for x in range(W):
        for y in (0, H - 1):
            if bgish[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    for y in range(H):
        for x in (0, W - 1):
            if bgish[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < H and 0 <= nx < W and bgish[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))
    alpha = np.where(seen, 0, a[..., 3]).astype(np.uint8)
    # soften the cut edge by one pixel
    m = Image.fromarray(alpha).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    a[..., 3] = np.minimum(alpha, np.array(m))
    Image.fromarray(a).save(dst)
    print(dst, f"cleared {seen.mean() * 100:.0f}%")


if __name__ == "__main__":
    args = sys.argv[1:]
    if len(args) < 2:
        sys.exit(__doc__)
    kw = {}
    if "--tolerance" in args:
        kw["tol"] = int(args[args.index("--tolerance") + 1])
    if "--min" in args:
        kw["lo"] = int(args[args.index("--min") + 1])
    clear(args[0], args[1], **kw)
