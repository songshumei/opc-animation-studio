import React from 'react';
import {AbsoluteFill, interpolate, spring, staticFile, useVideoConfig} from 'remotion';
import {Character} from './Character';
import {GeoMap} from './geo';
import {HexMapScene} from './hexmap';
import {SetScene} from './sprite';
import {SlipWell} from './three/SlipWell';
import {MuyeBattle} from './three/MuyeBattle';
import {MuyeStick} from './three/MuyeStick';
import {LightCtx, StickCtx} from './three/kit';
import {WangduNight} from './three/WangduNight';
import {Weishui} from './three/Weishui';
import {Zongmiao} from './three/Zongmiao';
import {Mengjin} from './three/Mengjin';
import {Ligui} from './three/Ligui';
import {Shapan} from './three/Shapan';
import {Lutai} from './three/Lutai';
import {Shouyang} from './three/Shouyang';
import {Jinteng} from './three/Jinteng';
import {Luoyi} from './three/Luoyi';
import {Liyue} from './three/Liyue';
import {Fenghuo} from './three/Fenghuo';
import {FloodCity} from './three/FloodCity';
import {JinyangField} from './three/JinyangField';
import {Chat, Timeline, Zongfa} from './diagrams';
import {StickScene} from './stick';
import {C, FONT, SERIF, SceneProps, lerp, prog, rnd, FPS} from './theme';

const Svg: React.FC<{children: React.ReactNode; bg?: string}> = ({children, bg}) => (
  <AbsoluteFill style={{background: bg ?? C.ink}}>
    <svg viewBox="0 0 1920 1080" width="100%" height="100%">
      {children}
    </svg>
  </AbsoluteFill>
);

const T: React.FC<{x: number; y: number; size: number; fill: string; children: React.ReactNode; anchor?: string; weight?: number; opacity?: number}> = ({x, y, size, fill, children, anchor = 'middle', weight = 700, opacity = 1}) => (
  <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor as any} fontFamily={SERIF} fontWeight={weight} opacity={opacity} dominantBaseline="middle">
    {children}
  </text>
);

/** Chinese palace roof silhouette. */
const Palace: React.FC<{x: number; y: number; w: number; color: string}> = ({x, y, w, color}) => {
  const h = w * 0.32;
  return (
    <g fill={color}>
      <rect x={x + w * 0.12} y={y - h * 0.55} width={w * 0.76} height={h * 0.55} />
      <path d={`M ${x - w * 0.06} ${y - h * 0.5} Q ${x + w * 0.1} ${y - h * 0.62} ${x + w * 0.2} ${y - h} L ${x + w * 0.8} ${y - h} Q ${x + w * 0.9} ${y - h * 0.62} ${x + w * 1.06} ${y - h * 0.5} Z`} />
      <rect x={x + w * 0.3} y={y - h * 1.18} width={w * 0.4} height={h * 0.2} />
    </g>
  );
};

const Embers: React.FC<{f: number; n?: number; color?: string}> = ({f, n = 40, color = '#ff9a4d'}) => (
  <g>
    {Array.from({length: n}).map((_, i) => {
      const x = rnd(i) * 1920 + Math.sin(f / 30 + i) * 20;
      const y = 1080 - ((f * (1 + rnd(i + 9) * 2) + rnd(i + 3) * 1080) % 1080);
      return <circle key={i} cx={x} cy={y} r={1.5 + rnd(i + 5) * 2.5} fill={color} opacity={0.35 + rnd(i + 7) * 0.5} />;
    })}
  </g>
);

const Halberd: React.FC<{x: number; y: number; flip?: boolean}> = ({x, y, flip}) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
    <rect x={-4} y={-360} width={8} height={360} fill="#4a3a2a" />
    <path d="M 4 -340 L 60 -330 L 4 -318 Z" fill="#9aa0a8" />
  </g>
);

