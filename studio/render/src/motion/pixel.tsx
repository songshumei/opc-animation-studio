// 像素剧场模板（template = "pixel"，对应 B7 像素剧场风）。
// 改写自 stickman-video-director 的 b7_pixel_primitives / b7_pure_pixel_kit（MIT）：
// 320×180 的逻辑画布，所有东西画在整数像素格上，再按 6 倍最近邻放大到 1920×1080；
// 白色 1 像素细线小人（头半径 5、躯干 12、腿两段各 9、手两段各 7.3，固定骨长 IK），远侧手脚浅灰，右下 1 像素阴影；
// Bayer 抖动渐变天空、砖墙 / 斑点墙 / 石板地、斜面按钮、11×16 像素光标、像素字（融合像素体 12px，OFL）。
//
// params:
//   items = [元素, …]  按顺序画（后画的在上面）；都可以写 at / until（镜头比例）
//     sky     {kind:"sky", top:"#色", bottom:"#色", y0?, y1?}          抖动渐变
//     bricks  {kind:"bricks", x0, y0, x1, y1, color?, mortar?}
//     speckle {kind:"speckle", x0, y0, x1, y1, base, light, dark}
//     tiles   {kind:"tiles", y0, y1, fill?, line?}                      透视石板地
//     rect    {kind:"rect", x, y, w, h, fill?, line?}
//     line    {kind:"line", from:[x,y], to:[x,y], color}               可加 draw:{at,until} 一点点画出来
//     circle  {kind:"circle", x, y, r, fill?, line?}
//     sprite  {kind:"sprite", x, y, rows:["..ab..", …], pal:{a:"#色", b:"#色"}, keys?}   字符画精灵（"." 透明）
//     actor   {kind:"actor", id?, x, y(脚底), look?:1|-1, pose?, face?, acc?:[…], acts?:[{at, until?, to?, pose?, face?, look?}]}
//             pose: idle reach point shield brace sad wave cheer；face: neutral happy shock sad
//             acc（1–2 件，挂在身体上跟着动）: crown 王冠 / guan 官帽 / bun 发髻 / cap 帽子 / chef 厨师帽 / bag 挎包 / scarf 围巾 / sword 佩剑
//     text    {kind:"text", text, x, y, color?, align?, shadow?, type?:true}   像素字；type = 逐字打出来
//     button  {kind:"button", x0, y0, x1, y1, label?, mode?:"teal"|"coral", press?:at}
//     cursor  {kind:"cursor", path:[{at, x, y, click?}]}                光标沿路径移动，click 时按下
//     rain / snow / stars  {kind, n?, color?}
//   camera = {keys:[{at, x, y, zoom}]}  zoom 取整数（1、2、3…）：以 (x,y) 为中心裁一块再放大，像素始终方正
//   bg = "#色"  底色
import React from 'react';
import {AbsoluteFill, continueRender, delayRender, staticFile} from 'remotion';
import {loadFont} from '@remotion/fonts';
import {SceneProps} from '../theme';
import {clamp, keyed, lerp, rnd} from './kit';

loadFont({family: 'FusionPixel12', url: staticFile('fonts/FusionPixel12-zh_hans.woff2'), weight: '400'});

export const PW = 320, PH = 180;
const INK = '#080e1c', LIMB_INK = '#0c101c', CREAM = '#fff0cc', WHITE = '#ffffff', FAR = '#c7cbd2';
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const CURSOR = ['11000000000', '12100000000', '12210000000', '12221000000', '12222100000', '12222210000', '12222221000', '12222222100',
  '12222222210', '12222211111', '12212210000', '12101221000', '11001221000', '10000122100', '00000122100', '00000011000'];

type C2 = CanvasRenderingContext2D;
type Pt = [number, number];
const hex = (h: string): [number, number, number] => { const s = h.replace('#', ''); return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)]; };

