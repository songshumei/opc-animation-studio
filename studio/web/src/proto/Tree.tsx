// The workbench tree in narration order, editable at every level: 系列 → 集 → 段 → 场 → 句 (→ 镜头 opens the canvas).
import React, {useContext, useEffect, useLayoutEffect, useRef, useState} from 'react';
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
import {Episode, fmt, KItem, Scene, Segment, Series, yearLabel, GenreField, BLOCKS} from './model';
import {px} from '../scale';
import {LANG, tx} from '../i18n';
import {EffectsPicker, loadEffects, trKind} from './Effects';
import {BlockBox} from './BlockBox';
import {shotNo, lineNo} from './shotno';

type Sel = {ep: string; scene?: string; line?: string; shot?: string} | null;
export const KIND_CLS = {event: 'k-ev', myth: 'k-my', chain: 'k-ch'};
/** true while the workbench's properties column is open beside the tree: the tree is narrow and the shot's board card
 *  is shown there, so the board column beside the lines folds away */
export const NarrowTree = React.createContext(false);
export const hl = (t: string) => t.split(/(【[^】]+】)/).map((x, i) => (x.startsWith('【') ? <span key={i} className="pw-hl">{x.slice(1, -1)}</span> : x));
export const list = (v: string[] | undefined) => (v ?? []).join(tx('、'));

export function Refs({refs, kmap}: {refs: string[]; kmap: Record<string, KItem>}) {
  return (
    <span className="pw-refs">
      {refs.map((r) => {
        const k = kmap[r];
        return <span key={r} className={`pw-ref ${k ? KIND_CLS[k.kind] : 'k-miss'}`} title={k ? `${r} · ${k.title}\n${k.group}\n${Object.entries(k.fields).map(([a, b]) => tx('{0}：{1}', a, b)).join('\n')}` : tx('知识地图里没有 {0}', r)}>{r}</span>;
      })}
    </span>
  );
}

/** 待审：分镜还没点「同意」的镜头。 */
export const unagreed = (s: any) => !s.board?.agreed;

type RevList = {e: Episode; scenes?: Scene[]}[];
/** 这一层下面的镜头（每集一组）。 */
const scoped = (list: RevList) => list.map(({e, scenes}) => {
  const ids = scenes ? new Set(scenes.flatMap((sc) => sc.lines.flatMap((l: any) => l.shots ?? []))) : null;
  return {e, shots: (e.st?.shots ?? []).filter((s) => !ids || ids.has(s.id))};
});

/** 高层级的「全部同意 / 全部不同意」：把下面所有镜头的分镜一起改，每集一次提交，Ctrl+Z 撤销。 */
async function reviewAll(list: RevList, on: boolean) {
  const pick = scoped(list).map(({e, shots}) => ({e, shots: shots.filter((s) => (on ? unagreed(s) : !unagreed(s)))})).filter((x) => x.shots.length);
  const n = pick.reduce((a, x) => a + x.shots.length, 0);
  if (!n) return;
  try {
    for (const {e, shots} of pick) {
      const r = await api.post(`/api/episodes/${e.doc.project}/${e.id}/board_many`, {shots: shots.map((s) => s.id), agreed: on});
      pushUndo(r.undo, r.label);
    }
    toast(on ? tx('已同意 {0} 个分镜（Ctrl+Z 撤销）', n) : tx('{0} 个分镜已改回待审（Ctrl+Z 撤销）', n));
  } catch (err) {
    errToast(err);
  }
  setTimeout(reload, 600);
}

/** 高层级的「全部审核 / 全部取消审核」：把下面所有镜头的「确认这一镜」一起改，每集一次提交。 */
async function approveAll(list: RevList, on: boolean) {
  const pick = scoped(list).map(({e, shots}) => ({e, shots: shots.filter((s) => (on ? !s.approved && s.fp : s.approved || s.approved_stale))})).filter((x) => x.shots.length);
  const n = pick.reduce((a, x) => a + x.shots.length, 0);
  if (!n) return;
  try {
    for (const {e, shots} of pick) {
      const r = await api.post(`/api/episodes/${e.doc.project}/${e.id}/approve_many`, {shots: shots.map((s) => ({id: s.id, fp: s.fp})), on});
      pushUndo(r.undo, r.label);
    }
    toast(on ? tx('已审核 {0} 个镜头（Ctrl+Z 撤销）', n) : tx('{0} 个镜头已取消审核（Ctrl+Z 撤销）', n));
  } catch (err) {
    errToast(err);
  }
  setTimeout(reload, 600);
}

/** 高层级的审核标记：橙色「待审 N」（big：「还有 N 镜待审」），全同意了是绿色「已审」。
 *  点它弹出小菜单：全部同意 / 全部不同意。下面没有镜头就不显示。 */
function ReviewPill({where, list, big}: {where: string; list: RevList; big?: boolean}) {
  const [at, setAt] = useState<DOMRect | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{left: number; top: number} | null>(null);
  // 界面大小（body 的 CSS zoom）不是 100% 时，按钮的屏幕坐标和菜单的 left/top 单位不一样：先放上去，量出实际位置，再挪到按钮左下角
  useLayoutEffect(() => {
    const m = menu.current;
    if (!at || !m) return;
    const r = m.getBoundingClientRect();
    const k = r.width / (m.offsetWidth || r.width) || 1;           // 屏幕像素 / 菜单自己的像素
    const cur = pos ?? {left: at.left, top: at.bottom};
    const wantL = Math.max(8, Math.min(at.left, window.innerWidth - r.width - 8));
    const flip = at.bottom + 4 + r.height > window.innerHeight - 8; // 下面放不下就放到按钮上面
    const wantT = flip ? at.top - 4 - r.height : at.bottom + 4;
    const next = {left: cur.left + (wantL - r.left) / k, top: cur.top + (wantT - r.top) / k};
    if (Math.abs(next.left - cur.left) > 0.5 || Math.abs(next.top - cur.top) > 0.5) setPos(next);
  }, [at, pos]);
  useEffect(() => {
    if (!at) return;
    const close = (ev: Event) => { if (!(ev.target instanceof Node && menu.current?.contains(ev.target))) setAt(null); };
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && setAt(null);
    document.addEventListener('mousedown', close, true);
    document.addEventListener('scroll', close, true);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', close, true); document.removeEventListener('scroll', close, true); document.removeEventListener('keydown', key); };
  }, [at]);
  const all = scoped(list).flatMap((x) => x.shots);
  if (!all.length) return null;
  const pend = all.filter(unagreed).length;
  const done = all.length - pend;
  const label = pend ? (big ? tx('还有 {0} 镜待审', pend) : tx('待审 {0}', pend)) : big ? tx('全部已审') : tx('已审');
  const go = (on: boolean) => { setAt(null); reviewAll(list, on); };
  const ok = all.filter((s) => s.approved).length, okable = all.filter((s) => !s.approved && s.fp).length;
  const goOk = (on: boolean) => { setAt(null); approveAll(list, on); };
  const W = 248;
  return (
    <>
      <button className={`pw-pend ${pend ? '' : 'done'} ${big ? 'big' : ''} ${at ? 'open' : ''}`}
        title={tx('{0}：{1} 个镜头，待审 {2}，已同意 {3}。点击：全部同意或全部不同意', where, all.length, pend, done)}
        onClick={(ev) => { ev.stopPropagation(); setPos(null); setAt(at ? null : (ev.currentTarget as HTMLElement).getBoundingClientRect()); }}>
        <i className={`codicon ${pend ? 'codicon-eye' : 'codicon-pass'}`} /> {label} <i className="codicon codicon-chevron-down pw-pend-chev" />
      </button>
      {at && ReactDOM.createPortal(
        <div ref={menu} className="pw-revmenu" style={{top: pos?.top ?? at.bottom, left: pos?.left ?? at.left, width: W, visibility: pos ? 'visible' : 'hidden'}}
          onClick={(ev) => ev.stopPropagation()}>
          <div className="pw-revmenu-h">{tx('{0}：{1} 个镜头', where, all.length)}<span className="dim">{tx('待审 {0} · 已同意 {1}', pend, done)}</span></div>
          <button className="pw-revmenu-i yes" disabled={!pend} onClick={() => go(true)}>
            <i className="codicon codicon-check-all" /><span>{tx('全部同意')}</span><span className="dim">{pend ? tx('{0} 个待审的分镜', pend) : tx('没有待审的')}</span></button>
          <button className="pw-revmenu-i no" disabled={!done} onClick={() => go(false)}>
            <i className="codicon codicon-close" /><span>{tx('全部不同意')}</span><span className="dim">{done ? tx('{0} 个改回待审，意见不动', done) : tx('没有已同意的')}</span></button>
          <div className="pw-revmenu-h sep">{tx('画面（确认这一镜）')}<span className="dim">{tx('已审核 {0} / {1}', ok, all.length)}</span></div>
          <button className="pw-revmenu-i yes" disabled={!okable} onClick={() => goOk(true)}>
            <i className="codicon codicon-pass-filled" /><span>{tx('全部审核')}</span><span className="dim">{okable ? tx('{0} 个镜头标为已确认', okable) : tx('都已确认')}</span></button>
          <button className="pw-revmenu-i no" disabled={!ok && !all.some((s) => s.approved_stale)} onClick={() => goOk(false)}>
            <i className="codicon codicon-circle-slash" /><span>{tx('全部取消审核')}</span><span className="dim">{ok ? tx('{0} 个改回未确认', ok) : tx('没有已确认的')}</span></button>
        </div>, document.body)}
    </>
  );
}

const PLAN_FIELDS: [string, string, boolean][] = [
  ['question', tx('这段的问题'), false], ['content', tx('内容'), true], ['notes', tx('补充'), true], ['memes', tx('梗与画面'), true], ['cliffhanger', tx('段尾悬念'), false], ['ids', tx('编号'), false],
];

