import React from 'react';
import {tone} from './wardrobe';

/**
 * Places for the acting figure (2026-12-29): layers from far to near that slide past each other when the camera moves.
 * The list comes from library/places.toml (params._place, put there by pipeline/cards.py). A figure is about 370 px tall.
 */
export type Layer = {kind: string; depth: number; x?: number[]; every?: number; s?: number};
export type Place = {zh?: string; sky?: string; indoor?: boolean; wall?: string[]; ground: string[]; layers: Layer[]; three?: string[]; sky3?: string};
const INK = '#1d1a22';
const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const st = {stroke: INK, strokeWidth: 5, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const};
const cloth = (x: number, y: number, w: number, h: number, f: number, i: number, c: string) => {
  const a = Math.sin(f * 0.09 + i) * 9, b = Math.sin(f * 0.09 + i + 1.6) * 12;
  return <path d={`M${x},${y} Q${x + w * 0.5},${y + a} ${x + w},${y + b * 0.5} L${x + w - 6 + b * 0.4},${y + h + b} Q${x + w * 0.5},${y + h + a} ${x},${y + h}Z`} fill={c} {...st} />;
};

const KINDS: Record<string, (i: number, f: number, flag: string) => React.ReactNode> = {
  tents: (i) => { const w = 170 + rnd(i) * 30, h = 210 + rnd(i + 5) * 30, c = ['#c9b08c', '#bda17c', '#d3bd9a'][Math.abs(i) % 3];
    return <g><path d={`M0,${-h} L${-w},0 L${w},0Z`} fill={c} {...st} /><path d={`M0,${-h} L${w * 0.35},0 L${w},0Z`} fill={tone(c, 0.82)} /><path d={`M0,${-h * 0.8} Q-14,-60 -46,0 L34,0 Q16,-70 0,${-h * 0.8}Z`} fill="#3a2a28" {...st} strokeWidth={4} />
      <path d={`M0,${-h} L${-w},0 L${w},0Z`} fill="none" {...st} /><path d={`M0,${-h + 6} L0,${-h - 34}`} {...st} strokeWidth={7} /><path d={`M${-w * 0.55},${-h * 0.42} L${-w - 60},0 M${w * 0.55},${-h * 0.42} L${w + 60},0`} stroke={INK} strokeWidth={3} /></g>; },
  palisade: () => <g>{Array.from({length: 38}, (_, j) => { const x = -760 + j * 40, h = 150 + rnd(j * 3.1) * 26; return <path key={j} d={`M${x},0 L${x},${-h} L${x + 17},${-h - 26} L${x + 34},${-h} L${x + 34},0Z`} fill={j % 3 ? '#6a4a34' : '#5b3e2c'} {...st} strokeWidth={4} />; })}<path d="M-770,-108 L770,-108 M-770,-46 L770,-46" stroke={INK} strokeWidth={17} /><path d="M-770,-108 L770,-108 M-770,-46 L770,-46" stroke="#7c5a3e" strokeWidth={9} /></g>,
  tower: () => <g><path d="M-70,0 L-46,-330 M70,0 L46,-330 M-62,-110 L54,-220 M62,-110 L-54,-220 M-64,-90 L64,-90 M-54,-210 L54,-210" stroke={INK} strokeWidth={17} strokeLinecap="round" /><path d="M-70,0 L-46,-330 M70,0 L46,-330 M-62,-110 L54,-220 M62,-110 L-54,-220 M-64,-90 L64,-90 M-54,-210 L54,-210" stroke="#7a573b" strokeWidth={9} strokeLinecap="round" />
    <path d="M-86,-330 L86,-330 L86,-386 L-86,-386Z" fill="#6a4a34" {...st} /><path d="M-66,-386 L-66,-450 M66,-386 L66,-450" {...st} strokeWidth={9} /><path d="M-112,-446 L0,-520 L112,-446Z" fill="#8d6c4a" {...st} /></g>,
  banners: (i, f, flag) => <g><path d="M0,0 L0,-440" stroke={INK} strokeWidth={14} strokeLinecap="round" /><path d="M0,0 L0,-440" stroke="#7a573b" strokeWidth={7} strokeLinecap="round" />{cloth(5, -430, 104, 190, f, i * 2.1, i % 2 ? tone(flag, 0.8) : flag)}<path d={`M22,-392 L88,${-392 + Math.sin(f * 0.09 + i * 2.1) * 6} M22,-280 L88,${-280 + Math.sin(f * 0.09 + i * 2.1) * 9}`} stroke="#e6c27a" strokeWidth={6} opacity={0.8} /></g>,
  rack: () => <g>{[-60, -20, 20, 60].map((x, j) => <g key={x}><path d={`M${x},0 L${x + 8},${-300 - j * 9}`} stroke={INK} strokeWidth={13} strokeLinecap="round" /><path d={`M${x},0 L${x + 8},${-300 - j * 9}`} stroke="#8a5a30" strokeWidth={6} strokeLinecap="round" /><path d={`M${x - 2},${-300 - j * 9} l10,-44 l10,44Z`} fill="#cfd4da" {...st} strokeWidth={4} /></g>)}
    <path d="M-92,0 L-84,-150 M92,0 L84,-150 M-100,-140 L100,-140 M-98,-52 L98,-52" stroke={INK} strokeWidth={19} strokeLinecap="round" /><path d="M-92,0 L-84,-150 M92,0 L84,-150 M-100,-140 L100,-140 M-98,-52 L98,-52" stroke="#6a4a34" strokeWidth={10} strokeLinecap="round" /></g>,
  drum: () => <g><path d="M-74,0 L-52,-150 M74,0 L52,-150 M-72,-40 L72,-40" stroke={INK} strokeWidth={19} strokeLinecap="round" /><path d="M-74,0 L-52,-150 M74,0 L52,-150 M-72,-40 L72,-40" stroke="#6a4a34" strokeWidth={10} strokeLinecap="round" />
    <ellipse cx={0} cy={-190} rx={92} ry={96} fill="#8e2f28" {...st} /><ellipse cx={-10} cy={-190} rx={74} ry={82} fill="#ead9b8" {...st} />{Array.from({length: 14}, (_, j) => { const a = (j / 14) * Math.PI * 2; return <circle key={j} cx={-10 + Math.cos(a) * 66} cy={-190 + Math.sin(a) * 74} r={3.6} fill="#5b3e2c" />; })}</g>,
  brazier: (i, f) => <g>{[0, 1, 2].map((j) => { const h = 90 + 26 * Math.sin(f * 0.31 + j * 2 + i) + 14 * Math.sin(f * 0.53 + j); return <path key={j} d={`M${-34 + j * 26 - 18},-176 Q${-40 + j * 26},${-176 - h * 0.6} ${-34 + j * 26 + Math.sin(f * 0.2 + j) * 9},${-176 - h} Q${-10 + j * 26},${-176 - h * 0.5} ${-34 + j * 26 + 22},-176Z`} fill={['#ff8a3a', '#ffd070', '#ff6a2a'][j]} />; })}
    <path d="M-62,-178 L62,-178 L40,-122 L-40,-122Z" fill="#3b3034" {...st} /><path d="M-26,-122 L-58,0 M26,-122 L58,0 M0,-122 L0,-8" {...st} strokeWidth={10} /></g>,
  pillars: () => <g><rect x={-46} y={-1200} width={92} height={1190} fill="#7d2f28" {...st} /><rect x={-34} y={-1200} width={18} height={1190} fill="#9c443a" /><path d="M-66,0 L66,0 L54,-36 L-54,-36Z" fill="#8c8078" {...st} /></g>,
  curtain: (i) => <g>{[-1, 1].map((d) => <path key={d} d={`M${d * 350},-1200 L${d * 40},-1200 Q${d * 90},-760 ${d * 268},-560 Q${d * 300},-300 ${d * 290},0 L${d * 350},0Z`} fill={i % 2 ? '#7a3a34' : '#6d322f'} {...st} />)}{[-1, 1].map((d) => <path key={'t' + d} d={`M${d * 250},-575 L${d * 340},-545`} stroke="#c79a3e" strokeWidth={13} strokeLinecap="round" />)}</g>,
  screen: () => <g><rect x={-250} y={-470} width={500} height={450} fill="#2c2530" {...st} strokeWidth={8} /><rect x={-226} y={-446} width={452} height={402} fill="#b98a46" {...st} />{[-150, 0, 150].map((x) => <path key={x} d={`M${x - 56},-110 q-20,-120 56,-120 q66,0 52,66 q-12,48 -58,32 q-30,-14 -8,-40 M${x - 40},-300 q40,-70 88,0 q-44,50 -88,0Z`} fill="none" stroke="#5b2a26" strokeWidth={9} strokeLinecap="round" />)}<path d="M-190,0 L-190,-24 M190,0 L190,-24" {...st} strokeWidth={18} /></g>,
  dais: () => <g><path d="M-380,0 L-330,-34 L330,-34 L380,0Z" fill="#8c5a40" {...st} /><rect x={-120} y={-118} width={240} height={24} rx={5} fill="#3a2226" {...st} /><path d="M-96,-94 L-104,-36 M96,-94 L104,-36" {...st} strokeWidth={13} /></g>,
  lamps: (i, f) => <g><path d="M0,0 L0,-230" stroke={INK} strokeWidth={17} /><path d="M0,0 L0,-230" stroke="#b08a48" strokeWidth={8} /><path d="M-44,0 L44,0 L26,-20 L-26,-20Z M-40,-226 L40,-226 L26,-250 L-26,-250Z" fill="#b08a48" {...st} /><circle cx={0} cy={-280} r={90} fill="#ffcf80" opacity={0.16 + 0.03 * Math.sin(f * 0.2 + i)} /><path d={`M-12,-250 Q-15,-276 ${Math.sin(f * 0.21 + i) * 4},${-300 - 7 * Math.sin(f * 0.33 + i)} Q15,-274 12,-250Z`} fill="#ffd27a" {...st} strokeWidth={3} /></g>,
};

