// 重特效（2026-12-14）。每个都有自己的起手、主色、主动作、收尾，和 1-33 的刀光（slash）不重复：
//   stampword 红字砸下（暗红）· candle 烛火熄灭（黑白）· lightning 闪电（蓝紫）· arrow 一箭破空（金）
//   blaze 爆燃（橙红）· doorburst 破门（土黄）· wallfall 城墙崩塌（黑红）· flood 大水（浑黄）· tear 地图撕裂（地图本色，见 TearMap）
// 时间都按秒算（预览草稿 15 fps、成片 30 fps 一样快）。doorburst / wallfall 分两层：门、墙画在人物后面，
// 碎片、烟画在最前面。
import React from 'react';
import {Easing, useVideoConfig} from 'remotion';

export type BigFx = {
  at: number; kind: string; x: number; y: number; s?: number; len?: number;
  text?: string; color?: string; from?: [number, number]; crown?: [number, number];
  blow?: number; strike?: number; flight?: number; hit1?: number; hit2?: number; crack?: number; r?: number; ground?: number;
  side?: 'bottom' | 'left' | 'right'; y0?: number; rise?: number;
};
export const BIG_FX = ['stampword', 'candle', 'lightning', 'arrow', 'blaze', 'doorburst', 'wallfall', 'flood'];
export const UNDER_FX = ['doorburst', 'wallfall'];

