import React from 'react';
import {AbsoluteFill, Img, spring, staticFile, useVideoConfig} from 'remotion';
import geo from '../public/geo/north-china.json';
import placesLib from '../../../library/geo/places.json';  // public copy; workspace edits reach it via tools/publish-library.py
import {C, FONT, SERIF, SceneProps, lerp, prog, rnd, FPS} from './theme';

/**
 * Real-geography map. Base: Natural Earth (public domain) coastline, rivers, lakes, relief regions.
 * Hillshade: 江山时序 Jiangshan Atlas (GPL-3.0), from public-domain SRTM/GMTED2010/ETOPO1.
 */
const G: any = geo;
const PL: Record<string, any> = (placesLib as any).places;
const [LON0, , , LAT1] = G.bbox;

export const proj = (lon: number, lat: number): [number, number] => [(lon - LON0) * G.K * G.cx, (LAT1 - lat) * G.K];
// an unknown place id (e.g. a stale bundle, a typo) must not crash the whole shot: it lands far off-screen instead
export const at = (id: string) => (PL[id] ? proj(PL[id].lon, PL[id].lat) : [-9999, -9999]) as [number, number];

type View = {c: [number, number]; w: number}; // centre lon/lat, width in degrees of longitude

const viewBox = (v: View) => {
  const [x, y] = proj(v.c[0], v.c[1]);
  const w = v.w * G.K * G.cx;
  const h = (w * 1080) / 1920;
  return {x: x - w / 2, y: y - h / 2, w, h};
};

const MAIN_RIVERS = new Set(['黄河', '渭河', '汾河', '淮河', '长江', '汉水', '洛河', '泾河', '漳河', '沁河']);

const Base: React.FC<{s: number; labels?: boolean}> = ({s, labels = true}) => {
  const riverW = (r: any) => (r.name === '黄河' || r.name === '长江' ? 7 : MAIN_RIVERS.has(r.name) ? 4 : 2.2) * Math.max(0.6, s);
  const labelled = new Set<string>();
  return (
    <g>
      <defs>
        <radialGradient id="seaG" cx="80%" cy="60%" r="80%">
          <stop offset="0" stopColor="#10213a" />
          <stop offset="1" stopColor="#070d1a" />
        </radialGradient>
        <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={6 * s} result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <rect x={-200} y={-200} width={G.width + 400} height={G.height + 400} fill="url(#seaG)" />
      {G.land.map((d: string, i: number) => <path key={i} d={d} fill="#2a3142" stroke="#5a6a80" strokeWidth={1.5 * s} />)}
      <image href={staticFile('geo/north-china-relief.png')} x={0} y={0} width={G.width} height={G.height} opacity={0.95} style={{mixBlendMode: 'overlay'}} />
      {G.lakes.map((d: string, i: number) => <path key={i} d={d} fill="#173252" />)}
      {G.rivers.filter((r: any) => r.rank <= 8).map((r: any, i: number) => (
        <path key={i} d={r.d} stroke={MAIN_RIVERS.has(r.name) ? '#5fb0d6' : '#3f7290'} strokeWidth={riverW(r)} fill="none" strokeLinecap="round" strokeLinejoin="round"
          opacity={MAIN_RIVERS.has(r.name) ? 0.95 : 0.6} />
      ))}
      {labels && G.rivers.filter((r: any) => MAIN_RIVERS.has(r.name)).map((r: any, i: number) => {
        if (labelled.has(r.name)) return null;
        labelled.add(r.name);
        return (
          <text key={'rl' + i} x={r.label[0]} y={r.label[1] - 10 * s} fontSize={22 * s} fill="#8fcbe6" fontFamily={SERIF} textAnchor="middle" letterSpacing={4 * s}
            stroke="#0b1020" strokeWidth={4 * s} paintOrder="stroke">{r.name}</text>
        );
      })}
      {labels && G.relief.filter((r: any) => ['太行山', '秦岭', '吕梁山', '华北平原', '黄土高原', '山东半岛'].includes(r.name)).map((r: any) => (
        <text key={'gl' + r.en} x={r.label[0]} y={r.label[1]} fontSize={(r.kind === 'Range/mtn' ? 24 : 28) * s} fill="#cdb27a" fontFamily={SERIF}
          textAnchor="middle" letterSpacing={12 * s} opacity={0.7} stroke="#0b1020" strokeWidth={4 * s} paintOrder="stroke">{r.name}</text>
      ))}
    </g>
  );
};

