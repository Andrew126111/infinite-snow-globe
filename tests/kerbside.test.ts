import { describe, expect, it } from 'vitest';
import { FENCE, groundAt, parkingAllowed, penAt, SECTIONS, SQUARE } from '../src/worlds/newyork/kerbside';
import { noiseAt } from '../src/materials/noise';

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
