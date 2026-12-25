"""Project (series) settings: workspace/projects/<p>/project.toml — the one place for a series' name,
one-line pitch, episode plan and the global generation options. Episodes inherit [defaults] unless their
own script.toml sets the same key."""
import json
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib

from paths import PROJECTS

# what the page offers; the values are what the pipeline uses
VOICES = [
    ("zh-CN-YunxiNeural", "云希 · 男声，年轻有活力"),
    ("zh-CN-YunyangNeural", "云扬 · 男声，新闻播音"),
    ("zh-CN-YunjianNeural", "云健 · 男声，浑厚，适合体育/史诗"),
    ("zh-CN-YunxiaNeural", "云夏 · 少年男声"),
    ("zh-CN-XiaoxiaoNeural", "晓晓 · 女声，温暖"),
    ("zh-CN-XiaoyiNeural", "晓伊 · 女声，活泼"),
    ("en-US-AndrewMultilingualNeural", "Andrew · 美式男声，温和自然，适合讲故事"),
    ("en-US-BrianNeural", "Brian · 美式男声，随意亲切"),
    ("en-US-ChristopherNeural", "Christopher · 美式男声，低沉有分量"),
    ("en-GB-RyanNeural", "Ryan · 英式男声，纪录片感"),
    ("en-US-EmmaNeural", "Emma · 美式女声，亲切"),
    ("en-US-AvaNeural", "Ava · 美式女声，明亮有表现力"),
    ("en-US-JennyNeural", "Jenny · 美式女声，平稳清楚"),
    ("en-GB-SoniaNeural", "Sonia · 英式女声，沉稳"),
]
VOICE_DEFAULT = {"zh": "zh-CN-YunxiNeural", "en": "en-US-AndrewMultilingualNeural"}
# a new English series starts with English wording where the AI reads it (the option values themselves stay as they are)
LANG_FIELDS = {"en": {"audience": "General viewers with no background in the subject",
                      "generate.tone": "Curious and a little funny, like a friend telling a story",
                      "defaults.voice": VOICE_DEFAULT["en"], "defaults.rate": "+0%"}}


def voice_lang(voice: str) -> str:
    """zh-CN-YunxiNeural -> zh, en-US-AndrewMultilingualNeural -> en"""
    return voice.split("-", 1)[0]

GATES = [  # the steps where the AI stops and waits for a person; one per level of the workbench
    ("explore", "知识地图"), ("segments", "系列主线与分段"), ("scenes", "分场"), ("lines", "写旁白"),
]  # 分镜 has no gate: every shot is approved on its own (逐镜确认)
OLD_GATES = {"plan": "segments", "outline": "scenes", "draft": "lines"}  # names before 2026-12-06 (review/revise became a button)
HOOK_KINDS = ["反常识问题", "悬念画面", "冲突场面", "数字冲击", "直接问观众"]
LANGS = [("zh", "中文"), ("en", "英文")]
LEVELS = ["少", "适中", "多"]

TEMPLATE = '''# 项目设置：名称、一句话目标、集数，以及生成时的全局选项。
# 剧集的 script.toml 里没写的配音、配乐、画风，都用这里的 [defaults]。

title = "{title}"
pitch = ""            # 一句话目标文案：这个系列要让观众得到什么
genre = "{genre}"   # 题材：history 历史 / tech 科技 / news 时事 …（library/genres）；可叠加，如 ["tech", "history"] = 科技史
lang = "zh"           # 主语言：AI 用它写旁白、配音、出画面上的字
langs = []            # 其他语言版本，如 ["en"]：每句多一栏译文，单独配音、单独渲染
audience = "对这个领域没有背景知识的国际观众"
episodes = 5          # 计划集数
minutes = 8.0         # 每集目标时长（分钟）

[generate]            # AI 写剧本时的全局要求
gates = ["segments"]  # AI 做完这些步骤停下等人确认：explore 知识地图 / segments 系列主线与分段 / scenes 分场 / lines 写旁白
tone = "好奇、带一点幽默，像朋友讲故事"
humor = "适中"         # 少 / 适中 / 多
memes = "适中"         # 网络梗密度：少 / 适中 / 多
hook_secs = 10        # 钩子必须在开头几秒内出现（工作台会检查）
hook_kinds = ["反常识问题"]   # 反常识问题 / 悬念画面 / 冲突场面 / 数字冲击 / 直接问观众
hook = ""             # 钩子的补充说明（给 AI 看）
notes = ""            # 其他要求（禁忌、口吻、必须出现的内容等）

[defaults]            # 剧集没单独设置时用这些
voice = "zh-CN-YunxiNeural"
rate = "+5%"
voice_en = "en-US-AndrewMultilingualNeural"   # 英文版（「其他语言版本」勾了英文）的旁白声音
rate_en = "+0%"
bgm = ""              # 相对 workspace/media/，如 bgm/xxx.mp3
bgm_volume = 0.08
beat_sync = false      # 对拍：换镜落在配乐的主拍上，关键词和叠加层跟起音，关键词跳时画面轻推（配乐要有节拍表，没有会自动分析）
sub_font = "sans"     # 字幕字体：sans 黑体 / serif 宋体 / kai 楷体
sub_size = 44         # 字幕字号（1920×1080 画面上的像素；竖屏自动放大）
art_style = "cinema"  # 画风：资产库里的画风编号（cinema 电影感扁平插画 / explainer 扁平讲解动画）；角色、场景、道具和镜头画面都用它
style = """
画风：高级扁平插画，电影感构图，深墨蓝为主色调，鎏金与朱砂点缀，柔和体积光，细腻纸张纹理，
高端动画电影质感，色彩克制不艳俗，画面中不要出现任何文字、字幕、水印。
"""
'''

