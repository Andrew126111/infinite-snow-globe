import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import type { Art } from './art';
import type { Batch, Paint } from './batch';
import { BURNER, GATE, HALL, HOZOMON, PAGODA, WATER } from './plan';
import type { Prints } from './prints';
import { bracket, roof } from './roof';

export const RED: Paint = { c: 0x9c2a17, rough: 0.55 };
const DEEP: Paint = { c: 0x7a2012, rough: 0.6 };
const BOARD: Paint = { c: 0x8a2716, rough: 0.7 };
const WHITE: Paint = { c: 0xe6dcc8, rough: 0.85 };
const GREEN: Paint = { c: 0x3c7f64, rough: 0.6 };
const TILE: Paint = { c: 0x4c5054, rough: 0.55, snow: 0.5 };
const DARK: Paint = { c: 0x14110f, rough: 0.6 };
export const GOLD: Paint = { c: 0xb98a33, rough: 0.32 };
const STONE: Paint = { c: 0x77746d, rough: 0.85, snow: 0.35 };
const BRONZE: Paint = { c: 0x3a3a30, rough: 0.42, snow: 0.2 };
const WOOD: Paint = { c: 0x5b3b23, rough: 0.75 };

type Xs = readonly number[];

/** A row of posts with beams, white panels and brackets between them: the skeleton both gates share. */
async function frame(b: Batch, xs: Xs, zs: Xs, h: number, r: number, open: (bay: number) => boolean, size: number, breathe: () => Promise<void>): Promise<void> {
  for (const z of zs) for (const x of xs) {
    b.post(RED, r, h, x, 0.1, z, 14);
    b.post(DARK, r * 1.1, r * 2.4, x, 0.1, z, 14); // bronze shoes
    b.post({ ...STONE, snow: 0 }, r * 1.6, 0.16, x, 0, z, 10);
  }
  for (const z of [zs[0]!, zs[zs.length - 1]!]) {
    await breathe();
    const s = Math.sign(z);
    const w = xs[xs.length - 1]! - xs[0]!;
    b.box(RED, w + r * 3, 0.42 * size, 0.3 * size, 0, h - 0.4, z);
    b.box(RED, w + r * 3, 0.3 * size, 0.34 * size, 0, h - 1.25 * size, z);
    b.box(WHITE, w, 0.6 * size, 0.1, 0, h - 0.95 * size, z);
    for (let i = 0; i < xs.length - 1; i++) {
      const [a, c] = [xs[i]!, xs[i + 1]!];
      const m = (a + c) / 2;
      b.box(RED, 0.2 * size, 0.56 * size, 0.2, m, h - 0.95 * size, z + s * 0.03);
      if (open(i)) {
        // a curved carved beam over the way through
        b.box(GOLD, 0.7 * size, 0.24 * size, 0.16, m, h - 0.86 * size, z + s * 0.12);
      }
    }
    for (const x of xs) bracket(b, RED, WHITE, x, h, z, 0, s, size);
  }
  for (const x of [xs[0]!, xs[xs.length - 1]!]) {
    await breathe();
    const s = Math.sign(x);
    const d = zs[zs.length - 1]! - zs[0]!;
    b.box(RED, 0.3 * size, 0.42 * size, d, x, h - 0.4, 0);
    b.box(WHITE, 0.1, 0.6 * size, d, x, h - 0.95 * size, 0);
    b.box(RED, 0.16, h - 1.2, d, x - s * 0.04, 0.2, 0);
    for (const z of zs) bracket(b, RED, WHITE, x, h, z, s, 0, size);
  }
}
/** A guardian behind a green fence: a heavy figure in a dark niche, more felt than seen. */
function niche(b: Batch, x: number, w: number, z: number, s: number, h: number, scale: number, colour: number): void {
  b.box({ c: 0x4a1a10, rough: 0.9 }, w, h, 0.14, x, 0.2, z - s * 1.9);
  b.box({ c: 0x2a1410, rough: 0.9 }, w, 0.12, 2, x, 0.2, z - s * 0.95);
  const skin: Paint = { c: colour, rough: 0.8 };
  const cloth: Paint = { c: 0x343a2b, rough: 0.8 };
  b.place(x, 0.75, z - s * 1.05, s > 0 ? 0 : Math.PI, () => {
    b.box({ c: 0x46423a, rough: 0.9 }, 1.4, 0.5, 0.8, 0, -0.5, 0);
    for (const k of [-1, 1]) {
      b.bar(skin, [k * 0.34, 0, 0.1 + k * 0.08], [k * 0.22, 0.75, 0], 0.22);
      b.bar(cloth, [k * 0.26, 0.6, 0], [k * 0.12, 1.15, 0], 0.36);
      b.bar(skin, [k * 0.38, 1.95, 0], [k * 0.72, k > 0 ? 2.35 : 1.55, 0.18], 0.19);
      b.bar(skin, [k * 0.72, k > 0 ? 2.35 : 1.55, 0.18], [k * 0.62, k > 0 ? 2.85 : 1.15, 0.38], 0.16);
    }
    b.lathe(cloth, [[0.46, 1], [0.38, 1.25]], 0, 0, 0, 10);
    b.lathe(skin, [[0.34, 1.2], [0.46, 1.65], [0.42, 1.95], [0.14, 2.1]], 0, 0, 0, 10);
    b.lathe(skin, [[0.02, 2.08], [0.17, 2.14], [0.2, 2.3], [0.15, 2.46], [0.05, 2.52], [0.09, 2.6], [0, 2.66]], 0, 0, 0.04, 9);
    // the cloth that flies in a ring round the shoulders
    for (let i = 0; i < 9; i++) {
      const [a, c] = [(i / 9) * 4.2 - 0.55, ((i + 1) / 9) * 4.2 - 0.55];
      b.bar({ c: 0x4c3220, rough: 0.8 }, [Math.cos(a) * 0.78, 2.05 + Math.sin(a) * 0.85, -0.2], [Math.cos(c) * 0.78, 2.05 + Math.sin(c) * 0.85, -0.2], 0.1, 0.05);
    }
  }, scale);
  for (let i = 0; i < 13; i++) b.box(GREEN, (w / 13) * 0.55, 1.75, 0.07, x - w / 2 + ((i + 0.5) * w) / 13, 0.25, z);
  b.box(RED, w, 0.24, 0.16, x, 0.75, z);
  b.box(RED, w, 0.2, 0.16, x, 1.62, z);
  for (let i = 0; i < 9; i++) b.box(GREEN, (w / 9) * 0.5, 0.42, 0.06, x - w / 2 + ((i + 0.5) * w) / 9, h - 0.6, z);
}

