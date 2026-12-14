import React, {useEffect, useState} from 'react';
import {api, ApiError, fmtSec, loadEpisode} from '../api';
import {CodeEditor} from '../lazy';
import {ShotPlayer, SoundNote} from '../lazy';
import {MarkdownView} from '../markdown';
import {KnowledgeBanner} from '../views/Estimate';
import {choose, closeTab, confirmBox, errToast, setDirty, toast, useStore} from '../ui';
import {tx} from '../i18n';

/** compact: in the workbench's properties panel (its big preview shows the shot): no preview here, code over status */
export function ShotEditor({project, episode, shot, no, lineNo, tabKey, onDeleted, compact}: {project: string; episode: string; shot: string; no?: string; lineNo?: string; tabKey: string; onDeleted?: () => void; compact?: boolean}) {
  const s = useStore();
  const key = `${project}/${episode}`;
  const doc = s.episodes[key];
  const st = doc?.status;
  const ss = st?.shots.find((x) => x.id === shot);
  const path = `projects/${project}/episodes/${episode}/shots/${shot}.toml`;
  const [file, setFile] = useState<{text: string; version: string} | null>(null);
  const [text, setText] = useState('');
  const [remoteChanged, setRemoteChanged] = useState(false);
  const [mode, setMode] = useState<'live' | 'blocks' | 'draft' | 'full'>('blocks');
  const dirty = !!file && text !== file.text;
  useEffect(() => setDirty(tabKey, dirty), [dirty]);

  const load = async () => {
    try {
      const f = await api.get(`/api/file?path=${encodeURIComponent(path)}`);
      setFile(f);
      setText(f.text);
      setRemoteChanged(false);
    } catch (e) {
      errToast(e);
    }
  };
  useEffect(() => {
    load();
    if (!doc) loadEpisode(project, episode).catch(errToast);
  }, [path]);
  // someone else changed the file (AI, another tab, a hand edit)
  useEffect(() => {
    const v = doc?.shots.find((x) => x.id === shot)?.version;
    if (file && v && v !== file.version) dirty ? setRemoteChanged(true) : load();
  }, [doc]);

  const save = async (force = false) => {
    if (!file) return;
    try {
      const r = await api.put('/api/file', {path, text, base: force ? null : file.version, message: tx('{0} 修改镜头 {1}', episode, shot)});
      setFile({text, version: r.version});
      setRemoteChanged(false);
      toast(tx('已保存 {0}，预览几秒后更新', shot));
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        choose(tx('镜头刚被别处改过'), tx('这个镜头在你修改的同时被别处（AI 或另一个页面）改过了。'), [{label: tx('载入最新，放弃我的修改'), value: 'load', kind: 'secondary'}, {label: tx('用我的版本覆盖'), value: 'mine', kind: 'primary'}]).then((v) => void (v === 'mine' ? save(true) : v === 'load' ? load() : null));
      } else errToast(e);
    }
  };
  const run = (body: any, msg: string) => api.post(`/api/episodes/${project}/${episode}/run`, {...body, shots: [shot]}).then(() => toast(msg)).catch(errToast);
  const approve = async (on: boolean) => {
    try {
      await api.post(`/api/episodes/${project}/${episode}/shots/${shot}/approve`, {fp: on ? ss!.fp : null});
      toast(on ? tx('已确认 {0}', shot) : tx('已取消确认 {0}', shot));
    } catch (e) {
      errToast(e);
    }
  };
  const del = async () => {
    if (!(await confirmBox(tx('删除镜头'), tx('删除镜头 {0}？（没提交前可以在「版本」里放弃这次删除）', no ?? shot), tx('删除'), true))) return;
    try {
      await api.del(`/api/episodes/${project}/${episode}/shots/${shot}?base=${file?.version ?? ''}`);
      closeTab(tabKey);
      onDeleted?.();
    } catch (e) {
      errToast(e);
    }
  };
  const line = doc?.lines.find((l) => l.id === ss?.line);
  const prog = s.progress[key];
  const rendering = prog?.shot === shot;
  const queued = s.jobs.some((j) => j.state === 'queued' && j.project === project && j.episode === episode && (j.args?.shots ?? []).includes(shot));

  return (
    <>
      <div className="toolbar">
        <span className="title">{tx('镜头')} {no ?? shot}</span>{no && <span className="muted pw-sid" title={tx('内部 ID（文件名，不变）')}>{shot}</span>}
        {ss && <span className="muted">{ss.template}{ss.render_template !== ss.template ? tx('（实际 {0}）', ss.render_template) : ''} · {fmtSec(ss.dur)} {tx('· 第')} {fmtSec(ss.from)} {tx('起')}</span>}
        {dirty && <span className="badge warn">{tx('未保存')}</span>}
        <span className="spacer" />
        <button className="btn" disabled={!dirty} onClick={() => save()} title="Ctrl+S"><i className="codicon codicon-save" />{tx('保存')}</button>
        <button className="btn secondary" onClick={del} title={tx('删除镜头')}><i className="codicon codicon-trash" /></button>
      </div>
      {remoteChanged && (
        <div className="toolbar" style={{background: 'var(--warn-bg)'}}>
          <i className="codicon codicon-warning warn" /> {tx('这个镜头在别处被改过（可能是 AI 或另一个页面）。')}
          <button className="btn secondary" onClick={load}>{tx('载入最新（放弃我的修改）')}</button>
          <button className="btn secondary" onClick={() => save(true)}>{tx('用我的覆盖')}</button>
        </div>
      )}
      <div className={compact ? 'shot-stack' : 'split'}>
        <div className="left">{file ? <CodeEditor value={text} language="toml" onChange={setText} onSave={() => save()} /> : <div className="dim" style={{padding: 20}}>{tx('加载中…')}</div>}</div>
        <div className="right">
          {!compact && <>
          <div style={{display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8}}>
            <span className="seg-btns">
              <button className={mode === 'blocks' ? 'on' : ''} onClick={() => setMode('blocks')} title={tx('方块预览：用方块代替画面，最快')}><i className="codicon codicon-symbol-misc" /></button>
              <button className={mode === 'live' ? 'on' : ''} onClick={() => setMode('live')} title={tx('完整预览：在浏览器里实时画出来')}><i className="codicon codicon-eye" /></button>
              <button className={mode === 'draft' ? 'on' : ''} onClick={() => setMode('draft')} title={tx('草稿视频：渲染好的低清版')}><i className="codicon codicon-file-media" /></button>
              <button className={mode === 'full' ? 'on' : ''} onClick={() => setMode('full')} title={tx('正式版：渲染好的高清版')}><i className="codicon codicon-device-camera-video" /></button>
            </span>
            {dirty && (mode === 'blocks' || mode === 'live') && <span className="dim" style={{fontSize: 12}}>{tx('预览的是已保存的版本')}</span>}
          </div>
          {st && ss ? (
            mode === 'blocks' || mode === 'live' ? (
              <div style={{position: 'relative'}}><ShotPlayer st={st} shot={ss} blocks={mode === 'blocks'} /><SoundNote st={st} /></div>
            ) : (mode === 'draft' ? ss.draft_url : ss.full_url) ? (
              <video key={mode === 'draft' ? ss.draft_url! : ss.full_url!} src={(mode === 'draft' ? ss.draft_url : ss.full_url)!} controls loop />
            ) : (
              <div className="card dim">{tx('还没有')}{mode === 'draft' ? tx('草稿') : tx('正式版')}{tx('视频')}</div>
            )
          ) : (
            <div className="card dim">{st ? tx('这个镜头还不在时间线上（保存后几秒刷新）') : tx('正在计算时间线…')}</div>
          )}
          </>}

          {ss && (
            <div className="card" style={{marginTop: 12}}>
              <h4>{tx('状态')}</h4>
              <div className="kv">
                <span className="k">{tx('旁白')} {lineNo ?? ss.line}</span><span>{line?.text ?? tx('（无旁白）')}</span>
                <span className="k">{tx('草稿视频')}</span>
                <span>{rendering ? <span className="badge">{tx('渲染中')} {prog.done}/{prog.total}</span> : queued ? <span className="badge">{tx('排队中')}</span> : ss.draft === 'fresh' ? <span className="badge ok">{tx('最新')}</span> : <span className="dim">{tx('没做或不是最新（预览总是最新的；要视频文件再点「出草稿」）')}</span>}</span>
                <span className="k">{tx('正式版')}</span><span>{ss.full === 'fresh' ? <span className="badge ok">{tx('最新')}</span> : <span className="badge warn">{tx('需重渲')}</span>}</span>
                <span className="k">{tx('确认')}</span>
                <span>{ss.approved ? <span className="badge ok">{tx('已确认 ·')} {ss.approved_by}</span> : ss.approved_stale ? <span className="badge warn">{tx('确认后又改过，需要重新确认')}</span> : <span className="dim">{tx('未确认')}</span>}</span>
                <span className="k">{tx('提示词')}</span><span className={ss.lint.startsWith('⚠') ? 'warn' : ''}>{ss.lint}</span>
                {ss.notes.length > 0 && (<><span className="k">{tx('备注')}</span><span className="dim">{ss.notes.join(tx('；'))}</span></>)}
              </div>
              <div style={{display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap'}}>
                {compact ? null : ss.approved ? (   // (compact: the board card above has the confirm button)
                  <button className="btn secondary" onClick={() => approve(false)}><i className="codicon codicon-circle-slash" />{tx('取消确认')}</button>
                ) : (
                  <button className="btn" onClick={() => approve(true)} disabled={dirty}><i className="codicon codicon-check" />{tx('确认这一镜')}</button>
                )}
                <button className="btn secondary" onClick={() => run({kind: 'draft', force: true, now: true}, tx('已加入队列：重新出草稿'))}><i className="codicon codicon-debug-rerun" />{tx('重出草稿')}</button>
                <button className="btn secondary" onClick={() => run({kind: 'full'}, tx('已加入队列：正式版'))}><i className="codicon codicon-device-camera-video" />{tx('出正式版')}</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export function FileEditor({path, tabKey}: {path: string; tabKey: string}) {
  const s = useStore();
  const [file, setFile] = useState<{text: string; version: string} | null>(null);
  const [text, setText] = useState('');
  const isMd = path.endsWith('.md');
  const [mode, setMode] = useState<'view' | 'edit' | 'split'>(isMd ? 'view' : 'edit');
  const dirty = !!file && text !== file.text;
  useEffect(() => setDirty(tabKey, dirty), [dirty]);
  const load = () =>
    api.get(`/api/file?path=${encodeURIComponent(path)}`).then((f) => (setFile(f), setText(f.text))).catch(errToast);
  useEffect(() => {
    load();
  }, [path]);
  useEffect(() => {
    if (file && !dirty) api.get(`/api/file?path=${encodeURIComponent(path)}`).then((f) => f.version !== file.version && (setFile(f), setText(f.text))).catch(() => {});
  }, [s.fsTick]);
  const save = async (force = false) => {
    if (!file) return;
    try {
      const r = await api.put('/api/file', {path, text, base: force ? null : file.version});
      setFile({text, version: r.version});
      toast(tx('已保存'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        choose(tx('文件刚被别处改过'), tx('这个文件在你修改的同时被别处改过了。'), [{label: tx('载入最新，放弃我的修改'), value: 'load', kind: 'secondary'}, {label: tx('用我的版本覆盖'), value: 'mine', kind: 'primary'}]).then((v) => void (v === 'mine' ? save(true) : v === 'load' ? load() : null));
      } else errToast(e);
    }
  };
  const askAI = () => {
    const draft = tx('关于这份文档（{0}）：', path.split('/').pop());
    if (!(localStorage.getItem('chat-draft') || '').trim()) localStorage.setItem('chat-draft', draft); // in case the chat panel isn't open yet
    window.dispatchEvent(new CustomEvent('open-chat', {detail: {draft}}));
  };
  const lang = path.endsWith('.toml') ? 'toml' : isMd ? 'markdown' : path.endsWith('.json') ? 'json' : 'plaintext';
  const editor = file && <CodeEditor value={text} language={lang} onChange={setText} onSave={() => save()} />;
  return (
    <>
      <div className="toolbar">
        <span className="title">{path.split('/').pop()}</span>
        <span className="dim" style={{fontSize: 12}}>{path}</span>
        {dirty && <span className="badge warn">{tx('未保存')}</span>}
        <span className="spacer" />
        {isMd && (
          <span className="seg-btns">
            <button className={mode === 'view' ? 'on' : ''} onClick={() => setMode('view')}>{tx('预览')}</button>
            <button className={mode === 'split' ? 'on' : ''} onClick={() => setMode('split')}>{tx('分屏')}</button>
            <button className={mode === 'edit' ? 'on' : ''} onClick={() => setMode('edit')}>{tx('编辑')}</button>
          </span>
        )}
        <button className="btn secondary" onClick={askAI} title={tx('打开 AI 对话，并把这份文档作为上下文')}><i className="codicon codicon-sparkle" />{tx('问 AI')}</button>
        <button className="btn" disabled={!dirty} onClick={() => save()}><i className="codicon codicon-save" />{tx('保存')}</button>
      </div>
      <KnowledgeBanner path={path} />
      {mode === 'edit' && <div style={{flex: 1, minHeight: 0}}>{editor}</div>}
      {mode === 'view' && <div className="scroll" style={{flex: 1}}><MarkdownView text={text} /></div>}
      {mode === 'split' && (
        <div className="split">
          <div className="left">{editor}</div>
          <div className="right" style={{padding: 0}}><MarkdownView text={text} /></div>
        </div>
      )}
    </>
  );
}
