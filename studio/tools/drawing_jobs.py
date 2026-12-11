"""Drawing jobs for a project's pictures: what to draw, the full prompt, and which reference images to attach.

A project lists its pictures in projects/<p>/art.toml (see `example` below). This tool turns each one into a job:
  prompt  = "ignore earlier chats" + the style pack's rules (styles/<pack>/draw.toml) + who is in it + what to draw
  attach  = the style pack's reference sheet, then the approved pictures of every character in it
so every picture is drawn with the same style and the same character references (drawing from text alone drifts).
Draw with any image tool that takes reference images; save the result at the job's `out`.

  python3 studio/tools/drawing_jobs.py <project>            list: what is drawn, what is still to draw
  python3 studio/tools/drawing_jobs.py <project> --todo     the jobs still to draw, as JSON (prompt + attach + out)
  python3 studio/tools/drawing_jobs.py <project> --all      every job as JSON
  python3 studio/tools/drawing_jobs.py <project> post       after drawing: a PNG saved next to a .webp / .jpg `out` is
                                                            converted (smaller), fake transparent backgrounds made real
                                                            (clear_bg), and the face = {...} lines printed (find_face)
  python3 studio/tools/drawing_jobs.py example              print an example art.toml
"""
import json
import subprocess
import sys
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "studio" / "pipeline"))
from paths import PROJECTS  # noqa: E402

EXAMPLE = '''# 这部片子要画的图。studio/tools/drawing_jobs.py 按它给每张图拼出完整提示词、列出要附的参考图。
# kind：sheet 设定图 · cel 全身整姿势（透明底）· bust 胸像 / 半身（透明底）· hand 手部接触特写（透明底）·
#       prop 道具（透明底）· bg 背景（不透明、没有人）·
#       rig 给代码手脚用的全身图（透明底，手脚伸开、不碰身子；view = "front" | "right" | "left"）：
#           post 会用 strip_limbs 去掉手脚、只留身子，打出一行 puppet（手脚由代码画，能走、跑、比划）
# 先画每个角色的设定图（sheet），定稿后写进 character.refs，之后每张图都会附上它。
# out 写 .webp（小，带透明）；生图工具给的 PNG 存成同名 .png，post 会自动转。
# 本来就不透明的图（比如从别的图裁下来的整块门板）写 opaque = true，post 不会去"清理背景"。

[style]
pack = "b8-myth-cel"     # 不写就用项目的 style_pack
note = ""                # 这部片子另加的画风要求（英文）

[[character]]
id = "duke"
name = "周公"
look = "the Duke of Zhou: black topknot under a small black cloth crown with a green jade pin, long black beard, dark ink-blue knee-length robe, collar crossing right over left, wide red sash, round green jade pendant"
refs = ["art/duke-sheet.webp"]

[[image]]
out = "art/duke-sheet.webp"
kind = "sheet"
who = ["duke"]
draw = "four pictures in one row: full figure front view; full figure three-quarter view facing right; head-and-shoulders surprised; head-and-shoulders warm smile"

[[image]]
out = "art/hall.webp"
kind = "bg"
draw = "the inside of a Western Zhou noble's hall seen from the front: red lacquered pillars, a low table on the left, an open doorway on the right with afternoon sun"

[[image]]
out = "art/duke-eat.webp"
kind = "cel"
who = ["duke"]
draw = "he kneels behind a low table eating; he has just heard someone at the door on the RIGHT: head turns sharply right, eyebrows up, mouth open, chopsticks still raised"
'''

