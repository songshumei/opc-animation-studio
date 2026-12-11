// Prototype of the shot canvas: objects with keyframes (like 剪映), drawn over the live shot preview.
// Drag to move, drag the corner to scale; with 自动关键帧 on, a change at the playhead adds a keyframe there.
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Player, PlayerRef} from '@remotion/player';
import {ShotView} from '@render/shot';
import {EpStatus, ShotStatus} from '../api';
import {CAMERA_TEMPLATES} from './mock';
import {Line, yearLabel} from './model';
import {tx} from '../i18n';

type KF = {t: number; x: number; y: number; s: number; o: number; color: string; word?: string};
type Obj = {id: string; type: string; label: string; text: string; src?: string; kfs: KF[]; locked?: boolean};
type Ease = 'linear' | 'ease';
const TYPES = ['文字', '原文卡', '人名牌', '数字卡', '印章', '角色', '道具'];

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
function at(o: Obj, t: number, mode: Ease): KF {
  const ks = [...o.kfs].sort((a, b) => a.t - b.t);
  if (t <= ks[0].t) return ks[0];
  for (let i = 1; i < ks.length; i++) {
    if (t <= ks[i].t) {
      const a = ks[i - 1], b = ks[i];
      let k = (t - a.t) / Math.max(1e-6, b.t - a.t);
      if (mode === 'ease') k = ease(k);
      const mix = (p: number, q: number) => p + (q - p) * k;
      return {t, x: mix(a.x, b.x), y: mix(a.y, b.y), s: mix(a.s, b.s), o: mix(a.o, b.o), color: k < 0.5 ? a.color : b.color};
    }
  }
  return ks[ks.length - 1];
}

const ShotOnly: React.FC<{spec: any}> = ({spec}) => <ShotView spec={spec} />;

