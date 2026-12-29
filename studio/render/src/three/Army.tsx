/**
 * 3D 军阵 army3d (2026-12-29): hundreds of soldiers with arms and legs, moving like people (motion capture, baked by
 * pipeline/motions.py into army-motions.json). They stand in a formation, march into another one (the legs step exactly
 * as far as the body goes), drill together, or walk round in a turning ring.
 *
 * params:
 *   armies  [{color = "#b8322a", n = 192, x = 0, z = 0, turn = 0, spears = true, shields = true, gap = 1.3, acts = [...]}, ...]
 *           (or the same fields at the top level for one army). turn = degrees the whole formation is turned (0 = faces the camera side, +z)
 *     acts  one after another, seconds: [{form = "square", do = "stand", secs = 2, move = 0}]
 *       form  square 方阵 | column 纵队 | line 横队 | wedge 锥形阵 | goose 雁行阵 | scale 鱼鳞阵 | ring 圆阵 | bagua 八卦阵
 *             (three lines to a trigram, eight trigrams round a 太极 of men). Leave out = stay in the last one
 *       move  seconds to march there from the last formation (default 0 for the first, 4 after); gait = "run" to run
 *       do    what they do once there: stand | guard | lunge | block | kneel | bow (repeats till the act ends)
 *       wave  0.12: each rank does it this much later than the one before (0 = all at once)
 *       spin  6: the formation turns, degrees a second (they walk it)
 *       go    [x, z]: the whole army marches this far during the act (advance)
 *   view    "front" | "drill" | "reveal" | "top" | "orbit": the camera; or cams = [{t, pos, look, fov}]
 *   sky     "dawn" | "dusk" | "day"
 */
import React, {useLayoutEffect, useMemo, useRef} from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {SceneProps, useDraft} from '../theme';
import {CamKey, clamp01, dpr, Particles, Rig, SkyDome, ThreeCanvas, useEarthTex} from './kit';
import LIB from './army-motions.json';

type Mo = {loop: boolean; stride: number; frames: number[][]};
const MO = (LIB as any).motions as Record<string, Mo>;
const [HIP, SPN, NCK, HED, RSH, REL, RHA, LSH, LEL, LHA, RHP, RKN, RAN, RTO, LHP, LKN, LAN, LTO] = Array.from({length: 18}, (_, i) => i);
const LEG = 0.86;                       // metres to a leg length
const rnd = (n: number) => { const s = Math.sin(n * 91.7 + 3.1) * 43758.5453; return s - Math.floor(s); };
const sm = (t: number) => { t = clamp01(t); return t * t * (3 - 2 * t); };

// ---------------- formations ----------------
/** a place: x, z, the way it faces, its rank (for waves), and whether it carries the banner */
type Slot = {x: number; z: number; ry: number; rank: number; flag?: boolean};
// 先天八卦 clockwise from the top; lines from the inside (first) outwards, 1 = whole
const TRI: [string, number[]][] = [['乾', [1, 1, 1]], ['巽', [0, 1, 1]], ['坎', [0, 1, 0]], ['艮', [0, 0, 1]], ['坤', [0, 0, 0]], ['震', [1, 0, 0]], ['离', [1, 0, 1]], ['兑', [1, 1, 0]]];

