import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, abs, attribute, cos, float, floor, fract, fwidth, max, min, mix, normalGeometry, normalize, positionGeometry, positionWorld, select, sin, smoothstep, step, varying, vec2, vec3 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import { Batch, type Paint } from './batch';
import { FOOTPRINTS } from './footprints';
import { DISC, DOME, HALL, HOZOMON, STREET, TOWER, WATER } from './plan';
import { lampPoints } from './sky';
import type { TokyoSpace } from './space';

export interface House { x: number; z: number; w: number; d: number; turn: number; h: number; seed: number }

/** Storeys from the map where it has them; the rest is what stands there: mostly three to six, more by the big road. */
export function houses(): House[] {
  const random = rng(77);
  const out: House[] = [];
  for (let i = 0; i < FOOTPRINTS.length; i += 6) {
    const [x, z, w, d, turn, floors] = FOOTPRINTS.slice(i, i + 6) as [number, number, number, number, number, number];
    const seed = random();
    const beside = Math.abs(x) < 26 && z < 8 && z > -190;
    const guess = beside ? 2 + Math.floor(seed * 2) : z > 8 ? 4 + Math.floor(seed * 6) : 2 + Math.floor(seed ** 1.4 * 7);
    // small plots do not carry towers
    const n = floors || Math.min(guess, 2 + Math.floor(Math.sqrt(w * d) / 2.6));
    out.push({ x, z, w, d, turn: turn / 100, h: n * 3.15 + 1 + seed * 0.8, seed });
  }
  return out;
}
/** Houses beyond the edge of the map data, out to the haze: no real plots, only the right kind of roofscape. */
function farther(): House[] {
  const random = rng(12);
  const out: House[] = [];
  for (let i = 0; i < 1500; i++) {
    const a = random() * Math.PI * 2;
    const r = 330 + 760 * random() ** 0.8;
    const [x, z] = [Math.sin(a) * r, -190 + Math.cos(a) * r];
    if (Math.abs(x) < 285 && z < 145 && z > -575) continue;
    if (x > 560 && x < 720) continue; // the river
    const tall = random() < 0.07;
    out.push({ x, z, w: 12 + random() * 20, d: 11 + random() * 16, turn: Math.round(random() * 2) * 0.2 - 0.08, h: (tall ? 34 + random() * 50 : 9 + random() * 21), seed: random() });
  }
  return out;
}

