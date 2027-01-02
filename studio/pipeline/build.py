#!/usr/bin/env python3
"""Build an episode from its per-shot prompt files. Only what changed is redone.

  python3 studio/pipeline/build.py zhou/ep01                 # build the whole episode
  python3 studio/pipeline/build.py zhou/ep01 --stills        # one still per shot (fast check), no video
  python3 studio/pipeline/build.py zhou/ep01 --only 02-3a    # restrict re-rendering to these shots
  python3 studio/pipeline/build.py zhou/ep01 --no-image      # never call the image API
  python3 studio/pipeline/build.py zhou/ep01 --draft         # draft: 720p, 15 fps, 3D scenes as plain blocks -> cache/projects/zhou/ep01/ep-draft.mp4
                                                              # (check camera, cuts, timing and text fast; render the real thing once settled)
  python3 studio/pipeline/build.py zhou/ep01 --restamp       # mark existing clips as current without rendering
  python3 studio/pipeline/build.py zhou/ep01 --seg 03        # one segment only: render its shots, write exports/.../<series>-第3段-正式版.mp4
  python3 studio/pipeline/build.py zhou/ep01 --no-subs       # YouTube 版: no narration subtitles burnt in (captions go up as .srt) -> exports/.../<series>-整集-无字幕版.mp4

Layout of workspace/projects/<p>/episodes/<e>/:
  script.toml          narration lines, segments, questions, global image style
  shots/<id>.toml      one file per shot: image prompt, template, camera, overlays, sfx
Outputs: clips/voice in cache/projects/<p>/<e>/, the finished video in exports/<p>/<e>/ (names: names.py).

Caching: every shot gets a fingerprint (its own file + its narration timing + the renderer source code it uses).
2D shots depend on src/ minus src/three/; a 3D shot depends on that plus src/three/kit.tsx and its own scene file,
so editing one 3D scene re-renders only the shots that use it. A clip is re-rendered only when its fingerprint changes; an image is regenerated only when its prompt,
seed, model or the global style changes. Then all clips are concatenated and the audio is mixed.
"""
import hashlib
import shutil
import json
import os
import re
import subprocess
import sys
try:
    import tomllib
except ModuleNotFoundError:   # Python 3.10
    import tomli as tomllib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import names  # noqa: E402
from paths import (FFMPEG, LIBRARY, MEDIA, NODE, PROJECTS, PUBLIC, RENDER, ROOT, node_env, render_env,  # noqa: E402
                   episode_cache, episode_dir, episode_export, parse_episode)
from voice import FPS, LINE_GAP, SEG_GAP, TAIL, make_sfx, tts, words_of  # noqa: E402
import voice  # noqa: E402
import beats  # noqa: E402
import project  # noqa: E402
import blocks
import fxlib  # noqa: E402
import cards  # noqa: E402
DRAFT_W = 1280  # --draft renders at this width (720p), at 15 fps
BG_TEMPLATES = {"set", "stage", "dig", "battle"}  # templates that accept params.bg


def sha(obj, n=12):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:n]


def _hash_files(files):
    h = hashlib.sha256()
    for f in files:
        h.update(f.read_bytes())
    return h.hexdigest()[:12]


