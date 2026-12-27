import * as THREE from 'three/webgpu';
import { breathe } from '../../core/slices';
import { rng } from '../../core/math';
import type { AssetScope } from '../../materials/assets';
import { noise } from '../../materials/noise';
import {
  type N, Fn, abs, attribute, float, fract, hash, instanceIndex, length, mix, positionLocal, sin, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4, normalMap,
  cameraPosition, max, normalLocal, pow, varyingProperty,
} from '../../core/tsl';
import { CROSSING } from './buildings';
import { windowGlass } from './materials';
import { Mesher } from './mesher';
import { STREET, type StreetSpace } from './space';
import { stretches } from './stretches';
import { GLOW } from '../../materials/glow';

/** Scanned model placed many times, shaded with the street's own light. */
export async function placed(
  scope: AssetScope, space: StreetSpace, id: string, matrices: THREE.Matrix4[],
  o: { pick?: (name: string) => boolean; recentre?: THREE.Vector3; snow?: number; drowned?: boolean; emissive?: (materialName: string) => N | null; tint?: THREE.ColorRepresentation; far?: boolean },
): Promise<THREE.Group> {
  const model = await scope.model(id);
  const group = new THREE.Group();
  const tint = new THREE.Color(o.tint ?? 0xffffff);
  model.traverse((c) => {
    const mesh = c as THREE.Mesh;
    if (!mesh.isMesh) return;
    // GLTF meshes with several materials arrive as child meshes; the part name is on the parent then
    if (o.pick && !o.pick(mesh.name) && !o.pick(mesh.parent?.name ?? '')) return;
    const old = mesh.material as THREE.MeshStandardMaterial;
    const m = new THREE.MeshStandardNodeMaterial();
    const glow = o.emissive?.(old.name) ?? null;
    const albedo = (old.map ? texture(old.map).rgb : vec3(0.3)).mul(tint);
    if (old.normalMap) m.normalNode = normalMap(texture(old.normalMap));
    const cover = o.drowned ? space.snowCover(float(1)) : space.snowCover(float(o.snow ?? 1));
    const settled = o.drowned ? vec3(0.19, 0.19, 0.14) : vec3(0.76, 0.82, 0.9);
    const growth = o.drowned ? smoothstep(0.38, 0.62, noise(space.flat.xy.add(space.flat.zz).mul(0.23)).r) : float(0);
    space.finish(m, {
      albedo: mix(mix(albedo, vec3(0.07, 0.085, 0.04), growth.mul(0.85)), settled, cover),
      rough: mix(old.roughnessMap ? texture(old.roughnessMap).g : float(0.6), float(0.8), cover),
      far: o.far ?? false,
      ...(glow ? { extra: glow } : {}),
      // snow has thickness: raise what faces up
      move: (p) => p.add(vec3(0, smoothstep(0.5, 0.9, normalLocal.y).mul(o.snow ?? 1).mul(o.drowned ? 0.01 : 0.055), 0)),
    });
    const inst = new THREE.InstancedMesh(mesh.geometry, m, matrices.length);
    const world = mesh.matrixWorld;
    const back = new THREE.Matrix4().makeTranslation((o.recentre ?? new THREE.Vector3()).clone().negate());
    matrices.forEach((mat, i) => inst.setMatrixAt(i, mat.clone().multiply(back).multiply(world)));
    inst.frustumCulled = false;
    inst.castShadow = inst.receiveShadow = true;
    group.add(inst);
  });
  await breathe();
  return group;
}

const at = (x: number, y: number, z: number, ry = 0, s = 1): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s));

/** Row number and side of every street lamp between two z values. */
export function lampRows(z0: number, z1: number): { side: -1 | 1; row: number; z: number }[] {
  const out: { side: -1 | 1; row: number; z: number }[] = [];
  for (const side of [-1, 1] as const) {
    const shift = side < 0 ? 0 : STREET.lampGap / 2;
    for (let row = Math.ceil((z0 - shift) / STREET.lampGap); row * STREET.lampGap + shift <= z1; row++) out.push({ side, row, z: row * STREET.lampGap + shift });
  }
  return out;
}

