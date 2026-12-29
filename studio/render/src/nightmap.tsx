import React, {useEffect, useId, useState} from 'react';
import {AbsoluteFill, Img, continueRender, delayRender, staticFile, useVideoConfig} from 'remotion';
import {FONT, SceneProps} from './theme';

/**
 * 夜景地图 nightmap (2026-12-29): a news map at night, seen from high up at a slant. Dark sea, glowing blue coasts,
 * warm city lights (NASA Black Marble), one or more countries lit up in amber, aircraft flying their routes, strikes
 * flashing, a time stamp at the top. Works in 16:9 and 9:16. Data: public/geo/nightmap-<region>.json and
 * nightmap-<region>-lights.png, made by pipeline/nightmap.py from Natural Earth and NASA (both public domain);
 * regions in library/geo/nightmap/regions.toml.
 *
 * Times (at, len, show ...) are shares of the shot, 0..1, or "@词" = when the narration says that word (build.py at_words). A point is a place name of the region ("哈瓦那", "Tampa")
 * or [lon, lat] (west and south negative).
 *
 * params:
 *   region   "caribbean"
 *   view     {c = [lon, lat], w = 14}   centre and width (degrees of longitude across the frame); also [view, view]
 *            (moves over the whole shot) or [{at = 0, c, w}, {at = 0.6, c, w}] (key views, eased between)
 *   tilt     30          how far the ground leans away, degrees (0 = straight down)
 *   horizon  true        the curve of the earth near the top of the frame
 *   focus    "CUB"       country code(s) lit up in amber (Natural Earth ADM0_A3: CUB, USA, MEX, VEN ...)
 *   label    true        the focus country's name, letter-spaced, on the country (or a string to use instead)
 *   places   [{name = "哈瓦那", side = "right", show = 0, sub = "凌晨 3:00", subAt = 0.5}]  a dot, a leader line and a name;
 *            at = [lon, lat] for a point not in the region file; text = the name shown, if not the lookup name
 *   stamps   [{at = 0, text = "12月27–28日"}, {at = 0.5, text = "凌晨 3:00"}]  the time stamp, top centre
 *   legend   "示意航线"   a dashed line and this text under the stamp (routes that are not real tracks)
 *   flights  [{kind = "fighter", from = [-85, 29], to = "哈瓦那", at = 0.3, len = 0.3, n = 3, label = "F-35"}]
 *            kind fighter | tanker | plane; end = when they arrive (instead of len, e.g. end = "@轰炸");
 *            n planes in a row (gap degrees apart); bend = how much the route arcs
 *            (share of its length, minus = the other way); trail "dash" (default for fighters) | "solid" | "none";
 *            stay = true keeps the planes at the end, else they fade out; orbit = {c = point, r = 0.8, deg = 300}
 *            instead of from/to: the planes circle (tankers waiting); glow "warm" | "cool"; labelSide "left" puts the
 *            label on the other side of the route
 *   blasts   [{at = "哈瓦那", t = 0.55, size = 1}]  a flash, rings going out, then embers and smoke
 *   zones    [{c = "哈瓦那", r = 2.2, text = "燃油封锁", at = 0.1, color = "#ff6b5a"}]  a dashed ring drawn round (r degrees)
 *            with a tag on top: a blockade, a no-fly zone, a search area
 *   says     [{who = "特朗普", text = "在造无人机和导弹", at = 0.1, side = "left"}]  who said what: a card in the lower half,
 *            side left | right (two sides at once) | center; text may hold \n; y = 0.6 (top of the card, share of the frame height);
 *            tone "us" (cool) | "them" (warm) | "neutral" picks the colour of the name bar
 */

type Pt = [number, number];
type Country = {en: string; zh: string; c: Pt; rings: Pt[][]};
type Data = {region: string; bbox: number[]; clip: number[]; lights: {src: string; box: number[]}[]; land: Pt[][];
  countries: Record<string, Country>; places: Record<string, [number, number, number]>};

