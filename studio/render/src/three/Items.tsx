/**
 * Things that stand in an army3d scene besides the people (2027-01-01): params.things = [{kind, x, z, turn, s, …}], metres and degrees as for people.
 *   stove   field kitchens with a fire: n = 30, cols = 6, gap = 1.7; lit = [[0, 30], [3, 15]]: how many there are from that second on
 *   tree    an old bare tree; text = "…": the bark is off and this is written there, top to bottom; at = the second a light falls on it
 *   bed     a low couch with bedding (somebody lies or sits on it: y = 0.4 on the person); cover = false: no blanket
 *   cart    a covered wagon, two wheels; go = [x, z], move = seconds, at: drives off
 *   chest   open boxes full of gold: n, cols, gap
 *   tally   兵符: the two halves of a bronze tiger, in the air at y; at = the second they come together
 *   notice  a board on two posts: text, w, h
 *   desk    an office desk nobody sits at, with a name on it: text, color
 *   jars    wine jars; n
 *   water   water over the whole ground (w, d: only so wide and deep, round x, z): from, to = its height (metres), at, secs; color
 *   mound   a dike of earth: w, d, h
 *   glow    only a light (a torch somebody holds): color, y, power; go, move, at: it travels
 *   badge   a big staff badge: text, color, y; flat = true: lies on its back; at, secs, to = [x, y, z]: goes there
 * Any of them: on = 1.2, off = 3: there only between these seconds.
 */
import React, {useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {clamp01, propGeometry} from './kit';

// (parts are made anew for every merge: propGeometry moves them)
type Prt = [THREE.BufferGeometry, string, number[], number[]?, number[]?];
const SERIF = '"Noto Serif SC", "Noto Serif CJK SC", serif', WOOD = '#8a5a30', DARK = '#4a3020';
const rnd = (n: number) => { const s = Math.sin(n * 78.233 + 1.7) * 43758.5453; return s - Math.floor(s); };
const ease = (v: number) => { const k = clamp01(v); return k * k * (3 - 2 * k); };
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z), cyl = (a: number, b: number, h: number, n = 14) => new THREE.CylinderGeometry(a, b, h, n), ball = (r: number) => new THREE.SphereGeometry(r, 14, 10);

