import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { GLOW } from '../../materials/glow';
import { type N, Fn, attribute, float, length, mix, normalLocal, positionLocal, smoothstep, uniform, uv, vec2, vec3, vec4 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import type { Builder } from './masonry';
import { Mesher } from '../street/mesher';
import { AVENUE, groundAt, LAMPS, LANTERN, LANTERNS, LOOSE_TREE, MASTS, POST_HEIGHT, POSTS, terrain, TREES, UNION } from './plan';
import { TOWN } from './town';
import type { CampusSpace } from './space';

/** Everything that stands on the pavement: posts, signals, seat walls, bins, bicycles, fences, a hydrant. */
export async function furniture(b: Builder, rest: () => Promise<void>): Promise<void> {
  const r = rng(51);
  const here = (x: number, z: number): number => {
    const d = Math.hypot(x, z);
    b.begin(d < 46 ? 'core' : 'street', d < 46 ? 0 : d, 1);
    b.world();
    return groundAt(x, z).y;
  };

  for (const l of LANTERNS) {
    await rest();
    const y = here(l.x, l.z) - 0.1;
    const top = LANTERN.height;
    b.m('iron').box(l.x - 0.2, l.x + 0.2, y, y + 0.5, l.z - 0.2, l.z + 0.2, 'b');
    b.rod([l.x, y, l.z], [l.x, y + 1.3, l.z], 0.1, 'iron', 10);
    b.rod([l.x, y + 1.3, l.z], [l.x, top - 0.5, l.z], 0.058, 'iron', 8);
    // swan neck
    let last: readonly [number, number, number] = [l.x, top - 0.5, l.z];
    for (let i = 1; i <= 9; i++) {
      const a = (i / 9) * Math.PI;
      const next = [l.x, top - 0.5 + Math.sin(a) * 0.85 + (i / 9) * 0.35, l.z + l.arm * LANTERN.reach * 0.5 * (1 - Math.cos(a))] as const;
      b.rod(last, next, 0.036, 'iron', 6);
      last = next;
    }
    const [lx, ly, lz] = [l.x, top - 0.15, l.z + l.arm * LANTERN.reach];
    b.drum('iron', lx, lz, 0.3, 0.08, ly - 0.32, ly, 14);
    b.drum('iron', lx, lz, 0.08, 0.05, ly, ly + 0.14, 8);
    b.drum('snow', lx, lz, 0.2, 0.02, ly - 0.12, ly + 0.12, 10);
    b.world();
    const bulb = new THREE.SphereGeometry(0.15, 12, 6).translate(lx, ly - 0.32, lz);
    b.m('bulb').append(bulb);
    // plain banner on two arms, on the side away from the road
    const o = l.z - l.arm * 0.1;
    for (const h of [3.1, 4.75]) b.rod([l.x, y + h, o], [l.x, y + h, o - l.arm * 0.72], 0.018, 'iron', 4);
    // enough pieces for the wind to bend; u in metres from the post, v = which cloth + height on it
    const c = b.m('banner');
    const tone = Math.floor(r() * 3);
    const [cols, rows] = [4, 7];
    for (let i = 0; i < cols; i++)
      for (let k = 0; k < rows; k++) {
        const [u0, u1] = [(0.64 * i) / cols, (0.64 * (i + 1)) / cols];
        const [v0, v1] = [k / rows, (k + 1) / rows];
        const at = (u: number, v: number): readonly [number, number, number] => [l.x, y + 3.1 + 1.65 * v, o - l.arm * (0.06 + u)];
        c.quad(at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1), [1, 0, 0], [u0, tone + v0 * 0.98, u1, tone + v0 * 0.98, u1, tone + v1 * 0.98, u0, tone + v1 * 0.98]);
      }
  }
  for (const [x, z] of POSTS) {
    await rest();
    const y = here(x, z) - 0.1;
    b.rod([x, y, z], [x, POST_HEIGHT - 0.25, z], 0.05, 'iron', 8);
    b.drum('iron', x, z, 0.1, 0.12, POST_HEIGHT - 0.32, POST_HEIGHT - 0.2, 8);
    b.world();
    b.m('bulb').append(new THREE.SphereGeometry(0.21, 14, 10).translate(x, POST_HEIGHT, z));
    b.m('snow').append(new THREE.SphereGeometry(0.2, 12, 5, 0, Math.PI * 2, 0, 1.0).translate(x, POST_HEIGHT + 0.05, z));
  }

  crossing(b, here);
  await rest();

  // low limestone seat walls round the planted beds, and benches of slats between them
  for (const [x0, x1, z] of [[-70, -48, 24.2], [-97, -86, 24.2], [-152, -122, 25], [-64, -44, -2.2], [-114, -94, -2.2], [-180, -157, -2.2], [-218, -190, -2.4], [-214, -207, 27.4]] as const) {
    await rest();
    here((x0 + x1) / 2, z);
    b.m('rock').box(x0, x1, -0.1, 0.58, z - 0.25, z + 0.25, 'b');
    b.m('dressed').box(x0 - 0.05, x1 + 0.05, 0.58, 0.68, z - 0.3, z + 0.3, 'b');
    b.m('snow').snow(x0, x1, 0.67, z - 0.28, z + 0.28, 0.2, r, 7);
  }
  for (const [x, z, d] of [[-56, 21.6, -1], [-90, 21.6, -1], [-138, 2.3, 1], [-170, 21.7, -1], [-206, 2.2, 1], [-229, 21.8, -1], [4, 20.4, -1]] as const) {
    const y = here(x, z);
    for (const s of [-0.75, 0.75]) b.m('iron').box(x + s - 0.03, x + s + 0.03, y - 0.05, y + 0.44, z - 0.22, z + 0.22, 'b');
    for (let i = 0; i < 4; i++) b.m('door').box(x - 0.95, x + 0.95, y + 0.42, y + 0.46, z - 0.22 + i * 0.12, z - 0.13 + i * 0.12, '');
    for (let i = 0; i < 3; i++) b.m('door').box(x - 0.95, x + 0.95, y + 0.55 + i * 0.13, y + 0.64 + i * 0.13, z - d * 0.27 - 0.02, z - d * 0.27 + 0.02, '');
    b.m('snow').snow(x - 0.95, x + 0.95, y + 0.46, z - 0.22, z + 0.24, 0.13, r, 5);
  }
  // ribbed litter bins
  for (const [x, z] of [[-48, 4.2], [-118, 21.8], [-126, 3], [-205, 2], [-260, 2], [-2, -30], [9, -21], [-2, 30], [0.5, 4.5]] as const) {
    const y = here(x, z);
    b.drum('iron', x, z, 0.25, 0.29, y - 0.1, y + 0.86, 12);
    for (let i = 0; i < 12; i++) b.rod([x + Math.cos(i * 0.5236) * 0.27, y, z + Math.sin(i * 0.5236) * 0.27], [x + Math.cos(i * 0.5236) * 0.31, y + 0.88, z + Math.sin(i * 0.5236) * 0.31], 0.015, 'iron', 3);
    b.drum('snow', x, z, 0.28, 0.03, y + 0.85, y + 1.03, 12);
  }
  // bicycles nobody came back for
  for (const [x, z, n] of [[-55, -2.4, 7], [-63.5, -2.2, 6], [-90, -2.4, 6], [-96, -2.2, 6], [-143.5, -2.4, 8], [-169.5, 27, 7], [27, -3.4, 6]] as const)
    for (let i = 0; i < n; i++) {
      await rest();
      const bx = x - i * 0.85 + r() * 0.2;
      const y = here(bx, z);
      bicycle(b, bx, y - 0.06 - r() * 0.08, z + r() * 0.2, r);
    }
  // iron railings in front of Ontario Hall
  for (const [x0, x1, z] of [[-190, -170, 34.2], [-162, -142, 34.2]] as const) {
    await rest();
    for (let x = x0; x <= x1; x += 0.28) {
      const y = here(x, z) - 0.2;
      const big = Math.round((x - x0) / 0.28) % 9 === 0;
      b.rod([x, y, z], [x, y + (big ? 1.4 : 1.2), z], big ? 0.03 : 0.011, 'iron', big ? 6 : 3);
    }
    for (const h of [0.35, 1.2]) b.m('iron').box(x0, x1, h, h + 0.035, z - 0.02, z + 0.02, '');
  }
  // blue light of the emergency phone by the student centre
  const y = here(-7.5, 24);
  b.m('iron').box(-7.65, -7.35, y - 0.1, y + 2.6, 23.85, 24.15, 'b');
  // fire hydrant, up to its neck in the ploughed snow
  const hy = here(-29, 3.6);
  b.drum('yellow', -29, 3.6, 0.13, 0.12, hy, hy + 0.55, 10);
  b.drum('yellow', -29, 3.6, 0.17, 0.03, hy + 0.55, hy + 0.75, 10);
  b.world();
  b.m('yellow').box(-29.25, -28.75, hy + 0.34, hy + 0.48, 3.54, 3.66, '');
}

