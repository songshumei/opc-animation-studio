/**
 * 3D 场景公共组件：随机数、镜头关键帧、发光贴片、程序纹理、纸艺低多边形人物（单个 / 成千上万的实例）。
 * 所有动画都只由帧号决定，渲染结果可复现。
 */
import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import {Easing} from 'remotion';
import * as THREE from 'three';
import {useLoader, useThree} from '@react-three/fiber';
import {staticFile, useBufferState, useCurrentFrame, useRemotionEnvironment, useVideoConfig} from 'remotion';
import {StageExtras, stageAnchors} from './stage';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {ThreeCanvas as RThreeCanvas} from '@remotion/three';
import {useDraft} from '../theme';

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
/**
 * params.range = [a, b]: play only part a..b (0~1) of the scene's full 10-second timeline, stretched over this shot.
 * Lets one 3D scene be split across several shots (e.g. lock falls in one, box opens in the next).
 * Returns the frame/duration on the full timeline.
 */
export function useRange(f: number, dur: number, params: any, full = 300) {
  // hold = 2: the scene's animation finishes 2 s before the shot ends and the last picture stays (停住 2 秒)
  const {fps} = useVideoConfig();
  if (params?.hold) {
    const d = Math.max(2, dur - Math.round(params.hold * fps));
    f = Math.min(f, d - 1);
    dur = d;
  }
  const r = params?.range;
  if (!r) return {f, dur};
  const t = Math.min(1, f / Math.max(1, dur - 1));
  return {f: (r[0] + t * (r[1] - r[0])) * (full - 1), dur: full};
}

/** Canvas pixel ratio = the render scale (Remotion sets devicePixelRatio), so --preview really draws fewer pixels. */
export const dpr = () => (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp3 = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const ease = Easing.bezier(0.45, 0, 0.25, 1);

/* ---------------- camera ---------------- */

/** [time 0~1, position, look-at, fov, roll(rad), easing('in' accelerates)] */
export type CamKey = {t: number; pos: number[]; look: number[]; fov?: number; roll?: number; up?: number[]; acc?: boolean};

export function camAt(keys: CamKey[], t: number) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const raw = clamp01((t - a.t) / Math.max(1e-6, b.t - a.t));
  const k = b.acc ? Math.pow(raw, 2.2) : ease(raw);
  const up = lerp3(a.up ?? [0, 1, 0], b.up ?? [0, 1, 0], ease(raw));
  return {
    pos: lerp3(a.pos, b.pos, k),
    look: lerp3(a.look, b.look, ease(raw)),
    fov: (a.fov ?? 45) + ((b.fov ?? 45) - (a.fov ?? 45)) * k,
    roll: (a.roll ?? 0) + ((b.roll ?? 0) - (a.roll ?? 0)) * ease(raw),
    up,
  };
}

/* ---------------- 运镜 by name (2026-12-21) ----------------
 * A shot's [camera] moves = ["全景", "环绕→中@0.2", ...] reach a 3D scene as params._cam (written by
 * pipeline/camera_moves.py from library/camera.toml: combos expanded, defaults filled in):
 *   {steps: [{move, kind, to?, size?, at, end, ease?, r?}], anchors?: {name: [x, y, z, h?]}, shakeAt?}
 * A scene passes its own anchors / ground / bounds to Rig; the shot's [camera] anchors add to them.
 * The camera is held as  subject S (the point looked at), distance d, azimuth az, elevation el, fov and roll.
 * It starts from the scene's own camera at the start of the shot, so every 3D scene takes named moves without
 * changes; a scene (or the shot: [camera] anchors) can name points to aim at (a person: [x, y, z, height]).
 * Without anchors the targets are 中 (where the scene's camera looks) and 左 右 上 下 around it.
 * Steps on the framing track run one after another; 倾斜 / 回正 are on their own track; 震 shakes at shakeAt. */
export type CamStep = {move: string; kind?: string; to?: string | number[]; size?: string; at: number; end: number; ease?: string; r?: number};
export type CamPlan = {steps: CamStep[]; anchors?: Record<string, number[]>; shakeAt?: number; ground?: number; box?: number[]};
type CamState = {S: number[]; d: number; az: number; el: number; fov: number; roll: number};

const EASE3: Record<string, (t: number) => number> = {
  smooth: ease, linear: (t) => t, in: Easing.in(Easing.cubic), out: Easing.out(Easing.cubic),
  snap: Easing.out(Easing.exp), whip: Easing.inOut(Easing.exp),
};
// distance for a size, as a share of the scene's own opening distance (when the target has no height)
const SIZE_REL: Record<string, number> = {大远景: 3.2, 远景: 1.8, 全景: 1, 中景: 0.55, 近景: 0.33, 特写: 0.18, 微距: 0.08};
// picture height / figure height (when the target is a person with a height), and how far up the figure to aim
const SIZE_H: Record<string, number> = {大远景: 14, 远景: 5, 全景: 1.5, 中景: 2.4, 近景: 1.3, 特写: 0.7, 微距: 0.35};
const FOCUS_H: Record<string, number> = {全景: 0.5, 中景: 0.55, 近景: 0.72, 特写: 0.85, 微距: 0.85};
const TIGHTER3 = ['大远景', '远景', '全景', '中景', '近景', '特写'];
const rad = (deg: number) => (deg * Math.PI) / 180;

const camPos = (c: CamState) => [
  c.S[0] + c.d * Math.cos(c.el) * Math.sin(c.az),
  c.S[1] + c.d * Math.sin(c.el),
  c.S[2] + c.d * Math.cos(c.el) * Math.cos(c.az),
];
const fromPos = (pos: number[], S: number[], fov: number, roll: number): CamState => {
  const v = [pos[0] - S[0], pos[1] - S[1], pos[2] - S[2]];
  const d = Math.max(1e-3, Math.hypot(v[0], v[1], v[2]));
  return {S, d, az: Math.atan2(v[0], v[2]), el: Math.asin(Math.max(-1, Math.min(1, v[1] / d))), fov, roll};
};
const lerpState = (a: CamState, b: CamState, k: number): CamState => {
  let daz = b.az - a.az;   // the short way round, except an orbit that asks for more
  if (Math.abs(daz) > Math.PI && !(b as any)._long) daz -= Math.sign(daz) * 2 * Math.PI;
  return {S: lerp3(a.S, b.S, k), d: a.d * Math.pow(b.d / a.d, k), az: a.az + daz * k, el: a.el + (b.el - a.el) * k,
    fov: a.fov + (b.fov - a.fov) * k, roll: a.roll + (b.roll - a.roll) * k};
};

