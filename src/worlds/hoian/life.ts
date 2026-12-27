import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, abs, cameraPosition, dot, float, fract, mix, normalWorld, normalize, positionGeometry, positionWorld, pow, sin, smoothstep, step, texture, uniform, uv, vec3, vec4 } from '../../core/tsl';
import { rope } from './bridges';
import { steps } from './ground';
import { palm, tree } from './houses';
import { OLD_POLES, POLES, SILKS } from './lanterns';
import { person } from './people';
import { BENCH, HOUSES, onLand, QUAY } from './plan';
import { KIND, type Paint, type Shape, type V3 } from './shape';
import type { HoiAnSpace } from './space';

const WOOD: Paint = { color: 0x4a3020, kind: KIND.timber, gloss: 0.3 };
const BAMBOO: Paint = { color: 0x8a6e3e, kind: KIND.timber, gloss: 0.4 };

/** The same outline with a point more between every two, bulging like silk over bent ribs. */
const smooth = (p: readonly (readonly [number, number])[]): (readonly [number, number])[] => p.flatMap((q, i) => {
  const n = p[i + 1];
  return n ? [q, [((q[0] + n[0]) / 2) * 1.06, (q[1] + n[1]) / 2] as const] : [q];
});
function bulb(s: Shape, x: number, y: number, z: number, color: number, size: number, era: number, long = false): void {
  const p = long ? [[0.05, -0.55], [0.13, -0.48], [0.14, -0.16], [0.06, -0.08]] as const : [[0.05, -0.4], [0.17, -0.34], [0.22, -0.24], [0.17, -0.12], [0.06, -0.05]] as const;
  s.turned({ color, kind: KIND.silk, glow: 1.3, era }, smooth(p), x, y, z, era === 1 ? 10 : 24, [0, 0, 0], [size, size, size]);
  s.bar({ color, kind: KIND.cloth, era }, [x, y + p[0][1] * size, z], [x, y + (p[0][1] - 0.18) * size, z], 0.03 * size);
}

/** A stand of a lantern seller: a frame of bamboo, hung full. Front towards +z. */
function lanternStand(s: Shape, x: number, z: number, turn: number, seed: number): void {
  const random = rng(seed);
  s.at(x, QUAY, z, turn);
  const p = { ...BAMBOO, era: 1 };
  for (const a of [-1.2, 1.2]) for (const b of [-0.35, 0.35]) s.bar(p, [a, 0, b], [a, 2.3, b * 0.6], 0.045);
  for (const y of [1.05, 1.68, 2.28]) for (const b of [-0.25, 0.25]) s.bar(p, [-1.25, y, b], [1.25, y, b], 0.035);
  for (const [row, y] of [1.05, 1.68, 2.28].entries()) for (let i = 0; i < 7; i++) for (const b of [-0.25, 0.25]) if (random() < 0.86) bulb(s, -1.05 + i * 0.35, y, b, SILKS[Math.floor(random() * SILKS.length)]!, 0.72 + random() * 0.25, 1, random() < 0.25 && row > 0);
  s.box({ ...WOOD, era: 1 }, -1.1, 0.42, -0.3, 1.1, 0.46, 0.35);
  for (let i = 0; i < 7; i++) s.turned({ color: SILKS[i % 8]!, kind: KIND.cloth, era: 1 }, [[0.03, 0], [0.13, 0.02], [0.14, 0.05], [0.03, 0.07]], -0.9 + i * 0.3, 0.46, 0.05, 10);
}

/** A tray with paper lanterns and candles, with the woman who sells them. */
function candleSeller(s: Shape, x: number, z: number, turn: number, seed: number): void {
  s.at(x, QUAY, z, turn);
  s.turned({ color: 0x9a7a48, kind: KIND.cloth, era: 1 }, [[0.3, 0.3], [0.38, 0.36], [0.4, 0.42], [0.36, 0.4], [0, 0.38]], 0, 0, 0.55, 16);
  s.turned({ ...WOOD, era: 1 }, [[0.2, 0], [0.22, 0.32], [0, 0.32]], 0, 0, 0.55, 10);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.09 * Math.sqrt(i);
    s.turned({ color: SILKS[(i * 3) % 8]!, kind: KIND.silk, glow: 1.6, era: 1 }, [[0.03, 0], [0.05, 0.015], [0.065, 0.09]], Math.cos(a) * r, 0.4, 0.55 + Math.sin(a) * r, 6);
  }
  s.at(x - Math.sin(turn) * 0.1, QUAY + 0.12, z - Math.cos(turn) * 0.1, turn);
  person(s, 'rower', seed, true, 1);
}

