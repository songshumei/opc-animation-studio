// 白板图解模板（template = "whiteboard"，对应 B9 白板图解风）。
// 规则来自 stickman-video-director 的 B9 规范：白底、细黑手绘线、红灰强调；**一支笔**——全画面同一时刻只有一笔在长，
// 一笔画完抬笔、移过去再画下一笔，速度有快慢、有停顿；画好的东西可以像编辑软件那样被选中、拖动、对齐、松开。
// 他们的仓库没有可移植的 B9 渲染器（规范里自己说明了），这里是我们按规范独立写的。
//
// params:
//   items = [元素, …]   按书写顺序排；每个元素都会自动排进“一支笔”的队列（前一笔画完、抬笔移动后才开始）
//     公共字段：id?, at?（最早开始，镜头比例；用来对上旁白）, color?（"red" | "gray" | 色值）, lw?（线宽倍数）, speed?（倍数）, pause?（画完停多少秒）
//     line   {kind:"line", from:[x,y], to:[x,y]}
//     path   {kind:"path", pts:[[x,y],…]}（平滑曲线）| {kind:"path", d:"M… L… C… Q… Z"}（SVG 路径）
//     circle {kind:"circle", x, y, r, ry?}
//     rect   {kind:"rect", x, y, w, h}            手画方框（左上角起笔，一笔绕一圈）
//     arrow  {kind:"arrow", from, to, bend?}      bend = 弯曲（像素，正负表示两边）
//     cross / check / star / heart / cloud / bulb / clock / battery / coin / underline  {kind, x, y, s?, …}
//     figure {kind:"figure", x, y, s?, pose?, face?, dir?}   火柴人（圆头、u 形眼、小笑嘴）；x,y 是脚底
//            pose: stand wave point cheer shrug think sit walk run sad；face: smile plain sad shock worry happy
//     text   {kind:"text", text, x, y, size?, align?:"left"|"center"|"right", font?:"hand"|"sans"}  一个字一个字写
//   ops = [编辑操作, …]  在这些时段里笔停下
//     {kind:"drag", at, target:id | [id,…], by:[dx,dy], len?}        选中 → 拖动 → 落位 → 松开（len 秒，默认 0.9）
//     {kind:"resize", at, target, scale, len?}
//     {kind:"straighten", at, target}                                 手画框被拉直成规整方框
//     {kind:"erase", at, target}                                      擦掉（局部，有边界）
//     {kind:"retype", at, target, text}                               光标出现，退格删掉再打出新字
//   ink   = "#1c1c1c"  线色；paper = "#fbfbf8" 纸色
import React from 'react';
import {AbsoluteFill, staticFile} from 'remotion';
import {loadFont} from '@remotion/fonts';
import {FONT, SceneProps} from '../theme';
import {clamp, lerp, rnd} from './kit';
import {Item, Op, Pt, Sched, bboxOf, colorOf, cut, dist, opLen, penProgress, polyLen, schedule, seg, strokesOf} from './wbplan';

// 霞鹜文楷 Lite（OFL）：白板上的手写字
loadFont({family: 'LXGW WenKai', url: staticFile('fonts/LXGWWenKaiLite-Regular.ttf'), weight: '400'});

const Cursor: React.FC<{x: number; y: number}> = ({x, y}) => (
  <path d={`M${x},${y} l0,26 l7,-6 l5,11 l4,-2 l-5,-11 l9,0 Z`} fill="#fff" stroke="#111" strokeWidth={1.6} strokeLinejoin="round" />
);
const SelBox: React.FC<{b: [number, number, number, number]}> = ({b}) => {
  const [x0, y0, x1, y1] = b, H = 7;
  const hs: Pt[] = [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]];
  return <g><rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="none" stroke="#6aa5e0" strokeWidth={1.6} />
    {hs.map(([x, y], i) => <rect key={i} x={x - H / 2} y={y - H / 2} width={H} height={H} fill="#fff" stroke="#6aa5e0" strokeWidth={1.4} />)}</g>;
};