// ---------------- stage: the execution on the high platform ----------------
export const Stage: React.FC<SceneProps> = ({f, params}) => {
  const focus = !!params.focus;
  return (
    <Svg>
      <defs>
        <linearGradient id="stageSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0c1630" />
          <stop offset="0.7" stopColor="#1d2d4a" />
          <stop offset="1" stopColor="#3b3046" />
        </linearGradient>
        <radialGradient id="moonGlow">
          <stop offset="0" stopColor="#f6e7c1" stopOpacity="0.5" />
          <stop offset="1" stopColor="#f6e7c1" stopOpacity="0" />
        </radialGradient>
      </defs>
      {params.bg ? (
        <>
          <image href={staticFile(params.bg)} x={0} y={-40} width={1920} height={1080} preserveAspectRatio="xMidYMid slice" />
          <rect width={1920} height={1080} fill="#1a1030" opacity={0.35} />
        </>
      ) : (
        <>
      <rect width={1920} height={1080} fill="url(#stageSky)" />
          <circle cx={1560} cy={190} r={220} fill="url(#moonGlow)" />
          <circle cx={1560} cy={190} r={70} fill="#f6e7c1" />
          <Palace x={60} y={700} w={420} color="#2a1f2e" />
          <Palace x={520} y={690} w={300} color="#2f2333" />
          <Palace x={1700} y={720} w={360} color="#2a1f2e" />
        </>
      )}
      {!params.bg && <rect x={0} y={690} width={1920} height={390} fill="#241a25" />}
      {/* banners */}
      {[1080, 1820].map((bx, i) => (
        <g key={bx}>
          <rect x={bx} y={300} width={8} height={420} fill="#3a2a22" />
          <path d={`M ${bx + 8} 310 h 90 q ${10 * Math.sin(f / 10 + i)} 120 0 240 h -90 Z`} fill={C.vermilion} />
        </g>
      ))}
      {/* platform */}
      <path d="M 1140 560 L 1760 560 L 1800 880 L 1100 880 Z" fill="#4a3b45" />
      <rect x={1140} y={548} width={620} height={18} fill="#5e4c58" />
      <rect x={1040} y={880} width={820} height={22} fill="#5e4c58" />
      <Character who="zhougong" x={1450} y={560} s={1.25} back={!focus} expr={focus ? 'side' : 'neutral'} look={1} f={f} shade={focus ? 0 : 0.35} />
      {/* below: guards and the kneeling brother */}
      <Halberd x={540} y={890} />
      <Character who="guard" x={560} y={890} s={1} f={f} shade={0.2} />
      <Character who="prisoner" x={760} y={890} s={1.05} pose="kneel" expr="sad" f={f} />
      <Character who="guard" x={960} y={890} s={1} f={f + 30} shade={0.2} />
      <Halberd x={980} y={890} flip />
      <Embers f={f} />
    </Svg>
  );
};

// ---------------- eyes: the two brothers' identical eyes ----------------
export const Eyes: React.FC<SceneProps> = ({f}) => {
  const blink = f % 70 < 4 ? 0.1 : 1;
  const eye = (cx: number, cy: number) => (
    <g>
      <path d={`M ${cx - 120} ${cy} Q ${cx} ${cy - 85 * blink} ${cx + 120} ${cy} Q ${cx} ${cy + 85 * blink} ${cx - 120} ${cy} Z`} fill={C.white} />
      <circle cx={cx} cy={cy} r={48 * blink} fill="#8a5a2b" />
      <circle cx={cx} cy={cy} r={22 * blink} fill={C.ink} />
      <circle cx={cx + 14} cy={cy - 14} r={8 * blink} fill={C.white} />
    </g>
  );
  return (
    <Svg>
      <rect x={0} y={0} width={960} height={1080} fill="#151c30" />
      <rect x={960} y={0} width={960} height={1080} fill="#3a1a1a" />
      <rect x={0} y={330} width={960} height={420} fill={C.skin} opacity={0.92} />
      <rect x={960} y={330} width={960} height={420} fill={C.skin} />
      {eye(480, 540)}
      {eye(1440, 540)}
      <path d="M 340 400 L 620 380" stroke="#2a2230" strokeWidth={22} strokeLinecap="round" />
      <path d="M 1300 380 L 1580 400" stroke="#2a2230" strokeWidth={22} strokeLinecap="round" />
      <rect x={952} y={0} width={16} height={1080} fill={C.ink} />
      <T x={480} y={880} size={44} fill="#cfc6d8">哥哥</T>
      <T x={1440} y={880} size={44} fill="#ffd1a8">弟弟</T>
    </Svg>
  );
};

// ---------------- map ----------------
const CITY = {fenghao: [470, 560], chaoge: [1230, 420], muye: [1215, 500], dongyi: [1680, 640]};
const FIEFS = [[700, 300], [880, 240], [1060, 330], [1380, 300], [1500, 470], [1420, 700], [1150, 760], [860, 760], [640, 640], [560, 420], [1640, 300], [300, 380], [320, 740], [1700, 820]];

const MapBase: React.FC<{f: number}> = ({f}) => (
  <g>
    <rect width={1920} height={1080} fill="#e7d8b4" />
    {Array.from({length: 26}).map((_, i) => (
      <circle key={i} cx={rnd(i) * 1920} cy={rnd(i + 40) * 1080} r={60 + rnd(i + 80) * 160} fill="#d9c597" opacity={0.25} />
    ))}
    {/* mountains: Taihang (north of Chaoge) and Qinling (south of Fenghao) */}
    {Array.from({length: 9}).map((_, i) => (
      <path key={'t' + i} d={`M ${1030 + i * 38} ${300 - (i % 2) * 20} l 34 -70 l 34 70 Z`} fill="#b59a6a" />
    ))}
    {Array.from({length: 11}).map((_, i) => (
      <path key={'q' + i} d={`M ${300 + i * 46} ${700 + (i % 2) * 14} l 38 -64 l 38 64 Z`} fill="#b59a6a" />
    ))}
    {/* Yellow River and Wei River */}
    <path d="M 120 250 C 300 230, 420 420, 560 470 S 820 470, 980 470 S 1150 520, 1300 560 S 1600 520, 1920 430" stroke="#6f9fb5" strokeWidth={16} fill="none" strokeLinecap="round" />
    <path d="M 160 600 C 280 590, 380 580, 560 480" stroke="#6f9fb5" strokeWidth={9} fill="none" strokeLinecap="round" />
    <T x={1010} y={505} size={30} fill="#4d7a8f" weight={400}>黄河</T>
    <rect x={20} y={20} width={1880} height={1040} fill="none" stroke="#8a6d43" strokeWidth={6} />
  </g>
);