/** A food cart on two wheels: a glass case with a warm lamp in it, pots, a cloth roof on four sticks, lanterns at its corners. */
function cart(s: Shape, x: number, z: number, turn: number, seed: number): void {
  const random = rng(seed);
  const e = 1;
  s.at(x, QUAY, z, turn);
  const paint: Paint = { color: [0x2f5c6a, 0x8a3a24, 0x3a6a48, 0xa87a2c][seed % 4]!, kind: KIND.timber, gloss: 0.4, era: e };
  const roof: Paint = { color: [0xb8402c, 0x2f6a5c, 0xc89038, 0x38587a][(seed + 1) % 4]!, kind: KIND.cloth, era: e };
  s.box(paint, -0.75, 0.36, -0.36, 0.75, 0.92, 0.36);
  s.box({ color: 0xa8a294, gloss: 0.8, era: e }, -0.8, 0.92, -0.4, 0.8, 0.96, 0.4);
  for (const k of [-1, 1]) {
    s.add({ color: 0x14120f, era: e }, new THREE.TorusGeometry(0.27, 0.025, 5, 20), -0.35, 0.28, k * 0.4);
    for (let i = 0; i < 4; i++) s.bar({ color: 0x8a8a86, gloss: 0.7, era: e }, [-0.35 + Math.cos(i * 0.785) * 0.26, 0.28 + Math.sin(i * 0.785) * 0.26, k * 0.4], [-0.35 - Math.cos(i * 0.785) * 0.26, 0.28 - Math.sin(i * 0.785) * 0.26, k * 0.4], 0.01);
    for (const q of [-0.72, 0.72]) s.bar({ ...BAMBOO, era: e }, [q, 0.92, k * 0.34], [q, 2.02, k * 0.34], 0.035);
    s.quad(roof, [-0.95, 1.95, k * 0.62], [0.95, 1.95, k * 0.62], [0.95, 2.3, 0], [-0.95, 2.3, 0]);
    for (let i = 0; i < 9; i++) s.quad({ ...roof, color: i % 2 ? 0xd8ccb0 : roof.color }, [-0.95 + i * 0.211, 1.8, k * 0.63], [-0.74 + i * 0.211, 1.8, k * 0.63], [-0.74 + i * 0.211, 1.95, k * 0.62], [-0.95 + i * 0.211, 1.95, k * 0.62]);
    s.bar(paint, [0.75, 0.7, k * 0.28], [1.25, 0.86, k * 0.28], 0.04);
  }
  s.box(paint, 0.38, 0.1, -0.05, 0.46, 0.36, 0.05, 't');
  // the case: food on two shelves, lit from the top
  s.quad({ color: 0xffb45c, glow: 0.9, era: e }, [-0.68, 1.42, -0.2], [0.05, 1.42, -0.2], [0.05, 1.42, 0.2], [-0.68, 1.42, 0.2], null, [0, -1, 0]);
  for (const [a, b] of [[-0.7, -0.24], [0.07, -0.24], [-0.7, 0.24], [0.07, 0.24]] as const) s.bar({ color: 0x9a948a, gloss: 0.8, era: e }, [a, 0.96, b], [a, 1.46, b], 0.018);
  s.box({ color: 0x9a948a, gloss: 0.7, era: e }, -0.72, 1.44, -0.26, 0.09, 1.48, 0.26);
  for (const y of [0.97, 1.2]) {
    if (y > 1) s.box({ color: 0xa8a294, gloss: 0.7, era: e }, -0.7, 1.18, -0.23, 0.07, 1.19, 0.23);
    for (let i = 0; i < 10; i++) s.add({ color: pick([0xd89a48, 0xe8c078, 0xa85a28, 0x7a9a48, 0xe0d0a8], random), glow: 0.3, gloss: 0.4, era: e }, new THREE.SphereGeometry(0.052, 7, 5), -0.63 + (i % 5) * 0.155, y + 0.05, i < 5 ? -0.1 : 0.11, [0, 0, 0], [1.2, 0.75, 1]);
  }
  for (const [q, r] of [[0.32, 0.15], [0.6, 0.1]] as const) s.turned({ color: 0x8a8a88, gloss: 0.9, era: e }, [[r * 0.9, 0], [r, 0.04], [r, 0.2], [r * 1.05, 0.21], [0, 0.23]], q, 0.96, 0, 16);
  for (const [a, b] of [[-0.9, 0.6], [0.9, 0.6], [-0.9, -0.6], [0.9, -0.6]] as const) bulb(s, a, 1.86, b, SILKS[Math.floor(random() * SILKS.length)]!, 0.7, e);
  for (const [a, b] of [[-0.5, 1.0], [0.1, 1.08], [0.62, 0.98]] as const) {
    // low plastic stools
    s.turned({ color: [0xb8382c, 0x2c5a9a, 0xb8382c][seed % 3]!, gloss: 0.6, era: e }, [[0.16, 0], [0.13, 0.27], [0.15, 0.28], [0, 0.285]], a, 0, b, 8);
  }
}

