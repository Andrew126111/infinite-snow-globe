import { rng } from '../../core/math';
import { Mesher } from './mesher';
import { STREET, type StreetSpace, TOWER } from './space';
import { buildTower } from '../newyork/tower';

export const WALLS = ['brickA', 'brickB', 'brickC', 'plasterA', 'plasterB', 'plasterC', 'stone'] as const;
export type MaterialKey = (typeof WALLS)[number] | 'trim' | 'iron' | 'slate' | 'door' | 'glass' | 'snow' | 'skylight' | 'sign' | 'cloth' | 'mural';

/** A stretch of street: one mesh per material. */
export type Chunk = Partial<Record<MaterialKey, Mesher>>;
export type Part = 'core' | 'far' | 'near';

export interface Building {
  side: -1 | 1;
  /** z range, z0 < z1 */
  z0: number;
  z1: number;
  depth: number;
  height: number;
}

export interface StreetPlan {
  chunks: { part: Part; z: number; chunk: Chunk }[];
  buildings: Building[];
  /** centres of the upper windows, for tapping */
  windows: { side: -1 | 1; z: number; y: number; w: number; h: number; seed: number }[];
  /** free ends of the lowest fire escape landings, where people can stand */
  landings: { side: -1 | 1; z: number; y: number }[];
  /** where the hero window is: x, y of the sill, z centre */
  hero: { z: number; sill: number; w: number; h: number };
}

/** The apartment you will fly into. Third floor, left side. */
export const HERO = { z: -168, w: 1.7, h: 1.95, width: 12, floor: STREET.groundFloor + STREET.storey };
/** Gap in the far row where a side street crosses. */
export const CROSSING = { z: -70, half: 6 };

export const SHOP_SIGNS = ['HOLLOWAY & SON  CLOCKS', 'Café Solstice', 'THE PAPER MOON  STATIONERS', 'Bakery', 'LODESTAR RECORDS', 'Pharmacy', 'M. Okafor  Tailor', 'SAND & GLASS', 'Night Books', 'FERN HOUSE  FLORIST'];

interface Style {
  wall: MaterialKey;
  kind: 'brick' | 'plaster' | 'stone';
  bay: number;
  windowW: number;
  windowH: number;
}

/** A glazed box on a flat roof with a stairwell light burning under it. Only seen from above, or from below when the street folds. */
function skylight(get: (k: MaterialKey) => Mesher, s: number, o: number, y: number, random: () => number): void {
  const w = 0.8 + random() * 0.9;
  const d = 0.6 + random() * 0.5;
  get('iron').box(s - w - 0.1, s + w + 0.1, y, y + 0.72, o - d - 0.1, o + d + 0.1, 'bt');
  get('skylight').quad([s - w, y + 0.74, o + d], [s + w, y + 0.74, o + d], [s + w, y + 0.74, o - d], [s - w, y + 0.74, o - d], [0, 1, 0], [0, 0, w * 2, 0, w * 2, d * 2, 0, d * 2]);
}

/** Hands out one mesh builder per material, set up for a house at this distance from the globe's middle. */
const meshers = (chunk: Chunk, home: number) => (k: MaterialKey): Mesher => {
  const m = (chunk[k] ??= new Mesher());
  m.home = home;
  return m;
};

/**
 * Plans and builds both rows of houses. Every house gets its own width, height, style, roof, shop
 * and wear from the seed, so no two are copies.
 *
 * Windows are real openings: the wall is built around them, the frame sits back in the brickwork,
 * and there is a sill that has collected snow. Rooms behind the glass are drawn by the glass shader.
 */
