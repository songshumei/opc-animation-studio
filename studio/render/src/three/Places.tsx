import React, {useMemo} from 'react';
import * as THREE from 'three';
import {Glow, Instances, propGeometry, rng} from './kit';

/**
 * Rooms and streets for the 3D figures (library/places.toml: `three`, `room`).
 * A room is seen from inside: its walls and ceiling have one side only, so a camera that stands back through the near wall
 * still looks in, and a camera that turns round finds the wall there. x: left - right, z: back wall (minus) - front wall (plus).
 */
export type Ext = {x: number; z0: number; z1: number};   // how far people stand from the middle: sideways, to the back, to the front
export type Room = {hw: number; back: number; front: number; h: number; dais?: {hw: number; z0: number; z1: number; h: number}};
type It = {x: number; y?: number; z: number; ry?: number; s?: number};
type Col = [THREE.BufferGeometry, string, number[]?, number[]?, number[]?];

/** the room of a place; it grows when more people stand in it than it holds */
export const roomOf = (place: any, e: Ext): Room | null => {
  if (!place?.room) return null;
  const [w, d, h] = place.room, hw = Math.max(w / 2, e.x + 1.4), raised = place.three?.includes('dais'), back = -Math.max(d * 0.6, -e.z0 + 1.2), front = Math.max(d * 0.4, e.z1 + 1);
  return {hw, back, front, h, ...(raised && {dais: {hw: 2.9, z0: back + 0.35, z1: back + 3.5, h: 0.36}})};
};
/** the height of the floor: whoever walks up to the dais goes up */
export const floorAt = (r: Room | null, x: number, z: number) => {
  const d = r?.dais; if (!d) return 0;
  const c = (v: number) => Math.max(0, Math.min(1, v));
  return d.h * c((d.z1 + 0.6 - z) / 0.6) * c((d.hw + 0.35 - Math.abs(x)) / 0.35);
};

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (a: number, b: number, h: number, n = 8, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
const P = (parts: Col[]) => propGeometry(parts as any);
/** a hipped roof: eaves w x d, ridge rw long, h high, standing on y = 0 */
const hip = (w: number, d: number, h: number, rw: number) => {
  const g = box(w, h, d), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, Math.sign(p.getX(i)) * rw / 2, p.getY(i), p.getZ(i) * 0.04);
  g.translate(0, h / 2, 0); g.computeVertexNormals(); return g;
};
/** cloth hanging in folds, w x h, top at y = 0; `swag` = how much longer the sides hang than the middle */
const drape = (w: number, h: number, folds: number, deep: number, swag = 0) => {
  const g = new THREE.PlaneGeometry(w, h, folds * 4, swag ? 6 : 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w, v = 0.5 - p.getY(i) / h; p.setXYZ(i, p.getX(i), -v * h * (1 - swag * Math.cos(u * Math.PI)), Math.sin(u * folds * Math.PI * 2) * deep * (0.4 + 0.6 * v)); }
  g.computeVertexNormals(); return g;
};
const tex = (w: number, h: number, rx: number, ry: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!, rng(7));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
};
const Inst: React.FC<{geo: THREE.BufferGeometry; items: It[]}> = ({geo, items}) => items.length ? <Instances geo={geo} items={items} cast /> : null;

// ---------------- what stands in a room ----------------
const D = '#3b2620', RED = '#8a2f26', GOLD = '#c79a48', BRONZE = '#8f6f3a';
const lampGeo = () => P([[cyl(0.2, 0.15, 0.05, 14), BRONZE, [0, 0.03, 0]], [cyl(0.025, 0.045, 1.12, 8), BRONZE, [0, 0.6, 0]], [new THREE.SphereGeometry(0.05, 8, 6), GOLD, [0, 0.62, 0]],
  ...[0, 1, 2].map((i): Col => [cyl(0.012, 0.012, 0.2, 5), BRONZE, [Math.sin(i * 2.09) * 0.06, 1.2, Math.cos(i * 2.09) * 0.06], [Math.cos(i * 2.09) * 0.6, 0, -Math.sin(i * 2.09) * 0.6]]), [cyl(0.15, 0.12, 0.06, 14), BRONZE, [0, 1.3, 0]]]);
const flameGeo = () => P([[new THREE.ConeGeometry(0.045, 0.17, 7), '#ff9a3c', [0, 1.41, 0]], [new THREE.ConeGeometry(0.025, 0.1, 6), '#fff0b0', [0, 1.39, 0.025]]]);
/** a low table to sit at on the floor: w wide, h high */
const lowTable = (w: number, d: number, h: number, top = '#4a231d'): Col[] => [[box(w, 0.045, d), top, [0, h, 0]], [box(w + 0.02, 0.05, 0.05), RED, [0, h + 0.01, d / 2]], [box(w + 0.02, 0.05, 0.05), RED, [0, h + 0.01, -d / 2]],
  ...[-1, 1].flatMap((s) => [-0.3, 0, 0.3].map((z): Col => [box(0.045, h, 0.05), D, [s * (w / 2 - 0.1), h / 2, z * d]])), ...[-1, 1].map((s): Col => [box(0.07, 0.04, d), D, [s * (w / 2 - 0.1), 0.02, 0]])];
/** bamboo slips: a roll lying along x */
const roll = (x: number, y: number, z: number, r: number, l: number, c: string): Col[] => [[cyl(r, r, l, 8), c, [x, y, z], [0, 0, Math.PI / 2]], [cyl(r + 0.004, r + 0.004, 0.02, 8), '#7a2f26', [x + l * 0.25, y, z], [0, 0, Math.PI / 2]], [cyl(r + 0.004, r + 0.004, 0.02, 8), '#7a2f26', [x - l * 0.25, y, z], [0, 0, Math.PI / 2]]];
const slips = (w: number, d: number): Col[] => Array.from({length: Math.round(w / 0.03)}, (_, i): Col => [box(0.024, 0.008, d), i % 3 ? '#d9b978' : '#cba866', [-w / 2 + i * 0.03, 0, 0]]);
const screenGeo = () => {
  const o: Col[] = [];
  for (const k of [-1, 0, 1]) { const a = k * -0.42, x = k * 1.52, z = Math.abs(k) * 0.24, at = (u: number, y: number, dz = 0): number[] => [x + u * Math.cos(a) + dz * Math.sin(a), y, z - u * Math.sin(a) + dz * Math.cos(a)];
    o.push([box(1.56, 1.62, 0.06), '#241a1e', at(0, 0.95), [0, a, 0]], [box(1.36, 1.36, 0.03), '#8f3127', at(0, 0.97, 0.03), [0, a, 0]]);
    for (const [u, y, r] of [[-0.3, 1.25, 0.17], [0.28, 0.98, 0.2], [-0.22, 0.66, 0.15]]) o.push([new THREE.TorusGeometry(r, 0.022, 5, 18, 4.6), GOLD, at(u, y, 0.055), [0, a, k + u * 4]], [new THREE.TorusGeometry(r * 0.45, 0.018, 5, 12, 4.4), GOLD, at(u, y, 0.055), [0, a, 2 + k]]);
    for (const s of [-1, 1]) o.push([box(0.09, 0.16, 0.34), D, at(s * 0.6, 0.08), [0, a, 0]]); }
  return P(o);
};
const shelfGeo = () => {
  const r = rng(5), o: Col[] = [[box(2.1, 2.1, 0.04), '#2c1d19', [0, 1.05, -0.22]]];
  for (const s of [-1, 0, 1]) o.push([box(0.06, 2.15, 0.46), D, [s * 1.03, 1.075, 0]]);
  for (let k = 0; k < 5; k++) { const y = 0.1 + k * 0.5; o.push([box(2.12, 0.05, 0.48), '#4b3026', [0, y, 0]]);
    if (k < 4) for (const s of [-1, 1]) { if (r() < 0.2) { o.push([box(0.5, 0.26, 0.3), k % 2 ? '#5d2a24' : '#2b2226', [s * 0.52, y + 0.155, 0]], [box(0.52, 0.03, 0.32), GOLD, [s * 0.52, y + 0.2, 0]]); continue; }
      for (let i = 0; i < 4; i++) for (let j = 0; j < (r() < 0.5 ? 2 : 1); j++) { const rr = 0.066 + r() * 0.02, c = ['#d6b676', '#c7a25e', '#b98f50'][Math.floor(r() * 3)]; o.push([cyl(rr, rr, 0.36, 8), c, [s * 0.52 + (i - 1.5) * 0.2 + j * 0.09 * (i < 3 ? 1 : -1), y + 0.095 + j * 0.13, 0.03], [Math.PI / 2, 0, 0]], [cyl(0.018, 0.018, 0.365, 6), '#6e4a2a', [s * 0.52 + (i - 1.5) * 0.2 + j * 0.09 * (i < 3 ? 1 : -1), y + 0.095 + j * 0.13, 0.03], [Math.PI / 2, 0, 0]]); } } }
  return P(o);
};
const spearRack = () => { const o: Col[] = [[box(2.3, 0.08, 0.1), D, [0, 1.15, 0]], [box(2.3, 0.08, 0.1), D, [0, 0.35, 0]]];
  for (const s of [-1, 1]) o.push([box(0.09, 1.3, 0.09), D, [s * 1.1, 0.65, 0]], [box(0.09, 0.08, 0.6), D, [s * 1.1, 0.04, 0]]);
  for (let i = 0; i < 7; i++) { const x = -0.9 + i * 0.3, h = 2.25 + (i % 3) * 0.12, ge = i % 2; o.push([cyl(0.02, 0.022, h, 6), '#8a5a30', [x, h / 2, 0.08], [-0.03, 0, 0]], [new THREE.ConeGeometry(0.045, 0.26, 4), '#cfd4da', [x, h + 0.12, 0.05]], [new THREE.ConeGeometry(0.06, 0.12, 6), '#9c2f28', [x, h - 0.05, 0.055]]); if (ge) o.push([box(0.3, 0.07, 0.02), '#cfd4da', [x + 0.13, h - 0.12, 0.05]]); }
  return P(o); };