/** Small tables with stools and a lamp, in front of the eating houses. */
function table(s: Shape, x: number, z: number, turn: number, seed: number): void {
  const random = rng(seed);
  s.at(x, QUAY, z, turn);
  const wood = { ...WOOD, era: 1 };
  s.box(wood, -0.45, 0.66, -0.35, 0.45, 0.7, 0.35);
  for (const [a, b] of [[-0.4, -0.3], [0.4, -0.3], [-0.4, 0.3], [0.4, 0.3]] as const) s.box(wood, a - 0.025, 0, b - 0.025, a + 0.025, 0.66, b + 0.025, 'tb');
  s.turned({ color: 0xe8b060, kind: KIND.silk, glow: 2.2, era: 1 }, [[0.04, 0], [0.055, 0.03], [0.05, 0.12]], 0.05, 0.7, 0, 9);
  for (let i = 0; i < 3; i++) s.turned({ color: [0xd8d0c0, 0x7a2a1c, 0x3a5a70][i]!, gloss: 0.7, era: 1 }, [[0.03, 0], [0.09, 0.05], [0.085, 0.052], [0, 0.02]], -0.28 + i * 0.26, 0.7, (random() - 0.5) * 0.4, 12);
  for (const k of [-1, 1]) {
    s.box(wood, k * 0.75 - 0.17, 0.4, -0.17, k * 0.75 + 0.17, 0.44, 0.17);
    for (const [a, b] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]] as const) s.box(wood, k * 0.75 + a - 0.018, 0, b - 0.018, k * 0.75 + a + 0.018, 0.4, b + 0.018, 'tb');
  }
}

function bicycle(s: Shape, x: number, z: number, turn: number): void {
  s.at(x, QUAY, z, turn);
  const iron: Paint = { color: 0x24404a, gloss: 0.7, era: 1 }, tyre: Paint = { color: 0x14120f, era: 1 };
  for (const k of [-0.52, 0.52]) {
    s.add(tyre, new THREE.TorusGeometry(0.32, 0.02, 5, 22).rotateY(Math.PI / 2), 0, 0.34, k);
    for (let i = 0; i < 5; i++) s.bar({ color: 0x8a8a86, gloss: 0.8, era: 1 }, [0, 0.34 + Math.sin(i * 0.63) * 0.31, k + Math.cos(i * 0.63) * 0.31], [0, 0.34 - Math.sin(i * 0.63) * 0.31, k - Math.cos(i * 0.63) * 0.31], 0.005);
  }
  const p: Record<string, V3> = { back: [0, 0.34, -0.52], low: [0, 0.32, -0.05], seat: [0, 0.82, -0.2], head: [0, 0.84, 0.34], front: [0, 0.34, 0.52] };
  for (const [a, b] of [['back', 'low'], ['back', 'seat'], ['low', 'seat'], ['low', 'head'], ['seat', 'head'], ['head', 'front']] as const) s.bar(iron, p[a]!, p[b]!, 0.032);
  s.bar(iron, [-0.27, 0.98, 0.24], [0.27, 0.98, 0.24], 0.024);
  s.bar(iron, [0, 0.84, 0.34], [0, 0.98, 0.28], 0.026);
  s.box({ color: 0x2a1c12, era: 1 }, -0.07, 0.84, -0.33, 0.07, 0.9, -0.08);
  s.box({ color: 0x8a6e3e, kind: KIND.cloth, era: 1 }, -0.17, 0.72, 0.4, 0.17, 0.96, 0.66, 't');
}

/** Bougainvillea: a woody stem up the wall, and clouds of thin magenta leaves that hang over the balcony. */
function bougainvillea(s: Shape, h: (typeof HOUSES)[number], side: number, seed: number): void {
  const random = rng(seed);
  s.at(h.x, QUAY, h.z, h.turn);
  const x0 = side * (h.wide / 2 - 0.35);
  let last: V3 = [x0, 0.1, 0.3];
  for (const y of [1, 2, 2.9, 3.6]) {
    const q: V3 = [x0 + (random() - 0.5) * 0.3, y, 0.25 + y * 0.12];
    s.bar({ color: 0x4a3826, kind: KIND.timber }, last, q, 0.09 - y * 0.012);
    last = q;
  }
  s.box({ color: 0x6a4a38, kind: KIND.plaster }, x0 - 0.25, 0, 0.1, x0 + 0.25, 0.4, 0.55, 'b');
  const pink = [0x9c2458, 0xb03468, 0x86204e, 0xb8485a];
  for (let i = 0; i < 150; i++) {
    const t = random();
    const c: V3 = [x0 - side * t * h.wide * 0.6 + (random() - 0.5) * 0.7, 3.5 + (random() - 0.35) * 1.0 - t * 0.35, 0.72 + (random() - 0.4) * 0.75];
    const r = 0.1 + random() * 0.09, a = random() * 6.3;
    const [u, v] = [Math.cos(a) * r, Math.sin(a) * r];
    const flower = random() < 0.68;
    s.quad({ color: flower ? pick(pink, random) : 0x2f4a20, kind: KIND.leaf, gloss: 0.2 }, [c[0] - u, c[1] - v * 0.6, c[2] - v], [c[0] + v, c[1] - r * 0.8, c[2]], [c[0] + u, c[1] + v * 0.6, c[2] + v], [c[0] - v, c[1] + r * 0.8, c[2] + u * 0.4]);
  }
}
const pick = <T>(l: readonly T[], random: () => number): T => l[Math.floor(random() * l.length)]!;

