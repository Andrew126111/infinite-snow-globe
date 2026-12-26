import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, attribute, clamp, float, fract, hash, instanceIndex, length, mix, pow, sin, step, uv, vec2, vec3, vec4 } from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { FAR_LANTERNS } from './camp';
import { FIRES, TENTS } from './plan';
import { face } from './herd';
import { chipped } from './pyramids';
import { Copies, painted, Sculpt, type Skin, type Spot } from './sculpt';
import type { EgyptSpace } from './space';

type Ground = (x: number, z: number) => number;
type Playing = 'none' | 'drum' | 'oud' | 'flute' | 'riq';

/** Somebody sitting cross-legged in a galabeya, looking along +x, with tea or an instrument. */
function seated(plays: Playing, who: 'turban' | 'scarf' | 'bare' = 'turban'): THREE.BufferGeometry {
  const s = new Sculpt();
  const robe: Skin = { colour: 0x8090a0, tint: 1 };
  const skin: Skin = { colour: 0x6d452c };
  // the robe spreads over crossed legs
  s.tube([[0.02, 0.0, 0, 0.36, 0.3], [0.02, 0.13, 0, 0.36, 0.28], [-0.04, 0.26, 0, 0.24, 0.2], [-0.07, 0.45, 0, 0.185, 0.14], [-0.05, 0.66, 0, 0.215, 0.13], [-0.04, 0.78, 0, 0.16, 0.09], [-0.03, 0.84, 0, 0.055, 0.055]], robe, 12, 2);
  for (const side of [-1, 1]) {
    s.tube([[-0.05, 0.14, side * 0.16, 0.11, 0.12], [0.16, 0.14, side * 0.36, 0.105, 0.11], [0.3, 0.09, side * 0.2, 0.08, 0.08], [0.33, 0.06, side * 0.02, 0.055, 0.05]], robe, 8, 2);
    s.ball(0.34, 0.04, side * -0.03, 0.09, 0.035, 0.045, skin, 7);
  }
  s.tube([[-0.03, 0.82, 0, 0.048, 0.05], [-0.01, 0.91, 0, 0.052, 0.058], [0.0, 0.98, 0, 0.075, 0.094], [-0.005, 1.08, 0, 0.074, 0.09], [-0.015, 1.14, 0, 0.03, 0.04]], skin, 12);
  face(s, 0, 1.005, who === 'turban');
  if (who === 'turban') {
    // a length of cotton wound twice round a cap
    s.add(new THREE.TorusGeometry(0.08, 0.027, 5, 12).rotateX(Math.PI / 2 - 0.16).translate(-0.01, 1.075, 0), { colour: 0xb9ad95 });
    s.add(new THREE.TorusGeometry(0.07, 0.025, 5, 12).rotateX(Math.PI / 2 + 0.14).translate(-0.012, 1.105, 0), { colour: 0xa89b84 });
    s.ball(-0.012, 1.1, 0, 0.076, 0.045, 0.074, { colour: 0x8f8472 }, 8);
    s.tube([[0.03, 0.8, 0.09, 0.05, 0.035], [0.07, 0.76, 0, 0.035, 0.05], [0.03, 0.8, -0.09, 0.05, 0.035]], { colour: 0x4c2420, weave: 0.3 }, 7, 2);
  } else if (who === 'scarf') {
    // a headscarf around the face, falling over the shoulders
    s.tube([[0.05, 1.075, 0, 0.084, 0.07], [-0.02, 1.075, 0, 0.1, 0.085], [-0.075, 1.0, 0, 0.1, 0.075], [-0.075, 0.88, 0, 0.1, 0.07], [-0.06, 0.78, 0, 0.17, 0.09], [-0.08, 0.64, 0, 0.18, 0.08]], { colour: 0x5a6f86 }, 12, 2);
    s.tube([[0.0, 0.9, 0.05, 0.05, 0.06], [0.055, 0.85, 0, 0.05, 0.05], [0.0, 0.9, -0.05, 0.05, 0.06]], { colour: 0x5a6f86 }, 8, 2);
  } else {
    s.ball(-0.022, 1.05, 0, 0.084, 0.082, 0.083, { colour: 0x0f0b09 }, 8);
    s.tube([[-0.02, 0.8, 0.1, 0.03, 0.04], [0.06, 0.77, 0.03, 0.03, 0.03], [0.08, 0.6, 0.045, 0.022, 0.035]], { colour: 0x24304a, weave: 0.3 }, 6, 2);
  }

  // arms: shoulder, elbow, hand. Where the hands go depends on what they do.
  const hands: Record<Playing, readonly (readonly [number, number, number])[]> = {
    none: [[0.26, 0.4, 0.12], [0.2, 0.22, -0.26]],
    drum: [[0.24, 0.44, 0.16], [0.26, 0.42, -0.02]],
    oud: [[0.2, 0.4, -0.12], [0.24, 0.52, 0.42]],
    flute: [[0.2, 0.7, 0.05], [0.29, 0.56, 0.1]],
    riq: [[0.3, 0.72, 0.16], [0.28, 0.66, -0.06]],
  };
  [1, -1].forEach((side, i) => {
    const [x, y, z] = hands[plays][i]!;
    const beat = plays === 'drum' ? 1 : plays === 'riq' ? 0.6 : 0;
    const elbow: [number, number, number] = [0.0 + x * 0.25, 0.46 + (y - 0.4) * 0.35, side * 0.3];
    s.tube([[-0.04, 0.74, side * 0.17, 0.065, 0.065], [elbow[0], elbow[1], elbow[2], 0.062, 0.062], [x * 0.85, y, z * 0.9 + elbow[2] * 0.1, 0.055, 0.05]], { ...robe, beat: beat * 0.4 }, 9);
    s.ball(x, y, z, 0.05, 0.028, 0.036, { ...skin, beat }, 7);
  });
  const wood: Skin = { colour: 0x7a4420, gloss: 0.5 };
  if (plays === 'none') s.turned(0.27, 0.42, 0.12, [[0, 0], [0.022, 0], [0.03, 0.075], [0.026, 0.075], [0.02, 0.05], [0, 0.05]], { colour: 0x5a1c08, gloss: 1 }, 10);
  if (plays === 'drum') {
    // a darbuka: a goblet drum that lies across the lap
    s.turned(0.2, 0.24, 0.3, [[0.1, -0.46], [0.07, -0.36], [0.06, -0.24], [0.085, -0.14], [0.135, -0.04], [0.14, 0.02], [0.132, 0.025], [0, 0.025]], { colour: 0x9aa4a8, gloss: 0.8, weave: 0.35 }, 20, [-Math.PI / 2 + 0.25, 0, -0.2]);
    s.turned(0.2, 0.245, 0.3, [[0.13, 0.027], [0, 0.03]], { colour: 0xe8dcc0 }, 20, [-Math.PI / 2 + 0.25, 0, -0.2]);
  }
  if (plays === 'oud') {
    // the round back, the flat front with its rosette, a short neck with the peg box bent back
    s.tube([[0.2, 0.36, -0.3, 0.03, 0.05], [0.2, 0.37, -0.2, 0.09, 0.15], [0.2, 0.39, -0.05, 0.11, 0.18], [0.2, 0.43, 0.12, 0.07, 0.11], [0.2, 0.47, 0.26, 0.025, 0.035]], wood, 14, 3);
    s.tube([[0.29, 0.36, -0.28, 0.012, 0.05], [0.31, 0.38, -0.12, 0.012, 0.165], [0.29, 0.41, 0.06, 0.012, 0.13], [0.24, 0.46, 0.25, 0.01, 0.03]], { colour: 0xc99a5c, gloss: 0.4 }, 12, 3);
    s.ball(0.318, 0.39, -0.02, 0.012, 0.045, 0.045, { colour: 0x24140a }, 10);
    s.tube([[0.23, 0.46, 0.22, 0.02, 0.022], [0.23, 0.56, 0.52, 0.018, 0.02], [0.13, 0.57, 0.6, 0.02, 0.022]], wood, 8);
  }
  if (plays === 'flute') s.tube([[0.09, 0.945, 0.02, 0.012, 0.012], [0.33, 0.5, 0.13, 0.013, 0.013]], { colour: 0xc8a468 }, 8, 1);
  if (plays === 'riq') {
    s.add(new THREE.TorusGeometry(0.13, 0.022, 7, 24).rotateY(0.5).translate(0.33, 0.8, 0.08), { colour: 0xd8c08a, gloss: 0.6, beat: 0.25 });
    s.add(new THREE.CircleGeometry(0.13, 24).rotateY(0.5).translate(0.33, 0.8, 0.08), { colour: 0xe8dcc0, beat: 0.25 });
  }
  return s.geometry();
}