export async function lamps(scope: AssetScope, space: StreetSpace, drowned: boolean): Promise<{ core: THREE.Group; far: THREE.Group }> {
  const build = async (z0: number, z1: number, far: boolean): Promise<THREE.Group> => {
    const rows = lampRows(z0, z1).filter((r) => Math.abs(r.z - CROSSING.z) > 4 || !far);
    const dead = space.deadLamp;
    const mine = step(abs(space.flat.z.sub(dead.x.mul(STREET.lampGap).add(dead.y.greaterThan(0).select(STREET.lampGap / 2, 0)))), 1.5).mul(space.flat.x.mul(dead.y).greaterThan(0));
    const alive = space.lampOn(mine);
    const g = await placed(scope, space, 'street_lamp_01', rows.map((r) => at(r.side * STREET.lampX, STREET.kerb, r.z, r.side < 0 ? 0 : Math.PI, 1.3)), {
      drowned, far,
      snow: 0.9,
      emissive: (name) => (name.endsWith('glass') ? space.lampColor.mul(space.lampPower).mul(alive).mul(drowned ? 5 : 11) : null),
    });
    // light caught by the snow in the air around each lantern
    const halo = new THREE.SpriteNodeMaterial(GLOW);
    const m = new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => [r.side * STREET.lampX, STREET.lampHeight + 0.05, r.z])), 3);
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('spot', m);
    const spot = attribute('spot', 'vec3');
    halo.fog = false;
    halo.positionNode = space.bendPoint(spot);
    halo.scaleNode = vec2(float(6.4).mul(space.storm.mul(0.5).add(0.85)));
    halo.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      const glow = float(0.0125).div(d.mul(d).add(0.012)).sub(0.012).max(0);
      const off = space.lampOn(step(abs(spot.z.sub(dead.x.mul(STREET.lampGap).add(dead.y.greaterThan(0).select(STREET.lampGap / 2, 0)))), 1).mul(spot.x.mul(dead.y).greaterThan(0)));
      const away = length(spot.sub(cameraPosition)).sub(space.fogStart);
      const hide = (far ? space.grown(length(spot.xz)) : float(1)).mul(smoothstep(150, 20, away));
      return vec4(space.lampColor.mul(glow).mul(space.lampPower).mul(off).mul(hide).mul(space.storm.mul(0.7).add(0.5)).mul(smoothstep(1, 0.6, d)), 1);
    })();
    const s = new THREE.Mesh(geo, halo);
    (s as unknown as { count: number }).count = rows.length;
    s.frustumCulled = false;
    s.renderOrder = 6;
    if (halo.isSpriteNodeMaterial) g.add(s);
    return g;
  };
  return { core: await build(-STREET.core - 2, STREET.core + 2, false), far: await build(STREET.zFar + 40, -STREET.core - 2.1, true) };
}

