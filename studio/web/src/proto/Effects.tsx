// 特效库选择器 (effects library picker), tabs over library/effects/*.toml:
//   转场 — the shot's transition (one);  画面文字 — its [[overlays]] (add / edit / remove);  背景氛围 — its look list;
//   火柴人 (火柴人 shots only) — bg, props, fx and actors by name (Stick.tsx).
// Each entry shows its preview strip, what it looks like, when to use it and its parameters. Saving writes the shot
// file (POST …/shots/<id>/effects) as one undo step.
import {BlockBox} from './BlockBox';
import React, {useEffect, useState} from 'react';
import ReactDOM from 'react-dom';
import {api} from '../api';
import {errToast} from '../ui';
import {playhead, pushUndo, reloadNow as reload} from './edit';
import {tx} from '../i18n';
import {StickTab, StickCat, StickParams} from './Stick';

type Param = {type: string; default?: any; values?: string[]; min?: number; max?: number; required?: boolean; zh: string; en: string};
type Entry = {name: string; zh: string; en: string; what_zh: string; use_zh: string; avoid_zh?: string; len?: number; prev?: boolean; energy?: string;
  params?: Record<string, Param>; common: Record<string, Param>; examples: any[]; preview?: string | null};
type BlockEntry = {zh: string; en: string; what: string; params: Record<string, Param & {group?: string}>; preview: string | null};
type Cat = {transitions: Entry[]; overlays: Entry[]; looks: Entry[]; stick: StickCat; blocks: Record<string, BlockEntry>};
type Kind = 'transitions' | 'overlays' | 'looks';
type Tab = Kind | 'stick' | 'block';
type Fx = {transition: any; overlays: any[]; look: any[]; stick?: StickParams; template?: string; block?: Record<string, any>};

let cache: Promise<Cat> | null = null;
export const loadEffects = () => (cache ??= api.get('/api/effects') as Promise<Cat>);
export const trKind = (t: any) => (typeof t === 'string' ? t : t?.kind) || 'cut';
const KEY: Record<Kind, string> = {transitions: 'kind', overlays: 'type', looks: 'kind'};
const TABS: [Kind, string][] = [['transitions', '转场'], ['overlays', '画面文字'], ['looks', '背景氛围']];
const nameOf = (k: Kind, v: any) => (typeof v === 'string' ? v : v?.[KEY[k]]);
const strip = (k: Kind, v: any) => (typeof v === 'string' ? {} : Object.fromEntries(Object.entries(v ?? {}).filter(([x]) => x !== KEY[k])));
const summary = (o: any) => o.text ?? o.name ?? o.title ?? (o.nodes ? (o.nodes as any[]).map((n) => n.text).join(' ') : '') ?? '';

/** One parameter's input. Lists (nodes, links) are edited as JSON. */
function Field({k, d, v, set}: {k: string; d: Param; v: any; set: (x: any) => void}) {
  const ph = d.default === undefined ? '' : typeof d.default === 'string' ? d.default : JSON.stringify(d.default);
  const label = <span>{k}{d.required ? ' *' : ''} · {d.zh}</span>;
  const t = d.type.split('|');
  if (t.includes('list')) {
    const [txt, setTxt] = [typeof v === 'string' ? v : v === undefined ? '' : JSON.stringify(v, null, 1), (x: string) => { try { set(x.trim() ? JSON.parse(x) : undefined); } catch { set(x); } }];
    return <label className="fx-param wide" title={d.en}>{label}<textarea rows={5} value={txt} placeholder={ph} onChange={(ev) => setTxt(ev.target.value)} /></label>;
  }
  if (t.includes('enum')) return <label className="fx-param" title={d.en}>{label}<select value={v ?? ''} onChange={(ev) => set(ev.target.value || undefined)}><option value="">{tx('默认')}（{ph}）</option>{d.values!.map((o) => <option key={o}>{o}</option>)}</select></label>;
  if (t.includes('bool')) return <label className="fx-param" title={d.en}>{label}<select value={v === undefined ? '' : String(v)} onChange={(ev) => set(ev.target.value === '' ? undefined : ev.target.value === 'true')}><option value="">{tx('默认')}（{ph}）</option><option>true</option><option>false</option></select></label>;
  const num = t.includes('number') && !t.includes('text');
  return (
    <label className={`fx-param ${t.includes('text') && !num ? 'wide' : ''}`} title={d.en}>{label}
      <input value={v === false ? 'false' : v ?? ''} placeholder={ph} type={num ? 'number' : 'text'} min={d.min} max={d.max} step="any"
        onChange={(ev) => { const x = ev.target.value; set(x === '' ? undefined : num ? Number(x) : (x === 'false' && t.includes('false')) ? false : x); }} />
    </label>
  );
}

