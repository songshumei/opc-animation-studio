import React, {useEffect, useState} from 'react';
import {api, Job, loadProjects, ShotStatus, store, progText} from '../api';
import {ask, errToast, openFile, openWorkbench, toast, useStore, useTabs} from '../ui';

export function shotDot(s?: ShotStatus, running?: boolean) {
  if (running) return 'run';
  if (!s) return 'stale';
  if (s.approved) return 'approved';
  return s.notes?.length ? 'stale' : 'ok';  // preview is live: only open notes (缺资产/未定稿…) count
}

// ---------------- explorer ----------------
type Node = {name: string; path: string; dir: boolean; children?: Node[]};

function FileTree({nodes, depth, open, toggle}: {nodes: Node[]; depth: number; open: Set<string>; toggle: (p: string) => void}) {
  return (
    <>
      {nodes.map((n) => (
        <React.Fragment key={n.path}>
          <div className="row" style={{paddingLeft: 8 + depth * 12}} onClick={() => (n.dir ? toggle(n.path) : openFile(n.path))} title={n.path}>
            <i className={`codicon twist ${n.dir ? (open.has(n.path) ? 'codicon-chevron-down' : 'codicon-chevron-right') : ''}`} />
            <i className={`codicon ${n.dir ? 'codicon-folder' : n.name.endsWith('.md') ? 'codicon-markdown' : n.name.endsWith('.json') ? 'codicon-json' : 'codicon-file'}`} />
            <span className="label">{n.name}</span>
          </div>
          {n.dir && open.has(n.path) && n.children && <FileTree nodes={n.children} depth={depth + 1} open={open} toggle={toggle} />}
        </React.Fragment>
      ))}
    </>
  );
}

/** The projects (series): open one in the workbench, or start a new one. */
export function Projects({onPicked, onFold, folded}: {onPicked: () => void; onFold?: () => void; folded?: boolean}) {
  const s = useStore();
  const t = useTabs();
  const cur = t.active?.startsWith('wb:') ? t.active.slice(3) : '';
  const newProject = async () => {
    const v = await ask('新建项目（系列）', [
      {name: 'title', label: '名称（如 唐朝历史）'},
      {name: 'pitch', label: '一句话目标（可以以后再填）', multiline: true}, {name: 'episodes', label: '计划集数', value: '5'},
    ], '创建');
    if (!v) return;
    if (!v.title.trim()) return toast('请填名称', 'error');
    try {
      const r = await api.post('/api/projects', {...v, episodes: Number(v.episodes) || 5});
      await loadProjects();
      openWorkbench(r.id, 'settings');
      onPicked();
    } catch (e) {
      errToast(e);
    }
  };
  return (
    <section style={{display: 'flex', flexDirection: 'column', height: '100%'}}>
      <div className="view-title" onClick={onFold} style={onFold ? {cursor: 'pointer'} : undefined}>
        {onFold && <i className={`codicon codicon-chevron-${folded ? 'right' : 'down'}`} />}
        <span>项目</span>
        <div className="actions">
          <button className="icon-btn" title="新建项目（系列）" onClick={(e) => (e.stopPropagation(), newProject())}><i className="codicon codicon-add" /></button>
          <button className="icon-btn" title="刷新" onClick={(e) => (e.stopPropagation(), loadProjects().catch(errToast))}><i className="codicon codicon-refresh" /></button>
        </div>
      </div>
      {!folded && <div className="view-body">
        <div className="tree">
          {s.projects.map((p) => (
            <div key={p.id} className={`row proj-row ${cur === p.id ? 'cur' : ''}`} onClick={() => (openWorkbench(p.id), onPicked())} title="在工作台里打开">
              <i className="codicon codicon-project" />
              <span className="label">{p.title}</span>
              <span className="desc">{p.episodes.length} 集</span>
            </div>
          ))}
          <div className="row dim" onClick={newProject}><i className="codicon codicon-add" /><span className="label">新建项目</span></div>
        </div>
      </div>}
    </section>
  );
}

/** The workspace files as they are on disk (for editing a file directly). */
export function Files() {
  const s = useStore();
  const [open, setOpen] = useState<Set<string>>(() => new Set(JSON.parse(localStorage.getItem('files-open') || '[]')));
  const [tree, setTree] = useState<Node[]>([]);
  const toggle = (k: string) => {
    const n = new Set(open);
    n.has(k) ? n.delete(k) : n.add(k);
    setOpen(n);
    localStorage.setItem('files-open', JSON.stringify([...n]));
  };
  useEffect(() => {
    api.get('/api/tree').then(setTree).catch(errToast);
  }, [s.fsTick]);
  return (
    <section style={{display: 'flex', flexDirection: 'column', height: '100%'}}>
      <div className="view-title"><span>文件</span><span className="dim" style={{fontSize: 11, fontWeight: 400, marginLeft: 8}}>直接改原文件（一般用工作台就够了）</span></div>
      <div className="view-body"><div className="tree"><FileTree nodes={tree} depth={0} open={open} toggle={toggle} /></div></div>
    </section>
  );
}

