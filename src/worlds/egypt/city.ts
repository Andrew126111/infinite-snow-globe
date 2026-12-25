import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import {
  type N, Fn, abs, attribute, cameraPosition, clamp, exp, float, floor, fract, fwidth, hash, instanceIndex, length, max, mix, normalGeometry, normalLocal, normalize, positionGeometry, pow, sin,
  smoothstep, step, uv, varying, vec2, vec3, vec4,
} from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { groundAt, KHUFU_P, ROAD } from './plan';
import type { EgyptSpace } from './space';

/** Ground level of the valley below the plateau. */
const VALLEY = -57;

/**
 * Where the city begins, from the streets on the map: about 600 m east of Khufu's middle, and beyond a
 * slanting line to the north. Measured from Khufu, east and south.
 */
export function inTown(x: number, z: number): boolean {
  const e = x - KHUFU_P.x;
  const s = z - KHUFU_P.z;
  return (e > 590 + 40 * Math.sin(s * 0.011) && s < 1500) || (e > -420 && s < -900 - Math.max(0, -e) * 0.7 + Math.max(0, e - 100) * 0.55);
}
/** The same for the shader, with a soft edge: 0 = desert, 1 = city. */
export const townAt = (p: N): N => {
  const e = p.x.sub(KHUFU_P.x);
  const s = p.y.sub(KHUFU_P.z);
  const east = smoothstep(560, 680, e).mul(smoothstep(1900, 1300, s));
  const line = max(e.negate(), 0).mul(-0.7).add(max(e.sub(100), 0).mul(0.55)).sub(900);
  const north = smoothstep(40, -90, s.sub(line)).mul(smoothstep(-900, -250, e));
  return max(east, north);
};

/**
 * One block of flats, 1 x 1 x 1, with what stands on Cairo's roofs. `lift` is metres above the roof.
 * `plain` ones are for further back; `near` ones and `tower`s have more on top.
 */
function flats(kind: 'plain' | 'near' | 'tower'): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const lift: number[] = [];
  const index: number[] = [];
  /** a box without a bottom: middle and size as shares of the house, from and to in metres above the roof */
  const box = (x: number, z: number, w: number, d: number, from: number | null, to: number): void => {
    const g = new THREE.BoxGeometry(w, 1, d);
    const p = g.attributes.position!;
    const n = g.attributes.normal!;
    const first = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      const up = p.getY(i) > 0;
      pos.push(p.getX(i) + x, up || from !== null ? 1 : 0, p.getZ(i) + z);
      lift.push(up ? to : (from ?? 0));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    const list = g.index!.array;
    for (let i = 0; i < list.length; i += 3) if (n.getY(list[i]!) >= 0) index.push(first + list[i]!, first + list[i + 1]!, first + list[i + 2]!);
    g.dispose();
  };
  box(0, 0, 1, 1, null, 0);
  box(-0.2, 0.15, 0.3, 0.34, 0, 2.9); // stair house
  if (kind === 'near') {
    for (const s of [-1, 1]) {
      box(s * 0.485, 0, 0.03, 1, 0, 1.1);
      box(0, s * 0.485, 0.94, 0.03, 0, 1.1);
    }
    // water tanks on legs, and a room somebody added
    box(0.26, -0.28, 0.13, 0.13, 1.3, 3.1);
    box(0.08, -0.3, 0.12, 0.12, 1.1, 2.7);
    box(0.3, 0.26, 0.3, 0.36, 0, 2.6);
  } else if (kind === 'tower') {
    box(0.05, 0, 0.74, 0.78, 0, 3.4);
    box(-0.2, -0.2, 0.02, 0.02, 3.4, 11);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('lift', new THREE.BufferAttribute(new Float32Array(lift), 1));
  g.setIndex(index);
  return g;
}

