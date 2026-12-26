import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, abs, attribute, exp, float, floor, fract, fwidth, hash, length, max, mix, normalLocal, normalWorld, positionGeometry, positionWorld, smoothstep, step, uv, varying, vec2, vec3, vec4 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import { GLOW } from '../../materials/glow';
import { BUILDINGS } from './map';
import { Mass } from './mass';
import { FAR_BANK, TOP_STREET } from './plan';
import type { RiverSpace } from './space';

interface Block { x: number; z: number; w: number; d: number; turn: number; h: number; base: number; kind: 0 | 1 | 2 | 3; crown: number }

/** The far bank and the hill. The peninsula rises to about the height of the street above Hongyadong. */
function groundOf(x: number, z: number): number {
  if (z > 300) return 2;
  return z < -60 && x < 420 && x > -560 ? TOP_STREET - 2 : 1;
}

/** Every tower with a height on the map, and an estimate for the rest. */
function blocks(): Block[] {
  const random = rng(404);
  const out: Block[] = [];
  for (const [x, z, w, d, turn, h] of BUILDINGS) {
    const base = groundOf(x, z);
    const size = Math.min(w, d);
    const big = Math.max(w, d) / Math.max(size, 1);
    const height = h || (big > 2.4 || w * d > 2600 ? 14 + random() * 22 : 42 + random() * 66);
    out.push({ x, z, w: Math.min(w, 70), d: Math.min(d, 70), turn: (turn * Math.PI) / 180, h: height, base, kind: height > 200 ? (random() < 0.4 ? 2 : 3) : height > 80 ? ((Math.floor(random() * 3)) as 0 | 1 | 2) : 0, crown: random() });
  }
  // Jiangbei: the map holds only the first row there, so the ones behind are made up
  for (let i = 0; i < 150; i++) {
    const x = -1050 + random() * 2100;
    const z = 720 + random() ** 0.8 * 420;
    if (Math.hypot(x + 469, z - 704) < 150 || Math.abs(x + 80) < 40) continue;
    out.push({ x, z, w: 22 + random() * 20, d: 20 + random() * 18, turn: random() * 1.5, h: 50 + random() ** 1.7 * 170, base: 4, kind: Math.floor(random() * 4) as 0 | 1 | 2 | 3, crown: random() });
  }
  // and upstream and downstream along both banks, to close the horizon
  for (let i = 0; i < 90; i++) {
    const up = random() < 0.6 ? 1 : -1;
    const x = up * (930 + random() * 330);
    const z = random() < 0.5 ? -40 - random() * 300 : 660 + random() * 260;
    out.push({ x, z, w: 24 + random() * 20, d: 22 + random() * 16, turn: random() * 1.5, h: 50 + random() ** 1.6 * 130, base: 4, kind: Math.floor(random() * 3) as 0 | 1 | 2, crown: random() });
  }
  return out;
}

/** Shape of a tower, 1 x 1 x 1 on the ground, with setbacks. `top` goes into the third number of `st`. */
function shape(kind: number): THREE.BufferGeometry {
  const plans: Record<number, [number, number][]> = {
    0: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]],
    1: [[-0.5, -0.32], [-0.32, -0.5], [0.32, -0.5], [0.5, -0.32], [0.5, 0.32], [0.32, 0.5], [-0.32, 0.5], [-0.5, 0.32]],
    2: Array.from({ length: 16 }, (_, i): [number, number] => [Math.cos((i / 16) * 6.2832) * 0.5, Math.sin((i / 16) * 6.2832) * 0.5]),
    3: [[-0.5, -0.4], [-0.4, -0.5], [0.4, -0.5], [0.5, -0.4], [0.5, 0.4], [0.4, 0.5], [-0.4, 0.5], [-0.5, 0.4]],
  };
  const plan = plans[kind]!;
  const levels = kind === 3 ? [[0, 1], [0.62, 1], [0.62, 0.86], [0.86, 0.86], [0.86, 0.66], [0.96, 0.6], [1, 0.42]] : kind === 0 ? [[0, 1], [0.97, 1], [0.97, 0.6], [1, 0.6]] : [[0, 1], [0.93, 1], [0.93, 0.82], [1, 0.8]];
  const m = new Mass();
  for (let l = 0; l < levels.length - 1; l++) {
    const [y0, s0] = levels[l]! as [number, number], [y1, s1] = levels[l + 1]! as [number, number];
    let u = 0;
    for (let i = 0; i < plan.length; i++) {
      const [a, b] = [plan[i]!, plan[(i + 1) % plan.length]!];
      const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
      m.quad([a[0] * s0, y0, a[1] * s0], [b[0] * s0, y0, b[1] * s0], [b[0] * s1, y1, b[1] * s1], [a[0] * s1, y1, a[1] * s1], [[u, y0], [u + w, y0], [u + w, y1], [u, y1]], [y0 === y1 ? 1 : 0, 0, 0, 0], y0 === y1 ? [0, 1, 0] : [a[0] + b[0], 0, a[1] + b[1]]);
      u += w;
    }
  }
  const last = levels[levels.length - 1]! as [number, number];
  for (let i = 1; i < plan.length - 1; i++) {
    const p = (k: number): readonly [number, number, number] => [plan[k]![0] * last[1], 1, plan[k]![1] * last[1]];
    m.quad(p(0), p(i), p(i + 1), p(i + 1), [[0, 1], [0, 1], [0, 1], [0, 1]], [1, 0, 0, 0], [0, 1, 0]);
  }
  return m.geometry();
}

