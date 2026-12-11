import React, {useEffect, useRef, useState} from 'react';
import {api, store, subscribe} from '../api';
import {errToast, tabs, useStore, useTabs, wbWhere} from '../ui';
import {px} from '../scale';
import {tx} from '../i18n';

// role: 'user', or the AI side ('ai'; older messages may carry another name)
export type ChatMsg = {id: number; ts: number; role: string; who: string; text: string; context?: Record<string, string>; reply_to?: number};
type Agent = {online: boolean; state: string; on?: number; seen?: number};

// ---- shared chat state (so the activity bar can show unread replies) ----
export const chatState = {msgs: [] as ChatMsg[], agent: {online: false, state: 'offline'} as Agent, unread: 0, visible: false};
const cl = new Set<() => void>();
let ctick = 0;
const cchange = () => (ctick++, cl.forEach((f) => f()));
export function useChat() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set(ctick);
    cl.add(f);
    return () => void cl.delete(f);
  }, []);
  return chatState;
}
export async function loadChat() {
  const r = await api.get('/api/chat');
  const before = chatState.msgs.length ? chatState.msgs[chatState.msgs.length - 1].id : null;
  chatState.msgs = r.messages;
  chatState.agent = r.agent;
  if (before !== null && !chatState.visible) chatState.unread += r.messages.filter((m: ChatMsg) => m.id > before && m.role !== 'user').length;
  cchange();
}
export function setChatVisible(v: boolean) {
  chatState.visible = v;
  if (v) chatState.unread = 0;
  cchange();
}
// the websocket handler in api.ts bumps these
let lastFs = -1;
subscribe(() => {
  if ((store as any).chatTick !== lastFs) {
    lastFs = (store as any).chatTick;
    loadChat().catch(() => {});
  }
});
setInterval(() => loadChat().catch(() => {}), 20000); // the agent's online state also expires on its own

// ---- tiny markdown: **bold**, `code`, lists, headings, line breaks ----
function inline(t: string) {
  const parts = t.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, i) =>
    p.startsWith('**') && p.endsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') && p.endsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p,
  );
}
function Md({text}: {text: string}) {
  const lines = text.split('\n');
  const out: React.ReactNode[] = [];
  let list: React.ReactNode[] = [];
  let ordered = false;
  const flush = () => {
    if (list.length) out.push(ordered ? <ol key={out.length}>{list}</ol> : <ul key={out.length}>{list}</ul>);
    list = [];
  };
  lines.forEach((l, i) => {
    const m = l.match(/^\s*([-*]|\d+[.、)])\s+(.*)$/);
    if (m) {
      const o = /\d/.test(m[1]);
      if (list.length && o !== ordered) flush();
      ordered = o;
      list.push(<li key={i}>{inline(m[2])}</li>);
      return;
    }
    flush();
    const h = l.match(/^#{1,4}\s+(.*)$/);
    if (h) out.push(<div key={i} className="md-h">{inline(h[1])}</div>);
    else if (l.trim() === '') out.push(<div key={i} className="md-gap" />);
    else out.push(<div key={i}>{inline(l)}</div>);
  });
  flush();
  return <div className="md">{out}</div>;
}

function contextOfActiveTab(): Record<string, string> {
  const t = tabs.tabs.find((x) => x.key === tabs.active) as any;
  if (!t) return {};
  if (t.kind === 'file' || t.kind === 'diff') return {path: t.path};
  if (t.kind === 'workbench') {
    const w = wbWhere[t.project];
    const title = store.projects.find((p) => p.id === t.project)?.title ?? t.project;
    const c: Record<string, string> = {project: t.project, where: w?.label || title};
    for (const k of ['episode', 'scene', 'line', 'shot'] as const) if (w?.[k]) c[k] = w[k]!;
    return c;
  }
  return Object.fromEntries(['project', 'episode', 'shot'].filter((k) => t[k]).map((k) => [k, t[k]]));
}
const when = (ts: number) => new Date(ts * 1000).toLocaleTimeString('zh-CN', {hour12: false, hour: '2-digit', minute: '2-digit'});

