// Live preview in the browser: the same React components the server renders, drawn by this computer's GPU.
import {STEP} from './step';
import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import {Player} from '@remotion/player';
import {AbsoluteFill, Html5Audio, Img, Sequence, useBufferState, useCurrentFrame, useVideoConfig} from 'remotion';
import {ShotView} from '@render/shot';
import {live3d} from '@render/three/kit';
import {ProgressBar, type ProgressSeg} from '@render/progress';
import type {EpStatus, MusicClip, ShotStatus} from './api';
import {tx} from './i18n';

/** Shown inside the player when a shot fails to draw (instead of Remotion's bare ⚠️). */
const PreviewError = ({error}: {error: Error}) => (
  <div style={{color: '#ffb4a8', background: '#2a1010', padding: 40, fontSize: 36, lineHeight: 1.5, width: '100%', height: '100%', boxSizing: 'border-box', whiteSpace: 'pre-wrap'}}>
    {tx('预览画面出错：')}{error?.message}
    <div style={{fontSize: 24, opacity: 0.7, marginTop: 16}}>{(error?.stack ?? '').split('\n').slice(1, 4).join('\n')}</div>
  </div>
);

/** One shot that fails to draw (e.g. a 3D shot when this browser has no WebGL) shows a note; the rest of the preview keeps playing. */
class ShotGuard extends React.Component<{id: string; children: React.ReactNode}, {err: string | null}> {
  state = {err: null as string | null};
  static getDerivedStateFromError(e: Error) {
    return {err: e?.message ?? String(e)};
  }
  render() {
    if (!this.state.err) return this.props.children;
    const gl = /webgl/i.test(this.state.err);
    return (
      <AbsoluteFill style={{background: '#1b1f27', color: '#c9d1d9', alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontSize: 44, lineHeight: 1.6, padding: 80}}>
        <div>{tx('镜头')} {this.props.id} {tx('画不出来')}</div>
        <div style={{fontSize: 30, opacity: 0.75}}>{gl ? tx('这是 3D 镜头，这个浏览器没开 WebGL（硬件加速）。打开浏览器的“使用硬件加速”后刷新，或者看导出的草稿视频。') : this.state.err}</div>
      </AbsoluteFill>
    );
  }
}

// from: frame in 30-fps units, relative to the composition start; len: how long it plays (frames), so its <audio> tag is let go
// afterwards (an unbounded Sequence stays mounted, and an episode's narration + sound effects passed the 32 shared tags)
// trim: frames of the file to skip at its start; gainAt: volume by frame (relative to the composition), for music fades
type Clip = {url: string; from: number; volume?: number; len?: number; trim?: number; gainAt?: (f: number) => number; loose?: boolean};   // loose: the one long mix, see MixAudio

// blocks: 3D as plain blocks, as in the server draft. Frame numbers in specs stay in 30-fps units.
const K = (f: number) => Math.round(f / STEP);

/** The one long mix, kept on the picture's time. Remotion only jumps when the two are far apart (1.5 s here, so that it does not stutter),
 *  and a sound that started late stayed late: the subtitles went before the words were over (2026-12-31). So: a jump when it is off by
 *  more than FAR, at most one in two seconds; less than that is caught up by playing a little faster or slower, which nobody hears. */
const FAR = 0.3;
const MixAudio: React.FC<{url: string; volume: number | ((f: number) => number); trim: number; rate: number}> = ({url, volume, trim, rate}) => {
  const f = useCurrentFrame(), {fps} = useVideoConfig(), ref = useRef<HTMLAudioElement>(null), jumped = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.paused || el.seeking || el.readyState < 3) return;
    const off = el.currentTime - (f + trim) / fps, now = performance.now();
    if (Math.abs(off) > FAR && now - jumped.current > 2000) { jumped.current = now; el.currentTime = (f + trim) / fps + 0.05; return; }
    const r = Math.abs(off) < 0.03 ? 1 : 1 - Math.max(-0.08, Math.min(0.08, off * 0.5)), want = rate * r;   // rate: the speed chosen in the workbench
    if (Math.abs(el.playbackRate - want) > 0.004) el.playbackRate = want;
  }, [f, trim, fps, rate]);
  return <Html5Audio ref={ref} src={url} volume={volume} trimBefore={trim || undefined} acceptableTimeShiftInSeconds={1.5} />;
};

