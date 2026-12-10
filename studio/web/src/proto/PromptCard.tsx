// 提示词卡: the prompt part of an asset tab. Dropdown dimensions (from workspace/library/prompts/vocab.toml) draft the prompt;
// the saved prompt is plain text the user can edit freely. Each generated segment is remembered (prompt_segs), so changing a
// dropdown later replaces only that segment and keeps hand edits elsewhere; a segment the user rewrote is asked about.
import React, {useEffect, useState} from 'react';
import {api} from '../api';
import {assetsChanged} from '../api';
import {ask, choose, confirmBox, errToast, openAsset, openWorkshop, toast, copyText} from '../ui';
import type {AssetRow, Lib} from './Assets';

export type Opt = {v: string; cn: string; en: string; tag: string; stick: string};
export type Dim = {key: string; stick: boolean; preset?: boolean; options: Opt[]};
type Seg = {cn: string; en: string};
export type Role = {emo: string; name: string; cn: string; en: string; fill: Record<string, string>; cat: string};
export type Sheet = {styles: {v: string; cn: string; en: string}[]; backgrounds: {v: string; cn: string; en: string}[]; ratios: {v: string; cn: string; en: string}[]; cn: string; en: string};
export type Vocab = Record<string, {dims: Dim[]; segments: Seg[]; presets?: {cat: string; emo: string; roles: Role[]}[]; sheet?: Sheet | null}>;

/** The 三视图 (turnaround sheet) prompt for a character's appearance; style / background / ratio are the last ones used in the 角色工坊. */
export type SheetPick = {style: string; bg: string; ratio: string};
export const sheetPick = (): SheetPick => ({style: '扁平讲解动画', bg: '浅灰', ratio: '16:9', ...JSON.parse(localStorage.getItem('ws-sheet') || '{}')});
export function sheetPrompt(S: Sheet, look: {cn: string; en: string}, p: SheetPick) {
  const f = (xs: Sheet['styles'], v: string) => xs.find((x) => x.v === v) ?? xs[0] ?? {v: '', cn: '', en: ''};
  const st = f(S.styles, p.style), bg = f(S.backgrounds, p.bg), ra = f(S.ratios, p.ratio);
  const fill = (t: string, lang: 'cn' | 'en', body: string) => t.replace('{画风}', st[lang]).replace('{外观}', body).replace('{背景}', bg[lang]).replace('{画幅}', ra[lang]);
  return {cn: fill(S.cn, 'cn', look.cn), en: look.en ? fill(S.en, 'en', look.en) : ''};
}

let vocabCache: Promise<Vocab> | null = null;
export const loadVocab = (fresh = false) => (vocabCache && !fresh ? vocabCache : (vocabCache = api.get('/api/prompts/vocab')));
export function useVocab() {
  const [v, setV] = useState<Vocab | null>(null);
  useEffect(() => void loadVocab().then(setV).catch(errToast), []);
  return v;
}

const optOf = (d: Dim, value: string | undefined): Opt | null =>
  value === undefined || value === '' ? null : d.options.find((o) => o.v === value) ?? {v: value, cn: value, en: '', tag: '', stick: ''};

/** Fill each segment template from the chosen options; a segment whose dimensions are all empty is left out. */
export function compose(V: {dims: Dim[]; segments: Seg[]}, dims: Record<string, string>) {
  const by = Object.fromEntries(V.dims.map((d) => [d.key, d]));
  const segs: Record<string, string> = {};
  const en: string[] = [];
  for (const s of V.segments) {
    const keys = [...s.cn.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
    const opts = keys.map((k) => (by[k] ? optOf(by[k], dims[k]) : null));
    if (opts.every((o) => !o || !o.cn)) continue;
    segs[s.cn] = s.cn.replace(/\{([^}]+)\}/g, (_, k) => optOf(by[k], dims[k])?.cn ?? '');
    const e = s.en.replace(/\{([^}]+)\}/g, (_, k) => optOf(by[k], dims[k])?.en || optOf(by[k], dims[k])?.cn || '');
    if (e.trim()) en.push(e.trim());
  }
  return {segs, cn: Object.values(segs).join('，'), en: en.join(', ').replace(/\ba ([aeiou])/gi, 'an $1')};
}

