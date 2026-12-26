// 积木箱 (block box): every picture block, shelved by what a shot is for (library/blocks/_shelves.toml, data: shelves
// will be added), filtered by 2D/3D, genre and whose it is. With a shot it switches the shot's block (dry run, confirm,
// write); without one it is for browsing.
import React, {useMemo, useState} from 'react';
import ReactDOM from 'react-dom';
import {api} from '../api';
import {confirmBox, errToast, toast} from '../ui';
import {reloadNow as reload} from './edit';
import {BLOCKS, SHELVES, Genre} from './model';
import {LANG, tx} from '../i18n';

type Shot = {p: string; e: string; sid: string; no: string; cur?: string};
const nm = (id: string) => (LANG === 'en' ? BLOCKS[id]?.en : BLOCKS[id]?.zh) ?? id;

/** Switch a shot to block `tid`: ask the server what goes (dry run), confirm, write. Resolves true when switched. */
export async function switchBlock(s: Shot, tid: string): Promise<boolean> {
  const url = `/api/episodes/${s.p}/${s.e}/shots/${s.sid}/template`;
  try {
    const plan = await api.post(url, {template: tid, dry: true});
    const say: string[] = [];
    if (plan.remove?.length) say.push(tx('会删掉原来积木的参数：{0}', plan.remove.join('、')));
    if (plan.keep?.length) say.push(tx('保留 3D 共有的参数：{0}', plan.keep.join('、')));
    if (plan.missing?.length) say.push(tx('运镜对准的「{0}」新积木里没有，换完要改运镜', plan.missing.join('、')));
    if (plan.unchecked?.length) say.push(tx('运镜对准的「{0}」没法预先检查（2D 积木的目标写在参数里），换完看一下预览', plan.unchecked.join('、')));
    say.push(tx('分镜文字、画面文字、音效、转场不动。'));
    if (!(await confirmBox(tx('镜头 {0} 换成「{1}」？', s.no, nm(tid)), say.join('；'), tx('换')))) return false;
    await api.post(url, {template: tid});
    toast(tx('镜头 {0} 换成了「{1}」', s.no, nm(tid)));
    setTimeout(reload, 600);
    return true;
  } catch (err) {
    errToast(err);
    return false;
  }
}

