import * as THREE from 'three/webgpu';
import { type N, Fn, attribute, exp, float, floor, fract, normalWorld, positionLocal, positionWorld, smoothstep, varying, vec3 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import { Mass, type Paint, type V3 } from './mass';
import { BRIDGE, bridgeX, WATER } from './plan';
import type { RiverSpace } from './space';

const RED: Paint = { color: 0x9c2a14, glow: 0.6 };
const PALE: Paint = { color: 0xa9adb0 };
const DECK: Paint = { color: 0x4d4f52 };
const CABLE: Paint = { color: 0x59605f };

/**
 * Qiansimen bridge: trains run inside a red steel truss, cars on top of it, and one tower like the eye
 * of a needle holds nine pairs of cables in a single row along the middle.
 */
export function bridge(space: RiverSpace): THREE.Mesh {
  const m = new Mass();
  const { deck, truss, south, north, tower, top } = BRIDGE;
  const low = deck - truss;
  const panel = 16;
  const n = Math.round((north - south) / panel);
  const at = (side: number, y: number, z: number): V3 => [bridgeX(z) + side, y, z];
  for (let i = 0; i < n; i++) {
    const z0 = south + ((north - south) * i) / n, z1 = south + ((north - south) * (i + 1)) / n, zm = (z0 + z1) / 2;
    m.bar(DECK, at(0, deck - 0.6, z0), at(0, deck - 0.6, z1), 24, 1.2);
    m.bar(DECK, at(0, low + 0.3, z0), at(0, low + 0.3, z1), 14, 0.7);
    for (const s of [-7.2, 7.2]) {
      m.bar(RED, at(s, low, z0), at(s, low, z1), 1.1, 1.3);
      m.bar(RED, at(s, deck - 1.6, z0), at(s, deck - 1.6, z1), 1.0, 1.1);
      m.bar(RED, at(s, low, z0), at(s, deck - 1.6, zm), 0.75);
      m.bar(RED, at(s, deck - 1.6, zm), at(s, low, z1), 0.75);
    }
    for (const s of [-11.9, 11.9]) {
      m.bar(PALE, at(s, deck + 1.05, z0), at(s, deck + 1.05, z1), 0.16);
      m.bar({ color: 0xffe2b0, glow: 1.6 }, at(s * 1.01, deck - 0.75, z0), at(s * 1.01, deck - 0.75, z1), 0.16);
      if (i % 2 === 0) {
        m.bar(PALE, at(s * 0.94, deck, zm), at(s * 0.94, deck + 9, zm), 0.2);
        m.box({ color: 0xffd9a0, glow: 5 }, bridgeX(zm) + s * 0.86 - 0.5, deck + 8.9, zm - 0.25, bridgeX(zm) + s * 0.86 + 0.5, deck + 9.1, zm + 0.25);
      }
    }
  }
  // a train of the metro line inside the truss
  const t0 = 60;
  for (let c = 0; c < 6; c++) {
    const [a, b] = [t0 + c * 19.6, t0 + c * 19.6 + 19];
    m.bar({ color: 0x8c9096 }, at(-2.4, low + 2.6, a), at(-2.4, low + 2.6, b), 2.9, 3.6);
    m.bar({ color: 0xffe6bd, glow: 1.1 }, at(-2.4, low + 3.1, a + 0.7), at(-2.4, low + 3.1, b - 0.7), 2.96, 0.9);
  }
  for (const z of BRIDGE.piers) {
    const x = bridgeX(z);
    m.box(PALE, x - 6, WATER - 14, z - 2.6, x + 6, low, z + 2.6, 'b');
    m.box(PALE, x - 8, low - 3, z - 3, x + 8, low, z + 3);
  }
  // the tower: a hull on the water, two legs that open round the deck and close again, points at the top
  const X = bridgeX(tower);
  const levels = 34;
  const half = (y: number): number => {
    const k = (y - 6) / (top - 6);
    return y < 6 ? 0 : 15.5 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(k, 0.62))), 0.8) + 1.1 * k;
  };
  const leg = (y: number): readonly [number, number] => {
    const k = Math.max(0, (y - WATER) / (top - WATER));
    return [5.4 * (1 - k) + 1.5, 6.5 * (1 - k) + 2.4];
  };
  for (const s of [-1, 1])
    for (let i = 0; i < levels; i++) {
      const [y0, y1] = [i, i + 1].map((k) => WATER - 13 + ((top + 13 - WATER) * k) / levels) as [number, number];
      const ring = (y: number): V3[] => {
        const [w, d] = leg(y);
        const inner = X + s * Math.max(0, half(y) - 0.2), outer = X + s * (half(y) + w * (y < 6 ? 1.9 : 1.25));
        return [[inner, y, tower - d], [outer, y, tower - d * 0.55], [outer, y, tower + d * 0.55], [inner, y, tower + d]];
      };
      const [a, b] = [ring(y0), ring(y1)];
      for (let k = 0; k < 4; k++) {
        const q = (k + 1) % 4;
        const out: V3 = k === 0 ? [s * 0.4, 0, -1] : k === 1 ? [s, 0, 0] : k === 2 ? [s * 0.4, 0, 1] : [-s, 0, 0];
        m.quad(a[k]!, a[q]!, b[q]!, b[k]!, [[0, 0], [1, 0], [1, 1], [0, 1]], [0.42, 0.44, 0.45, 0.35], out);
      }
    }
  for (let i = 0; i < 9; i++) {
    const y = 92 + i * 5.4;
    const out = 34 + i * 14.5;
    for (const s of [-1, 1]) {
      m.bar(CABLE, at(0, y, tower), at(0, deck + 0.4, tower + s * out), 0.34);
      m.bar(CABLE, at(0.9, y, tower), at(0.9, deck + 0.4, tower + s * out), 0.34);
    }
  }
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const tag = varying(attribute('tag', 'vec4'));
  const p = positionWorld;
  const glow = floor(tag.w.add(0.002)).div(10);
  const stain = noise(p.zy.div(23)).r.mul(0.5).add(0.6);
  // white lamps at the deck wash the tower; warm ones inside the truss light the red steel from below
  const tall = smoothstep(0.38, 0.42, tag.g).mul(smoothstep(0.3, 0.36, fract(tag.w)));
  const wash = exp(p.y.sub(BRIDGE.deck + 2).abs().mul(-0.021)).mul(normalWorld.z.abs().mul(0.5).add(0.55)).mul(0.5);
  const inTruss = smoothstep(low - 2, low + 1, p.y).mul(smoothstep(deck + 0.5, deck - 2, p.y)).mul(tall.oneMinus());
  const lampsAlong = smoothstep(0.9, 0.1, fract(p.z.div(panel)).sub(0.5).abs().mul(2)).mul(0.7).add(0.3);
  space.finish(mat, {
    albedo: tag.rgb.mul(stain), rough: float(0.5),
    extra: tag.rgb.mul(glow).mul(lampsAlong.mul(0.6).add(0.5)).add(tag.rgb.mul(vec3(0.86, 0.94, 1)).mul(wash).mul(tall)).add(tag.rgb.mul(vec3(1, 0.42, 0.13)).mul(inTruss).mul(exp(p.y.sub(low).mul(-0.13))).mul(lampsAlong).mul(1.5)),
  });
  mat.positionNode = Fn((): N => {
    // the part beyond the glass grows across the river as the globe opens
    const q = positionLocal;
    const up = space.grown(q);
    return vec3(q.x, q.y.mul(up).sub(up.oneMinus().mul(70)), q.z);
  })();
  const mesh = new THREE.Mesh(m.geometry(), mat);
  mesh.frustumCulled = false;
  mesh.name = 'bridge';
  return mesh;
}
