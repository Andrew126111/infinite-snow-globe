import * as THREE from 'three/webgpu';
import { lerp, rng } from '../../core/math';
import { type N, Fn, attribute, exp, float, floor, fract, fwidth, hash, length, max, mix, normalLocal, normalWorld, positionGeometry, positionWorld, smoothstep, step, uv, varying, varyingProperty, vec2, vec3, vec4 } from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise, noiseAt } from '../../materials/noise';
import { Mass, type Paint, type V3 } from '../chongqing/mass';
import { BUILDINGS } from './map';
import { bend, PROMENADE } from './plan';
import type { RioSpace } from './space';

const DEG = Math.PI / 180;
const counted = (g: THREE.BufferGeometry, m: THREE.Material, n: number, name: string): THREE.Mesh => {
  const mesh = new THREE.Mesh(g, m);
  (mesh as unknown as { count: number }).count = n;
  mesh.frustumCulled = false;
  mesh.name = name;
  return mesh;
};

/** One block of flats, 1 x 1 x 1: a shaft and the recessed floor on its roof that nearly every house here has. */
function block(): THREE.BufferGeometry {
  const m = new Mass();
  const ring = (y0: number, y1: number, s: number): void => {
    const h = s / 2;
    const c: [number, number][] = [[-h, h], [h, h], [h, -h], [-h, -h]];
    c.forEach((a, i) => {
      const b = c[(i + 1) % 4]!;
      m.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [[0, y0], [1, y0], [1, y1], [0, y1]], [0, i % 2, 0, 0], [a[0] + b[0], 0, a[1] + b[1]]);
    });
    m.quad([-h, y1, h], [h, y1, h], [h, y1, -h], [-h, y1, -h], [[0, 1], [0, 1], [0, 1], [0, 1]], [1, 0, 0, 0], [0, 1, 0]);
  };
  ring(0, 0.93, 1);
  ring(0.93, 1, 0.74);
  return m.geometry();
}