/** One layer. cx, cy: what the camera looks at; z: its zoom; line: where the ground is on the screen (px); W: width. */
export const PlaceLayer: React.FC<{L: Layer; cx: number; z: number; line: number; W: number; f: number; flag: string; haze?: string}> = ({L, cx, z, line, W, f, flag, haze}) => {
  const k = L.depth, u = W / 1920, zk = (k < 1 ? u * (0.55 + 0.45 * k) + (z - u) * k : z * (0.75 + 0.25 * k)) * (L.s ?? 1);
  const y = line + (k < 1 ? -(1 - k) * 92 * (z / u) * u * 0.8 : (k - 1) * 330 * u * Math.max(1, z / u * 0.8));
  const px = (wx: number) => W / 2 + (wx - cx * k) * (k < 1 ? u * (0.55 + 0.45 * k) + (z - u) * k : z * k), step = k < 1 ? u * (0.55 + 0.45 * k) + (z - u) * k : z * k;
  let xs = L.x ?? [];
  if (L.every) { const a = Math.floor((cx * k - W / 2 / step - 800) / L.every), b = Math.ceil((cx * k + W / 2 / step + 800) / L.every); xs = Array.from({length: Math.min(60, b - a + 1)}, (_, i) => (a + i) * L.every!); }
  const draw = KINDS[L.kind];
  if (!draw) throw new Error(`places: no kind "${L.kind}" (have: ${Object.keys(KINDS).join(', ')})`);
  return <g style={k > 1 ? {filter: 'blur(5px)'} : undefined}>{xs.map((x, i) => <g key={x} transform={`translate(${px(x).toFixed(1)},${y.toFixed(1)}) scale(${zk.toFixed(4)})`}>{draw(L.every ? Math.round(x / L.every) : i, f, flag)}</g>)}
    {haze && k < 1 && <rect width={W} height={y + 4} fill={haze} opacity={(1 - k) * 0.5} />}</g>;
};