const armourGeo = (flag: string) => { const o: Col[] = [[cyl(0.04, 0.04, 1.5, 6), D, [0, 0.75, 0]], [box(0.6, 0.06, 0.4), D, [0, 0.03, 0]], [cyl(0.2, 0.26, 0.55, 12), '#4a4650', [0, 1.1, 0]], [cyl(0.27, 0.36, 0.34, 12), '#3d3942', [0, 0.68, 0]], [cyl(0.262, 0.265, 0.05, 12), flag, [0, 0.85, 0]], [new THREE.SphereGeometry(0.17, 12, 8, 0, 7, 0, 1.7), '#55515c', [0, 1.56, 0]], [new THREE.ConeGeometry(0.05, 0.26, 6), flag, [0, 1.84, 0]]];
  for (let k = 0; k < 4; k++) o.push([cyl(0.212 + k * 0.014, 0.216 + k * 0.014, 0.02, 12), GOLD, [0, 1.3 - k * 0.13, 0]]); for (const s of [-1, 1]) o.push([box(0.2, 0.26, 0.28), '#4a4650', [s * 0.27, 1.24, 0], [0, 0, s * 0.35]]); return P(o); };
const mapTable = (flag: string) => { const o: Col[] = [[box(2.3, 0.08, 1.25), '#5a3726', [0, 0.66, 0]], [box(2.1, 0.02, 1.08), '#d8bd8a', [0, 0.71, 0]], [box(1.95, 0.02, 0.94), '#cda973', [0, 0.713, 0]]];
  for (const x of [-1, 1]) for (const z of [-0.5, 0.5]) o.push([box(0.09, 0.64, 0.09), D, [x, 0.32, z]]);
  for (let i = 0; i < 9; i++) o.push([box(0.27, 0.012, 0.05), '#5f8a96', [-0.88 + i * 0.22, 0.727, 0.12 * Math.sin(i * 0.9)], [0, -0.5 * Math.cos(i * 0.9), 0]]);
  for (const [x, z, h] of [[-0.55, -0.3, 0.16], [-0.35, -0.34, 0.11], [0.5, 0.3, 0.14], [0.68, 0.24, 0.1]]) o.push([new THREE.ConeGeometry(0.12, h, 6), '#8a7a58', [x, 0.72 + h / 2, z]]);
  [[-0.7, 0.25], [-0.15, -0.2], [0.15, 0.3], [0.45, -0.22], [0.8, -0.1]].forEach(([x, z], i) => o.push([cyl(0.007, 0.007, 0.24, 4), D, [x, 0.83, z]], [box(0.11, 0.07, 0.008), i < 3 ? flag : '#2f3b46', [x + 0.06, 0.915, z]])); return P(o); };

