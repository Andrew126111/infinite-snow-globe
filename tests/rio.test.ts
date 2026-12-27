import { describe, expect, it } from 'vitest';
import { SHARE_WORLDS } from '../src/share/link';
import { ARCH, around, awayFromWay, BEAT, BERTH, DOME, groundAt, jumpAt, KIOSK, POSTCARD, PROMENADE, risen, RISEN, waterAt, WATERLINE, WAVES } from '../src/worlds/rio/plan';

describe('the beach', () => {
  it('slopes from the promenade into the sea without a jump on the sand', () => {
    expect(groundAt(0, 0)).toBe(PROMENADE);
    expect(groundAt(0, WATERLINE)).toBeCloseTo(0, 5);
    for (let z = 8.1; z < 120; z += 0.5) expect(Math.abs(groundAt(0, z + 0.5) - groundAt(0, z))).toBeLessThan(0.1);
  });
  it('fits in the globe with the way out', () => expect(BERTH.distanceTo(DOME.centre)).toBeLessThan(DOME.radius));
  it('keeps the postcard on the counter, free of the globe', () => {
    const [x, y, z] = POSTCARD.pos;
    expect(y).toBe(KIOSK.high);
    const r = Math.hypot(x - KIOSK.x, z - KIOSK.z);
    expect(r).toBeLessThan(KIOSK.counter + 0.16);
    expect(r).toBeGreaterThan(KIOSK.counter - 0.62);
  });
});

describe('the seven waves', () => {
  it('lift the sea step by step and leave it standing', () => {
    expect(risen(-1)).toBe(0);
    for (let n = 1; n < WAVES; n++) expect(risen(n * BEAT)).toBeGreaterThan(risen((n - 1) * BEAT) + 0.08);
    expect(risen(RISEN)).toBeCloseTo(1, 2);
    expect(risen(200)).toBeCloseTo(1, 5);
  });
  it('are jumped seven times by everybody', () => {
    for (const late of [0, 1]) {
      let jumps = 0;
      for (let c = 0, up = false; c < 30; c += 0.02) {
        const high = jumpAt(c, late) > 0.1;
        if (high && !up) jumps++;
        up = high;
      }
      expect(jumps).toBe(7);
    }
  });
  it('make an arch high over the walk, open between pillars that reach the sand', () => {
    for (let x = -10; x < 50; x += 5) {
      const over = Array.from({ length: 41 }, (_, i) => waterAt(x, i / 40, 1, WATERLINE)).filter((p) => Math.abs(p.z - 61.5) < 2.5);
      for (const p of over) expect(p.y).toBeGreaterThan(8);
    }
    expect(around(ARCH.x)).toBeLessThan(2.1);
    expect(waterAt(ARCH.x + ARCH.apart / 2, 1, 1, WATERLINE).y).toBeLessThan(3);
  });
});

it('measures distance to the way', () => {
  expect(awayFromWay(0, 61.9)).toBeLessThan(1);
  expect(awayFromWay(-20, 20)).toBeGreaterThan(30);
});
it('keeps old shared globes working', () => expect(SHARE_WORLDS.slice(0, 6)).toEqual(['city', 'drowned', 'egypt', 'chongqing', 'kingston', 'tokyo']));
