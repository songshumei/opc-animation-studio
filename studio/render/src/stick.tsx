// 火柴人 template ("stick"): flat 2D explainer look — clean pastel backgrounds, thin dark outlines, stick figures
// with round white heads. Everything is drawn here in SVG, so every shot looks the same and costs nothing.
//
// params (shot toml [params]):
//   bg      = "sky" | "room" | "dark" | "hall" | "paper" | "field" | "plain" | "wall" | "river" | "mountain" | "night" | "temple" | "palace"
//   props   = [{kind, x, y, s?, at?, until?, ...}]  y = base (ground); at = pop-in time; until = gone from then on
//             tree house hill table(w) throne chair(text="big") banner(text) plaque(text) bars(w,n)
//             flag(text,color) ding(n) boat horse chariot slips(text) box altar beacon(lit) bow axe cart wheat(n)
//             board(text,color) mapboard(w, h?, marks=[{x,y,text,at?,color?}], x/y 0..1 inside the board; map = {hexmap params} is
//             different: no board, the real territory map fills the whole frame in place of bg, flipping through the years, and the
//             figures stand in front of it; its x/y/w are ignored. The year plaque goes to the side with fewer figures. see hexmap.tsx) crowd(n,w,color?) fire star(color?)
//             footprint sheep bird(color: gold = 凤凰) ice baby
//             dir = -1 flips horse chariot boat cart bow axe sheep bird
//   bounce  = 1                                      动作弹性: 0 plain ease, 1 default (overshoot, wind-up, squash; walks lean back before and carry on after), up to 1.5
//   twos    = true                                   animate figures "on twos" (12 poses a second, hand-drawn rhythm)
//   q       = true                                   Q版 (chibi) for every actor: big head, short body (~2.2 heads tall)
//   figure  = "cover"（项目 project.toml [defaults] figure 统一设）   封面风格小人：大白圆头粗描边、发髻或官帽、汉服袍子、白色圆手、短粗腿和靴子
//   actors  = [{name?, x, y?, s?, dir?, look?, color?, z?, tag?, q?, acc?, acts = [{at, pose?, face?, to?, move?, hold?}]}]
//             pose: stand point hold throwback throw cheer shrug bow kneel sit sad angry fist dust fall headhold
//                   gong (作揖) pray (跪拜) run (跑, cycles) think (托腮) facepalm shoot (拉弓, holds a bow)
//             hold: "baby" or a prop kind (bow axe flag slips box board ding fire star wheat) carried in the front hand
//             look: bun boss king woman stick suit | tianzi (冕旒) zhuhou (诸侯冠) general (头盔) farmer (斗笠) scholar (儒巾)
//             costume = "战国·士兵甲" (library/costumes.toml) dresses anybody; asset + look = a character card and one of its looks
//                   (always drawn as the cover figure; drawing: chibi.tsx, names: pipeline/cards.py)
//             acc:  ["shades" 墨镜, "chain" 金链子, "beard" 胡子（男）, "old" 老人（男：白长须；woman：白发）, "headband" 红头巾, "cape" 红披风, "jade" 玉佩]     face: plain happy smug angry sad shock talk dead cry
//   fx      = [{at, kind: "puff" | "bang" | "lines" | "cloud" | "!" | "?" | "sweat" | "whisper", x, y, s?}]
//   flyers  = [{kind: "baby" | any prop kind (star bird box …), from: [x,y], to: [x,y], at, len, arc?, s?, color?}]  gone after len unless stay = true; dir = -1 faces left
// times (at, len, move) are fractions of the shot (0..1).
// y below the ground line (860) is squeezed by half when drawn (StickScene), so feet stay above the subtitles.
import React, {createContext, useContext} from 'react';
/** true when the 鲜明配色 (palette = "vivid") is on: figures then cast a fuller, softer shadow */
const VividCtx = createContext(false);
import {AbsoluteFill, Easing, interpolate} from 'remotion';
import {BigFxView, BIG_FX, UNDER_FX, TearMap} from './bigfx';
import {FONT, SceneProps} from './theme';
import {isLatin} from './subsplit';
import {HexMapView, useMapPoint} from './hexmap';
import {Costume, Look} from './wardrobe';
import {CardFaceOver, CardFaceUnder, CardHat, DressedArm, DressedBody, DressedCape} from './chibi';

// 火柴人词汇 (the names a shot may use), one line each: pipeline/fxlib.py --check compares them with the catalog
// library/effects/stick.toml, and build.py refuses names that are not there. Add a name here AND in the catalog
// when you draw something new below.
export const STICK_BG = ['sky', 'white', 'dark', 'room', 'hall', 'paper', 'field', 'plain', 'wall', 'river', 'mountain', 'night', 'temple', 'palace', 'bagua'];
export const STICK_PROPS = ['tree', 'house', 'hill', 'table', 'throne', 'chair', 'banner', 'plaque', 'bars', 'crowd', 'mapboard', 'flag', 'ding', 'boat', 'horse', 'chariot', 'slips', 'box', 'altar', 'beacon', 'bow', 'axe', 'cart', 'wheat', 'board', 'fire', 'footprint', 'sheep', 'bird', 'ice', 'baby', 'ligui', 'hezun', 'copper', 'fish', 'hoe', 'rod', 'qin', 'bowl', 'bed', 'bomb', 'lutai', 'leaf', 'star', 'glyph', 'phoenix'];
export const STICK_POSES = ['stand', 'point', 'hold', 'throwback', 'throw', 'cheer', 'shrug', 'bow', 'kneel', 'sit', 'sad', 'angry', 'fist', 'dust', 'fall', 'headhold', 'gong', 'pray', 'run', 'think', 'facepalm', 'shoot'];
export const STICK_FACES = ['plain', 'happy', 'smug', 'angry', 'sad', 'shock', 'talk', 'dead', 'cry'];
export const STICK_LOOKS = ['stick', 'bun', 'boss', 'king', 'woman', 'suit', 'tianzi', 'zhuhou', 'general', 'farmer', 'scholar'];
const OLD_HAIR = '#d8d8d8';
export const STICK_ACC = ['shades', 'chain', 'beard', 'old', 'headband', 'cape', 'jade'];
export const STICK_FX = ['puff', 'bang', 'lines', 'cloud', '!', '?', 'sweat', 'whisper', 'slash', 'tear', 'stampword', 'candle', 'lightning', 'arrow', 'blaze', 'doorburst', 'wallfall', 'flood'];  // 后 8 个在 bigfx.tsx

const INK = '#2b2b33';
const GROUND = 860; // 地面线（各背景的地平线都在这里）
const LW = 7;

// ---------------- poses: joint angles in degrees (0 = straight down, + = toward facing direction) ----------------
type Pose = {la: number; lf: number; ra: number; rf: number; ll: number; ls: number; rl: number; rs: number; lean: number; dy: number; rot: number};
const P = (o: Partial<Pose>): Pose => ({la: -14, lf: 0, ra: 14, rf: 0, ll: -8, ls: 0, rl: 8, rs: 0, lean: 0, dy: 0, rot: 0, ...o});
const POSES: Record<string, Pose> = {
  stand: P({}),
  point: P({ra: 95, rf: 0}),
  hold: P({la: 40, lf: 60, ra: 50, rf: 55}),
  throwback: P({ra: -150, rf: -20, la: 30, lean: -8}),
  throw: P({ra: 120, rf: 10, la: -30, lean: 10, ll: -20, rl: 18}),
  cheer: P({la: -160, ra: 160, lf: -10, rf: 10}),
  shrug: P({la: -70, lf: 90, ra: 70, rf: -90}),
  bow: P({la: 20, ra: 30, lean: 38, dy: 6}),
  kneel: P({ll: 24, ls: -118, rl: 18, rs: -112, la: 10, ra: 20, dy: 62, lean: 6}),  // 跪坐: thighs slanting forward, shins flat behind
  sit: P({ll: 85, ls: -85, rl: 85, rs: -85, dy: 52, la: 20, lf: 30, ra: 20, rf: 30}),
  sad: P({la: -6, ra: 6, lean: 12, dy: 4}),
  angry: P({la: -40, lf: 110, ra: 40, rf: -110}),
  fist: P({ra: 150, rf: 20, la: -40, lf: 110}),
  dust: P({la: 50, lf: 70, ra: 55, rf: 65}),
  fall: P({rot: -88, la: -100, ra: 100, ll: -20, rl: 20}),
  headhold: P({la: -140, lf: 150, ra: 140, rf: -150}),
  gong: P({la: 62, lf: 62, ra: 70, rf: 52, lean: 14, dy: 2}),                                  // 作揖: hands cupped in front, slight bow
  pray: P({ll: -35, ls: -100, rl: -40, rs: -96, la: 40, lf: 20, ra: 46, rf: 16, dy: 55, lean: 45}),  // 跪拜: knees down, shins flat behind, bowed (legs counter the lean: lean turns them too)
  run: P({ll: 48, ls: 20, rl: -36, rs: 70, la: -55, lf: 70, ra: 70, rf: 80, lean: 16}),      // cycled in actorAt
  think: P({ra: 28, rf: 152, la: 52, lf: 78, lean: -4}),                                       // 托腮: hand at the chin, other arm across
  facepalm: P({ra: 128, rf: 93, la: -10, lean: 10, dy: 3}),                                         // hand over the face
  shoot: P({ra: 90, rf: 0, la: 92, lf: -165, lean: -6, ll: -22, rl: 18}),                      // 拉弓: front arm out, back hand at the chest
};
// ---------------- motion ----------------
// Pose changes are springs, not linear slides: the body leads and the limbs follow a few frames later
// (overlap), big moves wind up the other way first (anticipation) and overshoot a little before settling.
// Each change also squashes and stretches the whole figure, and the head lags behind body turns (follow-through).
// `bounce` (shot param, default 1) scales all of it: 0 = the old plain ease, 1.5 = rubbery.
const DELAY: Record<keyof Pose, number> = {lean: 0, dy: 0, rot: 0, ll: 2, rl: 2, ls: 3, rs: 3, la: 3, ra: 3, lf: 7, rf: 7};
const ANTIC = 7;  // frames of wind-up before a big move
/** Damped spring 0 → 1, x frames after it starts: overshoots about 25% and settles in ~25 frames. */
const spr = (x: number) => (x <= 0 ? 0 : 1 - Math.exp(-x / 6.5) * (Math.cos(x * 0.36) + 0.12 * Math.sin(x * 0.36)));
const ease = (x: number) => (x <= 0 ? 0 : Easing.out(Easing.quad)(Math.min(1, x / 7)));
/** How far a change of size d has gone x frames after its start (dips the other way first when the change is big). */
const travel = (d: number, x: number, b: number) => {
  const wind = Math.abs(d) > 30 ? 0.28 * b : 0;
  if (x < -ANTIC || (x < 0 && !wind)) return 0;
  if (x < 0) return -wind * Math.sin((Math.PI / 2) * (x + ANTIC) / ANTIC);
  const k = Math.min(1, b);
  return -wind + (1 + wind) * ((1 - k) * ease(x) + k * spr(x * (b > 1 ? 1 / Math.sqrt(b) : 1)));
};
type Key = {t: number; p: Pose};
const poseAt = (keys: Key[], f: number, bn: number): Pose => {
  const o: any = {...keys[0].p};
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1].p, b = keys[i].p;
    for (const j of Object.keys(DELAY) as (keyof Pose)[]) {
      const d = b[j] - a[j];
      if (d) o[j] += d * travel(d, f - keys[i].t - DELAY[j] * bn, bn);
    }
  }
  return o;
};
/** A damped wobble starting x frames ago: + stretches (taller, thinner), − squashes. */
const wobble = (x: number) => (x < 0 || x > 40 ? 0 : Math.exp(-x / 7) * Math.sin(x * 0.45 + 0.6));

type Act = {at: number; look?: string; pose?: string; face?: string; to?: [number, number] | number; move?: number; hold?: string};
type Actor = {show?: number; name?: string; x: number; y?: number; s?: number; dir?: number; look?: string; color?: string; z?: number; tag?: boolean; acts?: Act[]; walk?: boolean; q?: boolean; acc?: string[]; _costume?: Costume; _look?: Look; _wide?: number};   // _… = from the libraries (pipeline/cards.py)

// body proportions: normal (~3.4 heads tall) and Q版 (~2.2 heads tall, big head, short wide body)
type Build = {hipY: number; shY: number; headR: number; neck: number; leg: [number, number]; arm: [number, number]; bodyX: number; hand: number; shX: number; armMax: number};
const NORMAL: Build = {hipY: -104, shY: -190, headR: 42, neck: 52, leg: [52, 56], arm: [46, 44], bodyX: 1, hand: 7, shX: 4, armMax: 180};
const CHIBI: Build = {hipY: -78, shY: -136, headR: 64, neck: 66, leg: [38, 40], arm: [38, 36], bodyX: 1.12, hand: 9, shX: 14, armMax: 128};  // raised arms stay beside the big head

/** The actor's state at frame f: position, pose, face, what it holds, squash/stretch and head lag. */
/** f = frame in the shot (when things happen); g = frame in the episode (idle motion and cycles, so they run on across cuts). */
function actorAt(a: Actor, f: number, dur: number, q: boolean, b: number, g = f) {
  const acts = [...(a.acts ?? [])].sort((p, q) => p.at - q.at);
  let x = a.x, y = a.y ?? 900, face = 'plain', hold = '', dir = a.dir ?? 1, walkK = 0;
  const keys: Key[] = [{t: -1e9, p: POSES.stand}];
  const pops: [number, number][] = [];  // [frame, strength] of squash/stretch kicks
  let lastPose = 'stand', lastFace = 'plain', poseNow = 'stand';
  const moves: {t: number; len: number; d: number}[] = [];  // walks (to): for the lean-back before and the inertia after
  let px = a.x;
  for (const ac of acts) {
    const t = ac.at * dur;
    if (ac.to !== undefined) {
      const tx = typeof ac.to === 'number' ? ac.to : ac.to[0];
      const len = (ac.move ?? 0.2) * dur;
      if (Math.abs(tx - px) > 40) { moves.push({t, len, d: Math.sign(tx - px)}); pops.push([t + len, 0.1]); }
      px = tx;
    }
    // pose keys are collected for the whole shot: a change can wind up before its time
    if (ac.pose && ac.pose !== lastPose) {
      if (t <= 0) keys[0] = {t: -1e9, p: POSES[ac.pose] ?? POSES.stand};  // the opening pose is already in place
      else { keys.push({t, p: POSES[ac.pose] ?? POSES.stand}); pops.push([t, 0.13]); }
      lastPose = ac.pose;
    }
    if (ac.face && ac.face !== lastFace) {
      if (t > 0 && ['shock', 'angry', 'happy', 'cry'].includes(ac.face)) pops.push([t, ac.face === 'shock' ? 0.22 : 0.14]);
      lastFace = ac.face;
    }
    if (f < t) continue;
    if (ac.pose) poseNow = ac.pose;
    if (ac.face) face = ac.face;
    if (ac.hold !== undefined) hold = ac.hold;
    if (ac.to !== undefined) {
      const [tx, ty] = typeof ac.to === 'number' ? [ac.to, y] : ac.to;
      const len = (ac.move ?? 0.2) * dur;
      const k = interpolate(f, [t, t + len], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad)});
      if (k < 1 && tx !== x) { dir = tx > x ? 1 : -1; walkK = Math.min(1, (f - t) / 4, (t + len - f) / 4); }
      // 惯性: on arrival the figure carries on a little past the mark and comes back (bounce scales it; 0 = dead stop)
      const xa = f - t - len;
      const over = xa >= 0 && xa < 40 && b > 0 ? Math.min(0.05 * b, 22 / Math.max(1, Math.abs(tx - x))) * Math.exp(-xa / 5) * Math.sin(xa * 0.5) : 0;
      x = x + (tx - x) * (k + over); y = y + (ty - y) * k;
    }
  }
  let cur = poseAt(keys, f, b);
  if (walkK > 0) {  // walk cycle, blended in and out over 4 frames, leaning into the walk
    const w = Math.sin(g * 0.55) * 28;
    const walk = {...cur, ll: w, rl: -w, ls: -Math.abs(w) * 0.4, rs: -Math.abs(w) * 0.4, la: -w * 0.8, ra: w * 0.8, dy: -Math.abs(Math.cos(g * 0.55)) * 7, lean: cur.lean + 7};
    for (const j of Object.keys(DELAY) as (keyof Pose)[]) cur[j] += (walk[j] - cur[j]) * walkK;
  }
  if (poseNow === 'run') {  // running on the spot (or while moving): big leg and arm swing, bouncing
    const ph = g * 0.75, w = Math.sin(ph);
    cur = {...cur, ll: 10 + w * 50, rl: 10 - w * 50, ls: 30 + Math.max(0, -w) * 60, rs: 30 + Math.max(0, w) * 60,
      la: -w * 60, ra: w * 60, lf: 80, rf: 80, dy: -Math.abs(Math.cos(ph)) * 14, lean: 18};
  }
  // walks: lean back a moment before setting off (anticipation); on arrival the body pitches forward, then rocks back
  for (const m of moves) {
    const x0 = f - m.t, xa = f - m.t - m.len;
    const s = m.d * dir;  // lean is toward the way the figure faces: flip it when facing away from the walk
    if (x0 > -6 && x0 < 0) cur = {...cur, lean: cur.lean - 9 * b * s * Math.sin((Math.PI * (x0 + 6)) / 6)};
    if (xa >= 0 && xa < 40) cur = {...cur, lean: cur.lean + 16 * b * s * wobble(xa)};
  }
  if (poseNow === 'angry' || face === 'angry') cur = {...cur, lean: cur.lean + Math.sin(g * 1.7) * 1.5};
  const sq = Math.max(-0.3, Math.min(0.3, pops.reduce((v, [t, k]) => v + k * wobble(f - t), 0) * (q ? 1.4 : 1) * b));
  // the head trails body turns (lean 4 frames ago vs now) and drifts a little when idle
  const lag = Math.max(-20, Math.min(20, (poseAt(keys, f - 5, b).lean - cur.lean) * 1.6 * b));
  const headTilt = lag + Math.sin(g / 31 + a.x * 0.01) * 2;
  const breathe = Math.sin(g / 14) * 1.5;
  return {x, y, pose: cur, poseName: poseNow, face, hold, dir, breathe, sq, headTilt};
}

// ---------------- the figure ----------------
const rad = (d: number) => (d * Math.PI) / 180;
const limb = (x: number, y: number, a: number, f: number, l1: number, l2: number) => {
  const x1 = x + Math.sin(rad(a)) * l1, y1 = y + Math.cos(rad(a)) * l1;
  const x2 = x1 + Math.sin(rad(a + f)) * l2, y2 = y1 + Math.cos(rad(a + f)) * l2;
  return {d: `M${x},${y} L${x1},${y1} L${x2},${y2}`, end: [x2, y2] as [number, number]};
};