/** The bare side wall of a corner house, seen from the lane: shutters, a lit window, vines, and whatever is leant against it. */
function gable(s: Shape, x: number, z: number, turn: number): void {
  // z runs out of the wall, x along it; negative x is further from the river
  const at = (along: number, out: number): readonly [number, number] => [x + Math.cos(turn) * along + Math.sin(turn) * out, z - Math.sin(turn) * along + Math.cos(turn) * out];
  const green: Paint = { color: 0x24483c, kind: KIND.timber, gloss: 0.3 };
  for (const [a, y, lit] of [[2.6, 1.0, 1], [6.4, 1.0, 0], [4.4, 3.7, 1], [8.2, 3.7, 0]] as const) {
    const [px, pz] = at(a, 0.03);
    s.at(px, QUAY + y, pz, turn);
    s.quad(lit ? { color: 0xffffff, kind: KIND.room, glow: 0.9 } : green, [-0.5, 0, 0.02], [0.5, 0, 0.02], [0.5, 1.3, 0.02], [-0.5, 1.3, 0.02], [[a, 1], [a + 1, 1], [a + 1, 2.3], [a, 2.3]], [0, 0, 1]);
    for (const k of [-1, 1]) {
      s.box(WOOD, k * 0.55 - 0.05, -0.06, 0, k * 0.55 + 0.05, 1.36, 0.08, 'k');
      if (lit) {
        s.box(green, k * 0.86 - 0.26, 0, 0.02, k * 0.86 + 0.26, 1.3, 0.07, 'k');
        for (let i = 0; i < 9; i++) s.box({ ...green, color: 0x18332a }, k * 0.86 - 0.2, 0.1 + i * 0.13, 0.07, k * 0.86 + 0.2, 0.14 + i * 0.13, 0.085, 'k');
      }
    }
    s.box({ color: 0x8a8373, kind: KIND.stone }, -0.68, -0.14, 0, 0.68, -0.05, 0.16, 'k');
    s.box({ color: 0x4a2c20, kind: KIND.tile }, -0.8, 1.4, 0, 0.8, 1.46, 0.42, 'k');
  }
  lanternStand(s, ...at(4.4, 0.8), turn, 77 + Math.round(x));
  bicycle(s, ...at(1.0, 0.5), turn + 1.4);
  bicycle(s, ...at(7.3, 0.55), turn + 1.72);
  const random = rng(Math.round(-x));
  s.at(...((q) => [q[0], QUAY, q[1]] as const)(at(0.3, 0.1)), turn);
  s.bar({ color: 0x4a3826, kind: KIND.timber }, [0, 0, 0.1], [0.4, 4.4, 0.12], 0.08);
  for (let i = 0; i < 260; i++) {
    const u = random();
    const c: V3 = [0.4 + (random() - 0.35) * 3.6 * (1 - u * 0.4), 4.9 - u * 2.2 + (random() - 0.5) * 0.7, 0.12 + random() * 0.5 * (1 - u * 0.5)];
    const r = 0.1 + random() * 0.09, a = random() * 6.3;
    const [p, q] = [Math.cos(a) * r, Math.sin(a) * r];
    s.quad({ color: random() < 0.6 ? pick([0x9c2458, 0xb03468, 0x86204e], random) : 0x2f4a20, kind: KIND.leaf, gloss: 0.2 }, [c[0] - p, c[1] - q * 0.6, c[2]], [c[0] + q, c[1] - r * 0.8, c[2] + 0.05], [c[0] + p, c[1] + q * 0.6, c[2]], [c[0] - q, c[1] + r * 0.8, c[2] + 0.05]);
  }
}

/** The lantern maker's place by the canal: bench, frames without silk, rolls of silk, paste pot, his lamp. */
function maker(s: Shape): void {
  const era = 0;
  s.at(BENCH.x + 0.35, QUAY, BENCH.z);
  const high = BENCH.y - QUAY;
  s.box({ ...WOOD, color: 0x6a4a30, gloss: 0.25, era }, -1.0, high - 0.05, -0.36, 1.0, high, 0.36);
  for (const [x, z] of [[-0.92, -0.28], [0.92, -0.28], [-0.92, 0.28], [0.92, 0.28]] as const) s.box(WOOD, x - 0.04, 0, z - 0.04, x + 0.04, high - 0.05, z + 0.04, 'tb');
  s.box(WOOD, -0.9, 0.2, -0.25, 0.9, 0.23, 0.25);
  // bamboo splints, scissors of iron, a paste pot, rolled silk
  for (let i = 0; i < 9; i++) s.bar(BAMBOO, [-0.92 + i * 0.012, high + 0.012 + (i % 3) * 0.008, -0.3], [-0.86 + i * 0.016, high + 0.012 + (i % 2) * 0.01, 0.22], 0.008);
  s.turned({ color: 0x7a8a80, gloss: 0.7 }, [[0.05, 0], [0.065, 0.05], [0.05, 0.085], [0.045, 0.085], [0, 0.03]], -0.62, high, -0.2, 28);
  s.bar(BAMBOO, [-0.62, high + 0.04, -0.2], [-0.56, high + 0.18, -0.26], 0.009);
  for (const [i, c] of [0xa8301c, 0xd8a83a, 0x3f7a5a].entries()) s.add({ color: c, kind: KIND.cloth, gloss: 0.6 }, new THREE.CylinderGeometry(0.035, 0.035, 0.42, 10).rotateZ(Math.PI / 2), 0.66, high + 0.035 + (i === 2 ? 0.06 : 0), -0.28 + (i % 2) * 0.075 + (i === 2 ? 0.037 : 0));
  // on the ground beside it: frames of bent bamboo, some already covered
  for (const [x, z, k] of [[1.35, -0.3, 0], [1.62, 0.25, 1], [1.5, -0.85, 2]] as const) {
    if (k === 1) bulb(s, x, 0.52, z, 0xc8452a, 1.1, 2);
    else for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      let last: V3 = [x + Math.cos(a) * 0.05, 0.03, z + Math.sin(a) * 0.05];
      for (const [r, y] of [[0.17, 0.1], [0.23, 0.22], [0.17, 0.34], [0.05, 0.42]] as const) {
        const q: V3 = [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
        s.bar(BAMBOO, last, q, 0.009);
        last = q;
      }
    }
  }
  // a frame of poles that carries his finished lanterns
  for (const x of [0.1, 2.0]) s.bar(BAMBOO, [x, 0, -1.25], [x, 2.55, -1.15], 0.05);
  s.bar(BAMBOO, [-0.1, 2.5, -1.15], [2.2, 2.5, -1.15], 0.04);
  for (let i = 0; i < 5; i++) bulb(s, 0.35 + i * 0.4, 2.45, -1.15, [0xe0a860, 0xc8452a, 0xe8c890, 0xc8452a, 0xe0a860][i]!, 0.95, 2, i % 2 === 1);
  s.at(BENCH.x + 1.75, QUAY + 0.1, BENCH.z - 2.1, -1.0);
  person(s, 'man', 77, true, 3);
  s.at(BENCH.x + 3.6, QUAY, BENCH.z - 4.2, -0.9);
  person(s, 'woman', 81, false, 3);
}