/** Concrete, glass and lit rooms, all in the shader. `place` = x, base, z, turn; `size` = width, height, depth, seed. */
function towerMaterial(space: RiverSpace): THREE.MeshBasicNodeMaterial {
  const place = attribute('place', 'vec4');
  const size = attribute('size', 'vec4');
  const s = varying(size);
  const m = new THREE.MeshBasicNodeMaterial();
  m.positionNode = Fn(() => {
    const c = place.w.cos(), q = place.w.sin();
    const spin = (v: N): N => vec3(v.x.mul(c).sub(v.z.mul(q)), v.y, v.x.mul(q).add(v.z.mul(c)));
    normalLocal.assign(spin(normalLocal));
    const up = space.grown(place.xyz);
    return spin(positionGeometry.mul(size.xyz)).mul(vec3(step(0.001, up), up, step(0.001, up))).add(place.xyz);
  })();
  m.colorNode = Fn(() => {
    const st = uv();
    const seed = s.w;
    const own = (k: number): N => hash(floor(seed.mul(997)).add(k));
    const homes = step(own(1), 0.62); // flats: warm, uneven; offices: cool, in rows
    const wide = mix(float(1.7), float(3.1), homes).toVar();
    const tall = 3.3;
    const g = vec2(st.x.mul(s.x.add(s.z).mul(0.5)).div(wide), st.y.mul(s.y).div(tall)).toVar();
    const px = max(fwidth(g.x), fwidth(g.y)).toVar();
    const cell = floor(g), f = fract(g);
    const r = hash(cell.x.add(cell.y.mul(113)).add(floor(seed.mul(4001)))).toVar();
    const row = hash(cell.y.add(floor(seed.mul(777))).add(90000));
    const share = mix(step(0.72, row).mul(0.42).add(0.03), float(0.1).add(own(2).mul(0.17)), homes).toVar();
    const pane = smoothstep(0.08, 0.16, f.x).mul(smoothstep(0.94, 0.86, f.x)).mul(smoothstep(0.24, 0.32, f.y)).mul(smoothstep(0.9, 0.82, f.y));
    const lit = step(r, share);
    const tone = mix(mix(vec3(0.75, 0.86, 1), vec3(1, 0.9, 0.72), own(3)), mix(vec3(1, 0.62, 0.3), vec3(1, 0.86, 0.66), hash(cell.x.mul(7).add(cell.y.mul(31)).add(5))), homes);
    // far away the single windows melt into their average
    const melt = smoothstep(0.35, 1.1, px);
    const rooms = tone.mul(mix(lit.mul(pane).mul(r.div(share).mul(0.8).add(0.35)), share.mul(0.33), melt)).mul(0.62);
    const wall = mix(vec3(0.15, 0.14, 0.13), vec3(0.06, 0.075, 0.095), homes.oneMinus()).mul(own(4).mul(0.5).add(0.7)).mul(noise(vec2(st.x.mul(2), st.y.mul(s.y).div(60)).add(seed)).r.mul(0.5).add(0.7));
    const side = normalWorld.z.mul(0.25).add(0.75);
    // light of the streets climbs the lowest floors, the lit cloud touches the rest
    const p = positionWorld;
    const street = exp(st.y.max(0).mul(s.y).mul(-0.05)).mul(vec3(1, 0.62, 0.3)).mul(0.3);
    const albedo = mix(wall, wall.mul(0.45), pane.mul(melt.oneMinus()));
    const col = albedo.mul(street.add(vec3(0.075, 0.09, 0.115)).mul(side)).add(rooms.mul(step(0.5, varying(attribute('tag', 'vec4')).x).oneMinus())).toVar();
    // some wear a gold crown or thin lines of light, as in the photos; quiet, and only a few
    const crown = step(0.66, own(5)).mul(step(75, s.y));
    const nearTop = smoothstep(0.86, 0.985, st.y);
    col.addAssign(vec3(1, 0.5, 0.13).mul(crown).mul(nearTop).mul(0.85).mul(smoothstep(0.7, 0.2, abs(f.x.sub(0.5))).mul(0.6).add(0.4)));
    const lines = step(0.8, own(6)).mul(step(110, s.y));
    const rib = smoothstep(0.1, 0.03, abs(fract(g.x.div(4)).sub(0.5))).mul(smoothstep(0.5, 0.15, px));
    col.addAssign(mix(vec3(1, 0.8, 0.55), vec3(0.6, 0.78, 1), own(7)).mul(lines).mul(rib.add(melt.mul(0.1))).mul(0.22));
    const far = length(p.xz);
    return vec4(col.mul(smoothstep(1400, 300, far).mul(0.3).add(0.7)), 1);
  })();
  return m;
}

