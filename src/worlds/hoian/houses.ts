import { rng } from '../../core/math';
import { backRows, type House, QUAY } from './plan';
import { KIND, type Paint, type Shape, type V3 } from './shape';

const YELLOWS = [0xc98f2c, 0xd39d3a, 0xb97f28, 0xcb9444, 0xc59a4c, 0xd6a02e];
const WOODS = [0x3b2114, 0x2e1a10, 0x4a2a18];
const SHUTTERS = [0x2f4a3c, 0x4a2a18, 0x3a5148, 0x5a321c];
const TILE: Paint = { color: 0x6b4433, kind: KIND.tile, gloss: 0.5 };
const MORTAR: Paint = { color: 0x8d8574, kind: KIND.paint };

/** A roof of small tiles over a ridge that runs along x. It hangs a little between ridge and eaves. */
export function roof(s: Shape, x0: number, x1: number, front: number, back: number, eave: number, ridge: number, tile: Paint = TILE, fine = true): void {
  const mid = (front + back) / 2;
  for (const [z, dir] of [[front, 1], [back, -1]] as const) {
    const run = Math.abs(z - mid);
    const n = fine ? 3 : 1;
    let len = 0;
    for (let i = 0; i < n; i++) {
      const f = (k: number): readonly [number, number] => [mid + dir * run * k, ridge - (ridge - eave) * (k + (fine ? 0.07 * Math.sin(k * Math.PI) : 0))];
      const [z0, y0] = f(i / n), [z1, y1] = f((i + 1) / n);
      const l = Math.hypot(z1 - z0, y1 - y0);
      s.quad(tile, [x0, y1, z1], [x1, y1, z1], [x1, y0, z0], [x0, y0, z0], [[x0, len + l], [x1, len + l], [x1, len], [x0, len]], [0, 1, dir * 0.5]);
      if (i === n - 1) s.quad({ ...tile, open: 0.5 }, [x0, y1 - 0.13, z1], [x1, y1 - 0.13, z1], [x1, y1, z1], [x0, y1, z1], null, [0, 0, dir]);
      // the underside, boards on rafters
      if (fine && i === n - 1) s.quad({ color: 0x3b2618, kind: KIND.timber, open: 0.75 }, [x0, y1 - 0.13, z1], [x1, y1 - 0.13, z1], [x1, y0 - 0.13, z0], [x0, y0 - 0.13, z0], null, [0, -1, 0]);
      len += l;
    }
  }
  if (!fine) return;
  s.box(MORTAR, x0 - 0.02, ridge - 0.08, mid - 0.13, x1 + 0.02, ridge + 0.17, mid + 0.13, 'b');
  for (const [x, d] of [[x0, -1], [x1, 1]] as const) s.bar(MORTAR, [x, ridge + 0.1, mid], [x + d * 0.22, ridge + 0.36, mid], 0.2, 0.16);
  // lines of mortar down both ends of the roof
  for (const x of [x0 + 0.1, x1 - 0.1]) for (const [z, dir] of [[front, 1], [back, -1]] as const) if (dir > 0) s.bar(MORTAR, [x, ridge + 0.03, mid], [x, eave + 0.05, z], 0.2, 0.12);
}

/** One lean-to roof over the ground floor. */
function pent(s: Shape, x0: number, x1: number, wall: number, out: number, high: number, low: number): void {
  const l = Math.hypot(out - wall, high - low);
  s.quad(TILE, [x0, low, out], [x1, low, out], [x1, high, wall], [x0, high, wall], [[x0, l], [x1, l], [x1, 0], [x0, 0]], [0, 1, 0.5]);
  s.quad({ color: 0x3b2618, kind: KIND.timber, open: 0.7 }, [x0, low - 0.1, out], [x1, low - 0.1, out], [x1, high - 0.1, wall], [x0, high - 0.1, wall], null, [0, -1, 0]);
  s.quad({ ...TILE, open: 0.6 }, [x0, low - 0.1, out], [x1, low - 0.1, out], [x1, low, out], [x0, low, out], null, [0, 0, 1]);
}

