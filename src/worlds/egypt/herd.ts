import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { Copies, painted, Sculpt, type Skin, type Spot } from './sculpt';
import type { EgyptSpace } from './space';

type Ground = (x: number, z: number) => number;

/** The camel train walks along this line, west to east, between the camp and the tombs. */
const TRAIN = { from: -140, to: 150, z: -73, speed: 1.05, gap: 5.2, camels: 6 } as const;
const trainZ = (x: number): number => TRAIN.z + Math.sin(x * 0.035) * 3.5;

/** Every animal here stands along +x. A dromedary: 1.9 m at the shoulder, 2.2 m at the hump. */
function camel(resting: boolean): THREE.BufferGeometry {
  const s = new Sculpt();
  const drop = resting ? 0.92 : 0;
  const hair: Skin = { colour: 0xa8784a, tint: 1 };
  const y = (v: number): number => v - drop;
  s.tube([[-1.02, y(1.36), 0, 0.08, 0.1], [-0.9, y(1.4), 0, 0.23, 0.27], [-0.5, y(1.42), 0, 0.33, 0.35], [0, y(1.36), 0, 0.4, 0.42], [0.45, y(1.32), 0, 0.38, 0.43], [0.8, y(1.32), 0, 0.25, 0.35], [0.98, y(1.33), 0, 0.12, 0.2]], hair, 14, 3);
  s.tube([[-0.06, y(1.5), 0, 0.34, 0.6], [-0.06, y(1.82), 0, 0.24, 0.38], [-0.08, y(2.06), 0, 0.13, 0.2], [-0.09, y(2.17), 0, 0.03, 0.05]], hair, 10, 2);
  s.tube([[0.7, y(1.42), 0, 0.2, 0.28], [1.02, y(1.17), 0, 0.16, 0.22], [1.33, y(1.22), 0, 0.125, 0.18], [1.55, y(1.55), 0, 0.105, 0.14], [1.63, y(1.92), 0, 0.095, 0.115], [1.7, y(2.12), 0, 0.09, 0.1]], hair, 10, 3);
  s.tube([[1.58, y(2.16), 0, 0.07, 0.07], [1.7, y(2.2), 0, 0.105, 0.125], [1.88, y(2.17), 0, 0.09, 0.1], [2.06, y(2.08), 0, 0.075, 0.075], [2.2, y(2.03), 0, 0.075, 0.07], [2.25, y(2.0), 0, 0.02, 0.03]], hair, 10, 2);
  for (const side of [-1, 1]) {
    s.tube([[1.63, y(2.24), side * 0.08, 0.02, 0.03], [1.6, y(2.31), side * 0.12, 0.03, 0.02], [1.57, y(2.35), side * 0.13, 0.005, 0.005]], hair, 6, 2);
    s.ball(1.8, y(2.23), side * 0.083, 0.024, 0.02, 0.014, { colour: 0x0b0807, gloss: 1 }, 6);
    // camels pace: both legs of one side go forward together
    const phase = side > 0 ? 0 : 0.5;
    if (resting) {
      s.tube([[0.62, 0.42, side * 0.24, 0.13, 0.17], [0.95, 0.14, side * 0.27, 0.075, 0.09], [0.6, 0.07, side * 0.25, 0.06, 0.06], [0.35, 0.06, side * 0.24, 0.09, 0.05]], hair, 9);
      s.tube([[-0.72, 0.5, side * 0.24, 0.17, 0.25], [-0.25, 0.17, side * 0.33, 0.09, 0.12], [-0.75, 0.08, side * 0.33, 0.06, 0.06], [-1.0, 0.06, side * 0.32, 0.09, 0.05]], hair, 9);
    } else {
      s.tube([[0.6, 1.25, side * 0.2, 0.12, 0.17], [0.6, 0.95, side * 0.21, 0.085, 0.105], [0.62, 0.62, side * 0.2, 0.068, 0.075], [0.6, 0.35, side * 0.2, 0.042, 0.046], [0.6, 0.1, side * 0.2, 0.06, 0.06], [0.65, 0.03, side * 0.2, 0.095, 0.05]], { ...hair, leg: [0.6, 1.25, phase + 0.12] }, 9);
      s.tube([[-0.68, 1.35, side * 0.19, 0.16, 0.24], [-0.58, 0.95, side * 0.22, 0.1, 0.15], [-0.76, 0.62, side * 0.21, 0.052, 0.07], [-0.72, 0.34, side * 0.2, 0.042, 0.045], [-0.68, 0.1, side * 0.2, 0.06, 0.06], [-0.63, 0.03, side * 0.2, 0.09, 0.05]], { ...hair, leg: [-0.68, 1.35, phase] }, 9);
    }
  }
  s.tube([[-1.0, y(1.42), 0, 0.03, 0.03], [-1.1, y(1.2), 0, 0.022, 0.022], [-1.12, y(0.93), 0, 0.045, 0.03], [-1.12, y(0.8), 0, 0.01, 0.01]], { colour: 0x4a2e1a }, 6);
  // saddle: a woven blanket over the hump, a padded seat, two wooden horns, tassels, a halter
  const pos: number[] = [];
  const index: number[] = [];
  const [nx, na] = [8, 16];
  for (let i = 0; i <= nx; i++) {
    const x = -0.62 + (i / nx) * 1.12;
    const top = 1.86 + 0.4 * Math.exp(-(((x + 0.08) / 0.3) ** 2));
    for (let j = 0; j <= na; j++) {
      const a = (j / na) * Math.PI;
      const c = Math.cos(a);
      pos.push(x, y(1.02 + (top - 1.02) * Math.sin(a) ** 0.62), Math.sign(c) * Math.abs(c) ** 0.55 * 0.47);
      if (i < nx && j < na) index.push(i * (na + 1) + j, i * (na + 1) + j + 1, (i + 1) * (na + 1) + j, i * (na + 1) + j + 1, (i + 1) * (na + 1) + j + 1, (i + 1) * (na + 1) + j);
    }
  }
  const blanket = new THREE.BufferGeometry();
  blanket.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  blanket.setIndex(index);
  blanket.computeVertexNormals();
  s.add(blanket, { colour: 0x8a1a1c, weave: 0.75 });
  s.tube([[-0.5, y(1.98), 0, 0.2, 0.09], [-0.1, y(2.32), 0, 0.24, 0.1], [0.32, y(2.02), 0, 0.2, 0.09]], { colour: 0x1c2f5c, weave: 0.35 }, 10);
  for (const x of [-0.46, 0.3]) s.tube([[x, y(1.95), 0, 0.035, 0.035], [x * 1.08, y(2.38), 0, 0.03, 0.03], [x * 1.1, y(2.46), 0, 0.05, 0.05]], { colour: 0x3a2213 }, 8);
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) s.box(-0.56 + i * 0.2, y(0.95), side * 0.475, 0.035, 0.17, 0.03, { colour: i % 2 ? 0xc9962f : 0xd8cfb8 });
  s.tube([[1.93, y(2.05), 0.09, 0.012, 0.012], [1.95, y(2.24), 0, 0.012, 0.012], [1.93, y(2.05), -0.09, 0.012, 0.012]], { colour: 0xa02020 }, 5);
  return s.geometry();
}

