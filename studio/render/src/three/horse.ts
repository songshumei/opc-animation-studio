/**
 * A horse to ride (2026-12-30), built from simple shapes, its legs worked out from how far it has gone: a hoof on the ground stays where it is.
 * Walk, trot and gallop are the real footfalls (which hoof comes down when). Used by Army.tsx: a person or a whole army with mount = "horse".
 * Space: horse units (metres, then times SIZE), +z ahead, the ground at 0.
 */
import * as THREE from 'three';
import {propGeometry} from './kit';
import {tone} from '../wardrobe';

type Prt = [THREE.BufferGeometry, string, number[], number[]?, number[]?];
// Sized against the rider: a leg of 0.86 m and a big head need a back at 1.45 m, a body of 2 m and a broad chest, or it looks like a foal.
export const SIZE = 1;
export const COATS: Record<string, [string, string]> = {bay: ['#7d4426', '#231a18'], chestnut: ['#a5582c', '#8a4420'], black: ['#34302f', '#171515'], white: ['#e9e4d8', '#cfc6b4'], dun: ['#c99c5c', '#3a2a1c'], grey: ['#8f8d8a', '#3b3a3c']};
export const SEAT = [0, 1.52, 0];            // the rider's hips
const NECK = [0, 1.2, 0.7], TAIL = [0, 1.3, -0.98];

/** a skin over rings, each from A (the top or front edge, [y, z]) to B (the other edge), w half as wide, cx beside the middle */
type Ring = {A: number[]; B: number[]; w: number; cx?: number};
const loft = (rings: Ring[], n = 14, sq = 0.82) => {
  const pos: number[] = [], idx: number[] = [], bend = (v: number) => Math.sign(v) * Math.abs(v) ** sq;
  for (const {A, B, w, cx = 0} of rings) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, k = (1 - bend(Math.cos(a))) / 2; pos.push(cx + w * bend(Math.sin(a)), A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k); }
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + ((i + 1) % n); idx.push(a, a + n, b, b, a + n, b + n); }
  const last = (rings.length - 1) * n;
  for (let i = 1; i + 1 < n; i++) idx.push(0, i, i + 1, last, last + i + 1, last + i);
  // the outside is the outside whichever way the rings run (the shadow is cast by the back faces, else the lit side is speckled)
  let vol = 0; const P = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  for (let i = 0; i < idx.length; i += 3) vol += P(idx[i]).dot(P(idx[i + 1]).cross(P(idx[i + 2])));
  if (vol < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
};
/** The head, measured on photographs of horses: a wedge, not a tube. s runs down the straight line of forehead and nose (0 poll .. 1 lips); [s, front, back, half width] in
 *  head lengths. Half as deep as long at the round cheek, a quarter at the muzzle; widest at the eyes, the nostrils flare a little. It hangs about 50 degrees. */
const LONG = 0.74, POLL = [0.88, 0.5], DOWN = [-0.755, 0.656], OUT = [0.656, 0.755];
const FACE = [[-0.05, -0.1, -0.3, 0.13], [0.05, -0.02, -0.42, 0.19], [0.16, 0.015, -0.5, 0.232], [0.28, 0.015, -0.53, 0.245], [0.41, 0, -0.5, 0.215], [0.54, -0.01, -0.4, 0.17], [0.68, -0.015, -0.315, 0.142], [0.8, -0.01, -0.295, 0.142], [0.89, -0.015, -0.295, 0.15], [0.96, -0.05, -0.28, 0.125], [1, -0.11, -0.23, 0.075]];
const spot = (s: number, f: number) => [POLL[0] + (DOWN[0] * s + OUT[0] * f) * LONG, POLL[1] + (DOWN[1] * s + OUT[1] * f) * LONG];
const faceAt = (s: number) => { let i = 0; while (i < FACE.length - 2 && FACE[i + 1][0] < s) i++; const a = FACE[i], b = FACE[i + 1], k = (s - a[0]) / (b[0] - a[0]); return a.map((v, j) => v + (b[j] - v) * k); };
/** a ring of the head, k times as thick */
const ringAt = (s: number, k = 1): Ring => { const [, f, b, w] = faceAt(s), m = (f + b) / 2, h = ((f - b) / 2) * k; return {A: spot(s, m + h), B: spot(s, m - h), w: w * LONG * k}; };
const side = (s: number): number[] => { const [, f, b, w] = faceAt(s), [y, z] = spot(s, (f + b) / 2); return [w * LONG, y, z]; };
export const MOUTH = side(0.74);                // on the neck piece