function planner(plan: CamPlan, base: CamKey[]) {
  const b0 = camAt(base, 0);
  const s0 = fromPos(b0.pos, b0.look, b0.fov, 0);
  const D0 = s0.d;
  const anchors = plan.anchors ?? {};
  const right = [Math.cos(s0.az), 0, -Math.sin(s0.az)];
  const spot = (name: string): number[] | undefined => {
    if (anchors[name]) return anchors[name];
    const o = D0 * 0.35, L = b0.look;
    if (name === '中') return L;
    if (name === '左') return [L[0] - right[0] * o, L[1], L[2] - right[2] * o];
    if (name === '右') return [L[0] + right[0] * o, L[1], L[2] + right[2] * o];
    if (name === '上') return [L[0], L[1] + o * 0.6, L[2]];
    if (name === '下') return [L[0], L[1] - o * 0.6, L[2]];
    return undefined;
  };
  const target = (to: CamStep['to']) => (Array.isArray(to) ? to : to ? spot(to) : undefined);
  const ground = plan.ground ?? anchors.ground?.[1];
  // a framing: how far, and where to aim, for a size on a target
  const frame = (c: CamState, size: string, tg?: number[]): CamState => {
    if (size === '装下') {   // fit a box [x0, y0, z0, x1, y1, z1] (the target, else the scene's 「全部」 anchor) into the picture
      const bx = tg && tg.length === 6 ? tg : anchors['全部']?.length === 6 ? anchors['全部'] : undefined;
      if (!bx) return {...c, S: tg ? tg.slice(0, 3) : c.S, d: D0};
      const S = [(bx[0] + bx[3]) / 2, (bx[1] + bx[4]) / 2, (bx[2] + bx[5]) / 2];
      const r = Math.hypot(bx[3] - bx[0], bx[4] - bx[1], bx[5] - bx[2]) / 2;
      const v = rad(c.fov), h = 2 * Math.atan(Math.tan(v / 2) * (16 / 9));
      return {...c, S, d: (r * 1.08) / Math.sin(Math.min(v, h) / 2)};
    }
    let S = c.S, d = c.d;
    if (tg && tg.length > 3 && SIZE_H[size]) {
      const h = tg[3];
      S = [tg[0], tg[1] + h * (FOCUS_H[size] ?? 0.5), tg[2]];
      d = (h * SIZE_H[size]) / (2 * Math.tan(rad(c.fov) / 2));
    } else {
      if (tg) S = tg.slice(0, 3);
      if (SIZE_REL[size]) d = D0 * SIZE_REL[size];
    }
    return {...c, S, d};
  };
  const sizeOf = (d: number) => TIGHTER3.reduce((best, n) => (Math.abs(Math.log(d / (D0 * SIZE_REL[n]))) < Math.abs(Math.log(d / (D0 * SIZE_REL[best]))) ? n : best), '全景');
  const keepUp = (c: CamState): CamState => {   // never below the ground (when the scene / shot says where it is)
    if (ground === undefined) return c;
    const minY = ground + D0 * 0.02;
    const y = c.S[1] + c.d * Math.sin(c.el);
    return y >= minY ? c : {...c, el: Math.asin(Math.max(-1, Math.min(1, (minY - c.S[1]) / c.d)))};
  };

  // what a step does to the camera (its end state); null = nothing on this track
  const apply = (c: CamState, s: CamStep): CamState | null => {
    const raw = target(s.to);
    const isFit = s.move === '装下' || s.size === '装下';   // a box [x0, y0, z0, x1, y1, z1]: only 「装下」 uses it whole
    const tg = raw && raw.length === 6 && !isFit ? [(raw[0] + raw[3]) / 2, (raw[1] + raw[4]) / 2, (raw[2] + raw[5]) / 2] : raw;
    const m = s.move;
    if (s.kind === 'framing') return frame(c, m, tg);
    switch (m) {
      case '平视': return keepUp({...c, el: 0.04});
      case '仰拍': return keepUp({...c, S: [c.S[0], c.S[1] + c.d * 0.06, c.S[2]], el: -0.12});   // camera low, the subject stays in the picture
      case '俯拍': return {...c, el: 0.75};
      case '顶拍': return {...c, el: 1.45};
      case '推': case '快推': return frame(c, s.size ?? TIGHTER3[Math.min(TIGHTER3.length - 1, TIGHTER3.indexOf(sizeOf(c.d)) + 1)], tg);
      case '拉': case '快拉': return frame(c, s.size ?? '全景', tg);
      case '移': case '跟': {   // truck: the camera and what it looks at slide together
        if (!tg) return c;
        const S = tg.length > 3 ? [tg[0], tg[1] + tg[3] * 0.5, tg[2]] : tg.slice(0, 3);
        return {...c, S};
      }
      case '摇': case '甩': {   // pan: the camera stays, it turns to the target
        if (!tg) return c;
        const S = tg.length > 3 ? [tg[0], tg[1] + tg[3] * 0.5, tg[2]] : tg.slice(0, 3);
        return fromPos(camPos(c), S, c.fov, c.roll);
      }
      // 升 / 降 = the camera and what it looks at rise (sink) together, tilting a little: a crane, not a tilt
      case '升': return {...c, el: Math.min(1.3, c.el + 0.12), S: [c.S[0], c.S[1] + Math.max(c.d * 0.35, D0 * 0.2), c.S[2]]};
      case '降': return keepUp({...c, el: Math.max(0.02, c.el - 0.12), S: [c.S[0], ground === undefined ? c.S[1] - Math.max(c.d * 0.35, D0 * 0.2) : Math.max(ground + D0 * 0.02, c.S[1] - Math.max(c.d * 0.35, D0 * 0.2)), c.S[2]]});
      case '呼吸': return {...c, d: c.d * 0.96, az: c.az + 0.035};
      case '定': return c;
      case '环绕': {
        const r = {...c, az: c.az + rad(s.r ?? 120)};
        (r as any)._long = true;
        return r;
      }
      case '摇臂': return {...c, el: Math.min(1.2, c.el + 0.6), az: c.az + 0.5, d: c.d * 1.5};
      case '航拍': {   // fly forward, high, over the subject and beyond
        const f = [-Math.sin(c.az), 0, -Math.cos(c.az)];
        return {...c, S: [c.S[0] + f[0] * c.d, c.S[1], c.S[2] + f[2] * c.d], el: Math.max(c.el, 0.55)};
      }
      case '第一人称': {   // the camera where the target's eyes are, looking on along the view
        const p = tg ? (tg.length > 3 ? [tg[0], tg[1] + tg[3] * 0.92, tg[2]] : tg) : c.S;
        const f = [-Math.sin(c.az), 0, -Math.cos(c.az)];
        return {...c, S: [p[0] + f[0] * D0, p[1], p[2] + f[2] * D0], d: D0, el: 0};
      }
      case '希区柯克': {   // dolly out while zooming in: the subject keeps its size, the world stretches
        const d = c.d * 2.2;
        return {...c, d, fov: (2 * Math.atan((Math.tan(rad(c.fov) / 2) * c.d) / d) * 180) / Math.PI};
      }
      default: return null;
    }
  };

  const steps = [...(plan.steps ?? [])].sort((a, b) => a.at - b.at);
  const tilt = steps.filter((s) => s.move === '倾斜' || s.move === '回正');
  const main = steps.filter((s) => !tilt.includes(s));
  // the framing track, laid end to end: [from, to, state before, state after, ease]
  const segs: {a: number; b: number; s0: CamState; s1: CamState; e: string; m: string}[] = [];
  let cur = s0, tEnd = 0;
  for (const st of main) {
    const nx = apply(cur, st);
    if (!nx) continue;
    const a = Math.max(tEnd, st.at), b = st.kind === 'framing' || ['平视', '仰拍', '俯拍', '顶拍'].includes(st.move) && st.end <= st.at
      ? a : Math.max(a, st.end);
    segs.push({a, b, s0: cur, s1: nx, e: st.ease ?? 'smooth', m: st.move});
    cur = nx;
    tEnd = b;
  }
  return (t: number) => {
    let c = s0;
    for (const g of segs) {
      if (t < g.a) break;
      if (t >= g.b) { c = g.s1; continue; }
      c = lerpState(g.s0, g.s1, (EASE3[g.e] ?? ease)((t - g.a) / Math.max(1e-6, g.b - g.a)));
      if (g.m === '第一人称') c = {...c, el: c.el + Math.sin(t * 40) * 0.004};   // handheld
      break;
    }
    let roll = 0;
    for (const s of tilt) {
      const to = s.move === '倾斜' ? -rad(s.r ?? 8) : 0;
      if (t < s.at) break;
      const k = t >= s.end ? 1 : (EASE3[s.ease ?? 'smooth'] ?? ease)((t - s.at) / Math.max(1e-6, s.end - s.at));
      roll = roll + (to - roll) * k;
    }
    return {...c, roll, D0};
  };
}

/** The camera. keys = the scene's own flight; cam = named moves from the shot (params._cam), timed by the shot's own
 * frame sf of sd (not the scene's timeline, which params.range may stretch). */
/** bounds = [minX, minY, minZ, maxX, maxY, maxZ]: where a named move may take the camera (inside a hall: not through
 * the walls or the roof). The shot can override it with [camera] box. */