/** A window or door with two louvred shutters, folded back or closed. */
function shutters(s: Shape, x: number, y0: number, y1: number, half: number, z: number, color: number, open: boolean, glow: number): void {
  const wood: Paint = { color, kind: KIND.timber, gloss: 0.25 };
  if (open) {
    s.quad({ color: 0xffffff, kind: KIND.room, glow }, [x - half, y0, z + 0.015], [x + half, y0, z + 0.015], [x + half, y1, z + 0.015], [x - half, y1, z + 0.015], [[x - half, y0 % 3], [x + half, y0 % 3], [x + half, (y0 % 3) + y1 - y0], [x - half, (y0 % 3) + y1 - y0]], [0, 0, 1]);
    for (const k of [-1, 1]) s.box(wood, Math.min(x + k * half, x + k * half * 1.96), y0, z + 0.03, Math.max(x + k * half, x + k * half * 1.96), y1, z + 0.08, 'kb');
  } else {
    s.box(wood, x - half, y0, z, x + half, y1, z + 0.05, 'kb');
    s.box({ color: 0x0b0806 }, x - 0.012, y0, z + 0.05, x + 0.012, y1, z + 0.056, 'ktb');
  }
  s.box({ color: 0x9c8a66, kind: KIND.plaster }, x - half - 0.12, y1, z, x + half + 0.12, y1 + 0.14, z + 0.1, 'k');
  for (let y = y0 + 0.12; y < y1 - 0.05; y += 0.16) for (const k of open ? [-1.48, 1.48] : [-0.5, 0.5]) s.quad({ color: 0x100b08, open: 0.5 }, [x + (k - 0.36) * half, y, z + 0.084], [x + (k + 0.36) * half, y, z + 0.084], [x + (k + 0.36) * half, y + 0.03, z + 0.084], [x + (k - 0.36) * half, y + 0.03, z + 0.084], null, [0, 0, 1]);
}

function railing(s: Shape, x0: number, x1: number, y: number, z: number, wood: Paint, sides: number): void {
  s.box(wood, x0, y + 0.86, z - 0.04, x1, y + 0.94, z + 0.04);
  s.box(wood, x0, y + 0.1, z - 0.03, x1, y + 0.16, z + 0.03);
  const n = Math.round((x1 - x0) / 0.2);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    s.box(wood, x - 0.022, y + 0.16, z - 0.02, x + 0.022, y + 0.86, z + 0.02, 'tb');
  }
  if (sides) for (const x of [x0, x1]) {
    s.box(wood, x - 0.04, y + 0.86, z - sides, x + 0.04, y + 0.94, z);
    for (let k = 0.2; k < sides; k += 0.2) s.box(wood, x - 0.02, y + 0.1, z - k - 0.02, x + 0.02, y + 0.86, z - k + 0.02, 'tb');
  }
}

