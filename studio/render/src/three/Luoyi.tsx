/**
 * 3D 场景「洛邑」：天下之中的平原，北面是山，南面一条河（洛水）。一座方城在空地上筑起来：
 * 夯土城墙一层层长高，城里的宫殿、房子一排排冒出来，工匠和土筐在墙下来回。
 *
 * params.mode：
 *   build 城墙从无到有（buildTo 默认 1：建到几成），高空盘旋俯瞰
 *   move  城已建好：一队队穿深色衣服的人（商朝遗民）从东边的大路走进城门，城头站着赤衣卫兵
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Crowd, Glow, Instances, Particles, propGeometry, Rig, rng, SkyDome, useEarthTex, useFlagGeo, useTreeGeo, Water} from './kit';

const CAMS: Record<string, CamKey[]> = {
  build: [
    {t: 0, pos: [70, 60, 90], look: [0, 0, 0], fov: 46},
    {t: 0.5, pos: [-20, 46, 90], look: [0, 2, 0], fov: 46},
    {t: 1, pos: [-70, 30, 50], look: [0, 3, 0], fov: 48},
  ],
  move: [
    {t: 0, pos: [70, 6, 12], look: [20, 4, 0], fov: 46},
    {t: 1, pos: [48, 14, 34], look: [0, 4, 0], fov: 48},
  ],
};
const WORKER = {robe: '#8a7458', inner: '#4a3a2a', trim: '#5a4a38', head: 'hair' as const, lod: 'low' as const};
const SHANG = {robe: '#3a3a44', inner: '#1c1c22', trim: '#6a6a70', head: 'hair' as const, lod: 'low' as const};
const GUARD = {robe: '#a8342a', inner: '#3a2a22', trim: '#c9a048', head: 'helmet' as const, headColor: '#6b5a3a', weapon: 'ge' as const, lod: 'low' as const};
const S = 22; // half side of the wall square

export const Luoyi: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const mode: string = params?.mode ?? 'build';
  const ground = useEarthTex('#7a6444', false, 3, [30, 30]);
  const tree = useTreeGeo('tree', 2);
  const flag = useFlagGeo('#c23a2a', '#e0b862', 3);
  const build = mode === 'build' ? clamp01(t / 0.85) * (params?.buildTo ?? 1) : 1;

  const wallSeg = useMemo(() => propGeometry([[new THREE.BoxGeometry(4, 1, 2.4), '#a08058', [0, 0.5, 0]], [new THREE.BoxGeometry(4.02, 0.06, 2.42), '#8a6c48', [0, 0.95, 0]]]), []);
  const walls = useMemo(() => {
    const out: {x: number; z: number; ry: number; k: number}[] = [];
    const n = Math.round((2 * S) / 4);
    for (let side = 0; side < 4; side++)
      for (let i = 0; i < n; i++) {
        const u = -S + 2 + i * 4;
        if (side === 1 && Math.abs(u) < 3) continue; // east gate
        const [x, z, ry] = side === 0 ? [u, -S, 0] : side === 1 ? [S, u, Math.PI / 2] : side === 2 ? [-u, S, 0] : [-S, -u, Math.PI / 2];
        out.push({x, z, ry, k: (side * n + i) / (4 * n)});
      }
    return out;
  }, []);
  const house = useMemo(() => propGeometry([[new THREE.BoxGeometry(3, 1.8, 2.4), '#b8a080', [0, 0.9, 0]], [new THREE.ConeGeometry(2.3, 1.2, 4), '#3a3230', [0, 2.4, 0], [0, Math.PI / 4, 0]]]), []);
  const palace = useMemo(() => propGeometry([
    [new THREE.BoxGeometry(14, 1.6, 10), '#9a8058', [0, 0.8, 0]],
    [new THREE.BoxGeometry(10, 3.2, 6), '#c8b08a', [0, 3.2, 0]],
    [new THREE.ConeGeometry(8.5, 2.6, 4), '#2a2426', [0, 6.1, 0], [0, Math.PI / 4, 0], [1, 1, 0.68]],
  ]), []);
  const houses = useMemo(() => {
    const r = rng(3);
    const out: {x: number; z: number; ry: number; k: number}[] = [];
    for (let i = 0; i < (draft ? 30 : 90); i++) {
      const x = -S + 4 + r() * (2 * S - 8), z = -S + 4 + r() * (2 * S - 8);
      if (Math.abs(x) < 9 && Math.abs(z) < 7) continue;
      out.push({x, z, ry: Math.round(r()) * Math.PI / 2, k: r()});
    }
    return out;
  }, [draft]);
  const workers = useMemo(() => {
    const r = rng(9);
    return Array.from({length: draft ? 20 : 90}, (_, i) => {
      const side = i % 4, u = -S + r() * 2 * S, o = 3 + r() * 3;
      const [x, z] = side === 0 ? [u, -S - o] : side === 1 ? [S + o, u] : side === 2 ? [u, S + o] : [-S - o, u];
      return {x, z, ry: r() * 6, ph: r() * 6};
    });
  }, [draft]);
  const arrivals = useMemo(() => Array.from({length: draft ? 30 : 140}, (_, i) => ({lane: (i % 4) - 1.5, d: Math.floor(i / 4) * 2.2 + (i % 4) * 0.4})), [draft]);
  const walk = mode === 'move' ? f * 0.08 : 0;

  return (
    <AbsoluteFill style={{background: '#7a90b0'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 46, near: 0.1, far: 900}} gl={{antialias: true}}>
        <fog attach="fog" args={['#c0b8a8', 80, 380]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={CAMS[mode] ?? CAMS.build} t={t} f={f} />
        <SkyDome top="#4a6aa0" horizon="#e8d8b8" warm="#ffd8a0" warmDir={[1, 0.2, -0.4]} />
        <hemisphereLight args={['#c8d0f0', '#5a4a30', 0.8]} />
        <directionalLight position={[60, 80, 30]} color="#ffe8c0" intensity={2.2} />
        <ambientLight intensity={0.35} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[900, 900]} />
          <meshStandardMaterial map={ground} color="#c0a878" roughness={1} />
        </mesh>
        <Water y={0.05} size={[900, 26]} pos={[0, 62]} color="#5a7a9a" />
        {/* mountains to the north */}
        {[-160, -60, 60, 170].map((x, i) => (
          <mesh key={i} position={[x, 18, -230 - (i % 2) * 30]}>
            <coneGeometry args={[70 + i * 8, 46 + (i % 2) * 14, 6]} />
            <meshStandardMaterial color="#6a7488" flatShading roughness={1} />
          </mesh>
        ))}
        <Instances geo={tree} items={[{x: -60, z: 40, s: 2}, {x: 70, z: -40, s: 2.2}, {x: -90, z: -20, s: 1.8}, {x: 90, z: 46, s: 2}]} />
        {/* walls rise course by course, in order round the square */}
        {[0, 1, 2, 3, 4].map((course) => (
          <Instances key={course} geo={wallSeg} items={walls.filter((w) => build * 5 > course + w.k * 0.9).map((w) => ({x: w.x, y: course, z: w.z, ry: w.ry}))} />
        ))}
        <Instances geo={palace} items={build > 0.55 ? [{x: 0, z: 0, s: clamp01((build - 0.55) / 0.3)}] : []} />
        <Instances geo={house} items={houses.filter((h) => build > 0.4 + h.k * 0.55)} />
        <Instances geo={flag} items={build > 0.9 ? [{x: S, y: 5, z: -4}, {x: S, y: 5, z: 4}, {x: 0, y: 7.5, z: 0}] : []} />
        {mode === 'build' && <Crowd look={WORKER} items={workers.map((w) => ({x: w.x + Math.sin(f * 0.05 + w.ph) * 1.5, z: w.z, ry: w.ry, lean: 0.2}))} />}
        {mode === 'build' && <Particles f={f} n={draft ? 40 : 500} box={[-S - 6, 0, -S - 6, S + 6, 6, S + 6]} vel={[0.02, 0.01, 0]} color="#d8c098" size={0.8} opacity={0.25} />}
        {mode === 'move' && (
          <>
            <Crowd look={SHANG} items={arrivals.map((a) => ({x: S + 4 + ((a.d - walk) % 70 + 70) % 70, z: a.lane * 1.1, ry: -Math.PI / 2, lean: 0.12}))} />
            <Crowd look={GUARD} items={[-8, -4, 4, 8].map((z) => ({x: S, y: 5, z, ry: Math.PI / 2}))} />
          </>
        )}
        <Glow pos={[300, 80, -200]} size={80} color="#fff0c8" opacity={0.8} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
