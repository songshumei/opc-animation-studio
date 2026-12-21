/**
 * 3D 场景「利簋」：一件青铜簋从地下到展台。
 *
 * params.mode：
 *   buried   镜头从麦田地面沉入地下，穿过一层层黄土，黑暗里一件铜器微微发光（“埋在地下，等了三千年”）
 *   dig      1976 年临潼：杨树、水渠沟，两个农民抡镐挖土；hitAt 一镐下去，“当”的一声，土里露出青铜的光
 *   vessel   黑色展台上，利簋缓缓转动；内壁的 32 个铭文一个个亮起（第一列最亮：武王征商，唯甲子朝）
 *   hezun    黑色展台上，何尊缓缓转动；镜头升高、俯看器口，内底的铭文亮起，正中一列「宅兹中国」，「中国」二字最大最亮（2026-12-09）
 *   match    左边利簋、右边一卷《史记》竹简，两道光在中间汇成一点（“对上了”）
 *   sky      夜空：岁星（木星）亮起，天球上的环带转动，地面上小小的利簋——用天文和历法往回推年代
 *   conflict 两卷竹书对峙：左边暖光（《史记》：倒戈），右边冷光（《逸周书》：大崩），中间的光来回摆
 */
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Figure, Glow, Instances, Particles, propGeometry, Rig, rng, SkyDome, StaticPoints, useBronzeTex, useEarthTex, useGlyphTex, useGuiGeo, useSlipTex, useTreeGeo} from './kit';

const CAMS: Record<string, CamKey[]> = {
  buried: [
    {t: 0, pos: [0, 6, 10], look: [0, 0, 0], fov: 46},
    {t: 0.3, pos: [0, 1.2, 3], look: [0, -2, 0], fov: 50},
    {t: 0.75, pos: [0, -9, 2.4], look: [0, -12, 0], fov: 52, acc: true},
    {t: 1, pos: [0.4, -10.6, 2.2], look: [0, -11.4, 0], fov: 40},
  ],
  dig: [
    {t: 0, pos: [-5, 1.9, 3.6], look: [0, 0.2, 0], fov: 44},
    {t: 0.7, pos: [-3, 1.5, 2.6], look: [0.4, -0.1, 0], fov: 42},
    {t: 1, pos: [-0.9, 0.5, 1.3], look: [0.3, -0.9, 0], fov: 38},
  ],
  vessel: [
    {t: 0, pos: [0, 1.5, 4.4], look: [0, 0.85, 0], fov: 38},
    {t: 0.5, pos: [1.6, 2.5, 2.8], look: [0, 1.0, 0], fov: 38},
    {t: 1, pos: [0.2, 2.75, 1.5], look: [0, 1.12, -0.3], fov: 40},
  ],
  match: [
    {t: 0, pos: [0, 2.4, 9], look: [0, 1.2, 0], fov: 42},
    {t: 1, pos: [0, 2.0, 6.5], look: [0, 1.6, 0], fov: 40},
  ],
  sky: [
    {t: 0, pos: [0, 1.2, 6], look: [0, 1.2, 0], fov: 46},
    {t: 0.5, pos: [0, 1.0, 5], look: [0, 12, -30], fov: 56},
    {t: 1, pos: [0, 1.0, 5], look: [10, 30, -40], fov: 60},
  ],
  hezun: [
    {t: 0, pos: [0, 1.5, 5.0], look: [0, 1.05, 0], fov: 38},
    {t: 0.4, pos: [1.9, 2.4, 3.4], look: [0, 1.1, 0], fov: 40},
    {t: 0.78, pos: [0, 3.3, 0.7], look: [0, 0.6, 0], fov: 40, acc: true, up: [0, 0.3, -1]},
    {t: 1, pos: [0, 2.55, 0.3], look: [0, 0.45, 0.02], fov: 24, up: [0, 0, -1]},   // looking down into the vessel: screen-up = −z, so the text reads upright
  ],
  conflict: [
    {t: 0, pos: [0, 2.2, 8], look: [0, 1.2, 0], fov: 40},
    {t: 1, pos: [0, 2.6, 6.2], look: [0, 1.3, 0], fov: 42},
  ],
};
const FARMER = {robe: '#3a5a8a', inner: '#2a2a30', trim: '#3a3a40', head: 'cap' as const, headColor: '#f0ece0'};

