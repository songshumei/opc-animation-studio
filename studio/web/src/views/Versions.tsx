// 版本 (like VS Code's Source Control): 提交 box, 改动 (uncommitted), 提交记录 (graph). Undo/redo is separate: it works on operations.
import React, {useEffect, useState} from 'react';
import {api, loadProjects} from '../api';
import {DiffView} from '../lazy';
import {confirmBox, errToast, openTab, toast, useStore, useTabs} from '../ui';
import {px} from '../scale';
import {tx} from '../i18n';

type Change = {path: string; status: string; group: string; label: string; project: string | null; text: boolean};
type Status = {count: number; changes: Change[]; done: {label: string; project: string; time: number; actor: string}[]; head: Commit | null};
type Commit = {id: string; actor: string; time: number; message: string; parents: string[]};

export const vc: {status: Status | null} = {status: null};
const ST: Record<string, string> = {U: tx('新加'), A: tx('新加'), M: tx('改过'), D: tx('删除')};
const when = (t: number) => {
  const d = new Date(t * 1000), now = new Date();
  const hm = d.toLocaleTimeString('zh-CN', {hour: '2-digit', minute: '2-digit', hour12: false});
  return d.toDateString() === now.toDateString() ? hm : `${d.getMonth() + 1}-${d.getDate()} ${hm}`;
};

export function openDiff(path: string, label: string, left: string, right: string, leftLabel: string, rightLabel: string, restore?: string) {
  openTab({key: `diff:${left}:${right}:${path}`, kind: 'diff', title: tx('{0}（对比）', label), path, left, right, leftLabel, rightLabel, restore});
}

function groups<T extends {group: string}>(xs: T[]) {
  const m = new Map<string, T[]>();
  xs.forEach((x) => m.set(x.group, [...(m.get(x.group) ?? []), x]));
  return [...m.entries()];
}

function ChangeRow({c, onDiscard, onOpen, depth = 20}: {c: Change; onDiscard?: () => void; onOpen: () => void; depth?: number}) {
  return (
    <div className={`row vc-row st-${c.status === 'A' ? 'U' : c.status}`} style={{paddingLeft: depth}} onClick={onOpen} title={`${c.path}\n${ST[c.status] ?? c.status}${c.text ? tx('\n点击：看改了什么') : ''}`}>
      <i className={`codicon ${c.label.includes('镜头') ? 'codicon-device-camera' : c.label.includes('剧本') ? 'codicon-book' : 'codicon-file'}`} />
      <span className="label">{tx(c.label)}</span>
      {onDiscard && <span className="row-actions"><button className="icon-btn" title={tx('放弃改动：回到最后一次提交的样子')} onClick={(e) => (e.stopPropagation(), onDiscard())}><i className="codicon codicon-discard" /></button></span>}
      <span className="deco">{c.status === 'A' ? 'U' : c.status}</span>
    </div>
  );
}

