/**
 * 3D 场景「牧野之战」：甲子日黎明，西边是周军（赤旗、三百乘战车），东边是数量多得多的商军（黑旗），
 * 远处是朝歌城。到 turnAt，商军前排一排接一排掉转方向（《史记》“纣师皆倒兵以战”），周军战车随即冲锋。
 * 镜头：贴地从周军阵中出发 → 升起越过军阵 → 高空俯瞰两军 → 压到商军前排看倒戈。
 *
 * params（可选）：turnAt 倒戈开始(0~1)，turnRows 倒戈的排数，seed
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Crowd, StaticPoints, Glow, Instances, Particles, propGeometry, Rig, rng, SkyDome, useEarthTex, useChariotGeo, useFlagGeo} from './kit';

const KEYS: CamKey[] = [
  {t: 0, pos: [-47, 1.5, 2.2], look: [-10, 2.2, 0], fov: 46},
  {t: 0.22, pos: [-38, 9, 16], look: [0, 1, 0], fov: 50},
  {t: 0.35, pos: [-27, 26, 44], look: [6, 4, -2], fov: 52},
  {t: 0.48, pos: [-8, 46, 62], look: [16, 0, -2], fov: 52},
  {t: 0.72, pos: [3, 7, 20], look: [16, 1.8, 2], fov: 48},
  {t: 1, pos: [5, 8, 17], look: [19, 1.5, -1], fov: 46},
];

const ZHOU = {robe: '#a8342a', inner: '#3a2a22', trim: '#c9a048', head: 'helmet' as const, headColor: '#6b5a3a', weapon: 'ge' as const, shield: '#7a2a20', lod: 'low' as const};
const SHANG_TURNED = {robe: '#2c2a30', inner: '#1a1a1e', trim: '#c23a2a', head: 'helmet' as const, headColor: '#4a4a4e', weapon: 'spear' as const, shield: '#c8382a', lod: 'low' as const};
const SHANG = {robe: '#2c2a30', inner: '#1a1a1e', trim: '#8a8478', head: 'helmet' as const, headColor: '#4a4a4e', weapon: 'spear' as const, shield: '#d8d2c4', lod: 'low' as const};
// near ranks: full-detail papercraft (sleeves, collar, hands, helmet crest)
const HI = <T extends {lod?: 'low'}>(L: T) => ({...L, lod: undefined});
const NEAR_ZHOU = 4; // Zhou front ranks drawn in detail
const NEAR_SHANG = 6;

/** Arrow volleys: Shang archers (rear) shoot over their own lines at the Zhou front. */
const VOLLEYS = 4;
const PER_VOLLEY = 170;
const FLIGHT = 0.075; // fraction of the clip

/** 朝歌: a long rammed-earth wall with crenels and gate towers, far to the east. */
function useCity() {
  return useMemo(() => {
    const parts: [THREE.BufferGeometry, string, number[], number[]?, number[]?][] = [[new THREE.BoxGeometry(6, 9, 300), '#5a4636', [0, 4.5, 0]]];
    for (let z = -148; z <= 148; z += 4) parts.push([new THREE.BoxGeometry(6.4, 1.4, 2), '#4e3c2e', [0, 9.6, z]]);
    for (const z of [-90, -30, 30, 90]) {
      parts.push([new THREE.BoxGeometry(9, 15, 12), '#4a382a', [0, 7.5, z]]);
      parts.push([new THREE.ConeGeometry(9, 5, 4), '#2a2220', [0, 17.5, z], [0, Math.PI / 4, 0]]);
    }
    return propGeometry(parts);
  }, []);
}

