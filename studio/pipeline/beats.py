"""Beat maps for background music: where the beats, heavy hits and strong onsets of a track are.

A beat map sits next to its track as <name>.beats.json (bgm/x.mp3 -> bgm/x.beats.json):
    {"version": 1, "source": "generator" | "analysis", "duration": 187.23, "bpm": 112.8,
     "beats": [...], "heavy": [...], "accents": [...]}          (seconds from the start of the track)
- beats:   every beat. A cut snaps to these.
- heavy:   the heavy hits (beats 1 and 3 of a bar). A cut prefers them; the camera gives a small push on them.
- accents: strong onsets, beats or not. Keywords pulse and overlays land on them.
The music loops under the episode, so the map repeats every `duration` seconds.

Our own tracks write their map when they are generated (exact). Any other track is analysed here once and the map
is saved beside it: onsets from spectral flux, tempo from the onset autocorrelation, beats by dynamic programming
(the same family of method as librosa's beat tracker, in numpy only, so the studio needs no extra package).
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np

VERSION = 1
SR = 22050
HOP = 256            # ~11.6 ms per onset frame
NFFT = 2048


def sidecar(audio: Path) -> Path:
    return audio.with_name(audio.stem + ".beats.json")


def load(audio: Path, analyse: bool = True) -> dict | None:
    """The track's beat map: its sidecar if there is one, else (analyse=True) analysed now and saved beside it."""
    audio = Path(audio)
    side = sidecar(audio)
    if side.is_file():
        try:
            bm = json.loads(side.read_text(encoding="utf-8"))
            if bm.get("version") == VERSION and bm.get("beats"):
                return bm
        except (OSError, ValueError):
            pass
    if not analyse or not audio.is_file():
        return None
    bm = analyse_file(audio)
    try:
        side.write_text(json.dumps(bm, ensure_ascii=False), encoding="utf-8")
    except OSError:
        pass   # read-only media: use it this time, analyse again next time
    return bm


# ---------- analysis ----------

def _decode(audio: Path) -> np.ndarray:
    from paths import FFMPEG
    r = subprocess.run([FFMPEG, "-v", "error", "-i", str(audio), "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"],
                       capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype=np.float32).astype(np.float64)


