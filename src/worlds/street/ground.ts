import * as THREE from 'three/webgpu';
import { breathe } from '../../core/slices';
import { type AssetScope } from '../../materials/assets';
import { smoothstep as smooth } from '../../core/math';
import { noise, noiseAt } from '../../materials/noise';
import { type N, Discard, Fn, If, abs, cameraPosition, cos, float, floor, fract, hash, length, max, mix, normalMap, positionWorld, pow, sign, sin, smoothstep, step, texture, vec2, vec3, vec4 } from '../../core/tsl';
import { CROSSING } from './buildings';
import { DISC, STREET, type StreetSpace } from './space';

/** Height of the snow, metres, without ruts and footprints. `surfaceAt` below adds those. */
export function groundAt(x: number, z: number): number {
  const ax = Math.abs(x);
  const lump = noiseAt(x * 0.043, z * 0.043)[0];
  const fine = noiseAt(x * 0.21, z * 0.21)[1];
  const cross = 1 - smooth(CROSSING.half, CROSSING.half - 1.4, Math.abs(z - CROSSING.z));
  const bank = smooth(1, 0, Math.abs(ax - 4.75)) * (lump * 0.75 + 0.05) * 0.62;
  const walk = ax >= STREET.road ? STREET.kerb : 0;
  const drift = smooth(STREET.front - 1.1, STREET.front - 0.1, ax) * lump * 0.35;
  return Math.max(bank, walk) * cross + drift * cross + fine * 0.05;
}

/** Where people walked on each pavement: distance from the middle, direction, phase. */
const WALKED = [[6.5, 1, 0], [7.35, -1, 0.35]] as const;

/** Everything drawn on the road by the night: wheel tracks, tram rails, footprints, slush and puddles. */
function groundLayers(p: N, rails: boolean): { snow: N; wet: N; rail: N; dent: N } {
  const x = p.x;
  const z = p.z;
  const ax = abs(x);
  const wander = noise(vec2(z.mul(0.006), 0.31)).r.sub(0.5).mul(1.1);
  const lane = sign(x).mul(2.35);
  const wheel = abs(abs(x.sub(lane).add(wander)).sub(0.74));
  const track = smoothstep(0.27, 0.1, wheel.add(noise(p.xz.mul(0.32)).g.sub(0.5).mul(0.22)));
  const onRoad = smoothstep(STREET.road, STREET.road - 0.5, ax);
  const rail = smoothstep(0.045, 0.032, abs(abs(x.sub(2.35)).sub(0.72))).mul(rails ? onRoad : float(0));
  const railBed = rails ? smoothstep(0.3, 0.12, abs(abs(x.sub(2.35)).sub(0.72))) : float(0);
  const patches = smoothstep(0.42, 0.62, noise(p.xz.mul(0.026)).r.add(noise(p.xz.mul(0.13)).g.mul(0.3)).sub(0.12));
  // people walked here: alternating prints along two lines on each pavement
  let prints: N = float(0);
  for (const [line, dir, phase] of WALKED) {
    const s = z.mul(dir).div(0.74).add(phase).add(sign(x).mul(0.21));
    const id = floor(s);
    const foot = id.mod(2).mul(2).sub(1);
    const c = vec2(ax.sub(line).add(sin(z.mul(0.21).add(phase * 9)).mul(0.28)).sub(foot.mul(0.115)), fract(s).sub(0.5).mul(0.74));
    prints = max(prints, smoothstep(1, 0.72, length(c.div(vec2(0.055, 0.145)))).mul(step(0.12, hash(id.add(2000)))));
  }
  const dent = max(track.mul(onRoad), prints).toVar();
  const crossed = smoothstep(CROSSING.half, CROSSING.half - 1.5, abs(z.sub(CROSSING.z)));
  const cleared = max(max(track, railBed.mul(0.92)).mul(onRoad), patches.mul(onRoad).mul(0.85)).toVar();
  const snow = float(1).sub(max(cleared, crossed.mul(patches).mul(0.8))).clamp(0, 1);
  const wet = smoothstep(0.38, 0.58, noise(p.xz.mul(0.051).add(0.4)).g.add(cleared.mul(0.14)));
  return { snow, wet, rail, dent };
}

/** The same random number as `hash` in a shader, for whole numbers. */
export function hashAt(seed: number): number {
  const state = (Math.imul(seed >>> 0, 747796405) + 2891336453) >>> 0;
  const word = Math.imul((state >>> ((state >>> 28) + 4)) ^ state, 277803737) >>> 0;
  return (((word >>> 22) ^ word) >>> 0) / 2 ** 32;
}

