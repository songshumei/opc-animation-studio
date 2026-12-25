/**
 * 3D 积木「芯片模块」（模板 chip3d，2026-12-25，科技题材）：一块 Wi-Fi 模块放在深色台面上，可以掀掉金属罩、
 * 看进芯片里面（处理器核心、Wi-Fi、蓝牙、内存、RTC 一块块亮起），天线发出电波，另一颗无线芯片飞过来并进去，
 * 深度睡眠（全暗，只剩 RTC 呼吸），旁边放一节电池，或者一颗颗模块掉下来堆成山。
 * 模块的样子是通用的 Wi-Fi 模块（PCB、蛇形天线、金属罩、两排焊盘）；罩子上印的字、芯片里每块的名字都由镜头给。
 *
 * 默认机位（view）：
 *   hero   斜上方看整块模块（默认）
 *   top    正上方
 *   chip   贴近芯片（看芯片里面）
 *   side   拉开一点，右边留出放电池的位置
 *   wide   远处高处，看「芯片山」
 * 运镜锚点：模块 天线 芯片 核心 WiFi 蓝牙 内存 RTC 电池 桌面（模块加电池） 山；框（给「装下」）：全部（模块） 桌面全部（模块加电池）
 *
 * params（都可选，时间都是镜头的几分之几）：
 *   label = ["ESP32-WROOM-32", "Wi-Fi + Bluetooth"]   金属罩上印的字（第一行大、第二行小）
 *   mark = "ESP32"                芯片表面印的字
 *   blocks = {core1 = "核心 1", core2 = "核心 2", wifi = "Wi-Fi", bt = "蓝牙", mem = "内存", rtc = "RTC"}   芯片里每块的名字
 *   lid = 1                       金属罩还在（0 = 开镜时已经掀掉）；lidAt / lidLen 让它在镜头里掀起飞走
 *   die = 0                       看进芯片里面（1 = 芯片外壳透明、露出里面的分块）；dieAt / dieLen
 *   lit = []                      开镜时已经亮着的块（接上一镜）：core wifi bt mem rtc
 *   coreAt / wifiAt / btAt / memAt / rtcAt   这一刻这一块亮起（core = 两个核心一起）
 *   clock = true                  核心亮着时按时钟一拍拍闪
 *   wavesAt / wavesTo             天线发出一圈圈电波（从 wavesAt 到 wavesTo，不写 wavesTo 就一直发）；waves = true 开镜就在发
 *   mergeAt / mergeLen            另一颗「无线芯片」从右边飞过来、并进 Wi-Fi 那一块（写了 mergeAt 才有）；mergeLabel 它上面的字
 *   sleep = 0 / sleepAt / sleepLen   深度睡眠：全暗，只剩 RTC 一块慢慢呼吸
 *   battery = false / batteryAt   旁边一节 5 号电池（真实大小），电量格是满的
 *   pile = 0 / pileAt / pileLen   一颗颗模块掉下来堆成山（写了 pile 或 pileAt 时，台面上那一块不画）
 *   spin = 0                      整块模块在镜头里转多少度
 */
