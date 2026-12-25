/**
 * 积木「设备连线」（模板 iot，2026-12-25，科技题材）：几个设备图标连成一条链，数据小光点沿着线跑过去；
 * 设备可以一个个亮起、头上冒 Wi-Fi 波纹；手机上可以弹出一条消息。
 *
 * params（时间都是镜头的几分之几）：
 *   nodes = [{id = "s", icon = "sensor", label = "温度传感器", x = 300, y = 560, in = 0, at = 0.1, wifi = false, size = 1}, ...]
 *       icon：lamp 台灯 | pot 花盆 | lock 门锁 | sensor 传感器 | chip 模块 | router 路由器 | cloud 云 | phone 手机 | pc 电脑
 *       in = 这一刻出现（不写 = 开镜就在）；at = 这一刻亮起（不写 = 开镜就亮）；wifi = 亮起后头上冒波纹
 *   links = [["s", "c"], ["c", "r", 0.3], ...]      连线（第三项 = 这一刻画出来，不写 = 开镜就有）
 *   path = ["s", "c", "r", "p"]   数据光点走的路线；flowAt / flowLen（默认 0.25）一颗光点走完全程；flowN = 3 颗，一颗接一颗
 *   msg = {text = "23.5℃", sub = "客厅温度", at = 0.7}   手机上弹出的消息（链上第一个 phone）
 *   done = false / doneAt         整条链全亮（线变亮、光点一直跑）
 * 运镜锚点：每个设备的 id 和 label（2D 运镜按 nodes 的 x、y 找）
 */
import React from 'react';
import {AbsoluteFill, Easing} from 'remotion';
import {clamp01} from './three/kit';
import {FONT, SceneProps} from './theme';
import {MONO} from './code';

const ease = Easing.inOut(Easing.cubic);
const CY = '#38c8ff';

type N = {id: string; icon: string; label?: string; x: number; y: number; in?: number; at?: number; wifi?: boolean; size?: number};

/** Line icons in a 100 × 100 box, centred on 0, 0. */
const Icon: React.FC<{icon: string; on: number; t: number; f: number; msg?: {text: string; sub?: string; k: number}}> = ({icon, on, f, msg}) => {
  const st = {fill: 'none', stroke: on > 0.5 ? '#e8f6ff' : '#5d6b86', strokeWidth: 4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const};
  const warm = `rgba(255,214,120,${0.55 * on})`;
  switch (icon) {
    case 'lamp':
      return <g {...st}>
        <path d="M-26 40 H26" /><path d="M0 40 V10 L-18 -18" /><path d="M-38 -10 L-8 -40 L8 -24 Z" fill={on > 0.5 ? '#ffd878' : 'none'} />
        {on > 0.05 && <path d="M-22 -8 L-46 30 L4 30 Z" fill={warm} stroke="none" />}
      </g>;
    case 'pot':
      return <g {...st}>
        <path d="M-24 8 H24 L18 42 H-18 Z" /><path d="M0 8 V-20" /><path d="M0 -8 C-20 -12 -26 -28 -22 -38 C-8 -34 0 -24 0 -8" fill={on > 0.5 ? '#3bd16f' : 'none'} />
        <path d="M0 -16 C16 -20 24 -34 20 -42 C6 -38 0 -30 0 -16" fill={on > 0.5 ? '#3bd16f' : 'none'} />
      </g>;
    case 'lock':
      return <g {...st}>
        <rect x={-26} y={-6} width={52} height={44} rx={6} fill={on > 0.5 ? 'rgba(56,200,255,.25)' : 'none'} /><path d="M-16 -6 V-20 A16 16 0 0 1 16 -20 V-6" /><circle cx={0} cy={14} r={5} /><path d="M0 19 V28" />
      </g>;
    case 'sensor':
      return <g {...st}>
        <rect x={-30} y={-18} width={60} height={36} rx={4} fill={on > 0.5 ? 'rgba(56,200,255,.18)' : 'none'} /><circle cx={-10} cy={0} r={8} /><path d="M8 -6 H22 M8 6 H22" />
        <path d="M-20 18 V36 M-8 18 V36 M4 18 V36" /><text x={0} y={-28} textAnchor="middle" fontFamily={FONT} fontSize={18} fill={st.stroke} stroke="none">°C</text>
      </g>;
    case 'chip':
      return <g {...st}>
        <rect x={-30} y={-40} width={60} height={80} rx={4} fill="#15223b" /><rect x={-24} y={-14} width={48} height={48} rx={2} fill={on > 0.5 ? '#c3c8d0' : '#5d6b86'} stroke="none" />
        <path d="M-22 -34 H22 V-28 H-22 V-22 H22" strokeWidth={3} stroke="#e0ad45" />
        {[-30, -18, -6, 6, 18, 30].map((y) => <path key={y} d={`M-36 ${y} H-30 M30 ${y} H36`} strokeWidth={3} stroke="#e0ad45" />)}
      </g>;
    case 'router':
      return <g {...st}>
        <rect x={-38} y={4} width={76} height={30} rx={8} fill={on > 0.5 ? 'rgba(56,200,255,.18)' : 'none'} /><path d="M-24 4 L-30 -34 M24 4 L30 -34" />
        {[-20, -8, 4].map((x, i) => <circle key={x} cx={x} cy={19} r={3} fill={on > 0.5 && Math.floor(f / 4 + i) % 3 ? '#3bd16f' : 'none'} />)}
      </g>;
    case 'cloud':
      return <g {...st}><path d="M-30 24 H32 A18 18 0 0 0 30 -10 A26 26 0 0 0 -18 -14 A20 20 0 0 0 -30 24 Z" fill={on > 0.5 ? 'rgba(56,200,255,.18)' : 'none'} /></g>;
    case 'pc':
      return <g {...st}><rect x={-40} y={-32} width={80} height={52} rx={4} fill={on > 0.5 ? 'rgba(56,200,255,.18)' : 'none'} /><path d="M-14 38 H14 M0 20 V38" /></g>;
    case 'phone': {
      const k = msg?.k ?? 0;
      return <g>
        <rect x={-46} y={-86} width={92} height={172} rx={14} fill="#0d1322" stroke={st.stroke} strokeWidth={4} />
        <rect x={-38} y={-72} width={76} height={140} rx={6} fill={on > 0.5 ? '#16233d' : '#0f1626'} />
        <path d="M-10 -79 H10" stroke={st.stroke} strokeWidth={3} strokeLinecap="round" />
        {msg && k > 0 && (
          <g transform={`translate(0 ${-40 + (1 - k) * -30})`} opacity={k}>
            <rect x={-34} y={-22} width={68} height={86} rx={8} fill="#f4f8ff" />
            <text x={0} y={22} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={msg.text.length > 5 ? 17 : 22} fill="#0b1020">{msg.text}</text>
            {msg.sub && <text x={0} y={-4} textAnchor="middle" fontFamily={FONT} fontSize={11} fill="#5a6680">{msg.sub}</text>}
            <circle cx={0} cy={46} r={6} fill="#3bd16f" />
          </g>
        )}
      </g>;
    }
    default:
      return <g {...st}><circle r={30} /></g>;
  }
};

