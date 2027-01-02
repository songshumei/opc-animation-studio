import React from 'react';
import {AbsoluteFill, Easing, Freeze, useCurrentFrame, useVideoConfig} from 'remotion';
import {AskCard, bump, Grade, HudState, IdiomCard, keywordHits, Overlay, SayBubble, Subtitle} from './overlays';
import {SCENES} from './scenes';
import {C, DraftCtx, prog, rnd} from './theme';
import {normTransition, TRANSITIONS} from './fx/transitions';
import {LOOKS, normLooks} from './fx/looks';
import {Hit, HitDim, hitPoint, HitTop, shake} from './fx/hit';

/** Everything needed to render one shot on its own (written by pipeline/build.py). */
export type ShotSpec = {
  id: string;
  template: string;
  dur: number;
  transition?: string | {kind: string; [k: string]: any}; // a name from fx/transitions.tsx (catalog: library/effects/transitions.toml)
  look?: any; // 背景氛围: names from fx/looks.tsx (catalog: library/effects/looks.toml)
  prev?: {template: string; dur: number; camera: any; params: any; freeze?: number; grade?: false | {leak?: number}}; // the shot before, for two-sided transitions (build.py)
  camera: any;
  params: any;
  overlays: any[];
  freeze?: number;
  grade?: false | {leak?: number};
  size?: [number, number];           // frame size for a 9:16 episode ([1080, 1920]); default 1920x1080   // false: no film grade (paper / flat style packs)
  subtitle?: {text: string; from: number; to: number; who?: string; ask?: boolean; idiom?: string; idiom_src?: string; say_x?: number; hit?: string; nobar?: boolean; marks?: [number, number][]}; // shot-local frames; who = speaker if not the narrator
  subtitles?: {text: string; from: number; to: number; who?: string; ask?: boolean; idiom?: string; idiom_src?: string; say_x?: number; hit?: string; nobar?: boolean; marks?: [number, number][]}[]; // every line the shot carries (its own + lines without shots after it)
  hud?: HudState;
  draft?: boolean; // 15 fps, 720p, block-out 3D (see build.py --draft)
  step?: number;   // episode frames (30 fps) per composition frame, when it is not what draft says (the browser preview: web/src/step.ts)
  beats?: {heavy: number[]; accents: number[]}; // 对拍 (beat sync): shot-local frames of the music's heavy hits and accents (keywords pop on accents)
  sub?: {font?: string; size?: number};          // 字幕字体、字号 (系列设置): absent = 黑体 44
  wm?: {text: string; a?: number};              // 隐藏水印 (系列设置 defaults.watermark)
};

/* 运镜关键帧（2026-12-21）：camera.keys = [{at, z, x, y, r?, ease?}]，由 pipeline/camera_moves.py 从运镜名展开
 * （library/camera.toml）。at = 镜头的几分之几；z = 缩放（2D 不小于 1）；(x, y) = 画面正中对准的点（1920×1080 坐标）；
 * 倾斜单独一条轨道 camera.rkeys = [{at, r, ease?}]（r = 角度），可以和推拉同时进行；ease = 从上一个关键帧到这一个怎么走：smooth（默认）linear in out snap（快推快拉：猛冲后刹住）whip（甩：带运动模糊）。
 * cover（火柴人）时画面边缘永远不露出来：缩放、对准点都会被收回到画面里。 */
