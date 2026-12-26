/**
 * Where everything is, in metres. No graphics here, so tests can check it.
 *
 * x runs along the river, upstream (west-south-west) is positive; -z goes into the hill, +z across the
 * Jialing to Jiangbei. The origin is the foot of the middle of Hongyadong, at the height of the
 * riverside road. See REFERENCE.md for what is measured and what is estimated.
 */
import { CatmullRomCurve3, Vector3 } from 'three/webgpu';
import { clamp, lerp, smoothstep } from '../../core/math';

/** Height of one storey. Eleven of them reach the street at the top of the cliff. */
export const FLOOR = 4.2;
export const TOP_STREET = FLOOR * 11;
/** River level in winter, below the road, and the lowest part of its bed. */
export const WATER = -9;
const BED = -21;
/** The two banks. */
export const NEAR_BANK = 36;
export const FAR_BANK = 590;

export const DOME = { centre: new Vector3(-12, 62, 92), radius: 300 } as const;

/** Qiansimen bridge: its middle line, deck and the one tower. Spans from the south: 80, 240, 312, 88. */
export const BRIDGE = { south: -48, north: 700, deck: 46, truss: 13, tower: 272, top: 146, piers: [32, 584] } as const;
export const bridgeX = (z: number): number => -108 + 0.0416 * z;

/** The stair street between two houses. */
export const STAIR = { x0: 34, x1: 39.8, foot: -2, head: -24.2, y: FLOOR * 3, landing: [-12, -14.2] } as const;
/** Roof terrace over the first three storeys. */
export const TERRACE = { x0: 39.8, x1: 72, z0: -24.2, z1: -2, y: FLOOR * 3 } as const;
/** Quay with the way out: a wooden boat that hangs in the air at the terrace edge. */
export const BERTH = new Vector3(53, TERRACE.y + 0.96, -0.95);

export const ROAD = { kerb: 5.5, far: 19, edge: 28.5 } as const;

/** Number of steps in one flight. */
export const STEPS = 39;
/** Height of the stair at z. `smooth` is what a walking person's eyes do. */
export function stairAt(z: number, smooth = false): number {
  const [a, b] = STAIR.landing;
  const flight = (from: number, to: number): number => {
    const k = clamp((from - z) / (from - to));
    return smooth ? k : Math.ceil(k * STEPS - 1e-6) / STEPS;
  };
  return (flight(STAIR.foot, a) + flight(b, STAIR.head)) * STAIR.y * 0.5;
}

/** Bottom of the river: a bank of rubble, then mud with bars and channels. */
export function bedAt(x: number, z: number): number {
  const bank = smoothstep(ROAD.edge + 1, 86, z) * (1 - smoothstep(520, FAR_BANK + 10, z));
  const bars = Math.sin(x * 0.017 + z * 0.021 + Math.sin(x * 0.006) * 2) * 1.5 + Math.sin(x * 0.041 - z * 0.013) * 0.7;
  return lerp(-6.5, BED + bars, bank);
}

/** Height of the visible ground. */
export function groundAt(x: number, z: number): number {
  if (z > ROAD.edge) return bedAt(x, z);
  if (z > ROAD.far || (z > 0 && z < ROAD.kerb)) return 0.14;
  if (z > 0) return 0;
  if (x > STAIR.x0 && x < STAIR.x1 && z > STAIR.head) return stairAt(z) + 0.14;
  if (x >= STAIR.x0 && x < TERRACE.x1 && z >= -28) return TERRACE.y;
  if (x > -74 && x < -60 && z > -20) return FLOOR * 3; // over the stone gate
  return TOP_STREET;
}

// ------------------------------------------------------------------ the river in the sky

/** Half the width and the thickness of the river where it is highest. */
export const SKY_WIDTH = 37;
export const SKY_DEPTH = 11;
/** Seconds the rise needs: each stretch takes LIFT, and the last one starts LAG after the first. */
export const LIFT = 9;
export const LAG = 7;
export const RISEN = LIFT + LAG;

