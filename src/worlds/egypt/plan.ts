/**
 * Where everything on the plateau is, in metres. No graphics here, so tests can check it.
 *
 * x is east and -z is north. The camp is at the origin. It stands where a well-known kind of photo is
 * taken: in the dunes south-west of Menkaure's three small pyramids. See REFERENCE.md for how that
 * spot was worked out, and for which numbers are measured and which are estimated.
 */
import { CatmullRomCurve3, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { clamp, lerp, rng, smoothstep } from '../../core/math';

/** Centre of Khufu's pyramid. All other positions are measured from it, on a map. */
const KHUFU = { x: 620, z: -1030 } as const;

export interface Pyramid {
  name: string;
  x: number;
  z: number;
  /** ground at its foot */
  y: number;
  /** side of the square foot */
  base: number;
  /** height today, and when the sides met in a point */
  height: number;
  peak: number;
  /** height of one modelled layer of stone. The real ones are lower: see REFERENCE.md. */
  course: number;
  /** four big steps instead of sloping sides */
  steps?: number;
}
const at = (name: string, east: number, south: number, y: number, base: number, height: number, peak: number, course: number, steps?: number): Pyramid => ({
  name, x: KHUFU.x + east, z: KHUFU.z + south, y, base, height, peak, course, ...(steps ? { steps } : {}),
});

export const PYRAMIDS: readonly Pyramid[] = [
  at('khufu', 0, 0, -19, 230.3, 138.5, 146.6, 1.3),
  at('khafre', -331, 353, -9, 215.3, 136.4, 143.5, 1.2),
  at('menkaure', -570, 738, -5, 104.6, 61, 65.5, 0.95),
  at('g3a', -566, 837, -4.5, 44, 25.4, 28.4, 0.8),
  at('g3b', -614, 836, -4, 31.5, 21.2, 23, 0.8, 4),
  at('g3c', -659, 837, -3.6, 31.5, 20.4, 23, 0.8, 4),
  at('g1a', 197, 34, -22, 48, 20, 31, 0.9),
  at('g1b', 197, 92, -22, 48, 21, 31, 0.9),
  at('g1c', 196, 143, -22, 46, 23, 29, 0.9),
];
export const [KHUFU_P, KHAFRE, MENKAURE, G3A] = PYRAMIDS as readonly [Pyramid, Pyramid, Pyramid, Pyramid];

/** Ruined temples and the low rows of old stone tombs, as boxes: centre x, z, size x, z, height. */
export const RUINS: readonly (readonly [number, number, number, number, number])[] = [
  [KHUFU.x - 472, KHUFU.z + 737, 76, 44, 5], // Menkaure's temple
  [KHUFU.x - 157, KHUFU.z + 353, 100, 44, 5], // Khafre's temple
  [KHUFU.x + 125, KHUFU.z + 641, 44, 46, 12], // Khentkawes
];

/** The glass, the round plate of sand inside it, and the moon. */
export const DOME = { centre: new Vector3(320, 250, -530), radius: 880 } as const;
export const DISC = 800;
/**
 * The moon of New Year's midnight 2026 stands in the west, about 62 degrees up. It is lowered here to
 * 34 degrees, so that light rakes over ripples and stone, and the south sides stay dark.
 */
export const MOON = new Vector3(-0.825, 0.56, -0.07).normalize();

export const CAMP = {
  fire: new Vector3(0.4, 0, -15),
  /** middle of the awning, and half its size */
  tent: new Vector3(7.6, 0, -17),
  half: { x: 3.4, z: 2.5, y: 2.65 },
  /** the low table with the hourglass */
  table: new Vector3(7.1, 0, -16.1),
  tableTop: 0.42,
  glass: 0.13,
  car: new Vector3(17.5, 0, -9.5),
  /** half size of the square of sand that remembers footprints */
  tracks: 32,
} as const;

const wavy = (x: number, z: number): number =>
  Math.sin(x * 0.021 + 1.3 + Math.sin(z * 0.013) * 1.1) * Math.cos(z * 0.0173 + 0.4) * 2.1 + Math.sin(x * 0.047 + z * 0.031) * 0.7 + Math.sin(x * 0.0093 - z * 0.0071 + 2) * 2.6;

/** Crescent dunes: middle x, z, half width, height. */
const DUNES: readonly (readonly [number, number, number, number])[] = [
  [-112, -128, 46, 7], [-190, -60, 60, 9], [112, -92, 38, 4.5], [-66, -160, 34, 4], [190, -120, 50, 6], [-96, 6, 40, 6], [96, 0, 42, 5],
];

/** Height of the sand and rock. Everything that stands on the ground asks this one function. */
export function groundAt(x: number, z: number): number {
  const camp = Math.hypot(x - 2, z + 12);
  const flat = smoothstep(16, 60, camp);
  // the rock falls gently to the north-east; the valley with the city begins beyond the last pyramid
  let y = -3.2 * smoothstep(20, 170, -z) - 14 * smoothstep(420, 1000, -z) - 5 * smoothstep(300, 800, x) * smoothstep(-300, -800, z);
  const cliff = Math.max(smoothstep(860, 1040, x), smoothstep(1175, 1290, -z));
  y -= 34 * cliff;
  // the dunes rise behind you, and a low bank lies between the camp and the tombs
  y += 9 * smoothstep(40, 190, z) + 1.7 * Math.exp(-(((z + 74) / 17) ** 2)) * smoothstep(-200, -40, x) * (0.6 + 0.4 * Math.sin(x * 0.05));
  y += wavy(x, z) * flat * (1 - 0.65 * smoothstep(180, 420, -z));
  y += (Math.sin(x * 0.31 + 0.6) * Math.cos(z * 0.27) * 0.11 + Math.sin(x * 0.13 + z * 0.19) * 0.09) * smoothstep(3, 14, camp);
  // crescent dunes: a long gentle back to the wind, a sharp crest, a steep sheltered side
  for (const [cx, cz, w, h] of DUNES) {
    const u = (x - cx) / w;
    const v = (z - cz) / w;
    const crest = 0.18 - v * v * 0.9;
    const back = smoothstep(-1.1, crest, u) * (1 - smoothstep(crest, crest + 0.34, u));
    y += h * back * smoothstep(1, 0.35, Math.abs(v));
  }
  for (const p of PYRAMIDS) {
    // the foot of a pyramid is level; sand and fallen stone lean against it
    const d = Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) - p.base / 2;
    if (d > 60) continue;
    const drift = clamp(p.base / 100, 0.5, 1.4) * 1.5 * Math.exp(-(Math.max(d, 0) / 7)) * (0.55 + 0.45 * Math.sin(x * 0.11 + z * 0.09));
    y = lerp(p.y + drift, y, smoothstep(4, 60, d));
  }
  return y;
}

