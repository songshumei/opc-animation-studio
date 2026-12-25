/**
 * 舞台层 · stage extras for every 3D block (2026-12-25): things a shot can add to any 3D scene without touching it.
 * Drawn inside the scene's canvas by kit's ThreeCanvas (scenes.tsx passes them through LightCtx).
 *
 * params.walk = [{from, to, steps = 12, at = 0, len = 0.6, h = 1.8, y = 0, color, skin, prints = true, side = 0.11}]
 *   A figure that really walks: it plants its feet on fixed landings and works out its knees with two-link leg IK, so the
 *   feet never slide; footprints stay where it stepped. from / to = a scene anchor name, [x, z] or [x, y, z].
 *   h = its height in scene units; side = how far apart the feet are (share of h).
 * params.plan = [{kind, …, at = 0, len = 0.25, color}]   marks drawn on the ground, they draw on over at…at+len:
 *   route  points = [[x, z] | anchor, …], dash = false   a path
 *   arc    center, r, from = 0, to = 90 (degrees)         an arc (a door swinging)
 *   dim    a, b, text                                    a measured line with end ticks and its length
 *   mark   p, text, r                                    a ring with a label
 *   text   p, text, size                                 a label lying on the ground
 * params.planScale = 1: line width and type size (scene units); with a 顶拍 move the marks read like a floor plan.
 */
import React, {useMemo} from 'react';
import * as THREE from 'three';

type V3 = [number, number, number];
/** Anchors the scene's camera rig knows (kit Rig writes them every frame), so walks and marks can use names. */
export const stageAnchors: {current: Record<string, number[]>} = {current: {}};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const pt = (v: any, y = 0): V3 | null => {
  if (typeof v === 'string') {
    const a = stageAnchors.current[v];
    if (!a) return null;
    return a.length === 6 ? [(a[0] + a[3]) / 2, y, (a[2] + a[5]) / 2] : [a[0], y, a[2]];
  }
  if (Array.isArray(v) && v.length === 2) return [Number(v[0]), y, Number(v[1])];
  if (Array.isArray(v) && v.length >= 3) return [Number(v[0]), Number(v[1]), Number(v[2])];
  return null;
};
const UP = new THREE.Vector3(0, 1, 0);

/** A cylinder from a to b. */
const Limb: React.FC<{a: THREE.Vector3; b: THREE.Vector3; r: number; color: string}> = ({a, b, r, color}) => {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(1e-4, d.length());
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  return (
    <mesh position={mid} quaternion={q} castShadow>
      <cylinderGeometry args={[r, r, len, 10]} />
      <meshStandardMaterial color={color} roughness={0.7} />
    </mesh>
  );
};

/** One leg by two-link IK in the walking plane: hip, foot (world), forward direction -> knee. */
function knee(hip: THREE.Vector3, foot: THREE.Vector3, fwd: THREE.Vector3, l1: number, l2: number) {
  const v = new THREE.Vector3().subVectors(foot, hip);
  const vf = v.dot(fwd), vy = v.y;
  const lat = v.clone().sub(fwd.clone().multiplyScalar(vf)).setY(0);   // the sideways part, kept as is
  const D = Math.min(l1 + l2 - 1e-4, Math.max(1e-4, Math.hypot(vf, vy)));
  const th = Math.atan2(vy, vf);
  const al = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D))));
  const a = th + al;   // the knee bends forward
  return hip.clone().add(fwd.clone().multiplyScalar(Math.cos(a) * l1)).add(new THREE.Vector3(0, Math.sin(a) * l1, 0)).add(lat.multiplyScalar(0.5));
}

