/**
 * 3D 场景「孟津」：黄河南岸的渡口。
 *
 * params.mode：
 *   gather   八百诸侯不约而同：一队队人马、各色旗帜从四面八方的地平线汇向河边的周营（高空盘旋俯瞰）
 *   withdraw 从高台上武王身后看去，旗海铺满河岸；withdrawAt 之后各队掉头散去（“再等等”）
 *   crossing 黎明渡河：几十条船过黄河，武王的船在镜头前；whiteFishAt 一条白鱼跃出水面落进船里
 *   victory  牧野之后的夜里：营火、欢庆的人群、满营赤旗（配倒计时）
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Crowd, Figure, Glow, Instances, Particles, propGeometry, Rig, rng, Ripple, SkyDome, StaticPoints, useBoatGeo, useEarthTex, useFlagGeo, Water} from './kit';

const CAMS: Record<string, CamKey[]> = {
  gather: [
    {t: 0, pos: [0, 90, 150], look: [0, 0, 10], fov: 50},
    {t: 0.6, pos: [90, 70, 90], look: [0, 0, 10], fov: 48},
    {t: 1, pos: [60, 28, 50], look: [0, 2, 8], fov: 46},
  ],
  withdraw: [
    {t: 0, pos: [0, 7.5, -4], look: [0, 3, 40], fov: 50},
    {t: 0.5, pos: [0, 8, -6], look: [0, 2, 40], fov: 52},
    {t: 1, pos: [0, 16, -14], look: [0, 0, 50], fov: 56},
  ],
  crossing: [
    {t: 0, pos: [-10, 2.2, 8], look: [0, 1.5, 0], fov: 44},
    {t: 0.45, pos: [-5, 1.6, 6], look: [0, 1.8, 0], fov: 42},
    {t: 0.62, pos: [-3.5, 1.4, 4.5], look: [0.6, 1.2, 0], fov: 40},
    {t: 1, pos: [-6, 3.5, 9], look: [0, 1, 0], fov: 46},
  ],
  victory: [
    {t: 0, pos: [0, 4, 22], look: [0, 1.5, 0], fov: 44},
    {t: 1, pos: [0, 34, 60], look: [0, 0, -4], fov: 50},
  ],
};

const COLORS = ['#c23a2a', '#d8a030', '#3a6a9a', '#4a8a4a', '#8a4a9a', '#d86a2a', '#e8e0d0', '#2a2a2a'];
const LORD = (i: number) => ({robe: COLORS[i % COLORS.length], inner: '#2a2220', trim: '#c9a048', head: 'helmet' as const, headColor: '#5a4a3a', weapon: 'ge' as const, lod: 'low' as const});
const WUWANG = {robe: '#1e1a22', inner: '#5a1a18', trim: '#c9a048', head: 'mian' as const, headColor: '#141016'};

export const Mengjin: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const mode: string = params?.mode ?? 'gather';
  const night = mode === 'victory';
  const dawn = mode === 'crossing';
  const ground = useEarthTex('#9a7a4a', false, 13, [50, 50]);
  const boat = useBoatGeo();
  const flags = COLORS.map((c) => useFlagGeo(c, '#e0c070', 4.2)); // eslint-disable-line react-hooks/rules-of-hooks
  const tent = useMemo(() => propGeometry([[new THREE.ConeGeometry(1.6, 2.2, 4), '#b8a888', [0, 1.1, 0], [0, Math.PI / 4, 0]]]), []);
  const altar = useMemo(() => propGeometry([[new THREE.BoxGeometry(8, 1.2, 8), '#6a5038', [0, 0.6, 0]], [new THREE.BoxGeometry(5.6, 1.2, 5.6), '#5a4230', [0, 1.8, 0]], [new THREE.BoxGeometry(3.5, 1.2, 3.5), '#4e3a2a', [0, 3, 0]]]), []);
  const jit = useMemo(() => {
    const r = rng(params?.seed ?? 5);
    return Array.from({length: 3000}, () => [r(), r(), r(), r()]);
  }, []);

  // the army groups: N columns, each a block of soldiers + a banner, converging from the horizon to rings round the camp
  const N = draft ? 40 : 160;
  const groups = Array.from({length: N}, (_, i) => {
    const j = jit[i];
    const ang = (i / N) * Math.PI * 1.15 - Math.PI * 0.075 + (j[0] - 0.5) * 0.05; // the southern half-circle (river is to the north, z < 0)
    const rEnd = 14 + (i % 5) * 6 + j[1] * 3;
    const rStart = 150 + j[2] * 60;
    let k = 1;
    if (mode === 'gather') k = clamp01((t - j[3] * 0.25) / 0.7);
    let r0 = rStart + (rEnd - rStart) * (1 - Math.pow(1 - k, 2));
    let face = ang + Math.PI; // facing the camp
    if (mode === 'withdraw') {
      const w = clamp01((t - (params?.withdrawAt ?? 0.4) - j[3] * 0.15) / 0.5);
      r0 = rEnd + w * w * 70;
      if (w > 0) face = ang; // turned round
    }
    return {x: Math.cos(ang) * r0, z: Math.sin(ang) * r0 + 6, face, color: i % COLORS.length, moving: mode === 'gather' ? k < 1 : false};
  });
  const soldiers: any[][] = COLORS.map(() => []);
  const flagItems: any[][] = COLORS.map(() => []);
  const dust: number[] = [];
  groups.forEach((g, i) => {
    const per = draft ? 4 : 12;
    for (let s = 0; s < per; s++) {
      const j = jit[400 + i * 12 + s];
      const lx = (s % 4) - 1.5, lz = Math.floor(s / 4) - 1;
      const c = Math.cos(g.face), sn = Math.sin(g.face);
      soldiers[g.color].push({x: g.x + lx * 0.9 * -sn + lz * 0.9 * c + (j[0] - 0.5) * 0.3, z: g.z + lx * 0.9 * c + lz * 0.9 * sn, ry: -g.face + Math.PI / 2, y: g.moving ? Math.abs(Math.sin(f * 0.3 + s)) * 0.08 : 0, s: 0.95 + j[1] * 0.1});
    }
    flagItems[g.color].push({x: g.x, z: g.z, ry: -g.face + Math.PI / 2 + Math.sin(f * 0.07 + i) * 0.3});
    if (g.moving) for (let k = 0; k < 4; k++) dust.push(g.x - Math.cos(g.face) * (2 + k * 1.2), 0.5 + k * 0.3, g.z - Math.sin(g.face) * (2 + k * 1.2));
  });
  const camp = useMemo(() => {
    const r = rng(9);
    return Array.from({length: 70}, (_, i) => {
      const a = r() * Math.PI, d = 9 + r() * 30;
      return {x: Math.cos(a) * d * 1.3, z: Math.sin(a) * d + 6, ry: r()};
    });
  }, []);

  // crossing: boats, the white fish
  const boats = useMemo(() => {
    const r = rng(21);
    return Array.from({length: 34}, () => ({x: -60 + r() * 120, z: -8 - r() * 70, ry: Math.PI / 2 + (r() - 0.5) * 0.2, bob: r() * 6}));
  }, []);
  const fishAt = params?.whiteFishAt ?? 0.42;
  const fp = clamp01((t - fishAt) / 0.18);
  const fish = [3.5 - fp * 3.4, 0.1 + Math.sin(fp * Math.PI) * 2.6 + (fp >= 1 ? 0.6 : 0), 1.6 - fp * 1.6];
  // victory: campfires
  const fires = useMemo(() => {
    const r = rng(4);
    return Array.from({length: 26}, () => ({x: -40 + r() * 80, z: -30 + r() * 50}));
  }, []);
  const revellers = useMemo(() => {
    const r = rng(6);
    return fires.flatMap((fi) => Array.from({length: 7}, (_, k) => {
      const a = (k / 7) * Math.PI * 2 + r();
      return {x: fi.x + Math.cos(a) * 2.2, z: fi.z + Math.sin(a) * 2.2, ry: -a - Math.PI / 2, ph: r() * 6};
    }));
  }, [fires]);

  const stars = useMemo(() => {
    const r = rng(2);
    return Array.from({length: 1500}, () => [(r() - 0.5) * 700, 60 + r() * 240, -200 - r() * 200]).flat();
  }, []);
  const sky = night ? {top: '#04060f', horizon: '#1a1a34', warm: '#3a2a3a'} : dawn ? {top: '#1a2a5a', horizon: '#e8a070', warm: '#ffb070'} : {top: '#3a5a9a', horizon: '#d8c8a8', warm: '#f0d0a0'};
  return (
    <AbsoluteFill style={{background: '#101420'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 48, near: 0.1, far: 900}} gl={{antialias: true}}>
        <fog attach="fog" args={[night ? '#0a0c18' : dawn ? '#a08080' : '#b8a890', night ? 30 : 60, night ? 160 : 420]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={CAMS[mode] ?? CAMS.gather} t={t} f={f} />
        <SkyDome top={sky.top} horizon={sky.horizon} warm={sky.warm} warmDir={[1, 0.05, -0.3]} />
        <hemisphereLight args={[night ? '#2a3060' : '#c0c8f0', '#4a3a28', night ? 0.25 : 0.8]} />
        <directionalLight position={[80, dawn ? 12 : 60, -40]} color={dawn ? '#ffb070' : '#fff0d8'} intensity={night ? 0.05 : 1.8} />
        <ambientLight intensity={night ? 0.06 : 0.25} />
        {dawn && <Glow pos={[300, 18, -160]} size={160} color="#ffa060" opacity={0.85} />}
        {/* ground (south bank) and the Yellow River (north, z < 0) */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 200]}>
          <planeGeometry args={[1200, 400]} />
          <meshStandardMaterial map={ground} color={night ? '#6a5a4a' : '#d0b890'} roughness={1} />
        </mesh>
        <Water y={-0.1} size={[1200, 300]} pos={[0, -150]} color={night ? '#1a2030' : '#8a6a44'} opacity={0.95} />
        {mode !== 'crossing' && (
          <group>
            <Instances geo={altar} items={[{x: 0, z: 2}]} />
            <Instances geo={tent} items={camp} />
            {mode === 'withdraw' && <Figure look={WUWANG} position={[0, 3.6, 0.6]} scale={1.2} />}
            {COLORS.map((_, c) => soldiers[c].length > 0 && <Crowd key={c} look={LORD(c)} items={soldiers[c]} vary={0.2} />)}
            {COLORS.map((_, c) => flagItems[c].length > 0 && <Instances key={'f' + c} geo={flags[c]} items={flagItems[c]} />)}
            {dust.length > 0 && <StaticPoints positions={dust} color="#c8a478" size={3} opacity={0.3} additive={false} />}
          </group>
        )}
        {mode === 'crossing' && (
          <group>
            <Instances geo={boat} items={boats.map((b) => ({...b, y: Math.sin(f * 0.08 + b.bob) * 0.08, rz: Math.sin(f * 0.06 + b.bob) * 0.03}))} />
            {/* 武王's boat right in front of the camera */}
            <group position={[0, Math.sin(f * 0.08) * 0.06, 0]} rotation={[0, 0, Math.sin(f * 0.06) * 0.03]}>
              <Instances geo={boat} items={[{x: 0, z: 0, s: 1.1}]} />
              <Figure look={WUWANG} position={[1, 0.7, 0.2]} rotation={[0, -Math.PI / 2 + 0.4, 0]} />
            </group>
            {t >= fishAt - 0.02 && ( // whiteFishAt > 1 = no fish in this shot
              <mesh position={fish as any} rotation={[0, 0.6, (fp - 0.5) * 2.4]}>
                <sphereGeometry args={[0.22, 8, 6]} />
                <meshStandardMaterial color="#f4f2ec" emissive="#e8e4ff" emissiveIntensity={0.35} roughness={0.3} />
              </mesh>
            )}
            {t > fishAt - 0.05 && <Glow pos={fish} size={1.6} color="#e8f0ff" opacity={0.7} />}
            <Ripple pos={[3.5, 0.0, 1.6]} phase={clamp01((t - fishAt) / 0.25)} size={3} />
            {fp > 0 && fp < 0.25 && <Particles f={f} n={80} box={[3, 0, 1.2, 4, 1.4, 2]} vel={[0, 0.03, 0]} color="#e8f0ff" size={0.12} opacity={0.8} />}
            <Particles f={f} n={300} box={[-30, 0.05, -40, 30, 0.2, 10]} vel={[0.01, 0, 0]} color="#ffe0b0" size={0.25} opacity={0.4} additive />
          </group>
        )}
        {night && (
          <group>
            {fires.map((fi, i) => (
              <group key={i}>
                <Glow pos={[fi.x, 1, fi.z]} size={4 + Math.sin(f * 0.4 + i) * 0.6} color="#ff8a30" opacity={0.95} />
                {i % 4 === 0 && <pointLight position={[fi.x, 2, fi.z]} intensity={30} distance={16} color="#ff8a40" />}
              </group>
            ))}
            <Crowd look={LORD(0)} items={revellers.map((p) => ({...p, y: Math.max(0, Math.sin(f * 0.35 + p.ph)) * 0.3}))} vary={0.25} />
            <Instances geo={flags[0]} items={fires.map((fi, i) => ({x: fi.x + 3, z: fi.z - 2, ry: Math.sin(f * 0.05 + i) * 0.3}))} />
            <Particles f={f} n={700} box={[-45, 0.5, -35, 45, 20, 25]} vel={[0.005, 0.06, 0]} color="#ffa050" size={0.2} opacity={0.9} additive />
            <StaticPoints positions={stars} color="#ffffff" size={1.1} opacity={0.8} fog={false} />
          </group>
        )}
        {!night && <Particles f={f} n={600} box={[-80, 0.3, -20, 80, 12, 80]} vel={[0.03, 0.01, 0]} color="#e0c090" size={0.3} opacity={0.45} />}
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
