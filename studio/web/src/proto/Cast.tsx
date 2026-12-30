// 人物与布景: for a shot drawn by the acting figure (actor), the 3D army (army3d) or, when dressed from the libraries, the comic figure (stick), the place, who is in it, what they wear
// and what they feel, picked from the libraries by picture. Somebody with a character card only changes look and faces here:
// the face, the build and the colour live on the card. The gallery sits beside the preview, so a pick shows at once.
import React, {useEffect, useState} from 'react';
import ReactDOM from 'react-dom';
import {api} from '../api';
import {errToast, useStore} from '../ui';
import {saveShots} from './edit';
import {LANG, tx} from '../i18n';
import {ToneDef, TonePanel, ToneState} from './Tone';

type Entry = {id: string; zh: string; en: string; era: string; source: string; guess: string; three: boolean; preview: string | null};
type Lib = {tones: ToneDef[]; costumes: Entry[]; places: Entry[]; faces: {id: string; zh: string; en: string}[]};
type Named = {id: string | null; name: string} | null;
type Person = {path: (string | number)[]; name: string; card: boolean; army: boolean; extra: boolean; color?: string; look?: string; looks?: string[]; final?: boolean; costume?: Named;
  acts: {i: number; from: number; to: number; do: string; face: Named}[]};
type Cast = {template: string; tone?: ToneState | null; place: Named; people: Person[]};
type Pick = {kind: 'places' | 'costumes'; paths: (string | number)[][]; label: string};

const nm = (x: {zh: string; en: string}) => (LANG === 'en' ? x.en : x.zh);

export function CastPanel({project, episode, shot, no, sceneNo, tone}: {project: string; episode: string; shot: string; no: string; sceneNo?: number; tone?: string}) {
  const s = useStore();
  const doc = s.episodes[`${project}/${episode}`];
  const version = doc?.shots.find((x) => x.id === shot)?.version;
  const [lib, setLib] = useState<Lib | null>(null);
  const [cast, setCast] = useState<Cast | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const load = () => api.get(`/api/episodes/${project}/${episode}/shots/${shot}/cast`).then(setCast).catch(errToast);
  useEffect(() => void load(), [project, episode, shot, version, tone]);   // (tone: what the script says of the scene, so an undo shows here)
  useEffect(() => void (cast && api.get('/api/cast').then(setLib).catch(errToast)), [!!cast, !!pick]);
  if (!cast || !lib) return null;
  const setAll = (paths: (string | number)[][], value: any, label: string) =>
    saveShots(project, episode, {[shot]: paths.map((path) => ({op: 'set', path, value}))}, tx('镜头 {0} {1}', no, label)).then(load).catch(() => {});
  const set = (path: (string | number)[], value: any, label: string) => setAll([path], value, label);
  const thumb = (kind: 'places' | 'costumes', v: Named) => {
    const e = v && lib[kind].find((x) => x.id === v.id);
    return e?.preview ? <img className={`ct-pic ${kind}`} src={e.preview} alt={e.zh} /> : <span className={`ct-pic ${kind} none`} />;
  };
  const name = (kind: 'places' | 'costumes' | 'faces', v: Named) => {
    const e = v && lib[kind].find((x) => x.id === v.id);
    return e ? nm(e) : v?.name ?? '';
  };
  const who = (p: Person) => p.name || (p.army ? tx('军队') : p.extra ? tx('背景里的人') : tx('没有名字的人'));
  const cur = pick && (pick.kind === 'places' ? cast.place : cast.people.find((p) => JSON.stringify([...p.path, 'costume']) === JSON.stringify(pick.paths[0]))?.costume);
  // people without a card who wear the same are one row, and change together
  const rows: Person[][] = [];
  for (const p of cast.people) {
    const same = !p.card && rows.find(([q]) => !q.card && q.army === p.army && q.extra === p.extra && q.costume?.id === p.costume?.id && q.costume?.name === p.costume?.name);
    if (same) same.push(p); else rows.push([p]);
  }
  // faces: whoever acts; people in the background only when the shot already gives them one
  const talkers = cast.people.filter((p) => !p.army && p.acts.length && (p.card || p.costume) && (!p.extra || p.acts.some((a) => a.face)));
  return (<>
    {cast.tone && <TonePanel project={project} episode={episode} shot={shot} no={no} sceneNo={sceneNo} tones={lib.tones} state={cast.tone} done={load} />}
    <div className="pp-card ct">
      <div className="pp-h"><b>{tx('人物与布景')}</b></div>
      {cast.template !== 'stick' && <div className="ct-row">{thumb('places', cast.place)}
        <span className="ct-name">{cast.place ? name('places', cast.place) : <span className="dim">{tx('没有布景')}</span>}</span>
        <button className="pp-chip" onClick={() => setPick({kind: 'places', paths: [['params', 'place']], label: tx('布景')})}>{tx('更换')}</button>
      </div>}
      {rows.map(([p, ...more]) => (
        <div className="ct-row" key={p.path.join('.')}>
          {p.card ? <span className="ct-dot" style={{background: p.color}} /> : thumb('costumes', p.costume ?? null)}
          <span className="ct-name"><b>{who(p)}{more.length > 0 && ` ×${more.length + 1}`}</b>{p.card && !p.final && <span className="ct-draft" title={tx('在「资产」里看定稿图，确认后再批量出镜头')}>{tx('未定稿')}</span>}
            {!p.card && <div className="dim">{p.costume ? name('costumes', p.costume) : tx('没有服饰')}</div>}</span>
          {p.card
            ? <label className="dim" title={tx('长相、身材、颜色在角色卡上，所有镜头一致')}>{tx('造型')} <select className="es" value={p.look} onChange={(ev) => set([...p.path, 'look'], ev.target.value, tx('{0} 造型 {1}', p.name, ev.target.value))}>
              {!p.looks!.includes(p.look ?? '') && <option>{p.look}</option>}{p.looks!.map((l) => <option key={l}>{l}</option>)}</select></label>
            : <button className="pp-chip" onClick={() => setPick({kind: 'costumes', paths: [p, ...more].map((x) => [...x.path, 'costume']), label: tx('{0} 服饰', who(p))})}>{tx('更换')}</button>}
        </div>
      ))}
      {talkers.map((p) => (
        <div className="ct-faces" key={'f' + p.path.join('.')}>
          <span className="dim">{tx('表情')} · {who(p)}</span>
          {p.acts.map((a) => (
            <label key={a.i} className="ct-face"><span className="dim">{tx('{0}–{1} 秒', a.from, a.to)}</span>
              <select className="es" value={a.face ? a.face.id ?? '?' : ''} onChange={(ev) => { const f = lib.faces.find((x) => x.id === ev.target.value); void set([...p.path, 'acts', a.i, 'face'], f ? f.zh : null, tx('{0} 表情 {1}', who(p), f ? nm(f) : tx('不变'))); }}>
                <option value="">{a.i ? tx('（接着上一个）') : tx('（平静）')}</option>
                {a.face && !a.face.id && <option value="?">{a.face.name}</option>}
                {lib.faces.map((f) => <option key={f.id} value={f.id}>{nm(f)}</option>)}
              </select></label>
          ))}
        </div>
      ))}
      {pick && <Gallery kind={pick.kind} title={pick.label} list={lib[pick.kind]} cur={cur?.id ?? null} three={cast.template === 'army3d'} onClose={() => setPick(null)}
        onPick={(e) => setAll(pick.paths, e.zh, `${pick.label} ${nm(e)}`)} />}
    </div>
  </>);
}

