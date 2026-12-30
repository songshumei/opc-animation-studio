import React, {useEffect, useRef, useState} from 'react';
import {api, connect, loadProjects, progText, store, jobProg} from './api';
import {FileEditor} from './editors/ShotEditor';
import {activate, ask, closeTab, closeTabs, Dialog, errToast, openAI, openHelp, restoreTabs, toast, Toasts, useStore, useTabs} from './ui';
import {AISettings} from './views/AISettings';
import {MarkdownView} from './markdown';
import {AssetsPanel, AssetTab, Workbench, Workshop} from './lazy';
import {Files, Jobs, jobLabel, Projects} from './views/Sidebar';
import {DiffTab, Versions} from './views/Versions';
import {FloatingChat, useChat} from './views/Chat';
import {px, uiZoom, setZoom, SCALES} from './scale';
import {tx, LANG, setLang} from './i18n';

/** 帮助：repo docs/<lang>/user-guide.md (zh-CN or en, the interface language; a button switches), pictures in docs/img/<lang> (served at /files/docs). */
function HelpTab() {
  const [lang, setHelpLang] = useState<'zh-CN' | 'en'>(LANG);
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    setText(null);
    fetch(`/files/docs/${lang}/user-guide.md`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(tx('读不到使用手册 / cannot read the guide ({0})', r.status)))))
      // pictures from the shared docs/img; the guide's own language link is replaced by the button below
      .then((t) => setText(t.replace(/\]\(\.\.\/img\//g, '](/files/docs/img/').replace(/^\[(English|中文)\]\([^)]*\)\n/m, '')))
      .catch((e) => setText(`# ${lang === 'en' ? 'User guide' : tx('使用手册')}\n\n${e.message}`));
  }, [lang]);
  return (
    <div className="help-doc">
      <div className="help-lang"><button className="btn secondary" onClick={() => setHelpLang(lang === 'en' ? 'zh-CN' : 'en')}>{lang === 'en' ? '中文' : 'English'}</button></div>
      {text === null ? <div className="dim" style={{padding: 20}}>{tx('读取中…')}</div> : <MarkdownView text={text} />}
    </div>
  );
}

type View = 'projects' | 'assets' | 'jobs' | 'history' | 'files';

