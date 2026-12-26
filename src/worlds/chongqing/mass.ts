import * as THREE from 'three/webgpu';

export type V3 = readonly [number, number, number];
/** Colour, how much light it gives itself, and how smooth it is (0 rough, 1 polished). */
export interface Paint { color: number; glow?: number; gloss?: number }

/**
 * Collects quads into one mesh. Every point carries a place on its surface in metres (or in windows and
 * floors) and four free numbers, which the shaders use to draw timber, tiles and windows.
 */
export class Mass {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly st: number[] = [];
  private readonly tag: number[] = [];
  private readonly index: number[] = [];
  private readonly c = new THREE.Color();

  get triangles(): number {
    return this.index.length / 3;
  }

  /** Corners in order around the quad; the side it faces follows from `n`, or from the corners without it. */
  quad(a: V3, b: V3, c: V3, d: V3, uv: readonly (readonly [number, number])[], tag: readonly [number, number, number, number], n?: V3): this {
    const e1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const e2 = [d[0] - b[0], d[1] - b[1], d[2] - b[2]] as const;
    let g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]] as [number, number, number];
    const turned = n !== undefined && g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0;
    const s = (turned ? -1 : 1) / (Math.hypot(...g) || 1);
    g = [g[0] * s, g[1] * s, g[2] * s];
    const i = this.pos.length / 3;
    [a, b, c, d].forEach((p, k) => {
      this.pos.push(...p);
      this.nor.push(...g);
      this.st.push(...uv[k]!);
      this.tag.push(...tag);
    });
    if (turned) this.index.push(i, i + 2, i + 1, i, i + 3, i + 2);
    else this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    return this;
  }

  private paint(p: Paint): readonly [number, number, number, number] {
    this.c.setHex(p.color);
    const { r, g, b } = this.c;
    // one number for two things: whole part is light in tenths, the rest is polish
    return [r, g, b, Math.round((p.glow ?? 0) * 10) + (p.gloss ?? 0) * 0.99];
  }

  /** An upright box between two corners. `skip`: faces nobody sees, any of l r b t f k. */
  box(p: Paint, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = ''): this {
    const t = this.paint(p);
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const uv = (u: number, v: number): readonly (readonly [number, number])[] => [[0, 0], [u, 0], [u, v], [0, v]];
    if (!skip.includes('f')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], uv(w, h), t, [0, 0, 1]);
    if (!skip.includes('k')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], uv(w, h), t, [0, 0, -1]);
    if (!skip.includes('l')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], uv(d, h), t, [-1, 0, 0]);
    if (!skip.includes('r')) this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], uv(d, h), t, [1, 0, 0]);
    if (!skip.includes('t')) this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], uv(w, d), t, [0, 1, 0]);
    if (!skip.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], uv(w, d), t, [0, -1, 0]);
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
    const tag = this.paint(p);
    const at = (o: THREE.Vector3, i: number, j: number): V3 => [o.x + s.x * i * w / 2 + u.x * j * h / 2, o.y + s.y * i * w / 2 + u.y * j * h / 2, o.z + s.z * i * w / 2 + u.z * j * h / 2];
    for (const [i0, j0, i1, j1] of [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]] as const) {
      const m = s.clone().multiplyScalar(i0 + i1).addScaledVector(u, j0 + j1);
      this.quad(at(A, i0, j0), at(B, i0, j0), at(B, i1, j1), at(A, i1, j1), [[0, 0], [len, 0], [len, w], [0, w]], tag, [m.x, m.y, m.z]);
    }
    return this;
  }

  /** Adds any geometry, moved into place, in one colour. */
  add(p: Paint, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, turn: V3 = [0, 0, 0], size: V3 = [1, 1, 1]): this {
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...size)));
    const tag = this.paint(p);
    const first = this.pos.length / 3;
    const P = g.attributes.position!, N = g.attributes.normal!, U = g.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      this.pos.push(P.getX(i), P.getY(i), P.getZ(i));
      this.nor.push(N.getX(i), N.getY(i), N.getZ(i));
      this.st.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
      this.tag.push(...tag);
    }
    if (g.index) for (const i of g.index.array) this.index.push(first + i);
    else for (let i = 0; i < P.count; i++) this.index.push(first + i);
    g.dispose();
    return this;
  }
  /** A turned shape: radius and height from bottom to top. */
  turned(p: Paint, points: readonly (readonly [number, number])[], x: number, y: number, z: number, sides = 12): this {
    return this.add(p, new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), sides), x, y, z);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const set = (name: string, list: number[], n: number): void => void g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), n));
    set('position', this.pos, 3);
    set('normal', this.nor, 3);
    set('uv', this.st, 2);
    set('tag', this.tag, 4);
    g.setIndex(this.index);
    return g;
  }
}
