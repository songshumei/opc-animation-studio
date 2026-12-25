// 画面文字库 (on-screen text library): overlays used by name from any shot, next to the older ones in overlays.tsx.
//   [[overlays]]
//   type = "quote"
//   text = "周之兴也，鸑鷟鸣于岐山 ——《国语·周语》"
//   key = "鸑鷟鸣于岐山"
//   at = 0.2
// Catalog (中文 + English, parameters, examples): library/effects/overlays.toml. Every name in TEXTS must be there
// (pipeline/fxlib.py --check). Drawn for the flat paper look of 火柴人 (white cards, ink outlines, vermilion, gold);
// they read on dark pictures too.
// Props: o = the overlay's fields; f = frames since it appeared; dur = shot length; start = frame it appeared.
import React from 'react';
import {Easing, interpolate, spring} from 'remotion';
import {FONT, FPS, SERIF} from '../theme';
import {goldText, slam} from './hit';

type P = {o: any; f: number; dur: number; start: number};
const INK = '#2b2b33';
const RED = '#c8332b';
const GOLD = '#f2c443';
const PAPER = 'rgba(255,253,246,.96)';
const COLORS: Record<string, string> = {green: '#3f9e5a', red: RED, gold: '#d9a521', blue: '#3b6fc4', ink: INK, purple: '#7a4fb0'};
const col = (c: string | undefined, d: string) => (c ? COLORS[c] ?? c : d);
const cl = (v: number) => Math.max(0, Math.min(1, v));
const lin = (f: number, a: number, b: number) => cl((f - a) / Math.max(1, b - a));
const pop = (f: number, damping = 12) => spring({frame: f, fps: FPS, config: {damping, stiffness: 180}});
const card: React.CSSProperties = {background: PAPER, border: `4px solid ${INK}`, borderRadius: 14, boxShadow: '0 8px 0 rgba(43,43,51,.18)', color: INK};

/** A red seal that slams in (scale 2.2 -> 1). */
const MiniSeal: React.FC<{text: string; f: number; size?: number; style?: React.CSSProperties}> = ({text, f, size = 74, style}) => {
  if (f < 0) return null;
  const k = cl(f / 5);
  return (
    <div style={{position: 'absolute', width: size, height: size, border: `${size * 0.07}px solid ${RED}`, borderRadius: size * 0.12, color: RED,
      fontFamily: SERIF, fontWeight: 900, fontSize: size * (text.length > 1 ? 0.36 : 0.56), display: 'flex', alignItems: 'center', justifyContent: 'center',
      lineHeight: 1, background: 'rgba(255,240,236,.85)', transform: `rotate(-12deg) scale(${2.2 - 1.2 * k})`, opacity: k, writingMode: text.length > 2 ? 'vertical-rl' : undefined, ...style}}>
      {text}
    </div>
  );
};

