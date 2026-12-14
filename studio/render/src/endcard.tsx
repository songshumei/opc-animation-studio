// 结束卡（2026-12-14）：深色底，正中一个金色大字「结束」，下面是这一集的封面缩略图（params.image = "cover"，
// build.py 把 cover/h.* 复制进 public 并改成路径）。text 可改成「完」「全剧终」…
import React from 'react';
import {AbsoluteFill, Easing, Img, staticFile, useVideoConfig} from 'remotion';
import type {SceneProps} from './theme';

const SERIF = '"Noto Serif SC", serif';
const cl = (v: number) => Math.max(0, Math.min(1, v));

export const EndCard: React.FC<SceneProps> = ({f, params}) => {
  const {fps} = useVideoConfig();
  const t = f / fps;
  const a = Easing.out(Easing.cubic)(cl(t / 0.7));
  const b = Easing.out(Easing.cubic)(cl((t - 0.5) / 0.7));
  const text: string = params.text ?? '结束';
  const img: string | undefined = params.image;
  return (
    <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 40%, #1d2540 0%, #0b0f1c 60%, #05070d 100%)', alignItems: 'center'}}>
      <div style={{position: 'absolute', top: img ? 110 : 330, display: 'flex', alignItems: 'center', gap: 56, opacity: a, transform: `scale(${1.15 - 0.15 * a})`}}>
        <div style={{width: 220 * a, height: 3, background: 'linear-gradient(90deg, transparent, #e8c46a)'}} />
        <div style={{fontFamily: SERIF, fontWeight: 900, fontSize: 230, lineHeight: 1.1, letterSpacing: '0.25em', marginRight: '-0.25em',
          background: 'linear-gradient(180deg, #fff3c8 0%, #f2c75c 45%, #b9832a 100%)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
          filter: 'drop-shadow(0 6px 24px rgba(242,199,92,0.35))'}}>{text}</div>
        <div style={{width: 220 * a, height: 3, background: 'linear-gradient(90deg, #e8c46a, transparent)'}} />
      </div>
      {img && <div style={{position: 'absolute', top: 470, width: 768, height: 432, borderRadius: 14, overflow: 'hidden', border: '4px solid #e8c46a',
        boxShadow: '0 20px 60px rgba(0,0,0,0.6)', opacity: b, transform: `translateY(${(1 - b) * 40}px)`}}>
        <Img src={staticFile(img)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
      </div>}
    </AbsoluteFill>
  );
};
