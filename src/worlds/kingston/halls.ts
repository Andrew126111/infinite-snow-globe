import { SphereGeometry } from 'three/webgpu';
import { clamp, rng } from '../../core/math';
import { terrain, TOWER } from './plan';
import { TOWN } from './town';
import type { Builder, Key, Opening } from './masonry';
import { row } from './masonry';

type Side = 'n' | 's' | 'e' | 'w';
interface Box { x0: number; x1: number; z0: number; z1: number }

/** Chooses one wall of a block. North is +x, east is +z. */
function side(b: Builder, r: Box, s: Side): Builder {
  if (s === 'w') return b.face(r.x0, r.z0, r.x1, r.z0);
  if (s === 'e') return b.face(r.x1, r.z1, r.x0, r.z1);
  if (s === 'n') return b.face(r.x1, r.z0, r.x1, r.z1);
  return b.face(r.x0, r.z1, r.x0, r.z0);
}
const home = (r: Box): number => Math.max(50, Math.hypot(Math.max(r.x0, -r.x1, 0), Math.max(r.z0, -r.z1, 0)));

type Plan = Partial<Record<Side, (width: number) => Opening[]>>;
/** Four walls with openings, a cornice, and a flat snowy roof unless `roof` is false. */
function mass(b: Builder, r: Box, key: Key, h: number, plan: Plan, o: { roof?: boolean; cornice?: boolean; ridge?: Partial<Record<Side, number>> } = {}): void {
  for (const s of ['n', 's', 'e', 'w'] as const) {
    side(b, r, s);
    const w = b.width;
    const ridge = o.ridge?.[s];
    b.wall(key, 0, w, -0.5, h, plan[s]?.(w) ?? [], 0, ridge ? { peak: w / 2, ridge } : undefined);
    if (ridge) b.coping(0, w, h, ridge);
    else if (o.cornice ?? true) b.m('dressed').box(-0.1, w + 0.1, h - 0.55, h - 0.3, 0, 0.14, 'k');
  }
  if (o.roof ?? true) b.flatRoof(r.x0, r.x1, r.z0, r.z1, h);
}
/** Rows of the same window, centred on a wall. */
const grid = (gap: number, margin: number, rows: readonly Omit<Opening, 's'>[], skip: (s: number) => boolean = () => false) => (w: number): Opening[] => {
  const n = Math.max(1, Math.floor((w - margin * 2) / gap) + 1);
  const from = (w - (n - 1) * gap) / 2;
  return rows.flatMap((r) => row(n, from, gap, r)).filter((o) => !skip(o.s));
};
const sash = (y: number, w = 1.1, h = 1.75): Omit<Opening, 's'> => ({ y, w, h, bars: [2, 4], trim: 0.1 });

export async function halls(b: Builder, rest: () => Promise<void>): Promise<void> {
  for (const build of [dunning, richardson, ellis, jeffery, douglas, ontario, grant, tower, kingston, jduc, beyond]) {
    build(b);
    await rest();
  }
  await town(b, rest);
}

/** Dunning Hall, 1960: a plain flat block; smooth stone strips from ground to roof, four rows of small white sashes. */
function dunning(b: Builder): void {
  const main = { x0: -87, x1: -38, z0: -36, z1: -12 };
  b.begin('dunning', home(main), 1);
  b.litChance = 0.5;
  const rows = [sash(0.35, 1.05, 1.15), sash(3.0), sash(6.35), sash(9.7)];
  const door = 17.6;
  mass(b, main, 'tan', 14, {
    e: grid(2.3, 1.6, rows, (s) => Math.abs(s - door) < 2.6),
    n: grid(4.4, 3, rows),
    s: grid(4.4, 3, rows.slice(1)),
    w: grid(2.3, 1.6, rows),
  });
  side(b, main, 'e');
  for (let s = 0.45; s < 49; s += 2.3) if (Math.abs(s - door) > 2.9) b.m('dressed').box(s - 0.2, s + 0.2, 0, 13.4, 0, 0.16, 'kbt');
  // entrance: steps, a thin canopy, glass doors in a stone frame and one tall window over them
  b.m('dressed').box(door - 2.7, door + 2.7, 0, 13.7, 0, 0.24, 'kb');
  const c = b.m('curtain');
  c.tag = [0.37, 0.8, 0, 0];
  c.wall(door - 1.9, door + 1.9, 0.75, 3.6, 0.26);
  c.tag = [0.61, 0.5, 0, 0];
  c.wall(door - 1.15, door + 1.15, 4.7, 12.4, 0.26);
  b.m('dressed').box(door - 2.6, door + 2.6, 3.75, 4.0, 0.2, 2.6, 'k');
  b.m('snow').box(door - 2.55, door + 2.55, 4.0, 4.18, 0.25, 2.55, 'kb');
  for (const s of [door - 2.3, door + 2.3]) b.m('dressed').box(s - 0.18, s + 0.18, 0, 3.75, 2.1, 2.46, 'bt');
  for (let i = 0; i < 4; i++) b.m('dressed').box(door - 3, door + 3, 0, 0.72 - i * 0.18, 0.2, 2.8 + i * 0.36, 'kb');
  for (const s of [door - 2.9, door + 2.9]) b.rod([s, 0.5, 3.9], [s, 1.55, 2.6], 0.03);

  // lecture theatre at the south end: almost no windows
  const hall = { x0: -109, x1: -87, z0: -36, z1: -14 };
  mass(b, hall, 'tan', 9.2, { e: () => row(3, 5, 6, { y: 5.4, w: 1.5, h: 1.6, bars: [3, 2], trim: 0.1 }), s: grid(5, 4, [sash(5, 1.3, 1.6)]) });
}