/** Everything that stands about in the streets. */
export async function things(s: Shape, strings: readonly (readonly [THREE.Vector3, THREE.Vector3, number])[], breathe: () => Promise<void>): Promise<void> {
  const random = rng(12);
  const cord: Paint = { color: 0x1a1613, era: 1 };
  s.at();
  for (const [i, [a, b, sag]] of strings.entries()) {
    rope(s, cord, [a.x, a.y, a.z], [b.x, b.y, b.z], sag, 0.014);
    if (i % 12 === 11) await breathe();
  }
  for (const [x, z] of POLES) s.at(x, QUAY, z).bar({ color: 0x5a5348, kind: KIND.timber, era: 1 }, [0, 0, 0], [0, 4.7, 0], 0.13);
  for (const [x, z] of OLD_POLES) {
    s.at(x, QUAY, z, x).bar({ ...BAMBOO, era: 2 }, [0, 0, 0.12], [0, 2.7, 0.04], 0.05);
    s.bar({ ...BAMBOO, era: 2 }, [0, 2.55, 0.2], [0, 2.4, -0.12], 0.025);
  }
  await breathe();

  // in front of the houses along the walk: stands, tables, bicycles, jars with plants
  for (const h of HOUSES) {
    if (!h.near || Math.hypot(h.x + 62, h.z - 44) > 92) continue;
    const at = (x: number, out: number): [number, number] => [h.x + x * Math.cos(h.turn) + out * Math.sin(h.turn), h.z - x * Math.sin(h.turn) + out * Math.cos(h.turn)];
    const r = random();
    const x = (random() - 0.5) * (h.wide - 3);
    if (r < 0.2) lanternStand(s, ...at(x, 1.35), h.turn, h.seed);
    else if (r < 0.52) for (const k of [-1.1, 1.1]) table(s, ...at(x + k, 1.5), h.turn + random() * 0.3, h.seed + k);
    else if (r < 0.7) { bicycle(s, ...at(x, 1.15), h.turn + 1.35); if (random() < 0.5) bicycle(s, ...at(x + 0.6, 1.2), h.turn + 1.45); }
    for (const k of [-1, 1]) if (random() < 0.6) {
      const [px, pz] = at((k * h.wide) / 2 - k * 0.35, 0.85);
      s.at(px, QUAY, pz, random() * 6);
      s.turned({ color: pick([0x6a3a24, 0x3a5a5c, 0x7a6a50], random), gloss: 0.5 }, [[0.13, 0], [0.24, 0.2], [0.25, 0.34], [0.2, 0.4], [0.17, 0.38], [0, 0.36]], 0, 0, 0, 12);
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4, l = 0.35 + random() * 0.4;
        s.quad({ color: pick([0x2c4a20, 0x3a5a2a, 0x25401c], random), kind: KIND.leaf, gloss: 0.5 }, [0, 0.36, 0], [Math.cos(a + 0.2) * l * 0.5, 0.45 + l * 0.6, Math.sin(a + 0.2) * l * 0.5], [Math.cos(a) * l, 0.4 + l * 0.7, Math.sin(a) * l], [Math.cos(a - 0.2) * l * 0.5, 0.42 + l * 0.55, Math.sin(a - 0.2) * l * 0.5]);
      }
    }
    if ((h.kind === 'balcony' || h.kind === 'french') && random() < 0.62) bougainvillea(s, h, random() < 0.5 ? -1 : 1, h.seed);
    await breathe();
  }

  candleSeller(s, -80.6, 32.4, 0.4, 501);
  await breathe();
  candleSeller(s, -30.5, 61.8, 0.5, 502);
  await breathe();
  candleSeller(s, -93.4, 30.4, 0.3, 503);
  for (const [x, z] of [[-35.5, 51.4], [-60.4, 38.4]] as const) {
    await breathe();
    gable(s, x, z, 1.093);
  }
  await breathe();
  // along the edge of the quay: benches of stone with rows of paper lanterns for sale, jars, baskets
  for (const [ax, az, bx, bz, n] of [[20, 87.5, -41.2, 60.4, 8], [-41.2, 60.4, -98.4, 30.6, 9]] as const) for (let i = 0; i < n; i++) {
    const t = (i + 0.35 + random() * 0.3) / n, l = Math.hypot(bx - ax, bz - az);
    const [nx, nz] = [-(bz - az) / l, (bx - ax) / l];
    const [x, z] = [ax + (bx - ax) * t + nx * 0.95, az + (bz - az) * t + nz * 0.95];
    if (Math.hypot(x + 55.6, z - 50.5) < 5 || !onLand(x, z)) continue;
    const e = 1;
    if (ax < 0 && i % 3 === 2) {
      cart(s, x + nx * 0.1, z + nz * 0.1, Math.atan2(nx, nz), i + 40);
      await breathe();
      continue;
    }
    s.at(x, QUAY, z, Math.atan2(-nx, -nz));
    if (i % 3 !== 1) {
      s.box({ color: 0x8a8373, kind: KIND.stone, era: e }, -0.9, 0.36, -0.22, 0.9, 0.46, 0.22);
      for (const k of [-0.65, 0.65]) s.box({ color: 0x8a8373, kind: KIND.stone, era: e }, k - 0.12, 0, -0.16, k + 0.12, 0.36, 0.16, 'tb');
      for (let k = 0; k < 7; k++) if (random() < 0.85) s.turned({ color: [0xe8a04a, 0xe06a4a, 0xe8c870, 0xd86a8a, 0x7ab088][Math.floor(random() * 5)]!, kind: KIND.silk, glow: 1.9, era: e }, [[0.05, 0], [0.075, 0.02], [0.09, 0.1], [0.085, 0.15]], -0.75 + k * 0.25, 0.46, (random() - 0.5) * 0.2, 10);
    } else {
      s.turned({ color: 0x9a7a48, kind: KIND.cloth, era: e }, [[0.2, 0], [0.3, 0.2], [0.31, 0.34], [0, 0.28]], -0.4, 0, 0, 14);
      for (let k = 0; k < 9; k++) s.add({ color: pick([0xc07a24, 0x7a8a34, 0xb0402c], random), era: e }, new THREE.SphereGeometry(0.07, 7, 5), -0.4 + (random() - 0.5) * 0.36, 0.33, (random() - 0.5) * 0.36);
      s.turned({ color: 0x3a5a5c, gloss: 0.6, era: e }, [[0.15, 0], [0.27, 0.22], [0.27, 0.36], [0.2, 0.46], [0, 0.42]], 0.45, 0, 0, 16);
      for (let k = 0; k < 14; k++) {
        const a = k * 2.4, r = 0.4 + random() * 0.45;
        s.quad({ color: pick([0x2c4a20, 0x3a5a2a], random), kind: KIND.leaf, gloss: 0.5, era: e }, [0.45, 0.42, 0], [0.45 + Math.cos(a + 0.2) * r * 0.5, 0.5 + r * 0.7, Math.sin(a + 0.2) * r * 0.5], [0.45 + Math.cos(a) * r, 0.45 + r * 0.8, Math.sin(a) * r], [0.45 + Math.cos(a - 0.2) * r * 0.5, 0.48 + r * 0.6, Math.sin(a - 0.2) * r * 0.5]);
      }
    }
    await breathe();
  }
  // people who sit on the edge of the quay, their candles in front of them, before they set them on the water
  for (const [ax, az, bx, bz, n] of [[20, 87.5, -41.2, 60.4, 22], [-41.2, 60.4, -98.4, 30.6, 24]] as const) for (let i = 0; i < n; i++) {
    const t = (i + 0.2 + random() * 0.6) / n, l = Math.hypot(bx - ax, bz - az);
    const [nx, nz] = [-(bz - az) / l, (bx - ax) / l];
    const [x, z] = [ax + (bx - ax) * t + nx * 0.36, az + (bz - az) * t + nz * 0.36];
    if (random() < 0.22 || Math.abs(x + 57.5) < 3.4 || Math.hypot(x + 46, z - 57.9) < 2 || Math.hypot(x + 81, z - 39.7) < 2 || Math.hypot(x + 31, z - 64) < 3.6) continue;
    const turn = Math.atan2(-nx, -nz) + (random() - 0.5) * 0.7;
    s.at(x, QUAY + 0.09, z, turn);
    person(s, 'guest', 700 + i + (ax < 0 ? 50 : 0), true, 1);
    if (random() < 0.8) s.turned({ color: pick([0xe8a04a, 0xe06a4a, 0xe8c870, 0xd86a8a], random), kind: KIND.silk, glow: 2, era: 1 }, [[0.05, 0], [0.07, 0.015], [0.085, 0.08], [0.08, 0.12]], (random() - 0.5) * 0.5, 0, 0.5, 10);
    await breathe();
  }
  // bicycles leant together, baskets of lanterns, tables in the middle distance
  for (const [x, z, k] of [[-43.2, 54.2, 0], [-66.8, 41.4, 1], [-75.6, 36.8, 0], [-84.8, 32.2, 1], [-31.2, 60.2, 1], [-2.5, 71, 0], [8, 77.6, 1], [-14, 66, 1]] as const) {
    if (k === 0) for (let i = 0; i < 4; i++) bicycle(s, x + i * 0.42, z + i * 0.2, 2.05 + (random() - 0.5) * 0.12);
    else {
      table(s, x, z, 0.5 + random(), Math.round(x * 3 + 900));
      s.at(x + 1.5, QUAY, z + 0.7);
      s.turned({ color: 0x9a7a48, kind: KIND.cloth, era: 1 }, [[0.24, 0], [0.36, 0.2], [0.38, 0.34], [0, 0.26]], 0, 0, 0, 14);
      for (let i = 0; i < 6; i++) s.turned({ color: SILKS[(i * 3 + 1) % 8]!, kind: KIND.silk, glow: 1.3, era: 1 }, [[0.03, 0], [0.11, 0.05], [0.12, 0.13], [0.03, 0.2]], Math.cos(i * 1.05) * 0.2, 0.3 + (i % 2) * 0.08, Math.sin(i * 1.05) * 0.2, 9);
    }
    await breathe();
  }
  // landings, with somebody who sets a candle on the water
  for (const [x, z, turn] of [[-46, 57.9, 0.48], [-81, 39.7, 0.48], [-26, 67.1, 0.42]] as const) {
    steps(s, x, z, turn, 2.6);
    s.at(x + Math.sin(turn) * 1.2 + 0.5, 0.53, z + Math.cos(turn) * 1.2, turn);
    person(s, 'guest', 520 + Math.round(-x), true, 1);
    await breathe();
  }
  await breathe();
  maker(s);
  await breathe();

  // trees along the water, palms on both banks, gardens behind
  for (const [x, z, high, wide] of [[-90.5, 28.4, 5, 3.6], [-15, 67.6, 5.6, 4.4], [18, 82, 6, 5], [44, 86.4, 6, 5], [-114.6, 22.2, 4.6, 3], [-132, 25.6, 5.6, 4.4], [-160, 17.4, 6, 5], [-100, 88, 6, 5], [-120, 82, 6.4, 5], [-140, 75.6, 6, 5], [-40, 99.4, 5.6, 4.4], [-22, 105.6, 6, 5], [4, 115.4, 6, 5], [30, 124.6, 6.4, 5], [-172, 65, 7, 6], [-196, 60.4, 7, 6]] as const) {
    tree(s, x, z, high, wide, Math.round(x * 7 + 3000));
    await breathe();
  }
  for (const [x, z, high] of [[-103.8, 90, 8], [-81, 93.6, 9], [-28, 103.6, 8.4], [16, 119.4, 9.4], [50, 133, 8.6], [-150, 72.4, 9], [-184, 62, 9.6], [-210, 60, 8], [-196, 6, 8.4], [76, 92.4, 8.4], [-122, -18, 8.8], [-84.6, -14, 8]] as const) palm(s, x, z, high, Math.round(x + 900));
  await breathe();
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2 + random() * 0.05, r = 150 + random() * 85;
    const [x, z] = [-62 + Math.cos(a) * r, 52 + Math.sin(a) * r];
    if (!onLand(x, z) || !onLand(x + 4, z + 4) || !onLand(x - 4, z - 4)) continue;
    if (random() < 0.35) palm(s, x, z, 9 + random() * 5, i + 50);
    else tree(s, x, z, 8 + random() * 5, 7 + random() * 4, i + 200, false);
    await breathe();
  }
}