// ---------------- what stands in a street ----------------
/** an old shop: plinth, posts, a tiled roof, open to the street with a counter */
const shopGeo = (v: number) => {
  const wall = ['#d9c4a0', '#cdb48c', '#dccbb0'][v], w = 5.6, o: Col[] = [[box(w + 0.5, 0.3, 4.6), '#9a9186', [0, 0.15, 0]], [box(w, 2.9, 0.15), wall, [0, 1.75, -1.7]], [box(0.15, 2.9, 3.2), wall, [-w / 2 + 0.05, 1.75, -0.1]], [box(0.15, 2.9, 3.2), wall, [w / 2 - 0.05, 1.75, -0.1]], [box(w, 0.7, 0.14), '#6b4632', [0, 2.95, 1.5]], [hip(w + 1.7, 5.6, 1.75, w * 0.62), '#5a5661', [0, 3.2, 0]], [box(w * 0.64, 0.22, 0.26), '#3f3c46', [0, 4.98, 0]], [box(w + 1.6, 0.1, 5.5), '#45424c', [0, 3.2, 0]]];
  for (let i = 0; i < 15; i++) { const u = -1 + (i / 14) * 2, e = new THREE.Vector3(u * (w / 2 + 0.8), 3.28, 2.76), r = new THREE.Vector3(u * w * 0.3, 4.95, 0.1), m = e.clone().add(r).multiplyScalar(0.5), q = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), r.clone().sub(e).normalize())); o.push([cyl(0.05, 0.06, e.distanceTo(r), 5), '#6d6975', [m.x, m.y, m.z], [q.x, q.y, q.z]]); }
  for (const x of [-w / 2, -w / 6, w / 6, w / 2]) o.push([cyl(0.12, 0.13, 2.9, 8), '#7d3a2c', [x, 1.75, 1.55]]);
  if (v !== 1) o.push([box(w * 0.6, 0.85, 0.5), '#7a5236', [-0.4, 0.72, 1.05]], ...[-1.5, -0.9, -0.3, 0.3, 0.8].map((x, i): Col => [cyl(0.15, 0.11, 0.3 + (i % 2) * 0.1, 9), ['#8a4b2f', '#6f7f86', '#b5803f'][i % 3], [x - 0.1, 1.32, 1.05]]));
  else o.push([box(w / 3 - 0.1, 2.4, 0.1), '#6e4630', [-w / 3, 1.5, 1.5]], [box(w / 3 - 0.1, 2.4, 0.1), '#6e4630', [w / 3, 1.5, 1.5]], [box(w / 3 - 0.2, 2.5, 0.05), '#2a1f20', [0, 1.55, 1.2]]);
  for (let k = 0; k < 3; k++) o.push([box(w - 0.6, 0.07, 0.4), '#5a3b2a', [0, 1.2 + k * 0.6, -1.42]], ...Array.from({length: 8}, (_, i): Col => [box(0.32, 0.26 + ((i * 3 + k) % 3) * 0.05, 0.3), ['#a8452e', '#3f7a78', '#c08a34', '#5d6f9a', '#e2d6bd'][(i * 2 + k + v) % 5], [-2.2 + i * 0.62, 1.38 + k * 0.6, -1.4]]));
  return P(o);
};
const stallGeo = (v: number) => {
  const c = ['#b8583c', '#3f7a78', '#c08a34'][v], o: Col[] = [[box(2.3, 0.08, 1.05), '#8a6242', [0, 0.82, 0]], [box(2.2, 0.72, 0.05), '#6e4c34', [0, 0.44, 0.45]]];
  for (const x of [-1.12, 1.12]) for (const [z, h] of [[-0.55, 2.35], [0.6, 2.0]]) o.push([cyl(0.04, 0.045, h, 6), '#7a5236', [x, h / 2, z]]);
  for (let i = 0; i < 6; i++) o.push([box(0.43, 0.03, 1.65), i % 2 ? '#efe2c6' : c, [-1.075 + i * 0.43, 2.24, 0.06], [0.29, 0, 0]], [box(0.43, 0.17, 0.02), i % 2 ? '#efe2c6' : c, [-1.075 + i * 0.43, 1.92, 0.85]]);
  if (v === 0) for (let i = 0; i < 4; i++) { const x = -0.82 + i * 0.55; o.push([cyl(0.23, 0.17, 0.16, 10), '#a9834f', [x, 0.94, 0.02]]); for (let j = 0; j < 7; j++) o.push([new THREE.SphereGeometry(0.075, 7, 5), ['#d0452f', '#e5a23a', '#7f9f45', '#c9503c'][i], [x + (j ? Math.sin(j) * 0.12 : 0), 1.04 + (j ? 0 : 0.07), 0.02 + (j ? Math.cos(j) * 0.12 : 0)]]); }
  if (v === 1) for (let i = 0; i < 5; i++) { const x = -0.85 + i * 0.43, h = 0.34 + (i % 2) * 0.12, g = ['#7a4a34', '#8f9a8a', '#94623e'][i % 3]; o.push([new THREE.SphereGeometry(0.16, 10, 7), g, [x, 0.86 + h * 0.4, 0], [0, 0, 0], [1, h * 2.2, 1]], [cyl(0.085, 0.07, 0.1, 9), g, [x, 0.9 + h * 0.78, 0]]); }
  if (v === 2) for (let i = 0; i < 9; i++) o.push([cyl(0.09, 0.09, 0.75, 9), ['#a8452e', '#3f6f8a', '#d2b04a', '#6b8f5a', '#8a4f7a'][i % 5], [-0.72 + (i % 5) * 0.36 + (i > 4 ? 0.18 : 0), i > 4 ? 1.1 : 0.95, 0], [Math.PI / 2, 0, 0]]);
  return P(o);
};
/** the market's own tower: two storeys, a drum upstairs that opens and closes the market */
const towerGeo = () => { const o: Col[] = [[box(8, 0.8, 7), '#a08a70', [0, 0.4, 0]], [box(6, 3.4, 5), '#d9c4a0', [0, 2.5, 0]], [box(1.6, 2.4, 0.1), '#3a2522', [0, 2, 2.53]], [hip(8.6, 7.4, 1.3, 5.4), '#5a5661', [0, 4.2, 0]], [box(4.6, 0.2, 3.8), '#6b4632', [0, 5.2, 0]], [hip(7, 6, 1.9, 2.6), '#55515c', [0, 7.7, 0]], [box(2.8, 0.26, 0.3), '#3f3c46', [0, 9.62, 0]], [box(4.6, 0.5, 0.08), '#8a3a2c', [0, 5.6, 1.85]], [cyl(0.62, 0.62, 0.8, 16), '#9c2f28', [0, 6.5, 0.6], [Math.PI / 2, 0, 0]], [cyl(0.56, 0.56, 0.84, 16), '#ead9b8', [0, 6.5, 0.6], [Math.PI / 2, 0, 0]]];
  for (const x of [-2.9, -1, 1, 2.9]) o.push([cyl(0.15, 0.15, 3.4, 8), '#7d3a2c', [x, 2.5, 2.55]]); for (const x of [-2.1, 2.1]) for (const z of [-1.7, 1.7]) o.push([cyl(0.13, 0.13, 2.6, 8), '#7d3a2c', [x, 6.4, z]]); return P(o); };
const signGeo = (c: string) => { const o: Col[] = [[cyl(0.045, 0.055, 3.5, 6), '#7a5236', [0, 1.75, 0]], [box(0.95, 0.05, 0.05), '#7a5236', [0.45, 3.35, 0]], [box(0.6, 1.35, 0.03), c, [0.5, 2.63, 0]], [box(0.62, 0.08, 0.04), '#f0e2c0', [0.5, 3.2, 0]], [new THREE.TorusGeometry(0.16, 0.025, 5, 16), '#f0e2c0', [0.5, 2.7, 0.02]], [new THREE.TorusGeometry(0.16, 0.025, 5, 16), '#f0e2c0', [0.5, 2.7, -0.02]]]; for (const x of [0.28, 0.5, 0.72]) o.push([new THREE.ConeGeometry(0.1, 0.18, 3), c, [x, 1.88, 0], [Math.PI, 0, 0]]); return P(o); };
/** a shop of today: glass front, awning, a sign without writing, flats above */
const modernGeo = (v: number) => { const c = ['#c9b8a4', '#a9b4bd', '#c98f72', '#b9b2a6'][v], a = ['#c8503f', '#3f7f86', '#e0a63c', '#5c7a52'][v], H = [9.4, 12.6, 7.8, 11][v], o: Col[] = [[box(8, H, 8), c, [0, H / 2, -4]], [box(8.1, 0.3, 8.1), '#8a857e', [0, H + 0.1, -4]], [box(7.4, 2.7, 0.1), '#2f4652', [0, 1.55, 0.03]], [box(7.6, 0.75, 0.16), a, [0, 3.4, 0.08]], [box(3.2, 0.28, 0.06), '#f6efe2', [-0.2, 3.4, 0.18]], [box(1.1, 2.4, 0.06), '#7fa3ae', [2.4, 1.3, 0.1]], [box(8, 0.2, 0.12), '#7c766e', [0, 0.1, 0.06]]];
  for (const x of [-3.7, -1.3, 1.75, 3.05, 3.7]) o.push([box(0.1, 2.8, 0.12), '#e8e2d8', [x, 1.5, 0.08]]);
  for (const [x, k] of [[-3, 0], [-2.2, 1], [0, 2], [0.8, 3]]) o.push([box(0.5, 0.6 + (k % 2) * 0.35, 0.03), ['#d9a14a', '#b9583f', '#e6dcc8', '#6f9a8a'][k], [x, 1.05, 0.1]]);
  for (let i = 0; i < 8; i++) o.push([box(0.95, 0.05, 1.3), i % 2 ? '#f4ecdd' : a, [-3.33 + i * 0.95, 2.86, 0.68], [0.32, 0, 0]]);
  for (let y = 5; y < H - 1.2; y += 2.4) for (const x of [-2.7, 0, 2.7]) o.push([box(1.5, 1.4, 0.06), '#e8e2d8', [x, y, 0.03]], [box(1.3, 1.2, 0.08), (x + y * 3) % 2 > 1 ? '#5f7d8c' : '#7d9aa6', [x, y, 0.04]], [box(1.6, 0.1, 0.3), '#8a857e', [x, y - 0.75, 0.12]]);
  return P(o); };