const AudioClips: React.FC<{clips: Clip[]; blocks: boolean; rate?: number}> = ({clips, blocks, rate = 1}) => {
  const unit = STEP;
  return (
    <>
      {clips.map((c, i) => {
        const start = Math.max(0, c.from);
        const skip = (c.trim ?? 0) + Math.max(0, -c.from);
        const len = c.len ? c.len - Math.max(0, -c.from) : undefined;
        if (len !== undefined && len <= 0) return null;
        const vol = c.gainAt ? (f: number) => c.gainAt!(start + f * unit) : c.volume ?? 1;
        return (
          <Sequence key={i} from={K(start)} durationInFrames={len ? Math.max(1, K(len)) : undefined} premountFor={c.from > 0 ? K(60) : undefined} style={{pointerEvents: 'none'}}>
            {/* premount: the <audio> loads 2 s early; pauseWhenBuffering: if it still isn't ready, the player waits instead of
                skipping ahead (which cut off the first words of every freshly voiced line) */}
            {c.loose ? <MixAudio url={c.url} volume={vol} trim={K(skip)} rate={rate} />
              : <Html5Audio src={c.url} volume={vol} trimBefore={skip ? K(skip) : undefined} pauseWhenBuffering={c.from > 0} />}
          </Sequence>
        );
      })}
    </>
  );
};

const ShotComp: React.FC<{spec: any; clips: Clip[]; blocks: boolean}> = ({spec, clips, blocks}) => (
  <AbsoluteFill>
    <ShotGuard id={spec.id}><ShotView spec={{...spec, draft: blocks, step: STEP}} /></ShotGuard>
    <AudioClips clips={clips} blocks={blocks} />
  </AbsoluteFill>
);

/** A three.js shot (template xxx3d), or one whose transition draws a three.js shot before it. */
const is3d = (spec: any) => /3d$/.test(spec?.template ?? '') || /3d$/.test(spec?.prev?.template ?? '');
// (a hidden 3D shot is drawn once and then waits: see Redraw in render/src/three/kit.tsx)

/** 进度条 over the episode: off = episode frame of the composition's frame 0 (the cover's frames count negative). */
const Bar: React.FC<{segs: ProgressSeg[]; total: number; off: number; unit: number}> = ({segs, total, off, unit}) => {
  const fr = useCurrentFrame() * unit + off, {width, height} = useVideoConfig();
  return fr < 0 ? null : <ProgressBar segs={segs} total={total} f={fr} W={width} H={height} />;
};

/** At the start, and after a jump, the player waits until every 3D shot that is mounted is built: building the next ones while the
 *  first one plays made the opening stutter (2026-12-31). At most 10 s. */
const Gate: React.FC = () => {
  const f = useCurrentFrame(), {delayPlayback} = useBufferState(), last = useRef(-1e6), free = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const d = f - last.current; last.current = f; live3d.frameAt = performance.now();
    if ((d >= -2 && d < 45) || free.current) return;
    const h = delayPlayback(), t0 = performance.now();
    const timer = setInterval(() => { const s = performance.now() - t0; if ((s > 150 && !live3d.waiting.size) || s > 10000) free.current?.(); }, 50);
    free.current = () => { clearInterval(timer); h.unblock(); free.current = null; };
  }, [f]);
  useEffect(() => () => free.current?.(), []);
  return null;
};
/** One shot's picture. It is worked out again when its own frame or its data changes, not whenever the player around it is: the shots
 *  waiting for their turn were all calculated and drawn at every frame (2026-12-31). */
const Shot = React.memo<{spec: any; blocks: boolean}>(({spec, blocks}) => {
  const s = useMemo(() => ({...spec, draft: blocks, step: STEP}), [spec, blocks])   // step: a shot's clock is the player's, whatever the look (2027-01-02: with blocks on it ran twice as fast, and the words were gone halfway);
  return <ShotGuard id={spec.id}><ShotView spec={s} /></ShotGuard>;
});
const FIRST = {n: 5, frames: 300};   // the 3D shots of the first ten seconds are built before the start

