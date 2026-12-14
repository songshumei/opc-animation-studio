import React, {useEffect, useMemo, useState} from 'react';
import {AbsoluteFill, continueRender, delayRender, staticFile, useVideoConfig} from 'remotion';
import {FONT, SERIF, SceneProps, lerp} from './theme';

/**
 * 疆域翻牌 hexmap: a hex-grid territory map that flips through the years. Each cell is a card; when its owner changes
 * it turns over, starting at the conqueror's old border and sweeping outward, while the names glide to their new
 * centres and the year rolls. Data: public/geo/hexmap-<map>.json, made by pipeline/hexmap.py from historical borders
 * (sources and licences: library/geo/hexmap/LICENSE-DATA.md).
 *
 * params:
 *   map     "zhou" (西周—秦统一, default) | "qinhan" (秦—西晋)
 *   years   [-770, -403, -221]  the years shown in order: it holds on each, then flips to the next
 *   span    [-480, -221]        instead of years: every snapshot between the two years
 *   flip    0.55                share of each step spent turning over (the rest holds)
 *   view    {c: [lon, lat], w: degrees of longitude} or [start, end]; default: fits every coloured state shown
 *   places  ["咸阳", "郢"]      cities to mark (names from the map's [places])
 *   year    true                the year plaque, bottom left (false to hide)
 *   minor   false               also name the uncoloured neighbours
 */

type Snap = {year: number; own: string; labels: Record<string, [number, number, number, number]>};
type Hex = {W: number; H: number; R: number; K: number; cx: number; bbox: number[]; chars: string; width: number; source: string;
  cells: [number, number][]; states: {id: string; zh: string; color: string; minor: boolean}[]; places: Record<string, [number, number]>;
  snaps: Snap[]; rivers: string[]};

const cache: Record<string, Hex | Promise<Hex>> = {};
function useHex(name: string): Hex | null {
  const hit = cache[name];
  const [d, setD] = useState<Hex | null>(hit && !(hit instanceof Promise) ? hit : null);
  const [handle] = useState(() => (d ? null : delayRender(`hexmap ${name}`)));
  useEffect(() => {
    if (d) return;
    const p = hit instanceof Promise ? hit : (cache[name] = fetch(staticFile(`geo/hexmap-${name}.json`)).then((r) => r.json()));
    p.then((v) => {
      cache[name] = v;
      setD(v);
      if (handle !== null) continueRender(handle);
    });
  }, [name]);
  return d;
}

const SEA = '#9fcbd8';
const LAND = '#efe3c4';
const INK = '#2b2b33';
const DIRS = [0, 60, 120, 180, 240, 300].map((a) => (a * Math.PI) / 180);
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const cl = (v: number) => Math.max(0, Math.min(1, v));
const yearText = (y: number) => (y < 0 ? `前 ${-y}` : `${y}`);

