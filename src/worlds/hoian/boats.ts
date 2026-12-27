import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, attribute, cos, normalLocal, sin, uniformArray, vec3 } from '../../core/tsl';
import { rope } from './bridges';
import { SILKS } from './lanterns';
import { person } from './people';
import { KIND, type Paint, Shape, type V3 } from './shape';
import type { HoiAnSpace } from './space';

type Kind = 'lamp' | 'string' | 'empty' | 'sampan';
interface Boat { x: number; z: number; yaw: number; kind: Kind; moves: number }
const b = (x: number, z: number, yaw: number, kind: Kind, moves = 0): Boat => ({ x, z, yaw, kind, moves });
/** Where the boats lie. Yaw 0 points south. Those that move go to and fro a few metres, as if held against the current. */
export const BOATS: readonly Boat[] = [
  // around you as you come in
  b(12, 90.6, -1.9, 'string', 1.5), b(-7, 97, -1.7, 'lamp', 5), b(-8, 81.5, -1.95, 'lamp', 2), b(30, 98, 1.3, 'lamp', 4), b(-20, 90, 1.25, 'string', 4), b(-36, 78, -1.9, 'lamp', 4), b(-33, 90.5, -1.6, 'string', 3),
  b(48, 107, -1.8, 'lamp', 5), b(62, 118, 1.2, 'string', 3), b(80, 112, -1.7, 'lamp', 6),
  b(18, 101.5, -1.8, 'lamp', 4), b(38, 103, -1.9, 'string', 3), b(28, 89.8, -1.95, 'lamp', 2), b(44, 95.5, 1.3, 'lamp', 4), b(56, 104, -1.8, 'string', 3), b(3, 105, 1.25, 'lamp', 3), b(-46, 79, 1.2, 'lamp', 4), b(-52, 88, -1.75, 'string', 3), b(70, 102, 1.3, 'lamp', 4), b(-22, 98.5, -1.8, 'lamp', 2),
  // moored at the quay and at the bridge
  b(-44, 64.8, -2.02, 'empty'), b(-47.5, 67.6, -2.1, 'string'), b(-74, 48.6, -2.02, 'empty'), b(-77, 52.3, -1.95, 'string'), b(-70, 60, -1.8, 'lamp', 3), b(-84, 59, -2.1, 'string', 2), b(-76, 74, 1.1, 'lamp', 4), b(-90, 74, -1.7, 'lamp', 3),
  b(-126, 40, -1.85, 'string', 2), b(-140, 48, 1.3, 'lamp', 5), b(-121, 62, -1.5, 'lamp', 3), b(-158, 36, -1.8, 'lamp', 4), b(-134, 32.6, -1.85, 'empty'),
  // long ago: river boats with a roof of woven palm, and small open ones
  b(-128, 34.6, -1.85, 'sampan'), b(-86, 44.4, -2.05, 'sampan'), b(-60, 58, -2.0, 'sampan'), b(-140, 46, 1.4, 'sampan', 4), b(-74, 72, -1.8, 'sampan', 3), b(-30, 76, -1.95, 'sampan', 2), b(-106.4, 13, 0.05, 'sampan'),
];

/** A boat of planks, 6 to 7 m long, pointed and lifted at both ends. Its length runs along z. */
function hull(s: Shape, paint: Paint, inner: Paint, long: number, wide: number, era: number): void {
  const n = 12;
  const at = (k: number): { z: number; w: number; top: number; low: number } => {
    const u = (k / n) * 2 - 1;
    const full = Math.pow(1 - Math.abs(u) ** 2.4, 0.75);
    return { z: (u * long) / 2, w: (wide / 2) * full + 0.03, top: 0.36 + 0.42 * Math.abs(u) ** 2.6, low: 0.0 + 0.3 * Math.abs(u) ** 7 };
  };
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i), at(i + 1)];
    for (const k of [-1, 1]) {
      s.quad(paint, [k * p.w * 0.78, p.low, p.z], [k * q.w * 0.78, q.low, q.z], [k * q.w, q.top, q.z], [k * p.w, p.top, p.z], [[p.z, 0], [q.z, 0], [q.z, 0.4], [p.z, 0.4]], [k, 0, 0]);
      s.quad(inner, [k * p.w * 0.74, p.low + 0.1, p.z], [k * q.w * 0.74, q.low + 0.1, q.z], [k * q.w * 0.95, q.top, q.z], [k * p.w * 0.95, p.top, p.z], null, [-k, 0.2, 0]);
      s.bar({ ...inner, gloss: 0.5 }, [k * p.w, p.top, p.z], [k * q.w, q.top, q.z], 0.07, 0.05);
      // a painted band under the edge
      s.quad({ color: 0xb03a24, gloss: 0.4, era }, [k * (p.w * 0.955 + 0.01), p.top - 0.12, p.z], [k * (q.w * 0.955 + 0.01), q.top - 0.12, q.z], [k * (q.w + 0.012), q.top - 0.03, q.z], [k * (p.w + 0.012), p.top - 0.03, p.z], null, [k, 0, 0]);
    }
    s.quad(inner, [-p.w * 0.76, p.low + 0.1, p.z], [p.w * 0.76, p.low + 0.1, p.z], [q.w * 0.76, q.low + 0.1, q.z], [-q.w * 0.76, q.low + 0.1, q.z], null, [0, 1, 0]);
  }
  for (const z of [-0.3, -0.1, 0.12, 0.28]) s.box(inner, -wide * 0.43, 0.27, z * long - 0.13, wide * 0.43, 0.31, z * long + 0.13);
  // eyes, so that the boat finds its way
  for (const k of [-1, 1]) for (const [r, c, o] of [[0.12, 0xd8d0b8, 0], [0.055, 0x14100e, 0.008]] as const)
    s.add({ color: c, gloss: 0.4, era }, new THREE.CircleGeometry(r, 14).scale(1.5, 0.7, 1).rotateY((k * Math.PI) / 2), k * (wide * 0.355 + 0.035 + o), 0.46, long * 0.36, [0, -k * 0.34, 0]);
}