const cache: Record<string, Data | Promise<Data>> = {};
function useData(name: string): Data | null {
  const hit = cache[name];
  const [d, setD] = useState<Data | null>(hit && !(hit instanceof Promise) ? hit : null);
  const [handle] = useState(() => (d ? null : delayRender(`nightmap ${name}`)));
  useEffect(() => {
    if (d) return;
    const p = hit instanceof Promise ? hit : (cache[name] = fetch(staticFile(`geo/nightmap-${name}.json`)).then((r) => r.json()));
    p.then((v) => {
      // ring bounding boxes, for culling
      for (const r of v.land as any[]) (r as any).bb = bbOf(r);
      for (const c of Object.values(v.countries) as any[]) for (const r of c.rings) r.bb = bbOf(r);
      cache[name] = v;
      setD(v);
      if (handle !== null) continueRender(handle);
    });
  }, [name]);
  return d;
}
const bbOf = (r: Pt[]) => {
  let a = 1e9, b = 1e9, c = -1e9, e = -1e9;
  for (const [x, y] of r) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > e) e = y; }
  return [a, b, c, e];
};

const cl = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => { t = cl(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const smooth = (t: number) => { t = cl(t); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type View = {c: Pt; w: number};
function viewAt(v: any, t: number): View {
  const def: View = {c: [-81, 25], w: 14};
  if (!v) return def;
  if (!Array.isArray(v)) return {...def, ...v};
  if (v.length === 0) return def;
  const keys = v.map((k: any, i: number) => ({at: k.at ?? (v.length === 1 ? 0 : i / (v.length - 1)), c: k.c ?? def.c, w: k.w ?? def.w}));
  if (t <= keys[0].at) return keys[0];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t <= b.at) {
      const u = ease((t - a.at) / Math.max(1e-6, b.at - a.at));
      // width eases in log space so a zoom feels even
      return {c: [lerp(a.c[0], b.c[0], u), lerp(a.c[1], b.c[1], u)], w: Math.exp(lerp(Math.log(a.w), Math.log(b.w), u))};
    }
  }
  return keys[keys.length - 1];
}

// plane silhouettes, nose up (-y), about 2 units long
const FIGHTER = 'M0,-1 L0.12,-0.55 L0.16,-0.15 L0.85,0.35 L0.85,0.5 L0.16,0.38 L0.14,0.62 L0.42,0.88 L0.42,1 L0,0.9 L-0.42,1 L-0.42,0.88 L-0.14,0.62 L-0.16,0.38 L-0.85,0.5 L-0.85,0.35 L-0.16,-0.15 L-0.12,-0.55 Z';
const TANKER = 'M0,-1 C0.09,-0.98 0.1,-0.8 0.1,-0.6 L0.1,-0.18 L0.95,0.22 L0.95,0.34 L0.1,0.12 L0.08,0.66 L0.36,0.86 L0.36,0.95 L0,0.9 L-0.36,0.95 L-0.36,0.86 L-0.08,0.66 L-0.1,0.12 L-0.95,0.34 L-0.95,0.22 L-0.1,-0.18 L-0.1,-0.6 C-0.1,-0.8 -0.09,-0.98 0,-1 Z';

export const NightMap: React.FC<SceneProps> = ({f, dur, params}) => {
  const P = params || {};
  const {width: W, height: H} = useVideoConfig();
  const d = useData(P.region || 'caribbean');
  // SVG ids must be unique on the page: the workbench shows several copies of a shot at once (some hidden), and a
  // url(#id) that lands on a hidden copy draws nothing (Cuba lost its fill, the trails their glow)
  const uid = 'nm' + useId().replace(/[^a-zA-Z0-9]/g, '');
  if (!d) return <AbsoluteFill style={{background: '#040914'}} />;
  const t = f / Math.max(1, dur - 1);
  const u = Math.min(W, H) / 1080;          // type and line unit
  const v = viewAt(P.view, t);
  const lat0 = ((d.bbox[1] + d.bbox[3]) / 2) * Math.PI / 180;
  const K = W / v.w;                         // pixels per degree of longitude at the centre
  const KY = K / Math.cos(lat0);
  const th = ((P.tilt ?? 30) * Math.PI) / 180;
  const PERS = 1.4 * Math.max(W, H);
  const cx = W / 2, cy = H * (W < H ? 0.52 : 0.55);
  const map = (lon: number, lat: number): Pt => [(lon - v.c[0]) * K, -(lat - v.c[1]) * KY];
  const proj = (lon: number, lat: number): [number, number, number] => {
    const [X, Y] = map(lon, lat);
    // a point far to the south would pass behind the eye and flip over: hold it at a tenth of the distance
    const z = Math.min(Y * Math.sin(th), PERS * 0.9);
    const s = PERS / (PERS - z);
    return [cx + X * s, cy + Y * Math.cos(th) * s, s];
  };
  const pt = (p: any): Pt => {
    if (Array.isArray(p)) return [p[0], p[1]];
    const q = d.places[p];
    return q ? [q[0], q[1]] : [v.c[0], v.c[1] + 999];
  };
  // what part of the world is on screen (generous), for culling
  const span = v.w * 1.6;
  const vis = (bb: number[]) => !(bb[2] < v.c[0] - span || bb[0] > v.c[0] + span || bb[3] < v.c[1] - span * 1.3 || bb[1] > v.c[1] + span * 2.4);
  const pathOf = (r: Pt[]) => {
    let s = '';
    for (let i = 0; i < r.length; i++) {
      const [x, y] = proj(r[i][0], r[i][1]);
      s += (i ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1);
    }
    return s + 'Z';
  };
  // the coast line: the same rings, but a piece along the cut edge of the data (the region's clip box) is not coast
  const cb = d.clip || [-999, -999, 999, 999];
  const onEdge = (a: Pt, b: Pt) => (Math.abs(a[0] - b[0]) < 1e-6 && (Math.abs(a[0] - cb[0]) < 1e-3 || Math.abs(a[0] - cb[2]) < 1e-3))
    || (Math.abs(a[1] - b[1]) < 1e-6 && (Math.abs(a[1] - cb[1]) < 1e-3 || Math.abs(a[1] - cb[3]) < 1e-3));
  const coastOf = (r: Pt[]) => {
    let s = '';
    for (let i = 0; i <= r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i % r.length];
      const [x, y] = proj(b[0], b[1]);
      s += (i === 0 || onEdge(a, b) ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
    }
    return s;
  };
  const landR = d.land.filter((r: any) => vis(r.bb));
  const landD = landR.map(pathOf).join('');
  const coastD = landR.map(coastOf).join('');
  const focus: string[] = P.focus ? (Array.isArray(P.focus) ? P.focus : [P.focus]) : [];
  const focusD = focus.map((iso) => (d.countries[iso]?.rings || []).filter((r: any) => vis(r.bb)).map(pathOf).join('')).join('');
  const focusIn = smooth((t - (P.focusAt ?? 0)) / 0.08);

  // the lights image under the same slant (CSS perspective = the proj above)

  // the earth's limb: everything is clipped to a big circle whose top sits near the top of the frame
  const R = W < H ? H * 1.6 : W * 1.4;
  const limbTop = H * (W < H ? 0.035 : 0.05);
  const horizon = P.horizon !== false;
  const clip = horizon ? `circle(${R}px at ${cx}px ${limbTop + R}px)` : undefined;

  const stroke = 1.6 * u;
  const lab = (P.label ?? true) && focus.length > 0;

  // ---------- flights ----------
  const planes: React.ReactNode[] = [];
  const trails: React.ReactNode[] = [];
  (P.flights || []).forEach((fl: any, fi: number) => {
    const at = fl.at ?? 0, len = fl.end !== undefined ? Math.max(0.02, fl.end - at) : fl.len ?? 0.3;
    const p = (t - at) / len;
    const fadeOut = fl.stay ? 1 : 1 - smooth((p - 1) / 0.25);
    const fadeIn = smooth(p / 0.06);
    const op = Math.min(fadeIn, fadeOut);
    if (p < 0 || op <= 0.001) return;
    const n = fl.n ?? 1;
    const kind = fl.kind || 'plane';
    const warm = (fl.glow ?? (kind === 'fighter' ? 'warm' : 'cool')) === 'warm';
    const trail = fl.trail ?? (kind === 'fighter' ? 'dash' : 'solid');
    const size = (fl.size ?? (kind === 'tanker' ? 46 : 42)) * u;
    // the route in lon/lat: a quadratic curve, or a circle
    let route: (s: number) => Pt;
    let rlen: number;
    if (fl.orbit) {
      const c = pt(fl.orbit.c), r = fl.orbit.r ?? 0.8, deg = ((fl.orbit.deg ?? 300) * Math.PI) / 180, a0 = ((fl.orbit.start ?? 0) * Math.PI) / 180;
      const dir = fl.orbit.cw === false ? -1 : 1;
      route = (s) => [c[0] + (r * Math.cos(a0 + dir * deg * s)) / Math.cos(lat0), c[1] + r * Math.sin(a0 + dir * deg * s)];
      rlen = r * deg;
    } else {
      const a = pt(fl.from), b = pt(fl.to);
      const dx = b[0] - a[0], dy = b[1] - a[1];
      rlen = Math.hypot(dx, dy);
      const bend = fl.bend ?? 0.18;
      const m: Pt = [(a[0] + b[0]) / 2 - dy * bend, (a[1] + b[1]) / 2 + dx * bend];
      route = (s) => [(1 - s) * (1 - s) * a[0] + 2 * (1 - s) * s * m[0] + s * s * b[0], (1 - s) * (1 - s) * a[1] + 2 * (1 - s) * s * m[1] + s * s * b[1]];
    }
    const gap = (fl.gap ?? 0.45) / Math.max(0.3, rlen);   // spacing along the route, as a share of it
    for (let k = 0; k < n; k++) {
      // planes in a row along the route; with a wide formation (spread) they also step sideways
      const sk = cl(ease(cl(p)) - k * gap * (fl.spread ? 0.4 : 1));
      const s2 = cl(sk + 0.01);
      const side = fl.spread ? (k - (n - 1) / 2) * fl.spread : 0;
      const q0 = route(sk), q1 = route(s2);
      const nx = -(q1[1] - q0[1]), ny = q1[0] - q0[0];
      const nl = Math.hypot(nx, ny) || 1;
      const off = (q: Pt): Pt => [q[0] + (nx / nl) * side, q[1] + (ny / nl) * side];
      const [x, y, sc] = proj(...off(q0));
      const [x1, y1] = proj(...off(q1));
      const ang = (Math.atan2(y1 - y, x1 - x) * 180) / Math.PI + 90;
      // trail: from the start (or the last bit of an orbit) to the plane
      if (trail !== 'none') {
        const from = fl.orbit ? Math.max(0, sk - 0.35) : 0;
        let s = '';
        const N = 28;
        for (let i = 0; i <= N; i++) {
          const ss = lerp(from, sk, i / N);
          const [tx, ty] = proj(...off(route(ss)));
          s += (i ? 'L' : 'M') + tx.toFixed(1) + ',' + ty.toFixed(1);
        }
        trails.push(
          <path key={`tr${fi}-${k}`} d={s} fill="none" stroke={warm ? '#ffe2b8' : '#8ff3ff'} strokeWidth={(trail === 'dash' ? 2.2 : 1.8) * u}
            strokeDasharray={trail === 'dash' ? `${7 * u} ${7 * u}` : undefined} strokeLinecap="round" opacity={0.75 * op}
            filter={`url(#${uid}GlowS)`} />,
        );
      }
      planes.push(
        <g key={`pl${fi}-${k}`} transform={`translate(${x},${y}) rotate(${ang}) scale(${size * sc})`} opacity={op}>
          <circle r={1.6} fill={warm ? `url(#${uid}Warm)` : `url(#${uid}Cool)`} />
          <path d={kind === 'tanker' || kind === 'plane' ? TANKER : FIGHTER} fill="#ffffff" stroke={warm ? '#ffd9a0' : '#bff8ff'} strokeWidth={0.05} />
        </g>,
      );
      if (k === 0 && fl.label) {
        // beside the lead plane, on the side away from the rest of the row; left of the path when that is clearer
        const a = ((ang - 90) * Math.PI) / 180;
        const sideSign = fl.labelSide === 'left' ? -1 : 1;
        const off = size * (1.5 + (fl.spread ? (n - 1) * 0.45 : 0));
        const lx = x - Math.sin(a) * off * sideSign, ly = y + Math.cos(a) * off * sideSign;
        planes.push(
          <text key={`pll${fi}`} x={lx} y={ly + 9 * u} textAnchor={lx < x ? 'end' : 'start'} fill="#ffffff" fontSize={32 * u} fontFamily={FONT} fontWeight={700}
            stroke="#040914" strokeWidth={4 * u} paintOrder="stroke" opacity={op}>{fl.label}</text>,
        );
      }
    }
  });

  // ---------- blasts ----------
  const blasts = (P.blasts || []).map((b: any, i: number) => {
    const bt = b.t ?? 0.5;
    const secs = ((t - bt) * dur) / 30;   // seconds since the hit (30 fps)
    if (secs < 0) return null;
    const [x, y, sc] = proj(...pt(b.at));
    const z = (b.size ?? 1) * u * sc;
    const flash = secs < 0.5 ? Math.sin(cl(secs / 0.5) * Math.PI) : 0;
    const glow = Math.exp(-secs / 1.6);
    const ember = 0.55 + 0.25 * Math.sin(secs * 9 + i);
    return (
      <g key={'b' + i}>
        {[0, 0.25, 0.5].map((dl, j) => {
          const r = cl((secs - dl) / 1.4);
          return r > 0 && r < 1 ? <ellipse key={j} cx={x} cy={y} rx={(30 + 190 * r) * z} ry={(30 + 190 * r) * z * Math.cos(th)} fill="none"
            stroke="#ffb35c" strokeWidth={3 * u * (1 - r)} opacity={(1 - r) * 0.9} /> : null;
        })}
        <circle cx={x} cy={y - 26 * z * cl(secs / 2)} r={(40 + 30 * cl(secs / 3)) * z} fill={`url(#${uid}Smoke)`} opacity={0.6 * cl(secs / 0.8)} />
        <circle cx={x} cy={y} r={95 * z} fill={`url(#${uid}Fire)`} opacity={Math.max(glow, 0.3 * ember)} />
        <circle cx={x} cy={y} r={(30 + 60 * flash) * z} fill="#fff6dc" opacity={flash} filter={`url(#${uid}GlowL)`} />
        <circle cx={x} cy={y} r={7 * z} fill="#ffd28a" opacity={0.7 + 0.3 * ember} />
      </g>
    );
  });

  // ---------- zones ----------
  const zones = (P.zones || []).map((z: any, i: number) => {
    const p = cl((t - (z.at ?? 0)) / 0.12);
    if (p <= 0) return null;
    const c = pt(z.c), r = z.r ?? 2;
    const N = 72;
    let s = '';
    let top: [number, number] = [0, 1e9];
    for (let k = 0; k <= N * p; k++) {
      const a = -Math.PI / 2 + (k / N) * Math.PI * 2;
      const [x, y] = proj(c[0] + (r * Math.cos(a)) / Math.cos(lat0), c[1] - r * Math.sin(a));
      if (y < top[1]) top = [x, y];
      s += (k ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1);
    }
    const col = z.color ?? '#ff6b5a';
    const tagOp = smooth((t - (z.at ?? 0) - 0.08) / 0.06);
    return (
      <g key={'z' + i}>
        <path d={s} fill="none" stroke={col} strokeWidth={3 * u} strokeDasharray={`${14 * u} ${10 * u}`} opacity={0.9} filter={`url(#${uid}GlowS)`} />
        {z.text && <g opacity={tagOp}>
          <rect x={top[0] - (z.text.length * 30 + 36) * u / 2} y={top[1] - 30 * u} width={(z.text.length * 30 + 36) * u} height={50 * u} rx={8 * u}
            fill="#2a0806" fillOpacity={0.85} stroke={col} strokeWidth={2 * u} />
          <text x={top[0]} y={top[1] + 6 * u} fill="#ffd6cf" fontSize={30 * u} fontFamily={FONT} fontWeight={700} textAnchor="middle" letterSpacing={2 * u}>{z.text}</text>
        </g>}
      </g>
    );
  });

  // ---------- says ----------
  const says = (P.says || []).map((q: any, i: number) => {
    const k = smooth((t - (q.at ?? 0)) / 0.05) * (1 - smooth((t - (q.hide ?? 2)) / 0.05));
    if (k <= 0.001) return null;
    const side = q.side ?? 'center';
    const tall = W < H;
    const cw = side === 'center' ? Math.min(W * 0.86, 900 * u) : W * (tall ? 0.43 : 0.36);
    const left = side === 'left' ? W * 0.05 : side === 'right' ? W * 0.95 - cw : (W - cw) / 2;
    const bar = q.tone === 'them' ? '#ff9a52' : q.tone === 'neutral' ? '#c9ced8' : '#4fc8ff';
    return (
      <div key={'q' + i} style={{position: 'absolute', left, top: H * (q.y ?? (tall ? 0.6 : 0.6)), width: cw, opacity: k,
        transform: `translateY(${(1 - k) * 20 * u}px)`, background: 'rgba(4,9,20,0.82)', borderRadius: 14 * u,
        border: `${1.5 * u}px solid ${bar}55`, borderTop: `${5 * u}px solid ${bar}`, padding: `${16 * u}px ${22 * u}px ${20 * u}px`,
        boxShadow: `0 0 ${30 * u}px ${bar}33`, fontFamily: FONT}}>
        <div style={{color: bar, fontSize: 30 * u, fontWeight: 700, letterSpacing: 2 * u, marginBottom: 8 * u}}>{q.who}</div>
        <div style={{color: '#f2f4f8', fontSize: (q.size ?? 40) * u, fontWeight: 600, lineHeight: 1.4, whiteSpace: 'pre-line'}}>{q.text}</div>
        {q.src && <div style={{color: '#8b93a3', fontSize: 20 * u, marginTop: 10 * u}}>{q.src}</div>}
      </div>
    );
  });

  // ---------- places ----------
  const places = (P.places || []).map((pl: any, i: number) => {
    const op = smooth((t - (pl.show ?? 0)) / 0.06) * (1 - smooth((t - (pl.hide ?? 2)) / 0.06));
    if (op <= 0.001) return null;
    const [x, y] = proj(...pt(pl.at ?? pl.name));
    const right = (pl.side ?? 'right') !== 'left';
    const lx = x + (right ? 1 : -1) * (pl.len ?? 120) * u, ly = y - (pl.rise ?? 22) * u;
    const subOp = pl.sub ? smooth((t - (pl.subAt ?? pl.show ?? 0)) / 0.06) : 0;
    return (
      <g key={'p' + i} opacity={op}>
        <circle cx={x} cy={y} r={15 * u} fill="none" stroke="#ffffff" strokeOpacity={0.35} strokeWidth={1.5 * u} />
        <circle cx={x} cy={y} r={6 * u} fill="#0b1220" stroke="#ffffff" strokeWidth={2.5 * u} />
        <path d={`M${x + (right ? 8 : -8) * u},${y - 3 * u} L${lx},${ly}`} stroke="#ffffff" strokeOpacity={0.7} strokeWidth={1.5 * u} />
        <text x={lx + (right ? 8 : -8) * u} y={ly + 9 * u} fill="#ffffff" fontSize={30 * u} fontFamily={FONT} fontWeight={500}
          textAnchor={right ? 'start' : 'end'} stroke="#040914" strokeWidth={5 * u} paintOrder="stroke">{pl.text ?? pl.name}</text>
        {pl.sub && (
          <text x={lx + (right ? 8 : -8) * u} y={ly + 45 * u} fill="#ffd27a" fontSize={26 * u} fontFamily={FONT} fontWeight={700}
            textAnchor={right ? 'start' : 'end'} stroke="#040914" strokeWidth={5 * u} paintOrder="stroke" opacity={subOp}>{pl.sub}</text>
        )}
      </g>
    );
  });

  // ---------- stamp + legend ----------
  const stamps: any[] = P.stamps || [];
  const stampEls = stamps.map((s, i) => {
    const next = stamps[i + 1]?.at ?? 9;
    const op = smooth((t - s.at) / 0.04) * (1 - smooth((t - next) / 0.04));
    return op > 0.001 ? (
      <div key={'s' + i} style={{position: 'absolute', left: 0, right: 0, top: H * (W < H ? 0.105 : 0.07), textAlign: 'center', opacity: op,
        color: '#8fe9ff', fontFamily: FONT, fontWeight: 700, fontSize: 38 * u, letterSpacing: 6 * u, textShadow: `0 0 ${14 * u}px rgba(80,220,255,0.7)`}}>
        {s.text}
      </div>
    ) : null;
  });

  const label = lab ? (() => {
    const c = d.countries[focus[0]];
    if (!c) return null;
    const [x, y] = proj(...((P.labelAt as Pt) ?? c.c));
    const txt = typeof P.label === 'string' ? P.label : c.zh;
    return (
      <text x={x} y={y} fill="#ffe3a6" fontSize={40 * u} fontFamily={FONT} fontWeight={700} textAnchor="middle" letterSpacing={14 * u}
        opacity={focusIn * 0.95} stroke="#3a1c04" strokeWidth={3 * u} paintOrder="stroke">{txt}</text>
    );
  })() : null;

  return (
    <AbsoluteFill style={{background: '#02050c'}}>
      <AbsoluteFill style={{clipPath: clip, background: 'radial-gradient(ellipse at 50% 70%, #0a1a33 0%, #050c1c 55%, #030812 100%)'}}>
        {/* land, under the lights */}
        <svg width={W} height={H} style={{position: 'absolute', left: 0, top: 0}}>
          <path d={landD} fill="#0a1426" />
        </svg>
        {/* city lights, slanted with CSS the same way proj slants the vectors */}
        <div style={{position: 'absolute', left: cx, top: cy, width: 0, height: 0, transformOrigin: '0 0',
          transform: `perspective(${PERS}px) rotateX(${(th * 180) / Math.PI}deg)`}}>
          {d.lights.filter((L) => vis(L.box)).map((L) => {
            const [x0, y0] = map(L.box[0], L.box[3]);
            const [x1, y1] = map(L.box[2], L.box[1]);
            return <Img key={L.src} src={staticFile(L.src)} style={{position: 'absolute', left: x0, top: y0, width: x1 - x0 + 0.5, height: y1 - y0 + 0.5, opacity: P.lights ?? 0.85}} />;
          })}
        </div>
        <svg width={W} height={H} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}}>
          <defs>
            <filter id={uid + 'GlowS'} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={2.5 * u} result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
            <filter id={uid + 'GlowM'} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={6 * u} /></filter>
            <filter id={uid + 'GlowL'} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation={14 * u} /></filter>
            <radialGradient id={uid + 'Warm'}><stop offset="0" stopColor="#ffcf8a" stopOpacity={0.85} /><stop offset="1" stopColor="#ff9a3c" stopOpacity={0} /></radialGradient>
            <radialGradient id={uid + 'Cool'}><stop offset="0" stopColor="#9ff6ff" stopOpacity={0.75} /><stop offset="1" stopColor="#38d9ff" stopOpacity={0} /></radialGradient>
            <radialGradient id={uid + 'Fire'}><stop offset="0" stopColor="#fff3c4" stopOpacity={1} /><stop offset="0.25" stopColor="#ffb04a" stopOpacity={0.85} /><stop offset="1" stopColor="#ff5a14" stopOpacity={0} /></radialGradient>
            <radialGradient id={uid + 'Smoke'}><stop offset="0" stopColor="#b9b4ad" stopOpacity={0.55} /><stop offset="1" stopColor="#6f6a66" stopOpacity={0} /></radialGradient>
            <linearGradient id={uid + 'Amber'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#c9832c" /><stop offset="1" stopColor="#7a3f0e" /></linearGradient>
          </defs>
          {/* focus country: amber, the lights show through */}
          {focusD && <path d={focusD} fill={`url(#${uid}Amber)`} opacity={0.72 * focusIn} style={{mixBlendMode: 'screen'}} />}
          {/* coasts: a wide soft glow and a thin bright line */}
          <path d={coastD} fill="none" stroke="#1d8fff" strokeWidth={stroke * 5} opacity={0.45} filter={`url(#${uid}GlowM)`} />
          <path d={coastD} fill="none" stroke="#5cc8ff" strokeWidth={stroke} opacity={0.9} strokeLinejoin="round" />
          {focusD && <path d={focusD} fill="none" stroke="#ffcf73" strokeWidth={stroke * 5} opacity={0.6 * focusIn} filter={`url(#${uid}GlowM)`} />}
          {focusD && <path d={focusD} fill="none" stroke="#ffe1a0" strokeWidth={stroke * 1.2} opacity={focusIn} strokeLinejoin="round" />}
          {label}
          {zones}
          {trails}
          {blasts}
          {planes}
          {places}
        </svg>
      </AbsoluteFill>
      {/* atmosphere along the limb */}
      {horizon && (
        <svg width={W} height={H} style={{position: 'absolute', left: 0, top: 0}}>
          <defs>
            <radialGradient id={uid + 'Limb'} cx={cx} cy={limbTop + R} r={R + 40 * u} gradientUnits="userSpaceOnUse">
              <stop offset={(R - 70 * u) / (R + 40 * u)} stopColor="#3aa0ff" stopOpacity={0} />
              <stop offset={R / (R + 40 * u)} stopColor="#5fb8ff" stopOpacity={0.55} />
              <stop offset="1" stopColor="#1a4a99" stopOpacity={0} />
            </radialGradient>
          </defs>
          <circle cx={cx} cy={limbTop + R} r={R + 40 * u} fill={`url(#${uid}Limb)`} />
        </svg>
      )}
      {stampEls}
      {says}
      {P.legend && (
        <div style={{position: 'absolute', left: 0, right: 0, top: H * (W < H ? 0.105 : 0.07) + (stamps.length ? 58 * u : 0), textAlign: 'center',
          color: '#ffd9a8', fontFamily: FONT, fontSize: 24 * u, letterSpacing: 2 * u, opacity: 0.9}}>
          <span style={{letterSpacing: 4 * u, marginRight: 14 * u}}>- - - -</span>{P.legend}
        </div>
      )}
    </AbsoluteFill>
  );
};
