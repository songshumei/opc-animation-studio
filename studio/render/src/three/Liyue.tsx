/**
 * 3D 场景「礼乐」：等级摆到明面上。
 *
 * params.mode：
 *   ding    一座大殿的夯土台上，四排青铜鼎：9 · 7 · 5 · 3（天子 / 诸侯 / 大夫 / 士），一排排亮起；镜头沿着排推过去
 *           （rows 可改，focus = 只亮第几排，从 0 起）
 *   dance   庭院里的方阵舞：每排 8 人，rows 排（默认 8 = 天子）；grow = [从几排, 到几排] 让舞阵逐排加人（僭越）
 *   jiuding 幽暗的宗庙里，九只巨大的鼎围成半圆，中间那只最大；鼎身发着暗金色的光（问鼎）
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Crowd, Glow, Instances, Particles, propGeometry, Rig, rng, useEarthTex} from './kit';

const CAMS: Record<string, CamKey[]> = {
  ding: [
    {t: 0, pos: [-16, 6, 14], look: [-4, 1, -1], fov: 44},
    {t: 0.6, pos: [2, 7, 15], look: [2, 1, -1], fov: 46},
    {t: 1, pos: [12, 12, 18], look: [0, 0.5, -2], fov: 50},
  ],
  dance: [
    {t: 0, pos: [0, 3.2, 16], look: [0, 1.4, -2], fov: 46},
    {t: 1, pos: [-9, 5.5, 14], look: [0, 1, -4], fov: 50},
  ],
  jiuding: [
    {t: 0, pos: [0, 2.4, 22], look: [0, 3, 0], fov: 46},
    {t: 1, pos: [0, 4.5, 11], look: [0, 4, -4], fov: 44},
  ],
};
const DANCER = {robe: '#c8a050', inner: '#7a2a20', trim: '#e8d8a8', head: 'cap' as const, headColor: '#2a1a18'};

function dingGeo(color = '#6a7a5a') {
  return propGeometry([
    [new THREE.CylinderGeometry(0.62, 0.48, 0.8, 12), color, [0, 0.85, 0]],
    [new THREE.CylinderGeometry(0.66, 0.62, 0.1, 12), '#8a9a6a', [0, 1.27, 0]],
    ...[0, 1, 2].map((i) => [new THREE.CylinderGeometry(0.07, 0.05, 0.5, 6), color, [Math.cos(i * 2.094) * 0.38, 0.25, Math.sin(i * 2.094) * 0.38]] as [THREE.BufferGeometry, string, number[]]),
    [new THREE.TorusGeometry(0.18, 0.05, 5, 10), color, [0.45, 1.5, 0], [0, Math.PI / 2, 0]],
    [new THREE.TorusGeometry(0.18, 0.05, 5, 10), color, [-0.45, 1.5, 0], [0, Math.PI / 2, 0]],
  ]);
}

export const Liyue: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const mode: string = params?.mode ?? 'ding';
  const ground = useEarthTex('#5a4a38', false, 4, [20, 20]);
  const ding = useMemo(() => dingGeo(), []);
  const bigDing = useMemo(() => dingGeo('#7a6a3a'), []);
  const platform = useMemo(() => propGeometry([[new THREE.BoxGeometry(34, 0.8, 16), '#6a5640', [0, 0.4, -1]], [new THREE.BoxGeometry(35, 0.1, 17), '#7a6650', [0, 0.85, -1]]]), []);
  const pillar = useMemo(() => propGeometry([[new THREE.CylinderGeometry(0.5, 0.55, 12, 10), '#8a2a22', [0, 6, 0]], [new THREE.BoxGeometry(1.4, 0.5, 1.4), '#3a2a22', [0, 0.25, 0]]]), []);

  const rows: number[] = params?.rows ?? (mode === 'dance' ? 8 : [9, 7, 5, 3]);
  // ding rows, front (天子 9) to back
  const dingRows = mode === 'ding' ? (rows as number[]) : [];
  const rowLit = dingRows.map((_, i) => clamp01((t - 0.08 - i * 0.18) / 0.12));
  const focus: number | undefined = params?.focus;
  const dingItems = dingRows.flatMap((n, r) =>
    rowLit[r] > 0 ? Array.from({length: n}, (_, i) => ({x: (i - (n - 1) / 2) * 1.9, y: 0.9, z: 3 - r * 3.2, s: (1.25 - r * 0.12) * (0.6 + 0.4 * rowLit[r])})) : []);

  // dance: rows of 8
  const grow: number[] | undefined = params?.grow;
  const nRows = mode === 'dance' ? (grow ? Math.round(grow[0] + (grow[1] - grow[0]) * clamp01((t - 0.3) / 0.45)) : (rows as unknown as number)) : 0;
  const dancers = useMemo(() => Array.from({length: 64}, (_, i) => ({r: Math.floor(i / 8), c: i % 8})), []);
  const step = f * 0.12;
  const danceItems = dancers.filter((d) => d.r < nRows).map((d) => ({
    x: (d.c - 3.5) * 1.6 + Math.sin(step + d.r * 0.5) * 0.25, z: 4 - d.r * 1.6, ry: Math.sin(step * 0.5 + d.c) * 0.5, lean: Math.sin(step + d.c * 0.3) * 0.15,
  }));
  const newRow = grow && mode === 'dance' ? nRows > grow[0] : false;

  // jiuding: nine in a half ring
  const nine = Array.from({length: 9}, (_, i) => {
    const a = Math.PI * (0.15 + (i / 8) * 0.7);
    return {x: Math.cos(a) * 9, y: 0, z: -Math.sin(a) * 6 - 2, ry: -a + Math.PI / 2, s: i === 4 ? 3.4 : 2.6};
  });

  const night = mode === 'jiuding';
  return (
    <AbsoluteFill style={{background: night ? '#05040a' : '#1a1410'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 46, near: 0.1, far: 400}} gl={{antialias: true}}>
        <fog attach="fog" args={[night ? '#08060c' : '#2a2018', night ? 12 : 26, night ? 60 : 90]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={CAMS[mode] ?? CAMS.ding} t={t} f={f} />
        <hemisphereLight args={['#d8c8a8', '#2a1a10', night ? 0.5 : 0.7]} />
        <directionalLight position={[10, 20, 14]} color="#ffd8a0" intensity={night ? 0.4 : 1.6} />
        <ambientLight intensity={night ? 0.15 : 0.3} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[300, 300]} />
          <meshStandardMaterial map={ground} color="#8a7458" roughness={1} />
        </mesh>
        {/* pillars of a hall */}
        <Instances geo={pillar} items={mode === 'jiuding' ? [-16, 16].map((x) => ({x, z: -12})) : [-16, -8, 0, 8, 16].flatMap((x) => [{x, z: -12}, ...(mode === 'dance' ? [] : [{x, z: 10}])])} />
        {mode === 'ding' && (
          <>
            <Instances geo={platform} items={[{x: 0, z: 0}]} />
            <Instances geo={ding} items={dingItems} metalness={0.4} roughness={0.5} />
            {dingRows.map((n, r) => (rowLit[r] > 0.5 && (focus === undefined || focus === r) ? (
              <Glow key={r} pos={[0, 2.4, 3 - r * 3.2]} size={n * 1.6} color="#ffd890" opacity={focus === r ? 0.45 : 0.18} />
            ) : null))}
            {[-12, 12].map((x) => <pointLight key={x} position={[x, 6, 4]} intensity={60} distance={30} color="#ffb060" />)}
          </>
        )}
        {mode === 'dance' && (
          <>
            <Crowd look={DANCER} items={danceItems} />
            {newRow && <Glow pos={[0, 1.5, 4 - (nRows - 1) * 1.6]} size={10} color="#ff6040" opacity={0.25} />}
            {/* feather wands */}
            <Particles f={f} n={draft ? 40 : 300} box={[-7, 1.5, 4 - nRows * 1.6, 7, 3, 5]} vel={[0.01, 0.005, 0]} color="#f0e0b0" size={0.12} opacity={0.5} />
          </>
        )}
        {mode === 'jiuding' && (
          <>
            <Instances geo={bigDing} items={nine} metalness={0.6} roughness={0.4} />
            {nine.map((d, i) => <Glow key={i} pos={[d.x, d.s * 1.2, d.z]} size={d.s * 2.2} color="#e0a040" opacity={0.18 + 0.1 * Math.sin(f * 0.05 + i)} />)}
            <pointLight position={[0, 8, 6]} intensity={260} distance={50} color="#ffb060" />
            <spotLight position={[0, 18, 10]} angle={0.7} penumbra={0.6} intensity={300} distance={60} color="#ffe0b0" />
            <Particles f={f} n={draft ? 40 : 400} box={[-12, 0, -10, 12, 12, 6]} vel={[0.002, 0.01, 0]} color="#c8a060" size={0.1} opacity={0.5} />
          </>
        )}
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