const EpisodeComp: React.FC<{shots: ShotStatus[]; clips: Clip[]; blocks: boolean; cover?: {url: string; frames: number} | null;
  bar?: {segs: ProgressSeg[]; total: number; off: number} | null; rate?: number}> = ({shots, clips, blocks, cover, bar, rate}) => {
  const first = useMemo(() => new Set(shots.filter((s) => s.from < FIRST.frames && is3d(s.spec)).slice(0, FIRST.n).map((s) => s.id)), [shots]);
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <Gate />
      {cover && <Sequence from={0} durationInFrames={Math.max(1, K(cover.frames))} name="封面">
        <Img src={cover.url} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
      </Sequence>}
      {shots.map((s) => (
        // premount: a shot is mounted (hidden) before its turn, so a 3D scene has its canvas and textures ready when it
        // shows; otherwise the first frames show the bare backdrop (2-35 -> 2-36 flashed sky blue, 2026-12-14)
        <Sequence key={s.id} from={K(s.from)} durationInFrames={Math.max(1, K(s.from + s.dur) - K(s.from))} name={s.id}
          premountFor={s.from > 0 ? K(first.has(s.id) ? Math.max(90, s.from) : is3d(s.spec) ? 90 : 15) : undefined}>
          <Shot spec={s.spec} blocks={blocks} />
        </Sequence>
      ))}
      {bar && <Bar segs={bar.segs} total={bar.total} off={bar.off} unit={STEP} />}
      <AudioClips clips={clips} blocks={blocks} rate={rate} />
    </AbsoluteFill>
  );
};

const SFX_LEN = 120; // sound effects are short (≤ 4 s)

/** The sound of [from, from+dur): the export's own mix when the server has it (so what you hear is what gets exported:
 *  loudness and limiter included, 2026-12-14), else narration, sound effects (and music for whole episodes) as pieces. */
export function clipsFor(st: EpStatus, from: number, dur: number, music: boolean): Clip[] {
  const pa = st.preview_audio;
  if (pa?.url) return [{url: pa.url, from: 0, len: dur, trim: pa.pre + from, loose: true}];
  const out: Clip[] = [];
  for (const l of st.lines) if (l.audio && l.from < from + dur && l.from + l.speech > from) out.push({url: l.audio, from: l.from - from, len: l.speech + 15});
  for (const s of st.sfx) if (s.from >= from && s.from < from + dur) out.push({url: s.url, from: s.from - from, volume: s.volume, len: SFX_LEN});
  if (music) for (const m of st.music ?? []) out.push(...musicPieces(m, from, dur, st.ducks));
  return out;
}

/** One music clip inside [from, from+dur), as audio pieces: the track loops when the clip is longer than it, and the
 *  volume follows the clip's fades (frames relative to `from`). */
export function musicPieces(m: MusicClip, from: number, dur: number, ducks?: [number, number][]): Clip[] {
  const a = Math.max(m.from, from), b = Math.min(m.to, from + dur);
  if (a >= b) return [];
  const cl = (v: number) => Math.max(0, Math.min(1, v));
  const near = (ducks ?? []).filter(([h]) => h >= a - 10 && h < b + 10);
  const gainAt = (f: number) => {
    const t = f + from;   // episode frame
    const k = Math.min(1, m.fade_in ? (t - m.from) / m.fade_in : 1, m.fade_out ? (m.to - t) / m.fade_out : 1);
    // 重击: the music dips in the 0.2 s before a hit and comes back over 0.15 s (same as build.py music_inputs)
    const dip = near.reduce((g, [h, d]) => g * (1 - d * cl((t - (h - 6)) / 1.8) * cl((h + 4.5 - t) / 4.5)), 1);
    return m.gain * Math.max(0, k) * dip;
  };
  const out: Clip[] = [];
  const L = m.len > 0 ? m.len : Infinity;
  let t = a;
  while (t < b) {
    const pos = (Math.round(m.in * 30) + (t - m.from)) % L;   // where in the track episode frame t is
    const n = Math.min(b - t, L - pos);
    out.push({url: m.url, from: t - from, len: n, trim: pos, gainAt});
    t += n;
  }
  return out;
}

/** Frame size of a shot / episode: [1080, 1920] for a 9:16 episode (spec.size), else 1920x1080. A tall frame is shown
 *  at most 70% of the window high, centred. */
export const frameSize = (spec: any): [number, number] => (Array.isArray(spec?.size) ? spec.size : [1920, 1080]);
const frameStyle = ([w, h]: [number, number]): React.CSSProperties =>
  // a tall frame never grows past the box it sits in (--pv-h, set by the workbench preview): a 9:16 picture higher than
  // the preview box had its bottom half cut off, where the subject and the subtitles are (2026-12-29)
  h > w ? {height: 'min(70vh, var(--pv-h, 70vh))', aspectRatio: `${w} / ${h}`, margin: '0 auto', display: 'block', background: '#000'} : {width: '100%', aspectRatio: `${w} / ${h}`, background: '#000'};