/** Put the new segments into the (possibly hand-edited) prompt. A segment whose old text is no longer in the prompt was rewritten by hand: reported. */
function merge(text: string, oldSegs: Record<string, string>, newSegs: Record<string, string>, order: string[]) {
  const conflicts: {key: string; old: string; nw: string}[] = [];
  for (const k of order) {
    const o = oldSegs[k], n = newSegs[k];
    if (o === n) continue;
    if (o && text.includes(o)) {
      if (n) text = text.replace(o, n);
      else text = text.includes('，' + o) ? text.replace('，' + o, '') : text.includes(o + '，') ? text.replace(o + '，', '') : text.replace(o, '');
    } else if (!o && n) {
      const prev = order.slice(0, order.indexOf(k)).reverse().map((p) => newSegs[p] && text.includes(newSegs[p]) ? newSegs[p] : oldSegs[p] && text.includes(oldSegs[p]) ? oldSegs[p] : '').find(Boolean);
      text = prev ? text.replace(prev, prev + '，' + n) : text ? `${text}，${n}` : n;
    } else if (o) conflicts.push({key: k, old: o, nw: n ?? ''});
  }
  return {text, conflicts};
}

export const autoTags = (V: {dims: Dim[]}, dims: Record<string, string>) =>
  V.dims.map((d) => optOf(d, dims[d.key])?.tag).filter((t): t is string => !!t);

export const FEMALE = /王后|（女）|长发 \+ 裙/;
export const MALE = /王子|（男）|胡|须/;
const DERIVE_LOCKS = ['性别', '时代服饰', '服装主色', '头饰', '火柴人造型'];
const lockKey = (id: string) => `prompt-locks:${id}`;
export const pick = <T,>(a: T[], not?: T) => {
  const o = a.filter((x) => x !== not);
  return o[Math.floor(Math.random() * o.length)] ?? a[0];
};

