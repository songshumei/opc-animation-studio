// 转场库 (transition library). Each entry is drawn once here and used by name from any shot:
//   transition = "iris"                                   (defaults)
//   transition = {kind = "iris", x = 640, y = 420, len = 24}
// The catalog with when-to-use notes, parameters and examples (中文 + English) is library/effects/transitions.toml;
// every name below must have an entry there (pipeline/fxlib.py --check) and the build refuses unknown names.
//
// A transition plays over the FIRST frames of the incoming shot. Two-sided ones (prev: true) also show the outgoing
// shot: build.py passes its picture as spec.prev and it is drawn frozen at its last frame (A). B is the incoming
// picture (scene + grade + overlays); subtitles stay on top, outside the transition.
//
// Several of these follow techniques described in video-shotcraft (Apache-2.0, github.com/Vincentwei1021/video-shotcraft
// references/shots/transition/*.md); re-implemented here for whole shots. See NOTICE.md.
import React from 'react';
import {AbsoluteFill, Easing} from 'remotion';
import {FONT} from '../theme';

export type TrCtx = {
  t: number;              // frames since the shot started (30 fps units)
  len: number;            // transition length in frames
  k: number;              // t / len, clamped 0..1 (raw; each transition eases it itself)
  A: React.ReactNode;     // outgoing picture, frozen (black when there is none)
  B: React.ReactNode;     // incoming picture
  p: Record<string, any>; // the shot's transition parameters
  W: number;
  H: number;
  uid: string;            // unique per shot, for SVG ids
};
type Tr = {len: number; prev: boolean; draw: (c: TrCtx) => React.ReactNode};

const INK = '#2b2b33';
const cl = (v: number) => Math.max(0, Math.min(1, v));
const seg = (k: number, a: number, b: number) => cl((k - a) / (b - a));
const eOut = Easing.out(Easing.cubic);
const eIn = Easing.in(Easing.cubic);
const eIO = Easing.inOut(Easing.cubic);
const heavyOut = Easing.bezier(0.3, 0.75, 0.2, 1);
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const Full: React.FC<{style?: React.CSSProperties; children?: React.ReactNode}> = ({style, children}) => <AbsoluteFill style={style}>{children}</AbsoluteFill>;
const Black: React.FC<{o: number}> = ({o}) => (o > 0 ? <AbsoluteFill style={{background: '#000', opacity: o}} /> : null);
const White: React.FC<{o: number}> = ({o}) => (o > 0 ? <AbsoluteFill style={{background: '#fff', opacity: o}} /> : null);
const sid = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '_');

/** B (or any picture) cut out by an SVG clip path drawn in frame pixels. */
const Clipped: React.FC<{uid: string; name: string; W: number; H: number; children: React.ReactNode; shape: React.ReactNode; style?: React.CSSProperties}> = ({uid, name, W, H, children, shape, style}) => {
  const id = `${sid(uid)}-${name}`;
  return (
    <>
      <svg width={0} height={0} style={{position: 'absolute'}} viewBox={`0 0 ${W} ${H}`}>
        <defs><clipPath id={id} clipPathUnits="userSpaceOnUse">{shape}</clipPath></defs>
      </svg>
      <AbsoluteFill style={{clipPath: `url(#${id})`, ...style}}>{children}</AbsoluteFill>
    </>
  );
};

const dirVec = (d: string | undefined): [number, number] => d === 'right' ? [-1, 0] : d === 'up' ? [0, 1] : d === 'down' ? [0, -1] : [1, 0]; // where B comes FROM (left = from the right edge, moving left)

/** Organic ink blot outline: radius wobbles with angle, plus fine "whiskers". Deterministic per seed. */
const blot = (cx: number, cy: number, r: number, seed: number, rough: number) => {
  if (r <= 0) return '';
  const n = 96;
  const waves = [[3, 0.09], [5, 0.06], [9, 0.035], [17, 0.02]].map(([m, a], i) => [m, a * rough, hash(seed + i) * Math.PI * 2]);
  let d = '';
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    let q = 1;
    for (const [m, amp, ph] of waves) q += amp * Math.sin(m * a + ph);
    q += (hash(seed * 7 + i) > 0.86 ? 0.07 * rough * hash(seed + i * 3) : 0); // whiskers
    const x = cx + Math.cos(a) * r * q, y = cy + Math.sin(a) * r * q;
    d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
  }
  return d + 'Z';
};