/** Richardson Hall, 1954: steep central gable with flat wings. */
function richardson(b: Builder): void {
  const r = { x0: -152, x1: -119, z0: -44, z1: -9 };
  b.begin('west', home(r), 0.97);
  b.litChance = 0.4;
  const rows = [sash(1.1), sash(4.7), sash(8.2, 1.1, 1.6)];
  const mid = { x0: -142.5, x1: -128.5, z0: -40, z1: -9 };
  mass(b, { ...r, x1: mid.x0, z1: -11 }, 'rock', 11.4, { e: grid(2.5, 1.6, rows), s: grid(3.2, 2, rows) });
  mass(b, { ...r, x0: mid.x1, z1: -11 }, 'rock', 11.4, { e: grid(2.5, 1.6, rows), n: grid(3.2, 2, rows) });
  const centre = (): Opening[] => [
    ...row(2, 3.1, 7.8, sash(4.7)), ...row(2, 3.1, 7.8, sash(8.2, 1.1, 1.6)), ...row(2, 3.1, 7.8, sash(1.1)),
    { s: 7, y: 4.6, w: 3.4, h: 5.4, bars: [5, 6], lit: 0.5, trim: 0.3 }, { s: 7, y: 0.5, w: 2, h: 3.1, top: 'round', fill: 'door', trim: 0.35, deep: 0.5 }, { s: 7, y: 12.6, w: 1, h: 1.7, top: 'round', trim: 0.2 },
  ];
  mass(b, mid, 'rock', 11.6, { e: centre }, { roof: false, cornice: false, ridge: { e: 18.4, w: 18.4 } });
  b.gableRoof(mid.x0, mid.x1, mid.z0 + 0.5, mid.z1 - 0.5, 11.6, 18.4, 'z', 0.1);
}

/** Ellis Hall, 1958, and Jeffery Hall, 1969. */
function ellis(b: Builder): void {
  const r = { x0: -217, x1: -166, z0: -65, z1: -16 };
  b.begin('west', home(r), 1.03);
  b.litChance = 0.42;
  const rows = [sash(1.0, 1.5, 1.8), sash(4.8, 1.5, 1.9), sash(8.6, 1.5, 1.9)];
  mass(b, r, 'tan', 12.4, { e: grid(2.6, 1.7, rows, (s) => s > 7 && s < 22), n: grid(3.2, 2, rows), s: grid(3.2, 2, rows) });
  const porch = { x0: -187, x1: -174, z0: -16.4, z1: -9.6 };
  mass(b, porch, 'tan', 13.2, { e: () => [{ s: 6.5, y: 0.4, w: 5.2, h: 3.2, fill: 'curtain', lit: 0.8, trim: 0.3, deep: 0.8 }, ...row(3, 3.7, 2.8, { y: 5, w: 1.3, h: 6.6, bars: [2, 7], lit: 0.45, trim: 0.16 })] });
}
function jeffery(b: Builder): void {
  const r = { x0: -257, x1: -220, z0: -41, z1: -18 };
  b.begin('west', home(r), 0.95);
  b.litChance = 0.42;
  // narrow windows deep between limestone fins
  mass(b, r, 'tan', 13, { e: grid(1.85, 1.4, [1.2, 4.9, 8.7].map((y) => ({ y, w: 0.85, h: 2.5, bars: [1, 2] as const, deep: 0.55, trim: 0 }))), n: grid(1.85, 1.4, [{ y: 1.2, w: 0.85, h: 2.5, bars: [1, 2], deep: 0.55, trim: 0 }, { y: 4.9, w: 0.85, h: 2.5, bars: [1, 2], deep: 0.55, trim: 0 }, { y: 8.7, w: 0.85, h: 2.5, bars: [1, 2], deep: 0.55, trim: 0 }]) });
  side(b, r, 'e');
  for (let s = 0.55; s < 37; s += 1.85) b.m('dressed').box(s - 0.14, s + 0.14, 0.6, 12.6, 0, 0.4, 'kb');
}

