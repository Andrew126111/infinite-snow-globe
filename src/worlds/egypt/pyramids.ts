import * as THREE from 'three/webgpu';
import { clamp, lerp, rng, smoothstep as step01 } from '../../core/math';
import { type N, Fn, abs, attribute, cameraPosition, cameraViewMatrix, dot, float, fract, length, mix, normalLocal, normalWorld, normalize, positionLocal, positionWorld, sign, smoothstep, step, texture, uv, varying, vec2, vec3, vec4 } from '../../core/tsl';
import type { AssetScope, TextureSet } from '../../materials/assets';
import { groundAt, KHAFRE, KHUFU_P, MENKAURE, type Pyramid, PYRAMIDS, rubble, RUINS } from './plan';
import { type EgyptSpace, mottled } from './space';

const CORE = 0;
const CASING = 1;
const GRANITE = 2;

/** Collects flat four-cornered faces for one big mesh. */
class Quads {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly st: number[] = [];
  readonly tag: number[] = [];

  /** Corners go round counter-clockwise, seen from outside. `st` is the size in metres. */
  add(c: readonly (readonly [number, number, number])[], u0: number, v0: number, w: number, h: number, random: number, kind: number): void {
    const [a, b, , d] = c as [readonly [number, number, number], readonly [number, number, number], unknown, readonly [number, number, number]];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    c.forEach((p, i) => {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx / l, ny / l, nz / l);
      this.st.push(u0 + (i === 1 || i === 2 ? w : 0), v0 + (i > 1 ? h : 0));
      this.tag.push(random, kind, i > 1 ? 1 : 0);
    });
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.pos.length / 3;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.st), 2));
    g.setAttribute('tag', new THREE.BufferAttribute(new Float32Array(this.tag), 3));
    const index = new Uint32Array((n / 4) * 6);
    for (let i = 0, k = 0; i < n; i += 4) for (const j of [0, 1, 2, 0, 2, 3]) index[k++] = i + j;
    g.setIndex(new THREE.BufferAttribute(index, 1));
    return g;
  }
}

/** Distance from the middle to the wall at some height. */
function wall(p: Pyramid, y: number): number {
  if (!p.steps) return (p.base / 2) * (1 - y / p.peak);
  // four storeys, each a low block with walls that lean in a little
  const storey = Math.min(p.steps - 1, Math.floor((y / p.height) * p.steps + 1e-6));
  return (p.base / 2) * (1 - (storey / p.steps) * 0.86) - (y - (storey * p.height) / p.steps) * 0.16;
}

/**
 * Lays one pyramid layer by layer: a row of single blocks along each side, some worn back, some gone.
 * Every block has a front and a top, and a flank where its neighbour is missing.
 */
