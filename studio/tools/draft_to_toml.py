#!/usr/bin/env python3
"""Write approved segment drafts into an episode's script.toml: [segments], [questions], [[segment]], [[line]], [[scene]].

    python3 studio/tools/draft_to_toml.py <episode>/script.toml drafts/seg1-v3.md drafts/seg2-v2.md      # dry run: summary only
    python3 studio/tools/draft_to_toml.py <episode>/script.toml drafts/*.md --write                      # write it
    python3 studio/tools/draft_to_toml.py ... --write --replace-all --move-orphans <backup-dir>          # rewrite the whole episode

Draft format: skills/script-writing/references/<zh-CN|en>/output.md.  In short: '# ① title', '## scene heading',
one sentence a line, 'who：line' for a character, and optional '> key：value' lines under the title (segment plan)
or under a scene heading (scene fields).  A line may end with markers: 〔开 q-id〕 〔收 q-id〕 〔年 -403〕 〔旁白〕
(English: 〔opens q-id〕 〔closes q-id〕 〔year -403〕 〔narration〕).

Merging, so that a rewrite keeps what the workbench already made:
- only the segments in the drafts are replaced; other segments stay (--replace-all drops them);
- a line whose segment, speaker and text are unchanged keeps its id, so its voice and shots stay; its other fields
  (refs, quote, pause...) are kept too.  New lines get the next free number in their segment;
- the k-th scene of a segment reuses the id of that segment's k-th old scene; a field the draft does not give keeps
  its old value (the same for the segment plan);
- shots whose line is gone are orphans: the dry run lists them, and --write refuses until you say what to do with
  them: --move-orphans DIR (move the shot files there) or --keep-orphans.
Every other table in script.toml ([episode], [episode.voices], [style], ...) is kept as written.

Exit code: 0 ok, 1 refused or invalid, 2 bad arguments or file.  Python 3.11+ (tomllib) or the tomli package.
"""
import argparse
import difflib
import json
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from script_check import EN_RATE, NOT_NAME, ROLE, ZH_RATE, count_chars  # noqa: E402

try:
    import tomllib
except ModuleNotFoundError:
    try:
        import tomli as tomllib
    except ModuleNotFoundError:
        sys.exit("draft_to_toml needs Python 3.11+ or the tomli package")

ROLES = ["钩子", "铺垫", "解释", "冲突", "反转", "悬念", "梗"]   # studio/server/wb.py ROLES
ROLES_EN = {"hook": "钩子", "setup": "铺垫", "explain": "解释", "conflict": "冲突", "twist": "反转", "cliffhanger": "悬念", "joke": "梗"}
OWNED = {"segments", "questions", "segment", "line", "scene"}
CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳"

# '> key：value' lines; the same word means a segment field before the first '##' and a scene field after it
SEG_KEYS = {"段号": "seg", "seg": "seg", "标题": "title", "title": "title",
            "核心问题": "question", "问题": "question", "question": "question",
            "内容": "content", "content": "content", "编号": "ids", "ids": "ids",
            "梗与画面": "memes", "画面": "memes", "visuals": "memes", "memes": "memes",
            "段尾悬念": "cliffhanger", "cliffhanger": "cliffhanger", "秒数": "secs", "secs": "secs", "备注": "notes", "notes": "notes"}
SCENE_KEYS = {"作用": "role", "role": "role", "要点": "point", "point": "point",
              "画面": "visual", "visual": "visual", "年份": "year", "year": "year", "素材": "assets", "assets": "assets"}
KEY_LINE = re.compile(r"^>\s*([^\s：:]+)\s*[：:]\s*(.*)$")
Q_LINE = re.compile(r"^>\s*(?:悬念|question)\s+(q-[\w-]+)\s*[：:]\s*(.+)$", re.I)
MARK = re.compile(r"〔\s*(开|收|年|旁白|opens|closes|year|narration)\s*([^〕]*)〕", re.I)
YEAR_BC = re.compile(r"公元前\s*(\d{1,4})\s*年|(\d{1,4})\s*BC\b")
VERSION = re.compile(r"\s*[（(]\s*v\d+\s*[)）]\s*$", re.I)


def fail(msg, code=1):
    print(msg, file=sys.stderr)
    sys.exit(code)


