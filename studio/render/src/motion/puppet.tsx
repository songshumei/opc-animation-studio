// 纸偶：画好的身体 / 头（图片，或代码画的圆头）+ 代码画的墨线四肢（两段 IK）。
// 改写自 b-code-motion-kit.drawPuppet 和 b6_puppet（姿势库 rest/reach/offer/receive/retract、手腕 IK、脚踩地）。
// 坐标：x/y 是两脚中间的落地点（画面坐标）；s 缩放；dir 1 朝右 / -1 朝左。所有长度按 s=1 时的像素写。
// B8 / B1 画好的角色：studio/tools/strip_limbs.py 把图上的手脚去掉、只留身子，并量出肩、胯、手脚长短、
// 线宽、球手、鞋，打出一行 puppet，手脚就由代码画、能走能跑能比划（view = "front" 正面站的身子）。
import React from 'react';
import {Img, staticFile} from 'remotion';
import {Bone2, clamp, fk2, ik2, lerp, rnd, seg} from './kit';
import {FaceSpec, FaceView} from './face';

type Pt = [number, number];
export type Act = {
  at: number; until?: number;           // 镜头比例
  pose?: string;                        // 手臂姿势（POSES 的名字），两只手
  left?: string; right?: string;        // 单独指定一只手的姿势
  reach?: Pt; hand?: 'left' | 'right';  // 手腕伸向这个画面点（IK），默认前手
  to?: number; walk?: boolean;          // 走到 x（脚下踩步），walk=false 则平移（滑）
  run?: boolean;                        // 和 to 一起：跑过去（步子大、手臂弯着甩、身子前倾）
  lean?: number;                        // 身子前倾（度，负 = 后仰），这一段里保持
  face?: string;                        // 表情：plain happy talk sad angry shock smug（代码头）/ heads 里的名字（图片头）
  talk?: boolean;                       // 说话：嘴一张一合（代码头）或在 heads.talk 和当前头之间切换
  tilt?: number;                        // 歪头（度）
  dir?: 1 | -1;                         // 转身
  jump?: number;                        // 起跳高度（像素），在这一段里跳一下
  ease?: string;
};
export type PuppetSpec = {
  id: string; x: number; y: number; s?: number; dir?: 1 | -1;
  // 身体：图片（透明底 PNG）。w 显示宽度；at = 图片里“髋部中点”的位置（0..1）
  body?: {src: string; w: number; at?: Pt; face?: FaceSpec; whole?: boolean; facing?: 1 | -1};  // facing = -1：图里的人朝左  // whole：图里带着头（strip_limbs 去掉手脚的整个人），不再画头；face：白面具脸眨眼 / 看 / 说话（acts 的 talk 让嘴动）
  arms?: 'both' | 'front';                  // front：只画前面那只手（另一只留在身体图上）
  view?: 'side' | 'front';                   // front：正面站的身子，两只手都画在身子前面，作揖 / 捧 / 抱臂改成正面的样子
  foot?: {w: number; h: number; color?: string};  // 鞋（不写就是一小团墨）
  head?: {src: string; w: number; at?: Pt};  // at = 图片里“脖子”位置
  heads?: Record<string, string>;            // 表情 → 头像图片
  // 没有图片时代码画：圆头 + 袍子
  headR?: number; robe?: string; skin?: string;
  ink?: string; lw?: number;                 // 四肢墨线颜色 / 粗细
  hand?: 'round' | 'glove' | 'skin' | 'mitten' | 'none'; handR?: number;
  arm?: Pt; leg?: Pt;                        // 上下两段长度
  shoulder?: Pt;                             // [半宽, 离脚高度]
  hip?: Pt;                                  // [半宽, 离脚高度]
  acts?: Act[];
  hold?: {left?: string; right?: string};    // 手里拿的道具图片（跟着手走）
  holdW?: number;
  style?: 'ink' | 'pictogram';               // pictogram = B3 老电视里的圆润白色图标人（空白圆头、粗圆四肢、远侧肢体灰色）
  field?: string;                            // pictogram 用：背景色（前手和身体之间留一道这个颜色的缝）
};

