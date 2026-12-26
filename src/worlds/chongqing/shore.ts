import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Discard, Fn, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, fract, fwidth, hash, length, max, mix, normalWorld, normalize, positionGeometry, positionLocal, positionWorld, pow, reflect, sin, smoothstep, step, texture, uv, varying, vec2, vec3 } from '../../core/tsl';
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
function wetGround(space: RiverSpace, set: TextureSet, o: { size: number; tint: V3; wetness: number; joints?: number; lanterns?: boolean; extra?: N }): THREE.MeshStandardNodeMaterial {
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
  if (o.lanterns) {
    // the two rows of red lanterns over the terrace, found again along the mirrored ray
    const shine = Fn(() => {
      const sum = vec3(0).toVar();
      for (const [z, sag, size, x0, span, n, y] of [[-2.6, 0.7, 0.25, 40.4, 31, 11, TERRACE.y + 4.2], [-13, 0.8, 0.28, 40.4, 31, 11, TERRACE.y + 4.2], [19.6, 0.9, 0.3, 0, 23, 9, 6.6]] as const) {
        const street = y < 10;
        const k = float(z).sub(p.z).div(r.z.add(r.z.sign().mul(0.0001))).toVar();
        const at = p.add(vec3(r.x, abs(r.y), r.z).mul(k)).toVar();
        const run = at.x.sub(x0).div(span);
        const along = street ? fract(run) : run;
        const high = along.mul(along.oneMinus()).mul(-4 * sag).add(y - size * 1.25);
        const wide = mix(float(0.55), float(0.24), pool).add(k.mul(0.02));
        const d = vec2(fract(along.mul(n)).sub(0.5).mul(span / n), at.y.sub(high).mul(0.5)).div(wide);
        sum.addAssign(vec3(1, 0.17, 0.035).mul(exp(dot(d, d).negate())).mul(step(0, k)).mul(street ? step(-52, at.x).mul(step(at.x, 122)).mul(step(p.y, 1)) : smoothstep(-0.01, 0.01, along).mul(smoothstep(1.01, 0.99, along)).mul(step(1, p.y))));
      }
      return sum.mul(mix(float(0.35), float(1.2), pool)).mul(f.mul(1.6).add(0.12)).mul(flat);
    })();
    extra = extra.add(shine);
  }
  return space.finish(m, { albedo: albedo.mul(mix(float(0.62), float(0.3), pool)), rough: mix(float(0.55), float(0.4), pool), normal: n, extra, gloss: mix(float(0.12), float(0.5), pool) });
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
  add(road, flow(wetGround(space, asphalt, { size: 3, tint: [0.62, 0.64, 0.68], wetness: 0.55, lanterns: true, extra: space.gold.mul(paint).mul(0.07) })), 'road');
  const paved = new Mass();
  strip(paved, 0, ROAD.kerb, 0.14);
  strip(paved, ROAD.far, ROAD.edge, 0.14);
  for (const z of [ROAD.kerb, ROAD.far]) for (let x = -300; x < 300; x += 20) paved.quad([x, 0, z], [x + 20, 0, z], [x + 20, 0.14, z], [x, 0.14, z], [[x, 0], [x + 20, 0], [x + 20, 0.14], [x, 0.14]], [0, 0, 0, 0]);
  // the lane at the head of the stairs, and the terrace
  const y = TERRACE.y;
  paved.quad([STAIR.x0, y, -28], [TERRACE.x1, y, -28], [TERRACE.x1, y, TERRACE.z0], [STAIR.x0, y, TERRACE.z0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 0, 0, 0], [0, 1, 0]);
  paved.quad([TERRACE.x0, y, TERRACE.z0], [TERRACE.x1, y, TERRACE.z0], [TERRACE.x1, y, TERRACE.z1], [TERRACE.x0, y, TERRACE.z1], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 0, 0, 0], [0, 1, 0]);
  add(paved, flow(wetGround(space, paving, { size: 2.6, tint: [0.6, 0.6, 0.6], wetness: 0.62, joints: 0.8, lanterns: true })), 'paving');
  await breathe();

  // stairs: worn slabs, a little uneven, with a gutter at each side
  const stairs = new Mass();
  const [a, b] = STAIR.landing;
  const tag = [0, 0, 0, 0] as const;
  for (const [from, to, base] of [[STAIR.foot, a, 0], [b, STAIR.head, STAIR.y / 2]] as const)
    for (let i = 0; i < STEPS; i++) {
      const z0 = from + ((to - from) * i) / STEPS, z1 = from + ((to - from) * (i + 1)) / STEPS;
      const h0 = base + ((STAIR.y / 2) * i) / STEPS + (base ? 0 : 0.14 * (1 - i / STEPS)), h1 = base + ((STAIR.y / 2) * (i + 1)) / STEPS + (base ? 0 : 0.14 * (1 - (i + 1) / STEPS));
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
  const stones = noise(p.xz.div(3.1)).b;
  const gravel = smoothstep(0.45, 0.6, noise(p.xz.div(vec2(61, 23))).r);
  const pools = smoothstep(0.55, 0.42, noise(p.xz.div(vec2(160, 47)).add(0.4)).r.mul(0.7).add(noise(p.xz.div(9.7)).g.mul(0.3)));
  const rills = noise(p.xz.div(vec2(17, 5))).rg.sub(0.5).mul(0.3).add(noise(p.xz.div(2.3)).rg.sub(0.5).mul(0.34).mul(exp(away.mul(-0.012))));
  const n = normalize(normalWorld.add(vec3(rills.x, 0, rills.y).mul(mix(float(1), float(0.1), pools))));
  const r = reflect(v, n);
  const f = pow(clamp(dot(v, n).add(1), 0, 1), 3).mul(0.8).add(0.09);
  const seen = Fn(() => space.mirror(p, vec3(r.x, abs(r.y).add(0.02), r.z), mix(float(3.6), float(1.6), pools)))();
  // the river overhead, seen again in every pool
  const above = vec3(0.05, 0.075, 0.08).add(vec3(0.14, 0.068, 0.02).mul(noise(p.xz.add(r.xz.mul(60)).div(27).add(space.time.mul(0.008))).r)).mul(smoothstep(0.1, 0.7, r.y)).mul(space.over);
  const mud = mix(vec3(0.075, 0.062, 0.048), vec3(0.15, 0.14, 0.125).mul(stones.mul(0.9).add(0.35)), gravel).mul(noise(p.xz.div(31)).g.mul(0.8).add(0.5));
  const m = new THREE.MeshStandardNodeMaterial();
  space.finish(m, { albedo: mud, rough: mix(float(0.5), float(0.4), pools), normal: n, extra: seen.mul(f).mul(1.25).add(above.mul(mix(float(0.25), float(0.9), pools))) });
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
export async function quay(space: RiverSpace, breathe: () => Promise<void>): Promise<THREE.Group> {
  const group = new THREE.Group();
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
  for (let x = -290; x < 290; x += 145) {
    posts(x, x + 145);
    await breathe();
  }
  await breathe();
  // street lamps with two arms
  for (let x = -276; x <= 276; x += 23) {
    const z = 19.6;
    m.turned(IRON, [[0.16, 0], [0.13, 0.5], [0.07, 0.6], [0.055, 7.6], [0, 7.65]], x, y, z, 8);
    for (const s of [-1, 1]) {
      m.bar(IRON, [x, y + 7.2, z], [x, y + 7.75, z + s * 1.7], 0.06);
      m.box(WARM, x - 0.12, y + 7.66, z + s * 1.7 - 0.32, x + 0.12, y + 7.74, z + s * 1.7 + 0.32);
    }
  }
  await breathe();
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
  await breathe();
  // the cliff on both sides of the houses: rock, earth, old retaining walls
  for (const [x0, x1] of [[99, 300], [-300, -92]] as const) {
    const g = new THREE.PlaneGeometry(x1 - x0, 1, 64, 18);
    const P = g.attributes.position!;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i) + (x0 + x1) / 2, v = P.getY(i) + 0.5;
      P.setXYZ(i, x, v * 46, cliffAt(x, v));
    }
    g.computeVertexNormals();
    m.add({ color: 0x7a705a }, g, 0, 0, 0);
  }
  await breathe();
  // paths through the trees, with small lamps
  for (const [x0, y0, x1, y1] of [[104, 2, 148, 15], [148, 15, 118, 29], [118, 29, 160, 44], [196, 3, 250, 18], [250, 18, 206, 33], [206, 33, 262, 45], [-118, 4, -168, 20], [-168, 20, -128, 34]] as const) {
    const n = 9;
    const p = (k: number): V3 => { const x = x0 + (x1 - x0) * k, h = y0 + (y1 - y0) * k; return [x, h, cliffAt(x, h / 46) + 1.6]; };
    for (let i = 0; i < n; i++) {
      const [a, b] = [p(i / n), p((i + 1) / n)];
      m.bar(STONE, a, b, 1.6, 0.4);
      m.bar(IRON, [a[0], a[1], a[2] + 0.9], [a[0], a[1] + 1.9, a[2] + 0.9], 0.08);
      m.add({ color: 0xffa850, glow: 3.5 }, new THREE.SphereGeometry(0.24, 8, 6), a[0], a[1] + 2, a[2] + 0.9);
    }
  }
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
  await breathe();
  group.add(mesh, trees(space));
  return group;
}

