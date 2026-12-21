/**
 * 3D 场景「渭水垂钓」：黄昏的渭水岸边，老柳、芦苇、远山。姜太公站在河边石头上，竹竿伸向水面，
 * 线头挂着一根发光的直钩，不挂饵；鱼群从钩边游过，看都不看一眼。
 *
 * params.mode：
 *   fish   （默认）远景推到直钩特写
 *   arrive 越过太公的肩膀：一辆插赤旗的战车沿河岸驶来停下（“上钩的不是鱼，是周文王”）
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Cutout, Figure, Glow, Instances, Particles, propGeometry, Rig, rng, Ripple, SkyDome, useChariotGeo, useEarthTex, useTreeGeo, Water} from './kit';

const CAMS: Record<string, CamKey[]> = {
  fish: [
    {t: 0, pos: [14, 6, 16], look: [0, 1.5, -2], fov: 44},
    {t: 0.45, pos: [6, 3.2, 6], look: [-1, 1.4, -3], fov: 40},
    {t: 1, pos: [0.5, 1.8, -0.8], look: [-1.2, 0.3, -4.8], fov: 34}, // over his shoulder, down at the straight hook
  ],
  arrive: [
    {t: 0, pos: [-1.6, 2.6, 2.4], look: [6, 1.4, 4], fov: 42},
    {t: 0.6, pos: [-2.4, 2.4, 3.2], look: [7, 1.2, 4], fov: 40},
    {t: 1, pos: [-4.5, 3.2, 6.5], look: [5, 1.2, 2], fov: 44},
  ],
};

const TAIGONG = {robe: '#d8d0bc', inner: '#5a5046', trim: '#b89a50', head: 'hair' as const, beard: '#f2efe8'};
const WENWANG = {robe: '#9a2a24', inner: '#2a1a18', trim: '#d9b25c', head: 'mian' as const, headColor: '#1a1418', beard: '#2a2420'};

export const Weishui: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const mode: string = params?.mode ?? 'fish';
  const bank = useEarthTex('#6a5a3a', false, 4, [30, 30]);
  const willow = useTreeGeo('willow', 3);
  const tree = useTreeGeo('tree', 8);
  const chariot = useChariotGeo();
  const reed = useMemo(() => propGeometry([[new THREE.ConeGeometry(0.05, 1.6, 3), '#8a8a4a', [0, 0.8, 0]], [new THREE.ConeGeometry(0.05, 1.3, 3), '#9a9455', [0.12, 0.65, 0.05], [0, 0, 0.15]], [new THREE.CylinderGeometry(0.06, 0.06, 0.3, 4), '#6a4a2a', [0, 1.65, 0]]]), []);
  const mountain = useMemo(() => propGeometry([[new THREE.ConeGeometry(30, 22, 6), '#3a4660', [0, 11, 0]], [new THREE.ConeGeometry(22, 16, 5), '#4a5470', [26, 8, 6]], [new THREE.ConeGeometry(26, 19, 6), '#344058', [-30, 9.5, 4]]]), []);
  const rock = useMemo(() => propGeometry([[new THREE.DodecahedronGeometry(0.9, 0), '#6c6658', [0, 0.35, 0], [0.3, 0.4, 0], [1.4, 0.7, 1.1]]]), []);
  const fishGeo = useMemo(() => propGeometry([[new THREE.SphereGeometry(0.18, 6, 4), '#c88a4a', [0, 0, 0], [0, 0, 0], [2.2, 0.7, 0.9]], [new THREE.ConeGeometry(0.14, 0.3, 3), '#b07a40', [-0.5, 0, 0], [0, 0, Math.PI / 2]]]), []);

  const reeds = useMemo(() => {
    const r = rng(11);
    return Array.from({length: draft ? 60 : 420}, () => {
      const x = -30 + r() * 60;
      return {x, z: -1.5 - r() * 2.2 + Math.sin(x * 0.3) * 0.6, ry: r() * 6, s: 0.7 + r() * 0.8};
    }).filter((p) => p.x < -7 || p.x > 5); // keep the camera path (round the rock) clear
  }, [draft]);
  // the hook: tip of the rod over the water
  const tip = [-1.15, 1.9, -4.6];
  const hook = [-1.15, 0.05, -4.6];
  // fish swimming past the hook, ignoring it
  const fish = Array.from({length: 7}, (_, i) => {
    const ph = (f * 0.012 + i / 7) % 1;
    const a = ph * Math.PI * 2;
    return {x: hook[0] + Math.cos(a) * (1.2 + (i % 3) * 0.5), y: -0.25 - (i % 2) * 0.15, z: hook[2] + Math.sin(a) * (0.8 + (i % 2) * 0.4), ry: -a - Math.PI / 2, s: 0.9 + (i % 3) * 0.2};
  });
  const drive = mode === 'arrive' ? clamp01(t / 0.6) : 0;
  const ease = 1 - Math.pow(1 - drive, 2.2);
  const chX = 26 - ease * 18;
  const dusk = mode === 'arrive' ? 0.9 : 1;

  return (
    <AbsoluteFill style={{background: '#20243c'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 44, near: 0.05, far: 600}} gl={{antialias: true}}>
        <fog attach="fog" args={['#6a5a6a', 30, 160]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={CAMS[mode] ?? CAMS.fish} t={t} f={f} />
        <SkyDome top="#1c2a5a" horizon="#c88a6a" warm="#ffb070" warmDir={[-1, 0.05, -0.6]} />
        <Glow pos={[-140, 12, -120]} size={90} color="#ffb070" opacity={0.9 * dusk} />
        <Glow pos={[-140, 12, -120]} size={26} color="#fff0d0" opacity={0.9} />
        <hemisphereLight args={['#a0a8e0', '#4a3a28', 0.75]} />
        <directionalLight position={[-60, 22, -50]} color="#ffb47a" intensity={2.1 * dusk} />
        <ambientLight intensity={0.4} />
        {/* bank (z > -2) and the river beyond */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 40]}>
          <planeGeometry args={[400, 84]} />
          <meshStandardMaterial map={bank} color="#b8a070" roughness={1} />
        </mesh>
        <Water y={-0.05} size={[400, 300]} pos={[0, -150]} color="#3a5a7a" />
        <Instances geo={mountain} items={[{x: -40, z: -150}, {x: 60, z: -170, s: 1.2}, {x: 130, z: -140, s: 0.8}]} />
        <Instances geo={willow} items={[{x: -5.5, z: -0.6, s: 1.3}, {x: -14, z: 2.5, s: 1.1, ry: 2}]} />
        <Instances geo={tree} items={[{x: 16, z: 9, s: 1.2}, {x: 24, z: 13, ry: 1}, {x: -18, z: 8, s: 1.3}]} />
        <Instances geo={reed} items={reeds.map((p) => ({...p, rz: Math.sin(f * 0.05 + p.x) * 0.06}))} />
        <Instances geo={rock} items={[{x: -0.8, z: -2.4}]} />
        {/* 太公 on the rock, facing the river (-z) */}
        <Cutout cast={params?.cast} id="jiang-taigong" view={params?.taigongView} pos={[-0.8, 0.62, -2.3]} h={1.85} tint={mode === 'arrive' ? '#e8c8b0' : '#f0d8c0'}
          fallback={<Figure look={TAIGONG} position={[-0.8, 0.62, -2.3]} rotation={[0, Math.PI, 0]} />} />
        {/* rod and line */}
        <mesh position={[(-0.6 + tip[0]) / 2, (1.45 + tip[1]) / 2 + 0.15, (-2.6 + tip[2]) / 2]} rotation={[-0.9, 0, 0.1]}>
          <cylinderGeometry args={[0.012, 0.025, 2.9, 5]} />
          <meshStandardMaterial color="#b8944a" roughness={0.6} />
        </mesh>
        <mesh position={[tip[0], (tip[1] + hook[1]) / 2, tip[2]]}>
          <boxGeometry args={[0.006, tip[1] - hook[1], 0.006]} />
          <meshBasicMaterial color="#e8e4dc" />
        </mesh>
        {/* the straight hook, glinting */}
        <mesh position={[hook[0], hook[1] + 0.05, hook[2]]}>
          <boxGeometry args={[0.012, 0.16, 0.012]} />
          <meshStandardMaterial color="#e0c070" metalness={0.9} roughness={0.2} emissive="#7a5a20" />
        </mesh>
        <Glow pos={[hook[0], hook[1] + 0.08, hook[2]]} size={0.5 + Math.sin(f * 0.15) * 0.12} color="#ffd890" opacity={mode === 'fish' ? 0.5 + t * 0.5 : 0.4} />
        {[0, 0.33, 0.66].map((o, i) => <Ripple key={i} pos={[hook[0], 0.0, hook[2]]} phase={(f * 0.01 + o) % 1} size={1.6} />)}
        <Instances geo={fishGeo} items={fish} />
        {/* the visitor: a chariot with a red banner, coming along the bank */}
        {mode === 'arrive' && (
          <group>
            <Instances geo={chariot} items={[{x: chX, z: 4, ry: -Math.PI / 2}]} />
            <Cutout cast={params?.cast} id="zhou-wenwang" pos={[chX + 0.1, 0.62, 4]} h={1.75} tint="#f0d0b8" flip
              fallback={<Figure look={WENWANG} position={[chX + 0.1, 1.32, 4]} rotation={[0, -Math.PI / 2 - (drive >= 1 ? 0.6 : 0), 0]} scale={0.95} />} />
            {drive < 1 && <Particles f={f} n={120} box={[chX, 0.1, 2.5, chX + 6, 1.6, 5.5]} vel={[0.04, 0.01, 0]} color="#c8a478" size={0.5} opacity={0.35} />}
          </group>
        )}
        {/* evening midges and pollen */}
        <Particles f={f} n={500} box={[-20, 0.3, -12, 20, 6, 10]} vel={[0.01, 0.004, 0.006]} color="#ffe0a0" size={0.06} opacity={0.75} additive />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
