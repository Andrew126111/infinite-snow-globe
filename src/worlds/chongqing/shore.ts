import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Discard, Fn, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, fract, fwidth, hash, length, max, mix, normalWorld, normalize, positionLocal, positionWorld, pow, reflect, sin, smoothstep, step, texture, varying, vec2, vec3 } from '../../core/tsl';
import type { AssetScope, TextureSet } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { Mass, type Paint, type V3 } from './mass';
import { bedAt, DOME, FAR_BANK, groundAt, NEAR_BANK, ROAD, STAIR, stairAt, STEPS, TERRACE, WATER } from './plan';
import type { RiverSpace } from './space';

const STONE: Paint = { color: 0x5d5a53, gloss: 0.1 };
const IRON: Paint = { color: 0x23262a, gloss: 0.3 };
const PALE: Paint = { color: 0x8c8a84 };
const TIMBER: Paint = { color: 0x43210f, gloss: 0.15 };
const WARM: Paint = { color: 0xffb566, glow: 3 };

/**
 * Wet ground: scanned stone or asphalt, water standing in its low places, and in the water the houses,
 * looked up in the pictures the space keeps. `wetness` 0..1 raises the water.
 */
function wetGround(space: RiverSpace, set: TextureSet, o: { size: number; tint: V3; wetness: number; joints?: number; extra?: N }): THREE.MeshStandardNodeMaterial {
  const p = positionWorld;
  const n0 = normalWorld;
  const flat = smoothstep(0.5, 0.9, n0.y);
  const st = mix(vec2(p.x.add(p.z), p.y), p.xz, flat).div(o.size);
  const away = length(p.sub(cameraPosition));
  const v = normalize(p.sub(cameraPosition));
  const bump = texture(set.normal, st).xy.sub(0.5);
  let albedo: N = texture(set.map, st).rgb.mul(vec3(...o.tint)).mul(noise(p.xz.div(13)).r.mul(0.7).add(0.6));
  if (o.joints) {
    const g = abs(fract(p.xz.div(o.joints)).sub(0.5));
    const line = smoothstep(0.47, 0.49, max(g.x, g.y)).mul(smoothstep(0.12, 0.03, fwidth(p.x.div(o.joints))));
    albedo = albedo.mul(line.mul(-0.55).add(1)).mul(hash(floor(p.x.div(o.joints)).add(floor(p.z.div(o.joints)).mul(57)).add(9000)).mul(0.25).add(0.85));
  }
  const pool = smoothstep(0.6 - o.wetness * 0.22, 0.68 - o.wetness * 0.2, noise(p.xz.div(7.3)).r.mul(0.65).add(noise(p.xz.div(2.1)).g.mul(0.35))).mul(flat);
  const ripple = noise(p.xz.div(1.3).add(vec2(space.time.mul(0.05), space.time.mul(-0.035)))).rg.sub(0.5).mul(0.05);
  const slope = mix(bump.mul(0.34), ripple, pool);
  const n = normalize(n0.add(vec3(slope.x, 0, slope.y).mul(flat)));
  const r = reflect(v, n);
  const f = pow(clamp(dot(v, n).add(1), 0, 1), 4).mul(0.85).add(0.05);
  const blur = mix(float(4.2), float(1.4), pool).add(smoothstep(10, 90, away));
  const seen = Fn(() => space.mirror(p, vec3(r.x, abs(r.y).add(0.01), r.z), blur))();
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  let extra: N = seen.mul(f).mul(mix(float(0.6), float(1.15), pool)).mul(flat);
  if (o.extra) extra = extra.add(o.extra);
  return space.finish(m, { albedo: albedo.mul(mix(float(0.62), float(0.3), pool)), rough: mix(float(0.5), float(0.12), pool), normal: n, extra, gloss: mix(float(0.12), float(0.5), pool) });
}

