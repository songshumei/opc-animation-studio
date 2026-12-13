// 重击 (hit): the shared "slam" a key word lands with. Any overlay takes hit = "soft" | "hard"; a script line with an idiom
// takes hit too (script.toml: hit = "hard" on the line, or [style] idiom_hit for every idiom line).
//   hard: a 1–2 frame white flash, the picture shakes, the word lands from 1.3× in 4 frames (no bounce), a flattened
//         shockwave ring runs out from it, a light streak crosses it, gold sparks rise, the picture behind dims.
//   soft: the landing, a smaller ring and a light dim; no flash, a small shake.
// The sound (a low slam, the music ducking for a beat before it) is added by pipeline/build.py at the same frame.
// Catalog: library/effects/overlays.toml, the `hit` and `style` params shared by every overlay.
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {SERIF} from '../theme';

export type Hit = {at: number; end: number; level: 'soft' | 'hard'; x: number; y: number; dim?: boolean};

const cl = (v: number) => Math.max(0, Math.min(1, v));
const outCubic = (t: number) => 1 - Math.pow(1 - cl(t), 3);
const outQuart = (t: number) => 1 - Math.pow(1 - cl(t), 4);
const rnd = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** Frames after the overlay appears at which it lands, and where (frame pixels). Mirrors pipeline/build.py hit_offset. */
export const hitPoint = (o: any): {off: number; x: number; y: number} => {
  switch (o.type) {
    case 'counter': return {off: o.len ?? 45, x: o.x ?? 960, y: o.y ?? 330};
    case 'title': {
      const n = [...(o.text ?? '')].length, px = o.size ?? (n <= 3 ? 180 : n <= 5 ? 150 : 120);
      return {off: 0, x: 960, y: (o.y ?? 170) + px * 0.8};
    }
    case 'bigwords': return {off: 0, x: 960, y: o.y ?? 430};
    default: return {off: 0, x: o.x ?? 960, y: o.y ?? 540};
  }
};

/** The landing of the word itself: scale and blur over the first frames after the hit (t = frames since the hit). */
export const slam = (t: number) => {
  if (t < 1) return {scale: 1.32, blur: 10, opacity: 0};          // frame 0 is the flash alone
  const k = outQuart((t - 1) / 4);
  return {scale: 1.32 - 0.32 * k, blur: 10 * (1 - k), opacity: cl((t - 1) / 1.5)};
};

/** How far the picture moves at frame f (a short decaying shake after each hit). */
export const shake = (f: number, hits: Hit[]) => {
  let x = 0, y = 0;
  for (const h of hits) {
    const t = f - h.at;
    if (t < 0 || t > 12) continue;
    const a = (h.level === 'hard' ? 14 : 5) * Math.exp(-t / 3);
    x += a * Math.sin(t * 2.3 + 1); y += a * 0.6 * Math.cos(t * 3.1);
  }
  return {x, y};
};

/** Behind the text: the picture dims while the word is up — a little overall, more in a soft pool right behind the word,
 * so a bright paper picture doesn't turn muddy grey and the gold still stands out. */
export const HitDim: React.FC<{f: number; hits: Hit[]}> = ({f, hits}) => (
  <>
    {hits.filter((h) => h.dim !== false).map((h, i) => {
      const t = f - h.at;
      if (t < 0 || f >= h.end) return null;
      const v = (h.level === 'hard' ? 1 : 0.55) * Math.min(cl(t / 3), cl((h.end - f) / 6));
      if (v <= 0) return null;
      return (
        <AbsoluteFill key={i} style={{background: `radial-gradient(ellipse 620px 260px at ${h.x}px ${h.y}px, rgba(14,10,6,${0.62 * v}) 0%, rgba(14,10,6,${0.36 * v}) 55%, rgba(14,10,6,0) 100%),
          radial-gradient(ellipse 80% 75% at 50% 48%, rgba(10,8,12,${0.12 * v}) 0%, rgba(10,8,12,${0.4 * v}) 100%)`}} />
      );
    })}
  </>
);

