/**
 * 3D 场景「鹿台」：朝歌城里的高台，夜里。台顶的楼阁先亮起一点火，然后整座高台烧起来，火星和黑烟冲上夜空。
 * 一开始台顶站着穿白袍的纣王，火起后被火光吞没。镜头从台阶脚下慢慢升到半空。
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Figure, Glow, Instances, Particles, propGeometry, Rig, rng, SkyDome, StaticPoints, useEarthTex} from './kit';

const KEYS: CamKey[] = [
  {t: 0, pos: [0, 1.5, 34], look: [0, 10, 0], fov: 48},
  {t: 0.6, pos: [14, 10, 30], look: [0, 14, 0], fov: 50},
  {t: 1, pos: [24, 26, 34], look: [0, 16, 0], fov: 52},
];
const ZHOUWANG = {robe: '#ece8dc', inner: '#1a1a1e', trim: '#1a1a1e', head: 'mian' as const, headColor: '#141016'};

export const Lutai: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const fire = clamp01((t - 0.15) / 0.5);
  const ground = useEarthTex('#3a2e26', false, 5, [30, 30]);
  const tower = useMemo(() => {
    const parts: [THREE.BufferGeometry, string, number[], number[]?][] = [];
    for (let i = 0; i < 5; i++) parts.push([new THREE.BoxGeometry(18 - i * 3, 3, 18 - i * 3), i % 2 ? '#5a4636' : '#4e3c2e', [0, 1.5 + i * 3, 0]]);
    for (let i = 0; i < 12; i++) parts.push([new THREE.BoxGeometry(3, 0.5, 1.2), '#6a5442', [0, 0.25 + i * 1.25, 9.6 - i * 0.6]]); // front stairs
    parts.push([new THREE.BoxGeometry(5, 3.2, 5), '#3a2a22', [0, 16.6, 0]]);
    parts.push([new THREE.ConeGeometry(4.6, 2.4, 4), '#1e1816', [0, 19.4, 0], [0, Math.PI / 4, 0]]);
    for (const [x, z] of [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]]) parts.push([new THREE.CylinderGeometry(0.2, 0.2, 3.4, 6), '#8a2a22', [x, 16.7, z]]);
    return propGeometry(parts);
  }, []);
  const houses = useMemo(() => {
    const r = rng(7);
    return Array.from({length: 120}, () => {
      const a = r() * Math.PI * 2, d = 20 + r() * 60;
      return {x: Math.cos(a) * d, z: Math.sin(a) * d - 10, ry: r() * 2, s: 0.8 + r() * 0.6};
    });
  }, []);
  const house = useMemo(() => propGeometry([[new THREE.BoxGeometry(3, 2, 3), '#3a3028', [0, 1, 0]], [new THREE.ConeGeometry(2.6, 1.4, 4), '#1e1a18', [0, 2.7, 0], [0, Math.PI / 4, 0]]]), []);
  const stars = useMemo(() => {
    const r = rng(1);
    return Array.from({length: 1200}, () => [(r() - 0.5) * 500, 40 + r() * 200, -150 - r() * 150]).flat();
  }, []);
  // flames: glows climbing down the tower as the fire spreads
  const flames = Array.from({length: draft ? 10 : 36}, (_, i) => {
    const lvl = (i % 6) / 6;
    const on = fire > lvl * 0.9;
    const a = i * 2.4;
    const w = 2.2 + (1 - lvl) * 0.5 + lvl * 6;
    return on ? {pos: [Math.cos(a) * w, 18 - lvl * 14 + Math.sin(f * 0.3 + i) * 0.3, Math.sin(a) * w], size: 4 + Math.sin(f * 0.5 + i * 1.7) * 1.2 + fire * 2} : null;
  }).filter(Boolean) as {pos: number[]; size: number}[];
  return (
    <AbsoluteFill style={{background: '#05040a'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 48, near: 0.1, far: 700}} gl={{antialias: true}}>
        <fog attach="fog" args={['#0c0810', 40, 200]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={KEYS} t={t} f={f} shake={fire > 0.6 ? 0.03 : 0} />
        <SkyDome top="#03030a" horizon={fire > 0.3 ? '#3a1a14' : '#141428'} />
        <StaticPoints positions={stars} color="#ffffff" size={1} opacity={0.7 * (1 - fire * 0.6)} fog={false} />
        <ambientLight intensity={0.08} />
        <hemisphereLight args={['#3a3a6a', '#1a0a08', 0.25]} />
        <pointLight position={[0, 18, 4]} intensity={20 + fire * 900} distance={90} color="#ff7a30" />
        <pointLight position={[6, 6, 10]} intensity={fire * 300} distance={50} color="#ff5a20" />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[500, 500]} />
          <meshStandardMaterial map={ground} roughness={1} />
        </mesh>
        <Instances geo={tower} items={[{x: 0, z: 0}]} />
        <Instances geo={house} items={houses} />
        {t < 0.5 && <Figure look={ZHOUWANG} position={[0, 15, 2.6]} scale={1.1} />}
        {flames.map((fl, i) => <Glow key={i} pos={fl.pos} size={fl.size} color={i % 3 ? '#ff7a2a' : '#ffc060'} opacity={0.9} />)}
        {fire > 0 && <Glow pos={[0, 18, 0]} size={8 + fire * 26} color="#ff6a20" opacity={0.55} />}
        {fire > 0 && <Particles f={f} n={draft ? 120 : 1400} box={[-8, 4, -8, 8, 70, 8]} vel={[0.01, 0.16, 0]} color="#ffa040" size={0.25} opacity={0.9 * fire} additive />}
        {fire > 0.2 && <Particles f={f} n={draft ? 40 : 300} box={[-10, 18, -10, 14, 90, 10]} vel={[0.03, 0.12, 0]} color="#1a1416" size={5} opacity={0.5} seed={3} />}
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
