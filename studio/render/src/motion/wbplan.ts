/** 白板排程（纯函数，不依赖 React）：笔画几何、单笔队列、编辑操作时段。
 *  whiteboard.tsx 用它渲染，质检脚本 qc-ledger 用它导出笔画账本。 */
import {clamp, lerp, rnd} from './kit';


export type Pt = [number, number];
export const RED = '#a3182c', GRAY = '#6b6b6b';
export const colorOf = (c: string | undefined, ink: string) => (!c ? ink : c === 'red' ? RED : c === 'gray' ? GRAY : c);

// ---------------- 几何：一切都变成折线 ----------------
export const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const polyLen = (p: Pt[]) => { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]); return s; };
/** 折线截到前 u（0..1）长度。 */
export const cut = (p: Pt[], u: number): Pt[] => {
  if (u >= 1) return p;
  const L = polyLen(p) * u;
  const out: Pt[] = [p[0]];
  let s = 0;
  for (let i = 1; i < p.length; i++) {
    const d = dist(p[i - 1], p[i]);
    if (s + d >= L) { const k = (L - s) / Math.max(1e-6, d); out.push([lerp(p[i - 1][0], p[i][0], k), lerp(p[i - 1][1], p[i][1], k)]); return out; }
    s += d; out.push(p[i]);
  }
  return out;
};
export const seg = (a: Pt, b: Pt, n = 0): Pt[] => {
  const m = n || Math.max(2, Math.ceil(dist(a, b) / 14));
  return Array.from({length: m + 1}, (_, i) => [lerp(a[0], b[0], i / m), lerp(a[1], b[1], i / m)] as Pt);
};
export const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): Pt[] => {
  const n = Math.max(8, Math.ceil(Math.abs(a1 - a0) * Math.max(rx, ry) / 10));
  return Array.from({length: n + 1}, (_, i) => { const a = lerp(a0, a1, i / n); return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as Pt; });
};
export const quad = (a: Pt, c: Pt, b: Pt): Pt[] => {
  const n = Math.max(6, Math.ceil((dist(a, c) + dist(c, b)) / 12));
  return Array.from({length: n + 1}, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]] as Pt; });
};
export const cubic = (a: Pt, c1: Pt, c2: Pt, b: Pt): Pt[] => {
  const n = Math.max(8, Math.ceil((dist(a, c1) + dist(c1, c2) + dist(c2, b)) / 12));
  return Array.from({length: n + 1}, (_, i) => { const t = i / n, u = 1 - t; return [u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0], u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1]] as Pt; });
};
/** 平滑曲线穿过这些点（Catmull-Rom）。 */
export const smoothPts = (p: Pt[]): Pt[] => {
  if (p.length < 3) return p.length === 2 ? seg(p[0], p[1]) : p;
  const out: Pt[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
    out.push(...cubic(p1, [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6], p2).slice(i ? 1 : 0));
  }
  return out;
};
/** 简单 SVG 路径（M L H V C Q Z，大小写都支持）→ 若干笔。 */
export const parseD = (d: string): Pt[][] => {
  const toks = d.match(/[MLHVCQZmlhvcqz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const strokes: Pt[][] = [];
  let cur: Pt[] = [], p: Pt = [0, 0], start: Pt = [0, 0], cmd = '', i = 0;
  const num = () => parseFloat(toks[i++]);
  while (i < toks.length) {
    if (/[A-Za-z]/.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase();
    const P = (x: number, y: number): Pt => (rel ? [p[0] + x, p[1] + y] : [x, y]);
    switch (cmd.toUpperCase()) {
      case 'M': { if (cur.length > 1) strokes.push(cur); p = P(num(), num()); start = p; cur = [p]; cmd = rel ? 'l' : 'L'; break; }
      case 'L': { const q = P(num(), num()); cur.push(...seg(p, q).slice(1)); p = q; break; }
      case 'H': { const x = num(); const q: Pt = [rel ? p[0] + x : x, p[1]]; cur.push(...seg(p, q).slice(1)); p = q; break; }
      case 'V': { const y = num(); const q: Pt = [p[0], rel ? p[1] + y : y]; cur.push(...seg(p, q).slice(1)); p = q; break; }
      case 'C': { const c1 = P(num(), num()), c2 = P(num(), num()), q = P(num(), num()); cur.push(...cubic(p, c1, c2, q).slice(1)); p = q; break; }
      case 'Q': { const c = P(num(), num()), q = P(num(), num()); cur.push(...quad(p, c, q).slice(1)); p = q; break; }
      case 'Z': { cur.push(...seg(p, start).slice(1)); p = start; strokes.push(cur); cur = [p]; break; }
      default: i++;
    }
  }
  if (cur.length > 1) strokes.push(cur);
  return strokes;
};
/** 手抖：沿线的低频偏移（确定性），让线不那么“电脑”。 */
export const wobble = (p: Pt[], seed: number, amp = 1.3): Pt[] => p.map(([x, y], i) => [
  x + (Math.sin(i * 0.37 + seed) + 0.5 * Math.sin(i * 0.11 + seed * 2.3)) * amp,
  y + (Math.cos(i * 0.31 + seed * 1.7) + 0.5 * Math.sin(i * 0.13 + seed)) * amp] as Pt);

// ---------------- 元素 → 若干笔 ----------------
export type Stroke = {pts: Pt[]; w: number; color: string; speed: number; kind: 'line' | 'glyph'; ch?: string; font?: string; size?: number; align?: string};

export const POSES: Record<string, {la: number; lf: number; ra: number; rf: number; ll: number; rl: number; sit?: boolean}> = {
  stand: {la: -18, lf: -6, ra: 18, rf: 6, ll: -12, rl: 12},
  wave: {la: -18, lf: -6, ra: 140, rf: 30, ll: -12, rl: 12},
  point: {la: -18, lf: -6, ra: 92, rf: 0, ll: -12, rl: 12},
  cheer: {la: -150, lf: -10, ra: 150, rf: 10, ll: -14, rl: 14},
  shrug: {la: -60, lf: -100, ra: 60, rf: 100, ll: -12, rl: 12},
  think: {la: -25, lf: -10, ra: 40, rf: 140, ll: -12, rl: 12},
  sad: {la: -8, lf: 0, ra: 8, rf: 0, ll: -8, rl: 8},
  walk: {la: -30, lf: -10, ra: 30, rf: 20, ll: -25, rl: 22},
  run: {la: -60, lf: -70, ra: 70, rf: 80, ll: -40, rl: 45},
  sit: {la: 30, lf: 50, ra: 40, rf: 50, ll: 85, rl: 85, sit: true},
};

export const figure = (it: any): Pt[][] => {
  const s = it.s ?? 1, x = it.x, y = it.y, dir = it.dir ?? 1;
  const P = POSES[it.pose ?? 'stand'] ?? POSES.stand;
  const r = 34 * s, leg = 62 * s, body = 72 * s, arm = 36 * s;
  const hip: Pt = P.sit ? [x, y - 50 * s] : [x, y - leg * 1.0];
  const neck: Pt = [hip[0], hip[1] - body];
  const head: Pt = [neck[0], neck[1] - r - 2 * s];
  const limb = (o: Pt, a: number, b: number, l: number): Pt[] => {
    const r1 = (a * dir * Math.PI) / 180, r2 = ((a + b) * dir * Math.PI) / 180;
    const m: Pt = [o[0] + Math.sin(r1) * l, o[1] + Math.cos(r1) * l];
    const e: Pt = [m[0] + Math.sin(r2) * l, m[1] + Math.cos(r2) * l];
    return [...seg(o, m), ...seg(m, e).slice(1)];
  };
  const sh: Pt = [neck[0], neck[1] + 14 * s];
  // 腿用两段直线（膝盖微弯）
  const legPts = P.sit ? [
    [...seg(hip, [hip[0] + 46 * s * dir, hip[1]]), ...seg([hip[0] + 46 * s * dir, hip[1]], [hip[0] + 46 * s * dir, y]).slice(1)],
    [...seg(hip, [hip[0] + 40 * s * dir, hip[1] + 4 * s]), ...seg([hip[0] + 40 * s * dir, hip[1] + 4 * s], [hip[0] + 36 * s * dir, y]).slice(1)],
  ] : [
    [...seg(hip, [hip[0] + Math.sin((P.ll * Math.PI) / 180) * leg * 0.5 - 4 * s, hip[1] + leg * 0.5]), ...seg([hip[0] + Math.sin((P.ll * Math.PI) / 180) * leg * 0.5 - 4 * s, hip[1] + leg * 0.5], [hip[0] + Math.sin((P.ll * Math.PI) / 180) * leg - 6 * s, y]).slice(1)],
    [...seg(hip, [hip[0] + Math.sin((P.rl * Math.PI) / 180) * leg * 0.5 + 4 * s, hip[1] + leg * 0.5]), ...seg([hip[0] + Math.sin((P.rl * Math.PI) / 180) * leg * 0.5 + 4 * s, hip[1] + leg * 0.5], [hip[0] + Math.sin((P.rl * Math.PI) / 180) * leg + 6 * s, y]).slice(1)],
  ];
  // 脸：u 形眼 + 嘴（朝 dir 稍偏）
  const fx = head[0] + dir * 3 * s, fy = head[1];
  const face = it.face ?? 'smile';
  const eyes: Pt[][] = face === 'shock'
    ? [arc(fx - 10 * s, fy - 4 * s, 4 * s, 4 * s, 0, Math.PI * 2), arc(fx + 10 * s, fy - 4 * s, 4 * s, 4 * s, 0, Math.PI * 2)]
    : face === 'happy'
      ? [arc(fx - 10 * s, fy - 2 * s, 5 * s, 5 * s, Math.PI * 1.1, Math.PI * 1.9), arc(fx + 10 * s, fy - 2 * s, 5 * s, 5 * s, Math.PI * 1.1, Math.PI * 1.9)]
      : [arc(fx - 10 * s, fy - 6 * s, 3 * s, 6 * s, Math.PI * 0.9, Math.PI * 0.1 - Math.PI * 0), arc(fx + 10 * s, fy - 6 * s, 3 * s, 6 * s, Math.PI * 0.9, Math.PI * 0.1)];
  const mouth: Pt[] = face === 'sad' || face === 'worry' ? arc(fx, fy + 18 * s, 9 * s, 5 * s, Math.PI * 1.15, Math.PI * 1.85)
    : face === 'shock' ? arc(fx, fy + 12 * s, 5 * s, 6 * s, 0, Math.PI * 2)
    : face === 'plain' ? seg([fx - 7 * s, fy + 13 * s], [fx + 7 * s, fy + 13 * s])
    : arc(fx, fy + 8 * s, 9 * s, 7 * s, Math.PI * 0.2, Math.PI * 0.8);
  const brows: Pt[][] = face === 'worry' ? [seg([fx - 15 * s, fy - 14 * s], [fx - 6 * s, fy - 17 * s]), seg([fx + 6 * s, fy - 17 * s], [fx + 15 * s, fy - 14 * s])] : [];
  // 起笔顺序：头 → 脸 → 身体 → 手 → 腿（和真人画的一样）
  return [
    arc(head[0], head[1], r, r * 1.02, -Math.PI / 2 - 0.15, Math.PI * 1.5 + 0.12),
    ...brows, ...eyes, mouth,
    seg([neck[0], neck[1]], hip),
    limb(sh, P.la, P.lf, arm), limb(sh, P.ra, P.rf, arm),
    ...legPts,
  ];
};

export const icon = (it: any): Pt[][] => {
  const s = it.s ?? 1, x = it.x, y = it.y;
  switch (it.kind) {
    case 'cross': return [seg([x - 18 * s, y - 18 * s], [x + 18 * s, y + 18 * s]), seg([x + 18 * s, y - 18 * s], [x - 18 * s, y + 18 * s])];
    case 'check': return [[...seg([x - 20 * s, y], [x - 6 * s, y + 16 * s]), ...seg([x - 6 * s, y + 16 * s], [x + 22 * s, y - 20 * s]).slice(1)]];
    case 'underline': return [quad([x, y], [x + (it.len ?? 200) / 2, y + 6 * s], [x + (it.len ?? 200), y - 2 * s])];
    case 'star': {
      const p: Pt[] = Array.from({length: 11}, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = (i % 2 ? 11 : 26) * s; return [x + Math.cos(a) * r, y + Math.sin(a) * r] as Pt; });
      return [p.flatMap((q, i) => (i ? seg(p[i - 1], q).slice(1) : [q]))];
    }
    case 'heart': return [[...cubic([x, y + 24 * s], [x - 40 * s, y - 4 * s], [x - 22 * s, y - 34 * s], [x, y - 14 * s]), ...cubic([x, y - 14 * s], [x + 22 * s, y - 34 * s], [x + 40 * s, y - 4 * s], [x, y + 24 * s]).slice(1)]];
    case 'cloud': return [[...arc(x - 30 * s, y, 22 * s, 18 * s, Math.PI * 0.5, Math.PI * 1.5), ...arc(x - 5 * s, y - 18 * s, 26 * s, 22 * s, Math.PI, Math.PI * 2).slice(1),
      ...arc(x + 30 * s, y, 22 * s, 18 * s, -Math.PI * 0.5, Math.PI * 0.5).slice(1), ...seg([x + 30 * s, y + 18 * s], [x - 30 * s, y + 18 * s]).slice(1)]];
    case 'bulb': return [[...arc(x, y - 10 * s, 26 * s, 28 * s, Math.PI * 0.75, Math.PI * 2.25)], seg([x - 12 * s, y + 24 * s], [x + 12 * s, y + 24 * s]), seg([x - 10 * s, y + 32 * s], [x + 10 * s, y + 32 * s]),
      seg([x - 40 * s, y - 40 * s], [x - 50 * s, y - 50 * s]), seg([x, y - 50 * s], [x, y - 64 * s]), seg([x + 40 * s, y - 40 * s], [x + 50 * s, y - 50 * s])];
    case 'clock': { const r = 30 * s; return [arc(x, y, r, r, -Math.PI / 2, Math.PI * 1.55), seg([x, y], [x, y - r * 0.6]), seg([x, y], [x + r * 0.45, y + r * 0.2])]; }
    case 'battery': {
      const w = 90 * s, h = 36 * s, lv = clamp(it.level ?? 0.2);
      return [[...seg([x, y], [x + w, y]), ...seg([x + w, y], [x + w, y + h]).slice(1), ...seg([x + w, y + h], [x, y + h]).slice(1), ...seg([x, y + h], [x, y]).slice(1)],
        seg([x + w + 6 * s, y + h * 0.3], [x + w + 6 * s, y + h * 0.7]),
        ...Array.from({length: Math.max(1, Math.round(lv * 8))}, (_, i) => seg([x + 8 * s + i * 10 * s, y + 7 * s], [x + 8 * s + i * 10 * s, y + h - 7 * s]))];
    }
    case 'coin': { const r = 24 * s; return [arc(x, y, r, r, -Math.PI / 2, Math.PI * 1.55), arc(x, y, r * 0.62, r * 0.62, -Math.PI / 2, Math.PI * 1.52)]; }
  }
  return [];
};

export type Item = {id?: string; kind: string; at?: number; color?: string; lw?: number; speed?: number; pause?: number; [k: string]: any};
export const strokesOf = (it: Item, ink: string, i: number): Stroke[] => {
  const color = colorOf(it.color, ink), w = 3.1 * (it.lw ?? 1), sp = it.speed ?? 1;
  const L = (p: Pt[], amp = 1.2): Stroke => ({pts: wobble(p, i * 7 + p.length, amp), w, color, speed: sp, kind: 'line'});
  switch (it.kind) {
    case 'line': return [L(seg(it.from, it.to))];
    case 'path': return it.d ? parseD(it.d).map((p) => L(p)) : [L(smoothPts(it.pts))];
    case 'circle': return [L(arc(it.x, it.y, it.r, it.ry ?? it.r, -Math.PI / 2 - 0.1, Math.PI * 1.5 + 0.18))];
    case 'rect': {
      const {x, y} = it, ww = it.w, hh = it.h, j = (k: number) => (rnd(i * 13 + k) - 0.5) * 6;
      const c: Pt[] = [[x + j(1), y + j(2)], [x + ww + j(3), y + j(4)], [x + ww + j(5), y + hh + j(6)], [x + j(7), y + hh + j(8)], [x + j(1) + 4, y + j(2) - 2]];
      return [L(c.flatMap((q, k) => (k ? seg(c[k - 1], q).slice(1) : [q])), 0.8)];
    }
    case 'arrow': {
      const a: Pt = it.from, b: Pt = it.to, bend = it.bend ?? 0;
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const n: Pt = [-(b[1] - a[1]) / Math.max(1, dist(a, b)), (b[0] - a[0]) / Math.max(1, dist(a, b))];
      const shaft = bend ? quad(a, [mid[0] + n[0] * bend * 2, mid[1] + n[1] * bend * 2], b) : seg(a, b);
      const e = shaft[shaft.length - 2], ang = Math.atan2(b[1] - e[1], b[0] - e[0]), h = 22;
      const tip = (d: number): Pt[] => seg([b[0] - Math.cos(ang + d) * h, b[1] - Math.sin(ang + d) * h], b);
      return [L(shaft), L(tip(0.45), 0.5), L(tip(-0.45), 0.5)];
    }
    case 'figure': return figure(it).map((p, k) => ({...L(p, 0.7), w: w * (k === 0 ? 1.05 : 1)}));
    case 'text': {
      const chars = [...String(it.text)];
      return chars.map((ch) => ({pts: [[it.x, it.y], [it.x + 1, it.y]] as Pt[], w, color, speed: sp, kind: 'glyph' as const, ch, size: it.size ?? 46, font: it.font, align: it.align}));
    }
    default: return icon(it).map((p) => L(p, 0.9));
  }
};

// ---------------- 一支笔的排程 ----------------
export type Sched = {item: number; stroke: Stroke; t0: number; t1: number; a0: number; a1: number};
export type Op = {kind: string; at: number; target: string | string[]; by?: Pt; len?: number; scale?: number; text?: string};

/** 编辑操作占用的时段：笔在这些时段里停下。act(x) = 到 x 为止笔实际能动的时间，inv 是它的反函数。 */
export const penClock = (busy: Pt[]) => {
  const act = (x: number) => x - busy.reduce((s, [a, b]) => s + clamp(x - a, 0, b - a), 0);
  const inv = (v: number) => { let x = v; for (const [a, b] of busy) if (x >= a) x += b - a; return x; };
  return {act, inv};
};

/** 每一笔的开始 / 结束秒数：全画面只有一支笔，编辑操作期间笔停下（画到一半也会停，操作完接着画）。
 *  返回排程，同时也是给质检用的“笔画账本”（t0/t1 是墙钟秒数，a0/a1 是笔实际走的时间）。 */
export const schedule = (items: Item[], ops: Op[], ink: string, durSec: number) => {
  const busy = ops.map((o) => [o.at * durSec, o.at * durSec + opLen(o)] as Pt).sort((a, b) => a[0] - b[0]);
  const {act, inv} = penClock(busy);
  const out: Sched[] = [];
  let a = act(0.25), last: Pt | null = null;
  items.forEach((it, i) => {
    if (it.at !== undefined) a = Math.max(a, act(it.at * durSec));
    for (const st of strokesOf(it, ink, i)) {
      const first = st.pts[0];
      if (last) a += 0.06 + Math.min(0.2, dist(last, first) / 4000);           // 抬笔、移过去
      const d = st.kind === 'glyph' ? (/[\u4e00-\u9fff]/.test(st.ch ?? '') ? 0.16 : /\s/.test(st.ch ?? '') ? 0.03 : 0.08) / st.speed
        : Math.max(0.08, polyLen(st.pts) / (1300 * st.speed));                 // 线长 → 时长
      out.push({item: i, stroke: st, a0: a, a1: a + d, t0: inv(a), t1: inv(a + d)});
      a += d;
      last = st.pts[st.pts.length - 1];
    }
    a += it.pause ?? 0.1;
  });
  return {plan: out, act};
};
export const opLen = (o: Op) => o.len ?? (o.kind === 'drag' ? 1.3 : o.kind === 'retype' ? 0.4 + (o.text?.length ?? 4) * 0.12 + 0.6 : 0.9);

/** 笔在一笔里的进度：起笔慢、中间快、收笔慢，加一点不均匀。 */
export const penProgress = (u: number, seed: number) => {
  const e = u * u * (3 - 2 * u);
  return clamp(e + Math.sin(u * Math.PI * 2 + seed) * 0.035 * Math.sin(u * Math.PI));
};

// ---------------- 编辑操作的状态 ----------------
export const bboxOf = (ss: Stroke[]): [number, number, number, number] => {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const s of ss) {
    if (s.kind === 'glyph') {
      const sz = s.size ?? 46, n = 1;
      x0 = Math.min(x0, s.pts[0][0] - sz * 0.1); x1 = Math.max(x1, s.pts[0][0] + sz * n); y0 = Math.min(y0, s.pts[0][1] - sz * 0.85); y1 = Math.max(y1, s.pts[0][1] + sz * 0.2);
    } else for (const [x, y] of s.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  return [x0 - 10, y0 - 10, x1 + 10, y1 + 10];
};

