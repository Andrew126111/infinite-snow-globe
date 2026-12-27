import { smoothstep } from '../../core/math';
import type { Batch, Paint } from './batch';

export interface Roof {
  /** half length along the ridge and half depth, at the eaves */
  w: number; d: number;
  /** height of the eaves in the middle, and from there to the ridge */
  y: number; rise: number;
  /** half length of the ridge */
  ridge: number;
  /** where the sloping ends stop and the upright gable begins: 0 = gable all the way, 1 = no gable */
  hip: number;
  /** how far the corners curl up */
  lift: number;
  tile: Paint; board: Paint; edge: Paint;
  /** metres between two rows of round tiles */
  gap: number;
  /** half size of the wall below, for the rafters under the eaves */
  wall: readonly [number, number];
  /** metres between rafters; 0 = none */
  rafters: number;
  tip: Paint;
  steps?: number;
}

type P3 = [number, number, number];

/**
 * A temple roof: slopes that hang like cloth, corners that curl up, rows of round tiles, heavy ridges,
 * and below the eaves two rows of rafters with white ends, which every photo of these gates shows.
 */
export function roof(b: Batch, r: Roof): void {
  const steps = r.steps ?? 7;
  const up = (v: number): number => r.rise * (0.6 * v + 0.4 * v * v);
  const lift = (u: number, v: number): number => r.lift * Math.abs(u) ** 3.6 * (1 - v) ** 2;
  const half = (v: number): number => (r.hip === 0 ? r.ridge : v >= r.hip ? r.ridge : r.w + (r.ridge - r.w) * (v / r.hip));
  const front = (x: number, v: number, s: number): P3 => [x, r.y + up(v) + lift(x / half(v), v), s * r.d * (1 - v)];
  const side = (z: number, v: number, s: number): P3 => [s * half(v), r.y + up(v) + lift(z / (r.d * (1 - v) || 1), v), z];
  const across = 16;

  for (const s of [1, -1]) {
    const grid: P3[][] = [];
    for (let i = 0; i <= steps; i++) {
      const v = i / steps;
      grid.push(Array.from({ length: across + 1 }, (_, k) => front(((k / across) * 2 - 1) * half(v), v, s)));
    }
    b.skin(r.tile, grid, s < 0);
    if (r.hip > 0) {
      const g: P3[][] = [];
      for (let i = 0; i <= steps; i++) {
        const v = (i / steps) * r.hip * 0.999;
        g.push(Array.from({ length: across + 1 }, (_, k) => side(((k / across) * 2 - 1) * r.d * (1 - v), v, s)));
      }
      b.skin(r.tile, g, s > 0);
    }
  }
  // round tiles, row by row
  const row = (at: (v: number) => P3, top: number, out: readonly [number, number]): void => {
    const n = Math.max(2, Math.ceil(steps * top));
    const k = r.gap * 0.2;
    for (let i = 0; i < n; i++) {
      const [p, q] = [at((i / n) * top), at(((i + 1) / n) * top)];
      const [ox, oz] = [out[0] * k, out[1] * k];
      const h = k * 1.5;
      b.quad([p[0] - ox, p[1], p[2] - oz], [p[0], p[1] + h, p[2]], [q[0], q[1] + h, q[2]], [q[0] - ox, q[1], q[2] - oz]);
      b.quad([p[0], p[1] + h, p[2]], [p[0] + ox, p[1], p[2] + oz], [q[0] + ox, q[1], q[2] + oz], [q[0], q[1] + h, q[2]]);
    }
  };
  b.paint({ ...r.tile, c: r.tile.c });
  const wide = r.hip === 0 ? r.ridge : r.w;
  for (let x = -wide + r.gap / 2; x < wide; x += r.gap) {
    // a row ends where the corner ridge crosses it
    const top = r.hip === 0 || Math.abs(x) < r.ridge ? 1 : (r.hip * (r.w - Math.abs(x))) / (r.w - r.ridge);
    if (top < 0.06) continue;
    row((v) => front(x, v, 1), top, [1, 0]);
    row((v) => front(x, v, -1), top, [-1, 0]);
  }
  if (r.hip > 0) for (let z = -r.d + r.gap / 2; z < r.d; z += r.gap) {
    const top = Math.min(r.hip, 1 - Math.abs(z) / r.d);
    if (top < 0.06) continue;
    row((v) => side(z, v, 1), top, [0, -1]);
    row((v) => side(z, v, -1), top, [0, 1]);
  }
  // ridges: along the top, down the gable edges and out to the corners
  const thick = r.gap * 1.15;
  const rib: Paint = { ...r.tile, snow: (r.tile.snow ?? 0) * 0.5 };
  const topY = r.y + r.rise;
  if (r.ridge > 0.6) {
    b.box(rib, r.ridge * 2 + 0.2, thick * 1.7, thick * 1.1, 0, topY - 0.05, 0);
    for (const s of [1, -1]) {
      b.box(rib, thick * 0.7, thick * 2.9, thick * 1.8, s * (r.ridge + 0.1), topY - 0.15, 0); // end tile with its horn
      b.bar(rib, [s * r.ridge, topY + thick * 2.4, 0], [s * (r.ridge + thick * 0.5), topY + thick * 3.7, 0], thick * 0.35);
    }
  }
  for (const s of [1, -1]) for (const q of [1, -1]) {
    const line = (at: (v: number) => P3, from: number, to: number, n: number): void => {
      for (let i = 0; i < n; i++) {
        const [p, k] = [at(from + ((to - from) * i) / n), at(from + ((to - from) * (i + 1)) / n)];
        b.bar(rib, [p[0], p[1] + thick * 0.35, p[2]], [k[0], k[1] + thick * 0.35, k[2]], thick * 0.8, thick * 0.95);
      }
    };
    const low = r.hip === 0 ? 0.02 : r.hip;
    line((v) => front(s * (r.ridge - (r.hip === 0 ? thick * 0.8 : 0.25)), v, q), low, 1, 5);
    if (r.hip > 0) {
      line((v) => front(s * half(v), v, q), 0.0, Math.min(r.hip, 0.98), 6);
      const c = front(s * half(0), 0, q);
      b.bar(rib, [c[0] - s * 0.3, c[1] + thick * 0.7, c[2] - q * 0.3], [c[0] + s * thick * 0.4, c[1] + thick * 2.1, c[2] + q * thick * 0.4], thick * 0.5);
    }
  }
  // upright gables with their white boards
  if (r.hip < 1) for (const s of [1, -1]) {
    const v0 = r.hip;
    const x = s * (r.ridge - 0.45);
    const y0 = r.y + up(v0);
    const z0 = r.d * (1 - v0) * 0.93;
    b.paint(r.board);
    const gable: P3[] = [[x, y0 - 0.2, z0], [x, y0 - 0.2, -z0], [x, topY - 0.35, 0]];
    if (s > 0) b.tri(gable[0]!, gable[1]!, gable[2]!);
    else b.tri(gable[1]!, gable[0]!, gable[2]!);
    for (const q of [1, -1]) for (let i = 0; i < 5; i++) {
      const [p, k] = [front(s * r.ridge, v0 + ((1 - v0) * i) / 5, q), front(s * r.ridge, v0 + ((1 - v0) * (i + 1)) / 5, q)];
      b.bar(r.edge, [p[0] + s * 0.03, p[1] - 0.2, p[2]], [k[0] + s * 0.03, k[1] - 0.2, k[2]], 0.12, 0.42);
    }
    b.bar(r.edge, [x + s * 0.1, y0 + (topY - y0) * 0.36, z0 * 0.6], [x + s * 0.1, y0 + (topY - y0) * 0.36, -z0 * 0.6], 0.14, 0.3);
    b.bar(r.edge, [x + s * 0.1, y0, 0], [x + s * 0.1, topY - 0.4, 0], 0.14, 0.24);
  }
  // the edge of the eaves, and the boards underneath
  const [wx, wz] = r.wall;
  const inner = r.y + up(0.18) * 0.55;
  const n = 14;
  for (const s of [1, -1]) {
    for (let i = 0; i < n; i++) {
      const [x0, x1] = [((i / n) * 2 - 1) * wide, (((i + 1) / n) * 2 - 1) * wide];
      const [p, q] = [front(x0, 0, s), front(x1, 0, s)];
      b.bar(r.edge, [p[0], p[1] - 0.13, p[2] - s * 0.1], [q[0], q[1] - 0.13, q[2] - s * 0.1], 0.16, 0.24);
      const k = (x: number): number => Math.max(-wx, Math.min(wx, x));
      b.paint(r.board);
      const a: P3 = [p[0], p[1] - 0.22, p[2] - s * 0.1], c: P3 = [q[0], q[1] - 0.22, q[2] - s * 0.1], e: P3 = [k(x1), inner, s * wz], f: P3 = [k(x0), inner, s * wz];
      if (s > 0) b.quad(f, e, c, a);
      else b.quad(a, c, e, f);
      if (r.hip === 0) continue;
      const [z0, z1] = [((i / n) * 2 - 1) * r.d, (((i + 1) / n) * 2 - 1) * r.d];
      const [g, h] = [side(z0, 0, s), side(z1, 0, s)];
      b.bar(r.edge, [g[0] - s * 0.1, g[1] - 0.13, g[2]], [h[0] - s * 0.1, h[1] - 0.13, h[2]], 0.16, 0.24);
      const l = (z: number): number => Math.max(-wz, Math.min(wz, z));
      b.paint(r.board);
      const a2: P3 = [g[0] - s * 0.1, g[1] - 0.22, g[2]], c2: P3 = [h[0] - s * 0.1, h[1] - 0.22, h[2]], e2: P3 = [s * wx, inner, l(z1)], f2: P3 = [s * wx, inner, l(z0)];
      if (s > 0) b.quad(a2, c2, e2, f2);
      else b.quad(f2, e2, c2, a2);
    }
    if (!r.rafters) continue;
    // two rows of rafters: short ones at the edge and longer ones behind them, all with white ends
    const rafter = (edge: P3, dir: readonly [number, number], reach: number): void => {
      for (const [out, y, long] of [[0.22, -0.3, 0.34], [0.95, -0.5, 0.8]] as const) {
        const e: P3 = [edge[0] - dir[0] * out, edge[1] + y + out * 0.12, edge[2] - dir[1] * out];
        const k = Math.min(1, (reach * long) / 1);
        b.bar(r.board, e, [e[0] - dir[0] * k, e[1] + k * 0.16, e[2] - dir[1] * k], 0.1, 0.13);
        b.box(r.tip, dir[0] ? 0.03 : 0.12, 0.14, dir[0] ? 0.12 : 0.03, e[0] + dir[0] * 0.012, e[1] - 0.07, e[2] + dir[1] * 0.012);
      }
    };
    for (let x = -wide + 0.25; x < wide - 0.2; x += r.rafters) rafter(front(x, 0, s), [0, s], r.d - wz);
    if (r.hip > 0) for (let z = -r.d + 0.25; z < r.d - 0.2; z += r.rafters) rafter(side(z, 0, s), [s, 0], r.w - wx);
  }
}

/** Blocks and arms that carry the eaves: wider with every layer. Stands on y, pokes out along (dx, dz). */
export function bracket(b: Batch, red: Paint, tip: Paint, x: number, y: number, z: number, dx: number, dz: number, size = 1): void {
  for (let i = 0; i < 3; i++) {
    const h = y + i * 0.34 * size;
    const out = (0.18 + i * 0.36) * size;
    const wide = (0.75 + i * 0.42) * size;
    const [cx, cz] = [x + dx * out, z + dz * out];
    b.box(red, dx ? 0.2 * size : wide, 0.2 * size, dx ? wide : 0.2 * size, cx, h, cz);
    b.box(red, dx ? out * 2 + 0.2 : 0.2 * size, 0.2 * size, dx ? 0.2 * size : out * 2 + 0.2, x + dx * out * 0.6, h, z + dz * out * 0.6);
    for (const s of [-1, 1]) b.box(tip, dx ? 0.22 * size : 0.05, 0.12 * size, dx ? 0.05 : 0.22 * size, cx + (dx ? 0 : s * wide * 0.5), h + 0.04, cz + (dx ? s * wide * 0.5 : 0));
  }
}
/** Rounds a value for the eye: 0 below a, 1 above b. */
export const ease = smoothstep;