export function ShotCanvas({st, shot, line, onClose}: {st: EpStatus; shot: ShotStatus; line: Line; onClose: () => void}) {
  const dur = shot.dur / 30;
  const sub = shot.spec.subtitle;
  const words = useMemo(() => (line?.text ?? '').split(/[，。；、：！？,.]/).map((w) => w.trim()).filter(Boolean), [line]);
  const wordTime = (w: string) => {
    if (!sub) return 0;
    const i = Math.max(0, (line.text ?? '').replace(/[【】]/g, '').indexOf(w.replace(/[【】]/g, '')));
    const n = Math.max(1, (line.text ?? '').replace(/[【】]/g, '').length);
    return (sub.from + ((sub.to - sub.from) * i) / n) / 30;
  };
  const [objs, setObjs] = useState<Obj[]>(() => initial(shot, line, dur));
  const [cur, setCur] = useState<string | null>(null);
  const [t, setT] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [auto, setAuto] = useState(true);
  const [mode, setMode] = useState<Ease>('ease');
  const [cam, setCam] = useState(() => (shot.template.includes('3d') ? (shot.template === 'battle3d' ? '揭示俯冲' : '推近') : '定场'));
  const stage = useRef<HTMLDivElement>(null);
  const pref = useRef<PlayerRef>(null);
  const [sw, setSw] = useState(800);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSw(e.contentRect.width));
    if (stage.current) ro.observe(stage.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => setObjs(initial(shot, line, dur)), [shot.id]);
  // the player has ceil(dur/2) frames (15 fps): t = dur (the last keyframe, the end of the ruler) would seek one past the end and blank it
  useEffect(() => void pref.current?.seekTo(Math.max(0, Math.min(Math.ceil(shot.dur / 2) - 1, Math.round(t * 15)))), [t]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now();
    const step = (now: number) => {
      setT((x) => {
        const n = x + (now - last) / 1000;
        return n >= dur ? 0 : n;
      });
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, dur]);

  const spec = useMemo(() => ({...shot.spec, subtitle: null, quote: undefined, hud: shot.spec.hud ? {...shot.spec.hud, year: undefined} : undefined, draft: true}), [shot]);
  const [fw, fh] = Array.isArray((shot.spec as any)?.size) ? (shot.spec as any).size as [number, number] : [1920, 1080];
  const K = sw / fw;
  const sel = objs.find((o) => o.id === cur);
  const selNow = sel ? at(sel, t, mode) : null;

  const setAtT = (id: string, patch: Partial<KF>) => setObjs((os) => os.map((o) => {
    if (o.id !== id) return o;
    const near = o.kfs.findIndex((k) => Math.abs(k.t - t) < 0.06);
    if (near >= 0) return {...o, kfs: o.kfs.map((k, i) => (i === near ? {...k, ...patch} : k))};
    if (auto) return {...o, kfs: [...o.kfs, {...at(o, t, mode), ...patch, t}].sort((a, b) => a.t - b.t)};
    return {...o, kfs: o.kfs.map((k) => ({...k, ...('x' in patch ? {x: k.x + (patch.x! - at(o, t, mode).x)} : {}), ...('y' in patch ? {y: k.y + (patch.y! - at(o, t, mode).y)} : {}), ...('s' in patch ? {s: patch.s!} : {}), ...('o' in patch ? {o: patch.o!} : {}), ...('color' in patch ? {color: patch.color!} : {})}))};
  }));
  const drag = (e: React.MouseEvent, o: Obj, kind: 'move' | 'scale') => {
    e.stopPropagation();
    e.preventDefault();
    if (o.locked) return setCur(o.id);
    setCur(o.id);
    setPlaying(false);
    const r = stage.current!.getBoundingClientRect();
    const v0 = at(o, t, mode);
    const x0 = e.clientX, y0 = e.clientY;
    const move = (m: MouseEvent) => {
      if (kind === 'move') setAtT(o.id, {x: Math.max(0, Math.min(100, v0.x + ((m.clientX - x0) / r.width) * 100)), y: Math.max(0, Math.min(100, v0.y + ((m.clientY - y0) / r.height) * 100))});
      else setAtT(o.id, {s: Math.max(0.2, Math.min(4, v0.s * (1 + (m.clientX - x0) / 200)))});
    };
    const up = () => (window.removeEventListener('mousemove', move), window.removeEventListener('mouseup', up));
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  const addObj = (type: string) => {
    const id = `${type}-${Date.now() % 100000}`;
    const text = type === '人名牌' ? tx('周公 · 姬旦') : type === '数字卡' ? tx('71 国') : type === '印章' ? tx('实证') : type === '原文卡' ? tx('原文') : type === '角色' ? tx('周公（资产）') : type === '道具' ? tx('金縢铜匣子（资产）') : tx('文字');
    setObjs((os) => [...os, {id, type, label: type, text, kfs: [{t: Math.min(t, dur - 1), x: 50, y: 45, s: 0.8, o: 0, color: '#e0b862'}, {t: Math.min(t + 0.5, dur), x: 50, y: 45, s: 1, o: 1, color: '#e0b862'}]}]);
    setCur(id);
  };
  const applyIn = (o: Obj, how: string) => {
    const t0 = o.kfs[0].t, base = at(o, t0 + 0.6, mode);
    const first: KF = {...base, t: t0, ...(how === '淡入' ? {o: 0} : how === '从左滑入' ? {x: base.x - 25, o: 0} : how === '从下浮起' ? {y: base.y + 8, o: 0} : {s: 0.3, o: 0})};
    setObjs((os) => os.map((x) => (x.id === o.id ? {...x, kfs: [first, {...base, t: t0 + 0.6}, ...x.kfs.filter((k) => k.t > t0 + 0.6)]} : x)));
  };

  return (
    <div className="pc">
      <div className="pw-pv-bar">
        <button className="icon-btn" title={tx('回到播放')} onClick={onClose}><i className="codicon codicon-arrow-left" /></button>
        <b>{tx('镜头')} {shot.id}</b><span className="dim">{shot.template} · {dur.toFixed(1)} {tx('秒')}</span>
        <span className="spacer" />
        <select className="pc-sel" value="" onChange={(e) => e.target.value && addObj(e.target.value)}>
          <option value="">{tx('＋ 添加对象')}</option>{TYPES.map((x) => <option key={x}>{x}</option>)}
        </select>
        <label className="check" title={tx('开着时，在播放头位置修改对象，会自动在这里打一个关键帧（剪映的做法）')}><input type="checkbox" checked={auto} onChange={() => setAuto(!auto)} />{tx('自动关键帧')}</label>
        <select className="pc-sel" value={mode} onChange={(e) => setMode(e.target.value as Ease)} title={tx('关键帧之间怎么过渡')}>
          <option value="ease">{tx('缓入缓出')}</option><option value="linear">{tx('匀速')}</option>
        </select>
      </div>
      <div className="pc-main">
        <div className="pc-stage" ref={stage} onMouseDown={() => setCur(null)} style={fh > fw ? {aspectRatio: `${fw} / ${fh}`, flex: '0 0 auto', height: '70vh', minWidth: 0} : undefined}>
          <Player ref={pref} component={ShotOnly as any} inputProps={{spec}} durationInFrames={Math.max(1, Math.ceil(shot.dur / 2))} fps={15}
            compositionWidth={fw} compositionHeight={fh} style={{width: '100%', aspectRatio: `${fw} / ${fh}`}} />
          {objs.map((o) => {
            const v = at(o, t, mode);
            if (v.o <= 0.01 && cur !== o.id) return null;
            return (
              <div key={o.id} className={`pc-obj t-${o.type} ${cur === o.id ? 'sel' : ''} ${o.locked ? 'locked' : ''}`} onMouseDown={(e) => drag(e, o, 'move')}
                style={{left: `${v.x}%`, top: `${v.y}%`, opacity: Math.max(v.o, cur === o.id ? 0.35 : 0), transform: `translate(-50%,-50%) scale(${v.s})`, fontSize: 40 * K, color: v.color}}>
                {o.type === '原文卡' ? <><div className="q">{tx('「')}{o.text}{tx('」')}</div>{o.src && <div className="src" style={{fontSize: 20 * K}}>—— {o.src}</div>}</> : o.text}
                {cur === o.id && !o.locked && <span className="pc-handle" onMouseDown={(e) => drag(e, o, 'scale')} />}
              </div>
            );
          })}
        </div>
        <div className="pc-props">
          {sel && selNow ? (
            <>
              <div className="pc-ph">{sel.label}{sel.locked && <span className="dim"> {tx('· 系统对象，位置固定')}</span>}</div>
              <label>{tx('内容')}<input className="text" value={sel.text} onChange={(e) => setObjs((os) => os.map((o) => (o.id === sel.id ? {...o, text: e.target.value} : o)))} /></label>
              {sel.type === '原文卡' && <label>{tx('出处')}<input className="text" value={sel.src ?? ''} onChange={(e) => setObjs((os) => os.map((o) => (o.id === sel.id ? {...o, src: e.target.value} : o)))} /></label>}
              <div className="pc-grid">
                <label>X %<input className="text" type="number" value={selNow.x.toFixed(1)} onChange={(e) => setAtT(sel.id, {x: +e.target.value})} /></label>
                <label>Y %<input className="text" type="number" value={selNow.y.toFixed(1)} onChange={(e) => setAtT(sel.id, {y: +e.target.value})} /></label>
                <label>{tx('大小')}<input className="text" type="number" step="0.05" value={selNow.s.toFixed(2)} onChange={(e) => setAtT(sel.id, {s: +e.target.value})} /></label>
                <label>{tx('透明度')}<input className="text" type="number" step="0.1" min="0" max="1" value={selNow.o.toFixed(2)} onChange={(e) => setAtT(sel.id, {o: +e.target.value})} /></label>
                <label>{tx('颜色')}<input type="color" value={selNow.color} onChange={(e) => setAtT(sel.id, {color: e.target.value})} /></label>
              </div>
              {!sel.locked && <>
                <label>{tx('入场效果')}
                  <select className="pc-sel" defaultValue="" onChange={(e) => e.target.value && applyIn(sel, e.target.value)}>
                    <option value="">{tx('选一个…')}</option>{['淡入', '从左滑入', '从下浮起', '弹出'].map((h) => <option key={h} value={h}>{tx(h)}</option>)}
                  </select>
                </label>
                <label title={tx('关键帧对齐到旁白里的某个词：以后改旁白、换语言，动画跟着这个词走')}>{tx('选中的关键帧对齐到词')}
                  <select className="pc-sel" value={sel.kfs.find((k) => Math.abs(k.t - t) < 0.06)?.word ?? ''}
                    onChange={(e) => {
                      const w = e.target.value;
                      const nt = w ? wordTime(w) : t;
                      setObjs((os) => os.map((o) => (o.id === sel.id ? {...o, kfs: o.kfs.map((k) => (Math.abs(k.t - t) < 0.06 ? {...k, word: w || undefined, t: nt} : k))} : o)));
                      setT(nt);
                    }} disabled={!sel.kfs.some((k) => Math.abs(k.t - t) < 0.06)}>
                    <option value="">{tx('（按秒数）')}</option>{words.map((w) => <option key={w} value={w}>{tx('说到「')}{w.slice(0, 10)}{tx('」时')}</option>)}
                  </select>
                </label>
                <div className="pc-btns">
                  <button className="btn secondary" onClick={() => setAtT(sel.id, {})}>{tx('◆ 在这里打关键帧')}</button>
                  <button className="btn secondary" onClick={() => setObjs((os) => os.map((o) => (o.id === sel.id && o.kfs.length > 1 ? {...o, kfs: o.kfs.filter((k) => Math.abs(k.t - t) >= 0.06)} : o)))}>{tx('删除这里的关键帧')}</button>
                  <button className="btn secondary" onClick={() => (setObjs((os) => os.filter((o) => o.id !== sel.id)), setCur(null))}>{tx('删除对象')}</button>
                </div>
              </>}
            </>
          ) : (
            <div className="dim" style={{lineHeight: 1.8}}>
              {tx('点画面上的对象选中它；拖动改位置，拖右下角改大小。')}<br />
              {tx('在时间轴上点一下移动播放头，再改对象，就在那一刻打关键帧。')}<br />
              {tx('右上角可以添加对象：文字、原文卡、人名牌、数字卡、印章，或资产库里的角色和道具。')}
            </div>
          )}
          <div className="pc-cam">
            <div className="pc-ph">{tx('运镜')}</div>
            <select className="pc-sel" value={cam} onChange={(e) => setCam(e.target.value)}>{CAMERA_TEMPLATES.map((c) => <option key={c} value={c}>{tx(c)}</option>)}</select>
            <div className="dim" style={{fontSize: 12, marginTop: 4}}>
              {cam === '揭示俯冲' ? tx('参数：开场位置 · 俯瞰高度 · 焦点（倒戈处）· 冲击时刻') : cam === '定场' ? tx('参数：轻微呼吸感 0–1') : tx('参数：目标对象 · 起止距离 · 曲线')}
              <br />{tx('（原型：运镜还不会改变上面的画面）')}
            </div>
          </div>
        </div>
      </div>
      <Timeline dur={dur} t={t} setT={(x) => (setPlaying(false), setT(x))} objs={objs} cur={cur} setCur={setCur} sub={sub} words={words} wordTime={wordTime}
        playing={playing} setPlaying={setPlaying} cam={cam} />
    </div>
  );
}

