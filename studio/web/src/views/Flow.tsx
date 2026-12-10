import React from 'react';
import {api, store} from '../api';
import {choose, errToast, openEpisode, openFile, toast} from '../ui';
import {pushUndo, undoState} from '../proto/edit';
import {Estimate, EstimateBanner} from './Estimate';
import {tx} from '../i18n';

export type FlowNode = {key: string; title: string; state: 'done' | 'doing' | 'todo' | 'review' | 'skip'; sub: string; path: string | null; gate: boolean;
  approved: null | {by: string; at: number; stale?: boolean; why?: string; upstream?: boolean}; open: string | null; down?: number};
export type Flow = {project: FlowNode[]; episodes: {id: string; title: string | null; exists: boolean; nodes: FlowNode[]}[];
  next: null | (FlowNode & {where: string | null}); gates: string[]; estimate: Estimate | null};

const ICON = {skip: 'codicon-debug-step-over', done: 'codicon-pass-filled', doing: 'codicon-circle-large-filled', review: 'codicon-eye', todo: 'codicon-circle-large-outline'};
const STATE = {skip: tx('已跳过'), done: tx('完成'), doing: tx('进行中'), review: tx('等你确认'), todo: tx('未开始')};

function Node({n, project, episode, next, onChange, onNode}: {n: FlowNode; project: string; episode?: string; next: boolean; onChange: () => void;
  onNode?: (n: FlowNode, episode?: string) => void}) {
  const open = () => {
    if (onNode) onNode(n, episode);
    else if (n.open === 'episode' && episode) openEpisode(project, episode);
    else if (n.path) openFile(n.path);
  };
  const approve = async (on: boolean, e: React.MouseEvent) => {
    e.stopPropagation();
    if (on && n.down) {
      const v = await choose(tx('重新确认「{0}」', n.title), tx('下层已经写好的 {0} 处，可能要跟着这次改动改。\n\n要先让 AI 对照下层吗？AI 只列出要改的地方，你回复「改」它才动手。', n.down), [
        {label: tx('取消'), value: '', kind: 'secondary'},
        {label: tx('直接确认'), value: 'ok', kind: 'secondary'},
        {label: tx('先让 AI 对照，再确认'), value: 'ask', kind: 'primary'},
      ]);
      if (!v) return;
      if (v === 'ask') await askDown();
    }
    try {
      const r = await api.post(`/api/projects/${project}/approve`, {step: n.key, on});
      if (undoState.project === project) pushUndo(r.undo, r.label);
      toast(on ? tx('已确认「{0}」（Ctrl+Z 可撤销）', n.title) : tx('已取消确认「{0}」（Ctrl+Z 可撤销）', n.title));
      onChange();
    } catch (err) {
      errToast(err);
    }
  };
  const askDown = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      const d = await api.get(`/api/projects/${project}/downstream-diff?step=${encodeURIComponent(n.key)}`);
      const title = store.projects.find((x) => x.id === project)?.title ?? project;
      const diff = d.diff ? `\`\`\`diff\n${d.diff.slice(0, 5000)}${d.diff.length > 5000 ? tx('\n…（太长，后面省略）') : ''}\n\`\`\`` : tx('（没找到具体改动）');
      const downs = d.down.map((x: any) => x.name).join(tx('、'));
      const text = tx('我改了「{0}」（和{1}相比）：\n{2}\n\n下层已经写好的有：{3}。\n\n请这样做：\n1. 先说这次改动的意思变在哪里；\n2. 一层一层、一集一集对照，列出哪些地方要跟着改、怎么改；不用改的也说一句为什么；\n3. 先别动手，等我回复「改」再改。', d.name, d.since, diff, downs);
      await api.post('/api/chat', {text, context: {project, where: `${title} / ${d.name}`}});
      window.dispatchEvent(new CustomEvent('open-chat'));
      toast(tx('已发到 AI 对话：AI 先列出下层要改的地方，你回复「改」它才动手'));
    } catch (err) {
      errToast(err);
    }
  };
  const askSync = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const d = await api.get(`/api/projects/${project}/upstream-diff?step=${encodeURIComponent(n.key)}`);
      const title = store.projects.find((x) => x.id === project)?.title ?? project;
      const here = tx('{0}「{1}」', episode ? episode + ' 的' : '', n.title);
      const parts = d.changes.map((c: any) => tx('上层「{0}」的改动（和{1}相比）：\n```diff\n{2}{3}\n```', c.name, c.since, c.diff.slice(0, 4000), c.diff.length > 4000 ? '\n…（太长，后面省略）' : ''));
      const text = tx('{0}确认之后，上层改过了，请对照修改这一层。\n\n{1}\n\n请这样做：\n1. 先说上层改了什么、意思变在哪里；\n2. 逐条对照{2}，列出哪些地方要跟着改、怎么改；不用改的也说一句为什么；\n3. 先别动手，等我回复「改」再改。', here, parts.join('\n\n') || '（没找到具体改动）', here);
      await api.post('/api/chat', {text, context: {project, ...(episode ? {episode} : {}), where: `${title}${episode ? ' / ' + episode : ''} / ${n.title}`}});
      window.dispatchEvent(new CustomEvent('open-chat'));
      toast(tx('已发到 AI 对话：AI 先列出要改的地方，你回复「改」它才动手'));
    } catch (err) {
      errToast(err);
    }
  };
  const clickable = !!(onNode || n.path || (n.open === 'episode' && episode));
  return (
    <div className={`fnode ${n.state}${next ? ' next' : ''}${clickable ? ' click' : ''}`} onClick={clickable ? open : undefined}
      title={tx('{0}：{1}{2}{3}', n.title, STATE[n.state], n.gate ? '（把关步骤：需要你确认）' : '', onNode ? '\n点击：跳到工作台里的这一步' : n.path ? `\n${n.path}` : '')}>
      <div className="fhead">
        <i className={`codicon ${ICON[n.state]}`} />
        <span className="ftitle">{tx(n.title)}</span>
        {n.gate && <i className="codicon codicon-shield gate" title={tx('把关步骤：AI 做完后停下等你确认')} />}
      </div>
      <div className="fsub">{tx(n.sub)}</div>
      {n.gate && (n.state === 'review' || n.approved) && (
        n.approved && !n.approved.stale ? (
          <div className="fappr okc" title={tx('{0} 在 {1} 确认', n.approved.by, new Date(n.approved.at * 1000).toLocaleString())}>
            <span className="fappr-ok"><i className="codicon codicon-check" /> {n.approved.by} {tx('已确认')}</span>
            <button className="fappr-undo" onClick={(e) => approve(false, e)} title={tx('取消这一步的确认（AI 会把它当作还没看过）')}><i className="codicon codicon-close" /> {tx('取消确认')}</button>
          </div>
        ) : (
          <div className="fbtns">
            <button className={`btn small ${n.approved?.upstream ? 'up' : ''}`} onClick={(e) => approve(true, e)}
              title={n.approved?.upstream ? tx('{0}\n看过了，这一层不用改：点这里重新确认', n.approved.why) : (n.approved?.why && tx(n.approved.why)) ?? tx('看过了，没问题')}>
              {n.approved?.upstream ? tx('上层改过，复核') : n.approved?.stale ? tx('改过了，重新确认') : tx('确认')}</button>
            {!!n.down && (
              <button className="btn small secondary fsync" onClick={(e) => askDown(e)} title={tx('你改过这一步：让 AI 拿这次的改动和下层已经写好的 {0} 处逐条对照，列出要跟着改的地方；你回复「改」它才动手', n.down)}>
                <i className="codicon codicon-sparkle" />{tx('让 AI 对照下层')}</button>
            )}
            {n.approved?.upstream && (
              <button className="btn small secondary fsync" onClick={(e) => askSync(e)} title={tx('让 AI 拿上层的改动和这一层逐条对照，列出要跟着改的地方；你回复「改」它才动手')}>
                <i className="codicon codicon-sparkle" />{tx('让 AI 对照修改')}</button>
            )}
          </div>
        )
      )}
    </div>
  );
}