const Face: React.FC<{face: string; f: number; q?: boolean}> = ({face, f, q}) => {
  const blink = f % 97 < 4 && !['happy', 'smug', 'shock', 'cry', 'dead'].includes(face);
  const eye = (cx: number) => {
    if (q && face === 'cry') return <path d={`M${cx - 8},2 Q${cx},-6 ${cx + 8},2`} stroke={INK} strokeWidth={4} fill="none" strokeLinecap="round" />;
    if (q && face === 'shock') return <g><circle cx={cx} cy={-2} r={12} fill="#fff" stroke={INK} strokeWidth={3} /><circle cx={cx} cy={-2} r={3} fill={INK} /></g>;
    if (q && !blink && !['happy', 'smug', 'dead'].includes(face)) return <g>
      <ellipse cx={cx} cy={0} rx={6.5} ry={8} fill={INK} />
      <circle cx={cx + 2.5} cy={-3.5} r={2.4} fill="#fff" />
    </g>;
    if (face === 'happy') return <path d={`M${cx - 7},4 Q${cx},-6 ${cx + 7},4`} stroke={INK} strokeWidth={4} fill="none" strokeLinecap="round" />;
    if (face === 'smug') return <path d={`M${cx - 8},0 L${cx + 8},0`} stroke={INK} strokeWidth={4} strokeLinecap="round" />;
    if (face === 'shock') return <circle cx={cx} cy={0} r={9} fill="#fff" stroke={INK} strokeWidth={3}><title /></circle>;
    if (face === 'dead') return <g stroke={INK} strokeWidth={4} strokeLinecap="round"><path d={`M${cx - 6},-6 L${cx + 6},6 M${cx + 6},-6 L${cx - 6},6`} /></g>;
    if (blink) return <path d={`M${cx - 6},0 L${cx + 6},0`} stroke={INK} strokeWidth={4} strokeLinecap="round" />;
    return <circle cx={cx} cy={0} r={5} fill={INK} />;
  };
  const mouth = {
    plain: <path d="M2,26 L18,26" />,
    happy: <path d="M-2,22 Q10,36 22,22" />,
    smug: <path d="M2,26 Q14,30 22,20" />,
    angry: <path d="M0,30 Q10,20 20,30" />,
    sad: <path d="M0,30 Q10,20 20,30" />,
    shock: <ellipse cx={10} cy={27} rx={7} ry={9} fill={INK} />,
    talk: <ellipse cx={10} cy={26} rx={8} ry={2 + Math.abs(Math.sin(f * 0.6)) * 6} fill={INK} />,
    dead: <path d="M0,28 L20,28" />,
    cry: <path d="M-2,30 Q10,18 22,30 Q10,26 -2,30z" fill={INK} />,
  }[face] ?? <path d="M2,26 L18,26" />;
  return (
    <g transform="translate(4,-8)">
      {eye(-6)}{eye(20)}
      {face === 'angry' && <path d="M-16,-16 L2,-8 M30,-16 L12,-8" stroke={INK} strokeWidth={4} strokeLinecap="round" />}
      {face === 'sad' && <path d="M-14,-8 L0,-15 M28,-8 L14,-15" stroke={INK} strokeWidth={4} strokeLinecap="round" />}
      {q && !['angry', 'dead'].includes(face) && <g fill="#ff9aa2" opacity={0.75}><ellipse cx={-14} cy={16} rx={8} ry={5} /><ellipse cx={30} cy={16} rx={8} ry={5} /></g>}
      <g stroke={INK} strokeWidth={4} fill="none" strokeLinecap="round">{mouth}</g>
      {face === 'cry' && [-6, 20].map((x) => <rect key={x} x={x - 4} y={4} width={8} height={30 + (f % 10)} rx={4} fill="#5ab4f0" opacity={0.85} />)}
      {face === 'sad' && <path d="M30,-2 q6,10 0,14 q-6,-4 0,-14z" fill="#5ab4f0" />}
      {face === 'angry' && <g transform="translate(-34,-38)" stroke="#e0433a" strokeWidth={4} strokeLinecap="round"><path d="M0,6 Q6,6 6,0 M10,0 Q10,6 16,6 M16,10 Q10,10 10,16 M6,16 Q6,10 0,10" fill="none" /></g>}
    </g>
  );
};

const HAIR = <path d="M-40,-6 Q-38,-44 0,-44 Q38,-44 40,-6 Q20,-26 -40,-6z" fill={INK} />;
/** Hair / hat by look: "bun" (发髻), "boss" (发髻 + 金冠), "king" (商王冠), "woman" (long hair + bun), "baby",
 *  "tianzi" (天子冕旒), "zhuhou" (诸侯冠), "general" (头盔 + 红缨), "farmer" (斗笠), "scholar" (儒巾). Drawn for a head of radius 42. */
const Head: React.FC<{look: string; f?: number; sway?: number; hair?: string}> = ({look, f = 0, sway = 0, hair = INK}) => (
  <g>
    {look === 'tianzi' && <>
      {HAIR}
      <rect x={-14} y={-62} width={28} height={22} fill={INK} />
      <path d="M-62,-66 L62,-74 L62,-62 L-62,-54z" fill="#23232b" stroke="#d9a63a" strokeWidth={3} strokeLinejoin="round" />
      {[-52, -36, -20, 20, 36, 52].map((x) => { const sw = Math.sin(f / 9 + x) * 1.5 - sway * 1.2; return <g key={x}>
        <line x1={x} y1={-58 - x * 0.065} x2={x + sw} y2={-20 - x * 0.065} stroke="#555" strokeWidth={2} />
        {[0, 1, 2].map((k) => <circle key={k} cx={x + sw * (k + 1) / 3} cy={-48 - x * 0.065 + k * 12} r={3.4} fill={['#d9a63a', '#c0453a', '#3a8fd9'][k]} />)}
      </g>; })}
    </>}
    {look === 'zhuhou' && <>
      {HAIR}
      <path d="M-20,-44 L-16,-74 L16,-74 L20,-44z" fill="#2b2b33" stroke="#d9a63a" strokeWidth={3} strokeLinejoin="round" />
      <line x1={-34} y1={-60} x2={34} y2={-60} stroke="#d9a63a" strokeWidth={4} strokeLinecap="round" />
    </>}
    {look === 'general' && <>
      <path d="M-46,-4 Q-46,-56 0,-56 Q46,-56 46,-4 L34,-4 Q30,-30 0,-32 Q-30,-30 -34,-4z" fill="#8a8f9e" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      <line x1={0} y1={-56} x2={0} y2={-72} stroke={INK} strokeWidth={4} />
      <path d={`M0,-72 Q${-16 + Math.sin(f / 6) * 4 - sway * 1.5},-92 ${-28 + Math.sin(f / 6) * 6 - sway * 2.5},-80 Q-10,-80 0,-72z`} fill="#e0433a" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
    </>}
    {look === 'farmer' && <path d="M-78,-14 L0,-74 L78,-14 Q0,-26 -78,-14z" fill="#e3c27a" stroke={INK} strokeWidth={4} strokeLinejoin="round" />}
    {look === 'scholar' && <>
      {HAIR}
      <path d="M-34,-30 Q-30,-60 0,-62 Q30,-60 34,-30 Q0,-40 -34,-30z" fill="#3c4a5c" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <path d="M30,-40 Q52,-30 46,0" stroke="#3c4a5c" strokeWidth={6} fill="none" strokeLinecap="round" />
    </>}
    {(look === 'bun' || look === 'boss' || look === 'woman') && <>
      <path d="M-40,-6 Q-38,-44 0,-44 Q38,-44 40,-6 Q20,-26 -40,-6z" fill={hair} stroke={INK} strokeWidth={hair === INK ? 0 : 2} />
      <circle cx={0} cy={-52} r={15} fill={hair} stroke={INK} strokeWidth={hair === INK ? 0 : 2} />
      <path d="M-22,-56 L22,-50" stroke="#d9a63a" strokeWidth={4} strokeLinecap="round" />
    </>}
    {look === 'woman' && <path d="M-40,-8 Q-50,40 -36,70 L-28,20z" fill={hair} stroke={INK} strokeWidth={hair === INK ? 0 : 2} />}
    {look === 'boss' && <path d="M-20,-62 L-20,-84 L-8,-72 L0,-90 L8,-72 L20,-84 L20,-62z" fill="#f2c443" stroke={INK} strokeWidth={3} strokeLinejoin="round" />}
    {look === 'king' && <>
      <path d="M-40,-10 Q-38,-44 0,-44 Q38,-44 40,-10z" fill={INK} />
      <rect x={-34} y={-62} width={68} height={16} rx={3} fill="#7a3fb0" stroke={INK} strokeWidth={3} />
      <path d="M-44,-62 L44,-62" stroke={INK} strokeWidth={5} strokeLinecap="round" />
      {[-30, -15, 0, 15, 30].map((x) => <line key={x} x1={x} y1={-62} x2={x} y2={-40} stroke="#d9a63a" strokeWidth={3} />)}
    </>}
  </g>
);

const Body: React.FC<{look: string; color?: string}> = ({look, color}) => {
  if (look === 'woman') return <path d="M-14,-196 L14,-196 L46,-98 L-46,-98z" fill={color ?? '#e9849a'} stroke={INK} strokeWidth={5} strokeLinejoin="round" />;
  if (look === 'king') return <path d="M-26,-196 L26,-196 L40,-96 L-40,-96z" fill={color ?? '#b0322a'} stroke={INK} strokeWidth={5} strokeLinejoin="round" />;
  if (look === 'stick') return <line x1={0} y1={-196} x2={0} y2={-110} stroke={INK} strokeWidth={LW} strokeLinecap="round" />;
  const ROBE: Record<string, [string, string]> = {tianzi: ['#23232b', '#c0453a'], zhuhou: ['#3f5f8f', '#d9a63a'], general: ['#9a3b2e', '#8a8f9e'], farmer: ['#c9a46a', '#8a6a3c'], scholar: ['#e8e2d2', '#3c4a5c']};
  if (ROBE[look]) {
    const [c, t] = ROBE[look];
    if (look === 'general') return <g>
      <path d="M-28,-198 L28,-198 L34,-98 L-34,-98z" fill={color ?? c} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <rect x={-26} y={-182} width={52} height={50} rx={6} fill={t} stroke={INK} strokeWidth={4} />
      <line x1={-30} y1={-128} x2={30} y2={-128} stroke="#d9a63a" strokeWidth={6} />
    </g>;
    if (look === 'farmer') return <path d="M-22,-198 L22,-198 L30,-110 L-30,-110z" fill={color ?? c} stroke={INK} strokeWidth={5} strokeLinejoin="round" />;
    return <g>
      <path d="M-26,-198 L26,-198 L42,-96 L-42,-96z" fill={color ?? c} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <path d="M-14,-198 L0,-160 L14,-198" stroke={t} strokeWidth={6} fill="none" />
      <line x1={-30} y1={-140} x2={30} y2={-140} stroke={t} strokeWidth={7} />
    </g>;
  }
  // 黑西装: suit with white collar and a red tie
  return <g>
    <path d="M-24,-198 L24,-198 L22,-104 L-22,-104z" fill={color ?? '#23232b'} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
    <path d="M-10,-198 L0,-176 L10,-198z" fill="#fff" />
    <path d="M0,-180 L-5,-160 L0,-150 L5,-160z" fill="#d63b33" />
  </g>;
};

const Baby: React.FC<{s?: number}> = ({s = 1}) => (
  <g transform={`scale(${s})`}>
    <ellipse cx={0} cy={0} rx={34} ry={22} fill="#f5e6c8" stroke={INK} strokeWidth={4} />
    <circle cx={-16} cy={-4} r={17} fill="#fff" stroke={INK} strokeWidth={4} />
    <circle cx={-21} cy={-6} r={2.5} fill={INK} /><circle cx={-11} cy={-6} r={2.5} fill={INK} />
    <path d="M-20,3 Q-16,7 -12,3" stroke={INK} strokeWidth={2.5} fill="none" strokeLinecap="round" />
  </g>
);

// an act may change the look mid-shot: {at = 0.25, look = "bun"} = the crown is knocked off
const lookAt = (a: Actor, f: number, dur: number) => (a.acts ?? []).filter((x) => x.look && f >= x.at * dur).pop()?.look ?? a.look ?? 'bun';
const Figure: React.FC<{a: Actor; f: number; g: number; dur: number; showTag: boolean; q?: boolean; bounce: number; cont?: boolean}> = ({a, f, g, dur, showTag, q, bounce, cont}) => {
  const vivid = useContext(VividCtx);
  const st = actorAt(a, f, dur, !!(a.q ?? q), bounce, g);
  const p = st.pose;
  const look = lookAt(a, f, dur);
  const s = a.s ?? 1;
  const B = (a.q ?? q) ? CHIBI : NORMAL;
  const {hipY, shY} = B;
  const legs = [limb(-8, hipY, p.ll, p.ls, ...B.leg), limb(8, hipY, p.rl, p.rs, ...B.leg)];
  const cl = (v: number) => Math.max(-B.armMax, Math.min(B.armMax, v));
  const arms = [limb(-B.shX, shY, cl(p.la), p.lf, ...B.arm), limb(B.shX, shY, cl(p.ra), p.rf, ...B.arm)];
  const limbColor = look === 'woman' || look === 'king' || look === 'stick' ? INK : '#23232b';
  // the body art is drawn for the normal build (shoulders -190 .. hips -104): squash it onto this build
  const bodyT = `translate(0,${hipY}) scale(${B.bodyX},${(hipY - shY) / 86}) translate(0,104)`;
  const hk = B.headR / 42, headY = shY - B.neck;
  const tall = ['boss', 'king', 'tianzi', 'zhuhou', 'general', 'farmer'].includes(look) ? 30 : 0;
  const acc = a.acc ?? [];
  // an arm raised above the shoulder is drawn over the head, otherwise behind it
  // (and so is a hand on the face: facepalm, think)
  const up = [p.la, p.ra].map((v, i) => Math.abs(v) > 110 || Math.hypot(arms[i].end[0], arms[i].end[1] - (shY - B.neck)) < B.headR * 1.1);
  const armView = (over: boolean) => arms.map((l, i) => up[i] !== over ? null : <g key={i}>
    <path d={l.d} stroke={limbColor} strokeWidth={LW + 1} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx={l.end[0]} cy={l.end[1]} r={B.hand} fill="#fff" stroke={INK} strokeWidth={3} />
  </g>);
  const handBaby = st.hold === 'baby';
  // other held things (hold = bow axe flag slips box board ding fire star wheat …) sit in the front hand; shoot always has a bow
  const held = st.hold && !handBaby ? st.hold : st.poseName === 'shoot' ? 'bow' : '';
  const heldView = held && <g transform={`translate(${arms[1].end[0]},${arms[1].end[1]})`}>
    <HeldItem kind={held} f={f} />
  </g>;
  const tagK = cont ? 1 : interpolate(f, [4, 14], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});  // no fade-in on a cut inside one place
  return (
    <g transform={`translate(${st.x},${st.y + p.dy * s * (B.leg[0] + B.leg[1]) / 108}) scale(${s})`}>
      {/* the shadow stays on the ground when the body drops (sit, kneel, pray) */}
      <ellipse cx={0} cy={4 - p.dy * (B.leg[0] + B.leg[1]) / 108} rx={vivid ? 75 : 56} ry={vivid ? 16 : 10} fill={vivid ? 'url(#shadowV)' : 'rgba(0,0,0,0.12)'} />
      <g transform={`rotate(${p.rot * st.dir}) scale(${st.dir * (1 - st.sq * 0.6)},${1 + st.sq})`}>
        <g transform={`rotate(${p.lean} 0 ${hipY})`}>
          {legs.map((l, i) => <path key={i} d={l.d} stroke={INK} strokeWidth={LW} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
          <g transform={`translate(0,${st.breathe})`}>
            <g transform={bodyT}>
              {acc.includes('cape') && <path d={`M-26,-198 L26,-198 Q${-10 + Math.sin(g / 9) * 4},-120 ${-30 + Math.sin(g / 9) * 8},-34 L${-92 + Math.sin(g / 9 + 1) * 10},-46 Q-70,-130 -26,-198z`}
                fill="#b0322a" stroke={INK} strokeWidth={5} strokeLinejoin="round" />}{/* 披风: behind the body, flowing to the back */}
              <Body look={look} color={a.color} />
              {acc.includes('chain') && <path d="M-22,-196 Q0,-130 22,-196" stroke="#f2c443" strokeWidth={7} fill="none" strokeDasharray="7 4" />}
              {acc.includes('jade') && <g><path d="M12,-116 L12,-94" stroke="#c0453a" strokeWidth={3} /><circle cx={12} cy={-84} r={10} fill="#6fbf8f" stroke="#2b2b33" strokeWidth={3} /><circle cx={12} cy={-84} r={3} fill="#2b2b33" /></g>}
            </g>
            {armView(false)}
            {!up[1] && heldView}
            {handBaby && <g transform={`translate(${(arms[0].end[0] + arms[1].end[0]) / 2 + 6},${(arms[0].end[1] + arms[1].end[1]) / 2 - 8})`}><Baby s={0.8} /></g>}
            <g transform={`rotate(${st.headTilt} 0 ${shY}) translate(0,${headY}) scale(${hk})`}>
              <circle cx={0} cy={0} r={42} fill="#fff" stroke={INK} strokeWidth={5 / hk} />
              {look !== 'farmer' && <Head look={look} f={g} sway={st.headTilt} hair={look === 'woman' && acc.includes('old') ? OLD_HAIR : INK} />}
              <Face face={st.face} f={g} q={a.q ?? q} />
              {acc.includes('beard') && look !== 'woman' && <path d="M-4,26 Q10,58 24,26" fill={INK} />}
              {acc.includes('old') && look !== 'woman' && <path d="M-16,22 Q6,92 32,22z" fill="#ececec" stroke={INK} strokeWidth={3} strokeLinejoin="round" />}
              {acc.includes('shades') && <g>
                <rect x={-20} y={-16} width={30} height={20} rx={6} fill={INK} /><rect x={8} y={-16} width={30} height={20} rx={6} fill={INK} />
                <line x1={-40} y1={-10} x2={-20} y2={-8} stroke={INK} strokeWidth={4} />
                <path d="M-14,-12 L-6,-12" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
              </g>}
              {look === 'farmer' && <Head look={look} f={g} sway={st.headTilt} />}
              {acc.includes('headband') && <g fill="#d23a2a" stroke={INK} strokeWidth={3} strokeLinejoin="round">
                <path d={`M-38,-22 Q${-58},${-16} ${-72 + Math.sin(g / 8) * 3},4 L${-62 + Math.sin(g / 8) * 3},8 Q-52,-6 -38,-12z`} />
                <path d="M-41,-26 Q0,-40 41,-26 L42,-12 Q0,-26 -42,-12z" />
              </g>}{/* 红头巾 */}
            </g>
            {armView(true)}
            {up[1] && heldView}
          </g>
        </g>
      </g>
      {showTag && a.name && a.tag !== false && (
        // the tag follows the head when the whole figure turns (fall): rotate the head point the same way
        <g transform={`translate(${-headY * Math.sin(rad(p.rot * st.dir))},${headY * Math.cos(rad(p.rot * st.dir)) - B.headR - 56 - tall * hk}) scale(${1 / s})`} opacity={tagK}>
          <rect x={-a.name.length * 17 - 18} y={-26} width={a.name.length * 34 + 36} height={46} rx={23} fill="#ffe27a" stroke={INK} strokeWidth={3} />
          <text x={0} y={8} textAnchor="middle" fontSize={28} fontWeight={800} fill={INK} style={{fontFamily: FONT}}>{a.name}</text>
          <path d="M-8,20 L0,32 L8,20z" fill="#ffe27a" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        </g>
      )}
    </g>
  );
};

// ---------------- 封面风格小人 (figure = "cover") ----------------
// Matches the episode cover: big white round head with a thick outline, 发髻 or a hat on every head, a round Han robe
// (交领, wide sleeves, sash, gold trim), white round mitten hands out of the sleeves, short thick legs in dark trousers
// and brown boots. Same poses, acts, tags and props as the plain figure.
const CB: Build = {hipY: -66, shY: -124, headR: 66, neck: 62, leg: [30, 30], arm: [32, 30], bodyX: 1, hand: 13, shX: 20, armMax: 130};
const GOLD = '#e0b43c';
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1)))));
  return `rgb(${c.join(',')})`;
};
const hsl = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const sat = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, sat, l];
};
const css = (h: number, sat: number, l: number) => `hsl(${h.toFixed(0)},${(100 * Math.max(0, Math.min(1, sat))).toFixed(0)}%,${(100 * Math.max(0, Math.min(1, l))).toFixed(0)}%)`;
/** robe colours like the cover: saturated base, a darker shade and a light highlight (very dark robes stay dark) */
const tones = (hex: string) => {
  const [h, sat, l] = hsl(hex);
  if (l < 0.26) return {base: css(h, sat * 0.5, 0.13), shade: css(h, sat * 0.5, 0.06), light: css(h, sat * 0.4, 0.32)};   // black robes stay black
  if (l > 0.7) return {base: css(h, sat * 1.2, l * 0.98), shade: css(h, sat * 1.2, l * 0.8), light: css(h, sat, 0.97)};      // white / cream stays light
  const S = Math.min(0.9, sat * 1.45 + 0.12), L = Math.max(0.4, Math.min(0.58, l * 1.1));
  return {base: css(h, S, L), shade: css(h, S, L * 0.68), light: css(h, S * 0.9, Math.min(0.8, L + 0.18))};
};
/** 回纹 trim: gold with a dark-brown key pattern (defined once per scene, used as a stroke) */
export const TrimDefs: React.FC = () => (
  <defs>
    <pattern id="hw" width="14" height="14" patternUnits="userSpaceOnUse">
      <rect width="14" height="14" fill={GOLD} />
      <path d="M2,12 L2,2 L12,2 L12,10 L6,10 L6,6 L9,6" stroke="#7a4d0e" strokeWidth={1.8} fill="none" strokeLinecap="square" />
    </pattern>
    <radialGradient id="blush"><stop offset="0" stopColor="#ff8d98" stopOpacity={0.8} /><stop offset="0.6" stopColor="#ff8d98" stopOpacity={0.45} /><stop offset="1" stopColor="#ff8d98" stopOpacity={0} /></radialGradient>
  </defs>
);
/** robe [colour, trim] by look; an actor's color wins */
const ROBE2: Record<string, [string, string]> = {
  tianzi: ['#23232b', GOLD], boss: ['#23232b', GOLD], king: ['#9a2f28', GOLD], zhuhou: ['#3f5f8f', GOLD], general: ['#9a3b2e', GOLD],
  farmer: ['#c9a46a', '#8a6a3c'], scholar: ['#e8e2d2', '#3c4a5c'], woman: ['#e9849a', GOLD], bun: ['#2f3140', GOLD], stick: ['#2f3140', GOLD], suit: ['#2f3140', GOLD],
};

