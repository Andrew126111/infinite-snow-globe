import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import {
  type N, Fn, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, fract, fwidth, hash, instanceIndex, length, max, mix, normalLocal, normalize, positionGeometry, positionWorld, pow, reflect, sin, smoothstep, step, texture, uv, varying, vec2, vec3, vec4,
} from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { Mass, type Paint, type V3 } from '../chongqing/mass';
import { awayFromWay, bend, CARTS, CIRCLES, EDGE, groundAt, HOLLOWS, KEPT_FREE, KIOSK, PROMENADE, SHADES } from './plan';
import { bouquet, flower, leaf, offering } from './sea';
import type { RioSpace } from './space';
import { MASTS } from './town';

const NO: V3 = [0, 0, 0];

/** A strip of ground along the bay, from q0 to q1 (metres out from the promenade). */
async function strip(q0: number, q1: number, nx: number, nq: number, breathe: () => Promise<void>): Promise<THREE.BufferGeometry> {
  const pos = new Float32Array((nx + 1) * (nq + 1) * 3), nor = new Float32Array(pos.length);
  const index: number[] = [];
  for (let j = 0; j <= nq; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1, x = 20 + 260 * u + 1500 * u ** 5, q = q0 + ((q1 - q0) * j) / nq, o = (j * (nx + 1) + i) * 3;
      pos.set([x, groundAt(0, q), q + bend(x)], o);
      nor[o + 1] = 1;
      if (i < nx && j < nq) {
        const p = j * (nx + 1) + i;
        index.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2);
      }
    }
    if (j % 12 === 11) await breathe();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}