// ---------------- 像素图元 ----------------
const px = (g: C2, x: number, y: number, c: string) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), 1, 1); };
/** 1 像素 Bresenham 直线：一定是台阶状，没有平滑边。 */
const line = (g: C2, x0: number, y0: number, x1: number, y1: number, c: string) => {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy;
  g.fillStyle = c;
  for (let n = 0; n < 2000; n++) {
    g.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x0 += sx; }
    if (e2 <= dx) { e += dx; y0 += sy; }
  }
};
const poly = (g: C2, pts: Pt[], c: string) => { for (let i = 1; i < pts.length; i++) line(g, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], c); };
const disc = (g: C2, cx: number, cy: number, r: number, c: string) => {
  cx = Math.round(cx); cy = Math.round(cy);
  g.fillStyle = c;
  for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt(r * r - y * y + r * 0.8)); g.fillRect(cx - w, cy + y, 2 * w + 1, 1); }
};
const ring = (g: C2, cx: number, cy: number, r: number, c: string) => {
  cx = Math.round(cx); cy = Math.round(cy);
  for (let a = 0; a < 360; a += 2) px(g, cx + Math.round(Math.cos((a * Math.PI) / 180) * r), cy + Math.round(Math.sin((a * Math.PI) / 180) * r), c);
};
const dither = (g: C2, y0: number, y1: number, top: string, bot: string) => {
  const a = hex(top), b = hex(bot), span = Math.max(1, y1 - y0 - 1);
  const img = g.getImageData(0, y0, PW, y1 - y0);
  for (let y = y0; y < y1; y++) {
    const u = (y - y0) / span;
    for (let x = 0; x < PW; x++) {
      const th = (BAYER[y & 3][x & 3] / 16 - 0.5) * 12;
      const o = ((y - y0) * PW + x) * 4;
      for (let k = 0; k < 3; k++) img.data[o + k] = clamp(Math.round(a[k] + (b[k] - a[k]) * u + th), 0, 255);
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, y0);
};

/** 像素字：先用像素字体画到临时画布，再把半透明的边全部二值化——没有一点抗锯齿。 */
const text = (g: C2, s: string, x: number, y: number, color = CREAM, align: CanvasTextAlign = 'left', shadow = true) => {
  const tmp = document.createElement('canvas');
  tmp.width = PW; tmp.height = PH;
  const t = tmp.getContext('2d')!;
  t.font = '12px FusionPixel12';
  t.textBaseline = 'top';
  t.textAlign = align;
  const draw = (dx: number, dy: number, c: string) => {
    t.clearRect(0, 0, PW, PH);
    t.fillStyle = c;
    t.fillText(s, Math.round(x + dx), Math.round(y + dy));
    const im = t.getImageData(0, 0, PW, PH);
    const [r, gg, b] = hex(c);
    for (let i = 0; i < im.data.length; i += 4) {
      const on = im.data[i + 3] > 110;
      im.data[i] = r; im.data[i + 1] = gg; im.data[i + 2] = b; im.data[i + 3] = on ? 255 : 0;
    }
    t.putImageData(im, 0, 0);
    g.drawImage(tmp, 0, 0);
  };
  if (shadow) draw(1, 1, INK);
  draw(0, 0, color);
};
export const textWidth = (s: string) => {
  const c = document.createElement('canvas').getContext('2d')!;
  c.font = '12px FusionPixel12';
  return Math.ceil(c.measureText(s).width);
};

// ---------------- 小人 ----------------
const HANDS: Record<string, {l: Pt; r: Pt}> = {
  idle: {l: [-2, 14.4], r: [2, 14.4]},
  reach: {l: [-3, 13.8], r: [13.7, 3]},
  shield: {l: [-6, 11], r: [8, -5]},
  brace: {l: [-9, 5], r: [10, 3]},
  sad: {l: [-2, 14.4], r: [5, 12.5]},
  point: {l: [-3, 14], r: [13, -3]},
  wave: {l: [-2, 14.4], r: [9, -9]},
  cheer: {l: [-8, -9], r: [8, -9]},
  hold: {l: [6, 8], r: [9, 7]},
};
/** 固定骨长两段 IK（够不着就收进可达范围，不拉长）。 */
const bone2 = (root: Pt, tip: Pt, a: number, b: number, bend: number): Pt => {
  let dx = tip[0] - root[0], dy = tip[1] - root[1];
  let d = Math.hypot(dx, dy);
  const lo = Math.abs(a - b) + 0.01, hi = a + b - 0.01;
  if (d < 1e-6) { dx = 0; dy = 1; d = lo; }
  const dd = clamp(d, lo, hi); dx = (dx / d) * dd; dy = (dy / d) * dd; d = dd;
  const along = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - along * along));
  const ux = dx / d, uy = dy / d;
  return [root[0] + along * ux - bend * h * uy, root[1] + along * uy + bend * h * ux];
};

