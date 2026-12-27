import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { breathe } from '../../core/slices';
import { type N, Fn, abs, attribute, length, mix, positionLocal, smoothstep, uv, vec3, vec4 } from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import type { StreetSpace } from '../street/space';
import { stretches } from '../street/stretches';
import { GLYPH, lampWidth, writeLamps } from './font';

export interface Paint { color: number; rough?: number; glow?: number; power?: number; snow?: number }

/** Melts thousands of indexed parts into one without holding up a frame. */
async function melt(parts: readonly THREE.BufferGeometry[]): Promise<THREE.BufferGeometry> {
  const sum = (f: (g: THREE.BufferGeometry) => number): number => parts.reduce((n, g) => n + f(g), 0);
  const points = sum((g) => g.attributes.position!.count);
  const all = Object.entries({ position: 3, normal: 3, tint: 4, shine: 4 }).map(([name, size]) => ({ name, size, to: new Float32Array(points * size) }));
  const index = new Uint32Array(sum((g) => g.index!.count));
  let [at, i] = [0, 0];
  for (const [k, g] of parts.entries()) {
    if (k % 48 === 0) await breathe();
    for (const { name, size, to } of all) to.set(g.attributes[name]!.array, at * size);
    const from = g.index!.array;
    for (let n = 0; n < from.length; n++) index[i++] = from[n]! + at;
    at += g.attributes.position!.count;
  }
  const out = new THREE.BufferGeometry();
  for (const { name, size, to } of all) out.setAttribute(name, new THREE.BufferAttribute(to, size));
  return out.setIndex(new THREE.BufferAttribute(index, 1));
}

/** Builds small painted things out of simple solids and melts them all into one mesh. */
export class Kit {
  private readonly parts: THREE.BufferGeometry[] = [];
  private readonly pools: THREE.BufferGeometry[] = [];
  private readonly shades: THREE.BufferGeometry[] = [];
  /** where the next parts go */
  readonly at = new THREE.Matrix4();

