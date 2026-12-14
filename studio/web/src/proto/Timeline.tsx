// The timeline under the preview (剪映 style): a ruler with beats and bars, object tracks (text, characters, props,
// effects: the items written in each shot file), the shot track, the narration, music tracks and sound-effect tracks.
// Ctrl + wheel zooms, the wheel scrolls left / right (Shift + wheel: up / down); items are dragged (body = move, edges = trim) and snap to beats, bars, line
// starts and the playhead. Every change is written straight into the script / shot files and can be undone.
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {api, EpStatus, MusicClip, ShotStatus} from '../api';
import {errToast} from '../ui';
import {saveOps, saveProject, saveShots} from './edit';
import {Episode} from './model';
import {tx} from '../i18n';
import {shotNo, lineNo} from './shotno';
import {SubtitleLook} from './Settings';

const FPS = 30;
const HEAD = 76;          // track name column (px)
const SNAP_PX = 8;
type Cat = 'text' | 'actor' | 'prop' | 'fx';
const CATS: [Cat, string][] = [['text', '文字'], ['actor', '角色'], ['prop', '道具'], ['fx', '特效']];

export type TlObj = Obj;
type Obj = {key: string; cat: Cat; shot: ShotStatus; i: number; from: number; to: number; label: string; keys?: number[]; path: (string | number)[]};
type Sfx = {key: string; shot: ShotStatus; i: number; at: number; name: string; volume?: number};
type Sel = {kind: 'music'; m: MusicClip} | {kind: 'obj'; o: Obj} | {kind: 'sfx'; x: Sfx} | {kind: 'narr'} | null;
type Drag = {key: string; from: number; to: number; track?: number; act?: number; actAt?: number} | null;
type Lib = {music: {file: string; name: string; url: string; bpm: number | null; secs: number | null}[]; sfx: string[]; sfx_secs?: Record<string, number>};

/** screen pixels per CSS pixel at el (the interface size setting zooms the page body) */
export const uiScale = (el: HTMLElement | null) => (el && el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1) || 1;
const fmtT = (f: number) => {
  const s = Math.max(0, f) / FPS;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
};
/** Greedy packing of [from, to) intervals into lanes; returns the lane of each and how many lanes. */
function pack<T extends {from: number; to: number}>(xs: T[], minLen = 0): [Map<T, number>, number] {
  const ends: number[] = [];
  const lane = new Map<T, number>();
  for (const x of [...xs].sort((a, b) => a.from - b.from)) {
    const end = Math.max(x.to, x.from + minLen);
    let k = ends.findIndex((e) => e <= x.from);
    if (k < 0) (k = ends.length), ends.push(end);
    else ends[k] = end;
    lane.set(x, k);
  }
  return [lane, Math.max(1, ends.length)];
}
/** Sorted numbers: the one nearest v within d, or null. */
function nearest(sorted: number[], v: number, d: number): number | null {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (sorted[m] < v) lo = m + 1;
    else hi = m;
  }
  let best: number | null = null;
  for (const k of [lo - 1, lo]) if (k >= 0 && k < sorted.length && Math.abs(sorted[k] - v) <= d && (best === null || Math.abs(sorted[k] - v) < Math.abs(best - v))) best = sorted[k];
  return best;
}

/** inspectorHost: where the selected item's settings go (the side panel's properties); undefined = a strip above the tracks,
 *  null = nowhere (the panel shows something else). onTouch: something on the tracks was selected. */
