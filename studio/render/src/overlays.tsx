import React from 'react';
import {AbsoluteFill, Img, interpolate, spring, staticFile, useVideoConfig} from 'remotion';
import {C, FONT, SERIF, SUB_FONTS, prog, rnd, FPS} from './theme';
import {splitSubtitle, pieceWeight, isLatin} from './subsplit';
import {TEXTS, BigWords} from './fx/texts';
import {MAPS} from './fx/maps';

type O = any;

const glass: React.CSSProperties = {
  background: C.glass,
  border: `1px solid ${C.hair}`,
  boxShadow: '0 18px 50px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.06)',
  backdropFilter: 'blur(8px)',
  borderRadius: 4,
};

/** Small gilt corner marks: the "frame" motif used on cards. */
const Corners: React.FC = () => (
  <>
    {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => (
      <div key={`${x}${y}`} style={{position: 'absolute', [x ? 'right' : 'left']: -1, [y ? 'bottom' : 'top']: -1, width: 16, height: 16,
        [`border${y ? 'Bottom' : 'Top'}`]: `2px solid ${C.gold}`, [`border${x ? 'Right' : 'Left'}`]: `2px solid ${C.gold}`} as any} />
    ))}
  </>
);

const Card: React.FC<{o: O; f: number}> = ({o, f}) => {
  const fps = FPS;
  const k = spring({frame: f, fps, config: {damping: 16}});
  const side = o.pos ?? 'left';
  const pos: Record<string, React.CSSProperties> = {
    left: {left: 80, top: 130},
    right: {right: 80, top: 130},
    center: {left: '50%', top: '50%'},
  };
  const tf = side === 'center' ? `translate(-50%, -50%) scale(${0.85 + 0.15 * k})` : `translateY(${(1 - k) * 24}px)`;
  return (
    <div style={{position: 'absolute', ...pos[side], transform: tf, opacity: k, ...glass, padding: side === 'center' ? '28px 56px' : '22px 32px 24px', maxWidth: side === 'center' ? 1600 : 760, width: 'max-content'}}>
      <Corners />
      {o.en && <div style={{fontFamily: SERIF, fontSize: 18, letterSpacing: 5, color: C.gold, opacity: 0.85, textTransform: 'uppercase', marginBottom: 6}}>{o.en}</div>}
      <div style={{fontFamily: SERIF, fontWeight: 700, fontSize: side === 'center' ? 76 : 44, color: C.white, letterSpacing: 3, whiteSpace: 'pre'}}>{o.title}</div>
      {o.body && (
        <>
          <div style={{width: 48 * k, height: 2, background: C.gold, margin: '12px 0 12px'}} />
          <div style={{fontFamily: FONT, fontSize: 30, lineHeight: 1.6, whiteSpace: 'pre-line', color: '#d9d2c3', fontWeight: 400}}>{o.body}</div>
        </>
      )}
    </div>
  );
};

/** Lower-third place/time stamp (typewriter). */
const Stamp: React.FC<{o: O; f: number}> = ({o, f}) => {
  const n = Math.floor(prog(f, 0, 22, (x) => x) * o.text.length);
  const line = prog(f, 0, 18);
  if (o.paper) return (  // 火柴人: light, busy pictures — an ink-on-white tag, top left
    <div style={{position: 'absolute', left: 60, top: 50, fontFamily: SERIF, opacity: prog(f, 0, 8), background: 'rgba(255,255,255,.92)',
      border: '3px solid #2b2b33', borderLeft: '12px solid #c0453a', borderRadius: 10, padding: '6px 20px'}}>
      <div style={{fontSize: 40, fontWeight: 700, color: '#2b2b33', letterSpacing: 4, whiteSpace: 'nowrap'}}>{o.text.slice(0, Math.max(n, 1))}<span style={{opacity: 0}}>{o.text.slice(Math.max(n, 1))}</span></div>
    </div>
  );
  return (
    <div style={{position: 'absolute', left: 90, top: 140, fontFamily: SERIF}}>
      <div style={{width: 260 * line, height: 2, background: C.gold}} />
      <div style={{fontSize: 46, fontWeight: 600, color: C.white, letterSpacing: 6, marginTop: 12, textShadow: '0 2px 12px rgba(0,0,0,.7)'}}>
        {o.text.slice(0, n)}
      </div>
      {o.en && <div style={{fontSize: 20, letterSpacing: 6, color: C.gold, marginTop: 6, opacity: prog(f, 18, 30)}}>{o.en}</div>}
    </div>
  );
};

