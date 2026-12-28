/**
 * Where everything is, in metres. No graphics here, so tests can check it.
 *
 * The street runs along z at x = 0. Our house stands on its west side and looks across the road (+x)
 * at a small green; right behind the green is the glass of the globe. The origin is on the road.
 */
import { Vector3 } from 'three/webgpu';
import { clamp, lerp, smoothstep } from '../../core/math';

export const DOME = { centre: new Vector3(-36, 6, 0), radius: 56 } as const;

export const ROAD = 3.3;
export const WALK = { from: 4.3, to: 5.9 } as const;

/** Our house: front wall, back wall, sides; floors above the road; ceiling heights. */
export const HOUSE = { front: -9.5, back: -18.9, south: 4.1, north: -4.1, ground: 0.5, upper: 3.3, ceiling: 2.52, eaves: 5.95, ridge: 9.3 } as const;
/** Wall between the hall (north) and the rooms (south). */
export const HALL = -1.4;
/** Wall between the living room (front) and the kitchen (back). */
export const MID = -14.1;
export const DOOR = { z: -2.45, width: 0.92, height: 2.04 } as const;
/** Stairs along the north wall, climbing towards the street. 15 risers of 187 mm, treads of 262 mm. */
export const STAIRS = { risers: 15, foot: -17.35, top: -13.68, z0: -4.02, z1: -3.06 } as const;
/** The bedroom window, the biggest one of the house. */
export const WINDOW = { z: 1.45, y: HOUSE.upper + 1.48, w: 2.3, h: 1.5 } as const;
export const DESK = { x: -9.94, z: 1.45, y: HOUSE.upper + 0.74, w: 1.7, d: 0.68 } as const;
/** The way out: a globe on the desk. */
export const STAND = new Vector3(-9.9, DESK.y, 1.32);
/** Kept clear for the postcard of this place: its middle on the desk, and its turn. */
export const CARD = { angle: -62, away: 2.75 } as const;
const beside = -Math.PI / 2 + (CARD.angle * Math.PI) / 180;
export const POSTCARD = { pos: [STAND.x + Math.sin(beside) * 0.08 * CARD.away, DESK.y, STAND.z + Math.cos(beside) * 0.08 * CARD.away], yaw: -Math.PI / 2 + 0.42 } as const;

/** The eye: centre of the eyeball and metres for each millimetre of a real one. */
export const EYE = { centre: new Vector3(36, 7.6, WINDOW.z + 1.2), scale: 1.2 } as const;

/** Height of the stairs at x. `smooth` is what a walking person's eyes do. */
export function stairAt(x: number, smooth = false): number {
  const k = clamp((x - STAIRS.foot) / (STAIRS.top - STAIRS.foot));
  const n = STAIRS.risers;
  return HOUSE.ground + (HOUSE.upper - HOUSE.ground) * (smooth ? k : Math.min(1, Math.floor(k * (n - 1) + 1.0001) / n) * (x < STAIRS.foot ? 0 : 1));
}

/** Snow has drifted up against the inside of the glass. */
export function driftAt(x: number, z: number): number {
  const d = Math.hypot(x - DOME.centre.x, z - DOME.centre.z);
  const k = smoothstep(48, 55, d);
  return k * k * 2.3 * (1 + 0.3 * Math.sin(z * 0.31 + x * 0.2) + 0.16 * Math.sin(z * 0.9));
}

const PATHS: readonly (readonly [number, number, number, number, number])[] = [
  // dug paths to the doors: x from, x to, z from, z to, how clean
  [-9.6, -4, DOOR.z - 0.75, DOOR.z + 0.75, 1], [-9.6, -4, 12.2, 13.6, 1], [-9.6, -4, -17.6, -16.2, 1], [4, 8.6, -18, -16.6, 1], [4, 8.6, 15.4, 16.8, 1], [-9.6, -4, 25.6, 27, 0.8], [-9.6, -4, -32, -30.6, 0.8],
];
/** 0 = deep snow, 1 = dug or driven. */
export function clearedAt(x: number, z: number): number {
  const road = smoothstep(ROAD + 0.5, ROAD - 0.1, Math.abs(x));
  const back = smoothstep(3.4, 2.8, Math.abs(x + 44));
  const walk = smoothstep(WALK.from - 0.25, WALK.from + 0.1, Math.abs(x)) * smoothstep(WALK.to + 0.3, WALK.to, Math.abs(x));
  let k = Math.max(road, back, walk * 0.94);
  for (const [x0, x1, z0, z1, clean] of PATHS) k = Math.max(k, smoothstep(x0 - 0.2, x0, x) * smoothstep(x1 + 0.2, x1, x) * smoothstep(z0 - 0.3, z0 + 0.05, z) * smoothstep(z1 + 0.3, z1 - 0.05, z) * clean);
  return k;
}
/** Height of the visible ground. */
export function groundAt(x: number, z: number): number {
  const lump = Math.sin(x * 0.7 + z * 0.4) * 0.05 + Math.sin(x * 1.9 - z * 1.3) * 0.025 + Math.sin(z * 2.7 + x * 0.6) * 0.012;
  const deep = 0.42 + lump * 1.6;
  const edge = Math.abs(x);
  // what the plough and the shovels threw up lies along the kerb
  const bank = Math.exp(-(((edge - 3.85) / 0.42) ** 2)) * (0.34 + 0.2 * Math.sin(z * 0.8) + 0.1 * Math.sin(z * 2.3 + x));
  const cleared = clearedAt(x, z);
  const on = edge > ROAD + 0.7 ? 0.12 : 0;
  return lerp(deep + 0.05, on + 0.03 + lump * 0.25, cleared) + bank * (1 - cleared) + driftAt(x, z);
}

