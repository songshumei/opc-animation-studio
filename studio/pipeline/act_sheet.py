#!/usr/bin/env python3
"""The acting check: does the picture play what the shot's description says? (skills/shot-description)

  $PY studio/pipeline/act_sheet.py <project>/<ep>                 every 3D shot that has beats
  $PY studio/pipeline/act_sheet.py <project>/<ep> --only 01-1a,01-2a
  $PY studio/pipeline/act_sheet.py <project>/<ep> --todo          shots whose description has no beats yet, or was changed after them

A shot file says, in its [board] table (never drawn, so writing here renders nothing again):

    [board]
    desc = "秦岳听完急报，愣住，慢慢坐下……"      what the user wants to see, in their own words; the AI never rewrites it
    made_for = "…"                              the description the beats were made for (when it differs from desc: to do)
    [[board.beats]]                             what is seen, one after another
    at = 0.0                                    seconds from the start of the shot; a beat lasts until the next one
    see = "韩青拱手报信，秦岳站着听"
    who = ["秦岳", "韩青"]                        whom one has to see in it (names as in the shot; a costume's name for people without a card)
    key = 0.8                                   the telling moment, seconds from the start of the shot (default: 60 % into the beat)
    back = ["韩青"]                              who is meant to stand with their back to us
    small = true                                a wide view on purpose
    close = true                                a close view of several people on purpose

One still is drawn per beat, all of them are joined to one picture (cache/projects/<project>/<ep>/acting/<shot>.jpg), and what can be
measured is: out of the picture, cut off, too small, too near (several people), hidden behind somebody, back to the camera, two people in one place, a beat
that looks like the one before, a motion cut off half way, a beat after the end of the shot. Exit code 1 when something was found.
Whether it is good acting has to be looked at.
"""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import assets as A  # noqa: E402
import build  # noqa: E402
import cards  # noqa: E402
from paths import NODE, RENDER, node_env  # noqa: E402

FPS = build.FPS
FONT = RENDER / "public" / "fonts" / "NotoSansSC.ttf"
NEAR = {2: 6.0, 3: 6.8, 5: 8.0}   # so many people in the picture: the camera at least so many metres from the nearest (at fov 32). Big heads fill the picture soon
TALL = 0.46       # and a person fills at most this much of it, one alone too (2026-12-31, 用户：站着的镜头太近)
SMALL = 0.28      # a person who acts is at least this much of the picture's height
HIP, NCK, RHA, LHA, RAN, LAN = 0, 2, 6, 9, 12, 16


def behind(shot):
    """Why a shot is still to be done, or None."""
    b = shot.get("board") or {}
    if not (b.get("desc") or "").strip():
        return None
    return "还没拆成动作" if not b.get("beats") else "描述改过，动作还没跟上" if b.get("made_for", "").strip() != b["desc"].strip() else None


def spans(beats, dur):
    """[(from, to, key)] in seconds."""
    out = []
    for i, b in enumerate(beats):
        t0, t1 = float(b.get("at", 0)), float(beats[i + 1].get("at", 0)) if i + 1 < len(beats) else dur
        out.append((t0, t1, float(b.get("key", t0 + (t1 - t0) * 0.6))))
    return out


def names_of(spec):
    """The people of a shot in the order the renderer counts them: [(name, how many)]."""
    p, db = spec["params"], A.load()["assets"]
    armies = [a for a in (p.get("armies") or [p]) if a.get("n") != 0]
    zh = {k: v["zh"] for k, v in cards.lib("costumes").items()}
    say = lambda x: db[x["_who"]]["name"] if x.get("_who") else zh.get(x.get("_cid"), "士兵")   # noqa: E731
    return [(say(a), a) for a in [*armies, *(p.get("leaders") or [])]]