/** 发髻: hair over the top of the head, a bun on top with a gold band and a hairpin (drawn for a head of radius 42) */
const Bun2: React.FC<{woman?: boolean; hair?: string}> = ({woman, hair = INK}) => (
  <g>
    {woman && <path d="M-41,-6 Q-50,40 -36,72 L-26,18z" fill={hair} stroke={INK} strokeWidth={hair === INK ? 0 : 2} />}
    <path d="M-38,-17 Q-40,-44 0,-45 Q40,-44 38,-17 Q30,-31 6,-33 Q0,-29 -6,-33 Q-30,-31 -38,-17z" fill={hair} stroke={INK} strokeWidth={hair === INK ? 0 : 2} />
    <circle cx={0} cy={-54} r={15} fill={hair} stroke={INK} strokeWidth={hair === INK ? 0 : 2} />
    <rect x={-14} y={-46} width={28} height={6} rx={3} fill={GOLD} stroke={INK} strokeWidth={2} />
    <path d="M-26,-62 L26,-50" stroke={GOLD} strokeWidth={4} strokeLinecap="round" />
    <circle cx={-26} cy={-62} r={4} fill="#c0453a" stroke={INK} strokeWidth={1.5} />
  </g>
);
/** 官帽 as on the cover: a soft rounded cylinder sitting on the top of the head, the top gently two-lobed, darker at the
 *  back, a thin gold line round the top, a gold band over the forehead and a small round medallion in front */
const Cap2: React.FC<{c: string}> = ({c}) => {
  const T = tones(c);
  const cap = 'M-41,-13 C-43,-32 -40,-50 -35,-61 Q-17,-68 1,-62 Q19,-68 36,-61 C41,-50 43,-32 41,-13 Q0,-25 -41,-13z';
  return <g strokeLinejoin="round">
    <path d={cap} fill={T.base} />
    <path d="M-41,-13 C-43,-32 -40,-50 -35,-61 Q-29,-64 -22,-64 Q-27,-40 -24,-17 Q-33,-15 -41,-13z" fill={T.shade} />
    <path d="M30,-58 Q34,-38 33,-20" stroke={T.light} strokeWidth={4} fill="none" strokeLinecap="round" opacity={0.6} />
    <path d="M1,-62 Q2,-58 1,-52" stroke={INK} strokeWidth={2.2} fill="none" strokeLinecap="round" />
    <path d="M-36,-54 Q0,-61 37,-54" stroke={GOLD} strokeWidth={2.2} fill="none" />
    <path d={cap} fill="none" stroke={INK} strokeWidth={3.6} />
    <path d="M-42,-19 Q0,-32 42,-19" stroke={INK} strokeWidth={9} fill="none" strokeLinecap="round" />
    <path d="M-42,-19 Q0,-32 42,-19" stroke={GOLD} strokeWidth={5.5} fill="none" strokeLinecap="round" />
    <circle cx={8} cy={-38} r={5.5} fill={GOLD} stroke={INK} strokeWidth={2} />
    <path d="M8,-38 m-2.5,0 a2.5,2.5 0 1,1 2.5,2.5" stroke="#7a4d0e" strokeWidth={1.4} fill="none" />
  </g>;
};

/** 封面风格的脸, modelled on the cover: features low on the face and turned toward the facing side (3/4 view), small
 *  bean eyes, brush strokes that taper at both ends, a big low mouth with a flat top and a round bottom, soft blush.
 *  Drawn for a head of radius 42; +x is the way the figure faces. */
const taper = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w: number) => {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w;
  return `M${x0},${y0} Q${cx + nx},${cy + ny} ${x1},${y1} Q${cx - nx},${cy - ny} ${x0},${y0}z`;
};
const Stroke: React.FC<{d: string}> = ({d}) => <path d={d} fill={INK} stroke={INK} strokeWidth={0.8} strokeLinejoin="round" />;
const Face2: React.FC<{face: string; f: number; bw?: number; bc?: string}> = ({face, f, bw = 1, bc}) => {   // bw, bc: a person's own brows (character card)
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const RED = '#b8323a', TONGUE = '#f58a92';
  const bl = f % 97, shut = !['happy', 'smug', 'cry', 'dead', 'angry'].includes(face) && bl < 4;
  const drift = Math.sin(f / 37) * 0.8;
  const syl = Math.max(0, Math.sin(f * 0.62) * 0.65 + Math.sin(f * 0.27 + 1.3) * 0.45);
  // far eye (smaller, nearer the middle) and near eye
  const E = [{x: -5, y: 5, k: 0.88, s: -1}, {x: 21, y: 5, k: 1, s: 1}];
  const bean = (e: typeof E[0]) => shut
    ? <Stroke key={e.x} d={taper(e.x - 5 * e.k, e.y + 1, e.x, e.y + 3, e.x + 5 * e.k, e.y + 1, 1.6)} />
    : <g key={e.x}><ellipse cx={e.x + drift} cy={e.y} rx={4.1 * e.k} ry={6 * e.k} fill={INK} /><circle cx={e.x + drift + 1.3} cy={e.y - 2.6 * e.k} r={1.3} fill="#fff" /></g>;
  // brow: tapered arc above an eye; lift raises it, tilt (+) drops the inner end (angry), curve bends it
  const brow = (e: typeof E[0], lift = 0, tilt = 0, curve = 3.5, w = 3.1) => {
    const inner = e.s > 0 ? -1 : 1;   // the inner end points to the face centre
    const y = e.y - 10.5 - lift, half = 7.5 * e.k;
    const xi = e.x + inner * half, xo = e.x - inner * half;
    const d = taper(xo, y + 1, e.x, y - curve, xi, y + tilt, w * bw);
    return bc ? <path key={`b${e.x}`} d={d} fill={bc} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" /> : <Stroke key={`b${e.x}`} d={d} />;
  };
  // the open mouth: flat top (slanted a little), deep round bottom; tongue and teeth clipped inside
  const MX = 9, MY = 18;
  const open = (w: number, h: number, o: {teeth?: boolean; slant?: number; wail?: boolean} = {}) => {
    const sl = o.slant ?? 2, x0 = MX - w * 0.9, x1 = MX + w * 1.1;
    const d = o.wail
      ? `M${x0 + 2},${MY + 1} Q${MX},${MY - 3} ${x1 - 2},${MY + 1 - sl} C${x1 + 3},${MY + h} ${MX + w * 0.5},${MY + h * 1.15} ${MX},${MY + h * 1.1} C${MX - w * 0.6},${MY + h * 1.1} ${x0 - 3},${MY + h} ${x0 + 2},${MY + 1}z`
      : `M${x0},${MY + sl} Q${MX},${MY + 1.5} ${x1},${MY - sl} C${x1 + 1},${MY + h * 0.9} ${MX + w * 0.6},${MY + h * 1.2} ${MX},${MY + h * 1.15} C${MX - w * 0.7},${MY + h * 1.1} ${x0 - 1},${MY + h * 0.7} ${x0},${MY + sl}z`;
    const id = `${uid}m`;
    return <g>
      <defs><clipPath id={id}><path d={d} /></clipPath></defs>
      <path d={d} fill={RED} />
      <g clipPath={`url(#${id})`}>
        <ellipse cx={MX + w * 0.25} cy={MY + h * 1.12} rx={w * 0.75} ry={h * 0.5} fill={TONGUE} />
        {o.teeth && [-0.55, -0.2, 0.15, 0.5].map((t) => <rect key={t} x={MX + t * w} y={MY - 4} width={w * 0.27} height={5.5 + Math.min(2.5, h * 0.12)} rx={1.4} fill="#fff" stroke={INK} strokeWidth={0.8} />)}
      </g>
      <path d={d} fill="none" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
    </g>;
  };
  const smile = (w: number, depth: number, skew = 0) => <Stroke d={taper(MX - w, MY + 3 + skew, MX + 1, MY + 3 + depth * 2, MX + w, MY + 3 - skew, 1.7)} />;
  const cross = (e: typeof E[0], dir: number) => {   // > <  (squeezed shut, shouting)
    const x = e.x, y = e.y, k = e.k * 6;
    return <g key={`x${x}`}>
      <Stroke d={taper(x - k * dir, y - k, x + k * 0.3 * dir, y - 1, x + k * dir, y, 1.7)} />
      <Stroke d={taper(x + k * dir, y, x + k * 0.3 * dir, y + 1, x - k * dir, y + k, 1.7)} />
    </g>;
  };
  let eyes: React.ReactNode = E.map(bean), brows: React.ReactNode = E.map((e) => brow(e)), mouth: React.ReactNode = smile(9, 3), extra: React.ReactNode = null;
  switch (face) {
    case 'happy':
      brows = E.map((e) => brow(e, 4, -1, 5));
      mouth = open(15, 19 + Math.sin(f * 0.21) * 1, {teeth: true});
      break;
    case 'talk':
      brows = E.map((e) => brow(e, 1 + syl * 3, 0, 3 + syl * 2));
      mouth = syl < 0.12 ? smile(8, 2) : open(8 + syl * 6, 4 + syl * 16, {slant: 1 + Math.sin(f * 0.19) * 2});
      break;
    case 'angry':
      brows = E.map((e) => brow(e, 0, 6, 1, 2.8));
      eyes = E.map((e) => <g key={e.x}><ellipse cx={e.x} cy={e.y + 1} rx={4.3 * e.k} ry={4.6 * e.k} fill={INK} /><circle cx={e.x + 1.4} cy={e.y - 0.6} r={1.2} fill="#fff" /></g>);
      mouth = open(16, 16 + Math.abs(Math.sin(f * 0.45)) * 3, {teeth: true, slant: 4});
      break;
    case 'shock':
      brows = E.map((e) => brow(e, 7, -2, 5));
      eyes = E.map((e) => <g key={e.x}><circle cx={e.x} cy={e.y} r={7.5 * e.k} fill="#fff" stroke={INK} strokeWidth={2.6} /><circle cx={e.x + drift} cy={e.y} r={2.8 * e.k} fill={INK} /></g>);
      mouth = <g><ellipse cx={MX + 1} cy={MY + 9} rx={6.5} ry={9 + Math.sin(f * 0.8) * 0.6} fill={RED} stroke={INK} strokeWidth={3} /><ellipse cx={MX + 1} cy={MY + 14} rx={4} ry={3} fill={TONGUE} /></g>;
      break;
    case 'smug':
      brows = [brow(E[0], 0, 1, 1), brow(E[1], 6, -2, 5)];
      eyes = E.map((e) => <g key={e.x}><ellipse cx={e.x + 1} cy={e.y + 1.5} rx={4 * e.k} ry={3.6 * e.k} fill={INK} /><Stroke d={taper(e.x - 7 * e.k, e.y - 1.5, e.x, e.y - 3, e.x + 7 * e.k, e.y - 1, 1.6)} /></g>);
      mouth = <Stroke d={taper(MX - 9, MY + 5, MX + 2, MY + 10, MX + 13, MY - 1, 1.8)} />;
      break;
    case 'sad':
      brows = E.map((e) => brow(e, 2, -5, 1));
      mouth = <Stroke d={taper(MX - 8, MY + 10, MX, MY + 4 + Math.sin(f * 0.7) * 0.8, MX + 8, MY + 9, 1.6)} />;
      extra = <path d={`M${E[1].x + 8},${E[1].y + 4 + (f % 30) * 0.5} q5,8 0,11 q-5,-3 0,-11z`} fill="#6cc0f2" stroke={INK} strokeWidth={1.2} opacity={1 - (f % 30) / 40} />;
      break;
    case 'cry':
      brows = E.map((e) => brow(e, 1, -5, 1));
      eyes = [cross(E[0], 1), cross(E[1], -1)];
      mouth = open(14 + Math.sin(f * 0.5) * 1.5, 18, {teeth: true, wail: true});
      extra = <>{E.map((e) => { const ox = e.x + e.s * 7; return <path key={e.x} d={`M${ox},${e.y + 3} q${-e.s * 6},${10 + (f % 12) * 0.8} ${-e.s * 3},${16 + (f % 12)} q${e.s * 6},-2 ${e.s * 4},-16z`} fill="#6cc0f2" stroke={INK} strokeWidth={1.2} opacity={0.9} />; })}</>;
      break;
    case 'dead':
      brows = null;
      eyes = E.map((e) => <g key={e.x}><Stroke d={taper(e.x - 5, e.y - 5, e.x, e.y, e.x + 5, e.y + 5, 1.5)} /><Stroke d={taper(e.x + 5, e.y - 5, e.x, e.y, e.x - 5, e.y + 5, 1.5)} /></g>);
      mouth = <g><Stroke d={taper(MX - 9, MY + 6, MX, MY + 7, MX + 9, MY + 6, 1.4)} /><path d={`M${MX + 1},${MY + 6} q0,10 5,10 q5,0 5,-10z`} fill={TONGUE} stroke={INK} strokeWidth={2.4} /></g>;
      break;
  }
  return (
    <g>
      {face !== 'dead' && <g><ellipse cx={-21} cy={20} rx={10} ry={6.5} fill="url(#blush)" /><ellipse cx={35} cy={19} rx={9} ry={6.5} fill="url(#blush)" /></g>}
      {face === 'angry' && <g transform="translate(-38,-30) scale(0.8)" stroke="#e0433a" strokeWidth={4} strokeLinecap="round"><path d="M0,6 Q6,6 6,0 M10,0 Q10,6 16,6 M16,10 Q10,10 10,16 M6,16 Q6,10 0,10" fill="none" /></g>}
      {brows}{eyes}{mouth}{extra}
    </g>
  );
};
/** the cover's head: a soft rice-ball shape (a little wider than tall, fuller at the cheeks), brush outline heavier at the bottom */
const MOCHI = 'M0,-40 C27,-40 46,-25 46,1 C46,25 28,41 0,41 C-28,41 -46,25 -46,1 C-46,-25 -27,-40 0,-40z';
const MochiHead: React.FC<{skin?: string}> = ({skin = '#fff'}) => <g>
  <path d={MOCHI} fill={INK} transform="scale(1.06)" />
  <path d={MOCHI} fill={skin} transform="translate(0,-1.3) scale(0.985)" />
</g>;

/** A trim band (压边) along a path: black edge, then 回纹 gold (or a plain colour for plain robes). */
const Band: React.FC<{d: string; w: number; plain?: string}> = ({d, w, plain}) => <g fill="none" strokeLinecap="round" strokeLinejoin="round">
  <path d={d} stroke={INK} strokeWidth={w + 6} /><path d={d} stroke={plain ?? 'url(#hw)'} strokeWidth={w} />
</g>;
/** A thick outlined tube along a limb path (sleeve, trouser leg). */
const Tube: React.FC<{d: string; w: number; c: string}> = ({d, w, c}) => <g fill="none" strokeLinecap="round" strokeLinejoin="round">
  <path d={d} stroke={INK} strokeWidth={w + 9} /><path d={d} stroke={c} strokeWidth={w} />
</g>;

