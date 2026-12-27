import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import type { Vapour } from './air';
import type { Art } from './art';
import type { Batch, Paint } from './batch';
import { BURNER, HOZOMON, LANTERN_WALL, type Row, ROWS, STREET } from './plan';
import type { Prints, Spot } from './prints';
import { bareTree, greenery } from './temple';

const COPPER: Paint = { c: 0x3f6d5a, rough: 0.7, snow: 0.2 };
const RED: Paint = { c: 0xa02a18, rough: 0.5 };
const WOOD: Paint = { c: 0x5a3a22, rough: 0.75 };
const DARK: Paint = { c: 0x241712, rough: 0.8 };
const CREAM: Paint = { c: 0xd9cdb4, rough: 0.85 };
const BULB: Paint = { c: 0xffffff, glow: 0xffdca8, power: 5 };
const FRONT = STREET.front;
/** Heights of a shop front. */
const EAVE = 3.42;

/** What can be touched in the street. */
export interface Touchables {
  /** hanging lanterns: x, y, z and radius */
  lanterns: THREE.Vector4[];
  chimes: THREE.Vector3[];
}

/**
 * One building of small shops: goods up to the edge of the street, a white lit band of signs, a green
 * copper roof with a big box sign on it.
 */
async function row(b: Batch, p: Prints, art: Art, r: Row, index: number, t: Touchables, breathe: () => Promise<void>): Promise<void> {
  const random = rng(400 + index);
  const long = r.from - r.to;
  const n = Math.round(long / 3.1);
  const bay = long / n;
  const s = r.side;
  const turn = s < 0 ? Math.PI / 2 : -Math.PI / 2; // signs face the street
  const mid = (r.from + r.to) / 2;
  const x = (inward: number): number => s * (FRONT + inward);
  // back and end walls, floor, ceiling
  b.box(CREAM, 0.14, EAVE, long, x(4.86), 0, mid);
  for (const z of [r.from - 0.07, r.to + 0.07]) {
    b.box(CREAM, 4.6, EAVE, 0.14, x(2.6), 0, z);
    b.box({ c: 0x6f2a1c, rough: 0.8 }, 4.62, 0.9, 0.16, x(2.6), 0, z);
  }
  b.box({ c: 0x8c7a62, rough: 0.8 }, 4.8, 0.12, long, x(2.5), EAVE - 0.35, mid);
  // the lit band all along the eaves with its coloured edge
  b.box({ c: 0xd8d4c8, rough: 0.6 }, 0.3, 0.92, long, x(-0.02), 2.52, mid);
  p.sign(art.stripe, long, 0.09, x(-0.18), 2.5, mid, turn, 0.55);
  p.sign(art.stripe, long, 0.09, x(-0.18), 3.42, mid, turn, 0.55);
  // roof: two slopes, seams, a ridge and gables
  const [out, back, ridge] = [x(-0.55), x(5.3), x(2.4)];
  const top = 5.05;
  for (const [ex, dir] of [[out, 1], [back, -1]] as const) {
    b.paint(COPPER);
    const [z0, z1] = [r.from + 0.35, r.to - 0.35];
    const cols: [number, number, number][][] = [];
    for (let i = 0; i <= 4; i++) {
      const v = i / 4;
      cols.push([[ex + (ridge - ex) * v, EAVE + 0.05 + (top - EAVE) * (0.72 * v + 0.28 * v * v), z0], [ex + (ridge - ex) * v, EAVE + 0.05 + (top - EAVE) * (0.72 * v + 0.28 * v * v), z1]]);
    }
    b.skin(COPPER, cols, s * dir > 0);
    for (let z = z0 - 0.2; z > z1; z -= 0.46) for (let i = 0; i < 2; i++) {
      const [q, w] = [cols[i * 2]![0]!, cols[i * 2 + 2]![0]!];
      b.bar(COPPER, [q[0], q[1] + 0.03, z], [w[0], w[1] + 0.03, z], 0.05, 0.06);
    }
    b.box(COPPER, 0.1, 0.16, long + 0.7, ex, EAVE - 0.08, mid);
  }
  b.box(COPPER, 0.34, 0.34, long + 0.5, ridge, top - 0.05, mid);
  for (const [z, d] of [[r.from + 0.2, 1], [r.to - 0.2, -1]] as const) {
    b.paint(RED);
    const [a, c, e]: [number, number, number][] = [[Math.min(out, back), EAVE, z], [Math.max(out, back), EAVE, z], [ridge, top, z]];
    if (d > 0) b.tri(a!, c!, e!);
    else b.tri(c!, a!, e!);
    b.box(COPPER, 0.5, 0.75, 0.3, ridge, top, z);
    for (const q of [out, back]) b.bar({ c: 0xd2ab4e, rough: 0.5 }, [q, EAVE + 0.02, z + d * 0.06], [ridge, top + 0.02, z + d * 0.06], 0.08, 0.2);
    // the gable end glows with the street's name
    p.sign(s < 0 ? art.nakaL : art.nakaR, 1.7, 0.76, x(1.6), 2.95, z + d * (d > 0 ? -0.12 : 0.12) + d * 0.2, d > 0 ? 0 : Math.PI, 0.9);
  }
  // the end wall towards you: papers for the new year, crates and a bench
  for (const [i, inward] of [0.9, 1.75, 3.6].entries()) p.sign([art.post[index % 4]!, art.spring, art.post[(index + 2) % 4]!][i]!, 0.52, i === 1 ? 1.5 : 1.15, x(inward), 1.72, r.from + 0.03, 0, 0.16);
  for (let i = 0; i < 5; i++) b.box({ c: [0xa9855a, 0x8a6a45, 0x9b8f7a][i % 3]!, rough: 0.9 }, 0.55 + (i % 2) * 0.12, 0.36, 0.5, x(2.7 + (i % 3) * 0.68), i > 2 ? 0.36 : 0, r.from + 0.34);
  for (let i = 0; i < n; i++) {
    await breathe();
    const z = r.from - (i + 0.5) * bay;
    const kind = Math.floor(random() * 4);
    const closed = random() < 0.12;
    for (const e of [-1, 1]) b.box(RED, 0.13, 2.55, 0.13, x(0.1), 0, z + (e * bay) / 2);
    p.sign(art.shops[(index * 5 + i * 7) % art.shops.length]!, bay - 0.62, 0.74, x(-0.18), 2.98, z + s * 0.24, turn, 1.35);
    p.sign(art.corner, 0.5, 0.5, x(-0.185), 2.98, z - s * (bay / 2 - 0.3), turn, 1.1);
    if (i) b.box(DARK, 4.5, 2.5, 0.08, x(2.5), 0, z + bay / 2);
    if (closed) {
      p.sign(art.shutter[i % 2]!, bay - 0.2, 2.4, x(0.12), 1.28, z, turn, 0.03);
      continue;
    }
    // shelves of goods on the back wall and both sides, then a stepped counter out to the street
    p.sign(art.goods[kind]!, bay - 0.1, 2.1, x(2.6), 1.45, z, turn, 0.55);
    for (const e of [-1, 1]) p.sign(art.goods[(kind + 1) % 4]!, 2.4, 1.9, x(1.35), 1.35, z + e * (bay / 2 - 0.06), e > 0 ? Math.PI : 0, 0.42);
    b.box(WOOD, 0.9, 0.62, bay - 0.24, x(0.5), 0, z);
    b.box(WOOD, 0.6, 0.98, bay - 0.24, x(1.15), 0, z);
    goods(b, random, x, z, bay, kind);
    // bulbs under the eaves, and a cloth above the counter
    for (let k = 0; k < 3; k++) {
      const q = z + (k - 1) * bay * 0.3;
      b.lathe(BULB, [[0, -0.05], [0.045, 0], [0.03, 0.06], [0.012, 0.09]], x(0.36), 2.3, q, 7);
      b.box(DARK, 0.012, 0.14, 0.012, x(0.36), 2.38, q);
    }
    if (random() < 0.62) p.sign(art.noren[(i + index) % 3]!, bay * 0.8, 0.42, x(-0.02), 2.27, z, turn, 0.3, 0, 0.35);
    // red lanterns under the band
    for (const e of [-0.42, 0.42]) {
      if (random() < 0.25) continue;
      const at = new THREE.Vector3(x(-0.42), 2.16, z + e * bay);
      p.lantern(art.red, 0.145, 0.36, at.x, at.y, at.z, turn, 1.5, { ribs: 5, sides: 12 });
      t.lanterns.push(new THREE.Vector4(at.x, at.y, at.z, 0.2));
    }
    // New Year branches: thin twigs with small rice balls, pink and white
    if (i % 2 === 0) branches(b, random, x(-0.3), 3.55, z + bay / 2, s);
    if (i % 3 === 1) {
      // glass bells on a string, each with a paper strip
      const at = new THREE.Vector3(x(-0.3), 2.24, z);
      t.chimes.push(at);
      b.lathe({ c: 0x8ab4c4, rough: 0.12, glow: 0x4a8296, power: 0.3 }, [[0.05, 0], [0.066, 0.03], [0.06, 0.075], [0.02, 0.1]], at.x, at.y, at.z, 10);
      p.sign(art.post[i % 4]!, 0.07, 0.24, at.x, at.y - 0.22, at.z, turn, 0.4, 0, 1);
    }
  }
  // box signs with a lamp between, standing on the edge of the roof
  const signs = Math.max(2, Math.round(long / 11));
  for (let i = 0; i < signs; i++) {
    const z = r.from - ((i + 0.5) / signs) * long;
    b.box(RED, 0.5, 0.86, 1.9, x(0.12), EAVE + 0.36, z);
    b.box({ ...COPPER, snow: 0.8 }, 0.72, 0.1, 2.1, x(0.12), EAVE + 1.22, z);
    p.sign(s < 0 ? art.nakaL : art.nakaR, 1.72, 0.7, x(-0.14), EAVE + 0.8, z, turn, 1.35);
    for (const e of [-1.35, 1.35]) {
      b.post(DARK, 0.03, 0.5, x(0), EAVE + 0.25, z + e, 6);
      b.paint({ c: 0xffffff, glow: 0xfff0d8, power: 1.9 }).add(new THREE.SphereGeometry(0.15, 12, 8), x(0), EAVE + 0.86, z + e);
    }
  }
}

