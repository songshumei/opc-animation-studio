/**
 * 3D 场景「牧野之战 · 火柴人版」（模板 stickbattle3d，2026-12-09 主会话）：和 battle3d 同一个战场、同一套镜头飞行，
 * 但士兵是 Q 版火柴人纸片（白圆脑袋、黑描边、头盔；周军红衣、商军黄衣，和资产库「周军士兵」「商军士兵」一致），
 * 白天、明亮平涂，和火柴人镜头接得上。
 * 镜头：贴地从周军阵中出发 → 升起越过军阵 → 高空俯瞰两军、商军放箭 → 压到商军前排：一排接一排像翻纸片一样掉头（脸变笑脸）
 * （从商军另一侧看）→ 周军战车冲锋，尘土。远处是朝歌城。
 *
 * params（可选）：turnAt 倒戈开始(0~1，默认 0.55；> 1 = 不倒戈、不冲锋)，turnRows 倒戈的排数(14)，seed，range = [起, 止] 只用其中一段（见 kit useRange）
 *   换一场仗用（2026-12-09）：enemy = 敌军衣服和旗的颜色，enemyRows = 敌军排数(30)，city = false 不要朝歌城，
 *   view = "xuge" 换一条镜头路线（从敌军背后升起，跟着箭雨落进周军前排；繻葛之战 06-4a 用），keys = 自定义镜头关键帧
 */
import React, {useLayoutEffect, useMemo, useRef} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, camAt, clamp01, StaticPoints, Glow, Instances, Particles, propGeometry, Rig, rng, SkyDome, useChariotGeo, useFlagGeo} from './kit';

const KEYS: CamKey[] = [
  {t: 0, pos: [-47, 1.8, 2.2], look: [-10, 2.4, 0], fov: 46},
  {t: 0.22, pos: [-38, 9, 16], look: [0, 1, 0], fov: 50},
  {t: 0.35, pos: [-27, 26, 44], look: [6, 4, -2], fov: 52},
  {t: 0.48, pos: [-8, 46, 62], look: [16, 0, -2], fov: 52},
  // 落到军阵侧翼（南边）：左边周军、右边商军，商军前排一排排翻过来面朝右，变成笑脸
  {t: 0.66, pos: [20, 5, 72], look: [17, 1.6, 44], fov: 44},
  {t: 1, pos: [19, 3.2, 64.5], look: [17, 1.9, 48], fov: 40},
];

/** 繻葛：从敌军背后出发 → 升起看箭雨射出 → 跟着箭落到周军前排 */
const XUGE: CamKey[] = [
  {t: 0, pos: [72, 6, 26], look: [30, 3, 0], fov: 46},
  {t: 0.3, pos: [58, 22, 34], look: [10, 8, 0], fov: 50},
  {t: 0.62, pos: [22, 14, 30], look: [-10, 2, 0], fov: 50},
  {t: 1, pos: [3, 4.5, 18], look: [-14, 2, 0], fov: 44},
];

const INK = '#2b2b33';
const ZHOU = '#9a3b2e';   // 资产 x-zhou-soldier
const SHANG = '#a8862f';  // 资产 x-shang-soldier
type Kind = 'front' | 'back';
type Mood = 'fierce' | 'grim' | 'happy';