def seg_from_title(title):
    for i, ch in enumerate(CIRCLED):
        if ch in title:
            return f"{i + 1:02d}"
    m = re.search(r"(?:第\s*|segment\s+|seg\s*)(\d{1,2})", title, re.I)
    return f"{int(m.group(1)):02d}" if m else None


def parse_draft(path):
    """-> {seg, title, plan, questions, scenes: [{heading, fields, lines}]}"""
    d = {"file": str(path), "seg": None, "title": None, "plan": {}, "questions": {}, "scenes": []}
    sc = None
    for n, raw in enumerate(Path(path).read_text(encoding="utf-8").splitlines(), 1):
        s = raw.strip()
        if not s or s.startswith(("```", "|", "- ", "* ", "**")):
            continue
        if s.startswith("## "):
            sc = {"heading": s[3:].strip(), "fields": {}, "lines": []}
            d["scenes"].append(sc)
            continue
        if s.startswith("# "):
            d["title"] = d["title"] or s[2:].strip()
            continue
        if s.startswith(">"):
            m = Q_LINE.match(s)
            if m:
                d["questions"][m.group(1)] = m.group(2).strip()
                continue
            m = KEY_LINE.match(s)
            if m:
                k, v = m.group(1).lower() if m.group(1).isascii() else m.group(1), m.group(2).strip()
                table = SCENE_KEYS if sc else SEG_KEYS
                if k in table:
                    (sc["fields"] if sc else d["plan"])[table[k]] = v
            continue   # other '>' lines are notes
        if s.startswith("#"):
            continue
        if sc is None:
            sc = {"heading": "", "fields": {}, "lines": []}
            d["scenes"].append(sc)
        ln = {"n": n, "opens": [], "closes": []}
        narration = False
        for kind, arg in MARK.findall(s):
            kind = kind.lower()
            if kind in ("开", "opens"):
                ln["opens"] += arg.split()
            elif kind in ("收", "closes"):
                ln["closes"] += arg.split()
            elif kind in ("年", "year"):
                ln["year"] = int(arg.strip())
            else:
                narration = True
        text = MARK.sub("", s).strip()
        m = ROLE.match(text)
        if m and not narration and not re.match(r"^\d", m.group(1)) and not set(m.group(1)) & NOT_NAME:
            ln["who"], text = m.group(1), m.group(2).strip()
        ln["text"] = text
        if "year" not in ln:
            y = YEAR_BC.search(text)
            if y:
                ln["year"] = -int(y.group(1) or y.group(2))
        sc["lines"].append(ln)
    d["seg"] = d["plan"].pop("seg", None) or seg_from_title(d["title"] or "")
    if d["seg"] and d["seg"].isdigit():
        d["seg"] = f"{int(d['seg']):02d}"
    d["title"] = d["plan"].pop("title", None) or VERSION.sub("", d["title"] or "")
    if not d["seg"]:
        fail(f"{path}: 不知道是第几段：标题里写 ①②…，或加一行「> 段号：03」 / no segment number: put ① in the title or add '> seg: 03'", 2)
    return d


def split_blocks(text):
    """-> (preamble, [(name, is_array, block_text)]) for the top-level tables, in file order."""
    head = re.compile(r"^\s*(\[\[?)\s*([^\]\s]+)\s*\]\]?\s*(#.*)?$")
    pre, blocks, cur, in_ml = [], [], None, False
    for raw in text.splitlines(keepends=True):
        m = None if in_ml else head.match(raw)
        if m:
            cur = [m.group(2), m.group(1) == "[[", [raw]]
            blocks.append(cur)
        else:
            (cur[2] if cur else pre).append(raw)
        if raw.count('"""') % 2 or raw.count("'''") % 2:
            in_ml = not in_ml
    return "".join(pre), [(n, a, "".join(b)) for n, a, b in blocks]


def val(v):
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, list):
        return "[" + ", ".join(val(x) for x in v) + "]"
    if isinstance(v, dict):
        return "{ " + ", ".join(f"{json.dumps(k, ensure_ascii=False)} = {val(x)}" for k, x in v.items()) + " }"
    return json.dumps(str(v), ensure_ascii=False)


def key(k):
    return k if re.fullmatch(r"[A-Za-z0-9_-]+", k) else json.dumps(k, ensure_ascii=False)


def table(name, fields, order):
    keys = [k for k in order if k in fields] + [k for k in fields if k not in order]
    return f"[[{name}]]\n" + "".join(f"{key(k)} = {val(fields[k])}\n" for k in keys if fields[k] not in (None, "", []))


