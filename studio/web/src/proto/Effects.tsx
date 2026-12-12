// 特效库选择器 (effects library picker): pick a shot's transition from library/effects/transitions.toml, see its
// preview strip, set its parameters, write it into the shot file (one undo step).
import React, {useEffect, useState} from 'react';
import ReactDOM from 'react-dom';
import {api} from '../api';
import {errToast} from '../ui';
import {pushUndo, reloadNow as reload} from './edit';
import {tx} from '../i18n';

type Param = {type: string; default?: any; values?: string[]; min?: number; max?: number; zh: string; en: string};
type Entry = {name: string; zh: string; en: string; what_zh: string; use_zh: string; avoid_zh?: string; len: number; prev: boolean; energy?: string; params?: Record<string, Param>; preview?: string | null};

let cache: Promise<Entry[]> | null = null;
export const loadTransitions = () => (cache ??= api.get('/api/effects/transitions') as Promise<Entry[]>);

export const trKind = (t: any) => (typeof t === 'string' ? t : t?.kind) || 'cut';

export function TransitionPicker({p, e, sid, cur, onClose}: {p: string; e: string; sid: string; cur: any; onClose: () => void}) {
  const [list, setList] = useState<Entry[]>([]);
  const [pick, setPick] = useState<string>(trKind(cur));
  const [vals, setVals] = useState<Record<string, any>>(typeof cur === 'object' && cur ? (({kind, ...r}) => r)(cur) : {});
  useEffect(() => { loadTransitions().then(setList).catch(errToast); }, []);
  const sel = list.find((x) => x.name === pick);
  const choose = (n: string) => { if (n !== pick) { setPick(n); setVals({}); } };
  const save = () => {
    const clean = Object.fromEntries(Object.entries(vals).filter(([, v]) => v !== '' && v !== undefined && v !== null));
    const transition = pick === 'cut' ? null : Object.keys(clean).length ? {kind: pick, ...clean} : pick;
    api.post(`/api/episodes/${p}/${e}/shots/${sid}/transition`, {transition})
      .then((r: any) => { pushUndo(r.undo, r.label ?? tx('镜头 {0} 转场', sid)); onClose(); setTimeout(reload, 500); })
      .catch(errToast);
  };
  const field = (k: string, d: Param) => {
    const v = vals[k] ?? '';
    const set = (x: any) => setVals({...vals, [k]: x});
    const ph = d.default === undefined ? '' : String(d.default);
    return (
      <label key={k} className="fx-param" title={d.en}>
        <span>{k} · {d.zh}</span>
        {d.type === 'enum'
          ? <select value={v} onChange={(ev) => set(ev.target.value)}><option value="">{tx('默认')}（{ph}）</option>{d.values!.map((o) => <option key={o}>{o}</option>)}</select>
          : <input value={v} placeholder={ph} onChange={(ev) => set(d.type === 'number' ? (ev.target.value === '' ? '' : Number(ev.target.value)) : ev.target.value)}
              type={d.type === 'number' ? 'number' : 'text'} min={d.min} max={d.max} />}
      </label>
    );
  };
  return ReactDOM.createPortal(
    <div className="fx-back" onClick={onClose}>
      <div className="fx-box" onClick={(ev) => ev.stopPropagation()}>
        <div className="fx-head"><b>{tx('镜头 {0} 的转场', sid)}</b><span className="dim">{tx('转场在这一镜开头播放 · 目录：library/effects/transitions.toml')}</span><span className="spacer" /><button className="pw-shot-ok" onClick={onClose}>✕</button></div>
        <div className="fx-body">
          <div className="fx-list">
            {list.map((x) => (
              <div key={x.name} className={`fx-item ${x.name === pick ? 'on' : ''} ${x.name === trKind(cur) ? 'cur' : ''}`} onClick={() => choose(x.name)} onDoubleClick={save}>
                <b>{x.zh}</b> <span className="dim">{x.en}</span>
                <div className="dim fx-sub">{x.name}{x.prev ? ' · ' + tx('带前镜') : ''}{x.energy ? ' · ' + x.energy : ''}</div>
              </div>
            ))}
          </div>
          {sel && (
            <div className="fx-detail">
              <h3>{sel.zh} <span className="dim">{sel.en} · <code>{sel.name}</code></span></h3>
              {sel.preview ? <img className="fx-prev" src={sel.preview} alt={sel.name} /> : <div className="dim">{tx('（没有预览）')}</div>}
              <p>{sel.what_zh}</p>
              <p><b>{tx('何时用')}</b>：{sel.use_zh}</p>
              {sel.avoid_zh && <p><b>{tx('别用于')}</b>：{sel.avoid_zh}</p>}
              {sel.name !== 'cut' && <div className="fx-params">
                {Object.entries(sel.params ?? {}).map(([k, d]) => field(k, d))}
                {field('len', {type: 'number', default: sel.len, min: 1, max: 90, zh: tx('时长（帧，30 帧 = 1 秒）'), en: 'Length in frames'})}
              </div>}
              <div className="fx-acts"><button className="pw-shot-ok on" onClick={save}><i className="codicon codicon-check" /> {tx('用这个')}</button></div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