import React, {useMemo} from 'react';
import {AbsoluteFill, Easing, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {SceneProps, useDraft} from '../theme';
import {useRange, dpr, CamKey, clamp01, Glow, Instances, propGeometry, Rig, rng, ThreeCanvas} from './kit';

const ease = Easing.inOut(Easing.cubic);
const MONO = '"Noto Sans Mono", "DejaVu Sans Mono", monospace';
const SANS = '"Noto Sans SC", sans-serif';

// the module, in millimetres: 18 × 25.5 board, antenna end at −z
const PW = 18, PL = 25.5, PT = 0.8;
const CAN = {w: 16, h: 2.4, l: 17.6, z: 2.9};
const CHIP = {s: 7, h: 0.7, z: 1.5};
const TOP = PT + CHIP.h;   // chip top
const ANT_Z = -9.6;

const still = (k: CamKey): CamKey[] => [k, {...k, t: 1}];   // a view holds still; the shot's named moves do the moving
const VIEWS: Record<string, CamKey[]> = {
  hero: still({t: 0, pos: [24, 30, 40], look: [0, 1, 1], fov: 38}),
  top: still({t: 0, pos: [0, 62, 14], look: [0, 0, 0], fov: 38}),
  chip: still({t: 0, pos: [5, 13, 15], look: [0, TOP, CHIP.z], fov: 38}),
  side: still({t: 0, pos: [36, 40, 62], look: [12, 1, 2], fov: 38}),
  wide: still({t: 0, pos: [0, 80, 165], look: [0, 18, 0], fov: 42}),
};

// the blocks inside the chip (x, z, w, d in chip-local millimetres; the die is ±3.2)
const DIE: Record<string, {r: number[]; c: string; name: string}> = {
  core1: {r: [-3.0, -3.0, 2.8, 2.7], c: '#2f6bff', name: '核心 1'},
  core2: {r: [-3.0, -0.1, 2.8, 2.1], c: '#2f6bff', name: '核心 2'},
  wifi: {r: [0.0, -3.0, 3.0, 2.7], c: '#12c2a8', name: 'Wi-Fi'},
  bt: {r: [0.0, -0.1, 3.0, 2.1], c: '#6a6dff', name: '蓝牙'},
  mem: {r: [-3.0, 2.2, 4.2, 0.8], c: '#d49a2a', name: '内存'},
  rtc: {r: [1.4, 2.2, 1.6, 0.8], c: '#3bd16f', name: 'RTC'},
};
const blockCentre = (k: string) => {
  const [x, z, w, d] = DIE[k].r;
  return [x + w / 2, TOP + 0.02, CHIP.z + z + d / 2];
};

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** One die block: a coloured patch with a fine circuit pattern and its name. */
function blockTex(name: string, color: string, w: number, d: number) {
  const px = 128;
  return canvasTex(Math.round(w * px), Math.round(d * px), (g) => {
    const W = g.canvas.width, H = g.canvas.height;
    g.fillStyle = color;
    g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.22;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2;
    const r = rng(name.length * 13 + W);
    for (let i = 0; i < (W * H) / 900; i++) {   // little traces and cells
      const x = r() * W, y = r() * H, l = 10 + r() * 40;
      g.beginPath();
      g.moveTo(x, y);
      if (r() > 0.5) g.lineTo(x + l, y); else g.lineTo(x, y + l);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(255,255,255,.75)';
    g.lineWidth = 6;
    g.strokeRect(3, 3, W - 6, H - 6);
    const fs = Math.min(H * 0.42, (W * 0.86) / Math.max(2, name.length * 0.75));
    g.font = `800 ${Math.round(fs)}px ${SANS}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = fs * 0.14;
    g.strokeStyle = 'rgba(0,0,0,.55)';
    g.strokeText(name, W / 2, H / 2);
    g.fillStyle = '#ffffff';
    g.fillText(name, W / 2, H / 2);
  });
}

const ramp = (t: number, at: number | undefined, len: number) => (at === undefined ? 0 : ease(clamp01((t - at) / Math.max(1e-4, len))));
const num = (v: any) => (typeof v === 'number' ? v : undefined);

/** A plain module (board + can) for the pile, as one vertex-coloured geometry. */
function moduleGeo(s = 1) {
  return propGeometry([
    [new THREE.BoxGeometry(PW * s, PT * s, PL * s), '#17243e', [0, (PT * s) / 2, 0]],
    [new THREE.BoxGeometry(CAN.w * s, CAN.h * s, CAN.l * s), '#b8bec8', [0, (PT + CAN.h / 2) * s, CAN.z * s]],
    [new THREE.BoxGeometry(14 * s, 0.1 * s, 0.4 * s), '#d9a640', [0, (PT + 0.05) * s, -11 * s]],
  ]);
}

export const Chip3d: React.FC<SceneProps> = ({f: f0, dur: d0, params: P0}) => {
  const params = P0 ?? {};
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const draft = useDraft();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const keys = VIEWS[params.view] ?? VIEWS.hero;

  // ---- state at this moment
  const lidOff = params.lid === 0 || params.lid === false ? 1 : ramp(t, num(params.lidAt), params.lidLen ?? 0.18);
  const die = Math.max(params.die ? 1 : 0, ramp(t, num(params.dieAt), params.dieLen ?? 0.15));
  const lit0: string[] = Array.isArray(params.lit) ? params.lit : [];
  const litK = (k: string, at?: number) => (lit0.includes(k) ? 1 : ramp(t, at, 0.08));
  const sleep = Math.max(Number(params.sleep) || 0, ramp(t, num(params.sleepAt), params.sleepLen ?? 0.2));
  const wake = 1 - sleep * 0.85;
  const clockOn = params.clock !== false;
  const tick = clockOn ? (Math.sin(f * 0.9) > 0 ? 1 : 0.55) : 1;
  const coreK = litK('core', num(params.coreAt));
  const level: Record<string, number> = {
    core1: coreK * tick, core2: coreK * (clockOn ? (Math.sin(f * 0.9 + 1.6) > 0 ? 1 : 0.55) : 1),
    wifi: litK('wifi', num(params.wifiAt)), bt: litK('bt', num(params.btAt)), mem: litK('mem', num(params.memAt)),
    rtc: litK('rtc', num(params.rtcAt)),
  };
  const mergeK = num(params.mergeAt) !== undefined ? clamp01((t - params.mergeAt) / (params.mergeLen ?? 0.2)) : -1;
  if (mergeK >= 0.9) level.wifi = Math.max(level.wifi, 1);
  for (const k of Object.keys(level)) level[k] *= wake;
  // asleep: RTC alone breathes
  if (sleep > 0) level.rtc = Math.max(level.rtc, sleep * (0.45 + 0.4 * (0.5 + 0.5 * Math.sin(f * 0.12))));

  const wavesOn = (params.waves === true || (num(params.wavesAt) !== undefined && t >= params.wavesAt)) &&
    (num(params.wavesTo) === undefined || t < params.wavesTo);
  const wavesK = wavesOn ? Math.min(1, num(params.wavesAt) !== undefined ? (t - params.wavesAt) / 0.05 : 1) * wake : 0;
  const battK = params.battery === true ? 1 : ramp(t, num(params.batteryAt), 0.12);
  const piling = params.pile !== undefined || num(params.pileAt) !== undefined;
  const pileK = Math.max(Number(params.pile) || 0, num(params.pileAt) !== undefined ? clamp01((t - params.pileAt) / (params.pileLen ?? 0.6)) : 0);
  const spin = ((Number(params.spin) || 0) * Math.PI) / 180 * ease(t);

  // ---- textures and geometry (once)
  const label: string[] = Array.isArray(params.label) ? params.label : [params.label ?? 'ESP32-WROOM-32', 'Wi-Fi + Bluetooth'];
  const names = {...Object.fromEntries(Object.entries(DIE).map(([k, v]) => [k, v.name])), ...(params.blocks ?? {})};
  const canTex = useMemo(() => canvasTex(1024, 1126, (g) => {
    const W = 1024, H = 1126;
    const grd = g.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, '#d9dde3'); grd.addColorStop(0.5, '#b4bac3'); grd.addColorStop(1, '#cfd3da');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(0,0,0,.05)';
    for (let i = 0; i < 140; i++) g.fillRect(0, i * 8, W, 2);   // brushed metal
    g.fillStyle = '#2a2e36';
    g.textAlign = 'left';
    g.font = `800 92px ${MONO}`;
    g.fillText(label[0] ?? '', 70, 260);
    g.font = `500 58px ${MONO}`;
    if (label[1]) g.fillText(label[1], 70, 360);
    g.strokeStyle = '#2a2e36'; g.lineWidth = 6;
    g.strokeRect(70, 460, 220, 220);   // a QR-like square and a little grid, like a real marking
    const r = rng(5);
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) if (r() > 0.5) g.fillRect(80 + i * 20, 470 + j * 20, 20, 20);
    g.font = `500 44px ${MONO}`;
    g.fillText('2.4 GHz', 340, 520);
    g.fillText('CE  FC', 340, 600);
  }), [label[0], label[1]]);
  const markTex = useMemo(() => canvasTex(512, 512, (g) => {
    g.fillStyle = '#1a1a1e';
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = 'rgba(220,220,225,.8)';
    g.font = `700 80px ${MONO}`;
    g.textAlign = 'center';
    g.fillText(params.mark ?? 'ESP32', 256, 240);
    g.font = `500 40px ${MONO}`;
    g.fillText('D0WD', 256, 320);
    g.beginPath(); g.arc(60, 60, 18, 0, Math.PI * 2); g.fill();   // pin-1 dot
  }), [params.mark]);
  const blockTexs = useMemo(() => Object.fromEntries(Object.entries(DIE).map(([k, v]) => [k, blockTex(names[k], v.c, v.r[2], v.r[3])])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(names)]);
  const radioTex = useMemo(() => canvasTex(512, 512, (g) => {
    g.fillStyle = '#141418'; g.fillRect(0, 0, 512, 512);
    g.fillStyle = '#e8eef5'; g.font = `800 92px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(params.mergeLabel ?? '无线芯片', 256, 256);
  }), [params.mergeLabel]);

  const board = useMemo(() => {
    const parts: [THREE.BufferGeometry, string, number[], number[]?][] = [];
    parts.push([new THREE.BoxGeometry(PW, PT, PL), '#15223b', [0, PT / 2, 0]]);
    // castellated pads: both long sides and the bottom end
    for (let i = 0; i < 14; i++) for (const sx of [-1, 1]) parts.push([new THREE.BoxGeometry(1.1, 0.08, 0.7), '#d9a640', [sx * (PW / 2 - 0.5), PT + 0.04, -3.6 + i * 1.27]]);
    for (let i = 0; i < 10; i++) parts.push([new THREE.BoxGeometry(0.7, 0.08, 1.1), '#d9a640', [-5.7 + i * 1.27, PT + 0.04, PL / 2 - 0.5]]);
    // meander antenna
    const az0 = -PL / 2 + 0.9;
    for (let i = 0; i < 6; i++) {
      parts.push([new THREE.BoxGeometry(13, 0.06, 0.45), '#e0ad45', [0, PT + 0.03, az0 + i * 0.95]]);
      if (i < 5) parts.push([new THREE.BoxGeometry(0.45, 0.06, 0.95), '#e0ad45', [i % 2 ? -6.3 : 6.3, PT + 0.03, az0 + i * 0.95 + 0.47]]);
    }
    return propGeometry(parts);
  }, []);
  const under = useMemo(() => {   // what the can hides: flash, crystal, little capacitors
    const parts: [THREE.BufferGeometry, string, number[], number[]?][] = [];
    parts.push([new THREE.BoxGeometry(5, 0.55, 3.4), '#202024', [0, PT + 0.27, 8.6]]);
    parts.push([new THREE.BoxGeometry(2.2, 0.6, 1.6), '#c8ccd2', [5.6, PT + 0.3, -3.6]]);
    const r = rng(11);
    for (let i = 0; i < 22; i++) {
      const x = (r() - 0.5) * 14, z = -5 + r() * 15;
      if (Math.abs(x) < 4.4 && z > -2.6 && z < 5.6) continue;
      if (Math.abs(x) < 3 && z > 6.6) continue;
      parts.push([new THREE.BoxGeometry(0.55, 0.4, 0.3), r() > 0.5 ? '#8a6a48' : '#3a3a3e', [x, PT + 0.2, z], [0, r() > 0.5 ? Math.PI / 2 : 0, 0]]);
    }
    // traces fanning out from the chip
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      parts.push([new THREE.BoxGeometry(0.12, 0.02, 3), '#c9963b', [Math.cos(a) * 5.4, PT + 0.01, CHIP.z + Math.sin(a) * 5.4], [0, -a + Math.PI / 2, 0]]);
    }
    return propGeometry(parts);
  }, []);
  const pileGeo = useMemo(() => moduleGeo(1), []);
  const heap = useMemo(() => {   // a cone: each module's resting height under the cone's surface; lower ones land first
    const r = rng(21), n = draft ? 120 : 700, R = 58, H = 44;
    const items = Array.from({length: n}, () => {
      const rr = R * Math.sqrt(r()), a = r() * Math.PI * 2;
      return {x: Math.cos(a) * rr, z: Math.sin(a) * rr, y: H * Math.pow(Math.max(0, 1 - rr / R), 1.2) * (0.45 + 0.55 * r()), ry: r() * 6.3, rx: (r() - 0.5) * 0.7, rz: (r() - 0.5) * 0.7, k: 0};
    }).sort((p, q) => p.y - q.y);
    items.forEach((it, i) => { it.k = (i / n) * 0.85; });
    return items;
  }, [draft]);

  // ---- the lid flying off
  const lk = lidOff;
  const lidPos = [lk * 8, PT + CAN.h / 2 + lk * lk * 34, CAN.z - lk * 6];
  const lidRot = [-lk * 0.9, 0, lk * 0.35];
  const lidVis = lk < 0.98;

  // ---- the separate radio chip
  const wc = blockCentre('wifi');
  const mk = mergeK < 0 || t < params.mergeAt ? -1 : ease(mergeK);
  const radioPos = mk < 0 ? [] : [26 + (wc[0] - 26) * mk, 5 + (wc[1] + 0.3 - 5) * mk + Math.sin(mk * Math.PI) * 6, 2 + (wc[2] - 2) * mk];
  const radioS = mk < 0 ? 0 : mk < 0.85 ? 1 : 1 - (mk - 0.85) / 0.15;

  const anchors: Record<string, number[]> = {
    模块: [0, 1, 0], 天线: [0, PT, ANT_Z], 芯片: [0, TOP, CHIP.z], 核心: [-1.6, TOP, CHIP.z - 1.2], WiFi: blockCentre('wifi'),
    蓝牙: blockCentre('bt'), 内存: blockCentre('mem'), RTC: blockCentre('rtc'), 电池: [24, 7, 2], 桌面: [13, 3, 3], 山: [0, 10, 0], 全部: [-10, 0, -13, 10, 3, 13], 桌面全部: [-10, 0, -24, 32, 15, 28],
  };
  const L = 0.18 + 0.82 * wake;
  const pileItems = heap.map((h) => {
    const k = clamp01((pileK - h.k) / 0.15);
    return {...h, y: 70 + (h.y - 70) * (k * k), s: k > 0 ? 1 : 0.0001};
  });

  return (
    <AbsoluteFill style={{background: '#060a14'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 38, near: 0.1, far: 900}} gl={{antialias: true}}>
        <fog attach="fog" args={['#060a14', 120, 420]} />
        <Rig cam={params._cam} sf={f0} sd={d0} keys={keys} t={t} f={f} anchors={anchors} ground={0} />
        <ambientLight intensity={0.55 * L} />
        <hemisphereLight args={['#9fc4ff', '#0a0e18', 0.5 * L]} />
        <directionalLight position={[20, 45, 30]} intensity={1.7 * L} />
        <pointLight position={[-30, 18, -24]} intensity={500 * L} distance={140} color="#38c8ff" />
        <pointLight position={[30, 10, 30]} intensity={180 * L} distance={120} color="#ffb070" />
        {/* the bench: dark floor and a faint grid */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
          <planeGeometry args={[1200, 1200]} />
          <meshStandardMaterial color="#0b1222" roughness={0.9} />
        </mesh>
        <gridHelper args={[600, 120, '#1d3b5e', '#12233b']} position={[0, 0, 0]} />

        {!piling && (
          <group rotation={[0, spin, 0]}>
            <Instances geo={board} items={[{x: 0, z: 0}]} roughness={0.55} metalness={0.25} />
            <Instances geo={under} items={[{x: 0, z: 0}]} roughness={0.6} metalness={0.2} />
            {/* the chip: epoxy top turns see-through to show the blocks inside */}
            <mesh position={[0, PT + CHIP.h / 2, CHIP.z]}>
              <boxGeometry args={[CHIP.s, CHIP.h, CHIP.s]} />
              <meshStandardMaterial color="#17171b" roughness={0.5} transparent opacity={1 - die * 0.75} />
            </mesh>
            <mesh position={[0, TOP + 0.01, CHIP.z]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[CHIP.s * 0.96, CHIP.s * 0.96]} />
              <meshBasicMaterial map={markTex} transparent opacity={1 - die} />
            </mesh>
            {die > 0 && Object.entries(DIE).map(([k, v]) => {
              const [x, z, w, d] = v.r;
              const lv = level[k];
              const g = (0.3 + 0.7 * lv) * (k === 'rtc' ? 1 : 1 - 0.65 * sleep);
              return (
                <mesh key={k} position={[x + w / 2, TOP + 0.03, CHIP.z + z + d / 2]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[w - 0.08, d - 0.08]} />
                  <meshBasicMaterial map={blockTexs[k]} transparent opacity={die} color={new THREE.Color(g, g, g)} toneMapped={false} />
                </mesh>
              );
            })}
            {die > 0 && Object.keys(DIE).map((k) => level[k] > 0.05 && (
              <Glow key={'g' + k} pos={[blockCentre(k)[0], TOP + 0.4, blockCentre(k)[2]]} size={3.4 * level[k]} color={DIE[k].c} opacity={0.55 * die * level[k]} />
            ))}
            {/* the shield can */}
            {lidVis && (
              <group position={lidPos as [number, number, number]} rotation={lidRot as [number, number, number]}>
                <mesh>
                  <boxGeometry args={[CAN.w, CAN.h, CAN.l]} />
                  <meshStandardMaterial color="#c3c8d0" metalness={0.85} roughness={0.32} transparent opacity={lk > 0.75 ? (1 - lk) / 0.25 : 1} />
                </mesh>
                <mesh position={[0, CAN.h / 2 + 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[CAN.w * 0.98, CAN.l * 0.98]} />
                  <meshStandardMaterial map={canTex} metalness={0.5} roughness={0.4} transparent opacity={lk > 0.75 ? (1 - lk) / 0.25 : 1} />
                </mesh>
              </group>
            )}
            {/* radio waves from the antenna */}
            {wavesK > 0 && Array.from({length: 5}, (_, i) => {
              const p = (f * 0.018 + i / 5) % 1;
              const r = 2 + p * 30;
              return (
                <mesh key={'w' + i} position={[0, PT + 0.3, ANT_Z]} rotation={[-Math.PI / 2, 0, 0]} scale={[r, r, 1]}>
                  <ringGeometry args={[0.95, 1, 96]} />
                  <meshBasicMaterial color="#5fe0ff" transparent opacity={(1 - p) * 0.8 * wavesK} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
                </mesh>
              );
            })}
            {wavesK > 0 && <Glow pos={[0, PT + 0.6, ANT_Z]} size={9} color="#5fe0ff" opacity={0.35 * wavesK} />}
            {/* the separate radio chip, merging into the Wi-Fi block */}
            {mk >= 0 && radioS > 0.01 && (
              <group position={radioPos as [number, number, number]} scale={[radioS, radioS, radioS]}>
                <mesh>
                  <boxGeometry args={[3.4, 0.6, 3.4]} />
                  <meshStandardMaterial color="#16161a" roughness={0.5} />
                </mesh>
                <mesh position={[0, 0.31, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[3.3, 3.3]} />
                  <meshBasicMaterial map={radioTex} />
                </mesh>
              </group>
            )}
            {mk > 0.82 && mergeK < 1 && <Glow pos={[wc[0], TOP + 0.6, wc[2]]} size={7 * Math.sin(((mergeK - 0.82) / 0.18) * Math.PI)} color="#7ff5e0" opacity={0.8 * wake} />}
          </group>
        )}

        {/* a AA cell, true size, beside the module */}
        {battK > 0.01 && (
          <group position={[24 + (1 - battK) * 30, 7.25, 2]} rotation={[Math.PI / 2, 0, Math.PI]}>
            <mesh>
              <cylinderGeometry args={[7.25, 7.25, 50, 48, 1, false]} />
              <meshStandardMaterial color="#557ca3" roughness={0.35} metalness={0.4} />
            </mesh>
            <mesh position={[0, 25.5, 0]}>
              <cylinderGeometry args={[2.6, 2.6, 1.4, 24]} />
              <meshStandardMaterial color="#d0d4d8" metalness={0.9} roughness={0.3} />
            </mesh>
          </group>
        )}
        {battK > 0.01 && [0, 1, 2, 3, 4].map((i) => (   // the level gauge on top: five lit cells, full
          <mesh key={'b' + i} position={[24 + (1 - battK) * 30, 14.55, -14 + i * 6.4]}>
            <boxGeometry args={[3.2, 0.3, 4.6]} />
            <meshBasicMaterial color="#4be37a" toneMapped={false} />
          </mesh>
        ))}

        {/* the pile of modules */}
        {piling && <Instances geo={pileGeo} items={pileItems} roughness={0.5} metalness={0.4} />}
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