type Act = {at: number; until?: number; to?: number; pose?: string; face?: string; look?: 1 | -1};
type Actor = {kind: 'actor'; x: number; y: number; look?: 1 | -1; pose?: string; face?: string; acc?: string[]; acts?: Act[]; color?: string};

const actorAt = (A: Actor, k: number, tSec: number, dur: number) => {
  let x = A.x, look = A.look ?? 1, pose = A.pose ?? 'idle', face = A.face ?? 'neutral', walk = -1;
  let prevPose = pose, poseT = -1;
  for (const a of [...(A.acts ?? [])].sort((p, q) => p.at - q.at)) {
    if (k < a.at) break;
    const end = a.until ?? Math.min(1, a.at + 0.25);
    if (a.to !== undefined) {
      const from = x;
      const u = clamp((k - a.at) / Math.max(1e-6, end - a.at));
      x = lerp(from, a.to, u);
      if (u < 1) { walk = (k - a.at) * dur / 30; look = a.to >= from ? 1 : -1; }
    }
    if (a.look) look = a.look;
    if (a.pose) { prevPose = pose; pose = a.pose; poseT = a.at; }
    if (a.face) face = a.face;
    if (a.until !== undefined && k >= a.until && a.pose) { prevPose = pose; pose = A.pose ?? 'idle'; poseT = a.until; }
  }
  const pu = poseT < 0 ? 1 : clamp((k - poseT) * dur / 6); // 6 帧摆好姿势
  const blink = ((tSec + rnd(A.x) * 3) % 3.6) > 3.47;
  return {x, look, pose, prevPose, pu, face, walk, blink};
};