/** A small Egyptian horse, 1.5 m at the withers, saddled or in harness. */
function horse(): THREE.BufferGeometry {
  const s = new Sculpt();
  const coat: Skin = { colour: 0x6b3f22, tint: 1 };
  const dark: Skin = { colour: 0x17100c };
  s.tube([[-0.88, 1.2, 0, 0.09, 0.14], [-0.72, 1.24, 0, 0.25, 0.28], [-0.35, 1.18, 0, 0.27, 0.3], [0.1, 1.13, 0, 0.28, 0.32], [0.45, 1.17, 0, 0.23, 0.33], [0.68, 1.2, 0, 0.12, 0.2]], coat, 12, 3);
  s.tube([[0.42, 1.26, 0, 0.15, 0.3], [0.72, 1.46, 0, 0.1, 0.22], [0.92, 1.66, 0, 0.08, 0.15], [0.98, 1.75, 0, 0.07, 0.1]], coat, 10, 3);
  s.tube([[0.92, 1.77, 0, 0.06, 0.08], [1.06, 1.7, 0, 0.09, 0.135], [1.22, 1.54, 0, 0.065, 0.095], [1.36, 1.39, 0, 0.058, 0.068], [1.41, 1.33, 0, 0.02, 0.03]], coat, 10, 3);
  s.tube([[0.95, 1.86, 0, 0.03, 0.05], [0.72, 1.66, 0, 0.04, 0.11], [0.45, 1.47, 0, 0.03, 0.07]], dark, 8, 4);
  s.tube([[-0.88, 1.32, 0, 0.04, 0.04], [-1.02, 1.05, 0, 0.07, 0.06], [-1.03, 0.65, 0, 0.05, 0.05], [-1.02, 0.5, 0, 0.01, 0.01]], dark, 8);
  for (const side of [-1, 1]) {
    s.tube([[0.96, 1.81, side * 0.05, 0.025, 0.03], [0.98, 1.93, side * 0.06, 0.006, 0.006]], coat, 6, 2);
    s.tube([[0.42, 1.1, side * 0.15, 0.1, 0.15], [0.44, 0.78, side * 0.15, 0.058, 0.07], [0.44, 0.48, side * 0.15, 0.04, 0.045], [0.45, 0.15, side * 0.15, 0.036, 0.04], [0.49, 0.03, side * 0.15, 0.058, 0.065]], { ...coat, leg: [0.42, 1.1, side > 0 ? 0 : 0.5] }, 8);
    s.tube([[-0.66, 1.14, side * 0.15, 0.13, 0.2], [-0.56, 0.84, side * 0.16, 0.08, 0.11], [-0.74, 0.52, side * 0.15, 0.04, 0.058], [-0.7, 0.16, side * 0.15, 0.036, 0.04], [-0.66, 0.03, side * 0.15, 0.058, 0.065]], { ...coat, leg: [-0.66, 1.14, side > 0 ? 0.5 : 0] }, 8);
  }
  s.tube([[-0.3, 1.47, 0, 0.2, 0.05], [-0.05, 1.44, 0, 0.22, 0.06], [0.2, 1.5, 0, 0.17, 0.05]], { colour: 0x4a2412, gloss: 0.4 }, 10);
  s.tube([[-0.38, 1.4, 0, 0.27, 0.08], [0.22, 1.4, 0, 0.26, 0.08]], { colour: 0x8a1a1c, weave: 0.6 }, 12);
  return s.geometry();
}