/** Offices, flats and shops round the temple, a sea of lit and dark windows. One draw call for all of them. */
function blocks(space: TokyoSpace, list: readonly House[]): THREE.Mesh {
  // a box without floor; the top is lowered inside a parapet by the shader's shading only
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const g = new THREE.InstancedBufferGeometry();
  for (const [k, a] of Object.entries(box.attributes)) g.setAttribute(k, a);
  g.setIndex(box.index);
  g.instanceCount = list.length;
  g.setAttribute('plot', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((h) => [h.x, h.z, h.w, h.d])), 4));
  g.setAttribute('high', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((h) => [h.h, h.turn, h.seed])), 3));
  const m = new THREE.MeshStandardNodeMaterial();
  const plot = attribute('plot', 'vec4');
  const high = attribute('high', 'vec3');
  const turned = (v: N): N => vec3(v.x.mul(cos(high.y)).add(v.z.mul(sin(high.y))), v.y, v.z.mul(cos(high.y)).sub(v.x.mul(sin(high.y))));
  const foot = vec3(plot.x, 0, plot.y);
  const own = positionGeometry.mul(vec3(plot.z, high.x, plot.w));
  const up = space.grown(foot);
  m.positionNode = turned(own).add(foot).sub(vec3(0, up.oneMinus().mul(high.x.add(9)), 0));
  const n = normalize(varying(turned(normalGeometry)));
  const p = varying(own).toVar();
  const size = varying(plot.zw);
  const seed = varying(high.z);
  const tall = varying(high.x);
  const flatN = varying(normalGeometry);
  const roof = step(0.5, flatN.y);
  const across = select(abs(flatN.x).greaterThan(0.5), p.z, p.x);
  const wide = select(abs(flatN.x).greaterThan(0.5), size.y, size.x);
  const kind = fract(seed.mul(17.3));
  const bay = mix(float(1.7), float(3.3), kind);
  const st = vec2(across.add(wide.mul(0.5)).div(bay), p.y.sub(0.6).div(3.15)).toVar();
  const cell = floor(st).toVar();
  const q = fract(st);
  const far = max(fwidth(st.x), fwidth(st.y));
  const sharp = smoothstep(0.55, 0.16, far).toVar();
  const pane = smoothstep(0.13, 0.17, q.x).mul(smoothstep(0.9, 0.86, q.x)).mul(smoothstep(mix(float(0.12), float(0.32), kind), mix(float(0.15), float(0.35), kind), q.y)).mul(smoothstep(0.84, 0.8, q.y));
  // window frames, a curtain on one side, a railing before every second house's windows
  const frame = smoothstep(0.018, 0.01, abs(q.x.sub(0.5))).add(smoothstep(0.012, 0.006, abs(q.y.sub(0.66)))).min(1);
  const curtain = smoothstep(0.02, 0, abs(fract(q.x.mul(9)).sub(0.5)).sub(0.3)).mul(0.35).add(0.65);
  const rail = step(0.5, fract(seed.mul(3.3))).mul(step(q.y, 0.42)).mul(smoothstep(0.3, 0.2, abs(fract(q.x.mul(bay).mul(5)).sub(0.5))).max(step(0.385, q.y))).mul(step(0.5, cell.y));
  const inside = step(p.y, tall.sub(1.2)).mul(roof.oneMinus());
  const dice = noise(cell.add(vec2(seed.mul(211), flatN.x.mul(7).add(flatN.z.mul(3)))).add(0.5).div(256)).b;
  const cold = noise(cell.add(vec2(seed.mul(71), 9)).add(0.5).div(256)).b;
  const open = step(0.7, dice);
  const warmth = mix(vec3(1, 0.68, 0.36), vec3(0.82, 0.93, 1), step(0.72, cold));
  const blind = mix(float(1), smoothstep(0.2, 0.8, q.y).mul(0.6).add(0.4), cold);
  const shop = step(cell.y, 0.5).mul(step(0.42, fract(seed.mul(9.1).add(floor(across.div(5.2)).mul(0.37)))));
  const panes = pane.mul(inside).toVar();
  const light = panes.mul(open).mul(dice.mul(0.75).add(0.12)).mul(blind).mul(curtain).mul(frame.mul(-0.85).add(1)).mul(rail.mul(-0.9).add(1)).mul(warmth);
  // seen from far away only the average is left
  const average = warmth.mul(0.085).mul(inside);
  // shop windows on the ground floor: shelves, things on them, posts between
  const things = noise(floor(vec2(across.mul(4.5), p.y.mul(3.2))).add(seed.mul(83)).add(0.5).div(256)).b;
  const shelf = things.mul(0.95).add(0.12).mul(smoothstep(0.1, 0.16, fract(p.y.mul(1.6)))).mul(smoothstep(0.02, 0.05, abs(fract(across.div(1.3)).sub(0.5))));
  const shopLight = shop.mul(roof.oneMinus()).mul(smoothstep(0.25, 0.4, p.y)).mul(smoothstep(3.2, 2.7, p.y)).mul(vec3(1, 0.77, 0.52)).mul(shelf).mul(0.95);
  const stain = noise(vec2(across.mul(0.06).add(seed.mul(9)), p.y.mul(0.012))).g.mul(0.5).add(0.62);
  const wall = mix(mix(vec3(0.32, 0.31, 0.3), vec3(0.4, 0.34, 0.27), step(0.6, kind)), vec3(0.22, 0.17, 0.15), step(0.85, kind)).mul(fract(seed.mul(5.7)).mul(0.6).add(0.5));
  const ledge = smoothstep(0.05, 0.02, q.y).add(smoothstep(0.95, 0.98, q.y)).mul(sharp).mul(0.35);
  const rim = min(p.x.add(size.x.mul(0.5)), min(size.x.mul(0.5).sub(p.x), min(p.z.add(size.y.mul(0.5)), size.y.mul(0.5).sub(p.z))));
  const top = mix(vec3(0.13, 0.13, 0.14).mul(noise(p.xz.mul(0.05).add(seed)).r.add(0.5)), vec3(0.3), smoothstep(0.35, 0.3, rim));
  const albedo = mix(mix(wall.mul(stain).mul(ledge.oneMinus()), vec3(0.05, 0.055, 0.065), panes.mul(sharp)), mix(top, vec3(0.64, 0.62, 0.6), space.dusted(positionWorld, vec3(0, 1, 0), float(0.55)).mul(0.7)), roof);
  // the glow of the streets climbs up the walls
  const street = vec3(1, 0.6, 0.32).mul(smoothstep(19, 0, positionWorld.y).pow(1.6)).mul(smoothstep(34, 14, abs(positionWorld.x)).mul(smoothstep(-190, -170, positionWorld.z)).mul(0.7).add(1.1)).mul(smoothstep(9, 24, space.eye.y).mul(0.75).add(0.25)).mul(roof.oneMinus()).add(mix(vec3(0.03, 0.021, 0.014), vec3(0.085, 0.05, 0.026), roof));
  space.finish(m, { albedo, normal: n, rough: mix(float(0.85), float(0.25), panes.mul(sharp)), extra: mix(average, light, sharp).add(shopLight).add(albedo.mul(street)).mul(varying(up)) });
  m.normalNode = undefined as never;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}