/** Signals on long arms, walk lights and street lights: Union Street and University Avenue. */
function crossing(b: Builder, here: (x: number, z: number) => number): void {
  const X = UNION.x;
  const Z = AVENUE.z;
  for (const [x, z, ax, az] of [[X + 8.4, Z - 7.2, -1, 0], [X - 8.4, Z + 7.2, 1, 0], [X + 8.4, Z + 7.2, 0, -1], [X - 8.4, Z - 7.2, 0, 1]] as const) {
    const y = here(x, z) - 0.1;
    b.rod([x, y, z], [x, 6.4, z], 0.09, 'iron', 8);
    const reach = ax ? 6.4 : 4.6;
    b.rod([x, 5.9, z], [x + ax * reach, 6.15, z + az * reach], 0.055, 'iron', 6);
    for (const k of [reach - 0.3, reach * 0.5]) signal(b, x + ax * k, 5.75, z + az * k, ax ? [0, 1] : [1, 0]);
    signal(b, x + 0.24, 3.4, z, [0, 1], 0.7);
  }
  for (const m of MASTS) {
    const y = here(m.x, m.z) - 0.1;
    b.rod([m.x, y, m.z], [m.x, 8.1, m.z], 0.09, 'metal', 8);
    b.rod([m.x, 8.1, m.z], [m.x + m.dir[0] * 3.1, 8.65, m.z + m.dir[1] * 3.1], 0.045, 'metal', 6);
    const [x, z] = [m.x + m.dir[0] * 3.2, m.z + m.dir[1] * 3.2];
    b.m('metal').box(x - 0.36, x + 0.36, 8.56, 8.72, z - 0.17, z + 0.17, '');
    b.m('bulb').box(x - 0.26, x + 0.26, 8.5, 8.56, z - 0.12, z + 0.12, 't');
    b.m('snow').box(x - 0.34, x + 0.34, 8.72, 8.8, z - 0.15, z + 0.15, 'b');
  }
}
/** Yellow box with three hooded lights. The lit lenses are one mesh of their own, see `lenses`. */
export const LENSES: { x: number; y: number; z: number; n: readonly [number, number]; k: number }[] = [];
function signal(b: Builder, x: number, y: number, z: number, n: readonly [number, number], scale = 1): void {
  const w = 0.17 * scale;
  const h = 0.5 * scale;
  const d = 0.12 * scale;
  const [dx, dz] = [n[1] * w + n[0] * d, n[0] * w + n[1] * d];
  b.m('yellow').box(x - dx, x + dx, y - h, y + h, z - dz, z + dz, '');
  b.m('snow').box(x - dx, x + dx, y + h, y + h + 0.07, z - dz, z + dz, 'b');
  for (const s of [-1, 1])
    for (let k = 0; k < 3; k++) {
      const at = [x + n[0] * d * s, y + (1 - k) * 0.31 * scale, z + n[1] * d * s] as const;
      LENSES.push({ x: at[0] + n[0] * s * 0.02, y: at[1], z: at[2] + n[1] * s * 0.02, n: [n[0] * s, n[1] * s], k });
      const hood = 0.11 * scale;
      b.m('iron').box(at[0] - (n[1] ? hood : 0) - (n[0] * s < 0 ? 0.16 : 0), at[0] + (n[1] ? hood : 0) + (n[0] * s > 0 ? 0.16 : 0), at[1] + hood, at[1] + hood + 0.015, at[2] - (n[0] ? hood : 0) - (n[1] * s < 0 ? 0.16 : 0), at[2] + (n[0] ? hood : 0) + (n[1] * s > 0 ? 0.16 : 0), '');
    }
}