/** How deep wheels and feet have pressed the snow, 0..1. The same formula as `dent` in `groundLayers`. */
export function dentAt(x: number, z: number): number {
  const ax = Math.abs(x);
  const side = Math.sign(x);
  const wander = (noiseAt(z * 0.006, 0.31)[0] - 0.5) * 1.1;
  const wheel = Math.abs(Math.abs(x - side * 2.35 + wander) - 0.74);
  const track = ax < STREET.road ? smooth(0.27, 0.1, wheel + (noiseAt(x * 0.32, z * 0.32)[1] - 0.5) * 0.22) * smooth(STREET.road, STREET.road - 0.5, ax) : 0;
  let prints = 0;
  for (const [line, dir, phase] of WALKED) {
    const s = (z * dir) / 0.74 + phase + side * 0.21;
    const id = Math.floor(s);
    const foot = (id - 2 * Math.floor(id / 2)) * 2 - 1;
    const u = (ax - line + Math.sin(z * 0.21 + phase * 9) * 0.28 - foot * 0.115) / 0.055;
    const v = ((s - id - 0.5) * 0.74) / 0.145;
    if (u * u + v * v < 1 && hashAt(id + 2000) >= 0.12) prints = Math.max(prints, smooth(1, 0.72, Math.hypot(u, v)));
  }
  return Math.max(track, prints);
}

/** Height of the ground, metres: snow, kerb, ruts and footprints. It never changes, so it is worked out once. */
export const surfaceAt = (x: number, z: number): number => groundAt(x, z) - dentAt(x, z) * 0.07;

/** Trodden confetti: small coloured scraps, each turned its own way. Far away only their colour is left. */
export const litter = (space: StreetSpace, under: N, st: N): N => Fn(() => {
  const thick = space.litter.mul(smoothstep(0.32, 0.62, noise(st.mul(0.09)).r)).toVar();
  const near = smoothstep(26, 9, length(cameraPosition.sub(positionWorld))).toVar();
  const colour = vec3(under).toVar();
  If(near.greaterThan(0), () => {
    for (const [size, k] of [[0.085, 0], [0.13, 7]] as const) {
      const q = st.div(size).add(k * 0.31).toVar();
      const id = floor(q).toVar();
      const seed = id.x.mod(512).mul(512).add(id.y.mod(512)).add(k * 991).toVar(); // hash() needs whole numbers above zero
      const turn = hash(seed).mul(6.28).toVar();
      const c = fract(q).sub(0.5).add(vec2(hash(seed.add(3)), hash(seed.add(4))).sub(0.5).mul(0.4)).toVar();
      const r = vec2(c.x.mul(cos(turn)).sub(c.y.mul(sin(turn))), c.x.mul(sin(turn)).add(c.y.mul(cos(turn))));
      const paper = step(abs(r.x), 0.24).mul(step(abs(r.y), 0.12)).mul(step(hash(seed.add(1)), thick)).mul(near);
      const h = hash(seed.add(2));
      const tone = mix(mix(vec3(0.72, 0.68, 0.6), vec3(0.62, 0.4, 0.11), step(0.42, h)), mix(vec3(0.46, 0.045, 0.04), vec3(0.06, 0.13, 0.32), step(0.86, h)), step(0.66, h));
      colour.assign(mix(colour, tone, paper));
    }
  });
  return mix(colour, vec3(0.5, 0.36, 0.24), thick.mul(near.oneMinus()).mul(0.12));
})();