/** Things for sale on the two steps of the counter: boxes, dolls, fans, pinwheels, sweets in trays. */
function goods(b: Batch, random: () => number, x: (i: number) => number, z: number, bay: number, kind: number): void {
  const colours = [0xc9301f, 0xe9dcc0, 0xd9a438, 0x2f5f8c, 0xf2ece0, 0x4a7d4a, 0x7c2a55, 0xe0703a];
  const wide = bay - 0.4;
  for (const [inward, y, count] of [[0.3, 0.62, 13], [0.68, 0.62, 13], [1.1, 0.98, 14]] as const) for (let i = 0; i < count; i++) {
    const q = z + ((i + 0.5) / count - 0.5) * wide;
    const c = colours[Math.floor(random() * 8)]!;
    const pick = (kind + (inward > 1 ? 1 : 0)) % 4;
    if (pick === 2) {
      // round red dolls that always stand up again
      const k = 0.07 + random() * 0.05;
      b.lathe({ c: 0xbf2417, rough: 0.35 }, [[0, 0], [k * 0.8, 0.01], [k, k * 0.8], [k * 0.85, k * 1.5], [k * 0.4, k * 2], [0, k * 2.05]], x(inward), y, q, 9);
      b.box({ c: 0xf0dfc4, rough: 0.6 }, 0.012, k * 0.7, k * 0.9, x(inward - k * 0.93), y + k * 0.85, q);
    } else if (pick === 1) b.box({ c, rough: 0.5 }, 0.16 + random() * 0.1, 0.05 + random() * 0.2, wide / count - 0.02, x(inward), y, q);
    else if (pick === 3) {
      b.post({ c: 0x9d7a45 }, 0.004, 0.34, x(inward), y, q, 4);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * 6.283 + random();
        b.paint({ c: colours[(k + i) % 8]!, rough: 0.6 });
        const [cx, cy] = [x(inward - 0.01), y + 0.34];
        b.tri([cx, cy, q], [cx, cy + Math.sin(a) * 0.09, q + Math.cos(a) * 0.09], [cx - 0.02, cy + Math.sin(a + 0.7) * 0.07, q + Math.cos(a + 0.7) * 0.07]);
        b.tri([cx, cy, q], [cx - 0.02, cy + Math.sin(a + 0.7) * 0.07, q + Math.cos(a + 0.7) * 0.07], [cx, cy + Math.sin(a) * 0.09, q + Math.cos(a) * 0.09]);
      }
    } else {
      b.box({ c: 0xd8c9a4, rough: 0.7 }, 0.3, 0.045, wide / count - 0.015, x(inward), y, q);
      for (let k = 0; k < 3; k++) b.box({ c, rough: 0.55 }, 0.07, 0.045, wide / count - 0.05, x(inward - 0.1 + k * 0.1), y + 0.045, q);
    }
  }
}
function branches(b: Batch, random: () => number, x: number, y: number, z: number, s: number): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 4 - 0.5) * 2;
    let q: [number, number, number] = [x, y, z];
    const [dx, dz] = [-s * (0.26 + random() * 0.1), a * 0.2];
    let dy = 0.17;
    for (let k = 0; k < 4; k++) {
      const e: [number, number, number] = [q[0] + dx, q[1] + dy, q[2] + dz];
      b.bar({ c: 0x5a4030, rough: 0.9 }, q, e, 0.014);
      for (let j = 0; j < 3; j++) {
        const u = random();
        b.lathe({ c: random() < 0.55 ? 0xe58a9c : 0xf6efe6, rough: 0.6, glow: 0x5a3030, power: 0.35 }, [[0, 0], [0.036, 0.034], [0, 0.068]], q[0] + dx * u, q[1] + dy * u - 0.05, q[2] + dz * u, 6);
      }
      dy -= 0.12;
      q = e;
    }
  }
}

