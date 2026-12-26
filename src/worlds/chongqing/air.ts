import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, attribute, cameraPosition, cos, cross, exp, float, floor, fract, hash, instanceIndex, length, mix, normalize, positionGeometry, sin, smoothstep, step, uniform, uv, varying, varyingProperty, vec2, vec3, vec4 } from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import type { RiverSpace } from './space';

/**
 * What drifts inside this globe instead of snow: petals cut from thin paper, a few sparks from the
 * charcoal of the stalls, and beads of mist too fine to fall.
 */
export class Drift {
  readonly group = new THREE.Group();
  private readonly offset = new THREE.Vector3();
  private readonly drift = uniform(new THREE.Vector3());
  private readonly centre = uniform(new THREE.Vector3());

  constructor(private readonly space: RiverSpace, petals: number, beads: number) {
    this.group.add(this.petals(petals), this.beads(beads));
  }

  private wrapped(k: number, box: N, speed: N): { p: N; random: N } {
    const i = instanceIndex;
    const seed = vec3(hash(i.add(3 + k)), hash(i.add(40009 + k)), hash(i.add(80021 + k)));
    const random = hash(i.add(120011 + k));
    const raw = seed.mul(box).add(this.drift.mul(speed));
    return { p: fract(raw.sub(this.centre).div(box).add(0.5)).sub(0.5).mul(box).add(this.centre), random };
  }

  private petals(count: number): THREE.Mesh {
    const g = new THREE.PlaneGeometry(1, 1, 2, 2);
    const P = g.attributes.position!;
    for (let i = 0; i < P.count; i++) P.setZ(i, (P.getX(i) ** 2 + P.getY(i) ** 2) * 0.5); // cupped
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true });
    const t = this.space.time;
    const look = varyingProperty('vec3', 'vPetal');
    const at = varyingProperty('vec3', 'vPetalAt');
    m.positionNode = Fn(() => {
      const { p, random } = this.wrapped(0, vec3(26, 13, 26), hash(instanceIndex.add(7)).mul(0.5).add(0.75));
      const a = t.mul(random.mul(1.6).add(0.7)).add(random.mul(60)).toVar();
      // it turns over and over while it sways down
      const u = normalize(vec3(cos(a), sin(a.mul(0.7)).mul(0.7), sin(a))).toVar();
      const w = normalize(cross(u, vec3(sin(a.mul(0.6)), 0.6, cos(a.mul(0.8))))).toVar();
      const n = cross(u, w);
      const size = random.mul(0.022).add(0.02);
      const q = positionGeometry.mul(size);
      const o = p.add(vec3(sin(a.mul(0.5)), sin(a.mul(0.9)).mul(0.3), cos(a.mul(0.4))).mul(0.22)).toVar();
      look.assign(vec3(random, length(o.sub(this.centre)), n.y));
      at.assign(o);
      return o.add(u.mul(q.x)).add(w.mul(q.y)).add(n.mul(q.z));
    })();
    m.colorNode = Fn(() => {
      const c = uv().sub(0.5).mul(2);
      // a petal with a notch, cut a little unevenly
      const shape = smoothstep(1, 0.86, length(vec2(c.x.mul(1.25), c.y.mul(0.95).add(c.x.abs().mul(0.35)))));
      const paper = mix(vec3(0.95, 0.74, 0.62), vec3(0.85, 0.2, 0.16), step(0.72, look.x));
      const light = this.space.gold.mul(this.space.hillside(at, vec3(0, 0.2, -0.8)).mul(1.5).add(0.08)).add(vec3(0.05, 0.06, 0.07)).add(this.space.throughWater(at, vec3(0, 1, 0)));
      return vec4(paper.mul(light).mul(look.z.abs().mul(0.5).add(0.65)), shape.mul(smoothstep(0.9, 1.8, look.y)).mul(smoothstep(13, 9, look.y)));
    })();
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    mesh.name = 'petals';
    return mesh;
  }

  private beads(count: number): THREE.Mesh {
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    const { p, random } = this.wrapped(900, vec3(18, 9, 18), hash(instanceIndex.add(17)).mul(0.6).add(0.3));
    const at = varying(p);
    const own = varying(random);
    const t = this.space.time;
    const ember = step(0.93, random);
    m.positionNode = p.add(vec3(sin(t.mul(0.8).add(random.mul(50))), 0, cos(t.mul(0.7).add(random.mul(80)))).mul(0.15));
    m.scaleNode = vec2(mix(random.mul(0.007).add(0.004), float(0.009), ember));
    m.colorNode = Fn(() => {
      const away = length(at.sub(this.centre));
      const e = step(0.93, own);
      const calm = sin(t.mul(3).add(own.mul(900))).mul(0.3).add(0.7);
      const light = this.space.gold.mul(this.space.hillside(at, vec3(0, 0.2, -0.8))).mul(0.4).add(vec3(0.045, 0.055, 0.065));
      const a = smoothstep(1, 0.1, length(uv().sub(0.5)).mul(2)).mul(smoothstep(9, 5, away)).mul(smoothstep(0.4, 1.2, away));
      return vec4(mix(light, vec3(0.8, 0.24, 0.05).mul(calm), e).mul(a), 1);
    })();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    mesh.name = 'mist beads';
    return mesh;
  }

  update(dt: number, camera: THREE.Vector3, storm: number): void {
    const wind = 0.35 + storm * 4;
    this.offset.add(new THREE.Vector3(-0.42 * wind, -0.3 - storm * 0.2, -0.3 * wind).multiplyScalar(dt));
    this.drift.value.copy(this.offset);
    this.centre.value.copy(camera);
  }
}

