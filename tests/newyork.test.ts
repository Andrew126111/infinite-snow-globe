import { describe, expect, it } from 'vitest';
import { GLYPH, lampWidth, writeLamps } from '../src/worlds/newyork/font';
import { ballDrop, flow, newYear, NIGHT, secondsLeft, showTime } from '../src/worlds/newyork/midnight';

const steps = Array.from({ length: 2001 }, (_, i) => i / 2000);

describe('the last minute of the year', () => {
  it('counts down without ever skipping or going back', () => {
    const seen = steps.map(secondsLeft);
    expect(seen[0]).toBe(59);
    expect(seen.at(-1)).toBe(0);
    for (let i = 1; i < seen.length; i++) expect([0, 1]).toContain(seen[i - 1]! - seen[i]!);
  });
  it('holds the last second until midnight', () => {
    expect(secondsLeft(NIGHT.stop + 0.001)).toBe(1);
    expect(secondsLeft(NIGHT.strike - 0.001)).toBe(1);
    expect(secondsLeft(NIGHT.strike)).toBe(0);
  });
  it('stops the world in between and lets it go again', () => {
    expect(flow(0.2)).toBeCloseTo(1);
    expect(flow(0.5)).toBeLessThan(0.02);
    expect(flow(NIGHT.strike)).toBeCloseTo(1);
  });
  it('lands the ball exactly at midnight', () => {
    expect(ballDrop(0)).toBe(0);
    expect(ballDrop(0.5)).toBeCloseTo(0.93);
    expect(ballDrop(NIGHT.strike + 0.01)).toBeCloseTo(1);
  });
  it('runs the fireworks with your steps, holds them, and lets them finish', () => {
    expect(showTime(NIGHT.stop - 0.1, 38, 52, 0)).toBeCloseTo(48.2);
    expect(showTime(NIGHT.stop, 38, 52, 0)).toBe(52);
    expect(showTime(NIGHT.strike, 38, 52, 3)).toBe(55);
  });
  it('knows which year is coming', () => {
    expect(newYear(new Date(2026, 11, 31))).toBe(2027);
    expect(newYear(new Date(2027, 0, 2))).toBe(2027);
  });
});

describe('lamp letters', () => {
  it('draws upright and stays on the board', () => {
    const board = new Uint8Array(20 * 9);
    writeLamps(board, 20, 9, 'L', 0, 1);
    const row = (y: number): number => board.slice(y * 20, y * 20 + GLYPH.w).filter(Boolean).length;
    expect(row(1)).toBe(5); // the foot of the L is at the bottom
    expect(row(7)).toBe(1);
    expect(() => writeLamps(board, 20, 9, 'WWWW', 0, 5)).not.toThrow();
    expect(lampWidth('2027', 2)).toBe(46);
  });
});