/** Pale plaster, long balconies, curtains, blue television light, bright shops below: all in the shader. */
function houseMaterial(space: RioSpace): THREE.MeshBasicNodeMaterial {
  const place = attribute('place', 'vec4'), size = attribute('size', 'vec4');
  const s = varying(size), tag = varying(attribute('tag', 'vec4'));
  const m = new THREE.MeshBasicNodeMaterial();
  m.positionNode = Fn(() => {
    const c = place.w.cos(), q = place.w.sin();
    const spin = (v: N): N => vec3(v.x.mul(c).sub(v.z.mul(q)), v.y, v.x.mul(q).add(v.z.mul(c)));
    normalLocal.assign(spin(normalLocal));
    const up = space.grown(place.xyz);
    return space.pull(spin(positionGeometry.mul(size.xyz)).mul(vec3(step(0.001, up), up, step(0.001, up))).add(place.xyz));
  })();
  m.colorNode = Fn(() => {
    const st = uv();
    const own = (k: number): N => hash(floor(s.w.mul(997)).add(k));
    const run = mix(s.x, s.z, tag.y);
    const bay = mix(float(2.6), float(4.4), own(1));
    const g = vec2(st.x.mul(run).div(bay), st.y.mul(s.y).sub(4.6).div(3.05)).toVar();
    const px = max(fwidth(g.x), fwidth(g.y)).toVar();
    const cell = floor(g), f = fract(g);
    const r = hash(cell.x.add(cell.y.mul(113)).add(floor(s.w.mul(4001))).add(5000)).toVar();
    const share = own(2).mul(0.42).add(0.14);
    const lit = step(r, share);
    const tone = mix(mix(vec3(1, 0.6, 0.28), vec3(1, 0.85, 0.62), hash(cell.x.mul(7).add(cell.y.mul(31)).add(6000))), vec3(0.45, 0.62, 1), step(0.9, hash(cell.x.mul(17).add(cell.y.mul(5)).add(7000))));
    // glass doors behind a balcony: parapet below, the slab of the next floor as a pale line above
    const pane = smoothstep(0.06, 0.12, f.x).mul(smoothstep(0.95, 0.88, f.x)).mul(smoothstep(0.34, 0.4, f.y)).mul(smoothstep(0.9, 0.84, f.y));
    const slab = smoothstep(0.3, 0.26, f.y).mul(step(0.35, own(3)));
    const dim = hash(cell.x.mul(53).add(cell.y.mul(19)).add(9000));
    const curtain = noise(vec2(g.x.mul(0.6), cell.y.mul(0.13)).add(own(8))).g.mul(1.1).add(0.15).mul(dim.mul(dim).mul(0.9).add(0.22));
    const melt = smoothstep(0.35, 1.1, px);
    const upper = step(0, g.y);
    const rooms = tone.mul(mix(lit.mul(pane).mul(curtain), share.mul(0.2), melt)).mul(0.95).mul(upper);
    const paint = mix(vec3(0.7, 0.67, 0.6), mix(vec3(0.68, 0.5, 0.36), vec3(0.42, 0.5, 0.55), step(0.5, own(5))), step(0.5, own(4))).mul(own(6).mul(0.5).add(0.6));
    const stain = noise(vec2(st.x.mul(run).div(40), st.y.mul(s.y).div(90)).add(s.w)).r.mul(0.5).add(0.62);
    const wall = paint.mul(stain).mul(mix(float(0.7), float(1.1), slab)).mul(mix(pane.mul(0.62).oneMinus(), float(0.75), melt));
    const p = positionWorld;
    const n = normalWorld;
    const roof = tag.x;
    const y = st.y.mul(s.y);
    // shops, bars and street lamps at the foot; floodlight thrown back by the sand; bursts over the sea
    const foot = exp(y.div(-6)).mul(vec3(1, 0.66, 0.38)).mul(0.6);
    const sand = vec3(0.8, 0.88, 1).mul(clampUp(n.z)).mul(0.3).mul(exp(y.div(-52)));
    const light = foot.add(sand).add(vec3(0.03, 0.035, 0.045)).add(space.bursts(p, n, 0.2).mul(0.55));
    const shop = step(g.y, 0).mul(roof.oneMinus()).mul(smoothstep(0.1, 0.2, fract(st.x.mul(run).div(7)))).mul(step(0.4, hash(floor(st.x.mul(run).div(7)).add(floor(s.w.mul(700))).add(8000))));
    const col = mix(wall, vec3(0.2), roof).mul(light).add(rooms.mul(roof.oneMinus())).add(vec3(1, 0.74, 0.45).mul(shop).mul(0.7));
    return vec4(col, 1);
  })();
  return m;
}
const clampUp = (n: N): N => n.mul(0.6).add(0.4).clamp(0, 1);

/** The front of the sea and what stands behind it, from the map. */
function houses(space: RioSpace): THREE.Mesh {
  const random = rng(77);
  const place: number[] = [], size: number[] = [];
  const put = (x: number, z: number, w: number, d: number, turn: number, h: number): void => {
    place.push(x, PROMENADE - 0.5, z, turn * DEG);
    size.push(w, h, d, random());
  };
  const taken: [number, number, number][] = [];
  for (const [x, z, w, d, turn, h] of BUILDINGS) {
    const q = z - bend(x);
    // on the avenue nearly every house has eleven or twelve storeys; behind it they are more uneven
    put(x, z, w, d, turn, h || (q > -110 ? 34 + random() * 7 : 20 + random() * 24));
    taken.push([x, z, Math.max(w, d) / 2]);
  }
  // the map leaves gaps where footprints are missing; the front has none in reality
  for (let x = -1500; x < 1750; x += 23) {
    const slope = (x > 0 ? 2 * x / 10000 : 2 * x / 4600);
    if (x > 318 && x < 452) continue;
    for (const [back, tall] of [[74, 37], [112, 38], [152, 44], [196, 40]] as const) {
      if (back > 80 && Math.abs(x) > 900) continue;
      const z = bend(x) - back - random() * 5;
      if (taken.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + 10)) continue;
      put(x, z, 21, 26, -Math.atan(-slope) / DEG, tall - 6 + random() * 11);
    }
  }
  const g = block();
  g.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(place), 4));
  g.setAttribute('size', new THREE.InstancedBufferAttribute(new Float32Array(size), 4));
  return counted(g, houseMaterial(space), place.length / 4, 'houses');
}

