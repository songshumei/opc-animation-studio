/**
 * 3D 场景「晋阳战场」（模板 jinyang3d，2026-12-22）：从高处看晋阳之战（前 455—前 453）的整片战场。
 * 晋阳城坐在洼地里；北边是晋水，智伯在河上筑坝、挖渠，把水引进洼地灌城；河的南岸是一道长堤。
 * 智家的大营扎在城西北一块低地里，紧挨着河；韩营在城西，魏营在城北。
 * 赵家掘开的是智营那一段河堤：水掉头冲进智营（反灌），韩、魏从两边杀进来（夹击）。
 * 和「大水里的城」（floodcity3d）是同一座城：城头近景、水离城头三版用那个场景，这个场景管全局。
 *
 * 默认机位（view）：
 *   plain  黄昏，从南边高处看整片平原：四家的大旗都在画面里（4b、5a、5b）
 *   A      高空机位 A：城、渠、河、堤、智营都在画面里。引水灌城（6a）和反灌（8b）用同一个机位，水流方向一反，观众就懂
 *   dam    贴近智营那段河堤（8a 掘堤）
 *   camp   智营近处（9a 夹击）
 * 运镜锚点：晋阳 城门 智营 韩营 魏营 大堤 缺口 渠 智伯 赵兵
 *
 * params（都可选，时间都是镜头的几分之几）：
 *   view = "plain"     见上
 *   weather = "dusk"   dusk 黄昏 | clear 白天 | night 夜里（营火）
 *   join = 1           韩、魏的队伍到没到营地：0 还在远处的封地，1 已经扎在智营两边；joinAt / joinLen 让它在镜头里走过来
 *   ring = 0           三家散开围住洼地：0 在营里，1 围成一圈；ringAt / ringLen
 *   flood = 0          洼地里的水：0 干，1 涨到离城头只差三版；floodFrom / floodAt / floodLen 让它涨；canal 渠里有没有水在流（flood > 0 时默认有）
 *   breakAt            这一刻智营那段河堤被掘开：水从缺口冲进智营，帐篷、人被冲翻
 *   broken = false     开镜时堤已经掘开、智营已经泡在水里（9a）
 *   charge = 0         韩、魏杀进智营：0 还在原地，1 已经冲到；chargeAt / chargeLen
 *   diggers = false    大堤上的赵兵（砍倒守堤的人，挖开口子；配合 breakAt）
 *   dayAt / dayLen     天色在镜头里慢慢变到 weatherTo（默认 clear）：黄昏变白天，表示时间过去了（「围了一年多」）
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, Easing, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, FigureLook, Glow, Instances, PaperCrowd, Particles, propGeometry, Rig, rng, SkyDome, StaticPoints, useTreeGeo} from './kit';

const ease = Easing.inOut(Easing.cubic);
const PL = 7;           // the plain round the basin
const WALL = 7;         // city wall height; 15 版
const BOARD = WALL / 15;
const CH = 18;          // the city: x, z = -18 … 18
const BASIN_TOP = WALL - 3 * BOARD;   // flood = 1: three boards left
const RIVER_Z = -92;
const RIVER_Y = 5.9;
const HOLLOW: [number, number] = [-70, -36];   // 智营, in a low hollow by the river
const HOLLOW_Y = 2.5;
const HOLLOW_TOP = 5.1;
const GULLY_X = -70;    // where the bank is cut: the water runs south down a gully into the hollow
const DAM_X = 8;        // the dam across the river; the canal leaves just upstream of it
const CANAL_X = 0;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ss = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Ground height. */
export const hAt = (x: number, z: number) => {
  let y = PL + 0.35 * Math.sin(x * 0.05 + 1) * Math.cos(z * 0.045);
  y = mix(0, y, ss(34, 46, Math.hypot(x, z)));                                       // the basin round the city
  y = Math.min(y, mix(HOLLOW_Y, PL, ss(17, 28, Math.hypot(x - HOLLOW[0], z - HOLLOW[1]))));   // 智营's hollow
  y = Math.min(y, mix(3, PL, ss(8, 13, Math.abs(z - RIVER_Z))));                      // the river bed
  if (z > RIVER_Z && z < -36) y = Math.min(y, mix(4.7, 99, ss(2.5, 4.5, Math.abs(x - CANAL_X))));   // 智伯's canal
  if (z > RIVER_Z && z < -48) y = Math.min(y, mix(3.6, 99, ss(3, 5.5, Math.abs(x - GULLY_X))));    // the gully under the bank
  return y;
};

