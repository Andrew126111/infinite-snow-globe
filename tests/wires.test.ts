import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { expect, it } from 'vitest';
import { Signs } from '../src/worlds/street/sign';
import type { StreetSpace } from '../src/worlds/street/space';

it('the wires of a greeting also hang in worlds that have no street', () => {
  const signs = new Signs({ sea: false, time: uniform(0) } as unknown as StreetSpace, 'Happy new year', 8);
  let points = 0;
  signs.group.traverse((o) => {
    const at = (o as THREE.Mesh).geometry?.attributes.position;
    if (!at) return;
    points += at.count;
    expect(Array.from(at.array).every(Number.isFinite)).toBe(true);
  });
  expect(points).toBeGreaterThan(0);
});
