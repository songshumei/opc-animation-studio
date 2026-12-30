import React, {useMemo} from 'react';
import * as THREE from 'three';
import {Glow, Instances, propGeometry, rng, useFlagGeo} from './kit';
import {Ext, Room, RoomParts, StreetParts} from './Places';

/** What stands round an army (library/places.toml `three`). R = how far the army reaches; everything keeps out of that circle. */
type It = {x: number; y?: number; z: number; ry?: number; s?: number};
/** a box whose top is smaller (kx, kz): rammed earth walls, roofs */
const taper = (w: number, h: number, d: number, kx: number, kz: number) => { const g = box(w, h, d), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * kx, p.getY(i), p.getZ(i) * kz); g.computeVertexNormals(); return g; };
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

export const Place3d: React.FC<{kinds: string[]; R: number; f: number; flag: string; haze: string; e: Ext; room: Room | null; colors?: string[]; open?: boolean}> = ({kinds, R, f, flag, haze, e, room, colors, open}) => {
  const G = useMemo(() => {
    const W = '#6a4a34', D = '#4b3426';
    const tent = propGeometry([[new THREE.ConeGeometry(2.5, 2.9, 8), '#cbb28d', [0, 1.45, 0]], [new THREE.ConeGeometry(0.75, 1.9, 3), '#33262a', [0, 0.95, 2.0], [-0.42, Math.PI / 2, 0]], [new THREE.CylinderGeometry(0.05, 0.05, 0.9, 5), D, [0, 3.1, 0]], [new THREE.CylinderGeometry(2.52, 2.6, 0.22, 8, 1, true), '#8e6f50', [0, 0.12, 0]]]);
    const posts: any[] = [];
    for (let i = 0; i < 12; i++) { const h = 2.1 + ((i * 7) % 5) * 0.09; posts.push([new THREE.CylinderGeometry(0.13, 0.15, h, 6), i % 3 ? W : '#5a3e2c', [i * 0.34 - 1.87, h / 2, 0]], [new THREE.ConeGeometry(0.13, 0.32, 6), '#a98258', [i * 0.34 - 1.87, h + 0.16, 0]]); }
    posts.push([box(4.08, 0.13, 0.12), D, [0, 1.55, 0.16]], [box(4.08, 0.13, 0.12), D, [0, 0.6, 0.16]]);
    const tw: any[] = [];
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tw.push([box(0.2, 6.2, 0.2), W, [x * 1.15, 3.1, z * 1.15]]);
    for (const y of [1.6, 3.2]) for (const s of [-1, 1]) tw.push([box(2.5, 0.14, 0.14), D, [0, y, s * 1.15]], [box(0.14, 0.14, 2.5), D, [s * 1.15, y, 0]]);
    tw.push([box(3.1, 0.2, 3.1), D, [0, 4.4, 0]], [box(3.1, 0.75, 0.12), W, [0, 4.85, 1.5]], [box(3.1, 0.75, 0.12), W, [0, 4.85, -1.5]], [box(0.12, 0.75, 3.1), W, [1.5, 4.85, 0]], [box(0.12, 0.75, 3.1), W, [-1.5, 4.85, 0]], [new THREE.ConeGeometry(2.7, 1.3, 4), '#94714e', [0, 6.8, 0], [0, Math.PI / 4, 0]]);
    const drum = propGeometry([[new THREE.CylinderGeometry(0.62, 0.62, 0.8, 18), '#8e2f28', [0, 1.35, 0], [Math.PI / 2, 0, 0]], [new THREE.CylinderGeometry(0.6, 0.6, 0.86, 18), '#ead9b8', [0, 1.35, 0], [Math.PI / 2, 0, 0], [0.92, 1, 0.92]], [box(0.12, 1.3, 0.12), W, [-0.6, 0.65, 0], [0, 0, -0.16]], [box(0.12, 1.3, 0.12), W, [0.6, 0.65, 0], [0, 0, 0.16]], [box(1.4, 0.1, 0.5), D, [0, 0.35, 0]]]);
    const brz = propGeometry([[new THREE.CylinderGeometry(0.42, 0.26, 0.34, 9), '#3b3034', [0, 1.15, 0]], ...[0, 1, 2].map((i) => [new THREE.CylinderGeometry(0.035, 0.035, 1.15, 5), '#2c2428', [Math.sin(i * 2.09) * 0.26, 0.55, Math.cos(i * 2.09) * 0.26], [Math.cos(i * 2.09) * -0.28, 0, Math.sin(i * 2.09) * 0.28]] as any)]);
    const flame = propGeometry([[new THREE.ConeGeometry(0.26, 0.8, 7), '#ff8a3a', [0, 1.6, 0]], [new THREE.ConeGeometry(0.15, 0.55, 7), '#ffe08a', [0, 1.52, 0.09]]]);
    const mt = propGeometry([[new THREE.ConeGeometry(1, 1, 7), '#ffffff', [0, 0.5, 0]]]);
    // battlefield
    const wr: any[] = [[box(1.5, 0.6, 1.1), W, [0, 0.95, 0], [0, 0, 0.2]], [new THREE.CylinderGeometry(0.05, 0.05, 3, 6), D, [1.8, 0.55, 0], [0, 0, 1.3]]];
    for (const d of [-1, 1]) { wr.push([new THREE.TorusGeometry(0.75, 0.07, 6, 20), '#8a6242', [0, 0.76, d * 0.75], [d * 0.12, 0, 0]], [new THREE.SphereGeometry(0.15, 8, 6), D, [0, 0.76, d * 0.75]]); for (let i = 0; i < 6; i++) wr.push([box(0.045, 1.46, 0.045), D, [0, 0.76, d * 0.75], [d * 0.12, 0, i * Math.PI / 6]]); }
    const sp: any[] = [];
    for (let i = 0; i < 7; i++) { const a = Math.sin(i * 7.3) * 0.5, b = Math.cos(i * 4.1) * 0.5, x = Math.sin(i * 2.4) * 1.3, z = Math.cos(i * 3.7) * 1.3, q = new THREE.Vector3(0, 0.78, 0).applyEuler(new THREE.Euler(a, 0, b)); sp.push([new THREE.CylinderGeometry(0.022, 0.022, 1.6, 5), '#8a5a30', [x + q.x, q.y, z + q.z], [a, 0, b]], [new THREE.ConeGeometry(0.05, 0.22, 4), '#cfd4da', [x + q.x * 2.12, q.y * 2.12, z + q.z * 2.12], [a, 0, b]]); }
    // a city: rammed earth, a timber gate
    const wl: any[] = [[taper(19.7, 7, 5.4, 1, 0.72), '#a98660', [0, 3.5, 0]]];
    for (let j = 0; j < 6; j++) wl.push([box(19.7, 0.06, 5.24 - j * 0.227), '#8a6a4a', [0, 0.9 + j * 1.05, 0]]);
    for (let j = 0; j < 10; j++) wl.push([box(1.15, 0.8, 0.4), '#b5936c', [-8.9 + j * 1.97, 7.4, 1.7]]);
    const gt: any[] = [[box(4.4, 8, 6), '#b08c64', [-4.1, 4, 0]], [box(4.4, 8, 6), '#b08c64', [4.1, 4, 0]], [box(3.9, 3, 6), '#b08c64', [0, 6.5, 0]], [box(3.8, 5, 0.3), '#241a1e', [0, 2.5, -1]], [box(0.4, 5.1, 0.5), '#7a4a34', [-1.75, 2.55, 2.9]], [box(0.4, 5.1, 0.5), '#7a4a34', [1.75, 2.55, 2.9]], [box(4.3, 0.45, 0.5), '#7a4a34', [0, 5.15, 2.92]], [box(13.2, 0.5, 6.6), '#8a5a3c', [0, 8.2, 0]], [box(9.4, 2.6, 3.8), '#e2cfa8', [0, 9.7, 0]], [taper(13, 1.9, 6.6, 0.64, 0.05), '#4d4a50', [0, 11.95, 0]], [box(8.2, 0.3, 0.4), '#37343a', [0, 12.9, 0]]];
    for (const x of [-4.8, -2.9, -1, 1, 2.9, 4.8]) gt.push([box(0.3, 2.7, 0.3), '#7d2f28', [x, 9.7, 2.05]]);
    for (const d of [-1, 1]) gt.push([box(1.5, 4.7, 0.16), '#6e2f28', [d * 1.9, 2.35, 3.6], [0, d * -1.15, 0]]);
    const pn: any[] = [[new THREE.CylinderGeometry(0.1, 0.2, 5.2, 6), '#6b4a38', [0, 2.6, 0]]];
    [[2.3, 2.1], [3.5, 1.65], [4.6, 1.15], [5.5, 0.7]].forEach(([y, w], i) => pn.push([new THREE.ConeGeometry(w, 1.15, 8), i % 2 ? '#4a6a50' : '#3f5c4a', [Math.sin(i * 2) * 0.2, y, Math.cos(i * 2) * 0.2]]));
    const rk = propGeometry([[new THREE.DodecahedronGeometry(1, 0), '#8a8580', [0, 0.45, 0], [0.4, 0.3, 0], [1.3, 0.8, 1]], [new THREE.DodecahedronGeometry(0.55, 0), '#7a7672', [1.35, 0.2, 0.3]]]);
    return {wreck: propGeometry(wr), spears: propGeometry(sp), wall: propGeometry(wl), gate: propGeometry(gt), pine: propGeometry(pn), rock: rk, tent, fence: propGeometry(posts), tower: propGeometry(tw), drum, brz, flame, mt};
  }, []);
  const puff = useMemo(() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, q = g.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.5, 'rgba(255,255,255,0.55)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }, []);
  const banner = useFlagGeo(flag, '#e6c27a', 5.2);
  const at = useMemo(() => {
    const r = rng(41), B = R + 7, fence: It[] = [], tents: It[] = [], ban: It[] = [], drums: It[] = [], fires: It[] = [], mts: (It & {h: number; w: number})[] = [];
    for (let x = -B * 2.2; x <= B * 2.2; x += 4.08) if (Math.abs(x) > 3.4) fence.push({x, z: -B - 5});
    const tw: It[] = [{x: -5.6, z: -B - 5.5}, {x: 5.6, z: -B - 5.5}];
    for (let j = 0; j < 4; j++) for (let x = -B * 2.4; x <= B * 2.4; x += 7.5) if (Math.abs(x) > 4) tents.push({x: x + (j % 2) * 3.4 + r() * 1.2, z: -B - 12 - j * 7.5 + r(), ry: (r() - 0.5) * 0.5, s: 0.92 + r() * 0.25});
    for (const s of [-1, 1]) for (let j = 0; j < 5; j++) tents.push({x: s * (B + 9 + r() * 2), z: -B + 2 + j * 7.4, ry: -s * 1.35, s: 0.95 + r() * 0.2});
    for (let x = -B * 1.1; x <= B * 1.1; x += 5) if (Math.abs(x) > 2.4) ban.push({x, z: -B - 2.6, ry: 0.2 * (r() - 0.5)});
    for (const s of [-1, 1]) { drums.push({x: s * (R * 0.55 + 4), z: -B - 0.6}); for (let j = 0; j < 3; j++) fires.push({x: s * (B + 2.5), z: -B + 3 + j * (B * 0.75)}); }
    for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2 + r() * 0.1, d = 250 + r() * 70; mts.push({x: Math.sin(a) * d, z: Math.cos(a) * d, y: -4, ry: r() * 6, h: 13 + r() * 20, w: 62 + r() * 44}); }
    const wrecks: It[] = [], spears: It[] = [], smoke: It[] = [], pines: It[] = [], rocks: It[] = [], walls: It[] = [];
    for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (i / 8 - 0.5) * 3.6, d = R + 5 + r() * 12; wrecks.push({x: Math.cos(a) * d, z: Math.sin(a) * d, ry: r() * 6}); }
    for (let i = 0; i < 44; i++) { const a = r() * Math.PI * 2, d = R + 2.5 + r() * 20; if (Math.sin(a) < 0.35) spears.push({x: Math.cos(a) * d, z: Math.sin(a) * d, ry: r() * 6}); }
    for (let i = 0; i < 4; i++) smoke.push({x: (i - 1.5) * (B * 0.95) + r() * 5, z: -B - 9 - r() * 12});
    for (let i = 0; i < 150; i++) { const a = r() * Math.PI * 2, d = B + 4 + r() * 55; if (Math.sin(a) < 0.25) pines.push({x: Math.cos(a) * d, z: Math.sin(a) * d, ry: r() * 6, s: 0.8 + r() * 0.9}); }
    for (let i = 0; i < 26; i++) { const a = r() * Math.PI * 2, d = R + 4 + r() * 24; if (Math.sin(a) < 0.3) rocks.push({x: Math.cos(a) * d, z: Math.sin(a) * d, ry: r() * 6, s: 0.5 + r() * 0.9}); }
    for (let j = 0; j < 6; j++) for (const s of [-1, 1]) walls.push({x: s * (15.6 + j * 19.6), z: -B - 8});
    return {wrecks, spears, smoke, pines, rocks, walls, gate: [{x: 0, z: -B - 7.4}] as It[], fence, tents, ban, drums, fires, tw, mts};
  }, [R]);
  const has = (k: string) => kinds.includes(k);
  const mc = useMemo(() => new THREE.Color(haze).multiplyScalar(0.7), [haze]);
  if (room) return <RoomParts kinds={kinds} room={room} f={f} flag={flag} colors={colors} open={open} />;
  return <group>
    {(has('shops') || has('blocks') || has('lanes')) && <StreetParts kinds={kinds} e={e} f={f} />}
    {has('mountains') && at.mts.map((m, i) => <mesh key={i} position={[m.x, m.y!, m.z]} rotation={[0, m.ry!, 0]} scale={[m.w, m.h, m.w]} geometry={G.mt}><meshBasicMaterial color={mc} fog={false} /></mesh>)}
    {has('palisade') && <Instances geo={G.fence} items={at.fence} />}
    {has('towers') && <Instances geo={G.tower} items={at.tw} />}
    {has('tents') && <Instances geo={G.tent} items={at.tents} />}
    {has('banners') && <Instances geo={banner} items={at.ban.map((b, i) => ({...b, ry: b.ry! + Math.sin(f * 0.05 + i) * 0.12}))} />}
    {has('wrecks') && <><Instances geo={G.wreck} items={at.wrecks} /><Instances geo={G.spears} items={at.spears} /></>}
    {has('walls') && <Instances geo={G.wall} items={at.walls} />}
    {has('gate') && <Instances geo={G.gate} items={at.gate} />}
    {has('pines') && <Instances geo={G.pine} items={at.pines} />}
    {has('rocks') && <Instances geo={G.rock} items={at.rocks} />}
    {has('smoke') && at.smoke.map((b, i) => <group key={i} position={[b.x, 0, b.z]}>{Array.from({length: 16}, (_, j) => { const k = (f * 0.003 + j / 16 + i * 0.37) % 1; return <sprite key={j} position={[k * 6 + Math.sin(k * 8 + j) * 0.6, 0.5 + k * 14, 0]} scale={2.2 + k * 7}><spriteMaterial map={puff} color="#352d31" transparent opacity={0.62 * Math.sin(Math.PI * Math.min(1, k * 0.96 + 0.04))} depthWrite={false} fog={false} /></sprite>; })}</group>)}
    {has('drums') && <Instances geo={G.drum} items={at.drums} />}
    {has('braziers') && <><Instances geo={G.brz} items={at.fires} /><Instances geo={G.flame} items={at.fires.map((b, i) => ({...b, s: 1 + 0.12 * Math.sin(f * 0.5 + i * 2), ry: f * 0.2 + i, y: -0.12}))} />{at.fires.map((b, i) => <Glow key={i} pos={[b.x, 1.7, b.z]} size={3.2 + 0.4 * Math.sin(f * 0.4 + i)} color="#ff9a48" opacity={0.4} />)}</>}
  </group>;
};