const drawActor = (g: C2, A: Actor, s: ReturnType<typeof actorAt>) => {
  const groundY = A.y, look = s.look;
  // 走路：髋部上下 1 像素，两脚交替（支撑脚踩住不滑）
  const ph = s.walk >= 0 ? s.walk * 2 * Math.PI * 1.7 : 0;
  const bob = s.walk >= 0 ? Math.round(Math.abs(Math.sin(ph)) * 1) : 0;
  const hip: Pt = [s.x, groundY - 17.85 - bob];
  const sh: Pt = [hip[0], hip[1] - 12];
  const head: Pt = [sh[0], sh[1] - 8];
  const feet: Record<'l' | 'r', Pt> = s.walk >= 0
    ? {l: [hip[0] + Math.sin(ph) * 5 * look, groundY - Math.max(0, Math.cos(ph)) * 2], r: [hip[0] - Math.sin(ph) * 5 * look, groundY - Math.max(0, -Math.cos(ph)) * 2]}
    : {l: [hip[0] - 2, groundY], r: [hip[0] + 2, groundY]};
  const P0 = HANDS[s.prevPose] ?? HANDS.idle, P1 = HANDS[s.pose] ?? HANDS.idle;
  const hand = (side: 'l' | 'r'): Pt => {
    let [dx, dy] = [lerp(P0[side][0], P1[side][0], s.pu), lerp(P0[side][1], P1[side][1], s.pu)];
    if (s.walk >= 0 && s.pose === 'idle') { dx += Math.sin(ph + (side === 'l' ? 0 : Math.PI)) * 3; }
    return [sh[0] + dx * look, sh[1] + dy];
  };
  const limb = (pts: Pt[], far: boolean) => {
    poly(g, pts.map(([x, y]) => [x + 1, y] as Pt), LIMB_INK);
    poly(g, pts, far ? FAR : (A.color ?? WHITE));
  };
  // 远侧（右）先画
  for (const side of ['r', 'l'] as const) {
    const f = feet[side];
    const knee = bone2(hip, f, 9, 9, f[0] < hip[0] ? 1 : -1);
    limb([hip, knee, f], side === 'r');
    line(g, f[0] - 2, f[1], f[0] + 2, f[1], side === 'r' ? FAR : WHITE);
  }
  limb([hip, sh, [head[0], head[1] + 4]], false);
  const acc = A.acc ?? [];
  if (acc.includes('bag')) { line(g, sh[0] - 3 * look, sh[1], hip[0] + 3 * look, hip[1] - 1, '#8a5a2a'); g.fillStyle = '#a0682e'; g.fillRect(Math.round(hip[0] + 2 * look - 2), Math.round(hip[1] - 2), 4, 3); }
  if (acc.includes('scarf')) { g.fillStyle = '#c0392b'; g.fillRect(Math.round(sh[0] - 2), Math.round(sh[1] - 1), 5, 2); px(g, sh[0] - 2 * look, sh[1] + 2, '#c0392b'); }
  if (acc.includes('sword')) line(g, hip[0] - 3 * look, hip[1] - 1, hip[0] - 9 * look, hip[1] + 5, '#c9d1d9');
  for (const side of ['r', 'l'] as const) {
    const hnd = hand(side);
    const el = bone2(sh, hnd, 7.3, 7.3, side === 'r' ? -look : look);
    limb([sh, el, hnd], side === 'r');
  }
  // 头：外圈深色、内圈白，两只点眼（看向 look），表情
  const hx = Math.round(head[0]), hy = Math.round(head[1]);
  disc(g, hx, hy, 5, INK);
  disc(g, hx, hy, 4, WHITE);
  for (const ex of [-2, 2]) if (!s.blink) px(g, hx + ex + look, hy, INK); else line(g, hx + ex - 1 + look, hy, hx + ex + look, hy, INK);
  if (s.face === 'shock') { g.fillStyle = INK; g.fillRect(hx + look, hy + 2, 2, 2); }
  else if (s.face === 'happy') poly(g, [[hx - 2 + look, hy + 2], [hx - 1 + look, hy + 3], [hx + 1 + look, hy + 3], [hx + 2 + look, hy + 2]], INK);
  else if (s.face === 'sad') { poly(g, [[hx - 2 + look, hy + 3], [hx - 1 + look, hy + 2], [hx + 1 + look, hy + 2], [hx + 2 + look, hy + 3]], INK); line(g, hx - 3, hy - 2, hx - 1, hy - 3, INK); line(g, hx + 1, hy - 3, hx + 3, hy - 2, INK); }
  else line(g, hx - 1 + look, hy + 3, hx + 1 + look, hy + 3, INK);
  // 头上的配件
  if (acc.includes('crown')) { g.fillStyle = '#f2c14e'; g.fillRect(hx - 3, hy - 7, 7, 2); px(g, hx - 3, hy - 8, '#f2c14e'); px(g, hx, hy - 8, '#f2c14e'); px(g, hx + 3, hy - 8, '#f2c14e'); }
  if (acc.includes('guan')) { g.fillStyle = '#1d1d2b'; g.fillRect(hx - 2, hy - 8, 5, 3); g.fillRect(hx - 4, hy - 6, 9, 1); }
  if (acc.includes('bun')) { disc(g, hx - look, hy - 6, 2, '#1d1d2b'); }
  if (acc.includes('cap')) { g.fillStyle = '#3b6ea5'; g.fillRect(hx - 4, hy - 5, 8, 2); g.fillRect(hx + (look > 0 ? 2 : -6), hy - 4, 4, 1); }
  if (acc.includes('chef')) { g.fillStyle = WHITE; g.fillRect(hx - 3, hy - 9, 7, 4); px(g, hx - 4, hy - 8, WHITE); px(g, hx + 4, hy - 8, WHITE); }
};

// ---------------- 场景 ----------------
type Item = {kind: string; at?: number; until?: number; [k: string]: any};