/** Kaminarimon: one storey, a plain gable roof, and the great red lantern. */
export async function outerGate(b: Batch, p: Prints, art: Art, breathe: () => Promise<void>): Promise<void> {
  const h = 6.75;
  const xs = [-5.1, -2.35, 2.35, 5.1];
  await frame(b, xs, [-2.4, 0, 2.4], h, 0.36, (i) => i === 1, 1, breathe);
  await breathe();
  for (const x of [-3.72, 3.72]) {
    await breathe();
    niche(b, x, 2.05, 2.4, 1, 5.3, 1.05, x < 0 ? 0x3f4d42 : 0x54301f);
    niche(b, x, 2.05, -2.4, -1, 5.3, 1.0, 0x4a3b22);
  }
  await breathe();
  for (const s of [-1, 1]) b.box(DEEP, 0.12, 5.4, 4.4, s * 2.35, 0.2, 0);
  b.box({ c: 0xb8ac94, rough: 0.9 }, 4.6, 0.1, 4.6, 0, h - 0.5, 0); // pale ceiling
  for (let i = 0; i < 6; i++) b.box(RED, 0.14, 0.18, 4.6, -2 + i * 0.8, h - 0.66, 0);
  roof(b, { w: 8.3, d: 5.5, y: 7.75, rise: 3.75, ridge: 8.3, hip: 0, lift: 0.5, tile: TILE, board: BOARD, edge: RED, gap: 0.36, wall: [5.4, 2.7], rafters: 0.36, tip: WHITE });
  await breathe();
  b.box(WHITE, 10.4, 1.0, 0.12, 0, h + 0.25, 2.42);
  b.box(WHITE, 10.4, 1.0, 0.12, 0, h + 0.25, -2.42);
  // small lamps on the posts
  for (const x of xs) for (const s of [-1, 1]) b.box({ c: 0xf3ead6, rough: 0.6, glow: 0xffd9a0, power: 1.1 }, 0.16, 0.26, 0.14, x, 4.4, s * 2.82);
  p.sign(art.plaqueGate, 2.05, 0.96, 0, h + 0.02, 2.98, 0, 0.3, 0.12);
  bigLantern(b, p, art.raimon, 1.65, 3.55, 0, 4.42, 0.2, 1.05);
  greenery(b, -6.6, 3.6);
  greenery(b, 6.6, 3.6);
  // the stone with the temple's name, left of the way in
  b.box(STONE, 0.9, 0.5, 0.9, -8.6, 0, 9.4);
  p.sign(art.stone, 0.6, 3, -8.6, 2, 9.4 + 0.31, 0, 0.05);
  b.box(STONE, 0.6, 3, 0.6, -8.6, 0.5, 9.4);
}