/** Road, promenade, stairs and terrace: every surface somebody stands on in the foreground. */
export async function ground(space: RiverSpace, scope: AssetScope, breathe: () => Promise<void>): Promise<THREE.Group> {
  const group = new THREE.Group();
  const asphalt = await scope.textures('asphalt_02');
  const paving = await scope.textures('concrete_pavement_02');
  const add = (m: Mass, mat: THREE.Material, name: string): void => {
    const mesh = new THREE.Mesh(m.geometry(), mat);
    mesh.name = name;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  const flow = (mat: THREE.MeshStandardNodeMaterial): THREE.MeshStandardNodeMaterial => {
    mat.positionNode = space.flow(positionLocal);
    return mat;
  };
  const strip = (m: Mass, z0: number, z1: number, y: number): void => {
    for (let x = -1300; x < 1300; x += Math.abs(x) < 300 ? 20 : 100) {
      const x1 = x + (Math.abs(x) < 300 ? 20 : 100);
      m.quad([x, y, z0], [x1, y, z0], [x1, y, z1], [x, y, z1], [[x, z0], [x1, z0], [x1, z1], [x, z1]], [0, 0, 0, 0], [0, 1, 0]);
    }
  };
  const road = new Mass();
  strip(road, ROAD.kerb, ROAD.far, 0);
  // lines of the lanes, half worn away
  const p = positionWorld;
  const lane = (z: number, dash: boolean): N => smoothstep(0.09, 0.06, abs(p.z.sub(z))).mul(dash ? step(fract(p.x.div(9)), 0.45) : 1);
  const paint = max(max(lane(9, true), lane(15.6, true)), max(lane(12.2, false), lane(12.55, false))).mul(smoothstep(0.35, 0.6, noise(p.xz.div(1.7)).g));
  add(road, flow(wetGround(space, asphalt, { size: 3, tint: [0.62, 0.64, 0.68], wetness: 0.55, extra: space.gold.mul(paint).mul(0.07) })), 'road');
  const paved = new Mass();
  strip(paved, 0, ROAD.kerb, 0.14);
  strip(paved, ROAD.far, ROAD.edge, 0.14);
  for (const z of [ROAD.kerb, ROAD.far]) for (let x = -300; x < 300; x += 20) paved.quad([x, 0, z], [x + 20, 0, z], [x + 20, 0.14, z], [x, 0.14, z], [[x, 0], [x + 20, 0], [x + 20, 0.14], [x, 0.14]], [0, 0, 0, 0]);
  // the lane at the head of the stairs, and the terrace
  const y = TERRACE.y;
  paved.quad([STAIR.x0, y, -28], [TERRACE.x1, y, -28], [TERRACE.x1, y, TERRACE.z0], [STAIR.x0, y, TERRACE.z0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 0, 0, 0], [0, 1, 0]);
  paved.quad([TERRACE.x0, y, TERRACE.z0], [TERRACE.x1, y, TERRACE.z0], [TERRACE.x1, y, TERRACE.z1], [TERRACE.x0, y, TERRACE.z1], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 0, 0, 0], [0, 1, 0]);
  add(paved, flow(wetGround(space, paving, { size: 2.6, tint: [0.6, 0.6, 0.6], wetness: 0.62, joints: 0.8 })), 'paving');
  await breathe();

  // stairs: worn slabs, a little uneven, with a gutter at each side
  const stairs = new Mass();
  const [a, b] = STAIR.landing;
  const tag = [0, 0, 0, 0] as const;
  for (const [from, to, base] of [[STAIR.foot, a, 0], [b, STAIR.head, STAIR.y / 2]] as const)
    for (let i = 0; i < STEPS; i++) {
      const z0 = from + ((to - from) * i) / STEPS, z1 = from + ((to - from) * (i + 1)) / STEPS;
      const h0 = base + ((STAIR.y / 2) * i) / STEPS + 0.14 * (base ? 0 : 1), h1 = base + ((STAIR.y / 2) * (i + 1)) / STEPS + (base ? 0 : 0.14 * (1 - (i + 1) / STEPS));
      stairs.quad([STAIR.x0, h0, z0], [STAIR.x1, h0, z0], [STAIR.x1, h1, z0], [STAIR.x0, h1, z0], [[0, 0], [6, 0], [6, 0.16], [0, 0.16]], tag, [0, 0, 1]);
      stairs.quad([STAIR.x0, h1, z0 + 0.03], [STAIR.x1, h1, z0 + 0.03], [STAIR.x1, h1, z1], [STAIR.x0, h1, z1], [[0, 0], [6, 0], [6, 0.3], [0, 0.3]], tag, [0, 1, 0]);
    }
  const mid = STAIR.y / 2;
  stairs.quad([STAIR.x0, mid, a], [STAIR.x1, mid, a], [STAIR.x1, mid, b], [STAIR.x0, mid, b], [[0, 0], [6, 0], [6, 2], [0, 2]], tag, [0, 1, 0]);
  stairs.quad([STAIR.x0, 0.14, 0], [STAIR.x1, 0.14, 0], [STAIR.x1, 0.14, STAIR.foot], [STAIR.x0, 0.14, STAIR.foot], [[0, 0], [6, 0], [6, 2], [0, 2]], tag, [0, 1, 0]);
  add(stairs, wetGround(space, paving, { size: 2.2, tint: [0.66, 0.63, 0.58], wetness: 0.5 }), 'stairs');
  await breathe();
  return group;
}

