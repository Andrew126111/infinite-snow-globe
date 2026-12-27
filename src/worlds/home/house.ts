import * as THREE from 'three/webgpu';
import { type N, Fn, abs, float, lights, mix, positionLocal, smoothstep, uniform, uv, vec2, vec3, vec4 } from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { Maker, type Paint } from './maker';
import { DOOR, HALL, HOUSE, MID, STAIRS, stairAt, WINDOW } from './plan';
import type { HomeSpace, Room } from './space';
import { type Lights, Panes, roofSnow, windowAt } from './street';

export const G = HOUSE.ground;
export const U = HOUSE.upper;
export const CEIL = G + HOUSE.ceiling;
export const TOP = 5.78;
/** Thickness of the outer walls: window sills are this deep. */
const THICK = 0.24;
export const IN = { front: HOUSE.front - THICK, back: HOUSE.back + THICK, south: HOUSE.south - THICK, north: HOUSE.north + 0.08 } as const;
export const LIVING_WINDOW = { z: 1.45, y: G + 1.5, w: 2.1, h: 1.45 } as const;
const LANDING_WINDOW = { z: -2.5, y: U + 1.5, w: 0.8, h: 1.1 } as const;
/** Openings: hall to living room, living room to kitchen, kitchen to hall, landing to bedroom. */
export const GAPS = { living: [-12.7, -10.7], kitchen: [-0.1, 2.5], back: [-18.3, -16.9], bedroom: [-13.35, -12.35] } as const;
/** Wall behind the bed. */
export const BED_WALL = -14.4;

export interface Lamps {
  hall: THREE.PointLight; landing: THREE.PointLight;
  living: THREE.PointLight; tree: THREE.PointLight; telly: THREE.PointLight;
  kitchen: THREE.PointLight;
  desk: THREE.PointLight;
  /** light from the great room, falling through the bedroom window */
  outside: THREE.PointLight;
}
export interface Rooms { hall: Room; living: Room; kitchen: Room; bedroom: Room }

export function lampsAndRooms(low: boolean): { lamps: Lamps; rooms: Rooms } {
  const lamp = (x: number, y: number, z: number, power: number, reach: number, colour: readonly [number, number, number], shadow: number): THREE.PointLight => {
    const l = new THREE.PointLight(new THREE.Color(...colour), power, reach, 2);
    l.position.set(x, y, z);
    if (shadow) {
      l.castShadow = true;
      l.shadow.mapSize.setScalar(low ? 256 : 512);
      l.shadow.camera.near = shadow; // the shade itself lets light through
      l.shadow.camera.far = reach;
      l.shadow.bias = -0.003;
      l.shadow.normalBias = 0.012;
      l.shadow.radius = 4;
      l.shadow.autoUpdate = false; // hardly anything in here moves
      l.shadow.needsUpdate = true;
    }
    return l;
  };
  const warm = [1, 0.62, 0.32] as const;
  const lamps: Lamps = {
    hall: lamp(-12.9, CEIL - 0.5, -2.2, 4.6, 9, warm, 0.19),
    landing: lamp(-15.6, TOP - 0.55, -2.5, 4, 8, warm, 0),
    living: lamp(-13.55, G + 1.62, 3.3, 6.4, 9, warm, 0.24),
    tree: lamp(-10.75, G + 1.1, 2.95, 1.7, 4.5, [1, 0.5, 0.2], 0),
    telly: lamp(-12.6, G + 0.95, 3.1, 0.7, 4.5, [0.4, 0.58, 1], 0),
    kitchen: lamp(-16.4, G + 1.72, 1.5, 5.2, 8, [1, 0.66, 0.36], 0.22),
    desk: lamp(-10.05, U + 1.12, 2.02, 3.1, 8, warm, 0.13),
    outside: lamp(-8.6, U + 1.9, 1.3, 0, 9, [1, 0.72, 0.45], 0),
  };
  const room = (min: Room['min'], max: Room['max'], list: THREE.Light[], ambient: readonly [number, number, number]): Room => ({ min, max, lightsNode: lights(list), ambient: vec3(...ambient) });
  return {
    lamps,
    rooms: {
      hall: room([IN.back, G, IN.north], [IN.front, TOP, HALL], [lamps.hall, lamps.landing], [0.15, 0.1, 0.064]),
      living: room([MID, G, HALL], [IN.front, CEIL, IN.south], [lamps.living, lamps.tree, lamps.telly], [0.115, 0.076, 0.052]),
      kitchen: room([IN.back, G, HALL], [MID, CEIL, IN.south], [lamps.kitchen], [0.15, 0.104, 0.066]),
      bedroom: room([BED_WALL, U, HALL], [IN.front, TOP, IN.south], [lamps.desk, lamps.outside], [0.13, 0.096, 0.074]),
    },
  };
}

