import React, {useEffect, useState} from 'react';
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
 *   year    true                the year plaque, bottom left (false to hide); yearSide "right" puts it bottom right
 *   box     [l, t, r, b]        the part of the frame (0..1) the states are fitted into, e.g. [0.2, 0.03, 0.8, 0.85] keeps the
 *                               sides and bottom clear for figures; sea and land still fill the whole frame. view is placed in it too
 *   minor   false               also name the uncoloured neighbours
 *   show    ["周", "鲁", "卫"]   only these states are drawn (by Chinese name); the rest is open land
 *   pop     [{state = "鲁", at = 0.2}]  the state bounces at `at` (0..1 of the shot) to draw the eye
 *   reveal  true                with pop: a state stays hidden until its pop, then grows in (分封 one by one)
 *   route   {from = "镐京", to = "洛邑", at = 0.3, len = 0.3}  an arrow drawn from one city to another (迁都, 出兵)
 *   routes  [{path = ["曲阜", "濮阳", "商丘"], at, len, color?, w?, bend?}, {from = [110.2, 32.1], to = "孟津"}]  several arrows;
 *           a path runs through every point; points are places of the map or [lon, lat]; linear = true: drawn at a steady speed
 *   tags    [{state = "楚", text = "王", at = 0.2}]  a gold badge pops onto the state's name (称王)
 *   fit     "all"               one still view holding every state of every year shown (no push-in)
 *   colors  {"魏" = "#2f6fb3"}  a state in the film's own colour; the land gets a light tint of it, so arrows and marks stand out
 *   paint   [{pos = [109.9, 35.3], r = 0.8, to = "魏", t = 0.4, len = 0.25}]  the land within r degrees takes the colour of a state,
 *           spreading from its middle (the border data is too coarse for a few towns). t below 0: so from the first frame
 *   routes  … who = "魏"        a banner with this word rides at the head of the arrow; halt = true: it stops dead, a bar across its way
 *   marks   [{pos = "桂陵", kind = "battle", t = 0.6, text?, note?, side = "r", color?, size = 1, off?}]   where it happened. pos = a place or
 *           [lon, lat]; kind: battle (crossed swords, the map jolts) | city (a walled town) | taken (a town that falls: the flag of `color`
 *           goes up) | dot; side = where the name stands (l r t b); note = a small second line; off = when it goes (0..1)
 *   title   "桂陵之战"           a plate at the top left, with `when` under it ("前 353 年")
 */

type Snap = {year: number; own: string; labels: Record<string, [number, number, number, number]>};
type Hex = {W: number; H: number; R: number; K: number; cx: number; bbox: number[]; chars: string; width: number; source: string;
  cells: [number, number][]; states: {id: string; zh: string; color: string; minor: boolean}[]; places: Record<string, [number, number]>;
  snaps: Snap[]; rivers: string[]; land?: string};