const CoverFigure: React.FC<{a: Actor; f: number; g: number; dur: number; showTag: boolean; bounce: number; cont?: boolean}> = ({a, f, g, dur, showTag, bounce, cont}) => {
  const vivid = useContext(VividCtx);
  const st = actorAt(a, f, dur, true, bounce, g);
  const p = st.pose;
  const look = lookAt(a, f, dur);
  const s = a.s ?? 1;
  const B = CB, {hipY, shY} = B;
  const [base, trim] = ROBE2[look] ?? ROBE2.bun;
  const C = a._costume, K: Look = a._look ?? {}, skin = K.skin ?? '#fff';
  const T = tones(C?.robe ?? a.color ?? base), robe = T.base, sleeve = robe;
  const plain = trim === GOLD ? undefined : trim;   // farmer / scholar: plain coloured edging, no gold
  const cid = `rb${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const legs = [limb(-11, hipY, p.ll, p.ls, ...B.leg), limb(11, hipY, p.rl, p.rs, ...B.leg)];
  const cl = (v: number) => Math.max(-B.armMax, Math.min(B.armMax, v));
  const arms = [limb(-B.shX, shY + 6, cl(p.la), p.lf, ...B.arm), limb(B.shX, shY + 6, cl(p.ra), p.rf, ...B.arm)];
  const hk = B.headR / 42, headY = shY - B.neck;
  const tall = C ? ({tall: 72, forked: 46, dome: 56, futou: 44} as Record<string, number>)[C.hat.kind] ?? 30 : ['boss', 'king', 'tianzi', 'zhuhou', 'general', 'farmer'].includes(look) ? 30 : 0;
  const acc = a.acc ?? [];
  const up = [p.la, p.ra].map((v, i) => Math.abs(v) > 110 || Math.hypot(arms[i].end[0], arms[i].end[1] - headY) < B.headR * 1.1);
  // a sleeve: tube from the shoulder, a wider cuff with gold trim, the white mitten hand just past it
  // a sleeve: the upper arm, then a bell-shaped forearm sleeve that flares and sags into a curve, 回纹 cuff, white mitten hand
  const armView = (i: number) => {
    const l = arms[i], [ex, ey] = l.end;
    const m = l.d.match(/L([-\d.e]+),([-\d.e]+) L/)!;
    const bx = +m[1], by = +m[2];
    if (C) { const [sx, sy] = l.d.slice(1).split(' L')[0].split(',').map(Number); return <DressedArm key={i} c={C} T={T} pts={[[sx, sy], [bx, by], [ex, ey]]} skin={skin} hand={B.hand} />; }
    const ux = ex - bx, uy = ey - by, L2 = Math.hypot(ux, uy) || 1;
    const hx = ex + (ux / L2) * 11, hy = ey + (uy / L2) * 11, ang = (Math.atan2(uy, ux) * 180) / Math.PI;
    const sag = Math.cos(rad(ang)) >= 0 ? 1 : -1;   // the loose side of the sleeve hangs towards the ground
    const d = `M0,-13 C${L2 * 0.45},${-14 * sag + (sag < 0 ? 0 : 0)} ${L2 * 0.8},${-17} ${L2 + 3},-21 Q${L2 + 8},0 ${L2 + 3},21 C${L2 * 0.8},${17 + 9 * sag} ${L2 * 0.4},${15 + 6 * sag} 0,13z`;
    return <g key={i}>
      <Tube d={`M${l.d.slice(1).split(' L').slice(0, 2).join(' L')}`} w={26} c={sleeve} />
      <g transform={`translate(${bx},${by}) rotate(${ang})`}>
        <path d={d} fill={sleeve} stroke={INK} strokeWidth={4.5} strokeLinejoin="round" />
        <path d={`M4,${6 * sag} C${L2 * 0.4},${10 * sag} ${L2 * 0.75},${14 * sag} ${L2 + 2},${18 * sag}`} stroke={T.shade} strokeWidth={6} fill="none" strokeLinecap="round" opacity={0.9} />
        <path d={`M${L2 * 0.35},${-8 * sag} Q${L2 * 0.6},${-6 * sag} ${L2 * 0.8},${-10 * sag}`} stroke={INK} strokeWidth={2.2} fill="none" strokeLinecap="round" opacity={0.55} />
        <Band d={`M${L2 - 3},-19 Q${L2 + 2},0 ${L2 - 3},19`} w={7} plain={plain} />
      </g>
      <circle cx={hx} cy={hy} r={B.hand} fill="#fff" stroke={INK} strokeWidth={4} />
    </g>;
  };
  const handBaby = st.hold === 'baby';
  const held = st.hold && !handBaby ? st.hold : st.poseName === 'shoot' ? 'bow' : '';
  const heldView = held && <g transform={`translate(${arms[1].end[0] + 6},${arms[1].end[1] + 6})`}><HeldItem kind={held} f={f} /></g>;
  const tagK = cont ? 1 : interpolate(f, [4, 14], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const hem = hipY + 38, mid = (shY + hipY) / 2;
  const hs = Math.max(-14, Math.min(14, -((p.ll + p.rl) / 2) * 0.35 + Math.sin(g / 11 + a.x) * 1.5));   // the skirt swings opposite the legs
  const robeD = `M-30,${shY - 6} C-46,${shY + 2} -42,${mid} -40,${hipY - 14} C${-48 + hs * 0.5},${hipY + 8} ${-58 + hs},${hem - 8} ${-56 + hs},${hem}`
    + ` Q${-40 + hs},${hem + 9} ${-20 + hs},${hem + 2} Q${0 + hs},${hem + 11} ${20 + hs},${hem + 2} Q${40 + hs},${hem + 9} ${56 + hs},${hem}`
    + ` C${58 + hs},${hem - 8} ${48 + hs * 0.5},${hipY + 8} 40,${hipY - 14} C42,${mid} 46,${shY + 2} 30,${shY - 6} Q0,${shY - 16} -30,${shY - 6}z`;
  const bodyT = `translate(0,${hipY}) scale(1.1,${(hipY - shY) / 86}) translate(0,104)`;
  const noHat = ['bun', 'boss', 'woman', 'stick', 'suit'].includes(look);
  return (
    <g transform={`translate(${st.x},${st.y + p.dy * s * (B.leg[0] + B.leg[1]) / 108}) scale(${s})`}>
      <ellipse cx={0} cy={4 - p.dy * (B.leg[0] + B.leg[1]) / 108} rx={vivid ? 83 : 62} ry={vivid ? 17 : 11} fill={vivid ? 'url(#shadowV)' : 'rgba(0,0,0,0.13)'} />
      <g transform={`rotate(${p.rot * st.dir}) scale(${st.dir * (1 - st.sq * 0.6)},${1 + st.sq})`}>
        <g transform={`rotate(${p.lean} 0 ${hipY})`}>
          {legs.map((l, i) => <g key={i}>
            <Tube d={l.d} w={17} c={C?.pants ?? '#3b3340'} />
            <g transform={`translate(${l.end[0]},${l.end[1]})`}>
              <path d="M-11,-8 Q-12,6 0,7 L16,7 Q20,0 12,-6 Q4,-12 -11,-8z" fill={C?.boots ?? '#7a5233'} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
            </g>
          </g>)}
          <g transform={`translate(0,${st.breathe})`}>
            {acc.includes('cape') && <g transform={bodyT}><path d={`M-26,-198 L26,-198 Q${-10 + Math.sin(g / 9) * 4},-120 ${-30 + Math.sin(g / 9) * 8},-34 L${-92 + Math.sin(g / 9 + 1) * 10},-46 Q-70,-130 -26,-198z`}
              fill="#b0322a" stroke={INK} strokeWidth={5} strokeLinejoin="round" /></g>}
            {C?.cape && <DressedCape color={C.cape} shY={shY} hipY={hipY} g={g} />}
            {!up[0] && armView(0)}
            {C && <DressedBody c={C} T={T} shY={shY} hipY={hipY} hs={hs} wide={a._wide} />}
            {/* robe: round shoulders, a waist, a skirt that flares and swings with the legs, wavy hem; two-tone shading,
                fold lines, 回纹 edging on the crossed collar, down the front and round the hem; a sash with hanging ties */}
            {!C && <g>
            <defs><clipPath id={cid}><path d={robeD} /></clipPath></defs>
            <path d={robeD} fill={robe} />
            <g clipPath={`url(#${cid})`}>
              <path d={`M-70,${shY - 30} L-14,${shY - 30} Q-30,${mid} ${-6 + hs},${hem + 20} L-70,${hem + 20}z`} fill={T.shade} />
              <path d={`M30,${shY} Q38,${mid} ${44 + hs},${hem}`} stroke={T.light} strokeWidth={7} fill="none" opacity={0.55} strokeLinecap="round" />
              <path d={`M-18,${hipY + 4} Q${-24 + hs * 0.5},${hem - 16} ${-30 + hs},${hem}`} stroke={T.shade} strokeWidth={3.5} fill="none" strokeLinecap="round" />
              <path d={`M40,${hipY + 6} Q${44 + hs * 0.5},${hem - 14} ${48 + hs},${hem - 2}`} stroke={T.shade} strokeWidth={3} fill="none" strokeLinecap="round" />
              <path d={`M-30,${shY + 14} Q-24,${mid} -30,${hipY - 20}`} stroke={INK} strokeWidth={2.2} fill="none" opacity={0.5} strokeLinecap="round" />
            </g>
            <Band d={`M${-50 + hs},${hem - 6} Q${-34 + hs},${hem + 3} ${-17 + hs},${hem - 2} Q${0 + hs},${hem + 5} ${17 + hs},${hem - 2} Q${34 + hs},${hem + 3} ${50 + hs},${hem - 6}`} w={9} plain={plain} />
            <Band d={`M24,${hipY - 8} Q${26 + hs * 0.4},${hipY + 14} ${30 + hs},${hem}`} w={10} plain={plain} />
            <path d={robeD} fill="none" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
            <path d={`M17,${shY - 8} Q9,${shY + 8} 3,${shY + 20}`} stroke="#f6f1e6" strokeWidth={9} strokeLinecap="round" fill="none" />
            <Band d={`M20,${shY - 9} Q14,${shY + 6} 8,${shY + 18}`} w={8} plain={plain} />
            <Band d={`M-19,${shY - 9} Q-6,${shY + 26} 26,${hipY - 18}`} w={12} plain={plain} />
            <path d={`M-43,${hipY - 25} Q0,${hipY - 15} 43,${hipY - 25} L43,${hipY - 10} Q0,${hipY} -43,${hipY - 10}z`} fill={T.shade} stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
            <path d={`M-42,${hipY - 21} Q0,${hipY - 11} 42,${hipY - 21}`} stroke={trim} strokeWidth={2.5} fill="none" />
            {[[12, -6, 22], [20, 8, 20]].map(([x, dx, len], k) => <g key={k} fill="none" strokeLinecap="round">
              <path d={`M${x},${hipY - 8} Q${x + dx - hs * 0.4},${hipY + len * 0.5} ${x + dx * 0.4 + hs * 0.5},${hipY + len}`} stroke={INK} strokeWidth={9} />
              <path d={`M${x},${hipY - 8} Q${x + dx - hs * 0.4},${hipY + len * 0.5} ${x + dx * 0.4 + hs * 0.5},${hipY + len}`} stroke={T.shade} strokeWidth={4.5} />
            </g>)}
            {look === 'general' && <g>
              <rect x={-30} y={shY + 8} width={60} height={34} rx={6} fill="#8a8f9e" stroke={INK} strokeWidth={4} />
              <path d={`M-30,${shY + 25} L30,${shY + 25}`} stroke={INK} strokeWidth={2} />
            </g>}
            </g>}
            {acc.includes('chain') && <g transform={bodyT}><path d="M-22,-196 Q0,-130 22,-196" stroke="#f2c443" strokeWidth={7} fill="none" strokeDasharray="7 4" /></g>}
            {acc.includes('jade') && <g transform={bodyT}><g><path d="M12,-116 L12,-94" stroke="#c0453a" strokeWidth={3} /><circle cx={12} cy={-84} r={10} fill="#6fbf8f" stroke="#2b2b33" strokeWidth={3} /><circle cx={12} cy={-84} r={3} fill="#2b2b33" /></g></g>}
            {!up[1] && armView(1)}
            {!up[1] && heldView}
            {handBaby && <g transform={`translate(${(arms[0].end[0] + arms[1].end[0]) / 2 + 6},${(arms[0].end[1] + arms[1].end[1]) / 2 - 8})`}><Baby s={0.8} /></g>}
            <g transform={`rotate(${st.headTilt} 0 ${shY}) translate(0,${headY}) scale(${hk})`}>
              <g transform={`scale(${1 + ((K.jaw ?? 1) - 1) * 0.4},1)`}><MochiHead skin={skin} /></g>
              {C && <CardFaceUnder k={K} />}
              {!C && <g transform="scale(1.08,1)">
              {noHat && <Bun2 woman={look === 'woman'} hair={look === 'woman' && acc.includes('old') ? OLD_HAIR : INK} />}
              {look === 'boss' && <path d="M-22,-64 L-22,-88 L-10,-76 L0,-94 L10,-76 L22,-88 L22,-64z" fill="#f2c443" stroke={INK} strokeWidth={3} strokeLinejoin="round" />}
              {look === 'zhuhou' && <Cap2 c={a.color ?? base} />}
              {!noHat && look !== 'zhuhou' && look !== 'farmer' && <Head look={look} f={g} sway={st.headTilt} />}
              </g>}
              <Face2 face={st.face} f={g} {...(C ? {bw: (K.brow ?? 5) / 5, bc: K.hair} : {})} />
              {C && <><CardFaceOver k={K} flip={st.dir < 0} /><CardHat c={C} k={K} /></>}
              {acc.includes('beard') && look !== 'woman' && <path d="M-4,28 Q10,58 24,28" fill={INK} />}
              {acc.includes('old') && look !== 'woman' && <path d="M-16,24 Q6,92 32,24z" fill="#ececec" stroke={INK} strokeWidth={3} strokeLinejoin="round" />}
              {acc.includes('shades') && <g>
                <rect x={-20} y={-16} width={30} height={20} rx={6} fill={INK} /><rect x={8} y={-16} width={30} height={20} rx={6} fill={INK} />
                <line x1={-40} y1={-10} x2={-20} y2={-8} stroke={INK} strokeWidth={4} />
                <path d="M-14,-12 L-6,-12" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
              </g>}
              {!C && look === 'farmer' && <Head look={look} f={g} sway={st.headTilt} />}
              {acc.includes('headband') && <g fill="#d23a2a" stroke={INK} strokeWidth={3} strokeLinejoin="round">
                <path d={`M-38,-22 Q${-58},${-16} ${-72 + Math.sin(g / 8) * 3},4 L${-62 + Math.sin(g / 8) * 3},8 Q-52,-6 -38,-12z`} />
                <path d="M-41,-26 Q0,-40 41,-26 L42,-12 Q0,-26 -42,-12z" />
              </g>}
            </g>
            {up[0] && armView(0)}
            {up[1] && armView(1)}
            {up[1] && heldView}
          </g>
        </g>
      </g>
      {showTag && a.name && a.tag !== false && (
        <g transform={`translate(${-headY * Math.sin(rad(p.rot * st.dir))},${headY * Math.cos(rad(p.rot * st.dir)) - B.headR - 56 - tall * hk}) scale(${1 / s})`} opacity={tagK}>
          <rect x={-a.name.length * 17 - 18} y={-26} width={a.name.length * 34 + 36} height={46} rx={23} fill="#ffe27a" stroke={INK} strokeWidth={3} />
          <text x={0} y={8} textAnchor="middle" fontSize={28} fontWeight={800} fill={INK} style={{fontFamily: FONT}}>{a.name}</text>
          <path d="M-8,20 L0,32 L8,20z" fill="#ffe27a" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        </g>
      )}
    </g>
  );
};

// ---------------- backgrounds and props ----------------
const Cloud: React.FC<{x: number; y: number; s?: number}> = ({x, y, s = 1}) => (
  <g transform={`translate(${x},${y}) scale(${s})`} fill="#fff">
    <circle cx={0} cy={0} r={34} /><circle cx={36} cy={-14} r={42} /><circle cx={78} cy={0} r={32} /><rect x={0} y={0} width={80} height={32} />
  </g>
);
const Tree: React.FC<{x: number; y: number; s?: number}> = ({x, y, s = 1}) => (
  <g transform={`translate(${x},${y}) scale(${s})`} stroke={INK} strokeWidth={4}>
    <rect x={-10} y={-120} width={20} height={120} fill="#9a6a3c" />
    <circle cx={-40} cy={-150} r={50} fill="#6cc16a" /><circle cx={40} cy={-150} r={50} fill="#6cc16a" /><circle cx={0} cy={-200} r={56} fill="#7ccf78" />
  </g>
);

const SKY = '#bfe6fb';
const Mountain: React.FC<{x: number; y: number; w: number; h: number; c: string; snow?: boolean}> = ({x, y, w, h, c, snow}) => (
  <g>
    <path d={`M${x - w / 2},${y} L${x - w * 0.12},${y - h} Q${x},${y - h - 18} ${x + w * 0.1},${y - h + 6} L${x + w / 2},${y}z`} fill={c} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
    {snow && <path d={`M${x - w * 0.12},${y - h} Q${x},${y - h - 18} ${x + w * 0.1},${y - h + 6} L${x + w * 0.17},${y - h * 0.72} L${x + w * 0.04},${y - h * 0.8} L${x - w * 0.06},${y - h * 0.68} L${x - w * 0.2},${y - h * 0.74}z`} fill="#fff" stroke={INK} strokeWidth={3} strokeLinejoin="round" />}
  </g>
);
/** Chinese hip roof (庑殿顶) centred at x, eaves at y, width w. */
const Roof: React.FC<{x: number; y: number; w: number; h?: number; c?: string}> = ({x, y, w, h = w * 0.22, c = '#3c4a5c'}) => (
  <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
    <path d={`M${x - w / 2 - 40},${y - 24} Q${x - w / 2 + 10},${y} ${x - w / 2 + 60},${y} L${x + w / 2 - 60},${y} Q${x + w / 2 - 10},${y} ${x + w / 2 + 40},${y - 24} L${x + w * 0.32},${y - h} L${x - w * 0.32},${y - h}z`} fill={c} />
    <line x1={x - w * 0.34} y1={y - h} x2={x + w * 0.34} y2={y - h} strokeWidth={9} strokeLinecap="round" />
  </g>
);
const Wave: React.FC<{y: number; f: number; amp?: number; c?: string; sp?: number}> = ({y, f, amp = 8, c = '#fff', sp = 1}) => {
  const o = (f * 2 * sp) % 160;
  return <path d={Array.from({length: 15}, (_, i) => `M${i * 160 - o},${y} q40,${-amp} 80,0`).join(' ')} stroke={c} strokeWidth={4} fill="none" strokeLinecap="round" opacity={0.8} />;
};

