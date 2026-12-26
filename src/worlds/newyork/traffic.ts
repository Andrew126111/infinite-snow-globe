import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng } from '../../core/math';
import { breathe } from '../../core/slices';
import { STREET, type StreetSpace, TOWER } from '../street/space';
import { lampWidth } from './font';
import { groundAt } from './kerbside';
import { Kit, type Paint, words } from './kit';

type Ring = [number, number, number][];

/** An ordinary yellow cab, nobody's brand. The front points along +z; it stands on y = 0. */
async function taxi(kit: Kit): Promise<void> {
  const yellow: Paint = { color: 0xe0a200, rough: 0.28, snow: 0.45 };
  const black: Paint = { color: 0x08090a, rough: 0.5 };
  const rubber: Paint = { color: 0x0c0c0d, rough: 0.9 };
  const chrome: Paint = { color: 0x6d7075, rough: 0.25 };
  const glass: Paint = { color: 0x0a0d11, rough: 0.07 };
  const across = (w: number, z: number, bottom: number, top: number): Ring => {
    const half: [number, number][] = [[0.9, bottom], [1, bottom + 0.12], [1.012, (bottom + top) / 2], [0.985, top - 0.1], [0.93, top - 0.02], [0.8, top + 0.012], [0.4, top + 0.035], [0, top + 0.04]];
    return [...half.map(([k, y]) => [k * w, y, z] as [number, number, number]), ...half.slice(0, -1).reverse().map(([k, y]) => [-k * w, y, z] as [number, number, number])];
  };
  // body: nose, bonnet, doors, boot
  kit.skin(yellow, ([[0.6, 2.5, 0.42, 0.6], [0.78, 2.46, 0.3, 0.7], [0.87, 2.3, 0.25, 0.77], [0.915, 1.9, 0.23, 0.84], [0.93, 1.2, 0.22, 0.91], [0.935, 0.8, 0.22, 0.95], [0.935, -0.9, 0.22, 0.98], [0.93, -1.7, 0.23, 1.0], [0.9, -2.2, 0.28, 0.97], [0.83, -2.42, 0.34, 0.92], [0.7, -2.5, 0.44, 0.8]] as const).map(([w, z, b, t]) => across(w, z, b, t)));
  // the glass house, and the roof on top of it
  const cabin = (z: number, w: number, y: number, top: number): Ring => [[0.85, y, z], [(0.85 + w) / 2 + 0.03, (y + top) / 2, z], [w, top - 0.03, z], [w * 0.8, top, z], [0, top + 0.02, z], [-w * 0.8, top, z], [-w, top - 0.03, z], [-(0.85 + w) / 2 - 0.03, (y + top) / 2, z], [-0.85, y, z]];
  kit.skin(glass, [cabin(1.0, 0.8, 0.9, 0.93), cabin(0.32, 0.66, 0.92, 1.4), cabin(0.05, 0.64, 0.93, 1.45), cabin(-0.8, 0.64, 0.95, 1.46), cabin(-1.2, 0.66, 0.96, 1.41), cabin(-1.85, 0.8, 0.95, 0.99)]);
  kit.add(new RoundedBoxGeometry(1.32, 0.07, 1.72, 2, 0.034), { ...yellow, snow: 1.3 }, 0, 1.45, -0.42);
  for (const s of [-1, 1]) {
    await breathe();
    for (const [a, b] of [[[0.86, 0.93, 0.98], [0.655, 1.43, 0.3]], [[0.865, 0.95, -0.36], [0.665, 1.44, -0.38]], [[0.86, 0.97, -1.8], [0.66, 1.43, -1.18]]] as const) kit.bar(yellow, [a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], 0.036);
    for (const z of [1.52, -1.5]) {
      kit.add(new THREE.CylinderGeometry(0.4, 0.4, 0.02, 26), black, s * 0.932, 0.36, z, [0, 0, Math.PI / 2]);
      kit.add(new THREE.CylinderGeometry(0.33, 0.33, 0.21, 26), rubber, s * 0.85, 0.33, z, [0, 0, Math.PI / 2]);
      kit.add(new THREE.CylinderGeometry(0.19, 0.2, 0.02, 18), chrome, s * 0.96, 0.33, z, [0, 0, Math.PI / 2]);
    }
    await breathe();
    // checkers along the doors, and the lines between them
    for (let i = 0; i < 44; i++) kit.box(black, 0.004, 0.045, 0.045, s * 0.945, 0.72 + (i % 2) * 0.045, 0.98 - i * 0.045);
    for (const z of [0.86, -0.36, -1.28]) kit.box(black, 0.006, 0.52, 0.008, s * 0.944, 0.58, z);
    for (const z of [-0.2, -1.12]) kit.box(chrome, 0.03, 0.022, 0.15, s * 0.95, 0.84, z);
    kit.add(new RoundedBoxGeometry(0.17, 0.13, 0.1, 2, 0.03), yellow, s * 1.02, 1.0, 0.72);
    // lamps
    kit.add(new RoundedBoxGeometry(0.34, 0.13, 0.12, 2, 0.04), { color: 0xffffff, rough: 0.1, glow: 0xffe2b8, power: 3.4 }, s * 0.62, 0.63, 2.4);
    kit.add(new RoundedBoxGeometry(0.3, 0.14, 0.1, 2, 0.03), { color: 0x400404, rough: 0.2, glow: 0xff1a08, power: 1.5 }, s * 0.62, 0.75, -2.42);
  }
  await breathe();
  kit.box(black, 0.8, 0.12, 0.04, 0, 0.6, 2.485);
  kit.add(new RoundedBoxGeometry(1.7, 0.16, 0.16, 2, 0.06), black, 0, 0.38, 2.44).add(new RoundedBoxGeometry(1.66, 0.17, 0.16, 2, 0.06), black, 0, 0.42, -2.42);
  kit.box({ color: 0xc9a94a, rough: 0.5 }, 0.32, 0.15, 0.01, 0, 0.58, -2.515);
  // roof sign
  kit.add(new RoundedBoxGeometry(0.62, 0.19, 0.17, 2, 0.05), { color: 0xffffff, glow: 0xffc070, power: 1.5 }, 0, 1.59, -0.3);
  for (const s of [-1, 1]) words(kit, 'TAXI', 0.02, { color: 0x050505 }, 0, 1.59, -0.3 + s * 0.088, s > 0 ? 0 : Math.PI);
  kit.shade(2.4, 5.6).pool(0xffd8a0, 0.5, 3.4, 6.5, 0, 0.16, 5.2).pool(0xff2a10, 0.22, 2.6, 2.2, 0, 0.16, -3.3);
}

