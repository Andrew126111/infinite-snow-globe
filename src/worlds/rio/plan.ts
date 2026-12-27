/**
 * Where everything is, in metres. No graphics here, so tests can check it.
 *
 * x runs along the beach, towards Leme and the Sugarloaf (north-east) is positive; +z goes out to sea,
 * -z into the town. The origin is the promenade near lifeguard post 3, at mean sea level. See
 * REFERENCE.md for what is measured and what is estimated.
 */
import { Vector3 } from 'three/webgpu';
import { clamp, lerp, smoothstep } from '../../core/math';

export const DOME = { centre: new Vector3(20, 50, 70), radius: 300 } as const;

/** Height of the promenade and the avenue above the sea. */
export const PROMENADE = 3.4;
/** Promenade from the kerb to the sand, and the house fronts. */
export const EDGE = { kerb: -6.5, sand: 8, houses: -52 } as const;
/** Where the sea meets the sand before midnight. */
export const WATERLINE = 66;

/** The beach is a crescent: how far the shore has swung out to sea at x. Fitted to the map. */
export const bend = (x: number): number => (x * x) / (x > 0 ? 10000 : 4600);

/** Height of the visible ground: promenade, dry sand, the wet slope, and the bottom of the sea. */
export function groundAt(x: number, z: number): number {
  const q = z - bend(x);
  if (q < EDGE.kerb) return PROMENADE - 0.14;
  if (q < EDGE.sand) return PROMENADE;
  if (q < 42) return lerp(2.9, 2.3, (q - EDGE.sand) / (42 - EDGE.sand));
  if (q < WATERLINE) return 2.3 * (1 - (q - 42) / (WATERLINE - 42)) ** 1.15;
  return (WATERLINE - q) * 0.045;
}

// ------------------------------------------------------------------ the seven waves

/** Seconds from one wave to the next. All seven are slow, so nobody has to be afraid of them. */
export const WAVES = 7;
export const BEAT = 2.3;
/** the wall stands this long after midnight, seconds */
export const RISEN = WAVES * BEAT + 1.5;
/** seconds the sea takes to lie down again */
export const SETTLE = 8;

/** Middle of the arch along the beach. */
export const ARCH = { x: 26, z: 71, wide: 19, high: 14.5, base: -1.2, apart: 76 } as const;

/** 0 = the sea lies flat, 1 = the wall stands. Every wave lifts it a seventh, overshoots a little and sinks back. */
export function risen(clock: number): number {
  if (clock <= 0) return 0;
  let k = 0;
  for (let n = 0; n < WAVES; n++) k += smoothstep(0, 1, (clock - n * BEAT) / (BEAT * 1.15));
  const phase = clock / BEAT - Math.floor(clock / BEAT);
  const breath = clock < WAVES * BEAT ? Math.sin(phase * Math.PI * 2) * 0.16 : 0;
  return clamp((k + breath) / WAVES);
}
/** Height of a jump over a wave, metres. `late` 0..1: nobody jumps at quite the same moment. */
export function jumpAt(clock: number, late: number): number {
  const c = clock - late * 0.4;
  if (c <= 0 || c >= WAVES * BEAT) return 0;
  const u = (c % BEAT) / 0.62;
  return u < 1 ? 0.34 * 4 * u * (1 - u) : 0;
}

/** How much of the rise reaches a place: nothing at the far ends, where wall and sea become one. */
export const reach = (x: number): number => smoothstep(235, 70, Math.abs(x - ARCH.x));
/** How far round the arch goes over the beach, radians: mostly an open crest, twice a pillar down to the sand. */
export const around = (x: number): number => {
  const d = (x - ARCH.x) / ARCH.apart;
  const near = Math.abs(d - Math.round(d - 0.5) - 0.5) * ARCH.apart; // metres to the nearest pillar
  return lerp(1.98, 3.02, smoothstep(25, 4, near));
};

/**
 * One point of the water: u along the beach in metres, v from the sea (0) to the edge of the water (1).
 * `edge` is how far up the sand the water reaches while it lies. The shader in sea.ts does the same.
 */
