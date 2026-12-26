import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import {
  type N, Fn, abs, attribute, cameraPosition, exp, float, floor, fract, fwidth, hash, instanceIndex, length, max, min, mix, normalWorld, normalize, positionGeometry, positionLocal, positionWorld, pow, sin, smoothstep, step, uv, varying, vec2, vec3,
} from '../../core/tsl';
import { noise } from '../../materials/noise';
import { Mass, type Paint, type V3 } from './mass';
import { FLOOR, type House, HOUSES, STAIR, TERRACE, TOP_STREET, UPSTREAM } from './plan';
import type { RiverSpace } from './space';

/** Width of one bay between two posts. */
const BAY = 3.3;
const TIMBER: Paint = { color: 0x3a1a10 };
const RAIL: Paint = { color: 0x4a2314 };
const DARK: Paint = { color: 0x1c100b };
const STONE: Paint = { color: 0x57524a };
const STRIP: Paint = { color: 0xffa234, glow: 2.6 };
const PLASTER: Paint = { color: 0x9a8f7c };

/** Walls, tiles and everything else, collected apart because each has its own shader. */
interface Set3 { walls: Mass; tiles: Mass; rest: Mass }
export interface Hanging { x: number; y: number; z: number; size: number }

/** A point on a wall: metres along it, height, metres out of it. */
type Put = (s: number, y: number, o: number) => V3;

class Joiner {
  readonly set: Set3 = { walls: new Mass(), tiles: new Mass(), rest: new Mass() };
  readonly lanterns: Hanging[] = [];
  private readonly random: () => number;
  constructor(seed: number) {
    this.random = rng(seed);
  }

  /** One wall, drawn by the shader: posts, beams, lattice windows and lit rooms. */
  private wall(put: Put, w: number, y0: number, floors: number, seed: number, shop: number, n: V3): void {
    const bays = Math.max(1, Math.round(w / BAY));
    this.set.walls.quad(put(0, y0, 0), put(w, y0, 0), put(w, y0 + floors * FLOOR, 0), put(0, y0 + floors * FLOOR, 0), [[0, 0], [bays, 0], [bays, floors], [0, floors]], [seed, shop, w / bays, floors], n);
  }

  /** A narrow tiled roof along a wall between two floors, with a line of lamps under its edge. */
  private skirt(put: Put, a: number, b: number, y: number, deep: number, detail: boolean): void {
    const { tiles, rest } = this.set;
    const drop = deep * 0.5;
    const n = detail ? Math.max(2, Math.round((b - a) / 2.2)) : 1;
    // the edge curls up towards the ends
    const lift = (s: number): number => 0.42 * Math.max(0, 1 - Math.min(s - a, b - s) / 1.7) ** 2;
    for (let i = 0; i < n; i++) {
      const [s0, s1] = [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n];
      tiles.quad(put(s0, y - drop + lift(s0), deep), put(s1, y - drop + lift(s1), deep), put(s1, y, 0), put(s0, y, 0), [[s0, 0], [s1, 0], [s1, deep * 1.12], [s0, deep * 1.12]], [1, 0, 0, 0]);
      rest.quad(put(s0, y - drop - 0.1 + lift(s0), deep - 0.03), put(s1, y - drop - 0.1 + lift(s1), deep - 0.03), put(s1, y - drop + lift(s1), deep), put(s0, y - drop + lift(s0), deep), [[0, 0], [1, 0], [1, 1], [0, 1]], this.lamp());
    }
  }
  private lamp(): readonly [number, number, number, number] {
    const k = 0.75 + this.random() * 0.35;
    return [1 * k, 0.4 * k, 0.06 * k, 24];
  }

  /** A balcony: floor, posts, rails and thin bars. */
  private balcony(put: Put, a: number, b: number, y: number, deep: number, fine: boolean): void {
    const { rest } = this.set;
    const beam = (s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, p: Paint): void => {
      const [A, B] = [put(s0, y0, o0), put(s1, y1, o1)];
      rest.box(p, Math.min(A[0], B[0]), y0, Math.min(A[2], B[2]), Math.max(A[0], B[0]), y1, Math.max(A[2], B[2]));
    };
    beam(a, b, y - 0.22, y, 0, deep, TIMBER);
    beam(a, b, y + 0.98, y + 1.07, deep - 0.1, deep - 0.01, RAIL);
    beam(a, b, y + 0.14, y + 0.2, deep - 0.08, deep - 0.03, RAIL);
    const bars = Math.round((b - a) / (fine ? 0.24 : 0.5));
    for (let i = 0; i <= bars; i++) {
      const s = a + ((b - a) * i) / bars;
      const w = fine ? 0.025 : 0.05;
      rest.quad(put(s - w, y + 0.2, deep - 0.055), put(s + w, y + 0.2, deep - 0.055), put(s + w, y + 0.98, deep - 0.055), put(s - w, y + 0.98, deep - 0.055), [[0, 0], [1, 0], [1, 1], [0, 1]], [0.09, 0.03, 0.014, 0]);
    }
    const posts = Math.max(1, Math.round((b - a) / BAY));
    for (let i = 0; i <= posts; i++) {
      const s = a + ((b - a) * i) / posts;
      beam(s - 0.08, s + 0.08, y, y + FLOOR - 0.5, deep - 0.18, deep - 0.02, TIMBER);
    }
  }

