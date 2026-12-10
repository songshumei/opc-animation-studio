import React from 'react';
import {AbsoluteFill, Img, spring, staticFile, useVideoConfig} from 'remotion';
import {SceneProps, prog, FPS} from './theme';

/** A cut-out character image from the global library (public/chars/<id>/<view>.png). */
export type SpriteSpec = {id: string; view?: string; x: number; y: number; h: number; flip?: boolean; enter?: 'slide' | 'pop' | 'rise'; at?: number; dim?: number; _v?: number /* image version (mtime): busts the browser cache when an asset is redrawn */};

export const Sprite: React.FC<{sp: SpriteSpec; f: number; dur: number}> = ({sp, f, dur}) => {
  const fps = FPS;
  const start = (sp.at ?? 0) * dur;
  const k = sp.enter ? spring({frame: f - start, fps, config: {damping: 14}}) : 1;
  const breathe = 1 + 0.008 * Math.sin((f + sp.x) / 14);
  const sway = Math.sin((f + sp.x) / 40) * 0.6;
  const dx = sp.enter === 'slide' ? (1 - k) * (sp.x < 960 ? -600 : 600) : 0;
  const dy = sp.enter === 'rise' ? (1 - k) * 300 : 0;
  const sc = sp.enter === 'pop' ? 0.6 + 0.4 * k : 1;
  return (
    <div style={{position: 'absolute', left: sp.x + dx, top: sp.y + dy, height: sp.h, transform: `translate(-50%, -100%) scale(${(sp.flip ? -1 : 1) * sc}, ${sc * breathe}) rotate(${sway}deg)`,
      transformOrigin: '50% 100%', opacity: Math.min(1, k * 1.5), filter: `drop-shadow(0 14px 10px rgba(0,0,0,.35)) brightness(${1 - (sp.dim ?? 0)})`}}>
      <Img src={staticFile(`chars/${sp.id}/${sp.view ?? 'front'}.png`) + (sp._v ? `?v=${sp._v}` : '')} style={{height: sp.h}} />
    </div>
  );
};

/** Generic set: AI background (Ken Burns) + library characters. */
export const SetScene: React.FC<SceneProps> = ({f, dur, params}) => {
  const k = prog(f, 0, dur, (x) => x);
  const [z0, z1] = params.bgZoom ?? [1.0, 1.06];
  return (
    <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
      <Img src={staticFile(params.bg) + (params._bgv ? `?v=${params._bgv}` : '')} style={{position: 'absolute', width: '100%', height: '100%', objectFit: 'cover',
        transform: `scale(${z0 + (z1 - z0) * k})`, filter: params.bgFilter}} />
      {params.shade && <AbsoluteFill style={{background: params.shade}} />}
      {(params.chars ?? []).map((sp: SpriteSpec, i: number) => <Sprite key={i} sp={sp} f={f} dur={dur} />)}
    </AbsoluteFill>
  );
};