export function waterAt(x: number, v: number, k: number, edge: number, out = new Vector3()): Vector3 {
  const here = k * reach(x);
  const up = smoothstep(0, 0.55, here), over = smoothstep(0.4, 1, here);
  const fz = lerp(112, edge, v);
  const fy = Math.max(0, groundAt(0, fz)) + 0.03;
  const sz = 91 - 3.5 * Math.sin(v * 2.6), sy = ARCH.base + 13 * v;
  const a = v * around(x);
  const az = ARCH.z + ARCH.wide * Math.cos(a), ay = ARCH.base + ARCH.high * Math.sin(a) + 1.2 * v;
  return out.set(x, lerp(lerp(fy, sy, up), ay, over), lerp(lerp(fz, sz, up), az, over) + bend(x));
}

// ------------------------------------------------------------------ the way out

/** The round kiosk on the promenade. Its counter faces the avenue here; the sea shows through behind. */
export const KIOSK = { x: 67, z: 4.6, counter: 2.35, high: PROMENADE + 1.08 } as const;
export const GLASS = 0.08;
/** The globe stands in the lower half of a green coconut on the counter. */
export const BERTH = new Vector3(KIOSK.x, KIOSK.high, KIOSK.z - KIOSK.counter + 0.1);
/** Free spot for the postcard: centre on the counter, turned to the visitor. */
export const POSTCARD = { pos: [KIOSK.x - 0.17, KIOSK.high, KIOSK.z - KIOSK.counter + 0.01] as const, yaw: Math.PI };

/** Walkers' line over the sand, for keeping things and people out of the way. */
export const WAY: readonly (readonly [number, number])[] = [[-34, 98], [-28, 62.5], [38, 61.5], [48, 56], [55, 38], [60, 10], [62.5, -2], [66.6, 0]];
/** Distance from a place to the line above. */
export function awayFromWay(x: number, z: number): number {
  let best = Infinity;
  for (let i = 1; i < WAY.length; i++) {
    const [ax, az] = WAY[i - 1]!, [bx, bz] = WAY[i]!;
    const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2));
    best = Math.min(best, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z));
  }
  return best;
}

/** Hollows in the sand with candles whose light is worked out one by one. All at the edge of the lane. */
export const HOLLOWS: readonly (readonly [number, number])[] = [[-19, 59.6], [-3, 63.3], [13, 59.5], [28, 63.4], [45.4, 54.4], [58.7, 26.5]];
/** Smaller circles of candles and flowers along the lane, on both sides in turn. */
export const CIRCLES: readonly (readonly [number, number])[] = [
  [-13, 63.6], [-10.5, 59.2], [-6.5, 59.6], [1.5, 59.3], [4.5, 63.5], [8, 63.8], [17.5, 63.6], [19.5, 59.4], [23.5, 59.7], [33.5, 59.7], [35.5, 64.1], [40, 58.6], [44.8, 61.9], [50.2, 55.2],
  [49.6, 47.8], [54.8, 46.2], [52, 39.6], [56.9, 38], [53.8, 32], [58, 33.2], [55.4, 23.6], [59.6, 19], [56.8, 15.2], [52.6, 43.4], [57.6, 12.7], [61.7, 12.6], [58.3, 9.2],
];
/** Sunshades with chairs beside the lane, and the carts of people who sell drinks, corn and flowers. */
export const SHADES: readonly (readonly [number, number])[] = [[47.4, 43.5], [57.6, 44], [49.6, 34], [61.6, 37], [51.2, 25.5], [63.2, 28.5], [52.4, 17], [64.8, 16.5], [54.6, 11.4], [45, 24], [68.5, 34], [41.5, 37]];
export const CARTS: readonly (readonly [number, number])[] = [[62.2, 21.6], [50.2, 38.9], [55.4, 4.6], [74.4, -2.6], [36.5, 55.6], [6, 55.8], [-14, 55.6], [44, -3], [84, 3]];
/** Nobody stands inside these: x, z, metres. */
export const KEPT_FREE: readonly (readonly [number, number, number])[] = [
  ...HOLLOWS.map(([x, z]) => [x, z, 1.35] as const), ...CIRCLES.map(([x, z]) => [x, z, 0.8] as const), ...SHADES.map(([x, z]) => [x, z, 1.5] as const), ...CARTS.map(([x, z]) => [x, z, 1.25] as const), [KIOSK.x, KIOSK.z, 3.1],
];
