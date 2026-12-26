import * as THREE from 'three/webgpu';
import { breathe } from '../../core/slices';
import { type AssetScope, pbrNodes, type TextureSet } from '../../materials/assets';
import { noise } from '../../materials/noise';
import {
  type N, Fn, abs, attribute, clamp, dot, float, floor, fract, hash, length, max, min, mix, normalize, pow, reflect, select, sin, smoothstep, step, texture, uv, vec2, vec3, vec4,
} from '../../core/tsl';
import { type MaterialKey, SHOP_SIGNS } from './buildings';
import type { StreetSpace } from './space';

export type StreetMaterials = Record<MaterialKey, THREE.Material>;

export interface Theme {
  /** snow, or algae and silt under water */
  kind: 'snow' | 'drowned';
}

const ao = (): N => attribute('ao', 'float');

/** All house materials, once for the part inside the globe and once for the rest (which can dissolve). */
export async function streetMaterials(scope: AssetScope, space: StreetSpace, theme: Theme): Promise<(far: boolean) => Promise<StreetMaterials>> {
  const [brickA, brickB, brickC, plaster, worn, stone] = await Promise.all([
    scope.textures('red_brick_03'),
    scope.textures('red_bricks_04'),
    scope.textures('factory_brick'),
    scope.textures('painted_plaster_wall'),
    scope.textures('worn_plaster_wall'),
    scope.textures('sandstone_blocks_05'),
  ]);
  await breathe();
  const signs = scope.own(await signAtlas());
  const murals = scope.own(await muralAtlas());
  const drowned = theme.kind === 'drowned';

  return async (far) => {
    const home = far ? attribute('home', 'float') : undefined;
    /** Soot, damp and settled snow (or algae) over any base. */
    const weather = (albedo: N, rough: N, snowAmount = 1): { albedo: N; rough: N } => {
      const p = space.flat;
      const streaks = smoothstep(0.42, 0.8, noise(vec2(p.x.add(p.z).mul(0.33), p.y.mul(0.028))).g);
      const damp = smoothstep(1.7, 0.1, p.y.add(noise(p.xz.add(p.yy).mul(0.17)).r.mul(1.2)).sub(0.5));
      if (drowned) {
        const growth = smoothstep(0.4, 0.68, noise(vec2(p.x.add(p.z).mul(0.11), p.y.mul(0.09))).r.add(space.normal().y.max(0).mul(0.3)));
        const slime = mix(vec3(0.045, 0.07, 0.035), vec3(0.11, 0.12, 0.05), noise(vec2(p.z.add(p.x), p.y).mul(0.9)).a);
        const base = albedo.mul(vec3(0.62, 0.74, 0.7)).mul(float(1).sub(streaks.mul(0.5)));
        const silt = space.snowCover(float(1));
        return { albedo: mix(mix(base, slime, growth.mul(0.8)), vec3(0.2, 0.2, 0.15), silt.mul(0.85)), rough: mix(rough, float(0.95), growth.mul(0.6)) };
      }
      const cover = space.snowCover(float(snowAmount));
      const rime = smoothstep(0.5, 0.85, noise(vec2(p.x.add(p.z), p.y).mul(1.1)).g).mul(smoothstep(0.35, 0.75, noise(vec2(p.x.add(p.z), p.y).mul(0.045)).r)).mul(0.2 * snowAmount);
      const dirty = albedo.mul(float(1).sub(streaks.mul(0.42))).mul(float(1).sub(damp.mul(0.45)));
      return {
        albedo: mix(dirty, vec3(0.72, 0.78, 0.86), max(cover, rime)),
        rough: mix(mix(rough, float(0.42), damp.mul(0.6)), float(0.85), cover),
      };
    };
    const wall = (set: TextureSet, size: number, tint: number, normal: number, rough = 1): THREE.MeshStandardNodeMaterial => {
      const n = pbrNodes(set, { size, tint, normal, roughness: rough });
      const m = new THREE.MeshStandardNodeMaterial();
      m.normalNode = n.normal;
      const w = weather(n.albedo, n.roughness);
      return space.finish(m, { albedo: w.albedo, rough: w.rough, ao: ao().mul(n.ao), far, home });
    };
    const plain = (color: N, rough: N, o: { metal?: number; reflect?: number; snow?: number; extra?: N; double?: boolean } = {}): THREE.MeshStandardNodeMaterial => {
      const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: o.double ? THREE.DoubleSide : THREE.FrontSide });
      const w = weather(color, rough, o.snow ?? 1);
      return space.finish(m, { albedo: w.albedo, rough: w.rough, ao: ao(), far, home, reflectivity: float(o.reflect ?? 0.04), ...(o.extra ? { extra: o.extra } : {}) });
    };

    const st = uv();
    const grainy = noise(st.mul(0.9)).g;
    const houseTone = hash(floor(space.flat.z.div(9)).add(70));

    // painted joinery: colour changes from house to house, flakes show wood
    const flake = smoothstep(0.66, 0.72, noise(st.mul(1.9)).g.add(noise(st.mul(0.4)).r.mul(0.12)));
    const paintTone = mix(mix(vec3(0.5, 0.47, 0.4), vec3(0.1, 0.13, 0.11), step(0.45, houseTone)), vec3(0.17, 0.08, 0.06), step(0.8, houseTone));
    const slates = st.mul(vec2(3.6, 4.4)).toVar();
    const slateRow = floor(slates.y);
    const slateCell = vec2(slates.x.add(slateRow.mul(0.5)), slates.y);
    const slateTone = hash(floor(slateCell.x).add(slateRow.mul(57)).add(1000));
    const slateEdge = smoothstep(0, 0.06, fract(slateCell.x)).mul(smoothstep(0, 0.1, fract(slateCell.y)));

    const snow = new THREE.MeshStandardNodeMaterial();
    const p = space.flat;
    const sparkle = pow(noise(p.xz.mul(7.3).add(p.yy.mul(3.1))).b, 40).mul(space.storm.mul(0).add(1));
    const snowAlbedo = drowned ? vec3(0.17, 0.17, 0.12).mul(noise(p.xz.mul(0.4)).r.add(0.5)) : vec3(0.8, 0.85, 0.92).mul(noise(p.xz.mul(0.24)).r.mul(0.2).add(0.88));
    // light sinks into snow and comes out again: a cool glow in the shaded side
    space.finish(snow, { albedo: snowAlbedo, rough: float(drowned ? 1 : 0.62), ao: ao(), far, home, extra: drowned ? vec3(0) : vec3(0.018, 0.024, 0.038).add(space.air(p).mul(sparkle).mul(1.5)) });

    // advertisement painted on brick decades ago: worn through, but the courses still show
    const old = texture(murals, st).rgb;
    const bricks = texture(brickA.map, vec2(space.flat.x, space.flat.y).div(1.7)).rgb;
    const wear = smoothstep(0.3, 0.62, noise(vec2(space.flat.x, space.flat.y).mul(0.21)).r.mul(0.6).add(noise(vec2(space.flat.x, space.flat.y).mul(1.7)).g.mul(0.4)));
    const muralColor = mix(bricks.mul(vec3(0.6, 0.5, 0.46)), old.mul(bricks.g.mul(1.6).add(0.5)), wear.mul(0.8).add(0.08));

    const signTexel = texture(signs, st);
    const signLight = drowned ? vec3(0) : space.lampColor.mul(smoothstep(-0.2, 1, st.y.mul(SHOP_SIGNS.length).fract())).mul(0.18);

    await breathe();
    const walls = {
      brickA: wall(brickA, 1.7, 0xd9c4bc, 1.1),
      brickB: wall(brickB, 1.5, 0xc8b4aa, 1.1),
      brickC: wall(brickC, 1.9, 0xcfc4b8, 1.0),
      plasterA: wall(plaster, 2.6, 0xc9a26a, 0.9),
      plasterB: wall(worn, 2.8, 0xb79488, 1.1),
      plasterC: wall(plaster, 2.4, 0x8d9a9c, 0.9),
      stone: wall(stone, 2.2, 0xb9b1a4, 1.1),
    };
    await breathe();
    const parts = {
      trim: plain(mix(paintTone.mul(grainy.mul(0.5).add(0.75)), vec3(0.2, 0.15, 0.1), flake.mul(0.8)), float(0.5).add(flake.mul(0.4)), { reflect: 0.045 }),
      iron: plain(mix(vec3(0.018, 0.02, 0.022), vec3(0.13, 0.055, 0.025), smoothstep(0.55, 0.75, noise(p.xy.add(p.zz).mul(0.9)).g)), float(0.45), { reflect: 0.06 }),
      slate: plain(vec3(0.07, 0.078, 0.092).mul(slateTone.mul(0.7).add(0.6)).mul(slateEdge.mul(0.7).add(0.3)), float(0.42).add(slateTone.mul(0.2)), { reflect: 0.05 }),
      door: plain(mix(vec3(0.12, 0.05, 0.035), vec3(0.03, 0.06, 0.055), step(0.5, houseTone)).mul(noise(vec2(st.x.mul(4), st.y.mul(0.35))).g.mul(0.9).add(0.55)), float(0.38), { reflect: 0.05 }),
      cloth: plain(mix(mix(vec3(0.2, 0.04, 0.035), vec3(0.035, 0.09, 0.07), step(0.5, houseTone)), vec3(0.45, 0.42, 0.35), step(0.5, fract(st.x.mul(1.6)))), float(0.9), { double: true }),
      sign: plain(mix(mix(vec3(0.025, 0.04, 0.035), vec3(0.06, 0.02, 0.018), step(0.5, houseTone)), vec3(0.62, 0.45, 0.2), signTexel.r), float(0.35), { extra: signTexel.r.mul(vec3(0.9, 0.62, 0.3)).mul(signLight), snow: 0 }),
      mural: plain(muralColor, float(0.85), { snow: 0.6 }),
      skylight: plain(vec3(0.05), float(0.25), { snow: 0, extra: drowned ? vec3(0) : skylightGlow(st, houseTone) }),
    };
    await breathe();
    return { ...walls, ...parts, snow, glass: windowGlass(space, far, drowned) };
  };
}