type Hole = readonly [number, number, number, number];
/** Cuts a rectangle a0..a1, y0..y1 around its holes and hands out the pieces. */
export function around(a0: number, a1: number, y0: number, y1: number, holes: readonly Hole[], piece: (a: number, b: number, c: number, d: number) => void): void {
  const cuts = [...new Set([a0, a1, ...holes.flatMap((h) => [h[0], h[1]])])].filter((a) => a >= a0 && a <= a1).sort((p, q) => p - q);
  for (let i = 0; i < cuts.length - 1; i++) {
    const [a, b] = [cuts[i]!, cuts[i + 1]!];
    const here = holes.filter((h) => h[0] < b - 1e-6 && h[1] > a + 1e-6).sort((p, q) => p[2] - q[2]);
    let y = y0;
    for (const h of here) {
      if (h[2] > y + 1e-6) piece(a, b, y, h[2]);
      y = Math.max(y, h[3]);
    }
    if (y < y1 - 1e-6) piece(a, b, y, y1);
  }
}
const hole = (w: { z: number; y: number; w: number; h: number }): Hole => [w.z - w.w / 2, w.z + w.w / 2, w.y - w.h / 2, w.y + w.h / 2];

export interface HouseParts { shell: THREE.Group; inside: THREE.Group; blinds: THREE.Mesh; /** how much of the blinds is there */ blindness: N; door: THREE.Group }