const Place: React.FC<{id: string; s: number; k?: number; color?: string; big?: boolean; modern?: boolean; label?: string}> = ({id, s, k = 1, color = C.ink, big, modern, label}) => {
  const p = PL[id];
  const [x, y] = at(id);
  const r = (big ? 13 : 8) * s;
  if (k <= 0 || !p) return null;
  const kind = p.kind;
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      {kind === 'capital' ? (
        <g>
          <circle r={r * 2.2} fill={color} opacity={0.18} />
          <rect x={-r} y={-r} width={2 * r} height={2 * r} fill={color} stroke="#0b1020" strokeWidth={3 * s} transform="rotate(45)" />
        </g>
      ) : kind === 'battle' ? (
        <g stroke={C.vermilion} strokeWidth={6 * s} strokeLinecap="round">
          <line x1={-14 * s} y1={-14 * s} x2={14 * s} y2={14 * s} />
          <line x1={14 * s} y1={-14 * s} x2={-14 * s} y2={14 * s} />
        </g>
      ) : (
        <circle r={r} fill={color} stroke="#0b1020" strokeWidth={3 * s} />
      )}
      <text x={0} y={-r - 14 * s} fontSize={(big ? 40 : 32) * s} fontWeight={700} fill={C.white} fontFamily={SERIF} textAnchor="middle" letterSpacing={3 * s}
        stroke="#0b1020" strokeWidth={6 * s} paintOrder="stroke">{label ?? p.name}</text>
      {modern && p.modern && (
        <text x={0} y={r + 28 * s} fontSize={20 * s} fill="#b8b0a0" fontFamily={FONT} textAnchor="middle" stroke="#0b1020" strokeWidth={4 * s} paintOrder="stroke">
          {p.modern}
        </text>
      )}
    </g>
  );
};

const Route: React.FC<{ids: string[]; k: number; s: number; color: string; dash?: boolean; width?: number}> = ({ids, k, s, color, dash, width = 9}) => {
  const pts = ids.map(at);
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const total = seg.reduce((a, b) => a + b, 0);
  let left = total * k;
  const drawn: [number, number][] = [pts[0]];
  for (let i = 0; i < seg.length && left > 0; i++) {
    const t = Math.min(1, left / seg[i]);
    drawn.push([lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)]);
    left -= seg[i];
  }
  const tip = drawn[drawn.length - 1];
  const prev = drawn[Math.max(0, drawn.length - 2)];
  const ang = (Math.atan2(tip[1] - prev[1], tip[0] - prev[0]) * 180) / Math.PI;
  return (
    <g>
      <path d={'M' + drawn.map((p) => p.join(' ')).join(' L')} stroke={color} strokeWidth={width * 3 * s} fill="none" strokeLinecap="round" opacity={0.22} />
      <path d={'M' + drawn.map((p) => p.join(' ')).join(' L')} stroke={color} strokeWidth={width * s} fill="none" strokeLinecap="round"
        strokeDasharray={dash ? `${18 * s} ${12 * s}` : undefined} />
      {k > 0.02 && <path d={`M ${-14 * s} ${-12 * s} L ${14 * s} 0 L ${-14 * s} ${12 * s} Z`} fill={color} transform={`translate(${tip[0]} ${tip[1]}) rotate(${ang})`} />}
    </g>
  );
};