/** a yard on an old street: a rammed-earth wall with tiles on top, a gate with its own roof, the house behind. 10 wide, the wall at z = 0, the street before it */
const yardGeo = (v: number) => {
  const wall = ['#b8976c', '#d9cbb2', '#ab8a62'][v], TILE = '#5a5661', RIDGE = '#3f3c46', gx = [0, 1.6, -1.4][v], gw = 2, o: Col[] = [], L = -5 - (gx - gw / 2 - 0.2), Rr = 5 - (gx + gw / 2 + 0.2);
  for (const [len, x] of [[-L, -5 - L / 2], [Rr, 5 - Rr / 2]]) { o.push([box(len, 2.3, 0.42), wall, [x, 1.15, 0]], [box(len + 0.02, 0.35, 0.5), '#8f8373', [x, 0.17, 0]], [hip(len + 0.1, 1.0, 0.34, len), TILE, [x, 2.3, 0]], [box(len, 0.1, 0.16), RIDGE, [x, 2.64, 0]]);
    if (v !== 1) for (let y = 0.6; y < 2.2; y += 0.32) o.push([box(len, 0.022, 0.43), '#957550', [x, y, 0]]); }
  for (const s of [-1, 1]) o.push([box(0.26, 2.9, 0.5), '#6e4030', [gx + s * (gw / 2 + 0.07), 1.45, 0]], [box(0.34, 0.3, 0.7), '#8f8b84', [gx + s * (gw / 2 + 0.07), 0.15, 0.1]]);
  o.push([box(gw + 0.9, 0.3, 0.5), '#5e3628', [gx, 2.72, 0]], [hip(gw + 2.3, 2.7, 0.95, gw + 0.5), TILE, [gx, 2.92, 0]], [box(gw + 2.2, 0.09, 2.6), '#45424c', [gx, 2.92, 0]], [box(gw + 0.6, 0.18, 0.22), RIDGE, [gx, 3.9, 0]], [box(gw + 0.5, 0.16, 1.5), '#a59c8f', [gx, 0.08, 0.75]]);
  if (v === 2) o.push(...[-1, 1].map((s): Col => [box(0.95, 2.5, 0.07), '#7a3a2a', [gx + s * (gw / 2 - 0.1), 1.35, -0.5], [0, s * 1.35, 0]]), [box(gw, 2.6, 0.05), '#6b5a48', [gx, 1.3, -2.6]]);   // stands open: the screen wall inside
  else o.push(...[-1, 1].flatMap((s): Col[] => [[box(gw / 2 - 0.02, 2.5, 0.09), '#6b3226', [gx + s * gw / 4, 1.32, -0.05]], [new THREE.TorusGeometry(0.075, 0.014, 5, 14), '#b08a48', [gx + s * 0.22, 1.3, 0.02]], [box(gw / 2 - 0.1, 0.09, 0.03), '#4a221a', [gx + s * gw / 4, 2.1, 0.0]], [box(gw / 2 - 0.1, 0.09, 0.03), '#4a221a', [gx + s * gw / 4, 0.6, 0.0]]]));
  const hx = [-0.6, 0.4, 0.8][v], hw = [7.6, 6.6, 8.2][v];
  o.push([box(hw, 3.1, 4.4), '#cdb896', [hx, 1.55, -7]], [box(hw + 0.05, 0.3, 0.1), '#6b4632', [hx, 2.95, -4.78]], ...[-0.5, -0.17, 0.17, 0.5].map((u): Col => [box(0.2, 3.1, 0.12), '#7d3a2c', [hx + u * hw * 0.98, 1.55, -4.76]]), [hip(hw + 1.6, 6.4, 2.1, hw * 0.66), TILE, [hx, 3.1, -7]], [box(hw + 1.5, 0.1, 6.3), '#45424c', [hx, 3.1, -7]], [box(hw * 0.68, 0.24, 0.28), RIDGE, [hx, 5.24, -7]]);
  return P(o);
};
const oldTree = () => P([[cyl(0.13, 0.24, 2.7, 8), '#6b5140', [0, 1.35, 0], [0, 0, 0.05]], [cyl(0.06, 0.11, 1.5, 6), '#6b5140', [0.42, 3.0, 0.1], [0.1, 0, -0.75]], [cyl(0.06, 0.1, 1.4, 6), '#6b5140', [-0.45, 3.0, -0.1], [0, 0, 0.8]], [new THREE.IcosahedronGeometry(1.45, 1), '#7d9a58', [0, 4.35, 0], [0, 0, 0], [1.1, 0.8, 1.1]], [new THREE.IcosahedronGeometry(1.05, 1), '#8aa864', [1.1, 3.75, 0.3], [0, 0, 0], [1, 0.75, 1]], [new THREE.IcosahedronGeometry(1.0, 1), '#6f8c4e', [-1.1, 3.8, -0.2], [0, 0, 0], [1, 0.75, 1]], [new THREE.IcosahedronGeometry(0.8, 1), '#94b06c', [0.2, 4.1, 1.0], [0, 0, 0], [1, 0.7, 1]]]);
const wellGeo = () => { const o: Col[] = [[box(1.9, 0.12, 1.9), '#9a9186', [0, 0.06, 0]], [cyl(0.36, 0.36, 0.02, 14), '#1d2226', [0, 0.45, 0]]];
  for (const s of [-1, 1]) { o.push([box(1.1, 0.55, 0.16), '#a89f92', [0, 0.38, s * 0.47]], [box(0.16, 0.55, 1.1), '#b3aa9c', [s * 0.47, 0.38, 0]], [cyl(0.05, 0.06, 2.0, 7), '#6b4632', [s * 0.72, 1.1, 0]]); }
  o.push([cyl(0.09, 0.09, 1.2, 10), '#8a5a30', [0, 1.75, 0], [0, 0, Math.PI / 2]], [cyl(0.03, 0.03, 1.6, 6), '#5a3a20', [0, 1.75, 0], [0, 0, Math.PI / 2]], [cyl(0.01, 0.01, 0.95, 5), '#d9c79a', [0.1, 1.27, 0.09]], [cyl(0.14, 0.11, 0.24, 10), '#7a5236', [0.1, 0.72, 0.09]], [box(0.05, 0.4, 0.05), '#5a3a20', [0.84, 1.6, 0]]); return P(o); };
/** a cart with two wheels, shafts on the ground */
const cartGeo = () => { const W = '#8a6242', K = '#5a3a28', o: Col[] = [[box(1.7, 0.09, 1.15), W, [0, 0.86, 0], [0, 0, 0.14]], ...[-1, 1].flatMap((s): Col[] => [[box(1.7, 0.36, 0.05), W, [0, 1.06, s * 0.55], [0, 0, 0.14]], [cyl(0.035, 0.045, 2.9, 7), K, [-1.55, 0.5, s * 0.42], [0, 0, Math.PI / 2 - 0.36 + 0.02]]]), [cyl(0.05, 0.05, 1.6, 8), K, [0.05, 0.7, 0], [Math.PI / 2, 0, 0]]];
  for (const s of [-1, 1]) { o.push([new THREE.TorusGeometry(0.64, 0.05, 6, 26), K, [0.05, 0.7, s * 0.74]], [cyl(0.11, 0.11, 0.2, 10), K, [0.05, 0.7, s * 0.74], [Math.PI / 2, 0, 0]]); for (let i = 0; i < 8; i++) o.push([box(0.04, 1.26, 0.04), W, [0.05, 0.7, s * 0.74], [0, 0, i * Math.PI / 8]]); }
  for (const [x, z, r, y] of [[0.35, 0.2, 0.24, 1.2], [0.4, -0.25, 0.22, 1.2], [-0.15, 0, 0.25, 1.12]]) o.push([new THREE.SphereGeometry(r, 9, 7), '#c9b083', [x, y, z], [0, 0, 0.2], [1.15, 0.85, 1]]); return P(o); };