/** Rows of paper lanterns on a frame, as people give them to the temple. */
async function rack(p: Prints, b: Batch, spots: readonly Spot[], x: number, z0: number, z1: number, turn: number, rows: number, y: number, t: Touchables, breathe: () => Promise<void>, lit = 0.95): Promise<void> {
  const n = Math.floor(Math.abs(z1 - z0) / 0.62);
  const across = Math.abs(Math.sin(turn)) < 0.5; // runs along x instead of z
  const step = (z1 - z0) / n;
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < n; i++) {
      if (i % 4 === 0) await breathe();
      const at = z0 + (i + 0.5) * step;
      const [px, pz] = across ? [at, x] : [x, at];
      const py = y + r * 0.86;
      p.lantern(spots[(i * 5 + r * 2) % spots.length]!, 0.225, 0.62, px, py, pz, turn, lit * (0.85 + ((i * 37 + r * 11) % 10) * 0.03), { ribs: 6, sides: 12, swing: 0.7 });
      t.lanterns.push(new THREE.Vector4(px, py, pz, 0.28));
    }
    const [a, c]: [number, number, number][] = across ? [[z0, y + r * 0.86 + 0.42, x], [z1, y + r * 0.86 + 0.42, x]] : [[x, y + r * 0.86 + 0.42, z0], [x, y + r * 0.86 + 0.42, z1]];
    b.bar({ c: 0x6b4a2c, rough: 0.8 }, a!, c!, 0.06);
  }
  for (let i = 0; i <= 6; i++) {
    const at = z0 + ((z1 - z0) * i) / 6;
    b.box({ c: 0x6b4a2c, rough: 0.8 }, 0.09, y + rows * 0.86, 0.09, across ? at : x - Math.sign(x) * -0.12, 0, across ? x - 0.12 : at);
  }
}

