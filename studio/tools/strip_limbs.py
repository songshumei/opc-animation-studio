"""Take the drawn stick arms and legs off a figure, so code can draw them and make them move.

B8 / B1 figures have stick limbs: thin ink lines ending in white ball hands and small shoes. This tool
removes them from a full-body picture (transparent background) and keeps the body (head, hair, robe),
then prints a puppet layer that puts code-drawn limbs back where they were: same ink, line width,
ball size and shoe, with shoulders and hips where the drawn ones joined the body.

  python3 studio/tools/strip_limbs.py <figure.png|webp> [--view front|right|left] [--out body.webp] [--preview check.png]

--view: which way the figure faces (front = facing the viewer; right / left = side view). Side figures get narrow
shoulders and hips (the code puts the near arm in front of the body and the far one behind it).

The puppet line is in pixels for a figure 600 px tall (feet to top); scale it with s.
Paste it into a layers shot and give it acts (walk, poses, jumps: see motion/puppet.tsx).
"""
import json
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HEIGHT = 600  # puppet units: the figure is this tall at s = 1


def grow(mask, n):
    """Square dilation (n > 0) or erosion (n < 0) by |n| pixels."""
    if n == 0:
        return mask
    im = Image.fromarray(mask.astype(np.uint8) * 255)
    f = ImageFilter.MaxFilter if n > 0 else ImageFilter.MinFilter
    size = 2 * abs(n) + 1
    while size > 1:  # PIL filters are capped; chain them
        s = min(size, 31) | 1
        im = im.filter(f(s))
        size -= s - 1
    return np.asarray(im) > 127


