import React from 'react';
import {Costume, Hat, Look, tone} from './wardrobe';

/**
 * The comic big-head figure (stick.tsx, figure = "cover") dressed from the same data as the acting figure and the 3D army:
 * library/costumes.toml and the character card, filled in by pipeline/cards.py. Only the clothes, the hat and what never
 * changes in a face are drawn here; poses, bounce and expressions stay the comic figure's own.
 * Units: body = hips at hipY, shoulders at shY (up = minus); head = a circle of radius 42 facing right.
 */
const INK = '#2b2b33';
type Pt = [number, number];
type Tones = {base: string; shade: string; light: string};
const ln = (d: string, col: string, w: number, key?: React.Key) => <path key={key} d={d} stroke={col} strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
const edged = (d: string, col: string, w: number, key?: React.Key) => <g key={key}>{ln(d, INK, w + 6)}{ln(d, col, w)}</g>;
const sm = (t: number) => Math.max(0, Math.min(1, t));

export const DressedBody: React.FC<{c: Costume; T: Tones; shY: number; hipY: number; hs: number; wide?: number}> = ({c, T, shY, hipY, hs, wide = 1}) => {
  const id = 'cb' + React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const hem = hipY + 8 + 46 * c.len, H = 41 + 25 * c.flare, mid = (shY + hipY) / 2, sway = hs * sm(c.len * 1.6), wave = 9 * sm(c.len * 1.5), kind = c.collar ?? 'cross';
  const robe = `M-30,${shY - 6} C-46,${shY + 2} -42,${mid} -40,${hipY - 14} C${-43 + sway * 0.5},${hipY} ${-H - 1 + sway},${hem - 8} ${-H + sway},${hem}`
    + ` Q${-H * 0.7 + sway},${hem + wave} ${-H * 0.36 + sway},${hem + 2} Q${sway},${hem + wave + 2} ${H * 0.36 + sway},${hem + 2} Q${H * 0.7 + sway},${hem + wave} ${H + sway},${hem}`
    + ` C${H + 1 + sway},${hem - 8} ${43 + sway * 0.5},${hipY} 40,${hipY - 14} C42,${mid} 46,${shY + 2} 30,${shY - 6} Q0,${shY - 16} -30,${shY - 6}z`;
  const a = c.armor, y0 = shY + 13, dark = tone(c.robe, 0.62);
  const rows: React.ReactNode[] = [];
  if (a) {
    const sc = a.kind === 'scale', w = sc ? 13 : 16, h = sc ? 11 : 14;
    for (let y = y0 + 4, r = 0; y < hipY - 12; y += h, r++) for (let x = -48 + (sc && r % 2 ? w / 2 : 0); x < 48; x += w)
      rows.push(sc ? <path key={`${r}_${x}`} d={`M${x},${y} q${w / 2},${h * 1.3} ${w},0`} stroke={tone(a.color, 1.4)} strokeWidth={2.2} fill="none" />
        : <g key={`${r}_${x}`}><rect x={x} y={y} width={w} height={h} fill={r % 2 ? tone(a.color, 1.12) : 'none'} stroke={tone(a.color, 0.55)} strokeWidth={2} /><circle cx={x + w / 2} cy={y + 4.5} r={1.7} fill={a.edge} /></g>);
  }
  const tas = a?.skirt ? hipY + 3 + 26 * a.skirt : 0;   // short: the coat's own colour is what keeps this figure cheerful
  return <g transform={`scale(${wide},1)`}>
    <defs><clipPath id={id}><path d={robe} /></clipPath></defs>
    <path d={robe} fill={T.base} />
    <g clipPath={`url(#${id})`}>
      <path d={`M-70,${shY - 30} L-14,${shY - 30} Q-30,${mid} ${-6 + sway},${hem + 20} L-70,${hem + 20}z`} fill={T.shade} />
      {ln(`M30,${shY} Q38,${mid} ${44 + sway},${hem}`, T.light, 7)}
      {c.len > 0.3 && [-0.45, 0.62].map((u) => ln(`M${u * 34},${hipY + 6} Q${u * H * 0.8 + sway * 0.6},${hem - 14} ${u * H + sway},${hem}`, T.shade, 3.4, u))}
      {/* how the coat closes */}
      {kind === 'cross' && <g><path d={`M-14,${shY - 14} L10,${shY + 24} L30,${shY - 14}Z`} fill={c.inner} />{edged(`M22,${shY - 10} Q15,${shY + 8} 9,${shY + 20}`, c.trim, 7)}{edged(`M-20,${shY - 10} Q-6,${shY + 26} 28,${hipY - 16}`, c.trim, 10)}{!a && c.len > 0.3 && edged(`M25,${hipY - 8} Q${27 + sway * 0.4},${hipY + 14} ${31 + sway},${hem}`, c.trim, 8)}</g>}
      {kind === 'round' && <g>{edged(`M-24,${shY - 8} Q4,${shY + 14} 30,${shY - 8}`, c.trim, 8)}{ln(`M24,${shY + 4} L${27 + sway * 0.4},${hem}`, dark, 3)}</g>}
      {kind === 'suit' && <g><path d={`M-12,${shY - 16} L12,${hipY - 14} L30,${shY - 16}Z`} fill={c.inner} />{c.tie && <path d={`M7,${shY - 4} l10,0 l-2,9 l5,26 l-8,10 l-8,-10 l5,-26Z`} fill={c.tie} stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />}{ln(`M-14,${shY - 14} L12,${hipY - 14} L31,${shY - 14}`, dark, 4)}{ln(`M12,${hipY - 14} L12,${hem}`, dark, 3)}<circle cx={6} cy={hipY - 6} r={3} fill={dark} /></g>}
      {kind === 'open' && <g><path d={`M-8,${shY - 16} L-2,${hem + 14} L26,${hem + 14} L28,${shY - 16}Z`} fill={c.inner} />{ln(`M-8,${shY - 14} L-2,${hem + 10} M28,${shY - 14} L26,${hem + 10}`, INK, 4)}</g>}
      {kind === 'stand' && <g>{edged(`M-22,${shY - 7} Q4,${shY + 7} 28,${shY - 7}`, c.trim, 9)}{ln(`M10,${shY + 4} L10,${hem}`, dark, 3)}{[16, 32, 48].map((y) => <circle key={y} cx={16} cy={shY + y} r={3.4} fill={c.inner} stroke={INK} strokeWidth={1.4} />)}<rect x={-26} y={shY + 20} width={20} height={14} rx={2} fill="none" stroke={dark} strokeWidth={3} /></g>}
      {c.trim !== c.robe && c.len > 0.3 && edged(`M${-H + sway},${hem - 5} Q${-H * 0.7 + sway},${hem + wave - 6} ${-H * 0.36 + sway},${hem - 3} Q${sway},${hem + wave - 4} ${H * 0.36 + sway},${hem - 3} Q${H * 0.7 + sway},${hem + wave - 6} ${H + sway},${hem - 5}`, kind === 'round' ? dark : c.trim, 6)}
      {a && <g>
        {!!a.skirt && <g>{[-2, -1, 0, 1, 2].map((i) => { const x = i * 17 + sway * 0.4; return <path key={i} d={`M${i * 16 - 9},${hipY - 8} L${x - 10},${tas} Q${x},${tas + 5} ${x + 10},${tas} L${i * 16 + 9},${hipY - 8}Z`} fill={i % 2 ? tone(a.color, 1.12) : a.color} stroke={INK} strokeWidth={3} strokeLinejoin="round" />; })}{ln(`M${-42 + sway * 0.4},${tas - 4} Q${sway * 0.4},${tas + 2} ${42 + sway * 0.4},${tas - 4}`, a.edge, 3)}</g>}
        <path d={`M-52,${y0} Q0,${y0 + 14} 52,${y0} L52,${hipY - 8} L-52,${hipY - 8}Z`} fill={a.color} />{rows}{edged(`M-52,${y0} Q2,${y0 + 14} 52,${y0}`, a.edge, 4)}
        {a.mirror && [-15, 20].map((x) => <g key={x}><circle cx={x} cy={mid + 4} r={13} fill={a.mirror} stroke={INK} strokeWidth={3.4} />{ln(`M${x - 6},${mid - 1} q4,-6 9,-5`, '#fff', 3)}</g>)}
      </g>}
      {c.belt && <g>{ln(`M-46,${hipY - 15} Q0,${hipY - 5} 46,${hipY - 15}`, INK, 15)}{ln(`M-46,${hipY - 15} Q0,${hipY - 5} 46,${hipY - 15}`, c.belt, 9)}</g>}
    </g>
    <path d={robe} fill="none" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
    {a?.bows && [-24, 28].map((x) => <g key={x} transform={`translate(${x},${shY + 12})`}><path d="M0,0 L-9,-6 L-8,6Z M0,0 L9,-6 L8,6Z" fill={a.bows} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />{ln('M0,2 l-4,12 M0,2 l4,13', a.bows!, 3.2)}</g>)}
  </g>;
};

