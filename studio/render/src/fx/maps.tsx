// 组合效果库 (combo recipes): maps and time, used by name like any overlay. Drawn flat (paper, ink, vermilion) so they sit on
// a 火柴人 mapboard / paper background, and read on the real-geography map too.
//   route      行军路线 — a dashed line draws itself through the stops, a marker rides along, each stop pops its name
//   regions    逐块染色 — territories (cartoon blobs / hexes) fill with colour one by one: fiefs, conquests, spheres
//   minimap    小地图 — the territory map round one place, in a corner: where this happens
//   timelapse  时间流逝 — a tear-off calendar flips through the years while the sun and moon cross and the frame goes dark and light
// Catalog: library/effects/overlays.toml (pipeline/fxlib.py --check). Props as in texts.tsx: o = fields, f = frames since `at`.
import React, {useId} from 'react';
import {Easing, spring} from 'remotion';
import {FONT, FPS, SERIF} from '../theme';
import {HexMapView} from '../hexmap';

type P = {o: any; f: number; dur: number; start: number};
const INK = '#2b2b33';
const RED = '#c8332b';
const COLORS: Record<string, string> = {green: '#3f9e5a', red: RED, gold: '#d9a521', blue: '#3b6fc4', ink: INK, purple: '#7a4fb0', orange: '#e07b2e', teal: '#2f9c95', gray: '#9a958c'};
const col = (c: string | undefined, d: string) => (c ? COLORS[c] ?? c : d);
const cl = (v: number) => Math.max(0, Math.min(1, v));
const lin = (f: number, a: number, b: number) => cl((f - a) / Math.max(1, b - a));
const pop = (f: number, damping = 12) => (f < 0 ? 0 : spring({frame: f, fps: FPS, config: {damping, stiffness: 180}}));
const label = (size: number, fill = INK): React.SVGProps<SVGTextElement> => ({fontFamily: FONT, fontWeight: 800, fontSize: size, fill, stroke: '#fff', strokeWidth: size * 0.24, paintOrder: 'stroke', textAnchor: 'middle'});
const pt = (p: any): {x: number; y: number; label?: string} => (Array.isArray(p) ? {x: p[0], y: p[1], label: p[2]} : p);

/** Catmull-Rom through the points, sampled as a polyline (so the marker can ride it at constant speed). */
function sample(ps: {x: number; y: number}[], curve: boolean) {
  const out: [number, number][] = [];
  const knots: number[] = [0];  // index in out where each stop lands
  for (let i = 0; i < ps.length - 1; i++) {
    const p0 = ps[Math.max(0, i - 1)], p1 = ps[i], p2 = ps[i + 1], p3 = ps[Math.min(ps.length - 1, i + 2)];
    const n = curve ? 24 : 1;
    for (let j = 0; j < n; j++) {
      const t = j / n, t2 = t * t, t3 = t2 * t;
      const c = (a: number, b: number, cc: number, d: number) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      out.push(curve ? [c(p0.x, p1.x, p2.x, p3.x), c(p0.y, p1.y, p2.y, p3.y)] : [p1.x, p1.y]);
    }
    knots.push(out.length);
  }
  const last = ps[ps.length - 1];
  out.push([last.x, last.y]);
  const cum = [0];
  for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  return {out, cum, L: cum[cum.length - 1] || 1, knotAt: knots.map((k) => cum[Math.min(k, cum.length - 1)])};
}
const along = (s: ReturnType<typeof sample>, d: number): [number, number, number] => {
  let i = 1;
  while (i < s.cum.length - 1 && s.cum[i] < d) i++;
  const a = s.out[i - 1], b = s.out[i], seg = s.cum[i] - s.cum[i - 1] || 1, t = cl((d - s.cum[i - 1]) / seg);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI];
};