/** writing on something: one column from the top, or one row */
const inkTex = (text: string, o: {w: number; h: number; bg: string; ink: string; down?: boolean; edge?: string}) => {
  const c = document.createElement('canvas'); c.width = Math.round(o.w * 256); c.height = Math.round(o.h * 256); const g = c.getContext('2d')!, W = c.width, H = c.height, L = [...text];
  g.fillStyle = o.bg; g.fillRect(0, 0, W, H);
  if (o.edge) { g.strokeStyle = o.edge; g.lineWidth = Math.min(W, H) * 0.045; g.strokeRect(g.lineWidth, g.lineWidth, W - 2 * g.lineWidth, H - 2 * g.lineWidth); }
  const px = o.down ? Math.min(W * 0.72, (H * 0.94) / (L.length * 1.06)) : Math.min(H * 0.66, (W * 0.84) / (L.length * 1.08));
  g.fillStyle = o.ink; g.font = `900 ${px}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  L.forEach((s, i) => { const k = (i - (L.length - 1) / 2) * px * (o.down ? 1.06 : 1.08); g.fillText(s, W / 2 + (o.down ? 0 : k), H / 2 + (o.down ? k : 0)); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
const useInk = (text: string, o: Parameters<typeof inkTex>[1]) => useMemo(() => inkTex(text, o), [text, JSON.stringify(o)]);
const grid = (T: any, n: number) => { const cols = T.cols ?? Math.ceil(Math.sqrt(n * 1.6)), gap = T.gap ?? 1.7, rows = Math.ceil(n / cols); return Array.from({length: n}, (_, i) => ({x: ((i % cols) - (cols - 1) / 2 + (Math.floor(i / cols) % 2 ? 0.25 : -0.25)) * gap, z: -(Math.floor(i / cols) - (rows - 1) / 2) * gap})); };
const Solid: React.FC<{geo: THREE.BufferGeometry; metal?: number; rough?: number}> = ({geo, metal = 0, rough = 0.85}) => <mesh geometry={geo} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={rough} metalness={metal} /></mesh>;

const Stoves: React.FC<{T: any; t: number}> = ({T, t}) => {
  const n = T.n ?? 12, P = useMemo(() => grid(T, n), [n, T.cols, T.gap]), body = useRef<THREE.InstancedMesh>(null), fire = useRef<THREE.InstancedMesh>(null), smoke = useRef<THREE.InstancedMesh>(null), K = 5;
  const order = useMemo(() => { const o = P.map((_, i) => i).sort((a, b) => rnd(a) - rnd(b)), r: number[] = []; o.forEach((v, i) => { r[v] = i; }); return r; }, [P]);   // which go first
  const geo = useMemo(() => propGeometry([[cyl(0.3, 0.42, 0.42), '#a8825a', [0, 0.21, 0]], [cyl(0.315, 0.315, 0.05), '#8a6844', [0, 0.42, 0]], [box(0.26, 0.22, 0.1), '#2a1a12', [0, 0.13, 0.36]], [cyl(0.25, 0.17, 0.2), '#3a3a42', [0, 0.52, 0]], [cyl(0.27, 0.27, 0.035), '#55555f', [0, 0.62, 0]], [cyl(0.235, 0.235, 0.01), '#f0e4c4', [0, 0.632, 0]],
    [cyl(0.03, 0.03, 0.5, 7), DARK, [0.1, 0.05, 0.55], [1.4, 0.3, 0]], [cyl(0.03, 0.03, 0.5, 7), DARK, [-0.08, 0.05, 0.57], [1.4, -0.3, 0]]] as Prt[]), []);
  const flame = useMemo(() => propGeometry([[new THREE.ConeGeometry(0.11, 0.3, 8), '#ff8a2a', [0, 0.16, 0]], [new THREE.ConeGeometry(0.06, 0.2, 8), '#ffe27a', [0, 0.13, 0.03]]] as Prt[]), []);
  const size = (i: number) => { let now = n, was = n, at = -9; for (const [s, k] of (T.lit ?? []) as number[][]) if (t >= s) { was = now; now = k; at = s; } const k = clamp01((t - at) / 0.35), a = order[i] < was ? 1 : 0, b = order[i] < now ? 1 : 0; return a + (b - a) * k; };
  useLayoutEffect(() => {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3();
    P.forEach((p, i) => {
      const s = size(i), fl = 1 + 0.25 * Math.sin(t * 13 + i * 2.1) + 0.12 * Math.sin(t * 29 + i);
      body.current!.setMatrixAt(i, M.compose(v.set(p.x, 0, p.z), q.identity(), s3.setScalar(Math.max(1e-4, s))));
      fire.current!.setMatrixAt(i, M.compose(v.set(p.x, 0.03, p.z + 0.4), q.identity(), s3.set(Math.max(1e-4, s), Math.max(1e-4, s * fl), Math.max(1e-4, s))));
      for (let j = 0; j < K; j++) { const u = (t * 0.45 + j / K + rnd(i)) % 1, r = s * (0.1 + 0.34 * u); smoke.current!.setMatrixAt(i * K + j, M.compose(v.set(p.x + 0.35 * u + 0.05 * Math.sin(t * 2 + i + j), 0.7 + 1.5 * u, p.z), q.identity(), s3.setScalar(Math.max(1e-4, r)))); }
    });
    for (const m of [body, fire, smoke]) m.current!.instanceMatrix.needsUpdate = true;
  });
  return <>
    <instancedMesh ref={body} args={[geo, undefined, n]} frustumCulled={false} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={0.9} /></instancedMesh>
    <instancedMesh ref={fire} args={[flame, undefined, n]} frustumCulled={false}><meshBasicMaterial vertexColors toneMapped={false} /></instancedMesh>
    <instancedMesh ref={smoke} args={[undefined, undefined, n * K]} frustumCulled={false}><sphereGeometry args={[1, 12, 8]} /><meshBasicMaterial color="#d8d2c8" transparent opacity={0.07} depthWrite={false} /></instancedMesh>
    <pointLight position={[0, 1.2, 1]} color="#ff9a48" intensity={14} distance={14} decay={1.6} />
  </>;
};

const Tree: React.FC<{T: any; t: number}> = ({T, t}) => {
  const geo = useMemo(() => {
    const P: Prt[] = [[cyl(0.5, 0.78, 3.6, 18), '#5f4630', [0, 1.8, 0]]];
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.3; P.push([new THREE.ConeGeometry(0.24, 1.1, 7), '#553d2a', [Math.sin(a) * 0.74, 0.18, Math.cos(a) * 0.74], [Math.cos(a) * 1.15, 0, -Math.sin(a) * 1.15]]); }
    const limb = (x: number, y: number, z: number, a: number, tilt: number, len: number, r: number, deep: number) => {
      const d = new THREE.Vector3(Math.sin(a) * Math.sin(tilt), Math.cos(tilt), Math.cos(a) * Math.sin(tilt)), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d));
      P.push([cyl(r * 0.6, r, len, 9), deep ? '#614936' : '#5a422e', [x + d.x * len / 2, y + d.y * len / 2, z + d.z * len / 2], [e.x, e.y, e.z]]);
      if (deep < 3) for (let j = 0; j < 3; j++) { const k = P.length * 7 + j; limb(x + d.x * len * 0.94, y + d.y * len * 0.94, z + d.z * len * 0.94, a + (rnd(k) - 0.5) * 2.6, Math.min(1.5, tilt + (rnd(k + 3) - 0.35) * 0.8), len * (0.6 + 0.2 * rnd(k + 5)), r * 0.58, deep + 1); }
    };
    for (let i = 0; i < 5; i++) limb(0, 3.3, 0, i * 1.26 + 0.5, 0.45 + 0.35 * rnd(i), 1.5, 0.27, 0);
    return propGeometry(P);
  }, []);
  // the bark is off: a light patch bent round the trunk, with a ragged edge
  const map = useMemo(() => {
    const t0 = inkTex('', {w: 1.5, h: 2.6, bg: '#efdfb8', ink: '#1a120c'}), c = t0.image as HTMLCanvasElement, g = c.getContext('2d')!, W = c.width, H = c.height;
    const all = [...(T.text ?? '')], per = all.length > 5 ? Math.ceil(all.length / 2) : all.length, two = all.length > 5, px = Math.min((H * 0.84) / (per * 1.05), two ? W * 0.36 : W * 0.5);   // more than five: two columns, right to left
    g.fillStyle = '#1a120c'; g.font = `900 ${px}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; all.forEach((q, i) => g.fillText(q, W * (two ? (i < per ? 0.7 : 0.3) : 0.5), H / 2 + ((i % per) - (per - 1) / 2) * px * 1.05));
    g.globalAlpha = 0.22; for (let i = 0; i < 40; i++) { g.fillStyle = i % 2 ? '#c9a878' : '#fff6da'; g.fillRect(rnd(i) * W, 0, 1 + 3 * rnd(i + 1), H); } g.globalAlpha = 1;
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 90; i++) { const u = i / 90; for (const sd of [0, 1]) { g.beginPath(); g.arc(sd ? W : 0, u * H, 4 + 13 * rnd(i + sd * 50), 0, 7); g.fill(); g.beginPath(); g.arc(u * W, sd ? H : 0, 4 + 14 * rnd(i + 9 + sd * 50), 0, 7); g.fill(); } }
    t0.needsUpdate = true; return t0;
  }, [T.text]);
  const k = T.at == null ? 1 : 0.16 + 0.84 * ease((t - T.at) / 0.7);
  return <><Solid geo={geo} rough={0.95} />
    {T.text && <mesh position={[0, 1.82, 0]}><cylinderGeometry args={[0.555, 0.757, 2.6, 24, 1, true, -1.12, 2.24]} /><meshStandardMaterial map={map} emissiveMap={map} emissive="#ffffff" emissiveIntensity={0.55 * k} color={new THREE.Color(k, k, k)} transparent alphaTest={0.4} roughness={0.9} /></mesh>}</>;
};

