// The workbench tree in narration order, editable at every level: 系列 → 集 → 段 → 场 → 句 (→ 镜头 opens the canvas).
import React, {useEffect, useRef, useState} from 'react';
import ReactDOM from 'react-dom';
import {CodeEditor} from '../lazy';
import {MarkdownView} from '../markdown';
import {api} from '../api';
import {ask, choose, confirmBox, errToast, openAsset, openFile, toast, useStore} from '../ui';
import {EText, ESelect, pushUndo, reloadNow as reload, saveKnowledge, saveOps, saveProject, saveStory} from './edit';
import {ROLES} from './mock';
import {SeriesSettings} from './Settings';
import {CoverSettings} from './Cover';
import {FlowChart} from '../views/Flow';
import {Episode, fmt, KItem, Scene, Segment, Series, yearLabel} from './model';

type Sel = {ep: string; scene?: string; line?: string; shot?: string} | null;
export const KIND_CLS = {event: 'k-ev', myth: 'k-my', chain: 'k-ch'};
const hl = (t: string) => t.split(/(【[^】]+】)/).map((x, i) => (x.startsWith('【') ? <span key={i} className="pw-hl">{x.slice(1, -1)}</span> : x));
const list = (v: string[] | undefined) => (v ?? []).join('、');

export function Refs({refs, kmap}: {refs: string[]; kmap: Record<string, KItem>}) {
  return (
    <span className="pw-refs">
      {refs.map((r) => {
        const k = kmap[r];
        return <span key={r} className={`pw-ref ${k ? KIND_CLS[k.kind] : 'k-miss'}`} title={k ? `${r} · ${k.title}\n${k.group}\n${Object.entries(k.fields).map(([a, b]) => `${a}：${b}`).join('\n')}` : `知识地图里没有 ${r}`}>{r}</span>;
      })}
    </span>
  );
}

const PLAN_FIELDS: [string, string, boolean][] = [
  ['question', '这段的问题', false], ['content', '内容', true], ['notes', '补充', true], ['memes', '梗与画面', true], ['cliffhanger', '段尾悬念', false], ['ids', '编号', false],
];

export function StoryTree({S, kmap, isOpen, toggle, sel, pickScene, pickLine, pickShot, goTo, playSeg, playScene}: {
  S: Series; kmap: Record<string, KItem>; isOpen: (k: string) => boolean; toggle: (k: string) => void; sel: Sel; goTo: (key: string, ep?: string) => void;
  playSeg?: (e: Episode, seg: string) => void;
  playScene?: (e: Episode, sc: Scene) => void;
  pickScene: (e: Episode, s: Scene) => void; pickLine: (e: Episode, s: Scene, l: string) => void; pickShot: (e: Episode, s: Scene, id: string) => void;
}) {
  const p = S.id;
  const chev = (k: string) => <i className={`codicon codicon-chevron-${isOpen(k) ? 'down' : 'right'} pw-chev`} onClick={(e) => (e.stopPropagation(), toggle(k))} />;
  const ops = (e: Episode, list: any[], label: string) => saveOps(p, e.id, e.version, list, label);
  const act = (title: string, icon: string, f: () => void) => (
    <button className="icon-btn" title={title} onClick={(ev) => (ev.stopPropagation(), f())}><i className={`codicon codicon-${icon}`} /></button>
  );

  return (
    <div className="pw-tree">
      <div className="pw-n">
      {/* ---- 系列 ---- (each level's header sticks to the top while you scroll through its children) */}
      <div className="pw-row l0" onClick={() => toggle('series')}>
        {chev('series')}<b className="pw-lv">系列</b>
        <EText className="pw-name" value={S.title} onSave={(v) => saveProject(p, S.projectVersion, {title: v}, '系列名称')} />
        <span className="dim">{S.episodes.length} 集 × {S.minutes} 分钟 · 知识地图 {S.knowledge.length} 条</span>
        <span className="spacer" />
        <button className={`pw-gear ${isOpen('settings') ? 'on' : ''}`} title="系列设置：观众、集数、AI 写作要求、配音、配乐、画风" onClick={(ev) => (ev.stopPropagation(), toggle('settings'), !isOpen('series') && toggle('series'))}>
          <i className="codicon codicon-settings-gear" /></button>
        <button className={`pw-gear ${isOpen('flow') ? 'on' : ''}`} title="制作流程：每一步做到哪了、哪一步等你确认" onClick={(ev) => (ev.stopPropagation(), toggle('flow'), !isOpen('series') && toggle('series'))}>
          <i className="codicon codicon-type-hierarchy-sub" /></button>
      </div>
      {isOpen('series') && isOpen('settings') && <div data-k="settings"><SeriesSettings S={S} /></div>}
      {isOpen('series') && isOpen('flow') && <div className="pw-flow"><FlowChart flow={S.flow} hint={S.hint} project={p} onChange={reload} onNode={(n, ep) => goTo(n.key, ep)} /></div>}
      {isOpen('series') && (
        <>
          <div className="pw-field l1">
            <span className="pw-fk">一句话目标</span>
            <EText value={S.pitch} multiline onSave={(v) => saveProject(p, S.projectVersion, {pitch: v}, '一句话目标')} />
          </div>
          <DocRow k="doc:knowledge" title="知识地图" sub={`${S.knowledge.length} 条：时间线、神话轶闻、因果链`} md={S.knowledgeText} isOpen={isOpen} toggle={toggle}
            onSave={(v) => saveKnowledge(p, S.knowledgeVersion, v)} />
          <DocRow k="doc:main" title="系列主线" sub="一句话目标 · 主线问题 · 贯穿的比喻和道具 · 两集对照" md={S.story.main} isOpen={isOpen} toggle={toggle}
            onSave={(v) => saveStory(p, S.story.version, 'main', v, '系列主线')} />
          <DocRow k="doc:links" title="上下集衔接与伏笔" sub="上集埋下、下集回收" md={S.story.links} isOpen={isOpen} toggle={toggle}
            onSave={(v) => saveStory(p, S.story.version, 'links', v, '衔接与伏笔')} />
        </>
      )}
      {isOpen('series') && S.episodes.map((e) => {
        const ek = `ep:${e.id}`;
        const shots = e.st?.shots ?? [];
        return (
          <div className="pw-n" key={e.id}>
            {/* ---- 集 ---- */}
            <div className="pw-row l1" data-k={ek} onClick={() => toggle(ek)}>
              {chev(ek)}<b className="pw-lv">集</b>
              <EText className="pw-name" value={e.title} onSave={(v) => ops(e, [{op: 'set', kind: 'episode', fields: {title: v}}], `${e.id} 标题`)} />
              <span className={e.total > e.target * 1.15 || e.total < e.target * 0.85 ? 'warn' : 'dim'} title="实测（按配音）/ 目标">{fmt(e.total)} / {fmt(e.target)}</span>
              {e.planSecs ? <span className="dim" title="各段规划时长之和">规划 {fmt(e.planSecs * 30)}</span> : null}
              <span className="dim">{e.segments.length} 段 · {e.scenes.filter((s) => s.sid).length} 场 · {e.scenes.reduce((a, s) => a + s.lines.length, 0)} 句</span>
              <span className="spacer" />
              <span className="pw-st">{shots.length ? `${shots.length} 镜 · ${shots.filter((s) => s.approved).length} 镜已确认` : '还没有镜头'}</span>
              {e.st?.ep_full_url && <span className="pw-st ok" title="已经导出过正式版（在 exports 文件夹）"><i className="codicon codicon-device-camera-video" /> 已导出</span>}
              <button className={`pw-gear ${isOpen(`dl:${e.id}`) ? 'on' : ''}`} title="已导出的视频：整集、各段、YouTube 无字幕版和字幕文件，点了下载或在线看"
                onClick={(ev) => (ev.stopPropagation(), toggle(`dl:${e.id}`))}><i className="codicon codicon-cloud-download" /></button>
              <HookChip e={e} g={S.config.generate} />
              <button className={`pw-gear ${isOpen(`cover:${e.id}`) ? 'on' : ''}`} title="封面设置：横屏、竖屏封面图（可上传），标题字和出图提示词"
                onClick={(ev) => (ev.stopPropagation(), toggle(`cover:${e.id}`))}><i className="codicon codicon-file-media" /></button>
              <span className="pw-acts">
                {act('导出分镜表为 CSV（每个镜头一行：画面内容、屏幕文字，留了“你的意见”一列）', 'layout', () => { location.href = `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e.id)}/storyboard.csv`; })}
                {act('导出脚本为 CSV（Excel / WPS 可直接打开）', 'table', () => { location.href = `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e.id)}/script.csv`; })}
                {act('导出正式版（1080p 重渲所有镜头再拼接，CPU 上要很久）', 'export', () => exportEp(p, e))}
                {act('导出 YouTube 版：不带中文字幕的视频 + 中、英文字幕文件（.srt）', 'globe', () => youtubeEp(p, e))}
                {act('让 AI 审一遍这一集的旁白（意见发在 AI 对话里，不会直接改）', 'comment-discussion', () => askReview(p, e))}
                {act('在这一集最后加一段', 'add', () => ops(e, [{op: 'add_segment'}], `${e.id} 加一段`))}
                {act('删除这一集（会弹出确认；Ctrl+Z 可撤销）', 'trash', () => deleteEp(S, e))}
              </span>
            </div>
            {isOpen(`cover:${e.id}`) && <CoverSettings p={p} e={e.id} />}
            {isOpen(`dl:${e.id}`) && <ExportList p={p} e={e} />}
            {isOpen(ek) && !e.segments.length && (
              <div className="pw-empty l2">
                这一集还没有分段。在 AI 对话里说「给 {e.id} 分段」，AI 会按系列主线写出每段的规划卡；
                或者 <a onClick={() => ops(e, [{op: 'add_segment'}], `${e.id} 加一段`)}>自己加一段</a>。
              </div>
            )}
            {isOpen(ek) && e.segments.map((g) => <SegmentNode key={g.id} {...{S, e, g, kmap, isOpen, toggle, sel, pickScene, pickLine, pickShot, chev, ops, act, playSeg, playScene}} />)}
          </div>
        );
      })}
      {isOpen('series') && <NewEpisodes S={S} />}
      </div>
      <div className="pw-legend dim">场的作用：{ROLES.map((r) => <span key={r} className={`pw-role r-${r}`}>{r}</span>)} · 文字点一下就能改 · 单击场 = 选中（预览停在这一场开头），点 ▶ 才播放 · Ctrl+Z 撤销 / Ctrl+Shift+Z 重做</div>
    </div>
  );
}