export async function planStreet(space: StreetSpace, seed: number, litChance: number, snow: boolean, breathe: () => Promise<void>): Promise<StreetPlan> {
  const random = rng(seed);
  const plan: StreetPlan = { chunks: [], buildings: [], windows: [], landings: [], hero: { z: HERO.z, sill: HERO.floor + 0.62, w: HERO.w, h: HERO.h } };
  const chunkAt = (part: Part, z: number): Chunk => {
    const key = part === 'core' ? 0 : part === 'near' ? 1 : 2 + Math.floor(-z / 50);
    let c = plan.chunks.find((x) => x.z === key);
    if (!c) plan.chunks.push((c = { part, z: key, chunk: {} }));
    return c.chunk;
  };

  const styles = (k: number): Style => {
    const r = random();
    if (r < 0.52) return { wall: WALLS[(k * 7 + Math.floor(random() * 3)) % 3]!, kind: 'brick', bay: 2.5 + random() * 0.5, windowW: 1.08 + random() * 0.2, windowH: 1.75 + random() * 0.2 };
    if (r < 0.84) return { wall: WALLS[3 + ((k * 5 + Math.floor(random() * 3)) % 3)]!, kind: 'plaster', bay: 2.4 + random() * 0.6, windowW: 1.0 + random() * 0.2, windowH: 1.85 + random() * 0.25 };
    return { wall: 'stone', kind: 'stone', bay: 2.9 + random() * 0.5, windowW: 1.35 + random() * 0.25, windowH: 1.9 + random() * 0.15 };
  };

  let serial = 0;
  const row = async (side: -1 | 1, from: number, to: number, part: Part): Promise<void> => {
    let z = from;
    while (z > to + 0.1) {
      const left = z - to;
      const isHero = part === 'far' && side < 0 && z <= HERO.z + HERO.width / 2 + 0.01 && z > HERO.z;
      let w = 8.5 + random() * 6.5;
      if (left < 17) w = left > 13 ? left / 2 : left;
      if (part === 'far' && side < 0 && z > HERO.z + HERO.width / 2 + 0.01) {
        const gap = z - (HERO.z + HERO.width / 2);
        if (gap < w + 7) w = gap < 15.5 ? gap : gap / 2;
      }
      if (isHero) w = HERO.width;
      const floors = isHero ? 5 : part === 'core' ? 3 + Math.floor(random() * 3) : 4 + Math.floor(random() * 3);
      const style: Style = isHero ? { wall: 'brickB', kind: 'brick', bay: 2.4, windowW: 1.2, windowH: 1.95 } : styles(serial);
      await house(side, z - w, z, floors, style, part, isHero);
      z -= w;
      serial++;
      await breathe();
    }
  };

  async function house(side: -1 | 1, z0: number, z1: number, floors: number, style: Style, part: Part, hero: boolean): Promise<void> {
    const chunk = chunkAt(part, (z0 + z1) / 2);
    const get = meshers(chunk, Math.hypot(14, (z0 + z1) / 2));
    const W = z1 - z0;
    const depth = part === 'core' ? 9.5 + random() * 2 : 12;
    const H = STREET.groundFloor + floors * STREET.storey - 0.2;
    const shade = 0.78 + random() * 0.34;
    plan.buildings.push({ side, z0, z1, depth, height: H + 0.8 });

    /** Points all meshers at one face of the house. s = 0 at its left edge when you look at it. */
    const face = (which: 'front' | 'back' | 'sideA' | 'sideB'): void => {
      const x = side * STREET.front;
      const xb = side * (STREET.front + depth);
      const setup = {
        front: { origin: [x, 0, side < 0 ? z1 : z0], s: [0, 0, side < 0 ? -1 : 1], o: [-side, 0, 0] },
        back: { origin: [xb, 0, side < 0 ? z0 : z1], s: [0, 0, side < 0 ? 1 : -1], o: [side, 0, 0] },
        sideA: { origin: [Math.min(x, xb), 0, z1], s: [1, 0, 0], o: [0, 0, 1] },
        sideB: { origin: [Math.max(x, xb), 0, z0], s: [-1, 0, 0], o: [0, 0, -1] },
      }[which] as { origin: [number, number, number]; s: [number, number, number]; o: [number, number, number] };
      for (const k of KEYS) {
        const m = get(k);
        m.origin = setup.origin;
        m.sDir = setup.s;
        m.oDir = setup.o;
        m.shade = (WALLS as readonly string[]).includes(k) ? shade : 1;
      }
    };
    const wall = get(style.wall);
    const trim = get(style.kind === 'brick' ? 'stone' : style.wall);
    const paint = get('trim');
    const white = get('snow');
    const addSnow = (...a: Parameters<Mesher['snow']>): void => {
      if (snow) white.snow(...a);
    };

    const window = (s0: number, s1: number, y0: number, y1: number, lit: number, fancy: boolean, front: boolean, tagSeed = random()): void => {
      const w = s1 - s0;
      const h = y1 - y0;
      const D = 0.24;
      // the thickness of the wall
      wall.quad([s0, y0, 0], [s0, y0, -D], [s0, y1, -D], [s0, y1, 0], [1, 0, 0], [0, y0, D, y0, D, y1, 0, y1], [0.8, 0.45, 0.45, 0.8]);
      wall.quad([s1, y0, 0], [s1, y0, -D], [s1, y1, -D], [s1, y1, 0], [-1, 0, 0], [0, y0, D, y0, D, y1, 0, y1], [0.8, 0.45, 0.45, 0.8]);
      wall.quad([s0, y1, 0], [s1, y1, 0], [s1, y1, -D], [s0, y1, -D], [0, -1, 0], [s0, 0, s1, 0, s1, D, s0, D], [0.55, 0.55, 0.3, 0.3]);
      // painted frame with a cross bar; sash windows sit slightly in front at the top
      const f = 0.055;
      const a = -D + 0.02;
      const b = -D + 0.085;
      paint.box(s0, s0 + f, y0, y1, a, b, 'ktb', 0.8);
      paint.box(s1 - f, s1, y0, y1, a, b, 'ktb', 0.8);
      paint.box(s0 + f, s1 - f, y0, y0 + f * 1.3, a, b, 'klr', 0.9);
      paint.box(s0 + f, s1 - f, y1 - f, y1, a, b, 'klr', 0.7);
      const meet = y0 + h * (style.kind === 'plaster' ? 0.68 : 0.5);
      paint.box(s0 + f, s1 - f, meet - 0.025, meet + 0.025, a, b + 0.015, 'klr', 0.9);
      if (style.kind !== 'stone') paint.box((s0 + s1) / 2 - 0.018, (s0 + s1) / 2 + 0.018, style.kind === 'plaster' ? y0 + f : meet, y1 - f, a, b - 0.015, 'ktb', 0.85);
      const glass = get('glass');
      glass.tag = [tagSeed, lit, w, h];
      glass.quad([s0, y0, a + 0.02], [s1, y0, a + 0.02], [s1, y1, a + 0.02], [s0, y1, a + 0.02], [0, 0, 1], [-w / 2, 0, w / 2, 0, w / 2, h, -w / 2, h]);
      // sill and head
      trim.box(s0 - 0.09, s1 + 0.09, y0 - 0.11, y0, -D, 0.1, 'k');
      if (random() < 0.94) addSnow(s0 - 0.07, s1 + 0.07, y0, -D + 0.06, 0.1, 0.05 + random() * 0.05, random);
      if (!front) return;
      if (style.kind === 'brick') trim.box(s0 - 0.12, s1 + 0.12, y1, y1 + 0.24, -0.02, 0.035, 'k');
      else {
        const o = 0.05;
        trim.box(s0 - 0.14, s0, y0, y1 + 0.12, 0, o, 'kb');
        trim.box(s1, s1 + 0.14, y0, y1 + 0.12, 0, o, 'kb');
        trim.box(s0, s1, y1, y1 + 0.12, 0, o, 'klr');
        if (fancy) {
          trim.moulding(s0 - 0.2, s1 + 0.2, y1 + 0.12, 0, [[o, 0], [0.07, 0.06], [0.17, 0.1], [0.18, 0.17], [0, 0.2]]);
          addSnow(s0 - 0.19, s1 + 0.19, y1 + 0.31, 0, 0.17, 0.05, random, 4);
        }
      }
    };

    const facade = async (front: boolean, gable?: 'sideA' | 'sideB'): Promise<void> => {
      face(gable ?? (front ? 'front' : 'back'));
      const W = gable ? depth : z1 - z0;
      const bays = Math.max(2, Math.round(W / style.bay));
      const bw = W / bays;
      const ww = Math.min(style.windowW, bw * 0.56);
      const y0 = front ? STREET.groundFloor : 0.0;
      const rows = front ? floors : floors + 1;
      for (let f = 0; f < rows; f++) {
        const base = front ? y0 + f * STREET.storey : f === 0 ? 0 : STREET.groundFloor + (f - 1) * STREET.storey;
        const top = f === rows - 1 ? H : front ? base + STREET.storey : f === 0 ? STREET.groundFloor : base + STREET.storey;
        const sill = base + 0.72;
        const head = Math.min(sill + style.windowH * (f === rows - 1 ? 0.88 : 1), top - 0.35);
        for (let i = 0; i < bays; i++) {
          const c = (i + 0.5) * bw;
          const isHero = hero && front && f === 1 && i === Math.floor(bays / 2);
          let s0 = c - ww / 2;
          let s1 = c + ww / 2;
          let y = sill;
          let yt = head;
          if (isHero) {
            // left open: the camera goes through here, so there is no glass and no frame
            const hs = side < 0 ? z1 - HERO.z : HERO.z - z0;
            s0 = hs - HERO.w / 2;
            s1 = hs + HERO.w / 2;
            y = HERO.floor + 0.62;
            yt = y + HERO.h;
          }
          const shadeTop = f === rows - 1 ? 0.8 : 1;
          wall.wall(i * bw, s0, base, top, 0, 1, shadeTop);
          wall.wall(s1, (i + 1) * bw, base, top, 0, 1, shadeTop);
          wall.wall(s0, s1, base, y, 0, 1, 0.86);
          wall.wall(s0, s1, yt, top, 0, 0.92, shadeTop);
          if (isHero) {
            const D = 0.3;
            wall.quad([s0, y, 0], [s0, y, -D], [s0, yt, -D], [s0, yt, 0], [1, 0, 0], [0, y, D, y, D, yt, 0, yt]);
            wall.quad([s1, y, 0], [s1, y, -D], [s1, yt, -D], [s1, yt, 0], [-1, 0, 0], [0, y, D, y, D, yt, 0, yt]);
            wall.quad([s0, yt, 0], [s1, yt, 0], [s1, yt, -D], [s0, yt, -D], [0, -1, 0], [s0, 0, s1, 0, s1, D, s0, D]);
            trim.box(s0 - 0.12, s1 + 0.12, y - 0.12, y, -D, 0.14, 'k');
            trim.box(s0 - 0.14, s1 + 0.14, yt, yt + 0.28, -0.02, 0.05, 'k');
            addSnow(s0 - 0.1, s1 + 0.1, y, 0.0, 0.14, 0.07, random);
            space.addGlow(side, HERO.z - HERO.w / 2, HERO.z + HERO.w / 2, y, yt, 2.4, 1.35, 0.6);
            continue;
          }
          const seedW = random();
          // lights cluster: some households are up, most of the street is asleep
          const awake = random() < litChance * (0.55 + 0.9 * Math.abs(Math.sin(serial * 3.7 + f * 1.3)));
          const lit = awake ? 0.55 + random() * 0.95 : 0;
          window(s0, s1, y, yt, lit, front && (f === 0 || style.kind === 'stone'), front, seedW);
          if (front && lit > 0) {
            const zc = side < 0 ? z1 - c : z0 + c;
            const warm = 0.42 + seedW * 0.3;
            space.addGlow(side, zc - ww / 2, zc + ww / 2, y, yt, lit * 1.5, lit * warm * 1.5, lit * warm * warm * 1.05);
          }
          if (front) plan.windows.push({ side, z: side < 0 ? z1 - c : z0 + c, y: (y + yt) / 2, w: ww, h: yt - y, seed: Math.fround(seedW) });
          // the odd air conditioner or flower box
          if (front && style.kind === 'brick' && random() < 0.1) {
            get('trim').box(s0 + 0.12, s1 - 0.12, y, y + 0.42, -0.1, 0.42, 'k', 0.7);
            addSnow(s0 + 0.13, s1 - 0.13, y + 0.42, -0.05, 0.42, 0.13, random);
          } else if (front && style.kind === 'plaster' && f < 2 && random() < 0.3) balcony(s0 - 0.3, s1 + 0.3, base + 0.12);
        }
        // string course between floors
        if (front && (style.kind !== 'brick' || f === 0)) {
          trim.moulding(0, W, base - 0.02, 0, [[0, -0.1], [0.05, -0.08], [0.09, 0], [0.09, 0.06], [0, 0.09]], false);
          addSnow(0, W, base + 0.05, 0, 0.09, 0.03, random, 4);
        }
        await breathe();
      }
    };

    /** Blank wall at the crossing: a staircase with small windows, and an old painted advertisement. */
    const corner = (which: 'sideA' | 'sideB'): void => {
      const streetAtStart = side > 0 === (which === 'sideA');
      const stairs = depth * 0.27;
      const s = (a: number): number => (streetAtStart ? a : depth - a); // measured from the street
      const span = (a: number, b: number, y0: number, y1: number, a0 = 1, a1 = 1): void => wall.wall(Math.min(s(a), s(b)), Math.max(s(a), s(b)), y0, y1, 0, a0, a1);
      span(0, depth - stairs, 0, H, 0.6, 0.85);
      const w0 = depth - stairs * 0.72;
      const w1 = w0 + 0.95;
      span(depth - stairs, w0, 0, H, 0.6, 0.85);
      span(w1, depth, 0, H, 0.6, 0.85);
      let y = 0;
      for (let f = 0; f <= floors; f++) {
        const sill = (f === 0 ? 1.6 : STREET.groundFloor + (f - 1) * STREET.storey + 1.9) + (f % 2) * 0.25;
        const head = sill + 1.25;
        if (head > H - 0.4) break;
        span(w0, w1, y, sill);
        window(Math.min(s(w0), s(w1)), Math.max(s(w0), s(w1)), sill, head, random() < 0.6 ? 0.5 + random() * 0.6 : 0, false, false);
        y = head;
      }
      span(w0, w1, y, H);
      const m = get('mural');
      const width = depth - stairs - 1.5;
      const top = Math.min(H - 1.1, 5 + width * 1.15);
      const a = Math.min(s(0.8), s(0.8 + width));
      m.quad([a, top - width * 1.15, 0.012], [a + width, top - width * 1.15, 0.012], [a + width, top, 0.012], [a, top, 0.012], [0, 0, 1], side > 0 ? [0, 0, 0.5, 0, 0.5, 1, 0, 1] : [0.5, 0, 1, 0, 1, 1, 0.5, 1]);
      if (random() < 0.8) get('iron').rod([s(0.3), 0.3, 0.09], [s(0.3), H, 0.09], 0.05, 7);
    };

    const balcony = (s0: number, s1: number, y: number): void => {
      const iron = get('iron');
      trim.box(s0, s1, y - 0.14, y, 0, 0.62, 'k');
      addSnow(s0, s1, y, 0, 0.6, 0.09, random);
      iron.box(s0, s1, y + 0.92, y + 0.955, 0.56, 0.6, '');
      iron.box(s0, s0 + 0.03, y + 0.92, y + 0.955, 0, 0.6, '');
      iron.box(s1 - 0.03, s1, y + 0.92, y + 0.955, 0, 0.6, '');
      const n = Math.round((s1 - s0) / 0.12);
      for (let i = 0; i <= n; i++) {
        const s = s0 + ((s1 - s0) * i) / n;
        iron.box(s - 0.008, s + 0.008, y, y + 0.93, 0.57, 0.586, 'tbk');
      }
      for (const s of [s0, s1 - 0.016]) for (let o = 0.1; o < 0.55; o += 0.12) iron.box(s, s + 0.016, y, y + 0.93, o, o + 0.016, 'tb');
      addSnow(s0, s1, y + 0.955, 0.55, 0.61, 0.03, random, 4);
    };

    const fireEscape = (s0: number, s1: number): void => {
      const iron = get('iron');
      for (let f = 1; f < floors; f++) {
        const y = STREET.groundFloor + f * STREET.storey + 0.42;
        iron.box(s0, s1, y - 0.05, y, 0.02, 1.05, '', 0.9);
        addSnow(s0, s1, y, 0.05, 1.02, 0.07, random);
        for (const h of [0.5, 0.95]) {
          iron.box(s0, s1, y + h, y + h + 0.03, 1.02, 1.05, 'k');
          for (const s of [s0, s1 - 0.03]) iron.box(s, s + 0.03, y + h, y + h + 0.03, 0, 1.05, 'k');
        }
        const n = Math.round((s1 - s0) / 0.24);
        for (let i = 0; i <= n; i++) iron.box(s0 + ((s1 - s0 - 0.02) * i) / n, s0 + ((s1 - s0 - 0.02) * i) / n + 0.02, y, y + 0.95, 1.025, 1.045, 'tbk');
        for (const s of [s0 + 0.1, s1 - 0.13]) iron.rod([s, y - 0.05, 1.0], [s, y - 0.8, 0.02], 0.018, 4);
        if (f < floors - 1) {
          // stairs up to the next landing, alternating direction
          const flip = f % 2 === 0;
          const a = flip ? s0 + 0.5 : s1 - 0.5;
          const b = flip ? s1 - 0.9 : s0 + 0.9;
          for (const o of [0.35, 0.85]) iron.rod([a, y, o], [b, y + STREET.storey, o], 0.028, 4);
          for (let i = 1; i < 13; i++) {
            const t = i / 13;
            const s = a + (b - a) * t;
            iron.box(s - 0.1, s + 0.1, y + STREET.storey * t, y + STREET.storey * t + 0.02, 0.35, 0.85, '');
          }
          iron.rod([a, y + 0.85, 0.87], [b, y + STREET.storey + 0.85, 0.87], 0.014, 4);
        }
      }
      // drop ladder
      const y = STREET.groundFloor + STREET.storey + 0.4;
      for (const s of [s0 + 0.25, s0 + 0.65]) iron.rod([s, y, 0.95], [s, y - 2.6, 0.95], 0.02, 4);
      for (let i = 0; i < 8; i++) iron.rod([s0 + 0.25, y - 0.3 - i * 0.3, 0.95], [s0 + 0.65, y - 0.3 - i * 0.3, 0.95], 0.011, 4);
    };

    const groundFloor = (): void => {
      face('front');
      const G = STREET.groundFloor;
      const K = STREET.kerb;
      const shop = !hero && random() < 0.62;
      if (shop) {
        const front = get(random() < 0.5 ? 'trim' : 'door');
        const doorAt = random() < 0.5 ? 0.9 : W - 2.1;
        const open = random() < (snow ? 0.86 : 0.34); // on New Year's Eve nearly every shop is still lit
        // piers at the ends, stall riser below the glass, fascia board above
        wall.wall(0, 0.5, 0, G, 0, 0.62, 1);
        wall.wall(W - 0.5, W, 0, G, 0, 0.62, 1);
        const pieces: [number, number, boolean][] = doorAt < W / 2 ? [[0.5, 0.9, false], [0.9, 2.1, true], [2.1, W - 0.5, false]] : [[0.5, doorAt, false], [doorAt, doorAt + 1.2, true], [doorAt + 1.2, W - 0.5, false]];
        for (const [a, b, isDoor] of pieces) {
          if (b - a < 0.15) continue;
          if (isDoor) {
            front.box(a, a + 0.1, K, 3.0, -0.7, 0.03, 'ktb', 0.8);
            front.box(b - 0.1, b, K, 3.0, -0.7, 0.03, 'ktb', 0.8);
            front.wall(a + 0.1, b - 0.1, 2.5, 3.0, -0.6, 0.5);
            const glass = get('glass');
            glass.tag = [random(), (open ? 1 : 0.1) + 10, 1, 2.3];
            glass.quad([a + 0.22, 0.7, -0.6], [b - 0.22, 0.7, -0.6], [b - 0.22, 2.4, -0.6], [a + 0.22, 2.4, -0.6], [0, 0, 1], [-0.4, 0, 0.4, 0, 0.4, 1.7, -0.4, 1.7]);
            front.box(a + 0.1, b - 0.1, K, 0.7, -0.68, -0.58, 'klr', 0.7);
            front.box(a + 0.1, a + 0.22, 0.7, 2.5, -0.68, -0.58, 'ktb', 0.7);
            front.box(b - 0.22, b - 0.1, 0.7, 2.5, -0.68, -0.58, 'ktb', 0.7);
            trim.box(a, b, 0, K + 0.06, -0.7, 0.18, 'k', 0.8);
          } else {
            front.box(a, b, K, 0.72, -0.12, 0.05, 'k', 0.8);
            trim.box(a - 0.02, b + 0.02, 0.72, 0.78, -0.12, 0.1, 'k');
            addSnow(a, b, 0.78, -0.06, 0.1, 0.06, random);
            const n = Math.max(1, Math.round((b - a) / 1.7));
            for (let i = 0; i < n; i++) {
              const p = a + ((b - a) * i) / n;
              const q = a + ((b - a) * (i + 1)) / n;
              const glass = get('glass');
              const lit = open ? 1.1 + random() * 0.5 : random() < 0.4 ? 0.16 : 0.03;
              glass.tag = [random(), 10 + lit, q - p, 2.25];
              glass.quad([p, 0.78, -0.08], [q, 0.78, -0.08], [q, 3.03, -0.08], [p, 3.03, -0.08], [0, 0, 1], [-(q - p) / 2, 0, (q - p) / 2, 0, (q - p) / 2, 2.25, -(q - p) / 2, 2.25]);
              front.box(p - 0.035, p + 0.035, 0.78, 3.03, -0.1, 0.0, 'ktb', 0.8);
            }
            if (open) {
              const za = side < 0 ? z1 - b : z0 + a;
              space.addGlow(side, za, za + (b - a), 0.8, 3.0, 2.3, 1.45, 0.72);
            }
          }
        }
        // sign board
        front.box(0.4, W - 0.4, 3.03, 3.72, -0.08, 0.1, 'k');
        const sign = get('sign');
        const which = serial % SHOP_SIGNS.length;
        const sw = Math.min(W - 1.4, 5.6);
        const v0 = 1 - (which + 1) / SHOP_SIGNS.length;
        const v1 = 1 - which / SHOP_SIGNS.length;
        sign.quad([W / 2 - sw / 2, 3.09, 0.104], [W / 2 + sw / 2, 3.09, 0.104], [W / 2 + sw / 2, 3.66, 0.104], [W / 2 - sw / 2, 3.66, 0.104], [0, 0, 1], [0, v0, 1, v0, 1, v1, 0, v1]);
        trim.moulding(0.3, W - 0.3, 3.72, 0, [[0.1, 0], [0.2, 0.06], [0.24, 0.16], [0, 0.22]]);
        addSnow(0.32, W - 0.32, 3.93, 0, 0.23, 0.1, random);
        wall.wall(0.5, W - 0.5, 3.03, G, 0, 0.9);
        if (random() < 0.5) awning(0.6, W - 0.6);
      } else {
        // front door up some steps, windows beside it
        const c = hero ? 1.6 : W * (random() < 0.5 ? 0.28 : 0.72);
        const d0 = c - 0.6;
        const d1 = c + 0.6;
        wall.wall(0, d0, 0, G, 0, 0.6, 1);
        wall.wall(d0, d1, 3.15, G, 0, 1);
        const door = get('door');
        const D = 0.3;
        wall.quad([d0, 0, 0], [d0, 0, -D], [d0, 3.15, -D], [d0, 3.15, 0], [1, 0, 0], [0, 0, D, 0, D, 3.15, 0, 3.15], [0.6, 0.4, 0.4, 0.7]);
        wall.quad([d1, 0, 0], [d1, 0, -D], [d1, 3.15, -D], [d1, 3.15, 0], [-1, 0, 0], [0, 0, D, 0, D, 3.15, 0, 3.15], [0.6, 0.4, 0.4, 0.7]);
        door.wall(d0, d1, 0.5, 2.62, -D, 0.75);
        for (const [a, b, y, t] of [[0.14, 0.54, 0.75, 1.35], [0.66, 1.06, 0.75, 1.35], [0.14, 0.54, 1.5, 2.45], [0.66, 1.06, 1.5, 2.45]] as const) door.box(d0 + a, d0 + b, y, t, -D, -D + 0.025, 'k', 0.9);
        const glass = get('glass');
        glass.tag = [random(), 0.9, 1.2, 0.5];
        glass.quad([d0, 2.68, -D], [d1, 2.68, -D], [d1, 3.15, -D], [d0, 3.15, -D], [0, 0, 1], [-0.6, 0, 0.6, 0, 0.6, 0.47, -0.6, 0.47]);
        trim.box(d0 - 0.22, d0, 0.3, 3.2, 0, 0.12, 'kb');
        trim.box(d1, d1 + 0.22, 0.3, 3.2, 0, 0.12, 'kb');
        trim.moulding(d0 - 0.32, d1 + 0.32, 3.2, 0, [[0.12, 0], [0.16, 0.1], [0.34, 0.16], [0.36, 0.28], [0, 0.34]]);
        addSnow(d0 - 0.3, d1 + 0.3, 3.52, 0, 0.35, 0.12, random);
        for (let i = 0; i < 3; i++) {
          trim.box(d0 - 0.25 + i * 0.05, d1 + 0.25 - i * 0.05, i === 0 ? 0 : K + i * 0.13 - 0.02, K + (i + 1) * 0.13, i === 2 ? -D : 0, 1.05 - i * 0.32, 'k', 0.8);
          addSnow(d0 - 0.22 + i * 0.05, d1 + 0.22 - i * 0.05, K + (i + 1) * 0.13, 1.05 - (i + 1) * 0.32, 1.04 - i * 0.32, 0.035, random, 4);
        }
        const rest = W - d1;
        const bays = Math.max(1, Math.round(rest / style.bay));
        const bw = rest / bays;
        const ww = Math.min(style.windowW, bw * 0.55);
        for (let i = 0; i < bays; i++) {
          const cc = d1 + (i + 0.5) * bw;
          const s0 = cc - ww / 2;
          const s1 = cc + ww / 2;
          wall.wall(d1 + i * bw, s0, 0, G, 0, 0.6, 1);
          wall.wall(s1, d1 + (i + 1) * bw, 0, G, 0, 0.6, 1);
          wall.wall(s0, s1, 0, 1.15, 0, 0.6, 0.85);
          wall.wall(s0, s1, 3.1, G, 0, 0.92, 1);
          window(s0, s1, 1.15, 3.1, random() < litChance * 0.7 ? 0.8 : 0, true, true);
        }
      }
      // plinth in darker, wetter stone
      trim.box(0, W, 0, 0.42, 0, 0.05, 'k', 0.55);
      // rain pipe
      if (random() < 0.8) get('iron').rod([W - 0.14, 0.3, 0.09], [W - 0.14, H, 0.09], 0.05, 7);
    };

    const awning = (a: number, b: number): void => {
      const cloth = get('cloth');
      const n = 10;
      for (let i = 0; i < n; i++) {
        const t0 = i / n;
        const t1 = (i + 1) / n;
        const y = (t: number): number => 3.0 - 0.75 * t - 0.12 * Math.sin(t * Math.PI);
        const o = (t: number): number => 0.12 + 1.15 * t;
        cloth.quad([a, y(t0), o(t0)], [b, y(t0), o(t0)], [b, y(t1), o(t1)], [a, y(t1), o(t1)], [0, 0.84, 0.54], [a, t0, b, t0, b, t1, a, t1]);
        cloth.quad([a, y(t0), o(t0)], [b, y(t0), o(t0)], [b, y(t1), o(t1)], [a, y(t1), o(t1)], [0, -0.84, -0.54], [a, t0, b, t0, b, t1, a, t1], [0.5, 0.5, 0.6, 0.6]);
      }
      cloth.box(a, b, 2.03, 2.25, 1.26, 1.275, 'tb');
      for (let i = 0; i < 4; i++) addSnow(a + 0.03, b - 0.03, 2.93 - i * 0.2, 0.15 + i * 0.27, 0.46 + i * 0.27, 0.1, random);
    };

    const roof = (): void => {
      face('front');
      const mansard = style.kind === 'plaster' && !hero && random() < 0.72;
      const top = get('slate');
      if (mansard) {
        trim.moulding(0, W, H, 0, [[0, -0.42], [0.1, -0.36], [0.12, -0.2], [0.34, -0.08], [0.38, 0.04], [0.38, 0.12], [0, 0.14]]);
        addSnow(0, W, H + 0.13, -0.05, 0.37, 0.12, random);
        const y1 = H + 2.5;
        const back = -1.15;
        top.quad([0, H + 0.1, -0.05], [W, H + 0.1, -0.05], [W, y1, back], [0, y1, back], [0, 0.42, 0.907], [0, 0, W, 0, W, 2.7, 0, 2.7]);
        for (const [s, n] of [[0, -1], [W, 1]] as const) wall.quad([s, H, -0.05], [s, H, -depth], [s, y1, -depth], [s, y1, back], [n, 0, 0], [0, 0, depth, 0, depth, 2.5, 1, 2.5]);
        wall.quad([0, H, -depth], [W, H, -depth], [W, y1, -depth], [0, y1, -depth], [0, 0, -1], [0, 0, W, 0, W, 2.5, 0, 2.5]);
        // under snow the roof itself is left out: long flat faces would poke through once the street folds
        if (!snow) top.quad([0, y1, back], [W, y1, back], [W, y1, -depth], [0, y1, -depth], [0, 1, 0], [0, 0, W, 0, W, depth, 0, depth]);
        addSnow(-0.05, W + 0.05, y1 - 0.03, -depth, back + 0.08, 0.42, random, 3);
        const n = Math.max(1, Math.round(W / 4));
        for (let i = 0; i < n; i++) {
          const c = ((i + 0.5) * W) / n;
          const s0 = c - 0.62;
          const s1 = c + 0.62;
          // dormer cheeks, face, little roof
          top.box(s0 - 0.12, s1 + 0.12, H + 0.45, H + 2.05, -1.1, -0.3, 'ktb', 0.8);
          top.box(s0 - 0.22, s1 + 0.22, H + 2.05, H + 2.16, -1.2, -0.12, 'k');
          addSnow(s0 - 0.22, s1 + 0.22, H + 2.16, -1.2, -0.12, 0.2, random);
          const lit = random() < litChance ? 0.9 : 0;
          const glass = get('glass');
          glass.tag = [random(), lit, 0.9, 1.3];
          paint.box(s0 + 0.05, s1 - 0.05, H + 0.6, H + 1.95, -0.32, -0.27, 'k');
          for (const [p, q] of [[s0 + 0.12, c - 0.03], [c + 0.03, s1 - 0.12]] as const)
            glass.quad([p, H + 0.68, -0.262], [q, H + 0.68, -0.262], [q, H + 1.87, -0.262], [p, H + 1.87, -0.262], [0, 0, 1], [p - c, 0, q - c, 0, q - c, 1.2, p - c, 1.2]);
        }
      } else {
        // bracketed cornice and a parapet
        trim.moulding(0, W, H, 0, [[0, -0.7], [0.06, -0.66], [0.07, -0.42], [0.16, -0.36], [0.2, -0.18], [0.46, -0.04], [0.5, 0.1], [0.5, 0.18], [0, 0.22]]);
        for (let s = 0.35; s < W - 0.2; s += 0.62) trim.box(s - 0.07, s + 0.07, H - 0.42, H - 0.05, 0.06, 0.4, 'kt', 0.8);
        addSnow(-0.02, W + 0.02, H + 0.2, 0, 0.5, 0.13, random);
        const P = H + 0.75;
        wall.box(0, W, H, P, -0.28, 0, '', 1);
        wall.box(0, W, H, P, -depth, -depth + 0.28, '', 0.9);
        wall.box(0, 0.28, H, P, -depth + 0.28, -0.28, '', 0.9);
        wall.box(W - 0.28, W, H, P, -depth + 0.28, -0.28, '', 0.9);
        addSnow(-0.02, W + 0.02, P, -0.3, 0.02, 0.13, random);
        addSnow(-0.02, W + 0.02, P, -depth - 0.02, -depth + 0.3, 0.13, random);
        addSnow(0, 0.28, P, -depth + 0.28, -0.28, 0.12, random);
        addSnow(W - 0.28, W, P, -depth + 0.28, -0.28, 0.12, random);
        if (!snow) top.quad([0.2, H + 0.05, -0.2], [W - 0.2, H + 0.05, -0.2], [W - 0.2, H + 0.05, -depth + 0.2], [0.2, H + 0.05, -depth + 0.2], [0, 1, 0], [0, 0, W, 0, W, depth, 0, depth]);
        addSnow(0.28, W - 0.28, H + 0.04, -depth + 0.28, -0.28, 0.38, random, 4);
      }
      if (!mansard && random() < 0.55) skylight(get, W * (0.3 + random() * 0.4), -depth * (0.35 + random() * 0.3), H, random);
      // chimneys with pots
      const base = mansard ? H + 2.4 : H;
      const stacks = 1 + Math.floor(random() * 2);
      for (let i = 0; i < stacks; i++) {
        const s = i === 0 ? 0.55 : W - 1.7;
        const o = -depth * (0.35 + random() * 0.3);
        const h = 1.7 + random() * 0.7;
        wall.box(s, s + 1.2, base, base + h, o - 0.35, o + 0.35, 'b');
        trim.box(s - 0.08, s + 1.28, base + h, base + h + 0.12, o - 0.43, o + 0.43, '');
        for (const p of [0.25, 0.6, 0.95]) get('door').rod([s + p, base + h + 0.1, o], [s + p, base + h + 0.55, o], 0.11, 8);
        addSnow(s - 0.06, s + 1.26, base + h + 0.12, o - 0.42, o + 0.42, 0.14, random);
      }
      // a water tank on legs now and then
      if (!mansard && random() < 0.3) {
        const tank = get('door');
        const s = W * 0.55;
        const o = -depth * 0.62;
        for (const [a, b] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]] as const) get('iron').rod([s + a, base, o + b], [s + a, base + 1.6, o + b], 0.07, 5);
        tank.rod([s, base + 1.55, o], [s, base + 3.7, o], 1.15, 20);
        for (let i = 0; i < 3; i++) addSnow(s - 1.0 + i * 0.25, s + 1.0 - i * 0.25, base + 3.68 + i * 0.12, o - 1.0 + i * 0.25, o + 1.0 - i * 0.25, 0.24, random);
        for (const y of [1.9, 2.5, 3.1]) get('iron').rod([s, base + y, o], [s, base + y + 0.05, o], 1.17, 20);
      }
    };

    await facade(true);
    groundFloor();
    await breathe();
    if (style.kind === 'brick' && floors > 3 && !hero && random() < 0.45) {
      face('front');
      const c = W * (0.35 + random() * 0.3);
      fireEscape(c - 2, c + 2);
      const free = c - 1.1; // the stairs start at the other end
      plan.landings.push({ side, z: side < 0 ? z1 - free : z0 + free, y: STREET.groundFloor + STREET.storey + 0.43 });
    }
    roof();
    await breathe();
    if (part === 'core') await facade(false);
    for (const s of ['sideA', 'sideB'] as const) {
      face(s);
      // the ends of the model are seen from outside the globe, so they get windows; inside a row they are plain
      if (part === 'core' && Math.abs((s === 'sideA' ? z1 : z0) * 1) > STREET.core - 0.2) await facade(false, s);
      else if (part === 'far' && Math.abs(Math.abs((s === 'sideA' ? z1 : z0) - CROSSING.z) - CROSSING.half) < 0.2) corner(s);
      else wall.wall(0, depth, 0, H, 0, 0.6, 0.85);
    }
  }

  const C = STREET.core;
  await row(-1, C, -C, 'core');
  await row(1, C, -C, 'core');
  await row(-1, STREET.zNear, C, 'near');
  await row(1, STREET.zNear, C, 'near');
  for (const side of [-1, 1] as const) {
    await row(side, -C, CROSSING.z + CROSSING.half, 'far');
    await row(side, CROSSING.z - CROSSING.half, STREET.zFar, 'far');
  }
  // the next streets over: simple blocks, only ever seen from above or when the street folds
  for (const side of [-1, 1] as const)
    for (const x0 of [26, 40]) {
      let z = STREET.zNear;
      while (z > STREET.zFar + 14) {
        const w = 9 + random() * 9;
        const h = 10 + random() * 9;
        const deep = 9 + random() * 2;
        if (Math.abs(z - w / 2 - CROSSING.z) > CROSSING.half + w / 2) {
          const chunk = chunkAt(z > -30 ? 'near' : 'far', z - w / 2);
          const get = meshers(chunk, Math.hypot(x0 + deep / 2, z - w / 2));
          const key = WALLS[Math.floor(random() * 3)]!;
          for (const k of [key, 'snow', 'glass', 'skylight', 'iron'] as const) {
            const m = get(k);
            m.origin = [0, 0, 0];
            m.sDir = [0, 0, 1];
            m.oDir = [1, 0, 0];
            m.shade = 0.8;
          }
          const a = side > 0 ? x0 : -x0 - deep;
          get(key).box(z - w, z, 0, h, a, a + deep, snow ? 'bt' : 'b', 0.8);
          if (snow) get('snow').snow(z - w, z, h - 0.02, a, a + deep, 0.4, random, 3);
          const s = z - w * (0.2 + random() * 0.6);
          if (random() < 0.7) skylight(get, z - w * (0.25 + random() * 0.5), a + deep * (0.3 + random() * 0.4), h, random);
          get(key).box(s - 0.6, s + 0.6, h, h + 1.6, a + deep * 0.4, a + deep * 0.4 + 0.8, 'b');
          // a few lit windows on the ends, so the blocks are alive from above
          for (let f = 1; f * 3.2 < h - 2; f++)
            for (let i = 0; i < 3; i++) {
              if (random() > 0.45) continue;
              const glass = get('glass');
              const o = a + deep * (0.2 + i * 0.3);
              glass.tag = [random(), 0.9, 1.2, 1.7];
              glass.quad([z + 0.02, f * 3.2, o - 0.6], [z + 0.02, f * 3.2, o + 0.6], [z + 0.02, f * 3.2 + 1.7, o + 0.6], [z + 0.02, f * 3.2 + 1.7, o - 0.6], [1, 0, 0], [-0.6, 0, 0.6, 0, 0.6, 1.7, -0.6, 1.7]);
            }
        }
        z -= w + (random() < 0.3 ? 4 : 0);
        await breathe();
      }
    }
  if (snow) await buildTower(meshers(chunkAt('far', TOWER.z), -TOWER.z));
  space.finishGlow();
  return plan;
}

const KEYS: readonly MaterialKey[] = [...WALLS, 'trim', 'iron', 'slate', 'door', 'glass', 'snow', 'skylight', 'sign', 'cloth', 'mural'];
