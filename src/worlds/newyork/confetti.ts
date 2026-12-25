import * as THREE from 'three/webgpu';
import {
  type N, Fn, abs, cameraPosition, clamp, cos, dot, float, fract, hash, instanceIndex, length, mix, normalize, positionLocal, sin, smoothstep, step, uniform, uv, varyingProperty, vec3, vec4,
} from '../../core/tsl';
import { rotateAround } from '../../globe/glass';
import type { StreetSpace } from '../street/space';

/**
 * Paper in the air.
 *
 * Like the snow, every piece is a formula of one clock and lives in a box that travels with you.
 * Stop the clock and each scrap hangs exactly where it was, while you can still walk between them.
 */
export class Confetti {
  readonly mesh: THREE.Mesh;
  private readonly clock = uniform(0);
  private readonly centre = uniform(new THREE.Vector3());
  /** 0 = clean air, 1 = you can hardly see the houses */
  private readonly amount = uniform(0);

  constructor(count: number, space: StreetSpace, light: (p: N) => N) {
    const box = vec3(17.4, 24, 44); // as wide as the street
    const i = instanceIndex;
    const r = [3, 40009, 80021, 120011, 160033, 200003].map((k) => hash(i.add(k))) as [N, N, N, N, N, N];
    const t = this.clock;
    const fall = r[3].mul(0.5).add(0.75);
    // light paper swings from side to side as it sinks
    const swing = vec3(sin(t.mul(r[3].add(1.1)).add(r[4].mul(40))), sin(t.mul(2.3).add(r[5].mul(50))).mul(0.25), cos(t.mul(r[4].add(0.8)).add(r[3].mul(40)))).mul(0.42);
    const raw = vec3(r[0], r[1], r[2]).mul(box).add(vec3(t.mul(0.12), t.mul(fall).negate(), t.mul(0.3))).add(swing);
    const rel = fract(raw.sub(this.centre).div(box).add(0.5)).sub(0.5).toVar();
    const place = rel.mul(box).add(this.centre).toVar();
    const facing = varyingProperty('vec3', 'vPaper');
    const at = varyingProperty('vec3', 'vPaperAt');
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true });
    const ribbon = step(0.93, r[5]); // a few long streamers among the scraps
    m.positionNode = Fn(() => {
      const axis = normalize(vec3(r[2], r[4], r[5]).sub(0.5).add(0.001));
      const angle = t.mul(r[4].mul(5).add(1.5)).add(r[0].mul(6.28)).add(r[1].mul(40));
      const size = r[3].mul(r[3]).mul(0.05).add(0.026);
      const flat = positionLocal.mul(vec3(mix(float(1.5), float(0.7), ribbon), mix(float(1), float(16), ribbon), 1)).mul(size);
      const curled = flat.add(vec3(0, 0, sin(flat.y.mul(17)).mul(0.05).mul(ribbon)));
      facing.assign(rotateAround(vec3(0, 0, 1), axis, angle));
      at.assign(place);
      // thinned out by hiding whole pieces; edges of the box fade so nothing pops
      const kept = step(hash(i.add(240007)), this.amount).mul(step(0.12, place.y));
      const edge = smoothstep(0.5, 0.42, abs(rel.z)).mul(smoothstep(0.5, 0.45, abs(rel.y)));
      return space.bendPoint(place.add(rotateAround(curled, axis, angle).mul(kept).mul(edge)));
    })();
    m.colorNode = Fn(() => {
      const pick = r[4];
      const paper = mix(mix(vec3(0.82, 0.78, 0.7), vec3(0.72, 0.5, 0.17), step(0.45, pick)), mix(vec3(0.5, 0.06, 0.05), vec3(0.1, 0.17, 0.36), step(0.88, pick)), step(0.74, pick)).toVar();
      const view = normalize(cameraPosition.sub(at));
      const n = normalize(facing);
      const gold = step(0.45, pick).mul(step(pick, 0.74));
      const flash = smoothstep(0.93, 1, abs(dot(n, normalize(view.add(vec3(0, 0.7, -0.7)))))).mul(gold);
      const l = light(at).mul(1.7).add(space.flash.mul(0.6)).toVar();
      const soft = clamp(abs(n.y).mul(0.4).add(0.75), 0, 1);
      const near = smoothstep(0.35, 1.1, length(at.sub(cameraPosition)));
      const fibre = uv().x.mul(0.1).add(0.95);
      return vec4(paper.mul(l).mul(soft).mul(fibre).add(vec3(1, 0.8, 0.5).mul(l).mul(flash).mul(1.5)), near);
    })();
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 6), m);
    (this.mesh as unknown as { count: number }).count = count;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }

  update(dt: number, amount: number, eye: THREE.Vector3): void {
    this.clock.value += dt;
    this.amount.value = amount;
    this.centre.value.set(0, eye.y + 3, eye.z - 15);
    this.mesh.visible = amount > 0.001;
  }
}