def _earlier_questions(proj, epname) -> dict:
    """Questions the episodes before this one opened or closed, as they stand when this one starts (long ago: at -90).
    A series keeps its open questions across episodes, and an episode split in two shows the same HUD as before."""
    out = {}
    edir = PROJECTS / proj / "episodes"
    for ep in sorted(edir.iterdir()) if edir.is_dir() else []:
        if ep.name >= epname or not (ep / "script.toml").is_file():
            continue
        try:
            doc = tomllib.loads((ep / "script.toml").read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            continue
        qs = doc.get("questions", {})
        for ln in doc.get("line", []):
            for state, key in (("new", "opens"), ("closed", "closes")):
                for q in ln.get(key, []):
                    out[q] = {"id": q, "text": qs.get(q, q), "state": state, "at": -90}
    return out


def _adopt(clip, stamp, fp, fp_old) -> bool:
    """A clip rendered when its fingerprint was worked out the old way, for exactly what the shot is now: keep it."""
    try:
        if clip.exists() and stamp.exists() and stamp.read_text(encoding="utf-8") == fp_old:
            stamp.write_text(fp, encoding="utf-8")
            return True
    except OSError:
        pass
    return False


# Renderer changes that leave every exported frame as it was: the code's new hash -> the one it counts as, so nothing is rendered again.
# An entry stops mattering by itself at the next change.
SAME_PICTURE = {
    "6d87a5c6cd8a": "4bc735f9c0dd",   # 2026-12-30 shot.tsx: a 3D scene keeps its canvas when a transition ends (preview only)
    "cfbe0cd06e6b": "944e190d3c95",   # 2027-01-02 hexmap.tsx, fx/maps.tsx: marks, paint, colors, title, minimap; a map without them is drawn as before
    "e337e0915604": "944e190d3c95",   # 2027-01-02 shot.tsx: spec.step, the preview's clock (never set in an export)
    # 2026-12-31 three/kit.tsx and three/Army.tsx: the preview draws only the shot that is seen (one entry per 3D scene)
    "168bc66893a2": "341c7b063b37", "1e33c8f7f228": "dedbf2e30801", "44bfd1582e7b": "2e14b9918db3", "4535d6430172": "ccbdf870cdae",
    "5daa5beb8c07": "2b7f195fbeb7", "63e5a95551c9": "bc36903acbb5", "70edcd9a2732": "495143c6d977", "813249caf7de": "ffa9d4a2de5b",
    "846fb74d35b9": "c703585b656e", "8f875911533d": "82240bbd0993", "af0a62e015a2": "2219242e6a0d", "b50cb1bb1ed9": "d689b2893157",
    "cf0f3a25483d": "bcc083f45698", "cf2d63bb4a2a": "7d14f91c7e54", "d2965dda3c31": "430263eb5d80", "d3b7795ee932": "2ae28ced0530",
    "ea1864663089": "21f01fd52889", "fa53910c13b7": "202471d3d385",
    "8e61442186c0": "341c7b063b37",   # 2027-01-02 three/Army.tsx: arrows into a trunk; a rain on the ground falls as before
    "2e18ed990936": "341c7b063b37",   # 2027-01-02 three/Army.tsx: lanterns hang inside a room (no exported shot had them there)
    "53ab1176e544": "341c7b063b37",   # 2027-01-01 three/Army.tsx + Items.tsx: things, night, torch; a shot without them is drawn as before
}


def code_hashes():
    """template -> hash of the renderer code that template uses (see the caching note at the top)."""
    import re
    src = RENDER / "src"
    three = src / "three"
    common = [f for f in sorted(src.rglob("*.ts*")) if three not in f.parents] + [LIBRARY / "geo" / "places.json"]
    base = _hash_files(common)
    base = SAME_PICTURE.get(base, base)
    scenes = (src / "scenes.tsx").read_text(encoding="utf-8")
    comp_file = {m[0]: three / f"{m[1]}.tsx" for m in re.findall(r"import \{(\w+)\} from '\./three/(\w+)'", scenes)}
    per = {}
    for tpl, comp in re.findall(r"^\s*(\w+): (\w+),?\s*(?://.*)?$", scenes, re.M):   # a line may end in a // comment
        if comp in comp_file:
            own = _hash_files([three / "kit.tsx", comp_file[comp], *([three / "Items.tsx"] if tpl == "army3d" else [])])
            per[tpl] = base + SAME_PICTURE.get(own, own)
    per["actor"] = base + _hash_files([src / "actor-motions.json"])   # the baked motion library
    if "army3d" in per:
        per["army3d"] += _hash_files([three / "army-motions.json", three / "Place3d.tsx"])
    return lambda template: per.get(template, base)


def load(ep):
    sb = ep
    script = tomllib.loads((sb / "script.toml").read_text(encoding="utf-8"))
    order = {ln["id"]: i for i, ln in enumerate(script.get("line", []))}
    shots = []
    for f in sorted((sb / "shots").glob("*.toml")):
        s = tomllib.loads(f.read_text(encoding="utf-8"))
        s["id"] = f.stem
        if s["line"] not in order:
            sys.exit(f"✘ {f.name}: line = \"{s['line']}\" 不在 script.toml 里")
        bad = fxlib.check_shot(s)
        if bad:
            sys.exit(f"✘ {f.name}: " + "；".join(bad))
        shots.append(s)
    shots.sort(key=lambda s: (order[s["line"]], s.get("order", 0), s["id"]))  # order = place among one line's shots (default: by file name)
    return script, shots


class AssetUse:
    """Images from the global asset library in the project's art style, staged into public/chars/<style>/<id>/."""

    def __init__(self, proj):
        import assets
        self.A = assets
        self.style = project.load(proj)["defaults"].get("art_style") or None
        self.names = {k: v["name"] for k, v in assets.load()["assets"].items()}

    def img(self, aid, file):
        """public-relative path of an asset image (copied when newer), or None."""
        if not self.style:
            return None
        src = self.A.resolve(aid, self.style, file)
        if not src:
            return None
        dst = PUBLIC / "chars" / self.style / aid / file
        if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(src.read_bytes())
        return f"chars/{self.style}/{aid}/{file}"

    def char(self, c):
        """A shot's character entry pointed at the staged image (its mtime is in the spec, so a redrawn image re-renders)."""
        file = f"{c.get('view', 'front')}.png"
        rel = self.img(c["id"], file)
        if not rel:
            return None
        return {**c, "id": f"{self.style}/{c['id']}", "_v": int((PUBLIC / rel).stat().st_mtime)}

    def note(self, aid, notes):
        if not self.style:
            return
        st = self.A.state(aid, self.style)
        nm = self.names.get(aid, aid)
        if st == "missing":
            notes.append(f"缺资产：{nm}（{self.style} 画风）")
        elif st == "draft":
            notes.append(f"资产未定稿：{nm}")


def char_ok(c, use=None):
    return bool(use and use.char(c))


def split_prompt(text):
    """Structured prompt -> (positive, negative). The 【禁止】 section becomes the negative prompt."""
    import re
    parts = re.split(r"(【[^】]+】)", text.strip())
    pos, neg, cur = [], [], None
    for p in parts:
        if re.fullmatch(r"【[^】]+】", p):
            cur = p
            continue
        if not p.strip():
            continue
        (neg if cur == "【禁止】" else pos).append(((cur or "") + p.strip()) if cur != "【禁止】" else p.strip())
    return "\n".join(pos), "，".join(neg)


def lint_prompt(text, min_chars=200, min_points=5):
    """Length and number of concrete details (numbered lines under 【信息点】)."""
    import re
    pos, _ = split_prompt(text)
    chars = len(re.sub(r"\s|【[^】]+】", "", pos))
    m = re.search(r"【信息点】(.*?)(?=【|$)", text, re.S)
    points = len(re.findall(r"^\s*\d+[.、．]", m.group(1), re.M)) if m else 0
    ok = chars >= min_chars and points >= min_points
    return ("" if ok else "⚠ ") + f"{chars}字·{points}点"


def resolve_image(s, style, allow_gen, notes, done, use=None):
    """Return public-relative path of the shot's AI image, or None (with a note why).

    [image] scene = "<asset id>" (view = "view-xxx"): the picture is that scene asset's image, nothing is generated.
    [image] ref = "<shot id>": draw from that shot's image with the edit model (same place, new camera)."""
    img = s.get("image")
    if img and img.get("scene"):
        aid = img["scene"]
        rel = use.img(aid, f"{img.get('view', 'main')}.png") if use else None
        if use:
            use.note(aid, notes)
        if not rel and img.get("view") and use:
            notes.append(f"场景 {aid} 没有机位 {img['view']}")
        return rel
    if img and img.get("prompt") and img.get("use", "plate") != "none":
        notes.append("背景是单独生成的，没用场景资产")
    if not img or not img.get("prompt") or img.get("use", "plate") == "none":
        return None
    pos, neg = split_prompt(img["prompt"])
    prompt = pos + "\n" + style
    negative = "，".join(x for x in (neg, img.get("negative", "")) if x)
    refs = []
    if img.get("ref"):
        r = done.get(img["ref"])
        if not r:
            notes.append(f"参考镜头 {img['ref']} 还没有图")
            return None
        refs = [PUBLIC / r]
    model = img.get("model", "Qwen/Qwen-Image-Edit-2509" if refs else "Tongyi-MAI/Z-Image-Turbo")
    key = sha({"p": prompt, "n": negative, "m": model, "seed": img.get("seed"), "size": img.get("size", "1664x928"),
               "ref": [hashlib.sha256(Path(x).read_bytes()).hexdigest()[:12] for x in refs]}, 16)
    rel = f"gen/{key}.png"
    if (PUBLIC / rel).exists():
        return rel
    if not allow_gen:
        notes.append("图片未生成（--no-image）")
        return None
    try:
        from imagegen import generate
        generate(prompt, PUBLIC / rel, model=model, size=img.get("size", "1664x928"), seed=img.get("seed"),
                 negative=negative, refs=refs)
        notes.append("图片已生成")
        return rel
    except Exception as e:  # balance, network, budget
        msg = str(e)
        if "402" in msg or "balance" in msg.lower():
            msg = "生图余额不足"
        notes.append(f"图片待生成：{msg[:40]}")
        return None


class Plan:
    """Everything known about an episode without rendering: timing, per-shot specs, fingerprints, cache state."""

    def __init__(self, proj, epname):
        self.proj, self.ep = proj, epname
        self.dir = episode_dir(proj, epname)
        self.out = episode_cache(proj, epname)




_ASSET_NAMES = None


def _asset_name(aid):
    """Library asset display name, e.g. guan-shu -> 管叔 姬鲜 (to match a speaker to a character on screen)."""
    global _ASSET_NAMES
    if _ASSET_NAMES is None:
        A = json.loads((LIBRARY / "assets" / "assets.json").read_text(encoding="utf-8"))["assets"]
        _ASSET_NAMES = {k: a.get("name", "") for k, a in (A.items() if isinstance(A, dict) else ((a.get("id"), a) for a in A))}
    return _ASSET_NAMES.get(aid, "")

# 重击 (render/src/fx/hit.tsx): the sound under each hit, and how deep the music ducks in the beat before it
HIT_SFX = {"hard": ("slam", 0.9), "soft": ("slam_soft", 0.6)}
HIT_DUCK = {"hard": 0.75, "soft": 0.4}
# 震动 on the music's heavy hits (2026-12-16, 用户：震都要在重击节拍上): a camera shake ([camera] shakeAt, shakeLevel = "hard"
# for the strong one) and every hit (overlay or idiom line with hit) moves to the nearest heavy hit within this many
# seconds (about half the gap between two hits), else to the nearest one in the shot.
SHAKE_WINDOW = 0.55


def _on_hit(bm, t: float, lo: float, hi: float) -> float | None:
    """The music's hit nearest t (episode seconds) within SHAKE_WINDOW, else anywhere in [lo, hi]; None when the
    music has no hit in the shot (a break without drums): there is no beat to shake on. A beat map's "hits" are the
    song's own 重击 (written beside the track from its score); without them, its analysed heavy beats."""
    for w in (SHAKE_WINDOW, float("inf")):   # near the word if the music allows, else the nearest hit anywhere in the shot
        a, b = max(lo, t - w), min(hi, t + w)
        for kind in ("hits", "heavy"):
            c = beats._times(bm, kind, a, b + 1e-9) if a <= b else []
            if c:
                return min(c, key=lambda x: abs(x - t))
    return None


def hit_offset(o):
    """Frames after an overlay appears at which it lands (fx/hit.tsx hitPoint): a counter lands when it stops counting."""
    return o.get("len", 45) if o.get("type") == "counter" else 0


def _sub_marks(tm):
    """Word timings for the subtitle (pieces change when their first word is said), only when the voice has them."""
    mk = _marks(tm)
    return {"marks": [list(m) for m in mk]} if mk else {}


def _sub_extra(ln, st=None):
    """How a line shows on screen besides plain narration subtitles:
    who  = a character speaks: a speech bubble in the picture (no subtitle, no name tag)
    ask  = the narrator asks: the question in big type mid-screen (no subtitle)
    idiom = a 成语 / short classical phrase shown big mid-screen while the subtitle explains it in plain words"""
    x = {}
    if ln.get("who", "旁白") not in ("旁白", "观众"):
        x["who"] = ln["who"]
    if ln.get("ask"):
        x["ask"] = True
    if ln.get("idiom"):
        x["idiom"] = ln["idiom"]
        if ln.get("idiom_src"):
            x["idiom_src"] = ln["idiom_src"]
        hit = ln.get("hit") or (st or {}).get("idiom_hit")   # 重击: on the line, or [style] idiom_hit for every idiom line
        if hit in ("soft", "hard"):
            x["hit"] = hit
    return x

def _continue_camera(prev, cam):
    """A cut inside one place (two 火柴人 shots on the same background): start where the last shot's camera ended,
    keeping this shot's own move (zoom ratio, pan offset), so the picture doesn't jump at the cut."""
    pz = (prev.get("zoom") or [1, 1])[1]
    pp = (prev.get("pan") or [[0, 0], [0, 0]])[1]
    z0, z1 = cam.get("zoom") or [1, 1]
    (a0, b0), (a1, b1) = cam.get("pan") or [[0, 0], [0, 0]]
    return {**cam, "zoom": [pz, round(pz * z1 / z0, 4)], "pan": [list(pp), [pp[0] + a1 - a0, pp[1] + b1 - b0]]}


# ---------------- language versions (an English version of a Chinese series) ----------------
# The narration comes from each line's translation field (line.en); on-screen text in the shots (names, signs, title
# cards) goes through the project's lookup table screen.<v>.toml ("老大" = "Boss"); idiom lines become plain subtitles.
# Everything of a version is cached in cache/.../<ep>/<v>/ and exported as ep-<v>.mp4; the original is untouched.
_CJK = re.compile(r"[\u3400-\u9fff]")
_NOT_SHOWN = {"prompt", "negative", "notes", "note", "asset", "id"}


def screen_table_path(proj, v):
    return PROJECTS / proj / f"screen.{v}.toml"


def _translate(o, table, missing, key=""):
    if isinstance(o, dict):
        return {k: _translate(x, table, missing, k) for k, x in o.items()}
    if isinstance(o, list):
        return [_translate(x, table, missing, key) for x in o]
    if isinstance(o, str) and key not in _NOT_SHOWN and _CJK.search(o):
        if table.get(o):
            return table[o]
        missing.add(o)
    return o


def language_version(proj, script, shots, v):
    """(script, shots, lines without a translation, on-screen texts not in the table) of language version v."""
    f = screen_table_path(proj, v)
    table = tomllib.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    no_line, no_text = [], set()
    lines = []
    for ln in script.get("line", []):
        ln = {k: x for k, x in ln.items() if k not in ("idiom", "idiom_src")}
        if ln.get("speak", True):
            t = str(ln.get(v) or "").strip()
            if t:
                ln["text"] = t
            else:
                no_line.append(ln["id"])
        lines.append(ln)
    shots = [{**s, **{k: _translate(s[k], table, no_text, k) for k in ("params", "overlays", "plate_params") if k in s}} for s in shots]
    return {**script, "line": lines}, shots, no_line, sorted(no_text)


MUSIC_LEVEL = 0.40   # every track is levelled to this RMS (about our v23 epic track) before the volumes (beats.py measures each)


def music_clips(script, meta):
    """The episode's music clips: [[music]] in the script, each {track, file, start {line, off}, end {line, off}?, in, volume}.
    An episode without any plays its old single music setting (episode or series bgm) under the whole episode: one clip
    flagged legacy (the timeline shows it; the first edit there writes it into the script).
    Adds: i (its index in [[music]]), path, map (beat map or None), len (seconds), gain (level x volume x series level)."""
    lines = script.get("line", [])
    raw = [dict(m) for m in script.get("music", [])]
    for i, m in enumerate(raw):
        m["i"] = i
    if not raw and meta.get("bgm") and lines:
        raw = [{"i": None, "track": 1, "file": meta["bgm"], "start": {"line": lines[0]["id"], "off": 0}, "in": 0, "volume": 1.0, "legacy": True}]
    base = float(meta.get("bgm_volume", 0.08))
    muted = {int(x) for x in script.get("music_muted", [])}   # tracks switched off on the timeline: silent, no beats
    out = []
    for m in raw:
        f = MEDIA / str(m.get("file", ""))
        if not m.get("file") or not f.is_file():
            continue
        bm = None
        try:
            bm = beats.load(f)
        except Exception as e:  # noqa: BLE001  (a track ffmpeg can't read: no beats, still played)
            print(f"节拍表：{m['file']} 读不出（{e}）", file=sys.stderr)
        n = float(bm.get("duration") or 0) if bm else voice.duration(f)
        rms = float(bm.get("rms") or 0) if bm else 0
        start = dict(m.get("start") or {"line": lines[0]["id"] if lines else "", "off": 0})
        out.append({"i": m["i"], "track": int(m.get("track", 1)), "file": str(m["file"]), "path": f, "start": start,
                    "end": dict(m["end"]) if m.get("end") else None, "in": float(m.get("in", 0)), "volume": float(m.get("volume", 1.0)),
                    "legacy": bool(m.get("legacy")), "map": bm, "len": n, "muted": int(m.get("track", 1)) in muted,
                    "gain": 0.0 if int(m.get("track", 1)) in muted else base * float(m.get("volume", 1.0)) * (MUSIC_LEVEL / rms if rms > 1e-4 else 1.0)})
    return out


XFADE_MAX = 4.0     # seconds


def music_fades(clips, total):
    """(fade in, fade out) seconds for each clip: where it overlaps a clip on another track, the overlap (a cross-fade,
    at most XFADE_MAX: a longer overlap plays both); at the episode's end a 1.5 s fade; elsewhere 0.05 s (no click)."""
    out = []
    for c in clips:
        fi = max([(o["_to"] - c["_from"]) for o in clips if o is not c and o["_from"] < c["_from"] < o["_to"]] or [0]) / FPS
        fo = max([(c["_to"] - o["_from"]) for o in clips if o is not c and c["_from"] < o["_from"] < c["_to"]] or [0]) / FPS
        if not fo and c["_to"] >= total:
            fo = 1.5
        d = (c["_to"] - c["_from"]) / FPS
        out.append((min(d / 2, XFADE_MAX, max(fi, 0.05)), min(d / 2, XFADE_MAX, max(fo, 0.05))))
    return out


def plan(proj, epname, draft=False, allow_gen=False, restamp=False, only=None, nosub=False, version=None):
    """Voice the narration (cached per text), lay out the timeline and fingerprint every shot.

    draft: plan for the draft cache (720p/15fps/block-out). A draft whose full-size clip is current is made by
    shrinking that clip here (seconds). restamp: mark existing clips as current (no rendering)."""
    P = Plan(proj, epname)
    P.version = version
    if version:
        P.out = P.out / version
    ep, out = P.dir, P.out
    import genres
    fxlib.RULES_OFF = set(genres.for_project(proj)["checks"]["off"])   # shot checks the project's genre switched off
    gdefaults = genres.for_project(proj).get("defaults", {})   # the genre pack's defaults (light for 3D blocks …)
    script, shots = load(ep)
    meta, style = project.episode_meta(proj, script)  # episode settings, else the project's [defaults]
    pack = meta.get("style_pack") or project.load(proj)["defaults"].get("style_pack")
    pack_engine = ROOT / "styles" / str(pack) / "engine.toml"
    pack_grade = tomllib.loads(pack_engine.read_text(encoding="utf-8")).get("grade", True) if pack and pack_engine.is_file() else True
    size = aspect_size(meta, proj)
    P.size = size
    P.version_missing_lines, P.version_missing_text = [], []
    if version:
        script, shots, P.version_missing_lines, P.version_missing_text = language_version(proj, script, shots, version)
        d = project.load(proj)["defaults"]
        meta = {**meta, "voice": d.get(f"voice_{version}") or project.VOICE_DEFAULT[version], "rate": d.get(f"rate_{version}", "+0%"),
                "voices": {"观众": "en-US-AvaNeural", "角色": "en-US-BrianNeural", **script.get("episode", {}).get(f"voices_{version}", {})}}
    # music: the clips on the music tracks (see music_clips). 主拍换镜、起音动局部 (beat_sync on): cuts land on the beats of
    # whatever clip is playing there, and each shot gets the heavy hits and accents inside it. Off, cuts are not moved.
    clips = music_clips(script, meta)
    sync = bool(meta.get("beat_sync")) and any(c["map"] and not c["muted"] for c in clips)
    by_start = {}
    for c in clips:
        by_start.setdefault(c["start"]["line"], []).append(c)
    started = []
    bm = None     # the beat timeline of the clips started so far (while the lines are laid out)
    FIG = project.load(proj)["defaults"].get("figure")   # 火柴人画法 for the whole project ("cover" = 封面风格); a shot's own params.figure wins
    (out / "shots").mkdir(parents=True, exist_ok=True)
    (out / "voice").mkdir(parents=True, exist_ok=True)
    make_sfx()
    use_ = AssetUse(proj)

    # 1. narration -> line timing (voice files are keyed by their text, so editing a line re-voices only it)
    lines = script.get("line", [])
    t = 0  # frames
    timing = {}
    # 发音表: <project>/pronounce.toml maps words the TTS misreads to same-sounding ones it reads right
    # (e.g. "行吧" = "形吧"); only the voice changes, the subtitle keeps the real text
    pf = ep.parent.parent / (f"pronounce.{version}.toml" if version else "pronounce.toml")
    pron = sorted(tomllib.loads(pf.read_text(encoding="utf-8")).items(), key=lambda kv: -len(kv[0])) if pf.exists() else []
    for i, ln in enumerate(lines):
        if ln.get("speak", True):
            text = ln["text"].replace("【", "").replace("】", "")
            for w, say in pron:
                text = text.replace(w, say)
            # who = who speaks the line (旁白 by default); [episode.voices] maps a speaker to an edge-tts voice,
            # anyone not listed uses voices["角色"], else the narrator's voice
            voices = meta.get("voices", {})
            who = ln.get("who", "旁白")
            vc = meta["voice"] if who == "旁白" else voices.get(who) or voices.get("角色") or meta["voice"]
            f = out / "voice" / f"{ln['id']}-{sha([text, vc, meta['rate']], 8)}.mp3"
            d = tts(text, f, vc, meta["rate"])
        else:
            f, d = None, ln["hold"]
        nxt = lines[i + 1] if i + 1 < len(lines) else None
        # pause = seconds of picture after the line has been said (句后停顿): its last shot runs on that much longer
        span = d + (LINE_GAP if nxt and nxt["seg"] == ln["seg"] else SEG_GAP) + float(ln.get("pause", 0) or 0)
        cut = None
        if sync and bm and t:
            # the cut into this line lands on a beat: one in the pause before it (the picture changes a moment before the
            # voice, nothing gets longer), else the next one, the pause growing by at most BEAT_PAUSE
            prev = timing[lines[i - 1]["id"]]
            quiet = (prev["from"] + prev["speech"] + 2) / FPS   # the voice before has finished
            back = bm.times("heavy", quiet, t / FPS + 1e-9) or bm.times("beats", quiet, t / FPS + 1e-9)
            if back:
                cut = round(back[-1] * FPS)
            else:
                t = round(beats.snap(bm, t / FPS, BEAT_PAUSE, forward=True) * FPS)
                prev["to"] = t   # the pause before grows: the line before (and its last shot) runs on to here
        # whole frames per line, so a change to one line never shifts the rounding of the lines after it
        f0 = t
        f1 = f0 + round(span * FPS)
        timing[ln["id"]] = {"from": f0, "to": f1, "speech": round(d * FPS), "audio": f, "line": ln,
                            "tts": (text, vc, meta["rate"]) if f else None}
        if cut is not None and cut < f0:
            timing[ln["id"]]["cut"] = cut
        t = f1
        if ln["id"] in by_start:   # clips that start at this line: from here on their beats count
            for c in by_start[ln["id"]]:
                c["_from"] = max(0, f0 + round(c["start"].get("off", 0) * FPS))
                started.append(c)
            bm = beats.Line([(c["_from"] / FPS, float("inf"), c["in"], c["map"]) for c in started if not c["muted"]])
    total = t + round(TAIL * FPS)
    # where each clip plays (frames); a clip whose line is gone starts at the top / runs to the end, and is flagged
    for c in clips:
        if "_from" not in c:
            c["_from"], c["broken"] = 0, True
        e = c.get("end")
        if e and e.get("line") in timing:
            c["_to"] = timing[e["line"]]["from"] + round(e.get("off", 0) * FPS)
        else:
            c["_to"] = total
            if e:
                c["broken"] = True
        c["_to"] = max(c["_from"] + 1, min(total, c["_to"]))
    clips.sort(key=lambda c: (c["_from"], c["track"]))
    line_all = beats.Line([(c["_from"] / FPS, c["_to"] / FPS, c["in"], c["map"]) for c in clips if not c["muted"]])
    bm = line_all if sync and line_all else None
    P.music, P.beatline, P.beatmap = clips, line_all, bm
    # 2. shots -> frames (a line's time is split among its shots by weight)
    by_line = {}
    for s in shots:
        by_line.setdefault(s["line"], []).append(s)
    for lid, group in by_line.items():
        tm = timing[lid]
        ws = [g.get("weight", 1.0) for g in group]
        cur = tm["from"]
        # carry = 0.5 on a line's first shot: the first half of the line still runs on the shot before (one long take can end
        # in the middle of a line); this line's own shots share the rest (2026-12-22)
        c = group[0].get("carry")
        g0c = isinstance(c, (int, float)) and 0 < c < 1
        if g0c:
            cur = group[0]["_c0"] = tm["from"] + round((tm["to"] - tm["from"]) * c)
        for k, (g, w) in enumerate(zip(group, ws)):
            end = tm["to"] if k == len(group) - 1 else cur + round((tm["to"] - group[0].get("_c0", tm["from"])) * w / sum(ws))
            if bm and k < len(group) - 1:  # a cut inside a line moves to the nearest beat (no shot shorter than BEAT_MIN_SHOT)
                lo, hi = (cur + BEAT_MIN_SHOT) / FPS, (tm["to"] - BEAT_MIN_SHOT * (len(group) - 1 - k)) / FPS
                end = round(beats.snap(bm, end / FPS, BEAT_WINDOW, lo, hi) * FPS)
            g["_from"], g["_dur"] = cur, end - cur
            cur = end
    P.missing_lines = []   # lines without a picture: before the first shot, or in a segment before its first shot
    carried = _earlier_questions(proj, epname)
    # a line without shots of its own continues the shot before it (one shot may carry several lines;
    # 2026-12-07: before this, those lines were black in the preview) — inside its segment only: segments are exported on
    # their own (2026-12-31: with segments 2-4 still unmade, the last shot of segment 1 ran on for six minutes)
    last = seg_now = None
    for l in lines:
        if l.get("seg") != seg_now:
            seg_now = l.get("seg")
            if l["id"] not in by_line:
                last = None
        if l["id"] in by_line:
            if last is not None and "_c0" in by_line[l["id"]][0]:   # carry: the shot before runs on to where this line's own shots start
                last["_dur"] = by_line[l["id"]][0]["_from"] - last["_from"]
            last = by_line[l["id"]][-1]
        elif last is not None:
            last["_dur"] = timing[l["id"]]["to"] - last["_from"]
        else:
            P.missing_lines.append(l["id"])
    if shots and last is not None:
        shots[-1]["_dur"] += total - (shots[-1]["_from"] + shots[-1]["_dur"])  # tail
    # beat sync: a line's first shot starts at its early cut (in the pause, on a beat); the shot before ends there
    for k in range(1, len(shots)):
        tm = timing[shots[k]["line"]]
        if "cut" in tm and shots[k]["_from"] == tm["from"] == shots[k - 1]["_from"] + shots[k - 1]["_dur"] and shots[k - 1]["_dur"] - (tm["from"] - tm["cut"]) >= BEAT_MIN_SHOT:
            dlt = tm["from"] - tm["cut"]
            shots[k]["_from"] -= dlt
            shots[k]["_dur"] += dlt
            shots[k - 1]["_dur"] -= dlt

    # 3. per-shot spec (+ image), HUD state and fingerprint
    ch = code_hashes()
    # nosub (YouTube 版): the same shots without the narration subtitle bar, cached apart. Done in the spec only (no renderer
    # change, so normal shots keep their fingerprints and approvals): plain / idiom lines are left out of the subtitles;
    # speech bubbles (who) and the narrator's big questions (ask) are part of the picture and stay.
    sdir = out / ("draft" if draft else ("shots-nosub" if nosub else "shots"))
    st = script.get("style", {})
    done_imgs = {}
    sfx_events, ducks = [], []
    card_seen = {}     # (scene, person) -> the look they wore there last
    prev_stick = None  # (background, camera) of the shot before, when it was a 火柴人 shot
    run_from = 0       # episode frame where the current run of same-place straight-cut 火柴人 shots starts
    import genres
    # the HUD's time comes from the genre's hud fields (history: year), the first one a line has
    hud_fields = [(k, f) for k, f in genres.for_project(proj)["fields"].items() if f.get("hud")]
    pdef, scene_tone = project.load(proj)["defaults"], {x["id"]: x["tone"] for x in script.get("scene", []) if x.get("tone")}
    # 调子 (library/tones.toml): project < scene < shot. The size of the heads is one choice for the whole film, whatever the tones
    toned = bool(pdef.get("tone") or scene_tone or any(s["template"] == "army3d" and s.get("params", {}).get("tone") for s in shots))
    heads = pdef.get("heads") or ("big" if toned else "real")
    prev_pic = None    # the shot before as a picture (template, params, camera…), for two-sided transitions (fx/transitions.tsx)
    P_last_tr = ""
    for s in shots:
        notes = []
        tm = timing[s["line"]]
        ln = tm["line"]
        params = dict(s.get("params", {}))
        template = s["template"]
        blk = blocks.templates().get(template, {})
        if template.endswith("3d") and blk.get("light") and "light" not in params:   # 光照预设: blocks that opt in
            params["light"] = gdefaults.get("light", blk["light"])
            if blk.get("light_box") and "lightBox" not in params:
                params["lightBox"] = blk["light_box"]
        if template == "stick" and st.get("palette") and "palette" not in params:  # 火柴人背景配色, set once per episode
            params["palette"] = st["palette"]                                        # in script.toml [style] palette
        if template == "stick" and "tone" not in params and st.get("tones", {}).get(str(ln.get("seg", ""))):
            params["tone"] = st["tones"][str(ln["seg"])]  # 段落主色调: [style.tones] "02" = "#ff6a3d"
        img = resolve_image(s, style, allow_gen, notes, done_imgs, use_)
        if img:
            done_imgs[s["id"]] = img
        pl = (lint_prompt(s["image"]["prompt"], st.get("min_chars", 200), st.get("min_points", 5))
              if s.get("image", {}).get("prompt") else "数据画面")
        use = s.get("image", {}).get("use", "plate")
        raw_chars = s.get("characters", [])
        for c in raw_chars:
            use_.note(c["id"], notes)
        chars = [x for x in (use_.char(c) for c in raw_chars) if x]
        if img and use == "plate" and template.endswith("3d"):  # a 3D scene draws its own world: a still would hide it
            notes.append("3D 镜头写了 use = \"plate\"，静态图会盖掉 3D 画面，已忽略这张图（改成 background 或删掉 [image]）")
        elif img and use == "plate":  # background + whatever characters the library has (missing ones are noted above)
            template, params = "set", {**s.get("plate_params", {}), "bg": img, "chars": chars}
            if img.startswith("chars/"):  # a library scene: its path stays the same when redrawn, so put its version in the spec
                params["_bgv"] = int((PUBLIC / img).stat().st_mtime)
        elif img and use == "background" and template in BG_TEMPLATES:
            params["bg"] = img
        elif not img and s.get("fallback_bg") and template in BG_TEMPLATES:
            params["bg"] = s["fallback_bg"]
        if template.endswith("3d") and chars:  # library characters stand in the 3D scene as cut-out standees (kit.tsx Cutout)
            params["cast"] = chars
        if template == "set" and "chars" not in params:
            params["chars"] = chars
        if template == "set" and "bg" not in params:
            params["bg"] = "bg/palace-night.png"  # nothing to stand on yet: a neutral night backdrop
        if any(o.get("type") == "danmaku" for o in s.get("overlays", [])):  # dropped 2026-12-07 (the user found it didn't work)
            notes.append("弹幕已停用，这个镜头里的弹幕不会显示（删掉那段 [[overlays]] 即可）")
        notes = list(dict.fromkeys(notes))
        # HUD: state of questions/year at this shot, times local to the shot
        qstate = {q: {**v, "text": script.get("questions", {}).get(q, v["text"])} for q, v in carried.items()}
        when = None    # (field, value): the HUD time of this shot, from the genre's hud field (history: year; news: date)
        past_own = False
        subs = []
        for l2 in lines:
            t2 = timing[l2["id"]]
            if t2["from"] > s["_from"] + s["_dur"] - 1:
                break
            if (l2["id"] == ln["id"] or (past_own and t2["from"] >= s["_from"])) and l2.get("speak", True):
                lf = t2["from"] - s["_from"]
                subs.append({"text": l2["text"], "from": lf, "to": lf + t2["speech"] + 6, **_sub_extra(l2, st), **_sub_marks(t2)})
            if not past_own:  # the HUD time is the shot's own line's (lines it carries later don't move it)
                for k, f in hud_fields:
                    if k in l2:
                        when = (f, l2[k])
                        break
            # the HUD only animates the 90 frames after a question appears; older ones all look the same, so clamp:
            # otherwise lengthening an early line would change (and re-render) every later shot
            at = max(t2["from"] - s["_from"], -90)
            for q in l2.get("opens", []):
                qstate[q] = {"id": q, "text": script["questions"][q], "state": "new", "at": at}
            for q in l2.get("closes", []):
                qstate[q] = {"id": q, "text": script["questions"][q], "state": "closed", "at": at}
            if l2["id"] == ln["id"]:
                past_own = True
        hud = {"ep": meta.get("code", ""), "seg": script["segments"].get(ln["seg"], ""), "questions": list(qstate.values())}
        if when is not None:
            if when[0].get("kind") == "year":
                hud["year"] = when[1]
            else:   # a date, a version: shown as written
                hud["when"] = str(when[1])
        sub = None
        if ln.get("speak", True):
            lf = tm["from"] - s["_from"]
            sub = {"text": ln["text"], "from": lf, "to": lf + tm["speech"] + 6}
            sub.update(_sub_extra(ln, st))
            sub.update(_sub_marks(tm))
        if template == "set":  # a character's speech bubble points at that character, when the shot shows them
            for x in subs + ([sub] if sub else []):
                if x.get("who"):
                    c = next((c for c in raw_chars if x["who"] in _asset_name(c["id"])), None)
                    if c and "x" in c:
                        x["say_x"] = c["x"]
        cam = dict(s.get("camera", {}))
        if cam.get("moves"):   # 运镜 by name (library/camera.toml) -> keyframes
            import camera_moves
            if template.endswith("3d"):   # the scene's own camera runs the plan (render/src/three/kit.tsx Rig)
                params["_cam"], cn = camera_moves.plan3d(cam)
                cam = {k: v for k, v in cam.items() if k not in ("moves", "anchors", "ground", "box")}
            else:
                # a straight cut in the same place picks up where the last shot's camera ended (运镜接续)
                start = None
                if (template == "stick" and prev_stick and prev_stick[0] == params.get("bg", "sky")
                        and fxlib.kind(s.get("transition")) == "cut" and prev_stick[1].get("keys")):
                    k = prev_stick[1]["keys"][-1]
                    start = (k["z"], k["x"], k["y"])
                cam, cn = camera_moves.expand(cam, params, start)
            notes += cn
        if template == "stick" and any(x.get("asset") for x in params.get("actors", [])):
            import stick_cast  # actors pointing at a library character take its look from there
            lib = use_.A.load()["assets"]
            for x in params["actors"]:
                if x.get("asset") and not cards.has_card(x, lib):   # (a character card: see cards.apply_stick below)
                    stv = use_.A.state(x["asset"], "stick")
                    nm = lib.get(x["asset"], {}).get("name", x["asset"])
                    if x["asset"] not in lib or not lib[x["asset"]].get("stick"):
                        notes.append(f"缺资产：{nm}（火柴人造型）")
                    elif stv != "final":
                        notes.append(f"资产未定稿：{nm}（火柴人）")
            params["actors"] = [x if cards.has_card(x, lib) else stick_cast.apply(x, lib) for x in params["actors"]]
            notes = list(dict.fromkeys(notes))
        if template == "stick" and any(x.get("asset") or x.get("costume") for x in params.get("actors", [])):
            cn = []   # character cards and costumes on the comic figure
            params = cards.apply_stick(params, cn, card_seen, ln.get("scene", ""))
            notes += cn
            for x in subs + ([sub] if sub else []):   # what somebody says points at them
                a = next((a for a in params["actors"] if a.get("_costume") and x.get("who") and x["who"] == a.get("name")), None)
                if a and "x" in a:
                    x["say_x"] = a["x"]
        if template == "stick":
            if FIG and "figure" not in params:
                params["figure"] = FIG
            bg = params.get("bg", "sky")
            cont = bool(prev_stick and prev_stick[0] == bg and fxlib.kind(s.get("transition")) == "cut" and not cam.get("cut"))
            if cont and (cam.get("keys") or prev_stick[1].get("keys")):
                cont = False   # 运镜关键帧自己定景别：不接上一镜的推拉
            if cont:
                cam = _continue_camera(prev_stick[1], cam)
                params["_cont"] = True  # same place, straight cut: name tags stay up (stick.tsx)
            else:
                run_from = s["_from"]
            # _t0: idle motion (clouds, waves, breathing) runs on across a straight cut in the same place (stick.tsx).
            # Counted from the start of that run, not of the episode: a line re-voiced elsewhere moves every shot after
            # it in the episode, and with episode time each of them would have to be rendered again.
            params["_t0"] = s["_from"] - run_from
            legacy_t0 = s["_from"]   # (until 2026-12-11 it was episode time: clips rendered then are adopted below)
            prev_stick = (bg, cam)
        else:
            prev_stick = None
            legacy_t0 = None
        if template in cards.TEMPLATES:   # character cards, costumes, faces, places: names -> data
            cn = []
            if template != "actor":
                t3 = params.get("tone") or scene_tone.get(ln.get("scene")) or pdef.get("tone")
                params = {**params, **({"tone": t3} if t3 else {}), **({"heads": heads} if template == "army3d" else {})}
            params = cards.apply(params, template, cn, card_seen, ln.get("scene", ""))
            notes += cn
            for x in subs + ([sub] if sub else []):   # a 3D shot says itself where on the picture the speaker is
                if template == "army3d" and x.get("who") and params.get("say_x") is not None:
                    x["say_x"] = params["say_x"]
        art = []
        if params.get("image") == "cover":   # 结束卡 (endcard): the episode's cover picture, staged like a project picture
            ci = cover_image(P)
            if ci:
                rel = f"proj/{proj}/{epname}/cover-{ci.name}"
                dst = PUBLIC / rel
                if not dst.exists() or dst.stat().st_mtime < ci.stat().st_mtime:
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(ci, dst)
                params = {**params, "image": rel}
                art.append((f"cover/{ci.name}", int(ci.stat().st_mtime)))
            else:
                params = {k: v for k, v in params.items() if k != "image"}
        params = stage_art(params, proj, art)
        params = at_words(params, s, timing, lines)
        if size != ASPECTS["16:9"] and template not in PORTRAIT_OK:
            raise RuntimeError(f"竖屏（9:16）目前只支持 {' / '.join(sorted(PORTRAIT_OK))} 模板：镜头 {s['id']} 用的是 {template}")
        overlays = at_words(s.get("overlays", []), s, timing, lines)
        sfx_list = at_words(s.get("sfx", []), s, timing, lines)
        shake_moved = None
        if bm:
            t0s, t1s = s["_from"] / FPS, (s["_from"] + s["_dur"]) / FPS
            # beats in the shot (shot-local frames; the music's frame 0 is the episode's, see assemble):
            # accents -> 【keywords】 pop and the picture pushes in a little with them (shot.tsx / overlays.tsx)
            sync = {"heavy": beats.local_frames(bm, "heavy", t0s, t1s, FPS), "accents": beats.local_frames(bm, "accents", t0s, t1s, FPS)}
            # an overlay comes in on the accent nearest its own time (within BEAT_WINDOW)
            overlays = [{**o, "at": round(beats.nearest(bm, "accents", t0s + o.get("at", 0) * s["_dur"] / FPS,
                                                        BEAT_WINDOW, t0s, t1s - 0.5) * FPS - s["_from"]) / s["_dur"]} if s["_dur"] > 30 else o
                        for o in overlays]
            # shakes land on heavy hits (SHAKE_WINDOW); never inside the transition, not in the last 0.3 s
            tr0 = min(fxlib.tr_len(s.get("transition", "cut")), max(1, s["_dur"] - 1))
            def heavy_f(fr, keep=False):   # shot-local frame -> the hit's frame; None (or fr with keep) when there is none
                h = _on_hit(bm, t0s + fr / FPS, t0s + tr0 / FPS, t1s - 0.3)
                return fr if h is None and keep else None if h is None else round(h * FPS) - s["_from"]
            if "shakeAt" in cam:
                h = heavy_f(round(cam["shakeAt"] * s["_dur"]))
                if h is None:   # no drums under this shot: no shake (its sound stays)
                    cam = {k: v for k, v in cam.items() if k not in ("shakeAt", "shakeLevel")}
                else:
                    shake_moved = (cam["shakeAt"], round(h / s["_dur"], 4))
                    cam = {**cam, "shakeAt": shake_moved[1]}
            # a word that lands as a hit still lands without drums under it, where it was
            overlays = [{**o, "at": round((heavy_f(round(o.get("at", 0) * s["_dur"]) + hit_offset(o), True) - hit_offset(o)) / s["_dur"], 4)}
                        if o.get("hit") in HIT_SFX else o for o in overlays]
            subs = [{**x, "hit_from": max(tr0, min(heavy_f(x["from"], True), x["to"] - 12))} if x.get("idiom") and x.get("hit") in HIT_SFX else x for x in subs]
            if sub and sub.get("idiom") and sub.get("hit") in HIT_SFX:
                sub = {**sub, "hit_from": max(tr0, min(heavy_f(sub["from"], True), sub["to"] - 12))}
        spec = {"id": s["id"], "template": template, "dur": s["_dur"], "transition": s.get("transition", "cut"),
                "camera": cam, "params": params, "overlays": overlays,
                "subtitle": sub, "subtitles": subs, "hud": hud}
        if bm:
            spec["beats"] = sync
        # 字幕字体、字号（系列设置 / 剧集 [episode]）: only when not the default, so other episodes' clips stay current
        if meta.get("sub_font", "sans") != "sans" or int(meta.get("sub_size", 44)) != 44:
            spec["sub"] = {"font": meta.get("sub_font", "sans"), "size": int(meta.get("sub_size", 44))}
        # 隐藏水印（系列设置）: only when set, so clips of a project without one stay current
        if str(meta.get("watermark") or "").strip():
            spec["wm"] = {"text": str(meta["watermark"]).strip(), "a": float(meta.get("watermark_alpha", 0.03))}
        if s.get("look"):
            spec["look"] = s["look"]  # 背景氛围 (fx/looks.tsx)
        fades = (s.get("transition") or "") if isinstance(s.get("transition"), str) else (s.get("transition") or {}).get("kind", "")
        if fades in ("fade", "flash") and fades == P_last_tr:
            notes.append(f"连着两镜都用 {fades}，切换时会一闪一闪；同一段里用 cut，换时间换地点用 dissolve")
        if fades in ("leak", "flash"):   # 2026-12-31 用户：转场看起来整个一闪
            notes.append(f"转场 {fades} 会让整个画面亮一下，看着像闪屏；换时间换地点用 dissolve，除非剧情就要这一闪")
        P_last_tr = fades
        if prev_pic and fxlib.needs_prev(s.get("transition")):
            spec["prev"] = prev_pic   # drawn frozen on its last frame under the transition; part of the fingerprint
        if size != ASPECTS["16:9"]:
            spec["size"] = list(size)
        if art:
            spec["_art"] = art   # picture versions: a redrawn picture re-renders the shot
        if "freeze" in s:
            spec["freeze"] = s["freeze"]
        if s.get("grade", pack_grade) is False:   # no film grade (vignette, light leak, grain): paper and flat styles
            spec["grade"] = False
        prev_pic = {k: spec[k] for k in ("template", "dur", "camera", "params", "freeze", "grade") if k in spec}
        for e in sfx_list:
            at = e.get("at", 0)
            if shake_moved and abs(at - shake_moved[0]) <= 0.02:   # the sound that goes with the shake moves with it
                at += shake_moved[1] - shake_moved[0]
            sfx_events.append((e["name"], s["_from"] + round(s["_dur"] * at), e.get("volume", 0.55)))
        # 重击: every hit gets its slam, and the music ducks for a beat before it (assemble / the preview)
        # (a hit inside the transition waits for its end, as shot.tsx draws it)
        tr_end = min(fxlib.tr_len(s.get("transition", "cut")), max(1, s["_dur"] - 1))
        hit_at = {s["_from"] + max(round(s["_dur"] * o.get("at", 0)) + hit_offset(o), tr_end): o["hit"] for o in overlays if o.get("hit") in HIT_SFX}
        hit_at.update({s["_from"] + max(x.get("hit_from", x["from"]), tr_end): x["hit"] for x in (subs or ([sub] if sub else [])) if x.get("idiom") and x.get("hit") in HIT_SFX})
        if cam.get("shakeLevel") == "hard" and "shakeAt" in cam:   # 无字重震: the slam and the duck, no word
            hit_at[s["_from"] + max(round(cam["shakeAt"] * s["_dur"]), tr_end)] = "hard"
        for fr, lv in sorted(hit_at.items()):
            if s["_from"] <= fr < s["_from"] + s["_dur"]:
                sfx_events.append((*HIT_SFX[lv][:1], fr, HIT_SFX[lv][1]))
                ducks.append((fr, HIT_DUCK[lv]))
        fp_full = sha([spec, ch(template)])
        fp_spec = sha([spec])   # the shot's content alone: a 确认 survives renderer-code changes (2026-12-16)
        big, bst = out / "shots" / f"{s['id']}.mp4", out / "shots" / f"{s['id']}.fp"
        old = (lambda sp: {**sp, "params": {**sp["params"], "_t0": legacy_t0}}) if legacy_t0 not in (None, params.get("_t0")) else None
        full_fresh = big.exists() and bst.exists() and bst.read_text(encoding="utf-8") == fp_full
        if not full_fresh and old:
            full_fresh = _adopt(big, bst, fp_full, sha([old(spec), ch(template)]))
        if nosub:
            # idiom lines stay too: the big 成语 card (and its 重击) is picture; only their subtitle bar goes (nobar) (2026-12-15:
            # the 无字幕版 had lost every idiom card)
            keep = lambda x: bool(x and (x.get("who") or x.get("ask") or x.get("idiom")))  # noqa: E731
            bar = lambda x: x if (x.get("who") or x.get("ask")) else {**x, "nobar": True}  # noqa: E731
            spec = {**spec, "subtitle": bar(spec["subtitle"]) if keep(spec["subtitle"]) else None, "subtitles": [bar(x) for x in spec["subtitles"] if keep(x)]}
        if draft:
            spec = {**spec, "draft": True}
        fp = sha([spec, ch(template)]) if (draft or nosub) else fp_full
        clip, stamp = sdir / f"{s['id']}.mp4", sdir / f"{s['id']}.fp"
        fresh = clip.exists() and stamp.exists() and stamp.read_text(encoding="utf-8") == fp
        if not fresh and old and (draft or nosub):
            fresh = _adopt(clip, stamp, fp, sha([old(spec), ch(template)]))
        elif not fresh and old:
            fresh = full_fresh
        if restamp and clip.exists() and not fresh:
            stamp.write_text(fp, encoding="utf-8")
            fresh = True
        if draft and not fresh and full_fresh:
            # the full-size clip is current: shrink it instead of rendering again (seconds, not minutes)
            sdir.mkdir(parents=True, exist_ok=True)
            subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", str(big), "-vf", f"fps=15,scale={round(size[0] * DRAFT_W / max(size) / 2) * 2}:-2", "-c:v", "libx264",
                            "-crf", "23", "-preset", "veryfast", "-an", str(clip)], check=True)
            stamp.write_text(fp, encoding="utf-8")
            fresh = True
        s.update({"_spec": spec, "_full_spec": {k: v for k, v in spec.items() if k != "draft"}, "_fp": fp, "_fp_full": fp_full, "_fp_spec": fp_spec, "_clip": clip, "_stamp": stamp, "_fresh": fresh, "_full_fresh": full_fresh,
                  "_notes": notes, "_lint": pl, "_img": img, "_render_template": template,
                  "_todo": (not fresh) and (only is None or s["id"] in only) and not restamp})
    P.script, P.shots, P.timing, P.total, P.sfx_events, P.meta, P.draft = script, shots, timing, total, sfx_events, meta, draft
    P.ducks = ducks   # [(frame, depth)]: the music dips in the beat before each hit
    P.nosub = nosub
    return P