// 手臂姿势：[上臂角, 肘弯]（度；0 = 竖直向下，正 = 朝面向的前方）。前手 front / 后手 back 各一组。
const POSES: Record<string, {front: Pt; back: Pt}> = {
  rest: {front: [12, 8], back: [-10, -6]},
  reach: {front: [78, 10], back: [-14, -10]},      // 伸手去够
  offer: {front: [62, 38], back: [-12, -8]},       // 递出（掌心朝上那种弯）
  receive: {front: [70, 22], back: [55, 30]},      // 双手接
  retract: {front: [35, 95], back: [-10, -8]},     // 缩回（中途点）
  point: {front: [95, 0], back: [-12, -8]},
  wave: {front: [150, 30], back: [-12, -8]},
  cheer: {front: [165, 10], back: [-165, -10]},
  shrug: {front: [60, -95], back: [-60, 95]},
  hips: {front: [35, -110], back: [-35, 110]},     // 叉腰
  think: {front: [35, 140], back: [45, 75]},       // 托腮
  cross: {front: [50, 90], back: [50, 95]},        // 抱臂
  hold: {front: [40, 55], back: [48, 50]},         // 两手捧着
  bow: {front: [40, 50], back: [48, 46]},          // 作揖
  fist: {front: [150, 25], back: [-40, -100]},
  facepalm: {front: [125, 100], back: [-10, -6]},
  headhold: {front: [140, 150], back: [-140, -150]},
};
// 正面站的身子：手往身前收（前手负角 = 往身体中间）
const FRONT_POSES: Record<string, {front: Pt; back: Pt}> = {
  bow: {front: [12, -112], back: [-12, 112]},      // 拱手：两手在胸前合在一起
  hold: {front: [6, -82], back: [-6, 82]},         // 两手捧在身前
  cross: {front: [16, -128], back: [-16, 128]},    // 抱臂
  receive: {front: [40, -30], back: [-40, 30]},    // 两手往前伸开接
  offer: {front: [30, -70], back: [-12, -8]},
  think: {front: [18, -150], back: [-12, -8]},     // 手托下巴
  run: {front: [-30, 80], back: [30, -80]},
};
let VIEW: 'side' | 'front' = 'side';
const armPose = (name?: string) => (VIEW === 'front' && name && FRONT_POSES[name]) || POSES[name ?? 'rest'] || POSES.rest;

const TRANS = 0.06; // 姿势切换用的时长（占镜头比例的默认值，实际按 0.35 秒算）

export type Rig = {
  x: number; y: number; s: number; dir: 1 | -1; hipY: number; shY: number; lean: number;
  arms: {front: Bone2; back: Bone2}; legs: {front: Bone2; back: Bone2};
  head: {x: number; y: number; tilt: number; face: string; talkOpen: number; blink: boolean};
  hands: {left: Pt; right: Pt};
};

