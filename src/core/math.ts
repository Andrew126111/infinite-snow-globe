import { Quaternion, Vector3 } from 'three/webgpu';

export const clamp = (x: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent "move towards": rate is 1/s. */
export const damp = (a: number, b: number, rate: number, dt: number): number => lerp(b, a, Math.exp(-rate * dt));

/** Small fast seeded random generator (mulberry32). The same seed always builds the same city. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 1D noise in -1..1, used for handheld camera drift and flicker. */
export function noise1(x: number, seed = 0): number {
  const h = (i: number): number => {
    const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const i = Math.floor(x);
  const f = x - i;
  return lerp(h(i), h(i + 1), f * f * (3 - 2 * f));
}

/** Damped spring for a single number. Integrated in small steps so it is stable at any frame rate. */
export class Spring {
  velocity = 0;
  constructor(
    public value = 0,
    public stiffness = 60,
    public damping = 10,
    public target = value,
  ) {}
  step(dt: number): number {
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.velocity += ((this.target - this.value) * this.stiffness - this.velocity * this.damping) * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
}

export interface PoseKey {
  t: number;
  pos: readonly [number, number, number];
  look: readonly [number, number, number];
  fov?: number;
  /** camera roll in radians */
  roll?: number;
}

export class Pose {
  readonly pos = new Vector3();
  readonly quat = new Quaternion();
  fov = 40;
  copy(p: Pose): this {
    this.pos.copy(p.pos);
    this.quat.copy(p.quat);
    this.fov = p.fov;
    return this;
  }
}

/**
 * Cubic Hermite interpolation through keyed values at uneven times.
 * `monotone` limits the tangents (Fritsch-Carlson) so the curve never overshoots a key.
 */
export function hermite(ts: readonly number[], vs: readonly number[], t: number, monotone = false): number {
  const n = ts.length;
  if (t <= ts[0]!) return vs[0]!;
  if (t >= ts[n - 1]!) return vs[n - 1]!;
  let i = 0;
  while (i < n - 2 && t > ts[i + 1]!) i++;
  const slope = (k: number): number => (vs[k + 1]! - vs[k]!) / (ts[k + 1]! - ts[k]!);
  const tangent = (k: number): number => {
    if (k === 0 || k === n - 1) return 0; // ease in and out of the ends
    const a = slope(k - 1);
    const b = slope(k);
    if (monotone) return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    const ha = ts[k]! - ts[k - 1]!;
    const hb = ts[k + 1]! - ts[k]!;
    return (a * hb + b * ha) / (ha + hb);
  };
  const h = ts[i + 1]! - ts[i]!;
  const x = (t - ts[i]!) / h;
  const x2 = x * x;
  const x3 = x2 * x;
  return (
    (2 * x3 - 3 * x2 + 1) * vs[i]! +
    (x3 - 2 * x2 + x) * h * tangent(i) +
    (-2 * x3 + 3 * x2) * vs[i + 1]! +
    (x3 - x2) * h * tangent(i + 1)
  );
}

const Z = new Vector3(0, 0, 1);
const right = new Vector3();
const up = new Vector3();
const back = new Vector3();
const rollQ = new Quaternion();

/** Between two focus distances, the way a lens turns: evenly in 1/distance, so a near subject wins early. */
export const pullFocus = (from: number, to: number, k: number): number => 1 / lerp(1 / from, 1 / to, k);

/** Orientation of a camera at `pos` looking at `target`. */
export function lookQuat(pos: Vector3, target: Vector3, out: Quaternion, roll = 0): Quaternion {
  back.subVectors(pos, target).normalize();
  right.set(0, 1, 0).cross(back);
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
  right.normalize();
  up.crossVectors(back, right);
  // rotation matrix (right, up, back) -> quaternion
  const m00 = right.x, m10 = right.y, m20 = right.z;
  const m01 = up.x, m11 = up.y, m21 = up.z;
  const m02 = back.x, m12 = back.y, m22 = back.z;
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    out.set((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    out.set(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    out.set((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    out.set((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
  }
  if (roll) out.multiply(rollQ.setFromAxisAngle(Z, roll));
  return out;
}

/** A camera path: positions and look targets keyed over 0..1. */
export class Rail {
  private readonly ts: number[];
  private readonly look = new Vector3();
  constructor(private readonly keys: readonly PoseKey[]) {
    this.ts = keys.map((k) => k.t);
  }
  private axis(pick: (k: PoseKey) => number, t: number): number {
    return hermite(this.ts, this.keys.map(pick), t);
  }
  lookAt(t: number, out: Vector3): Vector3 {
    return out.set(this.axis((k) => k.look[0], t), this.axis((k) => k.look[1], t), this.axis((k) => k.look[2], t));
  }
  sample(t: number, out: Pose): Pose {
    out.pos.set(this.axis((k) => k.pos[0], t), this.axis((k) => k.pos[1], t), this.axis((k) => k.pos[2], t));
    this.lookAt(t, this.look);
    lookQuat(out.pos, this.look, out.quat, this.axis((k) => k.roll ?? 0, t));
    out.fov = this.axis((k) => k.fov ?? 50, t);
    return out;
  }
}
