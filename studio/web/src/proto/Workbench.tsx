// The 工作台: one page for every level (系列 → 集 → 段 → 场 → 句 → 镜头), a shared preview / canvas,
// three views (讲述顺序 / 因果链 / 历史时间) and a layout switch. Every text is editable in place; edits save at once and can be undone (see edit.tsx).
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {EpStatus} from '../api';
import {EpisodePlayer, SoundNote} from '../lazy';
import {STEP} from '../step';
import {projTick, subscribe} from '../api';
import {errToast, setWbWhere, toast} from '../ui';
import {Episode, fmt, KItem, loadSeries, Scene, Series, yearLabel} from './model';
import {doUndo, setReload, useUndo, playhead} from './edit';
import {KIND_CLS, NarrowTree, StoryTree} from './Tree';
import {Timeline, TlObj} from './Timeline';
import {Props} from './Side';
import {PreviewEdit} from './PreviewEdit';
import {BlockBox} from './BlockBox';
import './proto.css';
import {tx} from '../i18n';
import {shotNo, findShot, lineNo, findLine} from './shotno';

type View = 'story' | 'chain' | 'history';
type Layout = 'auto' | 'portrait' | 'landscape';
type Sel = {ep: string; scene?: string; line?: string; shot?: string} | null;
const DEPTHS = [tx('集'), tx('段'), tx('场'), tx('句'), tx('镜头')] as const;