/** Warm panes between dark glazing bars, some with snow still lying on them. */
function skylightGlow(st: N, tone: N): N {
  const bars = smoothstep(0.03, 0.06, abs(fract(st.x.mul(2)).sub(0.5)).sub(0.5).abs()).mul(smoothstep(0.03, 0.06, abs(fract(st.y.mul(1.6)).sub(0.5)).sub(0.5).abs()));
  const lying = smoothstep(0.62, 0.45, noise(st.mul(0.35).add(tone)).r);
  return mix(vec3(1, 0.52, 0.2), vec3(0.95, 0.8, 0.6), step(0.6, tone)).mul(bars).mul(lying.mul(0.85).add(0.15)).mul(1.5);
}

/**
 * Window glass with rooms behind it.
 *
 * There is no geometry inside the houses. For every pixel the shader follows the view ray through
 * the pane into an imaginary box: five walls, a ceiling lamp, furniture, curtains, sometimes someone
 * awake. Because it is a real ray, the room shifts correctly as you fly past.
 */
export function windowGlass(space: StreetSpace, far: boolean, drowned: boolean, move?: (p: N) => N): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial();
  m.positionNode = space.vertex(move, false, far, far && !move ? attribute('home', 'float') : undefined);
  m.colorNode = Fn(() => {
    if (far) space.cutOff();
    const tag = attribute('tag', 'vec4');
    const seed = tag.x.toVar();
    const isShop = step(5, tag.y).toVar();
    const called = step(abs(seed.sub(space.guest.x)), 1e-5).mul(space.guest.y).toVar(); // you knocked
    const lit = mix(tag.y.sub(isShop.mul(10)), float(1.25), called).toVar();
    const size = tag.zw;
    const pane = uv().toVar(); // metres; x from the window centre, y from the sill
    const rnd = (k: number): N => fract(seed.mul(k * 91.7 + 13.1).add(k * 0.37));

    // view ray in the window's own axes: x along the wall, y up, z into the room
    const n = space.normal().toVar();
    const v = space.view().toVar();
    const along = vec3(n.z.negate(), 0, n.x);
    const d = vec3(dot(v, along), v.y.negate(), dot(v, n)).toVar(); // x sign is mirrored on purpose: only consistency matters
    d.z.assign(max(d.z, 0.04));

    const roomW = mix(float(1.7).add(rnd(1).mul(0.7)), float(2.8), isShop).toVar();
    const floorY = mix(float(-0.75), float(-0.6), isShop).toVar();
    const roomH = mix(float(2.85), float(3.3), isShop).toVar();
    const depth = mix(float(2.6).add(rnd(2).mul(1.6)), float(3.6), isShop).toVar();
    const shift = rnd(3).sub(0.5).mul(0.9).mul(isShop.oneMinus()).toVar();
    const o = vec3(pane.x.add(shift), pane.y, 0).toVar();

    const tx = select(d.x.greaterThan(0), roomW.sub(o.x), roomW.negate().sub(o.x)).div(select(abs(d.x).lessThan(1e-4), float(1e-4), d.x)).toVar();
    const ty = select(d.y.greaterThan(0), floorY.add(roomH).sub(o.y), floorY.sub(o.y)).div(select(abs(d.y).lessThan(1e-4), float(1e-4), d.y)).toVar();
    const tz = depth.div(d.z).toVar();
    const t = min(min(tx, ty), tz).max(0).toVar();
    const hit = o.add(d.mul(t)).toVar();
    const onSide = step(tx, min(ty, tz)).toVar();
    const onFlat = step(ty, min(tx, tz)).mul(onSide.oneMinus()).toVar();
    const onBack = float(1).sub(onSide).sub(onFlat).toVar();

    // wall paper, floor boards, back wall with a door or shelves and a picture
    const paper = mix(mix(vec3(0.6, 0.45, 0.3), vec3(0.34, 0.42, 0.36), step(0.4, rnd(4))), vec3(0.55, 0.3, 0.26), step(0.78, rnd(4))).toVar();
    const stripes = smoothstep(0.35, 0.65, fract(select(onBack.greaterThan(0.5), hit.x, hit.z).mul(5))).mul(0.12);
    const wallColor = paper.mul(float(0.92).add(stripes)).toVar();
    const bx = hit.x.add(rnd(5).sub(0.5).mul(1.2)).toVar();
    const inRect = (x0: number, x1: number, y0: number, y1: number): N => step(x0, bx).mul(step(bx, x1)).mul(step(y0, hit.y)).mul(step(hit.y, y1));
    const picture = inRect(-0.45, 0.2, 0.75, 1.3);
    const art = noise(vec2(bx, hit.y).mul(0.5).add(seed.mul(9))).rgb.mul(vec3(0.7, 0.55, 0.4));
    const shelf = inRect(0.45, 1.5, -0.7, 1.35);
    const books = mix(vec3(0.06, 0.035, 0.02), mix(vec3(0.4, 0.12, 0.06), vec3(0.12, 0.2, 0.24), hash(floor(bx.mul(24)).add(floor(hit.y.mul(3.2)).mul(31)).add(500))), step(0.16, fract(hit.y.mul(3.2))).mul(step(fract(hit.y.mul(3.2)), hash(floor(bx.mul(24)).add(7)).mul(0.3).add(0.62))));
    const goods = mix(vec3(0.18, 0.1, 0.05), mix(vec3(0.75, 0.55, 0.3), vec3(0.3, 0.35, 0.3), hash(floor(hit.x.mul(7)).add(floor(hit.y.mul(2.6)).mul(17)).add(200))), step(0.14, fract(hit.y.mul(2.6))).mul(step(fract(hit.x.mul(7)), 0.8)));
    const back = mix(mix(mix(wallColor, art, picture), books, shelf), goods, isShop);
    const boards = vec3(0.3, 0.17, 0.09).mul(hash(floor(hit.x.mul(7)).add(300)).mul(0.4).add(0.7));
    const flatColor = select(d.y.greaterThan(0), vec3(0.62, 0.56, 0.48), boards);
    const surface = back.mul(onBack).add(wallColor.mul(onSide)).add(flatColor.mul(onFlat)).toVar();

    // one lamp in the room: pendant, or a standing lamp low in a corner
    const pendant = step(0.45, rnd(6)).toVar();
    const lamp = vec3(mix(float(0.75), float(0), pendant).mul(sin(seed.mul(40)).sign()), mix(float(0.55), float(1.62), pendant).add(isShop.mul(0.55)), depth.mul(0.55)).toVar();
    const toLamp = lamp.sub(hit);
    const falloff = float(1.15).div(dot(toLamp, toLamp).add(0.55));
    const corner = smoothstep(0, 0.35, min(roomW.sub(abs(hit.x)), float(9))).mul(0.4).add(0.6);
    const nearest = max(dot(lamp.sub(o), d), 0).toVar();
    const miss = length(lamp.sub(o.add(d.mul(nearest))));
    const visible = step(nearest, t);
    const bulb = smoothstep(0.17, 0.12, miss).mul(visible).mul(2.6).add(smoothstep(0.75, 0, miss).mul(0.22));

    // furniture and people are flat shapes standing part way into the room
    const plane = (z: N): N => o.add(d.mul(z.div(d.z)));
    const q = plane(depth.mul(0.42)).toVar();
    const sofa = step(abs(q.x.sub(0.6)), 0.85).mul(step(q.y, smoothstep(0.85, 0.75, abs(q.x.sub(0.6))).mul(0.13).add(-0.02)));
    const plant = step(0.6, rnd(7)).mul(step(length(vec2(q.x.add(0.95), q.y.sub(0.35)).mul(vec2(1, 0.75))), noise(vec2(q.x, q.y).mul(0.55).add(seed)).g.mul(0.62).add(0.02)));
    const here = max(step(drowned ? 0.72 : 0.5, rnd(8)), called).mul(mix(float(1), step(0.55, rnd(15)), isShop)).toVar();
    const walk = sin(space.time.mul(0.16).add(seed.mul(60))).mul(0.55).mul(called.oneMinus()).toVar();
    const person = plane(depth.mul(mix(float(0.3), float(0.1), called))).toVar();
    const px = person.x.sub(walk).toVar();
    const head = length(vec2(px, person.y.sub(0.93)).mul(vec2(1.18, 1)));
    const shoulders = smoothstep(0.02, 0, abs(px).sub(mix(float(0.26), float(0.09), smoothstep(0.55, 0.8, person.y))));
    const figure = max(smoothstep(0.125, 0.115, head), shoulders.mul(step(person.y, 0.8))).mul(here);
    const shade = clamp(sofa.mul(isShop.oneMinus()).mul(0.8).add(plant.mul(isShop.oneMinus())), 0, 1);

    // curtains right behind the glass, moving a little
    const drawn = rnd(9).mul(rnd(9)).mul(rnd(9)).mul(1.1).add(0.12).toVar();
    const breeze = sin(space.time.mul(0.6).add(seed.mul(30)).add(pane.y)).mul(0.015);
    const fromEdge = size.x.mul(0.5).sub(abs(pane.x)).add(breeze);
    const cover = smoothstep(0.012, 0, fromEdge.sub(size.x.mul(0.5).mul(drawn))).mul(isShop.oneMinus()).mul(step(0.25, rnd(10))).mul(called.oneMinus());
    const folds = sin(pane.x.mul(68).add(sin(pane.y.mul(2.3)))).mul(0.22).add(0.72);
    const curtainColor = mix(vec3(0.75, 0.6, 0.42), vec3(0.55, 0.26, 0.18), step(0.5, rnd(11)));

    const warmth = mix(vec3(1, 0.52, 0.2), vec3(1, 0.76, 0.48), rnd(12)).toVar();
    const flicker = select(rnd(13).greaterThan(0.86), noise(vec2(space.time.mul(0.31), seed)).b.mul(0.6).add(0.4), float(1));
    const tv = step(0.88, rnd(14)).mul(isShop.oneMinus());
    const tone = mix(warmth, vec3(0.42, 0.6, 1).mul(flicker), tv).toVar();
    const room = surface.mul(falloff).mul(corner).mul(shade.mul(0.85).oneMinus()).add(vec3(bulb).mul(tv.oneMinus())).toVar();
    room.assign(mix(room, vec3(0.012), figure.mul(0.94)));
    room.assign(mix(room, curtainColor.mul(folds).mul(0.42), cover.mul(0.93)));
    if (!drowned) {
      // the shop window itself: goods on a cloth close behind the pane, under a string of small lamps
      const near = plane(float(0.42)).toVar();
      const slot = near.x.add(seed.mul(7)).div(0.36).toVar();
      const id = floor(slot).add(floor(seed.mul(900))).toVar();
      const hx = abs(fract(slot).sub(0.5)).mul(0.36).toVar();
      const tall = hash(id.add(1)).mul(0.62).add(0.2).toVar();
      const y = near.y.sub(0.2).toVar();
      const up = y.div(tall).toVar();
      const kind = hash(id.add(2)).toVar();
      const box = float(0.13);
      const bottle = mix(float(0.075), float(0.025), smoothstep(0.55, 0.72, up));
      const ball = sin(up.clamp(0, 1).mul(3.14)).mul(0.15);
      const wide = select(kind.lessThan(0.4), box, select(kind.lessThan(0.7), bottle, ball));
      const thing = smoothstep(0.004, 0, hx.sub(wide)).mul(step(0, y)).mul(step(y, tall)).mul(step(0.14, hash(id.add(3))));
      const cloth = step(y, 0);
      const hue = hash(id.add(4));
      const colour = mix(mix(vec3(0.5, 0.07, 0.05), vec3(0.72, 0.5, 0.2), step(0.35, hue)), mix(vec3(0.1, 0.24, 0.2), vec3(0.75, 0.7, 0.6), step(0.8, hue)), step(0.58, hue));
      const band = smoothstep(0.03, 0.02, abs(up.sub(0.5))).mul(0.6);
      const shaded = mix(colour, vec3(0.85, 0.7, 0.42), band).mul(smoothstep(0.17, 0, hx).mul(0.55).add(0.45)).mul(up.mul(0.35).add(0.75));
      const shown = mix(vec3(0.3, 0.05, 0.05), vec3(0.09, 0.13, 0.12), step(0.5, rnd(16))).mul(smoothstep(-0.7, 0.1, y).mul(0.5).add(0.3));
      room.assign(mix(room, shown, cloth.mul(isShop)));
      room.assign(mix(room, shaded.mul(0.62), thing.mul(isShop)));
      const sag = size.y.sub(0.16).sub(sin(fract(pane.x.div(0.85)).mul(3.14)).mul(0.1));
      const bead = length(vec2(fract(pane.x.mul(9)).sub(0.5).div(9), pane.y.sub(sag)));
      room.addAssign(smoothstep(0.02, 0.006, bead).mul(5).add(smoothstep(0.09, 0, bead).mul(0.3)).mul(isShop));
    }
    const inside = room.mul(tone).mul(lit).mul(drowned ? 0 : 2.6).toVar();
    if (!drowned) inside.addAssign(surface.mul(0.006)); // never perfectly black
    else inside.addAssign(surface.mul(vec3(0.004, 0.014, 0.014)));

    // the pane itself: old glass is wavy, dirty in the corners, and mirrors the street
    const wave = noise(pane.mul(0.35).add(seed.mul(5))).rg.sub(0.5).mul(0.05);
    const gn = normalize(n.add(along.mul(wave.x)).add(vec3(0, wave.y, 0)));
    const facing = clamp(dot(gn, v), 0, 1);
    const fresnel = float(0.05).add(pow(facing.oneMinus(), 5).mul(0.95)).toVar();
    const mirror = space.mirror(space.flat, reflect(v.negate(), gn), float(0.03));
    const edge = min(size.x.mul(0.5).sub(abs(pane.x)), min(pane.y, size.y.sub(pane.y)));
    const frost = drowned
      ? smoothstep(0.3, 0.7, noise(pane.mul(0.4).add(seed)).r).mul(0.5)
      : smoothstep(0.26, 0.0, edge.sub(noise(pane.mul(1.3).add(seed)).g.mul(0.2))).mul(0.42);
    const grime = (drowned ? vec3(0.06, 0.08, 0.05) : vec3(0.5, 0.58, 0.7)).mul(space.air(space.flat).mul(0.3).add(space.fogColor.mul(0.5)));
    const c = mix(inside.mul(fresnel.oneMinus()), grime.add(inside.mul(0.5)), frost).add(mirror.mul(fresnel));
    // under the desk lamp of the outer room the panes catch a little light
    return vec4(c.add(vec3(1, 0.7, 0.4).mul(space.deskLight).mul(0.012)), 1);
  })();
  return m;
}