/** One navigation panel: the projects on top, the asset library (with its prompt cards) below; each part folds. */
function Nav({onPicked}: {onPicked: () => void}) {
  const [h, setH] = useState(() => Number(localStorage.getItem('nav-proj-h')) || 180);
  const [fold, setFold] = useState(() => localStorage.getItem('nav-proj-fold') === '1');
  const drag = (e: React.MouseEvent) => {
    const y0 = e.clientY, h0 = h;
    let last = h0;
    const move = (m: MouseEvent) => setH((last = Math.max(80, Math.min(600, h0 + px(m.clientY - y0)))));
    const up = () => (window.removeEventListener('mousemove', move), window.removeEventListener('mouseup', up), localStorage.setItem('nav-proj-h', String(last)));
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  return (
    <div className="nav-split">
      <div className={`nav-proj ${fold ? 'folded' : ''}`} style={fold ? undefined : {height: h}}>
        <Projects onPicked={onPicked} onFold={() => (setFold(!fold), localStorage.setItem('nav-proj-fold', fold ? '0' : '1'))} folded={fold} />
      </div>
      {!fold && <div className="nav-sash" onMouseDown={drag} title={tx('上下拖动')} />}
      <div className="nav-assets"><AssetsPanel /></div>
    </div>
  );
}

export function App() {
  const s = useStore();
  const t = useTabs();
  const chat = useChat();
  const [view, setView] = useState<View>(() => {
    const v = localStorage.getItem('view') as View | 'chat';
    return !v || v === 'chat' || v === ('explorer' as any) ? 'projects' : v;
  });
  const [chatOpen, setChatOpen] = useState(() => localStorage.getItem('chat-open') === '1');
  useEffect(() => localStorage.setItem('chat-open', chatOpen ? '1' : '0'), [chatOpen]);
  // the side panel starts folded: the workbench needs the width (the user's screen is portrait)
  const [hidden, setHiddenRaw] = useState(() => localStorage.getItem('sidebar-hidden') !== '0');
  const setHidden = (h: boolean | ((x: boolean) => boolean)) => setHiddenRaw((x) => {
    const v = typeof h === 'function' ? h(x) : h;
    localStorage.setItem('sidebar-hidden', v ? '1' : '0');
    return v;
  });
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);
  const [width, setWidth] = useState(() => Number(localStorage.getItem('sidebar-w')) || 300);
  // more tabs than fit: the wheel scrolls them left / right, and the active one is always brought into view
  const bar = useRef<HTMLDivElement>(null), anyTab = t.tabs.length > 0;
  useEffect(() => {   // React's wheel handler is passive
    const el = bar.current;
    if (!el) return;
    const f = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      el.scrollLeft += e.deltaMode === 1 ? d * 33 : d;   // Firefox counts in lines
    };
    el.addEventListener('wheel', f, {passive: false});
    return () => el.removeEventListener('wheel', f);
  }, [anyTab]);
  useEffect(() => { bar.current?.querySelector('.tab.active')?.scrollIntoView({block: 'nearest', inline: 'nearest'}); }, [t.active, t.tabs.length]);
  // right-click menu on a tab: 关闭 / 关闭其他 / 关闭右侧 / 全部关闭
  const [tabMenu, setTabMenu] = useState<{x: number; y: number; key: string} | null>(null);
  useEffect(() => {
    if (!tabMenu) return;
    const off = () => setTabMenu(null);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && off();
    window.addEventListener('pointerdown', off); window.addEventListener('keydown', esc); window.addEventListener('blur', off);
    return () => (window.removeEventListener('pointerdown', off), window.removeEventListener('keydown', esc), window.removeEventListener('blur', off));
  }, [tabMenu]);

  useEffect(() => {
    restoreTabs();
    api.get('/api/me').then((u) => ((store.me = u), loadProjects()));
    connect();
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') (e.preventDefault(), setHidden((h) => !h));
      if (e.altKey && e.key.toLowerCase() === 'w' && t.active) (e.preventDefault(), closeTab(t.active));
    };
    window.addEventListener('keydown', onKey);
    const onChat = () => setChatOpen(true);
    window.addEventListener('open-chat', onChat);
    const onUnload = (e: BeforeUnloadEvent) => {
      if (Object.values(t.dirty).some(Boolean)) e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => (window.removeEventListener('keydown', onKey), window.removeEventListener('beforeunload', onUnload));
  }, []);

  const account = async () => {
    const v = await ask(tx('账号 {0}', s.me?.display ?? ''), [
      {name: 'act', label: tx('操作'), options: [{value: 'pw', label: tx('修改密码')}, {value: 'out', label: tx('退出登录')}]},
    ], tx('继续'));
    if (!v) return;
    if (v.act === 'out') return void api.post('/api/logout').then(() => (location.href = '/login'));
    const p = await ask(tx('修改密码'), [
      {name: 'old', label: tx('原密码'), password: true},
      {name: 'new', label: tx('新密码（至少 10 位）'), password: true},
      {name: 'new2', label: tx('再输一次'), password: true},
    ], tx('修改'));
    if (!p) return;
    if (p.new !== p.new2) return toast(tx('两次输入的新密码不一样'), 'error');
    api.post('/api/password', {old: p.old, new: p.new}).then(() => toast(tx('密码已修改；其他设备需要重新登录'))).catch(errToast);
  };
  const pick = (v: View) => {
    if (v === view && !hidden) setHidden(true);
    else (setView(v), setHidden(false), localStorage.setItem('view', v));
  };
  // "show me the queue" from anywhere (e.g. right after starting an export)
  useEffect(() => {
    const f = () => (setView('jobs'), setHidden(false));
    window.addEventListener('wb-jobs', f);
    return () => window.removeEventListener('wb-jobs', f);
  }, []);
  // tell when an export ends, whatever panel is open
  const seen = React.useRef<Record<number, string>>({});
  useEffect(() => {
    for (const j of s.jobs) {
      const was = seen.current[j.id];
      if (j.kind === 'export' && was && was !== j.state) {
        if (j.state === 'done') toast(tx('✓ {0} 完成，用时 {1} 分钟。在段 / 集的导出按钮里下载', jobLabel(j), Math.round(((j.finished ?? 0) - (j.started ?? 0)) / 60)));
        else if (j.state === 'failed') toast(tx('✘ {0} 失败：{1}', jobLabel(j), (j.error ?? '').split('\n')[0]), 'error');
      }
      seen.current[j.id] = j.state;
    }
  }, [s.jobs]);
  const [zoomV, setZoomV] = useState(uiZoom());
  const toggleTheme = () => {
    const n = theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = n;
    localStorage.setItem('theme', n);
    setTheme(n);
  };
  const dragSash = (e: React.MouseEvent) => {
    const x0 = e.clientX, w0 = width;
    const move = (m: MouseEvent) => setWidth(Math.max(200, Math.min(600, w0 + px(m.clientX - x0))));
    const up = () => (window.removeEventListener('mousemove', move), window.removeEventListener('mouseup', up), localStorage.setItem('sidebar-w', String(width)));
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  // uncommitted changes: the badge on 版本 and the status bar
  const [vcCount, setVcCount] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => api.get('/api/vc/status').then((x) => setVcCount(x.count)).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [s.historyTick, s.fsTick]);
  const running = s.jobs.find((j) => j.state === 'running');
  const queued = s.jobs.filter((j) => j.state === 'queued').length;
  const prog = running ? jobProg(running) : null;

  return (
    <div id="wb" className={hidden ? 'sidebar-hidden' : ''} style={{['--sidebar-w' as any]: `${width}px`}}>
      <nav id="activitybar">
        <div>
          <button className={`ab-btn ${(view === 'projects' || view === 'assets') && !hidden ? 'active' : ''}`} title={tx('导航：项目 + 资产库（角色、场景、道具和它们的提示词）')} onClick={() => pick('projects')}><i className="codicon codicon-project" /></button>
          <button className={`ab-btn ${chatOpen ? 'active' : ''}`} title={tx('AI 对话（浮动窗口，拖标题栏移动，拖右下角改大小）')} onClick={() => setChatOpen(!chatOpen)}>
            <i className="codicon codicon-comment-discussion" />
            {chat.unread > 0 && <span className="ab-badge">{chat.unread}</span>}
          </button>
          <button className={`ab-btn ${view === 'jobs' && !hidden ? 'active' : ''}`} title={tx('任务队列')} onClick={() => pick('jobs')}>
            <i className="codicon codicon-server-process" />
            {queued + (running ? 1 : 0) > 0 && <span className="ab-badge">{queued + (running ? 1 : 0)}</span>}
          </button>
          <button className={`ab-btn ${view === 'history' && !hidden ? 'active' : ''}`} title={tx('版本：{0}提交、看历史、回退（撤销/重做在工作台里，是操作层面的）', vcCount ? `${vcCount} 处改动还没提交；` : '')} onClick={() => pick('history')}>
            <i className="codicon codicon-source-control" />
            {vcCount > 0 && <span className="ab-badge">{vcCount > 99 ? '99+' : vcCount}</span>}
          </button>
          <button className={`ab-btn ${view === 'files' && !hidden ? 'active' : ''}`} title={tx('文件：直接改原文件（管理员用）')} onClick={() => pick('files')}><i className="codicon codicon-files" /></button>
          <button className={`ab-btn ${t.active === 'help' ? 'active' : ''}`} title={tx('帮助：使用手册（从新建项目到导出一集，每一步在哪点、谁来做）')} onClick={openHelp}><i className="codicon codicon-question" /></button>
          {s.me?.role === 'admin' && <button className={`ab-btn ${t.active === 'ai' ? 'active' : ''}`} title={tx('AI 接入：服务、key、每件事用哪个模型、花费（管理员）')} onClick={openAI}><i className="codicon codicon-hubot" /></button>}
        </div>
        <div>
          <button className="ab-btn" title={tx('{0}：修改密码 / 退出登录', s.me?.display ?? '')} onClick={account}>
            <i className="codicon codicon-account" />
          </button>
        </div>
      </nav>
      <aside id="sidebar">{view === 'assets' || view === 'projects' ? <Nav onPicked={() => {}} /> : view === 'files' ? <Files /> : view === 'jobs' ? <Jobs /> : <Versions />}</aside>
      <div id="sash" onMouseDown={dragSash} />
      <main id="main">
        {t.tabs.length > 0 && (
          <div id="tabbar" ref={bar}>
            {t.tabs.map((tab) => (
              <div key={tab.key} className={`tab ${tab.key === t.active ? 'active' : ''} ${t.dirty[tab.key] ? 'dirty' : ''}`}
                onClick={() => activate(tab.key)} onMouseDown={(e) => e.button === 1 && (e.preventDefault(), closeTab(tab.key))}
                onContextMenu={(e) => (e.preventDefault(), setTabMenu({x: px(e.clientX), y: px(e.clientY), key: tab.key}))} title={tx('右键：关闭其他 / 关闭右侧 / 全部关闭')}>
                <i className={`codicon ${tab.kind === 'workbench' ? 'codicon-layout' : tab.kind === 'diff' ? 'codicon-diff' : tab.kind === 'asset' ? 'codicon-package' : tab.kind === 'workshop' ? 'codicon-person-add' : 'codicon-file'}`} />
                <span className="title">{tab.kind === 'workbench' ? s.projects.find((p) => p.id === tab.project)?.title ?? tab.title : tab.title}</span>
                <span className="close" onClick={(e) => (e.stopPropagation(), closeTab(tab.key))}><i className="codicon codicon-close" /></span>
              </div>
            ))}
          </div>
        )}
        {tabMenu && (() => {
          const keys = t.tabs.map((x) => x.key), i = keys.indexOf(tabMenu.key);
          const item = (label: string, ks: string[]) => (
            <div className={`tab-menu-item ${ks.length ? '' : 'off'}`} onClick={() => (ks.length && closeTabs(ks), setTabMenu(null))}>{label}</div>);
          return (
            <div className="tab-menu" style={{left: tabMenu.x, top: tabMenu.y}} onPointerDown={(e) => e.stopPropagation()}>
              {item(tx('关闭'), [tabMenu.key])}
              {item(tx('关闭其他'), keys.filter((k) => k !== tabMenu.key))}
              {item(tx('关闭右侧'), keys.slice(i + 1))}
              <div className="tab-menu-sep" />
              {item(tx('全部关闭（{0}）', keys.length), keys)}
            </div>
          );
        })()}
        {t.tabs.length === 0 ? (
          <div id="welcome">
            <div>
              <div className="welcome-logo">{tx('动画工作室')}</div>
              <table className="welcome-keys"><tbody>
                <tr><td>{tx('第一次用')}</td><td><button className="btn" onClick={openHelp}><i className="codicon codicon-question" /> {tx('打开使用手册')}</button>　{tx('再打开「示例：周朝八百年」看一集做完的样子')}</td></tr>
                <tr><td>{tx('打开一个系列')}</td><td>{tx('点左边最上面的「项目」图标，选一个项目')}</td></tr>
                <tr><td>{tx('保存')}</td><td><kbd>Ctrl</kbd>+<kbd>S</kbd></td></tr>
                <tr><td>{tx('关闭标签')}</td><td><kbd>Alt</kbd>+<kbd>W</kbd> {tx('或中键')}</td></tr>
                <tr><td>{tx('展开 / 收起侧栏')}</td><td><kbd>Ctrl</kbd>+<kbd>\</kbd></td></tr>
              </tbody></table>
            </div>
          </div>
        ) : (
          <div id="panes">
            {t.tabs.map((tab) => (
              <div key={tab.key} className={`pane ${tab.key === t.active ? 'active' : ''}`}>
                {tab.kind === 'file' && <FileEditor path={tab.path} tabKey={tab.key} />}
                {tab.kind === 'workbench' && <Workbench project={tab.project} />}
                {tab.kind === 'diff' && <DiffTab {...tab} />}
                {tab.kind === 'asset' && <AssetTab id={tab.id} />}
                {tab.kind === 'workshop' && <Workshop key={tab.key} id={tab.id} />}
                {tab.kind === 'help' && <HelpTab />}
                {tab.kind === 'ai' && <AISettings />}
              </div>
            ))}
          </div>
        )}
      </main>
      <footer id="statusbar" className={s.connected ? '' : 'offline'}>
        <div className="sb-left">
          <button className="sb-item" onClick={() => pick('history')}><i className="codicon codicon-source-control" />main{vcCount ? tx(' · {0} 处改动未提交', vcCount) : ''}</button>
          <span className="sb-item">{s.connected ? '' : <><i className="codicon codicon-debug-disconnect" />{tx('连接断开，正在重连…')}</>}</span>
        </div>
        <div className="sb-right">
          <button className="sb-item" onClick={() => pick('jobs')} title={tx('任务队列')}>
            {running ? (
              <><i className="codicon codicon-loading codicon-modifier-spin" />{jobLabel(running)}{prog ? ` · ${progText(running, prog)}` : ''}{queued ? tx(' · 排队 {0}', queued) : ''}</>
            ) : (
              <><i className="codicon codicon-check" />{queued ? tx('排队 {0}', queued) : tx('空闲')}</>
            )}
          </button>
          <span className="sb-item"><i className="codicon codicon-account" />{tx(s.me?.display ?? '')}</span>
          <button className="sb-item" onClick={toggleTheme} title={tx('切换深色 / 浅色')}><i className="codicon codicon-color-mode" /></button>
          <select className="sb-item sb-select" value={String(zoomV)} title={tx('界面大小（字体、按钮一起缩放；高分辨率屏幕调大）')} onChange={(e) => (setZoom(+e.target.value), setZoomV(+e.target.value))}>
            {SCALES.map((z) => <option key={z} value={String(z)}>{tx('字号 {0}%', Math.round(z * 100))}</option>)}
          </select>
          <button className="sb-item" onClick={() => setLang(LANG === 'en' ? 'zh-CN' : 'en')} title={tx('界面语言')}><i className="codicon codicon-globe" />{LANG === 'en' ? '中文' : 'English'}</button>
        </div>
      </footer>
      {chatOpen && <FloatingChat onClose={() => setChatOpen(false)} />}
      <Toasts />
      <Dialog />
    </div>
  );
}