def _flux(x: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Onset strength per frame (log-magnitude spectral flux, all bands) and the same below 150 Hz (the kick)."""
    n = 1 + max(0, len(x) - NFFT) // HOP
    win = np.hanning(NFFT)
    idx = np.arange(NFFT)[None, :] + HOP * np.arange(n)[:, None]
    frames = np.pad(x, (0, NFFT))[idx] * win
    mag = np.log1p(100 * np.abs(np.fft.rfft(frames, axis=1)))
    d = np.maximum(0, np.diff(mag, axis=0, prepend=mag[:1]))
    f = np.fft.rfftfreq(NFFT, 1 / SR)
    full, low = d.mean(1), d[:, f < 150].mean(1)
    for a in (full, low):   # remove the slow trend so loud passages don't swamp quiet ones
        k = int(1.5 * SR / HOP)
        a -= np.convolve(a, np.ones(k) / k, mode="same")
        np.maximum(a, 0, out=a)
    return full, low


def _tempo(env: np.ndarray) -> float:
    """Beat period in frames: the autocorrelation peak, weighted towards ~110 BPM (log-normal prior)."""
    fps = SR / HOP
    ac = np.correlate(env, env, mode="full")[len(env) - 1:]
    lags = np.arange(len(ac))
    bpm = np.where(lags > 0, 60 * fps / np.maximum(lags, 1), 0)
    ok = (bpm >= 60) & (bpm <= 190)
    w = np.exp(-0.5 * (np.log2(np.maximum(bpm, 1) / 110) / 0.9) ** 2)
    score = np.where(ok, ac * w, -np.inf)
    lag = int(np.argmax(score))
    # refine to a fractional lag (parabola through the peak)
    if 1 <= lag < len(ac) - 1:
        a, b, c = ac[lag - 1], ac[lag], ac[lag + 1]
        den = a - 2 * b + c
        lag = lag + (0.5 * (a - c) / den if den else 0)
    return float(lag)


def _interp(a: np.ndarray, pos: np.ndarray) -> np.ndarray:
    return np.interp(pos, np.arange(len(a)), a, left=0, right=0)


def _grid(env: np.ndarray, period: float) -> tuple[float, float]:
    """(period, phase) in frames of the steady beat grid that sits best on env. Background music keeps one tempo, so a
    single grid is more reliable than beat-by-beat tracking (which drifts onto the off-beats of a busy accompaniment)."""
    n = len(env)
    best = (-1.0, period, 0.0)
    for per in period * (1 + np.linspace(-0.004, 0.004, 33)):
        k = np.arange(int(n / per) + 1)
        for ph in np.arange(0, per, 0.25):
            v = float(_interp(env, ph + k * per).sum())
            if v > best[0]:
                best = (v, per, ph)
    return best[1], best[2]


def analyse(x: np.ndarray, sr: int = SR) -> dict:
    if sr != SR:
        raise ValueError("resample to 22050 Hz first")
    full, low = _flux(x)
    # beats are found on the full flux plus extra weight on the kick: syncopated accents (3+3+2 toms, off-beat
    # stabs) are strong in the full band but would pull the beat grid off the beat
    env = full / (full.std() + 1e-9) + 1.5 * low / (low.std() + 1e-9)
    period = _tempo(full)   # tempo from the full band (the kick-weighted signal can lock onto 3+3+2 = 1.5 beats)
    per, ph = _grid(env, period)
    grid = ph + per * np.arange(int((len(env) - 1 - ph) / per) + 1)
    # each beat moves to the onset peak within ±2 frames (~23 ms) when there is one: the grid's own rounding stays small
    beat_f = np.array([g - 2 + int(np.argmax(env[max(0, int(round(g)) - 2): int(round(g)) + 3])) if 2 <= g < len(env) - 3 else round(g)
                       for g in grid], dtype=float)
    fps = SR / HOP
    c0 = NFFT / 2 / SR          # a frame's time is its centre, not its start
    beats = beat_f / fps + c0
    period = per
    # which beats are heavy: of the four positions in a bar, the two (1 and 3) whose kick (low band) is strongest
    lowb = np.array([low[max(0, int(b) - 2): int(b) + 3].max() for b in beat_f]) if len(beat_f) else np.array([])
    heavy = []
    if len(beats) >= 8:
        ph = max((0, 1), key=lambda p: lowb[p::2].mean())   # beats 1 and 3 every other beat: the stronger kick wins
        # and only where the kick is really there (an intro or a break without drums has no heavy hits)
        strong = lowb[ph::2]
        thr = 0.5 * float(np.percentile(strong, 75)) if len(strong) else 0
        heavy = [float(beats[i]) for i in range(ph, len(beats), 2) if lowb[i] >= thr]
    # accents: onset peaks in the top quarter of strength, at least 120 ms apart
    pk = [i for i in range(1, len(full) - 1) if full[i] > full[i - 1] and full[i] >= full[i + 1]]
    thr = np.percentile(full[pk], 75) if pk else 0
    acc, last = [], -1e9
    for i in sorted(pk, key=lambda i: -full[i]):
        if full[i] < thr:
            break
        acc.append(i)
    acc.sort()
    accents = []
    for i in acc:
        if i / fps - last >= 0.12:
            accents.append(round(i / fps + c0, 3))
            last = i / fps
    return {"version": VERSION, "source": "analysis", "duration": round(len(x) / SR, 3), "bpm": round(60 * fps / period, 2),
            "beats": [round(float(b), 3) for b in beats], "heavy": [round(h, 3) for h in heavy], "accents": accents}


def analyse_file(audio: Path) -> dict:
    return analyse(_decode(Path(audio)))


# ---------- using a map on the episode timeline ----------

def times(bm: dict, kind: str, t0: float, t1: float) -> list[float]:
    """Episode times (seconds) of one kind of event in [t0, t1): the map repeated every `duration` (the music loops)."""
    ev, dur = bm.get(kind) or [], float(bm.get("duration") or 0)
    if not ev or dur <= 0:
        return []
    out = []
    k = int(np.floor(t0 / dur))
    while k * dur < t1:
        out += [k * dur + e for e in ev if t0 <= k * dur + e < t1]
        k += 1
    return out


def snap(bm: dict, t: float, window: float, lo: float | None = None, hi: float | None = None, forward: bool = False) -> float:
    """The beat to move a cut at time t to: a heavy hit within `window` if there is one, else the nearest beat;
    t itself when no beat is close. lo/hi bound the result; forward: only later times (a cut after a pause)."""
    a = t if forward else t - window
    b = t + window
    if lo is not None:
        a = max(a, lo)
    if hi is not None:
        b = min(b, hi)
    if a > b:
        return t
    for kind in ("heavy", "beats"):
        c = [x for x in times(bm, kind, a, b + 1e-9)]
        if c:
            return min(c, key=lambda x: abs(x - t))
    return t


def local_frames(bm: dict, kind: str, t0: float, t1: float, fps: int) -> list[int]:
    """Shot-local frame numbers of the events inside a shot that runs from t0 to t1 (episode seconds)."""
    return [int(round((x - t0) * fps)) for x in times(bm, kind, t0, t1)]