/** One Q版 soldier drawn on a canvas, facing right (3/4 view) or seen from behind. */
function soldierTex(body: string, plume: string, kind: Kind, mood: Mood) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 384;
  const g = c.getContext('2d')!;
  g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK;
  // spear behind the body
  g.lineWidth = 9; g.beginPath(); g.moveTo(206, 372); g.lineTo(206, 40); g.stroke();
  g.fillStyle = '#c8ccd6'; g.beginPath(); g.moveTo(206, 6); g.lineTo(222, 46); g.lineTo(190, 46); g.closePath(); g.fill(); g.lineWidth = 5; g.stroke();
  // legs
  g.lineWidth = 11; g.beginPath(); g.moveTo(110, 300); g.lineTo(96, 376); g.moveTo(146, 300); g.lineTo(160, 376); g.stroke();
  // body (tunic + armour plate + belt)
  g.fillStyle = body; g.lineWidth = 8;
  g.beginPath(); g.moveTo(92, 200); g.lineTo(164, 200); g.lineTo(176, 306); g.lineTo(80, 306); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#8a8f9e'; g.beginPath(); g.rect(96, 214, 64, 52); g.fill(); g.lineWidth = 6; g.stroke();
  g.strokeStyle = '#d9a63a'; g.lineWidth = 8; g.beginPath(); g.moveTo(86, 284); g.lineTo(172, 284); g.stroke(); g.strokeStyle = INK;
  // arm to the spear
  g.lineWidth = 10; g.beginPath(); g.moveTo(150, 214); g.lineTo(200, 250); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(204, 252, 12, 0, Math.PI * 2); g.fill(); g.lineWidth = 5; g.stroke();
  // head
  g.fillStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.arc(128, 122, 80, 0, Math.PI * 2); g.fill(); g.stroke();
  // helmet: a dome over the top, deeper when seen from behind
  g.fillStyle = '#8a8f9e'; g.lineWidth = 8;
  g.beginPath(); g.arc(128, 122, 84, Math.PI * (kind === 'back' ? 0.92 : 1.02), Math.PI * (kind === 'back' ? 2.08 : 1.98)); g.closePath(); g.fill(); g.stroke();
  // plume
  g.strokeStyle = plume; g.lineWidth = 12; g.beginPath(); g.moveTo(128, 40); g.quadraticCurveTo(150, 0, 178, 14); g.stroke(); g.strokeStyle = INK;
  if (kind === 'front') {
    // face, looking right
    g.fillStyle = '#ffb3c0'; g.beginPath(); g.ellipse(112, 156, 16, 9, 0, 0, Math.PI * 2); g.ellipse(196, 156, 12, 9, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = INK; g.lineWidth = 7;
    if (mood === 'happy') {
      g.beginPath(); g.arc(140, 132, 12, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      g.beginPath(); g.arc(184, 132, 12, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      g.beginPath(); g.arc(166, 160, 18, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
    } else {
      g.beginPath(); g.arc(140, 132, 10, 0, Math.PI * 2); g.arc(184, 132, 10, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(126, mood === 'fierce' ? 110 : 116); g.lineTo(152, 118); g.moveTo(172, 118); g.lineTo(198, mood === 'fierce' ? 110 : 116); g.stroke();
      g.beginPath(); if (mood === 'fierce') g.arc(166, 182, 16, Math.PI * 1.15, Math.PI * 1.85); else { g.moveTo(150, 172); g.lineTo(180, 170); } g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type Item = {x: number; z: number; face: number; s?: number; flip?: number; y?: number};

/** Paper soldiers: each one a flat card turned to the camera; `face` = +1 / -1 = facing +x / −x; `flip` 0..1 squashes the
 * card through edge-on for the turn-round. Seen from behind → the back texture. */
const Paper: React.FC<{tex: Record<Kind, THREE.Texture>; items: Item[]; cam: number[]; right: number[]}> = ({tex, items, cam, right}) => {
  const geo = useMemo(() => new THREE.PlaneGeometry(1.33, 2).translate(0, 1, 0), []);
  const mats = useMemo(() => ({
    front: new THREE.MeshBasicMaterial({map: tex.front, alphaTest: 0.5, side: THREE.DoubleSide}),
    back: new THREE.MeshBasicMaterial({map: tex.back, alphaTest: 0.5, side: THREE.DoubleSide}),
  }), [tex]);
  const split = {front: [] as {it: Item; sx: number}[], back: [] as {it: Item; sx: number}[]};
  for (const it of items) {
    const vx = cam[0] - it.x, vz = cam[2] - it.z;
    // the face shows unless the camera is clearly behind the soldier (side-on views show the profile)
    const kind: Kind = it.face * vx / Math.max(1e-6, Math.hypot(vx, vz)) > -0.5 ? 'front' : 'back';
    const onRight = it.face * right[0] > 0 ? 1 : -1;                  // facing towards screen-right?
    const sx = kind === 'front' ? onRight : -onRight;   // the texture faces right; mirror it when the soldier faces screen-left
    split[kind].push({it, sx: sx * Math.max(0.08, Math.abs(Math.cos((it.flip ?? 0) * Math.PI)))});
  }
  return <>{(['front', 'back'] as Kind[]).map((k) => <PaperSet key={k} geo={geo} mat={mats[k]} list={split[k]} cam={cam} />)}</>;
};

const PaperSet: React.FC<{geo: THREE.BufferGeometry; mat: THREE.Material; list: {it: Item; sx: number}[]; cam: number[]}> = ({geo, mat, list, cam}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    list.forEach(({it, sx}, i) => {
      o.position.set(it.x, it.y ?? 0, it.z);
      // card turned to the camera, and leaning back a little when the camera is above, so a view from high up still shows faces
      const d = Math.hypot(cam[0] - it.x, cam[2] - it.z);
      o.rotation.order = 'YXZ';
      o.rotation.set(-Math.atan2(cam[1] - (it.y ?? 0) - 1, d) * 0.7, Math.atan2(cam[0] - it.x, cam[2] - it.z), 0);
      const s = it.s ?? 1;
      o.scale.set(s * sx, s, s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.count = list.length;
    m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, Math.max(1, list.length)]} frustumCulled={false} />;
};

function useCity() {
  return useMemo(() => {
    const parts: [THREE.BufferGeometry, string, number[], number[]?, number[]?][] = [[new THREE.BoxGeometry(6, 9, 300), '#b9a37f', [0, 4.5, 0]]];
    for (let z = -148; z <= 148; z += 4) parts.push([new THREE.BoxGeometry(6.4, 1.4, 2), '#a89270', [0, 9.6, z]]);
    for (const z of [-90, -30, 30, 90]) {
      parts.push([new THREE.BoxGeometry(9, 15, 12), '#c0453a', [0, 7.5, z]]);
      parts.push([new THREE.ConeGeometry(9, 5, 4), '#3f4a5c', [0, 17.5, z], [0, Math.PI / 4, 0]]);
    }
    return propGeometry(parts);
  }, []);
}

export const MuyeStick: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const turnAt = params?.turnAt ?? 0.55;
  const turnRows = params?.turnRows ?? 14;
  const enemy: string = params?.enemy ?? SHANG;
  const keys: CamKey[] = params?.keys ?? (params?.view === 'xuge' ? XUGE : KEYS);
  const enemyRows: number = params?.enemyRows ?? 30;
  const tex = useMemo(() => ({
    zhou: {front: soldierTex(ZHOU, '#d63b33', 'front', 'fierce'), back: soldierTex(ZHOU, '#d63b33', 'back', 'fierce')},
    shang: {front: soldierTex(enemy, '#2b2b33', 'front', 'grim'), back: soldierTex(enemy, '#2b2b33', 'back', 'grim')},
    turned: {front: soldierTex(enemy, '#d63b33', 'front', 'happy'), back: soldierTex(enemy, '#d63b33', 'back', 'happy')},
  }), [enemy]);
  const chariot = useChariotGeo('#d63b33');
  const zflag = useFlagGeo('#c23a2a', '#f2c443');
  const sflag = useFlagGeo(enemy, '#2b2b33');
  const city = useCity();
  const jit = useMemo(() => {
    const r = rng(params?.seed ?? 17);
    return Array.from({length: 6000}, () => [r(), r(), r(), r()]);
  }, []);
  const c = camAt(keys, t);
  const fw = [c.look[0] - c.pos[0], 0, c.look[2] - c.pos[2]];
  const right = [-fw[2], 0, fw[0]];   // screen-right on the ground plane (forward × up, sign for three's camera)

  const march = t * 7;
  const zhou: Item[] = [];
  for (let rr = 0; rr < (draft ? 8 : 16); rr++)
    for (let cc = 0; cc < 60; cc++) {
      const j = jit[rr * 60 + cc];
      const bob = Math.abs(Math.sin(f * 0.28 + cc * 0.7 + rr * 1.3)) * 0.08;
      zhou.push({x: -14 - rr * 1.9 + (j[0] - 0.5) * 0.5 + march, y: bob, z: -42 + cc * 1.42 + (j[1] - 0.5) * 0.4, face: 1, s: 0.95 + j[3] * 0.1});
    }
  const shang: Item[] = [], turned: Item[] = [];
  for (let rr = 0; rr < (draft ? Math.ceil(enemyRows / 2) : enemyRows); rr++)
    for (let cc = 0; cc < 80; cc++) {
      const j = jit[1000 + rr * 80 + cc];
      const p = rr < turnRows ? clamp01((t - turnAt - rr * 0.011 - j[0] * 0.02) / 0.035) : 0;
      const it: Item = {x: 13 + rr * 1.75 + (j[0] - 0.5) * 0.5, z: -56 + cc * 1.42 + (j[1] - 0.5) * 0.4, face: p > 0.5 ? 1 : -1, flip: p > 0 && p < 1 ? p : 0,
        y: p > 0 && p < 1 ? Math.sin(p * Math.PI) * 0.35 : 0, s: 0.95 + j[3] * 0.1};
      (p > 0.5 ? turned : shang).push(it);
    }
  const charge = clamp01((t - turnAt - 0.05) / 0.4);
  const chariots = Array.from({length: 40}, (_, i) => ({x: -9 + march + charge * charge * 14 + jit[5000 + i][0] * 1.5, z: -50 + i * 2.55, ry: Math.PI / 2, y: 0}));
  const zflags = Array.from({length: 48}, (_, i) => ({x: -18 - (i % 4) * 7 + march, z: -40 + Math.floor(i / 4) * 7, ry: Math.PI / 2 + Math.sin(f * 0.08 + i) * 0.25}));
  const fc = Math.max(2, Math.min(6, Math.ceil((enemyRows * 1.75) / 8)));   // flag columns: only over the ranks that are there
  const sflags = Array.from({length: 11 * fc}, (_, i) => ({x: 16 + (i % fc) * 8, z: -54 + Math.floor(i / fc) * 10, ry: -Math.PI / 2 + Math.sin(f * 0.07 + i * 1.3) * 0.25}));
  const tufts = useMemo(() => {
    const r = rng(5);
    return Array.from({length: 1400}, () => ({x: -120 + r() * 260, z: -110 + r() * 220, ry: r() * 6, s: 0.6 + r() * 1.2}));
  }, []);
  const tuft = useMemo(() => propGeometry([[new THREE.ConeGeometry(0.18, 0.5, 4), '#8fbf5a', [0, 0.25, 0]], [new THREE.ConeGeometry(0.12, 0.35, 4), '#a6cf6a', [0.15, 0.17, 0.1]]]), []);
  const arrows: any[] = [];
  for (let v = 0; v < 4; v++)
    for (let k = 0; k < 170; k++) {
      const j = jit[5300 + v * 170 + k];
      const t0 = 0.2 + v * 0.075 + j[3] * 0.015;
      const a = (t - t0) / 0.075;
      if (a < 0) continue;
      const sx = 40 + j[0] * 14, sz = -50 + j[1] * 100;
      const ex = -8 - j[2] * 12 + (0.2 + v * 0.075 + 0.075) * 7, ez = sz * 0.85 + (j[0] - 0.5) * 6;
      const h = 16 + j[3] * 6;
      const s0 = Math.min(1, a);
      const x = sx + (ex - sx) * s0, z = sz + (ez - sz) * s0;
      const y = 3 + 4 * h * s0 * (1 - s0) - 3 * s0 + (a >= 1 ? 0.35 : 0);
      const vy = 4 * h * (1 - 2 * s0) - 3, hx = ex - sx, hz = ez - sz;
      arrows.push({x, y, z, ry: Math.atan2(-hz, hx), rz: Math.atan2(vy, Math.hypot(hx, hz)), s: a < 1 ? 2.2 : 1});
    }
  const dustPts: number[] = [];
  if (charge > 0)
    chariots.forEach((ch, i) => {
      for (let k = 0; k < 14; k++) {
        const back = k * 0.9 * Math.min(1, charge * 3);
        const j = jit[5000 + i * 14 + k];
        dustPts.push(ch.x - 1 - back + (j[0] - 0.5), 0.4 + k * 0.12 + j[1] * 0.5, ch.z + (j[2] - 0.5) * 1.6 * (1 + k * 0.15));
      }
    });
  const arrowGeo = useMemo(() => propGeometry([[new THREE.BoxGeometry(1.5, 0.07, 0.07), '#2b2b33', [0, 0, 0]], [new THREE.ConeGeometry(0.09, 0.24, 3), '#2b2b33', [0.82, 0, 0], [0, 0, -Math.PI / 2]], [new THREE.BoxGeometry(0.3, 0.2, 0.03), '#d63b33', [-0.66, 0, 0]], [new THREE.BoxGeometry(0.3, 0.03, 0.2), '#d63b33', [-0.66, 0, 0]]]), []);

  return (
    <AbsoluteFill style={{background: 'linear-gradient(#9fd3f5 0%, #cfe3ea 42%, #e3cf9e 52%, #d8c08a 100%)'}}>{/* sky over sand: what shows until the 3D canvas draws */}
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 46, near: 0.1, far: 900}} gl={{antialias: true}}>
        <fog attach="fog" args={['#d6edf9', 160, 520]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={keys} t={t} f={f} shake={t > turnAt + 0.05 && t < turnAt + 0.2 ? 0.05 : 0} />
        <SkyDome top="#5fb4ec" horizon="#cfeaf8" />
        <Glow pos={[300, 160, -120]} size={70} color="#ffe27a" opacity={0.9} />
        <mesh position={[300, 160, -120]}>
          <sphereGeometry args={[14, 20, 16]} />
          <meshBasicMaterial color="#f9d348" fog={false} />
        </mesh>
        <hemisphereLight args={['#ffffff', '#e0c890', 1.3]} />
        <directionalLight position={[60, 80, 40]} color="#ffffff" intensity={1.1} />
        <ambientLight intensity={0.35} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[900, 900]} />
          <meshBasicMaterial color="#e6cc94" />
        </mesh>
        {!draft && <Instances geo={tuft} items={tufts} />}
        <Paper tex={tex.zhou} items={zhou} cam={c.pos} right={right} />
        <Paper tex={tex.shang} items={shang} cam={c.pos} right={right} />
        {turned.length > 0 && <Paper tex={tex.turned} items={turned} cam={c.pos} right={right} />}
        {arrows.length > 0 && <Instances geo={arrowGeo} items={arrows} />}
        {dustPts.length > 0 && <StaticPoints positions={dustPts} color="#f2e6cc" size={3} opacity={0.6} additive={false} />}
        <Instances geo={chariot} items={chariots} />
        <Instances geo={zflag} items={zflags} />
        <Instances geo={sflag} items={sflags} />
        {params?.city !== false && (
          <group position={[150, 0, 0]}>
            <Instances geo={city} items={[{x: 0, z: 0}]} />
          </group>
        )}
        <Particles f={f} n={draft ? 200 : 900} box={[-60, 0.2, -70, 70, 6, 70]} vel={[0.03, 0.004, 0.01]} color="#f0dcb0" size={0.2} opacity={0.6} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