  /**
   * The big roof: tiles over a curved timber frame, ends cut slanting, corners swept up. `ridge` runs
   * along the longer side; the gable triangle under it shows plaster and beams.
   */
  roof(x0: number, x1: number, z0: number, z1: number, y: number, rise: number, over = 1.5): void {
    const { tiles, rest } = this.set;
    const long = x1 - x0 >= z1 - z0;
    const L = (long ? x1 - x0 : z1 - z0) / 2 + over;
    const W = (long ? z1 - z0 : x1 - x0) / 2 + over;
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    const at = (u: number, h: number, v: number): V3 => (long ? [cx + u, y + h, cz + v] : [cx + v, y + h, cz + u]);
    // profile from the edge to the ridge: flat at the edge, steep at the top
    const prof = [0, 0.3, 0.62, 1].map((k) => ({ v: 1 - k, h: rise * (0.62 * k + 0.38 * k * k) - 0.15 }));
    const hip = 0.36; // the slanted end reaches this far up
    const cut = Math.min(W * 0.72, L * 0.45);
    const curl = (k: number): number => 0.75 * Math.max(0, k) ** 3;
    const nu = 8;
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < nu; i++) {
          const [p, q] = [prof[j]!, prof[j + 1]!];
          const len = (k: number): number => L - cut * Math.min(1, k / hip) * 1;
          const pt = (i2: number, r: { v: number; h: number }): V3 => {
            const e = (i2 / nu) * 2 - 1;
            const l = len((1 - r.v) * 1.0);
            return at(e * l, r.h + (r.v === 1 ? curl(Math.abs(e)) : 0), side * W * r.v);
          };
          const s0 = (i / nu) * 2 * L, s1 = ((i + 1) / nu) * 2 * L;
          const [v0, v1] = [(1 - p.v) * W * 1.15, (1 - q.v) * W * 1.15];
          tiles.quad(pt(i, p), pt(i + 1, p), pt(i + 1, q), pt(i, q), [[s0, v0], [s1, v0], [s1, v1], [s0, v1]], [0, 0, 0, 0], long ? [0, 1, side * 0.3] : [side * 0.3, 1, 0]);
          if (j === 0) this.edge(pt(i, p), pt(i + 1, p));
        }
    const top = prof.find((p) => 1 - p.v >= hip - 0.07)!;
    for (const end of [-1, 1]) {
      const a = 6;
      for (let i = 0; i < a; i++) {
        const low = (k: number): V3 => at(end * L, prof[0]!.h + curl(Math.abs(k * 2 - 1)), (k * 2 - 1) * W);
        const high = (k: number): V3 => at(end * (L - cut * Math.min(1, (1 - top.v) / hip)), top.h, (k * 2 - 1) * W * top.v);
        tiles.quad(low(i / a), low((i + 1) / a), high((i + 1) / a), high(i / a), [[(i / a) * 2 * W, 0], [((i + 1) / a) * 2 * W, 0], [((i + 1) / a) * 2 * W, cut * 1.1], [(i / a) * 2 * W, cut * 1.1]], [0, 0, 0, 0], long ? [end * 0.3, 1, 0] : [0, 1, end * 0.3]);
        this.edge(low(i / a), low((i + 1) / a));
      }
      // the gable above it
      const g = end * (L - cut - 0.25);
      const base: V3 = at(g, top.h, -W * top.v), base2: V3 = at(g, top.h, W * top.v), peak: V3 = at(g, prof[3]!.h - 0.15, 0);
      rest.quad(base, base2, peak, peak, [[0, 0], [1, 0], [0.5, 1], [0.5, 1]], [0.32, 0.27, 0.2, 1], long ? [end, 0, 0] : [0, 0, end]);
      rest.bar(TIMBER, at(g + end * 0.08, top.h + 0.1, -W * top.v), at(g + end * 0.08, prof[3]!.h - 0.1, 0), 0.2, 0.3);
      rest.bar(TIMBER, at(g + end * 0.08, top.h + 0.1, W * top.v), at(g + end * 0.08, prof[3]!.h - 0.1, 0), 0.2, 0.3);
      rest.bar(STRIP, at(g + end * 0.14, top.h + 0.05, -W * top.v), at(g + end * 0.14, prof[3]!.h - 0.02, 0), 0.06);
      rest.bar(STRIP, at(g + end * 0.14, top.h + 0.05, W * top.v), at(g + end * 0.14, prof[3]!.h - 0.02, 0), 0.06);
    }
    const r = L - cut;
    rest.bar({ color: 0x34302c }, at(-r, prof[3]!.h + 0.1, 0), at(r, prof[3]!.h + 0.1, 0), 0.34, 0.42);
    // the boards under the overhang
    rest.quad(at(-L, -0.18, -W), at(L, -0.18, -W), at(L, -0.18, W), at(-L, -0.18, W), [[0, 0], [1, 0], [1, 1], [0, 1]], [0.2, 0.09, 0.04, 7], [0, -1, 0]);
  }
  private edge(a: V3, b: V3): void {
    const d = (p: V3): V3 => [p[0], p[1] - 0.13, p[2]];
    this.set.rest.quad(d(a), d(b), b, a, [[0, 0], [1, 0], [1, 1], [0, 1]], this.lamp());
  }

  /** Lanterns one above the other, or in a row along an eave. */
  private hang(put: Put, s: number, y: number, o: number, n: number, size = 0.34): void {
    for (let i = 0; i < n; i++) {
      const p = put(s, y - i * size * 2.7, o);
      this.lanterns.push({ x: p[0], y: p[1], z: p[2], size });
    }
  }

  house(o: House, near: boolean): void {
    const { random } = this;
    const { walls, rest } = this.set;
    const y0 = o.from * FLOOR;
    const w = o.x1 - o.x0;
    const d = o.front - o.back;
    if (o.roof === 'tiers') return this.tower(o);
    const top = y0 + o.floors * FLOOR;
    const stone = o.stone ?? 0;
    const front: Put = (s, y, k) => [o.x0 + s, y, o.front + k];
    const left: Put = (s, y, k) => [o.x0 - k, y, o.back + s];
    const right: Put = (s, y, k) => [o.x1 + k, y, o.back + s];
    const shop = y0 === 0 ? 1 : 0;
    this.wall(front, w, y0, o.floors, o.seed, stone > 3 ? 0 : shop, [0, 0, 1]);
    this.wall(left, d, y0, o.floors, o.seed + 0.3, shop, [-1, 0, 0]);
    this.wall(right, d, y0, o.floors, o.seed + 0.6, shop, [1, 0, 0]);
    // floor by floor: a small roof, a balcony, or nothing, never the same as next door
    for (let f = 1; f < o.floors; f++) {
      const y = y0 + f * FLOOR;
      const kind = random();
      if (f === 1 && shop) this.skirt(front, -0.2, w + 0.2, y + 0.1, 1.5, true);
      else if (kind < 0.52) {
        const a = random() < 0.4 ? w * 0.25 * random() : -0.1;
        const b = random() < 0.4 ? w * (0.7 + 0.3 * random()) : w + 0.1;
        this.skirt(front, a, b, y + 0.05, 1.05, near);
      } else if (kind < 0.86) {
        const a = Math.floor(random() * 2) * BAY;
        const b = w - Math.floor(random() * 2) * BAY;
        if (b - a > 5) this.balcony(front, a, b, y, 1.25, near);
      }
      if (random() < 0.7) this.skirt(left, 0, d, y + 0.05, 0.9, false);
      if (random() < 0.7) this.skirt(right, 0, d, y + 0.05, 0.9, false);
    }
    // posts that stand proud of the wall
    const bays = Math.max(1, Math.round(w / BAY));
    for (let i = 0; i <= bays; i++) rest.box(TIMBER, o.x0 + (i * w) / bays - 0.13, y0, o.front, o.x0 + (i * w) / bays + 0.13, top, o.front + 0.16, 'kb');
    // a gabled bay on brackets
    if (o.roof === 'gable' && o.floors >= 5 && w > 12) {
      const a = o.x0 + BAY * (1 + Math.floor(random() * (bays - 3)));
      const f = 2 + Math.floor(random() * (o.floors - 3));
      const by = y0 + f * FLOOR;
      const bw = BAY * 1.7;
      const bay: Put = (s, y, k) => [a + s, y, o.front + 1.6 + k];
      this.wall(bay, bw, by, 1, o.seed + 0.77, 0, [0, 0, 1]);
      rest.box(TIMBER, a, by - 0.2, o.front, a + bw, by, o.front + 1.6);
      walls.quad([a, by, o.front], [a, by, o.front + 1.6], [a, by + FLOOR, o.front + 1.6], [a, by + FLOOR, o.front], [[0, 0], [0.5, 0], [0.5, 1], [0, 1]], [o.seed + 0.1, 0, BAY, 1], [-1, 0, 0]);
      walls.quad([a + bw, by, o.front], [a + bw, by, o.front + 1.6], [a + bw, by + FLOOR, o.front + 1.6], [a + bw, by + FLOOR, o.front], [[0, 0], [0.5, 0], [0.5, 1], [0, 1]], [o.seed + 0.2, 0, BAY, 1], [1, 0, 0]);
      this.roof(a, a + bw, o.front - 2.6, o.front + 1.6, by + FLOOR, 1.7, 0.7);
      for (const s of [0.2, bw - 0.2]) this.hang(bay, s, by + FLOOR - 0.7, 0.45, 3, 0.26);
    }
    if (near) for (let i = 0; i < 2; i++) this.hang(front, w * (0.15 + 0.7 * random()), y0 + FLOOR * 1.9, 1.15, 3 + Math.floor(random() * 3));
    if (o.roof === 'gable') {
      const split = w > 17 && random() < 0.6;
      if (split) {
        const m = o.x0 + w * (0.4 + random() * 0.2);
        this.roof(o.x0, m, o.back, o.front, top, 3.4);
        this.roof(m, o.x1, o.back + 2, o.front - 1.5, top - 0.4, 2.9);
      } else this.roof(o.x0, o.x1, o.back, o.front, top, 3.6);
    } else this.deck(o, top);
  }

  /** A flat roof with a parapet and a row of lamps, used as a terrace or a street. */
  private deck(o: House, top: number): void {
    const { rest } = this.set;
    const own = top === TERRACE.y && o.x0 === TERRACE.x0; // the terrace you stand on has its own floor
    if (!own) rest.box(top >= TOP_STREET ? STONE : PLASTER, o.x0, top - 0.3, o.back - (top >= TOP_STREET ? 14 : 0), o.x1, top, o.front, 'b');
    if (own) return;
    rest.box(RAIL, o.x0, top + 0.95, o.front - 0.14, o.x1, top + 1.07, o.front);
    for (let x = o.x0; x < o.x1; x += 1.1) {
      rest.box(RAIL, x, top, o.front - 0.12, x + 0.12, top + 0.95, o.front - 0.02, 'b');
      if (Math.round((x - o.x0) / 1.1) % 3 === 0) rest.box(STRIP, x, top + 1.07, o.front - 0.13, x + 0.12, top + 1.4, o.front - 0.01, 'b');
    }
    rest.box(STRIP, o.x0, top - 0.32, o.front, o.x1, top - 0.24, o.front + 0.06);
  }

  /** The stacked house: floors that step back, a skirt roof round every one of them, and a sign tower on top. */
  private tower(o: House): void {
    let [x0, x1, z0, z1] = [o.x0, o.x1, o.back, o.front];
    let y = o.from * FLOOR;
    for (let f = 0; f < o.floors; f++) {
      const put: Put = (s, h, k) => [x0 + s, h, z1 + k];
      const [X0, X1, Z0] = [x0, x1, z0];
      const l: Put = (s, h, k) => [X0 - k, h, Z0 + s];
      const r: Put = (s, h, k) => [X1 + k, h, Z0 + s];
      const w = x1 - x0, d = z1 - z0;
      this.wall(put, w, y, 1, o.seed + f, 0, [0, 0, 1]);
      this.wall(l, d, y, 1, o.seed + f + 0.3, 0, [-1, 0, 0]);
      this.wall(r, d, y, 1, o.seed + f + 0.6, 0, [1, 0, 0]);
      y += FLOOR;
      if (f % 2 === 1 || f > 9) {
        this.skirt(put, -0.9, w + 0.9, y + 0.05, 1.6, true);
        this.skirt(l, -0.4, d + 0.9, y + 0.05, 1.6, true);
        this.skirt(r, -0.4, d + 0.9, y + 0.05, 1.6, true);
      } else this.balcony(put, 0, w, y - FLOOR, 1.2, false);
      if (f % 3 === 1) {
        this.hang(put, 0.4, y - 0.8, 1.3, 4, 0.4);
        this.hang(put, w - 0.4, y - 0.8, 1.3, 4, 0.4);
      }
      if (f > 3 && f % 2 === 0) {
        x0 += 1.1; x1 -= 1.1; z1 -= 0.9; z0 += 0.6;
      }
    }
    this.roof(x0, x1, z0, z1, y, 4, 1.8);
    // the slim tower for the tall sign
    this.set.rest.box(TIMBER, x0 - 1.4, y - 18, z1 - 0.5, x0 + 2.2, y + 7, z1 + 2.6);
    this.roof(x0 - 1.4, x0 + 2.2, z1 - 0.5, z1 + 2.6, y + 7, 2.4, 1.1);
  }

  /** The stone gate with the round arch below the terraces, on the downstream side. */
  gate(): void {
    const { rest } = this.set;
    const [x0, x1, z] = [-73.6, -60.4, -0.9];
    const r = 3.7, cx = (x0 + x1) / 2, spring = 3.4;
    rest.box(STONE, x0, 0, z, cx - r, FLOOR * 3, z + 1.1, 'k');
    rest.box(STONE, cx + r, 0, z, x1, FLOOR * 3, z + 1.1, 'k');
    const n = 14;
    for (let i = 0; i < n; i++) {
      const p = (k: number): readonly [number, number] => [cx + r * Math.cos((k / n) * Math.PI), spring + r * Math.sin((k / n) * Math.PI)];
      const [a, b] = [p(i), p(i + 1)];
      rest.quad([a[0], a[1], z + 1.1], [b[0], b[1], z + 1.1], [b[0], FLOOR * 3, z + 1.1], [a[0], FLOOR * 3, z + 1.1], [[a[0], a[1]], [b[0], b[1]], [b[0], 12], [a[0], 12]], [0.09, 0.083, 0.07, 0.2], [0, 0, 1]);
      rest.quad([a[0], a[1], z + 1.1], [b[0], b[1], z + 1.1], [b[0], b[1], z], [a[0], a[1], z], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.32, 0.17, 0.07, 6], [cx - a[0], spring - a[1], 0]);
    }
    rest.quad([cx - r, 0, z + 0.02], [cx + r, 0, z + 0.02], [cx + r, spring + r, z + 0.02], [cx - r, spring + r, z + 0.02], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.1, 0.045, 0.016, 5], [0, 0, 1]);
  }
}

