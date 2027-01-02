"""成片质检（B 类通用验收里能自动查的部分）。不渲染、不调模型，只读计划和已导出的 MP4。

  python3 studio/pipeline/qc.py zhou/ep01              计划检查 + 成片检查（exports/<p>/<e>/ 里的整集正式版）
  python3 studio/pipeline/qc.py zhou/ep01 --plan-only  只查计划（渲染前就能跑）
  python3 studio/pipeline/qc.py zhou/ep01 --video X.mp4

结果写到 cache/projects/<p>/<e>/qc.json 和 qc.md。级别：fail 必须改，warn 列出来给人看，ok 通过。
自动检查只说明技术上没问题；画得好不好、动作对不对，仍然要人看成片（见 styles/_common/zh-CN/acceptance.md）。

阈值来自画风包 styles/<style_pack>/engine.toml 的 [cut]：hold_max（主体画面停滞上限，默认 2.5 秒）、shot_max（单镜上限，B4 = 3 秒）。
"""
import json
import re
import subprocess
import sys
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build  # noqa: E402
import fxlib  # noqa: E402
import names  # noqa: E402
from paths import FFMPEG, NODE, PUBLIC, RENDER, ROOT, episode_cache, low_priority, node_env  # noqa: E402

FPS = 30
STYLES = ROOT / "styles"
# 屏幕上用到特殊字体的模板：字必须在这个字体里，否则会变方框或悄悄换成别的字体
FONTS = {"whiteboard": PUBLIC / "fonts" / "LXGWWenKaiLite-Regular.ttf",
         "pixel": PUBLIC / "fonts" / "FusionPixel12-zh_hans.woff2"}
SUB_BAND = 0.80      # 画面下方 20% 是字幕带：停滞检查不看它（换字幕不算画面进展）
STILL_DIFF = 0.5     # 相邻采样帧（0–255 灰度）平均差低于它算“没动”
SAMPLE_FPS = 6
BRIGHT_TR = {"flash", "leak", "burst", "blade", "barn-door"}
# 构图重复的门槛（32×18 归一化缩略图的平均差）。2026-12-16 用 zhou/ep01 草稿实测：同一画面只换字 0.03（02-10a / 02-33q）；
# 同一张地图、换了人物和位置 0.07–0.09；同一宫殿、不同人物和大字 0.11–0.16。按画风反复用同一背景是正常的，只报几乎同一画面的
SAME_COMP = 0.05


def mmss(t):
    return f"{int(t // 60)}:{t % 60:04.1f}"


def style_cfg(style):
    f = STYLES / (style or "") / "engine.toml"
    eng = tomllib.loads(f.read_text(encoding="utf-8")) if style and f.is_file() else {}
    cut = eng.get("cut", {})
    return {"hold_max": cut.get("hold_max", 2.5), "shot_max": cut.get("shot_max"), "paper": (eng.get("paper") or {}).get("bg"),
            "structure": eng.get("structure")}


def _rgb(c):
    c = c.strip().lstrip("#")
    if len(c) == 3:
        c = "".join(x * 2 for x in c)
    try:
        return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4)) if len(c) == 6 else None
    except ValueError:
        return None


_CHARSETS = {}


def charset(font):
    """字体覆盖的字符（读字体的字符表；读不出来返回空集合，调用处会提示）。"""
    if font not in _CHARSETS:
        try:
            from fontTools.ttLib import TTFont   # fonttools[woff]：.woff2 要 brotli
            with TTFont(str(font), lazy=True) as f:
                _CHARSETS[font] = set(f.getBestCmap() or {})
        except Exception:
            _CHARSETS[font] = set()
    return _CHARSETS[font]


def texts_of(params):
    """一个镜头参数里所有会画到屏幕上的字（递归找 text / label / retype 的 text）。"""
    out = []

    def walk(x):
        if isinstance(x, dict):
            for k, v in x.items():
                if k in ("text", "label") and isinstance(v, str):
                    out.append(v)
                else:
                    walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(params)
    return out


def walk_layers(layers):
    for L in layers or []:
        yield L
        yield from walk_layers(L.get("children"))


FIGHT = re.compile(r"之战|大败|围攻|围住|打退|拿下.*城|连拿|救下|赶回.*关")


