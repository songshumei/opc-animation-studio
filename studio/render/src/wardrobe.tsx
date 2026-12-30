import React from 'react';

/**
 * Clothes and faces for the acting figure (2026-12-29). What to wear comes from library/costumes.toml, what to feel from
 * library/faces.toml, who it is from the character card (workspace/library/assets, "card"); pipeline/cards.py puts the
 * plain data into the shot, so nothing here knows any name. The same data dresses the 3D soldiers (three/Army.tsx).
 */
export type Pt = [number, number];
export type Costume = {
  robe: string; trim: string; inner: string; len: number; flare: number; sleeve: 'tight' | 'wide'; pants: string; boots: string; belt?: string; cape?: string;
  wrap?: 'straight' | 'spiral' | 'none'; pattern?: 'lozenge'; line?: string; lower?: number; hang?: number; apron?: string; sash?: string; jade?: string; hook?: string;
  collar?: 'cross' | 'round' | 'suit' | 'open' | 'stand'; cuff?: string; tie?: string; shoes?: boolean;
  armor?: {kind: 'scale' | 'plate'; mirror?: string; color: string; edge: string; shoulder?: boolean; skirt?: number; bows?: string};
  hat: {kind: string; color: string; trim?: string};
};
/** what stays the same in a person, whatever they wear or feel */
export type Look = {skin?: string; hair?: string; brow?: number; browLen?: number; eye?: number; beard?: string; scar?: boolean; jaw?: number; head?: number};
export type Feel = {brow: number; lift: number; eye: number; lid: number; gaze: number[]; curve: number; open: number; wide: number; skew: number; sweat: number; tear: number};
export const CALM: Feel = {brow: 0, lift: 0, eye: 1, lid: 0, gaze: [0, 0], curve: 0, open: 0, wide: 1, skew: 0, sweat: 0, tear: 0};

const INK = '#1d1a22';
const cl = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sm = (t: number) => { t = cl(t); return t * t * (3 - 2 * t); };
const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const mixP = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const S = (p: Pt) => p[0].toFixed(1) + ',' + p[1].toFixed(1);
const poly = (q: Pt[]) => q.map((v, i) => (i ? 'L' : 'M') + S(v)).join('');
/** darker (k < 1) or lighter (k > 1) */
export const tone = (hex: string, k: number) => '#' + [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(cl(k <= 1 ? v * k : v + (255 - v) * (k - 1), 0, 255)).toString(16).padStart(2, '0'); }).join('');

const full = (a: any): Feel => ({...CALM, ...(a || {})});
const mix = (a: Feel, b: Feel, w: number): Feel => { const o: any = {}; for (const k of Object.keys(CALM) as (keyof Feel)[]) o[k] = k === 'gaze' ? [0, 1].map((i) => a.gaze[i] + (b.gaze[i] - a.gaze[i]) * w) : (a[k] as number) + ((b[k] as number) - (a[k] as number)) * w; return o; };
/** The feeling at time t (seconds): acts carry face = {...} (kept until the next one), changing over 0.3 s; faceAt = seconds into the act. */
export function feelAt(acts: any[], secs: (a: any) => number, t: number, first?: any): Feel {
  let cur = full(first), t0 = 0;
  for (const a of acts || []) {
    if (a.face) { const s = t - t0 - (a.faceAt ?? 0); if (s > 0) cur = mix(cur, full(a.face), sm(s / 0.3)); }
    t0 += secs(a);
  }
  return cur;
}

const Nose: React.FC<{skin: string}> = ({skin}) => <g><path d="M26,-8 L34.5,-6 Q36,1 41,5.5 Q42,10.5 33,10.5 L26,10Z" fill={skin} /><path d="M34.8,-7 Q36,1 41,5.5 Q42.5,10.5 34,10.8" fill="none" stroke={INK} strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round" /></g>;
/** Eyes, brows, mouth, beard. The face looks where the body goes: a profile (turn = 0: nose, one eye, one brow, half a mouth).
 *  turn up to 1 brings it round to us, only for somebody who speaks to the audience. Units: the head is a circle of radius 35. */