/** A steel cart with an umbrella, a lamp and something hot. It faces +z. */
function cart(kit: Kit, name: string, cloth: readonly [number, number]): void {
  const steel: Paint = { color: 0x8d9296, rough: 0.27 };
  kit.add(new RoundedBoxGeometry(2, 0.78, 0.92, 2, 0.03), steel, 0, 0.72, 0);
  kit.box({ color: cloth[0], rough: 0.7 }, 1.9, 0.42, 0.02, 0, 0.72, 0.468);
  words(kit, name, 1.6 / Math.max(lampWidth(name), 30), { color: 0xffffff, glow: 0xffd9a0, power: 2.4 }, 0, 0.72, 0.482);
  for (const s of [-1, 1]) {
    kit.add(new THREE.CylinderGeometry(0.27, 0.27, 0.06, 20), { color: 0x101010, rough: 0.8 }, s * 0.6, 0.27, 0.42, [Math.PI / 2, 0, 0]);
    kit.bar(steel, [s * 0.94, 1.1, 0.4], [s * 0.94, 1.62, 0.4], 0.014).bar(steel, [s * 0.94, 1.1, -0.4], [s * 0.94, 1.62, -0.4], 0.014);
  }
  kit.add(new RoundedBoxGeometry(2.02, 0.05, 0.94, 1, 0.02), { ...steel, snow: 0.9 }, 0, 1.64, 0);
  kit.box({ color: 0xffffff, glow: 0xffb060, power: 3.2 }, 1.7, 0.03, 0.05, 0, 1.6, 0.28);
  // trays: buns, pretzels, foil
  const random = rng(name.length);
  for (let i = 0; i < 26; i++) kit.add(new THREE.SphereGeometry(0.06 + random() * 0.025, 8, 6).scale(1.25, 0.7, 1), { color: [0x9a5a22, 0xb87430, 0x7a3f16, 0xc99a55][i % 4]!, rough: 0.5 }, -0.85 + (i % 13) * 0.14, 1.15 + (i > 12 ? 0.06 : 0), 0.22 - Math.floor(i / 13) * 0.17);
  kit.add(new THREE.CylinderGeometry(0.17, 0.17, 0.26, 20), steel, -0.6, 1.24, -0.26).add(new THREE.CylinderGeometry(0.14, 0.14, 0.2, 20), steel, 0.15, 1.2, -0.28);
  // umbrella
  kit.bar(steel, [0.72, 1.1, -0.1], [0.72, 2.5, -0.1], 0.018);
  for (let i = 0; i < 10; i++) kit.add(new THREE.ConeGeometry(1.3, 0.46, 3, 1, true, (i / 10) * Math.PI * 2, Math.PI / 5), { color: cloth[i % 2]!, rough: 0.85, snow: 0.8 }, 0.35, 2.42, 0);
  kit.shade(2.4, 1.5).pool(0xffa050, 0.62, 4.6, 4, 0, 0.17, 1.1);
}