/** Sand, promenade, avenue. */
export async function ground(space: RioSpace, scope: AssetScope, breathe: () => Promise<void>): Promise<THREE.Group> {
  const group = new THREE.Group();
  const sand = await scope.textures('sand_03');
  const paving = await scope.textures('concrete_pavement_02');
  const flowed = (g: THREE.BufferGeometry, m: THREE.MeshStandardNodeMaterial, name: string): void => {
    m.positionNode = Fn(() => {
      normalLocal.assign(vec3(0, 1, 0));
      return space.pull(space.flow(positionGeometry));
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.name = name;
    group.add(mesh);
  };
  const p = positionWorld;
  const away = length(p.sub(cameraPosition));
  const v = normalize(p.sub(cameraPosition));
  {
    const q = p.z.sub(space.bend(p.x));
    const bump = texture(sand.normal, p.xz.div(1.7)).xy.sub(0.5);
    // a hundred thousand feet have been here
    const steps = noise(p.xz.div(4.1)).rg.sub(0.5).add(noise(p.xz.div(1.35)).rg.sub(0.5).mul(0.7));
    const wet = smoothstep(space.edge.sub(13), space.edge.sub(4), q.add(noise(p.xz.div(19)).r.sub(0.5).mul(5))).max(smoothstep(44, 53, q.add(noise(p.xz.div(23)).g.sub(0.5).mul(9)))).toVar();
    const film = wet.mul(smoothstep(0.38, 0.6, noise(p.xz.div(vec2(17, 8))).r.mul(0.6).add(noise(p.xz.div(4.7)).g.mul(0.3)).add(smoothstep(-9, 0, q.sub(space.edge)).mul(0.25)).add(space.rise.mul(0.2)))).toVar();
    const near = exp(away.div(-45));
    const slope = bump.mul(0.8).add(steps.mul(0.95)).mul(wet.mul(0.9).oneMinus()).mul(near.mul(0.8).add(0.2)).add(noise(p.xz.div(2.3).add(space.time.mul(0.01))).rg.sub(0.5).mul(0.05).mul(wet)).toVar();
    const n = normalize(vec3(slope.x, 1, slope.y));
    const grain = texture(sand.map, p.xz.div(1.7)).rgb;
    const dry = grain.dot(vec3(0.33)).mul(0.9).add(0.42).mul(vec3(0.78, 0.7, 0.56)).mul(noise(p.xz.div(27)).r.mul(0.35).add(0.8)).mul(steps.x.mul(0.35).add(1));
    const f = pow(clamp(dot(v, n).add(1), 0, 1), 3).mul(0.8).add(0.09);
    // bare feet have pressed the wet sand: pairs of prints along the water, sharp only close by
    const walk = p.xz.div(vec2(0.62, 0.42)).toVar(), pace = floor(walk).toVar();
    const who = hash(pace.x.mul(37).add(pace.y.mul(1571)).add(800000)).toVar();
    const set = fract(walk).sub(0.5).add(vec2(who.sub(0.5).mul(0.3), fract(who.mul(31)).sub(0.5).mul(0.5))).mul(vec2(0.62, 0.42));
    const sole = vec2(set.x, set.y.add(set.x.mul(fract(who.mul(7)).sub(0.5).mul(0.9))));
    const print = smoothstep(1, 0.72, length(sole.div(vec2(0.13, sole.x.mul(0.12).add(0.047))))).mul(step(fract(who.mul(97)), 0.42)).mul(exp(away.div(-13))).toVar();
    // each wave leaves a thin line of foam and shells where it turned back
    const tide = (at: number, bend2: number): N => smoothstep(0.17, 0, abs(q.sub(at).sub(sin(p.x.mul(0.19).add(bend2)).mul(0.75)).sub(sin(p.x.mul(0.47).add(bend2 * 3)).mul(0.28)))).mul(smoothstep(0.42, 0.66, noise(p.xz.div(1.1)).r.mul(0.5).add(noise(p.xz.div(9)).g.mul(0.5))));
    const lines = tide(58.4, 0.4).add(tide(60.6, 2.1)).add(tide(63.2, 4)).min(1).mul(exp(away.div(-55)));
    const r = reflect(v, n);
    const seen = Fn(() => space.mirror(p, vec3(r.x, abs(r.y).add(0.01), r.z), mix(float(4), float(2), film).add(away.div(60)).min(5.5), float(75)))();
    // further along the bay the people are only a pale grain on the sand
    const crowd = step(0.55, hash(floor(p.x.mul(0.9)).add(floor(p.z.mul(0.9)).mul(811)).add(90000))).mul(smoothstep(330, 480, abs(p.x.sub(60)))).mul(smoothstep(10, 14, q)).mul(smoothstep(64, 58, q));
    // what the sea leaves behind: nets of fine foam that open and thin out
    const drift = space.time.mul(0.006);
    const net = (size: number): N => abs(noise(p.xz.div(size).add(vec2(drift, 0))).r.add(noise(p.xz.div(size * 0.71).sub(vec2(0, drift))).g).sub(1)).mul(3.2);
    const lace = smoothstep(0.3, 0.02, net(5.2)).mul(0.42).add(smoothstep(0.34, 0.05, net(1.7)).mul(0.55)).mul(smoothstep(0.3, 0.62, noise(p.xz.div(vec2(21, 11))).g.add(space.foam.mul(0.25)))).min(1).mul(space.foam).mul(smoothstep(44, 50, q)).mul(smoothstep(84, 62, q));
    // petals that have come down: one in every second hand's breadth, more of them as the night goes on
    const cell = p.xz.add(noise(p.xz.div(3.1)).rg.mul(1.6)).div(0.42), id = floor(cell).toVar();
    const own = hash(id.x.mul(73).add(id.y.mul(997)).add(700000)).toVar();
    const o = fract(cell).sub(vec2(own.mul(0.6).add(0.2), fract(own.mul(17)).mul(0.6).add(0.2)));
    const fallen = smoothstep(0.07, 0.05, length(vec2(o.x.mul(own.mul(1.2).add(0.8)), o.y)).mul(fract(own.mul(29)).mul(0.9).add(0.75))).mul(step(fract(own.mul(53)), smoothstep(8, 40, space.clock).mul(0.24).add(0.03))).mul(exp(away.div(-26)));
    const albedo = mix(mix(mix(dry, dry.mul(0.34), wet), vec3(0.75, 0.74, 0.72), crowd.mul(0.75)), vec3(0.85, 0.9, 0.92), lace.mul(0.8).max(fallen.mul(0.95)).max(lines.mul(0.3))).mul(print.mul(-0.34).add(1));
    flowed(await strip(EDGE.sand, 150, 130, 50, breathe), space.finish(new THREE.MeshStandardNodeMaterial(), { albedo, rough: mix(float(0.95), float(0.4), wet), normal: n, extra: seen.mul(f).mul(wet.mul(film.mul(0.75).add(0.35))), small: true }), 'sand');
  }
  await breathe();
  {
    // the wave mosaic, laid by hand from white limestone and black basalt in cubes of a few centimetres
    const q = p.z.sub(space.bend(p.x));
    const wave = sin(q.div(3.5).add(sin(p.x.div(8.4).mul(6.2832)).mul(0.36)).mul(6.2832));
    const blur = fwidth(q).mul(1.9).add(0.03);
    const black = smoothstep(blur.negate(), blur, wave);
    const cube = p.xz.div(0.062).add(noise(p.xz.div(1.7)).rg.mul(3));
    const c = fract(cube).sub(0.5).abs();
    const close = smoothstep(0.03, 0.008, fwidth(p.x));
    const joint = smoothstep(0.36, 0.48, max(c.x, c.y)).mul(close);
    const own = hash(floor(cube.x).add(floor(cube.y).mul(733)).add(90000)).sub(0.5).mul(close);
    const grit = texture(paving.map, p.xz.div(2.6)).g.mul(0.5).add(0.72);
    const sandy = smoothstep(0.66, 0.86, noise(p.xz.div(6)).r.add(smoothstep(2, 8, q).mul(0.18)));
    const albedo = mix(mix(vec3(0.72, 0.7, 0.64), vec3(0.045, 0.048, 0.053), black).mul(own.mul(0.35).add(1)).mul(joint.mul(-0.45).add(1)).mul(grit), vec3(0.6, 0.53, 0.42), sandy.mul(0.55));
    const n = normalize(vec3(own.mul(0.12), 1, own.mul(-0.1)));
    const f = pow(clamp(dot(v, n).add(1), 0, 1), 4).mul(0.35);
    const seen = Fn(() => space.mirror(p, reflect(v, n), float(4.5), float(26)))();
    flowed(await strip(EDGE.kerb, EDGE.sand, 130, 6, breathe), space.finish(new THREE.MeshStandardNodeMaterial(), { albedo, rough: float(0.6), normal: n, extra: seen.mul(f), small: true }), 'mosaic');
  }
  await breathe();
  {
    const q = p.z.sub(space.bend(p.x));
    const lane = (at: number, dash: boolean): N => smoothstep(0.09, 0.05, abs(q.sub(at))).mul(dash ? step(fract(p.x.div(8)), 0.45) : 1);
    const paint = max(max(lane(-10, true), lane(-13.4, true)), max(lane(-32, true), lane(-35.4, true)));
    const median = smoothstep(0.1, 0, abs(q.add(23)).sub(4.5));
    const kerb = smoothstep(0.24, 0.16, abs(abs(q.add(23)).sub(4.5)));
    const grit = texture(paving.map, p.xz.div(2.6)).g;
    // the median and the pavement before the houses carry a bold pattern of dark red, black and white stone
    const cells = noise(p.xz.div(38)).r;
    const shapes = mix(vec3(0.4, 0.38, 0.35), mix(vec3(0.06), vec3(0.24, 0.07, 0.05), step(0.53, noise(p.zx.div(31)).g)), smoothstep(0.49, 0.5, cells));
    const walk = smoothstep(-44, -44.2, q);
    const col = mix(mix(vec3(0.075, 0.078, 0.082).add(paint.mul(0.45)), shapes, max(median, walk)), vec3(0.42), kerb).mul(grit.mul(0.6).add(0.75));
    flowed(await strip(-1100, EDGE.kerb, 60, 80, breathe), space.finish(new THREE.MeshStandardNodeMaterial(), { albedo: col, rough: float(0.8) }), 'avenue');
  }
  return group;
}

// ------------------------------------------------------------------ things that stand

/** A coconut palm, 1 = about 9 m: leaning ringed trunk, crown of hanging fronds, green nuts. */
function palm(): THREE.BufferGeometry {
  const m = new Mass();
  const n = 9;
  const line = (k: number): V3 => [0.9 * k * k, 9 * k, 0.25 * k];
  for (let i = 0; i < n; i++) {
    const a = line(i / n), b = line((i + 1) / n), r0 = 0.2 - 0.09 * (i / n), r1 = 0.2 - 0.09 * ((i + 1) / n);
    for (let s = 0; s < 6; s++) {
      const t0 = (s / 6) * 6.2832, t1 = ((s + 1) / 6) * 6.2832;
      m.quad([a[0] + Math.cos(t0) * r0, a[1], a[2] + Math.sin(t0) * r0], [a[0] + Math.cos(t1) * r0, a[1], a[2] + Math.sin(t1) * r0], [b[0] + Math.cos(t1) * r1, b[1], b[2] + Math.sin(t1) * r1], [b[0] + Math.cos(t0) * r1, b[1], b[2] + Math.sin(t0) * r1], [[0, 0], [0, 0], [0, 0], [0, 0]], i % 2 ? [0.32, 0.27, 0.21, 0] : [0.27, 0.23, 0.18, 0], [Math.cos((t0 + t1) / 2), 0, Math.sin((t0 + t1) / 2)]);
    }
  }
  const top = line(1);
  for (let k = 0; k < 15; k++) {
    const a = k * 2.4, lift = 0.95 - (k / 15) * 1.25, L = 3.3 - (k % 3) * 0.3;
    const c = Math.cos(a), s = Math.sin(a);
    const at = (u: number): V3 => [top[0] + c * L * u * 0.94, top[1] + lift * L * u * 0.75 - 2.1 * u * u, top[2] + s * L * u * 0.94];
    for (let i = 0; i < 6; i++) {
      const u0 = i / 6, u1 = (i + 1) / 6, A = at(u0), B = at(u1);
      for (const w of [1, -1]) {
        const half = (u: number): number => 0.62 * Math.sin(Math.min(1, u * 1.15 + 0.12) * 2.9) + 0.05;
        const o = (q: V3, u: number): V3 => [q[0] - s * w * half(u), q[1] - 0.3 * half(u) - 0.1, q[2] + c * w * half(u)];
        m.quad(A, B, o(B, u1), o(A, u0), [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], [0.09 + (k % 4) * 0.012, 0.2 + (k % 3) * 0.02, 0.07, 0.35], [0, 1, 0]);
      }
    }
  }
  for (let k = 0; k < 7; k++) m.add({ color: 0x6f8a35, gloss: 0.4 }, new THREE.SphereGeometry(0.15, 6, 5), top[0] + Math.cos(k * 0.9) * 0.27, top[1] - 0.28 - (k % 2) * 0.12, top[2] + Math.sin(k * 0.9) * 0.27, NO, [1, 1.2, 1]);
  return m.geometry();
}

function palms(space: RioSpace): THREE.Mesh {
  const random = rng(5);
  const place: number[] = [];
  const put = (x: number, q: number, s: number): void => void place.push(x, q + bend(x), s, random() * 6.28);
  for (let x = -700; x < 900; x += Math.abs(x) > 300 ? 27 : 15) if (Math.abs(x - 66) > 6) put(x + random() * 7, -23 + random() * 3, 0.85 + random() * 0.5);
  // small groves on the sand beside the kiosks
  for (const x of [-126, -58, 6, 88, 146, 208, 262]) for (let k = 0; k < 3; k++) put(x + k * 3.4 + random() * 2, 11 + random() * 5, 0.75 + random() * 0.4);
  for (const [x, q] of [[45.5, 10], [51.5, 10.6], [73.5, 10.2], [78, 11.5], [41, 11.4], [83, 9.8]] as const) put(x, q, 0.72 + random() * 0.25);
  const g = palm();
  g.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(place), 4));
  const at = attribute('place', 'vec4');
  const m = space.painted();
  m.positionNode = Fn(() => {
    const c = at.w.cos(), s = at.w.sin();
    const q = positionGeometry.mul(at.z).toVar();
    const wind = sin(space.time.mul(1.1).add(at.x)).mul(0.03).add(sin(space.time.mul(2.3).add(q.x.mul(2)).add(at.x)).mul(0.015)).mul(q.y.div(9).pow(2));
    q.x.addAssign(wind.mul(q.y));
    const n = normalLocal.toVar();
    normalLocal.assign(vec3(n.x.mul(c).sub(n.z.mul(s)), n.y, n.x.mul(s).add(n.z.mul(c))));
    const y = mix(float(PROMENADE - 0.2), float(2.7), step(6, at.y.sub(space.bend(at.x))));
    const up = space.grown(vec3(at.x, 0, at.y));
    return vec3(q.x.mul(c).sub(q.z.mul(s)).mul(step(0.001, up)).add(at.x), y.add(q.y.mul(up)), q.x.mul(s).add(q.z.mul(c)).mul(step(0.001, up)).add(at.y));
  })();
  // leaflets: the blade is cut into fingers, deeper towards the edge
  const st = uv();
  m.opacityNode = step(fract(st.x.mul(19)), float(1.02).sub(st.y.mul(0.55)));
  m.alphaTest = 0.5;
  const mesh = new THREE.Mesh(g, m);
  (mesh as unknown as { count: number }).count = place.length / 4;
  mesh.frustumCulled = false;
  mesh.name = 'palms';
  return mesh;
}