/** Painted shop names, stacked in one texture. */
async function signAtlas(): Promise<THREE.CanvasTexture> {
  const c = document.createElement('canvas');
  const rowH = 104;
  c.width = 1024;
  c.height = rowH * SHOP_SIGNS.length;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const faces = ['600 {} Didot, "Bodoni MT", Georgia, serif', 'italic 500 {} "Iowan Old Style", Palatino, Georgia, serif', '600 {} "Gill Sans", "Trebuchet MS", sans-serif'];
  for (const [i, text] of SHOP_SIGNS.entries()) {
    let size = 66;
    do g.font = faces[i % faces.length]!.replace('{}', `${size--}px`);
    while (g.measureText(text).width > 940);
    g.fillText(text, c.width / 2, rowH * (i + 0.5));
    await breathe();
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

/** Two big painted advertisements, side by side. */
async function muralAtlas(): Promise<THREE.CanvasTexture> {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 600;
  const g = c.getContext('2d')!;
  const text = (s: string, x: number, y: number, font: string, color: string, spread = 0): void => {
    g.font = font;
    g.fillStyle = color;
    g.letterSpacing = `${spread}px`;
    g.fillText(s, x, y);
  };
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // a hotel
  g.fillStyle = '#23353c';
  g.fillRect(0, 0, 512, 600);
  g.strokeStyle = '#c9b88d';
  g.lineWidth = 9;
  g.strokeRect(22, 22, 468, 556);
  text('SLEEP', 256, 118, '700 104px Didot, Georgia, serif', '#dccfa8', 10);
  text('above the snow', 256, 208, 'italic 50px Palatino, Georgia, serif', '#d9b98a');
  g.fillStyle = '#d8c48e';
  g.beginPath();
  g.arc(256, 338, 82, 0, 7);
  g.fill();
  g.fillStyle = '#23353c';
  g.beginPath();
  g.arc(292, 318, 74, 0, 7);
  g.fill();
  text('HOTEL MERIDIAN', 256, 474, '600 44px Didot, Georgia, serif', '#dccfa8', 4);
  text('ROOMS BY THE NIGHT', 256, 530, '500 26px "Gill Sans", sans-serif', '#c9b88d', 5);
  await breathe();
  // a clockmaker
  g.fillStyle = '#6d2a1d';
  g.fillRect(512, 0, 512, 600);
  g.fillStyle = '#d6c49a';
  g.fillRect(536, 26, 464, 118);
  text('HOLLOWAY', 768, 88, '700 66px "Gill Sans", "Trebuchet MS", sans-serif', '#5b2016', 6);
  g.strokeStyle = '#d6c49a';
  g.lineWidth = 12;
  g.beginPath();
  g.arc(768, 300, 122, 0, 7);
  g.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.lineWidth = i % 3 ? 5 : 11;
    g.beginPath();
    g.moveTo(768 + Math.cos(a) * 94, 300 + Math.sin(a) * 94);
    g.lineTo(768 + Math.cos(a) * 110, 300 + Math.sin(a) * 110);
    g.stroke();
  }
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(768 + 48, 300 - 40);
  g.lineTo(768, 300);
  g.lineTo(768 - 8, 300 - 84);
  g.stroke();
  text('CLOCKS & REPAIRS', 768, 476, '600 42px Didot, Georgia, serif', '#d6c49a', 3);
  text('since the first snow', 768, 532, 'italic 36px Palatino, Georgia, serif', '#d6c49a');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