const BED = (): Prt[] => [[box(2.3, 0.12, 1.15), '#6b4428', [0, 0.28, 0]], ...[[-1.05, -0.5], [1.05, -0.5], [-1.05, 0.5], [1.05, 0.5]].map(([x, z]) => [box(0.12, 0.26, 0.12), '#553420', [x, 0.13, z]] as Prt), [box(0.1, 0.62, 1.15), '#6b4428', [-1.16, 0.5, 0]], [box(2.16, 0.08, 1.04), '#d9c69a', [0.02, 0.37, 0]], [box(0.42, 0.13, 0.66), '#8a3a34', [-0.82, 0.46, 0]]];
const COVER = (): Prt[] => [[new THREE.CapsuleGeometry(0.3, 1.0, 6, 16), '#4f6f96', [0.42, 0.45, 0], [0, 0, Math.PI / 2], [0.62, 1, 1.55]], [box(0.16, 0.03, 0.98), '#e6d6ae', [-0.3, 0.6, 0]]];
const WHEEL = (x: number, z: number): Prt[] => [[new THREE.TorusGeometry(0.56, 0.05, 8, 26), DARK, [x, 0.6, z]], [cyl(0.09, 0.09, 0.16), DARK, [x, 0.6, z], [Math.PI / 2, 0, 0]]];
const spokes = () => { const P: Prt[] = []; for (let i = 0; i < 6; i++) P.push([box(0.045, 1.08, 0.04), WOOD, [0, 0, 0], [0, 0, (i / 6) * Math.PI]]); return P; };
const Cart: React.FC<{roll: number}> = ({roll}) => {
  const body = useMemo(() => propGeometry([[box(1.9, 0.1, 1.15), WOOD, [0, 0.82, 0]], [box(1.9, 0.4, 0.06), '#7a4f2a', [0, 1.05, 0.56]], [box(1.9, 0.4, 0.06), '#7a4f2a', [0, 1.05, -0.56]], [box(0.06, 0.4, 1.1), '#7a4f2a', [-0.93, 1.05, 0]], [cyl(0.05, 0.05, 1.5, 8), DARK, [0, 0.6, 0], [Math.PI / 2, 0, 0]],
    ...[0.42, -0.42].map((z) => [cyl(0.045, 0.045, 1.9, 8), WOOD, [1.8, 0.86, z], [0, 0, Math.PI / 2]] as Prt), ...WHEEL(0, 0.7), ...WHEEL(0, -0.7)]), []);
  const top = useMemo(() => new THREE.CylinderGeometry(0.64, 0.64, 1.86, 20, 1, true, -Math.PI / 2, Math.PI), []), sp = useMemo(() => propGeometry(spokes()), []);
  return <><Solid geo={body} /><mesh geometry={top} position={[0, 1.22, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 2]} castShadow><meshStandardMaterial color="#c9b48a" side={THREE.DoubleSide} roughness={0.95} /></mesh>
    {[0.7, -0.7].map((z) => <group key={z} position={[0, 0.6, z]} rotation={[0, 0, -roll / 0.6]}><Solid geo={sp} /></group>)}</>;
};