export const MuyeBattle: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const turnAt = params?.turnAt ?? 0.55;
  const turnRows = params?.turnRows ?? 14;
  const ground = useEarthTex('#8a6a46', false, 21, [60, 60]);
  const chariot = useChariotGeo();
  const zflag = useFlagGeo('#c23a2a', '#e0b862');
  const sflag = useFlagGeo('#1d1c22', '#d8d2c4');
  const city = useCity();
  const tuft = useMemo(() => propGeometry([[new THREE.ConeGeometry(0.18, 0.5, 4), '#5a5232', [0, 0.25, 0]], [new THREE.ConeGeometry(0.12, 0.35, 4), '#6a6038', [0.15, 0.17, 0.1]]]), []);
  const jit = useMemo(() => {
    const r = rng(params?.seed ?? 17);
    return Array.from({length: 6000}, () => [r(), r(), r(), r()]);
  }, []);

  // Zhou: 16 ranks x 60 files, marching east slowly
  const march = t * 7;
  const zhou: any[] = [];
  const zhouNear: any[] = [];
  for (let rr = 0; rr < 16; rr++)
    for (let c = 0; c < 60; c++) {
      const j = jit[rr * 60 + c];
      const bob = Math.abs(Math.sin(f * 0.28 + c * 0.7 + rr * 1.3)) * 0.07;
      (rr < NEAR_ZHOU ? zhouNear : zhou).push({x: -14 - rr * 1.9 + (j[0] - 0.5) * 0.5 + march, y: bob, z: -42 + c * 1.42 + (j[1] - 0.5) * 0.4, ry: Math.PI / 2 + (j[2] - 0.5) * 0.15, s: 0.95 + j[3] * 0.1});
    }
  // Shang: 30 ranks x 80 files; the front ranks turn round one after another
  const shang: any[] = [];
  const shangTurned: any[] = [];
  const shangNear: any[] = [];
  const shangTurnedNear: any[] = [];
  for (let rr = 0; rr < 30; rr++)
    for (let c = 0; c < 80; c++) {
      const j = jit[1000 + rr * 80 + c];
      const p = rr < turnRows ? clamp01((t - turnAt - rr * 0.011 - j[0] * 0.02) / 0.035) : 0;
      const ry = -Math.PI / 2 + p * Math.PI + (j[2] - 0.5) * 0.2;
      const near = rr < NEAR_SHANG;
      (p > 0.5 ? (near ? shangTurnedNear : shangTurned) : near ? shangNear : shang).push({x: 13 + rr * 1.75 + (j[0] - 0.5) * 0.5, z: -56 + c * 1.42 + (j[1] - 0.5) * 0.4, ry, lean: p > 0 && p < 1 ? Math.sin(p * Math.PI) * 0.15 : 0, s: 0.95 + j[3] * 0.1});
    }
  const charge = clamp01((t - turnAt - 0.05) / 0.4);
  const chariots = Array.from({length: 40}, (_, i) => ({x: -9 + march + charge * charge * 14 + jit[5000 + i][0] * 1.5, z: -50 + i * 2.55, ry: Math.PI / 2, y: 0}));
  const zflags = Array.from({length: 48}, (_, i) => ({x: -18 - (i % 4) * 7 + march, z: -40 + Math.floor(i / 4) * 7, ry: Math.PI / 2 + Math.sin(f * 0.08 + i) * 0.25}));
  const sflags = Array.from({length: 66}, (_, i) => ({x: 16 + (i % 6) * 8, z: -54 + Math.floor(i / 6) * 10, ry: -Math.PI / 2 + Math.sin(f * 0.07 + i * 1.3) * 0.25}));
  const tufts = useMemo(() => {
    const r = rng(5);
    return Array.from({length: 1800}, () => ({x: -120 + r() * 260, z: -110 + r() * 220, ry: r() * 6, s: 0.6 + r() * 1.2}));
  }, []);
  const crows = Array.from({length: 26}, (_, i) => {
    const j = jit[5200 + i];
    return {x: -60 + j[0] * 30 + f * 0.35, y: 26 + j[1] * 10 + Math.sin(f * 0.2 + i) * 0.4, z: -30 + j[2] * 40, ry: Math.PI / 2, rz: Math.sin(f * 0.6 + i) * 0.5, s: 0.9};
  });
  // arrows: each lands at a fixed ground point in front of / inside the Zhou ranks and stays stuck there
  const arrows: any[] = [];
  for (let v = 0; v < VOLLEYS; v++)
    for (let k = 0; k < PER_VOLLEY; k++) {
      const j = jit[5300 + v * PER_VOLLEY + k];
      const t0 = 0.2 + v * 0.075 + j[3] * 0.015;
      const a = (t - t0) / FLIGHT;
      if (a < 0) continue;
      const sx = 40 + j[0] * 14, sz = -50 + j[1] * 100;
      const ex = -8 - j[2] * 12 + (0.2 + v * 0.075 + FLIGHT) * 7, ez = sz * 0.85 + (j[0] - 0.5) * 6;
      const h = 16 + j[3] * 6;
      const s0 = Math.min(1, a);
      const x = sx + (ex - sx) * s0, z = sz + (ez - sz) * s0;
      const y = 3 + 4 * h * s0 * (1 - s0) - 3 * s0 + (a >= 1 ? 0.35 : 0);
      const vy = 4 * h * (1 - 2 * s0) - 3, hx = ex - sx, hz = ez - sz;
      arrows.push({x, y, z, ry: Math.atan2(-hz, hx), rz: Math.atan2(vy, Math.hypot(hx, hz)), s: a < 1 ? 2.2 : 1});
    }
  // chariot dust: puffs trailing behind each chariot once the charge starts
  const dustPts: number[] = [];
  if (charge > 0)
    chariots.forEach((c, i) => {
      for (let k = 0; k < 14; k++) {
        const back = k * 0.9 * Math.min(1, charge * 3);
        const j = jit[5000 + i * 14 + k];
        dustPts.push(c.x - 1 - back + (j[0] - 0.5), 0.4 + k * 0.12 + j[1] * 0.5, c.z + (j[2] - 0.5) * 1.6 * (1 + k * 0.15));
      }
    });
  const dawn = 0.75 + t * 0.6;
  const arrowGeo = useMemo(() => propGeometry([[new THREE.BoxGeometry(1.5, 0.05, 0.05), '#2a2018', [0, 0, 0]], [new THREE.ConeGeometry(0.06, 0.18, 3), '#9a8a6a', [0.82, 0, 0], [0, 0, -Math.PI / 2]], [new THREE.BoxGeometry(0.3, 0.16, 0.03), '#f0e8d8', [-0.66, 0, 0]], [new THREE.BoxGeometry(0.3, 0.03, 0.16), '#f0e8d8', [-0.66, 0, 0]]]), []);
  const crowGeo = useMemo(() => propGeometry([[new THREE.BoxGeometry(1.4, 0.04, 0.35), '#111014', [0, 0, 0]], [new THREE.BoxGeometry(0.16, 0.14, 0.6), '#111014', [0, 0, 0]]]), []);

  return (
    <AbsoluteFill style={{background: '#1a1a30'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 46, near: 0.1, far: 900}} gl={{antialias: true}}>
        <fog attach="fog" args={['#5a4650', 80, 360]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={KEYS} t={t} f={f} shake={t > turnAt + 0.05 && t < turnAt + 0.2 ? 0.05 : 0} />
        <SkyDome top="#0f1c4a" horizon="#4a3a5a" warm="#ff8a46" warmDir={[1, 0.02, 0.1]} />
        <Glow pos={[420, 14, 40]} size={260} color="#ff8a40" opacity={0.85} />
        <Glow pos={[420, 10, 40]} size={70} color="#ffd6a0" opacity={0.9} />
        {/* 岁星 (Jupiter) — 利簋铭文“岁鼎” */}
        <Glow pos={[-160, 230, -260]} size={22} color="#fff6dc" opacity={1} />
        <mesh position={[-160, 230, -260]}>
          <sphereGeometry args={[1.6, 10, 8]} />
          <meshBasicMaterial color="#fffaf0" fog={false} />
        </mesh>
        <hemisphereLight args={['#8a90d0', '#4a3020', 0.85]} />
        <directionalLight position={[120, 18 + t * 30, 30]} color="#ffb070" intensity={2.0 * dawn} />
        <ambientLight intensity={0.2} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
          <planeGeometry args={[900, 900]} />
          <meshStandardMaterial map={ground} color="#c8a880" roughness={1} />
        </mesh>
        {!draft && <Instances geo={tuft} items={tufts} />}
        <Crowd look={ZHOU} items={zhou} vary={0.25} />
        <Crowd look={HI(ZHOU)} items={zhouNear} vary={0.25} />
        <Crowd look={SHANG} items={shang} vary={0.25} />
        <Crowd look={HI(SHANG)} items={shangNear} vary={0.25} />
        {shangTurned.length > 0 && <Crowd look={SHANG_TURNED} items={shangTurned} vary={0.2} />}
        {shangTurnedNear.length > 0 && <Crowd look={HI(SHANG_TURNED)} items={shangTurnedNear} vary={0.2} />}
        {arrows.length > 0 && <Instances geo={arrowGeo} items={arrows} />}
        {dustPts.length > 0 && <StaticPoints positions={dustPts} color="#c8a478" size={2.6} opacity={0.35} additive={false} />}
        <Instances geo={chariot} items={chariots} />
        <Instances geo={zflag} items={zflags} />
        <Instances geo={sflag} items={sflags} />
        <group position={[150, 0, 0]}>
          <Instances geo={city} items={[{x: 0, z: 0}]} />
        </group>
        <Particles f={f} n={160} box={[140, 10, -20, 160, 70, 20]} vel={[0.01, 0.12, 0]} color="#3a3236" size={4} opacity={0.5} />
        <Particles f={f} n={1600} box={[-60, 0.2, -70, 70, 7, 70]} vel={[0.03, 0.004, 0.01]} color="#e0b888" size={0.18} opacity={0.6} />
        <Instances geo={crowGeo} items={crows} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
