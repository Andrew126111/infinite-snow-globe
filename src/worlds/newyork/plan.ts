import * as THREE from 'three/webgpu';

/**
 * Times Square on one sheet of paper.
 *
 * x to the right (west), z towards you (north), y up, metres. You come from 47th Street and walk
 * south to One Times Square. Widths, blocks and house heights were measured on OpenStreetMap and
 * then made 0.72 times as large, so that the walk stays short; people and things are full size.
 */
export const SCALE = 0.72;

/** Half the distance between the houses. Broadway cuts across Seventh Avenue, so the square is a bow tie. */
export const WAIST = { z: -80, half: 16.5, spread: 0.09 } as const;
export const frontAt = (z: number): number => WAIST.half + WAIST.spread * Math.abs(z - WAIST.z);

/** Middle of each cross street, and half its width. */
export const STREETS = { s47: 36, s46: -21, s45: -80, s44: -138, s43: -196, s42: -258 } as const;
export const STREET_HALF = 5.5;

/** The slim tower at the end. `front` is the z of its face; it gets wider towards the back, as the real plot does. */
export const TIMES = { front: -212, back: -242, w: 9.2, wBack: 15, base: 10.5, band: 12.6, roof: 80, mast: 106 } as const;

/** The red glass steps. They go down towards the tower; the visitor flies down the gap in the middle. */
export const STEPS = { top: 15, bottom: 1.4, half: 7.4, count: 27, height: 4.86, aisle: 2.1 } as const;

/** The empty lane between the pens, kept free by the police: half its width. */
export const LANE = 5.2;

/** The bar on the roof where the walk ends. It stands on the left, just south of 44th Street. */
export const ROOF = { y: 20, side: -1, z1: -143.5, z0: -168, depth: 13 } as const;
const tableTop = 0.76;
/** where the next globe stands */
export const GLOBE = new THREE.Vector3(-(frontAt(-156) + 2.6), ROOF.y + tableTop, -156);
/** a free place on the table for the postcard: centre, on the surface */
export const POSTCARD = { pos: [GLOBE.x + 0.3, GLOBE.y, GLOBE.z - 0.02] as const, yaw: 0.35 };
export const TABLE = { y: tableTop, w: 1.7, d: 0.8 } as const;

/** Looks of a wall: see facade.ts */
export const LOOKS = { glass: 0, stone: 1, hotel: 2, metal: 3, shop: 4 } as const;
export type LookName = keyof typeof LOOKS;

/** One block of a building. `out` is how far its front stands behind the line of the square. */
export interface Volume {
  side: -1 | 1;
  z1: number;
  z0: number;
  out: number;
  depth: number;
  y0: number;
  y1: number;
  look: LookName;
  tone: number;
  lit: number;
  /** part of the model in the globe */
  core?: boolean;
}

type Lot = readonly [z1: number, z0: number, height: number, look: LookName, tone: number, lit: number, tower?: readonly [out: number, depth: number, height: number, look: LookName, tone: number, lit: number, inset?: number]];
/** Every house on the square: a low front that carries the screens, and the high-rise behind it. */
const RIGHT: readonly Lot[] = [
  // 47th to 46th: three old theatre houses, with a hotel tower behind
  [30.5, 15, 15, 'stone', 0.55, 0.3],
  [15, 0, 13, 'stone', 0.35, 0.3, [7, 22, 112, 'hotel', 0.42, 0.4]],
  [0, -15.5, 17, 'metal', 0.3, 0.2, [16, 14, 70, 'stone', 0.4, 0.3]],
  // the great hotel with the widest screen of the square, 46th to 45th
  [-26.5, -74.5, 27, 'metal', 0.35, 0.3, [5, 26, 126, 'hotel', 0.55, 0.45, 3]],
  // the dark glass tower with two theatres in its foot
  [-85.5, -132.5, 24, 'metal', 0.25, 0.3, [4, 30, 163, 'glass', 0.2, 0.42, 4]],
  // the stepped limestone tower with the clock
  [-143.5, -190.5, 24, 'stone', 0.7, 0.45, [6, 24, 52, 'stone', 0.7, 0.4, 4]],
  // glass and a mast, 43rd to 42nd
  [-201.5, -252.5, 30, 'metal', 0.4, 0.5, [3, 28, 122, 'glass', 0.5, 0.5, 3]],
  [-264, -300, 34, 'stone', 0.5, 0.4, [4, 24, 96, 'glass', 0.4, 0.45]],
];
const LEFT: readonly Lot[] = [
  [30.5, 9, 24, 'glass', 0.35, 0.4, [6, 22, 113, 'glass', 0.45, 0.45, 2]],
  [9, -4, 16, 'stone', 0.45, 0.35, [12, 16, 66, 'stone', 0.5, 0.35]],
  [-4, -15.5, 12, 'stone', 0.6, 0.35, [14, 16, 88, 'glass', 0.3, 0.4]],
  [-26.5, -40, 13, 'stone', 0.4, 0.3, [15, 14, 58, 'stone', 0.45, 0.35]],
  [-40, -74.5, 28, 'metal', 0.4, 0.4, [3, 26, 160, 'glass', 0.35, 0.45, 2]],
  [-85.5, -104, 21, 'metal', 0.3, 0.4, [6, 20, 74, 'hotel', 0.5, 0.45]],
  [-104, -132.5, 26, 'metal', 0.35, 0.4, [5, 24, 98, 'glass', 0.3, 0.4, 2]],
  [ROOF.z1, ROOF.z0, ROOF.y, 'glass', 0.4, 0.55, [ROOF.depth, 14, 72, 'stone', 0.5, 0.4]],
  [ROOF.z0, -190.5, 24, 'stone', 0.5, 0.4, [4, 24, 72, 'hotel', 0.45, 0.45]],
  [-201.5, -252.5, 32, 'metal', 0.35, 0.5, [3, 28, 178, 'glass', 0.4, 0.5, 3]],
  [-264, -300, 30, 'stone', 0.5, 0.4, [4, 24, 110, 'glass', 0.45, 0.45]],
];

