import * as THREE from 'three/webgpu';
import { breathe } from '../../core/slices';

type V3 = readonly [number, number, number];

/**
 * Collects quads into one geometry.
 *
 * Buildings are described in "facade space": s runs along the street, y is up, o points out of the
 * wall towards the road. The same drawing code then builds both sides of the street, front and back.
 */
export class Mesher {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly st: number[] = [];
  private readonly ao: number[] = [];
  private readonly extra: number[] = [];
  private readonly homes: number[] = [];
  private readonly idx: number[] = [];
  /** facade space -> world */
  origin: V3 = [0, 0, 0];
  /** world direction of s and of o; y is always up */
  sDir: V3 = [0, 0, 1];
  oDir: V3 = [1, 0, 0];
  /** four numbers stored on every vertex (used by window glass) */
  tag: readonly [number, number, number, number] | null = null;
  /** darkens or lightens everything drawn next, so neighbouring houses never match exactly */
  shade = 1;
  /** distance of the whole house from the middle of the globe, so it rises in one piece */
  home = 0;

  get empty(): boolean {
    return this.idx.length === 0;
  }
  get triangles(): number {
    return this.idx.length / 3;
  }

  private put(p: V3, n: V3, u: number, v: number, ao: number): number {
    const { origin: a, sDir: s, oDir: o } = this;
    this.pos.push(a[0] + p[0] * s[0] + p[2] * o[0], a[1] + p[1], a[2] + p[0] * s[2] + p[2] * o[2]);
    this.nor.push(n[0] * s[0] + n[2] * o[0], n[1], n[0] * s[2] + n[2] * o[2]);
    this.st.push(u, v);
    this.ao.push(ao * this.shade);
    this.homes.push(this.home);
    if (this.tag) this.extra.push(...this.tag);
    return this.pos.length / 3 - 1;
  }

