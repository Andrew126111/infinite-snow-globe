import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, abs, attribute, cos, max, normalLocal, sin, smoothstep, uniformArray, vec3 } from '../../core/tsl';
import { HOUSES, MOUTH, onLand, QUAY } from './plan';
import { KIND, type Paint, Shape, type V3 } from './shape';
import type { HoiAnSpace } from './space';

/** Colours the sources name for the town's clothes: indigo, browns, black, russet, a little green and yellow silk. */
const TUNICS = [0x24304c, 0x1c2638, 0x4a2e1e, 0x6a4026, 0x191516, 0x6e2f22, 0x2f4436, 0x8c6a30, 0x54606c];
const SKINS = [0xb98058, 0xa87048, 0xc48c62];
export type Dress = 'woman' | 'man' | 'porter' | 'rower' | 'guest';

/**
 * Somebody 1.6 m tall, facing +z. Women and men of the old town wear the long tunic of five panels, buttoned
 * at the right, over wide trousers; women a pointed hat of palm leaves or a wound scarf, men a turban.
 * Porters wear a short jacket. `sit`: on the ground or in a boat, with the legs drawn under.
 */
export function person(s: Shape, dress: Dress, seed: number, sit = false, era = 0): void {
  const random = rng(seed * 131 + 7);
  const pick = (l: readonly number[]): number => l[Math.floor(random() * l.length)]!;
  const long = dress === 'woman' || dress === 'man';
  const cloth = (color: number): Paint => ({ color, kind: KIND.cloth, gloss: 0.25, era });
  const tunic = cloth(dress === 'guest' ? pick([0xb9b2a4, 0x8a3a30, 0x3c5a68, 0xc9a86a, 0x4a4a52, 0x7a8a60]) : dress === 'rower' ? pick([0x4a3040, 0x2f4436, 0x3a2a22]) : pick(TUNICS));
  const legs = cloth(dress === 'guest' ? pick([0x2a3040, 0x4a443a, 0x1c1c20]) : long && random() < 0.5 ? 0xb9ad96 : pick([0x1a1614, 0x3a2a1e]));
  const skin: Paint = { color: pick(SKINS), kind: KIND.skin, era };
  const hair: Paint = { color: 0x100c0a, gloss: 0.4, era };
  const y = sit ? -0.62 : 0;
  const lathe = (p: Paint, pts: readonly (readonly [number, number])[], x: number, up: number, z: number, deep: number, tilt = 0, sides = 12): void => void s.turned(p, pts, x, y + up, z, sides, [tilt, 0, 0], [1, 1, deep]);
  if (sit) {
    for (const k of [-1, 1]) {
      s.bar(legs, [k * 0.1, 0.14, 0], [k * 0.3, 0.16, 0.34], 0.15);
      s.bar(legs, [k * 0.3, 0.15, 0.34], [k * -0.02, 0.07, 0.42], 0.12);
    }
    s.turned(tunic, [[0.24, 0.0], [0.23, 0.14], [0.17, 0.3]], 0, 0.02, 0, 12, [0, 0, 0], [1, 1, 0.85]);
  } else for (const k of [-1, 1]) {
    lathe(legs, long ? [[0.115, 0.07], [0.1, 0.4], [0.105, 0.86]] : [[0.075, dress === 'porter' ? 0.32 : 0.07], [0.09, 0.45], [0.1, 0.86]], k * 0.095, 0, 0, 1, 0, 8);
    if (dress === 'porter') lathe(skin, [[0.035, 0.05], [0.05, 0.2], [0.05, 0.36]], k * 0.095, 0, 0, 1, 0, 7);
    s.box({ color: long ? 0x2a1c12 : 0x4a3424, era }, k * 0.1 - 0.045, y, -0.07, k * 0.1 + 0.045, y + 0.065, 0.16, 'b');
  }
  // the long tunic falls to the knee and stands a little away from the body
  const hem = long ? 0.44 : 0.78;
  if (!sit) lathe(tunic, [[long ? 0.27 : 0.19, hem], [0.22, hem + 0.2], [0.165, 0.98], [0.17, 1.14], [0.195, 1.27], [0.15, 1.36], [0.06, 1.4]], 0, 0, 0, 0.66, 0, 14);
  else lathe(tunic, [[0.17, 0.88], [0.165, 0.98], [0.17, 1.14], [0.195, 1.27], [0.15, 1.36], [0.06, 1.4]], 0, 0, 0, 0.66, 0, 14);
  if (long) for (const [px, py] of [[0.05, 1.37], [0.12, 1.3], [0.15, 1.18], [0.15, 1.05]] as const) s.add({ color: 0xa88a48, gloss: 0.8, era }, new THREE.SphereGeometry(0.011, 5, 4), px, y + py, 0.12 - (px - 0.05) * 0.35);
  lathe(long ? { ...tunic, color: 0xb9ad96 } : tunic, [[0.058, 1.38], [0.052, 1.425]], 0, 0, 0, 1);
  lathe(skin, [[0.045, 1.38], [0.045, 1.46]], 0, 0, 0.005, 1, 0, 8);
  s.add(skin, new THREE.SphereGeometry(0.093, 12, 9), 0, y + 1.53, 0.012, [0, 0, 0], [0.84, 1.14, 0.96]);
  s.add(skin, new THREE.SphereGeometry(0.018, 5, 4), 0, y + 1.52, 0.103);
  for (const k of [-1, 1]) {
    s.box({ color: 0x120c0a, gloss: 0.6, era }, k * 0.032 - 0.013, y + 1.535, 0.085, k * 0.032 + 0.013, y + 1.546, 0.097, 'kbt');
    s.box({ color: 0x1c1410, era }, k * 0.033 - 0.018, y + 1.561, 0.08, k * 0.033 + 0.018, y + 1.568, 0.095, 'kbt');
  }
  s.box({ color: 0x7a3a30, era }, -0.02, y + 1.481, 0.08, 0.02, y + 1.489, 0.096, 'kbt');
  s.add(hair, new THREE.SphereGeometry(0.102, 12, 8, 0, 6.2832, 0, 1.85), 0, y + 1.545, -0.008, [-0.42, 0, 0], [0.9, 1.1, 1]);
  const hat = dress === 'rower' || dress === 'porter' || (dress === 'woman' && random() < 0.6);
  if (hat) {
    // non la: palm leaf on sixteen hoops, tied under the chin
    s.turned({ color: 0xb79a66, kind: KIND.cloth, era }, [[0.235, 0], [0.12, 0.115], [0.012, 0.215]], 0, y + 1.565, -0.01, 18, [-0.1, 0, 0]);
    s.turned({ color: 0x8d754c, kind: KIND.cloth, era, open: 0.5 }, [[0.012, 0.2], [0.232, -0.004]], 0, y + 1.565, -0.01, 18, [-0.1, 0, 0]);
  } else if (dress === 'man') {
    for (const [r, h] of [[0.1, 1.585], [0.097, 1.612]] as const) s.add({ ...tunic, color: 0x141320 }, new THREE.TorusGeometry(r, 0.024, 6, 16).rotateX(Math.PI / 2 - 0.2), 0, y + h, -0.01, [0, 0, 0], [0.92, 1, 1.02]);
  } else if (dress === 'woman') {
    s.add({ ...tunic, color: 0x1a1512 }, new THREE.TorusGeometry(0.103, 0.026, 6, 18).rotateX(Math.PI / 2 - 0.35), 0, y + 1.6, -0.012, [0, 0, 0], [0.92, 1, 1.02]);
  } else s.add(hair, new THREE.SphereGeometry(0.06, 8, 6), 0, y + 1.5, -0.085, [0, 0, 0], [1, 1.2, 0.6]);
  // arms: wide sleeves to the wrist
  const carries = dress === 'woman' && random() < 0.5;
  for (const k of [-1, 1]) {
    const shoulder: V3 = [k * 0.185, y + 1.3, 0];
    const lifted = sit || (carries && k > 0) || (dress === 'porter' && k > 0);
    const elbow: V3 = lifted ? [k * 0.25, y + 1.07, 0.1] : [k * 0.24, y + 1.06, -0.03];
    const hand: V3 = dress === 'porter' && k > 0 ? [k * 0.15, y + 1.4, 0.24] : lifted ? [k * 0.17, y + 1.02, 0.32] : [k * 0.23, y + 0.83, 0.04];
    s.add(tunic, new THREE.SphereGeometry(0.066, 8, 6), ...shoulder);
    s.bar(tunic, shoulder, elbow, 0.1);
    s.bar(tunic, elbow, hand, long ? 0.1 : 0.08);
    s.add(skin, new THREE.SphereGeometry(0.036, 6, 5), hand[0], hand[1] - 0.01, hand[2] + 0.01, [0, 0, 0], [0.8, 1.2, 0.9]);
    if (carries && k > 0 && !sit) {
      // a lantern on a short stick
      s.bar({ color: 0x4a3420, kind: KIND.timber, era }, hand, [hand[0], hand[1] + 0.05, hand[2] + 0.38], 0.016);
      s.turned({ color: 0xe8a050, kind: KIND.silk, glow: 1.9, era }, [[0.04, -0.3], [0.075, -0.27], [0.095, -0.22], [0.097, -0.15], [0.075, -0.1], [0.04, -0.07]], hand[0], hand[1] + 0.02, hand[2] + 0.38, 18);
    }
  }
  if (dress === 'porter' && !sit) {
    // quang ganh: a bamboo pole over the shoulder with a basket at each end
    s.bar({ color: 0x8a6a38, kind: KIND.timber, era }, [0.12, y + 1.37, -0.85], [0.12, y + 1.37, 0.85], 0.045, 0.028);
    for (const k of [-1, 1]) {
      for (const [dx, dz] of [[-0.18, 0], [0.18, 0], [0, 0.18], [0, -0.18]] as const) s.bar({ color: 0x5a4628, era }, [0.12, y + 1.35, k * 0.8], [0.12 + dx, y + 0.48, k * 0.8 + dz], 0.01);
      s.turned({ color: 0x9a7a48, kind: KIND.cloth, era }, [[0.14, 0.28], [0.22, 0.36], [0.23, 0.48], [0, 0.44]], 0.12, y, k * 0.8, 12);
      for (let i = 0; i < 5; i++) s.add({ color: pick([0xc07a24, 0x7a8a34, 0xb0402c]), era }, new THREE.SphereGeometry(0.06, 6, 5), 0.12 + (random() - 0.5) * 0.22, y + 0.5, k * 0.8 + (random() - 0.5) * 0.22);
    }
  }
}

