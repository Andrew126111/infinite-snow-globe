import * as THREE from 'three/webgpu';
import { type N, Fn, dot, exp, float, floor, fract, hash, instanceIndex, length, max, mix, normalize, positionGeometry, smoothstep, sin, step, attribute, uv, varying, vec2, vec3, vec4 } from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import type { TokyoSpace } from './space';

export const SKY = 1440;
export const SKY_NEAR = 860;

/** A clear cold night over a very large city: a few stars, thin clouds lit from below, a warm horizon all round. */
export class Sky {
  readonly group = new THREE.Group();
  constructor(space: TokyoSpace) {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false });
    m.fog = false;
    const d = normalize(varying(positionGeometry));
    m.colorNode = Fn(() => {
      const up = max(d.y, 0);
      const st = d.xz.div(up.add(0.16)).mul(0.13).add(vec2(space.time.mul(0.0006), 0));
      const veil = smoothstep(0.42, 0.74, noise(st).r.mul(0.65).add(noise(st.mul(2.7)).g.mul(0.35))).mul(smoothstep(0.02, 0.16, d.y)).toVar();
      const lit = exp(up.mul(-2.4)).mul(0.03).add(0.0045);
      const c = space.haze(d).add(vec3(1, 0.8, 0.68).mul(veil).mul(lit));
      const cell = floor(d.mul(130));
      const star = step(0.9965, fract(sin(dot(cell, vec3(12.99, 78.23, 37.7))).mul(43758.5)));
      const point = smoothstep(0.4, 0.05, length(fract(d.mul(130)).sub(0.5)));
      return vec4(c.add(vec3(0.75, 0.83, 1).mul(star).mul(point).mul(0.32).mul(veil.oneMinus()).mul(smoothstep(0.12, 0.6, d.y))), space.presence.mul(2).min(1));
    })();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), m);
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.group.add(dome);
  }
  follow(eye: THREE.Vector3, radius: number): void {
    this.group.position.copy(eye);
    this.group.scale.setScalar(radius);
  }
}

/** Points of light with a small halo: x, y, z, and power + 10 × kind (0 warm, 1 red aircraft lamp, 2 white). */
export function lampPoints(space: TokyoSpace, list: readonly number[]): THREE.Sprite {
  const plane = new THREE.PlaneGeometry(1, 1);
  const own = new THREE.InstancedBufferAttribute(new Float32Array(list), 4);
  plane.setAttribute('lamp', own);
  const m = new THREE.SpriteNodeMaterial({ ...GLOW });
  m.fog = false;
  const l = attribute('lamp', 'vec4');
  const kind = floor(l.w.div(10));
  const power = l.w.sub(kind.mul(10));
  const far = length(l.xyz.sub(space.eye));
  m.positionNode = l.xyz;
  m.scaleNode = vec2(max(power.mul(0.62), far.min(1500).mul(0.0042)));
  const slow = sin(space.time.mul(1.9).add(hash(instanceIndex).mul(1.5))).mul(0.5).add(0.5);
  const colour: N = mix(mix(vec3(1, 0.68, 0.36), vec3(1, 0.05, 0.03).mul(mix(slow.mul(1.4), float(0.7), space.calm)), step(0.5, kind)), vec3(0.95, 0.97, 1), step(1.5, kind));
  const r = length(uv().sub(0.5)).mul(2);
  const shape = r.oneMinus().max(0).pow(3).mul(0.34).add(smoothstep(0.24, 0.08, r).mul(0.75));
  m.colorNode = vec4(colour.mul(power).mul(exp(far.div(-1700))), shape.mul(space.grown(l.xyz)));
  const s = new THREE.Sprite(m);
  s.geometry = plane;
  s.count = own.count;
  s.frustumCulled = false;
  s.renderOrder = 2;
  return s;
}