/** The empty bed after the river has left: mud, gravel bars and channels, shining wet. Hidden by the water before. */
export async function riverbed(space: RiverSpace, breathe: () => Promise<void>, low: boolean): Promise<THREE.Mesh> {
  const nx = low ? 120 : 220, nz = low ? 60 : 110;
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  const index: number[] = [];
  for (let j = 0; j <= nz; j++) {
    const k = j / nz;
    const z = NEAR_BANK - 8 + (FAR_BANK + 30 - NEAR_BANK) * (0.35 * k + 0.65 * k * k);
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1;
      const x = 1450 * (0.2 * u + 0.8 * u ** 3);
      pos.set([x, bedAt(x, z), z], (j * (nx + 1) + i) * 3);
      if (i < nx && j < nz) {
        const p = j * (nx + 1) + i;
        index.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2);
      }
    }
    if (j % 10 === 0) await breathe();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const p = positionWorld;
  const away = length(p.sub(cameraPosition));
  const v = normalize(p.sub(cameraPosition));
  const stones = noise(p.xz.div(3.1)).a;
  const gravel = smoothstep(0.45, 0.6, noise(p.xz.div(vec2(61, 23))).r);
  const pools = smoothstep(0.53, 0.47, noise(p.xz.div(vec2(53, 19)).add(0.4)).r.mul(0.7).add(noise(p.xz.div(9.7)).g.mul(0.3)));
  const rills = noise(p.xz.div(vec2(17, 5))).rg.sub(0.5).mul(0.3).add(noise(p.xz.div(2.3)).rg.sub(0.5).mul(0.34).mul(exp(away.mul(-0.012))));
  const n = normalize(normalWorld.add(vec3(rills.x, 0, rills.y).mul(mix(float(1), float(0.1), pools))));
  const r = reflect(v, n);
  const f = pow(clamp(dot(v, n).add(1), 0, 1), 3).mul(0.8).add(0.09);
  const seen = Fn(() => space.mirror(p, vec3(r.x, abs(r.y).add(0.02), r.z), mix(float(3.6), float(1.6), pools)))();
  // the river overhead, seen again in every pool
  const above = vec3(0.05, 0.075, 0.08).add(vec3(0.14, 0.068, 0.02).mul(noise(p.xz.add(r.xz.mul(60)).div(27).add(space.time.mul(0.008))).r)).mul(smoothstep(0.1, 0.7, r.y)).mul(space.over);
  const mud = mix(vec3(0.075, 0.062, 0.048), vec3(0.15, 0.14, 0.125).mul(stones.mul(0.9).add(0.35)), gravel).mul(noise(p.xz.div(31)).g.mul(0.8).add(0.5));
  const m = new THREE.MeshStandardNodeMaterial();
  space.finish(m, { albedo: mud, rough: mix(float(0.42), float(0.1), pools), normal: n, extra: seen.mul(f).mul(1.25).add(above.mul(mix(float(0.25), float(0.9), pools))) });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.name = 'riverbed';
  return mesh;
}