/** 这一帧的骨架（纯计算，道具挂手、碰撞判断都用它）。k = 镜头比例 0..1，tSec = 镜头内秒数，dur = 镜头帧数。 */
export const rigAt = (p: PuppetSpec, k: number, tSec: number, dur: number): Rig => {
  const s = p.s ?? 1;
  VIEW = p.view ?? 'side';
  const acts = [...(p.acts ?? [])].sort((a, b) => a.at - b.at);
  const tr = Math.max(TRANS, 0.35 * 30 / Math.max(1, dur)); // 0.35 秒
  // ---- 位置：走路 / 平移 ----
  let x = p.x, dir: 1 | -1 = p.dir ?? 1, walking = false, running = false, walkPh = 0, jumpY = 0;
  for (const a of acts) {
    if (a.dir !== undefined && k >= a.at) dir = a.dir;
    if (a.to !== undefined) {
      const end = a.until ?? Math.min(1, a.at + 0.3);
      const from = x;
      const u = seg(k, a.at, end, a.walk === false ? (a.ease ?? 'inOut') : 'linear');
      if (k >= a.at && k < end && a.walk !== false) { walking = true; running = !!a.run; walkPh = (k - a.at) * dur / 30 * 2 * Math.PI * (a.run ? 2.6 : 1.6); }
      if (k >= a.at && a.to !== from && a.dir === undefined) dir = a.to > from ? 1 : -1;
      x = lerp(from, a.to, u);
    }
    if (a.jump && k >= a.at && k < (a.until ?? a.at + 0.15)) {
      const u = (k - a.at) / ((a.until ?? a.at + 0.15) - a.at);
      jumpY = -Math.sin(u * Math.PI) * a.jump * s;
    }
  }
  // ---- 手臂姿势：在动作之间平滑过渡 ----
  const sideAt = (which: 'front' | 'back'): Pt => {
    let cur = armPose('rest')[which], prev = cur, t0 = -1, e: string | undefined;
    for (const a of acts) {
      if (k < a.at) break;
      const frontName = dir === 1 ? a.right : a.left, backName = dir === 1 ? a.left : a.right;
      const name = which === 'front' ? frontName ?? a.pose : backName ?? a.pose;
      if (!name) continue;
      prev = cur; cur = armPose(name)[which]; t0 = a.at; e = a.ease;
      if (a.until !== undefined && k >= a.until) { prev = cur; cur = armPose('rest')[which]; t0 = a.until; } // 动作结束，放下
    }
    const u = t0 < 0 ? 1 : seg(k, t0, t0 + tr, e ?? 'smooth');
    return [lerp(prev[0], cur[0], u), lerp(prev[1], cur[1], u)];
  };
  const [shW, shH] = p.shoulder ?? [22, 168];
  const [hpW, hpH] = p.hip ?? [14, 92];
  const [a1, a2] = p.arm ?? [48, 46];
  const [l1, l2] = p.leg ?? [48, 48];
  const LL = l1 + l2, front = VIEW === 'front';
  const bob = walking ? Math.abs(Math.sin(walkPh)) * LL * (running ? 0.16 : 0.07) * s : Math.sin(tSec * 2.1 + p.x) * 1.2 * s; // 走路颠 / 呼吸
  const y = p.y + jumpY;
  const hipY = y - hpH * s - bob;
  // 前倾：身子绕胯转，肩跟着转（手不会脱开）
  let lean = walking ? (running ? 9 : 2.5) : 0;
  {
    let cur = 0, prev = 0, t0 = -1;
    for (const a of acts) {
      if (k < a.at) break;
      if (a.lean === undefined) continue;
      prev = cur; cur = a.lean; t0 = a.at;
      if (a.until !== undefined && k >= a.until) { prev = cur; cur = 0; t0 = a.until; }
    }
    lean += t0 < 0 ? 0 : lerp(prev, cur, seg(k, t0, t0 + tr, 'smooth'));
  }
  const lr = (lean * dir * Math.PI) / 180;
  const shAt = (side: number): Pt => {
    const dx = side * shW * s * 0.6, dy = -(shH - hpH) * s;
    return [x + dx * Math.cos(lr) - dy * Math.sin(lr), hipY + dx * Math.sin(lr) + dy * Math.cos(lr)];
  };
  const shY = shAt(0)[1];
  // 腿：落地点固定（或走路时前后交替），膝盖用 IK
  const leg = (side: 1 | -1): Bone2 => {
    const hx = x + side * hpW * s;
    const ground = y - (p.foot ? p.foot.h * 0.5 * s : 0);
    let fx = x + side * (front ? hpW * 2 + 2 : hpW + 4) * s, fy = ground;  // 正面：胯在袍子里，脚分开站
    if (walking) {
      const ph = walkPh + (side === 1 ? 0 : Math.PI);
      if (!front) fx = x + Math.sin(ph) * LL * (running ? 0.62 : 0.36) * s * dir;
      fy = ground - Math.max(0, -Math.cos(ph)) * LL * (running ? 0.4 : 0.2) * s;
    } else if (jumpY < -1) fy = ground + jumpY * 0.35;  // 跳起来时收脚
    return ik2(hx, hipY, fx, fy, l1 * s, l2 * s, front ? -side : -dir);
  };
  // 前手 / 后手：front 在面向那一侧
  const arm = (which: 'front' | 'back'): Bone2 => {
    const side = which === 'front' ? dir : -dir;
    const [sx, shYs] = shAt(side);
    const [ua, ub] = sideAt(which);
    let b = fk2(sx, shYs, ua, ub, a1 * s, a2 * s, dir);
    if (walking && !acts.some((a) => k >= a.at && (a.until === undefined || k < a.until) && (a.pose || a.left || a.right))) {
      const sw = Math.sin(walkPh + (which === 'front' ? Math.PI : 0)) * (running ? 60 : 38);
      b = front ? fk2(sx, shYs, ua + (which === 'front' ? 1 : -1) * (8 + sw * 0.4), ub, a1 * s, a2 * s, dir)
        : fk2(sx, shYs, ua + sw + (running ? 15 : 0), ub + (running ? 75 : 6), a1 * s, a2 * s, dir);
    }
    // 伸手够一个点：在动作时段里用 IK 把手腕送过去
    for (const a of acts) {
      if (!a.reach || k < a.at || (a.until !== undefined && k >= a.until + tr)) continue;
      const wantFront = (a.hand ?? (dir === 1 ? 'right' : 'left')) === (dir === 1 ? 'right' : 'left');
      if ((which === 'front') !== wantFront) continue;
      const tgt = ik2(sx, shYs, a.reach[0], a.reach[1], a1 * s, a2 * s, dir === 1 ? -1 : 1);
      const u = a.until !== undefined && k >= a.until ? 1 - seg(k, a.until, a.until + tr, 'smooth') : seg(k, a.at, a.at + tr * 1.5, 'smooth');
      const m = (q: keyof Bone2) => lerp(b[q] as number, tgt[q] as number, u);
      b = {x0: sx, y0: shYs, mx: m('mx'), my: m('my'), x1: m('x1'), y1: m('y1'), fore: Math.atan2(m('y1') - m('my'), m('x1') - m('mx'))};
    }
    return b;
  };
  const arms = {front: arm('front'), back: arm('back')};
  const legs = {front: leg(dir), back: leg(-dir as 1 | -1)};
  // 头：表情、说话、眨眼
  let face = 'plain', talk = false, tilt = 0;
  for (const a of acts) if (k >= a.at && (a.until === undefined || k < a.until)) {
    if (a.face) face = a.face;
    if (a.talk !== undefined) talk = a.talk;
    if (a.tilt !== undefined) tilt = a.tilt;
  }
  const talkOpen = talk ? Math.max(0, Math.sin(tSec * 13 + Math.sin(tSec * 5) * 2)) : 0;
  const bt = (tSec + rnd(p.x) * 3) % 3.4;
  const blink = bt > 3.25;
  const hands = dir === 1 ? {right: [arms.front.x1, arms.front.y1] as Pt, left: [arms.back.x1, arms.back.y1] as Pt}
    : {left: [arms.front.x1, arms.front.y1] as Pt, right: [arms.back.x1, arms.back.y1] as Pt};
  return {x, y, s, dir, hipY, shY, lean, arms, legs, head: {x, y: shY - 6 * s, tilt: tilt + (walking ? Math.sin(walkPh) * 2 : 0), face, talkOpen, blink}, hands};
};

