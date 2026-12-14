import React from 'react';
import {loadFont} from '@remotion/fonts';
import {Easing, interpolate, staticFile} from 'remotion';

/**
 * Look v2 "墨夜鎏金" (ink night & gilt): deep ink-blue grounds, gilt and cinnabar accents, jade as the cool
 * counterpoint. Scene components only use these names, so retuning here restyles every template.
 */
export const C = {
  ink: '#0b1020',
  ink2: '#151c30',
  night: '#101830',
  paper: '#f1e9d8',
  paperDark: '#c9bda3',
  vermilion: '#cf3d2e',
  bronze: '#b98a4a',
  bronzeDark: '#5b4426',
  jade: '#3fa391',
  gold: '#e0b862',
  goldDeep: '#a47b33',
  zhou: '#e8823f',
  shang: '#c9a23f',
  grey: '#8d93a6',
  white: '#f6f1e7',
  skin: '#f2cda8',
  meme: '#ffd84a',
  glass: 'rgba(11,16,32,.74)',
  hair: 'rgba(224,184,98,.55)',
};

loadFont({family: 'Noto Serif SC', url: staticFile('fonts/NotoSerifSC.ttf'), weight: '200 900'});
loadFont({family: 'Noto Sans SC', url: staticFile('fonts/NotoSansSC.ttf'), weight: '100 900'});

/** Body / subtitles. */
export const FONT = '"Noto Sans SC", "WenQuanYi Micro Hei", sans-serif';
/** Titles, names, cards. */
export const SERIF = '"Noto Serif SC", "Noto Sans SC", serif';
loadFont({family: 'LXGW WenKai', url: staticFile('fonts/LXGWWenKaiLite-Regular.ttf'), weight: '400'});
/** 字幕字体 (系列设置「字幕字体」, spec.sub.font): sans 黑体 / serif 宋体 / kai 楷体 (server: wb.SUB_FONTS) */
export const SUB_FONTS: Record<string, string> = {sans: FONT, serif: SERIF, kai: '"LXGW WenKai", "Noto Sans SC", sans-serif'};

/** 0..1 progress between frames a and b, eased. */
export const prog = (f: number, a: number, b: number, ease = Easing.inOut(Easing.cubic)) =>
  interpolate(f, [a, b], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease});

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Deterministic pseudo-random in [0,1). */
export const rnd = (seed: number) => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/** Logical frame rate. Draft renders run at 15 fps, but every frame number in specs and scenes stays in 30-fps units. */
export const FPS = 30;
/** Draft mode (build.py --draft): 3D scenes swap detailed assets for plain blocks and skip particles. */
export const DraftCtx = React.createContext(false);
export const useDraft = () => React.useContext(DraftCtx);

export type SceneProps = {f: number; dur: number; params: any};
