// 粒子和漫画特效（改写自 b-code-motion-kit 的 steam / rain / impact / speed lines，并补齐常用粒子）。
// 每个特效是一个绝对定位的 SVG，坐标是 1920×1080 画面坐标。t = 镜头内秒数，确定性。
import React from 'react';
import {clamp, rnd} from './kit';

export type FxSpec = {
  kind: 'steam' | 'smoke' | 'rain' | 'snow' | 'dust' | 'sparks' | 'embers' | 'petals' | 'leaves' | 'confetti' | 'glitter'
    | 'impact' | 'speed' | 'ring' | 'shine' | 'godrays';
  x?: number; y?: number; w?: number; h?: number;  // 区域（默认全屏）或发射点
  n?: number;            // 数量
  color?: string;
  s?: number;            // 大小倍数
  at?: number; until?: number;  // 镜头比例
  wind?: number;         // 水平漂移（像素/秒）
  seed?: number;
};

const FULL = {x: 0, y: 0, w: 1920, h: 1080};
const svg = (children: React.ReactNode, key?: string, op = 1) => (
  <svg key={key} width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0, overflow: 'visible', opacity: op, pointerEvents: 'none'}}>{children}</svg>
);

/** life: 0..1 这个特效在自己的时段里走到哪；t: 秒；local: 出现后经过的秒数。 */
export const Fx: React.FC<{fx: FxSpec; t: number; life: number; local: number}> = ({fx, t, life, local}) => {
  const s = fx.s ?? 1, seed = fx.seed ?? 7;
  const R = (i: number, k = 0) => rnd(seed * 101 + i * 7.13 + k * 3.71);
  const box = {x: fx.x ?? FULL.x, y: fx.y ?? FULL.y, w: fx.w ?? FULL.w, h: fx.h ?? FULL.h};
  const fadeIn = clamp(local / 0.35);
  switch (fx.kind) {
    case 'steam': case 'smoke': {
      // 一缕缕往上飘的烟气：起点 (x, y)，n 缕
      const n = fx.n ?? 3, col = fx.color ?? (fx.kind === 'steam' ? 'rgba(255,255,255,.6)' : 'rgba(90,90,100,.45)');
      return svg(Array.from({length: n}, (_, i) => {
        const ph = (t * 0.6 + i / n) % 1;
        const ox = (fx.x ?? 960) + (i - (n - 1) / 2) * 18 * s + Math.sin(t * 1.3 + i) * 6 * s + (fx.wind ?? 0) * ph;
        const oy = (fx.y ?? 540) - ph * 70 * s;
        const w = (fx.kind === 'smoke' ? 10 : 4) * s * (0.6 + ph);
        return <path key={i} d={`M${ox},${oy + 20 * s} C${ox - 10 * s},${oy + 8 * s} ${ox + 10 * s},${oy - 8 * s} ${ox - 4 * s},${oy - 22 * s}`}
          stroke={col} strokeWidth={w} strokeLinecap="round" fill="none" opacity={Math.sin(ph * Math.PI) * fadeIn} />;
      }));
    }
    case 'rain': {
      const n = fx.n ?? 60, col = fx.color ?? 'rgba(180,212,238,.4)';
      return svg(<g>{Array.from({length: n}, (_, i) => {
        const x = box.x + ((R(i) * (box.w + 120) - t * 140 + 4000) % (box.w + 120)) - 60;
        const y = box.y + ((R(i, 1) + t * 2.1 * (0.8 + R(i, 2) * 0.4)) % 1) * (box.h + 40) - 20;
        return <line key={i} x1={x} y1={y} x2={x - 10 * s} y2={y + 30 * s} stroke={col} strokeWidth={1.8 * s} strokeLinecap="round" />;
      })}</g>, undefined, fadeIn);
    }
    case 'snow': case 'dust': case 'embers': case 'petals': case 'leaves': case 'glitter': {
      // 飘落 / 飘浮：snow 往下，embers 往上，dust 悬浮打转，petals/leaves 边转边落，glitter 闪
      const n = fx.n ?? (fx.kind === 'dust' ? 40 : 50);
      const up = fx.kind === 'embers' ? -1 : fx.kind === 'dust' || fx.kind === 'glitter' ? 0 : 1;
      const speed = fx.kind === 'snow' ? 0.09 : fx.kind === 'embers' ? 0.16 : fx.kind === 'dust' ? 0 : 0.12;
      const col = fx.color ?? {snow: '#fff', dust: 'rgba(255,240,210,.55)', embers: '#ffb347', petals: '#f4a7b9', leaves: '#c98a2e', glitter: '#fff6c8'}[fx.kind];
      return svg(<g>{Array.from({length: n}, (_, i) => {
        const p = (R(i, 1) + t * speed * (0.7 + R(i, 2) * 0.6)) % 1;
        const yy = up === 0 ? R(i, 1) + Math.sin(t * 0.7 + i) * 0.02 : up > 0 ? p : 1 - p;
        const x = box.x + ((R(i) * box.w + Math.sin(t * (0.8 + R(i, 3)) + i * 1.7) * 30 * s + (fx.wind ?? 0) * t) % box.w + box.w) % box.w;
        const y = box.y + yy * box.h;
        const r = (fx.kind === 'snow' ? 4 : fx.kind === 'embers' ? 2.6 : fx.kind === 'dust' ? 2 : fx.kind === 'glitter' ? 3 : 7) * s * (0.6 + R(i, 4) * 0.8);
        const tw = fx.kind === 'glitter' ? Math.max(0, Math.sin(t * 6 + i * 2.3)) : fx.kind === 'embers' ? 0.5 + 0.5 * Math.sin(t * 9 + i) : 1;
        const edge = up === 0 ? 1 : Math.sin(Math.min(1, Math.max(0, yy)) * Math.PI) ** 0.3;
        if (fx.kind === 'petals' || fx.kind === 'leaves') {
          const a = (t * 90 * (R(i, 5) - 0.5) * 3 + i * 40);
          return <ellipse key={i} cx={x} cy={y} rx={r} ry={r * 0.45} fill={col} transform={`rotate(${a} ${x} ${y})`} opacity={edge * fadeIn} />;
        }
        if (fx.kind === 'glitter') return <path key={i} d={`M${x},${y - r * 2} L${x + r * 0.5},${y} L${x},${y + r * 2} L${x - r * 0.5},${y} Z M${x - r * 2},${y} L${x},${y + r * 0.5} L${x + r * 2},${y} L${x},${y - r * 0.5} Z`} fill={col} opacity={tw * fadeIn} />;
        return <circle key={i} cx={x} cy={y} r={r} fill={col} opacity={edge * tw * fadeIn} />;
      })}</g>);
    }
    case 'sparks': case 'confetti': {
      // 从 (x, y) 一次性迸出，受重力落下；life 0→1
      const n = fx.n ?? (fx.kind === 'sparks' ? 24 : 40);
      const cols = fx.color ? [fx.color] : fx.kind === 'sparks' ? ['#fff3b0', '#ffd34d', '#ff9a3c'] : ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#457b9d'];
      const T = local;
      return svg(<g>{Array.from({length: n}, (_, i) => {
        const a = R(i) * Math.PI * 2, v = (fx.kind === 'sparks' ? 520 : 700) * s * (0.4 + R(i, 1) * 0.8);
        const x = (fx.x ?? 960) + Math.cos(a) * v * T;
        const y = (fx.y ?? 540) + (Math.sin(a) * v - (fx.kind === 'confetti' ? 400 * s : 0)) * T + 900 * s * T * T;
        const o = clamp(1 - T / (fx.kind === 'sparks' ? 0.7 : 1.8));
        if (o <= 0) return null;
        const c = cols[i % cols.length];
        if (fx.kind === 'sparks') {
          const vx = Math.cos(a) * v, vy = Math.sin(a) * v + 1800 * s * T;
          const k = 0.03;
          return <line key={i} x1={x} y1={y} x2={x - vx * k} y2={y - vy * k} stroke={c} strokeWidth={3 * s} strokeLinecap="round" opacity={o} />;
        }
        return <rect key={i} x={x - 6 * s} y={y - 3 * s} width={12 * s} height={6 * s} fill={c} opacity={o} transform={`rotate(${T * 500 * (R(i, 2) - 0.5) + i * 30} ${x} ${y})`} />;
      })}</g>);
    }
    case 'impact': {
      // 漫画冲击线：life 0→1 向外炸开并消失
      if (life <= 0 || life >= 1) return null;
      const r = 95 * s, col = fx.color ?? '#ffd54f', cx = fx.x ?? 960, cy = fx.y ?? 540;
      return svg(<g opacity={1 - life * 0.85}>{Array.from({length: 12}, (_, i) => {
        const a = (i / 12) * Math.PI * 2 + 0.15;
        const r0 = r * (0.35 + life * 0.45), r1 = r * (0.65 + life * 0.65 + (i % 2) * 0.18);
        return <line key={i} x1={cx + Math.cos(a) * r0} y1={cy + Math.sin(a) * r0} x2={cx + Math.cos(a) * r1} y2={cy + Math.sin(a) * r1}
          stroke={col} strokeWidth={6 * s * (1 - life * 0.5)} strokeLinecap="round" />;
      })}</g>);
    }
    case 'ring': {
      // 冲击波圆环
      if (life <= 0 || life >= 1) return null;
      return svg(<circle cx={fx.x ?? 960} cy={fx.y ?? 540} r={(40 + life * 260) * s} fill="none" stroke={fx.color ?? '#fff'} strokeWidth={14 * s * (1 - life)} opacity={1 - life} />);
    }
    case 'speed': {
      // 集中线（速度线），每 2 帧换一次
      const fs = Math.floor(t * 12), col = fx.color ?? 'rgba(255,248,225,.5)', cx = fx.x ?? 960, cy = fx.y ?? 540;
      return svg(<g>{Array.from({length: fx.n ?? 32}, (_, i) => {
        const a = ((i * 13 + fs * 7) % 360) * (Math.PI / 180) + i * 0.19;
        const r0 = (330 + ((i * 29 + fs * 19) % 160)) * s;
        return <line key={i} x1={cx + Math.cos(a) * r0} y1={cy + Math.sin(a) * r0 * 0.62} x2={cx + Math.cos(a) * 1400} y2={cy + Math.sin(a) * 1400 * 0.62}
          stroke={col} strokeWidth={2.5 + (i % 3)} opacity={(0.4 + ((i * 17) % 6) * 0.1) * fadeIn} />;
      })}</g>);
    }
    case 'shine': {
      // 物体上一道高光扫过（life 0→1）
      const {x, y, w, h} = box;
      const p = -0.3 + life * 1.6;
      return svg(<g>
        <defs>
          <linearGradient id={`sh${seed}`} x1="0" y1="0" x2="1" y2="0.3">
            <stop offset={p - 0.12} stopColor="#fff" stopOpacity="0" /><stop offset={p} stopColor="#fff" stopOpacity=".75" /><stop offset={p + 0.12} stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect x={x} y={y} width={w} height={h} fill={`url(#sh${seed})`} style={{mixBlendMode: 'screen'}} />
      </g>);
    }
    case 'godrays': {
      // 从 (x, y) 斜下来的几道光
      const cx = fx.x ?? 1500, cy = fx.y ?? -100, col = fx.color ?? 'rgba(255,236,180,.16)';
      return svg(<g style={{mixBlendMode: 'screen'}}>{Array.from({length: fx.n ?? 6}, (_, i) => {
        const a = (100 + i * 9 + Math.sin(t * 0.4 + i) * 2) * (Math.PI / 180);
        const w = (40 + R(i) * 70) * s;
        const L = 2200;
        const ex = cx + Math.cos(a) * L, ey = cy + Math.sin(a) * L;
        const nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
        return <polygon key={i} points={`${cx},${cy} ${ex + nx},${ey + ny} ${ex - nx},${ey - ny}`} fill={col} opacity={(0.6 + 0.4 * Math.sin(t * 0.8 + i * 1.7)) * fadeIn} />;
      })}</g>);
    }
  }
  return null;
};
