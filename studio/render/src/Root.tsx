import React from 'react';
import {AbsoluteFill, Composition, Sequence} from 'remotion';
import {ShotSpec, ShotView} from './shot';

const sample: ShotSpec = {id: 'sample', template: 'counter', dur: 90, camera: {}, params: {to: 790, unit: '年'}, overlays: []};

/** Whole-episode preview for Remotion Studio: the same ShotView, laid end to end (no audio). */
const Preview: React.FC<{shots: (ShotSpec & {from: number})[]}> = ({shots}) => (
  <AbsoluteFill>
    {shots.map((s) => (
      <Sequence key={s.id} from={s.from} durationInFrames={s.dur} name={s.id}>
        <ShotView spec={s} />
      </Sequence>
    ))}
  </AbsoluteFill>
);

export const Root: React.FC = () => (
  <>
    <Composition id="shot" component={ShotView as any} durationInFrames={90} fps={30} width={1920} height={1080}
      defaultProps={{spec: sample}} calculateMetadata={({props}: any) => {
        // size: [w, h] for a 9:16 episode (build.py), else 1920x1080
        const [width, height] = props.spec.size ?? [1920, 1080];
        return props.spec.draft ? {durationInFrames: Math.ceil(props.spec.dur / 2), fps: 15, width, height} : {durationInFrames: props.spec.dur, width, height};
      }} />
    <Composition id="preview" component={Preview as any} durationInFrames={90} fps={30} width={1920} height={1080}
      defaultProps={{shots: []}}
      calculateMetadata={({props}: any) => ({durationInFrames: Math.max(1, props.shots.reduce((a: number, s: any) => Math.max(a, s.from + s.dur), 0))})} />
  </>
);
