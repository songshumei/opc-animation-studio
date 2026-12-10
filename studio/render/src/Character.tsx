import React from 'react';
import {C} from './theme';

export type Expr = 'neutral' | 'shock' | 'smug' | 'sad' | 'angry' | 'side' | 'sweat' | 'cry';
export type Pose = 'stand' | 'kneel' | 'point' | 'finger' | 'hoe' | 'hold' | 'arms_up';

type Look = {robe: string; trim: string; hat: 'guan' | 'crown' | 'helmet' | 'cap' | 'bun' | 'none'; beard?: boolean; h?: number; hair?: string};

export const CAST: Record<string, Look> = {
  zhougong: {robe: C.zhou, trim: C.paper, hat: 'guan', beard: true},
  wuwang: {robe: '#c2532f', trim: C.gold, hat: 'crown', beard: true},
  guanshu: {robe: '#7b7287', trim: '#cfc6d8', hat: 'guan', beard: true, h: 1.04},
  chengwang: {robe: C.shang, trim: C.paper, hat: 'crown', h: 0.72},
  prisoner: {robe: '#6a6372', trim: '#9a92a6', hat: 'bun'},
  guard: {robe: '#3b3445', trim: '#5c5368', hat: 'helmet'},
  farmer: {robe: '#4f6f96', trim: '#8fb0d6', hat: 'cap'},
  farmer2: {robe: '#3f7a5c', trim: '#9cd0b2', hat: 'cap'},
  soldierZhou: {robe: '#c65d2a', trim: '#f2a66b', hat: 'helmet'},
  soldierShang: {robe: '#a8862f', trim: '#e0c47a', hat: 'helmet'},
  scribe: {robe: '#55606e', trim: '#b9c2cc', hat: 'guan'},
};

type Props = {
  who: string;
  x: number;
  y: number;
  s?: number;
  expr?: Expr;
  pose?: Pose;
  back?: boolean;
  f?: number; // frame, for blink / breathing / hoe swing
  flip?: boolean;
  look?: number; // pupil offset -1..1
  shade?: number; // 0..1 darken toward silhouette
};

const mix = (hex: string, to: string, k: number) => {
  if (!k) return hex;
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex), b = p(to);
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, '0')).join('');
};