const limb = (b: Bone2, ink: string, lw: number, key: string) => (
  <path key={key} d={`M${b.x0},${b.y0} Q${b.mx},${b.my} ${b.mx},${b.my} L${b.x1},${b.y1}`} stroke={ink} strokeWidth={lw} fill="none" strokeLinecap="round" strokeLinejoin="round" />
);

const Hand: React.FC<{b: Bone2; style: string; r: number; ink: string; lw: number; skin: string}> = ({b, style, r, ink, lw, skin}) => {
  if (style === 'none') return null;
  const fill = style === 'skin' ? skin : style === 'mitten' ? ink : '#faf8f4';
  const deg = (b.fore * 180) / Math.PI;
  if (style === 'glove') return <ellipse cx={b.x1} cy={b.y1} rx={r * 1.15} ry={r * 0.95} transform={`rotate(${deg} ${b.x1} ${b.y1})`} fill={fill} stroke={ink} strokeWidth={Math.max(2.5, lw * 0.55)} />;
  if (style === 'mitten') return <ellipse cx={b.x1} cy={b.y1} rx={r * 0.95} ry={r * 0.75} transform={`rotate(${deg} ${b.x1} ${b.y1})`} fill={fill} />;
  return <circle cx={b.x1} cy={b.y1} r={r * 0.8} fill={fill} stroke={ink} strokeWidth={Math.max(2.2, lw * 0.5)} />;
};