/** The gui with its bronze skin; glyphs light up on the inner wall (lit = 0..32). */
const Gui: React.FC<{position?: number[]; rotationY?: number; lit?: number; glow?: number; scale?: number}> = ({position = [0, 0, 0], rotationY = 0, lit = 0, glow = 0, scale = 1}) => {
  const geo = useGuiGeo();
  const bronze = useBronzeTex();
  const glyphs = useGlyphTex(32, 4, 8);
  return (
    <group position={position as any} rotation={[0, rotationY, 0]} scale={scale}>
      <mesh geometry={geo}>
        <meshStandardMaterial map={bronze} metalness={0.55} roughness={0.45} color="#a8b090" emissive="#3a4a2a" emissiveIntensity={0.1 + glow * 0.4} />
      </mesh>
      {/* inscription panel on the inner wall: 4 columns x 8 = 32 glyphs */}
      {lit > 0 && (
        <mesh position={[0, 1.2, -0.56]} rotation={[0.25, 0, 0]}>
          <planeGeometry args={[0.78, 0.5]} />
          <meshBasicMaterial map={glyphs} transparent opacity={Math.min(1, lit / 8)} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      )}
      {glow > 0 && <Glow pos={[0, 1.2, 0]} size={1.6 + glow * 1.6} color="#ffcf7a" opacity={glow * 0.6} />}
    </group>
  );
};

/** 何尊铭文（器内底）：九列、每列九字，从右往左竖排；正中一列「曰余其宅兹中国自之」。
 *  layer = 'dim' 画全部（暗金），'hi' 只画「宅兹中国」（亮，「中国」更大），两层叠在一起分别控制亮度。 */
