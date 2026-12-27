import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../../core/math';
import { breathe } from '../../core/slices';
import { type N, attribute, cos, float, fract, max, mix, sin, smoothstep, step, uniform, vec2, vec3 } from '../../core/tsl';
import { CLOSED, frontAt, LANE, penFrom, PENS, penWidth } from './plan';
import type { SquareSpace } from './space';

const COATS = [0x1d1f24, 0x23262e, 0x1b2438, 0x2b3348, 0x5a5d61, 0x8b6a45, 0x454a35, 0x5a2530, 0x3b2a22, 0x7d1f22, 0x1f4a4c, 0xb8862f, 0xb9b2a4, 0x34465e, 0x15161a, 0x2a2d33];
const SKIN = [0xf0cdb4, 0xe6bc9c, 0xc68c65, 0xa87150, 0x8a583c, 0x6b432e, 0x4f3123];
const HATS = [0xc9a227, 0xb3202a, 0x2a4fa0, 0xc8ccd2, 0x7b2d8b, 0x1c1d21, 0x26303f, 0x8c2a2c, 0xb8b0a0, 0x3a2a20];

/** Rows of detailed people stand at the barriers; from here on simple ones fill the pens. */
export const FRONT_ROWS = 3.1;

/** Somebody seen from behind other people: coat, head, hat, two arms, perhaps a phone held up. About 130 triangles, or 45 for far away. */
function body(fine: boolean): THREE.BufferGeometry {
  const n = fine ? 7 : 4;
  const parts: THREE.BufferGeometry[] = [];
  /** part: 0 coat, 1 legs, 2 skin, 3 hat, 4 left arm, 5 right arm, 6 phone */
  const add = (g: THREE.BufferGeometry, part: number, x = 0, y = 0, z = 0): void => {
    const f = g.index ? g : g;
    f.translate(x, y, z);
    f.deleteAttribute('uv');
    f.setAttribute('part', new THREE.BufferAttribute(new Float32Array(f.attributes.position!.count).fill(part), 1));
    parts.push(f);
  };
  add(new THREE.CylinderGeometry(0.17, 0.15, 0.85, fine ? 6 : 3, 1, true).scale(1, 1, 0.75), 1, 0, 0.43, 0);
  add(new THREE.CylinderGeometry(0.2, 0.25, 0.62, n, 1, true).scale(1, 1, 0.72), 0, 0, 1.06, 0);
  add(new THREE.CylinderGeometry(0.075, 0.2, 0.14, n, 1, true).scale(1, 1, 0.72), 0, 0, 1.44, 0);
  add(new THREE.SphereGeometry(0.115, fine ? 7 : 4, fine ? 5 : 3).scale(0.88, 1.12, 1), 2, 0, 1.62, 0);
  add(new THREE.ConeGeometry(0.115, 0.2, n, 1, true), 3, 0, 1.79, -0.01);
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.055, 0.045, 0.58, fine ? 5 : 3, 1, true), s < 0 ? 4 : 5, s * 0.25, 1.1, 0.02);
  add(new THREE.PlaneGeometry(0.075, 0.15), 6, 0.25, 0.76, 0.03);
  const indexed = parts.map((g) => {
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position!.count }, (_, i) => i));
    return g;
  });
  return mergeGeometries(indexed);
}

/**
 * The sea of people behind the front rows: thousands of simple figures, one draw call for each pen.
 * They sway, and when the crowd cheers their arms go up, all worked out on the graphics chip.
 */
export class Throng {
  readonly group = new THREE.Group();
  private readonly cheer = uniform(0);
  private readonly from = uniform(-60);
  private readonly pens: { mesh: THREE.Mesh; fine: THREE.BufferGeometry; coarse: THREE.BufferGeometry; z0: number; z1: number; core: boolean }[] = [];

  static async create(space: SquareSpace, share: number): Promise<Throng> {
    const all = new Throng();
    await all.fill(space, share);
    return all;
  }