// ------------------------------------------------------------------ shaders

/** Timber walls: posts, beams, plaster with carved lozenges, lattice windows with warm rooms behind. */
function wallMaterial(space: RiverSpace): THREE.MeshStandardNodeMaterial {
  const tag = varying(attribute('tag', 'vec4'));
  const st = uv();
  const cell = floor(st);
  const f = fract(st);
  const bay = tag.z;
  const x = f.x.mul(bay); // metres inside the bay
  const y = f.y.mul(FLOOR);
  const seed = floor(tag.x.mul(10));
  const r1 = hash(cell.x.add(cell.y.mul(57)).add(seed.mul(131)).add(7));
  const r2 = hash(cell.x.mul(3).add(cell.y.mul(91)).add(seed.mul(17)).add(1001));
  const r3 = hash(cell.y.mul(13).add(seed.mul(71)).add(501));
  const shop = step(0.5, tag.y).mul(step(cell.y, 0.5));
  const px = max(fwidth(st.x).mul(bay), 0.0001);
  const py = max(fwidth(st.y).mul(FLOOR), 0.0001);
  const bar = (d: N, half: number, aa: N): N => smoothstep(aa.add(half), float(half).sub(aa.mul(0.2)), abs(d));

  const middle = x.sub(bay.mul(0.5));
  const post = bar(min(x, bay.sub(x)), 0.13, px);
  const beams = max(bar(y.sub(FLOOR), 0.24, py), max(bar(y, 0.16, py), bar(y.sub(1.0), 0.07, py)));
  const lintel = bar(y.sub(3.35), 0.07, py);
  // most bays are windows, some are plaster with a carved lozenge
  const plaster = step(0.87, r1).mul(shop.oneMinus());
  const inWindow = smoothstep(1.0, 1.05, y).mul(smoothstep(3.35, 3.3, y)).mul(plaster.oneMinus());
  const open = shop.mul(smoothstep(0.05, 0.1, y)).mul(smoothstep(3.3, 3.2, y));
  // lattice: close bars at the sides, a wide pane in the middle
  const wide = step(abs(middle), bay.mul(0.2));
  const gx = abs(fract(x.div(0.21)).sub(0.5)).mul(0.21), gy = abs(fract(y.div(0.27)).sub(0.5)).mul(0.27);
  const fine = smoothstep(0.1, 0.03, px);
  const lattice = max(smoothstep(0.02, 0.012, gx), smoothstep(0.02, 0.012, gy)).mul(wide.oneMinus()).mul(fine).add(fine.oneMinus().mul(wide.oneMinus()).mul(0.28));
  const mullion = max(bar(abs(middle).sub(bay.mul(0.2)), 0.05, px), bar(y.sub(2.75), 0.035, py));
  const frame = max(max(post, beams), max(lintel, mullion.mul(inWindow)));
  // carved boards: lozenge, round window, upright slats, stepped squares, or just two battens and bare plaster
  const kind = floor(fract(r1.mul(83.7)).mul(6));
  const only = (k: number): N => step(abs(kind.sub(k)), 0.5);
  const v = y.sub(2.2);
  const lozenge = abs(middle).add(abs(v).mul(1.15));
  const disc = length(vec2(middle, v));
  const inDisc = step(disc, 0.86);
  const square = max(abs(middle), abs(v).mul(1.05));
  const slats = bar(abs(fract(middle.div(0.24)).sub(0.5)).mul(0.24).sub(0.085), 0.03, px).mul(step(abs(v), 0.98));
  const carve = max(
    only(0).mul(max(bar(lozenge.sub(0.95), 0.06, px), bar(lozenge.sub(0.55), 0.04, px))),
    max(
      only(1).mul(max(bar(disc.sub(0.9), 0.055, px), inDisc.mul(max(bar(abs(middle).sub(0.3), 0.025, px), bar(abs(v).sub(0.3), 0.025, px))))),
      max(only(2).mul(max(slats, bar(abs(v).sub(0.98), 0.05, py))), max(only(3).mul(bar(fract(square.div(0.34)).sub(0.5).mul(0.34), 0.03, px)).mul(step(square, 1.02)), only(4).mul(bar(abs(v).sub(0.62), 0.05, py)))),
    ),
  ).mul(plaster);

  // behind the panes: a room lit from its ceiling, people's heads as soft shadows
  const lit = step(0.2, r2);
  const depth = y.sub(1).div(2.35);
  const people = smoothstep(0.36, 0.2, length(vec2(fract(x.mul(0.8).add(r1.mul(9))).sub(0.5), y.sub(1.35).mul(0.9)))).mul(step(0.45, r1));
  const room = mix(vec3(1, 0.4, 0.09), vec3(1, 0.6, 0.26), r3.mul(r2)).mul(r2.mul(0.5).add(0.22)).mul(depth.mul(0.8).add(0.35)).mul(noise(vec2(x.mul(0.16).add(r1), y.mul(0.13).add(r2))).r.mul(1.3).add(0.3)).mul(people.mul(0.6).oneMinus()).mul(lit.mul(0.95).add(0.05));
  // open shops: shelves of jars and boxes at the back, a dark counter, somebody behind it, a lamp
  const box = vec2(x.div(0.19), y.div(0.47));
  const good = hash(floor(box.x).add(floor(box.y).mul(19)).add(cell.x.mul(311)).add(seed.mul(7)).add(60000));
  const ware = step(0.22, good).mul(smoothstep(0.5, 0.4, abs(fract(box.x).sub(0.5)))).mul(step(fract(box.y), good.mul(0.5).add(0.3))).mul(step(0.1, fract(box.y)));
  const tint = mix(mix(vec3(0.42, 0.07, 0.03), vec3(0.72, 0.36, 0.09), fract(good.mul(7))), vec3(0.16, 0.13, 0.06), step(0.8, fract(good.mul(13))));
  const wallBack = mix(vec3(0.34, 0.12, 0.03), vec3(0.42, 0.21, 0.07), r3);
  const keeper = smoothstep(0.03, -0.03, length(vec2(middle.sub(r1.sub(0.5).mul(1.6)), y.sub(1.62)).div(vec2(0.13, 0.16))).sub(1)).add(smoothstep(0.03, -0.03, max(abs(middle.sub(r1.sub(0.5).mul(1.6))).sub(0.26), abs(y.sub(1.1)).sub(0.36)))).clamp(0, 1).mul(step(0.35, r2));
  const counter = step(y, 0.98).mul(step(r3, 0.8));
  const bulb = exp(length(vec2(middle, y.sub(2.85))).mul(-3.2));
  const inside = mix(mix(mix(wallBack.mul(0.5), tint.mul(0.6), ware.mul(fine)), vec3(0.05, 0.026, 0.014), keeper), vec3(0.17, 0.06, 0.025), counter).mul(bulb.mul(3.2).add(0.34)).add(vec3(1, 0.55, 0.18).mul(pow(bulb, 3)).mul(1.8));

  const grain = noise(vec2(st.x.mul(bay).mul(0.9), st.y.mul(FLOOR).mul(0.11))).g.mul(0.7).add(0.55);
  const wood = mix(vec3(0.075, 0.028, 0.016), vec3(0.12, 0.05, 0.028), r3).mul(grain);
  const chalk = vec3(0.4, 0.35, 0.28).mul(noise(vec2(x, y).div(3.1).add(r1)).r.mul(0.6).add(0.55));
  const panel = mix(wood.mul(1.25), chalk, max(plaster, smoothstep(0.55, 0.6, r3).mul(step(y, 1)).mul(shop.oneMinus())));
  const solid = mix(mix(panel, wood, frame), wood.mul(0.8), carve);
  const glass = max(inWindow.mul(lattice.oneMinus()), open).mul(frame.oneMinus());
  const albedo = mix(solid, vec3(0.02, 0.016, 0.013), glass);

  // lamps under every eave shine down the wall; small ones at the foot of the posts shine up
  const down = exp(float(FLOOR).sub(y).mul(-1.0)).mul(0.95);
  const up = exp(y.mul(-0.9)).mul(exp(min(x, bay.sub(x)).mul(-2.6))).mul(1.15);
  const across = noise(vec2(st.x.mul(0.21).add(seed), cell.y.mul(0.31))).r.mul(1.1).add(0.35);
  // from far away thousands of small lamps add up to more than their average colour: the eye sees gold
  const far = smoothstep(45, 260, length(positionWorld.sub(cameraPosition)));
  const wash = down.add(up).mul(across).add(0.1).mul(far.mul(1.3).add(1.2));
  const m = new THREE.MeshStandardNodeMaterial();
  space.finish(m, {
    albedo, rough: mix(float(0.75), float(0.42), glass), gloss: glass.mul(0.5),
    extra: solid.mul(space.gold).mul(wash).mul(2.1).add(mix(room, inside, open).mul(glass).mul(far.mul(0.8).add(0.85))),
  });
  m.positionNode = risen(space);
  return m;
}

