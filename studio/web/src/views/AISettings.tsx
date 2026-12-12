// AI 接入 (admins only): the AI services this computer can call, their keys (stored in local.env on the server, shown
// masked), which service and model each use goes to, a test call, and what the calls cost.
import React, {useEffect, useMemo, useState} from 'react';
import {api} from '../api';
import {ask, confirmBox, errToast, toast} from '../ui';
import {tx} from '../i18n';

type Provider = {id: string; name: string; type: 'openai' | 'anthropic'; base_url: string; models: string[];
  prices?: Record<string, {in: number; out: number}>; unit?: string; key?: string | null; image_models?: string[]; thinking?: boolean};
type Route = {manual?: boolean; provider?: string; model?: string; thinking?: 'default' | 'on' | 'off'};
type Use = {name: string; kind: 'chat' | 'image'; manual?: boolean};
type Data = {providers: Provider[]; routes: Record<string, Route>; uses: Record<string, Use>};
type Row = {t: number; use: string; provider: string; model: string; in: number; out: number; cost: number | null; unit: string; who: string};

const USE_NAME: Record<string, string> = {test: '连接测试', script: '剧本引擎', polish: '提示词润色 / 翻译', image: '生成图片'};
const money = (v: number, unit: string) => `${unit === 'USD' ? '$' : '¥'}${v < 0.01 && v > 0 ? v.toFixed(4) : v.toFixed(2)}`;

