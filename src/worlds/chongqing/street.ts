import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, attribute, cameraPosition, exp, float, fract, hash, instanceIndex, length, mix, positionGeometry, sin, smoothstep, step, uniform, uv, varying, varyingProperty, vec2, vec3, vec4 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import { lanternGeometry, lanternLight } from './houses';
import { Mass, type Paint, type V3 } from './mass';
import { Climbers, figure } from './climbers';
import { BERTH, STAIR, stairAt, TERRACE } from './plan';
import { woodenBoat } from './river';
import { LAMPS, type RiverSpace } from './space';

const WOOD: Paint = { color: 0x5b3419, gloss: 0.15 };
const DARK: Paint = { color: 0x25140c };
const BAMBOO: Paint = { color: 0xa88a4a, gloss: 0.2 };
const STEEL: Paint = { color: 0x8d9195, gloss: 0.7 };
const BROTH: Paint = { color: 0x8c1406, gloss: 0.95, glow: 0.2 };
const BOWL: Paint = { color: 0xd8d6cf, gloss: 0.6 };
const T = TERRACE;
/** Where the visitor's feet go on the terrace. */
const WAY = [[37.1, -24.9], [40, -22], [43, -18.4], [46.6, -14], [50.6, -9], [52, -6], [53, -3.2]] as const;

/** Food stalls on the stairs, tables on the terrace, lanterns across the air, and the steam of all the pots. */
export class Street {
  readonly group = new THREE.Group();
  /** lanterns that can be touched: they let go of the wire and rise */
  readonly lanterns: THREE.Vector3[] = [];
  /** pots with steam */
  readonly pots: THREE.Vector3[] = [];
  private gone!: THREE.InstancedBufferAttribute;
  private readonly heat = uniform(new THREE.Vector4(0, -99, 0, 0));
  /** the boat that carries the next globe */
  readonly boat = new THREE.Group();
  private cargo!: THREE.Mesh;
  climbers!: Climbers;

  constructor(private readonly space: RiverSpace) {}

