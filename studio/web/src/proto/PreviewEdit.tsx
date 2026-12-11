// Editing on the preview: the object selected on the timeline (a 火柴人 character, prop or effect) gets a box on the
// picture at the playhead, and dragging it moves the object. Positions are the shot's own 1920×1080 stage units; the
// camera (push-in / pan) is undone so the object lands under the mouse. A character that has already walked somewhere by
// this moment moves where that walk ends; otherwise its starting place moves.
import React, {useEffect, useRef, useState} from 'react';
import {Easing, interpolate} from 'remotion';
import {saveShots} from './edit';
import {uiScale, type TlObj} from './Timeline';
import {tx} from '../i18n';

const ease = Easing.inOut(Easing.cubic);
const prog = (f: number, a: number, b: number) => interpolate(f, [a, b], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease});

/** Where the object stands at shot frame lf, and which value a drag changes. */
function place(o: TlObj, lf: number): {x: number; y: number; act?: number; num?: boolean} | null {
  const s = o.shot, P = s.spec?.params ?? {}, dur = s.dur;
  if (o.cat === 'actor') {
    const a = P.actors?.[o.i];
    if (!a) return null;
    let x = a.x ?? 960, y = a.y ?? 900, act: number | undefined, num = false;
    (a.acts ?? []).forEach((ac: any, j: number) => {
      const t = (ac.at ?? 0) * dur;
      if (lf < t || ac.to === undefined) return;
      const [tx_, ty] = typeof ac.to === 'number' ? [ac.to, y] : ac.to;
      const len = (ac.move ?? 0.2) * dur;
      const k = interpolate(lf, [t, t + len], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad)});
      x += (tx_ - x) * k;
      y += (ty - y) * k;
      act = j;
      num = typeof ac.to === 'number';
    });
    return {x, y, act, num};
  }
  const it = o.cat === 'prop' ? P.props?.[o.i] : o.cat === 'fx' ? P.fx?.[o.i] : null;
  return it && it.x !== undefined ? {x: it.x, y: it.y ?? 900} : null;
}

/** The shot camera at frame lf (shot.tsx Camera): stage point -> picture point. */
function camera(spec: any, lf: number) {
  const cam = spec.camera ?? {}, dur = spec.dur, cover = spec.template === 'stick';
  const k = prog(lf, 0, dur);
  const [z0, z1] = cam.zoom ?? [1, 1];
  const [[px0, py0], [px1, py1]] = cam.pan ?? [[0, 0], [0, 0]];
  const z = z0 + (z1 - z0) * k, px = px0 + (px1 - px0) * k, py = py0 + (py1 - py0) * k;
  const zc = cover ? Math.max(z, 960 / Math.max(1, 960 - Math.abs(px)), py < 0 ? 918 / Math.max(1, 918 + py) : 1, py > 0 ? 162 / Math.max(1, 162 - py) : 1) : z;
  const [ox, oy] = cover ? [960, 918] : [960, 540];
  return {zc, to: (x: number, y: number) => [ox + zc * (x - px - ox), oy + zc * (y - py - oy)] as const};
}

export function PreviewEdit({project, episode, obj, getFrame}: {project: string; episode: string; obj: TlObj | null; getFrame: () => number}) {
  const box = useRef<HTMLDivElement>(null);
  const [f, setF] = useState(0);
  const [drag, setDrag] = useState<{dx: number; dy: number} | null>(null);
  const [W, setW] = useState(0);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW((e.target as HTMLElement).clientWidth));   // (layout px: contentRect is off when the interface size zooms the page)
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!obj) return;
    let raf = 0, last = -1;
    const tick = () => {
      const now = Math.round(getFrame());
      if (now !== last) (last = now), setF(now);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [obj, getFrame]);
  const empty = <div className="pv-edit" ref={box} />;
  if (!obj || obj.cat === 'text' || !obj.shot.template.startsWith('stick')) return empty;
  const s = obj.shot, lf = f - s.from;
  if (lf < 0 || lf >= s.dur) return empty;
  const p = place(obj, lf);
  if (!p) return empty;
  const cam = camera({...s.spec, dur: s.dur}, lf);
  const K = W / 1920;
  const [sx, sy] = cam.to(p.x + (drag?.dx ?? 0), p.y + (drag?.dy ?? 0));
  const down = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY, u = uiScale(box.current) * K * cam.zc;   // (screen px → picture px)
    let cur = {dx: 0, dy: 0};
    const move = (m: MouseEvent) => setDrag((cur = {dx: (m.clientX - x0) / u, dy: (m.clientY - y0) / u}));
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      if (Math.abs(cur.dx) < 1 && Math.abs(cur.dy) < 1) return setDrag(null);
      const nx = Math.round(p.x + cur.dx), ny = Math.round(p.y + cur.dy);
      const ops = obj.cat === 'actor' && p.act !== undefined
        ? [{op: 'set', path: [...obj.path, 'acts', p.act, 'to'], value: p.num ? nx : [nx, ny]}]
        : [{op: 'set', path: [...obj.path, 'x'], value: nx}, {op: 'set', path: [...obj.path, 'y'], value: ny}];
      void saveShots(project, episode, {[s.id]: ops}, tx('移动 {0}', obj.label)).catch(() => {}).finally(() => setTimeout(() => setDrag(null), 1500));
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  const size = (obj.cat === 'actor' ? 260 : 120) * K * cam.zc;
  return (
    <div className="pv-edit" ref={box}>
      {W > 0 && <div className="pv-box" style={{left: sx * K, top: sy * K, width: size * 0.7, height: size}} onMouseDown={down}
        title={obj.cat === 'actor' && p.act !== undefined ? tx('拖动：改这次走到的位置') : tx('拖动：改位置')}>
        <span>{obj.label}</span>
      </div>}
    </div>
  );
}