/** 史料卡: the quote types itself out, the key phrase gets a red underline, the book line follows, a 证 seal lands. */
const Quote: React.FC<P> = ({o, f}) => {
  const t: string = o.text ?? '';
  const i = t.lastIndexOf('——');
  const quote = (i >= 0 ? t.slice(0, i) : t).trim();
  const book = i >= 0 ? t.slice(i + 2).trim() : (o.book ?? '');
  const per = FPS / (o.speed ?? 12);              // frames per character
  const typed = Math.min(quote.length, Math.floor(f / per) + 1);
  const done = quote.length * per;
  const key: string = o.key ?? '';
  const ki = key ? quote.indexOf(key) : -1;
  const under = lin(f, done + 2, done + 14);
  const sm = o.small ? 0.74 : 1;  // small: under a speech bubble (shot.tsx), so it fits between the bubble and the figures
  const size = (quote.length <= 14 ? 58 : quote.length <= 22 ? 50 : 42) * sm;
  const k = lin(f, 0, 8);
  const ch = (a: number, b: number) => quote.slice(a, b).split('').map((c, j) => <span key={a + j} style={{opacity: a + j < typed ? 1 : 0}}>{c}</span>);
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: o.y ?? 60, display: 'flex', justifyContent: 'center', opacity: k, transform: `translateY(${(1 - k) * -14}px)`}}>
      <div style={{...card, position: 'relative', maxWidth: 1500, padding: o.small ? '10px 36px 9px 28px' : '18px 48px 16px 40px', borderLeft: `${o.small ? 10 : 14}px solid ${RED}`, fontFamily: SERIF}}>
        <div style={{fontSize: size, fontWeight: 800, lineHeight: 1.4, letterSpacing: 4}}>
          {ki < 0 ? ch(0, quote.length) : <>
            {ch(0, ki)}
            <span style={{position: 'relative', color: under > 0 ? RED : undefined}}>{ch(ki, ki + key.length)}
              {under > 0 && <span style={{position: 'absolute', left: 0, bottom: -6, height: 7, width: `${under * 100}%`, background: RED, borderRadius: 4, transform: 'rotate(-0.6deg)'}} />}
            </span>
            {ch(ki + key.length, quote.length)}
          </>}
        </div>
        {book && <div style={{fontSize: 32 * sm, fontWeight: 600, marginTop: 6 * sm, color: '#9a3b2e', letterSpacing: 2, opacity: lin(f, done, done + 8)}}>—— {book}</div>}
        {o.seal !== false && <MiniSeal text={o.seal ?? '证'} f={f - done - 14} style={{right: -30, bottom: -30}} />}
      </div>
    </div>
  );
};

