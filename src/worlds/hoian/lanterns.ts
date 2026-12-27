import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, abs, attribute, cameraPosition, cos, dot, exp, float, floor, fract, length, max, mix, normalLocal, normalWorld, normalize, positionGeometry, positionWorld, pow, sin, smoothstep, step, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { AN_HOI, anHoiDeck, HOUSES, MOUTH, onLand, QUAY, TURN } from './plan';
import type { Glow, HoiAnSpace } from './space';

/** Silk over bamboo ribs: garlic bulb, ball, diamond, long drum. The fifth is the plain paper lantern of long ago. */
const SHAPES: readonly (readonly (readonly [number, number])[])[] = [
  [[0.05, 0], [0.17, 0.05], [0.24, 0.13], [0.24, 0.21], [0.17, 0.3], [0.09, 0.37], [0.06, 0.42]],
  [[0.06, 0], [0.18, 0.05], [0.24, 0.14], [0.24, 0.22], [0.18, 0.31], [0.06, 0.36]],
  [[0.05, 0], [0.13, 0.1], [0.22, 0.22], [0.23, 0.25], [0.15, 0.36], [0.05, 0.48]],
  [[0.08, 0], [0.13, 0.04], [0.15, 0.14], [0.15, 0.42], [0.13, 0.52], [0.08, 0.56]],
  [[0.08, 0], [0.13, 0.05], [0.14, 0.12], [0.14, 0.28], [0.12, 0.35], [0.07, 0.39]],
];
/** Dyed silk: brick, amber, straw, jade, river blue, lilac, rose, raw white. */
export const SILKS = [0xc8381f, 0xe08a2a, 0xe2b440, 0x4f9468, 0x3f6f9c, 0x8c5c98, 0xcf5a68, 0xe8cfa0] as const;
const PAPER = 0xe0a860;

/** One hanging lantern. (x, y, z) is the hook. era 0 both, 1 today, 2 long ago. */
export interface Lantern { x: number; y: number; z: number; size: number; color: number; shape: number; era: 0 | 1 | 2; seed: number }

/** Poles at the edge of the quay, from which strings run to the houses. */
export const POLES: readonly (readonly [number, number])[] = [[64, 90.6], [46, 88.4], [28, 86.2], [10, 80.8], [-6, 73.6], [-22, 66.4], [-30, 63.2], [-37, 60], [-46, 55.6], [-62.6, 47.2], [-68.5, 44.2], [-73.6, 41.5], [-79, 38.8], [-84.6, 35.9], [-90, 33]];

