/**
 * Where everything between the two gates and the main hall stands, in metres. No graphics here, so
 * tests can check it.
 *
 * x is to the right of somebody walking to the temple, -z is towards it. The outer gate is at the
 * origin. The numbers come from a map (see REFERENCE.md); two plain stretches of the street are left out.
 */
import { CatmullRomCurve3, Vector3 } from 'three/webgpu';
import { clamp, lerp, smoothstep } from '../../core/math';

/** Metres along the real street that are missing here, from and to. The first holds two rows of shops like the others. */
export const CUTS = [[114, 190], [225, 245]] as const;
/** Distance along the real street to z in this world. Things inside a cut have no place: null. */
export function placeOnStreet(along: number): number | null {
  let z = -along;
  for (const [from, to] of CUTS) {
    if (along >= to) z += to - from;
    else if (along > from) return null;
  }
  return z;
}

export const STREET = {
  /** half the width between the shop fronts, and to the back of the shops */
  front: 3.7,
  back: 8.6,
  /** the paved forecourt before the gate */
  start: 40,
  end: -172,
} as const;

/** One building of the shopping street: up to nine small shops under one green roof. side -1 = left. */
export interface Row { side: -1 | 1; from: number; to: number }
export const ROWS: readonly Row[] = [
  { side: -1, from: -13, to: -41 }, { side: 1, from: -13, to: -41 },
  { side: -1, from: -44, to: -77 }, { side: 1, from: -44, to: -77 },
  { side: -1, from: -80, to: -110 }, { side: 1, from: -80, to: -110 },
  { side: 1, from: -118, to: -145 }, { side: 1, from: -149, to: -172 },
];
/** The wall of white lanterns on the left, where the temple's own garden and school begin. */
export const LANTERN_WALL = { x: -5.4, from: -119, to: -176 } as const;

export const GATE = { z: 0, width: 11.4, depth: 6.2, height: 11.7 } as const;
export const HOZOMON = { z: -216, width: 21, depth: 8, height: 21.7 } as const;
export const PAGODA = { x: -57, z: -229, podium: 5, height: 53.3, side: 9.4 } as const;
/** Its height is an estimate from photos: no source was found for it yet. */
export const HALL = { x: 0, z: -304, width: 34.5, depth: 32.7, height: 29.4 } as const;
export const BURNER = { x: 1.2, z: -258 } as const;
export const WATER = { x: 17, z: -262 } as const;
/** The bell hill lies east of the street. Only its sound reaches you. */
export const BELL = new Vector3(70, 7, -170);
/** Direction and size of the tall tower across the river; its distance is measured from the temple yard. */
export const TOWER = { x: 1300, z: 102, height: 634 } as const;
/** The stall with the next globe. */
export const STALL = { x: 13.2, z: -243, top: 0.92 } as const;

/** The glass around all of it. */
export const DOME = { centre: new Vector3(0, 58, -128), radius: 215 } as const;
export const DISC = 204;

/** Height of the ground: flat paving, low stone steps under the gates and the hall. */
export function groundAt(x: number, z: number): number {
  const hall = Math.max(Math.abs(x - HALL.x) - HALL.width / 2 - 3, Math.abs(z - HALL.z) - HALL.depth / 2 - 3);
  if (hall < 0) return 2.4;
  // broad stairs lead up to the hall
  const front = HALL.z + HALL.depth / 2 + 3;
  if (Math.abs(x) < 9 && z > front && z < front + 5) return 2.4 * (1 - Math.ceil(((z - front) / 5) * 12) / 12);
  if (Math.abs(z - HOZOMON.z) < HOZOMON.depth / 2 + 1.2 && Math.abs(x) < HOZOMON.width / 2 + 1.4) return 0.22;
  return 0;
}

// ------------------------------------------------------------------ the dragon's way

/** The notice board with the poster: middle of the paper, at the mouth of the first side lane. */
export const POSTER = { x: -2.72, y: 2.62, z: -43.2, width: 1.5, height: 2.06 } as const;

/**
 * Its body begins as a straight strip of paper, so the way it flies begins with a straight line in the
 * plane of the poster. From there: up, back over your head, round behind you, low over you again and down the whole street between the
 * lanterns, over the inner gate, and round the pagoda for as long as you stay.
 */
