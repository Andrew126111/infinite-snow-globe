import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type AssetScope, pbr } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { mix, smoothstep, uv, vec2, vec3 } from '../../core/tsl';
import { metricBox, metricUv, mug, notebook, shadowed } from '../room/props';
import { Mesher } from '../street/mesher';
import { TOWER } from './plan';

/** strength of the bulb */
export const LAMP = 22;

export interface Belfry {
  group: THREE.Group;
  lamp: THREE.PointLight;
  /** @param ringing seconds since the last stroke, in real time */
  ring(ringing: number): void;
}

/**
 * The room at the top of the tower: a timber frame, one bronze bell with its hammer, a work table
 * under a bulb, and the next globe on the table, exactly under the mouth of the bell.
 */
export async function belfry(scope: AssetScope, breathe: () => Promise<void>): Promise<Belfry> {
  const [wood, table, boards] = await Promise.all([scope.textures('dark_wood'), scope.textures('wood_table_worn'), scope.textures('wood_floor_worn')]);
  await breathe();
  const g = new THREE.Group();
  g.position.set(TOWER.x, TOWER.floor, TOWER.z);
  const inner = TOWER.half - TOWER.wall;
  const oak = pbr(wood, { size: 0.9, tint: 0x9aa08c, roughness: 1.1 });
  const top = TOWER.belfryTop - TOWER.floor;

  const floor = new THREE.Mesh(metricUv(new THREE.PlaneGeometry(inner * 2, inner * 2).rotateX(-Math.PI / 2) as THREE.BufferGeometry), pbr(boards, { size: 1.6, tint: 0x8c7a68 }));
  const ceiling = new THREE.Mesh(metricUv(new THREE.PlaneGeometry(inner * 2, inner * 2).rotateX(Math.PI / 2) as THREE.BufferGeometry), pbr(boards, { size: 1.6, tint: 0x6b5a4a }));
  floor.receiveShadow = ceiling.receiveShadow = true;
  ceiling.position.y = top;
  g.add(floor, ceiling);

  const beam = (sx: number, sy: number, sz: number, x: number, y: number, z: number, rz = 0, rx = 0): void => {
    const m = new THREE.Mesh(metricBox(sx, sy, sz, 0.008), oak);
    m.position.set(x, y, z);
    m.rotation.set(rx, 0, rz);
    g.add(shadowed(m));
  };
  // bell frame: two trestles, braces, and rafters above
  for (const x of [-1.35, 1.35]) {
    for (const z of [-0.45, 1.85]) beam(0.17, 3.72, 0.17, x, 1.86, z);
    beam(0.18, 0.2, 2.7, x, 3.8, 0.7);
    for (const s of [-1, 1]) beam(0.11, 1.15, 0.11, x, 3.28, 0.7 + s * 0.78, 0, s * 0.75);
  }
  for (const z of [-2.2, -0.75, 0.7, 2.15]) beam(inner * 2, 0.18, 0.14, 0, top - 0.09, z);
  beam(2.9, 0.19, 0.19, 0, 4.0, 0.7);

  await breathe();
  // the bell hangs from the head beam and is struck from outside by a hammer
  const hung = new THREE.Group();
  hung.position.set(0, 3.9, 0.7);
  const profile = [[0, 0], [0.1, 0], [0.2, -0.03], [0.27, -0.11], [0.3, -0.24], [0.33, -0.42], [0.39, -0.6], [0.48, -0.74], [0.56, -0.83], [0.57, -0.87], [0.52, -0.87], [0.44, -0.74], [0.35, -0.56], [0.28, -0.3], [0.2, -0.1], [0, -0.06]] as const;
  const bronze = new THREE.MeshStandardNodeMaterial({ metalness: 0.9 });
  const st = uv();
  const age = noise(vec2(st.x.mul(1.4), st.y.mul(0.9))).g;
  bronze.colorNode = mix(vec3(0.3, 0.19, 0.095), vec3(0.09, 0.15, 0.12), smoothstep(0.45, 0.75, age)).mul(noise(vec2(st.x.mul(6), st.y.mul(0.3))).r.mul(0.5).add(0.7));
  bronze.roughnessNode = mix(vec3(0.34).x, vec3(0.75).x, smoothstep(0.4, 0.75, age));
  const bell = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(90), 56), bronze);
  bell.position.y = -0.12;
  hung.add(shadowed(bell));
  const iron = new THREE.MeshStandardNodeMaterial({ metalness: 0.7, roughness: 0.6, color: 0x2a2825 });
  for (const y of [-0.17, -0.62, -0.79]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(y === -0.17 ? 0.232 : y === -0.62 ? 0.352 : 0.465, 0.009, 6, 48).rotateX(Math.PI / 2), bronze);
    ring.position.y = y - 0.03;
    hung.add(ring);
  }
  for (const a of [0, 1.57]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.024, 8, 20), iron);
    loop.rotation.y = a;
    loop.position.y = -0.07;
    hung.add(loop);
  }
  g.add(hung);
  const hammer = new THREE.Group();
  hammer.position.set(-1.1, 3.2, 0.7);
  const arm = new THREE.Mesh(metricBox(0.5, 0.035, 0.035, 0.004), iron);
  arm.position.x = 0.25;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.2, 16).rotateZ(Math.PI / 2), iron);
  head.position.x = 0.5;
  hammer.add(shadowed(arm), shadowed(head));
  g.add(hammer);

  await breathe();
  // the clockkeeper's table
  const t = TOWER.tableTop;
  const plank = new THREE.Mesh(metricBox(1.25, 0.045, 0.8, 0.006), pbr(table, { size: 1.1, tint: 0x9aa39a }));
  plank.position.set(0, t - 0.0225, 0.72);
  g.add(shadowed(plank));
  for (const x of [-0.55, 0.55]) for (const z of [0.38, 1.06]) beam(0.065, t - 0.04, 0.065, x, (t - 0.04) / 2, z);
  beam(1.1, 0.08, 0.03, 0, t - 0.09, 0.38);
  beam(1.1, 0.03, 0.62, 0, 0.24, 0.72);

  // oil can, a rag, spanners and a spare minute hand
  const tin = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.045, 0], [0.047, 0.004], [0.047, 0.055], [0.04, 0.065], [0.012, 0.085], [0.005, 0.17], [0.003, 0.172], [0, 0.172]].map(([x, y]) => new THREE.Vector2(x, y)), 28), iron);
  tin.position.set(0.42, t, 0.86);
  const cloth = new THREE.PlaneGeometry(0.24, 0.2, 14, 12).rotateX(-Math.PI / 2);
  const cp = cloth.attributes.position!;
  for (let i = 0; i < cp.count; i++) cp.setY(i, 0.006 + 0.012 * (Math.sin(cp.getX(i) * 41 + cp.getZ(i) * 22) * 0.5 + 0.5) + 0.01 * Math.sin(cp.getZ(i) * 60) ** 2);
  cloth.computeVertexNormals();
  const rag = new THREE.Mesh(cloth, new THREE.MeshStandardNodeMaterial({ color: 0x6b2f24, roughness: 1, side: THREE.DoubleSide }));
  rag.position.set(-0.4, t, 0.62);
  rag.rotation.y = 0.5;
  g.add(shadowed(tin), shadowed(rag));
  for (const [x, z, a, l] of [[-0.36, 0.9, 0.4, 0.21], [-0.31, 0.96, 0.55, 0.16], [0.36, 0.56, -0.5, 0.42]] as const) {
    const tool = new THREE.Mesh(metricBox(l, 0.007, l > 0.4 ? 0.028 : 0.018, 0.002), iron);
    tool.position.set(x, t + 0.0045, z);
    tool.rotation.y = a;
    g.add(shadowed(tool));
  }

  // the log book with tonight's page open, tea gone cold, and the wheels of a clock that is being mended
  await breathe();
  const book = await notebook(scope);
  book.position.set(-0.3, t, 0.98);
  book.rotation.y = 0.35;
  book.scale.setScalar(0.8);
  const cup = mug();
  cup.position.set(0.5, t, 0.55);
  cup.rotation.y = 2.4;
  g.add(book, cup);
  const brass = new THREE.MeshStandardNodeMaterial({ metalness: 0.95, roughness: 0.32, color: 0xb98a3c });
  for (const [x, z, rad, teeth, y] of [[0.24, 0.98, 0.075, 44, 0], [0.33, 0.93, 0.042, 26, 0.008], [-0.17, 0.52, 0.055, 32, 0], [0.21, 0.45, 0.03, 18, 0]] as const) {
    const shape = new THREE.Shape();
    for (let i = 0; i < teeth * 4; i++) {
      const a = (i / (teeth * 4)) * Math.PI * 2;
      const q = rad * (i % 4 < 2 ? 1 : 0.9);
      if (i) shape.lineTo(Math.cos(a) * q, Math.sin(a) * q);
      else shape.moveTo(q, 0);
    }
    // five openings leave the spokes standing
    for (let k = 0; k < 5; k++) {
      const hole = new THREE.Path();
      const [a0, a1] = [(k / 5) * Math.PI * 2 + 0.14, ((k + 1) / 5) * Math.PI * 2 - 0.14];
      hole.absarc(0, 0, rad * 0.76, a0, a1, false);
      hole.absarc(0, 0, rad * 0.24, a1 - 0.1, a0 + 0.1, true);
      shape.holes.push(hole);
    }
    const wheel = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 1, curveSegments: 10 }).rotateX(-Math.PI / 2), brass);
    wheel.position.set(x, t + y + 0.001, z);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.09, rad * 0.09, 0.03, 10), iron);
    pin.position.set(x, t + y + 0.015, z);
    g.add(shadowed(wheel), shadowed(pin));
    await breathe();
  }
  // a stub of candle in a jar lid, for when the bulb fails
  const wax = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, color: 0xd9cba8 });
  const candle = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.038, 0], [0.04, 0.008], [0.02, 0.009], [0.019, 0.05], [0.016, 0.054], [0.006, 0.05], [0, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)), 24), wax);
  candle.position.set(-0.5, t, 0.86);
  g.add(shadowed(candle));

  // bulb on a flex under a tin shade, hung from the head beam
  const lampAt = new THREE.Vector3(0.95, 2.45, 0.1);
  const flex = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, top - lampAt.y - 0.1, 6), iron);
  flex.position.set(lampAt.x, (top + lampAt.y + 0.1) / 2, lampAt.z);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.17, 0.11, 32, 1, true), new THREE.MeshStandardNodeMaterial({ color: 0x24352f, roughness: 0.45, side: THREE.DoubleSide }));
  shade.position.set(lampAt.x, lampAt.y + 0.07, lampAt.z);
  const glass = new THREE.MeshBasicNodeMaterial();
  glass.colorNode = vec3(1, 0.62, 0.3).mul(7);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 12), glass);
  bulb.position.copy(lampAt);
  const lamp = new THREE.PointLight(new THREE.Color(1, 0.62, 0.36), LAMP, 9, 2);
  lamp.position.copy(lampAt).y -= 0.03;
  lamp.castShadow = true;
  lamp.shadow.mapSize.setScalar(512);
  lamp.shadow.camera.near = 0.06;
  lamp.shadow.camera.far = 7;
  lamp.shadow.bias = -0.002;
  lamp.shadow.radius = 4;
  // nothing in here throws a moving shadow worth redrawing; kingston.ts asks for one drawing when you come near
  lamp.shadow.autoUpdate = false;
  g.add(flex, shade, bulb, lamp);

  // snow that blew in through the arches, and a coil of rope
  const r = rng(6);
  const m = new Mesher();
  m.sDir = [1, 0, 0];
  m.oDir = [0, 0, 1];
  m.snow(-2.75, 2.75, 0, -2.78, -1.75, 0.2, r, 9);
  m.snow(1.7, 2.78, 0, -1.8, 2.4, 0.15, r, 9);
  m.snow(-2.78, -2.1, 0, -0.4, 2.7, 0.12, r, 9);
  const drift = new THREE.Mesh(await m.build(), new THREE.MeshStandardNodeMaterial({ color: 0xc6d2e2, roughness: 0.75 }));
  drift.receiveShadow = true;
  g.add(drift);
  const hemp = new THREE.MeshStandardNodeMaterial({ color: 0x7a6242, roughness: 1 });
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Mesh(new THREE.TorusGeometry(0.21 - (i % 2) * 0.03, 0.017, 7, 36).rotateX(Math.PI / 2), hemp);
    c.position.set(-1.75, 0.02 + i * 0.028, 1.95 + (i % 3) * 0.012);
    g.add(shadowed(c));
  }

  return {
    group: g,
    lamp,
    ring: (ringing) => {
      hung.rotation.z = 0.022 * Math.exp(-ringing / 2.4) * Math.sin(ringing * 5.2);
      hammer.rotation.z = 0.05 + 0.55 * Math.min(1, ringing * 3) * Math.exp(-ringing * 2.2);
    },
  };
}
