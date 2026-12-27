import * as THREE from 'three/webgpu';

/** How a surface looks. `snow` 0..1: how much of the light snowfall stays on it. */
export interface Paint { c: number; rough?: number; glow?: number; power?: number; snow?: number }
type P3 = readonly [number, number, number];

const v = new THREE.Vector3();
const n = new THREE.Vector3();
const e1 = new THREE.Vector3();
const e2 = new THREE.Vector3();
const nm = new THREE.Matrix3();
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();

/**
 * Collects painted solids and turns them into one mesh. Writes straight into growing arrays: a temple
 * gate has thousands of small beams, and merging as many separate geometries would take far too long.
 */
export class Batch {
  private pos = new Float32Array(3 * 4096);
  private nor = new Float32Array(3 * 4096);
  private tint = new Float32Array(4 * 4096);
  private shine = new Float32Array(4 * 4096);
  private count = 0;
  /** where the next parts go */
  readonly at = new THREE.Matrix4();
  private readonly stack: THREE.Matrix4[] = [];
  private r = 0; private g = 0; private b = 0; private rough = 0.7;
  private er = 0; private eg = 0; private eb = 0; private snow = 0;
  private readonly colour = new THREE.Color();

  get triangles(): number {
    return this.count / 3;
  }

  /** Runs `f` with everything moved, turned about the vertical axis and scaled. */
  place(x: number, y: number, z: number, turn: number, f: () => void, scale = 1): this {
    this.enter(x, y, z, turn, scale);
    f();
    return this.leave();
  }
  /** The same in two halves, for parts that pause while they are built. */
  enter(x: number, y: number, z: number, turn = 0, scale = 1): this {
    this.stack.push(this.at.clone());
    this.at.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(scale, scale, scale)));
    return this;
  }
  leave(): this {
    this.at.copy(this.stack.pop()!);
    return this;
  }
  paint(p: Paint): this {
    const c = this.colour.setHex(p.c);
    [this.r, this.g, this.b, this.rough] = [c.r, c.g, c.b, p.rough ?? 0.7];
    c.setHex(p.glow ?? 0).multiplyScalar(p.power ?? 1);
    [this.er, this.eg, this.eb, this.snow] = [c.r, c.g, c.b, p.snow ?? 0];
    return this;
  }
  private grow(k: number): void {
    if ((this.count + k) * 3 <= this.pos.length) return;
    const more = (a: Float32Array): Float32Array<ArrayBuffer> => {
      const b = new Float32Array(a.length * 2);
      b.set(a);
      return b;
    };
    [this.pos, this.nor, this.tint, this.shine] = [more(this.pos), more(this.nor), more(this.tint), more(this.shine)];
  }
  private put(p: THREE.Vector3, q: THREE.Vector3): void {
    const { pos, nor, tint, shine } = this;
    const i = this.count++;
    const [j, k] = [i * 3, i * 4];
    pos[j] = p.x; pos[j + 1] = p.y; pos[j + 2] = p.z;
    nor[j] = q.x; nor[j + 1] = q.y; nor[j + 2] = q.z;
    tint[k] = this.r; tint[k + 1] = this.g; tint[k + 2] = this.b; tint[k + 3] = this.rough;
    shine[k] = this.er; shine[k + 1] = this.eg; shine[k + 2] = this.eb; shine[k + 3] = this.snow;
  }
  /** One flat triangle, counter-clockwise seen from outside. */
  tri(a: P3, b: P3, c: P3): this {
    this.grow(3);
    const A = va.set(a[0], a[1], a[2]).applyMatrix4(this.at);
    const B = vb.set(b[0], b[1], b[2]).applyMatrix4(this.at);
    const C = vc.set(c[0], c[1], c[2]).applyMatrix4(this.at);
    n.crossVectors(e1.subVectors(B, A), e2.subVectors(C, A)).normalize();
    this.put(A, n); this.put(B, n); this.put(C, n);
    return this;
  }
  quad(a: P3, b: P3, c: P3, d: P3): this {
    return this.tri(a, b, c).tri(a, c, d);
  }
  /** A geometry, moved and turned. */
  add(geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, turn: P3 = [0, 0, 0]): this {
    const flat = geo.index ? geo.toNonIndexed() : geo;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(x, y, z).premultiply(this.at);
    nm.getNormalMatrix(m);
    const p = flat.attributes.position!;
    const q = flat.attributes.normal!;
    this.grow(p.count);
    // `grow` doubles once; very large parts need more
    while ((this.count + p.count) * 3 > this.pos.length) this.grow(p.count);
    for (let i = 0; i < p.count; i++) this.put(v.fromBufferAttribute(p, i).applyMatrix4(m), n.fromBufferAttribute(q, i).applyMatrix3(nm).normalize());
    return this;
  }
  /** A box standing on y, centred on x and z. */
  box(p: Paint, w: number, h: number, d: number, x: number, y: number, z: number): this {
    this.paint(p);
    const [x0, x1, y1, z0, z1] = [x - w / 2, x + w / 2, y + h, z - d / 2, z + d / 2];
    this.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1]);
    this.quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0]);
    this.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1]);
    this.quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0]);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (y > 0.3) this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]);
    return this;
  }
  /** A round post standing on y. */
  post(p: Paint, r: number, h: number, x: number, y: number, z: number, sides = 10, top = r): this {
    this.paint(p);
    return this.add(new THREE.CylinderGeometry(top, r, h, sides, 1, y < 0.3 && h > 1), x, y + h / 2, z);
  }
  /** A square bar from a to b, `w` wide and `h` high. */
  bar(p: Paint, a: P3, b: P3, w: number, h = w): this {
    this.paint(p);
    const [A, B] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const f = B.clone().sub(A).normalize();
    const s = new THREE.Vector3(0, 1, 0).cross(f);
    if (s.lengthSq() < 1e-6) s.set(1, 0, 0);
    s.normalize();
    const u = new THREE.Vector3().crossVectors(f, s);
    const c = (o: THREE.Vector3, i: number, j: number): P3 => [o.x + s.x * i * w / 2 + u.x * j * h / 2, o.y + s.y * i * w / 2 + u.y * j * h / 2, o.z + s.z * i * w / 2 + u.z * j * h / 2];
    const ring: readonly (readonly [number, number])[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) {
      const [i, j] = [ring[k]!, ring[(k + 1) % 4]!];
      this.quad(c(A, ...i), c(A, ...j), c(B, ...j), c(B, ...i));
    }
    this.quad(c(B, -1, -1), c(B, 1, -1), c(B, 1, 1), c(B, -1, 1));
    this.quad(c(A, 1, -1), c(A, -1, -1), c(A, -1, 1), c(A, 1, 1));
    return this;
  }
  /** A turned body: radius and height pairs from bottom to top. */
  lathe(p: Paint, points: readonly (readonly [number, number])[], x: number, y: number, z: number, sides = 16): this {
    this.paint(p);
    return this.add(new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r, h)), sides), x, y, z);
  }
  /** A smooth skin over a grid of points: grid[i][k]. Normals are averaged between neighbours. */
  skin(p: Paint, grid: readonly (readonly P3[])[], flip = false): this {
    this.paint(p);
    const g = new THREE.BufferGeometry();
    const w = grid[0]!.length;
    const idx: number[] = [];
    for (let i = 0; i < grid.length - 1; i++) for (let k = 0; k < w - 1; k++) {
      const a = i * w + k;
      if (flip) idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
      else idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(grid.flat(2)), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return this.add(g);
  }

  /** The same for a big one, with a pause after every copy. */
  async cut(breathe: () => Promise<void>): Promise<THREE.BufferGeometry> {
    const g = new THREE.BufferGeometry();
    for (const [name, data, k] of [['position', this.pos, 3], ['normal', this.nor, 3], ['tint', this.tint, 4], ['shine', this.shine, 4]] as const) {
      g.setAttribute(name, new THREE.BufferAttribute(data.slice(0, this.count * k), k));
      await breathe();
    }
    return g;
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.count * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, this.count * 3), 3));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint.slice(0, this.count * 4), 4));
    g.setAttribute('shine', new THREE.BufferAttribute(this.shine.slice(0, this.count * 4), 4));
    return g;
  }
}