export const Character: React.FC<Props> = ({who, x, y, s = 1, expr = 'neutral', pose = 'stand', back = false, f = 0, flip = false, look = 0, shade = 0}) => {
  const L = CAST[who] ?? CAST.guard;
  const sc = s * (L.h ?? 1);
  const robe = mix(L.robe, '#0b0910', shade);
  const trim = mix(L.trim, '#0b0910', shade);
  const skin = mix(C.skin, '#0b0910', shade);
  const dark = mix('#2a2230', '#0b0910', shade);
  const kneel = pose === 'kneel';
  const breathe = 1 + 0.012 * Math.sin(f / 9);
  const blink = f % 97 < 4 ? 0.15 : 1;
  const top = kneel ? -150 : -215; // shoulder line
  const headY = kneel ? -200 : -268;

  // hands: [left, right] in local coords
  const swing = Math.sin(f / 5);
  const hands: Record<Pose, [number, number, number, number]> = {
    stand: [-62, top + 105, 62, top + 105],
    kneel: [-40, top + 90, 40, top + 90],
    point: [-62, top + 105, 150, top - 10],
    finger: [-62, top + 105, 78, top - 120],
    hoe: [-30, top + 40 + swing * 30, 35, top + 60 + swing * 30],
    hold: [-28, top + 70, 28, top + 70],
    arms_up: [-95, top - 110, 95, top - 110],
  };
  const [lx, ly, rx, ry] = hands[pose];
  const robePath = kneel
    ? `M -48 ${top} Q 0 ${top - 12} 48 ${top} L 66 -8 Q 0 6 -78 -8 Z`
    : `M -46 ${top} Q 0 ${top - 14} 46 ${top} L 84 -6 Q 0 8 -84 -6 Z`;

  const eyeY = headY - 4;
  const face = () => {
    const eyes = () => {
      if (expr === 'shock') {
        return [-17, 17].map((ex) => (
          <g key={ex}>
            <ellipse cx={ex} cy={eyeY} rx={11} ry={13 * blink} fill={C.white} />
            <circle cx={ex + look * 3} cy={eyeY} r={3.5} fill={C.ink} />
          </g>
        ));
      }
      if (expr === 'side' || expr === 'smug') {
        return [-17, 17].map((ex) => (
          <g key={ex}>
            <ellipse cx={ex} cy={eyeY} rx={10} ry={8 * blink} fill={C.white} />
            <circle cx={ex + (expr === 'side' ? 5 : 2)} cy={eyeY + 1} r={4.5} fill={C.ink} />
            <rect x={ex - 11} y={eyeY - 9} width={22} height={6} fill={skin} />
          </g>
        ));
      }
      return [-17, 17].map((ex) => <ellipse key={ex} cx={ex + look * 3} cy={eyeY} rx={6} ry={8 * blink} fill={C.ink} />);
    };
    const brows: Record<Expr, string> = {
      neutral: 'M -26 -16 L -10 -17 M 10 -17 L 26 -16',
      shock: 'M -28 -24 L -9 -27 M 9 -27 L 28 -24',
      smug: 'M -26 -14 L -10 -17 M 10 -19 L 26 -21',
      sad: 'M -26 -14 L -10 -20 M 10 -20 L 26 -14',
      angry: 'M -26 -21 L -9 -13 M 9 -13 L 26 -21',
      side: 'M -26 -15 L -10 -15 M 10 -15 L 26 -15',
      sweat: 'M -26 -14 L -10 -20 M 10 -20 L 26 -14',
      cry: 'M -26 -13 L -10 -21 M 10 -21 L 26 -13',
    };
    const mouth: Record<Expr, React.ReactNode> = {
      neutral: <path d="M -9 22 Q 0 26 9 22" stroke={C.ink} strokeWidth={3} fill="none" strokeLinecap="round" />,
      shock: <ellipse cx={0} cy={24} rx={7} ry={9} fill={C.ink} />,
      smug: <path d="M -8 22 Q 4 26 12 18" stroke={C.ink} strokeWidth={3} fill="none" strokeLinecap="round" />,
      sad: <path d="M -9 26 Q 0 20 9 26" stroke={C.ink} strokeWidth={3} fill="none" strokeLinecap="round" />,
      angry: <path d="M -10 25 L 10 25" stroke={C.ink} strokeWidth={3.5} strokeLinecap="round" />,
      side: <path d="M -8 23 L 8 23" stroke={C.ink} strokeWidth={3} strokeLinecap="round" />,
      sweat: <path d="M -9 24 Q -4 21 0 24 Q 4 27 9 24" stroke={C.ink} strokeWidth={3} fill="none" strokeLinecap="round" />,
      cry: <path d="M -10 27 Q 0 18 10 27" stroke={C.ink} strokeWidth={3} fill="none" strokeLinecap="round" />,
    };
    return (
      <g>
        {eyes()}
        <path d={brows[expr]} transform={`translate(0 ${eyeY})`} stroke={dark} strokeWidth={4} strokeLinecap="round" fill="none" />
        <g transform={`translate(0 ${headY})`}>{mouth[expr]}</g>
        {L.beard && <path d={`M -14 ${headY + 34} Q 0 ${headY + 58} 14 ${headY + 34} Z`} fill={dark} />}
        {expr === 'sweat' && <path d={`M 40 ${headY - 20} q 6 12 0 16 q -6 -4 0 -16`} fill="#8fd3ff" />}
        {expr === 'cry' && (
          <>
            <rect x={-21} y={eyeY + 6} width={5} height={30 + (f % 30)} rx={2} fill="#8fd3ff" />
            <rect x={15} y={eyeY + 6} width={5} height={30 + ((f + 12) % 30)} rx={2} fill="#8fd3ff" />
          </>
        )}
      </g>
    );
  };

  const hat = () => {
    switch (L.hat) {
      case 'guan':
        return (
          <g>
            <rect x={-22} y={headY - 70} width={44} height={30} rx={5} fill={dark} />
            <rect x={-40} y={headY - 58} width={80} height={6} rx={3} fill={trim} />
          </g>
        );
      case 'crown':
        return <path d={`M -32 ${headY - 40} L -32 ${headY - 70} L -16 ${headY - 55} L 0 ${headY - 78} L 16 ${headY - 55} L 32 ${headY - 70} L 32 ${headY - 40} Z`} fill={mix(C.gold, '#0b0910', shade)} />;
      case 'helmet':
        return (
          <g>
            <path d={`M -50 ${headY - 6} Q 0 ${headY - 86} 50 ${headY - 6} Z`} fill={trim} />
            <rect x={-4} y={headY - 92} width={8} height={26} fill={mix(C.vermilion, '#0b0910', shade)} />
          </g>
        );
      case 'cap':
        return (
          <g>
            <path d={`M -48 ${headY - 18} Q 0 ${headY - 76} 48 ${headY - 18} Z`} fill={trim} />
            <rect x={-6} y={headY - 22} width={64} height={8} rx={4} fill={trim} />
          </g>
        );
      case 'bun':
        return <circle cx={0} cy={headY - 50} r={16} fill={dark} />;
      default:
        return null;
    }
  };

  return (
    <g transform={`translate(${x} ${y}) scale(${(flip ? -1 : 1) * sc} ${sc * breathe})`}>
      <ellipse cx={0} cy={2} rx={kneel ? 80 : 70} ry={10} fill="#000" opacity={0.25} />
      {/* arms behind body */}
      <path d={`M -40 ${top + 12} L ${lx} ${ly}`} stroke={robe} strokeWidth={26} strokeLinecap="round" />
      <path d={`M 40 ${top + 12} L ${rx} ${ry}`} stroke={robe} strokeWidth={26} strokeLinecap="round" />
      <path d={robePath} fill={robe} />
      <path d={`M -16 ${top - 6} L 0 ${top + 34} L 16 ${top - 6}`} stroke={trim} strokeWidth={7} fill="none" />
      <rect x={-48} y={kneel ? top + 62 : top + 88} width={96} height={11} rx={4} fill={trim} />
      <circle cx={lx} cy={ly} r={12} fill={skin} />
      <circle cx={rx} cy={ry} r={12} fill={skin} />
      {pose === 'finger' && <rect x={rx - 3} y={ry - 34} width={7} height={26} rx={3} fill={skin} />}
      {pose === 'hoe' && <path d={`M ${lx - 30} ${ly - 50} L ${rx + 40} ${ry + 70} l 30 -6`} stroke="#6b4a2a" strokeWidth={8} fill="none" strokeLinecap="round" />}
      <circle cx={0} cy={headY} r={48} fill={back ? dark : skin} />
      {!back && face()}
      {hat()}
    </g>
  );
};