const hexPath = (cx: number, cy: number, r: number) => {
  if (r <= 0.5) return '';
  let d = '';
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 3 * i + Math.PI / 6;
    d += (i ? 'L' : 'M') + (cx + r * Math.cos(a)).toFixed(1) + ' ' + (cy + r * Math.sin(a)).toFixed(1);
  }
  return d + 'Z';
};

export const TRANSITIONS: Record<string, Tr> = {
  cut: {len: 0, prev: false, draw: ({B}) => B},

  // ---- one-sided (only the incoming shot) ----
  fade: {len: 14, prev: false, draw: ({B, k}) => <>{B}<Black o={1 - eIO(k)} /></>},
  flash: {len: 9, prev: false, draw: ({B, k}) => <>{B}<White o={1 - eIO(k)} /></>},
  zoom: {len: 9, prev: false, draw: ({B, k}) => { const e = eIO(k); return <><Full style={{transform: `scale(${1 + (1 - e) * 0.5})`, filter: e < 1 ? `blur(${(1 - e) * 10}px)` : undefined}}>{B}</Full><Black o={1 - e} /></>; }},
  // whip: the last shot is flung out to the left as the new one flies in from the right, both smeared (until 2026-12-14
  // only the new one moved, over the bare dark-blue backdrop)
  whip: {len: 9, prev: true, draw: ({A, B, k, W}) => { const e = eIO(k); const bl = e > 0 && e < 1 ? `blur(${(Math.sin(e * Math.PI) * 18).toFixed(1)}px)` : undefined;
    return <><Full style={{transform: `translateX(${-e * W}px)`, filter: bl}}>{A}</Full><Full style={{transform: `translateX(${(1 - e) * W}px)`, filter: bl}}>{B}</Full></>; }},

  // ---- two-sided ----
  dissolve: {len: 14, prev: true, draw: ({A, B, k, p}) => { const e = eIO(k); const push = p.push ?? 0.04; return <>{A}<Full style={{opacity: e, transform: push ? `scale(${1 + push * (1 - e)})` : undefined}}>{B}</Full></>; }},

  push: {len: 16, prev: true, draw: ({A, B, k, p, W, H}) => {
    const e = heavyOut(k);
    const [dx, dy] = dirVec(p.dir);
    const blur = Math.sin(Math.PI * cl(k * 1.4)) * 10;
    const mv = (s: number) => `translate(${dx * s * W}px, ${dy * s * H}px)`;
    const shadow = dx ? `linear-gradient(${dx > 0 ? 270 : 90}deg, rgba(0,0,0,${0.42 * (1 - e)}), transparent 56px)` : `linear-gradient(${dy > 0 ? 0 : 180}deg, rgba(0,0,0,${0.42 * (1 - e)}), transparent 56px)`;
    return <>
      <Full style={{transform: mv(-e), filter: blur > 0.5 ? `blur(${blur * Math.abs(dx || dy) * 0.5}px)` : undefined}}>{A}</Full>
      <Full style={{transform: mv(1 - e)}}>{B}<AbsoluteFill style={{background: shadow, transform: `translate(${dx > 0 ? -56 : dx < 0 ? 56 : 0}px, ${dy > 0 ? -56 : dy < 0 ? 56 : 0}px)`, pointerEvents: 'none'}} /></Full>
    </>;
  }},

  'whip-pan': {len: 14, prev: true, draw: ({A, B, k, p, W}) => {
    const s = p.dir === 'right' ? -1 : 1;
    // fast through the middle, a brake at the end (long tail)
    const e = k < 0.5 ? eIn(k * 2) * 0.5 : 0.5 + Easing.out(Easing.poly(5))((k - 0.5) * 2) * 0.5;
    const blur = Math.sin(Math.PI * k) * 26;
    const f = blur > 0.5 ? `blur(${blur}px)` : undefined;
    return <>
      <Full style={{transform: `translateX(${-s * e * W}px)`, filter: f}}>{A}</Full>
      <Full style={{transform: `translateX(${s * (1 - e) * W}px)`, filter: f}}>{B}</Full>
    </>;
  }},

  iris: {len: 20, prev: true, draw: ({A, B, k, p, W, H, uid}) => {
    const x = p.x ?? W / 2, y = p.y ?? H / 2;
    const R = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 20;
    const e = Easing.inOut(Easing.quad)(k);
    const r = e * R;
    const ring = p.ring ?? '#f2c443';
    return <>
      {A}
      <Clipped uid={uid} name="iris" W={W} H={H} shape={<circle cx={x} cy={y} r={Math.max(0.1, r)} />}>{B}</Clipped>
      {ring && r > 0 && k < 1 && <svg width={W} height={H} style={{position: 'absolute', inset: 0}}><circle cx={x} cy={y} r={r} fill="none" stroke={ring} strokeWidth={10 * (1 - e) + 2} opacity={1 - e * 0.6} /></svg>}
    </>;
  }},

  ink: {len: 30, prev: true, draw: ({A, B, k, p, W, H, uid}) => {
    const x = p.x ?? W / 2, y = p.y ?? H / 2;
    const R = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) * 1.06;
    const env = 1 - seg(k, 0.7, 1);
    const e = Easing.inOut(Easing.sin)(k) * (1 + 0.08 * Math.sin(k * 30) * env);
    const r = cl(e) * R;
    const rough = 0.6 + 0.8 * (1 - k);
    const seed = p.seed ?? 3;
    const color = p.color ?? INK;
    return <>
      {A}
      {k < 1 && <svg width={W} height={H} style={{position: 'absolute', inset: 0}}><path d={blot(x, y, r * 1.04 + 6, seed, rough)} fill={color} opacity={0.55 * (1 - seg(k, 0.5, 1))} style={{filter: 'blur(6px)'}} /></svg>}
      <Clipped uid={uid} name="ink" W={W} H={H} shape={<path d={blot(x, y, r, seed, rough) || 'M0 0Z'} />}>{B}</Clipped>
    </>;
  }},

  'barn-door': {len: 24, prev: true, draw: ({A, B, k, W, H, uid}) => {
    const line = seg(k, 0, 0.3);           // a hairline is drawn down the middle first
    const open = Easing.in(Easing.quad)(seg(k, 0.2, 0.8)); // then the halves give way, accelerating
    const half = W / 2;
    const glow = Math.sin(Math.PI * seg(k, 0.25, 1));
    return <>
      <Full style={{transform: `scale(${1.08 - 0.08 * eOut(seg(k, 0.25, 1))})`}}>{B}</Full>
      <White o={glow * 0.35} />
      <Clipped uid={uid} name="doorL" W={W} H={H} shape={<rect x={0} y={0} width={half} height={H} />} style={{transform: `translateX(${-open * (half + 60)}px)`}}>{A}</Clipped>
      <Clipped uid={uid} name="doorR" W={W} H={H} shape={<rect x={half} y={0} width={half} height={H} />} style={{transform: `translateX(${open * (half + 60)}px)`}}>{A}</Clipped>
      {open < 1 && <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>
        <line x1={half} x2={half} y1={H / 2 - line * H / 2} y2={H / 2 + line * H / 2} stroke="#fff6d8" strokeWidth={3 + open * 10} opacity={0.9 * (1 - open)} style={{filter: 'drop-shadow(0 0 10px #ffe9a8)'}} />
      </svg>}
    </>;
  }},

  blinds: {len: 22, prev: true, draw: ({A, B, k, p, W, H}) => {
    const n = Math.max(3, Math.min(16, p.n ?? 8));
    const w = W / n;
    return <AbsoluteFill style={{background: '#14110e'}}>
      {Array.from({length: n}, (_, i) => {
        const st = 0.55 * Math.pow(i / (n - 1), 0.78);
        const q = seg(k, st, st + 0.45);
        const ang = eIO(q) * Math.PI;
        const showB = ang > Math.PI / 2;
        const sx = Math.max(0.001, Math.abs(Math.cos(ang)));
        const shade = 0.5 * Math.sin(ang);
        return (
          <div key={i} style={{position: 'absolute', left: i * w, top: 0, width: Math.ceil(w) + 1, height: H, overflow: 'hidden', transform: `scaleX(${sx})`}}>
            <div style={{position: 'absolute', left: -i * w, top: 0, width: W, height: H}}>{showB ? B : A}</div>
            {shade > 0.01 && <div style={{position: 'absolute', inset: 0, background: '#000', opacity: shade}} />}
          </div>
        );
      })}
    </AbsoluteFill>;
  }},

  slice: {len: 14, prev: true, draw: ({A, B, k, t, p, W, H}) => {
    const n = Math.max(6, Math.min(24, p.n ?? 14));
    const amp = p.amp ?? 70;
    const cut = 0.55;
    const env = Math.sin(Math.PI * k);
    // unequal strip heights, fixed
    const hs = Array.from({length: n}, (_, i) => 0.5 + hash(i * 13 + 5));
    const sum = hs.reduce((a, b) => a + b, 0);
    let y = 0;
    const pic = k < cut ? A : B;
    return <AbsoluteFill style={{background: '#000'}}>
      {hs.map((h, i) => {
        const hh = (h / sum) * H, y0 = y;
        y += hh;
        const dx = (hash(i * 31 + Math.floor(t) * 7) - 0.5) * 2 * amp * env;
        return (
          <div key={i} style={{position: 'absolute', left: 0, top: y0, width: W, height: Math.ceil(hh) + 1, overflow: 'hidden', transform: `translateX(${dx}px)`}}>
            <div style={{position: 'absolute', left: 0, top: -y0, width: W, height: H}}>{pic}</div>
          </div>
        );
      })}
      {env > 0.2 && <div style={{position: 'absolute', left: 0, width: W, top: (hash(Math.floor(t)) * H), height: 3, background: '#fff', opacity: 0.7 * env}} />}
    </AbsoluteFill>;
  }},

  hex: {len: 22, prev: true, draw: ({A, B, k, p, W, H, uid}) => {
    const r = p.size ?? 90;
    const x0 = p.x ?? W / 2, y0 = p.y ?? H / 2;
    const dx = r * Math.sqrt(3), dy = r * 1.5;
    const far = Math.hypot(Math.max(x0, W - x0), Math.max(y0, H - y0));
    let d = '';
    for (let row = -1; row * dy < H + r; row++) {
      for (let col = -1; col * dx < W + dx; col++) {
        const cx = col * dx + (row % 2 ? dx / 2 : 0), cy = row * dy;
        const dist = Math.hypot(cx - x0, cy - y0) / far;
        const st = dist * 0.6 + hash(row * 97 + col) * 0.12;
        const q = eOut(seg(k, st, st + 0.3));
        d += hexPath(cx, cy, q * (r * 1.08 + 3));
      }
    }
    return <>
      {A}
      {k > 0.97 ? B : <Clipped uid={uid} name="hex" W={W} H={H} shape={<path d={d || 'M0 0Z'} />}>{B}</Clipped>}
    </>;
  }},

  leak: {len: 16, prev: true, draw: ({A, B, k, W, H}) => {
    const cut = 0.5;
    const peak = Math.sin(Math.PI * k);
    const pos = -0.6 + k * 2.2;  // band centre travels the diagonal
    return <>
      {k < cut ? A : B}
      <AbsoluteFill style={{mixBlendMode: 'screen', opacity: peak, background: `linear-gradient(120deg, transparent ${(pos - 0.5) * 100}%, #b5401f ${(pos - 0.3) * 100}%, #f39a3d ${(pos - 0.12) * 100}%, #fff2c8 ${pos * 100}%, #f39a3d ${(pos + 0.12) * 100}%, #b5401f ${(pos + 0.3) * 100}%, transparent ${(pos + 0.5) * 100}%)`}} />
      <White o={Math.max(0, peak - 0.55) * 1.4} />
    </>;
  }},

  sweep: {len: 12, prev: true, draw: ({A, B, k, p, W, H}) => {
    const s = p.dir === 'right' ? -1 : 1;
    const e = Easing.inOut(Easing.quad)(k);
    const bw = W * 1.5;
    const x = s > 0 ? W + 80 - e * (W + bw + 160) : -bw - 80 + e * (W + bw + 160);
    const color = p.color ?? INK;
    return <>
      {k < 0.5 ? A : B}
      <div style={{position: 'absolute', top: -80, left: x, width: bw, height: H + 160, background: color, borderRadius: H, filter: 'blur(28px)'}} />
    </>;
  }},

  blade: {len: 14, prev: true, draw: ({A, B, k, p, W, H}) => {
    const ang = ((p.angle ?? -24) * Math.PI) / 180;
    const draw = eOut(seg(k, 0, 0.4));
    const cut = 0.45;
    const fade = 1 - seg(k, 0.5, 1);
    const L = Math.hypot(W, H) * 1.1;
    const cx = W / 2, cy = H / 2;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const x1 = cx - ux * L / 2, y1 = cy - uy * L / 2;
    const x2 = x1 + ux * L * draw, y2 = y1 + uy * L * draw;
    const color = p.color ?? '#ffffff';
    const flash = Math.max(0, 1 - Math.abs(k - cut) / 0.12);
    return <>
      {k < cut ? A : B}
      <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={4 + 30 * Math.sin(Math.PI * seg(k, 0, 0.6))} strokeLinecap="round" opacity={fade} style={{filter: `drop-shadow(0 0 18px ${color}) drop-shadow(0 0 40px ${color})`}} />
      </svg>
      <White o={flash * 0.85} />
    </>;
  }},

  glyph: {len: 22, prev: true, draw: ({A, B, k, p, W, H, uid}) => {
    const ch = String(p.char ?? '周').slice(0, 2);
    const e = Easing.in(Easing.exp)(k);
    const s = 1 + e * 60;          // exponential push through the stroke
    const fs = H * 0.72;
    const stroke = p.color ?? '#f2c443';
    const T = (st: React.SVGProps<SVGTextElement>) => <text x={W / 2} y={H / 2} fontSize={fs} fontFamily={FONT} fontWeight={900} textAnchor="middle" dominantBaseline="central" transform={`translate(${W / 2} ${H / 2}) scale(${s}) translate(${-W / 2} ${-H / 2})`} {...st}>{ch}</text>;
    return <>
      {A}
      {s < 8 && <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>{T({fill: stroke, stroke, strokeWidth: 14 / s, strokeLinejoin: 'round', opacity: 1 - (s - 1) / 7})}</svg>}
      <Clipped uid={uid} name="glyph" W={W} H={H}
        shape={<text x={W / 2} y={H / 2} fontSize={fs} fontFamily={FONT} fontWeight={900} textAnchor="middle" dominantBaseline="central" transform={`translate(${W / 2} ${H / 2}) scale(${s}) translate(${-W / 2} ${-H / 2})`}>{ch}</text>}>{B}</Clipped>

    </>;
  }},

  burst: {len: 14, prev: true, draw: ({A, B, k, p, W, H, uid}) => {
    const gid = `${sid(uid)}-burst`;
    const x = p.x ?? W / 2, y = p.y ?? H / 2;
    const R = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 60;
    const grow = Math.pow(seg(k, 0, 0.45), 2);
    const hold = k >= 0.45 && k < 0.55;
    const out = Easing.out(Easing.poly(5))(seg(k, 0.55, 1));
    return <>
      {k < 0.5 ? A : B}
      {k < 0.55 && <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>
        <defs><radialGradient id={gid}><stop offset="0.7" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity={0} /></radialGradient></defs>
        <circle cx={x} cy={y} r={hold ? R * 1.4 : 40 + grow * R * 1.4} fill={`url(#${gid})`} />
      </svg>}
      {k >= 0.55 && <White o={1 - out} />}
    </>;
  }},

  flip: {len: 18, prev: true, draw: ({A, B, k, p}) => {
    const ax = p.axis === 'x' ? 'X' : 'Y';
    const e = eIO(k);
    const deg = e * 180;
    const lift = 1 - 0.12 * Math.sin(Math.PI * e);
    const front = deg < 90;
    const shade = 0.55 * (1 - Math.abs(Math.cos((deg * Math.PI) / 180)));
    return <AbsoluteFill style={{background: '#14110e', perspective: 1600}}>
      <AbsoluteFill style={{transform: `scale(${lift}) rotate${ax}(${front ? deg : deg - 180}deg)`}}>
        {front ? A : B}
        <AbsoluteFill style={{background: '#000', opacity: shade}} />
      </AbsoluteFill>
    </AbsoluteFill>;
  }},

  line: {len: 22, prev: true, draw: ({A, B, k, p, W, H, uid}) => {
    const y = p.y ?? H * 0.5;
    const color = p.color ?? '#c8332b';
    const draw = eOut(seg(k, 0, 0.45));
    const open = eIO(seg(k, 0.4, 1));
    const half = open * Math.max(y, H - y);
    return <>
      {A}
      {open > 0 && <Clipped uid={uid} name="line" W={W} H={H} shape={<rect x={0} y={y - half} width={W} height={half * 2} />}>{B}</Clipped>}
      <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>
        {open < 0.02
          ? <line x1={0} y1={y} x2={W * draw} y2={y} stroke={color} strokeWidth={12} strokeLinecap="round" />
          : <>
              <line x1={0} y1={y - half} x2={W} y2={y - half} stroke={color} strokeWidth={12 * (1 - open)} />
              <line x1={0} y1={y + half} x2={W} y2={y + half} stroke={color} strokeWidth={12 * (1 - open)} />
            </>}
      </svg>
    </>;
  }},
};

/** "iris" or {kind = "iris", ...} -> {kind, params}; unknown or missing -> cut. */
export const normTransition = (tr: any): {kind: string; p: Record<string, any>} => {
  if (!tr) return {kind: 'cut', p: {}};
  if (typeof tr === 'string') return {kind: TRANSITIONS[tr] ? tr : 'cut', p: {}};
  const {kind, ...p} = tr;
  return {kind: TRANSITIONS[kind] ? kind : 'cut', p};
};

export const transitionLen = (tr: any) => { const {kind, p} = normTransition(tr); return p.len ?? TRANSITIONS[kind].len; };