const drawItem = (g: C2, it: Item, k: number, tSec: number, dur: number) => {
  switch (it.kind) {
    case 'sky': dither(g, it.y0 ?? 0, it.y1 ?? PH, it.top, it.bottom); break;
    case 'bricks': {
      const {x0, y0, x1, y1} = it, rh = it.rowH ?? 12, bw = it.brickW ?? 24, mortar = it.mortar ?? '#252a37';
      g.fillStyle = it.color ?? '#363c4e'; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      for (let ry = y0; ry < y1; ry += rh) {
        line(g, x0, ry, x1 - 1, ry, mortar);
        const off = ((ry - y0) / rh) % 2 ? bw / 2 : 0;
        for (let bx = x0 - off; bx < x1; bx += bw) if (bx >= x0) line(g, bx, ry, bx, Math.min(y1 - 1, ry + rh), mortar);
      }
      break;
    }
    case 'speckle': {
      const {x0, y0, x1, y1} = it;
      g.fillStyle = it.base; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const hv = (x * 73 + y * 131 + (x ^ y) * 17) % (it.mod ?? 79);
        if (hv === 0) px(g, x, y, it.light); else if (hv === 1) px(g, x, y, it.dark);
      }
      break;
    }
    case 'tiles': {
      const {y0, y1} = it, ln = it.line ?? '#383552';
      g.fillStyle = it.fill ?? '#252338'; g.fillRect(0, y0, PW, y1 - y0);
      for (let ry = y0; ry < y1; ry += 7) line(g, 0, ry, PW - 1, ry, ln);
      for (let gx = -28; gx < PW + 36; gx += 26) line(g, gx, y0, gx + (gx - PW / 2) / 3, y1 - 1, ln);
      break;
    }
    case 'rect': {
      if (it.fill) { g.fillStyle = it.fill; g.fillRect(Math.round(it.x), Math.round(it.y), Math.round(it.w), Math.round(it.h)); }
      if (it.line) { const x = Math.round(it.x), y = Math.round(it.y), w = Math.round(it.w) - 1, h = Math.round(it.h) - 1; poly(g, [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], it.line); }
      break;
    }
    case 'line': {
      const u = it.draw ? clamp((k - it.draw.at) / Math.max(1e-6, it.draw.until - it.draw.at)) : 1;
      if (u > 0) line(g, it.from[0], it.from[1], lerp(it.from[0], it.to[0], u), lerp(it.from[1], it.to[1], u), it.color ?? CREAM);
      break;
    }
    case 'circle': if (it.fill) disc(g, it.x, it.y, it.r, it.fill); if (it.line) ring(g, it.x, it.y, it.r, it.line); break;
    case 'sprite': {
      const v = keyed({x: it.x, y: it.y}, it.keys, k);
      (it.rows as string[]).forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.' && ch !== ' ' && it.pal?.[ch]) px(g, v.x + i, v.y + j, it.pal[ch]); }));
      break;
    }
    case 'actor': drawActor(g, it as Actor, actorAt(it as Actor, k, tSec, dur)); break;
    case 'text': {
      const s = String(it.text);
      const n = it.type ? Math.floor(clamp((k - (it.at ?? 0)) * dur / 30 / 0.07, 0, [...s].length)) : [...s].length;
      const shown = [...s].slice(0, n).join('');
      if (shown) text(g, shown, it.x, it.y, it.color ?? CREAM, it.align ?? 'left', it.shadow ?? true);
      if (it.type && n < [...s].length && Math.floor(tSec * 4) % 2 === 0) { g.fillStyle = it.color ?? CREAM; g.fillRect(Math.round(it.x + textWidth(shown) + 1), Math.round(it.y + 1), 1, 10); }
      break;
    }
    case 'button': {
      const {x0, y0, x1, y1} = it;
      const pressed = it.press !== undefined && k >= it.press && k < it.press + 8 / dur;
      const [face, hi, lo, groove] = it.mode === 'coral' ? ['#d98273', '#f3b5a8', '#7e3f38', '#2d1a1e'] : ['#5eb8c0', '#9be6e8', '#2d646c', '#192b34'];
      g.fillStyle = INK; g.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
      g.fillStyle = groove; g.fillRect(x0 + 1, y0 + 1, x1 - x0 - 1, y1 - y0 - 1);
      const sh = pressed ? 1 : 0, bx0 = x0 + 2, by0 = y0 + 2 + sh, bx1 = x1 - 2, by1 = y1 - 2 + sh;
      g.fillStyle = face; g.fillRect(bx0, by0, bx1 - bx0 + 1, by1 - by0 + 1);
      const [tc, bc] = pressed ? [lo, hi] : [hi, lo];
      line(g, bx0, by0, bx1, by0, tc); line(g, bx0, by0, bx0, by1, tc); line(g, bx0, by1, bx1, by1, bc); line(g, bx1, by0, bx1, by1, bc);
      if (it.label) text(g, it.label, (bx0 + bx1) / 2, (by0 + by1) / 2 - 6, it.mode === 'coral' ? '#121c24' : WHITE, 'center', it.mode !== 'coral');
      break;
    }
    case 'cursor': {
      const path = it.path as {at: number; x: number; y: number; click?: boolean}[];
      if (k < path[0].at) break;
      let x = path[0].x, y = path[0].y, click = false;
      for (let i = 1; i < path.length; i++) if (k >= path[i - 1].at) {
        const u = clamp((k - path[i - 1].at) / Math.max(1e-6, path[i].at - path[i - 1].at));
        const e = u * u * (3 - 2 * u);
        x = lerp(path[i - 1].x, path[i].x, e); y = lerp(path[i - 1].y, path[i].y, e);
        if (path[i].click && u >= 1 && (k - path[i].at) * dur < 6) click = true;
      }
      CURSOR.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '0') px(g, x + i, y + j + (click ? 1 : 0), ch === '1' ? INK : ch === '2' ? CREAM : '#b8b09c'); }));
      if (click) for (const [dx, dy] of [[-3, -2], [3, -3], [-3, 3]]) px(g, x + dx, y + dy, CREAM);
      break;
    }
    case 'rain': case 'snow': case 'stars': {
      const n = it.n ?? (it.kind === 'stars' ? 40 : 60), c = it.color ?? (it.kind === 'rain' ? '#7fa6c9' : it.kind === 'snow' ? WHITE : CREAM);
      for (let i = 0; i < n; i++) {
        const x0 = rnd(i * 3.3) * PW, y0 = rnd(i * 7.7) * PH;
        if (it.kind === 'stars') { if ((tSec * 2 + rnd(i) * 10) % 5 > 0.4) px(g, x0, y0 * 0.6, c); continue; }
        const sp = it.kind === 'rain' ? 140 : 16;
        const y = (y0 + tSec * sp * (0.8 + rnd(i) * 0.4)) % PH;
        const x = (x0 - (it.kind === 'rain' ? y * 0.3 : Math.sin(tSec + i) * 3) + PW) % PW;
        if (it.kind === 'rain') line(g, x, y, x - 1, y + 3, c); else px(g, x, y, c);
      }
      break;
    }
  }
};