const WEATHER: Record<string, {top: string; horizon: string; warm?: string; water: string; fog: [string, number, number]; light: number; sun?: boolean; moon?: boolean; ground: [string, string]}> = {
  dusk: {top: '#5b78b0', horizon: '#f2c48e', warm: '#ffb070', water: '#7d93a0', fog: ['#e8c9a2', 140, 520], light: 1.05, sun: true, ground: ['#b5a06c', '#8f7a4e']},
  clear: {top: '#6fa9de', horizon: '#e6eef2', water: '#6f97a8', fog: ['#dfe6ea', 160, 560], light: 1.25, sun: true, ground: ['#b7a874', '#92805a']},
  night: {top: '#0a0c1a', horizon: '#26304e', water: '#4d6488', fog: ['#151828', 90, 420], light: 0.42, moon: true, ground: ['#5a5648', '#403c32']},
};

type Army = {id: string; flag: string; color: string; n: number; cols: number; camp: [number, number]; home: [number, number]; arcs: [number, number][]; charge?: [number, number]; tents: number};
const ARMIES: Army[] = [
  {id: '智', flag: '智', color: '#3a3a44', n: 72, cols: 12, camp: [HOLLOW[0] + 2, HOLLOW[1] + 4], home: [HOLLOW[0] + 2, HOLLOW[1] + 4], arcs: [[0.95, 1.5], [1.95, 2.4]], tents: 40},
  {id: '韩', flag: '韩', color: '#4a7a3a', n: 36, cols: 9, camp: [-100, 6], home: [-62, 74], arcs: [[0.4, 0.95]], charge: [-72, -16], tents: 16},
  {id: '魏', flag: '魏', color: '#5a5aa0', n: 36, cols: 9, camp: [-30, -64], home: [88, -70], arcs: [[1.5, 1.95]], charge: [-50, -42], tents: 16},
];
const ZHAO = '#9e5a2a';

function flagTex(text: string, color: string) {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 120;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, 160, 120);
  g.strokeStyle = '#f4e6c0';
  g.lineWidth = 8;
  g.strokeRect(6, 6, 148, 108);
  g.fillStyle = '#fff8e8';
  g.font = 'bold 84px "Noto Serif SC", "Noto Serif CJK SC", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 80, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function wallTex(width: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const r = rng(3);
  g.fillStyle = '#c2a676';
  g.fillRect(0, 0, 256, 128);
  const band = 128 / 15;
  for (let i = 0; i < 15; i++) {
    g.fillStyle = `rgba(${i % 2 ? '90,70,40' : '255,240,210'},${0.06 + r() * 0.06})`;
    g.fillRect(0, i * band, 256, band);
    g.fillStyle = 'rgba(70,52,30,.5)';
    g.fillRect(0, i * band, 256, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(width / 10, 1);
  return t;
}

/** The ground: one displaced plane, coloured by height (plain / slopes / mud low down). */
function useTerrain(W: (typeof WEATHER)[string]) {
  return useMemo(() => {
    const g = new THREE.PlaneGeometry(520, 520, 260, 260).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const top = new THREE.Color(W.ground[0]), low = new THREE.Color(W.ground[1]), mud = new THREE.Color('#a08a62');
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const y = hAt(x, z);
      p.setY(i, y);
      const k = clamp01(y / PL);
      c.copy(mud).lerp(low, ss(0.2, 0.75, k)).lerp(top, ss(0.8, 0.98, k));
      const n = 0.04 * Math.sin(x * 0.7) * Math.cos(z * 0.6);
      col.set([c.r + n, c.g + n, c.b + n], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }, [W]);
}

/** Foam points running along a path (the way the water flows), spreading a little at the end. */
function flowPoints(path: number[][], n: number, f: number, speed: number, spread: number, seed: number, upto = 1) {
  const r = rng(seed);
  const seg: number[] = [];
  let tot = 0;
  for (let i = 1; i < path.length; i++) { const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2]); seg.push(d); tot += d; }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const ph = r(), off = (r() - 0.5) * 2, w = (f * speed / tot + ph) % 1;
    const u = Math.min(upto, w) * tot;
    let k = 0, acc = 0;
    while (k < seg.length - 1 && acc + seg[k] < u) acc += seg[k++];
    const q = Math.min(1, (u - acc) / seg[k]);
    const a = path[k], b = path[k + 1];
    const dx = b[0] - a[0], dz = b[2] - a[2], dl = Math.hypot(dx, dz) || 1;
    const wide = spread * (0.5 + 1.6 * (u / tot) ** 3);
    out.set([a[0] + dx * q - (dz / dl) * off * wide, a[1] + (b[1] - a[1]) * q + 0.12, a[2] + dz * q + (dx / dl) * off * wide], i * 3);
  }
  return out;
}