def walk_layers(layers):
    """Every layer of a layers shot, group children included."""
    for L in layers or []:
        yield L
        if L.get("type") == "group":
            yield from walk_layers(L.get("children"))


def layer_sources(spec):
    """(layer name, image path) for every picture a layers shot loads from studio/render/public/."""
    if spec.get("template") != "layers":
        return
    p = spec.get("params") or {}
    if isinstance(p.get("bg"), str) and not p["bg"].startswith("#"):
        yield "bg", p["bg"]
    for L in walk_layers(p.get("layers")):
        name = L.get("id", L.get("type"))
        mat, body, head = L.get("material") or {}, L.get("body") or {}, L.get("head") or {}
        for src in [L.get("src"), *(x.get("src") for x in L.get("states", [])), mat.get("src"), mat.get("mask"),
                    body.get("src") if isinstance(body, dict) else None, head.get("src") if isinstance(head, dict) else head,
                    *(L.get("heads") or {}).values(), *((L.get("hold") or {}).values() if L.get("type") == "puppet" else ())]:
            if isinstance(src, str) and src and not src.startswith(("http", "data:", "#")):
                yield name, src


# beat sync (project setting 对拍): how far a cut may move to land on a beat, and the shortest shot that leaves
BEAT_WINDOW = 0.25      # seconds, a cut inside a line
BEAT_PAUSE = 0.6        # seconds, the most a pause between lines grows so the next line starts on a beat (one beat at 100 bpm)
BEAT_MIN_SHOT = 15      # frames