/** An open shop: three sides of a shallow room with its light, and what is for sale stacked in front. */
function shop(s: Shape, x0: number, x1: number, high: number, z: number, glow: number, random: () => number): void {
  s.quad({ color: 0xffffff, kind: KIND.room, glow }, [x0, 0.12, z], [x1, 0.12, z], [x1, high, z], [x0, high, z], [[x0, 0.12], [x1, 0.12], [x1, high], [x0, high]], [0, 0, 1]);
  // today: bolts of silk, clothes on a rail, baskets
  const w = x1 - x0;
  if (random() < 0.55) {
    s.box({ color: 0x4a2f1c, kind: KIND.timber, era: 1 }, x0 + 0.1, 0.1, z + 0.02, x0 + w * 0.45, 0.82, z + 0.5, 'kb');
    for (let i = 0; i < 6; i++) s.box({ color: [0x8c2f24, 0x2c5a5a, 0xc9a24a, 0x7a3a5a, 0xd8c7a0, 0x36492c][Math.floor(random() * 6)]!, kind: KIND.cloth, era: 1, gloss: 0.4 }, x0 + 0.14 + i * w * 0.05, 0.82, z + 0.06, x0 + 0.12 + (i + 1) * w * 0.05, 0.94 + random() * 0.2, z + 0.46, 'kb');
  } else {
    s.bar({ color: 0x2a1a10, era: 1 }, [x0 + 0.2, 1.75, z + 0.3], [x1 - 0.2, 1.75, z + 0.3], 0.03);
    for (let x = x0 + 0.3; x < x1 - 0.3; x += 0.17) if (random() < 0.8) s.box({ color: [0x8c2f24, 0x24506a, 0xc9a24a, 0xb8b0a0, 0x7a3a5a, 0x3b5a3a][Math.floor(random() * 6)]!, kind: KIND.cloth, era: 1 }, x, 0.7 + random() * 0.35, z + 0.18, x + 0.05, 1.72, z + 0.52);
  }
  // long ago: big jars, sacks and baskets
  for (let i = 0; i < 3; i++) {
    const x = x0 + w * (0.15 + 0.3 * i);
    if (random() < 0.5) s.turned({ color: 0x4a2c1c, gloss: 0.5, era: 2 }, [[0.1, 0], [0.2, 0.18], [0.24, 0.4], [0.17, 0.58], [0.12, 0.62], [0.14, 0.66]], x, 0.12, z + 0.34, 10);
    else s.turned({ color: 0x8d6a3c, kind: KIND.cloth, era: 2 }, [[0.16, 0], [0.26, 0.2], [0.28, 0.3], [0, 0.34]], x, 0.12, z + 0.34, 9);
  }
}