/** A mosque with a dome and a minaret of the slender, stacked kind that Cairo is known for. In metres. */
function mosque(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const turned = (x: number, y: number, z: number, points: readonly (readonly [number, number])[], seg: number): void => void parts.push(new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), seg).toNonIndexed().translate(x, y, z));
  parts.push(new THREE.BoxGeometry(24, 11, 18).toNonIndexed().translate(0, 5.5, 0));
  turned(2, 11, 0, [[7, 0], [7, 2.5], [7.2, 4], [6.6, 7], [4.6, 9.8], [2, 11.5], [0, 12.4]], 18);
  parts.push(new THREE.BoxGeometry(4.6, 18, 4.6).toNonIndexed().translate(-10.5, 9, 7));
  turned(-10.5, 18, 7, [[2.1, 0], [2.1, 11], [3, 11.8], [3, 13], [1.8, 13], [1.8, 21], [2.6, 21.7], [2.6, 22.8], [1.2, 22.8], [1.2, 26], [1.7, 28], [1.2, 30], [0.25, 31], [0.12, 34.5], [0, 34.6]], 8);
  let n = 0;
  for (const p of parts) n += p.attributes.position!.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  let at = 0;
  for (const p of parts) {
    pos.set(p.attributes.position!.array, at);
    nor.set(p.attributes.normal!.array, at);
    at += p.attributes.position!.array.length;
    p.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

/** Haze between you and something far away. */
const mist = (space: EgyptSpace, middle: N): { thick: N; colour: N } => {
  const to = middle.sub(cameraPosition);
  const far = length(to);
  return { thick: varying(float(1).sub(exp(far.sub(350).max(0).div(-1600)))), colour: varying(space.haze(normalize(vec3(to.x, 1, to.z))).add(vec3(1, 0.5, 0.2).mul(0.02))) };
};

/** Turns, lifts and places a copy, and lets it rise out of the ground while the globe opens. */
const settle = (space: EgyptSpace, at: N, p: N): N => {
  const c = at.w.cos();
  const s = at.w.sin();
  const spin = (v: N): N => vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.x.mul(s).add(v.z.mul(c)));
  normalLocal.assign(spin(normalGeometry));
  const up = space.grown(at.xyz);
  return space.pulled(spin(p).mul(vec3(step(0.001, up), up, step(0.001, up))).add(at.xyz), at.xyz);
};

/**
 * Greater Cairo beyond the plateau: brick and concrete blocks of flats packed close, towers further
 * back, mosques with minarets, street lamps, and the lamps and cars of the road between the pyramids.
 */
export class City {
  readonly group = new THREE.Group();
  private readonly cars: THREE.InstancedBufferAttribute;
  private readonly road: THREE.CatmullRomCurve3;
  private readonly spot = new THREE.Vector3();

  constructor(private readonly space: EgyptSpace, low: boolean) {
    const random = rng(31);
    /** a random plot: most of them near the edge, where single houses can be made out */
    const plot = (spread: number): [number, number] => {
      for (;;) {
        const x = KHUFU_P.x - 450 + random() * 4200;
        const z = KHUFU_P.z - 3400 + random() * 4900;
        if (!inTown(x, z)) continue;
        // how far in: the first direction in which the city ends
        const edge = (dx: number, dz: number): number => { let d = 0; while (d < 2400 && inTown(x + dx * d, z + dz * d)) d += 60; return d; };
        const deep = Math.min(edge(-1, 0), edge(0, 1), edge(-0.7, 0.7));
        const seen = Math.hypot(x, z);
        // towards the desert in the west the houses thin out instead of ending in a wall
        const west = Math.min(1, Math.max(0.03, (x - KHUFU_P.x + 420) / 620));
        if (random() < Math.exp(-deep / spread) * west ** 1.5 && seen < 5200) return [x, z];
      }
    };
    const lamps: number[] = [];
    for (const [kind, count, spread] of [['near', low ? 250 : 620, 110], ['plain', low ? 1100 : 2900, 620], ['tower', low ? 50 : 150, 1100]] as const) {
      const place = new Float32Array(count * 4);
      const own = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        // houses stand in rows, wall to wall, along streets that run askew to the pyramids
        const [px, pz] = plot(spread);
        const row = 19;
        const u = Math.round((px * 0.94 + pz * 0.34) / row) * row;
        const v = Math.round((pz * 0.94 - px * 0.34) / (row * 1.35)) * row * 1.35;
        const x = u * 0.94 - v * 0.34;
        const z = u * 0.34 + v * 0.94;
        const block = Math.round(random() * 3) * (Math.PI / 2) + 0.347;
        place.set([x, VALLEY, z, block], i * 4);
        own.set(kind === 'tower' ? [16 + random() * 8, 36 + random() ** 2 * 26, 16 + random() * 7, random()] : [15 + random() * 5, 9 + random() ** 1.4 * 26, 15 + random() * 5, random()], i * 4);
        if (random() < 0.5) lamps.push(x + random() * 30 - 15, VALLEY + 7 + random() * 4, z + random() * 30 - 15, 0.4 + random() * 0.6);
      }
      this.group.add(this.houses(flats(kind), place, own, count));
    }
    const holy = low ? 14 : 30;
    const place = new Float32Array(holy * 4);
    for (let i = 0; i < holy; i++) place.set([...((): [number, number, number] => { const [x, z] = plot(700); return [x, VALLEY, z]; })(), random() * 0.6], i * 4);
    this.group.add(this.mosques(place, holy));