export function hang(): { lanterns: Lantern[]; strings: (readonly [THREE.Vector3, THREE.Vector3, number])[] } {
  const random = rng(31);
  const lanterns: Lantern[] = [];
  const strings: (readonly [THREE.Vector3, THREE.Vector3, number])[] = [];
  const silk = (): number => SILKS[Math.floor(random() ** 1.25 * SILKS.length)]!;
  const add = (x: number, y: number, z: number, era: 0 | 1 | 2, size = 1): void =>
    void lanterns.push({ x, y, z, size: size * (0.85 + random() * 0.35), color: era === 1 ? silk() : random() < 0.2 ? 0xc8482a : PAPER, shape: era === 1 ? Math.floor(random() * 4) : 4, era, seed: random() });
  for (const h of HOUSES) {
    const [s, c] = [Math.sin(h.turn), Math.cos(h.turn)];
    const at = (x: number, out: number): [number, number] => [h.x + x * c + out * s, h.z - x * s + out * c];
    const far = Math.hypot(h.x + 60, h.z - 46);
    const n = Math.max(1, Math.round(h.wide / (h.near && far < 60 ? 1.35 : 2.4)));
    for (let i = 0; i < n; i++) {
      const [x, z] = at((i + 0.5 - n / 2) * (h.wide / n), h.kind === 'french' ? 0.42 : 0.66);
      if (random() < 0.9) add(x, QUAY + (h.kind === 'low' ? 2.86 : h.kind === 'timber' ? 2.5 : 2.95), z, 1);
      if (h.near && h.kind !== 'low' && random() < 0.42) add(x, QUAY + 5.3, z, 1, 0.9);
    }
    if (h.near && random() < 0.82) {
      const [x, z] = at((random() - 0.5) * 1.4, 0.7);
      add(x, QUAY + 2.55, z, 2, 1.05);
    }
  }
  // strings over the street, from the poles to the eaves
  for (const [px, pz] of POLES) {
    for (const h of [...HOUSES].sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz)).slice(0, px < -20 && px > -92 ? 4 : 2)) {
      const a = new THREE.Vector3(px, QUAY + 4.5, pz), b = new THREE.Vector3(h.x + Math.sin(h.turn) * 0.8, QUAY + 5, h.z + Math.cos(h.turn) * 0.8);
      const sag = 0.55;
      strings.push([a, b, sag]);
      const n = Math.floor(a.distanceTo(b) / 1.05);
      for (let i = 1; i < n; i++) {
        const t = i / n;
        add(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t, 1, 0.92);
      }
    }
  }
  // and across the lanes between the houses
  for (const [ax, az, bx, bz] of [[-26, 55.6, -35.5, 51.4], [-27.6, 52.4, -34, 48.6], [-50.5, 43.6, -60.4, 38.4], [-49.2, 40.6, -58.8, 35.2], [-88.8, 23.8, -91.2, 20.6]] as const) {
    const a = new THREE.Vector3(ax, QUAY + 4.6, az), b = new THREE.Vector3(bx, QUAY + 4.6, bz);
    strings.push([a, b, 0.5]);
    const n = Math.floor(a.distanceTo(b) / 1.05);
    for (let i = 1; i < n; i++) add(a.x + ((bx - ax) * i) / n, a.y - 2 * (i / n) * (1 - i / n), a.z + ((bz - az) * i) / n, 1, 0.95);
  }
  // the bridge to An Hoi wears them along both sides
  const [dx, dz] = [AN_HOI.b[0] - AN_HOI.a[0], AN_HOI.b[1] - AN_HOI.a[1]];
  const l = Math.hypot(dx, dz);
  for (let i = 1; i < 22; i++) for (const k of [-1, 1]) add(AN_HOI.a[0] + (dx * i) / 22 + (dz / l) * k * 2.4, anHoiDeck(i / 22) + 2.05, AN_HOI.a[1] + (dz * i) / 22 - (dx / l) * k * 2.4, 1, 0.8);
  // the covered bridge has a lamp in every bay, in both times
  for (const x of [-109.7, -107.7, -105, -102.3, -100.3]) add(x, 4.25, -10.6, 0, 0.8);
  for (const [x, z] of [[-95.6, -10], [-114.6, -10.2]] as const) add(x, 3.9, z, 0, 1);
  // long ago: paper lamps on bamboo along the water, and on the small bridge
  for (const [x, z] of OLD_POLES) add(x, QUAY + 2.35, z, 2, 1.1);
  for (const t of [0.12, 0.5, 0.88]) add(MOUTH.a[0] + (MOUTH.b[0] - MOUTH.a[0]) * t, MOUTH.y + 1.95, MOUTH.a[1] + (MOUTH.b[1] - MOUTH.a[1]) * t - 0.95, 0, 0.8);
  // over the lantern maker and his bench
  add(-96.2, QUAY + 2.5, -5.4, 0, 1.15);
  add(-95.2, QUAY + 2.3, -7.4, 2, 1);
  return { lanterns, strings };
}
/** Bamboo poles of the old time: along the river and the canal. */
export const OLD_POLES: readonly (readonly [number, number])[] = [[-100.2, 17], [-99.9, 6.6], [-100, -30], [-109.8, 4], [-110.6, 15], [-113.6, 27.4], [-126, 29.2], [-140, 25], [-156, 20.4], [-88, 35], [-74, 42], [-60, 49.4], [-44, 58], [-28, 65.6], [-8, 74.6]];

/** Through the silk comes mostly the bulb's own warm light. */
const warm = (color: number): number => new THREE.Color(color).lerp(new THREE.Color(0xffc27a), 0.62).getHex();
/** What all these lamps throw on the street. */
export const glows = (l: readonly Lantern[]): Glow[] => l.map((o) => ({ x: o.x, y: o.y - 0.5, z: o.z, color: warm(o.color), power: 0.5 * o.size * (o.era === 1 ? 1 : 4), now: o.era !== 2, old: o.era !== 1 }));