// ------------------------------------------------------------------ neighbours

export interface House {
  /** the middle of the front wall, and which way it faces: 1 = east (+x), -1 = west */
  x: number; z: number; face: 1 | -1;
  wide: number; deep: number;
  /** height of the eaves and of the ridge above the ground */
  eaves: number; ridge: number;
  /** gable towards the street, or eaves */
  gable: boolean;
  wall: number; trim: number; skin: 'boards' | 'brick' | 'plaster';
  seed: number;
  /** how close you get: 2 = near the way, 1 = across a garden, 0 = far */
  near: 0 | 1 | 2;
  /** lean, radians: the ground settles towards the edge of the world */
  tilt: number;
}
const h = (x: number, z: number, face: 1 | -1, wide: number, deep: number, eaves: number, ridge: number, gable: boolean, wall: number, skin: House['skin'], seed: number, near: House['near'], tilt = 0, trim = 0xd8d2c4): House => ({ x, z, face, wide, deep, eaves, ridge, gable, wall, trim, skin, seed, near, tilt });
export const HOUSES: readonly House[] = [
  h(-9.7, 14.6, 1, 8.6, 9, 5.4, 9, true, 0x6d7f86, 'boards', 1, 2), h(-9.2, -15, 1, 8.2, 9, 5.7, 8.7, false, 0x8a4a38, 'brick', 2, 2),
  h(-9.9, 28.3, 1, 9.2, 8.6, 3.4, 7.6, false, 0xa88a52, 'boards', 3, 2, 0.022), h(-9.6, -29.4, 1, 8.4, 8.8, 5.5, 9.2, true, 0x5e6b55, 'boards', 4, 2, -0.026),
  h(-10.4, 41.4, 1, 7.6, 7.6, 5.2, 8.2, true, 0xb0a698, 'plaster', 5, 1, 0.05), h(-10.2, -42, 1, 7.6, 7.6, 3.3, 7, false, 0x7a5148, 'brick', 6, 1, -0.055),
  h(8.4, 17.4, -1, 7.6, 6.2, 3.3, 6.9, true, 0x9a5f4c, 'boards', 7, 2, 0.035), h(8.4, -17.6, -1, 7.8, 6.2, 5.1, 8, false, 0x8d948c, 'plaster', 8, 2, -0.032),
  // the next street, back to back with ours
  ...[-39, -25.5, -12.6, 0.8, 14, 27.4, 40].map((z, i) => h(-37.4, z, -1, 8 + (i % 3) * 0.5, 8.6, i % 2 ? 5.5 : 3.6, i % 2 ? 8.8 : 7.6, i % 3 !== 1, [0x7d7468, 0x5d6d74, 0x9b8a6a, 0x84503f, 0x6f7a68, 0xa39a8e, 0x6a5a58][i]!, i % 4 === 3 ? 'brick' : 'boards', 20 + i, 1)),
  ...[-33, -19.4, -6, 7.6, 21, 34].map((z, i) => h(-51, z, 1, 8.2, 8.4, i % 2 ? 3.7 : 5.6, i % 2 ? 7.6 : 9, i % 3 === 1, [0x8c5a48, 0x79858a, 0xa2977c, 0x5c6654, 0x90867a, 0x74564c][i]!, 'boards', 30 + i, 0)),
  ...[-24, -9.6, 5, 19.4].map((z, i) => h(-69, z, 1, 8.6, 8, i % 2 ? 5.6 : 3.8, i % 2 ? 9 : 7.8, i % 2 === 0, [0x6e6a62, 0x7f5146, 0x5d6b70, 0x998b70][i]!, 'boards', 40 + i, 0)),
];

