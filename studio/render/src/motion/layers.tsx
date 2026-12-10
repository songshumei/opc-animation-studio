// 分层动画模板（template = "layers"）：B 模式的核心——画好的分层素材 + 代码编排。
// 改写自 stickman-video-director 的 b8_scene（整张 cel 分层合成）、b6_b8_plate_compositor（揭开 / 推门 / 波次 / 姿势切换）、
// b-code-motion-kit（视差镜头、材质擦除、粒子）和 b6_puppet（纸偶）。
//
// params:
//   bg      = "#色值" | "图片路径"                         最底下一层（depth 0，不随镜头动）
//   camera  = {keys: [{at, x?, y?, zoom?, rot?, ease?}], handheld?: 像素, shake?: [{at, amp?, len?}], overscan?: 1.04}
//             x/y = 镜头看向的偏移（像素），zoom 放大；at 是镜头比例。推完会停稳（keys 的最后一帧之后不动）
//   layers  = [层, …]  按 z 从小到大画（同 z 按书写顺序）。每层都可以写 depth（视差：0 远景不动，1 主体，>1 前景）
//     image   {type:"image", src, x, y, w, anchor?:[0.5,0.5], rot?, scale?, opacity?, flip?, keys?:[{at, x?, y?, rot?, scale?, opacity?, ease?}],
//              states?:[{at, src, blend?}]        换一张整姿势图（blend = 交叉帧数，默认 4，0 = 硬切）
//              material?:{src, at, until, origin?:[u,v], mask?, glow?}   从 origin 点开始一圈圈变成另一张图（点石成金）
//              reveal?:{kind:"radial"|"wipe"|"iris"|"doors"|"fade", at, until, origin?:[u,v], dir?:"left"|"right"|"up"|"down", out?:true}
//              sway?:{amp, speed?, pivot?:[u,v]}   绕支点轻轻摆（树叶、旗子、灯笼）
//              bob?:{amp, speed?}                  上下浮动
//              blur?, tint?}
//     puppet  {type:"puppet", …PuppetSpec}        纸偶（见 motion/puppet.tsx）
//     prop    {type:"prop", src, w, x, y, hold?:[{at, actor, hand?:"left"|"right", len?} | {at, x, y, len?}]}  道具：跟着谁的手走，len 帧内飞过去
//     fx      {type:"fx", …FxSpec}                粒子、冲击线、速度线、光束（见 motion/fx.tsx）
//     text    {type:"text", text, x, y, size?, color?, font?, at?, write?:true, keys?}   画面里的字（write = 逐字写出）
//     shape   {type:"shape", shape:"rect"|"ellipse"|"line"|"path"|"arrow", x, y, w?, h?, r?, to?:[x,y], d?, fill?, stroke?, lw?, dash?,
//              draw?:{at, until}（线条一点点画出来：连线、圈重点）, keys?}
//             x, y 是左上角（line / arrow 是起点）；to = 终点相对起点的偏移 [dx, dy]
//     group   {type:"group", x, y, children:[层…], keys?, clip?:[w,h], frame?:{label?, time?:true, color?}}
//             一组层一起动；clip 裁成小窗；frame 画监控画框（左上 CAM 标签、右下走动的时间码）
//   tv      = {intensity?: 0..1, glitch?: [{at, len?}]}   老电视质感（B3）：色散、荧光晕、扫描线、弧形屏框、偶尔信号抖动
import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {FONT, SERIF, SceneProps} from '../theme';
import {Cam, Key, W, H, clamp, handheld, keyed, lerp, parallax, rnd, seg, shake} from './kit';
import {Fx, FxSpec} from './fx';
import {Puppet, PuppetSpec, Rig, rigAt} from './puppet';