/** The picture block's own parameters (library/blocks/<id>/block.toml [params]), grouped; time ones can take the playhead. */
function BlockTab({entry, vals0, span, save}: {entry: BlockEntry; vals0: Record<string, any>; span?: {from: number; dur: number}; save: (v: Record<string, any>) => Promise<any>}) {
  const [vals, setVals] = useState<Record<string, any>>(vals0);
  const [dirty, setDirty] = useState(false);
  const set = (k: string, x: any) => { setVals({...vals, [k]: x}); setDirty(true); };
  const groups: [string, [string, Param][]][] = [];
  for (const [k, d] of Object.entries(entry.params)) {
    const g = (d as any).group ?? tx('参数');
    let row = groups.find(([n]) => n === g);
    if (!row) groups.push((row = [g, []]));
    row[1].push([k, d]);
  }
  const now = () => {   // the playhead as a time inside this shot (0..1)
    const f = playhead.frame();
    if (f === null || !span || span.dur <= 0) return undefined;
    return Math.round(Math.min(1, Math.max(0, (f - span.from) / span.dur)) * 100) / 100;
  };
  const clean = () => Object.fromEntries(Object.entries(vals).filter(([, v]) => v !== '' && v !== undefined && v !== null));
  return (
    <div className="fx-body">
      <div className="fx-list fx-blockparams">
        {groups.map(([g, ps]) => (
          <div key={g} className="fx-group">
            <div className="dim fx-gname">{g}</div>
            <div className="fx-params">
              {ps.map(([k, d]) => d.type === 'time' ? (
                <div key={k} className="fx-time">
                  <Field k={k} d={{...d, type: 'number', min: 0, max: 1}} v={vals[k]} set={(x) => set(k, x)} />
                  <button className="pw-shot-ok" title={tx('填成预览播放到的位置（在这个镜头里的几分之几）')} onClick={() => { const t = now(); if (t !== undefined) set(k, t); }}>⌖ {tx('用播放位置')}</button>
                </div>
              ) : <Field key={k} k={k} d={d} v={vals[k]} set={(x) => set(k, x)} />)}
            </div>
          </div>
        ))}
      </div>
      <div className="fx-detail">
        <h3>{entry.zh} <span className="dim">{entry.en}</span></h3>
        {entry.preview ? <img className="fx-prev" src={entry.preview} alt={entry.zh} /> : <div className="dim">{tx('（没有预览）')}</div>}
        <p>{entry.what}</p>
        <p className="dim">{tx('空着 = 用积木的默认值。时刻都是镜头里的几分之几（0 开头，1 结尾）。')}</p>
        <div className="fx-acts">
          <button className={`pw-shot-ok ${dirty ? 'on' : ''}`} disabled={!dirty} onClick={() => save(clean()).then(() => setDirty(false))}><i className="codicon codicon-check" /> {tx('保存')}</button>
          {dirty && <button className="pw-shot-ok" onClick={() => { setVals(vals0); setDirty(false); }}>{tx('还原')}</button>}
        </div>
      </div>
    </div>
  );
}