/** 人物名片: slides in from the side: round badge, name, courtesy name, title, home, source. */
const Profile: React.FC<P> = ({o, f}) => {
  const right = o.side === 'right';
  // unhurried: the card slides in over ~0.7 s, the name settles, then each row types out in turn (~7 characters a second)
  const k = Easing.out(Easing.back(1.2))(lin(f, 0, 22));
  const c = col(o.color, RED);
  const rows: [string, string | undefined][] = [['字', o.alt], ['身份', o.title], ['籍贯', o.origin]];
  const per = FPS / (o.speed ?? 7);
  let t0 = 30;
  const starts = rows.filter(([, v]) => v).map(([, v]) => { const a = t0; t0 += [...(v as string)].length * per + 8; return a; });
  const typed = (v: string, a: number) => { const n = Math.max(0, Math.floor((f - a) / per) + 1); return [...v].map((ch, j) => <span key={j} style={{opacity: j < n ? 1 : 0}}>{ch}</span>); };
  return (
    <div style={{position: 'absolute', top: o.y ?? 120, [right ? 'right' : 'left']: 60, transform: `translateX(${(1 - k) * (right ? 700 : -700)}px)`,
      ...card, display: 'flex', gap: 22, alignItems: 'center', padding: '18px 30px 18px 20px', fontFamily: SERIF, maxWidth: 760} as any}>
      <div style={{width: 120, height: 120, borderRadius: '50%', background: c, border: `4px solid ${INK}`, color: '#fff', fontSize: 64, fontWeight: 900,
        display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none'}}>{o.badge ?? [...(o.name ?? '?')][0]}</div>
      <div>
        <div style={{fontSize: 54, fontWeight: 900, letterSpacing: 4, lineHeight: 1.1, opacity: lin(f, 12, 24)}}>{o.name}</div>
        {rows.filter(([, v]) => v).map(([lab, v], i) => (
          <div key={lab} style={{fontSize: 28, marginTop: 4, fontFamily: FONT}}>
            <span style={{color: c, fontWeight: 700, marginRight: 10, opacity: lin(f, starts[i] - 6, starts[i])}}>{lab}</span>{typed(v as string, starts[i])}
          </div>
        ))}
        {o.from && <div style={{fontSize: 22, marginTop: 8, color: '#8a8478', borderTop: `2px dashed ${INK}33`, paddingTop: 6, opacity: lin(f, t0, t0 + 10), fontFamily: FONT}}>出自 {o.from}</div>}
      </div>
    </div>
  );
};

/** 关键词标签: a coloured pill pops in at x, y; strike_at (fraction of the shot) crosses it out with a red X. */
const Tag: React.FC<P> = ({o, f, dur, start}) => {
  const k = pop(f);
  const c = col(o.color, COLORS.gold);
  const sf = o.strike_at !== undefined ? Math.round(o.strike_at * dur) - start : null;
  const s1 = sf === null ? 0 : lin(f, sf, sf + 5), s2 = sf === null ? 0 : lin(f, sf + 4, sf + 9);
  const size = o.size ?? 46;
  return (
    <div style={{position: 'absolute', left: o.x ?? 960, top: o.y ?? 300, transform: `translate(-50%, -50%) scale(${k}) rotate(${o.rotate ?? 0}deg)`}}>
      <div style={{position: 'relative', background: c, color: '#fff', fontFamily: FONT, fontWeight: 900, fontSize: size, letterSpacing: 3, padding: `${size * 0.18}px ${size * 0.6}px`,
        borderRadius: 999, border: `4px solid ${INK}`, boxShadow: '0 6px 0 rgba(43,43,51,.22)', whiteSpace: 'nowrap', filter: s2 > 0 ? `saturate(${1 - 0.7 * s2})` : undefined}}>
        {o.text}
        {sf !== null && s1 > 0 && <svg style={{position: 'absolute', inset: -12, width: 'calc(100% + 24px)', height: 'calc(100% + 24px)', overflow: 'visible'}} viewBox="0 0 100 100" preserveAspectRatio="none">
          <line x1={4} y1={8} x2={4 + 92 * s1} y2={8 + 84 * s1} stroke={RED} strokeWidth={9} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {s2 > 0 && <line x1={96} y1={8} x2={96 - 92 * s2} y2={8 + 84 * s2} stroke={RED} strokeWidth={9} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
        </svg>}
      </div>
    </div>
  );
};

/** 关系网: round name seals pop in one by one, then dashed red lines draw between them. */
const Ties: React.FC<P> = ({o, f}) => {
  const nodes: any[] = o.nodes ?? [];
  const by = Object.fromEntries(nodes.map((n, i) => [n.id ?? n.text, {...n, i}]));
  const st = o.stagger ?? 6;
  const linkAt = nodes.length * st + 4;
  const links: any[] = (o.links ?? []).map((l: any) => (typeof l === 'string' ? {a: l.split('-')[0], b: l.split('-')[1]} : l));
  const r = o.size ?? 54;
  return (
    <svg width="100%" height="100%" style={{position: 'absolute', inset: 0}} viewBox="0 0 1920 1080">
      {links.map((l, i) => {
        const a = by[l.a], b = by[l.b];
        if (!a || !b) return null;
        const q = lin(f, linkAt + i * 4, linkAt + i * 4 + 12);
        return <g key={i}>
          <line x1={a.x} y1={a.y} x2={a.x + (b.x - a.x) * q} y2={a.y + (b.y - a.y) * q} stroke={RED} strokeWidth={5} strokeDasharray="16 12" />
          {l.text && q >= 1 && <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 12} textAnchor="middle" fontFamily={FONT} fontWeight={700} fontSize={26} fill={RED}
            stroke="#fff" strokeWidth={6} paintOrder="stroke" opacity={lin(f, linkAt + i * 4 + 12, linkAt + i * 4 + 18)}>{l.text}</text>}
        </g>;
      })}
      {nodes.map((n, i) => {
        const k = pop(f - i * st, 11);
        if (f < i * st) return null;
        const c = col(n.color, RED);
        return <g key={i} transform={`translate(${n.x} ${n.y}) scale(${k})`}>
          <circle r={r} fill="#fff8f0" stroke={c} strokeWidth={7} />
          <circle r={r - 11} fill="none" stroke={c} strokeWidth={2} />
          <text textAnchor="middle" dominantBaseline="central" fontFamily={SERIF} fontWeight={900} fontSize={[...(n.text ?? '')].length > 1 ? r * 0.62 : r * 0.95} fill={c}>{n.text}</text>
          {n.label && <text y={r + 34} textAnchor="middle" fontFamily={FONT} fontWeight={700} fontSize={28} fill={INK} stroke="#fff" strokeWidth={6} paintOrder="stroke">{n.label}</text>}
        </g>;
      })}
    </svg>
  );
};

/** 逐笔书写: a big character is traced along its outline, then fills in with a glow. */
const Write: React.FC<P> = ({o, f}) => {
  const len = o.len ?? 36;
  const draw = Easing.inOut(Easing.cubic)(lin(f, 0, len));
  const fill = lin(f, len * 0.75, len + 8);
  const c = col(o.color, GOLD);
  const size = o.size ?? 420;
  return (
    <svg width="100%" height="100%" style={{position: 'absolute', inset: 0}} viewBox="0 0 1920 1080">
      <text x={o.x ?? 960} y={o.y ?? 470} textAnchor="middle" dominantBaseline="central" fontFamily={SERIF} fontWeight={900} fontSize={size}
        fill={c} fillOpacity={fill} stroke={INK} strokeWidth={size * 0.018} strokeDasharray={size * 14} strokeDashoffset={size * 14 * (1 - draw)}
        style={{filter: fill > 0 ? `drop-shadow(0 0 ${24 * fill}px ${c})` : undefined}}>{o.text}</text>
    </svg>
  );
};

/** 数字滚动: a number runs from → to (slow, fast, settle), label above, unit after. */
const Counter: React.FC<P> = ({o, f}) => {
  const len = o.len ?? 45;
  const e = Easing.inOut(Easing.cubic)(lin(f, 0, len));
  const from = o.from ?? 0, to = o.to ?? 100;
  // digits = decimals shown (default: as many as the target has, so 2.4 counts 0.0 → 2.4 and 790 stays whole)
  const digits = o.digits ?? ((String(to).split('.')[1] ?? '').length);
  const v = Number((from + (to - from) * e).toFixed(digits));
  const done = f >= len;
  const k = pop(f, 14);
  // hit: the final number lands like a blow (fx/hit.tsx); otherwise a small bump
  // hard: the final number also jumps up to 1.3× its counting size and stays there
  const sl = slam(f - len + 1);
  const bump = o.hit === 'hard' ? (done ? 1.3 + (sl.scale - 1) * 2 : 1) : o.hit === 'soft' ? (done ? sl.scale : 1) : done ? 1 + 0.12 * Math.exp(-(f - len) / 4) : 1;
  const gold = o.style === 'gold';
  return (
    <div style={{position: 'absolute', left: o.x ?? 960, top: o.y ?? 330, transform: `translate(-50%, -50%) scale(${k * bump})`, textAlign: 'center', fontFamily: SERIF}}>
      {o.label && <div style={{fontSize: 40, fontWeight: 800, color: gold ? '#ffe9b0' : INK, letterSpacing: 6, WebkitTextStroke: '0px',
        textShadow: gold ? '0 0 10px rgba(0,0,0,.8), 0 0 4px rgba(0,0,0,.8)' : '0 0 8px #fff, 0 0 8px #fff'}}>{o.label}</div>}
      <div style={{fontSize: o.size ?? 150, fontWeight: 900, color: col(o.color, GOLD), lineHeight: 1.05, fontVariantNumeric: 'tabular-nums',
        WebkitTextStroke: `6px ${INK}`, paintOrder: 'stroke fill', letterSpacing: 2, ...(gold ? {...goldText(o.size ?? 150), WebkitTextStroke: '0px'} : {})} as any}>
        {o.prefix ?? ''}{v.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits}).replace(/,/g, o.sep ?? '')}<span style={{fontSize: (o.size ?? 150) * 0.38, marginLeft: 8}}>{o.unit ?? ''}</span>
      </div>
    </div>
  );
};