type Base = {id?: string; z?: number; depth?: number; at?: number; until?: number};
type ImageLayer = Base & {type: 'image'; src: string; x: number; y: number; w: number; anchor?: [number, number]; rot?: number; scale?: number; opacity?: number; flip?: boolean;
  keys?: Key[]; states?: {at: number; src: string; blend?: number}[];
  material?: {src: string; at: number; until: number; origin?: [number, number]; mask?: string; glow?: string};
  reveal?: {kind: 'radial' | 'wipe' | 'iris' | 'doors' | 'fade'; at: number; until: number; origin?: [number, number]; dir?: 'left' | 'right' | 'up' | 'down'; out?: boolean};
  sway?: {amp: number; speed?: number; pivot?: [number, number]}; bob?: {amp: number; speed?: number}; blur?: number; tint?: string};
type PropLayer = Base & {type: 'prop'; src: string; w: number; x: number; y: number; rot?: number; hold?: ({at: number; actor?: string; hand?: 'left' | 'right'; x?: number; y?: number; len?: number})[]};
type TextLayer = Base & {type: 'text'; text: string; x: number; y: number; size?: number; color?: string; font?: 'serif' | 'sans' | string; write?: boolean; keys?: Key[]; stroke?: string};
type ShapeLayer = Base & {type: 'shape'; shape: 'rect' | 'ellipse' | 'line' | 'path' | 'arrow'; x: number; y: number; w?: number; h?: number; r?: number; to?: [number, number]; d?: string;
  fill?: string; stroke?: string; lw?: number; dash?: string; draw?: {at: number; until: number}; keys?: Key[]};
type GroupLayer = Base & {type: 'group'; x: number; y: number; children: Layer[]; keys?: Key[]; clip?: [number, number]; frame?: {label?: string; time?: boolean; color?: string}};
type Layer = ImageLayer | PropLayer | TextLayer | ShapeLayer | GroupLayer | (Base & {type: 'fx'} & FxSpec) | (Base & {type: 'puppet'} & PuppetSpec);