/** The round block of water, rock and city that the globe holds, seen from outside at its rim. */
export function plate(space: RiverSpace): THREE.Mesh {
  const R = DOME.radius * 0.93;
  const g = new THREE.CylinderGeometry(R - 0.5, R - 30, 60, 128, 1, true);
  const m = new THREE.MeshStandardNodeMaterial();
  const p = positionLocal;
  const layers = noise(vec2(p.x.add(p.z).div(160), p.y.div(26))).r;
  space.finish(m, { albedo: mix(vec3(0.05, 0.075, 0.07), vec3(0.16, 0.12, 0.085).mul(layers.add(0.4)), smoothstep(26, 18, p.y)), rough: float(0.5) });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(DOME.centre.x, WATER - 30.2, DOME.centre.z);
  mesh.name = 'plate';
  return mesh;
}

/** Quay wall, columns under the road, parapet, lamps, trees and rock: everything hard that does not move. */
export function quay(space: RiverSpace): THREE.Group {
  const group = new THREE.Group();
  const random = rng(58);
  const m = new Mass();
  const y = 0.14, e = ROAD.edge;
  // the road stands on columns out in the water
  for (let x = -290; x < 290; x += 14) {
    m.box(STONE, x, -1.5, 8, x + 14, -0.05, e + 0.3, 't');
    m.box(PALE, x + 6, -22, e - 3.4, x + 7.6, -1.5, e - 1.8, 'tb');
    m.box(PALE, x + 5.2, -2.6, e - 9, x + 8.4, -1.5, e, 't');
    m.box(STONE, x, -20, 7.5, x + 14, -1.5, 8.1, 'tbk');
  }
  // parapet: stone posts, iron bars, a warm line of light under the handrail as on the real promenade
  const posts = (x0: number, x1: number): void => {
    m.box(STONE, x0, y, e - 0.25, x1, y + 0.16, e + 0.1);
    m.box(IRON, x0, y + 1.05, e - 0.12, x1, y + 1.13, e - 0.02);
    m.box({ color: 0xffc27a, glow: 1.4 }, x0, y + 1.02, e - 0.1, x1, y + 1.05, e - 0.05);
    for (let x = x0; x < x1; x += 3) m.box(STONE, x - 0.12, y, e - 0.2, x + 0.12, y + 1.2, e + 0.05, 'b');
    for (let x = x0; x < x1; x += 0.25) if (Math.abs(x) < 90) m.box(IRON, x - 0.012, y + 0.16, e - 0.09, x + 0.012, y + 1.04, e - 0.05, 'tb');
  };
  posts(-290, 290);
  // street lamps with two arms
  for (let x = -276; x <= 276; x += 23) {
    const z = 19.6;
    m.turned(IRON, [[0.16, 0], [0.13, 0.5], [0.07, 0.6], [0.055, 7.6], [0, 7.65]], x, y, z, 8);
    for (const s of [-1, 1]) {
      m.bar(IRON, [x, y + 7.2, z], [x, y + 7.75, z + s * 1.7], 0.06);
      m.box(WARM, x - 0.12, y + 7.66, z + s * 1.7 - 0.32, x + 0.12, y + 7.74, z + s * 1.7 + 0.32);
    }
  }
  // the terrace: beams, a balustrade with a gap where boats land
  const T = TERRACE;
  m.box(TIMBER, T.x0, T.y - 0.5, T.z1 - 0.02, T.x1, T.y + 0.02, T.z1 + 0.18);
  m.box({ color: 0xffa234, glow: 2.6 }, T.x0, T.y - 0.6, T.z1 + 0.06, T.x1, T.y - 0.52, T.z1 + 0.14);
  for (const [x0, x1] of [[T.x0 + 0.1, 51.7], [54.3, T.x1 - 0.1]] as const) {
    m.box(TIMBER, x0, T.y + 0.96, T.z1 - 0.15, x1, T.y + 1.05, T.z1 + 0.02);
    m.box(TIMBER, x0, T.y + 0.16, T.z1 - 0.12, x1, T.y + 0.22, T.z1 - 0.02);
    const n = Math.round((x1 - x0) / 0.19);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const post = i % 12 === 0 || i === n;
      m.box(TIMBER, x - (post ? 0.075 : 0.022), T.y, T.z1 - (post ? 0.16 : 0.09), x + (post ? 0.075 : 0.022), T.y + (post ? 1.25 : 0.97), T.z1 + (post ? 0.02 : -0.05), 'b');
    }
  }
  // the edge along the stair street
  m.box(TIMBER, T.x0 - 0.08, T.y + 0.96, T.z0 + 3, T.x0 + 0.04, T.y + 1.05, T.z1);
  for (let z = T.z0 + 3; z < T.z1; z += 0.24) m.box(TIMBER, T.x0 - 0.04, T.y, z, T.x0, T.y + 0.96, z + 0.045, 'b');
  // handrail in the middle of nothing: at both walls of the stairs
  for (const x of [STAIR.x0 + 0.16, STAIR.x1 - 0.16]) {
    const [a, b] = STAIR.landing;
    for (const [z0, z1] of [[STAIR.foot, a], [b, STAIR.head]] as const) m.bar(IRON, [x, stairAt(z0, true) + 0.95, z0], [x, stairAt(z1, true) + 0.95, z1], 0.05);
    for (let z = STAIR.foot; z > STAIR.head; z -= 1.6) m.bar(IRON, [x, stairAt(z, true), z], [x, stairAt(z, true) + 0.95, z], 0.035);
  }
  // rock of the cliff upstream, and under the houses there
  for (let i = 0; i < 60; i++) {
    const x = 101 + random() * 190;
    const up = random();
    const s = 5 + random() * 9;
    const g = new THREE.IcosahedronGeometry(1, 1);
    const P = g.attributes.position!;
    for (let k = 0; k < P.count; k++) {
      const n = 0.72 + 0.28 * Math.sin(P.getX(k) * 7 + i) * Math.cos(P.getY(k) * 5 + P.getZ(k) * 6);
      P.setXYZ(k, P.getX(k) * n, P.getY(k) * n, P.getZ(k) * n);
    }
    g.computeVertexNormals();
    m.add({ color: 0x2c2b25 }, g, x, up * 34 - 1, -9 - up * 46 - random() * 6, [random() * 3, random() * 3, 0], [s, s * 0.85, s * 0.8]);
  }
  m.box({ color: 0x24221d }, 100, -1, -78, 300, 30, -52, 'b');
  const mat = space.painted();
  const mesh = new THREE.Mesh(m.geometry(), mat);
  mat.positionNode = Fn((): N => positionLocal.mul(vec3(1, space.grown(positionLocal).mul(step(0, positionLocal.y)).add(step(0, positionLocal.y).oneMinus()), 1)))();
  mat.colorNode = Fn(() => {
    // nothing hangs out of the glass
    Discard(space.grown(positionWorld).lessThan(0.02));
    return varying(attribute('tag', 'vec4')).rgb.mul(noise(vec2(positionWorld.x.add(positionWorld.z), positionWorld.y).div(2.7)).r.mul(0.7).add(0.6));
  })();
  mesh.name = 'quay';
  mesh.frustumCulled = false;
  group.add(mesh, trees(space));
  return group;
}

