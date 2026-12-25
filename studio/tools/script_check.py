#!/usr/bin/env python3
"""Voice-over script checker: subtitle length, end punctuation, hedge words, AI-flavoured phrases and sentence
patterns.  Works on a draft (one sentence per line; '#', '##', '>' and blank lines skipped; 'who：line' is a
character line; '- ' bullets and '**' lines are notes) or on an episode script.toml ([[line]] text / who).  Standard library only (Python 3.9+).

    python3 studio/tools/script_check.py drafts/seg1-v1.md [--voice animation|talk] [--lang zh|en] [--genre news] [--json]

Each problem has a rule id (the [类别] printed with it, listed in library/checks.toml). The project's genres
(library/genres; found from project.toml above a script.toml, or --genre) switch rules off, and their required
fields add rules (news: a line with a number or a quote needs a source).

Exit code: 0 clean, 1 something to fix, 2 bad arguments or file.
The word lists (clichés, hedges, sermons…) live in skills/script-writing/references/<zh-CN|en>/checklist.toml, one per
language; the language is detected from the text unless --lang is given. Add words there freely.
"""
import argparse
import json
import re
import sys
from pathlib import Path

MAX_CHARS = 22        # one subtitle row (render/src/subsplit.ts SUB_MAX): a longer line is cut at punctuation
MAX_LINE = 40         # one breath: longer sentences are hard to follow by ear
MAX_WORDS_EN = 16
MAX_ROLE = 10         # a character's line
MAX_ROLE_EN = 8
# seconds per unit, pauses between lines included: measured on the workbench timeline (Edge voices, default rate);
# re-measure if the voice or rate changes (skills/script-writing/references/zh-CN/length.md)
ZH_RATE = 3.3        # Chinese characters a second
EN_RATE = 2.5        # English words a second
FLAT_RUN = 6          # this many sentences in a row with nearly the same length
FLAT_DIFF = 3
CHECKLISTS = Path(__file__).resolve().parents[2] / "skills" / "script-writing" / "references"
LIST_KEYS = ["cliches", "hedges", "sermons", "engage", "openers", "filler", "wow", "abstract"]
END_PUNCT = "。，；、,.;"
QUESTION = re.compile(r"[？?]\s*$")

NOT_NAME = set("说评认问喊道于是了对着把被给让称讲答叹骂")   # "李克评他：" / "等于承认：" are narration, not a name
ROLE = re.compile(r"^\s*([^\s：:，,]{1,5})[：:]\s*(.+)$")   # who：line (names up to 5 chars)
# end-of-line markers for draft_to_toml.py: 〔开 q-x〕〔收 q-x〕〔年 -403〕〔旁白〕 (English: opens / closes / year / narration)
MARK = re.compile(r"〔\s*(开|收|年|旁白|opens|closes|year|narration)\s*([^〕]*)〕", re.I)


def count_chars(s):
    """Han characters, letters and digits; punctuation and spaces do not count."""
    return sum(1 for ch in s if ch.isalnum())


def strip_marks(s):
    return s.replace("【", "").replace("】", "")


def load_checklist(lang):
    """Word lists for one language from checklist.toml (key = ["a", "b", …]); no TOML library needed."""
    path = CHECKLISTS / ("en" if lang == "en" else "zh-CN") / "checklist.toml"
    text = "\n".join(ln for ln in path.read_text(encoding="utf-8").splitlines() if not ln.lstrip().startswith("#"))
    lists = {k: [] for k in LIST_KEYS}
    for key, body in re.findall(r"^(\w+)\s*=\s*\[(.*?)\]", text, re.S | re.M):
        lists[key] = re.findall(r'"((?:[^"\\]|\\.)*)"', body)
    return lists


def finder(lang, words, start_only=False, not_after=""):
    """A function text -> first matching word (or None). English: case-insensitive, whole words."""
    pats = []
    for w in words:
        if lang == "en":
            core = r"\b" + re.escape(w) + r"\b"
            pats.append((w, re.compile((r"(?:^|[,:]\s*)" if start_only else "") + core, re.I)))
        else:
            core = (f"(?<![{not_after}])" if not_after else "") + re.escape(w)
            pats.append((w, re.compile(r"(?:^|[，：:])" + core if start_only else core)))

    def find(t):
        hits = [w for w, p in pats if p.search(t)]
        return [w for w in hits if not any(w != h and w.lower() in h.lower() for h in hits)]   # "subscribe" inside "like and subscribe"
    return find