# 跟词走 (2026-12-29): a time in a shot can be written as the moment a word is said, "@轰炸" or "@轰炸+0.3" (seconds
# after it; -0.2 before). Any string of that form anywhere in [params], [[overlays]] or [[sfx]] becomes the share of the
# shot (0..1) where it falls. Words come from the voice's word timings (voice.words_of).
WORD_AT = re.compile(r"^@(.+?)([+-]\d+(?:\.\d+)?)?$")


def _marks(tm, make=False):
    """[(char index in the line's text, frames after the line starts)] for each spoken word, or None."""
    if not tm.get("tts"):
        return None
    if "_marks" in tm and (tm["_marks"] is not None or not make):
        return tm["_marks"]
    ws = words_of(tm["tts"][0], tm["audio"], tm["tts"][1], tm["tts"][2]) if make else None
    if not make:
        import voice as _v
        wf = _v.words_path(tm["audio"])
        ws = __import__("json").loads(wf.read_text(encoding="utf-8")) if wf.exists() else None
    if not ws:
        tm["_marks"] = None
        return None
    raw = tm["line"]["text"]
    out, pos = [], 0
    for start, _len, w in ws:
        i = raw.find(w, pos)
        if i < 0:   # a word the 发音表 changed: keep the order, place it where we are
            i = pos
        else:
            pos = i + len(w)
        out.append((i, round(start * FPS)))
    tm["_marks"] = out
    return out


