/**
 * Cloth that follows the body: the skirt of a coat or robe, and its sleeves (2026-12-30: rigid cones looked like paper cups).
 * Measured on Chu tomb figures of the Warring States (Jiangling, 4th-3rd c. BC): the hem of a long robe is about 0.9 of the width
 * of the shoulders, it falls nearly straight, and ends above the ankles so that the shoes show.
 * Every frame each ring of the skirt is laid round the two legs where they are at that height: a step pushes it out, a lap holds it.
 */
import * as THREE from 'three';

export const RINGS = 12, ROUND = 32, SRINGS = 9, SROUND = 14;
type V3 = THREE.Vector3;
const v = () => new THREE.Vector3(), cl = (x: number) => Math.max(0, Math.min(1, x)), sm = (x: number) => { x = cl(x); return x * x * (3 - 2 * x); };

/** n tubes of rings x round quads in one geometry; v = 1 at the top */
export const tubeGeo = (n: number, rings: number, round: number) => {
  const per = (rings + 1) * (round + 1), pos = new Float32Array(n * per * 3), nor = new Float32Array(n * per * 3), uv = new Float32Array(n * per * 2), ix: number[] = [];
  for (let k = 0; k < n; k++) for (let j = 0; j <= rings; j++) for (let i = 0; i <= round; i++) {
    const q = k * per + j * (round + 1) + i; uv[q * 2] = i / round; uv[q * 2 + 1] = 1 - j / rings;
    if (j < rings && i < round) { const a = q, b = q + 1, c = q + round + 1, d = c + 1; ix.push(a, b, c, b, d, c); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
  return g;
};
/** the normals, one and the same on both sides of the seam */
export const smooth = (g: THREE.BufferGeometry, rings: number, round: number) => {
  g.computeVertexNormals(); const N = g.attributes.normal as THREE.BufferAttribute, a = N.array as Float32Array;
  for (let q = 0; q < N.count; q += round + 1) { const e = q + round; let x = a[q * 3] + a[e * 3], y = a[q * 3 + 1] + a[e * 3 + 1], z = a[q * 3 + 2] + a[e * 3 + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; a.set([x, y, z], q * 3); a.set([x, y, z], e * 3); }
  g.attributes.position.needsUpdate = true; N.needsUpdate = true;
};

export type Legs = {hip: V3; up: V3; fw: V3; r: V3[]; l: V3[]};   // r, l = hip joint, knee, ankle
/** a skirt: len = how far down the legs (1 = to the ankle), w = how stout, flare 0..1, more = metres outside (armour over the coat), blow = where the hem is dragged to */
export const skirt = (out: Float32Array, k: number, L: Legs, len: number, w: number, flare: number, seed: number, more = 0, blow?: V3, stiff = 0) => {
  const per = (RINGS + 1) * (ROUND + 1), pr: V3[] = [], pl: V3[] = [], mid: V3[] = [];
  const along = (q: V3[], s: number) => { const a = q[0].distanceTo(q[1]), b = q[1].distanceTo(q[2]), d = s * (a + b), bend = 0.12; const u = d < a ? q[0].clone().lerp(q[1], d / a) : q[1].clone().lerp(q[2], Math.min(1.02, (d - a) / b));
    const near = 1 - Math.min(1, Math.abs(d - a) / bend);   // rounds the knee a little
    return near > 0 ? u.lerp(q[0].clone().add(q[2]).multiplyScalar(0.5), near * near * 0.1) : u; };
  for (let j = 0; j <= RINGS; j++) { const s = (j / RINGS) * len, a = along(L.r, s), b = along(L.l, s); if (j === 0) { const c = a.clone().add(b).multiplyScalar(0.5); for (const q of [a, b]) q.sub(c).add(L.hip).addScaledVector(L.up, 0.07); }   // it begins under the belt, above the hip joints
    pr.push(a); pl.push(b); mid.push(a.clone().add(b).multiplyScalar(0.5)); }
  if (len > 0.7) for (let j = 0; j <= RINGS; j++) { const g = 0.36 * sm((j / RINGS - 0.35) / 0.65); pr[j].lerp(mid[j], g); pl[j].lerp(mid[j], g); }   // a long robe holds the stride together
  const side = L.l[0].clone().sub(L.r[0]), half = side.length() / 2; side.normalize();
  const low = Math.min(L.r[2].y, L.l[2].y) - 0.07, T = v(), X = v(), Z = v(), d = v(), p = v(), n = v(); let sg = 0;
  for (let j = 0; j <= RINGS; j++) {
    const u = j / RINGS, s = u * len;
    T.subVectors(mid[Math.min(RINGS, j + 1)], mid[Math.max(0, j - 1)]); if (j < 2) T.normalize().lerp(L.up.clone().negate(), 1 - j * 0.5); T.normalize();
    X.copy(side).addScaledVector(T, -side.dot(T)).normalize(); Z.crossVectors(X, T); if (!sg) sg = Z.dot(L.fw) < 0 ? -1 : 1; Z.multiplyScalar(sg);
    d.subVectors(pl[j], pr[j]); const gap = d.length(); if (gap > 1e-4) d.multiplyScalar(1 / gap); else d.copy(X);
    const e = sm(u * 2.2), long = len > 0.7 ? 1 : 0, open = long * 0.05 * u * u, rx = Math.max(0.055, (0.186 - 0.012 * long) * w - half) * (1 - e) + (0.135 * w + 0.055 * flare * s) * e + open + more, rz = 0.172 * w * (1 - e) + (0.145 * w + 0.06 * flare * s) * e + open + more, amp = (long ? 0.006 + 0.045 * u * u : 0.02 + 0.1 * u) * (1 - stiff);
    for (let i = 0; i <= ROUND; i++) {
      const th = ((i % ROUND) / ROUND) * Math.PI * 2, c = Math.cos(th), z = Math.sin(th);
      n.copy(X).multiplyScalar(c).addScaledVector(Z, z);
      const side1 = cl(0.5 + 0.75 * n.dot(d)), front = Math.max(0, z), f = 1 + amp * (1 - 0.6 * front) * (Math.cos(8 * th + seed) + 0.45 * Math.cos(5 * th + seed * 2.3 + u));
      p.copy(pr[j]).lerp(pl[j], side1).addScaledVector(X, c * rx * f).addScaledVector(Z, z * rz * f);
      if (blow) p.addScaledVector(blow, u * u * (0.6 + 0.4 * Math.cos(th * 2 + seed)));
      if (p.y < low) p.y = low + 0.004 * Math.cos(8 * th);
      out.set([p.x, p.y, p.z], (k * per + j * (ROUND + 1) + i) * 3);
    }
  }
};
/** a sleeve from the shoulder to the wrist; hang = how deep a wide one falls below the arm, metres */
export const sleeve = (out: Float32Array, k: number, sh: V3, el: V3, ha: V3, w: number, hang: number, fw: V3, seed: number) => {
  const per = (SRINGS + 1) * (SROUND + 1), a = sh.distanceTo(el), b = el.distanceTo(ha), P: V3[] = [];
  for (let j = 0; j <= SRINGS; j++) { const s = (j / SRINGS) * (a + b * (hang ? 1.0 : 0.9)); const q = s < a ? sh.clone().lerp(el, s / a) : el.clone().lerp(ha, (s - a) / b), near = 1 - Math.min(1, Math.abs(s - a) / 0.1); if (near > 0) q.lerp(sh.clone().add(ha).multiplyScalar(0.5), near * near * 0.08); P.push(q); }
  P[0].addScaledVector(P[1].clone().sub(P[0]).normalize(), -0.035);
  const T = v(), X = v(), Z = v(), g = v(), n = v(), p = v(), last = v();
  for (let j = 0; j <= SRINGS; j++) {
    const u = j / SRINGS;
    T.subVectors(P[Math.min(SRINGS, j + 1)], P[Math.max(0, j - 1)]).normalize();
    if (j === 0) { X.crossVectors(T, fw); if (X.lengthSq() < 0.02) X.set(fw.z, 0, -fw.x); } else X.copy(last).addScaledVector(T, -last.dot(T));
    X.normalize(); last.copy(X); Z.crossVectors(X, T);
    g.set(0, -1, 0).addScaledVector(T, T.y); const lie = Math.min(1, g.length() * 1.25); if (lie > 1e-3) g.normalize();
    const deep = hang * sm((u - 0.12) / 0.62) * (1 - 0.12 * sm((u - 0.85) / 0.15)), r = (hang ? 0.08 + (0.028 + 0.1 * hang) * u : 0.08 - 0.014 * u) * w * (j ? 1 : 0.5) + 0.003 * Math.cos(j * 2.4 + seed);
    for (let i = 0; i <= SROUND; i++) {
      const th = ((i % SROUND) / SROUND) * Math.PI * 2; n.copy(X).multiplyScalar(Math.cos(th)).addScaledVector(Z, Math.sin(th));
      const dn = Math.max(0, n.dot(g)); p.copy(P[j]).addScaledVector(n, r * (1 - 0.3 * dn * (hang ? lie : 0))).addScaledVector(g, deep * lie * Math.pow(dn, 0.6));
      out.set([p.x, p.y, p.z], (k * per + j * (SROUND + 1) + i) * 3);
    }
  }
};
const TRUNK = [[0, 0], [0.168, 0], [0.172, 0.2], [0.19, 0.5], [0.206, 0.72], [0.2, 0.86], [0.165, 0.96], [0.1, 1.01], [0, 1.02]];
const girth = (y: number) => { for (let i = 2; i < TRUNK.length; i++) if (y <= TRUNK[i][1]) { const [r0, y0] = TRUNK[i - 1], [r1, y1] = TRUNK[i]; return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0); } return 0; };
/** the crossed edges of a coat, lying on the chest from the neck down to the belt; off = metres above the cloth, wide = metres, slip = shifted towards the neck */
export const lapels = (w: number, off: number, wide: number, slip = 0, high = false) => {
  const pos: number[] = [], ix: number[] = [], run = (P: number[][], o: number) => {
    const M = 14, base = pos.length / 3;
    for (let i = 0; i <= M; i++) { const u = i / M, f = P[0][0] + (P[1][0] - P[0][0]) * u, y = P[0][1] + (P[1][1] - P[0][1]) * Math.pow(u, 1.15);
      for (const d of [-0.5, 0.5]) { const y1 = Math.min(1.0, y + d * wide * 0.9 + slip), g = girth(y1) * w + o, f1 = f + (d * wide * 0.75 * Math.sign(P[0][0])) / 0.2; pos.push(Math.sin(f1) * g, y1, Math.cos(f1) * g * 0.94); } }
    for (let i = 0; i < M; i++) { const a = base + i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  };
  if (high) { run([[-0.8, 1.0], [0.2, 0.7]], off * 0.5); run([[0.8, 1.0], [-0.95, 0.16]], off); } else { run([[-0.62, 0.985], [0.06, 0.6]], off * 0.5); run([[0.62, 0.985], [-0.72, 0.1]], off); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
};
/** the body of a coat: a narrow waist, round shoulders; 1 high, a little flatter than wide */
export const trunk = (w: number) => { const g = new THREE.LatheGeometry(TRUNK.map(([x, y]) => new THREE.Vector2(x * w, y)), 20); g.scale(1, 1, 0.94); return g; };
/** the same skirt on somebody who stands still: for crowds, and for riders far away */
export const still = (len: number, w: number, flare: number, leg: number) => {
  const g = tubeGeo(1, RINGS, ROUND), q = (x: number) => [new THREE.Vector3(x, 0, 0), new THREE.Vector3(x, -leg * 0.5, 0), new THREE.Vector3(x, -leg, 0)];
  skirt(g.attributes.position.array as Float32Array, 0, {hip: v(), up: new THREE.Vector3(0, 1, 0), fw: new THREE.Vector3(0, 0, 1), r: q(-0.1), l: q(0.1)}, len, w * 1.12, flare + 0.5, 1.3); smooth(g, RINGS, ROUND); return g;
};

const cache = new Map<string, THREE.CanvasTexture>();
const paint = (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
  let t = cache.get(key); if (t) return t;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d')!);
  t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; cache.set(key, t); return t;
};
const lozenge = (c: CanvasRenderingContext2D, w: number, h: number, sx: number, sy: number) => { c.lineWidth = 2; for (let y = 0; y * sy < h + sy; y++) for (let x = 0; x * sx < w; x++) { const X = x * sx + (y % 2 ? sx / 2 : 0), Y = y * sy; for (const k of [0.36, 0.16]) { c.beginPath(); c.moveTo(X, Y - sy * k); c.lineTo(X + sx * k, Y); c.lineTo(X, Y + sy * k); c.lineTo(X - sx * k, Y); c.closePath(); c.stroke(); } } };
/** a brocade band: the colour of the edge, small lozenges woven in, a thin bright line along the side(s) */
const brocade = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, trim: string, line?: string) => {
  c.fillStyle = trim; c.fillRect(x, y, w, h); if (!line) return;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.strokeStyle = line; c.globalAlpha = 0.6; c.lineWidth = 2.5; const along = w > h, d = Math.min(w, h), m = d * 0.25;
  for (let q = 0; q < (along ? w : h) + d; q += d * 0.9) { const X = along ? x + q : x + w / 2, Y = along ? y + h / 2 : y + q; c.beginPath(); c.moveTo(X - m, Y); c.lineTo(X, Y - m); c.lineTo(X + m, Y); c.lineTo(X, Y + m); c.closePath(); c.stroke(); }
  c.globalAlpha = 1; c.fillStyle = line; const l = Math.max(3, d * 0.09); if (along) { c.fillRect(x, y, w, l); } else { c.fillRect(x, y, l, h); c.fillRect(x + w - l, y, l, h); } c.restore();
};
export type Cloth = {robe: string; trim: string; wrap: string; pattern?: string; line?: string; lower?: number};
/** wrap: "straight" 直裾 (the edge of the overlap falls straight), "spiral" 曲裾 (it winds round the body), "none"; metres = its length, sets how wide the edges are; lower = the skirt darker than the coat (上衣下裳) */
export const robeTex = (k: Cloth, metres: number) => paint(['r', JSON.stringify(k), metres.toFixed(2)].join(), 1024, 512, (c) => {
  const {trim, wrap, pattern, line} = k, W = 1024, H = 512, px = H / Math.max(0.2, metres), long = metres > 0.5, band = Math.min(H * 0.2, (long ? 0.075 : 0.05) * px);
  c.fillStyle = k.robe; c.fillRect(0, 0, W, H); if (k.lower) { c.fillStyle = `rgba(12,8,16,${1 - k.lower})`; c.fillRect(0, 0, W, H); }
  if (pattern === 'lozenge') { c.strokeStyle = 'rgba(255,255,255,0.1)'; lozenge(c, W, H, 64, Math.max(20, 0.09 * px)); }
  for (let i = 0; i < 12; i++) { const x = (i + 0.5 + 0.3 * Math.sin(i * 7)) * (W / 12), dk = long ? 0.09 : 0.13, g = c.createLinearGradient(x - 20, 0, x + 20, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, `rgba(0,0,0,${dk})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.save(); c.beginPath(); c.moveTo(x - 2, 0); c.lineTo(x + 2, 0); c.lineTo(x + 20, H); c.lineTo(x - 20, H); c.clip(); c.fillStyle = g; c.fillRect(x - 20, 0, 40, H); c.restore(); }
  const edge = (x0: number, x1: number, y1: number, w: number) => { for (const o of [-W, 0, W]) for (const [col, lw, dx] of [['rgba(0,0,0,0.28)', w + 10, 5], ...(line ? [[line, w, 0], [trim, w - 9, 0]] : [[trim, w, 0]])] as [string, number, number][]) { c.lineCap = 'butt'; c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(x0 + o + dx, -10); c.quadraticCurveTo((x0 + x1) / 2 + o + dx + (x1 - x0) * 0.1, y1 * 0.62, x1 + o + dx, y1); c.stroke(); } };
  if (wrap === 'straight') edge(W * 0.335, W * 0.335, H, long ? 54 : 36);
  if (wrap === 'spiral') edge(W * 0.44, -W * 0.12, H * 1.02, 56);
  if (wrap === 'none' && long && line) { const y = H * 0.66; c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(0, y + 9, W, 5); c.fillStyle = line; c.fillRect(0, y, W, 4); c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(0, y + 14, W, H); }   // 襕: the seam across a round-collared robe at the knee
  if (wrap !== 'none') { c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, H - band - 4, W, 4); brocade(c, 0, H - band, W, band, trim, line); } else { c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(0, H - 10, W, 10); }
});
/** what hangs from the belt, over the skirt (the front is at u = 1/4): apron 蔽膝, the ends of the sash 绅, a string of jade 佩玉. Clear everywhere else */
export const hangTex = (k: {apron?: string; sash?: string; jade?: string; line?: string}) => paint(['h', JSON.stringify(k)].join(), 1024, 512, (c) => {
  const W = 1024, H = 512, mid = W / 4, gold = k.line ?? '#c79a3e';
  if (k.apron) { const a = 74, b = 96, y = H * 0.8, sh = (m: number) => { c.beginPath(); c.moveTo(mid - a + m, 0); c.lineTo(mid + a - m, 0); c.lineTo(mid + b - m, y - m); c.lineTo(mid - b + m, y - m); c.closePath(); c.fill(); }; c.fillStyle = gold; sh(0); c.fillStyle = tint(k.apron, 0.72); sh(7); c.fillStyle = gold; sh(21); c.fillStyle = k.apron; sh(25);
    c.strokeStyle = gold; c.lineWidth = 4; for (let q = 0; q < 3; q++) { const Y = 150 + q * 82; c.beginPath(); c.moveTo(mid - 26, Y); c.lineTo(mid, Y - 26); c.lineTo(mid + 26, Y); c.lineTo(mid, Y + 26); c.closePath(); c.stroke(); c.beginPath(); c.arc(mid, Y, 6, 0, 7); c.stroke(); } }
  if (k.sash) for (const d of [-1, 1]) { const y = H * (d < 0 ? 0.6 : 0.52), x = mid + d * 15 - 12; c.fillStyle = tint(k.sash, 0.6); c.fillRect(x - 2, 0, 28, y); c.fillStyle = k.sash; c.fillRect(x + 1, 0, 22, y - 3); c.fillStyle = gold; c.fillRect(x + 1, y - 26, 22, 5); c.fillRect(x + 1, y - 14, 22, 5); }
  if (k.jade) { const x = mid + 132; c.fillStyle = '#7a2f2a'; c.fillRect(x - 3, 0, 6, H * 0.62); c.fillStyle = k.jade; c.beginPath(); c.arc(x, 96, 21, 0, 7); c.fill(); c.fillStyle = '#7a2f2a'; c.beginPath(); c.arc(x, 96, 7, 0, 7); c.fill(); c.fillStyle = k.jade; c.beginPath(); c.ellipse(x, 172, 25, 11, 0, 0, 7); c.fill(); c.fillRect(x - 8, 196, 16, 38); c.fillStyle = '#7a2f2a'; for (let q = -3; q <= 3; q++) c.fillRect(x + q * 5 - 2, 240, 4, 82); }
});
const tint = (h: string, k: number) => '#' + new THREE.Color(h).multiplyScalar(k).getHexString();
export const sleeveTex = (robe: string, cuff: string, wide: boolean, pattern?: string, line?: string) => paint(['s', robe, cuff, wide, pattern, line].join(), 256, 256, (c) => {
  c.fillStyle = robe; c.fillRect(0, 0, 256, 256);
  if (pattern === 'lozenge') { c.strokeStyle = 'rgba(255,255,255,0.1)'; lozenge(c, 256, 256, 64, 40); }
  const b = wide ? 46 : 24; c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, 256 - b - 4, 256, 4); brocade(c, 0, 256 - b, 256, b, cuff, wide ? line : undefined);
});