const INK = '#2b2b33';
const SERIF = '"Noto Serif SC", serif';
const cl = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const rnd = (i: number) => { const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
const eIn = Easing.in(Easing.cubic), eOut = Easing.out(Easing.cubic), eIO = Easing.inOut(Easing.quad);
const FULL = {x: -40, y: -40, width: 2000, height: 1160};
const poly = (pts: number[][]) => 'M' + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L') + 'Z';
const line = (pts: number[][]) => 'M' + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L');

type P = {fx: BigFx; T: number; L: number; pass: 'under' | 'over'};

// ---- 红字砸下：画面压暗泛红，一个大红字带印章框从镜头前砸到屏幕上，溅出红点，然后慢慢渗开、变淡
const Stamp: React.FC<P> = ({fx, T, L}) => {
  const ti = 0.32;
  const dark = cl(T / 0.25) * (1 - cl((T - (L - 0.5)) / 0.5));
  const k = cl(T / ti);
  const sc = T < ti ? 3.2 - 2.2 * eIn(k) : 1 + 0.07 * Math.exp(-(T - ti) * 10) * Math.cos((T - ti) * 40);
  const op = T < ti ? cl(k * 2) : 1 - 0.6 * cl((T - ti - 0.5) / Math.max(0.5, L - ti - 0.8));
  const bleed = cl((T - ti) / 1.6);
  const red = fx.color ?? '#c3141c', s = fx.s ?? 1;
  const seal = <>
    <rect x={-300} y={-300} width={600} height={600} rx={34} fill="none" stroke={red} strokeWidth={30} />
    <text x={0} y={178} textAnchor="middle" fontSize={500} fontWeight={900} fill={red} style={{fontFamily: SERIF}}>{fx.text ?? '杀'}</text>
  </>;
  return <g>
    <defs>
      <filter id="bfStampBleed" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={3 + bleed * 26} /></filter>
      <filter id="bfStampRough" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves={2} seed={3} /><feDisplacementMap in="SourceGraphic" scale={16} /></filter>
    </defs>
    <rect {...FULL} fill="#000" opacity={0.5 * dark} />
    <rect {...FULL} fill="#8a1a14" opacity={0.5 * dark} style={{mixBlendMode: 'multiply'}} />
    <g transform={`translate(${fx.x},${fx.y}) rotate(-6) scale(${s * sc})`} opacity={op}>
      {T >= ti && <g filter="url(#bfStampBleed)" opacity={0.6 * bleed} transform={`scale(${1 + bleed * 0.12})`}>{seal}</g>}
      <g filter="url(#bfStampRough)">{seal}</g>
      {T >= ti && Array.from({length: 14}, (_, i) => {
        const a = (i / 14) * 2 * Math.PI + rnd(i) * 0.4, d = (330 + rnd(i + 20) * 200) * eOut(cl((T - ti) / 0.22));
        return <circle key={i} cx={Math.cos(a) * d} cy={Math.sin(a) * d} r={6 + rnd(i + 40) * 18} fill={red} />;
      })}
    </g>
  </g>;
};

// ---- 烛火熄灭：画面慢慢褪成黑白，只有烛火是暖色；一阵风把火吹斜、吹灭，画面黑下去，只剩一缕烟
const Candle: React.FC<P> = ({fx, T, L}) => {
  const tb = (fx.blow ?? 0.4) * L, s = fx.s ?? 1;
  const gray = eIO(cl(T / 1.2));
  const dk = eIO(cl((T - tb) / 1.2)) * 0.8;
  const lean = cl((T - (tb - 0.4)) / 0.4);
  const alive = T < tb;
  const fl = 1 + 0.08 * Math.sin(T * 19) + 0.05 * Math.sin(T * 31);
  const wx = fx.x, wy = fx.y - 230 * s;
  const st = T - tb, h = Math.min(460, st * 230) * s;
  const smoke = st > 0 ? line(Array.from({length: 26}, (_, j) => {
    const u = j / 25;
    return [wx + Math.sin(u * 7 - st * 2.6) * (4 + u * 34) * s + u * 40 * s, wy - u * h];
  })) : '';
  return <g>
    <defs><radialGradient id="bfCandleGlow"><stop offset="0" stopColor="#ffcf6a" stopOpacity={0.9} /><stop offset="1" stopColor="#ffcf6a" stopOpacity={0} /></radialGradient></defs>
    <rect {...FULL} fill="#808080" opacity={gray} style={{mixBlendMode: 'saturation'}} />
    {alive && <circle cx={wx} cy={wy - 40 * s} r={340 * s} fill="url(#bfCandleGlow)" opacity={0.55 * (1 - lean * 0.8)} />}
    <g transform={`translate(${fx.x},${fx.y}) scale(${s})`}>
      <ellipse cx={0} cy={0} rx={96} ry={20} fill="#7a6040" stroke={INK} strokeWidth={4} />
      <rect x={-12} y={-40} width={24} height={40} fill="#7a6040" stroke={INK} strokeWidth={4} />
      <ellipse cx={0} cy={-40} rx={56} ry={12} fill="#7a6040" stroke={INK} strokeWidth={4} />
      <rect x={-30} y={-222} width={60} height={182} rx={6} fill="#f3ead2" stroke={INK} strokeWidth={4} />
      <path d="M-30,-212 q10,26 4,44 q-8,8 -4,-44z" fill="#e6dab8" />
      <line x1={0} y1={-222} x2={2} y2={-236} stroke={INK} strokeWidth={4} strokeLinecap="round" />
    </g>
    {alive && <g transform={`translate(${wx},${wy - 4 * s}) rotate(${-lean * 60}) scale(${s * fl * (1 - lean * 0.85)})`}>
      <path d="M0,-96 C28,-54 32,-14 0,0 C-32,-14 -28,-54 0,-96Z" fill="#ffa62b" />
      <path d="M0,-58 C14,-34 16,-10 0,-2 C-16,-10 -14,-34 0,-58Z" fill="#fff2b0" />
    </g>}
    <rect {...FULL} fill="#05050a" opacity={dk} />
    {st > 0 && <path d={smoke} fill="none" stroke="#cfcfcf" strokeWidth={7 * s} strokeLinecap="round" opacity={0.85 * (1 - cl((st - 1.8) / 1.6))} />}
  </g>;
};

// ---- 闪电：整个画面压成蓝紫色，天空先闪两下预告，然后一道闪电劈到 (x, y)，明灭三下，地面留下焦黑和烟
const Lightning: React.FC<P> = ({fx, T, L}) => {
  const ts = fx.strike ?? 0.7;
  const tint = cl(T / 0.3) * (1 - cl((T - (L - 0.4)) / 0.4));
  const pre = (a: number) => Math.max(0, 1 - Math.abs(T - a) / 0.07);
  const sky = Math.max(pre(0.1), pre(0.36) * 0.8);
  const d = T - ts;
  const show = d >= 0 && (d < 0.12 || (d > 0.18 && d < 0.26) || (d > 0.33 && d < 0.48));
  const flash = d >= 0 ? Math.exp(-d * 9) : 0;
  const x0 = fx.x + 180, y0 = -60, N = 16;
  const pts = Array.from({length: N + 1}, (_, i) => {
    const u = i / N, off = i === 0 || i === N ? 0 : (rnd(i + 7) - 0.5) * 140;
    return [x0 + (fx.x - x0) * u + off, y0 + (fx.y - y0) * u];
  });
  const br = [4, 7, 10].map((i, j) => {
    const [bx, by] = pts[i], sg = j % 2 ? 1 : -1;
    return `M${bx.toFixed(0)},${by.toFixed(0)} l${(sg * (60 + rnd(i) * 50)).toFixed(0)},${(60 + rnd(i + 3) * 40).toFixed(0)} l${sg * 18},50 l${sg * 46},44`;
  }).join(' ');
  const bolt = line(pts);
  return <g>
    <defs>
      <linearGradient id="bfSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e9e2ff" /><stop offset="1" stopColor="#e9e2ff" stopOpacity={0} /></linearGradient>
      <filter id="bfBoltGlow" x="-50%" y="-10%" width="200%" height="120%"><feGaussianBlur stdDeviation={12} /></filter>
    </defs>
    <rect {...FULL} fill="#241c66" opacity={0.75 * tint} style={{mixBlendMode: 'multiply'}} />
    {sky > 0 && <rect x={-40} y={-40} width={2000} height={640} fill="url(#bfSky)" opacity={sky * 0.8} />}
    {d > 0 && <g opacity={1 - cl((d - (L - ts - 0.6)) / 0.6)}>
      <ellipse cx={fx.x} cy={fx.y} rx={120} ry={26} fill="#1a1414" opacity={0.85} />
      {[-40, 0, 40].map((ox, i) => <path key={i} d={line(Array.from({length: 10}, (_, j) => [fx.x + ox + Math.sin(j * 0.9 + d * 3 + i) * 10, fx.y - j * Math.min(30, d * 40)]))} fill="none" stroke="#6a6470" strokeWidth={8} strokeLinecap="round" opacity={0.6} />)}
    </g>}
    {show && <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={bolt} stroke="#a993ff" strokeWidth={44} filter="url(#bfBoltGlow)" />
      <path d={br} stroke="#a993ff" strokeWidth={22} filter="url(#bfBoltGlow)" />
      <path d={bolt} stroke="#fff" strokeWidth={11} />
      <path d={br} stroke="#fff" strokeWidth={5} />
    </g>}
    {flash > 0.01 && <rect {...FULL} fill="#efe9ff" opacity={0.8 * flash} />}
  </g>;
};

// ---- 一箭破空：四周压暗、褪色（慢镜头），一支箭拖着金色光尾慢慢飞来；命中瞬间恢复，金色冲击环，王冠被震飞
const Crown: React.FC = () => <path d="M-44,20 L-50,-26 L-24,0 L0,-36 L24,0 L50,-26 L44,20Z" fill="#ffcf3a" stroke={INK} strokeWidth={5} strokeLinejoin="round" />;
const ArrowFx: React.FC<P> = ({fx, T}) => {
  const from = fx.from ?? [2000, fx.y - 80];
  const fl = fx.flight ?? 1.0;
  const k = cl(T / fl), hit = T >= fl, h = T - fl;
  const dx = fx.x - from[0], dy = fx.y - from[1], ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  const ax = from[0] + dx * k, ay = from[1] + dy * k;
  const slow = hit ? 0 : cl(T / 0.2);
  const tk = Math.max(0, k - 0.5), tx = from[0] + dx * tk, ty = from[1] + dy * tk;
  const wob = hit ? Math.sin(h * 45) * 7 * Math.exp(-h * 6) : 0;
  return <g>
    <defs>
      <radialGradient id="bfVig" cx="0.5" cy="0.5" r="0.75"><stop offset="0.45" stopColor="#000" stopOpacity={0} /><stop offset="1" stopColor="#000" stopOpacity={0.75} /></radialGradient>
      <linearGradient id="bfTrail" gradientUnits="userSpaceOnUse" x1={tx} y1={ty} x2={ax} y2={ay}><stop offset="0" stopColor="#ffcf4a" stopOpacity={0} /><stop offset="1" stopColor="#ffcf4a" /></linearGradient>
      <filter id="bfTrailGlow" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation={9} /></filter>
    </defs>
    {slow > 0 && <><rect {...FULL} fill="#808080" opacity={0.65 * slow} style={{mixBlendMode: 'saturation'}} /><rect {...FULL} fill="url(#bfVig)" opacity={slow} /></>}
    {!hit && <g strokeLinecap="round">
      <line x1={tx} y1={ty} x2={ax} y2={ay} stroke="url(#bfTrail)" strokeWidth={40} filter="url(#bfTrailGlow)" />
      <line x1={tx} y1={ty} x2={ax} y2={ay} stroke="url(#bfTrail)" strokeWidth={9} />
      {[0, 1, 2].map((j) => { const r = ((T * 2.4 + j / 3) % 1); return <ellipse key={j} cx={ax - Math.cos((ang * Math.PI) / 180) * r * 120} cy={ay - Math.sin((ang * Math.PI) / 180) * r * 120} rx={14 + r * 30} ry={40 + r * 70} transform={`rotate(${ang} ${ax - Math.cos((ang * Math.PI) / 180) * r * 120} ${ay - Math.sin((ang * Math.PI) / 180) * r * 120})`} fill="none" stroke="#fff3c4" strokeWidth={4} opacity={0.7 * (1 - r)} />; })}
    </g>}
    {hit && h < 0.5 && <g>
      <circle cx={fx.x} cy={fx.y} r={110} fill="#fff6d0" opacity={cl(1 - h / 0.15)} />
      <circle cx={fx.x} cy={fx.y} r={40 + h * 560} fill="none" stroke="#ffcf4a" strokeWidth={24 * (1 - h / 0.5)} />
      {Array.from({length: 10}, (_, i) => { const a = (i / 10) * 2 * Math.PI, r1 = 60 + h * 300, r2 = r1 + 90 * (1 - h / 0.5); return <line key={i} x1={fx.x + Math.cos(a) * r1} y1={fx.y + Math.sin(a) * r1} x2={fx.x + Math.cos(a) * r2} y2={fx.y + Math.sin(a) * r2} stroke="#ffcf4a" strokeWidth={10} strokeLinecap="round" />; })}
    </g>}
    <g transform={`translate(${hit ? fx.x : ax},${hit ? fx.y : ay}) rotate(${ang + wob})`}>
      <line x1={-190} y1={0} x2={-10} y2={0} stroke="#7a4a22" strokeWidth={8} strokeLinecap="round" />
      <path d="M0,0 L-34,-14 L-26,0 L-34,14Z" fill="#cfd6dc" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      <path d="M-170,0 L-200,-18 L-176,-18 L-150,0 L-176,18 L-200,18Z" fill="#e0433a" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
    </g>
    {hit && fx.crown && (() => {
      const c = Math.min(h, 1.4);
      return <g transform={`translate(${fx.crown[0] - 300 * c},${fx.crown[1] - 620 * c + 700 * c * c}) rotate(${-c * 600})`}><Crown /></g>;
    })()}
  </g>;
};

// ---- 爆燃：底部先冒火星，火从下往上烧满画面（热浪），烧完变暗，只剩灰烬飘落
const Blaze: React.FC<P> = ({fx, T, L}) => {
  const u = T / L;
  const front = eIO(cl((u - 0.1) / 0.36)) * 1380;
  const die = cl((u - 0.66) / 0.14), ash = cl((u - 0.58) / 0.12);
  const layers = [{c: '#9e1f12', m: 1.0, a: 100}, {c: '#ef5b17', m: 0.8, a: 80}, {c: '#ffb52e', m: 0.56, a: 60}, {c: '#fff0a8', m: 0.3, a: 40}];
  const tongues = (m: number, a: number, li: number) => {
    const base = 1080 - front * m, pts: number[][] = [[-40, 1120]];
    for (let i = 0; i <= 34; i++) {
      const x = -40 + i * 60;
      const up = i % 2 === 0 ? a * (0.55 + rnd(i + li * 50)) * (1 + 0.4 * Math.sin(T * 9 + i * 1.7 + li)) : a * 0.15 * Math.sin(T * 7 + i);
      pts.push([x + Math.sin(T * 5 + i + li) * 10, base - up]);
    }
    pts.push([1960, 1120]);
    return poly(pts);
  };
  return <g>
    {u < 0.7 && Array.from({length: 36}, (_, i) => {
      const t0 = rnd(i + 9) * 0.45 * L, v = 260 + rnd(i + 2) * 420, a = T - t0;
      if (a < 0) return null;
      const y = 1100 - a * v;
      if (y < -20) return null;
      return <circle key={i} cx={rnd(i) * 1920 + Math.sin(a * 4 + i) * 24} cy={y} r={4 + rnd(i + 5) * 6} fill={i % 3 ? '#ffb52e' : '#ff6a1a'} opacity={1 - die} />;
    })}
    {front > 0 && <g opacity={1 - die}>
      {[0, 1, 2, 3].map((j) => <path key={j} d={line(Array.from({length: 25}, (_, i) => [-40 + i * 84, 1080 - front * 1.05 - 60 - j * 46 + Math.sin(T * 6 + i * 0.8 + j) * 14]))} fill="none" stroke="#ffd27a" strokeWidth={5} opacity={0.25} />)}
      {layers.map((l, i) => <path key={i} d={tongues(l.m, l.a, i)} fill={l.c} />)}
    </g>}
    {ash > 0 && <>
      <rect {...FULL} fill="#231d1b" opacity={0.92 * ash} />
      {Array.from({length: 56}, (_, i) => {
        const a = T - 0.6 * L, y = (rnd(i + 5) * 1100 + a * (60 + rnd(i + 3) * 80)) % 1140 - 40;
        return <rect key={i} x={rnd(i) * 1920 + Math.sin(a * 1.6 + i) * 30} y={y} width={6 + rnd(i + 8) * 10} height={4 + rnd(i + 9) * 5} transform={`rotate(${(a * 90 + i * 40) % 360} ${rnd(i) * 1920} ${y})`} fill={i % 4 ? '#8a8480' : '#d0662a'} opacity={ash * (0.5 + rnd(i + 1) * 0.5)} />;
      })}
    </>}
  </g>;
};

// ---- 破门：宫门被撞第一下只震、落灰；第二下炸开，木板朝镜头飞来，门洞外的土黄色天光和尘土涌进来
const Door: React.FC<P> = ({fx, T, pass}) => {
  const s = fx.s ?? 1, w = 560 * s, h = 640 * s, x = fx.x, y = fx.y;
  const h1 = fx.hit1 ?? 0.4, h2 = fx.hit2 ?? 1.3;
  const broken = T >= h2, d1 = T - h1, d = T - h2;
  if (pass === 'under') {
    const shake = !broken && d1 > 0 ? Math.sin(d1 * 70) * 14 * Math.exp(-d1 * 7) : 0;
    const bulge = !broken && d1 > 0 ? 1 + 0.035 * Math.exp(-d1 * 8) : 1;
    const studs = (ox: number) => Array.from({length: 20}, (_, i) => <circle key={i} cx={ox + ((i % 4) + 0.5) * (w / 2 - 20) / 4} cy={-h + 60 + Math.floor(i / 4) * (h - 110) / 4} r={9 * s} fill="#e2b443" stroke={INK} strokeWidth={2} />);
    return <g>
      <defs><linearGradient id="bfDoorOut" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fbe6a6" /><stop offset="1" stopColor="#e4b25e" /></linearGradient></defs>
      <rect x={x - w / 2 - 70 * s} y={y - h - 90 * s} width={w + 140 * s} height={h + 90 * s} fill="#8c2f1e" stroke={INK} strokeWidth={6} />
      <path d={`M${x - w / 2 - 130 * s},${y - h - 90 * s} L${x + w / 2 + 130 * s},${y - h - 90 * s} L${x + w / 2 + 70 * s},${y - h - 170 * s} L${x - w / 2 - 70 * s},${y - h - 170 * s}Z`} fill="#3d3a44" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
      <rect x={x - w / 2} y={y - h} width={w} height={h} fill={broken ? 'url(#bfDoorOut)' : '#3a2414'} />
      {broken ? <g fill="#9a6a33" stroke={INK} strokeWidth={4} strokeLinejoin="round">
        <path d={poly([[x - w / 2, y - h], [x - w / 2 + 46 * s, y - h], [x - w / 2 + 20 * s, y - h + 120 * s], [x - w / 2 + 58 * s, y - h + 260 * s], [x - w / 2 + 14 * s, y - h + 380 * s], [x - w / 2 + 50 * s, y], [x - w / 2, y]])} />
        <path d={poly([[x + w / 2, y - h], [x + w / 2 - 40 * s, y - h], [x + w / 2 - 62 * s, y - h + 160 * s], [x + w / 2 - 18 * s, y - h + 300 * s], [x + w / 2 - 52 * s, y - h + 460 * s], [x + w / 2 - 20 * s, y], [x + w / 2, y]])} />
      </g> : <g transform={`translate(${x + shake},${y}) scale(${bulge})`}>
        {[-1, 1].map((sg) => <g key={sg}>
          <rect x={sg < 0 ? -w / 2 + 6 : 4} y={-h + 6} width={w / 2 - 10} height={h - 6} fill="#9a6a33" stroke={INK} strokeWidth={5} />
          {[1, 2, 3].map((j) => <line key={j} x1={(sg < 0 ? -w / 2 + 6 : 4) + (j * (w / 2 - 10)) / 4} y1={-h + 10} x2={(sg < 0 ? -w / 2 + 6 : 4) + (j * (w / 2 - 10)) / 4} y2={-4} stroke="#6e4620" strokeWidth={3} />)}
          {studs(sg < 0 ? -w / 2 + 16 : 14)}
          <circle cx={sg * 40 * s} cy={-h / 2} r={22 * s} fill="none" stroke="#e2b443" strokeWidth={7} />
        </g>)}
        <rect x={-w / 2 - 10} y={-h / 2 - 22 * s} width={w + 20} height={30 * s} fill="#6e4620" stroke={INK} strokeWidth={4} />
      </g>}
    </g>;
  }
  // over: 土黄色调、撞门落灰、碎木板飞向镜头、门洞涌进的尘土
  const tint = cl(T / 0.3);
  return <g>
    <rect {...FULL} fill="#d9b464" opacity={0.3 * tint} style={{mixBlendMode: 'multiply'}} />
    {d1 > 0 && !broken && [0, 1, 2, 3, 4].map((i) => <circle key={i} cx={x - w / 2 + (i + 0.5) * w / 5} cy={y - h + d1 * 500 * (0.6 + rnd(i))} r={6 + rnd(i + 3) * 6} fill="#c9a160" opacity={1 - cl(d1 / 0.8)} />)}
    {broken && <>
      {Array.from({length: 9}, (_, i) => { const r = (70 + d * 520 * (0.6 + rnd(i + 30))) * s; return <ellipse key={i} cx={x + (rnd(i + 11) - 0.5) * w * 1.2} cy={y - h * 0.35 + (rnd(i + 13) - 0.5) * h * 0.6} rx={r} ry={r * 0.7} fill="#d8b878" opacity={0.75 * (1 - cl(d / 1.8))} />; })}
      {Array.from({length: 16}, (_, i) => {
        const sx = x - w / 2 + ((i % 4) + 0.5) * w / 4, sy = y - h + (Math.floor(i / 4) + 0.5) * h / 4;
        const vx = (sx - x) / w * 2 + (rnd(i) - 0.5) * 0.8, vy = (sy - (y - h / 2)) / h * 2 + (rnd(i + 3) - 0.5) * 0.8;
        const sp = (500 + rnd(i + 6) * 600) * d, sc = s * (1 + d * 3.2);
        const op = 1 - cl((d - 0.45) / 0.35);
        if (op <= 0) return null;
        return <g key={i} transform={`translate(${sx + vx * sp},${sy + vy * sp}) rotate(${(rnd(i + 9) - 0.5) * 900 * d + i * 30}) scale(${sc})`} opacity={op}>
          <path d="M-60,-18 L52,-18 L62,-4 L48,4 L60,18 L-60,18Z" fill="#9a6a33" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
          {i % 3 === 0 && <circle cx={-30} cy={0} r={7} fill="#e2b443" stroke={INK} strokeWidth={2} />}
        </g>;
      })}
    </>}
  </g>;
};

// ---- 城墙崩塌：远处一片火光；墙中间裂开（裂缝先爬出来），中段碎成石块塌下去，露出后面的大火；浓烟涌上来遮住画面
const Wall: React.FC<P> = ({fx, T, L, pass}) => {
  const top = fx.y ?? 400, gy = fx.ground ?? 880;
  const tc = fx.crack ?? 1.0, tf = tc + 0.6;
  const c = cl((T - tc) / 0.45);
  const mid = [[760, top - 70], [1160, top - 70], [1090, top + 180], [1040, gy], [890, gy], [830, top + 220]];
  const left = [[-40, top - 70], [760, top - 70], [830, top + 220], [890, gy], [-40, gy]];
  const right = [[1160, top - 70], [1960, top - 70], [1960, gy], [1040, gy], [1090, top + 180]];
  if (pass === 'under') {
    const glow = cl(T / 0.8) * (0.85 + 0.15 * Math.sin(T * 11));
    const tilt = T > tf ? Math.min(1, (T - tf) / 0.6) : 0;
    const wall = <g>
      <rect x={-40} y={top} width={2000} height={gy - top} fill="url(#bfBrick)" />
      {Array.from({length: 17}, (_, i) => <rect key={i} x={-20 + i * 120} y={top - 60} width={70} height={64} fill="url(#bfBrick)" stroke={INK} strokeWidth={4} />)}
      <line x1={-40} y1={top} x2={1960} y2={top} stroke={INK} strokeWidth={5} />
    </g>;
    return <g>
      <defs>
        <pattern id="bfBrick" width={120} height={56} patternUnits="userSpaceOnUse">
          <rect width={120} height={56} fill="#7d6a58" />
          <path d="M0,28 H120 M0,56 H120 M30,0 V28 M90,28 V56" stroke="#584a3e" strokeWidth={4} />
        </pattern>
        <linearGradient id="bfFireSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1e1012" /><stop offset="0.6" stopColor="#8c2414" /><stop offset="1" stopColor="#ff7a2a" /></linearGradient>
        <clipPath id="bfAbove"><rect x={-40} y={-40} width={2000} height={gy + 40} /></clipPath>
      </defs>
      <rect x={-40} y={-40} width={2000} height={gy + 40} fill="url(#bfFireSky)" opacity={glow} />
      <rect x={-40} y={gy} width={2000} height={1160 - gy} fill="#3a2826" />
      <g opacity={glow}>{Array.from({length: 24}, (_, i) => {
        const bx = -40 + i * 85, hh = 120 + rnd(i) * 260 + Math.sin(T * 8 + i) * 30;
        return <path key={i} d={`M${bx - 50},${gy} Q${bx - 20},${gy - hh * 0.5} ${bx + Math.sin(T * 6 + i) * 14},${gy - hh} Q${bx + 24},${gy - hh * 0.5} ${bx + 50},${gy}Z`} fill={i % 2 ? '#ff7a1e' : '#ffb52e'} />;
      })}</g>
      <g clipPath="url(#bfAbove)">
        <clipPath id="bfWL"><path d={poly(left)} /></clipPath>
        <clipPath id="bfWR"><path d={poly(right)} /></clipPath>
        <clipPath id="bfWM"><path d={poly(mid)} /></clipPath>
        <g transform={`rotate(${-tilt * 2} 0 ${gy})`}><g clipPath="url(#bfWL)">{wall}</g></g>
        <g transform={`rotate(${tilt * 2} 1920 ${gy})`}><g clipPath="url(#bfWR)">{wall}</g></g>
        {T < tf ? <g clipPath="url(#bfWM)" transform={c > 0 ? `translate(${Math.sin(T * 60) * 4 * c},0)` : undefined}>{wall}</g>
          : Array.from({length: 12}, (_, i) => {
            const col = i % 3, row = Math.floor(i / 3), bw = 400 / 3, bh = (gy - top + 70) / 4;
            const bx = 760 + col * bw, by = top - 70 + row * bh;
            const tb = tf + (3 - row) * 0.06 + rnd(i) * 0.1, dt = Math.max(0, T - tb);
            const dy = 0.5 * 2600 * dt * dt, dx = (rnd(i + 4) - 0.5) * 220 * dt, rot = (rnd(i + 7) - 0.5) * 80 * dt;
            return <g key={i} transform={`translate(${dx},${dy}) rotate(${rot} ${bx + bw / 2} ${by + bh / 2})`}>
              <clipPath id={`bfB${i}`}><rect x={bx} y={by} width={bw + 1} height={bh + 1} /></clipPath>
              <g clipPath={`url(#bfB${i})`}>{wall}</g>
              <rect x={bx} y={by} width={bw} height={bh} fill="none" stroke={INK} strokeWidth={dt > 0 ? 4 : 0} />
            </g>;
          })}
        {c > 0 && T < tf && <path d={line([...mid.slice(1, 4), mid[4], mid[5], mid[0]].map((p, i) => [p[0] + (i % 2 ? 8 : -8), p[1]]))} fill="none" stroke="#14111c" strokeWidth={9} strokeLinejoin="round" pathLength={1} strokeDasharray={`${c} 1`} />}
      </g>
    </g>;
  }
  const red = cl(T / 0.6);
  const cover = cl((T - (L - 1.1)) / 0.9);
  return <g>
    <rect {...FULL} fill="#5a0e0e" opacity={0.3 * red} style={{mixBlendMode: 'multiply'}} />
    <defs><filter id="bfSmoke" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={16} /></filter></defs>
    {T > tf && <g filter="url(#bfSmoke)">{Array.from({length: 26}, (_, i) => {
      const st = tf + 0.05 + i * 0.16, a = T - st;
      if (a < 0) return null;
      const r = 50 + a * 95 * (0.7 + rnd(i) * 0.6);
      return <circle key={i} cx={960 + (rnd(i + 3) - 0.5) * (260 + a * 260)} cy={gy - 40 - a * (140 + rnd(i + 5) * 120)} r={r} fill={i % 3 ? '#2a2022' : '#5a2a1e'} opacity={0.8} />;
    })}</g>}
    {cover > 0 && <rect {...FULL} fill="#120c0e" opacity={cover} />}
  </g>;
};

// ---- 大水（2026-12-21）：浑黄的水从下面涨上来（side = "bottom"），或从一边冲进来（"left" / "right"：一道浪头横扫过去，
// 后面的水位跟上）。y = 最后的水面高度，y0 = 开始时的水面（接上一镜的水位用），rise = 涨到位要几秒。水面一直起伏，
// 漂着木板和碎片；画在人物前面（人被淹到哪儿就看不见哪儿）。灌城、决堤、水淹大梁都用它；配 rumble、whoosh
const Flood: React.FC<P> = ({fx, T, L}) => {
  const side = fx.side ?? 'bottom';
  const y1 = fx.y, y0 = fx.y0 ?? 1120;
  const rise = fx.rise ?? Math.max(0.6, L * 0.7);
  const k = eOut(cl(T / rise));
  const level = side === 'bottom' ? y0 + (y1 - y0) * k : y0 + (y1 - y0) * eIO(cl(T / (rise * 1.2)));
  // the front of a side surge: x where the water ends, and a crest just behind it
  const front = side === 'left' ? -260 + 2500 * k : side === 'right' ? 2180 - 2500 * k : null;
  const crest = (x: number) => {
    if (front === null) return 0;
    const d = side === 'left' ? front - x : x - front;
    if (d < 0) return 0;
    return 150 * (1 - 0.6 * cl((T - rise) / 0.6)) * Math.exp(-((d - 90) ** 2) / (2 * 120 ** 2));
  };
  const inWater = (x: number) => front === null || (side === 'left' ? x <= front : x >= front);
  const surf = (yl: number, ph: number, amp: number) => {
    const pts: number[][] = [];
    for (let x = -40; x <= 2000; x += 24) {
      if (!inWater(x)) continue;
      pts.push([x, yl - crest(x) + amp * Math.sin(x / 110 + T * 2.6 + ph) + amp * 0.45 * Math.sin(x / 41 - T * 4.2 + ph * 2)]);
    }
    return pts;
  };
  const body = (pts: number[][]) => pts.length < 2 ? '' : poly([...pts, [pts[pts.length - 1][0], 1160], [pts[0][0], 1160]]);
  const back = surf(level - 18, 1.7, 10), mid = surf(level, 0, 14), fore = surf(level + 34, 3.1, 9);
  const foam = (pts: number[][]) => pts.length < 2 ? '' : line(pts);
  return <g>
    <path d={body(back)} fill="#7c6a4a" opacity={0.85} />
    <path d={body(mid)} fill="#a08656" opacity={0.92} />
    <path d={foam(mid)} fill="none" stroke="#efe6cf" strokeWidth={6} strokeLinecap="round" opacity={0.9} />
    {Array.from({length: 7}, (_, i) => {   // floating planks and bits
      const bx = 120 + i * 270 + Math.sin(T * 0.8 + i) * 30;
      if (!inWater(bx)) return null;
      const by = level - crest(bx) + 14 * Math.sin(bx / 110 + T * 2.6) + 6;
      return <rect key={i} x={bx - 34} y={by - 7} width={68 - (i % 3) * 16} height={14} rx={4} fill="#6b4f2e" stroke={INK} strokeWidth={4}
        transform={`rotate(${Math.sin(T * 1.6 + i * 2) * 12} ${bx} ${by})`} />;
    })}
    <path d={body(fore)} fill="#8a714a" opacity={0.95} />
    <path d={foam(fore)} fill="none" stroke="#f4ecd8" strokeWidth={5} strokeLinecap="round" opacity={0.7} strokeDasharray="40 26" />
    {front !== null && k < 1 && Array.from({length: 18}, (_, i) => {   // spray at the wave front
      const sx = front + (side === 'left' ? -1 : 1) * (rnd(i) * 160), sy = level - 120 - rnd(i + 9) * 160 + ((T * 3 + rnd(i)) % 1) * 140;
      return <circle key={i} cx={sx} cy={sy} r={8 + rnd(i + 2) * 12} fill="#f4ecd8" opacity={0.75} />;
    })}
  </g>;
};

export const BigFxView: React.FC<{fx: BigFx; fr: number; lenF: number; pass: 'under' | 'over'}> = ({fx, fr, lenF, pass}) => {
  const {fps} = useVideoConfig();
  const p = {fx, T: fr / fps, L: lenF / fps, pass};
  if (pass === 'under' && !UNDER_FX.includes(fx.kind)) return null;
  switch (fx.kind) {
    case 'stampword': return <Stamp {...p} />;
    case 'candle': return <Candle {...p} />;
    case 'lightning': return <Lightning {...p} />;
    case 'arrow': return <ArrowFx {...p} />;
    case 'blaze': return <Blaze {...p} />;
    case 'doorburst': return <Door {...p} />;
    case 'wallfall': return <Wall {...p} />;
    case 'flood': return <Flood {...p} />;
    default: return null;
  }
};

// ---- 地图撕裂：(x, y) 周围一块地图（默认半径 r=260）像纸一样被三只手撕成三块、拉开，露出下面的暗色；
// 地图在拉开的时候换年份（韩赵魏的颜色），三块再合回去，白色撕口慢慢消失。地图本身由 stick.tsx 传进来。
const HANDS = ['#5a5aa0', '#4a7a3a', '#9e5a2a'];   // 右上→魏、下→韩、左上→赵（和人物衣服同色）
export const TearMap: React.FC<{fx: BigFx; f: number; dur: number; map: React.ReactNode}> = ({fx, f, dur, map}) => {
  const {fps} = useVideoConfig();
  const T = (f - fx.at * dur) / fps;
  if (T < 0) return <>{map}</>;
  const R = fx.r ?? 260, cx = fx.x, cy = fx.y;
  const pull = eOut(cl((T - 0.25) / 0.4)) * (1 - eIO(cl((T - 1.1) / 0.5)));
  const edge = 1 - cl((T - 1.6) / 0.5);
  const lift = cl(T / 0.25) * (1 - cl((T - 1.6) / 0.4));
  if (edge <= 0) return <>{map}</>;
  const cuts = [-90, 30, 150];
  const cutPts = (a: number) => Array.from({length: 14}, (_, i) => {
    const r = (i / 13) * R * 1.3, n = i === 0 ? 0 : (rnd(i + a) - 0.5) * 22;
    const ra = (a * Math.PI) / 180;
    return [cx + Math.cos(ra) * r - Math.sin(ra) * n, cy + Math.sin(ra) * r + Math.cos(ra) * n];
  });
  const disc = poly(Array.from({length: 48}, (_, i) => { const a = (i / 48) * 2 * Math.PI, r = R * (1 + (rnd(i + 3) - 0.5) * 0.06); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }));
  const pieces = cuts.map((a, i) => {
    const b = cuts[(i + 1) % 3] + (i === 2 ? 360 : 0), mid = (((a + b) / 2) * Math.PI) / 180;
    const arc = Array.from({length: 9}, (_, j) => { const t = ((a + ((b - a) * j) / 8) * Math.PI) / 180; return [cx + Math.cos(t) * R * 2, cy + Math.sin(t) * R * 2]; });
    const sector = poly([...cutPts(a), ...arc, ...cutPts(cuts[(i + 1) % 3]).reverse()]);
    return {sector, mid, a, b: cuts[(i + 1) % 3], ox: Math.cos(mid) * 70 * pull, oy: Math.sin(mid) * 70 * pull, rot: (i - 1) * 5 * pull};
  });
  return <g>
    {map}
    <defs><clipPath id="bfTearDisc"><path d={disc} /></clipPath>
      <filter id="bfTearShadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx={0} dy={14} stdDeviation={12} floodColor="#000" floodOpacity={0.45} /></filter></defs>
    {pull > 0.01 && <path d={disc} fill="#2b2118" opacity={cl(pull * 3)} />}
    {pieces.map((p, i) => <g key={i} transform={`translate(${p.ox},${p.oy}) rotate(${p.rot} ${cx} ${cy}) translate(${cx},${cy}) scale(${1 + 0.04 * lift}) translate(${-cx},${-cy})`} filter={lift > 0.05 ? 'url(#bfTearShadow)' : undefined}>
      <clipPath id={`bfTearP${i}`}><path d={p.sector} /></clipPath>
      <g clipPath="url(#bfTearDisc)"><g clipPath={`url(#bfTearP${i})`}>{map}
        {[p.a, p.b].map((a) => <path key={a} d={line(cutPts(a))} fill="none" stroke="#f7f0dc" strokeWidth={10 * cl(pull * 4)} strokeLinejoin="round" opacity={edge} />)}
      </g></g>
      <path d={disc} fill="none" stroke="#f7f0dc" strokeWidth={6} opacity={lift * edge} clipPath={`url(#bfTearP${i})`} />
    </g>)}
    {T < 1.2 && pieces.map((p, i) => {
      const hx = cx + Math.cos(p.mid) * (R * 0.9) + p.ox, hy = cy + Math.sin(p.mid) * (R * 0.9) + p.oy;
      const deg = (p.mid * 180) / Math.PI, show = cl(T / 0.2) * (1 - cl((T - 0.95) / 0.25));
      return <g key={i} transform={`translate(${hx},${hy}) rotate(${deg})`} opacity={show}>
        <rect x={20} y={-34} width={160} height={68} rx={14} fill={HANDS[i]} stroke={INK} strokeWidth={5} />
        <circle cx={0} cy={0} r={38} fill="#fbe3c4" stroke={INK} strokeWidth={5} />
        {[-24, -8, 8, 24].map((yy) => <ellipse key={yy} cx={-34} cy={yy} rx={16} ry={8} fill="#fbe3c4" stroke={INK} strokeWidth={4} />)}
      </g>;
    })}
  </g>;
};