def _word_frame(word, s, timing, lines):
    """Episode frame where `word` is said in this shot's own line, else in another line heard during the shot."""
    own = [l for l in lines if l["id"] == s["line"]]
    rest = [l for l in lines if l["id"] != s["line"] and timing[l["id"]]["from"] < s["_from"] + s["_dur"]
            and timing[l["id"]]["to"] > s["_from"]]
    for l in own + rest:
        tm = timing[l["id"]]
        i = l["text"].find(word)
        if i < 0:
            continue
        mk = _marks(tm, make=True)
        if not mk:
            raise RuntimeError(f"镜头 {s['id']}：「@{word}」要逐词时间，但这句配音没有（{l['id']}）")
        k = max([m for m in mk if m[0] <= i] or [mk[0]], key=lambda m: m[0])
        return tm["from"] + k[1]
    raise RuntimeError(f"镜头 {s['id']}：「@{word}」在这个镜头听到的旁白里找不到")


def at_words(obj, s, timing, lines):
    """Every "@word[+secs]" string in obj -> the share of the shot where that word is said (rounded to 0.0001)."""
    if isinstance(obj, dict):
        return {k: at_words(v, s, timing, lines) for k, v in obj.items()}
    if isinstance(obj, list):
        return [at_words(v, s, timing, lines) for v in obj]
    if isinstance(obj, str) and obj.startswith("@"):
        m = WORD_AT.match(obj)
        if m:
            fr = _word_frame(m.group(1), s, timing, lines) + round(float(m.group(2) or 0) * FPS)
            return round((fr - s["_from"]) / max(1, s["_dur"]), 4)
    return obj