const carGeo = (c: string) => { const cab = box(2.2, 0.62, 1.5), p = cab.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setX(i, p.getX(i) * 0.72); cab.computeVertexNormals(); const win = cab.clone(); win.scale(0.93, 0.8, 1.02);
  const o: Col[] = [[box(4.2, 0.62, 1.72), c, [0, 0.66, 0]], [box(3.9, 0.2, 1.74), '#2b2d33', [0, 0.38, 0]], [cab, c, [-0.15, 1.27, 0]], [win, '#35505e', [-0.15, 1.27, 0]], [box(0.09, 0.62, 1.55), c, [-0.15, 1.27, 0]], [box(0.05, 0.16, 1.3), '#fff3c8', [2.1, 0.75, 0]], [box(0.05, 0.14, 1.4), '#c0392b', [-2.1, 0.78, 0]]];
  for (const x of [-1.3, 1.3]) for (const z of [-0.8, 0.8]) o.push([cyl(0.35, 0.35, 0.24, 14), '#1f2024', [x, 0.35, z], [Math.PI / 2, 0, 0]], [cyl(0.18, 0.18, 0.26, 10), '#b9bdc2', [x, 0.35, z], [Math.PI / 2, 0, 0]]); return P(o); };
const treeGeo = () => P([[cyl(0.09, 0.14, 2.4, 7), '#7a5a44', [0, 1.2, 0]], [new THREE.IcosahedronGeometry(1.15, 1), '#6f9a58', [0, 3.2, 0]], [new THREE.IcosahedronGeometry(0.85, 1), '#7ea864', [0.65, 2.85, 0.3]], [new THREE.IcosahedronGeometry(0.8, 1), '#628c4f', [-0.6, 3.0, -0.25]], [box(1.2, 0.12, 1.2), '#8a857e', [0, 0.06, 0]]]);
const postGeo = () => P([[cyl(0.05, 0.09, 5.4, 8), '#4b5158', [0, 2.7, 0]], [box(0.08, 0.08, 1.5), '#4b5158', [0, 5.38, -0.7]], [box(0.26, 0.1, 0.6), '#e9edf0', [0, 5.32, -1.35]], [cyl(0.15, 0.17, 0.4, 8), '#3b4046', [0, 0.2, 0]]]);

const Flames: React.FC<{at: It[]; f: number; geo: THREE.BufferGeometry; y?: number; size?: number}> = ({at, f, geo, y = 1.42, size = 1}) => <>
  <Instances geo={geo} items={at.map((b, i) => ({...b, y: (b.y ?? 0) + (y - 1.42), s: 1 + 0.1 * Math.sin(f * 0.5 + i * 2)}))} />
  {at.map((b, i) => <Glow key={i} pos={[b.x, (b.y ?? 0) + y, b.z]} size={(1.25 + 0.1 * Math.sin(f * 0.37 + i * 1.7)) * size} color="#ffb060" opacity={0.42} />)}
</>;