/** Copacabana Palace (1923): a long pale front with a taller middle, tall windows and a heavy cornice, lit from below. */
function palace(space: RioSpace): THREE.Mesh {
  const m = new Mass();
  const cream: Paint = { color: 0xe9dfc8, glow: 1 }, stone: Paint = { color: 0xf3ead6, glow: 2 }, warm: Paint = { color: 0xffc987, glow: 9 }, dim: Paint = { color: 0x8a744f, glow: 2 }, roof: Paint = { color: 0x4a4640 };
  const wing = (x0: number, x1: number, z: number, floors: number, grand: boolean): void => {
    const y = PROMENADE, f = 3.9, top = y + 2 + floors * f;
    m.box(cream, x0, y, z - 22, x1, top, z, 'bt');
    m.box(roof, x0, top, z - 22, x1, top + 0.3, z, 'b');
    for (const [h, out, tall] of [[5.6, 0.5, 0.5], [top - y - 4, 0.6, 0.4], [top - y - 0.2, 1.1, 0.9]] as const) m.box(stone, x0 - out, y + h, z, x1 + out, y + h + tall, z + out, 'k');
    for (let x = x0 + 2.4; x < x1 - 1; x += 3.6) {
      for (let k = 0; k < floors; k++) {
        const a = y + 2.6 + k * f;
        const lit = (Math.sin(x * 12.9 + k * 78.2) * 43758.5) % 1;
        m.box(Math.abs(lit) < 0.5 ? warm : dim, x - 0.65, a, z, x + 0.65, a + (k ? 2.2 : 2.7), z + 0.06, 'k');
        if (k > 0) m.box(stone, x - 0.95, a - 0.35, z, x + 0.95, a - 0.15, z + 0.7, 'k');
      }
      if (grand) m.box(stone, x + 1.6, y + 6.2, z, x + 2, top - 4, z + 0.35, 'kb');
    }
  };
  wing(-46, -20, 0, 6, false);
  wing(20, 46, 0, 6, false);
  wing(-20, 20, 3, 7, true);
  // the terrace with its awnings
  m.box(stone, -40, PROMENADE, 3, 40, PROMENADE + 1.1, 11);
  for (let x = -36; x < 36; x += 6) m.quad([x, 7.8, 5], [x + 4.6, 7.8, 5], [x + 4.6, 6.6, 9.5], [x, 6.6, 9.5], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.75, 0.7, 0.6, 2], [0, 1, 1]);
  const mat = space.painted();
  const at = vec3(386, 0, bend(386) - 62);
  mat.positionNode = Fn(() => positionGeometry.mul(vec3(1, space.grown(at), 1)))();
  const mesh = new THREE.Mesh(m.geometry(), mat);
  mesh.position.set(386, 0, bend(386) - 62);
  mesh.rotation.y = -0.077;
  mesh.name = 'palace';
  return mesh;
}

/** The main stage stands on the sand in front of the hotel, with its back to neither: a black frame full of light. */
function stage(space: RioSpace): THREE.Mesh {
  const m = new Mass();
  const iron: Paint = { color: 0x17181b, gloss: 0.4 }, glow: Paint = { color: 0xffb562, glow: 16 }, teal: Paint = { color: 0x2f7f86, glow: 2 }, gold: Paint = { color: 0xe8a040, glow: 5 };
  m.box(iron, -20, 2, -9, 20, 4.4, 9);
  for (const x of [-20, 20]) for (const z of [-8, 8]) m.box(iron, x - 0.5, 4, z - 0.5, x + 0.5, 18, z + 0.5, 'bt');
  m.box(iron, -23, 17, -10, 23, 19.4, 10);
  m.box(teal, -19, 5, -8.4, 19, 16, -8, '');
  // a wall of screens: a sun over waves
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * 6.2832;
    m.box(gold, Math.cos(a) * 3.3 - 0.25, 10.8 + Math.sin(a) * 3.3, -7.95, Math.cos(a) * 3.3 + 0.25, 11.3 + Math.sin(a) * 3.3, -7.9);
    m.box(k % 2 ? glow : gold, -19 + k * 0.95, 6 + Math.sin(k * 0.8) * 0.6, -7.95, -18.2 + k * 0.95, 6.5 + Math.sin(k * 0.8) * 0.6, -7.9);
  }
  for (let x = -18; x <= 18; x += 3) m.box(glow, x - 0.5, 16.2, 8.6, x + 0.5, 16.9, 9.4);
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) m.box(iron, s * 25 - 1.6, 5 + k * 1.7, 7, s * 25 + 1.6, 6.5 + k * 1.7, 9);
  const mat = space.painted();
  const at = vec3(330, 0, 24);
  mat.positionNode = Fn(() => positionGeometry.mul(vec3(1, space.grown(at), 1)))();
  const mesh = new THREE.Mesh(m.geometry(), mat);
  mesh.position.set(330, 0, bend(330) + 41); // clear of the Sugarloaf behind it
  mesh.rotation.y = -1.1;
  mesh.name = 'stage';
  return mesh;
}