export interface Walk { points: readonly (readonly [number, number])[]; length: number; speed: number; from: number; rest: number; dress: Dress }

/** The ways people take in the old time: out of one door, along the water, in at another. Behind a door nobody is seen. */
export function walks(count: number): Walk[] {
  const random = rng(71);
  const door = (h: (typeof HOUSES)[number], out: number): readonly [number, number] => [h.x + Math.sin(h.turn) * out, h.z + Math.cos(h.turn) * out];
  const pools = [
    HOUSES.filter((h) => h.seed >= 1400 && h.seed < 1500), // river front beside the canal
    HOUSES.filter((h) => h.seed >= 1500 && h.seed < 1600), // canal, east side
    HOUSES.filter((h) => h.seed >= 1700 && h.seed < 1900), // canal, west side
    HOUSES.filter((h) => h.seed >= 1900 && h.seed < 1905), // west of the canal
    HOUSES.filter((h) => h.seed >= 1300 && h.seed < 1400),
  ];
  const mouth: readonly (readonly [number, number])[] = [[-96.4, 24.4], [-105.6, 24.7], [-114.8, 25.2]];
  const out: Walk[] = [];
  for (let guard = 0; out.length < count && guard < 900; guard++) {
    const k = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1][out.length % 10]!;
    const pool = pools[k]!;
    const a = pool[Math.floor(random() * pool.length)]!, b = pool[Math.floor(random() * pool.length)]!;
    if (a === b) continue;
    // near the edge of the quay, where the water shows them whole
    const lane = k === 1 ? 2.4 + random() * 1.2 : k === 2 ? 4 + random() * 3 : 5.4 + random() * 2.6;
    let points = [door(a, -1.6), door(a, lane), door(b, lane), door(b, -1.6)];
    // every third one crosses the small bridge over the mouth of the canal
    if ((k === 0 || k === 3) && random() < 0.75) {
      const other = pools[k === 0 ? 3 : 0]!;
      const c = other[Math.floor(random() * other.length)]!;
      const shift = (random() - 0.5) * 1.1;
      const over = mouth.map(([x, z]) => [x, z + shift] as const);
      points = [door(a, -1.6), door(a, lane), ...(k === 0 ? over : [...over].reverse()), door(c, lane), door(c, -1.6)];
    }
    const length = points.slice(1).reduce((l, p, i) => l + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);
    // along terraces that bend, a straight line may cut a corner over the water: such ways are not taken
    let dry = length > 9;
    for (let i = 0; i + 1 < points.length && dry; i++) for (let t = 0; t <= 1; t += 0.05) {
      const [x, z] = [points[i]![0] + (points[i + 1]![0] - points[i]![0]) * t, points[i]![1] + (points[i + 1]![1] - points[i]![1]) * t];
      if (!onLand(x, z) && !(z > 22.4 && z < 27.4 && x < MOUTH.a[0] + 1.6 && x > MOUTH.b[0] - 3)) dry = false;
    }
    if (!dry) continue;
    const r = random();
    out.push({ points, length, speed: 0.72 + random() * 0.4, from: 6.8 + out.length * 0.1 + random() * 1.5, rest: 3 + random() * 7, dress: r < 0.42 ? 'woman' : r < 0.78 ? 'man' : 'porter' });
  }
  return out;
}