ASPECTS = {"16:9": (1920, 1080), "9:16": (1080, 1920)}
PORTRAIT_OK = {"layers", "nightmap"}   # templates drawn for any frame size; the others assume 1920x1080


def aspect_size(meta, proj):
    """(w, h) of the episode's frame: [defaults] / episode aspect = "16:9" (default) or "9:16"."""
    a = str(meta.get("aspect") or project.load(proj)["defaults"].get("aspect") or "16:9")
    if a not in ASPECTS:
        raise RuntimeError(f"aspect 只能是 {' / '.join(ASPECTS)}（现在是 {a}）")
    return ASPECTS[a]


def stage_art(obj, proj, used):
    """A project's own pictures live in projects/<p>/art/ (in the workspace, so they go with the project).
    Shots name them "art/…"; they are copied into studio/render/public/proj/<p>/art/ (when newer) and the
    path is rewritten. used collects (path, mtime) so a redrawn picture changes the shot's fingerprint."""
    if isinstance(obj, dict):
        return {k: stage_art(v, proj, used) for k, v in obj.items()}
    if isinstance(obj, list):
        return [stage_art(v, proj, used) for v in obj]
    if isinstance(obj, str) and obj.startswith("art/") and obj.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
        src = PROJECTS / proj / obj
        rel = f"proj/{proj}/{obj}"
        dst = PUBLIC / rel
        if src.is_file():
            if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dst)
            used.append((obj, int(src.stat().st_mtime)))
        return rel
    return obj


def missing_sources(shots):
    """[(shot id, layer, path)] of pictures that don't exist yet: rendering such a shot fails, so say so first.
    A project picture is named as the shot names it (art/…, in the project folder)."""
    def name(src):
        parts = src.split("/", 2)
        return parts[2] if src.startswith("proj/") and len(parts) == 3 else src
    return [(s["id"], n, name(src)) for s in shots for n, src in layer_sources(s["_spec"]) if not (PUBLIC / src).is_file()]


