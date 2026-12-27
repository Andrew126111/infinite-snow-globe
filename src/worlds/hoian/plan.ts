/**
 * Where everything is, in metres. No graphics here, so tests can check it.
 *
 * x runs east, z runs south, y = 0 is the water. The origin is a point on Tran Phu street, 105 m east of the
 * covered bridge. The banks, the bridges, the canal and the first rows of houses follow OpenStreetMap; see
 * REFERENCE.md for what is measured and what is estimated.
 */
import { Vector3 } from 'three/webgpu';
import { clamp, lerp, Pose, type PoseKey, Rail, rng, smoothstep } from '../../core/math';

export type P2 = readonly [number, number];

/** Height of the quay above the water. */
export const QUAY = 1.15;
export const DOME = { centre: new Vector3(-62, 34, 52), radius: 178 } as const;

/** The three banks, each as a line with the water on its left hand when you walk along it from first to last. */
export const OLD_BANK: readonly P2[] = [[330, 118], [110, 98.5], [20, 87.5], [-41.2, 60.4], [-98.4, 30.6], [-100.6, 25.1], [-99.4, -8], [-98, -83], [-86, -130]];
export const WEST_BANK: readonly P2[] = [[-98, -130], [-108.4, -83], [-109.2, -8.3], [-111.3, 23.5], [-116.7, 29.7], [-122.5, 29.5], [-184.5, 12.2], [-240, 6], [-360, 20]];
export const SOUTH_BANK: readonly P2[] = [[-360, 78], [-223.9, 57.4], [-160.2, 65.5], [-87.7, 87.3], [-62.8, 96.4], [-46.3, 94.2], [-11.3, 107.2], [11.9, 113.4], [60.7, 133.3], [137.7, 146.8], [330, 176]];
/** The land behind each bank, closed far outside the glass. */
export const LANDS: readonly (readonly P2[])[] = [
  [...OLD_BANK, [-86, -420], [330, -420]],
  [...WEST_BANK, [-420, 20], [-420, -420], [-98, -420]],
  [...SOUTH_BANK, [330, 460], [-420, 460], [-420, 78]],
];

function inside(poly: readonly P2[], x: number, z: number): boolean {
  let is = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]!, [xj, zj] = poly[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) is = !is;
  }
  return is;
}
export const onLand = (x: number, z: number): boolean => LANDS.some((l) => inside(l, x, z));

/** The footbridge to An Hoi: 50 m long, with a gentle arch. */
export const AN_HOI = { a: [-55.6, 50.5], b: [-62.9, 98], width: 4.6, rise: 1.35 } as const;
/** The little bridge over the mouth of the canal. */
export const MOUTH = { a: [-98.2, 24], b: [-113.2, 25.4], width: 2, y: 1.42 } as const;
/** The covered bridge: 18 m long, 3 m wide, with its small temple on the upstream side. */
export const COVERED = { x0: -114, x1: -96, z: -12, half: 1.75, deck: 2.05 } as const;

function along(b: { a: P2 | readonly [number, number]; b: P2 | readonly [number, number]; width: number }, x: number, z: number): number | null {
  const [dx, dz] = [b.b[0] - b.a[0], b.b[1] - b.a[1]];
  const l = Math.hypot(dx, dz);
  const k = ((x - b.a[0]) * dx + (z - b.a[1]) * dz) / (l * l);
  const off = Math.abs((x - b.a[0]) * dz - (z - b.a[1]) * dx) / l;
  return k >= -0.01 && k <= 1.01 && off <= b.width / 2 ? k : null;
}
export const anHoiDeck = (k: number): number => QUAY + 0.08 + AN_HOI.rise * Math.sin(Math.PI * clamp(k)) ** 0.8;
/** The floor of the covered bridge climbs to the middle. */
export const coveredDeck = (x: number): number => QUAY + 0.1 + (COVERED.deck - QUAY) * smoothstep(0, 5, Math.min(x - COVERED.x0, COVERED.x1 - x));

/** Height of the visible ground, the decks of the bridges, or the water. */
export function groundAt(x: number, z: number): number {
  const a = along(AN_HOI, x, z);
  if (a !== null) return anHoiDeck(a);
  if (along(MOUTH, x, z) !== null) return MOUTH.y;
  if (x > COVERED.x0 && x < COVERED.x1 && Math.abs(z - COVERED.z) < COVERED.half) return coveredDeck(x);
  return onLand(x, z) ? QUAY : 0;
}

// ------------------------------------------------------------------ houses

/**
 * One old house. (x, z) is the middle of its front at street level, `turn` the direction it faces, turned
 * around y with 0 = south.
 */
export interface House { x: number; z: number; turn: number; wide: number; deep: number; kind: 'timber' | 'low' | 'balcony' | 'french' | 'plain'; seed: number; near: boolean }