const WOOD: Paint = { color: 0x6b4a30, gloss: 0.2 }, WHITE: Paint = { color: 0xe9e8e2, gloss: 0.25 }, STEEL: Paint = { color: 0x9aa0a4, gloss: 0.7 }, DARK: Paint = { color: 0x23272a, gloss: 0.3 };
const NUT: Paint = { color: 0x5f8a2c, gloss: 0.55 }, FLESH: Paint = { color: 0xf5f3e6, gloss: 0.4 };

/** One of the round kiosks: slatted white counter, slim posts, a wide thin roof with a lit underside. */
function kiosk(m: Mass, x: number, z: number, full: boolean): void {
  const y = PROMENADE, r = KIOSK.counter;
  const sides = full ? 28 : 10;
  for (let k = 0; k < (full ? 7 : 2); k++) {
    const h = full ? 0.1 + k * 0.135 : 0.1 + k * 0.45, tall = full ? 0.1 : 0.4;
    m.add(k % 2 ? WHITE : { color: 0xd8d5cb, gloss: 0.2 }, new THREE.CylinderGeometry(r - 0.12, r - 0.12, tall, sides, 1, true), x, y + h + tall / 2, z);
  }
  m.add(DARK, new THREE.CylinderGeometry(r - 0.18, r - 0.18, 1, sides, 1, true), x, y + 0.5, z);
  m.add({ color: 0x4c3a2b, gloss: 0.5 }, new THREE.RingGeometry(r - 0.62, r + 0.16, sides * 2), x, y + 1.08, z, [-Math.PI / 2, 0, 0]);
  m.add({ color: 0x6f5238, gloss: 0.4 }, new THREE.CylinderGeometry(r + 0.16, r + 0.16, 0.06, sides * 2, 1, true), x, y + 1.05, z);
  m.add({ color: 0x6f5238, gloss: 0.4 }, new THREE.CylinderGeometry(r - 0.62, r - 0.62, 0.06, sides, 1, true), x, y + 1.05, z);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * 6.2832;
    m.bar(STEEL, [x + Math.cos(a) * r, y + 1.05, z + Math.sin(a) * r], [x + Math.cos(a) * (r + 0.1), y + 3, z + Math.sin(a) * (r + 0.1)], 0.07);
  }
  m.add(WHITE, new THREE.CylinderGeometry(4.3, 4.45, 0.16, sides * 2), x, y + 3.12, z);
  m.add({ color: 0xffd9a6, glow: 7 }, new THREE.RingGeometry(1.5, 1.75, sides * 2), x, y + 3.03, z, [Math.PI / 2, 0, 0]);
  m.add(WHITE, new THREE.CylinderGeometry(1.6, 3.2, 0.5, sides), x, y + 3.42, z);
  // a low cold box in the middle, and above it two open shelves of bottles: you can look through to the sea
  m.box(STEEL, x + 0.5, y, z - 0.75, x + 1.1, y + 0.92, z + 0.75, 'b');
  if (!full) return;
  for (const c of [-0.72, 0.72]) m.bar(STEEL, [x + 1, y + 0.9, z + c], [x + 1, y + 1.9, z + c], 0.025);
  for (const [k, h] of [1.2, 1.56, 1.9].entries()) {
    m.box(WOOD, x + 0.88, y + h, z - 0.76, x + 1.12, y + h + 0.025, z + 0.76);
    if (k === 2) m.box({ color: 0xffd9a6, glow: 9 }, x + 0.98, y + h - 0.02, z - 0.7, x + 1.0, y + h, z + 0.7);
    else for (let i = 0; i < 11; i++) {
      const c = [0x3d6b2a, 0xb98a3a, 0xd9d4c4, 0x8a4a22, 0x4d8492][(i * 3 + k) % 5]!, s = 0.85 + ((i * 7) % 4) * 0.07;
      m.turned({ color: c, glow: 0.4, gloss: 0.9 }, [[0.034, 0], [0.034, 0.15 * s], [0.012, 0.22 * s], [0.013, 0.28 * s], [0, 0.28 * s]], x + 1, y + h + 0.025, z - 0.65 + i * 0.13, 8);
    }
  }
  for (const d of [0.5, 0.33, 0.16, -0.02]) m.add(DARK, new THREE.RingGeometry(r - d - 0.003, r - d + 0.003, sides * 2), x, y + 1.0815, z, [-Math.PI / 2, 0, 0]);
  const top = KIOSK.high;
  const nut = (nx: number, ny: number, nz: number, s = 0.105, paint = NUT): void => void m.add(paint, new THREE.SphereGeometry(s, 12, 9), nx, ny + s * 1.05, nz, [0.2, nx * 9, 0.15], [1, 1.12, 1]);
  // a heap of coconuts on ice and two opened ones with straws; clear of the postcard at the visitor's left
  const at = (a: number, d = r - 0.22): readonly [number, number] => [x + Math.sin(a) * d, z - Math.cos(a) * d];
  for (const [a, h, d] of [[-0.36, 0, 0], [-0.47, 0, 0.06], [-0.58, 0, 0], [-0.415, 0.17, 0.03], [-0.525, 0.17, 0.02], [-0.47, 0.33, 0.02], [-0.4, 0, -0.2], [-0.53, 0, -0.2]] as const) {
    const [nx, nz] = at(a, r - 0.22 + d);
    nut(nx, top + h, nz, 0.095 + (Math.abs(a * 100) % 3) * 0.005);
  }
  for (const a of [0.62, -0.75, 1.1]) {
    const [nx, nz] = at(a);
    nut(nx, top, nz);
    m.add(FLESH, new THREE.CylinderGeometry(0.05, 0.062, 0.02, 12), nx, top + 0.222, nz);
    m.bar({ color: 0xf2f0ea }, [nx, top + 0.2, nz], [nx + 0.03, top + 0.36, nz - 0.03], 0.008);
  }
  // limes, glasses, a knife on a board
  const [bx, bz] = at(0.78, r - 0.3);
  m.box(WOOD, bx - 0.16, top, bz - 0.1, bx + 0.16, top + 0.02, bz + 0.1);
  for (let k = 0; k < 7; k++) m.add({ color: 0x86a83a, gloss: 0.5 }, new THREE.SphereGeometry(0.026, 7, 6), bx - 0.1 + (k % 4) * 0.055, top + 0.045, bz - 0.04 + (k % 3) * 0.05);
  for (const a of [0.95, 1.3, -0.95]) {
    const [gx, gz] = at(a);
    m.add({ color: 0xc9d8b4, glow: 0.6, gloss: 0.9 }, new THREE.CylinderGeometry(0.038, 0.032, 0.1, 9), gx, top + 0.05, gz);
  }
  // stools
  for (const a of [1.5, 2.1, 2.7, 3.4, 4.1, 4.7]) {
    const [sx, sz] = at(a, r + 0.75);
    m.add(WOOD, new THREE.CylinderGeometry(0.17, 0.17, 0.05, 12), sx, y + 0.74, sz);
    for (let k = 0; k < 3; k++) m.bar(STEEL, [sx, y + 0.72, sz], [sx + Math.cos(k * 2.1) * 0.2, y, sz + Math.sin(k * 2.1) * 0.2], 0.022);
  }
}