export async function house(space: HomeSpace, scope: AssetScope, rooms: Rooms, glow: Lights, breathe: () => Promise<void>): Promise<HouseParts> {
  const shell = new THREE.Group(), inside = new THREE.Group();
  // ---------------------------------------------------------------- outside
  const k = new Maker();
  const boards: Paint = { c: 0x7b8a80, rough: 0.8, kind: 'boards' };
  const trim: Paint = { c: 0xe0dacb, rough: 0.55, snow: 0.35 };
  const { front, back, south, north, eaves, ridge } = HOUSE;
  const holes: Hole[] = [hole(LIVING_WINDOW), hole(WINDOW), hole(LANDING_WINDOW), [DOOR.z - DOOR.width / 2, DOOR.z + DOOR.width / 2, G, G + DOOR.height]];
  around(north, south, -0.3, eaves, holes, (a, b, c, d) => k.span(boards, [front - 0.1, c, a], [front, d, b]));
  k.span(boards, [back, -0.3, south - 0.1], [front, eaves, south]).span(boards, [back, -0.3, north], [front, eaves, north + 0.04]).span(boards, [back, -0.3, north], [back + 0.1, eaves, south]);
  k.span({ c: 0x5a5651, rough: 0.95, kind: 'brick' }, [back - 0.05, -0.4, north - 0.05], [front + 0.045, 0.4, south + 0.05]);
  for (const z of [north, south]) k.box(trim, 0.14, eaves - 0.4, 0.14, front, eaves / 2 + 0.2, z);
  const slope = (ridge - eaves) / south, over = 0.45;
  for (const s of [-1, 1]) {
    const z = s * (south + over), y = eaves - over * slope;
    k.sheet({ c: 0x2a2829, rough: 0.9 }, 1, 1, (u, v) => [back - over + u * (front - back + over * 2), y + v * (ridge - y), z * (1 - v)]);
    roofSnow(k, [back - over, y, z], [front + over, y, z], [back - over, ridge, 0], [front + over, ridge, 0], 0.32, 3 + s, 30, 8);
    for (const x of [front + over, back - over]) k.bar(trim, [x, y, z], [x, ridge, 0], 0.085, 0.085, 4);
    k.bar(trim, [back - over, y, z], [front + over, y, z], 0.07, 0.07, 6);
  }
  for (const x of [front, back]) k.sheet(boards, 1, 6, (u, v) => [x, eaves + v * (ridge - eaves), (u - 0.5) * 2 * south * (1 - v)]);
  k.box({ c: 0x6e3f33, rough: 0.95, kind: 'brick' }, 0.8, 2.7, 0.7, -15.4, ridge + 0.1, 1.5).ball({ c: 0xcdd6e2, snow: 1 }, 0.46, -15.4, ridge + 1.47, 1.5, [1, 0.4, 0.9], 10);
  // the attic has a round window of its own
  const panes = new Panes();
  k.group(front, 0, 0, Math.PI / 2, () => {
    windowAt(k, panes, trim, 0, eaves + 1.35, 0.01, 0.72, 0.85, 9001, 1, true);
    for (const w of [LIVING_WINDOW, WINDOW, LANDING_WINDOW]) windowAt(k, null, trim, -w.z, w.y, 0, w.w, w.h, 0, 1, false);
  });
  for (const s of [-1, 1]) k.group(0, 0, s > 0 ? south : north, s > 0 ? 0 : Math.PI, () => { for (const [x, y, lit] of [[-12, 1.95, 1], [-16.4, 1.95, 1], [-12, 4.8, 1], [-16.4, 4.8, 0]] as const) windowAt(k, panes, trim, s * x, y, 0.01, 0.95, 1.25, 9010 + x * s, lit, false); });
  // a white band between the floors, boxes under the big window with branches of fir, a wreath's length of green on the porch
  k.span(trim, [front - 0.02, 3.02, north], [front + 0.035, 3.2, south]);
  k.box({ c: 0x5a3a28, rough: 0.8, kind: 'wood', snow: 0.4 }, 0.24, 0.2, 1.9, front + 0.2, LIVING_WINDOW.y - 0.92, LIVING_WINDOW.z);
  for (let i = 0; i < 46; i++) k.add(new THREE.ConeGeometry(0.045, 0.3, 4), { c: i % 3 ? 0x1f3a24 : 0x2c4a2c, rough: 1, snow: 0.8 }, front + 0.2 + Math.sin(i * 7) * 0.07, LIVING_WINDOW.y - 0.75, LIVING_WINDOW.z - 0.9 + (i / 45) * 1.8, [Math.sin(i * 3) * 0.7, i, Math.cos(i * 5) * 0.7]);
  for (let i = 0; i < 64; i++) { const u = i / 63, y = G + 2.24 - 0.1 * Math.abs(Math.sin(u * Math.PI * 3)); k.add(new THREE.ConeGeometry(0.04, 0.17, 4), { c: i % 3 ? 0x1f3a24 : 0x2c4a2c, rough: 1, snow: 0.6 }, front + 1.5, y, DOOR.z - 1.1 + u * 2.2, [i * 2, i, i * 3]); if (i % 4 === 0) glow.add([front + 1.56, y, DOOR.z - 1.1 + u * 2.2], 0.16, [1, 0.6, 0.26], 1.2); }
  // porch: three steps, a roof on two posts, a lamp, a shovel, a pair of skates, the wreath's twin
  const stone: Paint = { c: 0x6d6a65, rough: 0.95, snow: 0.6 };
  k.span({ c: 0x6b5a48, rough: 0.8, kind: 'wood', snow: 0.35 }, [front, 0.1, DOOR.z - 1.05], [front + 1.35, G - 0.02, DOOR.z + 1.05]);
  for (let i = 0; i < 2; i++) k.span(stone, [front + 1.35 + i * 0.3, -0.1, DOOR.z - 0.75], [front + 1.65 + i * 0.3, 0.34 - i * 0.16, DOOR.z + 0.75], 0.015);
  for (const s of [-0.98, 0.98]) k.box(trim, 0.12, 2.3, 0.12, front + 1.24, G + 1.14, DOOR.z + s).box(trim, 1.15, 0.07, 0.06, front + 0.62, G + 0.92, DOOR.z + s);
  for (const s of [-0.98, 0.98]) for (let i = 0; i < 7; i++) k.bar(trim, [front + 0.14 + i * 0.16, G, DOOR.z + s], [front + 0.14 + i * 0.16, G + 0.9, DOOR.z + s], 0.018, 0.018, 5);
  k.box(trim, 1.6, 0.13, 2.4, front + 0.72, G + 2.36, DOOR.z);
  roofSnow(k, [front + 1.55, G + 2.42, DOOR.z - 1.25], [front + 1.55, G + 2.42, DOOR.z + 1.25], [front, G + 2.72, DOOR.z - 1.25], [front, G + 2.72, DOOR.z + 1.25], 0.24, 8, 30, 8);
  k.box({ c: 0x17181a, rough: 0.5 }, 0.13, 0.24, 0.13, front + 0.09, G + 1.72, DOOR.z + 0.72).box({ c: 0xffb060, glow: 5 }, 0.08, 0.15, 0.08, front + 0.12, G + 1.72, DOOR.z + 0.72);
  glow.add([front + 0.18, G + 1.72, DOOR.z + 0.72], 1.5, [1, 0.55, 0.22], 0.5);
  k.bar({ c: 0x7a5a38, kind: 'wood' }, [front + 0.1, G, DOOR.z + 0.84], [front + 0.05, G + 1.3, DOOR.z + 0.86], 0.016).box({ c: 0x8c2c20, rough: 0.4, snow: 0.5 }, 0.05, 0.38, 0.34, front + 0.14, G + 0.16, DOOR.z + 0.83, [0, 0, 0.15], 0.02);
  for (let i = 0; i < 60; i++) {
    const u = i / 59;
    const across = (u - 0.5) * 2, y = eaves - over * slope + (1 - Math.abs(across)) * (ridge - eaves + over * slope) - 0.16;
    glow.add([front + over + 0.05, y, across * (south + over)], 0.28, [1, 0.6, 0.26], 1.5);
  }
  shell.add(await k.build(space.painted(null), 'our house', false), panes.build(space));
  await breathe();

  // at a distance the rooms are not drawn, and lit panes stand in for them
  const flat = new Panes();
  const m = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(front - 0.05, 0, 0);
  for (const w of [LIVING_WINDOW, WINDOW, LANDING_WINDOW]) flat.add(m, -w.z, w.y, 0, w.w, w.h, 4 + Math.round(w.y * 10), 1);
  const blinds = flat.build(space);
  blinds.name = 'blinds';
  const blindness = uniform(1);
  const veil = blinds.material as THREE.MeshBasicNodeMaterial;
  veil.transparent = true;
  veil.opacityNode = blindness;
  shell.add(blinds, windowGlass(space));

  // ---------------------------------------------------------------- inside: floors, walls, ceilings
  const [plaster, plank, dark] = await Promise.all([scope.textures('painted_plaster_wall'), scope.textures('wood_floor_worn'), scope.textures('dark_wood')]);
  const white: Paint = { c: 0xcfc8ba, rough: 0.55 };
  const done = async (kit: Maker, mat: THREE.Material, name: string): Promise<void> => {
    inside.add(await kit.build(mat, name));
    await breathe();
  };
  const p: Paint = { c: 0xffffff };
  const doorHole: Hole = [DOOR.z - DOOR.width / 2, DOOR.z + DOOR.width / 2, G, G + DOOR.height];
  const gap = (g: readonly [number, number] | readonly number[], y: number, h = 2.1): Hole => [g[0]!, g[1]!, y, y + h];
  const frames = { hall: new Maker(), living: new Maker(), kitchen: new Maker(), bedroom: new Maker() };

  // hall and landing
  const hall = new Maker();
  around(north, HALL, G, TOP, [doorHole, hole(LANDING_WINDOW)], (a, b, c, d) => hall.span(p, [IN.front, c, a], [front - 0.1, d, b]));
  around(IN.back, IN.front, G, TOP, [gap(GAPS.living, G), gap(GAPS.back, G), gap(GAPS.bedroom, U, 2.04)], (a, b, c, d) => hall.span(p, [a, c, HALL - 0.055], [b, d, HALL]));
  hall.span(p, [IN.back, G, north], [IN.front, TOP, IN.north]).span(p, [IN.back - 0.1, G, north], [IN.back, TOP, HALL]);
  await done(hall, space.scanned(plaster, rooms.hall, { size: 1.7, tint: 0xd9c4a0, rough: 0.95 }), 'hall walls');
  const hallFloor = new Maker();
  hallFloor.span(p, [IN.back, G - 0.06, north], [IN.front, G, HALL + 0.02]).span(p, [STAIRS.top, U - 0.03, north], [IN.front, U, HALL + 0.02]).span(p, [IN.back, U - 0.03, STAIRS.z1 + 0.06], [STAIRS.top, U, HALL + 0.02]);
  await done(hallFloor, space.scanned(plank, rooms.hall, { size: 1.5, tint: 0x9a7a58, rough: 0.75, turn: true }), 'hall floor');
  const h = frames.hall;
  h.span(white, [STAIRS.top, CEIL, north], [IN.front, CEIL + 0.02, HALL]).span(white, [IN.back, CEIL, STAIRS.z1 + 0.06], [STAIRS.top, CEIL + 0.02, HALL]).span(white, [IN.back, TOP, north], [IN.front, TOP + 0.03, HALL]);
  h.span(white, [IN.back, CEIL, STAIRS.z1 + 0.03], [STAIRS.top, U, STAIRS.z1 + 0.08]);

  // living room
  const live = new Maker();
  around(HALL, IN.south, G, CEIL, [hole(LIVING_WINDOW)], (a, b, c, d) => live.span(p, [IN.front, c, a], [front - 0.1, d, b]));
  around(MID, IN.front, G, CEIL, [gap(GAPS.living, G)], (a, b, c, d) => live.span(p, [a, c, HALL], [b, d, HALL + 0.055]));
  around(HALL, IN.south, G, CEIL, [gap(GAPS.kitchen, G, 2.16)], (a, b, c, d) => live.span(p, [MID, c, a], [MID + 0.06, d, b]));
  live.span(p, [MID, G, IN.south], [IN.front, CEIL, IN.south + 0.1]);
  await done(live, space.scanned(plaster, rooms.living, { size: 1.7, tint: 0xa3ab90, rough: 0.95 }), 'living walls');
  const liveFloor = new Maker().span(p, [MID, G - 0.06, HALL], [IN.front, G, IN.south]);
  await done(liveFloor, space.scanned(plank, rooms.living, { size: 1.5, tint: 0x9a7a58, rough: 0.75, turn: true }), 'living floor');
  frames.living.span(white, [MID, CEIL, HALL], [IN.front, CEIL + 0.02, IN.south]);

  // kitchen
  const kit = new Maker();
  around(HALL, IN.south, G, CEIL, [gap(GAPS.kitchen, G, 2.16)], (a, b, c, d) => kit.span(p, [MID - 0.06, c, a], [MID, d, b]));
  around(IN.back, MID, G, CEIL, [gap(GAPS.back, G)], (a, b, c, d) => kit.span(p, [a, c, HALL], [b, d, HALL + 0.055]));
  kit.span(p, [IN.back, G, IN.south], [MID, CEIL, IN.south + 0.1]).span(p, [IN.back - 0.1, G, HALL], [IN.back, CEIL, IN.south]);
  await done(kit, space.scanned(plaster, rooms.kitchen, { size: 1.7, tint: 0xcfc4a4, rough: 0.9 }), 'kitchen walls');
  const kitFloor = new Maker().span(p, [IN.back, G - 0.06, HALL], [MID, G, IN.south]);
  await done(kitFloor, tiles(space, rooms.kitchen), 'kitchen floor');
  frames.kitchen.span(white, [IN.back, CEIL, HALL], [MID, CEIL + 0.02, IN.south]);

  // bedroom
  const bed = new Maker();
  around(HALL, IN.south, U, TOP, [hole(WINDOW)], (a, b, c, d) => bed.span(p, [IN.front, c, a], [front - 0.1, d, b]));
  around(BED_WALL, IN.front, U, TOP, [gap(GAPS.bedroom, U, 2.04)], (a, b, c, d) => bed.span(p, [a, c, HALL], [b, d, HALL + 0.055]));
  bed.span(p, [BED_WALL, U, IN.south], [IN.front, TOP, IN.south + 0.1]).span(p, [BED_WALL - 0.06, U, HALL], [BED_WALL, TOP, IN.south]);
  await done(bed, space.scanned(plaster, rooms.bedroom, { size: 1.7, tint: 0xa9b6b8, rough: 0.95 }), 'bedroom walls');
  const bedFloor = new Maker().span(p, [BED_WALL, U - 0.03, HALL], [IN.front, U, IN.south]);
  await done(bedFloor, space.scanned(plank, rooms.bedroom, { size: 1.5, tint: 0xa5855f, rough: 0.8, turn: true }), 'bedroom floor');
  frames.bedroom.span(white, [BED_WALL, TOP, HALL], [IN.front, TOP + 0.03, IN.south]);

  await breathe();
  // window boards and reveals, skirting, door casings
  const reveal = (to: Maker, w: { z: number; y: number; w: number; h: number }): void => {
    const [a, b, c, d] = hole(w);
    to.span(white, [IN.front - 0.09, c - 0.035, a - 0.08], [front - 0.05, c, b + 0.08], 0.008).span(white, [IN.front, d, a], [front - 0.05, d + 0.02, b]);
    for (const [z, s] of [[a, -1], [b, 1]] as const) to.span(white, [IN.front, c, z], [front - 0.05, d, z + s * 0.02]).span(white, [IN.front - 0.02, c - 0.03, z], [IN.front, d + 0.09, z + s * 0.09]);
    to.span(white, [IN.front - 0.02, d, a - 0.09], [IN.front, d + 0.1, b + 0.09]);
    const n = w.w > 1.5 ? 3 : 1;
    for (let i = 0; i <= n; i++) to.box(white, 0.05, w.h, 0.055, front - 0.08, w.y, a + (i / n) * w.w);
    for (const y of [c + 0.03, d - 0.03]) to.box(white, 0.05, 0.06, w.w, front - 0.08, y, w.z);
    to.box(white, 0.035, 0.028, w.w, front - 0.08, w.y + w.h * 0.19, w.z);
    for (let i = 0; i < n; i++) to.box({ c: 0xa89050, rough: 0.3, metal: 0.8 }, 0.03, 0.09, 0.018, front - 0.125, w.y - 0.1, a + ((i + 0.93) / n) * w.w);
  };
  reveal(frames.living, LIVING_WINDOW);
  reveal(frames.bedroom, WINDOW);
  reveal(h, LANDING_WINDOW);
  const skirt = (to: Maker, x0: number, x1: number, z0: number, z1: number, y: number, inward: number): void => void to.span(white, [x0, y, z0], [x1, y + 0.11, z1], 0.006).span(white, [x0 - (x0 === x1 ? 0 : 0), y + 0.105, z0], [x1, y + 0.125, z1 + inward * 0]);
  for (const [to, y, walls] of [
    [h, G, [[IN.back, GAPS.back[0], HALL - 0.07, HALL - 0.055], [GAPS.back[1], GAPS.living[0], HALL - 0.07, HALL - 0.055], [GAPS.living[1], IN.front, HALL - 0.07, HALL - 0.055], [-13.4, IN.front, IN.north, IN.north + 0.015]]],
    [frames.living, G, [[MID + 0.06, GAPS.living[0], HALL + 0.055, HALL + 0.07], [GAPS.living[1], IN.front, HALL + 0.055, HALL + 0.07], [MID + 0.06, IN.front, IN.south - 0.015, IN.south], [IN.front - 0.015, IN.front, HALL, IN.south], [MID + 0.06, MID + 0.075, HALL, GAPS.kitchen[0]], [MID + 0.06, MID + 0.075, GAPS.kitchen[1], IN.south]]],
    [frames.bedroom, U, [[BED_WALL, GAPS.bedroom[0], HALL + 0.055, HALL + 0.07], [GAPS.bedroom[1], IN.front, HALL + 0.055, HALL + 0.07], [BED_WALL, IN.front, IN.south - 0.015, IN.south], [IN.front - 0.015, IN.front, HALL, IN.south], [BED_WALL, BED_WALL + 0.015, HALL, IN.south]]],
  ] as const) for (const [x0, x1, z0, z1] of walls) skirt(to, x0, x1, z0, z1, y, 0);
  const casing = (to: Maker, g: readonly number[], y: number, high: number, z: number, s: number): void => {
    for (const x of [g[0]! - 0.045, g[1]! + 0.045]) to.box(white, 0.09, high + 0.045, 0.02, x, y + high / 2, z + s * 0.01);
    to.box(white, g[1]! - g[0]! + 0.24, 0.1, 0.025, (g[0]! + g[1]!) / 2, y + high + 0.05, z + s * 0.012);
  };
  casing(h, GAPS.living, G, 2.1, HALL - 0.055, -1);
  casing(h, GAPS.back, G, 2.1, HALL - 0.055, -1);
  casing(h, GAPS.bedroom, U, 2.04, HALL - 0.055, -1);
  casing(frames.living, GAPS.living, G, 2.1, HALL + 0.055, 1);
  casing(frames.kitchen, GAPS.back, G, 2.1, HALL + 0.055, 1);
  casing(frames.bedroom, GAPS.bedroom, U, 2.04, HALL + 0.055, 1);
  for (const [to, x, s] of [[frames.living, MID + 0.06, 1], [frames.kitchen, MID - 0.06, -1]] as const) {
    for (const z of [GAPS.kitchen[0] - 0.045, GAPS.kitchen[1] + 0.045]) to.box(white, 0.02, 2.2, 0.09, x + s * 0.01, G + 1.08, z);
    to.box(white, 0.025, 0.1, 2.84, x + s * 0.012, G + 2.21, 1.2);
  }

  await breathe();
  // stairs
  const tread: Paint = { c: 0x7c5836, rough: 0.5, kind: 'wood' };
  const rise = (U - G) / STAIRS.risers, run = (STAIRS.top - STAIRS.foot) / (STAIRS.risers - 1);
  const runner: Paint = { c: 0x7a2f28, rough: 1, kind: 'cloth' };
  const mid = (STAIRS.z0 + STAIRS.z1) / 2;
  for (let i = 0; i < STAIRS.risers; i++) {
    const x = STAIRS.foot + i * run, y = G + (i + 1) * rise;
    if (i % 5 === 4) await breathe();
    h.span(white, [x, y - rise, STAIRS.z0], [x + 0.02, y - 0.03, STAIRS.z1]);
    if (i < STAIRS.risers - 1) h.span(tread, [x - 0.03, y - 0.032, STAIRS.z0], [x + run + 0.02, y, STAIRS.z1 + 0.03], 0.012);
    // a worn red runner with pale edges and a brass rod in every corner
    h.span(runner, [x - 0.036, y, mid - 0.31], [x + run, y + 0.009, mid + 0.31]).span(runner, [x - 0.036, y - rise, mid - 0.31], [x - 0.004, y + 0.009, mid + 0.31]);
    for (const s of [-0.27, 0.27]) h.span({ c: 0xb39b6c, rough: 1, kind: 'cloth' }, [x - 0.037, y + 0.002, mid + s - 0.018], [x + run, y + 0.0105, mid + s + 0.018]);
    h.bar({ c: 0xb08d47, rough: 0.3, metal: 0.9 }, [x + 0.012, y - rise + 0.018, mid - 0.36], [x + 0.012, y - rise + 0.018, mid + 0.36], 0.007);
    if (i < STAIRS.risers - 1) for (const o of [0.07, 0.2]) h.turned(white, [[0.02, 0], [0.014, 0.12], [0.022, 0.2], [0.012, 0.32], [0.018, 0.6], [0.012, 0.9]], x + o, y, STAIRS.z1 - 0.02, 7);
  }
  await breathe();
  // closed side under the stairs
  h.sheet(white, 14, 1, (u, v) => { const x = STAIRS.foot + u * (STAIRS.top - STAIRS.foot); return [x, G + v * (stairAt(x, true) - G - 0.05), STAIRS.z1]; });
  const rail: Paint = { c: 0x5a3520, rough: 0.35, kind: 'wood' };
  h.bar(rail, [STAIRS.foot - 0.05, G + 1.02, STAIRS.z1 - 0.02], [STAIRS.top, U + 0.95, STAIRS.z1 - 0.02], 0.033, 0.033, 9);
  h.turned(rail, [[0.055, 0], [0.055, 0.2], [0.035, 0.26], [0.05, 0.6], [0.035, 0.95], [0.06, 1.0], [0.06, 1.06], [0.03, 1.09], [0.055, 1.15], [0.045, 1.2], [0, 1.215]], STAIRS.foot - 0.05, G, STAIRS.z1 - 0.02, 14);
  await breathe();
  // the gallery upstairs
  h.box(rail, STAIRS.top - IN.back - 0.02, 0.05, 0.065, (STAIRS.top + IN.back) / 2, U + 0.95, STAIRS.z1 + 0.05);
  for (let x = IN.back + 0.1; x < STAIRS.top; x += 0.115) h.bar(white, [x, U, STAIRS.z1 + 0.05], [x, U + 0.93, STAIRS.z1 + 0.05], 0.013, 0.013, 6);
  h.box(rail, 0.075, 1.12, 0.075, STAIRS.top + 0.03, U + 0.56, STAIRS.z1 + 0.05, undefined, 0.01);
  await breathe();

  // the wall of the stairs has dark panelling up to the hip
  const panel = new Maker();
  panel.span(p, [-13.35, G, IN.north], [IN.front, G + 0.95, IN.north + 0.02]);
  await done(panel, space.scanned(dark, rooms.hall, { size: 0.9, tint: 0x9c7450, rough: 0.8 }), 'panelling');
  h.box(rail, -13.35 - IN.front, 0.04, 0.05, (-13.35 + IN.front) / 2, G + 0.97, IN.north + 0.03);

  // the front door swings inwards on the side away from the stairs
  const door = new THREE.Group();
  const leaf = new Maker();
  const red: Paint = { c: 0x5b1f1a, rough: 0.4 };
  leaf.span(red, [-0.045, 0.01, 0], [0, DOOR.height - 0.01, DOOR.width - 0.01], 0.004);
  for (const [y0, y1] of [[0.2, 0.9], [1.05, 1.35]] as const) for (const z of [0.1, 0.5]) for (const s of [0, -0.045]) leaf.box({ c: 0x4d1915, rough: 0.45 }, 0.012, y1 - y0, 0.32, s, (y0 + y1) / 2, z + 0.16, undefined, 0.005);
  for (const z of [0.1, 0.5]) leaf.box({ c: 0xffb46a, glow: 0.5, rough: 0.3 }, 0.05, 0.36, 0.32, -0.022, 1.68, z + 0.16);
  leaf.ball({ c: 0xb08d47, rough: 0.3, metal: 0.9 }, 0.032, -0.09, 1.0, 0.84).ball({ c: 0xb08d47, rough: 0.3, metal: 0.9 }, 0.032, 0.05, 1.0, 0.84);
  leaf.add(new THREE.TorusGeometry(0.19, 0.028, 7, 40).rotateY(Math.PI / 2), { c: 0x16281a, rough: 1 }, 0.05, 1.52, 0.46);
  for (let i = 0; i < 170; i++) {
    const a = i * 0.7391, r = 0.19 + Math.sin(i * 5.3) * 0.035;
    leaf.add(new THREE.ConeGeometry(0.012, 0.1, 4), { c: [0x1f3a22, 0x2c4a2c, 0x365a34][i % 3]!, rough: 1 }, 0.055 + (i % 4) * 0.009, 1.52 + Math.sin(a) * r, 0.46 + Math.cos(a) * r, [a + 1.2 + Math.sin(i) * 0.6, 0, Math.cos(i * 3) * 0.7]);
  }
  for (let i = 0; i < 9; i++) leaf.ball({ c: 0x9c1d18, rough: 0.35 }, 0.016, 0.095, 1.52 + Math.sin(i * 0.7) * 0.19, 0.46 + Math.cos(i * 0.7) * 0.19, [1, 1, 1], 6);
  door.add(await leaf.build(space.painted(rooms.hall), 'front door', false));
  door.position.set(front - 0.1, G, DOOR.z - DOOR.width / 2 + 0.005);
  shell.add(door);

  for (const key of ['hall', 'living', 'kitchen', 'bedroom'] as const) await done(frames[key], space.painted(rooms[key]), key + ' woodwork');
  return { shell, inside, blinds, blindness, door };
}