function body(shape: number, fine: boolean): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], st: number[] = [], bit: number[] = [], index: number[] = [];
  const put = (g: THREE.BufferGeometry, what: number, y: number): void => {
    const first = pos.length / 3;
    const [P, Q, U] = [g.attributes.position!, g.attributes.normal!, g.attributes.uv!];
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i) + y, P.getZ(i));
      nor.push(Q.getX(i), Q.getY(i), Q.getZ(i));
      st.push(U.getX(i), U.getY(i));
      bit.push(what);
    }
    for (const i of g.index!.array) index.push(first + i);
    g.dispose();
  };
  const p = SHAPES[shape]!;
  const high = p[p.length - 1]![1], top = -0.12 - high;
  put(new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), fine ? 12 : 7), 0, top);
  if (fine) {
  for (const y of [top - 0.02, top + high - 0.01]) put(new THREE.CylinderGeometry(p[0]![0] * 1.15, p[0]![0] * 1.15, 0.035, 8), 1, y);
  put(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 3), 1, -0.06);
  if (shape < 4) put(new THREE.CylinderGeometry(0.012, 0.034, 0.2, 6), 2, top - 0.13);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', st, 2], ['bit', bit, 1]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), n));
  g.setIndex(index);
  return g;
}

const TOUCHES = 5;
/** All hanging lanterns: one mesh for every shape. */
export class Lanterns {
  readonly group = new THREE.Group();
  readonly spots: THREE.Vector3[];
  readonly halos: THREE.Mesh;
  private readonly cells: { sphere: THREE.Sphere; near: THREE.Mesh; far: THREE.Mesh; old: boolean; now: boolean }[] = [];
  private readonly touched = uniformArray(Array.from({ length: TOUCHES }, () => new THREE.Vector4(0, -99, 0, -99)));
  private next = 0;

