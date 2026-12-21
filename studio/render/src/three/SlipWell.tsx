/**
 * 3D 场景「竹简之井」：宗庙地下的圆井，井壁由几千枚竹简一圈圈叠成，每圈各自缓慢旋转；
 * 井底石台上放着锁住的青铜匣，周公（纸艺低多边形）提灯站在一旁；井口是满月夜空。
 * 镜头：俯瞰下潜 → 螺旋下降绕到匣子 → 锁落下 → 贴地仰望月亮 → 沿井壁冲上去。
 *
 * params（都可选）：lockAt 锁落下时刻(0~1)，rings 井壁圈数，perRing 每圈竹简数，seed 随机种子
 */
import React, {useLayoutEffect, useMemo, useRef} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, Easing, interpolate, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {SceneProps, useDraft} from '../theme';
import {Figure, useRange, dpr, Glow, useBronzeTex, useEarthTex, useSlipTex, Rig as KitRig} from './kit';

const R = 5.2; // inner radius of the well
const H = 42; // well height
const ease = Easing.bezier(0.45, 0, 0.25, 1);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const lerp3 = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

/** Camera keyframes: [frame fraction, position, look-at, up-blend(0 = top-down roll, 1 = world up), fov] */
type Key = [number, number[], number[], number, number];
const KEYS: Key[] = [
  [0.0, [0.01, 38, 0.02], [0, 0, 0], 0, 42],
  [0.3, [0.5, 15, 0.6], [0, 0, 0], 0, 46],
  [0.56, [2.5, 2.5, 3.1], [0.1, 0.6, 0], 1, 50],
  [0.64, [2.0, 2.0, 3.4], [0.1, 0.55, 0], 1, 48],
  [0.78, [-2.9, 0.3, 3.3], [-0.5, 9, -0.8], 1, 64],
  [1.0, [0.0, 36, 0.2], [0, 60, 0], 1, 82],
];

function camAt(t: number) {
  let i = 0;
  while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
  const [t0, p0, l0, u0, f0] = KEYS[i];
  const [t1, p1, l1, u1, f1] = KEYS[i + 1];
  const k = ease(Math.min(1, Math.max(0, (t - t0) / (t1 - t0))));
  const kk = i === KEYS.length - 2 ? Math.pow(Math.min(1, Math.max(0, (t - t0) / (t1 - t0))), 2.2) : k; // rush up accelerates
  return {pos: lerp3(p0, p1, kk), look: lerp3(l0, l1, k), up: u0 + (u1 - u0) * k, fov: f0 + (f1 - f0) * kk};
}

const Rig: React.FC<{t: number}> = ({t}) => {
  const {camera} = useThree();
  const c = camAt(t);
  const roll = t * 2.4; // slow spin while looking straight down
  const top = new THREE.Vector3(Math.sin(roll), 0, -Math.cos(roll));
  const up = top.lerp(new THREE.Vector3(0, 1, 0), c.up).normalize();
  camera.position.set(c.pos[0], c.pos[1], c.pos[2]);
  camera.up.copy(up);
  camera.lookAt(c.look[0], c.look[1], c.look[2]);
  (camera as THREE.PerspectiveCamera).fov = c.fov;
  (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
  return null;
};

/** One ring of slips, fanned like turbine blades. Static instance matrices; the group rotates. */
const Ring: React.FC<{y: number; n: number; seed: number; angle: number; geo: THREE.BufferGeometry; mat: THREE.Material}> = ({
  y, n, seed, angle, geo, mat,
}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current!;
    const r = rng(seed);
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = R + 0.25 + r() * 0.35;
      o.position.set(Math.cos(a) * rr, (r() - 0.5) * 0.25, Math.sin(a) * rr);
      o.rotation.set(0, -a + Math.PI / 2 + 0.75 + (r() - 0.5) * 0.12, (r() - 0.5) * 0.18); // fanned + jitter
      const s = 0.85 + r() * 0.35;
      o.scale.set(1, s, 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      const dark = r() < 0.12;
      const h = 0.085 + r() * 0.03;
      col.setHSL(h, 0.25 + r() * 0.2, dark ? 0.25 + r() * 0.1 : 0.55 + r() * 0.3);
      m.setColorAt(i, col);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [n, seed]);
  return (
    <group position={[0, y, 0]} rotation={[0, angle, 0]}>
      <instancedMesh ref={ref} args={[geo, mat, n]} />
    </group>
  );
};

/** Bronze spikes (dagger-axes) between some rings, pointing inward. */
const Spikes: React.FC<{y: number; n: number; angle: number; geo: THREE.BufferGeometry; mat: THREE.Material}> = ({y, n, angle, geo, mat}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current!;
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      o.position.set(Math.cos(a) * (R - 0.1), 0, Math.sin(a) * (R - 0.1));
      o.lookAt(0, -1.2, 0);
      o.rotateX(Math.PI / 2);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [n]);
  return (
    <group position={[0, y, 0]} rotation={[0, angle, 0]}>
      <instancedMesh ref={ref} args={[geo, mat, n]} />
    </group>
  );
};