export const PixelScene: React.FC<SceneProps> = ({f, dur, params}) => {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const [handle] = React.useState(() => delayRender('pixel font'));
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => { document.fonts.load('12px FusionPixel12', '中A').then(() => { setReady(true); continueRender(handle); }); }, [handle]);
  const k = clamp(f / Math.max(1, dur)), tSec = f / 30;
  React.useLayoutEffect(() => {
    const out = ref.current?.getContext('2d');
    if (!out || !ready) return;
    const stage = document.createElement('canvas');
    stage.width = PW; stage.height = PH;
    const g = stage.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.fillStyle = params.bg ?? '#29223e'; g.fillRect(0, 0, PW, PH);
    for (const it of (params.items ?? []) as Item[]) {
      if (it.at !== undefined && it.kind !== 'cursor' && k < it.at) continue;
      if (it.until !== undefined && k >= it.until) continue;
      drawItem(g, it, k, tSec, dur);
    }
    // 镜头：整数倍裁切放大（最近邻），像素格保持方正
    const cam = keyed({x: PW / 2, y: PH / 2, zoom: 1}, params.camera?.keys, k);
    const z = Math.max(1, Math.round(cam.zoom));
    const cw = PW / z, ch = PH / z;
    const cx = Math.round(clamp(cam.x - cw / 2, 0, PW - cw)), cy = Math.round(clamp(cam.y - ch / 2, 0, PH - ch));
    out.imageSmoothingEnabled = false;
    out.clearRect(0, 0, PW, PH);
    out.drawImage(stage, cx, cy, cw, ch, 0, 0, PW, PH);
  });
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <canvas ref={ref} width={PW} height={PH} style={{width: 1920, height: 1080, imageRendering: 'pixelated'}} />
    </AbsoluteFill>
  );
};