export function Workbench({project}: {project: string}) {
  const [S, setS] = useState<Series | null>(null);
  const [view, setView] = useState<View>('story');
  const [layout, setLayout] = useState<Layout>(() => (localStorage.getItem('pw-layout') as Layout) || 'auto');
  // what is open in the tree is remembered per project (a reload comes back the same)
  const [open, setOpen] = useState<Set<string>>(() => {
    try { const v = JSON.parse(localStorage.getItem(`pw-open:${project}`) || 'null'); if (Array.isArray(v)) return new Set(v); } catch { /* default */ }
    return new Set(['series', 'ep:ep01']);
  });
  useEffect(() => localStorage.setItem(`pw-open:${project}`, JSON.stringify([...open])), [open]);
  const [sel, setSel] = useState<Sel>(null);
  const [silent, setSilent] = useState(false);
  const [selObj, setSelObj] = useState<TlObj | null>(null);   // the timeline's selected object (dragged on the preview)
  // 写作: the whole series tree (planning, writing, review); 剪辑: an outline + the selected thing's properties beside the timeline
  const [host, setHost] = useState<HTMLDivElement | null>(null);   // where the timeline draws its selected item's settings
  // the properties column (right of the tree): open while something is selected (a shot, or an item on the tracks), unless closed
  const [tlHas, setTlHas] = useState(false);
  const [ppClosed, setPpClosed] = useState(false);
  const [ppW, setPpW] = useState(() => Number(localStorage.getItem('pw-pp-w')) || 440);
  // the preview's share of the preview + tracks column (the divider between them can be dragged)
  const [pvSplit, setPvSplit] = useState(() => Number(localStorage.getItem('pw-pv')) || 0.55);
  const [stH, setStH] = useState(800);   // the preview + tracks column's height
  const pvBox = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  // the preview + timeline column's share of the window (its height when portrait, its width when landscape)
  const [split, setSplit] = useState(() => Number(localStorage.getItem('pw-split2')) || 0.6);
  const [size, setSize] = useState({w: 1200, h: 800});
  const [histEp, setHistEp] = useState('ep01');
  const box = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const [boxAll, setBoxAll] = useState(false);   // 积木箱, browsing
  const [rate, setRate] = useState(() => Number(localStorage.getItem('pv-rate')) || 1);   // 倍速预览
  const [light, setLight] = useState(() => localStorage.getItem('pv-light') !== 'off');   // 预览开不开光（导出总是按镜头写的光）
  (window as any).__pv = playerRef; // for debugging the preview from the console
  const loop = useRef<{from: number; to: number} | null>(null);
  const once = useRef<number | null>(null);   // a picked shot plays once: pause at this frame (its end)
  // what the preview is limited to, for the line under it (a looped line; else the range: a scene, a segment)
  const [loopLbl, setLoopLbl] = useState<string | null>(null);
  const setLoop = (v: {from: number; to: number} | null, label = '') => ((loop.current = v), setLoopLbl(v ? label : null));
  // what the preview is limited to: a scene, a whole segment, or (null) the whole episode
  const [range, setRange] = useState<{from: number; to: number; label: string; play?: boolean} | null>(null);
  const rangeRef = useRef<{from: number; to?: number} | null>(null);
  rangeRef.current = range as any;
  /** player frame (relative to the range) for an episode frame (30 fps) */
  const pf = (f: number) => Math.max(0, Math.round((f - (rangeRef.current?.from ?? 0)) / STEP));
  const rangeEp = useRef<string | undefined>(undefined);
  useEffect(() => { // a range belongs to one episode: drop it when another episode is picked
    if (rangeEp.current && sel?.ep && sel.ep !== rangeEp.current) setRange(null);
    rangeEp.current = sel?.ep;
  }, [sel?.ep]);

  const U = useUndo(project);
  const reload = useRef(() => {});
  const seq = useRef(0);
  const load = () => {
    const n = ++seq.current;
    void loadSeries(project).then((x) => n === seq.current && setS(x)).catch(errToast);   // (an older answer never wins)
  };
  // a save, its status update and the file watcher arrive within moments of each other: one reload for all of them
  const timer = useRef<any>(null);
  reload.current = () => (clearTimeout(timer.current), timer.current = setTimeout(load, 250));
  useEffect(() => {
    load();
    setReload(() => reload.current());
    // re-read when this project's files change elsewhere (AI, editor, another window) or its status changes
    let last = projTick(project);
    const un = subscribe(() => {
      const now = projTick(project);
      if (now !== last) {
        last = now;
        reload.current();
      }
    });
    return () => (un(), clearTimeout(timer.current));
  }, [project]);
  // the explorer's project row opens the workbench with the settings showing
  // the explorer (and the old links) open things here: the settings, an episode, or a shot
  const focusRef = useRef<(f: any) => boolean>(() => false);
  useEffect(() => {
    const show = () => {
      const raw = sessionStorage.getItem(`wb-focus:${project}`);
      if (!raw) return;
      let f: any = raw;
      try { f = JSON.parse(raw); } catch { /* old plain value */ }
      if (focusRef.current(f)) sessionStorage.removeItem(`wb-focus:${project}`);
    };
    show();
    const t = setInterval(show, 400);  // until the project has loaded
    window.addEventListener('wb-focus', show);
    return () => (clearInterval(t), window.removeEventListener('wb-focus', show));
  }, [project]);
  // tell the AI chat where we are: 周朝的历史 / 上集 / 第 4 场 / 句 02-3
  useEffect(() => {
    if (!S) return;
    const e = sel ? S.episodes.find((x) => x.id === sel.ep) : null;
    const sc = e && sel?.scene ? e.scenes.find((x) => x.id === sel.scene) : null;
    const parts = [S.title, e && (e.title || e.id), sc && (sc.no ? tx('第 {0} 场', sc.no) : tx('未分场')), sel?.line && tx('句 {0}', lineNo(e, sel.line)), sel?.shot && tx('镜头 {0}', shotNo(e, sel.shot))];
    setWbWhere(project, {episode: e?.id, scene: sc?.sid ?? undefined, line: sel?.line, shot: sel?.shot, label: parts.filter(Boolean).join(' / ')});
  }, [S, sel]);
  // Ctrl+Z / Ctrl+Shift+Z (Ctrl+Y): inside a text box the browser's own undo applies
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || (e.target as HTMLElement)?.isContentEditable) return;
      if (!(e.target as HTMLElement)?.closest?.('.pw') && document.activeElement !== document.body) return;
      const key = e.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        doUndo(key === 'y' || e.shiftKey, () => reload.current());
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => localStorage.setItem('pw-layout', layout), [layout]);
  // the properties column opening narrows the tree and its rows grow taller: bring the selected line back into view
  useEffect(() => {
    if (!sel?.line) return;
    const t = setTimeout(() => box.current?.querySelector(`.pw-content [data-k="line:${sel.ep}:${sel.line}"]`)?.scrollIntoView({block: 'center'}), 120);
    return () => clearTimeout(t);
  }, [ppClosed, tlHas, sel?.shot]);
  useEffect(() => {
    if (!stageRef.current) return;
    const ro = new ResizeObserver(([e]) => setStH((e.target as HTMLElement).clientHeight));
    ro.observe(stageRef.current);
    return () => ro.disconnect();
  }, [!!S]);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setSize({w: (e.target as HTMLElement).clientWidth, h: (e.target as HTMLElement).clientHeight}));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [!!S]);
  // keep the preview inside the selected scene
  useEffect(() => {
    const t = setInterval(() => {
      const p = playerRef.current, l = loop.current;
      if (!p || !p.isPlaying?.()) return;
      const f = p.getCurrentFrame() * STEP + (rangeRef.current?.from ?? 0);
      if (once.current !== null && f >= once.current - 1) { once.current = null; p.pause(); return; }
      if (l && f >= l.to) p.seekTo(pf(l.from));
    }, 150);
    return () => clearInterval(t);
  }, []);

  // the episode frame (30 fps) at the preview's playhead, and seeking to one (leaving a part-only range when outside it)
  // (the preview may run at fewer frames: right after a seek, report the exact frame asked for, so the timeline's playhead lands
  // where it was clicked and not up to a frame off)
  const want = useRef<{f: number; t: number} | null>(null);
  const getFrame = useRef(() => {
    const p = playerRef.current;
    if (!p) return 0;
    const g = p.getCurrentFrame() * STEP + (rangeRef.current?.from ?? 0), w = want.current;
    if (w && (Date.now() - w.t < 600 || (!p.isPlaying?.() && Math.abs(w.f - g) <= 2))) return w.f;
    want.current = null;
    return g;
  }).current;
  playhead.frame = getFrame;
  const isPlaying = useRef(() => !!playerRef.current?.isPlaying?.()).current;
  const seek = (f: number) => {
    want.current = {f, t: Date.now()};
    // a jump out of the looped line (picking another shot, clicking the timeline) ends that loop; before, the loop
    // pulled the playhead straight back, so the click seemed to do nothing
    const lp = loop.current;
    if (lp && (f < lp.from || f >= lp.to)) setLoop(null);
    once.current = null;
    const r = rangeRef.current as any;
    if (r && (f < r.from || f >= (r.to ?? Infinity))) {
      setLoop(null);
      setRange(null);
      rangeRef.current = null;
      setTimeout(() => playerRef.current?.seekTo(Math.max(0, Math.round(f / STEP))), 120);
    } else playerRef.current?.seekTo(pf(f));
  };
  playhead.seek = seek;
  const kmap = useMemo(() => Object.fromEntries((S?.knowledge ?? []).map((k) => [k.id, k])), [S]);
  const epCur = S ? S.episodes.find((e) => e.id === (sel?.ep ?? 'ep01')) ?? S.episodes[0] : null;
  const quiet = useQuiet(epCur?.st ?? null, silent);
  if (!S) return <div className="dim" style={{padding: 20}}>{tx('正在读取项目…')}</div>;

  const portrait = layout === 'portrait' || (layout === 'auto' && size.h > size.w);
  const ep: Episode = epCur ?? {id: '', title: tx('还没有剧集'), total: 0, target: 0, st: null, doc: {}, segments: [], scenes: [], questions: {}, version: ''};
  const scene = sel?.scene ? ep.scenes.find((s) => s.id === sel.scene) : undefined;
  const isOpen = (k: string) => open.has(k);
  const toggle = (k: string) => setOpen((o) => {
    const n = new Set(o);
    n.has(k) ? n.delete(k) : n.add(k);
    return n;
  });
  const expandTo = (d: number) => {
    const n = new Set(['series', ...['settings', 'flow'].filter((k) => open.has(k))]);
    for (const e of S.episodes) {
      if (d >= 1) n.add(`ep:${e.id}`);
      for (const g of e.segments) {
        if (d >= 2) n.add(`seg:${e.id}:${g.id}`);
        for (const sc of g.scenes) {
          if (d >= 3) n.add(`sc:${sc.id}`);
          if (d >= 4) n.add(`shots:${sc.id}`);
        }
      }
    }
    setOpen(n);
  };
  /** A flow-chart node was clicked: open that place in the tree and scroll to it (no new page). */
  const goTo = (key: string, ep?: string, scrollTo?: string) => {
    const step = key.split('.').pop()!;
    const add = new Set(open);
    add.add('series');
    let target = '';
    if (step === 'settings') (add.add('settings'), (target = 'settings'));
    else if (step === 'knowledge') (add.add('doc:knowledge'), (target = 'doc:knowledge'));
    else if (step === 'story') (add.add('doc:main'), (target = 'doc:main'));
    else if (ep) {
      const e = S!.episodes.find((x) => x.id === ep);
      target = `ep:${ep}`;
      add.add(target);
      const depth = {segments: 1, scenes: 2, lines: 3, shots: 4, review: 4, export: 0}[step] ?? 0;
      for (const g of e?.segments ?? []) {
        if (depth >= 1) add.add(`seg:${ep}:${g.id}`);
        for (const sc of g.scenes) {
          if (depth >= 3) add.add(`sc:${sc.id}`);
          if (depth >= 4) add.add(`shots:${sc.id}`);
        }
      }
      if (e) setSel({ep});
    }
    setOpen(add);
    setTimeout(() => box.current?.querySelector(`.pw-content [data-k="${scrollTo ?? target}"]`)?.scrollIntoView(scrollTo ? {block: 'center'} : {block: 'start', behavior: 'smooth'}), 250);
  };
  focusRef.current = (f: any) => {
    if (!S) return false;
    if (f === 'settings') {
      goTo('settings');
      return true;
    }
    const e = S.episodes.find((x) => x.id === f?.ep);
    if (!e) return true;
    if (!f.shot && !f.line) {
      goTo(`${e.id}.scenes`, e.id);
      return true;
    }
    const shot = f.shot ? e.st?.shots.find((x) => x.id === f.shot) : {line: f.line};
    const sc = e.scenes.find((x) => x.lines.some((l) => l.id === shot?.line));
    if (!sc) return true;
    // open only the way to this shot (its segment and scene); other scenes of the episode close, like an accordion
    const add = new Set([...open].filter((k) => !(k.startsWith('sc:') || k.startsWith('shots:') || k.startsWith(`seg:${e.id}:`))));
    for (const k of ['series', `ep:${e.id}`, `seg:${e.id}:${sc.seg}`, `sc:${sc.id}`, `shots:${sc.id}`]) add.add(k);
    setOpen(add);
    setSel({ep: e.id, scene: sc.id, line: shot!.line, ...(f.shot ? {shot: f.shot} : {})});
    setTimeout(() => box.current?.querySelector(`.pw-content [data-k="line:${e.id}:${shot!.line}"]`)?.scrollIntoView({block: 'center'}), 250);
    return true;
  };
  const play = (e: Episode, from: number, to: number, label = '') => {
    setLoop(null); // the player itself loops over the range
    // the player is remounted for the new range and starts by itself (autoPlay); if it was already showing this range, restart it
    const same = rangeRef.current && rangeRef.current.from === from && range?.to === to;
    setRange({from, to, label, play: true});
    if (same) setTimeout(() => (playerRef.current?.seekTo(0), playerRef.current?.play()), 50);
  };
  const pickScene = (e: Episode, sc: Scene) => {
    setSel({ep: e.id, scene: sc.id});
    setOpen((o) => new Set([...o, 'series', `ep:${e.id}`, `seg:${e.id}:${sc.seg}`, `sc:${sc.id}`]));
    // only select: load the scene into the preview, paused at its start; the ▶ on the row plays it
    setLoop(null);
    setRange({from: sc.from, to: sc.to, label: tx('第 {0} 场', sc.no)});
  };
  const playScene = (e: Episode, sc: Scene) => {
    setSel({ep: e.id, scene: sc.id});
    play(e, sc.from, sc.to, tx('第 {0} 场', sc.no));
  };
  /** Play the whole episode from the start (and stop limiting the preview to a scene or segment). */
  const playEp = (e: Episode) => {
    setSel({ep: e.id});
    setLoop(null);
    setRange(null);
    setTimeout(() => (playerRef.current?.seekTo(0), playerRef.current?.play()), 300);
  };
  /** Play a whole segment (all its scenes back to back), looping over the segment. */
  const playSeg = (e: Episode, segId: string) => {
    const g = e.segments.find((x) => x.id === segId);
    const scs = e.scenes.filter((x) => x.seg === segId && x.lines.length);
    if (!g || !scs.length) return;
    setSel({ep: e.id, scene: scs[0].id});
    setOpen((o) => new Set([...o, 'series', `ep:${e.id}`, `seg:${e.id}:${segId}`]));
    play(e, scs[0].from, scs[scs.length - 1].to, tx('整段：{0}', g.title));
  };
  const pickLine = (e: Episode, sc: Scene, lineId: string) => {
    setSel({ep: e.id, scene: sc.id, line: lineId});
    const l = sc.lines.find((x) => x.id === lineId)!;
    setLoop({from: l.from, to: l.to}, tx('句 {0}', lineNo(e, l.id)));
    setRange({from: sc.from, to: sc.to, label: tx('第 {0} 场', sc.no)});
    rangeRef.current = {from: sc.from};
    setTimeout(() => playerRef.current?.seekTo(pf(l.from)), 150);
  };
  const pickShot = (e: Episode, sc: Scene, shot: string) => {
    setSel({ep: e.id, scene: sc.id, shot});
    setPpClosed(false);
    const s = e.st?.shots.find((x) => x.id === shot);
    if (s && e.id === ep.id) {
      // play this shot once from its start, then stop (no looping: that is for a picked line)
      setLoop(null);
      seek(s.from);
      once.current = s.from + s.dur;
      setTimeout(() => playerRef.current?.play(), 200);
    }
  };
  const dragSplit = (ev: React.MouseEvent) => {
    ev.preventDefault();
    const r = box.current!.getBoundingClientRect();
    const move = (m: MouseEvent) => {
      const k = portrait ? (m.clientY - r.top) / r.height : (m.clientX - r.left) / r.width;
      setSplit(Math.max(0.25, Math.min(0.85, k)));
      localStorage.setItem('pw-split2', String(Math.max(0.25, Math.min(0.85, k))));
    };
    const up = () => (window.removeEventListener('mousemove', move), window.removeEventListener('mouseup', up));
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const st = ep.st;

  const preview = (
    <div className="pw-preview">
      {(
        <>
          {quiet && quiet.lines.length ? <div className="pv-wrap"><EpisodePlayer st={quiet} blocks playerRef={playerRef} range={range} rate={rate} light={light} /><SoundNote st={quiet} />
             <select className="pv-rate" value={rate} onChange={(e) => { const r = Number(e.target.value); setRate(r); localStorage.setItem('pv-rate', String(r)); }} title={tx('预览倍速（声音跟着变快，音调不变）')}>
               {[1, 1.25, 1.5, 2, 3].map((r) => <option key={r} value={r}>{r === 1 ? tx('1× 正常') : `${r}×`}</option>)}
             </select>
             <button className={`pv-light ${light ? 'on' : ''}`} onClick={() => { setLight(!light); localStorage.setItem('pv-light', light ? 'off' : 'on'); }}
               title={tx('预览里开不开光照预设（阴影、环境光）。关掉更流畅；导出不受影响')}><i className="codicon codicon-lightbulb" /> {light ? tx('光照 开') : tx('光照 关')}</button>
             <PreviewEdit project={project} episode={ep.id} obj={selObj} getFrame={getFrame} /></div> :
           !st && ep.doc?.status_error ? <div className="card pw-novid pw-sterr"><b><i className="codicon codicon-error" /> {tx('这一集的状态算不出来，所以分镜、时间和预览都是空的')}</b>
             <div className="dim">{tx('原因：')}{ep.doc.status_error}</div>
             <div className="dim">{tx('打开左边的「任务队列」能看到完整的出错信息；把它发到 AI 对话里，或者截图给维护的人。')}</div></div> :
           !st ? <div className="card dim pw-novid"><i className="codicon codicon-loading codicon-modifier-spin" /> {tx('正在计算这一集的状态（配音、时间轴）。第一次打开、刚导入的项目要等一会儿，算完分镜和预览就出来了')}</div> :
           <div className="card dim pw-novid">{ep.id ? tx('这一集还没有旁白，写了旁白就能在这里预览') : tx('还没有剧集')}</div>}
          {quiet && quiet.lines.length > 0 && (loopLbl || range) && (
            <div className="pv-loopbar">
              <i className="codicon codicon-sync" /> {tx('正在循环：{0}', loopLbl ?? range?.label ?? '')}
              <span className="spacer" />
              <button className="btn secondary" onClick={() => playEp(ep)} title={tx('从头播放整集（也取消只播某一句、某一场、某一段）')}><i className="codicon codicon-close" /> {tx('播整集')}</button>
            </div>
          )}
        </>
      )}
    </div>
  );
  /** drag a divider: k(m) gives the new value from the mouse event; set stores it */
  const dragWith = (ev: React.MouseEvent, k: (m: MouseEvent) => void) => {
    ev.preventDefault();
    const up = () => (window.removeEventListener('mousemove', k), window.removeEventListener('mouseup', up));
    window.addEventListener('mousemove', k);
    window.addEventListener('mouseup', up);
  };
  const dragPv = (ev: React.MouseEvent) => dragWith(ev, (m) => {
    const r = stageRef.current!.getBoundingClientRect();
    const v = Math.max(0.2, Math.min(0.85, (m.clientY - r.top) / r.height));
    setPvSplit(v); localStorage.setItem('pw-pv', String(v));
  });
  const dragPp = (ev: React.MouseEvent) => {
    const x0 = ev.clientX, w0 = ppW, k = box.current ? box.current.getBoundingClientRect().width / Math.max(1, box.current.clientWidth) : 1;
    dragWith(ev, (m) => {
      const v = Math.max(280, Math.min(900, w0 - (m.clientX - x0) / k));
      setPpW(v); localStorage.setItem('pw-pp-w', String(v));
    });
  };
  const hasTl = !!(st && st.lines.length > 0);
  const ppOpen = !ppClosed && (tlHas || !!sel?.shot);
  // landscape with the properties column open: the preview column gives way so the tree (TREE_MIN) and the properties
  // (PP_MIN) both fit; closing the properties brings the dragged split back
  const TREE_MIN = 480, PP_MIN = 330;
  const sp = !portrait && ppOpen ? Math.max(0.3, Math.min(split, (size.w - TREE_MIN - PP_MIN) / Math.max(1, size.w))) : split;
  const rightW = portrait ? size.w : (1 - sp) * size.w;
  // the preview fills its box: its width follows from the height left after its bars (no scrollbar)
  const stageW = portrait ? size.w : sp * size.w;
  // the divider sets how high the preview may be; its width follows (16:9 under its 40 px bar), and when the width
  // limits it the box shrinks to the picture: the tracks get the rest, no empty band under the preview
  const pvMax = hasTl ? pvSplit * stH : stH;
  const pvW = Math.max(240, Math.min(stageW - 24, ((pvMax - 44) * 16) / 9));
  const ppWide = Math.max(260, Math.min(ppW, rightW - TREE_MIN - 4));
  const stage = (
    <div className="pw-stage" ref={stageRef} style={portrait ? {flex: `0 0 ${split * 100}%`, minHeight: 0} : {flex: `0 0 ${sp * 100}%`, minWidth: 0}}>
      <div className="pw-pvbox" ref={pvBox} style={{...(hasTl ? {flex: '0 0 auto', maxHeight: pvMax} : {flex: 1}), ['--pv-h' as any]: `${Math.max(160, pvMax - 24)}px`}}>
        <div style={{width: '100%', maxWidth: pvW + 24, margin: '0 auto'}}>{preview}</div>
      </div>
      {hasTl && <div className="pw-sash h" onMouseDown={dragPv} title={tx('上下拖动，调整预览和轨道的高度')} />}
      {hasTl && st &&
        <Timeline silent={silent} onSilent={setSilent} project={project} ep={ep} st={st} getFrame={getFrame} isPlaying={isPlaying} seek={seek} selShot={sel?.shot} onSelect={setSelObj}
          onPickShot={(id, f) => { focusRef.current({ep: ep.id, shot: id}); setPpClosed(false); const s = st.shots.find((x) => x.id === id); if (s) seek(f ?? s.from); }}
          onPickLine={(id) => focusRef.current({ep: ep.id, line: id})}
          inspectorHost={ppOpen ? host : null} onTouch={() => setPpClosed(false)} onHasSel={setTlHas} />}
    </div>
  );
  const tree = (
    <div className={`pw-content ${ppOpen ? 'pw-narrow' : ''}`}>
      {view === 'story' && <StoryTree S={S} kmap={kmap} isOpen={isOpen} toggle={toggle} sel={sel} pickScene={pickScene} pickLine={pickLine} pickShot={pickShot} goTo={goTo} playSeg={playSeg} playEp={playEp} playScene={playScene} />}
      {view === 'chain' && <ChainView S={S} pickScene={pickScene} sel={sel} kmap={kmap} />}
      {view === 'history' && <HistoryView S={S} ep={histEp} setEp={setHistEp} pickScene={pickScene} sel={sel} />}
    </div>
  );
  const content = (
    <div className="pw-right">
      <NarrowTree.Provider value={ppOpen}>{tree}</NarrowTree.Provider>
      {ppOpen && <>
        <div className="pw-sash v" onMouseDown={dragPp} title={tx('左右拖动，调整属性栏宽度')} />
        <div className="pw-props" style={{flex: `0 0 ${ppWide}px`}}>
          <Props S={S} ep={ep} sel={sel} setHost={setHost} onClose={() => setPpClosed(true)} />
        </div>
      </>}
    </div>
  );

  return (
    <div className="pw">
      <div className="toolbar pw-toolbar">
        <span className="title">{S.title}</span>
        <button className="pw-tog" onClick={() => setBoxAll(true)} title={tx('积木箱：所有画面积木，按货架找')}><i className="codicon codicon-symbol-misc" /> {tx('积木箱')}</button>
        {boxAll && <BlockBox project={S.id} genre={S.genre} onClose={() => setBoxAll(false)} />}
        <span className="seg-btns pw-undo">
          <button disabled={!U.undo.length || U.busy} onClick={() => doUndo(false, () => reload.current())}
            title={U.undo.length ? tx('撤销：{0}（Ctrl+Z）', U.undo[U.undo.length - 1].label) : tx('撤销（没有可以撤销的修改）')}><i className="codicon codicon-discard" /></button>
          <button disabled={!U.redo.length || U.busy} onClick={() => doUndo(true, () => reload.current())}
            title={U.redo.length ? tx('重做：{0}（Ctrl+Shift+Z）', U.redo[U.redo.length - 1].label) : tx('重做（没有可以重做的修改）')}><i className="codicon codicon-redo" /></button>
        </span>
        <input className="pw-jump" placeholder={tx('跳到镜头 2-05')} title={tx('镜头编号（2-05、2-5）、「句 2-05」、内部 ID，或旁白里的几个字，回车跳过去')}
          onKeyDown={(ev) => {
            if (ev.key !== 'Enter') return;
            const q = (ev.target as HTMLInputElement).value.trim();
            if (!q) return;
            // 句 2-5 → that line; else a shot number or id; else the first line whose narration contains the words
            const lq = q.match(/^(句|l|line)\s*(.+)$/i);
            if (lq) {
              const lid = findLine(ep, lq[2]);
              if (!lid) return void toast(tx('没找到句子：{0}', q));
              focusRef.current({ep: ep.id, line: lid});
              const ln = ep.scenes.flatMap((sc) => sc.lines).find((l) => l.id === lid);
              if (ln) seek(ln.from);
              return;
            }
            let id = findShot(ep, q);
            if (!id) id = ep.scenes.flatMap((sc) => sc.lines).find((l) => l.shots?.length && l.text.includes(q))?.shots[0] ?? null;
            if (!id) return void toast(tx('没找到镜头：{0}', q));
            focusRef.current({ep: ep.id, shot: id});
            setPpClosed(false);
            const s = ep.st?.shots.find((x) => x.id === id);
            if (s) seek(s.from);
          }} />
        <span className="dim pw-last" title={tx('最近一次修改（已保存）')}>{U.undo.length > 0 ? tx('已保存：{0}', U.undo[U.undo.length - 1].label) : ''}</span>
        <span className="seg-btns">
          {([['story', tx('讲述顺序：系列 → 集 → 段 → 场 → 句，按观众听到的顺序'), 'list-tree'], ['chain', tx('因果链：知识地图里的每条链，在旁白里讲到了哪'), 'type-hierarchy'],
            ['history', tx('历史时间：横轴是讲述时间，纵轴是历史年代，看倒叙和跳跃'), 'graph-line']] as const).map(([k, l, i]) => (
            <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)} title={l}><i className={`codicon codicon-${i}`} /></button>
          ))}
        </span>
        {view === 'story' && (
          <Pop icon="unfold" title={tx('一键展开到某一层')}>
            {(close) => DEPTHS.map((d, i) => (
              <div key={d} className="pw-pop-item" onClick={() => (expandTo(i), close())}>
                <b className="pw-lv">{d}</b><span className="dim">{[tx('只看每一集'), tx('看每集分几段'), tx('读大纲（每场讲什么）'), tx('读全部旁白'), tx('连镜头一起看')][i]}</span>
              </div>
            ))}
          </Pop>
        )}
        <Pop icon={layout === 'portrait' ? 'layout-panel' : layout === 'landscape' ? 'layout-sidebar-right' : 'layout'} title={tx('布局：{0}', {auto: '自动', portrait: '竖屏（预览在上）', landscape: '横屏（预览在右）'}[layout])}>
          {(close) => ([['auto', tx('自动'), tx('窗口高大于宽时上下排，否则左右排'), 'layout'], ['portrait', tx('竖屏'), tx('预览在上，剧本在下'), 'layout-panel'],
            ['landscape', tx('横屏'), tx('剧本在左，预览在右'), 'layout-sidebar-right']] as const).map(([k, l, h, i]) => (
            <div key={k} className={`pw-pop-item ${layout === k ? 'on' : ''}`} onClick={() => (setLayout(k), close())}>
              <i className={`codicon codicon-${i}`} /><b>{l}</b><span className="dim">{h}</span>{layout === k && <i className="codicon codicon-check pw-pop-ok" />}
            </div>
          ))}
        </Pop>
      </div>
      <div ref={box} className={`pw-body ${portrait ? 'portrait' : 'landscape'}`}>
        {/* 剪映 layout: preview over the timeline; the series tree below them (portrait) or on the right (landscape) */}
        {stage}
        <div className={`pw-sash ${portrait ? 'h' : 'v'}`} onMouseDown={dragSplit} />
        {content}
      </div>
    </div>
  );
}