/** A low stage in front of the tower: speakers, a frame of tubes with lamps, cases on wheels. */
function stage(kit: Kit): void {
  const dark: Paint = { color: 0x14161a, rough: 0.6, snow: 0.25 };
  const tube: Paint = { color: 0x9a9da2, rough: 0.35 };
  kit.box(dark, 8.6, STAGE.height, 4.6, 0, STAGE.height / 2, 0);
  for (let i = 0; i < 9; i++) kit.box({ color: 0x1d3a5c, rough: 0.8 }, 0.9, 0.86, 0.02, -3.8 + i * 0.95, 0.56, 2.32);
  for (const x of [-4, 4]) for (const z of [-1.9, 1.9]) for (const [dx, dz] of [[-0.15, -0.15], [0.15, -0.15], [0.15, 0.15], [-0.15, 0.15]] as const) kit.bar(tube, [x + dx, STAGE.height, z + dz], [x + dx, 5.6, z + dz], 0.024);
  for (const z of [-1.9, 1.9]) {
    for (const [dy, dz] of [[0, -0.15], [0, 0.15], [0.3, -0.15], [0.3, 0.15]] as const) kit.bar(tube, [-4.2, 5.4 + dy, z + dz], [4.2, 5.4 + dy, z + dz], 0.024);
    for (let x = -4; x < 4; x += 0.5) kit.bar(tube, [x, 5.4, z + 0.15], [x + 0.5, 5.7, z + 0.15], 0.012);
  }
  for (let i = 0; i < 8; i++) {
    const x = -3.5 + i;
    kit.add(new THREE.CylinderGeometry(0.12, 0.16, 0.3, 12), dark, x, 5.18, 1.95, [0.7, 0, 0]);
    kit.add(new THREE.CircleGeometry(0.12, 14), { color: 0xffffff, glow: i % 3 ? 0xffc27a : 0xa9c8ff, power: 9 }, x, 5.05, 2.09, [0.7, 0, 0]);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) kit.box(dark, 0.95, 0.72, 0.7, s * 4.9, 0.36 + i * 0.75, 1.6);
  for (const [x, z] of [[-2.9, -1.2], [2.7, -0.9], [3.3, -1.5]] as const) kit.box({ color: 0x26282c, rough: 0.5 }, 1, 0.75, 0.6, x, STAGE.height + 0.38, z);
  kit.bar(tube, [0, STAGE.height, 1.3], [0, STAGE.height + 1.5, 1.35], 0.014);
  kit.pool(0xffc890, 0.8, 11, 7, 0, 0.18, 4.2).pool(0xffd8b0, 0.9, 8, 4.4, 0, STAGE.height + 0.03, 0);
}
export const STAGE = { z: TOWER.z + 13, height: 1.05 } as const;

