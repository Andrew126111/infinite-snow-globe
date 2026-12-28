import type { PoseKey } from '../../core/math';
import { clamp, lerp, rng, smoothstep } from '../../core/math';

/**
 * Where things stand, in metres. +x is north, +z is east, so you arrive looking west and then travel
 * towards -x: south along University Avenue, from the library to the clock tower. Nothing on the way
 * is shortened or moved. See REFERENCE.md for where each number comes from.
 */

/** From metres east and north of 44.2257 N 76.4951 W (as measured on the map) to world x, z. */
export const at = (east: number, north: number): readonly [number, number] => [north - 262, east + 50];

/** The part of the world inside the globe: a round plate under the library's corner and the crossing. */
export const DISC = 48;
export const DOME = { y: 14, r: 50 } as const;

/** University Avenue runs along x at this z. South of Union Street it is paved with small setts. */
export const AVENUE = { z: 12, half: 4.4, kerb: 0.14, walk: 6.2 } as const;
/** Union Street runs along z at this x; a low island divides it. */
export const UNION = { x: -18, half: 6.6 } as const;

/** The rounded corner of Stauffer Library that faces the crossing. */
export const ROTUNDA = { x: 13.3, z: -9.5 } as const;

export const TOWER = {
  x: -253.6, z: 38.7, half: 3.4, wall: 0.6,
  dialY: 20.1, dial: 1.2, string: 22.15, sill: 22.6, spring: 24.75, belfryTop: 26.8, apex: 29.7, pole: 35.2,
  floor: 21.95, tableTop: 0.86,
} as const;
/** the globe stands under the bell */
export const GLOBE = [TOWER.x, TOWER.floor + TOWER.tableTop, TOWER.z + 0.7] as const;

type P2 = readonly [number, number];

/** Hot chocolate for New Year's Eve, on the lawn between Ontario and Grant Hall. */
export const STAND = { x: -195, z: 25.2 } as const;

export interface Lamp {
  x: number;
  y: number;
  z: number;
  power: number;
  colour: readonly [number, number, number];
  /** 0 = lantern with a cap, shines down. 1 = floodlight on the ground, shines up. 2 = all round */
  mode: 0 | 1 | 2;
  range: number;
}
const LANTERN_LIGHT = [1, 0.7, 0.42] as const;
const WINDOW = [1, 0.62, 0.32] as const;

/** Tall gooseneck lamps on both pavements. `arm` points over the road. */
export const LANTERNS: readonly { x: number; z: number; arm: -1 | 1 }[] = [
  ...[-42, -68, -94, -120, -146, -172, -198, -224, -250, -276, -302, -330, -356, -382, -408, -434, -460, -486, -512, -538].map((x) => ({ x, z: AVENUE.z + 6.7, arm: -1 as const })),
  ...[-55, -81, -107, -133, -159, -185, -211, -237, -263, -290, -318, -343, -369, -395, -421, -447, -473, -499, -525].map((x) => ({ x, z: AVENUE.z - 6.7, arm: 1 as const })),
];
export const LANTERN = { height: 6.1, reach: 1.45 } as const;
/** Short posts with a round globe, round the library and on the lawns. */
export const POSTS: readonly P2[] = [[2, -26], [-4, -47], [23, 1.2], [36, 1.4], [49, 1.6], [62, 1.6], [6, 21.5], [22, 23.5], [38, 24], [-128, 33], [-206, 31], [-200, -14], [-6, 4]];
export const POST_HEIGHT = 3.7;
/** Street lights with a long arm at the crossing. */
export const MASTS: readonly { x: number; z: number; dir: P2 }[] = [
  { x: -8.6, z: 1.6, dir: [-0.8, 0.6] },
  { x: -27.5, z: 22, dir: [0.8, -0.6] },
];

export const FLOODS: readonly (readonly [number, number, number])[] = [[-251, 0.6, 26.5], [-257.5, 0.6, 27.5], [-241, 0.6, 28], [-228, 0.6, 28.5], [-152, 0.6, 30.5], [-181, 0.6, 30.5], [-88, 0.6, 32], [-58, 0.6, 0.5], [-75, 0.6, 0.5], [4, 0.6, 7.5], [22, 0.6, 5.5], [-9, 0.6, -14]];