function Timeline({dur, t, setT, objs, cur, setCur, sub, words, wordTime, playing, setPlaying, cam}: {
  dur: number; t: number; setT: (t: number) => void; objs: Obj[]; cur: string | null; setCur: (s: string) => void; sub: any;
  words: string[]; wordTime: (w: string) => number; playing: boolean; setPlaying: (p: boolean) => void; cam: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const pct = (x: number) => `${(100 * x) / dur}%`;
  const scrub = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const go = (cx: number) => setT(Math.max(0, Math.min(dur, ((cx - r.left) / r.width) * dur)));
    go(e.clientX);
    const move = (m: MouseEvent) => go(m.clientX);
    const up = () => (window.removeEventListener('mousemove', move), window.removeEventListener('mouseup', up));
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  const ticks = Array.from({length: Math.floor(dur) + 1}, (_, i) => i);
  return (
    <div className="pc-tl">
      <div className="pc-tl-row head">
        <div className="pc-tl-name">
          <button className="icon-btn" onClick={() => setPlaying(!playing)}><i className={`codicon codicon-${playing ? 'debug-pause' : 'play'}`} /></button>
          <span className="dim">{t.toFixed(2)}s</span>
        </div>
        <div className="pc-tl-track ruler" ref={ref} onMouseDown={scrub}>
          {ticks.map((i) => <span key={i} style={{left: pct(i)}}>{i}s</span>)}
          <i className="pc-ph-line" style={{left: pct(t)}} />
        </div>
      </div>
      <div className="pc-tl-row">
        <div className="pc-tl-name">{tx('旁白')}</div>
        <div className="pc-tl-track" onMouseDown={scrub}>
          {sub && <div className="pc-bar say" style={{left: pct(sub.from / 30), width: pct(Math.min(dur, sub.to / 30) - sub.from / 30)}}>{(sub.text as string).replace(/[【】]/g, '')}</div>}
          {sub && words.map((w) => <i key={w} className="pc-word" style={{left: pct(wordTime(w))}} title={w} />)}
          <i className="pc-ph-line" style={{left: pct(t)}} />
        </div>
      </div>
      <div className="pc-tl-row">
        <div className="pc-tl-name">{tx('运镜')}</div>
        <div className="pc-tl-track"><div className="pc-bar cam" style={{left: 0, width: '100%'}}>{tx(cam)}</div><i className="pc-ph-line" style={{left: pct(t)}} /></div>
      </div>
      {objs.map((o) => {
        const a = Math.min(...o.kfs.map((k) => k.t)), b = Math.max(...o.kfs.map((k) => k.t));
        return (
          <div key={o.id} className={`pc-tl-row ${cur === o.id ? 'sel' : ''}`} onClick={() => setCur(o.id)}>
            <div className="pc-tl-name">{o.label}</div>
            <div className="pc-tl-track" onMouseDown={scrub}>
              <div className="pc-bar obj" style={{left: pct(a), width: pct(Math.max(0.05, b - a))}} />
              {o.kfs.map((k, i) => <i key={i} className={`pc-kf ${k.word ? 'anch' : ''}`} style={{left: pct(k.t)}} title={k.word ? tx('对齐到「{0}」', k.word) : `${k.t.toFixed(2)}s`}
                onMouseDown={(e) => (e.stopPropagation(), setCur(o.id), setT(k.t))} />)}
              <i className="pc-ph-line" style={{left: pct(t)}} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function initial(shot: ShotStatus, line: Line | undefined, dur: number): Obj[] {
  const out: Obj[] = [];
  const sub = shot.spec.subtitle;
  if (sub) out.push({id: 'sub', type: '字幕', label: tx('字幕'), text: (sub.text as string).replace(/[【】]/g, ''), locked: true,
    kfs: [{t: sub.from / 30, x: 50, y: 91, s: 1, o: 1, color: '#f6f1e7'}, {t: Math.min(dur, sub.to / 30), x: 50, y: 91, s: 1, o: 1, color: '#f6f1e7'}]});
  if (line?.quote) out.push({id: 'quote', type: '原文卡', label: tx('原文卡'), text: line.quote[0], src: line.quote[1],
    kfs: [{t: 0.2, x: 50, y: 24, s: 0.85, o: 0, color: '#e0b862'}, {t: 0.8, x: 50, y: 22, s: 1, o: 1, color: '#e0b862'}, {t: Math.max(1, dur - 0.4), x: 50, y: 22, s: 1, o: 1, color: '#e0b862'}, {t: dur, x: 50, y: 22, s: 1, o: 0, color: '#e0b862'}]});
  const yr = shot.spec.hud?.year;
  if (yr !== undefined && yr !== null) out.push({id: 'year', type: '数字卡', label: tx('年份'), text: yearLabel(yr) + tx(' 年'),
    kfs: [{t: 0, x: 12, y: 10, s: 0.9, o: 1, color: '#f1e9d8'}, {t: dur, x: 12, y: 10, s: 0.9, o: 1, color: '#f1e9d8'}]});
  return out;
}
