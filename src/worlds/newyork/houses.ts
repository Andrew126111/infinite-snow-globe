import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { breathe } from '../../core/slices';
import { facadeMaterial, Walls } from './facade';
import { Kit, type Paint } from './kit';
import { frontAt, ROOF, SHOP_HEIGHT, STEPS, type Volume, volumes } from './plan';
import type { SquareSpace } from './space';

/** All houses round the square with their ledges, awnings and theatre fronts. */
export async function houses(space: SquareSpace): Promise<{ core: THREE.Group; far: THREE.Group; list: readonly Volume[]; wall: THREE.Material }> {
  const list = volumes();
  const core = new THREE.Group();
  const far = new THREE.Group();
  const mats = { core: facadeMaterial(space, false), far: facadeMaterial(space, true) };
  // one mesh for each stretch of the square, so that what lies behind you is not drawn
  const parts = new Map<string, Walls>();
  for (const [i, v] of list.entries()) {
    const key = v.core ? 'core' : `${v.side} ${Math.floor(v.z1 / 62)}`;
    let w = parts.get(key);
    if (!w) parts.set(key, (w = new Walls()));
    w.add(v, ((i * 37) % 97) / 97);
    if (i % 6 === 5) await breathe();
  }
  for (const [key, w] of parts) {
    const mesh = await w.build(key === 'core' ? mats.core : mats.far);
    (key === 'core' ? core : far).add(mesh);
    await breathe();
  }

  const kits = { core: new Kit(), far: new Kit() };
  const random = rng(47);
  const pale: Paint = { color: 0x8a8172, rough: 0.75, snow: 1 };
  const dark: Paint = { color: 0x17191c, rough: 0.5, snow: 0.9 };
  const steel: Paint = { color: 0x5c6065, rough: 0.35, snow: 0.8 };
  let n = 0;
  for (const v of list) {
    if (v.out > 25) continue;
    const kit = v.core ? kits.core : kits.far;
    const long = v.z1 - v.z0;
    const mid = (v.z0 + v.z1) / 2;
    const x = v.side * (frontAt(mid) + v.out);
    const turn = -v.side * Math.atan((frontAt(v.z1) - frontAt(v.z0)) / long);
    kit.at.makeRotationY(-turn).setPosition(x, 0, mid);
    const pieces = Math.max(1, Math.round(long / 5));
    const strip = (paint: Paint, y: number, h: number, out: number, extra = 0): void => {
      kit.add(new THREE.BoxGeometry(out, h, long + extra * 2, 1, 1, pieces), paint, -v.side * (out / 2 - 0.05), y + h / 2, 0);
    };
    if (v.look === 'shop') {
      // a canopy over the pavement, with lamps under it
      strip(dark, SHOP_HEIGHT - 0.35, 0.4, 1.5);
      for (let z = -long / 2 + 1; z < long / 2; z += 2.4) kit.box({ color: 0xffffff, glow: 0xffe8c8, power: 4 }, 0.5, 0.03, 0.16, -v.side * 1, SHOP_HEIGHT - 0.37, z);
      for (let z = -long / 2; z <= long / 2 + 0.1; z += long / Math.round(long / 3.9)) kit.box(steel, 0.18, SHOP_HEIGHT - 0.3, 0.16, -v.side * 0.06, SHOP_HEIGHT / 2 - 0.1, z);
    } else {
      const top = v.y1;
      const paint = v.look === 'stone' ? { ...pale, color: v.tone > 0.6 ? 0x6e6350 : 0x4a443b } : v.look === 'hotel' ? { ...pale, color: 0x45423d } : dark;
      strip(paint, top - 0.3, 0.9, v.look === 'stone' ? 0.8 : 0.35, 0.1);
      if (v.look === 'stone') {
        strip(paint, top - 1.3, 0.3, 0.4);
        strip(paint, v.y0 + 0.1, 0.35, 0.35);
      }
      // tanks, vents and rooms for lifts on the roofs
      if (top < 60 && top !== ROOF.y) for (let i = 0; i < 3; i++) {
        const [w, h] = [1.6 + random() * 2.4, 1 + random() * 2.2];
        kit.box({ ...steel, color: 0x3a3d40 }, w, h, w * 1.2, v.side * (3 + random() * Math.max(1, v.depth - 6)), top + h / 2, (random() - 0.5) * long * 0.7);
      }
      // slender ribs up the high-rises
      if (top > 60 && v.look !== 'stone') for (let z = -long / 2; z <= long / 2 + 0.1; z += long / Math.round(long / 6.2)) kit.add(new THREE.BoxGeometry(0.3, top - v.y0, 0.22, 1, 10, 1), v.look === 'glass' ? steel : paint, -v.side * 0.12, (top + v.y0) / 2, z);
    }
    if (n++ % 2) await breathe();
  }
  // masts on two of the glass towers, and the ball on the stepped one
  const far1 = kits.far;
  far1.at.identity();
  far1.bar(steel, [frontAt(-227) + 12, 122, -227], [frontAt(-227) + 12, 168, -227], 0.7);
  far1.bar(steel, [-(frontAt(-227) + 14), 178, -227], [-(frontAt(-227) + 14), 236, -227], 0.9);
  const crown = frontAt(-167) + 18;
  far1.add(new THREE.SphereGeometry(2.2, 20, 14), { color: 0xffffff, glow: 0xffd08a, power: 0.55 }, crown, 86, -167);
  far1.add(new THREE.CylinderGeometry(1.6, 3.2, 3.6, 8), { ...pale, color: 0xa89a80 }, crown, 82.4, -167);
  // its clock, on the side that looks up the square
  far1.add(new THREE.CylinderGeometry(3.1, 3.1, 0.4, 36), { ...pale, color: 0xa89a80 }, crown, 70, -153.4, [Math.PI / 2, 0, 0]);
  far1.add(new THREE.CircleGeometry(2.8, 36), { color: 0xffffff, glow: 0xffe9c4, power: 0.95 }, crown, 70, -153.15);
  for (let i = 0; i < 12; i++) far1.box({ color: 0x16130f }, 0.14, 0.5, 0.05, crown + Math.sin((i / 6) * Math.PI) * 2.35, 70 + Math.cos((i / 6) * Math.PI) * 2.35, -153.1, [0, 0, (-i / 6) * Math.PI]);
  // both hands almost straight up: one minute to go
  far1.box({ color: 0x16130f }, 0.26, 1.7, 0.05, crown - 0.02, 70.8, -153.08).box({ color: 0x16130f }, 0.17, 2.3, 0.05, crown - 0.12, 71.1, -153.05, [0, 0, 0.1]);
  core.add(await kits.core.build(space, false));
  await breathe();
  far.add(await kits.far.build(space, true));
  return { core, far, list, wall: mats.core };
}