/** Over everything: flash, shockwave rings, light streak, sparks. */
export const HitTop: React.FC<{f: number; hits: Hit[]; W: number; H: number}> = ({f, hits, W, H}) => (
  <>
    {hits.map((h, i) => {
      const t = f - h.at;
      if (t < 0 || t > 40 || f >= h.end + 6) return null;
      const hard = h.level === 'hard';
      const flash = hard ? [0.82, 0.55, 0.25, 0.08][t] ?? 0 : 0;
      const ring = (d: number, reach: number, w: number, a: number) => {
        const p = outCubic((t - d) / 20);
        if (t < d || p >= 1) return null;
        const rx = 50 + p * reach;
        return <ellipse cx={h.x} cy={h.y} rx={rx} ry={rx * 0.27} fill="none" stroke="#fff3d0" strokeWidth={w * (1 - p) + 1.5} opacity={a * (1 - p)}
          style={{filter: 'drop-shadow(0 0 8px rgba(255,214,120,.9))'}} />;
      };
      const st = cl((t - 1) / 4) * cl((14 - t) / 8);
      return (
        <AbsoluteFill key={i} style={{pointerEvents: 'none'}}>
          {flash > 0 && <AbsoluteFill style={{background: `radial-gradient(ellipse at ${h.x}px ${h.y}px, rgba(255,252,240,${flash}) 0%, rgba(255,246,225,${flash * 0.8}) 100%)`}} />}
          <svg width={W} height={H} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
            {t <= 2 && <ellipse cx={h.x} cy={h.y} rx={36 + t * 10} ry={(36 + t * 10) * 0.3} fill="none" stroke="#fff" strokeWidth={5} />}
            {ring(1, hard ? 1500 : 760, hard ? 7 : 4, hard ? 0.95 : 0.7)}
            {hard && ring(4, 1150, 4, 0.55)}
            {hard && st > 0 && <rect x={h.x - 950 * outCubic((t - 1) / 6)} y={h.y - 2} width={1900 * outCubic((t - 1) / 6)} height={4} rx={2}
              fill="url(#hitStreak)" opacity={st} style={{filter: 'drop-shadow(0 0 10px rgba(255,220,140,1))'}} />}
            <defs><linearGradient id="hitStreak"><stop offset="0" stopColor="#fff3d0" stopOpacity={0} /><stop offset=".5" stopColor="#fff" /><stop offset="1" stopColor="#fff3d0" stopOpacity={0} /></linearGradient></defs>
            {hard && Array.from({length: 18}, (_, j) => {
              const life = 26 + rnd(j + i * 31) * 16, tt = t - 2 - rnd(j + 7) * 6;
              if (tt < 0 || tt > life) return null;
              const px = h.x + (rnd(j * 3 + i) - 0.5) * 900, py = h.y + 60 - tt * (2.2 + rnd(j + 11) * 2.5);
              return <circle key={j} cx={px + Math.sin(tt / 5 + j) * 10} cy={py} r={2 + rnd(j + 5) * 2.5} fill="#ffe7a3" opacity={(1 - tt / life) * 0.95}
                style={{filter: 'drop-shadow(0 0 6px rgba(255,200,90,1))'}} />;
            })}
          </svg>
        </AbsoluteFill>
      );
    })}
  </>
);

/** 金字: gold gradient type with a glow and no plate (style = "gold"), for words that sit straight on the picture. */
export const goldText = (px: number): React.CSSProperties => ({
  fontFamily: SERIF, fontWeight: 900, color: 'transparent',
  backgroundImage: 'linear-gradient(180deg, #fffbe8 0%, #ffe08a 38%, #f2b632 62%, #b8761c 100%)',
  WebkitBackgroundClip: 'text', backgroundClip: 'text',
  filter: `drop-shadow(0 0 ${px * 0.08}px rgba(255,196,80,.85)) drop-shadow(0 ${px * 0.03}px ${px * 0.06}px rgba(0,0,0,.75))`,
} as React.CSSProperties);