const cache: Record<string, Hex | Promise<Hex>> = {};
function useHex(name: string | null): Hex | null {
  const hit = name ? cache[name] : undefined;
  const [d, setD] = useState<Hex | null>(hit && !(hit instanceof Promise) ? hit : null);
  const [handle] = useState(() => (d || !name ? null : delayRender(`hexmap ${name}`)));
  useEffect(() => {
    if (d || !name) return;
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
const tint = (c: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(lerp(parseInt(c.slice(i, i + 2), 16), [239, 227, 196][(i - 1) / 2], k)).toString(16).padStart(2, '0')).join('');

/** A banner on its pole, standing at (0, 0); u = units per screen pixel. */
const Banner: React.FC<{text: string; color: string; f: number; u: number; k?: number}> = ({text, color, f, u, k = 1}) => {
  const w = Math.sin(f / 4) * 5;
  return (
    <g transform={`scale(${u * k})`}>
      <ellipse cx={0} cy={2} rx={18} ry={6} fill="rgba(0,0,0,.25)" />
      <line x1={0} y1={0} x2={0} y2={-128} stroke={INK} strokeWidth={8} strokeLinecap="round" />
      <path d={`M0,-126 Q40,${-136 + w} 84,-120 L84,-58 Q40,${-74 + w} 0,-62z`} fill={color} stroke="#fff" strokeWidth={5} strokeLinejoin="round" />
      <text x={42} y={-79} textAnchor="middle" fontFamily={SERIF} fontWeight={900} fontSize={44} fill="#fff">{text}</text>
    </g>
  );
};

/** A mark on the map: drawn in screen pixels around (0, 0), t = frames since it appeared. */
const Mark: React.FC<{m: any; t: number; f: number}> = ({m, t, f}) => {
  const z = m.size ?? 1, sc = bounce(t, true) * z, kind = m.kind ?? 'dot', red = '#c8332b';
  const text = m.text ?? (typeof m.pos === 'string' ? m.pos : ''), fs = (kind === 'battle' ? 62 : 44) * z, ns = 30 * z;
  const r = (kind === 'battle' ? 62 : kind === 'dot' ? 18 : 40) * z, side = m.side ?? 'r';
  const tw = [...text].length * fs, pad = 16 * z, h = fs * 1.3 + (m.note ? ns * 1.35 : 0), bw = Math.max(tw, [...(m.note ?? '')].length * ns * 0.95) + pad * 2;
  const bx = side === 'r' ? r + 10 : side === 'l' ? -r - 10 - bw : -bw / 2, by = side === 't' ? -r - 10 - h : side === 'b' ? r + 10 : -h / 2;
  const star = Array.from({length: 20}, (_, i) => { const a = (Math.PI * i) / 10, q = i % 2 ? 44 : 66 + 7 * Math.sin(i * 2.3); return `${(q * Math.sin(a)).toFixed(1)},${(-q * Math.cos(a)).toFixed(1)}`; }).join(' ');
  const sword = <g><path d="M-4,-40 L0,-48 L4,-40 L4,18 L-4,18z" fill="#fff" stroke={INK} strokeWidth={3} strokeLinejoin="round" /><path d="M-13,18 H13 V24 H-13z M-4,24 H4 V38 H-4z" fill="#f2c443" stroke={INK} strokeWidth={3} /></g>;
  return (
    <g>
      {kind === 'battle' && [0, 1].map((i) => { const k = ((t + i * 22) % 44) / 44; return <circle key={i} r={(60 + 80 * k) * z} fill="none" stroke={red} strokeWidth={7 * (1 - k) * z} opacity={t > 4 ? 0.75 * (1 - k) : 0} />; })}
      <g transform={`scale(${sc})`}>
        {kind === 'battle' ? <g><polygon points={star} fill={red} stroke="#fff" strokeWidth={6} strokeLinejoin="round" /><g transform="rotate(42)">{sword}</g><g transform="rotate(-42)">{sword}</g></g>
          : kind === 'dot' ? <circle r={13} fill="#fff" stroke={INK} strokeWidth={6} />
          : <g><path d="M-36,22 V-14 H-24 V-4 H-12 V-14 H12 V-4 H24 V-14 H36 V22z" fill="#d9b27a" stroke={INK} strokeWidth={5} strokeLinejoin="round" /><path d="M-9,22 V8 Q0,-2 9,8 V22z" fill={INK} />
            {kind === 'taken' && <g transform="translate(0 -12)"><Banner text={m.flag ?? '秦'} color={m.color ?? INK} f={f} u={0.62} /></g>}</g>}
      </g>
      {text && <g opacity={cl((t - 2) / 5)}>
        <rect x={bx} y={by} width={bw} height={h} rx={12 * z} fill={kind === 'battle' ? red : 'rgba(255,250,236,.95)'} stroke={kind === 'battle' ? '#fff' : INK} strokeWidth={4 * z} />
        <text x={bx + bw / 2} y={by + fs * 1.0} textAnchor="middle" fontFamily={SERIF} fontWeight={900} fontSize={fs} fill={kind === 'battle' ? '#fff' : INK}>{text}</text>
        {m.note && <text x={bx + bw / 2} y={by + fs * 1.22 + ns * 0.95} textAnchor="middle" fontFamily={FONT} fontWeight={800} fontSize={ns} fill={kind === 'battle' ? '#ffe3c8' : '#6b5a40'}>{m.note}</text>}
      </g>}
    </g>
  );
};
/** A pop: grows in from 0.55 with an overshoot (reveal), or a bump up and back (highlight). t = frames since it. */
const bounce = (t: number, grow: boolean) =>
  grow ? 1 - 0.45 * Math.exp(-t / 5) * Math.cos(t / 2.4) : 1 + 0.22 * Math.exp(-t / 6) * Math.sin(t / 2.4);
const yearText = (y: number) => (y < 0 ? `前 ${-y}` : `${y}`);

/** The whole frame is the map. */
export const HexMapScene: React.FC<SceneProps> = ({f, dur, params}) => {
  const {width, height} = useVideoConfig();
  return (
    <AbsoluteFill style={{background: SEA}}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="100%">
        <HexMapView f={f} dur={dur} params={params} x={0} y={0} w={width} h={height} />
      </svg>
    </AbsoluteFill>
  );
};

/**
 * The map inside a box of an outer svg (x, y, w, h in its units): the hexmap scene, or the face of a 火柴人 mapboard
 * (stick.tsx, prop `mapboard` with `map = {...}`) with the figures still standing in front. Besides the params above,
 * `at` / `until` (0..1 of the shot) set when the map's own timeline runs; before `at` it holds the first year.
 */
const prepCache = new WeakMap<Hex, ReturnType<typeof prepare>>();
const prep = (d: Hex) => {
  let g = prepCache.get(d);
  if (!g) prepCache.set(d, (g = prepare(d)));
  return g;
};
const lonlat = (d: Hex, [lon, lat]: number[]): [number, number] => [(lon - d.bbox[0]) * d.K * d.cx, (d.bbox[3] - lat) * d.K];

/** Where the camera is on frame f0 (of a shot dur0 long), for a map drawn in a VW × VH box: the years shown, which flip is
 * running, and the view box (map units). HexMapView draws with it; useMapPoint (stick.tsx) places figures with it. */
function frameOf(d: Hex, g: ReturnType<typeof prepare>, params: any, f0: number, dur0: number, VW: number, VH: number) {
  const t0 = (params.at ?? 0) * dur0, t1 = (params.until ?? 1) * dur0;
  const f = Math.max(0, Math.min(f0, t1) - t0), dur = Math.max(1, t1 - t0);
  const u = Math.max(0.5, VW / 1920);                     // size of the plaque, relative to a full frame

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

  // camera
  // default camera: frames the land of the year on screen, moving with the flip; a slow push in on each hold
  // fit = "all": one still view that holds every state of every year shown (no camera move)
  const all = params.fit === 'all' ? g.fitView(steps.map((x) => x.snap)) : null;
  const fitA = all ?? g.fitView([A]), fitB = all ?? g.fitView([B]);
  const fit = (aspect: number, zoom: number) => {
    const p = fitA(aspect, zoom), q = fitB(aspect, zoom), k = step > 0 ? ease(cl(kFlip * 1.25)) : 1;
    return {x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), w: lerp(p.w, q.w, k)};
  };
  const vv = params.view ? (Array.isArray(params.view) ? params.view : [params.view, params.view]) : null;
  const bx: number[] = params.box ?? [0, 0, 1, 1], bw = bx[2] - bx[0], bh = bx[3] - bx[1];
  const asp = (VW * bw) / (VH * bh);
  const toBox = (v: any) => {
    const w = v.w * d.K * d.cx;
    const [x, y] = [(v.c[0] - d.bbox[0]) * d.K * d.cx, (d.bbox[3] - v.c[1]) * d.K];
    return {x: x - w / 2, y: y - w / asp / 2, w};
  };
  // a view of the box → the view of the whole frame
  const whole = (b: {x: number; y: number; w: number}) => {
    const w = b.w / bw;
    return {x: b.x - bx[0] * w, y: b.y - (bx[1] * w * VH) / VW, w};
  };
  const hold = step > 0 ? cl((into - per * flipShare) / Math.max(1, len - per * flipShare)) : cl(into / len);
  const box0 = whole(vv ? toBox(vv[0]) : fit(asp, 1.0));
  const box1 = whole(vv ? toBox(vv[1]) : fit(asp, all ? 1.0 : 0.96));
  const kc = vv ? ease(f / Math.max(1, dur)) : hold;
  const vb = {x: lerp(box0.x, box1.x, kc), y: lerp(box0.y, box1.y, kc), w: lerp(box0.w, box1.w, kc)};
  // never show past the edge of the grid: no wider or taller than it, and inside it
  vb.w = Math.min(vb.w, d.W, (d.H * VW) / VH);
  const vh = (vb.w * VH) / VW;
  vb.x = vb.w >= d.W ? (d.W - vb.w) / 2 : Math.max(0, Math.min(d.W - vb.w, vb.x));
  vb.y = vh >= d.H ? (d.H - vh) / 2 : Math.max(0, Math.min(d.H - vh, vb.y));
  const s = vb.w / VW;                                    // svg units per screen pixel
  return {f, dur, u, steps, n, step, kFlip, flipping, A, B, vb, s, hold, into, len};
}



/** For a 火柴人 shot over a full-frame map (1920 × 1080): turns a place name of the map ("孟津") or [lon, lat] into the point
 * on screen at frame f, so figures, props and effects can stand where things happened. null when the shot has no map. */
export function useMapPoint(params: any | null, f: number, dur: number) {
  const d = useHex(params ? params.map ?? 'zhou' : null);
  if (!d || !params) return null;
  const {vb} = frameOf(d, prep(d), params, f, dur, 1920, 1080);
  const k = 1920 / vb.w;
  return (pt: any): [number, number] | null => {
    const q = typeof pt === 'string' ? d.places[pt] : Array.isArray(pt) && pt.length === 2 && typeof pt[0] === 'number' ? lonlat(d, pt) : null;
    return q ? [(q[0] - vb.x) * k, (q[1] - vb.y) * k] : null;
  };
}

export const HexMapView: React.FC<{f: number; dur: number; params: any; x: number; y: number; w: number; h: number}> = ({f: f0, dur: dur0, params, x: X, y: Y, w: VW, h: VH}) => {
  const d = useHex(params.map ?? 'zhou');
  if (!d) return <rect x={X} y={Y} width={VW} height={VH} fill={SEA} />;
  const g = prep(d);
  const {f, dur, u, steps, step, kFlip, flipping, A, B, vb, s} = frameOf(d, g, params, f0, dur0, VW, VH);
  const own = (sn: number, i: number) => g.owner(sn, i);
  const R = d.R;
  const P = (pt: any): [number, number] | null => (typeof pt === 'string' ? d.places[pt] ?? null : Array.isArray(pt) ? lonlat(d, pt) : null);

  const hit = (params.marks ?? []).filter((m: any) => m.kind === 'battle').map((m: any) => f0 - (m.t ?? 0) * dur0).find((t: number) => t >= 0 && t < 14);
  const jolt = hit === undefined ? [0, 0] : [Math.sin(hit * 2.6) * 16 * s * Math.exp(-hit / 4), Math.cos(hit * 3.1) * 11 * s * Math.exp(-hit / 4)];

  // static layers: one path per owner (cells not flipping right now)
  const moving = new Map<number, number>();                // cell -> its own progress 0..1
  if (step > 0 && kFlip < 1) {
    const ch = g.changes(A, B);
    for (const [i, delay] of ch) moving.set(i, cl((kFlip - delay * 0.6) / 0.4));
  }
  const groups = g.groups(B, moving);                      // cells that do not change are the same in A and B
  // neighbours without a colour of their own: a shade darker than open land, so the states in the story stand out
  const blank = (o: string) => !o || hidden(o) || (d.states[g.idx(o)].minor && !params.minor);
  const own2 = (o: string): string | undefined => params.colors?.[d.states[g.idx(o)].zh];
  const colorOf = (o: string) => (o === '' || hidden(o) ? LAND : d.states[g.idx(o)].minor && !params.minor ? '#e2d3ae' : own2(o) ? tint(own2(o)!, 0.42) : params.colors ? tint(d.states[g.idx(o)].color, 0.68) : d.states[g.idx(o)].color);

  // show / pop / reveal: per state (Chinese name), on the shot's clock
  const pops: Record<string, number> = {};
  (params.pop ?? []).forEach((p: any) => (pops[p.state] = (p.at ?? 0) * dur0));
  const showSet: Set<string> | null = params.show ? new Set(params.show) : null;
  const hidden = (o: string) => {
    if (!o) return false;
    const zh = d.states[g.idx(o)].zh;
    if (showSet && !showSet.has(zh)) return true;
    return !!params.reveal && zh in pops && f0 < pops[zh];
  };
  const popK = (zh: string) => (zh in pops && f0 >= pops[zh] ? f0 - pops[zh] : -1);   // frames since its pop
  const hiddenCodes = new Set<string>();
  d.cells.forEach((_, i) => {
    for (const sn of [A, B]) {
      const o = own(sn, i);
      if (o && hidden(o)) hiddenCodes.add(o);
    }
  });
  // borders: crossfade A -> B over the flip
  const bA = g.borders(A, hiddenCodes), bB = g.borders(B, hiddenCodes);
  const bk = step > 0 ? ease(kFlip) : 1;

  // labels: same state glides, others fade
  const LA = d.snaps[A].labels, LB = d.snaps[B].labels;
  const ids = new Set([...Object.keys(LA), ...Object.keys(LB)]);
  const labels: React.ReactNode[] = [];
  ids.forEach((k) => {
    const st = d.states[+k];
    if (st.minor && !params.minor) return;
    if (showSet && !showSet.has(st.zh)) return;
    if (params.reveal && st.zh in pops && f0 < pops[st.zh]) return;
    const a = LA[k], b = LB[k];
    const kk = step > 0 ? ease(cl((kFlip - 0.3) / 0.7)) : 1;
    const p = a && b ? [lerp(a[0], b[0], kk), lerp(a[1], b[1], kk), lerp(a[2], b[2], kk), lerp(a[3], b[3], kk)] : (b ?? a)!;
    const op = a && b ? 1 : b ? kk : 1 - kk;
    if (op <= 0.01 || p[2] < 4) return;
    const px = Math.max(20 * s, Math.min(96 * s, p[3] * R * 0.95, Math.sqrt(p[2]) * R * 0.55));   // by how deep the land is
    const pk = popK(st.zh);
    const scale = (b && !a ? 0.6 + 0.4 * kk : 1) * (pk >= 0 ? bounce(pk, !!params.reveal) : 1);
    labels.push(
      <text key={k} x={p[0]} y={p[1]} dy={px * 0.36} textAnchor="middle" fontFamily={SERIF} fontWeight={900} fontSize={px}
        fill="#fff" stroke={INK} strokeWidth={px * 0.16} paintOrder="stroke" opacity={op}
        transform={`translate(${p[0]} ${p[1]}) scale(${scale}) translate(${-p[0]} ${-p[1]})`}>{st.zh}</text>);
  });

  // the year: rolls during a flip
  const y0 = steps[Math.max(0, step - 1)].year, y1 = steps[step].year;
  const yr = step > 0 ? Math.round(lerp(y0, y1, ease(kFlip))) : y1;

  const right = params.yearSide === 'right';
  const yearW = (yearText(yr).length * 32 + 80) * u, yearH = 84 * u;
  const pop = 1 + (flipping ? 0.06 * Math.sin(Math.PI * kFlip) : 0);
  return (
    <g>
      <rect x={X} y={Y} width={VW} height={VH} fill={SEA} />
      <svg x={X} y={Y} width={VW} height={VH} viewBox={`${vb.x + jolt[0]} ${vb.y + jolt[1]} ${vb.w} ${(vb.w * VH) / VW}`} preserveAspectRatio="xMidYMid slice">
        <defs>
          <filter id="hx-shadow" x="-5%" y="-5%" width="110%" height="110%">
            <feDropShadow dx={0} dy={6 * s} stdDeviation={5 * s} floodColor="#1d3a48" floodOpacity={0.35} />
          </filter>
        </defs>
        {d.land && <path d={d.land} fill={LAND} stroke="#b9a983" strokeWidth={Math.max(1.5, 2 * s)} strokeLinejoin="round" />}
        <g filter="url(#hx-shadow)">
          {[...groups.entries()].map(([o, p]) => {
            const st = o ? d.states[g.idx(o)] : null;
            const pk = st && !hidden(o) ? popK(st.zh) : -1;
            // open land and uncoloured neighbours: no hexes, just the flat land under them (old maps without an outline: closed tiles)
            if (!o || hidden(o) || (st!.minor && !params.minor)) return d.land ? null : <path key={o || '-'} d={p} fill={colorOf(o)} stroke={colorOf(o)} strokeWidth={R * 0.1} />;
            if (pk < 0 || pk > 40) return <path key={o || '-'} d={p} fill={colorOf(o)} />;
            const L = d.snaps[B].labels[String(g.idx(o))] ?? d.snaps[A].labels[String(g.idx(o))];
            const sc = bounce(pk, !!params.reveal);
            const cxy = L ? `${L[0]} ${L[1]}` : '0 0';
            return (
              <g key={o} transform={`translate(${cxy}) scale(${sc}) translate(${L ? -L[0] : 0} ${L ? -L[1] : 0})`}>
                <path d={p} fill={colorOf(o)} stroke="#fff" strokeWidth={R * 0.35 * Math.max(0, 1 - pk / 18)} />
              </g>
            );
          })}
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
              <path d={g.hexPath(0, 0, R * 0.97)} opacity={d.land && blank(t < 0.5 ? from : to) ? 0 : 1} fill={colorOf(t < 0.5 ? from : to)} stroke={t >= 0.5 && t < 1 ? '#fff' : 'none'} strokeWidth={R * 0.12 * (1 - t)} />
            </g>
          );
        })}
        {(params.paint ?? []).map((q: any, qi: number) => {
          const p = P(q.pos), k = cl((f0 - (q.t ?? 0) * dur0) / Math.max(1, (q.len ?? 0.25) * dur0)), rr = (q.r ?? 0.8) * d.K;
          if (!p || k <= 0) return null;
          const c = params.colors?.[q.to], col = c ? tint(c, 0.3) : d.states.find((x) => x.zh === q.to)?.color ?? q.to;
          return <g key={`p${qi}`}>{d.cells.map(([x, y], i) => {
            const e = Math.hypot(x - p[0], y - p[1]) / rr;
            if (e > 1 || !own(B, i)) return null;
            const z = ease(cl((k - e * 0.6) / 0.4));
            return z > 0 ? <path key={i} d={g.hexPath(x, y, R * 1.0 * z)} fill={col} stroke="#fff" strokeWidth={R * 0.1} strokeLinejoin="round" /> : null;
          })}</g>;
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
        {(params.routes ?? (params.route ? [params.route] : [])).map((r: any, ri: number) => {
          // a route: from → to, or a path through several places ([lon, lat] works too); drawn on as an arrow
          const pts0 = (r.path ?? [r.from, r.to]).map(P).filter(Boolean) as [number, number][];
          if (pts0.length < 2) return null;
          const k0 = cl((f0 - (r.at ?? 0.2) * dur0) / Math.max(1, (r.len ?? 0.3) * dur0)), k = r.linear ? k0 : ease(k0);   // linear: steady speed (a walker keeps pace)
          if (k <= 0) return null;
          const bend = r.bend ?? (pts0.length > 2 ? 0.12 : 0.3);
          const all: number[][] = [];
          for (let j = 0; j + 1 < pts0.length; j++) {
            const a = pts0[j], b = pts0[j + 1];
            const mx = (a[0] + b[0]) / 2 , my = (a[1] + b[1]) / 2 - Math.hypot(b[0] - a[0], b[1] - a[1]) * bend;
            for (let i = j ? 1 : 0; i <= 30; i++) {
              const t = i / 30;
              all.push([(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * mx + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * my + t * t * b[1]]);
            }
          }
          // cut at k of the whole length (not of the point count: segments differ in length)
          const cum = [0];
          for (let i = 1; i < all.length; i++) cum.push(cum[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]));
          const goal = cum[cum.length - 1] * k;
          let m = 1;
          while (m < all.length - 1 && cum[m] < goal) m++;
          const q = cl((goal - cum[m - 1]) / Math.max(1e-6, cum[m] - cum[m - 1]));
          const pts = [...all.slice(0, m), [lerp(all[m - 1][0], all[m][0], q), lerp(all[m - 1][1], all[m][1], q)]];
          const [ex, ey] = pts[pts.length - 1], [px, py] = pts[pts.length - 2];
          const ang = (Math.atan2(ey - py, ex - px) * 180) / Math.PI;
          const w = (r.w ?? 1) * s, col = r.color ?? '#c8332b';
          const dd = 'M' + pts.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' L');
          return (
            <g key={ri}>
              <path d={dd} fill="none" stroke="#fff" strokeWidth={16 * w} strokeLinecap="round" strokeLinejoin="round" />
              <path d={dd} fill="none" stroke={col} strokeWidth={9 * w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${22 * w} ${14 * w}`} />
              <path d={`M${18 * w},0 L${-14 * w},${-14 * w} L${-8 * w},0 L${-14 * w},${14 * w}z`} transform={`translate(${ex} ${ey}) rotate(${ang})`} fill={col} stroke="#fff" strokeWidth={3 * w} />
              {r.halt && k0 >= 1 && <g transform={`translate(${ex} ${ey}) rotate(${ang})`}><line x1={34 * w} y1={-46 * w} x2={34 * w} y2={46 * w} stroke="#fff" strokeWidth={24 * w} strokeLinecap="round" /><line x1={34 * w} y1={-46 * w} x2={34 * w} y2={46 * w} stroke="#c8332b" strokeWidth={14 * w} strokeLinecap="round" /></g>}
              {r.who && <g transform={`translate(${ex} ${ey})`}><Banner text={r.who} color={col} f={f0} u={s} k={r.w ?? 1} /></g>}
            </g>
          );
        })}
        {(params.marks ?? []).map((m: any, mi: number) => {
          const p = P(m.pos), t = f0 - (m.t ?? 0) * dur0;
          return p && t >= 0 && f0 < (m.off ?? 2) * dur0 ? <g key={mi} transform={`translate(${p[0]} ${p[1]}) scale(${s})`}><Mark m={m} t={t} f={f0} /></g> : null;
        })}
        {(params.tags ?? []).map((t: any, ti: number) => {
          // a badge on a state's name (称王: 「王」), popping in at `at`
          const t0 = (t.at ?? 0) * dur0;
          if (f0 < t0) return null;
          const LB2 = d.snaps[B].labels;
          const id = Object.keys(LB2).find((k) => d.states[+k].zh === t.state);
          if (!id) return null;
          const L = LB2[id];
          const px = Math.max(20 * s, Math.min(96 * s, L[3] * R * 0.95, Math.sqrt(L[2]) * R * 0.55));
          const rr = 34 * s, sc = bounce(f0 - t0, true);
          const cx = L[0] + px * 0.62 + rr * 0.6, cy = L[1] - px * 0.5 - rr * 0.4;
          return (
            <g key={ti} transform={`translate(${cx} ${cy}) scale(${sc})`}>
              <path d={`M${-rr * 0.9},${-rr * 0.55} L${-rr * 0.5},${-rr * 1.25} L0,${-rr * 0.7} L${rr * 0.5},${-rr * 1.25} L${rr * 0.9},${-rr * 0.55}z`} fill="#f2c443" stroke={INK} strokeWidth={3 * s} strokeLinejoin="round" />
              <circle r={rr} fill="#f2c443" stroke={INK} strokeWidth={4 * s} />
              <text y={rr * 0.36} textAnchor="middle" fontFamily={SERIF} fontWeight={900} fontSize={rr * 1.15} fill="#8a1f14">{t.text ?? '王'}</text>
            </g>
          );
        })}
      </svg>
      {params.title && (() => {
        const t = String(params.title), w2 = Math.max([...t].length * 76, [...String(params.when ?? '')].length * 34) + 72, h2 = params.when ? 166 : 116, k = cl(f0 / 7);
        return (
          <g transform={`translate(${X + 70 * u - 60 * (1 - ease(k))} ${Y + 62 * u}) scale(${u})`} opacity={k}>
            <rect width={w2} height={h2} rx={14} fill="rgba(255,250,236,.96)" stroke={INK} strokeWidth={5} />
            <rect x={0} y={0} width={16} height={h2} rx={6} fill="#c8332b" />
            <text x={w2 / 2 + 6} y={84} textAnchor="middle" fontFamily={SERIF} fontWeight={900} fontSize={72} fill={INK}>{t}</text>
            {params.when && <text x={w2 / 2 + 6} y={138} textAnchor="middle" fontFamily={FONT} fontWeight={800} fontSize={36} fill="#8a5a2a">{params.when}</text>}
          </g>
        );
      })()}
      {params.year !== false && (
        <g transform={`translate(${right ? X + VW - 110 * u - yearW : X + 110 * u} ${Y + VH - 64 * u}) scale(${pop})`}>
          <rect x={0} y={-yearH} width={yearW} height={yearH} rx={14 * u} fill="rgba(255,250,236,.94)" stroke={INK} strokeWidth={4 * u} />
          <text x={yearW / 2} y={-yearH * 0.27} textAnchor="middle" fontFamily={SERIF} fontWeight={900} fontSize={54 * u} fill={INK}>
            {yearText(yr)}<tspan fontSize={32 * u} dx={6 * u}>年</tspan>
          </text>
        </g>
      )}
    </g>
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
  const bCache = new Map<any, string>();
  const borders = (s: number, hide?: Set<string>) => {
    const ck = s + (hide && hide.size ? ':' + [...hide].sort().join('') : '');
    if (bCache.has(ck as any)) return bCache.get(ck as any)!;
    const own = (sn: number, i: number) => {
      const o = owner(sn, i);
      return hide && hide.has(o) ? '' : o;
    };
    let p = '';
    d.cells.forEach(([x, y], i) => {
      const o = own(s, i);
      DIRS.forEach((_, k) => {
        const j = nb[i][k];
        if (j > i || (j < 0 && !o)) return;                 // each shared edge once; coast edges only for owned land
        if (j >= 0 && own(s, j) === o) return;
        const mi = (c: string) => !c || d.states[idx(c)].minor;
        if (j >= 0 && mi(o) && mi(own(s, j))) return;   // no lines between uncoloured neighbours
        if (j >= 0 && !o && !own(s, j)) return;
        const a = 60 * k;
        const [x1, y1] = vx(x, y, a - 30, R), [x2, y2] = vx(x, y, a + 30, R);
        if (j < 0) return;                                  // the sea edge: no line, the shadow does it
        p += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
      });
    });
    bCache.set(ck as any, p);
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
