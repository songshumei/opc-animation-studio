/**
 * 3D 场景「王都夜」：西周王都宗庙前的夯土高台与大殿，庭燎（火炬）夹道，铜鼎冒烟，卫兵列队，满月当空。
 * 广场中央是一块颜色更深的方形空地，四角插木桩（处刑的暗示）。
 * 镜头：远景高处 → 越过门塾降到广场 → 贴地推向台阶、仰望大殿。
 *
 * params（可选）：keys = 自定义镜头关键帧（换机位复用同一场景），prisoner = 刑场上跪着的罪人（管叔），range = 只取全程的一段，
 *   mob = 国人暴动：举火把的平民从城门涌进广场、冲向大殿（mobAt = 开始时刻，默认 0.1）
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Crowd, StaticPoints, Figure, Glow, Instances, Particles, propGeometry, Rig, rng, SkyDome, useBronzeTex, useEarthTex} from './kit';

const DEFAULT_KEYS: CamKey[] = [
  {t: 0, pos: [-58, 46, 150], look: [0, 3, 6], fov: 48},
  {t: 0.3, pos: [-22, 22, 96], look: [0, 4, 0], fov: 46},
  {t: 0.58, pos: [-6, 7, 48], look: [0, 4.5, -4], fov: 48},
  {t: 1, pos: [0.6, 1.7, 19], look: [0, 9, -8], fov: 52},
];
const ease = (x: number) => x * x * (3 - 2 * x);
const cl = (x: number) => Math.min(1, Math.max(0, x));

const GUARD = {robe: '#5a4a3a', inner: '#2a2220', trim: '#a08850', head: 'helmet' as const, headColor: '#6b5a3a', weapon: 'ge' as const, lod: 'low' as const};

/** 庭燎: tall torch with flickering flame, glow and light. */
const Torch: React.FC<{pos: number[]; f: number; i: number; light?: boolean; lit?: number}> = ({pos, f, i, light, lit = 1}) => {
  // lit: 0 = unlit, rises through 1 (ignition burst overshoots then settles)
  const on = cl(lit);
  const burst = lit > 0 && lit < 2 ? Math.sin(cl(lit / 2) * Math.PI) * 0.9 : 0;
  const fl = (1 + Math.sin(f * 0.9 + i * 2.1) * 0.08 + Math.sin(f * 2.3 + i) * 0.05) * ease(on) * (1 + burst * 0.5);
  return (
    <group position={pos as any}>
      <mesh position={[0, 1.6, 0]}>
        <cylinderGeometry args={[0.08, 0.12, 3.2, 6]} />
        <meshStandardMaterial color="#3a2618" roughness={1} />
      </mesh>
      <mesh position={[0, 3.25, 0]}>
        <cylinderGeometry args={[0.32, 0.2, 0.25, 8]} />
        <meshStandardMaterial color="#6b5030" metalness={0.5} roughness={0.5} />
      </mesh>
      {on > 0 && <>
      <mesh position={[0, 3.75, 0]} scale={[Math.max(0.01, ease(on)), Math.max(0.01, fl), Math.max(0.01, ease(on))]}>
        <coneGeometry args={[0.28, 0.9, 7]} />
        <meshBasicMaterial color="#ffb44a" />
      </mesh>
      <mesh position={[0, 3.6, 0]} scale={[1, fl, 1]}>
        <coneGeometry args={[0.16, 0.5, 6]} />
        <meshBasicMaterial color="#fff0b0" />
      </mesh>
      <Glow pos={[0, 3.8, 0]} size={4.5 * fl + burst * 6} color="#ff9a3a" opacity={0.75} />
      {burst > 0 && <Glow pos={[0, 3.8, 0]} size={burst * 14} color="#ffd890" opacity={burst * 0.5} />}
      </>}
      {on <= 0 && <Glow pos={[0, 3.35, 0]} size={0.6} color="#ff6a2a" opacity={0.5} />}
      {light && <pointLight position={[0, 4, 0]} color="#ff9a48" intensity={40 * fl} distance={22} decay={1.6} />}
    </group>
  );
};