/** Parked cars under covers, hydrants, bins: the clutter that makes a street a street. */
export async function clutter(scope: AssetScope, space: StreetSpace, drowned: boolean, free: (side: number, z: number) => boolean = () => true): Promise<{ core: THREE.Group; far: THREE.Group; cars: THREE.Vector3[] }> {
  const random = rng(31);
  const cars: THREE.Vector3[] = [];
  const carsCore: THREE.Matrix4[] = [];
  const carsFar: THREE.Matrix4[] = [];
  for (const side of [-1, 1]) {
    for (let z = 24; z > -260; z -= 5.6 + random() * 5) {
      if (random() < 0.45 || Math.abs(z - CROSSING.z) < 10 || Math.abs(z) < 3) continue;
      const m = at(side * 3.98 + (random() - 0.5) * 0.14, 0.02, z, (side < 0 ? 0 : Math.PI) + (random() - 0.5) * 0.05, 0.96 + random() * 0.08);
      if (!free(side, z)) continue;
      cars.push(new THREE.Vector3(side * 3.98, 0.9, z));
      (z > -STREET.core ? carsCore : carsFar).push(m);
    }
  }
  const small = (n: number, from: number, to: number, x: number): THREE.Matrix4[] =>
    Array.from({ length: n }, () => at((random() < 0.5 ? -1 : 1) * (x + random() * 0.12), STREET.kerb, from + (to - from) * random(), random() * 6, 1));
  const tint = drowned ? 0x8a9a86 : new THREE.Color(1.7, 1.75, 1.9);
  const core = new THREE.Group();
  const far = new THREE.Group();
  // daylight never gets under a car, and neither does lamp light
  const shade = (list: THREE.Matrix4[], isFar: boolean): THREE.InstancedMesh => {
    const geo = new THREE.PlaneGeometry(2.5, 5).rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    m.positionNode = space.vertex();
    m.fog = false;
    m.colorNode = Fn(() => {
      if (isFar) space.cutOff();
      const q = abs(uv().sub(0.5)).mul(2);
      const inside = smoothstep(1, 0.55, q.x).mul(smoothstep(1, 0.72, q.y));
      return vec4(vec3(0.008, 0.009, 0.014), inside.mul(0.86));
    })();
    const mesh = new THREE.InstancedMesh(geo, m, list.length);
    list.forEach((t, i) => mesh.setMatrixAt(i, t.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.1, 0))));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    return mesh;
  };
  core.add(shade(carsCore, false));
  far.add(shade(carsFar, true));
  core.add(await placed(scope, space, 'covered_car', carsCore, { drowned, snow: 1.6, tint }));
  far.add(await placed(scope, space, 'covered_car', carsFar, { drowned, snow: 1.6, tint, far: true }));
  const hydrant = { drowned, pick: (n: string) => n.startsWith('fire_hydrant') && !n.includes('aged'), recentre: new THREE.Vector3(-0.3, 0, 0) };
  core.add(await placed(scope, space, 'fire_hydrant', small(2, -20, 20, 5.55), hydrant));
  far.add(await placed(scope, space, 'fire_hydrant', small(6, -240, -34, 5.55), { ...hydrant, far: true }));
  const bin = { drowned, pick: (n: string) => n === 'metal_trash_can' || n.startsWith('metal_trash_can_handle'), recentre: new THREE.Vector3(0.5, 0, 0) };
  core.add(await placed(scope, space, 'metal_trash_can', small(5, -26, 26, 8.05), bin));
  far.add(await placed(scope, space, 'metal_trash_can', small(18, -250, -34, 8.05), { ...bin, far: true }));
  return { core, far, cars };
}