export const HexMapScene: React.FC<SceneProps> = ({f, dur, params}) => {
  const {width: VW, height: VH} = useVideoConfig();
  const d = useHex(params.map ?? 'zhou');
  const g = useMemo(() => (d ? prepare(d) : null), [d]);
  if (!d || !g) return <AbsoluteFill style={{background: SEA}} />;

  // which snapshots, in order
  const snapAt = (y: number) => {
    let k = 0;
    d.snaps.forEach((s, i) => (s.year <= y ? (k = i) : 0));
    return k;
  };
  let steps: {year: number; snap: number}[];
  if (params.span) {
    const [a, b] = params.span;
    steps = [{year: a, snap: snapAt(a)}];
    d.snaps.forEach((s, i) => s.year > a && s.year <= b && steps.push({year: s.year, snap: i}));
  } else steps = (params.years ?? [d.snaps[0].year]).map((y: number) => ({year: y, snap: snapAt(y)}));
  const n = steps.length;
  // timing: the first year holds half a step, every later year one step (flip, then hold), the last 1.6 steps
  const FIRST = 0.5, LAST = 1.6;
  const per = n > 1 ? dur / (FIRST + (n - 2) + LAST) : dur;
  const flipShare = params.flip ?? 0.55;
  const step = n > 1 && f >= FIRST * per ? Math.min(n - 1, 1 + Math.floor((f - FIRST * per) / per)) : 0;
  const into = step > 0 ? f - per * (FIRST + step - 1) : f;
  const len = step === 0 ? (n > 1 ? FIRST * per : dur) : step === n - 1 ? LAST * per : per;
  // step 0 is a hold; step i (>0) begins with the flip from i-1 to i
  const flipping = step > 0 && into < per * flipShare;
  const kFlip = step > 0 ? cl(into / (per * flipShare)) : 1;
  const A = step > 0 ? steps[step - 1].snap : steps[0].snap;
  const B = steps[step].snap;
  const own = (s: number, i: number) => g.owner(s, i);

  // camera
  // default camera: frames the land of the year on screen, moving with the flip; a slow push in on each hold
  const fitA = g.fitView([A]), fitB = g.fitView([B]);
  const fit = (aspect: number, zoom: number) => {
    const p = fitA(aspect, zoom), q = fitB(aspect, zoom), k = step > 0 ? ease(cl(kFlip * 1.25)) : 1;
    return {x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), w: lerp(p.w, q.w, k)};
  };
  const vv = params.view ? (Array.isArray(params.view) ? params.view : [params.view, params.view]) : null;
  const toBox = (v: any) => {
    const w = v.w * d.K * d.cx;
    const [x, y] = [(v.c[0] - d.bbox[0]) * d.K * d.cx, (d.bbox[3] - v.c[1]) * d.K];
    return {x: x - w / 2, y: y - (w * VH) / VW / 2, w};
  };
  const hold = step > 0 ? cl((into - per * flipShare) / Math.max(1, len - per * flipShare)) : cl(into / len);
  const box0 = vv ? toBox(vv[0]) : fit(VW / VH, 1.0);
  const box1 = vv ? toBox(vv[1]) : fit(VW / VH, 0.96);
  const kc = vv ? ease(f / Math.max(1, dur)) : hold;
  const vb = {x: lerp(box0.x, box1.x, kc), y: lerp(box0.y, box1.y, kc), w: lerp(box0.w, box1.w, kc)};
  // never show past the edge of the grid
  const vh = (vb.w * VH) / VW;
  vb.x = vb.w >= d.W ? (d.W - vb.w) / 2 : Math.max(0, Math.min(d.W - vb.w, vb.x));
  vb.y = vh >= d.H ? (d.H - vh) / 2 : Math.max(0, Math.min(d.H - vh, vb.y));
  const s = vb.w / VW;                                    // svg units per screen pixel
  const R = d.R;

  // static layers: one path per owner (cells not flipping right now)
  const moving = new Map<number, number>();                // cell -> its own progress 0..1
  if (step > 0 && kFlip < 1) {
    const ch = g.changes(A, B);
    for (const [i, delay] of ch) moving.set(i, cl((kFlip - delay * 0.6) / 0.4));
  }
  const groups = g.groups(B, moving);                      // cells that do not change are the same in A and B
  // neighbours without a colour of their own: a shade darker than open land, so the states in the story stand out
  const colorOf = (o: string) => (o === '' ? LAND : d.states[g.idx(o)].minor && !params.minor ? '#e2d3ae' : d.states[g.idx(o)].color);

  // borders: crossfade A -> B over the flip
  const bA = g.borders(A), bB = g.borders(B);
  const bk = step > 0 ? ease(kFlip) : 1;

  // labels: same state glides, others fade
  const LA = d.snaps[A].labels, LB = d.snaps[B].labels;
  const ids = new Set([...Object.keys(LA), ...Object.keys(LB)]);
  const labels: React.ReactNode[] = [];
  ids.forEach((k) => {
    const st = d.states[+k];
    if (st.minor && !params.minor) return;
    const a = LA[k], b = LB[k];
    const kk = step > 0 ? ease(cl((kFlip - 0.3) / 0.7)) : 1;
    const p = a && b ? [lerp(a[0], b[0], kk), lerp(a[1], b[1], kk), lerp(a[2], b[2], kk), lerp(a[3], b[3], kk)] : (b ?? a)!;
    const op = a && b ? 1 : b ? kk : 1 - kk;
    if (op <= 0.01 || p[2] < 4) return;
    const px = Math.max(20 * s, Math.min(96 * s, p[3] * R * 0.95, Math.sqrt(p[2]) * R * 0.55));   // by how deep the land is
    const scale = b && !a ? 0.6 + 0.4 * kk : 1;
    labels.push(
      <text key={k} x={p[0]} y={p[1]} dy={px * 0.36} textAnchor="middle" fontFamily={SERIF} fontWeight={900} fontSize={px}
        fill="#fff" stroke={INK} strokeWidth={px * 0.16} paintOrder="stroke" opacity={op}
        transform={`translate(${p[0]} ${p[1]}) scale(${scale}) translate(${-p[0]} ${-p[1]})`}>{st.zh}</text>);
  });

  // the year: rolls during a flip
  const y0 = steps[Math.max(0, step - 1)].year, y1 = steps[step].year;
  const yr = step > 0 ? Math.round(lerp(y0, y1, ease(kFlip))) : y1;

  return (
    <AbsoluteFill style={{background: SEA}}>
      <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${(vb.w * VH) / VW}`} width="100%" height="100%">
        <defs>
          <filter id="hx-shadow" x="-5%" y="-5%" width="110%" height="110%">
            <feDropShadow dx={0} dy={6 * s} stdDeviation={5 * s} floodColor="#1d3a48" floodOpacity={0.35} />
          </filter>
        </defs>
        <g filter="url(#hx-shadow)">
          {[...groups.entries()].map(([o, p]) => <path key={o || '-'} d={p} fill={colorOf(o)} />)}
        </g>
        {d.rivers.map((p, i) => <path key={i} d={p} fill="none" stroke="#5aa6c4" strokeWidth={Math.max(2.2, 3 * s)} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />)}
        <path d={bA} fill="none" stroke={INK} strokeWidth={Math.max(3, 4 * s)} strokeLinecap="round" opacity={0.75 * (1 - bk)} />
        <path d={bB} fill="none" stroke={INK} strokeWidth={Math.max(3, 4 * s)} strokeLinecap="round" opacity={0.75 * bk} />
        {[...moving.entries()].map(([i, t]) => {
          const [x, y] = d.cells[i];
          const to = own(B, i), from = own(A, i);
          const sx = Math.abs(Math.cos(Math.PI * t));
          const lift = Math.sin(Math.PI * t);
          return (
            <g key={i} transform={`translate(${x} ${y - lift * R * 0.5}) scale(${Math.max(0.04, sx) * (1 + 0.25 * lift)} ${1 + 0.25 * lift})`}>
              <path d={g.hexPath(0, 0, R * 0.97)} fill={colorOf(t < 0.5 ? from : to)} stroke={t >= 0.5 && t < 1 ? '#fff' : 'none'} strokeWidth={R * 0.12 * (1 - t)} />
            </g>
          );
        })}
        {(params.places ?? []).map((name: string) => {
          const p = d.places[name];
          if (!p) return null;
          return (
            <g key={name}>
              <circle cx={p[0]} cy={p[1]} r={7 * s} fill="#fff" stroke={INK} strokeWidth={3 * s} />
              <text x={p[0] + 12 * s} y={p[1] + 8 * s} fontFamily={FONT} fontWeight={800} fontSize={24 * s} fill={INK} stroke="#fff" strokeWidth={5 * s} paintOrder="stroke">{name}</text>
            </g>
          );
        })}
        {labels}
      </svg>
      {params.year !== false && (
        <div style={{position: 'absolute', left: 48, bottom: 40, padding: '10px 26px 12px', background: 'rgba(255,250,236,.92)', border: `4px solid ${INK}`,
          borderRadius: 14, boxShadow: '0 6px 0 rgba(43,43,51,.35)', fontFamily: SERIF, fontWeight: 900, fontSize: 56, color: INK, letterSpacing: 2,
          transform: `scale(${1 + (flipping ? 0.06 * Math.sin(Math.PI * kFlip) : 0)})`, transformOrigin: 'left bottom'}}>
          {yearText(yr)}<span style={{fontSize: 34, marginLeft: 8}}>年</span>
        </div>
      )}
      <div style={{position: 'absolute', right: 20, bottom: 10, fontFamily: FONT, fontSize: 13, color: '#2b4a58', opacity: 0.7}}>
        {d.source.startsWith('Borders: jiangshan') ? '疆域：江山时序 jiangshan-map（GPL-3.0）' : '疆域：Seshat Cliopatria（CC BY 4.0），有修正'} · 示意
      </div>
    </AbsoluteFill>
  );
};

/** Lookups built once per map: owner decoding, borders, which cells change between two snapshots and when they flip. */
function prepare(d: Hex) {
  const w = d.width, CH = d.chars, R = d.R, nC = CH.length;
  const idx = (code: string) => (w === 1 ? CH.indexOf(code) : CH.indexOf(code[0]) * nC + CH.indexOf(code[1]));
  const owner = (s: number, i: number) => {
    const c = d.snaps[s].own.substr(i * w, w);
    return c[0] === '.' ? '' : c;
  };
  // neighbours by position: centres √3 R apart in the six directions
  const key = (x: number, y: number) => `${Math.round(x / (R * 0.5))},${Math.round(y / (R * 0.5))}`;
  const at = new Map<string, number>();
  d.cells.forEach((c, i) => at.set(key(c[0], c[1]), i));
  const step = Math.sqrt(3) * R;
  const nb: number[][] = d.cells.map(([x, y]) => DIRS.map((a) => at.get(key(x + step * Math.cos(a), y + step * Math.sin(a))) ?? -1));
  const vx = (x: number, y: number, deg: number, r: number) => [x + r * Math.cos((deg * Math.PI) / 180), y + r * Math.sin((deg * Math.PI) / 180)];
  const hexPath = (x: number, y: number, r: number) => {
    let p = '';
    for (let k = 0; k < 6; k++) {
      const [px, py] = vx(x, y, 30 + 60 * k, r);
      p += `${k ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`;
    }
    return p + 'Z';
  };
  const bCache = new Map<number, string>();
  const borders = (s: number) => {
    if (bCache.has(s)) return bCache.get(s)!;
    let p = '';
    d.cells.forEach(([x, y], i) => {
      const o = owner(s, i);
      DIRS.forEach((_, k) => {
        const j = nb[i][k];
        if (j > i || (j < 0 && !o)) return;                 // each shared edge once; coast edges only for owned land
        if (j >= 0 && owner(s, j) === o) return;
        const mi = (c: string) => !c || d.states[idx(c)].minor;
        if (j >= 0 && mi(o) && mi(owner(s, j))) return;   // no lines between uncoloured neighbours
        if (j >= 0 && !o && !owner(s, j)) return;
        const a = 60 * k;
        const [x1, y1] = vx(x, y, a - 30, R), [x2, y2] = vx(x, y, a + 30, R);
        if (j < 0) return;                                  // the sea edge: no line, the shadow does it
        p += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
      });
    });
    bCache.set(s, p);
    return p;
  };
  // cells that change hands, each with a delay 0..1: distance (in cells) from the new owner's old land, so a conquest
  // sweeps out from the old border; a state that did not exist before grows out from its centre
  const chCache = new Map<string, [number, number][]>();
  const changes = (a: number, b: number) => {
    const k = `${a}>${b}`;
    if (chCache.has(k)) return chCache.get(k)!;
    const dist = new Map<number, number>();
    const q: number[] = [];
    const changed = new Set<number>();
    d.cells.forEach((_, i) => owner(a, i) !== owner(b, i) && changed.add(i));
    changed.forEach((i) => {
      const o = owner(b, i);
      if (nb[i].some((j) => j >= 0 && !changed.has(j) && owner(b, j) === o && owner(a, j) === o)) {
        dist.set(i, 0);
        q.push(i);
      }
    });
    // states new in b: seed at their label cell
    const LB = d.snaps[b].labels;
    Object.entries(LB).forEach(([sid, L]) => {
      let best = -1, bd = 1e18;
      changed.forEach((i) => {
        if (idx(owner(b, i)) !== +sid) return;
        const dd = (d.cells[i][0] - L[0]) ** 2 + (d.cells[i][1] - L[1]) ** 2;
        if (dd < bd) (bd = dd), (best = i);
      });
      if (best >= 0 && !dist.has(best)) {
        dist.set(best, 0);
        q.push(best);
      }
    });
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      for (const j of nb[i]) if (j >= 0 && changed.has(j) && !dist.has(j) && owner(b, j) === owner(b, i)) {
        dist.set(j, dist.get(i)! + 1);
        q.push(j);
      }
    }
    changed.forEach((i) => !dist.has(i) && dist.set(i, 0));
    const max = Math.max(1, ...dist.values());
    const out: [number, number][] = [...dist.entries()].map(([i, v]) => [i, v / max]);
    chCache.set(k, out);
    return out;
  };
  // the box (svg units) that holds every coloured (non-minor) cell of the given snapshots, at an aspect ratio
  const gCache = new Map<number, Map<string, string>>();
  const groups = (s: number, moving: Map<number, number>) => {
    if (!moving.size && gCache.has(s)) return gCache.get(s)!;
    const m = new Map<string, string>();
    d.cells.forEach(([x, y], i) => {
      if (moving.has(i)) return;
      const o = owner(s, i);
      m.set(o, (m.get(o) ?? '') + hexPath(x, y, R * 0.97));
    });
    if (!moving.size) gCache.set(s, m);
    return m;
  };
  const fCache = new Map<string, (aspect: number, zoom: number) => {x: number; y: number; w: number}>();
  const fitView = (snaps: number[]) => {
    const k = snaps.join(',');
    if (!fCache.has(k)) fCache.set(k, fitBox(snaps));
    return fCache.get(k)!;
  };
  const fitBox = (snaps: number[]) => (aspect: number, zoom: number) => {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    snaps.forEach((s) => d.cells.forEach(([x, y], i) => {
      const o = owner(s, i);
      if (!o || d.states[idx(o)].minor) return;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }));
    if (x0 > x1) (x0 = 0), (y0 = 0), (x1 = d.W), (y1 = d.H);
    const minW = 9 * d.K * d.cx;
    if (x1 - x0 < minW) {
      const c = (x0 + x1) / 2;
      x0 = c - minW / 2;
      x1 = c + minW / 2;
    }
    const pad = 0.1;
    let wv = (x1 - x0) * (1 + 2 * pad), hv = (y1 - y0) * (1 + 2 * pad);
    if (wv / hv < aspect) wv = hv * aspect;
    wv *= zoom;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    return {x: cx - wv / 2, y: cy - wv / aspect / 2, w: wv};
  };
  return {owner, idx, hexPath, borders, changes, fitView, groups};
}
