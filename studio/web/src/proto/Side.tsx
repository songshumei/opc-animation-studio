// The editing mode's side panel (剪辑): an outline to jump around in, and the properties of whatever is selected.
// Outline: segments → scenes, one row each; only one scene at a time opens to its lines (the current one by default).
// Properties: the timeline's selected item (music, sound, text…) is drawn into `host` by the timeline itself;
// under it the selected line and shot.
import React, {useEffect, useRef, useState} from 'react';
import {ShotEditor} from '../editors/ShotEditor';
import {confirmBox} from '../ui';
import {EText, ESelect, saveOps} from './edit';
import {ROLES} from './mock';
import {Episode, fmt, KItem, Line, Scene, Series, yearLabel} from './model';
import {BoardBox, hl, list, Refs} from './Tree';
import {tx} from '../i18n';

type Sel = {ep: string; scene?: string; line?: string; shot?: string} | null;

export function Outline({S, ep, sel, setEp, onScene, onLine}: {
  S: Series; ep: Episode; sel: Sel; setEp: (id: string) => void; onScene: (sc: Scene) => void; onLine: (sc: Scene, l: Line) => void;
}) {
  const [openSc, setOpenSc] = useState<string | null>(sel?.scene ?? null);
  const [shutSeg, setShutSeg] = useState<Set<string>>(() => new Set());
  const box = useRef<HTMLDivElement>(null);
  // the selected scene opens (and the one open before closes); its current line scrolls into view
  useEffect(() => { if (sel?.scene) setOpenSc(sel.scene); }, [sel?.scene]);
  useEffect(() => {
    const k = sel?.line ? `ol:${sel.line}` : sel?.scene ? `os:${sel.scene}` : '';
    if (k) setTimeout(() => box.current?.querySelector(`[data-k="${k}"]`)?.scrollIntoView({block: 'nearest'}), 60);
  }, [sel?.line, sel?.scene]);
  return (
    <div className="ol" ref={box}>
      {S.episodes.length > 1 && (
        <select className="ol-ep" value={ep.id} onChange={(e) => setEp(e.target.value)}>
          {S.episodes.map((e) => <option key={e.id} value={e.id}>{e.id} · {e.title}</option>)}
        </select>
      )}
      {ep.segments.map((g, gi) => {
        const shut = shutSeg.has(g.id);
        return (
          <div key={g.id} className="ol-g">
            <div className="ol-seg" onClick={() => setShutSeg((s) => { const n = new Set(s); n.has(g.id) ? n.delete(g.id) : n.add(g.id); return n; })}>
              <i className={`codicon codicon-chevron-${shut ? 'right' : 'down'}`} />
              <b>{/^[①-⑳]/.test(g.title) ? g.title : `${gi + 1}. ${g.title}`}</b>
              <span className="spacer" /><span className="dim">{g.scenes.some((s) => s.lines.length) ? fmt(g.from) : ''}</span>
            </div>
            {!shut && g.scenes.map((sc) => {
              const open = openSc === sc.id;
              const cur = sel?.scene === sc.id;
              return (
                <div key={sc.id} className="ol-scw">
                  <div className={`ol-sc ${cur ? 'cur' : ''}`} data-k={`os:${sc.id}`} onClick={() => (setOpenSc(sc.id), onScene(sc))}>
                    <i className={`codicon codicon-chevron-${open ? 'down' : 'right'}`} onClick={(e) => (e.stopPropagation(), setOpenSc(open ? null : sc.id))} />
                    <span className="ol-no">{sc.sid ? tx('第 {0} 场', sc.no) : tx('未分场')}</span>
                    {sc.sid && <span className={`pw-role r-${sc.role}`}>{sc.role}</span>}
                    <span className="ol-txt">{sc.point}</span>
                    <span className="dim ol-time">{sc.lines.length ? fmt(sc.from) : ''}</span>
                  </div>
                  {open && sc.lines.map((l) => (
                    <div key={l.id} className={`ol-line ${sel?.line === l.id ? 'cur' : ''}`} data-k={`ol:${l.id}`} onClick={() => onLine(sc, l)} title={l.text}>
                      <span className="dim ol-id">{l.id}</span>
                      <span className="ol-txt">{l.who ? `【${l.who}】` : ''}{l.speak ? l.text.replace(/[【】]/g, '') : tx('（停顿）')}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export function Props({S, ep, sel, kmap, setHost, onPickShot}: {
  S: Series; ep: Episode; sel: Sel; kmap: Record<string, KItem>; setHost: (el: HTMLDivElement | null) => void; onPickShot: (id: string) => void;
}) {
  const sc = sel?.scene ? ep.scenes.find((x) => x.id === sel.scene) : undefined;
  const line = sc && sel?.line ? sc.lines.find((l) => l.id === sel.line) : undefined;
  const shot = sel?.shot && ep.st?.shots.some((s) => s.id === sel.shot) ? sel.shot : null;
  return (
    <div className="pp">
      <div ref={setHost} className="pp-host" />
      {line && sc && <LineCard e={ep} sc={sc} l={line} kmap={kmap} shot={shot} onPickShot={onPickShot} />}
      {!line && sc && <SceneCard e={ep} sc={sc} />}
      {shot && sc && (
        <div className="pp-shot">
          <BoardBox e={ep} sc={sc} id={shot} pickShot={() => {}} lines={sc.lines.filter((l) => l.shots.includes(shot))} />
          <div className="pw-shotset"><ShotEditor key={shot} project={S.id} episode={ep.id} shot={shot} tabKey={`wb-shot:${S.id}/${ep.id}/${shot}`} /></div>
        </div>
      )}
      {!sc && <div className="dim pp-empty">{tx('在轨道或大纲里点一个镜头、一句旁白，或轨道上的配乐、音效、文字，这里显示它的设置。')}</div>}
    </div>
  );
}

function SceneCard({e, sc}: {e: Episode; sc: Scene}) {
  const set = (fields: any, what: string) => saveOps(e.doc.project, e.id, e.version, [{op: 'set', kind: 'scene', id: sc.sid, fields}], tx('第 {0} 场 {1}', sc.no, what));
  if (!sc.sid) return <div className="pp-card dim">{tx('这几句还没归到哪一场')}</div>;
  return (
    <div className="pp-card">
      <div className="pp-h"><b>{tx('第 {0} 场', sc.no)}</b>
        <ESelect className={`pw-role r-${sc.role}`} value={sc.role} options={ROLES} onSave={(v) => set({role: v}, tx('作用'))} />
        <span className="dim">{sc.lines.length} {tx('句 ·')} {fmt(sc.to - sc.from)}</span></div>
      <div className="pp-f"><span className="pw-fk">{tx('要点')}</span><EText value={sc.point} multiline placeholder={tx('这一场要让观众明白什么？')} onSave={(v) => set({point: v}, tx('要点'))} /></div>
      <div className="pp-f"><span className="pw-fk">{tx('画面意思')}</span><EText value={sc.visual} multiline placeholder={tx('关掉声音时，画面在讲什么？')} onSave={(v) => set({visual: v}, tx('画面意思'))} /></div>
    </div>
  );
}

function LineCard({e, sc, l, kmap, shot, onPickShot}: {e: Episode; sc: Scene; l: Line; kmap: Record<string, KItem>; shot: string | null; onPickShot: (id: string) => void}) {
  const ops = (list: any[], label: string) => saveOps(e.doc.project, e.id, e.version, list, label);
  const set = (fields: any, what: string) => ops([{op: 'set', kind: 'line', id: l.id, fields}], tx('句 {0} {1}', l.id, what));
  const first = sc.lines[0]?.id === l.id;
  return (
    <div className="pp-card">
      <div className="pp-h"><b>{tx('句')} {l.id}</b><span className="dim">{fmt(l.from)} · {sc.sid ? tx('第 {0} 场', sc.no) : tx('未分场')}</span>
        <span className="spacer" />
        <button className="icon-btn" title={tx('在下面加一句')} onClick={() => ops([{op: 'add_line', after: l.id, text: tx('（新的一句）')}], tx('在 {0} 后加一句', l.id))}><i className="codicon codicon-add" /></button>
        {!first && <button className="icon-btn" title={tx('从这一句开始分出新的一场')} onClick={() => ops([{op: 'split_scene', at: l.id}], tx('从 {0} 分场', l.id))}><i className="codicon codicon-split-vertical" /></button>}
        <button className="icon-btn" title={tx('删除这一句')} onClick={() => confirmBox(tx('删除这一句'), tx('删除句 {0}？（Ctrl+Z 可撤销）', l.id), tx('删除'), true).then((ok) => ok && ops([{op: 'del_line', id: l.id}], tx('删除句 {0}', l.id)))}><i className="codicon codicon-trash" /></button>
      </div>
      <div className="pp-say">
        {l.who && <span className="pp-who">{l.who}</span>}
        {l.speak ? <EText value={l.text} multiline render={hl} onSave={(v) => set({text: v}, '旁白')} title={tx('点击修改旁白（会重新配音）；【】括起来的词在字幕里高亮')} /> : <span className="dim">{tx('（无旁白，停顿）')}</span>}
      </div>
      {l.speak && e.hasEn && (
        <div className={`pw-en ${l.en ? '' : 'missing'}`}><span className="pw-en-k">EN</span>
          <EText value={l.en ?? ''} multiline placeholder={tx('还没有英文译文，点这里写')} onSave={(v) => set({en: v}, '英文译文')} /></div>
      )}
      <div className="pp-f"><span className="pw-fk">{tx('画面原文')}</span>
        <EText value={l.quote?.[0] ?? ''} placeholder="—" onSave={(v) => set({quote: v.replace(/^[「“"]|[」”"]$/g, ''), ...(v ? {} : {quote_src: ''})}, '原文')} />
        {l.quote && <><span className="pw-fk">{tx('出处')}</span><EText value={l.quote[1] ?? ''} placeholder="—" onSave={(v) => set({quote_src: v}, '原文出处')} /></>}
      </div>
      <div className="pp-f"><span className="pw-fk">{tx('编号')}</span>
        <EText value={list(l.refs)} placeholder="—" onSave={(v) => set({refs: v}, '编号')} render={() => <Refs refs={l.refs} kmap={kmap} />} />
        <span className="pw-fk">{tx('年份')}</span>
        <EText value={l.year === undefined ? '' : String(l.year)} placeholder="—" onSave={(v) => set({year: v.trim()}, '年份')} render={(v) => yearLabel(+v)} />
      </div>
      {(l.opens.length > 0 || l.closes.length > 0) && <div className="pp-f">
        {l.opens.map((q) => <span key={q} className="pw-q"><i className="codicon codicon-question" /> {tx('抛出：')}{e.questions[q] ?? q}</span>)}
        {l.closes.map((q) => <span key={q} className="pw-q ok"><i className="codicon codicon-pass" /> {tx('解开：')}{e.questions[q] ?? q}</span>)}
      </div>}
      <div className="pp-f"><span className="pw-fk">{tx('镜头')}</span>
        {l.shots.map((id) => <button key={id} className={`pp-chip ${shot === id ? 'on' : ''}`} onClick={() => onPickShot(id)}>{id}</button>)}
        {!l.shots.length && <span className="dim">{tx('（和上一句共用镜头）')}</span>}
      </div>
    </div>
  );
}