/** The city around: towers on the hill behind the houses, Jiangbei across the river, and what stands between. */
export function towers(space: RiverSpace): THREE.Group {
  const group = new THREE.Group();
  const all = blocks();
  const material = towerMaterial(space);
  const reds: THREE.Vector3[] = [];
  for (const kind of [0, 1, 2, 3]) {
    const mine = all.filter((b) => b.kind === kind);
    const g = shape(kind);
    const place = new Float32Array(mine.length * 4);
    const size = new Float32Array(mine.length * 4);
    mine.forEach((b, i) => {
      place.set([b.x, b.base - 3, b.z, b.turn], i * 4);
      size.set([b.w, b.h + 3, b.d, b.crown], i * 4);
      if (b.h > 135) reds.push(new THREE.Vector3(b.x, b.base + b.h + 1.5, b.z));
    });
    g.setAttribute('place', new THREE.InstancedBufferAttribute(place, 4));
    g.setAttribute('size', new THREE.InstancedBufferAttribute(size, 4));
    const mesh = new THREE.Mesh(g, material);
    (mesh as unknown as { count: number }).count = mine.length;
    mesh.frustumCulled = false;
    mesh.name = 'towers';
    group.add(mesh);
  }
  group.add(raffles(space, reds), theatre(space), lamps(space, reds));
  return group;
}

/** The eight curved towers at the tip of the peninsula, with the long glass gallery lying across four of them. */
function raffles(space: RiverSpace, reds: THREE.Vector3[]): THREE.Mesh {
  const m = new Mass();
  const list = [[-948, 48, 350], [-888, 101, 350], [-899, 4, 250], [-850, 46, 250], [-790, 86, 250], [-683, 48, 250], [-947, -50, 250], [-924, -161, 250]] as const;
  const glass = { color: 0x39434f, gloss: 0.7 };
  for (const [x, z, h] of list) {
    const n = 9;
    // each leans back like a sail: broad in the middle, drawn in at the top, bowed towards the water
    const ring = (k: number): readonly [number, number, number, number, number] => {
      const w = 19 * (1 - 0.42 * k ** 3), d = 24 * (1 - 0.5 * k ** 2);
      return [x + 14 * k * k, 2 + h * k, z + 16 * k * k, w, d];
    };
    for (let i = 0; i < n; i++) {
      const [a, b] = [ring(i / n), ring((i + 1) / n)];
      const c = (r: typeof a, i2: number, j: number): readonly [number, number, number] => [r[0] + i2 * r[3], r[1], r[2] + j * r[4]];
      for (const [i0, j0, i1, j1] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]] as const) m.quad(c(a, i0, j0), c(a, i1, j1), c(b, i1, j1), c(b, i0, j0), [[0, 0], [1, 0], [1, 1], [0, 1]], [0.08, 0.1, 0.125, 0.6 + (i % 2) * 1], [i0 + i1, 0, j0 + j1]);
    }
    reds.push(new THREE.Vector3(x + 14, h + 5, z + 16));
  }
  m.bar({ color: 0x8fa3b5, glow: 0.4 }, [-900, 258, -12], [-770, 258, 104], 30, 22);
  m.box(glass, -930, 0, -60, -690, 26, 150, 'b');
  const mat = space.painted(true);
  mat.positionNode = Fn(() => positionGeometry.mul(vec3(1, space.grown(vec3(-880, 0, 40)), 1)))();
  const mesh = new THREE.Mesh(m.geometry(), mat);
  mesh.name = 'raffles';
  return mesh;
}