  add(g: THREE.BufferGeometry, paint: Paint, x = 0, y = 0, z = 0, turn: readonly [number, number, number] = [0, 0, 0]): this {
    // faces share their corners; all parts need an index to be melted together
    const flat = g;
    if (!flat.index) flat.setIndex(Array.from({ length: flat.attributes.position!.count }, (_, i) => i));
    flat.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(x, y, z)).applyMatrix4(this.at);
    const n = flat.attributes.position!.count;
    const c = new THREE.Color(paint.color);
    const e = new THREE.Color(paint.glow ?? 0).multiplyScalar(paint.power ?? 1);
    const fill = (name: string, v: readonly number[]): void => {
      const all = new Float32Array(n * 4);
      for (let i = 0; i < all.length; i++) all[i] = v[i % 4]!;
      flat.setAttribute(name, new THREE.BufferAttribute(all, 4));
    };
    fill('tint', [c.r, c.g, c.b, paint.rough ?? 0.6]);
    fill('shine', [e.r, e.g, e.b, paint.snow ?? 0]);
    for (const k of Object.keys(flat.attributes)) if (!['position', 'normal', 'tint', 'shine'].includes(k)) flat.deleteAttribute(k);
    this.parts.push(flat);
    return this;
  }
  box(paint: Paint, w: number, h: number, d: number, x = 0, y = 0, z = 0, turn?: readonly [number, number, number]): this {
    return this.add(new THREE.BoxGeometry(w, h, d), paint, x, y, z, turn);
  }
  /** A straight bar between two points. */
  bar(paint: Paint, a: readonly [number, number, number], b: readonly [number, number, number], r: number): this {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const g = new THREE.CylinderGeometry(r, r, p.distanceTo(q), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()));
    return this.add(g, paint, (p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
  }
  /**
   * A skin over cross sections: `rings[i]` are points around the shape at one station, all lists
   * equally long. Rings are open; the last point does not join the first.
   */
  skin(paint: Paint, rings: readonly (readonly (readonly [number, number, number])[])[]): this {
    const g = new THREE.BufferGeometry();
    const n = rings[0]!.length;
    const idx: number[] = [];
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n - 1; k++) {
      const a = i * n + k;
      idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rings.flat(2)), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return this.add(g, paint);
  }
  /** Light lying on the ground: an additive patch. */
  pool(color: number, power: number, w: number, d: number, x: number, y: number, z: number, turn = 0): this {
    const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(turn).translate(x, y, z).applyMatrix4(this.at).toNonIndexed();
    const c = new THREE.Color(color).multiplyScalar(power);
    g.setAttribute('tint', new THREE.BufferAttribute(Float32Array.from({ length: g.attributes.position!.count * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]!), 3));
    this.pools.push(g);
    return this;
  }

  /** The dark patch under something that stands on the ground: neither lamps nor sky reach it. */
  shade(w: number, d: number): this {
    this.shades.push(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(0, 0.1, 0).applyMatrix4(this.at).toNonIndexed());
    return this;
  }

  /** @param move for things that drive: shifts every point before the street folds */
  async build(space: StreetSpace, far: boolean, shift?: (p: N) => N): Promise<THREE.Group> {
    const group = new THREE.Group();
    const move = shift ?? ((p: N): N => p);
    if (this.parts.length) {
      const tint = attribute('tint', 'vec4');
      const shine = attribute('shine', 'vec4');
      const cover: N = space.snowCover(shine.w);
      const m = space.finish(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), {
        albedo: mix(tint.rgb, vec3(0.76, 0.82, 0.9), cover), rough: mix(tint.w, 0.8, cover), extra: shine.rgb, far, move,
        reflectivity: smoothstep(0.35, 0.1, tint.w).mul(0.07).add(0.04),
      });
      const mesh = new THREE.Mesh(await melt(this.parts), m);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(...(far && !shift ? await stretches(mesh, 40) : [mesh]));
      await breathe();
    }
    if (this.shades.length) {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      m.fog = false;
      m.positionNode = Fn(() => space.bendPoint(move(positionLocal).toVar()))();
      m.colorNode = Fn(() => {
        if (far) space.cutOff();
        const q = abs(uv().sub(0.5)).mul(2);
        return vec4(vec3(0.008, 0.009, 0.014), smoothstep(1, 0.6, q.x).mul(smoothstep(1, 0.75, q.y)).mul(0.88));
      })();
      const mesh = new THREE.Mesh(mergeGeometries(this.shades), m);
      mesh.renderOrder = 1;
      group.add(mesh);
    }
    if (this.pools.length) {
      const m = new THREE.MeshBasicNodeMaterial(GLOW);
      m.fog = false;
      m.positionNode = Fn(() => space.bendPoint(move(positionLocal).toVar()))();
      m.colorNode = Fn(() => {
        if (far) space.cutOff();
        const d = length(uv().sub(0.5)).mul(2);
        return vec4(attribute('tint', 'vec3').mul(smoothstep(1, 0, d).pow(2)).mul(space.presence), 1);
      })();
      const mesh = new THREE.Mesh(mergeGeometries(this.pools), m);
      mesh.renderOrder = 2;
      group.add(mesh);
    }
    return group;
  }
}

/** Small lamps or painted dots that spell a word, in the plane z = 0, centred on x. */
export function words(kit: Kit, text: string, size: number, paint: Paint, x: number, y: number, z: number, turn = 0): void {
  const w = lampWidth(text);
  const board = new Uint8Array(w * GLYPH.h);
  writeLamps(board, w, GLYPH.h, text, 0, 0);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  board.forEach((on, i) => {
    if (!on) return;
    const u = ((i % w) - (w - 1) / 2) * size;
    kit.add(new THREE.PlaneGeometry(size * 0.86, size * 0.86), paint, x + u * c, y + (Math.floor(i / w) - 3) * size, z - u * s, [0, turn, 0]);
  });
}