/** The opened coconut that holds the globe: lower half as a bowl, the cap beside it. */
export function openCoconut(at: THREE.Vector3, r: number): Mass {
  const m = new Mass();
  const w = r * 1.42;
  const outer: [number, number][] = [[0.02, 0], [w * 0.6, 0.004], [w * 0.9, r * 0.24], [w, r * 0.55], [w * 0.985, r * 0.8]];
  m.add(NUT, new THREE.LatheGeometry(outer.map(([a, b]) => new THREE.Vector2(a, b)), 30), at.x, at.y, at.z);
  m.add({ color: 0xc9b48a }, new THREE.RingGeometry(w * 0.9, w * 0.985, 30), at.x, at.y + r * 0.8, at.z, [-Math.PI / 2, 0, 0]);
  m.add(FLESH, new THREE.RingGeometry(w * 0.8, w * 0.905, 30), at.x, at.y + r * 0.797, at.z, [-Math.PI / 2, 0, 0]);
  // cap, lying on its back
  const cx = at.x + r * 2.35, cz = at.z + r * 1.1;
  m.add(NUT, new THREE.SphereGeometry(w * 0.86, 20, 8, 0, 6.2832, 0, 1.25), cx, at.y + w * 0.84, cz, [Math.PI + 0.2, 0, 0.12]);
  m.add(FLESH, new THREE.CircleGeometry(w * 0.74, 24), cx, at.y + w * 0.57, cz, [-Math.PI / 2 + 0.2, 0.12, 0]);
  m.add({ color: 0xc9b48a }, new THREE.RingGeometry(w * 0.72, w * 0.82, 24), cx, at.y + w * 0.575, cz, [-Math.PI / 2 + 0.2, 0.12, 0]);
  bouquet(m, at.x + r * 2.7, at.y + 0.004, at.z - r * 1.0, 0.07, 0.045, 9, 8, 0.45);
  return m;
}

