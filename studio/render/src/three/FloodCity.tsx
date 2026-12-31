/**
 * 3D 场景「大水里的城」（模板 floodcity3d，2026-12-22）：一段夯土城墙泡在大水里，城里的房子也泡着。
 * 晋阳之战（前 453，智伯引水灌城）和魏国灭亡（前 225，王贲引水灌大梁）共用一个场景，换水位、天色、旗号。
 * 画风明亮平涂；城头的兵是三维小人（Army.tsx Troop），衣服、表情由 pipeline/cards.py 填进 params._men。
 * 城墙是一层层「版」（夯土墙板，每版 0.8，墙高 15 版）筑起来的：「城不浸者三版」= 水离城头还差三版（left = 3）。
 *
 * 默认机位就是母题机位：正对城墙，水面压在画面下三分之一（eye 改机位高度）。
 * 运镜锚点（[camera] moves 可以直接对准）：城头 城门 水面 水下 城内；水下 = 镜头沉进浑水里。
 *
 * params（都可选）：
 *   left = 3          水离城头还差几版（或 level = 0~1，水位占墙高）
 *   from = 9          水从「还差几版」涨起；riseAt = 0.1、riseLen = 0.6（镜头的几分之几）。不写 from 就不涨
 *   weather = "clear" clear 晴天（晋阳）| rain 灰天下雨（大梁）| night 夜里
 *   flag = "赵"       城头旗上的字；color = "#9e5a2a" 旗和守兵衣服的颜色
 *   people = 22       城头守兵人数（0 = 没人）；mood = "sad"（plain fierce happy sad）
 *   collapseAt        城墙中段在这一刻塌进水里（0~1，不写不塌）
 *   eye = 15.5        默认机位高度
 *   view = "inside"   从城里看：collapseAt 那一刻城墙朝镜头炸开，城楼倒下来，人往镜头跑，浑水涌到把画面吞掉（people = 街上的人数）
 */
import React, {useLayoutEffect, useMemo, useRef} from 'react';
import {AbsoluteFill, Easing, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Glow, Instances, Particles, propGeometry, Rig, rng, SkyDome, ThreeCanvas} from './kit';
import {Man, Troop} from './Army';

const H = 12;          // wall height
const BOARD = 0.8;     // one 版
const HALF = 70;       // the wall runs x = -70 … 70
const THICK = 7;       // front face at z = +3.5
const GAP = 7;         // the middle section that can collapse: x = -7 … 7
const ease = Easing.inOut(Easing.cubic);
const CITY = 5.5;      // the town inside stands higher than the plain outside, so its roofs stay above the flood
/** A hip roof w × d, height h (a four-sided pyramid squashed to the footprint). */
const roof = (w: number, d: number, h: number) => new THREE.ConeGeometry(Math.SQRT1_2, h, 4).rotateY(Math.PI / 4).scale(w, 1, d);

const WEATHER: Record<string, {top: string; horizon: string; water: string; fog: [string, number, number]; light: number; sun?: boolean; moon?: boolean}> = {
  clear: {top: '#6fa9de', horizon: '#e6eef2', water: '#7896a0', fog: ['#dfe6ea', 80, 320], light: 1.25, sun: true},
  rain: {top: '#5d636c', horizon: '#9aa0a6', water: '#6e5d46', fog: ['#8c9298', 30, 170], light: 0.8},
  night: {top: '#0a0c1a', horizon: '#232846', water: '#2e2c34', fog: ['#151828', 40, 200], light: 0.35, moon: true},
};

