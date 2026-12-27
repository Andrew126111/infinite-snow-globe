import * as THREE from 'three/webgpu';

export type V3 = readonly [number, number, number];
/** What a surface is made of; the shader draws each its own way. */
export const KIND = { paint: 0, plaster: 1, timber: 2, tile: 3, stone: 4, room: 5, silk: 6, leaf: 7, cloth: 8, skin: 9 } as const;
export interface Paint {
  color: number;
  kind?: number;
  /** light it gives by itself, 0..6 in tenths */
  glow?: number;
  /** 0 rough, 1 polished */
  gloss?: number;
  /** 0 in both times, 1 only today, 2 only long ago */
  era?: number;
  /** 0..1 how much of the open sky and the lamps gets here */
  open?: number;
}

/**
 * Collects surfaces into one mesh. Every point carries its place on the surface in metres and two groups of
 * four numbers: colour with glow and polish, then material, time, openness and a random number.
 */
export class Shape {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly st: number[] = [];
  private readonly tag: number[] = [];
  private readonly more: number[] = [];
  private readonly index: number[] = [];
  private readonly c = new THREE.Color();
  private readonly m = new THREE.Matrix4();
  private readonly n = new THREE.Matrix3();
  private readonly v = new THREE.Vector3();
  private seed = 0;