/** Peaks from the map: name for us, x, z, height, foot radius, steepness (1 = tent, 4 = sugarloaf). */
const PEAKS = [
  ['Sugarloaf', 3433, -266, 392, 165, 3], ['Urca', 2699, -624, 220, 420, 2.1], ['Babilonia', 1785, -431, 238, 330, 1.5], ['Leme', 2114, 640, 150, 330, 1.9], ['Urubus', 2264, 290, 126, 300, 1.5],
  ['Sao Joao', 288, -926, 242, 520, 1.6], ['Inhanga', -12, -715, 164, 300, 1.7], ['Cabritos', -1250, -1039, 372, 760, 1.6], ['Cantagalo', -1724, 2, 200, 460, 1.5], ['Pavao', -2125, 108, 160, 520, 1.4], ['Dona Marta', 403, -3111, 364, 900, 1.5], ['Corcovado', -2900, -3300, 710, 1500, 1.4],
] as const;

/** Granite domes with forest on their shoulders. */
function hills(space: RioSpace): THREE.Mesh {
  const m = new Mass();
  for (const [name, x, z, h, foot, steep] of PEAKS) {
    const bare = name === 'Sugarloaf' || name === 'Urca';
    const g = new THREE.CylinderGeometry(0, 1, 1, 40, 14, true);
    const P = g.attributes.position!;
    for (let i = 0; i < P.count; i++) {
      const k = P.getY(i) + 0.5, a = Math.atan2(P.getZ(i), P.getX(i));
      let r = foot * Math.pow(1 - k ** steep, name === 'Sugarloaf' ? 0.5 : 1 / Math.max(1.2, steep * 0.62));
      const rough = noiseAt(a / 6.28 + x * 0.001, k * 0.5 + z * 0.001)[0] - 0.5;
      r *= 1 + rough * (bare ? 0.22 : 0.6);
      // the famous one: a thumb of bare rock, nearly upright on the side of the sea, with a shoulder inland
      const thumb = name === 'Sugarloaf', side = Math.sin(a);
      if (thumb) r += side < 0 ? -side * 105 * (1 - k) ** 1.6 : 0;
      P.setXYZ(i, Math.cos(a) * r * (thumb ? 0.8 : 1), k * h, side * r - (thumb ? 26 * k * k : 0));
    }
    g.computeVertexNormals();
    m.add({ color: bare ? 0x6b625a : 0x2c3a2a }, g, x, -4, z);
  }
  const mat = new THREE.MeshBasicNodeMaterial();
  const at = varyingProperty('vec3', 'vHill');
  const p = at;
  const c = varying(attribute('tag', 'vec4')).rgb;
  // woods on the round hills; long streaks down the bare rock
  const forest = mix(noise(p.xz.div(210).add(p.y.div(330))).r.mul(0.9).add(0.45), noise(vec2(p.z.div(75), p.y.div(420))).r.mul(0.75).add(0.55), step(3000, p.x));
  mat.positionNode = Fn(() => {
    const q = positionGeometry;
    at.assign(q);
    return space.pull(vec3(q.x, q.y.mul(space.grown(q)), q.z));
  })();
  mat.colorNode = Fn(() => {
    const town = exp(p.y.div(-90)).mul(0.22).add(0.055);
    // the Sugarloaf is lit from the ground on this night
    const show = smoothstep(3000, 3150, p.x).mul(smoothstep(-300, -40, normalWorld.x.mul(-300)).mul(0.6).add(0.35));
    return vec4(c.mul(forest).mul(vec3(0.75, 0.78, 0.9).mul(town).add(vec3(1, 0.86, 0.66).mul(show).mul(1.25)).add(space.bursts(p, normalWorld, 0.3).mul(0.4))), 1);
  })();
  const mesh = new THREE.Mesh(m.geometry(), mat);
  mesh.frustumCulled = false;
  mesh.name = 'hills';
  return mesh;
}