const PATH = new CatmullRomCurve3(
  ([[1500, WATER, 313], [1100, WATER, 313], [780, WATER, 313], [540, 4, 296], [345, 42, 236], [205, 77, 146], [88, 92, 40], [-22, 97, -38], [-128, 103, -26], [-226, 102, 66], [-350, 74, 190], [-540, 18, 288], [-780, WATER, 313], [-1100, WATER, 313], [-1500, WATER, 313]] as const).map((p) => new Vector3(...p)),
  false,
  'centripetal',
);
export interface Station { at: Vector3; up: Vector3; side: Vector3; half: number; thick: number }
/** Points along the river when it has risen, from upstream to downstream, evenly spaced. */
export function stations(n: number): Station[] {
  return PATH.getSpacedPoints(n - 1).map((at, i, all) => {
    const along = all[Math.min(n - 1, i + 1)]!.clone().sub(all[Math.max(0, i - 1)]!).normalize();
    const side = new Vector3(0, 1, 0).cross(along).negate().normalize();
    if (side.z < 0) side.negate();
    const up = along.clone().cross(side).normalize();
    if (up.y < 0) up.negate();
    // it leans into the bend like water in a race
    const lean = 0.24 * Math.exp(-(((at.x + 20) / 190) ** 2));
    up.applyAxisAngle(along, side.clone().cross(up).dot(along) > 0 ? -lean : lean);
    side.addScaledVector(up, -side.dot(up)).normalize();
    const k = smoothstep(WATER, 60, at.y);
    return { at, up, side, half: lerp((FAR_BANK - NEAR_BANK) / 2, SKY_WIDTH, Math.pow(k, 0.45)), thick: lerp(1, SKY_DEPTH, smoothstep(0, 0.4, k)) };
  });
}
/** How far a stretch has risen: along is 0 upstream and 1 downstream, clock is seconds since midnight. */
export const risen = (along: number, clock: number): number => clamp((clock - clamp((along - 0.2) / 0.6) * LAG) / LIFT);

// ------------------------------------------------------------------ the houses

/** One house of the stack: x from and to, front and back, lowest floor, number of floors. */
export interface House { x0: number; x1: number; front: number; back: number; from: number; floors: number; seed: number; roof: 'gable' | 'deck' | 'tiers'; stone?: number }
const h = (x0: number, x1: number, front: number, back: number, from: number, floors: number, seed: number, roof: House['roof'] = 'gable', stone = 0): House => ({ x0, x1, front, back, from, floors, seed, roof, stone });
export const HOUSES: readonly House[] = [
  // at the riverside road, from the bridge upstream
  h(-93, -74, 0, -20, 0, 6, 1), h(-74, -60, -1.2, -20, 0, 3, 2, 'deck', 3), h(-60, -42, 0, -18, 0, 5, 3), h(-42, -25, -1, -19, 0, 6, 4), h(-25, -6, 0.2, -18, 0, 5, 5), h(-6, 14, -1, -20, 0, 6, 6), h(14, 34, 0, -21, 0, 5, 7),
  h(39.8, 72, -2, -24.2, 0, 3, 8, 'deck', 1), h(72, 90, -0.6, -20, 0, 5, 9),
  // the second row, further up the hill
  h(-90, -64, -21, -40, 3, 6, 11), h(-64, -36, -20, -40, 3, 5, 12), h(-36, -10, -21, -41, 4, 5, 13), h(-10, 13, -22, -41, 4, 4, 14), h(13, 33, -23, -41, 3, 6, 15), h(34, 53, -28, -43, 3, 5, 16), h(53, 73, -26.5, -43, 3, 6, 17),
  // the third row and the street at the top
  h(-93, -40, -43, -60, 7, 4, 21, 'deck', 11), h(-40, 20, -44, -60, 8, 3, 22, 'deck', 11), h(20, 62, -45, -60, 8, 3, 23, 'deck', 11),
  // the stacked tower house at the upstream end
  h(73, 100, -21, -48, 0, 15, 31, 'tiers'),
];

/** The small group of houses and pavilions on the slope further upstream. */
export const UPSTREAM: readonly House[] = [h(150, 166, -6, -20, 0, 4, 41), h(166, 180, -9, -24, 1, 4, 42), h(180, 192, -5, -18, 0, 3, 43), h(158, 172, -22, -34, 4, 3, 44)];
