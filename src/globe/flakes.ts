import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import {
  type N, Fn, If, clamp, cross, dot, exp, float, hash, instanceIndex, instancedArray, length, max, min, mix, normalize, sin, smoothstep, texture, uniform,
  uv, vec2, vec3, vec4,
} from '../core/tsl';

const RIM = 0.955;

/**
 * Snow inside the liquid of a globe, simulated on the GPU.
 *
 * Positions are in dome radii (-1..1) in the globe's own turning frame. Each flake is dragged along
 * by the liquid, which spins at its own speed: it is slow to start when the glass turns and slow to
 * stop, and that lag is the whole swirl. Gravity pulls towards the real "down" even when the globe
 * is upside down. A height map of the little city lets flakes land on roofs and streets.
 */
export class GlobeFlakes {
  readonly sprite: THREE.Sprite;
  /** liquid spin minus glass spin, in the globe's frame */
  readonly spin = uniform(new THREE.Vector3());
  readonly down = uniform(new THREE.Vector3(0, -1, 0));
  readonly energy = uniform(0);
  /** sideways slosh from moving the globe */
  readonly slosh = uniform(new THREE.Vector3());
  readonly opacity = uniform(1);
  readonly size = uniform(1);
  private readonly dt = uniform(0.016);
  private readonly time = uniform(0);
  private readonly step: THREE.ComputeNode;
  private readonly start: THREE.ComputeNode;
  private started = false;

  constructor(
    readonly count: number,
    centre: THREE.Vector3,
    radius: number,
    heights: THREE.DataTexture,
    /** light reaching a flake, given its position in inner metres */
    light: (p: N) => N,
  ) {
    const positions = instancedArray(count, 'vec4');
    const velocities = instancedArray(count, 'vec4');
    const c = CONFIG.globe;

    this.start = Fn(() => {
      const i = instanceIndex;
      const a = hash(i).mul(6.2832);
      const r = hash(i.add(9173)).sqrt().mul(0.9);
      const p = vec3(a.cos().mul(r), hash(i.add(3571)).mul(1.4).sub(0.55), a.sin().mul(r)).toVar();
      p.mulAssign(float(RIM).div(max(length(p), RIM)));
      const ground = texture(heights, p.xz.mul(0.5).add(0.5)).level(0).r;
      // most of the snow has already settled when you first look
      p.y.assign(max(ground, mix(ground, p.y, smoothstep(0.86, 0.9, hash(i.add(77))))));
      positions.element(i).assign(vec4(p, 1));
      velocities.element(i).assign(vec4(0));
    })().compute(count) as unknown as THREE.ComputeNode;

    this.step = Fn(() => {
      const i = instanceIndex;
      const store = positions.element(i);
      const speed = velocities.element(i);
      const p = store.xyz.toVar();
      const settled = store.w.toVar();
      settled.assign(max(settled.sub(this.dt.mul(1.6)), 0));
      const v = speed.xyz.toVar();
      const random = hash(i.add(41));
      const phase = random.mul(40);

      // cheap swirling turbulence: three layers of sines that depend on place and time
      const q = p.mul(5.2).add(vec3(phase, phase.mul(0.7), phase.mul(1.3)).mul(0.06));
      const t = this.time;
      const churn = vec3(
        sin(q.y.mul(1.7).add(t.mul(1.9))).add(sin(q.z.mul(2.9).sub(t.mul(2.3)))),
        sin(q.z.mul(1.5).add(t.mul(2.1))).add(sin(q.x.mul(3.1).add(t.mul(1.7)))),
        sin(q.x.mul(1.9).sub(t.mul(1.8))).add(sin(q.y.mul(2.7).add(t.mul(2.6)))),
      ).mul(0.5);
      const flutter = vec3(sin(t.mul(1.3).add(phase)), 0, sin(t.mul(1.1).add(phase.mul(1.7)))).mul(0.012);

      const liquid = cross(this.spin, p).add(churn.mul(this.energy).mul(0.62)).add(this.slosh);
      const fall = this.down.mul(float(c.flakeFall).mul(random.mul(0.9).add(0.55)));
      const wanted = liquid.add(fall).add(flutter);
      v.assign(mix(v, wanted, float(1).sub(exp(this.dt.mul(-5)))));
      p.addAssign(v.mul(this.dt));

      // stay inside the glass
      const r = length(p);
      If(r.greaterThan(RIM), () => {
        const n = normalize(p);
        p.assign(n.mul(RIM));
        v.subAssign(n.mul(max(dot(v, n), 0)));
      });

      // land on the city; stay put until the liquid lifts the flake again
      const ground = texture(heights, clamp(p.xz.mul(0.5).add(0.5), 0.002, 0.998)).level(0).r;
      If(p.y.lessThan(ground), () => {
        p.y.assign(ground);
        v.mulAssign(0.1);
        settled.assign(min(settled.add(this.dt.mul(1.9)), 1));
        // a few flakes keep falling so the globe never looks frozen
        If(hash(i.add(t.mul(613).floor().toInt())).lessThan(this.dt.mul(0.006)), () => {
          const a = hash(i.add(t.mul(97).toInt())).mul(6.2832);
          const rr = hash(i.add(t.mul(53).toInt()).add(5)).sqrt().mul(0.75);
          p.assign(vec3(a.cos().mul(rr), 0.55, a.sin().mul(rr)));
        });
      });
      store.assign(vec4(p, settled));
      speed.assign(vec4(v, 0));
    })().compute(count) as unknown as THREE.ComputeNode;

    const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const local = positions.toAttribute().xyz;
    const place = vec3(centre.x, centre.y, centre.z).add(local.mul(radius));
    const kind = hash(instanceIndex.add(311));
    material.positionNode = place;
    material.scaleNode = vec2(float(radius).mul(kind.mul(kind).mul(0.0075).add(0.0042))).mul(this.size);
    material.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      const shape = smoothstep(1, 0.35, d);
      return vec4(light(place), shape.mul(this.opacity).mul(kind.mul(0.4).add(0.6)).mul(positions.toAttribute().w.oneMinus()));
    })();
    this.sprite = new THREE.Sprite(material);
    this.sprite.count = count;
    this.sprite.frustumCulled = false;
    this.sprite.renderOrder = 5;
  }

  update(renderer: THREE.WebGPURenderer, dt: number, time: number): void {
    if (!this.started) {
      renderer.compute(this.start);
      this.started = true;
    }
    this.dt.value = Math.min(dt, 0.033);
    this.time.value = time % 600;
    renderer.compute(this.step);
  }

  dispose(): void {
    this.sprite.material.dispose();
    this.step.dispose();
    this.start.dispose();
  }
}

/** Bakes a "how high is the ground here" function into a texture the flakes can read. Units: dome radii. */
export function heightTexture(heightAt: (x: number, z: number) => number, centre: THREE.Vector3, radius: number, size = 192): THREE.DataTexture {
  const data = new Float32Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = centre.x + ((i + 0.5) / size - 0.5) * 2 * radius;
      const z = centre.z + ((j + 0.5) / size - 0.5) * 2 * radius;
      data[(j * size + i) * 4] = (heightAt(x, z) - centre.y) / radius;
    }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}
