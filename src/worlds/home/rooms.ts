import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, exp, float, length, mix, positionWorld, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { spruce } from '../kingston/furniture';
import { steam } from '../room/props';
import { CEIL, G, IN, type Rooms } from './house';
import { Maker, type Paint } from './maker';
import { FAMILY_PICTURES, familyPictures } from './pictures';
import { HALL, MID, UMBRELLA } from './plan';
import type { HomeSpace } from './space';
import type { Lights } from './street';
import { books, boot, bottle, BRASS, candle, chair, CHINA, clay, coat, confetti, cup, cushion, drape, frame, glass, hat, OAK, PAPER, plate, scarf, stack, STEEL, streamer, type V3, WALNUT } from './things';

export const TREE = new THREE.Vector3(-10.42, G, 3.12);
export const CAT = new THREE.Vector3(-10.72, G + 0.5, 1.35);
export const CUP = new THREE.Vector3(-15.94, G + 0.76, 1.32);
const SOFA = { x: -12.35, z: 3.28 } as const;
const TABLE = { x: -16.4, z: 1.68, y: G + 0.76, w: 1.75, d: 0.95 } as const;

/** Small things in the rooms that move. */
export interface Living {
  blanket: THREE.Mesh; cat: THREE.Mesh; steams: THREE.Mesh[];
  /** 0..1: the hand behind the frosted door */
  hand: N;
}