function useHall() {
  return useMemo(() => {
    const parts: [THREE.BufferGeometry, string, number[], number[]?, number[]?][] = [];
    // columns 7 x 2, red
    for (let i = 0; i < 7; i++)
      for (const z of [-3.2, 3.2]) parts.push([new THREE.CylinderGeometry(0.42, 0.48, 6, 8), '#9e2a20', [-12 + i * 4, 3, z]]);
    // back wall, side walls (dark wood + plaster)
    parts.push([new THREE.BoxGeometry(26, 6, 0.4), '#d8cdb8', [0, 3, -3.6]]);
    parts.push([new THREE.BoxGeometry(0.4, 6, 7), '#d8cdb8', [-13, 3, 0]]);
    parts.push([new THREE.BoxGeometry(0.4, 6, 7), '#d8cdb8', [13, 3, 0]]);
    // beam
    parts.push([new THREE.BoxGeometry(27, 0.7, 7.6), '#5a2a1c', [0, 6.3, 0]]);
    // eaves + hip roof (low-poly pyramid scaled)
    parts.push([new THREE.BoxGeometry(32, 0.35, 13), '#2a2a30', [0, 6.8, 0]]);
    parts.push([new THREE.ConeGeometry(1, 1, 4), '#33333b', [0, 9.0, 0], [0, Math.PI / 4, 0], [22.5, 4.6, 9.2]]);
    parts.push([new THREE.BoxGeometry(12, 0.5, 0.5), '#1e1e24', [0, 11.2, 0]]); // ridge
    // phoenix ornaments at ridge ends
    parts.push([new THREE.ConeGeometry(0.35, 1.3, 4), '#b08a4a', [-6, 11.9, 0], [0, 0, 0.5]]);
    parts.push([new THREE.ConeGeometry(0.35, 1.3, 4), '#b08a4a', [6, 11.9, 0], [0, 0, -0.5]]);
    // door glow panel
    parts.push([new THREE.BoxGeometry(3.4, 4.6, 0.1), '#ffcf86', [0, 2.3, -3.35]]);
    return propGeometry(parts);
  }, []);
}

function useGate() {
  return useMemo(
    () =>
      propGeometry([
        [new THREE.BoxGeometry(9, 5, 6), '#6a5644', [-7, 2.5, 0]],
        [new THREE.BoxGeometry(9, 5, 6), '#6a5644', [7, 2.5, 0]],
        [new THREE.BoxGeometry(24, 0.6, 7), '#3a2a1e', [0, 5.3, 0]],
        [new THREE.ConeGeometry(1, 1, 4), '#2e2e34', [0, 7, 0], [0, Math.PI / 4, 0], [18, 3, 6]],
        [new THREE.BoxGeometry(80, 4, 1.5), '#5a4836', [-52, 2, 0]],
        [new THREE.BoxGeometry(80, 4, 1.5), '#5a4836', [52, 2, 0]],
      ]),
    [],
  );
}

/** 廊庑: long covered corridor on each side of the courtyard (columns + low roof + back wall). */
function useCorridor() {
  return useMemo(() => {
    const parts: [THREE.BufferGeometry, string, number[], number[]?, number[]?][] = [];
    const L = 70;
    parts.push([new THREE.BoxGeometry(0.5, 3.4, L), '#cfc2aa', [-1.6, 1.7, 0]]);
    for (let z = -L / 2; z <= L / 2; z += 3.5) parts.push([new THREE.CylinderGeometry(0.16, 0.18, 3.2, 6), '#8e2a20', [1.4, 1.6, z]]);
    parts.push([new THREE.BoxGeometry(4.8, 0.4, L + 1), '#3a2a20', [0, 3.4, 0]]);
    parts.push([new THREE.BoxGeometry(5.6, 0.25, L + 2), '#2c2c34', [0, 3.75, 0], [0, 0, 0.18]]);
    return propGeometry(parts);
  }, []);
}

/** A commoner's house: rammed-earth box with a thatched hip roof. */
function useHouse() {
  return useMemo(
    () =>
      propGeometry([
        [new THREE.BoxGeometry(4, 2.4, 3), '#5e4c3a', [0, 1.2, 0]],
        [new THREE.ConeGeometry(1, 1, 4), '#3c3428', [0, 3.2, 0], [0, Math.PI / 4, 0], [3.4, 1.8, 2.6]],
        [new THREE.BoxGeometry(0.8, 1.0, 0.05), '#ffb860', [0.6, 1.1, 1.53]],
      ]),
    [],
  );
}

function useDing() {
  return useMemo(() => {
    const parts: [THREE.BufferGeometry, string, number[], number[]?, number[]?][] = [
      [new THREE.CylinderGeometry(1.1, 0.85, 1.2, 12), '#4f6250', [0, 1.6, 0]],
      [new THREE.TorusGeometry(1.1, 0.07, 6, 16), '#6f8068', [0, 2.2, 0], [Math.PI / 2, 0, 0]],
      [new THREE.TorusGeometry(0.28, 0.07, 6, 10, Math.PI), '#4f6250', [0.7, 2.4, 0], [0, 0, 0]],
      [new THREE.TorusGeometry(0.28, 0.07, 6, 10, Math.PI), '#4f6250', [-0.7, 2.4, 0], [0, 0, 0]],
    ];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      parts.push([new THREE.CylinderGeometry(0.13, 0.1, 1.1, 6), '#43554a', [Math.cos(a) * 0.65, 0.55, Math.sin(a) * 0.65]]);
    }
    return propGeometry(parts);
  }, []);
}