/** The red paper lantern with its black caps and golden fittings. */
function bigLantern(b: Batch, p: Prints, spot: Art['raimon'], r: number, h: number, x: number, y: number, z: number, lit: number): void {
  p.lantern(spot, r, h, x, y, z, 0, lit, { ribs: 17, sides: 36, round: 0.4, swing: 0.16, cord: 0.6 });
  b.lathe(GOLD, [[r * 0.44, 0], [r * 0.6, 0.06], [r * 0.6, 0.34], [r * 0.5, 0.4]], x, y - h / 2 - 0.36, z, 24);
  b.lathe(GOLD, [[r * 0.64, 0], [r * 0.6, 0.12], [r * 0.4, 0.24], [0.05, 0.3]], x, y + h / 2 - 0.05, z, 24);
  b.post(DARK, 0.05, 0.9, x, y + h / 2 + 0.2, z, 6);
}

/** Pine and three cut bamboo canes in a straw collar: they stand beside gates in the first days of the year. */
export function greenery(b: Batch, x: number, z: number, k = 1): void {
  const bamboo: Paint = { c: 0x5f8a4a, rough: 0.5, snow: 0.2 };
  const random = rng(Math.round(x * 31 + z * 17));
  b.place(x, 0, z, random() * 6, () => {
    b.post({ c: 0xa98d55, rough: 0.95 }, 0.34, 0.62, 0, 0, 0, 12);
    for (let i = 0; i < 3; i++) b.lathe({ c: 0x7a6035, rough: 0.95 }, [[0.36, 0], [0.375, 0.03], [0.36, 0.06]], 0, 0.1 + i * 0.2, 0, 12);
    [[0, 0.09, 1.95], [-0.13, -0.06, 1.62], [0.13, -0.06, 1.36]].forEach(([cx, cz, top]) => {
      b.paint(bamboo);
      const g = new THREE.CylinderGeometry(0.068, 0.068, top! - 0.4, 10);
      const pos = g.attributes.position!;
      // cut at a slant
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) pos.setY(i, pos.getY(i) + pos.getZ(i) * 2.2);
      b.add(g, cx, (top! + 0.4) / 2, cz);
      b.post({ c: 0xd9d8a8, rough: 0.6 }, 0.05, 0.01, cx!, top! - 0.02, cz!, 8);
      for (let n = 1; n < 5; n++) b.lathe({ c: 0x9ab07a, rough: 0.5 }, [[0.07, 0], [0.075, 0.012], [0.07, 0.024]], cx!, 0.42 + n * 0.29 * (top! / 1.95), cz!, 10);
    });
    pine(b, 0, 0.72, 0, 0.5, 90, random);
    for (let i = 0; i < 9; i++) b.lathe({ c: 0xc42a1c, rough: 0.4 }, [[0, 0], [0.02, 0.02], [0, 0.04]], (random() - 0.5) * 0.6, 0.65 + random() * 0.35, 0.1 + random() * 0.25, 5);
  }, k);
}
function pine(b: Batch, x: number, y: number, z: number, r: number, n: number, random: () => number): void {
  b.paint({ c: 0x23402a, rough: 0.85, snow: 0.6 });
  for (let i = 0; i < n; i++) {
    const a = random() * 6.283;
    const e = random() * 1.25 + 0.05;
    const l = r * (0.55 + random() * 0.5);
    const d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)] as const;
    const [ox, oz] = [-d[2] * 0.022, d[0] * 0.022];
    b.tri([x - ox, y, z - oz], [x + ox, y, z + oz], [x + d[0] * l, y + d[1] * l, z + d[2] * l]);
    b.tri([x + ox, y, z + oz], [x - ox, y, z - oz], [x + d[0] * l, y + d[1] * l + 0.012, z + d[2] * l]);
  }
}