def est_secs(lines):
    words = sum(len(l["text"].split()) for l in lines)
    han = sum(1 for l in lines for ch in l["text"] if "一" <= ch <= "鿿")
    if han * 2 < words:
        return round(words / EN_RATE)
    return round(sum(count_chars(l["text"].replace("【", "").replace("】", "")) for l in lines) / ZH_RATE)


def default_role(heading):
    h = heading.lower()
    if "钩子" in h or "hook" in h:
        return "钩子"
    if "段尾" in h or "悬念" in h or "cliffhanger" in h or "ending" in h:
        return "悬念"
    return "铺垫"


def default_point(heading):
    return re.sub(r"^(场\s*\d+\s*[：:\s]|scene\s*\d+\s*[:.\s])\s*", "", heading, flags=re.I).strip()


def main():
    ap = argparse.ArgumentParser(description="Write approved drafts into script.toml (dry run unless --write).")
    ap.add_argument("script", help="episodes/<ep>/script.toml (created if missing)")
    ap.add_argument("drafts", nargs="+", help="segment drafts, one segment each")
    ap.add_argument("--write", action="store_true", help="write script.toml (default: only print the summary)")
    ap.add_argument("--replace-all", action="store_true", help="drop the segments that no draft gives")
    ap.add_argument("--move-orphans", metavar="DIR", help="move shots whose line is gone into DIR")
    ap.add_argument("--keep-orphans", action="store_true", help="leave orphan shots where they are")
    a = ap.parse_args()

    sp = Path(a.script)
    text = sp.read_text(encoding="utf-8") if sp.exists() else ""
    try:
        old = tomllib.loads(text) if text else {}
    except tomllib.TOMLDecodeError as e:
        fail(f"{sp}: TOML 读不了 / cannot parse: {e}", 2)
    drafts = [parse_draft(p) for p in a.drafts]
    segs_new = [d["seg"] for d in drafts]
    if len(set(segs_new)) != len(segs_new):
        fail(f"同一段给了两份稿 / two drafts for one segment: {segs_new}", 2)

    old_lines = old.get("line", [])
    old_scenes = old.get("scene", [])
    old_plans = {str(s.get("id")): s for s in old.get("segment", [])}
    titles = dict(old.get("segments", {}))
    questions = dict(old.get("questions", {}))
    keep_segs = set() if a.replace_all else {str(l.get("seg")) for l in old_lines} | set(titles) | set(old_plans)
    keep_segs -= set(segs_new)

    used_scene = {str(s["id"]) for s in old_scenes if str(s.get("seg")) in keep_segs}
    all_scene_nums = [int(m.group(1)) for s in old_scenes if (m := re.fullmatch(r"s(\d+)", str(s.get("id"))))]
    next_scene = [max(all_scene_nums, default=0)]

    def new_scene_id():
        while True:
            next_scene[0] += 1
            sid = f"s{next_scene[0]:02d}"
            if sid not in used_scene:
                used_scene.add(sid)
                return sid

    shots_dir = sp.parent / "shots"
    shot_line = {}
    for f in sorted(shots_dir.glob("*.toml")) if shots_dir.is_dir() else []:
        try:
            shot_line[f] = str(tomllib.loads(f.read_text(encoding="utf-8")).get("line") or "")
        except tomllib.TOMLDecodeError:
            continue
    shot_refs = [x for x in shot_line.values() if x]
    new_lines, new_scenes, plans, report, warn = [], [], {}, [], []
    for d in sorted(drafts, key=lambda x: x["seg"]):
        seg = d["seg"]
        titles[seg] = d["title"]
        questions.update(d["questions"])
        olds = [l for l in old_lines if str(l.get("seg")) == seg]
        # align old and new lines like a diff: an unchanged line keeps its id, an edited line (same place, new
        # words) keeps its id too, so its shots stay and only its voice is redone; inserted lines get new ids
        news = [ln for sc in d["scenes"] for ln in sc["lines"]]
        okey = [(l.get("who") or "", str(l.get("text"))) for l in olds]
        nkey = [(ln.get("who", ""), ln["text"]) for ln in news]
        match, edited = {}, 0
        for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, okey, nkey, autojunk=False).get_opcodes():
            if op in ("equal", "replace"):
                for k in range(min(i2 - i1, j2 - j1)):
                    match[id(news[j1 + k])] = olds[i1 + k]
                    edited += op == "replace"
        old_sc = [s for s in old_scenes if str(s.get("seg")) == seg]
        kept = 0
        seg_lines = []
        marked = any(l["opens"] or l["closes"] for sc in d["scenes"] for l in sc["lines"])
        for i, sc in enumerate(d["scenes"]):
            base = dict(old_sc[i]) if i < len(old_sc) else {}
            sid = str(base["id"]) if base and str(base["id"]) not in used_scene else new_scene_id()
            used_scene.add(sid)
            f = sc["fields"]
            if f:   # a scene the draft describes is described by the draft alone; old fields would be stale
                base = {}
            role = f.get("role") or base.get("role") or default_role(sc["heading"])
            role = ROLES_EN.get(role.lower(), role) if role.isascii() else role
            if role not in ROLES:
                fail(f"{d['file']}: 「{sc['heading']}」的作用只能是 / role must be one of: {'、'.join(ROLES)}（{role}）")
            years = [l["year"] for l in sc["lines"] if "year" in l]
            s = {"id": sid, "seg": seg, "role": role,
                 "point": f.get("point") or base.get("point") or default_point(sc["heading"]),
                 "visual": f.get("visual") if "visual" in f else base.get("visual", ""),
                 "year": int(f["year"]) if f.get("year") else (base.get("year") if "year" in base else (years[0] if years else None)),
                 "assets": [x.strip() for x in re.split(r"[,，、;；]", f["assets"]) if x.strip()] if "assets" in f else base.get("assets", [])}
            for k, v in base.items():
                s.setdefault(k, v)
            new_scenes.append(s)
            for ln in sc["lines"]:
                hit = match.get(id(ln))
                if hit:
                    row = dict(hit)
                    kept += 1
                else:
                    row = {"id": None}
                row.update({"seg": seg, "text": ln["text"], "scene": sid})
                for k in ("who", "year"):
                    if k in ln:
                        row[k] = ln[k]
                    elif k == "who" or not hit:   # the draft decides who speaks; a year it does not give may stay
                        row.pop(k, None)
                for k in ("opens", "closes"):   # a draft with markers decides them; without, the old ones stay
                    row[k] = ln[k] if marked else (row.get(k, []) if hit else [])
                seg_lines.append(row)
        # new ids: above the lines that stay and above any id a shot still points to (a kept orphan shot must not
        # land on a new line); the voice cache is keyed by text, so a reused number never plays old audio
        taken = [str(r["id"]) for r in seg_lines if r["id"]] + shot_refs
        nxt = max((int(m.group(1)) for x in taken if (m := re.fullmatch(rf"{seg}-(\d+)", x))), default=0)
        for r in seg_lines:
            if not r["id"]:
                nxt += 1
                r["id"] = f"{seg}-{nxt}"
        new_lines += seg_lines
        # the same for the plan: a draft that gives plan lines replaces the old plan; one that gives none keeps it
        plan = {"id": seg, **d["plan"]} if d["plan"] else dict(old_plans.get(seg, {}), id=seg)
        if "secs" in d["plan"]:
            plan["secs"] = int(d["plan"]["secs"])
        else:
            plan["secs"] = est_secs(seg_lines)
        plans[seg] = plan
        report.append(f"  {seg} {d['title']}：{len(seg_lines)} 句（沿用 {kept - edited}，改字 {edited}，新 {len(seg_lines) - kept}），"
                      f"{len(d['scenes'])} 场，约 {plan['secs']} 秒  ← {d['file']}")

    # keep the segments no draft touched, in their old order
    lines = [l for l in old_lines if str(l.get("seg")) in keep_segs] + new_lines
    scenes = [s for s in old_scenes if str(s.get("seg")) in keep_segs] + new_scenes
    for seg in keep_segs:
        if seg in old_plans:
            plans[seg] = old_plans[seg]
    order = sorted(set(titles) | set(plans) | {str(l.get("seg")) for l in lines})
    if a.replace_all:
        order = sorted(set(segs_new))
        titles = {k: v for k, v in titles.items() if k in order}
    if a.replace_all:   # questions no line uses any more go too
        used = {q for l in lines for q in l.get("opens", []) + l.get("closes", [])}
        questions = {k: v for k, v in questions.items() if k in used}
    seg_rank = {s: i for i, s in enumerate(order)}
    lines.sort(key=lambda l: seg_rank.get(str(l.get("seg")), 99))   # stable: the order inside a segment stays
    scenes.sort(key=lambda s: seg_rank.get(str(s.get("seg")), 99))

    # checks
    scene_seg = {str(s["id"]): str(s["seg"]) for s in scenes}
    opened, closed = set(), set()
    for l in lines:
        if l.get("scene") and scene_seg.get(str(l["scene"])) != str(l.get("seg")):
            warn.append(f"{l['id']}：场 {l.get('scene')} 不在第 {l.get('seg')} 段")
        for q in l.get("opens", []) + l.get("closes", []):
            if q not in questions:
                fail(f"{l['id']}：悬念 {q} 没有定义：在稿子标题下加「> 悬念 {q}：问题」 / question {q} is not defined")
        opened |= set(l.get("opens", []))
        closed |= set(l.get("closes", []))
    for q in sorted(opened - closed):
        warn.append(f"悬念 {q} 开了没收 / opened, never closed")
    for q in sorted(closed - opened):
        warn.append(f"悬念 {q} 收了没开 / closed, never opened")
    roles = [f"{l['id']} {l['who']}：{l['text']}" for l in lines if l.get("who") and str(l.get("seg")) in segs_new]

    # orphan shots
    ids = {str(l["id"]) for l in lines}
    orphans = [f for f, ln in shot_line.items() if ln and ln not in ids]
    gone = [str(l["id"]) for l in old_lines if str(l["id"]) not in ids]

    print(f"{sp}：{len(lines)} 句、{len(scenes)} 场、{len(order)} 段")
    print("\n".join(report))
    if keep_segs & set(order):
        print(f"  没有稿子、原样保留的段：{'、'.join(sorted(keep_segs & set(order)))}（整集重写加 --replace-all）")
    print(f"  删掉的旧句：{len(gone)}；没了句子的分镜（孤儿）：{len(orphans)}")
    if roles:
        print("  角色台词（不是角色的，在行尾加〔旁白〕）：\n    " + "\n    ".join(roles))
    for w in warn:
        print("  注意：" + w)

    if not a.write:
        print("（只是预览；确认后加 --write 写入）")
        return
    if orphans and not (a.move_orphans or a.keep_orphans):
        fail(f"有 {len(orphans)} 个分镜的句子没了：先告诉用户，再加 --move-orphans <备份目录> 或 --keep-orphans")

    pre, blocks = split_blocks(text)
    out, placed = [pre.rstrip("\n") + "\n\n" if pre.strip() else ""], False
    gen = []
    gen.append("[segments]   # 段的标题（编号 → 标题）；段的规划在下面的 [[segment]]，旁白在 [[line]]\n"
               + "".join(f"{val(s)} = {val(titles[s])}\n" for s in order if s in titles))
    if questions:
        gen.append("[questions]\n# 悬念追踪：在 [[line]] 里用 opens / closes 引用\n"
                   + "".join(f"{key(k)} = {val(v)}\n" for k, v in questions.items()))
    gen += [table("segment", plans[s], ["id", "question", "content", "ids", "memes", "cliffhanger", "notes", "secs"]) for s in order if s in plans]
    gen += [table("line", l, ["id", "seg", "text", "who", "year", "opens", "closes", "scene"]) for l in lines]
    gen += [table("scene", s, ["id", "seg", "role", "point", "visual", "year", "assets"]) for s in scenes]
    for name, _, body in blocks:
        if name in OWNED:
            if not placed:
                out.append("\n".join(gen))
                placed = True
            continue
        out.append(body.rstrip("\n") + "\n\n")
    if not placed:
        out.append("\n".join(gen))
    result = "".join(out).rstrip("\n") + "\n"
    tomllib.loads(result)   # never write a file that does not parse

    if orphans and a.move_orphans:
        dst = Path(a.move_orphans)
        dst.mkdir(parents=True, exist_ok=True)
        for f in orphans:
            shutil.move(str(f), str(dst / f.name))
        print(f"  已把 {len(orphans)} 个孤儿分镜移到 {dst}")
    sp.parent.mkdir(parents=True, exist_ok=True)
    sp.write_text(result, encoding="utf-8")
    print(f"已写入 {sp}；接着跑 script_check.py 查一遍")


if __name__ == "__main__":
    main()