/** Bare trees with snow along every branch, overhead wires, traffic lights. */
export async function ironwork(space: StreetSpace, drowned: boolean): Promise<{ core: THREE.Group; far: THREE.Group; signals: THREE.Vector3[]; phase: N }> {
  const random = rng(77);
  const phase = uniform(0);
  const signals: THREE.Vector3[] = [];
  const build = async (part: 'core' | 'far'): Promise<THREE.Group> => {
    const wood = new Mesher();
    const metal = new Mesher();
    const lens = new Mesher();
    const branch = (a: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, level: number): void => {
      // each limb bends as it grows
      let p = a.clone();
      const d = dir.clone();
      const parts = level === 0 ? 4 : 3;
      for (let i = 0; i < parts; i++) {
        const q = p.clone().addScaledVector(d, len / parts);
        wood.rod([p.z, p.y, p.x], [q.z, q.y, q.x], r * (1 - (i / parts) * 0.42), level === 0 ? 8 : level === 1 ? 5 : 3);
        p = q;
        d.x += (random() - 0.5) * 0.34;
        d.z += (random() - 0.5) * 0.34;
        d.y += level === 0 ? 0 : 0.1;
        d.normalize();
        if (level < 3 && (i > 0 || level > 0)) {
          const n = level === 0 ? 2 : level === 2 ? 2 : 1 + Math.floor(random() * 2);
          for (let k = 0; k < n; k++) {
            const turn = random() * 6.28;
            const side = new THREE.Vector3(Math.cos(turn), 0.55 + random() * 0.5, Math.sin(turn)).normalize();
            branch(p, d.clone().lerp(side, 0.62).normalize(), len * (0.52 + random() * 0.2), r * 0.52, level + 1);
          }
        }
      }
    };
    wood.sDir = metal.sDir = lens.sDir = [0, 0, 1];
    wood.oDir = metal.oDir = lens.oDir = [1, 0, 0];
    const from = part === 'core' ? STREET.core - 6 : -STREET.core - 5;
    const to = part === 'core' ? -STREET.core + 4 : -230;
    for (const side of [-1, 1]) for (let z = from; z > to; z -= 13 + random() * 13) if (Math.abs(z - CROSSING.z) > 9) {
      branch(new THREE.Vector3(side * 6.05, 0.1, z), new THREE.Vector3(0, 1, 0), 3.4 + random(), 0.12, 0);
      await breathe();
    }
    // tram wire and the spans that hold it; New York has had neither for a long time
    const z0 = part === 'core' ? 38 : -38;
    const z1 = part === 'core' ? -38 : STREET.zFar + 30;
    if (drowned) for (let z = z0; z > z1; z -= 9.5) {
      const e = Math.max(z1, z - 9.5);
      metal.rod([z, 5.85, 2.35], [(z + e) / 2, 5.74, 2.35], 0.011, 3);
      metal.rod([(z + e) / 2, 5.74, 2.35], [e, 5.85, 2.35], 0.011, 3);
      if (Math.abs(z) < 34 || part === 'far') {
        metal.rod([z, 7.4, -STREET.front], [z, 5.9, 2.35], 0.008, 3);
        metal.rod([z, 5.9, 2.35], [z, 7.1, STREET.front], 0.008, 3);
      }
    }
    if (part === 'far')
      for (const [x, z, face] of [[5.5, CROSSING.z + CROSSING.half + 0.6, 1], [-5.5, CROSSING.z - CROSSING.half - 0.6, -1], [-5.5, CROSSING.z + CROSSING.half + 0.6, 1]] as const) {
        metal.rod([z, 0, x], [z, 3.6, x], 0.06, 8);
        metal.box(z - 0.13, z + 0.13, 2.55, 3.5, x - 0.15, x + 0.15, '');
        signals.push(new THREE.Vector3(x, 3.05, z + face * 0.2));
        for (let k = 0; k < 3; k++) {
          const y = 3.32 - k * 0.29;
          lens.tag = [k, face, 0, 0];
          const zf = z + face * 0.135;
          lens.quad([zf, y - 0.1, x - 0.1], [zf, y - 0.1, x + 0.1], [zf, y + 0.1, x + 0.1], [zf, y + 0.1, x - 0.1], [face, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1]);
          metal.box(zf + (face > 0 ? 0 : -0.14), zf + (face > 0 ? 0.14 : 0), y + 0.1, y + 0.115, x - 0.11, x + 0.11, '');
        }
      }
    const g = new THREE.Group();
    const bark = new THREE.MeshStandardNodeMaterial();
    const cover = space.snowCover(float(1));
    space.finish(bark, {
      albedo: mix(drowned ? vec3(0.05, 0.065, 0.035) : vec3(0.05, 0.04, 0.033).mul(noise(uv().mul(vec2(3, 0.7))).g.add(0.5)), drowned ? vec3(0.16, 0.17, 0.11) : vec3(0.78, 0.84, 0.92), cover),
      rough: float(0.9), far: part === 'far',
    });
    const iron = new THREE.MeshStandardNodeMaterial();
    space.finish(iron, { albedo: mix(vec3(0.022, 0.026, 0.026), drowned ? vec3(0.15, 0.16, 0.1) : vec3(0.76, 0.82, 0.9), cover), rough: float(0.5), far: part === 'far' });
    await breathe();
    for (const [m, mat] of [[wood, bark], [metal, iron]] as const) {
      if (m.empty) continue;
      const mesh = new THREE.Mesh(await m.build(), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(...(part === 'far' ? await stretches(mesh, 40) : [mesh]));
      await breathe();
    }
    if (!lens.empty) {
      const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
      m.positionNode = space.vertex(undefined, false, part === 'far');
      m.colorNode = Fn(() => {
        space.cutOff();
        const tag = attributeTag();
        const d = length(uv().sub(0.5)).mul(2);
        const on = step(abs(phase.sub(tag.x)), 0.4);
        const c = mix(mix(vec3(1, 0.05, 0.02), vec3(1, 0.42, 0.03), step(0.5, tag.x)), vec3(0.05, 1, 0.42), step(1.5, tag.x));
        const cells = noise(uv().mul(0.9)).a.mul(0.6).add(0.5);
        return vec4(c.mul(on.mul(drowned ? 0 : 9).add(0.05)).mul(cells).mul(smoothstep(1, 0.86, d)), 1);
      })();
      g.add(new THREE.Mesh(await lens.build(), m));
    }
    return g;
  };
  const core = await build('core');
  const far = await build('far');
  return { core, far, signals, phase };
}

const attributeTag = (): N => attribute('tag', 'vec4');

/**
 * An old tram with its lights on. The geometry stays at the origin; the vertex shader moves it, so
 * lamp light slides over the bodywork as it passes.
 */
export async function tram(space: StreetSpace, drowned: boolean): Promise<THREE.Group> {
  const g = new THREE.Group();
  const body = new Mesher();
  const cream = new Mesher();
  const dark = new Mesher();
  const glass = new Mesher();
  const lamp = new Mesher();
  const L = 14;
  const half = 1.18;
  const shift = (p: N): N => p.add(vec3(space.tram.x, 0, space.tram.z));
  // The front is at s = 0 and the car runs back to s = -L
  for (const side of [-1, 1] as const) {
    for (const m of [body, cream, dark, glass]) {
      m.origin = [side * half, 0, side > 0 ? 0 : -L];
      m.sDir = [0, 0, side > 0 ? -1 : 1];
      m.oDir = [side, 0, 0];
    }
    body.moulding(0, L, 0.42, 0, [[-0.06, 0], [0, 0.06], [0.015, 0.5], [0, 0.82]], false);
    cream.moulding(0, L, 1.24, 0, [[0, 0], [0.03, 0.02], [0.03, 0.08], [0, 0.1]], false);
    cream.moulding(0, L, 2.42, 0, [[0, 0], [0.02, 0.03], [0, 0.24], [-0.12, 0.46], [-0.42, 0.62], [-half, 0.72]], false);
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * L;
      cream.box(Math.max(0, s - 0.07), Math.min(L, s + 0.07), 1.33, 2.44, -0.05, 0.0, 'k');
      if (i === n) continue;
      const a = s + 0.07;
      const b = ((i + 1) / n) * L - 0.07;
      glass.tag = [((i * 0.37 + (side > 0 ? 0.11 : 0.63)) % 1) * 0.7 + 0.28, drowned ? 0 : 1.55, b - a, 1.08];
      glass.quad([a, 1.35, -0.03], [b, 1.35, -0.03], [b, 2.43, -0.03], [a, 2.43, -0.03], [0, 0, 1], [-(b - a) / 2, 0, (b - a) / 2, 0, (b - a) / 2, 1.08, -(b - a) / 2, 1.08]);
      cream.box(a, b, 2.1, 2.14, -0.03, -0.005, 'k');
    }
    dark.box(0.4, L - 0.4, 0.12, 0.44, -0.3, -0.12, 'k');
    for (const s of [2.6, 4.2, L - 4.2, L - 2.6]) dark.rod([s, 0.34, -0.42], [s, 0.34, -0.2], 0.33, 18);
  }
  // front and back faces, slightly rounded by three facets
  for (const end of [0, 1] as const) {
    for (const m of [body, cream, dark, glass, lamp]) {
      m.origin = [end ? half : -half, 0, end ? -L : 0];
      m.sDir = [end ? -1 : 1, 0, 0];
      m.oDir = [0, 0, end ? -1 : 1];
    }
    const W = half * 2;
    const bow = (s: number): number => 0.32 * Math.sin((s / W) * Math.PI);
    const strips = 8;
    for (let i = 0; i < strips; i++) {
      const a = (i / strips) * W;
      const b = ((i + 1) / strips) * W;
      const nrm = [-(bow(b) - bow(a)) / (b - a), 0, 1] as const;
      const l = Math.hypot(...nrm);
      const nn = [nrm[0] / l, 0, nrm[2] / l] as const;
      const panel = (m: Mesher, y0: number, y1: number): void => m.quad([a, y0, bow(a)], [b, y0, bow(b)], [b, y1, bow(b)], [a, y1, bow(a)], nn, [a, y0, b, y0, b, y1, a, y1]);
      panel(body, 0.42, 1.3);
      if (i > 0 && i < strips - 1) {
        glass.tag = [0.45, drowned ? 0 : 0.5, W, 1.1];
        glass.quad([a, 1.3, bow(a) - 0.02], [b, 1.3, bow(b) - 0.02], [b, 2.36, bow(b) - 0.02], [a, 2.36, bow(a) - 0.02], nn, [a - half, 0, b - half, 0, b - half, 1.06, a - half, 1.06]);
      } else panel(cream, 1.3, 2.36);
      panel(cream, 2.36, 2.95);
      cream.quad([a, 2.95, bow(a)], [b, 2.95, bow(b)], [b, 3.14, -0.5], [a, 3.14, -0.5], [0, 0.9, 0.43], [a, 0, b, 0, b, 0.6, a, 0.6]);
      dark.quad([a, 0.14, bow(a) * 0.9], [b, 0.14, bow(b) * 0.9], [b, 0.44, bow(b)], [a, 0.44, bow(a)], nn, [a, 0, b, 0, b, 0.3, a, 0.3], [0.5, 0.5, 0.8, 0.8]);
    }
    cream.box(half - 0.03, half + 0.03, 1.3, 2.36, 0.27, 0.34, 'k');
    if (!end) {
      // one big headlight and a lit route box
      lamp.tag = [1, 0, 0, 0];
      const disc = 18;
      for (let i = 0; i < disc; i++) {
        const a0 = (i / disc) * 6.2832;
        const a1 = ((i + 1) / disc) * 6.2832;
        const c = (a: number, r: number): [number, number, number] => [half + Math.cos(a) * r, 0.95 + Math.sin(a) * r, 0.37];
        lamp.quad([half, 0.95, 0.38], c(a0, 0.13), c(a1, 0.13), [half, 0.95, 0.38], [0, 0, 1], [0.5, 0.5, 0.5, 0, 0.5, 0, 0.5, 0.5]);
        dark.quad(c(a0, 0.13), c(a0, 0.17), c(a1, 0.17), c(a1, 0.13), [0, 0, 1], [0, 0, 0, 1, 1, 1, 1, 0]);
      }
      lamp.tag = [2, 0, 0, 0];
      lamp.quad([half - 0.5, 2.5, 0.335], [half + 0.5, 2.5, 0.335], [half + 0.5, 2.74, 0.335], [half - 0.5, 2.74, 0.335], [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1]);
    }
  }
  // current collector
  dark.origin = [0, 0, 0];
  dark.sDir = [0, 0, 1];
  dark.oDir = [1, 0, 0];
  for (const x of [-0.45, 0.45]) {
    dark.rod([-6.4, 3.12, x], [-7.6, 4.3, x * 0.8], 0.025, 5);
    dark.rod([-7.6, 4.3, x * 0.8], [-6.6, 5.7, x * 0.9], 0.02, 5);
  }
  dark.rod([-6.6, 5.72, -0.6], [-6.6, 5.72, 0.6], 0.02, 5);
  await breathe();

  const paint = (color: N, rough: number, reflectivity = 0.055): THREE.MeshStandardNodeMaterial => {
    const m = new THREE.MeshStandardNodeMaterial();
    const st = space.flat;
    const salt = smoothstep(1.15, 0.45, st.y.add(noise(vec2(st.z.sub(space.tram.z), st.y).mul(0.4)).r.mul(0.5)).sub(0.2));
    const cover = space.snowCover(float(1));
    const wet = mix(color, drowned ? vec3(0.07, 0.085, 0.045) : vec3(0.3, 0.28, 0.26), salt.mul(0.55).add(drowned ? 0.4 : 0));
    return space.finish(m, { albedo: mix(wet, drowned ? vec3(0.18, 0.18, 0.13) : vec3(0.78, 0.84, 0.92), cover), rough: mix(float(rough), float(0.8), salt.mul(0.7).add(cover).clamp(0, 1)), reflectivity: float(reflectivity), move: shift, far: true, extra: vec3(0) });
  };
  const mats: [Mesher, THREE.Material][] = [
    [body, paint(vec3(0.3, 0.028, 0.022), 0.2)],
    [cream, paint(vec3(0.62, 0.54, 0.38), 0.24)],
    [dark, paint(vec3(0.02, 0.02, 0.022), 0.5)],
    [glass, windowGlass(space, true, drowned, shift)],
  ];
  const lit = new THREE.MeshBasicNodeMaterial();
  lit.positionNode = space.vertex(shift, false, true);
  lit.colorNode = Fn(() => {
    space.cutOff();
    const kind = attributeTag().x;
    const route = step(0.3, noise(uv().mul(vec2(0.7, 0.22))).b).mul(0.35).add(0.65);
    return vec4(mix(vec3(1, 0.86, 0.62).mul(34), vec3(1, 0.72, 0.36).mul(3).mul(route), step(1.5, kind)).mul(space.tram.w), 1);
  })();
  mats.push([lamp, lit]);
  for (const [m, mat] of mats) {
    const mesh = new THREE.Mesh(await m.build(), mat);
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  return g;
}

/** Steam from the ground: puffs that rise, swell, twist and thin out, lit by the nearest lamp. */
export function steamVents(space: StreetSpace, spots: THREE.Vector3[], boost: N): THREE.Mesh {
  const per = 13;
  const geo = new THREE.PlaneGeometry(1, 1);
  const total = spots.length * per;
  const data = new Float32Array(total * 4);
  const random = rng(8);
  spots.forEach((s, i) => {
    for (let k = 0; k < per; k++) data.set([s.x, s.y, s.z, (k + random() * 0.6) / per], (i * per + k) * 4);
  });
  geo.setAttribute('vent', new THREE.InstancedBufferAttribute(data, 4));
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  const vent = attribute('vent', 'vec4');
  const life = fract(space.time.mul(0.115).add(vent.w));
  const seed = hash(instanceIndex.add(50));
  const wind = life.mul(life).mul(space.storm.mul(2.6).add(0.55));
  const p = vent.xyz.add(vec3(sin(seed.mul(30).add(life.mul(5))).mul(life).mul(0.42).add(wind.mul(0.7)), life.mul(4.2).mul(seed.mul(0.4).add(0.8)), sin(seed.mul(80).add(life.mul(4))).mul(life).mul(0.4).add(wind)));
  m.positionNode = space.bendPoint(p);
  m.scaleNode = vec2(life.mul(2.9).add(0.5).mul(boost.mul(0.3).add(1)));
  m.rotationNode = seed.mul(6.28).add(life.mul(seed.sub(0.5)).mul(2.4));
  m.colorNode = Fn(() => {
    const st = uv();
    const d = length(st.sub(0.5)).mul(2);
    const body = noise(st.mul(0.31).add(seed.mul(7)).add(vec2(0, life.mul(0.12)))).r.mul(0.75).add(noise(st.mul(0.9).add(seed.mul(3))).g.mul(0.4));
    const alpha = smoothstep(0.36, 0.85, body.add(d.oneMinus().mul(0.36))).mul(smoothstep(1, 0.35, d));
    const age = smoothstep(0, 0.08, life).mul(smoothstep(1, 0.4, life));
    const near = smoothstep(0.5, 3, length(p.sub(cameraPosition)));
    const light = space.air(p).mul(0.42).add(space.fogColor.mul(1.25));
    return vec4(light, alpha.mul(age).mul(near).mul(space.grown(length(vent.xz).sub(12))).mul(boost.mul(0.3).add(0.42)).clamp(0, 0.85));
  })();
  const mesh = new THREE.Mesh(geo, m);
  (mesh as unknown as { count: number }).count = total;
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return mesh;
}

/**
 * Snow in the air around the camera (or drifting silt, under water).
 *
 * Each flake lives in a box that follows the camera and wraps around, so a limited number of flakes
 * fills an endless street. Nothing is simulated per flake: the position is a formula of time.
 */
export class AirParticles {
  readonly mesh: THREE.Sprite;
  private readonly drift = uniform(new THREE.Vector3());
  private readonly centre = uniform(new THREE.Vector3());
  readonly amount = uniform(1);
  private readonly offset = new THREE.Vector3();
  private readonly box = new THREE.Vector3(34, 20, 40);

  constructor(count: number, private readonly space: StreetSpace, private readonly drowned: boolean, light: (p: N) => N) {
    const box = vec3(this.box.x, this.box.y, this.box.z);
    const i = instanceIndex;
    const seed = vec3(hash(i.add(3)), hash(i.add(40009)), hash(i.add(80021))).toVar();
    const random = hash(i.add(120011));
    const t = space.time;
    const curl = vec3(sin(t.mul(random.mul(0.9).add(0.5)).add(seed.y.mul(50))), sin(t.mul(0.7).add(seed.z.mul(40))).mul(0.4), sin(t.mul(random.mul(0.7).add(0.6)).add(seed.x.mul(60)))).mul(drowned ? 0.14 : float(0.16).add(space.storm.mul(0.34)));
    const raw = seed.mul(box).add(this.drift.mul(random.mul(0.5).add(0.75))).add(curl);
    const p = fract(raw.sub(this.centre).div(box).add(0.5)).sub(0.5).mul(box).add(this.centre).toVar();
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const size = random.mul(random).mul(drowned ? 0.011 : 0.034).add(drowned ? 0.003 : 0.014);
    m.positionNode = Fn(() => space.bendPoint(p))();
    // in a storm the flakes nearest you are bigger clumps
    m.scaleNode = vec2(drowned ? size : size.mul(smoothstep(0.3, 1.4, space.storm).mul(0.7).add(1)));
    m.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      const keep = step(hash(i.add(555)), this.amount);
      const away = length(p.sub(this.centre)).toVar();
      const fadeEdge = smoothstep(17, 12, away).mul(smoothstep(0.12, 0.6, away));
      const outside = step(abs(p.x), STREET.front - 0.05).max(step(24, p.y));
      const above = step(0.02, p.y);
      return vec4(light(p), smoothstep(1, 0.25, d).mul(keep).mul(fadeEdge).mul(outside).mul(above).mul(space.presence).mul(drowned ? 0.55 : 0.92));
    })();
    this.mesh = new THREE.Sprite(m);
    this.mesh.count = count;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }

  update(dt: number, camera: THREE.Vector3): void {
    const s = this.space.storm.value as number;
    if (this.drowned) this.offset.add(new THREE.Vector3(0.05 + s * 1.1, 0.02, 0.09 + s * 1.7).multiplyScalar(dt));
    else this.offset.add(new THREE.Vector3(0.25 + s * s * 5.4, -(0.75 + s * 1.7), 0.35 + s * s * 8.5).multiplyScalar(dt));
    this.drift.value.copy(this.offset);
    this.centre.value.copy(camera);
    this.amount.value = this.drowned ? 0.8 : Math.min(1, 0.34 + s * 0.85);
  }
}