/** What stands on flat roofs: stair heads, water tanks, cooling units, railings. */
async function roofs(inner: Batch, outer: Batch, list: readonly House[], breathe: () => Promise<void>): Promise<number[]> {
  const random = rng(31);
  const lamps: number[] = [];
  const grey: Paint[] = [{ c: 0x8a8a88, snow: 0.6 }, { c: 0x6e7376, snow: 0.6 }, { c: 0xa7a296, snow: 0.6 }];
  for (const [i, h] of list.entries()) {
    if (i % 50 === 0) await breathe();
    const far = Math.hypot(h.x - DOME.centre.x, h.z - DOME.centre.z);
    if (far > DISC + 60 || h.w * h.d < 40) continue;
    // houses at the rim are still in the ground while the globe is small
    const b = far < DISC - 72 ? inner : outer;
    b.place(h.x, h.h, h.z, h.turn, () => {
      const p = grey[Math.floor(random() * 3)]!;
      b.box(p, Math.min(h.w * 0.4, 4), 2.4, Math.min(h.d * 0.4, 3.6), (random() - 0.5) * h.w * 0.4, -0.02, (random() - 0.5) * h.d * 0.4);
      for (let i = 0; i < 2 + random() * 4; i++) b.box(grey[Math.floor(random() * 3)]!, 0.9, 0.9 + random() * 0.6, 0.7, (random() - 0.5) * h.w * 0.8, 0, (random() - 0.5) * h.d * 0.8);
      if (random() < 0.24) b.post({ c: 0x9c8d72, snow: 0.6 }, 0.9, 1.8, (random() - 0.5) * h.w * 0.5, 0.5, (random() - 0.5) * h.d * 0.5, 10);
    });
    if (h.h > 24) lamps.push(h.x + h.w * 0.4, h.h + 2.6, h.z + h.d * 0.4, 10 + 0.8);
  }
  return lamps;
}

/**
 * The broadcasting tower across the river: three legs that become a circle, two decks, a mast. Drawn
 * smaller and nearer by the same factor, so it stands in the right direction at the right height.
 */
