import { describe, expect, it } from 'vitest';
import { place, TALL, WIDE } from '../src/worlds/newyork/adverts';
import { planScreens } from '../src/worlds/newyork/billboards';
import { HERO } from '../src/worlds/street/buildings';
import { TOWER } from '../src/worlds/street/space';

const buildings = ([-1, 1] as const).flatMap((side) =>
  Array.from({ length: 24 }, (_, i) => ({ side, z1: 30 - i * 12 + (side < 0 ? 0 : 4), z0: 18 - i * 12 + (side < 0 ? 0 : 4), depth: 12, height: 18 + (i % 3) * 3.2 })),
);
const landings = [{ side: 1 as const, z: -130, y: 7.7 }];
const screens = planScreens({ buildings, landings });
const spans = (s: (typeof screens)[number], side: number, z: number): boolean => Math.sign(s.at[0]) === side && Math.abs(s.at[2] - z) < s.w / 2;

describe('the big screens', () => {
  it('hang only near the square', () => {
    expect(screens.length).toBeGreaterThan(15);
    for (const s of screens) expect(s.at[2]).toBeLessThan(-75);
  });
  it('never cover the window you fly into, or people on a fire escape', () => {
    const walls = screens.filter((s) => s.on === 'wall');
    expect(walls.some((s) => spans(s, -1, HERO.z))).toBe(false);
    expect(walls.some((s) => spans(s, 1, landings[0]!.z))).toBe(false);
  });
  it('stay low enough for the street to fold over', () => {
    for (const s of screens.filter((x) => x.on !== 'tower')) expect(s.at[1] + s.h / 2).toBeLessThan(36);
  });
  it('leave the countdown board free', () => {
    for (const s of screens.filter((x) => x.on === 'tower' && x.at[2] > TOWER.z + TOWER.d / 2)) expect(s.at[1] - s.h / 2 > 22 || s.at[1] + s.h / 2 < 17.2).toBe(true);
  });
  it('never show one advert twice on the same house', () => {
    for (const a of screens) for (const b of screens) if (a !== b && a.on === 'wall' && b.on === 'wall' && a.at[0] === b.at[0] && a.at[2] === b.at[2]) expect(a.shows[0]).not.toBe(b.shows[0]);
  });
  it('give every advert its own place on the sheet', () => {
    const at = [...TALL, ...WIDE].map((n) => place(n).join());
    expect(new Set(at).size).toBe(16);
  });
});