/** Delete an episode after a confirm that says what goes with it. Also lowers the planned episode count, so it doesn't come back as a "计划中" row. */
async function deleteEp(S: Series, e: any) {
  const nLines = e.scenes.reduce((a: number, s: any) => a + s.lines.length, 0);
  const nShots = (e.st?.shots ?? []).length;
  if (!(await confirmBox('删除这一集', `删除「${e.title}」（${e.id}）？\n会一起删掉它的 ${e.segments.length} 段、${nLines} 句旁白、${nShots} 个镜头。\n删错了可以按 Ctrl+Z 撤销，或在「版本」里找回。`, '删除', true))) return;
  try {
    const r = await api.del(`/api/projects/${S.id}/episodes/${e.id}`);
    pushUndo(r.undo, r.label);
    const left = S.episodes.length - 1;
    if ((Number(S.config.episodes) || 1) > left && left >= 1) await saveProject(S.id, null, {episodes: left}, '计划集数');
    toast(`已删除 ${e.id}`);
  } catch (err) {
    errToast(err);
  }
  reload();
}

/** Episodes the settings plan for but that don't exist yet, as dashed rows: click to create. */
function NewEpisodes({S}: {S: Series}) {
  const have = new Set(S.episodes.map((e) => e.id));
  const n = Math.max(Number(S.config.episodes) || 1, S.episodes.length);
  const missing = Array.from({length: n}, (_, i) => `ep${String(i + 1).padStart(2, '0')}`).filter((id) => !have.has(id));
  const next = `ep${String(n + 1).padStart(2, '0')}`;
  const create = async (id: string, extra: boolean) => {
    const v = await ask(`新建 ${id}`, [{name: 'title', label: '标题（以后可以改）'}], '创建');
    if (!v) return;
    const title = v.title;
    try {
      const r = await api.post(`/api/projects/${S.id}/episodes`, {id, title: title.trim() || id});
      pushUndo(r.undo, r.label);
      if (extra) await saveProject(S.id, null, {episodes: n + 1}, '计划集数');
      toast(`已新建 ${id}`);
    } catch (e) {
      errToast(e);
    }
    reload();
  };
  return (
    <>
      {missing.map((id) => (
        <div key={id} className="pw-row l1 pw-newep" onClick={() => create(id, false)} title="设置里计划了这一集，还没建：点击新建">
          <i className="codicon codicon-add pw-chev" /><b className="pw-lv">集</b><span className="pw-name dim">{id}</span><span className="dim">计划中 · 点击新建</span>
        </div>
      ))}
      <div className="pw-row l1 pw-newep more" onClick={() => create(next, true)} title={`在计划的 ${n} 集之外再加一集（计划集数会变成 ${n + 1}）`}>
        <i className="codicon codicon-add pw-chev" /><span className="dim">再加一集（{next}）</span>
      </div>
    </>
  );
}

/** The project's hook rule (设置 → 开头钩子), checked on this episode. */
function HookChip({e, g}: {e: Episode; g: any}) {
  const secs = Number(g?.hook_secs) || 0;
  const first = e.scenes[0];
  if (!secs || !first) return null;
  const bad: string[] = [];
  if (first.role !== '钩子') bad.push(`第一场的作用是「${first.role}」，不是「钩子」`);
  const voiced = e.total > 0 && first.lines.length > 0;
  if (voiced) {
    const q = first.lines.find((l) => l.opens.length && l.from <= secs * 30);
    if (!q) bad.push(`开头 ${secs} 秒内没有抛出问题（在句子上标「抛出」）`);
  }
  if (!bad.length && !voiced)
    return <span className="pw-st" title={`第一场是钩子；写了旁白、配好音后，再检查 ${secs} 秒内有没有抛出问题`}><i className="codicon codicon-clock" /> 钩子待查</span>;
  return bad.length
    ? <span className="pw-st warn" title={'开头钩子不达标：\n' + bad.join('\n')}><i className="codicon codicon-warning" /> 钩子</span>
    : <span className="pw-st ok" title={`开头钩子达标：第一场是钩子，${secs} 秒内抛出了问题`}><i className="codicon codicon-pass" /> 钩子</span>;
}

async function approveShot(e: Episode, sid: string, fp: string | null) {
  try {
    const r = await api.post(`/api/episodes/${e.doc.project}/${e.id}/shots/${sid}/approve`, {fp});
    pushUndo(r.undo, r.label);
  } catch (err) {
    errToast(err);
  }
  setTimeout(reload, 600);
}