export const LIFT_ANGLE = 0.72;
export const RING = { radius: 18.5, laps: 3, low: 25, high: 47 } as const;

export interface Way { point: Float32Array; tangent: Float32Array; count: number; step: number; length: number; /** where the endless part begins */ loop: number }

export function dragonWay(start: Vector3): Way {
  const dir = new Vector3(Math.cos(LIFT_ANGLE), Math.sin(LIFT_ANGLE), 0);
  const pts: Vector3[] = [0, 2, 4, 6, 7.6].map((k) => start.clone().addScaledVector(dir, k));
  pts.push(...([
    [5.6, 9.4, -45.6], [6.2, 10.8, -51], [2.8, 11.8, -56], [-2.8, 12, -56], [-6.2, 11.8, -50.6], [-6.4, 11.8, -42], [-5, 11.8, -33], [-1.4, 11.4, -27.4], [3, 10.2, -27.6], [4.6, 8.9, -33],
    [2.4, 7.8, -40], [0.2, 7.1, -49], [-0.8, 6.8, -60], [-0.2, 6.6, -73], [1, 6.6, -86], [0.6, 6.8, -98], [-0.8, 6.9, -110], [-0.8, 6.8, -122], [0.7, 6.8, -134], [0.8, 7.4, -146], [0.2, 9.4, -158],
    [1.6, 13, -171], [0, 20.5, -184], [-4, 27.2, -198], [-13, 30.2, -210], [-26, 30, -213.6],
  ] as const).map((p) => new Vector3(...p)));
  // the endless part: whole laps, rising and sinking, that end where they began
  const first = -2.18;
  const lap = 14;
  for (let i = 1; i <= RING.laps * lap; i++) {
    const a = first - (i / lap) * Math.PI * 2;
    const h = 0.5 - 0.5 * Math.cos((i / (RING.laps * lap)) * Math.PI * 2);
    pts.push(new Vector3(PAGODA.x - Math.sin(a) * RING.radius, lerp(RING.low + 3, RING.high, h), PAGODA.z - Math.cos(a) * RING.radius));
  }
  const curve = new CatmullRomCurve3(pts, false, 'centripetal');
  curve.arcLengthDivisions = 1000;
  const length = curve.getLength();
  const count = 1800;
  const point = new Float32Array(count * 3);
  const tangent = new Float32Array(count * 3);
  const p = new Vector3();
  for (let i = 0; i < count; i++) curve.getPointAt(i / (count - 1), p).toArray(point, i * 3);
  for (let i = 0; i < count; i++) {
    const [a, b] = [Math.max(i - 1, 0) * 3, Math.min(i + 1, count - 1) * 3];
    p.set(point[b]! - point[a]!, point[b + 1]! - point[a + 1]!, point[b + 2]! - point[a + 2]!).normalize().toArray(tangent, i * 3);
  }
  const lapLength = RING.laps * Math.hypot(2 * Math.PI * RING.radius, 0) ;
  // the exact place on the curve where it is as it will be at the very end
  let loop = 0;
  let best = 1e9;
  const [ex, ey, ez] = [point[count * 3 - 3]!, point[count * 3 - 2]!, point[count * 3 - 1]!];
  for (let i = 0; i < count; i++) {
    const s = (i / (count - 1)) * length;
    if (s > length - lapLength * 0.8) break;
    const d = Math.hypot(point[i * 3]! - ex, point[i * 3 + 1]! - ey, point[i * 3 + 2]! - ez);
    if (d < best) [best, loop] = [d, s];
  }
  return { point, tangent, count, step: length / (count - 1), length, loop };
}

/** Metres its tail has flown, `time` seconds after it has unfolded. It hurries down the street and takes its time round the pagoda. */
export function flown(time: number): number {
  const t = Math.max(time, 0);
  // speed eases from 0 to 8.4 m/s in 3.4 s
  const u = clamp(t / 3.4);
  return 8.4 * 3.4 * (u * u * u - (u * u * u * u) / 2) + 8.4 * Math.max(t - 3.4, 0);
}
/** Size of the paper: metres for the height of its flat body. It grows while it unfolds, and on its way. */
export function dragonSize(time: number): number {
  return 0.168 + 0.1 * smoothstep(0.8, 4.4, time) + 1.12 * smoothstep(4.6, 10, time) + 0.7 * smoothstep(20, 30, time);
}
