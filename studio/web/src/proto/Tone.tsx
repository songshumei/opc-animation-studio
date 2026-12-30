// 调子: how a scene is played (library/tones.toml), picked for the whole scene or for this shot only, with the fine tuning folded away.
// Only what differs from the tone is written into the file, so a tone changed in the library changes every scene that uses it.
import React, {useEffect, useState} from 'react';
import {EText, saveOps, saveProject, saveShots} from './edit';
import {LANG, tx} from '../i18n';

type Over = Record<string, number | boolean | string>;
export type ToneDef = {id: string; zh: string; en: string; when: string; avoid: string; set: Over};
type Set1 = {id: string | null; name: string; over: Over} | null;
export type ToneState = {version: string; scene: {id: string; tone: Set1; why: string} | null; shot: Set1; project: Set1; heads: 'big' | 'real'; heads_set: boolean; toned: boolean};

const BARS: [string, string, number, number][] = [['face', '表情夸张', 0, 1.5], ['act', '动作幅度', 0.6, 1.6], ['blush', '红脸蛋', 0, 1], ['sat', '衣服鲜艳', -0.4, 0.4], ['light', '衣服明暗', -0.2, 0.2]];
const SKIES: [string, string][] = [['', '按布景'], ['dawn', '清晨'], ['day', '白天'], ['bright', '大晴天'], ['dusk', '黄昏'], ['grim', '阴沉']];