export const Face: React.FC<{k: Look; e: Feel; f: number; talk?: boolean; flip?: boolean; turn?: number}> = ({k, e, f, talk, flip, turn = 0}) => {   // flip: he faces left, the picture is mirrored: a scar stays on his own right cheek
  const T = cl(turn), at = (p: number, q: number) => p + (q - p) * T;
  const blink = ((f % 97) + 97) % 97 < 4 && e.eye < 1.25 ? 0.12 : 1;
  const hair = k.hair ?? '#2a2228', skin = k.skin ?? '#fbf3e6', bw = k.brow ?? 5, bl = k.browLen ?? 8, es = k.eye ?? 1, pale = parseInt(hair.slice(1, 3), 16) > 150;   // white hair needs an outline on a white face
  const ring = e.eye > 1.15;
  const eye = (id: string, x: number, w: number) => {
    const h = 7 * e.eye * es * blink;
    return <g key={'eye' + id} transform={`translate(${x},-3)`}>
      {ring && <ellipse rx={7 * w} ry={h + 1.2} fill="#fff" stroke={INK} strokeWidth={1.8} />}
      <ellipse cx={e.gaze[0] * w + (ring ? (1 - T) * 1.8 : 0)} cy={e.gaze[1]} rx={(ring ? 3.6 : 4.3) * w} ry={Math.max(0.9, ring ? 4.8 * blink : h)} fill={INK} />
      {e.lid > 0.1 && <path d={`M${-8 * w},${7 - 5.5 * e.lid} Q0,${1 - 7 * e.lid} ${8 * w},${7 - 5.5 * e.lid} L${8 * w},9 L${-8 * w},9Z`} fill={skin} />}
      {e.lid > 0.1 && <path d={`M${-7 * w},${6 - 4 * e.lid} Q0,${1 - 7 * e.lid} ${7 * w},${6 - 4 * e.lid}`} stroke={INK} strokeWidth={3} fill="none" strokeLinecap="round" />}
    </g>;
  };
  // the inner end of a brow is the one next to the nose
  const brow = (id: string, x: number, side: number, w: number) => <g key={'brow' + id} transform={`translate(${x},${-16 - e.lift * 0.8 - (side < 0 ? e.skew * 5 : 0)}) rotate(${-side * e.brow}) scale(${w},1)`} fill="none" strokeLinecap="round">
    {pale && <path d={`M${-bl},0.8 Q0,-3.5 ${bl},0.4`} stroke={INK} strokeWidth={bw + 3.4} />}<path d={`M${-bl},0.8 Q0,-3.5 ${bl},0.4`} stroke={hair} strokeWidth={bw} /></g>;
  const op = cl(e.open + (talk ? 0.25 + 0.45 * Math.abs(Math.sin(f * 0.52) * Math.sin(f * 0.23 + 1)) : 0)), c = e.curve * 5;
  // the mouth: the far half goes round the edge of the face in profile
  const mx = at(31, 12), ml = at(15, 8.5) * e.wide, mr = at(0, 7.6) * e.wide;
  const L: Pt = [-ml, -c - (e.skew ? 1 : 0)], R: Pt = [mr, -c * at(0.15, 1) - e.skew * 4 * T];
  const beard = k.beard ?? 'none', far = cl((T - 0.35) / 0.65);
  const long: Record<string, string> = T < 0.5 ? {long: 'M0,17 Q10,27 20,26 Q28,26 33,20 Q42,48 33,82 Q28,92 22,84 Q4,52 0,17Z', short: 'M-12,2 Q-8,22 8,25 L16,25 Q26,28 34,21 Q42,32 32,45 Q20,52 6,42 Q-12,28 -12,2Z'}
    : {long: 'M-14,18 Q-8,30 6,31 Q22,32 30,18 Q32,48 16,84 Q10,92 6,84 Q-12,50 -14,18Z', short: 'M-26,8 Q-20,24 -4,25 L4,22 Q12,27 20,22 L30,14 Q31,32 18,45 Q8,51 -4,43 Q-22,32 -26,8Z'};
  return <g>
    {long[beard] && <path d={long[beard]} fill={hair} stroke={INK} strokeWidth={4} strokeLinejoin="round" />}
    {T < 0.5 ? <Nose skin={skin} />
      : <path d="M14,1 q4,5 -1,7" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" opacity={0.75} />}
    {eye('n', at(19, -1), at(0.86, 1))}{far > 0 && eye('f', at(36, 23), 0.82 * far)}
    {brow('n', at(18, -2), -1, at(1.08, 1))}{far > 0 && brow('f', at(34, 22), 1, 0.8 * far)}
    <g transform={`translate(${mx},19)`}>
      {op > 0.06 ? <path d={`M${S(L)} Q${(L[0] + R[0]) / 2},${-c * 0.2 - 3 * op} ${S(R)} Q${R[0] + at(-1, -1)},${5 + 9 * op} ${(L[0] + R[0]) / 2},${4 + 9 * op} Q${L[0] * 0.8},${5 + 9 * op} ${S(L)}Z`} fill="#6a2226" stroke={INK} strokeWidth={2.8} strokeLinejoin="round" />
        : <path d={`M${S(L)} Q${(L[0] + R[0]) / 2},${c * 0.9} ${S(R)}`} stroke={INK} strokeWidth={3.4} fill="none" strokeLinecap="round" />}
    </g>
    {(beard === 'moustache' || beard === 'short') && <path d={T < 0.5 ? 'M33,13 Q22,10 11,18' : 'M12,11 Q4,9 -5,16 M12,11 Q20,9 27,15'} stroke={hair} strokeWidth={4.6} fill="none" strokeLinecap="round" />}
    {k.scar && (!flip || T >= 0.5) && <path d={T < 0.5 ? 'M4,-3 L8,11' : flip ? 'M31,-6 L28,11' : 'M-16,-9 L-10,12 M-18,3 l9,-3'} stroke="#b0524a" strokeWidth={2.8} fill="none" strokeLinecap="round" />}
    {e.sweat > 0.2 && <path d={`M${at(0, -20)},${-14 + ((f * 0.5) % 16)} q-5,8 0,10 q5,-2 0,-10z`} fill="#bfe3f5" stroke={INK} strokeWidth={1.8} opacity={e.sweat} />}
    {e.tear > 0.2 && <path d={`M${at(16, -3)},${8 + ((f * 0.6) % 18)} q-4,7 0,9 q4,-2 0,-9z`} fill="#bfe3f5" stroke={INK} strokeWidth={1.6} opacity={e.tear} />}
  </g>;
};

/** Hair and hat, in head units (radius 35, facing right). */
export const Hat: React.FC<{hat: Costume['hat']; hair: string}> = ({hat, hair}) => {
  const st = {stroke: INK, strokeWidth: 4.5, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const}, t = hat.trim ?? '#c79a3e', c = hat.color;
  const cap = <path d="M25,-27 Q4,-24 -10,-15 Q-19,-6 -20,12 Q-31,10 -35,-2 Q-39,-24 -20,-35 Q4,-46 25,-27Z" fill={hair} {...st} />;
  if (hat.kind === 'forked') return <g>{cap}
    <path d="M-10,-46 Q-22,-66 -46,-68 Q-58,-68 -62,-58 Q-50,-58 -44,-50 Q-38,-40 -26,-34Z" fill={tone(c, 0.8)} {...st} /><path d="M8,-46 Q-2,-72 -26,-78 Q-40,-80 -46,-70 Q-32,-70 -24,-60 Q-18,-50 -12,-42Z" fill={c} {...st} /><path d="M2,-50 Q-8,-68 -30,-73" stroke={t} strokeWidth={3} fill="none" />
    <path d="M-34,-22 Q-30,-48 0,-51 Q22,-50 29,-29 Q0,-38 -34,-22Z" fill={c} {...st} /><path d="M-31,-26 Q0,-41 27,-31" stroke={t} strokeWidth={4} fill="none" /></g>;
  if (hat.kind === 'long') return <g>{cap}<circle cx={-14} cy={-38} r={11} fill={hair} {...st} />
    <path d="M20,-34 L26,-42 L-40,-68 L-52,-58 L-44,-48Z" fill={c} {...st} /><path d="M18,-38 L-42,-60" stroke={t} strokeWidth={3} /></g>;
  if (hat.kind === 'tall') return <g>{cap}<path d="M-24,-34 Q-36,-62 -52,-84 Q-40,-98 -22,-92 Q0,-70 14,-38 Q-4,-46 -24,-34Z" fill={c} {...st} /><path d="M-14,-40 Q-22,-66 -38,-90 M2,-42 Q-8,-66 -26,-90" stroke={tone(c, 1.35)} strokeWidth={2.6} fill="none" /><path d="M-27,-40 Q-4,-51 16,-40" stroke={t} strokeWidth={6} fill="none" /><circle cx={-6} cy={-47} r={4.5} fill={t} stroke={INK} strokeWidth={2.4} /></g>;
  if (hat.kind === 'helmet') return <g><path d="M30,-20 Q26,-50 -4,-52 Q-38,-48 -38,-8 L-34,20 L-18,18 L-16,-12Z" fill={c} {...st} /><path d="M-34,-14 Q0,-26 29,-20" stroke={t} strokeWidth={4} fill="none" /></g>;
  if (hat.kind === 'jinxian') return <g>{cap}<path d="M-34,-20 L-38,8 L-27,12 L-22,-12Z" fill={tone(c, 0.8)} {...st} /><path d="M27,-27 L37,-78 L-36,-47 L-37,-16 Q-6,-40 27,-27Z" fill={c} {...st} /><path d="M30,-68 L-30,-42 M29,-58 L-31,-34" stroke={t} strokeWidth={3} /><path d="M-36,-20 Q-4,-42 28,-29" stroke={t} strokeWidth={5} fill="none" /></g>;
  if (hat.kind === 'wubian') return <g>{cap}<path d="M29,-24 Q34,-62 -2,-66 Q-40,-64 -41,-22 L-37,14 L-25,12 Q-23,-13 -8,-19 Q10,-27 29,-24Z" fill={c} {...st} /><path d="M-30,-50 L20,-32 M-14,-60 L28,-44 M-38,-34 L0,-22 M-34,-22 L8,-62 M-20,-16 L24,-54" stroke={tone(c, 1.35)} strokeWidth={1.8} /><path d="M-39,-14 Q-6,-34 29,-26" stroke={t} strokeWidth={7} fill="none" /></g>;
  if (hat.kind === 'futou') return <g>{cap}<path d="M-36,-14 Q-54,-6 -52,26 M-33,-10 Q-44,6 -40,34" stroke={INK} strokeWidth={10} fill="none" strokeLinecap="round" /><path d="M-36,-14 Q-54,-6 -52,26 M-33,-10 Q-44,6 -40,34" stroke={c} strokeWidth={5} fill="none" strokeLinecap="round" />
    <path d="M28,-25 Q32,-48 10,-51 Q6,-76 -18,-73 Q-44,-68 -40,-30 L-36,2 L-25,6 Q-22,-11 -9,-18 Q8,-27 28,-25Z" fill={c} {...st} /><path d="M10,-51 Q-8,-52 -24,-40 M-39,-20 Q-8,-34 28,-28" stroke={tone(c, 1.35)} strokeWidth={2.6} fill="none" /></g>;
  if (hat.kind === 'dome') return <g>{cap}<path d="M-4,-54 Q-10,-78 -34,-84 Q-24,-92 -8,-86 Q8,-78 4,-54Z" fill={t} {...st} /><path d="M31,-20 Q30,-56 -2,-58 Q-39,-55 -40,-14 L-52,28 Q-34,38 -16,30 L-17,-6 Q4,-22 31,-20Z" fill={c} {...st} /><path d="M-40,-14 Q-4,-34 31,-22" stroke={t} strokeWidth={6} fill="none" /><path d="M-43,2 L-18,8 M-47,15 L-17,20" stroke={tone(c, 0.6)} strokeWidth={3} /></g>;
  if (hat.kind === 'wrap') return <g>{cap}<path d="M-34,-22 L-58,-34 L-52,-18 L-60,-4 L-34,-14Z" fill={tone(c, 0.82)} {...st} /><path d="M28,-24 Q14,-54 -14,-50 Q-42,-44 -39,-6 Q-20,-18 -2,-22 Q12,-27 28,-24Z" fill={c} {...st} /><path d="M20,-34 Q-10,-40 -34,-20" stroke={tone(c, 0.7)} strokeWidth={3} fill="none" /></g>;
  const short = <path d="M29,-19 Q38,-45 6,-47 Q-38,-47 -38,-6 L-34,12 L-23,8 Q-24,-8 -13,-15 Q2,-12 12,-22 Q20,-17 29,-19Z" fill={hair} {...st} />;
  if (hat.kind === 'short') return short;
  if (hat.kind === 'peaked') return <g>{short}<path d="M-38,-18 Q-50,-54 -8,-60 Q38,-66 39,-40 L32,-24 Q-4,-36 -38,-18Z" fill={c} {...st} /><path d="M-38,-19 Q-4,-38 32,-26" stroke={INK} strokeWidth={13} fill="none" /><path d="M-38,-19 Q-4,-38 32,-26" stroke={t} strokeWidth={6} fill="none" /><path d="M26,-29 Q50,-26 54,-14 Q40,-18 28,-17Z" fill={tone(c, 0.55)} {...st} /></g>;
  if (hat.kind === 'mian') return <g>{cap}<path d="M-20,-34 L-18,-58 L22,-54 L20,-32Z" fill={c} {...st} /><path d="M-44,-66 L46,-54" stroke={INK} strokeWidth={13} /><path d="M-44,-66 L46,-54" stroke={t} strokeWidth={6} />{[-40, 38, 44].map((x) => <path key={x} d={`M${x},-58 v22`} stroke={t} strokeWidth={4} strokeDasharray="3 4" />)}</g>;
  if (hat.kind === 'bun') return <g>{cap}<circle cx={-34} cy={-20} r={15} fill={hair} {...st} /><path d="M-50,-30 L-20,-14" stroke={c} strokeWidth={5} strokeLinecap="round" /></g>;
  if (hat.kind === 'none') return cap;
  return <g>{cap}<circle cx={-10} cy={-46} r={13} fill={hair} {...st} /><path d="M-22,-37 Q-10,-32 2,-38" stroke={INK} strokeWidth={9} fill="none" strokeLinecap="round" /><path d="M-22,-37 Q-10,-32 2,-38" stroke={c} strokeWidth={5} fill="none" strokeLinecap="round" /></g>;
};

type FrameLike = {hip: Pt; chest: Pt; neck: Pt; head: Pt; headA: number; spA: number; look: number; arms: Pt[][]; legs: Pt[][]; soles: number[]};

/** The whole dressed person. `was` = the same person a moment ago (cloth hangs behind the movement); G = height of the ground. */
export const Dressed: React.FC<{F: FrameLike; was: FrameLike; f: number; c: Costume; k: Look; e: Feel; wide?: number; talk?: boolean; held?: React.ReactNode; G: (x: number) => number; plain?: boolean; flip?: boolean; turn?: number}> =
({F, was, f, c, k, e, wide = 1, talk, held, G, plain, flip, turn = 0}) => {
  const uid = 'wd' + React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const skin = k.skin ?? '#fbf3e6', B = 27 * wide, vx = cl((F.hip[0] - was.hip[0]) / 5, -14, 14), wind = Math.sin(f * 0.07) * 2;
  const o = (w: number, col: string, d: string, key?: string) => <g key={key} fill="none" strokeLinecap="round" strokeLinejoin="round"><path d={d} stroke={INK} strokeWidth={w + 9} /><path d={d} stroke={col} strokeWidth={w} /></g>;
  // ---- legs
  const foot = (an: Pt, so: number) => { const a = (so * Math.PI) / 180, r = (x: number, y: number): Pt => [an[0] + x * Math.cos(a) + y * Math.sin(a), an[1] - x * Math.sin(a) + y * Math.cos(a)]; return poly([r(-1, 3), r(20, 5)]); };
  const leg = (i: number) => { const l = F.legs[i], d = i ? 0.72 : 1, m = mixP(l[1], l[2], 0.25); return <g>{o(27 * wide, tone(c.pants, d), poly([l[0], l[1], l[2]]))}{o(22, tone(c.boots, d), foot(l[2], F.soles[i]))}<path d={c.shoes ? '' : poly([m, l[2]])} stroke={tone(c.boots, d)} strokeWidth={27 * wide} strokeLinecap="round" /></g>; };
  // ---- the skirt of the coat: wraps whatever the legs do, down to `len` of their length
  const onLeg = (l: Pt[], u: number): Pt => (u < 0.5 ? mixP(l[0], l[1], u * 2) : mixP(l[1], l[2], u * 2 - 1));
  const hang = (len: number, flare: number, pad = 0): {front: Pt[]; back: Pt[]} => {
    const front: Pt[] = [], back: Pt[] = [], N = 6;
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * len, q = [onLeg(F.legs[0], u), onLeg(F.legs[1], u)], r = B - 1 + pad + flare * 26 * (u / 0.6) ** 1.3, lag = -vx * 1.7 * (u / 0.6) ** 1.5 + wind * u;
      const a = q[0][0] > q[1][0] ? q[0] : q[1], b = q[0][0] > q[1][0] ? q[1] : q[0], y = (q[0][1] + q[1][1]) / 2;
      const fx = a[0] + r + Math.min(0, lag) * 0.4, bx = b[0] - r + lag;
      front.push([fx, Math.min(a[1] * 0.6 + y * 0.4, G(fx) - 3)]); back.push([bx, Math.min(b[1] * 0.6 + y * 0.4, G(bx) - 3)]);
    }
    return {front, back};
  };
  const cloth = (h: {front: Pt[]; back: Pt[]}, sag = 7) => { const a = h.front[h.front.length - 1], b = h.back[h.back.length - 1], m = mixP(a, b, 0.5); return poly(h.front) + ` Q${S([m[0], Math.min(m[1] + sag, G(m[0]) - 1)])} ${S(b)}` + h.back.slice(0, -1).reverse().map((p) => 'L' + S(p)).join('') + 'Z'; };
  const sk = hang(c.len, c.flare), ar = c.armor?.skirt ? hang(c.armor.skirt, 0.55, 3) : null;
  const hemLine = (h: {front: Pt[]; back: Pt[]}, i: number) => { const n = h.front.length - 1, a = mixP(h.front[n], h.front[n - 1], i), b = mixP(h.back[n], h.back[n - 1], i), m = mixP(a, b, 0.5); return `M${S(a)} Q${S([m[0], m[1] + 7])} ${S(b)}`; };
  // ---- the trunk, in its own frame: hips at the origin, up = -y, front = +x
  const T = Math.atan2(F.neck[0] - F.hip[0], F.hip[1] - F.neck[1]) * 180 / Math.PI, TL = Math.hypot(F.neck[0] - F.hip[0], F.neck[1] - F.hip[1]);
  const bend = (() => { const a = (-T * Math.PI) / 180, dx = F.chest[0] - F.hip[0], dy = F.chest[1] - F.hip[1]; return dx * Math.cos(a) - dy * Math.sin(a); })();
  const trunk = `M${-B},4 Q${-B + bend * 1.6 - 2},${-TL * 0.5} ${-B * 0.86},${-TL + 12} Q${-B * 0.6},${-TL - 6} 0,${-TL - 5} Q${B * 0.6},${-TL - 6} ${B * 0.86},${-TL + 12} Q${B + bend * 1.6 + 3},${-TL * 0.5} ${B},4 Q0,12 ${-B},4Z`;
  const rows: React.ReactNode[] = [];
  if (c.armor) {
    const sc = c.armor.kind === 'scale', h = sc ? 11 : 16, w = sc ? 11 : 15;
    for (let y = -TL + 14, r = 0; y < 6; y += h, r++) for (let x = -B - 8 + (sc && r % 2 ? w / 2 : 0); x < B + 12; x += w)
      rows.push(sc ? <path key={x + '_' + y} d={`M${x},${y} q${w / 2},${h * 1.25} ${w},0`} stroke={tone(c.armor.color, 1.38)} strokeWidth={1.9} fill="none" />
        : <g key={x + '_' + y}><rect x={x} y={y} width={w} height={h} stroke={tone(c.armor.color, 0.55)} strokeWidth={2} fill={r % 2 ? tone(c.armor.color, 1.1) : 'none'} /><circle cx={x + w / 2} cy={y + 4} r={1.6} fill={c.armor.edge} /></g>);
  }
  if (c.armor?.mirror) [[B * 0.5, 17], [-B * 0.72, 15]].forEach(([x, w], i) => rows.push(<g key={'m' + i + '_0'}><ellipse cx={x} cy={-TL * 0.52} rx={w} ry={21} fill={c.armor!.mirror} stroke={INK} strokeWidth={4} /><path d={`M${x - w * 0.5},${-TL * 0.52 - 6} q${w * 0.4},-9 ${w * 0.8},-6`} stroke="#fff" strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.8} /></g>));
  // ---- how the coat closes. cross: to its wearer's right, the edge we see runs from the neck down to the front
  const V = (x: number, y: number) => `${x.toFixed(1)},${(y * TL).toFixed(1)}`, kind = c.collar ?? 'cross', line = (d: string, col: string, w: number) => <path d={d} stroke={col} strokeWidth={w} fill="none" strokeLinejoin="round" strokeLinecap="round" />;
  const neck = kind === 'round' ? <g>{line(`M-22,${-TL - 1} Q4,${-TL + 15} 26,${-TL + 1}`, INK, 15)}{line(`M-22,${-TL - 1} Q4,${-TL + 15} 26,${-TL + 1}`, c.trim, 8)}{line(`M${V(B * 0.45, -0.86)} L${V(B * 0.4, 0)}`, tone(c.robe, 0.7), 3)}</g>
    : kind === 'suit' ? <g><path d={`M0,${-TL - 8} L${V(B * 0.86, -0.42)} L${B + 8},${-TL - 8}Z`} fill={c.inner} />{c.tie && line(`M${V(B * 0.72, -0.98)} L${V(B * 0.92, -0.46)}`, c.tie, 8)}{line(`M-3,${-TL - 8} L${V(B * 0.86, -0.42)} L${V(B * 0.8, 0.1)}`, tone(c.robe, 0.55), 4)}{line(`M${V(2, -0.98)} L${V(B * 0.12, -0.76)} L${V(B * 0.4, -0.74)}`, tone(c.robe, 0.55), 3.4)}<circle cx={B * 0.72} cy={-TL * 0.3} r={3} fill={tone(c.robe, 0.45)} /></g>
    : kind === 'open' ? <g><path d={`M${B * 0.1},${-TL - 8} L${B * 0.42},14 L${B + 8},14 L${B + 8},${-TL - 8}Z`} fill={c.inner} />{line(`M${B * 0.1},${-TL - 8} L${B * 0.42},14`, INK, 4)}{line(`M-20,${-TL + 2} Q-4,${-TL + 14} ${B * 0.16},${-TL + 12}`, c.trim, 9)}</g>
    : kind === 'stand' ? <g>{line(`M-22,${-TL} Q4,${-TL + 9} 26,${-TL}`, INK, 17)}{line(`M-22,${-TL} Q4,${-TL + 9} 26,${-TL}`, c.trim, 10)}{line(`M${V(B * 0.6, -0.9)} L${V(B * 0.6, 0.1)}`, tone(c.robe, 0.6), 3.4)}{[-0.74, -0.52, -0.3].map((y) => <circle key={y} cx={B * 0.76} cy={y * TL} r={3.6} fill={c.inner} stroke={INK} strokeWidth={1.6} />)}<path d={`M${V(-B * 0.2, -0.68)} h${B * 0.55} v13 h${-B * 0.55}Z`} fill="none" stroke={tone(c.robe, 0.6)} strokeWidth={3} /></g>
    : <g><path d={`M${-6},${-TL - 8} L${B * 0.55},${-TL * 0.62} L${B + 6},${-TL - 8}Z`} fill={c.inner} />{line(`M${-12},${-TL - 8} L${B * 0.6},${-TL * 0.58} L${B * 0.15},${-8}`, c.trim, 8)}</g>;
  // ---- arms
  const arm = (i: number) => {
    const [s, el, ha] = F.arms[i] as [Pt, Pt, Pt], d = i ? 0.74 : 1, col = tone(c.robe, d), hand = o(25, tone(skin, i ? 0.8 : 1), poly([ha, add(ha, [0.1, 0])]));
    if (c.sleeve === 'wide') {
      const L = Math.hypot(ha[0] - el[0], ha[1] - el[1]) || 1, n: Pt = [-(ha[1] - el[1]) / L, (ha[0] - el[0]) / L], dn = n[1] >= 0 ? 1 : -1, w0: Pt = [n[0] * 13 * dn, n[1] * 13 * dn];
      const cu = mixP(el, ha, 0.93), low: Pt = [cu[0] - vx * 1.4 + w0[0] * 1.4, cu[1] + 52 + w0[1] * 0.4], lo2: Pt = [el[0] + w0[0] - vx, el[1] + w0[1] + 14];
      const bell = `M${S(add(el, [-w0[0], -w0[1]]))} L${S(add(cu, [-w0[0], -w0[1]]))} L${S(low)} Q${S(mixP(low, lo2, 0.5))} ${S(lo2)}Z`;
      return <g>{hand}{o(29, col, poly([s, el]))}<path d={bell} fill={col} stroke={INK} strokeWidth={4.5} strokeLinejoin="round" /><path d={`M${S(add(cu, [-w0[0] * 0.85, -w0[1] * 0.85]))} L${S(mixP(low, cu, 0.05))}`} stroke={tone(c.trim, d)} strokeWidth={8} strokeLinecap="round" /><path d={poly([s, el])} stroke={col} strokeWidth={26} strokeLinecap="round" /></g>;
    }
    const cu = mixP(el, ha, 0.72), pad = c.armor?.shoulder ? mixP(s, el, 0.62) : null;
    return <g>{hand}{o(26 * wide, col, poly([s, el, mixP(el, ha, 0.8)]))}<path d={poly([cu, mixP(el, ha, 0.86)])} stroke={tone(c.cuff ?? c.trim, d)} strokeWidth={26 * wide} />
      {pad && <g>{o(33 * wide, tone(c.armor!.color, d), poly([s, pad]))}{[0.25, 0.55, 0.85].map((u) => { const p = mixP(s, pad, u), L = Math.hypot(pad[0] - s[0], pad[1] - s[1]) || 1, n: Pt = [-(pad[1] - s[1]) / L * 16 * wide, (pad[0] - s[0]) / L * 16 * wide]; return <path key={u} d={poly([add(p, n), add(p, [-n[0], -n[1]])])} stroke={tone(c.armor!.edge, d)} strokeWidth={2.6} />; })}</g>}</g>;
  };
  // ---- the cape: from the shoulders, trailing
  const capeD = (() => {
    if (!c.cape) return '';
    const a = add(F.neck, [-6, 10]), hem = mixP(F.legs[0][1], F.legs[0][2], 0.45), hy = Math.min(F.hip[1] + 118, G(F.hip[0] - 50) - 6);
    const b: Pt = [F.hip[0] - B - 34 - vx * 6 + Math.sin(f * 0.09) * 5, hy], b2: Pt = [F.hip[0] - 6 - vx * 2, hy + (hem[1] > hy ? 4 : 0)], m: Pt = [Math.min(F.hip[0], F.neck[0]) - B - 20 - vx * 3, F.hip[1] - 20];
    return `M${S(add(a, [18, 0]))} L${S(add(a, [-B + 2, 2]))} Q${S(m)} ${S(b)} Q${S(add(mixP(b, b2, 0.5), [0, 9 + Math.sin(f * 0.11) * 3]))} ${S(b2)} L${S(add(F.hip, [0, -20]))}Z`;
  })();
  const hs = (k.head ?? 1) * 1.14, hair = k.hair ?? '#2a2228', hd: Pt = [F.head[0], F.head[1] - 5];
  const jaw = 35 * (k.jaw ?? 1);
  return <g>
    <defs><clipPath id={uid}><path d={trunk} /></clipPath></defs>
    {c.cape && <path d={capeD} fill={tone(c.cape, 0.72)} stroke={INK} strokeWidth={5} strokeLinejoin="round" />}
    {arm(1)}{leg(1)}{leg(0)}
    <path d={cloth(sk)} fill={c.robe} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
    <path d={hemLine(sk, 0.2)} stroke={c.collar === 'round' ? tone(c.robe, 0.72) : c.trim} strokeWidth={8} fill="none" />
    <path d={`M${S([F.hip[0] + 8, F.hip[1]])} L${S(mixP(sk.front[6], sk.back[6], 0.3))}`} stroke={c.len > 0.8 && c.collar !== 'round' ? c.trim : tone(c.robe, 0.7)} strokeWidth={c.len > 0.8 && c.collar !== 'round' ? 7 : 3} fill="none" />
    <path d={`M${S([F.hip[0] - 10, F.hip[1] + 10])} L${S(mixP(sk.front[6], sk.back[6], 0.72))}`} stroke={tone(c.robe, 0.7)} strokeWidth={3} fill="none" />
    {ar && <g><path d={cloth(ar, 5)} fill={c.armor!.color} stroke={INK} strokeWidth={5} strokeLinejoin="round" />{[1, 0.55].map((u) => <path key={u} d={(() => { const j = Math.round(6 * u) as number, a = ar.front[j], b = ar.back[j]; return `M${S(add(a, [-3, -4]))} Q${S(add(mixP(a, b, 0.5), [0, 3]))} ${S(add(b, [3, -4]))}`; })()} stroke={c.armor!.edge} strokeWidth={3} fill="none" />)}
      {[0.2, 0.4, 0.6, 0.8].map((u) => <path key={u} d={poly([mixP(ar.front[1], ar.back[1], u), mixP(ar.front[6], ar.back[6], u)])} stroke={tone(c.armor!.color, 0.55)} strokeWidth={2.4} />)}</g>}
    {o(22, skin, poly([F.neck, hd]))}
    <g transform={`translate(${F.hip[0]},${F.hip[1]}) rotate(${T})`}>
      <path d={trunk} fill={c.robe} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <g clipPath={`url(#${uid})`}>
        {/* the coat closes to its wearer's right: the edge we see runs from the neck down to the front */}
        {neck}
        {c.armor && <g><path d={`M${-B - 9},${-TL + 20} Q0,${-TL + 34} ${B + 9},${-TL + 22} L${B + 9},14 L${-B - 9},14Z`} fill={c.armor.color} /><g style={{clipPath: `inset(0)`}}>{rows.filter((r: any) => Number(String(r.key).split('_')[1]) > -TL + 24)}</g>
          <path d={`M${-B - 9},${-TL + 20} Q0,${-TL + 34} ${B + 9},${-TL + 22}`} stroke={c.armor.edge} strokeWidth={5} fill="none" /></g>}
        {c.belt && <g><path d={`M${-B - 6},-3 Q0,6 ${B + 6},-3`} stroke={INK} strokeWidth={16} fill="none" /><path d={`M${-B - 6},-3 Q0,6 ${B + 6},-3`} stroke={c.belt} strokeWidth={9} fill="none" /></g>}
      </g>
      {c.armor?.bows && [[B * 0.5, -TL * 0.66], [-B * 0.62, -TL * 0.7]].map(([x, y], i) => <g key={i} transform={`translate(${x},${y})`}><path d="M0,0 L-11,-7 L-10,6Z M0,0 L11,-7 L10,6Z" fill={c.armor!.bows} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" /><path d={`M0,2 l-5,${17 + wind} M0,2 l5,${18 - wind}`} stroke={c.armor!.bows} strokeWidth={4} strokeLinecap="round" /></g>)}
      <path d={trunk} fill="none" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
    </g>
    <g transform={`translate(${hd[0]},${hd[1]}) rotate(${F.headA - 6}) scale(${F.look * hs},${hs})`}>
      <path d={`M0,-35 C22,-35 36,-18 35,2 C34,20 ${jaw * 0.62},36 4,36 C${-jaw * 0.75},36 -35,20 -35,0 C-35,-20 -20,-35 0,-35Z`} fill={skin} stroke={INK} strokeWidth={4.6} />
      
      {plain ? <g><Nose skin={skin} /><ellipse cx={19} cy={-2} rx={3.9} ry={6} fill={INK} /></g> : <Face k={k} e={e} f={f} talk={talk} flip={flip !== F.look < 0} turn={turn} />}
      <Hat hat={c.hat} hair={hair} />
      <path d={turn < 0.5 ? 'M-9,-3 q-9,-4 -9,6 q1,9 9,6 q4,-6 0,-12' : 'M-20,-1 q-9,-3 -8,6 q2,8 9,5'} fill={skin} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
    </g>
    {held}
    {arm(0)}
  </g>;
};