export function formation(kind: string, n: number, g: number): Slot[] {
  const S: Slot[] = [];
  const block = (cols: number) => { const rows = Math.ceil(n / cols); for (let i = 0; i < n; i++) { const r = Math.floor(i / cols); S.push({x: ((i % cols) - (cols - 1) / 2) * g, z: ((rows - 1) / 2 - r) * g * 1.15, ry: 0, rank: r, flag: r === 0 && i % cols === Math.floor(cols / 2)}); } };
  if (kind === 'column') block(6);
  else if (kind === 'line') block(Math.ceil(n / 4));
  else if (kind === 'wedge') { let r = 0; while (S.length < n) { for (let c = 0; c <= r && S.length < n; c++) S.push({x: (c - r / 2) * g * 1.1, z: -r * g * 1.05, ry: 0, rank: r, flag: r === 0}); r++; } const m = r / 2; S.forEach((s) => { s.z += m * g; }); }
  else if (kind === 'goose') { for (let i = 0; i < n; i++) { const d = i % 8, k = Math.floor(i / 8), side = k % 2 ? 1 : -1, r = Math.ceil(k / 2); S.push({x: side * r * g * 1.25, z: r * g * 0.8 - d * g * 1.15 - n * g * 0.03, ry: 0, rank: d, flag: k === 0 && d === 0}); } }
  else if (kind === 'scale') {   // 鱼鳞: small blocks, each row of them one more than the row in front, overlapping like scales
    const k = 16; let made = 0, row = 1;
    while (made < n) { for (let b = 0; b < row && made < n; b++) for (let i = 0; i < k && made < n; i++, made++) S.push({x: (b - (row - 1) / 2) * g * 5.6 + ((i % 4) - 1.5) * g, z: -row * g * 4.9 - Math.floor(i / 4) * g, ry: 0, rank: row, flag: i === 1}); row++; }
    const c = (row * g * 4.9) / 2; S.forEach((s) => { s.z += c; });
  } else if (kind === 'ring') {
    let r = g * 2.2, left = n, k = 0;
    const rings: [number, number][] = [];
    while (left > 0) { const c = Math.min(left, Math.floor((2 * Math.PI * r) / (g * 1.05))); rings.push([r, c]); left -= c; r += g * 1.9; }
    for (const [q, c] of rings) { for (let i = 0; i < c; i++) { const a = (i / c) * Math.PI * 2; S.push({x: Math.sin(a) * q, z: Math.cos(a) * q, ry: a, rank: rings.length - k, flag: k === rings.length - 1 && i % Math.ceil(c / 8) === 0}); } k++; }
  } else if (kind === 'bagua') {
    const core = Math.round(n * 0.2), per = Math.floor((n - core) / 24), deep = per >= 14 ? 2 : 1, w = Math.floor(per / deep);
    const R0 = Math.max(g * 1.25 * w * 0.82, g * 9), step = g * (deep === 2 ? 3.3 : 2.5);
    TRI.forEach(([, ls], t) => {
      const a = Math.PI - (t / 8) * Math.PI * 2;   // 乾 at the far side, clockwise seen from above
      const ox = Math.sin(a), oz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
      ls.forEach((whole, l) => {
        const r = R0 + l * step;
        for (let i = 0; i < w; i++) for (let d = 0; d < deep; d++) {
          let u = (i - (w - 1) / 2) * g * 0.98;
          if (!whole) u = u * 0.86 + Math.sign(u || 1) * g * 0.95;    // a broken line: a gap in the middle
          S.push({x: ox * (r + d * g) + tx * u, z: oz * (r + d * g) + tz * u, ry: a, rank: 3 + l, flag: l === 2 && d === deep - 1 && i === Math.floor(w / 2)});
        }
      });
    });
    // 太极: a circle, the S inside it, and the two eyes
    const left = n - S.length, Rr = R0 - g * 3.1, ring = Math.round(left * 0.6), eyes = 8, sn = left - ring - eyes;
    for (let i = 0; i < ring; i++) { const a = (i / ring) * Math.PI * 2; S.push({x: Math.sin(a) * Rr, z: Math.cos(a) * Rr, ry: a, rank: 2}); }
    for (let i = 0; i < sn; i++) { const q = ((i + 0.5) / sn) * 2, up = q < 1, a = (up ? q : q - 1) * Math.PI, h = Rr / 2; S.push(up ? {x: Math.sin(a) * h * 0.92, z: -h - Math.cos(a) * h * 0.92, ry: Math.PI / 2, rank: 1} : {x: -Math.sin(a) * h * 0.92, z: h - Math.cos(a) * h * 0.92, ry: -Math.PI / 2, rank: 1}); }
    for (let i = 0; i < eyes; i++) { const a = ((i % 4) / 4) * Math.PI * 2, s = i < 4 ? -1 : 1; S.push({x: Math.sin(a) * g * 0.62, z: s * (Rr / 2) + Math.cos(a) * g * 0.62, ry: a, rank: 0, flag: i % 4 === 0}); }
  } else block(Math.max(4, Math.round(Math.sqrt(n * 1.5))));
  if (kind !== 'bagua' && kind !== 'ring') {   // the middle of the formation is where the army stands
    const zs = S.map((s) => s.z), m = (Math.min(...zs) + Math.max(...zs)) / 2;
    S.forEach((s) => { s.z -= m; });
  }
  return S;
}

