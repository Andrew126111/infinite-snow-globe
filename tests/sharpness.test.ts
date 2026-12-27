import { expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { pullFocus } from '../src/core/math';
import { Sharpness } from '../src/core/sharpness';

const run = (s: Sharpness, ms: number, seconds: number, hold = false): number => {
  let changes = 0;
  for (let t = 0; t < seconds; t += ms / 1000) if (s.step(ms, ms / 1000, hold)) changes++;
  return changes;
};

it('gets its sharpness back on a 60 Hz screen', () => {
  const s = new Sharpness();
  run(s, 30, 10);
  expect(s.scale).toBe(CONFIG.adapt.minScale);
  run(s, 1000 / 60, 60);
  expect(s.scale).toBe(1);
});

it('does not give up sharpness for a heavy dive', () => {
  const s = new Sharpness();
  run(s, 40, 5, true);
  expect(s.scale).toBe(1);
});

it('tries less and less often when full sharpness is too much for the computer', () => {
  const s = new Sharpness();
  let changes = 0;
  // slow at full size, fine one step down
  for (let t = 0; t < 600; ) {
    const ms = s.scale === 1 ? 26 : 1000 / 60;
    t += ms / 1000;
    if (s.step(ms, ms / 1000)) changes++;
  }
  expect(changes).toBeLessThan(20);
});

it('focus reaches a near subject early', () => {
  expect(pullFocus(14, 0.5, 0)).toBeCloseTo(14);
  expect(pullFocus(14, 0.5, 1)).toBeCloseTo(0.5);
  expect(pullFocus(14, 0.5, 0.5)).toBeLessThan(1);
});