const CityLabel: React.FC<{x: number; y: number; text: string; color?: string; k?: number}> = ({x, y, text, color = C.ink, k = 1}) => (
  <g opacity={k}>
    <rect x={x - text.length * 18 - 14} y={y - 24} width={text.length * 36 + 28} height={48} rx={6} fill="#f6eed9" stroke={color} strokeWidth={3} />
    <T x={x} y={y + 1} size={30} fill={color}>
      {text}
    </T>
  </g>
);

const Tag: React.FC<{x: number; y: number; text: string; k: number; color?: string}> = ({x, y, text, k, color = C.vermilion}) => (
  <g transform={`translate(${x} ${y}) rotate(-4) scale(${k})`} opacity={k}>
    <rect x={-text.length * 22 - 18} y={-32} width={text.length * 44 + 36} height={64} rx={10} fill={color} />
    <T x={0} y={2} size={40} fill={C.white}>
      {text}
    </T>
  </g>
);

export const MapScene: React.FC<SceneProps> = ({f, dur, params}) => {
  const fps = FPS;
  const mode = params.mode;
  const p = f / dur;
  const pop = (start: number) => spring({frame: f - start * dur, fps, config: {damping: 12}});
  const [zx, zy] = CITY.fenghao;
  const [sx, sy] = CITY.chaoge;
  if (mode === 'radiate') {
    const c = [960, 520];
    return (
      <Svg>
        <MapBase f={f} />
        <rect x={c[0] - 40} y={c[1] - 40} width={80} height={80} fill={C.zhou} stroke={C.ink} strokeWidth={4} />
        {FIEFS.map(([x, y], i) => {
          const k = prog(f, dur * (0.12 + i * 0.05), dur * (0.2 + i * 0.05));
          if (k <= 0) return null;
          return (
            <g key={i}>
              <line x1={c[0]} y1={c[1]} x2={lerp(c[0], x, k)} y2={lerp(c[1], y, k)} stroke={C.vermilion} strokeWidth={5} strokeDasharray="14 10" />
              <g transform={`translate(${x} ${y}) scale(${k})`}>
                <rect x={-3} y={-60} width={6} height={60} fill="#5a3a22" />
                <path d="M 3 -60 h 44 l -10 14 l 10 14 h -44 Z" fill={C.zhou} />
                <circle r={10} fill={C.ink} />
              </g>
            </g>
          );
        })}
      </Svg>
    );
  }
  if (mode === 'contrast') {
    const kz = pop(0.12);
    const ks = pop(0.42);
    return (
      <Svg>
        <MapBase f={f} />
        <g transform={`translate(${zx} ${zy}) scale(${kz})`}>
          <circle r={42} fill={C.zhou} stroke={C.ink} strokeWidth={4} />
          <T x={0} y={2} size={38} fill={C.ink}>周</T>
        </g>
        <g transform={`translate(${sx} ${sy}) scale(${ks})`}>
          <rect x={-150} y={-150} width={300} height={300} fill={C.shang} stroke={C.ink} strokeWidth={6} />
          <rect x={-120} y={-120} width={240} height={240} fill="none" stroke={C.bronzeDark} strokeWidth={4} strokeDasharray="20 10" />
          <T x={0} y={4} size={130} fill={C.ink}>商</T>
        </g>
        <Tag x={zx} y={zy - 110} text="新人" k={pop(0.22)} color={C.zhou} />
        <Tag x={sx} y={sy - 220} text="五百多年老字号" k={pop(0.52)} color={C.bronzeDark} />
        <g opacity={prog(f, dur * 0.3, dur * 0.4)}>
          <T x={(zx + sx) / 2 - 60} y={zy - 20} size={110} fill={C.vermilion}>VS</T>
        </g>
      </Svg>
    );
  }
  if (mode === 'flow') {
    const [dx, dy] = CITY.dongyi;
    return (
      <Svg>
        <MapBase f={f} />
        <circle cx={zx} cy={zy} r={42} fill={C.zhou} stroke={C.ink} strokeWidth={4} />
        <rect x={sx - 150} y={sy - 150} width={300} height={300} fill={C.shang} stroke={C.ink} strokeWidth={6} opacity={lerp(1, 0.55, prog(f, dur * 0.3, dur * 0.8))} />
        <T x={sx} y={sy + 4} size={130} fill={C.ink}>商</T>
        {Array.from({length: 70}).map((_, i) => {
          const start = 0.12 + rnd(i) * 0.5;
          const k = prog(f, dur * start, dur * (start + 0.3), (x) => x);
          if (k <= 0) return null;
          const x = lerp(sx + 100, dx + (rnd(i + 2) - 0.5) * 220, k);
          const y = lerp(sy + (rnd(i + 3) - 0.5) * 220, dy + (rnd(i + 4) - 0.5) * 160, k);
          return <circle key={i} cx={x} cy={y} r={9} fill={C.bronzeDark} />;
        })}
        <g opacity={prog(f, dur * 0.2, dur * 0.3)}>
          <path d={`M ${sx + 170} ${sy + 60} Q ${(sx + dx) / 2} ${sy + 20} ${dx - 120} ${dy - 40}`} stroke={C.vermilion} strokeWidth={10} fill="none" strokeDasharray="24 14" />
          {[0, 1, 2].map((i) => (
            <g key={i} transform={`translate(${dx - 80 + i * 90} ${dy + 40})`}>
              <rect x={-3} y={-70} width={6} height={70} fill="#5a3a22" />
              <path d={`M 3 -70 h 40 q ${6 * Math.sin(f / 8 + i)} 14 0 28 h -40 Z`} fill={C.vermilion} />
            </g>
          ))}
          <CityLabel x={dx} y={dy + 110} text="东夷" color={C.vermilion} />
        </g>
        <CityLabel x={sx} y={sy + 190} text="朝歌（商都）" />
        <Tag x={sx - 40} y={sy - 210} text="主力出差中" k={spring({frame: f - dur * 0.55, fps, config: {damping: 12}})} color={C.bronzeDark} />
      </Svg>
    );
  }
  // swallow
  const k = prog(f, dur * 0.05, dur * 0.3);
  const cx = lerp(zx, sx, k);
  const cy = lerp(zy, sy, k);
  const turn = prog(f, dur * 0.28, dur * 0.38);
  return (
    <Svg>
      <MapBase f={f} />
      <path d={`M ${zx} ${zy} L ${cx} ${cy}`} stroke={C.zhou} strokeWidth={16} strokeLinecap="round" opacity={0.6} />
      <rect x={sx - 150} y={sy - 150} width={300} height={300} fill={turn > 0.5 ? C.zhou : C.shang} stroke={C.ink} strokeWidth={6} />
      <T x={sx} y={sy + 4} size={130} fill={C.ink}>{turn > 0.5 ? '周' : '商'}</T>
      <circle cx={cx} cy={cy} r={lerp(42, 0, turn)} fill={C.zhou} stroke={C.ink} strokeWidth={4} />
      <CityLabel x={sx} y={sy + 190} text="牧野之战后" color={C.zhou} k={turn} />
    </Svg>
  );
};

