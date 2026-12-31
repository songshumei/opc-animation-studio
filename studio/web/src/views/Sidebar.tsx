import React, {useEffect, useState} from 'react';
import {api, Job, loadProjects, ShotStatus, store, progText, planText, progFrac, wholeFrac, jobProg} from '../api';
import {ask, choose, closeTabs, errToast, openFile, openWorkbench, toast, useStore, useTabs} from '../ui';
import {pushUndo} from '../proto/edit';
import {tx, LANG} from '../i18n';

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
  // 导出：项目打成一个 zip（项目、用到的资产和配乐；可选带上已渲染的镜头），拿到另一台机器上「导入项目」接着编辑
  const exportProject = async (p: {id: string; title: string; vnum?: number; dirty?: boolean}) => {
    let sz: any;
    toast(tx('正在计算导出大小…'));
    try {
      sz = await api.get(`/api/projects/${encodeURIComponent(p.id)}/export/size`);
      if (!Number.isFinite(sz?.base_mb)) throw new Error(tx('服务器还不支持导出项目：重启一下程序（停止再启动）再试'));
    } catch (e) {
      return errToast(e);
    }
    const opts = [{value: '0', label: tx('不带（约 {0} MB；新机器上导出成片前要重新渲染）', Math.max(1, Math.round(sz.base_mb)))}];
    if (sz.renders) opts.push({value: '1', label: tx('带上 {0} 个已渲染的镜头（约 {1} MB；新机器上不用重新渲染）', sz.renders, Math.round(sz.base_mb + sz.renders_mb))});
    const num = sz.num ?? p.vnum, dirty = sz.dirty ?? p.dirty;   // the server's 版本号 now (the list above may be older)
    const v = await ask(tx('导出项目「{0}」v{1}{2}', p.title, num ?? '?', dirty ? tx('（有未提交的改动，也会一起导出）') : ''), [{name: 'renders', label: tx('已经渲染好的镜头'), value: '0', options: opts}], tx('导出'),
      tx('得到一个 .zip：项目本身、配音，加上它用到的资产库素材和配乐。在另一台机器的项目列表里点「导入项目」选它，就能接着编辑。'));
    if (!v) return;
    toast(tx('正在打包，打好后浏览器会开始下载'));
    location.href = `/api/projects/${encodeURIComponent(p.id)}/export?renders=${v.renders}`;
  };
  // 删除项目：要输入项目名才删；项目文件可以撤销，渲染缓存和导出的视频直接删掉（腾出磁盘）
  const deleteProject = async (p: {id: string; title: string}) => {
    let info: any;
    try {
      info = await api.get(`/api/projects/${encodeURIComponent(p.id)}/delete-info`);
    } catch (e) {
      return errToast(e);
    }
    if (info.jobs?.length) return toast(tx('「{0}」还有 {1} 个正在渲染或排队的任务：先在任务列表里取消，再删除', p.title, info.jobs.length), 'error');
    const mb = (x: number) => (x >= 1024 ? `${(x / 1024).toFixed(1)} GB` : `${Math.round(x)} MB`);
    const text = [
      tx('会删除：项目文件 {0} 个（剧本、镜头、知识地图、设置、封面）', info.files),
      tx('        渲染缓存 {0}、导出的视频 {1}', mb(info.cache_mb), mb(info.exports_mb)),
      tx('项目文件在「提交」之前可以撤销，提交以后也能在历史版本里找回；缓存和导出的视频删了就找不回。'),
    ].join('\n');
    const v = await ask(tx('删除项目「{0}」？', info.title), [{name: 'confirm', label: tx('请输入项目名称确认'), placeholder: info.title}], tx('删除'), text);
    if (!v) return;
    if ((v.confirm || '').trim() !== info.title) return toast(tx('项目名称不对，没有删除'), 'error');
    let r: any;
    try {
      r = await api.post(`/api/projects/${encodeURIComponent(p.id)}/delete`, {confirm: v.confirm.trim()});
    } catch (e) {
      return errToast(e);
    }
    closeTabs([`wb:${p.id}`]);
    await loadProjects();
    const c = await choose(tx('已删除项目「{0}」', info.title), tx('腾出了 {0} 磁盘。项目文件还能找回：现在点「撤销删除」，或以后在任意工作台按 Ctrl+Z。', mb(r.freed_mb)),
      [{label: tx('撤销删除'), value: 'undo', kind: 'secondary'}, {label: tx('好'), value: 'ok', kind: 'primary'}]);
    if (c === 'undo') {
      try {
        await api.post('/api/wb/undo', {token: r.undo, redo: false});
        await loadProjects();
        toast(tx('已找回项目「{0}」（渲染缓存要重新生成）', info.title));
      } catch (e) {
        errToast(e);
      }
    } else pushUndo(r.undo, r.label);
  };
  const importProject = () => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.zip,application/zip';
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      toast(tx('正在上传 {0}…', f.name));
      let s: any;
      try {
        const r = await fetch('/api/projects/import', {method: 'POST', headers: {'Content-Type': 'application/zip', 'X-Studio-Via': 'web'}, body: f});
        s = await r.json().catch(() => ({}));
        if (!r.ok || s.error) throw new Error(s.error || s.detail || r.statusText);
      } catch (e) {
        return errToast(e);
      }
      const names = (xs: any[]) => xs.slice(0, 8).map((x) => x.name).join('、') + (xs.length > 8 ? tx(' 等') : '');
      const lines = [tx('项目「{0}」，{1} 个文件，导出于 {2}', s.title, s.files, String(s.exported || '').slice(0, 16).replace('T', ' '))];
      const vn = (n: any, d: any) => `v${n}` + (d ? tx('（未提交）') : '');
      if (s.num) lines.push(tx('导出时的版本：{0}', vn(s.num, s.dirty)) + (s.here_num ? tx('（这台机器上现在是 {0}{1}）', vn(s.here_num, s.here_dirty), s.here_version === s.version ? tx('，内容已经一样') : '') : ''));
      if (s.history) lines.push(tx('带了 {0} 条修改历史：导入后接到这台机器的「版本」历史里（说明、作者、时间不变）', s.history));
      if (s.voice) lines.push(tx('带了 {0} 句配音（不用重新合成）', s.voice));
      if (s.renders) lines.push(tx('带了 {0} 个已渲染的镜头', s.renders));
      if (s.assets_new.length) lines.push(tx('资产库会新加 {0} 个：{1}', s.assets_new.length, names(s.assets_new)));
      if (s.assets_same) lines.push(tx('资产库里已经有、内容一样的 {0} 个，不动', s.assets_same));
      if (s.media_new) lines.push(tx('配乐、参考图新加 {0} 个', s.media_new));
      if (s.title_taken) lines.push(tx('这台机器上已经有叫这个名字的项目，导入后会叫「{0}（导入）」', s.title));
      if (s.newer_program) lines.push(tx('注意：导出它的程序和这台的版本不一样（可能更新）。最好先更新程序（再运行一次安装命令），再导入。'));
      const fields: any[] = [];
      if (s.exists) fields.push({name: 'mode', label: tx('这台机器上已经有这个项目「{0}」', s.here_title), value: 'new',
        options: [{value: 'new', label: tx('另存成新项目（原来的不动）')}, {value: 'overwrite', label: tx('覆盖这台机器上的')}]});
      if (s.assets_diff.length) fields.push({name: 'assets', label: tx('资产库里有 {0} 个素材两边不一样：{1}', s.assets_diff.length, names(s.assets_diff)), value: 'keep',
        options: [{value: 'keep', label: tx('保留这台机器上的')}, {value: 'theirs', label: tx('用导入的覆盖')}]});
      const v = await ask(tx('导入项目'), fields, tx('导入'), lines.join('\n'));
      if (!v) return;
      try {
        const r = await api.post('/api/projects/import/apply', {token: s.token, mode: v.mode || 'new', assets: v.assets || 'keep'});
        await loadProjects();
        // the check is on the content fingerprint (version); people see the 版本号 v16
        if (r.version_ok === false) toast(tx('导入后的内容和导出时的 v{0} 不一样：导入不完整，请重新导入', r.want_num ?? r.num), 'error');
        else if (r.history === -1) toast(tx('文件已导入（v{0}），但修改历史没能加进来：{1}', r.num, r.history_error), 'error');
        else toast(r.version_ok ? tx('已导入「{0}」v{1}，和导出时完全一致', r.title, r.num) + (r.history ? tx('；{0} 条修改历史已加入', r.history) : '') : tx('已导入「{0}」v{1}', r.title, r.num));
        openWorkbench(r.id);
        onPicked();
      } catch (e) {
        errToast(e);
      }
    };
    inp.click();
  };
  const newProject = async () => {
    const v = await ask(tx('新建项目（系列）'), [
      {name: 'title', label: tx('名称（如 唐朝历史）')},
      {name: 'pitch', label: tx('一句话目标（可以以后再填）'), multiline: true}, {name: 'episodes', label: tx('计划集数'), value: '5'},
      {name: 'lang', label: tx('内容语言（旁白、配音、字幕）'), value: LANG === 'en' ? 'en' : 'zh', options: [{value: 'zh', label: tx('中文')}, {value: 'en', label: tx('英文')}]},
    ], tx('创建'));
    if (!v) return;
    if (!v.title.trim()) return toast(tx('请填名称'), 'error');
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
        <span>{tx('项目')}</span>
        <div className="actions">
          <button className="icon-btn" title={tx('新建项目（系列）')} onClick={(e) => (e.stopPropagation(), newProject())}><i className="codicon codicon-add" /></button>
          <button className="icon-btn" title={tx('导入项目：选另一台机器上「导出项目」得到的 .zip')} onClick={(e) => (e.stopPropagation(), importProject())}><i className="codicon codicon-cloud-upload" /></button>
          <button className="icon-btn" title={tx('刷新')} onClick={(e) => (e.stopPropagation(), loadProjects().catch(errToast))}><i className="codicon codicon-refresh" /></button>
        </div>
      </div>
      {!folded && <div className="view-body">
        <div className="tree proj-tree">
          {s.projects.map((p) => (
            <div key={p.id} className={`row proj-row ${cur === p.id ? 'cur' : ''}`} onClick={() => (openWorkbench(p.id), onPicked())} title={tx('在工作台里打开')}>
              <i className="codicon codicon-project" />
              <span className="label">{p.title}</span>
              <span className="desc" title={tx('版本号：每提交一次加 1。两台机器上版本号一样、又都没有「未提交」，内容就完全一样')}>{p.episodes.length} {tx('集')}{p.vnum ? ` · v${p.vnum}` : ''}{p.dirty ? tx('（未提交）') : ''}</span>
              <button className="icon-btn proj-export" title={tx('导出项目：打成一个 .zip，拿到另一台机器上接着编辑')} onClick={(e) => (e.stopPropagation(), exportProject(p))}><i className="codicon codicon-cloud-download" /></button>
              <button className="icon-btn proj-export" title={tx('删除项目（要输入项目名确认；项目文件可以撤销）')} onClick={(e) => (e.stopPropagation(), deleteProject(p))}><i className="codicon codicon-trash" /></button>
            </div>
          ))}
          <div className="row dim" onClick={newProject}><i className="codicon codicon-add" /><span className="label">{tx('新建项目')}</span></div>
          <div className="row dim" onClick={importProject}><i className="codicon codicon-cloud-upload" /><span className="label">{tx('导入项目')}</span></div>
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
      <div className="view-title"><span>{tx('文件')}</span><span className="dim" style={{fontSize: 11, fontWeight: 400, marginLeft: 8}}>{tx('直接改原文件（一般用工作台就够了）')}</span></div>
      <div className="view-body"><div className="tree"><FileTree nodes={tree} depth={0} open={open} toggle={toggle} /></div></div>
    </section>
  );
}

