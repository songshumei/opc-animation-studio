// 白面具脸（B8 / B1 那种纯白脸 + 黑椭圆眼）的表情层：眨眼、眼珠左右看、说话嘴一张一合。
// 图片层（layers.tsx 的 image.face）和纸偶的身体图（puppet.tsx 的 body.face）共用。
import React from 'react';
import {clamp, keyed, rnd} from './kit';

export type FaceSpec = {eyes: [number, number][]; eye: [number, number]; mouth?: [number, number]; mouthW?: number; skin?: string; ink?: string;
  blink?: boolean | number[]; shine?: boolean; look?: {at: number; x?: number; y?: number; ease?: string}[]; talk?: [number, number][]};

/** 眨眼：0 = 睁开，1 = 闭上。自动眨眼每 2.5–4.5 秒一次（按层位置错开，几个人不会同时眨），一次约 5 帧。 */
export const blinkAt = (F: FaceSpec, tSec: number, k: number, dur: number, seed: number) => {
  const one = (t0: number) => { const d = tSec - t0; return d < 0 || d > 0.17 ? 0 : Math.sin((d / 0.17) * Math.PI); };
  if (Array.isArray(F.blink)) return Math.max(0, ...F.blink.map((a) => one((a * dur) / 30)));
  if (!F.blink) return 0;
  let t = 0.6 + rnd(seed) * 1.5, out = 0;
  for (let i = 0; t < tSec + 1 && i < 200; i++) { out = Math.max(out, one(t)); t += 2.5 + rnd(seed + i * 3.1) * 2; }
  return out;
};

/** 白面具脸：在原图上盖一层眼皮 / 眼珠 / 嘴。坐标是图片内的比例，所以跟着这张图一起移动、旋转、缩放。 */
export const FaceView: React.FC<{F: FaceSpec; w: number; k: number; tSec: number; dur: number; seed: number; idle?: boolean}> = ({F, w, k, tSec, dur, seed, idle}) => {
  const ink = F.ink ?? '#141010', skin = F.skin ?? '#fbf8f3';
  const ew = F.eye[0] * w, eh = F.eye[1] * w;
  const bl = blinkAt(idle && F.blink === undefined ? {...F, blink: true} : F, tSec, k, dur, seed);
  const lk = F.look?.length ? keyed({x: 0, y: 0}, F.look, k) : null;
  let mouth = 0;
  for (const [a, u] of F.talk ?? []) if (k >= a && k < u) {
    const t = tSec * 30;
    mouth = Math.max(0, Math.sin(t * 0.9) * 0.6 + Math.sin(t * 0.37 + 1) * 0.4) * clamp((k - a) * dur / 3) * clamp((u - k) * dur / 3);
  }
  return (
    <div style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {F.eyes.map(([u, v], i) => {
        const box = {position: 'absolute' as const, left: `${u * 100}%`, top: `${v * 100}%`, overflow: 'visible'};
        const dx = (lk?.x ?? 0) * ew, dy = (lk?.y ?? 0) * ew;
        return (
          <svg key={i} style={box} width={1} height={1}>
            {lk && <>
              <ellipse cx={0} cy={0} rx={ew * 0.66} ry={eh * 0.62} fill={skin} />
              <ellipse cx={dx} cy={dy} rx={ew / 2} ry={eh / 2} fill={ink} />
              {F.shine && <circle cx={dx + ew * 0.16} cy={dy - eh * 0.2} r={Math.max(1, ew * 0.11)} fill="#fff" />}
            </>}
            {bl > 0.02 && <>
              {/* 眼皮从上往下盖，下沿一道墨线；全闭时是一条弯线 */}
              <rect x={-ew * 0.7 + Math.min(0, dx)} y={-eh * 0.68 + Math.min(0, dy)} width={ew * 1.4 + Math.abs(dx)} height={(eh * 1.36 + Math.abs(dy)) * bl} fill={skin} />
              <path d={`M${-ew * 0.62 + dx},${-eh * 0.68 + eh * 1.36 * bl * 0.95 + dy} q${ew * 0.62},${eh * 0.22 * bl} ${ew * 1.24},0`} stroke={ink} strokeWidth={Math.max(1.5, ew * 0.16)} fill="none" strokeLinecap="round" />
            </>}
          </svg>
        );
      })}
      {F.mouth && mouth > 0.04 && (
        <svg style={{position: 'absolute', left: `${F.mouth[0] * 100}%`, top: `${F.mouth[1] * 100}%`, overflow: 'visible'}} width={1} height={1}>
          <ellipse cx={0} cy={0} rx={(F.mouthW ?? F.eye[0] * 1.3) * w / 2} ry={((F.mouthW ?? F.eye[0] * 1.3) * w / 2) * (0.25 + 0.75 * mouth)} fill="#5e2422" stroke={ink} strokeWidth={Math.max(1.2, ew * 0.12)} />
        </svg>
      )}
    </div>
  );
};

