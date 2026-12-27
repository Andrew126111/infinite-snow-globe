import * as THREE from 'three/webgpu';
import { breathe } from '../../core/slices';
import { type N, abs, attribute, float, floor, fract, fwidth, hash, max, mix, select, smoothstep, step, uv, vec2, vec3 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import { frontAt, LOOKS, type Volume, WAIST } from './plan';
import type { SquareSpace } from './space';

/** Room of one window for each look (glass, stone, hotel, metal, shop): width and height, metres. */
const CELL = [[1.55, 3.7], [2.5, 3.5], [3.4, 2.95], [2.4, 1.2], [3.9, 5.4]] as const;
/** and the part of it that is glass: left, right, bottom, top */
const PANE = [[0.04, 0.96, 0.24, 0.98], [0.27, 0.73, 0.26, 0.84], [0.12, 0.88, 0.32, 0.86], [0, 0, 0, 0], [0.03, 0.97, 0.09, 0.8]] as const;

/** One material for every wall round the square. Its look, seed, share of lit windows and tone come with the wall. */
export function facadeMaterial(space: SquareSpace, far: boolean): THREE.Material {
  const kind = attribute('kind', 'vec4').toVar();
  const look = kind.x;
  const is = (i: number): N => step(abs(look.sub(i)), 0.5);
  const pickOf = (list: readonly number[]): N => list.reduce<N>((sum, v, i) => sum.add(is(i).mul(v)), float(0));
  const p = uv();
  const size = vec2(pickOf(CELL.map((c) => c[0])), pickOf(CELL.map((c) => c[1]))).toVar();
  const q = p.div(size).toVar();
  const cell = floor(q).toVar();
  const c = fract(q).toVar();
  const w = fwidth(q).max(0.0001).toVar();
  const far2 = smoothstep(0.35, 1.1, max(w.x, w.y)); // further away only the average is left
  const [l, r, b, t] = [0, 1, 2, 3].map((k) => pickOf(PANE.map((x) => x[k]!))) as [N, N, N, N];
  const edge = (v: N, at: N, soft: N): N => smoothstep(at.sub(soft), at.add(soft), v);
  const sharp = edge(c.x, l, w.x).mul(edge(c.x, r, w.x).oneMinus()).mul(edge(c.y, b, w.y)).mul(edge(c.y, t, w.y).oneMinus());
  const roof = step(0.7, attribute('normal', 'vec3').y);
  const pane = mix(sharp, r.sub(l).mul(t.sub(b)), far2).mul(roof.oneMinus()).toVar();

  const id = hash(cell.x.add(cell.y.mul(173)).add(kind.y.mul(997)).add(90000).floor()).toVar();
  // offices are lit floor by floor, in stretches of a few windows
  const group = hash(floor(cell.x.div(5)).add(cell.y.mul(211)).add(kind.y.mul(661)).add(50000).floor());
  const chance = mix(id, group.mul(0.75).add(id.mul(0.25)), is(0));
  const on = mix(step(chance, kind.z), kind.z.mul(0.8), far2).mul(is(4).oneMinus()).add(is(4)).toVar();
  const warmth = mix(vec3(1, 0.62, 0.3), vec3(0.72, 0.86, 1), step(0.6, hash(id.mul(9000).floor().add(7))));
  const office = mix(warmth, vec3(0.86, 0.95, 1), is(0).mul(0.8));
  // inside: a bright ceiling, something dark standing about, a blind half down
  const up = c.y.sub(b).div(t.sub(b).max(0.05)).clamp(0, 1);
  const inside = mix(float(0.35), float(1), smoothstep(0.55, 1, up)).mul(smoothstep(0.1, 0.35, up.add(noise(q.mul(vec2(0.31, 0.17)).add(id)).r.mul(0.5))).mul(0.6).add(0.4));
  const blind = step(up, id.mul(1.6).add(0.1)).mul(0.5).add(0.5);
  // shops: every three bays another one, with its own colour of light, its sign and dark things in the window
  const own = floor(cell.x.div(3)).add(kind.y.mul(330)).add(4000).floor();
  const [taste, open] = [hash(own), hash(own.add(7001))];
  const brand = mix(mix(vec3(1, 0.16, 0.08), vec3(1, 0.62, 0.16), step(0.25, taste)), mix(vec3(0.16, 0.5, 1), vec3(1, 0.94, 0.85), step(0.72, taste)), step(0.5, taste));
  // shelves of small boxes in every colour, or a few figures in coats before a bright wall
  const shelfCell = p.div(vec2(0.34, 0.46)).toVar();
  const box2 = fract(shelfCell);
  const tag = hash(floor(shelfCell.x).add(floor(shelfCell.y).mul(57)).add(own.mul(13)).floor()).toVar();
  const stock = mix(mix(vec3(0.75, 0.16, 0.1), vec3(0.9, 0.66, 0.24), step(0.3, tag)), mix(vec3(0.16, 0.3, 0.55), vec3(0.85, 0.82, 0.76), step(0.75, tag)), step(0.55, tag))
    .mul(edge(box2.x, float(0.1), float(0.05)).mul(edge(box2.y, tag.mul(0.35).add(0.55), float(0.05)).oneMinus())).mul(step(0.14, tag));
  const blurry = smoothstep(0.25, 0.8, fwidth(shelfCell.x).max(fwidth(shelfCell.y)));
  const shelves = mix(stock.mul(0.9).add(vec3(0.05, 0.04, 0.03)), vec3(0.34, 0.27, 0.2), blurry);
  const row = q.x.mul(2.1).add(taste).toVar();
  const who = hash(floor(row).add(own.mul(29)).add(100000).floor()).toVar();
  const stand = fract(row).add(who.sub(0.5).mul(0.3));
  const tall = up.div(who.mul(0.22).add(0.86));
  const figure = max(smoothstep(0.03, 0, abs(stand.sub(0.5)).sub(mix(float(0.13), float(0.08), smoothstep(0.1, 0.5, tall)))).mul(step(tall, 0.5)), smoothstep(0.075, 0.05, vec2(stand.sub(0.5), tall.sub(0.57).mul(1.35)).length()));
  const daylight = mix(vec3(1, 0.78, 0.52), vec3(0.8, 0.91, 1), step(0.55, hash(own.add(31))));
  const showroom = mix(vec3(0.95), brand.mul(0.8).add(0.12), step(0.5, hash(own.add(77))));
  const coat = mix(vec3(0.05), mix(brand, vec3(0.7, 0.5, 0.3), step(0.4, fract(who.mul(7.7)))), step(0.45, fract(who.mul(3.3)))).mul(0.4);
  const dressed = mix(showroom, coat, figure.mul(step(0.35, fract(who.mul(5.1)))));
  const ceiling = smoothstep(0.86, 0.94, up).mul(step(fract(q.x.mul(3)), 0.6)).mul(1.6);
  const room = daylight.mul(mix(shelves, dressed, step(0.45, hash(own.add(55))))).mul(smoothstep(-0.2, 0.9, up).mul(0.7).add(0.3)).add(daylight.mul(ceiling)).mul(open.mul(0.55).add(0.22));
  const letters = smoothstep(0.48, 0.56, noise(vec2(p.x.mul(0.42), own.mul(0.137))).g).mul(smoothstep(0.1, 0.16, fract(q.x.div(3)))).mul(smoothstep(0.9, 0.84, fract(q.x.div(3))));
  const sign = mix(brand.mul(0.35), vec3(1, 0.96, 0.9), letters).mul(1.3).mul(step(0.18, open)).mul(edge(c.y, float(0.8), w.y)).mul(edge(c.y, float(0.92), w.y).oneMinus());
  // in the last second every window becomes a lamp of one long screen, and waves of colour run through them
  const run = p.y.mul(0.045).add(space.flat.z.mul(0.02));
  const swell = noise(vec2(run.mul(0.21).add(space.flat.z.mul(0.004)), space.flat.z.mul(0.006).add(kind.x.mul(0.1)))).rgb;
  const gold = mix(mix(vec3(1, 0.55, 0.16), vec3(1, 0.86, 0.6), swell.r), mix(vec3(0.95, 0.16, 0.3), vec3(0.2, 0.5, 1), smoothstep(0.42, 0.6, swell.g)), smoothstep(0.45, 0.62, swell.b));
  const dream = gold.mul(smoothstep(0.1, 0.9, space.lean)).mul(id.mul(0.7).add(0.75)).mul(is(4).oneMinus()).mul(1.5).mul(max(pane, is(3).mul(0.25)));
  const glow = mix(office.mul(inside).mul(blind).mul(id.mul(0.5).add(0.35)).mul(0.62), room, is(4)).mul(on).mul(pane).add(sign.mul(is(4))).add(dream);

  const grain = noise(p.mul(0.13)).r.mul(0.5).add(noise(p.mul(0.031).add(kind.y)).g.mul(0.5));
  const tone = kind.w;
  const wall = mix(vec3(0.05, 0.055, 0.065), vec3(0.34, 0.32, 0.28), tone).mul(is(1))
    .add(mix(vec3(0.08, 0.08, 0.085), vec3(0.3, 0.285, 0.26), tone).mul(is(2)))
    .add(mix(vec3(0.03, 0.036, 0.045), vec3(0.16, 0.18, 0.2), tone).mul(is(0)))
    .add(vec3(0.028, 0.03, 0.034).add(tone.mul(0.03)).mul(is(3)))
    .add(vec3(0.07, 0.068, 0.066).mul(is(4)));
  // piers and joints: thin shadow lines
  const joint = smoothstep(0, 0.035, c.y).mul(smoothstep(0, 0.03, c.x)).mul(0.35).add(0.65);
  // glass lies deep in the stone: its frame throws a shadow from above and from the left
  const deep = is(1).add(is(2)).mul(edge(c.y, t.add(0.05), float(0.05)).oneMinus()).mul(edge(c.y, t.sub(0.02), float(0.03))).mul(0.5);
  const dirt = mix(joint, float(0.9), far2).mul(grain.mul(0.7).add(0.62)).mul(deep.oneMinus());
  const snow = space.snowCover(roof);
  const bronze = vec3(0.018, 0.022, 0.028);
  const albedo = mix(mix(wall.mul(dirt), bronze, pane), vec3(0.62, 0.68, 0.76), snow);
  const rough = mix(mix(float(0.72).sub(is(3).mul(0.25)).sub(is(0).mul(0.3)), float(0.07), pane), float(0.85), snow);
  const m = new THREE.MeshStandardNodeMaterial();
  return space.finish(m, {
    albedo, rough, extra: glow, far, home: attribute('home', 'float'),
    reflectivity: mix(float(0.04), select(look.lessThan(0.5), float(0.16), float(0.07)), pane),
  });
}

/** Rows of points up a wall: close together where the tunnel bends, far apart above. */
const rowsOf = (y0: number, y1: number): number[] => {
  const out = [y0];
  for (let y = y0; y < y1 - 0.01;) {
    y = Math.min(y1, y + (y < 44 ? 4 : 16));
    out.push(y);
  }
  return out;
};

/** Melts the walls of many houses into one mesh. */
export class Walls {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly st: number[] = [];
  private readonly kind: number[] = [];
  private readonly home: number[] = [];
  private readonly idx: number[] = [];

  get empty(): boolean {
    return !this.idx.length;
  }

  add(v: Volume, seed: number): void {
    const { side: s } = v;
    const home = Math.hypot(frontAt((v.z0 + v.z1) / 2) + v.out + v.depth / 2, (v.z0 + v.z1) / 2);
    const slope = WAIST.spread * Math.sign((v.z0 + v.z1) / 2 - WAIST.z);
    const at = (z: number, d: number): [number, number] => [s * (frontAt(z) + v.out + d), z];
    const kind = [LOOKS[v.look], seed, v.lit, v.tone];
    const rows = rowsOf(v.y0, v.y1);
    /** a wall from one point of the plan to another, seen with `a` on the left */
    const wall = (a: [number, number], b: [number, number], n: [number, number], u0: number, parts: number): void => {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const base = this.pos.length / 3;
      for (const y of rows) for (let i = 0; i <= parts; i++) {
        const k = i / parts;
        this.put(a[0] + (b[0] - a[0]) * k, y, a[1] + (b[1] - a[1]) * k, n[0], 0, n[1], u0 + long * k, y - (v.look === 'shop' ? 0 : v.y0), kind, home);
      }
      for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < parts; i++) {
        const o = base + j * (parts + 1) + i;
        this.idx.push(o, o + 1, o + parts + 2, o, o + parts + 2, o + parts + 1);
      }
    };
    const long = v.z1 - v.z0;
    const parts = Math.max(1, Math.round(long / 6));
    const n: [number, number] = [-s, s * s * slope];
    if (s > 0) wall(at(v.z0, 0), at(v.z1, 0), n, 0, parts);
    else wall(at(v.z1, 0), at(v.z0, 0), n, 0, parts);
    // the ends look into the cross streets
    const deep = Math.max(1, Math.round(v.depth / 6));
    const ends: [[number, number], [number, number]] = [at(v.z1, 0), at(v.z1, v.depth)];
    const back: [[number, number], [number, number]] = [at(v.z0, 0), at(v.z0, v.depth)];
    if (s > 0) {
      wall(ends[0], ends[1], [0, 1], long, deep);
      wall(back[1], back[0], [0, -1], -v.depth, deep);
    } else {
      wall(ends[1], ends[0], [0, 1], -v.depth, deep);
      wall(back[0], back[1], [0, -1], long, deep);
    }
    // roof
    const base = this.pos.length / 3;
    for (const d of [0, v.depth]) for (let i = 0; i <= parts; i++) {
      const [x, z] = at(v.z0 + (long * i) / parts, d);
      this.put(x, v.y1, z, 0, 1, 0, (long * i) / parts, d, kind, home);
    }
    for (let i = 0; i < parts; i++) {
      const [a, b] = [base + i, base + i + parts + 1];
      if (s > 0) this.idx.push(a, a + 1, b + 1, a, b + 1, b);
      else this.idx.push(a, b + 1, a + 1, a, b, b + 1);
    }
  }
  private put(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, kind: readonly number[], home: number): void {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.st.push(u + 200, v);
    this.kind.push(...kind);
    this.home.push(home);
  }
  async build(material: THREE.Material): Promise<THREE.Mesh> {
    const g = new THREE.BufferGeometry();
    for (const [name, list, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.st, 2], ['kind', this.kind, 4], ['home', this.home, 1]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), n));
    g.setIndex(this.idx);
    await breathe();
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