def timing_faults(beats, dur):
    out, last = [], -1.0
    for i, (t0, t1, key) in enumerate(spans(beats, dur), 1):
        if t0 >= dur:
            out.append(f"第 {i} 拍在 {t0:g} 秒，镜头只有 {dur:.1f} 秒，看不到")
        elif t0 <= last:
            out.append(f"第 {i} 拍的时间没有排在上一拍后面")
        elif min(t1, dur) - t0 < 0.5:
            out.append(f"第 {i} 拍只有 {min(t1, dur) - t0:.1f} 秒，来不及看清")
        elif not t0 <= key <= min(t1, dur):
            out.append(f"第 {i} 拍的 key = {key:g} 不在这一拍里（{t0:g}–{min(t1, dur):.1f} 秒）")
        last = t0
    if beats and float(beats[0].get("at", 0)) > 0.3:
        out.append(f"第 1 拍从 {beats[0]['at']:g} 秒开始，前面没有写演什么")
    return out


def half_done(people, dur):
    """Motions that are played once and are cut off before they are over."""
    M, out = cards.moves3(), []
    for name, x in people:
        t, L = 0.0, x.get("acts") or []
        for i, a in enumerate(L):
            secs, m = a.get("secs", 4), M.get(a.get("do") or "stand")
            secs = max(secs, a.get("move", 4 if a.get("go") else 0))
            if m and m.get("once") and t < dur:
                need = len(m["frames"]) / 30 / a.get("speed", 1) + a.get("_step", 0) + (a.get("move", 4) if a.get("go") else 0)
                have = min(secs + sum(b.get("secs", 4) for b in L[i + 1:] if b.get("_since") and b.get("do") == a["do"]), dur - t)
                if have < need * 0.8 and not a.get("cut") and not a.get("_since"):   # cut = true: only its beginning is wanted
                    out.append(f"{name} 的「{a['do']}」要 {need:.1f} 秒，只给了 {have:.1f} 秒，做一半就断了（只要前半段就写 cut = true）")
            t += secs
    return out


def by_name(names, known):
    """The names a beat gives, as the shot knows them: an alias or an asset id counts too."""
    db = A.load()["assets"]
    return [n if n in known else (db.get(A.find(n)) or {}).get("name", n) for n in names]