function silk(s: Shape, x: number, y: number, z: number, color: number, size: number, era: number, glow = 1.5): void {
  s.turned({ color, kind: KIND.silk, glow, era }, [[0.05, -0.4], [0.17, -0.34], [0.22, -0.24], [0.17, -0.12], [0.06, -0.05]], x, y, z, 12, [0, 0, 0], [size, size, size]);
  s.turned({ color: 0xffd9a0, kind: KIND.silk, glow: glow * 0.7, era }, [[0.03, -0.405], [0.055, -0.4]], x, y, z, 8, [0, 0, 0], [size, size, size]);
}

/** All boats in one mesh, each moved by its own row of numbers. */
export class Boats {
  readonly group = new THREE.Group();
  private readonly spots = uniformArray(BOATS.map((o) => new THREE.Vector4(o.x, 0, o.z, o.yaw)));
  private flow = 0;

  static async create(space: HoiAnSpace, breathe: () => Promise<void>): Promise<Boats> {
    const cells = new Map<string, { s: Shape; who: number[]; box: THREE.Box3; era: number }>();
    const random = rng(19);
    const pick = <T>(l: readonly T[]): T => l[Math.floor(random() * l.length)]!;
    for (const [i, o] of BOATS.entries()) {
      const era = o.kind === 'sampan' ? 2 : 1;
      const key = `${era} ${Math.floor(o.x / 60)}`;
      if (!cells.has(key)) cells.set(key, { s: new Shape(), who: [], box: new THREE.Box3(), era });
      const { s, who, box } = cells.get(key)!;
      box.expandByPoint(new THREE.Vector3(o.x, 1, o.z));
      s.at();
      const color = era === 2 ? 0x5a3e26 : pick([0x2f5c7c, 0x2c6b52, 0x7a5230, 0x6b4a2c, 0x3a5f8a]);
      const wood: Paint = { color, kind: KIND.timber, gloss: 0.35, era };
      const inner: Paint = { color: era === 2 ? 0x6a4c30 : 0x86623c, kind: KIND.timber, gloss: 0.3, era };
      const long = o.kind === 'sampan' ? 7.6 : 6.2;
      hull(s, wood, inner, long, o.kind === 'sampan' ? 1.8 : 1.35, era);
      if (o.kind === 'sampan') {
        // woven palm over bent bamboo
        const n = 9;
        for (let k = 0; k < n; k++) {
          const p = (j: number, z: number): V3 => [Math.cos((j / n) * Math.PI) * 0.86, 0.42 + Math.sin((j / n) * Math.PI) * 0.95, z];
          s.quad({ color: 0x7a643c, kind: KIND.cloth, era }, p(k, -1.5), p(k + 1, -1.5), p(k + 1, 1.3), p(k, 1.3));
          for (const z of [-1.5, -0.1, 1.3]) s.bar({ color: 0x4a3620, era }, p(k, z), p(k + 1, z), 0.045);
        }
        silk(s, 0, 1.28, 1.42, 0xe8a050, 0.75, 3, 1.7);
        if (o.moves) { s.at(0, 0.28, -2.6); person(s, 'rower', 400 + i, false, 3); s.at(); s.bar({ color: 0x6a4c30, era: 3 }, [0.3, 1.5, -2.2], [0.95, 0.02, -3.4], 0.05); }
      } else if (o.kind !== 'empty') {
        // the rower stands or sits at the back with a long oar, the guests sit in front
        s.at(0, 0.24, -2.1);
        person(s, 'rower', 200 + i, i % 3 === 0, 1);
        s.at();
        s.bar({ color: 0x7a5a38, kind: KIND.timber, era: 1 }, [0.28, i % 3 ? 1.4 : 0.8, -1.8], [1.35, 0.03, -2.5], 0.045);
        for (const [x, z] of [[-0.24, -0.1], [0.24, 0.75], [-0.22, 1.35]] as const) if (random() < 0.72) {
          s.at(x, 0.2, z, (random() - 0.5) * 1.2);
          person(s, 'guest', 260 + i * 4 + z * 3, true, 1);
        }
        s.at();
        const post: Paint = { color: 0x4a3424, kind: KIND.timber, era: 1 };
        if (o.kind === 'lamp') {
          s.bar(post, [0, 0.3, 2.35], [0, 1.45, 2.35], 0.035);
          s.bar(post, [0, 1.45, 2.35], [0, 1.45, 2.7], 0.03);
          silk(s, 0, 1.45, 2.66, pick([0xe8c890, 0xe0a040, 0xd87a4a]), 1.15, 1, 2);
        } else {
          for (const z of [-1.3, 2.5]) for (const x of [-0.42, 0.42]) s.bar(post, [x * (z > 2 ? 0.6 : 1), 0.35, z], [x * (z > 2 ? 0.6 : 1), 1.95, z], 0.035);
          for (const x of [-0.42, 0.42]) {
            rope(s, post, [x, 1.95, -1.3], [x * 0.6, 1.95, 2.5], 0.12, 0.012, 5);
            for (let k = 0; k < 6; k++) silk(s, x * (1 - k * 0.06), 1.9 - 0.08 * Math.sin((k / 5) * Math.PI), -1.0 + k * 0.64, SILKS[(k * 3 + i + (x > 0 ? 2 : 0)) % SILKS.length]!, 0.72, 1);
          }
        }
      }
      while (who.length < s.points) who.push(i);
      await breathe();
    }
    const all: THREE.BufferGeometry[] = [];
    for (const { s, who, box, era } of cells.values()) {
      const g = await s.geometry(breathe);
      g.setAttribute('who', new THREE.BufferAttribute(new Float32Array(who), 1));
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      g.boundingSphere.radius += 11;
      g.userData.era = era;
      all.push(g);
    }
    return new Boats(space, all);
  }