export const RoomParts: React.FC<{kinds: string[]; room: Room; f: number; flag: string; colors?: string[]; open?: boolean}> = ({kinds, room, f, flag, colors, open}) => {
  const {hw, back, front, h} = room, has = (k: string) => kinds.includes(k), w = hw * 2, d = front - back, mz = (front + back) / 2, tent = has('canvas'), mats = has('mats');
  const [low, high, wood, floor] = colors ?? ['#7a4a38', '#b98f68', '#4b2c22', '#7a5644'];
  const G = useMemo(() => ({lamp: lampGeo(), flame: flameGeo(), screen: screenGeo(), shelf: shelfGeo(), rack: spearRack(), armour: armourGeo(flag), map: mapTable(flag),
    column: P([[cyl(0.24, 0.26, h, 14), RED, [0, h / 2, 0]], [cyl(0.36, 0.42, 0.18, 14), '#a59a8c', [0, 0.09, 0]], [cyl(0.265, 0.27, 0.3, 14), '#2c2024', [0, h * 0.86, 0]], [cyl(0.275, 0.275, 0.05, 14), GOLD, [0, h * 0.82, 0]], [cyl(0.275, 0.275, 0.05, 14), GOLD, [0, h * 0.9, 0]], [box(0.9, 0.2, 0.34), D, [0, h - 0.28, 0]]]),
    dais: P([[box(5.8, 0.36, 3.15), '#6e2f28', [0, 0.18, 1.575]], [box(5.86, 0.07, 3.2), '#2b1f22', [0, 0.335, 1.575]], [box(2.6, 0.18, 0.4), '#5a2a24', [0, 0.09, 3.34]], [box(3.2, 0.02, 2.2), '#c9a869', [0, 0.38, 1.5]], [box(3.0, 0.022, 2.0), '#b8935a', [0, 0.382, 1.5]], ...[-1, 1].map((s): Col => [box(0.12, 0.026, 2.2), '#7a2f26', [s * 1.54, 0.382, 1.5]])]),
    table: P(lowTable(1.7, 0.55, 0.34)),
    desk: P([...lowTable(1.9, 0.68, 0.36), ...slips(0.62, 0.3).map(([g, c, p]): Col => [g, c, [p![0] - 0.08, 0.392, 0.03]]), ...roll(-0.62, 0.43, -0.12, 0.048, 0.34, '#c7a25e'), ...roll(-0.6, 0.43, 0.02, 0.048, 0.34, '#d6b676'), ...roll(-0.61, 0.51, -0.05, 0.048, 0.34, '#cba866'), [box(0.2, 0.035, 0.14), '#2a2a30', [0.45, 0.4, 0.08]], [cyl(0.055, 0.045, 0.13, 10), '#6f8f86', [0.68, 0.45, -0.1]], ...[-1, 1].map((s): Col => [cyl(0.008, 0.008, 0.26, 5), '#8a5a30', [0.68 + s * 0.02, 0.55, -0.1], [0, 0, s * -0.18]])]),
    mat: P([[box(2.2, 0.022, 1.25), '#c6a96c', [0, 0.012, 0]], [box(0.1, 0.028, 1.27), '#6e3a30', [-1.06, 0.013, 0]], [box(0.1, 0.028, 1.27), '#6e3a30', [1.06, 0.013, 0]]]),
    cushion: P([[box(0.62, 0.07, 0.62), '#8a3a30', [0, 0.05, 0]], [box(0.5, 0.075, 0.5), '#a5503e', [0, 0.052, 0]]]),
    couch: P([[box(2.2, 0.26, 1.0), '#4a2a22', [0, 0.13, 0]], [box(2.1, 0.05, 0.92), '#b8935a', [0, 0.28, 0]], [box(1.5, 0.04, 0.8), '#6b4a3a', [0, 0.31, 0]]]),
    brz: P([[cyl(0.36, 0.22, 0.26, 10), '#3b3034', [0, 0.62, 0]], ...[0, 1, 2].map((i): Col => [cyl(0.03, 0.03, 0.62, 5), '#2c2428', [Math.sin(i * 2.09) * 0.22, 0.31, Math.cos(i * 2.09) * 0.22], [Math.cos(i * 2.09) * -0.2, 0, Math.sin(i * 2.09) * 0.2]]), [new THREE.DodecahedronGeometry(0.2, 0), '#d8552c', [0, 0.72, 0], [0, 0, 0], [1.3, 0.4, 1.3]]]),
    fire: P([[new THREE.ConeGeometry(0.17, 0.5, 7), '#ff8a3a', [0, 1.6, 0]], [new THREE.ConeGeometry(0.1, 0.34, 7), '#ffe08a', [0, 1.54, 0.07]]]),
  }), [flag, h]);
  const T = useMemo(() => {
    const wall = (n: number) => tex(256, 256, n, 1, (g, r) => { const q = g.createLinearGradient(0, 0, 0, 256); q.addColorStop(0, high); q.addColorStop(1, low); g.fillStyle = q; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 60; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,240,220,0.03)' : 'rgba(40,15,0,0.022)'; g.beginPath(); g.ellipse(r() * 256, r() * 256, 12 + r() * 40, 8 + r() * 22, r() * 3, 0, 7); g.fill(); } });
    const ground = tent ? tex(256, 256, w / 3, d / 3, (g, r) => { g.fillStyle = floor; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,225,180,0.07)' : 'rgba(20,8,0,0.09)'; g.fillRect(r() * 256, r() * 256, 1 + r() * 5, 1 + r() * 2); } })
      : tex(256, 256, w * 3 / 2.4, d * 3 / 2.4, (g, r) => { g.fillStyle = '#0005'; const c = new THREE.Color(floor); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = '#' + c.clone().offsetHSL(0, 0, (r() - 0.5) * 0.035).getHexString(); g.fillRect(i * 64, j * 64, 64, 64); g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(i * 64, j * 64, 64, 1.5); g.fillRect(i * 64, j * 64, 1.5, 64); } });
    // paper windows and doors: light behind a lattice
    const lat = (nx: number, ny: number) => tex(256, 256, 1, 1, (g) => { const q = g.createLinearGradient(0, 0, 0, 256); q.addColorStop(0, '#fff3cf'); q.addColorStop(1, '#f0d59a'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); g.fillStyle = wood; for (let i = 0; i <= nx; i++) g.fillRect((i / nx) * 248, 0, 8, 256); for (let j = 0; j <= ny; j++) g.fillRect(0, (j / ny) * 248, 256, 8); });
    return {wx: wall(Math.round(w / 3)), wz: wall(Math.round(d / 3)), ground, window: lat(6, 6), door: lat(4, 9)};
  }, [w, d, low, high, wood, floor, tent]);
  const cloth = useMemo(() => ({val: drape(1, 0.62, 5, 0.03, 0.35), back: drape(w, h, Math.round(w / 0.55), 0.05), side: drape(d, h, Math.round(d / 0.55), 0.05), roof: (() => {   // a hipped roof, seen from below
    const r = Math.max(0.6, hw - d / 2), y1 = h + Math.min(hw, d / 2) * 0.42, A = [-hw, h, back], B = [hw, h, back], C = [hw, h, front], E = [-hw, h, front], L = [-r, y1, mz], R = [r, y1, mz], g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([A, B, R, A, R, L, C, E, L, C, L, R, B, C, R, E, A, L].flat(), 3)); g.computeVertexNormals(); return g; })()}), [w, d, h, hw, back, front, mz]);
  const at = useMemo(() => {
    const cols: It[] = []; for (let z = back + 1.1; z <= front - 1.6; z += 3.1) for (const s of [-1, 1]) cols.push({x: s * (hw - 1.7), z});
    const lamps: It[] = has('dais') ? [-1, 1].flatMap((s) => [{x: s * 3.5, z: back + 2.6}, {x: s * (hw - 1.05), z: back + 5.8}, {x: s * (hw - 1.05), z: back + 1.1}]) : tent ? [{x: -1.9, z: back + 1.1}, {x: 1.9, z: back + 1.1}] : [{x: 1.35, z: back + 1.55}, {x: -(hw - 0.55), z: back + 2.9}];
    const posts: It[] = []; for (let x = -hw; x <= hw + 0.01; x += w / Math.max(2, Math.round(w / 2.6))) posts.push({x, z: back + 0.04}); const sp: It[] = []; for (let z = back; z <= front + 0.01; z += d / Math.max(2, Math.round(d / 2.6))) sp.push({x: -hw + 0.04, z}, {x: hw - 0.04, z});
    const shelves: It[] = []; for (let x = 2.55; x + 1.05 <= hw; x += 2.25) shelves.push({x, z: back + 0.32}, {x: -x, z: back + 0.32}); shelves.push({x: hw - 0.32, z: back + 2.3, ry: -Math.PI / 2});
    const M: It[] = [{x: 0, z: back + 1.75, s: 1.35}, {x: -1.3, z: back + 3.9}, {x: 1.3, z: back + 3.9}];
    return {cols, lamps, posts, side: sp, shelves, mats: M, tent: [-1, 1].flatMap((s) => [{x: s * hw * 0.5, z: back + 0.5}, {x: s * (hw - 0.35), z: mz}]), brz: [-1, 1].map((s) => ({x: s * (hw - 1.3), z: back + d * 0.52}))};
  }, [hw, back, front, kinds.join()]);
  const post = useMemo(() => P([[box(0.2, h, 0.2), wood, [0, h / 2, 0]]]), [h, wood]);
  const pole = useMemo(() => P([[cyl(0.07, 0.08, h + 0.7, 8), '#7a4f30', [0, (h + 0.7) / 2, 0]], [cyl(0.09, 0.09, 0.08, 8), RED, [0, h * 0.62, 0]]]), [h]);
  const mat = (map: THREE.Texture) => <meshStandardMaterial map={map} roughness={0.95} />;
  const rails = (len: number, ry: number, x: number, z: number) => [0.5, h * 0.62, h - 0.12].map((y, i) => <mesh key={`${x}${z}${i}`} position={[x, y, z]} rotation={[0, ry, 0]} receiveShadow><boxGeometry args={[len, i === 2 ? 0.26 : 0.12, 0.1]} /><meshStandardMaterial color={wood} roughness={0.9} /></mesh>);
  // on the near wall everything is flat and seen from inside only: a camera may stand behind it
  const face = (a: number, b: number, x: number, y: number, c: string) => <mesh position={[x, y, front - 0.06]} rotation={[0, Math.PI, 0]}><planeGeometry args={[a, b]} /><meshStandardMaterial color={c} roughness={0.9} /></mesh>;
  const hall = !tent, canvas = <meshStandardMaterial color={high} roughness={1} />;
  return <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, mz]} receiveShadow><planeGeometry args={[w * 3, d * 3]} /><meshStandardMaterial map={T.ground} roughness={0.8} /></mesh>
    {has('hall') && <>
      <mesh position={[0, h / 2, back]} receiveShadow><planeGeometry args={[w, h]} />{mat(T.wx)}</mesh>
      <mesh position={[-hw, h / 2, mz]} rotation={[0, Math.PI / 2, 0]} receiveShadow><planeGeometry args={[d, h]} />{mat(T.wz)}</mesh>
      <mesh position={[hw, h / 2, mz]} rotation={[0, -Math.PI / 2, 0]} receiveShadow><planeGeometry args={[d, h]} />{mat(T.wz)}</mesh>
      <mesh position={[0, h / 2, front]} rotation={[0, Math.PI, 0]}><planeGeometry args={[w, h]} />{mat(T.wx)}</mesh>
      {[-1.5, -0.5, 0.5, 1.5].map((k) => <mesh key={k} position={[k * 1.15, 1.35, front - 0.09]} rotation={[0, Math.PI, 0]}><planeGeometry args={[1.1, 2.7]} /><meshBasicMaterial map={T.door} color="#e8d2a8" /></mesh>)}
      {[0.5, h * 0.62, h - 0.12].map((y, i) => <React.Fragment key={i}>{face(w, i === 2 ? 0.26 : 0.12, 0, y, wood)}</React.Fragment>)}{at.posts.filter((p) => Math.abs(p.x) > 2.4).map((p) => <React.Fragment key={p.x}>{face(0.2, h, p.x, h / 2, wood)}</React.Fragment>)}{face(4.9, 0.2, 0, 2.78, wood)}{[-1, 1].map((s) => <React.Fragment key={s}>{face(0.2, 2.8, s * 2.4, 1.4, wood)}</React.Fragment>)}
      <Inst geo={post} items={at.posts} /><Inst geo={post} items={at.side} />
      {rails(w, 0, 0, back + 0.04)}{rails(d, Math.PI / 2, -hw + 0.03, mz)}{rails(d, Math.PI / 2, hw - 0.03, mz)}
      {!open && <><mesh position={[0, h, mz]} rotation={[Math.PI / 2, 0, 0]}><planeGeometry args={[w, d]} /><meshStandardMaterial color={wood} roughness={1} /></mesh>
        {Array.from({length: Math.floor(d / 1.55)}, (_, i) => <mesh key={i} position={[0, h - 0.14, back + 0.8 + i * 1.55]}><boxGeometry args={[w, 0.26, 0.24]} /><meshStandardMaterial color="#6a3a2a" roughness={0.9} /></mesh>)}</>}
    </>}
    {tent && <>
      <mesh geometry={cloth.back} position={[0, h, back]} receiveShadow>{canvas}</mesh>
      <mesh geometry={cloth.side} position={[-hw, h, mz]} rotation={[0, Math.PI / 2, 0]} receiveShadow>{canvas}</mesh>
      <mesh geometry={cloth.side} position={[hw, h, mz]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>{canvas}</mesh>
      <mesh position={[0, h / 2, front]} rotation={[0, Math.PI, 0]}><planeGeometry args={[w, h]} />{canvas}</mesh>
      {face(w, 0.34, 0, h - 0.17, flag)}{[-1, 1].map((s) => <React.Fragment key={s}>{face(0.13, h, s * hw * 0.55, h / 2, '#7a4f30')}</React.Fragment>)}
      <mesh position={[0, 1.15, front - 0.12]} rotation={[0, Math.PI, 0]}><planeGeometry args={[1.7, 2.3]} /><meshBasicMaterial color="#f3d9a4" /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * 1.05, (h - 0.35) / 2, front - 0.16]} rotation={[0, Math.PI, 0]}><planeGeometry args={[0.7, h - 0.35]} /><meshStandardMaterial color={flag} /></mesh>)}
      {[[w, 0, 0, back + 0.09], [d, Math.PI / 2, -hw + 0.09, mz], [d, Math.PI / 2, hw - 0.09, mz]].map(([l, r, x, z], i) => <mesh key={i} position={[x, h - 0.17, z]} rotation={[0, r, 0]}><boxGeometry args={[l, 0.34, 0.03]} /><meshStandardMaterial color={flag} roughness={0.9} /></mesh>)}
      {!open && <mesh geometry={cloth.roof}><meshStandardMaterial color={high} roughness={1} emissive={high} emissiveIntensity={0.12} side={THREE.FrontSide} /></mesh>}
      <Inst geo={pole} items={at.tent} />
    </>}
    {has('columns') && <Inst geo={G.column} items={at.cols} />}
    {has('curtains') && Array.from({length: 5}, (_, i) => <mesh key={i} geometry={cloth.val} position={[(i - 2) * (w - 3.4) / 5, h - 0.3, back + 1.0]} scale={[(w - 3.4) / 5, 1.6, 1]}><meshStandardMaterial color={i % 2 ? '#7a2c28' : '#8f3a30'} side={THREE.DoubleSide} roughness={0.95} /></mesh>)}
    {has('dais') && <><Inst geo={G.dais} items={[{x: 0, z: back + 0.35}]} /><Inst geo={G.table} items={[{x: 0, y: 0.38, z: back + 2.85}]} /></>}
    {has('screen') && <Inst geo={G.screen} items={[{x: 0, y: room.dais?.h ?? 0, z: back + 0.6}]} />}
    {has('window') && <><mesh position={[0, 1.75, back + 0.06]}><planeGeometry args={[2.5, 1.45]} /><meshBasicMaterial map={T.window} /></mesh>{[[0, 2.52, 2.7, 0.12], [0, 0.98, 2.7, 0.12], [-1.3, 1.75, 0.12, 1.6], [1.3, 1.75, 0.12, 1.6]].map(([x, y, a, b], i) => <mesh key={i} position={[x, y, back + 0.09]}><boxGeometry args={[a, b, 0.12]} /><meshStandardMaterial color={wood} /></mesh>)}
      <mesh position={[-hw + 0.06, 1.75, 0]} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[2, 1.45]} /><meshBasicMaterial map={T.window} /></mesh></>}
    {has('shelves') && <Inst geo={G.shelf} items={at.shelves} />}
    {mats && <Inst geo={G.mat} items={at.mats} />}
    {has('desk') && <><Inst geo={G.desk} items={[{x: 0, z: back + 2.05}]} /><Inst geo={G.cushion} items={[{x: 0, z: back + 1.35}]} /></>}
    {has('lamps') && <><Inst geo={G.lamp} items={at.lamps} /><Flames at={at.lamps} f={f} geo={G.flame} />{at.lamps.slice(0, 2).map((b, i) => <pointLight key={i} position={[b.x, 1.7, b.z + 0.25]} color="#ffb366" intensity={hall ? 5 : 4} distance={9} />)}</>}
    {has('map-table') && <Inst geo={G.map} items={[{x: 0, z: back + 2.75}]} />}
    {has('couch') && <Inst geo={G.couch} items={[{x: 0, z: back + 0.85}]} />}
    {has('arms') && <><Inst geo={G.rack} items={[{x: -(hw - 0.75), z: back + 2.2, ry: Math.PI / 2 - 0.25}, {x: hw - 0.75, z: back + 2.2, ry: -Math.PI / 2 + 0.25}]} /><Inst geo={G.armour} items={[{x: -(hw * 0.5 + 0.55), z: back + 0.8, ry: 0.3}, {x: hw * 0.5 + 0.55, z: back + 0.8, ry: -0.3}]} /></>}
    {has('coals') && <><Inst geo={G.brz} items={at.brz} /><Flames at={at.brz} f={f} geo={G.fire} y={0.72} size={1.7} /></>}
  </group>;
};