// ---------------- jobs ----------------
const KIND: Record<string, string> = {refresh: tx('更新状态'), draft: tx('草稿'), full: tx('正式版'), assemble: tx('拼接'), qc: tx('成片质检'), export: tx('导出整集')};
const STATE: Record<string, string> = {queued: tx('排队'), running: tx('进行中'), done: tx('完成'), failed: tx('失败'), cancelled: tx('已取消')};
const ago = (t: number) => {
  const s = Date.now() / 1000 - t;
  return s < 60 ? tx('{0} 秒前', Math.round(s)) : s < 3600 ? tx('{0} 分钟前', Math.round(s / 60)) : tx('{0} 小时前', Math.round(s / 3600));
};
export function jobLabel(j: Job) {
  const shots = j.args?.shots?.length ? tx('（{0} 镜）', j.args.shots.length) : '';
  const title = store.projects.find((p) => p.id === j.project)?.title ?? j.project;
  const what = j.kind === 'export' ? `${j.args?.seg ? tx('导出第 {0} 段', j.args.seg) : tx('导出整集')}${j.args?.nosub ? tx('（YouTube 无字幕版）') : ''}` : `${KIND[j.kind] ?? j.kind}${j.kind === 'assemble' ? (j.args?.draft === false ? tx('正式版') : tx('草稿')) : ''}`;
  return `${what}${shots} · ${title} / ${j.episode}`;
}