const cliffAt = (x: number, v: number): number => -7 - v * 36 + Math.sin(x * 0.11 + v * 5) * 1.6 + Math.sin(x * 0.31 - v * 9) * 0.9 + Math.sin(x * 0.047) * 3;

/** Yellow-green banyans on the slope and along the promenade: a trunk and clouds of leaf cards. */
function trees(space: RiverSpace): THREE.Mesh {
  const random = rng(91);
  const spots: [number, number, number, number][] = [];
  for (let i = 0; i < 210; i++) {
    const x = i < 140 ? 103 + random() * 185 : -97 - random() * 170;
    const v = random();
    spots.push([x, v * 46 - 1, cliffAt(x, v) + 1.5, 2.8 + random() * 2.8]);
  }
  for (const x of [-52, -29, 63, 86, 109, 132, 155]) spots.push([x, 0, 24.6, 2.3]);
  const at: number[] = [];
  for (const [x, y, z, s] of spots) for (let k = 0; k < 58; k++) {
    const a = random() * 6.283, h = random() * 2 - 1, r = Math.cbrt(random());
    const c = Math.sqrt(1 - h * h);
    const lobe = 0.8 + 0.3 * Math.sin(a * 3 + x);
    at.push(x + Math.cos(a) * c * r * s * lobe, y + s * 1.55 + h * r * s * 0.62, z + Math.sin(a) * c * r * s * lobe * 0.9, s * (0.28 + random() * 0.16));
  }
  // mixed, so that a third of the leaves is a third of every tree
  const n = at.length / 4;
  const mixed = new Float32Array(at.length);
  for (let i = 0, to = 0; i < 3; i++) for (let k = i; k < n; k += 3, to++) mixed.set(at.slice(k * 4, k * 4 + 4), to * 4);
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('at', new THREE.InstancedBufferAttribute(mixed, 4));
  const m = new THREE.SpriteNodeMaterial({});
  const a = attribute('at', 'vec4');
  const own = hash(a.x.mul(31).add(a.z.mul(17)).add(9000).abs());
  m.positionNode = a.xyz.add(vec3(sin(space.time.mul(0.6).add(a.x)).mul(0.05), 0, 0));
  m.scaleNode = vec2(a.w.mul(space.grown(a.xyz)));
  m.colorNode = Fn(() => {
    const c = uv().sub(0.5);
    const leaf = noise(c.mul(0.85).add(varying(own).mul(7))).r;
    Discard(leaf.mul(0.9).add(length(c).mul(0.95)).greaterThan(0.92));
    const p = varying(a.xyz);
    const lit = space.gold.mul(space.hillside(p, vec3(0, 0.3, -0.9))).mul(0.55).add(vec3(0.045, 0.055, 0.065)).add(space.throughWater(p, vec3(0, 1, 0)).mul(0.6)).add(space.gold.mul(noise(p.xz.div(29)).r.mul(0.5)));
    return lit.mul(mix(vec3(0.06, 0.1, 0.035), vec3(0.17, 0.17, 0.06), varying(own).mul(varying(own)))).mul(leaf.mul(-1.3).add(1.35)).mul(2.3);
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
  // one smooth skin from tail to nose; glass, doors and arches are painted by the shader
  const roofAt = (x: number): number => {
    const s = (a: number, b: number): number => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
    return 0.5 + 0.38 * s(-2.28, -2.0) + 0.12 * s(-2.1, -1.4) + 0.46 * s(-1.85, -0.75) - 0.42 * s(0.35, 1.3) - 0.14 * s(1.2, 2.05) - 0.36 * s(1.98, 2.28);
  };
  const nx = 30, ring = 15;
  const g = new THREE.BufferGeometry();
  const pos: number[] = [], index: number[] = [], uvs: number[] = [];
  for (let i = 0; i <= nx; i++) {
    const x = -2.26 + (4.52 * i) / nx;
    const top = roofAt(x), nose = 1 - 0.16 * Math.abs(x / 2.26) ** 5;
    const belt = Math.min(0.94, top - 0.05);
    for (let k = 0; k <= ring; k++) {
      const c = (k / ring) * 2 - 1; // from one sill over the roof to the other
      const a = Math.abs(c);
      const y = a > 0.62 ? 0.24 + (belt - 0.24) * ((1 - a) / 0.38) : belt + (top - belt) * Math.sin(((0.62 - a) / 0.62) * Math.PI * 0.5) ** 0.62;
      const w = a > 0.62 ? 0.9 - 0.05 * (a - 0.62) / 0.38 : 0.9 * Math.sin((a / 0.62) * Math.PI * 0.5) ** 0.8 * (1 - 0.24 * Math.max(0, (y - 0.94) / 0.52));
      pos.push(x, y, Math.sign(c) * w * nose);
      uvs.push(i / nx, k / ring);
      if (i < nx && k < ring) {
        const p = i * (ring + 1) + k;
        index.push(p, p + 1, p + ring + 1, p + 1, p + ring + 2, p + ring + 1);
      }
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  m.add({ color: 0xffffff }, g, 0, 0, 0);
  for (const x of [-1.38, 1.38]) for (const z of [-0.8, 0.8]) {
    m.add({ color: 0x0b0b0c }, new THREE.CylinderGeometry(0.33, 0.33, 0.22, 18), x, 0.33, z, [Math.PI / 2, 0, 0]);
    m.add({ color: 0x74777a, gloss: 0.7 }, new THREE.CylinderGeometry(0.2, 0.2, 0.235, 10), x, 0.33, z, [Math.PI / 2, 0, 0]);
  }
  for (const z of [-0.66, 0.66]) {
    m.box({ color: 0xff1a0a, glow: 1.5 }, -2.25, 0.68, z - 0.14, -2.12, 0.79, z + 0.14);
    m.box({ color: 0xfff0d2, glow: 4 }, 2.08, 0.56, z - 0.13, 2.235, 0.65, z + 0.13);
    m.box({ color: 0x15161a, gloss: 0.4 }, 0.72, 0.95, z * 1.42 - 0.1, 0.86, 1.07, z * 1.42 + 0.1);
  }
  m.box({ color: 0xffd58a, glow: 1.8 }, -0.4, 1.44, -0.2, -0.2, 1.56, 0.2);
  m.box({ color: 0x0a0b0d }, 2.1, 0.32, -0.45, 2.262, 0.5, 0.45);
  m.box({ color: 0xd9dcdf }, -2.275, 0.52, -0.22, -2.24, 0.63, 0.22);
  const random = rng(7);
  const spots: [number, number, number][] = [];
  for (const z of [7.4, 10.4])
    for (let x = -210; x < 230; x += 5.6 + random() * 4) if (Math.abs(x - 34.5) > 11) spots.push([x, z + (random() - 0.5) * 0.4, random()]);
  const mat = space.painted();
  const tag = varying(attribute('tag', 'vec4'));
  const own = varying(attribute('coat', 'vec3'));
  const paint = step(2.9, tag.r.add(tag.g).add(tag.b)).mul(step(tag.w, 0.99));
  const q = varying(positionGeometry);
  const head = q.x.sub(q.y.sub(0.95).mul(-1.25)); // the screens lean
  const tail = q.x.add(q.y.sub(0.95).mul(-1.5));
  const cabin = smoothstep(0.96, 0.98, q.y).mul(smoothstep(1.385, 1.365, q.y)).mul(smoothstep(-1.62, -1.6, tail)).mul(smoothstep(1.2, 1.18, head));
  const pillars = max(smoothstep(0.05, 0.03, abs(q.x.add(0.2))), max(smoothstep(0.05, 0.03, abs(head.sub(0.98))), smoothstep(0.05, 0.03, abs(tail.add(1.3))))).mul(step(0.55, abs(q.z)));
  const glass = cabin.mul(pillars.oneMinus());
  const seams = max(smoothstep(0.016, 0.006, abs(q.x.add(0.2))), max(smoothstep(0.016, 0.006, abs(q.x.sub(0.82))), smoothstep(0.016, 0.006, abs(q.x.add(1.12))))).mul(step(0.8, abs(q.z))).mul(step(q.y, 0.95)).mul(step(0.34, q.y));
  const arch = smoothstep(0.42, 0.4, length(vec2(abs(q.x).sub(1.38), q.y.sub(0.33)))).mul(step(0.6, abs(q.z)));
  const skirt = smoothstep(0.34, 0.3, q.y);
  // the taxis here are yellow with a dark lower edge
  const coatOn = mix(mix(own, vec3(0.012, 0.015, 0.018), glass), vec3(0.012), max(max(arch, seams.mul(0.8)), skirt.mul(0.85)));
  const albedo = mix(tag.rgb, coatOn, paint);
  const seen = Fn(() => {
    const v = normalize(positionWorld.sub(cameraPosition));
    return space.mirror(positionWorld, reflect(v, normalWorld), float(2.6)).mul(pow(dot(v, normalWorld).abs().oneMinus(), 3).mul(0.7).add(mix(float(0.05), float(0.13), glass)));
  })();
  space.finish(mat, { albedo, rough: float(0.42), gloss: float(0.8), extra: tag.rgb.mul(floor(tag.w.add(0.002)).div(10)).add(seen) });
  const mesh = new THREE.InstancedMesh(m.geometry(), mat, spots.length);
  const coat = new Float32Array(spots.length * 3);
  const t = new THREE.Matrix4();
  const c = new THREE.Color();
  spots.forEach(([x, z, r], i) => {
    mesh.setMatrixAt(i, t.makeTranslation(x, groundAt(x, z), z));
    c.setHex(r < 0.5 ? 0xe0a010 : [0x9aa0a6, 0x1b1d21, 0xd9d9d6, 0x2a3a55, 0x5a1518][Math.floor(r * 10) % 5]!);
    coat.set([c.r, c.g, c.b], i * 3);
  });
  mesh.geometry.setAttribute('coat', new THREE.InstancedBufferAttribute(coat, 3));
  mesh.frustumCulled = false;
  mesh.name = 'cars';
  return mesh;
}
