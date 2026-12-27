import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, attribute, cos, float, floor, hash, max, mix, normalLocal, positionGeometry, positionWorld, normalWorld, sin, smoothstep, step, uniform, varyingProperty, vec3, vec4 } from '../../core/tsl';
import { Mass, type V3 } from '../chongqing/mass';
import { awayFromWay, bend, groundAt } from './plan';
import type { RioSpace } from './space';

/**
 * The thousands further away. Each is a very simple figure that jumps, sways and lifts its arms in the
 * shader, so all of them together are two draw calls: fuller figures round the way, plainer ones beyond. The people near the way are the real Crowd.
 */
export class Throng {
  readonly mesh = new THREE.Group();
  /** 0..1 arms in the air */
  readonly cheer = uniform(0);
  /** how high somebody without delay jumps now, and a little earlier */
  readonly jump = uniform(0);
  readonly jumpLate = uniform(0);
  /** strips of the beach, so that what lies behind you is not drawn */
  readonly parts: { mesh: THREE.Mesh; all: number; middle: THREE.Vector3; size: number }[] = [];

  async build(space: RioSpace, close: number, beyond: number, breathe: () => Promise<void>): Promise<this> {
    this.mesh.name = 'throng';
    this.add(space, close, true);
    await breathe();
    this.add(space, beyond, false);
    return this;
  }
  private add(space: RioSpace, count: number, full: boolean): void {
    const m = new Mass();
    // tag.x: 0 skin, 1 shirt or dress, 2 trousers or legs, 3 hair; tag.y = 1 for the left arm, 2 for the right
    const loft = (part: number, arm: number, rings: readonly (readonly [number, number, number, number])[], n: number): void => {
      for (let i = 0; i < rings.length - 1; i++) {
        const [y0, r0, d0, c0] = rings[i]!, [y1, r1, d1, c1] = rings[i + 1]!;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * 6.2832 + 0.4, b = ((k + 1) / n) * 6.2832 + 0.4;
          const p = (t: number, r: number, d: number, c: number, y: number): V3 => [c + Math.cos(t) * r, y, Math.sin(t) * d];
          m.quad(p(a, r0, d0, c0, y0), p(b, r0, d0, c0, y0), p(b, r1, d1, c1, y1), p(a, r1, d1, c1, y1), [[0, 0], [0, 0], [0, 0], [0, 0]], [part, arm, 0, 0], [Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2)]);
        }
      }
    };
    if (full) {
      for (const s of [-1, 1]) loft(2, 0, [[0, 0.05, 0.08, s * 0.1], [0.5, 0.06, 0.06, s * 0.09], [0.92, 0.09, 0.1, s * 0.08]], 4);
      loft(1, 0, [[0.78, 0.2, 0.15, 0], [1.1, 0.15, 0.11, 0], [1.38, 0.2, 0.12, 0], [1.5, 0.05, 0.05, 0]], 6);
      for (const s of [-1, 1]) loft(0, s > 0 ? 1 : 2, [[0.78, 0.03, 0.035, s * 0.24], [1.12, 0.04, 0.045, s * 0.23], [1.42, 0.05, 0.05, s * 0.18]], 4);
      loft(0, 0, [[1.48, 0.045, 0.05, 0], [1.6, 0.075, 0.09, 0], [1.68, 0.07, 0.085, 0]], 5);
      loft(3, 0, [[1.63, 0.082, 0.1, 0], [1.75, 0.06, 0.075, 0], [1.78, 0.01, 0.01, 0]], 5);
    } else {
      loft(2, 0, [[0, 0.14, 0.09, 0], [0.92, 0.16, 0.11, 0]], 3);
      loft(1, 0, [[0.78, 0.2, 0.15, 0], [1.4, 0.19, 0.12, 0], [1.5, 0.04, 0.04, 0]], 4);
      for (const s of [-1, 1]) loft(0, s > 0 ? 1 : 2, [[0.78, 0.035, 0.04, s * 0.24], [1.42, 0.05, 0.05, s * 0.18]], 3);
      loft(0, 0, [[1.48, 0.06, 0.07, 0], [1.66, 0.08, 0.1, 0]], 3);
      loft(3, 0, [[1.63, 0.09, 0.11, 0], [1.79, 0.03, 0.04, 0]], 4);
    }

    const random = rng(full ? 2027 : 61);
    const place = new Float32Array(count * 4);
    let n = 0;
    for (let tries = 0; n < count && tries < count * 12; tries++) {
      const x = full ? -75 + random() * 185 : random() < 0.6 ? -190 + random() * 440 : -420 + random() * 960;
      const u = random();
      // thickest at the water, then the open sand, some on the promenade and the avenue
      const q = u < 0.42 ? 46 + random() * 30 : u < 0.88 ? 10 + random() * 40 : -30 + random() * 36;
      const z = q + bend(x), d = awayFromWay(x, z);
      if (d < 11 || (full ? random() > Math.exp((14 - d) / 24) : Math.hypot(Math.max(0, -34 - x, x - 66), Math.max(0, 14 - z)) < 24) || (x > 20 && x < 100 && q < 12 && q > -9)) continue;
      const g = groundAt(x, z);
      place.set([x, g, z, (random() - 0.5) * 1.7 + (random() < 0.1 ? 3 : 0)], n++ * 4);
    }
    const body = m.geometry();
    const at = attribute('place', 'vec4'), tag = attribute('tag', 'vec4');
    const mat = new THREE.MeshBasicNodeMaterial();
    const paint = varyingProperty('vec3', 'vThrong');
    mat.positionNode = Fn(() => {
      const own = (k: number): N => hash(floor(at.x.mul(91)).add(floor(at.z.mul(57)).mul(3)).add(200000 + k));
      const r = own(1).toVar();
      const p = positionGeometry.toVar();
      const t = space.time;
      const arm = step(0.5, tag.y);
      const side = tag.y.mul(2).sub(3).negate();
      // arms: some up all the time, more of them the louder the crowd
      const eager = smoothstep(own(2), own(2).add(0.2), this.cheer.mul(1.25).add(0.08));
      const down = max(float(1.42).sub(p.y), 0);
      const lift = arm.mul(eager).toVar();
      const beat = sin(t.mul(own(3).mul(2).add(3.4)).add(r.mul(40)));
      p.assign(mix(p, vec3(side.mul(0.19).add(side.mul(down).mul(0.28)), float(1.42).add(down.mul(0.92)).add(beat.mul(0.04)), p.z.add(down.mul(0.1))), lift));
      // a dress or a loose shirt is wider at the hem
      const dress = step(0.68, own(4));
      const low = step(tag.x.sub(1).abs(), 0.5).mul(smoothstep(1.1, 0.78, p.y));
      p.y.subAssign(low.mul(dress).mul(0.36));
      p.x.mulAssign(low.mul(dress).mul(0.35).add(1));
      p.z.mulAssign(low.mul(dress).mul(0.4).add(1));
      p.x.addAssign(sin(t.mul(own(5).add(1.1)).add(r.mul(60))).mul(0.05).mul(p.y));
      const size = own(6).mul(0.2).add(0.88);
      const hop = mix(this.jump, this.jumpLate, own(7)).add(this.cheer.mul(beat.max(0)).mul(0.07));
      const a = at.w.add(sin(t.mul(0.3).add(r.mul(30))).mul(0.3));
      const c = cos(a), s = sin(a);
      const nn = normalLocal.toVar();
      normalLocal.assign(vec3(nn.x.mul(c).add(nn.z.mul(s)), nn.y, nn.z.mul(c).sub(nn.x.mul(s))));
      const skin = mix(vec3(0.72, 0.5, 0.36), vec3(0.11, 0.058, 0.036), own(8).pow(0.8));
      const accent = mix(mix(vec3(0.85, 0.6, 0.12), vec3(0.75, 0.13, 0.1), step(0.45, own(10))), vec3(0.82, 0.42, 0.5), step(0.72, own(10)));
      const cloth = mix(vec3(0.84, 0.83, 0.79).mul(own(11).mul(0.22).add(0.8)), accent, step(0.88, own(9)));
      const legs = mix(mix(skin, vec3(0.78, 0.77, 0.73), step(0.45, own(12))), skin, dress);
      const which = (k: number): N => step(tag.x.sub(k).abs(), 0.5);
      paint.assign(skin.mul(which(0)).add(cloth.mul(which(1))).add(legs.mul(which(2))).add(vec3(0.025, 0.018, 0.014).mul(which(3))).mul(smoothstep(-0.2, 1.1, p.y).mul(0.55).add(0.45)));
      const up = space.grown(vec3(at.x, 0, at.z));
      const q = p.mul(size);
      return vec3(q.x.mul(c).add(q.z.mul(s)), q.y.add(hop), q.z.mul(c).sub(q.x.mul(s))).mul(up).add(at.xyz);
    })();
    mat.colorNode = vec4(paint.mul(space.light(positionWorld, normalWorld).add(vec3(0.12, 0.13, 0.145))), 1);
    const wide = full ? 34 : 60;
    const strips = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const k = Math.floor(place[i * 4]! / wide);
      strips.set(k, [...(strips.get(k) ?? []), i]);
    }
    for (const [k, who] of strips) {
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(body.attributes)) g.setAttribute(name, a);
      g.setIndex(body.index);
      g.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(who.flatMap((i) => [...place.subarray(i * 4, i * 4 + 4)])), 4));
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false; // placed in the shader
      this.mesh.add(mesh);
      const x = (k + 0.5) * wide;
      this.parts.push({ mesh, all: who.length, middle: new THREE.Vector3(x, 3, 22 + bend(x)), size: Math.hypot(wide / 2, 56) });
    }
  }
  /** Draws only a share of them: a globe on a table needs fewer. */
  show(share: number): void {
    for (const p of this.parts) (p.mesh as unknown as { count: number }).count = Math.round(p.all * share);
  }
}