export const SHOP_HEIGHT = 5.4;

export function volumes(): Volume[] {
  const out: Volume[] = [];
  for (const [side, lots] of [[1, RIGHT], [-1, LEFT]] as const)
    for (const [z1, z0, height, look, tone, lit, tower] of lots) {
      const core = z0 > -20;
      out.push({ side, z1, z0, out: 0, depth: core ? 9 : 24, y0: 0, y1: SHOP_HEIGHT, look: 'shop', tone: ((z1 * 7.3) % 1 + 1) % 1, lit: 1, core });
      out.push({ side, z1, z0, out: 0, depth: core ? 9 : 24, y0: SHOP_HEIGHT, y1: height, look, tone, lit, core });
      if (!tower) continue;
      const [back, depth, high, style, shade, glow, inset = 0] = tower;
      out.push({ side, z1: z1 - inset, z0: z0 + inset, out: back, depth, y0: height - 0.2, y1: high, look: style, tone: shade, lit: glow });
    }
  // the crown of the stepped tower gets smaller floor by floor
  for (let i = 0; i < 6; i++) out.push({ side: 1, z1: -151.5 - i * 2.1, z0: -182.5 + i * 2.1, out: 8 + i * 1.5, depth: 20 - i * 2.4, y0: 51.8 + i * 5, y1: 57 + i * 5, look: 'stone', tone: 0.7, lit: 0.4 });
  // round the corner, deep in the side streets, more houses close the view
  let k = 0;
  for (const side of [-1, 1] as const)
    for (const z of [STREETS.s47, STREETS.s46, STREETS.s45, STREETS.s44, STREETS.s43, STREETS.s42])
      for (const face of [-1, 1]) {
        const a = z + face * (STREET_HALF + 0.2);
        const b = z + face * (STREET_HALF + 19);
        out.push({ side, z1: Math.max(a, b), z0: Math.min(a, b), out: 26, depth: 34, y0: 0, y1: 22 + ((k * 7) % 5) * 9, look: k % 3 ? 'stone' : 'hotel', tone: 0.35 + ((k * 3) % 7) * 0.05, lit: 0.45 });
        k++;
      }
  return out;
}

const smooth = (k: number): number => { const c = Math.min(1, Math.max(0, k)); return c * c * (3 - 2 * c); };
const steps = (z: number): number => {
  const k = (STEPS.top - z) / (STEPS.top - STEPS.bottom);
  return k < 0 ? 0 : Math.max(0, (STEPS.count - Math.floor(k * STEPS.count)) * (STEPS.height / STEPS.count));
};
/** Height of the ground people stand on. */
export function groundAt(x: number, z: number): number {
  if (Math.abs(x) < STEPS.half && z < STEPS.top && z > STEPS.bottom) return steps(z);
  return 0.02;
}

/** The pens: areas between the lane and the pavement, from one cross street to the next. */
export interface Pen { side: -1 | 1; from: number; to: number }
export const PENS: readonly Pen[] = ([-1, 1] as const).flatMap((side) =>
  ([[27, 14], [12, -14], [-29, -50], [-53, -73], [-87, -108], [-111, -131], [-145, -166], [-169, -188], [-203, -224], [-227, -249]] as const).map(([from, to]) => ({ side, from, to })),
);
/** where a pen begins: at the lane, or beside the red steps */
export const penFrom = (z: number): number => (z > STEPS.bottom - 1.5 ? STEPS.half + 1.4 : z < STREETS.s43 ? TIMES.wBack / 2 + 3.4 : LANE + smooth((z + 12) / 12) * 1.6);
/** how far the pens reach towards the houses; behind them the pavement stays free */
export const penWidth = (z: number): number => frontAt(z) - penFrom(z) - 4.2;
/** From here to the tower the lane is closed too: people everywhere. */
export const CLOSED = { from: -169, to: -201 } as const;

/** The one with the red umbrella: on the pavement at 45th Street, away from everybody, between a cab and the light. */
export const UMBRELLA = { x: -(frontAt(-77) - 1.6), z: -77.4 } as const;