def _has_map(spec):
    return spec["template"] in ("hexmap", "map", "geo") or any(o.get("type") == "minimap" for o in spec["overlays"]) \
        or any(isinstance(p, dict) and p.get("kind") == "mapboard" for p in spec["params"].get("props") or [])


def battles_without_map(P):
    """[(line id, text)]: narration about a battle with no map in its scene or beside it. Only in
    an episode told with 3D people (army3d): the flat ones show their battles in their own way."""
    if not any(s["_spec"]["template"] == "army3d" for s in P.shots):
        return []
    ids = list(P.timing)
    seen = {s["line"] for s in P.shots if _has_map(s["_spec"])}
    scenes = {P.timing[k]["line"]["scene"] for k in seen if P.timing[k]["line"].get("scene")}
    return [(k, P.timing[k]["line"]["text"]) for i, k in enumerate(ids)
            if FIGHT.search(P.timing[k]["line"].get("text", "")) and not re.search(r"之战早|之战晚", P.timing[k]["line"]["text"])
            and not seen & set(ids[max(0, i - 1):i + 2]) and P.timing[k]["line"].get("scene") not in scenes]


def cavalry_shots(shots):
    """Shots where a leader on horseback moves with an army that moves too."""
    go = lambda x: any(a.get("go") for a in x.get("acts") or [])
    return [s["id"] for s in shots if s["_spec"]["template"] == "army3d"
            and any(x.get("mount") and go(x) for x in s["_spec"]["params"].get("leaders") or [])
            and any(go(a) for a in s["_spec"]["params"].get("armies") or [])]


GLEE = {"cheer", "jump", "overjoyed", "chicken", "squat-dance"}


def glee_shots(shots):
    """Shots where somebody hops, claps or dances for joy."""
    did = lambda a: [v for k in ("do", "arms") for v in (a.get(k) if isinstance(a.get(k), list) else [a.get(k)])]
    return [s["id"] for s in shots if s["_spec"]["template"] == "army3d"
            and any(v in GLEE for k in ("leaders", "armies", "duos") for x in s["_spec"]["params"].get(k) or [] for a in x.get("acts") or [] for v in did(a))]


