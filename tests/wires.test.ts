import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { expect, it } from 'vitest';
import { Signs } from '../src/worlds/street/sign';
import type { StreetSpace } from '../src/worlds/street/space';

it('the wires of a greeting also hang in worlds that have no street', () => {
  const signs = new Signs({ sea: false, time: uniform(0) } as unknown as StreetSpace, '', 8);
  const wires = (signs as unknown as { cables(at: THREE.Vector3, h: number): THREE.Mesh }).cables(new THREE.Vector3(0, 8, -20), 1);
  const at = Array.from(wires.geometry.attributes.position!.array);
  expect(at.length).toBeGreaterThan(0);
  expect(at.every(Number.isFinite)).toBe(true);
});
