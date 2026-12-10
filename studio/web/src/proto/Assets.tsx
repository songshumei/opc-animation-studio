// 资产: the global asset library. Left panel = grouped list (groups are only for tidying); an asset opens as a tab.
import React, {useEffect, useMemo, useState} from 'react';
import {api, store} from '../api';
import {assetsChanged} from '../api';
import {ask, choose, confirmBox, errToast, openAsset, openShot, tabs, toast, useStore, useTabs, openWorkshop} from '../ui';
import './proto.css';
import {PromptPanel} from './PromptCard';
import {tx} from '../i18n';

export type AStyle = {state: 'final' | 'draft' | 'missing'; images: string[]; by?: string | null; info: Record<string, any>; busy?: {what: string; since: number} | null; error?: string | null};
export type AssetRow = {id: string; kind: '角色' | '场景' | '道具'; name: string; en: string; era: string; scope: string; group: string | null;
  look: string; seed: number; aliases?: string[]; used: {project: string; episode: string; shot: string}[]; styles: Record<string, AStyle>;
  // 提示词卡 (PromptCard.tsx)
  dims?: Record<string, string>; prompt?: string; prompt_segs?: Record<string, string>; prompt_en?: string; en_src?: string; tags?: string[]; from?: string | null};
export type Lib = {styles: Record<string, {name: string; figure: string; scene: string}>; groups: {id: string; name: string}[]; style: string | null;
  assets: AssetRow[]; wanted: {name: string; id: string | null; scenes: string[]}[]};

const KINDS = ['角色', '场景', '道具'] as const;
const STATE_LABEL = {final: tx('已定稿'), draft: tx('待确认'), missing: tx('缺')};
/** Names in scene asset lists that are not library assets (drawn by templates). */
const NOT_ASSETS = new Set(['地图', '群聊界面', '可信度印章']); // drawn by templates / overlays, not library images

/** The project whose workbench is in front (or the last one opened): its art style decides which images count. */
export function currentProject(): string | null {
  const a = tabs.tabs.find((t) => t.key === tabs.active);
  const w = a?.kind === 'workbench' ? a : [...tabs.tabs].reverse().find((t) => t.kind === 'workbench');
  if (w && w.kind === 'workbench') {
    if (localStorage.getItem('last-project') !== w.project) localStorage.setItem('last-project', w.project);
    return w.project;
  }
  // no workbench open (e.g. every tab closed): keep the project last worked on, not simply the first in the list
  const last = localStorage.getItem('last-project');
  return (last && store.projects.some((p) => p.id === last) ? last : null) ?? store.projects[0]?.id ?? null;
}

export const imgUrl = (id: string, style: string, file: string, tick = store.assetsTick) => `/api/assets/${id}/${style}/${file}?v=${tick}`;
const mainFile = (a: AssetRow) => (a.kind === '角色' ? 'sheet.png' : 'main.png');
const thumbFile = (a: AssetRow, st: AStyle) => (a.kind === '角色' ? (st.images.includes('front.png') ? 'front.png' : 'sheet.png') : a.kind === '道具' && st.images.includes('cut.png') ? 'cut.png' : 'main.png');

export function useLibrary(project: string | null) {
  const s = useStore();
  const [lib, setLib] = useState<Lib | null>(null);
  useEffect(() => {
    api.get(`/api/assets${project ? `?project=${project}` : ''}`).then(setLib).catch(errToast);
  }, [project, s.assetsTick, s.fsTick]);
  return lib;
}

/** The style a project uses an asset in: the one its shots draw it with (火柴人 shots: "stick"), else the project's. */
export function usedStyle(a: AssetRow, style: string | null, project?: string | null, lib?: Lib | null): string | null {
  return (a.used as any[]).find((u) => u.style && (!project || u.project === project))?.style
    ?? (a.kind === '角色' && (lib as any)?.char_style) ?? style;  // 火柴人 project: characters are judged in the stick style
}