// ---------------- counter: 790 years, then decay ----------------
export const Counter: React.FC<SceneProps> = ({f, dur, params}) => {
  const decay = params.decayAt ?? 0.55;
  const up = prog(f, dur * 0.03, dur * decay * 0.85, (x) => 1 - Math.pow(1 - x, 3));
  const d = prog(f, dur * decay, dur * 0.98);
  const n = Math.round(up * params.to);
  const pieces = 16;
  return (
    <Svg bg={C.ink}>
      <T x={960} y={380} size={260} fill={d > 0 ? '#c9b8a6' : C.gold}>{n}</T>
      <T x={1260} y={420} size={70} fill={C.paper}>{params.unit}</T>
      {Array.from({length: pieces}).map((_, i) => {
        const w = 1200 / pieces;
        const filled = up * pieces > i;
        const fall = Math.max(0, d * pieces * 1.4 - (pieces - 1 - i)) ;
        return (
          <rect key={i} x={360 + i * w + 2} y={620 + fall * 60} width={w - 4} height={70} rx={6}
            fill={filled ? (d > 0 ? '#7a4a3a' : C.zhou) : '#2a2430'} opacity={1 - Math.min(1, fall * 0.4)}
            transform={`rotate(${fall * (i % 2 ? 6 : -6)} ${360 + i * w + w / 2} ${655})`} />
        );
      })}
      <T x={960} y={780} size={36} fill="#8a8494" weight={400}>周朝国运</T>
    </Svg>
  );
};