def components(mask):
    h, w = mask.shape
    lab = np.zeros((h, w), np.int32)
    out = []
    ys, xs = np.nonzero(mask)
    for y0, x0 in zip(ys, xs):
        if lab[y0, x0]:
            continue
        n = len(out) + 1
        lab[y0, x0] = n
        q, pts = deque([(y0, x0)]), []
        while q:
            y, x = q.popleft()
            pts.append((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not lab[yy, xx]:
                        lab[yy, xx] = n
                        q.append((yy, xx))
        out.append(np.array(pts))
    return lab, out


def detect(A, lum, r, bot, figH):
    opened = grow(grow(A, -r), r)
    lab, comps = components(opened)
    comps.sort(key=len, reverse=True)
    core = np.zeros_like(A)
    core[tuple(comps[0].T)] = True
    # Limb ends: white balls (hands) and flat dark blobs on the ground (shoes).
    hands, shoes = [], []
    for c in comps[1:]:
        if len(c) < (r * 2) ** 2:
            continue
        L = lum[tuple(c.T)]
        bh, bw = np.ptp(c[:, 0]) + 1, np.ptp(c[:, 1]) + 1
        if len(c) / (bh * bw) > 0.6 and 0.7 < bh / bw < 1.4 and np.median(L) > 165:
            hands.append(c)                          # white ball hand (shaded, thick outline)
        elif c[:, 0].max() > bot - figH * 0.1 and (L < 120).mean() > 0.5 and bw > bh * 0.7:
            shoes.append(c)                          # shoe (a staff tip is narrow and tall)
    # Thin stuff outside the body core; the parts joined to a hand or shoe are limbs.
    ends = np.zeros_like(A)
    for c in hands + shoes:
        ends[tuple(c.T)] = True
    thin = A & ~grow(core, 2)
    _, parts = components(thin | ends)
    ring = grow(core, 3)
    limbs = []
    for c in parts:
        sel = tuple(c.T)
        if not ends[sel].any():
            continue  # hair wisp, beard tip, sleeve corner: keep
        joint = c[ring[sel]]
        if not len(joint):
            continue  # a hand that floats free (holding something): leave it
        m = np.zeros_like(A)
        m[sel] = True
        hand = next((h for h in hands if m[tuple(h.T)].any()), None)
        shoe = next((s for s in shoes if m[tuple(s.T)].any()), None)
        if hand is not None and shoe is not None:
            continue  # a hand on a staff that reaches the ground: not a limb we can redraw
        limbs.append({"mask": m, "joint": joint.mean(axis=0), "hand": hand, "shoe": shoe})
    return core, limbs, hands, shoes


def strip(path, out=None, preview=None, view="front"):
    im = Image.open(path).convert("RGBA")
    rgba = np.asarray(im).astype(np.int32)
    H, W = rgba.shape[:2]
    A = rgba[..., 3] > 100
    ys, xs = np.nonzero(A)
    top, bot = ys.min(), ys.max()
    figH = bot - top
    rgb = rgba[..., :3]
    lum = rgb.mean(axis=2)

    # Lines vanish when the shape is opened by more than half their width; robe, head, balls and shoes stay.
    # Line weight differs from picture to picture: try a few and keep the one that finds the most limbs.
    best = None
    for f in (0.006, 0.009, 0.012, 0.016, 0.021):
        r = max(3, round(figH * f))
        got = detect(A, lum, r, bot, figH)
        n = sum(1 for l in got[1] if l["hand"] is not None) + sum(1 for l in got[1] if l["shoe"] is not None and l["hand"] is None)
        if best is None or n > best[0]:
            best = (n, r, got)
        if n >= 4:
            break
    _, r, (core, limbs, hands, shoes) = best

    arms = [l for l in limbs if l["hand"] is not None]
    legs = [l for l in limbs if l["shoe"] is not None and l["hand"] is None]
    if len(legs) != 2 or not arms:
        print(f"找到 {len(arms)} 只手、{len(legs)} 条腿（至少要 1 只手 + 2 条腿）：这张图的手脚和身体分不开（手搭在身上、拿着东西、侧身挡住），换一张手脚伸开、不碰身子的全身图。", file=sys.stderr)
        if not preview:
            sys.exit(1)
    elif len(arms) == 1:
        print("只拆下 1 只手（另一只贴着身子或东西，留在图上）：代码只画前面那只手和两条腿。", file=sys.stderr)

    # The body: everything but the limbs (one pixel more, to take the anti-aliased edge too).
    gone = np.zeros_like(A)
    for l in limbs:
        gone |= l["mask"]
    gone = grow(gone, 1) & ~grow(core, 1)
    body = rgba.copy()
    body[..., 3][gone] = 0
    # The joint stub left inside the 3 px ring: ink pixels there that lead out to a limb
    for l in limbs:
        jy, jx = l["joint"]
        rr = r + 3
        y0, y1, x0, x1 = int(jy - rr), int(jy + rr), int(jx - rr), int(jx + rr)
        sub = body[max(0, y0):y1, max(0, x0):x1]
        dark = (sub[..., :3].mean(axis=2) < 70) & ~core[max(0, y0):y1, max(0, x0):x1]
        sub[..., 3][dark] = 0

    # Measure, in puppet units (figure HEIGHT tall).
    k = HEIGHT / figH
    lines = np.zeros_like(A)
    for l in limbs:
        lines |= l["mask"]
    for e in hands + shoes:
        lines[tuple(e.T)] = False
    ink_px = rgb[lines & (lum < 110)]
    ink = "#%02x%02x%02x" % tuple(np.median(ink_px, axis=0).astype(int)) if len(ink_px) else "#1b1918"
    line_len = sum(np.hypot(*(l["joint"] - (l["hand"] if l["hand"] is not None else l["shoe"]).mean(axis=0))) for l in limbs) or 1
    lw = lines.sum() / line_len

    ground = bot
    feet = [l["shoe"].mean(axis=0) for l in legs]
    hips = [l["joint"] for l in legs]
    sh = [l["joint"] for l in arms]
    hd = [l["hand"].mean(axis=0) for l in arms]
    cx = np.mean([f[1] for f in feet]) if feet else W / 2
    spec = {"type": "puppet", "id": Path(path).stem, "x": 960, "y": 1000, "s": 1}
    if view == "front":
        spec["view"] = "front"
    hipY = np.mean([h[0] for h in hips]) if hips else top + figH * 0.62
    body_w = W * k
    spec["body"] = {"src": "art/" + Path(out or path).name, "w": round(body_w, 1), "at": [round(cx / W, 4), round(hipY / H, 4)], "whole": True}
    if view != "front":
        spec["body"]["facing"] = 1 if view == "right" else -1
    if sh:
        half = np.mean([abs(s[1] - cx) for s in sh]) if view == "front" else abs(sh[0][1] - sh[-1][1]) * 0.25
        shy = np.mean([s[0] for s in sh]) if view == "front" else min(s[0] for s in sh)
        spec["shoulder"] = [round(half * k / 0.6, 1), round((ground - shy) * k, 1)]
        al = np.mean([np.hypot(*(a - b)) for a, b in zip(sh, hd)]) * k
        spec["arm"] = [round(al * 0.5, 1), round(al * 0.5, 1)]
        spec["handR"] = round(np.mean([np.sqrt(len(h) / np.pi) for h in (l["hand"] for l in arms)]) * k / 0.8, 1)
    if hips:
        # The hip pivot sits inside the robe (legs are drawn behind the body): legs long enough to stride.
        shoe_h = min(np.mean([np.ptp(l["shoe"][:, 0]) for l in legs]), np.mean([np.ptp(l["shoe"][:, 1]) for l in legs]) * 0.5)
        hem = (ground - hipY) * k
        spec["hip"] = [round(np.mean([abs(h[1] - cx) for h in hips]) * k * (0.5 if view == "front" else 0.15), 1), round(hem * 1.7, 1)]
        ll = hem * 1.7 - shoe_h * 0.5 * k
        # the body hangs from that pivot, so its anchor moves up the picture by the same amount
        spec["body"]["at"][1] = round((ground - (ground - hipY) * 1.7) / H, 4)
        spec["leg"] = [round(ll * 0.52, 1), round(ll * 0.52, 1)]
        sc = rgb[tuple(np.concatenate([l["shoe"] for l in legs]).T)]
        spec["foot"] = {"w": round(min(np.mean([np.ptp(l["shoe"][:, 1]) for l in legs]) * k, hem * 0.9), 1), "h": round(shoe_h * k, 1),
                        "color": "#%02x%02x%02x" % tuple(np.median(sc, axis=0).astype(int))}
    if len(arms) == 1:
        spec["arms"] = "front"
    spec["ink"] = ink
    spec["lw"] = round(lw * k, 1)
    spec["hand"] = "round"

    dst = Path(out) if out else Path(path).with_name(Path(path).stem + "-body.webp")
    Image.fromarray(body.astype(np.uint8), "RGBA").save(dst, **({"quality": 90, "method": 6} if dst.suffix == ".webp" else {}))
    spec["body"]["src"] = "art/" + dst.name

    try:
        import find_face
        _, faces = find_face.find(str(dst))
        if faces:
            f0 = faces[0]
            spec["body"]["face"] = {"eyes": f0["eyes"], "eye": f0["eye"], "skin": f0.get("skin", "#fbf8f3"), "blink": True}
    except Exception:
        pass

    if preview:
        pv = Image.new("RGBA", (W * 2 + 20, H), (210, 140, 140, 255))
        pv.alpha_composite(im, (0, 0))
        pv.alpha_composite(Image.fromarray(body.astype(np.uint8), "RGBA"), (W + 20, 0))
        d = ImageDraw.Draw(pv)
        for l in limbs:
            jy, jx = l["joint"]
            d.ellipse([jx - 6, jy - 6, jx + 6, jy + 6], outline=(0, 200, 0, 255), width=3)
        pv.convert("RGB").save(preview)
    return spec


def toml_inline(v):
    if isinstance(v, dict):
        return "{" + ", ".join(f"{k} = {toml_inline(x)}" for k, x in v.items()) + "}"
    if isinstance(v, list):
        return "[" + ", ".join(toml_inline(x) for x in v) + "]"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, str):
        return json.dumps(v, ensure_ascii=False)
    return str(int(v) if float(v).is_integer() else v)


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args[0] in ("-h", "--help"):
        print(__doc__)
        sys.exit(0)
    opt = {}
    rest = []
    i = 0
    while i < len(args):
        if args[i] in ("--out", "--preview", "--view"):
            opt[args[i][2:]] = args[i + 1]
            i += 2
        else:
            rest.append(args[i])
            i += 1
    spec = strip(rest[0], opt.get("out"), opt.get("preview"), opt.get("view", "front"))
    print("  " + toml_inline(spec) + ",")
