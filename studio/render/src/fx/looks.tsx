// 背景氛围库 (look library): layers over a shot's picture, under its on-screen text. Used by name:
//   look = ["paper", "vignette"]
//   look = ["paper", {kind = "spotlight", x = 700, y = 600, at = 0.4}]
// Catalog: library/effects/looks.toml. Every name in LOOKS must be there (pipeline/fxlib.py --check).
// Coordinates are frame pixels; at = when it comes in (fraction of the shot), fading in over 10 frames.
import React from 'react';
import {AbsoluteFill} from 'remotion';

type P = {p: any; f: number; dur: number; W: number; H: number; uid: string};
const cl = (v: number) => Math.max(0, Math.min(1, v));
const inAt = (p: any, f: number, dur: number) => cl((f - Math.round((p.at ?? 0) * dur)) / 10);

/** 纸纹: fine paper grain and fibres multiplied over the picture. */
const Paper: React.FC<P> = ({p, uid}) => {
  const k = p.strength ?? 0.5;
  return (
    <>
      <AbsoluteFill style={{background: '#f1e2bf', mixBlendMode: 'multiply', opacity: 0.45 * k, pointerEvents: 'none'}} />
      <AbsoluteFill style={{mixBlendMode: 'multiply', opacity: Math.min(1, 0.8 * k), pointerEvents: 'none'}}>
        <svg width="100%" height="100%">
          <filter id={`${uid}-paper`} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves={3} seed={7} result="n" />
            <feColorMatrix type="matrix" values="0 0 0 0 0.55  0 0 0 0 0.45  0 0 0 0 0.3  1.6 0 0 0 -0.72" />
          </filter>
          <filter id={`${uid}-fibre`} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.004 0.09" numOctaves={2} seed={3} />
            <feColorMatrix type="matrix" values="0 0 0 0 0.5  0 0 0 0 0.42  0 0 0 0 0.3  2.2 0 0 0 -1.2" />
          </filter>
          <rect width="100%" height="100%" filter={`url(#${uid}-paper)`} />
          <rect width="100%" height="100%" filter={`url(#${uid}-fibre)`} />
        </svg>
      </AbsoluteFill>
    </>
  );
};

/** 暗角: darker corners pull the eye to the middle. */
const Vignette: React.FC<P> = ({p}) => (
  <AbsoluteFill style={{pointerEvents: 'none', background: `radial-gradient(ellipse at center, rgba(0,0,0,0) ${p.inner ?? 55}%, rgba(20,14,8,${p.strength ?? 0.45}) 100%)`}} />
);

/** 聚光: everything darkens except a soft circle of light (on a character, an object). */
const Spotlight: React.FC<P> = ({p, f, dur, W, H}) => {
  const k = inAt(p, f, dur);
  const x = p.x ?? W / 2, y = p.y ?? H / 2, r = p.r ?? 300;
  return <AbsoluteFill style={{pointerEvents: 'none', opacity: k,
    background: `radial-gradient(circle at ${x}px ${y}px, rgba(255,246,214,.18) 0, rgba(255,246,214,0) ${r * 0.8}px, rgba(10,8,14,${p.dark ?? 0.6}) ${r * 1.35}px)`}} />;
};

/** 光芒: a burst of light with slowly turning rays around a point, over the picture (the "realisation" moment). */
const Glow: React.FC<P> = ({p, f, dur, W, H, uid}) => {
  const k = inAt(p, f, dur);
  const x = p.x ?? W / 2, y = p.y ?? H / 2, r = p.r ?? 380;
  const c = p.color ?? '#ffd65a';
  const n = p.rays ?? 14;
  const rot = f * 0.4;
  return (
    <AbsoluteFill style={{pointerEvents: 'none', opacity: k * (p.strength ?? 0.8), mixBlendMode: 'screen'}}>
      <svg width="100%" height="100%">
        <defs><radialGradient id={`${uid}-gl`}><stop offset="0" stopColor={c} stopOpacity={0.9} /><stop offset="1" stopColor={c} stopOpacity={0} /></radialGradient></defs>
        <g transform={`translate(${x} ${y}) rotate(${rot})`}>
          {Array.from({length: n}, (_, i) => {
            const a = (i / n) * Math.PI * 2, w = Math.PI / n * 0.45;
            const R = r * 2.2;
            return <path key={i} d={`M0 0 L${Math.cos(a - w) * R} ${Math.sin(a - w) * R} L${Math.cos(a + w) * R} ${Math.sin(a + w) * R}Z`} fill={c} opacity={0.22} />;
          })}
          <circle r={r} fill={`url(#${uid}-gl)`} />
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** 光束: soft shafts of light slanting down from above (halls, temples, a sacred moment). */
const Rays: React.FC<P> = ({p, f, dur, W, H}) => {
  const k = inAt(p, f, dur);
  const n = p.n ?? 5;
  const from = p.x ?? W * 0.3;
  return (
    <AbsoluteFill style={{pointerEvents: 'none', opacity: k * (p.strength ?? 0.6), mixBlendMode: 'screen', filter: 'blur(14px)'}}>
      <svg width="100%" height="100%">
        {Array.from({length: n}, (_, i) => {
          const x0 = from + (i - n / 2) * 140 + Math.sin(f / 40 + i) * 18;
          const w0 = 50 + (i % 3) * 30;
          const drift = H * Math.tan(((p.angle ?? 18) * Math.PI) / 180);
          return <path key={i} d={`M${x0} -20 L${x0 + w0} -20 L${x0 + w0 * 2.6 + drift} ${H} L${x0 + drift} ${H}Z`} fill={p.color ?? '#fff3c8'} opacity={0.18 + 0.1 * Math.sin(f / 25 + i * 2)} />;
        })}
      </svg>
    </AbsoluteFill>
  );
};

/** 色调: a colour wash (night blue, old-photo sepia, warm dusk, danger red). */
const Tint: React.FC<P> = ({p, f, dur}) => {
  const k = inAt(p, f, dur);
  const presets: Record<string, string> = {night: '#1b2a5a', sepia: '#a7804b', warm: '#ff9a3c', danger: '#b01e1e', cold: '#5f8fb8'};
  const c = presets[p.color] ?? p.color ?? presets.warm;
  return <AbsoluteFill style={{pointerEvents: 'none', background: c, mixBlendMode: p.blend ?? 'multiply', opacity: k * (p.strength ?? 0.35)}} />;
};

export const LOOKS: Record<string, React.FC<P>> = {paper: Paper, vignette: Vignette, spotlight: Spotlight, glow: Glow, rays: Rays, tint: Tint};

export const normLooks = (look: any): {kind: string; p: any}[] =>
  (Array.isArray(look) ? look : look ? [look] : []).map((x: any) => (typeof x === 'string' ? {kind: x, p: {}} : {kind: x.kind, p: x})).filter((x) => LOOKS[x.kind]);