const Freeze: React.FC<{o: O; f: number}> = ({o, f}) => {
  const fps = FPS;
  const k = spring({frame: f, fps, config: {damping: 11}});
  return (
    <AbsoluteFill>
      {/* 2026-12-14 不压暗画面（用户：这类特效都不要遮罩） */}
      <div style={{position: 'absolute', left: 0, right: 0, bottom: 170, textAlign: 'center', fontFamily: FONT,
        fontSize: 64, fontWeight: 800, color: C.meme, whiteSpace: 'pre-line', lineHeight: 1.35,
        transform: `scale(${0.85 + 0.15 * k})`, opacity: k, textShadow: '0 3px 0 #000, 0 0 18px rgba(0,0,0,.9)'}}>
        {o.text}
      </div>
    </AbsoluteFill>
  );
};

const Countdown: React.FC<{o: O; f: number}> = ({o, f}) => {
  const n = Math.max(0, o.from - Math.floor(f / 4));
  return (
    <div style={{position: 'absolute', right: 80, top: 130, ...glass, padding: '14px 30px', textAlign: 'center', borderColor: 'rgba(207,61,46,.7)'}}>
      <Corners />
      <div style={{fontFamily: SERIF, fontSize: 24, color: C.paperDark, letterSpacing: 4}}>{o.label ?? '胜利倒计时'}</div>
      <div style={{fontFamily: SERIF, fontSize: 88, fontWeight: 700, color: '#ff6a55', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1}}>
        {n}<span style={{fontSize: 36, marginLeft: 8, color: C.paper}}>{o.unit}</span>
      </div>
    </div>
  );
};

/** Documentary lower third: name, optional English, role. */
const Name: React.FC<{o: O; f: number}> = ({o, f}) => {
  const line = prog(f, 0, 16);
  const txt = prog(f, 6, 20);
  return (
    <div style={{position: 'absolute', left: o.x ?? 110, top: o.y ?? 700, fontFamily: SERIF}}>
      <div style={{fontSize: 64, fontWeight: 700, color: C.white, letterSpacing: 6, opacity: txt, transform: `translateY(${(1 - txt) * 14}px)`,
        textShadow: '0 3px 18px rgba(0,0,0,.8)'}}>{o.name}</div>
      <div style={{display: 'flex', alignItems: 'center', gap: 14, marginTop: 4}}>
        <div style={{width: 70 * line, height: 3, background: C.vermilion}} />
        {o.en && <div style={{fontSize: 20, letterSpacing: 5, color: C.gold, opacity: txt, textTransform: 'uppercase'}}>{o.en}</div>}
      </div>
      <div style={{fontFamily: FONT, fontSize: 28, color: '#e4dccb', marginTop: 10, whiteSpace: 'pre-line', lineHeight: 1.5, opacity: prog(f, 12, 26),
        textShadow: '0 2px 10px rgba(0,0,0,.9)'}}>{o.role}</div>
    </div>
  );
};