/** 章节牌匾: a dark plaque with a gold rim drops in, a gloss sweeps across it once, a seal lands beside it. */
const Title: React.FC<P> = ({o, f}) => {
  const hit = o.hit && o.hit !== 'none';
  const k = hit ? 1 : Easing.out(Easing.back(1.6))(lin(f, 0, 12));   // hit: lands in place (fx/hit.tsx) instead of dropping in
  const sl = hit ? slam(f) : {scale: 1, blur: 0, opacity: 1};
  const sweep = lin(f, hit ? 6 : 12, hit ? 24 : 30);
  const gold = o.style === 'gold';
  const chars = [...(o.text ?? '')];
  // big enough to read as a chapter break: by length, 180 / 150 / 120; everything else scales with it
  // pos = "tl": a smaller plaque in the top-left corner, out of the way of a map (2026-12-14)
  const tl = o.pos === 'tl';
  const px = o.size ?? (tl ? 84 : chars.length <= 3 ? 180 : chars.length <= 5 ? 150 : 120);
  const u = px / 96;
  return (
    <div style={{position: 'absolute', left: tl ? 70 : 0, right: tl ? undefined : 0, top: o.y ?? (tl ? 50 : 170), display: 'flex', justifyContent: tl ? 'flex-start' : 'center',
      transform: `translateY(${(1 - k) * -160}px) scale(${sl.scale})`, opacity: hit ? sl.opacity : lin(f, 0, 5), filter: sl.blur > 0.1 ? `blur(${sl.blur.toFixed(1)}px)` : undefined}}>
      <div style={{position: 'relative', fontFamily: SERIF, fontWeight: 900, fontSize: px, lineHeight: 1.15, letterSpacing: px * 0.19, overflow: 'visible', textAlign: 'center',
        padding: `${22 * u}px ${70 * u}px ${18 * u}px`,
        ...(gold ? {} : {background: 'linear-gradient(#3a2a22, #22180f)', border: `${Math.round(6 * u)}px solid ${GOLD}`, outline: `${Math.round(3 * u)}px solid ${INK}`, borderRadius: 10 * u,
          color: GOLD, boxShadow: `0 ${12 * u}px 0 rgba(0,0,0,.25)`})}}>
        {!gold && <div style={{position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 4}}>
          <div style={{position: 'absolute', top: -40, bottom: -40, width: 120, left: `${-20 + sweep * 130}%`, transform: 'skewX(-20deg)',
            background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.55), transparent)', opacity: sweep > 0 && sweep < 1 ? 1 : 0}} />
        </div>}
        {gold ? <span style={goldText(px)}>{chars.join('')}</span> : chars.join('')}
        {o.sub && <div style={{fontSize: Math.max(30, px * 0.3), letterSpacing: px * 0.06, color: '#f6e7c1', textAlign: 'center', marginTop: 6 * u, fontWeight: 700,
          textShadow: gold ? '0 0 12px rgba(0,0,0,.85)' : undefined}}>{o.sub}</div>}
        {o.seal && <MiniSeal text={o.seal} f={f - 20} size={Math.round(86 * Math.min(u, 1.5))} style={{right: -46 * u, bottom: -40 * u}} />}  {/* seal pressed on the bottom-right corner */}
      </div>
    </div>
  );
};

