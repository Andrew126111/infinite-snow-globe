import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { Journey } from '../src/core/journey';

const DT = 1 / 60;
const FREE = { min: 0, max: 1e9 };

/** One flick on a trackpad: 700 pixels, dying out over 0.7 s. */
function flick(j: Journey): void {
  for (let t = 0; t < 0.7; t += DT) {
    j.push(700 * DT * (2 / 0.7) * (1 - t / 0.7) * CONFIG.journey.wheel);
    j.step(DT, FREE);
  }
}
function coast(j: Journey, seconds: number): void {
  for (let t = 0; t < seconds; t += DT) j.step(DT, FREE);
}
/** Seconds until the next world begins, with `push` added to the speed every second. */
function dive(push: number): number {
  const j = new Journey([4, 38]);
  j.position = 4.001;
  let t = 0;
  for (; j.locate().step === 0 && t < 30; t += DT) {
    j.push(push * DT);
    j.step(DT, FREE);
  }
  return t;
}

describe('the way into a globe', () => {
  it('takes one flick from the desk into New York', () => {
    const j = new Journey([4, 38]);
    flick(j);
    coast(j, 7);
    expect(j.locate()).toMatchObject({ step: 1, phase: 'world' });
  });
  it('lets you stand still in front of the glass', () => {
    const j = new Journey([4, 38]);
    j.position = 3.5;
    coast(j, 10);
    expect(j.position).toBe(3.5);
  });
  it('lets you walk away from the glass', () => {
    const j = new Journey([4, 38]);
    j.position = 3.5;
    j.push(-1);
    coast(j, 4);
    expect(j.position).toBeLessThan(3);
  });
  it('dives by itself, faster when you scroll, but never in a flash', () => {
    const alone = dive(0);
    const rushed = dive(20);
    expect(alone).toBeLessThan(4.5);
    expect(rushed).toBeLessThan(alone * 0.6);
    expect(rushed).toBeGreaterThan(1.8);
  });
});