/** Where the barges lie, x and z. Really about five hundred metres out; the show needs them all in one glance. */
export const BARGES: readonly (readonly [number, number])[] = [-3, -2, -1, 0, 1, 2, 3, 4, 5].map((i) => [40 + i * 118, 430 + bend(40 + i * 118) * 0.8] as const);

/** Barges with their racks of tubes, and the cruise ships that come to watch. */
async function fleet(space: RioSpace, dots: (x: number, y: number, z: number, size: number, c: V3) => void, breathe: () => Promise<void>): Promise<THREE.Mesh> {
  const m = new Mass();
  const hull: Paint = { color: 0x2b2f33 }, rust: Paint = { color: 0x5a3426 }, white: Paint = { color: 0x8e9aa6, glow: 0.1 }, rows: Paint = { color: 0xffd08e, glow: 6 }, dark: Paint = { color: 0x1a2430 };
  for (const [x, z] of BARGES) {
    m.box(hull, x - 21, -0.5, z - 6, x + 21, 1.6, z + 6, 'b');
    m.box(rust, x - 18, 1.6, z - 4, x - 6, 3.2, z + 4, 'b').box(rust, x + 4, 1.6, z - 4, x + 17, 3, z + 4, 'b');
    for (let i = -16; i < 17; i += 1.6) m.box(hull, x + i, 1.6, z - 5.4, x + i + 0.5, 3.6, z - 4.8, 'b');
    dots(x - 20, 4, z, 2, [1, 0.12, 0.05]);
    dots(x + 20, 4, z, 2, [0.2, 1, 0.4]);
  }
  for (const [x, z, k] of [[-380, 720, 1], [-60, 860, 1.1], [330, 800, 0.95], [720, 940, 1.15], [1130, 1010, 1], [-760, 900, 1.05]] as const) {
    const L = 118 * k;
    await breathe();
    m.box(white, x - L, 0, z - 14, x + L * 0.9, 11, z + 14, 'b');
    m.box(dark, x - L, 0, z - 14.2, x + L * 0.9, 2.2, z + 14.2, 'b');
    m.quad([x + L * 0.9, 0, z - 14], [x + L * 1.02, 11, z], [x + L * 0.9, 11, z - 14], [x + L * 0.9, 11, z - 14], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.6, 0.64, 0.68, 2], [1, 0, -1]);
    for (let d = 0; d < 8; d++) {
      const a = x - L * (0.94 - d * 0.014), b = x + L * (0.78 - d * 0.045), y = 11 + d * 3;
      m.box(white, a, y, z - 12, b, y + 3, z + 12, 'b');
      for (let q = a + 2; q < b - 3; q += 5.2) if ((q * 7 + d * 13) % 5 > 0.8) m.box(rows, q, y + 0.8, z - 17, q + 3.4, y + 2.2, z - 16.8, 'k'); // well in front, or far ships flicker
    }
    m.box(white, x - L * 0.5, 35, z - 6, x - L * 0.32, 47, z + 6, 'b');
    // a string of lamps from bow to stern over the mast
    for (let q = 0; q <= 26; q++) {
      const u = q / 26;
      dots(x + lerp(-L, L, u), 13 + 42 * Math.sin(u * Math.PI) ** 0.7, z - 12, 1.7, [1, 0.8, 0.5]);
    }
  }
  // tenders, sailing boats and schooners with guests, and their lamps
  const random = rng(12);
  for (let i = 0; i < 86; i++) {
    if (i % 12 === 0) await breathe();
    // half of them close in, below you as you arrive
    const close = i >= 46;
    const x = close ? -170 + random() * 330 : -420 + random() * 1100, z = close ? 128 + random() * 150 : 170 + random() * 210 + bend(x) * 0.7, l = close ? 3 + random() * 5 : 4 + random() * 9;
    if (Math.abs(x + 27 + z * 0.12) < 15) continue;
    // a hull with a bow, a deck, a cabin with lit windows, a wheelhouse, a rail
    const w = l * 0.23, h = 0.9 + l * 0.07, way = random() < 0.5 ? 1 : -1;
    const ring = [[-1, 0.8, 1], [-0.3, 1, 0.92], [0.45, 0.86, 1], [0.8, 0.45, 1.15], [1, 0.02, 1.3]] as const;
    for (let r = 0; r < 4; r++) for (const s of [1, -1]) {
      const [a, wa, ha] = ring[r]!, [b, wb, hb] = ring[r + 1]!;
      m.quad([x + way * a * l, -0.3, z + s * wa * w * 0.7], [x + way * b * l * 0.94, -0.3, z + s * wb * w * 0.6], [x + way * b * l, h * hb, z + s * wb * w], [x + way * a * l, h * ha, z + s * wa * w], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.5, 0.55, 0.6, 0.6], [0, 0, s]);
      m.quad([x + way * a * l, h * ha - 0.15, z], [x + way * b * l, h * hb - 0.15, z], [x + way * b * l, h * hb - 0.15, z + s * wb * w], [x + way * a * l, h * ha - 0.15, z + s * wa * w], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.24, 0.16, 0.1, 0.2], [0, 1, 0]);
      m.bar(dark, [x + way * a * l, h * ha - 0.32, z + s * wa * w * 1.01], [x + way * b * l, h * hb - 0.32, z + s * wb * w * 1.01], 0.1);
      m.bar(white, [x + way * a * l, h * ha + 0.55, z + s * wa * w], [x + way * b * l, h * hb + 0.55, z + s * wb * w], 0.035);
    }
    const c0 = Math.min(x - way * l * 0.55, x + way * l * 0.3), c1 = Math.max(x - way * l * 0.55, x + way * l * 0.3);
    m.box(white, c0, h - 0.2, z - w * 0.7, c1, h + 1.5, z + w * 0.7, 'b').box(white, c0 + l * 0.2, h + 1.5, z - w * 0.5, c1 - l * 0.12, h + 2.6, z + w * 0.5, 'b');
    for (let q = c0 + 0.4; q < c1 - 0.9; q += 1.15) for (const s of [1, -1]) if (random() < 0.8) m.box(rows, q, h + 0.55, z + s * w * 0.71 - 0.02, q + 0.75, h + 1.1, z + s * w * 0.71 + 0.02);
    if (random() < 0.5) m.box(white, x, h, z - 0.06, x + 0.12, 9 + l, z + 0.06, 'b').bar(dark, [x, 9 + l, z], [x + way * l, h + 0.6, z], 0.04).bar(dark, [x, 9 + l, z], [x - way * l, h + 0.6, z], 0.04);
    dots(x, 10 + l, z, 1, [1, 0.9, 0.75]);
    // a string of bulbs over the deck, and the lights again as a broken streak on the water towards you
    if (i % 3) for (let q = 0; q < 7; q++) dots(x + way * l * (q / 3.5 - 0.9), h + 3 + Math.sin((q / 6) * 3.14) * 1.4, z, 0.36, [1, 0.7, 0.36]);
    for (let q = 0; q < 9; q++) dots(x + (random() - 0.5) * 0.9, 0.2, z + w + 0.8 + q * 1.05, 1.5 - q * 0.07, [0.2 - q * 0.018, 0.135 - q * 0.012, 0.065 - q * 0.006]);
    dots(x - l * 0.7, 2.6, z, 0.9, random() < 0.5 ? [1, 0.6, 0.25] : [0.4, 1, 0.5]);
  }
  const mat = space.painted();
  mat.positionNode = Fn(() => {
    const p = positionGeometry;
    const bob = p.x.mul(0.013).add(p.z.mul(0.02)).add(space.time.mul(0.7)).sin().mul(0.16);
    return space.pull(vec3(p.x, p.y.add(bob).mul(space.grown(p)), p.z));
  })();
  const mesh = new THREE.Mesh(m.geometry(), mat);
  mesh.frustumCulled = false;
  mesh.name = 'fleet';
  return mesh;
}

