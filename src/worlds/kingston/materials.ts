import * as THREE from 'three/webgpu';
import { type AssetScope, pbrNodes, type TextureSet } from '../../materials/assets';
import { noise } from '../../materials/noise';
import {
  type N, Fn, abs, attribute, clamp, dot, float, floor, fract, fwidth, hash, max, min, mix, normalize, pow, reflect, smoothstep, step, uv, vec2, vec3, vec4,
} from '../../core/tsl';
import { windowGlass } from '../street/materials';
import type { Key } from './masonry';
import type { CampusSpace } from './space';

export type Materials = Record<Key, THREE.Material>;
const SNOW = vec3(0.74, 0.8, 0.88);

/** Every building material, once for what stands in the globe and once for what rises outside it. */
export async function campusMaterials(scope: AssetScope, space: CampusSpace): Promise<(far: boolean) => Materials> {
  const [rough, smooth, brick, slates] = await Promise.all([scope.textures('stone_brick_wall_001'), scope.textures('sandstone_blocks_05'), scope.textures('red_brick_03'), scope.textures('roof_slates_03')]);
  const ao = (): N => attribute('ao', 'float');
  return (far) => {
    const home = far ? attribute('home', 'float') : undefined;
    const p = space.flat;
    /** Rain streaks, damp feet, and snow that caught on the rough courses. */
    const weather = (albedo: N, r: N, snow = 1, dirt = 1): { albedo: N; rough: N } => {
      const along = p.x.add(p.z);
      const streaks = smoothstep(0.42, 0.8, noise(vec2(along.mul(0.31), p.y.mul(0.027))).g);
      const damp = smoothstep(1.6, 0.1, p.y.add(noise(p.xz.add(p.yy).mul(0.17)).r.mul(1.2)).sub(0.5));
      const cover = space.snowCover(float(snow));
      const rime = smoothstep(0.52, 0.85, noise(vec2(along, p.y).mul(0.9)).g).mul(smoothstep(0.35, 0.75, noise(vec2(along, p.y).mul(0.04)).r)).mul(0.3 * snow);
      const dirty = albedo.mul(float(1).sub(streaks.mul(0.34 * dirt))).mul(float(1).sub(damp.mul(0.4 * dirt)));
      return { albedo: mix(dirty, SNOW, max(cover, rime)), rough: mix(mix(r, float(0.45), damp.mul(0.5)), float(0.85), cover) };
    };
    /** Cut or split stone. The scan gives joints and relief; its colour is replaced by the local limestone. */
    const stone = (set: TextureSet, size: number, mean: number, tint: readonly [number, number, number], o: { vary: number; dark: number; normal: number }): THREE.Material => {
      const n = pbrNodes(set, { size, normal: o.normal });
      const m = new THREE.MeshStandardNodeMaterial();
      m.normalNode = n.normal;
      const grey = pow(dot(n.albedo, vec3(0.3, 0.6, 0.1)).div(mean), o.vary).min(1.7);
      const st = uv();
      // single blocks and whole patches are darker, as limestone from different beds is
      const patch = noise(st.div(size * 9)).r.sub(0.5).mul(0.5).add(1);
      const odd = smoothstep(0.62, 0.72, noise(st.mul(vec2(0.31, 0.62))).b).mul(o.dark);
      const w = weather(vec3(...tint).mul(grey).mul(patch).mul(odd.oneMinus()), n.roughness);
      return space.finish(m, { albedo: w.albedo, rough: w.rough, ao: ao().mul(n.ao), far, home });
    };
    const plain = (color: N, r: N, o: { reflect?: number; snow?: number; dirt?: number; extra?: N; side?: THREE.Side } = {}): THREE.Material => {
      const m = new THREE.MeshStandardNodeMaterial({ side: o.side ?? THREE.FrontSide });
      const w = weather(color, r, o.snow ?? 1, o.dirt ?? 1);
      return space.finish(m, { albedo: w.albedo, rough: w.rough, ao: ao(), far, home, reflectivity: float(o.reflect ?? 0.04), ...(o.extra ? { extra: o.extra } : {}) });
    };
    const st = uv();
    const grain = noise(st.mul(0.9)).g;

    const snow = new THREE.MeshStandardNodeMaterial();
    const sparkle = pow(noise(p.xz.mul(7.3).add(p.yy.mul(3.1))).b, 40);
    space.finish(snow, {
      albedo: vec3(0.8, 0.85, 0.92).mul(noise(p.xz.mul(0.24)).r.mul(0.2).add(0.88)), rough: float(0.62), ao: ao(), far, home,
      extra: vec3(0.014, 0.019, 0.031).add(space.air(p).mul(sparkle).mul(1.2)),
    });

    // standing seams every 45 cm
    const seam = smoothstep(0.05, 0, abs(fract(st.x.div(0.45)).sub(0.5)).sub(0.42).abs());
    const tile = pbrNodes(slates, { size: 1.9, normal: 1 });
    const slate = new THREE.MeshStandardNodeMaterial();
    slate.normalNode = tile.normal;
    const roof = weather(tile.albedo.mul(vec3(0.42, 0.47, 0.5)), tile.roughness.mul(0.8), 0.9, 0.5);
    space.finish(slate, { albedo: roof.albedo, rough: roof.rough, ao: ao().mul(tile.ao), far, home });

    return {
      pale: stone(rough, 1.35, 0.05, [0.4, 0.37, 0.315], { vary: 0.42, dark: 0.12, normal: 0.8 }),
      rock: stone(rough, 2.3, 0.05, [0.32, 0.325, 0.32], { vary: 0.62, dark: 0.45, normal: 1.5 }),
      tan: stone(smooth, 2.4, 0.34, [0.34, 0.31, 0.26], { vary: 0.9, dark: 0.25, normal: 1 }),
      brick: stone(brick, 1.7, 0.1, [0.26, 0.11, 0.075], { vary: 0.8, dark: 0.3, normal: 1 }),
      dressed: plain(vec3(0.42, 0.41, 0.385).mul(grain.mul(0.35).add(0.8)), float(0.8)),
      concrete: plain(vec3(0.3, 0.29, 0.27).mul(noise(st.mul(0.2)).g.mul(0.5).add(0.72)).mul(smoothstep(0, 0.012, abs(fract(st.y.div(1.2)).sub(0.5)).sub(0.49).abs()).mul(0.25).add(0.75)), float(0.85)),
      slate,
      copper: plain(mix(vec3(0.12, 0.2, 0.165), vec3(0.06, 0.075, 0.065), smoothstep(0.35, 0.75, noise(st.mul(0.35)).g)).mul(seam.mul(0.5).oneMinus()), float(0.55), { reflect: 0.05 }),
      metal: plain(vec3(0.045, 0.048, 0.05).mul(grain.mul(0.5).add(0.75)).mul(seam.mul(0.4).oneMinus()), float(0.42), { reflect: 0.1 }),
      iron: plain(mix(vec3(0.02, 0.022, 0.025), vec3(0.1, 0.05, 0.028), smoothstep(0.6, 0.8, noise(p.xy.add(p.zz).mul(0.9)).g)), float(0.42), { reflect: 0.07 }),
      white: plain(vec3(0.58, 0.58, 0.55).mul(grain.mul(0.3).add(0.8)), float(0.5), { snow: 0.7 }),
      door: plain(vec3(0.2, 0.085, 0.035).mul(noise(vec2(st.x.mul(5), st.y.mul(0.4))).g.mul(0.9).add(0.55)).mul(smoothstep(0.015, 0.03, abs(fract(st.x.div(0.3)).sub(0.5))).mul(0.5).add(0.5)), float(0.45), { reflect: 0.05, snow: 0.3 }),
      banner: plain(mix(mix(vec3(0.16, 0.022, 0.03), vec3(0.025, 0.05, 0.15), step(0.34, st.y.fract())), vec3(0.45, 0.32, 0.06), step(0.67, st.y.fract())).mul(grain.mul(0.4).add(0.75)), float(0.9), { snow: 0.3, side: THREE.DoubleSide }),
      yellow: plain(vec3(0.42, 0.24, 0.02).mul(grain.mul(0.3).add(0.8)), float(0.5)),
      bulb: plain(vec3(0.6), float(0.4), { snow: 0.2, extra: vec3(1, 0.7, 0.42).mul(5).mul(space.lampPower) }),
      snow,
      curtain: curtainWall(space, far),
      glass: windowGlass(space, far, false),
    };
  };
}

