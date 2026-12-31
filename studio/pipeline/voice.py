"""Narration (edge-tts), synthesised sound effects, and staging library images for Remotion."""
import asyncio
import re
import subprocess

from paths import FFMPEG, PUBLIC

import edge_tts  # noqa: E402  (installed in .venv)

FPS = 30
LINE_GAP, SEG_GAP, TAIL = 0.25, 0.6, 2.0

# Simple synthesised sound effects (no third-party audio needed).
SFX = {
    "boom": "aevalsrc='0.9*sin(2*PI*48*t)*exp(-3.5*t)+0.3*sin(2*PI*96*t)*exp(-6*t)':d=1.4",
    "whoosh": "anoisesrc=d=0.55:c=pink:a=0.6,highpass=f=500,lowpass=f=3500,afade=t=in:d=0.25,afade=t=out:st=0.25:d=0.3",
    "pop": "aevalsrc='0.6*sin(2*PI*(500+1800*t)*t)*exp(-28*t)':d=0.22",
    "scratch": "anoisesrc=d=0.5:c=white:a=0.7,bandpass=f=1800:width_type=h:w=1400,tremolo=f=22:d=0.9,afade=t=out:st=0.3:d=0.2",
    "clang": "aevalsrc='0.35*sin(2*PI*523*t)*exp(-3*t)+0.25*sin(2*PI*1287*t)*exp(-4*t)+0.2*sin(2*PI*2143*t)*exp(-6*t)':d=1.6",
    "ding": "aevalsrc='0.4*sin(2*PI*1320*t)*exp(-5*t)+0.15*sin(2*PI*2640*t)*exp(-8*t)':d=1.0",
    "tick": "aevalsrc='0.5*sin(2*PI*2200*t)*exp(-90*t)':d=0.08",
    # 重击 (fx/hit.tsx): a falling low thump with a short crack on top; build.py adds them to every hit by itself
    "slam": "aevalsrc='0.75*sin(2*PI*(32+70*exp(-16*t))*t)*exp(-3.2*t)+0.35*sin(2*PI*58*t)*exp(-8*t)+0.3*(2*random(0)-1)*exp(-35*t)':d=1.8,lowpass=f=4000,volume=0.7",
    "slam_soft": "aevalsrc='0.6*sin(2*PI*(48+55*exp(-20*t))*t)*exp(-6*t)+0.18*(2*random(0)-1)*exp(-45*t)':d=0.9,lowpass=f=3000",
    # 2026-12-14 重特效（各有各的声音，不全是刀声）
    "thud": "aevalsrc='0.9*sin(2*PI*(52+40*exp(-30*t))*t)*exp(-7*t)+0.25*(2*random(0)-1)*exp(-60*t)':d=1.2,lowpass=f=1200",       # 沉闷的咚：红字砸下
    "wind": "anoisesrc=d=1.8:c=pink:a=0.5,bandpass=f=700:width_type=h:w=900,tremolo=f=0.8:d=0.6,afade=t=in:d=0.5,afade=t=out:st=1.0:d=0.8",  # 风声：烛火吹灭
    "thunder": "aevalsrc='0.95*(2*random(0)-1)*(exp(-22*t)+0.55*exp(-1.3*t)*(0.65+0.35*sin(2*PI*2.3*t)))':d=3.0,lowpass=f=900",   # 炸雷
    "arrow": "aevalsrc='0.35*sin(2*PI*(2600-1500*t)*t)*min(1,t*8)*exp(-2*t)+0.25*(2*random(0)-1)*min(1,t*6)*exp(-3*t)':d=0.6,highpass=f=900",  # 破空箭声
    "thunk": "aevalsrc='0.8*sin(2*PI*(170+260*exp(-45*t))*t)*exp(-13*t)+0.35*(2*random(0)-1)*exp(-80*t)':d=0.5,lowpass=f=3000",   # 中箭
    "fire": "anoisesrc=d=2.6:c=brown:a=0.9,lowpass=f=1100,tremolo=f=6:d=0.35,afade=t=in:d=0.35,afade=t=out:st=1.6:d=1.0",       # 轰燃
    "crackle": "aevalsrc='0.9*(2*random(0)-1)*gt(random(1),0.9985)':d=2.0,highpass=f=1500,afade=t=out:st=1.2:d=0.8",             # 噼啪
    "crash": "aevalsrc='0.7*(2*random(0)-1)*exp(-9*t)+0.6*sin(2*PI*(70+60*exp(-25*t))*t)*exp(-8*t)':d=1.3,bandpass=f=1500:width_type=h:w=2600",  # 木门碎裂
    "rumble": "anoisesrc=d=3.0:c=brown:a=1.0,lowpass=f=260,afade=t=in:d=0.15,afade=t=out:st=1.4:d=1.6,volume=1.6",              # 城墙崩塌
    # 2026-12-31 a charge: one stroke of a war drum; two seconds of galloping horses (three beats to a stride)
    "drum": "aevalsrc='0.95*sin(2*PI*(62+46*exp(-26*t))*t)*exp(-4.2*t)+0.3*sin(2*PI*131*t)*exp(-9*t)+0.22*(2*random(0)-1)*exp(-70*t)':d=1.2,lowpass=f=1800",
    "gallop": "aevalsrc='(0.6*sin(2*PI*88*t)+0.5*(2*random(0)-1))*(exp(-38*mod(t,0.42))+0.8*gte(mod(t,0.42),0.11)*exp(-38*(mod(t,0.42)-0.11))+0.9*gte(mod(t,0.42),0.21)*exp(-34*(mod(t,0.42)-0.21)))+0.3*(2*random(1)-1)*(0.5+0.5*sin(2*PI*7.3*t))*0.4':d=2.2,lowpass=f=900,afade=t=in:d=0.1,afade=t=out:st=1.6:d=0.6",
    "tear": "anoisesrc=d=0.9:c=white:a=0.6,bandpass=f=3200:width_type=h:w=2500,tremolo=f=38:d=0.8,afade=t=in:d=0.05,afade=t=out:st=0.6:d=0.3",  # 撕纸
}