  /** A quad from corners in (s, y, o). The winding is fixed up to match the normal. */
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, uv: readonly [number, number, number, number, number, number, number, number], ao: readonly [number, number, number, number] = [1, 1, 1, 1]): void {
    const i = this.put(a, n, uv[0], uv[1], ao[0]);
    this.put(b, n, uv[2], uv[3], ao[1]);
    this.put(c, n, uv[4], uv[5], ao[2]);
    this.put(d, n, uv[6], uv[7], ao[3]);
    const p = (k: number, j: number): number => this.pos[(i + k) * 3 + j]!;
    const e1 = [p(1, 0) - p(0, 0), p(1, 1) - p(0, 1), p(1, 2) - p(0, 2)];
    const e2 = [p(2, 0) - p(0, 0), p(2, 1) - p(0, 1), p(2, 2) - p(0, 2)];
    const g = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const facing = g[0]! * this.nor[i * 3]! + g[1]! * this.nor[i * 3 + 1]! + g[2]! * this.nor[i * 3 + 2]!;
    if (facing >= 0) this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    else this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }

  /** Wall rectangle facing out of the facade at depth o. */
  wall(s0: number, s1: number, y0: number, y1: number, o: number, ao0 = 1, ao1 = ao0): void {
    if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return;
    this.quad([s0, y0, o], [s1, y0, o], [s1, y1, o], [s0, y1, o], [0, 0, 1], [s0, y0, s1, y0, s1, y1, s0, y1], [ao0, ao0, ao1, ao1]);
  }

  /** Box in facade space. `skip` leaves out hidden faces: any of l r b t f k (left right bottom top front back). */
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 'k', ao = 1): void {
    if (!skip.includes('f')) this.quad([s0, y0, o1], [s1, y0, o1], [s1, y1, o1], [s0, y1, o1], [0, 0, 1], [s0, y0, s1, y0, s1, y1, s0, y1], [ao, ao, ao, ao]);
    if (!skip.includes('k')) this.quad([s0, y0, o0], [s1, y0, o0], [s1, y1, o0], [s0, y1, o0], [0, 0, -1], [s0, y0, s1, y0, s1, y1, s0, y1], [ao, ao, ao, ao]);
    if (!skip.includes('t')) this.quad([s0, y1, o0], [s1, y1, o0], [s1, y1, o1], [s0, y1, o1], [0, 1, 0], [s0, o0, s1, o0, s1, o1, s0, o1], [ao, ao, ao, ao]);
    if (!skip.includes('b')) this.quad([s0, y0, o0], [s1, y0, o0], [s1, y0, o1], [s0, y0, o1], [0, -1, 0], [s0, o0, s1, o0, s1, o1, s0, o1], [ao * 0.5, ao * 0.5, ao * 0.65, ao * 0.65]);
    if (!skip.includes('l')) this.quad([s0, y0, o0], [s0, y0, o1], [s0, y1, o1], [s0, y1, o0], [-1, 0, 0], [o0, y0, o1, y0, o1, y1, o0, y1], [ao * 0.8, ao, ao, ao * 0.8]);
    if (!skip.includes('r')) this.quad([s1, y0, o0], [s1, y0, o1], [s1, y1, o1], [s1, y1, o0], [1, 0, 0], [o0, y0, o1, y0, o1, y1, o0, y1], [ao * 0.8, ao, ao, ao * 0.8]);
  }

  /** Extrudes a profile of (out, up) points along the facade: cornices, string courses, gutters. */
  moulding(s0: number, s1: number, y: number, o: number, profile: readonly (readonly [number, number])[], ends = true): void {
    for (let i = 0; i < profile.length - 1; i++) {
      const [o0, y0] = profile[i]!;
      const [o1, y1] = profile[i + 1]!;
      const len = Math.hypot(o1 - o0, y1 - y0);
      const n: V3 = [0, (o0 - o1) / len, (y1 - y0) / len];
      const dark = n[1] < -0.3 ? 0.5 : 1;
      const v = i * 0.1;
      this.quad([s0, y + y0, o + o0], [s1, y + y0, o + o0], [s1, y + y1, o + o1], [s0, y + y1, o + o1], n, [s0, v, s1, v, s1, v + len, s0, v + len], [dark, dark, dark, dark]);
    }
    if (!ends) return;
    for (const [s, dir] of [[s0, -1], [s1, 1]] as const)
      for (let i = 0; i < profile.length - 1; i++) {
        const [o0, y0] = profile[i]!;
        const [o1, y1] = profile[i + 1]!;
        this.quad([s, y + y0, o], [s, y + y0, o + o0], [s, y + y1, o + o1], [s, y + y1, o], [dir, 0, 0], [0, y0, o0, y0, o1, y1, 0, y1]);
      }
  }

  /** Lumpy loaf of settled snow on a ledge. */
  snow(s0: number, s1: number, y: number, o0: number, o1: number, h: number, random: () => number, detail = 5): void {
    const w = s1 - s0;
    const d = o1 - o0;
    if (w < 0.05 || d < 0.02) return;
    const ns = Math.max(3, Math.min(26, Math.round((w / 0.32) * (detail / 5))));
    const nd = Math.max(3, Math.min(10, Math.round(d / 0.6) + 2));
    const phase = random() * 20;
    const height = (i: number, j: number): number => {
      const a = i / ns;
      const b = j / nd;
      const edge = Math.pow(Math.min(1, Math.min(a, 1 - a) * w * 7 + 0.05), 0.5) * Math.pow(Math.min(1, Math.min(b, 1 - b) * d * 9 + 0.05), 0.5);
      const s = s0 + a * w;
      const o = o0 + b * d;
      return h * edge * (0.78 + 0.22 * Math.sin(s * 2.3 + phase) + 0.14 * Math.sin(s * 5.9 + o * 3 + phase * 2) + 0.1 * Math.sin(o * 4.7 + phase));
    };
    const base = this.pos.length / 3;
    for (let j = 0; j <= nd; j++)
      for (let i = 0; i <= ns; i++) {
        const s = s0 + (i / ns) * w;
        const o = o0 + (j / nd) * d;
        const hs = (height(Math.min(ns, i + 1), j) - height(Math.max(0, i - 1), j)) / ((2 * w) / ns);
        const ho = (height(i, Math.min(nd, j + 1)) - height(i, Math.max(0, j - 1))) / ((2 * d) / nd);
        const l = Math.hypot(hs, 1, ho);
        this.put([s, y + height(i, j), o], [-hs / l, 1 / l, -ho / l], s, o, 1);
      }
    const row = ns + 1;
    const facesUp = this.sDir[2] * this.oDir[0] - this.sDir[0] * this.oDir[2] > 0;
    for (let j = 0; j < nd; j++)
      for (let i = 0; i < ns; i++) {
        const a = base + j * row + i;
        const q = [a, a + 1, a + row + 1, a + row];
        if (facesUp) this.idx.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
        else this.idx.push(q[0]!, q[2]!, q[1]!, q[0]!, q[3]!, q[2]!);
      }
  }

  /** Round post or pipe between two points in facade space. */
  rod(a: V3, b: V3, r: number, sides = 6): void {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = dir.length();
    dir.divideScalar(len);
    const x = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    x.cross(dir).normalize();
    const y = new THREE.Vector3().crossVectors(dir, x);
    const at = (k: number): [V3, (base: V3) => V3] => {
      const t = (k / sides) * Math.PI * 2;
      const n: V3 = [x.x * Math.cos(t) + y.x * Math.sin(t), x.y * Math.cos(t) + y.y * Math.sin(t), x.z * Math.cos(t) + y.z * Math.sin(t)];
      return [n, (c) => [c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r]];
    };
    for (let k = 0; k < sides; k++) {
      const [n0, p0] = at(k);
      const [n1, p1] = at(k + 1);
      const m: V3 = [(n0[0] + n1[0]) / 2, (n0[1] + n1[1]) / 2, (n0[2] + n1[2]) / 2];
      const u0 = (k / sides) * r * 6;
      const u1 = ((k + 1) / sides) * r * 6;
      this.quad(p0(a), p1(a), p1(b), p0(b), m, [u0, 0, u1, 0, u1, len, u0, len]);
    }
  }

  /** Adds an existing geometry, already in world space. */
  append(g: THREE.BufferGeometry, matrix?: THREE.Matrix4): void {
    const p = g.attributes.position!;
    const n = g.attributes.normal!;
    const t = g.attributes.uv;
    const base = this.pos.length / 3;
    const v = new THREE.Vector3();
    const nm = matrix ? new THREE.Matrix3().getNormalMatrix(matrix) : null;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (matrix) v.applyMatrix4(matrix);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i);
      if (nm) v.applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.st.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
      this.ao.push(this.shade);
      this.homes.push(this.home);
    if (this.tag) this.extra.push(...this.tag);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }

  async build(): Promise<THREE.BufferGeometry> {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    await breathe();
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.st), 2));
    g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(this.ao), 1));
    if (this.homes.some((h) => h > 0)) g.setAttribute('home', new THREE.BufferAttribute(new Float32Array(this.homes), 1));
    if (this.extra.length) g.setAttribute('tag', new THREE.BufferAttribute(new Float32Array(this.extra), 4));
    await breathe();
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    await breathe();
    g.computeBoundingSphere();
    return g;
  }
}