/** One arm: shoulder, elbow, hand. A wide sleeve hangs open below the wrist; a tight one ends in a cuff; armour adds the shoulder. */
export const DressedArm: React.FC<{c: Costume; T: Tones; pts: [Pt, Pt, Pt]; skin: string; hand: number}> = ({c, T, pts: [s, e, h], skin, hand}) => {
  const L = Math.hypot(h[0] - e[0], h[1] - e[1]) || 1, u: Pt = [(h[0] - e[0]) / L, (h[1] - e[1]) / L], ang = (Math.atan2(u[1], u[0]) * 180) / Math.PI, sag = u[0] >= 0 ? 1 : -1;
  const p = (q: Pt) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`, pad: Pt = [s[0] + (e[0] - s[0]) * 0.36, s[1] + (e[1] - s[1]) * 0.36], cuff = c.cuff ?? c.trim, tube = (d: string, w: number, col: string) => <g>{ln(d, INK, w + 9)}{ln(d, col, w)}</g>;
  return <g>
    {c.sleeve === 'wide' ? <g>
      {tube(`M${p(s)} L${p(e)}`, 26, T.base)}
      <g transform={`translate(${p(e)}) rotate(${ang})`}>
        <path d={`M0,-13 C${L * 0.45},${-14 * sag} ${L * 0.8},-17 ${L + 3},-21 Q${L + 8},0 ${L + 3},21 C${L * 0.8},${17 + 9 * sag} ${L * 0.4},${15 + 6 * sag} 0,13z`} fill={T.base} stroke={INK} strokeWidth={4.5} strokeLinejoin="round" />
        {edged(`M${L - 3},-18 Q${L + 2},0 ${L - 3},18`, cuff, 6)}
      </g></g>
      : <g>{tube(`M${p(s)} L${p(e)} L${p(h)}`, 24, T.base)}{ln(`M${p([h[0] - u[0] * 6, h[1] - u[1] * 6])} L${p([h[0] + u[0] * 2, h[1] + u[1] * 2])}`, cuff, 25)}</g>}
    {c.armor?.shoulder && <g>{tube(`M${p(s)} L${p(pad)}`, 31, c.armor.color)}{[0.3, 0.95].map((k) => { const q: Pt = [s[0] + (pad[0] - s[0]) * k, s[1] + (pad[1] - s[1]) * k], M = Math.hypot(pad[0] - s[0], pad[1] - s[1]) || 1, n: Pt = [(-(pad[1] - s[1]) / M) * 14, ((pad[0] - s[0]) / M) * 14]; return ln(`M${p([q[0] + n[0], q[1] + n[1]])} L${p([q[0] - n[0], q[1] - n[1]])}`, c.armor!.edge, 3, k); })}</g>}
    <circle cx={h[0] + u[0] * 11} cy={h[1] + u[1] * 11} r={hand} fill={skin} stroke={INK} strokeWidth={4} />
  </g>;
};

export const DressedCape: React.FC<{color: string; shY: number; hipY: number; g: number}> = ({color, shY, hipY, g}) => {
  const a = Math.sin(g / 9) * 5, b = Math.sin(g / 9 + 1) * 7;
  return <g><path d={`M-28,${shY - 4} L26,${shY - 4} L${10 + a},${hipY + 44} Q${-26 + a},${hipY + 54} ${-50 + a},${hipY + 44} L${-86 + b},${hipY + 34} Q-66,${(shY + hipY) / 2} -28,${shY - 4}z`} fill={tone(color, 0.82)} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
    {ln(`M-34,${shY + 24} Q-52,${hipY} ${-62 + b},${hipY + 34}`, tone(color, 0.6), 4)}</g>;
};

/** What the hair hides nothing of: a beard goes under the mouth (before the face), a moustache and a scar over it. */
export const CardFaceUnder: React.FC<{k: Look}> = ({k}) => {
  const hair = k.hair ?? '#2a2228', d = k.beard === 'long' ? 'M-25,12 Q-27,38 -9,48 Q0,88 12,96 Q24,84 28,48 Q41,36 40,12 Q28,24 10,21 Q-10,24 -25,12Z' : k.beard === 'short' ? 'M-25,12 Q-28,42 6,53 Q40,46 40,12 Q28,24 10,21 Q-10,24 -25,12Z' : '';
  // the lips stay clear of it, or a closed mouth would be black on black
  return d ? <g><path d={d} fill={hair} stroke={INK} strokeWidth={3.4} strokeLinejoin="round" /><ellipse cx={9} cy={23} rx={14} ry={7.5} fill={k.skin ?? '#fff'} /></g> : null;
};
export const CardFaceOver: React.FC<{k: Look; flip?: boolean}> = ({k, flip}) => {
  const hair = k.hair ?? '#2a2228', pale = parseInt(hair.slice(1, 3), 16) > 150, m = 'M8,14 Q0,9 -9,18 M10,14 Q19,9 28,17';
  return <g>
    {(k.beard === 'moustache' || k.beard === 'short' || k.beard === 'long') && <g>{pale && ln(m, INK, 8)}{ln(m, hair, 5)}</g>}
    {k.scar && ln(flip ? 'M34,-4 L31,13 M30,3 l6,3' : 'M-22,-4 L-17,14 M-24,4 l8,-2', '#b0524a', 3.2)}
  </g>;
};
/** wardrobe's hats are drawn for a head of radius 35 */
export const CardHat: React.FC<{c: Costume; k: Look}> = ({c, k}) => <g transform="translate(-1,2) scale(1.27,1.2)"><Hat hat={c.hat} hair={k.hair ?? '#2a2228'} /></g>;