// ---------------- box: the bronze box ----------------
export const BoxProp: React.FC<{x: number; y: number; s: number; f: number; lid?: number; lockY?: number; glow?: number}> = ({x, y, s, f, lid = 0, lockY = 0, glow = 0}) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    {glow > 0 && <rect x={-250} y={-200} width={500} height={380} rx={40} fill={C.gold} opacity={0.18 * glow} />}
    <rect x={-200} y={-110} width={400} height={230} rx={10} fill={C.bronze} />
    <rect x={-200} y={60} width={400} height={20} fill={C.jade} />
    {/* taotie motif */}
    <g stroke={C.bronzeDark} strokeWidth={8} fill="none">
      <path d="M -120 -40 q 40 -40 80 0 q -40 40 -80 0 Z" />
      <path d="M 40 -40 q 40 -40 80 0 q -40 40 -80 0 Z" />
      <path d="M -30 10 h 60 M -60 30 q 60 30 120 0" />
    </g>
    <circle cx={-80} cy={-40} r={10} fill={C.bronzeDark} />
    <circle cx={80} cy={-40} r={10} fill={C.bronzeDark} />
    <g transform={`translate(0 ${-110 - lid * 120}) rotate(${-lid * 8})`}>
      <path d="M -220 0 L 220 0 L 195 -56 L -195 -56 Z" fill={C.jade} />
      <rect x={-195} y={-70} width={390} height={16} rx={6} fill="#3f7c6c" />
    </g>
    <g transform={`translate(0 ${-lockY})`}>
      <rect x={-40} y={-130} width={80} height={90} rx={10} fill={C.gold} />
      <path d="M -24 -130 v -30 a 24 24 0 0 1 48 0 v 30" stroke={C.gold} strokeWidth={12} fill="none" />
      <circle cx={0} cy={-90} r={12} fill={C.ink} />
    </g>
  </g>
);