const Marker: React.FC<{kind: string; c: string; ang: number; f: number; text?: string}> = ({kind, c, ang, f, text}) => {
  if (kind === 'arrow') return <g transform={`rotate(${ang})`}><path d="M22,0 L-14,-16 L-6,0 L-14,16z" fill={c} stroke={INK} strokeWidth={4} strokeLinejoin="round" /></g>;
  if (kind === 'flag') {
    const w = Math.sin(f / 4) * 4;
    return <g transform="translate(0,-4)">
      <line x1={0} y1={0} x2={0} y2={-78} stroke={INK} strokeWidth={5} strokeLinecap="round" />
      <path d={`M0,-78 Q26,${-84 + w} 52,-74 L52,-44 Q26,${-54 + w} 0,-46z`} fill={c} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      {text && <text x={26} y={-54} textAnchor="middle" fontFamily={SERIF} fontWeight={900} fontSize={24} fill="#fff">{text}</text>}
      <ellipse cx={0} cy={2} rx={12} ry={4} fill="rgba(0,0,0,.2)" />
    </g>;
  }
  const r = 1 + 0.25 * Math.sin(f / 3);
  return <g><circle r={26 * r} fill={c} opacity={0.25} /><circle r={13} fill={c} stroke="#fff" strokeWidth={4} /></g>;
};

/** 行军路线: the route draws itself through the stops; the marker rides the tip; each stop pops its name as the tip passes. */
const Route: React.FC<P> = ({o, f}) => {
  const id = useId().replace(/:/g, '');
  const ps = (o.points ?? []).map(pt);
  if (ps.length < 2) return null;
  const s = sample(ps, o.curve !== false);
  const len = o.len ?? 60;
  const e = Easing.inOut(Easing.sin)(lin(f, 0, len));
  const d = e * s.L;
  const c = col(o.color, RED);
  const path = 'M' + s.out.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L');
  const [mx, my, ang] = along(s, Math.max(0.5, d));
  const w = o.width ?? 9;
  return (
    <svg width="100%" height="100%" style={{position: 'absolute', inset: 0}} viewBox="0 0 1920 1080">
      <defs><mask id={`rm${id}`} maskUnits="userSpaceOnUse"><path d={path} fill="none" stroke="#fff" strokeWidth={w + 30} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${d} ${s.L + 100}`} /></mask></defs>
      <g mask={`url(#rm${id})`}>
        <path d={path} fill="none" stroke="#fff" strokeWidth={w + 8} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
        <path d={path} fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={o.dash === false ? undefined : `${w * 2.4} ${w * 1.6}`} />
      </g>
      {e >= 1 && o.arrow !== false && (() => { const [x, y, a] = along(s, s.L); return <g transform={`translate(${x} ${y}) rotate(${a})`}><path d={`M${w * 2.6},0 L${-w},${-w * 2} L${-w},${w * 2}z`} fill={c} stroke="#fff" strokeWidth={3} /></g>; })()}
      {ps.map((p, i) => {
        const reached = d >= s.knotAt[i] - 1;
        const k = reached ? pop(f - inv(s.knotAt[i] / s.L) * len, 10) : 0;  // the name pops the moment the tip arrives
        const last = i === ps.length - 1;
        return <g key={i} transform={`translate(${p.x} ${p.y})`}>
          <circle r={last ? 15 : 10} fill="#fff" stroke={c} strokeWidth={5} opacity={reached ? 1 : 0.35} />
          {p.label && <text y={p.dy ?? (last ? 58 : 48)} transform={`scale(${k})`} {...label(last ? 40 : 32, last ? c : INK)}>{p.label}</text>}
        </g>;
      })}
      {e < 1 || o.keep !== false ? <g transform={`translate(${mx} ${my})`}><Marker kind={o.marker ?? 'flag'} c={c} ang={ang} f={f} text={o.flag} /></g> : null}
    </svg>
  );
};
/** The inverse of the sin in-out easing: where in time the tip reaches fraction q of the length. */
const inv = (q: number) => Math.acos(1 - 2 * cl(q)) / Math.PI;

/** A wobbly cartoon territory around (0,0), radius r, seeded so each one has its own shape. */
const blob = (r: number, seed: number) => {
  const n = 9, pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, rr = r * (0.82 + 0.3 * Math.abs(Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453 % 1));
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.86]);
  }
  let dd = '';
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    dd += i === 0 ? `M${((pts[n - 1][0] + p[0]) / 2).toFixed(1)},${((pts[n - 1][1] + p[1]) / 2).toFixed(1)} ` : '';
    dd += `Q${p[0].toFixed(1)},${p[1].toFixed(1)} ${m[0].toFixed(1)},${m[1].toFixed(1)} `;
  }
  return dd + 'z';
};
const hex = (r: number) => Array.from({length: 6}, (_, i) => { const a = (Math.PI / 3) * i + Math.PI / 6; return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`; }).join(' ') + 'z';

/** 逐块染色: every territory is there from the start as a pale outline; one by one they flood with colour, bump and show their name. */
const Regions: React.FC<P> = ({o, f}) => {
  const uid = useId().replace(/:/g, '');
  const cells: any[] = o.cells ?? [];
  const st = o.stagger ?? 8;
  const shape = o.shape ?? 'blob';
  const base = col(o.base, '#efe6d2');
  return (
    <svg width="100%" height="100%" style={{position: 'absolute', inset: 0}} viewBox="0 0 1920 1080">
      {cells.map((c, i) => {
        const r = c.r ?? o.size ?? 120;
        const t0 = c.at ?? i * st;  // frames after the overlay appears
        const fill = lin(f, t0, t0 + 10);
        const k = fill > 0 ? 1 + 0.09 * Math.sin(lin(f, t0, t0 + 14) * Math.PI) : 1;
        const d = shape === 'hex' ? hex(r) : shape === 'square' ? `M${-r},${-r * 0.8} H${r} V${r * 0.8} H${-r}z` : blob(r, i + 1);
        const cc = col(c.color, RED);
        const appear = o.outline === false ? fill : Math.max(lin(f, 0, 8), fill);
        if (appear <= 0) return null;
        return <g key={i} transform={`translate(${c.x} ${c.y}) scale(${k})`} opacity={appear}>
          <path d={d} fill={base} stroke={INK} strokeWidth={5} strokeLinejoin="round" strokeDasharray={fill > 0 ? undefined : '12 9'} />
          <clipPath id={`rc${uid}-${i}`}><path d={d} /></clipPath>
          {fill > 0 && <g clipPath={`url(#rc${uid}-${i})`}>
            {/* the colour floods in from one edge, like ink soaking the paper */}
            <circle cx={-r} cy={-r * 0.4} r={r * 2.6 * Easing.out(Easing.cubic)(fill)} fill={cc} opacity={0.88} />
          </g>}
          {fill > 0 && <path d={d} fill="none" stroke={INK} strokeWidth={5} strokeLinejoin="round" />}
          {c.text && <text y={c.label ? -6 : 0} dominantBaseline="central" textAnchor="middle" fontFamily={SERIF} fontWeight={900}
            fontSize={Math.min(r * 0.62, 300 / Math.max(1, [...c.text].length))} fill={fill > 0.6 ? '#fff' : INK} opacity={fill > 0 ? 1 : 0.4}
            transform={`scale(${fill > 0 ? pop(f - t0 - 4, 10) || 0.001 : 1})`}>{c.text}</text>}
          {c.label && fill > 0.6 && <text y={r * 0.5} {...label(30)} opacity={lin(f, t0 + 8, t0 + 14)}>{c.label}</text>}
        </g>;
      })}
    </svg>
  );
};

