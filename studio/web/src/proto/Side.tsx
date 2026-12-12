// The workbench's properties panel, right of the series tree: the timeline's selected item (music, sound, text…; the
// timeline draws its settings into `host`), and the selected shot (its board card and its settings, no preview: the
// big preview on the left shows it). Lines are edited in the tree itself.
import React from 'react';
import {ShotEditor} from '../editors/ShotEditor';
import {Episode, Series} from './model';
import {BoardBox} from './Tree';
import {tx} from '../i18n';
import {shotNo, lineNo} from './shotno';

type Sel = {ep: string; scene?: string; line?: string; shot?: string} | null;

export function Props({S, ep, sel, setHost, onClose}: {
  S: Series; ep: Episode; sel: Sel; setHost: (el: HTMLDivElement | null) => void; onClose: () => void;
}) {
  const sc = sel?.scene ? ep.scenes.find((x) => x.id === sel.scene) : undefined;
  const shot = sel?.shot && ep.st?.shots.some((s) => s.id === sel.shot) ? sel.shot : null;
  return (
    <div className="pp">
      <div className="pp-top"><b>{shot ? tx('镜头属性') : tx('属性')}</b><span className="spacer" />
        <button className="icon-btn" title={tx('收起属性栏')} onClick={onClose}><i className="codicon codicon-close" /></button></div>
      <div ref={setHost} className="pp-host" />
      {shot && sc && (
        <div className="pp-shot">
          <BoardBox e={ep} sc={sc} id={shot} pickShot={() => {}} lines={sc.lines.filter((l) => l.shots.includes(shot))} />
          <div className="pp-editor"><ShotEditor key={shot} project={S.id} episode={ep.id} shot={shot} no={shotNo(ep, shot)} lineNo={lineNo(ep, ep.st?.shots.find((s) => s.id === shot)?.line ?? '')} tabKey={`wb-shot:${S.id}/${ep.id}/${shot}`} compact /></div>
        </div>
      )}
    </div>
  );
}
