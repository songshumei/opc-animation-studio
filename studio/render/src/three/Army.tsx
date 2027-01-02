/**
 * 3D 军阵 army3d (2026-12-29): hundreds of soldiers with arms and legs, moving like people (motion capture, baked by
 * pipeline/motions.py into army-motions.json). They stand in a formation, march into another one (the legs step exactly
 * as far as the body goes), drill together, or walk round in a turning ring.
 *
 * params:
 *   armies  [{color = "#b8322a", n = 192, x = 0, z = 0, turn = 0, spears = true, shields = true, gap = 1.3, acts = [...]}, ...]
 *           (or the same fields at the top level for one army). turn = degrees the whole formation is turned (0 = faces the camera side, +z)
 *     acts  one after another, seconds: [{form = "square", do = "stand", secs = 2, move = 0}]
 *       form  square 方阵 | column 纵队 | line 横队 | wedge 锥形阵 | goose 雁行阵 | scale 鱼鳞阵 | ring 圆阵 | bagua 八卦阵
 *             (three lines to a trigram, eight trigrams round a 太极 of men). Leave out = stay in the last one
 *       move  seconds to march there from the last formation (default 0 for the first, 4 after); gait = "run" to run
 *       do    what they do once there: stand | guard | lunge | block | kneel | bow (repeats till the act ends)
 *       arms  another motion for the upper body only: {do = "sit", arms = "wave"}, {go = [0, 6], arms = "cry"} (walks and weeps).
 *             Which go together: library/motions/motions.toml (arms / legs), checked when the shot is built
 *       from = 0.8: the motion is that many seconds in when the act begins (at a hard cut they are cheering already);
 *       speed 1.5: faster;  size = 0.6 .. 1.3: how large the upper body moves;  mirror = true: left and right swapped
 *             The same posture in the next act (sit, kneel, fallen) goes on; they do not sit down twice.
 *             An act flows on from the pose the last one ended in, and from where a fall or a fight left the person.
 *       head  "nod" | "shake" (once, at the start of the act) | "down" | "up" | "left" | "right" (as long as it lasts): on top of any motion
 *       steps 8: climbs so many steps, with gait = "stairs-up" | "stairs-down" | "ladder" (a ladder also down: -8). The stairs, or the ladder and the
 *             wall it leans on (wall = false: none), stand there by themselves; they go the way the person faces. Leaders only.
 *       horse "walk" | "trot" | "gallop" (else what goes with the speed) | "rear": up on its hind legs, once;
 *             "mount" | "dismount" (2.4 s) | "fall" (1.6 s, thrown off: stays on the ground, until do = "get-up"). Who has got off can walk away, the horse stays (_on: 0 beside it, 2 on the ground, 3 up again)
 *             A leader with on = "wall" (up = 3.2 metres, wall = false: somebody else's wall) stands on top of a wall from the start; do = "wall-fall": over the edge
 *       work  false: no log, no trestles, no bench before somebody who chops, saws or hammers (they stand there by themselves)
 *       wave  0.12: each rank does it this much later than the one before (0 = all at once)
 *       spin  6: the formation turns, degrees a second (they walk it)
 *       go    [x, z]: the whole army marches this far during the act (advance)
 *   leaders [{asset = "白起", look = "战场", x, z, turn, weapon = "sword", acts = [{do = "command", at = 1.2, face = "怒"}]}, ...]
 *           people with a character card (pipeline/cards.py): the same face, build and colour as in the 2D shots.
 *           do = command: raises the sword, and brings it down at `at` seconds into the act
 *   duos    [{who = [{asset = "秦岳", look = "战场"}, {costume = "战国·士兵甲"}], x, z, turn, acts = [{do = "quarrel", secs = 5, face = ["怒", "惧"]}]}]
 *           two people recorded together: they stand as far apart as they really did, between one act and the next they step there.
 *           do = quarrel | pull | comfort | shoulder | shelter | help-up | talk | handshake | duel | spar, or each their own: do = ["bow", "stand"].
 *           Each their own also: face, arms, gait, move, speed = [first, second] ("" = nothing), go = [[x, z], [0, 0]] (who walks away stays away: no duo motion after it).
 *           gap = 1.6: metres between the two while each does their own (without it they stand where the next motion for two begins, often very close).
 *           pipeline/cards.py turns a duo into two leaders (do = "quarrel.a" / "quarrel.b", _base = where they stand, _step = seconds to step there)
 *   costume "战国·士兵甲" (in an army too: library/costumes.toml)     place "战国·军营" (library/places.toml)
 *   arrow   in an act: seconds into it when an arrow hits them in the chest; or {at = 0.1, from = 20, rise = 10}: from their left, coming down (degrees); or a list. It stays in them.
 *   reach   with do = "shoot" | "shoot-high": how many metres on the arrow comes down (24 / 60); aim = height there, metres (0)
 *   badge   "魏" or {text = "魏", color = "#2f6fb3"} on a leader, a person of a duo or an army: a card on a ribbon before the chest; badge_off = 3.2: seconds when it is torn off and thrown on the ground
 *   flags   [{text = "魏", color = "#2f6fb3", x, z, h = 4.4, turn = 0}]: banners with a character on them, waving
 *           rise = 0.4: it lies on the ground and is raised at that second; fall = 1.2: it falls over then; go = [x, z], move = 2, from = 0: it is carried that far, as an army goes
 *   card    {at = 0.1, off = 1.4, text = "吴起", back = "楚", color, back_color, dir = 1} on a leader: a big playing card behind them. Dealt at `at` seconds;
 *           at `off` it turns over (the person is gone, `back` is on it), stays `hold` seconds (0.35) and flies away to that side
 *   ruin    {at = 3, x = 0, z = -14, w = 12, h = 5.6, text = "魏", color}: a city wall behind them; the middle, w metres wide, with its gate tower comes down at `at` seconds
 *   shake   3.2 or [1, 3.2]: seconds when the camera shakes;   dust = 1: dust over the ground (a charge), 0.5 = half as much
 *   rain    true, or {at = 2, dark = 0.7}: it rains from then on, and gets darker
 *   arrows  [{at = 1, secs = 1.5, n = 60, x = 0, z = 0, w = 8, d = 5, from = 0}]: a rain of arrows on so wide and deep a patch, coming from there (degrees, 0 = from the camera side);
 *           into = {r = 0.5, low = 0.6, high = 3.2, spread = 60}: not on the ground but into a trunk or post that stands at x, z
 *   view    "front" | "drill" | "reveal" | "top" | "orbit": the camera; or cams = [{t, pos, look, fov}]
 *   sky     "dawn" | "dusk" | "day" | "bright" | "night"
 *   things  [{kind = "stove" | "tree" | "bed" | "cart" | "chest" | "tally" | "notice" | "desk" | "jars" | "water" | "mound" | "glow" | "badge", x, z, …}]: what stands there besides people (Items.tsx)
 *   y       on a leader: metres above the ground (on a bed: 0.4)
 *   tone    "喜庆" | "严肃" | "平实" | "悲壮" (library/tones.toml; arrives here as _tone): how strongly faces move, cheeks, how bright the
 *           clothes are, the sky. With a tone every soldier has a face (acts carry face = "喜" for an army too). Needs a costume.
 *   heads   "big" | "real" (_big): one choice for the whole film, project.toml [defaults]
 *           do = laugh | cheer | jump | chicken | squat-dance | cry; and once, staying as they end: slip | fall | collapse | rise
 *           gait = "walk-sad": heads down
 *   mount   "horse" (a leader, a person of a duo, an army = cavalry), coat = "bay" | "chestnut" | "black" | "white" | "dun" | "grey": rides through the whole
 *           shot; go + move make it walk, trot or gallop; arms, command, lunge … work on horseback
 *   flag    false (in an army): nobody carries the banner
 *   say_x   where on the picture (0..1920) the speaker is: the speech bubble points there
 *   prop    in an act: what the hands work with ("axe", "bow", "cup"…, PROPS); a motion brings its own, prop = "" leaves the hands empty
 *   carry   "bowl" (in an army or a leader): what the right hand holds instead of a weapon
 *   drops   [{kind = "fish" | "drumstick" | "peel" | "helmet", x, z, at = seconds, y = where it lands, to = [x, z]}]: falls from the sky; with `to` it bounces off to there
 *   decor   "lanterns": strings of red lanterns behind them;   confetti = seconds when it starts to rain
 */
import React, {useLayoutEffect, useMemo, useRef} from 'react';
import {AbsoluteFill, useRemotionEnvironment, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {SceneProps, useDraft} from '../theme';
import {useThree} from '@react-three/fiber';
import {CamKey, clamp01, dpr, Particles, propGeometry, Rig, SkyDome, ThreeCanvas, useEarthTex} from './kit';
import {Costume, Feel, feelAt, Look, tone} from '../wardrobe';
import {Ext, floorAt, roomOf} from './Places';
import {Items} from './Items';
import {Place3d} from './Place3d';
import {BESIDE, Gait, gaitFor, horseParts, horsePose, joint, leanOf, MOUNT, MOUNTING, MOUTH, riderAt, SEAT, SIZE, strideOf, THROWN} from './horse';
import {hangTex, lapels, RINGS, ROUND, robeTex, skirt, sleeve, sleeveTex, smooth, SRINGS, SROUND, still, trunk, tubeGeo} from './drape';
import LIB from './army-motions.json';

type Mo = {loop: boolean; stride: number; frames: number[][]; once?: boolean; hands?: boolean; blade?: boolean; sway?: boolean; hits?: (number | number[])[]; exact?: boolean; seat?: number[]; back?: boolean; prop?: string; work?: number[]; impact?: number; give?: number; rise?: number; ladder?: number[]; aboard?: boolean; drop?: {at: number; secs: number; to: number}; tied?: boolean; release?: number[]; loft?: number; tip?: {at: number; secs: number}; over?: number[]; plunge?: number[]};
const MO = (LIB as any).motions as Record<string, Mo>;
for (const m of Object.values(MO)) m.frames = m.frames.map((f) => Array.from(f, (v) => v / (LIB as any).unit));   // whole thousandths of a leg in the file
const [HIP, SPN, NCK, HED, RSH, REL, RHA, LSH, LEL, LHA, RHP, RKN, RAN, RTO, LHP, LKN, LAN, LTO] = Array.from({length: 18}, (_, i) => i), LOOK = 18, TIP = 19, NJ = 60;
const ONCE = new Set(['slip', 'fall', 'collapse', 'rise']);   // played once, they stay as it ends
const MERRY = new Set(['laugh', 'cheer', 'jump', 'chicken', 'squat-dance', 'cry', ...ONCE]);   // the hands are free
const once = (n: string) => ONCE.has(n) || !!MO[n]?.once, merryOf = (n: string) => MERRY.has(n) || !!MO[n]?.hands;
const ARM = 1.12;                        // and with arms a little longer: they have to show beside the body
const SQ = 0.13;                         // big heads go with shorter legs, by this much
const LEG = 0.86;                       // metres to a leg length
const rnd = (n: number) => { const s = Math.sin(n * 91.7 + 3.1) * 43758.5453; return s - Math.floor(s); };
const sm = (t: number) => { t = clamp01(t); return t * t * (3 - 2 * t); };

// ---------------- formations ----------------
/** a place: x, z, the way it faces, its rank (for waves), and whether it carries the banner */
type Slot = {x: number; z: number; ry: number; rank: number; flag?: boolean};
// 先天八卦 clockwise from the top; lines from the inside (first) outwards, 1 = whole
const TRI: [string, number[]][] = [['乾', [1, 1, 1]], ['巽', [0, 1, 1]], ['坎', [0, 1, 0]], ['艮', [0, 0, 1]], ['坤', [0, 0, 0]], ['震', [1, 0, 0]], ['离', [1, 0, 1]], ['兑', [1, 1, 0]]];

export function formation(kind: string, n: number, g: number): Slot[] {
  if (n === 1) return [{x: 0, z: 0, ry: 0, rank: 0}];
  const S: Slot[] = [];
  const block = (cols: number) => { const rows = Math.ceil(n / cols); for (let i = 0; i < n; i++) { const r = Math.floor(i / cols); S.push({x: ((i % cols) - (cols - 1) / 2) * g, z: ((rows - 1) / 2 - r) * g * 1.15, ry: 0, rank: r, flag: r === 0 && i % cols === Math.floor(cols / 2)}); } };
  if (kind === 'column') block(6);
  else if (kind === 'line') block(Math.ceil(n / 4));
  else if (kind === 'wedge') { let r = 0; while (S.length < n) { for (let c = 0; c <= r && S.length < n; c++) S.push({x: (c - r / 2) * g * 1.1, z: -r * g * 1.05, ry: 0, rank: r, flag: r === 0}); r++; } const m = r / 2; S.forEach((s) => { s.z += m * g; }); }
  else if (kind === 'goose') { for (let i = 0; i < n; i++) { const d = i % 8, k = Math.floor(i / 8), side = k % 2 ? 1 : -1, r = Math.ceil(k / 2); S.push({x: side * r * g * 1.25, z: r * g * 0.8 - d * g * 1.15 - n * g * 0.03, ry: 0, rank: d, flag: k === 0 && d === 0}); } }
  else if (kind === 'scale') {   // 鱼鳞: small blocks, each row of them one more than the row in front, overlapping like scales
    const k = 16; let made = 0, row = 1;
    while (made < n) { for (let b = 0; b < row && made < n; b++) for (let i = 0; i < k && made < n; i++, made++) S.push({x: (b - (row - 1) / 2) * g * 5.6 + ((i % 4) - 1.5) * g, z: -row * g * 4.9 - Math.floor(i / 4) * g, ry: 0, rank: row, flag: i === 1}); row++; }
    const c = (row * g * 4.9) / 2; S.forEach((s) => { s.z += c; });
  } else if (kind === 'ring') {
    let r = g * 2.2, left = n, k = 0;
    const rings: [number, number][] = [];
    while (left > 0) { const c = Math.min(left, Math.floor((2 * Math.PI * r) / (g * 1.05))); rings.push([r, c]); left -= c; r += g * 1.9; }
    for (const [q, c] of rings) { for (let i = 0; i < c; i++) { const a = (i / c) * Math.PI * 2; S.push({x: Math.sin(a) * q, z: Math.cos(a) * q, ry: a, rank: rings.length - k, flag: k === rings.length - 1 && i % Math.ceil(c / 8) === 0}); } k++; }
  } else if (kind === 'bagua') {
    const core = Math.round(n * 0.2), per = Math.floor((n - core) / 24), deep = per >= 14 ? 2 : 1, w = Math.floor(per / deep);
    const R0 = Math.max(g * 1.25 * w * 0.82, g * 9), step = g * (deep === 2 ? 3.3 : 2.5);
    TRI.forEach(([, ls], t) => {
      const a = Math.PI - (t / 8) * Math.PI * 2;   // 乾 at the far side, clockwise seen from above
      const ox = Math.sin(a), oz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
      ls.forEach((whole, l) => {
        const r = R0 + l * step;
        for (let i = 0; i < w; i++) for (let d = 0; d < deep; d++) {
          let u = (i - (w - 1) / 2) * g * 0.98;
          if (!whole) u = u * 0.86 + Math.sign(u || 1) * g * 0.95;    // a broken line: a gap in the middle
          S.push({x: ox * (r + d * g) + tx * u, z: oz * (r + d * g) + tz * u, ry: a, rank: 3 + l, flag: l === 2 && d === deep - 1 && i === Math.floor(w / 2)});
        }
      });
    });
    // 太极: a circle, the S inside it, and the two eyes
    const left = n - S.length, Rr = R0 - g * 3.1, ring = Math.round(left * 0.6), eyes = 8, sn = left - ring - eyes;
    for (let i = 0; i < ring; i++) { const a = (i / ring) * Math.PI * 2; S.push({x: Math.sin(a) * Rr, z: Math.cos(a) * Rr, ry: a, rank: 2}); }
    for (let i = 0; i < sn; i++) { const q = ((i + 0.5) / sn) * 2, up = q < 1, a = (up ? q : q - 1) * Math.PI, h = Rr / 2; S.push(up ? {x: Math.sin(a) * h * 0.92, z: -h - Math.cos(a) * h * 0.92, ry: Math.PI / 2, rank: 1} : {x: -Math.sin(a) * h * 0.92, z: h - Math.cos(a) * h * 0.92, ry: -Math.PI / 2, rank: 1}); }
    for (let i = 0; i < eyes; i++) { const a = ((i % 4) / 4) * Math.PI * 2, s = i < 4 ? -1 : 1; S.push({x: Math.sin(a) * g * 0.62, z: s * (Rr / 2) + Math.cos(a) * g * 0.62, ry: a, rank: 0, flag: i % 4 === 0}); }
  } else block(Math.max(4, Math.round(Math.sqrt(n * 1.5))));
  if (kind !== 'bagua' && kind !== 'ring') {   // the middle of the formation is where the army stands
    const zs = S.map((s) => s.z), m = (Math.min(...zs) + Math.max(...zs)) / 2;
    S.forEach((s) => { s.z -= m; });
  }
  return S;
}

/** Who goes where: short ways, and lines that do not all cross in the middle (start greedy, then swap while it helps). */
function assign(from: Slot[], to: Slot[]): number[] {
  const n = from.length, map = Array.from({length: n}, (_, i) => i);
  const key = (s: Slot) => Math.round(s.z / 3) * 1000 + s.x;
  const a = map.slice().sort((p, q) => key(from[p]) - key(from[q])), b = map.slice().sort((p, q) => key(to[p]) - key(to[q]));
  a.forEach((p, i) => { map[p] = b[i]; });
  const d = (i: number, j: number) => (from[i].x - to[j].x) ** 2 + (from[i].z - to[j].z) ** 2;
  for (let k = 0; k < n * 160; k++) {
    const i = Math.floor(rnd(k * 1.37) * n), j = Math.floor(rnd(k * 2.91 + 7) * n);
    if (i !== j && d(i, map[j]) + d(j, map[i]) < d(i, map[i]) + d(j, map[j])) { const t = map[i]; map[i] = map[j]; map[j] = t; }
  }
  return map;
}

type Act = {from?: number; arrow?: any; reach?: number; aim?: number; work?: boolean; _up?: boolean; form?: string; do?: string; secs?: number; move?: number; gait?: string; wave?: number; spin?: number; go?: number[]; face?: any; faceAt?: number; at?: number; arms?: string; prop?: string; speed?: number; size?: number; mirror?: boolean; _base?: number[]; _step?: number; _stay?: boolean; _pace?: number[]; head?: string; _since?: number; steps?: number; wall?: boolean; horse?: string; _on?: number; _tied?: boolean};
type Plan = {t0: number; act: Act; slots: Slot[]; from: Slot[] | null; move: number; secs: number; spin0: number; go0: number[]; up: number; up0: number; cyc: number; cyc0: number}[];
/** how large somebody is */
const bigOf = (A: any, i: number) => (A._look ? A.s ?? 1.04 : 0.96 + rnd(i + 40) * 0.09);

function planOf(A: any): Plan {
  const n = A.n ?? 192, g = A.gap ?? 1.3;
  let t = 0, cur: Slot[] | null = null, spin = 0, go = [0, 0], up = A.on === 'wall' ? A.up ?? 3.2 : 0, cyc = 0, last = '', low = 0;
  const L = LEG * bigOf(A, 0), LY = L * (A._costume && A._big ? 1 - SQ : 1);
  const plan: Plan = (A.acts?.length ? A.acts : [{form: 'square', secs: 1e4}]).map((act0: Act, i: number) => {
    const cl = MO[act0.gait ?? '']?.rise ? MO[act0.gait!] : null, cy = cl ? (act0.steps ?? 0) / 2 : 0;   // stairs, a ladder: so many cycles of two steps
    const act: Act = cy ? {...act0, go: [0, cl!.stride * cy * L]} : act0;
    let from = cur, slots = cur;
    if (act.form || !cur) {
      const f = formation(act.form ?? 'square', n, g);
      slots = cur ? assign(cur, f).map((k) => f[k]) : f;
    }
    const changed = !!act.form && !!from, move = act.move ?? (cy ? Math.abs(cy) * 1.2 : changed || act.go ? 4 : 0), secs = Math.max(act.secs ?? 4, move);
    const r = {t0: t, act, slots: slots!, from: changed ? from : null, move, secs, spin0: spin, go0: go, up: cl ? cl.rise! * cy * LY : 0, up0: up, cyc: cy, cyc0: last === act.gait ? cyc : 0};
    const over = MO[act.do ?? '']?.over;   // over the edge: the frames are seen from where they stand in the end, so they are there from the start
    if (over) { r.go0 = go = [go[0], go[1] + over[1] * L]; up += over[0] * LY; r.up0 = up; }
    if (MO[act.do ?? '']?.plunge) r.up = -up;   // all the way down
    up += r.up; low = Math.min(low, up); cyc = r.cyc0 + cy; last = act.gait ?? '';
    t += secs; cur = slots; spin += ((act.spin ?? 0) * Math.PI / 180) * secs; go = [go[0] + (act.go?.[0] ?? 0), go[1] + (act.go?.[1] ?? 0)];
    return r;
  });
  for (const p of plan) p.up0 -= low;   // who comes down starts up there
  return plan;
}

/** Where soldier i is at time t (in the army's own space). */
function where(P: Plan, i: number, t: number): {x: number; y: number; z: number; ry: number; k: number} {
  let k = 0;
  while (k < P.length - 1 && t >= P[k + 1].t0) k++;
  const a = P[k], s = t - a.t0, to = a.slots[i];
  let x = to.x, z = to.z;
  if (a.from) {
    const lag = 0.25 * rnd(i + 5) * Math.min(1, a.move / 4), u = sm((s - lag) / Math.max(0.1, a.move - 0.3));
    x = a.from[i].x + (to.x - a.from[i].x) * u; z = a.from[i].z + (to.z - a.from[i].z) * u;
  }
  const w = (a.act.spin ?? 0) * Math.PI / 180, tt = Math.min(s, a.secs), ramp = Math.min(1.2, a.secs / 3);
  const turned = a.spin0 + w * (tt < ramp ? (tt * tt) / (2 * ramp) * (a.secs / (a.secs - ramp / 2)) : (tt - ramp / 2) * (a.secs / (a.secs - ramp / 2)));
  const c = Math.cos(turned), n = Math.sin(turned), gu = a.act.go ? sm(s / Math.max(0.1, a.move)) : 0, pl = MO[a.act.do ?? '']?.plunge, dy = pl ? clamp01((s * (a.act.speed ?? 1) - pl[0]) / (pl[1] - pl[0])) ** 2 : gu;
  return {x: x * c + z * n + a.go0[0] + (a.act.go?.[0] ?? 0) * gu, y: a.up0 + a.up * dy, z: -x * n + z * c + a.go0[1] + (a.act.go?.[1] ?? 0) * gu, ry: to.ry + turned, k};
}

/** a feeling, held back or let go (tone.face) */
const toned = (e: Feel, k: number): Feel => k === 1 ? e : {...e, brow: e.brow * k, lift: e.lift * k, eye: 1 + (e.eye - 1) * k, curve: e.curve * k, open: e.open * k, skew: e.skew * k};

const sample = (m: Mo, x: number, out: Float32Array) => {
  const n = m.frames.length, i = m.loop ? ((x % n) + n) % n : Math.max(0, Math.min(n - 1, x)), p = m.frames[Math.floor(i)], q = m.frames[m.loop ? (Math.floor(i) + 1) % n : Math.min(n - 1, Math.floor(i) + 1)], w = i % 1;
  const nj = p.length;
  for (let j = 0; j < nj; j++) out[j] = p[j] + (q[j] - p[j]) * w;
  if (nj < 57) { out[54] = out[6]; out[55] = out[7]; out[56] = out[8] + 0.22; }   // recorded without the head's direction: straight ahead
  if (nj < NJ) for (let c = 0; c < 3; c++) out[57 + c] = 2 * out[18 + c] - out[15 + c];   // no sword of its own: on from the forearm
};
const isFree = (n?: string) => !!n && MO[n]?.frames[0].length > 54;
/** left and right swapped */
const flip = (J: Float32Array) => {
  for (let j = 0; j < 20; j++) J[j * 3] = -J[j * 3];
  for (const [a, b] of [[RSH, LSH], [REL, LEL], [RHA, LHA], [RHP, LHP], [RKN, LKN], [RAN, LAN], [RTO, LTO]]) for (let c = 0; c < 3; c++) { const v = J[a * 3 + c]; J[a * 3 + c] = J[b * 3 + c]; J[b * 3 + c] = v; }
};
const UPPER = [SPN, NCK, HED, RSH, REL, RHA, LSH, LEL, LHA, LOOK, TIP];
/** the upper body of U on the legs of J, turned to where those hips look */
const graft = (J: Float32Array, U: Float32Array) => {
  const yaw = (A: Float32Array) => Math.atan2(A[LHP * 3 + 2] - A[RHP * 3 + 2], A[LHP * 3] - A[RHP * 3]), d = yaw(U) - yaw(J), c = Math.cos(d), s = Math.sin(d);
  for (const j of UPPER) { const x = U[j * 3] - U[0], z = U[j * 3 + 2] - U[2]; J[j * 3] = J[0] + x * c + z * s; J[j * 3 + 1] = J[1] + U[j * 3 + 1] - U[1]; J[j * 3 + 2] = J[2] - x * s + z * c; }
};
const CHAIN: [number, number][] = [[HIP, SPN], [SPN, NCK], [NCK, HED], [NCK, LOOK], [NCK, RSH], [RSH, REL], [REL, RHA], [NCK, LSH], [LSH, LEL], [LEL, LHA]];
/** the upper body moves more or less than it did (the bones stay as long as they are) */
const amplify = (J: Float32Array, k: number) => {
  const S = MO.stand.frames[0], P = J.slice();
  for (const [a, b] of CHAIN) {
    const v = [0, 0, 0], l = Math.hypot(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]) || 1e-6;
    if (b === LOOK) { for (let c = 0; c < 3; c++) J[b * 3 + c] = J[a * 3 + c] + P[b * 3 + c] - P[a * 3 + c]; continue; }
    const s = [0, 1, 2].map((c) => S[b * 3 + c] - S[a * 3 + c]), sl = Math.hypot(...s) || 1e-6;
    for (let c = 0; c < 3; c++) v[c] = s[c] / sl + ((P[b * 3 + c] - P[a * 3 + c]) / l - s[c] / sl) * k;
    const m = Math.hypot(...v) || 1e-6;
    for (let c = 0; c < 3; c++) J[b * 3 + c] = J[a * 3 + c] + (v[c] / m) * l;
  }
};
const DRILL = new Set(['lunge', 'block', 'guard', 'shoot', 'shoot-high', 'command', 'bow', 'kneel', 'stand']);   // (cards.py DRILL warns of a wave in the first four)
const TMP = new Float32Array(NJ);
const LIMBS = [[RSH, REL, RHA], [LSH, LEL, LHA], [RHP, RKN, RAN], [LHP, LKN, LAN]], UARM = [0.5, -0.7, 0.5], THIGH = [0.15, -0.85, 0.5];
const SIDE = Array.from({length: 8}, () => new THREE.Vector3()), S1 = new THREE.Vector3(), S2 = new THREE.Vector3(), W0 = new THREE.Vector3(), D1 = new THREE.Vector3(), D2 = new THREE.Vector3(), TURN = new THREE.Quaternion(), HEADTURN = new THREE.Quaternion();
/** v turned the shortest way that takes the direction p to q */
const swing = (v: THREE.Vector3, p: THREE.Vector3, q: THREE.Vector3) => v.applyQuaternion(TURN.setFromUnitVectors(p, q));
/** one motion, `own` seconds into it, for soldier i */
const play = (name: string, own: number, i: number, out: Float32Array) => {
  const mo = MO[name], N = mo.frames.length, len = N / 30, idle = name === 'guard' || name === 'stand';
  if (idle || mo.sway) { const v = ((own <= 0 ? 0 : own) * 30 + (idle ? rnd(i) * 40 : 0)) % (2 * N - 2); sample(mo, v >= N ? 2 * N - 2 - v : v, out); }
  else sample(mo, (own <= 0 ? 0 : name === 'kneel' || once(name) ? own : own % len) * 30, out);
};
/** how large the tone makes a gesture; where hands touch somebody, or the body lies on the ground, it stays as it is */
const grand = (act: Act, k: number) => { const n = act.do ?? 'stand', one = (x: string) => { const m = MO[x]; return !!m && !m.exact && !m.once && m.frames[0].length < NJ && !(/\.[ab]$/.test(x) && !m.sway); }; return act.arms ? (one(act.arms) ? k : 1) : n !== 'stand' && n !== 'guard' && one(n) ? k : 1; };
/** what an act does with the body: the motion, the other upper body, larger or smaller, mirrored; where the person stands */
const pose = (act: Act, own: number, i: number, out: Float32Array, ample = 1) => {
  const s = own * (act.speed ?? 1);
  play(MO[act.do ?? 'stand'] ? act.do ?? 'stand' : 'stand', s + (act._since ?? 0) + (act.from ?? 0), i, out);   // (_since: sits already, and now does something with the arms)
  if (act.arms && MO[act.arms]) { play(act.arms, s, i, TMP); graft(out, TMP); }
  const size = act.size ?? grand(act, ample);
  if (size !== 1) amplify(out, size);
  if (act.mirror) flip(out);
  shift(out, act);
};
/** turned round the middle */
const turnBy = (J: Float32Array, a: number) => { const c = Math.cos(a), s = Math.sin(a); for (let j = 0; j < NJ / 3; j++) { const x = J[j * 3], z = J[j * 3 + 2]; J[j * 3] = x * c + z * s; J[j * 3 + 2] = -x * s + z * c; } };
/** stands still: the feet under the hips */
const under = (J: Float32Array) => { const S = MO.stand.frames[0]; for (const j of [RKN, RAN, RTO, LKN, LAN, LTO]) { J[j * 3] = J[0] + S[j * 3] - S[0]; J[j * 3 + 1] = S[j * 3 + 1]; J[j * 3 + 2] = J[2] + S[j * 3 + 2] - S[2]; } };
const shift = (J: Float32Array, act: Act) => { if (act._base) for (let j = 0; j < 20; j++) { J[j * 3] += act._base[0]; J[j * 3 + 2] += act._base[1]; } };