export function StoryTree({S, kmap, isOpen, toggle, sel, pickScene, pickLine, pickShot, goTo, playSeg, playScene, playEp}: {
  S: Series; kmap: Record<string, KItem>; isOpen: (k: string) => boolean; toggle: (k: string) => void; sel: Sel; goTo: (key: string, ep?: string) => void;
  playSeg?: (e: Episode, seg: string) => void;
  playEp?: (e: Episode) => void;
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
        {chev('series')}<b className="pw-lv">{tx('系列')}</b>
        <EText className="pw-name" value={S.title} onSave={(v) => saveProject(p, S.projectVersion, {title: v}, tx('系列名称'))} />
        <span className="dim">{tx('{0} 集 × {1} 分钟 · 知识地图 {2} 条', S.episodes.length, S.minutes, S.knowledge.length)}</span>
        <span className="spacer" />
        <ReviewPill where={tx('整个系列')} list={S.episodes.map((e) => ({e}))} big />
        <button className={`pw-gear ${isOpen('settings') ? 'on' : ''}`} title={tx('系列设置：观众、集数、AI 写作要求、配音、配乐、画风')} onClick={(ev) => (ev.stopPropagation(), toggle('settings'), !isOpen('series') && toggle('series'))}>
          <i className="codicon codicon-settings-gear" /></button>
        <button className={`pw-gear ${isOpen('flow') ? 'on' : ''}`} title={tx('制作流程：每一步做到哪了、哪一步等你确认')} onClick={(ev) => (ev.stopPropagation(), toggle('flow'), !isOpen('series') && toggle('series'))}>
          <i className="codicon codicon-type-hierarchy-sub" /></button>
      </div>
      {isOpen('series') && isOpen('settings') && <div data-k="settings"><SeriesSettings S={S} /></div>}
      {isOpen('series') && isOpen('flow') && <div className="pw-flow"><FlowChart flow={S.flow} hint={S.hint} project={p} onChange={reload} onNode={(n, ep) => goTo(n.key, ep)} /></div>}
      {isOpen('series') && (
        <>
          <div className="pw-field l1">
            <span className="pw-fk">{tx('一句话目标')}</span>
            <EText value={S.pitch} multiline onSave={(v) => saveProject(p, S.projectVersion, {pitch: v}, tx('一句话目标'))} />
          </div>
          <DocRow k="doc:knowledge" title={tx('知识地图')} sub={tx('{0} 条：时间线、神话轶闻、因果链', S.knowledge.length)} md={S.knowledgeText} isOpen={isOpen} toggle={toggle}
            onSave={(v) => saveKnowledge(p, S.knowledgeVersion, v)} />
          <DocRow k="doc:main" title={tx('系列主线')} sub={tx('一句话目标 · 主线问题 · 贯穿的比喻和道具 · 两集对照')} md={S.story.main} isOpen={isOpen} toggle={toggle}
            onSave={(v) => saveStory(p, S.story.version, 'main', v, tx('系列主线'))} />
          <DocRow k="doc:links" title={tx('上下集衔接与伏笔')} sub={tx('上集埋下、下集回收')} md={S.story.links} isOpen={isOpen} toggle={toggle}
            onSave={(v) => saveStory(p, S.story.version, 'links', v, tx('衔接与伏笔'))} />
        </>
      )}
      {isOpen('series') && S.episodes.map((e) => {
        const ek = `ep:${e.id}`;
        const shots = e.st?.shots ?? [];
        return (
          <div className="pw-n" key={e.id}>
            {/* ---- 集 ---- */}
            <div className="pw-row l1" data-k={ek} onClick={() => toggle(ek)}>
              {chev(ek)}<b className="pw-lv">{tx('集')}</b>
              <EText className="pw-name" value={e.title} onSave={(v) => ops(e, [{op: 'set', kind: 'episode', fields: {title: v}}], tx('{0} 标题', e.id))} />
              <span className={e.total > e.target * 1.15 || e.total < e.target * 0.85 ? 'warn' : 'dim'} title={tx('实测（按配音）/ 目标')}>{fmt(e.total)} / {fmt(e.target)}</span>
              {e.planSecs ? <span className="dim" title={tx('各段规划时长之和')}>{tx('规划')} {fmt(e.planSecs * 30)}</span> : null}
              <span className="dim">{tx('{0} 段 · {1} 场 · {2} 句', e.segments.length, e.scenes.filter((s) => s.sid).length, e.scenes.reduce((a, s) => a + s.lines.length, 0))}</span>
              <span className="spacer" />
              <span className="pw-st">{shots.length ? tx('{0} 镜 · {1} 镜已确认', shots.length, shots.filter((s) => s.approved).length) : tx('还没有镜头')}</span>
              <ReviewPill where={tx('这一集')} list={[{e}]} big />
              {playEp && e.st && e.st.lines.length > 0 && <button className="icon-btn pw-segplay" title={tx('从头播放整集（也取消只播某一段、某一场）')} onClick={(ev) => (ev.stopPropagation(), playEp(e))}><i className="codicon codicon-play-circle" /></button>}
              {e.st?.ep_full_url && <span className="pw-st ok" title={tx('已经导出过正式版（在 exports 文件夹）')}><i className="codicon codicon-device-camera-video" /> {tx('已导出')}</span>}
              <button className={`pw-gear ${isOpen(`dl:${e.id}`) ? 'on' : ''}`} title={tx('已导出的视频：整集、各段、YouTube 无字幕版和字幕文件，点了下载或在线看')}
                onClick={(ev) => (ev.stopPropagation(), toggle(`dl:${e.id}`))}><i className="codicon codicon-cloud-download" /></button>
              <HookChip e={e} g={S.config.generate} />
              <button className={`pw-gear ${isOpen(`cover:${e.id}`) ? 'on' : ''}`} title={tx('封面设置：横屏、竖屏封面图（可上传），标题字和出图提示词')}
                onClick={(ev) => (ev.stopPropagation(), toggle(`cover:${e.id}`))}><i className="codicon codicon-file-media" /></button>
              <span className="pw-acts">
                {act(tx('导出分镜表为 CSV（每个镜头一行：画面内容、屏幕文字，留了“你的意见”一列）'), 'layout', () => { location.href = `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e.id)}/storyboard.csv`; })}
                {act(tx('导出脚本为 CSV（Excel / WPS 可直接打开）'), 'table', () => { location.href = `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e.id)}/script.csv`; })}
                {act(tx('导出正式版（1080p 重渲所有镜头再拼接，CPU 上要很久）'), 'export', () => exportEp(p, e))}
                {act(tx('导出 YouTube 版：不带中文字幕的视频 + 中、英文字幕文件（.srt）'), 'globe', () => youtubeEp(p, e))}
                {(S.config.langs ?? []).includes('en') && S.config.lang !== 'en' &&
                  act(tx('导出英文版：每句用英文译文重新配音，按英文时长重排，画面文字按对照表换成英文'), 'whole-word', () => exportVersion(p, e, 'en'))}
                {act(tx('让 AI 审一遍这一集的旁白（意见发在 AI 对话里，不会直接改）'), 'comment-discussion', () => askReview(p, e))}
                {act(tx('在这一集最后加一段'), 'add', () => ops(e, [{op: 'add_segment'}], tx('{0} 加一段', e.id)))}
                {act(tx('删除这一集（会弹出确认；Ctrl+Z 可撤销）'), 'trash', () => deleteEp(S, e))}
              </span>
            </div>
            {isOpen(`cover:${e.id}`) && <CoverSettings p={p} e={e.id} />}
            {isOpen(`dl:${e.id}`) && <ExportList p={p} e={e} />}
            {isOpen(ek) && !e.segments.length && (
              <div className="pw-empty l2">
                {tx('这一集还没有分段。在 AI 对话里说「给')} {e.id} {tx('分段」，AI 会按系列主线写出每段的规划卡； 或者')} <a onClick={() => ops(e, [{op: 'add_segment'}], tx('{0} 加一段', e.id))}>{tx('自己加一段')}</a>{tx('。')}
              </div>
            )}
            {isOpen(ek) && e.segments.map((g) => <SegmentNode key={g.id} {...{S, e, g, kmap, isOpen, toggle, sel, pickScene, pickLine, pickShot, chev, ops, act, playSeg, playScene}} />)}
          </div>
        );
      })}
      {isOpen('series') && <NewEpisodes S={S} />}
      </div>
      <div className="pw-legend dim">{tx('场的作用：')}{ROLES.map((r) => <span key={r} className={`pw-role r-${r}`}>{r}</span>)} {tx('· 文字点一下就能改 · 单击场 = 选中（预览停在这一场开头），点 ▶ 才播放 · Ctrl+Z 撤销 / Ctrl+Shift+Z 重做')}</div>
    </div>
  );
}

/** Split an episode: this segment and the ones after it become a new episode (ids, voice-over and rendered clips move along). */
async function splitEp(S: Series, e: Episode, g: Segment) {
  const have = new Set(S.episodes.map((x) => x.id));
  let k = S.episodes.length + 1, id = '';
  do id = `ep${String(k++).padStart(2, '0')}`; while (have.has(id));
  const i = e.segments.findIndex((x) => x.id === g.id);
  const moving = e.segments.slice(i);
  const nShots = moving.reduce((a, x) => a + x.scenes.reduce((b: number, sc: Scene) => b + sc.lines.reduce((c: number, l: any) => c + l.shots.length, 0), 0), 0);
  const v = await ask(tx('从这一段起拆成新的一集'), [{name: 'title', label: tx('新一集的标题'), value: `${e.title}（${tx('下')}）`}], tx('拆分'),
    tx('「{0}」拆成两集：\n· {1}：留下前 {2} 段\n· {3}（新的一集）：{4}，共 {5} 段、{6} 个镜头\n\n配音和已经渲染好的镜头一起搬过去，不用重新渲染。句子和镜头的编号不变，所以新的一集从第 {7} 段开始。封面留在 {1}，新的一集要另做封面。拆错了可以按 Ctrl+Z 撤销。',
      e.title, e.id, i, id, moving.map((x) => x.title).join('、'), moving.length, nShots, g.id));
  if (!v) return;
  try {
    const r = await api.post(`/api/episodes/${S.id}/${e.id}/split`, {seg: g.id, id, title: v.title});
    pushUndo(r.undo, r.label);
    const n = Math.max(Number(S.config.episodes) || 1, S.episodes.length);
    if (n < S.episodes.length + 1) await saveProject(S.id, null, {episodes: S.episodes.length + 1}, tx('计划集数'));
    toast(tx('已拆分：{0} 段、{1} 句、{2} 个镜头移到了 {3}', r.segments, r.lines, r.shots, id));
  } catch (err) {
    errToast(err);
  }
  reload();
}

