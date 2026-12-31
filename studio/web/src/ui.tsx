// Small shared UI: toasts, a form dialog, the store hook, and the tab model.
import React, {useEffect, useState, useSyncExternalStore} from 'react';
import {store, subscribe} from './api';
import {tx} from './i18n';

let tick = 0;
const bump = () => tick++;
subscribe(bump);
export function useStore() {
  useSyncExternalStore(subscribe, () => tick);
  return store;
}

// ---------------- toasts ----------------
type Toast = {id: number; kind: 'info' | 'error'; text: string};
let toasts: Toast[] = [];
const tl = new Set<() => void>();
export function toast(text: string, kind: 'info' | 'error' = 'info') {
  const t = {id: Date.now() + Math.random(), kind, text};
  toasts = [...toasts, t];
  tl.forEach((f) => f());
  setTimeout(() => {
    toasts = toasts.filter((x) => x !== t);
    tl.forEach((f) => f());
  }, kind === 'error' ? 8000 : 3500);
}
export const errToast = (e: any) => toast(e?.message || String(e), 'error');
export function Toasts() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((x) => x + 1);
    tl.add(f);
    return () => void tl.delete(f);
  }, []);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <i className={`codicon codicon-${t.kind === 'error' ? 'error' : 'info'}`} />
          <span>{tx(t.text)}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------- form dialog ----------------
export type Field = {name: string; label: string; value?: string; options?: {value: string; label: string}[]; multiline?: boolean; placeholder?: string; password?: boolean};
type Choice = {label: string; value: string; kind?: 'primary' | 'secondary' | 'danger'};
type DlgState = {title: string; fields: Field[]; ok: string; text?: string; choices?: Choice[]; resolve: (v: Record<string, string> | null) => void} | null;
let dlg: DlgState = null;
const dl = new Set<() => void>();
export function ask(title: string, fields: Field[], ok = tx('确定'), text?: string): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    dlg = {title, fields, ok, text, resolve};
    dl.forEach((f) => f());
  });
}
/** An in-page question with your own buttons (no browser dialog). Resolves to the chosen value, or null (Esc / click outside / 取消). */
export function choose(title: string, text: string, choices: Choice[]): Promise<string | null> {
  return new Promise((resolve) => {
    dlg = {title, fields: [], ok: '', text, choices, resolve: (v) => resolve(v ? v.choice : null)};
    dl.forEach((f) => f());
  });
}
export const confirmBox = (title: string, text: string, ok = tx('确定'), danger = false) =>
  choose(title, text, [{label: tx('取消'), value: '', kind: 'secondary'}, {label: ok, value: 'ok', kind: danger ? 'danger' : 'primary'}]).then((v) => v === 'ok');