/** Who goes where: short ways, and lines that do not all cross in the middle (start greedy, then swap while it helps). */
function assign(from: Slot[], to: Slot[]): number[] {
  const n = from.length, map = Array.from({length: n}, (_, i) => i);
  const key = (s: Slot) => Math.round(s.z / 3) * 1000 + s.x;
  const a = map.slice().sort((p, q) => key(from[p]) - key(from[q])), b = map.slice().sort((p, q) => key(to[p]) - key(to[q]));
  a.forEach((p, i) => { map[p] = b[i]; });
  const d = (i: number, j: number) => (from[i].x - to[j].x) ** 2 + (from[i].z - to[j].z) ** 2;
  for (let k = 0; k < n * 160; k++) {
    const i = Math.floor(rnd(k * 1.37) * n), j = Math.floor(rnd(k * 2.91 + 7) * n);
    if (i !== j && d(i, map[j]) + d(j, map[i]) < d(i, map[i]) + d(j, map[j])) { const t = map[i]; map[i] = map[j]; map[j] = t; }
  }
  return map;
}

type Act = {form?: string; do?: string; secs?: number; move?: number; gait?: string; wave?: number; spin?: number; go?: number[]};
type Plan = {t0: number; act: Act; slots: Slot[]; from: Slot[] | null; move: number; secs: number; spin0: number; go0: number[]}[];

function planOf(A: any): Plan {
  const n = A.n ?? 192, g = A.gap ?? 1.3;
  let t = 0, cur: Slot[] | null = null, spin = 0, go = [0, 0];
  return (A.acts?.length ? A.acts : [{form: 'square', secs: 1e4}]).map((act: Act, i: number) => {
    let from = cur, slots = cur;
    if (act.form || !cur) {
      const f = formation(act.form ?? 'square', n, g);
      slots = cur ? assign(cur, f).map((k) => f[k]) : f;
    }
    const changed = !!act.form && !!from, move = act.move ?? (changed || act.go ? 4 : 0), secs = Math.max(act.secs ?? 4, move);
    const r = {t0: t, act, slots: slots!, from: changed ? from : null, move, secs, spin0: spin, go0: go};
    t += secs; cur = slots; spin += ((act.spin ?? 0) * Math.PI / 180) * secs; go = [go[0] + (act.go?.[0] ?? 0), go[1] + (act.go?.[1] ?? 0)];
    return r;
  });
}

/** Where soldier i is at time t (in the army's own space). */
function where(P: Plan, i: number, t: number): {x: number; z: number; ry: number; k: number} {
  let k = 0;
  while (k < P.length - 1 && t >= P[k + 1].t0) k++;
  const a = P[k], s = t - a.t0, to = a.slots[i];
  let x = to.x, z = to.z;
  if (a.from) {
    const lag = 0.25 * rnd(i + 5) * Math.min(1, a.move / 4), u = sm((s - lag) / Math.max(0.1, a.move - 0.3));
    x = a.from[i].x + (to.x - a.from[i].x) * u; z = a.from[i].z + (to.z - a.from[i].z) * u;
  }
  const w = (a.act.spin ?? 0) * Math.PI / 180, tt = Math.min(s, a.secs), ramp = Math.min(1.2, a.secs / 3);
  const turned = a.spin0 + w * (tt < ramp ? (tt * tt) / (2 * ramp) * (a.secs / (a.secs - ramp / 2)) : (tt - ramp / 2) * (a.secs / (a.secs - ramp / 2)));
  const c = Math.cos(turned), n = Math.sin(turned), gu = a.act.go ? sm(s / Math.max(0.1, a.move)) : 0;
  return {x: x * c + z * n + a.go0[0] + (a.act.go?.[0] ?? 0) * gu, z: -x * n + z * c + a.go0[1] + (a.act.go?.[1] ?? 0) * gu, ry: to.ry + turned, k};
}