const Chests: React.FC<{T: any}> = ({T}) => {
  const n = T.n ?? 1, P = useMemo(() => grid(T, n), [n, T.cols, T.gap]), geo = useMemo(() => propGeometry([[box(0.86, 0.42, 0.56), '#7a3a26', [0, 0.21, 0]], [box(0.9, 0.05, 0.6), '#c9973a', [0, 0.41, 0]], [box(0.06, 0.43, 0.58), '#c9973a', [0.28, 0.21, 0]], [box(0.06, 0.43, 0.58), '#c9973a', [-0.28, 0.21, 0]], [box(0.86, 0.5, 0.06), '#8a4430', [0, 0.64, -0.36], [-0.35, 0, 0]]]), []);
  const gold = useMemo(() => propGeometry(Array.from({length: 26}, (_, i) => [cyl(0.075, 0.085, 0.05, 10), i % 3 ? '#ffc93a' : '#ffe07a', [(rnd(i) - 0.5) * 0.68, 0.44 + 0.13 * rnd(i + 4) * (1 - Math.abs(rnd(i) - 0.5) * 1.6), (rnd(i + 9) - 0.5) * 0.38], [(rnd(i + 2) - 0.5) * 1.3, 0, (rnd(i + 7) - 0.5) * 1.3]] as Prt)), []);
  return <>{P.map((p, i) => <group key={i} position={[p.x, 0, p.z]}><Solid geo={geo} /><mesh geometry={gold} castShadow><meshStandardMaterial vertexColors roughness={0.28} metalness={0.45} emissive="#8a5a00" emissiveIntensity={0.55} /></mesh></group>)}</>;
};