function bicycle(b: Builder, x: number, y: number, z: number, r: () => number): void {
  const lean = (r() - 0.5) * 0.22;
  const p = (a: number, h: number): readonly [number, number, number] => [x + h * lean, y + h, z + a];
  for (const c of [-0.52, 0.52])
    for (let i = 0; i < 12; i++) {
      const [s, t] = [(i / 12) * Math.PI * 2, ((i + 1) / 12) * Math.PI * 2];
      b.rod(p(c + Math.cos(s) * 0.34, 0.35 + Math.sin(s) * 0.34), p(c + Math.cos(t) * 0.34, 0.35 + Math.sin(t) * 0.34), 0.016, 'iron', 3);
    }
  const key = r() < 0.5 ? 'iron' : 'metal';
  for (const [a, c] of [[[-0.52, 0.35], [-0.12, 0.82]], [[-0.12, 0.82], [0.4, 0.86]], [[0.4, 0.86], [-0.02, 0.3]], [[-0.02, 0.3], [-0.16, 0.95]], [[-0.52, 0.35], [-0.02, 0.3]], [[0.52, 0.35], [0.38, 1.0]]] as const) b.rod(p(a[0], a[1]), p(c[0], c[1]), 0.017, key, 4);
  const top = 1.0 * lean;
  b.world();
  b.rod([x + top - 0.25, y + 1.0, z + 0.36], [x + top + 0.25, y + 1.0, z + 0.36], 0.014, 'iron', 4);
  b.m('iron').box(x + top - 0.07, x + top + 0.07, y + 0.94, y + 0.99, z - 0.28, z - 0.04, '');
  b.m('snow').snow(x + top - 0.08, x + top + 0.08, y + 0.99, z - 0.3, z - 0.03, 0.12, r, 5);
}

