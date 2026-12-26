import { describe, expect, it } from 'vitest';
import { SHARE_WORLDS } from '../src/share/link';
import { routeAt, visitorAt } from '../src/worlds/chongqing/climbers';
import { BERTH, BRIDGE, bridgeX, DOME, FLOOR, groundAt, HOUSES, risen, RISEN, STAIR, stairAt, stations, TERRACE, TOP_STREET, WATER } from '../src/worlds/chongqing/plan';

describe('Hongyadong', () => {
  it('climbs eleven storeys from the riverside road to the street at the top', () => {
    expect(TOP_STREET / FLOOR).toBeCloseTo(11);
    const top = Math.max(...HOUSES.filter((h) => h.roof !== 'tiers').map((h) => (h.from + h.floors) * FLOOR));
    expect(top).toBeCloseTo(TOP_STREET);
  });
  it('is as wide as on the map, and the bridge passes beside it', () => {
    const [a, b] = [Math.min(...HOUSES.map((h) => h.x0)), Math.max(...HOUSES.map((h) => h.x1))];
    expect(b - a).toBeGreaterThan(180);
    expect(b - a).toBeLessThan(210);
    expect(bridgeX(0) + 12).toBeLessThan(a);
  });
  it('has the bridge with the spans that were published', () => {
    expect(BRIDGE.tower - BRIDGE.piers[0]).toBe(240);
    expect(BRIDGE.piers[1] - BRIDGE.tower).toBe(312);
  });
  it('has stairs that meet the terrace, without a jump for the eyes', () => {
    expect(stairAt(STAIR.head)).toBeCloseTo(TERRACE.y);
    expect(stairAt(STAIR.foot)).toBeCloseTo(0);
    for (let z: number = STAIR.foot; z > STAIR.head; z -= 0.05) expect(Math.abs(stairAt(z, true) - stairAt(z))).toBeLessThan(0.2);
    expect(groundAt(BERTH.x, -5)).toBe(TERRACE.y);
  });
});

describe('the river in the sky', () => {
  const all = stations(256);
  it('lies in its bed at both ends and passes over the houses', () => {
    expect(all[0]!.at.y).toBeCloseTo(WATER);
    expect(all[255]!.at.y).toBeCloseTo(WATER);
    const over = all.filter((s) => Math.abs(s.at.x) < 100);
    // well above the roofs of the houses
    for (const s of over) expect(s.at.y - s.thick).toBeGreaterThan(65);
    expect(Math.min(...over.map((s) => s.at.z))).toBeLessThan(0);
    expect(over.some((s) => Math.hypot(s.at.x - DOME.centre.x, s.at.y - DOME.centre.y, s.at.z - DOME.centre.z) < DOME.radius)).toBe(true);
  });
  it('rises upstream first, and all of it is up at the end', () => {
    expect(risen(0.3, 5)).toBeGreaterThan(risen(0.6, 5));
    expect(risen(0, -1)).toBe(0);
    expect(risen(1, RISEN)).toBe(1);
  });
  it('never turns over', () => {
    for (const s of all) expect(s.up.y).toBeGreaterThan(0.3);
  });
});

it('old links keep their places: Chongqing was added after Egypt', () => {
  expect(SHARE_WORLDS.slice(0, 4)).toEqual(['city', 'drowned', 'egypt', 'chongqing']);
});

describe('people on the stairs', () => {
  it('stay five metres ahead of the visitor, all the way to the terrace', () => {
    for (const [x, z, on] of [[36.9, -1.2, 0], [36.9, -7, 0], [36.9, -13.1, 0], [36.9, -20, 3], [37.1, -24.9, 9], [43, -18.4, 14]] as const)
      for (const lane of [35.8, 36.8, 38.05]) {
        const p = routeAt(visitorAt(z, on) + 5.3, lane);
        expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(5);
      }
  });
});