/** A hantour, the open carriage that works around the pyramids. The horse stands in front of it. */
function carriage(): THREE.BufferGeometry {
  const s = new Sculpt();
  const wood: Skin = { colour: 0x1a2f28, tint: 1, gloss: 0.35 };
  const iron: Skin = { colour: 0x181614, gloss: 0.6 };
  for (const [x, r] of [[-2.9, 0.62], [-1.5, 0.45]] as const)
    for (const side of [-1, 1]) {
      s.add(new THREE.TorusGeometry(r, 0.035, 6, 28).translate(x, r + 0.03, side * 0.72), iron);
      for (let i = 0; i < 5; i++) s.box(x, r + 0.03, side * 0.72, r * 1.94, 0.035, 0.03, { colour: 0xa8842c }, [0, 0, (i / 5) * Math.PI]);
    }
  s.tube([[-3.35, 1.05, 0, 0.5, 0.16], [-2.9, 0.86, 0, 0.56, 0.26], [-2.3, 0.74, 0, 0.5, 0.14], [-1.8, 0.86, 0, 0.5, 0.12], [-1.35, 1.12, 0, 0.44, 0.08]], wood, 12);
  s.box(-2.95, 1.17, 0, 0.55, 0.16, 0.98, { colour: 0x7a1717, gloss: 0.3 });
  s.box(-3.3, 1.45, 0, 0.12, 0.55, 1.0, { colour: 0x7a1717, gloss: 0.3 }, [0, 0, 0.18]);
  s.box(-1.45, 1.38, 0, 0.42, 0.12, 0.8, { colour: 0x7a1717, gloss: 0.3 });
  // the folded hood
  for (let i = 0; i < 4; i++) s.tube([[-3.38 - i * 0.05, 1.2, -0.52, 0.03, 0.05], [-3.5 - i * 0.08, 1.75 + i * 0.03, -0.4, 0.05, 0.08], [-3.5 - i * 0.08, 1.8 + i * 0.03, 0.4, 0.05, 0.08], [-3.38 - i * 0.05, 1.2, 0.52, 0.03, 0.05]], { colour: 0x141211, gloss: 0.25 }, 7);
  for (const side of [-1, 1]) {
    s.tube([[-1.35, 0.75, side * 0.38, 0.03, 0.03], [-0.2, 0.95, side * 0.36, 0.03, 0.03], [0.55, 1.05, side * 0.32, 0.025, 0.025]], { colour: 0x3a2213 }, 7);
    s.ball(-1.5, 1.2, side * 0.56, 0.07, 0.11, 0.07, { colour: 0xffa040, glow: 2.2 }, 8);
  }
  return s.geometry();
}