/** Falling dust + loose tumbling slips. Deterministic from the frame. */
const Dust: React.FC<{f: number; n: number}> = ({f, n}) => {
  const base = useMemo(() => {
    const r = rng(99);
    return Array.from({length: n}, () => [Math.sqrt(r()) * (R - 0.4), r() * Math.PI * 2, r() * H, 0.4 + r()]);
  }, [n]);
  const geo = useMemo(() => new THREE.BufferGeometry(), []);
  const pos = new Float32Array(n * 3);
  base.forEach(([rad, a, y0, sp], i) => {
    const y = (((y0 - f * 0.035 * sp) % H) + H) % H;
    const aa = a + f * 0.002 * sp;
    pos[i * 3] = Math.cos(aa) * rad;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = Math.sin(aa) * rad;
  });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return (
    <points geometry={geo}>
      <pointsMaterial color="#e6c48f" size={0.045} transparent opacity={0.75} sizeAttenuation depthWrite={false} />
    </points>
  );
};

const Loose: React.FC<{f: number}> = ({f}) => {
  const items = useMemo(() => {
    const r = rng(7);
    return Array.from({length: 46}, () => ({rad: 0.6 + r() * 2.2, a: r() * 6.28, y0: r() * H * 0.62, sp: 0.5 + r(), rx: r() * 6, rz: r() * 6}));
  }, []);
  return (
    <>
      {items.map((s, i) => {
        const y = (((s.y0 - f * 0.05 * s.sp) % (H * 0.62)) + H * 0.62) % (H * 0.62);
        return (
          <mesh key={i} position={[Math.cos(s.a + f * 0.004) * s.rad, y + 0.6, Math.sin(s.a + f * 0.004) * s.rad]}
            rotation={[s.rx + f * 0.03 * s.sp, f * 0.02, s.rz + f * 0.025]}>
            <boxGeometry args={[0.07, 0.75, 0.012]} />
            <meshStandardMaterial color="#b89363" roughness={0.85} />
          </mesh>
        );
      })}
    </>
  );
};

