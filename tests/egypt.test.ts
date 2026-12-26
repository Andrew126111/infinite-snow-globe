import { describe, expect, it } from 'vitest';
import { SHARE_WORLDS } from '../src/share/link';
import { DUTY, LANDS } from '../src/worlds/egypt/gait';
import { BREAK, FIRES, groundAt, KHAFRE, KHUFU_P, MENKAURE, metresAt, placeAt, PYRAMIDS, RISE, RUN_END, TRACK_LENGTH } from '../src/worlds/egypt/plan';

const slope = (p: { base: number; peak: number }): number => (Math.atan2(p.peak, p.base / 2) * 180) / Math.PI;

describe('the Giza plateau', () => {
  it('has the slopes that were measured', () => {
    expect(slope(KHUFU_P)).toBeCloseTo(51.84, 0);
    expect(slope(KHAFRE)).toBeCloseTo(53.17, 0);
    expect(slope(MENKAURE)).toBeCloseTo(51.34, 0);
  });
  it('puts the three big pyramids where the map does', () => {
    expect([KHAFRE.x - KHUFU_P.x, KHAFRE.z - KHUFU_P.z]).toEqual([-331, 353]);
    expect([MENKAURE.x - KHUFU_P.x, MENKAURE.z - KHUFU_P.z]).toEqual([-570, 738]);
  });
  it('shows them from the camp in the order of the photo, left to right', () => {
    const side = (name: string): number => {
      const p = PYRAMIDS.find((q) => q.name === name)!;
      return Math.atan2(p.x, -p.z);
    };
    const order = ['g3c', 'g3b', 'menkaure', 'g3a', 'khafre', 'khufu'].map(side);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
  it('is level at the feet of the pyramids, and at the camp', () => {
    for (const p of PYRAMIDS) expect(Math.abs(groundAt(p.x, p.z) - p.y)).toBeLessThan(3.5);
    for (const [x, z] of FIRES) expect(Math.abs(groundAt(x, z))).toBeLessThan(1.5);
  });
});

describe('the horse of sand', () => {
  it('only ever runs forwards, and falls before its track ends', () => {
    for (let t = -RISE; t < RUN_END; t += 0.1) expect(metresAt(t + 0.1)).toBeGreaterThan(metresAt(t));
    expect(metresAt(BREAK)).toBeLessThan(TRACK_LENGTH);
  });
  it('never makes a sudden jump sideways', () => {
    for (let t = -RISE; t < BREAK; t += 1 / 30) {
      const [a, b] = [placeAt(t), placeAt(t + 1 / 30)];
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(2.6);
      expect(Math.abs(b.y - a.y)).toBeLessThan(2);
    }
  });
  it('gallops: hind feet, then fore feet, then nothing touches the ground', () => {
    expect(LANDS.leftHind).toBeLessThan(LANDS.rightHind);
    expect(LANDS.rightHind).toBeLessThan(LANDS.leftFore);
    expect(LANDS.leftFore).toBeLessThan(LANDS.rightFore);
    expect(LANDS.rightFore + DUTY).toBeLessThan(0.9);
  });
});

it('old links keep their places: new ones are only added at the end', () => {
  expect(SHARE_WORLDS.slice(0, 3)).toEqual(['city', 'drowned', 'egypt']);
});