/** A red seal slammed onto the picture (e.g. 处死 on a character). x/y = centre; size in px. */
const Seal: React.FC<{o: O; f: number}> = ({o, f}) => {
  const k = interpolate(f, [0, 5], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const size = o.size ?? 200;
  const chars: string[] = [...(o.text ?? '')];
  if (o.shape === 'round') return (  // 圆形虚线章 (e.g. 门阀背书)
    <div style={{position: 'absolute', left: o.x ?? 960, top: o.y ?? 540, width: size, height: size, borderRadius: '50%',
      transform: `translate(-50%, -50%) rotate(${o.rotate ?? -10}deg) scale(${2.4 - 1.4 * k})`, opacity: k, border: `${size * 0.045}px dashed ${C.vermilion}`,
      outline: `${size * 0.02}px solid ${C.vermilion}`, outlineOffset: -size * 0.12, background: 'rgba(207,61,46,.10)', display: 'flex', alignItems: 'center',
      justifyContent: 'center', fontFamily: SERIF, fontWeight: 900, color: C.vermilion, fontSize: size * (chars.length > 3 ? 0.2 : 0.28), textAlign: 'center', lineHeight: 1.1, padding: size * 0.16}}>
      {o.text}
    </div>
  );
  return (
    <div style={{position: 'absolute', left: o.x ?? 960, top: o.y ?? 540, width: size, height: size,
      transform: `translate(-50%, -50%) rotate(${o.rotate ?? -10}deg) scale(${2.4 - 1.4 * k})`, opacity: k,
      border: `${size * 0.05}px solid ${C.vermilion}`, borderRadius: size * 0.08, background: 'rgba(207,61,46,.12)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: SERIF, fontWeight: 900,
      color: C.vermilion, fontSize: size * (chars.length > 2 ? 0.3 : 0.4), lineHeight: 1.05, letterSpacing: 2,
      writingMode: chars.length > 2 ? 'vertical-rl' : undefined, boxShadow: '0 0 30px rgba(0,0,0,.35)', mixBlendMode: 'normal'}}>
      {o.text}
    </div>
  );
};

/** 原文引用: centred in the upper part of the picture, big — the quote on top, the book under it (2026-12-09, user). */
const Source: React.FC<{o: O; f: number}> = ({o, f}) => {
  const t: string = o.text ?? '';
  const i = t.lastIndexOf('——');
  const quote = (i >= 0 ? t.slice(0, i) : t).trim();
  const book = i >= 0 ? t.slice(i + 2).trim() : '';
  const k = prog(f, 0, 12);
  const size = o.small ? 42 : quote.length <= 14 ? 60 : quote.length <= 22 ? 52 : 44;  // small: under a speech bubble
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: o.top ?? 70, display: 'flex', justifyContent: 'center', opacity: k,  // top: lower it when a speech bubble is up there
      transform: `translateY(${(1 - k) * -16}px)`}}>
      <div style={{maxWidth: 1500, textAlign: 'center', fontFamily: SERIF, padding: o.small ? '10px 32px' : '18px 44px', borderRadius: 14,
        ...(o.paper ? {background: 'rgba(255,255,255,.93)', border: '3px solid #2b2b33', color: '#2b2b33', boxShadow: '0 6px 0 rgba(43,43,51,.18)'}
          : {background: 'rgba(6,9,20,.62)', border: `1px solid ${C.gold}`, color: C.paper, textShadow: '0 2px 8px rgba(0,0,0,.8)'})}}>
        <div style={{fontSize: size, fontWeight: 800, lineHeight: 1.35, letterSpacing: 4}}>{quote}</div>
        {book && <div style={{fontSize: o.small ? 28 : 34, fontWeight: 600, marginTop: o.small ? 4 : 8, letterSpacing: 2, color: o.paper ? '#9a3b2e' : C.gold}}>—— {book}</div>}
      </div>
    </div>
  );
};

// 画面文字库: the older types here + fx/texts.tsx. Catalog: library/effects/overlays.toml (pipeline/fxlib.py --check)
export const OVERLAYS: Record<string, React.FC<{o: O; f: number; dur: number; start: number}>> = {name: Name, source: Source, card: Card, stamp: Stamp, freeze: Freeze, countdown: Countdown, seal: Seal, ...TEXTS, ...MAPS};