const src = (p: string) => (/^(https?:|data:|\/)/.test(p) ? p : staticFile(p));
const isColor = (s: string) => /^(#|rgb|hsl)/.test(s) || /^[a-z]+$/i.test(s);

/** 揭开 / 擦除：返回 CSS（mask 或 clip-path），以及推门时左右两扇的位移。 */
const revealCss = (r: ImageLayer['reveal'], k: number, w: number, h: number): {style: React.CSSProperties; doors?: number} => {
  if (!r) return {style: {}};
  let p = seg(k, r.at, r.until, 'smooth');
  if (r.out) p = 1 - p;
  const [ox, oy] = r.origin ?? [0.5, 0.5];
  if (r.kind === 'fade') return {style: {opacity: p}};
  if (r.kind === 'doors') return {style: {}, doors: p};
  if (r.kind === 'radial' || r.kind === 'iris') {
    // 半径按“到最远角”的百分比算，图片多高都对
    const q = p * 100, fe = r.kind === 'radial' ? 1.5 : 0.1;
    const m = `radial-gradient(circle farthest-corner at ${ox * 100}% ${oy * 100}%, #000 ${Math.max(0, q - fe)}%, transparent ${q + fe}%)`;
    return {style: {WebkitMaskImage: m, maskImage: m}};
  }
  // wipe：沿方向推进，边缘柔和
  const dir = r.dir ?? 'right';
  const ang = {right: 90, left: 270, down: 180, up: 0}[dir];
  const a = p * 112 - 6;
  const m = `linear-gradient(${ang}deg, #000 ${a - 6}%, transparent ${a + 6}%)`;
  return {style: {WebkitMaskImage: m, maskImage: m}};
};

const ImageView: React.FC<{L: ImageLayer; k: number; f: number; tSec: number; dur: number}> = ({L, k, f, tSec, dur}) => {
  const v = keyed({x: L.x, y: L.y, rot: L.rot ?? 0, scale: L.scale ?? 1, opacity: L.opacity ?? 1}, L.keys, k);
  if (v.opacity <= 0.001) return null;
  const [ax, ay] = L.anchor ?? [0.5, 0.5];
  // 姿势切换：一张整图换成下一张，交叉 blend 帧（默认 4 帧，不留残影）
  let cur = L.src, prev: string | null = null, mix = 1;
  for (const s of L.states ?? []) {
    if (k < s.at) break;
    prev = cur; cur = s.src;
    const bl = s.blend ?? 4;
    mix = bl <= 0 ? 1 : clamp((k - s.at) * dur / bl);
  }
  const sway = L.sway ? Math.sin(tSec * (L.sway.speed ?? 1.4) * 2 * Math.PI / 2 + L.x * 0.01) * L.sway.amp : 0;
  const bob = L.bob ? Math.sin(tSec * (L.bob.speed ?? 0.8) * 2 * Math.PI) * L.bob.amp : 0;
  const pv = L.sway?.pivot ?? [ax, ay];
  const rv = revealCss(L.reveal, k, L.w, L.w);
  const flip = L.flip ? -1 : 1;
  const filter = [L.blur ? `blur(${L.blur}px)` : '', L.tint ? `drop-shadow(0 0 0 ${L.tint})` : ''].join(' ').trim() || undefined;
  const img = (s: string, op: number, key: string, extra: React.CSSProperties = {}) => (
    <Img key={key} src={src(s)} style={{position: 'absolute', left: 0, top: 0, width: L.w, opacity: op, ...extra}} />
  );
  // 材质擦除：叠一张“变化后”的图，用以 origin 为圆心扩大的圆形遮罩露出来，边上一圈光
  let material: React.ReactNode = null;
  if (L.material && k > L.material.at) {
    const M = L.material;
    const q = seg(k, M.at, M.until, 'smooth') * 100;
    const [mx, my] = M.origin ?? [0.5, 0.5];
    const at = `circle farthest-corner at ${mx * 100}% ${my * 100}%`;
    const grad = `radial-gradient(${at}, #000 ${Math.max(0, q - 1.2)}%, transparent ${q + 1.2}%)`;
    const masks = M.mask ? `${grad}, url(${src(M.mask)})` : grad;
    const glow = M.glow ?? 'rgba(255,214,92,.9)';
    material = (
      <>
        {img(M.src, 1, 'mat', {WebkitMaskImage: masks, maskImage: masks, WebkitMaskSize: '100% 100%', maskSize: '100% 100%', ...(M.mask ? {maskComposite: 'intersect', WebkitMaskComposite: 'source-in'} as any : {})})}
        {/* 变化的前沿：一圈光，只亮在角色身上（用角色本身做遮罩） */}
        {q > 1 && q < 99 && (
          <div style={{position: 'absolute', inset: 0, background: `radial-gradient(${at}, transparent ${q - 3}%, ${glow} ${q}%, transparent ${q + 3}%)`,
            WebkitMaskImage: `url(${src(cur)})`, maskImage: `url(${src(cur)})`, WebkitMaskSize: '100% 100%', maskSize: '100% 100%', mixBlendMode: 'screen'}} />
        )}
      </>
    );
  }
  const inner = (clip?: React.CSSProperties, dx = 0) => (
    <div style={{position: 'relative', width: L.w, ...clip, transform: dx ? `translateX(${dx}px)` : undefined}}>
      {/* 撑开高度用的不可见底图 */}
      <Img src={src(cur)} style={{width: L.w, visibility: 'hidden', display: 'block'}} />
      {prev && mix < 1 && img(prev, 1 - mix, 'prev')}
      {img(cur, prev ? mix : 1, 'cur')}
      {material}
    </div>
  );
  const wrap: React.CSSProperties = {position: 'absolute', left: v.x + 0, top: v.y + bob, opacity: v.opacity, filter,
    transform: `translate(${-ax * 100}%, ${-ay * 100}%) rotate(${v.rot + sway}deg) scale(${v.scale * flip}, ${v.scale})`, transformOrigin: `${pv[0] * 100}% ${pv[1] * 100}%`, ...rv.style};
  if (rv.doors !== undefined) {
    // 推门：这一层从中间分成两扇，各自往外滑开
    const off = rv.doors * L.w * 0.5;
    return (
      <div style={wrap}>
        <div style={{position: 'absolute', inset: 0}}>{inner({clipPath: 'inset(0 50% 0 0)'}, -off)}</div>
        {inner({clipPath: 'inset(0 0 0 50%)'}, off)}
      </div>
    );
  }
  return <div style={wrap}>{inner()}</div>;
};

const TextView: React.FC<{L: TextLayer; k: number}> = ({L, k}) => {
  const v = keyed({x: L.x, y: L.y, rot: 0, scale: 1, opacity: 1}, L.keys, k);
  const start = L.at ?? 0;
  if (k < start) return null;
  const chars = [...L.text];
  const n = L.write ? Math.floor(clamp((k - start) / 0.25) * chars.length + 0.999) : chars.length;
  const font = L.font === 'serif' ? SERIF : L.font === 'sans' || !L.font ? FONT : L.font;
  return (
    <div style={{position: 'absolute', left: v.x, top: v.y, transform: `translate(-50%, -50%) rotate(${v.rot}deg) scale(${v.scale})`, opacity: v.opacity,
      fontFamily: font, fontSize: L.size ?? 64, fontWeight: 800, color: L.color ?? '#222', whiteSpace: 'pre', WebkitTextStroke: L.stroke ? `2px ${L.stroke}` : undefined}}>
      {chars.slice(0, n).join('')}
    </div>
  );
};

const ShapeView: React.FC<{L: ShapeLayer; k: number}> = ({L, k}) => {
  const v = keyed({x: L.x, y: L.y, rot: 0, scale: 1, opacity: 1}, L.keys, k);
  const p = L.draw ? seg(k, L.draw.at, L.draw.until, 'inOut') : 1;
  if (p <= 0 || v.opacity <= 0) return null;
  const stroke = L.stroke ?? (L.fill ? 'none' : '#f6f9fc'), lw = L.lw ?? 4;
  // pathLength=1：不用量路径长度，就能按比例画出线条
  const drawn = L.draw ? {pathLength: 1, strokeDasharray: L.dash ? undefined : '1 1', strokeDashoffset: 1 - p} : {};
  const fillOp = L.draw ? clamp((p - 0.85) / 0.15) : 1;
  const common = {stroke, strokeWidth: lw, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, strokeDasharray: L.dash, ...drawn};
  let el: React.ReactNode = null;
  const w = L.w ?? 100, h = L.h ?? 100;
  if (L.shape === 'rect') el = <rect x={0} y={0} width={w} height={h} rx={L.r ?? 0} fill={L.fill ?? 'none'} fillOpacity={fillOp} {...common} />;
  else if (L.shape === 'ellipse') el = <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={L.fill ?? 'none'} fillOpacity={fillOp} {...common} />;
  else if (L.shape === 'line' || L.shape === 'arrow') {
    const [tx, ty] = L.to ?? [100, 0];
    const ang = Math.atan2(ty, tx), hd = 6 * lw;
    el = <g><path d={`M0,0 L${tx},${ty}`} fill="none" {...common} />
      {L.shape === 'arrow' && p > 0.95 && <path d={`M${tx - Math.cos(ang - 0.5) * hd},${ty - Math.sin(ang - 0.5) * hd} L${tx},${ty} L${tx - Math.cos(ang + 0.5) * hd},${ty - Math.sin(ang + 0.5) * hd}`} fill="none" stroke={stroke} strokeWidth={lw} strokeLinecap="round" strokeLinejoin="round" />}</g>;
  } else if (L.shape === 'path') el = <path d={L.d} fill={L.fill ?? 'none'} fillOpacity={fillOp} {...common} />;
  return (
    <svg width={1} height={1} style={{position: 'absolute', left: v.x, top: v.y, overflow: 'visible', opacity: v.opacity, transform: `rotate(${v.rot}deg) scale(${v.scale})`, transformOrigin: '0 0'}}>{el}</svg>
  );
};

/** 监控画框：四角取景线、CAM 标签、闪烁的录制红点、走动的时间码。 */
const CamFrame: React.FC<{w: number; h: number; label?: string; time?: boolean; color?: string; tSec: number}> = ({w, h, label, time, color, tSec}) => {
  const c = color ?? '#f6f9fc', L = Math.min(w, h) * 0.12;
  const tc = (() => { const s = 2 * 3600 + 14 * 60 + 7 + tSec; const f2 = (n: number) => String(Math.floor(n)).padStart(2, '0'); return `${f2(s / 3600)}:${f2((s / 60) % 60)}:${f2(s % 60)}:${f2((tSec * 30) % 30)}`; })();
  return (
    <svg width={w} height={h} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}}>
      <rect x={0} y={0} width={w} height={h} fill="none" stroke={c} strokeOpacity={0.35} strokeWidth={2} />
      {[[0, 0, 1, 1], [w, 0, -1, 1], [0, h, 1, -1], [w, h, -1, -1]].map(([x, y, sx, sy], i) =>
        <path key={i} d={`M${x},${y + sy * L} L${x},${y} L${x + sx * L},${y}`} fill="none" stroke={c} strokeWidth={4} />)}
      {label && <text x={18} y={36} fill={c} fontFamily={FONT} fontWeight={800} fontSize={24} letterSpacing={2}>{label}</text>}
      {Math.floor(tSec * 1.5) % 2 === 0 && <circle cx={w - 30} cy={28} r={8} fill="#da383a" />}
      {time && <text x={w - 16} y={h - 16} fill={c} fontFamily={FONT} fontWeight={700} fontSize={22} textAnchor="end" letterSpacing={1}>{tc}</text>}
    </svg>
  );
};