export function PromptPanel({a: a0, lib}: {a: AssetRow; lib: Lib}) {
  // what was just saved shows at once, before the library reloads
  const [pend, setPend] = useState<Partial<AssetRow> | null>(null);
  useEffect(() => setPend(null), [a0]);
  const a: AssetRow = pend ? {...a0, ...pend} : a0;
  const vocab = useVocab();
  const V = vocab?.[a.kind];
  const [locks, setLocks] = useState<Record<string, boolean>>(() => JSON.parse(localStorage.getItem(lockKey(a.id)) || '{}'));
  useEffect(() => localStorage.setItem(lockKey(a.id), JSON.stringify(locks)), [locks, a.id]);
  const [tab, setTab] = useState<'cn' | 'en'>('cn');
  const [draft, setDraft] = useState<string | null>(null); // unsaved text in the box
  const [changed, setChanged] = useState<Set<string>>(new Set()); // segments the last dropdown change replaced (highlight)
  const [busy, setBusy] = useState('');
  useEffect(() => setDraft(null), [a.prompt, a.prompt_en, tab]);

  const dims = a.dims ?? {};
  const prompt = a.prompt ?? '';
  const comp = V ? compose(V, dims) : null;
  const edited = !!prompt && !!comp && prompt !== comp.cn;
  const enStale = !!a.prompt_en && (a.en_src === 'auto' ? edited : a.en_src !== prompt);
  const save = (f: Partial<AssetRow>) => {
    setPend((p) => ({...(p ?? {}), ...f}));
    return api.patch(`/api/assets/${a.id}`, f).then((r: any) => (assetsChanged(), r)).catch((e) => (setPend(null), errToast(e)));
  };

  /** New dimension values: recompose, merge into the saved prompt, update auto tags and the auto English. */
  const setDims = async (nd: Record<string, string>) => {
    if (!V) return;
    const nc = compose(V, nd);
    const order = V.segments.map((s) => s.cn);
    let text = nc.cn;
    if (prompt) {
      const m = merge(prompt, a.prompt_segs ?? {}, nc.segs, order);
      text = m.text;
      for (const c of m.conflicts) {
        const v = await choose('这一段你手改过', `原来生成的是「${c.old}」，你改过它。\n现在下拉框要换成「${c.nw || '（不写）'}」。`, [
          {label: '保留我改的', value: 'keep', kind: 'secondary'}, {label: '用新的（加在末尾）', value: 'new'}]);
        if (v === 'new' && c.nw) text = `${text}，${c.nw}`;
      }
    }
    const oldAuto = new Set(autoTags(V, dims));
    const tags = [...new Set([...(a.tags ?? []).filter((t) => !oldAuto.has(t)), ...autoTags(V, nd)])];
    const autoEn = !a.prompt_en || a.en_src === 'auto';
    setChanged(new Set(Object.keys(nc.segs).filter((k) => nc.segs[k] !== (a.prompt_segs ?? {})[k])));
    save({dims: nd, prompt: text, prompt_segs: nc.segs, tags, ...(autoEn && text === nc.cn ? {prompt_en: nc.en, en_src: 'auto'} : {})});
  };
  const roll = (keys: string[]) => {
    if (!V) return;
    const nd = {...dims};
    for (const d of V.dims) if (keys.includes(d.key)) {
      // an option may say which gender it fits (显示名 ends with （男）/（女）, or 王后 etc. in FEMALE): keep the roll consistent
      const ok = d.options.filter((o) => !(nd['性别'] === '男' && FEMALE.test(o.v)) && !(nd['性别'] === '女' && MALE.test(o.v)));
      nd[d.key] = pick((ok.length ? ok : d.options).map((o) => o.v), dims[d.key]);
    }
    setDims(nd);
  };
  const ai = async (op: 'polish' | 'translate') => {
    const text = (tab === 'cn' && draft !== null ? draft : prompt).trim();
    if (!text) return toast('先生成或写一段中文提示词', 'error');
    const what = op === 'polish' ? 'AI 润色：把清单式的提示词改写通顺（不删信息、不加设定）' : '翻译成英文提示词，存下来，以后不重复花钱';
    if (!(await confirmBox('要花钱', `${what}。\n\n调用 DeepSeek，约 0.01 元。`, '确认，花这笔钱'))) return;
    setBusy(op);
    try {
      const r = await api.post('/api/prompts/ai', {op, text, kind: a.kind, confirm_cost: true});
      if (op === 'polish') await save({prompt: r.text});
      else await save({prompt_en: r.text, en_src: text});
      toast(`完成，花了约 ${r.cny} 元`);
      if (op === 'translate') setTab('en');
    } catch (e) {
      errToast(e);
    } finally {
      setBusy('');
    }
  };
  const saveText = () => {
    if (draft === null) return;
    if (tab === 'cn') save({prompt: draft});
    else save({prompt_en: draft, en_src: prompt});
  };
  const derive = async () => {
    const r = await ask(`从「${a.name}」派生一个相似的${a.kind}`, [
      {name: 'name', label: '新名字（如 周武王）'}, {name: 'aliases', label: '别名（可空，顿号隔开）'}], '派生');
    if (!r?.name?.trim()) return;
    try {
      const res = await api.post('/api/assets', {kind: a.kind, name: r.name.trim(), scope: a.scope, group: a.group, era: a.era, look: '',
        extra: {dims, prompt, prompt_segs: a.prompt_segs ?? {}, prompt_en: a.prompt_en ?? '', en_src: a.en_src ?? '',
          tags: (a.tags ?? []).filter((t) => !t.startsWith('状态:')), from: a.id, aliases: r.aliases ? r.aliases.split(/[、,，\s]+/).filter(Boolean) : []}});
      localStorage.setItem(lockKey(res.id), JSON.stringify(Object.fromEntries(DERIVE_LOCKS.map((k) => [k, true]))));
      assetsChanged();
      openAsset(res.id, r.name.trim());
      toast('已派生：锁住了性别、服饰、配色、头饰、火柴人造型，点「重掷未锁定的」换五官');
    } catch (e) {
      errToast(e);
    }
  };
  const addTag = async () => {
    const r = await ask('加标签', [{name: 't', label: '标签（分组用前缀，如 时代:周、阵营:姬家、状态:定稿；多个用顿号隔开）'}], '加');
    if (r?.t) save({tags: [...new Set([...(a.tags ?? []), ...r.t.split(/[、,，\s]+/).filter(Boolean)])]});
  };
  const parent = a.from ? lib.assets.find((x) => x.id === a.from) : null;
  const kids = lib.assets.filter((x) => x.from === a.id);
  const shown = tab === 'cn' ? prompt : a.prompt_en ?? '';
  const free = V ? V.dims.filter((d) => !locks[d.key]).map((d) => d.key) : [];

  return (
    <div className="pc">
      <div className="pc-head">
        <b>提示词</b>
        {V && <>
          <button className="btn secondary" onClick={() => roll(free)} disabled={!free.length} title="没锁住的维度全部随机换一个">🎲 重掷未锁定的</button>
          <button className="btn secondary" onClick={() => setLocks(Object.fromEntries(V.dims.map((d) => [d.key, true])))}>全锁</button>
          <button className="btn secondary" onClick={() => setLocks({})}>全解锁</button>
        </>}
        {V?.sheet && <button className="btn" onClick={() => openWorkshop(a.id, a.name)} title="在角色工坊里换原型、人种、画风，再存回这张卡">🎭 在角色工坊里改</button>}
        <button className="btn secondary" onClick={derive} title="复制这张卡的维度和提示词，建一张新卡，再重掷没锁住的维度">⑂ 派生相似{a.kind}</button>
        <span className="spacer" />
        {parent && <span className="dim">派生自 <a onClick={() => openAsset(parent.id, parent.name)}>{parent.name}</a></span>}
        {kids.length > 0 && <span className="dim">· 派生出 {kids.map((k) => <a key={k.id} onClick={() => openAsset(k.id, k.name)}>{k.name} </a>)}</span>}
      </div>
      <div className="pc-body">
        {V ? (
          <div className="pc-dims">
            {V.dims.map((d) => {
              const val = dims[d.key] ?? '';
              const custom = val && !d.options.some((o) => o.v === val);
              return (
                <React.Fragment key={d.key}>
                  <label>{d.key}</label>
                  <select className="text" value={custom ? '__custom' : val} onChange={async (e) => {
                    let v = e.target.value;
                    if (v === '__custom') {
                      const r = await ask(`自填：${d.key}`, [{name: 'v', label: '写进提示词的中文（英文版之后用「翻译」补）', value: custom ? val : ''}], '好');
                      if (!r?.v) return;
                      v = r.v;
                    }
                    setDims({...dims, [d.key]: v});
                  }}>
                    <option value="">（不选）</option>
                    {d.options.map((o) => <option key={o.v} value={o.v}>{o.v}</option>)}
                    <option value="__custom">{custom ? `自填：${val}` : '自填…'}</option>
                  </select>
                  <button className={`icon-btn pc-lock ${locks[d.key] ? 'on' : ''}`} title={locks[d.key] ? '已锁住：重掷时不变' : '锁住'} onClick={() => setLocks({...locks, [d.key]: !locks[d.key]})}>
                    <i className={`codicon codicon-${locks[d.key] ? 'lock' : 'unlock'}`} /></button>
                  <button className="icon-btn" title="只换这一项" onClick={() => roll([d.key])}>🎲</button>
                </React.Fragment>
              );
            })}
          </div>
        ) : <div className="dim pc-nogen">{vocab ? `「${a.kind}」的生成器还没做（下一步）；先直接写提示词。` : '正在读取维度词库…'}</div>}
        <div className="pc-text">
          <div className="pc-tabs">
            <button className={tab === 'cn' ? 'on' : ''} onClick={() => setTab('cn')}>中文</button>
            <button className={tab === 'en' ? 'on' : ''} onClick={() => setTab('en')}>English{enStale ? ' · 过期' : ''}</button>
            {edited && tab === 'cn' && <span className="pc-badge">已手改</span>}
            {tab === 'en' && enStale && <span className="pc-badge">中文改过了，英文没跟上</span>}
            {tab === 'en' && a.en_src === 'auto' && !enStale && <span className="dim">（按下拉框自动拼的）</span>}
          </div>
          <textarea className="text pc-ta" value={draft ?? shown} placeholder={tab === 'cn' ? '选上面的下拉框自动生成，也可以直接写' : '点「翻译成英文」，或直接写'}
            onChange={(e) => setDraft(e.target.value)} onBlur={saveText}
            onKeyDown={(e) => (e.key === 's' && (e.ctrlKey || e.metaKey) && (e.preventDefault(), saveText()))} />
          {tab === 'cn' && changed.size > 0 && comp && <div className="pc-changed">刚换了：{[...changed].map((k) => <span key={k}>{comp.segs[k] ?? '（去掉）'}</span>)}</div>}
          <div className="pc-acts">
            {draft !== null && <button className="btn" onClick={saveText}>保存</button>}
            <button className="btn secondary" disabled={!!busy} onClick={() => ai('polish')}>{busy === 'polish' ? '润色中…' : '✨ AI 润色'}</button>
            <button className="btn secondary" disabled={!!busy} onClick={() => ai('translate')}>{busy === 'translate' ? '翻译中…' : '🌐 翻译成英文'}</button>
            <button className="btn secondary" onClick={() => copyText(draft ?? shown)}>📋 复制</button>
            {V?.sheet && prompt && <button className="btn secondary" title={`按角色工坊上次选的画风（${sheetPick().style}）、背景、画幅拼成三视图出图提示词`}
              onClick={() => copyText(sheetPrompt(V.sheet!, {cn: prompt, en: a.prompt_en ?? ''}, sheetPick())[tab], '已复制三视图提示词')}>📋 复制三视图提示词</button>}
            {edited && comp && tab === 'cn' && <button className="btn secondary" title="丢掉手改，按下拉框重新拼" onClick={() => confirmBox('恢复成下拉框拼的', '你手改的内容会丢掉（旧版本在「版本」里还能找回）。', '恢复').then((ok) => ok && save({prompt: comp.cn, prompt_segs: comp.segs, prompt_en: comp.en, en_src: 'auto'}))}>↺ 按下拉框重拼</button>}
          </div>
          <div className="pc-tags">
            <span className="dim">标签</span>
            {(a.tags ?? []).map((t) => (
              <span key={t} className={`pc-tag ${t.includes(':') ? 'pre' : ''}`}>{t}
                <i className="codicon codicon-close" title="去掉" onClick={() => save({tags: (a.tags ?? []).filter((x) => x !== t)})} /></span>))}
            <button className="icon-btn" title="加标签" onClick={addTag}><i className="codicon codicon-add" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