/** A boxy four-wheel-drive car, as they wait for visitors on the plateau. */
function jeep(): THREE.BufferGeometry {
  const s = new Sculpt();
  const paint: Skin = { colour: 0xffffff, tint: 1, gloss: 0.7 };
  const black: Skin = { colour: 0x0d0d0e, gloss: 0.15 };
  const glass: Skin = { colour: 0x0a0e12, gloss: 1 };
  // the side view, cut out and given a width; the bevel rounds the edges
  const cut = (points: readonly (readonly [number, number])[], width: number, bevel: number): THREE.BufferGeometry =>
    new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 }).translate(0, 0, -width / 2 + bevel);
  s.add(cut([[-2.25, 0.55], [2.2, 0.55], [2.24, 0.95], [2.1, 1.12], [1.05, 1.2], [-2.28, 1.2]], 1.82, 0.06), paint);
  s.add(cut([[-2.24, 1.15], [1.0, 1.15], [0.5, 1.82], [-2.12, 1.86]], 1.66, 0.07), paint);
  for (const side of [-1, 1]) {
    for (const [a, b] of [[-2.05, -1.3], [-1.2, -0.4], [-0.3, 0.52]] as const) s.box((a + b) / 2, 1.5, side * 0.85, b - a, 0.4, 0.02, glass);
    s.box(0.7, 1.28, side * 1.0, 0.1, 0.16, 0.2, black);
    s.box(0, 0.62, side * 0.93, 2.0, 0.07, 0.14, black);
    s.ball(2.24, 0.93, side * 0.66, 0.05, 0.12, 0.13, { colour: 0xe8e4d8, gloss: 1, glow: 0.25 }, 10);
    s.box(-2.33, 0.98, side * 0.78, 0.03, 0.26, 0.12, { colour: 0xb01010, gloss: 0.8, glow: 0.5 });
    for (const x of [-1.42, 1.4]) {
      s.add(new THREE.CylinderGeometry(0.4, 0.4, 0.26, 22).rotateX(Math.PI / 2).translate(x, 0.4, side * 0.82), black);
      s.add(new THREE.CylinderGeometry(0.21, 0.24, 0.28, 12).rotateX(Math.PI / 2).translate(x, 0.4, side * 0.82), { colour: 0x8f9296, gloss: 0.8 });
    }
  }
  s.box(0.83, 1.5, 0, 0.02, 0.62, 1.42, glass, [0, 0, 0.64]);
  s.box(-2.25, 1.52, 0, 0.02, 0.42, 1.36, glass);
  s.box(2.3, 0.68, 0, 0.16, 0.22, 1.86, black);
  s.box(2.23, 0.93, 0, 0.05, 0.24, 1.02, black);
  s.box(-2.42, 1.0, 0, 0.2, 0.62, 0.62, black);
  // roof rack with bags and a rolled mat
  for (const x of [-1.9, -1, -0.1]) s.box(x, 1.99, 0, 0.05, 0.05, 1.5, black);
  for (const z of [-0.72, 0.72]) s.box(-0.95, 2.05, z, 2.1, 0.04, 0.04, black);
  s.box(-1.4, 2.18, 0.2, 0.7, 0.32, 0.8, { colour: 0x4c5a3c });
  s.tube([[-0.6, 2.13, -0.65, 0.12, 0.12], [-0.6, 2.13, 0.65, 0.12, 0.12]], { colour: 0x8a3a20, weave: 0.6 }, 10);
  return s.geometry();
}

