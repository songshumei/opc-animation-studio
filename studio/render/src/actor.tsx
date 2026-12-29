import React, {useMemo} from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {SceneProps} from './theme';
import LIB from './actor-motions.json';

/**
 * 会演戏的小人 actor (2026-12-29): one figure that acts with its whole body, seen from the side. The movement comes from the
 * motion library (library/motions/motions.toml: real people, motion capture); this file gives it a body with its own
 * proportions, puts the feet (or knees, hands) on the ground and lets them carry the body, so nothing slides, and bends
 * the same movement by how heavy things are. No face to read: only a dot for an eye.
 *
 * params:
 *   slope   0.16         the ground: how much it rises to the right (0 = flat)
 *   mood    "dusk"       light: dusk | storm | dawn
 *   zoom    [1, 1.2]     camera, start and end (it follows the figure); lead = how far it looks ahead (px, 200)
 *   scarf   "#c8382c"
 *   basket  [30, 24]     sizes of the stones already in the basket on the back; leave out = no basket
 *   acts    one after another: [{do = "walk", secs = 2.4, load = 0.3, ...}]
 *     do     a motion of the library, or "hold" (stay as you are, breathing), or "stow" (stone from the hands into the basket)
 *     secs   how long (default: the clip once); rate = speed (1); mix = seconds to blend in (0.35)
 *     load   0..1 how heavy it is to carry on: stoops, sinks at the knees, shorter and slower steps
 *     lean, head   extra degrees forward (minus = back / up); look = -1 looks back over the shoulder
 *     arms   "straps" holds the basket straps | "free"
 *     swing  1.6     how far the arms swing (1 = as recorded)
 *     take   40      size of the stone the hands close on (motions with a grab event); it lies where the hands reach
 *     shed   0.5     seconds into this act when the basket slides off and rolls away down the slope
 */

type Pt = [number, number];
const CH: string[] = (LIB as any).channels;
type Motion = {fps: number; loop: boolean; events: Record<string, number>; frames: number[][]};
const MOTIONS: Record<string, Motion> = (LIB as any).motions;
export const ACTOR_MOTIONS = Object.keys(MOTIONS);
const I: Record<string, number> = Object.fromEntries(CH.map((c, i) => [c, i]));