export function AISettings() {
  const [d, setD] = useState<Data | null>(null);
  const [saved, setSaved] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState('');
  const load = () => api.get('/api/ai').then((x: Data) => (setD(x), setSaved(JSON.stringify(strip(x))))).catch(errToast);
  const loadUsage = () => api.get('/api/ai/usage').then((x: any) => setRows(x.rows)).catch(() => {});
  useEffect(() => void (load(), loadUsage()), []);
  const strip = (x: Data) => ({providers: x.providers.map(({key: _k, ...p}) => p), routes: x.routes});
  const dirty = !!d && JSON.stringify(strip(d)) !== saved;

  if (!d) return <div className="project-page dim">{tx('加载中…')}</div>;
  const setP = (i: number, f: Partial<Provider>) => setD({...d, providers: d.providers.map((p, k) => (k === i ? {...p, ...f} : p))});
  const save = async () => {
    try { const x = await api.put('/api/ai', strip(d)); setD(x); setSaved(JSON.stringify(strip(x))); toast(tx('已保存')); } catch (e) { errToast(e); }
  };
  const setKey = async (p: Provider) => {
    const r = await ask(tx('{0} 的 key', p.name), [{name: 'key', label: tx('API key'), password: true, placeholder: p.key ? tx('留空并确定 = 删除现在的 key') : 'sk-…'}], tx('保存'),
      tx('只保存在服务器本机的 local.env 里，不进工作区、不上 GitHub；页面上只显示前后几位。'));
    if (!r) return;
    try { const x = await api.put('/api/ai/key', {provider: p.id, key: r.key}); setD({...d, providers: d.providers.map((q) => (q.id === p.id ? {...q, key: x.key} : q))}); toast(x.key ? tx('key 已保存') : tx('key 已删除')); } catch (e) { errToast(e); }
  };
  const test = async (p: Provider, model: string) => {
    if (dirty) return toast(tx('先保存改动再测试'), 'error');
    if (!(await confirmBox(tx('测试 {0}', p.name), tx('会用 {0} 实际调用一次（一句很短的话），花费通常不到一分钱。', model), tx('测试')))) return;
    setBusy(`${p.id}/${model}`);
    try {
      const r = await api.post('/api/ai/test', {provider: p.id, model, confirm_cost: true});
      if (r.ok) toast(tx('{0} 通了：{1} 秒，回答「{2}」{3}', p.name, r.secs, r.text, r.cost != null ? ` · ${money(r.cost, r.unit)}` : ''));
      else toast(tx('{0} 不通：{1}', p.name, r.error), 'error');
      loadUsage();
    } catch (e) { errToast(e); }
    setBusy('');
  };
  const addProvider = async () => {
    const r = await ask(tx('添加服务'), [
      {name: 'name', label: tx('名字'), placeholder: tx('例：通义千问')},
      {name: 'id', label: tx('编号'), placeholder: tx('小写字母和数字，例：qwen')},
      {name: 'type', label: tx('接口类型'), value: 'openai', options: [{value: 'openai', label: tx('OpenAI 兼容（DeepSeek、通义、Kimi、硅基流动、OpenAI 等）')}, {value: 'anthropic', label: 'Anthropic'}]},
      {name: 'base_url', label: tx('接口地址'), placeholder: 'https://dashscope.aliyuncs.com/compatible-mode/v1'},
      {name: 'models', label: tx('模型（逗号分隔）'), placeholder: 'qwen-plus, qwen-max'},
    ], tx('添加'));
    if (!r) return;
    setD({...d, providers: [...d.providers, {id: r.id.trim().toLowerCase(), name: r.name.trim() || r.id, type: r.type as any, base_url: r.base_url.trim(),
      models: r.models.split(/[,，]/).map((m) => m.trim()).filter(Boolean), prices: {}, unit: 'CNY', key: null}]});
  };
  const delProvider = async (i: number) => {
    const p = d.providers[i];
    if (Object.values(d.routes).some((r) => r.provider === p.id)) return toast(tx('{0} 还被某个用途用着，先在下面换掉', p.name), 'error');
    if (await confirmBox(tx('删除服务'), tx('删除「{0}」？（保存后生效；它的 key 也请删掉）', p.name), tx('删除'), true)) setD({...d, providers: d.providers.filter((_, k) => k !== i)});
  };

  return (
    <div className="project-page ai-page">
      <h2>{tx('AI 接入')}</h2>
      <p className="dim">{tx('这台电脑能调用哪些 AI 服务、每件事用哪个模型、花了多少钱。只有管理员能看到这一页。会花钱的调用（润色、翻译、生图、剧本引擎、测试）都会先确认，并记在下面的花费里。')}</p>

      <div className="card">
        <div className="ai-h"><b>{tx('服务')}</b><span className="spacer" />
          <button className="btn secondary" onClick={addProvider}><i className="codicon codicon-add" /> {tx('添加服务')}</button></div>
        {d.providers.map((p, i) => (
          <div key={i} className="ai-prov">
            <div className="ai-row">
              <span className={`ai-dot ${p.key ? 'ok' : ''}`} title={p.key ? tx('有 key') : tx('还没有 key')} />
              <input className="text ai-name" value={p.name} onChange={(e) => setP(i, {name: e.target.value})} />
              <span className="dim ai-id">{p.id}</span>
              <select className="text" value={p.type} onChange={(e) => setP(i, {type: e.target.value as any})}>
                <option value="openai">{tx('OpenAI 兼容')}</option><option value="anthropic">Anthropic</option></select>
              <input className="text ai-url" value={p.base_url} onChange={(e) => setP(i, {base_url: e.target.value})} title={tx('接口地址')} />
              <label className="check" title={tx('这个服务认 thinking 参数（DeepSeek 认）：下面每件事可以选开不开思考')}><input type="checkbox" checked={!!p.thinking} onChange={() => setP(i, {thinking: !p.thinking})} />{tx('思考开关')}</label>
              <button className="btn secondary" onClick={() => setKey(p)} title={tx('填写或更换 key')}>
                <i className="codicon codicon-key" /> {p.key ?? tx('填 key')}</button>
              <button className="icon-btn" title={tx('删除这个服务')} onClick={() => delProvider(i)}><i className="codicon codicon-trash" /></button>
            </div>
            <div className="ai-models">
              {p.models.map((m) => {
                const pr = p.prices?.[m];
                const img = (p.image_models ?? []).includes(m);
                const flipImg = () => setP(i, {image_models: img ? (p.image_models ?? []).filter((x) => x !== m) : [...(p.image_models ?? []), m]});
                const setPr = (f: 'in' | 'out', v: string) => setP(i, {prices: {...(p.prices ?? {}), [m]: {in: pr?.in ?? 0, out: pr?.out ?? 0, [f]: Number(v) || 0}}});
                return (
                  <div key={m} className="ai-model">
                    <code>{m}</code>
                    <label className="check" title={tx('图片模型：给「生成图片」用，按张计费，不在这里测试')}><input type="checkbox" checked={img} onChange={flipImg} />{tx('图片')}</label>
                    {img ? <span className="dim">{tx('按张计费（生图时单独记账）')}</span> : <>
                    <span className="dim">{tx('价格（{0}/百万 token）', p.unit === 'USD' ? '$' : '¥')}</span>
                    <label>{tx('输入')} <input className="text ai-num" value={pr?.in ?? ''} placeholder="—" onChange={(e) => setPr('in', e.target.value)} /></label>
                    <label>{tx('输出')} <input className="text ai-num" value={pr?.out ?? ''} placeholder="—" onChange={(e) => setPr('out', e.target.value)} /></label>
                    <button className="btn secondary" disabled={!p.key || busy === `${p.id}/${m}`} onClick={() => test(p, m)}
                      title={p.key ? tx('用这个模型实际调用一次（会花一点钱，先确认）') : tx('先填 key')}>
                      <i className={`codicon codicon-${busy === `${p.id}/${m}` ? 'loading codicon-modifier-spin' : 'debug-start'}`} /> {tx('测试')}</button></>}
                    <button className="icon-btn" title={tx('从列表里去掉这个模型')} onClick={() => setP(i, {models: p.models.filter((x) => x !== m)})}><i className="codicon codicon-close" /></button>
                  </div>
                );
              })}
              <div className="ai-row ai-addm"><button className="btn secondary" onClick={async () => {
                const r = await ask(tx('{0} 加模型', p.name), [{name: 'm', label: tx('模型名（和服务文档里写的一样）')}], tx('添加'));
                if (r?.m.trim() && !p.models.includes(r.m.trim())) setP(i, {models: [...p.models, r.m.trim()]});
              }}><i className="codicon codicon-add" /> {tx('加模型')}</button>
              <span className="dim">{tx('价格币种')}</span>
              <select className="text" value={p.unit ?? 'CNY'} onChange={(e) => setP(i, {unit: e.target.value})}>
                <option value="CNY">{tx('人民币')}</option><option value="USD">{tx('美元')}</option></select></div>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="ai-h"><b>{tx('每件事用哪个模型')}</b></div>
        {Object.entries(d.uses).map(([u, info]) => {
          const r = d.routes[u] ?? {};
          const val = r.manual ? 'manual' : `${r.provider}|${r.model}`;
          const rp = r.manual ? undefined : d.providers.find((p) => p.id === r.provider);
          return (
            <div key={u} className="ai-route">
              <span className="ai-use">{tx(info.name)}</span>
              <select className="text" value={val} onChange={(e) => setD({...d, routes: {...d.routes, [u]: e.target.value === 'manual' ? {manual: true}
                : {provider: e.target.value.split('|')[0], model: e.target.value.split('|').slice(1).join('|'), thinking: r.thinking}}})}>
                {info.manual && <option value="manual">{tx('手动（不调 API：请求写成文件，由 AI 会话回答，不花钱）')}</option>}
                {d.providers.map((p) => p.models.filter((m) => (p.image_models ?? []).includes(m) === (info.kind === 'image'))
                  .map((m) => <option key={`${p.id}|${m}`} value={`${p.id}|${m}`}>{p.name} · {m}{p.key ? '' : tx('（没有 key）')}</option>))}
              </select>
              {rp?.thinking && info.kind === 'chat' && (
                <label className="ai-think" title={tx('思考：先推理再回答，质量更好，但更慢，思考内容也按输出计费')}>{tx('思考')}
                  <select className="text" value={r.thinking ?? 'default'} onChange={(e) => setD({...d, routes: {...d.routes, [u]: {...r, thinking: e.target.value as any}}})}>
                    <option value="default">{tx('服务默认（DeepSeek 默认开）')}</option><option value="off">{tx('关（快、省钱）')}</option><option value="on">{tx('开（更仔细、更贵）')}</option>
                  </select></label>)}
            </div>
          );
        })}
        <div className="dim ai-note">{tx('剧本引擎现在在命令行里用（engine.py run … --backend api）；界面里写剧本靠左边栏打开的 AI 对话窗口，那边以后也会能选这里的模型。')}</div>
      </div>

      <div className="ai-save">
        <button className="btn" disabled={!dirty} onClick={save}><i className="codicon codicon-save" /> {tx('保存')}</button>
        {dirty && <><button className="btn secondary" onClick={load}>{tx('放弃改动')}</button><span className="dim">{tx('有改动还没保存')}</span></>}
      </div>

      <Usage rows={rows} />
    </div>
  );
}

function Usage({rows}: {rows: Row[]}) {
  const sums = useMemo(() => {
    const day = new Date(); day.setHours(0, 0, 0, 0);
    const mon = new Date(day); mon.setDate(1);
    const add = (acc: Record<string, number>, r: Row) => (r.cost != null && (acc[r.unit] = (acc[r.unit] ?? 0) + r.cost), acc);
    return {today: rows.filter((r) => r.t * 1000 >= +day).reduce(add, {}), month: rows.filter((r) => r.t * 1000 >= +mon).reduce(add, {})};
  }, [rows]);
  const fmtSum = (s: Record<string, number>) => Object.entries(s).map(([u, v]) => money(v, u)).join(' + ') || money(0, 'CNY');
  return (
    <div className="card">
      <div className="ai-h"><b>{tx('花费')}</b><span className="dim">{tx('今天 {0} · 本月 {1}', fmtSum(sums.today), fmtSum(sums.month))}</span></div>
      {rows.length === 0 ? <div className="dim">{tx('还没有调用记录')}</div> : (
        <table className="ai-usage">
          <thead><tr><th>{tx('时间')}</th><th>{tx('用途')}</th><th>{tx('模型')}</th><th>{tx('输入')}</th><th>{tx('输出')}</th><th>{tx('花费')}</th><th>{tx('谁')}</th></tr></thead>
          <tbody>{[...rows].reverse().slice(0, 100).map((r, k) => (
            <tr key={k}><td>{new Date(r.t * 1000).toLocaleString()}</td><td>{tx(USE_NAME[r.use] ?? r.use)}</td><td>{r.provider} · {r.model}</td>
              <td>{r.in}</td><td>{r.out}</td><td>{r.cost != null ? money(r.cost, r.unit) : tx('没设价格')}</td><td>{r.who}</td></tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