/** Pick the style an asset is shown in: the project's, else any style that has images. */
function shownStyle(a: AssetRow, style: string | null): string | null {
  if (style && a.styles[style]?.state !== 'missing') return style;
  return Object.keys(a.styles).find((k) => a.styles[k].state !== 'missing') ?? style;
}

export async function newAsset(lib: Lib, preset: Partial<AssetRow> = {}, project?: string | null) {
  const v = await ask(tx('新建资产'), [
    {name: 'kind', label: tx('类型'), options: KINDS.map((k) => ({value: k, label: tx(k)})), value: preset.kind ?? '角色'},
    {name: 'name', label: tx('名称（中文，查重用）'), value: preset.name ?? ''},
    {name: 'en', label: tx('英文名（可空，编号由它生成）'), value: preset.en ?? ''},
    {name: 'era', label: tx('时代'), value: preset.era ?? ''},
    {name: 'scope', label: tx('范围'), options: [{value: '公共', label: tx('公共：历史人物、真实地点、文物、通用角色')}, ...(project ? [{value: project, label: tx('只属于这个项目（{0}）', store.projects.find((p) => p.id === project)?.title ?? project)}] : [])]},
    {name: 'group', label: tx('分组'), options: [{value: '', label: tx('未分组')}, ...lib.groups.map((g) => ({value: g.id, label: g.name}))]},
    {name: 'look', label: tx('外观描述（越具体越好：长相、年龄、衣着颜色；场景写布局、陈设、光线）'), multiline: true, value: preset.look ?? ''},
  ], tx('建好，去生成'));
  if (!v) return;
  try {
    const r = await api.post('/api/assets', {...v, group: v.group || null});
    assetsChanged();
    openAsset(r.id, v.name);
  } catch (e) {
    errToast(e);
  }
}

// ---------------- left panel ----------------