/** 时间流逝: a tear-off calendar counts the years while the sun and moon cross the sky and the whole frame goes dark and light. */
const Timelapse: React.FC<P> = ({o, f}) => {
  const len = o.len ?? 75;
  const q = lin(f, 0, len);
  const from = o.from ?? 0, to = o.to ?? 10;
  const pages = Math.max(1, Math.round(Math.abs(to - from)));
  const shown = Math.min(pages, Math.floor(Easing.in(Easing.quad)(q) * pages + 1e-6));
  const step = to >= from ? 1 : -1;
  const year = (n: number) => { const v = from + step * n; return o.bc !== false && v < 0 ? `前${-v}` : `${v}`; };
  const unit = o.unit ?? '年';
  const cycles = o.cycles ?? 3;
  const ph = q * cycles;  // day/night phase: 0 = dawn
  const night = o.night === false ? 0 : 0.5 - 0.5 * Math.cos(ph * Math.PI * 2);  // 0 day … 1 night
  const fade = 1 - lin(f, len + 10, len + 22);  // the night lifts when the count is done
  const x = o.x ?? 960, y = o.y ?? 360;
  // the page being torn off: the last 6 frames before each new number
  const tear = Easing.in(Easing.quad)(q) * pages - shown;
  const k = pop(f, 13);
  return <>
    {o.night !== false && <div style={{position: 'absolute', inset: 0, background: '#0d1640', opacity: night * 0.42 * fade, mixBlendMode: 'multiply'}} />}
    <svg width="100%" height="100%" style={{position: 'absolute', inset: 0}} viewBox="0 0 1920 1080">
      {o.sky !== false && fade > 0 && [0, 0.5].map((off) => {
        const a = ((ph + off) % 1) * Math.PI;  // each body rises left, sets right
        const bx = 960 - Math.cos(a) * 860, by = 560 - Math.sin(a) * 440;
        return off === 0
          ? <g key="sun" transform={`translate(${bx} ${by})`} opacity={fade}><circle r={46} fill="#ffcf3a" stroke={INK} strokeWidth={5} />{Array.from({length: 8}, (_, i) => <line key={i} x1={0} y1={-62} x2={0} y2={-80} stroke="#ffcf3a" strokeWidth={7} strokeLinecap="round" transform={`rotate(${i * 45 + f * 3})`} />)}</g>
          : <g key="moon" transform={`translate(${bx} ${by})`} opacity={fade}><path d="M14,-40 A42,42 0 1,0 14,40 A32,32 0 1,1 14,-40z" fill="#fff3c2" stroke={INK} strokeWidth={5} /></g>;
      })}
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        {/* the calendar: binder rings, a stack of pages, the top page tearing away upward */}
        <rect x={-150} y={-120} width={300} height={250} rx={18} fill="#fff" stroke={INK} strokeWidth={6} />
        <rect x={-150} y={-120} width={300} height={62} rx={18} fill={col(o.color, RED)} stroke={INK} strokeWidth={6} />
        <text y={-78} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={30} fill="#fff">{o.label ?? ''}</text>
        <text y={44} textAnchor="middle" dominantBaseline="central" fontFamily={SERIF} fontWeight={900} fontSize={year(shown).length > 4 ? 74 : 92} fill={INK}>{year(shown)}</text>
        <text y={108} textAnchor="middle" fontFamily={FONT} fontWeight={800} fontSize={26} fill="#8a8478">{unit}</text>
        {shown < pages && tear > 0.55 && (() => {
          const t = (tear - 0.55) / 0.45;
          return <g transform={`translate(${t * 60} ${-t * 160}) rotate(${-t * 28})`} opacity={1 - t}>
            <rect x={-146} y={-56} width={292} height={182} fill="#fffdf6" stroke={INK} strokeWidth={4} />
            <text y={44} textAnchor="middle" dominantBaseline="central" fontFamily={SERIF} fontWeight={900} fontSize={year(shown).length > 4 ? 74 : 92} fill={INK}>{year(shown)}</text>
          </g>;
        })()}
        {[-80, 80].map((rx) => <rect key={rx} x={rx - 9} y={-138} width={18} height={40} rx={9} fill="#d9d4c8" stroke={INK} strokeWidth={4} />)}
      </g>
    </svg>
  </>;
};