/** Yellow-green banyans on the slope and along the promenade: a trunk and clouds of leaf cards. */
function trees(space: RiverSpace): THREE.Mesh {
  const random = rng(91);
  const spots: [number, number, number, number][] = [];
  for (let i = 0; i < 64; i++) {
    const x = 104 + random() * 175;
    const back = random();
    spots.push([x, back * 30, -8 - back * 44, 3.2 + random() * 2.6]);
  }
  for (let i = 0; i < 12; i++) spots.push([-105 - random() * 120, random() * 20, -14 - random() * 40, 3.5 + random() * 2]);
  for (const x of [-52, -29, 63, 86, 109, 132, 155]) spots.push([x, 0, 24.6, 2.3]);
  const at: number[] = [];
  for (const [x, y, z, s] of spots) for (let k = 0; k < 85; k++) {
    const a = random() * 6.283, h = random() * 2 - 1, r = Math.cbrt(random());
    const c = Math.sqrt(1 - h * h);
    const lobe = 0.8 + 0.3 * Math.sin(a * 3 + x);
    at.push(x + Math.cos(a) * c * r * s * lobe, y + s * 1.55 + h * r * s * 0.62, z + Math.sin(a) * c * r * s * lobe * 0.9, s * (0.2 + random() * 0.12));
  }
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  const m = new THREE.SpriteNodeMaterial({});
  const a = attribute('at', 'vec4');
  const own = hash(a.x.mul(31).add(a.z.mul(17)).add(9000).abs());
  m.positionNode = a.xyz.add(vec3(sin(space.time.mul(0.6).add(a.x)).mul(0.05), 0, 0));
  m.scaleNode = vec2(a.w.mul(space.grown(a.xyz)));
  m.colorNode = Fn(() => {
    const c = varying(positionLocal.xy);
    const leaf = noise(c.mul(0.85).add(varying(own).mul(7))).a;
    Discard(leaf.mul(0.9).add(length(c).mul(0.95)).greaterThan(0.62));
    const p = varying(a.xyz);
    const lit = space.gold.mul(space.hillside(p, vec3(0, 0.3, -0.9))).mul(0.55).add(vec3(0.045, 0.055, 0.065)).add(space.throughWater(p, vec3(0, 1, 0)).mul(0.6));
    return lit.mul(mix(vec3(0.12, 0.17, 0.05), vec3(0.24, 0.24, 0.08), varying(own))).mul(leaf.mul(-1.1).add(1.3)).mul(3);
  })();
  const mesh = new THREE.Mesh(g, m);
  (mesh as unknown as { count: number }).count = at.length / 4;
  mesh.frustumCulled = false;
  mesh.name = 'trees';
  return mesh;
}

