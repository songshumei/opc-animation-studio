/**
 * 3D 场景「伯夷叔齐」。
 *
 * params.mode：
 *   block    大路上，武王的战车和身后的大军停下；车前两个白发老人跪着，一个伸手拉住马缰（“以臣伐君，这不叫仁”）
 *   mountain 首阳山：黄昏到入夜，光秃的山坡、稀疏的松树，两个小小的身影坐在树下采薇；镜头慢慢拉远，天色暗下去
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Crowd, Figure, Glow, Instances, Particles, propGeometry, Rig, rng, SkyDome, useChariotGeo, useEarthTex, useFlagGeo, useTreeGeo} from './kit';

const CAMS: Record<string, CamKey[]> = {
  block: [
    {t: 0, pos: [-1.2, 0.9, 4.5], look: [0, 2.2, -3], fov: 44},
    {t: 0.55, pos: [-4.5, 1.6, 2.5], look: [0, 1.6, -2], fov: 44},
    {t: 1, pos: [-9, 4.5, 6], look: [0, 1.2, -6], fov: 48},
  ],
  mountain: [
    {t: 0, pos: [3, 23.6, 20], look: [0, 23.2, 12], fov: 36},
    {t: 1, pos: [30, 30, 90], look: [0, 18, 0], fov: 46},
  ],
};
const BOYI = {robe: '#e8e4da', inner: '#6a6458', trim: '#b8a070', head: 'hair' as const, beard: '#f4f2ec'};
const SHUQI = {robe: '#b8b4aa', inner: '#5a5448', trim: '#a8905a', head: 'hair' as const, beard: '#c8c4bc'};
const WUWANG = {robe: '#1e1a22', inner: '#5a1a18', trim: '#c9a048', head: 'mian' as const, headColor: '#141016'};
const ZHOU = {robe: '#a8342a', inner: '#3a2a22', trim: '#c9a048', head: 'helmet' as const, headColor: '#6b5a3a', weapon: 'ge' as const, lod: 'low' as const};

export const Shouyang: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const mode: string = params?.mode ?? 'block';
  const ground = useEarthTex('#8a7048', false, 19, [40, 40]);
  const chariot = useChariotGeo();
  const flag = useFlagGeo('#c23a2a', '#e0b862');
  const pine = useTreeGeo('pine', 4);
  const army = useMemo(() => {
    const r = rng(5);
    const out: any[] = [];
    for (let row = 0; row < 30; row++) for (let c = 0; c < 8; c++) out.push({x: (c - 3.5) * 1.3 + (r() - 0.5) * 0.3, z: -9 - row * 1.6 + (r() - 0.5) * 0.3, ry: 0, s: 0.95 + r() * 0.1});
    return out;
  }, []);
  const ferns = useMemo(() => propGeometry([[new THREE.ConeGeometry(0.15, 0.4, 4), '#5a7a3a', [0, 0.2, 0]], [new THREE.ConeGeometry(0.12, 0.3, 4), '#6a8a40', [0.15, 0.15, 0.05]]]), []);
  const mountainGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(60, 28, 9, 6);
    const p = g.attributes.position;
    const r = rng(3);
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 13.9) p.setXYZ(i, p.getX(i) * (0.92 + r() * 0.16), p.getY(i) + (r() - 0.5) * 1.6, p.getZ(i) * (0.92 + r() * 0.16));
    g.computeVertexNormals();
    return g;
  }, []);

  const pines = useMemo(() => {
    const r = rng(9);
    return Array.from({length: 40}, () => {
      const a = r() * Math.PI * 2, d = 8 + r() * 40;
      return {x: Math.cos(a) * d, z: Math.sin(a) * d, y: 28 * (1 - d / 60) - 1, s: 1 + r() * 0.8};
    });
  }, []);

  if (mode === 'mountain') {
    const dusk = clamp01(t / 0.9) * 0.75;
    const top = [0, 22.4, 12]; // on the slope: cone height 28, radius 60 → y = 28·(1 − 12/60)
    return (
      <AbsoluteFill style={{background: '#0a0c18'}}>
        <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 40, near: 0.1, far: 900}} gl={{antialias: true}}>
          <fog attach="fog" args={[dusk > 0.5 ? '#141830' : '#8a6a6a', 40, 260]} />
          <Rig cam={params?._cam} sf={f0} sd={d0} keys={CAMS.mountain} t={t} f={f} />
          <SkyDome top={dusk > 0.5 ? '#05070f' : '#24305a'} horizon={dusk > 0.6 ? '#2a2236' : '#d88a5a'} warm="#ff9a5a" warmDir={[1, 0, 0.2]} />
          <Glow pos={[300, 20 - dusk * 30, 60]} size={140} color="#ff9a5a" opacity={0.8 * (1 - dusk)} />
          <hemisphereLight args={['#8a90c0', '#2a2018', 0.9 - dusk * 0.45]} />
          <directionalLight position={[120, 30 - dusk * 30, 40]} color="#ffa070" intensity={1.6 * (1 - dusk) + 0.1} />
          <ambientLight intensity={0.22} />
          <Glow pos={[top[0], top[1] + 1, top[2]]} size={3} color="#ffd8a0" opacity={0.25 + dusk * 0.3} />
          <mesh geometry={mountainGeo} position={[0, 14, 0]}>
            <meshStandardMaterial color="#5a5048" flatShading roughness={1} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[900, 900]} />
            <meshStandardMaterial map={ground} color="#7a6a58" roughness={1} />
          </mesh>
          <Instances geo={pine} items={pines} />
          <Instances geo={pine} items={[{x: top[0] - 2, y: top[1] - 0.5, z: top[2] - 1.5, s: 1.3}]} />
          <Instances geo={ferns} items={Array.from({length: 30}, (_, i) => ({x: top[0] + Math.cos(i) * (1 + (i % 5) * 0.5), y: top[1], z: top[2] + Math.sin(i * 1.3) * (1 + (i % 4) * 0.4), ry: i}))} />
          {/* the two brothers, seated (squashed) under the pine */}
          <Crowd look={BOYI} items={[{x: top[0] - 0.6, y: top[1], z: top[2] + 0.3, ry: 0.4, sy: 0.6, s: 1}]} />
          <Crowd look={SHUQI} items={[{x: top[0] + 0.6, y: top[1], z: top[2] + 0.4, ry: -0.3, sy: 0.6, s: 0.95}]} />
          <Particles f={f} n={300} box={[-40, 5, -20, 40, 40, 60]} vel={[0.02, -0.002, 0]} color="#c8c0b0" size={0.15} opacity={0.4} />
        </ThreeCanvas>
      </AbsoluteFill>
    );
  }

  // block
  const stop = clamp01(t / 0.25);
  const cz = -3 + (1 - stop) * -6;
  const rearHorse = Math.sin(clamp01((t - 0.2) / 0.15) * Math.PI) * 0.25;
  return (
    <AbsoluteFill style={{background: '#9ab0c8'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 44, near: 0.05, far: 600}} gl={{antialias: true}}>
        <fog attach="fog" args={['#c8b8a0', 20, 140]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={CAMS.block} t={t} f={f} />
        <SkyDome top="#5a7ab0" horizon="#e8d0a8" warm="#ffd0a0" warmDir={[-1, 0.1, 0]} />
        <hemisphereLight args={['#d0d8f0', '#6a5030', 0.85]} />
        <directionalLight position={[-30, 25, 10]} intensity={1.8} color="#fff0d8" />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[400, 400]} />
          <meshStandardMaterial map={ground} roughness={1} color="#d8c090" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, -40]}>
          <planeGeometry args={[6, 100]} />
          <meshStandardMaterial color="#b8986a" roughness={1} />
        </mesh>
        <group position={[0, 0, cz]} rotation={[rearHorse * -0.3, 0, 0]}>
          <Instances geo={chariot} items={[{x: 0, z: 0, ry: 0}]} />
          <Figure look={WUWANG} position={[0.1, 1.32, -0.1]} scale={0.95} />
        </group>
        <Crowd look={ZHOU} items={army.map((a) => ({...a, z: a.z + cz + 3}))} vary={0.25} />
        <Instances geo={flag} items={Array.from({length: 10}, (_, i) => ({x: (i % 2 ? 6 : -6), z: -10 - i * 4 + cz + 3, ry: Math.sin(f * 0.07 + i) * 0.3}))} />
        {/* the two old men, kneeling in front of the horses; 伯夷 reaches for the bridle */}
        <Crowd look={BOYI} items={[{x: -0.5, z: cz + 4.6, ry: Math.PI, sy: 0.62, lean: 0.15, s: 1}]} />
        <Crowd look={SHUQI} items={[{x: 0.7, z: cz + 4.9, ry: Math.PI, sy: 0.62, lean: 0.3, s: 0.97}]} />
        <mesh position={[-0.35, 1.1, cz + 3.9]} rotation={[0.6, 0, 0]}>
          <boxGeometry args={[0.02, 0.02, 1.2]} />
          <meshBasicMaterial color="#3a2616" />
        </mesh>
        <Particles f={f} n={400} box={[-8, 0.2, -40, 8, 3, 6]} vel={[0.01, 0.005, 0.02]} color="#d8b888" size={0.25} opacity={0.4} />
        <Glow pos={[-200, 40, 0]} size={80} color="#fff0d0" opacity={0.6} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