# ---------------------------------------------------------------- 计划检查（渲染前）
def plan_checks(P, cfg):
    out = []

    def add(level, rule, msg, shot=None):
        out.append({"level": level, "rule": rule, "msg": msg, "shot": shot})

    shots = P.shots
    if cfg["shot_max"]:
        long = [(s["id"], s["_dur"] / FPS) for s in shots if s["_dur"] / FPS > cfg["shot_max"] + 1e-6]
        for sid, d in long:
            add("fail", "单镜时长", f"{d:.1f} 秒，超过本画风上限 {cfg['shot_max']} 秒", sid)
        if not long:
            add("ok", "单镜时长", f"全部 ≤ {cfg['shot_max']} 秒")

    # 历史片：打仗的句子要看得见在哪打；主将骑马领着大军跑，用多了就是同一个镜头（2027-01-02）
    fights, rides = battles_without_map(P), cavalry_shots(shots)
    for lid, text in fights:
        add("warn", "战役地图", f"{lid}「{text}」讲打仗，前后都没有地图：加一镜 hexmap（marks），没时间就贴 minimap")
    glee = glee_shots(shots)   # 一热闹就让人蹦跳拍手，看几次就腻（2027-01-02）
    if len(glee) > 3:
        add("warn", "欢呼过多", f"蹦跳、拍手、跳舞用了 {len(glee)} 镜（最多 3 镜）：{'、'.join(glee)}。换成有剧情的反应：鞠躬、挥手、追着跑、跪迎、抹泪、偷笑、伸懒腰")
    if len(rides) > 3:
        add("warn", "骑马带队", f"主将骑马、大军跟着跑用了 {len(rides)} 次（最多 3 次）：{'、'.join(rides)}。换成地图、站着看、城门、溃兵")

    # 字形覆盖
    miss_any = False
    for s in shots:
        spec = s["_spec"]
        font = FONTS.get(spec["template"])
        if not font:
            continue
        cs = charset(font) if font.is_file() else set()
        if not cs:
            miss_any = True
            add("warn", "字形覆盖", f"读不到字体 {font.name} 的字符表，没法查缺字", s["id"])
            continue
        miss = sorted({c for t in texts_of(spec["params"]) for c in t if not c.isspace() and ord(c) not in cs})
        if miss:
            miss_any = True
            add("fail", "字形覆盖", f"{font.name} 里没有：{''.join(miss[:30])}", s["id"])
    if not miss_any:
        add("ok", "字形覆盖", "特殊字体的镜头没有缺字")

    # 分层动画：素材文件、时间范围、道具持有者
    bad = 0
    for s in shots:
        spec = s["_spec"]
        if spec["template"] != "layers":
            continue
        layers = list(walk_layers(spec["params"].get("layers")))
        actors = {L.get("id") for L in layers if L.get("type") == "puppet"}
        for name, src in build.layer_sources(spec):
            if not (PUBLIC / src).is_file():
                bad += 1
                add("fail", "素材文件", f"层 {name} 找不到 {src}", s["id"])
        for L in layers:
            for a in L.get("acts", []):
                for k in ("at", "until"):
                    if k in a and not 0 <= a[k] <= 1:
                        bad += 1
                        add("fail", "时间范围", f"{L.get('id')} 的动作 {k}={a[k]} 不在 0–1（时间是本镜比例）", s["id"])
            for h in L.get("hold", []) if L.get("type") == "prop" else []:
                if h.get("actor") not in actors:
                    bad += 1
                    add("fail", "道具持有", f"道具 {L.get('id')} 要交给不存在的角色 {h.get('actor')}", s["id"])
    if not bad and any(s["_spec"]["template"] == "layers" for s in shots):
        add("ok", "分层素材", "素材都在、时间都在本镜范围内、道具持有者都存在")

    # 白板：一支笔
    wb = [{"id": s["id"], "spec": s["_spec"]} for s in shots if s["_spec"]["template"] == "whiteboard"]
    if wb:
        jf = P.out / "_qc-wb.json"
        jf.write_text(json.dumps(wb, ensure_ascii=False), encoding="utf-8")
        r = subprocess.run([NODE, "scripts/qc-ledger.mjs", str(jf)], cwd=RENDER, capture_output=True, text=True,
                           env=node_env(), encoding="utf-8", errors="replace")
        if r.returncode:
            add("warn", "白板账本", "账本脚本没跑起来：" + r.stderr.strip()[-200:])
        else:
            res = json.loads(r.stdout)
            for x in res:
                if x["max_pens"] > 1:
                    add("fail", "一支笔", f"同一时刻有 {x['max_pens']} 笔在画（{x['overlaps'][:2]}）", x["id"])
                if x["overflow"]:
                    add("fail", "白板时长", f"最后一笔 {x['finish']} 秒才画完，镜头只有 {x['dur']} 秒（末尾要留 0.3 秒停稳）", x["id"])
                for o in x["ops_bad"]:
                    add("fail", "编辑操作", f"{o['op']} @{o['at']}s → {o['target']}：{o['why']}", x["id"])
                for a, b in x["gaps"]:
                    add("warn", "白板停滞", f"{a}–{b} 秒笔和操作都停着（{b - a:.1f} 秒）", x["id"])
            if not sum(x["drags"] for x in res):
                add("fail", "拖动", "整片没有一次 drag 编辑操作（B9 要求至少一次真正的拖动）")
            if all(x["max_pens"] <= 1 and not x["overflow"] and not x["ops_bad"] for x in res):
                add("ok", "一支笔", f"{len(res)} 个白板镜头：全程一支笔，操作目标都已画完，没有超时")
    # 纸面画风（B1 / B2 / B5）：分层镜头的底色要是画风包的纸色（[paper] bg），不是纯白、米黄或别的颜色
    paper = cfg.get("paper")
    if paper:
        want, bad = _rgb(paper), 0
        n = 0
        for s in shots:
            spec = s["_spec"]
            if spec["template"] != "layers":
                continue
            n += 1
            bg = spec["params"].get("bg")
            got = _rgb(bg) if isinstance(bg, str) and bg.startswith("#") else None
            if isinstance(bg, str) and not bg.startswith("#"):
                continue   # 整张背景图：人看
            if got is None or max(abs(a - b) for a, b in zip(got, want)) > 6:
                bad += 1
                add("fail", "纸面底色", f"底色是 {bg or '没写（默认色）'}，画风要求纸色 {paper}（写 bg = \"{paper}\"）", s["id"])
        if n and not bad:
            add("ok", "纸面底色", f"{n} 个分层镜头都是纸色 {paper}")
    art_checks(P, cfg, add)
    return out