const Walker: React.FC<{w: any; t: number}> = ({w, t}) => {
  const h = Number(w.h ?? 1.8), y0 = Number(w.y ?? 0);
  const A = pt(w.from, y0), B = pt(w.to, y0);
  if (!A || !B) return null;
  const steps = Math.max(2, Math.round(w.steps ?? 12));
  const at = Number(w.at ?? 0), len = Math.max(0.01, Number(w.len ?? 0.6));
  const u = clamp01((t - at) / len);
  const p = u * steps;   // walking phase: one unit per step
  const a = new THREE.Vector3(...A), b = new THREE.Vector3(...B);
  const dir = new THREE.Vector3().subVectors(b, a).setY(0);
  const total = dir.length();
  const fwd = total > 1e-6 ? dir.clone().normalize() : new THREE.Vector3(0, 0, 1);
  const right = new THREE.Vector3().crossVectors(fwd, UP).normalize();
  const stride = total / steps;
  const sideW = h * Number(w.side ?? 0.11) / 2;
  const at3 = (d: number, s: number) => a.clone().add(fwd.clone().multiplyScalar(d)).add(right.clone().multiplyScalar(s));
  const landing = (i: number) => Math.min(steps, Math.max(0, i)) * stride;
  const j = Math.min(steps, Math.floor(p)), fr = p - j;
  const L1 = h * 0.255, L2 = h * 0.255, hipH = h * 0.5;
  // feet: during step j the foot of side j%2 swings from landing j-1 to j+1, the other stays on landing j
  const foot = (s: number) => {
    const sw = (s === 0 ? -1 : 1) * sideW;
    if (j >= steps) return at3(landing(s === steps % 2 ? steps : steps - 1), sw);
    if (j % 2 === s) {
      const k = ease(fr);
      const f3 = at3(landing(j - 1) + (landing(j + 1) - landing(j - 1)) * k, sw);
      f3.y += Math.sin(Math.PI * k) * h * 0.06;
      return f3;
    }
    return at3(landing(j), sw);
  };
  const body = at3(u * total, 0);
  const bob = (1 - Math.cos(2 * Math.PI * p)) * 0.5 * h * 0.012 * (u > 0 && u < 1 ? 1 : 0);
  const hip = body.clone().setY(y0 + hipH - bob);
  const fl = foot(0), fr2 = foot(1);
  const hipL = hip.clone().add(right.clone().multiplyScalar(-sideW * 0.8)), hipR = hip.clone().add(right.clone().multiplyScalar(sideW * 0.8));
  const kL = knee(hipL, fl, fwd, L1, L2), kR = knee(hipR, fr2, fwd, L1, L2);
  const sh = hip.clone().setY(hip.y + h * 0.32);
  const swing = Math.sin(Math.PI * p) * 0.45 * (u > 0 && u < 1 ? 1 : 0);   // arms swing against the legs
  const arm = (s: number) => {
    const o = sh.clone().add(right.clone().multiplyScalar((s ? 1 : -1) * h * 0.13));
    const sg = (s ? -1 : 1) * swing;
    const hand = o.clone().add(fwd.clone().multiplyScalar(Math.sin(sg) * h * 0.33)).add(new THREE.Vector3(0, -Math.cos(sg) * h * 0.33, 0));
    return [o, hand];
  };
  const color = w.color ?? '#3a4a6a', skin = w.skin ?? '#f2cda8', legs = w.legs ?? '#22283a';
  const yaw = Math.atan2(fwd.x, fwd.z);
  const lr = h * 0.045;
  return (
    <group>
      <Limb a={hipL} b={kL} r={lr} color={legs} /><Limb a={kL} b={fl.clone().setY(fl.y + h * 0.03)} r={lr * 0.85} color={legs} />
      <Limb a={hipR} b={kR} r={lr} color={legs} /><Limb a={kR} b={fr2.clone().setY(fr2.y + h * 0.03)} r={lr * 0.85} color={legs} />
      {[fl, fr2].map((f, i) => (
        <mesh key={i} position={[f.x + fwd.x * h * 0.04, f.y + h * 0.018, f.z + fwd.z * h * 0.04]} rotation={[0, yaw, 0]} castShadow>
          <boxGeometry args={[h * 0.06, h * 0.036, h * 0.15]} />
          <meshStandardMaterial color="#111318" roughness={0.6} />
        </mesh>
      ))}
      <Limb a={hip} b={sh} r={h * 0.1} color={color} />
      {[0, 1].map((s) => { const [o, hd] = arm(s); return <Limb key={s} a={o} b={hd} r={lr * 0.8} color={color} />; })}
      <mesh position={[sh.x, sh.y + h * 0.13, sh.z]} castShadow>
        <sphereGeometry args={[h * 0.075, 16, 12]} />
        <meshStandardMaterial color={skin} roughness={0.6} />
      </mesh>
      {w.prints !== false && Array.from({length: Math.min(steps, j + (fr > 0.5 ? 1 : 0)) + 1}, (_, k) => {   // where it stepped
        const s = k % 2 === 0 ? (steps % 2 === 0 ? 1 : 0) : (steps % 2 === 0 ? 0 : 1);
        const f = at3(landing(k), (k % 2 ? 1 : -1) * sideW);
        void s;
        return (
          <mesh key={'p' + k} position={[f.x, y0 + 0.004 * h, f.z]} rotation={[-Math.PI / 2, 0, -yaw]}>
            <planeGeometry args={[h * 0.06, h * 0.14]} />
            <meshBasicMaterial color={w.printColor ?? '#0a0c12'} transparent opacity={0.55} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
};

/** A label lying on the ground, read from above. */
function useLabel(text: string, color: string) {
  return useMemo(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('2d')!;
    const fs = 96;
    g.font = `800 ${fs}px "Noto Sans SC", sans-serif`;
    const w = Math.ceil(g.measureText(text).width) + 40;
    c.width = w;
    c.height = fs + 40;
    g.font = `800 ${fs}px "Noto Sans SC", sans-serif`;
    g.textBaseline = 'middle';
    g.lineWidth = 14;
    g.strokeStyle = 'rgba(0,0,0,.6)';
    g.strokeText(text, 20, c.height / 2);
    g.fillStyle = color;
    g.fillText(text, 20, c.height / 2);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    return {tx, aspect: c.width / c.height};
  }, [text, color]);
}
const Label: React.FC<{p: V3; text: string; size: number; color: string; k: number; yaw?: number}> = ({p, text, size, color, k, yaw = 0}) => {
  const {tx, aspect} = useLabel(text, color);
  return (
    <mesh position={[p[0], p[1] + 0.02, p[2]]} rotation={[-Math.PI / 2, 0, yaw]}>
      <planeGeometry args={[size * aspect, size]} />
      <meshBasicMaterial map={tx} transparent opacity={k} depthWrite={false} toneMapped={false} />
    </mesh>
  );
};

/** A polyline drawn on the ground up to share k of its length. */
const Line: React.FC<{pts: V3[]; k: number; w: number; color: string; dash?: boolean}> = ({pts, k, w, color, dash}) => {
  const segs: {a: V3; b: V3; l: number}[] = [];
  for (let i = 1; i < pts.length; i++) segs.push({a: pts[i - 1], b: pts[i], l: Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2])});
  const total = segs.reduce((x, s) => x + s.l, 0);
  let left = total * k;
  const out: React.ReactNode[] = [];
  segs.forEach((s, i) => {
    if (left <= 0 || s.l <= 0) return;
    const l = Math.min(s.l, left);
    left -= l;
    const dx = (s.b[0] - s.a[0]) / s.l, dz = (s.b[2] - s.a[2]) / s.l;
    const pieces = dash ? Math.max(1, Math.floor(l / (w * 6))) : 1;
    for (let q = 0; q < pieces; q++) {
      const d0 = dash ? q * w * 6 : 0, d1 = dash ? Math.min(l, d0 + w * 3.5) : l;
      if (d1 <= d0) continue;
      const m = (d0 + d1) / 2;
      out.push(
        <mesh key={i + '-' + q} position={[s.a[0] + dx * m, s.a[1] + 0.015, s.a[2] + dz * m]} rotation={[-Math.PI / 2, 0, Math.atan2(dx, dz)]}>
          <planeGeometry args={[w, d1 - d0]} />
          <meshBasicMaterial color={color} transparent opacity={0.95} depthWrite={false} toneMapped={false} />
        </mesh>,
      );
    }
  });
  return <>{out}</>;
};

const PlanItem: React.FC<{it: any; t: number; s: number}> = ({it, t, s}) => {
  const k = ease(clamp01((t - Number(it.at ?? 0)) / Math.max(0.01, Number(it.len ?? 0.25))));
  if (k <= 0) return null;
  const color = it.color ?? '#72e6ff', w = Number(it.w ?? 0.15 * s), size = Number(it.size ?? 2.4 * s), y = Number(it.y ?? 0);
  const P = (v: any) => pt(v, y);
  switch (it.kind) {
    case 'route': {
      const pts = (it.points ?? []).map(P).filter(Boolean) as V3[];
      return <Line pts={pts} k={k} w={w} color={color} dash={!!it.dash} />;
    }
    case 'arc': {
      const c = P(it.center);
      if (!c) return null;
      const r = Number(it.r ?? 1), a0 = (Number(it.from ?? 0) * Math.PI) / 180, a1 = (Number(it.to ?? 90) * Math.PI) / 180;
      const pts = Array.from({length: 33}, (_, i) => { const a = a0 + ((a1 - a0) * i) / 32; return [c[0] + Math.cos(a) * r, c[1], c[2] - Math.sin(a) * r] as V3; });
      return <Line pts={pts} k={k} w={w} color={color} dash={it.dash !== false} />;
    }
    case 'dim': {
      const a = P(it.a), b = P(it.b);
      if (!a || !b) return null;
      const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l, tk = size * 0.5;
      const tick = (p: V3): V3[] => [[p[0] - nx * tk, p[1], p[2] - nz * tk], [p[0] + nx * tk, p[1], p[2] + nz * tk]];
      const mid: V3 = [(a[0] + b[0]) / 2 + nx * size * 0.9, y, (a[2] + b[2]) / 2 + nz * size * 0.9];
      return <>
        <Line pts={[a, b]} k={k} w={w * 0.7} color={color} />
        <Line pts={tick(a)} k={1} w={w * 0.7} color={color} />
        {k > 0.98 && <Line pts={tick(b)} k={1} w={w * 0.7} color={color} />}
        {it.text && <Label p={mid} text={String(it.text)} size={size} color={color} k={clamp01((k - 0.7) / 0.3)} yaw={-Math.atan2(dz, dx)} />}
      </>;
    }
    case 'mark': {
      const p = P(it.p);
      if (!p) return null;
      const r = Number(it.r ?? size);
      const pts = Array.from({length: 41}, (_, i) => { const a = (i / 40) * Math.PI * 2; return [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r] as V3; });
      return <>
        <Line pts={pts} k={k} w={w} color={color} />
        {it.text && <Label p={[p[0] + r * 1.2, p[1], p[2]]} text={String(it.text)} size={size} color={color} k={clamp01((k - 0.5) / 0.5)} />}
      </>;
    }
    case 'text': {
      const p = P(it.p);
      return p && it.text ? <Label p={p} text={String(it.text)} size={size} color={color} k={k} /> : null;
    }
    default:
      return null;
  }
};

/** Everything a shot added to a 3D scene: walking figures and ground marks. t = shot time 0..1. */
export const StageExtras: React.FC<{walk?: any[]; plan?: any[]; planScale?: number; t: number}> = ({walk, plan, planScale = 1, t}) => (
  <>
    {(Array.isArray(walk) ? walk : []).map((w, i) => <Walker key={'w' + i} w={w} t={t} />)}
    {(Array.isArray(plan) ? plan : []).map((it, i) => <PlanItem key={'p' + i} it={it} t={t} s={planScale} />)}
  </>
);