/** stride (one cycle), how much of it a hoof is on the ground, when each hoof comes down (left hind, right hind, left fore, right fore), how high it is lifted */
const GAITS = {
  walk: {L: 1.6, duty: 0.62, at: [0, 0.5, 0.25, 0.75], lift: 0.14, bob: 0.015, pitch: 0.01, twice: true, lean: 0},
  trot: {L: 2.4, duty: 0.4, at: [0, 0.5, 0.5, 0], lift: 0.22, bob: 0.05, pitch: 0.01, twice: true, lean: 0.06},
  gallop: {L: 3.4, duty: 0.26, at: [0, 0.12, 0.42, 0.55], lift: 0.32, bob: 0.075, pitch: 0.085, twice: false, lean: 0.3},
};
export type Gait = keyof typeof GAITS;
export const strideOf = (g: Gait) => GAITS[g].L * SIZE;
export const leanOf = (g: Gait) => GAITS[g].lean;
/** what goes with how fast it is (metres a second) */
export const gaitFor = (v: number): Gait => (v < 1.9 ? 'walk' : v < 4 ? 'trot' : 'gallop');

export const horseParts = (coat: string): Record<string, THREE.BufferGeometry> => {
  const [c, d] = COATS[coat] ?? COATS.bay, sph = (r: number) => new THREE.SphereGeometry(r, 16, 11), cyl = (a: number, b: number, h: number, n = 10) => new THREE.CylinderGeometry(a, b, h, n), box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z), lt = '#5a2f1c';
  const cloth = new THREE.CylinderGeometry(0.395, 0.395, 0.8, 18, 1, true, Math.PI - 1.75, 3.5), hem = new THREE.CylinderGeometry(0.398, 0.398, 0.85, 18, 1, true, Math.PI - 1.8, 3.6);
  // the trunk: high at the withers and the croup, a little hollow between, deep behind the forelegs, tucked up at the flank
  const trunk: Ring[] = [{A: [1.26, 1.0], B: [0.94, 0.92], w: 0.15}, {A: [1.4, 0.87], B: [0.78, 0.81], w: 0.265}, {A: [1.49, 0.64], B: [0.69, 0.6], w: 0.335}, {A: [1.438, 0.42], B: [0.665, 0.38], w: 0.362}, {A: [1.43, 0.05], B: [0.68, 0.05], w: 0.372}, {A: [1.43, -0.28], B: [0.73, -0.28], w: 0.372}, {A: [1.435, -0.46], B: [0.77, -0.44], w: 0.372}, {A: [1.475, -0.62], B: [0.8, -0.55], w: 0.375}, {A: [1.46, -0.84], B: [0.88, -0.78], w: 0.335}, {A: [1.33, -1.04], B: [0.99, -0.96], w: 0.2}];
  const body: Prt[] = [[loft(trunk, 18, 1), c, [0, 0, 0]],
    [hem, '#d9b45a', [0, 1.06, -0.02], [Math.PI / 2, 0, 0]], [cloth, '#8e2b2b', [0, 1.063, -0.02], [Math.PI / 2, 0, 0], [1.012, 1, 1.012]],
    [box(0.38, 0.08, 0.54), lt, [0, 1.45, 0]], [box(0.32, 0.15, 0.07), lt, [0, 1.5, 0.27], [-0.2, 0, 0]], [box(0.38, 0.15, 0.07), lt, [0, 1.5, -0.28], [0.25, 0, 0]]];
  // deep and flat, narrow behind the cheek, broad at the shoulders; the mane lies over the crest
  const N: Ring[] = [{A: [0.2, -0.36], B: [-0.3, 0.2], w: 0.27}, {A: [0.4, -0.12], B: [-0.02, 0.3], w: 0.215}, {A: [0.61, 0.07], B: [0.22, 0.37], w: 0.165}, {A: [0.79, 0.22], B: [0.42, 0.44], w: 0.135}, {A: [0.88, 0.38], B: [0.56, 0.52], w: 0.12}];
  const over = (r: Ring, up: number, down: number): Ring => { const y = r.B[0] - r.A[0], z = r.B[1] - r.A[1]; return {A: [r.A[0] - y * up, r.A[1] - z * up], B: [r.A[0] + y * down, r.A[1] + z * down], w: r.w * 0.84 + 0.012}; };
  const neck: Prt[] = [[loft(N), c, [0, 0, 0]], [loft([over(N[0], -0.04, 0.12), over(N[1], 0.07, 0.36), over(N[2], 0.1, 0.44), over(N[3], 0.12, 0.44), over(N[4], 0.14, 0.3)]), d, [0, 0, 0]]];
  const all = FACE.map((f) => f[0]), strap = (a: number, b: number, k: number) => loft([ringAt(a, k), ringAt(b, k)]), at = (x: number, s: number, f: number) => [x, ...spot(s, f)], hang = Math.atan2(DOWN[1], -DOWN[0]);
  const thin = (x: number, s: number): Ring => { const [w] = side(s), [, f, b] = faceAt(s), m = (f + b) / 2; return {A: spot(s, m + 0.018), B: spot(s, m - 0.018), w: 0.009, cx: x * (w + 0.003)}; };
  const head: Prt[] = [[loft(all.map((s) => ringAt(s))), c, [0, 0, 0]], [loft([0.79, 0.84, 0.89, 0.96, 1].map((s) => ringAt(s, 1.02))), tone(c, 0.68), [0, 0, 0]],
    [strap(0.6, 0.645, 1.045), lt, [0, 0, 0]], [strap(0.1, 0.135, 1.04), lt, [0, 0, 0]],
    [loft([{A: spot(-0.06, 0.07), B: spot(-0.05, -0.12), w: 0.07}, {A: spot(0.08, 0.055), B: spot(0.08, -0.05), w: 0.075}, {A: spot(0.27, 0.035), B: spot(0.27, -0.02), w: 0.03}]), d, [0, 0, 0]],
    ...[-1, 1].flatMap((x) => [[new THREE.ConeGeometry(0.052, 0.2, 7), c, [x * 0.092, POLL[0] + 0.1, POLL[1] - 0.03], [0.05, 0, -x * 0.16], [1, 1, 0.75]], [sph(0.034), '#141214', at(x * 0.166, 0.27, -0.12), [-hang, 0, 0], [0.6, 1.15, 0.9]],
      [sph(0.022), '#141214', at(x * 0.094, 0.9, -0.075), [-hang, 0, 0], [0.7, 1.3, 1]], [box(0.02, 0.1, 0.012), tone(c, 0.42), at(x * 0.101, 0.885, -0.21), [-hang, 0, 0]], [loft([0.12, 0.28, 0.41, 0.54, 0.62, 0.74].map((s) => thin(x, s)), 6), lt, [0, 0, 0]]] as Prt[])];
  const tail: Prt[] = [[cyl(0.055, 0.035, 0.2, 7), d, [0, -0.02, -0.06], [0.7, 0, 0]], [sph(1), d, [0, -0.38, -0.13], [0.08, 0, 0], [0.075, 0.36, 0.085]], [new THREE.ConeGeometry(0.06, 0.24, 7), d, [0, -0.74, -0.15], [Math.PI, 0, 0]]];
  // a leg from joint to joint, 1 long: [how far down, half as deep, half as wide]
  const leg = (q: number[][], col: string) => propGeometry([[loft(q.map(([y, dz, w]) => ({A: [y, dz], B: [y, -dz], w})), 10, 0.95), col, [0, 0, 0]]]);
  return {'h-body': propGeometry(body), 'h-neck': propGeometry(neck), 'h-head': propGeometry(head), 'h-tail': propGeometry(tail).scale(1.35, 1.2, 1.3), 'h-thigh': leg([[-0.12, 0.13, 0.1], [0, 0.215, 0.135], [0.3, 0.18, 0.12], [0.65, 0.115, 0.092], [0.9, 0.088, 0.08], [1.04, 0.08, 0.074]], c), 'h-shin': leg([[-0.06, 0.066, 0.062], [0.05, 0.085, 0.076], [0.22, 0.062, 0.056], [0.68, 0.052, 0.048], [0.86, 0.07, 0.062], [1.02, 0.062, 0.058]], tone(c, 0.62)), 'h-hoof': propGeometry([[cyl(0.074, 0.098, 0.1, 10), '#2a2322', [0, 0.045, 0.015]]])};
};