const Blob: React.FC<{id: string; r: number; color: string; k: number; label?: string; s: number}> = ({id, r, color, k, label, s}) => {
  const [x, y] = at(id);
  const n = 18;
  const pts = Array.from({length: n}).map((_, i) => {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (0.82 + 0.3 * rnd(i + id.length * 7));
    return [x + Math.cos(a) * rr * k, y + Math.sin(a) * rr * 0.8 * k];
  });
  const d = 'M' + pts.map((p) => p.map((v) => v.toFixed(0)).join(' ')).join(' L') + ' Z';
  return (
    <g>
      <path d={d} fill={color} opacity={0.2} />
      <path d={d} fill="none" stroke={color} strokeWidth={3 * s} strokeDasharray={`${10 * s} ${8 * s}`} strokeLinejoin="round" opacity={0.9} />
      {label && k > 0.5 && (
        <text x={x} y={y + r * 0.55 * k} fontSize={24 * s} fill={color} fontFamily={SERIF} textAnchor="middle" fontWeight={700} letterSpacing={4 * s} stroke="#0b1020" strokeWidth={4 * s} paintOrder="stroke">
          {label}
        </text>
      )}
    </g>
  );
};

const FIEFS = ['lu', 'qi', 'yan', 'jin', 'wei', 'song', 'guan', 'cai', 'huo'];