/** After the box opens: slips burst out and spiral up the well like a vortex. */
const Vortex: React.FC<{f: number; lockF: number; geo: THREE.BufferGeometry; mat: THREE.Material}> = ({f, lockF, geo, mat}) => {
  const N = 260;
  const ref = useRef<THREE.InstancedMesh>(null);
  const base = useMemo(() => {
    const r = rng(41);
    return Array.from({length: N}, (_, k) => ({t0: lockF + 12 + k * 0.32 + r() * 2, th: r() * 6.28, sp: 0.8 + r() * 0.5, rmax: 1.3 + r() * 1.3, tx: r() * 6, tz: r() * 6, l: 0.55 + r() * 0.3}));
  }, [lockF]);
  useLayoutEffect(() => {
    const m = ref.current!;
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    base.forEach((b, k) => {
      const a = f - b.t0;
      if (a < 0) {
        o.position.set(0, 0.8, 0);
        o.scale.setScalar(0.0001);
      } else {
        const rad = Math.min(b.rmax, 0.25 + a * 0.05);
        const ang = b.th + a * 0.11 * b.sp;
        const y = 0.9 + a * 0.16 * b.sp + a * a * 0.0016;
        o.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
        o.rotation.set(b.tx + a * 0.09, -ang, b.tz + a * 0.07);
        o.scale.setScalar(Math.min(1, a / 6) * 0.65);
      }
      o.updateMatrix();
      m.setMatrixAt(k, o.matrix);
      col.setHSL(0.1, 0.35, b.l);
      m.setColorAt(k, col);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, N]} frustumCulled={false} />;
};

/** A ring of light that rolls out across the floor and climbs the well wall when the lock lands. */
const Shock: React.FC<{f: number; lockF: number}> = ({f, lockF}) => {
  const a = f - lockF;
  if (a < 0 || a > 70) return null;
  const floorR = Math.min(R, 0.8 + a * 0.6);
  const y = a < 8 ? 0.05 : (a - 8) * 0.7;
  const op = Math.max(0, 1 - a / 70);
  return (
    <group position={[0, y, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[floorR, 0.06, 6, 120]} />
        <meshBasicMaterial color="#ffd080" transparent opacity={op} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <pointLight color="#ffb050" intensity={20 * op} distance={9} decay={1.6} />
    </group>
  );
};

/** Floor: stone disc, raised ring, cracks, and an altar with the bronze box. */
const Floor: React.FC<{f: number; lockF: number}> = ({f, lockF}) => {
  const floorTex = useEarthTex('#5a4c40', false, 3, [3, 3]);
  const stoneTex = useEarthTex('#6a5c50', true, 4);
  const bronze = useBronzeTex();
  const drop = interpolate(f, [lockF - 14, lockF], [1.4, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.quad)});
  const bounce = f > lockF ? Math.abs(Math.sin((f - lockF) * 0.6)) * Math.exp(-(f - lockF) * 0.25) * 0.08 : 0;
  const glow = f > lockF ? Math.exp(-(f - lockF) * 0.08) : 0;
  const lid = interpolate(f, [lockF + 6, lockF + 20], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.6))});
  const cracks = useMemo(() => {
    const r = rng(3);
    return Array.from({length: 14}, () => ({a: r() * 6.28, rad: 1.4 + r() * 3, len: 0.5 + r() * 1.4, rot: r() * 3}));
  }, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <circleGeometry args={[R + 0.6, 72]} />
        <meshStandardMaterial map={floorTex} color="#b8a898" roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[2.05, 2.45, 72]} />
        <meshStandardMaterial color="#6e6255" roughness={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[3.9, 3.98, 96]} />
        <meshStandardMaterial color="#2a221c" roughness={1} />
      </mesh>
      {cracks.map((c, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, c.rot]} position={[Math.cos(c.a) * c.rad, 0.015, Math.sin(c.a) * c.rad]}>
          <planeGeometry args={[c.len, 0.025]} />
          <meshBasicMaterial color="#1b1511" />
        </mesh>
      ))}
      {/* altar */}
      <mesh position={[0, 0.22, 0]}>
        <cylinderGeometry args={[0.95, 1.05, 0.44, 10]} />
        <meshStandardMaterial map={stoneTex} color="#c8b8a8" roughness={0.95} flatShading />
      </mesh>
      {/* bronze box */}
      <group position={[0, 0.44, 0]}>
        <mesh position={[0, 0.3, 0]}>
          <boxGeometry args={[1.15, 0.56, 0.72]} />
          <meshStandardMaterial map={bronze} color="#d4dccb" metalness={0.35} roughness={0.6} />
        </mesh>
        {[-0.48, 0.48].map((x) =>
          [-0.28, 0.28].map((z) => (
            <mesh key={`${x}${z}`} position={[x, 0.01, z]}>
              <boxGeometry args={[0.1, 0.06, 0.1]} />
              <meshStandardMaterial color="#3a5244" metalness={0.5} roughness={0.6} />
            </mesh>
          )),
        )}
        <group position={[0, 0.57, -0.395]} rotation={[-lid * 1.9, 0, 0]}>
          <mesh position={[0, 0.06, 0.395]}>
            <boxGeometry args={[1.22, 0.12, 0.79]} />
            <meshStandardMaterial map={bronze} color="#c6d2bd" metalness={0.35} roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.17, 0.395]}>
            <sphereGeometry args={[0.08, 8, 6]} />
            <meshStandardMaterial color="#a88a4a" metalness={0.8} roughness={0.35} />
          </mesh>
        </group>
        {/* light pouring out of the open box */}
        {lid > 0 && (
          <>
            <mesh position={[0, 0.6 + 6, 0]}>
              <cylinderGeometry args={[1.6, 0.45, 12, 24, 1, true]} />
              <meshBasicMaterial color="#ffd27a" transparent opacity={0.16 * lid} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
            <mesh position={[0, 0.6 + 3, 0]}>
              <cylinderGeometry args={[0.7, 0.35, 6, 16, 1, true]} />
              <meshBasicMaterial color="#fff0c0" transparent opacity={0.22 * lid} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
            <Glow pos={[0, 0.65, 0]} size={2.8 * lid} color="#ffd890" opacity={0.85} />
            <pointLight position={[0, 1.2, 0]} color="#ffc870" intensity={45 * lid} distance={16} decay={1.4} />
          </>
        )}
        {/* taotie relief bands on the front */}
        {[-0.3, 0, 0.3].map((x) => (
          <mesh key={x} position={[x, 0.3, 0.365]}>
            <boxGeometry args={[0.22, 0.3, 0.02]} />
            <meshStandardMaterial color="#3d5748" metalness={0.6} roughness={0.5} />
          </mesh>
        ))}
        {/* rope */}
        <mesh position={[0, 0.35, 0]}>
          <boxGeometry args={[1.25, 0.04, 0.05]} />
          <meshStandardMaterial color="#7d2f23" roughness={1} />
        </mesh>
        <mesh position={[0, 0.35, 0]} rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[0.82, 0.04, 0.05]} />
          <meshStandardMaterial color="#7d2f23" roughness={1} />
        </mesh>
        {/* lock */}
        <group position={[0, 0.52 + drop + bounce, 0.39]}>
          <mesh>
            <boxGeometry args={[0.2, 0.22, 0.06]} />
            <meshStandardMaterial color="#d8b35a" metalness={0.9} roughness={0.25} emissive="#ffb648" emissiveIntensity={glow * 2.5} />
          </mesh>
          <mesh position={[0, 0.15, 0]}>
            <torusGeometry args={[0.07, 0.018, 8, 16, Math.PI]} />
            <meshStandardMaterial color="#d8b35a" metalness={0.9} roughness={0.25} />
          </mesh>
        </group>
        <pointLight position={[0, 0.8, 0.6]} color="#ffb648" intensity={glow * 30} distance={4} decay={2} />
        <Glow pos={[0, 0.55 + drop, 0.45]} size={0.4 + glow * 2.2} color="#ffc060" opacity={0.12 + glow * 0.6} />
      </group>
    </group>
  );
};