def read_draft(path):
    out = []
    with open(path, encoding="utf-8") as f:
        for n, raw in enumerate(f, 1):
            s = raw.rstrip("\n").strip()
            if not s or s.startswith(("#", ">", "```", "|", "- ", "* ", "**")):
                continue   # headings, notes, tables and bullet lines are not script
            narration = any(k.lower() in ("旁白", "narration") for k, _ in MARK.findall(s))
            s = MARK.sub("", s).strip()
            who, text = None, s
            m = None if narration else ROLE.match(s)
            if m and not re.match(r"^\d", m.group(1)) and not set(m.group(1)) & NOT_NAME:
                who, text = m.group(1), m.group(2)
            out.append({"n": n, "who": who, "text": strip_marks(text)})
    return out


def read_toml(path):
    try:
        import tomllib
    except ModuleNotFoundError:
        try:
            import tomli as tomllib
        except ModuleNotFoundError:
            tomllib = None
    if tomllib:
        with open(path, "rb") as f:
            data = tomllib.load(f)
        return [{"n": i + 1, "id": ln.get("id"), "who": ln.get("who"), "scene": ln.get("scene"), "text": strip_marks(str(ln.get("text", ""))),
                 "fields": ln}
                for i, ln in enumerate(data.get("line", []))]
    # fallback: [[line]] blocks with text = "..." and optional who = "..."
    out, cur = [], None
    with open(path, encoding="utf-8") as f:
        for n, raw in enumerate(f, 1):
            s = raw.strip()
            if s == "[[line]]":
                cur = {"n": n, "who": None, "text": ""}
                out.append(cur)
            elif cur is not None:
                m = re.match(r'^(text|who|id)\s*=\s*"(.*)"\s*(#.*)?$', s)
                if m:
                    cur[m.group(1)] = strip_marks(m.group(2)) if m.group(1) == "text" else m.group(2)
    return out


def detect_lang(lines):
    latin = sum(1 for l in lines for ch in l["text"] if "a" <= ch.lower() <= "z")
    han = sum(1 for l in lines for ch in l["text"] if "一" <= ch <= "鿿")
    return "en" if latin > han else "zh"


def load_genre(path, given=None):
    """The stacked genre of the project this file belongs to (or of --genre); history when neither says."""
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
    import genres
    value = given.split(",") if given else None
    p = Path(path).resolve()
    if value is None:
        for d in p.parents:
            if (d / "project.toml").exists() and d.parent.name == "projects":
                import tomllib
                value = tomllib.loads((d / "project.toml").read_text(encoding="utf-8")).get("genre")
                genres.DIRS = [d.parent.parent / "library" / "genres", Path(__file__).resolve().parents[2] / "library" / "genres"]
                break
    return genres.merged(value)


NEEDS_SOURCE = re.compile(r"\d|[「“\"]")   # a number or a quote: the kind of claim a required source field is for