/** 代码画的圆头 + 简单表情（没有头像图片时用）。 */
const DrawnHead: React.FC<{r: number; face: string; open: number; blink: boolean; ink: string; dir: number}> = ({r, face, open, blink, ink, dir}) => {
  const ex = dir * r * 0.18, k = r / 34;
  const eyes = blink || face === 'happy'
    ? <path d={face === 'happy' && !blink ? `M${ex - 13 * k},${-3 * k} q${5 * k},${-6 * k} ${10 * k},0 M${ex + 3 * k},${-3 * k} q${5 * k},${-6 * k} ${10 * k},0` : `M${ex - 13 * k},${-3 * k} h${9 * k} M${ex + 4 * k},${-3 * k} h${9 * k}`} stroke={ink} strokeWidth={2.6 * k} fill="none" strokeLinecap="round" />
    : face === 'shock' ? <g fill="#fff" stroke={ink} strokeWidth={2.4 * k}><circle cx={ex - 8 * k} cy={-4 * k} r={5.5 * k} /><circle cx={ex + 8 * k} cy={-4 * k} r={5.5 * k} /><circle cx={ex - 8 * k} cy={-4 * k} r={1.6 * k} fill={ink} /><circle cx={ex + 8 * k} cy={-4 * k} r={1.6 * k} fill={ink} /></g>
    : <g fill={ink}><ellipse cx={ex - 8 * k} cy={-4 * k} rx={2.8 * k} ry={face === 'smug' ? 2 * k : 4.6 * k} /><ellipse cx={ex + 8 * k} cy={-4 * k} rx={2.8 * k} ry={face === 'smug' ? 2 * k : 4.6 * k} /></g>;
  const brows = face === 'angry' ? <path d={`M${ex - 14 * k},${-14 * k} l${10 * k},${4 * k} M${ex + 14 * k},${-14 * k} l${-10 * k},${4 * k}`} stroke={ink} strokeWidth={2.6 * k} strokeLinecap="round" />
    : face === 'sad' ? <path d={`M${ex - 14 * k},${-10 * k} l${10 * k},${-4 * k} M${ex + 14 * k},${-10 * k} l${-10 * k},${-4 * k}`} stroke={ink} strokeWidth={2.6 * k} strokeLinecap="round" /> : null;
  const my = 10 * k;
  const mouth = open > 0.05 || face === 'shock'
    ? <ellipse cx={ex + k} cy={my + 1 * k} rx={5 * k} ry={(face === 'shock' ? 7 : 1.5 + open * 6) * k} fill={ink} />
    : face === 'happy' ? <path d={`M${ex - 8 * k},${my - 2 * k} q${8 * k},${10 * k} ${16 * k},0`} stroke={ink} strokeWidth={2.6 * k} fill="none" strokeLinecap="round" />
    : face === 'sad' || face === 'angry' ? <path d={`M${ex - 7 * k},${my + 4 * k} q${7 * k},${-7 * k} ${14 * k},0`} stroke={ink} strokeWidth={2.6 * k} fill="none" strokeLinecap="round" />
    : face === 'smug' ? <path d={`M${ex - 6 * k},${my} q${8 * k},${4 * k} ${13 * k},${-4 * k}`} stroke={ink} strokeWidth={2.6 * k} fill="none" strokeLinecap="round" />
    : <path d={`M${ex - 5 * k},${my} h${11 * k}`} stroke={ink} strokeWidth={2.6 * k} strokeLinecap="round" />;
  return <g><circle r={r} fill="#fdfbf7" stroke={ink} strokeWidth={3 * k} />{brows}{eyes}{mouth}</g>;
};

