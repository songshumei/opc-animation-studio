// 动画底座（B 模式公共能力，改写自 stickman-video-director 的 b-code-motion-kit / b6_puppet / b8_scene，MIT）。
// 全部是纯函数：同一帧永远算出同一结果，Remotion 可以任意顺序、多进程渲染。
// 时间约定和其它模板一致：spec 里的 at / until 都是“占镜头时长的比例”（0..1）。

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 缓动曲线。名字可以写在关键帧的 ease 里。 */
export const EASE: Record<string, (t: number) => number> = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  smooth: (t) => t * t * (3 - 2 * t),                 // 起止速度为零：镜头“推完要停稳”用这个
  back: (t) => 1 + 2.5 * (t - 1) ** 3 + 1.5 * (t - 1) ** 2, // 冲过头一点再回来
  elastic: (t) => (t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  bounce: (t) => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
  step: (t) => (t < 1 ? 0 : 1),                        // 瞬切（姿势直接换成下一张）
};
export const ease = (name?: string) => EASE[name ?? 'inOut'] ?? EASE.inOut;

/** t 在 [t0, t1] 之间走了多少（0..1，已缓动）；t0 之前是 0，t1 之后是 1。 */
export const seg = (t: number, t0: number, t1: number, e?: string) =>
  t <= t0 ? 0 : t >= t1 ? 1 : ease(e)((t - t0) / Math.max(1e-6, t1 - t0));

/** 一条关键帧轨：[[时间, 值, 缓动?], …]，时间升序。缓动写在“到达”的那一帧上。 */
export type Track = [number, number, string?][];
export const kf = (t: number, keys: Track): number => {
  if (!keys.length) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, v0] = keys[i - 1];
      const [t1, v1, e] = keys[i];
      return lerp(v0, v1, seg(t, t0, t1, e));
    }
  }
  return keys[keys.length - 1][1];
};

/** 多字段关键帧：[{at, x?, y?, rot?, …, ease?}]。没写的字段沿用 base。 */
export type Key = {at: number; ease?: string; [k: string]: any};
export const keyed = <T extends Record<string, number>>(base: T, keys: Key[] | undefined, t: number): T => {
  if (!keys?.length) return base;
  const out: Record<string, number> = {...base};
  for (const field of Object.keys(base)) {
    const track: Track = [[0, base[field]]];
    for (const k of keys) if (typeof k[field] === 'number') {
      if (k.at <= 0) track[0] = [0, k[field]];
      else track.push([k.at, k[field], k.ease]);
    }
    out[field] = kf(t, track);
  }
  return out as T;
};

/** 确定性伪随机 [0,1)。 */
export const rnd = (seed: number) => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

// ---------------- 两段骨骼 IK ----------------
export type Bone2 = {x0: number; y0: number; mx: number; my: number; x1: number; y1: number; fore: number};
/**
 * 根部 (x0,y0)、末端想去 (tx,ty)、上下两段长 l1/l2：算出肘（膝）的位置。
 * 够不着时把目标收进可达圈里，所以手脚永远不会脱节、不会被拉长。bend = 1 / -1 选肘往哪边弯。
 */
export const ik2 = (x0: number, y0: number, tx: number, ty: number, l1: number, l2: number, bend = 1): Bone2 => {
  let dx = tx - x0, dy = ty - y0;
  let d = Math.hypot(dx, dy);
  const lo = Math.abs(l1 - l2) + 1, hi = l1 + l2 - 1;
  if (d < 1e-4) { dx = 0; dy = 1; d = lo; }
  const dd = clamp(d, lo, hi);
  dx = (dx / d) * dd; dy = (dy / d) * dd; d = dd;
  const ux = dx / d, uy = dy / d;
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const mx = x0 + along * ux - bend * h * uy;
  const my = y0 + along * uy + bend * h * ux;
  const x1 = x0 + dx, y1 = y0 + dy;
  return {x0, y0, mx, my, x1, y1, fore: Math.atan2(y1 - my, x1 - mx)};
};

/** 正向：上臂角 a、肘弯 b（度，0 = 竖直向下，正 = 朝前）。 */
export const fk2 = (x0: number, y0: number, a: number, b: number, l1: number, l2: number, dir = 1): Bone2 => {
  const r1 = ((a * dir) * Math.PI) / 180, r2 = (((a + b) * dir) * Math.PI) / 180;
  const mx = x0 + Math.sin(r1) * l1, my = y0 + Math.cos(r1) * l1;
  const x1 = mx + Math.sin(r2) * l2, y1 = my + Math.cos(r2) * l2;
  return {x0, y0, mx, my, x1, y1, fore: Math.atan2(y1 - my, x1 - mx)};
};

// ---------------- 2.5D 空间（改写自 b6_space）----------------
/** 镜头：看向 (x, y)，zoom 放大；depth 0 = 无穷远（不动），1 = 主体层，>1 = 前景（动得更多）。 */
export type Cam = {x: number; y: number; zoom: number; shakeX?: number; shakeY?: number; rot?: number};
export const W = 1920, H = 1080;
/** 一个层在当前镜头下的变换（CSS transform 字符串），中心点是画面中心。 */
export const parallax = (cam: Cam, depth: number, W = 1920, H = 1080) => {
  const z = 1 + (cam.zoom - 1) * depth;
  const px = cam.x * depth - (cam.shakeX ?? 0), py = cam.y * depth - (cam.shakeY ?? 0);
  return `translate(${W / 2}px, ${H / 2}px) scale(${z}) rotate(${(cam.rot ?? 0) * depth}deg) translate(${-W / 2 - px / z}px, ${-H / 2 - py / z}px)`;
};
/** 透视地面：z 越远越小、越靠近地平线。返回屏幕坐标和缩放。horizon = 地平线 y，eye = 相机到画面的距离（像素）。 */
export const ground = (x: number, z: number, horizon = 430, feet = 940, eye = 900) => {
  const k = eye / (eye + Math.max(-eye * 0.8, z));
  return {x: W / 2 + (x - W / 2) * k, y: horizon + (feet - horizon) * k, s: k};
};

/** 手持镜头的微晃（确定性）。amp 像素，f 帧。 */
export const handheld = (f: number, amp = 3) => ({
  shakeX: (Math.sin(f / 23) + 0.5 * Math.sin(f / 9.7 + 1.3)) * amp * 0.66,
  shakeY: (Math.sin(f / 29 + 2.1) + 0.5 * Math.sin(f / 11.3)) * amp * 0.5,
});
/** 冲击震屏：at 帧开始，衰减 len 帧。 */
export const shake = (f: number, at: number, amp = 26, len = 14) => {
  const x = f - at;
  if (x < 0 || x >= len) return {shakeX: 0, shakeY: 0};
  const a = amp * (1 - x / len) ** 2;
  return {shakeX: (rnd(f) - 0.5) * 2 * a, shakeY: (rnd(f + 99) - 0.5) * 2 * a};
};