async function exportEp(p: string, e: Episode) {
  const shots = e.st?.shots ?? [];
  const todo = shots.filter((s) => s.full !== 'fresh').length;
  const un = shots.filter((s) => !s.approved).length;
  if (!(await confirmBox('导出正式版', `导出「${e.title}」正式版：要用 1080p 重渲 ${todo} 个镜头再拼接，CPU 上可能要很久。` + (un ? `\n注意：还有 ${un} 个镜头没确认。` : '') + '\n现在开始？', '开始导出'))) return;
  try {
    await api.post(`/api/episodes/${p}/${e.id}/run`, {kind: 'export'});
    toast('已加入队列：导出正式版（进度在右下角状态栏和左边的任务队列）');
    window.dispatchEvent(new Event('wb-jobs'));
  } catch (err) {
    errToast(err);
  }
}

/** Everything already exported for an episode, newest first, with download / watch links. Refreshes when a job ends. */
function ExportList({p, e}: {p: string; e: Episode}) {
  const s = useStore();
  const base = `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e.id)}`;
  const [files, setFiles] = useState<Record<string, {url: string; time: string; mb: number}> | null>(null);
  const [subs, setSubs] = useState<{count: number} | null>(null);
  const ended = s.jobs.filter((j) => j.kind === 'export' && j.project === p && j.episode === e.id && j.state === 'done').length;
  useEffect(() => {
    api.get(`${base}/exports`).then((x) => setFiles(x.files)).catch(errToast);
    api.get(`${base}/subtitles`).then(setSubs).catch(() => setSubs(null));
  }, [base, ended]);
  const name = (f: string) => {
    const m = f.match(/^(ep|seg-(\w+))(-nosub)?\.mp4$/);
    if (!m) return f;
    const g = m[2] && e.segments.find((x) => x.id === m[2]);
    return `${m[2] ? `第 ${m[2]} 段${g ? `「${g.title}」` : ''}` : '整集'} · ${m[3] ? 'YouTube 无字幕版' : '正式版（带字幕）'}`;
  };
  const rows = files ? Object.entries(files).sort(([a], [b]) => (a.startsWith('ep') === b.startsWith('ep') ? a.localeCompare(b) : a.startsWith('ep') ? -1 : 1)) : [];
  return (
    <div className="pw-settings" onClick={(ev) => ev.stopPropagation()}>
      <div className="pw-set-sec">已导出的视频 <span className="dim">点名字在新标签页里播放，点 ↓ 下载；新导出完会自动出现在这里</span></div>
      {!files && <div className="dim">读取中…</div>}
      {files && !rows.length && <div className="dim">还没有导出过。整集用这一行的导出按钮，单独一段用段那一行的导出按钮。</div>}
      {rows.map(([f, x]) => (
        <div className="pw-set-row" key={f}>
          <span className="pw-fk"><a className="pw-dl-name" href={x.url} target="_blank" rel="noreferrer" title="在新标签页里播放">{name(f)}</a></span>
          <div className="pw-set-v" style={{display: 'flex', gap: 12, alignItems: 'center'}}>
            <span className="dim">{f} · {x.mb} MB · {x.time}</span>
            <a className="btn secondary" href={x.url} download={`${p}-${e.id}-${f}`}><i className="codicon codicon-cloud-download" /> 下载</a>
          </div>
        </div>
      ))}
      {subs && subs.count > 0 && (
        <div className="pw-set-row">
          <span className="pw-fk">字幕文件（YouTube CC）</span>
          <div className="pw-set-v" style={{display: 'flex', gap: 12}}>
            <a className="btn secondary" href={`${base}/subtitles.srt?lang=zh`}><i className="codicon codicon-cloud-download" /> 中文 .srt</a>
            <a className="btn secondary" href={`${base}/subtitles.srt?lang=en`}><i className="codicon codicon-cloud-download" /> 英文 .srt</a>
          </div>
        </div>
      )}
      {files?.["ep.mp4"] && <QcPanel p={p} e={e} base={base} />}
    </div>
  );
}

type QcRow = {level: 'ok' | 'warn' | 'fail'; rule: string; msg: string; shot?: string | null};
const QC_ICON = {fail: '❌', warn: '⚠️', ok: '✅'};

/** 成片质检 (studio/pipeline/qc.py): runs by itself after a whole-episode export; can be re-run here. */
function QcPanel({p, e, base}: {p: string; e: Episode; base: string}) {
  const s = useStore();
  const [qc, setQc] = useState<{results: QcRow[] | null; time?: string; stale?: boolean; style?: string | null} | null>(null);
  const [showOk, setShowOk] = useState(false);
  const mine = s.jobs.filter((j) => j.kind === 'qc' && j.project === p && j.episode === e.id);
  const ended = mine.filter((j) => j.state === 'done' || j.state === 'failed').length;
  const busy = mine.some((j) => j.state === 'queued' || j.state === 'running');
  useEffect(() => { api.get(`${base}/qc`).then(setQc).catch(() => setQc(null)); }, [base, ended]);
  const run = async () => {
    try {
      await api.post(`${base}/run`, {kind: 'qc'});
      toast('已加入队列：成片质检（看整集画面和声音，要几分钟）');
      window.dispatchEvent(new Event('wb-jobs'));
    } catch (err) { errToast(err); }
  };
  const rows = qc?.results ?? [];
  const n = {fail: rows.filter((r) => r.level === 'fail').length, warn: rows.filter((r) => r.level === 'warn').length, ok: rows.filter((r) => r.level === 'ok').length};
  const order = {fail: 0, warn: 1, ok: 2};
  const shown = rows.filter((r) => showOk || r.level !== 'ok').sort((a, b) => order[a.level] - order[b.level]);
  return (
    <>
      <div className="pw-set-sec">成片质检 <span className="dim">整集导出完会自动查一遍；只查技术上能查的（时长、响度、画面停滞、闪白、构图重复、缺字、白板一支笔……），好不好看仍要人看</span></div>
      <div className="pw-set-row">
        <span className="pw-fk">
          {!qc?.results ? <span className="dim">{busy ? '正在质检…' : '还没质检过'}</span>
            : <span><span className="err">不通过 {n.fail}</span> · <span className="warn">待看 {n.warn}</span> · <span className="okc">通过 {n.ok}</span></span>}
        </span>
        <div className="pw-set-v" style={{display: 'flex', gap: 12, alignItems: 'center'}}>
          {qc?.time && <span className="dim">{qc.time}{qc.style ? ` · 画风包 ${qc.style}` : ''}{qc.stale ? ' · 成片已更新，结果可能过时' : ''}</span>}
          {qc?.results && n.ok > 0 && <button className="btn secondary" onClick={() => setShowOk(!showOk)}>{showOk ? '只看问题' : '也看通过的'}</button>}
          <button className="btn secondary" disabled={busy} onClick={run}><i className="codicon codicon-checklist" /> {busy ? '质检中…' : qc?.results ? '重新质检' : '质检'}</button>
        </div>
      </div>
      {shown.map((r, i) => (
        <div className="pw-set-row" key={i}>
          <span className="pw-fk">{QC_ICON[r.level]} {r.rule}{r.shot ? <span className="dim"> · {r.shot}</span> : null}</span>
          <div className="pw-set-v">{r.msg}</div>
        </div>
      ))}
    </>
  );
}