/** A striped sunshade with a hanging edge. */
function parasol(m: Mass, x: number, y: number, z: number, r: number, colour: number): void {
  m.bar(WHITE, [x, y, z], [x, y + 2.25, z], 0.045);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * 6.2832, b = ((k + 1) / 10) * 6.2832, t = new THREE.Color(k % 2 ? colour : 0xeceae2);
    const p = (q: number, d: number, h: number): V3 => [x + Math.cos(q) * d, y + h, z + Math.sin(q) * d];
    m.quad(p(a, r, 1.88), p(b, r, 1.88), p(b, 0.02, 2.3), p(a, 0.02, 2.3), [[0, 0], [1, 0], [1, 1], [0, 1]], [t.r, t.g, t.b, 0.1], [Math.cos((a + b) / 2) * 0.4, 1, Math.sin((a + b) / 2) * 0.4]);
    m.quad(p(a, r, 1.7), p(b, r, 1.7), p(b, r, 1.88), p(a, r, 1.88), [[0, 0], [1, 0], [1, 1], [0, 1]], [t.r, t.g, t.b, 0.1], [Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2)]);
  }
}
function deckchair(m: Mass, x: number, y: number, z: number, a: number, colour: number): void {
  const c = Math.cos(a), s = Math.sin(a);
  const at = (u: number, v: number, h: number): V3 => [x + c * v + s * u, y + h, z - s * v + c * u];
  for (const k of [-0.27, 0.27]) m.bar(STEEL, at(0.3, k, 0), at(-0.42, k, 0.95), 0.024).bar(STEEL, at(-0.25, k, 0), at(0.36, k, 0.42), 0.024);
  m.bar({ color: colour }, at(0.34, 0, 0.4), at(-0.1, 0, 0.32), 0.5, 0.014).bar({ color: colour }, at(-0.1, 0, 0.32), at(-0.4, 0, 0.92), 0.5, 0.014);
}
/** A seller's cart: a box on two wheels under a sunshade, with a lamp, and coconuts, corn or flowers on top. */
function cart(m: Mass, x: number, y: number, z: number, i: number): void {
  const colour = [0x2f7f86, 0xd9a93a, 0xb5402e, 0x3f6f96][i % 4]!;
  m.box({ color: colour, gloss: 0.4 }, x - 0.62, y + 0.32, z - 0.36, x + 0.62, y + 0.92, z + 0.36, 'b').box(WHITE, x - 0.66, y + 0.92, z - 0.4, x + 0.66, y + 0.97, z + 0.4, 'b');
  m.box(WHITE, x - 0.62, y + 0.55, z - 0.365, x + 0.62, y + 0.68, z - 0.36).box(WHITE, x - 0.62, y + 0.55, z + 0.36, x + 0.62, y + 0.68, z + 0.365);
  for (const s of [-1, 1]) m.add(DARK, new THREE.TorusGeometry(0.27, 0.035, 6, 18), x - 0.3, y + 0.29, z + s * 0.41);
  m.bar(STEEL, [x + 0.6, y + 0.8, z - 0.3], [x + 1.02, y + 0.95, z - 0.3], 0.03).bar(STEEL, [x + 0.6, y + 0.8, z + 0.3], [x + 1.02, y + 0.95, z + 0.3], 0.03).bar(STEEL, [x + 1.02, y + 0.95, z - 0.32], [x + 1.02, y + 0.95, z + 0.32], 0.035);
  parasol(m, x - 0.1, y + 0.15, z, 1.05, colour);
  m.add({ color: 0xffd9a0, glow: 26 }, new THREE.SphereGeometry(0.065, 8, 6), x + 0.3, y + 1.75, z);
  for (let k = 0; k < 9; k++) {
    const u = x - 0.5 + (k % 5) * 0.22 + (k > 4 ? 0.11 : 0), v = z - 0.2 + (k > 4 ? 0.26 : 0);
    if (i % 3 === 0) m.add(NUT, new THREE.SphereGeometry(0.1, 9, 7), u, y + 1.06, v);
    else if (i % 3 === 1) m.add({ color: 0xe2b23c, gloss: 0.3 }, new THREE.CapsuleGeometry(0.028, 0.15, 2, 7), u, y + 1.02, v, [Math.PI / 2, 0, k]);
    else m.add({ color: 0x9fb4b8, gloss: 0.7 }, new THREE.CylinderGeometry(0.085, 0.065, 0.2, 9), u, y + 1.07, v);
  }
  if (i % 3 === 2) for (let k = 0; k < 3; k++) bouquet(m, x - 0.4 + k * 0.4, y + 1.2, z, 0.2, 0.2, 12, 70 + i * 3 + k, 1.6);
}
/** Somebody on their knees who sets a candle or a flower in the sand. Looks towards +z before the turn. */
function kneeler(m: Mass, x: number, z: number, turn: number, k: number): void {
  const skin: Paint = { color: [0x8a5a3c, 0x4a2c1c, 0xb98560, 0x6b4128][k % 4]! }, cloth: Paint = { color: k % 5 === 3 ? 0xe0c25a : 0xeeece4 }, hair: Paint = { color: 0x17110d };
  const y = groundAt(x, z), c = Math.cos(turn), s = Math.sin(turn), size = k % 6 === 5 ? 0.68 : 1;
  const at = (u: number, h: number, v: number): V3 => [x + (c * u + s * v) * size, y + h * size, z + (c * v - s * u) * size];
  const limb = (p: Paint, a: V3, b: V3, r: number): void => {
    const from = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(from), L = d.length();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    const o = from.addScaledVector(d, 0.5);
    m.add(p, new THREE.CapsuleGeometry(r * size, L, 3, 8), o.x, o.y, o.z, [e.x, e.y, e.z]);
  };
  const dress = k % 2 === 0;
  for (const q of [-0.11, 0.11]) {
    limb(dress ? cloth : { color: 0xd9cfb8 }, at(q, 0.12, 0.22), at(q, 0.3, -0.16), 0.085); // thigh
    limb(skin, at(q, 0.07, 0.2), at(q, 0.06, -0.26), 0.05); // shin
    limb(skin, at(q * 1.7, 0.72, 0.16), at(q * 1.9, 0.48, 0.34), 0.042);
    limb(skin, at(q * 1.9, 0.48, 0.34), at(q * 0.7, 0.24, 0.55), 0.036);
  }
  limb(cloth, at(0, 0.36, -0.12), at(0, 0.7, 0.1), 0.16);
  if (dress) m.add(cloth, new THREE.CylinderGeometry(0.2 * size, 0.36 * size, 0.3 * size, 12, 1, true), ...at(0, 0.24, -0.02));
  limb(cloth, at(-0.13, 0.75, 0.13), at(0.13, 0.75, 0.13), 0.075);
  limb(skin, at(0, 0.78, 0.14), at(0, 0.9, 0.24), 0.052);
  // the head is bent over the candle
  const ball = (p: Paint, r: number, u: number, h: number, v: number, stretch: V3): void => void m.add(p, new THREE.SphereGeometry(r * size, 9, 7), ...at(u, h, v), [0, turn, 0], stretch);
  ball(skin, 0.1, 0, 0.96, 0.31, [0.86, 1.08, 1]);
  ball(skin, 0.018, 0, 0.93, 0.412, [0.8, 1.2, 1]);
  for (const q of [-0.036, 0.036]) ball(hair, 0.011, q, 0.963, 0.399, [1.3, 0.6, 0.6]);
  ball(hair, 0.113, 0, 1.0, 0.275, [0.93, 1.02, 1.08]);
  if (dress) limb(hair, at(0, 0.98, 0.2), at(0, 0.74, 0.02), 0.068);
}