# ---------------------------------------------------------------- 项目自己的图（art.toml）：构图、镜头结构、同板
def _keyed(base, keys, k):
    """keys = [{at, field…}]: the value of every field of base at k (linear between keys; enough for a check)."""
    out = dict(base)
    for f in base:
        tr = [(0.0, base[f])]
        for x in keys or []:
            if isinstance(x.get(f), (int, float)):
                if x.get("at", 0) <= 0:
                    tr[0] = (0.0, x[f])
                else:
                    tr.append((x["at"], x[f]))
        v = tr[-1][1]
        for (t0, v0), (t1, v1) in zip(tr, tr[1:]):
            if k <= t1:
                v = v0 + (v1 - v0) * (0 if t1 == t0 else max(0, min(1, (k - t0) / (t1 - t0))))
                break
        if k <= tr[0][0]:
            v = tr[0][1]
        out[f] = v
    return out


def art_checks(P, cfg, add):
    """Checks that need to know what each picture is (art.toml kind): a full-figure cel keeps head and feet in frame,
    a bust's flat bottom edge stays below the frame, the shot mix of the style (B8: the six shot types), and whether
    the cast board is newer than every character picture."""
    from PIL import Image
    pd = build.PROJECTS / P.proj
    f = pd / "art.toml"
    if not f.is_file():
        return
    art = tomllib.loads(f.read_text(encoding="utf-8"))
    kinds = {im["out"]: im.get("kind", "cel") for im in art.get("image", [])}
    W, H = getattr(P, "size", (1920, 1080))
    sizes = {}

    def kind_of(src):
        parts = src.split("/", 2)   # proj/<p>/art/…
        return kinds.get(parts[2]) if src.startswith("proj/") and len(parts) == 3 else None

    bad, beats = 0, []
    for s in P.shots:
        spec = s["_spec"]
        if spec["template"] != "layers":
            continue
        prm = spec["params"]
        ks = {0.0, 1.0}
        cam_keys = (prm.get("camera") or {}).get("keys") or []
        ks |= {float(x["at"]) for x in cam_keys if "at" in x}
        has = set()
        for L in prm.get("layers") or []:
            if L.get("type") != "image" or not isinstance(L.get("src"), str):
                continue
            kd = kind_of(L["src"])
            if not kd:
                continue
            has.add(kd)
            if kd not in ("cel", "bust"):
                continue
            img = PUBLIC / L["src"]
            if not img.is_file():
                continue
            if img not in sizes:
                with Image.open(img) as im:
                    a = im.convert("RGBA").getchannel("A")
                    sizes[img] = (im.width, im.height, a.getbbox() or (0, 0, im.width, im.height))
            iw, ih, (bx0, by0, bx1, by1) = sizes[img]
            ax, ay = L.get("anchor") or [0.5, 0.5]
            d = L.get("depth", 1)
            at, until = L.get("at", 0), L.get("until", 1)
            for k in sorted(ks | {float(x["at"]) for x in L.get("keys") or [] if "at" in x}):
                if not at <= k <= until:
                    continue
                c = _keyed({"x": 0, "y": 0, "zoom": 1}, cam_keys, k)
                v = _keyed({"x": L["x"], "y": L["y"], "scale": L.get("scale", 1)}, L.get("keys"), k)
                sc = L["w"] / iw * v["scale"]
                top = v["y"] - ay * ih * sc + by0 * sc       # drawn part only (transparent margins don't count)
                bot = v["y"] - ay * ih * sc + by1 * sc
                z = 1 + (c["zoom"] - 1) * d
                sy = lambda y: H / 2 + z * (y - H / 2) - c["y"] * d   # noqa: E731
                if kd == "bust" and sy(bot) < H - 2:
                    bad += 1
                    add("fail", "半身底边", f"{L.get('id') or L['src']} 是半身图，它的平底在 {k:.2f} 处露在画面里（y={sy(bot):.0f}，要 ≥ {H}）：放低或放大", s["id"])
                    break
                if kd == "cel" and (sy(top) < -2 or sy(bot) > H + 2):
                    bad += 1
                    where = "头顶出画" if sy(top) < -2 else "脚出画"
                    add("warn", "全身完整", f"{L.get('id') or L['src']} 是全身图，{k:.2f} 处{where}（要近景就用半身图 bust）", s["id"])
                    break
        bg = prm.get("bg")
        for L in [{"src": bg}] + [L for L in prm.get("layers") or [] if L.get("type") == "image"]:
            src = L.get("src")
            if H > W and isinstance(src, str) and kind_of(src) == "bg" and (PUBLIC / src).is_file():
                with Image.open(PUBLIC / src) as im:
                    if im.width > im.height:
                        bad += 1
                        add("warn", "竖屏背景", f"竖屏用了横的背景图 {src.split('/')[-1]}（要放大近 2 倍才铺满，会糊）：出一张竖的", s["id"])
        beat = s.get("beat") or ("contact" if "hand" in has else "close" if "bust" in has else "full" if "cel" in has else "world")
        beats.append((s["id"], beat))
    if not bad and beats:
        add("ok", "角色构图", "全身图头脚都在画里，半身图的底边都在画外")

    st = cfg.get("structure")
    if st and beats:
        n = len(beats)
        share = {b: sum(1 for _, x in beats if x == b) / n for b in ("world", "contact", "close", "full")}
        zh = {"world": "空镜（先拍地方）", "contact": "手和道具特写", "close": "表情近景", "full": "全身镜"}
        msgs = []
        if st.get("open_world") and beats[0][1] != "world":
            msgs.append(f"开头 {beats[0][0]} 不是空镜：先拍地方、再拍人")
        for b, lo in (st.get("min") or {}).items():
            if share.get(b, 0) + 1e-9 < lo:
                msgs.append(f"{zh.get(b, b)}只占 {share.get(b, 0):.0%}，至少 {lo:.0%}")
        for b, hi in (st.get("max") or {}).items():
            if share.get(b, 0) > hi + 1e-9:
                msgs.append(f"{zh.get(b, b)}占 {share.get(b, 0):.0%}，最多 {hi:.0%}")
        for m in msgs:
            add("warn", "镜头结构", m)
        if not msgs:
            add("ok", "镜头结构", "、".join(f"{zh[b]} {share[b]:.0%}" for b in zh if share[b]))

    if art.get("character"):
        board = pd / "art" / "_cast-board.jpg"
        imgs = [pd / im["out"] for im in art.get("image", []) if im.get("kind") in ("cel", "bust", "sheet", "hand") and (pd / im["out"]).is_file()]
        newest = max((x.stat().st_mtime for x in imgs), default=0)
        if not board.is_file():
            add("warn", "全角色同板", "还没拼过同板对比图：python3 studio/tools/cast_board.py " + P.proj)
        elif board.stat().st_mtime < newest:
            add("warn", "全角色同板", "有角色图比同板对比图新：重新拼一张看一遍（studio/tools/cast_board.py）")
        else:
            add("ok", "全角色同板", "同板对比图是最新的（人要看过）")