/** Douglas Library, 1924: collegiate gothic under a steep slate roof with two copper lanterns. */
function douglas(b: Builder): void {
  const old = { x0: -112, x1: -63, z0: 41.5, z1: 66 };
  b.begin('douglas', home({ ...old, x1: -46.5 }), 1);
  b.litChance = 0.3;
  const tall = (n: number, from: number, gap: number): Opening[] => row(n, from, gap, { y: 5.6, w: 2.3, h: 7.6, top: 'pointed', bars: [4, 6], trim: 0.34, deep: 0.5, hall: true, lit: 0.55 });
  const bays = (w: number): Opening[] => [...tall(5, w / 2 - 11.2, 5.6), ...row(5, w / 2 - 11.2, 5.6, { y: 1, w: 2, h: 2.4, bars: [3, 3], trim: 0.2 }).filter((o) => Math.abs(o.s - w / 2) > 1)];
  mass(b, old, 'rock', 14, { w: (w) => [...bays(w), { s: w / 2, y: 0.6, w: 2.4, h: 3.6, top: 'pointed', fill: 'door', trim: 0.45, deep: 0.7 }], e: bays, s: (w) => [{ s: w / 2, y: 4.6, w: 5.4, h: 10.4, top: 'pointed', bars: [6, 7], trim: 0.5, deep: 0.6, hall: true, lit: 0.5 }] }, { roof: false, ridge: { n: 21, s: 21 } });
  b.gableRoof(old.x0 + 0.4, old.x1 - 0.4, old.z0, old.z1, 14, 21, 'x', 0.3);
  side(b, old, 'w');
  for (let i = 0; i <= 5; i++) {
    const s = b.width / 2 - 14 + i * 5.6;
    b.m('rock').box(s - 0.5, s + 0.5, 0, 9, 0, 1.3, 'kb');
    b.m('rock').box(s - 0.4, s + 0.4, 9, 13, 0, 0.7, 'kb');
    b.m('snow').box(s - 0.5, s + 0.5, 9, 9.14, 0.7, 1.3, 'kb');
    b.m('dressed').box(s - 0.35, s + 0.35, 13, 15.6, 0, 0.6, 'b');
  }
  for (let i = 0; i < 5; i++) {
    // small gables that break the eaves over each window
    side(b, old, 'w');
    const s = b.width / 2 - 11.2 + i * 5.6;
    b.wall('rock', s - 1.7, s + 1.7, 13.4, 14.4, [], 0.15, { peak: s, ridge: 16.6 });
    b.coping(s - 1.7, s + 1.7, 14.4, 16.6, s, 0.5, 0.2);
    b.poly('slate', [s - 1.8, 14.4, 0.1], [s, 16.6, 0.1], [s, 16.6, -4.4], [s - 1.8, 14.4, -0.8], [-1, 1, 0]);
    b.poly('slate', [s + 1.8, 14.4, 0.1], [s, 16.6, 0.1], [s, 16.6, -4.4], [s + 1.8, 14.4, -0.8], [1, 1, 0]);
  }
  for (const s of [-1, 1]) {
    // gabled bays at both ends of the front
    const x = (old.x0 + old.x1) / 2 + s * 19.6;
    const bay = { x0: x - 4.7, x1: x + 4.7, z0: 40, z1: 46 };
    mass(b, bay, 'rock', 13.6, { w: () => [{ s: 4.7, y: 4.8, w: 3.4, h: 8.2, top: 'pointed', bars: [4, 6], trim: 0.4, deep: 0.5, hall: true, lit: 0.5 }, { s: 4.7, y: 1, w: 2.6, h: 2.3, bars: [4, 2], trim: 0.2 }] }, { roof: false, cornice: false, ridge: { w: 19 } });
    b.gableRoof(bay.x0, bay.x1, bay.z0 + 0.4, 52, 13.6, 19, 'z', 0.05);
    // louvred copper lantern on the ridge
    const lx = (old.x0 + old.x1) / 2 + s * 10;
    const lz = (old.z0 + old.z1) / 2;
    b.block('copper', lx - 1.3, lx + 1.3, lz - 1.3, lz + 1.3, 19.8, 23.4, 0, '');
    b.world();
    for (let y = 21.3; y < 23.1; y += 0.3) b.m('iron').box(lx - 1.36, lx + 1.36, y, y + 0.1, lz - 1.36, lz + 1.36, '');
    b.hipRoof(lx - 1.3, lx + 1.3, lz - 1.3, lz + 1.3, 23.4, 26, 0.3, 'copper');
    b.rod([lx, 25.6, lz], [lx, 28, lz], 0.05, 'copper');
  }
  // newer block at the Union Street end
  const added = { x0: -63, x1: -46.5, z0: 42, z1: 73 };
  mass(b, added, 'rock', 13, { w: grid(3.4, 2.4, [sash(1.2, 1.7, 2.2), sash(5.4, 1.7, 2.4), sash(9.2, 1.7, 2)], (s) => s > 9.5), n: grid(3.4, 2.4, [sash(1.2, 1.7, 2.2), sash(5.4, 1.7, 2.4), sash(9.2, 1.7, 2)]) });
  side(b, added, 'w');
  b.m('metal').box(10, 16, 3.4, 3.6, 0, 3, 'k');
  b.m('snow').box(10, 16, 3.6, 3.78, 0, 3, 'kb');
  b.m('curtain').tag = [0.2, 0.8, 0, 0];
  b.m('curtain').wall(10.4, 15.6, 0.1, 3.4, 0.05);
}