// ---------------- jobs ----------------
const KIND: Record<string, string> = {refresh: '更新状态', draft: '草稿', full: '正式版', assemble: '拼接', qc: '成片质检', export: '导出整集'};
const STATE: Record<string, string> = {queued: '排队', running: '进行中', done: '完成', failed: '失败', cancelled: '已取消'};
const ago = (t: number) => {
  const s = Date.now() / 1000 - t;
  return s < 60 ? `${Math.round(s)} 秒前` : s < 3600 ? `${Math.round(s / 60)} 分钟前` : `${Math.round(s / 3600)} 小时前`;
};
export function jobLabel(j: Job) {
  const shots = j.args?.shots?.length ? `（${j.args.shots.length} 镜）` : '';
  const title = store.projects.find((p) => p.id === j.project)?.title ?? j.project;
  const what = j.kind === 'export' ? `${j.args?.seg ? `导出第 ${j.args.seg} 段` : '导出整集'}${j.args?.nosub ? '（YouTube 无字幕版）' : ''}` : `${KIND[j.kind] ?? j.kind}${j.kind === 'assemble' ? (j.args?.draft === false ? '正式版' : '草稿') : ''}`;
  return `${what}${shots} · ${title} / ${j.episode}`;
}

export function Jobs() {
  const s = useStore();
  return (
    <section style={{display: 'flex', flexDirection: 'column', height: '100%'}}>
      <div className="view-title"><span>任务队列</span></div>
      <div className="view-body">
        {s.jobs.length === 0 && <div className="dim" style={{padding: '8px 20px'}}>没有任务</div>}
        {s.jobs.map((j) => {
          const prog = j.state === 'running' ? s.progress[`${j.project}/${j.episode}`] : null;
          return (
            <div className="job" key={j.id}>
              <div className="head">
                <i className={`codicon ${j.state === 'running' ? 'codicon-loading codicon-modifier-spin' : j.state === 'queued' ? 'codicon-clock' : j.state === 'done' ? 'codicon-pass' : j.state === 'failed' ? 'codicon-error' : 'codicon-circle-slash'}`}
                  style={{color: j.state === 'failed' ? 'var(--err)' : j.state === 'done' ? 'var(--ok)' : undefined}} />
                <span className="label">{jobLabel(j)}</span>
                {j.state === 'queued' && <button className="icon-btn" title="下一个就做它" onClick={() => api.post(`/api/jobs/${j.id}/bump`).catch(errToast)}><i className="codicon codicon-arrow-up" /></button>}
                {(j.state === 'queued' || j.state === 'running') && <button className="icon-btn" title="取消" onClick={() => api.post(`/api/jobs/${j.id}/cancel`).catch(errToast)}><i className="codicon codicon-close" /></button>}
              </div>
              <div className="sub">
                {STATE[j.state]} · {j.actor} · {ago(j.finished ?? j.started ?? j.created)}
                {j.args?.auto ? ' · 改动后自动' : ''}
                {j.started && j.finished ? ` · 用时 ${Math.round(j.finished - j.started)} 秒` : ''}
              </div>
              {prog && (
                <div style={{marginTop: 4}}>
                  {!!prog.n && <>
                    <div className="sub">{progText(j, prog)}</div>
                    <div className="progress"><i style={{width: `${(100 * Math.min(1, ((prog.i ?? 0) + (prog.total ? prog.done / prog.total : 0)) / prog.n))}%`, background: 'var(--ok)'}} /></div>
                  </>}
                  {prog.phase === '拼接' ? <div className="sub">正在拼接视频和配音…</div> : prog.shot && <>
                    <div className="sub">镜头 {prog.shot}：{prog.done}/{prog.total} 帧</div>
                    <div className="progress"><i style={{width: `${(100 * prog.done) / Math.max(1, prog.total)}%`, background: 'var(--link)'}} /></div>
                  </>}
                </div>
              )}
              {j.state === 'failed' && j.error && <div className="err">{j.error.split('\n')[0]}</div>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------------- history ----------------