const NEARER = 0.8;
function tower(space: TokyoSpace): THREE.Group {
  const b = new Batch();
  const steel: Paint = { c: 0xb9c8d2, rough: 0.5, glow: 0x7fb4dc, power: 0.17 };
  const violet: Paint = { ...steel, glow: 0x9fc4e6, power: 0.34 };
  const r = (y: number): number => (y < 350 ? 34 - 20.5 * (y / 350) ** 0.85 : 13.5 - 3.5 * ((y - 350) / 147));
  const rings = 27;
  const n = 12;
  for (let i = 0; i < rings; i++) {
    const [y0, y1] = [(i / rings) * 497, ((i + 1) / rings) * 497];
    for (let k = 0; k < n; k++) {
      const [a, c, e] = [(k / n) * 6.2832, ((k + 0.5) / n) * 6.2832, ((k + 1) / n) * 6.2832];
      const at = (y: number, u: number): [number, number, number] => [Math.cos(u) * r(y), y, Math.sin(u) * r(y)];
      b.bar(steel, at(y0, a), at(y1, c), 1.7);
      b.bar(steel, at(y0, e), at(y1, c), 1.7);
      b.bar(steel, at(y0, a), at(y0, e), 1.1);
    }
  }
  b.post({ c: 0x3a4c5c, glow: 0x5a86b0, power: 0.12 }, 7, 497, 0, 0, 0, 12, 5);
  b.lathe(violet, [[13, 338], [24, 350], [26, 358], [24, 364], [15, 368]], 0, 0, 0, 28);
  b.lathe({ c: 0xffffff, glow: 0xffe9c8, power: 1.1 }, [[25.6, 353], [26.4, 357]], 0, 0, 0, 28);
  b.lathe(violet, [[11, 440], [18, 446], [18, 453], [11, 457]], 0, 0, 0, 24);
  b.lathe({ c: 0xffffff, glow: 0xffe9c8, power: 0.9 }, [[18.3, 447], [18.3, 450]], 0, 0, 0, 24);
  b.post(steel, 4, 137, 0, 497, 0, 10, 2.4);
  for (const y of [510, 545, 580]) b.post(violet, 5.2, 9, 0, y, 0, 10);
  const mesh = new THREE.Mesh(b.geometry(), painted(space));
  const eye = { x: 0, z: -250 };
  mesh.position.set(eye.x + (TOWER.x - eye.x) * NEARER, 0, eye.z + (TOWER.z - eye.z) * NEARER);
  mesh.scale.setScalar(NEARER);
  const p = mesh.position;
  const lamps = lampPoints(space, [634, 497, 375].flatMap((y) => [p.x, p.y + y * NEARER, p.z, 10 + 4]));
  const g = new THREE.Group();
  g.add(mesh, lamps);
  return g;
}

/** Material for everything a Batch has collected: painted wood, stone, tiles, metal. */
export function painted(space: TokyoSpace, wet = 0): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  const tint = attribute('tint', 'vec4');
  const shine = attribute('shine', 'vec4');
  const p = positionWorld;
  const n = normalize(varying(attribute('normal', 'vec3')));
  // dust, rain marks and worn paint: nothing here is new
  const grime = noise(vec2(p.x.add(p.z).mul(0.23), p.y.mul(0.11))).r.mul(0.5).add(noise(vec2(p.x.sub(p.z).mul(1.7), p.y.mul(1.1))).g.mul(0.36)).add(0.6);
  const lying = space.dusted(p, n, shine.w).mul(step(0.01, shine.w));
  const albedo = mix(tint.rgb.mul(grime), vec3(0.7, 0.74, 0.8), lying);
  space.finish(m, { albedo, rough: mix(tint.w.add(grime.sub(1).mul(0.25)), float(0.9), lying).clamp(0.2, 1), gloss: tint.w.oneMinus().mul(0.35).add(wet), extra: shine.rgb });
  return m;
}