/** Ontario Hall, 1903: an arcaded porch between two turrets, gables at both ends. */
function ontario(b: Builder): void {
  const r = { x0: -191, x1: -141, z0: 38.5, z1: 73 };
  b.begin('ontario', home(r), 1);
  b.litChance = 0.45;
  const mid = { ...r, x0: -181, x1: -151 };
  mass(b, mid, 'rock', 10.8, { w: () => [...row(3, 10.6, 4.4, { y: 0.4, w: 3.1, h: 4.4, top: 'round', fill: 'none', trim: 0.45, deep: 1 }), ...[4.4, 10.6, 15, 19.4, 25.6].flatMap((s) => row(3, s - 1.05, 1.05, { y: 6.5, w: 0.72, h: 2.5, top: 'round', trim: 0.16, bars: [1, 3] }))] }, { roof: false });
  // the porch behind the arches: warm light and the front door
  side(b, mid, 'w');
  b.m('rock').box(7.6, 22.4, 0, 5.2, -3.4, -3.3, 'klrtb', 0.8);
  b.m('dressed').box(7.6, 22.4, 5.1, 5.2, -3.4, -0.9, 'kltrf');
  b.m('door').box(13.6, 16.4, 0.2, 3.6, -3.3, -3.2, 'kb');
  b.gableRoof(mid.x0, mid.x1, mid.z0, mid.z1, 10.8, 18.4, 'x', 0.4);
  for (const [x0, x1] of [[-191, -180.5], [-151.5, -141]] as const) {
    const end = { x0, x1, z0: 37, z1: 73 };
    const front = (w: number): Opening[] => [...row(4, w / 2 - 2.85, 1.9, { y: 1, w: 1.15, h: 3, top: 'round', trim: 0.2, bars: [2, 3] }), ...row(3, w / 2 - 2.3, 2.3, { y: 6, w: 1.5, h: 3.8, top: 'round', trim: 0.26, bars: [2, 4] }), { s: w / 2, y: 12, w: 0.8, h: 1.5, top: 'round', trim: 0.15 }];
    mass(b, end, 'rock', 11, { w: front, n: grid(3.6, 2.6, [sash(1.2, 1.2, 2.4), sash(6, 1.2, 2.4)]), s: grid(3.6, 2.6, [sash(1.2, 1.2, 2.4), sash(6, 1.2, 2.4)]) }, { roof: false, cornice: false, ridge: { w: 16.4, e: 16.4 } });
    b.gableRoof(end.x0, end.x1, end.z0 + 0.5, end.z1 - 0.5, 11, 16.4, 'z', 0.1);
  }
  for (const x of [-179.6, -152.4]) {
    b.drum('rock', x, 38.2, 1.75, 1.7, 0, 13.4, 14);
    b.drum('dressed', x, 38.2, 1.95, 1.95, 13.1, 13.5, 14);
    b.drum('slate', x, 38.2, 2.15, 0.02, 13.4, 19.2, 14);
    b.rod([x, 19, 38.2], [x, 20.3, 38.2], 0.04, 'copper');
    for (const a of [-2.3, -1.57, -0.85]) for (const y of [2.4, 6.6, 10.4]) {
      b.facing(x + Math.cos(a) * 1.74, 38.2 + Math.sin(a) * 1.74, Math.cos(a), Math.sin(a));
      const g = b.m('glass');
      g.tag = [b.random(), 0.02, 0.5, 1.6];
      g.quad([-0.25, y, 0.03], [0.25, y, 0.03], [0.25, y + 1.6, 0.03], [-0.25, y + 1.6, 0.03], [0, 0, 1], [-0.25, 0, 0.25, 0, 0.25, 1.6, -0.25, 1.6]);
      b.m('dressed').box(-0.4, 0.4, y - 0.15, y, -0.1, 0.12, 'k');
      b.m('dressed').box(-0.4, 0.4, y + 1.6, y + 1.8, -0.1, 0.1, 'k');
    }
  }
}

