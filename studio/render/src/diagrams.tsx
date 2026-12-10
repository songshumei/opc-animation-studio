/**
 * 2D 图解模板（2026-12-07）：
 *   timeline 时间轴：周朝八百年，西周 / 东周，春秋 / 战国；可以只亮某一段、插一根年份标记
 *   chat     群聊：手机聊天界面，“某某已加入群聊”、群员发言、变灰的群员（家族群比喻）
 *   zongfa   宗法树：大宗一路往下传，小宗分出去，一层套一层
 */
import React from 'react';
import {AbsoluteFill, Easing, spring} from 'remotion';
import {C, FONT, FPS, SERIF, lerp, prog, SceneProps} from './theme';

const Svg: React.FC<{children: React.ReactNode; bg?: string}> = ({children, bg}) => (
  <AbsoluteFill style={{background: bg ?? C.ink}}>
    <svg viewBox="0 0 1920 1080" width="100%" height="100%">{children}</svg>
  </AbsoluteFill>
);
const yr = (y: number) => (y < 0 ? `前${-y}` : `${y}`);

// ---------------- timeline ----------------
type Band = {id: string; label: string; from: number; to: number; sub?: string; color?: string};
const BANDS: Band[] = [
  {id: 'xizhou', label: '西周', from: -1046, to: -771, sub: '都城在西：镐京', color: C.zhou},
  {id: 'dongzhou', label: '东周', from: -770, to: -256, sub: '都城在东：洛邑', color: C.jade},
];
const SUBS: Band[] = [
  {id: 'chunqiu', label: '春秋', from: -770, to: -476, color: '#5fb3a3'},
  {id: 'zhanguo', label: '战国', from: -475, to: -256, color: '#2f7f72'},
];

/** params: bands / subs (override), show = ids to show (default: all bands; subs only if listed or showSubs),
 *  focus = id to light up (others dim), marker = {year, label}, title */
export const Timeline: React.FC<SceneProps> = ({f, dur, params}) => {
  const bands: Band[] = params.bands ?? BANDS;
  const subs: Band[] = params.subs ?? SUBS;
  const show: string[] | undefined = params.show;
  const showSubs = params.showSubs ?? (show ? subs.some((s) => show.includes(s.id)) : false);
  const x0 = 200, x1 = 1720, a0 = params.axis?.[0] ?? -1080, a1 = params.axis?.[1] ?? -220;
  const X = (y: number) => x0 + ((y - a0) / (a1 - a0)) * (x1 - x0);
  const grow = prog(f, 0, dur * 0.3, Easing.out(Easing.cubic));
  const focus: string | undefined = params.focus;
  const pop = (i: number, base = 0.12) => spring({frame: f - dur * (base + i * 0.12), fps: FPS, config: {damping: 14}});
  const subK = prog(f, dur * (params.subsAt ?? 0.45), dur * ((params.subsAt ?? 0.45) + 0.15));
  const marker = params.marker as {year: number; label?: string; at?: number} | undefined;
  const mk = marker ? spring({frame: f - dur * (marker.at ?? 0.5), fps: FPS, config: {damping: 12}}) : 0;
  return (
    <Svg bg={C.ink}>
      <defs>
        <linearGradient id="tlbg" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#141c34" />
          <stop offset="1" stopColor="#070a14" />
        </linearGradient>
      </defs>
      <rect width={1920} height={1080} fill="url(#tlbg)" />
      <text x={960} y={170} textAnchor="middle" fontFamily={SERIF} fontSize={64} fontWeight={700} fill={C.gold}>{params.title ?? '周朝 · 约八百年'}</text>
      {/* axis */}
      <line x1={x0} y1={560} x2={lerp(x0, x1, grow)} y2={560} stroke={C.hair} strokeWidth={3} />
      {[-1000, -900, -800, -700, -600, -500, -400, -300].map((y) => (
        <g key={y} opacity={grow > (X(y) - x0) / (x1 - x0) ? 0.7 : 0}>
          <line x1={X(y)} y1={552} x2={X(y)} y2={568} stroke={C.hair} strokeWidth={2} />
          <text x={X(y)} y={600} textAnchor="middle" fontFamily={FONT} fontSize={22} fill={C.grey}>{yr(y)}</text>
        </g>
      ))}
      {bands.map((b, i) => {
        if (show && !show.includes(b.id)) return null;
        const k = pop(i);
        const dim = focus && focus !== b.id ? 0.3 : 1;
        const w = (X(b.to) - X(b.from)) * Math.min(1, k);
        return (
          <g key={b.id} opacity={Math.min(1, k * 1.4) * dim}>
            <rect x={X(b.from)} y={410} width={w} height={120} rx={14} fill={b.color ?? C.zhou} opacity={0.9} />
            <text x={X(b.from) + 28} y={490} fontFamily={SERIF} fontSize={60} fontWeight={800} fill={C.ink}>{b.label}</text>
            <text x={X(b.from) + 28} y={380} fontFamily={FONT} fontSize={26} fill={C.paper}>{yr(b.from)} — {yr(b.to)}　约 {b.to - b.from} 年</text>
            {b.sub && <text x={X(b.from) + 28} y={650} fontFamily={FONT} fontSize={32} fontWeight={600} fill={b.color ?? C.zhou}>{b.sub}</text>}
          </g>
        );
      })}
      {showSubs && subs.map((b, i) => {
        if (show && !show.includes(b.id) && !params.showSubs) return null;
        const dim = focus && focus !== b.id ? 0.3 : 1;
        return (
          <g key={b.id} opacity={subK * dim} transform={`translate(0 ${(1 - subK) * 30})`}>
            <rect x={X(b.from) + 4} y={700} width={X(b.to) - X(b.from) - 8} height={86} rx={12} fill={b.color} />
            <text x={(X(b.from) + X(b.to)) / 2} y={758} textAnchor="middle" fontFamily={SERIF} fontSize={44} fontWeight={800} fill={C.ink}>{b.label}</text>
            <text x={(X(b.from) + X(b.to)) / 2} y={830} textAnchor="middle" fontFamily={FONT} fontSize={24} fill={C.paper}>约 {b.to - b.from} 年</text>
          </g>
        );
      })}
      {marker && mk > 0.01 && (
        <g transform={`translate(${X(marker.year)} 0)`} opacity={Math.min(1, mk)}>
          <line x1={0} y1={310 - 20 * mk} x2={0} y2={880} stroke={C.vermilion} strokeWidth={5} strokeDasharray="14 8" />
          <rect x={-150} y={236 - 20 * mk} width={300} height={74} rx={12} fill={C.vermilion} />
          <text x={0} y={284 - 20 * mk} textAnchor="middle" fontFamily={SERIF} fontSize={34} fontWeight={800} fill={C.white}>{marker.label ?? yr(marker.year)}</text>
        </g>
      )}
    </Svg>
  );
};