def picture_faults(beats, looks, people):
    """looks: what the renderer said of each beat (Army.tsx Probe)."""
    out, before = [], None
    known = {n for n, _ in people}
    beats = [{**b, "who": by_name(b.get("who", []), known), "back": by_name(b.get("back", []), known)} for b in beats]
    for i, (b, L) in enumerate(zip(beats, looks), 1):
        if L is None:
            continue
        here = {}
        for p in L["people"]:
            here.setdefault(people[p["k"]][0], []).append(p)
        crowd = L["people"]
        for n in b.get("who", []):
            if n not in known:
                out.append(f"第 {i} 拍要看见「{n}」，镜头里没有这个人（有：{'、'.join(sorted(known))}）")
                continue
            P = here.get(n) or []
            inside = [p for p in P if 0.01 < p["head"][0] < 0.99 and p["head"][1] > 0.0 and p["head"][1] < 0.97]
            if not inside:
                out.append(f"第 {i} 拍：{n} 不在画面里")
                continue
            p = max(inside, key=lambda q: q["r"])
            ys = [q[1] for q in p["at"]] + [p["head"][1] - p["r"]]
            tall = max(ys) - min(ys)
            if tall > TALL and not b.get("close"):
                out.append(f"第 {i} 拍：镜头太近，{n} 占了画面高的 {tall * 100:.0f}%（最多 {TALL * 100:.0f}%）：机位退远；故意拍近景就写 close = true")
            if min(ys) < -0.02:
                out.append(f"第 {i} 拍：{n} 的头顶或手伸出画面上边")
            hands = [q for q in (p["at"][RHA], p["at"][LHA]) if not (0 <= q[0] <= 1)]
            if hands:
                out.append(f"第 {i} 拍：{n} 的手伸到画面外了")
            if p["r"] < SMALL / 7.5 and tall < SMALL and not b.get("small"):
                out.append(f"第 {i} 拍：{n} 只占画面高的 {tall * 100:.0f}%，动作和表情看不清（故意拍全景就写 small = true）")
            if p["front"] < -0.25 and n not in b.get("back", []):
                out.append(f"第 {i} 拍：{n} 背对镜头，看不到脸（故意的就写 back = [\"{n}\"]）")
            for q in crowd:
                if q is not p and q["d"] < p["d"] - 0.15:
                    dx, dy = (q["head"][0] - p["head"][0]) * L["aspect"], q["head"][1] - p["head"][1]
                    if (dx * dx + dy * dy) ** 0.5 < (q["r"] + p["r"]) * 0.8:
                        out.append(f"第 {i} 拍：{n} 的脸被 {people[q['k']][0]} 挡住了")
                        break
        seen = [p for p in crowd if -0.02 < p["head"][0] < 1.02 and -0.05 < p["head"][1] < 1.0]
        need = next((v for k, v in sorted(NEAR.items(), reverse=True) if len(seen) >= k), 0)
        if need and not b.get("close"):
            p = max(seen, key=lambda q: q["r"])
            if p["r"] > 0.72 / need * 1.06:
                out.append(f"第 {i} 拍：画面里有 {len(seen)} 个人，镜头太近，{people[p['k']][0]} 的头占了画面高的 {p['r'] * 200:.0f}%（最多 {144 / need:.0f}%）：机位退到 {need:g} 米以外（故意拍近景就写 close = true）")
        few = [p for p in crowd if len(here[people[p["k"]][0]]) <= 3]
        for j, p in enumerate(few):
            for q in few[j + 1:]:
                a, c = p["world"][NCK], q["world"][NCK]
                both = p["do"].endswith((".a", ".b", ".c")) and q["do"].endswith((".a", ".b", ".c"))   # recorded together: they may touch
                near = sum((u - v) ** 2 for u, v in zip(p["hw"], q["hw"])) ** 0.5
                if p["k"] != q["k"] and near < (p["hr"] + q["hr"]) * (0.6 if both else 0.9):
                    out.append(f"第 {i} 拍：{people[p['k']][0]} 和 {people[q['k']][0]} 的头撞在一起，要站开些（双人镜头写 gap）")
                    continue
                if p["k"] != q["k"] and sum((u - v) ** 2 for u, v in zip(a, c)) ** 0.5 < 0.3:
                    out.append(f"第 {i} 拍：{people[p['k']][0]} 和 {people[q['k']][0]} 挤在同一个地方，身体会穿过去")
        if before:
            same = []
            for n in b.get("who", []):
                p, q = (here.get(n) or [None])[0], (before.get(n) or [None])[0]
                if p and q:
                    # the furthest any joint has moved, seen from the hips and over the ground
                    moved = max(max(abs(u - v) for u, v in zip(a, c)) for a, c in zip(p["world"], q["world"]))
                    turned = max(abs(u - v) for u, v in zip(p["look"], q["look"]))   # a nod
                    if moved < 0.13 and turned < 0.17:
                        same.append(n)
            if b.get("who") and len(same) == len(b["who"]) and not b.get("still"):
                out.append(f"第 {i} 拍和第 {i - 1} 拍身体几乎没变（{'、'.join(same)}）：观众看不出演了新的东西（只换表情、故意停住就写 still = true）")
        before = here
    return list(dict.fromkeys(out))