/** New backgrounds (Q版 kit): paper field plain wall river mountain night temple palace. Ground line ≈ 860. */
const BG2: React.FC<{kind: string; f: number; v?: boolean}> = ({kind, f, v}) => {
  const pc = (a: string, b: string) => (v ? b : a);
  const d = (f * 0.4) % 2400;
  const clouds = <><Cloud x={160 + d * 0.3} y={130} s={1} /><Cloud x={1380 - d * 0.2} y={100} s={0.9} /></>;
  switch (kind) {
    case 'paper': return <>
      <rect width={1920} height={1080} fill={pc('#fbf8f1', '#f6e4bd')} />
      {Array.from({length: 13}, (_, i) => <line key={i} x1={0} y1={80 + i * 80} x2={1920} y2={80 + i * 80} stroke={pc('#e9e1cf', '#e8cd98')} strokeWidth={2} />)}
      <line x1={150} y1={0} x2={150} y2={1080} stroke={pc('#f2c1b8', '#e07a5f')} strokeWidth={3} />
      <path d="M0,0 L1920,0 L1920,1080 L0,1080z" fill="none" stroke={pc('#e3d8bf', '#d9b779')} strokeWidth={24} />
    </>;
    case 'field': return <>
      <rect width={1920} height={1080} fill={v ? 'url(#skyV)' : SKY} />{clouds}
      <circle cx={1640} cy={170} r={70} fill={pc('#ffd84a', '#ffc93a')} stroke={INK} strokeWidth={4} />
      <path d="M0,700 Q480,660 960,690 T1920,680 L1920,1080 L0,1080z" fill={pc('#e8c860', '#f2b33a')} stroke={INK} strokeWidth={4} />
      {Array.from({length: 4}, (_, r) => <path key={r} d={Array.from({length: 26}, (_, i) => {
        const x = i * 80 - 20 + (r % 2) * 40, y = 730 + r * 40, sw = Math.sin(f / 12 + i * 0.6 + r) * 6;
        return `M${x},${y + 30} Q${x + sw / 2},${y + 10} ${x + sw},${y}`;
      }).join(' ')} stroke={pc('#b8902e', '#b3741a')} strokeWidth={4} fill="none" strokeLinecap="round" />)}
      <path d="M0,860 Q600,840 1200,860 T1920,855 L1920,1080 L0,1080z" fill={pc('#d8b24a', '#de9426')} stroke={INK} strokeWidth={4} />
    </>;
    case 'plain': return <>
      <rect width={1920} height={1080} fill={pc('#d6ecf5', '#8ccbeb')} />{clouds}
      <path d="M0,700 Q200,640 420,690 Q700,620 980,690 Q1300,630 1600,680 Q1800,650 1920,670 L1920,760 L0,760z" fill={pc('#b9c79a', '#5fa868')} stroke={INK} strokeWidth={4} />
      {v && <rect y={600} width={1920} height={140} fill="url(#hazeV)" opacity={0.7} />}
      <rect y={740} width={1920} height={340} fill={pc('#e3cf9a', '#e7b36a')} />
      <line x1={0} y1={740} x2={1920} y2={740} stroke={INK} strokeWidth={4} />
      {[[300, 900], [800, 1000], [1400, 930], [1750, 1030], [560, 800]].map(([x, y], i) => <path key={i} d={`M${x - 30},${y} q15,-14 30,0 q15,-14 30,0`} stroke={pc('#b99c5e', '#b07a3a')} strokeWidth={4} fill="none" strokeLinecap="round" />)}
      <g opacity={0.35}>{[0, 1].map((i) => <ellipse key={i} cx={((f * 3 + i * 900) % 2400) - 240} cy={800 + i * 60} rx={220} ry={30} fill="#fff" />)}</g>
    </>;
    case 'wall': return <>
      <rect width={1920} height={1080} fill={v ? 'url(#skyV)' : SKY} />{clouds}
      <rect x={0} y={420} width={1920} height={440} fill={pc('#a9a59a', '#8b93a3')} stroke={INK} strokeWidth={5} />
      {Array.from({length: 7}, (_, r) => <line key={r} x1={0} y1={480 + r * 60} x2={1920} y2={480 + r * 60} stroke={pc('#8f8b80', '#6c7486')} strokeWidth={3} />)}
      {Array.from({length: 7}, (_, r) => Array.from({length: 17}, (_, i) => <line key={`${r}-${i}`} x1={i * 120 + (r % 2) * 60} y1={420 + r * 60} x2={i * 120 + (r % 2) * 60} y2={480 + r * 60} stroke={pc('#8f8b80', '#6c7486')} strokeWidth={3} />))}
      {Array.from({length: 24}, (_, i) => <rect key={i} x={i * 84} y={380} width={52} height={44} fill={pc('#a9a59a', '#8b93a3')} stroke={INK} strokeWidth={4} />)}
      <rect x={780} y={560} width={360} height={300} fill={pc('#5a3b24', '#5a3420')} stroke={INK} strokeWidth={5} />
      <path d="M780,860 L780,640 Q960,520 1140,640 L1140,860z" fill={pc('#3a2516', '#33200f')} stroke={INK} strokeWidth={5} />
      <rect x={700} y={250} width={520} height={130} fill={pc('#c0453a', '#d23a2a')} stroke={INK} strokeWidth={5} />
      {[760, 900, 1020, 1160].map((x) => <rect key={x} x={x - 12} y={250} width={24} height={130} fill="#8f2e25" stroke={INK} strokeWidth={3} />)}
      <Roof x={960} y={250} w={640} h={110} />
      <rect y={860} width={1920} height={220} fill={pc('#c9b48a', '#c2904f')} /><line x1={0} y1={860} x2={1920} y2={860} stroke={INK} strokeWidth={5} />
    </>;
    case 'river': return <>
      <rect width={1920} height={1080} fill={v ? 'url(#skyV)' : SKY} />{clouds}
      <path d="M0,560 Q500,520 960,550 T1920,540 L1920,640 L0,640z" fill={pc('#9ed98a', '#5cb86a')} stroke={INK} strokeWidth={4} />
      {v && <rect y={480} width={1920} height={160} fill="url(#hazeV)" opacity={0.6} />}
      <rect y={630} width={1920} height={230} fill={pc('#6ab8e8', '#2484c9')} />
      <Wave y={680} f={f} /><Wave y={740} f={f} sp={1.4} /><Wave y={800} f={f} sp={0.8} />
      <path d="M0,850 Q480,830 960,850 T1920,845 L1920,1080 L0,1080z" fill={pc('#8bcf77', '#45a35c')} stroke={INK} strokeWidth={4} />
      {[120, 1780].map((x) => <g key={x} stroke={pc('#4f8f3e', '#2f7a3e')} strokeWidth={4} strokeLinecap="round">{[-14, 0, 14].map((o) => <path key={o} d={`M${x + o},860 q${o / 2},-50 ${o},-80`} fill="none" />)}</g>)}
    </>;
    case 'mountain': return <>
      <rect width={1920} height={1080} fill={v ? 'url(#skyV)' : SKY} />{clouds}
      <Mountain x={420} y={760} w={900} h={520} c={pc('#8fb0c9', '#5b88bd')} snow />
      <Mountain x={1460} y={760} w={1000} h={600} c={pc('#8fb0c9', '#5b88bd')} snow />
      {v && <rect y={260} width={1920} height={520} fill="url(#hazeV)" />}{/* 空气感: far peaks fade into the sky */}
      <Mountain x={940} y={800} w={900} h={400} c={pc('#6fa26a', '#3d9a5a')} />
      <Mountain x={120} y={830} w={700} h={300} c={pc('#7fb877', '#4daf63')} />
      <Mountain x={1800} y={830} w={700} h={320} c={pc('#7fb877', '#4daf63')} />
      <path d="M0,840 Q600,800 1200,840 T1920,830 L1920,1080 L0,1080z" fill={pc('#8bcf77', '#45a35c')} stroke={INK} strokeWidth={4} />
    </>;
    case 'night': return <>
      <rect width={1920} height={1080} fill={pc('#1f2547', '#17204f')} />
      {Array.from({length: 60}, (_, i) => {
        const x = (i * 337) % 1900 + 10, y = (i * 191) % 640 + 20, tw = 0.5 + 0.5 * Math.sin(f / 8 + i * 1.7);
        return <circle key={i} cx={x} cy={y} r={2 + (i % 3) + tw * 2} fill="#fff6c8" opacity={0.4 + tw * 0.6} />;
      })}
      <circle cx={1560} cy={200} r={80} fill="#fff3b0" stroke={INK} strokeWidth={4} />
      <circle cx={1595} cy={180} r={72} fill={pc('#1f2547', '#17204f')} />
      <path d="M0,760 Q300,700 640,750 Q1000,690 1320,750 Q1640,700 1920,740 L1920,880 L0,880z" fill={pc('#2c3460', '#273273')} stroke={INK} strokeWidth={4} />
      <rect y={860} width={1920} height={220} fill={pc('#384070', '#323d86')} /><line x1={0} y1={860} x2={1920} y2={860} stroke={INK} strokeWidth={5} />
    </>;
    case 'temple': return <>
      <rect width={1920} height={1080} fill="#5a3a2a" />
      <rect x={0} y={0} width={1920} height={120} fill="#3f2a1e" stroke={INK} strokeWidth={5} />
      {Array.from({length: 6}, (_, i) => <line key={i} x1={i * 384} y1={0} x2={i * 384} y2={120} stroke={INK} strokeWidth={4} />)}
      <rect x={520} y={300} width={880} height={330} fill="#7a4d33" stroke={INK} strokeWidth={5} />
      <rect x={500} y={610} width={920} height={34} fill="#5b3a26" stroke={INK} strokeWidth={5} />
      {[0, 1, 2, 3, 4].map((i) => {
        const x = 620 + i * 170, h = i === 2 ? 240 : 190;
        return <g key={i}>
          <rect x={x - 40} y={610 - h} width={80} height={h} rx={8} fill="#2b2b33" stroke="#d9a63a" strokeWidth={4} />
          <rect x={x - 26} y={610 - h + 22} width={52} height={h - 60} fill="#3a3a44" />
          <path d={`M${x - 52},${610 - h + 4} Q${x},${610 - h - 28} ${x + 52},${610 - h + 4}z`} fill="#2b2b33" stroke="#d9a63a" strokeWidth={4} />
        </g>;
      })}
      {[200, 1720].map((x) => <rect key={x} x={x - 34} y={120} width={68} height={740} fill="#b0322a" stroke={INK} strokeWidth={5} />)}
      {[380, 1540].map((x) => <g key={x}>
        <rect x={x - 6} y={560} width={12} height={300} fill="#8a6a3c" stroke={INK} strokeWidth={3} />
        <circle cx={x} cy={548} r={18 + Math.sin(f / 4 + x) * 3} fill="#ffb648" stroke={INK} strokeWidth={3} />
      </g>)}
      <rect y={860} width={1920} height={220} fill="#7a5a3e" /><line x1={0} y1={860} x2={1920} y2={860} stroke={INK} strokeWidth={5} />
    </>;
    case 'palace': return <>
      <rect width={1920} height={1080} fill={v ? 'url(#skyV)' : SKY} />{clouds}
      <rect x={560} y={260} width={800} height={230} fill={pc('#c0453a', '#d23a2a')} stroke={INK} strokeWidth={5} />
      {[620, 760, 900, 1020, 1160, 1300].map((x) => <rect key={x} x={x - 14} y={260} width={28} height={230} fill="#8f2e25" stroke={INK} strokeWidth={3} />)}
      {[830, 960, 1090].map((x) => <rect key={x} x={x - 44} y={340} width={88} height={150} fill={pc('#5a3b24', '#5a3420')} stroke={INK} strokeWidth={4} />)}
      <Roof x={960} y={260} w={980} h={150} />
      <rect x={480} y={490} width={960} height={40} fill={pc('#e8e2d2', '#f2e6c8')} stroke={INK} strokeWidth={5} />
      {Array.from({length: 8}, (_, i) => {
        const y = 530 + i * 41, w = 700 + i * 120;
        return <rect key={i} x={960 - w / 2} y={y} width={w} height={41} fill={i % 2 ? '#e0d8c4' : '#ece5d3'} stroke={INK} strokeWidth={4} />;
      })}
      <rect x={0} y={530} width={300} height={330} fill={pc('#9ed98a', '#5cb86a')} stroke={INK} strokeWidth={4} />
      <rect x={1620} y={530} width={300} height={330} fill={pc('#9ed98a', '#5cb86a')} stroke={INK} strokeWidth={4} />
      <rect y={858} width={1920} height={222} fill={pc('#d9cfb8', '#d1a565')} /><line x1={0} y1={858} x2={1920} y2={858} stroke={INK} strokeWidth={5} />
    </>;
    default: return null;
  }
};
const BG2_KINDS = ['paper', 'field', 'plain', 'wall', 'river', 'mountain', 'night', 'temple', 'palace'];

/** 鲜明配色 extras: a deeper sky gradient, a soft pool of light behind the middle and gently darker edges, all inside the
 *  background so faces, props and text keep their own colours. */
const VividDefs: React.FC = () => <defs>
  <linearGradient id="skyV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2f7fc6" /><stop offset="0.45" stopColor="#5fa8de" /><stop offset="0.8" stopColor="#a6d8f2" /></linearGradient>
  <radialGradient id="shadowV"><stop offset="0" stopColor="#2a1408" stopOpacity="0.34" /><stop offset="0.6" stopColor="#2a1408" stopOpacity="0.18" /><stop offset="1" stopColor="#2a1408" stopOpacity="0" /></radialGradient>
  <linearGradient id="hazeV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dcefff" stopOpacity="0" /><stop offset="1" stopColor="#dcefff" stopOpacity="0.5" /></linearGradient>
  <filter id="grainV" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.42" numOctaves="2" seed="7" stitchTiles="stitch" />
    <feColorMatrix values="0 0 0 0 0.16  0 0 0 0 0.09  0 0 0 0 0.03  0 0 0 -1.1 0.62" /></filter>
  <radialGradient id="poolV" cx="0.5" cy="0.62" r="0.62"><stop offset="0" stopColor="#fff6dc" stopOpacity="0.28" /><stop offset="0.55" stopColor="#fff6dc" stopOpacity="0" />
    <stop offset="0.85" stopColor="#1a1020" stopOpacity="0" /><stop offset="1" stopColor="#1a1020" stopOpacity="0.16" /></radialGradient>
</defs>;
const VividLight: React.FC = () => <rect width={1920} height={1080} fill="url(#poolV)" />;
/** Where each background's ground starts (its horizon), and whether it is outdoors (gets sky glow at the horizon). */
const HORIZON: Record<string, [number, boolean]> = {sky: [800, true], field: [690, true], plain: [700, true], wall: [860, true], river: [560, true],
  mountain: [820, true], palace: [860, true], night: [750, false], room: [860, false], hall: [860, false], temple: [860, false], dark: [880, false]};
/** 鲜明配色 depth: ground deepens toward the viewer, walls darken toward the ceiling, a faint band of sky light on the horizon. */
const VividShade: React.FC<{kind: string}> = ({kind}) => {
  const h = HORIZON[kind];
  if (!h) return null;
  const [y, out] = h;
  return <>
    <defs>
      <linearGradient id="groundV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a1408" stopOpacity="0" /><stop offset="1" stopColor="#2a1408" stopOpacity="0.26" /></linearGradient>
      <linearGradient id="wallV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a1408" stopOpacity="0.28" /><stop offset="0.6" stopColor="#2a1408" stopOpacity="0" /></linearGradient>
      <linearGradient id="glowV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff8e0" stopOpacity="0" /><stop offset="0.7" stopColor="#fff8e0" stopOpacity="0.35" /><stop offset="1" stopColor="#fff8e0" stopOpacity="0" /></linearGradient>
      <linearGradient id="nightV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#05081e" stopOpacity="0.45" /><stop offset="1" stopColor="#5a3f8a" stopOpacity="0.25" /></linearGradient>
    </defs>
    {!out && kind !== 'night' && <rect width={1920} height={y} fill="url(#wallV)" />}
    {out && <rect y={y - 140} width={1920} height={150} fill="url(#glowV)" />}
    <rect y={y} width={1920} height={1080 - y} fill="url(#groundV)" />
  </>;
};
const BG: React.FC<{kind: string; f: number; v?: boolean; tone?: string}> = ({kind, f, v, tone}) => {
  if (v && kind !== 'white') return <><VividDefs /><BGBase kind={kind} f={f} v /><VividShade kind={kind} />
    {tone && <rect width={1920} height={1080} fill={tone} opacity={0.3} style={{mixBlendMode: 'soft-light'}} />}{/* 段落主色调 */}
    <rect width={1920} height={1080} filter="url(#grainV)" opacity={0.3} />{/* 纸纹颗粒: flat colour reads as print */}
    <VividLight /></>;
  return <BGBase kind={kind} f={f} v={v} />;
};
/** 八卦 background (玄幻): a night-violet sky, a glowing 太极 turning in the middle, the eight trigrams (先天八卦) on a ring
 * turning the other way with their names, gold light rising. */
const TRI: [string, number[]][] = [['乾', [1, 1, 1]], ['巽', [0, 1, 1]], ['坎', [0, 1, 0]], ['艮', [0, 0, 1]], ['坤', [0, 0, 0]], ['震', [1, 0, 0]], ['离', [1, 0, 1]], ['兑', [1, 1, 0]]];
const Bagua: React.FC<{f: number}> = ({f}) => {
  const cx = 960, cy = 440, R0 = 150;
  const rnd = (i: number) => Math.abs(Math.sin(i * 91.7 + 3.3) * 1e4 % 1);
  return <>
    <defs>
      <radialGradient id="bgBagua" cx="50%" cy="42%" r="75%"><stop offset="0" stopColor="#3a2a7a" /><stop offset="0.55" stopColor="#170f3c" /><stop offset="1" stopColor="#06051a" /></radialGradient>
      <radialGradient id="bgHalo" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#ffe08a" stopOpacity={0.55} /><stop offset="1" stopColor="#ffe08a" stopOpacity={0} /></radialGradient>
      <filter id="bgGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation={6} result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
    </defs>
    <rect width={1920} height={1080} fill="url(#bgBagua)" />
    {Array.from({length: 90}, (_, i) => <circle key={i} cx={rnd(i) * 1920} cy={rnd(i + 200) * 1080} r={1 + rnd(i + 400) * 2.2} fill="#fff" opacity={0.25 + 0.6 * Math.abs(Math.sin(f / 12 + i))} />)}
    <circle cx={cx} cy={cy} r={520} fill="url(#bgHalo)" opacity={0.5 + 0.1 * Math.sin(f / 9)} />
    <g transform={`translate(${cx},${cy}) rotate(${-f * 0.35})`} filter="url(#bgGlow)">
      <circle r={455} fill="none" stroke="#f2c443" strokeWidth={4} opacity={0.8} />
      <circle r={410} fill="none" stroke="#7fe3ff" strokeWidth={2} opacity={0.6} strokeDasharray="6 10" />
      <circle r={250} fill="none" stroke="#f2c443" strokeWidth={3} opacity={0.7} />
      {TRI.map(([name, lines], i) => <g key={name} transform={`rotate(${i * 45})`}>
        {lines.map((yang, j) => { const yy = -(282 + j * 30); return yang
          ? <rect key={j} x={-62} y={yy - 9} width={124} height={18} rx={4} fill="#f2c443" />
          : <g key={j}><rect x={-62} y={yy - 9} width={52} height={18} rx={4} fill="#f2c443" /><rect x={10} y={yy - 9} width={52} height={18} rx={4} fill="#f2c443" /></g>; })}
        <text y={-418} textAnchor="middle" fontSize={44} fontWeight={900} fill="#fff3c4" style={{fontFamily: SERIF}}>{name}</text>
      </g>)}
    </g>
    <g transform={`translate(${cx},${cy}) rotate(${f * 1.2})`} filter="url(#bgGlow)">
      <circle r={R0 + 10} fill="none" stroke="#fff3c4" strokeWidth={4} opacity={0.8} />
      <circle r={R0} fill="#f8f4e6" />
      <path d={`M0,${-R0} A${R0},${R0} 0 0 1 0,${R0} A${R0 / 2},${R0 / 2} 0 0 1 0,0 A${R0 / 2},${R0 / 2} 0 0 0 0,${-R0}z`} fill="#15112a" />
      <circle cy={-R0 / 2} r={R0 / 7} fill="#15112a" />
      <circle cy={R0 / 2} r={R0 / 7} fill="#f8f4e6" />
    </g>
    {Array.from({length: 26}, (_, i) => { const t = ((f * 0.6 + rnd(i + 70) * 600) % 600) / 600;
      return <circle key={i} cx={200 + rnd(i + 90) * 1520} cy={1040 - t * 900} r={2 + rnd(i) * 3} fill="#ffd84a" opacity={Math.sin(t * Math.PI) * 0.8} />; })}
    <ellipse cx={960} cy={905} rx={720} ry={70} fill="#7fe3ff" opacity={0.12} />
    <rect y={900} width={1920} height={180} fill="#0b0920" opacity={0.55} />
  </>;
};
const BGBase: React.FC<{kind: string; f: number; v?: boolean}> = ({kind, f, v}) => {
  const pc = (a: string, b: string) => (v ? b : a);
  if (BG2_KINDS.includes(kind)) return <BG2 kind={kind} f={f} v={v} />;
  if (kind === 'white') return <rect width={1920} height={1080} fill="#fff" />;  // asset sheets (角色图)
  if (kind === 'bagua') return <Bagua f={f} />;
  if (kind === 'dark') return <>
    <rect width={1920} height={1080} fill={pc('#4a4d5c', '#3d4466')} />
    {Array.from({length: 9}, (_, i) => <g key={i}>{Array.from({length: 6}, (_, j) => <rect key={j} x={(i * 230 + (j % 2) * 115) - 60} y={j * 140} width={220} height={130} fill={pc('#525667', '#47507a')} stroke="#43465300" />)}</g>)}
    <rect y={880} width={1920} height={200} fill={pc('#3a3c47', '#2f3552')} />
    <rect x={820} y={120} width={280} height={150} fill="#2f313b" stroke={INK} strokeWidth={6} />
    {[0, 1, 2, 3].map((i) => <line key={i} x1={860 + i * 66} y1={120} x2={860 + i * 66} y2={270} stroke={INK} strokeWidth={10} />)}
  </>;
  if (kind === 'room' || kind === 'hall') return <>
    <rect width={1920} height={1080} fill={kind === 'hall' ? pc('#f3e3c4', '#f0c98a') : pc('#f6ecd9', '#f3d6a6')} />
    <rect y={860} width={1920} height={220} fill={pc('#d6b88a', '#b9824a')} />
    <line x1={0} y1={860} x2={1920} y2={860} stroke={INK} strokeWidth={5} />
    {kind === 'hall' && [260, 1660].map((x) => <rect key={x} x={x - 30} y={0} width={60} height={860} fill={pc('#c0453a', '#d23a2a')} stroke={INK} strokeWidth={5} />)}
  </>;
  // sky: flat blue sky, clouds drifting, green ground
  const d = (f * 0.4) % 2400;
  return <>
    <rect width={1920} height={1080} fill="#bfe6fb" />
    <Cloud x={200 + d * 0.3} y={150} s={1.1} /><Cloud x={1300 - d * 0.2} y={110} /><Cloud x={900 + d * 0.15} y={230} s={0.7} />
    <path d="M0,820 Q480,770 960,800 T1920,790 L1920,1080 L0,1080z" fill={pc('#9ed98a', '#5cb86a')} />
    <path d="M0,880 Q600,850 1200,880 T1920,870 L1920,1080 L0,1080z" fill={pc('#8bcf77', '#45a35c')} />
  </>;
};

