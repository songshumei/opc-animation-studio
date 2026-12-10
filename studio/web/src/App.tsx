import React, {useEffect, useState} from 'react';
import {api, connect, loadProjects, progText, store} from './api';
import {FileEditor} from './editors/ShotEditor';
import {activate, ask, closeTab, closeTabs, Dialog, errToast, openHelp, restoreTabs, toast, Toasts, useStore, useTabs} from './ui';
import {MarkdownView} from './markdown';
import {AssetsPanel, AssetTab, Workbench, Workshop} from './lazy';
import {Files, Jobs, jobLabel, Projects} from './views/Sidebar';
import {DiffTab, Versions} from './views/Versions';
import {FloatingChat, useChat} from './views/Chat';

/** 帮助：repo docs/<lang>/user-guide.md (zh-CN or en, by the browser's language; a button switches), pictures in docs/img (served at /files/docs). */
function HelpTab() {
  const [lang, setLang] = useState<'zh-CN' | 'en'>(() => (localStorage.getItem('help-lang') as any) || (navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en'));
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    setText(null);
    localStorage.setItem('help-lang', lang);
    fetch(`/files/docs/${lang}/user-guide.md`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`读不到使用手册 / cannot read the guide (${r.status})`))))
      // pictures from the shared docs/img; the guide's own language link is replaced by the button below
      .then((t) => setText(t.replace(/\]\(\.\.\/img\//g, '](/files/docs/img/').replace(/^\[(English|中文)\]\([^)]*\)\n/m, '')))
      .catch((e) => setText(`# ${lang === 'en' ? 'User guide' : '使用手册'}\n\n${e.message}`));
  }, [lang]);
  return (
    <div className="help-doc">
      <div className="help-lang"><button className="btn secondary" onClick={() => setLang(lang === 'en' ? 'zh-CN' : 'en')}>{lang === 'en' ? '中文' : 'English'}</button></div>
      {text === null ? <div className="dim" style={{padding: 20}}>读取中…</div> : <MarkdownView text={text} />}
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
    const move = (m: MouseEvent) => setH((last = Math.max(80, Math.min(600, h0 + m.clientY - y0))));
    const up = () => (window.removeEventListener('mousemove', move), window.removeEventListener('mouseup', up), localStorage.setItem('nav-proj-h', String(last)));
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  return (
    <div className="nav-split">
      <div className={`nav-proj ${fold ? 'folded' : ''}`} style={fold ? undefined : {height: h}}>
        <Projects onPicked={onPicked} onFold={() => (setFold(!fold), localStorage.setItem('nav-proj-fold', fold ? '0' : '1'))} folded={fold} />
      </div>
      {!fold && <div className="nav-sash" onMouseDown={drag} title="上下拖动" />}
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
    const v = await ask(`账号 ${s.me?.display ?? ''}`, [
      {name: 'act', label: '操作', options: [{value: 'pw', label: '修改密码'}, {value: 'out', label: '退出登录'}]},
    ], '继续');
    if (!v) return;
    if (v.act === 'out') return void api.post('/api/logout').then(() => (location.href = '/login'));
    const p = await ask('修改密码', [
      {name: 'old', label: '原密码', password: true},
      {name: 'new', label: '新密码（至少 10 位）', password: true},
      {name: 'new2', label: '再输一次', password: true},
    ], '修改');
    if (!p) return;
    if (p.new !== p.new2) return toast('两次输入的新密码不一样', 'error');
    api.post('/api/password', {old: p.old, new: p.new}).then(() => toast('密码已修改；其他设备需要重新登录')).catch(errToast);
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
        if (j.state === 'done') toast(`✓ ${jobLabel(j)} 完成，用时 ${Math.round(((j.finished ?? 0) - (j.started ?? 0)) / 60)} 分钟。在段 / 集的导出按钮里下载`);
        else if (j.state === 'failed') toast(`✘ ${jobLabel(j)} 失败：${(j.error ?? '').split('\n')[0]}`, 'error');
      }
      seen.current[j.id] = j.state;
    }
  }, [s.jobs]);
  const toggleTheme = () => {
    const n = theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = n;
    localStorage.setItem('theme', n);
    setTheme(n);
  };
  const dragSash = (e: React.MouseEvent) => {
    const x0 = e.clientX, w0 = width;
    const move = (m: MouseEvent) => setWidth(Math.max(200, Math.min(600, w0 + m.clientX - x0)));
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
  const prog = running ? s.progress[`${running.project}/${running.episode}`] : null;

  return (
    <div id="wb" className={hidden ? 'sidebar-hidden' : ''} style={{['--sidebar-w' as any]: `${width}px`}}>
      <nav id="activitybar">
        <div>
          <button className={`ab-btn ${(view === 'projects' || view === 'assets') && !hidden ? 'active' : ''}`} title="导航：项目 + 资产库（角色、场景、道具和它们的提示词）" onClick={() => pick('projects')}><i className="codicon codicon-project" /></button>
          <button className={`ab-btn ${chatOpen ? 'active' : ''}`} title="AI 对话（浮动窗口，拖标题栏移动，拖右下角改大小）" onClick={() => setChatOpen(!chatOpen)}>
            <i className="codicon codicon-comment-discussion" />
            {chat.unread > 0 && <span className="ab-badge">{chat.unread}</span>}
          </button>
          <button className={`ab-btn ${view === 'jobs' && !hidden ? 'active' : ''}`} title="任务队列" onClick={() => pick('jobs')}>
            <i className="codicon codicon-server-process" />
            {queued + (running ? 1 : 0) > 0 && <span className="ab-badge">{queued + (running ? 1 : 0)}</span>}
          </button>
          <button className={`ab-btn ${view === 'history' && !hidden ? 'active' : ''}`} title={`版本：${vcCount ? `${vcCount} 处改动还没提交；` : ''}提交、看历史、回退（撤销/重做在工作台里，是操作层面的）`} onClick={() => pick('history')}>
            <i className="codicon codicon-source-control" />
            {vcCount > 0 && <span className="ab-badge">{vcCount > 99 ? '99+' : vcCount}</span>}
          </button>
          <button className={`ab-btn ${view === 'files' && !hidden ? 'active' : ''}`} title="文件：直接改原文件（管理员用）" onClick={() => pick('files')}><i className="codicon codicon-files" /></button>
          <button className={`ab-btn ${t.active === 'help' ? 'active' : ''}`} title="帮助：使用手册（从新建项目到导出一集，每一步在哪点、谁来做）" onClick={openHelp}><i className="codicon codicon-question" /></button>
        </div>
        <div>
          <button className="ab-btn" title={`${s.me?.display ?? ''}：修改密码 / 退出登录`} onClick={account}>
            <i className="codicon codicon-account" />
          </button>
        </div>
      </nav>
      <aside id="sidebar">{view === 'assets' || view === 'projects' ? <Nav onPicked={() => {}} /> : view === 'files' ? <Files /> : view === 'jobs' ? <Jobs /> : <Versions />}</aside>
      <div id="sash" onMouseDown={dragSash} />
      <main id="main">
        {t.tabs.length > 0 && (
          <div id="tabbar">
            {t.tabs.map((tab) => (
              <div key={tab.key} className={`tab ${tab.key === t.active ? 'active' : ''} ${t.dirty[tab.key] ? 'dirty' : ''}`}
                onClick={() => activate(tab.key)} onMouseDown={(e) => e.button === 1 && (e.preventDefault(), closeTab(tab.key))}
                onContextMenu={(e) => (e.preventDefault(), setTabMenu({x: e.clientX, y: e.clientY, key: tab.key}))} title="右键：关闭其他 / 关闭右侧 / 全部关闭">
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
              {item('关闭', [tabMenu.key])}
              {item('关闭其他', keys.filter((k) => k !== tabMenu.key))}
              {item('关闭右侧', keys.slice(i + 1))}
              <div className="tab-menu-sep" />
              {item(`全部关闭（${keys.length}）`, keys)}
            </div>
          );
        })()}
        {t.tabs.length === 0 ? (
          <div id="welcome">
            <div>
              <div className="welcome-logo">视频工作台</div>
              <table className="welcome-keys"><tbody>
                <tr><td>第一次用</td><td><button className="btn" onClick={openHelp}><i className="codicon codicon-question" /> 打开使用手册</button>　再打开「示例：周朝八百年」看一集做完的样子</td></tr>
                <tr><td>打开一个系列</td><td>点左边最上面的「项目」图标，选一个项目</td></tr>
                <tr><td>保存</td><td><kbd>Ctrl</kbd>+<kbd>S</kbd></td></tr>
                <tr><td>关闭标签</td><td><kbd>Alt</kbd>+<kbd>W</kbd> 或中键</td></tr>
                <tr><td>展开 / 收起侧栏</td><td><kbd>Ctrl</kbd>+<kbd>\</kbd></td></tr>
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
              </div>
            ))}
          </div>
        )}
      </main>
      <footer id="statusbar" className={s.connected ? '' : 'offline'}>
        <div className="sb-left">
          <button className="sb-item" onClick={() => pick('history')}><i className="codicon codicon-source-control" />main{vcCount ? ` · ${vcCount} 处改动未提交` : ''}</button>
          <span className="sb-item">{s.connected ? '' : <><i className="codicon codicon-debug-disconnect" />连接断开，正在重连…</>}</span>
        </div>
        <div className="sb-right">
          <button className="sb-item" onClick={() => pick('jobs')} title="任务队列">
            {running ? (
              <><i className="codicon codicon-loading codicon-modifier-spin" />{jobLabel(running)}{prog ? ` · ${progText(running, prog)}` : ''}{queued ? ` · 排队 ${queued}` : ''}</>
            ) : (
              <><i className="codicon codicon-check" />{queued ? `排队 ${queued}` : '空闲'}</>
            )}
          </button>
          <span className="sb-item"><i className="codicon codicon-account" />{s.me?.display}</span>
          <button className="sb-item" onClick={toggleTheme} title="切换深色 / 浅色"><i className="codicon codicon-color-mode" /></button>
        </div>
      </footer>
      {chatOpen && <FloatingChat onClose={() => setChatOpen(false)} />}
      <Toasts />
      <Dialog />
    </div>
  );
}
