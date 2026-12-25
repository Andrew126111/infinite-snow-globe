import { describe, expect, it } from 'vitest';
import { brownNoise, crack, impulse, reversed, shatter } from '../src/audio/synth';
import { breakLines, MAX_LINES } from '../src/worlds/street/sign';

const RATE = 22050;
const peak = (a: Float32Array): number => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

describe('synthesised sounds', () => {
  it('stay inside the range a speaker can play', () => {
    for (const s of [shatter(RATE), crack(RATE, 1), brownNoise(RATE, 2), impulse(RATE, 1, 1)]) {
      expect(peak(s)).toBeGreaterThan(0.02);
      expect(peak(s)).toBeLessThanOrEqual(1.5);
      expect(s.every(Number.isFinite)).toBe(true);
    }
  });
  it('breaks loudly first and tinkles out', () => {
    const s = shatter(RATE);
    expect(peak(s.subarray(0, RATE / 5))).toBeGreaterThan(4 * peak(s.subarray(RATE * 3)));
  });
  it('loops noise without a click', () => {
    const s = brownNoise(RATE, 2);
    expect(Math.abs(s[0]! - s[s.length - 1]!)).toBeLessThan(0.15);
  });
  it('mends by playing the break backwards', () => {
    const s = crack(RATE, 3);
    expect(reversed(s)[0]).toBe(s[s.length - 1]);
    expect(reversed(reversed(s))).toEqual(s);
  });
});

describe('sign lines', () => {
  it('keeps short words whole and in order', () => {
    expect(breakLines('Meet me where the lamps go out')).toEqual(['Meet me', 'where the', 'lamps go', 'out']);
  });
  it('never hangs more lines than the street holds, and loses nothing', () => {
    const long = 'a bb ccc dddd eeeee ffffff ggggggg hhhhhhhh iiiiiiiii jjjjjjjjjj k ll mmm nnnn oo';
    const lines = breakLines(long);
    expect(lines.length).toBeLessThanOrEqual(MAX_LINES);
    expect(lines.join(' ')).toBe(long);
  });
  it('splits a word that is too long for the street, by whole characters', () => {
    const lines = breakLines('❄'.repeat(40));
    expect(lines.join('')).toBe('❄'.repeat(40));
    expect(lines.every((l) => Array.from(l).length <= 14)).toBe(true);
  });
  it('copes with nothing', () => expect(breakLines('  ')).toEqual([]));
});
