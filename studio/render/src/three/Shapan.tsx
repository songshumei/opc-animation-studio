/**
 * 3D 场景「沙盘」：一张起伏的立体地形沙盘（西高东低，黄河弯过中间），上面摆着两方的兵棋。
 *
 * params.mode：
 *   contrast 西边一小撮赤色的“小邦周”，东边一座大城和黑压压的“大邑商”；镜头从西扫到东，再拉高看全局，周军开始东进
 *   east     商军主力（黑色方阵）一队队向东开出沙盘边缘，去打东夷（远处红色火光）；都城附近只剩稀稀拉拉、低头的人
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Crowd, Glow, Instances, Particles, propGeometry, Rig, rng, useFlagGeo} from './kit';

const CAMS: Record<string, CamKey[]> = {
  contrast: [
    {t: 0, pos: [-34, 6, 10], look: [-30, 1.5, 0], fov: 42},
    {t: 0.45, pos: [10, 8, 18], look: [24, 1, 0], fov: 46},
    {t: 1, pos: [0, 44, 40], look: [0, 0, 0], fov: 50},
  ],
  east: [
    {t: 0, pos: [10, 40, 36], look: [14, 0, 0], fov: 48},
    {t: 1, pos: [34, 26, 26], look: [30, 0, 0], fov: 48},
  ],
};
const ZHOU = {robe: '#c23a2a', inner: '#5a1a14', trim: '#e0b862', head: 'helmet' as const, headColor: '#7a2a20', weapon: 'ge' as const, lod: 'low' as const};
const SHANG = {robe: '#24222a', inner: '#141418', trim: '#8a8478', head: 'helmet' as const, headColor: '#3a3a40', weapon: 'spear' as const, lod: 'low' as const};
const CAPTIVE = {robe: '#8a8070', inner: '#4a4438', trim: '#6a6050', head: 'hair' as const, lod: 'low' as const};

/** Terrain height: high in the west (x < 0), a river valley, flat east plain. */
const hAt = (x: number, z: number) => {
  const west = Math.max(0, -x - 6) * 0.22;
  const ridges = west * (0.6 + 0.4 * Math.sin(x * 0.6) * Math.cos(z * 0.5));
  const river = Math.exp(-Math.pow(z - Math.sin(x * 0.12) * 6 - 2, 2) / 6) * 1.2;
  return Math.max(-0.6, ridges - river + Math.sin(x * 0.3 + z * 0.2) * 0.15);
};