// the body, px at scale 1
const L = {sp1: 58, sp2: 66, neck: 40, ua: 58, fa: 56, th: 84, sh: 82, headR: 35, legW: 31, armW: 23, body: 54, ink: 5};
const INK = '#1d1a22';
const rad = (d: number) => (d * Math.PI) / 180;
const cl = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sm = (t: number) => { t = cl(t); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const near = (a: number, b: number) => b + (((a - b + 540) % 360) + 360) % 360 - 180;   // a, turned to lie within 180 of b
const dn = (a: number, l: number): Pt => [Math.sin(rad(a)) * l, Math.cos(rad(a)) * l];
const up = (a: number, l: number): Pt => [Math.sin(rad(a)) * l, -Math.cos(rad(a)) * l];
const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const ANKLE = 15;                              // ankle above the sole
const FLAT = MOTIONS.stand ? (MOTIONS.stand.frames[0][I.nft] + MOTIONS.stand.frames[0][I.fft]) / 2 : 65;

type Act = {do: string; secs?: number; rate?: number; mix?: number; load?: number; lean?: number; head?: number; look?: number; arms?: string; swing?: number; take?: number; shed?: number};
type Frame = {
  hip: Pt; chest: Pt; neck: Pt; head: Pt; headA: number; spA: number; look: number;
  arms: [Pt, Pt, Pt][]; legs: [Pt, Pt, Pt][]; soles: number[];      // [near, far]
  scarf: Pt[]; hand: Pt; low: Pt[];
};
type Stone = {r: number; grab: number; stow: number; slot: number; at: Pt; seed: number};
type Show = {frames: Frame[]; stones: Stone[]; shed: number; impact: number[]; slip: number};

/** two bones from a to b; side = +1 bends forward (knee), -1 backward (elbow) */
const ik = (a: Pt, b: Pt, l1: number, l2: number, side: number): Pt => {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = cl(Math.hypot(dx, dy), Math.abs(l1 - l2) + 1, l1 + l2 - 0.5);
  const base = Math.atan2(dx, dy), k = Math.acos(cl((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [a[0] + Math.sin(base + side * k) * l1, a[1] + Math.cos(base + side * k) * l1];
};

export function perform(P: any, dur: number, G: (x: number) => number): Show {
  const acts: Act[] = P.acts?.length ? P.acts : [{do: 'stand', secs: dur / 30}];
  const slopeA = (Math.atan(P.slope ?? 0) * 180) / Math.PI;
  const speed = (a: Act) => (a.rate ?? 1) * (1 - 0.32 * (a.load ?? 0));
  const secs = acts.map((a) => a.secs ?? (a.do === 'stow' ? 1.1 : a.do === 'hold' ? 1 : MOTIONS[a.do].frames.length / 30 / speed(a)));
  const start = secs.map((_, i) => secs.slice(0, i).reduce((x, y) => x + y, 0));
  // the plain movement of act k, s seconds after it began (it plays on past its end while the next one blends in)
  const raw = (k: number, s: number): number[] => {
    const a = acts[k];
    if (a.do === 'hold' || a.do === 'stow') return k ? blended(k - 1, secs[k - 1]) : MOTIONS.stand.frames[0];
    const m = MOTIONS[a.do];
    if (!m) throw new Error(`actor: no motion "${a.do}" (have: ${ACTOR_MOTIONS.join(', ')}, hold, stow)`);
    const n = m.frames.length, x = s * 30 * speed(a);
    const i = m.loop ? ((x % n) + n) % n : cl(x, 0, n - 1);
    const p = m.frames[Math.floor(i)], q = m.frames[m.loop ? (Math.floor(i) + 1) % n : Math.min(n - 1, Math.floor(i) + 1)];
    return p.map((v, j) => lerp(v, near(q[j], v), i % 1));
  };
  function blended(k: number, s: number): number[] {
    const b = raw(k, s), w = k ? sm(s / (acts[k].mix ?? 0.35)) : 1;
    if (w >= 1) return b;
    const a = raw(k - 1, secs[k - 1] + s);
    return a.map((v, j) => lerp(v, near(b[j], v), w));
  }
  const val = (k: number, s: number, f: (a: Act) => number, t = 0.5) => (k ? lerp(f(acts[k - 1]), f(acts[k]), sm(s / t)) : f(acts[0]));

  const frames: Frame[] = [];
  const stones: Stone[] = [];
  const start0: number[] = P.basket || [];
  let shed = 1e9;
  acts.forEach((a, k) => {
    const ev = MOTIONS[a.do]?.events;
    if (a.take && ev?.grab !== undefined) {
      const j = acts.findIndex((b, i) => i > k && b.do === 'stow');
      stones.push({r: a.take, grab: (start[k] + ev.grab / speed(a)) * 30, stow: j < 0 ? 1e9 : start[j] * 30, slot: start0.length + stones.length, at: [0, 0], seed: 90 + k});
    }
    if (a.shed !== undefined) shed = (start[k] + a.shed) * 30;
  });

  let X = P.x ?? 0, was = 0, slip = 0, slipN = 0;
  let last: {pts: Pt[]; w: number[]} | null = null;
  let rope: Pt[] = [], old: Pt[] = [];
  const hipY: number[] = [];
  const poses: any[] = [];
  for (let f = 0; f < dur; f++) {
    const t = f / 30;
    let k = 0;
    while (k < acts.length - 1 && t >= start[k + 1]) k++;
    const s = Math.min(t - start[k], secs[k] + (k === acts.length - 1 ? 1e9 : 0));
    const p = [...blended(k, s)];
    const load = val(k, s, (a) => a.load ?? 0), stoop = load;
    const br = Math.sin(t * (2.2 + load * 2.4)) * (1 + load * 2.2);
    // weight: the back gives first, then the knees; the head hangs; steps get short
    p[I.sp1] += 16 * stoop + (P.slope ? slopeA * 0.35 : 0) + val(k, s, (a) => a.lean ?? 0) * 0.5;
    p[I.sp2] += 32 * stoop + br * 0.9 + val(k, s, (a) => a.lean ?? 0);
    p[I.head] += 40 * stoop - br * 0.6 + val(k, s, (a) => a.head ?? 0);
    for (const c of 'nf') {
      p[I[c + 'th']] = p[I[c + 'th']] * (1 - 0.22 * stoop) + 17 * stoop;
      p[I[c + 'sh']] = p[I[c + 'sh']] * (1 - 0.12 * stoop) - 13 * stoop;
    }
    const sw = val(k, s, (a) => a.swing ?? 1);
    if (sw !== 1) for (const c of 'nf') { const d = p[I[c + 'ua']] * (sw - 1); p[I[c + 'ua']] += d; p[I[c + 'fa']] += d * 1.15; }
    // hands on the straps
    const st = val(k, s, (a) => (a.arms === 'straps' ? 1 : 0), 0.4);
    if (st > 0) for (const c of 'nf') {
      const o = c === 'f' ? 6 : 0;
      p[I[c + 'ua']] = lerp(p[I[c + 'ua']], near(p[I.sp2] * 0.6 - 18 + o, p[I[c + 'ua']]), st);
      p[I[c + 'fa']] = lerp(p[I[c + 'fa']], near(p[I.sp2] * 0.6 + 116 + o, p[I[c + 'fa']]), st);
    }
    // a stone goes from the hands over the shoulder into the basket
    if (acts[k].do === 'stow') {
      const q = cl(s / secs[k]), keys: [number, number, number][] = [[0, 0, 0], [0.18, 18, 104], [0.48, 112, 172], [0.68, 158, 236], [0.8, 160, 240], [1, 30, 70]];
      let i = 0;
      while (i < keys.length - 2 && q > keys[i + 1][0]) i++;
      const u = sm((q - keys[i][0]) / (keys[i + 1][0] - keys[i][0]));
      for (const c of 'nf') {
        const o = c === 'f' ? 8 : 0, g = (n: number, ch: string) => (n === 0 ? p[I[c + ch]] : keys[n][ch === 'ua' ? 1 : 2] + o);
        const a = lerp(g(i, 'ua'), g(i + 1, 'ua'), u), b = lerp(g(i, 'fa'), g(i + 1, 'fa'), u);
        p[I[c + 'ua']] = a; p[I[c + 'fa']] = b;
      }
      const bow = Math.sin(Math.PI * cl(q / 0.95));
      p[I.sp2] -= 9 * bow; p[I.sp1] -= 3 * bow; p[I.head] -= 6 * bow;
    }
    const spA = p[I.sp2];
    const chest = up(p[I.sp1], L.sp1), neck = add(chest, up(spA, L.sp2));
    const sh = add(chest, up(spA, L.sp2 - 12));
    const legs = (['n', 'f'] as const).map((c) => {
      const kn = dn(p[I[c + 'th']], L.th), an = add(kn, dn(p[I[c + 'sh']], L.sh));
      const so = p[I[c + 'ft']] - FLAT;                      // sole: 0 = flat, + = toes up
      const r = (x: number, y: number): Pt => [an[0] + x * Math.cos(rad(so)) + y * Math.sin(rad(so)), an[1] - x * Math.sin(rad(so)) + y * Math.cos(rad(so))];
      return {kn, an, so, heel: r(-9, ANKLE), toe: r(27, ANKLE)};
    });
    const arms = (['n', 'f'] as const).map((c) => { const el = add(sh, dn(p[I[c + 'ua']], L.ua)); return {el, ha: add(el, dn(p[I[c + 'fa']], L.fa))}; });
    // what touches the ground: the lowest of soles, knees, hands; whatever is down stays put and carries the body along
    const pts: Pt[] = [...legs.flatMap((l) => [l.heel, l.toe, [l.kn[0], l.kn[1] + L.legW / 2] as Pt]), ...arms.map((a) => [a.ha[0], a.ha[1] + 10] as Pt)];
    const low = Math.max(...pts.map((q) => q[1]));
    const w = pts.map((q, j) => (j === 2 || j === 5 ? 40 * Math.exp(-(low - q[1]) / 5) : Math.exp(-(low - q[1]) / 3.5)));   // 2, 5 = knees: once down, they carry
    if (last) {
      let sw = 0, sx = 0;
      // a toe that only drags along is not a support: trust the point that agrees with how the body was already moving
      pts.forEach((q, j) => { const d = q[0] - last!.pts[j][0], c = Math.min(w[j], last!.w[j]) * (0.004 + Math.exp(-Math.abs(-d - was) / 5)); sw += c; sx += c * d; });
      const dx = sw > 1e-6 ? -sx / sw : 0;
      X += dx; was = dx;
      pts.forEach((q, j) => { const c = Math.min(w[j], last!.w[j]); if (c > 0.5 && c < 2) { slip += Math.abs(q[0] - last!.pts[j][0] + dx); slipN++; } });
    }
    last = {pts, w};
    hipY.push(low);
    poses.push({p, chest, neck, sh, legs, arms, low, X, pts, spA, look: val(k, s, (a) => a.look ?? 1, 0.45)});
  }
  // the second pass: onto the real ground
  const drop: number[] = poses.map((q) => {
    let d = 0;
    q.legs.forEach((l: any) => {
      if (q.low - Math.max(l.heel[1], l.toe[1]) > 8) return;
      const ty = l.an[1] + G(q.X + l.an[0]) - G(q.X), m = (L.th + L.sh) * 0.992;
      if (Math.hypot(l.an[0], ty) > m) d = Math.max(d, ty - Math.sqrt(Math.max(0, m * m - l.an[0] * l.an[0])));
    });
    return d;
  });
  const blur = (a: number[], r: number) => a.map((_, i) => { let s = 0, n = 0; for (let j = -r; j <= r; j++) { const w = r + 1 - Math.abs(j); s += a[cl(i + j, 0, a.length - 1)] * w; n += w; } return s / n; });
  const dropS = blur(drop, 4), lowS = blur(hipY, 2);
  // even out the way forward (support passing from a foot to a knee must not jolt the body) ...
  const xs = blur(poses.map((q, f) => q.X - (f ? poses[f - 1].X : q.X)), 3);
  let run = poses[0].X;
  poses.forEach((q, f) => { run += xs[f]; q.X = run; });
  // ... and hold every planted foot exactly where it came down; once it lifts, it eases back to its own path
  const lock: {on: boolean; at: number; off: number}[] = [{on: false, at: 0, off: 0}, {on: false, at: 0, off: 0}];
  poses.forEach((q) => q.legs.forEach((l: any, i: number) => {
    const k = lock[i], x = q.X + l.an[0], down = q.low - Math.max(l.heel[1], l.toe[1]) < 6 && Math.abs(l.so) < 24;
    if (down) { if (!k.on) k.at = x + k.off; k.on = true; k.off = cl(k.at - x, -34, 34); }
    else { k.on = false; k.off *= 0.78; }
    l.an = [l.an[0] + k.off, l.an[1]];
  }));
  poses.forEach((q, f) => {
    const hip: Pt = [q.X, G(q.X) - lowS[f] + dropS[f]];
    const W = (v: Pt): Pt => add(hip, v);
    const shear = (v: Pt, w = 1): Pt => [hip[0] + v[0], hip[1] + v[1] - dropS[f] * w + (G(q.X + v[0]) - G(q.X)) * w];
    const legs = q.legs.map((l: any) => { const an = shear(l.an), kn = ik(hip, an, L.th, L.sh, 1); return [hip, kn, an]; });
    const sh = W(q.sh);
    const arms = q.arms.map((a: any, i: number) => {
      const c = sm(1 - (q.low - a.ha[1] - 10) / 50);
      if (c <= 0) return [sh, W(a.el), W(a.ha)];
      const ha = shear(a.ha, c);
      return [sh, ik(sh, ha, L.ua, L.fa, -1), ha];
    });
    const neck = W(q.neck), hd = add(neck, up(q.p[I.head], L.neck));
    // the scarf: a rope from the neck, a little wind from the front
    const root = add(neck, [-14, 2]);
    const N = 8, seg = 13;
    const step = (g: number) => {
      if (!rope.length) { rope = Array.from({length: N}, (_, i) => [root[0] - i * seg * 0.7, root[1] + i * seg * 0.7] as Pt); old = rope.map((r) => [...r] as Pt); }
      rope = rope.map((r, i) => {
        if (!i) return root;
        const n: Pt = [r[0] + (r[0] - old[i][0]) * 0.86 - 0.55 - 0.3 * Math.sin((f + g) * 0.16 + i * 0.7), r[1] + (r[1] - old[i][1]) * 0.86 + 0.62 + 0.35 * Math.sin((f + g) * 0.21 + i)];
        old[i] = r; return n;
      });
      for (let it = 0; it < 6; it++) for (let i = 1; i < N; i++) {
        const a = rope[i - 1], b = rope[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, e = (d - seg) / d;
        if (i === 1) rope[i] = [b[0] - (b[0] - a[0]) * e, b[1] - (b[1] - a[1]) * e];
        else { rope[i - 1] = [a[0] + (b[0] - a[0]) * e * 0.5, a[1] + (b[1] - a[1]) * e * 0.5]; rope[i] = [b[0] - (b[0] - a[0]) * e * 0.5, b[1] - (b[1] - a[1]) * e * 0.5]; }
        rope[i][1] = Math.min(rope[i][1], G(rope[i][0]) - 4);
      }
      rope[0] = root;
    };
    if (!f) for (let g = -40; g < 0; g++) step(g);
    step(0);
    frames.push({hip, chest: W(q.chest), neck, head: hd, headA: q.p[I.head], spA: q.spA, look: q.look, arms, legs, soles: q.legs.map((l: any) => l.so + slopeA),
      scarf: rope.map((r) => [...r] as Pt), hand: [(arms[0][2][0] + arms[1][2][0]) / 2, (arms[0][2][1] + arms[1][2][1]) / 2], low: q.pts});
  });
  for (const s of stones) {
    const h = frames[cl(Math.round(s.grab), 0, frames.length - 1)].hand;
    s.at = [h[0] + 8, G(h[0] + 8) - s.r * 0.82];
  }
  const impact = acts.flatMap((a, k) => (MOTIONS[a.do]?.events.impact ? [(start[k] + MOTIONS[a.do].events.impact / speed(a)) * 30] : []));
  return {frames, stones, shed, impact, slip: slipN ? slip / slipN : 0};
}

// ---------------- drawing ----------------
const poly = (q: Pt[]) => q.map((v, i) => (i ? 'L' : 'M') + v[0].toFixed(1) + ',' + v[1].toFixed(1)).join('');
const Rock: React.FC<{r: number; seed: number}> = ({r, seed}) => {
  const n = 9, q: Pt[] = Array.from({length: n}, (_, i) => { const a = (i / n) * Math.PI * 2 + rnd(seed + i) * 0.35, k = r * (0.86 + 0.2 * rnd(seed * 3 + i)); return [Math.cos(a) * k * 1.08, Math.sin(a) * k * 0.9]; });
  return <g>
    <path d={poly(q) + 'Z'} fill="#7d7a80" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
    <path d={poly([q[5], q[6], q[7], [q[7][0] * 0.35, q[7][1] * 0.3], [q[5][0] * 0.4, -r * 0.08]]) + 'Z'} fill="#a9a6aa" />
    <path d={poly([q[1], q[2], q[3], [0, r * 0.35]]) + 'Z'} fill="#5c5961" />
  </g>;
};
/** where stone n of the basket sits, in basket units (x across, y up from the bottom) */
const slotAt = (n: number): Pt => { const row = Math.floor(n / 2); return [(n % 2 ? 14 : -10) + (row % 2 ? 4 : -4), 14 + row * 30]; };
const BH = 92;
const Basket: React.FC<{stones: {r: number; seed: number; n: number}[]}> = ({stones}) => (
  <g>
    {stones.map((s) => { const [x, y] = slotAt(s.n); return y + s.r * 0.9 < BH ? null : <g key={s.n} transform={`translate(${x},${-y})`}><Rock r={s.r} seed={s.seed} /></g>; })}
    <path d={`M-31,0 L-42,${-BH} L42,${-BH} L31,0 Q0,9 -31,0z`} fill="#a8743c" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
    {[0.2, 0.4, 0.6, 0.8].map((k) => <path key={k} d={`M${-31 - 11 * k},${-BH * k} Q0,${-BH * k + 9} ${31 + 11 * k},${-BH * k}`} stroke="#6e471f" strokeWidth={3.5} fill="none" />)}
    {[-0.6, -0.2, 0.2, 0.6].map((k) => <path key={k} d={`M${k * 31},4 L${k * 42},${-BH}`} stroke="#6e471f" strokeWidth={2.5} fill="none" opacity={0.7} />)}
    <path d={`M-44,${-BH} L44,${-BH}`} stroke={INK} strokeWidth={14} strokeLinecap="round" /><path d={`M-44,${-BH} L44,${-BH}`} stroke="#c08a4c" strokeWidth={6} strokeLinecap="round" />
  </g>
);
/** the basket on the back: its foot and its turn */
const onBack = (F: Frame): {x: number; y: number; a: number} => {
  const a = F.spA * 0.92, c = add(F.chest, up(a, -22)), b = up(a - 90, L.body / 2 + 33);   // behind the back
  return {x: c[0] + b[0], y: c[1] + b[1], a};
};

const Part: React.FC<{items: {d: string; w: number}[]; c: string}> = ({items, c}) => (
  <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    {items.map((q, i) => <path key={'o' + i} d={q.d} stroke={INK} strokeWidth={q.w + L.ink * 2} />)}
    {items.map((q, i) => <path key={i} d={q.d} stroke={c} strokeWidth={q.w} />)}
  </g>
);
const footD = (an: Pt, so: number) => { const r = (x: number, y: number): Pt => [an[0] + x * Math.cos(rad(so)) + y * Math.sin(rad(so)), an[1] - x * Math.sin(rad(so)) + y * Math.cos(rad(so))]; return poly([r(-1, 3), r(19, 5)]); };
const legItems = (l: [Pt, Pt, Pt], so: number) => [{d: poly([l[0], l[1], l[2]]), w: L.legW}, {d: footD(l[2], so), w: 21}];
const armItems = (a: [Pt, Pt, Pt]) => [{d: poly([a[0], a[1], a[2]]), w: L.armW}, {d: poly([a[2], add(a[2], [0.1, 0])]), w: L.armW + 5}];

const Person: React.FC<{F: Frame; f: number; scarf: string; back?: React.ReactNode; strap?: boolean; held?: React.ReactNode}> = ({F, f, scarf, back, strap, held}) => {
  const top = add(F.neck, up(F.spA, -10));
  const torso = `M${F.hip[0]},${F.hip[1]} Q${F.chest[0]},${F.chest[1]} ${top[0]},${top[1]}`;
  const lk = F.look, blink = f % 104 < 4;
  const under = add(F.chest, up(F.spA + 90, L.body / 2 - 5));
  const b = F.scarf;
  return <g>
    <Part items={armItems(F.arms[1])} c="#b3aeb9" />
    <Part items={legItems(F.legs[1], F.soles[1])} c="#b3aeb9" />
    <path d={poly(b)} fill="none" stroke={INK} strokeWidth={21} strokeLinecap="round" strokeLinejoin="round" />
    <path d={poly(b)} fill="none" stroke={scarf} strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" />
    {back}
    <Part items={[{d: torso, w: L.body}, ...legItems(F.legs[0], F.soles[0]), {d: poly([F.neck, F.head]), w: 24}, {d: poly([F.head, add(F.head, [0.1, 0])]), w: L.headR * 2}]} c="#fbf8f4" />
    {strap && <path d={`M${add(F.neck, up(F.spA - 90, 17)).join(',')} Q${add(under, up(F.spA, 28)).join(',')} ${add(F.chest, up(F.spA - 90, 22)).join(',')}`} fill="none" stroke="#6e471f" strokeWidth={8} strokeLinecap="round" />}
    <g transform={`translate(${F.neck[0]},${F.neck[1]}) rotate(${F.spA})`}><rect x={-23} y={-13} width={46} height={19} rx={9} fill={scarf} stroke={INK} strokeWidth={4.5} /></g>
    <g transform={`translate(${F.head[0]},${F.head[1]}) rotate(${F.headA - 8}) scale(${lk},1)`}><ellipse cx={17} cy={-1} rx={4.2} ry={blink ? 0.9 : 6.2} fill={INK} /></g>
    {held}
    <Part items={armItems(F.arms[0])} c="#fbf8f4" />
  </g>;
};

const MOODS: Record<string, {sky: string[]; sun: string; sunA: number; far: string[]; hill: string; rim: string; grass: string}> = {
  dusk: {sky: ['#2f3558', '#8a5a78', '#e59a6e'], sun: '#ffd49a', sunA: 0.55, far: ['#6d5476', '#4c4163'], hill: '#2b2638', rim: '#f0a877', grass: '#3d3449'},
  storm: {sky: ['#20242f', '#3c4350', '#6c7078'], sun: '#aab4c0', sunA: 0.18, far: ['#434955', '#323742'], hill: '#1b1d25', rim: '#8b95a3', grass: '#2a2d37'},
  dawn: {sky: ['#5f8fc0', '#f3c79a', '#ffe9b8'], sun: '#fff6d8', sunA: 0.95, far: ['#a99bb0', '#7f7c9c'], hill: '#4a4a63', rim: '#ffdf9e', grass: '#5e5f77'},
};

export const ActorScene: React.FC<SceneProps> = ({f, dur, params}) => {
  const P = params || {};
  const {width: W, height: H} = useVideoConfig();
  const slope = P.slope ?? 0;
  const G = (x: number) => -slope * x;
  const show = useMemo(() => perform(P, Math.max(1, Math.round(dur)), G), [JSON.stringify(P), dur]);
  const fi = cl(Math.round(f), 0, show.frames.length - 1), F = show.frames[fi];
  const M = MOODS[P.mood] ?? MOODS.dusk;
  const t = f / Math.max(1, dur - 1);
  // camera: follows the body, smoothly
  const zs: number[] = P.zoom ?? [1, 1], z = lerp(zs[0], zs[zs.length - 1], sm(t)) * (W / 1920);
  let cx = 0, n = 0;
  for (let j = -24; j <= 24; j++) { const w = 25 - Math.abs(j); cx += show.frames[cl(fi + j, 0, show.frames.length - 1)].hip[0] * w; n += w; }
  cx = cx / n + (P.lead ?? 200);
  const hit = show.impact.map((i) => f - i).find((x) => x >= 0 && x < 14);
  const shake = hit === undefined ? 0 : Math.sin(hit * 2.1) * 7 * Math.exp(-hit / 4);
  const cy = G(cx) - (P.rise ?? 150) + shake;
  const cam = `translate(${W / 2},${H * 0.56}) scale(${z}) translate(${-cx},${-cy})`;
  const span = W / z / 2 + 120, x0 = Math.floor((cx - span) / 60), x1 = Math.ceil((cx + span) / 60);
  const uid = 'ac' + React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const ridge = (k: number, y: number, amp: number, seed: number) => {
    let s = '';
    for (let i = -1; i <= 25; i++) { const wx = i * 100 + Math.floor((cx * k) / 100) * 100, h = (rnd(wx / 100 + seed) + rnd(Math.floor(wx / 300) + seed * 2)) * amp; s += (i < 0 ? 'M' : 'L') + ((wx - cx * k) * (W / 1920)).toFixed(1) + ',' + ((y - h) * (H / 1080)).toFixed(1); }
    return s + `L${W * 1.4},${H} L-200,${H}Z`;
  };

  // the basket: on the back, then sliding off and rolling down the slope
  const base: number[] = P.basket || [];
  const inB = base.map((r, i) => ({r, seed: i + 5, n: i}));
  const flying: React.ReactNode[] = [], ground: React.ReactNode[] = [];
  let held: React.ReactNode = null;
  for (const s of show.stones) {
    const stowEnd = s.stow + 1.1 * 30 * 0.74;
    if (f < s.grab) ground.push(<g key={s.seed} transform={`translate(${s.at[0]},${s.at[1]})`}><Rock r={s.r} seed={s.seed} /></g>);
    else if (f < stowEnd) {
      const k = sm((f - s.grab) / 9), h = add(F.hand, [6, s.r * 0.25]);
      held = <g transform={`translate(${lerp(s.at[0], h[0], k)},${lerp(s.at[1], h[1], k)})`}><Rock r={s.r} seed={s.seed} /></g>;
    } else {
      const k = cl((f - stowEnd) / 7), b = onBack(F), [sx, sy] = slotAt(s.slot), c = Math.cos(rad(b.a)), n2 = Math.sin(rad(b.a));
      const h = show.frames[cl(Math.round(stowEnd), 0, show.frames.length - 1)].hand;
      if (k < 1) flying.push(<g key={s.seed} transform={`translate(${lerp(h[0], b.x + sx * c + sy * n2, k)},${lerp(h[1], b.y + sx * n2 - sy * c, k * k)})`}><Rock r={s.r} seed={s.seed} /></g>);
      else inB.push({r: s.r, seed: s.seed, n: s.slot});
    }
  }
  const off = f - show.shed, hasB = P.basket !== undefined;
  const b = onBack(F);
  let back: React.ReactNode = null, loose: React.ReactNode = null;
  if (hasB && off < 0) back = <g><g>{flying}</g><g transform={`translate(${b.x},${b.y}) rotate(${b.a})`}><Basket stones={inB} /></g></g>;
  else if (hasB) {
    const F0 = show.frames[cl(Math.round(show.shed), 0, show.frames.length - 1)], b0 = onBack(F0), s = off / 30;
    // slides off the back, tips over, then rolls faster and faster
    const roll = Math.max(0, s - 0.45), x = b0.x - 34 * sm(s / 0.45) - 60 * roll - 150 * roll * roll;
    const a = b0.a - 100 * sm(s / 0.5) - (roll * 60 + 150 * roll * roll) / 0.8;
    const mid0: Pt = [b0.x + Math.sin(rad(b0.a)) * 52, b0.y - Math.cos(rad(b0.a)) * 52];
    const my = lerp(mid0[1], G(x) - 40, cl(s / 0.45) ** 2) - Math.abs(Math.sin(roll * 6)) * 14 * Math.exp(-roll);
    loose = <g>
      {inB.map((q, i) => {
        const u = Math.max(0, s - 0.12 - (inB.length - i) * 0.025), v = 90 + 120 * rnd(i + 3), acc = 120 + 140 * rnd(i + 9);
        const sx = x * 0 + b0.x - 60 - v * u - acc * u * u * 0.5, bounce = Math.abs(Math.sin(u * (5 + 3 * rnd(i)))) * 60 * Math.exp(-u * 1.6);
        const [qx, qy] = slotAt(q.n), c = Math.cos(rad(b0.a)), n2 = Math.sin(rad(b0.a)), w = sm(u / 0.3);
        const px = b0.x + qx * c + qy * n2 - 34 * sm(s / 0.45), py = b0.y + qx * n2 - qy * c;
        return <g key={i} transform={`translate(${lerp(px, sx, w)},${lerp(py, G(sx) - q.r * 0.8 - bounce, w)}) rotate(${-(v * u + acc * u * u * 0.5) / q.r * 57})`}><Rock r={q.r} seed={q.seed} /></g>;
      })}
      <g transform={`translate(${x},${my}) rotate(${a}) translate(0,52)`}><Basket stones={[]} /></g>
    </g>;
  }
  const feet = [...F.legs.map((l) => l[2][0]), F.hip[0]], sx0 = Math.min(...feet) - 26, sx1 = Math.max(...feet) + 44;
  const sa = (-Math.atan(slope) * 180) / Math.PI;

  return (
    <AbsoluteFill style={{background: `linear-gradient(180deg, ${M.sky[0]} 0%, ${M.sky[1]} 48%, ${M.sky[2]} 82%)`}}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <defs>
          <radialGradient id={uid + 's'}><stop offset="0" stopColor={M.sun} stopOpacity={M.sunA} /><stop offset="0.12" stopColor={M.sun} stopOpacity={M.sunA * 0.6} /><stop offset="1" stopColor={M.sun} stopOpacity={0} /></radialGradient>
          <linearGradient id={uid + 'h'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={M.hill} /><stop offset="1" stopColor="#0e0d14" /></linearGradient>
          <radialGradient id={uid + 'v'} cx="0.5" cy="0.5" r="0.75"><stop offset="0.6" stopColor="#000" stopOpacity={0} /><stop offset="1" stopColor="#000" stopOpacity={0.26} /></radialGradient>
        </defs>
        <circle cx={W * 0.8} cy={H * 0.34} r={H * 0.75} fill={`url(#${uid}s)`} />
        {P.mood !== 'storm' && <circle cx={W * 0.8} cy={H * 0.34} r={H * 0.052} fill={M.sun} opacity={0.9} />}
        <path d={ridge(0.08, 760, 170, 3)} fill={M.far[0]} opacity={0.65} />
        <path d={ridge(0.18, 860, 150, 17)} fill={M.far[1]} opacity={0.8} />
        <g transform={cam}>
          {ground}
          <path d={`M${cx - span},${G(cx - span)} L${cx + span},${G(cx + span)} L${cx + span},${G(cx) + 1400} L${cx - span},${G(cx) + 1400}Z`} fill={`url(#${uid}h)`} />
          <path d={`M${cx - span},${G(cx - span)} L${cx + span},${G(cx + span)}`} stroke={M.rim} strokeWidth={5} opacity={0.75} />
          {Array.from({length: x1 - x0 + 1}, (_, i) => x0 + i).map((i) => {
            const gx = i * 60 + rnd(i) * 40, r = rnd(i * 1.7 + 4), y = G(gx);
            return <g key={i}>
              {r > 0.55 && <path d={`M${gx},${y} q-3,-14 -10,-20 M${gx + 3},${y} q0,-16 3,-24 M${gx + 6},${y} q4,-12 11,-16`} stroke={M.rim} strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.55} />}
              {r < 0.6 && <ellipse cx={gx} cy={y + 34 + r * 240} rx={10 + r * 40} ry={4 + r * 9} fill={M.grass} transform={`rotate(${sa} ${gx} ${y + 34 + r * 240})`} />}
            </g>;
          })}
          <ellipse cx={(sx0 + sx1) / 2} cy={G((sx0 + sx1) / 2) + 7} rx={(sx1 - sx0) / 2 + 14} ry={9} fill="#000" opacity={0.4} transform={`rotate(${sa} ${(sx0 + sx1) / 2} ${G((sx0 + sx1) / 2) + 7})`} />
          {loose}
          <Person F={F} f={Math.round(f)} scarf={P.scarf ?? '#c8382c'} back={back} strap={hasB && off < 0} held={held} />
          {show.impact.map((i0, i) => { const a = f - i0; if (a < 0 || a > 26) return null; const k = a / 26, q = show.frames[cl(Math.round(i0), 0, show.frames.length - 1)].legs[0][1];
            return <g key={i} opacity={(1 - k) * 0.6}>{[-1, -0.5, 0.4, 1].map((d) => <circle key={d} cx={q[0] + d * (30 + 70 * k)} cy={G(q[0] + d * (30 + 70 * k)) - 6 - 24 * k * (1.4 - Math.abs(d))} r={8 + 20 * k} fill={M.rim} />)}</g>; })}
        </g>
        <rect width={W} height={H} fill={`url(#${uid}v)`} />
      </svg>
    </AbsoluteFill>
  );
};