/** Hozomon: two storeys, five bays, a hipped gable roof, three hanging lanterns, straw sandals on the back. */
export async function innerGate(b: Batch, p: Prints, art: Art, breathe: () => Promise<void>): Promise<void> {
  b.enter(0, 0.22, HOZOMON.z);
  {
    b.box({ ...STONE, snow: 0 }, 23.6, 0.22, 10.4, 0, -0.22, 0);
    const xs = [-10, -6.3, -2.3, 2.3, 6.3, 10];
    const h = 7.2;
    await frame(b, xs, [-4, 0, 4], h, 0.42, (i) => i > 0 && i < 4, 1.15, breathe);
  await breathe();
    for (const x of [-8.15, 8.15]) niche(b, x, 3, 4, 1, 5.7, 1.62, 0x57291a);
    for (const s of [-1, 1]) b.box(DEEP, 0.16, 6, 7.6, s * 6.3, 0.2, 0);
    b.box({ c: 0xa8432a, rough: 0.85 }, 20, 0.12, 8, 0, h - 0.4, 0);
    await breathe();
    // lower roof: a skirt round the building
    roof(b, { w: 14.3, d: 8.2, y: 8.1, rise: 4.4, ridge: 8.2, hip: 1, lift: 0.95, tile: TILE, board: BOARD, edge: RED, gap: 0.42, wall: [10.5, 4.4], rafters: 0.42, tip: WHITE, steps: 5 });
    await breathe();
    // upper storey, balcony and roof
    b.box(BOARD, 19.4, 5.2, 7.2, 0, 9, 0);
    for (const s of [-1, 1]) {
      b.box(WHITE, 19, 0.85, 0.1, 0, 12.3, s * 3.66);
      b.box(WHITE, 0.1, 0.85, 6.8, s * 9.76, 12.3, 0);
      b.box(RED, 21.6, 0.24, 0.9, 0, 11.0, s * 4.1);
      b.box(WHITE, 21.6, 0.1, 0.06, 0, 11.06, s * 4.57);
      for (const y of [11.45, 11.72, 12.02]) b.box(RED, 21.8, 0.09, 0.09, 0, y, s * 4.45);
      for (let i = 0; i <= 14; i++) b.box(RED, 0.12, 0.92, 0.12, -10.8 + i * 1.543, 11.2, s * 4.45);
      b.box(RED, 0.9, 0.24, 9, s * 10.5, 11.0, 0);
      for (const y of [11.45, 11.72, 12.02]) b.box(RED, 0.09, 0.09, 9, s * 10.85, y, 0);
    }
    for (const x of xs.map((v) => v * 0.955)) for (const s of [-1, 1]) {
      b.box(RED, 0.5, 2.3, 0.3, x, 11.2, s * 3.6);
      bracket(b, RED, WHITE, x, 13.3, s * 3.6, 0, s, 1.25);
    }
    for (const z of [-3.4, 0, 3.4]) for (const s of [-1, 1]) bracket(b, RED, WHITE, s * 9.6, 13.3, z, s, 0, 1.25);
    b.box(RED, 20, 0.4, 7.6, 0, 13.1, 0);
    await breathe();
    roof(b, { w: 13.6, d: 8, y: 14.7, rise: 6.7, ridge: 8.9, hip: 0.42, lift: 1.05, tile: TILE, board: BOARD, edge: RED, gap: 0.42, wall: [9.8, 3.8], rafters: 0.42, tip: WHITE, steps: 9 });
    p.sign(art.plaqueHozo, 1.15, 2.3, 0, 13.0 + 0.22, HOZOMON.z + 4.95, 0, 0.5, 0.16);
    await breathe();
    // straw sandals on the back, 4.5 m tall
    for (const x of [-8.2, 8.2]) {
      const straw: Paint = { c: 0xa98849, rough: 0.95 };
      for (let i = 0; i < 9; i++) b.box({ ...straw, c: i % 2 ? 0x9a7a3e : 0xb09052 }, 1.5 * Math.sin(((i + 1.2) / 11) * Math.PI) ** 0.4, 0.5, 0.2, x, 1.5 + i * 0.5, -4.6);
      b.bar({ c: 0x8c6d34, rough: 0.95 }, [x - 0.6, 3.4, -4.8], [x, 5.4, -4.8], 0.14);
      b.bar({ c: 0x8c6d34, rough: 0.95 }, [x + 0.6, 3.4, -4.8], [x, 5.4, -4.8], 0.14);
    }
  }
  b.leave();
  bigLantern(b, p, art.kobuna, 1.35, 3.6, 0, 5.05, HOZOMON.z + 0.4, 1.05);
  for (const x of [-4.3, 4.3]) {
    p.lantern(art.side, 1.0, 1.85, x, 4.9, HOZOMON.z + 1.2, 0, 1.6, { ribs: 6, sides: 20, round: 0.35, swing: 0.1 });
    for (const [y, r] of [[3.75, 0.85], [5.85, 0.95]] as const) b.lathe(GOLD, [[r * 0.6, 0], [r, 0.1], [r, 0.24], [r * 0.5, 0.36]], x, y, HOZOMON.z + 1.2, 16);
  }
}

