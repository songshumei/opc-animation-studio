"""Split a sheet of several pictures on a transparent background (e.g. one head in four expressions, side by side)
into one PNG each, all cut to the same box so the face does not jump when they are swapped.

usage: python3 studio/tools/split_sheet.py sheet.png out_dir name1 name2 ...
       e.g. split_sheet.py heads.png studio/render/public/gen/p calm laugh shock talk  ->  head-calm.png …
The pictures must stand in one row with clear empty space between them; their number must match the names.
"""
import sys
from pathlib import Path

from PIL import Image


def split(sheet, out, names, prefix="head-"):
    im = Image.open(sheet).convert("RGBA")
    a = im.getchannel("A").point(lambda v: 255 if v > 40 else 0)
    W, H = im.size
    filled = [a.crop((x, 0, x + 1, H)).getbbox() is not None for x in range(W)]
    runs, x = [], 0
    while x < W:
        if filled[x]:
            s = x
            while x < W and filled[x]:
                x += 1
            if x - s > W // 40:          # ignore specks
                runs.append((s, x))
        x += 1
    if len(runs) != len(names):
        sys.exit(f"found {len(runs)} pictures side by side, but {len(names)} names were given: {runs}")
    boxes = [a.crop((x0, 0, x1, H)).getbbox() for x0, x1 in runs]
    y0, y1 = min(b[1] for b in boxes), max(b[3] for b in boxes)
    w = max(b[2] - b[0] for b in boxes)
    Path(out).mkdir(parents=True, exist_ok=True)
    for n, (x0, _), b in zip(names, runs, boxes):
        cx = x0 + (b[0] + b[2]) // 2
        f = Path(out) / f"{prefix}{n}.png"
        im.crop((cx - w // 2 - 4, y0 - 4, cx + w // 2 + 4, y1 + 4)).save(f)
        print(f)


if __name__ == "__main__":
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    split(sys.argv[1], sys.argv[2], sys.argv[3:])