export const ShotPlayer: React.FC<{st: EpStatus; shot: ShotStatus; blocks: boolean}> = ({st, shot, blocks}) => {
  const [fw, fh] = frameSize(shot.spec);
  const clips = useMemo(() => clipsFor(st, shot.from, shot.dur, false), [st, shot]);
  // (with the export's sound a shot plays its music too, as in the export)
  const inputProps = useMemo(() => ({spec: shot.spec, clips, blocks}), [shot.spec, clips, blocks]);
  return (
    <Player
      component={ShotComp as any}
      inputProps={inputProps}
      durationInFrames={Math.max(1, Math.ceil(shot.dur / STEP))}
      fps={30 / STEP}
      compositionWidth={fw}
      compositionHeight={fh}
      controls
      errorFallback={PreviewError}
      numberOfSharedAudioTags={32} // narration + music + several sound effects can overlap (the default 5 crashed the preview)
      loop
      style={frameStyle([fw, fh])}
    />
  );
};

/** A shot without its light preset (shadows, environment light): the preview's light switch. */
const noLight = (s: ShotStatus): ShotStatus => (s.spec?.params?.light ? {...s, spec: {...s.spec, params: {...s.spec.params, light: undefined}}} : s);

/** range: frames at 30 fps. With a range the player is a short video of just that part (its bar and clock show only that part, and it loops). */
export const EpisodePlayer: React.FC<{st: EpStatus; blocks: boolean; playerRef?: any; range?: {from: number; to: number; play?: boolean} | null; rate?: number; light?: boolean}> = ({st, blocks, playerRef, range, rate = 1, light = true}) => {
  const from = range ? Math.max(0, range.from) : 0;
  const len = range ? Math.max(1, Math.min(st.total, range.to) - from) : st.total;
  const shots = useMemo(() => {
    const ss = range ? st.shots.filter((s) => s.from < from + len && s.from + s.dur > from).map((s) => ({...s, from: s.from - from})) : st.shots;
    return light ? ss : ss.map(noLight);   // 预览不开光: 3D shots drop their light preset (the export keeps it)
  }, [st.shots, range, from, len, light]);
  // the whole episode opens on its cover, as the export does (2026-12-14). The cover's frames come first in the player;
  // playerRef stays in episode frames (seekTo(0) = the very start, with the cover; during the cover the frame is 0)
  const cover = !range && st.cover ? st.cover : null, intro = cover ? cover.frames : 0;
  const shots2 = useMemo(() => (intro ? shots.map((s) => ({...s, from: s.from + intro})) : shots), [shots, intro]);
  const clips = useMemo(() => {
    const c = clipsFor(st, from, len, true), pa = st.preview_audio;
    if (!intro) return c;
    if (pa?.url) return [{url: pa.url, from: 0, len: len + intro, trim: Math.max(0, pa.pre - intro) + from, loose: true}];   // the export's sound has the cover in front already
    return c.map((x) => ({...x, from: x.from + intro}));
  }, [st, from, len, intro]);
  const bar = useMemo(() => (st.progress?.segs?.length ? {segs: st.progress.segs, total: st.total, off: from - intro} : null), [st.progress, st.total, from, intro]);
  const inputProps = useMemo(() => ({shots: shots2, clips, blocks, cover, bar, rate}), [shots2, clips, blocks, cover, bar, rate]);
  const introK = K(intro);
  const setRef = (r: any) => {
    if (!playerRef) return;
    playerRef.current = r && introK ? new Proxy(r, {get: (t, key) => {
      if (key === 'getCurrentFrame') return () => Math.max(0, t.getCurrentFrame() - introK);
      if (key === 'seekTo') return (x: number) => t.seekTo(x <= 0 ? 0 : x + introK);
      const v = t[key];
      return typeof v === 'function' ? v.bind(t) : v;
    }}) : r;
  };
  const [fw, fh] = frameSize(st.shots[0]?.spec);
  return (
    <Player
      key={range ? `${from}-${len}` : 'all'}
      ref={setRef}
      component={EpisodeComp as any}
      inputProps={inputProps}
      durationInFrames={Math.max(1, Math.ceil((len + intro) / STEP))}
      fps={30 / STEP}
      compositionWidth={fw}
      compositionHeight={fh}
      controls
      errorFallback={PreviewError}
      numberOfSharedAudioTags={32} // narration + music + several sound effects can overlap (the default 5 crashed the preview)
      loop={!!range}
      playbackRate={rate}   // 倍速预览（声音也跟着变快，音调不变）
      autoPlay={!!range?.play}
      style={frameStyle([fw, fh])}
    />
  );
};