/** Export one segment: only its shots are rendered, then cut into exports/<p>/<e>/seg-<id>[-nosub].mp4. */
async function exportSeg(p: string, e: Episode, g: Segment) {
  const base = `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e.id)}`;
  const lineSeg = new Map(e.scenes.flatMap((sc) => sc.lines.map((l) => [l.id, sc.seg] as [string, string])));
  const shots = (e.st?.shots ?? []).filter((s) => lineSeg.get(s.line) === g.id);
  const todo = shots.filter((s) => s.full !== 'fresh').length;
  let files: Record<string, {url: string; time: string; mb: number}> = {};
  try { files = (await api.get(`${base}/exports`)).files; } catch (err) { return errToast(err); }
  const a = files[`seg-${g.id}.mp4`], b = files[`seg-${g.id}-nosub.mp4`];
  const secs = Math.round((g.to - g.from) / 30);
  const v = await choose(`导出第 ${g.id} 段`, `「${g.title}」：${shots.length} 个镜头，约 ${Math.floor(secs / 60)} 分 ${secs % 60} 秒。\n` +
    `· 正式版（带中文字幕）：${todo ? `要渲染 ${todo} 个镜头` : '镜头都是最新的，只需拼接'}${a ? `；上次导出 ${a.time}（${a.mb} MB）` : ''}\n` +
    `· YouTube 版（不带字幕）：镜头要另外渲染一遍${b ? `；上次导出 ${b.time}（${b.mb} MB）` : ''}\n` +
    `只渲染这一段的镜头，CPU 上每段也要一段时间，进度在右下角状态栏和左边的任务队列。导出的文件在 exports 文件夹：seg-${g.id}.mp4 / seg-${g.id}-nosub.mp4。`,
    [{label: '关闭', value: '', kind: 'secondary'},
     ...(a ? [{label: '下载正式版', value: 'dl-a', kind: 'secondary' as const}] : []),
     ...(b ? [{label: '下载无字幕版', value: 'dl-b', kind: 'secondary' as const}] : []),
     {label: '导出无字幕版', value: 'nosub', kind: 'secondary'},
     {label: '导出正式版', value: 'full'}]);
  if (v === 'dl-a') location.href = a.url;
  else if (v === 'dl-b') location.href = b.url;
  else if (v === 'full' || v === 'nosub') {
    try {
      await api.post(`${base}/run`, {kind: 'export', seg: g.id, ...(v === 'nosub' ? {nosub: true} : {})});
      toast(`已加入队列：导出第 ${g.id} 段${v === 'nosub' ? '（YouTube 无字幕版）' : ''}，进度在右下角状态栏和左边的任务队列`);
      window.dispatchEvent(new Event('wb-jobs'));
    } catch (err) { errToast(err); }
  }
}

/** YouTube 版 (第一档): the video without burnt-in subtitles, plus .srt captions per language. */
async function youtubeEp(p: string, e: Episode) {
  const base = `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e.id)}`;
  let info: any;
  try { info = await api.get(`${base}/subtitles`); } catch (err) { return errToast(err); }
  const miss: string[] = info.missing?.en ?? [];
  const v = await choose('YouTube 版', `YouTube 上发一条视频，字幕用 CC：\n` +
    `· 中文字幕 .srt（${info.count} 条）\n· 英文字幕 .srt${miss.length ? `（还有 ${miss.length} 句没译：${miss.slice(0, 8).join('、')}${miss.length > 8 ? '…' : ''}，先补上再下载）` : '（齐了）'}\n` +
    `· 不带中文字幕的视频：${info.nosub_url ? '已经导出过（' + info.nosub_time + '），在 exports 文件夹 ep-nosub.mp4' : '还没导出'}。导出要把每个镜头再渲染一遍（对话气泡和大字提问保留），CPU 上要很久。`,
    [{label: '关闭', value: '', kind: 'secondary'}, {label: '下载中文字幕', value: 'zh', kind: 'secondary'},
     ...(miss.length ? [] : [{label: '下载英文字幕', value: 'en', kind: 'secondary' as const}]),
     ...(info.nosub_url ? [{label: '下载无字幕视频', value: 'dl', kind: 'secondary' as const}] : []),
     {label: info.nosub_url ? '重新导出无字幕视频' : '导出无字幕视频', value: 'export'}]);
  if (v === 'zh' || v === 'en') location.href = `${base}/subtitles.srt?lang=${v}`;
  else if (v === 'dl') location.href = info.nosub_url;
  else if (v === 'export') {
    try {
      await api.post(`${base}/run`, {kind: 'export', nosub: true});
      toast('已加入队列：导出 YouTube 版（无字幕），进度在右下角状态栏和左边的任务队列');
      window.dispatchEvent(new Event('wb-jobs'));
    } catch (err) { errToast(err); }
  }
}

async function askReview(p: string, e: Episode) {
  try {
    await api.post('/api/chat', {text: `审一遍 ${e.id}（${e.title}）的旁白：哪些句子观众听不懂、哪里节奏拖、哪些场没讲清要点、钩子和段尾悬念够不够。先列意见，别直接改。`,
      context: {project: p, episode: e.id}});
    toast('已发到 AI 对话，意见会出现在对话框里');
  } catch (err) {
    errToast(err);
  }
}

/** Shots under these scenes that need a person (missing / unconfirmed assets, backgrounds made outside the library…).
 *  Click the chip: a list of what and where, each with a button that goes straight to it. */