export function Versions() {
  const s = useStore();
  const t = useTabs();
  const [st, setSt] = useState<Status | null>(null);
  const [graph, setGraph] = useState<Commit[]>([]);
  const [more, setMore] = useState(true);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState<Record<string, Change[] | null>>({});
  const [fold, setFold] = useState({changes: false, graph: false});
  const [busy, setBusy] = useState(false);
  const curProject = t.active?.startsWith('wb:') ? t.active.slice(3) : null;
  // 版本 follows the open project (2026-12-15, 用户：看魏国时版本里是周朝的): its changes + shared files (素材库、配乐),
  // its commits, commit / 回退 only it. 「全部项目」 shows the whole workspace as before.
  const [all, setAll] = useState(() => localStorage.getItem('vc-all') === '1');
  const scope = all ? null : curProject;
  const proj = scope ? s.projects.find((p) => p.id === scope) : null;
  const q = scope ? `&project=${encodeURIComponent(scope)}` : '';
  const setScopeAll = (v: boolean) => (localStorage.setItem('vc-all', v ? '1' : '0'), setAll(v));

  const load = () => {
    api.get('/api/vc/status').then((x: Status) => (setSt(x), (vc.status = x))).catch(errToast);
    api.get(`/api/vc/log?limit=100${q}`).then((g: Commit[]) => (setGraph(g), setMore(g.length === 100), setOpen({}))).catch(errToast);
  };
  useEffect(load, [s.historyTick, s.fsTick, scope]);
  const mine = (c: Change) => !scope || c.project === scope || !c.project;
  const shown = (st?.changes ?? []).filter(mine);
  const others = (st?.changes ?? []).length - shown.length;

  const commit = async (project?: string) => {
    if (!shown.length) return;
    setBusy(true);
    try {
      const r = await api.post('/api/vc/commit', project ? {message: msg, project} : scope ? {message: msg, project: scope, shared: true} : {message: msg});
      setMsg('');
      setOpen({});
      toast(tx('已提交：{0}', r.message));
      load();
      loadProjects().catch(() => {});   // the project list shows each project's 版本号 and 未提交
    } catch (e) {
      errToast(e);
    } finally {
      setBusy(false);
    }
  };
  const discard = async (paths: string[], what: string) => {
    if (!(await confirmBox(tx('放弃改动'), tx('放弃「{0}」的改动？\n\n会回到最后一次提交时的样子；新加的文件会被删除。\n（放弃之后可以用工作台的撤销找回）', what), tx('放弃改动'), true))) return;
    try {
      await api.post('/api/vc/discard', {paths});
      load();
      loadProjects().catch(() => {});
    } catch (e) {
      errToast(e);
    }
  };
  const restore = async (c: Commit) => {
    const who = proj ? tx('「{0}」的', proj.title) : tx('所有');
    if (!(await confirmBox(tx('回退到这个版本'), tx('回退到「{0}」（{1}）这个版本？\n\n{2}文件会恢复成那时的样子，作为“未提交的改动”出现在上面；看过没问题再提交。\n历史不会被删除，之后还能回到现在的版本。', c.message, when(c.time), who), tx('回退')))) return;
    try {
      const r = await api.post('/api/vc/restore', scope ? {commit: c.id, path: `projects/${scope}`} : {commit: c.id});
      setMsg(tx('回退到「{0}」', c.message));
      toast(tx('已恢复 {0} 的样子：{1} 处改动，看过后提交', c.id, r.count));
      load();
      loadProjects().catch(() => {});
    } catch (e) {
      errToast(e);
    }
  };
  const toggle = async (c: Commit) => {
    if (c.id in open) return setOpen(({[c.id]: _, ...o}) => o);
    setOpen((o) => ({...o, [c.id]: null}));
    try {
      const files = await api.get(`/api/vc/commit/${c.id}`);
      setOpen((o) => ({...o, [c.id]: files}));
    } catch (e) {
      errToast(e);
    }
  };
  const loadMore = () => api.get(`/api/vc/log?skip=${graph.length}&limit=100${q}`).then((g: Commit[]) => (setGraph([...graph, ...g]), setMore(g.length === 100))).catch(errToast);

  // 改动 / 提交记录 split: the 改动 list has a height the user drags (remembered)
  const [chH, setChH] = useState(() => Number(localStorage.getItem('vc-changes-h')) || 260);
  const dragSplit = (e: React.MouseEvent) => {
    e.preventDefault();
    const y0 = e.clientY, h0 = chH;
    let last = h0;
    const move = (m: MouseEvent) => setChH((last = Math.max(60, Math.min(px(window.innerHeight) - 200, h0 + px(m.clientY - y0)))));
    const up = () => (window.removeEventListener('mousemove', move), window.removeEventListener('mouseup', up), localStorage.setItem('vc-changes-h', String(last)));
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  const doneFor = (st?.done ?? []).filter((d) => !d.label.startsWith('撤销') && !d.label.startsWith('重做') && (!scope || !d.project || d.project === scope));
  const ph = doneFor.length ? tx('提交说明（不写就用：{0}…）', [...new Set(doneFor.map((d) => d.label))].slice(0, 3).join('；')) : tx('提交说明（可以不写；Ctrl+Enter 提交）');
  return (
    <section style={{display: 'flex', flexDirection: 'column', height: '100%'}}>
      <div className="view-title">
        <span>{tx('版本')}{proj ? ` · ${proj.title}${proj.vnum ? ` v${proj.vnum}` : ''}` : curProject ? '' : ''}{!scope && curProject ? tx(' · 全部项目') : ''}</span>
        <div className="actions">
          {curProject && <button className="icon-btn" title={all ? tx('只看当前项目') : tx('看全部项目的改动和提交记录')} onClick={() => setScopeAll(!all)}>
            <i className={`codicon ${all ? 'codicon-filter' : 'codicon-list-tree'}`} /></button>}
          <button className="icon-btn" title={tx('提交 (Ctrl+Enter)')} disabled={!shown.length || busy} onClick={() => commit()}><i className="codicon codicon-check" /></button>
          <button className="icon-btn" title={tx('刷新')} onClick={load}><i className="codicon codicon-refresh" /></button>
        </div>
      </div>
      <div className="view-body vc vc-split">
        <div className="vc-commit">
          <textarea className="text" rows={2} value={msg} placeholder={ph} onChange={(e) => setMsg(e.target.value)}
            onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && (e.preventDefault(), commit())} />
          <button className="btn" disabled={!shown.length || busy} onClick={() => commit()} title={shown.length ? (proj ? tx('把「{0}」和公共文件的改动存成一个版本', proj.title) : tx('把下面所有改动存成一个版本')) : tx('没有需要提交的改动')}>
            <i className="codicon codicon-check" />{tx('提交')}{shown.length ? tx('（{0}）', shown.length) : ''}</button>
        </div>
        <div className="section-header" onClick={() => setFold({...fold, changes: !fold.changes})}>
          <i className={`codicon ${fold.changes ? 'codicon-chevron-right' : 'codicon-chevron-down'}`} /><span className="grow">{tx('改动')}</span>
          {!!shown.length && <span className="vc-count">{shown.length}</span>}
        </div>
        {!fold.changes && (
          <div className="tree vc-changes" style={fold.graph ? {flex: 1} : {height: chH}}>
            {st && !shown.length && <div className="vc-empty">{proj ? tx('「{0}」没有改动。', proj.title) : tx('没有改动。工作台、AI、直接改文件的修改都会出现在这里，提交后才成为一个版本。')}</div>}
            {st && groups(shown).map(([g, cs]) => {
              const pid = cs[0].project;
              return (
                <React.Fragment key={g}>
                  <div className={`row vc-group ${pid && pid === curProject ? 'cur' : ''}`}>
                    <i className="codicon codicon-project" /><span className="label">{g}</span><span className="desc">{cs.length} {tx('处')}</span>
                    <span className="row-actions">
                      <button className="icon-btn" title={tx('放弃「{0}」的全部改动', g)} onClick={() => discard(cs.map((c) => c.path), g)}><i className="codicon codicon-discard" /></button>
                      {pid && <button className="icon-btn" title={tx('只提交「{0}」的改动', g)} onClick={() => commit(pid)}><i className="codicon codicon-check" /></button>}
                    </span>
                  </div>
                  {cs.map((c) => (
                    <ChangeRow key={c.path} c={c} onDiscard={() => discard([c.path], c.label)}
                      onOpen={() => c.text ? openDiff(c.path, c.label, 'HEAD', 'work', st.head ? tx('最后一次提交 · {0}', when(st.head.time)) : tx('（还没有提交）'), tx('现在')) : toast(tx('这不是文本文件，没法对比'))} />
                  ))}
                </React.Fragment>
              );
            })}
            {scope && others > 0 && <div className="vc-empty"><a className="link" onClick={() => setScopeAll(true)}>{tx('其他项目还有 {0} 处改动 · 看全部项目', others)}</a></div>}
          </div>
        )}
        {!fold.changes && !fold.graph && <div className="vc-sash" onMouseDown={dragSplit} title={tx('上下拖动：改动 / 提交记录 各占多少')} />}
        <div className="section-header" onClick={() => setFold({...fold, graph: !fold.graph})}>
          <i className={`codicon ${fold.graph ? 'codicon-chevron-right' : 'codicon-chevron-down'}`} /><span className="grow">{tx('提交记录')}</span>
        </div>
        {!fold.graph && (
          <div className="tree vc-graph vc-graph-scroll">
            {graph.map((c, i) => {
              const files = open[c.id];
              return (
                <React.Fragment key={c.id}>
                  <div className={`row graph-row ${i === 0 ? 'first' : ''} ${i === graph.length - 1 && !more ? 'last' : ''}`} onClick={() => toggle(c)}
                    title={`${c.message}\n${c.actor} · ${new Date(c.time * 1000).toLocaleString('zh-CN', {hour12: false})} · ${c.id}`}>
                    <i className={`codicon twist ${c.id in open ? 'codicon-chevron-down' : 'codicon-chevron-right'}`} />
                    <span className="graph-dot" />
                    <span className="label">{c.message}</span>
                    <span className="desc">{when(c.time)}</span>
                    <span className="row-actions">
                      {i > 0 && <button className="icon-btn" title={tx('回退到这个版本（恢复成未提交的改动，历史不删）')} onClick={(e) => (e.stopPropagation(), restore(c))}><i className="codicon codicon-history" /></button>}
                    </span>
                  </div>
                  {c.id in open && (
                    <div className="graph-kids">
                      {files === null ? <div className="vc-empty">{tx('读取中…')}</div> : files!.map((f) => (
                        <ChangeRow key={f.path} c={{...f, project: null}} depth={44}
                          onOpen={() => f.text ? openDiff(f.path, `${f.label}`, `${c.id}^`, c.id, tx('这次提交之前'), `${c.message} · ${when(c.time)}`, c.id) : toast(tx('这不是文本文件，没法对比'))} />
                      ))}
                    </div>
                  )}
                </React.Fragment>
              );
            })}
            {more && graph.length > 0 && <div className="vc-empty"><a className="link" onClick={loadMore}>{tx('更多…')}</a></div>}
          </div>
        )}
      </div>
    </section>
  );
}