/** A low round brass tray on a folding stand, laid for New Year's Eve: tea, bread, dates, oranges, sweets. */
function supper(): THREE.BufferGeometry {
  const s = new Sculpt();
  const brass: Skin = { colour: 0xb0832e, gloss: 0.85 };
  const random = rng(3);
  s.turned(0, 0.36, 0, [[0, 0], [0.5, 0], [0.56, 0.035], [0.55, 0.04], [0.49, 0.012], [0, 0.012]], brass, 22);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283;
    s.tube([[Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36, 0.018, 0.018], [Math.cos(a + 0.5) * 0.3, 0.36, Math.sin(a + 0.5) * 0.3, 0.018, 0.018]], { colour: 0x3a2213 }, 6, 1);
  }
  // teapot with a long spout
  s.turned(0.02, 0.375, -0.05, [[0, 0], [0.07, 0], [0.09, 0.05], [0.075, 0.12], [0.035, 0.15], [0.03, 0.165], [0.012, 0.19], [0, 0.205]], { colour: 0xc8c8c4, gloss: 1 }, 18);
  s.tube([[0.09, 0.42, -0.05, 0.02, 0.02], [0.14, 0.47, -0.05, 0.013, 0.013], [0.18, 0.55, -0.05, 0.009, 0.009]], { colour: 0xc8c8c4, gloss: 1 }, 7);
  s.tube([[-0.05, 0.52, -0.05, 0.008, 0.012], [-0.14, 0.5, -0.05, 0.008, 0.012], [-0.08, 0.41, -0.05, 0.008, 0.012]], { colour: 0x241a14 }, 6);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.4;
    s.turned(Math.cos(a) * 0.42, 0.375, Math.sin(a) * 0.42, [[0, 0], [0.021, 0], [0.028, 0.055], [0, 0.055]], { colour: 0x5a1c08, gloss: 1 }, 10);
  }
  // flat bread, stacked untidily
  for (let i = 0; i < 6; i++) s.ball(-0.24 + random() * 0.05, 0.385 + i * 0.017, 0.14 + random() * 0.05, 0.11, 0.012, 0.11, { colour: i % 2 ? 0xb98548 : 0xc99a5e }, 12);
  const bowl = (x: number, z: number, r: number): void => void s.turned(x, 0.375, z, [[0, 0], [r * 0.5, 0], [r, r * 0.55], [r * 0.94, r * 0.55], [r * 0.5, 0.012], [0, 0.012]], { colour: 0x2c5a80, gloss: 0.6 }, 16);
  bowl(0.24, 0.17, 0.12);
  for (const [x, y, z] of [[0.2, 0.42, 0.14], [0.28, 0.42, 0.15], [0.24, 0.42, 0.22], [0.24, 0.475, 0.17]] as const) s.ball(x, y, z, 0.038, 0.036, 0.038, { colour: 0xd06a10, gloss: 0.3 }, 9);
  bowl(-0.12, -0.3, 0.1);
  for (let i = 0; i < 16; i++) s.ball(-0.12 + (random() - 0.5) * 0.13, 0.42 + random() * 0.03, -0.3 + (random() - 0.5) * 0.13, 0.021, 0.012, 0.013, { colour: 0x3a1608, gloss: 0.5 }, 6);
  bowl(0.02, 0.32, 0.08);
  for (let i = 0; i < 9; i++) s.box(0.02 + (random() - 0.5) * 0.09, 0.42 + random() * 0.02, 0.32 + (random() - 0.5) * 0.09, 0.034, 0.02, 0.034, { colour: 0xc88a30, gloss: 0.4 }, [0, random() * 3, 0]);
  return s.geometry();
}