async function lay(p: Pyramid, q: Quads, breathe: () => Promise<void>, block: number): Promise<void> {
  const random = rng(Math.round(p.x * 7 + p.z * 3 + 5));
  const cased = p === KHAFRE;
  const layers = Math.floor(p.height / p.course);
  // height of the lowest smooth stone that is left, as it winds along each side of Khafre's top
  const hem = (side: number, s: number): number => p.height * (0.735 + 0.016 * Math.sin(s * 0.13 + side * 2) + 0.012 * Math.sin(s * 0.41 + side) - 0.03 * step01(26, 34, Math.abs(s)));
  for (let i = 0; i < layers; i++) {
    const y0 = i * p.course;
    const y1 = y0 + p.course;
    const deep = cased ? 1.5 : 0; // the smooth stones stood this far in front of the rough ones
    // weather and people have rounded off the very top
    const h0 = (wall(p, y0) - deep) * (1 - 0.34 * step01(0.955, 1, y0 / p.height));
    const run = Math.max(0.16, wall(p, y0) - wall(p, y1 + 0.001));
    if (h0 < 0.4) break;
    const granite = p === MENKAURE && i < 8;
    for (let side = 0; side < 4; side++) {
      const c = [1, 0, -1, 0][side]!;
      const s = [0, 1, 0, -1][side]!;
      // `a` runs along the side, `o` points out of it
      const at = (a: number, y: number, o: number): [number, number, number] => [p.x + a * c + o * s, p.y + y, p.z - a * s + o * c];
      const face = (a0: number, a1: number, o: number, ya: number, yb: number, r: number, kind: number): void => q.add([at(a0, ya, o), at(a1, ya, o), at(a1, yb, o), at(a0, yb, o)], a0 + side * 31, ya, a1 - a0, yb - ya, r, kind);
      // a plain wall further in, so nobody can look into the pyramid through a gap
      face(-h0, h0, h0 - run * 1.25 - 0.3, y0 - 0.02, y1, 0.2, CORE);
      let a = -h0;
      let before = 0;
      while (a < h0 - 0.05) {
        let b = a + block * (0.6 + random() * 0.95);
        if (h0 - b < block * 0.5) b = h0;
        const mid = (a + b) / 2;
        const r = random();
        const corner = step01(h0 - 9, h0, Math.abs(mid));
        const high = y0 / p.height;
        // stones are gone in patches, most of all at the corners and at the very top
        const patch = Math.sin(mid * 0.17 + side * 4 + i * 0.21) + Math.sin(mid * 0.061 - i * 0.13 + side);
        const gone = random() < 0.045 + 0.05 * corner + 0.12 * Math.max(0, patch - 0.9) + (i >= layers - 2 ? 0.3 + 0.5 * corner : 0) + 0.1 * step01(0.9, 1, high) || breach(p, side, mid, y0);
        let back = r * 0.26 * Math.min(1, run) + (gone ? run * (0.85 + random() * 0.4) : 0) + corner * 0.25 * random();
        let kind = CORE;
        if (granite && !gone && Math.abs(patch) < 1.35) {
          kind = GRANITE;
          back -= 0.5;
        }
        const o = h0 - back;
        const top = h0 - run * 1.25 - 0.32;
        const drop = gone ? 0.02 : random() * 0.1; // worn tops are not level
        face(a, b, o, y0, y1 - drop, r, kind);
        q.add([at(a, y1 - drop, o), at(b, y1 - drop, o), at(b, y1 - drop * 0.4, top), at(a, y1 - drop * 0.4, top)], a, 0, b - a, o - top, r, kind);
        if (back - before > 0.3) q.add([at(a, y0, h0 - before), at(a, y0, o), at(a, y1, o), at(a, y1, h0 - before)], 0, y0, back - before, p.course, r, kind);
        if (before - back > 0.3) q.add([at(a, y0, top), at(a, y0, o), at(a, y1, o), at(a, y1, top)], 0, y0, before - back, p.course, r, kind);
        before = back;
        if (cased) {
          const low = hem(side, mid);
          if (y1 > low && !(y0 > low + 3 && random() < 0.012)) {
            const top = (y: number): number => wall(p, y) * (1 - 0.3 * step01(0.96, 1.01, y / p.height));
            const w0 = top(y0);
            const w1 = top(y1);
            const k = (x: number, w: number): number => clamp(x * (w / Math.max(h0, 0.01)), -w, w);
            const off = (random() - 0.5) * 0.07;
            q.add([at(k(a, w0), y0, w0 + off), at(k(b, w0), y0, w0 + off), at(k(b, w1), y1, w1 + off), at(k(a, w1), y1, w1 + off)], a + side * 31, y0, b - a, p.course * 1.25, r, CASING);
            // the lowest smooth stones hang over: their undersides are in deep shade
            if (y0 <= low + p.course) q.add([at(a, y0, h0 - 0.6), at(b, y0, h0 - 0.6), at(b, y0, w0), at(a, y0, w0)], a, 0, b - a, 2, 0, CORE);
          }
        }
        a = b;
      }
    }
    if (i % 3 === 2) await breathe();
  }
  // the flat top where the last stones are missing
  const y = layers * p.course;
  const h = Math.max(0.4, wall(p, y) * 0.62);
  q.add([[p.x - h, p.y + y, p.z + h], [p.x + h, p.y + y, p.z + h], [p.x + h, p.y + y, p.z - h], [p.x - h, p.y + y, p.z - h]], 0, 0, h * 2, h * 2, 0.5, cased ? CASING : CORE);
}

/** The gash that treasure hunters cut into the north side of Menkaure's pyramid in the 12th century. */
function breach(p: Pyramid, side: number, along: number, y: number): boolean {
  return p === MENKAURE && side === 2 && Math.abs(along) < 5.5 - Math.abs(y - 24) * 0.1 && y > 8 && y < 44;
}