const EASES: Record<string, (t: number) => number> = {
  smooth: Easing.inOut(Easing.cubic), linear: (t) => t, in: Easing.in(Easing.cubic), out: Easing.out(Easing.cubic),
  snap: Easing.out(Easing.exp), whip: Easing.inOut(Easing.exp),
};
type CamKey2 = {at: number; z: number; x: number; y: number; r?: number; ease?: string};
const camKeyAt = (keys: CamKey2[], t: number) => {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].at) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
  const raw = b === a ? 1 : Math.min(1, Math.max(0, (t - a.at) / Math.max(1e-6, b.at - a.at)));
  const k = (EASES[b.ease ?? 'smooth'] ?? EASES.smooth)(raw);
  const L = (u: number, v: number) => u + (v - u) * k;
  return {z: L(a.z, b.z), x: L(a.x, b.x), y: L(a.y, b.y), r: L(a.r ?? 0, b.r ?? 0), whip: b.ease === 'whip' && raw > 0 && raw < 1};
};
const KeyCamera: React.FC<{cam: any; f: number; dur: number; children: React.ReactNode; cover?: boolean}> = ({cam, f, dur, children, cover}) => {
  const keys: CamKey2[] = cam.keys;
  const t = Math.min(1, Math.max(0, f / Math.max(1, dur - 1)));
  const fit = (c: {z: number; x: number; y: number; r: number}) => {
    let z = c.z, x = c.x, y = c.y;
    if (cover) {
      // 倾斜时看到的是一个转过的矩形：按它的外接框收回到画面里
      const rr = Math.abs(c.r) * Math.PI / 180, co = Math.cos(rr), si = Math.sin(rr);
      z = Math.max(z, co + (16 / 9) * si, 1);
      const hw = (960 * co + 540 * si) / z, hh = (960 * si + 540 * co) / z;
      x = Math.min(1920 - hw, Math.max(hw, x));
      y = Math.min(1080 - hh, Math.max(hh, y));
    }
    return {z, x, y, r: c.r};
  };
  const tilt = (u: number) => {
    const rk: {at: number; r: number; ease?: string}[] = cam.rkeys ?? [];
    if (!rk.length) return 0;
    let i = 0;
    while (i < rk.length - 2 && u > rk[i + 1].at) i++;
    const a = rk[i], b = rk[Math.min(i + 1, rk.length - 1)];
    const raw = b === a ? 1 : Math.min(1, Math.max(0, (u - a.at) / Math.max(1e-6, b.at - a.at)));
    return a.r + (b.r - a.r) * (EASES[b.ease ?? 'smooth'] ?? EASES.smooth)(raw);
  };
  const t0 = Math.max(0, (f - 1) / Math.max(1, dur - 1));
  const c = {...camKeyAt(keys, t), r: tilt(t)}, c0 = fit({...camKeyAt(keys, t0), r: tilt(t0)}), v = fit(c);
  let sx = 0, sy = 0;
  if (cam.shakeAt !== undefined && cam.shakeLevel !== 'hard') {
    const u = f - cam.shakeAt * dur;
    if (u >= 0 && u < 14) {
      const a = (14 - u) * 2.2;
      sx = (rnd(f) - 0.5) * a;
      sy = (rnd(f + 99) - 0.5) * a;
    }
  }
  // 甩镜的运动模糊：按这一帧画面移动了多少像素
  const speed = Math.hypot((v.x - c0.x) * v.z, (v.y - c0.y) * v.z);
  const blur = c.whip ? Math.min(18, speed / 9) : 0;
  return (
    <AbsoluteFill style={{transformOrigin: '0 0', filter: blur > 0.5 ? `blur(${blur.toFixed(1)}px)` : undefined,
      transform: `translate(${960 + sx}px, ${540 + sy}px) rotate(${v.r}deg) scale(${v.z}) translate(${-v.x}px, ${-v.y}px)`}}>
      {children}
    </AbsoluteFill>
  );
};