export const Overlay: React.FC<{o: O; f: number; dur: number}> = ({o, f, dur}) => {
  const start = Math.round((o.at ?? 0) * dur);
  const lf = f - start;
  if (lf < 0) return null;
  // until = when it goes (fraction of the shot); otherwise it stays to the end of the shot
  const end = o.until !== undefined ? Math.round(o.until * dur) : dur;
  if (f >= end) return null;
  const fadeOut = interpolate(f, [end - 6, end], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const Comp = OVERLAYS[o.type];
  if (!Comp) return null;
  return (
    <AbsoluteFill style={{opacity: fadeOut}}>
      <Comp o={o} f={lf} dur={dur} start={start} />
    </AbsoluteFill>
  );
};

/** 【keyword】 in the narration is highlighted on screen. */
const marked = (text: string) =>
  text.split(/(【[^】]+】)/).map((s, i) =>
    s.startsWith('【') ? <span key={i} style={{color: C.gold}}>{s.slice(1, -1)}</span> : <span key={i}>{s}</span>);

// subtitles don't end with a full stop or comma (questions and exclamations keep their mark);
// the narration keeps its punctuation, which the voice needs for natural pauses
export const subtitleText = (text: string) => text.replace(/[。，；、,.;]+(?=】?\s*$)/, '');

/** One line, always: long narration is shown piece by piece (see subsplit.ts), timed by length within [from, to). */
/** Subtitle colour per speaker: the narrator is white; the 观众 voice (the viewer asking) and characters get their own colours and a name tag. */
/** A beat bump: 0 before frame `at`, up to 1 over 2 frames, then dying away (decay in frames). */
export const bump = (f: number, at: number, decay = 4) => { const k = f - at; return k < 0 ? 0 : k < 2 ? k / 2 : Math.exp(-(k - 2) / decay); };

/** 对拍: the frame each 【keyword】 of one subtitle piece pops on: the first accent at or after the moment the voice
 * reaches it (else that moment). One entry per part of the piece (null for plain text). */
const pieceHits = (text: string, p0: number, p1: number, accents: number[]) => {
  const parts = text.split(/(【[^】]+】)/);
  const len = Math.max(1, text.length);
  let pos = 0;
  return parts.map((s) => {
    const at = p0 + (pos / len) * (p1 - p0);
    pos += s.length;
    return s.startsWith('【') ? accents.find((a) => a >= at - 4 && a <= at + 15) ?? Math.round(at) : null;
  });
};

/** Where a subtitle's pieces start and end (shot-local frames): long narration is shown piece by piece, timed by length;
 * with the voice's word timings (marks: [char index in text, frames after `from`]) each piece starts when its first word is said. */
type Marks = [number, number][];
const pieceSpans = (pieces: string[], from: number, to: number, text?: string, marks?: Marks) => {
  if (marks && marks.length && text) {
    let pos = 0;
    const starts = pieces.map((p) => {
      const core = p.replace(/^[，。、；：！？,.;:!?\s]+/, '').slice(0, 2);
      const i = core ? text.indexOf(core, pos) : -1;
      const ci = i >= 0 ? i : pos;
      pos = ci + Math.max(1, p.length - 1);
      const m = marks.filter((k) => k[0] <= ci).pop() ?? marks[0];
      return from + m[1];
    });
    return starts.map((p0, i) => [i === 0 ? from : p0, i + 1 < starts.length ? starts[i + 1] : to - 6] as const);
  }
  const w = pieces.map(pieceWeight);
  const unit = Math.max(1, to - 6 - from) / (w.reduce((a, b) => a + b, 0) || 1);
  let acc = 0;
  return w.map((x) => { const p0 = from + acc * unit; acc += x; return [p0, from + acc * unit] as const; });
};

/** 对拍: every frame in [from, to) where a keyword of this subtitle pops (the picture gives a small push there too). */
export const keywordHits = (text: string, from: number, to: number, tall: boolean, accents: number[]) => {
  const pieces = splitSubtitle(text, tall);
  return pieceSpans(pieces, from, to).flatMap(([p0, p1], i) => pieceHits(subtitleText(pieces[i]), p0, p1, accents)).filter((x): x is number => x !== null);
};

const markedPulse = (text: string, f: number, p0: number, p1: number, accents: number[]) => {
  const hits = pieceHits(text, p0, p1, accents);
  return text.split(/(【[^】]+】)/).map((s, i) => {
    if (hits[i] === null) return <span key={i}>{s}</span>;
    const b = bump(f, hits[i]!);
    return <span key={i} style={{color: C.gold, display: 'inline-block', transform: `scale(${1 + 0.22 * b})`, textShadow: b > 0.05 ? `0 0 ${18 * b}px rgba(255,200,80,${0.8 * b})` : undefined}}>{s.slice(1, -1)}</span>;
  });
};

export const Subtitle: React.FC<{text: string; f: number; from: number; to: number; accents?: number[]; look?: {font?: string; size?: number}; marks?: Marks}> = ({text, f, from, to, accents, look, marks}) => {
  // 9:16: shorter lines, and higher up (the bottom of a phone screen is covered by the app's buttons and captions)
  const {width, height} = useVideoConfig();
  const tall = height > width;
  const pieces = splitSubtitle(text, tall);
  const w = pieces.map(pieceWeight);
  const total = w.reduce((a, b) => a + b, 0) || 1;
  const pos = ((f - from) / Math.max(1, to - 6 - from)) * total;
  let i = 0;
  const spans = pieceSpans(pieces, from, to, text, marks);
  if (marks && marks.length) while (i < pieces.length - 1 && f >= spans[i + 1][0]) i++;
  else for (let acc = w[0]; i < pieces.length - 1 && pos >= acc; acc += w[++i]);
  const [p0, p1] = spans[i];   // when this piece shows, and when it gives way
  return (
    <div style={{position: 'absolute', left: 0, right: 0, bottom: tall ? 400 : 56, display: 'flex', justifyContent: 'center'}}>
      <div style={{fontFamily: SUB_FONTS[look?.font ?? 'sans'] ?? FONT, fontSize: (look?.size ?? 44) * (tall ? 54 / 44 : 1), fontWeight: 700, color: C.white, textAlign: 'center', lineHeight: 1.45, whiteSpace: 'nowrap',
        letterSpacing: isLatin(text) ? 0 : 1, background: 'rgba(0,0,0,.55)', borderRadius: 14, padding: '4px 28px',
        WebkitTextStroke: '6px #000', paintOrder: 'stroke fill', textShadow: '0 2px 4px rgba(0,0,0,.6)'}}>
        {accents ? markedPulse(subtitleText(pieces[i]), f, p0, p1, accents) : marked(subtitleText(pieces[i]))}
      </div>
    </div>
  );
};

const fadeIO = (f: number, from: number, to: number, n = 8) =>
  interpolate(f, [from, from + n, to - n, to], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});