export const BlockBox: React.FC<{project: string; genre?: Genre | null; shot?: Shot; onClose: () => void}> = ({project, genre, shot, onClose}) => {
  const [shelf, setShelf] = useState('');
  const [q, setQ] = useState('');
  const [dims, setDims] = useState<string[]>([]);
  const [others, setOthers] = useState(false);
  const cur = shot?.cur ? BLOCKS[shot.cur]?.stick_of ?? shot.cur : undefined;
  const [sel, setSel] = useState<string>(cur ?? '');
  const gids = genre?.ids ?? [];
  const prefer = genre?.blocks?.prefer ?? [];
  // stick versions (stick<id>) are not cards of their own: the 3D block's card offers them
  const all = useMemo(() => Object.keys(BLOCKS).filter((k) => !BLOCKS[k].stick_of && (BLOCKS[k].layer ?? 'scene') === 'scene'), []);
  const visible = (k: string) => others || BLOCKS[k].scope !== 'project' || BLOCKS[k].project === project || k === cur;
  const match = (k: string) => {
    const b = BLOCKS[k];
    if (dims.length && !dims.includes(b.dim ?? '')) return false;
    if (!q.trim()) return true;
    const s = q.trim().toLowerCase();
    return [k, b.zh, b.en, b.what].some((x) => (x ?? '').toLowerCase().includes(s));
  };
  const rank = (k: string) => {
    const b = BLOCKS[k], pi = prefer.indexOf(k);
    const fits = !b.genres?.length || b.genres.some((g) => gids.includes(g));
    return (pi >= 0 ? pi : 100) * 10 + (fits ? 0 : 1000) + (b.scope === 'project' ? 3 : 0);
  };
  const pool = all.filter((k) => visible(k) && match(k));
  const onShelf = (k: string, s: string) => !s || (BLOCKS[k].shelves ?? []).includes(s);
  const cards = pool.filter((k) => onShelf(k, shelf)).sort((a, b) => rank(a) - rank(b) || nm(a).localeCompare(nm(b)));
  const hidden = all.filter((k) => !visible(k) && match(k) && onShelf(k, shelf)).length;
  const b = sel ? BLOCKS[sel] : undefined;
  const stickId = sel && BLOCKS['stick' + sel]?.stick_of === sel ? 'stick' + sel : '';
  const shelfName = (id: string) => {
    const s = SHELVES.find((x) => x.id === id);
    return s ? (LANG === 'en' ? s.en : s.zh) : id;
  };
  const use = (tid: string) => shot && switchBlock(shot, tid).then((ok) => ok && onClose());
  const togDim = (d: string) => setDims(dims.includes(d) ? dims.filter((x) => x !== d) : [...dims, d]);
  return ReactDOM.createPortal(
    <div className="fx-back" onClick={onClose}>
      <div className="fx-box bb-box" onClick={(ev) => ev.stopPropagation()}>
        <div className="fx-head">
          <b>{shot ? tx('镜头 {0} · 换画面积木', shot.no) : tx('积木箱')}</b>
          <input className="bb-q" placeholder={tx('搜名字或说明…')} value={q} onChange={(ev) => setQ(ev.target.value)} autoFocus />
          {['2d', '3d'].map((d) => <button key={d} className={`pw-shot-ok ${dims.includes(d) ? 'on' : ''}`} onClick={() => togDim(d)}>{d.toUpperCase()}</button>)}
          {gids.length > 0 && <span className="dim" title={tx('同题材和通用的积木排在前面；别的题材的排在后面，不藏起来')}>{tx('题材：{0}', genre?.name ?? gids.join('+'))}</span>}
          <label className="dim bb-others" title={tx('别的项目定制的场景（一集专用）')}><input type="checkbox" checked={others} onChange={(ev) => setOthers(ev.target.checked)} /> {tx('显示别的项目专用的')}</label>
          <span className="spacer" /><span className="dim">library/blocks/</span>
          <button className="pw-shot-ok" onClick={onClose}>✕</button>
        </div>
        <div className="bb-body">
          <div className="bb-shelves">
            {[{id: '', zh: '全部', en: 'All'}, ...SHELVES].map((s) => {
              const n = pool.filter((k) => onShelf(k, s.id)).length;
              return <div key={s.id} className={`bb-shelf ${shelf === s.id ? 'on' : ''}`} onClick={() => setShelf(s.id)} title={(s as any).ask ? `${(s as any).ask}（${(s as any).examples ?? ''}）` : ''}>
                <span>{LANG === 'en' ? s.en : tx(s.zh)}</span><span className="dim">{n}</span></div>;
            })}
          </div>
          <div className="bb-cards">
            {cards.map((k) => {
              const x = BLOCKS[k];
              return (
                <div key={k} className={`bb-card ${sel === k ? 'on' : ''}`} onClick={() => setSel(k)} onDoubleClick={() => shot && k !== cur && use(k)}>
                  {x.preview ? <div className="bb-thumb" style={{backgroundImage: `url(${x.preview})`}} /> : <div className="bb-thumb none">{nm(k)}</div>}
                  <b>{nm(k)}</b>
                  <div className="dim">{(x.dim ?? '').toUpperCase()} · {x.genres?.length ? x.genres.join(' / ') : tx('通用')}{x.scope === 'project' ? ' · ' + tx('定制') : ''}</div>
                  {k === cur && <span className="bb-cur">{tx('● 当前')}</span>}
                </div>
              );
            })}
            {!cards.length && <div className="dim" style={{padding: 12}}>{tx('这个货架上没有符合条件的积木')}</div>}
            {hidden > 0 && <div className="dim bb-hidden" onClick={() => setOthers(true)}>{tx('还有 {0} 块别的项目专用的，点这里显示', hidden)}</div>}
          </div>
          <div className="bb-detail">
            {b ? <>
              <h3>{nm(sel)} {sel === cur && <span className="bb-cur">{tx('● 当前')}</span>}</h3>
              <div className="dim"><code>{sel}</code> · {(b.dim ?? '').toUpperCase()} · {b.scope === 'project' ? tx('定制：{0}', b.project ?? '') : tx('公共')}</div>
              {b.preview ? <img className="fx-prev" src={b.preview} alt={sel} /> : <div className="dim">{tx('（还没有预览图）')}</div>}
              {b.what && <p>{b.what}</p>}
              <div className="dim">{tx('货架：')}{(b.shelves ?? []).map(shelfName).join('、')}</div>
              {Object.keys(b.params ?? {}).length > 0 && <div className="dim">{tx('参数：')}{Object.entries(b.params ?? {}).slice(0, 12).map(([n, z]) => `${n}（${String(z).split(/[：，（]/)[0]}）`).join('、')}{Object.keys(b.params ?? {}).length > 12 ? ' …' : ''}</div>}
              {b.anchors?.length ? <div className="dim">{tx('运镜能对准：')}{b.anchors.join('、')}</div> : null}
              {b.example && <details className="bb-example"><summary>{tx('示例镜头（可以直接抄）')}<button className="pw-shot-ok" onClick={(ev) => { ev.preventDefault(); navigator.clipboard?.writeText(b.example!).then(() => toast(tx('示例已复制'))); }}>{tx('复制')}</button></summary><pre>{b.example}</pre></details>}
              {shot && <div className="bb-use">
                <button className="btn" disabled={sel === cur && shot.cur === sel} onClick={() => use(sel)}>{tx('用这块')}</button>
                {stickId && <button className="btn secondary" disabled={shot.cur === stickId} onClick={() => use(stickId)} title={tx('同一个场景，人物画成 Q 版火柴人')}>{tx('用火柴人版')}</button>}
              </div>}
            </> : <div className="dim">{tx('点一块积木看详情')}</div>}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
