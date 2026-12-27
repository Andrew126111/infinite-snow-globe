import * as THREE from 'three/webgpu';
import { type N, Fn, cos, cross, float, fract, hash, instanceIndex, length, mix, normalize, positionGeometry, sin, smoothstep, step, uniform, uv, varying, varyingProperty, vec2, vec3, vec4 } from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import type { HoiAnSpace } from './space';

/** What drifts in this globe instead of snow: thin leaves of bougainvillea, and sparks from the candles. */
export class Drift {
  readonly group = new THREE.Group();
  private readonly offset = new THREE.Vector3();
  private readonly drift = uniform(new THREE.Vector3());
  private readonly centre = uniform(new THREE.Vector3());
  /** 0 while the picture turns over: nothing near may give the turn away */
  private readonly there = uniform(1);

  constructor(private readonly space: HoiAnSpace, petals: number, sparks: number) {
    this.group.add(this.petals(petals), this.sparks(sparks));
  }
  private wrapped(k: number, box: N, speed: N): { p: N; random: N } {
    const i = instanceIndex;
    const seed = vec3(hash(i.add(3 + k)), hash(i.add(40009 + k)), hash(i.add(80021 + k)));
    const raw = seed.mul(box).add(this.drift.mul(speed));
    return { p: fract(raw.sub(this.centre).div(box).add(0.5)).sub(0.5).mul(box).add(this.centre), random: hash(i.add(120011 + k)) };
  }
  private petals(count: number): THREE.Mesh {
    const g = new THREE.PlaneGeometry(1, 1, 2, 2);
    const P = g.attributes.position!;
    for (let i = 0; i < P.count; i++) P.setZ(i, (P.getX(i) ** 2 + P.getY(i) ** 2) * 0.55);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true });
    const t = this.space.time;
    const look = varyingProperty('vec3', 'vLeaf');
    const at = varyingProperty('vec3', 'vLeafAt');
    m.positionNode = Fn(() => {
      const { p, random } = this.wrapped(0, vec3(24, 10, 24), hash(instanceIndex.add(7)).mul(0.5).add(0.75));
      const a = t.mul(random.mul(1.4).add(0.6)).add(random.mul(60)).toVar();
      const u = normalize(vec3(cos(a), sin(a.mul(0.7)).mul(0.7), sin(a))).toVar();
      const w = normalize(cross(u, vec3(sin(a.mul(0.6)), 0.6, cos(a.mul(0.8))))).toVar();
      const n = cross(u, w);
      const q = positionGeometry.mul(random.mul(0.02).add(0.026));
      const o = p.add(vec3(sin(a.mul(0.5)), sin(a.mul(0.9)).mul(0.3), cos(a.mul(0.4))).mul(0.24)).toVar();
      look.assign(vec3(random, length(o.sub(this.centre)), n.y));
      at.assign(o);
      return o.add(u.mul(q.x)).add(w.mul(q.y)).add(n.mul(q.z));
    })();
    m.colorNode = Fn(() => {
      const c = uv().sub(0.5).mul(2);
      const shape = smoothstep(1, 0.86, length(vec2(c.x.mul(1.35).mul(c.y.mul(0.28).add(1)), c.y)));
      const leaf = mix(vec3(0.62, 0.07, 0.26), vec3(0.75, 0.2, 0.42), look.x).mul(c.x.abs().mul(0.5).add(0.65));
      const light = this.space.lamps(vec3(at.x, 2, at.z)).mul(1.9).add(vec3(0.05, 0.055, 0.075));
      return vec4(leaf.mul(light).mul(look.z.abs().mul(0.5).add(0.65)), shape.mul(smoothstep(1.1, 2.2, look.y)).mul(smoothstep(12, 8, look.y)).mul(this.there).mul(step(0, at.y)));
    })();
    return this.finish(new THREE.Mesh(g, m), count, 'petals');
  }
  private sparks(count: number): THREE.Mesh {
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    m.fog = false;
    const { p, random } = this.wrapped(900, vec3(18, 7, 18), vec3(0.4, hash(instanceIndex.add(17)).mul(-0.5).sub(0.4), 0.4));
    const at = varying(p);
    const own = varying(random);
    const t = this.space.time;
    m.positionNode = p.add(vec3(sin(t.mul(0.8).add(random.mul(50))), 0, cos(t.mul(0.7).add(random.mul(80)))).mul(0.2));
    m.scaleNode = vec2(random.mul(0.006).add(0.006));
    m.colorNode = Fn(() => {
      const away = length(at.sub(this.centre));
      const glow = sin(t.mul(2.4).add(own.mul(900))).mul(0.35).mul(this.space.calm.oneMinus()).add(0.65);
      const low = smoothstep(4.5, 0.6, at.y).mul(step(0, at.y));
      return vec4(vec3(1.1, 0.42, 0.1).mul(glow).mul(low).mul(smoothstep(1, 0.1, length(uv().sub(0.5)).mul(2))).mul(smoothstep(9, 5, away)).mul(smoothstep(0.6, 1.4, away)).mul(this.there), float(1));
    })();
    return this.finish(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m), count, 'sparks');
  }
  private finish(mesh: THREE.Mesh, count: number, name: string): THREE.Mesh {
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    mesh.name = name;
    return mesh;
  }
  update(dt: number, camera: THREE.Vector3, storm: number, there: number): void {
    const wind = 0.3 + storm * 3.4;
    this.offset.add(new THREE.Vector3(-0.4 * wind, -0.26 - storm * 0.2, 0.22 * wind).multiplyScalar(dt));
    this.drift.value.copy(this.offset);
    this.centre.value.copy(camera);
    this.there.value = there;
    this.group.visible = there > 0.01;
  }
}