export const LAMPS: readonly Lamp[] = [
  ...LANTERNS.map((l): Lamp => ({ x: l.x, y: LANTERN.height - 0.35, z: l.z + l.arm * LANTERN.reach, power: 2.3, colour: LANTERN_LIGHT, mode: 0, range: 24 })),
  ...POSTS.map(([x, z]): Lamp => ({ x, y: POST_HEIGHT, z, power: 0.62, colour: LANTERN_LIGHT, mode: 2, range: 15 })),
  ...MASTS.map((m): Lamp => ({ x: m.x + m.dir[0] * 3.2, y: 8.4, z: m.z + m.dir[1] * 3.2, power: 2.1, colour: [1, 0.74, 0.48], mode: 0, range: 28 })),
  ...FLOODS.map(([x, y, z]): Lamp => ({ x, y, z, power: 2.6, colour: [1, 0.78, 0.54], mode: 1, range: 40 })),
  // the library never quite sleeps: its lobby lights the forecourt and the underside of the canopy
  { x: 5.5, y: 3.2, z: -2.5, power: 1.0, colour: [1, 0.76, 0.5], mode: 2, range: 15 },
  { x: 14, y: 3.2, z: 1.2, power: 0.7, colour: [1, 0.76, 0.5], mode: 2, range: 13 },
  { x: 2.5, y: 3, z: -13, power: 0.7, colour: [1, 0.76, 0.5], mode: 2, range: 13 },
  // the hot chocolate stand
  { x: STAND.x, y: 2.1, z: STAND.z - 1.5, power: 0.75, colour: [1, 0.7, 0.4], mode: 2, range: 11 },
  // hall windows on the snow
  { x: -226, y: 3, z: 33.5, power: 0.4, colour: WINDOW, mode: 2, range: 11 },
  { x: -238, y: 3, z: 33.5, power: 0.4, colour: WINDOW, mode: 2, range: 11 },
  { x: -166, y: 3, z: 34, power: 0.5, colour: WINDOW, mode: 2, range: 11 },
  // the bulb in the belfry
  { x: TOWER.x + 1.2, y: 25.4, z: TOWER.z + 0.1, power: 0.85, colour: [1, 0.6, 0.3], mode: 2, range: 6 },
];

export interface Tree {
  x: number;
  z: number;
  size: number;
  kind: 'maple' | 'spruce';
}
/** Young red maples in beds along both pavements, older ones on the lawns, and the dark spruces by Ontario Hall. */
export const TREES: readonly Tree[] = (() => {
  const r = rng(77);
  const out: Tree[] = [];
  const maple = (x: number, z: number, size: number): void => void out.push({ x: x + r() - 0.5, z: z + (r() - 0.5) * 0.6, size: size * (0.88 + r() * 0.24), kind: 'maple' });
  // measured on the map: along the library, by Ontario Hall, in front of Jeffery Hall and round the tower
  for (const x of [33, 42, 50, 59, 68, 80]) maple(x, -1.5, 0.85);
  for (const [x, z] of [[4, -28], [2, -36], [0, -44], [-2, -52], [-4, -59], [-6, -67]] as const) maple(x, z, 0.8);
  for (const x of [-39, -45, -52]) maple(x, 25, 0.95);
  for (const x of [-221, -225, -238, -243, -250, -254]) maple(x, 0, 0.9);
  for (const [x, z] of [[-200, 53], [-200, 62], [-209, 53], [-209, 62], [-267, 23], [-274, 23], [-280, 23], [-278, 30], [-178, 23], [-298, 179], [-308, 196], [-349, 185], [-354, 190], [-371, 198], [-355, 170], [-313, 147], [-291, 148], [-260, -63], [-236, -63], [-200, 71], [-209, 71], [-272, -17]] as const) maple(x, z, 1);
  // placed from photographs
  for (const x of [-64, -72, -90, -99]) maple(x, 25, 0.95);
  for (const x of [-46, -62, -79, -90, -106, -113]) maple(x, -1.6, 0.85);
  for (const x of [-122, -131, -139, -150]) maple(x, 25.5, 0.9);
  for (const x of [-160, -176, -190, -207]) maple(x, -1.8, 0.85);
  for (const [x, z] of [[-213, 29], [-231, 31], [-291, -2], [-303, -2], [-316, -2], [-292, 29], [-305, 30], [-318, 31], [-22.5, 45], [-6, 38], [91, -1.5], [30, 22.5], [44, 22.5], [58, 22]] as const) maple(x, z, 0.95);
  for (let x = -330; x > -545; x -= 17) {
    maple(x, -3 - r() * 5, 0.9 + r() * 0.3);
    maple(x + 8, 28 + r() * 6, 0.9 + r() * 0.3);
  }
  for (const [x, z] of [[-338, -16], [-352, -22], [-384, -14], [-412, -24], [-436, -15], [-470, -20], [-345, 44], [-364, 52], [-392, 43], [-427, 50], [-452, 41]] as const) out.push({ x, z, size: 0.7 + r() * 0.6, kind: r() < 0.6 ? 'spruce' : 'maple' });
  out.push({ x: -199, z: 30, size: 1.15, kind: 'spruce' }, { x: -192.5, z: 33, size: 0.9, kind: 'spruce' }, { x: -114, z: 30.5, size: 0.8, kind: 'spruce' }, { x: -119, z: 34, size: 0.95, kind: 'spruce' }, { x: -160, z: -4, size: 0.85, kind: 'spruce' });
  return out;
})();
/** the maple that shakes off its snow when you touch it */
export const LOOSE_TREE = TREES.findIndex((t) => t.x < -205 && t.x > -219 && t.z > 20 && t.z < 35);