/** Old cement tiles, cream and grey-blue, laid by hand. */
function tiles(space: HomeSpace, room: Room): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial();
  const st = uv().div(0.2);
  const f = st.fract();
  const odd = st.floor().dot(vec2(1, 1)).mod(2);
  const joint = smoothstep(0, 0.03, f.x).mul(smoothstep(0, 0.03, f.y)).mul(smoothstep(1, 0.97, f.x)).mul(smoothstep(1, 0.97, f.y));
  const star = smoothstep(0.03, 0, abs(f.x.sub(0.5)).add(abs(f.y.sub(0.5))).sub(0.32));
  const tone = mix(vec3(0.44, 0.39, 0.3), mix(vec3(0.16, 0.2, 0.22), vec3(0.4, 0.36, 0.28), star), odd);
  const wear = noise(st.mul(0.09)).r;
  m.colorNode = tone.mul(wear.mul(0.7).add(0.6)).mul(joint.mul(0.6).add(0.4));
  m.roughnessNode = float(0.62).sub(wear.mul(0.35)).add(joint.oneMinus().mul(0.4)).clamp(0.2, 1);
  return space.indoors(m, room);
}

/** The panes of our own windows: nearly nothing, except where frost creeps in from the corners. */
function windowGlass(space: HomeSpace): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.fog = false;
  m.colorNode = Fn(() => {
    const c = abs(uv().sub(0.5)).mul(2);
    const st = positionLocal.xy;
    const frond = noise(st.mul(0.8)).g.mul(0.55).add(noise(st.mul(2.6)).a.mul(0.4));
    const frost: N = smoothstep(1.12, 1.6, c.x.pow(3).add(c.y.pow(2.4)).add(frond.mul(0.55)));
    return vec4(vec3(0.16, 0.18, 0.22).add(vec3(0.3, 0.2, 0.11).mul(space.reveal)), frost.mul(0.62).add(0.018));
  })();
  for (const w of [LIVING_WINDOW, WINDOW, LANDING_WINDOW]) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w.w, w.h), m);
    mesh.rotation.y = Math.PI / 2;
    mesh.position.set(HOUSE.front - 0.075, w.y, w.z);
    mesh.renderOrder = 9;
    g.add(mesh);
  }
  return g;
}