def render(P, ids=None, stills=False, on_line=None, on_proc=None, speed=None):
    """Render the given shots (default: every shot that is not current). on_line(str) receives renderer output."""
    todo = [s for s in P.shots if (s["id"] in ids if ids is not None else s["_todo"])]
    if on_line and not stills and ids is None:   # shots already current count toward the whole-episode progress (2026-12-14)
        on_line(f"REUSED {len(P.shots) - len(todo)} {len(P.shots)}\n")
    miss = missing_sources(todo)
    if miss:
        raise RuntimeError("这些镜头用的图片还不存在（art/ 开头的在项目的 art 文件夹里，其他的相对 studio/render/public/），先生成或放好素材，或者先不渲染这几镜：\n"
                           + "\n".join(f"  {i} · {n}：{src}" for i, n, src in miss[:20]) + ("\n  …" if len(miss) > 20 else ""))
    if stills:
        jobs = [{"id": s["id"], "out": str(P.out / "stills" / f"{s['id']}.png"), "spec": s["_spec"], "at": float(__import__("os").environ.get("STILL_AT", 0.65))} for s in todo]
    else:
        jobs = [{"id": s["id"], "out": str(s["_clip"]), "spec": s["_spec"], **({"scale": DRAFT_W / max(getattr(P, "size", (1920, 1080)))} if P.draft else {})} for s in todo]
    if not jobs:
        return []
    jf = P.out / f"_jobs{'-draft' if P.draft else '-nosub' if getattr(P, 'nosub', False) else ''}.json"
    jf.write_text(json.dumps(jobs, ensure_ascii=False), encoding="utf-8")
    cmd = [NODE, "scripts/render-shots.mjs", str(jf)] + (["--stills"] if stills else [])
    env = node_env(**render_env(speed))
    proc = subprocess.Popen(cmd, cwd=RENDER, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    if on_proc:
        on_proc(proc)
    by_id = {s["id"]: s for s in todo}
    for line in proc.stdout:
        m = re.match(r"\s*\[\d+/\d+\] (\S+) ", line)
        if m and not stills and m.group(1) in by_id:  # one shot finished: mark it done now, so an interrupted batch keeps it
            s = by_id[m.group(1)]
            s["_stamp"].write_text(s["_fp"], encoding="utf-8")
            s["_fresh"] = True
        (on_line or (lambda x: print(x, end="")))(line)
    if proc.wait() != 0:
        raise RuntimeError("渲染失败（详见日志）")
    if not stills:
        for s in todo:
            s["_stamp"].write_text(s["_fp"], encoding="utf-8")
            s["_fresh"] = True
    return [s["id"] for s in todo]


def seg_shots(P, seg):
    """The shots of one segment (by their line's segment), in order."""
    segof = {l["id"]: l.get("seg") for l in P.script.get("line", [])}
    return [s for s in P.shots if segof.get(s["line"]) == seg]


def progress_segments(P) -> list[dict]:
    """进度条: the episode's big segments in order, [{"name", "a", "b"}] in episode frames. The name is the segment title
    before its colon, without its number ("② 牧野：小邦周的逆袭" -> "牧野")."""
    titles, segof = P.script.get("segments", {}), {l["id"]: l.get("seg") for l in P.script.get("line", [])}
    starts = {}
    for s in P.shots:
        starts.setdefault(segof.get(s["line"]), s["_from"])
    segs = sorted(((k, f) for k, f in starts.items() if k is not None), key=lambda kv: kv[1])
    name = lambda t: re.split(r"[：:]", re.sub(r"^[\u2460-\u2473\d\s.、]+", "", str(t)))[0].strip()  # noqa: E731
    return [{"name": name(titles.get(k, k)), "a": 0 if i == 0 else f, "b": segs[i + 1][1] if i + 1 < len(segs) else P.total}
            for i, (k, f) in enumerate(segs)]


# the bar's look: the numbers of render/src/progress.tsx PB (keep both in step)
PB = {"h": 34, "font": 20, "line": 2, "track": (0, 0, 0, 51), "fill": (226, 170, 60, 217), "sep": (255, 255, 255, 191)}


def progress_layers(P, d, w, h):
    """The export's 进度条 as three pictures the width of the frame: the track, the fill (slid in from the left by ffmpeg)
    and the lines and names on top. Returns (track, fill, labels, bar height)."""
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    u = min(w, h) / 1080
    bh, fs, lw = round(PB["h"] * u), PB["font"] * u, max(1, round(PB["line"] * u))
    segs, total = progress_segments(P), max(1, P.total)
    d.mkdir(parents=True, exist_ok=True)
    out = [d / "_pb-track.png", d / "_pb-fill.png", d / "_pb-labels.png"]
    Image.new("RGBA", (w, bh), PB["track"]).save(out[0])
    Image.new("RGBA", (w, bh), PB["fill"]).save(out[1])
    lab = Image.new("RGBA", (w, bh), (0, 0, 0, 0))
    font = ImageFont.truetype(str(PUBLIC / "fonts" / "NotoSansSC.ttf"), round(fs))
    try:
        font.set_variation_by_axes([600])
    except (OSError, AttributeError):
        pass
    glow, top = Image.new("RGBA", (w, bh), (0, 0, 0, 0)), Image.new("RGBA", (w, bh), (0, 0, 0, 0))
    dg, dt = ImageDraw.Draw(glow), ImageDraw.Draw(top)
    for i, s in enumerate(segs):
        x0, x1 = s["a"] / total * w, s["b"] / total * w
        if i > 0:
            dt.rectangle([round(x0 - lw / 2), 0, round(x0 - lw / 2) + lw - 1, bh], fill=PB["sep"])
        if len(s["name"]) * fs * 1.05 + 12 * u <= x1 - x0:
            dg.text(((x0 + x1) / 2, bh / 2), s["name"], font=font, anchor="mm", fill=(0, 0, 0, 180))
            dt.text(((x0 + x1) / 2, bh / 2), s["name"], font=font, anchor="mm", fill=(255, 255, 255, 255))
    lab = Image.alpha_composite(glow.filter(ImageFilter.GaussianBlur(3 * u)), top)
    lab.save(out[2])
    return (*out, bh)


def _video_size(f):
    m = re.search(r"Video:.*?(\d{2,5})x(\d{2,5})", subprocess.run([FFMPEG, "-i", str(f)], capture_output=True, text=True).stderr)
    return (int(m.group(1)), int(m.group(2))) if m else (1920, 1080)


INTRO_FRAMES = 15   # the episode cover (cover/h.*) is held this long at the start of every export (episode or segment)


def cover_image(P):
    """The episode's horizontal cover, if one was uploaded (cover/h.jpg / h.png …; a language version: cover/h-en.jpg …)."""
    v = getattr(P, "version", None)
    return next(iter(sorted((P.dir / "cover").glob(f"h-{v}.*" if v else "h.*"))), None)


def seg_cover_image(P, seg):
    """A segment export opens on its own 抖音 cover (the big one with the segment's number: cover/seg/<seg>-dh.jpg, made by
    the cover editor; user 2026-12-17). None for a language version or when it was not made: the episode's cover then."""
    if getattr(P, "version", None):
        return None
    return next(iter(sorted((P.dir / "cover" / "seg").glob(f"{seg}-dh.*"))), None)


def make_intro(img, out, w=1920, h=1080):
    """A 15-frame clip of the cover, encoded like the Remotion clips (h264 High, yuv420p, 30 fps, bt709) so it can be
    stream-copied in front of them."""
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-loop", "1", "-framerate", str(FPS), "-i", str(img), "-frames:v", str(INTRO_FRAMES),
                    "-vf", f"scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p",
                    "-c:v", "libx264", "-profile:v", "high", "-crf", "18", "-color_primaries", "bt709", "-colorspace", "bt709",
                    "-color_trc", "iec61966-2-1", "-video_track_timescale", "90000", "-r", str(FPS), str(out)], check=True)
    return out


LUFS, TRUE_PEAK = -14.0, -1.5      # loudness target of the exported episode (what video sites normalise to)