/** Tents, sunshades, cool boxes, chairs, nets, the lifeguard post, loudspeaker towers and floodlight masts. */
async function furniture(space: RioSpace, breathe: () => Promise<void>): Promise<THREE.Mesh> {
  const m = new Mass();
  const random = rng(41);
  const clear = (x: number, z: number, d: number): boolean => awayFromWay(x, z) > d;
  for (const x of MASTS) {
    const z = bend(x) - 11;
    m.add(STEEL, new THREE.CylinderGeometry(0.11, 0.2, 18, 7), x, PROMENADE + 9, z);
    m.box({ color: 0xdfeaf5, glow: 16 }, x - 1.5, 20.6, z + 0.2, x + 1.5, 21.5, z + 0.5);
  }
  for (const x of [-330, -262, -196, -126, -58, 140, 208, 262, 330]) kiosk(m, x, bend(x) + 4.6, false);
  // white party tents with a warm lamp under each
  for (let i = 0; i < 74; i++) {
    if (i % 20 === 0) await breathe();
    const x = -230 + random() * 520, q = 13 + random() * 30, z = q + bend(x);
    if (!clear(x, z, 9.5)) continue;
    const y = groundAt(x, z), s = 1.5 + random() * 0.5;
    if (random() < 0.42) {
      for (const [i2, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        m.bar(STEEL, [x + i2 * s, y, z + j * s], [x + i2 * s, y + 2.2, z + j * s], 0.05);
        const k: V3 = [x, y + 3.2, z];
        const [a, b] = [[x + i2 * s, y + 2.2, z + j * s], [x - j * s, y + 2.2, z + i2 * s]] as const;
        m.quad(a, b, k, k, [[0, 0], [1, 0], [1, 1], [0, 1]], [0.8, 0.79, 0.75, 1], [i2 - j, 1.6, j + i2]);
      }
      m.box({ color: 0xffca86, glow: 14 }, x - 0.09, y + 2.3, z - 0.09, x + 0.09, y + 2.5, z + 0.09);
      m.box(WOOD, x - 0.8, y + 0.68, z - 0.4, x + 0.8, y + 0.74, z + 0.4).box({ color: 0x3f6f96 }, x + 0.9, y, z - 0.3, x + 1.5, y + 0.45, z + 0.2);
    } else {
      const c = [0xc9402f, 0xe8b13a, 0x2f6fa0, 0xf0eee6, 0x3f8a5a][Math.floor(random() * 5)]!;
      m.bar(WHITE, [x, y, z], [x, y + 2.05, z], 0.04);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * 6.2832, b = ((k + 1) / 8) * 6.2832, t = new THREE.Color(k % 2 ? c : 0xeceae2);
        m.quad([x + Math.cos(a) * 1.15, y + 1.72, z + Math.sin(a) * 1.15], [x + Math.cos(b) * 1.15, y + 1.72, z + Math.sin(b) * 1.15], [x, y + 2.1, z], [x, y + 2.1, z], [[0, 0], [1, 0], [1, 1], [0, 1]], [t.r, t.g, t.b, 0], [0, 1, 0]);
      }
      for (const [ox, oz] of [[0.9, 0.6], [-0.8, 0.8]] as const) {
        m.box({ color: c }, x + ox - 0.27, y + 0.34, z + oz - 0.25, x + ox + 0.27, y + 0.38, z + oz + 0.25);
        m.box({ color: c }, x + ox - 0.27, y + 0.38, z + oz - 0.28, x + ox + 0.27, y + 0.88, z + oz - 0.24);
        for (const q2 of [-0.25, 0.25]) m.bar(STEEL, [x + ox + q2, y, z + oz + 0.2], [x + ox + q2, y + 0.5, z + oz - 0.25], 0.025);
      }
      m.box({ color: random() < 0.5 ? 0x3f6f96 : 0xb5402e }, x - 0.3, y, z - 0.75, x + 0.35, y + 0.42, z - 0.35).box(WHITE, x - 0.32, y + 0.42, z - 0.77, x + 0.37, y + 0.48, z - 0.33);
    }
  }
  for (const [i, [x, z]] of SHADES.entries()) {
    if (i % 5 === 0) await breathe();
    const y = groundAt(x, z), c = [0xc9402f, 0xe8b13a, 0x2f6fa0, 0x3f8a5a][i % 4]!;
    parasol(m, x, y, z, 1.25, c);
    for (const [ox, oz, a] of [[0.85, 0.5, 0.3], [-0.85, 0.6, -0.4]] as const) deckchair(m, x + ox, y, z + oz, a, c);
    m.box({ color: i % 2 ? 0x3f6f96 : 0xb5402e, gloss: 0.4 }, x - 0.3, y, z - 0.8, x + 0.32, y + 0.4, z - 0.4, 'b').box(WHITE, x - 0.32, y + 0.4, z - 0.82, x + 0.34, y + 0.47, z - 0.38, 'b');
  }
  for (const [i, [x, z]] of CARTS.entries()) {
    if (i % 3 === 0) await breathe();
    cart(m, x, groundAt(x, z), z, i);
  }
  await breathe();
  // towers of loudspeakers and small screens, every eighty metres
  for (const x of [-214, -132, 118, 196, 270]) {
    const z = 30 + bend(x), y = 2.5;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.bar(STEEL, [x + i * 1.3, y, z + j * 1.3], [x + i * 1.3, y + 9, z + j * 1.3], 0.09);
    for (let k = 0; k < 4; k++) m.box(DARK, x - 1.1, y + 4.2 + k * 1.15, z - 0.6, x + 1.1, y + 5.2 + k * 1.15, z + 0.9);
    m.box({ color: 0xffc27a, glow: 12 }, x - 1.2, y + 9, z - 0.2, x + 1.2, y + 9.3, z + 0.2);
  }
  // lifeguard post 3: a slim concrete tower with a cabin
  m.box({ color: 0xd9d4c8 }, -54.5, 2.4, 11, -51.5, 5.6, 14, 'b').box({ color: 0xc4502f }, -55.2, 5.6, 10.4, -50.8, 8, 14.6).box({ color: 0xcfe6ee, glow: 3, gloss: 0.8 }, -55, 6.4, 14.6, -51, 7.6, 14.66).box(WHITE, -55.8, 8, 10, -50.2, 8.3, 15.2);
  // volleyball nets
  for (const x of [-92, 96]) {
    for (const k of [-4.2, 4.2]) m.bar(WHITE, [x, 2.4, 24 + k], [x, 5, 24 + k], 0.07);
    m.box({ color: 0xd8d6cc }, x - 0.01, 4.72, 19.8, x + 0.01, 4.8, 28.2).box({ color: 0xd8d6cc }, x - 0.01, 3.9, 19.8, x + 0.01, 3.95, 28.2);
  }
  // buses, vans and stalls on the closed avenue
  for (let x = -260; x < 330; x += 19) {
    const z = bend(x) - 33 - random() * 5, c = [0xd9d9d4, 0x3b5a7a, 0xa3452e, 0x2c3338][Math.floor(random() * 4)]!;
    m.box({ color: c, gloss: 0.6 }, x, 3.6, z, x + 5.2, 5.6, z + 2.1).box({ color: 0xffe0ae, glow: 5 }, x + 0.4, 4.7, z + 2.1, x + 4.6, 5.3, z + 2.13);
  }
  const mat = space.painted({ small: true });
  mat.positionNode = Fn(() => vec3(positionGeometry.x, positionGeometry.y.mul(space.grown(positionGeometry)), positionGeometry.z))();
  const mesh = new THREE.Mesh(m.geometry(), mat);
  mesh.name = 'furniture';
  return mesh;
}

// ------------------------------------------------------------------ candles, flowers, lamps

/** Hollows in the sand, sheltered from the wind, with candles and flowers around them. */

const nearest = (x: number, z: number): number => HOLLOWS.reduce((best, [a, b], i) => (Math.hypot(a - x, b - z) < Math.hypot(HOLLOWS[best]![0] - x, HOLLOWS[best]![1] - z) ? i : best), 0);
export class Small {
  readonly group = new THREE.Group();
  readonly hollows: THREE.Vector3[] = HOLLOWS.map(([x, z]) => new THREE.Vector3(x, groundAt(x, z) + 0.25, z));
  readonly bulbs: THREE.Vector3[] = [];
  private readonly lit = new Float32Array(HOLLOWS.length);
  private swing = 0;
  private readonly wave = { value: 0 };
  private bulbMesh!: THREE.InstancedMesh;
  private readonly rest: THREE.Vector3[] = [];

