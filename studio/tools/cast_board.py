"""全角色同板：把这部片子所有角色的图和画风参考拼成一张，一眼看出谁画偏了（线条粗细、明暗、脸和手的画法、头身比例）。

  python3 studio/tools/cast_board.py <project> [--out art/_cast-board.jpg]

读 projects/<p>/art.toml：第一排是画风参考 + 每个角色的全身图（同一高度，比得出头身比例），第二排是胸像 / 近景，
第三排是手部特写和道具。每张下面写图名。每次新画了角色图、或者换了画风参考，都重新拼一张看一遍。
"""
import sys
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "studio" / "pipeline"))
from paths import PROJECTS  # noqa: E402

FONT = ROOT / "studio" / "render" / "public" / "fonts" / "NotoSansSC.ttf"
PAPER = (246, 241, 230)


def tile(path, h):
    im = Image.open(path).convert("RGBA")
    box = im.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox()
    if box and (box[2] - box[0]) * (box[3] - box[1]) < im.width * im.height * 0.98:
        im = im.crop(box)
    return im.resize((max(1, round(im.width * h / im.height)), h))


def board(proj, out=None):
    pd = PROJECTS / proj
    art = tomllib.loads((pd / "art.toml").read_text(encoding="utf-8"))
    pack = art.get("style", {}).get("pack") or tomllib.loads((pd / "project.toml").read_text(encoding="utf-8")).get("defaults", {}).get("style_pack")
    names = {c["id"]: c.get("name", c["id"]) for c in art.get("character", [])}
    rows = {"full": [], "close": [], "detail": []}
    if pack:
        for r in tomllib.loads((ROOT / "styles" / pack / "draw.toml").read_text(encoding="utf-8")).get("refs", []):
            p = ROOT / "styles" / pack / r
            if p.is_file():
                rows["full"].append((p, "画风参考"))
    for im in art.get("image", []):
        p = pd / im["out"]
        if not p.is_file() or im.get("kind") == "bg":
            continue
        who = "、".join(names.get(w, w) for w in im.get("who", [])) or im.get("kind")
        label = f"{who} · {Path(im['out']).stem}"
        k = im.get("kind", "cel")
        rows["full" if k in ("cel", "sheet") else "close" if k == "bust" else "detail"].append((p, label))
    H = {"full": 520, "close": 380, "detail": 260}
    font = ImageFont.truetype(str(FONT), 22) if FONT.is_file() else ImageFont.load_default()
    built, MAXW = [], 2600     # a long row wraps
    for key in ("full", "close", "detail"):
        row, w = [], 0
        for p, label in rows[key]:
            t = tile(p, H[key])
            if row and w + t.width + 40 > MAXW:
                built.append((row, H[key]))
                row, w = [], 0
            row.append((t, label))
            w += t.width + 40
        if row:
            built.append((row, H[key]))
    if not built:
        sys.exit("art.toml 里还没有画好的角色图")
    gap, lab = 40, 40
    W = max(sum(t.width for t, _ in items) + gap * (len(items) + 1) for items, _ in built)
    Ht = sum(h + lab + gap for _, h in built) + gap
    sheet = Image.new("RGBA", (W, Ht), PAPER + (255,))
    d = ImageDraw.Draw(sheet)
    y = gap
    for items, h in built:
        x = gap
        for t, label in items:
            sheet.alpha_composite(t, (x, y))
            d.text((x, y + h + 6), label, fill=(80, 60, 50), font=font)
            x += t.width + gap
        y += h + lab + gap
    out = Path(out) if out else pd / "art" / "_cast-board.jpg"
    if not out.is_absolute():
        out = pd / out
    out.parent.mkdir(parents=True, exist_ok=True)
    img = sheet.convert("RGB")
    img.thumbnail((2400, 2400))
    img.save(out, quality=86)
    print(out, f"（{sum(len(i) for i, _ in built)} 张）")
    return out


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        sys.exit(__doc__)
    board(a[0], a[a.index("--out") + 1] if "--out" in a else None)