/** People of today who stroll along the quay, out of one house and into another, right where you walk. */
export function strolls(count: number): Walk[] {
  const random = rng(29);
  const pool = HOUSES.filter((h) => h.seed >= 1300 && h.seed < 1500);
  const out: Walk[] = [];
  for (let guard = 0; out.length < count && guard < 2000; guard++) {
    const a = pool[Math.floor(random() * pool.length)]!, b = pool[Math.floor(random() * pool.length)]!;
    if (Math.hypot(a.x - b.x, a.z - b.z) < 12) continue;
    // the quay is ten metres wide here; most keep to the side of the water
    const lane = 5.9 + random() * 2.8;
    const at = (h: (typeof HOUSES)[number], o: number): readonly [number, number] => [h.x + Math.sin(h.turn) * o, h.z + Math.cos(h.turn) * o];
    const points = [at(a, -1.6), at(a, lane), at(b, lane), at(b, -1.6)];
    const length = points.slice(1).reduce((l, p, i) => l + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);
    out.push({ points, length, speed: 0.55 + random() * 0.45, from: -random() * 300, rest: 1 + random() * 3, dress: 'guest' });
  }
  return out;
}

/** Where somebody is, `clock` seconds after midnight. */
export function whereabouts(w: Walk, clock: number): { x: number; z: number; yaw: number; gone: number } {
  const lap = w.length / w.speed;
  const age = clock - w.from;
  let d = age <= 0 ? 0 : (age % (lap + w.rest)) * w.speed;
  // they come back the way they went
  if (age > 0 && Math.floor(age / (lap + w.rest)) % 2 === 1) d = Math.max(0, w.length - d);
  const back = age > 0 && Math.floor(age / (lap + w.rest)) % 2 === 1;
  d = Math.min(d, w.length);
  let left = d;
  for (let i = 0; i + 1 < w.points.length; i++) {
    const [a, b] = [w.points[i]!, w.points[i + 1]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= l || i + 2 === w.points.length) {
      const k = Math.min(1, left / l);
      const face = (p: readonly [number, number], q: readonly [number, number]): number => Math.atan2(q[0] - p[0], q[1] - p[1]);
      let yaw = face(a, b);
      // they turn over the last and first half metre of each stretch, not on the spot
      const next = w.points[i + 2];
      if (next && l - left < 0.6) yaw = turnTo(yaw, face(b, next), 0.5 * (1 - (l - left) / 0.6));
      const before = i > 0 ? w.points[i - 1]! : null;
      if (before && left < 0.6) yaw = turnTo(yaw, face(before, a), 0.5 * (1 - left / 0.6));
      return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, yaw: back ? yaw + Math.PI : yaw, gone: d };
    }
    left -= l;
  }
  return { x: w.points[0]![0], z: w.points[0]![1], yaw: 0, gone: 0 };
}
function turnTo(a: number, b: number, k: number): number {
  const d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + d * k;
}