DEFAULTS = tomllib.loads(TEMPLATE.format(title="", genre="history"))


def path(pid: str):
    return PROJECTS / pid / "project.toml"


def load(pid: str) -> dict:
    """Settings with every key present (missing keys take the template's value)."""
    p = path(pid)
    if p.exists():
        cfg = tomllib.loads(p.read_text(encoding="utf-8"))
    elif (PROJECTS / pid / "topic.json").exists():  # very old layout
        t = json.loads((PROJECTS / pid / "topic.json").read_text(encoding="utf-8"))
        cfg = {"title": t.get("topic", pid), "lang": t.get("lang"), "audience": t.get("audience"),
               "episodes": t.get("episodes"), "minutes": t.get("minutes"), "generate": {"gates": t.get("gates", [])}}
    else:
        cfg = {}
    out = {**DEFAULTS, "title": pid}
    for k, v in cfg.items():
        if v is None:
            continue
        out[k] = {**DEFAULTS.get(k, {}), **v} if isinstance(v, dict) else v
    g = out["generate"]
    g["gates"] = list(dict.fromkeys(OLD_GATES.get(x, x) for x in g.get("gates", []) if OLD_GATES.get(x, x) in dict(GATES)))
    return out


def create(pid: str, title: str, **fields):
    p = path(pid)
    import tomlkit  # only the server/venv needs to write

    p.parent.mkdir(parents=True, exist_ok=True)
    import genres
    gid = genres.ids(fields.pop("genre", None))
    doc = tomlkit.parse(TEMPLATE.format(title=title.replace('"', "'"), genre=gid[0]))
    if len(gid) > 1:
        doc["genre"] = gid
    # the genre pack's defaults first, then the language's wording, then what the caller set
    gdef = {f"defaults.{k}": v for k, v in genres.merged(gid)["defaults"].items()}
    gates = genres.merged(gid)["workflow"].get("gates")
    if gates:
        gdef["generate.gates"] = [g for g in gates if g in dict(GATES)]
    update_doc(doc, {**gdef, **LANG_FIELDS.get(fields.get("lang", "zh"), {}), **fields})
    p.write_text(tomlkit.dumps(doc), encoding="utf-8")
    return p


def update_doc(doc, fields: dict):
    """Set fields like {"title": .., "generate.humor": .., "defaults.voice": ..}, keeping comments."""
    import tomlkit

    for k, v in fields.items():
        sec, _, key = k.rpartition(".")
        tbl = doc
        if sec:
            if sec not in doc:
                doc[sec] = tomlkit.table()
            tbl = doc[sec]
        if isinstance(v, str) and "\n" in v:
            v = tomlkit.string(v.strip("\n") + "\n", multiline=True)  # (tomlkit would keep a leading newline as a blank line)
        tbl[key] = v


def hook_text(g: dict) -> str:
    parts = []
    if g.get("hook_secs"):
        parts.append(f"每集开头 {g['hook_secs']} 秒内必须出现钩子（第一场的作用是「钩子」，并抛出一个问题）")
    if g.get("hook_kinds"):
        parts.append("钩子类型：" + "、".join(g["hook_kinds"]))
    if g.get("hook"):
        parts.append(g["hook"])
    return "；".join(parts)


def brief(cfg: dict) -> str:
    """The project's global requirements, appended to every script-engine prompt."""
    g = cfg["generate"]
    rows = [
        ("系列", cfg["title"]), ("一句话目标", cfg.get("pitch")), ("观众", cfg.get("audience")),
        ("口吻", g.get("tone")), ("幽默程度", g.get("humor")), ("网络梗密度", g.get("memes")),
        ("开头钩子", hook_text(g)), ("其他要求", g.get("notes")),
    ]
    body = "\n".join(f"- {k}：{v}" for k, v in rows if v)
    return f"\n\n## 本项目的全局要求（必须遵守）\n{body}\n"


def episode_meta(pid: str, script: dict) -> tuple[dict, str]:
    """(episode meta, style prompt) with the project's defaults filled in."""
    d = load(pid)["defaults"]
    meta = {"voice": d["voice"], "rate": d["rate"], "bgm": d.get("bgm") or None, "bgm_volume": d["bgm_volume"], "beat_sync": bool(d.get("beat_sync")),
            "sub_font": d.get("sub_font") or "sans", "sub_size": d.get("sub_size") or 44,
            "watermark": d.get("watermark") or "", "watermark_alpha": d.get("watermark_alpha") or 0.03, "progress_bar": bool(d.get("progress_bar")),
            **script.get("episode", {})}
    style = script.get("style", {}).get("prompt") or d.get("style", "")
    if d.get("art_style"):  # the asset library's art style wins: shots, characters and scenes then match
        import assets
        st = assets.load()["styles"].get(d["art_style"])
        if st:
            style = st["scene"]
    return meta, style