def check(lines, voice, lang=None, genre=None):
    fix, look = [], []
    off = set((genre or {}).get("checks", {}).get("off", []))

    def add(level, ln, kind, msg):
        if kind in off:   # the project's genre switched this rule off (library/genres/<id>/genre.toml [checks])
            return
        (fix if level == "fix" else look).append(
            {"line": ln["n"], "id": ln.get("id"), "kind": kind, "msg": msg, "text": ln["text"]})

    lang = lang or detect_lang(lines)
    is_en = lang == "en"
    wl = load_checklist(lang)
    find = {k: finder(lang, wl[k]) for k in LIST_KEYS}
    find["hedges"] = finder(lang, wl["hedges"], not_after="不")      # 不可能 is not a hedge
    find["filler"] = finder(lang, wl["filler"], start_only=True)
    lens = []
    for ln in lines:
        t = ln["text"].strip()
        c = len(t.split()) if is_en else count_chars(t)
        lens.append(c)
        if ln["who"] and ln["who"] not in ("旁白", "narrator", "Narrator"):
            limit = MAX_ROLE_EN if is_en else MAX_ROLE
            if c > limit:
                add("look", ln, "台词长", f"角色台词 {c} {'词' if is_en else '字'}（建议 ≤{limit}）")
        elif is_en and c > MAX_WORDS_EN:
            add("fix", ln, "句子长", f"{c} 词（字幕 ≤{MAX_WORDS_EN}），拆开")
        elif not is_en:
            longest = max((count_chars(x) for x in re.split(r"[，,；;：:。！？!?、]", t)), default=0)
            if longest > MAX_CHARS:
                add("fix", ln, "分句长", f"两个标点之间 {longest} 字：字幕会从中间硬切（每截 ≤{MAX_CHARS}），加逗号或拆句")
            elif c > MAX_LINE:
                add("look", ln, "句子长", f"{c} 字：一口气读不完（建议 ≤{MAX_LINE}），拆成两句")
        if t and t[-1] in END_PUNCT:
            add("fix", ln, "句尾标点", f"句尾的「{t[-1]}」去掉")
        for w in find["cliches"](t):
            add("fix", ln, "套话", f"「{w}」：换成具体的人、动作或数字")
        for w in find["hedges"](t):
            add("fix", ln, "含糊词", f"「{w}」：核心事实查清后直接讲；演绎的部分直接演，不用含糊词")
        for w in find["sermons"](t):
            add("fix", ln, "空升华", f"「{w}」：结尾回答开头的问题，不另起说教")
        for w in find["engage"](t):
            add("fix", ln, "催互动", f"「{w}」：默认不要（每集单独能看懂，不预告）")
        for w in find["abstract"](t):
            add("look", ln, "抽象词", f"「{w}」：具体是什么？写出来")
        for w in find["filler"](t)[:1]:
            add("look", ln, "评论句", f"「{w}」：评论或复述？没有新信息就删")
        if not is_en and voice == "animation" and "您" in t:
            add("look", ln, "称呼", "动画讲故事口吻不用「您」")
    for ln in lines[:3]:
        for w in find["openers"](ln["text"]):
            add("fix", ln, "万能开头", f"「{w}」：第一句直接给具体信息")

    # three in a row opening the same way (Chinese: first two characters; English: first word)
    def head(l):
        s = l["text"].strip()
        if is_en:
            return (s.split() or [""])[0].lower().strip(",.;:!?")
        return s[:2] if count_chars(s[:2]) == 2 else ""
    i = 0
    while i + 2 < len(lines):
        heads = [head(l) for l in lines[i:i + 3]]
        if heads[0] and len(set(heads)) == 1:
            j = i + 3
            while j < len(lines) and head(lines[j]) == heads[0]:
                j += 1
            add("look", lines[i], "排比", f"连续 {j - i} 句以「{heads[0]}」开头（偶尔可以，多了是套路）")
            i = j
        else:
            i += 1
    # who is "he"? (2026-12-23: scene 5 of 魏国 said 他 for 魏文侯, 吴起 and a dead soldier in a row). The viewer hears it
    # once: a scene opens with a name, and "he" runs at most two lines
    if is_en:
        PRON = re.compile(r"\b(he|she|him|her|his|they|them)\b", re.I)
        OPEN = re.compile(r"^(he|she|his|her|they)\b", re.I)
    else:
        PRON = re.compile(r"[他她](?!们)|[他她]们")
        OPEN = re.compile(r"^[他她]")
    narr = [l for l in lines if not l.get("who") or l["who"] in ("旁白", "narrator", "Narrator")]
    prev_scene = object()
    run = []
    for ln in narr + [{"text": "", "scene": None, "_end": True}]:
        sc = ln.get("scene")
        if sc is not None and sc != prev_scene and OPEN.search(ln["text"].strip()):
            add("fix", ln, "人称不明", "新的一场用「他/她」开头：观众不知道是谁，写名字" if not is_en else "a new scene opens with a pronoun: use the name")
        if sc != prev_scene:
            if len(run) >= 3:
                add("fix", run[0], "人称不明", f"连续 {len(run)} 句用「他/她」：第一次和换人时写名字（最多连着两句）")
            run = []
        prev_scene = sc
        if PRON.search(ln["text"]):
            run.append(ln)
        else:
            if len(run) >= 3:
                add("fix", run[0], "人称不明", f"连续 {len(run)} 句用「他/她」：第一次和换人时写名字（最多连着两句）")
            run = []
    # required genre fields (news: source) on lines that state a number or quote someone
    for k, f in (genre or {}).get("fields", {}).items():
        if f.get("required"):
            for ln in narr:
                # (a draft has no fields: its sources are in the fact table, so only script.toml lines are checked)
                if "fields" in ln and NEEDS_SOURCE.search(ln["text"]) and not ln["fields"].get(k):
                    add("fix", ln, f"缺{f.get('label', k)}", f"这句有数字或引语，要写「{f.get('label', k)}」（{f.get('hint', '')}）")
    # questions in a row with no answer between
    run = []
    for ln in lines + [{"text": ""}]:
        if QUESTION.search(ln["text"]):
            run.append(ln)
            continue
        if len(run) >= 2:
            add("fix", run[0], "连环反问", f"连续 {len(run)} 个问句：一次问一个，下一句就推进")
        run = []
    # 不是…而是 overuse (count per 30 lines)
    hits = [ln for ln in lines if not is_en and "不是" in ln["text"] and "而是" in ln["text"]]
    if len(hits) > max(2, len(lines) // 15):
        add("look", hits[0], "句式重复", f"「不是…而是…」用了 {len(hits)} 次")
    wows = [ln for ln in lines if find["wow"](ln["text"])]
    if len(wows) >= 2:
        add("look", wows[1], "惊叹", f"惊叹词（{'/'.join(wl['wow'][:2])}…）用了 {len(wows)} 次")
    # flat rhythm
    k = 0
    while k + FLAT_RUN <= len(lens):
        win = lens[k:k + FLAT_RUN]
        if max(win) - min(win) <= FLAT_DIFF and min(win) > 6:
            add("look", lines[k], "节奏平", f"连续 {FLAT_RUN} 句长度都在 {min(win)}–{max(win)}：长短交替，关键句短")
            k += FLAT_RUN
        else:
            k += 1
    # repeated sentences
    seen = {}
    for ln in lines:
        key = re.sub(r"\W", "", ln["text"])
        if len(key) >= 6:
            if key in seen:
                add("look", ln, "重复", f"和第 {seen[key]} 行一样")
            else:
                seen[key] = ln["n"]
    stats = {"sentences": len(lines), "chars": sum(lens), "avg": round(sum(lens) / len(lens), 1) if lens else 0,
             "est_secs": round(sum(lens) / (EN_RATE if is_en else ZH_RATE)), "lang": "en" if is_en else "zh"}
    return fix, look, stats


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("file")
    ap.add_argument("--voice", choices=["animation", "talk"], default="animation")
    ap.add_argument("--lang", choices=["zh", "en"], help="language of the text (default: detected)")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--secs", type=float, help="time budget for this text in seconds: over budget is something to fix")
    ap.add_argument("--genre", help="genre(s) when the file is not in a project, e.g. news or tech,history (default: from project.toml, else history)")
    a = ap.parse_args()
    try:
        lines = read_toml(a.file) if a.file.endswith(".toml") else read_draft(a.file)
    except (OSError, ValueError) as e:
        print(f"读不了 {a.file}: {e}", file=sys.stderr)
        return 2
    if not lines:
        print("没有找到句子（草稿一行一句；script.toml 要有 [[line]]）", file=sys.stderr)
        return 2
    fix, look, stats = check(lines, a.voice, a.lang, load_genre(a.file, a.genre))
    if a.secs and stats["est_secs"] > a.secs:
        over = stats["est_secs"] - a.secs
        amount = f"约 {round(over * EN_RATE)} 词" if stats["lang"] == "en" else f"约 {round(over * ZH_RATE)} 字"
        fix.append({"line": 0, "id": "全文", "kind": "超时长", "text": "",
                    "msg": f"约 {stats['est_secs']} 秒，预算 {a.secs:g} 秒，多了约 {over:g} 秒（{amount}）：先删氛围和评论，再省字"})
    fix.sort(key=lambda x: x["line"])
    look.sort(key=lambda x: x["line"])
    if a.json:
        print(json.dumps({"stats": stats, "fix": fix, "look": look}, ensure_ascii=False, indent=1))
    else:
        unit = "词" if stats["lang"] == "en" else "字"
        print(f"{stats['sentences']} 句，{stats['chars']} {unit}，平均 {stats['avg']} {unit}/句，约 {stats['est_secs']} 秒")
        for title, items in (("要改", fix), ("建议看看", look)):
            if items:
                print(f"\n{title}（{len(items)}）")
                for it in items:
                    where = it["id"] or f"第 {it['line']} 行"
                    print(f"  {where} [{it['kind']}] {it['msg']}\n      {it['text']}")
        if not fix and not look:
            print("没有发现问题（脚本查不到的，按 anti-ai.md 第四节自己读一遍）")
    return 1 if fix else 0


if __name__ == "__main__":
    sys.exit(main())