/** Fires. The first is the one in the middle of the camp, which you can stir. */
export const FIRES: readonly (readonly [number, number])[] = [[0.4, -15], [-13.5, -17.5], [14.5, -31], [-24, -36], [4, -37.5]];

/** Awnings of tentmakers' cloth: middle x, z, turn, size. The first shelters the hourglass. */
export const AWNINGS: readonly (readonly [number, number, number, number])[] = [
  [7.6, -17, 0, 1], [-18.5, -29, 0.4, 1.25], [17.5, -39, -0.35, 1.5], [36.5, -21, -0.8, 1.15], [-38, -20, 0.9, 1.1], [-3.5, -52, 0.1, 1.35],
];
/** Pitched tents of plain canvas: x, z, turn, size. */
export const TENTS: readonly (readonly [number, number, number, number])[] = [
  [-35, -48, 0.5, 1.1], [-15, -54, -0.2, 1.3], [28, -53, 0.35, 1.2], [44, -36, 0.9, 1], [-47, -33, -0.6, 0.95], [10.5, -54, 0.15, 1], [57, -50, -0.3, 1.25], [-62, -46, 0.3, 1.1], [51, -14, 1.2, 1],
];

/**
 * The asphalt road over the plateau, measured on the map: it comes from the west, passes north of
 * Menkaure and Khafre's temple road, and turns up towards the gate beside Khufu.
 */
export const ROAD: readonly (readonly [number, number])[] = [
  [-732, -336], [-664, -360], [-590, -371], [-430, -383], [-220, -385], [-184, -396], [-141, -436], [-97, -467], [-38, -490], [22, -503], [43, -523], [57, -614], [58, -722], [67, -817], [77, -863],
];

// ------------------------------------------------------------------ the horse's run

/** A horse 1.6 m tall at the withers times this is the one made of sand: 38 m, more than half of Menkaure's pyramid. */
export const HORSE_SCALE = 24;
/** Big animals move slowly for their size: speed grows with the square root of the height (Froude's law). */
export const HORSE_SPEED = 12 * Math.sqrt(HORSE_SCALE);