type Mark = {x: number; y: number; text?: string; at?: number; color?: string};
type Prop = {map?: any; kind: string; x: number; y: number; s?: number; at?: number; text?: string; w?: number; n?: number;
  color?: string; lit?: boolean; marks?: Mark[]; field?: boolean; dir?: number; h?: number; until?: number; top?: boolean; place?: any; dx?: number; dy?: number};

const SERIF = '"Noto Serif SC", serif';
const Wheel: React.FC<{x: number; y: number; r: number; f: number; spin?: number}> = ({x, y, r, f, spin = 0}) => (
  <g transform={`translate(${x},${y}) rotate(${f * spin})`} stroke={INK} strokeWidth={5}>
    <circle r={r} fill="#c9935a" /><circle r={r * 0.72} fill="#e8c48a" />
    {[0, 45, 90, 135].map((a) => <line key={a} x1={-Math.cos(rad(a)) * r * 0.72} y1={-Math.sin(rad(a)) * r * 0.72} x2={Math.cos(rad(a)) * r * 0.72} y2={Math.sin(rad(a)) * r * 0.72} strokeWidth={4} />)}
    <circle r={r * 0.16} fill={INK} />
  </g>
);
/** Side-view Q horse, facing right, hooves at y = 0, ~230 tall. */
const Horse: React.FC<{f: number; c?: string; trot?: boolean}> = ({f, c = '#c98a4e', trot}) => {
  const lg = (x: number, ph: number) => { const a = trot ? Math.sin(f * 0.5 + ph) * 18 : 0;
    return <path key={x} d={`M${x},-100 l${Math.sin(rad(a)) * 50},${Math.cos(rad(a)) * 50} l0,50`} stroke={INK} strokeWidth={14} fill="none" strokeLinecap="round" strokeLinejoin="round" />; };
  const nod = Math.sin(f / 10) * 3;
  return <g>
    {lg(-70, 0)}{lg(-40, Math.PI)}{lg(50, Math.PI)}{lg(80, 0)}
    <path d={`M-110,-120 Q-150,-110 -160,-50`} stroke={INK} strokeWidth={10} fill="none" strokeLinecap="round" />
    <ellipse cx={0} cy={-130} rx={120} ry={56} fill={c} stroke={INK} strokeWidth={5} />
    <g transform={`rotate(${nod} 90 -150)`}>
      <path d="M70,-160 L110,-230 L170,-210 L150,-160z" fill={c} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <path d="M100,-250 L190,-232 Q214,-212 196,-196 L120,-200z" fill={c} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <path d="M96,-240 Q70,-210 74,-160 L100,-170 Q96,-210 112,-238z" fill={INK} />
      <circle cx={150} cy={-226} r={6} fill={INK} /><circle cx={152} cy={-228} r={2} fill="#fff" />
      <path d="M118,-252 L126,-276 L136,-250z" fill={c} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
    </g>
  </g>;
};
const Flame: React.FC<{f: number; s?: number; seed?: number}> = ({f, s = 1, seed = 0}) => {
  const k = (i: number) => 1 + Math.sin(f * 0.7 + i * 2.1 + seed) * 0.12;
  return <g transform={`scale(${s})`} strokeLinejoin="round">
    <path d={`M-50,0 Q-64,${-70 * k(0)} -20,${-110 * k(1)} Q-18,-70 0,${-150 * k(2)} Q26,-80 30,${-112 * k(3)} Q64,-60 50,0z`} fill="#ff8a3a" stroke={INK} strokeWidth={5} />
    <path d={`M-26,0 Q-34,-40 -6,${-70 * k(4)} Q8,-40 14,${-80 * k(5)} Q36,-36 26,0z`} fill="#ffd84a" />
  </g>;
};
const StarShape: React.FC<{r: number; c?: string}> = ({r, c = '#ffd84a'}) => (
  <path d={Array.from({length: 10}, (_, i) => { const a = rad(i * 36 - 90), rr = i % 2 ? r * 0.45 : r; return `${i ? 'L' : 'M'}${Math.cos(a) * rr},${Math.sin(a) * rr}`; }).join(' ') + 'z'} fill={c} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
);
const Ding: React.FC = () => (
  <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
    <path d="M-62,-150 L-62,-196 L-44,-196 L-44,-160 M44,-160 L44,-196 L62,-196 L62,-150" fill="none" strokeWidth={8} />
    <path d="M-86,-150 L86,-150 Q90,-60 40,-46 L-40,-46 Q-90,-60 -86,-150z" fill="#b98a4a" />
    <path d="M-80,-124 L80,-124" stroke="#7d5a2c" strokeWidth={8} />
    {[-50, 0, 50].map((x) => <path key={x} d={`M${x - 10},-112 q10,-12 20,0 q-10,12 -20,0`} fill="none" stroke="#7d5a2c" strokeWidth={4} />)}
    <path d="M-50,-46 L-58,0 M0,-46 L0,0 M50,-46 L58,0" strokeWidth={14} strokeLinecap="round" fill="none" />
  </g>
);
/** Art for the Q版 kit props, drawn at the origin with the base at y = 0. Also used for things held in the hand. */
const propArt = (p: Prop, f: number): React.ReactNode => {
  switch (p.kind) {
    case 'flag': { // 小旗 on a pole; text one or two characters
      const c = p.color ?? '#c0453a', wv = Math.sin(f / 6) * 10;
      return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
        <line x1={0} y1={0} x2={0} y2={-300} strokeWidth={8} strokeLinecap="round" />
        <path d={`M4,-292 Q60,${-310 + wv} 130,-292 Q120,${-250 + wv} 136,-200 Q70,${-216 - wv} 4,-200z`} fill={c} />
        {p.text && <text x={68} y={-228} textAnchor="middle" fontSize={p.text.length > 1 ? 40 : 62} fontWeight={900} fill="#fff" stroke="none" style={{fontFamily: SERIF}}>{p.text}</text>}
        <circle cx={0} cy={-306} r={9} fill="#d9a63a" />
      </g>;
    }
    case 'ding': { const n = p.n ?? 1; return <g>{Array.from({length: n}, (_, i) => <g key={i} transform={`translate(${(i - (n - 1) / 2) * 190},0)`}><Ding /></g>)}</g>; }
    case 'boat': { const bob = Math.sin(f / 9) * 6, rk = Math.sin(f / 13) * 2;
      return <g transform={`translate(0,${bob}) rotate(${rk})`} stroke={INK} strokeWidth={5} strokeLinejoin="round">
        <line x1={0} y1={-60} x2={0} y2={-320} strokeWidth={8} />
        <path d="M8,-310 Q110,-200 8,-90z" fill="#f6ecd9" />
        <path d="M-200,-70 L200,-70 Q170,0 120,10 L-120,10 Q-170,0 -200,-70z" fill="#a36d40" />
        <line x1={-180} y1={-44} x2={180} y2={-44} stroke="#7a4d2b" strokeWidth={5} />
      </g>; }
    case 'horse': return <Horse f={f} c={p.color} />;
    case 'chariot': return <g>
      <g transform="translate(150,0)"><Horse f={f} c={p.color} trot /></g>
      <path d="M-60,-100 L180,-150" stroke={INK} strokeWidth={8} strokeLinecap="round" />
      <path d="M-210,-200 L-40,-200 L-40,-90 L-210,-90z" fill="#a36d40" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <line x1={-200} y1={-170} x2={-50} y2={-170} stroke="#d9a63a" strokeWidth={6} />
      <path d="M-200,-200 L-200,-290" stroke={INK} strokeWidth={6} />
      <path d="M-196,-290 L-140,-276 L-196,-262z" fill="#c0453a" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      <Wheel x={-125} y={-80} r={80} f={f} spin={6} />
    </g>;
    case 'slips': { // 竹简, unrolled; text runs top to bottom, right to left
      const txt = p.text ?? '', n = Math.max(6, Math.min(12, txt.length + 2)), w = 34;
      const cols = Array.from({length: n}, (_, i) => i);
      return <g stroke={INK} strokeWidth={4}>
        {cols.map((i) => <rect key={i} x={-n * w / 2 + i * w} y={-300} width={w} height={260} rx={4} fill={i % 2 ? '#e8cf8e' : '#f0dba0'} />)}
        <line x1={-n * w / 2} y1={-260} x2={n * w / 2} y2={-260} stroke="#8a5a33" strokeWidth={4} />
        <line x1={-n * w / 2} y1={-80} x2={n * w / 2} y2={-80} stroke="#8a5a33" strokeWidth={4} />
        {[...txt].map((ch, i) => { const col = Math.floor(i / 5), row = i % 5;
          return <text key={i} x={n * w / 2 - w * 1.5 - col * w * 1} y={-222 + row * 34} textAnchor="middle" fontSize={28} fontWeight={800} fill={INK} stroke="none" style={{fontFamily: SERIF}}>{ch}</text>; })}
      </g>;
    }
    case 'box': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
      <rect x={-90} y={-110} width={180} height={110} rx={8} fill="#8a3a2a" />
      <path d="M-98,-110 L98,-110 L86,-150 L-86,-150z" fill="#a8483a" />
      <line x1={-90} y1={-60} x2={90} y2={-60} stroke="#d9a63a" strokeWidth={6} />
      <rect x={-16} y={-122} width={32} height={30} rx={4} fill="#f2c443" />
    </g>;
    case 'altar': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
      <rect x={-260} y={-60} width={520} height={60} fill="#b8b2a2" />
      <rect x={-200} y={-120} width={400} height={60} fill="#ccc6b4" />
      <rect x={-140} y={-180} width={280} height={60} fill="#ddd7c6" />
      <path d="M-50,-180 L-40,-230 L40,-230 L50,-180z" fill="#b98a4a" />
      {[-20, 0, 20].map((x) => <g key={x}><line x1={x} y1={-230} x2={x} y2={-290} stroke="#8a6a3c" strokeWidth={4} />
        <path d={`M${x},-292 q${Math.sin(f / 8 + x) * 12},-30 0,-60 q${-Math.sin(f / 7 + x) * 12},-30 0,-60`} stroke="#bbb" strokeWidth={4} fill="none" opacity={0.7} /></g>)}
    </g>;
    case 'beacon': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
      <path d="M-110,0 L-80,-300 L80,-300 L110,0z" fill="#b8a47e" />
      {[-60, -140, -220].map((y) => <line key={y} x1={-100 - y / 30} y1={y} x2={100 + y / 30} y2={y} stroke="#8f7f5e" strokeWidth={4} />)}
      {[-70, -26, 18, 62].map((x) => <rect key={x} x={x - 4} y={-334} width={20} height={34} fill="#b8a47e" />)}
      {p.lit ? <g>
        <g transform="translate(0,-300)"><Flame f={f} s={1.3} /></g>
        {[0, 1, 2].map((i) => { const k = ((f / 40 + i / 3) % 1);
          return <circle key={i} cx={Math.sin(k * 6 + i) * 30} cy={-500 - k * 380} r={40 + k * 60} fill="#6a6a74" stroke="none" opacity={0.55 * (1 - k)} />; })}
      </g> : <path d="M-50,-300 L-20,-330 L10,-306 L40,-334 L56,-300z" fill="#8a6a3c" />}
    </g>;
    case 'bow': return <g stroke={INK} strokeLinecap="round">
      <path d="M0,-130 Q90,0 0,130" stroke="#8a5a33" strokeWidth={12} fill="none" />
      <line x1={0} y1={-130} x2={0} y2={130} strokeWidth={3} />
      <line x1={-40} y1={0} x2={120} y2={0} strokeWidth={5} /><path d="M120,0 l-20,-10 l0,20z" fill={INK} strokeWidth={3} />
    </g>;
    case 'axe': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
      <line x1={0} y1={0} x2={0} y2={-320} stroke="#8a5a33" strokeWidth={12} strokeLinecap="round" />
      <path d="M-6,-300 L90,-330 Q130,-260 90,-190 L-6,-220z" fill="#c9cdd6" />
      <path d="M-6,-300 L50,-316 L50,-204 L-6,-220z" fill="#b98a4a" />
    </g>;
    case 'cart': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
      <line x1={150} y1={-110} x2={300} y2={-150} strokeWidth={8} strokeLinecap="round" />
      <rect x={-170} y={-180} width={320} height={100} rx={8} fill="#b0322a" />
      <line x1={-160} y1={-150} x2={140} y2={-150} stroke="#d9a63a" strokeWidth={6} />
      <line x1={-10} y1={-180} x2={-10} y2={-330} strokeWidth={7} />
      <path d="M-180,-310 Q-10,-400 160,-310 Q-10,-336 -180,-310z" fill="#f2c443" />
      {[-150, -70, 50, 130].map((x) => <line key={x} x1={x} y1={-318} x2={x} y2={-290} stroke="#c0453a" strokeWidth={4} />)}
      <Wheel x={-10} y={-70} r={70} f={f} />
    </g>;
    case 'wheat': { const n = p.n ?? 1;
      return <g>{Array.from({length: n}, (_, j) => <g key={j} transform={`translate(${(j - (n - 1) / 2) * 120},0)`} stroke={INK} strokeWidth={4} strokeLinecap="round">
        {[-30, -15, 0, 15, 30].map((a, i) => { const sw = Math.sin(f / 12 + i + j) * 4 + a;
          const ex = Math.sin(rad(sw)) * 200, ey = -Math.cos(rad(sw)) * 200;
          return <g key={i}><line x1={0} y1={0} x2={ex} y2={ey} stroke="#b8902e" strokeWidth={5} />
            <ellipse cx={ex} cy={ey - 20} rx={12} ry={32} transform={`rotate(${sw} ${ex} ${ey - 20})`} fill="#f2c443" /></g>; })}
        <rect x={-26} y={-90} width={52} height={18} rx={6} fill="#c0453a" />
      </g>)}</g>;
    }
    case 'board': { // 牌子 on a post; also the countdown board
      const txt = p.text ?? '', fs = txt.length > 6 ? 46 : 64, bw = Math.max(240, txt.length * fs * (isLatin(txt) ? 0.58 : 1) + 80); // Latin letters are about half as wide
      return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
        <rect x={-10} y={-260} width={20} height={260} fill="#8a5a33" />
        <rect x={-bw / 2} y={-400} width={bw} height={150} rx={12} fill={p.color ?? '#f6ecd9'} />
        <rect x={-bw / 2 + 12} y={-388} width={bw - 24} height={126} rx={8} fill="none" stroke="#c9a46a" strokeWidth={4} />
        <text x={0} y={-325 + fs * 0.36} textAnchor="middle" fontSize={fs} fontWeight={900} fill={INK} stroke="none" style={{fontFamily: FONT}}>{txt}</text>
      </g>;
    }
    case 'fire': return <g>
      {[-40, 0, 40].map((x, i) => <rect key={x} x={x - 70} y={-20} width={140} height={22} rx={10} fill="#8a5a33" stroke={INK} strokeWidth={4} transform={`rotate(${(i - 1) * 14} ${x} -10)`} />)}
      <Flame f={f} s={1} />
    </g>;
    case 'footprint': return <g fill="#7a5a3e" opacity={0.75} stroke={INK} strokeWidth={4}>  {/* 巨人脚印, lying on the ground */}
      <ellipse cx={0} cy={-30} rx={190} ry={46} />
      {[-150, -95, -40, 15, 70].map((x, i) => <ellipse key={x} cx={x + 140} cy={-86 + i * 4} rx={22 - i * 2} ry={14} />)}
    </g>;
    case 'sheep': { const hop = Math.abs(Math.sin(f / 6)) * 4;
      return <g transform={`translate(0,${-hop})`} stroke={INK} strokeWidth={4}>
        {[-40, 40].map((x) => <line key={x} x1={x} y1={-40} x2={x} y2={0} strokeWidth={10} strokeLinecap="round" />)}
        {[[-50, -80], [-10, -96], [30, -84], [-30, -60], [20, -58]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={34} fill="#fff" />)}
        <ellipse cx={74} cy={-92} rx={26} ry={20} fill="#3a3a44" />
        <circle cx={80} cy={-96} r={4} fill="#fff" stroke="none" />
      </g>; }
    case 'bird': { const flap = Math.sin(f * 0.6) * 30, c = p.color ?? '#5a8fd0';  // color "#f2c443" + bigger s = 凤凰
      return <g transform={`translate(0,${Math.sin(f / 8) * 10})`} stroke={INK} strokeWidth={4} strokeLinejoin="round">
        {p.color && <path d="M-60,-10 Q-140,10 -170,-30 Q-120,-10 -90,-40 Q-150,-50 -160,-90 Q-110,-50 -60,-30z" fill="#e0433a" />}
        <path d={`M-10,-20 Q-40,${-70 - flap} -90,${-60 - flap * 1.4} Q-50,-30 -10,-10z`} fill={c} />
        <ellipse cx={0} cy={-20} rx={52} ry={30} fill={c} />
        <circle cx={46} cy={-44} r={24} fill={c} />
        <path d="M66,-48 L92,-40 L66,-34z" fill="#f2a43a" />
        <circle cx={52} cy={-50} r={4} fill={INK} stroke="none" />
        <path d={`M10,-20 Q30,${-70 + flap} 70,${-56 + flap * 1.2} Q40,-24 10,-10z`} fill={c} />
        {p.color && <path d="M40,-66 q-4,-26 10,-34 M48,-68 q2,-24 18,-28" stroke={c} strokeWidth={6} fill="none" strokeLinecap="round" />}
      </g>; }
    case 'glyph': { // 发光的大字（天命：「德」「道」）: a gold seal with the character, rays turning behind it
      const c = p.color ?? '#f2c443', pulse = 1 + Math.sin(f / 5) * 0.05;
      return <g transform={`scale(${pulse})`}>
        <g transform={`rotate(${f * 1.5})`} opacity={0.55}>{Array.from({length: 12}, (_, i) => <path key={i} d="M-14,-96 L0,-150 L14,-96z" fill={c} transform={`rotate(${i * 30})`} />)}</g>
        <circle r={98} fill={c} opacity={0.25} />
        <circle r={82} fill={c} stroke={INK} strokeWidth={6} />
        <circle r={68} fill="#fff6d8" stroke="#b8862a" strokeWidth={4} />
        <text y={32} textAnchor="middle" fontSize={92} fontWeight={900} fill="#a2261c" style={{fontFamily: SERIF}}>{p.text ?? '德'}</text>
      </g>; }
    case 'phoenix': { // 凤凰: long flowing tail plumes with eye spots, crest, wings beating; faces right (dir = -1 flips)
      const flap = Math.sin(f * 0.45), sway = Math.sin(f / 7);
      const plume = (i: number) => {
        const a = 12 + i * 14 + sway * 6, L2 = 260 + i * 30, ex = -Math.cos(rad(a)) * L2 - 40, ey = Math.sin(rad(a)) * L2 * 0.55 + 10;
        return <g key={i}>
          <path d={`M-40,0 C-120,${10 + i * 8} ${ex + 80},${ey - 40 + sway * 10} ${ex},${ey}`} fill="none" stroke={['#e0433a', '#f2a43a', '#f2c443', '#e0433a', '#c0392b'][i]} strokeWidth={16 - i} strokeLinecap="round" />
          <ellipse cx={ex} cy={ey} rx={20} ry={13} fill="#f2c443" stroke={INK} strokeWidth={3} transform={`rotate(${-a / 2} ${ex} ${ey})`} />
          <circle cx={ex} cy={ey} r={7} fill="#2f7fbf" stroke={INK} strokeWidth={2} />
        </g>;
      };
      const wing = (up: number, back: boolean) => <path transform={`rotate(${up} 0 -10)`} fill={back ? '#e0433a' : 'url(#phxWing)'} stroke={INK} strokeWidth={4} strokeLinejoin="round"
        d="M-10,-10 C-20,-80 30,-150 110,-170 C90,-140 100,-130 80,-112 C110,-118 120,-110 120,-100 C95,-90 92,-82 80,-74 C105,-70 110,-60 105,-52 C70,-48 50,-30 20,-6z" />;
      return <g transform={`translate(0,${Math.sin(f / 8) * 10})`} stroke={INK} strokeLinejoin="round">
        <defs><linearGradient id="phxBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffd84a" /><stop offset="1" stopColor="#e0433a" /></linearGradient>
          <linearGradient id="phxWing" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#e0433a" /><stop offset="0.6" stopColor="#f2a43a" /><stop offset="1" stopColor="#ffd84a" /></linearGradient></defs>
        {[4, 3, 2, 1, 0].map(plume)}
        {wing(-30 * flap - 15, true)}
        <path d="M-60,4 C-40,-30 30,-40 60,-26 C70,-10 50,20 0,24 C-30,26 -55,20 -60,4z" fill="url(#phxBody)" strokeWidth={4} />
        <path d="M44,-24 C58,-50 60,-78 78,-92 C92,-100 108,-96 112,-84 C100,-80 92,-70 90,-58 C86,-40 70,-20 56,-10z" fill="url(#phxBody)" strokeWidth={4} />
        <path d="M110,-88 L136,-80 L110,-74z" fill="#f2a43a" strokeWidth={3} />
        <circle cx={100} cy={-86} r={4} fill={INK} stroke="none" />
        <path d="M94,-96 q-6,-30 8,-44 M100,-98 q2,-26 20,-36 M88,-94 q-14,-22 -6,-40" fill="none" stroke="#e0433a" strokeWidth={5} strokeLinecap="round" />
        {[[102, -140], [120, -134], [82, -134]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={6} fill="#f2c443" strokeWidth={2} />)}
        {wing(40 * flap + 5, false)}
      </g>; }
    case 'ice': return <g stroke={INK} strokeWidth={4} strokeLinejoin="round">
      <path d="M-260,0 L-230,-50 L240,-56 L270,0z" fill="#cdeefc" />
      <path d="M-150,-30 L-110,-44 M60,-20 L120,-44 M140,-10 L180,-24" stroke="#fff" strokeWidth={5} strokeLinecap="round" />
    </g>;
    case 'baby': return <g transform="translate(0,-24)"><Baby s={1} /></g>;
    // —— 2026-12-09：段②③ 用到、之前没做的道具 ——
    case 'ligui': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">{/* 利簋：圆腹双耳，下面方座 */}
      <rect x={-88} y={-56} width={176} height={56} rx={4} fill="#a67a3e" />
      <path d="M-60,-56 L-48,-86 L48,-86 L60,-56z" fill="#b98a4a" />
      <path d="M-104,-200 L104,-200 Q108,-104 52,-86 L-52,-86 Q-108,-104 -104,-200z" fill="#b98a4a" />
      <path d="M-100,-180 q-58,8 -46,66 q8,14 34,4 M100,-180 q58,8 46,66 q-8,14 -34,4" fill="none" strokeWidth={11} strokeLinecap="round" />
      <path d="M-100,-176 L100,-176" stroke="#5f9e8a" strokeWidth={12} />
      {[-48, 0, 48].map((x) => <g key={x}><circle cx={x - 12} cy={-134} r={8} fill="#7d5a2c" strokeWidth={3} /><circle cx={x + 12} cy={-134} r={8} fill="#7d5a2c" strokeWidth={3} /></g>)}
      {[-60, -20, 20, 60].map((x) => <path key={x} d={`M${x - 12},-34 q12,-14 24,0`} fill="none" stroke="#7d5a2c" strokeWidth={4} />)}
    </g>;
    case 'hezun': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">{/* 何尊：喇叭口、鼓腹、圈足，四道扉棱 */}
      <path d="M-96,-340 L96,-340 L44,-236 Q100,-172 56,-112 L84,0 L-84,0 L-56,-112 Q-100,-172 -44,-236z" fill="#b98a4a" />
      <path d="M-62,-200 L62,-200 M-70,-140 L70,-140" stroke="#5f9e8a" strokeWidth={12} />
      <path d="M0,-330 L0,-250 M0,-220 L0,-120 M0,-100 L0,-10" stroke="#7d5a2c" strokeWidth={8} />
      <path d="M-40,-172 q-12,-14 -24,0 M40,-172 q12,-14 24,0" fill="none" stroke="#7d5a2c" strokeWidth={5} />
      <circle cx={-22} cy={-170} r={8} fill="#7d5a2c" strokeWidth={3} /><circle cx={22} cy={-170} r={8} fill="#7d5a2c" strokeWidth={3} />
    </g>;
    case 'copper': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">{/* 铜块 */}
      <path d="M-70,0 L-56,-52 L52,-52 L70,0z" fill="#c87b3a" /><path d="M-40,-40 L20,-40" stroke="#f0b070" strokeWidth={8} strokeLinecap="round" />
    </g>;
    case 'fish': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round" transform={`rotate(${Math.sin(f / 4) * 8})`}>{/* 白鱼 */}
      <path d="M60,-60 L110,-100 L106,-20z" fill="#eef2f6" />
      <ellipse cx={0} cy={-60} rx={80} ry={36} fill="#f8fbff" />
      <circle cx={-44} cy={-68} r={7} fill={INK} strokeWidth={0} /><path d="M-20,-86 q10,26 0,52" fill="none" strokeWidth={3} />
    </g>;
    case 'hoe': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">{/* 锄头 */}
      <line x1={0} y1={0} x2={0} y2={-300} stroke="#8a5a33" strokeWidth={12} strokeLinecap="round" />
      <path d="M-6,-300 L-80,-290 L-80,-250 L-6,-268z" fill="#9aa0aa" />
    </g>;
    case 'rod': return <g stroke={INK} strokeLinecap="round">{/* 鱼竿：竿子斜伸出去，线头一个直钩 */}
      <line x1={0} y1={0} x2={260} y2={-280} stroke="#8a6a3c" strokeWidth={9} />
      <line x1={260} y1={-280} x2={260} y2={-80} strokeWidth={2} />
      <line x1={260} y1={-80} x2={260} y2={-50} stroke="#f2c443" strokeWidth={6} />
    </g>;
    case 'qin': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">{/* 琴：长条木板 + 七根弦 */}
      <path d="M-170,-40 L170,-52 L172,-20 L-168,-8z" fill="#7a4d2b" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => <line key={i} x1={-150} y1={-36 + i * 4} x2={150} y2={-46 + i * 4} stroke="#f6ecd9" strokeWidth={2} />)}
    </g>;
    case 'bowl': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
      <path d="M-70,-70 L70,-70 Q66,-10 0,-6 Q-66,-10 -70,-70z" fill="#f6ecd9" /><path d="M-30,-6 L-24,6 L24,6 L30,-6" fill="#e0d2b8" />
      <path d="M-50,-74 q50,-24 100,0" fill="#fff" />
    </g>;
    case 'bed': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">{/* 卧榻 */}
      <rect x={-260} y={-110} width={520} height={60} rx={8} fill="#a36d40" />
      <rect x={-250} y={-150} width={460} height={46} rx={20} fill="#d9e4f2" />
      <rect x={180} y={-160} width={80} height={50} rx={16} fill="#fff" />
      {[-240, 240].map((x) => <rect key={x} x={x - 12} y={-56} width={24} height={56} fill="#7a4d2b" />)}
    </g>;
    case 'bomb': return <g stroke={INK} strokeWidth={5}>{/* 炸弹（“埋了个雷”） */}
      <circle cx={0} cy={-70} r={70} fill="#33333d" /><path d="M30,-130 q30,-40 60,-30" fill="none" stroke="#8a5a33" strokeWidth={7} />
      <circle cx={94} cy={-160} r={12 + Math.sin(f / 2) * 5} fill="#ffd84a" />
      <path d="M-30,-100 q10,-14 26,-14" fill="none" stroke="#fff" strokeWidth={6} strokeLinecap="round" />
    </g>;
    case 'lutai': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">{/* 鹿台：三层夯土高台，顶上一座楼阁 */}
      <path d="M-320,0 L-260,-130 L260,-130 L320,0z" fill="#c9a46a" />
      <path d="M-240,-130 L-190,-250 L190,-250 L240,-130z" fill="#d4b27a" />
      <path d="M-160,-250 L-120,-360 L120,-360 L160,-250z" fill="#dfc08a" />
      <path d="M-40,0 L-30,-360 L30,-360 L40,0z" fill="#b08850" />
      {[-2, -1, 0, 1, 2].map((i) => <line key={i} x1={-36 + 2} y1={-40 - i * 0 - (i + 2) * 70} x2={36 - 2} y2={-40 - (i + 2) * 70} strokeWidth={3} />)}
      <rect x={-110} y={-470} width={220} height={110} fill="#b0322a" />
      {[-70, 0, 70].map((x) => <rect key={x} x={x - 18} y={-450} width={36} height={90} fill="#7a2a22" />)}
      <path d="M-160,-470 Q0,-540 160,-470 L130,-500 Q0,-560 -130,-500z" fill="#3a3a44" />
    </g>;
    case 'leaf': return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">{/* 桐叶（桐叶封弟），2026-12-09 */}
      <line x1={0} y1={40} x2={0} y2={-10} strokeWidth={6} />
      <path d="M0,0 C-90,-20 -110,-120 -40,-170 C-20,-150 -10,-170 0,-190 C10,-170 20,-150 40,-170 C110,-120 90,-20 0,0z" fill="#7dbb4a" />
      <path d="M0,-5 L0,-170 M0,-60 L-50,-110 M0,-60 L50,-110 M0,-110 L-30,-150 M0,-110 L30,-150" fill="none" strokeWidth={3} stroke="#4d7f2a" />
    </g>;
    case 'star': return <g transform={`rotate(${Math.sin(f / 10) * 10}) scale(${1 + Math.sin(f / 5) * 0.08})`}><StarShape r={60} c={p.color} /></g>;
    default: return null;
  }
};
/** Distant crowd: n small figures in rows across width w, bobbing; base y. */
const Crowd: React.FC<{n: number; w: number; f: number; color?: string}> = ({n, w, f, color}) => {
  const rows = Math.max(1, Math.round(n / 14)), per = Math.ceil(n / rows);
  const cs = ['#3f5f8f', '#9a3b2e', '#c9a46a', '#3f7a5c', '#6b4f2a', '#55606e'];
  return <g>{Array.from({length: rows}, (_, r) => Array.from({length: per}, (_, i) => {
    const k = r * per + i; if (k >= n) return null;
    const x = -w / 2 + (i + 0.5 + (r % 2) * 0.5) * (w / per), y = -r * 28, bob = Math.abs(Math.sin(f / 7 + k * 1.3)) * 6;
    return <g key={k} transform={`translate(${x},${y - bob}) scale(${0.62 + r * -0.05})`} stroke={INK} strokeWidth={4}>
      <path d="M-20,0 L-16,-60 L16,-60 L20,0z" fill={color ?? cs[k % cs.length]} />
      <circle cx={0} cy={-84} r={26} fill="#fff" />
      <circle cx={-8} cy={-86} r={3} fill={INK} stroke="none" /><circle cx={8} cy={-86} r={3} fill={INK} stroke="none" />
    </g>;
  })).reverse()}</g>;
};
/** 简化地图板: board on an easel; marks x,y are 0..1 inside the board (pop in at their `at`). */
const MapBoard: React.FC<{p: Prop; f: number; dur: number}> = ({p, f, dur}) => {
  const W = p.w ?? 1000, H = p.h ?? W * 0.6, top = -H - 90;
  return <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
    <path d={`M${-W * 0.3},0 L${-W * 0.24},${top + H} M${W * 0.3},0 L${W * 0.24},${top + H}`} strokeWidth={12} strokeLinecap="round" />
    <rect x={-W / 2 - 16} y={top - 16} width={W + 32} height={H + 32} rx={14} fill="#8a5a33" />
    {p.map ? <HexMapView f={f} dur={dur} params={p.map} x={-W / 2} y={top} w={W} h={H} /> : p.field ? <>
    {/* field = true: 井田 — a plain field cut by two lines each way, drawn one after another (2026-12-14, 用户：只要画横竖线，出现井的样子) */}
    <rect x={-W / 2} y={top} width={W} height={H} fill="#dfe8b4" />
    {[[1 / 3, 'v'], [2 / 3, 'v'], [1 / 3, 'h'], [2 / 3, 'h']].map(([k, d], i) => {
      const t0 = (p.at ?? 0) * dur + i * 7, q = Math.max(0, Math.min(1, (f - t0) / 9));
      if (q <= 0) return null;
      const L = d === 'v' ? H : W;
      return <path key={i} d={d === 'v' ? `M${-W / 2 + W * (k as number)},${top} v${H}` : `M${-W / 2},${top + H * (k as number)} h${W}`}
        stroke="#6b4a22" strokeWidth={10} strokeLinecap="round" fill="none" strokeDasharray={L} strokeDashoffset={L * (1 - q)} />;
    })}
    </> : <>
    <rect x={-W / 2} y={top} width={W} height={H} fill="#f3e6c4" />
    <path d={`M${-W / 2 + 40},${top + H * 0.62} Q${-W * 0.25},${top + H * 0.25} ${-W * 0.02},${top + H * 0.42} T${W * 0.3},${top + H * 0.36} Q${W * 0.42},${top + H * 0.5} ${W / 2 - 20},${top + H * 0.44}`} stroke="#d9a63a" strokeWidth={14} fill="none" strokeLinecap="round" />
    <path d={`M${-W / 2 + 60},${top + H * 0.85} Q${-W * 0.1},${top + H * 0.72} ${W * 0.2},${top + H * 0.82} T${W / 2 - 20},${top + H * 0.78}`} stroke="#6ab8e8" strokeWidth={12} fill="none" strokeLinecap="round" />
    {[[-0.38, 0.3], [-0.3, 0.22], [0.34, 0.66]].map(([x, y], i) => <path key={i} d={`M${W * x - 40},${top + H * y + 20} L${W * x},${top + H * y - 30} L${W * x + 40},${top + H * y + 20}z`} fill="#9cbf86" strokeWidth={4} />)}
    </>}
    {(p.marks ?? []).map((m, i) => {
      const t = (m.at ?? 0) * dur; if (f < t) return null;
      const k = Easing.out(Easing.back(2.4))(Math.min(1, (f - t) / 8));
      const mx = (m.x <= 1.5 ? m.x - 0.5 : (m.x - p.x) / (p.s ?? 1) / W) * W, my = top + (m.y <= 1.5 ? m.y : 0.5) * H;
      const tl = (m.text ?? '').length;
      if (p.field) return <text key={i} x={mx} y={my + 26} textAnchor="middle" fontSize={Math.min(W, H * 1.6) * 0.16 * k} fontWeight={900} fill={m.color ?? '#5b6b2e'} stroke="none" style={{fontFamily: SERIF}}>{m.text}</text>;
      return <g key={i} transform={`translate(${mx},${my}) scale(${k})`}>
        <path d="M0,0 C-26,-30 -26,-60 0,-60 C26,-60 26,-30 0,0z" fill={m.color ?? '#e0433a'} strokeWidth={4} />
        <circle cx={0} cy={-40} r={8} fill="#fff" strokeWidth={3} />
        {m.text && <g transform="translate(0,-74)">
          <rect x={-tl * 17 - 14} y={-30} width={tl * 34 + 28} height={44} rx={10} fill="#fff" strokeWidth={3} />
          <text x={0} y={4} textAnchor="middle" fontSize={30} fontWeight={800} fill={INK} stroke="none" style={{fontFamily: FONT}}>{m.text}</text>
        </g>}
      </g>;
    })}
  </g>;
};
const FLIPPABLE = ['horse', 'chariot', 'boat', 'cart', 'bow', 'axe', 'sheep', 'bird'];
/** A prop held in the front hand: small, grip at the hand. */
const HeldItem: React.FC<{kind: string; f: number}> = ({kind, f}) => {
  const grip: Record<string, [number, number, number]> = {  // [dx, dy, scale] so the handle sits in the hand
    bow: [6, 0, 0.62], axe: [0, 150, 0.5], flag: [0, 120, 0.5], slips: [0, 60, 0.32], box: [0, 40, 0.42],
    board: [0, 160, 0.38], ding: [0, 40, 0.38], fire: [0, -4, 0.4], star: [0, -30, 0.45], wheat: [0, 40, 0.45], leaf: [0, 10, 0.55], hoe: [0, 150, 0.5], rod: [0, 40, 0.6], qin: [0, 30, 0.45], bowl: [0, 30, 0.4], fish: [0, 40, 0.45], copper: [0, 20, 0.45], ligui: [0, 60, 0.35], hezun: [0, 80, 0.3],
  };
  const [dx, dy, k] = grip[kind] ?? [0, 0, 0.4];
  const art = propArt({kind, x: 0, y: 0}, f);
  return art ? <g transform={`translate(${dx},${dy}) scale(${k})`}>{art}</g> : null;
};
// fall = 0.45: from 45% of the shot the prop topples over around its foot (a tree struck by lightning, wheat flattened)
const PropView: React.FC<{p: Prop; f: number; dur: number; gf?: number}> = (props) => {
  const {p, f, dur} = props;
  const fa = (p as any).fall;
  if (fa === undefined || f < fa * dur) return <PropBody {...props} />;
  const k = Easing.out(Easing.bounce)(Math.min(1, (f - fa * dur) / 12));
  const dir = (p as any).fallDir ?? (p.kind === 'tree' ? -1 : 1);
  return <g transform={`rotate(${dir * 82 * k} ${p.x} ${p.y})`}><PropBody {...props} /></g>;
};
const PropBody: React.FC<{p: Prop; f: number; dur: number; gf?: number}> = ({p, f, dur, gf = f}) => {
  const s = p.s ?? 1;
  const t = (p.at ?? 0) * dur;
  // a prop with `at` pops in at that moment (bars drop instead, below)
  const pop = p.at === undefined || p.kind === 'bars' ? 1 : f < t ? 0 : Easing.out(Easing.back(2.2))(Math.min(1, (f - t) / 8));
  if (pop <= 0) return null;
  if (p.until !== undefined && f >= p.until * dur) return null;  // gone from `until` on (picked up, taken away)
  const g = (c: React.ReactNode) => <g transform={`translate(${p.x},${p.y}) scale(${s * pop})`}>{c}</g>;
  switch (p.kind) {
    case 'tree': return <Tree x={p.x} y={p.y} s={s} />;
    case 'table': { // long meeting table, front view
      const w = p.w ?? 1300;
      return g(<g stroke={INK} strokeWidth={5}>
        <rect x={-w / 2} y={-20} width={w} height={34} rx={6} fill="#8a5a33" />
        <rect x={-w / 2 + 20} y={14} width={w - 40} height={150} fill="#a36d40" />
        {[-w / 2 + 50, w / 2 - 50].map((x) => <rect key={x} x={x - 14} y={14} width={28} height={170} fill="#7a4d2b" />)}
      </g>);
    }
    case 'throne': return g(<g stroke={INK} strokeWidth={5}>
      <rect x={-80} y={-260} width={160} height={260} rx={10} fill="#d9a63a" />
      <rect x={-60} y={-230} width={120} height={150} rx={8} fill="#b0322a" />
    </g>);
    case 'banner': return g(<g stroke={INK} strokeWidth={5}>
      <rect x={-90} y={-130} width={180} height={230} fill="#1f1f27" />
      <text x={0} y={40} textAnchor="middle" fontSize={isLatin(p.text ?? '姬') ? Math.min(150, Math.round(240 / (p.text ?? '').length)) : 150} fontWeight={900} fill="#f2c443" stroke="none" style={{fontFamily: '"Noto Serif SC", serif'}}>{p.text ?? '姬'}</text>
    </g>);
    case 'plaque': return g(<g>
      <rect x={-(p.text ?? '').length * 30 - 30} y={-42} width={(p.text ?? '').length * 60 + 60} height={84} rx={10} fill="#2b2b33" stroke="#d9a63a" strokeWidth={6} />
      <text x={0} y={20} textAnchor="middle" fontSize={54} fontWeight={900} fill="#f2c443" style={{fontFamily: '"Noto Serif SC", serif'}}>{p.text}</text>
    </g>);
    case 'chair': return g(<g stroke={INK} strokeWidth={5}><rect x={-46} y={-150} width={92} height={150} rx={10} fill={p.text === 'big' ? '#b0322a' : '#7a4d2b'} /></g>);
    case 'bars': { // prison bars drop from the top at `at`
      const k = interpolate(f, [t, t + 6], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.quad)});
      const bounce = f > t + 6 && f < t + 14 ? Math.sin((f - t - 6) * 0.9) * 10 * (1 - (f - t - 6) / 8) : 0;
      const w = p.w ?? 360, n = p.n ?? 6;
      return <g transform={`translate(${p.x},${p.y - (1 - k) * 1100 + bounce}) scale(${s})`} stroke={INK} strokeWidth={5}>
        <rect x={-w / 2 - 14} y={-520} width={w + 28} height={30} fill="#6b6f7d" />
        {Array.from({length: n}, (_, i) => <rect key={i} x={-w / 2 + (i * w) / (n - 1) - 9} y={-500} width={18} height={500} fill="#8a8f9e" />)}
        <rect x={-w / 2 - 14} y={-10} width={w + 28} height={22} fill="#6b6f7d" />
      </g>;
    }
    case 'house': return g(<g stroke={INK} strokeWidth={5}>
      <rect x={-110} y={-160} width={220} height={160} fill="#f4d9a8" /><path d="M-140,-160 L0,-260 L140,-160z" fill="#c0614a" strokeLinejoin="round" />
      <rect x={-30} y={-90} width={60} height={90} fill="#8a5a33" />
    </g>);
    case 'hill': return g(<path d="M-300,0 Q-120,-260 0,-260 Q140,-260 300,0z" fill="#86c472" stroke={INK} strokeWidth={5} />);
    case 'crowd': return g(<Crowd n={p.n ?? 20} w={p.w ?? 800} f={gf} color={p.color} />);
    case 'mapboard': return g(<MapBoard p={p} f={f} dur={dur} />);
    default: {
      const art = propArt(p, gf);
      if (!art) return null;
      return g(FLIPPABLE.includes(p.kind) && p.dir === -1 ? <g transform="scale(-1,1)">{art}</g> : art);
    }
  }
};