_DUR: dict = {}  # (path, size, mtime) -> seconds. Voice files never change under the same name, so asking ffmpeg
                 # once per file is enough; a status refresh used to spend ~6 s re-probing all ~300 clips (2026-12-09).


def duration(path):
    st = path.stat() if hasattr(path, "stat") else None
    key = (str(path), st.st_size, st.st_mtime_ns) if st else None
    if key and key in _DUR:
        return _DUR[key]
    r = subprocess.run([FFMPEG, "-i", str(path)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", r.stderr)
    d = int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3])
    if key:
        _DUR[key] = d
    return d


def make_sfx():
    out = PUBLIC / "sfx"
    out.mkdir(parents=True, exist_ok=True)
    for name, src in SFX.items():
        f = out / f"{name}.wav"
        if not f.exists():
            subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-f", "lavfi", "-i", src, "-ar", "44100", "-ac", "1", str(f)], check=True)


# voices the free service often drops (2026-12-10: en-US-AndrewNeural failed 4 calls in 6) -> the same voice's reliable edition
VOICE_ALIAS = {"en-US-AndrewNeural": "en-US-AndrewMultilingualNeural"}


def words_path(path):
    return path.with_suffix(".words.json")


def _save_words(meta, out):
    """edge-tts boundary lines (one JSON per line, offsets in 100 ns) -> [[start s, length s, word], ...]."""
    import json
    ws = []
    for row in meta.read_text(encoding="utf-8").splitlines():
        if row.strip():
            m = json.loads(row)
            if m.get("type") == "WordBoundary":
                ws.append([round(m["offset"] / 1e7, 3), round(m["duration"] / 1e7, 3), m["text"]])
    out.write_text(json.dumps(ws, ensure_ascii=False), encoding="utf-8")
    meta.unlink(missing_ok=True)


def words_of(text, path, voice, rate, make=True):
    """When each word of a voiced line is said: [[start s, length s, word], ...]. A line voiced before word timings
    were kept is voiced again once (make=True), so the words and the audio match; None if there are none."""
    import json
    wf = words_path(path)
    if not wf.exists() and make:
        path.unlink(missing_ok=True)
        tts(text, path, voice, rate)
    return json.loads(wf.read_text(encoding="utf-8")) if wf.exists() else None


def tts(text, path, voice, rate, tries=6):
    """Synthesise once; the file name carries a hash of text+voice+rate, so edits re-voice only what changed.
    The free service sometimes closes the connection before any audio: wait a little and try again."""
    import time
    path.parent.mkdir(parents=True, exist_ok=True)
    voice = VOICE_ALIAS.get(voice, voice)
    for k in range(tries):
        if path.exists() and path.stat().st_size > 0:
            break
        try:
            # word timings come with the audio (逐词时间, 2026-12-29): <name>.words.json, see words_of
            meta = path.with_suffix(".meta.tmp")
            asyncio.run(edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary").save(str(path), str(meta)))
            _save_words(meta, words_path(path))
        except Exception:  # noqa: BLE001  (edge_tts raises several kinds of connection errors)
            path.unlink(missing_ok=True)
            if k == tries - 1:
                raise
            time.sleep(min(30, 2 * 2 ** k))
    return duration(path)