/** Banks of mist that slide along the river and catch the light of the houses. */
export function mistBanks(space: RiverSpace, low: boolean): THREE.Mesh {
  const random = rng(5);
  const at: number[] = [];
  const n = low ? 14 : 30;
  for (let i = 0; i < n; i++) {
    const near = i < n * 0.3;
    at.push((random() - 0.5) * (near ? 340 : 700), near ? -4 + random() * 9 : -3 + random() * 26, near ? 48 + random() * 70 : 130 + random() * 440, near ? 40 + random() * 25 : 80 + random() * 80);
  }
  for (let i = 0; i < (low ? 4 : 9); i++) at.push((random() - 0.5) * 420, 58 + random() * 50, -75 - random() * 130, 90 + random() * 60);
  const g = new THREE.PlaneGeometry(1, 0.34);
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  const a = attribute('at', 'vec4');
  const slide = float(floor(a.w)).mul(0.013).add(0.6).mul(space.time);
  const p = vec3(fract(a.x.add(slide).div(760).add(0.5)).sub(0.5).mul(760), a.y, a.z);
  m.positionNode = p;
  m.scaleNode = vec2(a.w.mul(space.grown(p)));
  const v = varying(vec4(p, length(p.sub(cameraPosition)).div(a.w)));
  m.colorNode = Fn(() => {
    const c = uv().sub(0.5).mul(2);
    const cloud = noise(uv().mul(vec2(0.62, 0.21)).add(v.x.div(1900)).add(v.z.div(700)).add(space.time.mul(0.0016))).r;
    const alpha = smoothstep(1, 0.15, length(c)).mul(smoothstep(0.36, 0.74, cloud)).mul(smoothstep(0.3, 0.9, v.w));
    const warm = space.gold.mul(exp(v.z.abs().div(-90))).mul(smoothstep(230, 60, v.x.abs())).mul(0.085);
    return vec4(vec3(0.036, 0.045, 0.056).add(warm).mul(1.25), alpha.mul(0.34).mul(space.presence));
  })();
  m.fog = false;
  const mesh = new THREE.Mesh(g, m);
  (mesh as unknown as { count: number }).count = at.length / 4;
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.name = 'mist';
  return mesh;
}