const Tally: React.FC<{T: any; t: number}> = ({T, t}) => {
  // one half: the tiger from its side, as thick as half of it, flat where the other half goes
  const geo = useMemo(() => { const s = new THREE.Shape(); ([[-0.5, 0.2], [-0.56, 0.3], [-0.52, 0.42], [-0.42, 0.44], [-0.38, 0.52], [-0.32, 0.45], [-0.18, 0.4], [0.1, 0.36], [0.34, 0.4], [0.46, 0.34], [0.5, 0.5], [0.62, 0.56], [0.66, 0.5], [0.57, 0.46], [0.56, 0.2], [0.58, 0.0], [0.4, 0.0], [0.38, 0.12], [0.24, 0.16], [-0.14, 0.14], [-0.18, 0.0], [-0.38, 0.0], [-0.36, 0.16]] as [number, number][]).forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return new THREE.ExtrudeGeometry(s, {depth: 0.07, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.03, bevelSegments: 3, steps: 1}); }, []);
  const k = ease((t - (T.at ?? 1) + 0.5) / 0.5), lit = t >= (T.at ?? 1) ? Math.exp(-2.2 * (t - (T.at ?? 1))) : 0, gap = (T.gap ?? 0.75) * (1 - k);
  const mark = useInk(T.text ?? '令', {w: 1, h: 1, bg: 'rgba(0,0,0,0)', ink: '#ffe9a0'});
  return <group position={[0, T.y ?? 1.5, 0]} rotation={[0, 0.16 * Math.sin(t * 0.9), 0]}>
    {[[-1, -0.085], [1, 0.015]].map(([d, z]) => <group key={d} position={[d * gap, 0.1 * Math.abs(d) * (1 - k) * Math.sin(t * 2 + d), z]}><mesh geometry={geo} castShadow><meshStandardMaterial color="#a8823c" metalness={0.55} roughness={0.36} emissive="#ffb52e" emissiveIntensity={0.22 + 1.1 * lit} /></mesh>
      {d > 0 && <mesh position={[0.06, 0.27, 0.108]}><planeGeometry args={[0.2, 0.2]} /><meshBasicMaterial map={mark} transparent /></mesh>}</group>)}
    <pointLight position={[0, 0.5, 1]} color="#ffcf6a" intensity={2 + 10 * lit} distance={6} />
  </group>;
};