export const Shapan: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const mode: string = params?.mode ?? 'contrast';
  const terrain = useMemo(() => {
    const g = new THREE.PlaneGeometry(90, 50, draft ? 60 : 180, draft ? 34 : 100);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const y = hAt(x, z);
      p.setY(i, y);
      if (y < -0.3) c.set('#4a6a8a');
      else if (y > 2.2) c.set('#7a6a52');
      else c.set('#b89a68').lerp(new THREE.Color('#8a9a5a'), clamp01((y + 0.2) / 2));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }, [draft]);
  const zflag = useFlagGeo('#c23a2a', '#e0b862', 2.6);
  const sflag = useFlagGeo('#1d1c22', '#d8d2c4', 2.6);
  const city = useMemo(() => {
    const parts: [THREE.BufferGeometry, string, number[], number[]?][] = [];
    for (const [x, z, w, d] of [[0, -3, 7, 0.4], [0, 3, 7, 0.4], [-3.5, 0, 0.4, 6.4], [3.5, 0, 0.4, 6.4]]) parts.push([new THREE.BoxGeometry(w, 1.2, d), '#6a5442', [x, 0.6, z]]);
    for (const [x, z] of [[-3.5, -3], [3.5, -3], [-3.5, 3], [3.5, 3]]) parts.push([new THREE.BoxGeometry(1, 2, 1), '#5a4636', [x, 1, z]]);
    parts.push([new THREE.BoxGeometry(2, 2.4, 2), '#4a3a2e', [0, 1.2, 0]], [new THREE.ConeGeometry(1.8, 1, 4), '#2a2220', [0, 2.9, 0], [0, Math.PI / 4, 0]]);
    return propGeometry(parts);
  }, []);
  const jit = useMemo(() => {
    const r = rng(12);
    return Array.from({length: 4000}, () => [r(), r(), r()]);
  }, []);
  const block = (cx: number, cz: number, rows: number, cols: number, off: number) =>
    Array.from({length: rows * cols}, (_, i) => {
      const j = jit[(off + i) % 4000];
      const x = cx + (i % cols) * 0.55 + (j[0] - 0.5) * 0.1, z = cz + Math.floor(i / cols) * 0.55 + (j[1] - 0.5) * 0.1;
      return {x, z, y: hAt(x, z), ry: Math.PI / 2, s: 0.32};
    });

  // Zhou: a small group in the west, advancing east in "contrast"
  const adv = mode === 'contrast' ? clamp01((t - 0.55) / 0.45) * 10 : 0;
  const zhou = block(-31 + adv, -2, 6, 8, 0).map((p) => ({...p, y: hAt(p.x, p.z)}));
  // Shang: the capital at x=24, a big army round it; in "east" the main force marches off east
  const go = mode === 'east' ? clamp01((t - 0.1) / 0.8) : 0;
  const shangMain: any[] = [];
  for (let b = 0; b < (draft ? 6 : 14); b++) {
    const bx = 14 + (b % 7) * 3.2, bz = -14 + Math.floor(b / 7) * 26 + (b % 2) * 2;
    const lag = (b % 7) * 0.05;
    const dx = Math.pow(clamp01(go * 1.3 - lag), 1.5) * 40;
    block(bx + dx, bz, 5, 6, 200 + b * 30).forEach((p) => shangMain.push({...p, y: hAt(p.x, p.z), ry: mode === 'east' && go > lag ? Math.PI / 2 : -Math.PI / 2}));
  }
  const guards = mode === 'east'
    ? Array.from({length: 40}, (_, i) => { const j = jit[3000 + i]; const x = 18 + j[0] * 12, z = -7 + j[1] * 14; return {x, z, y: hAt(x, z), ry: j[2] * 6, s: 0.3, lean: 0.35}; })
    : [];
  const sflags = Array.from({length: 14}, (_, i) => ({x: 14 + (i % 7) * 3.2 + (mode === 'east' ? Math.pow(clamp01(go * 1.3 - (i % 7) * 0.05), 1.5) * 40 : 0), z: -15 + Math.floor(i / 7) * 26, ry: -Math.PI / 2, s: 0.5}));
  return (
    <AbsoluteFill style={{background: '#0e0c10'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 46, near: 0.1, far: 500}} gl={{antialias: true}}>
        <fog attach="fog" args={['#1a1418', 60, 160]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={CAMS[mode] ?? CAMS.contrast} t={t} f={f} />
        <ambientLight intensity={0.25} />
        <hemisphereLight args={['#d0c8e0', '#3a2a20', 0.5]} />
        <spotLight position={[-10, 60, 30]} angle={0.7} penumbra={0.7} intensity={900} distance={140} color="#ffe8c8" />
        {/* the table */}
        <mesh position={[0, -1.6, 0]}>
          <boxGeometry args={[94, 2, 54]} />
          <meshStandardMaterial color="#3a2418" roughness={0.6} />
        </mesh>
        <mesh geometry={terrain}>
          <meshStandardMaterial vertexColors flatShading roughness={0.95} />
        </mesh>
        <Crowd look={ZHOU} items={zhou} vary={0.2} />
        <Instances geo={zflag} items={[{x: -29 + adv, z: -2.6, y: hAt(-29 + adv, -2.6), ry: Math.PI / 2, s: 0.8}]} />
        <Instances geo={city} items={[{x: 24, z: 0, y: hAt(24, 0)}]} />
        <Crowd look={SHANG} items={shangMain} vary={0.2} />
        <Instances geo={sflag} items={sflags} />
        {guards.length > 0 && <Crowd look={CAPTIVE} items={guards} vary={0.3} />}
        {mode === 'east' && (
          <>
            <Glow pos={[44, 1, 0]} size={10 + Math.sin(f * 0.3) * 1.5} color="#ff6a30" opacity={0.6} />
            <Particles f={f} n={200} box={[40, 0, -8, 46, 8, 8]} vel={[0, 0.05, 0]} color="#ff8a40" size={0.2} opacity={0.8} additive />
          </>
        )}
        <Particles f={f} n={400} box={[-45, 0, -25, 45, 14, 25]} vel={[0.004, 0.004, 0]} color="#e8d8b8" size={0.06} opacity={0.4} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