export function Dialog() {
  const [, set] = useState(0);
  const [vals, setVals] = useState<Record<string, string>>({});
  useEffect(() => {
    const f = () => {
      set((x) => x + 1);
      if (dlg) setVals(Object.fromEntries(dlg.fields.map((x) => [x.name, x.value ?? x.options?.[0]?.value ?? ''])));
    };
    dl.add(f);
    return () => void dl.delete(f);
  }, []);
  if (!dlg) return null;
  const close = (v: Record<string, string> | null) => {
    const d = dlg!;
    dlg = null;
    set((x) => x + 1);
    d.resolve(v);
  };
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close(null)}>
      <form className="modal" onSubmit={(e) => (e.preventDefault(), dlg!.choices ? close({choice: dlg!.choices.find((c) => c.kind !== 'secondary')?.value ?? ''}) : close(vals))}
        onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), close(null))} tabIndex={-1} ref={(el) => { if (el && dlg?.choices && !el.contains(document.activeElement)) el.querySelector<HTMLButtonElement>('.btns .btn:last-child')?.focus(); }}>
        <h3>{dlg.title}</h3>
        {dlg.text && <div className="modal-text">{dlg.text}</div>}
        {dlg.fields.map((f, i) => (
          <div key={f.name}>
            <label>{f.label}</label>
            {f.options ? (
              <select className="text" value={vals[f.name] ?? ''} onChange={(e) => setVals({...vals, [f.name]: e.target.value})}>
                {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : f.multiline ? (
              <textarea className="text" rows={4} autoFocus={i === 0} placeholder={f.placeholder} value={vals[f.name] ?? ''}
                onChange={(e) => setVals({...vals, [f.name]: e.target.value})} />
            ) : (
              <input className="text" type={f.password ? 'password' : 'text'} autoFocus={i === 0} placeholder={f.placeholder} value={vals[f.name] ?? ''}
                onChange={(e) => setVals({...vals, [f.name]: e.target.value})} />
            )}
          </div>
        ))}
        <div className="btns">
          {dlg.choices ? dlg.choices.map((c) => (
            <button key={c.value + c.label} type="button" className={`btn ${c.kind === 'secondary' ? 'secondary' : c.kind === 'danger' ? 'danger' : ''}`}
              onClick={() => (c.value ? close({choice: c.value}) : close(null))}>{c.label}</button>
          )) : (
            <>
              <button type="button" className="btn secondary" onClick={() => close(null)}>{tx('取消')}</button>
              <button className="btn">{dlg.ok}</button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}

// ---------------- tabs ----------------
export type Tab =
  | {key: string; kind: 'file'; title: string; path: string}
  | {key: string; kind: 'workbench'; title: string; project: string}
  | {key: string; kind: 'diff'; title: string; path: string; left: string; right: string; leftLabel: string; rightLabel: string; restore?: string}
  | {key: string; kind: 'asset'; title: string; id: string}
  | {key: string; kind: 'workshop'; title: string; id?: string}
  | {key: string; kind: 'jobs' | 'welcome' | 'help' | 'ai'; title: string};

type TabsState = {tabs: Tab[]; active: string | null; dirty: Record<string, boolean>};
export const tabs: TabsState = {tabs: [], active: null, dirty: {}};
const tabl = new Set<() => void>();
let ttick = 0;
function tchange() {
  ttick++;
  localStorage.setItem('tabs', JSON.stringify({tabs: tabs.tabs, active: tabs.active}));
  tabl.forEach((f) => f());
}
export function useTabs() {
  useSyncExternalStore((f) => (tabl.add(f), () => void tabl.delete(f)), () => ttick);
  return tabs;
}
export function openTab(t: Tab) {
  if (!tabs.tabs.find((x) => x.key === t.key)) tabs.tabs = [...tabs.tabs, t];
  tabs.active = t.key;
  tchange();
}
export async function closeTab(key: string) {
  if (tabs.dirty[key] && !(await confirmBox(tx('关闭标签'), tx('有没保存的修改，确定关闭？关闭后这些修改会丢掉。'), tx('关闭，不保存'), true))) return;
  const i = tabs.tabs.findIndex((x) => x.key === key);
  tabs.tabs = tabs.tabs.filter((x) => x.key !== key);
  delete tabs.dirty[key];
  if (tabs.active === key) tabs.active = tabs.tabs[Math.min(i, tabs.tabs.length - 1)]?.key ?? null;
  tchange();
}
/** Close several tabs; tabs with unsaved edits stay open (a toast says how many). */
export function closeTabs(keys: string[]) {
  const kept = keys.filter((k) => tabs.dirty[k]);
  const gone = new Set(keys.filter((k) => !tabs.dirty[k]));
  if (!gone.size) return kept.length && toast(tx('{0} 个标签有没保存的修改，没关', kept.length));
  const order = tabs.tabs.map((x) => x.key);
  tabs.tabs = tabs.tabs.filter((x) => !gone.has(x.key));
  if (tabs.active && gone.has(tabs.active)) {
    const i = order.indexOf(tabs.active);
    tabs.active = order.slice(i).concat(order.slice(0, i).reverse()).find((k) => !gone.has(k)) ?? null;
  }
  tchange();
  if (kept.length) toast(tx('{0} 个标签有没保存的修改，留着没关', kept.length));
}
export function activate(key: string) {
  tabs.active = key;
  tchange();
}
export function setDirty(key: string, d: boolean) {
  if (!!tabs.dirty[key] === d) return;
  tabs.dirty[key] = d;
  tchange();
}
export function restoreTabs() {
  try {
    const s = JSON.parse(localStorage.getItem('tabs') || '{}');
    if (Array.isArray(s.tabs)) {
      // the old project-settings tab became the workbench
      const fix = (t: any): Tab => (['project', 'episode', 'shot'].includes(t.kind) ? {key: `wb:${t.project}`, kind: 'workbench', title: tx('工作台'), project: t.project} : t.kind === 'workbench' ? {...t, title: tx('工作台')} : t);
      tabs.tabs = s.tabs.map(fix).filter((t: Tab, i: number, a: Tab[]) => a.findIndex((x) => x.key === t.key) === i);
      const old = typeof s.active === 'string' && s.active.match(/^(?:proj|ep|shot):([^/]+)/);
      tabs.active = old ? `wb:${old[1]}` : s.active;
    }
  } catch {
    /* ignore */
  }
}

/** Project settings now live in the workbench: open it with the 设置 panel showing. */
export const openProject = (project: string, _title?: string) => openWorkbench(project, 'settings');
/** Episodes and shots open inside the workbench (the old script / shot pages are retired). */
export const openEpisode = (project: string, episode: string) => openWorkbench(project, {ep: episode});
export const openShot = (project: string, episode: string, shot: string) => openWorkbench(project, {ep: episode, shot});
export type WbFocus = 'settings' | {ep: string; shot?: string};
export const openWorkbench = (project: string, focus?: WbFocus) => {
  if (focus) sessionStorage.setItem(`wb-focus:${project}`, JSON.stringify(focus));
  openTab({key: `wb:${project}`, kind: 'workbench', title: tx('工作台'), project});
  if (focus) window.dispatchEvent(new CustomEvent('wb-focus', {detail: {project, focus}}));
};
export const openAsset = (id: string, title: string) => openTab({key: `asset:${id}`, kind: 'asset', title, id});
/** 角色工坊; with an asset id it starts from that card and can save back to it. */
export const openWorkshop = (id?: string, name?: string) => openTab({key: `workshop:${id ?? ''}`, kind: 'workshop', title: name ? tx('角色工坊 · {0}', name) : tx('角色工坊'), id});
export const openHelp = () => openTab({key: 'help', kind: 'help', title: tx('使用手册')});
export const openAI = () => openTab({key: 'ai', kind: 'ai', title: tx('AI 接入')});
export const openFile = (path: string) => openTab({key: `file:${path}`, kind: 'file', title: path.split('/').pop()!, path});

/** What is selected in each project's workbench (the AI chat sends it as context). */
export type WbWhere = {episode?: string; scene?: string; line?: string; shot?: string; label: string};
export const wbWhere: Record<string, WbWhere> = {};
export function setWbWhere(project: string, w: WbWhere) {
  wbWhere[project] = w;
  window.dispatchEvent(new CustomEvent('wb-where'));
}


/** Copy text to the clipboard. The studio is opened over plain http (not https / localhost), where browsers hide
 *  navigator.clipboard; fall back to a hidden textarea + execCommand('copy'), which still works there. */
export async function copyText(text: string, ok = tx('已复制')) {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return toast(ok);
    }
  } catch { /* fall through */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let done = false;
  try { done = document.execCommand('copy'); } catch { done = false; }
  ta.remove();
  toast(done ? ok : tx('复制失败：这个浏览器不让复制，请手动选中文字复制'));
}