export type HorsePose = {body: THREE.Matrix4; neck: THREE.Matrix4; tail: THREE.Matrix4; legs: [THREE.Vector3, THREE.Vector3, THREE.Vector3][]};
const sm = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
/** the joint between, bent towards `pole` */
export const joint = (a: THREE.Vector3, c: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): [THREE.Vector3, THREE.Vector3] => {
  const v = c.clone().sub(a), d0 = v.length() || 1e-4, d = Math.min(d0, (l1 + l2) * 0.998), u = v.multiplyScalar(1 / d0), e = a.clone().addScaledVector(u, d), k = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const p = pole.clone().addScaledVector(u, -pole.dot(u)).normalize();
  return [a.clone().addScaledVector(u, k).addScaledVector(p, Math.sqrt(Math.max(0, l1 * l1 - k * k))), e];
};
/** phase: cycles gone; on: 0 stands .. 1 is under way; rear: 0 .. 1 up on the hind legs */
export const horsePose = (gait: Gait, phase: number, on: number, t: number, rear: number): HorsePose => {
  const G = GAITS[gait], TAU = Math.PI * 2, turn = 0.72 * rear, X = new THREE.Vector3(1, 0, 0);
  const bob = on * G.bob * Math.sin(TAU * phase * (G.twice ? 2 : 1)) + (1 - on) * 0.006 * Math.sin(t * 1.7), pitch = on * G.pitch * Math.sin(TAU * phase + 0.9) - turn;
  const hinge = new THREE.Vector3(0, 0.95, -0.64).multiplyScalar(rear > 0 ? 1 : 0);   // it rears about its hips
  const body = new THREE.Matrix4().makeTranslation(hinge.x, hinge.y + bob - 0.1 * rear, hinge.z).multiply(new THREE.Matrix4().makeRotationAxis(X, pitch)).multiply(new THREE.Matrix4().makeTranslation(-hinge.x, -hinge.y, -hinge.z));
  const nod = on * (gait === 'gallop' ? 0.13 : 0.05) * Math.sin(TAU * phase * (G.twice ? 2 : 1) + 1.6) + (1 - on) * (0.05 * Math.sin(t * 0.9) + 0.03) + (gait === 'gallop' ? 0.22 * on : 0) + 0.42 * rear;
  const neck = body.clone().multiply(new THREE.Matrix4().makeTranslation(NECK[0], NECK[1], NECK[2])).multiply(new THREE.Matrix4().makeRotationAxis(X, nod));
  const tail = body.clone().multiply(new THREE.Matrix4().makeTranslation(TAIL[0], TAIL[1], TAIL[2])).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(on * (gait === 'gallop' ? 0.95 : gait === 'trot' ? 0.4 : 0.12) + 0.3 * rear, 0, 0.16 * Math.sin(t * 2.1))));
  const legs = G.at.map((at, i) => {
    const fore = i > 1, x = (i % 2 ? -1 : 1) * (fore ? 0.19 : 0.21), z0 = fore ? 0.6 : -0.66, a = new THREE.Vector3(x, 0.98, z0).applyMatrix4(body), u = (((phase - at) % 1) + 1) % 1, D = G.L * G.duty;
    let z = 0, y = 0;
    if (u < G.duty) z = D * (0.5 - u / G.duty); else { const v = (u - G.duty) / (1 - G.duty); z = D * (sm(v) - 0.5); y = G.lift * Math.sin(Math.PI * v); }
    const c = new THREE.Vector3(x, 0.085 + y * on, z0 + z * on);
    if (fore && rear > 0) c.lerp(new THREE.Vector3(x, 0.62 + 0.09 * Math.sin(t * 9 + i * 2.6), 0.95).applyMatrix4(body), rear);
    if (!fore && rear > 0) c.z += 0.12 * rear;
    const [k, e] = joint(a, c, 0.47, 0.45, new THREE.Vector3(0, 0, fore ? 1 : -1));
    return [a, k, e] as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  });
  return {body, neck, tail, legs};
};