export const IotScene: React.FC<SceneProps> = ({f, dur, params: P0}) => {
  const p = P0 ?? {};
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const nodes: N[] = Array.isArray(p.nodes) ? p.nodes : [];
  const byId: Record<string, N> = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const links: any[] = Array.isArray(p.links) ? p.links : [];
  const path: string[] = (Array.isArray(p.path) ? p.path : []).filter((id: string) => byId[id]);
  const done = p.done === true ? 1 : p.doneAt !== undefined ? ease(clamp01((t - p.doneAt) / 0.08)) : 0;
  const inK = (n: N) => (n.in === undefined ? 1 : ease(clamp01((t - n.in) / 0.06)));
  const onK = (n: N) => (n.at === undefined ? 1 : clamp01((t - n.at) / 0.04));

  // the data packets
  const segs = path.slice(1).map((id, i) => [byId[path[i]], byId[id]]);
  const lens = segs.map(([a, b]) => Math.hypot(b.x - a.x, b.y - a.y));
  const totalLen = lens.reduce((x, y) => x + y, 0) || 1;
  const pointAt = (u: number) => {   // 0..1 along the whole path
    let d = u * totalLen;
    for (let i = 0; i < segs.length; i++) {
      if (d <= lens[i] || i === segs.length - 1) {
        const k = Math.min(1, d / Math.max(1, lens[i]));
        const [a, b] = segs[i];
        return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k];
      }
      d -= lens[i];
    }
    return [0, 0];
  };
  const flowLen = p.flowLen ?? 0.25, flowN = p.flowN ?? 3;
  const packets: number[][] = [];
  if (p.flowAt !== undefined && segs.length) {
    for (let i = 0; i < flowN; i++) {
      const u = (t - p.flowAt - i * flowLen * 0.3) / flowLen;
      if (u > 0 && u < 1) packets.push(pointAt(ease(u)));
    }
  }
  if (done > 0 && segs.length) for (let i = 0; i < 4; i++) packets.push(pointAt(((f / 70) + i / 4) % 1));
  // which node the head packet has reached: it lights as the packet arrives
  const reach = (id: string) => {
    if (p.flowAt === undefined) return 0;
    const i = path.indexOf(id);
    if (i < 0) return 0;
    const u = lens.slice(0, i).reduce((x, y) => x + y, 0) / totalLen;
    const tt = p.flowAt + flowLen * (u === 0 ? 0 : u);   // eased path: close enough
    return clamp01((t - tt) / 0.03);
  };

  const phone = nodes.find((n) => n.icon === 'phone');
  const msg = p.msg ? {text: String(p.msg.text ?? ''), sub: p.msg.sub, k: ease(clamp01((t - (p.msg.at ?? 0)) / 0.06))} : undefined;

  return (
    <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 40%, #142038 0%, #0a0f1c 65%, #05080f 100%)'}}>
      <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute'}}>
        <defs>
          <pattern id="iotgrid" width={60} height={60} patternUnits="userSpaceOnUse"><path d="M60 0 H0 V60" fill="none" stroke="#14233b" strokeWidth={1.5} /></pattern>
          <radialGradient id="iotpk"><stop offset="0" stopColor="#ffffff" /><stop offset="0.35" stopColor={CY} /><stop offset="1" stopColor={CY} stopOpacity={0} /></radialGradient>
        </defs>
        <rect width={1920} height={1080} fill="url(#iotgrid)" opacity={0.7} />
        {links.map((l, i) => {
          const a = byId[l[0]], b = byId[l[1]];
          if (!a || !b) return null;
          const k = l[2] === undefined ? 1 : ease(clamp01((t - l[2]) / 0.08));
          const vis = Math.min(inK(a), inK(b));
          if (k <= 0 || vis <= 0) return null;
          const x2 = a.x + (b.x - a.x) * k, y2 = a.y + (b.y - a.y) * k;
          const lit = Math.max(done, Math.min(reach(l[0]), reach(l[1])));
          return <g key={i} opacity={vis}>
            <line x1={a.x} y1={a.y} x2={x2} y2={y2} stroke={CY} strokeOpacity={0.25 + 0.5 * lit} strokeWidth={10} strokeLinecap="round" />
            <line x1={a.x} y1={a.y} x2={x2} y2={y2} stroke="#bfefff" strokeWidth={3} strokeDasharray="14 14" strokeDashoffset={-f * 2} strokeOpacity={0.5 + 0.5 * lit} />
          </g>;
        })}
        {packets.map(([x, y], i) => <circle key={'p' + i} cx={x} cy={y} r={26} fill="url(#iotpk)" />)}
        {nodes.map((n) => {
          const k = inK(n);
          if (k <= 0) return null;
          const on = Math.max(onK(n), reach(n.id), done);
          const s = (n.size ?? 1) * (n.icon === 'phone' ? 1.5 : 1.25) * (0.6 + 0.4 * k);
          const R = 78 * (n.size ?? 1) * (n.icon === 'phone' ? 1.75 : 1);
          return (
            <g key={n.id} transform={`translate(${n.x} ${n.y})`} opacity={k}>
              <circle r={R} fill={`rgba(56,200,255,${0.08 + 0.16 * on})`} stroke={CY} strokeOpacity={0.25 + 0.6 * on} strokeWidth={3} />
              {on > 0.05 && <circle r={R + 10} fill="none" stroke={CY} strokeOpacity={0.35 * on} strokeWidth={10} style={{filter: 'blur(6px)'}} />}
              <g transform={`scale(${s})`}><Icon icon={n.icon} on={on} t={t} f={f} msg={n === phone ? msg : undefined} /></g>
              {n.wifi && on > 0.5 && [0, 1, 2].map((i) => {
                const ph = ((f / 45) + i / 3) % 1;
                return <path key={i} d={`M${-30 - ph * 40} ${-110 - ph * 30} A${50 + ph * 55} ${50 + ph * 55} 0 0 1 ${30 + ph * 40} ${-110 - ph * 30}`} fill="none" stroke={CY} strokeWidth={6} strokeLinecap="round" opacity={(1 - ph) * on} />;
              })}
              {n.label && <text y={R + 52} textAnchor="middle" fontFamily={FONT} fontWeight={700} fontSize={38} fill={on > 0.5 ? '#e8f6ff' : '#7d8aa6'}>{n.label}</text>}
            </g>
          );
        })}
      </svg>
      {p.caption && <div style={{position: 'absolute', left: 0, right: 0, top: 70, textAlign: 'center', fontFamily: MONO, color: '#8fb3d9', fontSize: 30}}>{p.caption}</div>}
    </AbsoluteFill>
  );
};
