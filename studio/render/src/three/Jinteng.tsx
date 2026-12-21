/**
 * 3D 场景「金縢」：岐山脚下的祭坛。三层夯土坛，坛上立着三块祖先的灵位石（太王、王季、文王），铜鼎冒烟；
 * 坛下是一片快熟的麦田，田边几棵大树。
 *
 * params.mode：
 *   altar  黄昏：周公跪在坛前祷告（愿以身代武王），香烟升起，三块灵位石依次亮起；镜头从他身后推向灵位
 *   seal   特写：坛上一只铜匣，册子落进去，盖子合上，铜带一道道箍紧发光（lockAt 默认 0.5）
 *   storm  秋天：天色压黑，雷电一闪一闪，狂风把麦子一片片压倒，大树倾倒、连根拔起，雨斜着下（镜头抖）
 *   open   铜匣盖子掀开，暖光从匣中冲出，一卷竹册浮起；成王跪在匣前（openAt 默认 0.35）
 *   rise   风停了，云开了，倒伏的麦子一片片重新站起来，金光铺满田野；镜头慢慢升高
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Cutout, Figure, Glow, Instances, Particles, propGeometry, Rig, rng, SkyDome, useBronzeTex, useEarthTex, useSlipTex, useTreeGeo} from './kit';

const CAMS: Record<string, CamKey[]> = {
  altar: [
    {t: 0, pos: [0, 2.2, 16], look: [0, 2.4, 0], fov: 44},
    {t: 0.6, pos: [0.6, 2.6, 9.5], look: [0, 3.4, -2], fov: 42},
    {t: 1, pos: [1.2, 3.2, 6.2], look: [0, 4.2, -3.2], fov: 40},
  ],
  seal: [
    {t: 0, pos: [3.4, 5.0, 4.4], look: [0, 3.3, 0.2], fov: 38},
    {t: 1, pos: [1.8, 4.4, 3.2], look: [0, 3.3, 0.2], fov: 36},
  ],
  storm: [
    {t: 0, pos: [-24, 4, 30], look: [0, 3, 0], fov: 50},
    {t: 0.5, pos: [-10, 2.2, 22], look: [4, 2.5, 0], fov: 50},
    {t: 1, pos: [4, 1.4, 18], look: [8, 3, -4], fov: 52},
  ],
  open: [
    {t: 0, pos: [2.8, 5.2, 5.6], look: [0, 3.6, 0], fov: 40},
    {t: 1, pos: [-2.6, 4.8, 5.2], look: [0, 3.8, 0], fov: 42},
  ],
  rise: [
    {t: 0, pos: [-6, 1.2, 24], look: [0, 1.5, 0], fov: 46},
    {t: 1, pos: [-14, 12, 34], look: [0, 1, -4], fov: 50},
  ],
};

const ZHOUGONG = {robe: '#2a3a5a', inner: '#1a1a24', trim: '#d0a850', head: 'cap' as const, headColor: '#1a1a20', beard: '#2a2420'};
const CHENGWANG = {robe: '#8a2a24', inner: '#2a1a18', trim: '#e0b862', head: 'cap' as const, headColor: '#1a1418'};

export const Jinteng: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const mode: string = params?.mode ?? 'altar';
  const ground = useEarthTex('#6a5a3a', false, 6, [40, 40]);
  const bronze = useBronzeTex();
  const slip = useSlipTex();
  const tree = useTreeGeo('tree', 5);

  const altar = useMemo(() => {
    const parts: [THREE.BufferGeometry, string, number[], number[]?][] = [];
    for (let i = 0; i < 3; i++) parts.push([new THREE.BoxGeometry(9 - i * 2.4, 1, 7 - i * 1.8), i % 2 ? '#7a6448' : '#6c573e', [0, 0.5 + i, -1.5]]);
    for (let i = 0; i < 5; i++) parts.push([new THREE.BoxGeometry(2, 0.5, 0.8), '#80694c', [0, 0.25 + i * 0.6, 3.2 - i * 0.5]]); // steps
    return propGeometry(parts);
  }, []);
  const tablet = useMemo(() => propGeometry([[new THREE.BoxGeometry(0.9, 2.2, 0.35), '#3a3430', [0, 1.1, 0]], [new THREE.BoxGeometry(1.1, 0.25, 0.5), '#2a2420', [0, 0.12, 0]]]), []);
  const ding = useMemo(() => propGeometry([
    [new THREE.CylinderGeometry(0.55, 0.42, 0.7, 10), '#4a5a48', [0, 0.75, 0]],
    ...[0, 1, 2].map((i) => [new THREE.CylinderGeometry(0.06, 0.05, 0.45, 5), '#3a4a3a', [Math.cos(i * 2.1) * 0.35, 0.22, Math.sin(i * 2.1) * 0.35]] as [THREE.BufferGeometry, string, number[]]),
    [new THREE.TorusGeometry(0.16, 0.04, 4, 8), '#4a5a48', [0.4, 1.2, 0], [0, Math.PI / 2, 0]],
    [new THREE.TorusGeometry(0.16, 0.04, 4, 8), '#4a5a48', [-0.4, 1.2, 0], [0, Math.PI / 2, 0]],
  ]), []);
  const wheat = useMemo(() => propGeometry([[new THREE.ConeGeometry(0.05, 1.1, 3), '#c8a24a', [0, 0.55, 0]], [new THREE.ConeGeometry(0.06, 0.32, 4), '#e0b85a', [0, 1.2, 0]]]), []);
  const field = useMemo(() => {
    const r = rng(5);
    const out: {x: number; z: number; ry: number; s: number; d: number}[] = [];
    const n = draft ? 500 : 5200;
    for (let i = 0; i < n; i++) {
      const x = -60 + r() * 120, z = -40 + r() * 80;
      if (Math.abs(x) < 7 && z > -7 && z < 6) continue; // the altar
      out.push({x, z, ry: r() * 6, s: 0.8 + r() * 0.5, d: r()});
    }
    return out;
  }, [draft]);
  const trees = [{x: -16, z: -8, s: 1.6}, {x: 14, z: -12, s: 1.8, ry: 1}, {x: 22, z: 6, s: 1.4, ry: 2}, {x: -24, z: 10, s: 1.5, ry: 3}, {x: 9, z: -2, s: 1.3, ry: 4}];

  // per-mode state
  const storm = mode === 'storm' ? t : 0;
  const lift = mode === 'rise' ? clamp01(t / 0.75) : 0;
  const bendAll = mode === 'storm' ? clamp01((t - 0.1) / 0.6) : mode === 'rise' ? 1 - lift : 0;
  const flash = mode === 'storm' ? (Math.sin(f * 0.9) > 0.97 || (f % 47 < 3 && f > 20) ? 1 : 0) : 0;
  const wind = mode === 'storm' ? Math.sin(f * 0.35) * 0.08 : Math.sin(f * 0.05) * 0.03;
  const fieldItems = field.map((p) => {
    const bend = clamp01(bendAll * 1.4 - p.d * 0.4 + (mode === 'rise' ? (p.x + 60) / 240 - 0.25 : (p.x + 60) / 300));
    return {x: p.x, z: p.z, ry: mode === 'storm' || mode === 'rise' ? 0 : p.ry, rz: -(bend * 1.35) + wind * (1 - bend), s: p.s};
  });
  const treeItems = trees.map((tr, i) => {
    const fall = mode === 'storm' ? clamp01((t - 0.35 - i * 0.08) / 0.3) : mode === 'rise' ? (i % 2 ? 1 : 0) : 0;
    return {...tr, rz: -fall * 1.4 + wind * 2, y: fall * 0.8};
  });

  const lockAt = params?.lockAt ?? 0.5;
  const lid = mode === 'seal' ? 1 - clamp01((t - lockAt + 0.15) / 0.15) : mode === 'open' ? clamp01((t - (params?.openAt ?? 0.35)) / 0.18) : 0;
  const bands = mode === 'seal' ? clamp01((t - lockAt) / 0.3) : mode === 'open' ? 1 - lid : 1;
  const tabletsLit = mode === 'altar' ? [0.35, 0.5, 0.65].map((a) => clamp01((t - a) / 0.12)) : [0.4, 0.4, 0.4];
  const sky = mode === 'storm' ? {top: '#1a1e2c', horizon: flash ? '#a0a8c8' : '#4a4e60'} : mode === 'rise' ? {top: '#3a5a9a', horizon: '#f0c880'} : {top: '#1c2244', horizon: '#c07a50'};
  const scroll = mode === 'open' ? clamp01((t - (params?.openAt ?? 0.35) - 0.1) / 0.4) : 0;

  return (
    <AbsoluteFill style={{background: '#0a0c14'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 44, near: 0.05, far: 600}} gl={{antialias: true}}>
        <fog attach="fog" args={[mode === 'storm' ? '#3a3e4e' : mode === 'rise' ? '#c8b090' : '#4a3a40', mode === 'storm' ? 14 : 30, mode === 'storm' ? 90 : 180]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={CAMS[mode] ?? CAMS.altar} t={t} f={f} shake={mode === 'storm' ? 0.06 : 0} />
        <SkyDome top={sky.top} horizon={sky.horizon} warm={mode === 'storm' ? undefined : '#ffb070'} warmDir={[-1, 0.1, -0.5]} />
        <hemisphereLight args={[mode === 'storm' ? '#7a84a8' : '#b0a8d0', '#3a2a18', mode === 'storm' ? 0.9 + flash * 2.5 : 0.7]} />
        <directionalLight position={[-40, 30, -20]} color={mode === 'rise' ? '#ffe0a0' : '#ffb47a'} intensity={mode === 'storm' ? 0.6 : mode === 'rise' ? 1.2 + lift * 1.6 : 1.4} />
        <ambientLight intensity={mode === 'storm' ? 0.35 : 0.3} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[600, 600]} />
          <meshStandardMaterial map={ground} color="#9a8458" roughness={1} />
        </mesh>
        <Instances geo={altar} items={[{x: 0, z: 0}]} />
        <Instances geo={tablet} items={[-1.5, 0, 1.5].map((x) => ({x, y: 3, z: -3.6}))} />
        {tabletsLit.map((k, i) => (k > 0 ? <Glow key={i} pos={[-1.5 + i * 1.5, 4.4, -3.3]} size={1.2 + k * 1.6} color="#ffd890" opacity={0.25 + 0.55 * k} /> : null))}
        <Instances geo={ding} items={[{x: -2.4, y: 3, z: -1.2, s: 0.9}, {x: 2.4, y: 3, z: -1.2, s: 0.9}]} />
        {mode !== 'storm' && <Particles f={f} n={160} box={[-2.8, 4, -1.6, -2, 12, -0.8]} vel={[0.004, 0.05, 0]} color="#d8d0c8" size={0.35} opacity={0.3} seed={4} />}
        {mode !== 'storm' && <Particles f={f} n={160} box={[2, 4, -1.6, 2.8, 12, -0.8]} vel={[-0.004, 0.05, 0]} color="#d8d0c8" size={0.35} opacity={0.3} seed={5} />}
        {(mode === 'seal' || mode === 'open') && <pointLight position={[1.5, 5.2, 2.2]} intensity={14} distance={9} color="#ffe0b0" />}
        {/* the bronze casket on the altar top, with its metal bands */}
        <group position={[0, 3, 0.2]}>
          <mesh position={[0, 0.25, 0]}>
            <boxGeometry args={[0.9, 0.5, 0.6]} />
            <meshStandardMaterial map={bronze} color="#c8c098" metalness={0.5} roughness={0.5} />
          </mesh>
          <group position={[0, 0.5, -0.3]} rotation={[-lid * 1.9, 0, 0]}>
            <mesh position={[0, 0.06, 0.3]}>
              <boxGeometry args={[0.94, 0.12, 0.64]} />
              <meshStandardMaterial map={bronze} color="#c8c098" metalness={0.5} roughness={0.5} />
            </mesh>
          </group>
          {[-0.3, 0, 0.3].map((x, i) => (
            <mesh key={i} position={[x, 0.28, 0]} scale={[1, bands > 0 ? 1 : 0.001, 1]}>
              <boxGeometry args={[0.07, 0.62, 0.66]} />
              <meshStandardMaterial color="#e0c070" metalness={0.9} roughness={0.25} emissive="#a07a20" emissiveIntensity={0.3 + bands * (mode === 'seal' ? 1.2 : 0.3)} transparent opacity={Math.max(0.05, bands)} />
            </mesh>
          ))}
          {mode === 'seal' && t < lockAt && (
            <mesh position={[0, 0.9 - clamp01(t / (lockAt - 0.1)) * 0.6, 0]} rotation={[0, 0.3, 0]}>
              <boxGeometry args={[0.6, 0.12, 0.35]} />
              <meshStandardMaterial map={slip} color="#e0c890" />
            </mesh>
          )}
          {lid > 0.3 && mode === 'open' && <Glow pos={[0, 0.7 + lid * 0.4, 0]} size={1.5 + lid * 3} color="#ffd890" opacity={0.85} />}
          {scroll > 0 && (
            <mesh position={[0, 0.6 + scroll * 1.1, 0]} rotation={[0.2, f * 0.01, 0]}>
              <boxGeometry args={[0.7 + scroll * 0.5, 0.5, 0.04]} />
              <meshStandardMaterial map={slip} color="#f0dca0" emissive="#6a5020" emissiveIntensity={0.5} />
            </mesh>
          )}
        </group>
        {/* 周公 kneeling before the altar (altar), 成王 before the open casket (open) */}
        {mode === 'altar' && (
          <Cutout cast={params?.cast} id="zhou-gong" view="back" pos={[0, 0, 3.6]} h={1.75} tint="#f0d0b0"
            fallback={<Figure look={ZHOUGONG} position={[0, 0, 3.6]} rotation={[0.35, Math.PI, 0]} scale={0.85} />} />
        )}
        {mode === 'open' && (
          <Cutout cast={params?.cast} id="zhou-chengwang" pos={[0.1, 3, 1.4]} h={1.0} tint="#f8e0c0"
            fallback={<Figure look={CHENGWANG} position={[0.1, 3, 1.3]} rotation={[0.3, Math.PI, 0]} scale={0.6} />} />
        )}
        <Instances geo={wheat} items={fieldItems} />
        <Instances geo={tree} items={treeItems} />
        {mode === 'storm' && <Particles f={f} n={draft ? 200 : 3000} box={[-40, 0, -30, 40, 30, 40]} vel={[0.25, -0.9, 0]} color="#aab4d0" size={0.12} opacity={0.55} seed={8} />}
        {mode === 'storm' && <Particles f={f} n={draft ? 40 : 400} box={[-40, 0.5, -30, 40, 8, 40]} vel={[0.5, 0.02, 0.05]} color="#b8a060" size={0.18} opacity={0.6} seed={9} />}
        {mode === 'storm' && flash > 0 && <Glow pos={[30, 60, -120]} size={160} color="#c8d0ff" opacity={0.6} />}
        {mode === 'rise' && <Particles f={f} n={600} box={[-30, 0.5, -20, 30, 8, 30]} vel={[0.01, 0.01, 0]} color="#ffe0a0" size={0.08} opacity={0.6 * lift} additive />}
        {mode !== 'storm' && storm === 0 && <Glow pos={[-140, 14, -110]} size={70} color="#ffb070" opacity={mode === 'rise' ? 0.4 + lift * 0.5 : 0.7} />}
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
