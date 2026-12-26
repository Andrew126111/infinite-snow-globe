import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { breathe } from '../../core/slices';
import {
  Fn, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, fract, fwidth, hash, length, max, mix, normalLocal, positionLocal, smoothstep, step, uv, varyingProperty, vec2, vec3, vec4,
} from '../../core/tsl';
import type { StreetSpace } from '../street/space';

/**
 * Midtown, seen from between the houses: a few hundred metres of haze with lit windows in it.
 *
 * It does not fold with the street, so for a moment it stands upright behind a street that hangs
 * from the sky. The two tall ones are drawn from the outlines everybody knows; the rest is rhythm.
 */
export async function skyline(space: StreetSpace): Promise<THREE.Mesh> {
  const random = rng(1931);
  const pos: number[] = [];
  const nor: number[] = [];
  const st: number[] = [];
  const info: number[] = [];
  const box = (x: number, z: number, w: number, d: number, y0: number, y1: number, seed: number, crown: number): void => {
    const face = (a: readonly [number, number], b: readonly [number, number], n: readonly [number, number]): void => {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (const [k, y] of [[0, y0], [1, y0], [1, y1], [0, y0], [1, y1], [0, y1]] as const) {
        const p = k ? b : a;
        pos.push(p[0], y, p[1]);
        nor.push(n[0], 0, n[1]);
        st.push(k * long, y);
        info.push(seed, crown);
      }
    };
    const [l, r, f, k] = [x - w / 2, x + w / 2, z + d / 2, z - d / 2];
    face([l, f], [r, f], [0, 1]);
    face([r, f], [r, k], [1, 0]);
    face([l, k], [l, f], [-1, 0]);
    for (const [px, pz] of [[l, f], [r, f], [r, k], [l, f], [r, k], [l, k]] as const) {
      pos.push(px, y1, pz);
      nor.push(0, 1, 0);
      st.push(0, 0);
      info.push(seed, crown);
    }
  };

  // the tall one with the set-backs and the mooring mast
  const [ex, ez] = [-66, -640];
  box(ex, ez, 118, 57, 0, 26, 0.11, 0);
  box(ex, ez, 88, 48, 26, 92, 0.12, 0);
  box(ex, ez, 62, 41, 92, 262, 0.13, 0);
  box(ex, ez, 54, 36, 262, 298, 0.13, 0.55);
  box(ex, ez, 40, 30, 298, 320, 0.14, 1);
  box(ex, ez, 16, 16, 320, 354, 0.14, 1);
  box(ex, ez, 11, 11, 354, 372, 0.14, 1);
  box(ex, ez, 4, 4, 372, 404, 0.14, 0.7);
  box(ex, ez, 1.6, 1.6, 404, 443, 0.14, 0.3);
  // the one with the steel crown
  const [cx, cz] = [84, -560];
  box(cx, cz, 60, 60, 0, 60, 0.31, 0);
  box(cx, cz, 34, 34, 60, 215, 0.32, 0);
  for (let i = 0; i < 7; i++) box(cx, cz, 30 - i * 4, 30 - i * 4, 215 + i * 10, 226 + i * 10, 0.33, 0.55 + i * 0.07);
  box(cx, cz, 1.4, 1.4, 285, 319, 0.33, 0.4);

  // midtown right behind the houses: dark slabs with a few people still at work, 40 to 60 storeys
  const near = rng(57);
  for (const side of [-1, 1]) for (let z = -34; z > -372;) {
    const long = 24 + near() * 26;
    const wide = 24 + near() * 16;
    const x = side * (60 + near() * 12 + wide / 2);
    const h = 120 + near() * 130;
    const seed = 0.4 + near() * 0.6;
    const base = h * (0.22 + near() * 0.2);
    box(x, z - long / 2, wide + 6, long, 0, base, seed, 0);
    box(x + side * 2, z - long / 2, wide, long * 0.86, base, h, seed + 0.004, near() < 0.3 ? 0.12 : 0);
    box(x + side * 2, z - long / 2, wide * 0.4, long * 0.4, h, h + 7, seed, 0);
    z -= long + 3 + near() * 16;
  }
  await breathe();

  // everybody else, never in front of the street's own houses
  const taken: [number, number][] = [[ex, ez], [cx, cz]];
  for (let i = 0; i < 900 && taken.length < 120; i++) {
    const x = (random() - 0.5) * 1100;
    const z = -390 - random() * 420;
    const deep = z < -470;
    if (!deep && Math.abs(x) < 70) continue;
    if (Math.abs(x) > 620 + z * 0.1 || taken.some(([a, b]) => Math.hypot(a - x, b - z) < 46)) continue;
    taken.push([x, z]);
    const seed = 0.4 + random() * 0.6;
    const w = 20 + random() * 26;
    const d = 20 + random() * 20;
    const h = 46 + random() ** 2.2 * 190;
    const steps = h > 90 ? 1 + Math.floor(random() * 3) : 1;
    let y = 0;
    for (let s = 0; s < steps; s++) {
      const top = s === steps - 1 ? h : y + (h - y) * (0.45 + random() * 0.25);
      const k = 1 - s * 0.24;
      box(x, z, w * k, d * k, y, top, seed + s * 0.003, 0);
      y = top;
    }
    if (random() < 0.5) box(x + (random() - 0.5) * 6, z, 5, 5, h, h + 5 + random() * 5, seed, 0);
  }

  await breathe();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(st), 2));
  g.setAttribute('info', new THREE.BufferAttribute(new Float32Array(info), 2));
  const m = new THREE.MeshBasicNodeMaterial();
  m.fog = false; // it has its own haze: ordinary fog would swallow it completely
  const world = varyingProperty('vec3', 'vSkyline');
  m.positionNode = Fn(() => {
    // the last part of the city to rise out of the snow
    const away = length(positionLocal.xz);
    const up = smoothstep(0.55, 0.8, space.presence.sub(away.mul(0.00024)));
    world.assign(positionLocal);
    return vec3(positionLocal.x, positionLocal.y.mul(up).sub(up.oneMinus().mul(4)), positionLocal.z);
  })();
  m.colorNode = Fn(() => {
    const n = normalLocal;
    const tag = attribute('info', 'vec2');
    const p = uv().div(vec2(2.9, 3.8)).toVar();
    const cell = floor(p).toVar();
    const r = hash(cell.x.mul(17).add(cell.y.mul(913)).add(tag.x.mul(40009)).add(n.x.add(2).mul(5003)).floor()).toVar();
    const floorLit = hash(cell.y.add(tag.x.mul(7001)).floor()); // sometimes a whole floor works late
    const lit = step(mix(tag.x.mul(53).fract().mul(0.24).add(0.7), float(0.4), step(0.95, floorLit)), r);
    const q = abs(fract(p).sub(0.5));
    const pane = smoothstep(0.34, 0.27, q.x).mul(smoothstep(0.34, 0.25, q.y));
    const blur = smoothstep(0.25, 0.8, fwidth(p.x).max(fwidth(p.y)));
    const wall = step(abs(n.y), 0.5);
    // from close by: a bar in the middle of the window, a blind somebody pulled half down, deep piers
    const blind = step(fract(p.y).sub(0.18), fract(r.mul(23)).mul(0.9)).mul(0.65).add(0.35);
    const bars = smoothstep(0.012, 0.03, q.x).mul(smoothstep(0.01, 0.025, abs(fract(p.y).sub(0.56))));
    const light = mix(pane.mul(lit).mul(mix(blind.mul(bars), float(0.6), blur)), float(0.06), blur).mul(wall).toVar();
    const relief = mix(mix(float(1.25), float(0.3), pane).mul(smoothstep(0.5, 0.44, q.x).mul(0.45).add(0.55)), float(0.85), blur);
    const tint = mix(vec3(1, 0.62, 0.3), vec3(0.86, 0.92, 1), step(0.86, fract(r.mul(37))));
    const moon = max(dot(n, vec3(0.42, 0.62, -0.55)), 0).mul(0.5).add(max(n.z, 0).mul(0.12)).add(0.16);
    const flood = tag.y.mul(wall).mul(mix(float(0.75), float(0.35), hash(cell.x.add(tag.x.mul(311)).floor())));
    const own = vec3(0.075, 0.085, 0.115).mul(moon).mul(mix(float(1), relief, wall))
      .add(vec3(0.16, 0.2, 0.28).mul(step(0.5, n.y)).mul(0.5))
      .add(tint.mul(light).mul(fract(r.mul(91)).mul(0.62).add(0.12)))
      .add(vec3(1, 0.8, 0.56).mul(flood));
    const d = length(world.sub(cameraPosition));
    const low = exp(world.y.max(0).mul(-0.011)).mul(1.5).add(0.7);
    const haze = clamp(float(1).sub(exp(d.mul(-0.00155).mul(low).mul(space.storm.mul(space.storm).mul(2.2).add(0.96)))), 0, 1);
    // the city lights its own mist from below
    const mist = space.fogColor.mul(1.05).add(vec3(0.06, 0.036, 0.02).mul(exp(world.y.max(0).mul(-0.012))));
    return vec4(mix(own.add(space.flash.mul(0.05)), mist, haze), 1);
  })();
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
