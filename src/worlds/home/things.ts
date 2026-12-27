import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import type { Maker, Paint } from './maker';

export type V3 = readonly [number, number, number];
export const BRASS: Paint = { c: 0xb08d47, rough: 0.3, metal: 0.9 };
export const STEEL: Paint = { c: 0xa8abae, rough: 0.28, metal: 0.85 };
export const CHINA: Paint = { c: 0xe6dfd0, rough: 0.22 };
export const OAK: Paint = { c: 0x8a6440, rough: 0.55, kind: 'wood' };
export const WALNUT: Paint = { c: 0x553722, rough: 0.5, kind: 'wood' };
export const PAPER: Paint = { c: 0xe9e2d0, rough: 0.95 };
const GLASSY: Paint = { c: 0x97a29c, rough: 0.06, metal: 0.35 };
const PARTY = [0xb03024, 0xd0a03c, 0x2f6a62, 0x34568a, 0x8c3d62] as const;

/** Balls of clay pressed together: one soft skin over all of them. Everything must be seen from the first ball. */
export function clay(k: Maker, paint: Paint, balls: readonly (readonly [number, number, number, number])[], blend: number, detail = 28): void {
  const g = new THREE.SphereGeometry(1, detail, Math.round(detail * 0.7));
  const p = g.attributes.position!;
  const [cx, cy, cz] = balls[0]!;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let far = 3;
    for (let s = 0; s < 60; s++) {
      let sum = 0;
      for (const [x, y, z, r] of balls) sum += Math.exp(-(Math.hypot(cx + v.x * far - x, cy + v.y * far - y, cz + v.z * far - z) - r) / blend);
      const d = -Math.log(Math.max(sum, 1e-30)) * blend;
      if (d < 0.0008) break;
      far = Math.max(0.005, far - d * 0.85);
    }
    p.setXYZ(i, cx + v.x * far, cy + v.y * far, cz + v.z * far);
  }
  g.computeVertexNormals();
  k.add(g, paint);
}