/** Taxis and family cars, standing in the queue that fills this road every evening. */
export function cars(space: RiverSpace): THREE.Mesh {
  const m = new Mass();
  const glass = { color: 0x0b0e12, gloss: 0.9 };
  // stations along the car: half width at the sill, height of the sill, half width and height of the roof line
  const side = [[-2.2, 0.62, 0.74], [-2.05, 0.84, 0.98], [-1.5, 0.88, 1.06], [-0.95, 0.88, 1.43], [0.35, 0.88, 1.46], [1.15, 0.88, 1.0], [2.0, 0.84, 0.82], [2.22, 0.66, 0.62]] as const;
  for (let i = 0; i < side.length - 1; i++) {
    const [a, b] = [side[i]!, side[i + 1]!];
    const sill = (s: typeof a): number => Math.min(s[2], 0.94);
    for (const k of [-1, 1]) {
      m.quad([a[0], 0.28, k * a[1]], [b[0], 0.28, k * b[1]], [b[0], sill(b), k * b[1]], [a[0], sill(a), k * a[1]], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1, 0.6], [0, 0, k]);
      if (a[2] > 1 || b[2] > 1) m.quad([a[0], sill(a), k * a[1]], [b[0], sill(b), k * b[1]], [b[0], b[2], k * (b[2] > 1 ? 0.62 : b[1])], [a[0], a[2], k * (a[2] > 1 ? 0.62 : a[1])], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.012, 0.016, 0.02, 0.9], [0, 0.4, k]);
    }
    const roof = Math.min(a[2], b[2]) > 1.3;
    const slope = Math.max(a[2], b[2]) > 1.3 && !roof;
    const w = (s: typeof a): number => (s[2] > 1 ? 0.62 : s[1]);
    m.quad([a[0], a[2], -w(a)], [b[0], b[2], -w(b)], [b[0], b[2], w(b)], [a[0], a[2], w(a)], [[0, 0], [1, 0], [1, 1], [0, 1]], slope ? [0.012, 0.016, 0.02, 0.9] : [1, 1, 1, 0.6], [0, 1, 0]);
  }
  m.quad([-2.2, 0.28, -0.62], [-2.2, 0.28, 0.62], [-2.2, 0.74, 0.62], [-2.2, 0.74, -0.62], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1, 0.5], [-1, 0, 0]);
  m.quad([2.22, 0.28, -0.66], [2.22, 0.28, 0.66], [2.22, 0.62, 0.66], [2.22, 0.62, -0.66], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1, 0.5], [1, 0, 0]);
  for (const x of [-1.35, 1.35]) for (const z of [-0.8, 0.8]) m.add({ color: 0x0d0d0e }, new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14), x, 0.32, z, [Math.PI / 2, 0, 0]);
  for (const z of [-0.6, 0.6]) {
    m.box({ color: 0xff1a0a, glow: 1.6 }, -2.24, 0.62, z - 0.16, -2.16, 0.74, z + 0.16);
    m.box({ color: 0xfff0d2, glow: 5 }, 2.12, 0.55, z - 0.17, 2.24, 0.66, z + 0.17);
  }
  m.box({ color: 0xffd58a, glow: 2.2 }, -0.45, 1.47, -0.22, -0.25, 1.6, 0.22);
  m.box(glass, 2.2, 0.36, -0.3, 2.24, 0.5, 0.3);
  const random = rng(7);
  const spots: [number, number, number, number][] = [];
  for (const [z, turn] of [[7.3, 0], [10.6, 0]] as const)
    for (let x = -210; x < 230; x += 5.6 + random() * 4) if (Math.abs(x - 36.8) > 6.5) spots.push([x, z, turn, random()]);
  const mat = space.painted();
  const tag = varying(attribute('tag', 'vec4'));
  const own = varying(attribute('coat', 'vec3'));
  const paint = step(2.9, tag.r.add(tag.g).add(tag.b)).mul(step(tag.w, 0.99));
  const albedo = mix(tag.rgb, own, paint);
  space.finish(mat, { albedo, rough: float(0.25), gloss: float(1.2), extra: tag.rgb.mul(floor(tag.w.add(0.002)).div(10)).add(Fn(() => { const v = normalize(positionWorld.sub(cameraPosition)); return space.mirror(positionWorld, reflect(v, normalWorld), float(3)).mul(pow(dot(v, normalWorld).abs().oneMinus(), 3).mul(0.6).add(0.05)); })()) });
  const mesh = new THREE.InstancedMesh(m.geometry(), mat, spots.length);
  const coat = new Float32Array(spots.length * 3);
  const t = new THREE.Matrix4();
  const c = new THREE.Color();
  spots.forEach(([x, z, turn, r], i) => {
    mesh.setMatrixAt(i, t.makeRotationY(turn).setPosition(x, groundAt(x, z), z));
    c.setHex(r < 0.5 ? 0xe0a010 : [0x9aa0a6, 0x1b1d21, 0xd9d9d6, 0x2a3a55, 0x5a1518][Math.floor(r * 10) % 5]!);
    coat.set([c.r, c.g, c.b], i * 3);
  });
  mesh.geometry.setAttribute('coat', new THREE.InstancedBufferAttribute(coat, 3));
  mesh.frustumCulled = false;
  mesh.name = 'cars';
  return mesh;
}