export function Chat({onClose}: {onClose?: () => void} = {}) {
  useStore();
  useTabs();
  const c = useChat();
  const [, rerender] = useState(0);
  useEffect(() => {
    const f = () => rerender((x) => x + 1);
    window.addEventListener('wb-where', f);
    return () => window.removeEventListener('wb-where', f);
  }, []);
  const [text, setText] = useState(() => localStorage.getItem('chat-draft') || '');
  const [attach, setAttach] = useState(true);
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setChatVisible(true);
    loadChat().catch(errToast);
    return () => setChatVisible(false);
  }, []);
  useEffect(() => {
    listRef.current?.scrollTo({top: listRef.current.scrollHeight});
  }, [c.msgs.length, c.agent.state]);
  useEffect(() => localStorage.setItem('chat-draft', text), [text]);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent).detail?.draft;
      if (d) setText((t) => (t.trim() ? t : d));
      setAttach(true);
      setTimeout(() => inputRef.current?.focus(), 50);
    };
    window.addEventListener('open-chat', f);
    return () => window.removeEventListener('open-chat', f);
  }, []);

  const ctx = contextOfActiveTab();
  const ctxLabel = ctx.where || [ctx.project, ctx.episode, ctx.shot && tx('镜头 {0}', ctx.shot)].filter(Boolean).join(' / ') || ctx.path;
  const send = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    try {
      await api.post('/api/chat', {text: t, context: attach ? ctx : {}});
      setText('');
      await loadChat();
    } catch (e) {
      errToast(e);
    } finally {
      setSending(false);
    }
  };
  const a = c.agent;
  const lastUser = [...c.msgs].reverse().find((m) => m.role === 'user');
  const lastMsg = c.msgs[c.msgs.length - 1];
  const waiting = lastMsg?.role === 'user';

  return (
    <section style={{display: 'flex', flexDirection: 'column', height: '100%'}}>
      <div className="view-title">
        <span>{tx('AI 对话')}</span>
        <span className={`agent-state ${a.online ? (a.state === 'thinking' ? 'busy' : 'on') : 'off'}`}
          title={a.online ? tx('AI 会话正在监控对话文件') : tx('没有 AI 会话在监控；消息会保留，会话上线后处理')}>
          <span className="dot" />{a.online ? (a.state === 'thinking' ? tx('AI 处理中') : tx('AI 在线')) : tx('AI 离线')}
        </span>
        {onClose && <button className="icon-btn" title={tx('关闭（Esc）')} onMouseDown={(e) => e.stopPropagation()} onClick={onClose}><i className="codicon codicon-close" /></button>}
      </div>
      <div className="chat-list" ref={listRef}>
        {c.msgs.length === 0 && (
          <div className="dim" style={{padding: 16, lineHeight: 1.7}}>
            {tx('在这里和 AI 讨论剧本、起名、改镜头，也可以直接让它写分段、分场、旁白、分镜。')}
            <br />{tx('会自动带上你当前打开的标签（项目 / 剧集 / 镜头），AI 知道你在说哪一处。')}
            {!a.online && <><br /><br /><b>{tx('AI 还没上线：')}</b>{tx('在电脑上打开 AI 编程助手（打开安装文件夹 opc-animation-studio），对它说「上线网页对话」。上线后这里会显示「AI 在线」。离线时发的消息会保留，上线后接着处理。详见左边「帮助」里的《使用手册》。')}</>}
          </div>
        )}
        {c.msgs.map((m) => (
          <div key={m.id} className={`msg ${m.role === 'user' ? 'user' : 'ai'}`}>
            <div className="msg-head">
              <i className={`codicon ${m.role !== 'user' ? 'codicon-sparkle' : 'codicon-account'}`} />
              <b>{m.who}</b>
              <span className="dim">{when(m.ts)}</span>
              {m.context && Object.keys(m.context).length > 0 && (
                <span className="msg-ctx">{m.context.where || [m.context.project, m.context.episode, m.context.shot].filter(Boolean).join('/') || m.context.path}</span>
              )}
            </div>
            <Md text={m.text} />
          </div>
        ))}
        {waiting && (
          <div className="msg pending dim">
            {a.online ? (
              <><i className="codicon codicon-loading codicon-modifier-spin" /> {tx('AI 正在处理 #')}{lastUser?.id}…</>
            ) : (
              <><i className="codicon codicon-clock" /> {tx('等待 AI 会话上线')}</>
            )}
          </div>
        )}
      </div>
      <div className="chat-input">
        <textarea ref={inputRef} className="text" rows={3} value={text} placeholder={tx('问 AI…（Enter 发送，Shift+Enter 换行）')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) (e.preventDefault(), send());
          }} />
        <div className="chat-bar">
          {ctxLabel ? (
            <label className="check" title={tx('勾上：告诉 AI 你现在在看哪里（项目、集、场、句），说「这句改短点」它就知道是哪句')}>
              <input type="checkbox" checked={attach} onChange={() => setAttach(!attach)} />
              <span className="msg-ctx">{ctxLabel}</span>
            </label>
          ) : <span className="dim">{tx('没有打开的标签')}</span>}
          <span className="spacer" />
          <button className="btn" disabled={!text.trim() || sending} onClick={send}><i className="codicon codicon-send" />{tx('发送')}</button>
        </div>
      </div>
    </section>
  );
}