// ------------------------------------------------------------------ trees

export interface Trees {
  core: THREE.Group;
  far: THREE.Group;
  trunks: { x: number; z: number; r: number }[];
  /** 0..1: how much snow the loose maple has lost */
  bare: { value: number };
  /** one bare crown, to hang lights in */
  crown: THREE.BufferGeometry;
  /** gives the maples round you all their twigs; draws none further than `risen` from the middle of the globe */
  update(eye: THREE.Vector3, ahead: THREE.Vector3 | null, risen: number): void;
}

/** Bare maples and dark spruces with snow lying on every branch. */
export async function trees(space: CampusSpace, rest: () => Promise<void>): Promise<Trees> {
  const maples = [await maple(rest, 3), await maple(rest, 8), await maple(rest, 21)];
  const spruceShape = await spruce(rest, 5);
  const bare = uniform(0);
  const loose = TREES[LOOSE_TREE]!;
  const make = (far: boolean): { bark: THREE.Material; needles: THREE.Material } => {
    const p = space.flat;
    const near = smoothstep(4.6, 4.2, length(p.xz.sub(vec2(loose.x, loose.z))));
    // only the upper side of a branch is white; underneath the bark stays dark
    const cover = smoothstep(0.5, 0.9, space.normal().y.add(noise(p.xz.mul(0.7).add(p.yy.mul(0.4))).g.sub(0.5).mul(0.8))).mul(0.78).mul(float(1).sub(near.mul(bare)));
    const base = (c: N, r: number, lift: number): THREE.Material => {
      const m = new THREE.MeshStandardNodeMaterial();
      return space.finish(m, {
        albedo: mix(c, vec3(0.76, 0.82, 0.9), cover), rough: float(r), far, ao: attribute('ao', 'float'),
        // snow has thickness: branches are thicker where they face up
        move: (q) => q.add(vec3(0, smoothstep(0.35, 0.9, normalLocal.y).mul(lift), 0)),
      });
    };
    return {
      bark: base(vec3(0.05, 0.042, 0.037).mul(noise(vec2(uv().x.mul(3), uv().y.mul(0.6))).g.mul(1.1).add(0.45)), 0.9, 0.005),
      needles: base(vec3(0.014, 0.03, 0.022).mul(noise(positionLocal.xz.mul(0.8)).g.add(0.5)), 0.85, 0.05),
    };
  };
  const core = new THREE.Group();
  const far = new THREE.Group();
  const trunks: Trees['trunks'] = [];
  const matrix = (t: (typeof TREES)[number]): THREE.Matrix4 =>
    new THREE.Matrix4().compose(new THREE.Vector3(t.x, groundAt(t.x, t.z).y - 0.15, t.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.x * 2.3 + t.z), new THREE.Vector3().setScalar(t.size));
  const place = (geo: THREE.BufferGeometry, m: THREE.Material, list: typeof TREES, to: THREE.Group, shadow: boolean): THREE.InstancedMesh | null => {
    if (!list.length) return null;
    const inst = new THREE.InstancedMesh(geo, m, list.length);
    list.forEach((t, i) => inst.setMatrixAt(i, matrix(t)));
    inst.frustumCulled = false;
    inst.castShadow = shadow;
    inst.receiveShadow = true;
    to.add(inst);
    return inst;
  };
  const inside = TREES.filter((t) => Math.hypot(t.x, t.z) < 44);
  const outside = TREES.filter((t) => !inside.includes(t));
  const kind = (list: typeof TREES, i: number): typeof TREES => list.filter((t) => (i < 3 ? t.kind === 'maple' && TREES.indexOf(t) % 3 === i : t.kind === 'spruce'));
  const [mine, theirs] = [make(false), make(true)];
  // two versions of each maple: every twig when you are near, only the boughs further off
  const swaps: { list: typeof TREES; near: THREE.InstancedMesh; far: THREE.InstancedMesh }[] = [];
  for (const [i, seed] of [3, 8, 21].entries()) {
    place(await maple(rest, seed, 5), mine.bark, kind(inside, i), core, true);
    const list = kind(outside, i);
    const a = place(maples[i]!, theirs.bark, list, far, true);
    const b = place(await maple(rest, seed, 4), theirs.bark, list, far, false);
    if (a && b) swaps.push({ list, near: a, far: b });
  }
  place(spruceShape, theirs.needles, kind(outside, 3), far, false);
  const crowns: { inst: THREE.InstancedMesh; spots: THREE.Matrix4[] }[] = [];
  const last = new THREE.Vector3(1e6, 0, 0);
  const way = new THREE.Vector3();
  let limit = -1;
  const update = (eye: THREE.Vector3, ahead: THREE.Vector3 | null, risen: number): void => {
    if (Math.abs(limit - risen) > 1 || (risen === Infinity) !== (limit === Infinity)) last.set(1e6, 0, 0);
    limit = risen;
    if (last.distanceTo(eye) < 4 && (!ahead || way.dot(ahead) > 0.998)) return;
    last.copy(eye);
    if (ahead) way.copy(ahead);
    for (const { inst, spots } of crowns) {
      let n = 0;
      for (const m of spots) {
        const [dx, dz] = [m.elements[12]! - eye.x, m.elements[14]! - eye.z];
        const d = Math.hypot(dx, dz);
        if (ahead ? !(d < 330 && dx * way.x + dz * way.z > d * Math.hypot(way.x, way.z) * 0.35) : Math.hypot(m.elements[12]!, m.elements[14]!) - 6 > risen) continue;
        inst.setMatrixAt(n++, m);
      }
      inst.count = n;
      inst.visible = n > 0;
      inst.instanceMatrix.needsUpdate = true;
    }
    for (const s of swaps) {
      let [n, f] = [0, 0];
      for (const t of s.list) {
        const [dx, dz] = [t.x - eye.x, t.z - eye.z];
        const d = Math.hypot(dx, dz);
        // well outside the picture: only trees close by may still throw a shadow into it
        if (ahead && d > 22 && dx * way.x + dz * way.z < d * Math.hypot(way.x, way.z) * 0.35) continue;
        if (!ahead && Math.hypot(t.x, t.z) - 6 > risen) continue;
        if (d < 28 && ahead) s.near.setMatrixAt(n++, matrix(t));
        else s.far.setMatrixAt(f++, matrix(t));
      }
      for (const [m, count] of [[s.near, n], [s.far, f]] as const) {
        m.count = count;
        m.visible = count > 0;
        m.instanceMatrix.needsUpdate = true;
      }
    }
  };
  for (const t of TREES) trunks.push({ x: t.x, z: t.z, r: t.kind === 'maple' ? 0.13 * t.size : 0.3 });
  // the trees of the town: simpler, smaller in number of twigs, no shadows
  const r = rng(12);
  const plain = [await maple(rest, 31, 3), await maple(rest, 47, 3)].map((g) => ({ g, spots: [] as THREE.Matrix4[] }));
  for (const [x, z, w, d] of TOWN) {
    await rest();
    if (r() < 0.35) continue;
    const a = r() * 7;
    const reach = Math.max(w, d) / 2 + 4 + r() * 4;
    const [tx, tz] = [x + Math.cos(a) * reach, z + Math.sin(a) * reach];
    // not in the road, and not inside another house
    if (Math.abs(tz - AVENUE.z) < 14 || Math.abs(tx - UNION.x) < 11 || Math.hypot(tx, tz) < 60 || TOWN.some((h) => Math.hypot(h[0] - tx, h[1] - tz) < Math.min(h[2], h[3]) / 2 + 1)) continue;
    plain[Math.floor(r() * 2)]!.spots.push(new THREE.Matrix4().compose(new THREE.Vector3(tx, terrain(tx), tz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 7), new THREE.Vector3().setScalar(1.1 + r() * 0.8)));
  }
  const bark = make(true).bark;
  for (const { g, spots } of plain) {
    const inst = new THREE.InstancedMesh(g, bark, spots.length);
    spots.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.frustumCulled = false;
    far.add(inst);
    crowns.push({ inst, spots });
  }
  return { core, far, trunks, bare, crown: maples[0]!, update };
}