/** The red glass steps: a grandstand over the ticket booth, lit from inside. The gap in the middle is for the visitor. */
export async function redSteps(space: SquareSpace): Promise<THREE.Group> {
  const kit = new Kit();
  const run = (STEPS.top - STEPS.bottom) / STEPS.count;
  const rise = STEPS.height / STEPS.count;
  for (let i = 0; i < STEPS.count; i++) {
    const z = STEPS.top - run * (i + 0.5);
    const y = STEPS.height - rise * i;
    kit.box({ color: 0x5a0508, rough: 0.16, glow: 0xff1410, power: i % 2 ? 0.34 : 0.42 }, STEPS.half * 2, 0.05, run - 0.02, 0, y - 0.025, z);
    kit.box({ color: 0x3a0305, rough: 0.2, glow: 0xff1a12, power: 1.15 }, STEPS.half * 2, rise - 0.05, 0.02, 0, y - rise / 2 - 0.02, z - run / 2 + 0.02);
    // a thin line of light under every nosing
    kit.box({ color: 0xffffff, glow: 0xff7a5c, power: 1.7 }, STEPS.half * 2 - 0.3, 0.02, 0.03, 0, y - 0.004, z - run / 2 + 0.03);
    if (i % 6 === 5) await breathe();
  }
  const rail: Paint = { color: 0xb5babf, rough: 0.2 };
  const glass: Paint = { color: 0x1a0708, rough: 0.05, glow: 0xff2018, power: 0.1 };
  for (const x of [-STEPS.half, STEPS.half]) {
    // glass sides, low at the front and high at the back
    const g = new THREE.BufferGeometry();
    const X = x * 1.01;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([X, 0, STEPS.top, X, 0, STEPS.bottom, X, STEPS.height + 1, STEPS.top, X, 1.05, STEPS.bottom]), 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    g.computeVertexNormals();
    kit.add(g, glass);
    kit.bar(rail, [X, 1.08, STEPS.bottom], [X, STEPS.height + 1.03, STEPS.top], 0.035);
    for (let i = 0; i <= 6; i++) kit.bar(rail, [X, 0, STEPS.bottom + (i / 6) * (STEPS.top - STEPS.bottom)], [X, 1.05 + (i / 6) * (STEPS.height - 0.02), STEPS.bottom + (i / 6) * (STEPS.top - STEPS.bottom)], 0.025);
  }
  for (const x of [-STEPS.aisle, STEPS.aisle]) {
    for (let i = 0; i <= 5; i++) {
      const z = STEPS.bottom + 0.3 + (i / 5) * (STEPS.top - STEPS.bottom - 0.6);
      const y = ((z - STEPS.bottom) / (STEPS.top - STEPS.bottom)) * STEPS.height;
      kit.bar(rail, [x, y, z], [x, y + 1, z], 0.02);
    }
    kit.bar(rail, [x, 1.05, STEPS.bottom + 0.3], [x, STEPS.height + 0.95, STEPS.top - 0.3], 0.025);
  }
  // the booth behind the steps: a white wall of light with its windows
  kit.box({ color: 0xe8ecef, rough: 0.4, glow: 0xffffff, power: 0.25 }, STEPS.half * 1.9, 3.1, 0.2, 0, 1.55, STEPS.top + 0.2);
  for (let i = 0; i < 6; i++) kit.box({ color: 0x090c10, rough: 0.08 }, 1.5, 1.2, 0.05, -5.4 + i * 2.16, 1.7, STEPS.top + 0.32);
  kit.box({ color: 0x8a0a0c, rough: 0.3, glow: 0xff1a14, power: 0.8 }, STEPS.half * 2, 0.8, 0.3, 0, 3.7, STEPS.top + 0.25);
  kit.pool(0xff2a1c, 0.5, 20, 9, 0, 0.05, STEPS.bottom - 2);
  return kit.build(space, false);
}