def _loudness(f, chain="", peak=False):
    """Integrated loudness (LUFS) of an audio file after an optional filter chain, and with peak=True its true peak (dBTP;
    else None). ebur128 measures the same as loudnorm's input_i at ~1/15 the time (loudnorm took 42 s a pass on a 26-minute
    episode, which made the preview's sound slow to follow an edit)."""
    r = subprocess.run([FFMPEG, "-hide_banner", "-nostats", "-i", str(f), "-vn", "-af", chain + "ebur128=framelog=quiet" + (":peak=true" if peak else ""),
                        "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace")
    e = r.stderr[r.stderr.rindex("Summary:"):]
    i = float(re.search(r"I:\s+(-?[\d.]+|-inf) LUFS", e).group(1))
    tp = float(re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", e).group(1)) if peak else None
    return i, tp


def louder(mix, audio):
    """Bring the mix to LUFS with a plain gain plus a peak limiter, then encode AAC.
    One-pass loudnorm undershoots (-16.8 instead of -14 on ep01) and two-pass linear loudnorm gives up when the peaks
    are already near the ceiling, so: measure, set the gain, limit the few peaks that go over, measure again (a few rounds
    on the lossless mix; the limiter leaves room for the overshoot AAC adds)."""
    chain = lambda g: f"volume={g:.2f}dB,alimiter=limit=0.7:attack=2:release=50:level=false,"
    i0, _ = _loudness(mix)
    g = 0.0
    if i0 > -70:                                    # silence stays silence
        g = LUFS - i0
        for _ in range(6):
            i, _tp = _loudness(mix, chain(g))
            if abs(LUFS - i) <= 0.2:
                break
            g += (LUFS - i) * 1.4
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", str(mix), "-af", chain(g).rstrip(","), "-ar", "48000", "-c:a", "aac", "-b:a", "192k", str(audio)], check=True)
    i, tp = _loudness(audio, peak=True)
    print(f"响度 {i0:.1f} → {i:.1f} LUFS（目标 {LUFS:.0f}），峰值 {tp:.1f} dBTP")


SR = 48000   # the mix's sample rate


SEG_FADE = 1.5   # seconds: how long the music fades at the end of an exported segment (as at the end of the episode)


def missing_in(P, seg=None):
    """The lines without a picture that keep this export (the episode, or one segment) from being finished."""
    segof = {l["id"]: l.get("seg") for l in P.script.get("line", [])}
    return [i for i in P.missing_lines if not seg or segof.get(i) == seg]


def mix_events(P, t0, t1, pre):
    """Everything that sounds in frames [t0, t1) of the export: narration, sound effects and music pieces, as plain data
    (seconds; pre = cover frames in front: narration and sfx start after the cover, the first music piece under it).
    The one description both the export and the preview's sound are mixed from (mix_audio), and their fingerprint."""
    ev = []
    for lid, tm in P.timing.items():
        if tm["audio"] and t0 <= tm["from"] < t1:
            ev.append({"file": str(tm["audio"]), "at": (tm["from"] - t0 + pre) / FPS, "vol": 1.0})
    for name, fr, vol in P.sfx_events:
        if t0 <= fr < t1:
            ev.append({"file": str(PUBLIC / "sfx" / f"{name}.wav"), "at": (fr - t0 + pre) / FPS, "vol": float(vol)})
    # music: the first clip of the export also plays under the cover (it starts that much earlier in its track)
    for c, (fi, fo) in zip(P.music, music_fades(P.music, P.total)):
        a, b = max(c["_from"], t0), min(c["_to"], t1)
        if a >= b or c["muted"]:
            continue
        ss = c["in"] + (a - c["_from"]) / FPS
        delay = (a - t0 + pre) / FPS
        under = pre / FPS if a == t0 and pre else 0
        ss, delay = ss - under, delay - under
        d = (b - a) / FPS + under
        ev.append({"file": str(c["path"]), "at": delay, "music": True, "vol": float(c["gain"]), "ss": ss, "d": d,
                   # a segment cut out of a clip has no cross-fade at its edges; the music goes out softly at its end
                   "fi": fi if a == c["_from"] else 0.05, "fo": fo if b == c["_to"] else min(d / 2, SEG_FADE),
                   # 重击: a dip in the 0.2 s before each hit, back up over 0.15 s after it (times in this piece's clock)
                   "dips": [[(fr - a) / FPS + under, dep] for fr, dep in getattr(P, "ducks", []) if a <= fr < b]})
    return ev, (t1 - t0 + pre) / FPS


def _pcm(f, music):
    """A sound file decoded once to 48 kHz 16-bit (music stereo, voice and sfx mono), cached by path, size and time."""
    import hashlib
    import numpy as np
    from paths import CACHE
    st = Path(f).stat()
    ch = 2 if music else 1
    key = hashlib.sha1(f"{f}|{st.st_size}|{int(st.st_mtime)}|{ch}".encode()).hexdigest()[:20]
    c = CACHE / "pcm" / f"{key}.s16"
    if not c.exists():
        c.parent.mkdir(parents=True, exist_ok=True)
        tmp = c.with_suffix(f".{os.getpid()}-{__import__('threading').get_ident()}.tmp")
        subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", str(f), "-vn", "-ac", str(ch), "-ar", str(SR), "-f", "s16le", str(tmp)], check=True)
        tmp.replace(c)
    a = np.fromfile(c, dtype=np.int16)
    return a.reshape(-1, ch) if music else a


def _wav_f32(path, frames):
    """A WAV header for 32-bit float stereo at SR."""
    import struct
    n = frames * 8
    return struct.pack("<4sI4s4sIHHIIHH4sI", b"RIFF", 36 + n, b"WAVE", b"fmt ", 16, 3, 2, SR, SR * 8, 8, 32, b"data", n)


def mix_audio(P, t0, t1, pre, audio):
    """Mix [t0, t1) (mix_events) and bring it to LUFS with the limiter (louder) -> audio (.m4a): the export's sound, and
    the preview's (preview_audio). Each source is decoded once (_pcm) and added at its place, a minute at a time: the old
    single ffmpeg amix of ~700 delayed inputs took 15+ minutes for a 26-minute episode."""
    import numpy as np
    from concurrent.futures import ThreadPoolExecutor
    ev, dur = mix_events(P, t0, t1, pre)
    uniq = list(dict.fromkeys((e["file"], bool(e.get("music"))) for e in ev))   # (a sound effect is used many times)
    with ThreadPoolExecutor(2) as ex:
        got = dict(zip(uniq, ex.map(lambda u: _pcm(*u), uniq)))
    pcm = [got[(e["file"], bool(e.get("music")))] for e in ev]
    N = round(dur * SR)
    for e, x in zip(ev, pcm):
        e["s0"] = round(e["at"] * SR)
        e["n"] = round(e["d"] * SR) if e.get("music") else len(x)
    mix = audio.with_name(f"_mix-{audio.stem}.wav")
    CH = SR * 60
    with open(mix, "wb") as out:
        out.write(_wav_f32(mix, N))
        for c0 in range(0, N, CH):
            c1 = min(N, c0 + CH)
            buf = np.zeros((c1 - c0, 2), dtype=np.float32)
            for e, x in zip(ev, pcm):
                a, b = max(c0, e["s0"]), min(c1, e["s0"] + e["n"])
                if a >= b:
                    continue
                k = np.arange(a - e["s0"], b - e["s0"])          # sample index within this event
                if not e.get("music"):
                    v = x[k].astype(np.float32) * (e["vol"] / 32768)
                    buf[a - c0:b - c0] += v[:, None]
                    continue
                L = len(x)
                if not L:
                    continue
                idx = (round(e["ss"] * SR) + k) % L    # the track loops (ffmpeg -stream_loop -1 before)
                t = k / SR
                g = np.full(len(k), e["vol"], dtype=np.float64)
                if e["fi"] > 0:
                    g *= np.clip(t / e["fi"], 0, 1)
                if e["fo"] > 0:
                    g *= np.clip((e["d"] - t) / e["fo"], 0, 1)
                for th, dep in e["dips"]:
                    g *= 1 - dep * np.clip((t - (th - 0.2)) / 0.06, 0, 1) * np.clip((th + 0.15 - t) / 0.15, 0, 1)
                buf[a - c0:b - c0] += x[idx].astype(np.float32) * (g / 32768).astype(np.float32)[:, None]
            out.write(buf.astype("<f4").tobytes())
    louder(mix, audio)
    mix.unlink(missing_ok=True)
    return audio


def export_pre(P):
    """Frames of cover the whole-episode export starts with (its narration and sfx start that much later)."""
    return INTRO_FRAMES if cover_image(P) else 0


def preview_audio_key(P):
    """Fingerprint of the whole-episode export's sound (mix_events + every input file's size and time): when it is
    unchanged the preview can play the exported sound as it is (2026-12-14, 用户：预览听到的就是导出的)."""
    import hashlib
    pre = export_pre(P)
    ev, dur = mix_events(P, 0, P.total, pre)
    st = []
    for f in dict.fromkeys(e["file"] for e in ev):
        try:
            t = Path(f).stat()
            st.append([f, t.st_size, int(t.st_mtime)])
        except OSError:
            st.append([f, None])
    h = hashlib.sha1(json.dumps([ev, dur, st, LUFS, TRUE_PEAK, "np1"], ensure_ascii=False, default=str).encode()).hexdigest()[:16]
    return h, pre


def preview_audio(P, key=None):
    """The export's sound for the preview: cache/<p>/<e>/preview-audio/<key>.m4a (same mix, loudness and limiter as
    assemble; starts with the cover's `pre` frames, the player skips them). Returns (path, pre)."""
    key, pre = (key, export_pre(P)) if key else preview_audio_key(P)
    d = P.out / "preview-audio"
    f = d / f"{key}.m4a"
    if not f.exists():
        d.mkdir(parents=True, exist_ok=True)
        tmp = d / f"_tmp-{key}.m4a"
        mix_audio(P, 0, P.total, pre, tmp)
        tmp.replace(f)
        # keep the newest few (undo flips back and forth)
        olds = sorted((x for x in d.glob("*.m4a") if not x.name.startswith("_")), key=lambda x: x.stat().st_mtime)
        for old in olds[:-4]:
            old.unlink(missing_ok=True)
    return f, pre


def assemble(P, seg=None):
    """Concatenate every clip and mix narration, sound effects and music. Returns the output path or None.
    seg: only that segment -> its own file in exports/<p>/<e>/, named by names.py (its own narration, sfx and the music from that point)."""
    shots, out = (seg_shots(P, seg) if seg else P.shots), P.out
    if not shots or missing_in(P, seg) or any(not s["_clip"].exists() for s in shots):
        return None
    t0, t1 = (shots[0]["_from"], shots[-1]["_from"] + shots[-1]["_dur"]) if seg else (0, P.total)
    tag = ("-draft" if P.draft else "-nosub" if getattr(P, "nosub", False) else "") + (f"-seg{seg}" if seg else "")
    cov = ((seg and seg_cover_image(P, seg)) or cover_image(P)) if not P.draft else None
    intro = make_intro(cov, out / "_intro.mp4", *getattr(P, "size", (1920, 1080))) if cov else None
    pre = INTRO_FRAMES if intro else 0          # narration and sfx start after the cover; the music starts under it
    lst = out / f"_concat{tag}.txt"
    q = lambda f: "file '" + Path(f).as_posix().replace("'", "'\\''") + "'\n"
    lst.write_text((q(intro) if intro else "") + "".join(q(s["_clip"]) for s in shots), encoding="utf-8")
    video = out / f"video{tag}.mp4"
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(video)], check=True)
    audio = out / f"audio{tag}.m4a"
    mix_audio(P, t0, t1, pre, audio)
    if P.draft:
        final = out / "ep-draft.mp4"
    else:
        episode_export(P.proj, P.ep).mkdir(parents=True, exist_ok=True)
        fkey = names.key(seg, getattr(P, "version", None), getattr(P, "nosub", False))
        final = episode_export(P.proj, P.ep) / names.video_name(P.proj, P.ep, fkey)
    if P.meta.get("progress_bar") and not seg and not getattr(P, "nosub", False):
        # 进度条 (系列设置): laid over the whole episode after the cover; the picture is encoded once more for it.
        # Only the subtitled version: the 无字幕版 (YouTube) never gets it (user 2026-12-16; YouTube has its own bar and chapters)
        w, h = _video_size(video)
        track, fill, labels, bh = progress_layers(P, out, w, h)
        a, dur = pre / FPS, max(1, P.total) / FPS
        en = f"enable='gte(t,{a:.4f})'"
        fc = (f"[0:v][2:v]overlay=0:{h - bh}:shortest=1:{en}[a];"
              f"[a][3:v]overlay=x='-{w}+{w}*min(1,max(0,(t-{a:.4f})/{dur:.4f}))':y={h - bh}:eval=frame:shortest=1:{en}[b];"
              f"[b][4:v]overlay=0:{h - bh}:shortest=1:{en},format=yuv420p[v]")
        pics = [x for p in (track, fill, labels) for x in ("-loop", "1", "-framerate", str(FPS), "-i", str(p))]
        subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", str(video), "-i", str(audio), *pics, "-filter_complex", fc,
                        "-map", "[v]", "-map", "1:a", "-c:v", "libx264", "-profile:v", "high", "-preset", "veryfast", "-crf", "18",
                        "-color_primaries", "bt709", "-colorspace", "bt709", "-color_trc", "iec61966-2-1", "-r", str(FPS),
                        "-c:a", "copy", "-shortest", str(final)], check=True)
    else:
        subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", str(video), "-i", str(audio), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "copy", "-shortest", str(final)], check=True)
    if not P.draft:   # how many cover frames this file starts with: the .srt files shift by it
        names.record(P.proj, P.ep, fkey, final, pre)
    return final


def main():
    args = sys.argv[1:]
    proj, epname = parse_episode(args[0])
    only = set(args[args.index("--only") + 1].split(",")) if "--only" in args else None
    stills = "--stills" in args
    draft = "--draft" in args
    restamp = "--restamp" in args
    seg = args[args.index("--seg") + 1] if "--seg" in args else None
    version = args[args.index("--version") + 1] if "--version" in args else None
    P = plan(proj, epname, draft=draft, allow_gen="--no-image" not in args, restamp=restamp, only=only, nosub="--no-subs" in args and not draft,
             version=version)
    if version and (P.version_missing_lines or P.version_missing_text):
        print(f"⚠ {version} 版：{len(P.version_missing_lines)} 句没有译文，{len(P.version_missing_text)} 条画面文字不在对照表 screen.{version}.toml 里")
    if miss := missing_in(P, seg):
        if not stills:  # a stills check of some shots doesn't need the whole episode covered
            sys.exit(f"✘ 这些旁白没有镜头：{', '.join(miss)}")
        print(f"⚠ {len(miss)} 句旁白还没有镜头（出静帧不受影响）")
    st = P.script.get("style", {})
    print(f"{'镜头':<8}{'时长':<7}{'模板':<22}{'画面':<8}{'提示词':<11}{'渲染':<8}备注")
    for s in P.shots:
        tpl = s["_render_template"] + ("" if s["_render_template"] == s["template"] else f"（原 {s['template']}）")
        pic = "AI图" if s["_img"] else ("—" if not s.get("image") or s["image"].get("use") == "none" else "待生成")
        state = "重渲" if s["_todo"] else ("缓存" if s["_fresh"] else "跳过（--only）")
        print(f"{s['id']:<9}{s['_dur'] / FPS:4.1f}s   {tpl:<22}{pic:<8}{s['_lint']:<13}{state:<9}{'；'.join(s['_notes'])}")
    weak = [s["id"] for s in P.shots if s["_lint"].startswith("⚠")]
    if weak:
        print(f"⚠ 提示词偏短或信息点不足（要求 ≥{st.get('min_chars', 200)} 字、≥{st.get('min_points', 5)} 个信息点）：{'、'.join(weak)}")
    if restamp:
        print("✔ 已把现有镜头标记为最新（没有渲染）")
        return
    still_ids = [s["id"] for s in P.shots if only is None or s["id"] in only]
    if seg and not stills:
        mine = {s["id"] for s in seg_shots(P, seg)}
        if not mine:
            sys.exit(f"✘ 没有第 {seg} 段")
        for s in P.shots:
            s["_todo"] = s["_todo"] and s["id"] in mine
    n = len([s for s in P.shots if s["_todo"]]) if not stills else len(still_ids)
    if n:
        print(f"\n渲染 {n} 个{'静帧' if stills else '镜头'}…")
    render(P, ids=still_ids if stills else None, stills=stills)
    if stills:
        print(f"✔ 静帧 → {P.out / 'stills'}")
        return
    final = assemble(P, seg=seg)
    if not final:
        print("（有镜头还没渲染过，跳过拼接）")
        return
    print(f"✔ {final}  {P.total / FPS:.1f} 秒，{len(P.shots)} 个镜头（本次重渲 {n} 个）")


if __name__ == "__main__":
    main()
