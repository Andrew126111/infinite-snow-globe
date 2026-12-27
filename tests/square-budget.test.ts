import type * as THREE from 'three/webgpu';
import { expect, it, vi } from 'vitest';
import { houses, redSteps } from '../src/worlds/newyork/houses';
import { SquareSpace } from '../src/worlds/newyork/space';
import { Throng } from '../src/worlds/newyork/throng';
import { buildTower } from '../src/worlds/newyork/tower';
import { furniture } from '../src/worlds/newyork/traffic';

vi.stubGlobal('requestAnimationFrame', (next: () => void) => setTimeout(next, 0));

/** Triangles of everything below a group. */
const triangles = (root: THREE.Object3D): number => {
  let sum = 0;
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined;
    if (!g?.attributes?.position) return;
    const many = Number.isFinite(g.instanceCount) ? g.instanceCount : 1;
    sum += ((g.index ?? g.attributes.position).count / 3) * many;
  });
  return Math.round(sum);
};

it('keeps the whole square under 900 000 triangles, without the detailed people', async () => {
  const space = new SquareSpace();
  const town = await houses(space);
  const things = await furniture(space);
  const count = {
    houses: triangles(town.core) + triangles(town.far),
    steps: triangles(await redSteps(space)),
    tower: triangles(await buildTower(space)),
    things: triangles(things.core) + triangles(things.far),
    throng: triangles((await Throng.create(space, 1)).group),
  };
  const all = Object.values(count).reduce((a, b) => a + b, 0);
  expect(all, JSON.stringify(count)).toBeLessThan(900_000);
  expect(count.throng, JSON.stringify(count)).toBeGreaterThan(200_000);
}, 60000);