// ------------------------------------------------------------------ signs

/**
 * Every written word of the place. The shops are invented:
 *  Lụa Mây = Cloud Silk · Trà Hiên Mưa = Rain Porch Tea · Đèn Lồng Bến Trăng = Moon Landing Lanterns
 *  Quán Gió Sông = River Wind Eating House · Chúc Mừng Năm Mới = Happy New Year
 */
export const WORDS = ['Lụa Mây', 'Trà Hiên Mưa', 'Đèn Lồng Bến Trăng', 'Quán Gió Sông', 'Chúc Mừng Năm Mới'] as const;
export function signs(space: HoiAnSpace): THREE.Mesh {
  const [W, H] = [1024, 640];
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  WORDS.forEach((w, i) => {
    g.strokeStyle = '#0f0';
    g.lineWidth = 5;
    g.strokeRect(10, i * 128 + 10, W - 20, 108);
    g.font = '600 74px "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif';
    g.fillStyle = '#f00';
    g.fillText(w, W / 2, i * 128 + 66, W - 70);
  });
  const map = new THREE.CanvasTexture(c);
  map.flipY = false;
  map.anisotropy = 8;
  const pos: number[] = [], nor: number[] = [], st: number[] = [], index: number[] = [];
  const put = (x: number, y: number, z: number, turn: number, wide: number, word: number): void => {
    const [s, k] = [Math.sin(turn), Math.cos(turn)];
    const high = wide / 8;
    const n = pos.length / 3;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      pos.push(x + (i * wide * k) / 2, y + (j * high) / 2, z - (i * wide * s) / 2);
      nor.push(s, 0, k);
      st.push(i * 0.5 + 0.5, (word * 128 + (j < 0 ? 126 : 2)) / H);
    }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const on = (seed: number, word: number, y: number, out: number, wide = 3): void => {
    const h = HOUSES.find((o) => o.seed === seed);
    if (h) put(h.x + Math.sin(h.turn) * out, QUAY + y, h.z + Math.cos(h.turn) * out, h.turn, Math.min(wide, h.wide * 0.8), word);
  };
  on(1300, 0, 3.0, 1.14); on(1400, 3, 3.0, 1.14); on(1402, 2, 3.0, 1.14, 3.6); on(1204, 1, 3.0, 1.14); on(1801, 1, 3.0, 1.14); on(1901, 3, 3.0, 1.14); on(1502, 0, 3.0, 1.14); on(2303, 3, 3, 1.14); on(2206, 0, 3, 1.14);
  // a cloth over the head of the bridge
  put(-55.2, QUAY + 4.0, 49.2, -0.6, 5.6, 4);
  put(-55.3, QUAY + 4.0, 49.3, -0.6 + Math.PI, 5.6, 4);
  const geo = new THREE.BufferGeometry();
  for (const [name, list, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', st, 2]] as const) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), n));
  geo.setIndex(index);
  const m = new THREE.MeshBasicNodeMaterial();
  m.positionNode = Fn(() => { const u = space.grown(positionGeometry); return space.timed(vec3(positionGeometry.x, positionGeometry.y.mul(u), positionGeometry.z), float(1)); })();
  m.colorNode = Fn(() => {
    const t = texture(map, uv()).toVar();
    const cloth = step(512 / H, uv().y);
    const board = mix(vec3(0.05, 0.024, 0.013), vec3(0.26, 0.022, 0.014), cloth);
    const gold = vec3(0.95, 0.62, 0.22);
    const c2 = mix(board, gold, t.r.max(t.g.mul(0.6)));
    return vec4(space.light(positionWorld, normalWorld, c2).add(gold.mul(t.r).mul(0.42).mul(space.power)), 1);
  })();
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'signs';
  return mesh;
}

/** The silk lantern that stands over the glass. Its maker draws it up on a cord, and there is a world under it. */
export class Shell {
  readonly mesh: THREE.Mesh;
  private readonly up = uniform(0);
  constructor(space: HoiAnSpace) {
    const g = new THREE.LatheGeometry(([[0.2, 0.0], [0.235, 0.06], [0.262, 0.16], [0.25, 0.28], [0.19, 0.39], [0.1, 0.46], [0.07, 0.48]] as const).map(([r, y]) => new THREE.Vector2(r, y)), 32);
    const cord = new THREE.CylinderGeometry(0.004, 0.004, 1.6, 4).translate(0, 1.28, 0);
    const n = g.attributes.position!.count;
    const pos = [...(g.attributes.position!.array as Float32Array), ...(cord.attributes.position!.array as Float32Array)];
    const nor = [...(g.attributes.normal!.array as Float32Array), ...(cord.attributes.normal!.array as Float32Array)];
    const st = [...(g.attributes.uv!.array as Float32Array), ...new Array<number>(cord.attributes.position!.count).fill(0).flatMap(() => [0, 3])];
    const all = new THREE.BufferGeometry();
    all.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    all.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
    all.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(st), 2));
    all.setIndex([...g.index!.array, ...Array.from(cord.index!.array, (i) => i + n)]);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.positionNode = Fn(() => {
      const p = positionGeometry;
      const sway = sin(space.time.mul(1.1)).mul(this.up).mul(0.02);
      return vec3(p.x.add(BENCH.x).add(sway.mul(p.y.sub(1.4))), p.y.add(BENCH.y + 0.004).add(this.up.mul(0.56)).mul(space.grown(vec3(BENCH.x, 0, BENCH.z))), p.z.add(BENCH.z));
    })();
    m.colorNode = Fn(() => {
      const t = uv();
      const face: N = abs(dot(normalWorld, normalize(cameraPosition.sub(positionWorld))));
      const rib = smoothstep(0, 0.07, abs(fract(t.x.mul(16)).sub(0.5)).oneMinus().sub(0.5)).mul(0.5).add(0.5);
      const silk = mix(vec3(0.62, 0.075, 0.035), vec3(1, 0.42, 0.14), pow(face, 1.6).mul(0.5)).mul(pow(face, 1.4).mul(1.1).add(0.35)).mul(rib);
      return vec4(mix(silk.mul(space.lit(positionWorld, float(0.2))).mul(space.power).add(vec3(0.012, 0.003, 0.002)), vec3(0.03, 0.02, 0.012), step(2, t.y)), 1);
    })();
    this.mesh = new THREE.Mesh(all, m);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'lantern over the glass';
  }
  /** 0 = standing over the glass, 1 = drawn up. */
  open(k: number): void {
    this.up.value = k;
  }
}