  private constructor(space: HoiAnSpace, all: THREE.BufferGeometry[]) {
    const place = (geometry: N): N => Fn(() => {
      const who = attribute('who', 'float').add(0.5).toInt();
      const at = this.spots.element(who).toVar();
      const p = vec3(geometry);
      const [c, s] = [cos(at.w), sin(at.w)];
      const roll = at.y;
      const q = vec3(p.x.sub(p.y.mul(roll)), p.y.add(p.x.mul(roll)), p.z);
      normalLocal.assign(vec3(normalLocal.x.mul(c).add(normalLocal.z.mul(s)), normalLocal.y, normalLocal.z.mul(c).sub(normalLocal.x.mul(s))));
      return vec3(q.x.mul(c).add(q.z.mul(s)).add(at.x), q.y, q.z.mul(c).sub(q.x.mul(s)).add(at.z));
    })();
    const material = space.town({ place });
    for (const g of all) {
      const mesh = new THREE.Mesh(g, material);
      mesh.frustumCulled = false;
      mesh.name = 'boats';
      this.group.add(mesh);
    }
  }
  show(which: 'now' | 'then', whole: boolean): void {
    for (const o of this.group.children) o.frustumCulled = whole;
    for (const o of this.group.children) o.visible = ((o as THREE.Mesh).geometry.userData.era === 2) === (which === 'then');
  }

  update(dt: number, still: number): void {
    this.flow += dt * (1 - still * 0.96);
    BOATS.forEach((o, i) => {
      const go = o.moves * Math.sin(this.flow * (0.42 / Math.max(o.moves, 1)) + i * 2.1);
      (this.spots.array[i] as THREE.Vector4).set(o.x + Math.sin(o.yaw) * go, 0.022 * Math.sin(this.flow * 0.9 + i * 1.7), o.z + Math.cos(o.yaw) * go, o.yaw + 0.03 * Math.sin(this.flow * 0.31 + i));
    });
  }
}