  private async fill(space: SquareSpace, share: number): Promise<void> {
    const shapes = [body(true), body(false)] as const;
    await breathe();
    const mats = [this.material(space, false), this.material(space, true)];
    const random = rng(2027);
    const stand = (area: { z0: number; z1: number; x0: (z: number) => number; x1: (z: number) => number }): void => {
      const spot: number[] = [];
      const dress: number[] = [];
      const c = new THREE.Color();
      const gap = 0.8 / Math.sqrt(share);
      let row = 0;
      for (let z = area.z1 - 0.5; z > area.z0 + 0.4; z -= gap, row++)
        for (let x = area.x0(z) + (row % 2) * gap * 0.5; x < area.x1(z); x += gap) {
          if (random() < 0.07) continue;
          const [px, pz] = [x + (random() - 0.5) * 0.4, z + (random() - 0.5) * 0.4];
          spot.push(px, pz, Math.atan2(-px, -212 - pz) + (random() - 0.5) * 0.9, 0.9 + random() * 0.17);
          c.setHex(COATS[Math.floor(random() * COATS.length)]!);
          dress.push(c.r, c.g, c.b, random());
        }
      const [spots, dresses] = [new THREE.InstancedBufferAttribute(new Float32Array(spot), 4), new THREE.InstancedBufferAttribute(new Float32Array(dress), 4)];
      const mid = (area.z0 + area.z1) / 2;
      const [a, b] = [area.x0(mid), area.x1(mid)];
      const people = (shape: THREE.BufferGeometry): THREE.BufferGeometry => {
        const g = new THREE.InstancedBufferGeometry();
        for (const [k, v] of Object.entries(shape.attributes)) g.setAttribute(k, v);
        g.setIndex(shape.index);
        g.setAttribute('spot', spots);
        g.setAttribute('dress', dresses);
        g.instanceCount = spot.length / 4;
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3((a + b) / 2, 1, mid), Math.hypot(b - a + 5, area.z1 - area.z0) / 2 + 2);
        return g;
      };
      const [fine, coarse] = [people(shapes[0]), people(shapes[1])];
      const core = area.z0 > -16;
      const mesh = new THREE.Mesh(coarse, mats[core ? 0 : 1]);
      this.group.add(mesh);
      this.pens.push({ mesh, fine, coarse, z0: area.z0, z1: area.z1, core });
    };
    for (const { side, from, to } of PENS) {
      const near = (z: number): number => penFrom(z) + (from > 20 ? 0.6 : FRONT_ROWS);
      const far = (z: number): number => penFrom(z) + penWidth(z) - 0.4;
      stand({ z0: to, z1: from, x0: side > 0 ? near : (z) => -far(z), x1: side > 0 ? far : (z) => -near(z) });
      await breathe();
    }
    // the closed end of the lane, right under the tower
    stand({ z0: CLOSED.to, z1: CLOSED.from - 6.5, x0: () => -LANE, x1: () => LANE });
    // 43rd Street is shut for good: people from wall to wall
    for (const side of [-1, 1]) {
      const edge = (z: number): number => frontAt(z) + 14;
      stand({ z0: -201.5, z1: -190, x0: side > 0 ? () => LANE + 0.8 : (z) => -edge(z), x1: side > 0 ? edge : () => -LANE - 0.8 });
      await breathe();
    }
    // and along the houses: whoever found no place in a pen
    for (const side of [-1, 1]) for (const [a, b] of [[-28, -73], [-88, -131], [-146, -188]] as const) {
      stand({ z1: a, z0: b, x0: (z) => side * (frontAt(z) - 1.5) - 0.7, x1: (z) => side * (frontAt(z) - 1.5) + 0.7 });
      await breathe();
    }
  }

  private material(space: SquareSpace, far: boolean): THREE.Material {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const spot = attribute('spot', 'vec4');
    const dress = attribute('dress', 'vec4');
    const part = attribute('part', 'float');
    const seed = dress.w;
    const is = (a: number, b = a): N => step(a - 0.5, part).mul(step(part, b + 0.5));
    const other = (k: number): N => fract(seed.mul(k));
    // the cheer runs through the square from where it began
    const wave = this.cheer.mul(smoothstep(0, 9, this.cheer.mul(300).sub(spot.y.sub(this.from).abs())));
    const phone = step(0.74, other(17.3));
    const move = (p: N): N => {
      const t = space.time;
      const y = p.y.mul(spot.w).toVar();
      const q = vec3(p.x, y, p.z).toVar();
      // arms: hanging, one up with a phone, or both up and waving
      const arm = is(4, 6);
      const side = step(4.5, part).mul(2).sub(1);
      const up = max(smoothstep(other(7.7), other(7.7).add(0.15), wave.mul(1.25)).mul(sin(t.mul(other(5.1).mul(3).add(5)).add(seed.mul(60))).mul(0.16).add(0.92)), phone.mul(step(4.5, part)).mul(0.8));
      const a = up.mul(2.75);
      const shoulder = float(1.38).mul(spot.w);
      const [dy, dz] = [y.sub(shoulder), p.z];
      const turned = vec3(p.x.add(side.mul(up).mul(shoulder.sub(y)).mul(0.22)), shoulder.add(dy.mul(cos(a))).sub(dz.mul(sin(a))), dy.mul(sin(a)).negate().add(dz.mul(cos(a))));
      q.assign(mix(q, turned, arm));
      // nobody without a phone shows one, and only some wear a paper hat
      q.assign(mix(q, vec3(0, shoulder, 0), is(6).mul(phone.oneMinus())));
      const tall = mix(float(0.42), float(1.35), step(0.62, other(3.1)));
      q.y.assign(mix(q.y, mix(shoulder.add(0.31), q.y, tall), is(3)));
      const sway = sin(t.mul(other(9.3).mul(0.5).add(0.7)).add(seed.mul(50))).mul(0.02);
      const jump = sin(t.mul(other(4.3).mul(2).add(6)).add(seed.mul(40))).max(0).mul(wave).mul(0.13).mul(step(0.45, other(11.9)));
      const [c, s] = [cos(spot.z), sin(spot.z)];
      const x = q.x.add(sway.mul(y));
      return vec3(spot.x.add(x.mul(c)).add(q.z.mul(s)), q.y.add(jump), spot.y.sub(x.mul(s)).add(q.z.mul(c)));
    };
    const pick = (list: readonly number[], at: N): N => list.reduce<N>((sum, hex, i) => {
      const c = new THREE.Color(hex);
      return sum.add(vec3(c.r, c.g, c.b).mul(step(i, at.mul(list.length)).mul(step(at.mul(list.length), i + 0.99999))));
    }, vec3(0));
    const albedo = dress.rgb.mul(is(0).add(is(4, 5))).add(vec3(0.025, 0.028, 0.036).mul(is(1))).add(pick(SKIN, other(13.7)).mul(is(2))).add(pick(HATS, other(23.9)).mul(is(3)));
    // lower down it is dark between the bodies
    const crowded = smoothstep(0.5, 1.5, space.flat.y).mul(0.85).add(0.15);
    space.finish(m, { albedo, rough: float(0.8), ao: crowded, far, move, home: vec2(spot.x, spot.y).length(), extra: vec3(0.5, 0.68, 1).mul(is(6)).mul(1.6) });
    return m;
  }

  /** @param eye z of the visitor, @param presence see World */
  update(eye: number, presence: number, cheer: number): void {
    this.cheer.value = cheer;
    for (const p of this.pens) {
      p.mesh.visible = presence >= 1 ? p.z0 < eye + 4 : p.core || presence > 0.35;
      p.mesh.geometry = presence >= 1 && p.z1 > eye - 12 ? p.fine : p.coarse;
    }
  }
  /** both shapes, also the one that is not in use */
  dispose(): void {
    for (const p of this.pens) {
      p.fine.dispose();
      p.coarse.dispose();
    }
  }
  cheerFrom(z: number): void {
    this.from.value = z;
  }
}
