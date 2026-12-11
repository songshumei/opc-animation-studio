import React from 'react';
import {AbsoluteFill, Freeze, useCurrentFrame, useVideoConfig} from 'remotion';
import {AskCard, bump, Grade, HudState, IdiomCard, keywordHits, Overlay, SayBubble, Subtitle} from './overlays';
import {SCENES} from './scenes';
import {C, DraftCtx, prog, rnd} from './theme';

/** Everything needed to render one shot on its own (written by pipeline/build.py). */
export type ShotSpec = {
  id: string;
  template: string;
  dur: number;
  transition?: string;
  camera: any;
  params: any;
  overlays: any[];
  freeze?: number;
  grade?: false | {leak?: number};
  size?: [number, number];           // frame size for a 9:16 episode ([1080, 1920]); default 1920x1080   // false: no film grade (paper / flat style packs)
  subtitle?: {text: string; from: number; to: number; who?: string; ask?: boolean; idiom?: string; idiom_src?: string; say_x?: number}; // shot-local frames; who = speaker if not the narrator
  subtitles?: {text: string; from: number; to: number; who?: string; ask?: boolean; idiom?: string; idiom_src?: string; say_x?: number}[]; // every line the shot carries (its own + lines without shots after it)
  hud?: HudState;
  draft?: boolean; // 15 fps, 720p, block-out 3D (see build.py --draft)
  beats?: {heavy: number[]; accents: number[]}; // 对拍 (beat sync): shot-local frames of the music's heavy hits and accents (keywords pop on accents)
};

const Camera: React.FC<{cam: any; f: number; dur: number; children: React.ReactNode; cover?: boolean}> = ({cam, f, dur, children, cover}) => {
  const k = prog(f, 0, dur);
  const [z0, z1] = cam.zoom ?? [1, 1];
  const [[px0, py0], [px1, py1]] = cam.pan ?? [[0, 0], [0, 0]];
  const z = z0 + (z1 - z0) * k;
  const px = px0 + (px1 - px0) * k;
  const py = py0 + (py1 - py0) * k;
  // cover: never show past the picture's edge when panning (火柴人 draws exactly 1920×1080): zoom in just enough
  // zoom origin (960, 918): the picture's top edge needs z·(918+py) ≥ 918, the bottom edge z·(162−py) ≥ 162
  const zc = cover ? Math.max(z, 960 / Math.max(1, 960 - Math.abs(px)), py < 0 ? 918 / Math.max(1, 918 + py) : 1, py > 0 ? 162 / Math.max(1, 162 - py) : 1) : z;
  let sx = 0, sy = 0;
  if (cam.shakeAt !== undefined) {
    const t = f - cam.shakeAt * dur;
    if (t >= 0 && t < 14) {
      const a = (14 - t) * 2.2;
      sx = (rnd(f) - 0.5) * a;
      sy = (rnd(f + 99) - 0.5) * a;
    }
  }
  return (
    <AbsoluteFill style={{transform: `translate(${sx}px, ${sy}px) scale(${zc}) translate(${-px}px, ${-py}px)`, transformOrigin: cover ? '960px 918px' : 'center'}}>{/* 火柴人: zoom about the feet line (y≈920), so a push-in never drops feet into the subtitles */}
      {children}
    </AbsoluteFill>
  );
};

/** Entry transition over the first frames of a shot. */
const enter = (kind: string | undefined, f: number): {style: React.CSSProperties; flash: number; black: number} => {
  const k = prog(f, 0, kind === 'fade' ? 14 : 9);
  switch (kind) {
    case 'whip': return {style: {transform: `translateX(${(1 - k) * 1920}px)`, filter: k < 1 ? `blur(${(1 - k) * 18}px)` : undefined}, flash: 0, black: 0};
    case 'zoom': return {style: {transform: `scale(${1 + (1 - k) * 0.5})`, filter: k < 1 ? `blur(${(1 - k) * 10}px)` : undefined}, flash: 0, black: 1 - k};
    case 'fade': return {style: {}, flash: 0, black: 1 - k};
    case 'flash': return {style: {}, flash: 1 - k, black: 0};
    default: return {style: {}, flash: 0, black: 0};
  }
};