const Arrow = () => <i className="codicon codicon-arrow-right farrow" />;

/** onNode: inside the workbench a click jumps to that place in the tree instead of opening a page. */
export function FlowChart({flow, hint, project, onChange, onNode}: {flow: Flow; hint: string; project: string; onChange: () => void;
  onNode?: (n: FlowNode, episode?: string) => void}) {
  const nk = flow.next ? `${flow.next.where ?? ''}|${flow.next.key}` : '';
  const isNext = (n: FlowNode, ep?: string) => nk === `${ep ?? ''}|${n.key}` || (!ep && nk === `|${n.key}`);
  return (
    <section className="card flow">
      <h4>{tx('制作流程')}</h4>
      <EstimateBanner est={flow.estimate} project={project} />
      <div className="next-step">
        <i className="codicon codicon-lightbulb" />
        <div>
          <b>{tx('下一步：')}{flow.next ? `${flow.next.where ? flow.next.where + ' · ' : ''}${tx(flow.next.title)}` : tx('全部完成')}</b>
          <div className="dim">{tx(hint)}</div>
        </div>
      </div>
      <div className="flow-grid">
        <div className="flow-lane">
          <span className="lane-label">{tx('项目')}</span>
          {flow.project.map((n, i) => (
            <React.Fragment key={n.key}>
              {i > 0 && <Arrow />}
              <Node n={n} project={project} next={isNext(n)} onChange={onChange} onNode={onNode} />
            </React.Fragment>
          ))}
        </div>
        <div className="flow-fork"><i className="codicon codicon-arrow-down" /> {tx('每一集')}</div>
        {flow.episodes.map((ep) => (
          <div className="flow-lane" key={ep.id}>
            <span className="lane-label" title={ep.title ?? ''}>{ep.id}<small>{ep.title ?? tx('未创建')}</small></span>
            {ep.exists ? ep.nodes.map((n, i) => (
              <React.Fragment key={n.key}>
                {i > 0 && <Arrow />}
                <Node n={n} project={project} episode={ep.id} next={isNext(n, ep.id)} onChange={onChange} onNode={onNode} />
              </React.Fragment>
            )) : <span className="dim" style={{fontSize: 12}}>{tx('还没创建：在工作台的集列表里点「计划中 · 点击新建」')}</span>}
          </div>
        ))}
      </div>
      <div className="legend" style={{marginTop: 10, marginBottom: 0}}>
        <span><i className="codicon codicon-pass-filled okc" />{tx('完成')}</span>
        <span><i className="codicon codicon-circle-large-filled" style={{color: 'var(--link)'}} />{tx('进行中')}</span>
        <span><i className="codicon codicon-eye warn" />{tx('等你确认')}</span>
        <span><i className="codicon codicon-circle-large-outline dim" />{tx('未开始')}</span>
        <span><i className="codicon codicon-debug-step-over dim" />{tx('已跳过')}</span>
        <span><i className="codicon codicon-shield" style={{color: 'var(--mod)'}} />{tx('把关步骤（在「设置」的「人工把关」里改）')}</span>
      </div>
    </section>
  );
}
