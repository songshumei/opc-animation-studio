// The workbench's properties panel, right of the series tree: the timeline's selected item (music, sound, text…; the
// timeline draws its settings into `host`), and the selected shot (its board card and its settings, no preview: the
// big preview on the left shows it). Lines are edited in the tree itself.
import React from 'react';
import {ShotEditor} from '../editors/ShotEditor';
import {Episode, Series} from './model';
import {BoardBox} from './Tree';
import {CastPanel} from './Cast';
import {DescPanel} from './Desc';
import {tx} from '../i18n';
import {shotNo, lineNo} from './shotno';

type Sel = {ep: string; scene?: string; line?: string; shot?: string} | null;

export function Props({S, ep, sel, setHost, onClose}: {
  S: Series; ep: Episode; sel: Sel; setHost: (el: HTMLDivElement | null) => void; onClose: () => void;
}) {
  let sc = sel?.scene ? ep.scenes.find((x) => x.id === sel.scene) : undefined;
  let shot = sel?.shot && ep.st?.shots.some((s) => s.id === sel.shot) ? sel.shot : null;
  // a line picked in the tree: show its shot; a line with no shot of its own is carried by the shot before it
  // (one shot may span several lines), so show that one, and say so
  let carriedBy: string | null = null;
  if (!shot && sel?.line) {
    const all = ep.scenes.flatMap((s) => s.lines.map((l) => ({l, s})));
    const i = all.findIndex((x) => x.l.id === sel.line);
    if (i >= 0 && all[i].l.shots.length) [shot, sc] = [all[i].l.shots[0], all[i].s];
    else for (let k = i - 1; k >= 0; k--) {
      if (all[k].l.seg !== all[i].l.seg) break;
      if (all[k].l.shots.length) { [shot, sc] = [all[k].l.shots[all[k].l.shots.length - 1], all[k].s]; carriedBy = shot; break; }
    }
    if (shot && !ep.st?.shots.some((s) => s.id === shot)) shot = null;
  }
  const st = ep.st?.shots.find((s) => s.id === shot);
  return (
    <div className="pp">
      <div className="pp-top"><b>{shot ? tx('镜头属性') : tx('属性')}</b><span className="spacer" />
        <button className="icon-btn" title={tx('收起属性栏')} onClick={onClose}><i className="codicon codicon-close" /></button></div>
      <div ref={setHost} className="pp-host" />
      {shot && sc && (
        <div className="pp-shot">
          {carriedBy && <div className="pp-note dim">{tx('这一句没有自己的镜头，接着用上一个镜头 {0}', shotNo(ep, carriedBy))}</div>}
          <DescPanel key={'d' + shot} project={S.id} episode={ep.id} shot={shot} no={shotNo(ep, shot)} from={st!.from} dur={st!.dur} board={st!.board ?? {}} />
          <CastPanel key={'c' + shot} project={S.id} episode={ep.id} shot={shot} no={shotNo(ep, shot)} sceneNo={sc.no} tone={JSON.stringify([ep.version, S.config?.defaults])} />
          <BoardBox key={shot} e={ep} sc={sc} id={shot} pickShot={() => {}} lines={sc.lines.filter((l) => l.shots.includes(shot))} />
          <div className="pp-editor"><ShotEditor key={shot} project={S.id} episode={ep.id} shot={shot} no={shotNo(ep, shot)} lineNo={lineNo(ep, ep.st?.shots.find((s) => s.id === shot)?.line ?? '')} tabKey={`wb-shot:${S.id}/${ep.id}/${shot}`} compact /></div>
        </div>
      )}
    </div>
  );
}