/** Builds one house. Its own axes: x along the front, y up from the street, z towards the street. */
export function house(s: Shape, h: House): void {
  const random = rng(h.seed * 7919 + 3);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(random() * l.length)]!;
  const w = h.wide / 2, d = h.deep;
  const wall: Paint = { color: pick(YELLOWS), kind: KIND.plaster };
  const wood: Paint = { color: pick(WOODS), kind: KIND.timber, gloss: 0.3 };
  const shut = pick(SHUTTERS);
  const lampy = 0.7 + random() * 0.5;
  s.at(h.x, QUAY, h.z, h.turn);
  // two steps of stone in front of every door
  s.box({ color: 0x5b564e, kind: KIND.stone, gloss: 0.4 }, -w + 0.05, 0, -0.6, w - 0.05, 0.12, 0.55, 'kb');
  const low = h.kind === 'low';
  const eave = low ? 2.9 + random() * 0.5 : h.kind === 'plain' ? 3.2 + random() * 2.8 : 5.7 + random() * 0.8;
  const ridge = eave + 1.5 + d * 0.085 + random() * 0.4;
  const top = h.kind === 'french' ? eave + 0.95 : eave;
  // walls: sides, back and gables
  s.quad({ ...wall, open: 0.7 }, [-w, 0, -d], [-w, 0, 0], [-w, top, 0], [-w, top, -d], null, [-1, 0, 0]);
  s.quad({ ...wall, open: 0.7 }, [w, 0, -d], [w, 0, 0], [w, top, 0], [w, top, -d], null, [1, 0, 0]);
  s.quad(wall, [-w, 0, -d], [w, 0, -d], [w, top, -d], [-w, top, -d], null, [0, 0, -1]);
  for (const x of [-w, w]) s.quad(wall, [x, eave, 0.02], [x, eave, -d], [x, ridge - 0.04, -d / 2 + 0.4], [x, ridge - 0.04, -d / 2 + 0.4], [[0, eave], [d, eave], [d / 2, ridge], [d / 2, ridge]], [Math.sign(x), 0, 0]);

  if (h.kind === 'plain') {
    s.quad(wall, [-w, 0, 0], [w, 0, 0], [w, eave, 0], [-w, eave, 0], null, [0, 0, 1]);
    s.quad({ color: 0xffffff, kind: KIND.room, glow: lampy }, [-w * 0.8, 0.1, 0.03], [w * 0.8, 0.1, 0.03], [w * 0.8, 2.3, 0.03], [-w * 0.8, 2.3, 0.03], [[-w, 0], [w, 0], [w, 2.2], [-w, 2.2]], [0, 0, 1]);
    if (eave > 4.6) for (const x of [-w * 0.5, w * 0.5]) s.quad({ color: 0xffffff, kind: KIND.room, glow: random() < 0.6 ? lampy : 0 }, [x - 0.5, 3.1, 0.03], [x + 0.5, 3.1, 0.03], [x + 0.5, 4.5, 0.03], [x - 0.5, 4.5, 0.03], [[x, 0.6], [x + 1, 0.6], [x + 1, 2], [x, 2]], [0, 0, 1]);
    pent(s, -w, w, 0, 1.3, 2.95, 2.45);
    roof(s, -w - 0.12, w + 0.12, 0.6, -d - 0.4, eave, ridge, TILE, false);
    return;
  }

  const bays = Math.max(2, Math.round(h.wide / 2.1));
  const bay = (2 * w) / bays;
  if (low) {
    // one floor: a deep porch under the roof, on four posts
    const front = -1.5;
    s.quad(wall, [-w, 0, front], [w, 0, front], [w, eave + 0.7, front], [-w, eave + 0.7, front], null, [0, 0, 1]);
    for (let i = 0; i < bays; i++) {
      const x = -w + bay * (i + 0.5);
      if (i === Math.floor(bays / 2)) shop(s, x - bay * 0.42, x + bay * 0.42, 2.25, front + 0.03, lampy, random);
      else shutters(s, x, 0.75, 2.2, 0.42, front, shut, random() < 0.5, lampy * 0.8);
    }
    for (let i = 0; i <= bays; i++) {
      const x = -w + 0.12 + ((2 * w - 0.24) * i) / bays;
      s.box(wood, x - 0.09, 0.3, -0.12, x + 0.09, eave - 0.02, 0.06);
      s.box({ color: 0x5b564e, kind: KIND.stone }, x - 0.15, 0.12, -0.18, x + 0.15, 0.3, 0.12, 'b');
      s.bar(wood, [x, eave - 0.55, 0], [x, eave - 0.1, 0.5], 0.07);
    }
    s.box(wood, -w, eave - 0.28, -0.1, w, eave - 0.1, 0.05);
    roof(s, -w - 0.1, w + 0.1, 0.75, -d - 0.4, eave - 0.06, ridge);
    return;
  }

  // ground floor
  const front = h.kind === 'timber' ? -1.1 : 0;
  const first = 2.95;
  if (h.kind === 'timber') {
    s.quad(wood, [-w, 0, front], [w, 0, front], [w, first + 0.3, front], [-w, first + 0.3, front], null, [0, 0, 1]);
    for (const x of [-w, w]) s.box(wall, Math.min(x, x * 0.94), 0, front, Math.max(x, x * 0.94), first + 0.2, 0.05, 'k');
    for (let i = 1; i < bays; i++) s.box(wood, -w + bay * i - 0.09, 0.12, -0.16, -w + bay * i + 0.09, first, 0.02, 'b');
  } else s.quad(wall, [-w, 0, 0], [w, 0, 0], [w, top, 0], [-w, top, 0], null, [0, 0, 1]);
  const open = random() < 0.8 ? -1 : Math.floor(random() * bays);
  for (let i = 0; i < bays; i++) {
    const x = -w + bay * (i + 0.5);
    if (i === open) shutters(s, x, 0.12, 2.35, bay * 0.36, front, shut, false, 0);
    else if (h.kind === 'french' && i % 2 === 1) shutters(s, x, 0.8, 2.3, 0.42, front, shut, true, lampy);
    else shop(s, x - bay * 0.4, x + bay * 0.4, 2.45, front + 0.03, lampy, random);
    if (h.kind !== 'timber') for (const k of [-1, 1]) s.box({ color: 0x8a5f22, kind: KIND.plaster }, x + k * bay * 0.45 - 0.09, 0, 0, x + k * bay * 0.45 + 0.09, first - 0.2, 0.09, 'k');
  }

  // between the floors: a lean-to of tiles, or a balcony over the street
  const deck = first + 0.12;
  if (h.kind === 'french') {
    s.box({ color: 0xb08a4c, kind: KIND.plaster }, -w, first - 0.05, 0, w, first + 0.17, 0.22, 'k');
    for (let i = 0; i < bays; i++) shutters(s, -w + bay * (i + 0.5), first + 0.55, first + 2.15, 0.42, 0, shut, random() < 0.55, lampy * 0.85);
    // cornice, and a balustrade that hides the roof
    s.box({ color: 0xb08a4c, kind: KIND.plaster }, -w - 0.05, eave - 0.1, 0, w + 0.05, eave + 0.1, 0.28, 'k');
    s.box({ color: 0xb08a4c, kind: KIND.plaster }, -w, eave + 0.78, -0.12, w, eave + 0.95, 0.14);
    for (let x = -w + 0.2; x < w; x += 0.26) s.turned({ color: 0xa89468, kind: KIND.plaster }, [[0.05, 0], [0.09, 0.2], [0.045, 0.42], [0.07, 0.68]], x, eave + 0.1, 0.02, 6);
    roof(s, -w, w, -0.5, -d - 0.3, eave + 0.05, ridge);
  } else {
    const out = h.kind === 'timber' ? 0.55 : 1.05;
    if (h.kind === 'timber') pent(s, -w - 0.05, w + 0.05, -0.1, 0.95, first + 0.12, first - 0.42);
    s.box(wood, -w, deck, -0.05, w, deck + 0.1, out, 'k');
    for (let i = 0; i <= bays; i++) {
      const x = -w + 0.1 + ((2 * w - 0.2) * i) / bays;
      s.bar(wood, [x, deck - 0.55, 0.02], [x, deck, out - 0.08], 0.08);
      s.box(wood, x - 0.06, deck + 0.1, out - 0.12, x + 0.06, eave - 0.05, out, 'tb');
    }
    railing(s, -w + 0.05, w - 0.05, deck + 0.1, out - 0.05, wood, 0);
    // the upper room behind it
    const upper = h.kind === 'timber' ? wood : wall;
    if (h.kind === 'timber') s.quad(upper, [-w, deck, 0], [w, deck, 0], [w, eave + 0.1, 0], [-w, eave + 0.1, 0], null, [0, 0, 1]);
    for (let i = 0; i < bays; i++) shutters(s, -w + bay * (i + 0.5), deck + 0.12, deck + 2.1, bay * 0.24, 0, shut, random() < 0.7, lampy);
    s.box(wood, -w, eave - 0.2, out - 0.13, w, eave - 0.04, out + 0.01);
    roof(s, -w - 0.12, w + 0.12, out + 0.5, -d - 0.4, eave, ridge);
  }
}