/** Points of light: the lamps along the avenue draw the curve of the bay, floodlights, windows on the hills, ships. */
function sparks(space: RioSpace, at: number[], colour: number[]): THREE.Mesh {
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  g.setAttribute('shade', new THREE.InstancedBufferAttribute(new Float32Array(colour), 3));
  const m = new THREE.SpriteNodeMaterial({ ...GLOW });
  const a = attribute('at', 'vec4');
  m.positionNode = Fn(() => space.pull(a.xyz))();
  // far lamps are pulled closer, so they are drawn smaller by the same share
  const d = length(a.xyz.sub(space.eye)).max(1);
  m.scaleNode = vec2(a.w.mul(3.2).mul(space.grown(a.xyz)).mul(d.max(850).sub(850).mul(0.13).add(d.min(850)).min(1385).div(d)));
  m.colorNode = Fn(() => {
    const o = length(uv().sub(0.5)).mul(2);
    return vec4(varying(attribute('shade', 'vec3')).mul(exp(o.mul(o).mul(-26)).mul(2.2).add(exp(o.mul(-5)).mul(0.13).mul(smoothstep(1, 0.6, o)))), 1);
  })();
  const mesh = counted(g, m, at.length / 4, 'town lamps');
  mesh.renderOrder = 4;
  return mesh;
}