const sample = (m: Mo, x: number, out: Float32Array) => {
  const n = m.frames.length, i = m.loop ? ((x % n) + n) % n : Math.max(0, Math.min(n - 1, x)), p = m.frames[Math.floor(i)], q = m.frames[m.loop ? (Math.floor(i) + 1) % n : Math.min(n - 1, Math.floor(i) + 1)], w = i % 1;
  for (let j = 0; j < 54; j++) out[j] = p[j] + (q[j] - p[j]) * w;
};

// ---------------- the soldiers ----------------
const cyl = (r0: number, r1: number, k = 7) => { const g = new THREE.CylinderGeometry(r1, r0, 1, k, 1); g.translate(0, 0.5, 0); return g; };
const useParts = () => useMemo(() => {
  const spear = new THREE.CylinderGeometry(0.022, 0.022, 2.5, 5); spear.translate(0, 0.55, 0);
  const tip = new THREE.ConeGeometry(0.055, 0.28, 4); tip.translate(0, 1.94, 0);
  const plume = new THREE.ConeGeometry(0.09, 0.2, 6); plume.translate(0, 1.72, 0);
  const helmet = new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52); helmet.translate(0, 0.02, -0.012);
  const crest = new THREE.ConeGeometry(0.05, 0.2, 6); crest.translate(0, 0.27, 0);
  const shield = new THREE.BoxGeometry(0.52, 0.8, 0.05);
  const boss = new THREE.SphereGeometry(0.1, 8, 5); boss.scale(1, 1, 0.5); boss.translate(0, 0, 0.04);
  const pole = new THREE.CylinderGeometry(0.03, 0.03, 4, 5); pole.translate(0, 1.3, 0);
  const cloth = new THREE.PlaneGeometry(1.0, 1.5, 5, 1); cloth.translate(0.55, 2.4, 0);
  const foot = new THREE.BoxGeometry(0.11, 0.09, 0.27); foot.translate(0, -0.03, 0.07);
  const e1 = new THREE.SphereGeometry(0.026, 6, 5); e1.translate(0.065, -0.035, 0.175); const e2 = e1.clone().translate(-0.13, 0, 0);
  const eyes = mergeGeometries([e1, e2])!;
  return {eyes, torso: cyl(0.17, 0.22, 8), skirt: (() => { const g = new THREE.CylinderGeometry(0.17, 0.27, 0.42, 9, 1, true); g.translate(0, -0.14, 0); return g; })(), head: new THREE.SphereGeometry(0.185, 12, 9), helmet, crest,
    limbU: cyl(0.075, 0.09, 6), limbL: cyl(0.062, 0.075, 6), arm: cyl(0.052, 0.062, 6), hand: new THREE.SphereGeometry(0.07, 7, 5), foot, spear, tip, plume, shield, boss, pole, cloth};
}, []);