/** A small brass storm lantern, simpler than the scanned ones that stand near your path. */
function lantern(): THREE.BufferGeometry {
  const s = new Sculpt();
  const brass: Skin = { colour: 0x8a6424, gloss: 0.8 };
  s.turned(0, 0, 0, [[0.075, 0], [0.08, 0.03], [0.05, 0.06], [0.035, 0.08]], brass, 12);
  s.turned(0, 0.08, 0, [[0.03, 0], [0.05, 0.035], [0.048, 0.09], [0.03, 0.12]], { colour: 0xffb060, glow: 1.6, gloss: 0.6 }, 10);
  s.turned(0, 0.2, 0, [[0.045, 0], [0.05, 0.015], [0.03, 0.05], [0.036, 0.06], [0, 0.075]], brass, 12);
  for (const side of [-1, 1]) s.tube([[0, 0.03, side * 0.075, 0.006, 0.006], [0, 0.2, side * 0.075, 0.006, 0.006], [0, 0.33, side * 0.02, 0.005, 0.005]], brass, 5, 2);
  return s.geometry();
}

/** A pitched canvas tent, open and lit on the side of +z, with ropes, pegs and rolled-up flaps. */
function pitched(): THREE.BufferGeometry {
  const s = new Sculpt();
  const canvas: Skin = { colour: 0xc8b48c, tint: 1 };
  const [w, d, h, wall] = [2, 1.9, 2.55, 0.85];
  const sheet = (nu: number, nv: number, f: (u: number, v: number) => [number, number, number], skin: Skin): void => {
    const g = new THREE.PlaneGeometry(1, 1, nu, nv);
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(p.getX(i) + 0.5, p.getY(i) + 0.5));
    g.computeVertexNormals();
    s.add(g, skin);
  };
  for (const side of [-1, 1]) {
    // the roof hangs in a soft curve between the ridge and the eaves, with folds along the ropes
    sheet(18, 8, (u, v) => [side * w * v * 1.04, h - (h - wall) * v ** 0.86 - 0.05 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) - 0.025 * Math.abs(Math.sin(u * 12)) * v, (u - 0.5) * 2 * d], canvas);
    sheet(18, 3, (u, v) => [side * w * (1.02 + 0.03 * Math.sin(u * 25) * v), wall * (1 - v), (u - 0.5) * 2 * d], canvas);
    // half of the front each, tied back
    sheet(4, 8, (u, v) => [side * (w * (0.52 + 0.5 * u) * (1 - Math.max(0, v - wall / h) * (h / (h - wall)) * 0.94)), h * v * 0.98, d - 0.06 * Math.sin(u * 9)], { ...canvas, weave: 0.25 });
    for (const z of [-1, 0, 1]) {
      s.tube([[side * w, wall, z * d, 0.008, 0.008], [side * (w + 1.2), 0.02, z * (d + 0.3), 0.008, 0.008]], { colour: 0x8a7a5a }, 5, 1);
      s.box(side * (w + 1.2), 0.08, z * (d + 0.3), 0.03, 0.26, 0.03, { colour: 0x3a2213 }, [0, 0, side * 0.4]);
    }
    s.tube([[0, 0, side * d, 0.03, 0.03], [0, h + 0.1, side * d, 0.028, 0.028]], { colour: 0x4a2e1a }, 7, 1);
  }
  sheet(10, 8, (u, v) => { const half = v * h < wall ? w : (w * (h - v * h)) / (h - wall); return [(u - 0.5) * 2 * half, v * h, -d]; }, canvas);
  // inside: a warm carpet, bedding and a lamp
  s.box(0, 0.06, 0, 3.5, 0.03, 3.4, { colour: 0x6a1c18, weave: 0.6 });
  s.tube([[-1.3, 0.24, -1.2, 0.2, 0.2], [-1.3, 0.24, 0.6, 0.2, 0.2]], { colour: 0x22406a, weave: 0.5 }, 10);
  s.ball(0, 1.72, 0, 0.09, 0.13, 0.09, { colour: 0xffa850, glow: 5 }, 10);
  return s.geometry();
}