/** Grant Hall, 1905: low, wide, round-arched, with a big slate roof. */
function grant(b: Builder): void {
  const r = { x0: -247, x1: -220.5, z0: 36, z1: 62 };
  b.begin('grant', home(r), 1.08);
  b.litChance = 1;
  const upper = (n: number, from: number, gap: number): Opening[] => Array.from({ length: n }, (_, i) => from + i * gap).flatMap((s) => [-0.62, 0.62].map((k): Opening => ({ s: s + k, y: 5.1, w: 0.95, h: 2.7, top: 'round', trim: 0.17, bars: [2, 3], hall: true, lit: 0.85 })));
  const lower = (n: number, from: number, gap: number): Opening[] => row(n, from, gap, { y: 1.1, w: 1.9, h: 2.7, top: 'round', trim: 0.3, bars: [3, 3], hall: true, lit: 0.75 });
  const long = (w: number): Opening[] => {
    const n = Math.floor((w - 2) / 3.9);
    const from = (w - (n - 1) * 3.9) / 2;
    return [...upper(n, from, 3.9), ...lower(n, from, 3.9)];
  };
  mass(b, r, 'rock', 8.8, { w: long, n: (w) => [...long(w), { s: w / 2, y: 9.4, w: 1.5, h: 1.9, top: 'round', trim: 0.24, bars: [2, 2], hall: true, lit: 0.7 }], e: long }, { roof: false, ridge: { n: 14, s: 14 } });
  b.gableRoof(r.x0, r.x1 - 0.4, r.z0, r.z1, 8.8, 14, 'x', 0.45);
  side(b, r, 'w');
  for (let i = 0; i <= 6; i++) {
    const n = Math.floor((b.width - 2) / 3.9);
    const s = (b.width - (n - 1) * 3.9) / 2 - 1.95 + i * 3.9;
    if (s > 0.3 && s < b.width - 0.3) b.m('rock').box(s - 0.35, s + 0.35, 0, 7.9, 0, 0.5, 'kb');
  }
  // pier with a pinnacle where the hall meets the tower
  b.m('rock').box(-0.6, 1.1, 0, 10.6, 0, 0.75, 'b');
  b.m('dressed').box(-0.75, 1.25, 10.6, 10.9, -0.1, 0.9, '');
  b.poly('dressed', [-0.6, 10.9, 0.75], [1.1, 10.9, 0.75], [0.25, 13.1, 0.35], [0.25, 13.1, 0.35], [0, 0.4, 1]);
  b.poly('dressed', [-0.6, 10.9, 0], [-0.6, 10.9, 0.75], [0.25, 13.1, 0.35], [0.25, 13.1, 0.35], [-1, 0.4, 0]);
  b.poly('dressed', [1.1, 10.9, 0], [1.1, 10.9, 0.75], [0.25, 13.1, 0.35], [0.25, 13.1, 0.35], [1, 0.4, 0]);
  // steps and big doors at the north end of the front
  b.m('door').box(b.width - 5.3, b.width - 3.1, 0.3, 3.1, 0.5, 0.56, 'kb');
}

/** The clock tower. The belfry is hollow and has two skins, because you fly into it. */
function tower(b: Builder): void {
  const T = TOWER;
  const r = { x0: T.x - T.half, x1: T.x + T.half, z0: T.z - T.half, z1: T.z + T.half };
  b.begin('grant', home(r), 1.02);
  b.litChance = 0.1;
  const slits: Opening[] = [{ s: T.half, y: 15.4, w: 0.42, h: 2.1, top: 'round', trim: 0.14, bars: [1, 2], lit: 0.6 }, { s: T.half, y: 9.6, w: 0.42, h: 2.1, top: 'round', trim: 0.14, bars: [1, 2], lit: 0.02 }];
  const door: Opening = { s: T.half, y: 0.25, w: 2.5, h: 4.3, top: 'round', fill: 'door', trim: 0.55, deep: 0.9 };
  const arches = row(3, T.half - 1.15, 1.15, { y: T.sill, w: 0.84, h: T.spring + 0.42 - T.sill, top: 'round' as const, fill: 'none' as const, trim: 0.13, deep: T.wall });
  for (const s of ['n', 's', 'e', 'w'] as const) {
    side(b, r, s);
    b.wall('rock', 0, 6.8, -0.5, T.string, s === 'w' ? [...slits, door] : slits);
    b.wall('rock', 0, 6.8, T.string, T.belfryTop, arches);
    b.m('dressed').moulding(-0.16, 6.96, T.string, 0, [[0, -0.1], [0.12, -0.04], [0.18, 0.1], [0.05, 0.22], [0, 0.24]], false);
    b.m('snow').box(-0.1, 6.9, T.string + 0.2, T.string + 0.27, 0, 0.14, 'kb');
    b.m('dressed').box(-0.08, 6.88, 7.1, 7.35, 0, 0.1, 'k');
    // slender columns between the arches
    for (const k of [-0.575, 0.575]) {
      b.rod([T.half + k, T.sill, 0.02], [T.half + k, T.spring - 0.18, 0.02], 0.11, 'dressed', 10);
      b.m('dressed').box(T.half + k - 0.17, T.half + k + 0.17, T.spring - 0.2, T.spring, -0.2, 0.14, 'k');
    }
    // stone ring round the dial
    const n = 32;
    for (let i = 0; i < n; i++) {
      const [a, c] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
      const q = (t: number, rr: number, o: number): readonly [number, number, number] => [T.half + Math.cos(t) * rr, T.dialY + Math.sin(t) * rr, o];
      b.poly('dressed', q(a, T.dial, 0.1), q(c, T.dial, 0.1), q(c, T.dial + 0.24, 0.06), q(a, T.dial + 0.24, 0.06), [0, 0, 1]);
      b.poly('dressed', q(a, T.dial + 0.24, 0), q(c, T.dial + 0.24, 0), q(c, T.dial + 0.24, 0.06), q(a, T.dial + 0.24, 0.06), [Math.cos(a), Math.sin(a), 0]);
    }
    // corner stones
    for (let y = 0; y < T.string - 0.4; y += 0.62) b.m('dressed').box(0, (y / 0.62) % 2 < 1 ? 0.62 : 0.4, y, y + 0.56, 0, 0.03, 'k');
  }
  // inside of the belfry
  const i = { x0: r.x0 + T.wall, x1: r.x1 - T.wall, z0: r.z0 + T.wall, z1: r.z1 - T.wall };
  const inner = T.half - T.wall;
  const holes = arches.map((a) => ({ ...a, s: a.s - T.wall, trim: 0, deep: 0.01 }));
  b.face(i.x0, i.z1, i.x1, i.z1).wall('rock', 0, inner * 2, T.floor, T.belfryTop, holes);
  b.face(i.x1, i.z0, i.x0, i.z0).wall('rock', 0, inner * 2, T.floor, T.belfryTop, holes);
  b.face(i.x0, i.z0, i.x0, i.z1).wall('rock', 0, inner * 2, T.floor, T.belfryTop, holes);
  b.face(i.x1, i.z1, i.x1, i.z0).wall('rock', 0, inner * 2, T.floor, T.belfryTop, holes);
  b.hipRoof(r.x0, r.x1, r.z0, r.z1, T.belfryTop + 0.2, T.apex, 0.62, 'copper');
  b.rod([T.x, T.apex - 0.3, T.z], [T.x, T.pole, T.z], 0.055, 'white', 8);
  b.world();
  b.m('white').append(ball(T.x, T.pole, T.z, 0.12));
}