function TodoChip({e, scenes, pickShot}: {e: any; scenes: Scene[]; pickShot?: any}) {
  const [open, setOpen] = useState(false);
  const [lib, setLib] = useState<any[] | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{right: number; top: number}>({right: 0, top: 0});
  useEffect(() => {
    if (!open) return;
    api.get('/api/assets').then((d: any) => setLib(d.assets)).catch(errToast);
    const off = (ev: MouseEvent) => !ref.current?.contains(ev.target as Node) && !pop.current?.contains(ev.target as Node) && setOpen(false);
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const items = scenes.flatMap((sc) => sc.lines.flatMap((l: any) => (l.shots ?? []).flatMap((id: string) =>
    (e.st?.shots.find((x: any) => x.id === id)?.notes ?? []).map((n: string) => ({sc, id, note: n})))));
  const n = new Set(items.map((x) => x.id)).size;
  if (!n) return null;
  const assetOf = (note: string) => {
    const m = note.match(/^(?:资产未定稿|缺资产)：(.+)$/);
    if (!m || !lib) return null;
    const name = m[1].replace(/（[^（]*画风）$/, '');  // "缺资产：X（cinema 画风）" → X; names may contain （…） themselves
    return lib.find((a) => a.name === name || (a.aliases ?? []).includes(name)) ?? null;
  };
  const fix = (note: string) => (note.startsWith('资产未定稿') ? '去定稿' : note.startsWith('缺资产') ? '去资产库' : null);
  return (
    <span className="pw-todo" ref={ref} onClick={(ev) => ev.stopPropagation()}>
      <span className="pw-st stale-n" role="button" onClick={(ev) => {
        const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
        setAt({right: window.innerWidth - r.right, top: r.bottom + 4});
        setOpen(!open);
      }} title="点开看要处理什么">{n} 镜待处理 ▾</span>
      {open && ReactDOM.createPortal(
        <div className="pw-todo-pop" ref={pop} style={{right: at.right, top: at.top}} onClick={(ev) => ev.stopPropagation()}>
          <div className="dim" style={{marginBottom: 6}}>这些镜头有事要你处理（处理完标记自动消失）：</div>
          {items.map((x, k) => {
            const a = assetOf(x.note);
            return (
              <div key={k} className="pw-todo-row">
                <a onClick={() => (pickShot?.(e, x.sc, x.id), setOpen(false))} title="打开这个镜头">{x.id}</a>
                <span>{x.note}</span>
                {a && fix(x.note) && <button className="btn secondary pw-todo-btn" onClick={() => (openAsset(a.id, a.name), setOpen(false))}>{fix(x.note)}</button>}
                {x.note.startsWith('背景是单独生成的') && <span className="dim">把背景换成资产库里的场景（镜头里写 scene），可以让 AI 来改</span>}
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </span>
  );
}

function SegmentNode({S, e, g, kmap, isOpen, toggle, sel, pickScene, pickLine, pickShot, chev, ops, act, playSeg, playScene}: any) {
  const gk = `seg:${e.id}:${g.id}`;
  const nlines = g.scenes.reduce((a: number, s: Scene) => a + s.lines.length, 0);
  return (
    <div className="pw-n">
      <div className="pw-row l2" onClick={() => toggle(gk)}>
        {chev(gk)}<b className="pw-lv">段</b>
        <EText className="pw-name" value={g.title} onSave={(v: string) => ops(e, [{op: 'set', kind: 'segment', id: g.id, fields: {title: v}}], `段 ${g.id} 标题`)} />
        <span className="pw-goal">{g.goal}</span><span className="spacer" />
        {/* fixed-width columns on the right so every 段 row lines up */}
        <span className="pw-c pw-c-info">{g.scenes.length ? <span className="dim">{g.scenes.filter((s: Scene) => s.sid).length} 场{nlines ? ` · ${fmt(g.from)}–${fmt(g.to)}` : ' · 还没有旁白'}</span> : <span className="warn">还没有分场</span>}</span>
        <span className="pw-c pw-c-plan">{g.plan?.secs ? <SegTime g={g} /> : null}</span>
        <span className="pw-c pw-c-stale"><TodoChip e={e} scenes={g.scenes} pickShot={pickShot} /></span>
        <span className="pw-c pw-c-play">{nlines > 0 && playSeg && <button className="icon-btn pw-segplay" title="连播这一段：所有场接起来在上面预览（循环）" onClick={(ev) => (ev.stopPropagation(), playSeg(e, g.id))}><i className="codicon codicon-play-circle" /></button>}</span>
        <span className="pw-acts">
          {nlines > 0 && act('导出这一段的视频（正式版或 YouTube 无字幕版），也能下载已经导出的', 'export', () => exportSeg(S.id, e, g))}
          {act('在这一段最后加一场', 'add', () => ops(e, [{op: 'add_scene', seg: g.id}], `段 ${g.id} 加一场`))}
          {!g.scenes.length && act('删除这一段（只能删空的段）', 'trash', () => confirmBox('删除这一段', `删除「${g.title}」？（Ctrl+Z 可撤销）`, '删除', true).then((ok) => ok && ops(e, [{op: 'del_segment', id: g.id}], `删除段 ${g.id}`)))}
        </span>
      </div>
      {isOpen(gk) && <SegPlanCard e={e} g={g} kmap={kmap} isOpen={isOpen} toggle={toggle} ops={ops} />}
      {isOpen(gk) && !g.scenes.length && (
        <div className="pw-empty">
          这一段还没有分场。在 AI 对话里说「给 {e.id} 分场」，AI 会按上面的规划把这一段分成几场；
          或者 <a onClick={() => ops(e, [{op: 'add_scene', seg: g.id}], `段 ${g.id} 加一场`)}>自己加一场</a>。
        </div>
      )}
      {isOpen(gk) && g.scenes.map((sc: Scene, i: number) => <SceneNode key={sc.id} {...{e, g, sc, first: i === 0, kmap, isOpen, toggle, sel, pickScene, pickLine, pickShot, chev, ops, act, playScene}} />)}
    </div>
  );
}

function SceneNode({e, sc, first, kmap, isOpen, toggle, sel, pickScene, pickLine, pickShot, chev, ops, act, playScene}: any) {
  const sk = `sc:${sc.id}`;
  const cur = sel?.scene === sc.id;
  const setScene = (fields: any, what: string) => ops(e, [{op: 'set', kind: 'scene', id: sc.sid, fields}], `第 ${sc.no} 场 ${what}`);
  return (
    <div className={`pw-scene ${cur ? 'cur' : ''} ${isOpen(sk) ? 'open' : ''} ${sc.sid ? '' : 'nosc'}`}>
      <div className="pw-scene-h" onClick={() => pickScene(e, sc)}>
        {chev(sk)}<b className="pw-lv">场</b>
        {sc.sid ? (
          <>
            <span className="pw-sno">第 {sc.no} 场</span>
            <ESelect className={`pw-role r-${sc.role}`} value={sc.role} options={ROLES} onSave={(v) => setScene({role: v}, '作用')} />
            <EText className="pw-point-t" value={sc.point} multiline placeholder="这一场要让观众明白什么？" onSave={(v) => setScene({point: v}, '要点')} />
          </>
        ) : (
          <>
            <span className="pw-sno warn">未分场</span>
            <span className="pw-point-t dim">这几句还没归到哪一场</span>
          </>
        )}
        <span className="spacer" />
        <span className="pw-c pw-c-lines dim nowrap">{sc.lines.length} 句 · {fmt(sc.to - sc.from)}</span>
        <span className="pw-c pw-c-stale"><TodoChip e={e} scenes={[sc]} pickShot={pickShot} /></span>
        <span className="pw-c pw-c-play">{sc.lines.length > 0 && playScene && <button className="icon-btn pw-segplay" title="播放这一场（在上面预览，循环）" onClick={(ev) => (ev.stopPropagation(), playScene(e, sc))}><i className="codicon codicon-play-circle" /></button>}</span>
        <span className="pw-acts">
          {!sc.sid && act('把这几句设为一场', 'symbol-namespace', () => ops(e, [{op: 'split_scene', at: sc.lines[0].id}], '设为一场'))}
          {sc.sid && !sc.lines.length && act('删除这一场', 'trash', () => ops(e, [{op: 'del_scene', id: sc.sid}], `删除第 ${sc.no} 场`))}
          {sc.sid && !first && sc.lines.length > 0 && act('并入上一场', 'fold-up', () => ops(e, [{op: 'merge_scene', id: sc.sid}], `第 ${sc.no} 场并入上一场`))}
        </span>
      </div>
      {isOpen(sk) && (
        <div className="pw-scene-b">
          {sc.sid && (
            <>
              <div className="pw-field"><span className="pw-fk"><i className="codicon codicon-eye" /> 画面意思</span>
                <EText value={sc.visual} multiline placeholder="关掉声音时，画面在讲什么？" onSave={(v) => setScene({visual: v}, '画面意思')} /></div>
              <div className="pw-field"><span className="pw-fk">年代</span>
                <EText value={sc.year === null || sc.year === undefined ? '' : String(sc.year)} placeholder="如 -1046（历史时间视图用）" onSave={(v) => setScene({year: v.trim()}, '年代')} />
                <span className="pw-fk" style={{marginLeft: 16}}>资产</span>
                <EText value={list(sc.assets)} placeholder="用顿号分开：周公、利簋" onSave={(v) => setScene({assets: v}, '资产')} />
              </div>
            </>
          )}
          {sc.refs.length > 0 && <div className="pw-kline"><span className="dim">知识点（各句的合计）</span><Refs refs={sc.refs} kmap={kmap} /></div>}
          {!sc.lines.length && (
            <div className="pw-empty in">
              这一场还没有旁白。在 AI 对话里说「写 {e.id} 旁白」，AI 按每场的要点写句子；
              或者 <a onClick={() => ops(e, [{op: 'add_line', seg: sc.seg, scene: sc.sid, text: '（新的一句）'}], `第 ${sc.no} 场写第一句`)}>自己写第一句</a>。
            </div>
          )}
          <BoardTable {...{e, sc, kmap, isOpen, sel, pickLine, pickShot, ops, act}} />
        </div>
      )}
    </div>
  );
}

function LineRow({e, sc, l, i, kmap, isOpen, sel, pickLine, pickShot, ops, act, board}: any) {
  const set = (fields: any, what: string) => ops(e, [{op: 'set', kind: 'line', id: l.id, fields}], `句 ${l.id} ${what}`);
  return (
    <tr className={sel?.line === l.id ? 'cur' : ''} data-k={`line:${e.id}:${l.id}`} onClick={() => pickLine(e, sc, l.id)}>
      <td className="pw-t"><b className="pw-lv">句</b> {fmt(l.from)}<div className="dim">{l.id}</div></td>
      <td className="pw-say">
        {l.who && <span title="这句不是旁白念的：用这个角色的音色" style={{display: 'inline-block', fontSize: 12, fontWeight: 700, color: '#141820', background: l.who === '观众' ? '#8fd3ff' : '#ffd98a', borderRadius: 4, padding: '0 6px', marginRight: 6}}>{l.who}</span>}
        {l.speak ? <EText value={l.text} multiline render={hl} onSave={(v) => set({text: v}, '旁白')} title="点击修改旁白（会重新配音）；【】括起来的词在字幕里高亮" /> : <span className="dim">（无旁白，停顿）</span>}
        {l.speak && e.hasEn && (
          <div className={`pw-en ${l.en ? '' : 'missing'}`} onClick={(ev) => ev.stopPropagation()}>
            <span className="pw-en-k">EN</span>
            <EText value={l.en ?? ''} multiline placeholder="还没有英文译文，点这里写" onSave={(v) => set({en: v}, '英文译文')} title="英文字幕（YouTube 的 CC 字幕用它；不影响中文配音和画面）" />
          </div>
        )}
        <div className="pw-line-meta">
          <span className="dim">编号</span>
          <EText className="pw-refs-e" value={list(l.refs)} placeholder="—" onSave={(v) => set({refs: v}, '编号')}
            render={() => <Refs refs={l.refs} kmap={kmap} />} title="点击修改，用顿号分开：上07、A3" />
          <span className="dim">年份</span>
          <EText value={l.year === undefined ? '' : String(l.year)} placeholder="—" onSave={(v) => set({year: v.trim()}, '年份')} render={(v) => yearLabel(+v)} />
        </div>
        <span className="pw-acts line">
          {act('上移', 'arrow-up', () => ops(e, [{op: 'move_line', id: l.id, dir: -1}], `上移句 ${l.id}`))}
          {act('下移', 'arrow-down', () => ops(e, [{op: 'move_line', id: l.id, dir: 1}], `下移句 ${l.id}`))}
          {act('在下面加一句', 'add', () => ops(e, [{op: 'add_line', after: l.id, text: '（新的一句）'}], `在 ${l.id} 后加一句`))}
          {i > 0 && act('从这一句开始分出新的一场', 'split-vertical', () => ops(e, [{op: 'split_scene', at: l.id}], `从 ${l.id} 分场`))}
          {act('删除这一句', 'trash', () => confirmBox('删除这一句', `删除句 ${l.id}？（Ctrl+Z 可撤销）`, '删除', true).then((ok) => ok && ops(e, [{op: 'del_line', id: l.id}], `删除句 ${l.id}`)))}
        </span>
      </td>
      <td className="pw-see">
        {l.opens.map((q: string) => <div key={q} className="pw-q"><i className="codicon codicon-question" /> 抛出：{e.questions[q] ?? q}</div>)}
        {l.closes.map((q: string) => <div key={q} className="pw-q ok"><i className="codicon codicon-pass" /> 解开：{e.questions[q] ?? q}</div>)}
        <div className="pw-quote-e">
          <EText className="pw-quote" value={l.quote?.[0] ?? ''} placeholder="+ 画面原文" onSave={(v) => set({quote: v.replace(/^[「“"]|[」”"]$/g, ''), ...(v ? {} : {quote_src: ''})}, '原文')}
            render={(v) => <>「{v}」</>} title="念这句时显示在画面上的古书、铭文原话" />
          {l.quote && <EText className="pw-quote-src" value={l.quote[1] ?? ''} placeholder="出处" onSave={(v) => set({quote_src: v}, '原文出处')} />}
        </div>
        <div className="pw-shotchips">
          {l.shots.map((id: string) => {
            const ss = e.st?.shots.find((x: any) => x.id === id);
            return isOpen(`shots:${sc.id}`) ? (
              <div key={id} className="pw-thumb" onClick={(ev) => (ev.stopPropagation(), pickShot(e, sc, id))} title="点击：在画布里编辑这个镜头">
                <div className="pw-thumb-img">{ss?.template}</div>
                <span><i className={`dot ${ss && !ss.notes?.length ? 'ok' : 'stale'}`} title={ss?.notes?.join('；') || '没有要处理的问题'} />{id} · {ss ? fmt(ss.dur) : ''}</span>
                {ss && (ss.approved
                  ? <button className="pw-shot-ok on" title={`${ss.approved_by ?? ''} 已确认；点击取消确认`} onClick={(ev) => (ev.stopPropagation(), approveShot(e, id, null))}><i className="codicon codicon-check" /> 已确认</button>
                  : <button className="pw-shot-ok" title="在预览里看过，没问题" onClick={(ev) => (ev.stopPropagation(), approveShot(e, id, ss.fp))}>确认这一镜</button>)}
              </div>
            ) : (
              <span key={id} className="pw-shotchip" onClick={(ev) => (ev.stopPropagation(), pickShot(e, sc, id))}><i className="codicon codicon-device-camera" /> {id}</span>
            );
          })}
          {!l.shots.length && !board?.carried && <span className="pw-noshot">缺镜头</span>}
        </div>
      </td>
      {board?.cell}
    </tr>
  );
}

function DocRow({k, title, sub, md, isOpen, toggle, onSave}: {k: string; title: string; sub: string; md: string; isOpen: (k: string) => boolean;
  toggle: (k: string) => void; onSave: (v: string) => any}) {
  // (kept outside the component: switching the layout remounts the tree, the open window and its draft must survive)
  const [max, setMaxS] = useState(() => docMax.k === k);
  const setMax = (on: boolean) => ((docMax.k = on ? k : null), on || (docMax.draft = null), setMaxS(on));
  return (
    <>
      <div className="pw-row l1 doc" data-k={k} onClick={() => toggle(k)}>
        <i className={`codicon codicon-chevron-${isOpen(k) ? 'down' : 'right'} pw-chev`} /><i className="codicon codicon-note" />
        <span className="pw-name">{title}</span><span className="pw-goal">{sub}</span>
        <span className="spacer" />
        <button className="icon-btn pw-max" title={`最大化：撑满浏览器查看和修改「${title}」`} onClick={(e) => (e.stopPropagation(), setMax(true))}><i className="codicon codicon-screen-full" /></button>
      </div>
      {isOpen(k) && <div className="pw-doc"><EText value={md} multiline onSave={onSave} render={(v) => <MarkdownView text={v} />} title="点击修改（Markdown）" placeholder="还没有内容" /></div>}
      {max && <DocMax title={title} md={md} onSave={onSave} onClose={() => setMax(false)} />}
    </>
  );
}

const docMax: {k: string | null; draft: string | null} = {k: null, draft: null};

/** A document filling the browser: Markdown on the left, how it reads on the right. Ctrl+S saves; Esc closes. */
function DocMax({title, md, onSave, onClose}: {title: string; md: string; onSave: (v: string) => any; onClose: () => void}) {
  const [v, setVS] = useState(docMax.draft ?? md);
  const setV = (x: string) => ((docMax.draft = x), setVS(x));
  const [mode, setMode] = useState<'split' | 'edit' | 'read'>(() => (localStorage.getItem('docmax-mode') as any) || 'split');
  const [busy, setBusy] = useState(false);
  const dirty = v !== md;
  useEffect(() => void (!dirty && setV(md)), [md]);
  useEffect(() => localStorage.setItem('docmax-mode', mode), [mode]);
  const save = async () => {
    if (!dirty || busy) return;
    setBusy(true);
    try {
      await onSave(v);
      docMax.draft = null;
    } finally {
      setBusy(false);
    }
  };
  const close = async () => {
    if (dirty && !(await confirmBox('还原', '有没保存的修改，确定关闭？（点「取消」回去保存）', '关闭，不保存', true))) return;
    onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), closeRef.current());
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  return ReactDOM.createPortal(
    <div className="docmax" onClick={(e) => e.stopPropagation()}>
      <div className="docmax-bar">
        <i className="codicon codicon-note" /><b>{title}</b>
        {dirty ? <span className="badge warn">未保存</span> : <span className="dim">已保存</span>}
        <span className="spacer" />
        <span className="seg-btns">
          <button className={mode === 'edit' ? 'on' : ''} onClick={() => setMode('edit')} title="只看原文（Markdown）"><i className="codicon codicon-edit" /></button>
          <button className={mode === 'split' ? 'on' : ''} onClick={() => setMode('split')} title="左边改，右边看效果"><i className="codicon codicon-split-horizontal" /></button>
          <button className={mode === 'read' ? 'on' : ''} onClick={() => setMode('read')} title="只看排版后的效果"><i className="codicon codicon-open-preview" /></button>
        </span>
        <button className="btn" disabled={!dirty || busy} onClick={save} title="保存（Ctrl+S）；保存后能在工作台里撤销"><i className="codicon codicon-save" />保存</button>
        <button className="icon-btn" title="还原（Esc）" onClick={close}><i className="codicon codicon-screen-normal" /></button>
      </div>
      <div className={`docmax-body ${mode}`}>
        {mode !== 'read' && <div className="docmax-src"><CodeEditor value={v} language="markdown" onChange={setV} onSave={save} prose /></div>}
        {mode !== 'edit' && <div className="docmax-view"><MarkdownView text={v} /></div>}
      </div>
    </div>,
    document.body,
  );
}

function SegTime({g}: {g: Segment}) {
  const plan = g.plan!.secs, real = (g.to - g.from) / 30;
  const has = g.scenes.some((s) => s.lines.length);
  const off = has ? (real - plan) / plan : 0;
  return <span className={Math.abs(off) > 0.25 ? 'warn' : 'dim'} title="规划时长 → 实测">规划 {fmt(plan * 30)}{has ? ` → ${fmt(real * 30)}` : ''}</span>;
}

function SegPlanCard({e, g, kmap, isOpen, toggle, ops}: {e: Episode; g: Segment; kmap: Record<string, KItem>; isOpen: (k: string) => boolean; toggle: (k: string) => void; ops: any}) {
  const k = `plan:${e.id}:${g.id}`;
  const told = new Set(g.scenes.flatMap((s) => s.refs));
  const open = !isOpen(k);
  const ids = g.plan?.ids ?? [];
  const done = ids.filter((i) => told.has(i)).length;
  const [max, setMaxS] = useState(() => docMax.k === k);
  const setMax = (on: boolean) => ((docMax.k = on ? k : null), setMaxS(on));
  const status = ids.length > 0 && <span className={done === ids.length ? 'pw-st ok' : 'warn'}>编号 {done}/{ids.length} 已写进旁白</span>;
  return (
    <div className="pw-plan">
      <div className="pw-plan-h" onClick={() => toggle(k)}>
        <i className={`codicon codicon-chevron-${open ? 'down' : 'right'} pw-chev`} /><i className="codicon codicon-note" />
        <b>这一段的规划</b><span className="dim">（故事脚本）</span><span className="spacer" />
        {status}
        <button className="icon-btn pw-max" title="最大化：撑满浏览器查看和修改这一段的规划" onClick={(ev) => (ev.stopPropagation(), setMax(true))}><i className="codicon codicon-screen-full" /></button>
      </div>
      {open && <PlanBody e={e} g={g} kmap={kmap} ops={ops} told={told} />}
      {max && (
        <MaxPane title={`${g.title || '段 ' + g.id} · 这一段的规划`} extra={status} onClose={() => setMax(false)}>
          <div className="docmax-plan"><PlanBody e={e} g={g} kmap={kmap} ops={ops} told={told} /></div>
        </MaxPane>
      )}
    </div>
  );
}

function PlanBody({e, g, kmap, ops, told}: {e: Episode; g: Segment; kmap: Record<string, KItem>; ops: any; told: Set<string>}) {
  const raw = g.plan?.raw ?? {};
  const ids = g.plan?.ids ?? [];
  const setPlan = (fields: any, what: string) => ops(e, [{op: 'set', kind: 'plan', id: g.id, fields}], `段 ${g.id} ${what}`);
  return (
    <div className="pw-plan-b">
      {PLAN_FIELDS.map(([key, name, multi]) => (
        <div key={key} className={`pw-pf f-${name}`}><span className="pw-pf-k">{name}</span>
          <div className="pw-pf-v">
            <EText value={raw[key] ?? ''} multiline={multi} placeholder="（点击填写）" onSave={(v) => setPlan({[key]: v}, name)}
              render={key === 'ids' ? () => (
                <span className="pw-refs">{ids.map((i) => <span key={i} className={`pw-ref ${kmap[i] ? KIND_CLS[kmap[i].kind] : 'k-miss'} ${told.has(i) ? 'told' : 'untold'}`}
                  title={`${i} · ${kmap[i]?.title ?? ''}\n${told.has(i) ? '旁白里已经讲到' : '旁白里还没讲到'}`}>{told.has(i) ? '✓ ' : ''}{i}</span>)}</span>
              ) : multi ? (v) => <MarkdownView text={v} /> : undefined} />
          </div>
        </div>
      ))}
      <div className="pw-pf"><span className="pw-pf-k">规划时长</span>
        <div className="pw-pf-v"><EText value={raw.secs ? String(raw.secs) : ''} placeholder="秒" onSave={(v) => setPlan({secs: v.trim()}, '规划时长')} render={(v) => `${v} 秒`} /></div>
      </div>
    </div>
  );
}

/** The frame of a maximized view: fills the browser, Esc or the button restores. */
function MaxPane({title, extra, onClose, children}: {title: string; extra?: React.ReactNode; onClose: () => void; children: React.ReactNode}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const k = (ev: KeyboardEvent) => ev.key === 'Escape' && (ev.preventDefault(), closeRef.current());
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  return ReactDOM.createPortal(
    <div className="docmax pw" onClick={(ev) => ev.stopPropagation()}>
      <div className="docmax-bar">
        <i className="codicon codicon-note" /><b>{title}</b>
        <span className="spacer" />
        {extra}
        <span className="dim" style={{fontSize: 11.5}}>点文字直接改，改完自动保存（Ctrl+Z 可撤销）</span>
        <button className="icon-btn" title="还原（Esc）" onClick={() => closeRef.current()}><i className="codicon codicon-screen-normal" /></button>
      </div>
      <div className="docmax-scroll">{children}</div>
    </div>,
    document.body,
  );
}


// ---------------- 分镜 column: a box per shot, spanning the lines it covers, never across a scene ----------------

const TEMPLATE_CN: Record<string, string> = {geo: '地图', chat: '群聊', timeline: '时间轴', zongfa: '宗法树', set: '人物戏', counter: '计数', slips: '竹简', box: '铜匣',
  hall3d: '3D·宗庙', weishui3d: '3D·渭水', mengjin3d: '3D·孟津', ligui3d: '3D·利簋', shapan3d: '3D·沙盘', lutai3d: '3D·鹿台', shouyang3d: '3D·首阳山',
  battle3d: '3D·两军对阵', jinteng3d: '3D·金縢', luoyi3d: '3D·洛邑', palace3d: '3D·王都夜', well3d: '3D·竹简之井', liyue3d: '3D·礼乐', fenghuo3d: '3D·烽火台', plan: '待做'};

/** Width / open state of the 分镜 column, shared by every scene and remembered in this browser. */
const BKEY = 'pw-board-col';
function useBoardCol(): [{open: boolean; w: number}, (v: {open: boolean; w: number}) => void] {
  const read = () => {
    try { return {open: true, w: 420, ...JSON.parse(localStorage.getItem(BKEY) || '{}')}; } catch { return {open: true, w: 420}; }
  };
  const [v, setV] = useState(read);
  useEffect(() => {
    const f = () => setV(read());
    window.addEventListener('pw-board-col', f);
    return () => window.removeEventListener('pw-board-col', f);
  }, []);
  const set = (nv: {open: boolean; w: number}) => {
    localStorage.setItem(BKEY, JSON.stringify(nv));
    window.dispatchEvent(new Event('pw-board-col'));
  };
  return [v, set];
}

function BoardTable({e, sc, kmap, isOpen, sel, pickLine, pickShot, ops, act}: any) {
  const [col, setCol] = useBoardCol();
  // spans: a line with shots starts a span; following lines without shots join it; lines before the scene's first shot form a 「缺分镜」 span
  const spans: {start: number; n: number; shots: string[]}[] = [];
  sc.lines.forEach((l: any, i: number) => {
    if (l.shots.length || !spans.length) spans.push({start: i, n: 1, shots: l.shots});
    else spans[spans.length - 1].n++;
  });
  const startOf = new Map(spans.map((sp) => [sp.start, sp]));
  const drag = (ev: React.PointerEvent) => {
    ev.preventDefault(); ev.stopPropagation();
    const x0 = ev.clientX, w0 = col.w;
    const move = (m: PointerEvent) => setCol({open: true, w: Math.max(240, Math.min(900, w0 - (m.clientX - x0)))});
    const up = () => (window.removeEventListener('pointermove', move), window.removeEventListener('pointerup', up));
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  return (
    <table className="pw-lines">
      <colgroup><col className="pw-col-t" /><col /><col className="pw-col-see" /><col style={{width: col.open ? col.w : 22}} /></colgroup>
      <tbody>
        {sc.lines.map((l: any, i: number) => {
          const sp = startOf.get(i);
          const carried = !l.shots.length && spans.some((x) => x.shots.length && i > x.start && i < x.start + x.n);
          const cell = sp ? (
            <td className={`pw-board ${col.open ? '' : 'closed'}`} rowSpan={sp.n} onClick={(ev) => ev.stopPropagation()}>
              {col.open ? (
                <>
                  <div className="pw-board-grip" onPointerDown={drag} title="左右拖动，调整分镜栏宽度" />
                  <button className="icon-btn pw-board-fold" title="把分镜栏收到右边" onClick={() => setCol({...col, open: false})}><i className="codicon codicon-chevron-right" /></button>
                  {sp.shots.length ? sp.shots.map((id) => <BoardBox key={id} {...{e, sc, id, pickShot}} lines={sc.lines.slice(sp.start, sp.start + sp.n)} />)
                    : <div className="pw-bbox gap"><b>缺分镜</b><div className="dim">这 {sp.n} 句还没有镜头</div></div>}
                </>
              ) : (
                <div className="pw-board-strip" title="展开分镜栏" onClick={() => setCol({...col, open: true})}>
                  {sp.shots.length ? sp.shots.map((id) => <i key={id} className={`dot ${boardDot(e, id)}`} />) : <i className="dot missing" />}
                </div>
              )}
            </td>
          ) : null;
          return <LineRow key={l.id} {...{e, sc, l, i, kmap, isOpen, sel, pickLine, pickShot, ops, act}} board={{cell, carried}} />;
        })}
      </tbody>
    </table>
  );
}

const boardOf = (e: any, id: string) => e.st?.shots.find((x: any) => x.id === id);
function boardDot(e: any, id: string) {
  const b = boardOf(e, id)?.board ?? {};
  return b.comment_state === '待处理' ? 'stale' : b.agreed ? 'ok' : '';
}

function BoardBox({e, sc, id, pickShot, lines}: any) {
  const ss = boardOf(e, id);
  // 同意 / 意见 show at once: the episode reload behind it is a big download (~600 KB) and takes seconds,
  // and a second click on the old state would undo the first. The server's board wins once it has changed.
  const [opt, setOpt] = useState<any>(null);
  const srvKey = JSON.stringify(ss?.board ?? {});
  useEffect(() => setOpt(null), [srvKey]);
  const b = opt ?? ss?.board ?? {};
  const tpl = TEMPLATE_CN[ss?.template] ?? ss?.template ?? '';
  const picture = b.picture || ss?.note || '';
  const post = (body: any) => {
    const next = {...b, ...body};
    if ('comment' in body) Object.assign(next, {comment_state: body.comment ? '待处理' : '', ...(body.comment ? {agreed: false} : {})});
    setOpt(next);
    return api.post(`/api/episodes/${e.doc.project}/${e.id}/shots/${id}/board`, body)
      .then((r: any) => { if (r?.board) setOpt(r.board); setTimeout(reload, 800); })
      .catch((err: any) => { setOpt(null); errToast(err); });
  };
  const comment = async () => {
    const v = await ask(`对镜头 ${id} 的意见`, [{name: 'c', label: '准备怎么改？（会发到 AI 对话里，改完标成已处理）', value: b.comment ?? '', multiline: true}], '发送');
    if (v) post({comment: v.c});
  };
  const row = (k: string, v?: string) => (v ? <div className="pw-brow"><span className="pw-bk">{k}</span><span>{v}</span></div> : null);
  return (
    <div className={`pw-bbox ${b.agreed ? 'agreed' : ''}`} onClick={() => pickShot(e, sc, id)} title="点击：预览跳到这个镜头">
      <div className="pw-bhead">
        <b>{id}</b><span className="dim">{tpl}</span>
        {(b.size || b.move) && <span className="dim">· {[b.size, b.move].filter(Boolean).join(' · ')}</span>}
        <span className="spacer" />
        {b.status && <span className={`pw-bstat s-${b.status}`}>{b.status}</span>}
        {ss && <span className="dim">{fmt(ss.dur)}</span>}
      </div>
      {row('画面', picture)}
      {row('动作', b.action)}
      {row('屏幕', b.screen)}
      {row('声音', [b.sound, ss?.spec?.transition && ss.spec.transition !== 'cut' ? `转场 ${ss.spec.transition}` : ''].filter(Boolean).join(' · '))}
      {row('素材', b.asset)}
      {!picture && <div className="dim">（还没写分镜）</div>}
      {b.comment && <div className={`pw-bcomment ${b.comment_state === '已处理' ? 'done' : ''}`}><i className="codicon codicon-comment" /> {b.comment}<span className="dim"> · {b.comment_state || '待处理'}</span></div>}
      <div className="pw-bacts" onClick={(ev) => ev.stopPropagation()}>
        <button className={`pw-shot-ok ${b.agreed ? 'on' : ''}`} onClick={() => post({agreed: !b.agreed})} title={b.agreed ? `${b.agreed_by ?? ''} 已同意；点击取消` : '这个分镜可以，照此做'}>
          <i className="codicon codicon-check" /> {b.agreed ? '已同意' : '同意'}</button>
        <button className="pw-shot-ok" onClick={comment}><i className="codicon codicon-edit" /> {b.comment ? '改意见' : '写意见'}</button>
        <span className="dim">{lines.length > 1 ? `${lines[0].id}–${lines[lines.length - 1].id}` : lines[0]?.id}</span>
      </div>
    </div>
  );
}