/** Five storeys on a tall base, golden light under every roof, and a bronze mast of rings on top. */
export async function pagoda(b: Batch, breathe: () => Promise<void>): Promise<void> {
  b.enter(PAGODA.x, 0, PAGODA.z);
  {
    b.box({ c: 0x8c8375, rough: 0.9 }, 24, PAGODA.podium - 0.5, 20, 0, 0, 0);
    b.box(RED, 24.6, 0.24, 20.6, 0, PAGODA.podium - 0.5, 0);
    for (const y of [0.5, 0.95]) for (const s of [-1, 1]) {
      b.box(RED, 24.4, 0.09, 0.09, 0, PAGODA.podium - 0.5 + y, s * 10.1);
      b.box(RED, 0.09, 0.09, 20.4, s * 12.1, PAGODA.podium - 0.5 + y, 0);
    }
    let y: number = PAGODA.podium;
    for (let i = 0; i < 5; i++) {
      await breathe();
      const wall = PAGODA.side / 2 - i * 0.42;
      const out = 8.3 - i * 0.62;
      const h = i === 0 ? 4.1 : 2.5;
      b.box(BOARD, wall * 2, h, wall * 2, 0, y, 0);
      for (const s of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          const u = (k / 3 - 0.5) * wall * 2;
          b.post(RED, 0.22, h, u, y, s * wall, 8);
          b.post(RED, 0.22, h, s * wall, y, u, 8);
          bracket(b, RED, WHITE, u, y + h - 0.35, s * wall, 0, s, 0.95);
          bracket(b, RED, WHITE, s * wall, y + h - 0.35, u, s, 0, 0.95);
        }
        b.box(WHITE, wall * 1.9, 0.55, 0.08, 0, y + h - 0.95, s * (wall + 0.03));
        b.box(WHITE, 0.08, 0.55, wall * 1.9, s * (wall + 0.03), y + h - 0.95, 0);
        for (const v of [-1, 1]) {
          b.box(GREEN, wall * 0.42, h * 0.42, 0.06, v * wall * 0.66, y + h * 0.22, s * (wall + 0.04));
          b.box(GREEN, 0.06, h * 0.42, wall * 0.42, s * (wall + 0.04), y + h * 0.22, v * wall * 0.66);
        }
        if (i > 0) for (const q of [0.35, 0.68]) {
          b.box(RED, wall * 2 + 2, 0.08, 0.08, 0, y + q, s * (wall + 0.95));
          b.box(RED, 0.08, 0.08, wall * 2 + 2, s * (wall + 0.95), y + q, 0);
        }
      }
      // the lamps sit on each balcony and shine up into the eaves
      b.paint({ c: 0xffc77a, rough: 0.9, glow: 0xffa648, power: 0.55 });
      const e = y + h + 0.62;
      for (const s of [-1, 1]) {
        const [m, n] = [wall + 0.35, out - 0.7];
        b.quad([-m, e - 0.1, s * m], [s > 0 ? -n : m, s > 0 ? e : e - 0.1, s > 0 ? s * n : s * m], [n, e, s * n], [s > 0 ? m : -n, s > 0 ? e - 0.1 : e, s > 0 ? s * m : s * n]);
        b.quad([s * m, e - 0.1, m], [s * (s > 0 ? n : m), s > 0 ? e : e - 0.1, s > 0 ? n : -m], [s * n, e, -n], [s * (s > 0 ? m : n), s > 0 ? e - 0.1 : e, s > 0 ? -m : n]);
      }
      await breathe();
      const last = i === 4;
      roof(b, { w: out, d: out, y: y + h + 0.75, rise: last ? 4.4 : 2.7, ridge: last ? 0.35 : wall - 0.7, hip: 1, lift: 0.85, tile: { ...TILE, c: 0x4a4b48 }, board: BOARD, edge: { ...RED, c: 0xb0502a }, gap: 0.46, wall: [wall, wall], rafters: 0.5, tip: WHITE, steps: 4 });
      y += h + 3.0;
    }
    y += 1.2;
    const mast: Paint = { c: 0x7d8f72, rough: 0.4 };
    const top = PAGODA.height;
    b.box(mast, 1.3, 0.7, 1.3, 0, y, 0);
    b.lathe(mast, [[0.75, 0], [0.6, 0.45], [0.2, 0.8]], 0, y + 0.7, 0, 14);
    b.post(mast, 0.11, top - y, 0, y, 0, 8);
    for (let i = 0; i < 9; i++) b.lathe(mast, [[0.1, 0.12], [0.62 - i * 0.025, 0], [0.7 - i * 0.03, 0.14], [0.62 - i * 0.025, 0.3], [0.1, 0.2]], 0, y + 1.9 + i * 0.72, 0, 14);
    for (const t of [0, Math.PI / 2]) b.place(0, top - 2.2, 0, t, () => {
      b.paint(mast);
      b.quad([-0.7, 0, 0], [0.7, 0, 0], [0.12, 1.4, 0], [-0.12, 1.4, 0]);
      b.quad([0.7, 0, 0], [-0.7, 0, 0], [-0.12, 1.4, 0], [0.12, 1.4, 0]);
    });
    b.lathe(GOLD, [[0, 0], [0.24, 0.2], [0.1, 0.5], [0, 0.7]], 0, top - 0.6, 0, 10);
  }
  b.leave();
}

