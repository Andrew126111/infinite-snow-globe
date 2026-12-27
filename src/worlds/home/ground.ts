import * as THREE from 'three/webgpu';
import { clamp, smoothstep } from '../../core/math';
import { type N, Fn, abs, attribute, cameraPosition, clamp as nclamp, dot, float, fract, length, mix, normalMap, normalWorld, normalize, positionWorld, pow, smoothstep as sstep, step, texture, uv, varying, vec2, vec3, vec4 } from '../../core/tsl';
import type { TextureSet } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { CARS, clearedAt, DOME, DOOR, FIR, groundAt, HOUSE, HOUSES, LAMPS, SNOWMAN, TREES, UMBRELLA, WINDOW } from './plan';
import type { HomeSpace } from './space';

/** The square of ground the light picture covers. */
const MAP = { x: -93, z: -57, size: 114, n: 512 } as const;
/** Colours in the picture are stored as square roots of light / this. */
const FULL = 5;

interface Post { x: number; z: number; r: number; h: number }
/** What throws a shadow on the snow: round things of some height. */
const POSTS: Post[] = [
  ...TREES.map(([x, z, s]) => ({ x, z, r: 0.13 * s, h: 6 })),
  { x: SNOWMAN.x, z: SNOWMAN.z, r: 0.46, h: 1.75 }, { x: FIR.x, z: FIR.z, r: 1.3, h: 4.4 }, { x: UMBRELLA.x, z: UMBRELLA.z, r: 0.35, h: 1.9 },
  ...CARS.flatMap(([x, z]) => [-1.3, 0, 1.3].map((d) => ({ x, z: z + d, r: 0.85, h: d ? 1 : 1.5 }))),
];

/**
 * Works out once where lamps and windows shine on the snow and where they are in the way of each
 * other, and keeps it as a picture. That gives long soft shadows of trees and cars for free.
 */