/** Lines of a phrase and the type size that keeps it big: split at commas, sized by the longest line. */
export const bigLines = (text: string, size?: number) => {
  const lines = text.split(/[，,；;。]/).map((x) => x.trim()).filter(Boolean);
  const n = Math.max(...lines.map((l) => [...l].length), 1);
  const auto = n <= 4 ? 230 : n <= 6 ? 200 : n <= 8 ? 165 : 130;
  return {lines, px: size ?? auto};
};

/**
 * 大字飞入: the characters fly in one by one from right in front of the camera (huge, blurred, see-through) and slam
 * into place far away, overshooting a little; a long phrase breaks at its commas onto lines. Used for every 成语 line
 * (IdiomCard) and as an overlay for any short phrase that should hit hard.
 */
export const BigWords: React.FC<{text: string; src?: string; f: number; size?: number; stagger?: number; color?: string; y?: number; x?: number; hit?: string; gold?: boolean}> = (
  {text, src, f, size, stagger = 4, color, y = 430, x, hit, gold}) => {
  const {lines, px} = bigLines(text, size);
  // x: the centre of the block (2026-12-16, 用户：位置要有变化); none = across the frame, centred
  const box: React.CSSProperties = x === undefined ? {left: 0, right: 0} : {left: x, width: 'max-content'};
  const tx = x === undefined ? '0' : '-50%';
  let i = 0;
  const total = lines.reduce((a, l) => a + [...l].length, 0);
  if (hit && hit !== 'none') {
    // 重击: the whole phrase lands at once, from 1.3× in 4 frames, no bounce (fx/hit.tsx draws the flash and the ring)
    const sl = slam(f);
    const look = gold ? goldText(px) : {color: col(color, GOLD), WebkitTextStroke: `${Math.round(px * 0.045)}px ${INK}`, paintOrder: 'stroke fill', textShadow: `0 ${px * 0.05}px 0 rgba(43,43,51,.35)`};
    const fl = [sl.blur > 0.1 ? `blur(${sl.blur.toFixed(1)}px)` : '', (look as any).filter ?? ''].join(' ').trim();
    return (
      <div style={{position: 'absolute', ...box, top: y, transform: `translate(${tx}, -50%) scale(${sl.scale})`, opacity: sl.opacity, textAlign: 'center', fontFamily: SERIF, fontWeight: 900, lineHeight: 1.12}}>
        {lines.map((l, li) => <div key={li} style={{whiteSpace: 'nowrap', fontSize: px, letterSpacing: px * 0.08}}><span style={{...look, filter: fl || undefined} as any}>{l}</span></div>)}
        {src && <div style={{fontSize: 46, fontWeight: 800, color: gold ? '#ffe9b0' : INK, marginTop: 18, letterSpacing: 6, opacity: lin(f, 10, 20),
          textShadow: gold ? '0 0 12px rgba(0,0,0,.9), 0 0 4px rgba(0,0,0,.9)' : '0 0 10px #fff, 0 0 10px #fff, 0 0 4px #fff'}}>{src}</div>}
      </div>
    );
  }
  return (
    <div style={{position: 'absolute', ...box, top: y, transform: `translate(${tx}, -50%)`, textAlign: 'center', fontFamily: SERIF, fontWeight: 900, lineHeight: 1.12}}>
      {lines.map((l, li) => (
        <div key={li} style={{whiteSpace: 'nowrap'}}>
          {[...l].map((ch, j) => {
            const t = f - (i++) * stagger;
            if (t < 0) return <span key={j} style={{display: 'inline-block', fontSize: px, margin: `0 ${px * 0.04}px`, opacity: 0}}>{ch}</span>;
            const k = spring({frame: t, fps: FPS, config: {damping: 11, stiffness: 170, mass: 0.7}});
            const sc = 3.4 - 2.4 * k;   // from in front of the lens (3.4×) to its place; the spring overshoots below 1 on impact
            return <span key={j} style={{display: 'inline-block', fontSize: px, margin: `0 ${px * 0.04}px`, color: col(color, GOLD),
              transform: `scale(${sc})`, opacity: cl(t / 4), filter: `blur(${Math.max(0, (1 - k) * 14).toFixed(1)}px)`,
              WebkitTextStroke: `${Math.round(px * 0.045)}px ${INK}`, paintOrder: 'stroke fill', textShadow: `0 ${px * 0.05}px 0 rgba(43,43,51,.35)`} as any}>{ch}</span>;
          })}
        </div>
      ))}
      {src && <div style={{fontSize: 46, fontWeight: 800, color: INK, marginTop: 18, letterSpacing: 6, opacity: lin(f, total * stagger + 4, total * stagger + 14),
        textShadow: '0 0 10px #fff, 0 0 10px #fff, 0 0 4px #fff'}}>{src}</div>}
    </div>
  );
};
const BigWordsOverlay: React.FC<P> = ({o, f}) => <BigWords text={o.text ?? ''} src={o.src} f={f} size={o.size} stagger={o.stagger} color={o.color} y={o.y} hit={o.hit} gold={o.style === 'gold'} />;

export const TEXTS: Record<string, React.FC<P>> = {quote: Quote, profile: Profile, tag: Tag, ties: Ties, write: Write, counter: Counter, title: Title, bigwords: BigWordsOverlay};
