// 特效库 · 火柴人 tab: a 火柴人 shot's [params] vocabulary, picked by name from library/effects/stick.toml —
//   背景 bg (one) · 道具 props · 小特效 fx · 人物 actors (costume, accessories, and each act's pose / face / held prop / walk).
// Each save replaces that one list in the shot file (POST …/shots/<id>/effects {stick: {...}}), one undo step.
import React, {useEffect, useState} from 'react';
import {tx} from '../i18n';

type Word = {name: string; zh: string; en: string; note_zh?: string; hold?: boolean; params?: Record<string, string>};
export type StickCat = {bg: Word[]; prop: Word[]; pose: Word[]; face: Word[]; look: Word[]; acc: Word[]; fx: Word[]; sheets: Record<string, string>};
export type StickParams = {bg: string; props: any[]; fx: any[]; actors: any[]};
type Sel = {k: 'bg'} | {k: 'props' | 'fx' | 'actors'; i: number};  // i = -1: a new one

const PROP_NUM = ['x', 'y', 's', 'at', 'until', 'dir'];
const FX_NUM = ['at', 'x', 'y', 's', 'len'];
const NUM_HINT: Record<string, string> = {x: '0–1920', y: '地面 860', s: '1', at: '0–1', until: '0–1', dir: '-1 翻转', len: '0.18', move: '0.2'};
const NEW_PROP = {kind: 'tree', x: 960, y: 860};
const NEW_FX = {at: 0.3, kind: 'bang', x: 960, y: 600};
const kindParam = (k: string) => (k === 'w' || k === 'n' ? 'num' : k === 'lit' ? 'bool' : k === 'marks' ? 'json' : 'text');

function Num({k, v, set}: {k: string; v: any; set: (x: any) => void}) {
  return <label className="fx-param" title={NUM_HINT[k]}><span>{k}</span>
    <input type="number" step="any" value={v ?? ''} placeholder={NUM_HINT[k] ?? ''} onChange={(ev) => set(ev.target.value === '' ? undefined : Number(ev.target.value))} /></label>;
}
function Pick({label, v, words, set, blank}: {label: string; v: any; words: Word[]; set: (x: any) => void; blank?: string}) {
  return <label className="fx-param"><span>{label}</span>
    <select value={v ?? ''} onChange={(ev) => set(ev.target.value || undefined)}>
      {blank !== undefined && <option value="">{blank}</option>}
      {words.map((w) => <option key={w.name} value={w.name}>{w.zh} · {w.name}</option>)}
    </select></label>;
}
const tidy = (o: any) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));

