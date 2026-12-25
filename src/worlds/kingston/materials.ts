import * as THREE from 'three/webgpu';
import { type AssetScope, pbrNodes, type TextureSet } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { type N, Fn, abs, atan, attribute, clamp, cos, dot, float, floor, fract, fwidth, hash, length, max, min, mix, normalize, pow, reflect, sin, smoothstep, step, uv, vec2, vec3, vec4 } from '../../core/tsl';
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
    const stone = (set: TextureSet, size: number, mean: number, tint: readonly [number, number, number], o: { vary: number; dark: number; normal: number; dirt?: number }): THREE.Material => {
      const n = pbrNodes(set, { size, normal: o.normal });
      const m = new THREE.MeshStandardNodeMaterial();
      m.normalNode = n.normal;
      const grey = pow(dot(n.albedo, vec3(0.3, 0.6, 0.1)).div(mean), o.vary).min(1.7);
      const st = uv();
      // single blocks and whole patches are darker, as limestone from different beds is
      const patch = noise(st.div(size * 9)).r.sub(0.5).mul(0.5).add(1);
      const odd = smoothstep(0.62, 0.72, noise(st.mul(vec2(0.31, 0.62))).b).mul(o.dark);
      const w = weather(vec3(...tint).mul(grey).mul(patch).mul(odd.oneMinus()), n.roughness, 1, o.dirt ?? 1);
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
    const tile = pbrNodes(slates, { size: 1.05, normal: 0.9 });
    const slate = new THREE.MeshStandardNodeMaterial();
    slate.normalNode = tile.normal;
    // steep roofs shed: smooth fields of snow, broken by long slides that show the slates
    const slid = noise(vec2(p.x.add(p.z).mul(0.11), p.y.mul(0.045))).r.add(noise(p.xz.mul(0.35)).g.mul(0.22));
    const lying = smoothstep(0.8, 0.66, slid).mul(smoothstep(0.2, 0.45, space.normal().y));
    const tiles = tile.albedo.mul(vec3(0.42, 0.47, 0.5));
    space.finish(slate, { albedo: mix(tiles, SNOW, lying), rough: mix(tile.roughness.mul(0.8), float(0.85), lying), ao: ao().mul(tile.ao), far, home });

    return {
      pale: stone(rough, 1.35, 0.05, [0.56, 0.51, 0.42], { vary: 0.62, dark: 0.2, normal: 1.25, dirt: 0.35 }),
      rock: stone(rough, 2.3, 0.05, [0.43, 0.425, 0.405], { vary: 0.62, dark: 0.42, normal: 1.4, dirt: 0.6 }),
      tan: stone(smooth, 1.5, 0.34, [0.5, 0.455, 0.38], { vary: 0.6, dark: 0.14, normal: 0.55, dirt: 0.5 }),
      brick: stone(brick, 1.7, 0.1, [0.26, 0.11, 0.075], { vary: 0.8, dark: 0.3, normal: 1 }),
      dressed: plain(vec3(0.42, 0.41, 0.385).mul(grain.mul(0.35).add(0.8)), float(0.8)),
      concrete: plain(vec3(0.3, 0.29, 0.27).mul(noise(st.mul(0.2)).g.mul(0.5).add(0.72)).mul(smoothstep(0, 0.012, abs(fract(st.y.div(1.2)).sub(0.5)).sub(0.49).abs()).mul(0.25).add(0.75)), float(0.85)),
      slate,
      copper: plain(mix(vec3(0.12, 0.2, 0.165), vec3(0.06, 0.075, 0.065), smoothstep(0.35, 0.75, noise(st.mul(0.35)).g)).mul(seam.mul(0.5).oneMinus()), float(0.55), { reflect: 0.05 }),
      metal: plain(vec3(0.045, 0.048, 0.05).mul(grain.mul(0.5).add(0.75)).mul(seam.mul(0.4).oneMinus()), float(0.42), { reflect: 0.1 }),
      iron: plain(mix(vec3(0.02, 0.022, 0.025), vec3(0.1, 0.05, 0.028), smoothstep(0.6, 0.8, noise(p.xy.add(p.zz).mul(0.9)).g)), float(0.42), { reflect: 0.07 }),
      white: plain(vec3(0.58, 0.58, 0.55).mul(grain.mul(0.3).add(0.8)), float(0.5), { snow: 0.7 }),
      door: plain(vec3(0.2, 0.085, 0.035).mul(noise(vec2(st.x.mul(5), st.y.mul(0.4))).g.mul(0.9).add(0.55)).mul(smoothstep(0.015, 0.03, abs(fract(st.x.div(0.3)).sub(0.5))).mul(0.5).add(0.5)), float(0.45), { reflect: 0.05, snow: 0.3 }),
      banner: flag(space, far, bannerCloth()),
      yellow: plain(vec3(0.42, 0.24, 0.02).mul(grain.mul(0.3).add(0.8)), float(0.5)),
      paint: painted(space, far),
      bulb: plain(vec3(0.6), float(0.4), { snow: 0.2, extra: vec3(1, 0.7, 0.42).mul(5).mul(space.lampPower) }),
      snow,
      curtain: curtainWall(space, far),
      glass: windowGlass(space, far, false),
    };
  };
}