/** a street runs left and right behind the people, another row of houses stands behind the camera. lane = how far the front of the stalls is from the middle */
export const StreetParts: React.FC<{kinds: string[]; e: Ext; f: number}> = ({kinds, e, f}) => {
  const has = (k: string) => kinds.includes(k), old = has('shops'), now = has('blocks'), yards = has('lanes'), side = Math.max(4.8, -e.z0 + 2.4), over = Math.max(11, e.z1 + 6);
  const lane = Math.max(3.4, -e.z0 + 1.4), near = Math.max(11.5, e.z1 + 6);
  const G = useMemo(() => ({shops: old ? [0, 1, 2].map(shopGeo) : [], stalls: old ? [0, 1, 2].map(stallGeo) : [], signs: old ? ['#a8452e', '#3f6f7a', '#c08a34'].map(signGeo) : [], tower: old ? towerGeo() : null, blocks: now ? [0, 1, 2, 3].map(modernGeo) : [], cars: now ? ['#c8503f', '#e8e4da', '#3f6f8a', '#e0a63c'].map(carGeo) : [], tree: now ? treeGeo() : null, post: now ? postGeo() : null,
    yard: yards ? [0, 1, 2].map(yardGeo) : [], oldtree: yards ? oldTree() : null, well: yards ? wellGeo() : null, cart: yards ? cartGeo() : null, plank: yards ? P([[box(2.2, 0.07, 1.15), '#8a6a4a', [0, 0.045, 0]]]) : null,
    far: now ? P([[box(9, 1, 9), '#9fb0bc', [0, 0.5, 0]]]) : null}), [old, now, yards]);
  const at = useMemo(() => {
    const row = <T,>(n: number, make: (i: number) => T) => Array.from({length: 2 * n + 1}, (_, i) => make(i - n)), pick = (L: (It & {v: number})[], v: number) => L.filter((x) => x.v === v), mod = (a: number, b: number) => ((a % b) + b) % b, r = rng(9);
    const zs = -lane - 5.2, houses = row(7, (i) => i).flatMap((i) => [...(i === 1 ? [] : [{x: i * 6.7 - 1.6, z: zs, v: mod(i * 2, 3)}]), {x: i * 6.7 + 1.4, z: near + 2.6, ry: Math.PI, v: mod(i + 1, 3)}, ...(Math.abs(i - 1) > 1 ? [{x: i * 6.7 - 3.4, z: zs - 9.5, v: mod(i, 3)}] : [])]).concat([[-1, 0.4], [1, 10.4]].flatMap(([s, x]) => [{x, z: zs - 7.6, ry: -s * Math.PI / 2, v: 1}, {x: x + s * 0.4, z: zs - 14.6, ry: -s * Math.PI / 2, v: 0}]));   // a side street at i = 1: the tower stands at its end
    const stalls = row(7, (i) => i).filter((i) => i !== 1).map((i) => ({x: i * 3.9 - 0.7 + r() * 0.5, z: -lane - 0.7 - r() * 0.3, ry: (r() - 0.5) * 0.14, v: mod(i, 3)})).filter((s) => Math.abs(s.x - 5.1) > 2.4);
    const signs = row(6, (i) => ({x: i * 6.7 - 5.1, z: -lane - 2.2, v: mod(i, 3)}));
    const curb = -Math.max(3, -e.z0 + 1.2), far = curb - 7.6 - 3, blocks = row(8, (i) => i).flatMap((i) => [{x: i * 8.3 + 1.5, z: far, v: mod(i * 3 + 1, 4)}, {x: i * 8.3, z: near + 2.5, ry: Math.PI, v: mod(i, 4)}]);
    const trees = row(6, (i) => ({x: i * 9 + 5, z: far + 2, s: 0.95 + r() * 0.2})), posts = row(4, (i) => ({x: i * 15 - 4.6, z: curb + 0.45}));
    const sky = Array.from({length: 34}, (_, i) => ({x: (i - 17) * 13 + r() * 6, z: far - 34 - r() * 60, h: 14 + r() * 30}));
    // yards: walls on both sides, a lane between two of them; before each gate a plank over the ditch
    const gate = [0, 1.6, -1.4], yard = row(8, (i) => i).flatMap((i) => { const x = i * 10 + (i > 0 ? 2.6 : 0) - 1, v = mod(i * 2, 3); return [{x, z: -side, v}, {x: x - 3, z: over, ry: Math.PI, v: mod(i + 1, 3)}, {x, z: -side - 17, v: mod(i + 2, 3)}]; });
    const planks = yard.filter((b) => b.z > -side - 1).map((b) => ({x: b.x + (b.ry ? -1 : 1) * gate[b.v], z: b.ry ? over - 1.2 : -side + 1.2})), oldtrees = row(8, (i) => i).flatMap((i) => [{x: i * 10 + 4.8 + r(), z: -side + 2.05, ry: r() * 6, s: 0.9 + r() * 0.3}, {x: i * 10 - 2 + r(), z: over - 2.1, ry: r() * 6, s: 0.9 + r() * 0.3}, {x: i * 10 + 1 + r() * 3, z: -side - 3.2, ry: r() * 6, s: 0.8 + r() * 0.3}]).filter((b) => b.z < 0 || Math.abs(b.x) > 6);   // (no tree right before the camera)
    return {yard, planks, oldtrees, houses, stalls, signs, blocks, trees, posts, sky, curb, far, pick};
  }, [lane, near, side, over, e.z0]);
  const lane3 = now ? at.curb - 3.8 : 0, L = 90;
  return <group>
    {old && <><mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, (near - lane - 2.6) / 2]} receiveShadow><planeGeometry args={[110, near + lane + 2.6]} /><meshStandardMaterial color="#bfa57e" roughness={1} /></mesh>
      {G.shops.map((g, v) => <Inst key={v} geo={g} items={at.pick(at.houses, v)} />)}
      <Inst geo={G.tower!} items={[{x: 5.4, z: -lane - 21}]} /></>}
    {has('stalls') && G.stalls.map((g, v) => <Inst key={v} geo={g} items={at.pick(at.stalls, v)} />)}
    {has('signs') && G.signs.map((g, v) => <Inst key={v} geo={g} items={at.pick(at.signs, v).map((b, i) => ({...b, ry: Math.sin(f * 0.05 + i * 2 + v) * 0.08}))} />)}
    {yards && <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, (over - side) / 2]} receiveShadow><planeGeometry args={[190, over + side]} /><meshStandardMaterial color="#c2a97f" roughness={1} /></mesh>
      {[-side + 1.2, over - 1.2].map((z) => <React.Fragment key={z}><mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, z]}><planeGeometry args={[190, 0.62]} /><meshStandardMaterial color="#5b4a38" roughness={1} /></mesh>{[-0.36, 0.36].map((d) => <mesh key={d} position={[0, 0.03, z + d]} receiveShadow><boxGeometry args={[190, 0.07, 0.11]} /><meshStandardMaterial color="#a08c70" roughness={1} /></mesh>)}</React.Fragment>)}
      {[-1.1, 0.9].map((d) => <mesh key={'r' + d} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.016, 1.6 + d]} receiveShadow><planeGeometry args={[190, 0.3]} /><meshStandardMaterial color="#ae946b" roughness={1} /></mesh>)}
      {G.yard.map((g, v) => <Inst key={v} geo={g} items={at.pick(at.yard, v)} />)}
      <Inst geo={G.plank!} items={at.planks} /><Inst geo={G.oldtree!} items={at.oldtrees} />
      {has('well') && <Inst geo={G.well!} items={[{x: -6.2, z: -side + 2.9, ry: 0.15}]} />}
      {has('cart') && <Inst geo={G.cart!} items={[{x: 5.6, z: -side + 3.0, ry: 0.25}]} />}</>}
    {now && <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow><planeGeometry args={[260, 200]} /><meshStandardMaterial color="#b9b6ae" roughness={1} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, lane3]} receiveShadow><planeGeometry args={[260, 7.6]} /><meshStandardMaterial color="#565a60" roughness={1} /></mesh>
      {[at.curb, at.curb - 7.6].map((z) => <mesh key={z} position={[0, 0.07, z]} receiveShadow><boxGeometry args={[260, 0.14, 0.2]} /><meshStandardMaterial color="#d8d5cc" /></mesh>)}
      <Instances geo={DASH} items={Array.from({length: 40}, (_, i) => ({x: (i - 20) * 4, y: 0.035, z: lane3}))} />
      <Instances geo={SLAB} items={Array.from({length: 60}, (_, i) => ({x: (i - 30) * 1.6, y: 0.012, z: at.curb + 8}))} />
      {G.blocks.map((g, v) => <Inst key={v} geo={g} items={at.pick(at.blocks, v)} />)}
      {at.sky.map((b, i) => <mesh key={i} position={[b.x, b.h / 2, b.z]}><boxGeometry args={[9, b.h, 9]} /><meshStandardMaterial color={i % 2 ? '#a9b8c2' : '#b7c2c8'} roughness={1} /></mesh>)}
      <Inst geo={G.tree!} items={at.trees} /><Inst geo={G.post!} items={at.posts} /></>}
    {has('cars') && G.cars.map((g, v) => <Inst key={v} geo={g} items={[0, 1].map((k) => { const dir = v % 2 ? -1 : 1, s = (v * 23 + k * 45 + f * (0.24 + v * 0.02)) % L; return {x: dir * (s - L / 2), z: lane3 + dir * 1.9, ry: dir > 0 ? 0 : Math.PI}; })} />)}
  </group>;
};
const DASH = P([[box(1.7, 0.01, 0.14), '#f0ede2', [0, 0, 0]]]), SLAB = P([[box(0.03, 0.006, 16), '#a5a299', [0, 0, 0]]]);
