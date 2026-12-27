import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { texture, uv } from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { BED_WALL, IN, type Rooms, TOP, U } from './house';
import { Maker, type Paint } from './maker';
import { DESK, HALL, stairAt, WINDOW } from './plan';
import { SOUVENIRS, souvenirs } from './pictures';
import type { HomeSpace } from './space';
import type { Lights } from './street';
import { books, BRASS, clay, confetti, cup, cushion, drape, frame, hat, OAK, PAPER, stack, STEEL, streamer, type V3, WALNUT } from './things';

/** The lamp on the desk: where its bulb is. */
export const DESK_LAMP = new THREE.Vector3(-10.05, U + 1.12, 2.02);
export const DESK_CUP = new THREE.Vector3(-10.16, DESK.y, 1.72);

export async function upstairs(space: HomeSpace, scope: AssetScope, set: Rooms, glow: Lights, breathe: () => Promise<void>): Promise<THREE.Group> {
  const group = new THREE.Group();
  const hall = space.painted(set.hall), bed = space.painted(set.bedroom);
  const q = rng(812);
  const put = async (k: Maker, m: THREE.Material, name: string): Promise<void> => {
    group.add(await k.build(m, name));
    await breathe();
  };

  // ---------------------------------------------------------------- souvenirs along the stairs
  const h = new Maker();
  const map = scope.own(await souvenirs());
  const art = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 });
  art.colorNode = texture(map, uv()).rgb.mul(0.8);
  space.indoors(art, set.hall);
  const pos: number[] = [], nor: number[] = [], st: number[] = [];
  SOUVENIRS.forEach((_, i) => {
    const x = -16.95 + i * 0.44, w = 0.32 + (i % 3) * 0.02, hh = w * 0.75;
    const y = stairAt(Math.min(x, -13.7), true) + 1.42 + (i % 2) * 0.1, tilt = [0.01, -0.025, 0.015, 0.03, -0.01, 0.02, -0.03, 0.01][i]!;
    frame(h, x, y, IN.north, w + 0.07, hh + 0.07, [WALNUT, BRASS, OAK, { c: 0x23211f, rough: 0.5 }][i % 4]!, tilt, { c: 0xe4dcc8, rough: 0.95 });
    const at = new THREE.Matrix4().makeRotationZ(tilt).setPosition(x, y, IN.north + 0.0072);
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
      const v = new THREE.Vector3((a - 0.5) * w, (b - 0.5) * hh, 0).applyMatrix4(at);
      pos.push(v.x, v.y, v.z);
      nor.push(0, 0, 1);
      st.push(((i % 4) + 0.01 + a * 0.98) / 4, 1 - (Math.floor(i / 4) + 1 - b) / 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(st, 2));
  const pictures = new THREE.Mesh(g, art);
  pictures.name = 'souvenirs';
  group.add(pictures);
  await breathe();
  // landing: a chest, linen, a plant, a paper aeroplane left where it came down
  h.span(OAK, [-12.1, U, IN.north + 0.02], [-10.9, U + 0.5, IN.north + 0.42], 0.008).span({ c: 0x966e46, rough: 0.5, kind: 'wood' }, [-12.13, U + 0.5, IN.north + 0.01], [-10.87, U + 0.53, IN.north + 0.45], 0.006);
  for (let i = 0; i < 4; i++) h.box({ c: [0xd8cdb4, 0x8a9a92, 0xb8683c, 0xe9e2d0][i]!, rough: 1, kind: 'cloth' }, 0.42, 0.05, 0.3, -11.75, U + 0.556 + i * 0.052, IN.north + 0.22, [0, (q() - 0.5) * 0.1, 0], 0.02);
  h.turned({ c: 0x9a5a34, rough: 0.9 }, [[0, 0], [0.09, 0], [0.12, 0.19], [0.125, 0.2], [0.11, 0.2], [0, 0.17]], -11.1, U + 0.53, IN.north + 0.22, 20);
  for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.12 + (i % 4) * 0.05; h.sheet({ c: i % 2 ? 0x2c4a2c : 0x3d5f36, rough: 0.6 }, 2, 8, (u, v) => [-11.1 + Math.cos(a) * r * v + Math.sin(a) * (u - 0.5) * 0.07 * Math.sin(v * Math.PI), U + 0.7 + (0.42 - (i % 4) * 0.06) * v - 0.24 * v * v, IN.north + 0.25 + Math.sin(a) * r * v - Math.cos(a) * (u - 0.5) * 0.07 * Math.sin(v * Math.PI)]); }
  await breathe();
  h.sheet(PAPER, 2, 1, (u, v) => [-12.5 + v * 0.24, U + 0.02 + (Math.abs(u - 0.5) * 2) * 0.05 * (1 - v), -2.7 + (u - 0.5) * 0.16 * (1 - v)]);
  h.sheet({ c: 0x6e2a24, rough: 1, kind: 'cloth' }, 12, 4, (u, v) => [-13.4 + u * 2.4, U + 0.007, -2.75 + v * 0.7]);
  frame(h, -11.5, U + 1.6, IN.north, 0.5, 0.36, WALNUT, 0.01, { c: 0x5f7a82, rough: 0.9, kind: 'cloth' });
  await put(h, hall, 'landing things');

  // ---------------------------------------------------------------- bedroom
  const wood = await scope.textures('wood_table_worn');
  const slab = new Maker();
  slab.box({ c: 0xffffff }, DESK.d, 0.036, DESK.w, DESK.x, DESK.y - 0.018, DESK.z, undefined, 0.006);
  await put(slab, space.scanned(wood, set.bedroom, { size: 0.8, tint: 0xb08c66, rough: 0.8, turn: true }), 'desk top');

  const k = new Maker();
  const D = DESK.y;
  k.span(WALNUT, [DESK.x - 0.31, D - 0.12, DESK.z - 0.8], [IN.front - 0.02, D - 0.036, DESK.z + 0.8]);
  for (const s of [-0.8, 0.8]) for (const x of [DESK.x - 0.29, IN.front - 0.04]) k.bar(WALNUT, [x, U, DESK.z + s], [x, D - 0.036, DESK.z + s * 0.98], 0.018, 0.028, 10);
  for (const z of [-0.36, 0.36]) k.box({ c: 0x6a452b, rough: 0.5, kind: 'wood' }, 0.012, 0.075, 0.62, DESK.x - 0.316, D - 0.08, DESK.z + z, undefined, 0.004).ball(BRASS, 0.013, DESK.x - 0.335, D - 0.08, DESK.z + z);
  await breathe();
  // lamp: foot, two arms, enamel shade, bulb
  const L = DESK_LAMP;
  const enamel: Paint = { c: 0x2f5a50, rough: 0.25 };
  k.turned(enamel, [[0, 0], [0.075, 0], [0.078, 0.012], [0.05, 0.022], [0.012, 0.028], [0, 0.03]], -9.86, D, 2.2, 26);
  k.bar(BRASS, [-9.86, D + 0.02, 2.2], [-9.84, D + 0.24, 2.24], 0.006).bar(BRASS, [-9.84, D + 0.24, 2.24], [L.x + 0.01, L.y + 0.085, L.z + 0.01], 0.005).ball(BRASS, 0.012, -9.84, D + 0.24, 2.24).ball(BRASS, 0.012, L.x + 0.01, L.y + 0.088, L.z + 0.01);
  k.group(L.x, L.y, L.z, [0.12, 0, 0.1], () => {
    k.turned(enamel, [[0.015, 0.09], [0.03, 0.075], [0.045, 0.045], [0.085, -0.015], [0.088, -0.018]], 0, 0, 0, 30).turned({ c: 0xffe2b0, rough: 0.6, glow: 1.5 }, [[0.028, 0.07], [0.043, 0.043], [0.083, -0.015]], 0, 0, 0, 30).ball({ c: 0xffdca6, glow: 9 }, 0.022, 0, 0.018, 0, [1, 1.2, 1], 14);
  });
  await breathe();
  // what lies on it: open notebook, pencils, a cup, books, tape, a photograph, crumbs; the postcard's place stays bare
  const nz = 1.98, nx = -10.13;
  k.group(nx, D, nz, 0.24, () => {
    k.box({ c: 0x5c2a22, rough: 0.7, kind: 'cloth' }, 0.2, 0.004, 0.29, 0, 0.002, 0, undefined, 0.001);
    for (const s of [-1, 1]) k.sheet(PAPER, 2, 14, (u, v) => [(u - 0.5) * 0.19, 0.005 + 0.014 * Math.sin(Math.PI * Math.pow(v, 0.6)) + 0.002, s * v * 0.138]);
    for (const s of [-1, 1]) for (let i = 0; i < 12; i++) k.sheet({ c: 0x3a4660, rough: 1 }, 1, 14, (u, v) => { const a = 0.13 + v * (s > 0 && i > 8 ? 0.4 : 0.72 + 0.1 * Math.sin(i * 7)); return [-0.075 + i * 0.0125 + (u - 0.5) * 0.0016 + 0.0012 * Math.sin(v * 60 + i * 3), 0.0055 + 0.014 * Math.sin(Math.PI * Math.pow(a, 0.6)) + 0.0024, s * a * 0.138]; });
    k.bar({ c: 0xa32018, rough: 0.4 }, [0.04, 0.026, 0.02], [-0.07, 0.021, 0.12], 0.0036, 0.0036, 6).bar({ c: 0xd8b48a, rough: 0.8 }, [-0.07, 0.021, 0.12], [-0.078, 0.0205, 0.127], 0.0034, 0.0008, 6);
  });
  cup(k, DESK_CUP.x, D, DESK_CUP.z, 0x3e5a68, 2.2, 0x4a2412);
  await breathe();
  const s1 = stack(k, -9.78, D, 0.72, 4, 5);
  k.turned({ c: 0x8a9a92, rough: 0.35 }, [[0, 0], [0.036, 0], [0.034, 0.09], [0.031, 0.09], [0.03, 0.01], [0, 0.01]], -9.74, D, 1.62, 18);
  for (let i = 0; i < 8; i++) k.bar({ c: [0xa32018, 0x34568a, 0xd0a03c, 0x2f6a62, 0x222222][i % 5]!, rough: 0.5 }, [-9.74 + (q() - 0.5) * 0.02, D + 0.012, 1.62 + (q() - 0.5) * 0.02], [-9.74 + (q() - 0.5) * 0.07, D + 0.16 + q() * 0.03, 1.62 + (q() - 0.5) * 0.07], 0.0036, 0.0036, 6);
  k.group(-9.79, s1, 0.72, [-0.12, -1.3, 0], () => { k.box(WALNUT, 0.13, 0.17, 0.012, 0, 0.085, 0, undefined, 0.003).box({ c: 0x7a8a92, rough: 0.6 }, 0.1, 0.14, 0.002, 0, 0.085, 0.007).ball({ c: 0xd8dde4, rough: 0.8 }, 0.02, -0.01, 0.06, 0.008, [1, 1, 0.08], 12).ball({ c: 0xd8dde4, rough: 0.8 }, 0.013, -0.01, 0.09, 0.008, [1, 1, 0.08], 12); });
  k.add(new THREE.TorusGeometry(0.026, 0.009, 8, 22).rotateX(Math.PI / 2), { c: 0xc8a868, rough: 0.3 }, -10.2, D + 0.009, 0.72).box(STEEL, 0.16, 0.0015, 0.024, -10.19, D + 0.001, 0.84, [0, 0.5, 0]);
  hat(k, -9.72, D, 0.92 - 0.02 - 0.24, 1, [0, 0.4, 0]);
  for (let i = 0; i < 5; i++) k.box(i % 2 ? PAPER : { c: 0xd8c8a0, rough: 0.95 }, 0.1, 0.0006, 0.14, -10.17 + q() * 0.03, D + 0.0006 + i * 0.0008, 2.36 - i * 0.012, [0, (q() - 0.5) * 0.9, 0]);
  await breathe();
  // a chair pushed back, with a jersey over it
  k.group(-10.85, U, 2.28, -1.9, () => {
    k.box(OAK, 0.42, 0.03, 0.41, 0, 0.455, 0, undefined, 0.012);
    for (const a of [-0.17, 0.17]) k.bar(OAK, [a * 1.1, 0, 0.19], [a, 0.45, 0.17], 0.014, 0.019).bar(OAK, [a * 1.1, 0, -0.2], [a, 0.45, -0.17], 0.014, 0.019).bar(OAK, [a, 0.45, -0.17], [a * 1.05, 0.9, -0.25], 0.017, 0.014);
    k.sheet(OAK, 8, 1, (u, v) => [(u - 0.5) * 0.37, 0.8 + v * 0.1, -0.235 - 0.03 * Math.sin(u * Math.PI)]);
    k.sheet({ c: 0xb8683c, rough: 1, kind: 'knit' }, 22, 26, (u, v) => { const a = v * 2 - 1; return [(u - 0.5) * 0.44 + 0.015 * Math.sin(v * 9), 0.925 - Math.abs(a) * 0.42, -0.25 + Math.sign(a) * Math.min(0.04, Math.abs(a) * 0.4) + 0.012 * Math.sin(u * 16 + v * 5)]; });
    cushion(k, 0, 0.5, 0.01, 0.38, 0x8a9a92, [Math.PI / 2, 0, 0]);
  });
  await breathe();
  // the bed, as it was left when somebody heard the fireworks
  const [bx, bz] = [BED_WALL + 0.06, 3.32];
  k.span(WALNUT, [bx, U + 0.18, bz - 0.5], [bx + 2.02, U + 0.32, bz + 0.5], 0.01).span(WALNUT, [bx, U, bz - 0.52], [bx + 0.05, U + 0.98, bz + 0.52], 0.02).span(WALNUT, [bx + 1.98, U, bz - 0.52], [bx + 2.04, U + 0.55, bz + 0.52], 0.02);
  k.box({ c: 0xded6c6, rough: 1, kind: 'cloth' }, 1.9, 0.19, 0.95, bx + 1.01, U + 0.41, bz, undefined, 0.06);
  k.sheet({ c: 0x45607a, rough: 1, kind: 'cloth' }, 60, 46, (u, v) => {
    const a = v * 2 - 1, push = 0.52 + 0.22 * Math.sin(v * 5 + 1), x = push + u * (1.98 - push), roll = Math.exp(-(((u - 0.05) * 13) ** 2));
    const over = Math.max(0, Math.abs(a) - 0.8);
    return [bx + x, U + 0.52 + 0.1 * roll + 0.028 * Math.sin(u * 15 + a * 6) * Math.sin(v * 11 + u * 4) + 0.018 * Math.sin(u * 31 - a * 13) + 0.03 - over * 1.55, bz + a * 0.52 + Math.sign(a) * over * 0.13 + 0.01 * Math.sin(u * 40)];
  });
  await breathe();
  for (const o of [0.2, 0.42, 0.64, 0.86]) k.sheet({ c: 0xc4ae80, rough: 1, kind: 'cloth' }, 1, 46, (u, v) => { const uu = o + (u - 0.5) * 0.025, a = v * 2 - 1, push = 0.52 + 0.22 * Math.sin(v * 5 + 1), x = push + uu * (1.98 - push), over = Math.max(0, Math.abs(a) - 0.8); return [bx + x, U + 0.5535 + 0.1 * Math.exp(-(((uu - 0.05) * 13) ** 2)) + 0.028 * Math.sin(uu * 15 + a * 6) * Math.sin(v * 11 + uu * 4) + 0.018 * Math.sin(uu * 31 - a * 13) - over * 1.55, bz + a * 0.524 + Math.sign(a) * over * 0.13 + 0.01 * Math.sin(uu * 40)]; });
  await breathe();
  cushion(k, bx + 0.32, U + 0.6, bz + 0.06, 0.62, 0xe9e2d0, [-Math.PI / 2 + 0.25, 0, Math.PI / 2]);
  await breathe();
  // a bear who has been hugged for many years
  k.group(bx + 0.5, U + 0.62, bz - 0.26, [0.12, 1.15, 0.1], () => {
    const fur: Paint = { c: 0xa87a48, rough: 1, kind: 'cloth' };
    clay(k, fur, [[0, 0.1, 0, 0.075], [0, 0.05, 0.01, 0.07]], 0.02, 20);
    clay(k, fur, [[0, 0.225, 0.01, 0.062], [0, 0.21, 0.055, 0.028], [0.052, 0.28, 0, 0.022], [-0.052, 0.28, 0, 0.022]], 0.01, 26);
    for (const s of [-1, 1]) { k.ball(fur, 0.034, s * 0.055, 0.03, 0.09, [1, 1, 1.9], 12).ball(fur, 0.026, s * 0.095, 0.115, 0.03, [1, 2, 1.1], 12).ball({ c: 0x120c08, rough: 0.15 }, 0.008, s * 0.024, 0.236, 0.066, [1, 1, 1], 8); }
    k.ball({ c: 0x20140c, rough: 0.5 }, 0.01, 0, 0.219, 0.083, [1.3, 0.9, 0.8], 8).sheet({ c: 0xa32018, rough: 0.8, kind: 'cloth' }, 10, 1, (u, v) => { const a = u * Math.PI * 2; return [Math.cos(a) * 0.058, 0.165 + v * 0.022, Math.sin(a) * 0.056 + 0.008]; });
  });
  await breathe();
  // night table made of a chair's worth of books, slippers, a lost sock
  const nt = stack(k, -12.05, U, 3.5, 6, 21);
  k.turned({ c: 0x9aa7a0, rough: 0.08, metal: 0.3 }, [[0, 0.004], [0.03, 0], [0.034, 0.1], [0.03, 0.1], [0, 0.01]], -12.05, nt, 3.5, 14);
  for (const [x, z, t] of [[-12.45, 2.35, 0.4], [-12.28, 2.5, 1.1]] as const) k.group(x, U, z, t, () => clay(k, { c: 0x6a4a62, rough: 1, kind: 'cloth' }, [[0, 0.03, 0.05, 0.045], [0, 0.02, -0.04, 0.035], [0, 0.03, 0.09, 0.035]], 0.02, 14));
  k.sheet({ c: 0xb03024, rough: 1, kind: 'knit' }, 5, 12, (u, v) => [-12 + v * 0.22, U + 0.022 + 0.014 * Math.sin(v * 7), 1.55 + (u - 0.5) * 0.08 + 0.05 * v * v]);
  k.sheet({ c: 0x8a5a44, rough: 1, kind: 'knit' }, 20, 20, (u, v) => { const a = u * Math.PI * 2; return [-11.75 + Math.cos(a) * v * 0.95, U + 0.008 + 0.002 * Math.sin(v * 60), 1.5 + Math.sin(a) * v * 0.72]; });
  for (const [r0, c] of [[0.35, 0xc4ae80], [0.6, 0x45607a], [0.85, 0xc4ae80]] as const) k.sheet({ c, rough: 1, kind: 'knit' }, 40, 1, (u, v) => { const a = u * Math.PI * 2, r = r0 + v * 0.07; return [-11.75 + Math.cos(a) * r * 0.95, U + 0.0125, 1.5 + Math.sin(a) * r * 0.72]; });
  await breathe();
  // wardrobe with one door ajar, a dressing gown on it, boxes on top
  k.span(OAK, [-11.95, U, HALL + 0.07], [-10.75, U + 1.95, HALL + 0.55], 0.01).span(WALNUT, [-12, U + 1.95, HALL + 0.06], [-10.7, U + 2.0, HALL + 0.6], 0.012);
  k.span({ c: 0x966e46, rough: 0.5, kind: 'wood' }, [-11.92, U + 0.12, HALL + 0.55], [-11.36, U + 1.9, HALL + 0.57], 0.005).group(-10.78, U, HALL + 0.555, -0.35, () => k.box({ c: 0x966e46, rough: 0.5, kind: 'wood' }, 0.56, 1.78, 0.02, -0.28, 1.01, 0.01, undefined, 0.005).ball(BRASS, 0.014, -0.5, 1.0, 0.035));
  k.ball(BRASS, 0.014, -11.42, U + 1.0, HALL + 0.585).box({ c: 0x8a7a5a, rough: 0.9 }, 0.42, 0.2, 0.32, -11.65, U + 2.1, HALL + 0.32, [0, 0.1, 0]).box({ c: 0x54615a, rough: 0.9 }, 0.34, 0.15, 0.28, -11.1, U + 2.075, HALL + 0.3, [0, -0.2, 0]);
  k.sheet({ c: 0x8a9a92, rough: 1, kind: 'cloth' }, 20, 14, (u, v) => [-11.86 + u * 0.38 * (0.5 + v * 0.5) + 0.06, U + 1.72 - v * 1.15, HALL + 0.6 + 0.03 * Math.sin(u * 17) * v + 0.02]);
  await breathe();
  // books, a globe of the earth without names, a ship, on two boards beside the window
  for (const y of [1.18, 1.52]) {
    k.span(OAK, [-10.7, U + y, IN.south - 0.2], [-9.8, U + y + 0.022, IN.south]);
    await breathe();
    books(k, -10.68, U + y + 0.022, IN.south - 0.1, y < 1.4 ? 0.62 : 0.44, 0.24, 90 + Math.round(y * 10));
  }
  k.ball({ c: 0x4a6a7a, rough: 0.35 }, 0.075, -9.93, U + 1.33, IN.south - 0.1, [1, 1, 1], 20).turned(WALNUT, [[0.05, 0], [0.012, 0.02], [0.01, 0.05]], -9.93, U + 1.2, IN.south - 0.1, 14);
  k.box(WALNUT, 0.2, 0.03, 0.05, -10.08, U + 1.565, IN.south - 0.1, undefined, 0.012).bar(OAK, [-10.08, U + 1.57, IN.south - 0.1], [-10.08, U + 1.74, IN.south - 0.1], 0.003).sheet(PAPER, 6, 6, (u, v) => [-10.15 + u * 0.13, U + 1.6 + v * 0.11, IN.south - 0.1 - 0.02 * Math.sin(u * Math.PI)]);
  await breathe();
  // drawings by the window: suns, houses, one round glass with a house in it
  for (const [z, y, t, i] of [[0.06, 1.72, 0.05, 0], [-0.24, 1.5, -0.06, 1], [0.02, 1.36, 0.02, 2], [-0.3, 1.88, 0.08, 3], [2.9, 1.8, -0.05, 4], [3.2, 1.55, 0.06, 5]] as const) k.group(IN.front, U + y, z, [0, -Math.PI / 2, 0], () => k.group(0, 0, 0.003, [0, 0, t], () => {
    k.box(PAPER, 0.21, 0.28, 0.001).box({ c: 0xd8c48c, rough: 0.6 }, 0.05, 0.018, 0.001, 0, 0.14, 0.001, [0, 0, 0.1]);
    const line: Paint = { c: [0x34568a, 0xa32018, 0x2f6a62, 0x6a4a62, 0x34568a, 0xb8683c][i]!, rough: 1 };
    if (i % 3 === 0) k.add(new THREE.TorusGeometry(0.062, 0.0025, 4, 30), line, 0, 0.01, 0.001).box(WALNUT, 0.09, 0.018, 0.001, 0, -0.06, 0.001).box(line, 0.045, 0.034, 0.001, 0, -0.022, 0.001).add(new THREE.CircleGeometry(0.034, 3).rotateZ(Math.PI / 2), { c: 0xa32018 }, 0, 0.012, 0.001);
    else if (i % 3 === 1) { k.add(new THREE.CircleGeometry(0.03, 18), { c: 0xd8a024, rough: 1 }, 0.05, 0.08, 0.001); for (let j = 0; j < 3; j++) k.ball(line, 0.012, -0.05 + j * 0.04, -0.01 - j * 0.012, 0, [1, 1, 0.1], 8).bar(line, [-0.05 + j * 0.04, -0.02 - j * 0.012, 0.001], [-0.05 + j * 0.04, -0.075, 0.001], 0.003, 0.003, 4); k.box({ c: 0x4a7a4a, rough: 1 }, 0.18, 0.012, 0.001, 0, -0.085, 0.001); }
    else { for (let j = 0; j < 11; j++) k.ball({ c: [0xa32018, 0xd8a024, 0x34568a][j % 3]!, rough: 1 }, 0.006, Math.cos(j) * (0.02 + j * 0.005), 0.05 + Math.sin(j) * (0.02 + j * 0.005), 0, [1, 1, 0.1], 6); k.box(line, 0.12, 0.05, 0.001, 0, -0.08, 0.001); }
  }));
  await breathe();
  // curtains, rail, fairy lights round the frame
  const [w0, w1] = [WINDOW.z - WINDOW.w / 2, WINDOW.z + WINDOW.w / 2];
  drape(k, IN.front - 0.07, U + 0.56, U + 2.36, w0 - 0.33, w0 + 0.06, 0x5a6e7e, 2);
  drape(k, IN.front - 0.07, U + 0.56, U + 2.36, w1 - 0.06, w1 + 0.33, 0x5a6e7e, 5);
  k.bar(WALNUT, [IN.front - 0.07, U + 2.38, w0 - 0.42], [IN.front - 0.07, U + 2.38, w1 + 0.42], 0.012);
  const wire: V3[] = [];
  for (let i = 0; i < 34; i++) {
    const u = i / 33, p: V3 = [IN.front - 0.03, U + 2.27 - 0.05 * Math.abs(Math.sin(u * 13)), w0 - 0.05 + u * (WINDOW.w + 0.1)];
    wire.push(p);
    glow.add(p, 0.1, i % 3 ? [1, 0.58, 0.24] : [1, 0.38, 0.16], 0.9);
  }
  k.tube({ c: 0x1c3020 }, wire, 0.002, 70, 4);
  await breathe();
  // snow against the outside of the panes and on the sill
  for (let i = 0; i < 3; i++) k.sheet({ c: 0x9aa8bc, rough: 0.9 }, 14, 4, (u, v) => { const z = w0 + 0.04 + (i + u) * ((WINDOW.w - 0.08) / 3); return [-9.545 + v * 0.05, WINDOW.y - WINDOW.h / 2 + (0.02 + 0.055 * (Math.abs(u - 0.5) * 2) ** 2.2 + 0.012 * Math.sin(z * 14)) * (1 - v * v), z]; });
  await breathe();
  // everything else that lives in such a room
  k.group(0, 0, IN.south, Math.PI, () => {
    for (const [x, y, w, hh, c, t] of [[12.35, 1.55, 0.56, 0.42, 0x2a3a5a, 0.01], [13.05, 1.62, 0.34, 0.46, 0x7a4a3a, -0.02], [13.6, 1.5, 0.3, 0.3, 0x4a6a5a, 0.03], [11.35, 1.75, 0.4, 0.54, 0xb8a47a, -0.015]] as const) k.group(x, U + y, 0, [0, 0, t], () => {
      k.box(PAPER, w, hh, 0.001, 0, 0, 0.002).box({ c, rough: 0.9 }, w * 0.92, hh * 0.92, 0.001, 0, 0, 0.003);
      if (c === 0x2a3a5a) for (let i = 0; i < 40; i++) k.ball({ c: 0xe8e0c8, rough: 1 }, 0.002 + q() * 0.003, (q() - 0.5) * w * 0.85, (q() - 0.5) * hh * 0.85, 0.004, [1, 1, 0.2], 5);
      else if (c === 0x7a4a3a) k.add(new THREE.CircleGeometry(0.08, 24), { c: 0xd8a024, rough: 1 }, 0, 0.06, 0.0045).add(new THREE.CircleGeometry(0.13, 3).rotateZ(Math.PI / 2), { c: 0x2f4a5a, rough: 1 }, -0.03, -0.13, 0.005);
      else k.add(new THREE.TorusGeometry(0.07, 0.006, 4, 26), { c: 0xe8e0c8, rough: 1 }, 0, 0, 0.004).ball({ c: 0xe8e0c8, rough: 1 }, 0.03, 0.02, -0.01, 0.004, [1, 1, 0.1], 12);
    });
  });
  // bunting from corner to corner
  for (let i = 0; i < 17; i++) { const u = i / 16, c = [0xb03024, 0xd0a03c, 0x2f6a62, 0x34568a][i % 4]!, x = -14.3 + u * 4.4, y = TOP - 0.16 - 0.32 * Math.sin(u * Math.PI); k.sheet({ c, rough: 1, kind: 'cloth' }, 2, 2, (a, b) => [x + (a - 0.5) * 0.19 * (1 - b), y - b * 0.2, IN.south - 0.06 - 0.02 * Math.sin(a * 3 + i)]); }
  // toy box, tower of blocks, ball, satchel, train, books on the floor, a lamp by the bed
  k.span(OAK, [-11.55, U, IN.south - 0.46], [-10.75, U + 0.36, IN.south - 0.04], 0.01);
  for (let i = 0; i < 12; i++) k.box({ c: [0xb03024, 0xd0a03c, 0x2f6a62, 0x34568a, 0xd8cdb4][i % 5]!, rough: 0.6 }, 0.1, 0.1, 0.1, -11.4 + (i % 5) * 0.13, U + 0.38 + (i > 6 ? 0.07 : 0), IN.south - 0.32 + (i % 3) * 0.1, [q() * 2, q() * 2, q()], 0.006);
  for (let i = 0; i < 6; i++) k.box({ c: [0x34568a, 0xb03024, 0xd0a03c, 0x2f6a62][i % 4]!, rough: 0.6 }, 0.07, 0.07, 0.07, -11.2 + (i % 2) * 0.004, U + 0.05 + i * 0.07, 2.62, [0, i * 0.35, 0], 0.005);
  for (let i = 0; i < 5; i++) k.box({ c: [0xd0a03c, 0x2f6a62, 0xb03024][i % 3]!, rough: 0.6 }, 0.07, 0.07, 0.07, -11.45 + q() * 0.6, U + 0.048, 2.3 + q() * 0.35, [0, q() * 3, 0], 0.005);
  k.ball({ c: 0xb8683c, rough: 0.4 }, 0.11, -12.15, U + 0.11, 2.85, [1, 1, 1], 20);
  clay(k, { c: 0x5a3a24, rough: 0.6 }, [[-10.55, U + 0.18, 2.85, 0.14], [-10.55, U + 0.1, 2.75, 0.12], [-10.55, U + 0.1, 2.95, 0.12]], 0.04, 18);
  await breathe();
  k.turned({ c: 0x8a9a92, rough: 0.35 }, [[0, 0], [0.05, 0.005], [0.055, 0.04], [0.02, 0.12], [0.01, 0.14]], -12.14, nt, 3.6, 18).turned({ c: 0xf0d2a0, rough: 0.8, glow: 0.8, kind: 'cloth' }, [[0.1, 0.13], [0.065, 0.27]], -12.14, nt, 3.6, 24);
  glow.add([-12.14, nt + 0.2, 3.55], 0.7, [1, 0.55, 0.24], 0.4);
  // paper planets on threads, over the desk
  for (const [x, y, z, r, c] of [[-10.5, 0.42, 0.1, 0.07, 0xd0a03c], [-10.75, 0.55, -0.2, 0.045, 0xb8683c], [-10.3, 0.62, -0.35, 0.055, 0x5f7a92], [-10.9, 0.36, 0.25, 0.035, 0xb03024]] as const) k.ball({ c, rough: 0.9 }, r, x, TOP - y, z, [1, 1, 1], 16).bar(PAPER, [x, TOP - y + r, z], [x, TOP, z], 0.0008, 0.0008, 3);
  k.add(new THREE.TorusGeometry(0.105, 0.007, 4, 30).rotateX(1.2), { c: 0xd8cdb4, rough: 0.9 }, -10.5, TOP - 0.42, 0.1);
  for (let i = 0; i < 6; i++) k.box([PAPER, { c: 0xd8c48c, rough: 1 }][i % 2]!, 0.21, 0.001, 0.29, -11.1 + q() * 0.9, U + 0.014 + i * 0.001, 0.2 + q() * 0.5, [0, q() * 3, 0]);
  confetti(k, 50, -12, U + 0.014, 1, 2.6, 2.4, 14);
  streamer(k, [-13.2, TOP - 0.02, -0.9], [-10.2, TOP - 0.02, 3.2], 0.22, 2);
  // the door leaf, open against the wall
  k.group(-13.33, U, HALL + 0.06, -1.42, () => k.box({ c: 0xcfc8ba, rough: 0.5 }, 0.95, 2.0, 0.035, 0.48, 1.01, 0, undefined, 0.004).ball(BRASS, 0.026, 0.88, 1.0, 0.05).ball(BRASS, 0.026, 0.88, 1.0, -0.05));
  await put(k, bed, 'bedroom things');
  return group;
}
