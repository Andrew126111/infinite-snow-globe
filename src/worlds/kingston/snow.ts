import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import {
  type N, Fn, attribute, cameraPosition, float, fract, hash, instanceIndex, length, max, positionLocal, pow, sin, smoothstep, step, uniform, uv, varyingProperty, vec2, vec3, vec4,
} from '../../core/tsl';
import { noise } from '../../materials/noise';
import type { Person } from '../crowd/cast';
import type { CampusSpace } from './space';

const light = (space: CampusSpace, p: N): N => space.air(p).mul(0.8).add(space.fogColor.mul(2.4));

/**
 * Falling snow round the camera.
 *
 * Flakes live in a box that travels with you: a flake that leaves on one side comes back on the
 * other. They only move when the world's clock does, so when time stops they hang where they are,
 * and as you walk on you pass between them.
 */
export class Flakes {
  readonly mesh: THREE.Sprite;
  private readonly drift = uniform(new THREE.Vector3());
  private readonly centre = uniform(new THREE.Vector3());
  private readonly offset = new THREE.Vector3();

  constructor(private readonly most: number, space: CampusSpace) {
    const box = vec3(38, 22, 38);
    const i = instanceIndex;
    const seed = vec3(hash(i.add(3)), hash(i.add(40009)), hash(i.add(80021))).toVar();
    const random = hash(i.add(120011));
    const t = space.time;
    const curl = vec3(sin(t.mul(random.mul(0.9).add(0.5)).add(seed.y.mul(50))), sin(t.mul(0.7).add(seed.z.mul(40))).mul(0.4), sin(t.mul(random.mul(0.7).add(0.6)).add(seed.x.mul(60)))).mul(float(0.16).add(space.storm.mul(0.34)));
    const raw = seed.mul(box).add(this.drift.mul(random.mul(0.5).add(0.75))).add(curl);
    const p = fract(raw.sub(this.centre).div(box).add(0.5)).sub(0.5).mul(box).add(this.centre).toVar();
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    m.positionNode = p;
    m.scaleNode = vec2(random.mul(random).mul(0.034).add(0.014).mul(smoothstep(0.3, 1.4, space.storm).mul(0.7).add(1)));
    m.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      const away = length(p.sub(this.centre)).toVar();
      return vec4(light(space, p), smoothstep(1, 0.25, d).mul(smoothstep(19, 13, away)).mul(smoothstep(0.12, 0.6, away)).mul(space.presence).mul(0.92));
    })();
    this.mesh = new THREE.Sprite(m);
    this.mesh.count = most;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }
  update(dt: number, eye: THREE.Vector3, storm: number, indoors: number): void {
    this.offset.add(new THREE.Vector3(-0.3 - storm * storm * 6, -(0.75 + storm * 1.7), 0.25 + storm * storm * 5).multiplyScalar(dt));
    this.drift.value.copy(this.offset);
    this.centre.value.copy(eye);
    // every flake has a random place, so any first part of them is an even, thinner snowfall
    this.mesh.count = Math.ceil(this.most * Math.min(1, 0.4 + storm * 0.8) * (1 - indoors));
    this.mesh.visible = indoors < 0.99;
  }
}

/** Curtains of snow for a shaken globe: far flakes painted on cylinders that turn round the camera. */
export function squall(space: CampusSpace): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false });
  m.fog = false;
  const shell = float(instanceIndex);
  const r = pow(1.75, shell).mul(2.6);
  const at = varyingProperty('vec3', 'vSquall');
  m.positionNode = Fn(() => {
    const p = positionLocal.mul(vec3(r, r.mul(2.6), r)).add(cameraPosition);
    at.assign(p);
    return p;
  })();
  m.colorNode = Fn(() => {
    const st = uv();
    const t = space.time;
    const around = st.x.mul(7).add(t.mul(shell.mul(-0.028).add(0.2))).add(shell.mul(0.37));
    const up = st.y.mul(2.8).add(t.mul(0.16)).add(sin(st.x.mul(6.2832).add(t.mul(0.4))).mul(0.12));
    const flakes = smoothstep(0.17, 0.05, noise(vec2(around, up.mul(2))).a).add(smoothstep(0.12, 0.03, noise(vec2(around.mul(2).add(0.3), up.mul(3.1))).a).mul(0.7));
    const gust = smoothstep(0.36, 0.72, noise(vec2(around.mul(0.25), up.mul(0.3).add(t.mul(0.05)))).r);
    const strength = smoothstep(0.35, 1.3, space.storm).mul(space.presence);
    const veil = gust.mul(0.2).add(flakes.mul(gust.mul(0.7).add(0.3)).mul(0.75));
    const ends = smoothstep(0, 0.2, st.y).mul(smoothstep(1, 0.8, st.y));
    return vec4(light(space, at).mul(0.8), veil.mul(strength).mul(ends).min(0.95));
  })();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, 6, true), m);
  (mesh as unknown as { count: number }).count = 5;
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return mesh;
}

/** Breath of the people nearest you. It drifts off and thins on the world clock, so it hangs when time stops. */
export class Breath {
  readonly mesh: THREE.Mesh;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly dir: THREE.InstancedBufferAttribute;
  private since = 9;