/** The sea of roofs behind the first rows: walls, a few lit windows, tiles. */
export async function behind(s: Shape, breathe: () => Promise<void>, some: number): Promise<void> {
  const random = rng(5);
  let i = 0;
  for (const [x, z, turn, w, d, eave] of await backRows(breathe)) {
    if (random() > some) continue;
    s.at(x, QUAY, z, turn);
    const wall: Paint = { color: YELLOWS[Math.floor(random() * YELLOWS.length)]!, kind: KIND.plaster };
    const [a, b] = [w / 2, d / 2];
    s.box(wall, -a, 0, -b, a, eave, b, 'tb');
    const ridge = eave + 1.2 + d * 0.12;
    for (const k of [-1, 1]) s.quad(wall, [k * a, eave, b], [k * a, eave, -b], [k * a, ridge - 0.1, 0], [k * a, ridge - 0.1, 0], null, [k, 0, 0]);
    roof(s, -a - 0.3, a + 0.3, b + 0.6, -b - 0.6, eave - 0.1, ridge, TILE, false);
    for (const k of [-1, 1]) for (const y of eave > 5 ? [1, 3.9] : [1]) if (random() < 0.55) {
      const c = (random() - 0.5) * a;
      s.quad({ color: 0xffffff, kind: KIND.room, glow: 0.5 + random() * 0.6 }, [c - 0.6, y, k * (b + 0.03)], [c + 0.6, y, k * (b + 0.03)], [c + 0.6, y + 1.3, k * (b + 0.03)], [c - 0.6, y + 1.3, k * (b + 0.03)], [[c, 1], [c + 1.2, 1], [c + 1.2, 2.3], [c, 2.3]], [0, 0, k]);
    }
    if (++i % 6 === 0) await breathe();
  }
}