/** Fair stalls: a striped cloth roof on pipes, a hot plate or a pot, a lamp, a sign as wide as the stall. */
export const FAIR = [
  [-13.6, 9.6, 1], [13.4, 9.6, 5],
  [-14.5, -232, 0], [-14.5, -236.6, 1], [-14.5, -241.2, 2], [-14.5, -245.8, 3], [-14.5, -250.4, 4], [-14.5, -255, 5],
  [15.6, -231.6, 3], [15.6, -236.2, 0], [15.6, -250.4, 1], [-15.5, -186, 1], [-15.5, -190.6, 0], [-15.5, -195.2, 4], [15.5, -186, 2], [15.5, -190.6, 5], [15.5, -195.2, 3],
] as const;
async function fair(b: Batch, p: Prints, art: Art, steam: Vapour[], t: Touchables, breathe: () => Promise<void>): Promise<void> {
  for (const [x, z, k] of FAIR) {
    await breathe();
    const s = Math.sign(x);
    const turn = s < 0 ? Math.PI / 2 : -Math.PI / 2;
    const at = (inward: number): number => x + s * inward;
    const pipe: Paint = { c: 0x9aa0a4, rough: 0.35 };
    for (const a of [0, 2.6]) for (const e of [-2, 2]) b.box(pipe, 0.05, a ? 2.3 : 2.62, 0.05, at(a), 0, z + e);
    const colour = [0xb52a1c, 0x2b5b8c, 0xd29b24, 0x2f7a55][k % 4]!;
    b.paint({ c: colour, rough: 0.8, glow: colour, power: 0.16, snow: 0.25 });
    const [f, r]: [number, number] = [at(-0.7), at(2.8)];
    const top: [number, number, number][] = [[f, 2.62, z - 2.15], [f, 2.62, z + 2.15], [r, 2.36, z + 2.15], [r, 2.36, z - 2.15]];
    if (s < 0) b.quad(top[0]!, top[3]!, top[2]!, top[1]!).quad(top[0]!, top[1]!, top[2]!, top[3]!);
    else b.quad(top[0]!, top[1]!, top[2]!, top[3]!).quad(top[0]!, top[3]!, top[2]!, top[1]!);
    p.sign(art.food[k]!, 4.3, 0.92, at(-0.72), 2.2, z, turn, 0.85, 0, 0.12);
    p.sign(art.cloth[k % 4]!, 3.9, 0.86, at(-0.02), 0.46, z, turn, 0.12);
    b.box(WOOD, 1.0, 0.9, 3.9, at(0.5), 0, z);
    b.box({ c: 0x2a2a2c, rough: 0.35 }, 0.7, 0.07, 1.8, at(0.5), 0.9, z - 0.6);
    await breathe();
    const random = rng(Math.round(z * 10 + x));
    for (let i = 0; i < 26; i++) b.lathe({ c: [0xb87432, 0xc23a22, 0xd9a24a][i % 3]!, rough: 0.5 }, [[0, 0], [0.045, 0.03], [0, 0.07]], at(0.25 + random() * 0.5), 0.97, z - 1.4 + random() * 1.6, 6);
    for (let i = 0; i < 8; i++) b.box({ c: [0xf1ead8, 0xc9301f, 0xe2b04a][i % 3]!, rough: 0.6 }, 0.18, 0.1 + random() * 0.16, 0.18, at(0.3 + random() * 0.4), 0.9, z + 0.7 + random() * 1.1);
    p.sign(art.goods[k % 4]!, 3.9, 1.3, at(2.55), 1.3, z, turn, 0.22);
    for (const e of [-1.1, 0.2, 1.3]) b.lathe(BULB, [[0, -0.05], [0.05, 0], [0.03, 0.07], [0.012, 0.1]], at(0.35), 2.15, z + e, 7);
    for (const e of [-1.9, 1.9]) {
      p.lantern(art.red, 0.17, 0.42, at(-0.75), 1.62, z + e, turn, 1.4, { ribs: 5, sides: 12 });
      t.lanterns.push(new THREE.Vector4(at(-0.75), 1.62, z + e, 0.22));
    }
    if (k !== 3) steam.push({ x: at(0.5), y: 1.0, z: z - 0.6, kind: 1 });
  }
}