  constructor(space: CampusSpace, private readonly most = 34) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const PUFFS = 5;
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(most * PUFFS * 4), 4);
    this.dir = new THREE.InstancedBufferAttribute(new Float32Array(most * PUFFS * 4), 4);
    for (let i = 0; i < most * PUFFS; i++) this.at.setY(i, -99);
    geo.setAttribute('mouth', this.at);
    geo.setAttribute('blow', this.dir);
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const mouth = attribute('mouth', 'vec4');
    const blow = attribute('blow', 'vec4');
    // one breath every four seconds, let out over the first one and a half
    const age = fract(space.time.div(4.1).add(mouth.w)).mul(4.1).sub(blow.w.mul(0.24)).toVar();
    const out = float(1).sub(age.mul(-1.6).exp());
    m.positionNode = mouth.xyz.add(vec3(blow.x, float(0), blow.z).mul(out.mul(0.42))).add(vec3(0.05, 0.09, 0.02).mul(age));
    m.scaleNode = vec2(age.max(0).mul(0.16).add(0.07));
    m.colorNode = Fn(() => {
      const st = uv().sub(0.5);
      const d = length(st).mul(2);
      const wisp = noise(st.mul(0.35).add(vec2(mouth.w.mul(7).add(blow.w.mul(0.31)), 0.2))).g;
      const a = smoothstep(1, 0.1, d.add(wisp.sub(0.5).mul(0.9))).mul(smoothstep(0, 0.12, age)).mul(smoothstep(2.6, 0.5, age)).mul(0.2);
      return vec4(light(space, mouth.xyz).mul(0.75), a.mul(space.presence));
    })();
    this.mesh = new THREE.Mesh(geo, m);
    (this.mesh as unknown as { count: number }).count = most * PUFFS;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  /** @param dt world seconds: nothing is touched while time stands still */
  update(dt: number, people: readonly Person[], eye: THREE.Vector3): void {
    if (dt <= 0 && this.since < 5) return;
    this.since += dt;
    if (this.since < 0.1) return;
    this.since = 0;
    const near = people.map((p) => ({ p, d: (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 })).sort((a, b) => a.d - b.d).slice(0, this.most);
    near.forEach(({ p }, i) => {
      const [sx, sz] = [Math.sin(p.yaw), Math.cos(p.yaw)];
      for (let k = 0; k < 5; k++) {
        this.at.setXYZW(i * 5 + k, p.x + sx * 0.16, p.ground + 1.52 * p.scale, p.z + sz * 0.16, (p.index * 0.618) % 1);
        this.dir.setXYZW(i * 5 + k, sx, 0, sz, k);
      }
    });
    this.at.needsUpdate = this.dir.needsUpdate = true;
  }
}

/** A load of snow that slides off a tree and comes down in a cloud. */
export class Powder {
  readonly mesh: THREE.Mesh;
  private readonly age = uniform(99);
  private readonly from = uniform(new THREE.Vector3());

  constructor(space: CampusSpace, count = 420) {
    const r = rng(19);
    const geo = new THREE.PlaneGeometry(1, 1);
    const data = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 2.9;
      data.set([Math.cos(a) * d, 2.2 + r() * 4.6 * (1 - d / 4.2), Math.sin(a) * d, r()], i * 4);
    }
    geo.setAttribute('seed', new THREE.InstancedBufferAttribute(data, 4));
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const s = attribute('seed', 'vec4');
    const t = max(this.age.sub(s.w.mul(1.1)).sub(s.y.mul(0.06)), 0).toVar();
    // heavy lumps fall, fine dust lags behind
    const heavy = step(0.62, s.w);
    const fall = t.mul(t).mul(heavy.mul(2.6).add(0.55)).add(t.mul(0.25));
    const y = max(s.y.sub(fall), 0.12);
    const p = this.from.add(vec3(s.x.mul(t.mul(0.16).add(1)).add(t.mul(-0.2)), y, s.z.mul(t.mul(0.16).add(1)))).toVar();
    m.positionNode = p;
    m.scaleNode = vec2(heavy.select(float(0.09), t.mul(0.24).add(0.22)));
    m.colorNode = Fn(() => {
      const st = uv().sub(0.5);
      const puff = smoothstep(1, 0.1, length(st).mul(2).add(noise(st.mul(0.3).add(s.w)).g.sub(0.5).mul(0.7)));
      const a = puff.mul(heavy.select(float(0.9), float(0.17))).mul(smoothstep(0, 0.1, t)).mul(smoothstep(heavy.select(float(2.4), float(5.5)), float(1.2), t));
      return vec4(light(space, p), a);
    })();
    this.mesh = new THREE.Mesh(geo, m);
    (this.mesh as unknown as { count: number }).count = count;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
  }
  start(at: THREE.Vector3): void {
    this.from.value.copy(at);
    this.age.value = 0;
  }
  get seconds(): number {
    return this.age.value;
  }
  update(dt: number): void {
    this.age.value += dt;
    this.mesh.visible = this.age.value < 7;
  }
}