type Ctx = {k: number; f: number; tSec: number; dur: number; rigs: Record<string, {rig: Rig; depth: number}>};

/** 先算所有纸偶的骨架（包括组里的），道具挂手要用。 */
const collectRigs = (layers: Layer[], c: Ctx, depth = 1) => {
  for (const L of layers) {
    if (L.type === 'puppet') c.rigs[(L as PuppetSpec).id] = {rig: rigAt(L as PuppetSpec, c.k, c.tSec, c.dur), depth: L.depth ?? depth};
    if (L.type === 'group') collectRigs((L as GroupLayer).children ?? [], c, L.depth ?? depth);
  }
};

/** 画一层（不含视差变换）；返回内容和这一层实际用的 depth（被拿着的道具跟拿它的人同 depth）。 */
const renderLayer = (L: Layer, c: Ctx): {node: React.ReactNode; depth: number} => {
  const {k, f, tSec, dur, rigs} = c;
  let depth = L.depth ?? 1;
  if (L.at !== undefined && L.type !== 'text' && k < L.at) return {node: null, depth};
  if (L.until !== undefined && k >= L.until) return {node: null, depth};
  let node: React.ReactNode = null;
  if (L.type === 'image') node = <ImageView L={L as ImageLayer} k={k} f={f} tSec={tSec} dur={dur} />;
  else if (L.type === 'text') node = <TextView L={L as TextLayer} k={k} />;
  else if (L.type === 'shape') node = <ShapeView L={L as ShapeLayer} k={k} />;
  else if (L.type === 'puppet') node = <Puppet p={L as PuppetSpec} rig={rigs[(L as PuppetSpec).id].rig} />;
  else if (L.type === 'fx') {
    const a = L.at ?? 0, u = L.until ?? 1;
    node = <Fx fx={L as FxSpec} t={tSec} life={clamp((k - a) / Math.max(1e-6, u - a))} local={(k - a) * dur / 30} />;
  } else if (L.type === 'group') {
    const G = L as GroupLayer;
    const v = keyed({x: G.x, y: G.y, rot: 0, scale: 1, opacity: 1}, G.keys, k);
    const kids = [...(G.children ?? [])].map((C, i) => ({C, i})).sort((a, b) => (a.C.z ?? 0) - (b.C.z ?? 0) || a.i - b.i);
    node = (
      <div style={{position: 'absolute', left: v.x, top: v.y, opacity: v.opacity, transform: `rotate(${v.rot}deg) scale(${v.scale})`, transformOrigin: '0 0'}}>
        <div style={{position: 'absolute', left: 0, top: 0, width: G.clip?.[0] ?? 0, height: G.clip?.[1] ?? 0, overflow: G.clip ? 'hidden' : 'visible'}}>
          {kids.map(({C, i}) => <React.Fragment key={C.id ?? i}>{renderLayer(C, c).node}</React.Fragment>)}
        </div>
        {G.frame && G.clip && <CamFrame w={G.clip[0]} h={G.clip[1]} label={G.frame.label} time={G.frame.time} color={G.frame.color} tSec={tSec} />}
      </div>
    );
  } else if (L.type === 'prop') {
    const P = L as PropLayer;
    // 道具在谁手里：按 hold 时间表，换手时 len 帧内从上一个位置飞过去
    const where = (h: NonNullable<PropLayer['hold']>[number] | undefined): [number, number, number] => {
      if (!h) return [P.x, P.y, depth];
      if (h.actor && rigs[h.actor]) { const R = rigs[h.actor]; return [...R.rig.hands[h.hand ?? 'right'], R.depth] as [number, number, number]; }
      return [h.x ?? P.x, h.y ?? P.y, depth];
    };
    const hs = [...(P.hold ?? [])].sort((a, b) => a.at - b.at);
    let cur: (typeof hs)[number] | undefined, prev: (typeof hs)[number] | undefined;
    for (const h of hs) if (k >= h.at) { prev = cur; cur = h; }
    let [x, y, d] = where(cur);
    if (cur?.len && prev !== cur) {
      const u = seg(k, cur.at, cur.at + cur.len / Math.max(1, dur), 'inOut');
      const [px, py] = where(prev);
      x = lerp(px, x, u); y = lerp(py, y, u) - Math.sin(u * Math.PI) * 60;
    }
    depth = d;
    node = <Img src={src(P.src)} style={{position: 'absolute', left: x, top: y, width: P.w, transform: `translate(-50%, -60%) rotate(${P.rot ?? 0}deg)`}} />;
  }
  return {node, depth};
};