/** Kingston Hall, 1903, joined to the tower: a gabled front, then a long wing running south. */
function kingston(b: Builder): void {
  const front = { x0: -270, x1: -257, z0: 44, z1: 100 };
  b.begin('grant', home(front), 0.98);
  b.litChance = 0.2;
  const gable = (w: number): Opening[] => [...row(3, w / 2 - 1.5, 1.5, { y: 5.4, w: 1.05, h: 2.8, top: 'round', trim: 0.17, bars: [2, 3] }), { s: w / 2, y: 10.4, w: 0.9, h: 1.5, top: 'round', trim: 0.16 }, ...row(2, 1.9, w - 3.8, sash(1.3, 1.1, 2.2)), ...row(2, 1.9, w - 3.8, sash(5.4, 1.1, 2.2))];
  mass(b, front, 'rock', 9.8, { w: gable }, { roof: false, cornice: false, ridge: { w: 14.2, e: 14.2 } });
  b.gableRoof(front.x0, front.x1, front.z0 + 0.5, front.z1 - 0.5, 9.8, 14.2, 'z', 0.1);
  // bay window
  for (const [a, c] of [[[-260.5, 44], [-262, 42.4]], [[-262, 42.4], [-265, 42.4]], [[-265, 42.4], [-266.5, 44]]] as const) {
    b.face(c[0], c[1], a[0], a[1]);
    b.wall('rock', 0, b.width, 0, 4.6, [{ s: b.width / 2, y: 1.1, w: b.width * 0.55, h: 2.6, bars: [2, 3], trim: 0.12, lit: 0.6 }]);
  }
  b.world();
  b.m('snow').box(-266, -261, 4.6, 4.85, 42.6, 44, 'b');
  const wing = { x0: -318, x1: -270, z0: 48, z1: 62 };
  const rows = [sash(1.2, 1.15, 2.2), sash(5.4, 1.15, 2.2)];
  mass(b, wing, 'rock', 10, { w: grid(3.1, 2.4, rows), s: grid(3.4, 2, rows) }, { roof: false, ridge: { s: 15 } });
  b.gableRoof(wing.x0 + 0.4, wing.x1, wing.z0, wing.z1, 10, 15, 'x', 0.4);
  for (let x = -312; x < -272; x += 7.4) {
    b.block('white', x - 0.9, x + 0.9, 49.2, 53, 10.4, 12.7, 0, 'b');
    b.gableRoof(x - 1, x + 1, 49.2, 53.6, 12.7, 13.8, 'z', 0.15);
    b.face(x - 0.9, 49.18, x + 0.9, 49.18);
    const g = b.m('glass');
    g.tag = [b.random(), b.random() < 0.3 ? 0.8 : 0.02, 1.2, 1.5];
    g.quad([0.3, 10.9, 0.02], [1.5, 10.9, 0.02], [1.5, 12.4, 0.02], [0.3, 12.4, 0.02], [0, 0, 1], [-0.6, 0, 0.6, 0, 0.6, 1.5, -0.6, 1.5]);
  }
}