export const Rig: React.FC<{keys: CamKey[]; t: number; shake?: number; f?: number; cam?: CamPlan; sf?: number; sd?: number; bounds?: number[]; anchors?: Record<string, number[]>; ground?: number}> = ({keys, t, shake = 0, f = 0, cam, sf, sd, bounds, anchors, ground}) => {
  const {camera} = useThree();
  const {fps} = useVideoConfig();
  // the scene names its own points (anchors) and ground; the shot can add or override them
  stageAnchors.current = {...anchors, ...cam?.anchors};   // walks and ground marks can use the names too
  const plan = useMemo(() => (cam?.steps?.length ? planner({...cam, anchors: {...anchors, ...cam.anchors}, ground: cam.ground ?? ground}, keys) : null),
    [cam, keys, JSON.stringify(anchors), ground]);
  if (plan) {
    const fr = sf ?? f, du = Math.max(2, sd ?? 300);
    const st = plan(Math.min(1, Math.max(0, fr / (du - 1))));
    const box = cam!.box ?? bounds;
    const pos = box ? camPos(st).map((v, i) => Math.min(box[i + 3], Math.max(box[i], v))) : camPos(st);
    let j = 0;
    if (cam!.shakeAt !== undefined) {
      const u = fr - cam!.shakeAt * (du - 1);
      if (u >= 0 && u < fps * 0.5) j = st.D0 * 0.012 * (1 - u / (fps * 0.5));
    }
    camera.position.set(pos[0] + Math.sin(fr * 1.7) * j, pos[1] + Math.sin(fr * 2.3 + 1) * j, pos[2] + Math.sin(fr * 1.3 + 2) * j);
    camera.up.set(0, 1, 0);
    camera.lookAt(st.S[0], st.S[1], st.S[2]);
    if (st.roll) camera.rotateZ(st.roll);
    const pc = camera as THREE.PerspectiveCamera;
    pc.fov = st.fov;
    pc.updateProjectionMatrix();
    return null;
  }
  const c = camAt(keys, t);
  const j = shake ? [Math.sin(f * 1.7) * shake, Math.sin(f * 2.3 + 1) * shake, Math.sin(f * 1.3 + 2) * shake] : [0, 0, 0];
  camera.position.set(c.pos[0] + j[0], c.pos[1] + j[1], c.pos[2] + j[2]);
  camera.up.set(c.up[0], c.up[1], c.up[2]).normalize();
  camera.lookAt(c.look[0], c.look[1], c.look[2]);
  if (c.roll) camera.rotateZ(c.roll);
  const pc = camera as THREE.PerspectiveCamera;
  pc.fov = c.fov;
  pc.updateProjectionMatrix();
  return null;
};

/* ---------------- textures ---------------- */

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, seed = 1, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g, rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

/** Soft radial glow for additive sprites. */
export function useGlowTex() {
  return useMemo(
    () =>
      canvasTex(128, 128, (g) => {
        const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        gr.addColorStop(0, 'rgba(255,255,255,1)');
        gr.addColorStop(0.25, 'rgba(255,255,255,.45)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 128, 128);
      }),
    [],
  );
}

/** Bamboo slip: fibres, nodes, and columns of ink strokes (illegible pseudo-script). */
export function useSlipTex() {
  return useMemo(
    () =>
      canvasTex(64, 256, (g, r) => {
        g.fillStyle = '#c9a36a';
        g.fillRect(0, 0, 64, 256);
        for (let i = 0; i < 40; i++) {
          g.fillStyle = `rgba(${90 + r() * 60},${60 + r() * 40},${30 + r() * 20},${0.08 + r() * 0.12})`;
          g.fillRect(r() * 64, 0, 1 + r() * 2, 256);
        }
        g.fillStyle = 'rgba(60,40,20,.35)';
        g.fillRect(0, 70, 64, 3);
        g.fillRect(0, 190, 64, 3);
        g.fillStyle = 'rgba(25,18,12,.85)';
        for (let y = 12; y < 244; y += 14) {
          if (r() < 0.12) continue;
          const n = 2 + Math.floor(r() * 3);
          for (let k = 0; k < n; k++) g.fillRect(22 + r() * 18, y + r() * 8, 3 + r() * 8, 1.5 + r() * 1.5);
          g.fillRect(30 + r() * 6, y, 1.6, 6 + r() * 5);
        }
      }, 11),
    [],
  );
}

/** Bronze with verdigris and a taotie-like relief pattern. */
export function useBronzeTex() {
  return useMemo(
    () =>
      canvasTex(256, 256, (g, r) => {
        g.fillStyle = '#5d6b4a';
        g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 900; i++) {
          const v = r();
          g.fillStyle = v < 0.5 ? `rgba(70,140,120,${0.15 + r() * 0.35})` : v < 0.8 ? `rgba(40,50,35,${0.2 + r() * 0.3})` : `rgba(180,150,80,${0.2 + r() * 0.3})`;
          g.beginPath();
          g.arc(r() * 256, r() * 256, 1 + r() * 7, 0, 7);
          g.fill();
        }
        // relief: spirals (leiwen) and two big eyes
        g.strokeStyle = 'rgba(25,30,20,.65)';
        g.lineWidth = 3;
        for (let x = 16; x < 256; x += 32)
          for (const y of [16, 240]) {
            g.strokeRect(x - 10, y - 10, 20, 20);
            g.strokeRect(x - 5, y - 5, 10, 10);
          }
        for (const ex of [88, 168]) {
          g.beginPath();
          g.ellipse(ex, 120, 26, 16, 0, 0, 7);
          g.stroke();
          g.beginPath();
          g.arc(ex, 120, 7, 0, 7);
          g.fillStyle = 'rgba(25,30,20,.8)';
          g.fill();
        }
        g.beginPath();
        g.moveTo(128, 70);
        g.lineTo(128, 200);
        g.moveTo(60, 170);
        g.quadraticCurveTo(128, 210, 196, 170);
        g.stroke();
      }, 5),
    [],
  );
}

/** Stone / rammed earth: noise + optional horizontal layers. */
export function useEarthTex(base = '#5a4c40', layers = false, seed = 3, repeat: [number, number] = [1, 1]) {
  return useMemo(
    () =>
      canvasTex(256, 256, (g, r) => {
        g.fillStyle = base;
        g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 2500; i++) {
          const d = r() < 0.5;
          g.fillStyle = d ? `rgba(0,0,0,${r() * 0.18})` : `rgba(255,240,220,${r() * 0.08})`;
          g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3);
        }
        if (layers)
          for (let y = 0; y < 256; y += 16 + Math.floor(r() * 6)) {
            g.fillStyle = `rgba(0,0,0,${0.12 + r() * 0.1})`;
            g.fillRect(0, y, 256, 2);
            g.fillStyle = `rgba(255,230,190,${0.05 + r() * 0.05})`;
            g.fillRect(0, y + 2, 256, 1);
          }
        g.strokeStyle = 'rgba(0,0,0,.35)';
        g.lineWidth = 1.2;
        for (let i = 0; i < 6; i++) {
          let x = r() * 256;
          let y = r() * 256;
          g.beginPath();
          g.moveTo(x, y);
          for (let k = 0; k < 6; k++) {
            x += (r() - 0.5) * 40;
            y += (r() - 0.5) * 40;
            g.lineTo(x, y);
          }
          g.stroke();
        }
      }, seed, repeat),
    [base, layers, seed, repeat[0], repeat[1]],
  );
}

/** Additive glow sprite. */
export const Glow: React.FC<{pos: number[]; size: number; color: string; opacity?: number}> = ({pos, size, color, opacity = 1}) => {
  const tex = useGlowTex();
  return (
    <sprite position={pos as any} scale={[size, size, 1]}>
      <spriteMaterial map={tex} color={color} transparent opacity={opacity} blending={THREE.AdditiveBlending} depthWrite={false} fog={false} />
    </sprite>
  );
};

/* ---------------- papercraft figures ---------------- */

export type FigureLook = {
  robe: string; // outer robe
  inner?: string; // inner robe / trousers
  trim?: string; // collar, belt
  skin?: string;
  head?: 'mian' | 'helmet' | 'cap' | 'hair' | 'straw';
  headColor?: string;
  weapon?: 'spear' | 'ge' | 'none';
  shield?: string;
  lod?: 'low'; // crowds: fewer facets, no small details
  beard?: string; // old men: a long beard (colour)
  mood?: 'plain' | 'fierce' | 'happy' | 'sad'; // 火柴人 mode: the face drawn on the paper card
};

function colored(g: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color);
  const g2 = g.index ? g.toNonIndexed() : g;
  const n = g2.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g2.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g2.deleteAttribute('uv');
  return g2;
}
const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: number[] = [1, 1, 1]) => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(...s));
  return g.applyMatrix4(m);
};

/** Draft stand-in for a person: a block body + a ball head in the robe colour. */
function blockFigure(L: FigureLook) {
  return mergeGeometries([colored(at(new THREE.BoxGeometry(0.6, 1.3, 0.4), 0, 0.65, 0), L.robe), colored(at(new THREE.SphereGeometry(0.17, 6, 4), 0, 1.5, 0), L.skin ?? '#e2c19a')], false)!;
}