export async function maple(rest: () => Promise<void>, seed: number, twigs = 6): Promise<THREE.BufferGeometry> {
  const r = rng(seed);
  const m = new Mesher();
  m.sDir = [1, 0, 0];
  m.oDir = [0, 0, 1];
  const v = new THREE.Vector3();
  const grow = async (from: THREE.Vector3, dir: THREE.Vector3, len: number, radius: number, depth: number): Promise<void> => {
    if (depth === 2 || depth === 4) await rest();
    // every limb is two or three bent pieces
    const bits = depth > 3 ? 1 : 2;
    let a = from.clone();
    const d = dir.clone();
    for (let i = 0; i < bits; i++) {
      d.add(v.set(r() - 0.5, (r() - 0.35) * 0.7, r() - 0.5).multiplyScalar(0.28)).normalize();
      const b = a.clone().addScaledVector(d, len / bits);
      m.rod([a.x, a.y, a.z], [b.x, b.y, b.z], radius * (1 - 0.2 * i), depth < 2 ? 7 : depth < 3 ? 4 : 3);
      a = b;
    }
    if (depth >= twigs) return;
    const n = depth === 0 ? 5 : depth < 3 ? 3 : 2;
    const turn = r() * 7;
    for (let i = 0; i < n; i++) {
      const t = turn + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.8;
      const spread = depth === 0 ? 0.55 + r() * 0.25 : 0.42 + r() * 0.35;
      const side = new THREE.Vector3(Math.cos(t), 0, Math.sin(t)).cross(d).normalize();
      const next = d.clone().applyAxisAngle(side, spread);
      await grow(a, next, len * (0.66 + r() * 0.18), radius * 0.52, depth + 1);
    }
    // the leader goes on
    if (depth < 3) await grow(a, d.clone().add(v.set(0, 0.35, 0)).normalize(), len * 0.8, radius * 0.62, depth + 1);
  };
  await grow(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 2.1, 0.125, 0);
  return await m.build();
}