// ---------------- effects ----------------
type Fx = {at: number; kind: string; x: number; y: number; s?: number; len?: number; angle?: number; place?: any; dx?: number; dy?: number; [k: string]: any};
const FxView: React.FC<{fx: Fx; f: number; dur: number; pass?: 'under' | 'over'}> = ({fx, f, dur, pass = 'over'}) => {
  const t = fx.at * dur, len = (fx.len ?? 0.18) * dur;
  if (f < t || f > t + len) return null;
  if (BIG_FX.includes(fx.kind)) return <BigFxView fx={fx as any} fr={f - t} lenF={len} pass={pass} />;
  if (pass === 'under') return null;
  const k = (f - t) / len;
  const pop = Easing.out(Easing.back(2))(Math.min(1, (f - t) / 6));
  const fade = k > 0.8 ? (1 - k) / 0.2 : 1;
  const s = (fx.s ?? 1) * pop;
  const tr = `translate(${fx.x},${fx.y}) scale(${s})`;
  switch (fx.kind) {
    case '!': case '?': return <g transform={tr} opacity={fade}><text x={0} y={0} textAnchor="middle" fontSize={110} fontWeight={900} fill={fx.kind === '!' ? '#e0433a' : '#3a7be0'} stroke={INK} strokeWidth={4} style={{fontFamily: FONT}}>{fx.kind === '!' ? '！' : '？'}</text></g>;
    case 'puff': return <g transform={tr} opacity={1 - k}>{[0, 72, 144, 216, 288].map((a) => <circle key={a} cx={Math.cos(rad(a)) * 60 * k} cy={Math.sin(rad(a)) * 40 * k} r={30 * (1 - k * 0.5)} fill="#fff" stroke={INK} strokeWidth={3} />)}</g>;
    case 'bang': return <g transform={tr} opacity={fade}><path d="M0,-90 L22,-30 L85,-45 L40,5 L80,60 L15,35 L0,95 L-15,35 L-80,60 L-40,5 L-85,-45 L-22,-30z" fill="#ffd84a" stroke={INK} strokeWidth={5} strokeLinejoin="round" /></g>;
    case 'lines': return <g transform={tr} opacity={fade} stroke={INK} strokeWidth={5} strokeLinecap="round">{[-30, 0, 30].map((y) => <line key={y} x1={-120} y1={y} x2={-40} y2={y} />)}</g>;
    case 'cloud': return <g transform={tr} opacity={fade}>{[[-30, 0, 30], [0, -18, 36], [34, 0, 28]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#3a3a44" />)}
      {[-30, 0, 30].map((x, i) => <path key={i} d={`M${x},30 l-8,24 l10,0 l-8,24`} stroke="#ffd84a" strokeWidth={5} fill="none" strokeLinecap="round" />)}</g>;
    case 'whisper': return <g transform={tr} opacity={fade}>{/* 交头接耳：小气泡里三个点 */}
      <path d="M-60,-40 Q-60,-80 0,-80 Q60,-80 60,-40 Q60,0 0,0 L-20,24 L-14,0 Q-60,0 -60,-40z" fill="#fff" stroke={INK} strokeWidth={4} />
      {[-24, 0, 24].map((x) => <circle key={x} cx={x} cy={-40} r={7} fill={INK} />)}</g>;
    case 'sweat': return <g transform={tr} opacity={fade}><path d="M0,0 q14,22 0,32 q-14,-10 0,-32z" fill="#5ab4f0" stroke={INK} strokeWidth={3} /></g>;
    case 'slash': return <Slash fx={fx} fr={f - t} />;
    default: return null;
  }
};

/** 一刀划破屏幕（日漫拔刀斩）: white flash, a blade of light sweeps across the frame through (x, y) at `angle` (degrees, default
 * -18), then a crack stays open along its line until the effect ends (give len up to the end of the shot). Shake the camera
 * with [camera] shakeAt at the same time. */
const Slash: React.FC<{fx: Fx; fr: number}> = ({fx, fr}) => {
  const a = rad(fx.angle ?? -18), ux = Math.cos(a), uy = Math.sin(a), H = 1300;
  const x1 = fx.x - ux * H, y1 = fx.y - uy * H;
  const sweep = Math.min(1, fr / 4);
  const xe = x1 + ux * 2 * H * sweep, ye = y1 + uy * 2 * H * sweep;
  const flash = fr < 2 ? 1 : Math.max(0, 1 - (fr - 2) / 7);
  const blade = fr < 8 ? 1 : Math.max(0, 1 - (fr - 8) / 8);
  const ck = Math.min(1, Math.max(0, (fr - 3) / 5));
  // the crack: a jagged line along the cut, a few short branches; fixed shape (no randomness per frame)
  const rnd = (i: number) => Math.sin(i * 12.9898 + 4.1) * 43758.5453 % 1;
  const nx = -uy, ny = ux, N = 36;
  const pts = Array.from({length: N + 1}, (_, i) => {
    const d = -H + (2 * H * i) / N, off = i === 0 || i === N ? 0 : rnd(i) * 16 * ck;
    return [fx.x + ux * d + nx * off, fx.y + uy * d + ny * off];
  });
  const crack = 'M' + pts.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' L');
  const br = [6, 11, 15, 20, 24, 29].map((i, j) => {
    const [bx, by] = pts[i], sgn = j % 2 ? 1 : -1, l = (40 + Math.abs(rnd(i + 50)) * 70) * ck;
    return `M${bx},${by} l${(ux * 0.4 + nx * sgn) * l * 0.6},${(uy * 0.4 + ny * sgn) * l * 0.6} l${(ux * 0.2 + nx * sgn * 0.6) * l * 0.5},${(uy * 0.2 + ny * sgn * 0.6) * l * 0.5}`;
  }).join(' ');
  return <g>
    <defs><filter id="slashGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={10} /></filter></defs>
    {ck > 0 && <g opacity={ck}>
      <path d={crack} fill="none" stroke="#fff" strokeWidth={16} strokeLinejoin="round" strokeLinecap="round" opacity={0.9} />
      <path d={br} fill="none" stroke="#fff" strokeWidth={10} strokeLinecap="round" opacity={0.9} />
      <path d={crack} fill="none" stroke="#14111c" strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" />
      <path d={br} fill="none" stroke="#14111c" strokeWidth={4} strokeLinecap="round" />
    </g>}
    {blade > 0 && <g opacity={blade}>
      <line x1={x1} y1={y1} x2={xe} y2={ye} stroke="#9fe8ff" strokeWidth={46} strokeLinecap="round" filter="url(#slashGlow)" />
      <line x1={x1} y1={y1} x2={xe} y2={ye} stroke="#fff" strokeWidth={16} strokeLinecap="round" />
    </g>}
    {flash > 0 && <rect width={1920} height={1080} fill="#fff" opacity={flash * 0.9} />}
  </g>;
};

type Flyer = {kind: string; from: [number, number]; to: [number, number]; at: number; len?: number; arc?: number; s?: number; color?: string; stay?: boolean; dir?: number; text?: string};
const FlyerView: React.FC<{fl: Flyer; f: number; dur: number}> = ({fl, f, dur}) => {
  const t = fl.at * dur, len = (fl.len ?? 0.25) * dur;
  if (f < t) return null;
  const k = Math.min(1, (f - t) / len);
  const x = fl.from[0] + (fl.to[0] - fl.from[0]) * k;
  const y = fl.from[1] + (fl.to[1] - fl.from[1]) * k - Math.sin(k * Math.PI) * (fl.arc ?? 260);
  if (k >= 1 && !fl.stay) return null;
  if (fl.kind !== 'baby') return <g transform={`translate(${x},${y}) scale(${(fl.s ?? 1) * (fl.dir === -1 ? -1 : 1)},${fl.s ?? 1})`}>{propArt({kind: fl.kind, x: 0, y: 0, color: fl.color, text: fl.text}, f)}</g>;
  return <g transform={`translate(${x},${y}) rotate(${k * 540})`}><Baby s={0.9} /></g>;
};

export const StickScene: React.FC<SceneProps> = ({f, dur, params}) => {
  // _t0 (from build.py) = the episode frame where this shot starts: clouds, waves, breathing … run on episode time,
  // so they carry on across a cut instead of jumping back to their first frame
  const g = f + (params._t0 ?? 0);
  const tw = (x: number) => (params.twos ? Math.floor(x / 2) * 2 : x);
  // 字幕区（画面底部约 y 950 以下）不放人：地面线 860 以下的高度压一半，最低的脚（y 1000）也落在 930，
  // 站位前后次序不变。所有镜头统一，不用逐镜改。
  const L = (y: number) => (y > GROUND ? GROUND + (y - GROUND) * 0.5 : y);
  const LP = (pt: [number, number]): [number, number] => [pt[0], L(pt[1])];
  // over a full-frame map, anything can stand at a place of the map: place = "孟津" (or [lon, lat]), dx/dy = offset in
  // pixels; an act's to = "朝歌" walks there; a flyer's from/to may be places too. Placed things are not squeezed (L).
  const mapRaw = (params.props ?? []).find((p: any) => p.kind === 'mapboard' && p.map);
  const mp = useMapPoint(mapRaw ? mapRaw.map : null, f, dur);
  const PL = (o: any): [number, number] | null => {
    const q = o.place !== undefined && mp ? mp(o.place) : null;
    return q ? [q[0] + (o.dx ?? 0), q[1] + (o.dy ?? 0)] : null;
  };
  const TO = (t: any): [number, number] | number | undefined => {
    if (t && typeof t === 'object' && !Array.isArray(t)) return PL(t) ?? undefined;   // {place = "孟津", dx = -80}
    if (typeof t === 'string' || (Array.isArray(t) && t.length === 2 && Math.abs(t[0]) <= 180 && Math.abs(t[1]) <= 90 && !Number.isInteger(t[0]))) {
      const q = mp ? mp(t) : null;
      return q ?? undefined;
    }
    return Array.isArray(t) ? LP(t as [number, number]) : t;
  };
  // an actor standing at a map place is left out until the map has loaded (the first render of each browser tab): without
  // a position its robe and legs came out as NaN paths, dozens of console errors per shot (2026-12-15)
  const actors: Actor[] = (params.actors ?? []).filter((a: Actor) => (a as any).place === undefined || PL(a)).map((a: Actor) => {
    const q = PL(a);
    return {...a, ...(q ? {x: q[0], y: q[1]} : {y: L(a.y ?? 900)}), acts: a.acts?.map((ac) => (ac.to !== undefined ? {...ac, to: TO(ac.to)} : ac))};
  });
  const props: Prop[] = (params.props ?? []).map((p: Prop) => {
    const q = PL(p);
    return q ? {...p, x: q[0], y: q[1]} : {...p, y: L(p.y)};
  });
  const flyers: Flyer[] = (params.flyers ?? []).map((fl: Flyer) => ({...fl, from: (TO(fl.from) as [number, number]) ?? fl.from, to: (TO(fl.to) as [number, number]) ?? fl.to}));
  const fxs: Fx[] = (params.fx ?? []).map((x: Fx) => {
    const q = PL(x);
    return q ? {...x, x: q[0], y: q[1]} : {...x, y: L(x.y)};
  });
  // a mapboard with a real map is a full-frame map behind everything (2026-12-14: 地图镜头全屏，不放在小画框里)
  const mapProp = props.find((p) => p.kind === 'mapboard' && p.map);
  const late = props.filter((p) => p.top);   // top = true: drawn over the figures (a boat on the map, a pin)
  const yearSide = actors.reduce((n, a) => n + ((a.x ?? 960) < 960 ? 1 : -1), 0) > 0 ? 'right' : 'left';
  const front = props.filter((p) => p.kind === 'table' || p.kind === 'bars');
  const back = props.filter((p) => !front.includes(p) && p !== mapProp && !p.top);
  const tearFx = mapProp ? fxs.find((x) => x.kind === 'tear') : undefined;
  const under = fxs.filter((x) => UNDER_FX.includes(x.kind));
  // show = 0.4: the figure is not there before 40% of the shot (comes out of a breach, a cloud of dust …)
  const order = [...actors].filter((a) => a.show === undefined || f >= a.show * dur).sort((a, b) => (a.z ?? a.y ?? 900) - (b.z ?? b.y ?? 900));
  return (
    <VividCtx.Provider value={params.palette === 'vivid'}><AbsoluteFill>
      <svg viewBox="0 0 1920 1080" width="100%" height="100%">
        {mapProp ? (tearFx ? <TearMap fx={tearFx as any} f={f} dur={dur} map={<HexMapView f={f} dur={dur} params={{yearSide, ...mapProp.map}} x={0} y={0} w={1920} h={1080} />} />
          : <HexMapView f={f} dur={dur} params={{yearSide, ...mapProp.map}} x={0} y={0} w={1920} h={1080} />)
          : <BG kind={params.bg ?? 'sky'} f={g} v={params.palette === 'vivid'} tone={params.palette === 'vivid' ? params.tone : undefined} />}
        {(params.figure === 'cover' || order.some((a) => a._costume)) && <TrimDefs />}
        {back.map((p, i) => <PropView key={i} p={p} f={f} dur={dur} gf={g} />)}
        {under.map((x, i) => <FxView key={i} fx={x} f={f} dur={dur} pass="under" />)}
        {order.map((a, i) => params.figure === 'cover' || a._costume ? <CoverFigure key={i} a={a} f={tw(f)} g={tw(g)} dur={dur} showTag={params.tags !== false} bounce={params.bounce ?? 1} cont={!!params._cont} /> : <Figure key={i} a={a} f={tw(f)} g={tw(g)} dur={dur} showTag={params.tags !== false} q={params.q === true || params.style === 'q'} bounce={params.bounce ?? 1} cont={!!params._cont} />)}
        {front.map((p, i) => <PropView key={i} p={p} f={f} dur={dur} gf={g} />)}
        {late.map((p, i) => <PropView key={i} p={p} f={f} dur={dur} gf={g} />)}
        {flyers.map((fl, i) => <FlyerView key={i} fl={fl} f={f} dur={dur} />)}
        {fxs.map((x, i) => <FxView key={i} fx={x} f={f} dur={dur} />)}
      </svg>
    </AbsoluteFill></VividCtx.Provider>
  );
};