export const GeoMap: React.FC<SceneProps> = ({f, dur, params}) => {
  const fps = FPS;
  const mode = params.mode;
  const views: Record<string, [View, View]> = {
    radiate: [{c: [113, 36.2], w: 13}, {c: [113, 36.4], w: 15}],
    contrast: [{c: [111.5, 35.2], w: 10}, {c: [111.5, 35.2], w: 9}],
    flow: [{c: [114, 35.3], w: 9}, {c: [116, 35.6], w: 9.5}],
    swallow: [{c: [111.3, 34.9], w: 8}, {c: [113.5, 35.3], w: 5}],
  };
  const [v0, v1] = params.view ?? views[mode] ?? views.contrast;
  const k = prog(f, 0, dur);
  const v: View = {c: [lerp(v0.c[0], v1.c[0], k), lerp(v0.c[1], v1.c[1], k)], w: lerp(v0.w, v1.w, k)};
  const vb = viewBox(v);
  const s = vb.w / 1920;
  const pop = (start: number) => spring({frame: f - start * dur, fps, config: {damping: 12}});
  const fade = (a: number, b: number) => prog(f, dur * a, dur * b);

  let layer: React.ReactNode = null;
  if (mode === 'radiate') {
    const [ox, oy] = at('fenghao');
    layer = (
      <g>
        {FIEFS.map((id, i) => {
          const kk = fade(0.1 + i * 0.06, 0.2 + i * 0.06);
          if (kk <= 0) return null;
          const [x, y] = at(id);
          return (
            <g key={id}>
              <line x1={ox} y1={oy} x2={lerp(ox, x, kk)} y2={lerp(oy, y, kk)} stroke={C.vermilion} strokeWidth={4 * s} strokeDasharray={`${14 * s} ${10 * s}`} />
              <Place id={id} s={s} k={pop(0.18 + i * 0.06)} color={C.zhou} modern />
            </g>
          );
        })}
        <Place id="fenghao" s={s} big color={C.vermilion} label="周王室" />
      </g>
    );
  } else if (mode === 'contrast') {
    layer = (
      <g>
        <Blob id="zhouyuan" r={95} color={C.zhou} k={pop(0.1)} s={s} />
        <Blob id="yinxu" r={330} color={C.bronzeDark} k={pop(0.35)} label="商（势力范围示意）" s={s} />
        <Place id="fenghao" s={s} big color={C.zhou} k={pop(0.12)} label="小邦周 · 丰镐" modern />
        <Place id="chaoge" s={s} big color={C.bronzeDark} k={pop(0.4)} label="大邑商 · 朝歌" modern />
        <Place id="m-xian" s={s * 0.8} color="#7a7068" k={fade(0.65, 0.75)} />
        <Place id="m-zhengzhou" s={s * 0.8} color="#7a7068" k={fade(0.65, 0.75)} />
      </g>
    );
  } else if (mode === 'flow') {
    const [sx, sy] = at('chaoge');
    const [dx, dy] = at('dongyi');
    layer = (
      <g>
        <Blob id="dongyi" r={180} color={C.vermilion} k={pop(0.15)} label="东夷" s={s} />
        <Place id="chaoge" s={s} big color={C.bronzeDark} label="朝歌（商都）" />
        <Place id="fenghao" s={s} color={C.zhou} label="周" />
        {Array.from({length: 60}).map((_, i) => {
          const st = 0.1 + rnd(i) * 0.45;
          const kk = prog(f, dur * st, dur * (st + 0.35), (x) => x);
          if (kk <= 0) return null;
          const x = lerp(sx + (rnd(i + 3) - 0.5) * 60, dx + (rnd(i + 5) - 0.5) * 160, kk);
          const y = lerp(sy + (rnd(i + 4) - 0.5) * 60, dy + (rnd(i + 6) - 0.5) * 120, kk) - Math.sin(kk * Math.PI) * 60;
          return <circle key={i} cx={x} cy={y} r={7 * s} fill={C.bronzeDark} stroke="#fff8e6" strokeWidth={1.5 * s} />;
        })}
        <Route ids={['chaoge', 'dongyi']} k={fade(0.05, 0.4)} s={s} color={C.bronzeDark} dash />
      </g>
    );
  } else if (mode === 'swallow') {
    const turn = fade(0.6, 0.72);
    layer = (
      <g>
        <Blob id="yinxu" r={330} color={turn > 0.5 ? C.zhou : C.bronzeDark} k={1} label={turn > 0.5 ? '周' : '商'} s={s} />
        <Route ids={['fenghao', 'mengjin', 'muye', 'chaoge']} k={fade(0.05, 0.6)} s={s} color={C.vermilion} />
        <Place id="fenghao" s={s} color={C.zhou} modern />
        <Place id="mengjin" s={s} color={C.ink} k={fade(0.2, 0.28)} modern />
        <Place id="muye" s={s} k={fade(0.4, 0.48)} modern />
        <Place id="chaoge" s={s} big color={turn > 0.5 ? C.zhou : C.bronzeDark} modern />
      </g>
    );
  } else if (mode === 'route') {
    // a journey: params.route = [place ids], drawn in order; the last stop is big. params.label = label of the last stop.
    const ids: string[] = params.route ?? [];
    layer = (
      <g>
        <Route ids={ids} k={fade(0.08, 0.7)} s={s} color={C.vermilion} dash />
        {ids.map((id, i) => {
          const last = i === ids.length - 1;
          const kk = pop(0.08 + (0.62 * i) / Math.max(1, ids.length - 1));
          return <Place key={id} id={id} s={s} k={kk} big={last} color={last ? C.zhou : C.ink} label={last ? params.label : undefined} modern />;
        })}
        {(params.extra ?? []).map((id: string) => <Place key={id} id={id} s={s} k={fade(0.75, 0.85)} color="#7a7068" modern />)}
      </g>
    );
  } else if (mode === 'spheres') {
    // schematic spheres of influence: params.blobs = [{id, r, color: 'zhou'|'shang'|css, label, at, grow: [k0, k1] = radius factors from r*k0 to r*k1}], params.places = [{id, label, big, color}]
    const col = (c: string) => (c === 'zhou' ? C.zhou : c === 'shang' ? C.bronzeDark : c);
    layer = (
      <g>
        {(params.blobs ?? []).map((b: any, i: number) => {
          const g = b.grow ? lerp(b.grow[0], b.grow[1], fade(b.at ?? 0.1, (b.at ?? 0.1) + 0.45)) : 1;
          return <Blob key={i} id={b.id} r={b.r * g} color={col(b.color)} k={pop(b.at ?? 0.1)} label={b.label} s={s} />;
        })}
        {(params.places ?? []).map((p: any, i: number) => <Place key={i} id={p.id} s={s} big={p.big} color={col(p.color ?? C.ink)} label={p.label} k={pop(p.at ?? 0.1)} modern />)}
      </g>
    );
  }
  return (
    <AbsoluteFill style={{background: '#070d1a'}}>
      <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} width="100%" height="100%">
        <Base s={s} />
        {layer}
      </svg>
      <div style={{position: 'absolute', right: 24, bottom: 14, fontFamily: FONT, fontSize: 14, color: '#8d93a6', opacity: 0.8}}>
        地形：江山时序 Jiangshan Atlas / Natural Earth · 古地名位置为示意
      </div>
    </AbsoluteFill>
  );
};

/** Bare lookup so other scenes can show a place's modern name. */
export const placeInfo = (id: string) => PL[id];
export {Img};