KIND = {
    "sheet": ("Draw ONE character sheet with a REAL transparent background (no frames, no panels, no text, no labels): "
              "the pictures side by side in one row with clear empty space between them, all at the same scale."),
    "cel": ("Draw ONE picture with a REAL transparent background (alpha channel; do NOT paint a checkerboard, no floor, "
            "no text). Full figure from the top of the head to the feet, nothing cut off; the whole body acts."),
    "bust": ("Draw ONE picture with a REAL transparent background (alpha channel; do NOT paint a checkerboard, no text). "
             "Waist-up close-up: keep the arms and hands visible, so it still reads as this style; the picture ends in a "
             "straight cut at the waist."),
    "hand": "Draw ONE picture with a REAL transparent background (alpha channel; do NOT paint a checkerboard, no text).",
    "prop": ("Draw ONE object with a REAL transparent background (alpha channel; do NOT paint a checkerboard, no text), "
             "lit from the same direction as the scenes."),
    "bg": "Draw ONE background painting, {ratio}, filling the whole picture.",
    "rig": ("Draw ONE picture with a REAL transparent background (alpha channel; do NOT paint a checkerboard, no floor, "
            "no text). Full figure from the top of the head to the feet, nothing cut off."),
}
TRANSPARENT = {"sheet", "cel", "bust", "hand", "prop", "rig"}
VIEW = {"front": "FRONT view, facing the viewer", "right": "SIDE view facing RIGHT", "left": "SIDE view facing LEFT"}


def load(proj):
    pd = PROJECTS / proj
    f = pd / "art.toml"
    if not f.is_file():
        sys.exit(f"{f} 不存在。先写这部片子要画的图（python3 studio/tools/drawing_jobs.py example 看格式）")
    art = tomllib.loads(f.read_text(encoding="utf-8"))
    ptoml = tomllib.loads((pd / "project.toml").read_text(encoding="utf-8"))
    d = ptoml.get("defaults", {})
    pack = art.get("style", {}).get("pack") or d.get("style_pack")
    if not pack:
        sys.exit("art.toml 的 [style] pack 和项目的 style_pack 都没写：不知道用哪个画风")
    pdir = ROOT / "styles" / pack
    dt = pdir / "draw.toml"
    if not dt.is_file():
        sys.exit(f"画风 {pack} 还没有出图描述（{dt}）")
    draw = tomllib.loads(dt.read_text(encoding="utf-8"))
    return pd, art, draw, pdir, d.get("aspect", "16:9")


def jobs(proj):
    pd, art, draw, pdir, aspect = load(proj)
    chars = {c["id"]: c for c in art.get("character", [])}
    note = art.get("style", {}).get("note", "")
    out = []
    for im in art.get("image", []):
        kind = im.get("kind", "cel")
        if kind not in KIND:
            sys.exit(f"{im.get('out')}：kind 只能是 {' / '.join(KIND)}")
        who = [chars[w] for w in im.get("who", []) if w in chars]
        missing = [w for w in im.get("who", []) if w not in chars]
        style_refs = [pdir / r for r in draw.get("refs", [])]
        char_refs = []
        for c in who:
            for r in c.get("refs", []):
                if r != im["out"]:     # a sheet is not its own reference
                    char_refs.append(pd / r)
        extra = [pd / r for r in im.get("refs", [])]
        attach = [p for p in style_refs + char_refs + extra]
        n_style = len(style_refs)
        lines = ["Ignore any earlier pictures or characters from previous chats."]
        if n_style:
            lines.append(f"Image{'s 1-%d are' % n_style if n_style > 1 else ' 1 is'} the STYLE reference only: copy how it is "
                         "drawn, do NOT draw anyone from it.")
        lines.append(draw["style"].strip())
        if kind == "bg":
            lines.append(draw.get("background", "").strip())
        else:
            lines.append(draw["body"].strip())
        if note:
            lines.append(note.strip())
        i = n_style + 1
        for c in who:
            k = len([r for r in c.get("refs", []) if r != im["out"]])
            refs_txt = (f" (image{'s %d-%d' % (i, i + k - 1) if k > 1 else ' %d' % i} show{'' if k > 1 else 's'} them; keep the "
                        "head, face, hair, headwear and costume exactly)") if k else ""
            lines.append(f"CHARACTER {c.get('name', c['id'])}: {c['look'].strip()}{refs_txt}.")
            i += k
        if extra:
            lines.append(f"Image{'s %d-%d' % (i, i + len(extra) - 1) if len(extra) > 1 else ' %d' % i}: {im.get('refs_note', 'more reference')}.")
        if kind == "hand":
            lines.append(draw.get("hand", "").strip())
        if kind == "rig":
            lines.append(draw.get("rig", "").strip().format(view=VIEW[im.get("view", "front")]))
        lines.append(KIND[kind].format(ratio="16:9 landscape" if aspect != "9:16" else "9:16 portrait (tall)"))
        lines.append(im["draw"].strip())
        target = pd / im["out"]
        out.append({"out": im["out"], "kind": kind, "view": im.get("view", "front"), "transparent": kind in TRANSPARENT and not im.get("opaque"),
                    "prompt": "\n\n".join(x for x in lines if x),
                    "attach": [str(p) for p in attach], "missing_refs": [str(p) for p in attach if not p.is_file()],
                    "unknown_characters": missing, "done": target.is_file()})
    return pd, out