/** Grey tiles in rows, half round, wet, with gold light raking up from their edge. */
function tileMaterial(space: RiverSpace): THREE.MeshStandardNodeMaterial {
  const st = uv();
  const row = st.x.div(0.27);
  const px = fwidth(row);
  const near = smoothstep(0.75, 0.25, px);
  const round = abs(fract(row).sub(0.5)).mul(2); // 0 on top of a tile, 1 in the gutter
  const lap = fract(st.y.div(0.3));
  const own = hash(floor(row).add(floor(st.y.div(0.3)).mul(91)).add(4000));
  const moss = smoothstep(0.55, 0.72, noise(positionWorld.xz.div(6.1)).r);
  const shade = mix(float(0.62), round.oneMinus().mul(0.85).add(0.2), near).mul(mix(float(1), lap.mul(0.3).add(0.75), near));
  const albedo = mix(vec3(0.17, 0.16, 0.15), vec3(0.1, 0.11, 0.07), moss.mul(0.6)).mul(own.mul(0.35).add(0.8)).mul(shade);
  const patch = noise(positionWorld.xz.div(19)).r.mul(1.2).add(0.35);
  const rake = exp(st.y.max(0).mul(-0.5)).mul(0.85).add(0.5).mul(patch);
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  // from underneath you see rafters and boards, lit by the lamps along the edge
  const toEye = cameraPosition.sub(positionWorld);
  const under = step(normalWorld.mul(normalWorld.y.sign()).dot(toEye), 0);
  const rafter = smoothstep(0.3, 0.36, abs(fract(st.x.div(0.62)).sub(0.5))).mul(smoothstep(0.6, 0.2, px));
  const boards = mix(vec3(0.06, 0.021, 0.009), vec3(0.15, 0.056, 0.02), rafter).mul(noise(st.div(vec2(3, 1.4))).r.add(0.5));
  const far = smoothstep(45, 260, length(toEye));
  const gold = vec3(0.9, 0.4, 0.08).mul(shade).mul(rake).mul(far.mul(1.1).add(0.8));
  space.finish(m, { albedo: mix(albedo, boards, under), rough: float(0.42), gloss: under.oneMinus().mul(0.3), extra: mix(gold, boards.mul(space.gold).mul(exp(st.y.max(0).mul(-1.1)).mul(4.5).add(0.7)), under) });
  m.positionNode = risen(space);
  return m;
}