/** People on foot, all in one mesh. Those of long ago exist in the old time only; before their lamps are lit, no one is there. */
export class Walkers {
  readonly mesh: THREE.Mesh;
  readonly heads: THREE.Vector3[] = [];
  private readonly all: Walk[];
  private readonly spots: { array: unknown[]; element: (i: N) => N };
  private readonly steps: { array: unknown[]; element: (i: N) => N };
  /** seconds since each was greeted */
  private readonly bows: number[] = [];

  /** `room`: nobody comes nearer to your eyes than this, metres. */
  static async create(space: HoiAnSpace, all: Walk[], era: 1 | 2, room: number, breathe: () => Promise<void>): Promise<Walkers> {
    const s = new Shape();
    const who: number[] = [];
    await breathe();
    for (const [i, w] of all.entries()) {
      person(s.at(), w.dress, 40 + i, false, era);
      while (who.length < s.points) who.push(i);
      await breathe();
    }
    const g = await s.geometry(breathe);
    await breathe();
    g.setAttribute('who', new THREE.BufferAttribute(new Float32Array(who), 1));
    await breathe();
    return new Walkers(space, all, g, room);
  }
  private constructor(space: HoiAnSpace, all: Walk[], g: THREE.BufferGeometry, private readonly room: number) {
    this.all = all;
    this.spots = uniformArray(all.map(() => new THREE.Vector4(0, -90, 0, 0)));
    this.steps = uniformArray(all.map(() => new THREE.Vector4()));
    all.forEach(() => {
      this.heads.push(new THREE.Vector3(0, -90, 0));
      this.bows.push(99);
    });
    this.mesh = new THREE.Mesh(g, space.town({ place: walking(this.spots, this.steps) }));
    this.mesh.frustumCulled = false;
    this.mesh.name = 'people on foot';
  }