/** Fortune papers tied to wires, and wooden wish tablets on their frames. */
function wishes(b: Batch, p: Prints, art: Art, x: number, z: number, turn: number, tablets: boolean): void {
  const random = rng(Math.round(x * 7 + z));
  b.place(x, 0, z, turn, () => {
    for (const s of [-1.6, 1.6]) b.box(RED, 0.1, 2, 0.1, s, 0, 0);
    b.quad([-1.9, 2.0, 0.45], [1.9, 2.0, 0.45], [1.9, 2.32, 0], [-1.9, 2.32, 0]);
    b.quad([1.9, 2.0, -0.45], [-1.9, 2.0, -0.45], [-1.9, 2.32, 0], [1.9, 2.32, 0]);
    for (let r = 0; r < 5; r++) {
      const y = 0.55 + r * 0.29;
      b.bar(DARK, [-1.6, y + 0.12, 0], [1.6, y + 0.12, 0], 0.02);
      if (!tablets) for (let i = 0; i < 46; i++) if (random() < 0.86) b.box({ c: 0xf0ece2, rough: 0.9 }, 0.024, 0.13 + random() * 0.07, 0.05, -1.5 + i * 0.066, y - 0.05 + random() * 0.03, (random() - 0.5) * 0.05);
    }
  });
  if (!tablets) return;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  for (let r = 0; r < 5; r++) for (let i = 0; i < 17; i++) for (const f of [1, -1]) {
    if (random() < 0.12) continue;
    const [u, v] = [-1.5 + i * 0.187, f * (0.05 + random() * 0.03)];
    p.sign(art.ema, 0.17, 0.125, x + u * c + v * s, 0.6 + r * 0.29 + random() * 0.03, z - u * s + v * c, turn + (f < 0 ? Math.PI : 0) + (random() - 0.5) * 0.3, 0.03);
  }
}