/** A diff tab: left/right are 'HEAD', 'work', a commit id, or '<id>^'. */
export function DiffTab({path, left, right, leftLabel, rightLabel, restore}: {path: string; left: string; right: string; leftLabel: string; rightLabel: string; restore?: string}) {
  const s = useStore();
  const [l, setL] = useState<string | null>(null);
  const [r, setR] = useState<string | null>(null);
  useEffect(() => {
    const q = (ref: string) => api.get(`/api/vc/file?path=${encodeURIComponent(path)}&ref=${encodeURIComponent(ref)}`).then((x) => x.text as string);
    Promise.all([q(left), q(right)]).then(([a, b]) => (setL(a), setR(b))).catch(errToast);
  }, [path, left, right, right === 'work' ? s.fsTick : 0]);
  const lang = path.endsWith('.toml') ? 'toml' : path.endsWith('.md') ? 'markdown' : path.endsWith('.json') ? 'json' : 'plaintext';
  const back = async () => {
    if (!restore || !(await confirmBox(tx('恢复这个文件'), tx('把这个文件恢复成「{0}」的样子？\n会成为未提交的改动，看过后再提交。', rightLabel), tx('恢复')))) return;
    try {
      await api.post('/api/vc/restore', {commit: restore, path});
      toast(tx('已恢复，去「版本」里提交'));
    } catch (e) {
      errToast(e);
    }
  };
  return (
    <>
      <div className="toolbar">
        <span className="dim">{leftLabel}</span><i className="codicon codicon-arrow-right dim" /><span>{rightLabel}</span>
        <span className="dim" style={{marginLeft: 8, fontSize: 11}}>{path}</span>
        <span className="spacer" />
        {restore && <button className="btn secondary" onClick={back} title={tx('把这个文件恢复成这次提交后的样子')}><i className="codicon codicon-history" />{tx('恢复这个文件')}</button>}
      </div>
      <div style={{flex: 1, minHeight: 0}}>{l === null || r === null ? <div className="card dim">{tx('读取中…')}</div> : <DiffView left={l} right={r} language={lang} />}</div>
    </>
  );
}
