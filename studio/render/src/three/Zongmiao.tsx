/**
 * 3D 场景「宗庙继位」：幽暗的周人宗庙，两排朱红大柱，长明的铜灯。先是丧礼：白幡低垂、群臣跪伏；
 * changeAt 之后白幡换成赤旗，新王（武王姬发，戴冕）从台阶走上高台转身。
 * 镜头：从大门沿中轴缓缓推进 → 抬高 → 停在台阶下仰看新王。
 *
 * params：changeAt（默认 0.45）
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Crowd, Figure, Glow, Instances, Particles, propGeometry, Rig, rng, useEarthTex} from './kit';

const KEYS: CamKey[] = [
  {t: 0, pos: [0, 2.2, 30], look: [0, 2.4, 0], fov: 46},
  {t: 0.5, pos: [0, 3.2, 14], look: [0, 3, -6], fov: 44},
  {t: 1, pos: [0.8, 1.6, 4], look: [0, 4.2, -9], fov: 42},
];
const MINISTER = {robe: '#3a3440', inner: '#1c1a20', trim: '#8a7a5a', head: 'cap' as const, lod: 'low' as const};
const WUWANG = {robe: '#1e1a22', inner: '#5a1a18', trim: '#c9a048', head: 'mian' as const, headColor: '#141016'};

export const Zongmiao: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const changeAt = params?.changeAt ?? 0.45;
  const red = clamp01((t - changeAt) / 0.08);
  const spotTarget = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(0, 2, -12);
    o.updateMatrixWorld();
    return o;
  }, []);
  const floor = useEarthTex('#3a2a20', false, 9, [12, 24]);
  const pillar = useMemo(() => propGeometry([[new THREE.CylinderGeometry(0.55, 0.6, 9, 10), '#8a2a22', [0, 4.5, 0]], [new THREE.CylinderGeometry(0.85, 0.85, 0.5, 8), '#5a5a52', [0, 0.25, 0]], [new THREE.BoxGeometry(1.6, 0.5, 1.6), '#3a2418', [0, 9.1, 0]]]), []);
  const lamp = useMemo(() => propGeometry([[new THREE.CylinderGeometry(0.06, 0.25, 1.6, 6), '#5d6b4a', [0, 0.8, 0]], [new THREE.CylinderGeometry(0.35, 0.15, 0.25, 8), '#5d6b4a', [0, 1.7, 0]]]), []);
  const dais = useMemo(() => {
    const parts: [THREE.BufferGeometry, string, number[]][] = [];
    for (let i = 0; i < 6; i++) parts.push([new THREE.BoxGeometry(8 - i * 0.4, 0.3, 1), '#4a3a2e', [0, 0.15 + i * 0.3, -4 - i * 0.9]]);
    parts.push([new THREE.BoxGeometry(9, 1.8, 6), '#4a3a2e', [0, 0.9, -12]]);
    parts.push([new THREE.BoxGeometry(2.4, 1.6, 1.2), '#2a1a14', [0, 2.6, -12.2]]); // throne
    parts.push([new THREE.BoxGeometry(6, 5, 0.3), '#2a2a24', [0, 4.3, -14.6]]); // screen
    return propGeometry(parts);
  }, []);
  const pillars = [-1, 1].flatMap((side) => Array.from({length: 7}, (_, i) => ({x: side * 5.5, z: 18 - i * 5.5})));
  const lamps = [-1, 1].flatMap((side) => Array.from({length: 6}, (_, i) => ({x: side * 3.6, z: 15 - i * 5.5})));
  const ministers = useMemo(() => {
    const r = rng(3);
    const out: any[] = [];
    for (const side of [-1, 1])
      for (let row = 0; row < 3; row++)
        for (let k = 0; k < 9; k++) out.push({x: side * (2.2 + row * 0.9) + (r() - 0.5) * 0.1, z: 14 - k * 2.2 + (r() - 0.5) * 0.2, ry: -side * Math.PI / 2, s: 0.95, sy: 0.55, lean: 0.35});
    return out;
  }, []);
  // banners: white (mourning) -> red
  const bannerColor = new THREE.Color('#e8e4da').lerp(new THREE.Color('#b8302a'), red);
  // the new king climbs the steps after the change
  const climb = clamp01((t - changeAt - 0.05) / 0.35);
  const kz = -3.2 - climb * 8.6, ky = Math.min(1.8, climb * 2.2);
  const turn = clamp01((t - changeAt - 0.4) / 0.1);
  return (
    <AbsoluteFill style={{background: '#0c0a10'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 46, near: 0.05, far: 300}} gl={{antialias: true}}>
        <fog attach="fog" args={['#120e14', 12, 60]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} bounds={[-6.3, 0.4, -22, 6.3, 9.4, 34]} keys={KEYS} t={t} f={f} />
        <ambientLight intensity={0.35} />
        <hemisphereLight args={['#8a7a9a', '#3a2a18', 0.6]} />
        {/* a shaft of light from the roof onto the throne */}
        <spotLight position={[0, 18, -8]} angle={0.35} penumbra={0.6} intensity={120 + red * 160} distance={40} color={red > 0.5 ? '#ffd2a0' : '#c8d0ff'} target={spotTarget} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[14, 60]} />
          <meshStandardMaterial map={floor} color="#8a6a50" roughness={0.7} metalness={0.15} />
        </mesh>
        {/* walls and roof */}
        {[-7, 7].map((x) => (
          <mesh key={x} position={[x, 5, 2]}>
            <boxGeometry args={[0.3, 10, 50]} />
            <meshStandardMaterial color="#2a1e1a" roughness={1} />
          </mesh>
        ))}
        <mesh position={[0, 10.2, 2]}>
          <boxGeometry args={[14.6, 0.4, 50]} />
          <meshStandardMaterial color="#1a1210" roughness={1} />
        </mesh>
        <Instances geo={pillar} items={pillars} />
        <Instances geo={lamp} items={lamps} />
        {lamps.map((l, i) => (
          <group key={i}>
            <Glow pos={[l.x, 2.05, l.z]} size={1.2 + Math.sin(f * 0.3 + i) * 0.1} color="#ffb060" opacity={0.9} />
            {!draft && i % 2 === 0 && <pointLight position={[l.x, 2.2, l.z]} intensity={40} distance={12} color="#ff9a50" />}
          </group>
        ))}
        {/* long banners hanging between the pillars */}
        {pillars.map((p, i) => (
          <mesh key={i} position={[p.x * 0.82, 6.2 + Math.sin(f * 0.04 + i) * 0.03, p.z - 2.7]} rotation={[0, 0, Math.sin(f * 0.03 + i) * 0.02]}>
            <boxGeometry args={[0.04, 5, 1.1]} />
            <meshStandardMaterial color={bannerColor} roughness={0.9} emissive={bannerColor} emissiveIntensity={0.08} />
          </mesh>
        ))}
        <Instances geo={dais} items={[{x: 0, z: 0}]} />
        <Crowd look={MINISTER} items={ministers} vary={0.2} />
        {t > changeAt && <Figure look={WUWANG} position={[0, ky, kz]} rotation={[0, Math.PI * (1 - turn), 0]} scale={1.15} />}
        <Glow pos={[0, 4.2, -12]} size={4 + red * 3} color="#ffcf8a" opacity={0.15 + red * 0.35} />
        {/* incense smoke and dust in the light */}
        <Particles f={f} n={600} box={[-5, 0.5, -16, 5, 9, 20]} vel={[0.002, 0.01, 0]} color="#d8c8b0" size={0.08} opacity={0.5} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