const src = (p: string) => (/^(https?:|data:|\/)/.test(p) ? p : staticFile(p));

/** B3 图标人（改写自 b3_crt_engine.draw_b3_human）：空白圆头和身体之间有缝，四肢是粗圆头的线，远侧手脚灰，前手外面描一圈底色，和身体分开。 */
const Pictogram: React.FC<{p: PuppetSpec; rig: Rig}> = ({p, rig}) => {
  const s = rig.s, WHITE = '#f6f9fc', MID = '#a6b2be', field = p.field ?? '#040608';
  const pl = (b: Bone2) => `M${b.x0},${b.y0} L${b.mx},${b.my} L${b.x1},${b.y1}`;
  const torsoTop = rig.shY - 10 * s, torsoBot = rig.hipY + 8 * s;
  return (
    <svg width={1920} height={1080} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}}>
      <path d={pl(rig.legs.back)} stroke={MID} strokeWidth={13 * s} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={pl(rig.arms.back)} stroke={MID} strokeWidth={10.5 * s} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={pl(rig.legs.front)} stroke={WHITE} strokeWidth={13.5 * s} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <rect x={rig.x - 14 * s} y={torsoTop} width={28 * s} height={torsoBot - torsoTop} rx={12 * s} fill={WHITE} />
      <circle cx={rig.head.x} cy={torsoTop - 26 * s} r={18.5 * s} fill={WHITE} />
      <path d={pl(rig.arms.front)} stroke={field} strokeWidth={15.5 * s} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={pl(rig.arms.front)} stroke={WHITE} strokeWidth={10.5 * s} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