/** Poles between which strings of bulbs hang: x, z, height. Each pair of numbers in LINES is one string. */
const POSTS: readonly (readonly [number, number, number])[] = [
  [-13, -13, 4.2], [-9, -24.5, 4.6], [2.6, -21.6, 4.6], [11.4, -23.4, 4.4], [21.6, -27.2, 4.4], [-23.4, -22.4, 4.2], [-1.6, -32.6, 4.6], [10.6, -35.6, 4.4], [-13.4, -34.6, 4.4], [27, -34.6, 4.2], [-29, -31, 4.2], [-8, -44.6, 4.4], [13, -46.4, 4.4],
];
const LINES: readonly (readonly [number, number])[] = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [1, 5], [1, 6], [2, 6], [3, 7], [6, 7], [6, 8], [5, 8], [4, 9], [7, 9], [8, 10], [5, 10], [8, 11], [11, 12], [7, 12], [6, 11]];

const ROBES = [0x31507e, 0x7d7668, 0x4a2430, 0x5f7488, 0x244a3e, 0x5e5848, 0x3b3e48, 0x8a4a2a];

/** The New Year party around the fires: suppers, seated guests, musicians, tents, strings of bulbs. */
export class Gathering {
  readonly group = new THREE.Group();

  constructor(space: EgyptSpace, ground: Ground) {
    const still = painted(space);
    const random = rng(23);
    const guests: Spot[] = [];
    const sit = (x: number, z: number, toX: number, toZ: number): void => void guests.push({ x, z, turn: Math.atan2(-(toZ - z), toX - x) + (random() - 0.5) * 0.5, size: 0.94 + random() * 0.12, colour: ROBES[Math.floor(random() * ROBES.length)]!, lift: 0.03 });
    // rings around the fires, with gaps where people come and go
    FIRES.forEach(([x, z], k) => {
      const n = k === 0 ? 3 : 9;
      for (let i = 0; i < n; i++) {
        const a = k === 0 ? 4.15 + i * 0.55 : (i / n) * 6.283 + k;
        if (k > 0 && random() < 0.16) continue;
        const r = 2.15 + random() * 0.45 + (k === 0 ? 1.15 : 0); // nobody sits within eight metres of your path
        sit(x + Math.cos(a) * r, z + Math.sin(a) * r, x, z);
      }
    });
    // and around the suppers
    const tables: readonly (readonly [number, number, number])[] = [[-10.4, -11.2, 0], [11.6, -10.2, 0], [-18.6, -29, 5], [17.6, -39, 6], [36.5, -21, 4], [-38, -20, 4], [-3.5, -52, 6], [-20.8, -27.6, 0], [20.2, -37.4, 4], [-14.9, -19.9, 0], [6, -39.3, 0], [-6.4, -13.2, 0], [1.2, -5.4, 0]];
    for (const [x, z, n] of tables) for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + x;
      sit(x + Math.cos(a) * 1.05, z + Math.sin(a) * 1.05, x, z);
    }
    const band: readonly (readonly [Playing, readonly Spot[]])[] = [
      ['drum', [{ x: -7.4, z: -21.7, turn: -1.25, colour: 0x7d7668 }, { x: -2.9, z: -22.0, turn: -1.9, colour: 0x31507e }]],
      ['oud', [{ x: -5.9, z: -22.9, turn: -1.5, colour: 0x4a2430 }]],
      ['flute', [{ x: -4.5, z: -22.8, turn: -1.65, colour: 0x7f94a6 }]],
      ['riq', [{ x: -8.6, z: -20.7, turn: -0.9, colour: 0x244a3e }]],
    ];
    this.group.add(
      new Copies(supper(), still, tables.map(([x, z]) => ({ x, z, turn: x, lift: 0.04 })), ground, false),
      ...(['turban', 'scarf', 'bare'] as const).map((who, k) => new Copies(seated('none', who), still, guests.filter((_, i) => i % 3 === k), ground)),
      new Copies(lantern(), still, FAR_LANTERNS.map(([x, h, z]) => ({ x, z, lift: h, turn: x })), ground, false),
      new Copies(pitched(), still, TENTS.map(([x, z, turn, size], i) => ({ x, z, turn, size, colour: [0xc8b48c, 0x9a7a52, 0xd6cab0, 0x6a4a34][i % 4]! })), ground),
      ...band.map(([plays, spots]) => new Copies(seated(plays), still, spots.map((o) => ({ ...o, lift: 0.04 })), ground)),
      ...this.strings(space, still, ground),
    );
    // rings of fire stones; the scanned one stands at the fire you can stir
    const ring = new Sculpt();
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * 6.283;
      ring.add(chipped(1), { colour: 0x3a3029 }, new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * 0.52, 0.07, Math.sin(a) * 0.52), new THREE.Quaternion().setFromEuler(new THREE.Euler(i, i * 2.1, 0)), new THREE.Vector3(0.24, 0.19 + (i % 3) * 0.03, 0.2)));
    }
    this.group.add(new Copies(ring.geometry(), still, FIRES.slice(1).map(([x, z]) => ({ x, z, turn: x })), ground, false));
    // everything small that shines, for the picture of lamp light
    const lamps: [number, number, number, number][] = FAR_LANTERNS.map(([x, h, z]) => [x, z, h + 0.3, 0.5]);
    for (const [x, z] of TENTS) lamps.push([x, z, 1.6, 1.4]);
    for (const [a, b] of LINES) for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const [p, q] = [POSTS[a]!, POSTS[b]!];
      lamps.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 3.4, 1.5]);
    }
    space.layLamps(lamps);
  }

  /** Poles, wires and warm bulbs. */
  private strings(space: EgyptSpace, m: THREE.Material, ground: Ground): THREE.Object3D[] {
    const s = new Sculpt();
    const bulbs: number[] = [];
    for (const [x, z, h] of POSTS) {
      const y = ground(x, z);
      s.tube([[x, y - 0.3, z, 0.05, 0.05], [x + 0.04, y + h, z, 0.032, 0.032]], { colour: 0x4a2e1a }, 8, 1);
    }
    for (const [a, b] of LINES) {
      const [p, q] = [POSTS[a]!, POSTS[b]!];
      const far = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const n = Math.round(far / 0.75);
      const at = (t: number): [number, number, number] => [p[0] + (q[0] - p[0]) * t, (ground(p[0], p[1]) + p[2]) * (1 - t) + (ground(q[0], q[1]) + q[2]) * t - far * 0.085 * 4 * t * (1 - t) - 0.06, p[1] + (q[1] - p[1]) * t];
      s.tube(Array.from({ length: 9 }, (_, i) => [...at(i / 8), 0.007, 0.007] as const), { colour: 0x0c0a08 }, 4, 1);
      for (let i = 1; i < n; i++) {
        const [x, y, z] = at(i / n);
        bulbs.push(x, y - 0.07, z, (i * 0.618 + a * 0.37) % 1);
      }
    }
    const wires = new Copies(s.geometry(), m, [{ x: 0, z: 0 }], () => 0, false);
    wires.frustumCulled = false;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('bulb', new THREE.InstancedBufferAttribute(new Float32Array(bulbs), 4));
    const glow = new THREE.SpriteNodeMaterial({ ...GLOW });
    glow.fog = false;
    const b: N = attribute('bulb', 'vec4');
    const sway = sin(space.time.mul(0.9).add(b.x.mul(0.4)).add(b.z.mul(0.3))).mul(space.storm.mul(0.12).add(0.025));
    glow.positionNode = b.xyz.add(vec3(sway, 0, sway.mul(0.7)));
    glow.scaleNode = vec2(0.42);
    const r = length(uv().sub(0.5)).mul(2);
    const colour = mix(vec3(1, 0.62, 0.26), mix(vec3(1, 0.3, 0.16), vec3(0.45, 0.8, 0.5), step(0.92, b.w)), step(0.84, b.w));
    const breath = sin(space.time.mul(hash(instanceIndex).add(0.6)).add(fract(b.w.mul(9)).mul(6.28))).mul(0.1).add(0.9);
    glow.colorNode = vec4(colour.mul(pow(clamp(r.oneMinus(), 0, 1), 5).mul(0.35).add(clamp(float(0.17).sub(r).mul(22), 0, 1).mul(3.6))).mul(breath), 1);
    const lit = new THREE.Sprite(glow);
    lit.geometry = geo;
    lit.count = bulbs.length / 4;
    lit.frustumCulled = false;
    lit.renderOrder = 7;
    return [wires, lit];
  }
}