/** The floodlight masts along the avenue: x and z. */
export const MASTS = Array.from({ length: 23 }, (_, i) => -460 + i * 46);

export async function town(space: RioSpace, breathe: () => Promise<void>): Promise<{ group: THREE.Group; sea: THREE.Mesh; lamps: THREE.Mesh }> {
  const group = new THREE.Group();
  const at: number[] = [], colour: number[] = [];
  const dots = (x: number, y: number, z: number, size: number, c: V3): void => void (at.push(x, y, z, size), colour.push(...c));
  const random = rng(31);
  for (let x = -1500; x < 1950; x += 31) dots(x, 11, bend(x) - 13, 1.5, [1.1, 0.82, 0.52]);
  for (const x of MASTS) for (const o of [-1.1, 0, 1.1]) dots(x + o, 21, bend(x) - 11, 1.9, [1.5, 1.62, 1.75]);
  // houses on the slopes of Babilonia, Cantagalo and Pavao
  for (let i = 0; i < 330; i++) {
    const [cx, cz, h, r] = ([[1500, -270, 120, 210], [1560, -190, 90, 180], [-1600, 40, 120, 210], [-1900, 180, 130, 200], [130, -780, 90, 160]] as const)[i % 5]!;
    const a = random() * 6.28, k = random();
    dots(cx + Math.cos(a) * r * k, 8 + h * (1 - k) * 0.9 + random() * 14, cz + Math.sin(a) * r * k + 60, 0.9 + random(), [1, 0.62 + random() * 0.3, 0.3 + random() * 0.4]);
  }
  for (const [x, y, z] of [[3433, 398, -266], [3410, 394, -250], [2699, 226, -624], [2114, 154, 640]] as const) dots(x, y, z, 7, [1.2, 0.95, 0.7]);
  // the lamps of the cable car, from the summit down to its lower hill
  for (let q = 1; q < 9; q++) dots(lerp(3420, 2699, q / 9), lerp(392, 224, q / 9) - Math.sin((q / 9) * 3.14) * 26, lerp(-290, -624, q / 9), 2.6, [0.8, 0.62, 0.42]);
  await breathe();
  group.add(houses(space));
  await breathe();
  group.add(palace(space));
  await breathe();
  group.add(stage(space));
  await breathe();
  group.add(hills(space));
  await breathe();
  const sea = await fleet(space, dots, breathe);
  await breathe();
  return { group, sea, lamps: sparks(space, at, colour) };
}