/** 老电视质感（改写自 b3_crt_engine.apply_crt_finish）：红往右、蓝往左各错 2px 的色散，两层荧光晕，隔行扫描线，暗角，弧形屏框；
 *  偶尔整屏横跳 1–3px，glitch 时段里画面撕裂成几条横带错位。 */
export const TvFinish: React.FC<{f: number; dur: number; tv: {intensity?: number; glitch?: {at: number; len?: number}[]}; children: React.ReactNode}> = ({f, dur, tv, children}) => {
  const I = tv.intensity ?? 1;
  const twitch = rnd(Math.floor(f / 3) * 7.7) > 0.97 ? Math.round((rnd(f) - 0.5) * 6 * I) : 0;
  const g = (tv.glitch ?? []).find((q) => f >= q.at * dur && f < q.at * dur + (q.len ?? 6));
  const id = 'crt';
  const ca = 2 * I;
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <svg width={0} height={0} style={{position: 'absolute'}}>
        <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
          <feOffset in="r" dx={ca} result="r2" />
          <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="gch" />
          <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />
          <feOffset in="b" dx={-ca} result="b2" />
          <feBlend in="r2" in2="gch" mode="screen" result="rg" />
          <feBlend in="rg" in2="b2" mode="screen" result="ab" />
          <feGaussianBlur in="ab" stdDeviation={3.6} result="bt" />
          <feGaussianBlur in="ab" stdDeviation={12} result="bw" />
          <feComposite in="ab" in2="bt" operator="arithmetic" k1={0} k2={1} k3={0.24 * I} k4={0} result="o1" />
          <feComposite in="o1" in2="bw" operator="arithmetic" k1={0} k2={1} k3={0.085 * I} k4={0} />
        </filter>
      </svg>
      <AbsoluteFill style={{filter: `url(#${id})`, transform: `translateX(${twitch}px)`}}>
        {g ? Array.from({length: 6}, (_, i) => {
          const y0 = (i / 6) * 100, off = (rnd(f * 3.1 + i) - 0.5) * 80 * I;
          return <AbsoluteFill key={i} style={{clipPath: `inset(${y0}% 0 ${100 - y0 - 100 / 6}% 0)`, transform: `translateX(${off}px)`}}>{children}</AbsoluteFill>;
        }) : children}
      </AbsoluteFill>
      {/* 扫描线 + 暗角 */}
      <AbsoluteFill style={{background: `repeating-linear-gradient(to bottom, transparent 0, transparent 2px, rgba(0,0,0,${0.12 * I}) 2px, rgba(0,0,0,${0.12 * I}) 4px)`}} />
      <AbsoluteFill style={{background: `radial-gradient(ellipse at center, transparent 62%, rgba(0,0,0,${0.35 * I}) 100%)`}} />
      {/* 弧形屏框：圆角屏幕外面是黑的，边上一圈淡淡的反光 */}
      <div style={{position: 'absolute', left: 22, top: 18, right: 22, bottom: 18, borderRadius: 54, boxShadow: `0 0 0 80px #000, inset 0 0 0 2px rgba(255,255,255,${0.1 * I}), inset 0 0 60px rgba(0,0,0,.55)`}} />
    </AbsoluteFill>
  );
};