/** An icon button that opens a small menu below it; a click outside closes it. */
function Pop({icon, title, children}: {icon: string; title: string; children: (close: () => void) => React.ReactNode}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const f = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', f);
    document.addEventListener('keydown', k);
    return () => (document.removeEventListener('mousedown', f), document.removeEventListener('keydown', k));
  }, [open]);
  return (
    <span className="pw-pop" ref={ref}>
      <button className={`pw-pop-btn ${open ? 'on' : ''}`} title={title} onClick={() => setOpen(!open)}>
        <i className={`codicon codicon-${icon}`} /><i className="codicon codicon-chevron-down pw-pop-chev" />
      </button>
      {open && <div className="pw-pop-menu">{children(() => setOpen(false))}</div>}
    </span>
  );
}

function useQuiet(st: EpStatus | null, silent: boolean) {
  return useMemo(() => {
    if (!st || !silent) return st;
    return {...st, preview_audio: null, lines: st.lines.map((l) => ({...l, audio: null})), shots: st.shots.map((s) => ({...s, spec: {...s.spec, subtitle: null}}))};
  }, [st, silent]);
}

function SegBar({ep, cur, onPick}: {ep: Episode; cur?: Scene; onPick: (s: Scene) => void}) {
  const T = Math.max(1, ep.total);
  return (
    <div className="pw-segbar">
      {ep.segments.map((g) => (
        <div key={g.id} className="pw-segbar-seg" style={{width: `${(100 * (g.to - g.from)) / T}%`}} title={tx('{0}：{1}', g.title, g.goal)}>
          <div className="pw-segbar-scenes">
            {g.scenes.map((s) => (
              <i key={s.id} className={`r-${s.role} ${cur?.id === s.id ? 'cur' : ''}`} style={{flex: s.to - s.from}} onClick={() => onPick(s)} title={tx('第 {0} 场 [{1}] {2}', s.no, s.role, s.point)} />
            ))}
          </div>
          <span>{g.title}</span>
        </div>
      ))}
    </div>
  );
}