async function lightPicture(breathe: () => Promise<void>): Promise<THREE.DataTexture> {
  const { n, size } = MAP;
  const light = new Float32Array(n * n * 3);
  const open = new Float32Array(n * n).fill(1);
  const step1 = size / n;
  const near = (x: number, z: number, r: number, f: (i: number, px: number, pz: number) => void): void => {
    const i0 = Math.max(0, Math.floor((x - r - MAP.x) / step1)), i1 = Math.min(n - 1, Math.ceil((x + r - MAP.x) / step1));
    const j0 = Math.max(0, Math.floor((z - r - MAP.z) / step1)), j1 = Math.min(n - 1, Math.ceil((z + r - MAP.z) / step1));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * n + i, MAP.x + (i + 0.5) * step1, MAP.z + (j + 0.5) * step1);
  };
  for (const l of LAMPS) {
    const lx = l.x + (l.x < 0 ? 1.1 : -1.1), ly = l.y - 0.1;
    const blockers = POSTS.filter((p) => Math.hypot(p.x - lx, p.z - l.z) < 20);
    // in strips, so no step takes long
    for (let strip = -18; strip < 18; strip += 3) {
      near(lx, l.z, 18, (i, px, pz) => {
        if (pz < l.z + strip || pz >= l.z + strip + 3) return;
        const dx = lx - px, dz = l.z - pz, d2 = dx * dx + dz * dz;
        const all = d2 + (ly - 0.3) ** 2;
        let k = ((11 * (ly - 0.3)) / Math.sqrt(all) / (all + 1.5)) * smoothstep(18, 12, Math.sqrt(d2));
        if (k < 0.002) return;
        for (const b of blockers) {
          const t = ((b.x - px) * dx + (b.z - pz) * dz) / Math.max(d2, 0.01);
          if (t <= 0.02 || t >= 1) continue;
          const off = Math.hypot(px + dx * t - b.x, pz + dz * t - b.z);
          const high = 0.3 + (ly - 0.3) * t;
          const soft = 0.06 + t * Math.sqrt(d2) * 0.045;
          k *= 1 - 0.86 * smoothstep(b.r + soft, b.r - soft * 0.5, off) * smoothstep(b.h + 0.3, b.h - 0.15, high);
        }
        light[i * 3]! += k; light[i * 3 + 1]! += k * 0.56; light[i * 3 + 2]! += k * 0.24;
      });
      await breathe();
    }
  }
  // windows: warm patches in front of every house
  const panes: [number, number, number, number, number][] = [];
  for (const h of HOUSES) if (h.near) for (const [a, y, k] of [[-0.27, 1.9, 1.3], [0.27, 1.9, 1.3], [0, 2, 0.9]] as const) panes.push([h.x + 0.1 * h.face, h.z + a * h.wide, h.face, y, k * (0.6 + ((h.seed * 7) % 5) * 0.14)]);
  panes.push([HOUSE.front, 1.45, 1, 2, 3], [HOUSE.front, WINDOW.z, 1, 4.6, 2.6], [HOUSE.front, DOOR.z, 1, 1.6, 2.2]);
  for (const [x, z, face, y, k] of panes) {
    near(x, z, 9, (i, px, pz) => {
      const out = (px - x) * face;
      if (out <= 0.05) return;
      const d2 = out * out + (pz - z) ** 2 + y * y;
      const e = (k * 1.5 * out * y) / (d2 * d2) * 2.4 * smoothstep(9, 5, Math.sqrt(d2));
      light[i * 3]! += e; light[i * 3 + 1]! += e * 0.55; light[i * 3 + 2]! += e * 0.22;
    });
    await breathe();
  }
  // lights on the fir
  near(FIR.x, FIR.z, 5, (i, px, pz) => {
    const d = Math.hypot(px - FIR.x, pz - FIR.z);
    const e = 0.8 * Math.exp(-(((d - 1.2) / 1.5) ** 2));
    light[i * 3]! += e; light[i * 3 + 1]! += e * 0.5; light[i * 3 + 2]! += e * 0.2;
  });
  // the sky is hidden close to things
  for (const p of POSTS) {
    near(p.x, p.z, p.r + 1.2, (i, px, pz) => { open[i]! *= 1 - 0.55 * smoothstep(p.r + 0.9, p.r * 0.6, Math.hypot(px - p.x, pz - p.z)); });
    await breathe();
  }
  await breathe();
  for (const h of [...HOUSES, { x: HOUSE.front, z: 0, face: 1 as const, wide: 8.2, deep: 9.4 }]) {
    const cx = h.x - (h.face * h.deep) / 2;
    near(cx, h.z, 9, (i, px, pz) => {
      const d = Math.hypot(Math.max(Math.abs(px - cx) - h.deep / 2, 0), Math.max(Math.abs(pz - h.z) - h.wide / 2, 0));
      open[i]! *= 1 - 0.6 * Math.exp(-d / 1.1);
    });
    await breathe();
  }
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = j * n; i < (j + 1) * n; i++) {
      for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.min(255, Math.sqrt(light[i * 3 + c]! / FULL) * 255);
      data[i * 4 + 3] = clamp(open[i]!) * 255;
    }
    if (j % 24 === 0) await breathe();
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Snow, road and dug paths, pulled up against the glass at the edge of the world. */
export async function ground(space: HomeSpace, snow: TextureSet, breathe: () => Promise<void>, low: boolean): Promise<{ mesh: THREE.Mesh; picture: THREE.DataTexture }> {
  const picture = await lightPicture(breathe);
  // fine lines where you walk, wide ones behind the houses
  const xs: number[] = [];
  for (let x = -92.5; x < 20.2; x += x > -9.4 && x < 9 ? (low ? 0.4 : 0.22) : x > -20 ? 0.7 : x > -48 && x < -40 ? 0.6 : 1.8) xs.push(x);
  const zs: number[] = [];
  for (let z = -56; z <= 56; z += Math.abs(z) < 14 ? (low ? 0.6 : 0.3) : Math.abs(z) < 34 ? 0.7 : 1.4) zs.push(z);
  const nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3), wear = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let x = xs[i]!, z = zs[j]!;
      const d = Math.hypot(x - DOME.centre.x, z - DOME.centre.z), most = DOME.radius - 0.5;
      if (d > most) [x, z] = [DOME.centre.x + ((x - DOME.centre.x) * most) / d, DOME.centre.z + ((z - DOME.centre.z) * most) / d];
      const k = (j * nx + i) * 3;
      // nothing may poke through the floors of our house
      const inside = x < HOUSE.front - 0.05 && x > HOUSE.back + 0.05 && Math.abs(z) < 4.05;
      pos[k] = x; pos[k + 1] = inside ? -0.3 : groundAt(x, z); pos[k + 2] = z;
      wear[j * nx + i] = clearedAt(x, z);
    }
    if (j % 6 === 0) await breathe();
  }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
    if (j % 40 === 0) await breathe();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('wear', new THREE.BufferAttribute(wear, 1));
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: nx * nz * 2 }, (_, i) => pos[(i >> 1) * 3 + (i & 1 ? 2 : 0)]!), 2));
  g.setIndex(idx);
  await breathe();
  g.computeVertexNormals();
  await breathe();

  const m = new THREE.MeshStandardNodeMaterial();
  const p = positionWorld;
  const w = varying(attribute('wear', 'float'));
  const st = uv().div(2.1);
  const scan = texture(snow.map, st).rgb;
  const wob = noise(vec2(p.z.mul(0.02), 0.3)).r.sub(0.5).mul(0.5);
  // two lanes of tyre tracks pressed into the road, brown with grit
  const lane = abs(abs(p.x.add(wob)).sub(1.5));
  const wheel = sstep(0.2, 0.08, abs(lane.sub(0.72)));
  const road = sstep(3.5, 3.0, abs(p.x));
  const track = wheel.mul(road).mul(noise(vec2(p.x.mul(0.7), p.z.mul(0.06))).g.mul(1.5)).clamp(0, 1);
  const tread = step(0.5, fract(p.z.mul(9).add(abs(fract(p.x.mul(8)).sub(0.5)).mul(2)))).mul(track);
  // footprints along the pavements and to the doors
  const foot = vec2(p.x.mul(1.3), p.z.mul(1.6));
  const prints = sstep(0.62, 0.8, noise(foot.mul(0.31)).a).mul(w).mul(road.oneMinus());
  const cloud = noise(p.xz.mul(0.07)).r;
  const grit = noise(p.xz.mul(0.9)).g;
  let albedo: N = mix(vec3(0.78, 0.82, 0.89), scan.mul(vec3(0.95, 0.98, 1.05)), 0.5).mul(cloud.mul(0.16).add(0.88));
  albedo = mix(albedo, vec3(0.42, 0.4, 0.39).mul(grit.mul(0.6).add(0.65)), w.mul(0.42));
  albedo = mix(albedo, vec3(0.13, 0.115, 0.105).mul(grit.add(0.5)), track.mul(0.72));
  albedo = albedo.mul(prints.mul(-0.35).add(1)).mul(tread.mul(-0.22).add(1));
  const map = texture(picture, vec2(p.x.sub(MAP.x), p.z.sub(MAP.z)).div(MAP.size));
  const warm = map.rgb.mul(map.rgb).mul(FULL);
  m.lightsNode = space.outdoors;
  m.normalNode = normalMap(texture(snow.normal, st), vec2(0.8));
  m.roughnessNode = mix(float(0.92), float(0.5), track.mul(0.8));
  m.colorNode = vec4(albedo.mul(map.a.mul(0.6).add(0.4)), 1);
  m.emissiveNode = Fn(() => {
    const n = normalWorld.toVar();
    const bump = noise(p.xz.mul(0.6)).g.sub(0.5).mul(0.9).add(1).mul(n.y.mul(0.4).add(0.6)).add(dot(n, normalize(vec3(0.3, 0, 0.5))).mul(0.35));
    const sky = space.outdoor(p, n, albedo, float(0), map.a, false);
    const v = normalize(cameraPosition.sub(p));
    // single crystals that happen to face you
    const grain = noise(p.xz.mul(7.3).add(v.xz.mul(0.07))).b;
    const glint = step(0.988, grain).mul(sstep(26, 6, length(cameraPosition.sub(p)))).mul(w.oneMinus());
    const wetness = pow(nclamp(n.y, 0, 1), 4).mul(track).mul(0.3).mul(sstep(0.35, 0.65, grit));
    return sky.add(albedo.mul(warm).mul(bump)).add(warm.mul(glint.mul(2.2).add(wetness))).add(vec3(0.1, 0.13, 0.2).mul(glint).mul(0.7));
  })();
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'ground';
  return { mesh, picture };
}