/** Houses on the hill rise out of the ground in one piece with everything on them. */
const risen = (space: RiverSpace): N => positionLocal.mul(vec3(1, space.grown(positionLocal), 1));

/** A round red lantern with ribs and a tassel, lit from inside. */
export function lanternGeometry(sides = 10): THREE.BufferGeometry {
  const body = [[0, -1], [0.42, -0.93], [0.86, -0.55], [1, 0], [0.86, 0.55], [0.42, 0.93], [0, 1]] as const;
  const m = new Mass();
  m.turned({ color: 0xffffff }, body, 0, 0, 0, sides);
  m.turned({ color: 0x000000, glow: 0.1 }, [[0.3, 0.9], [0.32, 1.12], [0, 1.14]], 0, 0, 0, 6);
  m.turned({ color: 0x000000, glow: 0.2 }, [[0, -1.9], [0.1, -1.85], [0.06, -1.1], [0.26, -1.08], [0.28, -0.9]], 0, 0, 0, 5);
  return m.geometry();
}
/** Red silk over a lamp. `power` is one number per copy. */
export function lanternLight(power: N): N {
  const p = varying(positionGeometry);
  const tag = varying(attribute('tag', 'vec4'));
  const body = step(0.5, tag.r);
  const v = normalize(cameraPosition.sub(positionWorld));
  const face = abs(normalize(normalWorld).dot(v));
  const ribs = abs(sin(p.z.atan(p.x).mul(8))).mul(0.25).add(0.75);
  const core = pow(face, 1.6).mul(0.85).add(0.15).mul(smoothstep(1.15, 0.2, abs(p.y)).mul(0.75).add(0.25));
  const silk = mix(vec3(0.7, 0.02, 0.008), vec3(1.25, 0.19, 0.035), pow(face, 3)).mul(core).mul(ribs);
  return mix(vec3(0.25, 0.09, 0.02), silk.mul(1.5), body).mul(power.mul(0.93).add(0.07));
}

