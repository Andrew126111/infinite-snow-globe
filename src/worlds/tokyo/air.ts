import * as THREE from 'three/webgpu';
import { type N, Fn, attribute, float, floor, fract, hash, instanceIndex, length, mix, sin, smoothstep, step, uniform, uv, vec2, vec3, vec4 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import type { TokyoSpace } from './space';

/** A very light snowfall: small flakes round the camera, lit by whatever lamp they pass. */
export class Snowfall {
  readonly mesh: THREE.Sprite;
  private readonly drift = uniform(new THREE.Vector3());
  private readonly centre = uniform(new THREE.Vector3());
  private readonly amount = uniform(0.4);
  private readonly offset = new THREE.Vector3();

  constructor(count: number, space: TokyoSpace) {
    const box = vec3(26, 15, 26);
    const i = instanceIndex;
    const seed = vec3(hash(i.add(3)), hash(i.add(40009)), hash(i.add(80021))).toVar();
    const random = hash(i.add(120011));
    const t = space.time;
    const curl = vec3(sin(t.mul(random.add(0.6)).add(seed.y.mul(50))), 0, sin(t.mul(random.mul(0.8).add(0.7)).add(seed.x.mul(60)))).mul(0.16);
    const raw = seed.mul(box).add(this.drift.mul(random.mul(0.5).add(0.75))).add(curl);
    const p = fract(raw.sub(this.centre).div(box).add(0.5)).sub(0.5).mul(box).add(this.centre).toVar();
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    m.positionNode = p;
    m.scaleNode = vec2(random.mul(random).mul(0.02).add(0.012));
    m.colorNode = Fn(() => {
      const keep = step(hash(i.add(555)), this.amount);
      const away = length(p.sub(this.centre)).toVar();
      const lit = vec3(0.06, 0.066, 0.08).add(space.warmAir(p).mul(1.1));
      return vec4(lit, smoothstep(1, 0.25, length(uv().sub(0.5)).mul(2)).mul(keep).mul(smoothstep(13, 8, away)).mul(smoothstep(0.5, 1.6, away)).mul(0.85));
    })();
    this.mesh = new THREE.Sprite(m);
    this.mesh.count = count;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }
  update(dt: number, camera: THREE.Vector3, storm: number): void {
    const wind = 0.25 + storm * 2.6;
    this.offset.add(new THREE.Vector3(0.5 * wind, -0.85 - storm * 0.5, 0.35 * wind).multiplyScalar(dt));
    this.drift.value.copy(this.offset);
    this.centre.value.copy(camera);
    this.amount.value = Math.min(1, 0.34 + storm * 0.55);
  }
}

/** What rises in cold air. x, y, z where it begins; kind 0 = breath, 1 = steam of a stall, 2 = incense. */
export interface Vapour { x: number; y: number; z: number; kind: 0 | 1 | 2 }
const EACH = [2, 7, 26] as const;

/** Breath, steam and incense: soft puffs, each a function of the running time. */
export class Vapours {
  readonly mesh: THREE.Sprite;
  /** 0..1 after a touch: thicker smoke from the burner */
  readonly stirred = uniform(0);

  constructor(space: TokyoSpace, sources: readonly Vapour[]) {
    const from: number[] = [];
    const own: number[] = [];
    for (const v of sources) for (let i = 0; i < EACH[v.kind]; i++) {
      from.push(v.x, v.y, v.z, v.kind);
      own.push(i / EACH[v.kind], (v.x * 7.3 + v.z * 3.1 + i * 0.37) % 1);
    }
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('rises', new THREE.InstancedBufferAttribute(new Float32Array(from), 4));
    g.setAttribute('own', new THREE.InstancedBufferAttribute(new Float32Array(own), 2));
    const f = attribute('rises', 'vec4');
    const o = attribute('own', 'vec2');
    const breath = step(f.w, 0.5);
    const incense = step(1.5, f.w);
    const life = mix(mix(float(3.4), float(4.6), breath.oneMinus()), float(9), incense);
    const clock = space.time.div(life).add(o.x).add(f.x.mul(0.173)).add(f.z.mul(0.091)).toVar();
    const age = fract(clock).toVar();
    const turn = floor(clock);
    const r = (k: number): N => hash(turn.mod(61).add(o.x.mul(97)).add(f.x.abs().mul(13)).add(f.z.abs().mul(5)).add(k));
    const rise = mix(mix(float(1.5), float(0.34), breath), float(6.4), incense).mul(age.mul(1.25).sub(age.mul(age).mul(0.25)));
    const sway = vec3(sin(space.time.mul(0.5).add(age.mul(3)).add(f.z)).mul(0.35).add(0.5).add(space.storm), 0, sin(space.time.mul(0.41).add(age.mul(2.4)).add(f.x)).mul(0.3).add(0.12)).mul(age.mul(age)).mul(mix(float(0.6), float(2.4), incense));
    const spread = vec3(r(1).sub(0.5), 0, r(2).sub(0.5)).mul(mix(mix(float(0.5), float(0.07), breath), float(1.1), incense));
    const p = f.xyz.add(spread).add(vec3(0, rise, 0)).add(sway);
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    m.positionNode = p;
    m.rotationNode = r(3).mul(6.28).add(age);
    m.scaleNode = vec2(mix(mix(float(0.35), float(0.1), breath), float(0.55), incense).add(age.mul(mix(mix(float(0.95), float(0.42), breath), float(2.7), incense))));
    m.colorNode = Fn(() => {
      const st = uv().sub(0.5);
      const cloud = noise(st.mul(0.35).add(vec2(o.y, o.x.mul(3.7))).add(space.time.mul(0.012))).r;
      const soft = smoothstep(0.5, 0.05, length(st)).mul(smoothstep(0.3, 0.7, cloud));
      const thick = mix(mix(float(0.26), float(0.2), breath), float(0.2).add(this.stirred.mul(0.26)), incense);
      const fade = smoothstep(0, 0.12, age).mul(smoothstep(1, 0.35, age));
      const near = smoothstep(1.5, 5, length(p.sub(space.eye)));
      return vec4(space.warmAir(p).mul(1.25).add(vec3(0.03, 0.034, 0.042)), soft.mul(thick).mul(fade).mul(near));
    })();
    this.mesh = new THREE.Sprite(m);
    this.mesh.geometry = g;
    this.mesh.count = from.length / 4;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
  }
}