/** The chat as a floating window: drag it by its title bar, resize it from the bottom-right corner.
 *  Position and size are remembered in this browser. */
export function FloatingChat({onClose}: {onClose: () => void}) {
  const load = () => {
    try {
      return JSON.parse(localStorage.getItem('chat-float') || '');
    } catch {
      return null;
    }
  };
  const [box, setBox] = useState<{x: number; y: number; w: number; h: number}>(() => load() ?? {x: px(window.innerWidth) - 460, y: 80, w: 420, h: Math.min(640, px(window.innerHeight) - 140)});
  const ref = useRef<HTMLDivElement>(null);
  const keep = (b: typeof box) => {
    const W = px(window.innerWidth), H = px(window.innerHeight);   // page pixels (the UI may be zoomed)
    const w = Math.min(b.w, W - 20), h = Math.min(b.h, H - 40);
    return {w, h, x: Math.max(0, Math.min(b.x, W - 80)), y: Math.max(0, Math.min(b.y, H - 40))};
  };
  useEffect(() => localStorage.setItem('chat-float', JSON.stringify(box)), [box]);
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      const el = ref.current;
      if (el) setBox((b) => (b.w === el.offsetWidth && b.h === el.offsetHeight ? b : {...b, w: el.offsetWidth, h: el.offsetHeight}));
    });
    if (ref.current) ro.observe(ref.current);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && ref.current?.contains(document.activeElement) && onClose();
    const onResize = () => setBox((b) => keep(b));
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => (ro.disconnect(), window.removeEventListener('keydown', onKey), window.removeEventListener('resize', onResize));
  }, []);
  const down = (e: React.MouseEvent) => {
    if (!(e.target as HTMLElement).closest('.view-title') || e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, b0 = box;
    const move = (m: MouseEvent) => setBox(keep({...b0, x: b0.x + px(m.clientX - x0), y: b0.y + px(m.clientY - y0)}));
    const up = () => (window.removeEventListener('mousemove', move), window.removeEventListener('mouseup', up));
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  return (
    <div ref={ref} className="chat-float" style={{left: box.x, top: box.y, width: box.w, height: box.h}} onMouseDown={down}>
      <Chat onClose={onClose} />
    </div>
  );
}