/** Rammed earth in 版: a band every BOARD, the board joints drawn darker; one tile = 8 wide × H high. */
function wallTex(width: number, seed: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const g = c.getContext('2d')!;
  const r = rng(seed);
  g.fillStyle = '#c2a676';
  g.fillRect(0, 0, 256, 384);
  const band = 384 / (H / BOARD);
  for (let i = 0; i < H / BOARD; i++) {
    const y = i * band;
    g.fillStyle = `rgba(${i % 2 ? '90,70,40' : '255,240,210'},${0.06 + r() * 0.06})`;
    g.fillRect(0, y, 256, band);
    g.fillStyle = 'rgba(70,52,30,.55)';
    g.fillRect(0, y, 256, 2);   // the joint between two boards
    for (let k = 0; k < 3; k++) { g.fillStyle = 'rgba(70,52,30,.35)'; g.fillRect(r() * 256, y + 2, 2, band - 2); }
  }
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${r() * 0.12})` : `rgba(255,245,225,${r() * 0.1})`;
    g.fillRect(r() * 256, r() * 384, 1 + r() * 2, 1 + r() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(width / 8, 1);
  return t;
}

function flagTex(text: string, color: string) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, 128, 96);
  g.strokeStyle = '#2b2b33';
  g.lineWidth = 6;
  g.strokeRect(3, 3, 122, 90);
  g.fillStyle = '#fff8e8';
  g.font = 'bold 64px "Noto Serif SC", "Noto Serif CJK SC", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const WallPart: React.FC<{x0: number; x1: number; seed: number; y?: number; rz?: number}> = ({x0, x1, seed, y = 0, rz = 0}) => {
  const w = x1 - x0;
  const tex = useMemo(() => wallTex(w, seed), [w, seed]);
  return (
    <group position={[(x0 + x1) / 2, y, 0]} rotation={[0, 0, rz]}>
      <mesh position={[0, H / 2, 0]}>
        <boxGeometry args={[w, H, THICK]} />
        <meshStandardMaterial map={tex} roughness={1} />
      </mesh>
    </group>
  );
};

/** Under the water line the picture turns to muddy water (fog closes in). Reads the camera Rig has just placed. */
const Underwater: React.FC<{level: number; color: string; fog: [string, number, number]; f: number}> = ({level, color, fog}) => {
  const {scene, camera} = useThree();
  const under = camera.position.y < level;
  const want = under ? [new THREE.Color(color).multiplyScalar(0.55), 0.5, 14] as const : [new THREE.Color(fog[0]), fog[1], fog[2]] as const;
  if (!(scene.fog instanceof THREE.Fog)) scene.fog = new THREE.Fog(want[0], want[1], want[2]);
  const fg = scene.fog as THREE.Fog;
  fg.color.copy(want[0]);
  fg.near = want[1];
  fg.far = want[2];
  return null;
};

/** view = "inside": the street behind the wall */
const CityStreet: React.FC = () => <group>
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, CITY, -63.5]} receiveShadow><planeGeometry args={[200, 120]} /><meshStandardMaterial color="#a08a66" roughness={1} /></mesh>
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, CITY + 0.02, -63.5]} receiveShadow><planeGeometry args={[13, 120]} /><meshStandardMaterial color="#b7a27c" roughness={1} /></mesh>
</group>;
/** under the muddy water: the flag of the fallen state sinks past the camera, bubbles go up */
const Sinking: React.FC<{tex: THREE.Texture; f: number; s: number}> = ({tex, f, s}) => {
  const {camera} = useThree(), g = useRef<THREE.Group>(null);
  useLayoutEffect(() => { const k = Math.max(0, s - 1.72); g.current!.position.copy(camera.position); g.current!.quaternion.copy(camera.quaternion); g.current!.children[0].position.set(0.15 * Math.sin(k * 3), 1.7 - 1.35 * k, -4.2); g.current!.children[0].rotation.set(0.35 * Math.sin(k * 2.2), 0.3 * Math.sin(k * 2.7), -0.35 - 0.35 * k); });
  return <group ref={g}><group>
    <mesh><planeGeometry args={[2.6, 1.95, 12, 1]} /><meshBasicMaterial map={tex} side={THREE.DoubleSide} color="#c9b99a" /></mesh>
    <mesh position={[-1.36, -0.9, 0]}><boxGeometry args={[0.09, 4, 0.09]} /><meshBasicMaterial color="#2a1c10" /></mesh>
  </group><Particles f={f} n={70} box={[-3, -2.4, -6, 3, 2.4, -2.5]} vel={[0.004, 0.05, 0]} color="#cdbb92" size={0.12} opacity={0.6} seed={63} /></group>;
};
/** cracks that run over the wall before it goes, water spurting out of them; k = 0..1 */
const Cracks: React.FC<{k: number; on: boolean; f: number; draft: boolean}> = ({k, on, f, draft}) => {
  const segs = useMemo(() => { const r = rng(41), out: {x: number; y: number; a: number; l: number; w: number; at: number}[] = [];
    const grow = (x: number, y: number, a: number, at: number, w: number, deep: number) => { for (let i = 0; i < 7 && y > CITY + 0.2 && y < H - 0.1 && Math.abs(x) < GAP; i++) { const l = 0.55 + r() * 0.7; out.push({x: x + Math.cos(a) * l / 2, y: y + Math.sin(a) * l / 2, a, l, w: w * (1 - i * 0.13), at: at + i * 0.09}); x += Math.cos(a) * l; y += Math.sin(a) * l; if (deep && i > 0 && r() < 0.42) grow(x, y, a + (r() < 0.5 ? 1 : -1) * (0.7 + r() * 0.5), at + i * 0.09 + 0.05, w * 0.6, deep - 1); a += (r() < 0.5 ? 1 : -1) * (0.25 + r() * 0.55); } };
    for (let i = 0; i < 7; i++) grow((r() - 0.5) * 0.8, CITY + 3 + (r() - 0.5) * 0.6, (i / 7) * Math.PI * 2 + r() * 0.5, 0, 0.34, 1);
    return out; }, []);
  if (!on || k <= 0) return null;
  return <group>
    {segs.filter((s) => k > s.at).map((s, i) => <mesh key={i} position={[s.x, s.y, -THICK / 2 - 0.02]} rotation={[0, 0, s.a]}><boxGeometry args={[s.l + 0.08, s.w * Math.min(1, 0.4 + k), 0.03]} /><meshBasicMaterial color="#241a10" /></mesh>)}
    {k > 0.3 && <Particles f={f} n={draft ? 40 : 160} box={[-1.6, CITY, -THICK / 2 - 5 * k, 1.6, CITY + 3.6, -THICK / 2]} vel={[0, -0.05, -0.3]} color="#c9b890" size={0.4} opacity={0.75} seed={44} />}
  </group>;
};
/** the muddy water that comes in through the gap: a front that runs down the street towards us and piles up; s = seconds since the wall went */
const Surge: React.FC<{s: number; high: number; color: string; f: number; draft: boolean}> = ({s, high, color, f, draft}) => {
  const NX = 60, NZ = 64, geo = useMemo(() => { const g = new THREE.PlaneGeometry(1, 1, NX, NZ); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((NX + 1) * (NZ + 1) * 3), 3)); return g; }, []);
  const reach = 2 + 13.5 * s + 1.2 * s * s;
  useLayoutEffect(() => {
    const p = geo.attributes.position as THREE.BufferAttribute, c = geo.attributes.color as THREE.BufferAttribute, mud = new THREE.Color(color), foam = new THREE.Color('#e4d9c0'), q = new THREE.Color();
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const u = j / NZ, x = (i / NX - 0.5) * 2 * Math.min(34, 7.5 + reach * 0.95 * Math.sqrt(u + 0.02)), edge = reach * (1 - 0.22 * (x / 34) ** 2 * 4) + 1.3 * Math.sin(x * 0.55 + s * 4) + 0.5 * Math.sin(x * 1.3 - s * 6), z = u * Math.max(1, edge), d = edge - z;
      const front = clamp01(d / 5), crest = Math.exp(-(((d - 4.2) / 3) ** 2)), body = high * (0.62 + 0.38 * (1 - u)), y = body * Math.sqrt(front) + crest * 1.7 * clamp01(s * 1.6) + front * (0.22 * Math.sin(x * 1.3 + z * 0.8 + s * 9) + 0.16 * Math.sin(x * 2.7 - z * 1.7 - s * 12));
      const k = j * (NX + 1) + i; p.setXYZ(k, x, CITY + y - (d < 0.05 ? 0.3 : 0), -THICK / 2 + 2 - z);
      const n = Math.sin(x * 1.7 + z * 1.1 + s * 5) * Math.sin(x * 0.8 - z * 1.9 + s * 3) + 0.5 * Math.sin(x * 4.1 + z * 3.3 - s * 8), w = clamp01(Math.exp(-((d / 0.22) ** 2)) * 0.8 + clamp01(crest * 1.1 + n * 0.5 - 0.85) * 0.9 + clamp01(n - 1.05)); q.copy(mud).multiplyScalar(0.8 + 0.28 * front + 0.1 * n).lerp(foam, w); c.setXYZ(k, q.r, q.g, q.b);
    }
    p.needsUpdate = c.needsUpdate = true; geo.computeVertexNormals();
  });
  return <group>
    <mesh geometry={geo} frustumCulled={false} receiveShadow><meshStandardMaterial vertexColors roughness={0.4} side={THREE.DoubleSide} /></mesh>
    <Particles f={f} n={draft ? 60 : 460} box={[-9 - reach * 0.4, CITY + 0.5, -reach - 3, 9 + reach * 0.4, CITY + 5.5, -reach + 4]} vel={[0.02, 0.09, -0.32]} color="#d9caa6" size={0.5} opacity={0.7} seed={51} />
  </group>;
};

export const FloodCity: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height, fps} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const W = WEATHER[params?.weather ?? 'clear'] ?? WEATHER.clear;
  const color: string = params?.color ?? '#9e5a2a';
  const flag: string = params?.flag ?? '赵';
  const eye: number = params?.eye ?? 15.5;

  // the water: left = boards still dry under the top of the wall
  const inside = params?.view === 'inside', side = inside ? -1 : 1;
  const levelOf = (left: number) => H - left * BOARD;
  const endL = params?.level !== undefined ? params.level * H : levelOf(params?.left ?? 3);
  const startL = params?.from !== undefined ? levelOf(params.from) : endL;
  const rk = ease(clamp01((t - (params?.riseAt ?? 0.1)) / Math.max(0.01, params?.riseLen ?? 0.6)));
  const L = startL + (endL - startL) * rk;

  const collapseAt: number | undefined = params?.collapseAt;
  const ct = collapseAt === undefined ? -1 : (t - collapseAt) * (dur - 1) / fps;   // seconds since the collapse
  const fallen = ct >= 0;
  const swallowed = inside && fallen && 2 + 13.5 * ct + 1.2 * ct * ct > 29.5;   // the water has reached the camera
  const tremble = collapseAt !== undefined && ct > -0.5 && ct < 0 ? Math.sin(f * 2.1) * 0.06 : 0;

  const keys: CamKey[] = useMemo(() => inside ? [
    {t: 0, pos: [2.2, CITY + 1.7, -30], look: [0.4, CITY + 6.2, 0], fov: 44}, {t: 0.45, pos: [1.6, CITY + 1.9, -27.5], look: [0, CITY + 5.2, 0], fov: 44}, {t: 1, pos: [1.2, CITY + 2.3, -29.5], look: [0, CITY + 3.8, 0], fov: 46},
  ] : [
    {t: 0, pos: [0, eye, 46], look: [0, eye - 0.5, 0], fov: 40},
    {t: 1, pos: [0, eye - 0.2, 42], look: [0, eye - 0.6, 0], fov: 40},
  ], [eye, inside]);
  const anchors = {城头: [-16, H, 1.2, 3.4], 城门: [0, 3, 3.6], 水面: [0, L, 20], 水下: [0, L - 5, 24], 城内: [0, CITY + 6, -35]};

  // the city inside: low houses and a hall, standing in the water too
  const house = useMemo(() => propGeometry([
    [new THREE.BoxGeometry(4, 3, 4), '#e8dcc0', [0, 1.5, 0]],
    [roof(5, 5, 2.2), '#4a4f5a', [0, 4.1, 0]],
  ]), []);
  const houses = useMemo(() => {
    const r = rng(11);
    const out: {x: number; z: number; ry: number; s: number; y: number}[] = [];
    for (let i = 0; i < 70; i++) {
      const x = (r() - 0.5) * 120, z = -9 - r() * 70;
      if (inside ? Math.abs(x) < 9.5 && z > -48 : Math.abs(x) < 9 && z < -26 && z > -46) continue;   // room for the hall, or the street
      out.push({x, z, ry: (r() - 0.5) * 0.3, s: 0.8 + r() * 0.6, y: CITY});
    }
    return out;
  }, [inside]);
  const hall = useMemo(() => propGeometry([
    [new THREE.BoxGeometry(14, 3, 10), '#8a7a62', [0, 1.5, 0]],
    [new THREE.BoxGeometry(12, 5, 8), '#b8402e', [0, 5.5, 0]],
    [roof(16, 12, 4), '#3a3f4a', [0, 10, 0]],
  ]), []);
  // the gate tower on the wall and two corner towers
  const tower = useMemo(() => propGeometry([
    [new THREE.BoxGeometry(10, 4.5, 5), '#b8402e', [0, 2.25, 0]],
    [new THREE.BoxGeometry(11, 0.5, 6), '#5a4a3a', [0, 4.7, 0]],
    [roof(12.5, 7.5, 3.2), '#3a3f4a', [0, 6.5, 0]],
  ]), []);
  const merlon = useMemo(() => propGeometry([[new THREE.BoxGeometry(1.3, 1.1, 0.8), '#b39868', [0, 0.55, 0]]]), []);
  const merlons = useMemo(() => {
    const out: {x: number; z: number}[] = [];
    for (let x = -HALF + 1; x < HALF; x += 2.4) out.push({x, z: THICK / 2 - 0.4});
    return out;
  }, []);
  const plank = useMemo(() => propGeometry([[new THREE.BoxGeometry(2.4, 0.18, 0.5), '#6a4a2a', [0, 0, 0]]]), []);
  const planks = useMemo(() => {
    const r = rng(5);
    return Array.from({length: 26}, () => ({x: (r() - 0.5) * 90, z: 6 + r() * 40, ry: r() * Math.PI, p: r() * 6}));
  }, []);
  const ftex = useMemo(() => flagTex(flag, color), [flag, color]);

  const n = params?.people ?? 22;
  const soldiers = useMemo(() => {
    const r = rng(7);
    return Array.from({length: n}, (_, i) => ({x: -42 + (84 * (i + 0.5)) / Math.max(1, n) + (r() - 0.5) * 1.5, z: 0.6, ry: (r() - 0.5) * 0.4, y: H, s: 1.55}));
  }, [n]);
  const standing: Man[] = soldiers.map((s) => ({...s, z: 2.2, gone: Math.abs(s.x) < GAP + 0.5}));   // nobody where the gate tower stands (or stood); the others right behind the merlons

  // people in the street: they look up, then run towards us
  const run = Math.max(0, ct + 0.35);
  const street: Man[] = useMemo(() => { const r = rng(17); return Array.from({length: inside ? params?.crowd ?? 11 : 0}, (_, i) => ({x: (i % 2 ? 1 : -1) * (1.7 + r() * 4.6), z: -9.5 - r() * 9 - (i % 3) * 1.6, ry: r() - 0.5, v: 6 + r() * 2.2})); }, [inside, params?.crowd])
    .map((m, i) => ({x: m.x * (1 + 0.05 * run), z: m.z - m.v * Math.max(0, run - 0.03 * i), y: CITY, ry: run > 0.03 * i ? Math.PI + 0.12 * m.ry : m.ry, v: m.v, go: run > 0.03 * i, s: 1.35}));

  // debris of the collapsed middle section: blocks fall, tumble and sink
  const debris = useMemo(() => {
    const r = rng(3);
    return Array.from({length: 90}, () => ({x: (r() - 0.5) * GAP * 2, y: r() * H, z: (r() - 0.5) * THICK, vx: (r() - 0.5) * (inside ? 11 : 3), vz: inside ? -(4 + r() * 15) : 1 + r() * 4, vy: inside ? r() * 9 - 1 : 0, spin: (r() - 0.5) * (inside ? 9 : 4), d: r() * (inside ? 0.12 : 0.4)}));
  }, [inside]);
  const block = useMemo(() => propGeometry([[new THREE.BoxGeometry(2.2, 1.6, 2.2), '#b49a6c', [0, 0, 0]]]), []);
  const debrisItems = fallen
    ? debris.map((b) => {
      const s = Math.max(0, ct - b.d);
      const y = Math.max(inside ? CITY + 0.5 : L - 2.5, b.y + b.vy * s - 4.9 * s * s), far = inside ? Math.min(s, 1.5) : s;
      return {x: b.x + b.vx * far, y, z: b.z + b.vz * Math.min(s, inside ? 1.5 : 1.2), s: inside ? 0.25 + 0.6 * ((b.d * 37) % 1) : 1, rx: b.spin * s, rz: b.spin * s * 0.7};
    })
    : [];

  return (
    <AbsoluteFill style={{background: W.horizon}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 40, near: 0.1, far: 800}} gl={{antialias: true}} shadows={inside}>
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={keys} t={t} f={f} anchors={anchors} ground={0} shake={inside ? (ct > -0.6 && ct < 0 ? 0.03 : fallen ? 0.34 * Math.exp(-2.2 * ct) + 0.05 : 0) : fallen && ct < 1 ? 0.12 * (1 - ct) : 0} />
        <Underwater level={inside ? (swallowed ? 99 : -99) : L} color={W.water} fog={W.fog} f={f} />
        {swallowed ? <SkyDome top="#3a2b19" horizon="#5a4630" /> : <SkyDome top={W.top} horizon={W.horizon} />}
        {W.sun && <Glow pos={[120, 140, -300]} size={60} color="#fff3c4" opacity={0.9} />}
        {W.moon && <Glow pos={[-90, 110, -300]} size={26} color="#f4f0d8" opacity={0.95} />}
        <hemisphereLight args={['#ffffff', '#8a7a62', 0.9 * W.light]} />
        <ambientLight intensity={0.55 * W.light} />
        {inside ? <directionalLight position={[34, 62, -46]} intensity={1.9 * W.light} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0008} shadow-normalBias={0.06} shadow-camera-left={-34} shadow-camera-right={34} shadow-camera-top={34} shadow-camera-bottom={-34} shadow-camera-near={10} shadow-camera-far={170} /> : <directionalLight position={[40, 80, 60]} intensity={1.1 * W.light} />}
        {inside && <CityStreet />}
        {inside && fallen && !swallowed && <Surge s={ct} high={L - CITY} color={W.water} f={f} draft={draft} />}
        {inside && <Cracks k={clamp01((ct + 0.75) / 0.7)} on={!fallen} f={f} draft={draft} />}
        {/* ground under the water, and the water itself */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
          <planeGeometry args={[800, 800]} />
          <meshStandardMaterial color="#7a6a4c" roughness={1} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, L, inside ? 403.5 : 0]}>
          <planeGeometry args={[800, 800]} />
          <meshStandardMaterial color={W.water} roughness={0.35} metalness={0.15} transparent opacity={0.93} side={THREE.DoubleSide} />
        </mesh>
        <Instances geo={house} items={houses} roughness={1} />
        {!inside && <Instances geo={hall} items={[{x: 0, y: CITY, z: -36}]} roughness={1} />}
        {/* the wall: two fixed sides and the middle section (which can fall) */}
        <WallPart x0={-HALF} x1={-GAP} seed={1} />
        <WallPart x0={GAP} x1={HALF} seed={2} />
        {!fallen && <WallPart x0={-GAP} x1={GAP} seed={3} rz={tremble * 0.02} y={tremble} />}
        <Instances geo={merlon} items={merlons.filter((m) => !(fallen && Math.abs(m.x) < GAP)).map((m) => ({...m, y: H}))} roughness={1} />
        <Instances geo={tower} items={[{x: -40, y: H, z: -0.5}, {x: 40, y: H, z: -0.5}, ...(fallen ? (inside && ct < 2.4 ? [{x: 0.6 * ct, y: Math.max(CITY + 0.6, H + 1.2 * ct - 4.6 * ct * ct), z: -0.5 - 7 * Math.min(ct, 1.3), rx: -Math.min(1.45, 1.5 * ct * ct), rz: 0.22 * ct, s: 1.25}] : []) : [{x: 0, y: H + tremble, z: -0.5, s: 1.25}])]} roughness={1} />
        {/* flags along the wall */}
        {(inside ? [-22, -10.5, 10.5, 22] : [-56, -40, -22, 22, 40, 56]).concat(fallen ? [] : [0]).map((x, i) => (
          <group key={x} position={[x, H + (x === 0 ? 8 : 5.2), x === 0 ? -0.5 : -0.5]}>
            <mesh position={[0, -2.6, 0]}>
              <boxGeometry args={[0.15, 5.2, 0.15]} />
              <meshStandardMaterial color="#3a2a1a" />
            </mesh>
            <mesh position={[1.2, -0.9, 0]} rotation={[0, Math.sin(f * 0.08 + i) * 0.25, 0]}>
              <planeGeometry args={[inside ? -2.4 : 2.4, 1.8]} />
              <meshBasicMaterial map={ftex} side={THREE.DoubleSide} />
            </mesh>
          </group>
        ))}
        <Troop men={params?._men} color={color} mood={params?.mood ?? 'sad'} items={standing} t={f / fps} acts={inside ? [{form: 'line', do: 'stand', secs: Math.max(0.2, (params.collapseAt ?? 1) * dur / fps)}, {do: 'scared', secs: 1e4}] : undefined} />
        {inside && !swallowed && <Troop men={params?._folk} color="#8a7350" mood="scared" spears={false} items={street.filter((_, i) => i % 3)} t={f / fps} />}
        {inside && !swallowed && <Troop men={params?._folk} color="#4f7ea8" mood="scared" spears={false} items={street.filter((_, i) => i % 3 === 0)} t={f / fps} />}
        {swallowed && <Sinking tex={ftex} f={f} s={ct} />}
        {fallen && !swallowed && <Instances geo={block} items={debrisItems} roughness={1} />}
        {/* the water moves: floating planks, foam where it laps the wall, glints */}
        <Instances geo={plank} items={planks.map((p) => ({x: p.x + Math.sin(f * 0.01 + p.p) * 1.5, y: L + 0.06 + Math.sin(f * 0.09 + p.p) * 0.05, z: p.z, ry: p.ry + Math.sin(f * 0.02 + p.p) * 0.2}))} roughness={1} />
        <Particles f={f} n={draft ? 40 : 260} box={[-HALF, L + 0.02, THICK / 2, HALF, L + 0.35, THICK / 2 + 1.6]} vel={[0.03, 0, 0]} color="#f2ead8" size={0.5} opacity={0.7} seed={21} />
        {W.sun && <Particles f={f} n={draft ? 30 : 160} box={[-60, L + 0.05, 5, 60, L + 0.1, 60]} vel={[0.02, 0, 0]} color="#fff8e0" size={0.35} opacity={0.6} seed={22} additive />}
        {params?.weather === 'rain' && <Particles f={f} n={draft ? 120 : 2600} box={[-60, 0, -30, 60, 50, 70]} vel={[0.04, -1.1, 0.05]} color="#dde3ea" size={0.22} opacity={0.55} seed={23} />}
        {params?.weather === 'night' && [-40, -20, 20, 40].map((x) => <Glow key={x} pos={[x, H + 1.6, 2.5]} size={2.2} color="#ffb050" opacity={0.9} />)}
        {fallen && ct < 2.2 && <Particles f={f} n={draft ? 60 : 420} box={[-GAP - 5, L, 2, GAP + 5, L + Math.max(0.5, 10 * Math.sin(Math.min(1, ct / 2.2) * Math.PI)), 14]} vel={[0, 0.05, 0.08]} color="#d8cbb0" size={1.4} opacity={0.8 * (1 - ct / 2.2)} seed={24} />}
        {inside && fallen && ct < 1.6 && <Particles f={f} n={draft ? 60 : 500} box={[-GAP - 4, CITY, -4 - 15 * ct, GAP + 4, H + 5, 0]} vel={[0.02, 0.04, -0.2]} color="#c9b48c" size={2.6} opacity={0.5 * (1 - ct / 1.6)} seed={27} />}
        {fallen && ct < 3 && <Particles f={f} n={draft ? 40 : 300} box={[-GAP - 6, H * 0.5, -4, GAP + 6, H + 10, 8]} vel={[0.02, 0.05, 0]} color="#b8a888" size={2.2} opacity={0.35 * (1 - ct / 3)} seed={25} />}
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