export const WhiteboardScene: React.FC<SceneProps> = ({f, dur, params}) => {
  const ink = params.ink ?? '#1c1c1c', paper = params.paper ?? '#fbfbf8';
  const items: Item[] = params.items ?? [];
  const ops: Op[] = params.ops ?? [];
  const durSec = dur / 30, t = f / 30;
  const {plan, act} = React.useMemo(() => schedule(items, ops, ink, durSec), [JSON.stringify(items), JSON.stringify(ops), ink, durSec]);
  const at = act(t);
  const ids = (o: Op) => (Array.isArray(o.target) ? o.target : [o.target]);
  const idxOf = (id: string) => items.findIndex((it) => it.id === id);
  // 每个元素此刻的位移 / 缩放 / 是否被擦掉；当前正在进行的操作（画 UI）
  const move = items.map(() => ({dx: 0, dy: 0, sc: 1, gone: 1, straight: 0}));
  let ui: React.ReactNode = null;
  for (const o of ops) {
    const t0 = o.at * durSec, L = opLen(o);
    if (t < t0) continue;
    const targets = ids(o).map(idxOf).filter((i) => i >= 0);
    const u = clamp((t - t0) / L);
    // 时间分配：0–18% 光标移过来并选中，18–80% 动作，80–100% 松开
    const act = clamp((u - 0.18) / 0.62), sm = act * act * (3 - 2 * act);
    for (const i of targets) {
      if (o.kind === 'drag' && o.by) { move[i].dx += o.by[0] * sm; move[i].dy += o.by[1] * sm; }
      if (o.kind === 'resize') move[i].sc *= lerp(1, o.scale ?? 1.2, sm);
      if (o.kind === 'erase') move[i].gone = 1 - sm;
      if (o.kind === 'straighten') move[i].straight = sm;
    }
    const drawn = targets.length && targets.every((i) => plan.some((q) => q.item === i && q.t1 <= t0 + 0.01));
    if (u < 1 && drawn) {
      const ss = targets.flatMap((i) => strokesOf(items[i], ink, i).map((s) => ({...s, pts: s.pts.map(([x, y]) => [x + move[i].dx, y + move[i].dy] as Pt)})));
      const b = bboxOf(ss);
      const c: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
      const arrive = clamp(u / 0.18);
      const cur: Pt = [lerp(c[0] + 160, c[0], arrive * arrive * (3 - 2 * arrive)), lerp(c[1] + 120, c[1], arrive * arrive * (3 - 2 * arrive))];
      const selected = u > 0.14 && u < 0.9 && o.kind !== 'erase';
      ui = <g>{selected && <SelBox b={b} />}{o.kind !== 'retype' && <Cursor x={cur[0]} y={cur[1]} />}</g>;
    }
  }
  // retype：文字内容随时间变化（先退格再打字），光标闪
  const textNow: Record<number, string> = {};
  let caret: {x: number; y: number; size: number} | null = null;
  for (const o of ops) if (o.kind === 'retype') {
    const i = idxOf(o.target as string); if (i < 0) continue;
    const t0 = o.at * durSec; if (t < t0) continue;
    const old = String(items[i].text), nu = String(o.text ?? '');
    const back = Math.floor((t - t0 - 0.4) / 0.07), typed = Math.floor((t - t0 - 0.4 - old.length * 0.07) / 0.12);
    textNow[i] = t - t0 < 0.4 ? old : back < old.length ? [...old].slice(0, old.length - back).join('') : [...nu].slice(0, Math.max(0, typed)).join('');
    const sz = items[i].size ?? 46, wch = [...textNow[i]].reduce((w, c) => w + (/[\u0000-\u00ff]/.test(c) ? sz * 0.55 : sz), 0);
    if (t - t0 < opLen(o)) caret = {x: items[i].x + wch, y: items[i].y, size: sz};
  }
  // 画
  const paths: React.ReactNode[] = [];
  const texts: Record<number, {s: Sched; vis: number}[]> = {};
  plan.forEach((s, k) => {
    if (t < s.t0) return;
    const m = move[s.item];
    if (m.gone <= 0.001) return;
    if (s.stroke.kind === 'glyph') { (texts[s.item] ??= []).push({s, vis: clamp((at - s.a0) / (s.a1 - s.a0))}); return; }
    let pts = s.stroke.pts;
    if (m.straight > 0 && items[s.item].kind === 'rect') {
      const it = items[s.item];
      const clean: Pt[] = [[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h], [it.x, it.y]].flatMap((q, j, a) => (j ? seg(a[j - 1] as Pt, q as Pt, 12).slice(1) : [q as Pt]));
      // 两条线按“走过的长度比例”一一对应，再插值：拉直时角不会被切掉
      const total = polyLen(pts);
      let acc = 0;
      pts = pts.map((q, j) => {
        if (j) acc += dist(pts[j - 1], q);
        const c = cut(clean, Math.max(1e-6, acc / total));
        const e = c[c.length - 1];
        return [lerp(q[0], e[0], m.straight), lerp(q[1], e[1], m.straight)] as Pt;
      });
    }
    const u = at >= s.a1 ? 1 : penProgress((at - s.a0) / (s.a1 - s.a0), k);
    const vis = cut(pts, u);
    if (vis.length < 2) return;
    const it = items[s.item];
    const cx = it.x ?? 960, cy = it.y ?? 540;
    const tf = `translate(${m.dx},${m.dy})` + (m.sc !== 1 ? ` translate(${cx},${cy}) scale(${m.sc}) translate(${-cx},${-cy})` : '');
    paths.push(<path key={k} d={'M' + vis.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')} transform={tf} opacity={m.gone}
      stroke={s.stroke.color} strokeWidth={s.stroke.w} fill="none" strokeLinecap="round" strokeLinejoin="round" />);
  });
  const textNodes = Object.entries(texts).map(([iStr, gl]) => {
    const i = Number(iStr), it = items[i], m = move[i];
    const size = it.size ?? 46;
    const font = it.font === 'sans' ? FONT : '"LXGW WenKai", "Noto Sans SC", sans-serif';
    const full = textNow[i] ?? [...String(it.text)].slice(0, gl.filter((g) => g.vis >= 1).length).join('');
    const writing = textNow[i] === undefined ? gl.find((g) => g.vis < 1) : undefined;
    return (
      <text key={'t' + i} x={it.x + m.dx} y={it.y + m.dy} fontSize={size * m.sc} fill={colorOf(it.color, ink)} opacity={m.gone}
        fontFamily={font} fontWeight={400} textAnchor={it.align === 'center' ? 'middle' : it.align === 'right' ? 'end' : 'start'}>
        {full}
        {writing && <tspan opacity={writing.vis}>{writing.s.stroke.ch}</tspan>}
      </text>
    );
  });
  const blink = caret && Math.floor(t * 2.5) % 2 === 0;
  return (
    <AbsoluteFill style={{background: paper}}>
      <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', inset: 0}}>
        {paths}
        {textNodes}
        {caret && blink && <line x1={caret.x + 4} y1={caret.y - caret.size * 0.8} x2={caret.x + 4} y2={caret.y + caret.size * 0.15} stroke="#333" strokeWidth={2} />}
        {ui}
      </svg>
    </AbsoluteFill>
  );
};