/** One merged low-poly geometry with vertex colours. Height ≈ 1.75 units, facing +z. */
export function figureGeometry(L: FigureLook, draft = false) {
  if (draft) return blockFigure(L);
  const skin = L.skin ?? '#e2c19a';
  const parts: THREE.BufferGeometry[] = [];
  const P = (g: THREE.BufferGeometry, c: string) => parts.push(colored(g, c));
  // robe: flared hem (two stacked frustums), papercraft facets
  P(at(new THREE.CylinderGeometry(0.2, 0.46, 0.9, L.lod ? 5 : 7, 1), 0, 0.45, 0), L.robe);
  P(at(new THREE.CylinderGeometry(0.17, 0.21, 0.42, L.lod ? 5 : 7, 1), 0, 1.1, 0), L.robe);
  P(at(new THREE.CylinderGeometry(0.215, 0.215, 0.07, L.lod ? 5 : 7, 1), 0, 0.92, 0), L.trim ?? '#c9a048'); // belt
  if (L.lod === 'low') {
    P(at(new THREE.SphereGeometry(0.15, 5, 3), 0, 1.47, 0), skin);
    const hc0 = L.headColor ?? '#17141c';
    if (L.head === 'helmet') P(at(new THREE.ConeGeometry(0.18, 0.22, 5), 0, 1.6, 0), hc0);
    else P(at(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 5), 0, 1.6, 0), hc0);
    if (L.weapon && L.weapon !== 'none') {
      P(at(new THREE.BoxGeometry(0.025, 2.3, 0.025), 0.3, 1.2, 0.08), '#4a3420');
      P(at(new THREE.ConeGeometry(0.04, 0.22, 3), 0.3, 2.42, 0.08), '#b08a4a');
    }
    if (L.shield) P(at(new THREE.BoxGeometry(0.34, 0.5, 0.04), -0.28, 0.95, 0.18, 0, 0.3, 0), L.shield);
    const g0 = mergeGeometries(parts, false)!;
    g0.computeVertexNormals();
    return g0;
  }
  P(at(new THREE.CylinderGeometry(0.47, 0.47, 0.05, 7, 1), 0, 0.03, 0), L.inner ?? '#2a2230'); // hem
  // collar V
  P(at(new THREE.BoxGeometry(0.05, 0.3, 0.03), 0.06, 1.2, 0.17, 0, 0, 0.35), L.trim ?? '#c9a048');
  P(at(new THREE.BoxGeometry(0.05, 0.3, 0.03), -0.06, 1.2, 0.17, 0, 0, -0.35), L.trim ?? '#c9a048');
  // wide sleeves hanging
  P(at(new THREE.CylinderGeometry(0.07, 0.15, 0.55, 5, 1), 0.27, 1.02, 0.02, 0, 0, 0.22), L.robe);
  P(at(new THREE.CylinderGeometry(0.07, 0.15, 0.55, 5, 1), -0.27, 1.02, 0.02, 0, 0, -0.22), L.robe);
  P(at(new THREE.SphereGeometry(0.05, 5, 4), 0.33, 0.74, 0.04), skin);
  P(at(new THREE.SphereGeometry(0.05, 5, 4), -0.33, 0.74, 0.04), skin);
  // head
  P(at(new THREE.SphereGeometry(0.15, 7, 5), 0, 1.47, 0), skin);
  P(at(new THREE.SphereGeometry(0.152, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.45), 0, 1.49, -0.01), '#1b1714'); // hair cap
  if (L.beard) P(at(new THREE.ConeGeometry(0.09, 0.36, 5), 0, 1.25, 0.11, Math.PI, 0, 0), L.beard);
  const hc = L.headColor ?? '#17141c';
  if (L.head === 'mian') {
    P(at(new THREE.CylinderGeometry(0.07, 0.09, 0.14, 6), 0, 1.66, 0), hc);
    P(at(new THREE.BoxGeometry(0.46, 0.03, 0.28), 0, 1.74, 0.02, 0.08, 0, 0), hc);
    for (const x of [-0.18, -0.09, 0, 0.09, 0.18]) {
      P(at(new THREE.CylinderGeometry(0.006, 0.006, 0.17, 3), x, 1.65, 0.155), '#d9b25c');
      P(at(new THREE.SphereGeometry(0.014, 4, 3), x, 1.57, 0.155), '#c23a2a');
    }
  } else if (L.head === 'helmet') {
    P(at(new THREE.SphereGeometry(0.17, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.55), 0, 1.5, 0), hc);
    P(at(new THREE.ConeGeometry(0.03, 0.14, 4), 0, 1.72, 0), hc);
  } else if (L.head === 'cap') {
    P(at(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 6), 0, 1.62, 0), hc);
  } else if (L.head === 'straw') {
    P(at(new THREE.ConeGeometry(0.42, 0.2, 8), 0, 1.66, 0), '#c99a4a');
  } else {
    P(at(new THREE.SphereGeometry(0.07, 5, 4), 0, 1.65, -0.03), '#1b1714');
  }
  if (L.weapon === 'spear' || L.weapon === 'ge') {
    P(at(new THREE.CylinderGeometry(0.012, 0.012, 2.3, 4), 0.33, 1.2, 0.08), '#4a3420');
    if (L.weapon === 'spear') P(at(new THREE.ConeGeometry(0.035, 0.2, 4), 0.33, 2.42, 0.08), '#b08a4a');
    else P(at(new THREE.BoxGeometry(0.28, 0.05, 0.015), 0.44, 2.25, 0.08, 0, 0, -0.15), '#b08a4a');
  }
  if (L.shield) P(at(new THREE.BoxGeometry(0.34, 0.5, 0.04), -0.32, 0.95, 0.16, 0, 0.3, 0), L.shield);
  const g = mergeGeometries(parts, false)!;
  g.computeVertexNormals();
  return g;
}

/** A single papercraft figure (flat shaded). */
export const Figure: React.FC<{look: FigureLook; position?: number[]; rotation?: number[]; scale?: number; children?: React.ReactNode}> = ({
  look, position = [0, 0, 0], rotation = [0, 0, 0], scale = 1, children,
}) => {
  const draft = useDraft();
  const stick = useStick();
  const geo = useMemo(() => figureGeometry(look, draft), [JSON.stringify(look), draft]);
  if (stick)
    return (
      <>
        <PaperCrowd look={look} items={[{x: position[0], y: position[1], z: position[2], ry: rotation[1], s: scale}]} />
        <group position={position as any} rotation={rotation as any} scale={scale}>{children}</group>
      </>
    );
  return (
    <group position={position as any} rotation={rotation as any} scale={scale}>
      <mesh geometry={geo}>
        <meshStandardMaterial vertexColors flatShading roughness={0.8} />
      </mesh>
      {children}
    </group>
  );
};

/** Thousands of figures: positions/rotations given per frame (cheap: one draw call). */
export const Crowd: React.FC<{look: FigureLook; items: {x: number; z: number; ry: number; y?: number; s?: number; lean?: number; sy?: number}[]; vary?: number}> = (p) =>
  useStick() ? <PaperCrowd look={p.look} items={p.items} /> : <CrowdMesh {...p} />;

const CrowdMesh: React.FC<{look: FigureLook; items: {x: number; z: number; ry: number; y?: number; s?: number; lean?: number; sy?: number}[]; vary?: number}> = ({look, items, vary = 0}) => {
  const draft = useDraft();
  const geo = useMemo(() => figureGeometry(look, draft), [JSON.stringify(look), draft]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.85}), []);
  const ref = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((it, i) => {
      o.position.set(it.x, it.y ?? 0, it.z);
      o.rotation.set(it.lean ?? 0, it.ry, 0);
      const s = it.s ?? 1;
      o.scale.set(s, s * (it.sy ?? 1), s); // sy < 1: kneeling / crouching
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (vary) {
        // per-soldier shade variation (stable by index)
        const h = Math.sin(i * 12.9898) * 43758.5453;
        const k = 1 - vary + (h - Math.floor(h)) * vary * 1.6;
        m.setColorAt(i, new THREE.Color(k, k * (0.97 + (h * 7 - Math.floor(h * 7)) * 0.05), k));
      }
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, items.length]} frustumCulled={false} />;
};

/** Fixed points of light (stars, lit windows). positions = flat [x,y,z,...]. */
export const StaticPoints: React.FC<{positions: Float32Array | number[]; color: string; size: number; opacity?: number; additive?: boolean; fog?: boolean}> = ({
  positions, color, size, opacity = 1, additive = true, fog = true,
}) => {
  const soft = useGlowTex();
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions instanceof Float32Array ? positions : new Float32Array(positions), 3));
    return g;
  }, [positions]);
  return (
    <points geometry={geo} frustumCulled={false}>
      <pointsMaterial map={soft} alphaTest={0.01} color={color} size={size} transparent opacity={opacity} sizeAttenuation depthWrite={false} fog={fog}
        blending={additive ? THREE.AdditiveBlending : THREE.NormalBlending} />
    </points>
  );
};