export function EffectsPicker({p, e, sid, no, tab0, span, onClose}: {p: string; e: string; sid: string; no?: string; tab0?: Tab; span?: {from: number; dur: number}; onClose: () => void}) {
  const label = no ?? sid;
  const [cat, setCat] = useState<Cat | null>(null);
  const [fx, setFx] = useState<Fx | null>(null);
  const [tab, setTab] = useState<Tab>(tab0 ?? 'transitions');
  const [box, setBox] = useState(false);   // 积木箱: switch this shot's block
  const [pick, setPick] = useState<string>('');
  const [vals, setVals] = useState<Record<string, any>>({});
  const [editing, setEditing] = useState<number | null>(null);   // index in overlays / look being edited
  useEffect(() => {
    loadEffects().then(setCat).catch(errToast);
    api.get(`/api/episodes/${p}/${e}/shots/${sid}/effects`).then((r: any) => setFx({transition: r.transition, overlays: r.overlays ?? [], look: Array.isArray(r.look) ? r.look : r.look ? [r.look] : [], stick: r.stick, template: r.template, block: r.block})).catch(errToast);
  }, []);
  // switching tabs: the transition tab starts on the shot's transition
  useEffect(() => {
    if (!fx) return;
    setEditing(null);
    if (tab === 'transitions') { setPick(trKind(fx.transition)); setVals(strip('transitions', fx.transition)); } else { setPick(''); setVals({}); }
  }, [tab, !!fx]);
  if (!cat || !fx) return null;
  const blockEntry = fx.template ? cat.blocks?.[fx.template] : undefined;
  const saveBlock = (v: Record<string, any>) =>
    api.post(`/api/episodes/${p}/${e}/shots/${sid}/effects`, {block: v})
      .then((r: any) => { pushUndo(r.undo, r.label ?? tx('镜头 {0} 画面参数', label)); setFx({...fx, block: v}); setTimeout(reload, 500); })
      .catch((err) => { errToast(err); throw err; });
  const saveStick = (patch: Partial<StickParams>) =>
    api.post(`/api/episodes/${p}/${e}/shots/${sid}/effects`, {stick: patch})
      .then((r: any) => { pushUndo(r.undo, r.label ?? tx('镜头 {0} 火柴人', label)); setFx({...fx, stick: {...fx.stick!, ...patch}}); setTimeout(reload, 500); })
      .catch((err) => { errToast(err); throw err; });
  const list = tab === 'stick' || tab === 'block' ? [] : cat[tab];
  const sel = list.find((x) => x.name === pick);
  const choose = (n: string) => {
    if (n === pick) return;
    setPick(n);
    setEditing(null);
    // a new overlay starts from the catalog example (text, positions…), so it shows something at once
    setVals(tab === 'overlays' ? strip('overlays', cat.overlays.find((x) => x.name === n)?.examples?.[0]) : {});
  };
  const clean = () => Object.fromEntries(Object.entries(vals).filter(([, v]) => v !== '' && v !== undefined && v !== null));
  const save = (body: Partial<Fx>, label: string) =>
    api.post(`/api/episodes/${p}/${e}/shots/${sid}/effects`, body)
      .then((r: any) => { pushUndo(r.undo, r.label ?? label); setFx({...fx, ...body} as Fx); setTimeout(reload, 500); })
      .catch(errToast);
  const value = () => { const c = clean(); return tab === 'overlays' ? {type: pick, ...c} : Object.keys(c).length ? {kind: pick, ...c} : pick; };
  const apply = () => {
    if (!sel) return;
    if (tab === 'transitions') return save({transition: pick === 'cut' ? null : value()}, tx('镜头 {0} 转场', label)).then(onClose);
    const field = tab === 'overlays' ? 'overlays' : 'look';
    const cur = [...(fx as any)[field]];
    if (editing !== null) cur[editing] = value(); else cur.push(value());
    save({[field]: cur}, tx('镜头 {0} 画面效果', label)).then(() => { setEditing(null); setPick(''); setVals({}); });
  };
  const remove = (i: number) => {
    const field = tab === 'overlays' ? 'overlays' : 'look';
    save({[field]: (fx as any)[field].filter((_: any, j: number) => j !== i)}, tx('镜头 {0} 画面效果', label));
  };
  const edit = (i: number) => {
    const v = (tab === 'overlays' ? fx.overlays : fx.look)[i];
    setPick(nameOf(tab as Kind, v));
    setVals(strip(tab as Kind, v));
    setEditing(i);
  };
  const have = tab === 'overlays' ? fx.overlays : tab === 'looks' ? fx.look : [];
  const kt = tab as Kind;
  const zhOf = (n: string) => list.find((x) => x.name === n)?.zh ?? n;
  return ReactDOM.createPortal(
    <div className="fx-back" onClick={onClose}>
      <div className="fx-box" onClick={(ev) => ev.stopPropagation()}>
        <div className="fx-head">
          <b>{tx('镜头 {0} · 特效库', label)}</b>{no && <span className="dim pw-sid">{sid}</span>}
          {[...(blockEntry ? [['block', tx('画面') + ' · ' + blockEntry.zh] as [Tab, string]] : []), ...TABS, ...(fx.stick ? [['stick', '火柴人'] as [Tab, string]] : [])].map(([k, z]) => <button key={k} className={`pw-shot-ok ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{tx(z)}{k === 'overlays' && fx.overlays.length ? ` ${fx.overlays.length}` : ''}{k === 'looks' && fx.look.length ? ` ${fx.look.length}` : ''}{k === 'transitions' && trKind(fx.transition) !== 'cut' ? ` · ${trKind(fx.transition)}` : ''}</button>)}
          <span className="spacer" />{fx.template && <button className="pw-shot-ok" onClick={() => setBox(true)} title={tx('从积木箱换一块画面积木')}><i className="codicon codicon-symbol-misc" /> {tx('换积木')}</button>}<span className="dim">library/effects/README.md</span>
          <button className="pw-shot-ok" onClick={onClose}>✕</button>
        </div>
        {box && <BlockBox project={p} shot={{p, e, sid, no: no ?? sid, cur: fx.template}} onClose={() => (setBox(false), onClose())} />}
        {tab === 'block' && blockEntry ? <BlockTab entry={blockEntry} vals0={fx.block ?? {}} span={span} save={saveBlock} /> : tab === 'stick' && fx.stick ? <StickTab cat={cat.stick} st={fx.stick} save={saveStick} /> : <div className="fx-body">
          <div className="fx-list">
            {tab !== 'transitions' && (
              <div className="fx-have">
                <div className="dim">{tx('这一镜现有的')}</div>
                {have.length ? have.map((v: any, i: number) => (
                  <div key={i} className={`fx-item ${editing === i ? 'on' : ''}`} onClick={() => edit(i)}>
                    <b>{zhOf(nameOf(kt, v))}</b> <span className="dim">{typeof v === 'object' ? String(summary(v)).slice(0, 14) : ''}</span>
                    <span className="fx-x" title={tx('删掉')} onClick={(ev) => { ev.stopPropagation(); remove(i); }}>✕</span>
                  </div>
                )) : <div className="dim fx-sub">{tx('（还没有）')}</div>}
                <div className="dim" style={{marginTop: 8}}>{tx('加一个')}</div>
              </div>
            )}
            {list.map((x) => (
              <div key={x.name} className={`fx-item ${x.name === pick && editing === null ? 'on' : ''} ${tab === 'transitions' && x.name === trKind(fx.transition) ? 'cur' : ''}`}
                onClick={() => choose(x.name)} onDoubleClick={apply}>
                <b>{x.zh}</b> <span className="dim">{x.en}</span>
                <div className="dim fx-sub">{x.name}{x.prev ? ' · ' + tx('带前镜') : ''}{x.energy ? ' · ' + x.energy : ''}</div>
              </div>
            ))}
          </div>
          {sel ? (
            <div className="fx-detail">
              <h3>{sel.zh} <span className="dim">{sel.en} · <code>{sel.name}</code></span></h3>
              {sel.preview ? <img className="fx-prev" src={sel.preview} alt={sel.name} /> : <div className="dim">{tx('（没有预览）')}</div>}
              <p>{sel.what_zh}</p>
              <p><b>{tx('何时用')}</b>：{sel.use_zh}</p>
              {sel.avoid_zh && <p><b>{tx('别用于')}</b>：{sel.avoid_zh}</p>}
              {sel.name !== 'cut' && <div className="fx-params">
                {Object.entries({...(sel.params ?? {}), ...sel.common}).map(([k, d]) =>
                  <Field key={k} k={k} d={k === 'len' && sel.len ? {...d, default: sel.len} : d} v={vals[k]} set={(x) => setVals({...vals, [k]: x})} />)}
              </div>}
              <div className="fx-acts">
                <button className="pw-shot-ok on" onClick={apply}><i className="codicon codicon-check" /> {tab === 'transitions' ? tx('用这个') : editing !== null ? tx('更新') : tx('加到这一镜')}</button>
                {editing !== null && <button className="pw-shot-ok" onClick={() => { setEditing(null); setPick(''); setVals({}); }}>{tx('取消')}</button>}
              </div>
            </div>
          ) : <div className="fx-detail dim">{tab === 'overlays' ? tx('左边选一种画面文字，或点现有的来改') : tx('左边选一个')}</div>}
        </div>}
      </div>
    </div>,
    document.body,
  );
}