export const Box: React.FC<SceneProps> = ({f, dur, params}) => {
  const lockAt = params.lockAt ?? 0;
  const locked = params.locked || f > dur * lockAt + 6;
  const drop = params.locked ? 0 : interpolate(f, [dur * lockAt - 6, dur * lockAt + 6], [500, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const spin = params.locked ? 1 : Math.cos(prog(f, 0, dur * 0.6) * Math.PI * 2);
  const glow = params.glow ? 0.6 + 0.4 * Math.sin(f / 6) : 0;
  return (
    <Svg bg="#070b16">
      <defs>
        <radialGradient id="spot">
          <stop offset="0" stopColor="#2c3a52" stopOpacity="0.95" />
          <stop offset="1" stopColor="#070b16" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx={960} cy={560} rx={700} ry={460} fill="url(#spot)" />
      <ellipse cx={960} cy={760} rx={330} ry={40} fill="#000" opacity={0.5} />
      <g transform={`translate(960 0) scale(${Math.max(0.15, Math.abs(spin))} 1) translate(-960 0)`}>
        <BoxProp x={960} y={600} s={1.2} f={f} lockY={locked ? 0 : drop} glow={glow} />
      </g>
    </Svg>
  );
};

// ---------------- slips: bamboo slips from 2000+ years later ----------------
export const Slips: React.FC<SceneProps> = ({f, dur}) => {
  const fps = FPS;
  const n = 16;
  const q = spring({frame: f - dur * 0.6, fps, config: {damping: 10}});
  return (
    <Svg bg="#0b1020">
      {Array.from({length: n}).map((_, i) => {
        const k = prog(f, dur * (0.05 + i * 0.025), dur * (0.12 + i * 0.025));
        const x = 960 - (n / 2) * 62 + i * 62;
        return (
          <g key={i} opacity={k} transform={`translate(0 ${(1 - k) * 40})`}>
            <rect x={x} y={260} width={52} height={520} rx={8} fill="#c9a66b" />
            {Array.from({length: 9}).map((_, j) => (
              <rect key={j} x={x + 14} y={290 + j * 54} width={24} height={30 * rnd(i * 9 + j) + 8} rx={3} fill="#5b3f20" opacity={0.7} />
            ))}
          </g>
        );
      })}
      <line x1={420} x2={1500} y1={360} y2={360} stroke="#6b4a2a" strokeWidth={6} />
      <line x1={420} x2={1500} y1={680} y2={680} stroke="#6b4a2a" strokeWidth={6} />
      <g transform={`translate(960 520) scale(${q})`} opacity={Math.min(1, q)}>
        <T x={0} y={0} size={420} fill={C.vermilion}>？</T>
      </g>
      <g opacity={prog(f, dur * 0.3, dur * 0.4)}>
        <rect x={120} y={110} width={360} height={80} rx={6} fill={C.vermilion} transform="rotate(-3 300 150)" />
        <T x={300} y={152} size={44} fill={C.white}>两千多年后</T>
      </g>
    </Svg>
  );
};

// ---------------- dig: 1976, farmers find the bronze ----------------
export const Dig: React.FC<SceneProps> = ({f, dur, params}) => {
  const hit = dur * (params.hitAt ?? 0.8);
  const flash = interpolate(f, [hit, hit + 3, hit + 12], [0, 0.8, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const reveal = prog(f, hit, hit + 20);
  const fps = FPS;
  const bang = spring({frame: f - hit, fps, config: {damping: 9}});
  return (
    <Svg>
      <defs>
        <linearGradient id="daySky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fc3e6" />
          <stop offset="1" stopColor="#e9f1e8" />
        </linearGradient>
      </defs>
      {params.bg ? (
        <image href={staticFile(params.bg)} x={0} y={0} width={1920} height={1080} preserveAspectRatio="xMidYMid slice" />
      ) : (
        <>
      <rect width={1920} height={1080} fill="url(#daySky)" />
      <circle cx={300} cy={180} r={70} fill="#fff4c7" />
      <path d="M 0 560 Q 300 430 640 540 T 1300 520 T 1920 540 V 640 H 0 Z" fill="#9db58a" />
      <path d="M 0 600 Q 500 520 1000 590 T 1920 580 V 700 H 0 Z" fill="#7f9c6c" />
      <rect x={0} y={660} width={1920} height={420} fill="#a3825a" />
      {Array.from({length: 12}).map((_, i) => (
        <path key={i} d={`M 0 ${690 + i * 32} Q 960 ${680 + i * 34} 1920 ${690 + i * 32}`} stroke="#94744f" strokeWidth={3} fill="none" />
      ))}
        </>
      )}
      {/* the ditch */}
      <path d="M 180 860 Q 960 800 1740 860 L 1740 940 Q 960 880 180 940 Z" fill="#5e4428" />
      <Character who="farmer" x={760} y={860} s={1.05} pose="hoe" expr={f > hit ? 'shock' : 'neutral'} f={f} />
      <Character who="farmer2" x={1180} y={860} s={1.0} pose="hoe" expr={f > hit ? 'shock' : 'neutral'} f={f + 20} flip />
      <Character who="farmer" x={1480} y={860} s={0.9} pose={f > hit ? 'point' : 'stand'} expr={f > hit ? 'shock' : 'neutral'} f={f + 40} flip />
      {/* bronze rim */}
      <g opacity={reveal}>
        <path d="M 900 905 Q 980 860 1060 905" stroke={C.bronze} strokeWidth={20} fill="none" strokeLinecap="round" />
        {[0, 1, 2, 3].map((i) => (
          <path key={i} d={`M ${980 + Math.cos(i * 1.6) * 90} ${870 + Math.sin(i * 1.6) * 50} l 10 -22 l 10 22 l -10 22 Z`} fill={C.gold} opacity={0.5 + 0.5 * Math.sin(f / 3 + i)} />
        ))}
      </g>
      {f > hit && (
        <g transform={`translate(960 640) scale(${bang}) rotate(-8)`}>
          <T x={0} y={0} size={150} fill={C.vermilion}>当！</T>
        </g>
      )}
      <rect width={1920} height={1080} fill="#fff" opacity={flash} />
    </Svg>
  );
};

// ---------------- gui: the Li gui and its 32-character inscription ----------------
export const Gui: React.FC<SceneProps> = ({f, dur, params}) => {
  const fps = FPS;
  const enter = params.highlight ? 1 : spring({frame: f, fps, config: {damping: 14}});
  const count = params.highlight ? params.count : Math.min(params.count, Math.floor(prog(f, dur * 0.2, dur * 0.75, (x) => x) * params.count));
  const hi = params.highlight ? prog(f, 0, dur * 0.25) : 0;
  const glyph = (i: number) => {
    // ancient layout: vertical columns, read top-down, right-to-left
    const col = Math.floor(i / 8), row = i % 8;
    return [1560 - col * 80, 250 + row * 72];
  };
  const named: Record<number, string> = {4: '甲', 5: '子', 6: '朝'};
  return (
    <Svg bg="#080c18">
      <defs>
        <radialGradient id="guiSpot">
          <stop offset="0" stopColor="#25324a" />
          <stop offset="1" stopColor="#080c18" />
        </radialGradient>
      </defs>
      <ellipse cx={680} cy={560} rx={620} ry={480} fill="url(#guiSpot)" />
      <g transform={`translate(680 600) scale(${enter})`}>
        <ellipse cx={0} cy={250} rx={300} ry={30} fill="#000" opacity={0.4} />
        {/* square pedestal */}
        <rect x={-190} y={80} width={380} height={160} rx={6} fill={C.jade} />
        <path d="M -150 120 h 300 M -150 160 h 300 M -150 200 h 300" stroke="#356c5e" strokeWidth={8} />
        {/* bowl */}
        <path d="M -260 -170 L 260 -170 Q 250 40 140 80 L -140 80 Q -250 40 -260 -170 Z" fill={C.bronze} />
        <rect x={-270} y={-190} width={540} height={30} rx={8} fill="#c48b48" />
        <path d="M -200 -110 h 400" stroke={C.bronzeDark} strokeWidth={10} />
        <g stroke={C.bronzeDark} strokeWidth={8} fill="none">
          <path d="M -150 -60 q 60 -50 120 0 q -60 50 -120 0 Z" />
          <path d="M 30 -60 q 60 -50 120 0 q -60 50 -120 0 Z" />
        </g>
        {/* handles */}
        <path d="M -255 -140 q -110 20 -90 120 q 10 40 70 30" stroke={C.bronze} strokeWidth={34} fill="none" strokeLinecap="round" />
        <path d="M 255 -140 q 110 20 90 120 q -10 40 -70 30" stroke={C.bronze} strokeWidth={34} fill="none" strokeLinecap="round" />
      </g>
      {/* inscription panel */}
      <rect x={1270} y={200} width={360} height={610} rx={4} fill="rgba(11,16,32,.75)" stroke={C.hair} strokeWidth={2} />
      <T x={1450} y={170} size={34} fill={C.paperDark} weight={400}>铭文（示意）</T>
      {Array.from({length: params.count}).map((_, i) => {
        const [x, y] = glyph(i);
        const lit = i < count;
        const isNamed = named[i] !== undefined;
        if (isNamed && (count > i || params.highlight)) {
          return (
            <g key={i}>
              <rect x={x - 32} y={y - 30} width={64} height={60} rx={8} fill={C.gold} opacity={0.25 + 0.75 * hi} />
              <T x={x} y={y + 2} size={46} fill={hi > 0 ? C.ink : C.gold}>{named[i]}</T>
            </g>
          );
        }
        return (
          <g key={i} opacity={lit ? (params.highlight ? 0.35 : 1) : 0.15}>
            <rect x={x - 22} y={y - 22} width={44} height={44} rx={6} fill="none" stroke={C.gold} strokeWidth={3} />
            <path d={`M ${x - 12} ${y - 8} h 24 M ${x} ${y - 14} v 28 M ${x - 10} ${y + 10} h 20`} stroke={C.gold} strokeWidth={4} strokeLinecap="round" />
          </g>
        );
      })}
      {!params.highlight && <T x={1450} y={850} size={56} fill={C.gold}>{count} / {params.count}</T>}
    </Svg>
  );
};

// ---------------- battle: Muye, the front row turns around ----------------
export const Battle: React.FC<SceneProps> = ({f, dur, params}) => {
  const fps = FPS;
  const turnF = dur * (params.turnAt ?? 0.55);
  const turn = prog(f, turnF, turnF + 14);
  const bubble = spring({frame: f - turnF - 18, fps, config: {damping: 12}});
  const rows = [
    {y: 640, s: 0.6},
    {y: 760, s: 0.75},
    {y: 900, s: 0.92},
  ];
  const spear = (x: number, y: number, s: number, dir: number, key: string) => (
    <line key={key} x1={x} y1={y - 170 * s} x2={x + dir * 150 * s} y2={y - 260 * s} stroke="#8a8f99" strokeWidth={6 * s} strokeLinecap="round" />
  );
  return (
    <Svg>
      <defs>
        <linearGradient id="dawn" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a2340" />
          <stop offset="0.55" stopColor="#b8644a" />
          <stop offset="1" stopColor="#e6b27a" />
        </linearGradient>
      </defs>
      {params.bg ? (
        <image href={staticFile(params.bg)} x={0} y={0} width={1920} height={1080} preserveAspectRatio="xMidYMid slice" />
      ) : (
        <>
          <rect width={1920} height={1080} fill="url(#dawn)" />
          <circle cx={960} cy={560} r={120} fill="#ffd9a0" opacity={0.8} />
          <rect x={0} y={560} width={1920} height={520} fill="#4a3a36" />
        </>
      )}
      <T x={960} y={120} size={64} fill={C.white} opacity={0.9}>甲子日 · 清晨 · 牧野</T>
      {rows.map((r, ri) => (
        <g key={ri}>
          {/* Zhou on the left */}
          {Array.from({length: 4}).map((_, i) => {
            const x = 120 + i * 150 * r.s + ri * 40;
            return (
              <g key={'z' + i}>
                {spear(x, r.y, r.s, 1, 'zs' + i)}
                <Character who="soldierZhou" x={x} y={r.y} s={r.s} pose="hold" expr="angry" f={f + i * 7} />
              </g>
            );
          })}
          {/* Shang on the right: 8 per row; the column nearest Zhou is the front */}
          {Array.from({length: 8}).map((_, i) => {
            const x = 900 + i * 130 * r.s + ri * 60;
            const front = i === 0 || i === 1;
            const dir = front ? lerp(-1, 1, turn) : -1;
            return (
              <g key={'s' + i}>
                {spear(x, r.y, r.s, dir, 'ss' + i)}
                <Character who="soldierShang" x={x} y={r.y} s={r.s} pose="hold" flip={front && turn > 0.5}
                  expr={front ? (turn > 0.5 ? 'smug' : 'sweat') : turn > 0.5 ? 'shock' : 'angry'} f={f + i * 5} />
              </g>
            );
          })}
        </g>
      ))}
      {bubble > 0.01 && (
        <g transform={`translate(1060 470) scale(${bubble})`}>
          <rect x={-250} y={-70} width={500} height={110} rx={30} fill={C.white} />
          <path d="M -40 38 L -80 110 L 20 38 Z" fill={C.white} />
          <T x={0} y={-14} size={46} fill={C.ink}>打工而已，不卖命</T>
        </g>
      )}
    </Svg>
  );
};

import {LayersScene} from "./motion/layers";
import {EndCard} from "./endcard";
import {WhiteboardScene} from "./motion/whiteboard";
import {PixelScene} from "./motion/pixel";
import {Chip3d} from "./three/Chip3d";
import {CodeScene} from "./code";
import {IotScene} from "./iot";
import {NightMap} from "./nightmap";
import {ActorScene} from "./actor";
import {ArmyScene} from './three/Army';
export const SCENES: Record<string, React.FC<SceneProps>> = {
  layers: LayersScene,   // 分层动画（B 模式底座）
  whiteboard: WhiteboardScene, // 白板图解（B9）
  pixel: PixelScene,     // 像素剧场（B7）
  well3d: SlipWell,
  battle3d: MuyeBattle,
  stickbattle3d: MuyeStick,   // 牧野之战 · 火柴人版（同一战场、同一套镜头飞行，士兵是 Q 版纸片人）
  palace3d: WangduNight,
  weishui3d: Weishui,
  hall3d: Zongmiao,
  mengjin3d: Mengjin,
  ligui3d: Ligui,
  shapan3d: Shapan,
  lutai3d: Lutai,
  shouyang3d: Shouyang,
  jinteng3d: Jinteng,
  luoyi3d: Luoyi,
  liyue3d: Liyue,
  fenghuo3d: Fenghuo,
  jinyang3d: JinyangField,   // 晋阳战场：围城、引水灌城、掘堤反灌、韩魏夹击（从高处看全局）
  floodcity3d: FloodCity,   // 大水里的城：晋阳 / 大梁共用（水位、天色、旗号、城墙塌）
  timeline: Timeline,
  chat: Chat,
  zongfa: Zongfa,
  stage: Stage,
  eyes: Eyes,
  map: MapScene,
  geo: GeoMap,
  hexmap: HexMapScene,
  nightmap: NightMap,   // 夜景地图：现代世界夜景、航线、空袭（时事；横竖屏）
  actor: ActorScene,     // 会演戏的小人：真人动作（动作库）、脚踩实、负重变形
  army3d: ArmyScene,     // 军阵：几百个有四肢的士兵，操练、变阵、八卦阵
  set: SetScene,
  counter: Counter,
  box: Box,
  slips: Slips,
  dig: Dig,
  gui: Gui,
  battle: Battle,
  stick: StickScene,
  endcard: EndCard,
  chip3d: Chip3d,     // 科技：芯片模块（掀罩、看进芯片、电波、睡眠、电池、芯片山）
  code: CodeScene,    // 科技：代码编辑器逐字敲 + 串口窗口出结果
  iot: IotScene,      // 科技：设备连线图，数据光点沿线跑，手机弹消息   // 结束卡：大字「结束」+ 封面缩略图
};

/** 火柴人版 3D 场景（2026-12-09）：每个 xxx3d 都有一个 stickxxx3d，同一个场景，人物画成 Q 版火柴人纸片（kit StickCtx）。
 *  牧野另有专门的 stickbattle3d（MuyeStick），不在这里生成。 */
const asStick = (C: React.FC<SceneProps>): React.FC<SceneProps> => (p) => (
  <AbsoluteFill style={{filter: 'brightness(1.22) saturate(1.12)'}}>{/* 火柴人 is bright and flat: lift the dark 3D palettes */}
    <StickCtx.Provider value={true}>
      <C {...p} />
    </StickCtx.Provider>
  </AbsoluteFill>
);
for (const k of Object.keys(SCENES))
  if (k.endsWith('3d') && !k.startsWith('stick') && !SCENES['stick' + k]) SCENES['stick' + k] = asStick(SCENES[k]);

/** 光照预设 (2026-12-25): params.light / lightBox / lightDir of any 3D shot reach kit's ThreeCanvas (three/kit.tsx LIGHTS). */
const withLight = (C: React.FC<SceneProps>): React.FC<SceneProps> => (p) => (
  <LightCtx.Provider value={{light: p.params?.light, box: p.params?.lightBox, dir: p.params?.lightDir,
    walk: p.params?.walk, plan: p.params?.plan, planScale: p.params?.planScale, t: Math.min(1, Math.max(0, p.f / Math.max(1, p.dur - 1)))}}>
    <C {...p} />
  </LightCtx.Provider>
);
for (const k of Object.keys(SCENES)) if (k.endsWith('3d')) SCENES[k] = withLight(SCENES[k]);