export function Jobs() {
  const s = useStore();
  // two blocks (2026-12-15, 用户：排队的和已经完成的分开): running + waiting on top, finished (done / failed / cancelled) below, foldable
  const running = s.jobs.filter((j) => j.state === 'running');
  // the waiting ones, top to bottom as they will run. A move shows at once; the server's list takes over when it comes
  const [moved, setMoved] = useState<{jobs: Job[]; ids: number[]} | null>(null);
  const [drag, setDrag] = useState<{id: number; at: number} | null>(null);   // at: the gap it would drop into (0 = top)
  let queued = s.jobs.filter((j) => j.state === 'queued');
  if (moved?.jobs === s.jobs) queued = moved.ids.map((id) => queued.find((j) => j.id === id)!).filter(Boolean);
  const active = [...running, ...queued];
  const place = (id: number, at: number) => {
    const from = queued.findIndex((j) => j.id === id);
    if (from < 0 || at === from || at === from + 1) return;
    const ids = queued.map((j) => j.id).filter((x) => x !== id);
    ids.splice(at > from ? at - 1 : at, 0, id);
    setMoved({jobs: s.jobs, ids});
    api.post(`/api/jobs/${id}/move`, {after: ids[ids.indexOf(id) - 1] ?? null}).catch((e) => (setMoved(null), errToast(e)));
  };
  const finished = s.jobs.filter((j) => j.state !== 'running' && j.state !== 'queued');
  const [foldDone, setFoldDone] = useState(() => localStorage.getItem('jobs-fold-done') === '1');
  const fold = () => setFoldDone((v) => (localStorage.setItem('jobs-fold-done', v ? '0' : '1'), !v));
  return (
    <section style={{display: 'flex', flexDirection: 'column', height: '100%'}}>
      <div className="view-title"><span>{tx('任务队列')}</span></div>
      <div className="view-body">
        <div className="job-group">{tx('进行中 / 排队')}{active.length ? `（${active.length}）` : ''}</div>
        {active.length === 0 && <div className="dim" style={{padding: '4px 20px 8px'}}>{tx('没有正在进行或排队的任务')}</div>}
        {running.map((j) => jobCard(j))}
        <div onDragLeave={(ev) => { if (drag && !ev.currentTarget.contains(ev.relatedTarget as globalThis.Node)) setDrag({...drag, at: -1}); }}>
          {queued.map((j, i) => (
            <div key={j.id} draggable={queued.length > 1}
              className={`job-slot ${queued.length > 1 ? 'can' : ''} ${drag?.id === j.id ? 'dragging' : ''} ${drag?.at === i ? 'before' : ''} ${drag?.at === i + 1 && i === queued.length - 1 ? 'after' : ''}`}
              onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(j.id)); setDrag({id: j.id, at: -1}); }}
              onDragOver={(ev) => {
                if (!drag) return;
                ev.preventDefault();
                const b = ev.currentTarget.getBoundingClientRect(), at = ev.clientY < b.top + b.height / 2 ? i : i + 1;
                if (at !== drag.at) setDrag({...drag, at});
              }}
              onDrop={(ev) => { ev.preventDefault(); if (drag && drag.at >= 0) place(drag.id, drag.at); setDrag(null); }}
              onDragEnd={() => setDrag(null)}>
              {jobCard(j, queued.length > 1 ? {up: i > 0 ? () => place(j.id, i - 1) : undefined, down: i < queued.length - 1 ? () => place(j.id, i + 2) : undefined} : undefined)}
            </div>))}
        </div>
        <div className="job-group clickable" onClick={fold} title={tx('点一下折叠 / 展开')}>
          <i className={`codicon codicon-chevron-${foldDone ? 'right' : 'down'}`} />{tx('已完成')}{finished.length ? `（${finished.length}）` : ''}
        </div>
        {!foldDone && finished.length === 0 && <div className="dim" style={{padding: '4px 20px 8px'}}>{tx('还没有完成的任务')}</div>}
        {!foldDone && finished.map((j) => jobCard(j))}
      </div>
    </section>
  );
}