/** Limestone in moonlight: blocks of different tone, dark joints, streaks, scanned cracks close by. */
function stone(space: EgyptSpace, set: TextureSet): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  const tag = varying(attribute('tag', 'vec3'));
  const flat = varying(normalLocal);
  const st = uv();
  const away = length(positionWorld.sub(cameraPosition));
  const casing = step(0.5, tag.y).mul(step(tag.y, 1.5));
  const granite = step(1.5, tag.y);
  const rock = texture(set.map, st.div(3.1).add(tag.x.mul(7.3))).rgb;
  const fine = texture(set.arm, st.div(3.1).add(tag.x.mul(7.3)));
  const tone = fract(tag.x.mul(91.7)).mul(0.34).add(0.8);
  const streak = mottled(vec2(positionWorld.x.add(positionWorld.z), positionWorld.y.mul(0.3)), 61);
  const base = mix(mix(rock, vec3(dot(rock, vec3(0.34))), 0.3).mul(vec3(1.02, 0.81, 0.57)).mul(tone), vec3(0.56, 0.43, 0.29).mul(streak.mul(0.45).add(0.72)), casing.mul(0.8));
  const albedo = mix(base, vec3(0.2, 0.105, 0.085).mul(tone).mul(fine.g.add(0.4)), granite).mul(streak.mul(0.5).add(0.72));
  // sand and dust lie on every step
  const up = smoothstep(0.6, 0.95, flat.y).mul(casing.oneMinus());
  const dusty = mix(albedo, vec3(0.5, 0.36, 0.22), up.mul(0.55));
  // joints: the bottom and the ends of a block are dark. They melt away before they could flicker.
  const near = smoothstep(420, 120, away);
  const foot = smoothstep(0.0, 0.3, tag.z).mul(0.6).add(0.4);
  const ao = mix(float1, foot, near.mul(up.oneMinus()).mul(casing.oneMinus()));
  // From far away steps are thinner than a pixel. Their light is then that of the sloping side as a whole.
  const across = step(abs(flat.z), abs(flat.x));
  const slope = normalize(mix(vec3(0, 0.62, sign(flat.z)), vec3(sign(flat.x), 0.62, 0), across));
  const n = normalize(mix(flat, slope, smoothstep(260, 760, away).mul(0.8).mul(smoothstep(0.95, 0.6, flat.y))));
  const bump = texture(set.normal, st.div(3.1).add(tag.x.mul(7.3))).xy.sub(0.5).mul(smoothstep(160, 20, away).mul(1.4));
  const rough = normalize(n.add(vec3(bump.x, bump.y.mul(0.6), bump.x.negate()).mul(0.5)));
  space.finish(m, { albedo: dusty, rough: mix(vec3(0.93), vec3(0.85), casing).x, normal: rough, ao, extra: flooded(space, dusty, n), vast: true });
  m.normalNode = Fn(() => normalize(viewOf(rough)))();
  m.positionNode = space.flow(positionLocal);
  return m;
}
const float1 = float(1);
/** Materials want their normal as the camera sees it. */
export const viewOf = (n: N): N => cameraViewMatrix.mul(vec4(n, 0)).xyz;

/** The floodlights of the evening show: warm lamps on the ground that shine up the sides. */
function flooded(space: EgyptSpace, albedo: N, n: N): N {
  const p = positionWorld;
  const total = [KHUFU_P, KHAFRE, MENKAURE].map((q, i) => {
    const o = p.sub(vec3(q.x, q.y, q.z));
    const here = step(abs(o.x).max(abs(o.z)), q.base / 2 + 3);
    const fall = smoothstep(q.height * 1.25, 0, o.y).mul(0.85).add(0.15);
    const pools = mottled(vec2(o.x.add(o.z), o.y.mul(0.3)), 120).mul(0.7).add(0.55);
    return here.mul(fall).mul(pools).mul([space.flood.x, space.flood.y, space.flood.z][i]);
  });
  const facing = smoothstep(-0.5, 0.9, n.z.mul(0.5).sub(n.x.mul(0.25)).add(0.35)).mul(0.8).add(0.2);
  return albedo.mul(vec3(1, 0.56, 0.24)).mul(total[0].add(total[1]).add(total[2])).mul(facing).mul(0.62);
}