/** The main hall: a wide stair, seven open bays, a deep porch and a roof as tall as everything below it. */
export async function mainHall(b: Batch, p: Prints, art: Art, breathe: () => Promise<void>): Promise<void> {
  b.enter(0, 0, HALL.z);
  {
    const front = HALL.depth / 2;
    b.box(STONE, HALL.width + 6, 2.4, HALL.depth + 6, 0, 0, 0);
    for (let i = 0; i < 12; i++) b.box({ ...STONE, c: i % 2 ? 0x7d7a73 : 0x6f6c66, snow: 0.1 }, 18, 2.4 - i * 0.2, 0.42, 0, 0, front + 3.2 + i * 0.417);
    for (const x of [-9, -3, 3, 9]) for (let i = 0; i < 5; i++) b.bar(GOLD, [x, 3.3 - i * 0.48, front + 3.2 + i], [x, 2.82 - i * 0.48, front + 4.2 + i], 0.08);
    const h = 8.6;
    const xs = [-17, -12.2, -7.4, -2.6, 2.6, 7.4, 12.2, 17];
    b.enter(0, 2.4, 0);
    {
      b.box(DEEP, 34, h, HALL.depth - 5, 0, 0, -2.4);
      // warm light from inside, behind the open doors
      b.box({ c: 0xffc88a, rough: 0.9, glow: 0xff9a40, power: 0.5 }, 14, 4.6, 0.1, 0, 0.4, front - 4.86);
      for (let i = 0; i < 22; i++) b.box(DEEP, 0.1, 4.6, 0.12, -6.8 + i * 0.65, 0.4, front - 4.78);
      for (const x of [-14.6, -9.8, 9.8, 14.6]) {
        b.box(GREEN, 3.4, 2.7, 0.08, x, 1.5, front - 4.84);
        for (let i = 0; i < 8; i++) b.box(DEEP, 0.1, 2.7, 0.1, x - 1.6 + i * 0.457, 1.5, front - 4.78);
      }
      await frame(b, xs, [-front + 1, front - 1], h, 0.45, () => true, 1.35, breathe);
  await breathe();
      for (const s of [-1, 1]) for (const y of [0.5, 1.0]) b.box(RED, 9.5, 0.1, 0.1, s * 13, y, front + 2.6);
      p.sign(art.plaqueHall, 4, 1.62, 0, 2.4 + h - 0.1, HALL.z + front + 0.35, 0, 0.32, 0.1);
      await breathe();
      // porch: a lower roof reaching over the stair
      for (const x of [-7.6, -2.6, 2.6, 7.6]) {
        b.post(RED, 0.42, h - 1.2, x, -1.2, front + 6.4, 14);
        b.post(DARK, 0.47, 1, x, -1.2, front + 6.4, 14);
        bracket(b, RED, WHITE, x, h - 2.5, front + 6.4, 0, 1, 1.2);
      }
      b.box(RED, 17.4, 0.6, 0.5, 0, h - 2.9, front + 6.4);
      b.place(0, 0, front + 3.2, 0, () => roof(b, { w: 10.4, d: 6.2, y: h - 1.5, rise: 2.3, ridge: 10.4, hip: 0, lift: 0.7, tile: TILE, board: BOARD, edge: RED, gap: 0.5, wall: [8, 3.4], rafters: 0.5, tip: WHITE, steps: 4 }));
      await breathe();
      roof(b, { w: 23.5, d: 21.5, y: h + 1.6, rise: 16.4, ridge: 13.4, hip: 0.44, lift: 1.5, tile: TILE, board: BOARD, edge: RED, gap: 0.6, wall: [17.2, front - 0.6], rafters: 0.56, tip: WHITE, steps: 10 });
    }
    b.leave();
    p.lantern(art.hall, 1.75, 4.2, 0, 7.1, HALL.z + front + 4.4, 0, 1.1, { ribs: 17, sides: 32, round: 0.4, swing: 0.14, cord: 0.6 });
    b.lathe(GOLD, [[0.7, 0], [1, 0.08], [1, 0.4], [0.8, 0.5]], 0, 4.6, front + 4.4, 20);
    b.lathe(GOLD, [[1.1, 0], [1, 0.16], [0.5, 0.3], [0.1, 0.36]], 0, 9.15, front + 4.4, 20);
  }
  b.leave();
}