export function AssetsPanel() {
  useTabs();
  const project = currentProject();
  const lib = useLibrary(project);
  const [q, setQ] = useState('');
  const [tagF, setTagF] = useState<Set<string>>(() => new Set(JSON.parse(localStorage.getItem('assets-tags') || '[]')));
  useEffect(() => localStorage.setItem('assets-tags', JSON.stringify([...tagF])), [tagF]);
  const [showTags, setShowTags] = useState(() => localStorage.getItem('assets-show-tags') === '1');
  const [filter, setFilter] = useState<'all' | 'used' | 'missing'>(() => (localStorage.getItem('assets-filter') as any) || 'all');
  const [closed, setClosed] = useState<Set<string>>(() => new Set(JSON.parse(localStorage.getItem('assets-closed') || '[]')));
  const [drag, setDrag] = useState<string | null>(null);
  const [pick, setPick] = useState<Set<string> | null>(null);   // null = not picking
  useEffect(() => localStorage.setItem('assets-filter', filter), [filter]);
  const toggle = (g: string) => setClosed((c) => {
    const n = new Set(c);
    n.has(g) ? n.delete(g) : n.add(g);
    localStorage.setItem('assets-closed', JSON.stringify([...n]));
    return n;
  });
  if (!lib) return <section className="pa-panel"><div className="view-title"><span>{tx('资产')}</span></div><div className="dim" style={{padding: 12}}>{tx('正在读取…')}</div></section>;
  const style = lib.style;
  const usedHere = (a: AssetRow) => a.used.some((u) => u.project === project);
  const list = lib.assets.filter((a) => {
    if (q && !(a.name + a.en + a.id + (a.aliases ?? []).join('') + (a.tags ?? []).join('') + (a.prompt ?? '')).toLowerCase().includes(q.toLowerCase())) return false;
    if ([...tagF].some((t) => (t.startsWith('类型:') ? a.kind !== t.slice(3) : t.startsWith('范围:') ? (t === '范围:公共' ? a.scope !== '公共' : a.scope === '公共') : !(a.tags ?? []).includes(t)))) return false;
    if (!tagF.has('状态:废弃') && (a.tags ?? []).includes('状态:废弃')) return false;
    if (filter === 'used' && !usedHere(a) && !lib.wanted.some((w) => w.id === a.id)) return false;
    if (filter === 'missing' && (!usedStyle(a, style, project, lib) || a.styles[usedStyle(a, style, project, lib)!]?.state === 'final')) return false;
    return true;
  });
  const missingNew = lib.wanted.filter((w) => !w.id && !NOT_ASSETS.has(w.name));
  const groups = [...lib.groups, {id: '', name: tx('未分组')}];
  const moveTo = (aid: string, gid: string) => api.patch(`/api/assets/${aid}`, {group: gid || null}).then((r: any) => (assetsChanged(), r)).catch(errToast);
  const groupMenu = async (g: {id: string; name: string}) => {
    const v = await choose(tx('分组「{0}」', g.name), tx('分组只是为了整理列表，改名、删除都不影响镜头。删除后里面的资产变成「未分组」。'), [
      {label: tx('取消'), value: '', kind: 'secondary'}, {label: tx('上移'), value: 'up', kind: 'secondary'}, {label: tx('下移'), value: 'down', kind: 'secondary'},
      {label: tx('删除分组'), value: 'del', kind: 'danger'}, {label: tx('改名'), value: 'rename'}]);
    if (v === 'rename') {
      const r = await ask(tx('分组改名'), [{name: 'name', label: tx('名称'), value: g.name}], tx('改名'));
      if (r?.name) api.patch(`/api/asset-groups/${g.id}`, {name: r.name}).catch(errToast);
    } else if (v === 'up' || v === 'down') api.patch(`/api/asset-groups/${g.id}`, {move: v === 'up' ? -1 : 1}).catch(errToast);
    else if (v === 'del') api.del(`/api/asset-groups/${g.id}`).catch(errToast);
  };
  const addGroup = async () => {
    const r = await ask(tx('新建分组'), [{name: 'name', label: tx('名称（只为整理，没有业务含义）')}], tx('建'));
    if (r?.name) api.post('/api/asset-groups', {name: r.name}).catch(errToast);
  };
  // 批量定稿 / 取消定稿: pick mode — tick assets (rows, or a whole group), then confirm. Only assets with images can be picked.
  const styleOf = (a: AssetRow) => usedStyle(a, style, project, lib) ?? shownStyle(a, style);
  const pickable = (a: AssetRow) => { const st = styleOf(a); return !!(st && a.styles[st] && a.styles[st].state !== 'missing' && !a.styles[st].busy); };
  const flip = (ids: string[], on?: boolean) => setPick((x) => {
    const n = new Set(x ?? []);
    const add = on ?? ids.some((id) => !n.has(id));
    ids.forEach((id) => (add ? n.add(id) : n.delete(id)));
    return n;
  });
  const picked = pick ? lib.assets.filter((a) => pick.has(a.id) && pickable(a)) : [];
  const nDraft = picked.filter((a) => a.styles[styleOf(a)!].state !== 'final').length, nFinal = picked.length - nDraft;
  const setFinal = async (on: boolean) => {
    const xs = picked.filter((a) => (a.styles[styleOf(a)!].state === 'final') !== on);
    if (!xs.length) return;
    const names = xs.map((a) => a.name);
    if (!(await confirmBox(on ? tx('定稿') : tx('取消定稿'), tx('{0}这 {1} 个资产：\n{2}', on ? '定稿' : '取消定稿', names.length, names.join('、')), tx('{0} {1} 个', on ? '定稿' : '取消定稿', names.length), !on))) return;
    api.post('/api/assets-final', {on, items: xs.map((a) => ({id: a.id, style: styleOf(a)}))})
      .then((r: any) => (assetsChanged(), setPick(new Set()), toast(tx('已{0} {1} 个{2}', on ? '定稿' : '取消定稿', r.done.length, r.skipped.length ? `，跳过 ${r.skipped.length} 个` : '')))).catch(errToast);
  };
  const nMissing = style ? lib.assets.filter((a) => a.styles[usedStyle(a, style, project, lib)!]?.state !== 'final' && (usedHere(a) || lib.wanted.some((w) => w.id === a.id))).length + missingNew.length : 0;
  return (
    <section className="pa-panel">
      <div className="view-title">
        <span>{tx('资产')}</span><span className="spacer" />
        <button className="icon-btn" title={tx('新建角色：打开角色工坊，点选出外观和三视图提示词')} onClick={() => openWorkshop()}><i className="codicon codicon-person-add" /></button>
        <button className="icon-btn" title={tx('新建场景 / 道具（角色请用左边的角色工坊）')} onClick={() => newAsset(lib, {}, project)}><i className="codicon codicon-add" /></button>
        <button className={`icon-btn ${pick ? 'on' : ''}`} title={pick ? tx('退出勾选') : tx('勾选资产，批量定稿 / 取消定稿')} onClick={() => setPick(pick ? null : new Set())}><i className="codicon codicon-check-all" /></button>
        <button className="icon-btn" title={tx('新建分组（只为整理列表）')} onClick={addGroup}><i className="codicon codicon-new-folder" /></button>
      </div>
      <div className="pa-top">
        <input className="text" placeholder={tx('搜索资产…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="pa-filter">
          {([['all', tx('全部')], ['used', tx('本项目用到的')], ['missing', tx('缺的{0}', nMissing ? ` ${nMissing}` : '')]] as const).map(([k, l]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>))}
        </div>
        <div className="pa-tagbar">
          <button className={`pa-tagtoggle ${tagF.size ? 'on' : ''}`} onClick={() => (setShowTags(!showTags), localStorage.setItem('assets-show-tags', showTags ? '0' : '1'))}>
            <i className={`codicon codicon-chevron-${showTags ? 'down' : 'right'}`} />{tx('按标签筛选')}{tagF.size ? tx('（{0}）', tagF.size) : ''}</button>
          {tagF.size > 0 && <button className="pa-tagtoggle" onClick={() => setTagF(new Set())}>{tx('清除')}</button>}
        </div>
        {showTags && <TagFilter lib={lib} sel={tagF} onToggle={(t) => setTagF((x) => { const n = new Set(x); n.has(t) ? n.delete(t) : n.add(t); return n; })} />}
        {pick && (
          <div className="pa-pickbar">
            <span>{tx('已选')} {picked.length}</span>
            <button className="pa-tagtoggle" onClick={() => flip(list.filter(pickable).map((a) => a.id), true)} title={tx('选中现在列表里所有有图的资产（搜索、筛选后的）')}>{tx('全选列表')}</button>
            <button className="pa-tagtoggle" onClick={() => setPick(new Set())}>{tx('清空')}</button>
            <span className="spacer" />
            <button className="btn" disabled={!nDraft} onClick={() => setFinal(true)}>{tx('定稿')}{nDraft ? ` ${nDraft}` : ''}</button>
            <button className="btn secondary" disabled={!nFinal} onClick={() => setFinal(false)}>{tx('取消定稿')}{nFinal ? ` ${nFinal}` : ''}</button>
          </div>
        )}
        <div className="dim pa-hint">
          {tx('画风：')}{style ? lib.styles[style]?.name ?? style : tx('项目没设画风')}{project ? tx('（{0}）', store.projects.find((p) => p.id === project)?.title ?? project) : ''}
        </div>
      </div>
      <div className="pa-list">
        {filter !== 'all' && missingNew.length > 0 && (
          <div className="pa-wanted">
            <div className="pa-group static">{tx('场里要用、库里还没有（')}{missingNew.length}{tx('）')}</div>
            {missingNew.map((w) => (
              <div key={w.name} className="pa-item" title={tx('用在：{0}', w.scenes.join('、'))} onClick={() => newAsset(lib, {name: w.name}, project)}>
                <span className="pa-thumb empty"><i className="codicon codicon-add" /></span><span className="pa-name">{w.name}</span><span className="pa-st missing">{tx('建一个')}</span>
              </div>
            ))}
          </div>
        )}
        {groups.map((g) => {
          const xs = list.filter((a) => (a.group ?? '') === g.id);
          if (!xs.length && (g.id === '' || q || filter !== 'all')) return null;
          const open = !closed.has(g.id);
          return (
            <div key={g.id || 'none'} className={`pa-g ${drag ? 'droppable' : ''}`} onDragOver={(e) => drag && e.preventDefault()}
              onDrop={(e) => (e.preventDefault(), drag && moveTo(drag, g.id), setDrag(null))}>
              <div className="pa-group" onClick={() => toggle(g.id)}>
                <i className={`codicon codicon-chevron-${open ? 'down' : 'right'}`} />
                {pick && (() => {
                  const ids = xs.filter(pickable).map((a) => a.id), n = ids.filter((id) => pick.has(id)).length;
                  return <input type="checkbox" className="pa-check" disabled={!ids.length} checked={!!ids.length && n === ids.length}
                    ref={(el) => { if (el) el.indeterminate = n > 0 && n < ids.length; }} title={tx('勾选 / 取消这一组')} onClick={(e) => e.stopPropagation()} onChange={() => flip(ids)} />;
                })()}
                {g.name}<span className="dim">{tx('（')}{xs.length}{tx('）')}</span>
                <span className="spacer" />
                {g.id && <button className="icon-btn" title={tx('分组：改名 / 上下移 / 删除')} onClick={(e) => (e.stopPropagation(), groupMenu(g))}><i className="codicon codicon-ellipsis" /></button>}
              </div>
              {open && xs.map((a) => {
                const ust = usedStyle(a, style, project, lib);
                const st = shownStyle(a, ust);
                const S = st ? a.styles[st] : null;
                const here = ust ? a.styles[ust] : null;
                const state = here?.state ?? 'missing';
                return (
                  <div key={a.id} className={`pa-item ${pick?.has(a.id) ? 'picked' : ''}`} draggable={!pick} onDragStart={() => setDrag(a.id)} onDragEnd={() => setDrag(null)}
                    onClick={() => (pick ? pickable(a) && flip([a.id]) : openAsset(a.id, a.name))}
                    title={pick ? (pickable(a) ? tx('点击勾选 / 取消') : tx('没有图，不能定稿')) : tx('{0} · {1}{2}\n拖到别的分组可以移动', a.kind, a.id, a.used.length ? ` · 用在 ${a.used.length} 个镜头` : '')}>
                    {pick && <input type="checkbox" className="pa-check" disabled={!pickable(a)} checked={pick.has(a.id)} onClick={(e) => e.stopPropagation()} onChange={() => flip([a.id])} />}
                    {S && S.state !== 'missing' ? <img className="pa-thumb" src={imgUrl(a.id, st!, thumbFile(a, S))} loading="lazy" /> : <span className="pa-thumb empty">{a.kind[0]}</span>}
                    <span className="pa-name">{a.name}</span>
                    {a.scope !== '公共' && <span className="pa-scope" title={tx('只属于这个项目')}>{tx('项目')}</span>}
                    {here?.busy ? <i className="codicon codicon-loading codicon-modifier-spin" title={here.busy.what} /> :
                      <span className={`pa-st ${state}`} title={state === 'missing' && S && S.state !== 'missing' ? tx('这个画风还没有；{0} 有', lib.styles[st!]?.name) : ''}>{STATE_LABEL[state]}</span>}
                    {a.used.length > 0 && <span className="pa-used" title={tx('有 {0} 个镜头用到它', a.used.length)}>{a.used.length} {tx('镜')}</span>}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------------- an asset, as a tab ----------------

export function AssetTab({id}: {id: string}) {
  useTabs();
  const project = currentProject();
  const lib = useLibrary(project);
  const a = lib?.assets.find((x) => x.id === id);
  const [style, setStyle] = useState<string | null>(null);
  const [big, setBig] = useState<string | null>(null);
  // the style this project draws it in (火柴人 shots → stick), else the project's, else any style that has images
  const st = style ?? (a && lib ? usedStyle(a, null, project, lib) ?? shownStyle(a, lib.style) : lib?.style ?? null);
  useEffect(() => setBig(null), [st]);
  const projects = useMemo(() => store.projects, [lib]);
  if (!lib) return <div className="dim" style={{padding: 20}}>{tx('正在读取…')}</div>;
  if (!a || !st) return <div className="dim" style={{padding: 20}}>{tx('资产库里没有')} {id}{tx('（可能被改了编号）。')}</div>;
  const S = a.styles[st] ?? {state: 'missing', images: [], info: {}};
  const main = mainFile(a);
  const shown = big && S.images.includes(big) ? big : S.images.includes(main) ? main : S.images[0];
  const save = (fields: Partial<AssetRow>) => api.patch(`/api/assets/${id}`, fields).then((r: any) => (assetsChanged(), r)).catch(errToast);
  const otherStyle = Object.keys(a.styles).find((k) => k !== st && a.styles[k].state !== 'missing');
  const gen = async (newSeed: boolean) => {
    if ((lib.styles[st] as any)?.engine) {  // 火柴人: drawn locally by the engine from the asset's stick look, free
      api.post(`/api/assets/${id}/generate`, {style: st}).then(() => toast(tx('重新渲染，几秒钟'))).catch(errToast);
      return;
    }
    const what = S.state === 'missing' ? tx('生成「{0}」在「{1}」画风下的{2}。', a.name, lib.styles[st]?.name ?? st, a.kind === '角色' ? '三视图（并切出正面、侧面、背面立绘）' : '主图')
      : tx('重新画「{0}」，会替换现在的{1}，已有的定稿会取消。', a.name, a.kind === '角色' ? '三视图和立绘' : '主图');
    if (!(await confirmBox(S.state === 'missing' ? tx('生成（要花钱）') : newSeed ? tx('换一张（要花钱）') : tx('按描述重新生成（要花钱）'),
      tx('{0}\n\n会调用生图接口，约 0.3 元（0.042 美元）。', what), tx('确认，花这笔钱')))) return;
    api.post(`/api/assets/${id}/generate`, {style: st, seed: newSeed ? Math.floor(Math.random() * 99999) : undefined, confirm_cost: true})
      .then(() => toast(tx('开始生成，大约半分钟'))).catch(errToast);
  };
  const addVariant = async () => {
    if ((lib.styles[st] as any)?.engine) return toast(tx('火柴人画风的姿势由引擎现场摆，不需要加变体'));
    const r = await ask(a.kind === '角色' ? tx('加一个姿势 / 表情') : tx('加一个机位'), [
      {name: 'name', label: a.kind === '角色' ? tx('名字（英文或拼音，如 kneel-sad）') : tx('名字（英文或拼音，如 low-angle）')},
      {name: 'change', label: a.kind === '角色' ? tx('要改什么（如：双膝跪地，双手反绑，低头）') : tx('机位怎么变（如：从台阶下方仰拍大殿门口）'), multiline: true},
    ], tx('下一步'));
    if (!r || !(await confirmBox(tx('生成（要花钱）'), tx('给「{0}」加{1}「{2}」：{3}\n\n会调用生图接口（图像编辑模型），约 0.3 元（0.042 美元）。', a.name, a.kind === '角色' ? '姿势' : '机位', r.name, r.change), tx('确认，花这笔钱')))) return;
    api.post(`/api/assets/${id}/variant`, {style: st, ...r, confirm_cost: true}).then(() => toast(tx('开始生成'))).catch(errToast);
  };
  const busy = S.busy;
  return (
    <div className="at-wrap">
      <div className="at-head">
        <span className={`pw-lv at-kind k-${a.kind}`}>{a.kind}</span>
        <EField className="at-title" value={a.name} onSave={(v) => save({name: v})} />
        <span className="dim">{a.id}</span>
        <span className="spacer" />
        <span className="seg-btns" title={tx('画风：每个画风各有一套图；项目用哪个画风在项目设置里定')}>
          {Object.entries(lib.styles).map(([k, v]) => (
            <button key={k} className={k === st ? 'on' : ''} onClick={() => setStyle(k)}>
              {v.name}{k === lib.style ? tx('（本项目）') : ''} · {STATE_LABEL[a.styles[k]?.state ?? 'missing']}
            </button>))}
        </span>
      </div>
      <div className="at-body">
        <div className="at-pics">
          <div className="at-main">
            {busy ? <div className="at-empty"><i className="codicon codicon-loading codicon-modifier-spin" /> {tx('正在')}{busy.what}{tx('…（大约半分钟）')}</div> :
              shown ? <img src={imgUrl(id, st, shown)} /> :
              <div className="at-empty">
                {tx('这个画风下还没有图。')}
                {otherStyle && a.kind !== '场景' ? <div className="dim">{tx('会以「')}{lib.styles[otherStyle].name}{tx('」那张为底改画，保持同一张脸。')}</div> : null}
                {otherStyle && a.kind === '场景' ? <div className="dim">{tx('会以「')}{lib.styles[otherStyle].name}{tx('」那张为底改画，保持同一个地方。')}</div> : null}
              </div>}
          </div>
          {S.error && <div className="at-err">{tx('上次生成失败：')}{S.error}</div>}
          <div className="at-thumbs">
            {S.images.map((f) => (
              <div key={f} className={`at-thumb ${f === shown ? 'cur' : ''}`} onClick={() => setBig(f)} title={S.info[f]?.prompt ?? f}>
                <img src={imgUrl(id, st, f)} loading="lazy" />
                <span>{f.replace('.png', '').replace(/^(pose|view)-/, '')}</span>
                {/^(pose|view)-/.test(f) && <button className="icon-btn" title={tx('删掉这个变体')} onClick={(e) => (e.stopPropagation(),
                  confirmBox(tx('删除'), tx('删掉 {0}？', f), tx('删除'), true).then((ok) => ok && api.del(`/api/assets/${id}/image?style=${st}&file=${f}`).catch(errToast)))}><i className="codicon codicon-close" /></button>}
              </div>
            ))}
          </div>
          <div className="at-btns">
            {S.state === 'missing' ? <button className="btn" disabled={!!busy} onClick={() => gen(false)}>{tx('生成…')}</button> : <>
              <button className="btn secondary" disabled={!!busy} onClick={() => gen(true)} title={tx('同样的描述，换一个随机种子')}>{tx('换一张')}</button>
              <button className="btn secondary" disabled={!!busy} onClick={() => gen(false)} title={tx('改了描述以后用这个')}>{tx('按描述重新生成')}</button>
              {a.kind !== '道具' && <button className="btn secondary" disabled={!!busy} onClick={addVariant}>{a.kind === '角色' ? tx('加一个姿势') : tx('加一个机位')}</button>}
              {S.state === 'final'
                ? <button className="btn secondary" onClick={() => api.post(`/api/assets/${id}/final`, {style: st, on: false}).catch(errToast)}>{tx('取消定稿')}</button>
                : <button className="btn" onClick={() => api.post(`/api/assets/${id}/final`, {style: st, on: true}).catch(errToast)}>{tx('定稿')}</button>}
            </>}
            <span className="dim at-state">{STATE_LABEL[S.state]}{S.by ? tx(' · {0} 确认', S.by) : ''}</span>
          </div>
        </div>
        <div className="at-fields">
          <Row label={tx('类型')}><span>{a.kind}</span></Row>
          <Row label={tx('英文名')}><EField value={a.en} onSave={(v) => save({en: v})} /></Row>
          <Row label={tx('时代')}><EField value={a.era} onSave={(v) => save({era: v})} /></Row>
          <Row label={tx('范围')}>
            <select className="text" value={a.scope} onChange={(e) => save({scope: e.target.value})}>
              <option value='公共'>{tx('公共（所有系列都能用）')}</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{tx('只属于「')}{p.title}{tx('」')}</option>)}
            </select>
          </Row>
          <Row label={tx('分组')}>
            <select className="text" value={a.group ?? ''} onChange={(e) => save({group: e.target.value || null})}>
              <option value="">{tx('未分组')}</option>
              {lib.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </Row>
          <Row label={tx('别名')}><EField value={(a.aliases ?? []).join(tx('、'))} placeholder={tx('剧本里可能怎么称呼它，用顿号隔开')} onSave={(v) => save({aliases: v.split(/[、,，\s]+/).filter(Boolean)})} /></Row>
          <Row label={tx('外观描述')}><EField multiline value={a.look} onSave={(v) => save({look: v})} /></Row>
          <div className="dim at-note">{tx('改了描述，点「按描述重新生成」才会换图。同一画风下的姿势、机位都从主图派生；主图换了，旧的姿势要重做。')}</div>
          <Row label={tx('用在')}>
            <div className="at-used">
              {a.used.length ? a.used.map((u) => (
                <a key={`${u.project}/${u.episode}/${u.shot}`} onClick={() => openShot(u.project, u.episode, u.shot)}>
                  {store.projects.find((p) => p.id === u.project)?.title ?? u.project} · {u.episode} · {u.shot}
                </a>)) : <span className="dim">{tx('还没有镜头用它')}</span>}
            </div>
          </Row>
        </div>
      </div>
      <PromptPanel a={a} lib={lib} />
    </div>
  );
}

/** Tag chips grouped by prefix (时代: / 阵营: / 状态: / others), plus 类型 and 范围. Selected chips must all match. */
function TagFilter({lib, sel, onToggle}: {lib: Lib; sel: Set<string>; onToggle: (t: string) => void}) {
  const all = [...new Set(lib.assets.flatMap((a) => a.tags ?? []))].sort();
  const groups: [string, string[]][] = [[tx('类型'), ['类型:角色', '类型:场景', '类型:道具']], [tx('范围'), ['范围:公共', '范围:项目']]];
  const pre = [...new Set(all.filter((t) => t.includes(':')).map((t) => t.split(':')[0]))];
  for (const p of pre) groups.push([p, [...all.filter((t) => t.startsWith(p + ':')), ...(p === '状态' && !all.includes('状态:废弃') ? ['状态:废弃'] : [])]]);
  if (!pre.includes('状态')) groups.push([tx('状态'), ['状态:定稿', '状态:草稿', '状态:废弃']]);
  const plain = all.filter((t) => !t.includes(':'));
  if (plain.length) groups.push([tx('其他'), plain]);
  return (
    <div className="pa-tags">
      {groups.map(([g, ts]) => (
        <div key={g} className="pa-tagrow"><span className="dim">{g}</span>
          {ts.map((t) => <span key={t} className={`pa-chip ${sel.has(t) ? 'on' : ''}`} onClick={() => onToggle(t)}>{tx(t.includes(':') ? t.split(':').slice(1).join(':') : t)}</span>)}
        </div>))}
    </div>
  );
}

const Row = ({label, children}: {label: string; children: React.ReactNode}) => (
  <div className="at-row"><span className="at-k">{label}</span><div className="at-v">{children}</div></div>
);

/** Click-to-edit text; saves on blur / Enter (Ctrl+Enter when multiline). */
function EField({value, onSave, multiline, className, placeholder}: {value: string; onSave: (v: string) => void; multiline?: boolean; className?: string; placeholder?: string}) {
  const [v, setV] = useState(value);
  const [edit, setEdit] = useState(false);
  useEffect(() => setV(value), [value]);
  const done = () => (setEdit(false), v !== value && onSave(v));
  if (!edit) return <span className={`at-e ${className ?? ''} ${value ? '' : 'dim'}`} onClick={() => setEdit(true)} title={tx('点击修改')}>{value || placeholder || tx('（点击填写）')}</span>;
  return multiline
    ? <textarea className="text at-ta" autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={done}
        onKeyDown={(e) => (e.key === 'Escape' && (setV(value), setEdit(false)), e.key === 'Enter' && e.ctrlKey && done())} />
    : <input className="text" autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={done}
        onKeyDown={(e) => (e.key === 'Enter' && done(), e.key === 'Escape' && (setV(value), setEdit(false)))} />;
}