/** The traveller: alone in the avenue, below the clock, where you pass just after midnight. */
export const FIGURE = { x: -204.4, z: 15.4 } as const;

/** The town is flat; south of the campus the street runs down to the water. */
export function terrain(x: number): number {
  return -13.5 * smoothstep(0, 1, clamp((-x - 330) / 480));
}
export const LAKE = { y: -13.6, shore: -815 } as const;

const h2 = (i: number, j: number): number => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Smooth random bumps, 0..1. */
export function lump(x: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = x - i;
  const v = z - j;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b);
}

export interface Ground {
  y: number;
  /** 1 on roadway */
  road: number;
  /** 1 on shovelled pavement */
  walk: number;
}

/** Cleared paths that leave the pavements: from, to, half width. */
const PATHS: readonly (readonly [number, number, number, number, number])[] = [
  [-253.6, 19, -253.6, 35, 2.6], // to the tower door
  [-166, 20, -166, 36, 2.2], // Ontario Hall
  [-79, 20, -79, 40, 1.8], // Douglas Library
  [-81, 4, -81, -11, 1.8], // Dunning Hall
  [-133, 4, -133, -8, 1.8], // Richardson Hall
  [-180.5, 4, -180.5, -9, 2.4], // Ellis Hall
  [-6, 21, -6, 70, 2.2], // along Union Street
  [-203, 19, -203, 75, 1.7], // between Ontario and Grant Hall
  [-31, 20, -31, 70, 1.9],
];

const segment = (x: number, z: number, p: readonly [number, number, number, number, number]): number => {
  const ux = p[2] - p[0];
  const uz = p[3] - p[1];
  const k = clamp(((x - p[0]) * ux + (z - p[1]) * uz) / (ux * ux + uz * uz));
  return Math.hypot(x - p[0] - ux * k, z - p[1] - uz * k) - p[4];
};

/** How far a point is from cleared ground; negative = on it. The library forecourt is one big cleared plaza. */
function cleared(x: number, z: number): number {
  const a = Math.abs(z - AVENUE.z) - AVENUE.half;
  let d = a - AVENUE.walk;
  const union = Math.abs(x - UNION.x) - UNION.half;
  d = Math.min(d, union - (z < 0 ? 4.2 : 3.2));
  // plaza in front of the library, up to its walls
  const plaza = Math.max(-16 - x, x - 88, -12.5 - z - (x < 12 ? (12 - x) * 3.4 : 0), z - 8);
  d = Math.min(d, plaza);
  for (const p of PATHS) d = Math.min(d, segment(x, z, p));
  return d;
}