/** Where the steam of the old pipes under the road is led over everybody's head. */
export const STACKS = [new THREE.Vector3(-3.0, 0, -47), new THREE.Vector3(-1.7, 0, -88)] as const;
/** An orange and white pipe, taller than a van. */
function stack(kit: Kit): void {
  for (let i = 0; i < 6; i++) kit.add(new THREE.CylinderGeometry(0.29, 0.29, 0.38, 22, 1, true), { color: i % 2 ? 0xd2d0c8 : 0xd8480f, rough: 0.55 }, 0, 0.42 + i * 0.38, 0);
  kit.add(new THREE.CylinderGeometry(0.31, 0.31, 0.05, 22), { color: 0x2a2a2a }, 0, 2.49, 0).add(new THREE.CylinderGeometry(0.42, 0.5, 0.24, 22), { color: 0xd8480f, rough: 0.6, snow: 1 }, 0, 0.12, 0);
  for (const [x, z] of [[-0.75, 0.75], [0.75, 0.75], [-0.75, -0.75], [0.75, -0.75]] as const) kit.add(new THREE.ConeGeometry(0.15, 0.6, 14), { color: 0xe05210, rough: 0.6, snow: 0.6 }, x, 0.33, z);
  kit.shade(1.6, 1.6);
}

const TAXIS: readonly [side: -1 | 1, z: number][] = [[-1, 13.2], [-1, -12.8], [1, 1.2], [1, -27.4], [-1, -38.4], [1, -53.5], [-1, -97], [1, -100], [1, -106.6], [-1, -128]];
/** z, what it sells and its umbrella. They stand with their backs to the kerb. */
const CARTS: readonly [side: -1 | 1, z: number, name: string, cloth: readonly [number, number]][] = [
  [-1, 18.6, 'PRETZELS', [0xa8231c, 0xd8cdb8]], [-1, -8.6, 'CHESTNUTS', [0x1f4d6b, 0xd9cdb4]], [1, -2.6, 'HOT DOGS', [0xb5321f, 0xd8a53a]], [1, -31, 'COCOA', [0x5a2c1c, 0xd8c6a8]], [-1, -34.6, 'PRETZELS', [0x2a5a3c, 0xd9cdb4]], [-1, -133.8, 'HOT DOGS', [0xa8231c, 0xd8cdb8]],
];

/** Everything that stands in the parking lane or works at the tower. */
export async function traffic(space: StreetSpace): Promise<{ core: THREE.Group; far: THREE.Group; steam: THREE.Vector3[]; busy: (side: number, z: number) => boolean }> {
  const kits = { core: new Kit(), far: new Kit() };
  const random = rng(90);
  const place = (x: number, z: number, turn: number): Kit => {
    const kit = z > -STREET.core ? kits.core : kits.far;
    kit.at.makeRotationY(turn).setPosition(x, 0.03, z);
    return kit;
  };
  const steam: THREE.Vector3[] = [];
  // the right lane drives towards the tower, the left lane comes back
  for (const [side, z] of TAXIS) {
    await taxi(place(side * (3.92 + random() * 0.1), z, (side < 0 ? 0 : Math.PI) + (random() - 0.5) * 0.07));
    await breathe();
  }
  for (const [side, z, name, cloth] of CARTS) {
    const x = side * 4.35;
    cart(place(x, z, -side * Math.PI / 2 + (random() - 0.5) * 0.2), name, cloth);
    steam.push(new THREE.Vector3(x + side * 0.26, groundAt(x, z) + 1.3, z - side * 0.6));
    await breathe();
  }
  for (const s of STACKS) stack(place(s.x, s.z, 0.3));
  stage(place(0, STAGE.z, 0));
  await breathe();
  return {
    core: await kits.core.build(space, false), far: await kits.far.build(space, true), steam,
    busy: (side, z) => TAXIS.some(([s, at]) => s === side && Math.abs(at - z) < 5.6) || CARTS.some(([s, at]) => s === side && Math.abs(at - z) < 4),
  };
}