/** Everything between the outer gate and the hall that is not a temple building. */
export async function dressStreet(b: Batch, p: Prints, art: Art, steam: Vapour[], breathe: () => Promise<void>): Promise<Touchables> {
  const t: Touchables = { lanterns: [], chimes: [] };
  for (const [i, r] of ROWS.entries()) await row(b, p, art, r, i, t, breathe);
  await breathe();

  // left, past the last shops: the garden wall with three rows of white lanterns
  const w = LANTERN_WALL;
  const mid = (w.from + w.to) / 2;
  b.box({ c: 0xcfc6b2, rough: 0.9 }, 0.3, 2.3, w.from - w.to, w.x - 0.5, 0, mid);
  b.box({ c: 0x4a4e52, rough: 0.6, snow: 0.8 }, 0.8, 0.22, w.from - w.to + 0.3, w.x - 0.5, 2.3, mid);
  for (let z = w.from; z > w.to; z -= 8) b.box({ c: 0x4a3122, rough: 0.8 }, 0.36, 2.4, 0.2, w.x - 0.5, 0, z);
  await rack(p, b, art.wish, w.x + 0.05, w.from - 0.6, w.to + 0.6, Math.PI / 2, 3, 2.05, t, breathe);
  for (let i = 0; i < 9; i++) { bareTree(b, w.x - 3.6 - (i % 3) * 2.4, w.from - 3 - i * 6.2, 7 + (i % 4), 40 + i, false); await breathe(); }

  await breathe();
  // red posts with a cross beam where the lane crosses the street
  for (const z of [-111.4, -116.6]) {
    for (const x of [-3.9, 3.9]) { b.box(RED, 0.3, 4.6, 0.3, x, 0, z); b.box(DARK, 0.4, 0.5, 0.4, x, 0, z); }
    for (const x of [-3.9, 3.9]) p.lantern(art.wish[2]!, 0.34, 0.86, x, 3.9, z + 0.5, 0, 1.0, { ribs: 7, sides: 14 });
  }
  // strings of lanterns over the side lanes
  for (const z of [-42.5, -78.5, -114, -147]) for (const s of [-1, 1]) {
    if (s < 0 && z < -116) continue;
    for (let i = 0; i < 9; i++) {
      const x = s * (9.6 + i * 1.7);
      const y = 3.7 - 0.35 * Math.sin(((i % 5) / 4) * Math.PI);
      p.lantern(art.red, 0.17, 0.42, x, y, z, 0, 1.4, { ribs: 5, sides: 10 });
    }
    b.bar(DARK, [s * 8.8, 4.1, z], [s * 24, 4.1, z], 0.02);
  }

  await breathe();
  // beside both gates
  for (const x of [-12.6, 12.6]) {
    await rack(p, b, art.wish, HOZOMON.z + 6.5, x - 1.9, x + 1.9, 0, 4, 1.4, t, breathe);
    greenery(b, x * 0.98, HOZOMON.z + 9.4, 1.35);
  }
  for (const x of [-10.5, 10.5]) await rack(p, b, art.wish, 4.6, x - 1.9, x + 1.9, 0, 3, 1.5, t, breathe);
  for (const [x, z, h, i, weep] of [[-11, -200, 8, 1, true], [11.8, -201, 7, 2, true], [-24, -218, 10, 3, false], [23, -214, 11, 4, false], [30, -232, 9, 5, false], [-33, -246, 9, 6, true], [27, -262, 10, 7, false], [-24, -268, 8, 8, true], [38, -250, 12, 9, false], [-13.5, 13, 6, 10, false], [14, 12, 6.5, 11, false], [-40, -206, 10, 12, false], [44, -222, 11, 13, false]] as const) {
    bareTree(b, x, z, h, i, weep);
    await breathe();
  }
  await breathe();
  await fair(b, p, art, steam, t, breathe);
  // two high rows of white lanterns lead across the yard to the hall
  await rack(p, b, art.wish, -12.7, -227, -257, Math.PI / 2, 2, 3.75, t, breathe, 1.05);
  await rack(p, b, art.wish, 12, -227, -238.5, -Math.PI / 2, 2, 3.75, t, breathe, 1.05);
  await breathe();
  await breathe();
  wishes(b, p, art, -8.6, -246, 1.2, false);
  await breathe();
  wishes(b, p, art, -8.2, -251, 1.3, false);
  await breathe();
  wishes(b, p, art, -9.4, -266, 0.5, true);
  await breathe();
  wishes(b, p, art, 9.2, -268.5, -0.4, true);
  for (const z of [-17, -24, -31]) for (const s of [-1, 1]) p.sign(art.spring, 0.3, 1.1, s * (FRONT - 0.02), 1.3, z - 0.02, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0.2);

  // lamps on posts in the yard, stone lanterns, barriers that keep the queue in line
  for (const [x, z] of [[-10, -226], [10.5, -226], [-10, -272], [10, -274], [-22, -240], [24, -243], [22, -273], [-20, -205], [20, -205], [-9.5, 18], [9.5, 18]] as const) {
    b.box({ c: 0x7d7a74, rough: 0.9, snow: 0.4 }, 0.9, 0.35, 0.9, x, 0, z);
    b.lathe({ c: 0x7d7a74, rough: 0.9, snow: 0.4 }, [[0.2, 0], [0.16, 0.5], [0.2, 1.1], [0.42, 1.25], [0.4, 1.32]], x, 0.35, z, 8);
    b.box({ c: 0xffe2b0, glow: 0xffb866, power: 1.7 }, 0.42, 0.42, 0.42, x, 1.67, z);
    b.lathe({ c: 0x7d7a74, rough: 0.9, snow: 0.7 }, [[0.62, 0], [0.55, 0.1], [0.2, 0.42], [0.08, 0.5], [0.12, 0.62], [0, 0.78]], x, 2.09, z, 8);
  }
  // two-wheeled carriages with a folded red hood wait at the side for guests
  for (const [x, z, turn] of [[-5.5, 15.2, 0.9], [5.7, 15.5, -0.9], [-7.9, 16.4, 0.75], [8.1, 16.7, -0.8]] as const) { carriage(b, x, z, turn); await breathe(); }
  for (const [x, z0, z1] of [ [-7, -181, -207], [7, -181, -207]] as const) for (let z = z0; Math.abs(z - z0) < Math.abs(z1 - z0); z += Math.sign(z1 - z0) * 2.1) {
    const c: Paint = { c: 0x4f7f9f, rough: 0.4 };
    b.bar(c, [x, 0.95, z], [x, 0.95, z + 1.9], 0.05);
    b.bar(c, [x, 0.5, z], [x, 0.5, z + 1.9], 0.04);
    for (const e of [0, 1.9]) b.box(c, 0.06, 0.98, 0.06, x, 0, z + e);
  }
  steam.push({ x: BURNER.x - 0.4, y: 1.95, z: BURNER.z + 0.2, kind: 2 }, { x: BURNER.x + 0.45, y: 1.95, z: BURNER.z - 0.25, kind: 2 });
  return t;
}