/** All nine pyramids, the ruins between them, and the stones that fell from them. Six draw calls. */
export async function buildPyramids(space: EgyptSpace, scope: AssetScope, breathe: () => Promise<void>, low: boolean): Promise<THREE.Group> {
  const g = new THREE.Group();
  const m = stone(space, await scope.textures('sandstone_cracks'));
  for (const group of [[PYRAMIDS[2]!, PYRAMIDS[3]!, PYRAMIDS[4]!, PYRAMIDS[5]!], [PYRAMIDS[1]!], [PYRAMIDS[0]!, PYRAMIDS[6]!, PYRAMIDS[7]!, PYRAMIDS[8]!]]) {
    const q = new Quads();
    for (const p of group) await lay(p, q, breathe, (p.base > 150 ? 3.6 : p.base > 60 ? 2 : 1.6) * (low ? 1.5 : 1));
    await breathe();
    const mesh = new THREE.Mesh(q.geometry(), m);
    mesh.frustumCulled = false; // the shader moves it while the ground is still small
    mesh.receiveShadow = true;
    g.add(mesh);
    await breathe();
  }

  const q = new Quads();
  const random = rng(77);
  const box = (x: number, z: number, w: number, d: number, h: number): void => {
    const y0 = groundAt(x, z) - 3;
    const y1 = y0 + 3 + h;
    // laid in courses of separate stones that weather has pushed out of line, each layer a little further in
    const rows = Math.max(1, Math.round((h + 0.6) / 0.95));
    const low = y1 - rows * ((h + 0.6) / rows);
    const corners = (k: number): [number, number, number, number] => [x - w / 2 + k, x + w / 2 - k, z - d / 2 + k, z + d / 2 - k];
    const step = Math.min(0.16, Math.min(w, d) * 0.05);
    for (let r = 0; r < rows; r++) {
      const [ya, yb] = [r === 0 ? y0 : low + (r * (h + 0.6)) / rows, low + ((r + 1) * (h + 0.6)) / rows];
      const [xa, xb, za, zb] = corners(r * step);
      for (const [sx, sz, ex, ez] of [[xa, zb, xb, zb], [xb, zb, xb, za], [xb, za, xa, za], [xa, za, xa, zb]] as const) {
        const long = Math.hypot(ex - sx, ez - sz);
        const [dx, dz] = [(ex - sx) / long, (ez - sz) / long];
        for (let a = 0; a < long - 0.01;) {
          let b = a + 1.5 + random() * 2.2;
          if (long - b < 1.2) b = long;
          const out = random() * 0.17 - 0.12;
          const slip = random() < 0.08 ? 0.35 : random() * 0.07;
          const at = (t: number, y: number, o: number): [number, number, number] => [sx + dx * t - dz * o, y, sz + dz * t + dx * o];
          const tag = random();
          q.add([at(a + 0.02, ya, out), at(b - 0.02, ya, out), at(b - 0.02, yb - slip, out), at(a + 0.02, yb - slip, out)], a, ya, b - a, yb - ya, tag, CORE);
          q.add([at(a, yb - slip, out), at(b, yb - slip, out), at(b, yb - 0.01, -0.7), at(a, yb - 0.01, -0.7)], a, 0, b - a, 0.9, tag, CORE);
          a = b;
        }
      }
    }
    // the roof: slabs of different height, some sunken
    const [xa, xb, za, zb] = corners(rows * step + 0.4);
    const [nx, nz] = [Math.max(1, Math.round((xb - xa) / 3.4)), Math.max(1, Math.round((zb - za) / 3))];
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const [x0, x1] = [xa + ((xb - xa) * a) / nx, xa + ((xb - xa) * (a + 1)) / nx];
      const [z0, z1] = [za + ((zb - za) * b) / nz, za + ((zb - za) * (b + 1)) / nz];
      const tilt = (): number => y1 - 0.02 - random() * 0.16;
      q.add([[x0, tilt(), z1], [x1, tilt(), z1], [x1, tilt(), z0], [x0, tilt(), z0]], x0, z0, x1 - x0, z1 - z0, random(), CORE);
    }
  };
  for (const [x, z, w, d, h] of RUINS)
    for (let i = 0; i < 26; i++) {
      // broken walls: long thin boxes of uneven height along a grid of rooms
      const along = i % 2 === 0;
      const len = lerp(6, 24, random());
      box(x + (random() - 0.5) * (w - (along ? len : 4)), z + (random() - 0.5) * (d - (along ? 4 : len)), along ? len : 3, along ? 3 : len, h * lerp(0.25, 1, random()));
    }
  // between the camp and the pyramids: broken walls, single tomb blocks, and trenches the diggers lined with stone
  for (const [x, z, w, d] of [[-34, -132, 34, 20], [92, -112, 30, 24], [-86, -186, 40, 26], [128, -224, 46, 26], [-70, -56, 16, 12], [74, -58, 18, 13]] as const)
    for (let i = 0; i < 15; i++) {
      const along = i % 2 === 0;
      const len = lerp(2.5, 9, random());
      box(x + (random() - 0.5) * (w - len), z + (random() - 0.5) * (d - len), along ? len : 0.9, along ? 0.9 : len, 0.35 + random() ** 2 * 1.9);
    }
  for (const [x, z, w, d] of [[34, -84, 15, 8], [-24, -98, 12, 9], [62, -86, 10, 14], [-52, -84, 9, 7]] as const) {
    for (const [dx, dz, bw, bd] of [[0, -d / 2, w, 1], [0, d / 2, w, 1], [-w / 2, 0, 1, d], [w / 2, 0, 1, d]] as const) for (let i = 0; i < 4; i++) {
      const long = bw > bd;
      const f = (i + 0.5) / 4 - 0.5;
      box(x + dx + (long ? f * bw : 0), z + dz + (long ? 0 : f * bd), long ? bw / 4.1 : bd, long ? bd : bd / 4.1, 0.5 + random() * 0.6);
    }
    box(x + w * 0.22, z - d * 0.1, 2.6, 1.7, 1.2);
  }
  for (let i = 0; i < 34; i++) box(-150 + random() * 330, -100 - random() * 165, 1.6 + random() * 3.4, 1.2 + random() * 2, 0.6 + random() * 1.5);
  // the streets of flat stone tombs west and east of Khufu's pyramid
  for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) if (random() < 0.86) box(KHUFU_P.x - 190 - i * 34 + random() * 4, KHUFU_P.z - 90 + j * 27, 22 + random() * 4, 11 + random() * 3, 2.5 + random() * 3);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) if (random() < 0.9) box(KHUFU_P.x + 265 + i * 40, KHUFU_P.z - 60 + j * 34, 28, 15, 3 + random() * 2);
  const ruins = new THREE.Mesh(q.geometry(), m);
  ruins.frustumCulled = false;
  ruins.receiveShadow = true;
  await breathe();

  const places = rubble(5, low ? 700 : 1500);
  const block = chipped(1);
  const stones = new THREE.InstancedMesh(block, stoneSmall(space), places.length);
  places.forEach((at, i) => stones.setMatrixAt(i, at));
  stones.frustumCulled = false;
  stones.receiveShadow = true;
  g.add(ruins, stones);
  return g;
}

/** A block with its corners knocked off. */
export function chipped(cuts = 2): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, 1, 1, cuts, cuts, cuts).toNonIndexed();
  const p = geo.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)] as const;
    const edge = v.filter((x) => Math.abs(x) > 0.4).length;
    const k = 1 - (edge === 3 ? 0.2 : edge === 2 ? 0.07 : 0) * (0.6 + 0.8 * Math.abs(Math.sin(v[0] * 13 + v[1] * 37 + v[2] * 71)));
    p.setXYZ(i, v[0] * k, v[1] * k, v[2] * k);
  }
  geo.computeVertexNormals();
  return geo;
}
export function stoneSmall(space: EgyptSpace): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  const p = positionWorld;
  const tone = mottled(vec2(p.x.add(p.y), p.z.sub(p.y)), 5.1);
  const albedo = mix(vec3(0.42, 0.32, 0.215), vec3(0.6, 0.48, 0.34), tone).mul(smoothstep(-0.6, 0.6, normalWorld.y).mul(0.3).add(0.75));
  space.finish(m, { albedo, rough: vec3(0.95).x, vast: true });
  return m;
}