/** Small things in plain colours: carts, scarves, cups, a bus. The colour is stored on the corners. */
export function painted(space: CampusSpace, far: boolean, move?: (p: N) => N): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial();
  const tag = attribute('tag', 'vec4');
  const cover = space.snowCover(float(0.55)).mul(step(tag.w, 0.01));
  const albedo = mix(tag.rgb.mul(noise(uv().mul(0.9)).g.mul(0.35).add(0.8)), SNOW, cover);
  return space.finish(m, { albedo, rough: mix(float(0.42), float(0.85), cover), ao: attribute('ao', 'float'), far, home: far ? attribute('home', 'float') : undefined, reflectivity: float(0.05), extra: tag.rgb.mul(tag.w), ...(move ? { move } : {}) });
}

/**
 * The printed side of a winter banner: a snowflake over two pale bands, in the three colours of the
 * campus. Deliberately no crest and no lettering. u = metres from the post, v = cloth number + height.
 */
function bannerCloth(): N {
  return Fn(() => {
    const st = uv();
    const tone = floor(st.y).toVar();
    const h = fract(st.y).div(0.98).toVar();
    const base = mix(mix(vec3(0.2, 0.02, 0.03), vec3(0.022, 0.05, 0.17), step(0.5, tone)), vec3(0.5, 0.34, 0.05), step(1.5, tone));
    const print = mix(vec3(0.68, 0.64, 0.52), vec3(0.03, 0.05, 0.14), step(1.5, tone));
    // six arms: fold the circle into one twelfth and draw a stem with two pairs of twigs
    const p = vec2(st.x.sub(0.32), h.sub(0.62).mul(1.65)).toVar();
    const sixth = Math.PI / 3;
    const a = abs(fract(atan(p.y, p.x).div(sixth).add(0.5)).sub(0.5)).mul(sixth).toVar();
    const q = vec2(cos(a), sin(a)).mul(length(p)).toVar();
    const twig = (at: number, long: number): N => {
      const e = q.sub(vec2(at, 0));
      const k = e.x.mul(0.5).add(e.y.mul(0.866)).clamp(0, long);
      return length(e.sub(vec2(0.5, 0.866).mul(k)));
    };
    const stem = length(q.sub(vec2(q.x.clamp(0, 0.225), 0)));
    const flake = smoothstep(0.014, 0.008, min(stem, min(twig(0.1, 0.055), twig(0.16, 0.05))));
    const bands = step(abs(h.sub(0.17)), 0.022).add(step(abs(h.sub(0.235)), 0.01));
    const hem = smoothstep(0.03, 0.02, min(min(st.x, float(0.64).sub(st.x)), min(h, h.oneMinus()).mul(1.65)));
    const wear = noise(st.mul(vec2(1.3, 0.9))).g.mul(0.5).add(0.68);
    const weave = noise(st.mul(vec2(9, 24))).b.mul(0.14).add(0.93);
    return mix(base, print, max(flake, bands).mul(0.9)).mul(hem.mul(0.35).oneMinus()).mul(wear).mul(weave);
  })();
}

/** Cloth on two rods, bellying and flapping in the wind. u runs from the post outwards. */
function flag(space: CampusSpace, far: boolean, colour: N): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const loose = smoothstep(0, 0.6, uv().x);
  return space.finish(m, {
    albedo: colour, rough: float(0.9), ao: attribute('ao', 'float'), far, home: far ? attribute('home', 'float') : undefined,
    move: (p) => {
      const t = space.time;
      const gust = noise(vec2(t.mul(0.021).add(p.x.mul(0.013)), p.z.mul(0.02))).r;
      const flap = sin(t.mul(3.1).add(p.y.mul(2.6)).add(p.x)).mul(0.5).add(sin(t.mul(5.3).sub(p.y.mul(4.1)).add(p.x.mul(2))).mul(0.25));
      return p.add(vec3(gust.mul(0.3).add(flap.mul(gust.mul(0.16).add(0.03))).mul(loose), 0, 0));
    },
  });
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
    const shelf = step(tag.z, 0.5).mul(step(y, 2.3)).mul(step(0.1, fract(s.x.div(2.7)))).mul(step(open, 0.62));
    const wall = vec3(0.55, 0.47, 0.36).mul(smoothstep(0, 0.6, y).mul(0.5).add(0.5));
    const scene = mix(wall, books, shelf).toVar();
    // desks and chairs nearer the glass, as dark shapes
    const q = st.add(slide.mul(1.1));
    const desk = step(fract(q.y.div(floorH)).mul(floorH), noise(vec2(q.x.mul(0.35), tag.x)).g.mul(1.1).add(0.35));
    scene.mulAssign(desk.mul(0.72).oneMinus());
    // someone at every second or third desk, a dark shape against the lamps, moving a little
    const seat = floor(q.x.div(1.75));
    const who = hash(seat.add(floor(q.y.div(floorH)).mul(19)).add(tag.x.mul(50)).add(300));
    const px = fract(q.x.div(1.75)).sub(0.5).mul(1.75).add(who.sub(0.5).mul(0.7)).add(sin(space.time.mul(who.mul(0.5).add(0.2)).add(who.mul(40))).mul(0.05)).toVar();
    const py = fract(q.y.div(floorH)).mul(floorH).sub(step(0.75, who).mul(0.38)).toVar(); // some stand
    const body = max(smoothstep(0.13, 0.115, length(vec2(px.mul(1.15), py.sub(1.28)))), step(abs(px), smoothstep(1.16, 0.98, py).mul(0.13).add(0.09)).mul(step(py, 1.14)));
    scene.mulAssign(body.mul(step(0.45, who)).mul(0.9).oneMinus());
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