const VIEWS: Record<string, CamKey[]> = {
  plain: [{t: 0, pos: [-40, 78, 104], look: [-42, 0, -22], fov: 46}, {t: 1, pos: [-40, 76, 99], look: [-42, 0, -22], fov: 46}],
  A: [{t: 0, pos: [-8, 100, 66], look: [-32, 0, -38], fov: 50}, {t: 1, pos: [-9, 99, 64], look: [-32, 0, -38], fov: 50}],
  dam: [{t: 0, pos: [-50, 16, -60], look: [-70, 7.5, -81], fov: 42}, {t: 1, pos: [-52, 15, -63], look: [-70, 7.5, -81], fov: 42}],
  camp: [{t: 0, pos: [-38, 34, 6], look: [-66, 3, -32], fov: 46}, {t: 1, pos: [-39, 33, 4], look: [-66, 3, -32], fov: 46}],
};

export const JinyangField: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height, fps} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const W0 = WEATHER[params?.weather ?? 'dusk'] ?? WEATHER.dusk;
  // the light can change inside the shot (time passing): blend toward weatherTo
  const W1 = params?.dayAt !== undefined ? WEATHER[params?.weatherTo ?? 'clear'] ?? WEATHER.clear : null;
  const kd = W1 ? ease(clamp01((t - params.dayAt) / Math.max(0.01, params?.dayLen ?? 0.2))) : 0;
  const mixC = (a: string, b: string | undefined) => (b && kd > 0 ? '#' + new THREE.Color(a).lerp(new THREE.Color(b), kd).getHexString() : a);
  const W = W1 && kd > 0 ? {...W0, top: mixC(W0.top, W1.top), horizon: mixC(W0.horizon, W1.horizon), water: mixC(W0.water, W1.water),
    warm: W0.warm ? mixC(W0.warm, W1.horizon) : undefined, fog: [mixC(W0.fog[0], W1.fog[0]), W0.fog[1], W0.fog[2]] as [string, number, number],
    light: W0.light + (W1.light - W0.light) * kd} : W0;
  const night = params?.weather === 'night';
  const keys = VIEWS[params?.view ?? 'plain'] ?? VIEWS.plain;
  const prog = (v: number | undefined, from: number | undefined, at: number | undefined, len: number | undefined, def: number) => {
    const end = v ?? (at !== undefined ? 1 : def);   // a timed change with no end value runs to 1
    if (from === undefined && at === undefined) return end;
    const s = from ?? 0;
    return s + (end - s) * ease(clamp01((t - (at ?? 0.1)) / Math.max(0.01, len ?? 0.6)));
  };
  const join = prog(params?.join, params?.joinAt !== undefined ? 0 : undefined, params?.joinAt, params?.joinLen, 1);
  const ring = prog(params?.ring, params?.ringAt !== undefined ? 0 : undefined, params?.ringAt, params?.ringLen, 0);
  const charge = prog(params?.charge, params?.chargeAt !== undefined ? 0 : undefined, params?.chargeAt, params?.chargeLen, 0);
  const flood = prog(params?.flood, params?.floodFrom, params?.floodAt, params?.floodLen, 0);
  const BL = flood <= 0 ? -1 : mix(0.6, BASIN_TOP, flood);
  const canal = params?.canal ?? (flood > 0 && !params?.broken && params?.breakAt === undefined);

  // the breach: seconds since; k = how far the water has run into the camp (0 … 1)
  const breakAt: number | undefined = params?.breakAt;
  const bs = params?.broken ? 99 : breakAt === undefined ? -1 : (t - breakAt) * (dur - 1) / fps;
  const broken = bs >= 0;
  const k = broken ? Easing.out(Easing.quad)(clamp01(bs / 1.6)) : 0;
  const frontZ = mix(-56, HOLLOW[1] + 26, k);     // the wave front, running south through the camp
  const HL = broken ? mix(HOLLOW_Y - 0.5, HOLLOW_TOP, Easing.out(Easing.cubic)(clamp01(bs / 2.2))) : -1;
  const tremble = breakAt !== undefined && bs > -0.4 && bs < 0 ? 0.08 : 0;

  const anchors = {
    晋阳: [0, 3, 0], 城门: [-CH, 2, 0], 智营: [HOLLOW[0], HOLLOW_Y + 2, HOLLOW[1]], 韩营: [-100, PL + 1, 6], 魏营: [-30, PL + 1, -64],
    大堤: [GULLY_X, PL + 1, -81], 缺口: [GULLY_X, PL - 1, -74], 渠: [CANAL_X, 5, -64], 智伯: [HOLLOW[0] + 2, HOLLOW_Y, HOLLOW[1] - 6, 3.6], 赵兵: [GULLY_X, PL + 1.4, -79, 1.9],
  };

  const terrain = useTerrain(W0);
  const tree = useTreeGeo('tree', 4);
  const trees = useMemo(() => {
    const r = rng(9);
    const out: {x: number; z: number; y: number; s: number; ry: number}[] = [];
    while (out.length < 140) {
      const x = (r() - 0.5) * 420, z = -60 + (r() - 0.5) * 300;
      if (Math.hypot(x, z) < 52 || Math.hypot(x - HOLLOW[0], z - HOLLOW[1]) < 32 || Math.abs(z - RIVER_Z) < 16) continue;
      if (ARMIES.some((a) => Math.hypot(x - a.camp[0], z - a.camp[1]) < 22) || Math.abs(x - CANAL_X) < 8 && z < -36 && z > RIVER_Z) continue;
      out.push({x, z, y: hAt(x, z), s: 1.6 + r() * 1.4, ry: r() * 6});
    }
    return out;
  }, []);

  // the city: four walls with a gate in each, corner towers, houses, the hall and 赵's banner
  const wtex = useMemo(() => wallTex(CH * 2), []);
  const walls: [number, number, number, number][] = [];   // x, z, length, rotation
  const GATE = 2.2, len = CH + 1.3 - GATE, mid = GATE + len / 2;   // each side: two pieces either side of a gate
  for (const s of [-1, 1]) for (const h of [-1, 1]) {
    walls.push([h * mid, s * CH, len, 0]);
    walls.push([s * CH, h * mid, len, Math.PI / 2]);
  }
  const tower = useMemo(() => propGeometry([
    [new THREE.BoxGeometry(5, 3, 4), '#b8402e', [0, 1.5, 0]],
    [new THREE.ConeGeometry(Math.SQRT1_2, 2.2, 4).rotateY(Math.PI / 4).scale(7, 1, 6), '#3a3f4a', [0, 4.1, 0]],
  ]), []);
  const house = useMemo(() => propGeometry([
    [new THREE.BoxGeometry(3, 2.4, 3), '#e8dcc0', [0, 1.2, 0]],
    [new THREE.ConeGeometry(Math.SQRT1_2, 1.8, 4).rotateY(Math.PI / 4).scale(4, 1, 4), '#4a4f5a', [0, 3.3, 0]],
  ]), []);
  const houses = useMemo(() => {
    const r = rng(12);
    const out: {x: number; z: number; ry: number; s: number}[] = [];
    while (out.length < 34) {
      const x = (r() - 0.5) * 30, z = (r() - 0.5) * 30;
      if (Math.abs(x) < 5 && Math.abs(z) < 5) continue;
      out.push({x, z, ry: (r() - 0.5) * 0.2, s: 0.8 + r() * 0.5});
    }
    return out;
  }, []);
  const hall = useMemo(() => propGeometry([
    [new THREE.BoxGeometry(8, 1.5, 6), '#8a7a62', [0, 0.75, 0]],
    [new THREE.BoxGeometry(7, 3.6, 5), '#b8402e', [0, 3.3, 0]],
    [new THREE.ConeGeometry(Math.SQRT1_2, 2.8, 4).rotateY(Math.PI / 4).scale(10, 1, 8), '#3a3f4a', [0, 6.5, 0]],
  ]), []);

  // tents and soldiers of the three camps
  const tent = useMemo(() => propGeometry([[new THREE.ConeGeometry(2.1, 2.8, 4), '#e4d8b8', [0, 1.4, 0], [0, Math.PI / 4, 0]], [new THREE.BoxGeometry(0.12, 3.6, 0.12), '#5a4a3a', [0, 1.8, 0]]]), []);
  const tentsOf = useMemo(() => ARMIES.map((a, ai) => {
    const r = rng(30 + ai);
    return Array.from({length: a.tents}, (_, i) => {
      const cols = Math.ceil(Math.sqrt(a.tents * 1.4));
      return {x: a.camp[0] + ((i % cols) - (cols - 1) / 2) * 5.4 + (r() - 0.5) * 1.2, z: a.camp[1] - 7 - Math.floor(i / cols) * 5.2 + (r() - 0.5) * 1.2, p: r()};
    });
  }), []);
  const armyPos = (a: Army, i: number, phase: number) => {
    // camp formation (ranks facing south-east, toward the city)
    const col = i % a.cols, row = Math.floor(i / a.cols);
    const cx = a.camp[0] + (col - (a.cols - 1) / 2) * 2.4, cz = a.camp[1] + row * 2.4 + 4;
    const hx = a.home[0] + (col - (a.cols - 1) / 2) * 2.4, hz = a.home[1] + row * 2.4;
    const jj = a.id === '智' ? 1 : join;
    let x = mix(hx, cx, jj), z = mix(hz, cz, jj);
    // the ring round the basin
    const arc = a.arcs[i % a.arcs.length], m = Math.floor(i / a.arcs.length), per = Math.ceil(a.n / a.arcs.length);
    const ang = Math.PI * mix(arc[0], arc[1], (m + 0.5 + (phase - 0.5) * 0.4) / per);
    const R = 49 + (i % 3) * 2.2;
    x = mix(x, Math.cos(ang) * R, ring);
    z = mix(z, Math.sin(ang) * R, ring);
    if (a.charge && charge > 0) {
      const tx = a.charge[0] + (col - (a.cols - 1) / 2) * 1.9, tz = a.charge[1] + (row - 1.5) * 1.9;
      x = mix(x, tx, ease(charge));
      z = mix(z, tz, ease(charge));
    }
    return [x, z];
  };
  const soldiers = useMemo(() => ARMIES.map((a, ai) => {
    const r = rng(50 + ai);
    return Array.from({length: a.n}, () => ({ph: r(), dx: (r() - 0.5) * 0.8, dz: (r() - 0.5) * 0.8}));
  }), []);
  const looks: FigureLook[] = useMemo(() => ARMIES.map((a) => ({robe: a.color, inner: '#3a3a44', head: 'helmet', weapon: 'spear', mood: a.id === '智' && broken ? 'sad' : 'fierce'})), [broken]);
  const crowdItems = ARMIES.map((a, ai) => soldiers[ai].map((s, i) => {
    let [x, z] = armyPos(a, i, s.ph);
    x += s.dx; z += s.dz;
    const marching = (a.id !== '智' && ((join > 0 && join < 1) || (charge > 0 && charge < 1))) || (ring > 0 && ring < 1);
    let y = hAt(x, z) + (marching ? Math.abs(Math.sin(f * 0.5 + s.ph * 9)) * 0.25 : 0);
    let sy = 1;
    // swept: 智's men caught by the water float, tilted, and drift south
    if (a.id === '智' && broken && z < frontZ + 2 && Math.hypot(x - HOLLOW[0], z - HOLLOW[1]) < 26) {
      const w = clamp01((frontZ + 2 - z) / 8);
      z += w * 6 * k + Math.sin(f * 0.07 + s.ph * 6) * 0.6;
      x += Math.sin(f * 0.05 + s.ph * 9) * 1.2 * w;
      y = Math.max(y, HL - 1.2 - s.ph * 0.6);
      sy = 1 - 0.35 * w;
    } else if (HL > 0 && Math.hypot(x - HOLLOW[0], z - HOLLOW[1]) < 26) y = Math.max(y, HL - 0.9);   // 韩魏 wading in
    return {x, z, y, ry: a.id === '智' ? 0.6 : Math.atan2(-x, -z), s: 1.5, sy};
  }));
  const tentItems = ARMIES.map((a, ai) => tentsOf[ai].map((tt) => {
    const grow = a.id === '智' ? 1 : clamp01((join - 0.7) / 0.3);
    if (a.id === '智' && broken && tt.z < frontZ) {
      const w = clamp01((frontZ - tt.z) / 10);
      return {x: tt.x + Math.sin(f * 0.04 + tt.p * 7) * w, y: hAt(tt.x, tt.z) - 1.2 * w + (HL - HOLLOW_Y) * 0.4 * w, z: tt.z + 5 * w * k, ry: tt.p * 3 + w * 1.5, rz: 0.9 * w, rx: 0.4 * w * (tt.p - 0.5), s: 1};
    }
    return {x: tt.x, y: hAt(tt.x, tt.z), z: tt.z, ry: 0, s: Math.max(0.001, grow)};
  }));

  // the big banner of each house: it goes where its army goes
  const ftex = useMemo(() => Object.fromEntries([...ARMIES.map((a) => [a.id, flagTex(a.flag, a.color)]), ['赵', flagTex('赵', ZHAO)]]), []);
  const banners = ARMIES.map((a) => {
    const pts = crowdItems[ARMIES.indexOf(a)];
    const front = pts.slice(0, a.cols);
    const cx = front.reduce((s, p) => s + p.x, 0) / front.length, cz = front.reduce((s, p) => s + p.z, 0) / front.length;
    const down = a.id === '智' && broken ? clamp01(bs / 1.2) : 0;
    return {id: a.id, x: cx, z: cz - 4, y: hAt(cx, cz - 4), tilt: down * 1.2};
  });

  // diggers on the bank (8a): two 智 guards fall, 赵 men hack at the bank
  const diggers = params?.diggers;
  const zhaoLook: FigureLook = {robe: ZHAO, inner: '#3a3a44', head: 'helmet', weapon: 'spear', mood: 'fierce'};
  const guardLook: FigureLook = {robe: '#3a3a44', inner: '#3a3a44', head: 'helmet', weapon: 'spear', mood: 'sad'};
  const tb = breakAt ?? 0.5;
  const fell = clamp01((t - (tb - 0.35)) / 0.08);
  const zhaoMen = diggers ? [-4, -2.4, -0.8, 1, 2.6, 4.2].map((dx, i) => ({x: GULLY_X + dx * 1.3, z: -77.5 - (i % 2) * 1.2, y: PL + (broken ? -0.2 : 0) + Math.abs(Math.sin(f * 0.6 + i)) * (broken ? 0 : 0.4), ry: Math.PI + (i - 2.5) * 0.15, s: 1.3})) : [];
  const guards = diggers ? [-6.5, 6.5].map((dx) => ({x: GULLY_X + dx, z: -80.5, y: PL + 1.5, ry: 0, s: 1.3, sy: 1 - 0.8 * fell})) : [];

  // the bank: a long dyke on the south side of the river, cut where the gully starts; and 智伯's dam
  const bankSegs: [number, number][] = broken ? [[-130, GULLY_X - 5], [GULLY_X + 5, DAM_X]] : [[-130, DAM_X]];
  const chunks = useMemo(() => {
    const r = rng(77);
    return Array.from({length: 40}, () => ({x: (r() - 0.5) * 9, y: 1 + r() * 1.5, vx: (r() - 0.5) * 6, vy: 3 + r() * 6, vz: 2 + r() * 8, sp: (r() - 0.5) * 8}));
  }, []);
  const clod = useMemo(() => propGeometry([[new THREE.BoxGeometry(0.9, 0.7, 0.9), '#9a8058', [0, 0, 0]]]), []);
  const clods = broken && bs < 2.5 ? chunks.map((c) => {
    const s = bs;
    return {x: GULLY_X + c.x + c.vx * s * 0.4, y: Math.max(HOLLOW_Y, PL + c.y + c.vy * s - 9.8 * s * s * 0.5), z: -81 + c.vz * s, rx: c.sp * s, rz: c.sp * s * 0.6};
  }) : [];

  // flowing water: the canal into the basin (while 智伯 floods the city), the gully into the camp (after the cut)
  const canalPath = [[CANAL_X - 4, RIVER_Y, -86], [CANAL_X, RIVER_Y - 0.2, -70], [CANAL_X, 5.4, -48], [CANAL_X + 2, Math.max(BL, 0.5), -30]];
  const gullyPath = [[GULLY_X, RIVER_Y, -88], [GULLY_X, 5.4, -76], [GULLY_X, Math.max(HL, 4.6), -56], [GULLY_X + 3, Math.max(HL, 3), frontZ]];
  const canalFoam = canal ? flowPoints(canalPath, draft ? 60 : 320, f, 0.9, 1.6, 61) : null;
  const gullyFoam = broken ? flowPoints(gullyPath, draft ? 80 : 520, f, 1.4, 2.6, 62, clamp01(bs / 0.6)) : null;

  const riverW = 26;
  return (
    <AbsoluteFill style={{background: W.horizon}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 46, near: 0.5, far: 1200}} gl={{antialias: true}}>
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={keys} t={t} f={f} anchors={anchors} ground={0} shake={tremble || (broken && bs < 0.8 ? 0.25 * (1 - bs / 0.8) : 0)} />
        <fog attach="fog" args={[W.fog[0], W.fog[1], W.fog[2]]} />
        <SkyDome top={W.top} horizon={W.horizon} warm={W.warm} warmDir={[0.6, 0.1, -0.8]} radius={700} />
        {W.sun && <Glow pos={[260, 90, -560]} size={90} color={params?.weather === 'dusk' || !params?.weather ? '#ffd08a' : '#fff3c4'} opacity={0.9} />}
        {W.moon && <Glow pos={[-200, 220, -560]} size={40} color="#f4f0d8" opacity={0.95} />}
        <hemisphereLight args={['#ffffff', '#8a7a62', 0.85 * W.light]} />
        <ambientLight intensity={0.5 * W.light} />
        <directionalLight position={[120, 160, 80]} intensity={1.15 * W.light} />
        <mesh geometry={terrain}>
          <meshStandardMaterial vertexColors roughness={1} flatShading />
        </mesh>
        <Instances geo={tree} items={trees} roughness={1} />

        {/* the river: higher upstream of the dam, low below it */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(-260 + DAM_X) / 2, RIVER_Y, RIVER_Z]}>
          <planeGeometry args={[260 + DAM_X, riverW]} />
          <meshStandardMaterial color={W.water} roughness={0.35} metalness={0.15} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(DAM_X + 260) / 2, 3.6, RIVER_Z]}>
          <planeGeometry args={[260 - DAM_X, riverW]} />
          <meshStandardMaterial color={W.water} roughness={0.35} metalness={0.15} />
        </mesh>
        <Particles f={f} n={draft ? 40 : 300} box={[-200, RIVER_Y + 0.05, RIVER_Z - 8, DAM_X - 2, RIVER_Y + 0.2, RIVER_Z + 8]} vel={[0.5, 0, 0]} color="#f2ead8" size={0.8} opacity={0.6} seed={71} />
        {/* 智伯's dam across the river, and the bank along it */}
        <mesh position={[DAM_X, 6.6, RIVER_Z]}>
          <boxGeometry args={[4, 4, riverW + 6]} />
          <meshStandardMaterial color="#9a8058" roughness={1} />
        </mesh>
        {bankSegs.map(([a, b]) => (
          <mesh key={a} position={[(a + b) / 2, PL + 0.7 + (a === -130 && !broken ? tremble * Math.sin(f * 3) : 0), -80.5]}>
            <boxGeometry args={[b - a, 1.6, 3]} />
            <meshStandardMaterial color="#a88c5e" roughness={1} />
          </mesh>
        ))}
        {/* the canal water */}
        {canal && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[CANAL_X, 5.5, (RIVER_Z + 8 - 40) / 2]}>
            <planeGeometry args={[6, -40 - RIVER_Z - 8]} />
            <meshStandardMaterial color={W.water} roughness={0.35} metalness={0.15} />
          </mesh>
        )}
        {/* the basin lake round the city */}
        {BL > 0 && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, BL, 0]}>
            <circleGeometry args={[47, 64]} />
            <meshStandardMaterial color={W.water} roughness={0.3} metalness={0.15} transparent opacity={0.94} />
          </mesh>
        )}
        {/* the gully and the camp under water, the wave front running south */}
        {broken && (
          <>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[GULLY_X, Math.max(HL, 4.4) + 0.4, (-86 - 54) / 2]}>
              <planeGeometry args={[9, 32]} />
              <meshStandardMaterial color={W.water} roughness={0.3} metalness={0.15} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[HOLLOW[0], Math.max(HL, HOLLOW_Y + 0.05), (-66 + frontZ) / 2]}>
              <planeGeometry args={[64, Math.max(0.1, frontZ + 66)]} />
              <meshStandardMaterial color={W.water} roughness={0.3} metalness={0.15} transparent opacity={0.95} />
            </mesh>
            {k < 1 && (
              <mesh position={[HOLLOW[0], Math.max(HL, HOLLOW_Y) + 0.4, frontZ]}>
                <boxGeometry args={[46, 1.2, 1.6]} />
                <meshStandardMaterial color="#efe6d2" roughness={0.6} />
              </mesh>
            )}
            {bs < 3 && <Particles f={f} n={draft ? 60 : 380} box={[GULLY_X - 6, PL, -84, GULLY_X + 6, PL + Math.max(1, 12 * Math.sin(clamp01(bs / 3) * Math.PI)), -74]} vel={[0, 0.12, 0.1]} color="#e6dccb" size={1.6} opacity={0.85 * (1 - bs / 3)} seed={73} />}
            {k < 1 && <Particles f={f} n={draft ? 40 : 260} box={[HOLLOW[0] - 23, HOLLOW_Y + 0.5, frontZ - 1.5, HOLLOW[0] + 23, HOLLOW_Y + 3.5, frontZ + 1.5]} vel={[0, 0.06, 0.05]} color="#f4ecdc" size={1.3} opacity={0.85} seed={74} />}
          </>
        )}
        {canalFoam && <StaticPoints positions={canalFoam} color="#fbf4e4" size={1.1} opacity={0.9} additive={false} />}
        {gullyFoam && <StaticPoints positions={gullyFoam} color="#fbf4e4" size={1.5} opacity={0.95} additive={false} />}
        {clods.length > 0 && <Instances geo={clod} items={clods} roughness={1} />}

        {/* the city */}
        {walls.map(([x, z, len, rot], i) => (
          <mesh key={i} position={[x, WALL / 2, z]} rotation={[0, rot, 0]}>
            <boxGeometry args={[len, WALL, 2.6]} />
            <meshStandardMaterial map={wtex} roughness={1} />
          </mesh>
        ))}
        <Instances geo={tower} items={[[-CH, -CH], [CH, -CH], [-CH, CH], [CH, CH], [0, -CH], [0, CH], [-CH, 0], [CH, 0]].map(([x, z]) => ({x, z, y: WALL, ry: x !== 0 && z === 0 ? Math.PI / 2 : 0, s: x * z === 0 ? 1 : 0.8}))} roughness={1} />
        <Instances geo={house} items={houses.map((h) => ({...h, y: 0}))} roughness={1} />
        <Instances geo={hall} items={[{x: 0, z: 0, y: 0}]} roughness={1} />

        <Instances geo={tent} items={tentItems.flat()} roughness={1} />
        {ARMIES.map((a, ai) => <PaperCrowd key={a.id} look={looks[ai]} items={crowdItems[ai]} />)}
        {zhaoMen.length > 0 && <PaperCrowd look={zhaoLook} items={zhaoMen} />}
        {guards.length > 0 && <PaperCrowd look={guardLook} items={guards} />}

        {/* banners: 智 韩 魏 with their armies, 赵 over the city */}
        {[...banners, {id: '赵', x: 0, z: -1, y: 7.5, tilt: 0}].map((b, i) => (
          <group key={b.id} position={[b.x, b.y, b.z]} rotation={[0, 0, b.tilt]}>
            <mesh position={[0, 11, 0]}>
              <boxGeometry args={[0.6, 22, 0.6]} />
              <meshStandardMaterial color="#3a2a1a" />
            </mesh>
            <mesh position={[5, 18, 0]} rotation={[0, Math.sin(f * 0.07 + i) * 0.2, 0]}>
              <planeGeometry args={[10, 7.5]} />
              <meshBasicMaterial map={ftex[b.id]} side={THREE.DoubleSide} />
            </mesh>
          </group>
        ))}
        {night && (
          <>
            {tentItems.flat().filter((_, i) => i % 3 === 0).map((tt, i) => <Glow key={i} pos={[tt.x + 2.5, tt.y + 1.2, tt.z + 2]} size={2.6} color="#ffb050" opacity={0.85} />)}
            {[[-CH, -CH], [CH, -CH], [-CH, CH], [CH, CH]].map(([x, z]) => <Glow key={`${x}${z}`} pos={[x, WALL + 2, z]} size={3} color="#ffb050" opacity={0.9} />)}
            {diggers && <Glow pos={[GULLY_X + 3, PL + 3, -76]} size={4} color="#ffb050" opacity={0.95} />}
          </>
        )}
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