    // lamps along the road over the plateau: a post, a head and a pool of light on the ground
    this.road = new THREE.CatmullRomCurve3(ROAD.map(([x, z]) => new THREE.Vector3(x, groundAt(x, z), z)), false, 'centripetal');
    const long = this.road.getLength();
    const posts = Math.floor(long / 38);
    const pools: number[] = [];
    const t = new THREE.Vector3();
    for (let i = 0; i < posts; i++) {
      const p = this.road.getPointAt((i + 0.5) / posts, t);
      const side = i % 2 ? 6 : -6;
      const y = groundAt(p.x, p.z + side);
      pools.push(p.x, y, p.z + side, 0.8 + random() * 0.4);
      lamps.push(p.x, y + 8.4, p.z + side * 0.8, 0.95);
    }
    this.group.add(...this.lampPosts(pools), this.points(lamps, 1));

    const many = low ? 16 : 34;
    const lights = new Float32Array(many * 4);
    this.cars = new THREE.InstancedBufferAttribute(lights, 4);
    this.group.add(this.points(this.cars, 0));
    this.update(0);
  }

  private houses(g: THREE.BufferGeometry, place: Float32Array, own: Float32Array, count: number): THREE.Mesh {
    const { space } = this;
    g.setAttribute('own', new THREE.InstancedBufferAttribute(own, 4));
    g.setAttribute('place', new THREE.InstancedBufferAttribute(place, 4));
    const o = attribute('own', 'vec4');
    const at = attribute('place', 'vec4');
    const lift = attribute('lift', 'float');
    const real = positionGeometry.mul(o.xyz).add(vec3(0, lift, 0));
    const m = new THREE.MeshStandardNodeMaterial();
    m.positionNode = Fn(() => settle(space, at, real))();
    const seed = varying(o.w);
    const local = varying(real);
    const side = varying(normalGeometry);
    const roof = varying(step(o.y.add(0.01), real.y));
    const across = mix(local.x, local.z, step(0.5, abs(side.x)));
    // no two houses alike: windows of other widths and rhythms, blind side walls, shops below
    const pick = (k: number): N => fract(seed.mul(k));
    const cell = vec2(across.div(pick(23.7).mul(2.1).add(2.2)).add(pick(5.1)), local.y.div(3).add(0.001));
    const id = floor(cell).add(seed.mul(57)).add(side.x.mul(13)).add(side.z.mul(29));
    const inCell = fract(cell);
    const wallOnly = step(abs(side.y), 0.5).mul(roof.oneMinus());
    const roll = noise(id.mul(0.137)).b;
    const odd = noise(id.mul(0.291).add(0.4)).b; // balconies walled in, shutters, air conditioners: every opening differs
    const faced = step(0.34, fract(seed.mul(41.3).add(side.x.mul(0.31)).add(side.z.mul(0.57)))); // a third of the walls have no windows
    const pane = step(abs(inCell.x.sub(odd.mul(0.24).add(0.38))), pick(11.9).mul(0.12).add(0.1).add(odd.mul(0.07))).mul(step(abs(inCell.y.sub(0.52)), pick(31.3).mul(0.1).add(0.17))).mul(step(0.3, odd)).mul(faced);
    const lit = step(pick(17.9).mul(0.16).add(0.56), roll).mul(pane);
    const tone = fract(roll.mul(17.3));
    const window = mix(vec3(1, 0.6, 0.27), mix(vec3(1, 0.86, 0.66), vec3(0.62, 0.95, 0.88), step(0.86, tone)), step(0.6, tone)).mul(tone.mul(tone).mul(0.75).add(0.14));
    // windows smaller than a pixel would flicker: from there on their average is used
    const tiny = smoothstep(0.45, 1.1, max(fwidth(cell.x), fwidth(cell.y)));
    const glow = mix(window.mul(lit), vec3(1, 0.68, 0.36).mul(fract(seed.mul(7.7)).mul(0.05).add(0.022)), tiny).mul(wallOnly);
    // bare red brick between grey concrete frames, or plaster that was once cream
    const frame = max(step(0.9, inCell.y), step(0.92, inCell.x)).mul(tiny.oneMinus());
    const brick = mix(vec3(0.21, 0.095, 0.058), vec3(0.24, 0.215, 0.18), frame);
    const plaster = mix(vec3(0.33, 0.27, 0.19), vec3(0.25, 0.22, 0.2), step(0.8, seed));
    const dark = mix(float(1), float(0.35), pane.mul(tiny.oneMinus()).mul(wallOnly));
    const wall = mix(brick, plaster, step(0.55, seed)).mul(noise(vec2(across.div(23), local.y.div(31)).add(seed)).g.mul(0.8).add(0.35)).mul(dark);
    // street light washes up the walls from below, more of it on busy corners
    const street = vec3(1, 0.5, 0.19).mul(exp(local.y.max(0).div(-9)).mul(fract(seed.mul(13.1)).mul(1.2).add(0.4)).add(0.05));
    const air = mist(space, at.xyz);
    const clear = air.thick.oneMinus();
    space.finish(m, { albedo: wall.mul(clear), rough: float(0.95), extra: glow.add(wall.mul(street)).mul(clear).add(air.colour.mul(air.thick)) });
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    return mesh;
  }

  private mosques(place: Float32Array, count: number): THREE.Mesh {
    const { space } = this;
    const g = mosque();
    g.setAttribute('place', new THREE.InstancedBufferAttribute(place, 4));
    const at = attribute('place', 'vec4');
    const m = new THREE.MeshStandardNodeMaterial();
    m.positionNode = Fn(() => settle(space, at, positionGeometry.mul(1.15)))();
    const p = varying(positionGeometry);
    const bands = step(0.5, fract(p.y.div(1.6))).mul(0.2).add(0.85);
    // minarets carry green or white tubes of light on their balconies
    const ring = smoothstep(0.9, 0.3, abs(p.y.sub(30.6))).max(smoothstep(0.9, 0.3, abs(p.y.sub(40.4)))).mul(step(p.x, -7));
    const tube = mix(vec3(0.16, 1, 0.42), vec3(0.95, 0.98, 1), step(0.55, varying(hash(instanceIndex.add(2)))));
    const stone = vec3(0.36, 0.28, 0.19).mul(bands);
    const lit = vec3(1, 0.62, 0.3).mul(exp(p.y.div(-22)).mul(0.55).add(0.13));
    const air = mist(space, at.xyz);
    const clear = air.thick.oneMinus();
    space.finish(m, { albedo: stone.mul(clear), rough: float(0.9), extra: tube.mul(ring).mul(1.5).add(stone.mul(lit)).mul(clear.sqrt()).add(air.colour.mul(air.thick)) });
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Posts, and the warm pools below them. */
  private lampPosts(list: number[]): THREE.Object3D[] {
    const { space } = this;
    const n = list.length / 4;
    const own = new THREE.InstancedBufferAttribute(new Float32Array(list), 4);
    const place = (g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh => {
      g.setAttribute('post', own);
      const mesh = new THREE.Mesh(g, m);
      (mesh as unknown as { count: number }).count = n;
      mesh.frustumCulled = false;
      return mesh;
    };
    const o = attribute('post', 'vec4');
    const iron = new THREE.MeshStandardNodeMaterial();
    iron.positionNode = positionGeometry.mul(vec3(1, space.grown(o.xyz), 1)).add(o.xyz);
    space.finish(iron, { albedo: vec3(0.09, 0.085, 0.08), rough: float(0.6), vast: true });
    const pool = new THREE.MeshBasicNodeMaterial({ ...GLOW, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    pool.positionNode = positionGeometry.add(o.xyz).add(vec3(0, 0.45, 0));
    const r = length(uv().sub(0.5)).mul(2);
    pool.colorNode = vec4(vec3(1, 0.52, 0.2).mul(o.w).mul(0.3).mul(space.grown(o.xyz)), pow(clamp(r.oneMinus(), 0, 1), 1.7));
    const ground = place(new THREE.PlaneGeometry(34, 34).rotateX(-Math.PI / 2), pool);
    ground.renderOrder = 1;
    return [place(new THREE.CylinderGeometry(0.09, 0.14, 8.6, 6).translate(0, 4.3, 0), iron), ground];
  }

  /**
   * Points of light with a small halo. `steady` ones twinkle in the warm air; the others are cars, white
   * in front and red behind.
   */
  private points(list: number[] | THREE.InstancedBufferAttribute, steady: 0 | 1): THREE.Sprite {
    const { space } = this;
    const plane = new THREE.PlaneGeometry(1, 1);
    const own = Array.isArray(list) ? new THREE.InstancedBufferAttribute(new Float32Array(list), 4) : list;
    plane.setAttribute('lamp', own);
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    m.fog = false;
    const l = attribute('lamp', 'vec4');
    const at = l.xyz;
    const far = length(at.sub(cameraPosition));
    m.positionNode = space.pulled(at, at);
    // a lamp is never smaller than about a pixel and a half; its halo grows a little with distance
    const shrink = clamp(space.reach.add(110).div(far), 0, 1);
    m.scaleNode = vec2(max(l.w.mul(steady ? 5.5 : 3.4).mul(shrink), far.min(1400).mul(steady ? 0.0024 : 0.003)));
    const kind = hash(instanceIndex.add(5));
    const lamp = mix(vec3(1, 0.5, 0.17), mix(vec3(1, 0.84, 0.6), vec3(0.7, 0.95, 1), step(0.9, kind)), step(0.55, kind));
    const colour = steady ? lamp : mix(vec3(1, 0.07, 0.03), vec3(1, 0.93, 0.8), step(0.6, l.w));
    const shimmer = steady ? sin(space.time.mul(hash(instanceIndex).mul(2).add(1)).add(hash(instanceIndex.add(3)).mul(30))).mul(0.16).add(0.84) : float(1);
    const r = length(uv().sub(0.5)).mul(2);
    const shape = pow(clamp(r.oneMinus(), 0, 1), 3).mul(0.55).add(smoothstep(0.3, 0.1, r).mul(1.6));
    m.colorNode = vec4(colour.mul(l.w).mul(shimmer).mul(1.5).mul(exp(far.div(-4200))), shape.mul(space.grown(at)).mul(space.dust.mul(0.8).oneMinus()));
    const s = new THREE.Sprite(m);
    s.geometry = plane;
    s.count = own.count;
    s.frustumCulled = false;
    s.renderOrder = 2;
    return s;
  }

  /** Traffic on the road: people who drove up to see midnight from the plateau. */
  update(time: number): void {
    const n = this.cars.count / 2;
    const long = this.road.getLength();
    for (let i = 0; i < n; i++) {
      const back = i % 2 === 1;
      const metres = (time * (8 + (i % 5)) + i * 137.5) % long;
      const u = (back ? long - metres : metres) / long;
      const p = this.road.getPointAt(u, this.spot);
      const y = groundAt(p.x, p.z) + 0.9;
      const side = back ? 1.8 : -1.8;
      const nose = back ? -2.1 : 2.1;
      this.cars.setXYZW(i * 2, p.x + nose, y, p.z + side, 1);
      this.cars.setXYZW(i * 2 + 1, p.x - nose, y + 0.1, p.z + side, 0.5);
    }
    this.cars.needsUpdate = true;
  }
}