const Notice: React.FC<{T: any}> = ({T}) => {
  const w = T.w ?? 2.6, h = T.h ?? 1.5, map = useInk(T.text ?? '', {w, h, bg: '#f4e6c2', ink: T.color ?? '#b3261e', edge: '#3a2a1c'});
  const geo = useMemo(() => propGeometry([[box(0.13, h + 1.25, 0.13), DARK, [-w / 2 - 0.05, (h + 1.25) / 2, 0]], [box(0.13, h + 1.25, 0.13), DARK, [w / 2 + 0.05, (h + 1.25) / 2, 0]], [box(w + 0.6, 0.14, 0.34), '#2f333c', [0, h + 1.28, 0]], [box(w + 0.06, h + 0.06, 0.05), WOOD, [0, 1.02 + h / 2, -0.02]]]), [w, h]);
  return <><Solid geo={geo} /><mesh position={[0, 1.02 + h / 2, 0.02]}><planeGeometry args={[w, h]} /><meshStandardMaterial map={map} roughness={0.95} /></mesh></>;
};
const Desk: React.FC<{T: any}> = ({T}) => {
  const map = useInk(T.text ?? '', {w: 1.5, h: 0.62, bg: T.color ?? '#2f6fb3', ink: '#fff6dc', edge: '#f2d28a'});
  const geo = useMemo(() => propGeometry([[box(1.9, 0.08, 0.8), '#7a4a2a', [0, 0.78, 0]], [box(1.8, 0.62, 0.05), '#6a3f24', [0, 0.44, 0.34]], [box(0.08, 0.76, 0.72), '#5a341e', [-0.9, 0.38, 0]], [box(0.08, 0.76, 0.72), '#5a341e', [0.9, 0.38, 0]], [box(0.52, 0.06, 0.4), '#8a5a36', [0, 0.46, -0.72]], [box(0.05, 0.45, 0.05), DARK, [-0.2, 0.22, -0.6]], [box(0.05, 0.45, 0.05), DARK, [0.2, 0.22, -0.6]], [box(0.05, 0.45, 0.05), DARK, [-0.2, 0.22, -0.86]], [box(0.05, 0.45, 0.05), DARK, [0.2, 0.22, -0.86]],
    ...[0, 1, 2].map((i) => [cyl(0.05, 0.05, 0.5, 10), i % 2 ? '#d9b98a' : '#c9a470', [0.6, 0.87 + (i === 2 ? 0.09 : 0), -0.1 + (i % 2) * 0.11 + (i === 2 ? 0.05 : 0)], [0, 0, Math.PI / 2]] as Prt)]), []);
  return <><Solid geo={geo} /><mesh position={[0, 0.45, 0.375]}><planeGeometry args={[1.5, 0.62]} /><meshStandardMaterial map={map} roughness={0.8} /></mesh></>;
};
const JAR = (): Prt[] => [[new THREE.SphereGeometry(0.24, 16, 12), '#7a4a30', [0, 0.27, 0], undefined, [1, 1.1, 1]], [cyl(0.12, 0.15, 0.14), '#6a3f28', [0, 0.55, 0]], [cyl(0.15, 0.13, 0.07), '#b3261e', [0, 0.64, 0]]];
const Badge: React.FC<{T: any; t: number}> = ({T, t}) => {
  const map = useInk(T.text ?? '魏', {w: 1, h: 1.3, bg: T.color ?? '#2f6fb3', ink: '#fff6dc', edge: '#f2d28a'}), k = ease((t - (T.at ?? 1e9)) / (T.secs ?? 2)), d = T.to ?? [T.x ?? 0, T.y ?? 1, T.z ?? 0];
  const bob = T.flat ? 0.025 * Math.sin(t * 1.9) : 0;
  return <group position={[(d[0] - (T.x ?? 0)) * k, (T.y ?? 1) + (d[1] - (T.y ?? 1)) * k + bob, (d[2] - (T.z ?? 0)) * k]} rotation={T.flat ? [-Math.PI / 2 + 0.12 + 0.07 * Math.sin(t * 1.6) + 0.5 * k, 0, 0.25 + 0.05 * Math.sin(t * 1.1)] : [0, 0.2 * Math.sin(t), 0]}>
    <mesh castShadow><boxGeometry args={[1, 1.3, 0.05]} /><meshStandardMaterial color="#d9b45a" roughness={0.6} /></mesh><mesh position={[0, 0, 0.028]}><planeGeometry args={[0.96, 1.26]} /><meshStandardMaterial map={map} roughness={0.5} emissiveMap={map} emissive="#ffffff" emissiveIntensity={0.25} /></mesh>
    <mesh position={[0, 0.98, 0.01]} rotation={[0, 0, 0]}><torusGeometry args={[0.36, 0.03, 6, 24, Math.PI]} /><meshStandardMaterial color="#b3261e" /></mesh>
  </group>;
};
const Water: React.FC<{T: any; t: number}> = ({T, t}) => {
  const y = (T.from ?? 0) + ((T.to ?? 0.5) - (T.from ?? 0)) * ease((t - (T.at ?? 0)) / (T.secs ?? 3)), ref = useRef<THREE.PlaneGeometry>(null);
  useLayoutEffect(() => { if (!ref.current) return;   // still under the ground
    const p = ref.current.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i); p.setZ(i, 0.05 * Math.sin(a * 1.1 + t * 1.7) + 0.04 * Math.sin(b * 1.5 - t * 1.3 + a * 0.4) + 0.02 * Math.sin(a * 3.1 + b * 2.3 + t * 3)); } p.needsUpdate = true; ref.current.computeVertexNormals(); });
  return y <= -0.1 ? null : <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry ref={ref} args={[T.w ?? 90, T.d ?? 90, T.w ? 60 : 150, T.d ? 30 : 150]} /><meshStandardMaterial color={T.color ?? '#5f7a86'} roughness={0.16} metalness={0.25} transparent opacity={0.9} flatShading /></mesh>;
};
const Mound: React.FC<{T: any}> = ({T}) => {
  const w = T.w ?? 14, d = T.d ?? 4, h = T.h ?? 1.6, geo = useMemo(() => { const g = new THREE.PlaneGeometry(w, d, 60, 20); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), e = Math.cos((z / d) * Math.PI) ** 0.7 * ease((w / 2 - Math.abs(x)) / 1.6); p.setY(i, h * (Number.isFinite(e) ? e : 0) + 0.07 * (rnd(i) - 0.5)); } g.computeVertexNormals(); return g; }, [w, d, h]);
  return <mesh geometry={geo} castShadow receiveShadow><meshStandardMaterial color={T.color ?? '#8a6a48'} roughness={1} side={THREE.DoubleSide} /></mesh>;
};

