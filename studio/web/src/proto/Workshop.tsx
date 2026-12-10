// 角色工坊: click-to-build a character. Pick 画风 / 背景 / 画幅 and 人种, click an archetype card (角色原型) or roll everything;
// the other dimensions fill in at random (lock the ones you want to keep). Output: the appearance prompt (外观锚点) and the
// 三视图 prompt (front close-up + front full body + side full body), Chinese and English, ready to copy into an image tool.
// 存为新角色 makes a library card from it; opened from an existing card, 保存到 writes the dims back to that card.
import React, {useEffect, useMemo, useState} from 'react';
import {api} from '../api';
import {assetsChanged} from '../api';
import {ask, confirmBox, errToast, openAsset, toast, copyText} from '../ui';
import {currentProject, useLibrary} from './Assets';
import {autoTags, compose, FEMALE, MALE, pick, sheetPick, sheetPrompt, useVocab, type Role, type SheetPick} from './PromptCard';
import {tx, LANG} from '../i18n';

const KIND = '角色';
const RAND = '__rand';
const copy = (t: string) => copyText(t);

export function Workshop({id}: {id?: string}) {
  const vocab = useVocab();
  const V = vocab?.[KIND];
  const project = currentProject();
  const lib = useLibrary(project);
  const target = id ? lib?.assets.find((a) => a.id === id) : undefined;

  const [sp, setSp] = useState<SheetPick>(sheetPick);
  useEffect(() => localStorage.setItem('ws-sheet', JSON.stringify(sp)), [sp]);
  const [eth, setEth] = useState<string>(() => localStorage.getItem('ws-eth') || '东亚');
  useEffect(() => localStorage.setItem('ws-eth', eth), [eth]);
  const [cat, setCat] = useState(0);
  const [dims, setDims] = useState<Record<string, string>>({});
  const [locks, setLocks] = useState<Record<string, boolean>>({});
  const [fixed, setFixed] = useState<Set<string>>(new Set()); // dims the clicked archetype set: 换细节 keeps them
  const [lang, setLang] = useState<'cn' | 'en'>('cn');
  const [loaded, setLoaded] = useState(false);

  // opened from a card: start from its dimensions
  useEffect(() => {
    if (loaded || !target) return;
    setDims(target.dims ?? {});
    if (target.dims?.['人种']) setEth(target.dims['人种']);
    setLoaded(true);
  }, [target, loaded]);

  const detail = useMemo(() => (V ? V.dims.filter((d) => !d.preset && d.key !== '人种') : []), [V]);
  if (!vocab) return <div className="card dim">{tx('正在读取维度词库…')}</div>;
  if (!V || !V.sheet) return <div className="card dim">{tx('维度词库里没有「角色」的工坊设置（vocab.toml 的 presets / sheet_styles）。')}</div>;
  const S = V.sheet;
  const ethDim = V.dims.find((d) => d.key === '人种');

  /** Fill dimensions: locked ones stay, `set` ones are given, the rest (except keep) roll at random, consistent with 性别. */
  const build = (set: Record<string, string>, keep: Set<string>) => {
    const nd: Record<string, string> = {};
    for (const d of detail) if (locks[d.key] || keep.has(d.key)) nd[d.key] = dims[d.key] ?? '';
    for (const [k, v] of Object.entries(set)) if (!locks[k]) nd[k] = v;
    const order = ['性别', ...detail.map((d) => d.key).filter((k) => k !== '性别')];
    for (const k of order) {
      if (k in nd) continue;
      const d = detail.find((x) => x.key === k)!;
      // random never makes a child (only an archetype like 孩童 does), and keeps gendered options consistent
      const ok = d.options.filter((o) => o.v !== '幼童' && !(nd['性别'] === '男' && FEMALE.test(o.v)) && !(nd['性别'] === '女' && MALE.test(o.v)));
      nd[k] = pick((ok.length ? ok : d.options).map((o) => o.v));
    }
    const proto = set['角色原型'] ?? dims['角色原型'];
    if (proto) nd['角色原型'] = proto;
    nd['人种'] = eth === RAND ? pick(ethDim?.options.map((o) => o.v) ?? ['']) : eth;
    return nd;
  };
  const clickRole = (r: Role) => {
    const set = {...r.fill, 角色原型: r.name};
    setFixed(new Set(Object.keys(set)));
    setDims(build(set, new Set()));
  };
  const reroll = () => setDims(build({}, fixed));
  const allRandom = () => {
    const ci = Math.floor(Math.random() * (V.presets?.length ?? 1));
    setCat(ci);
    const r = pick(V.presets?.[ci]?.roles ?? []);
    if (r) clickRole(r);
  };

  const look = compose(V, dims);
  const has = Object.values(dims).some(Boolean);
  const sheet = has ? sheetPrompt(S, look, sp) : {cn: '', en: ''};
  const tags = autoTags(V, dims);

  const saveNew = async () => {
    const r = await ask(tx('存为新角色'), [
      {name: 'name', label: tx('名字（如 周武王 姬发）'), value: ''},
      {name: 'aliases', label: tx('别名（可空，顿号隔开；剧本里怎么称呼它）')},
      {name: 'scope', label: tx('范围'), options: [{value: '公共', label: tx('公共：历史人物、通用角色')}, ...(project ? [{value: project, label: tx('只属于当前项目')}] : [])]},
    ], tx('存'));
    if (!r?.name?.trim()) return;
    try {
      const res = await api.post('/api/assets', {kind: KIND, name: r.name.trim(), scope: r.scope || '公共', group: null, era: '', look: '',
        extra: {dims, prompt: look.cn, prompt_segs: look.segs, prompt_en: look.en, en_src: 'auto', tags: [...tags, '状态:草稿'],
          aliases: r.aliases ? r.aliases.split(/[、,，\s]+/).filter(Boolean) : []}});
      assetsChanged();
      openAsset(res.id, r.name.trim());
      toast(tx('已存成角色卡；以后在卡上改下拉框或直接改文字都行'));
    } catch (e) {
      errToast(e);
    }
  };
  const saveTo = async () => {
    if (!target) return;
    const edited = !!target.prompt && target.prompt !== compose(V, target.dims ?? {}).cn;
    if (!(await confirmBox(tx('保存到「{0}」', target.name), tx('用工坊里的选择替换这张卡的维度和提示词。{0}', edited ? '\n\n注意：这张卡的提示词你手改过，手改的内容会被替换（「版本」里能找回）。' : ''), tx('替换')))) return;
    const old = new Set(autoTags(V, target.dims ?? {}));
    api.patch(`/api/assets/${target.id}`, {dims, prompt: look.cn, prompt_segs: look.segs, prompt_en: look.en, en_src: 'auto',
      tags: [...new Set([...(target.tags ?? []).filter((t) => !old.has(t)), ...tags])]})
      .then(() => (assetsChanged(), toast(tx('已保存')), openAsset(target.id, target.name))).catch(errToast);
  };

  const Chips = ({items, value, on}: {items: {v: string}[]; value: string; on: (v: string) => void}) => (
    <div className="ws-chips">{items.map((x) => <button key={x.v} className={`ws-chip ${value === x.v ? 'on' : ''}`} onClick={() => on(x.v)}>{x.v === RAND ? tx('🎲 随机') : tx(x.v)}</button>)}</div>
  );

  return (
    <div className="ws">
      <div className="ws-title">
        <h2>{tx('🎭 角色工坊')}</h2>
        <span className="dim">{tx('点选出角色的外观和三视图提示词 · 正面特写 + 正面全身 + 侧面全身')}{target ? tx(' · 正在改「{0}」', target.name) : ''}</span>
      </div>

      <div className="ws-sec"><b>{tx('① 画风')}</b><Chips items={S.styles} value={sp.style} on={(v) => setSp({...sp, style: v})} /></div>
      <div className="ws-sec ws-row">
        <div><b>{tx('背景')}</b><Chips items={S.backgrounds} value={sp.bg} on={(v) => setSp({...sp, bg: v})} /></div>
        <div><b>{tx('画幅')}</b><Chips items={S.ratios} value={sp.ratio} on={(v) => setSp({...sp, ratio: v})} /></div>
      </div>
      <div className="ws-sec"><b>{tx('② 人种 / 族裔')}</b>
        <Chips items={[{v: RAND}, ...(ethDim?.options ?? [])]} value={eth} on={(v) => {
          setEth(v);
          if (has) setDims({...dims, 人种: v === RAND ? pick(ethDim?.options.map((o) => o.v) ?? ['']) : v});
        }} />
      </div>

      <div className="ws-sec">
        <div className="ws-sechead"><b>{tx('③ 角色原型')}</b><span className="dim">{tx('点一张卡片 = 定下身份和关键特征，其余细节随机')}</span><span className="spacer" />
          <button className="btn" onClick={allRandom}>{tx('🎲 完全随机一键出')}</button></div>
        <div className="ws-cats">
          {V.presets?.map((c, i) => <button key={c.cat} className={`ws-cat ${cat === i ? 'on' : ''}`} onClick={() => setCat(i)}>{c.emo} {tx(c.cat)}</button>)}
        </div>
        <div className="ws-roles">
          {V.presets?.[cat]?.roles.map((r) => (
            <button key={r.name} className={`ws-role ${dims['角色原型'] === r.name ? 'on' : ''}`} onClick={() => clickRole(r)}>
              <div className="emo">{r.emo}</div><div className="nm">{tx(r.name)}</div><div className="ds">{LANG === 'en' && r.en ? r.en : r.cn}</div>
            </button>))}
        </div>
      </div>

      <div className="ws-sec">
        <div className="ws-sechead"><b>{tx('④ 细节')}</b><span className="dim">{tx('点了卡片会自动填；想固定哪项就锁住，「换细节重生」只换没锁、卡片没定的')}</span><span className="spacer" />
          <button className="btn secondary" onClick={() => setLocks({})}>{tx('全解锁')}</button></div>
        <div className="ws-dims">
          {detail.map((d) => {
            const val = dims[d.key] ?? '';
            return (
              <div key={d.key} className={`ws-dim ${fixed.has(d.key) ? 'fixed' : ''}`}>
                <label title={fixed.has(d.key) ? tx('这一项是原型卡片定的') : ''}>{tx(d.key)}</label>
                <select className="text" value={d.options.some((o) => o.v === val) ? val : ''} onChange={(e) => setDims({...dims, [d.key]: e.target.value})}>
                  <option value="">{tx('（不选）')}</option>
                  {d.options.map((o) => <option key={o.v} value={o.v}>{tx(o.v)}</option>)}
                </select>
                <button className={`icon-btn pc-lock ${locks[d.key] ? 'on' : ''}`} title={locks[d.key] ? tx('已锁住') : tx('锁住')} onClick={() => setLocks({...locks, [d.key]: !locks[d.key]})}>
                  <i className={`codicon codicon-${locks[d.key] ? 'lock' : 'unlock'}`} /></button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="ws-out">
        <div className="ws-sechead"><b>{tx('✦ 生成的提示词')}</b>
          <div className="pc-tabs"><button className={lang === 'cn' ? 'on' : ''} onClick={() => setLang('cn')}>{tx('中文')}</button>
            <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>English</button></div>
          <span className="spacer" />
          <button className="btn secondary" disabled={!has} onClick={reroll}>{tx('🎲 换细节重生')}</button>
        </div>
        {!has ? <div className="dim ws-empty">{tx('点上面任意一张原型卡片，或按「🎲 完全随机一键出」，立刻生成 →')}</div> : <>
          <div className="ws-box">
            <div className="ws-boxhead"><span>{tx('三视图出图提示词')}</span><span className="dim">{tx('贴进出图工具（即梦 / 可灵 / MJ…），出一张三视图定妆照')}</span><span className="spacer" />
              <button className="btn" onClick={() => copy(sheet[lang])}>{tx('📋 复制')}</button></div>
            <div className="ws-text">{sheet[lang]}</div>
          </div>
          <div className="ws-box">
            <div className="ws-boxhead"><span>{tx('外观锚点')}</span><span className="dim">{tx('角色卡上存的就是这段；之后每个镜头都引用它，不要手打')}</span><span className="spacer" />
              <button className="btn secondary" onClick={() => copy(lang === 'cn' ? look.cn : look.en)}>{tx('📋 复制')}</button></div>
            <div className="ws-text">{lang === 'cn' ? look.cn : look.en}</div>
          </div>
          {tags.length > 0 && <div className="dim">{tx('自动标签：')}{tags.map((t) => t.split(':').map((x) => tx(x)).join(LANG === 'en' ? ': ' : ':')).join(tx('、'))}</div>}
          <div className="ws-acts">
            <button className="btn" onClick={saveNew}>{tx('＋ 存为新角色')}</button>
            {target && <button className="btn secondary" onClick={saveTo}>{tx('保存到「')}{target.name}{tx('」')}</button>}
          </div>
        </>}
      </div>
    </div>
  );
}