  async build(breathe: () => Promise<void>): Promise<void> {
    const { space } = this;
    const m = new Mass();
    await this.stalls(m, breathe);
    await breathe();
    this.terrace(m);
    await breathe();
    this.carts(m);
    await breathe();
    this.onlookers(m);
    await breathe();
    this.climbers = new Climbers(space);
    this.group.add(this.climbers.mesh);
    await breathe();
    const wires = this.wires(m);
    const mesh = new THREE.Mesh(m.geometry(), space.painted());
    mesh.name = 'stalls';
    this.gone = new THREE.InstancedBufferAttribute(new Float32Array(this.lanterns.length).fill(99), 1);
    this.gone.setUsage(THREE.DynamicDrawUsage);
    this.group.add(mesh, this.hanging(wires), this.steam());
    await breathe();
    const hull = new THREE.Mesh(woodenBoat(), space.painted());
    hull.name = 'berth boat';
    this.cargo = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), this.glassBall());
    this.cargo.position.set(1.25, 0.35 + 0.17, 0);
    this.boat.add(hull, this.cargo);
    this.placeLamps();
  }

  /** Light of the lanterns nearest to the way. */
  private placeLamps(): void {
    const at: readonly (readonly [number, number, number, number])[] = [
      [36.9, 4.6, -3.4, 5.2], [36.9, 8.2, -8.6, 5], [36.9, 11.2, -13.4, 5], [36.9, 14.4, -18.4, 5], [37, 16.4, -23.6, 5], [44.5, T.y + 3, -17, 6.5], [58, T.y + 3, -15.5, 6.5], [50.5, T.y + 2.9, -6, 4.4], [66, T.y + 3, -7.5, 5.5], [54.9, T.y + 2.35, -0.95, 1.7],
    ];
    for (let i = 0; i < LAMPS; i++) (this.space.lamps.array[i] as THREE.Vector4).set(...at[i]!);
  }

  // ------------------------------------------------------------------ food

  /** A pot on a burner: red oil broth in one half, clear in the other, with things bobbing in it. */
  private pot(m: Mass, x: number, y: number, z: number, r: number): void {
    m.turned(STEEL, [[r * 0.7, 0], [r * 0.95, 0.05], [r, r * 0.62], [r * 1.06, r * 0.64], [r * 0.94, r * 0.6]], x, y, z, 18);
    m.add(BROTH, new THREE.CircleGeometry(r * 0.94, 18).rotateX(-Math.PI / 2), x, y + r * 0.52, z);
    m.box(STEEL, x - 0.008, y + r * 0.2, z - r * 0.92, x + 0.008, y + r * 0.6, z + r * 0.92);
    const random = rng(Math.floor(x * 100 + z * 10));
    for (let i = 0; i < 9; i++) {
      const a = random() * 6.28, d = Math.sqrt(random()) * r * 0.78;
      m.add({ color: [0xc8a25a, 0x6d8f3a, 0xb23a20, 0xe2d8c0][i % 4]!, gloss: 0.6 }, new THREE.SphereGeometry(0.022 + random() * 0.016, 6, 4), x + Math.cos(a) * d, y + r * 0.53, z + Math.sin(a) * d, [0, 0, 0], [1.3, 0.6, 1]);
    }
    this.pots.push(new THREE.Vector3(x, y + r * 0.6, z));
  }
  private steamer(m: Mass, x: number, y: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) {
      m.turned(BAMBOO, [[0.24, 0], [0.25, 0.02], [0.25, 0.11], [0.235, 0.12], [0.225, 0.1]], x, y + i * 0.125, z, 16);
      m.turned({ color: 0x7a5f2c }, [[0.254, 0.03], [0.256, 0.045], [0.254, 0.06]], x, y + i * 0.125, z, 16);
    }
    m.turned(BAMBOO, [[0.25, 0], [0.2, 0.04], [0, 0.06]], x, y + n * 0.125, z, 16);
    this.pots.push(new THREE.Vector3(x, y + n * 0.125 + 0.05, z));
  }
  private stool(m: Mass, x: number, y: number, z: number, p: Paint = WOOD): void {
    m.box(p, x - 0.17, y + 0.42, z - 0.17, x + 0.17, y + 0.46, z + 0.17);
    for (const i of [-1, 1]) for (const j of [-1, 1]) m.bar(p, [x + i * 0.17, y, z + j * 0.17], [x + i * 0.13, y + 0.42, z + j * 0.13], 0.035);
  }
  private bowls(m: Mass, x: number, y: number, z: number, n: number, seed: number): void {
    const random = rng(seed);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + random() * 0.4, d = 0.42 + random() * 0.1;
      m.turned(i % 3 === 2 ? { color: 0x3d5f7a, gloss: 0.6 } : BOWL, [[0.03, 0], [0.05, 0.01], [0.075, 0.055], [0.07, 0.056], [0.045, 0.02], [0, 0.02]], x + Math.cos(a) * d, y, z + Math.sin(a) * d, 10);
    }
  }

  private async stalls(m: Mass, breathe: () => Promise<void>): Promise<void> {
    // each stall stands on its own level floor beside the steps, against the wall
    const list = [[-1, -4.6, 0], [1, -6.6, 1], [-1, -10.2, 2], [1, -13, 0], [-1, -16.4, 1], [1, -18.8, 2], [-1, -21.6, 0]] as const;
    const random = rng(23);
    for (const [side, z, kind] of list) {
      await breathe();
      const wall = side < 0 ? STAIR.x0 : STAIR.x1;
      const y = stairAt(z - 1, true) + 0.16;
      const x = (d: number): number => wall - side * d; // d metres out from the wall
      const box = (p: Paint, d0: number, y0: number, z0: number, d1: number, y1: number, z1: number): void => void m.box(p, Math.min(x(d0), x(d1)), y0, z0, Math.max(x(d0), x(d1)), y1, z1);
      // dry stone under it, every block a little different, with a timber edge
      box({ color: 0x1b1916 }, 0, y - 1.5, z - 1.1, 1.29, y - 0.08, z + 1.1);
      for (let row = 0; row < 7; row++) {
        const y0 = y - 1.5 + row * 0.205;
        const stone = (): Paint => ({ color: [0x5a544a, 0x4a463e, 0x6a6152, 0x3f3d39, 0x57503f][Math.floor(random() * 5)]!, gloss: 0.15 });
        for (let q = z - 1.15; q < z + 1.05; ) {
          const to = Math.min(z + 1.15, q + 0.24 + random() * 0.3);
          box(stone(), 1.2, y0 + 0.008, q + 0.008, 1.32 + random() * 0.05, y0 + 0.197, to - 0.008);
          q = to;
        }
        for (const e of [-1, 1]) for (let q = 0; q < 1.2; ) {
          const to = Math.min(1.24, q + 0.22 + random() * 0.26), out = 1.12 + random() * 0.05;
          box(stone(), q + 0.008, y0 + 0.008, z + Math.min(e * out, e * 1.05), to - 0.008, y0 + 0.197, z + Math.max(e * out, e * 1.05));
          q = to;
        }
      }
      box(WOOD, 0, y - 0.07, z - 1.2, 1.42, y, z + 1.2);
      box(WOOD, 0.5, y, z - 1.05, 1.2, y + 0.86, z + 1.05);
      box(DARK, 0.44, y + 0.86, z - 1.12, 1.27, y + 0.92, z + 1.12);
      for (let i = 0; i < 5; i++) box(DARK, 1.2, y + 0.1, z - 0.98 + i * 0.46, 1.215, y + 0.8, z - 0.95 + i * 0.46);
      for (const dz of [-1.05, 1.05]) m.bar(WOOD, [x(1.2), y, z + dz], [x(1.2), y + 2.35, z + dz], 0.07);
      // an awning of striped cloth, sagging between its poles
      const cloth = [0x7c1f16, 0x2c4a4a, 0x8a6a2a][kind]!;
      for (let i = 0; i < 8; i++) {
        const k = (j: number): V3 => [x(0.02), y + 2.75 - 0.05 * Math.sin((j / 8) * Math.PI), z - 1.25 + (j / 8) * 2.5];
        const l = (j: number): V3 => [x(1.5), y + 2.25 - 0.12 * Math.sin((j / 8) * Math.PI), z - 1.25 + (j / 8) * 2.5];
        const c = new THREE.Color(i % 2 ? cloth : 0xb8ab90);
        m.quad(k(i), k(i + 1), l(i + 1), l(i), [[0, 0], [1, 0], [1, 1], [0, 1]], [c.r, c.g, c.b, 1.0], [0, 1, 0]);
        const f = (j: number): V3 => [x(1.51), l(j)[1] - 0.22 - 0.03 * (j % 2), l(j)[2]];
        m.quad(l(i), l(i + 1), f(i + 1), f(i), [[0, 0], [1, 0], [1, 1], [0, 1]], [c.r, c.g, c.b, 2.0], [-side, 0, 0]);
      }
      box({ color: 0xffd59a, glow: 3 }, 0.5, y + 2.2, z - 0.7, 0.56, y + 2.25, z + 0.7);
      if (kind === 0) {
        this.pot(m, x(0.86), y + 0.92, z + 0.45, 0.3);
        this.bowls(m, x(0.86), y + 0.92, z - 0.5, 5, 3);
        // skewers in a tray
        for (let i = 0; i < 16; i++) m.bar(BAMBOO, [x(0.62 + random() * 0.1), y + 0.96, z - 0.95 + i * 0.055], [x(1.12), y + 1.02 + random() * 0.05, z - 0.95 + i * 0.055 + random() * 0.03], 0.012);
      } else if (kind === 1) {
        this.steamer(m, x(0.84), y + 0.92, z + 0.55, 5);
        this.steamer(m, x(0.84), y + 0.92, z - 0.05, 3);
        this.bowls(m, x(0.86), y + 0.92, z - 0.65, 4, 9);
      } else {
        this.pot(m, x(0.86), y + 0.92, z - 0.45, 0.26);
        for (let i = 0; i < 14; i++) m.add({ color: [0xd9c8a0, 0xb9601e, 0x9a2d17][i % 3]!, gloss: 0.5 }, new THREE.SphereGeometry(0.055, 7, 5), x(0.66 + (i % 4) * 0.14), y + 0.96 + Math.floor(i / 8) * 0.06, z + 0.2 + Math.floor((i % 8) / 4) * 0.13 + (i % 2) * 0.02);
      }
      // shelves on the wall behind
      for (let s = 0; s < 3; s++) {
        box(WOOD, 0.02, y + 1.1 + s * 0.42, z - 0.95, 0.24, y + 1.13 + s * 0.42, z + 0.95);
        for (let i = 0; i < 9; i++) {
          const h = 0.12 + random() * 0.18;
          m.turned({ color: [0x6b2a17, 0xb98a3a, 0x37513c, 0xc9c2b0, 0x23364a][Math.floor(random() * 5)]!, gloss: 0.5 }, [[0, 0], [0.05, 0], [0.055, h * 0.7], [0.03, h], [0, h]], x(0.13), y + 1.13 + s * 0.42, z - 0.85 + i * 0.21, 8);
        }
      }
    }
  }

  /** Carts on the promenade: paper lanterns on a rack, rice cakes in steamers, chestnuts. Benches and planters between them. */
  private carts(m: Mass): void {
    const y = 0.14;
    [[-3.5, 0], [11, 1], [33.5, 0], [47, 1], [62, 0], [-34, 1], [-50, 0]].forEach(([cx, kind], n) => {
      const x = cx!, z = 27.1;
      m.box(WOOD, x - 0.95, y + 0.55, z - 0.5, x + 0.95, y + 0.95, z + 0.5);
      m.box(DARK, x - 1.02, y + 0.95, z - 0.56, x + 1.02, y + 1.0, z + 0.56);
      for (const i of [-0.62, 0.62]) for (const k of [-0.56, 0.56]) m.add({ color: 0x121212 }, new THREE.TorusGeometry(0.29, 0.035, 6, 18), x + i, y + 0.32, z + k);
      for (const i of [-0.95, 0.95]) for (const k of [-0.5, 0.5]) m.bar(WOOD, [x + i, y + 0.9, z + k], [x + i, y + 2.3, z + k], 0.045);
      const c = new THREE.Color([0x7c1f16, 0x8a6a2a, 0x2c4a4a][n % 3]!);
      for (const k of [-1, 1]) m.quad([x - 1.2, y + 2.25, z + k * 0.85], [x + 1.2, y + 2.25, z + k * 0.85], [x + 1.2, y + 2.65, z], [x - 1.2, y + 2.65, z], [[0, 0], [1, 0], [1, 1], [0, 1]], [c.r, c.g, c.b, 2], [0, 0.8, k * 0.5]);
      m.box({ color: 0xffcf90, glow: 3 }, x - 0.7, y + 2.2, z - 0.03, x + 0.7, y + 2.25, z + 0.03);
      if (kind) {
        this.steamer(m, x - 0.5, y + 1, z, 4);
        this.steamer(m, x + 0.12, y + 1, z, 3);
        this.bowls(m, x + 0.35, y + 1, z, 4, 11 + n);
      } else for (let i = 0; i < 12; i++) {
        const w = 0.1 + (i % 3) * 0.02;
        m.add({ color: [0xd83a12, 0xe2701c, 0xc42410][i % 3]!, glow: 0.7 }, new THREE.SphereGeometry(w, 10, 8), x - 0.82 + (i % 6) * 0.33, y + 1.95 - Math.floor(i / 6) * 0.42, z + (i % 2 ? 0.42 : -0.42), [0, 0, 0], [1, 1.2, 1]);
      }
    });
    // the restaurants have put their tables out on the pavement
    ([8, 12.5, 17, 21.5, 50.2, 54.2, 58.6, 63, 67.4] as const).forEach((x, n) => {
      const z = 1.9 + (n % 3) * 0.25;
      this.table(m, x, z, n % 2 === 0, 30 + n, y);
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([i, k], c) => {
        if ((n * 5 + c * 2) % 7) this.guest(m, x + i! * 0.95, y + 0.46, z + k! * 0.95, Math.atan2(-i!, -k!), 200 + n * 5 + c);
      });
      if (n % 3 === 1) this.umbrella(m, x + 0.6, y, z + 0.6, [0x9a2415, 0x8d5a1c, 0x27494a][n % 3]!);
    });
    for (const x of [40, 54]) {
      m.box(WOOD, x - 0.9, y + 0.4, 27.3, x + 0.9, y + 0.47, 27.75);
      for (const i of [-0.7, 0.7]) m.box(DARK, x + i - 0.05, y, 27.35, x + i + 0.05, y + 0.4, 27.7);
    }
  }

  /** Somebody in a winter coat on a stool, leaning over the table. `turn`: the way they face. */
  private guest(m: Mass, x: number, y: number, z: number, turn: number, seed: number): void {
    const random = rng(seed * 31 + 5);
    const pick = (list: readonly number[]): number => list[Math.floor(random() * list.length)]!;
    const coat: Paint = { color: pick([0x1d2430, 0x5b1b1a, 0x39412d, 0x6d4b2b, 0x2b2b2e, 0x74706a, 0x243c4c, 0x8a6a34]) };
    const skin: Paint = { color: pick([0xc08a63, 0xb27b56, 0xcb9a74]) }, hair: Paint = { color: 0x0f0c0b }, legs: Paint = { color: pick([0x16181d, 0x23242b, 0x2f2a25]) };
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    const p = (side: number, up: number, front: number): V3 => [x + side * c + front * s, y + up, z - side * s + front * c];
    const bend = 0.04 + random() * 0.12, look = (random() - 0.5) * 0.9;
    const put = (paint: Paint, g: THREE.BufferGeometry, at: V3, size: V3, tilt = 0): void => void m.add(paint, g, ...at, [tilt, turn, 0], size);
    put(coat, new THREE.CapsuleGeometry(0.5, 0.75, 4, 10), p(0, 0.3, bend * 0.5), [0.4, 0.33, 0.29], bend * 1.6);
    put(coat, new THREE.SphereGeometry(0.5, 10, 6), p(0, 0.52, bend), [0.47, 0.2, 0.28]);
    put(pick([0, 1, 2]) ? { color: pick([0x8a2a22, 0xb9ac94, 0x2c4a55, 0x33302e]) } : coat, new THREE.TorusGeometry(0.075, 0.04, 6, 10).rotateX(Math.PI / 2), p(0, 0.62, bend + 0.02), [1, 1.1, 1]);
    const head = p(look * 0.04, 0.78, bend + 0.05);
    put(skin, new THREE.SphereGeometry(0.105, 10, 8), head, [0.86, 1.1, 0.96]);
    put(random() < 0.4 ? { color: pick([0x7a2320, 0x2b3442, 0xa89a80]) } : hair, new THREE.SphereGeometry(0.115, 10, 6, 0, 6.2832, 0, 1.75), [head[0] - s * 0.018, head[1] + 0.022, head[2] - c * 0.018], [0.92, 1.08, 1.02]);
    for (const k of [-1, 1]) {
      m.bar(legs, p(k * 0.1, 0.05, 0.02), p(k * 0.12, 0.04, 0.42), 0.15, 0.15);
      m.bar(legs, p(k * 0.12, 0.08, 0.42), p(k * 0.12, -0.42, 0.4 + random() * 0.08), 0.11, 0.11);
      m.box({ color: 0x141210 }, p(k * 0.12, 0, 0.45)[0] - 0.07, y - 0.46, p(k * 0.12, 0, 0.45)[2] - 0.07, p(k * 0.12, 0, 0.45)[0] + 0.07, y - 0.38, p(k * 0.12, 0, 0.45)[2] + 0.07);
      const elbow = p(k * 0.25, 0.26, 0.16 + bend);
      m.bar(coat, p(k * 0.21, 0.52, bend), elbow, 0.105, 0.105);
      const hand = p(k * 0.1, 0.33 + random() * 0.12, 0.42);
      m.bar(coat, elbow, hand, 0.085, 0.085);
      put(skin, new THREE.SphereGeometry(0.042, 6, 5), hand, [1, 1, 1]);
    }
  }

  /** Vendors behind their counters, and people leaning on balconies and railings above the stairs. */
  private onlookers(m: Mass): void {
    let n = 500;
    for (const x of [45.3, 46.9, 57.8, 59.4]) figure(m, x, T.y, -24.12, 0.1, n++);
    for (const x of [-3.5, 11, 33.5, 47, 62, -34, -50]) figure(m, x + 0.2, 0.14, 28.0, Math.PI, n++);
    // over the railing of the terrace, down into the stair street
    for (const z of [-3.6, -4.4, -6.3, -7.5, -8.2, -10.4, -11.3]) figure(m, T.x0 + 0.42, T.y, z, -Math.PI / 2, n++, true);
    const balcony = (x0: number, x1: number, z0: number, z1: number, y: number): void => {
      m.box(DARK, x0, y - 0.18, z0, x1, y, z1);
      const rails: [number, number, number, number][] = x1 - x0 > z1 - z0 ? [[x0, z1, x1, z1]] : [[x1, z0, x1, z1]];
      for (const [a, b, c, d] of [...rails, [x0, z0, x1, z0], [x0, z1, x1, z1]] as const) {
        for (const h of [0.2, 1.06]) m.bar(WOOD, [a, y + h, b], [c, y + h, d], 0.07);
        const k = Math.max(2, Math.round(Math.hypot(c - a, d - b) / 0.2));
        for (let i = 0; i <= k; i++) m.bar(WOOD, [a + ((c - a) * i) / k, y, b + ((d - b) * i) / k], [a + ((c - a) * i) / k, y + 1.06, b + ((d - b) * i) / k], 0.03);
      }
    };
    // left of the stairs, three floors up
    balcony(STAIR.x0, STAIR.x0 + 0.95, -10, -4.4, T.y);
    for (const z of [-5.1, -5.9, -7.4, -9.2]) figure(m, STAIR.x0 + 0.5, T.y, z, Math.PI / 2, n++, true);
    // and at the end of the street, over everybody's head
    const high = T.y + 8.4;
    balcony(34.2, 40.6, -28, -26.9, high);
    for (const x of [34.8, 35.7, 37.2, 38, 39.7]) figure(m, x, high, -27.35, 0, n++, true);
  }
  private umbrella(m: Mass, x: number, y: number, z: number, color: number): void {
    m.turned({ color, glow: 0.5 }, [[1.55, 2.28], [1.5, 2.36], [0.8, 2.66], [0.05, 2.9], [0, 2.9]], x, y, z, 16);
    m.turned({ color, glow: 0.9 }, [[0, 2.84], [0.8, 2.61], [1.55, 2.28]], x, y, z, 16);
    for (let i = 0; i < 16; i += 2) m.bar(BAMBOO, [x, y + 2.8, z], [x + Math.cos(i * 0.3927) * 1.5, y + 2.3, z + Math.sin(i * 0.3927) * 1.5], 0.02);
    m.bar(BAMBOO, [x, y, z], [x, y + 2.86, z], 0.05);
  }

  private table(m: Mass, x: number, z: number, hot: boolean, seed: number, y: number = T.y): void {
    m.box(WOOD, x - 0.55, y + 0.68, z - 0.55, x + 0.55, y + 0.74, z + 0.55);
    m.box(DARK, x - 0.49, y + 0.6, z - 0.49, x + 0.49, y + 0.68, z + 0.49);
    for (const i of [-1, 1]) for (const j of [-1, 1]) m.box(WOOD, x + i * 0.46 - 0.035, y, z + j * 0.46 - 0.035, x + i * 0.46 + 0.035, y + 0.62, z + j * 0.46 + 0.035);
    for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) this.stool(m, x + i * 0.95, y, z + j * 0.95, BAMBOO);
    if (hot) this.pot(m, x, y + 0.74, z, 0.25);
    else {
      // a lidded tea bowl for everybody, and the kettle
      m.turned({ color: 0x5c2f1d, gloss: 0.6 }, [[0.06, 0], [0.1, 0.03], [0.1, 0.11], [0.05, 0.15], [0.02, 0.17], [0, 0.18]], x, y + 0.74, z, 12);
      m.bar({ color: 0x5c2f1d, gloss: 0.6 }, [x + 0.08, y + 0.8, z], [x + 0.17, y + 0.88, z], 0.025);
      this.pots.push(new THREE.Vector3(x + 0.17, y + 0.9, z));
    }
    this.bowls(m, x, y + 0.74, z, 6, seed);
  }

  private terrace(m: Mass): void {
    const tables = [[59.4, -5.2, false], [63.4, -8.6, true], [44.4, -10.6, false], [59.2, -11.4, true], [67.8, -5.4, false], [67.2, -12.6, true], [63, -15.6, false], [46.4, -22.2, true], [56.6, -20.6, true], [62.6, -21, false], [51.6, -16.4, true], [55.6, -14.6, false], [42.6, -6.2, true], [46.4, -5.4, false], [58.4, -8.2, true], [51.6, -20.6, false], [67.4, -17.6, true], [67.6, -21.8, true], [62.8, -4.4, true], [43.4, -13.8, true]] as const;
    tables.forEach(([x, z, hot], n) => {
      this.table(m, x, z, hot, n + 2);
      // guests sit where you never come nearer than six metres
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([i, k], c) => {
        const [gx, gz] = [x + i! * 0.95, z + k! * 0.95];
        const near = Math.min(...WAY.map(([a, b]) => Math.hypot(gx - a, gz - b)));
        if (near > 6 && (n * 7 + c * 3) % 9 !== 0) this.guest(m, gx, T.y + 0.46, gz, Math.atan2(-i!, -k!), n * 5 + c);
      });
    });
    // big umbrellas of oiled paper over some tables
    for (const [x, z, c] of [[63.4, -8.6, 0x9a2415], [67.2, -12.6, 0x8d5a1c], [56.6, -20.6, 0x9a2415], [44.4, -10.6, 0x8d5a1c], [67.8, -5.4, 0x27494a], [51.6, -16.4, 0x9a2415]] as const) {
      this.umbrella(m, x + 0.62, T.y, z + 0.62, c);
    }
    // two serving counters at the back wall and a rack of paper lanterns
    for (const x of [46.2, 58.6]) {
      const z = -23.7;
      m.box(WOOD, x - 1.7, T.y, z - 0.35, x + 1.7, T.y + 0.95, z + 0.35);
      m.box(DARK, x - 1.8, T.y + 0.95, z - 0.42, x + 1.8, T.y + 1.02, z + 0.42);
      m.box({ color: 0xffcf90, glow: 2.6 }, x - 1.5, T.y + 2.3, z - 0.03, x + 1.5, T.y + 2.35, z + 0.03);
      for (const i of [-1.7, 1.7]) m.bar(WOOD, [x + i, T.y, z - 0.35], [x + i, T.y + 2.4, z - 0.35], 0.06);
      this.steamer(m, x - 1.1, T.y + 1.02, z, 5);
      this.steamer(m, x - 0.5, T.y + 1.02, z, 3);
      this.pot(m, x + 0.4, T.y + 1.02, z, 0.28);
      this.bowls(m, x + 1.1, T.y + 1.02, z, 6, 77);
    }
    // pots with bamboo and camellias
    const random = rng(61);
    for (const [x, z] of [[41, -3.1], [41, -8], [71.2, -3], [71.2, -9.5], [57.4, -2.8], [48.9, -2.8], [71.2, -17], [41.1, -14.5]] as const) {
      m.turned({ color: 0x3f3a35, gloss: 0.4 }, [[0.16, 0], [0.25, 0.05], [0.29, 0.34], [0.32, 0.38], [0.26, 0.38], [0.24, 0.3], [0, 0.3]], x, T.y, z, 14);
      for (let i = 0; i < 46; i++) {
        const a = random() * 6.28, h = 0.35 + random() * 0.85, d = random() * 0.36;
        const s = 0.05 + random() * 0.06;
        m.add({ color: i % 9 === 0 ? 0xb5382e : i % 2 ? 0x2f4a22 : 0x46602c, gloss: 0.4 }, new THREE.PlaneGeometry(s * 2.2, s), x + Math.cos(a) * d, T.y + h, z + Math.sin(a) * d, [random() * 3, random() * 3, random() * 3]);
      }
      for (let i = 0; i < 4; i++) m.bar(DARK, [x + (random() - 0.5) * 0.1, T.y + 0.3, z + (random() - 0.5) * 0.1], [x + (random() - 0.5) * 0.5, T.y + 1, z + (random() - 0.5) * 0.5], 0.018);
    }
    // timber posts that carry the wires
    for (const [x, z] of [[40.4, -2.6], [71.4, -2.6], [40.4, -13], [71.4, -13]] as const) {
      m.box(DARK, x - 0.08, T.y, z - 0.08, x + 0.08, T.y + 4.3, z + 0.08);
      m.box(WOOD, x - 0.14, T.y, z - 0.14, x + 0.14, T.y + 0.3, z + 0.14);
    }
  }

  /** Wires with lanterns: zigzag over the stairs, long bows over the terrace. */
  private wires(m: Mass): { size: number }[] {
    const out: { size: number }[] = [];
    const bow = (a: V3, b: V3, n: number, size: number, sag: number): void => {
      const p = (k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - sag * 4 * k * (1 - k), a[2] + (b[2] - a[2]) * k];
      for (let i = 0; i < 8; i++) m.bar(DARK, p(i / 8), p((i + 1) / 8), 0.014);
      for (let i = 0; i < n; i++) {
        const q = p((i + 0.5) / n);
        this.lanterns.push(new THREE.Vector3(q[0], q[1] - size * 1.25, q[2]));
        out.push({ size });
      }
    };
    for (let i = 0; i < 9; i++) {
      const z = -1.6 - i * 2.6;
      const y = stairAt(z, true) + 4.5;
      bow([STAIR.x0, y, z], [STAIR.x1, y + 0.5, z - 1.4], i % 2 ? 3 : 2, 0.26 + (i % 3) * 0.05, 0.4);
    }
    for (let x = -46; x < 115; x += 23) bow([x, 6.6, 19.6], [x + 23, 6.6, 19.6], 9, 0.3, 0.9);
    const y = T.y + 4.2;
    bow([40.4, y, -2.6], [71.4, y, -2.6], 11, 0.25, 0.7);
    bow([40.4, y, -13], [71.4, y, -13], 11, 0.28, 0.8);
    bow([40.4, y, -2.6], [40.4, y, -13], 4, 0.25, 0.4);
    bow([71.4, y, -2.6], [71.4, y, -13], 4, 0.25, 0.4);
    return out;
  }

  private hanging(sizes: readonly { size: number }[]): THREE.Mesh {
    const g = lanternGeometry(12);
    const at = new Float32Array(sizes.length * 4);
    this.lanterns.forEach((p, i) => at.set([p.x, p.y, p.z, sizes[i]!.size], i * 4));
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
    g.setAttribute('gone', this.gone);
    const m = new THREE.MeshBasicNodeMaterial();
    const power = varyingProperty('float', 'vPower');
    m.positionNode = Fn(() => {
      const a = attribute('at', 'vec4');
      const t = this.space.time;
      const own = hash(instanceIndex.add(3));
      const old = attribute('gone', 'float');
      // off the wire: slow at first, then up and away over the river. Later a new one is hung up.
      const up = old.mul(old).mul(0.16).div(old.mul(0.07).add(1));
      const back = smoothstep(26, 28, old);
      const flying = step(old, 26);
      const size = a.w.mul(mix(back, float(1), flying)).mul(smoothstep(26, 23, old).mul(flying).add(back)).toVar();
      const swing = sin(t.mul(own.mul(0.5).add(0.9)).add(own.mul(30))).mul(0.07);
      const q = positionGeometry.mul(size).toVar();
      q.x.addAssign(q.y.sub(size).mul(swing));
      const drift = vec3(sin(old.mul(0.5).add(own.mul(9))).mul(up).mul(0.12), up, up.mul(0.28)).mul(flying);
      power.assign(sin(t.mul(own.add(1.2)).add(own.mul(50))).mul(0.07).add(0.93).mul(exp(old.mul(-0.7)).mul(0.9).add(1)));
      return q.add(a.xyz).add(drift);
    })();
    m.colorNode = Fn(() => lanternLight(power))();
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = sizes.length;
    mesh.frustumCulled = false;
    mesh.name = 'street lanterns';
    return mesh;
  }

  private steam(): THREE.Mesh {
    const per = 9;
    const at = new Float32Array(this.pots.length * per * 4);
    this.pots.forEach((p, i) => {
      for (let k = 0; k < per; k++) at.set([p.x, p.y, p.z, k / per], (i * per + k) * 4);
    });
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const a = attribute('at', 'vec4');
    const own = hash(instanceIndex.add(70));
    const t = this.space.time;
    const life = fract(t.mul(0.27).add(a.w).add(own.mul(0.1))).toVar();
    const stirred: N = smoothstep(0.5, 0.1, length(a.xyz.sub(this.heat.xyz))).mul(this.heat.w);
    const wind = this.space.storm.mul(1.2).add(0.16);
    m.positionNode = a.xyz.add(vec3(sin(t.mul(0.9).add(own.mul(40)).add(life.mul(4))).mul(0.12).mul(life).add(life.mul(life).mul(wind)), life.mul(stirred.mul(1.4).add(1.25)), sin(t.mul(0.7).add(own.mul(90))).mul(0.1).mul(life)));
    m.scaleNode = vec2(life.mul(0.75).mul(stirred.mul(1.3).add(1)).add(0.16));
    const v = varying(vec4(life, own, stirred, length(a.xyz.sub(cameraPosition))));
    m.colorNode = Fn(() => {
      const c = uv().sub(0.5);
      const puff = noise(c.mul(0.55).add(vec2(v.y.mul(9), v.x.mul(-0.4).add(v.y)))).r;
      const shape = smoothstep(0.5, 0.1, length(c)).mul(smoothstep(0.34, 0.68, puff));
      const light = mix(vec3(0.5, 0.29, 0.15), vec3(0.22, 0.2, 0.19), v.x);
      return vec4(light, shape.mul(smoothstep(0, 0.12, v.x)).mul(v.x.oneMinus()).mul(v.z.mul(0.7).add(0.42)).mul(smoothstep(0.7, 2.2, v.w)));
    })();
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = this.pots.length * per;
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    mesh.name = 'steam';
    return mesh;
  }

  /** What the boat carries while it is still far off; the real globe takes over at the quay. */
  private glassBall(): THREE.MeshBasicNodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial();
    m.colorNode = Fn(() => {
      const p = varying(positionGeometry).mul(1 / 0.13);
      return vec4(mix(vec3(0.5, 0.42, 0.34), vec3(0.09, 0.11, 0.14), smoothstep(-0.7, 0.4, p.y)).add(float(0.05)), 1);
    })();
    return m;
  }

  // ------------------------------------------------------------------ per frame

  touchLantern(i: number): void {
    if (this.gone.getX(i) > 28) this.gone.setX(i, 0);
    this.gone.needsUpdate = true;
  }
  stir(i: number): void {
    const p = this.pots[i]!;
    (this.heat.value as THREE.Vector4).set(p.x, p.y, p.z, 1);
  }

  /** @param landed 0 = the boat is still up in the river, 1 = it lies at the terrace */
  update(dt: number, time: number, landed: number): void {
    let moving = false;
    const list = this.gone.array as Float32Array;
    for (let i = 0; i < list.length; i++) if (list[i]! < 99) {
      list[i] = Math.min(99, list[i]! + dt);
      moving = true;
    }
    if (moving) this.gone.needsUpdate = true;
    const heat = this.heat.value as THREE.Vector4;
    heat.w *= Math.exp(-0.35 * dt);
    const k = landed * landed * (3 - 2 * landed);
    const free = 1 - k;
    // down in one wide turn, slower and slower, like a leaf that knows where it is going
    this.boat.position.set(BERTH.x - 1.25 + Math.sin(free * 4.2) * 13 * free, BERTH.y - 0.352 + 62 * free ** 1.35, BERTH.z + 26 * Math.sin(free * 2.6) * free + free * 9);
    this.boat.rotation.set(Math.sin(time * 0.8) * 0.05 * free, free * 2.6, Math.sin(time * 0.6 + 1) * 0.05 * free + free * k * 0.3);
    this.boat.visible = landed > 0;
    this.cargo.visible = landed < 1;
  }
}