export const LayersScene: React.FC<SceneProps> = ({f, dur, params}) => {
  const k = clamp(f / Math.max(1, dur));
  const tSec = f / 30;
  const layers: Layer[] = params.layers ?? [];
  // 镜头
  const cp = params.camera ?? {};
  const c0 = keyed({x: 0, y: 0, zoom: 1, rot: 0}, cp.keys, k);
  const hh = cp.handheld ? handheld(f, cp.handheld) : {shakeX: 0, shakeY: 0};
  let sx = hh.shakeX, sy = hh.shakeY;
  for (const s of cp.shake ?? []) { const q = shake(f, s.at * dur, s.amp, s.len); sx += q.shakeX; sy += q.shakeY; }
  const over = cp.overscan ?? (cp.handheld || cp.shake ? 1.04 : 1); // 晃动时略放大，边缘不露黑
  const cam: Cam = {x: c0.x, y: c0.y, zoom: c0.zoom * over, rot: c0.rot, shakeX: sx, shakeY: sy};
  const c: Ctx = {k, f, tSec, dur, rigs: {}};
  collectRigs(layers, c);
  const order = layers.map((L, i) => ({L, i})).sort((a, b) => (a.L.z ?? 0) - (b.L.z ?? 0) || a.i - b.i);
  const bg = params.bg as string | undefined;
  const scene = (
    <AbsoluteFill style={{background: bg && isColor(bg) ? bg : '#000', overflow: 'hidden'}}>
      {bg && !isColor(bg) && <Img src={src(bg)} style={{position: 'absolute', width: W, height: H, objectFit: 'cover'}} />}
      {order.map(({L, i}) => {
        const {node, depth} = renderLayer(L, c);
        if (!node) return null;
        return (
          <div key={L.id ?? i} style={{position: 'absolute', left: 0, top: 0, width: W, height: H, transformOrigin: '0 0', transform: parallax(cam, depth)}}>
            {node}
          </div>
        );
      })}
    </AbsoluteFill>
  );
  return params.tv ? <TvFinish f={f} dur={dur} tv={params.tv}>{scene}</TvFinish> : scene;
};