def post(proj):
    pd, js = jobs(proj)
    import numpy as np
    from PIL import Image
    for j in js:
        f = pd / j["out"]
        png = f.with_suffix(".png")
        if f.suffix.lower() in (".webp", ".jpg", ".jpeg") and png.is_file() and not f.is_file():
            # drawn as PNG, kept small: WebP keeps transparency at a seventh of the size
            im = Image.open(png)
            im = im.convert("RGBA" if j["transparent"] else "RGB")
            if j["kind"] != "bg":
                im.thumbnail((1200, 1200), Image.LANCZOS)
            im.save(f, quality=90 if j["transparent"] else 86, **({"method": 6} if f.suffix.lower() == ".webp" else {}))
            png.unlink()
            print(f"· {j['out']}：从 {png.name} 转好（{f.stat().st_size // 1024} KB）")
        if not f.is_file() or not j["transparent"]:
            continue
        a = np.asarray(Image.open(f).convert("RGBA"))[..., 3]
        if (a < 20).mean() < 0.05:
            print(f"· {j['out']}：背景不是真透明，清理一下")
            subprocess.run([sys.executable, str(HERE / "clear_bg.py"), str(f), str(f)], check=False)
        if j["kind"] == "rig":
            r = subprocess.run([sys.executable, str(HERE / "strip_limbs.py"), str(f), "--view", j["view"]], capture_output=True, text=True)
            print(f"· {j['out']} → 代码手脚（贴进 layers 的 layers 里，再加 acts）：")
            print("  " + (r.stdout.strip() or r.stderr.strip()).replace("\n", "\n  "))
            continue
        if j["kind"] in ("cel", "bust", "sheet"):
            r = subprocess.run([sys.executable, str(HERE / "find_face.py"), str(f)], capture_output=True, text=True)
            if "face =" in r.stdout:
                print(f"· {j['out']} 的脸（眨眼 / 看 / 说话用，贴进镜头的这一层）：")
                print("  " + r.stdout.strip().replace("\n", "\n  "))


def main(args):
    if not args:
        sys.exit(__doc__)
    if args[0] == "example":
        print(EXAMPLE)
        return
    proj = args[0]
    if "post" in args[1:]:
        post(proj)
        return
    pd, js = jobs(proj)
    if "--todo" in args or "--all" in args:
        sel = js if "--all" in args else [j for j in js if not j["done"]]
        print(json.dumps(sel, ensure_ascii=False, indent=1))
        return
    for j in js:
        flag = "✓" if j["done"] else "待画"
        warn = ""
        if j["missing_refs"]:
            warn += "  缺参考图：" + "、".join(Path(p).name for p in j["missing_refs"])
        if j["unknown_characters"]:
            warn += "  art.toml 里没有这些角色：" + "、".join(j["unknown_characters"])
        print(f"{flag:3} {j['kind']:6} {j['out']}  （附 {len(j['attach'])} 张参考）{warn}")
    left = sum(not j["done"] for j in js)
    print(f"共 {len(js)} 张，待画 {left} 张。--todo 导出待画的提示词和参考图。")


if __name__ == "__main__":
    main(sys.argv[1:])