/** 周公：纸艺低多边形人物（角色库造型），提一盏摇晃的灯笼。 */
const Zhougong: React.FC<{f: number; lookUp: number}> = ({f, lookUp}) => {
  const swing = Math.sin(f * 0.07) * 0.2;
  return (
    <group position={[-1.55, 0, 1.75]} rotation={[0, 2.42 + lookUp * 0.15, 0]} scale={1.05}>
      <Figure look={{robe: '#b9372a', inner: '#2b1f2a', trim: '#d8b25a', head: 'mian'}} />
      {/* pole from the right hand, lantern hanging */}
      <group position={[0.34, 0.76, 0.06]} rotation={[0.25, 0, -0.95]}>
        <mesh position={[0, 0.45, 0]}>
          <cylinderGeometry args={[0.014, 0.014, 0.95, 4]} />
          <meshStandardMaterial color="#3b2a1c" />
        </mesh>
        <group position={[0, 0.9, 0]} rotation={[-0.25, 0, 0.95 + swing]}>
          <mesh position={[0, -0.15, 0]}>
            <cylinderGeometry args={[0.004, 0.004, 0.3, 3]} />
            <meshBasicMaterial color="#20160e" />
          </mesh>
          <mesh position={[0, -0.38, 0]}>
            <cylinderGeometry args={[0.1, 0.1, 0.2, 8]} />
            <meshStandardMaterial color="#ffe2a8" emissive="#ffb04a" emissiveIntensity={2.4} />
          </mesh>
          <mesh position={[0, -0.27, 0]}>
            <cylinderGeometry args={[0.06, 0.11, 0.04, 8]} />
            <meshStandardMaterial color="#5a1e16" />
          </mesh>
          <Glow pos={[0, -0.38, 0]} size={1.6} color="#ffb05a" opacity={0.9} />
          <pointLight position={[0, -0.38, 0]} color="#ffb260" intensity={16} distance={10} decay={1.6} />
        </group>
      </group>
    </group>
  );
};

/** Night sky seen through the mouth of the well. */
const Sky: React.FC<{f: number}> = ({f}) => (
  <group position={[0, H + 14, 0]}>
    <mesh rotation={[Math.PI / 2, 0, 0]}>
      <circleGeometry args={[R * 5, 64]} />
      <meshBasicMaterial color="#14286b" fog={false} />
    </mesh>
    <mesh position={[1.4, -3, -1.0]}>
      <sphereGeometry args={[1.5, 32, 20]} />
      <meshBasicMaterial color="#fbf3dc" fog={false} />
    </mesh>
    <Glow pos={[1.4, -3, -1.0]} size={9} color="#9fb6ff" opacity={0.7} />
    {[0, 1, 2, 3, 4].map((i) => (
      <mesh key={i} position={[-4 + i * 2 + ((f * 0.01) % 2), -1.5 - i * 0.2, -2.5 + i * 1.1]} rotation={[Math.PI / 2, 0, 0.6]}>
        <planeGeometry args={[6, 0.3]} />
        <meshBasicMaterial color="#9fb2e6" transparent opacity={0.35} fog={false} side={THREE.DoubleSide} />
      </mesh>
    ))}
  </group>
);

