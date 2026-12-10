import React, {useEffect, useState} from 'react';
import {api} from '../api';
import {openProject, useStore} from '../ui';
import {tx} from '../i18n';

export type Estimate = {episodes: {ep: string; items: number; secs: number; minutes: number; target: number; level: 'ok' | 'short' | 'long'}[];
  items: number; duplicates: string[]; unassigned: string[]; overhead: number; path: string};

/** Warning banner: does the knowledge map fit the target episode length? */
export function EstimateBanner({est, project, showLink}: {est: Estimate | null; project: string; showLink?: boolean}) {
  if (!est || !est.items) return null;
  const bad = est.episodes.filter((e) => e.level !== 'ok');
  const target = est.episodes[0]?.target;
  const list = est.episodes.map((e) => tx('{0} 约 {1} 分钟（{2} 条）', e.ep, e.minutes, e.items)).join(tx('，'));
  const problems: string[] = [];
  if (est.duplicates.length) problems.push(tx('编号重复：{0}', est.duplicates.join('、')));
  if (est.unassigned.length) problems.push(tx('没分到集：{0}{1}', est.unassigned.slice(0, 8).join('、'), est.unassigned.length > 8 ? '…' : ''));
  const long = bad.some((e) => e.level === 'long');
  const short = bad.some((e) => e.level === 'short');
  const level = bad.length || problems.length ? 'warn' : 'ok';
  return (
    <div className={`est-banner ${level}`}>
      <i className={`codicon ${level === 'ok' ? 'codicon-pass' : 'codicon-warning'}`} />
      <div style={{flex: 1}}>
        <b>
          {level === 'ok' ? tx('知识地图的分量合适：{0}，目标每集 {1} 分钟。', list, target) :
            long && short ? tx('知识地图各集分量不均：{0}，目标每集 {1} 分钟。', list, target) :
            long ? tx('知识地图内容太多：{0}，超过目标每集 {1} 分钟。', list, target) :
            short ? tx('知识地图内容不够：{0}，不到目标每集 {1} 分钟。', list, target) : tx('知识地图有问题：{0}。', list)}
        </b>
        {bad.length > 0 && (
          <div className="dim">
            {long && tx('删减或合并知识点（改「秒」列或删行），或者在项目设置里把每集时长调长。')}
            {short && tx('补充知识点、神话轶闻或因果链（在 AI 对话里说「补充 epXX 的内容」），或者把每集时长调短。')}
            {tx('按每秒约 3.2 字估算，每集另加')} {est.overhead} {tx('秒开场和结尾；允许 ±15%。')}
          </div>
        )}
        {problems.length > 0 && <div className="err">{problems.join(tx('；'))}</div>}
      </div>
      {showLink && bad.length > 0 && <button className="btn secondary small" onClick={() => openProject(project)}>{tx('去改每集时长')}</button>}
    </div>
  );
}

/** For document tabs: fetches the estimate when the open file is the project's knowledge map. */
export function KnowledgeBanner({path}: {path: string}) {
  const s = useStore();
  const m = path.match(/^projects\/([^/]+)\/(knowledge\.md|research\/01-knowledge-map\.md)$/);
  const [est, setEst] = useState<Estimate | null>(null);
  useEffect(() => {
    if (m) api.get(`/api/projects/${m[1]}/estimate`).then((e) => setEst(e && e.path === path ? e : null)).catch(() => {});
  }, [path, s.fsTick, s.historyTick]);
  if (!m || !est) return null;
  return <div style={{padding: '8px 12px 0'}}><EstimateBanner est={est} project={m[1]} showLink /></div>;
}