/** A man in a galabeya and a wound headcloth, one hand on a rope. */
function handler(): THREE.BufferGeometry {
  const s = new Sculpt();
  const robe: Skin = { colour: 0x8090a0, tint: 1 };
  const skin: Skin = { colour: 0x6d452c };
  s.tube([[0, 0.05, 0, 0.23, 0.2], [0, 0.4, 0, 0.21, 0.17], [0, 0.95, 0, 0.19, 0.15], [0, 1.3, 0, 0.22, 0.14], [0, 1.45, 0, 0.17, 0.1], [0, 1.52, 0, 0.06, 0.06]], robe, 12, 2);
  s.tube([[0, 1.48, 0, 0.05, 0.05], [0.01, 1.58, 0, 0.055, 0.06], [0.015, 1.66, 0, 0.078, 0.098], [0.01, 1.76, 0, 0.076, 0.092], [0, 1.82, 0, 0.03, 0.04]], skin, 12);
  s.add(new THREE.TorusGeometry(0.085, 0.036, 8, 18).rotateX(Math.PI / 2).translate(0, 1.77, 0), { colour: 0xb9ad95 });
  s.ball(0, 1.785, 0, 0.086, 0.05, 0.082, { colour: 0x9d9180 });
  face(s, 0.015, 1.69, true);
  s.tube([[0.02, 1.47, 0.1, 0.07, 0.05], [0.09, 1.4, 0, 0.05, 0.08], [0.02, 1.47, -0.1, 0.07, 0.05]], { colour: 0x7a2020, weave: 0.4 }, 8);
  for (const side of [-1, 1]) {
    s.tube([[0, 1.4, side * 0.19, 0.07, 0.07], [side > 0 ? 0.04 : -0.03, 1.12, side * 0.26, 0.065, 0.065], [side > 0 ? 0.2 : 0.02, side > 0 ? 1.02 : 0.88, side * 0.22, 0.07, 0.06]], robe, 9);
    s.ball(side > 0 ? 0.26 : 0.03, side > 0 ? 1.03 : 0.83, side * 0.22, 0.045, 0.05, 0.03, skin, 7);
    s.box(0.06, 0.04, side * 0.09, 0.26, 0.08, 0.09, { colour: 0x2a1a10 });
  }
  return s.geometry();
}

/** Eyes, nose, brows and a moustache on a head whose middle is at x, y. */
export function face(s: Sculpt, x: number, y: number, beard: boolean, lean = 0): void {
  const dark: Skin = { colour: 0x120c09 };
  s.ball(x + 0.09, y - 0.005 + lean, 0, 0.02, 0.026, 0.014, { colour: 0x6d452c }, 6);
  for (const side of [-1, 1]) {
    s.ball(x + 0.078, y + 0.024, side * 0.031, 0.009, 0.008, 0.013, dark, 6);
    s.box(x + 0.083, y + 0.046, side * 0.033, 0.012, 0.008, 0.034, dark);
    s.ball(x - 0.01, y, side * 0.078, 0.016, 0.026, 0.01, { colour: 0x6d452c }, 6);
  }
  s.box(x + 0.086, y - 0.036, 0, 0.014, beard ? 0.018 : 0.007, 0.046, beard ? dark : { colour: 0x4a2018 });
  if (beard) s.ball(x + 0.05, y - 0.072, 0, 0.045, 0.032, 0.05, dark, 7);
}

const HAIR = [0xa8784a, 0xc49a68, 0x8a5c36, 0xb58a58, 0x74492a];
const ROBES = [0x2c4770, 0xa39d8e, 0x3a3f46, 0x6a7f92, 0x1f3a34, 0x8a8474];

/** Camels, horses, carriages, cars and the men who lead them. */
export class Herd {
  readonly group = new THREE.Group();
  private readonly walkers: Copies;
  private readonly leaders: Copies;
  private readonly driving: Copies;