/** Houses side by side along a line; the street is on the left hand when walking from a to b. */
function terrace(out: House[], a: P2, b: P2, seed: number, near: boolean, gaps: readonly number[] = []): void {
  const random = rng(seed);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [dx, dz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const turn = Math.atan2(dz, -dx);
  let at = 0;
  let i = 0;
  let last = '';
  while (at < len - 3) {
    let wide = 5.2 + random() * 3.4;
    if (len - at - wide < 4) wide = len - at;
    const mid = at + wide / 2;
    const kinds = near ? (['timber', 'balcony', 'low', 'french', 'balcony', 'timber'] as const) : (['plain', 'balcony', 'plain', 'low'] as const);
    let kind = kinds[Math.floor(random() * kinds.length)]!;
    if (kind === last) kind = kinds[(kinds.indexOf(kind as never) + 1) % kinds.length]!;
    last = kind;
    const back = random() * 0.7;
    if (!gaps.includes(i)) out.push({ x: a[0] + dx * mid + dz * back * -1, z: a[1] + dz * mid + dx * back, turn, wide: wide - 0.04, deep: 11 + random() * 6, kind, seed: seed * 100 + i, near });
    at += wide;
    i++;
  }
}

function plan(): House[] {
  const out: House[] = [];
  // the river front of the old town, Bach Dang street, from east to west
  terrace(out, [108, 88.4], [23.6, 77.4], 11, true);
  terrace(out, [22.5, 77], [-26, 55.6], 12, true);
  terrace(out, [-35.5, 51.4], [-50.5, 43.6], 13, true);
  terrace(out, [-60.4, 38.4], [-88.8, 23.8], 14, true);
  // up the canal to the covered bridge, both sides
  terrace(out, [-91.2, 20.6], [-90.4, -8.6], 15, true);
  terrace(out, [-90, -16.4], [-89, -74], 16, true);
  terrace(out, [-117.6, -56], [-118, -17.6], 17, true);
  terrace(out, [-118.2, -8], [-120, 19.4], 18, true);
  // west of the canal, along the water
  terrace(out, [-124, 20.4], [-184, 3.4], 19, true);
  terrace(out, [-185, 3], [-262, -4], 20, false);
  // An Hoi, facing the old town
  terrace(out, [-226, 66.6], [-160, 75], 21, false);
  terrace(out, [-159, 75.4], [-92, 95.4], 22, true);
  terrace(out, [-88, 97], [-70, 104.4], 23, true);
  terrace(out, [-54, 104], [-12, 116.6], 24, true);
  terrace(out, [-11, 117], [58, 142.4], 25, true);
  terrace(out, [59, 142.8], [140, 157], 26, false);
  return out;
}
export const HOUSES: readonly House[] = plan();

/** Roofs behind the first rows: x, z, turn, width, depth, eaves. */
export async function backRows(breathe: () => Promise<void> = async () => {}): Promise<readonly (readonly [number, number, number, number, number, number])[]> {
  const random = rng(77);
  const out: (readonly [number, number, number, number, number, number])[] = [];
  const clear = (x: number, z: number): boolean =>
    onLand(x, z) && onLand(x + 7, z) && onLand(x - 7, z) && onLand(x, z + 9) && onLand(x, z - 9) &&
    HOUSES.every((h) => Math.hypot(h.x - Math.sin(h.turn) * h.deep * 0.5 - x, h.z - Math.cos(h.turn) * h.deep * 0.5 - z) > 12.5 && Math.hypot(h.x - x, h.z - z) > 10) &&
    !(x > -128 && x < -84 && z > -90 && z < 20) && !(Math.abs(x + 55) < 7 && z > -8);
  for (let z = -128; z < 226; z += 14) {
    if ((z + 128) % 56 === 0) await breathe();
    for (let x = -250; x < 128; x += 9.5) {
      const [px, pz] = [x + (random() - 0.5) * 3, z + (random() - 0.5) * 4];
      if (Math.hypot(px - DOME.centre.x, pz - DOME.centre.z) > 236 || !clear(px, pz) || random() < 0.07) continue;
      out.push([px, pz, (random() - 0.5) * 0.16 + (random() < 0.25 ? Math.PI / 2 : 0), 7 + random() * 3, 9 + random() * 4, 3.4 + random() * 4.2]);
    }
  }
  return out;
}

// ------------------------------------------------------------------ the walk

/** Where the glass comes to rest at the end: on the bench of a lantern maker, by the canal wall. */
export const BENCH = new Vector3(-97.4, QUAY + 0.74, -4.4);
export const GLASS = 0.13;
const EYE = 1.68;
/** A flat empty place on the bench beside the glass, 16 x 11 cm and more, lit by the maker's lamp. */
export const POSTCARD = { pos: [BENCH.x + 0.335, BENCH.y, BENCH.z + 0.12], yaw: -0.12 } as const;
/** Middle of the open water in front of the canal, where the picture turns over. */
export const TURN = { x: -104, z: 52, from: 0.575, to: 0.725 } as const;
/** From here on you are in the other time. */
export const SWAP = 0.65;
/** The crowd starts to count here, and midnight has come by here at the latest. */
export const COUNT = 0.33;
export const MIDNIGHT = 0.47;
/** Seconds after midnight: the water is still, the first lantern below is lit, the last one is. */
export const STILL = 4.2;
export const FIRST_LAMP = 6.6;
export const ALL_LIT = 14;

const Y = QUAY + EYE;
const KEYS: readonly PoseKey[] = [
  { t: 0, pos: [-28, 78, 226], look: [-56, 4, 40], fov: 54 },
  { t: 0.05, pos: [24, 32, 146], look: [-40, 3, 72], fov: 55 },
  { t: 0.095, pos: [26, 5.2, 104], look: [-42, 5, 80], fov: 56 },
  { t: 0.145, pos: [2, 2.1, 93.5], look: [-60, 5.2, 66], fov: 56 },
  { t: 0.19, pos: [-24, 2.3, 76], look: [-64, 5, 42], fov: 56 },
  { t: 0.225, pos: [-35.5, Y, 59.6], look: [-60, 4.5, 41], fov: 56 },
  { t: 0.3, pos: [-52.5, Y, 50.4], look: [-78, 4.3, 32], fov: 56 },
  { t: 0.385, pos: [-73, Y, 40.6], look: [-104, 4.0, 14], fov: 56 },
  { t: 0.435, pos: [-85, Y - 0.05, 39.4], look: [-109, 3.0, -4], fov: 54 },
  { t: 0.5, pos: [-101, 2.3, 50.6], look: [-104.4, 1.2, -10], fov: 50 },
  { t: TURN.from, pos: [TURN.x, 2.2, TURN.z], look: [-104.4, 1.0, -10], fov: 50 },
  { t: TURN.to, pos: [TURN.x, 1.95, TURN.z], look: [-104.4, 1.6, -10], fov: 50 },
  { t: 0.765, pos: [-101.4, 2.2, 41], look: [-103, 2.2, -10], fov: 52 },
  { t: 0.805, pos: [-95.6, Y, 27.4], look: [-101.4, 3, -12], fov: 55 },
  { t: 0.88, pos: [-95.6, Y, 11], look: [-101.6, 3, -12], fov: 55 },
  { t: 0.94, pos: [-96, Y - 0.08, 0.6], look: [-98.8, 2.3, -8], fov: 52 },
  { t: 0.975, pos: [-96.9, BENCH.y + 0.42, -2.5], look: [-97.4, BENCH.y + 0.2, -4.4], fov: 46 },
  { t: 1, pos: [BENCH.x + 0.12, BENCH.y + 0.215, BENCH.z + 0.78], look: [BENCH.x + 0.065, BENCH.y + 0.145, BENCH.z], fov: 38 },
];

/**
 * The earliest the clock may stand here, in seconds since midnight. Whoever hurries drags it along; whoever
 * stands still hears it tick by itself. So nobody misses the count, and 0 is always the stroke.
 */
export function clockAt(t: number): number {
  if (t < COUNT) return -99;
  if (t < MIDNIGHT) return lerp(-10.5, 0, (t - COUNT) / (MIDNIGHT - COUNT));
  return lerp(0, ALL_LIT, clamp((t - MIDNIGHT) / (TURN.from + 0.015 - MIDNIGHT))) + 6 * smoothstep(TURN.from, TURN.to, t);
}
/** What the crowd shouts: 10 to 1, then 0; null before the count. */
export const countAt = (clock: number): number | null => (clock < -10 ? null : Math.max(0, Math.ceil(-clock)));

/** How far the picture has turned over: 0 = upright, 0.5 = straight down into the water, 1 = upright on the other side. */
export const turned = (t: number): number => {
  const k = clamp((t - TURN.from) / (TURN.to - TURN.from));
  // even speed in the middle, slow at both ends
  return smoothstep(0, 1, k) * 0.6 + k * k * k * (k * (k * 6 - 15) + 10) * 0.4;
};

const X = new Vector3(1, 0, 0);
/**
 * The way through the town. In the middle of it you lean over the water and keep leaning: down past your own
 * feet, through the surface, and up again on the other side. There is no roll, so the horizon never tilts.
 *
 * Straight down into a mirror and straight up into the sky are the same picture. At that instant the
 * camera jumps from one to the other, and the world changes to its older self: see `SWAP`.
 */
export class TurningRail extends Rail {
  /** calm mode: nobody turns, the light changes instead */
  calm = false;
  constructor() {
    super(KEYS);
  }
  override sample(t: number, out: Pose): Pose {
    super.sample(t, out);
    if (this.calm || t <= TURN.from || t >= TURN.to) return out;
    const k = turned(t);
    // the pitch the plain path has here, and from there the long way round
    const own = Math.asin(clamp(-2 * (out.quat.y * out.quat.z - out.quat.w * out.quat.x), -1, 1));
    const past = t >= SWAP;
    const tilt = past ? (Math.PI / 2 - own) * (2 - 2 * k) : -(Math.PI / 2 + own) * 2 * k;
    out.quat.multiply(PITCH.setFromAxisAngle(X, tilt));
    const near = Math.exp(-(((t - SWAP) / 0.02) ** 2));
    out.pos.y = lerp(out.pos.y, 0.32, near);
    out.fov = lerp(out.fov, 58, Math.sin(Math.PI * k) ** 2);
    return out;
  }
}
const PITCH = new Pose().quat;