function Gallery({kind, title, list, cur, three, onPick, onClose}: {kind: 'places' | 'costumes'; title: string; list: Entry[]; cur: string | null; three: boolean; onPick: (e: Entry) => void; onClose: () => void}) {
  const [era, setEra] = useState('');
  const [over, setOver] = useState<string | null>(null);
  useEffect(() => {
    const esc = (ev: KeyboardEvent) => ev.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  const ANY = '任何时代';   // (an entry may name several eras, with spaces between)
  const eras = [...new Set(list.flatMap((x) => x.era.split(' ')))].filter((x) => x && x !== ANY);
  const show = list.filter((x) => !era || x.era === ANY || x.era.split(' ').includes(era));
  const info = list.find((x) => x.id === (over ?? cur));
  return ReactDOM.createPortal(
    <div className="ct-box">
      <div className="fx-head"><b>{title}</b><span className="spacer" /><span className="dim">{tx('点一下就换，左边预览会跟着变')}</span><button className="pw-shot-ok" onClick={onClose}>✕</button></div>
      <div className="fx-chips ct-eras">{['', ...eras].map((x) => <button key={x} className={`pw-shot-ok ${era === x ? 'on' : ''}`} onClick={() => setEra(x)}>{x ? tx(x) : tx('全部')}</button>)}</div>
      <div className={`ct-grid ${kind}`}>
        {show.map((x) => (
          <div key={x.id} className={`bb-card ct-card ${x.id === cur ? 'on' : ''}`} onClick={() => x.id !== cur && onPick(x)} onMouseEnter={() => setOver(x.id)} onMouseLeave={() => setOver(null)}>
            {x.preview ? <img src={x.preview} alt={x.zh} /> : <div className="bb-thumb none">{nm(x)}</div>}
            <b>{nm(x)}</b>
            {kind === 'places' && three && !x.three && <div className="ct-draft">{tx('只有二维，这里会是空地')}</div>}
            {x.id === cur && <span className="bb-cur">{tx('● 当前')}</span>}
          </div>
        ))}
      </div>
      <div className="ct-info">{info ? <><b>{nm(info)}</b><div>{tx('依据：')}{info.source || '—'}</div><div className="dim">{tx('推想：')}{info.guess || '—'}</div></> : <span className="dim">{tx('鼠标放到图上，看依据和推想')}</span>}</div>
    </div>,
    document.body,
  );
}