export function TonePanel({project, episode, shot, no, sceneNo, tones, state, done}: {
  project: string; episode: string; shot: string; no: string; sceneNo?: number; tones: ToneDef[]; state: ToneState; done: () => void;
}) {
  const {scene} = state;
  const [only, setOnly] = useState(!scene || !!state.shot);   // this shot only, or the whole scene
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setOnly(!scene || !!state.shot), [shot, !!state.shot, scene?.id]);
  const own = only ? state.shot : scene?.tone ?? null;
  const now = (only ? state.shot : null) ?? scene?.tone ?? state.project;   // what it is played by, wherever that is written
  const def = tones.find((t) => t.id === now?.id);
  const where = only ? tx('镜头 {0}', no) : tx('第 {0} 场', sceneNo ?? '');
  const nm = (t: ToneDef) => (LANG === 'en' ? t.en : t.zh);
  const write = async (value: any, what: string) => {
    if (busy) return;
    setBusy(true);
    const label = `${where} ${what}`;
    try {
      if (only) await saveShots(project, episode, {[shot]: [{op: 'set', path: ['params', 'tone'], value}]}, label);
      else await saveOps(project, episode, state.version, [{op: 'set', kind: 'scene', id: scene!.id, fields: {tone: value}}], label);
    } catch { /* said by the save */ }
    done();
    setBusy(false);
  };
  const tune = (k: string, v: number | boolean | string, what: string) => {
    if (!def) return;
    const over: Over = {...now!.over, [k]: v};
    for (const x of Object.keys(over)) if (over[x] === def.set[x]) delete over[x];
    void write({name: def.zh, ...over}, `${tx('调子')} ${what}`);
  };
  const val = (k: string) => now?.over[k] ?? def?.set[k];
  const tuned = Object.keys(own?.over ?? {}).length;
  return (
    <div className="pp-card tn">
      <div className="pp-h"><b>{tx('调子')}</b><span className="spacer" />
        {scene && <span className="tn-scope">
          <button className={`pp-chip ${only ? '' : 'on'}`} onClick={() => setOnly(false)}>{tx('整场')}{sceneNo ? ` · ${sceneNo}` : ''}</button>
          <button className={`pp-chip ${only ? 'on' : ''}`} onClick={() => setOnly(true)}>{tx('只这一镜')}</button></span>}
      </div>
      <div className="tn-row">{tones.map((t) => (
        <button key={t.id} disabled={busy} className={`tn-btn ${t.id === now?.id ? (own ? 'on' : 'from') : ''}`} title={`${tx('适合：')}${t.when}\n${tx('避开：')}${t.avoid}`}
          onClick={() => (t.id !== own?.id || tuned > 0) && void write(t.zh, `${tx('调子')} ${nm(t)}`)}>{nm(t)}</button>))}</div>
      {def && <div className="dim">{tx('适合：')}{def.when}</div>}
      {!now && <div className="dim">{tx('还没定调子。')}{!state.heads_set && !state.toned && tx('定了以后，整片的三维小人会换成大头；想保持真人比例，先在「细调」里选。')}</div>}
      {only && scene && !state.shot && <div className="dim">{tx('这一镜跟着整场走，点一个调子就只改这一镜。')}</div>}
      {!only && state.shot && <div className="ct-draft tn-note">{tx('这一镜单独定了「{0}」，改整场不影响它。', state.shot.name)}</div>}
      {only && scene && state.shot && <button className="pp-chip" onClick={() => void write(null, tx('调子改回跟整场'))}>{tx('改回跟整场')}</button>}
      {!only && scene && now && <div className="tn-why"><span className="dim">{tx('理由')}</span> <EText value={scene.why} placeholder={tx('为什么是这个调子')}
        onSave={(v) => saveOps(project, episode, state.version, [{op: 'set', kind: 'scene', id: scene.id, fields: {tone_why: v}}], `${where} ${tx('调子的理由')}`).then(done)} /></div>}
      <button className="tn-more" onClick={() => setOpen(!open)}><i className={`codicon codicon-chevron-${open ? 'down' : 'right'}`} />{tx('细调')}{tuned > 0 && <span className="ct-draft">{tx('改了 {0} 项', tuned)}</span>}</button>
      {open && <div className="tn-fine">
        {def && BARS.map(([k, zh, lo, hi]) => <Bar key={k} label={tx(zh)} v={Number(val(k))} base={Number(def.set[k])} lo={lo} hi={hi} onSave={(v) => tune(k, v, `${tx(zh)} ${v}`)} />)}
        {def && <label className="tn-line"><span>{tx('天光')}</span><select className="es" value={String(val('sky'))} onChange={(e) => tune('sky', e.target.value, tx('天光'))}>{SKIES.map(([k, zh]) => <option key={k} value={k}>{tx(zh)}</option>)}</select></label>}
        {def && <label className="tn-line"><span>{tx('可以咧嘴大笑')}</span><input type="checkbox" checked={!!val('grin')} onChange={(e) => tune('grin', e.target.checked, tx('可以咧嘴大笑'))} /></label>}
        {def && tuned > 0 && <button className="pp-chip" onClick={() => void write(def.zh, tx('细调恢复原样'))}>{tx('恢复「{0}」原样', nm(def))}</button>}
        <label className="tn-line tn-heads"><span>{tx('头身比例（整片一样）')}</span><select className="es" value={state.heads} onChange={(e) => void saveProject(project, null, {'defaults.heads': e.target.value}, tx('头身比例')).then(done).catch(() => {})}>
          <option value="big">{tx('大头')}</option><option value="real">{tx('真人比例')}</option></select></label>
      </div>}
    </div>
  );
}

/** A slider that saves when it is let go; the mark under it is where the tone itself stands; a double click goes back there. */
function Bar({label, v, base, lo, hi, onSave}: {label: string; v: number; base: number; lo: number; hi: number; onSave: (v: number) => void}) {
  const [x, setX] = useState(v);
  useEffect(() => setX(v), [v]);
  const save = () => x !== v && onSave(x);
  return (
    <label className="tn-line" title={tx('双击回到这个调子原来的值')} onDoubleClick={() => v !== base && onSave(base)}>
      <span>{label}</span>
      <span className="tn-bar"><input type="range" min={lo} max={hi} step={0.01} value={x} onChange={(e) => setX(Number(e.target.value))} onPointerUp={save} onKeyUp={save} onBlur={save} />
        <i style={{left: `calc(7px + (100% - 14px) * ${(base - lo) / (hi - lo)})`}} /></span>
      <span className={`tn-num ${x === base ? 'dim' : ''}`}>{x.toFixed(2)}</span>
    </label>
  );
}