const HEZUN_PRE = '唯王初迁宅于成周复禀武王礼福自天在四月丙戌王诰宗小子于京室曰昔在尔考公氏克逨文王肆文王受兹大命唯武王既克大邑商则廷告于天';
const HEZUN_MID = '曰余其宅兹中国自之';
const HEZUN_POST = '乂民呜呼尔有虽小子无识视于公氏有爵于天彻命敬享哉惠王恭德裕天训我不敏王咸诰何赐贝卅朋用作庾公宝尊彝唯王五祀';
function useHezunTex(layer: 'dim' | 'hi') {
  const ready = typeof document !== 'undefined' && document.fonts ? document.fonts.check('40px "Noto Serif SC"') : true;
  return useMemo(() => {
    const N = 1024, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!;
    const pre = HEZUN_PRE.slice(-36), post = HEZUN_POST.slice(0, 36);
    const cols = [0, 1, 2, 3].map((i) => pre.slice(i * 9, i * 9 + 9)).concat([HEZUN_MID], [0, 1, 2, 3].map((i) => post.slice(i * 9, i * 9 + 9)));
    const cw = N / 10.2, ch = N / 10.2;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    cols.forEach((col, ci) => {
      const x = N - (ci + 1) * cw - (N - 9 * cw) / 2 + cw / 2;   // right to left
      [...col].forEach((chr, ri) => {
        const y = (N - 9 * ch) / 2 + ri * ch + ch / 2;
        const key = ci === 4 && ri >= 3 && ri <= 6;
        const big = ci === 4 && (ri === 5 || ri === 6);
        if (layer === 'dim' && !key) {
          g.font = `700 ${Math.round(ch * 0.78)}px "Noto Serif SC", serif`;
          g.fillStyle = 'rgba(255,214,140,0.55)';
          g.fillText(chr, x, y);
        }
        if (layer === 'hi' && key) {
          g.font = `900 ${Math.round(ch * (big ? 1.25 : 0.9))}px "Noto Serif SC", serif`;
          const yy = y + (ri === 6 ? ch * 0.25 : ri === 5 ? ch * 0.05 : 0);
          g.shadowColor = '#ffcf7a'; g.shadowBlur = big ? 14 : 8;
          g.lineWidth = big ? 10 : 6; g.strokeStyle = 'rgba(40,24,6,0.9)'; g.strokeText(chr, x, yy);   // dark rim keeps the glowing glyph legible
          g.shadowBlur = 0;
          g.fillStyle = big ? '#fff6d0' : '#ffd98a';
          g.fillText(chr, x, yy);
        }
      });
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [layer, ready]);
}

/** 何尊：喇叭口、鼓腹、圈足，四道扉棱；内底有铭文（lit 0..1 亮起，hi 0..1「宅兹中国」亮起）。 */
const HeZun: React.FC<{rotationY?: number; lit?: number; hi?: number}> = ({rotationY = 0, lit = 0, hi = 0}) => {
  const bronze = useBronzeTex();
  const dim = useHezunTex('dim'), bright = useHezunTex('hi');
  const geo = useMemo(() => {
    const pts = [[0.001, 0], [0.56, 0], [0.56, 0.08], [0.48, 0.28], [0.42, 0.42], [0.55, 0.6], [0.64, 0.85], [0.6, 1.1], [0.48, 1.32], [0.5, 1.5], [0.66, 1.75], [0.88, 1.98], [0.86, 2.0]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    return new THREE.LatheGeometry(pts, 48);
  }, []);
  return (
    <group rotation={[0, rotationY, 0]}>
      <mesh geometry={geo}>
        <meshStandardMaterial map={bronze} metalness={0.55} roughness={0.45} color="#a8b090" emissive="#3a4a2a" emissiveIntensity={0.12 + lit * 0.3} side={THREE.DoubleSide} />
      </mesh>
      {/* four flanges (扉棱) */}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[Math.sin((i * Math.PI) / 4 + Math.PI / 4) * 0.68, 0.85, Math.cos((i * Math.PI) / 4 + Math.PI / 4) * 0.68]} rotation={[0, (i * Math.PI) / 4 + Math.PI / 4, 0]}>
          <boxGeometry args={[0.03, 0.5, 0.1]} />
          <meshStandardMaterial map={bronze} metalness={0.5} roughness={0.5} color="#8a9070" />
        </mesh>
      ))}
      {/* inner floor + inscription, text top towards −z so it reads upright from the front */}
      <mesh position={[0, 0.44, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.44, 40]} />
        <meshStandardMaterial map={bronze} color="#6a7258" roughness={0.6} metalness={0.4} />
      </mesh>
      {lit > 0 && (
        <mesh position={[0, 0.447, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.8, 0.8]} />
          <meshBasicMaterial map={dim} transparent opacity={lit} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      )}
      {hi > 0 && (
        <mesh position={[0, 0.45, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.8, 0.8]} />
          <meshBasicMaterial map={bright} transparent opacity={hi} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      )}
      {hi > 0 && <Glow pos={[0, 0.5, 0]} size={0.9} color="#ffe6a8" opacity={hi * 0.12} />}
    </group>
  );
};

/** A bamboo book: a row of slips tied with cord, unrolled. */
const Book: React.FC<{position: number[]; rotationY?: number; tint?: string; glow?: number}> = ({position, rotationY = 0, tint = '#ffd690', glow = 0}) => {
  const tex = useSlipTex();
  return (
    <group position={position as any} rotation={[0, rotationY, 0]}>
      {Array.from({length: 14}, (_, i) => (
        <mesh key={i} position={[(i - 6.5) * 0.12, 0.9, Math.sin(i * 0.5) * 0.03]}>
          <boxGeometry args={[0.1, 1.5, 0.02]} />
          <meshStandardMaterial map={tex} roughness={0.8} emissive={tint} emissiveIntensity={glow * 0.25} />
        </mesh>
      ))}
      {[0.4, 1.4].map((y) => (
        <mesh key={y} position={[0, y, 0.02]}>
          <boxGeometry args={[1.75, 0.02, 0.02]} />
          <meshBasicMaterial color="#6a3a20" />
        </mesh>
      ))}
      {glow > 0 && <Glow pos={[0, 0.9, 0.2]} size={2.6} color={tint} opacity={glow * 0.5} />}
    </group>
  );
};