/** Merge simple parts into one vertex-coloured geometry (for instanced props like chariots). */
export function propGeometry(parts: [THREE.BufferGeometry, string, number[], number[]?, number[]?][]) {
  const g = mergeGeometries(parts.map(([geo, c, p, r = [0, 0, 0], s = [1, 1, 1]]) => colored(at(geo, p[0], p[1], p[2], r[0], r[1], r[2], s), c)), false)!;
  g.computeVertexNormals();
  return g;
}

export const Instances: React.FC<{geo: THREE.BufferGeometry; items: {x: number; y?: number; z: number; ry?: number; rx?: number; rz?: number; s?: number}[]; roughness?: number; metalness?: number; cast?: boolean}> = ({
  geo, items, roughness = 0.85, metalness = 0, cast,
}) => {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness, metalness}), [roughness, metalness]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((it, i) => {
      o.position.set(it.x, it.y ?? 0, it.z);
      o.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0);
      o.scale.setScalar(it.s ?? 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, items.length]} frustumCulled={false} castShadow={!!cast} receiveShadow={!!cast} />;
};

/** Particles drifting (dust, embers, ash). Deterministic. */
export const Particles: React.FC<{f: number; n: number; box: number[]; vel: number[]; color: string; size: number; seed?: number; opacity?: number; additive?: boolean}> = ({
  f, n, box, vel, color, size, seed = 9, opacity = 0.8, additive,
}) => {
  if (useDraft()) n = Math.min(n, 60); // draft: a hint of particles only
  const base = useMemo(() => {
    const r = rng(seed);
    return Array.from({length: n}, () => [r(), r(), r(), 0.5 + r()]);
  }, [n, seed]);
  const geo = useMemo(() => new THREE.BufferGeometry(), []);
  const soft = useGlowTex();
  const pos = new Float32Array(n * 3);
  const [x0, y0, z0, x1, y1, z1] = box;
  const wrap = (v: number, a: number, b: number) => a + ((((v - a) % (b - a)) + (b - a)) % (b - a));
  base.forEach(([a, b, c, sp], i) => {
    pos[i * 3] = wrap(x0 + a * (x1 - x0) + vel[0] * f * sp + Math.sin(f * 0.05 + i) * 0.05, x0, x1);
    pos[i * 3 + 1] = wrap(y0 + b * (y1 - y0) + vel[1] * f * sp, y0, y1);
    pos[i * 3 + 2] = wrap(z0 + c * (z1 - z0) + vel[2] * f * sp, z0, z1);
  });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return (
    <points geometry={geo} frustumCulled={false}>
      <pointsMaterial map={soft} alphaTest={0.01} color={color} size={size * 1.8} transparent opacity={opacity} sizeAttenuation depthWrite={false}
        blending={additive ? THREE.AdditiveBlending : THREE.NormalBlending} />
    </points>
  );
};

/** Gradient sky dome: top colour → horizon colour, optional warm side (sunrise direction +x). */
export const SkyDome: React.FC<{top: string; horizon: string; warm?: string; warmDir?: number[]; radius?: number}> = ({top, horizon, warm, warmDir = [1, 0, 0], radius = 400}) => {
  const geo = useMemo(() => {
    const g = new THREE.SphereGeometry(radius, 48, 24);
    const ct = new THREE.Color(top);
    const ch = new THREE.Color(horizon);
    const cw = new THREE.Color(warm ?? horizon);
    const d = new THREE.Vector3(...warmDir).normalize();
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const h = Math.max(0, v.y);
      c.copy(ch).lerp(ct, Math.pow(h, 0.55));
      if (warm) {
        const w = Math.max(0, v.dot(d)) * Math.pow(1 - h, 3);
        c.lerp(cw, Math.min(1, w * 1.4));
      }
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }, [top, horizon, warm, radius]);
  return (
    <mesh geometry={geo}>
      <meshBasicMaterial vertexColors side={THREE.BackSide} fog={false} depthWrite={false} />
    </mesh>
  );
};

/* ---------------- shared props (segment 2 scenes) ---------------- */

type Part = [THREE.BufferGeometry, string, number[], number[]?, number[]?];
const Bx = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

/** Two-horse war chariot facing +z (wheels on x), with a red banner. */
export function useChariotGeo(flag = '#c23a2a') {
  return useMemo(() => {
    const wheel = () => new THREE.CylinderGeometry(0.72, 0.72, 0.08, 14);
    const horse = (x: number): Part[] => [
      [Bx(0.45, 0.55, 1.5), '#5a3e2a', [x, 1.25, 2.3]],
      [Bx(0.3, 0.6, 0.35), '#5a3e2a', [x, 1.75, 3.0], [-0.6, 0, 0]],
      [Bx(0.24, 0.28, 0.55), '#4a3222', [x, 2.0, 3.35], [0.3, 0, 0]],
      ...[-0.15, 0.15].flatMap((dx) => [0.2, -0.55].map((dz) => [Bx(0.09, 1.0, 0.09), '#3a281a', [x + dx, 0.5, 2.3 + dz + 0.25]] as Part)),
    ];
    return propGeometry([
      [Bx(1.3, 0.5, 1.0), '#7a4a26', [0, 1.05, 0]],
      [Bx(1.36, 0.08, 1.06), '#c9a048', [0, 1.32, 0]],
      [wheel(), '#3a2616', [0.72, 0.72, 0], [0, 0, Math.PI / 2]],
      [wheel(), '#3a2616', [-0.72, 0.72, 0], [0, 0, Math.PI / 2]],
      [Bx(0.08, 0.08, 3.4), '#5a3a20', [0, 1.1, 1.9]],
      [Bx(1.6, 0.08, 0.08), '#5a3a20', [0, 1.5, 3.0]],
      ...horse(-0.32),
      ...horse(0.32),
      [Bx(0.04, 3.2, 0.04), '#3a2616', [-0.55, 2.6, -0.35]],
      [Bx(0.02, 0.9, 1.3), flag, [-0.55, 3.7, -1.0]],
    ]);
  }, [flag]);
}

/** Banner on a pole; the cloth hangs toward -z. */
export function useFlagGeo(color: string, trim: string, h = 5.2) {
  return useMemo(() => propGeometry([[Bx(0.06, h, 0.06), '#3a2a1a', [0, h / 2, 0]], [Bx(0.03, 1.5, 2.1), color, [0, h - 0.8, -1.05]], [Bx(0.035, 0.12, 2.1), trim, [0, h - 1.5, -1.05]]]), [color, trim, h]);
}

/** Low-poly deciduous tree (or a willow: drooping strands) and a pine. */
export function useTreeGeo(kind: 'tree' | 'willow' | 'pine' | 'poplar', seed = 1) {
  return useMemo(() => {
    const r = rng(seed);
    const parts: Part[] = [];
    if (kind === 'pine') {
      parts.push([new THREE.CylinderGeometry(0.12, 0.2, 2, 5), '#4a3424', [0, 1, 0]]);
      for (let i = 0; i < 4; i++) parts.push([new THREE.ConeGeometry(1.4 - i * 0.28, 1.5, 6), i % 2 ? '#2e4a32' : '#35573a', [0, 1.8 + i * 0.85, 0]]);
    } else if (kind === 'poplar') {
      parts.push([new THREE.CylinderGeometry(0.1, 0.18, 3, 5), '#cfc8b8', [0, 1.5, 0]]);
      parts.push([new THREE.ConeGeometry(0.9, 5, 6), '#5d8a3e', [0, 5, 0]]);
    } else {
      parts.push([new THREE.CylinderGeometry(0.22, 0.4, 3.2, 6), '#4a3626', [0, 1.6, 0], [0, 0, 0.08]]);
      for (let i = 0; i < 6; i++) parts.push([new THREE.IcosahedronGeometry(1.1 + r() * 0.6, 0), kind === 'willow' ? '#6f8f45' : '#58773a', [(r() - 0.5) * 2.4, 3.4 + r() * 1.4, (r() - 0.5) * 2.4]]);
      if (kind === 'willow')
        for (let i = 0; i < 26; i++) {
          const a = r() * Math.PI * 2, d = 1 + r() * 1.4;
          parts.push([Bx(0.06, 2 + r() * 1.5, 0.06), '#7fa050', [Math.cos(a) * d, 2.6 - r() * 0.4, Math.sin(a) * d]]);
        }
    }
    return propGeometry(parts);
  }, [kind, seed]);
}

