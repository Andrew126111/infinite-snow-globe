import { describe, expect, it } from 'vitest';
import { CLOSED, frontAt, GLOBE, groundAt, LANE, penFrom, PENS, penWidth, POSTCARD, ROOF, STEPS, STREET_HALF, STREETS, TABLE, TIMES, volumes } from '../src/worlds/newyork/plan';
import { CityWorld } from '../src/worlds/city';
import { Pose } from '../src/core/math';

describe('the plan of Times Square', () => {
  it('is a bow tie: wide at both ends, narrow at 45th Street', () => {
    expect(frontAt(STREETS.s45)).toBeLessThan(frontAt(STREETS.s47) - 8);
    expect(frontAt(STREETS.s45)).toBeLessThan(frontAt(TIMES.front) - 8);
  });
  it('keeps every cross street open', () => {
    for (const v of volumes()) for (const z of Object.values(STREETS)) expect(v.z1 <= z - STREET_HALF + 0.31 || v.z0 >= z + STREET_HALF - 0.31).toBe(true);
  });
  it('fits its middle into the glass', () => {
    for (const v of volumes().filter((o) => o.core)) expect(Math.hypot(frontAt(v.z1), v.z1) + Math.max(0, v.y1 - 30)).toBeLessThan(44);
  });
  it('has pens that leave the lane, the pavement and the crossings free', () => {
    for (const p of PENS) {
      for (const z of [p.from, p.to]) {
        expect(penFrom(z)).toBeGreaterThanOrEqual(LANE);
        expect(penWidth(z)).toBeGreaterThan(4);
        expect(penFrom(z) + penWidth(z)).toBeLessThan(frontAt(z) - 3);
      }
      for (const z of [STREETS.s46, STREETS.s45, STREETS.s44]) expect(p.to > z + STREET_HALF || p.from < z - STREET_HALF).toBe(true);
    }
    expect(CLOSED.to).toBeGreaterThan(TIMES.front);
  });
  it('has steps that go down towards the tower', () => {
    expect(groundAt(0, STEPS.top - 0.1)).toBeCloseTo(STEPS.height, 1);
    expect(groundAt(0, STEPS.bottom - 1)).toBeLessThan(0.1);
    for (let z = STEPS.top - 0.1; z > STEPS.bottom; z -= 0.2) expect(groundAt(3, z - 0.2)).toBeLessThanOrEqual(groundAt(3, z));
  });
  it('puts the globe on the roof with room for the postcard beside it', () => {
    expect(GLOBE.x).toBeLessThan(-frontAt(GLOBE.z));
    expect(GLOBE.z < ROOF.z1 && GLOBE.z > ROOF.z0).toBe(true);
    const away = Math.hypot(POSTCARD.pos[0] - GLOBE.x, POSTCARD.pos[2] - GLOBE.z);
    expect(away).toBeGreaterThan(0.2);
    expect(away).toBeLessThan(TABLE.w / 2);
  });
});

describe('the walk through the square', () => {
  const { rail } = new CityWorld();
  const p = new Pose();
  it('never goes through steps, crowd or railing', () => {
    for (let t = 0; t <= 1; t += 0.005) {
      const { pos } = rail.sample(t, p);
      if (pos.z > STEPS.bottom && pos.z < STEPS.top) expect(pos.y - groundAt(0, pos.z)).toBeGreaterThan(1.5);
      if (pos.y < 5.5) expect(Math.abs(pos.x)).toBeLessThan(2);
      if (pos.y < 5.5 && pos.z < CLOSED.from) throw new Error('walks into the closed end');
      if (pos.x < -frontAt(pos.z) + 0.5) expect(pos.y).toBeGreaterThan(ROOF.y + 0.75);
    }
  });
});