// ---------------- what the hands work with ----------------
/** how: two = along both hands, the head past the left one (tail: past the right one);  fore = on from the right forearm;  cup = upright in the right hand;
 *  left = upright in the left hand;  arms = lies between the hands;  table = stands before them, as high as the hands work;  bow = drawn from the left hand to the right */
type PropDef = {how: 'two' | 'fore' | 'cup' | 'arms' | 'table' | 'bow' | 'push' | 'under'; make: () => Prt[]};
const WOOD = '#8a5a30', DARKW = '#5a3a20', IRON = '#aeb4bd';
const PR = {
  box: (a: number, b: number, c: number) => new THREE.BoxGeometry(a, b, c), cyl: (r0: number, r1: number, h: number, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n),
  table: (w: number, d: number): Prt[] => [[new THREE.BoxGeometry(w, 0.06, d), WOOD, [0, -0.03, 0]], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => [new THREE.BoxGeometry(0.06, 1.2, 0.06), DARKW, [x * (w / 2 - 0.06), -0.66, z * (d / 2 - 0.06)]] as Prt)],
};
const PROPS: Record<string, PropDef> = {
  axe: {how: 'two', make: () => [[PR.cyl(0.02, 0.024, 0.95), WOOD, [0, 0.2, 0]], [PR.box(0.04, 0.13, 0.24), IRON, [0, 0.6, 0.09]]]},
  hoe: {how: 'two', make: () => [[PR.cyl(0.018, 0.022, 1.35), WOOD, [0, 0.25, 0]], [PR.box(0.18, 0.03, 0.24), IRON, [0, 0.92, 0.11], [0.35, 0, 0]]]},
  broom: {how: 'two', make: () => [[PR.cyl(0.016, 0.02, 1.2), WOOD, [0, 0.2, 0]], [new THREE.ConeGeometry(0.17, 0.42, 9), '#c9a45a', [0, 0.92, 0], [Math.PI, 0, 0], [1, 1, 0.5]]]},
  oar: {how: 'two', make: () => [[PR.cyl(0.018, 0.022, 1.5), WOOD, [0, 0.3, 0]], [PR.box(0.17, 0.42, 0.03), WOOD, [0, 1.2, 0]]]},
  sapling: {how: 'arms', make: () => [[PR.cyl(0.016, 0.026, 0.8), DARKW, [0, -0.08, 0.26]], [new THREE.SphereGeometry(0.17, 9, 7), '#5f9a4a', [0, 0.36, 0.3]], [new THREE.SphereGeometry(0.12, 9, 7), '#74b05a', [0.1, 0.5, 0.34]], [new THREE.SphereGeometry(0.13, 9, 7), '#6b4a30', [0, -0.5, 0.26], undefined, [1, 0.8, 1]]]},
  hammer: {how: 'fore', make: () => [[PR.cyl(0.02, 0.022, 0.46), WOOD, [0, 0.17, 0]], [PR.box(0.11, 0.11, 0.25), IRON, [0, 0.4, 0]]]},
  torch: {how: 'cup', make: () => [[PR.cyl(0.024, 0.018, 0.7), DARKW, [0, 0.12, 0.03]], [PR.cyl(0.06, 0.04, 0.15), '#3a2418', [0, 0.5, 0.03]], [new THREE.SphereGeometry(0.1, 10, 8), '#ff8a2a', [0, 0.62, 0.03], undefined, [1, 1.15, 1]], [new THREE.ConeGeometry(0.095, 0.3, 9), '#ff9a30', [0, 0.82, 0.03]], [new THREE.SphereGeometry(0.06, 9, 7), '#ffec9a', [0, 0.63, 0.09], undefined, [1, 1.3, 1]]]},
  saw: {how: 'fore', make: () => [[PR.box(0.035, 0.12, 0.06), DARKW, [0, 0.02, 0]], [PR.box(0.012, 0.6, 0.11), IRON, [0, 0.36, 0]]]},
  brush: {how: 'fore', make: () => [[PR.cyl(0.016, 0.016, 0.42), WOOD, [0, 0.12, 0]], [new THREE.ConeGeometry(0.032, 0.12, 8), '#1c1a20', [0, 0.38, 0]]]},
  rod: {how: 'fore', make: () => [[PR.cyl(0.008, 0.02, 2.3), '#b98d4a', [0, 1.0, 0]], [PR.cyl(0.004, 0.004, 1.3, 4), '#f4efe4', [0, 1.72, 0.45], [1.0, 0, 0]]]},
  needle: {how: 'arms', make: () => [[PR.box(0.34, 0.02, 0.26), '#c9695a', [0, -0.03, 0.05]], [PR.box(0.3, 0.2, 0.02), '#c9695a', [0, -0.13, 0.17]]]},
  cup: {how: 'cup', make: () => [[PR.cyl(0.095, 0.065, 0.15), '#8a5a3a', [0, 0.06, 0.06]], [PR.cyl(0.084, 0.084, 0.014), '#f1e3b8', [0, 0.132, 0.06]]]},
  bowl: {how: 'cup', make: () => [[PR.cyl(0.12, 0.06, 0.09, 14), '#f4efe4', [0, 0.03, 0.04]], [new THREE.SphereGeometry(0.1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#fffdf6', [0, 0.07, 0.04], undefined, [1, 0.6, 1]]]},
  baby: {how: 'arms', make: () => [[new THREE.CapsuleGeometry(0.11, 0.24, 4, 10), '#e7a1a8', [0, 0.05, 0.05], [0, 0, Math.PI / 2]], [new THREE.SphereGeometry(0.095, 12, 9), '#fbf6ee', [0.24, 0.1, 0.06]], [new THREE.SphereGeometry(0.1, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2), '#e7a1a8', [0.255, 0.11, 0.05], [0, 0, -0.9]]]},
  board: {how: 'table', make: () => [...PR.table(1.1, 0.55), [PR.box(0.5, 0.04, 0.32), '#d9b27a', [0, 0.02, 0]], [PR.cyl(0.035, 0.035, 0.24), '#6fae4f', [0.08, 0.075, 0], [0, 0, 1.57]], [PR.cyl(0.03, 0.03, 0.16), '#e8803a', [-0.14, 0.07, 0.05], [0, 0.5, 1.57]]]},
  dough: {how: 'table', make: () => [...PR.table(1.1, 0.55), [new THREE.SphereGeometry(0.16, 14, 9), '#f3e6c8', [0, 0.05, 0], undefined, [1.25, 0.5, 1]]]},
  // paper, an ink stone, a pile of books; the brush in the hand comes with it
  paper: {how: 'table', make: () => [...PR.table(1.35, 0.66), [PR.box(0.52, 0.012, 0.36), '#fbf4e2', [-0.06, 0.008, 0]], ...[0, 1, 2, 3, 4].map((i) => [PR.box(0.012, 0.004, 0.1 + 0.05 * ((i * 7) % 4)), '#2a2420', [0.14 - i * 0.05, 0.017, 0.02 * ((i * 3) % 3)]] as Prt),
    [PR.box(0.16, 0.035, 0.12), '#2b2a30', [-0.5, 0.018, 0.1]], ...[0, 1, 2, 3].map((i) => [PR.box(0.26, 0.05, 0.34), i % 2 ? '#3f5f86' : '#8a4a3a', [0.48, 0.026 + i * 0.052, 0.04], [0, 0.06 * i, 0]] as Prt)]},
  pen: {how: 'fore', make: () => [[PR.cyl(0.012, 0.012, 0.32), WOOD, [0, -0.02, 0]], [new THREE.ConeGeometry(0.022, 0.08, 8), '#1c1a20', [0, 0.17, 0]]]},
  qin: {how: 'table', make: () => [...PR.table(1.3, 0.42), [PR.box(1.15, 0.06, 0.2), '#3a241a', [0, 0.05, 0]], ...[-2, -1, 0, 1, 2].map((i) => [PR.box(1.1, 0.004, 0.004), '#f1e3b8', [0, 0.084, i * 0.03]] as Prt)]},
  drum: {how: 'table', make: () => [[PR.cyl(0.34, 0.34, 0.42, 18), '#b23a2c', [0, -0.22, 0]], [PR.cyl(0.35, 0.35, 0.02, 18), '#f1e6cf', [0, 0, 0]], [PR.cyl(0.355, 0.355, 0.04, 18), '#d9b45a', [0, -0.05, 0]], ...[0, 1, 2].map((i) => [PR.box(0.05, 0.9, 0.05), DARKW, [Math.sin(i * 2.09) * 0.27, -0.72, Math.cos(i * 2.09) * 0.27]] as Prt)]},
  desk: {how: 'table', make: () => [...PR.table(1.25, 0.6), [PR.cyl(0.045, 0.045, 0.34), '#c9a35a', [0.36, 0.045, -0.02], [0, 0.35, Math.PI / 2]], [PR.box(0.3, 0.012, 0.2), '#dcbf7c', [0.3, 0.008, 0.12], [0, 0.2, 0]], [PR.cyl(0.05, 0.036, 0.09), '#8a5a3a', [-0.44, 0.045, -0.08]]]},
  scroll: {how: 'arms', make: () => [[PR.cyl(0.05, 0.05, 0.4, 12), '#c9a35a', [0, 0.02, 0.05], [0, 0, Math.PI / 2]], ...[-0.11, 0.11].map((x) => [PR.cyl(0.054, 0.054, 0.025, 12), '#a8322a', [x, 0.02, 0.05], [0, 0, Math.PI / 2]] as Prt)]},
  box: {how: 'arms', make: () => [[PR.box(0.3, 0.16, 0.2), '#8e2b2b', [0, 0.07, 0.07]], [PR.box(0.32, 0.04, 0.22), '#d9b45a', [0, 0.16, 0.07]], [PR.box(0.05, 0.06, 0.02), '#f2d48a', [0, 0.12, 0.18]]]},
  feast: {how: 'table', make: () => [[PR.box(1.25, 0.06, 0.62), WOOD, [0, -0.03, 0]], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => [PR.box(0.07, 0.76, 0.07), DARKW, [x * 0.55, -0.42, z * 0.25]] as Prt), ...[-1, 1].map((z) => [PR.box(1.04, 0.09, 0.03), DARKW, [0, -0.1, z * 0.25]] as Prt)]},
  vase: {how: 'cup', make: () => [[new THREE.SphereGeometry(0.115, 14, 10), '#a4623a', [0, 0.07, 0.07], undefined, [1, 0.95, 1]], [PR.cyl(0.055, 0.075, 0.09, 12), '#a4623a', [0, 0.19, 0.07]], [PR.cyl(0.075, 0.06, 0.03, 12), '#7c4527', [0, 0.24, 0.07]], [PR.cyl(0.117, 0.117, 0.02, 14), '#e3c79a', [0, 0.09, 0.07]]]},
  stretcher: {how: 'under', make: () => [...[-0.27, 0.27].map((x) => [PR.cyl(0.024, 0.024, 4.2), WOOD, [x, 0, -0.1], [Math.PI / 2, 0, 0]] as Prt), [PR.box(0.54, 0.025, 2.1), '#cdb98f', [0, 0.012, -0.1]], ...[-1.15, 0.95].map((z) => [PR.cyl(0.018, 0.018, 0.56), DARKW, [0, 0.005, z], [0, 0, Math.PI / 2]] as Prt)]},
  crate: {how: 'push', make: () => [[PR.box(0.95, 0.72, 0.72), WOOD, [0, 0.36, 0]], ...[0.05, 0.67].map((y) => [PR.box(0.99, 0.07, 0.76), DARKW, [0, y, 0]] as Prt), ...[-0.46, 0.46].map((x) => [PR.box(0.07, 0.72, 0.76), DARKW, [x, 0.36, 0]] as Prt)]},
  bow: {how: 'bow', make: () => [[new THREE.TorusGeometry(0.62, 0.016, 6, 20, 2.0), DARKW, [0, 0, -0.62], [0, -Math.PI / 2, -1]]]},
};
/** the head on its own, on top of whatever the body does (act.head): [down, to the left] in radians, `s` seconds into the act */
const HEADS: Record<string, (s: number) => [number, number]> = {
  nod: (s) => { const u = (s - 0.25) / 1.5; return u > 0 && u < 1 ? [0.42 * Math.pow(Math.sin(u * 3 * Math.PI), 2) * (1 - 0.35 * u), 0] : [0, 0]; },
  shake: (s) => { const u = (s - 0.25) / 1.6; return u > 0 && u < 1 ? [0.06 * Math.sin(u * Math.PI), 0.5 * Math.sin(u * 5 * Math.PI) * Math.min(1, (1 - u) * 2.5)] : [0, 0]; },
  down: () => [0.5, 0], up: () => [-0.38, 0], left: () => [0, 0.75], right: () => [0, -0.75],
};
const headOf = (act: Act, s: number): [number, number] => HEADS[act.head ?? '']?.(s * (act.speed ?? 1)) ?? [0, 0];
const BREAKS = new Set(['vase', 'cup', 'bowl']);
/** when, in the shot, the thing an act throws down reaches the ground; from when it is in the air */
const landing = (p: Plan[number]) => { const d = MO[p.act.arms ?? '']?.drop ?? MO[p.act.do ?? '']?.drop, v = p.act.speed ?? 1, t0 = p.t0 + p.move + (p.act._step ?? 0); return d && !p.act._since ? {off: t0 + d.at / v, on: t0 + d.at / v + d.secs, to: d.to} : null; };
/** a table that is thrown over: 0 stands .. 1 lies upside down */
const tipped = (P: Plan, n: string, t: number) => { for (const p of P) { const m = MO[p.act.do ?? '']?.tip; if (m && propOf(p.act) === n) { const s = t - p.t0 - p.move - (p.act._step ?? 0) - m.at / (p.act.speed ?? 1); if (s > 0) return {u: Math.min(1, s / m.secs), s}; } } return null; };
/** where the table of prop n stands: the middle of its top, and the way it faces */
const tableAt = (P: Plan, i: number, n: string, k: number, big3: boolean) => {
  const T0 = P.find((x) => propOf(x.act) === n)!, A0 = T0.act, U = MO[A0.arms ?? ''], w1 = MO[A0.arms ? A0.arms : A0.do ?? 'stand'], q1 = where(P, i, T0.t0 + (A0.go ? T0.move : 0) + 1e-3), c1 = Math.cos(q1.ry), s1 = Math.sin(q1.ry);
  const D0 = MO[A0.do ?? 'stand'] ?? MO.stand, hip = D0.frames[D0.once ? D0.frames.length - 1 : 0][1], sink = U ? U.frames[0][1] - hip : 0, [h, z] = w1?.work ?? [0.95, 0.55];
  const at = new THREE.Vector3(q1.x + s1 * (z * k + 0.05), 0, q1.z + c1 * (z * k + 0.05)); if (A0._base) at.add(new THREE.Vector3(A0._base[0] * c1 + A0._base[1] * s1, 0, -A0._base[0] * s1 + A0._base[1] * c1).multiplyScalar(k));
  at.y = (h - sink - (big3 ? hip * SQ : 0)) * k - (n === 'drum' ? 0.1 : 0.03);
  return {at, ry: q1.ry};
};
/** the motion that lets go of an arrow in this act, if there is one */
const bowOf = (act: Act) => [act.arms, act.do].find((n) => n && MO[n]?.release) ?? '';
const ARROW = () => propGeometry([[PR.cyl(0.009, 0.009, 0.8, 5), WOOD, [0, 0.4, 0]], [new THREE.ConeGeometry(0.024, 0.08, 6), IRON, [0, 0.83, 0]], [PR.box(0.05, 0.1, 0.004), '#e5322b', [0, 0.06, 0]], [PR.box(0.004, 0.1, 0.05), '#e5322b', [0, 0.06, 0]]]);
const propOf = (act: Act) => act.prop ?? MO[act.arms ?? '']?.prop ?? MO[act.do ?? '']?.prop ?? MO[act.gait ?? '']?.prop;

// ---------------- clothes, hats and faces ----------------
/** rows of scales or plates, repeated round the body */
const plateTex = (kind: string, color: string, edge: string) => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!, sc = kind === 'scale', n = sc ? 14 : 9, w = 256 / n;
  g.fillStyle = color; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < n; y++) for (let x = -1; x <= n; x++) {
    const px = x * w + (sc && y % 2 ? w / 2 : 0), py = y * w;
    if (sc) { g.strokeStyle = tone(color, 1.42); g.lineWidth = 2.6; g.beginPath(); g.arc(px + w / 2, py, w * 0.52, 0.1, Math.PI - 0.1); g.stroke(); }
    else { g.strokeStyle = tone(color, 0.5); g.lineWidth = 4; g.strokeRect(px, py, w, w); g.fillStyle = edge; g.fillRect(px + w / 2 - 2, py + 5, 4, 4); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(sc ? 3 : 2.4, sc ? 1.5 : 1); t.anisotropy = 4;
  return t;
};
type Prt = [THREE.BufferGeometry, string, number[], number[]?, number[]?];
/** hat with the hair under it, round the middle of the head (radius 0.185, facing +z) */
const hatGeo = (h: Costume['hat'], hair: string) => {
  const cap = new THREE.SphereGeometry(0.197, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.5), t = h.trim ?? '#c79a3e';
  const P: Prt[] = [[cap, hair, [0, 0.012, -0.022], [-0.32, 0, 0]]];
  const cone = (r: number, l: number) => new THREE.ConeGeometry(r, l, 7), bx = (a: number, b: number, c: number) => new THREE.BoxGeometry(a, b, c);
  if (h.kind === 'forked') P.push([new THREE.CylinderGeometry(0.175, 0.202, 0.1, 12), h.color, [0, 0.105, -0.02], [-0.16, 0, 0]], [new THREE.CylinderGeometry(0.205, 0.208, 0.026, 12), t, [0, 0.062, -0.014], [-0.16, 0, 0]], [bx(0.085, 0.17, 0.05), h.color, [-0.062, 0.2, -0.085], [-0.75, 0, 0.12]], [bx(0.085, 0.17, 0.05), h.color, [0.062, 0.2, -0.085], [-0.75, 0, -0.12]], [bx(0.085, 0.05, 0.13), h.color, [-0.072, 0.24, -0.185], [0.25, 0, 0.12]], [bx(0.085, 0.05, 0.13), h.color, [0.072, 0.24, -0.185], [0.25, 0, -0.12]]);
  else if (h.kind === 'long') P.push([new THREE.SphereGeometry(0.07, 8, 6), hair, [0, 0.19, -0.06]], [bx(0.13, 0.05, 0.42), h.color, [0, 0.25, -0.09], [0.42, 0, 0]], [bx(0.02, 0.056, 0.424), t, [0, 0.252, -0.09], [0.42, 0, 0]]);
  else if (h.kind === 'tall') P.push([new THREE.CylinderGeometry(0.075, 0.15, 0.32, 8), h.color, [0, 0.26, -0.1], [-0.5, 0, 0]], [new THREE.CylinderGeometry(0.158, 0.162, 0.03, 8), t, [0, 0.145, -0.03], [-0.08, 0, 0]]);
  else if (h.kind === 'jinxian') P.push([bx(0.23, 0.2, 0.05), h.color, [0, 0.2, 0.13], [0.12, 0, 0]], [bx(0.23, 0.03, 0.36), h.color, [0, 0.245, -0.03], [-0.42, 0, 0]], [bx(0.23, 0.12, 0.3), h.color, [0, 0.15, -0.03], [-0.12, 0, 0]], [bx(0.03, 0.034, 0.362), t, [0, 0.248, -0.03], [-0.42, 0, 0]], [new THREE.CylinderGeometry(0.204, 0.206, 0.035, 12), t, [0, 0.08, -0.01], [-0.12, 0, 0]]);
  else if (h.kind === 'wubian') P.push([new THREE.SphereGeometry(0.213, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), h.color, [0, 0.045, -0.024], [-0.16, 0, 0], [1, 1.22, 1]], [new THREE.CylinderGeometry(0.212, 0.214, 0.035, 12), t, [0, 0.07, -0.014], [-0.14, 0, 0]]);
  else if (h.kind === 'futou') P.push([new THREE.SphereGeometry(0.21, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), h.color, [0, 0.03, -0.018], [-0.2, 0, 0]], [new THREE.SphereGeometry(0.115, 10, 7), h.color, [0, 0.235, -0.075], undefined, [1.15, 1, 0.85]], [bx(0.03, 0.26, 0.012), h.color, [-0.06, -0.03, -0.235], [0.14, 0, 0.12]], [bx(0.03, 0.26, 0.012), h.color, [0.06, -0.03, -0.235], [0.14, 0, -0.12]]);
  else if (h.kind === 'dome') P.push([new THREE.SphereGeometry(0.214, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.53), h.color, [0, 0.03, -0.012], [-0.12, 0, 0]], [new THREE.CylinderGeometry(0.212, 0.29, 0.24, 12, 1, true, Math.PI * 0.36, Math.PI * 1.28), tone(h.color, 0.8), [0, -0.07, -0.01]], [new THREE.CylinderGeometry(0.217, 0.219, 0.032, 12), t, [0, 0.055, -0.006], [-0.1, 0, 0]], [cone(0.045, 0.2), t, [0, 0.32, -0.04], [-0.25, 0, 0]]);
  else if (h.kind === 'wrap') P.push([new THREE.SphereGeometry(0.212, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.5), h.color, [0, 0.03, -0.018], [-0.22, 0, 0]], [cone(0.05, 0.12), tone(h.color, 0.8), [-0.045, 0.02, -0.24], [0, 0, 1.2]], [cone(0.05, 0.12), tone(h.color, 0.8), [0.045, 0.02, -0.24], [0, 0, -1.2]]);
  else if (h.kind === 'peaked') P.push([new THREE.CylinderGeometry(0.245, 0.2, 0.09, 14), h.color, [0, 0.16, -0.01], [-0.06, 0, 0]], [new THREE.CylinderGeometry(0.203, 0.205, 0.05, 14), t, [0, 0.095, -0.006], [-0.06, 0, 0]], [bx(0.22, 0.014, 0.12), tone(h.color, 0.5), [0, 0.07, 0.225], [0.3, 0, 0]]);
  else if (h.kind === 'helmet') P.push([new THREE.SphereGeometry(0.212, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.55), h.color, [0, 0.02, -0.014]], [cone(0.04, 0.16), t, [0, 0.28, -0.01]]);
  else if (h.kind === 'mian') {   // 冕: a board, higher at the back, strings of beads before and behind
    P.push([new THREE.CylinderGeometry(0.13, 0.17, 0.14, 12), h.color, [0, 0.2, -0.02], [-0.06, 0, 0]], [new THREE.CylinderGeometry(0.172, 0.176, 0.03, 12), t, [0, 0.14, -0.015], [-0.06, 0, 0]], [bx(0.25, 0.022, 0.42), h.color, [0, 0.285, 0], [0.09, 0, 0]], [bx(0.255, 0.012, 0.425), t, [0, 0.27, 0], [0.09, 0, 0]]);
    for (const d of [-1, 1]) for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) P.push([new THREE.SphereGeometry(0.0125, 6, 4), j % 2 ? '#f4efe4' : t, [(i - 2.5) * 0.043, 0.285 - d * 0.024 - 0.03 - j * 0.028, d * 0.202]]);
  } else if (h.kind === 'bun') P.push([new THREE.SphereGeometry(0.212, 12, 9, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, [0, 0.012, -0.03], [-0.52, 0, 0]], [new THREE.SphereGeometry(0.1, 10, 8), hair, [0, 0.12, -0.2], undefined, [1.1, 0.9, 0.9]], [new THREE.CylinderGeometry(0.009, 0.009, 0.34, 6), h.color, [0, 0.14, -0.2], [0, 0, Math.PI / 2]], [new THREE.SphereGeometry(0.024, 8, 6), t, [0.17, 0.14, -0.2]], [new THREE.SphereGeometry(0.024, 8, 6), t, [-0.17, 0.14, -0.2]]);
  else if (h.kind === 'knot') P.push([new THREE.SphereGeometry(0.072, 8, 6), hair, [0.03, 0.225, -0.03]], [new THREE.CylinderGeometry(0.055, 0.062, 0.035, 8), h.color, [0.027, 0.178, -0.03]]);
  return propGeometry(P);
};
/** cloth or card with a character on it */
const wordTex = (text: string, color: string, w: number, h: number, edge = '#f4e6c4', ink = '#fff8e8') => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!, L = [...text];
  g.fillStyle = color; g.fillRect(0, 0, w, h); g.strokeStyle = edge; g.lineWidth = w * 0.05; g.strokeRect(w * 0.045, w * 0.045, w * 0.91, h - w * 0.09);
  const q = Math.min(w * 0.72, (h * 0.8) / L.length); g.fillStyle = ink; g.font = `bold ${q}px "Noto Serif SC", "Noto Serif CJK SC", serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  L.forEach((s, i) => g.fillText(s, w / 2, h / 2 + (i - (L.length - 1) / 2) * q * 1.06 + q * 0.04));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
const badgeOf = (A: any) => A.badge ? {color: '#2f6fb3', ...(typeof A.badge === 'string' ? {text: A.badge} : A.badge)} : null;
const beardGeo = (k: Look) => {
  const h = k.hair ?? '#2a2228', P: Prt[] = [], b = k.beard ?? 'none', bx = (a: number, c: number, d: number) => new THREE.BoxGeometry(a, c, d);
  if (b === 'long') P.push([new THREE.ConeGeometry(0.095, 0.4, 7), h, [0, -0.27, 0.13], [Math.PI - 0.12, 0, 0], [1, 1, 0.5]]);
  if (b === 'short') P.push([new THREE.SphereGeometry(0.187, 12, 8, 0, Math.PI * 2, Math.PI * 0.66, Math.PI * 0.34), h, [0, -0.018, 0.014]], [new THREE.ConeGeometry(0.075, 0.14, 7), h, [0, -0.2, 0.1], [Math.PI - 0.2, 0, 0], [1, 1, 0.6]]);
  if (b !== 'none') P.push([bx(0.062, 0.014, 0.02), h, [-0.036, -0.052, 0.18], [0, -0.2, 0.32]], [bx(0.062, 0.014, 0.02), h, [0.036, -0.052, 0.18], [0, 0.2, -0.32]]);
  if (k.scar) P.push([bx(0.012, 0.085, 0.01), '#b0524a', [-0.108, 0.03, 0.152], [0, -0.6, -0.08]]);
  return P.length ? propGeometry(P) : null;
};

// ---------------- the soldiers ----------------
const cyl = (r0: number, r1: number, k = 7) => { const g = new THREE.CylinderGeometry(r1, r0, 1, k, 1); g.translate(0, 0.5, 0); return g; };
const useParts = () => useMemo(() => {
  const spear = new THREE.CylinderGeometry(0.022, 0.022, 2.5, 5); spear.translate(0, 0.55, 0);
  const tip = new THREE.ConeGeometry(0.055, 0.28, 4); tip.translate(0, 1.94, 0);
  const plume = new THREE.ConeGeometry(0.09, 0.2, 6); plume.translate(0, 1.72, 0);
  const helmet = new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52); helmet.translate(0, 0.02, -0.012);
  const crest = new THREE.ConeGeometry(0.05, 0.2, 6); crest.translate(0, 0.27, 0);
  const shield = new THREE.BoxGeometry(0.52, 0.8, 0.05);
  const boss = new THREE.SphereGeometry(0.1, 8, 5); boss.scale(1, 1, 0.5); boss.translate(0, 0, 0.04);
  const pole = new THREE.CylinderGeometry(0.03, 0.03, 4, 5); pole.translate(0, 1.3, 0);
  const cloth = new THREE.PlaneGeometry(1.0, 1.5, 5, 1); cloth.translate(0.55, 2.4, 0);
  const foot = new THREE.BoxGeometry(0.11, 0.09, 0.27); foot.translate(0, -0.03, 0.07);
  const e1 = new THREE.SphereGeometry(0.026, 6, 5); e1.translate(0.065, -0.035, 0.175); const e2 = e1.clone().translate(-0.13, 0, 0);
  const eyes = mergeGeometries([e1, e2])!;
  return {eyes, torso: cyl(0.17, 0.22, 8), skirt: (() => { const g = new THREE.CylinderGeometry(0.17, 0.27, 0.42, 9, 1, true); g.translate(0, -0.14, 0); return g; })(), head: new THREE.SphereGeometry(0.185, 12, 9), helmet, crest,
    limbU: cyl(0.075, 0.09, 6), limbL: cyl(0.062, 0.075, 6), arm: cyl(0.052, 0.062, 6), hand: new THREE.SphereGeometry(0.07, 7, 5), foot, spear, tip, plume, shield, boss, pole, cloth};
}, []);

/** men placed one by one, for other scenes: where each stands now; go = he is marching the way he faces, v metres a second (1.3; fast enough and he runs); gone = not there (any more) */
export type Man = {x: number; y?: number; z: number; ry?: number; s?: number; go?: boolean; v?: number; gone?: boolean};
/** The same soldiers in another 3D scene (a town under siege, a battlefield from above). men = params._men from pipeline/cards.py: {costume, tone, faces}; mood = plain | fierce | happy | sad */
export const Troop: React.FC<{men?: any; color: string; items: Man[]; t: number; mood?: string; acts?: any[]; spears?: boolean; far?: boolean}> = ({men, color, items, t, mood = 'plain', acts, spears = true, far}) => {
  const s = items[0]?.s ?? 1, fill = (v: any): any => (v === '%mark' ? color : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v);
  const dress = (c: any) => { const o = fill(c); if (far && o.armor) o.armor = {...o.armor, color: tone(color, 0.8)}; return o; };   // far = seen from high up: the armour too in the colour of their side
  const A = useMemo(() => ({n: items.length, color, shields: false, spears, acts: acts ?? [{form: 'line', do: 'stand', secs: 1e4}], face: men?.faces?.[mood], ...(men?.costume && {_costume: dress(men.costume), _big: true, _tone: men.tone})}), [items.length, color, mood, JSON.stringify([men, acts]), spears, far]);
  return items.length ? <group scale={s}><Army A={A} t={t} items={items.map((m) => ({...m, x: m.x / s, y: (m.y ?? 0) / s, z: m.z / s, v: (m.v ?? 1.3 * s) / s}))} /></group> : null;
};

/** In the preview only (A._far): a troop far from the camera in a great host. Its cloth is stiff, what nobody can see from there is
 *  left out, and only the big parts throw a shadow. The export draws everybody whole. */
const FINE = ['beltline', 'hook', 'rim', 'boss', 'collar2', 'blush', 'glint', 'teeth', 'tongue', 'tear', 'arc', 'white'], CASTS = new Set(['torso', 'skirt', 'headK', 'hatK', 'head', 'hat', 'plate', 'limbU', 'limbL', 'armU', 'armL', 'spear', 'shield', 'cloth']);
const Army: React.FC<{A: any; t: number; y?: number; items?: Man[]}> = ({A, t, y: Y0 = 0, items}) => {
  const plan = useMemo(() => planOf(A), [JSON.stringify(A)]);
  const N = plan[0].slots.length;
  const G = useParts();
  const color = A.color ?? '#b8322a';
  // name -> [geometry, count, colour, double sided]
  const C: Costume | undefined = A._costume, K: Look | undefined = A._look, sword = A.weapon === 'sword';
  const T = A._tone, fest = !!C && !!(T || A._big), big3 = !!C && !!A._big, FK: Look | undefined = K ?? (fest ? {brow: 5.5} : undefined);   // FK: whoever has a face
  const props = useMemo(() => [...new Set(plan.flatMap((p) => [propOf(p.act), propOf(p.act) === 'paper' ? 'pen' : '']).filter((n) => n && PROPS[n]))] as string[], [plan]);
  const shotsMax = useMemo(() => Math.min(6, plan.reduce((n, p) => { const m = MO[bowOf(p.act)]; return n + (m?.release ? Math.ceil(((p.secs - (p.act.arms ? 0 : p.move)) * (p.act.speed ?? 1)) / (m.frames.length / 30)) : 0); }, 0)), [plan]);
  const hitsOf = useMemo(() => plan.flatMap((p) => (p.act.arrow === undefined ? [] : [p.act.arrow].flat()).map((h: any) => ({from: 0, rise: 8, ...(typeof h === 'number' ? {} : h), t: p.t0 + (typeof h === 'number' ? h : h.at ?? 0.1)}))), [plan]);
  const DRAPED = !!C && C.len >= 0.3, SOFT = useMemo<any>(() => (DRAPED && !A.mount && !A._far && N <= 40 ? {skirt: tubeGeo(N, RINGS, ROUND), sleeve: tubeGeo(2 * N, SRINGS, SROUND), tasset: C!.armor?.skirt ? tubeGeo(N, RINGS, ROUND) : null, over: C!.apron || C!.sash || C!.jade ? tubeGeo(N, RINGS, ROUND) : null, map: {}} : null), [DRAPED, !!A.mount, N, !!C?.armor?.skirt]);
  const defs = useMemo(() => {
    const c = new THREE.Color(color), dark = c.clone().multiplyScalar(0.55), W = '#f6f1ea';
    if (C) {
      const skin = K?.skin ?? '#f6ece0', hair = K?.hair ?? '#2a2228', w = (A._wide ?? 1) * (big3 ? 1.12 : 1), H = C.len * 1.02, fl = C.len > 0.7 ? Math.max(0.62, C.flare) : C.flare;   // a long robe is never so narrow that the knees come through
      const LONG = C.len > 0.7 && (C.collar ?? 'cross') === 'cross', tube = (r0: number, r1: number, top: number, h: number, k = 10) => { const g = new THREE.CylinderGeometry(r0 * w, r1 * w, h, k, 1, true); g.translate(0, top - h / 2, 0); return g; };
      const V = {vertex: true}, shoe = (() => { const g = new THREE.SphereGeometry(1, 14, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); p.setXYZ(i, p.getX(i) * 0.062 * (1 + 0.12 * z), Math.max(-0.035, y * (0.07 - 0.02 * z)), z * 0.145); } g.translate(0, -0.03, 0.07); g.computeVertexNormals(); return g; })();
      const o: Record<string, any[]> = {
        torso: [trunk(w), N, C.robe], skirt: [tube(0.175, 0.235 + fl * 0.16 * (C.len / 0.6), 0.08, H + 0.08), N, C.robe, true], hem: [tube(0.232 + fl * 0.156 * (C.len / 0.6), 0.24 + fl * 0.163 * (C.len / 0.6), -H + 0.05, 0.055), N, C.trim, true],
        belt: [LONG ? tube(0.206, 0.212, 0.125, 0.135, 24) : tube(0.213, 0.216, 0.085, 0.075, 20), N, C.belt, true], collar: [(() => { const kd = C.collar ?? 'cross', bx = (a: number, h: number, x: number, y: number, z: number, rz = 0) => { const g = new THREE.BoxGeometry(a, h, 0.02); g.rotateZ(rz); g.translate(x, y, z * w); return g; };
          if (kd === 'round' || kd === 'stand') { const g = new THREE.TorusGeometry(0.115 * w, kd === 'stand' ? 0.034 : 0.022, 6, 14); g.rotateX(Math.PI / 2 + 0.12); g.translate(0, 1.045, 0.012); return g; }
          if (kd === 'suit') return mergeGeometries([bx(0.04, 0.36, -0.052, 0.8, 0.212, 0.26), bx(0.04, 0.36, 0.052, 0.8, 0.212, -0.26)])!;
          if (kd === 'open') return mergeGeometries([bx(0.035, 0.9, -0.075, 0.52, 0.208, 0.03), bx(0.035, 0.9, 0.075, 0.52, 0.208, -0.03)])!;
          return LONG ? lapels(w, 0.014, 0.125, 0, true) : lapels(w, 0.012, 0.09); })(), N, C.collar === 'suit' ? tone(C.robe, 0.6) : C.trim, true], ...((C.collar ?? 'cross') === 'cross' ? {collar2: [LONG ? mergeGeometries([lapels(w, 0.009, 0.07, 0.085, true), (() => { const g = new THREE.CylinderGeometry(0.098 * w, 0.128 * w, 0.075, 18, 1, true); g.translate(0, 1.03, 0); return g; })()].map((g) => { const q = g.toNonIndexed(); return q; }))! : lapels(w, 0.007, 0.07, 0.065), N, C.inner, true]} : {}),
        head: [G.head, N, skin], hat: [hatGeo(C.hat, hair), N, '#ffffff', false, V], limbU: [G.limbU, 2 * N, C.pants], limbL: [G.limbL, 2 * N, C.boots], foot: [shoe, 2 * N, C.boots],
        armU: [cyl(0.075 * w, 0.075 * w, 7), 2 * N, C.robe], armL: [C.sleeve === 'wide' ? cyl(0.085, 0.155, 9) : cyl(0.07 * w, 0.062 * w, 7), 2 * N, C.robe, true], cuff: [C.sleeve === 'wide' ? cyl(0.15, 0.162, 9) : cyl(0.068 * w, 0.066 * w, 7), 2 * N, C.trim, true], hand: [G.hand, 2 * N, skin],
        spear: [G.spear, N, '#7a5230'], tip: [G.tip, N, '#e4e8ee'], plume: [G.plume, N, C.robe], shield: [G.shield, N, tone(C.robe, 0.6), true], boss: [G.boss, N, '#d9b45a'], pole: [G.pole, N, '#5a3a22'], cloth: [G.cloth, N, C.robe, true],
      };
      if (C.len > 0.7) o.limbU[2] = tone(C.robe, 0.7);   // whatever shows inside a long robe is robe
      const BD = badgeOf(A);
      if (BD) {   // a card on a ribbon round the neck
        const bx = (a: number, b: number, c: number) => new THREE.BoxGeometry(a, b, c);
        o.badge = [propGeometry([[bx(0.17, 0.21, 0.014), '#f7f3e8', [0, 0, 0]], [bx(0.05, 0.03, 0.02), '#c9ccd2', [0, 0.115, 0]], [bx(0.02, 0.24, 0.006), BD.color, [-0.052, 0.225, -0.012], [-0.16, 0, 0.42]], [bx(0.02, 0.24, 0.006), BD.color, [0.052, 0.225, -0.012], [-0.16, 0, -0.42]]]), N, '#ffffff', false, V];
        o.badge2 = [(() => { const g = new THREE.PlaneGeometry(0.15, 0.19); g.translate(0, 0, 0.0085); return g; })(), N, '#ffffff', false, {map: wordTex(BD.text ?? '', BD.color, 150, 190)}];
      }
      if (C.shoes) o.limbL = [cyl(0.09, 0.08, 7), 2 * N, C.pants];
      if (!C.belt) delete o.belt;
      if (LONG && C.belt) {   // two thin edges on the broad sash, and a hook of bronze or jade before it
        const ln = C.line ?? '#c79a3e', ring = (y: number) => { const g = new THREE.CylinderGeometry(0.214 * w, 0.214 * w, 0.012, 24, 1, true); g.translate(0, y, 0); return g; };
        o.beltline = [mergeGeometries([ring(0.112), ring(0.004)])!, N, ln, true];
        if (C.hook) o.hook = [(() => { const a = new THREE.BoxGeometry(0.1, 0.042, 0.024), b = new THREE.SphereGeometry(0.03, 10, 8); b.translate(0.05, 0, 0.008); a.translate(0, 0, 0); const g = mergeGeometries([a, b])!; g.translate(0, 0.058, 0.218 * w); return g; })(), N, C.hook];
      }
      if (C.belt && C.len > 0.7 && C.collar === 'round') o.hook = [mergeGeometries(Array.from({length: 11}, (_, i) => { const g = new THREE.BoxGeometry(0.044, 0.05, 0.014), a = ((i - 5) / 11) * Math.PI * 1.7; g.translate(0, 0.048, 0.219 * w); g.rotateY(a); return g; }))!, N, C.hook ?? '#d9b45a'];   // a leather belt with plaques
      if (C.cuff) o.cuff[2] = C.cuff;
      if (C.collar === 'round') o.hem[2] = tone(C.robe, 0.72);
      const front = (sh: THREE.Shape) => { const g = new THREE.ShapeGeometry(sh); g.translate(0, 0, 0.206 * w); return g; }, sh = (q: number[][]) => { const p = new THREE.Shape(); q.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); return p; };
      if (C.collar === 'suit') { o.shirt = [front(sh([[0, 0.62], [0.095, 1], [-0.095, 1]])), N, C.inner, true]; if (C.tie) { const g = front(sh([[0, 0.64], [0.024, 0.72], [0.016, 0.97], [-0.016, 0.97], [-0.024, 0.72]])); g.translate(0, 0, 0.005); o.tie = [g, N, C.tie, true]; } }
      if (C.collar === 'open') o.shirt = [front(sh([[-0.07, 0.06], [0.07, 0.06], [0.07, 1], [-0.07, 1]])), N, C.inner, true];
      if (C.collar === 'stand') o.shirt = [mergeGeometries([0.78, 0.6, 0.42, 0.24].map((y) => { const g = new THREE.SphereGeometry(0.018, 6, 5); g.translate(0, y, 0.21 * w); return g; }))!, N, C.inner];
      if (C.armor?.mirror) { const mc = C.armor.mirror, P: Prt[] = [];
        for (const d of [-1, 1]) for (const [q, h, col] of [[0.1, 0.02, tone(mc, 0.55)], [0.086, 0.034, mc], [0.05, 0.042, tone(mc, 0.55)], [0.04, 0.05, mc]] as [number, number, string][]) P.push([new THREE.CylinderGeometry(q, q, h, 18), col, [d * 0.108 * w, 0, -Math.abs(0.012)], [Math.PI / 2, 0, -d * 0.42]]);
        P.push([new THREE.BoxGeometry(0.035, 0.34, 0.02), tone(C.belt ?? '#6b3a2a', 0.8), [0, -0.04, 0.02]], [new THREE.BoxGeometry(0.4 * w, 0.03, 0.02), tone(C.belt ?? '#6b3a2a', 0.8), [0, -0.135, 0.018]]);
        o.disc = [propGeometry(P), 2 * N, '#ffffff', false, V]; }
      if (C.armor) {
        const m = {map: plateTex(C.armor.kind, C.armor.color, C.armor.edge)};
        o.plate = [cyl(0.2 * w, 0.24 * w, 12), N, '#ffffff', false, m];
        o.rim = [cyl(0.246 * w, 0.243 * w, 12), N, C.armor.edge, true];
        if (C.armor.skirt) o.tasset = [tube(0.21, 0.29, 0.07, C.armor.skirt * 1.02 + 0.06, 12), N, '#ffffff', true, m];
        if (C.armor.shoulder) o.pad = [cyl(0.098 * w, 0.105 * w, 8), 2 * N, '#ffffff', true, m];
        if (C.armor.bows) o.bow = [(() => { const q = [-1, 1].map((d) => { const g = new THREE.ConeGeometry(0.034, 0.075, 4); g.rotateZ(d * Math.PI / 2); g.translate(d * 0.036, 0, 0); return g; }); const t = [-1, 1].map((d) => { const g = new THREE.BoxGeometry(0.014, 0.12, 0.008); g.rotateZ(d * 0.2); g.translate(d * 0.018, -0.065, 0); return g; }); return mergeGeometries([...q.map((g) => g.toNonIndexed()), ...t.map((g) => g.toNonIndexed())])!; })(), 2 * N, C.armor.bows];
      }
      if (C.cape) { const g = new THREE.PlaneGeometry(0.72, 1.02, 6, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = (0.51 - p.getY(i)) / 1.02; p.setXYZ(i, p.getX(i) * (0.72 + 0.5 * v), p.getY(i) - 0.51, -0.06 * Math.cos(p.getX(i) * 13) * v - 0.05 * v); } g.computeVertexNormals(); o.cape = [g, N, tone(C.cape, 0.86), true]; }
      if (sword) { const b = new THREE.BoxGeometry(0.045, 0.78, 0.014); b.translate(0, 0.5, 0); o.blade = [b, N, '#e8ecf2']; const h = new THREE.BoxGeometry(0.17, 0.035, 0.04); h.translate(0, 0.1, 0); const q = new THREE.CylinderGeometry(0.02, 0.02, 0.24, 6); o.hilt = [mergeGeometries([h, q])!, N, '#c79a3e']; }
      if (FK) {
        const e = new THREE.SphereGeometry(0.026, 8, 6), br = beardGeo(FK), m = new THREE.TorusGeometry(0.036, 0.0075, 5, 12, Math.PI);
        o.eye = [e, 2 * N, '#1c1a20']; o.white = [e, 2 * N, '#ffffff']; o.brow = [new THREE.BoxGeometry(0.084, 0.0032 * (FK.brow ?? 5), 0.02), 2 * N, hair]; o.lip = [m, N, '#3a1a1c', true]; o.mouth = [e, N, '#6a2226'];
        if (br) o.beard = [br, N, '#ffffff', false, V];
      } else o.eyes = [G.eyes, N, '#1c1a20'];
      if (FK) { o.headK = o.head; o.hatK = o.hat; delete o.head; delete o.hat; }
      if (fest) {
        const e = new THREE.SphereGeometry(0.026, 8, 6), lively = (h: any) => { const c = new THREE.Color(h); c.offsetHSL(0, T?.sat ?? 0, T?.light ?? 0); return c; };
        o.blush = [e, 2 * N, '#ff9d94']; o.glint = [e, 2 * N, '#ffffff'];
        for (const k of ['torso', 'skirt', 'armU', 'armL', 'plume', 'cloth', 'cape', 'belt', 'limbU']) if (o[k]) o[k][2] = lively(o[k][2]);
        if (big3) o.hand = [(() => { const g = G.hand.clone(); g.scale(1.3, 1.3, 1.3); return g; })(), 2 * N, skin];
        if (big3) o.limbU = [cyl(0.095, 0.1, 7), 2 * N, lively(C.robe)]; if (big3) o.limbL = [C.len > 0.7 ? cyl(0.062, 0.085, 9) : cyl(0.08, 0.098, 10), 2 * N, o.limbL[2]];   // short sturdy legs; what shows under the coat is coat
        o.grin = [(() => { const h = new THREE.CircleGeometry(0.062, 18, Math.PI, Math.PI); return h; })(), N, '#8e1f2a', true]; o.teeth = [new THREE.PlaneGeometry(0.1, 0.017), N, '#ffffff', true]; o.tongue = [new THREE.CircleGeometry(0.03, 12), N, '#ff8a86', true];
        o.arc = [new THREE.TorusGeometry(0.031, 0.0085, 5, 12, Math.PI), 2 * N, '#1c1a20', true];
        o.tear = [e, 2 * N, '#8fd0f5'];
        if (big3) o.foot = [(() => { const g = shoe.clone(); g.scale(1.3, 1.25, 1.12); return g; })(), 2 * N, C.boots];
      }
      if (DRAPED) {   // cloth that follows the legs and arms (drape.ts); in a big crowd or on horseback it is the same cut, but stiff
        const hex = (h: any) => '#' + new THREE.Color(h).getHexString(), robe = hex(o.skirt[2]), wrap = C.wrap ?? ((C.collar ?? 'cross') === 'cross' ? 'straight' : 'none'), map = robeTex({robe, trim: C.trim, wrap: C.len < 0.7 && wrap === 'spiral' ? 'straight' : wrap, pattern: C.pattern, line: C.line, lower: C.lower}, C.len * 0.75);
        delete o.hem;
        if (SOFT) { SOFT.map = {skirt: map, sleeve: sleeveTex(robe, C.cuff ?? C.trim, C.sleeve === 'wide', C.pattern, C.line), over: SOFT.over ? hangTex({apron: C.apron, sash: C.sash, jade: C.jade, line: C.line}) : null, tasset: C.armor?.skirt ? plateTex(C.armor.kind, C.armor.color, C.armor.edge) : null}; for (const k of ['skirt', 'armU', 'armL', 'cuff', 'tasset']) delete o[k]; }
        else o.skirt = [still(C.len, w, C.flare, 0.72), N, '#ffffff', true, {map}];
      }
      if (shotsMax) o.shaft = [ARROW(), N * shotsMax, '#ffffff', false, V];
      if (hitsOf.length) o.stuck = [ARROW(), hitsOf.length * N, '#ffffff', false, V];
      if (A.carry === 'bowl') o.bowl = [propGeometry([[new THREE.CylinderGeometry(0.17, 0.08, 0.12, 14), '#f4efe4', [0, 0.05, 0]], [new THREE.CylinderGeometry(0.174, 0.172, 0.025, 14), '#3f6fa8', [0, 0.1, 0]], [new THREE.SphereGeometry(0.15, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#fffdf6', [0, 0.1, 0], undefined, [1, 0.6, 1]]]), N, '#ffffff', false, V];
      if (A._far) for (const k of FINE) delete o[k];
      for (const n of props) { o['prop-' + n] = [propGeometry(PROPS[n].make()), N, '#ffffff', true, V]; if (n === 'bow') { const st = new THREE.CylinderGeometry(0.004, 0.004, 1, 4); st.translate(0, 0.5, 0); o.string = [st, 2 * N, '#f4efe4']; o.arrow = [ARROW(), N, '#ffffff', false, V]; } }
      return o as any as Record<string, [THREE.BufferGeometry, number, any, boolean?, any?]>;
    }
    return {torso: [G.torso, N, c], skirt: [G.skirt, N, dark, true], head: [G.head, N, W], helmet: [G.helmet, N, '#4a4650'], crest: [G.crest, N, c], eyes: [G.eyes, N, '#1c1a20'], limbU: [G.limbU, 2 * N, dark], limbL: [G.limbL, 2 * N, '#3a3238'],
      arm: [G.arm, 4 * N, W], hand: [G.hand, 2 * N, W], foot: [G.foot, 2 * N, '#2a2428'], spear: [G.spear, N, '#7a5230'], tip: [G.tip, N, '#e4e8ee'], plume: [G.plume, N, c], shield: [G.shield, N, dark, true], boss: [G.boss, N, '#d9b45a'],
      pole: [G.pole, N, '#5a3a22'], cloth: [G.cloth, N, c, true]} as Record<string, [THREE.BufferGeometry, number, any, boolean?, any?]>;
  }, [G, N, color, JSON.stringify([C, K, A._wide, sword, T, big3, A.carry, A.badge, props, A._far]), shotsMax, hitsOf]);
  if (A.mount && !defs['h-body']) { for (const [k, g] of Object.entries(horseParts(A.coat ?? 'bay'))) defs[k] = [g, /thigh|shin|hoof/.test(k) ? 4 * N : N, '#ffffff', false, {vertex: true}]; const rein = new THREE.CylinderGeometry(0.009, 0.009, 1, 4); rein.translate(0, 0.5, 0); defs['h-rein'] = [rein, 2 * N, '#3a2015']; }
  const mats = useMemo(() => Object.fromEntries(Object.entries(defs).map(([k, d]) => [k, new THREE.MeshStandardMaterial({color: d[2], roughness: k === 'tip' || k === 'boss' ? 0.35 : 0.85, metalness: k === 'tip' || k === 'boss' || k === 'blade' ? 0.5 : 0, map: d[4]?.map ?? null, vertexColors: !!d[4]?.vertex, side: d[3] ? THREE.DoubleSide : THREE.FrontSide})])), [defs]);
  const softs = useMemo(() => (SOFT ? ['skirt', 'sleeve', 'tasset', 'over'].filter((k) => SOFT[k]).map((k) => ({k, geo: SOFT[k] as THREE.BufferGeometry, mat: new THREE.MeshStandardMaterial({map: SOFT.map[k], roughness: 0.88, side: THREE.DoubleSide, alphaTest: k === 'over' ? 0.5 : 0})})) : []), [defs]);
  const refs = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const feel: Feel | null = FK ? feelAt(A.acts, (a: any) => a.secs ?? 4, t, A.face) : null;
  // how far everyone has walked by each tenth of a second: the step of the legs follows it
  const walked = useMemo(() => {
    const end = plan[plan.length - 1].t0 + Math.min(120, plan[plan.length - 1].secs), M = Math.ceil(end * 15) + 2, D = Array.from({length: N}, () => new Float32Array(M));
    for (let i = 0; i < N; i++) { let p = where(plan, i, 0); for (let m = 1; m < M; m++) { const q = where(plan, i, m / 15); D[i][m] = D[i][m - 1] + Math.hypot(q.x - p.x, q.z - p.z); p = q; } }
    return D;
  }, [plan]);

  const ample = T?.act ?? 1;
  useLayoutEffect(() => {
    const M4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), F = new THREE.Vector3();
    const J = new Float32Array(NJ), KW = new Float32Array(NJ), O = new Float32Array(NJ);
    const cnt: Record<string, number> = {};
    const put = (name: string, m: THREE.Matrix4) => { const r = refs.current[name]; if (r) r.setMatrixAt((cnt[name] = (cnt[name] ?? -1) + 1), m); };
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < N; i++) {
      const e = 1 / 15, p = where(plan, i, t), p0 = where(plan, i, Math.max(0, t - e)), p1 = where(plan, i, t + e), it = items?.[i];
      if (it) for (const [q, d] of [[p, 0], [p0, -1], [p1, 1]] as const) { q.x = it.x + (it.go ? Math.sin(it.ry ?? 0) * (it.v ?? 1.3) * e * d : 0); q.z = it.z + (it.go ? Math.cos(it.ry ?? 0) * (it.v ?? 1.3) * e * d : 0); q.y = it.gone ? -999 : it.y ?? 0; q.ry = it.ry ?? 0; }
      if (p0.k !== p.k && MO[plan[p.k].act.do ?? '']?.over) Object.assign(p0, p); if (p1.k !== p.k && MO[plan[p1.k].act.do ?? '']?.over) Object.assign(p1, p);
      const vx = p1.x - p0.x, vz = p1.z - p0.z, sp = Math.hypot(vx, vz) / (t < e ? e + t : 2 * e);
      const P = plan[p.k], act = P.act, riding = !!A.mount && act._on !== 0 && act._on !== 3, s = t - P.t0 - (riding ? 0 : P.move);   // (a rider does it while the horse runs)
      const gait = MO[act.gait === 'run' || sp > 3.4 ? 'run' : MO[act.gait ?? '']?.loop ? act.gait! : A.n !== 1 ? 'march' : act.go && P.move && Math.hypot(act.go[0], act.go[1]) / P.move > 1.7 ? 'hurry' : 'walk'];   // a troop marches in step; one person just walks, or hurries
      const own0 = (gait.stride * LEG * 30) / gait.frames.length, slow = own0 < 0.6 ? own0 / 0.9 : 1; let go = sm((sp - 0.12 * slow) / (0.5 * slow));   // somebody who crawls is under way long before a walker is
      let ry = p.ry;
      const tiedTo = p.k > 0 && plan[p.k - 1].act._tied ? plan[p.k - 1] : null, pace = act._pace ? (p.k === 0 || plan[p.k - 1].act._pace || tiedTo ? 1 : sm((t - P.t0) / 0.8)) : 0, walks = go;   // two who walk arm in arm: side by side also before the first step and after the last
      go = Math.max(go, pace); if (act._tied) go = 0;
      const climb = MO[act.gait ?? '']?.rise ? MO[act.gait!] : null, rungs = climb?.ladder, up = climb ? P.cyc0 + P.cyc * sm((t - P.t0) / Math.max(0.1, P.move)) : 0;   // steps: from the first one to the last
      if (climb) go = rungs ? (p.k === 0 || plan[p.k - 1].act.gait === act.gait ? 1 : sm((t - P.t0) / 0.5)) : P.cyc ? sm((t - P.t0) / 0.3) * sm((P.t0 + P.move - t) / 0.3) : 0;
      const ride = go;
      // the horse stands where they get on, and stays where they get off
      const tOn = A.mount ? plan.find((x) => x.act.horse === 'mount')?.t0 ?? 0 : 0, tOff = A.mount ? plan.find((x) => x.act.horse === 'dismount' || x.act.horse === 'fall')?.t0 ?? 1e9 : 1e9, tH = Math.max(tOn, Math.min(tOff, t)), hp = A.mount ? where(plan, i, tH) : p; let ryH = 0;
      if (A.mount) {   // on horseback: the way it went last (before it ever goes: the way it will go), and turns there in a curve
        const way = (k: number) => { for (let q = k; q >= 0; q--) { const g = plan[q].act._on === 0 || plan[q].act._on === 3 ? null : plan[q].act.go; if (g && (g[0] || g[1])) return Math.atan2(g[0], g[1]); } const f = plan.find((x) => x.act._on !== 0 && x.act._on !== 3 && x.act.go && (x.act.go[0] || x.act.go[1]))?.act.go; return f ? Math.atan2(f[0], f[1]) : hp.ry; };
        const h1 = way(hp.k), h0 = way(Math.max(0, hp.k - 1)), d = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)); ryH = h0 + d * sm((tH - plan[hp.k].t0) / 1.4);
        if (riding) { ry = ryH; go = 0; } else if (act._on === 3) {   // where they fell
          const h = THROWN[THROWN.length - 1], c = Math.cos(ryH), n = Math.sin(ryH); p.x += h.hip[0] * c + h.hip[2] * n; p.z += -h.hip[0] * n + h.hip[2] * c; ry += ryH - hp.ry + (h.yaw * Math.PI) / 180;
        } else { p.x += Math.cos(ryH) * BESIDE; p.z -= Math.sin(ryH) * BESIDE; }
      }
      if (go > 0 && !climb) { let d = (act._pace ? Math.atan2(act._pace[0], act._pace[1]) : Math.atan2(vx, vz) + (gait.back ? Math.PI : 0)) - ry; d = Math.atan2(Math.sin(d), Math.cos(d)); ry += d * go; }
      // doing: the drill (each rank a little later), repeated
      const name = MO[act.do ?? 'stand'] ? act.do ?? 'stand' : 'stand', step = act._step ?? 0, jit = (rnd(i) - 0.5) * (DRILL.has(name) ? 0.02 : 0.09);   // a drill is done as one
      const own = s - (act.wave ?? 0) * P.slots[i].rank + (step || act._base ? 0 : jit) - step, merry = merryOf(name) || (act.arms && merryOf(act.arms)) ? (step ? 1 : sm(own / 0.35)) * (act.arms ? 1 : 1 - go) : 0;
      pose(act, own, i, J, ample);
      // the first moment of an act: on from how the last one ended (from standing at ease, if there was none or they marched here)
      const B = p.k > 0 && P.move === 0 ? plan[p.k - 1] : null, plain = name === 'stand' && !act.arms, from = B && act._tied && MO[B.act.gait ?? '']?.loop ? B : null, idle = !B || ((B.act.do ?? 'stand') === 'stand' && !B.act.arms && !from);
      const wIn = act._up || act._tied && !B ? 1 : own + step >= 0 && step ? sm((own + step) / (step + 0.1)) : plain && (idle || p.k === 0) ? 1 : sm(own / 0.35);
      if (wIn < 1) {
        if (from) {   // off the ladder, off the back: on from how the walk or the climb ended
          const g = MO[from.act.gait!]; sample(g, g.rise ? (from.cyc0 + from.cyc) * g.frames.length : 0, O);
          if (from.act._pace) { if (!g.aboard) under(O); turnBy(O, Math.atan2(from.act._pace[0], from.act._pace[1])); }
          const ov = MO[name].over; if (ov) for (let j = 0; j < NJ / 3; j++) { O[j * 3 + 1] -= ov[0]; O[j * 3 + 2] -= ov[1]; }
        } else if (B && !idle) pose(B.act, B.secs - B.move - (B.act.wave ?? 0) * B.slots[i].rank - (B.act._step ?? 0) + (B.act._step || B.act._base ? 0 : jit), i, O, ample);
        else { sample(MO.stand, 0, O); if (B) shift(O, B.act); else shift(O, act); }
        for (let j = 0; j < NJ; j++) J[j] = O[j] + (J[j] - O[j]) * wIn;
        if (step && own < 0.1 && !act._stay) {   // steps over to there
          const h = Math.min(1, 4 * wIn * (1 - wIn)); sample(MO.walk, (own + step) * 34 + rnd(i) * 9, KW);
          for (const j of [RHP, RKN, RAN, RTO, LHP, LKN, LAN, LTO]) for (let c = 0; c < 3; c++) J[j * 3 + c] += (J[c] + KW[j * 3 + c] - KW[c] - J[j * 3 + c]) * h;
        }
      }
      if (go > 0) {
        const w = walked[i], m = Math.min(w.length - 2, t * 15), dist = it ? t * (it.v ?? 1.3) : w[Math.floor(m)] + (w[Math.floor(m) + 1] - w[Math.floor(m)]) * (m % 1);
        sample(gait, climb ? up * gait.frames.length : (dist / (gait.stride * LEG)) * gait.frames.length + jit * 12, KW); if (ample !== 1 && !act._pace && !climb) amplify(KW, ample); if (act.mirror) flip(KW);
        if (act._pace && walks < 1 && act.gait!.startsWith('piggyback')) { sample(gait, 0, TMP); for (let j = 0; j < NJ; j++) KW[j] += (TMP[j] - KW[j]) * (1 - walks); }   // stands still always the same way: they may be put down from there
        if (act.arms && MO[act.arms]) { play(act.arms, Math.max(0, t - P.t0) * (act.speed ?? 1) + jit, i, TMP); if (act.mirror) flip(TMP); graft(KW, TMP); }
        if (act._pace && walks < 1) {   // they have stopped: the feet come together under them, the arms stay where they are, and they breathe
          sample(MO.stand, 0, TMP); const st = 1 - walks, br = 0.012 * Math.sin(t * 2.4) * st;
          for (let j = 0; j < NJ / 3; j++) {
            if (gait.aboard) { if (j !== HIP) KW[j * 3 + 1] += br; }
            else if (j >= 10 && j <= 17) { if (j !== 10 && j !== 14) for (let c = 0; c < 3; c++) KW[j * 3 + c] += ((c === 1 ? 0 : KW[c] - TMP[c]) + TMP[j * 3 + c] - KW[j * 3 + c]) * st; }
            else if (j) { KW[j * 3 + 1] += br; KW[j * 3 + 2] += br * 0.8; }
          }
        }
        if (tiedTo && act._pace && t - P.t0 < 0.4) { pose(tiedTo.act, tiedTo.secs - (tiedTo.act._step ?? 0), i, O); turnBy(O, -Math.atan2(act._pace[0], act._pace[1])); const u = sm((t - P.t0) / 0.4); for (let j = 0; j < NJ; j++) KW[j] = O[j] + (KW[j] - O[j]) * u; }
        for (let j = 0; j < NJ; j++) J[j] += (KW[j] - J[j]) * go;
      }
      const fr = act._tied ? 1 : isFree(name) || isFree(act.arms) ? wIn : go > 0 && isFree(act.gait) ? go : riding ? 1 : 0;   // the body turns, lies, stands on its head: everything follows the bones
      const flag = !it && A.flag !== false && !!P.slots[i].flag, spear = A.spears !== false && !flag && !K && !A.carry, shield = A.shields !== false && !flag && !K && !A.carry;
      const fight = (name === 'lunge' || name === 'guard' || name === 'block' ? 1 : 0) * wIn * (1 - go), bow = name === 'bow' ? wIn * (1 - go) : 0;
      // the hands hold what they hold: weapon upright at the side while marching, shield before the chest
      const holdAt = (ha: number, el: number, sh: number, x: number, y: number, z: number, w: number) => {
        if (w <= 0) return;
        const bx = J[SPN * 3], by = J[SPN * 3 + 1], bz = J[SPN * 3 + 2];
        const h = [bx + x, by + y, bz + z];
        for (let c = 0; c < 3; c++) { J[ha * 3 + c] += (h[c] - J[ha * 3 + c]) * w; const mid = (J[sh * 3 + c] + J[ha * 3 + c]) / 2 + (c === 1 ? -0.17 : c === 2 ? -0.1 : x > 0 ? 0.08 : -0.08); J[el * 3 + c] += (mid - J[el * 3 + c]) * w; }
      };
      const rs = Math.sign(J[RSH * 3] - J[LSH * 3]) || -1;
      if (spear || flag) holdAt(RHA, REL, RSH, rs * 0.3, 0.12, 0.26, (1 - fight) * (1 - bow));
      if (A.carry) holdAt(RHA, REL, RSH, rs * 0.14, 0.0, 0.44, 1 - merry);
      if (shield) holdAt(LHA, LEL, LSH, -rs * 0.2, 0.12, 0.4, (1 - 0.55 * fight) * (1 - bow));
      // a commander: up goes the sword, and down it comes (act.at)
      const cmd = act.do === 'command' ? sm(own / 0.45) : 0, fall = act.do === 'command' ? sm((own - (act.at ?? 1.2)) / 0.2) : 0;
      if (cmd > 0) holdAt(RHA, REL, RSH, rs * (0.34 - 0.06 * fall), 0.95 - 0.6 * fall, 0.12 + 0.56 * fall, cmd);
      if (K) holdAt(LHA, LEL, LSH, -rs * 0.27, -0.14, 0.12, C?.armor ? 0.75 * (1 - go) * (1 - merry) : 0);
      if (big3) for (const [s0, e0, h0] of [[RSH, REL, RHA], [LSH, LEL, LHA]]) for (let c = 0; c < 3; c++) { const u = (J[e0 * 3 + c] - J[s0 * 3 + c]) * ARM, v = (J[h0 * 3 + c] - J[e0 * 3 + c]) * ARM, h = J[s0 * 3 + c] + u + v; if (s0 === RSH) J[TIP * 3 + c] += h - J[h0 * 3 + c]; J[e0 * 3 + c] = J[s0 * 3 + c] + u; J[h0 * 3 + c] = h; }
      const cr = Math.cos(ry), sr = Math.sin(ry), big = bigOf(A, i);
      const at = (j: number, v: THREE.Vector3) => v.set(p.x + (J[j * 3] * cr + J[j * 3 + 2] * sr) * LEG * big, (big3 ? (j >= RHP || j === HIP ? J[j * 3 + 1] * (1 - SQ) : J[j * 3 + 1] - J[1] * SQ) : J[j * 3 + 1]) * LEG * big + p.y, p.z + (-J[j * 3] * sr + J[j * 3 + 2] * cr) * LEG * big);
      F.set(sr, 0, cr);
      // hands on the reins or on a rung, hips in the saddle: joints set in metres, seen from where the person is and looks
      const L1 = LEG * big, LY = L1 * (big3 ? 1 - SQ : 1), leg = (j: number) => j >= RHP && j <= LTO || j === HIP;
      const setJ = (j: number, v: THREE.Vector3) => { J[j * 3] = v.x / L1; J[j * 3 + 1] = leg(j) ? v.y / LY : v.y / L1 + (big3 ? J[1] * SQ : 0); J[j * 3 + 2] = v.z / L1; };
      const getJ = (j: number) => new THREE.Vector3(J[j * 3] * L1, leg(j) ? J[j * 3 + 1] * LY : (J[j * 3 + 1] - (big3 ? J[1] * SQ : 0)) * L1, J[j * 3 + 2] * L1);
      const grab = (s0: number, e0: number, h0: number, to: THREE.Vector3, w: number, pole: THREE.Vector3) => {
        const a0 = getJ(s0), e = getJ(e0), h = getJ(h0), [k, q] = joint(a0, to, e.distanceTo(a0), h.distanceTo(e), pole);
        setJ(e0, e.lerp(k, w)); setJ(h0, h.lerp(q, w));
      };
      if (rungs && go > 0) for (const [s0, e0, h0, odd, d] of [[RSH, REL, RHA, 1, -1], [LSH, LEL, LHA, 0, 1]]) {   // (pipeline/loads.py: tread)
        const c = up * 2, q = c - odd, m = Math.floor((q + 0.55) / 2) * 2, u = q - m, v = u < 0.65 ? 0 : (u - 0.65) / 0.8, y = m + odd + 2 * sm(v) - c + rungs[2], g = climb!.rise! / 2;
        grab(s0, e0, h0, new THREE.Vector3(d * 0.2 * L1, y * g * LY + 0.02, (rungs[0] + y * g * rungs[1] - 0.12 * Math.sin(Math.PI * v)) * L1), go, new THREE.Vector3(d, -0.9, -0.4));
      }
      let HP: ReturnType<typeof horsePose> | null = null, reins = false;
      if (A.mount) {
        const dist = (u: number) => { const w = walked[i], m = Math.min(w.length - 2, Math.max(0, u) * 15); return w[Math.floor(m)] + (w[Math.floor(m) + 1] - w[Math.floor(m)]) * (m % 1); };
        const gone = act.go ? Math.hypot(act.go[0], act.go[1]) : 0, kind: Gait = act.horse === 'walk' || act.horse === 'trot' || act.horse === 'gallop' ? act.horse : gaitFor(gone / Math.max(0.1, P.move)), under = riding && !act._on ? sm(sp / 0.6) : 0, since = t - P.t0;
        const rear = act.horse === 'rear' || act.horse === 'fall' ? sm(since / 0.5) * (1 - sm((since - 1.7) / 0.6)) : 0;
        HP = horsePose(kind, dist(tH) / strideOf(kind) + rnd(i + 3), under, t + rnd(i) * 9, rear);
        const seat = (x: number, y: number, z: number) => new THREE.Vector3(SEAT[0] + x, SEAT[1] + y, SEAT[2] + z).applyMatrix4(HP!.body).multiplyScalar(SIZE);
        const J0 = J.slice(), hip0 = getJ(HIP), rel = [SPN, NCK, HED, RSH, REL, RHA, LSH, LEL, LHA, LOOK, TIP].map((j) => [j, getJ(j).sub(hip0)] as [number, THREE.Vector3]), sit = seat(0, 0, 0), bend = leanOf(kind) * under + 0.12 * rear, AX = new THREE.Vector3(1, 0, 0);
        if (riding) {
        const hipR = getJ(RHP).sub(hip0), hipL = getJ(LHP).sub(hip0);
        setJ(HIP, sit); for (const [j, v] of rel) setJ(j, v.applyAxisAngle(AX, bend).add(sit));
        for (const [hp, kn, an, to, d, v] of [[RHP, RKN, RAN, RTO, -1, hipR], [LHP, LKN, LAN, LTO, 1, hipL]] as [number, number, number, number, number, THREE.Vector3][]) {
          setJ(hp, new THREE.Vector3(d * Math.abs(v.x), v.y * 0.6, 0).add(sit)); setJ(kn, seat(d * 0.42, -0.2, 0.24)); setJ(an, seat(d * 0.48, -0.57, 0.08)); setJ(to, seat(d * 0.51, -0.59, 0.24));
        }
        const free = !act.arms && !propOf(act) && !merryOf(name);
        reins = free && !shield;
        if (reins) grab(LSH, LEL, LHA, seat(0.07, 0.2, 0.46), 1, new THREE.Vector3(0.8, -1, -0.3));
        if (free && (name === 'stand' || name === 'guard') && !spear && !flag && !sword && !A.carry) grab(RSH, REL, RHA, seat(-0.07, 0.2, 0.46), 1, new THREE.Vector3(-0.8, -1, -0.3));
        else if (sword && free && name === 'stand') grab(RSH, REL, RHA, seat(-0.36, 0.12, 0.28), 1, new THREE.Vector3(-0.8, -1, -0.3));
        }
        const rising = !!act._up && since < 0.7, down = act._on === 2 || rising, off = act.horse === 'dismount', u = rising ? 99 : down ? (act.horse === 'fall' ? since : 99) : off ? MOUNT - since : since;
        if (down || act.horse === 'mount' && since < MOUNT || off) {
          const S = J.slice(), K = down ? THROWN : MOUNTING, k0 = riderAt(K, u), here = (q: number[]) => { const a = (k0.yaw * Math.PI) / 180, x = q[0] - k0.hip[0], z = q[2] - k0.hip[2]; return [x * Math.cos(a) - z * Math.sin(a), q[1], x * Math.sin(a) + z * Math.cos(a)]; },
            k = rising ? {...k0, yaw: 0, hip: here(k0.hip), rh: here(k0.rh), lh: here(k0.lh), rf: here(k0.rf), lf: here(k0.lf)} : k0, yaw = (k.yaw * Math.PI) / 180, l0 = (k.lean * Math.PI) / 180, UPY = new THREE.Vector3(0, 1, 0);
          const V = (q: number[]) => new THREE.Vector3(q[0], q[1], q[2]);
          J.set(J0); const arm = [getJ(RSH).distanceTo(getJ(REL)), getJ(REL).distanceTo(getJ(RHA))], lg = [getJ(RHP).distanceTo(getJ(RKN)), getJ(RKN).distanceTo(getJ(RAN)), getJ(RAN).distanceTo(getJ(RTO))];
          if (rising) { sample(MO.stand, 0, O); for (let j = 0; j < NJ; j++) J[j] = O[j]; }   // (who gets up lies already: the thrown pose is built on a standing body)
          const h0 = getJ(HIP), R = [SPN, NCK, HED, LOOK, RSH, LSH, RHP, LHP].map((j) => [j, getJ(j).sub(h0)] as [number, THREE.Vector3]), nk = getJ(NCK).sub(h0);
          // stands beside it, turning to the saddle
          const own0 = p.ry - ryH, w0 = down ? 1 : sm(u / 0.5), y0 = own0 + Math.atan2(Math.sin(-Math.PI / 2 - own0), Math.cos(-Math.PI / 2 - own0)) * w0, face = down || u > 0.5 ? yaw : y0;
          turnBy(J, y0); for (let j = 0; j < NJ / 3; j++) J[j * 3] += BESIDE / L1; const ST = J.slice();
          // and what the key says
          const hip = V(k.hip), turn = (v: THREE.Vector3, a: number) => v.applyAxisAngle(AX, a).applyAxisAngle(UPY, face), nd = l0 + ((k.nod ?? 0) * Math.PI) / 180;
          J.set(J0); setJ(HIP, hip);
          for (const [j, v] of R) setJ(j, j === HED || j === LOOK ? turn(v.clone().sub(nk), nd).add(turn(nk.clone(), l0)).add(hip) : turn(v.clone(), j === RHP || j === LHP ? 0 : l0).add(hip));
          const fw = new THREE.Vector3(Math.sin(face), 0, Math.cos(face)), sd = new THREE.Vector3(Math.cos(face), 0, -Math.sin(face)), up1 = turn(new THREE.Vector3(0, 1, 0), l0), ahead = turn(new THREE.Vector3(0, 0, 1), l0);
          for (const [a0, b0, c0, q, d] of [[RSH, REL, RHA, k.rh, -1], [LSH, LEL, LHA, k.lh, 1]] as [number, number, number, number[], number][]) { const [e, h] = joint(getJ(a0), V(q), arm[0], arm[1], sd.clone().multiplyScalar(d * 0.6).addScaledVector(up1, -0.8)); setJ(b0, e); setJ(c0, h); }
          for (const [a0, b0, c0, d0, q, d] of [[RHP, RKN, RAN, RTO, k.rf, -1], [LHP, LKN, LAN, LTO, k.lf, 1]] as [number, number, number, number, number[], number][]) {
            const [e, h] = joint(getJ(a0), V(q), lg[0], lg[1], (down ? ahead.clone().add(UPY) : fw.clone()).addScaledVector(sd, d * 0.25)); setJ(b0, e); setJ(c0, h);
            const shin = h.clone().sub(e).normalize(), toe = (down ? UPY.clone().addScaledVector(sd, d * 0.5) : fw.clone()); toe.addScaledVector(shin, -toe.dot(shin) * 0.8 + (q[1] > 0.3 ? 0.4 : 0)).normalize(); setJ(d0, h.clone().addScaledVector(toe, lg[2]));
          }
          // out of standing, into the saddle: joint by joint
          const wA = down ? 0 : 1 - w0, wS = rising ? sm(since / 0.7) : down ? 1 - sm((u - 0.3) / 0.28) : sm((u - 1.95) / (MOUNT - 1.95));
          for (let j = 0; j < NJ; j++) { const x = J[j] + (ST[j] - J[j]) * wA; J[j] = x + (S[j] - x) * wS; }
          if (wS < 1) reins = false;
        }
      }
      // the way the hips, the chest and the face look
      const FH = F.clone(), FC = F.clone(), FL = F.clone(), UPS = new THREE.Vector3(0, 1, 0);
      if (fr > 0) {
        const vec = (a0: number, b0: number) => new THREE.Vector3((J[b0 * 3] - J[a0 * 3]) * cr + (J[b0 * 3 + 2] - J[a0 * 3 + 2]) * sr, J[b0 * 3 + 1] - J[a0 * 3 + 1], -(J[b0 * 3] - J[a0 * 3]) * sr + (J[b0 * 3 + 2] - J[a0 * 3 + 2]) * cr);
        const sp = vec(HIP, NCK).normalize(), towards = (q: THREE.Vector3, w: THREE.Vector3) => { if (w.lengthSq() > 1e-6) q.lerp(w.normalize(), fr).normalize(); };
        towards(FH, vec(RHP, LHP).cross(sp)); towards(FC, vec(RSH, LSH).cross(sp)); towards(FL, vec(NCK, LOOK).addScaledVector(vec(NCK, HED), -0.35)); UPS.lerp(sp, fr).normalize();
      }
      {   // nods, shakes the head, looks down: on top of the rest, eased in and out
        const h1 = headOf(act, own), h0 = B ? headOf(B.act, B.secs) : [0, 0], w = sm(own / 0.4), dn = h1[0] * w + h0[0] * (1 - w), lf = h1[1] * w + h0[1] * (1 - w);
        if (dn || lf) { FL.applyAxisAngle(UPS, lf); S1.crossVectors(UPS, FL).normalize(); FL.applyAxisAngle(S1, dn); HEADTURN.setFromAxisAngle(S1, dn); } else HEADTURN.identity();
      }
      const bone = (nm: string, j0: number, j1: number, k = 1, side0?: THREE.Vector3) => { at(j0, a); at(j1, b); Y.subVectors(b, a); const l = Y.length() || 1e-3; Y.multiplyScalar(1 / l); if (side0) X.copy(side0); else { X.crossVectors(Y, F); if (X.lengthSq() < 1e-4) X.set(cr, 0, -sr); X.normalize(); } Z.crossVectors(X, Y); M4.makeBasis(X.multiplyScalar(k), Y.clone().multiplyScalar(l), Z.multiplyScalar(k)); M4.setPosition(a); put(nm, M4); };
      const placed = (nm: string, q: THREE.Vector3, up: THREE.Vector3, fw: THREE.Vector3) => { Y.copy(up).normalize(); X.crossVectors(Y, fw).normalize(); Z.crossVectors(X, Y); M4.makeBasis(X, Y, Z); M4.setPosition(q); put(nm, M4); };
      const span = (nm: string, u: THREE.Vector3, v: THREE.Vector3, side0?: THREE.Vector3) => { Y.subVectors(v, u); const l = Y.length() || 1e-3; Y.multiplyScalar(1 / l); if (side0) X.copy(side0); else { X.crossVectors(Y, F); if (X.lengthSq() < 1e-4) X.set(cr, 0, -sr); X.normalize(); } Z.crossVectors(X, Y); M4.makeBasis(X, Y.clone().multiplyScalar(l), Z); M4.setPosition(u); put(nm, M4); };
      // how a limb is turned about itself. Worked out from the way the body looks it turned over at once whenever the limb pointed that
      // way (2026-12-30: boots and shoulder plates twitched). Now: as it hangs at rest, swung by the shortest way to where it points;
      // forearm and shin go on from the upper arm and the thigh (a joint never folds up completely, so there is always a shortest way)
      const far = N > 150;   // in a crowd that big nobody sees it: the quick way
      if (!far) for (let g = 0; g < 4; g++) {   // right arm, left arm, right leg, left leg: SIDE[2g] the upper bone, SIDE[2g + 1] the lower one
        const [j0, j1, j2] = LIMBS[g], arm = g < 2, fwd = arm ? FC : FH, rest = arm ? UARM : THIGH;
        S1.crossVectors(UPS, fwd).normalize(); S2.crossVectors(S1, UPS).normalize();
        at(arm ? LSH : LHP, a); at(arm ? RSH : RHP, b); const out = (g % 2 ? 1 : -1) * (a.sub(b).dot(S1) < 0 ? -1 : 1);
        W0.copy(S1).multiplyScalar(rest[0] * out).addScaledVector(UPS, rest[1]).addScaledVector(S2, rest[2]).normalize();
        at(j0, a); at(j1, b); D1.subVectors(b, a).normalize(); at(j2, a); D2.subVectors(a, b).normalize();
        const u = SIDE[g * 2].copy(S1).negate(); swing(u, S2.copy(UPS).negate(), W0); swing(u, W0, D1); swing(SIDE[g * 2 + 1].copy(u), D1, D2);
      }
      bone('torso', HIP, NCK);
      at(HIP, a); at(SPN, b); const spine = b.clone().sub(a);
      const fall0 = (u: THREE.Vector3, k: number) => {   // which way a skirt hangs: down, or along the thighs of someone who sits, lies or kneels
        const d = u.clone().lerp(new THREE.Vector3(0, 1, 0), k); if (fr <= 0) return d;
        const kn = at(RKN, new THREE.Vector3()).add(at(LKN, new THREE.Vector3())).multiplyScalar(0.5), th = at(HIP, new THREE.Vector3()).sub(kn);
        return d.normalize().lerp(th.normalize().multiplyScalar(0.62).addScaledVector(u.clone().normalize(), 0.38).normalize(), fr);
      };
      placed('skirt', a, fall0(spine, 0.6), FH);
      at(NCK, a); at(HED, b); const nk = b.clone().sub(a).normalize().applyQuaternion(HEADTURN), hs = big3 ? (K?.head ?? 1) * 1.72 : (K?.head ?? 1) * 1.16, hd = a.clone().addScaledVector(nk, big3 ? 0.29 : 0.2);
      if (fr > 0) hd.y += Math.max(0, 0.188 * hs - hd.y) * fr;   // the head lies on the ground, not in it
      if (C) {
        at(HIP, a); at(NCK, b); const tr = b.clone().sub(a), up1 = tr.clone().normalize(), up2 = fall0(up1, 0.75).normalize(), h0 = a.clone();
        placed('belt', h0, up1, FH); placed('beltline', h0, up1, FH); placed('hook', h0, up1, FH); placed('hem', h0, up2, FH); Y.copy(up1); X.crossVectors(Y, FC).normalize(); Z.crossVectors(X, Y); M4.makeBasis(X, Y.clone().multiplyScalar(tr.length()), Z); M4.setPosition(h0); put('collar', M4); put('collar2', M4); put('shirt', M4); put('tie', M4);
        if (C.armor) {
          span('plate', h0.clone().addScaledVector(up1, 0.03), h0.clone().addScaledVector(tr, 0.8)); span('rim', h0.clone().addScaledVector(tr, 0.785), h0.clone().addScaledVector(tr, 0.83)); placed('tasset', h0, up2, FH);
          for (const d of [1, -1]) placed('disc', h0.clone().addScaledVector(tr, 0.58).addScaledVector(FC, d * 0.226 * (A._wide ?? 1)), up1, FC.clone().multiplyScalar(d));
          for (const d of [1, -1]) placed('bow', h0.clone().addScaledVector(tr, 0.6).addScaledVector(FC, d * 0.245), up1, FC.clone().multiplyScalar(d));
        }
        if (A.badge) { const off = A.badge_off != null && t >= A.badge_off, lean1 = up1.clone().addScaledVector(FC, 0.12); for (const nm of ['badge', 'badge2']) { if (off) {   // torn off and thrown down before him; it stays there
          const s1 = Math.min(0.62, t - A.badge_off), q = where(plan, i, A.badge_off), c0 = Math.sin(q.ry), c1 = Math.cos(q.ry), lie = sm(s1 / 0.62), y1 = Math.max(0.03, 0.95 + 1.6 * s1 - 5 * s1 * s1), r1 = 0.3 + 1.3 * s1, spin = (1 - lie) * 9;
          placed(nm, new THREE.Vector3(q.x + c0 * r1 + 0.12 * c1, q.y + y1, q.z + c1 * r1), new THREE.Vector3(-c0 * lie + Math.sin(spin) * 0.6, 1 - lie, -c1 * lie), new THREE.Vector3(c0 * (1 - lie), lie + 0.001, c1 * (1 - lie)));
        } else placed(nm, h0.clone().addScaledVector(tr, 0.42).addScaledVector(FC, (C.armor ? 0.262 : 0.236) * (A._wide ?? 1) * (big3 ? 1.12 : 1)), lean1, FC); } }
        if (SOFT) {
          const q = (j: number) => at(j, new THREE.Vector3()), k1 = 0.022 / (2 / 15), blow = new THREE.Vector3(-vx * k1 * 2 + 0.006 * Math.sin(t * 1.7 + i), 0, -vz * k1 * 2 + 0.006 * Math.cos(t * 1.3 + i * 2)); if (blow.length() > 0.09) blow.setLength(0.09);
          const LG = {hip: h0, up: up1, fw: FH, r: [q(RHP), q(RKN), q(RAN)], l: [q(LHP), q(LKN), q(LAN)]}, W1 = (A._wide ?? 1) * (big3 ? 1.12 : 1);
          skirt(SOFT.skirt.attributes.position.array, i, LG, Math.min(0.94, C.len), W1, C.flare, i * 1.7 + 0.6, 0, blow);
          if (SOFT.over) skirt(SOFT.over.attributes.position.array, i, LG, Math.min(0.94, C.len), W1, C.flare, i * 1.7 + 0.6, 0.012, blow);
          if (SOFT.tasset) skirt(SOFT.tasset.attributes.position.array, i, LG, C.armor!.skirt! + 0.06, W1, C.flare, i * 1.7 + 0.6, 0.026, undefined, 0.8);
          sleeve(SOFT.sleeve.attributes.position.array, 2 * i, q(RSH), q(REL), q(RHA), W1, C.sleeve === 'wide' ? C.hang ?? 0.24 : 0, FC, i); sleeve(SOFT.sleeve.attributes.position.array, 2 * i + 1, q(LSH), q(LEL), q(LHA), W1, C.sleeve === 'wide' ? C.hang ?? 0.24 : 0, FC, i + 2);
        }
        if (C.cape) placed('cape', h0.clone().addScaledVector(tr, 0.95).addScaledVector(FC, -0.17), UPS.clone().addScaledVector(FC, 0.16 + (riding ? 0.45 : 0.12) * ride + 0.035 * Math.sin(t * 1.9 + i)), FC);
        for (const [s0, e0, h1] of [[RSH, REL, RHA], [LSH, LEL, LHA]]) {
          const p0 = at(s0, new THREE.Vector3()), p1x = at(e0, new THREE.Vector3()), p2 = at(h1, new THREE.Vector3());
          const g = s0 === RSH ? 0 : 2, xu = far ? undefined : SIDE[g], xl = far ? undefined : SIDE[g + 1];
          span('armU', p0, p1x, xu); span('armL', p1x, p1x.clone().lerp(p2, 0.9), xl); span('cuff', p1x.clone().lerp(p2, C.sleeve === 'wide' ? 0.84 : 0.72), p1x.clone().lerp(p2, 0.93), xl);
          if (C.armor?.shoulder) span('pad', p0.clone().lerp(p1x, -0.12), p0.clone().lerp(p1x, 0.62), xu);
        }
        placed('hat', hd, nk, FL);
        if (FK && feel) {
          Y.copy(nk).normalize(); X.crossVectors(Y, FL).normalize(); Z.crossVectors(X, Y);
          const HM = new THREE.Matrix4().makeBasis(X, Y, Z).scale(new THREE.Vector3(hs, hs, hs)).setPosition(hd), q = new THREE.Quaternion(), eu = new THREE.Euler();
          const sub = (nm: string, x: number, y: number, z: number, rz = 0, sx = 1, sy = 1, sz = 1) => put(nm, HM.clone().multiply(M4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(eu.set(0, x * 2.4, rz)), new THREE.Vector3(sx, sy, sz))));
          const e = toned(feel, fest ? T?.face ?? 1 : 1), blink = (Math.round(t * 30) + 11 + i * 37) % 97 < 4 && e.eye < 1.25 ? 0.12 : 1, joy = fest && T?.grin !== false && e.curve > 0.45 ? 1 : 0, squint = joy && (rnd(i + 21) < 0.5 || name === 'laugh') ? 1 : 0, big1 = e.eye > 1.15 ? 1 : 0, es = big3 ? 1.3 : 1, bl = T?.blush ?? 0, wet = fest && e.tear > 0.3 ? 1 : 0;
          sub('headK', 0, 0, 0); sub('hatK', 0, 0, 0); sub('beard', 0, 0, 0);
          for (const d of [-1, 1]) {
            sub('white', d * 0.066, 0.004, 0.162, 0, big1 * 1.45 * es, big1 * 1.35 * es * e.eye * blink, big1 * 0.7);
            sub('eye', d * 0.066, 0.004 - e.gaze[1] * 0.004, big1 ? 0.176 : 0.165, 0, (big1 ? 0.72 : 0.95) * es * (1 - squint), (big1 ? 0.95 : 1.3 * (joy ? 1 : e.eye * (1 - 0.35 * e.lid))) * es * blink * (1 - squint), 0.6);
            if (fest) { sub('blush', d * 0.112, -0.05, 0.138, 0, 1.25 * bl, 0.8 * bl, 0.45 * bl); const dr = (t * 0.7 + (d > 0 ? 0.5 : 0) + rnd(i)) % 1; sub('tear', d * 0.074, -0.035 - 0.085 * dr, 0.168 - 0.012 * dr, 0, 0.42 * wet, 0.75 * wet * Math.min(1, dr * 5), 0.4 * wet); sub('glint', d * 0.066 + 0.009, 0.018 * es, big1 ? 0.191 : 0.18, 0, 0.3 * (1 - squint), 0.34 * blink * (1 - squint), 0.25); sub('arc', d * 0.068, -0.006, 0.176, 0, 1.15 * squint, 1.2 * squint, squint); }
            sub('brow', d * 0.068, 0.068 + e.lift * 0.0045 + (d < 0 ? e.skew * 0.02 : 0), 0.166, d * (e.brow * Math.PI) / 180);
          }
          const cv = Math.abs(e.curve) < 0.12 ? 0.12 : e.curve, op = !joy && e.open > 0.06 ? 1 : 0;
          if (fest) { const gy = joy * (0.8 + 0.25 * Math.sin(t * 9 + i)); sub('grin', 0, -0.052, 0.193, 0, joy * 1.05, gy, joy); sub('teeth', 0, -0.06, 0.195, 0, joy, joy, joy); sub('tongue', 0, -0.088, 0.1955, 0, joy, joy * 0.5, joy); }
          sub('lip', 0, -0.082 + cv * 0.012, 0.166, 0, e.wide * (1 - op) * (1 - joy), -cv * 0.8 * (1 - op) * (1 - joy) || 1e-4, 1); sub('mouth', 0, -0.086, 0.16, 0, op * 1.35 * e.wide, op * (0.5 + 1.1 * e.open), op * 0.6);
        }
      }
      if (!FK) placed('head', hd, nk, FL); placed('eyes', hd, nk, FL); placed('helmet', hd, nk, FL); placed('crest', hd, nk, FL);
      LIMBS.forEach(([j0, j1, j2], g) => { bone(g < 2 ? 'arm' : 'limbU', j0, j1, 1, far ? undefined : SIDE[g * 2]); bone(g < 2 ? 'arm' : 'limbL', j1, j2, 1, far ? undefined : SIDE[g * 2 + 1]); });
      const UP = new THREE.Vector3(0, 1, 0);
      at(RHA, a); placed('hand', a.clone(), UP, F); at(LHA, b); placed('hand', b.clone(), UP, F);
      for (const [an, to, kn] of [[RAN, RTO, RKN], [LAN, LTO, LKN]]) { at(an, a); at(to, b); const fw = b.clone().sub(a); fw.y += 0.075 * big; if (fr > 0 && !far) { const u = fw.clone().normalize().cross(S1.copy(SIDE[kn === RKN ? 5 : 7]).negate()), v = UP.clone().addScaledVector(fw.clone().normalize(), -fw.clone().normalize().y); placed('foot', a.clone(), v.lerp(u, fr), fw); } else placed('foot', a.clone(), new THREE.Vector3(0, 1, 0).addScaledVector(fw.clone().normalize(), -fw.clone().normalize().y), fw); }
      at(RHA, a);
      // the spear: upright at rest, levelled at the enemy in a fight
      const lv = fight * (name === 'block' ? 0.5 : 0.94), dir = new THREE.Vector3(0, 1, 0).multiplyScalar(1 - lv).addScaledVector(F, lv).normalize(), side = new THREE.Vector3(cr, 0, -sr);
      const q = a.clone();
      const lay = name === 'fall' || name === 'collapse' || name === 'slip' ? sm((0.85 - spine.clone().normalize().y) / 0.6) : 0;   // who falls down lets the spear and the shield go down too
      if (spear) { const M = dir.clone().multiplyScalar(1 - lay).addScaledVector(side, lay * (0.5 + 0.5 * rnd(i + 3)) * (rnd(i) < 0.5 ? 1 : -1)).addScaledVector(F, -lay * (rnd(i + 8) - 0.2)); M.y += 0.02; M.normalize(); if (lay > 0) q.y += (0.07 - q.y) * lay; for (const nm of ['spear', 'tip', 'plume']) placed(nm, q, M, side); } else for (const nm of ['spear', 'tip', 'plume']) put(nm, zero);
      if (shield) { at(LHA, b); b.addScaledVector(F, 0.09); if (lay > 0) b.y += (0.3 * rnd(i + 12) + 0.06 - b.y) * lay; const u1 = UP.clone().multiplyScalar(1 - lay).addScaledVector(F, -lay), f1 = F.clone().multiplyScalar(1 - lay).addScaledVector(UP, lay); for (const nm of ['shield', 'boss']) placed(nm, b.clone(), u1, f1); } else for (const nm of ['shield', 'boss']) put(nm, zero);
      if (sword && (propOf(act) || rungs)) { put('blade', zero); put('hilt', zero); } else if (sword) { const up = new THREE.Vector3(0, 1, 0), rest = new THREE.Vector3(0, -0.75, 0).addScaledVector(F, 0.65), dv = rest.lerp(up, cmd).lerp(F.clone().addScaledVector(up, 0.12), fall).normalize();
        if (MO[name].blade || MO[act.arms ?? '']?.blade) {   // the form says where it points
dv.lerp(at(TIP, new THREE.Vector3()).sub(q).normalize(), act.arms ? 1 : wIn * (1 - go)).normalize();
        }
         for (const nm of ['blade', 'hilt']) placed(nm, q, dv, side); }
      for (const n of props) {   // only while they do it
        const how = PROPS[n].how, nm = 'prop-' + n, r = at(RHA, new THREE.Vector3()), l = at(LHA, new THREE.Vector3()), walk = go > 0.5, w0 = MO[walk ? act.gait ?? '' : MO[act.arms ?? '']?.prop ? act.arms! : name], on = (propOf(act) === n || (n === 'pen' && act.arms === 'write-desk')) && (walk ? !!w0?.prop || !!act.arms : wIn > 0.6 || (B && propOf(B.act) === n));
        const give = MO[name].give, mine = how === 'under' ? /\.a$/.test(walk || act._pace ? act.gait ?? '' : name) : !give || (name.endsWith('.a') ? s * (act.speed ?? 1) - step < give : s * (act.speed ?? 1) - step >= give);   // it changes hands
        const DP = plan.map((x, k) => ({x, k, L: propOf(x.act) === n ? landing(x) : null})).filter((q) => q.L && t >= q.L.off).pop();   // thrown down: it flies, it breaks (Things) or lies there from then on
        if (DP && (DP.k === p.k || act._since !== undefined || !on)) {
          const L = DP.L!, q = where(plan, i, L.off), u = clamp01((t - L.off) / (L.on - L.off)), R0 = new Float32Array(NJ); pose(DP.x.act, L.off - DP.x.t0 - DP.x.move - (DP.x.act._step ?? 0), i, R0, ample);
          const c1 = Math.cos(q.ry), s1 = Math.sin(q.ry), b0 = DP.x.act._base ?? [0, 0], at1 = (x: number, y: number, z: number) => new THREE.Vector3(q.x + x * c1 + z * s1, y, q.z - x * s1 + z * c1);
          const h0 = at1(R0[RHA * 3] * L1, (R0[RHA * 3 + 1] - (big3 ? R0[1] * SQ : 0)) * L1 + q.y, R0[RHA * 3 + 2] * L1), h1 = at1(b0[0] * L1, q.y + 0.06, (b0[1] + L.to) * L1);
          if (u >= 1 && BREAKS.has(n)) put(nm, zero); else placed(nm, h0.lerp(h1, u), u < 1 ? UP.clone().applyAxisAngle(new THREE.Vector3(c1, 0, -s1), u * 2.2) : UP, F); continue;
        }
        if (how !== 'table' && (!on || !mine)) { put(nm, zero); if (n === 'bow') { put('string', zero); put('string', zero); put('arrow', zero); } continue; }
        const fore = at(TIP, new THREE.Vector3()).sub(r).normalize(), mid = r.clone().add(l).multiplyScalar(0.5);
        if (how === 'two') { const d = l.clone().sub(r), far = d.length(); placed(nm, r, fore.clone().multiplyScalar(1 - sm((far - 0.05) / 0.15)).addScaledVector(d.normalize(), sm((far - 0.05) / 0.15)), n === 'axe' ? UP.clone().multiplyScalar(-1).addScaledVector(F, 0.15) : F); }
        else if (how === 'fore') placed(nm, r, fore, UP.clone().multiplyScalar(-1).addScaledVector(F, -0.2));
        else if (how === 'cup') { const tip = sm((r.y - J[NCK * 3 + 1] * LEG * big * 0.9) / 0.15); placed(nm, r, UP.clone().addScaledVector(F, n === 'cup' ? -0.9 * tip : 0), F); }
        else if (how === 'arms') { const sd = l.clone().sub(r).setY(0).normalize(); placed(nm, mid, UP, n === 'sapling' ? F : sd.cross(UP)); }
        else if (how === 'under') {   // it lies under who is carried; while they are being laid on it: where they will lie
          const q = at(HIP, new THREE.Vector3()); if (name.startsWith('stretcher-load') && !walk) { const E = MO[name].frames, z = E[E.length - 1]; q.set(p.x + (z[0] * cr + z[2] * sr) * LEG * big, z[1] * LY + p.y, p.z + (z[2] * cr - z[0] * sr) * LEG * big); }
          placed(nm, q.addScaledVector(UP, -0.205 * big), UP, F); }
        else if (how === 'push') placed(nm, new THREE.Vector3(mid.x, 0, mid.z).addScaledVector(F, 0.4), UP, F);
        else if (how === 'table') {   // furniture: it stands where it is needed, from the first moment to the last
          const {at: q0, ry: r1} = tableAt(plan, i, n, LEG * big, big3), ahead = new THREE.Vector3(Math.sin(r1), 0, Math.cos(r1)), hit = MO[name].impact ?? MO[act.arms ?? '']?.impact, since = hit && propOf(act) === n ? own * (act.speed ?? 1) - hit : -1, over = tipped(plan, n, t);
          if (since > 0) q0.y += 0.035 * Math.abs(Math.sin(since * 34)) * Math.exp(-since * 9);
          if (over) {   // up at the near edge, over, and down on its top
            const u = over.u, a = Math.PI * u, late = over.s - MO['flip-table'].tip!.secs, b = u < 1 ? 0 : 0.07 * Math.abs(Math.sin(late * 13)) * Math.exp(-late * 7);
            q0.addScaledVector(ahead, 0.95 * u); q0.y = q0.y * (1 - u) + 0.03 * u + 0.42 * Math.sin(Math.PI * u) + b;
            placed(nm, q0, UP.clone().multiplyScalar(Math.cos(a)).addScaledVector(ahead, Math.sin(a)), ahead.clone().multiplyScalar(Math.cos(a)).addScaledVector(UP, -Math.sin(a)));
          } else placed(nm, q0, UP, ahead); }
        else {   // the bow: from the left hand, away from the right one
          const rl = MO[bowOf(act)]?.release, len = MO[bowOf(act)]?.frames.length / 30, bs = Math.max(0, act.arms ? t - P.t0 : own) * (act.speed ?? 1) % len, on1 = rl ? sm((bs - rl[0] + 0.25) / 0.25) * (1 - sm((bs - rl[1] - 0.5) / 0.4)) : 1, pulls = !rl || (bs >= rl[0] && bs < rl[1]);
          const d = l.clone().sub(r), far = d.length(), aim = (far > 0.05 ? d.normalize() : F.clone()).multiplyScalar(on1).addScaledVector(F.clone().addScaledVector(UP, -0.35).normalize(), 1 - on1).normalize(); placed(nm, l, UP.clone().addScaledVector(aim, -UP.dot(aim)), aim);
          const u = UP.clone().addScaledVector(aim, -UP.dot(aim)).normalize(), nock = l.clone().addScaledVector(aim, -(pulls ? Math.max(0.285, Math.min(0.68, far)) : 0.285));
          for (const d1 of [1, -1]) { const e = l.clone().addScaledVector(aim, -0.285).addScaledVector(u, d1 * 0.52); span('string', nock, e); }
          if (rl ? pulls : far > 0.3) placed('arrow', nock, aim, u); else put('arrow', zero);
        }
      }
      if (shotsMax) {   // the arrows that have left the bow: they fly, and stay where they come down
        let n = 0;
        plan.forEach((x) => { const nm = bowOf(x.act), m = MO[nm]; if (!m?.release) return;
          const sp1 = x.act.speed ?? 1, len = m.frames.length / 30, t0 = x.t0 + (riding && !x.act.arms || x.act.arms ? 0 : x.move) + (x.act.arms ? 0 : (x.act.wave ?? 0) * x.slots[i].rank + (x.act._step ?? 0)) + (x.act._step || x.act._base ? 0 : (rnd(i) - 0.5) * (DRILL.has(nm) ? 0.02 : 0.09));
          for (let c = 0; c < shotsMax; c++) {
            const tl = t0 + (c * len + m.release[1]) / sp1; if (tl > x.t0 + x.secs || t < tl || n >= shotsMax) continue;
            const q = where(plan, i, tl), b = x.act._base ?? [0, 0], high = m.loft! > 0.1, far = (x.act.reach ?? (high ? 60 : 24)) * (1 + (high ? 0.16 : 0.03) * (rnd(i * 7 + c) - 0.5)), side = (rnd(i * 3 + c + 5) - 0.5) * far * 0.03, u = Math.min(1, (t - tl) / (far / (high ? 22 : 30)));
            const c1 = Math.cos(q.ry), s1 = Math.sin(q.ry), y0 = (1.4 - 1.15 * (big3 ? SQ : 0)) * L1 + q.y, y1 = x.act.aim ?? 0.02, h = far * m.loft!, bx = b[0] * L1, bz = b[1] * L1;
            const go1 = (v: number) => { const z = bz + 0.3 + (far - 0.3) * v, sx = bx + side * v; return new THREE.Vector3(q.x + sx * c1 + z * s1, y0 + (y1 - y0) * v + 4 * h * v * (1 - v), q.z - sx * s1 + z * c1); };
            const dir1 = go1(Math.min(1, u) + 0.005).sub(go1(u - 0.005)).normalize(), tip1 = go1(u); placed('shaft', tip1.addScaledVector(dir1, u < 1 ? 0 : -0.72), dir1, new THREE.Vector3(c1, 0, -s1)); n++;
          } });
        while (n++ < shotsMax) put('shaft', zero);
      }
      if (hitsOf.length) {   // the arrows that hit them: in flight just before, then in the chest wherever it goes
        const lo = at(SPN, new THREE.Vector3()), hi = at(NCK, new THREE.Vector3()), up1 = hi.clone().sub(lo).normalize(), sd = at(LSH, new THREE.Vector3()).sub(at(RSH, new THREE.Vector3())).normalize(), fw = sd.clone().cross(up1).normalize();
        hitsOf.forEach((h, n) => {
          const left = h.t - t; if (left > 0.7) { put('stuck', zero); return; }
          const a1 = (h.from * Math.PI) / 180, e1 = (h.rise * Math.PI) / 180, din = fw.clone().multiplyScalar(-Math.cos(a1) * Math.cos(e1)).addScaledVector(sd, -Math.sin(a1) * Math.cos(e1)).addScaledVector(up1, -Math.sin(e1));
          const c1 = lo.clone().lerp(hi, 0.2 + 0.3 * (rnd(n + 3) - 0.5)).addScaledVector(sd, 0.1 * (rnd(n + 8) - 0.5)), quiver = left < 0 ? 0.05 * Math.sin(left * 70) * Math.exp(left * 9) : 0;
          placed('stuck', c1.addScaledVector(din, -0.78 - Math.max(0, left) * 30), din.clone().addScaledVector(up1, quiver).normalize(), sd);
        });
      }
      if (HP) {
        const cH = Math.cos(ryH), sH = Math.sin(ryH), W = new THREE.Matrix4().makeRotationY(ryH).setPosition(hp.x, hp.y, hp.z).multiply(new THREE.Matrix4().makeScale(SIZE, SIZE, SIZE)), sd = new THREE.Vector3(cH, 0, -sH), FHr = new THREE.Vector3(sH, 0, cH), w = (v: THREE.Vector3) => v.clone().applyMatrix4(W);
        put('h-body', W.clone().multiply(HP.body)); put('h-neck', W.clone().multiply(HP.neck)); put('h-head', W.clone().multiply(HP.neck)); put('h-tail', W.clone().multiply(HP.tail));
        for (const [a0, k0, e0] of HP.legs) { const A0 = w(a0), K0 = w(k0), E0 = w(e0); span('h-thigh', A0, K0, sd); span('h-shin', K0, E0, sd); const dn = K0.clone().sub(E0).normalize().lerp(UP, 0.6); placed('h-hoof', E0.clone().addScaledVector(dn, -0.075), dn, FHr); }
        for (const d of [-1, 1]) if (reins) span('h-rein', w(new THREE.Vector3(d * MOUTH[0], MOUTH[1], MOUTH[2]).applyMatrix4(HP.neck)), at(LHA, new THREE.Vector3())); else put('h-rein', zero);
      }
      if (A.carry) placed('bowl', a.clone().addScaledVector(F, 0.08), UP, F);
      if (A._k !== undefined && i < 40) {
        const ct = Math.cos(((A.turn ?? 0) * Math.PI) / 180), st = Math.sin(((A.turn ?? 0) * Math.PI) / 180), out = (v: THREE.Vector3) => [(A.x ?? 0) + v.x * ct + v.z * st, v.y + Y0, (A.z ?? 0) - v.x * st + v.z * ct];
        SEEN[`${A._k}:${i}`] = {k: A._k, i, do: act._pace || (climb && go > 0.5) ? act.gait! : name, arms: act.arms, go, hs, joints: Array.from({length: 18}, (_, j) => out(at(j, new THREE.Vector3()))), head: out(hd), look: [FL.x * ct + FL.z * st, FL.y, -FL.x * st + FL.z * ct]};
      }
      if (flag) { const sway = Math.sin(t * 2 + i) * 0.05, uu = new THREE.Vector3(sway, 1, 0); placed('pole', q, uu, F); const wd = new THREE.Vector3(Math.sin(t * 1.7 + i) * 0.35, 0, 1); placed('cloth', q, uu, wd); } else { put('pole', zero); put('cloth', zero); }
    }
    for (const r of Object.values(refs.current)) if (r) r.instanceMatrix.needsUpdate = true;
    if (SOFT) { smooth(SOFT.skirt, RINGS, ROUND); smooth(SOFT.sleeve, SRINGS, SROUND); if (SOFT.tasset) smooth(SOFT.tasset, RINGS, ROUND); if (SOFT.over) smooth(SOFT.over, RINGS, ROUND); }
  });
  return <group position={[A.x ?? 0, Y0, A.z ?? 0]} rotation={[0, ((A.turn ?? 0) * Math.PI) / 180, 0]}>
    {Object.entries(defs).map(([k, d]) => <instancedMesh key={k} ref={(r) => { refs.current[k] = r; }} args={[d[0], mats[k], d[1]]} frustumCulled={false} castShadow={!A._far || CASTS.has(k)} receiveShadow />)}
    {softs.map((s) => <mesh key={'soft-' + s.k} geometry={s.geo} material={s.mat} frustumCulled={false} castShadow receiveShadow />)}
  </group>;
};

/** For the acting check (pipeline/act_sheet.py, params._probe): who is where on the picture, said on the console as one line of JSON. */
type Seen = {k: number; i: number; do: string; arms?: string; go: number; hs: number; joints: number[][]; head: number[]; look: number[]};
const SEEN: Record<string, Seen> = {};
const Probe: React.FC<{t: number}> = ({t}) => {
  const {camera, size} = useThree();
  useLayoutEffect(() => {
    camera.updateMatrixWorld(); const cam = camera as THREE.PerspectiveCamera, v = new THREE.Vector3(), px = size.height / 2 / Math.tan((cam.fov * Math.PI) / 360);
    const flat = (q: number[]) => { v.fromArray(q).project(cam); return [+((v.x + 1) / 2).toFixed(4), +((1 - v.y) / 2).toFixed(4)]; }, dist = (q: number[]) => v.fromArray(q).sub(cam.position).length();
    console.log('PROBE ' + JSON.stringify({t, aspect: size.width / size.height, people: Object.values(SEEN).map((p) => ({k: p.k, i: p.i, do: p.do, arms: p.arms, go: +p.go.toFixed(2), at: p.joints.map(flat), head: flat(p.head), r: +((0.24 * p.hs * px) / dist(p.head) / size.height).toFixed(4), d: +dist(p.head).toFixed(2),
      look: p.look.map((x) => +x.toFixed(2)), front: +v.copy(cam.position).sub(new THREE.Vector3().fromArray(p.head)).normalize().dot(new THREE.Vector3().fromArray(p.look).normalize()).toFixed(2), hw: p.head.map((x) => +x.toFixed(3)), hr: +(0.21 * p.hs).toFixed(3), world: p.joints.map((q) => q.map((x) => +x.toFixed(3)))}))}));
  });
  return null;
};

/** where two blades (two arms) meet, over the middle between the two */
const meetY = (big: boolean) => (big ? 1.06 : 1.18);
const TRAIL = 14;
/** what the acts of one person need: the stool they sit on, the sparks when blade meets blade */
/** what stands on the table of a feast */
const DISHES: {kind: 'jug' | 'cup' | 'bowl'; x: number; z: number; col: string; food?: string}[] = [{kind: 'jug', x: -0.42, z: 0.06, col: '#8a4b2f'}, {kind: 'bowl', x: -0.12, z: 0.1, col: '#e9e2d0', food: '#a8452e'}, {kind: 'bowl', x: 0.2, z: 0.08, col: '#e9e2d0', food: '#6f9a4a'}, {kind: 'bowl', x: 0.47, z: 0.02, col: '#5f8fae', food: '#fbf6e6'}, {kind: 'cup', x: -0.2, z: -0.16, col: '#7c4527'}, {kind: 'cup', x: 0.14, z: -0.18, col: '#7c4527'}];
const Shards: React.FC<{at: [number, number, number]; s: number; col: string; seed: number; n: number; v: number}> = ({at, s, col, seed, n, v}) => <group position={at}>{Array.from({length: n}, (_, i) => { const a = rnd(i + 11 * seed) * Math.PI * 2, vy = 0.8 + 1.4 * rnd(i * 5 + seed), T1 = (2 * vy) / 9.8, f = Math.min(1, s / T1), r = v * (0.3 + rnd(i * 3 + seed)) * f;
  return <mesh key={i} position={[Math.sin(a) * r, 0.018 + Math.max(0, f < 1 ? vy * s - 4.9 * s * s : 0), Math.cos(a) * r]} rotation={[-Math.PI / 2 + 6 * (1 - f) * (rnd(i) - 0.3), 8 * (1 - f) * rnd(i + 5), a]} castShadow><circleGeometry args={[0.04 + 0.035 * rnd(i * 7 + seed), 3 + (i % 3)]} /><meshStandardMaterial color={i % 3 ? col : tone(col, 0.75)} side={THREE.DoubleSide} roughness={0.8} /></mesh>; })}</group>;
// ---------------- what somebody works on ----------------
/** how far on from the right hand the tool works, metres */
const WORKS: Record<string, number> = {chop: 0.6, saw: 0.26, hammer: 0.4};
const worksAt = (a: Act) => a.work === false ? undefined : [a.arms, a.do].find((n) => n && WORKS[n]);
/** where the tool meets the work (metres, seen from the person), the way it points there, and when it comes down */
const contact = (A: any, act: Act, nm: string) => {
  const J = new Float32Array(NJ), k = LEG * bigOf(A, 0), big = !!(A._costume && A._big), L = MO[nm].frames.length, at: number[][] = [], dir: number[][] = [];
  for (let i = 0; i < L; i++) {
    pose({...act, _since: 0}, i / 30 / (act.speed ?? 1), 0, J, A._tone?.act ?? 1);
    const hand = (s0: number, h0: number) => [0, 1, 2].map((c) => (J[s0 * 3 + c] + (J[h0 * 3 + c] - J[s0 * 3 + c]) * (big ? ARM : 1) - (big && c === 1 ? J[1] * SQ : 0)) * k), r = hand(RSH, RHA), l = hand(LSH, LHA);
    const f = new THREE.Vector3(J[TIP * 3] - J[RHA * 3], J[TIP * 3 + 1] - J[RHA * 3 + 1], J[TIP * 3 + 2] - J[RHA * 3 + 2]).normalize();
    if (nm === 'chop') { const d = new THREE.Vector3(l[0] - r[0], l[1] - r[1], l[2] - r[2]), w = sm((d.length() - 0.05) / 0.15); f.multiplyScalar(1 - w).addScaledVector(d.normalize(), w).normalize(); }
    dir.push(f.toArray()); at.push(f.multiplyScalar(WORKS[nm]).toArray().map((v, c) => v + r[c]));
  }
  const y0 = Math.min(...at.map((q) => q[1])), use = at.map((_, i) => i).filter((i) => nm === 'saw' || at[i][1] < y0 + 0.06), mean = (Q: number[][]) => [0, 1, 2].map((c) => use.reduce((s, i) => s + Q[i][c], 0) / use.length);
  const hits = at.map((_, i) => i).filter((i) => i && at[i][1] < y0 + 0.08 && at[i - 1][1] >= y0 + 0.08 && Math.max(...at.slice(Math.max(0, i - 12), i).map((x) => x[1])) > y0 + 0.4);
  // each blow ends a little higher or lower: the work is as high as the highest of them, the others cut into it
  const low = hits.length ? Math.max(...hits.map((i) => Math.min(...at.slice(i, i + 8).map((x) => x[1])))) : y0;
  return {at: mean(at), low, dir: mean(dir), len: L / 30, hits: hits.map((i) => i / 30)};
};
const Bit: React.FC<{g: [string, number[]]; p: number[]; r?: number[]; c: string}> = ({g: [kind, a], p, r, c}) => <mesh position={p as any} rotation={(r ?? [0, 0, 0]) as any} castShadow receiveShadow>{kind === 'box' ? <boxGeometry args={a as any} /> : kind === 'cyl' ? <cylinderGeometry args={a as any} /> : <coneGeometry args={a as any} />}<meshStandardMaterial color={c} roughness={0.9} /></mesh>;
const Work: React.FC<{A: any; P: Plan; t: number}> = ({A, P, t}) => {
  const p = P.find((x) => worksAt(x.act))!, nm = worksAt(p.act)!, C = useMemo(() => contact(A, p.act, nm), [JSON.stringify([A.acts, A.s, A._big, A._tone, nm])]);
  const q = where(P, 0, p.t0 + (p.act.go ? p.move : 0) + 1e-3), s = (t - p.t0 - (p.act.go ? p.move : 0) - (p.act._step ?? 0)) * (p.act.speed ?? 1), on = s > 0 && t < p.t0 + p.secs, [x, y, z] = C.at, BARK = '#7a5638', CUT = '#dcb67c';
  if (nm === 'chop') {   // a block, a log upright on it, split wood beside it
    const top = C.low - 0.13, hl = Math.min(0.42, top * 0.55), hb = top - hl, last = on ? Math.max(-9, ...C.hits.map((h) => { const u = (s % C.len) - h; return u >= 0 ? -u : -9; })) : -9, u = -last;
    return <group position={[q.x, 0, q.z]} rotation={[0, q.ry, 0]}><group position={[x, 0, z]}>
      <Bit g={['cyl', [0.27, 0.31, hb, 14]]} p={[0, hb / 2, 0]} c="#6a4a30" /><Bit g={['cyl', [0.255, 0.255, 0.012, 14]]} p={[0, hb + 0.002, 0]} c="#b98f5c" />
      <Bit g={['cyl', [0.11, 0.115, hl, 12]]} p={[0, hb + hl / 2, 0]} c={BARK} /><Bit g={['cyl', [0.1, 0.1, 0.01, 12]]} p={[0, top, 0]} c={CUT} /><Bit g={['box', [0.014, 0.09, 0.21]]} p={[0, top - 0.038, 0]} c="#4a3020" />
      {Array.from({length: 11}, (_, i) => <group key={i} position={[0.62 + (i % 4) * 0.17 + (i > 7 ? 0.17 : i > 3 ? 0.085 : 0), 0.075 + Math.floor(i / 4) * 0.13, 0.1 + 0.05 * rnd(i)]} rotation={[Math.PI / 2, rnd(i + 4) * 6, 0]}><mesh castShadow receiveShadow><cylinderGeometry args={[0.085, 0.085, 0.44, 10, 1, false, 0, Math.PI]} /><meshStandardMaterial color={BARK} roughness={0.9} /></mesh><mesh><boxGeometry args={[0.012, 0.44, 0.165]} /><meshStandardMaterial color={CUT} roughness={0.9} /></mesh></group>)}
      {u < 0.8 && Array.from({length: 12}, (_, i) => { const a = rnd(i + 3) * 6.28, v = 0.5 + 1.1 * rnd(i * 3), vy = 1 + 1.8 * rnd(i * 7), h = top + vy * u - 4.9 * u * u; return h < 0.01 ? null : <Bit key={'c' + i} g={['box', [0.05, 0.012, 0.025]]} p={[Math.sin(a) * v * u, h, Math.cos(a) * v * u]} r={[u * 14 * rnd(i), a, u * 11]} c={i % 3 ? CUT : BARK} />; })}
    </group></group>;
  }
  if (nm === 'saw') {   // a log across two trestles, the blade goes through it
    const ry = Math.atan2(C.dir[0], C.dir[2]), r = 0.095;
    return <group position={[q.x, 0, q.z]} rotation={[0, q.ry, 0]}><group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <Bit g={['cyl', [r, r + 0.008, 1.7, 14]]} p={[0.12, y, 0]} r={[0, 0, Math.PI / 2]} c={BARK} />{[-1, 1].map((d) => <Bit key={d} g={['cyl', [r * 0.93, r * 0.93, 0.01, 14]]} p={[0.12 + d * 0.852, y, 0]} r={[0, 0, Math.PI / 2]} c={CUT} />)}
      <Bit g={['box', [0.022, 0.1, 0.2]]} p={[0, y + 0.055, 0]} c="#3a2618" />
      {[-0.42, 0.62].flatMap((u) => [-1, 1].map((d) => { const h = y + 0.1, a = Math.atan2(0.5, h); return <Bit key={`${u}${d}`} g={['box', [0.06, h / Math.cos(a), 0.06]]} p={[u + d * 0.032, h / 2, d * 0.03]} r={[d * a, 0, 0]} c="#8a5a30" />; }))}<Bit g={['box', [1.1, 0.045, 0.045]]} p={[0.1, y * 0.36, 0]} c="#6b4528" />
      <Bit g={['cone', [0.2, 0.07, 12]]} p={[0, 0.03, 0.03]} c="#e2c48c" />
      {on && Array.from({length: 14}, (_, i) => { const u = (s * 1.9 + i / 14) % 1, h = (y - 0.1) * (1 - u * u); return <Bit key={'d' + i} g={['box', [0.016, 0.016, 0.016]]} p={[(rnd(i) - 0.5) * 0.16 * u, h, (rnd(i + 7) - 0.4) * 0.22 * u]} c="#ecd29c" />; })}
    </group></group>;
  }
  const top = C.low - 0.21;   // a bench with a board on it, and nails
  return <group position={[q.x, 0, q.z]} rotation={[0, q.ry, 0]}><group position={[x, 0, z]}>
    <Bit g={['box', [1.2, 0.05, 0.34]]} p={[0.1, top - 0.065, 0.03]} c="#7a4f2c" />{[-1, 1].flatMap((a) => [-1, 1].map((b) => <Bit key={`${a}${b}`} g={['box', [0.055, top - 0.09, 0.055]]} p={[0.1 + a * 0.5, (top - 0.09) / 2, 0.03 + b * 0.12]} c="#5a3a20" />))}
    <Bit g={['box', [0.95, 0.04, 0.17]]} p={[0.12, top - 0.02, 0]} c="#d3a868" /><Bit g={['box', [0.16, 0.04, 0.5]]} p={[-0.02, top + 0.018, 0.05]} c="#c4955a" />
    {[0, 0.16, 0.3, 0.44].map((u, i) => <React.Fragment key={i}><Bit g={['cyl', [0.006, 0.006, i ? 0.02 : 0.05, 6]]} p={[u, top + (i ? 0.01 : 0.06), 0]} c="#9aa0a8" /><Bit g={['cyl', [0.015, 0.015, 0.006, 8]]} p={[u, top + (i ? 0.02 : 0.085), 0]} c="#b9bfc6" /></React.Fragment>)}
  </group></group>;
};
/** a banner with a character on it, on a pole */
const Banner: React.FC<{b: any; t: number; seed: number}> = ({b, t, seed}) => {
  const h = b.h ?? 4.4, w = b.w ?? 1.15, l = b.l ?? 1.9, geo = useMemo(() => new THREE.PlaneGeometry(w, l, 10, 8), [w, l]), base = useMemo(() => (geo.attributes.position.array as Float32Array).slice(), [geo]), map = useMemo(() => wordTex(b.text ?? '', b.color ?? '#2f6fb3', 256, Math.round((256 * l) / w)), [b.text, b.color, w, l]);
  useLayoutEffect(() => {
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const x = base[i * 3], y = base[i * 3 + 1], u = (x + w / 2) / w, v = 0.5 - y / l; p.setZ(i, (0.05 + 0.13 * u) * (0.35 + v) * Math.sin(t * 2.6 + seed * 1.7 - u * 2.8 - v * 1.5)); }
    p.needsUpdate = true; geo.computeVertexNormals();
  });
  const q = b.rise == null ? 1 : clamp01((t - b.rise) / 0.55) - 1, up = b.rise == null ? 1 : 1 + 2.3 * q * q * q + 1.3 * q * q, gone = b.go ? sm((t - (b.from ?? 0)) / (b.move ?? 4)) : 0;
  return <group position={[(b.x ?? 0) + (b.go?.[0] ?? 0) * gone, b.y ?? 0, (b.z ?? 0) + (b.go?.[1] ?? 0) * gone]} rotation={[-1.5 * (1 - up) - 1.5 * (b.fall == null ? 0 : clamp01((t - b.fall) / 0.6) ** 2), ((b.turn ?? 0) * Math.PI) / 180, 0]}>
    <mesh position={[0, h / 2, 0]} castShadow><cylinderGeometry args={[0.035, 0.045, h, 8]} /><meshStandardMaterial color="#5a3a22" roughness={0.9} /></mesh>
    <mesh position={[0, h + 0.05, 0]} castShadow><coneGeometry args={[0.07, 0.2, 8]} /><meshStandardMaterial color="#d9b45a" roughness={0.5} metalness={0.3} /></mesh>
    <mesh position={[w / 2 + 0.03, h - 0.14, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.022, 0.022, w + 0.16, 6]} /><meshStandardMaterial color="#5a3a22" roughness={0.9} /></mesh>
    <mesh geometry={geo} position={[w / 2 + 0.05, h - 0.16 - l / 2, 0]} castShadow><meshStandardMaterial map={map} side={THREE.DoubleSide} roughness={0.9} /></mesh>
  </group>;
};
/** a playing card behind a person: dealt in from above, turned over, thrown away (the person goes with it) */
const cardTex = (text: string, color: string, back: boolean) => {
  const w = 380, h = 600, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!, F = '"Noto Serif SC", "Noto Serif CJK SC", serif';
  g.fillStyle = '#f7edd2'; g.fillRect(0, 0, w, h); g.fillStyle = color; g.fillRect(16, 16, w - 32, h - 32);
  const q = g.createRadialGradient(w / 2, h * 0.55, 20, w / 2, h * 0.55, h * 0.6); q.addColorStop(0, 'rgba(255,240,200,.5)'); q.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = q; g.fillRect(16, 16, w - 32, h - 32);
  g.strokeStyle = '#e6b84a'; g.lineWidth = 7; g.strokeRect(29, 29, w - 58, h - 58); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const L = [...text], px = back ? Math.min(270, 330 / L.length) : Math.min(104, 290 / L.length); g.font = `900 ${px}px ${F}`; g.lineWidth = px * 0.14; g.strokeStyle = 'rgba(30,18,10,.85)'; g.fillStyle = back ? '#fff3d6' : '#ffdf7e';
  L.forEach((s, i) => { const x = w / 2 + (i - (L.length - 1) / 2) * px * 1.08, y = back ? h * 0.5 : 92; g.strokeText(s, x, y); g.fillText(s, x, y); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
const CardOf: React.FC<{c: any; x: number; z: number; t: number; children: React.ReactNode}> = ({c, x, z, t, children}) => {
  const W = 1.9, H = 3, front = useMemo(() => cardTex(c.text ?? '', c.color ?? '#2f6fb3', false), [c.text, c.color]), back = useMemo(() => cardTex(c.back ?? '', c.back_color ?? '#26262e', true), [c.back, c.back_color]);
  const s = t - (c.at ?? 0), o = c.off == null ? -1 : t - c.off, fly = clamp01((o - 0.32 - (c.hold ?? 0.35)) / 0.45), dir = c.dir ?? 1;
  if (s < 0 || fly >= 1) return null;
  const inn = (1 - clamp01(s / 0.26)) ** 2, turn = sm(o / 0.32);
  return <group position={[x + dir * 5 * fly * fly, inn * 6 + 7 * fly * fly, z + 1.5 * fly * fly]} rotation={[0, Math.PI * (turn - inn * 0.9), -dir * 0.9 * fly]}>
    <group position={[-x, 0, -z]} visible={turn < 0.5}>{children}</group>
    <group position={[0, H / 2 + 0.03, -0.42]}>
      <mesh castShadow><boxGeometry args={[W, H, 0.05]} /><meshStandardMaterial color="#d9b45a" roughness={0.6} /></mesh>
      <mesh position={[0, 0, 0.028]}><planeGeometry args={[W, H]} /><meshBasicMaterial map={front} /></mesh>
      <mesh position={[0, 0, -0.028]} rotation={[0, Math.PI, 0]}><planeGeometry args={[W, H]} /><meshBasicMaterial map={back} /></mesh>
    </group>
  </group>;
};
/** a city wall whose middle comes down, with the gate tower on it */
const Ruin: React.FC<{r: any; t: number; f: number}> = ({r, t, f}) => {
  const h = r.h ?? 5.6, w = r.w ?? 12, x0 = r.x ?? 0, z0 = r.z ?? -14, s = t - (r.at ?? 1e9), BW = 1.15, BH = 0.7, D = 2.4, ref = useRef<THREE.InstancedMesh>(null);
  const B = useMemo(() => { const L: {x: number; y: number; r: number[]; mid: boolean; top: boolean}[] = [], rows = Math.round(h / BH), n = 24; let k = 0;
    for (let j = 0; j <= rows; j++) for (let i = -n; i <= n; i++) { if (j === rows && i % 2) continue; const x = i * BW + (j % 2 && j < rows ? BW / 2 : 0); L.push({x, y: (j + 0.5) * BH, r: [0, 1, 2, 3, 4].map((q) => rnd(++k * 1.7 + q)), mid: Math.abs(x) < w / 2, top: j === rows}); }
    return L; }, [h, w]);
  const tower = useMemo(() => { const P: Prt[] = [[new THREE.BoxGeometry(7, 2.4, 2.4), '#a8412f', [0, 1.2, 0]], [new THREE.BoxGeometry(7.8, 0.3, 3.2), '#5a4030', [0, 2.5, 0]], [new THREE.ConeGeometry(Math.SQRT1_2, 1.9, 4).rotateY(Math.PI / 4).scale(9.4, 1, 4.6), '#3a3f4a', [0, 3.6, 0]]]; for (const x of [-3, -1, 1, 3]) P.push([new THREE.BoxGeometry(0.28, 2.4, 0.28), '#6b2a22', [x, 1.2, 1.25]]); return propGeometry(P); }, []);
  useLayoutEffect(() => {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    B.forEach((b, i) => {
      const a = b.mid ? Math.max(0, s - 0.3 * (Math.abs(b.x) / (w / 2)) - 0.12 * b.r[0]) : 0, u = Math.min(a, 1.15), y = Math.max(0.3 + 0.9 * b.r[1] * (1 - Math.abs(b.x) / w), b.y + (b.r[2] * 2.5) * a - 4.9 * a * a), jit = b.mid && s > -0.45 && s < 0 ? 0.05 * Math.sin(t * 70 + i * 2) : 0;
      M.compose(new THREE.Vector3(x0 + b.x + jit + (b.r[3] - 0.5) * 4 * u, y, z0 + (0.5 + 3.4 * b.r[4]) * u), q.setFromEuler(e.set(3 * (b.r[2] - 0.3) * u, 2 * (b.r[1] - 0.5) * u, 3 * (b.r[3] - 0.5) * u)), new THREE.Vector3(BW - 0.02, b.top ? 0.6 : BH - 0.02, a > 0.05 ? D * 0.55 : D));
      ref.current!.setMatrixAt(i, M); ref.current!.setColorAt(i, c.set('#a89678').multiplyScalar(0.86 + 0.24 * b.r[0]));
    });
    ref.current!.instanceMatrix.needsUpdate = true; if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true;
  });
  const a = Math.max(0, s), k = clamp01(a / 1.8);
  return <>
    <instancedMesh ref={ref} args={[undefined, undefined, B.length]} frustumCulled={false} castShadow receiveShadow><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial roughness={1} /></instancedMesh>
    {<group position={[x0 + 0.6 * Math.min(a, 1.1), Math.max(0.7, h + 0.3 * a - 4.2 * a * a), z0 + 1.3 * Math.min(a, 1.1)]} rotation={[Math.min(0.34, 0.5 * a * a), 0, -Math.min(0.36, 0.42 * a * a)]}><mesh geometry={tower} castShadow><meshStandardMaterial vertexColors roughness={0.9} /></mesh>{r.text && <Banner b={{text: r.text, color: r.color, x: -0.6, y: 4.2, h: 3.4, w: 1.5, l: 2.2}} t={t} seed={3} />}</group>}
    {s > 0 && k < 1 && <Particles f={f} n={420} box={[x0 - w * 0.6 - 3 * k, 0, z0 - 1, x0 + w * 0.6 + 3 * k, 1.5 + (h + 2) * Math.sin(Math.min(1, k * 1.5) * Math.PI / 2), z0 + 2 + 5 * k]} vel={[0.02, 0.04, 0.05]} color="#cdb78f" size={2.6} opacity={0.6 * (1 - k)} seed={27} />}
  </>;
};
/** rain: long thin drops, slanting, and small rings where they hit the ground */
const Wet: React.FC<{t: number; at: number; R: number}> = ({t, at, R}) => {
  const {camera} = useThree(), n = 1500, ref = useRef<THREE.InstancedMesh>(null), rings = useRef<THREE.InstancedMesh>(null), W = Math.max(9, R * 1.3), H = 7, ringGeo = useMemo(() => { const g = new THREE.TorusGeometry(1, 0.07, 4, 14); g.rotateX(Math.PI / 2); return g; }, []), k = clamp01((t - at) / 1.2);
  useLayoutEffect(() => {
    const M = new THREE.Matrix4(), tilt = new THREE.Matrix4().makeRotationZ(0.13);
    for (let i = 0; i < n; i++) {
      const v = 9 + 4 * rnd(i * 3), y = H - ((t * v + rnd(i) * H * 5) % H), x = (rnd(i * 7 + 1) - 0.5) * 2 * W + y * 0.13, z = (rnd(i * 5 + 2) - 0.5) * 2 * W + 1.5;
      const c = camera.position; ref.current!.setMatrixAt(i, i < n * k && Math.hypot(x - c.x, y - c.y, z - c.z) > 3.5 ? M.copy(tilt).setPosition(x, y, z) : M.makeScale(0, 0, 0));
    }
    for (let i = 0; i < 160; i++) { const c = 0.45, a = t / c + rnd(i), u = a % 1, q = Math.floor(a), s = 0.015 + 0.06 * u; rings.current!.setMatrixAt(i, i < 160 * k ? M.makeScale(s, 1, s).setPosition((rnd(i * 11 + q * 3) - 0.5) * 2 * W, 0.012, (rnd(i * 13 + q * 5) - 0.5) * 2 * W + 1.5) : M.makeScale(0, 0, 0)); }
    ref.current!.instanceMatrix.needsUpdate = true; rings.current!.instanceMatrix.needsUpdate = true;
  });
  return <><instancedMesh ref={ref} args={[undefined, undefined, n]} frustumCulled={false}><cylinderGeometry args={[0.0055, 0.0055, 0.42, 4]} /><meshBasicMaterial color="#dfe8f2" transparent opacity={0.5} /></instancedMesh>
    <instancedMesh ref={rings} args={[undefined, undefined, 160]} frustumCulled={false}><primitive object={ringGeo} attach="geometry" /><meshBasicMaterial color="#e8eef6" transparent opacity={0.3} /></instancedMesh></>;
};
/** a rain of arrows: they come down one after another and stay in the ground (none where somebody stands: who is hit gets an `arrow` in their act) */
const Rain: React.FC<{a: any; t: number; seed: number; near: (t: number) => number[][]}> = ({a, t, seed, near}) => {
  const n = Math.min(400, a.n ?? 60), ref = useRef<THREE.InstancedMesh>(null), geo = useMemo(ARROW, []);
  const L = useMemo(() => Array.from({length: n}, (_, i) => {
    const r = (k: number) => rnd(i * 5 + k + seed), at = (a.at ?? 1) + (a.secs ?? 1.5) * (0.5 + (r(0) + r(9) - 1) * 0.5), x = (a.x ?? 0) + (r(1) - 0.5) * (a.w ?? 8), z = (a.z ?? 0) + (r(2) - 0.5) * (a.d ?? 5), way = (((a.from ?? 0) + (r(3) - 0.5) * 10) * Math.PI) / 180, down = ((48 + 14 * r(4)) * Math.PI) / 180;
    if (a.into) { // into something upright: nearly level, from all over that side
      const T = {r: 0.5, low: 0.6, high: 3.2, spread: 60, ...a.into}, w = (((a.from ?? 0) + (r(1) - 0.5) * 2 * T.spread) * Math.PI) / 180, e = ((4 + 16 * r(4)) * Math.PI) / 180;
      return {at, x: (a.x ?? 0) + T.r * Math.sin(w), y: T.low + (T.high - T.low) * r(2), z: (a.z ?? 0) + T.r * Math.cos(w), dir: new THREE.Vector3(-Math.sin(w) * Math.cos(e), -Math.sin(e), -Math.cos(w) * Math.cos(e)), free: true};
    }
    const bx = Math.sin(way), bz = Math.cos(way), len = 2.1 / Math.tan(down);   // over the ground, as long as it is lower than a head: nobody may stand there
    const free = near(at).every((q) => { const s = Math.max(0, Math.min(len, (q[0] - x) * bx + (q[1] - z) * bz)); return Math.hypot(q[0] - x - s * bx, q[1] - z - s * bz) > 0.7; });
    return {at, x, y: 0, z, dir: new THREE.Vector3(-bx * Math.cos(down), -Math.sin(down), -bz * Math.cos(down)), free};
  }), [JSON.stringify(a), seed]);
  useLayoutEffect(() => {
    const M = new THREE.Matrix4(), X = new THREE.Vector3(), Z = new THREE.Vector3();
    L.forEach((q, i) => {
      const left = q.at - t; if (!q.free || left > 1.2) { ref.current!.setMatrixAt(i, M.makeScale(0, 0, 0)); return; }
      const d = q.dir.clone(); if (left < 0) d.x += 0.06 * Math.sin(left * 60) * Math.exp(left * 8);
      X.set(d.z, 0, -d.x).normalize(); Z.crossVectors(X, d).normalize(); X.crossVectors(d, Z);
      M.makeBasis(X, d, Z).setPosition(q.x - d.x * (0.74 + 26 * Math.max(0, left)), q.y - d.y * (0.74 + 26 * Math.max(0, left)), q.z - d.z * (0.74 + 26 * Math.max(0, left)));
      ref.current!.setMatrixAt(i, M);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, undefined, n]} frustumCulled={false} castShadow><meshStandardMaterial vertexColors roughness={0.8} /></instancedMesh>;
};
/** the top of a wall under somebody who defends it: they stand at the edge, in the gap between two merlons */
const Rampart: React.FC<{h: number}> = ({h}) => <group>
  <mesh position={[0, h / 2, 0.3 - 1.3]} castShadow receiveShadow><boxGeometry args={[9, h, 2.6]} /><meshStandardMaterial color="#8f8473" roughness={1} /></mesh>
  {Array.from({length: Math.ceil(h / 0.34)}, (_, r) => Array.from({length: 12}, (_, c) => ({x: (c - 5.5) * 0.8 + (r % 2 ? 0.4 : 0), y: r * 0.34 + 0.17, s: rnd(r * 13 + c)}))).flat().filter((b) => Math.abs(b.x) < 4.1 && b.y < h - 0.1 && b.s > 0.35).map((b, q) => <mesh key={q} position={[b.x, b.y, 0.305]} receiveShadow><boxGeometry args={[0.76, 0.3, 0.03]} /><meshStandardMaterial color={b.s > 0.7 ? '#9c917f' : '#857a69'} roughness={1} /></mesh>)}
  {[-3.75, -2.25, -0.75, 0.75, 2.25, 3.75].map((q) => <mesh key={"c" + q} position={[q, h + 0.25, 0.1]} castShadow receiveShadow><boxGeometry args={[0.72, 0.52, 0.4]} /><meshStandardMaterial color="#988d7b" roughness={1} /></mesh>)}
</group>;
const Things: React.FC<{A: any; t: number; y?: number}> = ({A, t, y: Y0 = 0}) => {
  const P = useMemo(() => planOf(A), [JSON.stringify(A.acts)]), k = LEG * (A.s ?? 1.04), low = A._costume && A._big ? 1 - SQ : 1;
  const star = useMemo(() => mergeGeometries(Array.from({length: 7}, (_, i) => { const g = new THREE.ConeGeometry(0.02, 0.34, 4); g.translate(0, 0.17, 0); g.rotateZ((i / 7) * Math.PI * 2); return g; }))!, []);
  const seats = P.map((p) => ({s: MO[p.act.do ?? '']?.seat, b: (p.act._base ?? [0, 0]).map((v: number, c: number) => v + (p.go0[c] + (p.act.go?.[c] ?? 0)) / k), m: p.act.mirror ? -1 : 1})).filter((x, i, L) => x.s && L.findIndex((y) => y.s && Math.hypot(y.b[0] + y.s[0] - x.b[0] - x.s![0], y.b[1] + y.s[2] - x.b[1] - x.s![2]) < 0.3) === i);
  // stairs and ladders, and what was thrown to pieces
  const works = P.filter((p) => p.cyc), kinds = {ladder: works.filter((p) => MO[p.act.gait!].ladder), stairs: works.filter((p) => !MO[p.act.gait!].ladder)};
  const broken = P.flatMap((p) => { const L = landing(p), n = propOf(p.act); return L && n && BREAKS.has(n) && t >= L.on ? [{p, L, n}] : []; });
  let n = 0; while (n < P.length - 1 && t >= P[n + 1].t0) n++;
  const laid = P.some((p) => propOf(p.act) === 'feast') ? {...tableAt(P, 0, 'feast', k, low < 1), over: tipped(P, 'feast', t)} : null, crossed = P.some((p) => MO[p.act.do ?? '']?.over);
  const cur = P[n], blade = A.weapon === 'sword' && MO[cur.act.do ?? '']?.frames[0].length === NJ;
  const arc = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 8), 4)); const ix: number[] = []; for (let i = 0; i < TRAIL - 1; i++) ix.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2); g.setIndex(ix); return g; }, []);
  useLayoutEffect(() => {
    if (!blade) return;
    const J = new Float32Array(NJ), p = arc.attributes.position as THREE.BufferAttribute, c = arc.attributes.color as THREE.BufferAttribute, own = t - cur.t0 - (cur.act._step ?? 0); let last: number[] | null = null, top = 0;
    for (let i = 0; i < TRAIL; i++) {
      const s = Math.max(0.36, own - i / 100); pose(cur.act, s, 0, J);
      const big = low < 1, y = (v: number) => (big ? v - J[1] * SQ : v) * k, h = [0, 1, 2].map((a) => J[RSH * 3 + a] + (J[RHA * 3 + a] - J[RSH * 3 + a]) * (big ? ARM : 1)), d = [0, 1, 2].map((a) => J[TIP * 3 + a] - J[RHA * 3 + a]);
      const at = (r: number) => [(h[0] + d[0] * r) * k, y(h[1] + d[1] * r), (h[2] + d[2] * r) * k], tip = at(1.0), mid = at(0.45);
      p.setXYZ(2 * i, mid[0], mid[1], mid[2]); p.setXYZ(2 * i + 1, tip[0], tip[1], tip[2]);
      const v = last ? Math.hypot(tip[0] - last[0], tip[1] - last[1], tip[2] - last[2]) * 100 : 0; top = Math.max(top, v); last = tip;
    }
    for (let i = 0; i < TRAIL; i++) { const o = clamp01((top - 4) / 8) * (1 - (i + 1) / TRAIL) * 0.7; c.setXYZW(2 * i, 1, 0.97, 0.85, o * 0.1); c.setXYZW(2 * i + 1, 1, 1, 0.96, o); }   // as strong as the fastest moment in it
    p.needsUpdate = c.needsUpdate = true;
  });
  return <group position={[A.x ?? 0, Y0, A.z ?? 0]} rotation={[0, ((A.turn ?? 0) * Math.PI) / 180, 0]}>
    {A.on === 'wall' && A.wall !== false && <Rampart h={A.up ?? 3.2} />}
    {P.some((p) => worksAt(p.act)) && <Work A={A} P={P} t={t} />}
    {blade && <mesh geometry={arc} frustumCulled={false}><meshBasicMaterial vertexColors transparent side={THREE.DoubleSide} depthWrite={false} toneMapped={false} /></mesh>}
    {seats.map(({s, b, m}, i) => { const h = Math.max(0.12, s![1] * k * low - 0.1); return <group key={i} position={[(b[0] + s![0] * m) * k, 0, (b[1] + s![2]) * k - 0.03]}>
      <mesh position={[0, h - 0.03, 0]} castShadow receiveShadow><boxGeometry args={[0.5, 0.06, 0.4]} /><meshStandardMaterial color="#7a4f2c" roughness={0.8} /></mesh>
      {[[-0.19, -0.14], [0.19, -0.14], [-0.19, 0.14], [0.19, 0.14]].map(([x, z], j) => <mesh key={j} position={[x, (h - 0.06) / 2, z]} castShadow><boxGeometry args={[0.06, h - 0.06, 0.06]} /><meshStandardMaterial color="#5a3a20" roughness={0.85} /></mesh>)}
    </group>; })}
    {kinds.stairs.map((p, j) => { const m = MO[p.act.gait!], N1 = Math.round(p.cyc * 2), h = (m.rise! / 2) * k * low, d = (m.stride / 2) * k, land = 1.5, W1 = 1.7, L: [number, number, number][] = [];   // [middle z, depth, top]
      for (let q = 1; q < N1; q++) L.push([p.go0[1] + q * d, d, p.up0 + q * h]);
      const end = p.up0 + p.up; if (end > 0.02) L.push([p.go0[1] + (N1 - 0.5) * d + land / 2, land, end]); if (p.up0 > 0.02) L.push([p.go0[1] + d / 2 - land / 2, land, p.up0]);
      return <group key={'st' + j}>{L.map(([z, dd, y], q) => <group key={q}><mesh position={[p.go0[0], y / 2, z]} castShadow receiveShadow><boxGeometry args={[W1, y, dd]} /><meshStandardMaterial color="#a39a8a" roughness={0.95} /></mesh><mesh position={[p.go0[0], y - 0.022, z - Math.sign(h) * 0.012]} castShadow receiveShadow><boxGeometry args={[W1 + 0.05, 0.05, dd + 0.024]} /><meshStandardMaterial color="#c4bba8" roughness={0.9} /></mesh></group>)}</group>; })}
    {kinds.ladder.length > 0 && (() => { const p = kinds.ladder[0], m = MO[p.act.gait!], [away, slope] = m.ladder!, g = m.rise! / 2, ys = kinds.ladder.flatMap((q) => [q.up0, q.up0 + q.up]), top = Math.max(...ys), hy = g * k * low, zAt = (y: number) => p.go0[1] + (away + ((y - p.up0) / (k * low)) * slope) * k, len = top + 1.75, tilt = Math.atan2(zAt(len) - zAt(0), len), R1 = Math.floor(len / hy), wallY = top + MO['climb-over'].over![0] * k * low, wz = zAt(wallY) + 0.45, deep = crossed ? 2.4 : 0.8;
      return <group>{[-1, 1].map((d) => <mesh key={d} position={[p.go0[0] + d * 0.29, len / 2, zAt(len / 2)]} rotation={[tilt, 0, 0]} castShadow><cylinderGeometry args={[0.03, 0.036, len / Math.cos(tilt), 8]} /><meshStandardMaterial color="#8a5a30" roughness={0.85} /></mesh>)}
        {Array.from({length: R1}, (_, q) => (q + 1) * hy).map((y, q) => <mesh key={'r' + q} position={[p.go0[0], y, zAt(y)]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.021, 0.021, 0.6, 7]} /><meshStandardMaterial color="#a8743f" roughness={0.85} /></mesh>)}
        {works.every((q) => q.act.wall !== false) && <group>
          <mesh position={[p.go0[0], wallY / 2, wz - 0.35 + deep / 2]} castShadow receiveShadow><boxGeometry args={[7, wallY, deep]} /><meshStandardMaterial color="#8f8473" roughness={1} /></mesh>
          {Array.from({length: Math.ceil(wallY / 0.34)}, (_, r) => Array.from({length: 9}, (_, c) => ({x: (c - 4) * 0.8 + (r % 2 ? 0.4 : 0), y: r * 0.34 + 0.17, s: rnd(r * 13 + c)}))).flat().filter((b) => Math.abs(b.x) < 3.2 && b.y < wallY - 0.1 && b.s > 0.35).map((b, q) => <mesh key={'b' + q} position={[p.go0[0] + b.x, b.y, wz - 0.355]} receiveShadow><boxGeometry args={[0.76, 0.3, 0.03]} /><meshStandardMaterial color={b.s > 0.7 ? '#9c917f' : '#857a69'} roughness={1} /></mesh>)}
          {[-3, -2, -1, 1, 2, 3].map((q) => <mesh key={'c' + q} position={[p.go0[0] + q * 0.95, wallY + 0.2, wz - 0.1]} castShadow receiveShadow><boxGeometry args={[0.6, 0.42, 0.4]} /><meshStandardMaterial color="#988d7b" roughness={1} /></mesh>)}
        </group>}
      </group>; })()}
    {laid && <group position={laid.at.toArray()} rotation={[0, laid.ry, 0]}>{DISHES.map((q, j) => { const s = laid.over ? Math.max(0, laid.over.s - 0.06) : 0, h = laid.at.y, vy = 2.4 + 1.6 * rnd(j * 3 + 1), T1 = (vy + Math.sqrt(vy * vy + 19.6 * h)) / 9.8, u = Math.min(s, T1), slide = 0.12 * sm((s - T1) / 0.3), gone = s >= T1 && q.kind !== 'jug', vx = (rnd(j + 5) - 0.5) * 1.6, vz = 1.1 + 1.5 * rnd(j * 7 + 2);
      const pos = [q.x + vx * (u + slide), vy * u - 4.9 * u * u + (s >= T1 ? 0.1 : 0), q.z + vz * (u + slide)] as [number, number, number], spin = Math.min(1, s / T1);
      return <group key={'d' + j}>{gone ? <Shards at={[pos[0], -h, pos[2]]} s={s - T1} col={q.col} seed={j * 5 + 3} n={8} v={0.6} /> : <group position={pos} rotation={[spin * 1.75, s > 0 ? j : 0, spin * (j % 2 ? 0.5 : -0.6)]}>
        {q.kind === 'jug' ? <><mesh position={[0, 0.1, 0]} castShadow><sphereGeometry args={[0.095, 14, 10]} /><meshStandardMaterial color={q.col} roughness={0.7} /></mesh><mesh position={[0, 0.21, 0]} castShadow><cylinderGeometry args={[0.05, 0.045, 0.08, 12]} /><meshStandardMaterial color={q.col} roughness={0.7} /></mesh></>
          : <><mesh position={[0, 0.035, 0]} castShadow><cylinderGeometry args={q.kind === 'cup' ? [0.045, 0.032, 0.08, 12] : [0.11, 0.055, 0.07, 14]} /><meshStandardMaterial color={q.col} roughness={0.6} /></mesh>{q.food && s === 0 && <mesh position={[0, 0.065, 0]} scale={[1, 0.55, 1]}><sphereGeometry args={[0.085, 12, 8]} /><meshStandardMaterial color={q.food} roughness={0.9} /></mesh>}</>}
      </group>}</group>; })}</group>}
    {broken.map(({p, L, n: nm}, j) => { const q = where(P, 0, L.off), b = p.act._base ?? [0, 0], c1 = Math.cos(q.ry), s1 = Math.sin(q.ry), x0 = b[0] * k, z0 = (b[1] + L.to) * k, s = t - L.on, col = PROPS[nm].make()[0][1], at0 = [q.x + x0 * c1 + z0 * s1, q.y, q.z - x0 * s1 + z0 * c1];
      return <group key={'bk' + j} position={at0 as any} rotation={[0, q.ry, 0]}>
        {nm !== 'vase' && <mesh position={[0.05, 0.012, 0.08]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.34 * sm(s / 0.3), 0.24 * sm(s / 0.3), 1]}><circleGeometry args={[1, 18]} /><meshStandardMaterial color="#4a3020" transparent opacity={0.45} roughness={0.3} /></mesh>}
        {Array.from({length: nm === 'vase' ? 18 : 11}, (_, i) => { const a = rnd(i + 11 * j) * Math.PI * 2, v = 0.5 + 1.5 * rnd(i * 3 + 2), vy = 1.2 + 2 * rnd(i * 5 + 1), T1 = (2 * vy) / 9.8, T2 = T1 * 0.45, r = v * (Math.min(s, T1) + 0.45 * Math.min(Math.max(0, s - T1), T2)), y = s < T1 ? vy * s - 4.9 * s * s : s < T1 + T2 ? (vy * 0.45) * (s - T1) - 4.9 * (s - T1) ** 2 : 0, f = Math.min(1, s / (T1 + T2)), z1 = 0.045 + 0.055 * rnd(i * 7);
          return <mesh key={i} position={[Math.sin(a) * r, 0.018 + Math.max(0, y), Math.cos(a) * r + 0.25 * f]} rotation={[-Math.PI / 2 + 7 * (1 - f) * (rnd(i) - 0.3), 9 * (1 - f) * rnd(i + 5), a]} castShadow><circleGeometry args={[z1, 3 + (i % 3)]} /><meshStandardMaterial color={i % 4 === 0 ? tone(col, 0.7) : i % 5 === 0 ? '#e3c79a' : col} side={THREE.DoubleSide} roughness={0.8} /></mesh>; })}
      </group>; })}
    {P.flatMap((p, i) => (p.act.do?.endsWith('.a') ? MO[p.act.do]?.hits ?? [] : []).map((h0, j) => { const h = Array.isArray(h0) ? h0[0] : h0, c = Array.isArray(h0) ? [h0[1] * k, (h0[2] - (low < 1 ? SQ * 0.75 : 0)) * k, h0[3] * k] : [0, meetY(low < 1), 0], s = (t - p.t0 - (p.act._step ?? 0)) * (p.act.speed ?? 1) - h + 0.05, on = s >= 0 && s < 0.2 && t < p.t0 + p.secs; return on ? <group key={`${i}-${j}`} position={c as any} scale={0.5 + s * 5}>
      {[0, Math.PI / 2].map((ry) => <mesh key={ry} geometry={star} rotation={[0, ry, s * 3]}><meshBasicMaterial color={MO[p.act.do!].blade ? '#ffe28a' : '#ffffff'} transparent opacity={1 - s / 0.2} toneMapped={false} /></mesh>)}
    </group> : null; }))}
  </group>;
};

const SKY: Record<string, {top: string; hor: string; warm: string; ground: string; sun: string; fog: string; dir: number[]; power: number; amb: number}> = {
  dawn: {top: '#4f7fb5', hor: '#f0cfa4', warm: '#ffe0a0', ground: '#b99a70', sun: '#fff0d0', fog: '#e6c9a2', dir: [0.7, 0.75, 0.5], power: 2.6, amb: 0.5},
  dusk: {top: '#2b3050', hor: '#c9785a', warm: '#ff9a55', ground: '#8f6a4c', sun: '#ffc08a', fog: '#a96a56', dir: [-0.8, 0.5, 0.45], power: 2.8, amb: 0.42},
  bright: {top: '#2f8fe6', hor: '#8fd0f5', warm: '#fff6d8', ground: '#e3b56e', sun: '#fff8e6', fog: '#b9e2f5', dir: [0.35, 0.8, 0.8], power: 2.7, amb: 0.95},
  grim: {top: '#39404f', hor: '#a78d80', warm: '#d99a70', ground: '#85715e', sun: '#ffdcb8', fog: '#94857e', dir: [-0.7, 0.55, 0.5], power: 2.1, amb: 0.5},
  hall: {top: '#2a1a1a', hor: '#3a2420', warm: '#5a3a2a', ground: '#8a6248', sun: '#ffe2bc', fog: '#6a4436', dir: [0.4, 1, 0.8], power: 2.1, amb: 0.62},
  room: {top: '#3a2a22', hor: '#4a362a', warm: '#6a4a36', ground: '#a07c58', sun: '#fff0d2', fog: '#8a6a50', dir: [-0.6, 1, 0.75], power: 2.3, amb: 0.78},
  tent: {top: '#3a2a22', hor: '#4a362a', warm: '#6a4a36', ground: '#a07c58', sun: '#ffe0b0', fog: '#80604a', dir: [0.5, 1, 0.8], power: 1.9, amb: 0.7},
  day: {top: '#5f9bd8', hor: '#dfeaf2', warm: '#ffffff', ground: '#c2a878', sun: '#ffffff', fog: '#dfe6ea', dir: [0.4, 1, 0.45], power: 2.4, amb: 0.6},
  night: {top: '#0d1428', hor: '#2c3a5c', warm: '#4a5a86', ground: '#54585f', sun: '#a9bfee', fog: '#1d2740', dir: [-0.5, 0.9, 0.5], power: 1.25, amb: 0.3},
};

/** things that fall from the sky, lanterns, confetti */
const Merry: React.FC<{P: any; t: number; R: number}> = ({P, t, R}) => {
  const G = useMemo(() => {
    const ball = (r: number) => new THREE.SphereGeometry(r, 12, 8), cone = (r: number, h: number) => new THREE.ConeGeometry(r, h, 6), cy = (r0: number, r1: number, h: number) => new THREE.CylinderGeometry(r0, r1, h, 10);
    return {
      fish: propGeometry([[ball(0.2), '#7fb6d8', [0, 0, 0], undefined, [1.9, 0.95, 0.6]], [ball(0.17), '#eaf5fb', [0.02, -0.05, 0], undefined, [1.8, 0.8, 0.62]], [cone(0.17, 0.26), '#4f8fbd', [-0.46, 0, 0], [0, 0, -Math.PI / 2], [1, 1, 0.35]], [cone(0.1, 0.18), '#4f8fbd', [-0.03, 0.2, 0], [0, 0, 0.5], [1, 1, 0.3]], [ball(0.04), '#ffffff', [0.25, 0.05, 0.085]], [ball(0.022), '#1c1a20', [0.27, 0.05, 0.115]], [ball(0.04), '#ffffff', [0.25, 0.05, -0.085]], [ball(0.022), '#1c1a20', [0.27, 0.05, -0.115]]]),
      drumstick: propGeometry([[ball(0.16), '#c9762f', [0, 0.1, 0], undefined, [1, 1.25, 0.95]], [cy(0.03, 0.04, 0.28), '#fbf3e2', [0, -0.16, 0]], [ball(0.045), '#fbf3e2', [-0.03, -0.31, 0]], [ball(0.045), '#fbf3e2', [0.03, -0.31, 0]]]),
      peel: propGeometry([0, 1, 2, 3].map((i) => [cone(0.075, 0.34), i % 2 ? '#f7d23e' : '#ffe06a', [Math.sin(i * 1.57) * 0.13, 0.05, Math.cos(i * 1.57) * 0.13], [Math.cos(i * 1.57) * 1.25, 0, -Math.sin(i * 1.57) * 1.25], [1, 1, 0.5]] as Prt)),
      helmet: propGeometry([[new THREE.SphereGeometry(0.24, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), '#4a4650', [0, 0.06, 0]], [new THREE.CylinderGeometry(0.262, 0.27, 0.055, 20), '#b0863e', [0, 0.045, 0]], [cone(0.045, 0.2), '#a03a30', [0, 0.38, 0]]]),
      lamp: propGeometry([[ball(0.42), '#e5322b', [0, 0, 0], undefined, [1, 0.82, 1]], [cy(0.2, 0.2, 0.1), '#f2b632', [0, 0.35, 0]], [cy(0.2, 0.2, 0.1), '#f2b632', [0, -0.35, 0]], [cy(0.05, 0.09, 0.42), '#f2b632', [0, -0.6, 0]], [cy(0.012, 0.012, 0.35), '#5a3a22', [0, 0.55, 0]]]),
      pole: propGeometry([[cy(0.08, 0.1, 5.4), '#b23a2c', [0, 2.7, 0]], [ball(0.16), '#f2b632', [0, 5.45, 0]]]),
      bit: new THREE.PlaneGeometry(0.13, 0.2),
    };
  }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.75}), []);
  const room = P._place?.room as number[] | undefined;
  const lamps = useMemo(() => { const L: number[][] = [], Q: number[][] = [];
    if (room) { // indoors: two strings under the ceiling, in front of the back wall, no poles
      const [rw, rd, rh] = room, w = (rw - 1) / 4, k0 = rh < 4 ? 0.55 : 0.85;
      for (const z of [-rd * 0.6 + 0.7, -rd * 0.6 + 2.4]) for (let k = -2; k < 2; k++) for (let j = 1; j < 5; j++) L.push([(k + j / 5) * w, rh - 0.25 - 0.35 * k0 - Math.sin((j / 5) * Math.PI) * 0.35, z, k0]);
      return {L, Q};
    }
    const w = R * 0.62 + 2; for (const z of [-R - 1.5, -R - 5]) { for (let k = -2; k <= 2; k++) Q.push([k * w, z]); for (let k = -2; k < 2; k++) for (let j = 1; j < 6; j++) L.push([(k + j / 6) * w, 5.1 - Math.sin((j / 6) * Math.PI) * 0.9, z]); } return {L, Q}; }, [R, room?.[0], room?.[1], room?.[2]]);
  const s0 = P.confetti, cols = ['#e5322b', '#f7c531', '#ffffff', '#3f9be8', '#5bbf6a', '#ff8fa3'];
  return <>
    {(P.drops ?? []).map((d: any, i: number) => {
      const land = d.y ?? 0.1, fall = 0.7, s = t - (d.at ?? 1); if (s < -fall) return null;
      let x = d.x ?? 0, y = land, z = d.z ?? 0, spin = 0;
      if (s < 0) { const u = (s + fall) / fall; y = land + (1 - u * u) * 7; spin = s * 5; }
      else if (d.to) { const u = Math.min(1, s / 0.75); x += (d.to[0] - x) * u; z += (d.to[1] - z) * u; y = land * (1 - u) + 0.14 * u + Math.sin(u * Math.PI) * 0.9; spin = u * Math.PI * 4; if (u >= 1 && d.kind === 'fish') { const h = Math.abs(Math.sin((s - 0.75) * 7)) * Math.exp(-(s - 0.75) * 0.5); y += h * 0.22; spin += h * 0.5; } }
      return <mesh key={i} geometry={(G as any)[d.kind ?? 'fish'] ?? G.fish} material={mat} position={[x, y, z]} rotation={[0, 0.25, spin]} scale={d.s ?? 1.3} castShadow />;
    })}
    {P.decor === 'lanterns' && lamps.Q.map(([x, z], i) => <mesh key={'q' + i} geometry={G.pole} material={mat} position={[x, 0, z]} castShadow />)}
    {P.decor === 'lanterns' && lamps.L.map(([x, y, z, k], i) => <mesh key={'l' + i} geometry={G.lamp} material={mat} position={[x, y, z]} scale={k ?? 1} rotation={[0, 0, Math.sin(t * 1.8 + i) * 0.1]} />)}
    {s0 != null && t > s0 && Array.from({length: 150}, (_, i) => { const v = 1.1 + rnd(i) * 0.9, y = 7.5 + rnd(i + 9) * 5 - v * (t - s0); const yy = y < 0 && t - s0 > 7 ? ((y % 8) + 8) % 8 : y; return yy < 0.02 ? null : <mesh key={'c' + i} geometry={G.bit} position={[(rnd(i + 3) - 0.5) * R * 2.6 + Math.sin(t * 2 + i) * 0.3, yy, (rnd(i + 5) - 0.7) * R * 1.6]} rotation={[t * 3 + i, t * 2 + i * 2, i]}><meshStandardMaterial color={cols[i % 6]} side={THREE.DoubleSide} roughness={0.6} /></mesh>; })}
  </>;
};

export const ArmyScene: React.FC<SceneProps> = ({f, dur, params}) => {
  const P = params || {};
  const {width, height, fps} = useVideoConfig();
  const way = {...(P._tone && {_tone: P._tone}), ...(P._big && {_big: true})};
  const leaders: any[] = (P.leaders ?? []).map((L: any) => ({...way, spears: false, shields: false, ...L, n: 1}));
  const armies: any[] = [...(P.armies?.length ? P.armies : [P]).filter((A: any) => A.n !== 0).map((A: any) => ({...A, ...way})), ...leaders].map((A, k) => (P._probe ? {...A, _k: k} : A));
  const place = P._place;
  // indoors the place keeps its own light, a tone only makes it stronger or weaker
  const S0 = SKY[P.sky ?? ((!place?.room && P._tone?.sky) || place?.sky3)] ?? SKY.dawn, dim = place?.room ? {grim: 0.72, bright: 1.18}[P._tone?.sky as string] ?? 1 : 1, t = f / fps, wetAt = P.rain ? (P.rain === true ? -9 : P.rain.at ?? 0) : null, wet = wetAt === null ? 0 : clamp01((t - wetAt) / 1.2) * (1 - (P.rain?.dark ?? 0.62)),
    grey = (c: string) => wet ? '#' + new THREE.Color(c).lerp(new THREE.Color('#59616c'), Math.min(1, wet * 1.9)).getHexString() : c, S = dim === 1 && !wet ? S0 : {...S0, power: S0.power * dim * (1 - wet), amb: S0.amb * dim * (1 - wet * 0.35), top: grey(S0.top), hor: grey(S0.hor), warm: grey(S0.warm), fog: grey(S0.fog)};
  const u = f / Math.max(1, dur - 1), sh = useDraft() ? 1024 : 2048;
  // how wide the widest formation is: the cameras stand back accordingly
  const R = useMemo(() => { let r = 6; for (const A of armies) for (const p of planOf(A)) for (const s of p.slots) r = Math.max(r, Math.hypot(s.x + (A.x ?? 0), s.z + (A.z ?? 0))); return r; }, [JSON.stringify(armies)]);
  const CAMS: Record<string, CamKey[]> = {
    front: [{t: 0, pos: [R * 0.25, 1.7, R * 1.55], look: [0, 1.4, 0], fov: 38}, {t: 1, pos: [-R * 0.2, 2.6, R * 1.25], look: [0, 1.2, 0], fov: 38}],
    drill: [{t: 0, pos: [R * 1.25, 1.6, R * 0.95], look: [0, 1.1, R * 0.15], fov: 32}, {t: 1, pos: [R * 0.75, 2.4, R * 1.35], look: [-R * 0.1, 1.0, 0], fov: 32}],
    reveal: [{t: 0, pos: [0, 3, R * 1.5], look: [0, 1.2, 0], fov: 42}, {t: 0.45, pos: [0, R * 1.5, R * 1.75], look: [0, 0, R * 0.1], fov: 44}, {t: 1, pos: [0, R * 2.85, R * 0.35], look: [0, 0, 0], fov: 46}],
    top: [{t: 0, pos: [0, R * 2.95, R * 0.3], look: [0, 0, 0], fov: 46}, {t: 1, pos: [0, R * 2.8, R * 0.3], look: [0, 0, 0], fov: 46}],
    orbit: [{t: 0, pos: [R * 0.7, R * 0.4, R * 1.1], look: [0, 0, 0], fov: 42}, {t: 1, pos: [-R * 0.7, R * 0.95, R * 1.3], look: [0, 0, 0], fov: 42}],
  };
  const RA = useMemo(() => { let r = 6; for (const A of armies) for (const p of planOf(A)) for (const s of p.slots) r = Math.max(r, Math.abs(s.x + (A.x ?? 0)), Math.abs(s.z + (A.z ?? 0))); return r; }, [JSON.stringify(armies)]);
  // where people stand when an act begins (the room holds them all), and the room itself
  const plans = useMemo(() => armies.map((A) => planOf(A)), [JSON.stringify(armies)]);
  const e = useMemo(() => { const o: Ext = {x: 0, z0: 0, z1: 0}; armies.forEach((A, k) => { const a = ((A.turn ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); for (const q of plans[k][0].slots) { const x = (A.x ?? 0) + q.x * c + q.z * s, z = (A.z ?? 0) - q.x * s + q.z * c; o.x = Math.max(o.x, Math.abs(x)); o.z0 = Math.min(o.z0, z); o.z1 = Math.max(o.z1, z); } }); return o; }, [plans]);
  const room = useMemo(() => roomOf(place, e), [place, e]), keys: CamKey[] = P.cams ?? CAMS[P.view] ?? CAMS.front;
  const lift = (A: any, k: number) => { if (!room?.dais || plans[k][0].slots.length > 1) return 0; const q = where(plans[k], 0, t), b = plans[k][q.k].act._base ?? [0, 0], u = LEG * bigOf(A, 0), a = ((A.turn ?? 0) * Math.PI) / 180, x = q.x + b[0] * u, z = q.z + b[1] * u; return floorAt(room, (A.x ?? 0) + x * Math.cos(a) + z * Math.sin(a), (A.z ?? 0) - x * Math.sin(a) + z * Math.cos(a)); };
  const earth = useEarthTex((P._tone?.sky ? null : place?.ground3) ?? S.ground, false, 5, [150, 150]);
  const {isRendering} = useRemotionEnvironment(), box = R * 1.35;
  const far = useMemo(() => {
    const n = plans.map((p) => p[0].slots.length);
    if (isRendering || n.reduce((a, b) => a + b, 0) < 100) return [];
    return armies.map((A, k) => n[k] >= 12 && !A.mount && Math.min(...plans[k].flatMap((p) => p.slots.map((s) => { const a = ((A.turn ?? 0) * Math.PI) / 180, x = (A.x ?? 0) + s.x * Math.cos(a) + s.z * Math.sin(a), z = (A.z ?? 0) - s.x * Math.sin(a) + s.z * Math.cos(a);
      return Math.min(...keys.map((q) => Math.hypot(q.pos[0] - x, q.pos[1] - 1, q.pos[2] - z))); }))) > 8);
  }, [plans, keys, isRendering]);
  return (
    <AbsoluteFill style={{background: S.fog}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 42, near: 0.1, far: 900}} gl={{antialias: true}} shadows={!P.light}>
        <fog attach="fog" args={[S.fog, R * 3, R * 12]} />
        <SkyDome top={S.top} horizon={S.hor} warm={S.warm} warmDir={S.dir} />
        <Rig cam={P._cam} sf={f} sd={dur} keys={keys} t={u} f={f} shake={[P.shake ?? []].flat().reduce((a: number, q: number) => a + (t >= q && t < q + 1.2 ? 0.22 * Math.exp(-3.2 * (t - q)) : 0), 0)} />
        <ambientLight intensity={S.amb} />
        <hemisphereLight args={['#dfe8ff', S.ground, P.sky === 'night' ? 0.3 : 0.7]} />
        <directionalLight position={[S.dir[0] * box * 2, S.dir[1] * box * 2, S.dir[2] * box * 2]} intensity={S.power} color={S.sun} castShadow shadow-mapSize={[sh, sh]} shadow-bias={-0.0006} shadow-normalBias={0.03}
          shadow-camera-left={-box} shadow-camera-right={box} shadow-camera-top={box} shadow-camera-bottom={-box} shadow-camera-near={0.5} shadow-camera-far={box * 6} />
        {!room && <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[Math.max(380, R * 10), 48]} /><meshStandardMaterial map={earth} roughness={1} /></mesh>}
        {place?.three?.length > 0 && <Place3d kinds={place.three} R={RA} f={f} flag={P.flag ?? leaders[0]?._costume?.robe ?? P.color ?? '#8e2b2b'} haze={S.hor} e={e} room={room} colors={place.colors} open={!!room && keys.some((q) => (q.pos?.[1] ?? 0) > room.h - 0.1)} />}
        <Merry P={P} t={t} R={RA} />
        {(P.flags ?? []).map((b: any, i: number) => <Banner key={'b' + i} b={b} t={t} seed={i} />)}
        {wetAt !== null && t > wetAt && <Wet t={t} at={wetAt} R={Math.min(R, 14)} />}
        {(P.arrows ?? []).map((a: any, i: number) => <Rain key={'a' + i} a={a} t={t} seed={i * 131} near={(s) => armies.flatMap((A, k) => { const q = ((A.turn ?? 0) * Math.PI) / 180, c = Math.cos(q), s1 = Math.sin(q); return plans[k][0].slots.map((_, j) => { const w = where(plans[k], j, s); return [(A.x ?? 0) + w.x * c + w.z * s1, (A.z ?? 0) - w.x * s1 + w.z * c]; }); })} />)}
        {P.things?.length > 0 && <Items L={P.things} t={t} />}
        {P.ruin && <Ruin r={P.ruin} t={t} f={f} />}
        {P.dust > 0 && <Particles f={f} n={Math.round(420 * P.dust)} box={[-R * 1.1, 0, -R * 1.1, R * 1.1, 1.7, R * 1.1]} vel={[0.03, 0.012, 0.02]} color="#cbb391" size={2.2} opacity={0.3} seed={77} />}
        {armies.map((A, i) => (A.card ? <CardOf key={i} c={A.card} x={A.x ?? 0} z={A.z ?? 0} t={t}><Army A={A} t={t} y={(A.y ?? 0) + lift(A, i)} /></CardOf> : <Army key={i} A={far[i] ? {...A, _far: true} : A} t={t} y={(A.y ?? 0) + lift(A, i)} />))}
        {armies.map((A, i) => (A.n === 1 && A.acts?.some((a: any) => MO[a.do]?.seat || MO[a.do]?.hits || MO[a.do]?.blade || MO[a.do]?.drop || MO[a.arms]?.drop || A.on || a.steps || worksAt(a) || propOf(a) === 'feast') ? <Things key={'t' + i} A={A} t={t} y={(A.y ?? 0) + lift(A, i)} /> : null))}
        {P._probe && <Probe t={t} />}
        <Particles f={f} n={260} box={[-R * 1.3, 0, -R * 1.3, R * 1.3, 2.4, R * 1.3]} vel={[0.02, 0.003, 0.004]} color={S.fog} size={0.35} opacity={0.22} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