/** Wooden boat along x, ~6 long, with a short mast and a red pennant. */
export function useBoatGeo(pennant = '#c23a2a') {
  return useMemo(() => propGeometry([
    [Bx(6, 0.6, 1.8), '#5a3a22', [0, 0.3, 0]],
    [Bx(6.2, 0.12, 2.0), '#7a5030', [0, 0.62, 0]],
    [new THREE.ConeGeometry(0.9, 1.2, 4), '#5a3a22', [3.4, 0.3, 0], [0, 0, -Math.PI / 2], [1, 1, 1.4]],
    [Bx(0.08, 3.2, 0.08), '#3a2616', [-0.6, 2.2, 0]],
    [Bx(1.4, 0.7, 0.03), pennant, [-1.3, 3.4, 0]],
  ]), [pennant]);
}

/** The Li Gui: round bowl on a square pedestal, two animal handles. Centered at the base, ~1.6 tall. */
export function useGuiGeo() {
  return useMemo(() => {
    const prof = [[0.0, 0.0], [0.42, 0.0], [0.46, 0.06], [0.4, 0.12], [0.3, 0.7], [0.38, 0.74], [0.62, 0.95], [0.72, 1.3], [0.78, 1.55], [0.74, 1.58], [0.66, 1.32], [0.0, 1.3]].map(([x, y]) => new THREE.Vector2(x, y));
    const bowl = new THREE.LatheGeometry(prof, 24);
    const g = mergeGeometries([
      bowl.index ? bowl.toNonIndexed() : bowl,
      at(Bx(1.3, 0.62, 1.3), 0, 0.31, 0).toNonIndexed(),
      at(new THREE.TorusGeometry(0.22, 0.07, 6, 10, Math.PI * 1.2), 0.82, 1.15, 0, 0, 0, -1.2).toNonIndexed(),
      at(new THREE.TorusGeometry(0.22, 0.07, 6, 10, Math.PI * 1.2), -0.82, 1.15, 0, 0, 0, Math.PI + 1.2).toNonIndexed(),
    ].map((x) => { x.deleteAttribute('uv'); return x; }), false)!;
    // uv from cylindrical projection so the bronze texture wraps round
    const p = g.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) uv.set([Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2) + 0.5, p.getY(i) / 1.6], i * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }, []);
}

/** Pseudo bronze-script glyphs (illegible on purpose: real text goes in the 2D overlays). */
export function useGlyphTex(seed = 7, cols = 4, rows = 8, ink = 'rgba(255,214,140,1)', bg = 'rgba(0,0,0,0)') {
  return useMemo(() => canvasTex(cols * 64, rows * 64, (g, r) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, cols * 64, rows * 64);
    g.strokeStyle = ink;
    g.lineCap = 'round';
    for (let cx = 0; cx < cols; cx++)
      for (let cy = 0; cy < rows; cy++) {
        const ox = cx * 64 + 14, oy = cy * 64 + 12;
        g.lineWidth = 4 + r() * 2;
        const n = 3 + Math.floor(r() * 4);
        for (let k = 0; k < n; k++) {
          g.beginPath();
          const x = ox + r() * 36, y = oy + r() * 40;
          g.moveTo(x, y);
          if (r() < 0.5) g.lineTo(x + (r() - 0.5) * 40, y + (r() - 0.2) * 30);
          else g.quadraticCurveTo(x + (r() - 0.5) * 50, y + r() * 30, x + (r() - 0.5) * 36, y + r() * 36);
          g.stroke();
        }
        if (r() < 0.4) { g.beginPath(); g.arc(ox + 18 + r() * 10, oy + 20 + r() * 10, 5 + r() * 6, 0, 7); g.stroke(); }
      }
  }, seed), [seed, cols, rows, ink, bg]);
}

/** Expanding ring on water (ripple), 0..1 phase. */
export const Ripple: React.FC<{pos: number[]; phase: number; size?: number; color?: string}> = ({pos, phase, size = 2, color = '#dfe8f0'}) => {
  if (phase <= 0 || phase >= 1) return null;
  return (
    <mesh position={pos as any} rotation={[-Math.PI / 2, 0, 0]} scale={0.2 + phase * size}>
      <ringGeometry args={[0.9, 1, 32]} />
      <meshBasicMaterial color={color} transparent opacity={(1 - phase) * 0.7} depthWrite={false} />
    </mesh>
  );
};

/** Water surface: flat, glossy, tinted; slight wave via moving normal-less shimmer sprites is left to Particles. */
export const Water: React.FC<{y?: number; size?: number[]; pos?: number[]; color: string; opacity?: number}> = ({y = 0, size = [400, 400], pos = [0, 0], color, opacity = 0.92}) => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[pos[0], y, pos[1]]}>
    <planeGeometry args={size as any} />
    <meshStandardMaterial color={color} roughness={0.15} metalness={0.35} transparent opacity={opacity} />
  </mesh>
);

/* ---------------- library characters inside 3D ----------------
 * A finalised character from the asset library (params.cast, filled in by build.py from the shot's [[characters]])
 * drawn as a camera-facing standee: the illustrated person instead of a low-poly figure. Feet at `pos`.
 * tint darkens/warms it to sit in the scene's light (the cut-out itself is unlit). */
export type CastEntry = {id: string; view?: string; _v?: number};
export const castSrc = (cast: CastEntry[] | undefined, id: string, view?: string) => {
  const c = (cast ?? []).find((x) => x.id === id || x.id.endsWith('/' + id));
  return c ? staticFile(`chars/${c.id}/${view ?? c.view ?? 'front'}.png`) + (c._v ? `?v=${c._v}` : '') : null;
};
const Standee: React.FC<{src: string; pos: number[]; h: number; tint: string; flip: boolean; opacity: number}> = ({src, pos, h, tint, flip, opacity}) => {
  const tex = useLoader(THREE.TextureLoader, src);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const img = tex.image as {width: number; height: number};
  const w = (h * img.width) / img.height;
  return (
    <sprite position={pos as any} center={new THREE.Vector2(0.5, 0.01)} scale={[flip ? -w : w, h, 1]}>
      <spriteMaterial map={tex} color={tint} transparent alphaTest={0.4} opacity={opacity} depthWrite />
    </sprite>
  );
};
export const Cutout: React.FC<{cast?: CastEntry[]; id: string; view?: string; pos: number[]; h?: number; tint?: string; flip?: boolean; opacity?: number; fallback?: React.ReactNode}> = ({
  cast, id, view, pos, h = 1.8, tint = '#ffffff', flip = false, opacity = 1, fallback = null,
}) => {
  const src = castSrc(cast, id, view);
  return src ? <Standee src={src} pos={pos} h={h} tint={tint} flip={flip} opacity={opacity} /> : <>{fallback}</>;
};


/* ---------------- 火柴人 mode (2026-12-09) ---------------- */
/**
 * Any 3D scene rendered inside <StickCtx.Provider value> draws its people (Figure / Crowd) as Q版火柴人 paper cards:
 * white round head, ink outline, the robe colour as the tunic, headgear from FigureLook.head. Each card stands upright,
 * turns to the camera, shows the face when the person faces the camera's side and the back otherwise, mirrored so a
 * person facing screen-left looks left. Templates `stick<name>3d` (scenes.tsx) are the 3D scenes in this mode.
 */
export const StickCtx = React.createContext(false);
export const useStick = () => React.useContext(StickCtx);