/** 画一个纸偶（返回绝对定位的 SVG + 图片层）。 */
export const Puppet: React.FC<{p: PuppetSpec; rig: Rig; k?: number; tSec?: number; dur?: number}> = ({p, rig, k = 0, tSec = 0, dur = 90}) => {
  if (p.style === 'pictogram') return <Pictogram p={p} rig={rig} />;
  const ink = p.ink ?? '#1b1918', lw = (p.lw ?? 6) * rig.s, handR = (p.handR ?? 10) * rig.s, skin = p.skin ?? '#f2c9a5';
  const hs = p.hand ?? 'round';
  const flip = rig.dir !== (p.body?.facing ?? 1);
  const imgAt = (im: {src: string; w: number; at?: Pt; face?: FaceSpec}, cx: number, cy: number, rot = 0, key = '') => {
    const [ax, ay] = im.at ?? [0.5, 0.5];
    const st: React.CSSProperties = {position: 'absolute', left: cx, top: cy, width: im.w * rig.s,
      transform: `translate(${-ax * 100}%, ${-ay * 100}%) rotate(${rot}deg) scaleX(${flip ? -1 : 1})`, transformOrigin: `${ax * 100}% ${ay * 100}%`};
    if (!im.face) return <Img key={key} src={src(im.src)} style={st} />;
    // 说话：acts 里 talk = true 的时段，嘴一张一合
    const talk: [number, number][] = [];
    for (const a of p.acts ?? []) if (a.talk) talk.push([a.at, a.until ?? 1]);
    const F = {...im.face, talk: im.face.talk ?? talk};
    return (
      <div key={key} style={st}>
        <Img src={src(im.src)} style={{width: '100%', display: 'block'}} />
        <FaceView F={F} w={im.w * rig.s} k={k} tSec={tSec} dur={dur} seed={p.x * 0.37} idle />
      </div>
    );
  };
  const shoe = (b: Bone2, key: string) => p.foot
    ? <ellipse key={key} cx={b.x1 + (p.view === 'front' ? 0 : rig.dir * p.foot.w * 0.18 * rig.s)} cy={b.y1} rx={p.foot.w * 0.5 * rig.s} ry={p.foot.h * 0.5 * rig.s}
        fill={p.foot.color ?? ink} stroke={ink} strokeWidth={Math.max(1.5, lw * 0.35)} />
    : <ellipse key={key} cx={b.x1 + rig.dir * 6 * rig.s} cy={b.y1} rx={11 * rig.s} ry={5 * rig.s} fill={ink} />;
  const frontView = p.view === 'front';
  const bodyY = rig.hipY;
  const headSrc = p.head && (p.heads?.[rig.head.talkOpen > 0.45 ? 'talk' : rig.head.face] ?? p.heads?.[rig.head.face] ?? p.head.src);
  const held = (side: 'left' | 'right', b: Bone2) => {
    const h = p.hold?.[side];
    if (!h) return null;
    return <Img key={'h' + side} src={src(h)} style={{position: 'absolute', left: b.x1, top: b.y1, width: (p.holdW ?? 80) * rig.s, transform: `translate(-50%, -70%) scaleX(${flip ? -1 : 1})`}} />;
  };
  const sideOf = (which: 'front' | 'back'): 'left' | 'right' => (which === 'front') === (rig.dir === 1) ? 'right' : 'left';
  const svgBox = (children: React.ReactNode, key: string) => (
    <svg key={key} width={1920} height={1080} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}}>{children}</svg>
  );
  const r = (p.headR ?? 34) * rig.s;
  return (
    <>
      {/* 后手、后腿在身体后面 */}
      {svgBox(<>{limb(rig.legs.back, ink, lw, 'lb')}{!frontView && p.arms !== 'front' && <>{limb(rig.arms.back, ink, lw, 'ab')}<Hand b={rig.arms.back} style={hs} r={handR} ink={ink} lw={lw} skin={skin} /></>}</>, 'back')}
      {!frontView && p.arms !== 'front' && held(sideOf('back'), rig.arms.back)}
      {svgBox(<>{limb(rig.legs.front, ink, lw, 'lf')}{shoe(rig.legs.back, 'fb')}{shoe(rig.legs.front, 'ff')}</>, 'legs')}
      {/* 身体 */}
      {p.body ? imgAt(p.body, rig.x, bodyY, rig.lean * rig.dir, 'body')
        : svgBox(p.robe
          ? <path d={`M${rig.x - 20 * rig.s},${rig.shY + 4 * rig.s} Q${rig.x},${rig.shY - 6 * rig.s} ${rig.x + 20 * rig.s},${rig.shY + 4 * rig.s} L${rig.x + 30 * rig.s},${bodyY + 14 * rig.s} Q${rig.x},${bodyY + 22 * rig.s} ${rig.x - 30 * rig.s},${bodyY + 14 * rig.s} Z`} fill={p.robe} stroke={ink} strokeWidth={lw * 0.55} strokeLinejoin="round" />
          : <line x1={rig.x} y1={rig.hipY} x2={rig.x} y2={rig.shY - 4 * rig.s} stroke={ink} strokeWidth={lw} strokeLinecap="round" />, 'body')}
      {/* 头 */}
      {p.body?.whole ? null : p.head && headSrc ? imgAt({...p.head, src: headSrc}, rig.head.x, rig.head.y, rig.head.tilt * rig.dir, 'head')
        : svgBox(<g transform={`translate(${rig.head.x},${rig.head.y - r * 0.92}) rotate(${rig.head.tilt * rig.dir})`}>
            <DrawnHead r={r} face={rig.head.face} open={rig.head.talkOpen} blink={rig.head.blink} ink={ink} dir={rig.dir} /></g>, 'head')}
      {/* 前手在最前（正面站的身子：两只手都在前面） */}
      {frontView && svgBox(<>{limb(rig.arms.back, ink, lw, 'ab')}<Hand b={rig.arms.back} style={hs} r={handR} ink={ink} lw={lw} skin={skin} /></>, 'back2')}
      {frontView && held(sideOf('back'), rig.arms.back)}
      {svgBox(<>{limb(rig.arms.front, ink, lw, 'af')}<Hand b={rig.arms.front} style={hs} r={handR} ink={ink} lw={lw} skin={skin} /></>, 'front')}
      {held(sideOf('front'), rig.arms.front)}
    </>
  );
};

export const POSE_NAMES = Object.keys(POSES);
export {clamp};
