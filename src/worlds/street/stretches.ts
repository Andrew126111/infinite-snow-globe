import * as THREE from 'three/webgpu';
import { breathe } from '../../core/slices';
import { MOON_PATCH } from './moonlight';
import { DISC } from './space';

/**
 * Cuts one long mesh into stretches of street. A merged mesh is drawn whole even if only its far end
 * is in the picture; its stretches can be left out one by one.
 */
export async function stretches(mesh: THREE.Mesh, metres: number): Promise<THREE.Mesh[]> {
  const g = mesh.geometry;
  const p = g.attributes.position!;
  const n = g.index ? g.index.count : p.count;
  const corner = (i: number): number => (g.index ? g.index.getX(i) : i);
  const parts = new Map<number, number[]>();
  for (let i = 0; i < n; i += 3) {
    if (i % 24576 === 0) await breathe();
    const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
    const key = Math.floor((p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3 / metres);
    const list = parts.get(key);
    if (list) list.push(a, b, c);
    else parts.set(key, [a, b, c]);
  }
  if (parts.size < 2) return [mesh];
  const out: THREE.Mesh[] = [];
  const place = new Int32Array(p.count);
  for (const [, list] of [...parts].sort((a, b) => b[0] - a[0])) {
    await breathe();
    place.fill(-1);
    const used: number[] = [];
    const idx = list.map((v) => {
      if (place[v]! < 0) place[v] = used.push(v) - 1;
      return place[v]!;
    });
    const piece = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      await breathe();
      const size = a.itemSize;
      const from = a.array;
      const to = new Float32Array(used.length * size);
      used.forEach((v, i) => {
        for (let k = 0; k < size; k++) to[i * size + k] = from[v * size + k]!;
      });
      piece.setAttribute(name, new THREE.BufferAttribute(to, size));
    }
    piece.setIndex(used.length > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1));
    piece.computeBoundingSphere();
    const m = new THREE.Mesh(piece, mesh.material);
    m.castShadow = mesh.castShadow;
    m.receiveShadow = mesh.receiveShadow;
    m.renderOrder = mesh.renderOrder;
    out.push(m);
  }
  g.dispose();
  return out;
}

/** Distance from the middle of the globe to the nearest part of a mesh, metres. Never too large. */
export function nearest(o: THREE.Mesh): number {
  const { home } = o.geometry.attributes;
  if (home) {
    let least = Infinity; // a house rises in one piece, by the distance of its middle
    for (let i = 0; i < home.count; i++) least = Math.min(least, home.getX(i));
    return least;
  }
  o.geometry.computeBoundingBox();
  const { min, max } = o.geometry.boundingBox!;
  return Math.hypot(Math.max(min.x, -max.x, 0), Math.max(min.z, -max.z, 0));
}

/**
 * What does not fit in the globe waits under the snow and rises as the glass breaks. Until the edge of
 * the ground gets there nobody can see it, so it is not drawn.
 */
export class Buried {
  private readonly list: { o: THREE.Object3D; from: number }[] = [];

  /** Only for things that rise or are cut off with the ground, and that stay where their mesh is. */
  constructor(...groups: THREE.Object3D[]) {
    for (const group of groups)
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.frustumCulled || (m as THREE.InstancedMesh).isInstancedMesh || (m.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry || (m as unknown as { count: number }).count > 1) return;
        const from = nearest(m);
        if (from > DISC) this.list.push({ o: m, from });
      });
  }

  /** @returns how many meshes near the globe have fully risen: when it changes, their shadows are missing */
  update(presence: number): number {
    const edge = DISC / Math.max(1 - presence, 0.0005);
    let up = 0;
    for (const { o, from } of this.list) {
      o.visible = from < edge;
      if (from < MOON_PATCH / 2 && from < edge - 26) up++;
    }
    return up;
  }
}
