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
            asyncio.run(edge_tts.Communicate(text, voice, rate=rate).save(str(path)))
        except Exception:  # noqa: BLE001  (edge_tts raises several kinds of connection errors)
            path.unlink(missing_ok=True)
            if k == tries - 1:
                raise
            time.sleep(min(30, 2 * 2 ** k))
    return duration(path)