/** 小地图: where this happens, in a corner of the picture: the territory map (hexmap.tsx) round one place. */
const MiniMap: React.FC<P> = ({o, f, dur, start}) => {
  const id = useId().replace(/[^A-Za-z0-9]/g, ''), w = o.w ?? 500, h = o.h ?? 340, x = o.x ?? 1920 - w - 56, y = o.y ?? 56, k = pop(f, 15);
  const {map, year, view, place, color, note, kind = 'battle', marks, routes, colors, side} = o, left = Math.max(1, dur - start);
  const params = {map: map ?? 'zhou', years: [year ?? -350], view: {c: [view[0], view[1]], w: view[2]}, year: false, colors: colors && Object.fromEntries(colors), routes, marks: marks ?? [{pos: place, text: o.text, note, kind, color, side, t: 8 / left, size: 0.8}]};
  return (
    <svg viewBox="0 0 1920 1080" width="100%" height="100%" style={{position: 'absolute', inset: 0}}>
      <g transform={`translate(${x + w / 2} ${y + h / 2}) scale(${0.6 + 0.4 * k}) translate(${-x - w / 2} ${-y - h / 2})`} opacity={cl(f / 5)}>
        <defs><clipPath id={id}><rect x={x} y={y} width={w} height={h} rx={18} /></clipPath></defs>
        <rect x={x - 7} y={y - 7} width={w + 14} height={h + 14} rx={24} fill="#fff8e6" stroke={INK} strokeWidth={5} />
        <g clipPath={`url(#${id})`}><HexMapView f={f} dur={left} params={params} x={x} y={y} w={w} h={h} /></g>
      </g>
    </svg>
  );
};

export const MAPS: Record<string, React.FC<P>> = {route: Route, regions: Regions, timelapse: Timelapse, minimap: MiniMap};