/** The ground: granite slabs in the street, bigger ones in the temple yard, asphalt where cars drive. */
function ground(space: TokyoSpace): THREE.Mesh {
  // a fine middle and a coarse rest
  const parts = new THREE.PlaneGeometry(1500, 1500, 60, 60).rotateX(-Math.PI / 2).translate(DOME.centre.x, 0, DOME.centre.z);
  const m = new THREE.MeshStandardNodeMaterial();
  m.positionNode = space.flow(positionGeometry);
  const p = positionWorld;
  const pave = Fn(([size]: [N]) => {
    const st = p.xz.div(size).toVar();
    const row = floor(st.y);
    const q = vec2(st.x.add(row.mod(2).mul(0.5)), st.y);
    const c = floor(q);
    const f = fract(q);
    const line = max(fwidth(q.x), fwidth(q.y)).toVar();
    const e = min(min(f.x, f.x.oneMinus()).mul(size.x), min(f.y, f.y.oneMinus()).mul(size.y));
    const joint = smoothstep(0.026, 0.006, e).mul(smoothstep(0.5, 0.14, line));
    return vec2(noise(c.add(0.5).div(256)).b, joint);
  });
  const inStreet = step(abs(p.x), STREET.back).mul(step(p.z, 10)).mul(step(-205, p.z)).toVar();
  const yard = step(p.z, 12).mul(step(HALL.z - 40, p.z)).mul(step(abs(p.x), mix(float(9), float(76), step(p.z, -178)))).max(step(abs(p.x), 11).mul(step(p.z, 13)).mul(step(-3, p.z))).toVar();
  const slabs = pave(vec2(0.92, 0.46)).toVar();
  const large = pave(vec2(1.2, 0.6)).toVar();
  const slab = mix(large, slabs, inStreet).toVar();
  const damp = smoothstep(0.36, 0.62, noise(p.xz.mul(0.075)).r.mul(0.7).add(noise(p.xz.mul(0.43)).g.mul(0.3))).toVar();
  const speck = noise(p.xz.mul(2.1)).b.sub(0.5).mul(0.2).add(1);
  const stone = mix(vec3(0.13, 0.13, 0.135), vec3(0.24, 0.235, 0.23), slab.x.mul(0.7)).mul(speck).mul(slab.y.mul(-0.6).add(1));
  // the wide road at the front has lane lines and a crossing
  const front = smoothstep(14.5, 15, p.z).mul(smoothstep(40, 39.5, p.z));
  const middle = smoothstep(0.1, 0.06, abs(p.z.sub(27))).add(smoothstep(0.08, 0.05, abs(abs(p.z.sub(27)).sub(6))).mul(step(0.5, fract(p.x.div(9)))));
  const zebra = step(abs(abs(p.x).sub(13)), 2.4).mul(step(0.5, fract(p.z.div(0.95)))).mul(step(abs(p.z.sub(27)), 11));
  // hundreds of feet have trodden the snow away here
  const trodden = smoothstep(11, 13, p.z).mul(smoothstep(44, 36, p.z)).mul(smoothstep(60, 30, abs(p.x)));
  const asphalt = vec3(0.045, 0.046, 0.05).mul(noise(p.xz.mul(0.8)).g.mul(0.7).add(0.7)).add(middle.add(zebra).min(1).mul(front).mul(0.33).mul(noise(p.xz.mul(1.1)).r.add(0.2)));
  const dry = mix(asphalt, stone, yard);
  // no snow under the roofs of the gates and the water pavilion
  const under = (x: number, z: number, w: number, d: number): N => smoothstep(w + 1, w - 1.4, abs(p.x.sub(x))).mul(smoothstep(d + 1, d - 1.4, abs(p.z.sub(z))));
  const open = under(0, HOZOMON.z, 13.4, 7.4).max(under(0, 0, 8, 5.2)).max(under(WATER.x, WATER.z, 4.8, 4.8)).oneMinus();
  // street lamps between the houses, one every thirty metres or so
  const lane = p.xz.div(vec2(17, 19)).add(noise(p.xz.div(410)).rg.mul(1.4)).toVar();
  const pool = smoothstep(0.5, 0, fract(lane).sub(0.5).length()).pow(1.7).mul(noise(floor(lane).add(0.5).div(256)).b.mul(0.8).add(0.45));
  // the wide open ground round the temple has only a few lamps of its own
  const garden = smoothstep(-172, -186, p.z).mul(smoothstep(-352, -336, p.z)).mul(smoothstep(150, 120, abs(p.x)));
  const lamps = vec3(1, 0.6, 0.3).mul(garden.mul(-0.88).add(1)).mul(trodden.mul(-0.75).add(1)).mul(pool).mul(yard.oneMinus()).mul(1.25).toVar();
  const lying = space.dusted(p, vec3(0, 1, 0), float(0.5)).mul(open).mul(trodden.mul(-0.9).add(1)).mul(mix(mix(float(0.75), float(0.3), yard), float(0.08), inStreet)).mul(0.7).toVar();
  const wet = damp.mul(0.62).add(0.38).mul(lying.oneMinus()).toVar();
  const albedo = mix(dry.mul(wet.mul(-0.42).add(1)), vec3(0.62, 0.66, 0.73), lying);
  const wobble = noise(p.xz.mul(0.83)).rg.sub(0.5).mul(0.035).add(vec2(slab.x.sub(0.5), noise(p.xz.mul(0.11)).g.sub(0.5)).mul(0.03));
  const n = normalize(vec3(wobble.x, 1, wobble.y));
  const mirrored = space.mirror(p, n).mul(wet).mul(slab.y.mul(-0.7).add(1)).mul(0.24);
  space.finish(m, { albedo, normal: n, rough: mix(float(0.62), float(0.22), wet), gloss: wet.mul(0.7), extra: mirrored.add(lamps.mul(albedo.mul(2).add(0.05))) });
  const mesh = new THREE.Mesh(parts, m);
  mesh.frustumCulled = false;
  return mesh;
}