  constructor(private readonly space: HoiAnSpace, readonly all: readonly Lantern[]) {
    this.spots = all.map((l) => new THREE.Vector3(l.x, l.y - 0.38 * l.size, l.z));
    const material = this.material();
    const c = new THREE.Color();
    const bodies = new Map<string, THREE.BufferGeometry>();
    const cells = new Map<string, Lantern[]>();
    for (const l of all) {
      const key = `${l.shape} ${Math.floor(l.x / 76)} ${Math.floor(l.z / 76)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(l);
    }
    for (const mine of cells.values()) {
      const at = new Float32Array(mine.length * 4), hue = new Float32Array(mine.length * 4);
      const box = new THREE.Box3();
      mine.forEach((l, i) => {
        at.set([l.x, l.y, l.z, l.size], i * 4);
        c.setHex(l.color);
        hue.set([c.r, c.g, c.b, l.era + l.seed * 0.98], i * 4);
        box.expandByPoint(new THREE.Vector3(l.x, l.y, l.z));
      });
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      sphere.radius += 1.2;
      const make = (fine: boolean): THREE.Mesh => {
        // one body for all cells of a shape
        const kind = `${mine[0]!.shape} ${fine}`;
        const one = bodies.get(kind) ?? body(mine[0]!.shape, fine);
        bodies.set(kind, one);
        const g = new THREE.BufferGeometry();
        for (const name of Object.keys(one.attributes)) g.setAttribute(name, one.attributes[name]!);
        g.setIndex(one.index);
        g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
        g.setAttribute('hue', new THREE.InstancedBufferAttribute(hue, 4));
        g.boundingSphere = sphere;
        const mesh = new THREE.Mesh(g, material);
        (mesh as unknown as { count: number }).count = mine.length;
        mesh.name = 'lanterns';
        this.group.add(mesh);
        return mesh;
      };
      this.cells.push({ sphere, near: make(true), far: make(false), old: mine.every((l) => l.era === 2), now: mine.every((l) => l.era === 1) });
    }
    this.halos = this.glowing();
    this.group.add(this.halos);
  }

  /** How a lamp hangs askew: the damp breeze, a storm, or a hand that has just pushed it. */
  private lean(at: N, seed: N): { tilt: N; warm: N } {
    const { space } = this;
    const t = space.time;
    const a = seed.mul(61);
    const breeze = vec2(sin(t.mul(0.9).add(a)), cos(t.mul(0.73).add(a.mul(1.7)))).mul(space.storm.mul(0.28).add(0.035)).mul(space.calm.mul(-0.5).add(1)).toVar();
    const warm = float(0).toVar();
    for (let i = 0; i < TOUCHES; i++) {
      const h = this.touched.element(i);
      const d = at.sub(h.xyz).toVar();
      const age = t.sub(h.w).toVar();
      const near = exp(dot(d, d).mul(-0.55)).mul(step(0, age)).mul(exp(age.mul(-0.55))).toVar();
      breeze.addAssign(vec2(sin(age.mul(3.9).add(d.x)), cos(age.mul(3.4)).mul(0.5)).mul(near).mul(0.42));
      warm.addAssign(near.mul(1.1));
    }
    return { tilt: breeze, warm };
  }

  private material(): THREE.MeshBasicNodeMaterial {
    const { space } = this;
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const at = attribute('at', 'vec4');
    const hue = attribute('hue', 'vec4');
    const era = floor(hue.w.add(0.001));
    const seed = fract(hue.w.add(0.001));
    const bit = varying(attribute('bit', 'float'));
    const own = varying(seed);
    const warm = varying(float(0), 'vWarm');
    const color = varying(hue.rgb);
    m.positionNode = Fn(() => {
      const { tilt, warm: w } = this.lean(at.xyz, seed);
      warm.assign(w);
      const p = positionGeometry.mul(at.w).toVar();
      const turn = seed.mul(6.28).add(sin(space.time.mul(0.3).add(seed.mul(40))).mul(0.5));
      const [c, s] = [cos(turn), sin(turn)];
      const q = vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s)));
      normalLocal.assign(vec3(normalLocal.x.mul(c).add(normalLocal.z.mul(s)), normalLocal.y, normalLocal.z.mul(c).sub(normalLocal.x.mul(s))));
      const o = vec3(q.x.sub(q.y.mul(tilt.x)), q.y.mul(float(1).sub(dot(tilt, tilt).mul(0.4))), q.z.sub(q.y.mul(tilt.y))).add(at.xyz);
      const up = space.grown(at.xyz);
      return space.timed(vec3(o.x, o.y.mul(up).sub(up.oneMinus().mul(6)), o.z), era);
    })();
    m.colorNode = Fn(() => {
      const p = positionWorld;
      const v = normalize(cameraPosition.sub(p));
      const face = abs(dot(normalWorld, v)).toVar();
      const st = uv();
      const on = space.lit(p, own).mul(space.power).toVar();
      // the bulb sits in the middle: silk is brightest where you look straight at it, and bamboo ribs draw lines
      const rib = smoothstep(0.0, 0.09, abs(fract(st.x.mul(14)).sub(0.5)).oneMinus().sub(0.5)).mul(0.45).add(0.55);
      const weave = noise(vec2(st.x.mul(3), st.y.mul(1.4)).add(own)).g.mul(0.35).add(0.8);
      const heart = pow(face, 1.7).mul(smoothstep(0, 0.35, st.y).mul(smoothstep(1, 0.6, st.y)).mul(0.6).add(0.4)).toVar();
      const flicker = mix(float(1), sin(space.time.mul(own.mul(3).add(5)).add(own.mul(90))).mul(0.07).mul(space.calm.oneMinus()).add(0.95), space.past);
      const pale = mix(color, vec3(1, 0.72, 0.4), heart.mul(0.26));
      const silk = pale.mul(heart.mul(2.7).add(0.5)).mul(rib).mul(weave).mul(flicker).mul(varying(warm).add(1)).mul(on);
      const day = space.light(p, normalWorld, color.mul(0.5));
      const trim = space.light(p, normalWorld, vec3(0.05, 0.026, 0.015));
      const tassel = color.mul(0.24).mul(on).add(day);
      return vec4(mix(mix(silk.add(day.mul(0.6)), trim, step(0.5, bit)), tassel, step(1.5, bit)), 1);
    })();
    return m;
  }

  /** The damp air around every lamp glows a little. */
  private glowing(): THREE.Mesh {
    const { space } = this;
    // every other lamp is enough for the glow of them all
    const some = this.all.filter((_, i) => i % 2 === 0);
    const n = some.length;
    const at = new Float32Array(n * 4), hue = new Float32Array(n * 4);
    const c = new THREE.Color();
    some.forEach((l, i) => {
      at.set([l.x, l.y - 0.36 * l.size, l.z, l.size], i * 4);
      c.setHex(l.color);
      hue.set([c.r, c.g, c.b, l.era + l.seed * 0.98], i * 4);
    });
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
    g.setAttribute('hue', new THREE.InstancedBufferAttribute(hue, 4));
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    m.fog = false;
    const a = attribute('at', 'vec4');
    const h = attribute('hue', 'vec4');
    m.positionNode = space.timed(a.xyz, floor(h.w.add(0.001)));
    m.scaleNode = vec2(a.w.mul(1.35).mul(space.grown(a.xyz)));
    const color = varying(h.rgb);
    const own = varying(fract(h.w));
    const spot = varying(a.xyz);
    m.colorNode = Fn(() => {
      const r = length(uv().sub(0.5)).mul(2);
      const away = length(spot.sub(cameraPosition));
      return vec4(mix(color, vec3(1, 0.62, 0.3), 0.35).mul(pow(max(r.oneMinus(), 0), 2.6)).mul(0.13).mul(space.lit(spot, own)).mul(space.power).mul(exp(away.mul(-0.006))).mul(smoothstep(0.4, 2.5, away)), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = n;
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    mesh.name = 'halos';
    return mesh;
  }

  /** Picks the full shape only near `eye`, and leaves out what belongs to the other time. `whole`: the town stands at full size. */
  show(then: boolean, inWater: boolean, eye: THREE.Vector3, whole: boolean): void {
    this.halos.visible = !inWater;
    for (const o of this.cells) {
      const there = then ? !o.now : !o.old;
      const close = !inWater && whole && o.sphere.center.distanceTo(eye) < o.sphere.radius + 8;
      o.near.visible = there && close;
      o.far.visible = there && !close;
      o.near.frustumCulled = o.far.frustumCulled = whole;
    }
  }
  touch(i: number): void {
    const p = this.spots[i]!;
    (this.touched.array[this.next] as THREE.Vector4).set(p.x, p.y, p.z, this.space.time.value as number);
    this.next = (this.next + 1) % TOUCHES;
  }
}

/** Paper boats with a candle in them, set on the river for a wish. */
export class Candles {
  readonly mesh: THREE.Mesh;
  readonly homes: THREE.Vector3[] = [];
  /** time as the current feels it: it stops when the river stands still */
  private readonly flow = uniform(0);
  private readonly pushes = uniformArray(Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -99, 0)));
  private next = 0;
  private readonly spare = new THREE.Vector3();

  constructor(private readonly space: HoiAnSpace, count: number) {
    const random = rng(8);
    const hues: number[] = [];
    const at: number[] = [];
    const c = new THREE.Color();
    for (let guard = 0; this.homes.length < count && guard < 20000; guard++) {
      // more of them where people set them down: at the landings and by the bridge
      const around = random() < 0.55 ? ([[-84, 46], [-46, 66], [-20, 80], [-104, 36], [-62, 74], [2, 90], [-104, 8], [22, 101], [44, 112]] as const)[Math.floor(random() * 9)]! : null;
      const x = around ? around[0] + (random() - 0.5) * 22 : -170 + random() * 240, z = around ? around[1] + (random() - 0.5) * 18 : random() * 130;
      if (onLand(x, z) || onLand(x + 0.9, z + 0.9) || onLand(x - 0.9, z - 0.9) || onLand(x + 0.9, z - 0.9) || onLand(x - 0.9, z + 0.9) || Math.hypot(x - TURN.x, z - TURN.z) < 9.5) continue;
      this.homes.push(new THREE.Vector3(x, 0.09, z));
      c.setHex([0xe8a04a, 0xe06a4a, 0xe8c870, 0xd86a8a, 0x7ab088, 0x7a90c8, 0xf0dcb0][Math.floor(random() * 7)]!);
      at.push(x, z, random(), 0.85 + random() * 0.4);
      hues.push(c.r, c.g, c.b);
    }
    // a square of paper folded up at its corners, open at the top
    const pos: number[] = [], st: number[] = [], index: number[] = [];
    const ring = (n: number, r: number, y: number, up: number): void => {
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2, petal = i % 2 ? up : 0;
        pos.push(Math.cos(a) * (r + petal * 0.25), y + petal, Math.sin(a) * (r + petal * 0.25));
        st.push(i / n, y / 0.14);
      }
    };
    ring(12, 0.075, -0.03, 0);
    ring(12, 0.1, 0.07, 0.022);
    for (let i = 0; i < 12; i++) index.push(i, i + 13, i + 1, i + 1, i + 13, i + 14);
    const f = pos.length / 3;
    for (const [x, y] of [[-0.016, 0.03], [0.016, 0.03], [0, 0.1]] as const) {
      pos.push(x, y, 0);
      st.push(0, 3);
    }
    for (const [z, y] of [[-0.016, 0.03], [0.016, 0.03], [0, 0.1]] as const) {
      pos.push(0, y, z);
      st.push(0, 3);
    }
    index.push(f, f + 1, f + 2, f + 3, f + 4, f + 5);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(st), 2));
    g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
    g.setAttribute('hue', new THREE.InstancedBufferAttribute(new Float32Array(hues), 3));
    g.setIndex(index);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const home = attribute('at', 'vec4');
    const own = varying(home.z);
    m.positionNode = Fn(() => {
      const t = this.flow;
      const a = home.z.mul(80);
      const xz = home.xy.add(vec2(sin(t.mul(0.11).add(a)), cos(t.mul(0.083).add(a.mul(1.3)))).mul(0.62)).toVar();
      for (let i = 0; i < 4; i++) {
        const h = this.pushes.element(i);
        const d = xz.sub(h.xy).toVar();
        const l = length(d).max(0.05);
        const age = space.time.sub(h.z).max(0);
        xz.addAssign(d.div(l).mul(exp(l.mul(-0.55))).mul(age.mul(0.5).mul(exp(age.mul(-0.24)))).mul(0.9));
      }
      const spin = t.mul(0.1).add(a);
      const p = positionGeometry.mul(home.w.mul(0.95));
      const up = space.grown(vec3(xz.x, 0, xz.y));
      return vec3(p.x.mul(cos(spin)).add(p.z.mul(sin(spin))).add(xz.x), p.y.add(0.035).add(sin(t.mul(1.1).add(a)).mul(0.006)).mul(up).sub(up.oneMinus()), p.z.mul(cos(spin)).sub(p.x.mul(sin(spin))).add(xz.y));
    })();
    const color = varying(attribute('hue', 'vec3'));
    m.colorNode = Fn(() => {
      const st2 = uv();
      const flick = sin(space.time.mul(own.mul(4).add(6)).add(own.mul(300))).mul(0.12).mul(space.calm.oneMinus()).add(0.92);
      const paper = mix(color, vec3(1, 0.52, 0.18), 0.55).mul(exp(abs(st2.y.sub(0.25)).mul(-1.6)).mul(1.9).add(0.12));
      return vec4(mix(paper, vec3(3.4, 1.7, 0.6), step(2, st2.y)).mul(flick).mul(space.power.mul(0.7).add(0.3)), 1);
    })();
    this.mesh = new THREE.Mesh(g, m);
    (this.mesh as unknown as { count: number }).count = this.homes.length;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'candles';
  }

  update(dt: number, still: number): void {
    this.flow.value = (this.flow.value as number) + dt * (1 - still);
  }
  /** Where candle i floats now, for touching. */
  spot(i: number): THREE.Vector3 {
    const h = this.homes[i]!;
    return this.spare.copy(h);
  }
  push(x: number, z: number): void {
    (this.pushes.array[this.next] as THREE.Vector4).set(x, z, this.space.time.value as number, 1);
    this.next = (this.next + 1) % 4;
  }
}