/** A carriage pulled by one person: two tall spoked wheels, a black seat with a red blanket, a hood, two shafts. */
function carriage(b: Batch, x: number, z: number, turn: number): void {
  const black: Paint = { c: 0x14110f, rough: 0.25 };
  const steel: Paint = { c: 0xb8b4a8, rough: 0.3 };
  const cloth: Paint = { c: 0x9a1f18, rough: 0.8, snow: 0.2 };
  b.place(x, 0, z, turn, () => {
    for (const s of [-0.56, 0.56]) for (let i = 0; i < 18; i++) {
      const at = (k: number, r: number): [number, number, number] => [s, 0.6 + Math.sin((k / 18) * 6.2832) * r, Math.cos((k / 18) * 6.2832) * r];
      b.bar({ c: 0x1b1a19, rough: 0.8 }, at(i, 0.58), at(i + 1, 0.58), 0.05);
      b.bar(steel, at(i, 0.06), at(i, 0.56), 0.012);
    }
    b.bar(steel, [-0.6, 0.6, 0], [0.6, 0.6, 0], 0.05);
    b.box(black, 0.96, 0.34, 0.62, 0, 0.62, -0.06);
    b.box(cloth, 0.84, 0.12, 0.56, 0, 0.96, -0.02);
    b.box(cloth, 0.84, 0.6, 0.12, 0, 1.04, -0.36);
    b.box(black, 0.92, 0.05, 0.5, 0, 0.42, 0.5);
    for (const s of [-0.46, 0.46]) {
      b.box(black, 0.05, 0.34, 0.62, s, 0.94, -0.06);
      b.bar(black, [s, 0.62, 0.2], [s, 0.86, 2.05], 0.045);
      b.box({ c: 0xffe2b0, glow: 0xffb866, power: 1.6 }, 0.1, 0.16, 0.1, s * 1.14, 1.0, 0.3);
    }
    b.bar(black, [-0.46, 0.86, 2.05], [0.46, 0.86, 2.05], 0.04);
    // the hood: a quarter of a drum over the seat
    const rib = (k: number): [number, number] => [1.2 + Math.sin((k / 6) * 1.9) * 0.86, -0.46 + (1 - Math.cos((k / 6) * 1.9)) * 0.62];
    b.paint(cloth);
    for (let i = 0; i < 6; i++) {
      const [[y0, z0], [y1, z1]] = [rib(i), rib(i + 1)];
      b.quad([-0.5, y0, z0], [0.5, y0, z0], [0.5, y1, z1], [-0.5, y1, z1]).quad([0.5, y0, z0], [-0.5, y0, z0], [-0.5, y1, z1], [0.5, y1, z1]);
    }
  });
}

/** Upright name boards on the houses along the side lanes and behind the shops. */
export function nightSigns(b: Batch, p: Prints, art: Art): void {
  const random = rng(66);
  for (let i = 0; i < 64; i++) {
    const s = i % 2 ? 1 : -1;
    const lane = [-42.5, -78.5, -114, 13][i % 4]!;
    const x = s * (13 + random() * 44);
    const z = lane + (random() < 0.5 ? -2.6 : 2.6);
    const y = 3.4 + random() * 5.4;
    const spot = art.night[Math.floor(random() * art.night.length)]!;
    b.box(DARK, 0.76, 2.36, 0.2, x, y - 1.18, z);
    for (const f of [1, -1]) p.sign(spot, 0.7, 2.25, x, y, z + f * 0.11, f > 0 ? 0 : Math.PI, 0.7);
  }
}