/** Street lamps: foot of the post; the lamp hangs over the road. */
export const LAMPS: readonly { x: number; z: number; y: number }[] = [
  { x: -3.9, z: 7.6, y: 5 }, { x: 3.9, z: -8.6, y: 5 }, { x: -3.9, z: -23, y: 5 }, { x: 3.9, z: 23.5, y: 5 }, { x: -3.9, z: 37, y: 5 }, { x: -47.6, z: -13, y: 5 }, { x: -47.6, z: 14, y: 5 },
];
export const SNOWMAN = new Vector3(10.3, 0, -3.1);
export const FIR = new Vector3(13.4, 0, 5.4);
/** The traveller is home: their red umbrella stands open in the hall to dry. */
export const UMBRELLA = new Vector3(-12.2, HOUSE.ground, -3.05);
export const TREES: readonly (readonly [number, number, number])[] = [[-7.2, 7.4, 1], [6.9, -11, 0.92], [-6.9, -9.4, 0.8], [7.3, 11.3, 0.95], [-6.8, 21.6, 1.05], [-7, -22.6, 1], [6.9, 27, 0.8], [6.8, -27.4, 0.85], [-24, 6, 1.1], [-25, -8, 1], [-23.5, 21, 0.9], [-24, -22, 1.05], [-6.7, 35, 0.8], [-6.7, -36, 0.8], [15.4, -9.4, 0.7]];
/** Cars asleep at the kerb: x, z, heading 1 or -1. */
export const CARS: readonly (readonly [number, number, 1 | -1])[] = [[-2.35, 16.2, 1], [2.35, -14.6, -1], [-2.35, -12.4, 1], [2.35, 13, -1], [-2.35, 27.6, 1], [-2.35, -31, 1], [-41.9, 5, 1], [-41.9, -18, 1]];

// ------------------------------------------------------------------ the moment

/** Part of the walk at which the house starts to tremble. */
export const TREMBLE = 0.725;
/** Seconds after that: snow whirls, the shadow passes, the eye is there, looks round, finds you, smiles, blinks. */
export const BEATS = { whirl: 0.6, shadow: 2.2, arrive: 3.6, there: 7.2, search: 8.4, found: 12.6, smile: 14, blink: 17.6, settled: 20 } as const;

export interface EyeState {
  /** 0 = far off in the dark, 1 = at the glass */
  near: number;
  /** where it looks, radians: + = to your right, + = up */
  yaw: number; pitch: number;
  /** 0 open .. 1 closed */
  blink: number;
  smile: number;
  /** radius of the pupil, millimetres */
  pupil: number;
}
const bump = (t: number, at: number, close: number, open: number): number => smoothstep(at, at + close, t) * (1 - smoothstep(at + close + 0.04, at + close + open, t));
/** A look somewhere: fast, then still. */
const GLANCES: readonly (readonly [number, number, number])[] = [[0, 0.1, -0.16], [8.4, -0.34, -0.2], [9.5, -0.2, -0.24], [10.4, 0.26, -0.21], [11.5, 0.12, -0.13], [12.6, 0, 0]];
/** What the eye does `t` seconds after the first tremble. `you` = direction from the eye to the visitor. */
export function eyeAt(t: number, you: { yaw: number; pitch: number }): EyeState {
  let yaw = 0, pitch = 0;
  GLANCES.forEach(([at, y, p], i) => {
    const last = i === GLANCES.length - 1;
    const k = i === 0 ? 1 : smoothstep(at, at + (last ? 0.16 : 0.075), t);
    yaw = lerp(yaw, last ? you.yaw : you.yaw + y, k);
    pitch = lerp(pitch, last ? you.pitch : you.pitch + p, k);
  });
  // eyes are never quite still
  const still = Math.floor(t * 1.7) + 0.5;
  yaw += Math.sin(still * 12.99) * 0.006 + Math.sin(t * 0.9) * 0.002;
  pitch += Math.sin(still * 7.31) * 0.004;
  const smile = smoothstep(BEATS.smile, BEATS.smile + 1.7, t);
  const slow = bump(t, BEATS.blink, 0.42, 0.75);
  // later it blinks now and then, like anybody
  const again = t > 23 ? bump((t - 23) % 6.3, 1, 0.09, 0.2) : 0;
  const blink = clamp(Math.max(bump(t, BEATS.there + 0.35, 0.1, 0.22), slow, again));
  // the bright little street makes the pupil small; finding you makes it wide
  const light = lerp(4, 2.1, smoothstep(BEATS.there - 1.6, BEATS.there + 1, t));
  const pupil = lerp(light, 3.3, smoothstep(BEATS.found + 0.25, BEATS.found + 1.8, t)) + 0.09 * Math.sin(t * 1.7) + 0.05 * Math.sin(t * 4.1) - 0.35 * bump(t, BEATS.blink + 0.9, 0.3, 1.2);
  return { near: smoothstep(BEATS.arrive, BEATS.there, t), yaw, pitch, blink, smile, pupil };
}
/** The snow outside, turned round all at once: how far, radians, and how far flakes are thrown up, metres. */
export function whirlAt(t: number, calm: boolean): [number, number] {
  if (t < BEATS.whirl) return [0, 0];
  const c = t - BEATS.whirl, k = calm ? 0.25 : 1;
  return [k * 6.5 * (1 - Math.exp(-c / 3.4)) + 0.02 * c, k * 1.6 * smoothstep(0, 1.2, c) * (1 - 0.8 * smoothstep(5, 13, c))];
}