export const ShotView: React.FC<{spec: ShotSpec}> = ({spec}) => {
  const f = useCurrentFrame() * (spec.draft ? 2 : 1); // frames stay in 30-fps units
  const tr = enter(spec.transition, f);
  const Scene = SCENES[spec.template];
  const frozen = spec.freeze !== undefined && spec.freeze !== null;
  const scene = Scene ? <Scene f={frozen ? spec.freeze! : f} dur={spec.dur} params={spec.params} /> : null;
  const sub = spec.subtitle;
  // 对拍: when a 【keyword】 pops (on an accent), the picture pushes in a touch and settles back. Only then: a push on
  // every heavy hit was too busy (2026-12-11). Not on a frozen shot.
  const {width, height} = useVideoConfig();
  const pushes = frozen || !spec.beats ? [] : (spec.subtitles ?? (sub ? [sub] : [])).filter((x) => !x.who && !x.ask)
    .flatMap((x) => keywordHits(x.text, x.from, x.to, height > width, spec.beats!.accents));
  const lastPush = pushes.filter((h) => h <= f).sort((a, b) => a - b).slice(-1)[0];
  const push = lastPush === undefined ? 1 : 1 + 0.018 * bump(f, lastPush, 5);
  return (
    <DraftCtx.Provider value={!!spec.draft}>
    <AbsoluteFill style={{overflow: 'hidden', background: C.ink}}>
      <AbsoluteFill style={tr.style}>
        <AbsoluteFill style={{filter: frozen ? 'saturate(.2) sepia(.3) contrast(1.1)' : undefined}}>
          <AbsoluteFill style={push !== 1 ? {transform: `scale(${push})`} : undefined}>
          <Camera cam={spec.camera ?? {}} f={frozen ? 0 : f} dur={spec.dur} cover={spec.template === 'stick'}>
            {frozen ? <Freeze frame={spec.draft ? Math.floor(spec.freeze! / 2) : spec.freeze!}>{scene}</Freeze> : scene}
          </Camera>
          </AbsoluteFill>
        </AbsoluteFill>
        {!spec.template.startsWith('stick') && spec.template !== 'whiteboard' && spec.template !== 'pixel' && spec.grade !== false && <Grade f={f} leak={spec.grade?.leak ?? 1} />}{/* 火柴人、白板 are flat: no film grade */}
        {(spec.overlays ?? []).map((o: any, i: number) => {
          // 出处 (source) sits centred up top: under a speech bubble when one is showing, and not at all while an idiom card
          // (which names its own book) is up
          const now = (spec.subtitles ?? (sub ? [sub] : [])).filter((x) => f >= x.from && f < x.to).slice(-1)[0];
          if (o.type === 'source' && now?.idiom) return null;
          const o2 = o.type === 'source' && now?.who && o.top === undefined ? {...o, top: 335, small: true} : o;
          return <Overlay key={i} o={spec.template.startsWith('stick') ? {...o2, paper: true} : o2} f={f} dur={spec.dur} />;
        })}
      </AbsoluteFill>
      {/* top HUD (episode / segment / year / open questions) hidden 2026-12-07: user found it repeated what the picture and narration say */}
      {(spec.subtitles ?? (sub ? [sub] : [])).filter((x) => f >= x.from && f < x.to).slice(-1).map((x) => (
        x.ask ? <AskCard key={x.from} text={x.text} f={f} from={x.from} to={x.to} />
        : x.who ? <SayBubble key={x.from} text={x.text} f={f} from={x.from} to={x.to} x={x.say_x} />
        : <React.Fragment key={x.from}>
            {x.idiom && <IdiomCard idiom={x.idiom} src={x.idiom_src} f={f} from={x.from} to={x.to} />}
            <Subtitle text={x.text} f={f} from={x.from} to={x.to} accents={spec.beats?.accents} />
          </React.Fragment>
      ))}
      {tr.black > 0 && <AbsoluteFill style={{background: '#000', opacity: tr.black}} />}
      {tr.flash > 0 && <AbsoluteFill style={{background: '#fff', opacity: tr.flash}} />}
    </AbsoluteFill>
    </DraftCtx.Provider>
  );
};