# ---------------------------------------------------------------- 成片检查
def probe(video):
    r = subprocess.run([FFMPEG, "-hide_banner", "-i", str(video)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", r.stderr)
    dur = int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3]) if m else 0
    return dur, "Video:" in r.stderr, "Audio:" in r.stderr


def frames(video, w=160, h=90):
    """低分辨率灰度帧，每秒 SAMPLE_FPS 张（单线程、低优先级，不抢正在导出的渲染）。"""
    cmd, kw = low_priority([FFMPEG, "-v", "error", "-threads", "1", "-i", str(video),
                            "-vf", f"fps={SAMPLE_FPS},scale={w}:{h},format=gray", "-f", "rawvideo", "-"])
    raw = subprocess.run(cmd, capture_output=True, check=True, **kw).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w).astype(np.int16)


def loudness(video):
    cmd, kw = low_priority([FFMPEG, "-hide_banner", "-nostats", "-threads", "1", "-i", str(video), "-vn",
                            "-af", "ebur128", "-f", "null", "-"])
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", **kw)
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    return float(m[-1]) if m else None


def video_checks(P, cfg, video):
    out = []

    def add(level, rule, msg, shot=None, at=None):
        out.append({"level": level, "rule": rule, "msg": msg, "shot": shot, "at": at})

    if not video or not video.is_file():
        add("fail", "成片", f"找不到 {video or '整集正式版，先导出'}")
        return out
    pre = (names.intro(video) or 0) / FPS
    dur, has_v, has_a = probe(video)
    want = P.total / FPS + pre
    same = abs(dur - want) < 0.5
    add("ok" if same else "fail", "时长", f"成片 {dur:.1f} 秒，计划 {want:.1f} 秒（含封面 {pre:.1f} 秒）"
        + ("" if same else "：成片不是按当前计划导出的，下面的镜头号仅供参考，重新导出后再查"))
    add("ok" if has_v and has_a else "fail", "音视频轨", f"视频轨 {'有' if has_v else '无'}，音轨 {'有' if has_a else '无'}")
    if has_a:
        lu = loudness(video)
        add("ok" if lu is not None and abs(lu + 14) <= 1.5 else "warn", "响度", f"整体 {lu} LUFS（目标 -14 ± 1.5）")

    def shot_of(t):
        f = (t - pre) * FPS
        return next((s for s in P.shots if s["_from"] <= f < s["_from"] + s["_dur"] + 2), None)

    def shot_at(t):
        s = shot_of(t)
        return (s["id"] if same else f"≈{s['id']}") if s else None

    F = frames(video)
    main = F[:, : int(F.shape[1] * SUB_BAND)]
    diff = np.abs(np.diff(main, axis=0)).mean(axis=(1, 2))
    still = diff < STILL_DIFF
    # 停滞：主体区域（不含字幕带）连续没动
    runs, start = [], None
    for i, s in enumerate(list(still) + [False]):
        if s and start is None:
            start = i
        elif not s and start is not None:
            a, b = start / SAMPLE_FPS, (i + 1) / SAMPLE_FPS
            if b - a > cfg["hold_max"] and b > pre:
                runs.append((max(a, pre), b))
            start = None
    end_hold = [r for r in runs if r[1] >= len(F) / SAMPLE_FPS - 0.2]
    runs = [r for r in runs if r not in end_hold]   # 结尾停稳是允许的
    for a, b in runs:
        add("warn", "画面停滞", f"{mmss(a)}–{mmss(b)} 主体画面 {b - a:.1f} 秒没有变化（上限 {cfg['hold_max']} 秒），看是否是有理由的停顿",
            shot_at(a), round(a, 2))
    if not runs:
        add("ok", "画面停滞", f"没有超过 {cfg['hold_max']} 秒的主体停滞")

    lum = F.mean(axis=(1, 2))
    tail = lum[-SAMPLE_FPS // 2:]
    add("ok" if tail.mean() > 8 else "fail", "黑尾", f"最后 0.5 秒平均亮度 {tail.mean():.0f}" + ("" if tail.mean() > 8 else "，结尾掉黑"))
    flash = [i for i in range(1, len(lum) - 1) if lum[i] - max(lum[i - 1], lum[i + 1]) > 60]
    # transitions that light up the whole frame on purpose (library/effects/transitions.toml): 白闪, 光扫, 强光炸开, 刀光, 对开门的光缝
    # (2026-12-16: burst and leak were reported as 闪白 on zhou/ep01)
    bright = lambda s: bool(s) and fxlib.kind(s.get("transition", "cut")) in BRIGHT_TR  # noqa: E731
    flash = [i for i in flash if not (same and (bright(shot_of(i / SAMPLE_FPS + 0.2)) or bright(shot_of(i / SAMPLE_FPS))))]
    for i in flash[:5]:
        add("warn", "闪白", f"{mmss(i / SAMPLE_FPS)} 有一帧突然变亮" + ("（镜头没有设闪白转场）" if same else ""), shot_at(i / SAMPLE_FPS), round(i / SAMPLE_FPS, 2))

    # 构图重复：每镜中间帧缩成 32×18，相隔 ≥3 镜还几乎一样的列出来
    thumbs = []
    for s in P.shots:
        i = int(((s["_from"] + s["_dur"] / 2) / FPS + pre) * SAMPLE_FPS)
        if i < len(F):
            fr = main[i]
            t = fr.reshape(fr.shape[0] // 4, 4, 40, 4).mean(axis=(1, 3))
            thumbs.append((s["id"], (t - t.mean()) / (t.std() + 6)))   # 归一化亮度和对比度：大片暗部的夜景不会都算“一样”
    sims = []
    for i in range(len(thumbs)):
        for j in range(i + 3, len(thumbs)):
            d = np.abs(thumbs[i][1] - thumbs[j][1]).mean()
            if d < SAME_COMP:
                sims.append((d, thumbs[i][0], thumbs[j][0]))
    for d, a, b in sorted(sims)[:8]:
        add("warn", "构图重复", f"{a} 和 {b} 构图几乎一样（差 {d:.2f}），确认不是换字凑时长", a)
    if not sims:
        add("ok", "构图重复", "相隔较远的镜头没有几乎一样的构图")
    return out


def delivery_checks(P):
    out = []
    ep, ns = names.find(P.proj, P.ep, "ep"), names.find(P.proj, P.ep, "ep-nosub")
    out.append({"level": "ok" if build.cover_image(P) else "warn", "rule": "封面", "msg": "有横版封面" if build.cover_image(P) else "没有上传横版封面（cover/h.*）"})
    out.append({"level": "ok" if ns else "warn", "rule": "无字幕版", "msg": f"有 {ns.name}" if ns else "还没导出无字幕版（YouTube 用）"})
    if ep and ns and ns.stat().st_mtime < ep.stat().st_mtime - 60:
        out.append({"level": "warn", "rule": "无字幕版", "msg": "无字幕版比正片旧，可能没跟上最新改动"})
    return out


def report_md(P, res):
    icon = {"ok": "✅", "warn": "⚠️", "fail": "❌"}
    L = [f"# 成片质检 · {P.proj}/{P.ep}", "", "| | 项目 | 镜头 | 结果 |", "|---|---|---|---|"]
    order = {"fail": 0, "warn": 1, "ok": 2}
    for r in sorted(res, key=lambda r: order[r["level"]]):
        L.append(f"| {icon[r['level']]} | {r['rule']} | {r.get('shot') or ''} | {r['msg']} |")
    L += ["", "自动检查不代表好看：动作、接触、表情、声音仍要人看人听（styles/_common/zh-CN/acceptance.md）。"]
    return "\n".join(L) + "\n"


def run(proj, ep, video=None, plan_only=False):
    P = build.plan(proj, ep)
    style = P.meta.get("style_pack") or build.project.load(proj)["defaults"].get("style_pack")   # 画风包 id（styles/<id>），剧集 [episode] 或项目 [defaults] 里写 style_pack = "b9-whiteboard"
    cfg = style_cfg(style)
    res = plan_checks(P, cfg)
    if not plan_only:
        res += video_checks(P, cfg, Path(video) if video else names.find(proj, ep, "ep"))
        res += delivery_checks(P)
    out = episode_cache(proj, ep)
    (out / "qc.json").write_text(json.dumps({"style": style, "cfg": cfg, "results": res}, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "qc.md").write_text(report_md(P, res), encoding="utf-8")
    return res


def main():
    a = sys.argv[1:]
    if not a:
        print(__doc__)
        sys.exit(1)
    proj, ep = a[0].split("/")
    video = a[a.index("--video") + 1] if "--video" in a else None
    res = run(proj, ep, video, "--plan-only" in a)
    for r in res:
        if r["level"] != "ok":
            print(f"[{r['level']}] {r['rule']} {r.get('shot') or ''} {r['msg']}")
    n = {k: sum(r["level"] == k for r in res) for k in ("fail", "warn", "ok")}
    print(f"不通过 {n['fail']} · 待看 {n['warn']} · 通过 {n['ok']} → {episode_cache(proj, ep) / 'qc.md'}")
    sys.exit(1 if n["fail"] else 0)


if __name__ == "__main__":
    main()
