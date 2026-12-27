import * as THREE from 'three/webgpu';
import { breathe } from '../../core/slices';
import { type N, Discard, Fn, abs, clamp, float, fract, fwidth, length, max, min, mix, normalMap, smoothstep, step, texture, vec2, vec3, vec4 } from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { litter } from '../street/ground';
import { DISC } from '../street/space';
import { LANE, STREET_HALF, STREETS } from './plan';
import type { SquareSpace } from './space';

/**
 * The floor of the square: wet asphalt where the avenues run, dark concrete slabs where people walk,
 * trodden snow in the corners and paper everywhere. It is flat, as the real one is.
 */
export async function paving(scope: AssetScope, space: SquareSpace): Promise<{ core: THREE.Mesh; far: THREE.Group }> {
  const [asphalt, snow, slabs] = await Promise.all([scope.textures('asphalt_02'), scope.textures('snow_02'), scope.textures('concrete_pavement_02')]);
  const m = new THREE.MeshStandardNodeMaterial();
  const p = space.flat;
  const st = p.xz;
  const front = space.front(p.z);
  const inStreet = Object.values(STREETS).reduce<N>((sum, z) => max(sum, smoothstep(STREET_HALF, STREET_HALF - 0.15, abs(p.z.sub(z)))), float(0));
  const walk = smoothstep(front.sub(4.1), front.sub(3.95), abs(p.x)).mul(inStreet.oneMinus());
  const wide = noise(st.mul(0.021));
  const fine = noise(st.mul(0.13));
  // big granite slabs laid across the plazas, two tones, thin joints
  const plaza = smoothstep(LANE + 0.3, LANE + 0.5, abs(p.x)).mul(inStreet.oneMinus()).mul(walk.oneMinus());
  const joint = (v: N, size: number): N => {
    const q = fract(v.div(size));
    const e = fwidth(v.div(size)).max(0.004);
    return mix(smoothstep(0, e.mul(1.5), min(q, q.oneMinus())), float(1), smoothstep(0.1, 0.4, e));
  };
  const joints = joint(p.x, 1.5).mul(joint(p.z, 0.75)).mul(0.35).add(0.65);
  const road = texture(asphalt.map, st.div(2.6)).rgb.mul(0.3);
  const slab = texture(slabs.map, st.div(3)).rgb.mul(0.34).mul(joints);
  const hard = mix(road, slab, max(plaza, walk));
  // worn paint: the edges of the lane, and crossings at every street
  const worn = smoothstep(0.3, 0.6, fine.g);
  const line = smoothstep(0.09, 0.06, abs(abs(p.x).sub(LANE - 0.35)));
  const bars = Object.values(STREETS).reduce<N>((sum, z) => {
    const d = abs(abs(p.z.sub(z)).sub(STREET_HALF + 1.6));
    return max(sum, step(d, 1.3).mul(step(0.5, fract(p.x.div(1.15)))).mul(step(abs(p.x), front.sub(4))));
  }, float(0));
  const paint = max(line.mul(inStreet.oneMinus()), bars).mul(worn);
  const base = mix(hard, vec3(0.5, 0.5, 0.48), paint.mul(0.8));
  // trodden slush lies where nobody keeps it clean
  const cover = smoothstep(0.62, 0.78, wide.r.mul(0.7).add(fine.r.mul(0.35)).add(walk.mul(0.05)).add(inStreet.mul(0.04)).sub(smoothstep(LANE, 0, abs(p.x)).mul(0.07))).toVar();
  const slush = mix(texture(snow.map, st.div(3.1)).rgb.mul(vec3(0.42, 0.45, 0.5)), vec3(0.12, 0.12, 0.125), fine.b.mul(0.8));
  const albedo = litter(space, mix(base, slush, cover.mul(0.85)), st);
  const wet = smoothstep(0.36, 0.6, wide.g.mul(0.6).add(fine.a.mul(0.45)).add(smoothstep(LANE + 1, 0, abs(p.x)).mul(0.14))).mul(cover.oneMinus()).toVar();
  const rough = mix(mix(float(0.34), float(0.045), wet), float(0.7), cover).add(paint.mul(0.1)).clamp(0.04, 1);
  const bump = mix(texture(asphalt.normal, st.div(2.6)), texture(slabs.normal, st.div(3)), max(plaza, walk));
  m.normalNode = normalMap(mix(bump, vec4(0.5, 0.5, 1, 1), clamp(wet.mul(0.95).add(0.02), 0, 1)), vec2(0.6));
  space.finish(m, { albedo, rough, relief: true, reflectivity: mix(float(0.045), float(0.09), wet) });
  const colour = m.colorNode as N;
  m.colorNode = Fn(() => {
    Discard(length(p.xz).greaterThan(float(DISC).div(space.presence.oneMinus().max(0.0005))));
    return colour;
  })();

  const strip = (z0: number, z1: number, step: number): THREE.Mesh => {
    const xs = Array.from({ length: 27 }, (_, i) => -78 + i * 6);
    const rows = Math.ceil((z1 - z0) / step);
    const pos: number[] = [];
    const st2: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= rows; j++) xs.forEach((x, i) => {
      const z = z1 + ((z0 - z1) * j) / rows;
      pos.push(x, 0, z);
      st2.push(x, -z);
      if (j < rows && i < xs.length - 1) {
        const v = j * xs.length + i;
        const b = v + xs.length;
        idx.push(v, v + 1, b + 1, v, b + 1, b);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(st2), 2));
    g.setIndex(idx);
    // seen from a flying camera and through a bend: the box of a flat strip is right as long as it lies flat
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    return mesh;
  };
  const core = strip(-46, 46, 4);
  await breathe();
  const far = new THREE.Group();
  for (let z = -46; z > -310; z -= 44) far.add(strip(z - 44, z, 4));
  far.add(strip(46, 82, 4));
  return { core, far };
}
