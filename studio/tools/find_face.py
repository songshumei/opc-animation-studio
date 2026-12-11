"""Find white-mask faces (plain white face + black oval eyes, the B8 / B1 look) in a picture and print the `face = {...}`
line an image layer needs for blinking, glancing and talking (see the layers template). One line per face found.

usage: python3 studio/tools/find_face.py cel.png [--preview check.png]
--preview draws what was found (eyes in green, mouth in red) so you can check before using it.
The mouth is a guess when it hides in a beard: check the preview, and move it by hand if needed.
"""
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageDraw


def components(mask):
    """4-connected regions of a boolean mask: list of (ys, xs) arrays."""
    H, W = mask.shape
    seen = np.zeros_like(mask)
    out = []
    for y0, x0 in zip(*np.nonzero(mask)):
        if seen[y0, x0]:
            continue
        q = deque([(y0, x0)])
        seen[y0, x0] = True
        ys, xs = [], []
        while q:
            y, x = q.popleft()
            ys.append(y)
            xs.append(x)
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    q.append((ny, nx))
        out.append((np.array(ys), np.array(xs)))
    return out


def find(path):
    im = Image.open(path).convert("RGBA")
    W0, H0 = im.size
    s = min(1.0, 800 / max(W0, H0))
    sm = im.resize((round(W0 * s), round(H0 * s))) if s < 1 else im
    a = np.asarray(sm).astype(int)
    rgb, alpha = a[..., :3], a[..., 3] > 128
    lum = rgb.mean(axis=2)
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    white = alpha & (lum > 212) & (sat < 30)
    dark = alpha & (lum < 75)
    H, W = dark.shape
    cands = []
    for ys, xs in components(dark):
        n = len(ys)
        if n < 6 or n > 0.004 * H * W:
            continue
        x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
        w, h = x1 - x0 + 1, y1 - y0 + 1
        if not (0.45 <= h / w <= 3.8) or n / (w * h) < 0.4:
            continue
        m = max(2, int(0.6 * w))
        ring = white[max(0, y0 - m):y1 + m + 1, max(0, x0 - m):x1 + m + 1]
        box = (min(y1 + m + 1, H) - max(0, y0 - m)) * (min(x1 + m + 1, W) - max(0, x0 - m)) - n
        if box <= 0 or ring.sum() / box < 0.4:
            continue
        cands.append({"cx": xs.mean(), "cy": ys.mean(), "w": w, "h": h, "n": n, "ring": ring.sum() / box})
    pairs = []
    for i, e in enumerate(cands):
        for f in cands[i + 1:]:
            l, r = (e, f) if e["cx"] < f["cx"] else (f, e)
            dx, dy = r["cx"] - l["cx"], abs(r["cy"] - l["cy"])
            mw = (l["w"] + r["w"]) / 2
            if max(l["n"], r["n"]) / min(l["n"], r["n"]) > 2.2 or dy > 0.6 * max(l["h"], r["h"]) or not (1.4 * mw <= dx <= 7 * mw):
                continue
            # the face between and under the eyes is white
            mx, my = int((l["cx"] + r["cx"]) / 2), int((l["cy"] + r["cy"]) / 2)
            patch = white[my:int(my + dx * 0.5) + 1, max(0, mx - 2):mx + 3]
            if patch.size and patch.mean() < 0.4:
                continue
            pairs.append((l["n"] + r["n"], l, r))
    pairs.sort(key=lambda p: -p[0])
    faces, used = [], set()
    for _, l, r in pairs:
        if id(l) in used or id(r) in used:
            continue
        used |= {id(l), id(r)}
        dx = r["cx"] - l["cx"]
        mx, ey = (l["cx"] + r["cx"]) / 2, (l["cy"] + r["cy"]) / 2
        # mouth: a dark or red blob under the eyes, near the middle
        mouth, best = None, 0
        y0, y1 = int(ey + 0.7 * dx), int(min(H, ey + 2.0 * dx))
        x0, x1 = int(max(0, mx - 0.55 * dx)), int(min(W, mx + 0.55 * dx))
        reg = rgb[y0:y1, x0:x1]
        if reg.size:
            red = (reg[..., 0] > 110) & (reg[..., 0] - reg[..., 1] > 45) & alpha[y0:y1, x0:x1]
            for ys, xs in components(red):
                if len(ys) > best and len(ys) < 3 * (l["n"] + r["n"]):
                    best, mouth = len(ys), (x0 + xs.mean(), y0 + ys.mean(), xs.max() - xs.min() + 1)
        guessed = mouth is None
        if guessed:
            mouth = (mx, ey + 1.05 * dx, 0.8 * dx)
        skin_px = rgb[white]
        skin = "#%02x%02x%02x" % tuple(int(v) for v in np.median(skin_px, axis=0)) if len(skin_px) else "#fbf8f3"
        ew, eh = (l["w"] + r["w"]) / 2, (l["h"] + r["h"]) / 2
        faces.append({
            "eyes": [[round(l["cx"] / W, 4), round(l["cy"] / H, 4)], [round(r["cx"] / W, 4), round(r["cy"] / H, 4)]],
            "eye": [round(ew / W, 4), round(eh / W, 4)],
            "mouth": [round(mouth[0] / W, 4), round(mouth[1] / H, 4)], "mouthW": round(min(mouth[2], 0.7 * dx) / W, 4),
            "skin": skin, "guessed_mouth": guessed})
    # eyebrows pair up like eyes: when two pairs sit one above the other, the lower one is the eyes
    def over(f, g):
        (a, b), (c, d) = f["eyes"], g["eyes"]
        span = (b[0] - a[0])
        return abs(a[0] - c[0]) < 0.5 * span and 0 < (c[1] - a[1]) * H / W < 1.2 * span
    faces = [f for f in faces if not any(over(f, g) for g in faces if g is not f)]
    if not faces:
        # a face in profile shows one eye: take the biggest, most clearly white-ringed one
        singles = sorted((c for c in cands if c["ring"] >= 0.45 and c["h"] >= c["w"]), key=lambda c: -c["n"])
        if singles:
            c = singles[0]
            skin_px = rgb[white]
            skin = "#%02x%02x%02x" % tuple(int(v) for v in np.median(skin_px, axis=0)) if len(skin_px) else "#fbf8f3"
            faces.append({"eyes": [[round(c["cx"] / W, 4), round(c["cy"] / H, 4)]], "eye": [round(c["w"] / W, 4), round(c["h"] / W, 4)],
                          "mouth": None, "mouthW": None, "skin": skin, "guessed_mouth": True})
    faces.sort(key=lambda f: f["eyes"][0][0])
    return im, faces