  greet(i: number): void {
    if (this.bows[i]! > 3) this.bows[i] = 0;
  }
  update(dt: number, clock: number, eye: THREE.Vector3): void {
    this.all.forEach((w, i) => {
      const at = whereabouts(w, clock);
      const spot = this.spots.array[i] as THREE.Vector4;
      this.bows[i]! += dt;
      if (clock < w.from) {
        spot.y = -90;
        this.heads[i]!.y = -90;
        return;
      }
      // make way for a visitor
      const [dx, dz] = [at.x - eye.x, at.z - eye.z];
      const d = Math.hypot(dx, dz);
      let { x, z } = at;
      const wide = this.room * 2.6;
      if (d < wide && d > 0.01) {
        // everybody gives way a little, so that they do not all end up on one circle
        const away = this.room + d * (1 - this.room / wide);
        const [nx, nz] = [eye.x + (dx / d) * away, eye.z + (dz / d) * away];
        if (onLand(nx, nz)) [x, z] = [nx, nz];
      }
      const bridge = z > 22.4 && z < 27.4 && x < MOUTH.a[0] && x > MOUTH.b[0];
      const y = bridge ? MOUTH.y : QUAY + 0.02;
      spot.set(x, y, z, at.yaw);
      this.heads[i]!.set(x, y + 1.2, z);
      const b = this.bows[i]!;
      (this.steps.array[i] as THREE.Vector4).set(at.gone * 4.6 + i, at.gone > 0 && at.gone < w.length ? 1 : 0, b < 2.6 ? Math.sin((Math.min(b, 2.6) / 2.6) * Math.PI) : 0, 0);
    });
  }
}