/** The great incense burner under its own roof, and the water pavilion with its basin. */
export function yard(b: Batch): void {
  b.place(BURNER.x, 0, BURNER.z, 0, () => {
    b.box(STONE, 3.4, 0.4, 3.4, 0, 0, 0);
    b.lathe(BRONZE, [[0.62, 0], [0.5, 0.25], [0.85, 0.5], [1.12, 0.85], [1.14, 1.15], [1.02, 1.28], [1.2, 1.36], [1.18, 1.42], [1.0, 1.4], [0.98, 1.2]], 0, 0.4, 0, 28);
    b.post({ c: 0x9b958a, rough: 1, glow: 0x3a1206, power: 0.5 }, 0.98, 0.05, 0, 1.58, 0, 24); // ash
    const random = rng(5);
    for (let i = 0; i < 60; i++) {
      const [a, r] = [random() * 6.28, Math.sqrt(random()) * 0.85];
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      b.bar({ c: 0x55603c, rough: 0.9 }, [x, 1.6, z], [x + 0.02, 1.86, z], 0.02);
      b.box({ c: 0xff7a30, glow: 0xff5a18, power: 5 }, 0.026, 0.024, 0.026, x + 0.02, 1.86, z);
    }
    for (const x of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) b.post(BRONZE, 0.09, 2.6, x, 0.4, z, 8);
    b.box(BRONZE, 3.3, 0.18, 3.3, 0, 2.9, 0);
    roof(b, { w: 2.5, d: 2.5, y: 3.15, rise: 1.25, ridge: 0.3, hip: 1, lift: 0.35, tile: { ...BRONZE, snow: 0.5 }, board: BRONZE, edge: BRONZE, gap: 0.3, wall: [1.6, 1.6], rafters: 0, tip: BRONZE, steps: 4 });
  });
  b.place(WATER.x, 0, WATER.z, 0, () => {
    b.box(STONE, 8, 0.2, 8, 0, 0, 0);
    b.lathe(STONE, [[1.5, 0], [1.7, 0.2], [1.75, 0.8], [1.5, 0.82], [1.45, 0.6]], 0, 0.2, 0, 8);
    b.lathe(BRONZE, [[0.5, 0], [0.35, 0.3], [0.3, 0.9], [0.2, 1.7], [0.1, 1.9]], 0, 0.7, 0, 10);
    for (const x of [-3, 3]) for (const z of [-3, 3]) { b.post(RED, 0.24, 3.8, x, 0.2, z, 10); bracket(b, RED, WHITE, x, 3.9, z, 0, Math.sign(z), 0.7); }
    b.box(RED, 6.6, 0.34, 6.6, 0, 3.8, 0);
    roof(b, { w: 5, d: 5, y: 4.9, rise: 2.7, ridge: 2, hip: 0.6, lift: 0.5, tile: { ...TILE, c: 0x3f5a4c }, board: BOARD, edge: RED, gap: 0.4, wall: [3.3, 3.3], rafters: 0.42, tip: WHITE, steps: 5 });
  });
}

