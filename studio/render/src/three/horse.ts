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
export const MOUTH = [0.185, 0.345, 0.934];         // on the neck piece
const NECK = [0, 1.2, 0.7], TAIL = [0, 1.3, -0.98];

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
  const body: Prt[] = [[sph(1), c, [0, 1.06, 0], undefined, [0.37, 0.375, 0.88]], [sph(1), c, [0, 1.1, 0.6], undefined, [0.345, 0.39, 0.39]], [sph(1), c, [0, 1.11, -0.62], undefined, [0.385, 0.39, 0.43]],
    [hem, '#d9b45a', [0, 1.06, -0.02], [Math.PI / 2, 0, 0]], [cloth, '#8e2b2b', [0, 1.063, -0.02], [Math.PI / 2, 0, 0], [1.012, 1, 1.012]],
    [box(0.38, 0.08, 0.54), lt, [0, 1.45, 0]], [box(0.32, 0.15, 0.07), lt, [0, 1.5, 0.27], [-0.2, 0, 0]], [box(0.38, 0.15, 0.07), lt, [0, 1.5, -0.28], [0.25, 0, 0]]];
  const neck: Prt[] = [[cyl(0.15, 0.215, 0.78), c, [0, 0.25, 0.16], [0.58, 0, 0]], [box(0.05, 0.8, 0.13), d, [0, 0.375, 0.03], [0.58, 0, 0]]];
  const head: Prt[] = [[sph(1), c, [0, 0.57, 0.4], undefined, [0.115, 0.135, 0.17]], [cyl(0.09, 0.112, 0.36), c, [0, 0.47, 0.56], [2.09, 0, 0]], [sph(0.097), tone(c, 0.72), [0, 0.38, 0.72]],
    ...[-1, 1].flatMap((s) => [[new THREE.ConeGeometry(0.035, 0.13, 6), c, [s * 0.06, 0.74, 0.34], [-0.1, 0, -s * 0.15]], [sph(0.026), '#141214', [s * 0.105, 0.6, 0.48]], [sph(0.012), '#141214', [s * 0.045, 0.41, 0.805]], [box(0.012, 0.02, 0.4), lt, [s * 0.108, 0.5, 0.52], [0.5, 0, 0]]] as Prt[]),
    [cyl(0.108, 0.108, 0.025, 12), lt, [0, 0.44, 0.61], [2.09, 0, 0]], [box(0.055, 0.16, 0.05), d, [0, 0.68, 0.49], [-0.5, 0, 0]]];
  const tail: Prt[] = [[cyl(0.055, 0.035, 0.2, 7), d, [0, -0.02, -0.06], [0.7, 0, 0]], [sph(1), d, [0, -0.38, -0.13], [0.08, 0, 0], [0.075, 0.36, 0.085]], [new THREE.ConeGeometry(0.06, 0.24, 7), d, [0, -0.74, -0.15], [Math.PI, 0, 0]]];
  const leg = (r0: number, r1: number, col: string) => { const g = cyl(r1, r0, 1, 8); g.translate(0, 0.5, 0); return propGeometry([[g, col, [0, 0, 0]]]); };
  return {'h-body': propGeometry(body), 'h-neck': propGeometry(neck).scale(1.4, 1.04, 1.2), 'h-head': propGeometry(head).scale(1.4, 1.04, 1.2).translate(0, -0.593, -0.48).scale(1.35, 1.4, 1.35).translate(0, 0.593, 0.48), 'h-tail': propGeometry(tail).scale(1.35, 1.2, 1.3), 'h-thigh': leg(0.18, 0.088, c), 'h-shin': leg(0.08, 0.062, tone(c, 0.62)), 'h-hoof': propGeometry([[cyl(0.074, 0.098, 0.1, 10), '#2a2322', [0, 0.045, 0.015]]])};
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