  get triangles(): number {
    return this.index.length / 3;
  }
  /** Number of points so far, for things that need another number per point. */
  get points(): number {
    return this.pos.length / 3;
  }
  /** Everything added from here on stands at this place, turned around y. */
  at(x = 0, y = 0, z = 0, turn = 0, size = 1): this {
    this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(size, size, size));
    this.n.getNormalMatrix(this.m);
    this.seed = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
    return this;
  }
  private point(p: V3, n: THREE.Vector3, u: number, v: number, paint: Paint): void {
    this.v.set(...p).applyMatrix4(this.m);
    this.pos.push(this.v.x, this.v.y, this.v.z);
    this.nor.push(n.x, n.y, n.z);
    this.st.push(u, v);
    this.tag.push(this.c.r, this.c.g, this.c.b, Math.round((paint.glow ?? 0) * 10) + (paint.gloss ?? 0) * 0.99);
    this.more.push(paint.kind ?? 0, paint.era ?? 0, paint.open ?? 1, this.seed);
  }

  /** Corners in order around the quad. The side it faces follows from `n`, or from the corners without it. */
  quad(p: Paint, a: V3, b: V3, c: V3, d: V3, uv: readonly (readonly [number, number])[] | null = null, n?: V3): this {
    const e1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const e2 = [d[0] - b[0], d[1] - b[1], d[2] - b[2]] as const;
    const g = new THREE.Vector3(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]);
    const turned = n !== undefined && g.x * n[0] + g.y * n[1] + g.z * n[2] < 0;
    g.normalize().multiplyScalar(turned ? -1 : 1).applyMatrix3(this.n).normalize();
    this.c.setHex(p.color);
    const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const st = uv ?? ([[0, 0], [w, 0], [w, h], [0, h]] as const);
    const i = this.pos.length / 3;
    [a, b, c, d].forEach((q, k) => this.point(q, g, st[k]![0], st[k]![1], p));
    if (turned) this.index.push(i, i + 2, i + 1, i, i + 3, i + 2);
    else this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    return this;
  }
  /** An upright box between two corners. `skip`: faces nobody sees, any of l r b t f k. */
  box(p: Paint, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = ''): this {
    if (!skip.includes('f')) this.quad(p, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], null, [0, 0, 1]);
    if (!skip.includes('k')) this.quad(p, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], null, [0, 0, -1]);
    if (!skip.includes('l')) this.quad(p, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], null, [-1, 0, 0]);
    if (!skip.includes('r')) this.quad(p, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], null, [1, 0, 0]);
    if (!skip.includes('t')) this.quad(p, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], null, [0, 1, 0]);
    if (!skip.includes('b')) this.quad(p, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], null, [0, -1, 0]);
    return this;
  }
  /** A square bar between two points. */
  bar(p: Paint, a: V3, b: V3, w: number, h = w): this {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const t = B.clone().sub(A);
    const len = t.length();
    t.normalize();
    const s = new THREE.Vector3(0, 1, 0).cross(t);
    if (s.lengthSq() < 1e-4) s.set(1, 0, 0);
    s.normalize();
    const u = t.clone().cross(s);
    const at = (o: THREE.Vector3, i: number, j: number): V3 => [o.x + (s.x * i * w + u.x * j * h) / 2, o.y + (s.y * i * w + u.y * j * h) / 2, o.z + (s.z * i * w + u.z * j * h) / 2];
    for (const [i0, j0, i1, j1] of [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]] as const) {
      const m = s.clone().multiplyScalar(i0 + i1).addScaledVector(u, j0 + j1);
      this.quad(p, at(A, i0, j0), at(B, i0, j0), at(B, i1, j1), at(A, i1, j1), [[0, 0], [len, 0], [len, w], [0, w]], [m.x, m.y, m.z]);
    }
    return this;
  }
  /** Adds any geometry in one paint. */
  add(p: Paint, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, turn: V3 = [0, 0, 0], size: V3 = [1, 1, 1]): this {
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...size)));
    this.c.setHex(p.color);
    const first = this.pos.length / 3;
    const P = g.attributes.position!, N = g.attributes.normal!, U = g.attributes.uv;
    const n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      n.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(this.n).normalize();
      this.point([P.getX(i), P.getY(i), P.getZ(i)], n, U ? U.getX(i) : 0, U ? U.getY(i) : 0, p);
    }
    if (g.index) for (const i of g.index.array) this.index.push(first + i);
    else for (let i = 0; i < P.count; i++) this.index.push(first + i);
    g.dispose();
    return this;
  }
  /** A turned shape: radius and height from bottom to top. */
  turned(p: Paint, points: readonly (readonly [number, number])[], x: number, y: number, z: number, sides = 12, turn: V3 = [0, 0, 0], size: V3 = [1, 1, 1]): this {
    return this.add(p, new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), sides), x, y, z, turn, size);
  }

  /**
   * The same in pieces of about `cell` metres that share their points, so that what lies outside the picture
   * need not be drawn. `split` parts the things of one time from the rest.
   */
  async pieces(cell: number, breathe: () => Promise<void> = async () => {}): Promise<THREE.BufferGeometry[]> {
    const whole = await this.geometry(breathe);
    const lists = new Map<string, number[]>();
    const { index, pos, more } = this;
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i]!, b = index[i + 1]!, c = index[i + 2]!;
      const era = Math.min(2, more[a * 4 + 1]!);
      const key = `${Math.floor(pos[a * 3]! / cell)} ${Math.floor(pos[a * 3 + 2]! / cell)} ${era}`;
      let l = lists.get(key);
      if (!l) lists.set(key, (l = []));
      l.push(a, b, c);
      if (i % 45000 === 0) await breathe();
    }
    const out: THREE.BufferGeometry[] = [];
    for (const [key, l] of lists) {
      const g = new THREE.BufferGeometry();
      for (const name of Object.keys(whole.attributes)) g.setAttribute(name, whole.attributes[name]!);
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(l), 1));
      const box = new THREE.Box3();
      const v = new THREE.Vector3();
      for (const i of l) box.expandByPoint(v.set(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!));
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      g.userData.era = Number(key.split(' ')[2]);
      out.push(g);
      await breathe();
    }
    return out;
  }

  async geometry(breathe: () => Promise<void> = async () => {}): Promise<THREE.BufferGeometry> {
    const g = new THREE.BufferGeometry();
    for (const [name, list, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.st, 2], ['tag', this.tag, 4], ['more', this.more, 4]] as const) {
      const all = new Float32Array(list.length);
      for (let i = 0; i < list.length; i += 60000) {
        for (let k = i; k < Math.min(list.length, i + 60000); k++) all[k] = list[k]!;
        await breathe();
      }
      g.setAttribute(name, new THREE.BufferAttribute(all, n));
    }
    const index = new Uint32Array(this.index.length);
    for (let i = 0; i < index.length; i++) {
      index[i] = this.index[i]!;
      if (i % 90000 === 89999) await breathe();
    }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    return g;
  }
}