/** All houses of Hongyadong with what hangs on them. */
export class Houses {
  readonly group = new THREE.Group();
  constructor(private readonly space: RiverSpace) {}

  async build(breathe: () => Promise<void>, low: boolean): Promise<void> {
    const j = new Joiner(77);
    for (const h of HOUSES) {
      j.house(h, !low && h.front > -10 && h.roof !== 'tiers');
      await breathe();
    }
    for (const h of UPSTREAM) j.house(h, false);
    j.gate();
    await breathe();
    const { walls, tiles, rest } = j.set;
    // walls of the stair street stand on rough stone
    for (const [a, b] of [[STAIR.x0 - 0.04, STAIR.x0 + 0.03], [STAIR.x1 - 0.03, STAIR.x1 + 0.04]] as const) rest.box(STONE, a, 0, -24.2, b, 1.0, -0.2);
    rest.box(DARK, STAIR.x0, 0, -25, STAIR.x1, TERRACE.y - 0.02, -24.6);
    const painted = this.space.painted();
    painted.positionNode = risen(this.space);
    for (const [mass, material, name] of [[walls, wallMaterial(this.space), 'walls'], [tiles, tileMaterial(this.space), 'tiles'], [rest, painted, 'joinery']] as const) {
      const mesh = new THREE.Mesh(mass.geometry(), material);
      mesh.name = name;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      await breathe();
    }
    this.group.add(this.lanterns(j.lanterns));
  }

  private lanterns(all: readonly Hanging[]): THREE.InstancedMesh {
    const m = new THREE.MeshBasicNodeMaterial();
    m.colorNode = Fn(() => lanternLight(hash(instanceIndex.add(9)).mul(0.35).add(0.65)))();
    const mesh = new THREE.InstancedMesh(lanternGeometry(8), m, all.length);
    const t = new THREE.Matrix4();
    all.forEach((l, i) => mesh.setMatrixAt(i, t.makeScale(l.size, l.size * 0.86, l.size).setPosition(l.x, l.y, l.z)));
    mesh.frustumCulled = false;
    mesh.name = 'house lanterns';
    return mesh;
  }
}
