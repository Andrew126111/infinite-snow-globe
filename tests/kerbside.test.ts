import { describe, expect, it } from 'vitest';
import { FENCE, groundAt, parkingAllowed, penAt, SECTIONS, SQUARE } from '../src/worlds/newyork/kerbside';
import { noiseAt } from '../src/materials/noise';
import { dentAt, hashAt, surfaceAt } from '../src/worlds/street/ground';

describe('kerbside', () => {
  it('never lets two sections on one side overlap', () => {
    for (const side of [-1, 1]) {
      const list = SECTIONS.filter((s) => s.side === side);
      list.forEach((s, i) => {
        expect(s.from).toBeGreaterThan(s.to);
        if (i) expect(s.from).toBeLessThanOrEqual(list[i - 1]!.to);
      });
    }
  });
  it('keeps cars out of the pens and off the square', () => {
    for (let z = 24; z > -260; z -= 0.5)
      for (const side of [-1, 1]) if (penAt(side, z) || (z < SQUARE.from && z > SQUARE.to)) expect(parkingAllowed(side, z)).toBe(false);
    expect(parkingAllowed(-1, 13)).toBe(true);
  });
  it('leaves room for the tram beside the barricades', () => {
    expect(FENCE.pen).toBeGreaterThan(2.35 + 1.15 + 0.2);
  });
  it('has snow where people stand, and noise that wraps without a seam', () => {
    for (let z = 20; z > -170; z -= 3.7) for (const x of [-7, -4.8, 0, 4.8, 7]) {
      expect(groundAt(x, z)).toBeGreaterThanOrEqual(0);
      expect(groundAt(x, z)).toBeLessThan(0.7);
    }
    expect(noiseAt(0.2, 0.7)[0]).toBeCloseTo(noiseAt(1.2, -0.3)[0], 5);
  });
});

describe('the ground', () => {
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