// ---------------- chat ----------------
type Msg = {who?: string; text: string; at?: number; sys?: boolean; grey?: boolean; color?: string};
const AV = ['#e8823f', '#3fa391', '#c9a23f', '#7a8ad8', '#cf3d2e', '#9a6ad0', '#5a9a4a'];
const hash = (s: string) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0);

/** params: title (group name), count (member count), msgs = [{who, text, at, sys, grey}], fade = 0..1 when the
 *  whole group goes grey (members drifting away) */
export const Chat: React.FC<SceneProps> = ({f, dur, params}) => {
  const msgs: Msg[] = params.msgs ?? [];
  const shown = msgs.map((m, i) => ({...m, k: spring({frame: f - dur * (m.at ?? 0.08 + i * 0.12), fps: FPS, config: {damping: 15}})})).filter((m) => m.k > 0.01);
  const H = (m: Msg) => (m.sys ? 74 : 132);
  const total = shown.reduce((a, m) => a + H(m) * Math.min(1, m.k), 0);
  const scroll = Math.max(0, total - 700);
  const grey = params.fadeAt !== undefined ? prog(f, dur * params.fadeAt, dur * (params.fadeAt + 0.3)) : 0;
  let y = 0;
  return (
    <AbsoluteFill style={{background: 'radial-gradient(circle at 50% 40%, #1c2440, #070a14)', alignItems: 'center', justifyContent: 'center'}}>
      <div style={{width: 760, height: 980, borderRadius: 46, background: '#11151f', border: '3px solid #2a3044', boxShadow: '0 30px 80px rgba(0,0,0,.6)', overflow: 'hidden', position: 'relative', fontFamily: FONT,
        filter: `grayscale(${grey})`}}>
        <div style={{height: 112, background: '#181d2a', display: 'flex', alignItems: 'center', justifyContent: 'center', borderBottom: '2px solid #262c3c'}}>
          <span style={{color: C.paper, fontSize: 36, fontWeight: 700}}>{params.title ?? '天下'}</span>
          {params.count !== undefined && <span style={{color: C.grey, fontSize: 30, marginLeft: 12}}>（{params.count}）</span>}
        </div>
        <div style={{position: 'absolute', top: 132, left: 0, right: 0, transform: `translateY(${-scroll}px)`}}>
          {shown.map((m, i) => {
            const top = y;
            y += H(m) * Math.min(1, m.k);
            const o = Math.min(1, m.k * 1.3);
            if (m.sys)
              return (
                <div key={i} style={{position: 'absolute', top, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: o}}>
                  <span style={{background: '#232838', color: m.color ?? '#9aa0b4', fontSize: 28, padding: '8px 22px', borderRadius: 12}}>{m.text}</span>
                </div>
              );
            const who = m.who ?? '';
            const av = m.color ?? AV[hash(who) % AV.length];
            return (
              <div key={i} style={{position: 'absolute', top, left: 30, right: 30, display: 'flex', gap: 18, opacity: o * (m.grey ? 0.45 : 1), transform: `translateX(${(1 - Math.min(1, m.k)) * -40}px)`,
                filter: m.grey ? 'grayscale(1)' : undefined}}>
                <div style={{width: 84, height: 84, borderRadius: 18, background: av, color: '#141820', fontSize: 40, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontFamily: SERIF}}>
                  {[...who][0] ?? '?'}
                </div>
                <div>
                  <div style={{color: C.grey, fontSize: 24, marginBottom: 6}}>{who}</div>
                  <div style={{background: '#262c3e', color: C.paper, fontSize: 34, padding: '12px 22px', borderRadius: 14, maxWidth: 520, whiteSpace: 'nowrap'}}>{m.text}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------- zongfa ----------------
type Node = {id: string; label: string; sub?: string; parent?: string; kind?: 'da' | 'xiao'; at?: number};
const ZONGFA: Node[] = [
  {id: 'tz', label: '天子', sub: '天下最大的大宗', kind: 'da', at: 0.05},
  {id: 'tz2', label: '下一代天子', sub: '嫡长子继承', parent: 'tz', kind: 'da', at: 0.2},
  {id: 'zh1', label: '诸侯', sub: '其他儿子：分出去', parent: 'tz', kind: 'xiao', at: 0.3},
  {id: 'zh2', label: '诸侯', sub: '小宗', parent: 'tz', kind: 'xiao', at: 0.34},
  {id: 'zh1a', label: '下一代诸侯', sub: '嫡长子继承', parent: 'zh1', kind: 'da', at: 0.5},
  {id: 'qd1', label: '卿大夫', sub: '再分出去', parent: 'zh1', kind: 'xiao', at: 0.58},
  {id: 'qd2', label: '卿大夫', parent: 'zh1', kind: 'xiao', at: 0.62},
  {id: 'zh2a', label: '下一代诸侯', parent: 'zh2', kind: 'da', at: 0.54},
  {id: 'qd3', label: '卿大夫', parent: 'zh2', kind: 'xiao', at: 0.66},
];

/** params: nodes (override), title, legend (default on) */
export const Zongfa: React.FC<SceneProps> = ({f, dur, params}) => {
  const nodes: Node[] = params.nodes ?? ZONGFA;
  const depth = (n: Node): number => (n.parent ? 1 + depth(nodes.find((m) => m.id === n.parent)!) : 0);
  const levels: Node[][] = [];
  nodes.forEach((n) => (levels[depth(n)] ??= []).push(n));
  const pos: Record<string, [number, number]> = {};
  const rowH = Math.min(240, 620 / Math.max(1, levels.length - 1)); // deep trees (5+ generations) still clear the subtitles
  levels.forEach((row, d) => row.forEach((n, i) => (pos[n.id] = [((i + 0.5) / row.length) * 1720 + 100, 260 + d * rowH])));
  const k = (n: Node) => spring({frame: f - dur * (n.at ?? 0.1), fps: FPS, config: {damping: 14}});
  return (
    <Svg bg={C.ink}>
      <text x={960} y={140} textAnchor="middle" fontFamily={SERIF} fontSize={60} fontWeight={800} fill={C.gold}>{params.title ?? '宗法：谁接班，一出生就定了'}</text>
      {nodes.filter((n) => n.parent).map((n) => {
        const [x, y] = pos[n.id], [px, py] = pos[n.parent!];
        const kk = Math.min(1, k(n));
        return <path key={'l' + n.id} d={`M ${px} ${py + 60} C ${px} ${py + 130}, ${x} ${y - 130}, ${lerp(px, x, kk)} ${lerp(py + 60, y - 60, kk)}`} fill="none"
          stroke={n.kind === 'da' ? C.vermilion : C.hair} strokeWidth={n.kind === 'da' ? 7 : 4} strokeDasharray={n.kind === 'da' ? undefined : '12 10'} opacity={kk} />;
      })}
      {nodes.map((n) => {
        const [x, y] = pos[n.id];
        const kk = k(n);
        const da = n.kind !== 'xiao';
        return (
          <g key={n.id} transform={`translate(${x} ${y}) scale(${Math.min(1.05, kk)})`} opacity={Math.min(1, kk * 1.5)}>
            <rect x={-150} y={-60} width={300} height={120} rx={18} fill={da ? C.vermilion : '#232a40'} stroke={da ? C.gold : C.hair} strokeWidth={3} />
            <text x={0} y={n.sub ? -4 : 14} textAnchor="middle" fontFamily={SERIF} fontSize={42} fontWeight={800} fill={C.white}>{n.label}</text>
            {n.sub && <text x={0} y={38} textAnchor="middle" fontFamily={FONT} fontSize={24} fill={da ? '#ffe0c0' : C.grey}>{n.sub}</text>}
          </g>
        );
      })}
      {params.legend !== false && (
        <g transform="translate(1500 196)" opacity={prog(f, dur * 0.7, dur * 0.8)}>
          <line x1={0} y1={-10} x2={60} y2={-10} stroke={C.vermilion} strokeWidth={7} />
          <text x={74} y={0} fontFamily={FONT} fontSize={28} fill={C.paper}>大宗：接着当家</text>
          <line x1={0} y1={34} x2={60} y2={34} stroke={C.hair} strokeWidth={4} strokeDasharray="12 10" transform="translate(-260 -44)" />
          <text x={-186} y={0} fontFamily={FONT} fontSize={28} fill={C.paper}>小宗：分出去</text>
        </g>
      )}
    </Svg>
  );
};