def toml(f):
    eyes = ", ".join(f"[{u}, {v}]" for u, v in f["eyes"])
    mouth = f', mouth = [{f["mouth"][0]}, {f["mouth"][1]}], mouthW = {f["mouthW"]}' if f["mouth"] else ""
    return f'face = {{eyes = [{eyes}], eye = [{f["eye"][0]}, {f["eye"][1]}]{mouth}, skin = "{f["skin"]}", blink = true}}'


def main(args):
    if not args:
        sys.exit(__doc__)
    im, faces = find(args[0])
    if not faces:
        print("没找到白面具脸（纯白脸 + 两个黑椭圆眼）")
        return 1
    for i, f in enumerate(faces, 1):
        note = "（侧脸，只找到一只眼；没有嘴的位置，要说话就自己加 mouth）" if len(f["eyes"]) == 1 else "（嘴的位置是估的，看预览确认）" if f["guessed_mouth"] else ""
        print(f"# 第 {i} 张脸" + note)
        print(toml(f))
    if "--preview" in args:
        out = args[args.index("--preview") + 1]
        bg = Image.new("RGBA", im.size, (232, 150, 150, 255))
        bg.alpha_composite(im)
        d = ImageDraw.Draw(bg)
        W, H = im.size
        for f in faces:
            ew, eh = f["eye"][0] * W, f["eye"][1] * W
            for u, v in f["eyes"]:
                d.ellipse([u * W - ew, v * H - eh, u * W + ew, v * H + eh], outline=(0, 200, 0, 255), width=3)
            if not f["mouth"]:
                continue
            u, v = f["mouth"]
            mw = f["mouthW"] * W
            d.ellipse([u * W - mw / 2, v * H - mw / 4, u * W + mw / 2, v * H + mw / 4], outline=(230, 0, 0, 255), width=3)
        bg.convert("RGB").save(out)
        print("预览:", out)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
