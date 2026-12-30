// Workbench editing: click-to-edit fields, the save calls, and undo / redo.
import React, {useEffect, useRef, useState} from 'react';
import {api, ApiError} from '../api';
import {errToast, toast} from '../ui';
import {tx} from '../i18n';

// ---------------- undo / redo ----------------
type Entry = {token: string; label: string};
const KEY = (p: string) => `wb-undo:${p}`;
export const undoState = {project: '', undo: [] as Entry[], redo: [] as Entry[], busy: false};
const ul = new Set<() => void>();
let utick = 0;
const uchange = () => {
  utick++;
  sessionStorage.setItem(KEY(undoState.project), JSON.stringify({undo: undoState.undo.slice(-100), redo: undoState.redo.slice(-100)}));
  ul.forEach((f) => f());
};
export function useUndo(project: string) {
  const [, set] = useState(0);
  useEffect(() => {
    if (undoState.project !== project) {
      undoState.project = project;
      try {
        const s = JSON.parse(sessionStorage.getItem(KEY(project)) || '{}');
        undoState.undo = s.undo ?? [];
        undoState.redo = s.redo ?? [];
      } catch {
        undoState.undo = undoState.redo = [];
      }
    }
    const f = () => set(utick);
    ul.add(f);
    return () => void ul.delete(f);
  }, [project]);
  return undoState;
}
export function pushUndo(token: string | null, label: string) {
  if (!token) return;
  undoState.undo.push({token, label});
  undoState.redo = [];
  uchange();
}
export async function doUndo(redo: boolean, after: () => void) {
  const st = redo ? undoState.redo : undoState.undo;
  const e = st[st.length - 1];
  if (!e || undoState.busy) return;
  undoState.busy = true;
  try {
    await api.post('/api/wb/undo', {token: e.token, redo});
    st.pop();
    (redo ? undoState.undo : undoState.redo).push(e);
    toast(tx('{0}：{1}', redo ? '已重做' : '已撤销', e.label));
  } catch (err) {
    errToast(err);
  } finally {
    undoState.busy = false;
    uchange();
    after();
  }
}

// ---------------- saving ----------------
let reload: () => void = () => {};
/** The preview's playhead (episode frame, 30 fps); the workbench sets it. Used by 「⌖ 用播放位置」. */
export const playhead = {frame: (): number | null => null, seek: (_episodeFrame: number): void => {}};
export const setReload = (f: () => void) => (reload = f);
export const reloadNow = () => reload();

async function save(url: string, body: any, label: string) {
  try {
    const r = await api.post(url, body);
    pushUndo(r.undo, r.label ?? label);
    return r;
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) toast(tx('这一处刚被别处改过（可能是 AI 或另一个窗口），已刷新；请再改一次'), 'error');
    else errToast(e);
    throw e;
  } finally {
    reload();
  }
}
export const saveOps = (p: string, e: string, base: string, ops: any[], label: string) => save(`/api/wb/${p}/ops/${e}`, {base, ops}, label);
export const saveShots = (p: string, e: string, shots: Record<string, any[]>, label: string) => save(`/api/wb/${p}/shots/${e}`, {shots, label}, label);
export const saveProject = (p: string, base: string | null, fields: any, label: string) => save(`/api/wb/${p}/project`, {base, fields}, label);
export const saveKnowledge = (p: string, base: string | null, text: string) => save(`/api/wb/${p}/knowledge`, {base, text}, tx('知识地图'));
export const saveStory = (p: string, base: string | null, key: string, text: string, label: string) => save(`/api/wb/${p}/story`, {base, key, text}, label);

// ---------------- click-to-edit text ----------------
/** Shows the value; click to edit; blur or Ctrl+Enter saves (Enter too when single-line); Esc cancels. */
export function EText({value, onSave, multiline, placeholder, className, render, title}: {
  value: string; onSave: (v: string) => Promise<any> | void; multiline?: boolean; placeholder?: string; className?: string;
  render?: (v: string) => React.ReactNode; title?: string;
}) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => void (!edit && setV(value)), [value, edit]);
  useEffect(() => {
    if (edit && ref.current) {
      ref.current.focus();
      ref.current.setSelectionRange(ref.current.value.length, ref.current.value.length);
    }
  }, [edit]);
  const commit = async () => {
    setEdit(false);
    if (v !== value) await Promise.resolve(onSave(v)).catch(() => setV(value));
  };
  if (!edit)
    return (
      <span className={`et ${className ?? ''} ${value ? '' : 'empty'}`} title={title ?? tx('点击修改')} onClick={(e) => (e.stopPropagation(), setEdit(true))}>
        {value ? (render ? render(value) : value) : <span className="et-ph">{placeholder ?? tx('（点击填写）')}</span>}
      </span>
    );
  return (
    <textarea ref={ref} className={`et-in ${multiline ? '' : 'one'} ${className ?? ''}`} value={v} rows={1} placeholder={placeholder}
      onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}
      onChange={(e) => setV(e.target.value)} onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') (setV(value), setEdit(false));
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || (!multiline && !e.shiftKey)) && !e.nativeEvent.isComposing) (e.preventDefault(), (e.target as HTMLTextAreaElement).blur());
      }} />
  );
}

/** A small select that saves on change. */
export function ESelect({value, options, onSave, className}: {value: string; options: string[]; onSave: (v: string) => void; className?: string}) {
  return (
    <select className={`es ${className ?? ''}`} value={value} onClick={(e) => e.stopPropagation()} onChange={(e) => onSave(e.target.value)}>
      {!options.includes(value) && <option value={value}>{value || '—'}</option>}
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  );
}
