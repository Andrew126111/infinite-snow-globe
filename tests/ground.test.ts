import { describe, expect, it } from 'vitest';
import { noiseAt } from '../src/materials/noise';
import { dentAt, groundAt, hashAt, surfaceAt } from '../src/worlds/street/ground';

describe('the ground of the drowned street', () => {
  it('has snow where people stand, and noise that wraps without a seam', () => {
    for (let z = 20; z > -170; z -= 3.7) for (const x of [-7, -4.8, 0, 4.8, 7]) {
      expect(groundAt(x, z)).toBeGreaterThanOrEqual(0);
      expect(groundAt(x, z)).toBeLessThan(0.7);
    }
    expect(noiseAt(0.2, 0.7)[0]).toBeCloseTo(noiseAt(1.2, -0.3)[0], 5);
  });
  it('has the same random numbers as the shader, between 0 and 1', () => {
    // worked out by hand from the PCG formula three.js uses
    const big = (n: bigint): bigint => n & 0xffffffffn;
    for (const seed of [0, 1, 1600, 2000, 2213]) {
      const state = big(BigInt(seed) * 747796405n + 2891336453n);
      const word = big(((state >> ((state >> 28n) + 4n)) ^ state) * 277803737n);
      expect(hashAt(seed)).toBeCloseTo(Number((word >> 22n) ^ word) / 2 ** 32, 12);
    }
  });
  it('is pressed down where wheels and feet went, never lifted', () => {
    let feet = 0;
    let wheels = 0;
    for (let z = 20; z > -60; z -= 0.05) {
      for (const x of [-7.3, -6.5, 6.5, 7.3]) feet = Math.max(feet, dentAt(x, z));
      wheels = Math.max(wheels, dentAt(2.35 + 0.74, z));
      expect(surfaceAt(3, z)).toBeLessThanOrEqual(groundAt(3, z));
    }
    expect(feet).toBeGreaterThan(0.9);
    expect(wheels).toBeGreaterThan(0.5);
  });
});