/**
 * Big sheets of glass between steel mullions, with a lit library behind them.
 *
 * As in windowGlass there is no room: the shader slides a painted one behind the pane by the angle of
 * your view. Floors are 4.1 m apart, shelves stand three metres in, strip lights run into the depth.
 */
function curtainWall(space: CampusSpace, far: boolean): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial();
  m.positionNode = space.vertex(undefined, false, far, far ? attribute('home', 'float') : undefined);
  m.colorNode = Fn(() => {
    const tag = attribute('tag', 'vec4');
    const st = uv().toVar();
    const n = space.normal().toVar();
    const v = space.view().toVar();
    const side = normalize(vec3(n.z.negate(), 0, n.x).add(vec3(1e-4, 0, 0)));
    const inward = max(dot(v, n), 0.12);
    const slide = vec2(dot(v, side), v.y.negate()).div(inward).toVar();
    const lit = tag.y.toVar();
    // shelves with books at three metres
    const s = st.add(slide.mul(3)).toVar();
    const floorH = 4.1;
    const y = fract(s.y.div(floorH)).mul(floorH).toVar();
    const bay = floor(s.x.div(2.7));
    const open = hash(bay.add(floor(s.y.div(floorH)).mul(13)).add(tag.x.mul(100)).add(900));
    const board = step(0.08, fract(y.mul(2.6)));
    const tone = hash(floor(s.x.mul(17)).add(floor(y.mul(2.6)).mul(31)).add(400));
    const books = mix(vec3(0.24, 0.09, 0.05), mix(vec3(0.35, 0.28, 0.18), vec3(0.09, 0.14, 0.18), step(0.6, tone)), step(0.3, tone)).mul(tone.mul(0.5).add(0.5)).mul(board);
    const shelf = step(y, 2.3).mul(step(0.1, fract(s.x.div(2.7)))).mul(step(open, 0.62));
    const wall = vec3(0.55, 0.47, 0.36).mul(smoothstep(0, 0.6, y).mul(0.5).add(0.5));
    const scene = mix(wall, books, shelf).toVar();
    // desks and chairs nearer the glass, as dark shapes
    const q = st.add(slide.mul(1.1));
    const desk = step(fract(q.y.div(floorH)).mul(floorH), noise(vec2(q.x.mul(0.35), tag.x)).g.mul(1.1).add(0.35));
    scene.mulAssign(desk.mul(0.72).oneMinus());
    // lights along the ceiling
    const c = st.add(slide.mul(1.9));
    const cy = fract(c.y.div(floorH)).mul(floorH);
    const tube = smoothstep(0.1, 0.04, abs(cy.sub(3.55))).mul(step(0.25, fract(c.x.div(1.9)))).mul(2.2);
    const falloff = smoothstep(4.1, 0.2, y).mul(0.55).oneMinus();
    const slab = smoothstep(0.32, 0.27, abs(fract(st.y.div(floorH).add(0.5)).sub(0.5).mul(floorH)).add(0.12)); // edge of the floor, close behind the pane
    const inside = scene.mul(falloff).add(tube).mul(vec3(1, 0.72, 0.42)).mul(lit).mul(0.85).mul(slab.mul(0.8).oneMinus()).toVar();

    const frame = (x: N, step1: number, half: number): N => {
      const d = abs(fract(x.div(step1).add(0.5)).sub(0.5)).mul(step1);
      const soft = fwidth(x).max(0.004);
      return smoothstep(soft.add(half), max(float(half).sub(soft), 0), d).mul(min(float(1), float(half * 2.4).div(soft)));
    };
    const steel = clamp(max(frame(st.x, 1.05, 0.035), frame(st.y, 1.36, 0.03)), 0, 1);
    const facing = clamp(dot(n, v), 0, 1);
    const fresnel = float(0.06).add(pow(facing.oneMinus(), 5).mul(0.9));
    const sky = space.mirror(space.flat, reflect(v.negate(), n), float(0.05));
    const glassy = inside.mul(vec3(0.86, 1, 0.92)).mul(fresnel.oneMinus()).add(sky.mul(fresnel)).add(vec3(0.004, 0.006, 0.006));
    const bar = vec3(0.05, 0.052, 0.055).mul(space.air(space.flat).mul(1.2).add(space.fogColor.mul(0.8)));
    // snow lies on glass that slopes
    const lying = space.snowCover(float(0.9));
    const white = SNOW.mul(space.air(space.flat).mul(0.9).add(space.fogColor.mul(1.2)).add(inside.mul(0.1)));
    return vec4(mix(mix(glassy, bar, steel), white, lying).add(vec3(1, 0.7, 0.4).mul(space.deskLight).mul(0.014)), 1);
  })();
  return m;
}