  constructor(private readonly space: RioSpace) {}
  async build(breathe: () => Promise<void>): Promise<this> {
    const random = rng(99);
    const m = new Mass();
    const flames: number[] = [];
    for (const [h, [hx, hz]] of HOLLOWS.entries()) {
      await breathe();
      const boat = offering();
      m.add({ color: 0xe8ecec, gloss: 0.2 }, boat, hx, groundAt(hx, hz) + 0.02, hz, [0, 0.4 + h, 0]);
      for (let i = 0; i < 15; i++) {
        const a = (i / 15) * 6.283 + random() * 0.3, r = 0.62 + random() * 0.35;
        const x = hx + Math.cos(a) * r, z = hz + Math.sin(a) * r, y = groundAt(x, z), tall = 0.05 + random() * random() * 0.14;
        m.add({ color: random() < 0.72 ? 0xd9cfb8 : 0x7fa3b4, glow: 0.8 }, new THREE.CylinderGeometry(0.017, 0.019, tall, 6), x, y + tall / 2, z);
        flames.push(x, y + tall + 0.02, z, h);
      }
      bouquet(m, hx + 0.9, groundAt(hx, hz) + 0.03, hz - 0.75, 0.34, 0.16, 16, 20 + h);
      bouquet(m, hx - 0.85, groundAt(hx, hz) + 0.03, hz + 0.7, 0.3, 0.14, 12, 40 + h);
    }
    const pools: number[] = [];
    for (const [i, [cx, cz]] of CIRCLES.entries()) {
      if (i % 3 === 0) await breathe();
      const r = 0.3 + random() * 0.22, n = 7 + Math.floor(random() * 5), near = nearest(cx, cz);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 6.283 + random() * 0.25, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = groundAt(x, z), tall = 0.04 + random() * random() * 0.13;
        m.add({ color: random() < 0.75 ? 0xd9cfb8 : 0x7fa3b4, glow: 0.8 }, new THREE.CylinderGeometry(0.016, 0.018, tall, 6), x, y + tall / 2, z);
        flames.push(x, y + tall + 0.02, z, near);
      }
      bouquet(m, cx, groundAt(cx, cz) + 0.02, cz, r * 0.62, r * 0.55, 9, 100 + i);
      pools.push(cx, groundAt(cx, cz) + 0.035, cz, (groundAt(cx, cz + 1) - groundAt(cx, cz - 1)) / 2);
    }
    // people on their knees beside the circles, on the side away from your lane
    let k = 0;
    for (const [i, [cx, cz]] of [...HOLLOWS, ...CIRCLES].entries()) {
      // nobody between you and the wave where it stands up
      if ((i > HOLLOWS.length && i % 2) || (cz > 62 && cx > -8 && cx < 14)) continue;
      await breathe();
      const side = cz > 57 ? Math.sign(cz - 61.5) : 0, out = side ? [0.25 - (i % 3) * 0.25, side] : [Math.sign(cx - (63.2 - cz * 0.21)), 0.2];
      const r = (i < HOLLOWS.length ? 1.05 : 0.72) + 0.38, L = Math.hypot(out[0]!, out[1]!);
      for (const turn of i % 3 === 0 ? [-0.55, 0.45] : [0.1]) {
        const a = Math.atan2(out[0]!, out[1]!) + turn;
        kneeler(m, cx + Math.sin(a) * r * Math.min(1, L + 1), cz + Math.cos(a) * r, a + Math.PI, k++);
      }
    }
    // long stemmed gladioli and roses stuck in the sand or left by the last wave
    for (let i = 0; i < 110; i++) {
      if (i % 15 === 0) await breathe();
      const x = -36 + random() * 90, z = 57.5 + random() * 8.5;
      const d = awayFromWay(x, z);
      if (d < 0.9) continue;
      const y = groundAt(x, z) + 0.03, a = random() * 6.28, L = 0.35 + random() * 0.25;
      m.bar({ color: 0x4f7a3c }, [x, y, z], [x + Math.cos(a) * L, y + 0.02, z + Math.sin(a) * L], 0.012);
      for (let k = 0; k < 5; k++) flower(m, x + Math.cos(a) * L * (0.55 + k * 0.11), y + 0.01, z + Math.sin(a) * L * (0.55 + k * 0.11), 0.05 - k * 0.006, random, 2);
      for (let k = 0; k < 2; k++) leaf(m, x + Math.cos(a) * L * 0.2, y, z + Math.sin(a) * L * 0.2, a + (k ? 0.35 : -0.35), 0.2);
    }
    // what a party leaves beside its lane: towels, sandals, cool boxes, chairs, buckets with bottles, drums
    for (let i = 0; i < 230; i++) {
      if (i % 25 === 0) await breathe();
      const x = 24 + random() * 58, z = 9 + random() * 46, d = awayFromWay(x, z);
      if (d < 1.5 || d > 9 || KEPT_FREE.some(([a, b, r]) => Math.hypot(x - a, z - b) < r + 0.5)) continue;
      const y = groundAt(x, z), a = random() * 6.28, c = Math.cos(a), s = Math.sin(a), kind = random();
      const at = (u: number, v: number, h: number): V3 => [x + c * u - s * v, y + h, z + s * u + c * v];
      const col = [0x2f6fa0, 0xd8b04a, 0xb8452f, 0xe9e6dc, 0x4a8a6a, 0xd98a9a][i % 6]!;
      if (kind < 0.3) {
        const t = new THREE.Color(col);
        for (let k = 0; k < 6; k++) m.quad(at(-0.85 + k * 0.283, -0.42, 0.035), at(-0.85 + (k + 1) * 0.283, -0.42, 0.04), at(-0.85 + (k + 1) * 0.283, 0.42, 0.045), at(-0.85 + k * 0.283, 0.42, 0.035), [[0, 0], [1, 0], [1, 1], [0, 1]], k % 2 ? [t.r, t.g, t.b, 0] : [0.75, 0.73, 0.68, 0], [0, 1, 0]);
        m.box(WOOD, x - 0.14, y + 0.04, z - 0.1, x + 0.14, y + 0.26, z + 0.1, 'b');
      } else if (kind < 0.62) for (const k of [-0.07, 0.07]) {
        m.bar({ color: col }, at(-0.13, k, 0.03), at(0.13, k, 0.035), 0.085, 0.02);
        m.bar(DARK, at(0.0, k - 0.035, 0.045), at(0.09, k, 0.065), 0.012);
      } else if (kind < 0.76) {
        m.add({ color: 0xa9b2b8, gloss: 0.8 }, new THREE.CylinderGeometry(0.16, 0.12, 0.24, 12), x, y + 0.12, z);
        for (let k = 0; k < 3; k++) m.turned({ color: k ? 0x2f5a35 : 0xb98a3a, gloss: 0.8 }, [[0.038, 0], [0.038, 0.16], [0.014, 0.24], [0.016, 0.31], [0, 0.31]], x + Math.cos(k * 2.1) * 0.06, y + 0.12, z + Math.sin(k * 2.1) * 0.06, 8);
      } else if (kind < 0.9) {
        m.add({ color: col }, new THREE.CylinderGeometry(0.2, 0.2, 0.34, 14), x, y + 0.17, z).add({ color: 0xe8e0cc }, new THREE.CircleGeometry(0.195, 14), x, y + 0.345, z, [-Math.PI / 2, 0, 0]);
      } else {
        for (const k of [-0.24, 0.24]) m.bar(STEEL, at(-0.25, k, 0.02), at(0.28, k, 0.52), 0.022).bar(STEEL, at(0.25, k, 0.02), at(-0.28, k, 0.95), 0.022);
        m.bar({ color: col }, at(0.22, 0, 0.4), at(-0.1, 0, 0.36), 0.46, 0.012).bar({ color: col }, at(-0.1, 0, 0.36), at(-0.28, 0, 0.93), 0.46, 0.012);
      }
    }
    await breathe();
    const things = new THREE.Mesh(m.geometry(), this.space.painted({ small: true }));
    await breathe();
    things.name = 'candles and flowers';
    this.group.add(things, this.pools(pools), this.flames(flames), this.words());
    await breathe();
    this.bulbMesh = this.string();
    this.group.add(this.bulbMesh);
    return this;
  }

  /** Candle light on the sand round the small circles. The six hollows have real light. */
  private pools(list: number[]): THREE.Mesh {
    const g = new THREE.PlaneGeometry(3.6, 3.6).rotateX(-Math.PI / 2);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(list), 4));
    const a = attribute('at', 'vec4');
    const m = new THREE.MeshBasicNodeMaterial({ ...GLOW });
    m.positionNode = positionGeometry.add(a.xyz).add(vec3(0, positionGeometry.z.mul(a.w), 0)); // lies on the slope
    m.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      return vec4(vec3(1, 0.47, 0.16).mul(exp(d.mul(d).mul(-9)).mul(0.34)).mul(smoothstep(1, 0.7, d)), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = list.length / 4;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.name = 'candle light';
    return mesh;
  }
  private flames(list: number[]): THREE.Mesh {
    const s = this.space;
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(list), 4));
    const a = attribute('at', 'vec4');
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    const power = s.lamps.element(a.w.toInt()).w;
    const own = hash(instanceIndex);
    const flick = sin(s.time.mul(9).add(own.mul(80))).mul(sin(s.time.mul(5.3).add(own.mul(33)))).mul(s.calm.oneMinus().mul(0.18).add(0.02));
    m.positionNode = a.xyz.add(vec3(flick.mul(0.02), 0.012, 0));
    m.scaleNode = vec2(power.mul(0.16).add(0.24));
    const f = varying(flick);
    m.colorNode = Fn(() => {
      const c = uv().sub(0.5).mul(2);
      const tear = length(vec2(c.x.mul(float(17).add(c.y.mul(60)).max(12)), c.y.mul(8.5)));
      const d = length(c);
      return vec4(mix(vec3(1, 0.5, 0.13), vec3(1, 0.86, 0.6), smoothstep(1, 0.3, tear)).mul(smoothstep(1, 0.45, tear).mul(3)).add(vec3(1, 0.42, 0.12).mul(exp(d.mul(-5)).mul(0.33)).mul(smoothstep(1, 0.6, d))).mul(f.add(1)), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = list.length / 4;
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    mesh.name = 'flames';
    return mesh;
  }

  /** Bulbs on wires, from the roof of the kiosk to poles in the sand. */
  private string(): THREE.InstancedMesh {
    const y = PROMENADE;
    const wires: [V3, V3][] = [];
    const roof = (a: number): V3 => [KIOSK.x + Math.cos(a) * 4.35, y + 3.05, KIOSK.z + Math.sin(a) * 4.35];
    const poles: V3[] = [[56, y + 3.7, -4.6], [56, y + 2.9, 13], [72, y + 3.4, 15.5], [79, y + 3.7, 2], [66, y + 3.8, -6]];
    poles.forEach((p, i) => {
      wires.push([roof([3.9, 2.4, 1.2, 0, 4.7][i]!), p]);
      wires.push([p, poles[(i + 1) % poles.length]!]);
    });
    const m = new Mass();
    poles.forEach((p) => m.bar(DARK, [p[0], y - 0.9, p[2]], [p[0], p[1] + 0.1, p[2]], 0.06));
    for (const [a, b] of wires) {
      const L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(3, Math.round(L / 0.62));
      let last: V3 = a;
      for (let i = 1; i <= n; i++) {
        const k = i / n, p: V3 = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - 4 * k * (1 - k) * L * 0.055, a[2] + (b[2] - a[2]) * k];
        m.bar(DARK, last, p, 0.01);
        last = p;
        if (i < n) this.rest.push(new THREE.Vector3(p[0], p[1] - 0.07, p[2]));
      }
    }
    kiosk(m, KIOSK.x, KIOSK.z, true);
    const stand = new THREE.Mesh(m.geometry(), this.space.painted({ small: true }));
    stand.name = 'kiosk';
    this.group.add(stand);
    const mat = new THREE.MeshBasicNodeMaterial();
    mat.colorNode = vec3(2.6, 1.5, 0.62);
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.042, 8, 6), mat, this.rest.length);
    mesh.frustumCulled = false;
    mesh.name = 'bulbs';
    this.rest.forEach((p) => this.bulbs.push(p.clone()));
    return mesh;
  }

  /** The sign on the roof edge. */
  private words(): THREE.Group {
    const g = new THREE.Group();
    for (const [text, w, x, z, yaw, h] of [['MARÉ ALTA', 3.4, KIOSK.x, KIOSK.z - 4.46, Math.PI, 3.55], ['ÁGUA DE COCO', 1.7, KIOSK.x - 2.02, KIOSK.z - 1.02, Math.PI + 1.1, 0.62]] as const) {
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 200;
      const k = c.getContext('2d')!;
      k.font = '600 150px "Avenir Next", "Futura", "Trebuchet MS", sans-serif';
      k.textAlign = 'center';
      k.textBaseline = 'middle';
      k.fillStyle = '#fff';
      k.fillText(text, 512, 108, 980);
      const t = new THREE.CanvasTexture(c);
      t.anisotropy = 8;
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      const a = texture(t, uv()).a;
      m.colorNode = vec4(x === KIOSK.x ? vec3(1.5, 1.05, 0.6) : vec3(0.05, 0.16, 0.13), a);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.195), m);
      mesh.position.set(x, PROMENADE + h, z);
      mesh.rotation.y = yaw;
      mesh.renderOrder = 3;
      mesh.name = text;
      g.add(mesh);
    }
    return g;
  }

  touchCandles(i: number): void {
    this.lit[i] = 1;
  }
  touchString(): void {
    this.swing = 1;
  }

  private readonly m4 = new THREE.Matrix4();
  update(dt: number, time: number, calm: boolean): void {
    for (let i = 0; i < HOLLOWS.length; i++) {
      this.lit[i] = this.lit[i]! * Math.exp(-dt * 0.4);
      const h = this.hollows[i]!;
      const flick = calm ? 1 : 1 + 0.09 * Math.sin(time * 7.3 + i * 2) * Math.sin(time * 4.1 + i);
      (this.space.lamps.array[i] as THREE.Vector4).set(h.x, h.y + 0.05, h.z, 0.5 * flick * (1 + 2.2 * this.lit[i]!));
    }
    (this.space.lamps.array[6] as THREE.Vector4).set(KIOSK.x, PROMENADE + 2.75, KIOSK.z - 1.5, 2.6 * (1 + this.swing * 0.3));
    this.swing *= Math.exp(-dt * 0.55);
    this.wave.value += dt;
    this.rest.forEach((p, i) => {
      const s = Math.sin(this.wave.value * 5 - i * 0.55) * this.swing * 0.16 + Math.sin(time * 0.9 + i * 0.4) * 0.012;
      const at = this.bulbs[i]!.set(p.x + s * 0.5, p.y + Math.abs(s) * 0.4, p.z + s);
      const k = 1 + Math.max(0, Math.sin(this.wave.value * 5 - i * 0.55)) * this.swing * 0.8;
      this.bulbMesh.setMatrixAt(i, this.m4.makeScale(k, k * 1.15, k).setPosition(at));
    });
    this.bulbMesh.instanceMatrix.needsUpdate = true;
  }
}

export async function standing(space: RioSpace, breathe: () => Promise<void>): Promise<THREE.Mesh[]> {
  const trees = palms(space);
  await breathe();
  return [trees, await furniture(space, breathe)];
}