const One: React.FC<{T: any; t: number}> = ({T, t}) => {
  const k = T.go ? clamp01((t - (T.at ?? 0)) / (T.move ?? 3)) : 0, gone = T.go ? [T.go[0] * k, T.go[1] * k] : [0, 0];
  const still = useMemo(() => (T.kind === 'bed' ? propGeometry(T.cover === false ? BED() : [...BED(), ...COVER()]) : T.kind === 'jars' ? propGeometry(Array.from({length: T.n ?? 4}, (_, i) => JAR().map(([g, c, p, r, s]) => [g, c, [p[0] + (i % 3) * 0.5 + 0.12 * rnd(i), p[1], p[2] - Math.floor(i / 3) * 0.5 + 0.1 * rnd(i + 3)], r, s] as Prt)).flat()) : null), [T.kind, T.cover, T.n]);
  if (t < (T.on ?? -1e9) || t >= (T.off ?? 1e9)) return null;
  const at: [number, number, number] = [(T.x ?? 0) + gone[0], 0, (T.z ?? 0) + gone[1]];
  return <group position={at} rotation={[0, ((T.turn ?? 0) * Math.PI) / 180, 0]} scale={T.kind === 'water' ? 1 : T.s ?? 1}>
    {still && <Solid geo={still} />}
    {T.kind === 'stove' && <Stoves T={T} t={t} />}
    {T.kind === 'tree' && <Tree T={T} t={t} />}
    {T.kind === 'cart' && <Cart roll={Math.hypot(gone[0], gone[1])} />}
    {T.kind === 'chest' && <Chests T={T} />}
    {T.kind === 'tally' && <Tally T={T} t={t} />}
    {T.kind === 'notice' && <Notice T={T} />}
    {T.kind === 'desk' && <Desk T={T} />}
    {T.kind === 'badge' && <Badge T={T} t={t} />}
    {T.kind === 'water' && <Water T={T} t={t} />}
    {T.kind === 'mound' && <Mound T={T} />}
    {T.kind === 'glow' && <pointLight position={[0, T.y ?? 1.6, 0]} color={T.color ?? '#ffb060'} intensity={(T.power ?? 12) * (1 + 0.1 * Math.sin(t * 17) + 0.07 * Math.sin(t * 31))} distance={T.reach ?? 11} decay={1.5} />}
  </group>;
};
export const Items: React.FC<{L: any[]; t: number}> = ({L, t}) => <>{L.map((T, i) => <One key={i} T={T} t={t} />)}</>;