const Army: React.FC<{A: any; t: number}> = ({A, t}) => {
  const plan = useMemo(() => planOf(A), [JSON.stringify(A)]);
  const N = plan[0].slots.length;
  const G = useParts();
  const color = A.color ?? '#b8322a';
  // name -> [geometry, count, colour, double sided]
  const defs = useMemo(() => {
    const c = new THREE.Color(color), dark = c.clone().multiplyScalar(0.55), W = '#f6f1ea';
    return {torso: [G.torso, N, c], skirt: [G.skirt, N, dark, true], head: [G.head, N, W], helmet: [G.helmet, N, '#4a4650'], crest: [G.crest, N, c], eyes: [G.eyes, N, '#1c1a20'], limbU: [G.limbU, 2 * N, dark], limbL: [G.limbL, 2 * N, '#3a3238'],
      arm: [G.arm, 4 * N, W], hand: [G.hand, 2 * N, W], foot: [G.foot, 2 * N, '#2a2428'], spear: [G.spear, N, '#7a5230'], tip: [G.tip, N, '#e4e8ee'], plume: [G.plume, N, c], shield: [G.shield, N, dark, true], boss: [G.boss, N, '#d9b45a'],
      pole: [G.pole, N, '#5a3a22'], cloth: [G.cloth, N, c, true]} as Record<string, [THREE.BufferGeometry, number, any, boolean?]>;
  }, [G, N, color]);
  const mats = useMemo(() => Object.fromEntries(Object.entries(defs).map(([k, d]) => [k, new THREE.MeshStandardMaterial({color: d[2], roughness: k === 'tip' || k === 'boss' ? 0.35 : 0.85, metalness: k === 'tip' || k === 'boss' ? 0.5 : 0, side: d[3] ? THREE.DoubleSide : THREE.FrontSide})])), [defs]);
  const refs = useRef<Record<string, THREE.InstancedMesh | null>>({});
  // how far everyone has walked by each tenth of a second: the step of the legs follows it
  const walked = useMemo(() => {
    const end = plan[plan.length - 1].t0 + Math.min(120, plan[plan.length - 1].secs), M = Math.ceil(end * 15) + 2, D = Array.from({length: N}, () => new Float32Array(M));
    for (let i = 0; i < N; i++) { let p = where(plan, i, 0); for (let m = 1; m < M; m++) { const q = where(plan, i, m / 15); D[i][m] = D[i][m - 1] + Math.hypot(q.x - p.x, q.z - p.z); p = q; } }
    return D;
  }, [plan]);

  useLayoutEffect(() => {
    const M4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), F = new THREE.Vector3();
    const J = new Float32Array(54), K = new Float32Array(54), O = new Float32Array(54);
    const cnt: Record<string, number> = {};
    const put = (name: string, m: THREE.Matrix4) => { const r = refs.current[name]; if (r) r.setMatrixAt((cnt[name] = (cnt[name] ?? -1) + 1), m); };
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < N; i++) {
      const e = 1 / 15, p = where(plan, i, t), p0 = where(plan, i, Math.max(0, t - e)), p1 = where(plan, i, t + e);
      const vx = p1.x - p0.x, vz = p1.z - p0.z, sp = Math.hypot(vx, vz) / (t < e ? e + t : 2 * e);
      const go = sm((sp - 0.12) / 0.5), P = plan[p.k], act = P.act, s = t - P.t0 - P.move;
      const gait = MO[act.gait === 'run' || sp > 3.4 ? 'run' : 'march'];
      let ry = p.ry;
      if (go > 0) { let d = Math.atan2(vx, vz) - ry; d = Math.atan2(Math.sin(d), Math.cos(d)); ry += d * go; }
      // doing: the drill (each rank a little later), repeated
      const name = MO[act.do ?? 'stand'] ? act.do ?? 'stand' : 'stand', mo = MO[name], jit = (rnd(i) - 0.5) * 0.09;
      const own = s - (act.wave ?? 0) * P.slots[i].rank + jit, len = mo.frames.length / 30, holds = name === 'kneel' || name === 'guard' || name === 'stand';
      const u = own <= 0 ? 0 : holds ? own : own % len;
      sample(mo, holds && name !== 'kneel' ? ((u * 30 + rnd(i) * 40) % (2 * mo.frames.length - 2) >= mo.frames.length ? 2 * mo.frames.length - 2 - ((u * 30 + rnd(i) * 40) % (2 * mo.frames.length - 2)) : (u * 30 + rnd(i) * 40) % (2 * mo.frames.length - 2)) : u * 30, J);
      // the first moment of an act blends from standing at ease
      const wIn = name === 'stand' ? 1 : sm(own / 0.35);
      if (wIn < 1) { sample(MO.stand, 0, O); for (let j = 0; j < 54; j++) J[j] = O[j] + (J[j] - O[j]) * wIn; }
      if (go > 0) {
        const w = walked[i], m = Math.min(w.length - 2, t * 15), dist = w[Math.floor(m)] + (w[Math.floor(m) + 1] - w[Math.floor(m)]) * (m % 1);
        sample(gait, (dist / (gait.stride * LEG)) * gait.frames.length + jit * 12, K);
        for (let j = 0; j < 54; j++) J[j] += (K[j] - J[j]) * go;
      }
      const flag = !!P.slots[i].flag, spear = A.spears !== false && !flag, shield = A.shields !== false && !flag;
      const fight = (name === 'lunge' || name === 'guard' || name === 'block' ? 1 : 0) * wIn * (1 - go), bow = name === 'bow' ? wIn * (1 - go) : 0;
      // the hands hold what they hold: weapon upright at the side while marching, shield before the chest
      const holdAt = (ha: number, el: number, sh: number, x: number, y: number, z: number, w: number) => {
        if (w <= 0) return;
        const bx = J[SPN * 3], by = J[SPN * 3 + 1], bz = J[SPN * 3 + 2];
        const h = [bx + x, by + y, bz + z];
        for (let c = 0; c < 3; c++) { J[ha * 3 + c] += (h[c] - J[ha * 3 + c]) * w; const mid = (J[sh * 3 + c] + J[ha * 3 + c]) / 2 + (c === 1 ? -0.17 : c === 2 ? -0.1 : x > 0 ? 0.08 : -0.08); J[el * 3 + c] += (mid - J[el * 3 + c]) * w; }
      };
      const rs = Math.sign(J[RSH * 3] - J[LSH * 3]) || -1;
      if (spear || flag) holdAt(RHA, REL, RSH, rs * 0.3, 0.12, 0.26, (1 - fight) * (1 - bow));
      if (shield) holdAt(LHA, LEL, LSH, -rs * 0.2, 0.12, 0.4, (1 - 0.55 * fight) * (1 - bow));
      const cr = Math.cos(ry), sr = Math.sin(ry), big = 0.96 + rnd(i + 40) * 0.09;
      const at = (j: number, v: THREE.Vector3) => v.set(p.x + (J[j * 3] * cr + J[j * 3 + 2] * sr) * LEG * big, J[j * 3 + 1] * LEG * big, p.z + (-J[j * 3] * sr + J[j * 3 + 2] * cr) * LEG * big);
      F.set(sr, 0, cr);
      const bone = (nm: string, j0: number, j1: number, k = 1) => { at(j0, a); at(j1, b); Y.subVectors(b, a); const l = Y.length() || 1e-3; Y.multiplyScalar(1 / l); X.crossVectors(Y, F); if (X.lengthSq() < 1e-4) X.set(cr, 0, -sr); X.normalize(); Z.crossVectors(X, Y); M4.makeBasis(X.multiplyScalar(k), Y.clone().multiplyScalar(l), Z.multiplyScalar(k)); M4.setPosition(a); put(nm, M4); };
      const placed = (nm: string, q: THREE.Vector3, up: THREE.Vector3, fw: THREE.Vector3) => { Y.copy(up).normalize(); X.crossVectors(Y, fw).normalize(); Z.crossVectors(X, Y); M4.makeBasis(X, Y, Z); M4.setPosition(q); put(nm, M4); };
      bone('torso', HIP, NCK);
      at(HIP, a); at(SPN, b); const spine = b.clone().sub(a); placed('skirt', a, spine.lerp(new THREE.Vector3(0, 1, 0), 0.6), F);
      at(NCK, a); at(HED, b); const nk = b.clone().sub(a).normalize(), hd = a.clone().addScaledVector(nk, 0.2);
      placed('head', hd, nk, F); placed('eyes', hd, nk, F); placed('helmet', hd, nk, F); placed('crest', hd, nk, F);
      bone('limbU', RHP, RKN); bone('limbU', LHP, LKN); bone('limbL', RKN, RAN); bone('limbL', LKN, LAN);
      bone('arm', RSH, REL); bone('arm', REL, RHA); bone('arm', LSH, LEL); bone('arm', LEL, LHA);
      const UP = new THREE.Vector3(0, 1, 0);
      at(RHA, a); placed('hand', a.clone(), UP, F); at(LHA, b); placed('hand', b.clone(), UP, F);
      for (const [an, to] of [[RAN, RTO], [LAN, LTO]]) { at(an, a); at(to, b); const fw = b.clone().sub(a); fw.y += 0.075 * big; placed('foot', a.clone(), new THREE.Vector3(0, 1, 0).addScaledVector(fw.clone().normalize(), -fw.clone().normalize().y), fw); }
      at(RHA, a);
      // the spear: upright at rest, levelled at the enemy in a fight
      const lv = fight * (name === 'block' ? 0.5 : 0.94), dir = new THREE.Vector3(0, 1, 0).multiplyScalar(1 - lv).addScaledVector(F, lv).normalize(), side = new THREE.Vector3(cr, 0, -sr);
      const q = a.clone();
      if (spear) { const M = dir.clone(); for (const nm of ['spear', 'tip', 'plume']) placed(nm, q, M, side); } else for (const nm of ['spear', 'tip', 'plume']) put(nm, zero);
      if (shield) { at(LHA, b); b.addScaledVector(F, 0.09); for (const nm of ['shield', 'boss']) placed(nm, b.clone(), UP, F); } else for (const nm of ['shield', 'boss']) put(nm, zero);
      if (flag) { const sway = Math.sin(t * 2 + i) * 0.05, uu = new THREE.Vector3(sway, 1, 0); placed('pole', q, uu, F); const wd = new THREE.Vector3(Math.sin(t * 1.7 + i) * 0.35, 0, 1); placed('cloth', q, uu, wd); } else { put('pole', zero); put('cloth', zero); }
    }
    for (const r of Object.values(refs.current)) if (r) r.instanceMatrix.needsUpdate = true;
  });
  return <group position={[A.x ?? 0, 0, A.z ?? 0]} rotation={[0, ((A.turn ?? 0) * Math.PI) / 180, 0]}>
    {Object.entries(defs).map(([k, d]) => <instancedMesh key={k} ref={(r) => { refs.current[k] = r; }} args={[d[0], mats[k], d[1]]} frustumCulled={false} castShadow receiveShadow />)}
  </group>;
};