const Camera: React.FC<{cam: any; f: number; dur: number; children: React.ReactNode; cover?: boolean}> = ({cam, f, dur, children, cover}) => {
  if (Array.isArray(cam.keys) && cam.keys.length) return <KeyCamera cam={cam} f={f} dur={dur} cover={cover}>{children}</KeyCamera>;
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
  if (cam.shakeAt !== undefined && cam.shakeLevel !== 'hard') {   // the strong one is a bare hit (shot.tsx hits)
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

const flat = (template: string) => template.startsWith('stick') || template === 'whiteboard' || template === 'pixel';

/** The shot before, frozen on its last frame: the "A" side of a two-sided transition. */
const PrevPicture: React.FC<{p: NonNullable<ShotSpec['prev']>}> = ({p}) => {
  const Scene = SCENES[p.template];
  const fr = p.freeze ?? Math.max(0, p.dur - 1);
  return (
    <AbsoluteFill style={{overflow: 'hidden', background: C.ink}}>
      {Scene && <Camera cam={p.camera ?? {}} f={fr} dur={p.dur} cover={p.template === 'stick'}><Scene f={fr} dur={p.dur} params={p.params} /></Camera>}
      {!flat(p.template) && p.grade !== false && <Grade f={fr} leak={p.grade?.leak ?? 1} />}
    </AbsoluteFill>
  );
};

export const ShotView: React.FC<{spec: ShotSpec}> = ({spec}) => {
  const step = spec.step ?? (spec.draft ? 2 : 1);
  const f = useCurrentFrame() * step; // frames stay in 30-fps units
  const tr = normTransition(spec.transition);
  const trLen = Math.min(tr.p.len ?? TRANSITIONS[tr.kind].len, Math.max(1, spec.dur - 1));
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
  // 重击 (fx/hit.tsx): overlays with hit = soft / hard, and idiom lines with hit. A hit never lands under the
  // transition (it would be hidden): it waits for the transition to finish (same rule in build.py for its sound).
  const isHit = (h: any) => h === 'soft' || h === 'hard';
  const trEnd = tr.kind === 'cut' ? 0 : trLen;
  const overlays = (spec.overlays ?? []).map((o: any) => {
    if (!isHit(o.hit)) return o;
    const off = hitPoint(o).off, start = Math.round((o.at ?? 0) * spec.dur);
    return start + off < trEnd ? {...o, at: (trEnd - off) / spec.dur} : o;
  });
  // an idiom hit lands on the music's heavy hit (hit_from, pipeline/build.py), never inside the transition
  const lines = (spec.subtitles ?? (sub ? [sub] : [])).map((x: any) => (x.idiom && isHit(x.hit) ? {...x, from: Math.max(x.hit_from ?? x.from, trEnd)} : x));
  const hits: Hit[] = [
    ...overlays.filter((o: any) => isHit(o.hit)).map((o: any) => {
      const p = hitPoint(o), start = Math.round((o.at ?? 0) * spec.dur);
      return {at: start + p.off, end: o.until !== undefined ? Math.round(o.until * spec.dur) : spec.dur, level: o.hit, x: p.x, y: p.y};
    }),
    ...lines.filter((x) => x.idiom && isHit(x.hit)).map((x) => ({at: x.from, end: x.to, level: x.hit as Hit['level'], x: 960, y: 420, dim: false})),
    ...(spec.camera?.shakeLevel === 'hard' && spec.camera.shakeAt !== undefined ? [(() => { const at = Math.max(Math.round(spec.camera.shakeAt * spec.dur), trEnd);
      return {at, end: at + 18, level: 'hard' as const, x: 960, y: 540, bare: true}; })()] : []),
  ];
  const sh = frozen ? {x: 0, y: 0} : shake(f, hits);
  return (
    <DraftCtx.Provider value={!!spec.draft}>
    <AbsoluteFill style={{overflow: 'hidden', background: C.ink}}>
      {(() => {
        const B = (
          <AbsoluteFill style={{overflow: 'hidden', background: C.ink}}>
        <AbsoluteFill style={{filter: frozen ? 'saturate(.2) sepia(.3) contrast(1.1)' : undefined}}>
          <AbsoluteFill style={push !== 1 || sh.x || sh.y ? {transform: `translate(${sh.x.toFixed(1)}px, ${sh.y.toFixed(1)}px) scale(${push})`} : undefined}>
          <Camera cam={spec.camera ?? {}} f={frozen ? 0 : f} dur={spec.dur} cover={spec.template === 'stick'}>
            {frozen ? <Freeze frame={Math.floor(spec.freeze! / step)}>{scene}</Freeze> : scene}
          </Camera>
          </AbsoluteFill>
        </AbsoluteFill>
        {!flat(spec.template) && spec.grade !== false && <Grade f={f} leak={spec.grade?.leak ?? 1} />}{/* 火柴人、白板 are flat: no film grade */}
        {normLooks(spec.look).map((l, i) => { const L = LOOKS[l.kind]; return <L key={i} p={l.p} f={f} dur={spec.dur} W={width} H={height} uid={`${spec.id.replace(/[^A-Za-z0-9_-]/g, '_')}-look${i}`} />; })}
        {hits.length > 0 && <HitDim f={f} hits={hits} />}
        {overlays.map((o: any, i: number) => {
          // 出处 (source) sits centred up top: under a speech bubble when one is showing, and not at all while an idiom card
          // (which names its own book) is up
          const now = (spec.subtitles ?? (sub ? [sub] : [])).filter((x) => f >= x.from && f < x.to).slice(-1)[0];
          // 史料卡 (quote) likewise: it moves down under a speech bubble and steps aside for an idiom card
          if ((o.type === 'source' || o.type === 'quote') && now?.idiom) return null;
          const o2 = o.type === 'source' && now?.who && o.top === undefined ? {...o, top: 335, small: true}
            : o.type === 'quote' && now?.who && o.y === undefined ? {...o, y: 362, small: true} : o;
          return <Overlay key={i} o={spec.template.startsWith('stick') ? {...o2, paper: true} : o2} f={f} dur={spec.dur} />;
        })}
          </AbsoluteFill>
        );
        // a 3D scene stays inside its transition, finished (k = 1): taken out of it, its canvas would be built again, one blank
        // frame in the middle of the shot (2026-12-30). slice and blinds draw the picture in pieces, with seams: those do come out of it
        const done = f >= trLen;
        if (tr.kind === 'cut' || (done && (!/3d$/.test(spec.template) || tr.kind === 'slice' || tr.kind === 'blinds'))) return B;
        const T = TRANSITIONS[tr.kind];
        const A = T.prev && spec.prev && !done ? <PrevPicture p={spec.prev} /> : <AbsoluteFill style={{background: '#000'}} />;
        return <AbsoluteFill style={{overflow: 'hidden'}}>{T.draw({t: Math.min(f, trLen), len: trLen, k: Math.min(1, f / trLen), A, B, p: tr.p, W: width, H: height, uid: spec.id})}</AbsoluteFill>;
      })()}
      {/* top HUD (episode / segment / year / open questions) hidden 2026-12-07: user found it repeated what the picture and narration say */}
      {/* 成语卡 under the hit's flash and rings (they land on its words) */}
      {(spec.subtitles ?? (sub ? [sub] : [])).filter((x) => f >= x.from && f < x.to).slice(-1).filter((x) => x.idiom && !x.ask && !x.who).map((x) => (
        <IdiomCard key={x.from} idiom={x.idiom!} src={x.idiom_src} f={f} from={lines.find((y) => y.to === x.to && y.text === x.text)?.from ?? x.from} to={x.to} hit={x.hit} y={spec.params?.idiom_y} x={spec.params?.idiom_x} />
      ))}
      {hits.length > 0 && <HitTop f={f} hits={hits} W={width} H={height} />}
      {/* subtitles, questions and speech bubbles always on top: no effect may cover them (2026-12-16, 用户：特效不能覆盖字幕，字幕永远在最上) */}
      {(spec.subtitles ?? (sub ? [sub] : [])).filter((x) => f >= x.from && f < x.to).slice(-1).map((x) => (
        x.ask ? <AskCard key={x.from} text={x.text} f={f} from={x.from} to={x.to} />
        : x.who ? <SayBubble key={x.from} text={x.text} f={f} from={x.from} to={x.to} x={x.say_x} />
        : !x.nobar && <Subtitle key={x.from} text={x.text} f={f} from={x.from} to={x.to} accents={spec.beats?.accents} look={spec.sub} marks={x.marks} />
      ))}
      {spec.wm?.text && <Watermark text={spec.wm.text} a={spec.wm.a ?? 0.03} id={spec.id} f={f} W={width} H={height} />}
    </AbsoluteFill>
    </DraftCtx.Provider>
  );
};

/** 隐藏水印（系列设置 defaults.watermark）: the text, very faint (a = 0.03 → every pixel under it moves 8 of 255 levels), at a spot picked from the shot id that
 * moves every 4 s, a little tilted.
 * The eye barely sees it; raising the contrast of a frame (曲线 / 色阶) shows it plainly. Never under the subtitles. */
const Watermark: React.FC<{text: string; a: number; id: string; f: number; W: number; H: number}> = ({text, a, id, f, W, H}) => {
  const slot = Math.floor(f / 120);
  let h = 2166136261;
  for (const ch of `${id}#${slot}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r1 = ((h >>> 0) % 10000) / 10000, r2 = ((Math.imul(h, 48271) >>> 0) % 10000) / 10000, r3 = ((Math.imul(h, 69621) >>> 0) % 10000) / 10000;
  const fs = Math.round(Math.min(W, H) * 0.04);
  const x = W * (0.06 + r1 * 0.62), y = H * (0.1 + r2 * 0.62), rot = (r3 - 0.5) * 24;
  const st: React.CSSProperties = {position: 'absolute', left: 0, top: 0, fontSize: fs, fontWeight: 700, whiteSpace: 'nowrap', fontFamily: '"Noto Sans SC", sans-serif', letterSpacing: '0.08em'};
  return <AbsoluteFill style={{pointerEvents: 'none'}}>
    {/* difference with a near-black grey: every pixel under the letters moves by the same few levels (a = 0.05 → 13 of 255),
        on light and dark pictures alike, with no visible edge or shadow */}
    <div style={{...st, left: x, top: y, transform: `rotate(${rot}deg)`, color: `rgb(${Math.round(a * 255)},${Math.round(a * 255)},${Math.round(a * 255)})`, mixBlendMode: 'difference'}}>{text}</div>
  </AbsoluteFill>;
};
