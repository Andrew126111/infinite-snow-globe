import * as THREE from 'three/webgpu';
import { type N, Fn, cos, cross, fract, hash, instanceIndex, length, mix, normalize, positionGeometry, sin, smoothstep, step, uniform, uv, varying, varyingProperty, vec2, vec3, vec4 } from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import type { RioSpace } from './space';

/** What drifts in this globe instead of snow: white petals, and spray from the surf too fine to fall. */
export class Drift {
  readonly group = new THREE.Group();
  /** 0..1: petals rain down after the seventh wave */
  readonly rain = uniform(0);
  private readonly offset = new THREE.Vector3();
  private readonly drift = uniform(new THREE.Vector3());
  private readonly centre = uniform(new THREE.Vector3());

  constructor(private readonly space: RioSpace, petals: number, spray: number) {
    this.group.add(this.petals(petals), this.spray(spray));
  }

  private wrapped(k: number, box: N, speed: N): { p: N; random: N } {
    const i = instanceIndex;
    const seed = vec3(hash(i.add(3 + k)), hash(i.add(40009 + k)), hash(i.add(80021 + k)));
    const raw = seed.mul(box).add(this.drift.mul(speed));
    return { p: fract(raw.sub(this.centre).div(box).add(0.5)).sub(0.5).mul(box).add(this.centre), random: hash(i.add(120011 + k)) };
  }
  private light(at: N): N {
    return this.space.floods(at, vec3(0, 0.6, -0.8)).mul(0.9).add(this.space.bursts(at, null).mul(0.8)).add(this.space.throughWater(at, vec3(0, 1, 0)).mul(0.6)).add(vec3(0.1, 0.11, 0.13));
  }

  private petals(count: number): THREE.Mesh {
    const g = new THREE.PlaneGeometry(1, 1, 2, 2);
    const P = g.attributes.position!;
    for (let i = 0; i < P.count; i++) P.setZ(i, (P.getX(i) ** 2 + P.getY(i) ** 2) * 0.6);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true });
    const look = varyingProperty('vec3', 'vRioPetal'), at = varyingProperty('vec3', 'vRioPetalAt');
    const t = this.space.time;
    m.positionNode = Fn(() => {
      const { p, random } = this.wrapped(0, vec3(24, 12, 24), hash(instanceIndex.add(7)).mul(0.5).add(0.75));
      const a = t.mul(random.mul(1.5).add(0.6)).add(random.mul(60)).toVar();
      const u = normalize(vec3(cos(a), sin(a.mul(0.7)).mul(0.7), sin(a))).toVar();
      const w = normalize(cross(u, vec3(sin(a.mul(0.6)), 0.6, cos(a.mul(0.8))))).toVar();
      const n = cross(u, w);
      const here = step(hash(instanceIndex.add(5000)), this.rain.mul(0.87).add(0.13));
      const q = positionGeometry.mul(random.mul(0.028).add(0.03)).mul(here);
      const o = p.add(vec3(sin(a.mul(0.5)), sin(a.mul(0.9)).mul(0.3), cos(a.mul(0.4))).mul(0.24)).toVar();
      look.assign(vec3(random, length(o.sub(this.centre)), n.y));
      at.assign(o);
      return o.add(u.mul(q.x)).add(w.mul(q.y)).add(n.mul(q.z));
    })();
    m.colorNode = Fn(() => {
      const c = uv().sub(0.5).mul(2);
      const shape = smoothstep(1, 0.86, length(vec2(c.x.mul(1.3), c.y.mul(0.95).add(c.x.abs().mul(0.3)))));
      const petal = mix(vec3(0.95, 0.94, 0.9), vec3(0.95, 0.78, 0.78), step(0.86, look.x));
      return vec4(petal.mul(this.light(at)).mul(look.z.abs().mul(0.4).add(0.7)), shape.mul(smoothstep(0.9, 1.8, look.y)).mul(smoothstep(12, 8.5, look.y)));
    })();
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    mesh.name = 'petals';
    return mesh;
  }

  private spray(count: number): THREE.Mesh {
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    const { p, random } = this.wrapped(900, vec3(20, 8, 20), hash(instanceIndex.add(17)).mul(0.6).add(0.3));
    const at = varying(p);
    m.positionNode = p.add(vec3(sin(this.space.time.mul(0.8).add(random.mul(50))), 0, 0).mul(0.15));
    m.scaleNode = vec2(random.mul(0.008).add(0.004));
    m.colorNode = Fn(() => {
      const away = length(at.sub(this.centre));
      const sea = smoothstep(24, 58, at.z.sub(this.space.bend(at.x)));
      const a = smoothstep(1, 0.1, length(uv().sub(0.5)).mul(2)).mul(smoothstep(10, 5, away)).mul(smoothstep(0.4, 1.2, away)).mul(sea);
      return vec4(this.light(at).mul(0.42).mul(a), 1);
    })();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    mesh.name = 'spray';
    return mesh;
  }

  update(dt: number, camera: THREE.Vector3, storm: number): void {
    const wind = 0.4 + storm * 4;
    this.offset.add(new THREE.Vector3(-0.3 * wind, -0.42 - storm * 0.2, -0.45 * wind).multiplyScalar(dt));
    this.drift.value.copy(this.offset);
    this.centre.value.copy(camera);
  }
}