function useFlag() {
  return useMemo(
    () =>
      propGeometry([
        [new THREE.BoxGeometry(0.1, 9, 0.1), '#3a2a1a', [0, 4.5, 0]],
        [new THREE.BoxGeometry(0.04, 3.2, 1.3), '#b8302a', [0, 7, -0.65]],
        [new THREE.BoxGeometry(0.05, 0.15, 1.3), '#e0b862', [0, 5.5, -0.65]],
      ]),
    [],
  );
}

export const WangduNight: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const keys: CamKey[] = params?.keys ?? DEFAULT_KEYS;
  const earth = useEarthTex('#6a5644', true, 8, [6, 1]);
  const stone = useEarthTex('#4a4440', false, 9, [24, 24]);
  const bronze = useBronzeTex();
  const hall = useHall();
  const gate = useGate();
  const ding = useDing();
  const flag = useFlag();
  const guards = useMemo(() => {
    const out: any[] = [];
    const r = rng(4);
    for (let k = 0; k < 10; k++) out.push({x: -9 + k * 2, z: -2.5, ry: 0, s: 1.05, y: 0});
    return out;
  }, []);
  const flags = Array.from({length: 10}, (_, i) => ({x: (i % 2 ? 1 : -1) * (15 + Math.floor(i / 2) * 7), z: -2 - (i % 3), ry: Math.sin(f * 0.06 + i) * 0.35 + (i % 2 ? Math.PI : 0)}));
  const mountains = useMemo(() => {
    const r = rng(12);
    return Array.from({length: 22}, (_, i) => ({x: -300 + i * 28 + r() * 10, z: -260 - r() * 80, s: 30 + r() * 40}));
  }, []);
  const mtn = useMemo(() => propGeometry([[new THREE.ConeGeometry(1, 0.6, 5), '#121428', [0, 0.3, 0]]]), []);
  const corridor = useCorridor();
  const house = useHouse();
  // 庭燎 along the approach: 9 pairs from the gate inward, lit one pair after another
  const torches = Array.from({length: 18}, (_, i) => [(i % 2 ? 4 : -4), 0, 56 - Math.floor(i / 2) * 6.2]);
  const litAt = (i: number) => 0.06 + Math.floor(i / 2) * 0.055 + (i % 2) * 0.012;
  const litOf = (i: number) => (t - litAt(i)) / 0.03;
  // the commoners' town outside the palace walls: houses + lit windows
  const town = useMemo(() => {
    const r = rng(31);
    const items: any[] = [];
    const win: number[] = [];
    while (items.length < 420) {
      const x = -260 + r() * 520, z = -140 + r() * 420;
      if (Math.abs(x) < 50 && z < 75) continue; // palace precinct
      const ry = Math.round(r() * 3) * (Math.PI / 2) + (r() - 0.5) * 0.2;
      items.push({x, z, ry, s: 0.8 + r() * 0.6});
      if (r() < 0.88) win.push(x + (r() - 0.5) * 2, 1.4, z + (r() - 0.5) * 2);
    }
    return {items, win: new Float32Array(win)};
  }, []);
  const stars = useMemo(() => {
    const r = rng(77);
    const a: number[] = [];
    for (let i = 0; i < 1400; i++) {
      const th = r() * Math.PI * 2, ph = Math.acos(0.15 + r() * 0.85);
      a.push(Math.cos(th) * Math.sin(ph) * 380, Math.cos(ph) * 380, Math.sin(th) * Math.sin(ph) * 380);
    }
    return new Float32Array(a);
  }, []);
  const lanterns = useMemo(() => {
    const a: number[] = [];
    for (const x of [-38.6, 38.6]) for (let z = -2; z <= 64; z += 7) a.push(x, 3.0, z);
    for (let x = -46; x <= 46; x += 8) a.push(x, 4.6, 64); // on the outer wall
    return new Float32Array(a);
  }, []);
  // guards march in from the gate in two files, then halt and turn to face the path
  const marchers = useMemo(() => {
    const out: any[] = [];
    for (let k = 0; k < 9; k++) for (const side of [-1, 1]) out.push({side, k, post: 22 - k * 3.2});
    return out;
  }, []);
  const walking = marchers.map(({side, k, post}) => {
    const start = 66 + k * 2.6; // queued outside the gate
    const p = ease(cl((t - 0.08 - (8 - k) * 0.012) / 0.5));
    const z = start + (post - start) * p;
    const arrived = p >= 0.999;
    const turn = cl((t - 0.66 - k * 0.006) / 0.05);
    return {x: side * 5.5, z, y: arrived ? 0 : Math.abs(Math.sin(f * 0.35 + k)) * 0.08, ry: Math.PI + turn * side * Math.PI / 2, s: 1.05};
  });
  const doorGlow = 0.6 + ease(cl((t - 0.7) / 0.25)) * 1.0;

  return (
    <AbsoluteFill style={{background: '#070a18'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 45, near: 0.1, far: 900}} gl={{antialias: true}}>
        <fog attach="fog" args={['#0c1028', 140, 620]} />
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={keys} t={t} f={f} />
        <SkyDome top="#060a22" horizon="#26305e" warm="#4a3a6a" warmDir={[0.3, 0, -1]} />
        <StaticPoints positions={stars} color="#dfe6ff" size={1.6} opacity={0.85} fog={false} />
        <group position={[60, 120, -220]}>
          <mesh>
            <sphereGeometry args={[9, 24, 16]} />
            <meshBasicMaterial color="#fbf3dc" fog={false} />
          </mesh>
          <Glow pos={[0, 0, 0]} size={90} color="#8aa4ff" opacity={0.55} />
        </group>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} position={[20 + i * 30 + ((f * 0.08) % 30), 105 - i * 6, -200 + i * 6]}>
            <planeGeometry args={[70, 4]} />
            <meshBasicMaterial color="#8ea0d8" transparent opacity={0.22} fog={false} />
          </mesh>
        ))}
        <ambientLight color="#3a4680" intensity={1.15} />
        <directionalLight position={[60, 120, -220]} color="#9fb2ff" intensity={2.1} />
        <directionalLight position={[-40, 60, 120]} color="#5a6ab0" intensity={0.5} />
        <hemisphereLight args={['#4a5aa0', '#2a1a10', 0.35]} />
        {/* ground: courtyard */}
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[700, 700]} />
          <meshStandardMaterial map={stone} color="#8a8090" roughness={1} />
        </mesh>
        {/* execution square + stakes */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 30]}>
          <planeGeometry args={[6, 6]} />
          <meshStandardMaterial color="#1e1a1a" roughness={1} />
        </mesh>
        {[[-3, 27], [3, 27], [-3, 33], [3, 33]].map(([x, z], i) => (
          <mesh key={i} position={[x, 0.5, z]}>
            <cylinderGeometry args={[0.09, 0.11, 1, 5]} />
            <meshStandardMaterial color="#3a2a1c" />
          </mesh>
        ))}
        {/* rammed-earth platform + stairs */}
        <mesh position={[0, 2, -6]}>
          <boxGeometry args={[34, 4, 16]} />
          <meshStandardMaterial map={earth} color="#c0a888" roughness={1} />
        </mesh>
        {Array.from({length: 8}, (_, k) => (
          <mesh key={k} position={[0, 0.25 + k * 0.5, 4.2 - k * 0.55]}>
            <boxGeometry args={[7, 0.5, 0.6]} />
            <meshStandardMaterial map={earth} color="#b09878" roughness={1} />
          </mesh>
        ))}
        <group position={[0, 4, -7]}>
          <Instances geo={hall} items={[{x: 0, z: 0}]} />
          <pointLight position={[0, 2.5, -1.5]} color="#ffb060" intensity={30 * doorGlow} distance={16} decay={1.5} />
          <Glow pos={[0, 2.3, -3.1]} size={7 * doorGlow} color="#ffb060" opacity={0.6} />
        </group>
        {/* bronze ding with smoke */}
        <group position={[0, 0, 9.5]}>
          <Instances geo={ding} items={[{x: 0, z: 0, s: 1.1}]} metalness={0.4} roughness={0.55} />
        </group>
        <Particles f={f} n={180} box={[-0.8, 2.6, 8.7, 0.8, 9, 10.3]} vel={[0.004, 0.035, 0]} color="#8a8a9a" size={0.5} opacity={0.25} seed={3} />
        {torches.map((p, i) => (
          <Torch key={i} pos={p} f={f} i={i} lit={litOf(i)} light={i >= 10 && i < 14 && litOf(i) > 0} />
        ))}
        {/* 廊庑 both sides, hanging lanterns, side halls (配殿) */}
        <Instances geo={corridor} items={[{x: -40, z: 30}, {x: 40, z: 30, ry: Math.PI}]} />
        <StaticPoints positions={lanterns} color="#ffaa50" size={2.2} opacity={0.9} />
        <Instances geo={hall} items={[{x: -27, z: 14, ry: Math.PI / 2, s: 0.42}, {x: 27, z: 14, ry: -Math.PI / 2, s: 0.42}]} />
        <Glow pos={[-25.6, 1.2, 14]} size={4} color="#ffb060" opacity={0.5} />
        <Glow pos={[25.6, 1.2, 14]} size={4} color="#ffb060" opacity={0.5} />
        {/* the town */}
        <Instances geo={house} items={draft ? town.items.slice(0, 80) : town.items} />
        <StaticPoints positions={town.win} color="#ffa850" size={5.5} opacity={0.9} />
        <Crowd look={{...GUARD, lod: undefined}} items={walking} vary={0.2} />
        <Particles f={f} n={420} box={[-6, 3.5, 4, 6, 14, 58]} vel={[0.004, 0.06, 0]} color="#ffb050" size={0.09} opacity={0.9} additive seed={8} />
        <Instances geo={flag} items={flags} />
        <Crowd look={GUARD} items={guards} />
        {/* params.prisoner: 管叔 kneeling in the execution square in a plain robe, two guards with ge beside him */}
        {params?.prisoner && (
          <>
            <Figure look={{robe: '#efe8d8', inner: '#a8a090', trim: '#6a6458', head: 'hair'}} position={[0, -0.42, 30]} rotation={[0.42, Math.PI, 0]} scale={1.25} />
            <pointLight position={[0, 5, 33]} color="#ffb070" intensity={60} distance={14} decay={1.5} />
            <Torch pos={[-3, 0, 27]} f={f} i={21} />
            <Torch pos={[3, 0, 27]} f={f} i={22} />
            <Figure look={{...GUARD, lod: undefined}} position={[-1.6, 0, 31]} rotation={[0, Math.PI - 0.4, 0]} scale={1.08} />
            <Figure look={{...GUARD, lod: undefined}} position={[1.6, 0, 31]} rotation={[0, Math.PI + 0.4, 0]} scale={1.08} />
          </>
        )}
        {/* params.mob: 国人 with torches pouring in through the gate and up the square */}
        {params?.mob && (() => {
          const k = clamp01((t - (params.mobAt ?? 0.1)) / 0.7);
          const n = draft ? 60 : 260;
          const items = Array.from({length: n}, (_, i) => {
            const lane = ((i * 37) % 23) / 22 - 0.5, d = (i / n) * 46;
            const z = 64 - Math.max(0, k * 58 - d);
            return {x: lane * (z > 56 ? 5 : 16) + Math.sin(i * 1.7) * 0.6, z, ry: Math.PI + Math.sin(f * 0.1 + i) * 0.2, lean: 0.25};
          }).filter((m) => m.z < 63.5);
          return (
            <>
              <Crowd look={{robe: '#6a5a48', inner: '#3a3028', trim: '#4a4038', head: 'hair', lod: 'low'}} items={items} vary={0.35} />
              {items.filter((_, i) => i % 6 === 0).map((m, i) => <Glow key={'mt' + i} pos={[m.x + 0.3, 2.3, m.z]} size={1.6 + Math.sin(f * 0.4 + i) * 0.3} color="#ffa040" opacity={0.9} />)}
              <pointLight position={[0, 6, 64 - k * 40]} intensity={120 * k} distance={40} color="#ff8a30" />
            </>
          );
        })()}
        {/* the figure on the platform edge, back to camera */}
        <Figure look={{robe: '#b9372a', inner: '#2b1f2a', trim: '#d8b25a', head: 'mian'}} position={[3.2, 4, 1.2]} rotation={[0, Math.PI + 0.3, 0]} scale={1.15} />
        <group position={[0, 0, 62]}>
          <Instances geo={gate} items={[{x: 0, z: 0}]} />
          <Torch pos={[-3.5, 5.6, 3.2]} f={f} i={9} />
          <Torch pos={[3.5, 5.6, 3.2]} f={f} i={10} />
        </group>
        <Instances geo={mtn} items={mountains.map((m) => ({x: m.x, z: m.z, s: m.s}))} />
        <Particles f={f} n={900} box={[-40, 0.2, -20, 40, 25, 70]} vel={[0.01, -0.004, 0.003]} color="#c8c0d8" size={0.08} opacity={0.5} seed={21} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