export function Timeline({silent, onSilent, project, ep, st, getFrame, isPlaying, seek, onPickShot, onPickLine, selShot, onSelect, inspectorHost, onTouch, onHasSel}: {
  silent?: boolean; onSilent?: (v: boolean) => void;
  project: string; ep: Episode; st: EpStatus; getFrame: () => number; isPlaying: () => boolean; seek: (f: number) => void;
  onPickShot: (id: string, f?: number) => void; onPickLine?: (id: string) => void; selShot?: string; onSelect?: (o: TlObj | null) => void;
  inspectorHost?: HTMLElement | null; onTouch?: () => void; onHasSel?: (has: boolean) => void;
}) {
  const total = st.total;
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);
  const [z, setZ] = useState(0.6);   // px per frame (fitted to the width when it opens)
  const [left, setLeft] = useState(0);                                               // scroll (px)
  const [snap, setSnap] = useState(() => JSON.parse(localStorage.getItem('tl-snap') || '{"beat":true,"bar":true,"line":true}'));
  // objects (text, characters, props, effects): one summary track; opened, the current shot's objects by kind
  const [objOpen, setObjOpen] = useState(() => localStorage.getItem('tl-obj') === '1');
  const [curShot, setCurShot] = useState<string | null>(null);   // the shot under the playhead
  const [sel, setSel0] = useState<Sel>(null);
  const setSel = (x: Sel) => (setSel0(x), onSelect?.(x?.kind === 'obj' ? x.o : null), onHasSel?.(!!x), x && onTouch?.());
  const [drag, setDrag] = useState<Drag>(null);
  const [over, setOver] = useState<Record<string, {from: number; to: number; track?: number}>>({});   // shown until the new status arrives
  const [lib, setLib] = useState<Lib | null>(null);
  const [pop, setPop] = useState<'music' | 'sfx' | null>(null);
  const ph = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const laneW = Math.max(100, W - HEAD);
  const maxLeft = Math.max(0, total * z - laneW + 40);
  const L = Math.min(left, maxLeft);
  // opens fitted to the width (the whole episode in view); the ⤢ button fits again
  const fit = () => (setZ(laneW / Math.max(1, total)), setLeft(0));
  // zoom and scroll are remembered per episode; the first time an episode opens it is fitted to the width
  const viewKey = `tl-view:${project}/${ep.id}`;
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || W <= 0 || total <= 0) return;
    fitted.current = true;
    try {
      const v = JSON.parse(localStorage.getItem(viewKey) || 'null');
      if (v && v.z > 0) return void (setZ(v.z), setLeft(v.left || 0));
    } catch { /* fit below */ }
    fit();
  }, [W, total]);
  useEffect(() => {
    if (!fitted.current) return;
    const t = setTimeout(() => localStorage.setItem(viewKey, JSON.stringify({z, left: Math.round(left)})), 300);
    return () => clearTimeout(t);
  }, [z, left]);
  const X = (f: number) => f * z - L;
  // mouse coordinates are screen pixels; with the interface size (body zoom) not at 100% they differ from the CSS pixels
  // the tracks are laid out in: divide by this
  const uz = () => uiScale(box.current);
  const F = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(total, ((clientX - r.left) / uz() - HEAD + L) / z));
  };
  useEffect(() => localStorage.setItem('tl-obj', objOpen ? '1' : '0'), [objOpen]);
  useEffect(() => localStorage.setItem('tl-snap', JSON.stringify(snap)), [snap]);
  // a save is on its way: the tracks still show the old status until the new one arrives (a second or a few)
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState<Set<string>>(() => new Set());   // items deleted here, hidden until then
  useEffect(() => (setOver({}), setBusy(false), setGone(new Set())), [st]);   // the new status has the saved positions
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW((e.target as HTMLElement).clientWidth));   // (layout px: contentRect is off when the interface size zooms the page)
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => void api.get('/api/sounds').then(setLib).catch(() => {}), []);
  // the playhead follows the preview (drawn directly, not through React, so the tracks don't redraw 60 times a second)
  const follow = useRef(true);
  // scrolled by hand (scrollbar, wheel) while playing: stop following until the playhead is back in view,
  // jumps, or playback starts again (2026-12-14, 用户：播放时拖滚动条会被拉回去)
  const manual = useRef(false);
  const manualAt = useRef(0);
  const byHand = () => ((manual.current = true), (manualAt.current = performance.now()));
  const wasPlaying = useRef(false);
  const lastF = useRef(0);
  const curRef = useRef<string | null>(null);
  const Lref = useRef(L);
  Lref.current = L;
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const f = getFrame();
      if (ph.current) ph.current.style.transform = `translateX(${HEAD + f * z - Lref.current}px)`;
      if (clock.current) clock.current.textContent = fmtT(f);
      // keep the playhead in view while playing, and when it jumps (a line or shot picked in the tree) out of view;
      // scrolling the tracks by hand leaves the frame alone, so it doesn't pull the view back
      // jumped = a seek (tree / ruler click), not playback: while playing the frame may skip a few at a time when the
      // preview is busy, which used to count as a jump and pull a hand-scrolled view back (2026-12-14 第二次修)
      const playing = isPlaying(), df = f - lastF.current;
      const x = f * z - Lref.current, jumped = playing ? df < -2 || df > 45 : Math.abs(df) > 3;
      // scrolled by hand: no following at all until the next seek or the next press of play
      if ((jumped && performance.now() - manualAt.current > 300) || (playing && !wasPlaying.current)) manual.current = false;
      wasPlaying.current = playing;
      if ((x > laneW - 30 || x < 0) && ((follow.current && !manual.current && playing) || (jumped && !playing))) setLeft(Math.max(0, f * z - laneW * (jumped ? 0.4 : 0.25)));
      lastF.current = f;
      const cs = shotAt(f)?.id ?? null;
      if (cs !== curRef.current) (curRef.current = cs, setCurShot(cs));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [z, laneW, getFrame, st]);

  // ---------- what is on the tracks ----------
  const objs = useMemo(() => {
    const out: Obj[] = [];
    for (const s of st.shots) {
      const P = s.spec?.params ?? {}, d = s.dur;
      const at = (a: any, def = 0) => s.from + Math.round(d * Math.max(0, Math.min(1, Number(a ?? def))));
      (s.raw?.overlays ?? []).forEach((o: any, i: number) => out.push({key: `${s.id}/o${i}`, cat: 'text', shot: s, i, from: at(o.at), to: s.from + d, label: o.text ?? o.type, path: ['overlays', i]}));
      (P.actors ?? []).forEach((a: any, i: number) => out.push({key: `${s.id}/a${i}`, cat: 'actor', shot: s, i, from: s.from, to: s.from + d, label: a.name || a.asset || tx('角色'),
        keys: (a.acts ?? []).map((c: any) => at(c.at)), path: ['params', 'actors', i]}));
      (P.props ?? []).forEach((p: any, i: number) => out.push({key: `${s.id}/p${i}`, cat: 'prop', shot: s, i, from: at(p.at), to: p.until !== undefined ? at(p.until) : s.from + d,
        label: p.text || p.kind, path: ['params', 'props', i]}));
      (P.fx ?? []).forEach((x: any, i: number) => out.push({key: `${s.id}/f${i}`, cat: 'fx', shot: s, i, from: at(x.at), to: Math.max(at(x.at) + 6, at(Number(x.at ?? 0) + Number(x.len ?? 0.15))),
        label: x.kind, path: ['params', 'fx', i]}));
    }
    return out.filter((o) => !gone.has(o.key));
  }, [st, gone]);
  const sfx = useMemo(() => {
    const out: Sfx[] = [];
    for (const s of st.shots) (s.raw?.sfx ?? []).forEach((x, i) => out.push({key: `${s.id}/s${i}`, shot: s, i, at: s.from + Math.round(s.dur * (x.at ?? 0)), name: x.name, volume: x.volume}));
    return out.filter((x) => !gone.has(x.key));
  }, [st, gone]);
  // each sound is as long as it really plays; sounds that play at the same time go on separate tracks (音效 1, 2, …),
  // so the number of tracks says how many sounds overlap at most
  const sfxLen = (n: string) => Math.max(1, Math.round((lib?.sfx_secs?.[n] ?? 0.5) * FPS));
  const sfxLanes = useMemo(() => pack(sfx.map((x) => ({from: x.at, to: x.at + sfxLen(x.name), x}))), [sfx, lib]);
  const music = st.music ?? [];
  const [libDrag, setLibDrag] = useState(false);
  const musicDrag = libDrag || !!drag?.key.startsWith('m/');
  const tracks = Math.max(1, ...music.map((m) => m.track)) + (musicDrag ? 1 : 0);   // an empty track to drop on, only while dragging music
  const beats = st.beats?.beats ?? [], bars = st.beats?.bars ?? [];
  const lineStarts = useMemo(() => [...new Set([...st.lines.map((l) => l.from), ...st.shots.map((s) => s.from)])].sort((a, b) => a - b), [st]);

  // ---------- snapping ----------
  const snapTo = (f: number, skip?: number[]) => {
    const d = SNAP_PX / z;
    const c: number[] = [];
    const add = (arr: number[]) => { const v = nearest(arr, f, d); if (v !== null && !skip?.includes(v)) c.push(v); };
    if (snap.bar) add(bars);
    if (snap.beat) add(beats);
    if (snap.line) add(lineStarts);
    add([Math.round(getFrame())]);
    return c.length ? c.reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a)) : Math.round(f);
  };
  /** An episode frame as {line, off}: the line it falls in (its start + off seconds). */
  const anchor = (f: number) => {
    const ls = st.lines;
    let k = 0;
    while (k + 1 < ls.length && ls[k + 1].from <= f) k++;
    return {line: ls[k].id, off: Math.round(((f - ls[k].from) / FPS) * 1000) / 1000};
  };
  const shotAt = (f: number) => st.shots.find((s) => f >= s.from && f < s.from + s.dur) ?? st.shots[st.shots.length - 1];

  // ---------- saving ----------
  const legacyOps = () => music.filter((m) => m.legacy).map((m) => ({op: 'music_add', fields: {track: m.track, file: m.file, start: m.start, in: m.in, volume: m.volume}}));
  const musicSave = async (ops: any[], label: string) => {
    setBusy(true);
    try { await saveOps(project, ep.id, ep.version, [...legacyOps(), ...ops], label); } catch { setBusy(false); /* toast shown */ }
  };
  const musicFields = (m: MusicClip, from: number, to: number, track: number, inSec: number) => ({
    track, file: m.file, start: anchor(from), end: to >= total - 2 ? null : anchor(to), in: Math.max(0, Math.round(inSec * 1000) / 1000), volume: m.volume,
  });
  const putMusic = (m: MusicClip, from: number, to: number, track: number, inSec: number, label: string) => {
    const f = musicFields(m, from, to, track, inSec);
    if (m.legacy) return musicSave([{op: 'music_set', i: 0, fields: f}], label);
    return saveOps(project, ep.id, ep.version, [{op: 'music_set', i: m.i, fields: f}], label).catch(() => {});
  };
  const addMusic = (file: string, f: number, track?: number) => {
    const t = track ?? (() => { for (let k = 1; k <= tracks; k++) if (!music.some((m) => m.track === k && m.from <= f && f < m.to)) return k; return tracks; })();
    const at = snapTo(f);
    const next = music.filter((m) => m.track === t && m.from > at).sort((a, b) => a.from - b.from)[0];
    void musicSave([{op: 'music_add', fields: {track: t, file, start: anchor(at), in: 0, ...(next ? {end: anchor(next.from)} : {})}}], tx('添加配乐'));
  };
  const delMusic = (m: MusicClip) => {
    if (m.legacy) return void saveProject(project, null, {'defaults.bgm': ''}, tx('删除配乐')).catch(() => {});
    void saveOps(project, ep.id, ep.version, [{op: 'music_del', i: m.i}], tx('删除配乐')).catch(() => {});
  };
  // An item is sent by its place in a list (overlays[2]) plus what was seen there, so the server still finds it when the
  // file changed meanwhile (an edit in the script editor) instead of touching the wrong one.
  const IDENT: Record<string, string[]> = {overlays: ['type', 'text'], sfx: ['name'], 'params.actors': ['name'], 'params.props': ['kind'], 'params.fx': ['kind']};
  const ident = (sid: string, path: (string | number)[]) => {
    const pi = path.findIndex((k) => typeof k === 'number');
    if (pi < 0) return undefined;
    const root = path.slice(0, pi).join('.'), i = path[pi] as number, s = st.shots.find((x) => x.id === sid);
    const item = root === 'overlays' ? s?.raw?.overlays[i] : root === 'sfx' ? s?.raw?.sfx[i] : (s?.spec?.params?.[String(path[1])] ?? [])[i];
    const f = IDENT[root];
    return item && f ? Object.fromEntries(f.map((k) => [k, (item as any)[k] ?? null])) : undefined;
  };
  const shotOps = (ops: Record<string, any[]>, label: string, hide: string[] = []) => {
    const sent = Object.fromEntries(Object.entries(ops).map(([sid, xs]) => [sid, xs.map((o) => {
      const m = ident(sid, o.path);
      return m ? {...o, match: m} : o;
    })]));
    setBusy(true);
    if (hide.length) setGone((g) => new Set([...g, ...hide]));
    saveShots(project, ep.id, sent, label).catch(() => (setBusy(false), setGone(new Set())));
  };
  const frac = (s: ShotStatus, f: number) => Math.round(Math.max(0, Math.min(1, (f - s.from) / Math.max(1, s.dur))) * 1000) / 1000;
  const moveSfx = (x: Sfx, f: number) => {
    const to = shotAt(f);
    const raw = st.shots.find((s) => s.id === x.shot.id)?.raw?.sfx[x.i] ?? {name: x.name};
    if (to.id === x.shot.id) shotOps({[to.id]: [{op: 'set', path: ['sfx', x.i, 'at'], value: frac(to, f)}]}, tx('移动音效 {0}', x.name));
    else shotOps({[x.shot.id]: [{op: 'del', path: ['sfx', x.i]}], [to.id]: [{op: 'add', path: ['sfx'], value: {...raw, at: frac(to, f)}}]}, tx('移动音效 {0}', x.name));
  };
  const addSfx = (name: string, f: number) => {
    const s = shotAt(f);
    shotOps({[s.id]: [{op: 'add', path: ['sfx'], value: {name, at: frac(s, snapTo(f))}}]}, tx('添加音效 {0}', name));
  };
  const addText = () => {
    const f = Math.round(getFrame()), s = shotAt(f);
    shotOps({[s.id]: [{op: 'add', path: ['overlays'], value: {type: 'stamp', text: tx('文字'), at: frac(s, f)}}]}, tx('添加文字'));
  };
  const delSel = () => {
    if (!sel) return;
    if (sel.kind === 'music') delMusic(sel.m);
    if (sel.kind === 'sfx') shotOps({[sel.x.shot.id]: [{op: 'del', path: ['sfx', sel.x.i]}]}, tx('删除音效 {0}', sel.x.name), [sel.x.key]);
    if (sel.kind === 'obj') shotOps({[sel.o.shot.id]: [{op: 'del', path: sel.o.path}]}, tx('删除 {0}', sel.o.label), [sel.o.key]);
    setSel(null);
  };

  // ---------- dragging ----------
  /** mode: move | l | r (trim). Calls done(from, to, track) when let go (not if it didn't move). */
  const startDrag = (e: React.MouseEvent, key: string, f0: number, f1: number, mode: 'move' | 'l' | 'r', opts: {
    min?: number; max?: number; track?: number; trackOf?: (y: number) => number | undefined; done: (from: number, to: number, track?: number) => void;
  }) => {
    e.stopPropagation();
    e.preventDefault();
    follow.current = false;
    const x0 = e.clientX, len = f1 - f0, k = uz();
    let cur: Drag = null;
    const lo = opts.min ?? 0, hi = opts.max ?? total;
    const move = (m: MouseEvent) => {
      const d = (m.clientX - x0) / k / z;
      let a = f0, b = f1;
      if (mode === 'move') {
        a = snapTo(f0 + d, [f0]);
        const be = snapTo(f1 + d, [f1]);
        if (Math.abs(be - (f1 + d)) < Math.abs(a - (f0 + d))) a = be - len;   // the end may be the one that snaps
        a = Math.max(lo, Math.min(hi - len, a));
        b = a + len;
      } else if (mode === 'l') a = Math.max(lo, Math.min(f1 - 6, snapTo(f0 + d, [f0])));
      else b = Math.min(hi, Math.max(f0 + 6, snapTo(f1 + d, [f1])));
      const tr = opts.trackOf?.(m.clientY) ?? opts.track;
      cur = {key, from: a, to: b, track: tr};
      setDrag(cur);
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      setDrag(null);
      follow.current = true;
      if (cur && (cur.from !== f0 || cur.to !== f1 || cur.track !== opts.track)) {
        setOver((o) => ({...o, [key]: {from: cur!.from, to: cur!.to, track: cur!.track}}));
        opts.done(cur.from, cur.to, cur.track);
      }
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  const pos = (key: string, from: number, to: number, track?: number) => {
    const d = drag?.key === key ? drag : over[key];
    return d ? {from: d.from, to: d.to, track: d.track ?? track} : {from, to, track};
  };

  // ---------- view: zoom, scroll, seek ----------
  // the wheel only scrolls left / right (Shift + wheel scrolls the tracks up / down); lists in pop-ups scroll as usual
  const ownWheel = (t: EventTarget | null) => t instanceof Element && !!t.closest('.tl-popm, .tl-insp');
  const onWheel = (e: React.WheelEvent) => {
    if (ownWheel(e.target) || e.shiftKey) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const f = F(e.clientX);
      const nz = Math.max(laneW / Math.max(1, total) * 0.9, Math.min(12, z * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
      setZ(nz);
      setLeft(Math.max(0, f * nz - ((e.clientX - box.current!.getBoundingClientRect().left) / uz() - HEAD)));
    } else {
      byHand();
      setLeft((l) => Math.max(0, Math.min(maxLeft, Math.min(l, maxLeft) + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY))));
    }
  };
  useEffect(() => {   // React's wheel handler is passive: Ctrl+wheel would also zoom the page, a plain wheel would also scroll the tracks
    const el = box.current;
    if (!el) return;
    const f = (e: WheelEvent) => {
      if (ownWheel(e.target)) return;
      e.preventDefault();
      if (e.shiftKey && !e.ctrlKey && rowsRef.current) rowsRef.current.scrollTop += e.deltaY || e.deltaX;
    };
    el.addEventListener('wheel', f, {passive: false});
    return () => el.removeEventListener('wheel', f);
  }, []);
  const seekDrag = (e: React.MouseEvent) => {
    seek(Math.round(F(e.clientX)));
    const move = (m: MouseEvent) => seek(Math.round(F(m.clientX)));
    const up = () => (window.removeEventListener('mousemove', move), window.removeEventListener('mouseup', up));
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'Delete' || e.key === 'Backspace') (e.preventDefault(), delSel());
    if (e.key === 'Escape') setSel(null);
  };
  const v0 = L / z - 60, v1 = (L + laneW) / z + 60;   // frames on screen (with a margin)
  const vis = (a: number, b: number) => b >= v0 && a <= v1;

  // ---------- drawing ----------
  const ruler = () => {
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => s * FPS * z >= 70) ?? 600;
    const marks: React.ReactNode[] = [];
    for (let t = Math.floor(v0 / FPS / step) * step; t * FPS <= v1; t += step)
      if (t >= 0) marks.push(<div key={`t${t}`} className="tl-tick" style={{left: X(t * FPS)}}><span>{fmtT(t * FPS).replace(/\.0$/, '')}</span></div>);
    const showBeats = z * (beats[1] - beats[0] || 16) >= 5, showBars = z * (bars[1] - bars[0] || 64) >= 5;
    return (
      <div className="tl-ruler" onMouseDown={seekDrag}>
        {showBars && bars.filter((b) => b >= v0 && b <= v1).map((b) => <div key={`b${b}`} className="tl-bar" style={{left: X(b)}} />)}
        {showBeats && beats.filter((b) => b >= v0 && b <= v1).map((b) => <div key={`k${b}`} className="tl-beat" style={{left: X(b)}} />)}
        {marks}
      </div>
    );
  };
  const objEl = (o: Obj, k: number) => {
      const p = pos(o.key, o.from, o.to);
      const s = o.shot;
      const lim = {min: s.from, max: s.from + s.dur};
      const done = (a: number, b: number) => {
        const ops: any[] = [];
        if (o.cat === 'text') ops.push({op: 'set', path: [...o.path, 'at'], value: frac(s, a)});
        if (o.cat === 'prop') {
          ops.push({op: 'set', path: [...o.path, 'at'], value: frac(s, a)});
          if (b < s.from + s.dur - 1) ops.push({op: 'set', path: [...o.path, 'until'], value: frac(s, b)});
        }
        if (o.cat === 'fx') ops.push({op: 'set', path: [...o.path, 'at'], value: frac(s, a)}, {op: 'set', path: [...o.path, 'len'], value: Math.max(0.01, frac(s, b) - frac(s, a))});
        if (ops.length) shotOps({[s.id]: ops}, tx('调整 {0}', o.label));
      };
      const on = sel?.kind === 'obj' && sel.o.key === o.key;
      return (
        <div key={o.key} className={`tl-item ${on ? 'sel' : ''}`} style={{left: X(p.from), width: Math.max(4, (p.to - p.from) * z), top: 2 + k * 20, height: 18}}
          title={`${o.label} · ${shotNo(ep, s.id)}`}
          onMouseDown={(e) => { setSel({kind: 'obj', o}); if (o.cat !== 'actor') startDrag(e, o.key, o.from, o.to, 'move', {...lim, done}); else e.stopPropagation(); }}>
          {o.cat !== 'actor' && o.cat !== 'text' && <span className="tl-edge l" onMouseDown={(e) => (setSel({kind: 'obj', o}), startDrag(e, o.key, o.from, o.to, 'l', {...lim, done}))} />}
          <span className="tl-lbl">{o.label}</span>
          {(o.keys ?? []).map((kf, j) => {
            const kk = `${o.key}/k${j}`;
            const kp = pos(kk, kf, kf);
            return <span key={j} className="tl-key" style={{left: (kp.from - p.from) * z - 4}} title={tx('动作 {0}', j + 1)}
              onMouseDown={(e) => (setSel({kind: 'obj', o}), startDrag(e, kk, kf, kf, 'move', {...lim, done: (a) => shotOps({[s.id]: [{op: 'set', path: [...o.path, 'acts', j, 'at'], value: frac(s, a)}]}, tx('移动 {0} 的动作', o.label))}))} />;
          })}
          {o.cat !== 'actor' && o.cat !== 'text' && <span className="tl-edge r" onMouseDown={(e) => (setSel({kind: 'obj', o}), startDrag(e, o.key, o.from, o.to, 'r', {...lim, done}))} />}
        </div>
      );
  };
  const CATI: Record<Cat, number> = {text: 0, actor: 1, prop: 2, fx: 3};
  const [objFold, setObjFold] = useState<Set<string>>(() => new Set(JSON.parse(localStorage.getItem('tl-objfold') || '[]')));
  useEffect(() => localStorage.setItem('tl-objfold', JSON.stringify([...objFold])), [objFold]);
  const objLanes = useMemo(() => Object.fromEntries(CATS.map(([c]) => [c, pack(objs.filter((o) => o.cat === c))])) as Record<Cat, [Map<Obj, number>, number]>, [objs]);
  const objRows = [
    <Row key="obj" name={<><i className={`codicon codicon-chevron-${objOpen ? 'down' : 'right'}`} />{tx('对象')}</>} h={18} cls="tl-objsum"
      onHead={() => setObjOpen(!objOpen)} title={tx('文字、角色、道具、特效（每种一细条）。点名字展开：整集所有镜头的对象，同一时刻有几个就分几条轨')}>
      {objs.filter((o) => vis(o.from, o.to)).map((o) => (
        <div key={o.key} className={`tl-mini c-${o.cat}`} style={{left: X(o.from), width: Math.max(3, (o.to - o.from) * z - 1), top: 1 + CATI[o.cat] * 4}} title={`${o.label} · ${o.shot.id}`}
          onMouseDown={(e) => (e.stopPropagation(), setObjOpen(true), seek(o.from))} />
      ))}
    </Row>,
    ...(objOpen ? CATS.flatMap(([c, name]) => {
      const [lane, n] = objLanes[c];
      if (!lane.size) return [];
      const fold = objFold.has(c);
      const flip = () => setObjFold((f) => { const g = new Set(f); g.has(c) ? g.delete(c) : g.add(c); return g; });
      const head = (k: number) => <span className="tl-subhead"><i className={`codicon codicon-chevron-${fold ? 'right' : 'down'}`} style={k ? {visibility: 'hidden'} : undefined} />
        {fold ? (n > 1 ? tx('{0}（{1} 条）', tx(name), n) : tx(name)) : n > 1 ? `${tx(name)} ${k + 1}` : tx(name)}</span>;
      // folded: one track of normal height with every item of this kind on it (overlapping ones on top of each other)
      if (fold) return [
        <Row key={c} name={head(0)} h={22} cls={`tl-obj tl-folded c-${c}`} onHead={flip} title={tx('点击展开：同时出现的分开成几条轨')}>
          {[...lane.keys()].filter((o) => vis(o.from, o.to)).map((o) => objEl(o, 0))}
        </Row>];
      return Array.from({length: n}, (_, k) => (
        <Row key={`${c}${k}`} name={head(k)} h={22} cls={`tl-obj c-${c}`} onHead={k === 0 ? flip : undefined} title={k === 0 ? tx('点击收起这一类') : undefined}>
          {[...lane.entries()].filter(([o, l]) => l === k && vis(o.from, o.to)).map(([o]) => objEl(o, 0))}
        </Row>
      ));
    }) : []),
  ];
  const shotRow = (
    <Row name={tx('镜头')} h={26} cls="tl-shots">
      {st.shots.filter((s) => vis(s.from, s.from + s.dur)).map((s, k, arr) => {
        const next = st.shots[st.shots.indexOf(s) + 1];
        const cut = next && next.line === s.line;   // a cut inside a line can move (it shares the line's time); between lines the narration decides
        const kk = `cut/${s.id}`;
        const c = pos(kk, s.from + s.dur, s.from + s.dur).from;
        const prevKey = k > 0 || st.shots.indexOf(s) > 0 ? `cut/${st.shots[st.shots.indexOf(s) - 1]?.id}` : '';
        const a = prevKey && (drag?.key === prevKey || over[prevKey]) ? pos(prevKey, s.from, s.from).from : s.from;
        return (
          <div key={s.id} className={`tl-shot ${selShot === s.id ? 'sel' : ''} ${s.approved ? 'ok' : ''}`} style={{left: X(a), width: Math.max(2, (c - a) * z)}}
            title={`${shotNo(ep, s.id)} (${s.id}) · ${s.template} · ${(s.dur / FPS).toFixed(1)} ${tx('秒')}`} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => onPickShot(s.id, Math.round(F(e.clientX)))}>
            <span className="tl-lbl">{shotNo(ep, s.id)}</span>
            {cut && <span className="tl-cut" title={tx('拖动：改这两个镜头怎么分这句话的时间')} onMouseDown={(e) => startDrag(e, kk, s.from + s.dur, s.from + s.dur, 'move', {
              min: s.from + 15, max: next.from + next.dur - 15, done: (f) => {
                const group = st.shots.filter((x) => x.line === s.line);
                const dur = (x: ShotStatus) => (x.id === s.id ? f - s.from : x.id === next.id ? next.from + next.dur - f : x.dur);
                shotOps(Object.fromEntries(group.map((x) => [x.id, [{op: 'set', path: ['weight'], value: Math.round((dur(x) / FPS) * 1000) / 1000}]])), tx('调整镜头 {0} 的时长', s.id));
              },
            })} />}
          </div>
        );
      })}
    </Row>
  );
  const voiceRow = (
    <Row h={26} cls={`tl-voice ${silent ? 'muted' : ''} ${sel?.kind === 'narr' ? 'sel' : ''}`} onHead={() => setSel({kind: 'narr'})}
      title={tx('点「旁白」：在属性里改全部字幕的字体和字号')}
      name={<span className="tl-mhead">{tx('旁白')}{onSilent && <button className={`icon-btn tl-mute ${silent ? 'on' : ''}`}
        title={silent ? tx('预览已去掉配音和字幕；点击恢复') : tx('静音预览：去掉配音和字幕，只看画面，检验「不看字幕也懂」（只影响预览，不保存，不影响导出）')}
        onMouseDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), onSilent(!silent))}>
        <i className={`codicon codicon-${silent ? 'mute' : 'unmute'}`} /></button>}</span>}>
      {st.lines.filter((l) => l.speech && vis(l.from, l.from + l.speech)).map((l) => (
        <div key={l.id} className="tl-line" style={{left: X(l.from), width: Math.max(2, l.speech * z)}} title={`${tx('句')} ${lineNo(ep, l.id)}：${l.text}`} onMouseDown={(e) => (e.stopPropagation(), seekDrag(e), onPickLine?.(l.id))}>
          <span className="tl-lbl">{l.text.replace(/[【】]/g, '')}</span>
        </div>
      ))}
    </Row>
  );
  const rowsRef = useRef<HTMLDivElement>(null);
  const trackAtY = (y: number) => {
    const el = rowsRef.current?.querySelectorAll('.tl-music');
    if (!el) return undefined;
    for (let k = 0; k < el.length; k++) {
      const r = el[k].getBoundingClientRect();
      if (y >= r.top && y < r.bottom) return k + 1;
    }
    return undefined;
  };
  const mutedTrack = (t: number) => music.some((m) => m.track === t && m.muted);
  const musicRows = Array.from({length: tracks}, (_, k) => k + 1).map((t) => (
    <Row key={t} h={38} cls={`tl-music ${mutedTrack(t) ? 'muted' : ''}`}
      name={<span className="tl-mhead">{tx('配乐 {0}', t)}
        {music.some((m) => m.track === t) && <button className={`icon-btn tl-mute ${mutedTrack(t) ? 'on' : ''}`} title={mutedTrack(t) ? tx('取消静音') : tx('静音这条配乐轨（预览和导出都不放，也不参与对拍）')}
          onMouseDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), void musicSave([{op: 'music_mute', track: t, on: !mutedTrack(t)}], mutedTrack(t) ? tx('配乐 {0} 取消静音', t) : tx('配乐 {0} 静音', t)))}>
          <i className={`codicon codicon-${mutedTrack(t) ? 'mute' : 'unmute'}`} /></button>}</span>}
      onDrop={(e) => { setLibDrag(false); const f = e.dataTransfer.getData('text/x-music'); if (f) addMusic(f, F(e.clientX), t); }}>
      {music.map((m) => {
        const key = `m/${m.i ?? 'legacy'}/${m.file}/${m.from}`;
        const p = pos(key, m.from, m.to, m.track);
        if (p.track !== t || !vis(p.from, p.to)) return null;
        const on = sel?.kind === 'music' && sel.m.i === m.i && sel.m.legacy === m.legacy && sel.m.track === m.track;
        const done = (mode: 'move' | 'l' | 'r') => (a: number, b: number, tr?: number) =>
          void putMusic(m, a, b, tr ?? m.track, mode === 'l' ? m.in + (a - m.from) / FPS : m.in, mode === 'move' ? tx('移动配乐') : tx('裁剪配乐'));
        const inBeats = beats.filter((b) => b > p.from && b < p.to && b >= v0 && b <= v1);
        const name = m.file.split('/').pop()!.replace(/\.\w+$/, '');
        return (
          <div key={key} className={`tl-clip ${on ? 'sel' : ''} ${m.legacy ? 'legacy' : ''} ${m.broken ? 'broken' : ''}`}
            style={{left: X(p.from), width: Math.max(4, (p.to - p.from) * z)}}
            title={`${name}${m.bpm ? ` · ${m.bpm} BPM` : ''} · ${tx('音量')} ${Math.round(m.volume * 100)}%$${m.broken ? tx('（锚定的句子不见了，请重新拖一下）') : ''}`}
            onMouseDown={(e) => (setSel({kind: 'music', m}), startDrag(e, key, m.from, m.to, 'move', {track: m.track, trackOf: trackAtY, min: 0, max: total, done: done('move')}))}>
            <span className="tl-edge l" onMouseDown={(e) => (setSel({kind: 'music', m}), startDrag(e, key, m.from, m.to, 'l', {track: m.track, min: Math.max(0, m.from - Math.round(m.in * FPS)), done: done('l')}))} />
            {z >= 0.25 && inBeats.map((b) => <i key={b} className="tl-mbeat" style={{left: (b - p.from) * z}} />)}
            {m.fade_in > 2 && <i className="tl-fade in" style={{width: m.fade_in * z}} />}
            {m.fade_out > 2 && <i className="tl-fade out" style={{width: m.fade_out * z}} />}
            <span className="tl-lbl"><i className="codicon codicon-music" /> {name}</span>
            <span className="tl-edge r" onMouseDown={(e) => (setSel({kind: 'music', m}), startDrag(e, key, m.from, m.to, 'r', {track: m.track, done: done('r')}))} />
          </div>
        );
      })}
    </Row>
  ));
  const [sl, sn] = sfxLanes;
  const sfxRow = Array.from({length: sn}, (_, k) => (
    <Row key={`sfx${k}`} name={sn > 1 ? tx('音效 {0}', k + 1) : tx('音效')} h={22} cls="tl-sfx" onDrop={(e) => { const n = e.dataTransfer.getData('text/x-sfx'); if (n) addSfx(n, F(e.clientX)); }}>
      {[...sl.entries()].filter(([x, l]) => l === k && vis(x.from, x.to)).map(([{x, from, to}]) => {
        const p = pos(x.key, x.at, x.at);
        const on = sel?.kind === 'sfx' && sel.x.key === x.key;
        const w = Math.max(6, (to - from) * z);
        return (
          <div key={x.key} className={`tl-sfxi ${on ? 'sel' : ''}`} style={{left: X(p.from), width: w}} title={tx('{0} · {1} · {2} 秒', x.name, x.shot.id, ((to - from) / FPS).toFixed(2))}
            onMouseDown={(e) => (setSel({kind: 'sfx', x}), startDrag(e, x.key, x.at, x.at, 'move', {done: (a) => moveSfx(x, a)}))}>
            {w > 24 ? x.name : ''}
          </div>
        );
      })}
    </Row>
  ));

  // ---------- the selected item's settings ----------
  const inspector = () => {
    if (!sel) return null;
    if (sel.kind === 'narr') {
      return <>
        <b><i className="codicon codicon-comment" /> {tx('旁白 · 字幕')}</b>
        <SubtitleLook font={st.sub_font ?? 'sans'} size={st.sub_size ?? 44}
          save={(k: string, v: any) => void saveProject(project, null, {[k]: v}, tx('字幕样式')).catch(() => {})} />
        <span className="dim">{tx('整个系列通用，系列设置里也能改')}</span>
      </>;
    }
    if (sel.kind === 'music') {
      // the clip as it is now (sel keeps the object from when it was clicked; after a save the status has new ones:
      // the panel showed the old volume, 2026-12-14 用户：拉了音量，数字还是 100%)
      const m = music.find((x) => x.i === sel.m.i && x.legacy === sel.m.legacy && x.track === sel.m.track) ?? music.find((x) => x.i === sel.m.i && x.legacy === sel.m.legacy) ?? sel.m;
      const set = (fields: any, label: string) => m.legacy
        ? void musicSave([{op: 'music_set', i: 0, fields}], label)
        : void saveOps(project, ep.id, ep.version, [{op: 'music_set', i: m.i, fields}], label).catch(() => {});
      return <>
        <b><i className="codicon codicon-music" /> {tx('配乐')}</b>
        <select className="text" value={m.file} onChange={(e) => set({file: e.target.value}, tx('换配乐'))}>
          {(lib?.music ?? [{file: m.file, name: m.file}]).map((x) => <option key={x.file} value={x.file}>{x.name}</option>)}
        </select>
        <span className="pw-fk">{tx('音量')}</span>
        <input type="range" min={0} max={4} step={0.05} defaultValue={m.volume} key={`${m.file}${m.volume}`}
          onInput={(e) => { const t = e.currentTarget.nextElementSibling; if (t) t.textContent = `${Math.round(Number(e.currentTarget.value) * 100)}%`; }}
          onPointerUp={(e) => Number(e.currentTarget.value) !== m.volume && set({volume: Number(e.currentTarget.value)}, tx('配乐音量'))} />
        <span className="dim">{Math.round(m.volume * 100)}%</span>
        <span className="pw-fk">{tx('从曲子第几秒开始')}</span>
        <input className="text tl-num" type="number" step={0.1} min={0} defaultValue={m.in} key={`in${m.in}`} onBlur={(e) => Number(e.target.value) !== m.in && set({in: Number(e.target.value)}, tx('配乐起点'))} />
        <span className="dim">{fmtT(m.from)}–{fmtT(m.to)}{m.bpm ? ` · ${m.bpm} BPM` : ''}</span>
        <button className="icon-btn" title={tx('删除（Delete）')} onClick={delSel}><i className="codicon codicon-trash" /></button>
      </>;
    }
    if (sel.kind === 'sfx') {
      const x = sfx.find((y) => y.key === sel.x.key) ?? sel.x;   // as it is now (see the music clip above)
      return <>
        <b>{tx('音效')}</b>
        <select className="text" value={x.name} onChange={(e) => shotOps({[x.shot.id]: [{op: 'set', path: ['sfx', x.i, 'name'], value: e.target.value}]}, tx('换音效'))}>
          {(lib?.sfx ?? [x.name]).map((n) => <option key={n}>{n}</option>)}
        </select>
        <span className="pw-fk">{tx('音量')}</span>
        <input type="range" min={0} max={1} step={0.05} defaultValue={x.volume ?? 0.55} key={`${x.key}${x.volume}`}
          onPointerUp={(e) => shotOps({[x.shot.id]: [{op: 'set', path: ['sfx', x.i, 'volume'], value: Number((e.target as HTMLInputElement).value)}]}, tx('音效音量'))} />
        <span className="dim">{x.shot.id} · {fmtT(x.at)}</span>
        <button className="icon-btn" title={tx('删除（Delete）')} onClick={delSel}><i className="codicon codicon-trash" /></button>
      </>;
    }
    const o = sel.o;
    const raw = o.cat === 'text' ? o.shot.raw?.overlays[o.i] : o.cat === 'actor' ? o.shot.spec.params.actors[o.i] : o.cat === 'prop' ? o.shot.spec.params.props[o.i] : o.shot.spec.params.fx[o.i];
    return <>
      <b>{tx(CATS.find((c) => c[0] === o.cat)![1])}</b>
      {o.cat === 'text' && <>
        <select className="text" value={raw?.type} onChange={(e) => shotOps({[o.shot.id]: [{op: 'set', path: [...o.path, 'type'], value: e.target.value}]}, tx('改文字类型'))}>
          {[['stamp', '印章'], ['source', '出处'], ['name', '人名牌'], ['card', '卡片'], ['seal', '印'], ['countdown', '倒计时']].map(([k, l]) => <option key={k} value={k}>{tx(l)}</option>)}
        </select>
        <input className="text tl-text" defaultValue={raw?.text ?? ''} key={`${o.key}${raw?.text}`} onBlur={(e) => e.target.value !== raw?.text && shotOps({[o.shot.id]: [{op: 'set', path: [...o.path, 'text'], value: e.target.value}]}, tx('改文字'))} />
      </>}
      {o.cat === 'prop' && <input className="text tl-text" placeholder={tx('道具上的字')} defaultValue={raw?.text ?? ''} key={`${o.key}${raw?.text}`}
        onBlur={(e) => e.target.value !== (raw?.text ?? '') && shotOps({[o.shot.id]: [{op: 'set', path: [...o.path, 'text'], value: e.target.value || null}]}, tx('改道具文字'))} />}
      <span className="dim">{o.label} · {o.shot.id} · {fmtT(o.from)}{o.cat !== 'text' ? ` · ${tx('在预览里拖它改位置')}` : ''}</span>
      <button className="icon-btn" title={tx('删除（Delete）')} onClick={delSel}><i className="codicon codicon-trash" /></button>
    </>;
  };

  return (
    <div className="tl" ref={box} tabIndex={0} onKeyDown={onKey} onWheel={onWheel}>
      <div className="tl-bar1">
        <span ref={clock} className="tl-clock">0:00.0</span>
        {busy && <span className="tl-busy dim"><i className="codicon codicon-loading codicon-modifier-spin" /> {tx('更新中…')}</span>}
        <span className="dim">/ {fmtT(total)}</span>
        <button className="icon-btn" title={tx('缩小')} onClick={() => setZ((v) => Math.max(laneW / total * 0.9, v / 1.5))}><i className="codicon codicon-zoom-out" /></button>
        <input type="range" className="tl-zoom" min={Math.log(laneW / Math.max(1, total) * 0.9)} max={Math.log(12)} step={0.01} value={Math.log(z)}
          onChange={(e) => { const f = getFrame(), nz = Math.exp(Number(e.target.value)); setZ(nz); setLeft(Math.max(0, f * nz - laneW / 2)); }} title={tx('缩放（Ctrl+滚轮）')} />
        <button className="icon-btn" title={tx('放大')} onClick={() => setZ((v) => Math.min(12, v * 1.5))}><i className="codicon codicon-zoom-in" /></button>
        <i className="codicon codicon-question tl-help" title={tx('点轨道上的片段选中它：拖动移位置，拖两边改长短；Delete 删除。Ctrl+滚轮缩放，滚轮左右移动，点刻度跳到那里。')} />
        <span className="tl-sep" />
        <span className="pw-fk">{tx('吸附')}</span>
        {([['bar', '小节'], ['beat', '拍'], ['line', '句子']] as const).map(([k, l]) => (
          <label key={k} className="check"><input type="checkbox" checked={!!snap[k]} onChange={() => setSnap({...snap, [k]: !snap[k]})} />{tx(l)}</label>
        ))}
        <span className="tl-sep" />
        <label className="check" title={tx('主拍换镜、起音动局部：换镜落在配乐的拍上，关键词和叠加层跟着起音，关键词跳时画面轻推一下。镜头时间会变，要重新渲染')}>
          <input type="checkbox" checked={!!st.beat_sync} onChange={(e) => void saveProject(project, null, {'defaults.beat_sync': e.target.checked}, tx('对拍')).catch(() => {})} />{tx('对拍')}</label>
        <span className="spacer" />
        <span className="tl-tools">
        <span className="tl-pop">
          <button className={`icon-btn tl-tool ${pop === 'music' ? 'on' : ''}`} title={tx('配乐：打开曲库，把曲子拖到配乐轨上')} onClick={() => setPop(pop === 'music' ? null : 'music')}><i className="codicon codicon-music" /></button>
          {pop === 'music' && <div className="tl-popm">
            <div className="dim">{tx('拖到配乐轨上，或点「＋」加到播放头')}</div>
            {(lib?.music ?? []).map((x) => (
              <div key={x.file} className="tl-libi" draggable onDragStart={(e) => (e.dataTransfer.setData('text/x-music', x.file), setLibDrag(true))} onDragEnd={() => setLibDrag(false)}>
                <Listen url={x.url} />
                <span className="tl-libn">{x.name}</span>
                <span className="dim">{x.bpm ? `${x.bpm} BPM` : ''}{x.secs ? ` · ${fmtT(x.secs * FPS)}` : ''}</span>
                <button className="icon-btn" title={tx('加到播放头')} onClick={() => (addMusic(x.file, getFrame()), setPop(null))}><i className="codicon codicon-add" /></button>
              </div>
            ))}
            {lib && !lib.music.length && <div className="dim">{tx('曲库是空的：把音乐文件放进 workspace/media/bgm/')}</div>}
          </div>}
        </span>
        <span className="tl-pop">
          <button className={`icon-btn tl-tool ${pop === 'sfx' ? 'on' : ''}`} title={tx('音效：打开音效库，把音效拖到音效轨上')} onClick={() => setPop(pop === 'sfx' ? null : 'sfx')}><i className="codicon codicon-unmute" /></button>
          {pop === 'sfx' && <div className="tl-popm">
            <div className="dim">{tx('拖到音效轨上，或点「＋」加到播放头')}</div>
            {(lib?.sfx ?? []).map((n) => (
              <div key={n} className="tl-libi" draggable onDragStart={(e) => e.dataTransfer.setData('text/x-sfx', n)}>
                <Listen url={`/rp/sfx/${n}.wav`} />
                <span className="tl-libn">{n}</span>
                <button className="icon-btn" title={tx('加到播放头')} onClick={() => (addSfx(n, getFrame()), setPop(null))}><i className="codicon codicon-add" /></button>
              </div>
            ))}
          </div>}
        </span>
        <button className="icon-btn tl-tool" onClick={addText} title={tx('文字：在播放头所在的镜头加一行屏幕文字')}><i className="codicon codicon-symbol-text" /></button>
        </span>
      </div>
      {inspectorHost === undefined ? (sel && <div className="tl-insp">{inspector()}</div>)
        : inspectorHost && sel && createPortal(<div className="tl-insp side">{inspector()}</div>, inspectorHost)}
      <div className="tl-rows" ref={rowsRef} onMouseDown={(e) => {   // a click on empty track space: deselect and move the playhead there
        const t = e.target as HTMLElement;
        if (t === e.currentTarget || t.classList.contains('tl-lane')) (setSel(null), seekDrag(e));
      }}>
        <div className="tl-row tl-rrow"><div className="tl-head" />{ruler()}</div>
        {objRows}
        {shotRow}
        {voiceRow}
        {musicRows}
        {sfxRow}
        <div className="tl-ph" ref={ph} onMouseDown={seekDrag}><i /></div>
      </div>
      <div className="tl-scroll" onMouseDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const go = (x: number) => (byHand(), setLeft(Math.max(0, Math.min(maxLeft, ((x - r.left) / r.width) * total * z - laneW / 2))));
        go(e.clientX);
        const move = (m: MouseEvent) => go(m.clientX);
        const up = () => (window.removeEventListener('mousemove', move), window.removeEventListener('mouseup', up));
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
      }}>
        <div className="tl-thumb" style={{left: `${(L / Math.max(1, total * z)) * 100}%`, width: `${Math.max(2, (laneW / Math.max(1, total * z)) * 100)}%`}} />
      </div>
    </div>
  );
}

/** One track: its name on the left, its items on the right. */
const Row = ({name, h, children, onHead, cls, title, onDrop}: {name: React.ReactNode; h: number; children?: React.ReactNode; onHead?: () => void; cls?: string; title?: string;
  onDrop?: (e: React.DragEvent) => void}) => (
  <div className={`tl-row ${cls ?? ''}`} style={{height: h}}>
    <div className={`tl-head ${onHead ? 'click' : ''}`} onClick={onHead} title={title}>{name}</div>
    <div className="tl-lane" onDragOver={onDrop ? (e) => e.preventDefault() : undefined} onDrop={onDrop}>{children}</div>
  </div>
);

/** ▶ / ■ to listen to a library item. */
function Listen({url}: {url: string}) {
  const [on, setOn] = useState(false);
  const a = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => a.current?.pause(), []);
  return (
    <button className="icon-btn" title={tx('试听')} onClick={() => {
      if (on) return (a.current?.pause(), setOn(false));
      a.current = a.current ?? new Audio(url);
      a.current.currentTime = 0;
      a.current.onended = () => setOn(false);
      void a.current.play().catch(errToast);
      setOn(true);
    }}><i className={`codicon codicon-${on ? 'debug-stop' : 'play'}`} /></button>
  );
}