/** The narrator asks: the question big and alone mid-screen (no subtitle for this line). The picture is not dimmed
 * (2026-12-14, 用户：不要灰色遮罩): the type carries a thick dark outline instead, so it reads on any picture. */
/** An ask card's lines: one if it fits (≤ 15 characters at full size), else split after the comma (，、；：) nearest the middle. */
const askRows = (text: string): string[] => {
  const t = text.replace(/【|】/g, '');
  if (t.length <= 15) return [t];
  const cuts = [...t.matchAll(/[，、；：,]/g)].map((m) => m.index! + 1).filter((i) => i > 1 && i < t.length - 1);
  if (!cuts.length) return [t];
  const c = cuts.reduce((b, i) => (Math.abs(i - t.length / 2) < Math.abs(b - t.length / 2) ? i : b));
  return [t.slice(0, c), t.slice(c)];
};

export const AskCard: React.FC<{text: string; f: number; from: number; to: number}> = ({text, f, from, to}) => {
  const {fps} = useVideoConfig();
  const k = fadeIO(f, from, to);
  const s = spring({frame: f - from, fps, config: {damping: 14, mass: 0.7}});
  // a question too long for one line breaks at the comma nearest its middle, never mid-phrase (2026-12-14, 用户：
  // 根据逗号分成两行); each line stays whole, and the type shrinks if a line still doesn't fit
  const plain = text.replace(/【|】/g, '');
  const rows = askRows(text);
  const longest = Math.max(...rows.map((r) => r.replace(/【|】/g, '').length));
  const fs = isLatin(plain) ? 96 : Math.min(96, Math.floor(1560 / (longest * 1.05)) - 4);
  return (
    // upper part of the picture, not the middle: in the middle it sat on the figures' heads and name tags (2026-12-14)
    <AbsoluteFill style={{display: 'flex', alignItems: 'center', justifyContent: 'flex-start', paddingTop: 130, opacity: k}}>
      <div style={{fontFamily: SERIF, fontSize: fs, fontWeight: 900, color: C.white, textAlign: 'center', maxWidth: 1560, lineHeight: 1.3, letterSpacing: isLatin(text) ? 1 : 4,
        transform: `scale(${0.86 + 0.14 * s})`, WebkitTextStroke: '14px #15111f', paintOrder: 'stroke fill', textShadow: '0 8px 0 rgba(0,0,0,.35)'} as any}>
        {isLatin(plain) ? marked(plain) : rows.map((r, i) => <div key={i} style={{whiteSpace: 'nowrap'}}>{marked(r.replace(/【|】/g, ''))}</div>)}
        <div style={{width: 120 * s, height: 6, background: C.gold, margin: '34px auto 0', borderRadius: 3}} />
      </div>
    </AbsoluteFill>
  );
};