// ---------------- getting on, getting off, being thrown ----------------
/** where the rider is on the way: hips, feet, hands in metres, seen from the horse (+x its left); yaw 0 = looks where the horse looks; nod: the head, on from the back */
export type RiderKey = {t: number; hip: number[]; yaw: number; lean: number; nod?: number; rf: number[]; lf: number[]; rh: number[]; lh: number[]; fall?: boolean};
export const BESIDE = 0.86;                     // so far to its left somebody stands who is about to get on
const HOLD = {lh: [0.1, 1.6, 0.36], rh: [0.12, 1.58, -0.3]};
/** they jump up, lie across the saddle, and swing the right leg over the croup (backwards: they get off) */
export const MOUNTING: RiderKey[] = [
  {t: 0.45, hip: [0.74, 0.8, 0], yaw: -90, lean: 12, lf: [0.8, 0.08, 0.14], rf: [0.82, 0.08, -0.14], ...HOLD},
  {t: 0.75, hip: [0.78, 0.66, 0], yaw: -90, lean: 20, nod: -20, lf: [0.8, 0.08, 0.14], rf: [0.82, 0.08, -0.14], ...HOLD},
  {t: 1.15, hip: [0.52, 1.36, 0], yaw: -86, lean: 38, nod: -30, lf: [0.66, 0.66, 0.1], rf: [0.86, 0.72, -0.2], ...HOLD},
  {t: 1.6, hip: [0.26, 1.72, -0.04], yaw: -40, lean: 42, nod: -30, lf: [0.52, 1.06, 0.1], rf: [0.16, 1.72, -0.72], lh: HOLD.lh, rh: [-0.08, 1.58, 0.34]},
  {t: 2.0, hip: [0.04, 1.64, 0], yaw: -4, lean: 16, nod: -10, lf: [0.48, 0.97, 0.08], rf: [-0.56, 1.3, -0.16], lh: HOLD.lh, rh: [-0.08, 1.58, 0.34]},
];
export const MOUNT = 2.4;
export const THROWN: RiderKey[] = [
  {t: 0.62, hip: [0.3, 1.86, -0.62], yaw: 0, lean: -48, nod: 20, rf: [0.12, 1.9, 0.0], lf: [0.62, 1.75, 0.05], rh: [-0.35, 2.5, -0.9], lh: [0.95, 2.45, -0.85]},
  {t: 1.02, hip: [0.86, 0.3, -1.1], yaw: 14, lean: -84, nod: 30, rf: [0.72, 0.85, -0.5], lf: [1.16, 0.78, -0.42], rh: [0.3, 0.5, -1.7], lh: [1.5, 0.5, -1.5], fall: true},
  {t: 1.18, hip: [0.9, 0.2, -1.14], yaw: 14, lean: -86, nod: 24, rf: [0.78, 0.4, -0.52], lf: [1.24, 0.45, -0.46], rh: [0.3, 0.12, -1.72], lh: [1.55, 0.12, -1.5]},
  {t: 1.5, hip: [0.9, 0.17, -1.14], yaw: 14, lean: -87, nod: 18, rf: [0.84, 0.09, -0.46], lf: [1.32, 0.09, -0.48], rh: [0.3, 0.09, -1.68], lh: [1.55, 0.09, -1.46]},
];
export const riderAt = (K: RiderKey[], t: number): RiderKey => {
  let i = 0; while (i < K.length - 2 && K[i + 1].t < t) i++;
  const a = K[i], b = K[i + 1], u = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))), w = b.fall ? u : sm(u), m = (x: number, y: number) => x + (y - x) * w, v = (x: number[], y: number[]) => x.map((q, k) => (b.fall && k === 1 ? q + (y[k] - q) * u * u : m(q, y[k])));
  return {t, hip: v(a.hip, b.hip), yaw: m(a.yaw, b.yaw), lean: m(a.lean, b.lean), nod: m(a.nod ?? 0, b.nod ?? 0), rf: v(a.rf, b.rf), lf: v(a.lf, b.lf), rh: v(a.rh, b.rh), lh: v(a.lh, b.lh)};
};