def sheet(out, title, desc, beats, sp, files, faults):
    from PIL import Image, ImageDraw, ImageFont
    F = lambda n: ImageFont.truetype(str(FONT), n)   # noqa: E731
    w, h, cap, top = 640, 360, 74, 92
    cols = min(3, len(files))
    rows = (len(files) + cols - 1) // cols
    foot = 30 * len(faults) + (16 if faults else 0)
    W = Image.new("RGB", (cols * w, top + rows * (h + cap) + foot), (22, 22, 28))
    d = ImageDraw.Draw(W)

    def wrap(text, font, width, most):
        L, cur = [], ""
        for ch in text:
            if d.textlength(cur + ch, font=font) > width:
                L.append(cur)
                cur = ""
            cur += ch
        L.append(cur)
        return L[:most]
    d.text((12, 6), title, fill=(255, 210, 120), font=F(20))
    for k, ln in enumerate(wrap(desc, F(20), W.width - 24, 2)):
        d.text((12, 32 + 27 * k), ln, fill=(235, 235, 235), font=F(20))
    for i, f in enumerate(files):
        x, y = (i % cols) * w, top + (i // cols) * (h + cap)
        im = Image.open(f).convert("RGB")
        im.thumbnail((w, h))
        W.paste(im, (x + (w - im.width) // 2, y))
        d.text((x + 10, y + h + 4), f"第 {i + 1} 拍  {sp[i][0]:.1f} - {sp[i][1]:.1f} 秒", fill=(255, 210, 120), font=F(17))
        for k, ln in enumerate(wrap(beats[i].get("see", ""), F(18), w - 20, 2)):
            d.text((x + 10, y + h + 25 + 23 * k), ln, fill=(235, 235, 235), font=F(18))
    for k, t in enumerate(faults):
        d.text((12, W.height - foot + 6 + 30 * k), "! " + t, fill=(255, 150, 130), font=F(18))
    out.parent.mkdir(parents=True, exist_ok=True)
    W.save(out, quality=88)


def main():
    args = sys.argv[1:]
    if not args or args[0].startswith("-"):
        sys.exit(__doc__)
    proj, ep = build.parse_episode(args[0])
    only = set(args[args.index("--only") + 1].split(",")) if "--only" in args else None
    if "--todo" in args:
        left = [(s["id"], behind(s), s["board"]["desc"]) for s in build.load(build.Plan(proj, ep).dir)[1] if behind(s)]
        print("\n".join(f"{i}  {why}：{d}" for i, why, d in left) or "每个有描述的镜头都已经拆成动作")
        return
    P = build.plan(proj, ep)
    todo = [s for s in P.shots if (s.get("board") or {}).get("beats") and s["template"] == "army3d" and (only is None or s["id"] in only)]
    if not todo:
        sys.exit("没有可以检查的镜头（要有 [[board.beats]]，template = \"army3d\"）")
    out, jobs = P.out / "acting", []
    (out / "beats").mkdir(parents=True, exist_ok=True)
    for s in todo:
        dur = s["_dur"] / FPS
        spec = {**s["_spec"], "transition": "cut", "params": {**s["_spec"]["params"], "_probe": True}}
        spec.pop("prev", None)
        for i, (t0, _, key) in enumerate(spans(s["board"]["beats"], dur)):
            f = out / "beats" / f"{s['id']}-{i + 1}.png"
            for old in (f, f.with_name(f.name + ".json")):
                old.unlink(missing_ok=True)
            if t0 < dur:
                jobs.append({"id": f"{s['id']}-{i + 1}", "out": str(f), "at": min(key, dur - 0.05) / dur, "scale": 1 / 3, "spec": spec})
    if jobs:
        jf = out / "_jobs.json"
        jf.write_text(json.dumps(jobs, ensure_ascii=False), encoding="utf-8")
        subprocess.run([NODE, "scripts/render-shots.mjs", str(jf), "--stills"], cwd=RENDER, env=node_env(RENDER_PARALLEL="2"), check=True, stdout=subprocess.DEVNULL)
    bad = 0
    for s in todo:
        dur, beats, people = s["_dur"] / FPS, s["board"]["beats"], names_of(s["_spec"])
        files = [out / "beats" / f"{s['id']}-{i + 1}.png" for i in range(len(beats))]
        have = [i for i, f in enumerate(files) if f.exists()]
        looks = [json.loads(f.with_name(f.name + ".json").read_text()) if f.exists() and f.with_name(f.name + ".json").exists() else None for f in files]
        faults = timing_faults(beats, dur) + half_done(people, dur) + picture_faults(beats, looks, people)
        if any(looks[i] is None for i in have):
            faults.append("渲染器没有报告人的位置，出画、遮挡没有检查到")
        why = behind(s)
        if why:
            faults.append(why)
        faults += [n for n in s["_notes"] if "没有定稿图" not in n and "未定稿" not in n]
        sp = spans(beats, dur)
        pic = out / f"{s['id']}.jpg"
        sheet(pic, f"{s['id']}  {dur:.1f} 秒", s["board"].get("desc", ""), [beats[i] for i in have], [(sp[i][0], min(sp[i][1], dur)) for i in have], [files[i] for i in have], faults)
        bad += len(faults)
        print(f"{'✔' if not faults else '⚠'} {s['id']}  {dur:.1f} 秒，{len(beats)} 拍 → {pic}")
        for t in faults:
            print(f"    {t}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
