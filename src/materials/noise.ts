import * as THREE from 'three/webgpu';
import { rng } from '../core/math';
import { type N, texture } from '../core/tsl';

const SIZE = 256;

/** Tileable gradient noise on a wrapping grid, summed over octaves. */
function fbm(size: number, cells: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o;
    const random = rng(seed + o * 97);
    const angles = Float32Array.from({ length: n * n }, () => random() * Math.PI * 2);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n;
        const fy = (y / size) * n;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const u = fx - ix;
        const v = fy - iy;
        const g = (cx: number, cy: number): number => {
          const a = angles[((iy + cy) % n) * n + ((ix + cx) % n)]!;
          return Math.cos(a) * (u - cx) + Math.sin(a) * (v - cy);
        };
        const su = u * u * u * (u * (u * 6 - 15) + 10);
        const sv = v * v * v * (v * (v * 6 - 15) + 10);
        const top = g(0, 0) + (g(1, 0) - g(0, 0)) * su;
        const bot = g(0, 1) + (g(1, 1) - g(0, 1)) * su;
        out[y * size + x]! += (top + (bot - top) * sv) * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i]! / total / 1.1 + 0.5;
  return out;
}

/** Tileable distance to the nearest random point: pebbles, cells, footprints of texture. */
function cellular(size: number, cells: number, seed: number): Float32Array {
  const random = rng(seed);
  const px = Float32Array.from({ length: cells * cells }, random);
  const py = Float32Array.from({ length: cells * cells }, random);
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      let best = 9;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const c = ((iy + dy + cells) % cells) * cells + ((ix + dx + cells) % cells);
          best = Math.min(best, Math.hypot(ix + dx + px[c]! - fx, iy + dy + py[c]! - fy));
        }
      out[y * size + x] = best;
    }
  return out;
}

let shared: THREE.DataTexture | null = null;

/**
 * One 256x256 texture reused by nearly every shader instead of computing noise per pixel:
 * r = soft clouds, g = finer clouds, b = white noise, a = cells.
 */
export function noiseTexture(): THREE.DataTexture {
  if (shared) return shared;
  const r = fbm(SIZE, 4, 5, 1);
  const g = fbm(SIZE, 8, 5, 2);
  const a = cellular(SIZE, 14, 3);
  const white = rng(4);
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = Math.max(0, Math.min(255, r[i]! * 255));
    data[i * 4 + 1] = Math.max(0, Math.min(255, g[i]! * 255));
    data[i * 4 + 2] = white() * 255;
    data[i * 4 + 3] = Math.min(255, a[i]! * 200);
  }
  shared = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  shared.wrapS = shared.wrapT = THREE.RepeatWrapping;
  shared.magFilter = THREE.LinearFilter;
  shared.minFilter = THREE.LinearMipmapLinearFilter;
  shared.generateMipmaps = true;
  shared.anisotropy = 4;
  shared.needsUpdate = true;
  return shared;
}

/** Samples the shared noise. */
export const noise = (st: N): N => texture(noiseTexture(), st);

/** The same lookup on the processor (r and g only): bilinear, wrapping, like the graphics chip at full detail. */
export function noiseAt(u: number, v: number): [number, number] {
  const data = noiseTexture().image.data as Uint8Array;
  const x = u * SIZE - 0.5;
  const y = v * SIZE - 0.5;
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - ix, y - iy];
  const wrap = (i: number): number => ((i % SIZE) + SIZE) % SIZE;
  const get = (i: number, j: number, c: number): number => data[(wrap(iy + j) * SIZE + wrap(ix + i)) * 4 + c]! / 255;
  const mixed = (c: number): number => (get(0, 0, c) * (1 - fx) + get(1, 0, c) * fx) * (1 - fy) + (get(0, 1, c) * (1 - fx) + get(1, 1, c) * fx) * fy;
  return [mixed(0), mixed(1)];
}