/** Shader for somebody who walks: legs and arms swing, the hem follows, a bow bends the upper body. */
export function walking(spots: { element: (i: N) => N }, steps: { element: (i: N) => N }): (p: N) => N {
  return (geometry: N): N => Fn(() => {
    const who = attribute('who', 'float').add(0.5).toInt();
    const at = spots.element(who).toVar();
    const go = steps.element(who).toVar(); // step phase, how much they walk, bow
    const p = vec3(geometry).toVar();
    const side = p.x.sign();
    const swing = sin(go.x.add(side.mul(1.5708))).mul(go.y).toVar();
    const low = smoothstep(0.88, 0.05, p.y).toVar();
    p.z.addAssign(swing.mul(low).mul(0.26));
    p.y.addAssign(max(cos(go.x.add(side.mul(1.5708))), 0).mul(go.y).mul(smoothstep(0.35, 0, p.y)).mul(0.07));
    const arm = smoothstep(0.2, 0.235, abs(p.x)).mul(smoothstep(1.3, 0.85, p.y));
    p.z.subAssign(swing.mul(arm).mul(0.16));
    p.y.addAssign(abs(sin(go.x)).mul(0.022).mul(go.y));
    const up = max(p.y.sub(0.9), 0);
    p.z.addAssign(up.mul(go.z).mul(0.5));
    p.y.subAssign(up.mul(go.z).mul(0.14));
    const [c, s] = [cos(at.w), sin(at.w)];
    const spin = (v: N): N => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    normalLocal.assign(spin(normalLocal));
    return spin(p).add(at.xyz);
  })();
}

/** Somebody with a red umbrella on the small bridge. Every world has one; here it is the only one who stands in both times. */
export function redUmbrella(s: Shape, x: number, y: number, z: number, turn: number): void {
  s.at(x, y, z, turn);
  person(s, 'man', 5, false, 0);
  const n = 16;
  const at = (i: number, r: number, h: number): V3 => {
    const a = (i / n) * Math.PI * 2, pull = i % 2 ? 1 : 0.93;
    return [0.13 + Math.cos(a) * r * pull, h + (i % 2 ? 0 : 0.03 * r) - Math.cos(a) * r * 0.13, 0.08 + Math.sin(a) * r * pull];
  };
  const rows: [number, number][] = [[0.01, 2.06], [0.22, 2.03], [0.42, 1.95], [0.56, 1.84], [0.61, 1.76]];
  for (let k = 0; k + 1 < rows.length; k++) for (let i = 0; i < n; i++) s.quad({ color: 0xc01810, kind: KIND.cloth, gloss: 0.6, glow: 0.1 }, at(i, ...rows[k]!), at(i + 1, ...rows[k]!), at(i + 1, ...rows[k + 1]!), at(i, ...rows[k + 1]!), null, [0, 1, 0]);
  s.bar({ color: 0x2a1c12, kind: KIND.timber }, [0.2, 1.0, 0.09], [0.13, 2.1, 0.08], 0.018);
}