/** Delete an episode after a confirm that says what goes with it. Also lowers the planned episode count, so it doesn't come back as a "计划中" row. */
async function deleteEp(S: Series, e: any) {
  const nLines = e.scenes.reduce((a: number, s: any) => a + s.lines.length, 0);
  const nShots = (e.st?.shots ?? []).length;
  if (!(await confirmBox(tx('删除这一集'), tx('删除「{0}」（{1}）？\n会一起删掉它的 {2} 段、{3} 句旁白、{4} 个镜头。\n删错了可以按 Ctrl+Z 撤销，或在「版本」里找回。', e.title, e.id, e.segments.length, nLines, nShots), tx('删除'), true))) return;
  try {
    const r = await api.del(`/api/projects/${S.id}/episodes/${e.id}`);
    pushUndo(r.undo, r.label);
    const left = S.episodes.length - 1;
    if ((Number(S.config.episodes) || 1) > left && left >= 1) await saveProject(S.id, null, {episodes: left}, tx('计划集数'));
    toast(tx('已删除 {0}', e.id));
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
    const v = await ask(tx('新建 {0}', id), [{name: 'title', label: tx('标题（以后可以改）')}], tx('创建'));
    if (!v) return;
    const title = v.title;
    try {
      const r = await api.post(`/api/projects/${S.id}/episodes`, {id, title: title.trim() || id});
      pushUndo(r.undo, r.label);
      if (extra) await saveProject(S.id, null, {episodes: n + 1}, tx('计划集数'));
      toast(tx('已新建 {0}', id));
    } catch (e) {
      errToast(e);
    }
    reload();
  };
  return (
    <>
      {missing.map((id) => (
        <div key={id} className="pw-row l1 pw-newep" onClick={() => create(id, false)} title={tx('设置里计划了这一集，还没建：点击新建')}>
          <i className="codicon codicon-add pw-chev" /><b className="pw-lv">{tx('集')}</b><span className="pw-name dim">{id}</span><span className="dim">{tx('计划中 · 点击新建')}</span>
        </div>
      ))}
      <div className="pw-row l1 pw-newep more" onClick={() => create(next, true)} title={tx('在计划的 {0} 集之外再加一集（计划集数会变成 {1}）', n, n + 1)}>
        <i className="codicon codicon-add pw-chev" /><span className="dim">{tx('再加一集（')}{next}{tx('）')}</span>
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
  if (first.role !== '钩子') bad.push(tx('第一场的作用是「{0}」，不是「钩子」', first.role));
  const voiced = e.total > 0 && first.lines.length > 0;
  if (voiced) {
    const q = first.lines.find((l) => l.opens.length && l.from <= secs * 30);
    if (!q) bad.push(tx('开头 {0} 秒内没有抛出问题（在句子上标「抛出」）', secs));
  }
  if (!bad.length && !voiced)
    return <span className="pw-st" title={tx('第一场是钩子；写了旁白、配好音后，再检查 {0} 秒内有没有抛出问题', secs)}><i className="codicon codicon-clock" /> {tx('钩子待查')}</span>;
  return bad.length
    ? <span className="pw-st warn" title={tx('开头钩子不达标：\n') + bad.join('\n')}><i className="codicon codicon-warning" /> {tx('钩子')}</span>
    : <span className="pw-st ok" title={tx('开头钩子达标：第一场是钩子，{0} 秒内抛出了问题', secs)}><i className="codicon codicon-pass" /> {tx('钩子')}</span>;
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

/** Every export asks how hard to use the computer: half the cores (it stays usable) or full speed. Remembered in this browser. */
async function renderSpeed(title: string, intro = ''): Promise<string | null> {
  let pl: any;
  try { pl = await api.get('/api/render/plan'); } catch (err) { errToast(err); return null; }
  const last = localStorage.getItem('render-speed') || pl.default;
  const v = await ask(title, [{name: 'speed', label: tx('渲染速度（这台电脑 {0} 核）', pl.half.cores), value: last, options: [
    {value: 'half', label: tx('留一半给别的程序：同时用 {0} 个核，电脑还能正常用', pl.half.concurrency)},
    {value: 'full', label: tx('全速：同时用 {0} 个核，快很多，但这段时间电脑会很卡', pl.full.concurrency)}]}], tx('开始导出'),
    [intro, pl.half.concurrency === pl.full.concurrency ? tx('这台电脑核数少（或内存小），两种速度其实一样。') : ''].filter(Boolean).join('\n\n') || undefined);
  if (!v) return null;
  localStorage.setItem('render-speed', v.speed);
  return v.speed;
}

async function exportEp(p: string, e: Episode) {
  const shots = e.st?.shots ?? [];
  const todo = shots.filter((s) => s.full !== 'fresh').length;
  const un = shots.filter((s) => !s.approved).length;
  const warn = un ? tx('\n注意：还有 {0} 个镜头没确认。', un) : '';
  // one dialog: what will happen and, when shots need rendering, how hard to use the computer
  let speed: string | null = 'half';
  if (todo) speed = await renderSpeed(tx('导出正式版'), tx('导出「{0}」正式版：要用 1080p 重渲 {1} 个镜头再拼接，CPU 上可能要很久。', e.title, todo) + warn);
  else if (!(await confirmBox(tx('导出正式版'), tx('导出「{0}」正式版：镜头都已经是最新的，只需要拼接，很快。', e.title) + warn, tx('开始导出')))) speed = null;
  if (!speed) return;
  try {
    await api.post(`/api/episodes/${p}/${e.id}/run`, {kind: 'export', speed});
    toast(tx('已加入队列：导出正式版（进度在右下角状态栏和左边的任务队列）'));
    window.dispatchEvent(new Event('wb-jobs'));
  } catch (err) {
    errToast(err);
  }
}

const TABLE_HEAD = `# 画面文字对照表（英文版）：镜头里的中文画面文字 → 英文。导出英文版时按这张表替换（整句完全一样才替换）。
# 例："老大" = "Boss"。旁白的英文写在剧本每句的 en 里。
`;

/** English version of a Chinese series: re-voiced from each line's translation, re-timed, on-screen text from the lookup table. */
async function exportVersion(p: string, e: Episode, v: string) {
  const base = `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e.id)}`;
  let info: any;
  try { info = await api.get(`${base}/version/${v}`); } catch (err) { return errToast(err); }
  const ml: string[] = info.missing_lines ?? [], mt: string[] = info.missing_text ?? [];
  const list = (xs: string[]) => xs.slice(0, 10).join(tx('、')) + (xs.length > 10 ? '…' : '');
  const msg = tx('英文版：每句用英文译文重新配音，镜头按英文旁白的长度重排，画面上的中文按「画面文字对照表」换成英文。整集每个镜头都要渲染一遍，CPU 上要很久。') +
    (ml.length ? tx('\n\n还有 {0} 句没有英文译文：{1}。先在每句下面补上英文。', ml.length, list(ml)) : '') +
    (mt.length ? tx('\n\n对照表里还缺 {0} 条画面文字（不补的话这些地方仍是中文）：{1}', mt.length, list(mt)) : tx('\n\n画面文字都已翻译。'));
  const r = await choose(tx('导出英文版'), msg, [
    {label: tx('关闭'), value: '', kind: 'secondary'},
    {label: tx('打开画面文字对照表'), value: 'table', kind: 'secondary'},
    ...(info.exported ? [{label: tx('下载英文版字幕'), value: 'srt', kind: 'secondary' as const}] : []),
    ...(ml.length ? [] : [{label: info.exported ? tx('重新导出英文版') : tx('导出英文版'), value: 'export'}])]);
  try {
    if (r === 'table') {
      if (!info.table) await api.put('/api/file', {path: info.table_path, text: TABLE_HEAD + mt.map((x) => `${JSON.stringify(x)} = ""\n`).join(''), base: null});
      openFile(info.table_path);
    } else if (r === 'srt') location.href = `${base}/subtitles.srt?version=${v}`;
    else if (r === 'export') {
      const speed = await renderSpeed(tx('导出英文版'));
      if (!speed) return;
      await api.post(`${base}/run`, {kind: 'export', version: v, speed});
      toast(tx('已加入队列：导出英文版（进度在右下角状态栏和左边的任务队列）'));
      window.dispatchEvent(new Event('wb-jobs'));
    }
  } catch (err) {
    errToast(err);
  }
}

type Exported = {name: string; url: string; time: string; mb: number};
/** Save a finished video under its own name (a plain link would play it in the tab). */
const saveAs = (url: string, name: string) => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };

/** Everything already exported for an episode, newest first, with download / watch links. Refreshes when a job ends. */
function ExportList({p, e}: {p: string; e: Episode}) {
  const s = useStore();
  const base = `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e.id)}`;
  const [files, setFiles] = useState<Record<string, Exported> | null>(null);
  const [subs, setSubs] = useState<{count: number; main?: string} | null>(null);
  const ended = s.jobs.filter((j) => j.kind === 'export' && j.project === p && j.episode === e.id && j.state === 'done').length;
  useEffect(() => {
    api.get(`${base}/exports`).then((x) => setFiles(x.files)).catch(errToast);
    api.get(`${base}/subtitles`).then(setSubs).catch(() => setSubs(null));
  }, [base, ended]);
  const name = (f: string) => {
    const m = f.match(/^(ep|seg-(\w+?))(-en)?(-nosub)?$/);
    if (!m) return f;
    const g = m[2] && e.segments.find((x) => x.id === m[2]);
    return `${m[2] ? tx('第 {0} 段{1}', m[2], g ? `「${g.title}」` : '') : tx('整集')}${m[3] ? tx(' · 英文版') : ''} · ${m[4] ? tx('YouTube 无字幕版') : tx('正式版（带字幕）')}`;
  };
  const rows = files ? Object.entries(files).sort(([a], [b]) => (a.startsWith('ep') === b.startsWith('ep') ? a.localeCompare(b) : a.startsWith('ep') ? -1 : 1)) : [];
  return (
    <div className="pw-settings" onClick={(ev) => ev.stopPropagation()}>
      <div className="pw-set-sec">{tx('已导出的视频')} <span className="dim">{tx('点名字在新标签页里播放，点 ↓ 下载；新导出完会自动出现在这里')}</span></div>
      {!files && <div className="dim">{tx('读取中…')}</div>}
      {files && !rows.length && <div className="dim">{tx('还没有导出过。整集用这一行的导出按钮，单独一段用段那一行的导出按钮。')}</div>}
      {rows.map(([f, x]) => (
        <div className="pw-set-row" key={f}>
          <span className="pw-fk"><a className="pw-dl-name" href={x.url} target="_blank" rel="noreferrer" title={tx('在新标签页里播放')}>{name(f)}</a></span>
          <div className="pw-set-v" style={{display: 'flex', gap: 12, alignItems: 'center'}}>
            <span className="dim">{x.name} · {x.mb} MB · {x.time}</span>
            <a className="btn secondary" href={x.url} download={x.name}><i className="codicon codicon-cloud-download" /> {tx('下载')}</a>
          </div>
        </div>
      ))}
      {subs && subs.count > 0 && (
        <div className="pw-set-row">
          <span className="pw-fk">{tx('字幕文件（YouTube CC）')}</span>
          <div className="pw-set-v" style={{display: 'flex', gap: 12}}>
            {subs.main !== 'en' && <a className="btn secondary" href={`${base}/subtitles.srt?lang=zh`}><i className="codicon codicon-cloud-download" /> {tx('中文 .srt')}</a>}
            <a className="btn secondary" href={`${base}/subtitles.srt?lang=en`}><i className="codicon codicon-cloud-download" /> {tx('英文 .srt')}</a>
          </div>
        </div>
      )}
      {files?.ep && <QcPanel p={p} e={e} base={base} />}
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
      toast(tx('已加入队列：成片质检（看整集画面和声音，要几分钟）'));
      window.dispatchEvent(new Event('wb-jobs'));
    } catch (err) { errToast(err); }
  };
  const rows = qc?.results ?? [];
  const n = {fail: rows.filter((r) => r.level === 'fail').length, warn: rows.filter((r) => r.level === 'warn').length, ok: rows.filter((r) => r.level === 'ok').length};
  const order = {fail: 0, warn: 1, ok: 2};
  const shown = rows.filter((r) => showOk || r.level !== 'ok').sort((a, b) => order[a.level] - order[b.level]);
  return (
    <>
      <div className="pw-set-sec">{tx('成片质检')} <span className="dim">{tx('整集导出完会自动查一遍；只查技术上能查的（时长、响度、画面停滞、闪白、构图重复、缺字、白板一支笔……），好不好看仍要人看')}</span></div>
      <div className="pw-set-row">
        <span className="pw-fk">
          {!qc?.results ? <span className="dim">{busy ? tx('正在质检…') : tx('还没质检过')}</span>
            : <span><span className="err">{tx('不通过')} {n.fail}</span> · <span className="warn">{tx('待看')} {n.warn}</span> · <span className="okc">{tx('通过')} {n.ok}</span></span>}
        </span>
        <div className="pw-set-v" style={{display: 'flex', gap: 12, alignItems: 'center'}}>
          {qc?.time && <span className="dim">{qc.time}{qc.style ? tx(' · 画风包 {0}', qc.style) : ''}{qc.stale ? tx(' · 成片已更新，结果可能过时') : ''}</span>}
          {qc?.results && n.ok > 0 && <button className="btn secondary" onClick={() => setShowOk(!showOk)}>{showOk ? tx('只看问题') : tx('也看通过的')}</button>}
          <button className="btn secondary" disabled={busy} onClick={run}><i className="codicon codicon-checklist" /> {busy ? tx('质检中…') : qc?.results ? tx('重新质检') : tx('质检')}</button>
        </div>
      </div>
      {shown.map((r, i) => (
        <div className="pw-set-row" key={i}>
          <span className="pw-fk">{QC_ICON[r.level]} {r.rule}{r.shot ? <span className="dim"> · {r.shot}</span> : null}</span>
          <div className="pw-set-v">{tx(r.msg)}</div>
        </div>
      ))}
    </>
  );
}