export async function spruce(rest: () => Promise<void>, seed: number): Promise<THREE.BufferGeometry> {
  const r = rng(seed);
  const m = new Mesher();
  m.sDir = [1, 0, 0];
  m.oDir = [0, 0, 1];
  m.rod([0, 0, 0], [0, 11, 0], 0.16, 7);
  // boughs leave the trunk at every height and hang; each carries a few overlapping sprays of twigs
  const boughs = 230;
  for (let i = 0; i < boughs; i++) {
    if (i % 20 === 0) await rest();
    const k = i / boughs;
    const y = 0.7 + 10.4 * k ** 0.9;
    const t = i * 2.39996 + r() * 0.5;
    const len = ((1 - y / 11.5) * 3.0 + 0.16) * (0.75 + r() * 0.35);
    const [c, s] = [Math.cos(t), Math.sin(t)];
    const line = (q: number): readonly [number, number, number] => [c * len * q, y - len * (0.62 * q - 0.24 * q * q), s * len * q];
    m.shade = 0.6 + r() * 0.5;
    for (const [a, b, turn, w] of [[0.05, 0.62, 0, 0.2], [0.35, 1, 0.12, 0.16], [0.3, 0.8, 0.55, 0.14], [0.3, 0.8, -0.55, 0.14]] as const) {
      const p = line(a);
      const e = line(b);
      const [ex, ez] = [e[0] - p[0], e[2] - p[2]];
      const tip = [p[0] + ex * Math.cos(turn) - ez * Math.sin(turn), e[1] - 0.05, p[2] + ex * Math.sin(turn) + ez * Math.cos(turn)] as const;
      const half = (len * w * 1.15 + 0.06) * (0.8 + r() * 0.4);
      const q = [(p[0] + tip[0]) / 2, (p[1] + tip[1]) / 2, (p[2] + tip[2]) / 2] as const;
      // two leaves of a bent spray, so it has a ridge that catches snow and sides that stay dark
      for (const side of [-1, 1]) {
        const edge = [q[0] - s * half * side, q[1] - half * 0.75, q[2] + c * half * side] as const;
        const n = [-s * side * 0.6 + c * 0.2, 0.62, c * side * 0.6 + s * 0.2] as const;
        m.quad(p, edge, tip, [q[0], q[1] + 0.03, q[2]], n, [0, 0, 1, 0, 1, 1, 0, 1], [0.45, 0.8, 1, 1]);
        m.quad(p, edge, tip, [q[0], q[1] + 0.03, q[2]], [-n[0], -n[1], -n[2]], [0, 0, 1, 0, 1, 1, 0, 1], [0.2, 0.4, 0.5, 0.4]);
      }
    }
  }
  return await m.build();
}