  constructor(space: EgyptSpace, private readonly ground: Ground) {
    const random = rng(41);
    const still = painted(space);
    const at = (x: number, z: number, turn: number, colour: number, size = 1): Spot => ({ x, z, turn, colour, size });
    const hair = (i: number): number => HAIR[i % HAIR.length]!;
    this.walkers = new Copies(camel(false), painted(space, 0.72), Array.from({ length: TRAIN.camels }, (_, i) => at(TRAIN.from + i * 10, TRAIN.z, 0, hair(i), 0.96 + random() * 0.1)), ground);
    this.leaders = new Copies(handler(), still, Array.from({ length: TRAIN.camels + 7 }, (_, i) => {
      const spot = ([[22.4, -12.3, 2.4], [27.6, -25.4, 1.1], [37.2, -9.2, 2.9], [-29.2, -26.6, 0.4], [-40.4, -40, -0.4], [49.5, -26, 2.2], [33, -46, 1.2]] as const)[i - TRAIN.camels];
      return spot ? at(spot[0], spot[1], spot[2], ROBES[i % ROBES.length]!) : at(0, 0, 0, ROBES[i % ROBES.length]!);
    }), ground, false);
    const standing: readonly (readonly [number, number, number])[] = [[25.4, -23.6, 2.7], [-31.5, -27.5, 0.5], [46.5, -27.5, 2.0], [-52, -41, -0.7]];
    const lying: readonly (readonly [number, number, number])[] = [[21.8, -16.4, 2.5], [25.4, -13.6, 2.9], [28.3, -17.8, 2.2], [-27.6, -30.4, 0.9], [-24.5, -11.5, -0.3], [-29, -14.2, 0.2], [34.5, -45, 1.7], [3.6, -7.4, 2.6], [-1.5, -45.5, 0.4]];
    const horses: readonly (readonly [number, number, number])[] = [[38.5, -10.5, 2.75], [-41.5, -42, -0.35], [31.4, -34.2, 1.9], [40.5, -44.5, 0.6], [52.5, -31, 2.6]];
    const carts: readonly (readonly [number, number, number])[] = [[38.5, -10.5, 2.75], [-41.5, -42, -0.35], [52.5, -31, 2.6]];
    const cars: readonly (readonly [number, number, number, number])[] = [[28.5, -3.5, 2.0, 0xd8d4c8], [47, -8, 2.5, 0x4a5a3a], [-52.5, -26, 0.3, 0xb8a888], [62, -40, 1.9, 0xe4e2dc], [-20, -61, 0.1, 0x7a1f1a], [41, -57, 2.9, 0xc9c5b8]];
    this.driving = new Copies(jeep(), still, [at(0, 0, 0, 0xddd8cc), at(0, 0, 0, 0x55624a)], ground, false);
    this.group.add(
      this.walkers, this.leaders, this.driving,
      new Copies(camel(false), still, standing.map((p, i) => at(...p, hair(i + 2))), ground),
      new Copies(camel(true), still, lying.map((p, i) => at(...p, hair(i))), ground),
      new Copies(horse(), still, horses.map((p, i) => at(...p, [0x6b3f22, 0xc8c0b4, 0x2e1c12][i % 3]!)), ground, false),
      new Copies(carriage(), still, carts.map((p, i) => at(...p, [0x1a2f28, 0x5a1414, 0x1a2444][i % 3]!)), ground, false),
      new Copies(jeep(), still, cars.map(([x, z, turn, c]) => at(x, z, turn, c)), ground, false),
    );
  }

  update(time: number): void {
    // the train crosses the plateau, then the next one comes out of the dark in the west
    const way = TRAIN.to - TRAIN.from;
    for (let i = 0; i < TRAIN.camels; i++) {
      const put = (who: Copies, ahead: number, aside: number): void => {
        const x = TRAIN.from + ((time * TRAIN.speed + 118 - i * TRAIN.gap + ahead + way * 4) % way);
        const z = trainZ(x) + aside;
        const slope = trainZ(x + 1) - trainZ(x);
        who.put(i, x, this.ground(x, z), z, Math.atan2(-slope, 1));
      };
      put(this.walkers, 0, 0);
      put(this.leaders, 2.35, i % 2 ? 0.9 : -0.8);
    }
    // two cars roll slowly along the wheel tracks behind the camp
    for (let i = 0; i < 2; i++) {
      const x = ((time * 4.6 + i * 96) % 250) - 120;
      const z = -134 - i * 7 + Math.sin(x * 0.03) * 7;
      this.driving.put(i, x, this.ground(x, z), z, Math.atan2(-Math.cos(x * 0.03) * 0.21, 1));
    }
  }
}