export const Ligui: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const draft = useDraft();
  const mode: string = params?.mode ?? 'vessel';
  const soil = useEarthTex('#8a6a42', true, 7, [6, 6]);
  const field = useEarthTex('#7a6a3a', false, 15, [40, 40]);
  const poplar = useTreeGeo('poplar', 2);
  const wheat = useMemo(() => propGeometry([[new THREE.ConeGeometry(0.06, 0.8, 3), '#c8b060', [0, 0.4, 0]], [new THREE.ConeGeometry(0.05, 0.7, 3), '#b8a050', [0.1, 0.35, 0.06]]]), []);
  const stars = useMemo(() => {
    const r = rng(3);
    return Array.from({length: draft ? 400 : 4000}, () => {
      const a = r() * Math.PI * 2, e = Math.asin(r()), d = 300;
      return [Math.cos(a) * Math.cos(e) * d, Math.sin(e) * d, Math.sin(a) * Math.cos(e) * d];
    }).flat();
  }, [draft]);

  const wheatItems = useMemo(() => {
    const r = rng(8);
    return Array.from({length: draft ? 200 : 1600}, () => ({x: (r() - 0.5) * 40, z: (r() - 0.5) * 40, ry: r() * 6, s: 0.8 + r() * 0.5}));
  }, [draft]);

  // ---------- buried ----------
  if (mode === 'buried') {
    const glow = clamp01((t - 0.65) / 0.25);
    return (
      <AbsoluteFill style={{background: '#000'}}>
        <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 46, near: 0.05, far: 600}} gl={{antialias: true}}>
          <fog attach="fog" args={[t < 0.35 ? '#c8b090' : '#0a0806', t < 0.35 ? 20 : 2, t < 0.35 ? 120 : 14]} />
          <Rig cam={params?._cam} sf={f0} sd={d0} keys={CAMS.buried} t={t} f={f} />
          <SkyDome top="#5a7ab0" horizon="#e8d0a0" />
          <hemisphereLight args={['#d0d8f0', '#5a4028', 0.9]} />
          <directionalLight position={[20, 30, 10]} intensity={1.6} color="#fff0d0" />
          {/* surface with a square hole where the camera goes down */}
          {[[-11.5, 0, 21, 40], [11.5, 0, 21, 40], [0, -11.5, 2, 19], [0, 11.5, 2, 19]].map(([x, z, w, d], i) => (
            <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0, z]}>
              <planeGeometry args={[w, d]} />
              <meshStandardMaterial map={field} roughness={1} />
            </mesh>
          ))}
          <Instances geo={wheat} items={wheatItems.filter((w) => Math.abs(w.x) > 1.3 || Math.abs(w.z) > 1.3)} />
          {/* the shaft: soil strata on the walls */}
          <mesh position={[0, -6.5, 0]}>
            <boxGeometry args={[2, 13, 2]} />
            <meshStandardMaterial map={soil} side={THREE.BackSide} roughness={1} color="#b08a60" />
          </mesh>
          <pointLight position={[0, -10, 1]} intensity={glow * 6} distance={6} color="#ffcf7a" />
          <Gui position={[0, -12.4, 0]} rotationY={0.5} glow={glow} scale={0.9} />
          <Particles f={f} n={300} box={[-0.9, -12.5, -0.9, 0.9, -1, 0.9]} vel={[0, -0.01, 0]} color="#c8a070" size={0.04} opacity={0.6} />
        </ThreeCanvas>
      </AbsoluteFill>
    );
  }

  // ---------- dig ----------
  if (mode === 'dig') {
    const hitAt = params?.hitAt ?? 0.72;
    const swing = (ph: number) => (t < hitAt ? Math.sin(f * 0.22 + ph) : Math.min(Math.sin(f * 0.22 + ph), 0.2));
    const reveal = clamp01((t - hitAt) / 0.15);
    const trees = Array.from({length: 14}, (_, i) => ({x: -30 + i * 5, z: -5, s: 0.9 + (i % 3) * 0.1}));
    return (
      <AbsoluteFill style={{background: '#8ab0d8'}}>
        <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 46, near: 0.05, far: 600}} gl={{antialias: true}}>
          <fog attach="fog" args={['#c8d0d8', 30, 160]} />
          <Rig cam={params?._cam} sf={f0} sd={d0} keys={CAMS.dig} t={t} f={f} shake={t > hitAt && t < hitAt + 0.04 ? 0.04 : 0} />
          <SkyDome top="#4a7ac0" horizon="#d8e0e8" />
          <hemisphereLight args={['#e0e8ff', '#6a5030', 0.9]} />
          <directionalLight position={[20, 30, 15]} intensity={2} color="#fff4e0" />
          {/* field on both sides of a ditch along x */}
          {[-1, 1].map((side) => (
            <mesh key={side} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, side * 21]}>
              <planeGeometry args={[200, 40]} />
              <meshStandardMaterial map={field} roughness={1} color="#d8c090" />
            </mesh>
          ))}
          {[-1, 1].map((side) => (
            <mesh key={'w' + side} position={[0, -0.5, side * 1]}>
              <boxGeometry args={[200, 1.0, 0.05]} />
              <meshStandardMaterial map={soil} roughness={1} color="#c8a070" />
            </mesh>
          ))}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.0, 0]}>
            <planeGeometry args={[200, 2]} />
            <meshStandardMaterial map={soil} color="#9a7a50" roughness={1} />
          </mesh>
          <Instances geo={poplar} items={trees} />
          {/* farmers in the ditch, hoes swinging */}
          {[[1.2, 0.35], [-2.2, 2.1]].map(([x, ph], i) => (
            <group key={i} position={[x, -1.0, 0]}>
              <Figure look={FARMER} rotation={[0, -Math.PI / 2, 0]} />
              <group position={[-0.1, 1.2, 0]} rotation={[0, 0, 0.9 + swing(ph) * 0.9]}>
                <mesh position={[-0.6, 0, 0]}>
                  <boxGeometry args={[1.2, 0.04, 0.04]} />
                  <meshStandardMaterial color="#6a4a2a" />
                </mesh>
                <mesh position={[-1.2, -0.12, 0]}>
                  <boxGeometry args={[0.06, 0.28, 0.14]} />
                  <meshStandardMaterial color="#8a8a90" metalness={0.6} roughness={0.4} />
                </mesh>
              </group>
            </group>
          ))}
          {/* the bronze, half in the soil */}
          <Gui position={[-0.3, -1.85 + reveal * 0.5, 0.1]} rotationY={0.8} glow={reveal} scale={0.7} />
          {t > hitAt && t < hitAt + 0.06 && <Glow pos={[-0.3, -0.8, 0.1]} size={3} color="#fff0c0" opacity={1} />}
          <Particles f={f} n={200} box={[-1.5, -1.0, -0.8, 1.5, 0.6, 0.8]} vel={[0.005, 0.02, 0]} color="#c8a070" size={0.06} opacity={0.5} />
        </ThreeCanvas>
      </AbsoluteFill>
    );
  }

  // ---------- studio modes: vessel / match / conflict / sky ----------
  const lit = mode === 'vessel' ? Math.floor(clamp01((t - 0.2) / 0.6) * 32) : 0;
  const beam = clamp01((t - 0.25) / 0.45);
  const swing2 = Math.sin(f * 0.06);
  return (
    <AbsoluteFill style={{background: '#06060a'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 40, near: 0.05, far: 900}} gl={{antialias: true}}>
        <Rig cam={params?._cam} sf={f0} sd={d0} keys={CAMS[mode] ?? CAMS.vessel} t={t} f={f} />
        {mode === 'sky' ? (
          <>
            <SkyDome top="#02030a" horizon="#101a34" />
            <StaticPoints positions={stars} color="#ffffff" size={2.6} opacity={1} fog={false} />
            {/* 岁星 Jupiter brightening */}
            <Glow pos={[40, 110, -160]} size={18 + clamp01(t / 0.5) * 30} color="#fff2c8" opacity={0.95} />
            {/* celestial rings (ecliptic, equator) slowly turning */}
            {[0.4, -0.25].map((tilt, i) => (
              <mesh key={i} rotation={[Math.PI / 2 + tilt, 0, f * 0.003 * (i ? -1 : 1)]} position={[0, 0, 0]}>
                <torusGeometry args={[120, 0.6, 4, 180]} />
                <meshBasicMaterial color={i ? '#6a8ad8' : '#d8b060'} transparent opacity={0.55} fog={false} />
              </mesh>
            ))}
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[400, 400]} />
              <meshStandardMaterial color="#0a0a10" />
            </mesh>
            <ambientLight intensity={0.3} />
            <Gui position={[0, 0, 0]} rotationY={f * 0.004} glow={0.5} scale={0.6} />
          </>
        ) : (
          <>
            <ambientLight intensity={0.35} />
            <spotLight position={[2, 8, 4]} angle={0.5} penumbra={0.8} intensity={600} color="#fff0d8" />
            <pointLight position={[-3, 2, 3]} intensity={40} color="#6a8aff" distance={12} />
            <pointLight position={[3, 1.5, -2]} intensity={30} color="#ffb070" distance={10} />
            {/* plinth */}
            <mesh position={[0, -0.25, 0]}>
              <cylinderGeometry args={[mode === 'vessel' || mode === 'hezun' ? 1.3 : 4, mode === 'vessel' || mode === 'hezun' ? 1.4 : 4.2, 0.5, 40]} />
              <meshStandardMaterial color="#14141a" roughness={0.4} metalness={0.3} />
            </mesh>
            {mode === 'vessel' && <Gui rotationY={f * 0.006} lit={lit} glow={lit / 32} />}
            {mode === 'hezun' && <HeZun rotationY={(1 - t) * (1 - t) * 2.4} lit={clamp01((t - 0.35) / 0.3)} hi={clamp01((t - 0.62) / 0.25)} />}
            {mode === 'match' && (
              <>
                <Gui position={[-2.1, 0, 0]} rotationY={0.6} glow={beam} scale={0.9} />
                <Book position={[2.1, 0, 0]} rotationY={-0.3} glow={beam} />
                {/* two streams of light meeting in the middle */}
                {Array.from({length: 24}, (_, i) => {
                  const k = (i / 24) * beam;
                  return [
                    <Glow key={'a' + i} pos={[-2.1 + k * 2.1, 1.3 + Math.sin(k * Math.PI) * 0.8, 0]} size={0.35} color="#ffcf7a" opacity={0.8} />,
                    <Glow key={'b' + i} pos={[2.1 - k * 2.1, 1.3 + Math.sin(k * Math.PI) * 0.8, 0]} size={0.35} color="#ffe6b0" opacity={0.8} />,
                  ];
                })}
                {beam >= 1 && <Glow pos={[0, 2.1, 0]} size={2.2 + Math.sin(f * 0.2) * 0.3} color="#fff0c8" opacity={0.95} />}
              </>
            )}
            {mode === 'conflict' && (
              <>
                <Book position={[-1.6, 0, 0]} rotationY={0.35} tint="#ffb060" glow={0.6 + Math.max(0, swing2) * 0.6} />
                <Book position={[1.6, 0, 0]} rotationY={-0.35} tint="#80b0ff" glow={0.6 + Math.max(0, -swing2) * 0.6} />
                <Glow pos={[swing2 * 0.9, 1.4, 0.4]} size={1.2} color="#ffffff" opacity={0.7} />
              </>
            )}
            <Particles f={f} n={300} box={[-5, 0, -4, 5, 5, 3]} vel={[0.002, 0.004, 0]} color="#d8c8a8" size={0.04} opacity={0.5} />
          </>
        )}
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