/** A character speaks: a speech bubble in the upper middle of the picture, no name tag (no subtitle for this line). */
export const SayBubble: React.FC<{text: string; f: number; from: number; to: number; x?: number}> = ({text, f, from, to, x}) => {
  // x: the speaker's position in the frame (1920 wide); the bubble sits near them and its tail points down at them
  const cx = x === undefined ? 960 : Math.min(1920 - 520, Math.max(520, x));
  const off = x === undefined ? -120 : Math.max(-380, Math.min(380, x - cx)); // tail offset from the bubble's middle
  const tail = `calc(50% + ${off}px)`;
  const {fps} = useVideoConfig();
  const k = fadeIO(f, from, to, 6);
  const s = spring({frame: f - from, fps, config: {damping: 11, mass: 0.6}});
  return (
    <div style={{position: 'absolute', left: cx - 700, width: 1400, top: 110, display: 'flex', justifyContent: 'center', opacity: k}}>
      <div style={{position: 'relative', maxWidth: 1240, padding: '30px 46px', background: 'rgba(252,248,238,.96)', borderRadius: 34, boxShadow: '0 12px 40px rgba(0,0,0,.45)',
        fontFamily: FONT, fontSize: 48, fontWeight: 700, color: '#1b1d26', lineHeight: 1.45, textAlign: 'center', transform: `scale(${0.7 + 0.3 * s})`, transformOrigin: `${tail} 100%`}}>
        {text.replace(/【|】/g, '')}
        <div style={{position: 'absolute', left: `clamp(34px, calc(50% + ${off - 22}px), calc(100% - 78px))`, bottom: -34, width: 0, height: 0, borderLeft: '22px solid transparent', borderRight: '22px solid transparent',
          borderTop: '36px solid rgba(252,248,238,.96)'}} />
      </div>
    </div>
  );
};

/** A 成语 / classical phrase: its characters fly in one by one, big (BigWords); the subtitle below says it in plain words.
 * No dark wash over the picture any more (2026-12-14, 用户：这类特效都不要遮罩). */
export const IdiomCard: React.FC<{idiom: string; src?: string; f: number; from: number; to: number; hit?: string; y?: number; x?: number}> = ({idiom, src, f, from, to, hit, y = 420, x}) => {
  const h = hit === 'soft' || hit === 'hard';
  // hit (fx/hit.tsx): it lands at once in gold over a darker wash; the flash and rings are drawn by the shot
  const k = h ? Math.min(1, Math.max(0, (f - from) / 2), Math.max(0, (to - f) / 6)) : fadeIO(f, from, to, 8);
  return (
    <AbsoluteFill style={{opacity: h ? 1 : k}}>
      <BigWords text={idiom} src={src} f={f - from} y={y} x={x} hit={hit} gold={h} />
    </AbsoluteFill>
  );
};

/** Cinematic grade: vignette, warm light leak, film grain. On top of every shot. */
export const Grade: React.FC<{f: number; leak?: number}> = ({f, leak = 1}) => (
  <AbsoluteFill style={{pointerEvents: 'none'}}>
    <AbsoluteFill style={{background: 'radial-gradient(ellipse 75% 70% at 50% 50%, rgba(0,0,0,0) 55%, rgba(4,6,14,.62) 100%)'}} />
    <AbsoluteFill style={{background: `radial-gradient(circle at ${12 + 6 * Math.sin(f / 90)}% 8%, rgba(255,190,120,${0.1 * leak}) 0%, rgba(255,190,120,0) 45%)`, mixBlendMode: 'screen'}} />
    <AbsoluteFill style={{backgroundImage: `url(${staticFile('fx/grain.png')})`, backgroundPosition: `${Math.floor(rnd(f) * 512)}px ${Math.floor(rnd(f + 7) * 512)}px`,
      opacity: 0.07, mixBlendMode: 'overlay'}} />
  </AbsoluteFill>
);

