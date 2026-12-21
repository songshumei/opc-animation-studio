/**
 * 3D 场景「烽火台」：夜里的骊山，山脊上一座座夯土烽火台排成一线，一直排到远处的山后。
 *
 * params.mode：
 *   light 烽火从远到近一座座点起，浓烟冲天，山下的路上亮起一串串赶来的火把（诸侯赶来）
 *   out   烽火正烧着，然后从近到远一座座熄灭，只剩青烟（“这个故事，很可能是后人编的”）
 *   dark  一座座烽火台黑着，没人点（再点烽火，就没人来了）
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Glow, Instances, Particles, propGeometry, Rig, rng, SkyDome, StaticPoints, useEarthTex} from './kit';

const KEYS: CamKey[] = [
  {t: 0, pos: [-18, 9, 26], look: [10, 8, -46], fov: 48},
  {t: 1, pos: [-24, 13, 34], look: [12, 7, -50], fov: 52},
];
const N = 8;

export const Fenghuo: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const mode: string = params?.mode ?? 'light';
  const ground = useEarthTex('#2a2620', false, 7, [30, 30]);
  const tower = useMemo(() => propGeometry([
    [new THREE.ConeGeometry(9, 5, 7), '#26222a', [0, 2.5, 0]], // the hilltop it stands on
    [new THREE.CylinderGeometry(1.6, 2.2, 5, 8), '#6a5a48', [0, 6.5, 0]],
    [new THREE.CylinderGeometry(1.9, 1.7, 0.6, 8), '#5a4a3a', [0, 9.3, 0]],
    [new THREE.BoxGeometry(0.8, 1.6, 0.2), '#3a3028', [0, 4.8, 2.1]],
  ]), []);
  // towers along a ridge running away from the camera
  const towers = Array.from({length: N}, (_, i) => ({x: -26 + i * 11, z: -24 - i * 9, y: Math.sin(i * 1.3) * 0.8 + i * 0.5})); // a ridge running across the view
  const ridge = useMemo(() => propGeometry(Array.from({length: 14}, (_, i) => [new THREE.ConeGeometry(14 + (i % 3) * 4, 8 + (i % 4) * 3, 6), i % 2 ? '#1e1c22' : '#24222a', [i * 12 - 50, 0, -i * 10 - 60]] as [THREE.BufferGeometry, string, number[]])), []);
  const fireOf = (i: number) => {
    if (mode === 'light') return clamp01((t - 0.05 - (N - 1 - i) * 0.07) / 0.08);
    if (mode === 'out') return 1 - clamp01((t - 0.25 - i * 0.07) / 0.1);
    return 0;
  };
  const stars = useMemo(() => {
    const r = rng(4);
    return Array.from({length: 1500}, () => [(r() - 0.5) * 600, 30 + r() * 200, -100 - r() * 200]).flat();
  }, []);
  const arrivals = mode === 'light' ? clamp01((t - 0.55) / 0.4) : 0;
  return (
    <AbsoluteFill style={{background: '#04040a'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 46, near: 0.1, far: 700}} gl={{antialias: true}}>
        <fog attach="fog" args={['#0a0a14', 30, 200]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={KEYS} t={t} f={f} />
        <SkyDome top="#03030a" horizon="#16162a" />
        <StaticPoints positions={stars} color="#ffffff" size={1} opacity={0.75} fog={false} />
        <hemisphereLight args={['#3a3a6a', '#0a0806', 0.35]} />
        <ambientLight intensity={0.12} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[800, 800]} />
          <meshStandardMaterial map={ground} roughness={1} />
        </mesh>
        <Instances geo={ridge} items={[{x: 0, z: 0}]} />
        <Instances geo={tower} items={towers.map((w) => ({x: w.x, y: w.y, z: w.z}))} />
        {towers.map((w, i) => {
          const k = fireOf(i);
          if (k <= 0.01) return mode === 'out' ? <Particles key={i} f={f} n={draft ? 10 : 60} box={[w.x - 0.6, w.y + 10, w.z - 0.6, w.x + 0.6, w.y + 30, w.z + 0.6]} vel={[0.01, 0.05, 0]} color="#5a5a64" size={2} opacity={0.25} seed={i} /> : null;
          return (
            <group key={i}>
              <Glow pos={[w.x, w.y + 10.5, w.z]} size={(3 + Math.sin(f * 0.5 + i) * 0.6) * k + 1} color="#ff7a2a" opacity={0.95 * k} />
              <Glow pos={[w.x, w.y + 11, w.z]} size={10 * k} color="#ff5020" opacity={0.35 * k} />
              <pointLight position={[w.x, w.y + 11, w.z + 2]} intensity={80 * k} distance={30} color="#ff7a30" />
              <Particles f={f} n={draft ? 15 : 90} box={[w.x - 1, w.y + 11, w.z - 1, w.x + 1, w.y + 38, w.z + 1]} vel={[0.02, 0.08, 0]} color="#2a2228" size={2.6} opacity={0.45 * k} seed={i + 10} />
            </group>
          );
        })}
        {/* the lords' torches coming along the valley road */}
        {arrivals > 0 && Array.from({length: draft ? 20 : 80}, (_, i) => {
          const d = (i / 80) * 120;
          const z = 40 - Math.max(0, arrivals * 140 - d);
          return z < 40 ? <Glow key={'a' + i} pos={[-14 + Math.sin(i) * 3, 0.8, z]} size={1.2} color="#ffb050" opacity={0.85} /> : null;
        })}
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