/** John Deutsch University Centre: the old gothic residence and the finned new block beside it. */
function jduc(b: Builder): void {
  const old = { x0: 0, x1: 46, z0: 33, z1: 90 };
  b.begin('jduc', 56, 0.92);
  b.litChance = 0.42;
  const tall = (y: number, h: number) => ({ y, w: 1.9, h, top: 'pointed' as const, bars: [3, 5] as const, trim: 0.3, deep: 0.45 });
  const wall = (w: number): Opening[] => {
    const n = Math.floor((w - 3) / 4.7);
    const from = (w - (n - 1) * 4.7) / 2;
    return [...row(n, from, 4.7, { ...tall(5, 5.6), hall: true, lit: 0.6 }), ...row(n, from, 4.7, sash(1.3, 1.7, 2.1)), ...row(n, from, 4.7, sash(11.2, 1.5, 1.4))];
  };
  mass(b, old, 'tan', 14, { w: wall, s: wall, n: wall });
  for (const s of ['w', 's'] as const) {
    side(b, old, s);
    const n = Math.floor((b.width - 3) / 4.7);
    for (let i = 0; i <= n; i++) {
      const at = (b.width - (n - 1) * 4.7) / 2 - 2.35 + i * 4.7;
      b.m('tan').box(at - 0.4, at + 0.4, 0, 10.6, 0, 0.9, 'kb');
      b.m('tan').box(at - 0.3, at + 0.3, 10.6, 15, 0, 0.45, 'kb');
      b.m('snow').box(at - 0.4, at + 0.4, 10.6, 10.75, 0.45, 0.9, 'kb');
    }
  }
  const fresh = { x0: 49, x1: 84, z0: 28, z1: 60 };
  b.begin('jduc', 64, 1.1);
  b.block('concrete', fresh.x0, fresh.x1, fresh.z0 + 1, fresh.z1, 11.8, 14.6);
  for (const s of ['w', 's', 'n'] as const) {
    side(b, fresh, s);
    const c = b.m('curtain');
    c.tag = [b.random(), 0.8, 0, 0];
    c.wall(0, b.width, 0.1, 12, -0.7);
    for (let k = 0.2; k < b.width; k += 1.25) b.m('dressed').box(k - 0.09, k + 0.09, 4.6, 13.6, -0.6, 0.2, 'k');
  }
}

/** What stands behind: right in place, height, material and roof, simple in detail. */
function beyond(b: Builder): void {
  // Goodes Hall down Union Street: a red brick Victorian school with a pyramid tower
  const school = { x0: -8, x1: 34, z0: -150, z1: -105 };
  b.begin('beyond', 110, 1);
  b.litChance = 0.22;
  const arch = (y: number): Omit<Opening, 's'> => ({ y, w: 1.3, h: 2.8, top: 'round', trim: 0.2, bars: [2, 3] });
  mass(b, school, 'brick', 12, { e: grid(3.2, 2, [arch(1.4), arch(6.2)]), s: grid(3.2, 2, [arch(1.4), arch(6.2)]) }, { roof: false });
  b.hipRoof(school.x0, school.x1, school.z0, school.z1, 12, 19, 0.5);
  const belfry = { x0: -11, x1: -4, z0: -108, z1: -101 };
  mass(b, belfry, 'brick', 19, { e: (w) => row(2, w / 2 - 1, 2, arch(13.6)), s: (w) => row(2, w / 2 - 1, 2, arch(13.6)) }, { roof: false });
  b.hipRoof(belfry.x0, belfry.x1, belfry.z0, belfry.z1, 19, 26, 0.5);

  // Law, Sutherland and Mackintosh-Corry: the concrete years
  const band = (n: number, h: number) => (w: number): Opening[] => Array.from({ length: n }, (_, i): Opening => ({ s: w / 2, y: 1.2 + i * h, w: w - 2, h: 1.7, fill: 'curtain', trim: 0, deep: 0.4, lit: b.random() < 0.35 ? 0.4 : 0.02 }));
  b.begin('beyond', 75, 1);
  mass(b, { x0: -96, x1: -42, z0: -103, z1: -58 }, 'tan', 11.5, { n: grid(3, 2, [sash(1.2, 1.5, 1.8), sash(4.9, 1.5, 1.8), sash(8.4, 1.5, 1.8)]), e: band(3, 3.6) });
  b.begin('beyond', 120, 1);
  mass(b, { x0: -113, x1: -50, z0: -150, z1: -109 }, 'concrete', 18, { n: band(5, 3.5), e: band(5, 3.5) });
  b.begin('beyond', 130, 0.95);
  mass(b, { x0: -160, x1: -115, z0: -120, z1: -62 }, 'concrete', 12, { n: band(3, 3.7), e: band(3, 3.7) });

  // north of the library: small brick houses, and the long glass and stone hall of the ARC behind them
  b.litChance = 0.4;
  for (let i = 0; i < 4; i++) {
    const x = 104 + i * 10.4;
    b.begin('beyond', x, 0.8 + b.random() * 0.4);
    const h = { x0: x, x1: x + 8, z0: 27, z1: 41 };
    mass(b, h, i % 2 ? 'brick' : 'rock', 6.6, { w: grid(2.6, 1.6, [sash(1), sash(4.1)]), s: grid(3.4, 2, [sash(1), sash(4.1)]) }, { roof: false, cornice: false, ridge: { w: 10.4, e: 10.4 } });
    b.gableRoof(h.x0, h.x1, h.z0, h.z1, 6.6, 10.4, 'z', 0.4);
  }
  b.begin('beyond', 108, 1);
  mass(b, { x0: 94, x1: 184, z0: 54, z1: 150 }, 'pale', 15, { w: band(3, 4.4), s: band(3, 4.4) });
}