const INK = '#2b2b33';
const texCache = new Map<string, THREE.Texture>();
export function stickTex(L: FigureLook, kind: 'front' | 'back') {
  const key = JSON.stringify([L.robe, L.inner, L.trim, L.head, L.headColor, L.weapon, L.shield, L.beard, L.mood, kind]);
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 384;
  const g = c.getContext('2d')!;
  g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK;
  const circle = (x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); };
  if (L.weapon === 'spear' || L.weapon === 'ge') {
    g.lineWidth = 9; g.beginPath(); g.moveTo(206, 372); g.lineTo(206, 40); g.stroke();
    g.fillStyle = '#c8ccd6'; g.lineWidth = 5; g.beginPath();
    if (L.weapon === 'spear') { g.moveTo(206, 6); g.lineTo(222, 46); g.lineTo(190, 46); }
    else { g.moveTo(206, 44); g.lineTo(252, 36); g.lineTo(252, 54); g.lineTo(206, 60); }
    g.closePath(); g.fill(); g.stroke();
  }
  // legs
  g.lineWidth = 11; g.beginPath(); g.moveTo(110, 300); g.lineTo(96, 376); g.moveTo(146, 300); g.lineTo(160, 376); g.stroke();
  // tunic
  g.fillStyle = L.robe; g.lineWidth = 8;
  g.beginPath(); g.moveTo(92, 200); g.lineTo(164, 200); g.lineTo(178, 312); g.lineTo(78, 312); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = L.trim ?? '#d9a63a'; g.lineWidth = 8; g.beginPath(); g.moveTo(86, 268); g.lineTo(172, 268); g.stroke(); g.strokeStyle = INK;
  // arm (to the weapon, or hanging)
  g.lineWidth = 10; g.beginPath(); g.moveTo(150, 214);
  if (L.weapon && L.weapon !== 'none') g.lineTo(200, 250); else g.lineTo(178, 278);
  g.stroke();
  if (L.shield && kind === 'front') { g.fillStyle = L.shield; g.lineWidth = 6; g.beginPath(); g.rect(60, 210, 52, 76); g.fill(); g.stroke(); }
  // head
  g.fillStyle = '#fff'; g.lineWidth = 9; circle(128, 122, 80); g.fill(); g.stroke();
  const hc = L.headColor && L.headColor !== '#17141c' ? L.headColor : null;
  g.lineWidth = 8;
  if (L.head === 'helmet') {
    g.fillStyle = hc ?? '#8a8f9e';
    g.beginPath(); g.arc(128, 122, 84, Math.PI * (kind === 'back' ? 0.92 : 1.02), Math.PI * (kind === 'back' ? 2.08 : 1.98)); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = '#d63b33'; g.lineWidth = 12; g.beginPath(); g.moveTo(128, 40); g.quadraticCurveTo(150, 0, 178, 14); g.stroke(); g.strokeStyle = INK;
  } else if (L.head === 'mian') {
    // gold crown, the same as the 2D 王
    g.fillStyle = '#f2c443'; g.beginPath(); g.moveTo(80, 52); g.lineTo(80, 8); g.lineTo(104, 30); g.lineTo(128, 0); g.lineTo(152, 30); g.lineTo(176, 8); g.lineTo(176, 52); g.closePath(); g.fill(); g.stroke();
  } else if (L.head === 'cap') {
    g.fillStyle = hc ?? INK; g.beginPath(); g.rect(100, 16, 56, 36); g.fill(); g.stroke();
  } else if (L.head === 'straw') {
    g.fillStyle = '#e0b860'; g.beginPath(); g.moveTo(20, 70); g.lineTo(128, 6); g.lineTo(236, 70); g.closePath(); g.fill(); g.stroke();
  } else {
    g.fillStyle = INK; circle(128, 40, 24); g.fill();
  }
  if (kind === 'front') {
    const mood = L.mood ?? 'plain';
    g.fillStyle = '#ffb3c0'; g.beginPath(); g.ellipse(112, 156, 16, 9, 0, 0, Math.PI * 2); g.ellipse(196, 156, 12, 9, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = INK; g.lineWidth = 7;
    if (mood === 'happy') {
      g.beginPath(); g.arc(140, 132, 12, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      g.beginPath(); g.arc(184, 132, 12, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      g.beginPath(); g.arc(166, 160, 18, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
    } else {
      circle(140, 132, 10); g.fill(); circle(184, 132, 10); g.fill();
      g.beginPath();
      if (mood === 'fierce') { g.moveTo(126, 110); g.lineTo(152, 118); g.moveTo(172, 118); g.lineTo(198, 110); }
      if (mood === 'sad') { g.moveTo(126, 118); g.lineTo(152, 110); g.moveTo(172, 110); g.lineTo(198, 118); }
      g.stroke();
      g.beginPath();
      if (mood === 'sad' || mood === 'fierce') g.arc(166, 182, 16, Math.PI * 1.15, Math.PI * 1.85);
      else g.arc(166, 158, 14, Math.PI * 0.2, Math.PI * 0.8);
      g.stroke();
    }
    if (L.beard) { g.fillStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.moveTo(140, 180); g.lineTo(200, 180); g.lineTo(168, 250); g.closePath(); g.fill(); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

type CardItem = {x: number; z: number; ry: number; y?: number; s?: number; sy?: number};
const CARD = new THREE.PlaneGeometry(1.33, 2).translate(0, 1, 0);

/** People as paper cards (see StickCtx). One instanced mesh for the faces, one for the backs. */
export const PaperCrowd: React.FC<{look: FigureLook; items: CardItem[]}> = ({look, items}) => {
  const {camera} = useThree();
  const mats = useMemo(() => (['front', 'back'] as const).map((k) => new THREE.MeshBasicMaterial({map: stickTex(look, k), alphaTest: 0.5, side: THREE.DoubleSide})),
    [JSON.stringify(look)]);
  const refs = [useRef<THREE.InstancedMesh>(null), useRef<THREE.InstancedMesh>(null)];
  const o = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    const m0 = refs[0].current, m1 = refs[1].current;
    if (!m0 || !m1) return;
    camera.updateMatrixWorld();
    const parent = m0.parent!;
    parent.updateWorldMatrix(true, false);
    const cw = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const rw = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const cam = parent.worldToLocal(cw.clone());
    const right = parent.worldToLocal(cw.clone().add(rw)).sub(cam);
    const n = [0, 0];
    for (const it of items) {
      const vx = cam.x - it.x, vz = cam.z - it.z, d = Math.max(1e-6, Math.hypot(vx, vz));
      const fx = Math.sin(it.ry), fz = Math.cos(it.ry);
      const k = (fx * vx + fz * vz) / d > -0.5 ? 0 : 1;   // the face shows unless the camera is clearly behind
      const onRight = fx * right.x + fz * right.z >= 0 ? 1 : -1;
      const sx = k === 0 ? onRight : -onRight;
      const s = (it.s ?? 1) * 1.05;
      o.rotation.order = 'YXZ';
      o.rotation.set(-Math.atan2(cam.y - (it.y ?? 0) - 1, d) * 0.7, Math.atan2(vx, vz), 0);
      o.position.set(it.x, it.y ?? 0, it.z);
      o.scale.set(s * sx, s * (it.sy ?? 1), s);
      o.updateMatrix();
      (k === 0 ? m0 : m1).setMatrixAt(n[k]++, o.matrix);
    }
    m0.count = n[0]; m1.count = n[1];
    m0.instanceMatrix.needsUpdate = true; m1.instanceMatrix.needsUpdate = true;
  });
  const cap = Math.max(1, items.length);
  return (
    <>
      <instancedMesh ref={refs[0]} args={[CARD, mats[0], cap]} frustumCulled={false} />
      <instancedMesh ref={refs[1]} args={[CARD, mats[1], cap]} frustumCulled={false} />
    </>
  );
};

/* ---------------- 光照预设 · light presets (2026-12-25) ----------------
 * params.light = "studio" | "noir" | "day" | "dusk" on any 3D block: a shadow-casting key light with soft (PCF) shadows,
 * a procedural studio environment for reflections, every solid mesh casts and takes shadows, and an exposure.
 * Nothing changes when light is not set (old shots look exactly as before). A block can turn a preset on by default
 * (library/blocks/<id>/block.toml light = "…"); a genre pack's [defaults] light overrides that default.
 * lightBox = half the size of the area that gets shadows (scene units, around where the scene camera looks); lightDir =
 * where the key light comes from [x, y, z]. All 3D scenes draw through ThreeCanvas below instead of @remotion/three's. */
// keep = how much of the scene's own lights stays (the preset's key light takes over the direction and the shadows)
type LightPreset = {env: number; key: number; color: string; dir: number[]; exposure: number; ambient: number; keep: number; sky?: string; ground?: string};
export const LIGHTS: Record<string, LightPreset> = {
  studio: {env: 0.3, key: 2.2, color: '#ffffff', dir: [-0.8, 0.9, 0.2], exposure: 0.95, ambient: 0.05, keep: 0.35},
  noir: {env: 0.1, key: 3.0, color: '#dfe8ff', dir: [-0.25, 1, 0.35], exposure: 0.85, ambient: 0.0, keep: 0.2},
  day: {env: 0.35, key: 2.4, color: '#fff4e0', dir: [0.6, 1, 0.4], exposure: 1.0, ambient: 0.1, keep: 0.45, sky: '#bcd6ff', ground: '#5a4c40'},
  dusk: {env: 0.2, key: 2.4, color: '#ffb070', dir: [1, 0.35, 0.2], exposure: 0.95, ambient: 0.05, keep: 0.4, sky: '#ffb488', ground: '#2a2028'},
};
export const LightCtx = React.createContext<{light?: string; box?: number; dir?: number[]; walk?: any[]; plan?: any[]; planScale?: number; t?: number}>({});

function StageLight({preset, box = 80, dir}: {preset: LightPreset; box?: number; dir?: number[]}) {
  const {scene, gl} = useThree();
  const draft = useDraft();   // the browser preview: a smaller shadow map
  const env = useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const t = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    return t;
  }, [gl]);
  const key = useRef<THREE.DirectionalLight>(null);
  const d = new THREE.Vector3(...(dir ?? preset.dir)).normalize();
  useLayoutEffect(() => {
    scene.environment = env;
    (scene as any).environmentIntensity = preset.env;
    gl.toneMappingExposure = preset.exposure;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = draft ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    // solid meshes cast and take shadows; glows, sprites, see-through and additive things don't cast
    scene.traverse((o: any) => {
      if (o.isLight && !o.userData.stage) {   // the scene's own lights keep a share (React may have set a new value since)
        if (o.userData.scaled === undefined || Math.abs(o.intensity - o.userData.scaled) > 1e-6) o.userData.base = o.intensity;
        o.intensity = o.userData.scaled = o.userData.base * preset.keep;
        return;
      }
      if (!o.isMesh || o.userData.shadowSet === o.material) return;   // once per mesh (and material): flags are compiled into the shader
      o.userData.shadowSet = o.material;
      // decided by what the material is, never by its current opacity: a fade crossing a threshold would recompile
      // every shader mid-shot and stall the browser preview (the sound fell behind and dropped out, 2026-12-26)
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      const add = !!m && m.blending === THREE.AdditiveBlending;
      const glow = !m || m.isMeshBasicMaterial || add || (m.transparent && (m.opacity ?? 1) < 0.95);   // see-through when first seen
      if (o.castShadow !== !glow || o.receiveShadow !== !add) {
        o.castShadow = !glow;
        o.receiveShadow = !add;
        for (const mm of Array.isArray(o.material) ? o.material : [o.material]) if (mm) mm.needsUpdate = true;
      }
    });
    const k = key.current;
    if (k) {
      const c = k.shadow.camera as THREE.OrthographicCamera;
      c.left = c.bottom = -box;
      c.right = c.top = box;
      c.near = 0.5;
      c.far = box * 6;
      c.updateProjectionMatrix();
      const ms = draft ? 1024 : 2048;
      if (k.shadow.mapSize.x !== ms) k.shadow.mapSize.set(ms, ms);
      k.shadow.bias = -0.001;
      k.shadow.normalBias = box * 0.002;
      k.shadow.radius = 4;
    }
  });
  return (
    <>
      <directionalLight ref={key} userData={{stage: true}} position={[d.x * box * 2.5, d.y * box * 2.5, d.z * box * 2.5]} intensity={preset.key} color={preset.color} castShadow />
      {preset.ambient > 0 && <ambientLight userData={{stage: true}} intensity={preset.ambient} />}
      {preset.sky && <hemisphereLight userData={{stage: true}} args={[preset.sky, preset.ground ?? '#202020', 0.35]} />}
    </>
  );
}

/**
 * The browser preview draws a picture when the frame changes, and only then. @remotion/three leaves the loop running there: every
 * canvas was drawn again at each refresh of the screen, also the hidden ones of the next shots and when paused, and two or three
 * of them shared the graphics card (stutter, 2026-12-31). The shaders are compiled aside first, so that a new shot does not hold
 * up the page. The export does not come here: it draws frame by frame by itself.
 */
/** The preview's 3D pictures: waiting = still being built; frameAt = when the player last showed a new frame (web/src/player.tsx). */
export const live3d = {waiting: new Set<object>(), frameAt: 0};
/**
 * A shot that is over gives its WebGL context back, and the page stands still until the graphics card is done with it: at every
 * cut (stutter in a dense opening, 2026-12-31). So the old ones are kept, small and empty, and given back one at a time once the
 * player rests; while it plays, only the oldest when there are more than KEEP (a browser allows about 16 in all).
 */
const KEEP = 5, old3d: (() => void)[] = [];
let sweeper: ReturnType<typeof setInterval> | null = null, seen = 0, still = 0;
const retire = (lose: () => void) => {
  old3d.push(lose);
  sweeper ??= setInterval(() => {
    still = live3d.frameAt === seen ? still + 1 : 0; seen = live3d.frameAt;   // (rounds, not time: a page that hangs is not at rest)
    if (old3d.length > KEEP || still >= 8) old3d.shift()?.();
    if (!old3d.length && sweeper) { clearInterval(sweeper); sweeper = null; }
  }, 250);
};

const Redraw: React.FC<{done: () => void}> = ({done}) => {
  const {gl, scene, camera, advance} = useThree(), ready = useRef(false);
  useCurrentFrame();
  const draw = () => { if (ready.current) advance(performance.now()); };
  const shown = () => (gl.domElement as any).checkVisibility?.({opacityProperty: true, visibilityProperty: true}) !== false;
  useEffect(() => { if (shown()) draw(); });   // after every change: a new frame, or an edit while paused; not while it waits for its turn
  useEffect(() => {
    let on = true; gl.debug.checkShaderErrors = false;   // (asking for errors waits for the compiler)
    const me = {}, lose = gl.forceContextLoss.bind(gl); live3d.waiting.add(me);
    gl.forceContextLoss = () => retire(lose);
    const go = () => { live3d.waiting.delete(me); if (on && !ready.current) { ready.current = true; draw(); done(); } };
    gl.compileAsync(scene, camera).then(go, go);
    const L = [setTimeout(go, 5000), ...[600, 1500, 3000].map((ms) => setTimeout(draw, ms))];   // pictures and fonts that arrive late
    return () => { on = false; live3d.waiting.delete(me); L.forEach(clearTimeout); };
  }, []);
  return null;
};

/** Its turn has come and the picture is not ready yet (a slow computer): the player waits, instead of showing an empty backdrop. */
const Hold: React.FC<{ready: React.MutableRefObject<(() => void) | null>}> = ({ready}) => {
  const {delayPlayback} = useBufferState(), el = useRef<HTMLElement>(null), s = useRef<{ok: boolean; held: {unblock: () => void} | null}>({ok: false, held: null}).current;
  const free = () => { s.held?.unblock(); s.held = null; };
  useCurrentFrame(); ready.current = () => { s.ok = true; free(); };
  useLayoutEffect(() => { if (!s.ok && !s.held && (el.current as any)?.checkVisibility?.({opacityProperty: true, visibilityProperty: true})) { s.held = delayPlayback(); setTimeout(() => ready.current?.(), 8000); } });
  useEffect(() => free, []);
  return <i ref={el} />;
};

/** @remotion/three's ThreeCanvas, plus the shot's light preset (if any). */
export const ThreeCanvas: React.FC<React.ComponentProps<typeof RThreeCanvas>> = ({children, ...rest}) => {
  const {light, box, dir, walk, plan, planScale, t} = React.useContext(LightCtx), {isRendering} = useRemotionEnvironment(), draft = useDraft(), ready = useRef<(() => void) | null>(null);
  const preset = light ? LIGHTS[light] : undefined;
  const extras = (walk?.length || plan?.length) ? <StageExtras walk={walk} plan={plan} planScale={planScale} t={t ?? 0} /> : null;
  // the preview: never finer than the picture itself (a Windows screen at 150 % drew more than twice the pixels)
  const live = isRendering ? {} : {frameloop: 'never' as const, dpr: draft ? 0.8 : 1}, redraw = isRendering ? null : <Redraw done={() => ready.current?.()} />, hold = isRendering ? null : <Hold ready={ready} />;
  if (!preset) return <>{hold}<RThreeCanvas {...rest} {...live}>{children}{extras}{redraw}</RThreeCanvas></>;
  return (<>
    {hold}
    <RThreeCanvas {...rest} {...live} shadows>
      {children}
      {extras}
      <StageLight preset={preset} box={box} dir={dir} />
      {redraw}
    </RThreeCanvas>
  </>);
};