export const SlipWell: React.FC<SceneProps> = ({f: f0, dur: d0, params}) => {
  const {f, dur} = useRange(f0, d0, params);
  const {width, height} = useVideoConfig();
  const t = Math.min(1, f / Math.max(1, dur - 1));
  const rings = params?.rings ?? 34;
  const draft = useDraft();
  const perRing = draft ? 30 : params?.perRing ?? 120;
  const lockF = Math.round((params?.lockAt ?? 0.5) * dur);
  const slipGeo = useMemo(() => new THREE.BoxGeometry(0.42, 1.55, 0.03), []);
  const slipTex = useSlipTex();
  const slipMat = useMemo(() => new THREE.MeshStandardMaterial({map: slipTex, roughness: 0.85, metalness: 0.05}), [slipTex]);
  const spikeGeo = useMemo(() => new THREE.ConeGeometry(0.06, 1.3, 4), []);
  const spikeMat = useMemo(() => new THREE.MeshStandardMaterial({color: '#9a7740', metalness: 0.7, roughness: 0.35, flatShading: true}), []);
  // rings spin faster once the shockwave passes them, then accelerate into the rush up
  const lockT = lockF / dur;
  const spin = (i: number) => {
    const yRing = 0.5 + i * 1.22;
    const hit = lockF + 8 + yRing / 0.7; // frame the shock reaches this ring
    const extra = f > hit ? (f - hit) * 1.6 : 0; // speed x2.6 after the hit
    const rushF = Math.max(0, f - 0.8 * dur);
    const rush = rushF * rushF * 0.66;
    return (i % 2 ? 1 : -1) * (0.002 + (i % 5) * 0.0007) * (f + extra + rush) + i * 0.21;
  };
  void lockT;
  const lookUp = interpolate(t, [0.64, 0.76], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const flash = interpolate(t, [0.95, 1], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{background: '#07050b'}}>
      <ThreeCanvas dpr={dpr()} width={width} height={height} camera={{fov: 45, near: 0.05, far: 200}} gl={{antialias: true}}>
        <color attach="background" args={['#07050b']} />
        <fog attach="fog" args={['#0d0912', 12, 62]} />
        {params?._cam ? <KitRig cam={params._cam} sf={f0} sd={d0} t={t} keys={KEYS.map(([kt, pos, look, , fov]) => ({t: kt, pos, look, fov}))} /> : <Rig t={t} />}
        <ambientLight color="#4a4a7a" intensity={0.7} />
        <hemisphereLight args={['#5a63c0', '#1a0f14', 0.5]} />
        {[9, 17, 25, 33].map((y, i) => {
          const c = ['#ff7a3c', '#e0603a', '#a04a7a', '#6a52d0'][i];
          return (
          <group key={y} position={[0, y, 0]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[R + 0.05, 0.02, 6, 120]} />
              <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.9 - i * 0.12} />
            </mesh>
            <pointLight color={c} intensity={13 - i * 2} distance={12} decay={1.5} />
          </group>
          );
        })}
        <directionalLight position={[2, 60, 1]} color="#8fa6ff" intensity={1.1} />
        <spotLight position={[0, 14, 0]} angle={0.22} penumbra={0.6} color="#dfe8ff" intensity={34} distance={30} decay={1.2} />
        {Array.from({length: rings}, (_, i) => (
          <Ring key={i} y={0.5 + i * 1.22} n={perRing} seed={i * 31 + 5} angle={spin(i)} geo={slipGeo} mat={slipMat} />
        ))}
        {Array.from({length: Math.floor(rings / 3)}, (_, i) => (
          <Spikes key={i} y={1.6 + i * 3.66} n={40} angle={-spin(i) * 0.6} geo={spikeGeo} mat={spikeMat} />
        ))}
        <Floor f={f} lockF={lockF} />
        <Shock f={f} lockF={lockF} />
        <Vortex f={f} lockF={lockF} geo={slipGeo} mat={slipMat} />
        <Zhougong f={f} lookUp={lookUp} />
        <Dust f={f} n={draft ? 150 : 1400} />
        <Loose f={f} />
        <Sky f={f} />
      </ThreeCanvas>
      <AbsoluteFill style={{background: '#fff8e8', opacity: flash}} />
    </AbsoluteFill>
  );
};