/** Snow surface. Roads are ploughed, pavements shovelled, with banks between and lawns under deep snow. */
export function groundAt(x: number, z: number, out: Ground = { y: 0, road: 0, walk: 0 }): Ground {
  const ave = Math.abs(z - AVENUE.z) - AVENUE.half;
  const union = Math.abs(x - UNION.x) - UNION.half;
  const road = Math.min(ave, union);
  const wide = Math.max(ave, union); // rounded corners at the crossing
  const corner = road > 0 && wide < 5 ? 5 - Math.hypot(5 - Math.min(5, ave), 5 - Math.min(5, union)) : road;
  const r = Math.min(road, corner);
  const free = cleared(x, z);
  const lawn = 0.3 + 0.2 * lump(x * 0.16, z * 0.16) + 0.08 * lump(x * 0.7 + 9, z * 0.7);
  const edge = free + 0.25 * (lump(x * 0.7, z * 0.7 + 4) - 0.5);
  const deep = smoothstep(-0.05, 0.4, edge);
  const bank = (0.22 + 0.42 * lump(x * 0.4 + 3, z * 0.4)) * smoothstep(0, 0.45, edge) * (1 - smoothstep(0.7, 2, edge));
  // the plough leaves a ridge along the kerb, broken where people cross
  const gap = smoothstep(1.2, 2.2, Math.min(Math.abs(x + 81), Math.abs(x + 133), Math.abs(x + 166), Math.abs(x + 203), Math.abs(x + 253.6) - 1.2, Math.max(0, Math.hypot(x - UNION.x, z - AVENUE.z) - 13)));
  const heap = smoothstep(0.15, 0.6, r) * (1 - smoothstep(0.8, 1.55, r)) * gap;
  const ridge = (0.16 + 0.34 * lump(x * 0.33, z * 0.33 + 7) + 0.14 * lump(x * 1.9, z * 2.3)) * heap;
  // the island in the middle of Union Street
  const island = smoothstep(0.75, 0.55, Math.abs(x - UNION.x)) * smoothstep(15, 16, Math.abs(z - AVENUE.z)) * 0.42;
  out.road = 1 - smoothstep(-0.1, 0.18, r);
  out.walk = (1 - out.road) * (1 - deep) * (1 - smoothstep(0.1, 0.5, heap)); // the ridge is loose snow, not trodden
  const base = AVENUE.kerb * smoothstep(-0.2, 0.4, r);
  out.y = terrain(x) + base + 0.025 * lump(x * 1.7, z * 1.7) + deep * (lawn + bank) + ridge + island * out.road;
  return out;
}

export const RAIL: readonly PoseKey[] = [
  // over the corner of Union Street: the library fills the picture
  { t: 0, pos: [-13, 9, 31.5], look: [10.5, 8.5, -12], fov: 56 },
  { t: 0.075, pos: [-17.5, 3.6, 24], look: [10.5, 10, -10], fov: 58 },
  { t: 0.15, pos: [-20.5, 2.5, 17.5], look: [6, 9.2, -14], fov: 58 },
  // turning left with the street
  { t: 0.215, pos: [-24, 2.3, 13.6], look: [-37, 5.2, -14], fov: 56 },
  { t: 0.28, pos: [-42, 2.2, 14], look: [-84, 6, -7], fov: 55 },
  // on the east side of the road, with everyone else walking the same way on your right
  { t: 0.35, pos: [-74, 2.1, 14.8], look: [-126, 6.5, 20], fov: 54 },
  { t: 0.43, pos: [-117, 2.0, 14.8], look: [-190, 9.5, 27], fov: 52 },
  // midnight: the tower ahead, the sky opens
  { t: 0.5, pos: [-160, 1.95, 14.6], look: [-232, 14, 31], fov: 54 },
  { t: 0.56, pos: [-180, 1.9, 14.2], look: [-224, 11, 24], fov: 58 },
  { t: 0.63, pos: [-201, 1.85, 13], look: [-242, 10.5, 27], fov: 58 },
  { t: 0.7, pos: [-222, 2.4, 12], look: [-253, 15.5, 37], fov: 58 },
  { t: 0.77, pos: [-240, 9.0, 8], look: [-255, 18, 36], fov: 56 },
  // from up here the street runs down to the frozen lake
  { t: 0.835, pos: [-250, 18.5, 11], look: [-330, 12, 22], fov: 56 },
  { t: 0.895, pos: [-253, 23.7, 24], look: [-254, 23.6, 38], fov: 50 },
  { t: 0.95, pos: [TOWER.x, 23.95, 35], look: [TOWER.x, 22.95, GLOBE[2]], fov: 47 },
  { t: 1, pos: [TOWER.x + 0.03, GLOBE[1] + 0.2, GLOBE[2] - 0.47], look: [TOWER.x, GLOBE[1] + 0.115, GLOBE[2]], fov: 36 },
];