/** Export one segment: only its shots are rendered, then joined to one file in exports/<p>/<e>/ (names: pipeline/names.py). */
async function exportSeg(p: string, e: Episode, g: Segment) {
  const base = `/api/episodes/${encodeURIComponent(p)}/${encodeURIComponent(e.id)}`;
  const lineSeg = new Map(e.scenes.flatMap((sc) => sc.lines.map((l) => [l.id, sc.seg] as [string, string])));
  const shots = (e.st?.shots ?? []).filter((s) => lineSeg.get(s.line) === g.id);
  const todo = shots.filter((s) => s.full !== 'fresh').length;
  let files: Record<string, Exported> = {};
  let cov: any = null, sub: any = null;
  try {
    [files, cov, sub] = await Promise.all([api.get(`${base}/exports`).then((r: any) => r.files), api.get(`${base}/cover`).catch(() => null), api.get(`${base}/subtitles`).catch(() => null)]);
  } catch (err) { return errToast(err); }
  const a = files[`seg-${g.id}`], b = files[`seg-${g.id}-nosub`];
  // the 抖音 segment covers (made by the cover editor; the export opens on the 横版 one)
  const num = cov?.numbers?.segs?.find((x: any) => x.id === g.id)?.n;
  const ci = cov?.seg_images?.[g.id] ?? {}, ch: string | null = ci.dh ?? null, cvv: string | null = ci.v ?? null;
  const dl = (u: string) => u.replace(/\?.*$/, '') + '?download=1';
  const secs = Math.round((g.to - g.from) / 30);
  // the segment's own .srt, timed from the start of its video; English only when every line of it is translated
  const zhSub = sub?.count > 0 && sub.main !== 'en' && shots.length > 0;
  const enSub = sub?.count > 0 && shots.length > 0 && !(sub.missing?.en ?? []).some((id: string) => lineSeg.get(id) === g.id);
  const v = await choose(tx('导出第 {0} 段', g.id), tx('「{0}」：{1} 个镜头，约 {2} 分 {3} 秒。\n', g.title, shots.length, Math.floor(secs / 60), secs % 60) +
    tx('· 正式版（带中文字幕）：{0}{1}\n', todo ? `要渲染 ${todo} 个镜头` : '镜头都是最新的，只需拼接', a ? `；上次导出 ${a.time}（${a.mb} MB）` : '') +
    tx('· YouTube 版（不带字幕）：镜头要另外渲染一遍{0}\n', b ? `；上次导出 ${b.time}（${b.mb} MB）` : '') +
    (num ? tx('· 抖音封面（印章 {0}）：{1}\n', num, ch || cvv ? [ch && tx('横版'), cvv && tx('竖版')].filter(Boolean).join(tx('、')) + tx(' 已生成；视频开头用横版') : tx('还没生成，在封面编辑器里导出抖音横版、竖版时一起生成')) : '') +
    tx('只渲染这一段的镜头，CPU 上每段也要一段时间，进度在右下角状态栏和左边的任务队列。导出的文件在 exports 文件夹，名字和封面一样按「系列名-第几段-版本」来。'),
    [{label: tx('关闭'), value: '', kind: 'secondary'},
     ...(ch ? [{label: tx('下载封面（横）'), value: 'dl-ch', kind: 'secondary' as const}] : []),
     ...(cvv ? [{label: tx('下载封面（竖）'), value: 'dl-cv', kind: 'secondary' as const}] : []),
     ...(a ? [{label: tx('下载正式版'), value: 'dl-a', kind: 'secondary' as const}] : []),
     ...(b ? [{label: tx('下载无字幕版'), value: 'dl-b', kind: 'secondary' as const}] : []),
     ...(zhSub ? [{label: tx('下载中文字幕'), value: 'srt-zh', kind: 'secondary' as const}] : []),
     ...(enSub ? [{label: tx('下载英文字幕'), value: 'srt-en', kind: 'secondary' as const}] : []),
     {label: tx('导出无字幕版'), value: 'nosub', kind: 'secondary'},
     {label: tx('导出正式版'), value: 'full'}]);
  if (v === 'dl-ch' && ch) location.href = dl(ch);
  else if (v === 'dl-cv' && cvv) location.href = dl(cvv);
  else if (v === 'dl-a') saveAs(a.url, a.name);
  else if (v === 'dl-b') saveAs(b.url, b.name);
  else if (v === 'srt-zh' || v === 'srt-en') location.href = `${base}/subtitles.srt?lang=${v.slice(4)}&seg=${encodeURIComponent(g.id)}`;
  else if (v === 'full' || v === 'nosub') {
    const speed = await renderSpeed(tx('导出第 {0} 段', g.id));
    if (!speed) return;
    try {
      await api.post(`${base}/run`, {kind: 'export', seg: g.id, speed, ...(v === 'nosub' ? {nosub: true} : {})});
      toast(tx('已加入队列：导出第 {0} 段{1}，进度在右下角状态栏和左边的任务队列', g.id, v === 'nosub' ? '（YouTube 无字幕版）' : ''));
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
  const enMain = info.main === 'en';   // an English series: its own text is the English subtitle
  const v = await choose(tx('YouTube 版'), tx('YouTube 上发一条视频，字幕用 CC：\n') +
    (enMain ? tx('· 英文字幕 .srt（{0} 条）\n', info.count) : tx('· 中文字幕 .srt（{0} 条）\n· 英文字幕 .srt{1}\n', info.count, miss.length ? `（还有 ${miss.length} 句没译：${miss.slice(0, 8).join('、')}${miss.length > 8 ? '…' : ''}，先补上再下载）` : '（齐了）')) +
    tx(enMain ? '· 不带字幕的视频：{0}。导出要把每个镜头再渲染一遍（对话气泡和大字提问保留），CPU 上要很久。' : '· 不带中文字幕的视频：{0}。导出要把每个镜头再渲染一遍（对话气泡和大字提问保留），CPU 上要很久。', info.nosub_url ? '已经导出过（' + info.nosub_time + '），在 exports 文件夹：' + info.nosub_name : '还没导出'),
    [{label: tx('关闭'), value: '', kind: 'secondary'}, ...(enMain ? [] : [{label: tx('下载中文字幕'), value: 'zh', kind: 'secondary' as const}]),
     ...(miss.length && !enMain ? [] : [{label: tx('下载英文字幕'), value: 'en', kind: 'secondary' as const}]),
     ...(info.nosub_url ? [{label: tx('下载无字幕视频'), value: 'dl', kind: 'secondary' as const}] : []),
     {label: info.nosub_url ? tx('重新导出无字幕视频') : tx('导出无字幕视频'), value: 'export'}]);
  if (v === 'zh' || v === 'en') location.href = `${base}/subtitles.srt?lang=${v}`;
  else if (v === 'dl') saveAs(info.nosub_url, info.nosub_name);
  else if (v === 'export') {
    const speed = await renderSpeed(tx('YouTube 版'));
    if (!speed) return;
    try {
      await api.post(`${base}/run`, {kind: 'export', nosub: true, speed});
      toast(tx('已加入队列：导出 YouTube 版（无字幕），进度在右下角状态栏和左边的任务队列'));
      window.dispatchEvent(new Event('wb-jobs'));
    } catch (err) { errToast(err); }
  }
}

async function askReview(p: string, e: Episode) {
  try {
    await api.post('/api/chat', {text: tx('审一遍 {0}（{1}）的旁白：哪些句子观众听不懂、哪里节奏拖、哪些场没讲清要点、钩子和段尾悬念够不够。先列意见，别直接改。', e.id, e.title),
      context: {project: p, episode: e.id}});
    toast(tx('已发到 AI 对话，意见会出现在对话框里'));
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
  const fix = (note: string) => (note.startsWith('资产未定稿') ? tx('去定稿') : note.startsWith('缺资产') ? tx('去资产库') : null);
  return (
    <span className="pw-todo" ref={ref} onClick={(ev) => ev.stopPropagation()}>
      <span className="pw-st stale-n" role="button" onClick={(ev) => {
        const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
        setAt({right: px(window.innerWidth - r.right), top: px(r.bottom) + 4});
        setOpen(!open);
      }} title={tx('点开看要处理什么')}>{n} {tx('镜待处理 ▾')}</span>
      {open && ReactDOM.createPortal(
        <div className="pw-todo-pop" ref={pop} style={{right: at.right, top: at.top}} onClick={(ev) => ev.stopPropagation()}>
          <div className="dim" style={{marginBottom: 6}}>{tx('这些镜头有事要你处理（处理完标记自动消失）：')}</div>
          {items.map((x, k) => {
            const a = assetOf(x.note);
            return (
              <div key={k} className="pw-todo-row">
                <a onClick={() => (pickShot?.(e, x.sc, x.id), setOpen(false))} title={tx('打开这个镜头') + ` · ${x.id}`}>{shotNo(e, x.id)}</a>
                <span>{tx(x.note)}</span>
                {a && fix(x.note) && <button className="btn secondary pw-todo-btn" onClick={() => (openAsset(a.id, a.name), setOpen(false))}>{fix(x.note)}</button>}
                {x.note.startsWith('背景是单独生成的') && <span className="dim">{tx('把背景换成资产库里的场景（镜头里写 scene），可以让 AI 来改')}</span>}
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
        {chev(gk)}<b className="pw-lv">{tx('段')}</b>
        <EText className="pw-name" value={g.title} onSave={(v: string) => ops(e, [{op: 'set', kind: 'segment', id: g.id, fields: {title: v}}], tx('段 {0} 标题', g.id))} />
        <span className="pw-goal">{g.goal}</span><span className="spacer" />
        {/* fixed-width columns on the right so every 段 row lines up */}
        <span className="pw-c pw-c-info">{g.scenes.length ? <span className="dim">{tx('{0} 场', g.scenes.filter((s: Scene) => s.sid).length)}{nlines ? ` · ${fmt(g.from)}–${fmt(g.to)}` : tx(' · 还没有旁白')}</span> : <span className="warn">{tx('还没有分场')}</span>}</span>
        <span className="pw-c pw-c-plan">{g.plan?.secs ? <SegTime g={g} /> : null}</span>
        <span className="pw-c pw-c-pend"><ReviewPill where={tx('这一段')} list={[{e, scenes: g.scenes}]} /></span>
        <span className="pw-c pw-c-stale"><TodoChip e={e} scenes={g.scenes} pickShot={pickShot} /></span>
        <span className="pw-c pw-c-play">{nlines > 0 && playSeg && <button className="icon-btn pw-segplay" title={tx('连播这一段：所有场接起来在上面预览（循环）')} onClick={(ev) => (ev.stopPropagation(), playSeg(e, g.id))}><i className="codicon codicon-play-circle" /></button>}</span>
        <span className="pw-acts">
          {nlines > 0 && act(tx('导出这一段的视频（正式版或 YouTube 无字幕版），也能下载已经导出的'), 'export', () => exportSeg(S.id, e, g))}
          {act(tx('在这一段最后加一场'), 'add', () => ops(e, [{op: 'add_scene', seg: g.id}], tx('段 {0} 加一场', g.id)))}
          {e.segments[0]?.id !== g.id && S.episodes[S.episodes.length - 1]?.id === e.id && act(tx('从这一段起拆成新的一集（这一段和后面的段都移过去，配音和已渲染的镜头一起带走）'), 'split-horizontal', () => splitEp(S, e, g))}
          {!g.scenes.length && act(tx('删除这一段（只能删空的段）'), 'trash', () => confirmBox(tx('删除这一段'), tx('删除「{0}」？（Ctrl+Z 可撤销）', g.title), tx('删除'), true).then((ok) => ok && ops(e, [{op: 'del_segment', id: g.id}], tx('删除段 {0}', g.id))))}
        </span>
      </div>
      {isOpen(gk) && <SegPlanCard e={e} g={g} kmap={kmap} isOpen={isOpen} toggle={toggle} ops={ops} />}
      {isOpen(gk) && !g.scenes.length && (
        <div className="pw-empty">
          {tx('这一段还没有分场。在 AI 对话里说「给')} {e.id} {tx('分场」，AI 会按上面的规划把这一段分成几场； 或者')} <a onClick={() => ops(e, [{op: 'add_scene', seg: g.id}], tx('段 {0} 加一场', g.id))}>{tx('自己加一场')}</a>{tx('。')}
        </div>
      )}
      {isOpen(gk) && g.scenes.map((sc: Scene, i: number) => <SceneNode key={sc.id} {...{e, g, sc, first: i === 0, kmap, isOpen, toggle, sel, pickScene, pickLine, pickShot, chev, ops, act, playScene}} />)}
    </div>
  );
}

function SceneNode({e, sc, first, kmap, isOpen, toggle, sel, pickScene, pickLine, pickShot, chev, ops, act, playScene}: any) {
  const sk = `sc:${sc.id}`;
  const cur = sel?.scene === sc.id;
  const setScene = (fields: any, what: string) => ops(e, [{op: 'set', kind: 'scene', id: sc.sid, fields}], tx('第 {0} 场 {1}', sc.no, what));
  return (
    <div className={`pw-scene ${cur ? 'cur' : ''} ${isOpen(sk) ? 'open' : ''} ${sc.sid ? '' : 'nosc'}`}>
      <div className="pw-scene-h" onClick={() => pickScene(e, sc)}>
        {chev(sk)}<b className="pw-lv">{tx('场')}</b>
        {sc.sid ? (
          <>
            <span className="pw-sno">{tx('第 {0} 场', sc.no)}</span>
            <ESelect className={`pw-role r-${sc.role}`} value={sc.role} options={ROLES} onSave={(v) => setScene({role: v}, tx('作用'))} />
            <EText className="pw-point-t" value={sc.point} multiline placeholder={tx('这一场要让观众明白什么？')} onSave={(v) => setScene({point: v}, tx('要点'))} />
          </>
        ) : (
          <>
            <span className="pw-sno warn">{tx('未分场')}</span>
            <span className="pw-point-t dim">{tx('这几句还没归到哪一场')}</span>
          </>
        )}
        <span className="spacer" />
        <span className="pw-c pw-c-lines dim nowrap">{sc.lines.length} {tx('句 ·')} {fmt(sc.to - sc.from)}</span>
        <span className="pw-c pw-c-pend"><ReviewPill where={tx('这一场')} list={[{e, scenes: [sc]}]} /></span>
        <span className="pw-c pw-c-stale"><TodoChip e={e} scenes={[sc]} pickShot={pickShot} /></span>
        <span className="pw-c pw-c-play">{sc.lines.length > 0 && playScene && <button className="icon-btn pw-segplay" title={tx('播放这一场（在上面预览，循环）')} onClick={(ev) => (ev.stopPropagation(), playScene(e, sc))}><i className="codicon codicon-play-circle" /></button>}</span>
        <span className="pw-acts">
          {!sc.sid && act(tx('把这几句设为一场'), 'symbol-namespace', () => ops(e, [{op: 'split_scene', at: sc.lines[0].id}], tx('设为一场')))}
          {sc.sid && !sc.lines.length && act(tx('删除这一场'), 'trash', () => ops(e, [{op: 'del_scene', id: sc.sid}], tx('删除第 {0} 场', sc.no)))}
          {sc.sid && !first && sc.lines.length > 0 && act(tx('并入上一场'), 'fold-up', () => ops(e, [{op: 'merge_scene', id: sc.sid}], tx('第 {0} 场并入上一场', sc.no)))}
        </span>
      </div>
      {isOpen(sk) && (
        <div className="pw-scene-b">
          {sc.sid && (
            <>
              <div className="pw-field"><span className="pw-fk"><i className="codicon codicon-eye" /> {tx('画面意思')}</span>
                <EText value={sc.visual} multiline placeholder={tx('关掉声音时，画面在讲什么？')} onSave={(v) => setScene({visual: v}, tx('画面意思'))} /></div>
              <div className="pw-field">
                {genreFields(e, 'scene_fields').map(([k, f]) => <React.Fragment key={k}><span className="pw-fk" style={{marginRight: 6}}>{tx(f.label)}</span>
                  <GenreValue f={f} value={sc.raw?.[k]} placeholder={f.hint ? tx(f.hint) : '—'} onSave={(v) => setScene({[k]: v}, tx(f.label))} /><span style={{marginRight: 16}} /></React.Fragment>)}
                <span className="pw-fk">{tx('资产')}</span>
                <EText value={list(sc.assets)} placeholder={tx('用顿号分开：周公、利簋')} onSave={(v) => setScene({assets: v}, tx('资产'))} />
              </div>
            </>
          )}
          {sc.refs.length > 0 && <div className="pw-kline"><span className="dim">{tx('知识点（各句的合计）')}</span><Refs refs={sc.refs} kmap={kmap} /></div>}
          {!sc.lines.length && (
            <div className="pw-empty in">
              {tx('这一场还没有旁白。在 AI 对话里说「写')} {e.id} {tx('旁白」，AI 按每场的要点写句子； 或者')} <a onClick={() => ops(e, [{op: 'add_line', seg: sc.seg, scene: sc.sid, text: tx('（新的一句）')}], tx('第 {0} 场写第一句', sc.no))}>{tx('自己写第一句')}</a>{tx('。')}
            </div>
          )}
          <BoardTable {...{e, sc, kmap, isOpen, sel, pickLine, pickShot, ops, act}} />
        </div>
      )}
    </div>
  );
}

/** A shot that carries on over the next `run` lines (they have no shot of their own): a frame from its chip down to the
 *  bottom of the last of those lines, in the same column, so one shot reads as one tall box over all its lines. */
function SpanTail({chip, run, into}: {chip: string; run: number; into?: boolean}) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<React.CSSProperties | null>(null);
  useLayoutEffect(() => {
    const me = ref.current, td = me?.closest('td') as HTMLElement | null, tr = me?.closest('tr');
    if (!me || !td || !tr) return;
    const place = () => {
      const el = td.querySelector<HTMLElement>(`[data-chip="${CSS.escape(chip)}"]`);
      let last: Element | null = tr;
      for (let k = 0; k < run && last?.nextElementSibling; k++) last = last.nextElementSibling;
      if (!el || !last) return;
      // into: the next line's first part still plays this shot (its first shot has carry): reach down to just above that shot
      const nx = into ? last.nextElementSibling : null;
      const stop = nx?.querySelector<HTMLElement>('[data-chip]');
      const tb = td.getBoundingClientRect(), cb = el.getBoundingClientRect();
      const lb = stop ? {bottom: stop.getBoundingClientRect().top - 4} : last.getBoundingClientRect();
      const z = td.offsetWidth ? tb.width / td.offsetWidth : 1;   // the interface size zooms the page: back to layout px
      setBox({left: (cb.left - tb.left) / z - 3, top: (cb.top - tb.top) / z - 3, width: cb.width / z + 6, height: (lb.bottom - cb.top) / z - 2});
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(tr.parentElement ?? tr);
    return () => ro.disconnect();
  }, [chip, run, into]);
  return <div ref={ref} className="pw-span-tail" style={box ?? {display: 'none'}} title={into ? tx('这个镜头一直用到下一句的前半句') : tx('这 {0} 句共用一个镜头', run + 1)} />;
}

/** The project's genre fields for a line ('fields') or a scene ('scene_fields'), in order (pipeline/genres.py). */
const genreFields = (e: any, which: 'fields' | 'scene_fields'): [string, GenreField][] => Object.entries(e?.genre?.[which] ?? {});

/** One genre field's value: typed by its kind (year: -403 shows as 前403; enum: one of its values). */
function GenreValue({f, value, placeholder, onSave}: {f: GenreField; value: any; placeholder?: string; onSave: (v: string) => any}) {
  const v = value === undefined || value === null ? '' : String(value);
  if (f.kind === 'enum') return (
    <select className="text pw-genre-enum" value={v} onClick={(ev) => ev.stopPropagation()} onChange={(ev) => onSave(ev.target.value)}>
      <option value="">{placeholder ?? '—'}</option>{(f.values ?? []).map((x) => <option key={x} value={x}>{tx(x)}</option>)}
    </select>);
  return <EText value={v} placeholder={placeholder} onSave={(x) => onSave(x.trim())} title={f.hint ? tx(f.hint) : undefined}
    render={f.kind === 'year' ? (x) => yearLabel(+x) : undefined} />;
}

function LineRow({e, sc, l, i, kmap, isOpen, sel, pickLine, pickShot, ops, act, board}: any) {
  const set = (fields: any, what: string) => ops(e, [{op: 'set', kind: 'line', id: l.id, fields}], tx('句 {0} {1}', lineNo(e, l.id), what));
  return (
    <>
    <tr className={sel?.line === l.id ? 'cur' : ''} data-k={`line:${e.id}:${l.id}`} onClick={() => pickLine(e, sc, l.id)}>
      <td className="pw-t"><b className="pw-lv">{tx('句')}</b> {fmt(l.from)}<div className="dim" title={tx('内部 ID（不变）') + ` ${l.id}`}>{lineNo(e, l.id)}</div></td>
      <td className="pw-say">
        {l.who && <span title={tx('这句不是旁白念的：用这个角色的音色')} style={{display: 'inline-block', fontSize: 12, fontWeight: 700, color: '#141820', background: l.who === '观众' ? '#8fd3ff' : '#ffd98a', borderRadius: 4, padding: '0 6px', marginRight: 6}}>{l.who}</span>}
        {l.speak ? <EText value={l.text} multiline render={hl} onSave={(v) => set({text: v}, '旁白')} title={tx('点击修改旁白（会重新配音）；【】括起来的词在字幕里高亮')} /> : <span className="dim">{tx('（无旁白，停顿')} <EText value={l.hold === undefined ? '' : String(l.hold)} placeholder="2" onSave={(v) => set({hold: v.trim() || 2}, '停顿秒数')} title={tx('这段停顿多少秒')} /> {tx('秒）')}</span>}
        {l.speak && e.hasEn && (
          <div className={`pw-en ${l.en ? '' : 'missing'}`} onClick={(ev) => ev.stopPropagation()}>
            <span className="pw-en-k">EN</span>
            <EText value={l.en ?? ''} multiline placeholder={tx('还没有英文译文，点这里写')} onSave={(v) => set({en: v}, '英文译文')} title={tx('英文字幕（YouTube 的 CC 字幕用它；不影响中文配音和画面）')} />
          </div>
        )}
        <div className="pw-line-meta">
          <span className="dim">{tx('编号')}</span>
          <EText className="pw-refs-e" value={list(l.refs)} placeholder="—" onSave={(v) => set({refs: v}, '编号')}
            render={() => <Refs refs={l.refs} kmap={kmap} />} title={tx('点击修改，用顿号分开：上07、A3')} />
          {genreFields(e, 'fields').filter(([, f]) => f.kind !== 'source').map(([k, f]) => <React.Fragment key={k}>
            <span className="dim" title={f.hint}>{tx(f.label)}</span>
            <GenreValue f={f} value={l.raw?.[k]} placeholder="—" onSave={(v) => set({[k]: v}, f.label)} />
          </React.Fragment>)}
          {l.speak && <><span className="dim">{tx('句后停顿')}</span>
          <EText value={l.pause === undefined ? '' : String(l.pause)} placeholder="—" onSave={(v) => set({pause: v.trim()}, '句后停顿')} render={(v) => tx('{0} 秒', v)}
            title={tx('念完这句后画面多停几秒（秒数，可写小数；空 = 不停）。这句最后一个镜头会跟着变长')} /></>}
        </div>
        <span className="pw-acts line">
          {act(tx('上移'), 'arrow-up', () => ops(e, [{op: 'move_line', id: l.id, dir: -1}], tx('上移句 {0}', lineNo(e, l.id))))}
          {act(tx('下移'), 'arrow-down', () => ops(e, [{op: 'move_line', id: l.id, dir: 1}], tx('下移句 {0}', lineNo(e, l.id))))}
          {act(tx('在下面加一句'), 'add', () => ops(e, [{op: 'add_line', after: l.id, text: tx('（新的一句）')}], tx('在 {0} 后加一句', l.id)))}
          {i > 0 && act(tx('从这一句开始分出新的一场'), 'split-vertical', () => ops(e, [{op: 'split_scene', at: l.id}], tx('从 {0} 分场', l.id)))}
          {act(tx('删除这一句'), 'trash', () => confirmBox(tx('删除这一句'), tx('删除句 {0}？（Ctrl+Z 可撤销）', lineNo(e, l.id)), tx('删除'), true).then((ok) => ok && ops(e, [{op: 'del_line', id: l.id}], tx('删除句 {0}', l.id))))}
        </span>
      </td>
      <td className="pw-see">
        {l.opens.map((q: string) => <div key={q} className="pw-q"><i className="codicon codicon-question" /> {tx('抛出：')}{e.questions[q] ?? q}</div>)}
        {l.closes.map((q: string) => <div key={q} className="pw-q ok"><i className="codicon codicon-pass" /> {tx('解开：')}{e.questions[q] ?? q}</div>)}
        {genreFields(e, 'fields').filter(([, f]) => f.kind === 'source').map(([k, f]) => (
          <div key={k} className="pw-quote-e">
            <EText className="pw-quote" value={l.raw?.[k] ?? ''} placeholder={'+ ' + tx(f.label)} onSave={(v) => set({[k]: v.replace(/^[「“"]|[」”"]$/g, ''), ...(v ? {} : {[`${k}_src`]: ''})}, f.label)}
              render={(v) => <>{tx('「')}{v}{tx('」')}</>} title={f.hint ? tx(f.hint) : undefined} />
            {l.raw?.[k] && <EText className="pw-quote-src" value={l.raw?.[`${k}_src`] ?? ''} placeholder={tx('出处')} onSave={(v) => set({[`${k}_src`]: v}, tx('{0}出处', f.label))} />}
          </div>
        ))}
        <div className="pw-shotchips">
          {l.shots.map((id: string, k: number) => {
            const run = k === l.shots.length - 1 ? (board?.n ?? 1) - 1 : 0;   // lines after this one that this shot carries on over
            const ss = e.st?.shots.find((x: any) => x.id === id);
            return isOpen(`shots:${sc.id}`) ? (
              <div key={id} data-chip={id} className={`pw-thumb ${ss && unagreed(ss) ? 'pend' : ''} ${run ? 'spans' : ''}`} onClick={(ev) => (ev.stopPropagation(), pickShot(e, sc, id))} title={tx('点击：打开这个镜头的设置，从头播放这个镜头一次') + ` · ${id}`}>
                <span><i className={`dot ${ss && !ss.notes?.length ? 'ok' : 'stale'}`} title={ss?.notes?.join(tx('；')) || tx('没有要处理的问题')} />{shotNo(e, id)} · {ss ? fmt(ss.dur) : ''}
                  {ss && unagreed(ss) && <span className="pw-pend-tag">{tx('待审')}</span>}</span>
                {ss?.approved && <span className="pw-ok-tag" title={tx('{0} 已确认', ss.approved_by ?? '')}><i className="codicon codicon-pass" /></span>}
              </div>
            ) : (
              <span key={id} data-chip={id} className={`pw-shotchip ${ss && unagreed(ss) ? 'pend' : ''} ${run ? 'spans' : ''}`} onClick={(ev) => (ev.stopPropagation(), pickShot(e, sc, id))}
                title={(ss && unagreed(ss) ? tx('待审：分镜还没同意') + ' · ' : '') + id}><i className="codicon codicon-device-camera" /> {shotNo(e, id)}{ss && unagreed(ss) && <span className="pw-pend-tag">{tx('待审')}</span>}</span>
            );
          })}
          {!l.shots.length && !board?.carried && <span className="pw-noshot">{tx('缺镜头')}</span>}
          {l.shots.length > 0 && ((board?.n ?? 1) > 1 || board?.into) && <SpanTail chip={l.shots[l.shots.length - 1]} run={board.n - 1} into={board.into} />}
        </div>
      </td>
      {board?.cell}
    </tr>
    </>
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
        <button className="icon-btn pw-max" title={tx('最大化：撑满浏览器查看和修改「{0}」', title)} onClick={(e) => (e.stopPropagation(), setMax(true))}><i className="codicon codicon-screen-full" /></button>
      </div>
      {isOpen(k) && <div className="pw-doc"><EText value={md} multiline onSave={onSave} render={(v) => <MarkdownView text={v} />} title={tx('点击修改（Markdown）')} placeholder={tx('还没有内容')} /></div>}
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
    if (dirty && !(await confirmBox(tx('还原'), tx('有没保存的修改，确定关闭？（点「取消」回去保存）'), tx('关闭，不保存'), true))) return;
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
        {dirty ? <span className="badge warn">{tx('未保存')}</span> : <span className="dim">{tx('已保存')}</span>}
        <span className="spacer" />
        <span className="seg-btns">
          <button className={mode === 'edit' ? 'on' : ''} onClick={() => setMode('edit')} title={tx('只看原文（Markdown）')}><i className="codicon codicon-edit" /></button>
          <button className={mode === 'split' ? 'on' : ''} onClick={() => setMode('split')} title={tx('左边改，右边看效果')}><i className="codicon codicon-split-horizontal" /></button>
          <button className={mode === 'read' ? 'on' : ''} onClick={() => setMode('read')} title={tx('只看排版后的效果')}><i className="codicon codicon-open-preview" /></button>
        </span>
        <button className="btn" disabled={!dirty || busy} onClick={save} title={tx('保存（Ctrl+S）；保存后能在工作台里撤销')}><i className="codicon codicon-save" />{tx('保存')}</button>
        <button className="icon-btn" title={tx('还原（Esc）')} onClick={close}><i className="codicon codicon-screen-normal" /></button>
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
  return <span className={Math.abs(off) > 0.25 ? 'warn' : 'dim'} title={tx('规划时长 → 实测')}>{tx('规划')} {fmt(plan * 30)}{has ? ` → ${fmt(real * 30)}` : ''}</span>;
}

function SegPlanCard({e, g, kmap, isOpen, toggle, ops}: {e: Episode; g: Segment; kmap: Record<string, KItem>; isOpen: (k: string) => boolean; toggle: (k: string) => void; ops: any}) {
  const k = `plan:${e.id}:${g.id}`;
  const told = new Set(g.scenes.flatMap((s) => s.refs));
  const open = !isOpen(k);
  const ids = g.plan?.ids ?? [];
  const done = ids.filter((i) => told.has(i)).length;
  const [max, setMaxS] = useState(() => docMax.k === k);
  const setMax = (on: boolean) => ((docMax.k = on ? k : null), setMaxS(on));
  const status = ids.length > 0 && <span className={done === ids.length ? 'pw-st ok' : 'warn'}>{tx('编号')} {done}/{ids.length} {tx('已写进旁白')}</span>;
  return (
    <div className="pw-plan">
      <div className="pw-plan-h" onClick={() => toggle(k)}>
        <i className={`codicon codicon-chevron-${open ? 'down' : 'right'} pw-chev`} /><i className="codicon codicon-note" />
        <b>{tx('这一段的规划')}</b><span className="dim">{tx('（故事脚本）')}</span><span className="spacer" />
        {status}
        <button className="icon-btn pw-max" title={tx('最大化：撑满浏览器查看和修改这一段的规划')} onClick={(ev) => (ev.stopPropagation(), setMax(true))}><i className="codicon codicon-screen-full" /></button>
      </div>
      {open && <PlanBody e={e} g={g} kmap={kmap} ops={ops} told={told} />}
      {max && (
        <MaxPane title={tx('{0} · 这一段的规划', g.title || '段 ' + g.id)} extra={status} onClose={() => setMax(false)}>
          <div className="docmax-plan"><PlanBody e={e} g={g} kmap={kmap} ops={ops} told={told} /></div>
        </MaxPane>
      )}
    </div>
  );
}

function PlanBody({e, g, kmap, ops, told}: {e: Episode; g: Segment; kmap: Record<string, KItem>; ops: any; told: Set<string>}) {
  const raw = g.plan?.raw ?? {};
  const ids = g.plan?.ids ?? [];
  const setPlan = (fields: any, what: string) => ops(e, [{op: 'set', kind: 'plan', id: g.id, fields}], tx('段 {0} {1}', g.id, what));
  return (
    <div className="pw-plan-b">
      {PLAN_FIELDS.map(([key, name, multi]) => (
        <div key={key} className={`pw-pf f-${name}`}><span className="pw-pf-k">{name}</span>
          <div className="pw-pf-v">
            <EText value={raw[key] ?? ''} multiline={multi} placeholder={tx('（点击填写）')} onSave={(v) => setPlan({[key]: v}, name)}
              render={key === 'ids' ? () => (
                <span className="pw-refs">{ids.map((i) => <span key={i} className={`pw-ref ${kmap[i] ? KIND_CLS[kmap[i].kind] : 'k-miss'} ${told.has(i) ? 'told' : 'untold'}`}
                  title={`${i} · ${kmap[i]?.title ?? ''}\n${told.has(i) ? tx('旁白里已经讲到') : tx('旁白里还没讲到')}`}>{told.has(i) ? '✓ ' : ''}{i}</span>)}</span>
              ) : multi ? (v) => <MarkdownView text={v} /> : undefined} />
          </div>
        </div>
      ))}
      <div className="pw-pf"><span className="pw-pf-k">{tx('规划时长')}</span>
        <div className="pw-pf-v"><EText value={raw.secs ? String(raw.secs) : ''} placeholder={tx('秒')} onSave={(v) => setPlan({secs: v.trim()}, tx('规划时长'))} render={(v) => tx('{0} 秒', v)} /></div>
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
        <span className="dim" style={{fontSize: 11.5}}>{tx('点文字直接改，改完自动保存（Ctrl+Z 可撤销）')}</span>
        <button className="icon-btn" title={tx('还原（Esc）')} onClick={() => closeRef.current()}><i className="codicon codicon-screen-normal" /></button>
      </div>
      <div className="docmax-scroll">{children}</div>
    </div>,
    document.body,
  );
}


// ---------------- 分镜 column: a box per shot, spanning the lines it covers, never across a scene ----------------

/** A template's name: library/blocks/ (sent with the series), in the page's language. */
const blockName = (t?: string) => (!t ? '' : t === 'plan' ? tx('待做') : BLOCKS[t] ? (LANG === 'en' ? BLOCKS[t].en ?? t : BLOCKS[t].zh ?? t) : t);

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
  const [col0, setCol] = useBoardCol();
  const narrow = useContext(NarrowTree);
  const col = narrow ? {...col0, open: false} : col0;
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
    const move = (m: PointerEvent) => setCol({open: true, w: Math.max(240, Math.min(900, w0 - px(m.clientX - x0)))});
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
            <td className={`pw-board ${col.open ? '' : 'closed'} ${sp.n > 1 && sp.shots.length ? 'spans' : ''}`} rowSpan={sp.n} onClick={(ev) => ev.stopPropagation()}>
              {col.open ? (
                <>
                  <div className="pw-board-grip" onPointerDown={drag} title={tx('左右拖动，调整分镜栏宽度')} />
                  <button className="icon-btn pw-board-fold" title={tx('把分镜栏收到右边')} onClick={() => setCol({...col, open: false})}><i className="codicon codicon-chevron-right" /></button>
                  {sp.n > 1 && sp.shots.length > 0 && <SpanFrame n={sp.n} onPick={() => pickShot(e, sc, sp.shots[sp.shots.length - 1])} />}
                  {sp.shots.length ? sp.shots.map((id) => <BoardBox key={id} {...{e, sc, id, pickShot}} lines={sc.lines.slice(sp.start, sp.start + sp.n)} />)
                    : <div className="pw-bbox gap"><b>{tx('缺分镜')}</b><div className="dim">{tx('这')} {sp.n} {tx('句还没有镜头')}</div></div>}
                </>
              ) : (
                <div className="pw-board-strip" title={tx('展开分镜栏')} onClick={() => setCol({...col, open: true})}>
                  {sp.shots.length ? sp.shots.map((id) => <i key={id} className={`dot ${boardDot(e, id)}`} />) : <i className="dot missing" />}
                </div>
              )}
            </td>
          ) : null;
          return <LineRow key={l.id} {...{e, sc, l, i, kmap, isOpen, sel, pickLine, pickShot, ops, act}} board={{cell, carried, n: sp?.n ?? 1, into: !!sp && !!sc.lines[sp.start + sp.n]?.carryIn}} />;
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

/** One shot over several lines: a frame from that shot's card down to the last line it covers. Only the line's last shot
 *  runs on (the shots before it on the same line stay outside the frame), so the frame starts at the last card. */
function SpanFrame({n, onPick}: {n: number; onPick: () => void}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [top, setTop] = React.useState(3);
  React.useLayoutEffect(() => {
    const td = ref.current?.parentElement;
    if (!td) return;
    const place = () => {
      const cards = td.querySelectorAll<HTMLElement>(':scope > .pw-bbox');
      const last = cards[cards.length - 1];
      if (last) setTop(Math.max(3, last.offsetTop - 4));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(td);
    return () => ro.disconnect();
  }, [n]);
  return (
    <div ref={ref} className="pw-span-frame" style={{top}} title={tx('这 {0} 句共用一个镜头', n)} onClick={onPick}>
      <span className="pw-span-n">{tx('{0} 句', n)}</span>
    </div>
  );
}

export function BoardBox({e, sc, id, pickShot, lines}: any) {
  const ss = boardOf(e, id);
  // 同意 / 意见 show at once: the episode reload behind it is a big download (~600 KB) and takes seconds,
  // and a second click on the old state would undo the first. The server's board wins once it has changed.
  const [opt, setOpt] = useState<any>(null);
  const srvKey = JSON.stringify(ss?.board ?? {});
  useEffect(() => setOpt(null), [srvKey, id]);   // (another shot in the same box: never show the last one's 同意)
  const b = opt ?? ss?.board ?? {};
  const tpl = blockName(ss?.template);
  const picture = b.picture || ss?.note || '';
  const post = (body: any) => {
    const next = {...b, ...body};
    if ('comment' in body) Object.assign(next, {comment_state: body.comment ? '待处理' : '', ...(body.comment ? {agreed: false} : {})});
    setOpt(next);
    return api.post(`/api/episodes/${e.doc.project}/${e.id}/shots/${id}/board`, body)
      .then((r: any) => { if (r?.board) setOpt(r.board); setTimeout(reload, 800); })
      .catch((err: any) => { setOpt(null); errToast(err); });
  };
  const [trOpen, setTrOpen] = useState(false);
  const [trTab, setTrTab] = useState<'block' | undefined>(undefined);
  const [hasParams, setHasParams] = useState(false);   // the block declares parameters: show 「画面」
  const [boxOpen, setBoxOpen] = useState(false);   // 积木箱: switch this shot's block
  useEffect(() => { if (ss?.template) loadEffects().then((c: any) => setHasParams(!!c.blocks?.[ss.template])).catch(() => {}); }, [ss?.template]);
  const comment = async () => {
    const v = await ask(tx('对镜头 {0} 的意见', shotNo(e, id)), [{name: 'c', label: tx('准备怎么改？（会发到 AI 对话里，改完标成已处理）'), value: b.comment ?? '', multiline: true}], tx('发送'));
    if (v) post({comment: v.c});
  };
  const row = (k: string, v?: string) => (v ? <div className="pw-brow"><span className="pw-bk">{k}</span><span>{v}</span></div> : null);
  return (
    <div className={`pw-bbox ${b.agreed ? 'agreed' : ''}`} onClick={(ev) => (ev.stopPropagation(), pickShot(e, sc, id))} title={tx('点击：从头播放这个镜头一次')}>
      <div className="pw-bhead">
        <b title={tx('镜头编号：段号-段内第几个（插入镜头后会变）')}>{shotNo(e, id)}</b><span className="dim pw-sid" title={tx('内部 ID（文件名，不变）')}>{id}</span>{ss ? <button className="pw-tpl" onClick={(ev) => (ev.stopPropagation(), setBoxOpen(true))} title={tx('画面积木：点击从积木箱换一块')}>{tpl} ▾</button> : <span className="dim">{tpl}</span>}{boxOpen && <span onClick={(ev) => ev.stopPropagation()}><BlockBox project={e.doc.project} genre={e.genre} shot={{p: e.doc.project, e: e.id, sid: id, no: shotNo(e, id), cur: ss?.template}} onClose={() => setBoxOpen(false)} /></span>}
        {(b.size || b.move) && <span className="dim">· {[b.size, b.move].filter(Boolean).join(' · ')}</span>}
        <span className="spacer" />
        {!b.agreed && <span className="pw-pend-tag" title={tx('分镜还没「同意」')}>{tx('待审')}</span>}
        {b.status && <span className={`pw-bstat s-${b.status}`}>{b.status}</span>}
        {ss && <span className="dim">{fmt(ss.dur)}</span>}
      </div>
      {row(tx('画面'), picture)}
      {row(tx('动作'), b.action)}
      {row(tx('屏幕'), b.screen)}
      {row(tx('声音'), [b.sound, (() => { const t = ss?.spec?.transition; const k = typeof t === 'string' ? t : t?.kind; return k && k !== 'cut' ? tx('转场 {0}', k) : ''; })()].filter(Boolean).join(' · '))}
      {row(tx('素材'), b.asset)}
      {!picture && <div className="dim">{tx('（还没写分镜）')}</div>}
      {b.comment && <div className={`pw-bcomment ${b.comment_state === '已处理' ? 'done' : ''}`}><i className="codicon codicon-comment" /> {b.comment}<span className="dim"> · {b.comment_state || tx('待处理')}</span></div>}
      <div className="pw-bacts" onClick={(ev) => ev.stopPropagation()}>
        <button className={`pw-shot-ok ${b.agreed ? 'on' : ''}`} onClick={() => post({agreed: !b.agreed})} title={b.agreed ? tx('{0} 已同意；点击取消', b.agreed_by ?? '') : tx('这个分镜可以，照此做')}>
          <i className="codicon codicon-check" /> {b.agreed ? tx('已同意') : tx('同意')}</button>
        <button className="pw-shot-ok" onClick={comment}><i className="codicon codicon-edit" /> {b.comment ? tx('改意见') : tx('写意见')}</button>
        {ss && hasParams && <button className="pw-shot-ok" onClick={() => (setTrTab('block'), setTrOpen(true))} title={tx('改这块画面积木自己的参数：机位、动作时刻、显示的内容')}>
          <i className="codicon codicon-symbol-misc" /> {tx('画面')}</button>}
        {ss && <button className="pw-shot-ok" onClick={() => (setTrTab(undefined), setTrOpen(true))} title={tx('从特效库选：转场、画面文字、背景氛围')}>
          <i className="codicon codicon-sparkle" /> {tx('特效')}{trKind(ss.spec?.transition) !== 'cut' ? ` · ${trKind(ss.spec?.transition)}` : ''}</button>}
        {trOpen && <EffectsPicker p={e.doc.project} e={e.id} sid={id} no={shotNo(e, id)} tab0={trTab} span={ss ? {from: ss.from, dur: ss.dur} : undefined} onClose={() => setTrOpen(false)} />}
        {ss && <button className={`pw-shot-ok ${ss.approved ? 'on' : ss.approved_stale ? 'stale' : ''}`}
          title={ss.approved ? tx('{0} 已确认画面；点击取消', ss.approved_by ?? '') : ss.approved_stale ? tx('确认之后镜头又改过，看过后再确认一次') : tx('做出来的画面在预览里看过，没问题')}
          onClick={() => approveShot(e, id, ss.approved ? null : ss.fp)}>
          <i className={`codicon codicon-${ss.approved ? 'pass-filled' : 'pass'}`} /> {ss.approved ? tx('已确认') : ss.approved_stale ? tx('重新确认') : tx('确认这一镜')}</button>}
        <span className="dim">{lines.length > 1 ? `${lines[0].id}–${lines[lines.length - 1].id}` : lines[0]?.id}</span>
      </div>
    </div>
  );
}