function jobCard(j: Job, move?: {up?: () => void; down?: () => void}) {
          const prog = jobProg(j);
          return (
            <div className="job" key={j.id}>
              <div className="head">
                <i className={`codicon ${j.state === 'running' ? 'codicon-loading codicon-modifier-spin' : j.state === 'queued' ? 'codicon-clock' : j.state === 'done' ? 'codicon-pass' : j.state === 'failed' ? 'codicon-error' : 'codicon-circle-slash'}`}
                  style={{color: j.state === 'failed' ? 'var(--err)' : j.state === 'done' ? 'var(--ok)' : undefined}} />
                <span className="label">{jobLabel(j)}</span>
                {move && <>
                  <button className="icon-btn" disabled={!move.up} title={tx('往上挪一个（也可以拖动）')} onClick={move.up}><i className="codicon codicon-arrow-up" /></button>
                  <button className="icon-btn" disabled={!move.down} title={tx('往下挪一个（也可以拖动）')} onClick={move.down}><i className="codicon codicon-arrow-down" /></button>
                </>}
                {(j.state === 'queued' || j.state === 'running') && <button className="icon-btn" title={tx('取消')} onClick={() => api.post(`/api/jobs/${j.id}/cancel`).catch(errToast)}><i className="codicon codicon-close" /></button>}
              </div>
              <div className="sub">
                {STATE[j.state]} · {j.actor} · {ago(j.finished ?? j.started ?? j.created)}
                {j.args?.auto ? tx(' · 改动后自动') : ''}
                {j.started && j.finished ? tx(' · 用时 {0} 秒', Math.round(j.finished - j.started)) : ''}
              </div>
              {prog && (
                <div style={{marginTop: 4}}>
                  {!!prog.n && <>
                    <div className="sub">{progText(j, prog)}</div>
                    {prog.plan && <div className="sub" title={tx('在 local.env 里改：STUDIO_RENDER_SPEED=full 全速（除了一个核全用上），half 留一半；改完重启程序')}>{planText(prog.plan)}</div>}
                    <div className="progress"><i style={{width: `${100 * wholeFrac(prog)}%`, background: 'var(--ok)'}} /></div>
                  </>}
                  {prog.phase === '拼接' ? <div className="sub">{tx('正在拼接视频和配音…')}</div> : prog.active ? prog.active.map(([id, d, t]) => (
                    <div key={id} className="job-shot">
                      <div className="sub">{tx('镜头')} {id}{tx('：')}{d}/{t} {tx('帧')}</div>
                      <div className="progress thin"><i style={{width: `${t ? (100 * d) / t : 0}%`}} /></div>
                    </div>)) : prog.shot && <>
                    <div className="sub">{tx('镜头')} {prog.shot}{tx('：')}{prog.done}/{prog.total} {tx('帧')}</div>
                    <div className="progress"><i style={{width: `${(100 * prog.done) / Math.max(1, prog.total)}%`, background: 'var(--link)'}} /></div>
                  </>}
                </div>
              )}
              {j.state === 'failed' && j.error && <div className="err">{tx(j.error.split('\n')[0])}</div>}
            </div>
          );
}

// ---------------- history ----------------