export async function buildGround(scope: AssetScope, space: StreetSpace, drowned: boolean): Promise<THREE.Group> {
  const [asphalt, snowTex, paving] = await Promise.all([scope.textures('asphalt_02'), scope.textures(drowned ? 'coral_mud_01' : 'snow_02'), scope.textures('concrete_pavement_02')]);
  const group = new THREE.Group();

  const make = (far: boolean): THREE.MeshStandardNodeMaterial => {
    const m = new THREE.MeshStandardNodeMaterial();
    const p = space.flat;
    const layers = groundLayers(p, drowned);
    const st = p.xz;
    const ax = abs(p.x);
    const onWalk = step(STREET.road, ax);
    const hard = mix(texture(asphalt.map, st.div(2.6)).rgb.mul(0.42), texture(paving.map, st.div(2.4)).rgb.mul(0.5), onWalk);
    const cover = drowned
      ? smoothstep(0.3, 0.6, noise(st.mul(0.045)).r.add(layers.snow.mul(0.12))).toVar()
      : mix(layers.snow, float(1).sub(smoothstep(0.55, 0.7, noise(st.mul(0.06)).g).mul(0.5).mul(step(ax, STREET.front + 1))), onWalk).toVar();
    const slush = smoothstep(0.1, 0.5, cover).mul(smoothstep(0.95, 0.55, cover)).toVar();
    const bright = texture(snowTex.map, st.div(3.1)).rgb;
    const snowColor = drowned ? bright.mul(vec3(0.52, 0.56, 0.42)) : mix(bright.mul(vec3(0.86, 0.92, 1.0)).mul(0.95), vec3(0.2, 0.19, 0.18), slush.mul(0.75).add(layers.dent.mul(0.18)));
    const steel = vec3(0.4, 0.4, 0.42);
    const clean = mix(mix(hard, snowColor, cover), steel, layers.rail);
    const albedo = drowned ? clean : litter(space, clean, st);
    const water = layers.wet.mul(float(1).sub(cover)).toVar();
    const rough = mix(mix(mix(float(0.62), float(0.09), water), float(0.8), cover), float(0.24), layers.rail).sub(slush.mul(0.25)).clamp(0.06, 1);
    // bumps: scanned snow and asphalt, flattened where water lies
    const bump = mix(texture(asphalt.normal, st.div(2.6)), texture(snowTex.normal, st.div(3.1)), cover);
    m.normalNode = normalMap(mix(bump, vec4(0.5, 0.5, 1, 1), water.mul(0.93)), vec2(drowned ? 1.2 : 0.8));
    const hollow = float(1).sub(layers.dent.mul(0.35)).mul(smoothstep(0, 0.25, abs(ax.sub(STREET.road))).mul(0.25).add(0.75));
    const glitter = drowned ? vec3(0) : space.air(p).mul(pow(noise(st.mul(5.7)).b, 60)).mul(cover).mul(2.2);
    space.finish(m, {
      albedo, rough, ao: hollow, far, relief: true,
      reflectivity: mix(float(0.04), float(0.5), layers.rail),
      extra: glitter.add(drowned ? vec3(0) : vec3(0.012, 0.017, 0.028).mul(cover)),
    });
    const colour = m.colorNode as N;
    // while this is a model in a globe the ground is a round plate
    m.colorNode = Fn(() => {
      Discard(length(p.xz).greaterThan(float(DISC).div(space.presence.oneMinus().max(0.0005))));
      return colour;
    })();
    return m;
  };
  const strip = async (z0: number, z1: number, mat: THREE.Material, dense: boolean): Promise<THREE.Mesh> => {
    const xs: number[] = [];
    for (let x = -60; x < -STREET.front; x += 7) xs.push(x);
    const n = dense ? 116 : 60;
    for (let i = 0; i <= n; i++) xs.push(-STREET.front - 0.4 + ((STREET.front * 2 + 0.8) * i) / n);
    for (let x = STREET.front + 4; x <= 60; x += 7) xs.push(x);
    const rows = Math.ceil((z1 - z0) / (dense ? 0.3 : 0.8));
    const pos = new Float32Array(xs.length * (rows + 1) * 3);
    const nor = new Float32Array(pos.length);
    const st = new Float32Array(xs.length * (rows + 1) * 2);
    const idx = new Uint32Array((xs.length - 1) * rows * 6);
    let k = 0;
    for (let j = 0; j <= rows; j++) {
      if (j % 4 === 3) await breathe();
      xs.forEach((x, i) => {
        const v = j * xs.length + i;
        const z = z1 + ((z0 - z1) * j) / rows;
        pos.set([x, surfaceAt(x, z), z], v * 3);
        nor[v * 3 + 1] = 1; // straight up: the bumps come from the normal map, slopes this coarse would shimmer
        st.set([x, -z], v * 2); // keeps tangent space pointing the right way for normal maps
        if (j < rows && i < xs.length - 1) {
          const b = v + xs.length;
          idx.set([v, v + 1, b + 1, v, b + 1, b], k);
          k += 6;
        }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(st, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    return mesh;
  };
  const coreMat = make(false);
  await breathe();
  const farMat = make(true);
  await breathe();
  const core = await strip(-46, 46, coreMat, true);
  core.name = 'core';
  group.add(core);
  for (let z = -46; z > STREET.zFar; z -= 48) {
    const s = await strip(Math.max(STREET.zFar, z - 48), z, farMat, z > -200);
    s.name = 'far';
    group.add(s);
  }
  const near = await strip(46, STREET.zNear, farMat, false);
  near.name = 'near';
  group.add(near);
  return group;
}