export type HudState = {ep: string; seg: string; year?: number; when?: string; questions: {id: string; text: string; state: 'open' | 'new' | 'closed'; at: number}[]};

const yearText = (y: number) => (y < 0 ? `约公元前 ${-y} 年` : `公元 ${y} 年`);

/** Minimal top bar: episode/segment, story year with era bar, open questions. All times are shot-local. */
export const Hud: React.FC<{f: number; hud: HudState}> = ({f, hud}) => {
  const span = [-1100, -250];
  const y = hud.year;
  const pos = y !== undefined && y < 0 ? (y - span[0]) / (span[1] - span[0]) : null;
  const qs = hud.questions.filter((q) => q.state !== 'closed' || f - q.at < 90).slice(-3);
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: 110, padding: '26px 44px', display: 'flex', alignItems: 'flex-start', gap: 30,
      background: 'linear-gradient(rgba(6,9,20,.7), rgba(6,9,20,0))'}}>
      <div style={{fontFamily: SERIF, color: C.paper, whiteSpace: 'nowrap'}}>
        <div style={{fontSize: 16, letterSpacing: 6, color: C.gold}}>{hud.ep}</div>
        <div style={{fontSize: 24, letterSpacing: 2, marginTop: 2}}>{hud.seg}</div>
      </div>
      {y === undefined && hud.when && (   /* a date or a version (news, tech): shown as written */
        <div style={{fontFamily: SERIF, color: C.paper, marginLeft: 10}}>
          <div style={{fontSize: 16, letterSpacing: 6, color: C.gold}}>时间</div>
          <div style={{fontSize: 24, whiteSpace: 'nowrap', marginTop: 2}}>{hud.when}</div>
        </div>
      )}
      {y !== undefined && (
        <div style={{fontFamily: SERIF, color: C.paper, marginLeft: 10}}>
          <div style={{fontSize: 16, letterSpacing: 6, color: C.gold}}>时间</div>
          <div style={{display: 'flex', alignItems: 'center', gap: 14, marginTop: 2}}>
            <span style={{fontSize: 24, whiteSpace: 'nowrap'}}>{yearText(y)}</span>
            {pos !== null && (
              <div style={{position: 'relative', width: 240, height: 22}}>
                <div style={{position: 'absolute', top: 10, left: 0, right: 0, height: 1, background: 'rgba(241,233,216,.35)'}} />
                {[['商', 0], ['西周', 0.06], ['东周', 0.44]].map(([n, l]) => (
                  <React.Fragment key={n as string}>
                    <div style={{position: 'absolute', top: 6, left: `${(l as number) * 100}%`, width: 1, height: 9, background: 'rgba(241,233,216,.5)'}} />
                    <span style={{position: 'absolute', top: -14, left: `calc(${(l as number) * 100}% + 4px)`, fontSize: 13, color: '#a9a294'}}>{n}</span>
                  </React.Fragment>
                ))}
                <div style={{position: 'absolute', top: 5, left: `calc(${pos * 100}% - 6px)`, width: 12, height: 12, transform: 'rotate(45deg)', background: C.gold,
                  boxShadow: `0 0 ${10 + 5 * Math.sin(f / 6)}px ${C.gold}`}} />
              </div>
            )}
          </div>
        </div>
      )}
      <div style={{marginLeft: 'auto', textAlign: 'right', fontFamily: SERIF}}>
        {qs.length > 0 && <div style={{fontSize: 16, letterSpacing: 6, color: C.gold}}>悬念</div>}
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, marginTop: 4}}>
          {qs.map((q) => {
            const fresh = q.state === 'new' ? Math.max(0, 1 - (f - q.at) / 40) : 0;
            const closed = q.state === 'closed';
            return (
              <div key={q.id} style={{fontSize: 22, color: closed ? C.jade : fresh > 0.3 ? C.meme : C.paper, opacity: closed ? 0.85 : 1,
                textDecoration: closed ? 'line-through' : undefined, transform: `translateX(${-12 * fresh}px)`, whiteSpace: 'nowrap',
                textShadow: fresh ? `0 0 ${14 * fresh}px ${C.meme}` : '0 2px 8px rgba(0,0,0,.8)'}}>
                {q.text}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export {Img};
