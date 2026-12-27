import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { breathe } from '../../core/slices';

/** How a surface is made. The numbers are what the shader in space.ts looks for. */
export const KIND = { plain: 0, cloth: 1, wood: 2, boards: 3, knit: 4, brick: 5 } as const;
export interface Paint { c: number; rough?: number; glow?: number; kind?: keyof typeof KIND; snow?: number; metal?: number }
type V3 = readonly [number, number, number];
type Part = { g: THREE.BufferGeometry; paint: Paint; m: THREE.Matrix4 };

const UP = new THREE.Vector3(0, 1, 0);

/** Collects many small painted solids and melts them into one mesh. */
export class Maker {
  private readonly parts: Part[] = [];
  private readonly stack: THREE.Matrix4[] = [];
  /** where the next parts go */
  at = new THREE.Matrix4();

  /** Everything made inside `f` stands at x, y, z, turned by `turn` around y. */
  group(x: number, y: number, z: number, turn: number | V3, f: () => void, scale = 1): this {
    this.stack.push(this.at);
    const r = typeof turn === 'number' ? new THREE.Euler(0, turn, 0) : new THREE.Euler(...turn);
    this.at = this.at.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(r), new THREE.Vector3(scale, scale, scale)));
    f();
    this.at = this.stack.pop()!;
    return this;
  }
  add(g: THREE.BufferGeometry, paint: Paint, x = 0, y = 0, z = 0, turn: V3 = [0, 0, 0]): this {
    this.parts.push({ g, paint, m: this.at.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(x, y, z)) });
    return this;
  }
  /** Box by its middle. `soft` rounds the edges, metres. */
  box(paint: Paint, w: number, h: number, d: number, x = 0, y = 0, z = 0, turn?: V3, soft = 0): this {
    return this.add(soft > 0 ? new RoundedBoxGeometry(w, h, d, soft > 0.03 ? 3 : 1, Math.min(soft, w / 2.02, h / 2.02, d / 2.02)) : new THREE.BoxGeometry(w, h, d), paint, x, y, z, turn);
  }
  /** Box by its corners. */
  span(paint: Paint, a: V3, b: V3, soft = 0): this {
    return this.box(paint, Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, undefined, soft);
  }
  bar(paint: Paint, a: V3, b: V3, r: number, r2 = r, sides = 7): this {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const g = new THREE.CylinderGeometry(r2, r, p.distanceTo(q), sides);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, q.clone().sub(p).normalize()));
    return this.add(g, paint, (p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
  }
  ball(paint: Paint, r: number, x: number, y: number, z: number, squash: V3 = [1, 1, 1], detail = 12): this {
    return this.add(new THREE.SphereGeometry(r, detail, Math.max(5, Math.round(detail * 0.7))).scale(...squash), paint, x, y, z);
  }
  /** Turned on a lathe: points are [radius, height]. */
  turned(paint: Paint, points: readonly (readonly [number, number])[], x = 0, y = 0, z = 0, sides = 20, turn?: V3): this {
    return this.add(new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), sides), paint, x, y, z, turn);
  }
  tube(paint: Paint, points: readonly V3[], r: number, steps = 20, sides = 6): this {
    return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, sides), paint);
  }
  /** A sheet of cloth or snow: `f` gives the point for u, v in 0..1. */
  sheet(paint: Paint, nu: number, nv: number, f: (u: number, v: number) => V3): this {
    const g = new THREE.PlaneGeometry(1, 1, nu, nv);
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(p.getX(i) + 0.5, p.getY(i) + 0.5));
    g.computeVertexNormals();
    return this.add(g, paint);
  }

  private seeThrough: Maker | null = null;
  /** Where glass goes: it stands at the same place, but light passes through it. */
  get clear(): Maker {
    this.seeThrough ??= new Maker();
    this.seeThrough.at = this.at;
    return this.seeThrough;
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  async build(material: THREE.Material, name: string, shadows = true): Promise<THREE.Mesh> {
    let nv = 0, ni = 0;
    for (const { g } of this.parts) {
      nv += g.attributes.position!.count;
      ni += g.index?.count ?? g.attributes.position!.count;
    }
    await breathe();
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), st = new Float32Array(nv * 2), tint = new Float32Array(nv * 4), extra = new Float32Array(nv * 4);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    const v = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color(), s = new THREE.Vector3();
    let o = 0, k = 0, work = 0;
    for (const { g, paint, m } of this.parts) {
      const P = g.attributes.position!, Q = g.attributes.normal!;
      nm.getNormalMatrix(m);
      s.setFromMatrixScale(m);
      c.set(paint.c);
      for (let i = 0; i < P.count; i++) {
        const j = o + i;
        v.fromBufferAttribute(P, i);
        // surfaces are measured in metres along the axis they face least
        const nx = Math.abs(Q.getX(i)), ny = Math.abs(Q.getY(i)), nz = Math.abs(Q.getZ(i));
        const [a, b] = nx > ny && nx > nz ? [v.z, v.y] : ny > nz ? [v.x, v.z] : [v.x, v.y];
        st[j * 2] = a * s.x;
        st[j * 2 + 1] = b * s.x;
        v.applyMatrix4(m);
        pos.set([v.x, v.y, v.z], j * 3);
        v.fromBufferAttribute(Q, i).applyMatrix3(nm).normalize();
        nor.set([v.x, v.y, v.z], j * 3);
        tint.set([c.r, c.g, c.b, paint.rough ?? 0.7], j * 4);
        extra.set([paint.glow ?? 0, KIND[paint.kind ?? 'plain'], paint.snow ?? 0, paint.metal ?? 0], j * 4);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[k++] = o + g.index.getX(i);
      else for (let i = 0; i < P.count; i++) idx[k++] = o + i;
      o += P.count;
      work += P.count;
      g.dispose();
      if (work > 900) {
        work = 0;
        await breathe();
      }
    }
    this.parts.length = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(st, 2));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 4));
    g.setAttribute('extra', new THREE.BufferAttribute(extra, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    await breathe();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = shadows;
    const glass = material.userData.clear as (() => THREE.Material) | undefined;
    if (this.seeThrough && !this.seeThrough.empty && glass) {
      const clear = await this.seeThrough.build(glass(), name + ', glass', false);
      clear.renderOrder = 6;
      mesh.add(clear);
    }
    return mesh;
  }
}