function SceneInfo({sc, kmap, ep}: {sc: Scene; kmap: Record<string, KItem>; ep: Episode}) {
  const opens = sc.lines.flatMap((l) => l.opens.map((q) => ({q, at: l.from, k: '抛出'})));
  const closes = sc.lines.flatMap((l) => l.closes.map((q) => ({q, at: l.from, k: '解开'})));
  return (
    <div className="pw-sinfo">
      <div className="pw-sinfo-h">{tx('第 {0} 场', sc.no)} <span className={`pw-role r-${sc.role}`}>{sc.role}</span> <span className="dim">{fmt(sc.from)}–{fmt(sc.to)}</span></div>
      <div className="pw-point"><i className="codicon codicon-lightbulb" />{sc.point}</div>
      {sc.visual && <div className="pw-visual"><i className="codicon codicon-eye" />{sc.visual}</div>}
      {sc.refs.length > 0 && <div className="pw-sinfo-k">{sc.refs.map((r) => <div key={r}><b className={kmap[r] ? KIND_CLS[kmap[r].kind] : 'k-miss'}>{r}</b> {kmap[r]?.title ?? tx('（知识地图里没有）')}{kmap[r]?.kind === 'chain' && <span className="dim"> · {kmap[r].group}</span>}</div>)}</div>}
      {[...opens, ...closes].map((x, i) => <div key={i} className={x.k === '抛出' ? 'pw-q' : 'pw-q ok'}><i className={`codicon codicon-${x.k === '抛出' ? 'question' : 'pass'}`} /> {tx(x.k)}{tx('「')}{ep.questions[x.q] ?? x.q}{tx('」')} {fmt(x.at)}</div>)}
      {sc.assets.length > 0 && <div className="pw-assets">{sc.assets.map((a) => <span key={a} className="chip">{a}</span>)}</div>}
    </div>
  );
}