// ------------------------------------------------------------------ light you can see

/** Soft halos round every lamp that you can look into, drawn in one go. */
export function halos(space: CampusSpace): THREE.Mesh {
  const list = LAMPS.filter((l) => l.mode !== 1 && l.range > 14.5);
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => [l.x, l.y, l.z, l.power])), 4));
  const m = new THREE.SpriteNodeMaterial(GLOW);
  m.fog = false;
  const at = attribute('at', 'vec4');
  m.positionNode = at.xyz;
  m.scaleNode = vec2(3.4);
  m.colorNode = Fn(() => {
    const d = length(uv().sub(0.5)).mul(2).toVar();
    const glow = float(0.01).div(d.mul(d).add(0.004)).sub(0.0099).max(0).mul(smoothstep(1, 0.5, d));
    const up = space.grown(length(at.xz)).mul(space.presence).add(smoothstep(47, 44, length(at.xz)).mul(space.presence.oneMinus()));
    return vec4(vec3(1, 0.68, 0.4).mul(glow).mul(at.w).mul(0.34).mul(space.lampPower).mul(up), 1);
  })();
  const mesh = new THREE.Mesh(geo, m);
  (mesh as unknown as { count: number }).count = list.length;
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return mesh;
}

/** Lenses of the traffic lights. `phase` 0 = the avenue has green, 1 = amber, 2 = Union Street has green. */
export async function lenses(space: CampusSpace): Promise<{ mesh: THREE.Mesh; phase: { value: number } }> {
  const g = new Mesher();
  for (const l of LENSES) {
    g.origin = [l.x, 0, l.z];
    g.sDir = [-l.n[1], 0, l.n[0]];
    g.oDir = [l.n[0], 0, l.n[1]];
    g.tag = [l.k, l.n[0] ? 1 : 0, 0, 0];
    g.quad([-0.1, l.y - 0.1, 0], [0.1, l.y - 0.1, 0], [0.1, l.y + 0.1, 0], [-0.1, l.y + 0.1, 0], [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1]);
  }
  const phase = uniform(0);
  const m = new THREE.MeshBasicNodeMaterial();
  m.positionNode = space.vertex();
  m.colorNode = Fn(() => {
    const tag = attribute('tag', 'vec4');
    const mine = phase.equal(1).select(float(1), phase.equal(0).equal(tag.y.greaterThan(0.5)).select(float(2), float(0)));
    const on = tag.x.sub(mine).abs().lessThan(0.5).select(float(1), float(0));
    const c = tag.x.lessThan(0.5).select(vec3(1, 0.06, 0.03), tag.x.lessThan(1.5).select(vec3(1, 0.5, 0.05), vec3(0.05, 1, 0.45)));
    const round = smoothstep(0.5, 0.42, length(uv().sub(0.5)));
    return vec4(c.mul(on.mul(2.4).add(0.012)).mul(round).add(vec3(0.006)), 1);
  })();
  return { mesh: new THREE.Mesh(await g.build(), m), phase };
}