/** A bare cherry tree held up by poles, as they stand on both sides of the inner gate. */
export function bareTree(b: Batch, x: number, z: number, h: number, seed: number, weeping: boolean, ground = 0): void {
  const random = rng(seed);
  const bark: Paint = { c: 0x3a2f28, rough: 0.95, snow: 0.7 };
  const grow = (p: THREE.Vector3, d: THREE.Vector3, l: number, r: number, depth: number): void => {
    const q = p.clone().addScaledVector(d, l);
    b.bar(bark, [p.x, p.y, p.z], [q.x, q.y, q.z], r * 2);
    if (depth === 0) return;
    const n = depth > 2 ? 3 : 2 + Math.floor(random() * 2);
    for (let i = 0; i < n; i++) {
      const e = d.clone().add(new THREE.Vector3((random() - 0.5) * 1.5, weeping && depth < 3 ? -0.85 : random() * 0.55, (random() - 0.5) * 1.5)).normalize();
      grow(q, e, l * (weeping && depth < 3 ? 0.95 : 0.74) * (0.8 + random() * 0.4), r * 0.6, depth - 1);
    }
  };
  grow(new THREE.Vector3(x, ground, z), new THREE.Vector3((random() - 0.5) * 0.2, 1, (random() - 0.5) * 0.2).normalize(), h * 0.34, h * 0.022, 4);
  if (weeping) for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 6.28 + 0.4;
    b.bar(WOOD, [x + Math.cos(a) * 1.9, ground, z + Math.sin(a) * 1.9], [x + Math.cos(a) * 1.5, h * 0.62, z + Math.sin(a) * 1.5], 0.09);
  }
}
export { GATE };
