import { describe, expect, it } from 'vitest';
import { BANDS, place, TALL, WIDE } from '../src/worlds/newyork/adverts';
import { crop, STRETCH } from '../src/worlds/newyork/billboards';
import { frontAt, ROOF, TIMES } from '../src/worlds/newyork/plan';
import { lengthOf, planScreens } from '../src/worlds/newyork/screens';

const NO_WORDS: readonly string[] = ['tide', 'silk', 'bandaurora', 'orchard'];
const screens = planScreens();
const walls = screens.filter((s) => !s.tower);

describe('the big screens', () => {
  it('are many, of different sizes, on both sides and from just above the shops to high up', () => {
    expect(screens.length).toBeGreaterThan(50);
    for (const side of [-1, 1]) expect(walls.filter((s) => Math.sign(s.path[0]![0]) === side).length).toBeGreaterThan(18);
    expect(Math.min(...walls.map((s) => s.y0))).toBeLessThan(6.5);
    expect(Math.max(...walls.map((s) => s.y1))).toBeGreaterThan(60);
  });
  it('never hang in the middle of the square, or deeper in a house than their corner', () => {
    for (const s of walls) for (const [x, z] of s.path) expect(Math.abs(x)).toBeGreaterThan(frontAt(z) - 6);
  });
  it('stay below the bar on the roof', () => {
    for (const s of walls) for (const [x, z] of s.path) if (x < 0 && z < ROOF.z1 + 1 && z > ROOF.z0 - 2) expect(s.y1).toBeLessThan(ROOF.y);
  });
  it('leave the countdown on the tower free', () => {
    for (const s of screens.filter((o) => o.tower && o.path.every(([, z]) => z > TIMES.front))) expect(s.y0 > 25 || s.y1 < 20).toBe(true);
  });
  it('never show the same advert twice in a row, and never stretch one much', () => {
    for (const s of screens) {
      expect(s.shows[0]).not.toBe(s.shows[1]);
      for (const ad of s.shows) {
        const [, , pw, ph] = place(ad);
        const [, , w, h] = crop(ad, lengthOf(s), s.y1 - s.y0);
        const real = lengthOf(s) / (s.y1 - s.y0);
        expect(Math.max(w / h / real, real / (w / h))).toBeLessThan(STRETCH + 0.01);
        // and words are not cut off: most of the picture is there
        if (!NO_WORDS.includes(ad)) expect(Math.min(w / pw, h / ph), `${ad} on ${real.toFixed(2)} at ${s.path[0]}`).toBeGreaterThan(0.76);
      }
    }
  });
  it('do not repeat a picture right beside itself', () => {
    const mid = (s: (typeof walls)[number]): readonly [number, number] => s.path[Math.floor(s.path.length / 2)]!;
    for (const a of walls) for (const b of walls) if (a !== b && a.shows[0] === b.shows[0]) expect(Math.hypot(mid(a)[0] - mid(b)[0], mid(a)[1] - mid(b)[1])).toBeGreaterThan(14);
  });
  it('give every advert its own place on the sheet', () => {
    const at = [...TALL, ...WIDE, ...BANDS].map(place);
    at.forEach((a, i) => at.forEach((b, k) => {
      if (k <= i) return;
      const apart = a[0] + a[2] <= b[0] + 1e-9 || b[0] + b[2] <= a[0] + 1e-9 || a[1] + a[3] <= b[1] + 1e-9 || b[1] + b[3] <= a[1] + 1e-9;
      expect(apart).toBe(true);
    }));
    for (const [u, v, w, h] of at) expect(u >= 0 && v >= 0 && u + w <= 1 && v + h <= 1).toBe(true);
  });
});