export async function rooms(space: HomeSpace, scope: AssetScope, set: Rooms, glow: Lights, breathe: () => Promise<void>): Promise<{ group: THREE.Group; living: Living }> {
  const group = new THREE.Group();
  const skins = { hall: space.painted(set.hall), living: space.painted(set.living), kitchen: space.painted(set.kitchen) };
  const put = async (k: Maker, room: keyof typeof skins, name: string): Promise<THREE.Mesh> => {
    const mesh = await k.build(skins[room], name);
    group.add(mesh);
    await breathe();
    return mesh;
  };
  const q = rng(311);
  /** frames that wait for a painting: x, y, z, width, height, tilt; all of them look towards -z */
  const hung: Record<'hall' | 'living', (readonly [number, number, number, number, number, number])[]> = { hall: [], living: [] };

  // ================================================================ hall
  const h = new Maker();
  const wall = IN.north + 0.02;
  h.span(WALNUT, [-13.0, G + 1.72, IN.north], [-10.25, G + 1.83, wall + 0.005], 0.004);
  const coats: readonly (readonly [number, number, number, number])[] = [[0x3c4a3a, 0.95, 0.5, 1], [0x7a2f28, 0.82, 0.46, 2], [0x2a3444, 1.05, 0.52, 3], [0xa98c60, 0.92, 0.47, 4], [0x47424a, 0.98, 0.5, 5], [0xc09a3a, 0.56, 0.36, 6], [0x3e5a68, 0.6, 0.36, 7]];
  coats.forEach(([c, long, wide, s], i) => {
    const x = -12.8 + i * 0.385;
    h.bar(BRASS, [x, G + 1.77, wall], [x, G + 1.8, wall + 0.07], 0.007).ball(BRASS, 0.013, x, G + 1.81, wall + 0.075, [1, 1, 1], 8);
    coat(h, x, G + 1.79, wall + (i % 2) * 0.05, c, long, wide, s);
  });
  await breathe();
  scarf(h, -12.1, G + 1.76, wall + 0.2, 0xb8a88a, 0.85);
  scarf(h, -11.0, G + 1.76, wall + 0.2, 0x8c2c24, 0.7);
  // hats and gloves on the shelf above
  h.span(WALNUT, [-13.0, G + 1.98, IN.north], [-10.25, G + 2.01, wall + 0.25], 0.004);
  for (const [x, c] of [[-12.7, 0x8c2c24], [-12.2, 0x3e5a68], [-11.5, 0xc8bda4], [-10.6, 0x47424a]] as const) h.ball({ c, rough: 1, kind: 'knit' }, 0.1, x, G + 2.05, wall + 0.12, [1.1, 0.75, 1], 14).ball({ c: 0xe4dccb, rough: 1, kind: 'knit' }, 0.035, x + 0.02, G + 2.13, wall + 0.12, [1, 1, 1], 8);
  hat(h, -11.85, G + 2.01, wall + 0.13, 1, [0, 1, 0.1]);
  // wet boots, not all of them standing; the snow they brought is a puddle by now
  h.span({ c: 0x24221f, rough: 0.6 }, [-12.95, G, IN.north + 0.03], [-10.4, G + 0.012, -3.5], 0.004);
  for (const [x, t, c, s, f] of [[-12.75, 0, 0x4a2f1e, 1, 0], [-12.6, 0.1, 0x4a2f1e, 1, 0], [-12.25, -0.3, 0x22262c, 1.08, 0], [-12.08, 0.15, 0x22262c, 1.08, 1], [-11.75, 0.1, 0x8c3a2c, 0.72, 0], [-11.63, -0.2, 0x8c3a2c, 0.72, 0], [-11.35, 0, 0x5a4630, 1, 0], [-11.2, 0.35, 0x5a4630, 1, 0], [-10.85, -0.1, 0x3a4a3a, 0.8, 1], [-10.62, 0.1, 0x3a4a3a, 0.8, 0]] as const) {
    boot(h, x, G + 0.012, -3.78 + Math.abs(t) * 0.3, t, c, s, f === 1);
    await breathe();
  }
  boot(h, -10.55, G, -2.95, 0.9, 0x4a4650, 1, false);
  boot(h, -10.3, G, -3.12, -0.4, 0x4a4650, 1, true);
  await breathe();
  for (const [x, z, r] of [[-10.3, -2.5, 0.2], [-10.9, -2.2, 0.12], [-10.62, -2.9, 0.16], [-11.5, -3.35, 0.24], [-12.3, -3.3, 0.14], [-11.4, -2.1, 0.07]] as const) h.add(new THREE.CircleGeometry(r, 20).scale(1, 0.7, 1).rotateX(-Math.PI / 2), { c: 0x2c2218, rough: 0.05 }, x, G + 0.0095 + r * 0.004, z, [0, x * 3, 0]);
  // a runner, pushed crooked by many feet, and a mat
  const rug = (k: Maker, x0: number, x1: number, z0: number, z1: number, y: number, a: number, b: number, turn = 0): void => void k.group((x0 + x1) / 2, y, (z0 + z1) / 2, turn, () => {
    const [w, d] = [x1 - x0, z1 - z0];
    k.sheet({ c: a, rough: 1, kind: 'cloth' }, 40, 12, (u, v) => [(u - 0.5) * w, 0.008 + 0.012 * Math.exp(-(((u - 0.82) * 14) ** 2)) * (1 - v), (v - 0.5) * d]);
    for (const [i, o] of [0.05, 0.09, 0.2].entries()) for (const s of [-1, 1]) {
      const p: Paint = { c: i === 1 ? 0x2a3444 : b, rough: 1, kind: 'cloth' }, t = i === 2 ? 0.05 : 0.018;
      k.box(p, w - o * 2, 0.002, t, 0, 0.0095 + i * 0.0003, s * (d / 2 - o)).box(p, t, 0.002, d - o * 2, s * (w / 2 - o), 0.0095 + i * 0.0003, 0);
    }
    for (let i = 0; i < Math.round(w / 0.32) - 1; i++) k.add(new THREE.CircleGeometry(0.085, 4).rotateX(-Math.PI / 2), { c: i % 2 ? b : 0x2a3444, rough: 1, kind: 'cloth' }, -w / 2 + 0.36 + i * 0.32, 0.0107, 0);
    for (const s of [-1, 1]) for (let i = 0; i < d / 0.025; i++) k.box({ c: 0xcabb98, rough: 1 }, 0.045, 0.002, 0.005, s * (w / 2 + 0.02), 0.005, -d / 2 + i * 0.025, [0, (q() - 0.5) * 0.5, 0]);
  });
  rug(h, -16.6, -11.2, -2.75, -1.95, G, 0x6e2a24, 0xb39b6c, 0.02);
  h.sheet({ c: 0x4a3826, rough: 1, kind: 'knit' }, 4, 4, (u, v) => [-10.55 + u * 0.55, G + 0.016, -2.95 + v * 0.95]);
  // table by the door: keys, letters, gloves, a torch, a bowl; a mirror over it
  h.span(WALNUT, [-10.6, G + 0.8, -1.8], [-9.85, G + 0.83, -1.47], 0.008).span(WALNUT, [-10.55, G + 0.66, -1.76], [-9.9, G + 0.8, -1.48]);
  for (const x of [-10.55, -9.9]) for (const z of [-1.76, -1.5]) h.bar(WALNUT, [x, G, z], [x, G + 0.8, z], 0.014, 0.02);
  h.turned({ c: 0x3e5a68, rough: 0.25 }, [[0.03, 0], [0.07, 0.03], [0.085, 0.06], [0.08, 0.06], [0.06, 0.03], [0, 0.014]], -10.42, G + 0.83, -1.62, 20);
  for (let i = 0; i < 5; i++) h.box(BRASS, 0.05, 0.002, 0.012, -10.42 + q() * 0.04, G + 0.855 + i * 0.003, -1.62, [0.2, q() * 3, 0.2]).box(i % 2 ? PAPER : { c: 0xc8b48c, rough: 1 }, 0.21, 0.002, 0.11, -10.05, G + 0.832 + i * 0.003, -1.62, [0, (q() - 0.5) * 0.7, 0]);
  frame(h, -10.2, G + 1.5, HALL - 0.056, 0.42, 0.62, BRASS, 0, { c: 0x5a4a3a, rough: 0.03, metal: 0.95 });
  // umbrellas in a tin, a sledge under the stairs, a broom, a school bag
  h.turned({ c: 0x54615a, rough: 0.4, metal: 0.4 }, [[0, 0.01], [0.11, 0], [0.12, 0.48], [0.115, 0.48], [0.105, 0.02]], -10.08, G, -3.75, 20);
  for (const [c, a, b] of [[0x20262c, 0.02, 0.08], [0x5a4630, -0.05, -0.03], [0xa32018, 0.05, -0.06]] as const) h.bar({ c, rough: 0.8, kind: 'cloth' }, [-10.08, G + 0.05, -3.75], [-10.08 + a, G + 0.74, -3.75 + b], 0.012, 0.028).tube(WALNUT, [[-10.08 + a, G + 0.74, -3.75 + b], [-10.08 + a * 1.1, G + 0.86, -3.75 + b], [-10.06 + a * 1.1, G + 0.91, -3.75 + b], [-10.02 + a * 1.1, G + 0.87, -3.75 + b]], 0.008, 12);
  clay(h, { c: 0x34568a, rough: 0.9, kind: 'cloth' }, [[-13.15, G + 0.2, -2.9, 0.14], [-13.15, G + 0.12, -2.9, 0.15], [-13.13, G + 0.3, -2.9, 0.1]], 0.04, 18);
  await breathe();
  // pendant and a paper star on the landing
  h.bar({ c: 0x201a14 }, [-12.9, CEIL, -2.2], [-12.9, CEIL - 0.3, -2.2], 0.004).turned({ c: 0xf0d9a8, rough: 0.7, glow: 0.9 }, [[0.03, 0.2], [0.13, 0.15], [0.17, 0.06], [0.15, 0]], -12.9, CEIL - 0.5, -2.2, 24).ball({ c: 0xffc98a, glow: 5 }, 0.034, -12.9, CEIL - 0.42, -2.2);
  h.bar({ c: 0x201a14 }, [-15.6, 5.78, -2.5], [-15.6, 5.45, -2.5], 0.003).ball({ c: 0xffc98a, glow: 2.2 }, 0.13, -15.6, 5.3, -2.5, [1, 1, 1], 6);
  for (let i = 0; i < 3; i++) streamer(h, [-13.2 + i * 1.1, CEIL - 0.03, -1.5], [-12.3 + i * 1.1, CEIL - 0.03, -3.9], 0.24, i);
  confetti(h, 60, -11.5, G + 0.01, -2.2, 3, 1.2, 9);
  await breathe();
  // greenery wound round the banister, with small lamps
  for (let i = 0; i < 110; i++) {
    const u = i / 109, x = -17.3 + u * 3.6, y = G + 1.02 + u * 2.73 + 0.035 * Math.cos(i * 0.9), z = -3.08 + 0.05 * Math.sin(i * 0.9);
    h.add(new THREE.ConeGeometry(0.02, 0.11, 4), { c: i % 3 ? 0x1f3a24 : 0x2c4a2c, rough: 1 }, x, y, z, [q() * 6, q() * 6, q() * 6]);
    if (i % 5 === 0) glow.add([x, y + 0.02, z + 0.04], 0.09, [1, 0.58, 0.24], 0.8);
  }
  await breathe();
  // the long wall: pictures, a radiator with mittens drying on it, pencil marks of how tall somebody was
  h.group(0, 0, HALL - 0.056, Math.PI, () => {
    for (const [x, y, w, hh, c, t] of [[13.3, 1.62, 0.3, 0.4, 0x7a6a4a, 0.01], [13.78, 1.7, 0.24, 0.2, 0x5f7a82, -0.03], [13.76, 1.4, 0.22, 0.26, 0x8a5a44, 0.02], [14.3, 1.58, 0.42, 0.32, 0x6a7a62, 0], [16.5, 1.6, 0.28, 0.36, 0x8a7a92, -0.01]] as const) { frame(h, x, G + y, 0, w, hh, w > 0.29 ? WALNUT : BRASS, t, { c, rough: 0.9, kind: 'cloth' }); hung.hall.push([-x, G + y, HALL - 0.0635, w, hh, -t]); }
    for (let i = 0; i < 16; i++) h.box({ c: 0xcfc8ba, rough: 0.4 }, 0.055, 0.6, 0.09, 14.75 + i * 0.065, G + 0.42, 0.07, undefined, 0.02);
    h.box(OAK, 1.2, 0.03, 0.2, 15.24, G + 0.8, 0.1, undefined, 0.008);
    for (const [x, c] of [[14.95, 0xa32018], [15.1, 0xa32018], [15.4, 0x34568a], [15.56, 0x34568a]] as const) h.ball({ c, rough: 1, kind: 'knit' }, 0.06, x, G + 0.835, 0.1, [0.85, 0.35, 1.3], 12).ball({ c, rough: 1, kind: 'knit' }, 0.025, x + 0.05, G + 0.835, 0.07, [1, 0.6, 1.4], 8);
    for (let i = 0; i < 8; i++) h.box({ c: 0x4a4238 }, 0.07 + (i % 3) * 0.02, 0.003, 0.001, 12.87, G + 0.82 + i * 0.075 + (i % 2) * 0.012, 0.001);
  });
  // the far end: a bench heaped with snow clothes, skates, a picture, a small shelf with a lamp
  h.group(IN.back, G, -2.55, Math.PI / 2, () => {
    h.box(OAK, 1.15, 0.04, 0.34, 0, 0.45, 0.2, undefined, 0.01);
    for (const x of [-0.5, 0.5]) h.box(OAK, 0.04, 0.43, 0.3, x, 0.215, 0.2);
    clay(h, { c: 0x34568a, rough: 0.8, kind: 'cloth' }, [[-0.25, 0.53, 0.2, 0.07], [-0.12, 0.54, 0.24, 0.07], [-0.36, 0.52, 0.18, 0.055]], 0.02, 20);
    clay(h, { c: 0xb03024, rough: 0.8, kind: 'cloth' }, [[0.12, 0.53, 0.2, 0.065], [0.25, 0.54, 0.17, 0.07], [0.3, 0.6, 0.2, 0.045]], 0.02, 20);
    for (const [x, c] of [[-0.3, 0xe9e2d0], [-0.12, 0xe9e2d0]] as const) h.box({ c, rough: 0.5 }, 0.07, 0.13, 0.2, x, 0.14, 0.24, undefined, 0.02).box(STEEL, 0.006, 0.03, 0.26, x, 0.03, 0.24);
    h.box({ c: 0x8a6a42, rough: 0.9, kind: 'knit' }, 0.42, 0.24, 0.26, 0.24, 0.13, 0.2, undefined, 0.03);
    frame(h, -0.12, 1.5, 0, 0.62, 0.44, WALNUT, 0.012, { c: 0x4f6a72, rough: 0.9, kind: 'cloth' });
    frame(h, 0.45, 1.58, 0, 0.24, 0.3, BRASS, -0.02, { c: 0x9a6a44, rough: 0.9, kind: 'cloth' });
    for (let i = 0; i < 3; i++) h.ball(BRASS, 0.014, -0.5 + i * 0.13, 1.12, 0.05);
    scarf(h, -0.5, 1.1, 0.04, 0x2f5a50, 0.5);
  });
  await breathe();
  // more shoes of more guests, and a crate of empty bottles
  for (const [x, z, t, c, s] of [[-13.6, -1.62, 0.2, 0x5a4630, 0.95], [-13.44, -1.6, -0.1, 0x5a4630, 0.95], [-14.0, -1.63, 0, 0x33383c, 1.05], [-13.83, -1.66, 0.3, 0x33383c, 1.05]] as const) {
    boot(h, x, G, z, Math.PI + t, c, s);
    await breathe();
  }
  h.box({ c: 0x9a7448, rough: 0.8, kind: 'wood' }, 0.44, 0.02, 0.32, -16.5, G + 0.02, -1.68);
  for (const s of [-1, 1]) for (const y of [0.09, 0.2]) h.box({ c: 0x9a7448, rough: 0.8, kind: 'wood' }, 0.44, 0.07, 0.014, -16.5, G + y, -1.68 + s * 0.16).box({ c: 0x9a7448, rough: 0.8, kind: 'wood' }, 0.014, 0.07, 0.32, -16.5 + s * 0.22, G + y, -1.68);
  for (let i = 0; i < 9; i++) bottle(h, -16.64 + (i % 3) * 0.14, G + 0.03, -1.78 + Math.floor(i / 3) * 0.1, i % 3 ? 0x1d3a26 : 0x3a2414);
  // the red umbrella, open to dry, on its side in its own puddle: whoever carried it is home
  h.group(UMBRELLA.x, G + 0.47, UMBRELLA.z, [0.98, 0.5, -0.42], () => {
    const red: Paint = { c: 0xb01a14, rough: 0.6, kind: 'cloth' };
    const spot = (u: number, k: number, out: number): V3 => {
      const a = u * Math.PI * 2, sag = Math.abs(Math.sin(a * 4)) * 0.045 * k * k, r = (0.56 * Math.sin(k * 1.35)) / Math.sin(1.35) - sag * 0.6 + out;
      return [Math.cos(a) * r, 0.24 * Math.cos(k * 1.5) - sag + out, Math.sin(a) * r];
    };
    h.sheet(red, 64, 10, (u, v) => spot(1 - u, v, 0.002)).sheet({ ...red, c: 0x7a120e }, 64, 10, (u, v) => spot(u, v, -0.002));
    h.bar(STEEL, [0, 0.3, 0], [0, -0.55, 0], 0.007).tube(WALNUT, [[0, -0.52, 0], [0, -0.64, 0], [0.03, -0.7, 0], [0.075, -0.68, 0], [0.085, -0.63, 0]], 0.012, 14);
    for (let i = 0; i < 8; i++) { const p = spot(i / 8, 0.98, -0.004); h.bar(STEEL, [0, -0.05, 0], [p[0] * 0.55, 0.11, p[2] * 0.55], 0.003);
      // the seams over the ribs, and their tips
      h.tube({ c: 0x5e0d0a, rough: 0.7 }, [0.02, 0.25, 0.5, 0.75, 1].map((k) => spot(i / 8, k, 0.004)), 0.0045, 14).ball(STEEL, 0.009, ...spot(i / 8, 1.01, 0.004)); }
  });
  for (const [x, z, r] of [[0.32, 0.02, 0.24], [0.1, 0.3, 0.12], [0.55, -0.2, 0.09]] as const) h.add(new THREE.CircleGeometry(r, 20).scale(1, 0.7, 1).rotateX(-Math.PI / 2), { c: 0x2c2218, rough: 0.05 }, UMBRELLA.x + x, G + 0.012, UMBRELLA.z + z);
  await put(h, 'hall', 'hall things');

  // ================================================================ living room
  const l = new Maker();
  const sage: Paint = { c: 0x5b6652, rough: 1, kind: 'cloth' };
  l.group(SOFA.x, G, SOFA.z, Math.PI, () => {
    l.box(sage, 2.1, 0.24, 0.86, 0, 0.24, 0, undefined, 0.05).box(sage, 2.1, 0.62, 0.22, 0, 0.55, -0.36, [-0.1, 0, 0], 0.09);
    for (const s of [-1, 1]) l.box(sage, 0.2, 0.42, 0.88, s * 1.0, 0.42, 0, undefined, 0.085).box(sage, 0.88, 0.17, 0.68, s * 0.45, 0.42, 0.08, undefined, 0.055).box(sage, 0.84, 0.42, 0.17, s * 0.44, 0.68, -0.21, [-0.18, 0, 0], 0.07);
    for (const s of [-0.95, 0.95]) for (const z of [-0.34, 0.34]) l.bar(WALNUT, [s, 0, z], [s, 0.13, z], 0.018, 0.026);
    cushion(l, -0.78, 0.68, -0.02, 0.44, 0x9a4a30, [-0.4, 0.5, 0.15]);
    cushion(l, 0.86, 0.6, 0.02, 0.4, 0xc4a86a, [-0.9, -0.5, 0.3]);
  });
  await breathe();
  // armchair by the window for the cat
  l.group(-10.62, G, 1.35, -1.35, () => {
    const red: Paint = { c: 0x7a3a2c, rough: 1, kind: 'cloth' };
    l.box(red, 0.62, 0.2, 0.66, 0, 0.26, 0, undefined, 0.05).box(red, 0.56, 0.14, 0.6, 0, 0.42, 0.04, undefined, 0.055).box(red, 0.72, 0.72, 0.18, 0, 0.62, -0.33, [-0.16, 0, 0], 0.08);
    for (const s of [-1, 1]) l.box(red, 0.14, 0.4, 0.66, s * 0.36, 0.38, 0, undefined, 0.065).bar(WALNUT, [s * 0.3, 0, 0.27], [s * 0.29, 0.16, 0.25], 0.015, 0.022).bar(WALNUT, [s * 0.3, 0, -0.27], [s * 0.29, 0.16, -0.25], 0.015, 0.022);
  });
  rug(l, -13.45, -11.15, 0.95, 2.75, G, 0x7a3428, 0xc4ae80, -0.04);
  await breathe();
  // low table: what is left of the evening
  const [tx, tz, ty] = [-12.3, 1.98, G + 0.42];
  l.box(OAK, 1.05, 0.035, 0.6, tx, ty - 0.018, tz, [0, 0.06, 0], 0.012);
  for (const a of [-0.45, 0.45]) for (const b of [-0.23, 0.23]) l.bar(OAK, [tx + a, G, tz + b], [tx + a * 0.96, ty - 0.03, tz + b * 0.94], 0.013, 0.019);
  ([[-0.38, -0.12, 0.3, 1], [-0.25, 0.17, 0, 1], [0.02, -0.2, 0.6, 1], [0.36, 0.12, 0.15, 0], [0.42, -0.14, 0, 1]] as const).forEach(([a, b, f, s]) => glass(l, tx + a, ty, tz + b, f, s === 1));
  plate(l, tx - 0.06, ty, tz + 0.1, 0.1, 12);
  l.turned({ c: 0x6b4a2c, rough: 0.5, kind: 'wood' }, [[0.05, 0], [0.11, 0.03], [0.13, 0.06], [0.122, 0.06], [0.1, 0.034], [0, 0.02]], tx + 0.18, ty, tz, 22);
  for (let i = 0; i < 26; i++) l.ball({ c: [0x9a6a3a, 0x7a4a26, 0xb98a50][i % 3]!, rough: 0.7 }, 0.011, tx + 0.18 + (q() - 0.5) * 0.15, ty + 0.045 + q() * 0.015, tz + (q() - 0.5) * 0.15, [1, 0.8, 1.3], 6);
  hat(l, tx - 0.42, ty, tz + 0.12, 2, [0, 0, 1.3]);
  hat(l, -11.45, G + 0.01, 2.2, 0, [0.1, 0, 1.35]);
  hat(l, -13.05, G + 0.56, 3.1, 3, [0.1, 0.5, 0.2]);
  for (let i = 0; i < 9; i++) l.box(i % 2 ? PAPER : { c: 0xa33528, rough: 0.8 }, 0.058, 0.0006, 0.088, tx + 0.08 + q() * 0.3, ty + 0.001 + i * 0.0007, tz - 0.12 - q() * 0.12, [0, q() * 3, 0]);
  candle(l, tx - 0.18, ty, tz - 0.02, 0.09);
  confetti(l, 130, -12, G + 0.012, 1.4, 3.4, 3.2, 4);
  bottle(l, -11.62, G, 1.28, 0x1d3a26, [Math.PI / 2, 0, 0.5]);
  await breathe();
  // television: only light, no programme
  l.span(OAK, [-14.0, G + 0.12, -1.32], [-12.86, G + 0.5, -0.95], 0.01);
  for (const x of [-13.9, -12.96]) for (const z of [-1.28, -1.0]) l.bar(OAK, [x, G, z], [x, G + 0.13, z], 0.016);
  for (const x of [-13.72, -13.14]) l.box({ c: 0x6e4e30, rough: 0.5, kind: 'wood' }, 0.53, 0.32, 0.01, x, G + 0.31, -0.945).ball(BRASS, 0.011, x + (x < -13.4 ? 0.2 : -0.2), G + 0.34, -0.935, [1, 1, 1], 8);
  l.box({ c: 0x101114, rough: 0.2 }, 1.02, 0.6, 0.035, -13.43, G + 0.85, -1.16, undefined, 0.008).box({ c: 0x101114, rough: 0.3 }, 0.3, 0.05, 0.16, -13.43, G + 0.52, -1.14, undefined, 0.01);
  for (const [x, c] of [[-13.93, 0x9a4a30], [-12.93, 0x3e5a68]] as const) l.turned({ c, rough: 0.35 }, [[0.03, 0], [0.05, 0.05], [0.025, 0.13], [0.035, 0.16]], x, G + 0.5, -1.08, 18);
  for (let i = 0; i < 9; i++) l.bar({ c: 0x4a3a28 }, [-13.93, G + 0.62, -1.08], [-13.93 + (q() - 0.5) * 0.22, G + 0.86 + q() * 0.2, -1.08 + (q() - 0.4) * 0.12], 0.003, 0.0015, 4).ball({ c: 0xa32018, rough: 0.4 }, 0.008, -13.93 + (q() - 0.5) * 0.18, G + 0.8 + q() * 0.2, -1.08 + (q() - 0.4) * 0.1, [1, 1, 1], 6);
  await breathe();
  // bookcase beside the way in
  l.span(WALNUT, [-10.62, G, -1.34], [-10.59, G + 2.0, -1.06]).span(WALNUT, [-9.79, G, -1.34], [-9.76, G + 2.0, -1.06]).span({ c: 0x3a2618, rough: 0.9 }, [-10.62, G, -1.345], [-9.76, G + 2, -1.33]);
  for (let i = 0; i < 6; i++) {
    const y = G + 0.06 + i * 0.385;
    l.span(WALNUT, [-10.6, y, -1.33], [-9.78, y + 0.022, -1.06]);
    await breathe();
    if (i < 5) books(l, -10.57, y + 0.022, -1.2, i === 2 ? 0.4 : i === 3 ? 0.55 : 0.78, 0.3, 40 + i);
  }
  l.turned({ c: 0x8a9a92, rough: 0.3 }, [[0, 0], [0.05, 0.01], [0.07, 0.08], [0.03, 0.15], [0.035, 0.18]], -9.95, G + 0.85, -1.18, 18).ball(BRASS, 0.05, -9.95, G + 1.29, -1.18, [1, 1, 1], 14);
  await breathe();
  // floor lamp, parcels, wrapping paper, a wooden train that ran out of rails
  l.turned(BRASS, [[0, 0], [0.14, 0.005], [0.14, 0.018], [0.02, 0.03], [0.011, 0.05], [0.011, 1.5]], -13.55, G, 3.3, 20).turned({ c: 0xf0d2a0, rough: 0.8, glow: 1.15, kind: 'cloth' }, [[0.21, 1.42], [0.13, 1.74]], -13.55, G, 3.3, 28).ball({ c: 0xffd8a0, glow: 4 }, 0.035, -13.55, G + 1.56, 3.3);
  for (const [x, z, w, y, d, c, r, t] of [[-10.95, 3.35, 0.34, 0.2, 0.26, 0x8c2c24, 0xd8c48c, 0.2], [-10.1, 2.4, 0.28, 0.28, 0.28, 0x2f5a50, 0xcfc6b0, -0.3], [-10.7, 2.66, 0.24, 0.1, 0.34, 0xc8b48c, 0xa32018, 0.7], [-10.05, 2.72, 0.2, 0.14, 0.2, 0x34568a, 0xe9e2d0, 0.1]] as const) l.group(x, G, z, t, () => {
    l.box({ c, rough: 0.5 }, w, y, d, 0, y / 2, 0, undefined, 0.004).box({ c: r, rough: 0.35 }, w + 0.003, y + 0.003, 0.025, 0, y / 2, 0).box({ c: r, rough: 0.35 }, 0.025, y + 0.003, d + 0.003, 0, y / 2, 0);
    for (const s of [-1, 1]) l.add(new THREE.TorusGeometry(0.035, 0.008, 5, 12).scale(1, 0.7, 1), { c: r, rough: 0.35 }, s * 0.035, y + 0.02, 0, [0.4, 0, s * 0.3]);
  });
  await breathe();
  for (let i = 0; i < 7; i++) {
    const [x, z] = [-11.2 + q() * 0.8, 2.35 + q() * 0.7], s = 0.05 + q() * 0.05;
    l.add(new THREE.IcosahedronGeometry(s, 1), { c: [0x8c2c24, 0xc8b48c, 0x2f5a50][i % 3]!, rough: 0.6 }, x, G + s * 0.7, z, [q() * 3, q() * 3, 0]);
  }
  for (let i = 0; i < 4; i++) l.group(-11.62 - i * 0.13, G + 0.012, 0.72 + i * 0.05, -0.35, () => { l.box({ c: [0xa32018, 0x34568a, 0xd0a03c, 0x2f6a62][i]!, rough: 0.5, kind: 'wood' }, 0.1, 0.05, 0.052, 0, 0.045, 0, undefined, 0.006); for (const a of [-0.032, 0.032]) for (const b of [-0.028, 0.028]) l.add(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 12).rotateX(Math.PI / 2), WALNUT, a, 0.014, b); if (!i) l.turned({ c: 0x1c1a18, rough: 0.5 }, [[0.01, 0], [0.014, 0.035]], 0.03, 0.07, 0, 10); });
  await breathe();
  // pictures over the sofa, streamers, a balloon that came down, curtains
  l.group(0, 0, IN.south, Math.PI, () => {
    for (const [x, y, w, hh, c, t] of [[12.75, 1.66, 0.5, 0.36, 0x6a7a72, 0.012], [12.1, 1.72, 0.26, 0.34, 0xa88a5a, -0.02], [11.7, 1.6, 0.3, 0.24, 0x7a5a4a, 0.03]] as const) { frame(l, x, G + y, 0, w, hh, c === 0xa88a5a ? BRASS : WALNUT, t, { c, rough: 0.9, kind: 'cloth' }); hung.living.push([-x, G + y, IN.south - 0.0075, w, hh, -t]); }
  });
  for (let i = 0; i < 5; i++) streamer(l, [-13.9 + i * 0.5, CEIL - 0.02, -1.2 + i * 0.3], [-10 - i * 0.35, CEIL - 0.02, 3.5 - i * 0.5], 0.2 + (i % 3) * 0.08, i);
  for (const [x, y, z, c] of [[-13.75, 0.14, 0.05 + 2.75, 0xd0a03c], [-11.2, 0.13, -0.95, 0xb03024], [-13.7, 2.35, -0.3, 0x34568a], [-13.55, 2.3, -0.55, 0xd0a03c], [-13.85, 2.2, -0.6, 0xb03024]] as const) l.ball({ c, rough: 0.18 }, 0.135, x, G + y, z, [1, 1.16, 1], 20).tube(PAPER, [[x, G + y - 0.15, z], [x + 0.03, G + Math.max(0.02, y - 0.4), z], [x, G + Math.max(0.01, y - 0.7), z + 0.05]], 0.0012, 10, 3);
  await breathe();
  drape(l, IN.front - 0.08, G + 0.12, G + 2.38, 0.02, 0.48, 0x8a4a34, 1);
  drape(l, IN.front - 0.08, G + 0.12, G + 2.38, 2.42, 2.9, 0x8a4a34, 4);
  l.bar(BRASS, [IN.front - 0.08, G + 2.4, -0.08], [IN.front - 0.08, G + 2.4, 3], 0.011).ball(BRASS, 0.024, IN.front - 0.08, G + 2.4, -0.1).ball(BRASS, 0.024, IN.front - 0.08, G + 2.4, 3.02);
  for (let i = 0; i < 6; i++) l.turned({ c: 0x8a5a34, rough: 0.9 }, [[0.035, 0], [0.045, 0.07]], IN.front + 0.05, G + 0.78, 0.65 + i * 0.32, 12).ball({ c: 0x2f4a2c, rough: 1 }, 0.06, IN.front + 0.05, G + 0.89, 0.65 + i * 0.32, [0.8, 1, 1], 7);
  await breathe();
  // side table with a cup and somebody's glasses, basket of wool, guitar, blanket over the chair, more pictures, a garland
  l.turned(OAK, [[0.13, 0], [0.12, 0.02], [0.02, 0.05], [0.018, 0.46], [0.2, 0.48], [0.2, 0.5], [0, 0.5]], -10.35, G, 0.62, 24);
  cup(l, -10.4, G + 0.5, 0.58, 0x2f5a50, 1);
  stack(l, -10.27, G + 0.5, 0.7, 2, 63);
  l.turned({ c: 0xa07a48, rough: 1, kind: 'knit' }, [[0.13, 0], [0.19, 0.1], [0.18, 0.24], [0.165, 0.24], [0.15, 0.05]], -13.72, G, 2.72, 22);
  for (const [x, y, z, c] of [[-13.76, 0.2, 2.7, 0xb03024], [-13.64, 0.21, 2.78, 0xd8cdb4], [-13.7, 0.28, 2.66, 0x3e5a68]] as const) l.ball({ c, rough: 1, kind: 'knit' }, 0.075, x, G + y, z, [1, 1, 1], 14);
  l.group(-11.2, G, 3.62, [0.2, Math.PI, 0.06], () => {
    for (const [y, r] of [[0.2, 0.17], [0.44, 0.13]] as const) l.add(new THREE.CylinderGeometry(r, r, 0.09, 30).rotateX(Math.PI / 2), { c: 0xa8683a, rough: 0.25, kind: 'wood' }, 0, y, 0);
    l.box({ c: 0xa8683a, rough: 0.25, kind: 'wood' }, 0.2, 0.2, 0.088, 0, 0.33, 0).add(new THREE.CircleGeometry(0.045, 20), { c: 0x120c08 }, 0, 0.36, 0.0455).box(WALNUT, 0.05, 0.5, 0.025, 0, 0.78, 0.045).box(WALNUT, 0.075, 0.15, 0.02, 0, 1.08, 0.035);
    for (let i = 0; i < 5; i++) l.bar(STEEL, [-0.016 + i * 0.008, 0.18, 0.052], [-0.016 + i * 0.008, 1.05, 0.06], 0.0007, 0.0007, 3);
  });
  l.group(0, 0, IN.south, Math.PI, () => {
    for (const [x, y, w, hh, c, t] of [[13.25, 1.45, 0.22, 0.28, 0x9a4a30, -0.02], [13.3, 1.85, 0.26, 0.2, 0x3e5a68, 0.02], [11.35, 1.95, 0.22, 0.28, 0x8a7a55, -0.01], [12.42, 2.08, 0.3, 0.2, 0x5a4a5a, 0.01]] as const) { frame(l, x, G + y, 0, w, hh, x > 13 ? OAK : WALNUT, t, { c, rough: 0.9, kind: 'cloth' }); hung.living.push([-x, G + y, IN.south - 0.0075, w, hh, -t]); }
  });
  for (let i = 0; i < 60; i++) { const u = i / 59; l.add(new THREE.ConeGeometry(0.03, 0.13, 4), { c: i % 3 ? 0x1f3a24 : 0x2c4a2c, rough: 1 }, -13.5 + u * 2.7, G + 2.33 - 0.12 * Math.abs(Math.sin(u * Math.PI * 2)), IN.south - 0.04, [q() * 6, q() * 6, q() * 6]); if (i % 4 === 0) glow.add([-13.5 + u * 2.7, G + 2.33 - 0.12 * Math.abs(Math.sin(u * Math.PI * 2)), IN.south - 0.08], 0.1, [1, 0.58, 0.24], 0.8); }
  l.sheet({ c: 0xc09a3a, rough: 1, kind: 'knit' }, 20, 26, (u, v) => { const a = v * 2 - 1; return [-10.27 - a * 0.1 - (Math.abs(a) < 0.25 ? 0 : Math.sign(a) * 0.05), G + 1.0 - Math.max(0, Math.abs(a) - 0.12) * 0.55 + 0.006 * Math.sin(u * 20), 1.08 + u * 0.42 + 0.012 * Math.sin(v * 9)]; });
  await put(l, 'living', 'living things');

  // a knitted blanket over the laps of the two on the sofa: up over the knees, then down in front
  const b = new Maker();
  const lap = (u: number, v: number): V3 => {
    const x = (u - 0.5) * 1.02, knees = Math.exp(-(((x + 0.24) / 0.1) ** 2)) + Math.exp(-(((x + 0.04) / 0.1) ** 2)) + 0.75 * Math.exp(-(((x - 0.29) / 0.08) ** 2)) + 0.75 * Math.exp(-(((x - 0.43) / 0.07) ** 2));
    const deep = x < 0.13 ? 0.5 : 0.36, w = v * 0.86, over = Math.max(0, w - deep);
    const y = 0.105 + 0.075 * Math.min(1, knees) * Math.min(1, w / 0.16) - over * 0.96;
    return [x, y + 0.006 * Math.sin(u * 31 + v * 6), 0.08 - Math.min(w, deep) - 0.03 * Math.min(1, over * 9) - 0.022 * Math.sin(u * 26) * Math.min(1, over * 5)];
  };
  b.sheet({ c: 0x8f7d5c, rough: 1, kind: 'knit' }, 70, 44, lap);
  await breathe();
  for (const o of [0.08, 0.86, 0.94]) b.sheet({ c: 0x8c3a2c, rough: 1, kind: 'knit' }, 70, 1, (u, v) => { const [x, y, z] = lap(u, o + (v - 0.5) * 0.035); return [x, y + 0.003, z - 0.004]; });
  const blanket = await b.build(skins.living, 'blanket');
  blanket.position.set(-12.24, G + 0.545, 3.13);
  group.add(blanket);
  await breathe();

  const c = new Maker();
  const fur: Paint = { c: 0xb06a30, rough: 1, kind: 'cloth' };
  // curled up: a haunch, a back, shoulders, and the head laid down on the paws
  clay(c, fur, [[0, 0.055, -0.01, 0.062], [-0.085, 0.058, -0.005, 0.064], [-0.045, 0.06, -0.07, 0.056], [0.045, 0.058, -0.07, 0.054], [0.095, 0.05, -0.015, 0.05], [-0.06, 0.035, 0.05, 0.04]], 0.012, 32);
  c.tube(fur, [[0.1, 0.03, 0.03], [0.09, 0.02, 0.1], [0.03, 0.017, 0.115]], 0.017, 12, 8).ball({ c: 0xe6d8c0, rough: 1, kind: 'cloth' }, 0.02, 0.025, 0.018, 0.115, [1.2, 0.8, 1], 9);
  await breathe();
  c.group(0.055, 0.062, 0.078, [0.18, 0.35, 0.3], () => {
    clay(c, fur, [[0, 0, 0, 0.04], [0, -0.012, 0.032, 0.02]], 0.007, 22);
    for (const s of [-1, 1]) c.add(new THREE.ConeGeometry(0.02, 0.036, 4), fur, s * 0.026, 0.046, -0.008, [-0.15, 0.4 * s, -s * 0.25]).add(new THREE.TorusGeometry(0.01, 0.0012, 3, 8, 2.6), { c: 0x2a160c }, s * 0.018, 0.004, 0.043, [0.3, s * 0.5, Math.PI + 0.25]);
    c.ball({ c: 0xb8705a, rough: 0.5 }, 0.005, 0, -0.004, 0.058, [1.2, 0.8, 0.7], 6).ball({ c: 0xe6d8c0, rough: 1, kind: 'cloth' }, 0.017, 0, -0.018, 0.045, [1.2, 0.8, 0.9], 9);
  });
  await breathe();
  c.tube(fur, [[-0.13, 0.04, -0.02], [-0.135, 0.028, 0.07], [-0.08, 0.022, 0.125], [0, 0.02, 0.145]], 0.016, 20, 8);
  for (let i = 0; i < 6; i++) c.add(new THREE.TorusGeometry(0.096 - Math.abs(i - 2.5) * 0.013, 0.0055, 4, 14, 1.4), { c: 0x7a3f18, rough: 1, kind: 'cloth' }, -0.09 + i * 0.03, 0.048, -0.01, [0, Math.PI / 2 + 0.2, 0.8]);
  const cat = await c.build(skins.living, 'cat');
  cat.position.copy(CAT);
  cat.rotation.y = -2.84;
  group.add(cat);
  await breathe();

  // the tree, a little crooked, with everything anybody ever made for it
  const fir = await spruce(breathe, 9);
  const needles = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85 });
  const tip = noise(positionWorld.xy.mul(2.1)).g;
  needles.emissiveNode = vec3(0.05, 0.026, 0.008).mul(space.fairy).mul(tip);
  needles.colorNode = mix(vec3(0.012, 0.036, 0.02), vec3(0.03, 0.075, 0.036), tip);
  const tree = new THREE.Mesh(fir, space.indoors(needles, set.living));
  tree.name = 'tree';
  tree.scale.setScalar(0.186);
  tree.position.copy(TREE);
  tree.rotation.set(0.015, 0.6, -0.02);
  tree.castShadow = tree.receiveShadow = true;
  group.add(tree);
  // a second round of twigs, turned, so that no light shines through it
  const more = new THREE.Mesh(fir, tree.material);
  more.name = 'tree, inner twigs';
  more.scale.set(0.165, 0.182, 0.165);
  more.position.copy(TREE);
  more.rotation.y = 0.6 + 2.1;
  more.castShadow = more.receiveShadow = true;
  group.add(more);
  const d = new Maker();
  const high = 11 * 0.186;
  for (let i = 0; i < 74; i++) {
    const v = 0.1 + 0.84 * (i / 74), a = i * 2.4, r = (1 - v) * 0.52 + 0.03;
    const p: V3 = [TREE.x + Math.cos(a) * r, G + v * high, TREE.z + Math.sin(a) * r];
    if (p[0] > IN.front - 0.05 || p[2] > IN.south - 0.05) continue;
    if (i % 4 === 0) d.box({ c: 0xc09a5a, rough: 0.8 }, 0.05, 0.05, 0.004, ...p, [0.1, a, 0.7]).bar(PAPER, p, [p[0], p[1] + 0.05, p[2]], 0.0008, 0.0008, 3);
    else d.ball({ c: [0xa32018, 0xc79a3e, 0x2f5a6a, 0xcfcabc][i % 4]!, rough: 0.12, metal: 0.3 }, 0.026 + (i % 3) * 0.006, ...p, [1, 1, 1], 14).bar(BRASS, [p[0], p[1] + 0.02, p[2]], [p[0], p[1] + 0.045, p[2]], 0.003, 0.003, 5);
  }
  for (let i = 0; i < 5; i++) d.box({ c: 0xffd58a, rough: 0.4, glow: 0.5 }, 0.026, 0.17, 0.018, TREE.x - 0.02, G + high + 0.05, TREE.z, [0, 0.8, (i * Math.PI) / 5]);
  d.turned({ c: 0x5a4030, rough: 0.8, kind: 'wood' }, [[0, 0], [0.16, 0], [0.18, 0.2], [0.16, 0.2]], TREE.x, G, TREE.z, 20);
  await put(d, 'living', 'tree things');
  for (let i = 0; i < 90; i++) {
    const v = 0.1 + 0.86 * (i / 90), a = i * 0.9, r = (1 - v) * 0.56 + 0.02;
    glow.add([TREE.x + Math.cos(a) * r, G + v * high, TREE.z + Math.sin(a) * r], 0.11, ([[1, 0.6, 0.25], [1, 0.35, 0.14], [1, 0.72, 0.4], [0.5, 0.8, 0.45]] as const)[i % 4]!, 1);
  }

  // the family, painted by one of them
  const map = scope.own(await familyPictures());
  let nth = 0;
  for (const room of ['living', 'hall'] as const) {
    const pos: number[] = [], nor: number[] = [], st: number[] = [];
    for (const [x, y, z, w, hh, tilt] of hung[room]) {
      const at = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, Math.PI, -tilt, 'ZYX')).setPosition(x, y, z);
      const n = nth++ % FAMILY_PICTURES, shape = w / hh;
      // painted square; a frame shows the middle of it
      const [cu, cv] = shape > 1 ? [0.49, 0.49 / shape] : [0.49 * shape, 0.49];
      for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) {
        const v = new THREE.Vector3((a * w) / 2, (c * hh) / 2, 0).applyMatrix4(at);
        pos.push(v.x, v.y, v.z);
        nor.push(0, 0, -1);
        st.push(((n % 4) + 0.5 + a * cu) / 4, 1 - (Math.floor(n / 4) + 0.5 - c * cv) / 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(st, 2));
    const art = new THREE.MeshStandardNodeMaterial({ roughness: 0.75 });
    art.colorNode = texture(map, uv()).rgb.mul(0.85);
    const mesh = new THREE.Mesh(g, space.indoors(art, set[room]));
    mesh.name = 'family pictures';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  await breathe();

  // the light of the television
  const tv = new THREE.MeshBasicNodeMaterial();
  tv.fog = false;
  tv.colorNode = Fn(() => {
    const st = uv();
    const at = space.time.mul(0.03);
    const soft = noise(st.mul(vec2(0.16, 0.1)).add(vec2(at, at.mul(0.4))));
    const burst = exp(length(st.sub(vec2(sin(at.mul(9)).mul(0.25).add(0.5), 0.62)).mul(vec2(1.7, 1))).mul(-4.6));
    const pic = mix(vec3(0.05, 0.1, 0.24), vec3(0.3, 0.42, 0.62), smoothstep(0.35, 0.75, soft.r)).add(vec3(1, 0.62, 0.3).mul(burst).mul(soft.g.add(0.4)));
    return vec4(pic.mul(space.telly.mul(1.3)), 1);
  })();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.56), tv);
  screen.position.set(-13.43, G + 0.85, -1.141);
  group.add(screen);

  // ================================================================ kitchen
  const k = new Maker();
  const steams: THREE.Mesh[] = [];
  const { x: X, z: Z, y: Y } = TABLE;
  k.box(OAK, TABLE.w, 0.035, TABLE.d, X, Y - 0.018, Z, undefined, 0.01).box(OAK, TABLE.w - 0.2, 0.08, TABLE.d - 0.16, X, Y - 0.075, Z);
  for (const a of [-1, 1]) for (const e of [-1, 1]) k.turned(OAK, [[0.022, 0], [0.03, 0.1], [0.024, 0.3], [0.04, 0.6], [0.04, 0.72]], X + a * 0.78, G, Z + e * 0.38, 12);
  // cloth pulled to one side
  k.sheet({ c: 0xd8cdb4, rough: 1, kind: 'cloth' }, 40, 24, (u, v) => {
    const px = X - 0.7 + u * 1.5, pz = Z - 0.62 + v * 1.18, over = Math.max(0, Math.abs(pz - Z) - TABLE.d / 2);
    return [px, Y + 0.005 - over * 0.95 + 0.0015 * Math.sin(u * 13) * Math.sin(v * 9), pz - Math.sign(pz - Z) * over * 0.9 + (over > 0 ? Math.sign(pz - Z) * 0.02 * (1 + Math.sin(u * 34)) : 0)];
  });
  for (const s of [0.18, 0.82]) k.box({ c: 0xa33528, rough: 1, kind: 'cloth' }, 1.5, 0.0015, 0.018, X + 0.05, Y + 0.0072, Z - 0.42 + s * 0.84);
  const top = Y + 0.007;
  // the cake, one piece gone
  k.turned(CHINA, [[0.07, 0], [0.02, 0.02], [0.02, 0.07], [0.15, 0.085], [0.155, 0.092], [0, 0.09]], X, top, Z, 28);
  const slice = 0.62, cake = top + 0.092;
  for (const [r0, y0, y1, c0] of [[0.122, 0, 0.034, 0x8a5a34], [0.125, 0.034, 0.042, 0xe8dcc4], [0.122, 0.042, 0.076, 0x8a5a34]] as const) {
    k.add(new THREE.CylinderGeometry(r0, r0, y1 - y0, 40, 1, true, 2.36, Math.PI * 2 - slice), { c: 0xe8dcc4, rough: 0.6 }, X, cake + (y0 + y1) / 2, Z);
    for (const a of [2.36, 2.36 - slice]) k.group(X, cake + (y0 + y1) / 2, Z, a, () => k.box({ c: c0, rough: 1, kind: 'cloth' }, 0.001, y1 - y0, r0, 0, 0, r0 / 2));
  }
  k.add(new THREE.CylinderGeometry(0.128, 0.128, 0.008, 40, 1, false, 2.36, Math.PI * 2 - slice), { c: 0xeee4d0, rough: 0.5 }, X, cake + 0.08, Z);
  for (let i = 0; i < 13; i++) { const a = 2.36 + (i + 0.6) * ((Math.PI * 2 - slice) / 13.4); k.ball({ c: 0xf2e9d8, rough: 0.5 }, 0.013, X + Math.sin(a) * 0.112, cake + 0.092, Z + Math.cos(a) * 0.112, [1, 0.8, 1], 9).ball({ c: 0x8c1c18, rough: 0.2 }, 0.0075, X + Math.sin(a) * 0.112, cake + 0.105, Z + Math.cos(a) * 0.112, [1, 1, 1], 8); }
  for (let i = 0; i < 5; i++) { const a = 2.7 + i * 1.05; k.bar({ c: [0xb03024, 0xe9e2d0, 0x34568a][i % 3]!, rough: 0.5 }, [X + Math.sin(a) * 0.06, cake + 0.08, Z + Math.cos(a) * 0.06], [X + Math.sin(a) * 0.062, cake + 0.12 + (i % 2) * 0.014, Z + Math.cos(a) * 0.062], 0.003, 0.003, 6); }
  k.box(STEEL, 0.03, 0.0015, 0.2, X + 0.22, top + 0.004, Z - 0.05, [0, 0.5, 0]).box(WALNUT, 0.022, 0.014, 0.1, X + 0.29, top + 0.008, Z + 0.09, [0, 0.5, 0], 0.005);
  await breathe();
  // the missing piece, half eaten, on somebody's plate
  plate(k, X + 0.46, top, Z - 0.27, 0.1, 31);
  k.group(X + 0.45, top + 0.012, Z - 0.28, 0.5, () => k.add(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 6, 1, false, 0, slice).translate(0, 0.025, 0), { c: 0x9a6a40, rough: 1, kind: 'cloth' }));
  await breathe();
  for (const [a, e, s] of [[-0.55, -0.26, 32], [-0.6, 0.24, 33], [-0.02, 0.32, 34], [0.55, 0.27, 35]] as const) plate(k, X + a, top, Z + e, 0.1, s);
  plate(k, X - 0.6, top + 0.014, Z + 0.24, 0.1, 36);
  for (const [a, e, f, s] of [[-0.38, -0.33, 0.4, 1], [-0.76, -0.05, 0, 1], [-0.32, 0.3, 0.15, 1], [0.2, 0.36, 0.7, 1], [0.76, 0.05, 0, 1], [0.28, -0.32, 0.3, 0], [-0.2, -0.2, 0, 0]] as const) glass(k, X + a, top, Z + e, f, s === 1, s ? 0xc79a3e : 0x9a3a2c);
  bottle(k, X - 0.28, top, Z + 0.1, 0x1d3a26);
  bottle(k, X - 0.4, top, Z + 0.03, 0x3a2414);
  candle(k, X + 0.22, top, Z + 0.17, 0.14);
  candle(k, X - 0.16, top, Z - 0.05, 0.07);
  hat(k, X + 0.68, top, Z - 0.12, 0, [0, 0, 1.36]);
  hat(k, X - 0.7, top, Z + 0.38, 1);
  hat(k, X + 0.1, top, Z - 0.36, 3, [1.35, 0.4, 0]);
  await breathe();
  for (let i = 0; i < 5; i++) { const [a, e] = [X - 0.5 + q() * 1.1, Z - 0.3 + q() * 0.6]; k.sheet({ c: i % 2 ? 0xa33528 : 0xe9e2d0, rough: 1, kind: 'cloth' }, 8, 8, (u, v) => [a + (u - 0.5) * 0.15 + 0.012 * Math.sin(v * 9 + i), top + 0.006 + 0.022 * Math.abs(Math.sin(u * 6 + i) * Math.sin(v * 5 + i)), e + (v - 0.5) * 0.15]); }
  for (let i = 0; i < 7; i++) k.ball({ c: 0xc8661c, rough: 0.55 }, 0.032, X + 0.02 + (i % 3) * 0.055 - (i > 2 ? 0.02 : 0), top + 0.035 + (i > 4 ? 0.045 : 0), Z - 0.16 - Math.floor(i / 3) * 0.03 + 0.4, [1, 0.88, 1], 12);
  for (let i = 0; i < 6; i++) k.box({ c: 0xc8661c, rough: 0.7 }, 0.03, 0.003, 0.02, X + 0.58 + q() * 0.08, top + 0.004, Z + 0.14 + q() * 0.08, [0.4, q() * 3, 0.2]);
  confetti(k, 90, X, top + 0.002, Z, 1.5, 0.8, 6);
  confetti(k, 80, X, G + 0.002, Z - 0.6, 3.4, 2.6, 7);
  streamer(k, [X - 0.6, top + 0.03, Z - 0.35], [X + 0.72, top + 0.02, Z + 0.3], 0, 0, 0.016);
  streamer(k, [X + 0.1, top + 0.02, Z + 0.42], [X + 0.86, G + 0.35, Z + 0.52], 0.1, 3, 0.02);
  cup(k, CUP.x, top, CUP.z, 0x9a4a30, 0.6);
  await breathe();
  // chairs left as people got up
  chair(k, X - 0.5, G, Z - 0.72, 0.25, WALNUT);
  chair(k, X + 0.42, G, Z + 0.72, Math.PI + 0.2, WALNUT);
  chair(k, X - 0.42, G, Z + 0.75, Math.PI - 0.35, WALNUT);
  cushion(k, X - 0.43, G + 0.515, Z + 0.76, 0.4, 0xb8683c, [-Math.PI / 2, 0, 0.35]);
  chair(k, X - 1.2, G, Z + 0.1, Math.PI / 2 + 0.3, WALNUT);
  k.sheet({ c: 0x3e5a68, rough: 1, kind: 'knit' }, 16, 24, (u, v) => { const a = v * 2 - 1; return [X + 0.42 + (u - 0.5) * 0.36, G + 0.95 - Math.abs(a) * 0.4 + 0.01 * Math.sin(u * 20), Z + 0.96 + a * 0.05 + 0.012 * Math.sin(u * 14 + v * 4)]; });
  await breathe();
  // lamp over the table
  k.bar({ c: 0x1c1712 }, [X, CEIL, Z - 0.18], [X, G + 1.98, Z - 0.18], 0.004).turned({ c: 0x2f5a50, rough: 0.35 }, [[0.03, 0.2], [0.06, 0.18], [0.19, 0.05], [0.2, 0.03]], X, G + 1.78, Z - 0.18, 28).turned({ c: 0xf4dcb0, rough: 0.6, glow: 1.2 }, [[0.05, 0.17], [0.185, 0.045]], X, G + 1.775, Z - 0.18, 28).ball({ c: 0xffd8a0, glow: 6 }, 0.036, X, G + 1.86, Z - 0.18);
  await put(k, 'kitchen', 'the table');

  const w = new Maker();
  const cream: Paint = { c: 0xb9b49c, rough: 0.5 }, stone: Paint = { c: 0x3f3c3a, rough: 0.35 };
  const S = IN.south;
  w.span(cream, [-17.75, G + 0.1, S - 0.58], [-15.0, G + 0.88, S], 0.004).span({ c: 0x1c1a18 }, [-17.75, G, S - 0.52], [-15.0, G + 0.1, S]).span(stone, [-17.78, G + 0.88, S - 0.62], [-14.98, G + 0.92, S], 0.006);
  for (let i = 0; i < 5; i++) { const x = -17.47 + i * 0.55; if (i !== 3) w.box({ c: 0xc2bda6, rough: 0.5 }, 0.5, 0.56, 0.016, x, G + 0.4, S - 0.588, undefined, 0.006).box({ c: 0xc2bda6, rough: 0.5 }, 0.5, 0.14, 0.016, x, G + 0.78, S - 0.588, undefined, 0.006).ball(BRASS, 0.013, x, G + 0.78, S - 0.605).ball(BRASS, 0.013, x + 0.2, G + 0.5, S - 0.605); }
  await breathe();
  // oven with a window, pots on top
  w.box(STEEL, 0.54, 0.76, 0.02, -15.82, G + 0.49, S - 0.59, undefined, 0.006).box({ c: 0x0d0c0c, rough: 0.08 }, 0.42, 0.3, 0.006, -15.82, G + 0.42, S - 0.603).bar(STEEL, [-16.04, G + 0.66, S - 0.64], [-15.6, G + 0.66, S - 0.64], 0.009);
  for (let i = 0; i < 4; i++) w.add(new THREE.CylinderGeometry(0.017, 0.02, 0.02, 14).rotateX(Math.PI / 2), { c: 0x1a1818, rough: 0.4 }, -16.0 + i * 0.12, G + 0.8, S - 0.61);
  w.turned({ c: 0x9a2c20, rough: 0.25 }, [[0, 0], [0.12, 0], [0.125, 0.12], [0.13, 0.125], [0.125, 0.13], [0.1, 0.15], [0.02, 0.165], [0.018, 0.18], [0, 0.185]], -15.95, G + 0.925, S - 0.3, 26).turned(STEEL, [[0, 0], [0.09, 0], [0.095, 0.08], [0.09, 0.08], [0.086, 0.01], [0, 0.01]], -15.66, G + 0.925, S - 0.24, 24).bar({ c: 0x181412 }, [-15.6, G + 0.99, S - 0.3], [-15.45, G + 1.0, S - 0.47], 0.01);
  await breathe();
  // sink full of dishes, tap, kettle, jars, a tea towel, a cake tin, bread
  w.box({ c: 0x8d9092, rough: 0.25, metal: 0.8 }, 0.5, 0.012, 0.4, -16.75, G + 0.922, S - 0.3, undefined, 0.004).tube(STEEL, [[-16.75, G + 0.92, S - 0.08], [-16.75, G + 1.16, S - 0.08], [-16.75, G + 1.22, S - 0.17], [-16.75, G + 1.14, S - 0.24]], 0.012, 16, 8);
  for (let i = 0; i < 7; i++) plate(w, -16.72 + (q() - 0.5) * 0.05, G + 0.93 + i * 0.012, S - 0.3, 0.115);
  for (const [a, e] of [[-0.18, -0.12], [-0.19, 0.0], [0.16, -0.1], [0.19, 0.03]] as const) glass(w, -16.72 + a, G + 0.93, S - 0.3 + e, 0, a < 0);
  w.turned(STEEL, [[0, 0], [0.085, 0], [0.09, 0.05], [0.06, 0.13], [0.025, 0.145], [0.012, 0.165], [0, 0.17]], -17.25, G + 0.92, S - 0.28, 24).tube({ c: 0x181412 }, [[-17.33, G + 1.03, S - 0.28], [-17.3, G + 1.15, S - 0.28], [-17.2, G + 1.15, S - 0.28], [-17.17, G + 1.03, S - 0.28]], 0.008, 14).bar(STEEL, [-17.17, G + 0.98, S - 0.28], [-17.08, G + 1.05, S - 0.28], 0.013, 0.008);
  for (let i = 0; i < 4; i++) w.turned({ c: [0xc9a56a, 0x8a5a34, 0xd8cdb4, 0x5a3a24][i]!, rough: 0.2 }, [[0, 0], [0.04, 0], [0.04, 0.1], [0.036, 0.11]], -15.4 + i * 0.1, G + 0.92, S - 0.12, 16).turned(WALNUT, [[0.041, 0.108], [0.041, 0.125], [0, 0.127]], -15.4 + i * 0.1, G + 0.92, S - 0.12, 16);
  await breathe();
  clay(w, { c: 0xa9743c, rough: 0.9 }, [[-15.25, G + 0.98, S - 0.4, 0.05], [-15.33, G + 0.975, S - 0.4, 0.045], [-15.17, G + 0.975, S - 0.4, 0.045]], 0.02, 20);
  w.sheet({ c: 0xd0a03c, rough: 1, kind: 'cloth' }, 14, 14, (u, v) => [-15.95 + u * 0.26, G + 0.66 - v * 0.42, S - 0.655 - 0.008 * Math.sin(u * 13) - 0.006]);
  await breathe();
  // shelves with cups; window with a blind over the sink
  for (const y of [1.42, 1.78]) {
    w.span(OAK, [-15.95, G + y, S - 0.2], [-14.98, G + y + 0.025, S]);
    for (let i = 0; i < 8; i++) if (y < 1.6) cup(w, -15.88 + i * 0.115, G + y + 0.025, S - 0.1, [0xd8cdb4, 0x3e5a68, 0x9a4a30, 0xe6dfd0][i % 4]!, i * 1.3, 0xd8cdb4);
      else plate(w, -15.75 + (i % 3) * 0.25, G + y + 0.025 + Math.floor(i / 3) * 0.013, S - 0.11, 0.09);
  }
  w.span({ c: 0x0c1220, rough: 0.06 }, [-17.3, G + 1.25, S - 0.01], [-16.2, G + 2.1, S]);
  for (const x of [-17.32, -16.75, -16.18]) w.box({ c: 0xcfc8ba, rough: 0.5 }, 0.05, 0.92, 0.04, x, G + 1.67, S - 0.015);
  for (const y of [1.23, 1.68, 2.12]) w.box({ c: 0xcfc8ba, rough: 0.5 }, 1.2, 0.05, 0.05, -16.75, G + y, S - 0.02);
  w.sheet({ c: 0xb8683c, rough: 1, kind: 'cloth' }, 50, 6, (u, v) => [-17.4 + u * 1.3, G + 1.88 + v * 0.3, S - 0.06 - 0.02 * Math.sin(u * 60)]);
  // refrigerator: drawings held by magnets
  w.box({ c: 0xcac6b8, rough: 0.35 }, 0.62, 1.72, 0.62, -14.56, G + 0.87, S - 0.32, undefined, 0.035).box({ c: 0x3a3834 }, 0.6, 0.008, 0.01, -14.56, G + 1.2, S - 0.632).bar(STEEL, [-14.32, G + 1.28, S - 0.655], [-14.32, G + 1.55, S - 0.655], 0.009).bar(STEEL, [-14.32, G + 0.85, S - 0.655], [-14.32, G + 1.12, S - 0.655], 0.009);
  for (const [x, y, t, c] of [[-14.72, 1.42, 0.06, 0x34568a], [-14.52, 1.46, -0.05, 0xb03024], [-14.7, 1.0, -0.08, 0x2f6a62], [-14.5, 0.98, 0.04, 0xd0a03c]] as const) {
    w.box(PAPER, 0.17, 0.21, 0.001, x, G + y, S - 0.633, [0, 0, t]).ball({ c }, 0.014, x, G + y + 0.09, S - 0.638, [1, 1, 0.5], 8);
    // a house, a sun, people made of lines
    w.box({ c }, 0.06, 0.045, 0.0006, x - 0.02, G + y - 0.03, S - 0.6345, [0, 0, t]).add(new THREE.CircleGeometry(0.018, 12).rotateY(Math.PI), { c: 0xd8a024 }, x + 0.045, G + y + 0.045, S - 0.6345).add(new THREE.CircleGeometry(0.045, 3).rotateZ(Math.PI / 2).rotateY(Math.PI), { c: 0xa33528 }, x - 0.02, G + y + 0.012, S - 0.6345);
    for (let i = 0; i < 3; i++) w.bar({ c: 0x222222 }, [x + 0.03 + i * 0.018, G + y - 0.05, S - 0.635], [x + 0.03 + i * 0.018, G + y - 0.02 - i * 0.004, S - 0.635], 0.0014, 0.0014, 3).ball({ c: 0x222222 }, 0.006, x + 0.03 + i * 0.018, G + y - 0.014 - i * 0.004, S - 0.635, [1, 1, 0.2], 6);
  }
  // dresser on the back wall, with the good plates, and the clock: twenty past twelve
  const B = IN.back;
  w.span(OAK, [B, G, 0.55], [B + 0.42, G + 0.86, 1.85], 0.008).span(OAK, [B, G + 0.86, 0.6], [B + 0.03, G + 1.95, 1.8]);
  for (const z of [0.6, 1.8]) w.span(OAK, [B, G + 0.86, z - 0.015], [B + 0.24, G + 1.97, z + 0.015]);
  await breathe();
  for (const y of [1.25, 1.6, 1.95]) { w.span(OAK, [B, G + y, 0.6], [B + 0.24, G + y + 0.022, 1.8]); if (y < 1.9) for (let i = 0; i < 5; i++) w.group(B + 0.06, G + y + 0.12, 0.76 + i * 0.22, [0, 0, -1.35], () => plate(w, 0, 0, 0, 0.095)); }
  for (const z of [0.88, 1.52]) w.box({ c: 0x966e46, rough: 0.5, kind: 'wood' }, 0.014, 0.44, 0.56, B + 0.425, G + 0.34, z, undefined, 0.006).box({ c: 0x966e46, rough: 0.5, kind: 'wood' }, 0.014, 0.18, 0.56, B + 0.425, G + 0.71, z, undefined, 0.006).ball(BRASS, 0.014, B + 0.44, G + 0.71, z).ball(BRASS, 0.014, B + 0.44, G + 0.45, z + (z < 1 ? 0.2 : -0.2));
  stack(w, B + 0.2, G + 0.86, 0.8, 4, 77);
  bottle(w, B + 0.16, G + 0.86, 1.62, 0x5a2a1c);
  w.turned({ c: 0x3e5a68, rough: 0.3 }, [[0, 0], [0.07, 0.01], [0.1, 0.06], [0.11, 0.09], [0.1, 0.09], [0, 0.03]], B + 0.22, G + 0.86, 1.25, 24);
  for (let i = 0; i < 5; i++) w.ball({ c: i % 2 ? 0xa33528 : 0x9aa040, rough: 0.35 }, 0.038, B + 0.22 + Math.cos(i * 1.3) * 0.045, G + 0.95, 1.25 + Math.sin(i * 1.3) * 0.045, [1, 0.92, 1], 14);
  w.group(B, G + 2.18, 1.2, Math.PI / 2, () => {
    w.add(new THREE.CylinderGeometry(0.15, 0.15, 0.035, 32).rotateX(Math.PI / 2), WALNUT, 0, 0, 0.018).add(new THREE.CircleGeometry(0.132, 32), { c: 0xe9e2d0, rough: 0.5 }, 0, 0, 0.0365);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; w.box({ c: 0x1c1712 }, 0.005, i % 3 ? 0.014 : 0.026, 0.001, Math.sin(a) * 0.112, Math.cos(a) * 0.112, 0.037, [0, 0, -a]); }
    for (const [turn, l1, t1] of [[(20 / 60) * Math.PI * 2, 0.1, 0.005], [(20 / 720) * Math.PI * 2, 0.066, 0.008]] as const) w.box({ c: 0x1c1712 }, t1, l1, 0.002, (Math.sin(turn) * l1) / 2, (Math.cos(turn) * l1) / 2, 0.039, [0, 0, -turn]);
    w.ball(BRASS, 0.007, 0, 0, 0.04);
  });
  await breathe();
  // the wall towards the hall: pans on hooks, a low cupboard with what did not fit on the table, aprons, a calendar of pictures
  w.group(0, 0, HALL + 0.056, 0, () => {
    w.box(OAK, 1.5, 0.04, 0.03, -15.55, G + 1.86, 0.015);
    for (const [x, r, c] of [[-16.12, 0.13, 0x9a5a34], [-15.82, 0.11, 0x9a5a34], [-15.56, 0.09, 0x2a2826], [-15.3, 0.12, 0x2a2826]] as const) w.add(new THREE.CylinderGeometry(r, r * 0.92, 0.05, 28).rotateX(Math.PI / 2), { c, rough: 0.3, metal: 0.7 }, x, G + 1.42, 0.05).bar({ c, rough: 0.3, metal: 0.7 }, [x, G + 1.42 + r, 0.05], [x, G + 1.84, 0.03], 0.009);
    w.sheet({ c: 0xa33528, rough: 1, kind: 'cloth' }, 18, 14, (u, v) => [-14.98 + (u - 0.5) * 0.36 * (0.5 + 0.5 * Math.min(1, v * 2.5)), G + 1.8 - v * 0.8, 0.05 + 0.025 * Math.sin(u * 15) * v]);
    w.span(cream, [-16.35, G, 0.01], [-14.95, G + 0.8, 0.42], 0.006).span(OAK, [-16.38, G + 0.8, 0], [-14.92, G + 0.835, 0.45], 0.008);
    for (let i = 0; i < 3; i++) w.box({ c: 0xc2bda6, rough: 0.5 }, 0.43, 0.68, 0.015, -16.1 + i * 0.46, G + 0.42, 0.425, undefined, 0.006).ball(BRASS, 0.013, -15.93 + i * 0.46, G + 0.55, 0.44);
    for (let i = 0; i < 5; i++) plate(w, -16.1, G + 0.835 + i * 0.012, 0.22, 0.12);
    for (let i = 0; i < 7; i++) glass(w, -15.85 + (i % 4) * 0.085, G + 0.835, 0.14 + Math.floor(i / 4) * 0.1, i % 3 ? 0 : 0.3);
    w.turned({ c: 0x8a9a92, rough: 0.3 }, [[0, 0], [0.08, 0.01], [0.14, 0.08], [0.15, 0.1], [0.13, 0.09], [0, 0.03]], -15.28, G + 0.835, 0.23, 26);
    for (let i = 0; i < 8; i++) w.ball({ c: 0xc8661c, rough: 0.55 }, 0.034, -15.28 + Math.cos(i * 1.1) * 0.06, G + 0.9 + (i > 5 ? 0.04 : 0), 0.23 + Math.sin(i * 1.1) * 0.06, [1, 0.88, 1], 12);
    frame(w, -14.55, G + 1.62, 0, 0.3, 0.42, OAK, 0.02, { c: 0x5f7a82, rough: 0.9, kind: 'cloth' });
  });
  await breathe();
  // the bare corner by the passage: a slate with chalk drawings, a basket of logs, a broom, a step stool, a string of paper stars
  w.group(B, G, -0.45, Math.PI / 2, () => {
    frame(w, 0, 1.42, 0, 0.72, 0.52, OAK, -0.012, { c: 0x23302a, rough: 0.95 });
    const chalk: Paint = { c: 0xd8d4c8, rough: 1 };
    w.add(new THREE.TorusGeometry(0.1, 0.004, 4, 30), chalk, -0.16, 1.45, 0.008).box(chalk, 0.13, 0.02, 0.002, -0.16, 1.335, 0.008);
    for (let i = 0; i < 9; i++) w.ball(chalk, 0.005, -0.16 + (q() - 0.5) * 0.12, 1.45 + (q() - 0.5) * 0.12, 0.008, [1, 1, 0.3], 5);
    for (let i = 0; i < 4; i++) w.ball(chalk, 0.017, 0.06 + i * 0.075, 1.45 - (i % 2) * 0.03, 0.008, [1, 1, 0.15], 8).bar(chalk, [0.06 + i * 0.075, 1.43 - (i % 2) * 0.03, 0.008], [0.06 + i * 0.075, 1.34, 0.008], 0.004, 0.004, 4);
    w.turned({ c: 0x8a6a42, rough: 1, kind: 'knit' }, [[0.2, 0], [0.25, 0.12], [0.24, 0.3], [0.225, 0.3], [0.2, 0.06]], 0.24, 0, 0.27, 24);
    for (let i = 0; i < 8; i++) w.bar({ c: i % 2 ? 0x6a4a30 : 0x54402e, rough: 1, kind: 'wood' }, [0.12 + (i % 4) * 0.08, 0.1 + i * 0.03, 0.12 + (i % 3) * 0.08], [0.14 + (i % 4) * 0.08, 0.3 + i * 0.022, 0.32 + (i % 3) * 0.05], 0.036, 0.034, 9);
    w.bar(OAK, [-0.5, 0.2, 0.12], [-0.42, 1.5, 0.03], 0.013).sheet({ c: 0xb8965a, rough: 1, kind: 'cloth' }, 8, 4, (u, v) => [-0.5 + (u - 0.5) * (0.12 + (1 - v) * 0.16), v * 0.24, 0.14 + 0.02 * Math.sin(u * 20)]);
    w.box(OAK, 0.34, 0.03, 0.22, -0.18, 0.24, 0.2, undefined, 0.008).box(OAK, 0.03, 0.23, 0.2, -0.32, 0.115, 0.2).box(OAK, 0.03, 0.23, 0.2, -0.04, 0.115, 0.2);
    for (let i = 0; i < 8; i++) { const x = -0.62 + i * 0.18, y = 2.12 - 0.12 * Math.sin((i / 7) * Math.PI); for (let j = 0; j < 3; j++) w.box({ c: i % 2 ? 0xd0a03c : 0xe9e2d0, rough: 0.8 }, 0.02, 0.12, 0.004, x, y, 0.03, [0, 0, (j * Math.PI) / 3]); }
  });
  await breathe();
  // back door frame and the bin bag waiting beside it
  const DZ = 2.5;
  for (const z of [DZ - 0.42, DZ + 0.42]) w.span({ c: 0xcfc8ba, rough: 0.5 }, [B, G, z - 0.05], [B + 0.03, G + 2.1, z + 0.05]);
  w.span({ c: 0xcfc8ba, rough: 0.5 }, [B, G + 2.05, DZ - 0.47], [B + 0.03, G + 2.15, DZ + 0.47]);
  const green: Paint = { c: 0x3a5a50, rough: 0.45 };
  w.span(green, [B, G, DZ - 0.37], [B + 0.02, G + 0.95, DZ + 0.37]).span(green, [B, G + 1.85, DZ - 0.37], [B + 0.02, G + 2.05, DZ + 0.37]).span(green, [B, G + 0.95, DZ - 0.37], [B + 0.02, G + 1.85, DZ - 0.27]).span(green, [B, G + 0.95, DZ + 0.27], [B + 0.02, G + 1.85, DZ + 0.37]).ball(BRASS, 0.03, B + 0.06, G + 1.0, DZ - 0.32);
  clay(w, { c: 0x2a2c30, rough: 0.35 }, [[B + 0.24, G + 0.16, 3.2, 0.15], [B + 0.25, G + 0.3, 3.2, 0.1], [B + 0.24, G + 0.42, 3.2, 0.03]], 0.03, 18);
  for (let i = 0; i < 5; i++) bottle(w, B + 0.12 + (i % 2) * 0.1, G, 3.5 + Math.floor(i / 2) * 0.1, i % 2 ? 0x1d3a26 : 0x3a2414);
  await breathe();
  for (let i = 0; i < 4; i++) streamer(w, [MID - 0.12, CEIL - 0.02, -1 + i * 1.3], [B + 0.05, CEIL - 0.02, 0.2 + i * 0.9], 0.2 + (i % 2) * 0.1, i + 1);
  for (const [z, c] of [[-0.95, 0x8c3d62], [-0.7, 0xd0a03c]] as const) w.ball({ c, rough: 0.18 }, 0.13, -14.45, G + 2.3, z, [1, 1.16, 1], 18);
  await put(w, 'kitchen', 'kitchen things');

  // frosted pane of the back door: a porch light behind it, and somebody's hand
  const hand = uniform(0);
  const frosted = new THREE.MeshBasicNodeMaterial();
  frosted.fog = false;
  frosted.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(vec2(0.54, 0.9)).add(noise(uv().mul(3)).ga.sub(0.5).mul(0.018)).toVar();
    const soft = mix(float(0.075), float(0.016), hand);
    const c0 = vec2(0.03, mix(float(-0.16), float(0.03), hand));
    const cap = (a: N, b: N, r: number): N => { const ab = b.sub(a), t = p.sub(a).dot(ab).div(ab.dot(ab)).clamp(0, 1); return length(p.sub(a).sub(ab.mul(t))).sub(r); };
    let d: N = cap(c0, c0.add(vec2(0, 0.035)), 0.04).min(cap(c0, c0.add(vec2(0.05, -0.5)), 0.036));
    for (const [x, y, l1] of [[-0.036, 0.055, 0.06], [-0.012, 0.065, 0.075], [0.013, 0.063, 0.07], [0.036, 0.052, 0.052]] as const) d = d.min(cap(c0.add(vec2(x, y * 0.6)), c0.add(vec2(x * 1.55, y + l1)), 0.0088));
    d = d.min(cap(c0.add(vec2(-0.03, 0)), c0.add(vec2(-0.078, 0.045)), 0.0105));
    // shoulder and head stay a soft dark shape further back
    const body = smoothstep(0.24, 0.02, length(p.sub(vec2(0.12, -0.5)).mul(vec2(1, 0.62)))).add(smoothstep(0.16, 0.03, length(p.sub(vec2(0.1, 0.12))))).min(1).mul(hand.mul(0.5).add(0.12));
    const shade = smoothstep(soft, soft.negate(), d).mul(hand.mul(0.75).add(0.05)).max(body);
    const lamp = exp(length(p.sub(vec2(-0.16, 0.34))).mul(-3.2)).mul(1.5).add(0.16);
    const ice = noise(uv().mul(1.4)).g.mul(0.5).add(0.7);
    return vec4(vec3(0.95, 0.62, 0.32).mul(lamp).mul(ice).mul(shade.oneMinus()), 1);
  })();
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.9), frosted);
  pane.rotation.y = Math.PI / 2;
  pane.position.set(IN.back + 0.012, G + 1.4, DZ);
  group.add(pane);

  // candles, steam
  const flame = new THREE.SpriteNodeMaterial(GLOW);
  flame.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(2);
    const lick = sin(space.time.mul(7.3)).mul(0.03).add(sin(space.time.mul(11.9)).mul(0.02));
    const e = p.sub(vec2(lick.mul(p.y.add(0.6)), -0.25)).toVar();
    const core = smoothstep(0.16, 0.02, length(e.mul(vec2(1.9, 0.62))));
    return vec4(vec3(1, 0.62, 0.22).mul(core.mul(2.4)).add(vec3(1, 0.42, 0.12).mul(exp(length(p).mul(-5)).mul(0.35)).mul(smoothstep(1, 0.6, length(p)))), 0);
  })();
  for (const [x, y, z] of [[X + 0.22, top + 0.165, Z + 0.17], [X - 0.16, top + 0.095, Z - 0.05], [tx - 0.18, ty + 0.115, tz - 0.02]] as const) {
    const s = new THREE.Sprite(flame);
    s.position.set(x, y, z);
    s.scale.setScalar(0.16);
    group.add(s);
  }
  for (const [x, y, z, hh, ww, p] of [[CUP.x, top + 0.08, CUP.z, 0.3, 0.09, 0.12], [-17.06, G + 1.08, S - 0.28, 0.32, 0.09, 0.1]] as const) {
    const s = steam(hh, ww, p, space.time);
    s.position.set(x, y, z);
    s.name = 'steam';
    steams.push(s);
    group.add(s);
  }
  return { group, living: { blanket, cat, steams, hand } };
}