const curve = new CatmullRomCurve3(
  ([[222, -206], [180, -194], [136, -176], [90, -150], [40, -119], [-14, -96], [-64, -88], [-114, -82], [-146, -62], [-126, -38], [-74, -29], [-8, -26], [60, -28], [150, -34]] as const).map(([x, z]) => new Vector3(x, 0, z)),
  false,
  'centripetal',
);
curve.arcLengthDivisions = 600;
export const TRACK_LENGTH = curve.getLength();
/** Metres along the track where it is closest to you, on its way back from the turn in the west. */
const ABOVE = ((): number => {
  const p = new Vector3();
  for (let i = 1000; i > 500; i--) if (curve.getPointAt(i / 1000, p).x < -10) return (i / 1000) * TRACK_LENGTH;
  return 0;
})();
/** Where it jumps, in metres along the track, and how far and high the jump goes. */
export const LEAP = { start: ABOVE - 78, length: 185, height: 24 } as const;

/** Seconds the sand needs to stand up as a horse. All times count from the moment it stands. */
export const RISE = 3.6;
const PICKUP = RISE + 0.8;
/** Metres run at a moment. It gathers speed evenly while it is still taking shape. */
export function metresAt(time: number): number {
  const u = clamp(time + RISE, 0, 99);
  return HORSE_SPEED * (u < PICKUP ? (u * u) / (2 * PICKUP) : u - PICKUP / 2);
}
/** The moment it falls apart, right in front of you and above you, and when the last grain lies still. */
export const BREAK = (ABOVE - 26) / HORSE_SPEED + PICKUP / 2 - RISE;
export const RUN_END = BREAK + 9;

export interface Place {
  x: number;
  y: number;
  z: number;
  /** turn around the vertical axis, so that +x points where it runs */
  heading: number;
  /** it leans into the bend like a rider on a bicycle */
  lean: number;
}
const p0 = new Vector3();
const p1 = new Vector3();
const bend = (u: number): number => {
  curve.getTangentAt(clamp(u - 0.02), p0);
  curve.getTangentAt(clamp(u + 0.02), p1);
  return (Math.atan2(p1.x * p0.z - p1.z * p0.x, p0.x * p1.x + p0.z * p1.z)) / (0.04 * TRACK_LENGTH);
};
/** The horse's position at a moment. */
export function placeAt(time: number): Place {
  const metres = clamp(metresAt(time), 0, TRACK_LENGTH - 1);
  const u = metres / TRACK_LENGTH;
  curve.getPointAt(u, p0);
  const { x, z } = p0;
  curve.getTangentAt(u, p0);
  const heading = Math.atan2(-p0.z, p0.x);
  const o = clamp((metres - LEAP.start) / LEAP.length);
  // the ground under a body this long is averaged, so it does not bob over every hump
  const g = (groundAt(x, z) * 2 + groundAt(x + p0.x * 18, z + p0.z * 18) + groundAt(x - p0.x * 18, z - p0.z * 18)) / 4;
  return { x, z, y: g + LEAP.height * 4 * o * (1 - o), heading, lean: clamp(bend(u) * ((HORSE_SPEED * HORSE_SPEED) / 9.81) * 0.12, -0.3, 0.3) };
}

/** Fallen blocks around the feet of the big pyramids: more of them near the wall, and near the camp. */
export function rubble(seed: number, count: number): Matrix4[] {
  const random = rng(seed);
  const up = new Vector3();
  const q = new Quaternion();
  return Array.from({ length: count }, (_, i) => {
    const p = PYRAMIDS[i % 10 < 3 ? 2 : i % 10 < 5 ? 1 : i % 10 < 6 ? 0 : i % 10 < 8 ? 3 : i % 10 < 9 ? 4 : 5]!;
    const side = Math.floor(random() * 4);
    const along = (random() - 0.5) * p.base * 1.12;
    const out = p.base / 2 + 1 + random() ** 2.4 * (7 + p.base * 0.12);
    const [dx, dz] = side === 0 ? [along, out] : side === 1 ? [along, -out] : side === 2 ? [out, along] : [-out, along];
    const s = 0.35 + random() ** 3 * 1.5;
    const x = p.x + dx!;
    const z = p.z + dz!;
    up.set(random() - 0.5, 1.6, random() - 0.5).normalize();
    q.setFromAxisAngle(up, random() * 6.283);
    return new Matrix4().compose(new Vector3(x, groundAt(x, z) + s * 0.18, z), q, new Vector3(s * (0.9 + random() * 0.7), s * 0.75, s));
  });
}