/**
 * A blizzard: curtains of snow whirling round you, one inside the other.
 *
 * Single flakes cannot fill the air without millions of them, so far flakes are painted on
 * cylinders around the camera. They turn at different speeds and are lit by the street lamps.
 */
export function blizzard(space: StreetSpace, light: (p: N) => N): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 48, 6, true);
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false });
  m.fog = false;
  const shell = float(instanceIndex);
  const r = pow(1.75, shell).mul(2.6);
  const at = varyingProperty('vec3', 'vBlizzard');
  m.positionNode = Fn(() => {
    const p = positionLocal.mul(vec3(r, r.mul(2.6), r)).add(vec3(cameraPosition.x, cameraPosition.y, cameraPosition.z));
    at.assign(p);
    return p;
  })();
  m.colorNode = Fn(() => {
    const st = uv();
    const t = space.time;
    const fast = shell.mul(-0.028).add(0.2);
    const around = st.x.mul(7).add(t.mul(fast)).add(shell.mul(0.37)); // whole number of repeats, so no seam
    const up = st.y.mul(2.8).add(t.mul(0.16)).add(sin(st.x.mul(6.2832).add(t.mul(0.4))).mul(0.12));
    const flakes = smoothstep(0.17, 0.05, noise(vec2(around, up.mul(2))).a).add(smoothstep(0.12, 0.03, noise(vec2(around.mul(2).add(0.3), up.mul(3.1))).a).mul(0.7));
    const gust = smoothstep(0.36, 0.72, noise(vec2(around.mul(0.25), up.mul(0.3).add(t.mul(0.05)))).r);
    const strength = smoothstep(0.35, 1.3, space.storm).mul(space.presence);
    const veil = gust.mul(0.2).add(flakes.mul(gust.mul(0.7).add(0.3)).mul(0.75));
    const ends = smoothstep(0, 0.2, st.y).mul(smoothstep(1, 0.8, st.y));
    const inStreet = step(abs(at.x), STREET.front);
    return vec4(light(at), veil.mul(strength).mul(ends).mul(max(inStreet, step(24, at.y))).min(0.95));
  })();
  const mesh = new THREE.Mesh(geo, m);
  (mesh as unknown as { count: number }).count = 5;
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return mesh;
}

/** Night sky, or the surface seen from the bottom of the sea. */
export function skyDome(color: (dir: N) => N, presence: N): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false });
  m.colorNode = vec4(color(positionLocal.normalize()), presence);
  m.fog = false;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), m);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

