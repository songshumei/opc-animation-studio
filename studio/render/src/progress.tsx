// 进度条 (系列设置「进度条」, 2026-12-16): a thin bar along the bottom of the episode. The played part fills gold from left
// to right; white lines split the big segments; each segment's short name sits in its middle. The preview draws it here
// (player.tsx); the export lays the same bar over the joined clips (pipeline/build.py progress_layers: keep the numbers
// below and there in step). It is never drawn into a shot: shots stay independent of where they sit in the episode.
import React from 'react';
import {FONT} from './theme';

export type ProgressSeg = {name: string; a: number; b: number};   // episode frames [a, b)

// sizes for a 1080-high (or 1080-wide) frame; scaled by min(W, H) / 1080
export const PB = {h: 34, font: 20, line: 2, track: 'rgba(0,0,0,0.2)', fill: 'rgba(226,170,60,0.85)', sep: 'rgba(255,255,255,0.75)'};

/** f: episode frame (30 fps); total: the episode's frames. */
export const ProgressBar: React.FC<{segs: ProgressSeg[]; total: number; f: number; W: number; H: number}> = ({segs, total, f, W, H}) => {
  const u = Math.min(W, H) / 1080, h = Math.round(PB.h * u), fs = PB.font * u;
  const p = Math.max(0, Math.min(1, f / Math.max(1, total)));
  return (
    <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: h, background: PB.track, pointerEvents: 'none'}}>
      <div style={{position: 'absolute', left: 0, top: 0, bottom: 0, width: `${p * 100}%`, background: PB.fill}} />
      {segs.map((s, i) => {
        const x0 = (s.a / total) * W, x1 = (s.b / total) * W;
        const fits = [...s.name].length * fs * 1.05 + 12 * u <= x1 - x0;   // too narrow for its name: no name
        return (
          <React.Fragment key={i}>
            {i > 0 && <div style={{position: 'absolute', left: x0 - PB.line * u / 2, width: PB.line * u, top: 0, bottom: 0, background: PB.sep}} />}
            {fits && <div style={{position: 'absolute', left: x0, width: x1 - x0, top: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: FONT, fontWeight: 600, fontSize: fs, color: '#fff', whiteSpace: 'nowrap', textShadow: `0 0 ${3 * u}px rgba(0,0,0,.7)`}}>{s.name}</div>}
          </React.Fragment>
        );
      })}
    </div>
  );
};
