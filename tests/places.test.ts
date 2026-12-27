import { expect, it } from 'vitest';
import { countAt, PLACES } from '../src/places';

const all = Object.entries(PLACES);

it('every postcard fits on a card and says how to celebrate', () => {
  for (const [id, p] of all) {
    const words = `${p.celebrate} ${p.tryIt}`.trim().split(/\s+/).length;
    expect(words, id).toBeLessThanOrEqual(56);
    expect(p.celebrate.length, id).toBeGreaterThan(40);
    if (id !== 'home') expect(p.tryIt.length, id).toBeGreaterThan(20);
  }
});

it('a greeting in another language says how it sounds', () => {
  for (const [id, p] of all) expect(p.greeting.lang === 'en' || p.greeting.say.length > 5, id).toBe(true);
});

it('counts down from ten to midnight, one by one', () => {
  const count = { from: 0.2, at: 0.3 };
  expect(countAt(count, 0.19)).toBeNull();
  const seen: (number | null)[] = [];
  for (let t = 0.2; t < 0.31; t += 0.0005) {
    const n = countAt(count, t);
    if (n !== seen.at(-1)) seen.push(n);
  }
  expect(seen).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
});