const ball = (x: number, y: number, z: number, r: number): SphereGeometry => new SphereGeometry(r, 12, 8).translate(x, y, z);

/**
 * Everything else within 400 metres, one box per real building: right place, size and turn.
 * Roofs, colours and windows are chosen by size: small ones are gabled houses, large ones flat blocks.
 */
async function town(b: Builder, rest: () => Promise<void>): Promise<void> {
  const r = rng(1841);
  for (const [cx, cz, w, d, turn, levels] of TOWN) {
    await rest();
    const [c, n] = [Math.cos(turn), Math.sin(turn)];
    const at = (u: number, v: number): readonly [number, number] => [cx + u * c - v * n, cz + u * n + v * c];
    const far = Math.hypot(cx, cz);
    const ground = terrain(cx);
    b.begin(`town ${cz > 12 ? 'east' : 'west'} ${cx > -90 ? 0 : cx > -300 ? 1 : 2}`, far - Math.max(w, d) / 2, 0.75 + r() * 0.45);
    const house = w * d < 420;
    const storeys = levels || (house ? (r() < 0.8 ? 2 : 3) : 3 + Math.floor(r() * 2));
    const tall = house ? 3 : 3.7;
    const h = ground + storeys * tall + 0.9;
    b.litChance = far > 330 ? 0.3 : 0.42;
    const key = (house ? (['brick', 'brick', 'rock', 'tan', 'white'] as const)[Math.floor(r() * 5)] : (['tan', 'concrete', 'rock', 'brick'] as const)[Math.floor(r() * 4)])!;
    const along = w > d;
    const top = h + Math.min(w, d) * (0.34 + r() * 0.16);
    const corners = [at(-w / 2, -d / 2), at(w / 2, -d / 2), at(w / 2, d / 2), at(-w / 2, d / 2)] as const;
    for (let i = 0; i < 4; i++) {
      const [p, q] = [corners[i]!, corners[(i + 1) % 4]!];
      b.face(p[0], p[1], q[0], q[1]);
      const wide = b.width;
      // windows only on walls that look towards the avenue
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const;
      const out = [(q[1] - p[1]) / wide, -(q[0] - p[0]) / wide] as const;
      const seen = out[0] * (clamp(mid[0], -260, 0) - mid[0]) + out[1] * (12 - mid[1]) > 0;
      const gap = house ? 2.7 : 4.2;
      const count = Math.max(1, Math.floor((wide - 1.6) / gap));
      const holes: Opening[] = seen
        ? Array.from({ length: count * storeys }, (_, k): Opening => ({ s: wide / 2 + ((k % count) - (count - 1) / 2) * gap, y: ground + 1 + Math.floor(k / count) * tall, w: house ? 1.05 : 2.4, h: 1.65, trim: 0, bars: [1, 2], simple: far > 120, ...(house ? {} : { fill: 'curtain' as const, lit: b.random() < b.litChance ? 0.55 : 0.02 }) }))
        : [];
      const gable = house && (along ? i % 2 === 1 : i % 2 === 0);
      b.wall(key, 0, wide, ground - 1.5, h, holes, 0, gable ? { peak: wide / 2, ridge: top } : undefined);
    }
    b.facing(cx, cz, -n, c); // s runs against u, o along v
    if (!house) {
      b.m('snow').box(-w / 2, w / 2, h - 0.3, h, -d / 2, d / 2, 'b');
      // plant rooms and vents, so big roofs are not bare
      if (far < 300) b.m('metal').box(-w * 0.2, w * (0.1 + r() * 0.2), h, h + 2.6, -d * 0.2, d * 0.15, 'b');
      continue;
    }
    const e = 0.4;
    const [L, B] = along ? [w / 2 + e, d / 2] : [d / 2 + e, w / 2];
    const P = (l: number, y: number, k: number): readonly [number, number, number] => (along ? [l, y, k] : [k, y, l]);
    for (const k of [-1, 1]) {
      const low = h - ((top - h) / B) * e + 0.1;
      b.poly('slate', P(-L, low, k * (B + e)), P(L, low, k * (B + e)), P(L, top + 0.1, 0), P(-L, top + 0.1, 0), P(0, 1, k * 0.6));
      b.poly('white', P(-L, low - 0.16, k * (B + e)), P(L, low - 0.16, k * (B + e)), P(L, low, k * (B + e)), P(-L, low, k * (B + e)), P(0, 0, k), 0.8);
    }
    const [cu, cv] = [(r() - 0.5) * w * 0.5, (r() - 0.5) * d * 0.4];
    b.m('brick').box(cu - 0.4, cu + 0.4, h, top + 1, cv - 0.3, cv + 0.3, 'b');
    b.m('snow').box(cu - 0.42, cu + 0.42, top + 1, top + 1.12, cv - 0.32, cv + 0.32, 'b');
  }
}