const SKY: Record<string, {top: string; hor: string; warm: string; ground: string; sun: string; fog: string; dir: number[]; power: number; amb: number}> = {
  dawn: {top: '#4f7fb5', hor: '#f0cfa4', warm: '#ffe0a0', ground: '#b99a70', sun: '#fff0d0', fog: '#e6c9a2', dir: [0.7, 0.75, 0.5], power: 2.6, amb: 0.5},
  dusk: {top: '#2b3050', hor: '#c9785a', warm: '#ff9a55', ground: '#8f6a4c', sun: '#ffc08a', fog: '#a96a56', dir: [-0.8, 0.5, 0.45], power: 2.8, amb: 0.42},
  day: {top: '#5f9bd8', hor: '#dfeaf2', warm: '#ffffff', ground: '#c2a878', sun: '#ffffff', fog: '#dfe6ea', dir: [0.4, 1, 0.45], power: 2.4, amb: 0.6},
};

export const ArmyScene: React.FC<SceneProps> = ({f, dur, params}) => {
  const P = params || {};
  const {width, height, fps} = useVideoConfig();
  const armies: any[] = P.armies?.length ? P.armies : [P];
  const S = SKY[P.sky] ?? SKY.dawn, t = f / fps;
  const u = f / Math.max(1, dur - 1), sh = useDraft() ? 1024 : 2048;
  // how wide the widest formation is: the cameras stand back accordingly
  const R = useMemo(() => { let r = 6; for (const A of armies) for (const p of planOf(A)) for (const s of p.slots) r = Math.max(r, Math.hypot(s.x + (A.x ?? 0), s.z + (A.z ?? 0))); return r; }, [JSON.stringify(armies)]);
  const CAMS: Record<string, CamKey[]> = {
    front: [{t: 0, pos: [R * 0.25, 1.7, R * 1.55], look: [0, 1.4, 0], fov: 38}, {t: 1, pos: [-R * 0.2, 2.6, R * 1.25], look: [0, 1.2, 0], fov: 38}],
    drill: [{t: 0, pos: [R * 1.25, 1.6, R * 0.95], look: [0, 1.1, R * 0.15], fov: 32}, {t: 1, pos: [R * 0.75, 2.4, R * 1.35], look: [-R * 0.1, 1.0, 0], fov: 32}],
    reveal: [{t: 0, pos: [0, 3, R * 1.5], look: [0, 1.2, 0], fov: 42}, {t: 0.45, pos: [0, R * 1.5, R * 1.75], look: [0, 0, R * 0.1], fov: 44}, {t: 1, pos: [0, R * 2.85, R * 0.35], look: [0, 0, 0], fov: 46}],
    top: [{t: 0, pos: [0, R * 2.95, R * 0.3], look: [0, 0, 0], fov: 46}, {t: 1, pos: [0, R * 2.8, R * 0.3], look: [0, 0, 0], fov: 46}],
    orbit: [{t: 0, pos: [R * 0.7, R * 0.4, R * 1.1], look: [0, 0, 0], fov: 42}, {t: 1, pos: [-R * 0.7, R * 0.95, R * 1.3], look: [0, 0, 0], fov: 42}],
  };
  const earth = useEarthTex(S.ground, false, 5, [150, 150]);
  const box = R * 1.35;
  return (
    <AbsoluteFill style={{background: S.fog}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 42, near: 0.1, far: 900}} gl={{antialias: true}} shadows={!P.light}>
        <fog attach="fog" args={[S.fog, R * 3, R * 12]} />
        <SkyDome top={S.top} horizon={S.hor} warm={S.warm} warmDir={S.dir} />
        <Rig cam={P._cam} sf={f} sd={dur} keys={P.cams ?? CAMS[P.view] ?? CAMS.front} t={u} f={f} />
        <ambientLight intensity={S.amb} />
        <hemisphereLight args={['#dfe8ff', S.ground, 0.7]} />
        <directionalLight position={[S.dir[0] * box * 2, S.dir[1] * box * 2, S.dir[2] * box * 2]} intensity={S.power} color={S.sun} castShadow shadow-mapSize={[sh, sh]} shadow-bias={-0.0006} shadow-normalBias={0.03}
          shadow-camera-left={-box} shadow-camera-right={box} shadow-camera-top={box} shadow-camera-bottom={-box} shadow-camera-near={0.5} shadow-camera-far={box * 6} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[Math.max(380, R * 10), 48]} /><meshStandardMaterial map={earth} roughness={1} /></mesh>
        {armies.map((A, i) => <Army key={i} A={A} t={t} />)}
        <Particles f={f} n={260} box={[-R * 1.3, 0, -R * 1.3, R * 1.3, 2.4, R * 1.3]} vel={[0.02, 0.003, 0.004]} color={S.fog} size={0.35} opacity={0.22} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
