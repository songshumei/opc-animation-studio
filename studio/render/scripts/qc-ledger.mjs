// 白板镜头的笔画账本质检：node scripts/qc-ledger.mjs <shots.json>
// shots.json: [{id, spec}]（spec 和渲染用的同一份）。只看 template = "whiteboard" 的镜头，不渲染、不开浏览器。
// 输出 JSON：[{id, strokes, max_pens, overlaps, finish, dur, overflow, drags, ops_bad, gaps}]
//   max_pens  同一时刻在长的笔画数（必须是 1）
//   overflow  最后一笔画完时已经过了镜头末尾前 0.3 秒
//   ops_bad   编辑操作开始时目标还没画完 / 目标 id 不存在
//   gaps      画面进行中超过 2 秒既没有笔在动、也没有编辑操作的空档（B9 的停滞线）
import {build} from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const shots = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).filter((s) => s.spec?.template === 'whiteboard');
if (!shots.length) { console.log('[]'); process.exit(0); }

const here = path.dirname(fileURLToPath(import.meta.url));   // (URL .pathname is '/C:/…' on Windows)
const tmp = path.join(os.tmpdir(), `qc-wbplan-${process.pid}.mjs`);
await build({entryPoints: [path.join(here, '../src/motion/wbplan.ts')], bundle: true, format: 'esm', platform: 'node', outfile: tmp, logLevel: 'silent'});
const {schedule, opLen} = await import(pathToFileURL(tmp).href);
fs.rmSync(tmp, {force: true});

const r2 = (x) => Math.round(x * 100) / 100;
const out = [];
for (const {id, spec} of shots) {
  const p = spec.params ?? {};
  const items = p.items ?? [], ops = p.ops ?? [];
  const dur = spec.dur / 30;
  const {plan} = schedule(items, ops, p.ink ?? '#1c1c1c', dur);

  // 同时在长的笔画：按笔的实际走时（a0/a1）扫一遍；首尾相接不算重叠
  const ev = plan.flatMap((s, i) => [[s.a0, 1, i], [s.a1, -1, i]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let n = 0, maxPens = 0; const overlaps = [];
  const live = new Set();
  for (const [t, d, i] of ev) {
    if (d > 0) { if (live.size) overlaps.push([r2(plan[i].t0), plan[[...live][0]].item, plan[i].item]); live.add(i); }
    else live.delete(i);
    n += d; maxPens = Math.max(maxPens, n);
  }

  const finish = plan.length ? plan[plan.length - 1].t1 : 0;
  const byId = new Map(items.map((it, i) => [it.id, i]).filter(([k]) => k !== undefined));
  const opsBad = [];
  for (const o of ops) {
    const t0 = o.at * dur;
    for (const tg of [].concat(o.target)) {
      if (!byId.has(tg)) { opsBad.push({op: o.kind, target: tg, at: r2(t0), why: '目标 id 不存在'}); continue; }
      const done = Math.max(0, ...plan.filter((s) => s.item === byId.get(tg)).map((s) => s.t1));
      if (done > t0 + 1e-6) opsBad.push({op: o.kind, target: tg, at: r2(t0), why: `目标 ${r2(done)} 秒才画完`});
    }
  }

  // 停滞空档：笔画和编辑操作都覆盖不到的区间（从第一笔到最后一笔/最后一个操作结束之间）
  const busy = [...plan.map((s) => [s.t0, s.t1]), ...ops.map((o) => [o.at * dur, o.at * dur + opLen(o)])].sort((a, b) => a[0] - b[0]);
  const gaps = [];
  let end = busy.length ? busy[0][0] : 0;
  for (const [a, b] of busy) { if (a - end > 2.0) gaps.push([r2(end), r2(a)]); end = Math.max(end, b); }

  out.push({id, strokes: plan.length, max_pens: maxPens, overlaps: overlaps.slice(0, 5), finish: r2(finish), dur: r2(dur),
    overflow: finish > dur - 0.3, drags: ops.filter((o) => o.kind === 'drag').length, ops_bad: opsBad, gaps});
}
console.log(JSON.stringify(out));