export class Town {
  readonly group = new THREE.Group();
  /** only while you stand inside the globe */
  readonly beyond = new THREE.Group();
  readonly list = houses();

  async build(space: TokyoSpace, breathe: () => Promise<void>): Promise<void> {
    this.group.add(ground(space));
    await breathe();
    this.group.add(blocks(space, this.list));
    await breathe();
    const b = new Batch();
    const rim = new Batch();
    const red = await roofs(b, rim, this.list, breathe);
    await breathe();
    const tops = new THREE.Mesh(await b.cut(breathe), painted(space));
    this.group.add(tops);
    this.beyond.add(new THREE.Mesh(await rim.cut(breathe), tops.material));
    await breathe();
    const lots = farther();
    const lamps = [...red];
    const random = rng(8);
    for (const h of lots) if (h.h > 40) lamps.push(h.x, h.h + 1.5, h.z, 10 + 1.6);
    // street lamps between the houses
    for (let i = 0; i < 420; i++) {
      const a = random() * 6.283;
      const r = 90 + random() * 700;
      lamps.push(Math.sin(a) * r, 5.5, -170 + Math.cos(a) * r, (random() < 0.3 ? 20 : 0) + 0.8 + random() * 0.8);
    }
    // in the lanes near by, wherever no house stands
    for (let i = 0; i < 900; i++) {
      const [x, z] = [(random() - 0.5) * 440, 90 - random() * 420];
      if (i % 60 === 0) await breathe();
      if ((Math.abs(x) < 12 && z < 16) || (Math.abs(x) < 70 && z < -178 && z > -330)) continue;
      if (this.list.some((h) => Math.abs(h.x - x) < 24 && Math.abs(h.z - z) < 24 && Math.hypot(Math.max(Math.abs(h.x - x) - h.w / 2, 0), Math.max(Math.abs(h.z - z) - h.d / 2, 0)) < 0.7)) continue;
      lamps.push(x, 5, z, 2.4 + random() * 1.4);
    }
    await breathe();
    this.beyond.add(blocks(space, lots), tower(space), lampPoints(space, lamps));
  }
}