export function glass(k: Maker, x: number, y: number, z: number, fill: number, stem = true, wine = 0xc79a3e): void {
  if (stem) k.turned(GLASSY, [[0.032, 0], [0.03, 0.004], [0.004, 0.01], [0.004, 0.08], [0.02, 0.1], [0.026, 0.14], [0.024, 0.2], [0.0225, 0.2], [0.024, 0.14], [0.018, 0.104], [0, 0.094]], x, y, z, 14);
  else k.turned(GLASSY, [[0, 0.004], [0.032, 0], [0.037, 0.1], [0.035, 0.1], [0.03, 0.008], [0, 0.008]], x, y, z, 14);
  if (fill > 0) k.turned({ c: wine, rough: 0.08, glow: 0.08 }, stem ? [[0.0195, 0.106], [0.0235, 0.106 + fill * 0.05], [0, 0.106 + fill * 0.05]] : [[0.03, 0.01], [0.034, 0.01 + fill * 0.08], [0, 0.01 + fill * 0.08]], x, y, z, 12);
}
export function plate(k: Maker, x: number, y: number, z: number, r = 0.11, seed = 0): void {
  k.turned(CHINA, [[0, 0.004], [r * 0.6, 0.003], [r * 0.7, 0.009], [r, 0.017], [r * 0.99, 0.02], [r * 0.7, 0.012], [r * 0.58, 0.006], [0, 0.006]], x, y, z, 26);
  k.add(new THREE.TorusGeometry(r * 0.93, 0.0016, 4, 26).rotateX(Math.PI / 2), { c: 0x34568a, rough: 0.3 }, x, y + 0.0185, z);
  if (!seed) return;
  const q = rng(seed);
  for (let i = 0; i < 9; i++) k.ball({ c: q() < 0.5 ? 0x6b3d22 : 0xd9b27a, rough: 1 }, 0.0025 + q() * 0.005, x + (q() - 0.5) * r * 0.9, y + 0.009, z + (q() - 0.5) * r * 0.9, [1, 0.7, 1], 5);
  k.box(STEEL, 0.016, 0.002, 0.13, x + 0.03, y + 0.016, z, [0.05, 0.6 + q() * 2, 0], 0.001);
}
export function bottle(k: Maker, x: number, y: number, z: number, c: number, turn: V3 = [0, 0, 0]): void {
  k.turned({ c, rough: 0.12 }, [[0, 0], [0.04, 0], [0.043, 0.01], [0.043, 0.18], [0.034, 0.215], [0.015, 0.25], [0.0145, 0.3], [0.017, 0.302], [0.017, 0.31], [0, 0.31]], x, y, z, 18, turn);
  if (!turn[0]) k.turned({ c: 0xd8cba8, rough: 0.9 }, [[0.0436, 0.06], [0.0436, 0.14]], x, y, z, 18);
}
export function hat(k: Maker, x: number, y: number, z: number, i: number, turn: V3 = [0, 0, 0]): void {
  k.group(x, y, z, turn, () => {
    const paint: Paint = { c: PARTY[i % 5]!, rough: 0.5 };
    k.add(new THREE.ConeGeometry(0.075, 0.18, 20, 1, true), paint, 0, 0.09, 0);
    for (let j = 0; j < 14; j++) { const a = j * 2.4, h = 0.015 + (j / 14) * 0.13; k.ball({ c: PARTY[(i + 2) % 5]!, rough: 0.5 }, 0.008, Math.cos(a) * 0.075 * (1 - h / 0.18), h, Math.sin(a) * 0.075 * (1 - h / 0.18), [1, 1, 1], 6); }
    for (let j = 0; j < 12; j++) k.bar({ c: PARTY[(i + j) % 5]!, rough: 0.7 }, [0, 0.176, 0], [Math.cos(j * 0.9) * 0.026, 0.19 + (j % 3) * 0.008, Math.sin(j * 0.9) * 0.026], 0.0014, 0.0014, 3);
  });
}
export function streamer(k: Maker, a: V3, b: V3, sag: number, i: number, r = 0.034): void {
  const n = 90;
  k.sheet({ c: PARTY[i % 5]!, rough: 0.9 }, n, 1, (u, v) => {
    const w = u * n * 0.42;
    return [a[0] + (b[0] - a[0]) * u + Math.cos(w) * r, a[1] + (b[1] - a[1]) * u - Math.sin(u * Math.PI) * sag + Math.sin(w) * r, a[2] + (b[2] - a[2]) * u + Math.sin(w) * r * 0.4 + (v - 0.5) * 0.034];
  });
}
export function confetti(k: Maker, n: number, x: number, y: number, z: number, wx: number, wz: number, seed: number): void {
  const q = rng(seed);
  for (let i = 0; i < n; i++) k.box({ c: PARTY[Math.floor(q() * 5)]!, rough: 0.7 }, 0.011, 0.0008, 0.011, x + (q() - 0.5) * wx, y + 0.001 + q() * 0.002, z + (q() - 0.5) * wz, [(q() - 0.5) * 0.3, q() * 3, 0]);
}
/** A row of books along local x, standing on y. Some lean. */
export function books(k: Maker, x: number, y: number, z: number, long: number, high: number, seed: number): void {
  const q = rng(seed);
  const tones = [0x5c2a22, 0x2a3b4c, 0x8a7a55, 0x35463a, 0x6e4a2c, 0xb5a98e, 0x47324a, 0x222428, 0x9a5a34] as const;
  for (let a = 0; a < long;) {
    const w = 0.014 + q() * 0.03, h = high * (0.7 + q() * 0.28), d = 0.13 + q() * 0.05, lean = q() < 0.07 ? 0.12 : 0;
    if (a + w > long) break;
    const paint: Paint = { c: tones[Math.floor(q() * 9)]!, rough: 0.75 };
    k.box(paint, w, h, d, x + a + w / 2 + lean * h * 0.5, y + h / 2, z, [0, 0, -lean], 0.003).box(PAPER, w * 0.75, 0.003, d * 0.94, x + a + w / 2 + lean * h, y + h * 1.0, z, [0, 0, -lean]);
    if (q() < 0.5) k.box({ c: 0xc09a50, rough: 0.4 }, w * 0.8, 0.006, 0.001, x + a + w / 2 + lean * h * 0.75, y + h * 0.78, z + d / 2 + 0.001);
    a += w + 0.001 + lean * h * 1.1;
  }
}
export function stack(k: Maker, x: number, y: number, z: number, n: number, seed: number): number {
  const q = rng(seed);
  for (let i = 0; i < n; i++) {
    const h = 0.018 + q() * 0.022, w = 0.15 + q() * 0.06, d = 0.2 + q() * 0.05, t = (q() - 0.5) * 0.5;
    k.box({ c: [0x5c2a22, 0x2a3b4c, 0x8a7a55, 0x35463a, 0x6e4a2c][Math.floor(q() * 5)]!, rough: 0.75 }, w, h, d, x, y + h / 2, z, [0, t, 0], 0.003).box(PAPER, w * 0.985, h * 0.72, d * 0.985, x + 0.003, y + h / 2, z + 0.003, [0, t, 0]);
    y += h;
  }
  return y;
}
export function candle(k: Maker, x: number, y: number, z: number, h: number): void {
  k.turned(BRASS, [[0.035, 0], [0.036, 0.006], [0.012, 0.012], [0.013, 0.03]], x, y, z, 14).turned({ c: 0xe4d8bc, rough: 0.6, glow: 0.05 }, [[0.0105, 0.012], [0.0105, h], [0.007, h - 0.003], [0, h - 0.004]], x, y, z, 10);
  k.bar({ c: 0x141210 }, [x, y + h - 0.004, z], [x + 0.002, y + h + 0.009, z], 0.0009, 0.0009, 4);
}
/** A picture in a frame, hanging in the x-y plane, looking along +z. */
export function frame(k: Maker, x: number, y: number, z: number, w: number, h: number, paint: Paint, tilt = 0, picture?: Paint): void {
  k.group(x, y, z, [0, 0, tilt], () => {
    const t = 0.022;
    k.box(paint, w + t * 2, t, 0.02, 0, h / 2 + t / 2, 0.01, undefined, 0.004).box(paint, w + t * 2, t, 0.02, 0, -h / 2 - t / 2, 0.01, undefined, 0.004).box(paint, t, h, 0.02, w / 2 + t / 2, 0, 0.01, undefined, 0.004).box(paint, t, h, 0.02, -w / 2 - t / 2, 0, 0.01, undefined, 0.004);
    k.box(picture ?? PAPER, w, h, 0.004, 0, 0, 0.004);
  });
}
export function cushion(k: Maker, x: number, y: number, z: number, s: number, c: number, turn: V3): void {
  k.group(x, y, z, turn, () => {
    for (const d of [-1, 1]) k.sheet({ c, rough: 1, kind: 'cloth' }, 12, 12, (u, v) => {
      const a = u * 2 - 1, b = v * 2 - 1, e = (1 - a * a) * (1 - b * b), pinch = 1 - 0.07 * (1 - Math.abs(a * b)) * 1.2;
      return [a * s * 0.5 * pinch, b * s * 0.5 * pinch, d * s * 0.17 * Math.pow(Math.max(e, 0), 0.42)];
    });
  });
}
/** Something woollen on a hook: a coat with sleeves, hanging in the x-y plane before the wall at z. */
export function coat(k: Maker, x: number, y: number, z: number, c: number, long: number, wide: number, seed: number): void {
  k.group(x, y, z, [0, (seed % 3) * 0.12 - 0.1, 0], () => {
    const paint: Paint = { c, rough: 1, kind: 'cloth' };
    k.sheet(paint, 26, 16, (u, v) => {
      const a = u * Math.PI * 2, d = 1 - v, w = wide * (0.13 + 0.87 * Math.pow(Math.min(1, d * 4), 0.6)) * (0.78 + d * 0.3);
      const fold = 1 + (0.13 * Math.sin(a * 5 + seed) + 0.08 * Math.sin(a * 9 + seed * 2)) * d;
      return [Math.cos(a) * w * 0.5 * fold, -d * long, 0.085 + Math.sin(a) * 0.075 * fold * (0.4 + 0.6 * Math.min(1, d * 3))];
    });
    for (const s of [-1, 1]) k.tube(paint, [[s * wide * 0.36, -0.1, 0.09], [s * wide * 0.53, -0.26, 0.11], [s * wide * 0.52, -0.5, 0.13], [s * wide * 0.47, -0.64, 0.14]], 0.05, 12, 9);
    k.add(new THREE.TorusGeometry(0.065, 0.026, 7, 16, 4.6).rotateX(1.2).rotateZ(2.5), paint, 0, -0.035, 0.1);
    for (let i = 0; i < 4; i++) k.ball({ c: 0x20180f, rough: 0.4 }, 0.011, 0.012, -0.2 - i * 0.13, 0.172, [1, 1, 0.5], 7);
  });
}
export function scarf(k: Maker, x: number, y: number, z: number, c: number, long: number): void {
  for (const s of [-1, 1]) k.sheet({ c, rough: 1, kind: 'knit' }, 5, 18, (u, v) => [x + s * 0.06 + (u - 0.5) * 0.13 + Math.sin(v * 5) * 0.012, y - v * long * (s > 0 ? 1 : 0.8), z + 0.02 + 0.012 * Math.sin(u * 9 + v * 3)]);
  k.add(new THREE.TorusGeometry(0.065, 0.035, 7, 12, Math.PI), { c, rough: 1, kind: 'knit' }, x, y, z + 0.02);
}
export function boot(k: Maker, x: number, y: number, z: number, turn: number, c: number, s = 1, fallen = false): void {
  k.group(x, y + (fallen ? 0.05 * s : 0), z, fallen ? [0, turn, 1.45] : turn, () => {
    clay(k, { c, rough: 0.45 }, [[0, 0.09, -0.02, 0.05], [0, 0.17, -0.035, 0.05], [0, 0.24, -0.035, 0.052], [0, 0.05, 0.05, 0.044], [0, 0.045, 0.1, 0.042], [0, 0.04, -0.05, 0.04]], 0.018, 18);
    k.box({ c: 0x18140f, rough: 0.95 }, 0.09, 0.022, 0.25, 0, 0.011, 0.025, undefined, 0.01).add(new THREE.TorusGeometry(0.05, 0.013, 6, 14).rotateX(Math.PI / 2), { c: 0xb3a68c, rough: 1, kind: 'knit' }, 0, 0.29, -0.035);
    k.add(new THREE.CircleGeometry(0.047, 14).rotateX(-Math.PI / 2), { c: 0x0b0908, rough: 1 }, 0, 0.288, -0.035);
  }, s);
}
export function cup(k: Maker, x: number, y: number, z: number, c: number, turn: number, drink = 0x3a1f10): void {
  k.group(x, y, z, turn, () => {
    k.turned({ c, rough: 0.25 }, [[0, 0.003], [0.03, 0], [0.036, 0.008], [0.04, 0.05], [0.04, 0.09], [0.037, 0.09], [0.036, 0.05], [0.032, 0.012], [0, 0.01]], 0, 0, 0, 24);
    k.add(new THREE.TorusGeometry(0.026, 0.0052, 7, 16, Math.PI).rotateZ(-Math.PI / 2), { c, rough: 0.25 }, 0.038, 0.048, 0);
    k.add(new THREE.CircleGeometry(0.0368, 22).rotateX(-Math.PI / 2), { c: drink, rough: 0.12 }, 0, 0.074, 0);
  });
}
export function chair(k: Maker, x: number, y: number, z: number, turn: number, paint: Paint): void {
  k.group(x, y, z, turn, () => {
    k.box(paint, 0.42, 0.03, 0.41, 0, 0.455, 0, undefined, 0.012);
    for (const [a, b] of [[-0.17, 0.17], [0.17, 0.17]] as const) k.bar(paint, [a * 1.1, 0, b * 1.12], [a, 0.45, b], 0.014, 0.019);
    for (const a of [-0.17, 0.17]) k.bar(paint, [a * 1.1, 0, -0.2], [a, 0.45, -0.17], 0.014, 0.019).bar(paint, [a, 0.45, -0.17], [a * 1.05, 0.93, -0.25], 0.018, 0.014);
    for (const h of [0.6, 0.73, 0.88]) k.sheet(paint, 8, 1, (u, v) => [(u - 0.5) * 0.36, h + (v - 0.5) * 0.06, -0.195 - (h - 0.6) * 0.19 - 0.025 * Math.sin(u * Math.PI)]);
    for (const a of [-0.17, 0.17]) k.bar(paint, [a, 0.2, 0.17], [a, 0.2, -0.18], 0.009);
    k.bar(paint, [-0.17, 0.26, 0.17], [0.17, 0.26, 0.17], 0.009);
  });
}
/** Curtain beside a window, hanging along z, folds towards x. */
export function drape(k: Maker, x: number, y0: number, y1: number, z0: number, z1: number, c: number, seed: number): void {
  k.sheet({ c, rough: 1, kind: 'cloth' }, 60, 10, (u, v) => {
    const tie = 1 - 0.28 * Math.exp(-(((v - 0.42) / 0.16) ** 2));
    return [x + 0.032 * Math.sin(u * 44 + seed + Math.sin(v * 3 + seed) * 0.7), y0 + v * (y1 - y0), z0 + ((u - 0.5) * tie + 0.5) * (z1 - z0)];
  });
}