/** Trees, palms and low hills all around, so that no edge of the world is bare. */
export function tree(s: Shape, x: number, z: number, high: number, wide: number, seed: number, fine = true): void {
  const random = rng(seed);
  s.at(x, QUAY, z, random() * 6);
  s.bar({ color: 0x3a3026, kind: KIND.timber }, [0, -0.1, 0], [(random() - 0.5) * 0.5, high * 0.55, 0], 0.22);
  const leaf: Paint = { color: [0x2c3d1a, 0x26361a, 0x354a20][Math.floor(random() * 3)]!, kind: KIND.leaf, gloss: 0.3 };
  // boughs, and round each of them a cloud of separate leaves
  const boughs = fine ? 15 : 8, leaves = fine ? 34 : 11;
  for (let i = 0; i < boughs; i++) {
    const a = random() * 6.283, r = Math.sqrt(random()) * wide * 0.42, y = high * (0.56 + random() * 0.4 * (1 - (r / wide) * 0.9));
    const c: V3 = [Math.cos(a) * r, y, Math.sin(a) * r];
    if (fine) s.bar({ color: 0x3a3026, kind: KIND.timber }, [0, high * 0.45, 0], c, 0.06);
    const round = wide * (0.13 + random() * 0.09);
    for (let k = 0; k < leaves; k++) {
      const [u, v, w] = [random() * 2 - 1, random() * 2 - 1, random() * 2 - 1];
      const d = (round * (0.55 + random() * 0.6)) / Math.max(0.3, Math.hypot(u, v, w));
      const o: V3 = [c[0] + u * d, c[1] + v * d * 0.75, c[2] + w * d];
      const size = (fine ? 0.13 : 0.4) * (0.7 + random() * 0.6), b = random() * 6.283, t = (random() - 0.5) * size * 1.4;
      const [x1, z1] = [Math.cos(b) * size, Math.sin(b) * size];
      s.quad(leaf, [o[0] - x1 * 1.5, o[1] - t, o[2] - z1 * 1.5], [o[0] + z1 * 0.7, o[1] - size * 0.3, o[2] - x1 * 0.7], [o[0] + x1 * 1.5, o[1] + t - size * 0.5, o[2] + z1 * 1.5], [o[0] - z1 * 0.7, o[1] + size * 0.3, o[2] + x1 * 0.7]);
    }
  }
}
export function palm(s: Shape, x: number, z: number, high: number, seed: number): void {
  const random = rng(seed);
  s.at(x, QUAY, z, random() * 6);
  const lean = 0.8 + random();
  const trunk: Paint = { color: 0x54483a, kind: KIND.timber };
  let last: V3 = [0, 0, 0];
  for (let i = 1; i <= 5; i++) {
    const next: V3 = [lean * (i / 5) ** 2, (high * i) / 5, 0];
    s.bar(trunk, last, next, 0.24 - i * 0.02);
    last = next;
  }
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * 6.283 + random() * 0.3, up = 0.5 + random() * 0.6, len = 2.3 + random() * 0.8;
    let p: V3 = last;
    for (let k = 1; k <= 4; k++) {
      const q: V3 = [last[0] + Math.cos(a) * len * (k / 4), last[1] + up * (k / 4) * 1.5 - 2.4 * (k / 4) ** 2, Math.sin(a) * len * (k / 4)];
      const half = [0.32, 0.42, 0.36, 0.1][k - 1]!, was = k === 1 ? 0.06 : [0.32, 0.42, 0.36][k - 2]!;
      const [sx, sz] = [-Math.sin(a), Math.cos(a)];
      for (const m of [-1, 1]) s.quad({ color: 0x33471f, kind: KIND.leaf, gloss: 0.4 }, p, [p[0] + sx * was * m, p[1] - was * 0.6, p[2] + sz * was * m], [q[0] + sx * half * m, q[1] - half * 0.6, q[2] + sz * half * m], q);
      p = q;
    }
  }
}