export function StickTab({cat, st, save}: {cat: StickCat; st: StickParams; save: (patch: Partial<StickParams>) => Promise<any>}) {
  const [sel, setSel] = useState<Sel>({k: 'bg'});
  const [d, setD] = useState<any>(null);  // the draft of the selected prop / fx / actor
  useEffect(() => {
    if (sel.k === 'bg') return setD(null);
    const cur = (st as any)[sel.k][sel.i];
    setD(structuredClone(cur ?? (sel.k === 'props' ? NEW_PROP : NEW_FX)));
  }, [JSON.stringify(sel)]);
  const zh = (c: keyof StickCat, n: string) => (cat[c] as Word[]).find((w) => w.name === n)?.zh ?? n;
  const put = (k: 'props' | 'fx' | 'actors', i: number, v: any | null) => {
    const list = [...st[k]];
    if (v === null) list.splice(i, 1); else if (i < 0) list.push(v); else list[i] = v;
    return save({[k]: list}).then(() => setSel(v === null ? {k: 'bg'} : {k, i: i < 0 ? list.length - 1 : i}));
  };
  const sheet = (c: string) => cat.sheets[c] && <img className="fx-prev" src={cat.sheets[c]} alt={c} />;

  const left = (
    <div className="fx-list">
      <div className={`fx-item ${sel.k === 'bg' ? 'on' : ''}`} onClick={() => setSel({k: 'bg'})}><b>{tx('背景')}</b> <span className="dim">{zh('bg', st.bg)}</span></div>
      {([['props', '道具', 'prop'], ['fx', '小特效', 'fx'], ['actors', '人物', '']] as const).map(([k, z, c]) => (
        <div key={k} className="fx-have">
          <div className="dim" style={{marginTop: 8}}>{tx(z)}</div>
          {st[k].map((v: any, i: number) => (
            <div key={i} className={`fx-item ${sel.k === k && (sel as any).i === i ? 'on' : ''}`} onClick={() => setSel({k, i})}>
              <b>{k === 'actors' ? v.name ?? v.asset ?? tx('无名') : zh(c as keyof StickCat, v.kind)}</b>{' '}
              <span className="dim">{k === 'actors' ? (v.acts ?? []).map((a: any) => a.pose).filter(Boolean).slice(0, 3).join(' ') : v.at !== undefined ? `@${v.at}` : ''}</span>
            </div>
          ))}
          {k !== 'actors' && <div className={`fx-item dim ${sel.k === k && (sel as any).i === -1 ? 'on' : ''}`} onClick={() => setSel({k, i: -1})}>＋ {tx('加一个')}</div>}
        </div>
      ))}
    </div>
  );

  let right: React.ReactNode = null;
  if (sel.k === 'bg') {
    right = <>
      <h3>{tx('背景')} <span className="dim"><code>bg</code></span></h3>
      <div className="fx-chips">{cat.bg.map((w) => (
        <button key={w.name} className={`pw-shot-ok ${st.bg === w.name ? 'on' : ''}`} title={w.note_zh} onClick={() => save({bg: w.name})}>{w.zh} <span className="dim">{w.name}</span></button>
      ))}</div>
      {sheet('bg')}
    </>;
  } else if (d && (sel.k === 'props' || sel.k === 'fx')) {
    const isProp = sel.k === 'props';
    const w = (isProp ? cat.prop : cat.fx).find((x) => x.name === d.kind);
    right = <>
      <h3>{isProp ? tx('道具') : tx('小特效')} <span className="dim">{w?.zh} · <code>{d.kind}</code></span></h3>
      {w?.note_zh && <p className="dim">{w.note_zh}</p>}
      <div className="fx-params">
        <Pick label="kind" v={d.kind} words={isProp ? cat.prop : cat.fx} set={(x) => setD({...d, kind: x})} />
        {(isProp ? PROP_NUM : FX_NUM).map((k) => <Num key={k} k={k} v={d[k]} set={(x) => setD({...d, [k]: x})} />)}
        {isProp && Object.entries(w?.params ?? {}).map(([k, hint]) => {
          const t = kindParam(k);
          if (t === 'num') return <label key={k} className="fx-param" title={hint}><span>{k} · {hint}</span><input type="number" value={d[k] ?? ''} onChange={(ev) => setD({...d, [k]: ev.target.value === '' ? undefined : Number(ev.target.value)})} /></label>;
          if (t === 'bool') return <label key={k} className="fx-param"><span>{k} · {hint}</span><select value={d[k] === undefined ? '' : String(d[k])} onChange={(ev) => setD({...d, [k]: ev.target.value === '' ? undefined : ev.target.value === 'true'})}><option value="" /><option>true</option><option>false</option></select></label>;
          if (t === 'json') return <label key={k} className="fx-param wide"><span>{k} · {hint}</span><textarea rows={4} defaultValue={d[k] ? JSON.stringify(d[k]) : ''} onChange={(ev) => { try { setD({...d, [k]: ev.target.value.trim() ? JSON.parse(ev.target.value) : undefined}); } catch { /* keep typing */ } }} /></label>;
          return <label key={k} className="fx-param wide"><span>{k} · {hint}</span><input value={d[k] ?? ''} onChange={(ev) => setD({...d, [k]: ev.target.value || undefined})} /></label>;
        })}
      </div>
      <Acts i={sel.i} onSave={() => put(sel.k as any, sel.i, tidy(d))} onDel={() => put(sel.k as any, sel.i, null)} />
      {sheet(isProp ? 'prop' : 'fx')}
    </>;
  } else if (d && sel.k === 'actors') {
    const acts: any[] = d.acts ?? [];
    const setAct = (j: number, k: string, v: any) => setD({...d, acts: acts.map((a, n) => (n === j ? tidy({...a, [k]: v}) : a))});
    const holds = [{name: 'baby', zh: '婴儿', en: 'Baby'}, ...cat.prop.filter((w) => w.hold && w.name !== 'baby')];
    right = <>
      <h3>{d.name ?? d.asset ?? tx('人物')} {d.asset && <span className="dim">· {tx('资产库角色')} <code>{d.asset}</code></span>}</h3>
      <div className="fx-params">
        <Pick label={tx('服饰') + ' look'} v={d.look} words={cat.look} blank={d.asset ? tx('（用资产库的）') : tx('（默认）')} set={(x) => setD(tidy({...d, look: x}))} />
        {['x', 'y', 's', 'dir'].map((k) => <Num key={k} k={k} v={d[k]} set={(x) => setD(tidy({...d, [k]: x}))} />)}
        <div className="fx-param wide"><span>{tx('配饰')} acc</span>
          <div className="fx-chips">{cat.acc.map((w) => {
            const on = (d.acc ?? []).includes(w.name);
            return <button key={w.name} className={`pw-shot-ok ${on ? 'on' : ''}`} onClick={() => {
              const acc = on ? d.acc.filter((x: string) => x !== w.name) : [...(d.acc ?? []), w.name];
              setD(tidy({...d, acc: acc.length ? acc : undefined}));
            }}>{w.zh}</button>;
          })}</div>
        </div>
      </div>
      <table className="fx-acts-table">
        <thead><tr><th>at</th><th>{tx('姿势')}</th><th>{tx('表情')}</th><th>{tx('手里')}</th><th title="x 或 x,y">{tx('走到')}</th><th>move</th><th /></tr></thead>
        <tbody>{acts.map((a, j) => (
          <tr key={j}>
            <td><input type="number" step="0.05" value={a.at ?? ''} onChange={(ev) => setAct(j, 'at', ev.target.value === '' ? 0 : Number(ev.target.value))} /></td>
            <td><select value={a.pose ?? ''} onChange={(ev) => setAct(j, 'pose', ev.target.value || undefined)}><option value="">—</option>{cat.pose.map((w) => <option key={w.name} value={w.name}>{w.zh}</option>)}</select></td>
            <td><select value={a.face ?? ''} onChange={(ev) => setAct(j, 'face', ev.target.value || undefined)}><option value="">—</option>{cat.face.map((w) => <option key={w.name} value={w.name}>{w.zh}</option>)}</select></td>
            <td><select value={a.hold ?? (a.hold === '' ? '∅' : '')} onChange={(ev) => setAct(j, 'hold', ev.target.value === '∅' ? '' : ev.target.value || undefined)}>
              <option value="">—</option><option value="∅">{tx('放下')}</option>{holds.map((w) => <option key={w.name} value={w.name}>{w.zh}</option>)}</select></td>
            <td><input value={a.to === undefined ? '' : String(a.to)} placeholder={tx('x 或 x,y')} onChange={(ev) => {
              const t = ev.target.value.trim();
              const v = !t ? undefined : t.includes(',') ? t.split(',').map(Number) : Number(t);
              setAct(j, 'to', Array.isArray(v) ? (v.some(isNaN) ? undefined : v) : v === undefined || isNaN(v) ? undefined : v);
            }} /></td>
            <td><input type="number" step="0.05" value={a.move ?? ''} placeholder="0.2" onChange={(ev) => setAct(j, 'move', ev.target.value === '' ? undefined : Number(ev.target.value))} /></td>
            <td><span className="fx-x" title={tx('删掉')} onClick={() => setD({...d, acts: acts.filter((_, n) => n !== j)})}>✕</span></td>
          </tr>
        ))}</tbody>
      </table>
      <button className="pw-shot-ok" onClick={() => setD({...d, acts: [...acts, {at: Math.min(1, Math.round(((acts[acts.length - 1]?.at ?? 0) + 0.2) * 100) / 100)}]})}>＋ {tx('加一个动作')}</button>
      <Acts i={sel.i} onSave={() => put('actors', sel.i, tidy(d))} />
      {sheet('pose')}{sheet('face')}
    </>;
  }
  return <div className="fx-body">{left}<div className="fx-detail">{right}</div></div>;
}

function Acts({i, onSave, onDel}: {i: number; onSave: () => void; onDel?: () => void}) {
  return <div className="fx-acts">
    <button className="pw-shot-ok on" onClick={onSave}><i className="codicon codicon-check" /> {i < 0 ? tx('加到这一镜') : tx('更新')}</button>
    {onDel && i >= 0 && <button className="pw-shot-ok" onClick={onDel}>{tx('删掉')}</button>}
  </div>;
}
