import * as THREE from 'three/webgpu';
import { Fn, float, fract, hash, instanceIndex, length, mix, sin, smoothstep, step, uniform, uv, vec2, vec3, vec4 } from '../../core/tsl';
import type { EgyptSpace } from './space';

/**
 * Sand in the air around you. Usually a few grains that the wind carries past the lanterns. When the
 * horse has fallen apart the same grains come down thickly, as fine threads.
 */
export class SandAir {
  readonly mesh: THREE.Sprite;
  private readonly drift = uniform(new THREE.Vector3());
  private readonly centre = uniform(new THREE.Vector3());
  private readonly amount = uniform(0.2);
  private readonly rain = uniform(0);
  private readonly offset = new THREE.Vector3();

  constructor(count: number, space: EgyptSpace) {
    const box = vec3(22, 12, 22);
    const i = instanceIndex;
    const seed = vec3(hash(i.add(3)), hash(i.add(40009)), hash(i.add(80021))).toVar();
    const random = hash(i.add(120011));
    const t = space.time;
    const curl = vec3(sin(t.mul(random.add(0.6)).add(seed.y.mul(50))), sin(t.mul(0.8).add(seed.z.mul(40))).mul(0.4), sin(t.mul(random.mul(0.8).add(0.7)).add(seed.x.mul(60)))).mul(0.12);
    const raw = seed.mul(box).add(this.drift.mul(random.mul(0.5).add(0.75))).add(curl);
    const p = fract(raw.sub(this.centre).div(box).add(0.5)).sub(0.5).mul(box).add(this.centre).toVar();
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const size = random.mul(random).mul(0.006).add(0.0035);
    m.positionNode = p;
    m.scaleNode = vec2(size, size.mul(this.rain.mul(random.mul(16).add(6)).add(1)));
    m.colorNode = Fn(() => {
      const keep = step(hash(i.add(555)), this.amount);
      const away = length(p.sub(this.centre)).toVar();
      const edge = smoothstep(11, 6, away).mul(smoothstep(0.35, 1.1, away));
      const lit = vec3(0.2, 0.17, 0.14).mul(mix(float(0.6), float(1), random)).add(space.warmAir(p).mul(1.4));
      return vec4(lit, smoothstep(1, 0.3, length(uv().sub(0.5)).mul(2)).mul(keep).mul(edge).mul(0.75));
    })();
    this.mesh = new THREE.Sprite(m);
    this.mesh.count = count;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }

  /** @param rain 0..1 how much of the horse is coming down on you */
  update(dt: number, camera: THREE.Vector3, storm: number, rain: number): void {
    const wind = 0.7 + storm * 5;
    this.offset.add(new THREE.Vector3(0.62 * wind, -0.12 - rain * 5.2, 0.78 * wind).multiplyScalar(dt));
    this.drift.value.copy(this.offset);
    this.centre.value.copy(camera);
    this.amount.value = Math.min(1, 0.12 + storm * 0.5 + rain);
    this.rain.value = rain;
  }
}