function ChainView({S, pickScene, sel, kmap}: {S: Series; pickScene: (e: Episode, s: Scene) => void; sel: Sel; kmap: Record<string, KItem>}) {
  const where = (id: string) => {
    for (const e of S.episodes) for (const sc of e.scenes) if (sc.refs.includes(id)) return {e, sc};
    return null;
  };
  const chains: [string, KItem[]][] = [];
  for (const k of S.knowledge.filter((x) => x.kind === 'chain')) {
    const last = chains[chains.length - 1];
    if (last && last[0] === k.group) last[1].push(k);
    else chains.push([k.group, [k]]);
  }
  let told = 0, total = 0, inv = 0;
  const rows = chains.map(([g, links]) => {
    const w = links.map((l) => where(l.id));
    const warn: Record<string, string> = {};
    w.forEach((x, i) => {
      total++;
      if (x) told++;
      const prev = w[i - 1];
      if (!x) warn[links[i].id] = tx('没讲到');
      else if (prev && prev.e.id === x.e.id && x.sc.from < prev.sc.from) (warn[links[i].id] = tx('讲在 {0} 前面', links[i - 1].id)), inv++;
      else if (prev && prev.e.id === x.e.id && x.sc.from - prev.sc.to > 60 * 30) warn[links[i].id] = tx('和 {0} 隔了 {1} 秒', links[i - 1].id, Math.round((x.sc.from - prev.sc.to) / 30));
    });
    return {g, links, w, warn};
  });
  return (
    <div className="pw-chains">
      <div className="pw-chain-sum"><b>{tx('已讲到')} {told}/{total} {tx('环')}</b>{inv > 0 && <span className="warn"> · {inv} {tx('处顺序倒置')}</span>}<span className="dim"> {tx('· 点一环 = 播放讲它的那一场')}</span></div>
      {rows.map(({g, links, w, warn}) => (
        <div key={g} className="pw-chain">
          <div className="pw-chain-t">{g}</div>
          <div className="pw-chain-links">
            {links.map((l, i) => (
              <React.Fragment key={l.id}>
                {i > 0 && <i className="codicon codicon-arrow-right pw-arrow" />}
                <div className={`pw-link ${w[i] ? '' : 'miss'} ${w[i] && sel?.scene === w[i]!.sc.id ? 'cur' : ''}`} onClick={() => w[i] && pickScene(w[i]!.e, w[i]!.sc)} title={Object.entries(l.fields).map(([a, b]) => tx('{0}：{1}', a, b)).join('\n')}>
                  <b>{l.id}</b><div>{l.title}</div>
                  <div className="pw-link-w">{w[i] ? tx('{0} {1} · 第 {2} 场 {3}', w[i]!.e.title.split(' ')[0], w[i]!.e.segments.find((g) => g.id === w[i]!.sc.seg)?.title, w[i]!.sc.no, fmt(w[i]!.sc.from)) : ''}</div>
                  {warn[l.id] && <div className="pw-link-warn">⚠ {warn[l.id]}{warn[l.id].startsWith('讲在') && <a onClick={(e) => (e.stopPropagation(), toast(tx('原型：会把这条标记为「故意先讲结果」，警告消失')))}> {tx('这是故意的')}</a>}</div>}
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>
      ))}
      {!rows.length && <div className="card dim">{tx('知识地图里没有因果链')}</div>}
      {sel?.scene && (() => {
        const e = S.episodes.find((x) => x.id === sel.ep)!;
        const sc = e.scenes.find((x) => x.id === sel.scene)!;
        return <div className="pw-chain-detail"><SceneInfo sc={sc} kmap={kmap} ep={e} />{sc.lines.map((l) => <div key={l.id} className="pw-cd-line"><span className="dim">{l.id}</span> {l.who ? tx('【{0}】', l.who) : ''}{l.text}</div>)}</div>;
      })()}
    </div>
  );
}

// ---------------- view 3: narration time × history year ----------------
function HistoryView({S, ep: epId, setEp, pickScene, sel}: {S: Series; ep: string; setEp: (e: string) => void; pickScene: (e: Episode, s: Scene) => void; sel: Sel}) {
  const e = S.episodes.find((x) => x.id === epId) ?? S.episodes[0];
  if (!e) return <div className="dim" style={{padding: 20}}>{tx('还没有剧集。')}</div>;
  const pts = e.scenes.filter((s) => s.year !== null);
  const years = [...new Set(pts.map((s) => s.year!))].sort((a, b) => b - a);
  const W = 1000, H = 60 + years.length * 34, L = 90, R = 30, T = 30;
  const x = (f: number) => L + ((W - L - R) * f) / Math.max(1, e.total);
  const y = (yr: number) => T + years.indexOf(yr) * 34;
  return (
    <div className="pw-hist">
      <div className="pw-chain-sum">
        <span className="seg-btns">{S.episodes.map((x) => <button key={x.id} className={x.id === e.id ? 'on' : ''} onClick={() => setEp(x.id)}>{x.title}</button>)}</span>
        <span className="dim">{tx('横轴 = 讲到它的时刻，纵轴 = 它发生的年代（按先后排，不按比例）· 线往下掉 = 倒叙 · 点 = 一场')}</span>
      </div>
      {!pts.length ? <div className="card dim">{tx('这一集还没分场')}</div> : (
        <svg viewBox={`0 0 ${W} ${H + 40}`} className="pw-hist-svg">
          {years.map((yr) => <g key={yr}><line x1={L} x2={W - R} y1={y(yr)} y2={y(yr)} className="grid" /><text x={L - 8} y={y(yr) + 4} textAnchor="end">{yearLabel(yr)}</text></g>)}
          {e.segments.map((g) => <g key={g.id}><line x1={x(g.from)} x2={x(g.from)} y1={T - 10} y2={H} className="seg" /><text x={x(g.from) + 4} y={H + 18} className="segt">{g.title.slice(0, 4)}</text><text x={x(g.from) + 4} y={H + 34} className="segt dimt">{fmt(g.from)}</text></g>)}
          {pts.slice(1).map((s, i) => {
            const p = pts[i];
            const back = s.year! < p.year!;
            return <line key={s.id} x1={x(p.from)} y1={y(p.year!)} x2={x(s.from)} y2={y(s.year!)} className={back ? 'link back' : 'link'} />;
          })}
          {pts.map((s) => (
            <g key={s.id} className={`pt ${sel?.scene === s.id ? 'cur' : ''}`} onClick={() => pickScene(e, s)}>
              <circle cx={x(s.from)} cy={y(s.year!)} r={sel?.scene === s.id ? 9 : 6} className={`r-${s.role}`} />
              <title>{tx('第 {0} 场 [{1}] {2} · {3}\n{4}', s.no, s.role, fmt(s.from), yearLabel(s.year!), s.point)}</title>
              <text x={x(s.from) + 9} y={y(s.year!) - 8}>{s.no}</text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
