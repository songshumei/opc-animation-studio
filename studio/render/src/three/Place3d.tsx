import React, {useMemo} from 'react';
import * as THREE from 'three';
import {Glow, Instances, propGeometry, rng, useFlagGeo} from './kit';

/** What stands round an army (library/places.toml `three`). R = how far the army reaches; everything keeps out of that circle. */
type It = {x: number; y?: number; z: number; ry?: number; s?: number};
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

export const Place3d: React.FC<{kinds: string[]; R: number; f: number; flag: string; haze: string}> = ({kinds, R, f, flag, haze}) => {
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
    return {tent, fence: propGeometry(posts), tower: propGeometry(tw), drum, brz, flame, mt};
  }, []);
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
    return {fence, tents, ban, drums, fires, tw, mts};
  }, [R]);
  const has = (k: string) => kinds.includes(k);
  const mc = useMemo(() => new THREE.Color(haze).multiplyScalar(0.7), [haze]);
  return <group>
    {has('mountains') && at.mts.map((m, i) => <mesh key={i} position={[m.x, m.y!, m.z]} rotation={[0, m.ry!, 0]} scale={[m.w, m.h, m.w]} geometry={G.mt}><meshBasicMaterial color={mc} fog={false} /></mesh>)}
    {has('palisade') && <Instances geo={G.fence} items={at.fence} />}
    {has('towers') && <Instances geo={G.tower} items={at.tw} />}
    {has('tents') && <Instances geo={G.tent} items={at.tents} />}
    {has('banners') && <Instances geo={banner} items={at.ban.map((b, i) => ({...b, ry: b.ry! + Math.sin(f * 0.05 + i) * 0.12}))} />}
    {has('drums') && <Instances geo={G.drum} items={at.drums} />}
    {has('braziers') && <><Instances geo={G.brz} items={at.fires} /><Instances geo={G.flame} items={at.fires.map((b, i) => ({...b, s: 1 + 0.12 * Math.sin(f * 0.5 + i * 2), ry: f * 0.2 + i, y: -0.12}))} />{at.fires.map((b, i) => <Glow key={i} pos={[b.x, 1.7, b.z]} size={3.2 + 0.4 * Math.sin(f * 0.4 + i)} color="#ff9a48" opacity={0.4} />)}</>}
  </group>;
};