/** The Grand Theatre across the river: a low hull of stacked green glass blades. */
function theatre(space: RiverSpace): THREE.Mesh {
  const m = new Mass();
  const [cx, cz] = [-469, 704];
  const blades = [[-112, -28, 34, 50, 12, 30], [-70, 6, 70, 42, 10, 46], [-4, -22, 82, 52, 8, 60], [30, 14, 78, 46, 12, 50], [70, -14, 50, 40, 10, 38], [98, 10, 26, 34, 6, 24]] as const;
  for (const [x, z, w, d, y0, y1] of blades) {
    const p = (i: number, y: number, j: number, k: number): readonly [number, number, number] => [cx + x + i * w * 0.5 * k, y, cz + z + j * d * 0.5 * k];
    for (const [i0, j0, i1, j1] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]] as const) {
      m.quad(p(i0, 0, j0, 0.8), p(i1, 0, j1, 0.8), p(i1, y0, j1, 1.05), p(i0, y0, j0, 1.05), [[0, 0], [1, 0], [1, 1], [0, 1]], [0.05, 0.16, 0.14, 2.4], [i0 + i1, 0, j0 + j1]);
      m.quad(p(i0, y0, j0, 1.05), p(i1, y0, j1, 1.05), p(i1, y1, j1, 0.72), p(i0, y1, j0, 0.72), [[0, 0], [1, 0], [1, 1], [0, 1]], [0.09, 0.2, 0.17, 3.5], [i0 + i1, 0.4, j0 + j1]);
    }
    m.quad(p(-1, y1, -1, 0.72), p(1, y1, -1, 0.72), p(1, y1, 1, 0.72), p(-1, y1, 1, 0.72), [[0, 0], [1, 0], [1, 1], [0, 1]], [0.04, 0.1, 0.09, 0], [0, 1, 0]);
  }
  const mat = space.painted(true);
  mat.positionNode = Fn(() => positionGeometry.mul(vec3(1, space.grown(vec3(cx, 0, cz)), 1)))();
  const mesh = new THREE.Mesh(m.geometry(), mat);
  mesh.name = 'theatre';
  return mesh;
}

/** Points of light: street lamps along both banks and up the hill, headlights, and steady red lamps on the highest roofs. */
function lamps(space: RiverSpace, reds: readonly THREE.Vector3[]): THREE.Mesh {
  const random = rng(31);
  const at: number[] = [];
  const colour: number[] = [];
  const put = (x: number, y: number, z: number, size: number, r: number, g: number, b: number): void => void (at.push(x, y, z, size), colour.push(r, g, b));
  for (const p of reds) put(p.x, p.y, p.z, 2.2, 1.2, 0.08, 0.04);
  for (let x = -1300; x < 1300; x += 26) {
    put(x, 9, FAR_BANK + 14 + Math.sin(x * 0.01) * 8, 1.7, 1.2, 0.78, 0.4);
    if (x % 2 === 0 && Math.abs(x) > 130) put(x, 8, 12 + Math.max(0, Math.abs(x) - 300) * 0.05, 1.5, 1.2, 0.72, 0.34);
  }
  for (let i = 0; i < 420; i++) {
    const north = random() < 0.45;
    const x = (random() - 0.5) * 1700;
    const z = north ? 625 + random() * 330 : -75 - random() * 420;
    const warm = random();
    put(x, (north ? 5 : TOP_STREET) + 3 + random() * 12, z, 0.8 + random() * 1.3, 1, 0.55 + warm * 0.35, 0.2 + warm * 0.55);
  }
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  g.setAttribute('shade', new THREE.InstancedBufferAttribute(new Float32Array(colour), 3));
  const m = new THREE.SpriteNodeMaterial({ ...GLOW });
  const a = attribute('at', 'vec4');
  m.positionNode = a.xyz;
  m.scaleNode = vec2(a.w.mul(3.2).mul(space.grown(a.xyz)));
  m.colorNode = Fn(() => {
    const d = length(uv().sub(0.5)).mul(2);
    return vec4(varying(attribute('shade', 'vec3')).mul(exp(d.mul(d).mul(-26)).mul(2.2).add(exp(d.mul(-5)).mul(0.13).mul(smoothstep(1, 0.6, d)))), 1);
  })();
  const mesh = new THREE.Mesh(g, m);
  (mesh as unknown as { count: number }).count = at.length / 4;
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.name = 'city lamps';
  return mesh;
}
