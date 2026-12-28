import { describe, expect, it } from 'vitest';
import { Pose, Rail } from '../src/core/math';
import { planShow } from '../src/worlds/fireworks/show';
import { FUSE, handAngles, MIDNIGHT, minutesAt, STROKES, strokesAt, WorldClock } from '../src/worlds/kingston/clock';
import { AVENUE, DISC, FIGURE, GLOBE, groundAt, LANTERNS, LOOSE_TREE, RAIL, TOWER, TREES, UNION } from '../src/worlds/kingston/plan';
import { TOWN } from '../src/worlds/kingston/town';

const FREEZE = 16;
const DT = 1 / 60;
/** walks from one place on the track to another and returns what happened */
const walk = (c: WorldClock, from: number, to: number, seconds: number): string[] => {
  const events: string[] = [];
  const n = Math.round(seconds / DT);
  for (let i = 1; i <= n; i++) {
    const e = c.step(DT, from + ((to - from) * i) / n);
    if (e) events.push(e);
  }
  return events;
};

describe('midnight', () => {
  it('strikes twelve, the last one with the stop', () => {
    const c = new WorldClock(FREEZE);
    const events = walk(c, 0, 0.6, 34);
    expect(events.filter((e) => e === 'stroke')).toHaveLength(STROKES - 1);
    expect(events.filter((e) => e === 'stop')).toHaveLength(1);
    expect(strokesAt(0)).toBe(0);
  });
  it('stops everything with one number, at exactly the composed moment', () => {
    const c = new WorldClock(FREEZE);
    walk(c, 0.2, 0.65, 25);
    expect(c.phase).toBe('still');
    expect(c.show).toBe(FREEZE);
    const { time } = c;
    walk(c, 0.65, 0.7, 5);
    expect(c.dt).toBe(0);
    expect(c.time).toBe(time);
  });
  it('is there in time, however fast you go', () => {
    const c = new WorldClock(FREEZE);
    walk(c, 0.2, 0.6, 1.2);
    walk(c, 0.6, 0.62, 1);
    expect(c.show).toBe(FREEZE);
  });
  it('never runs backwards', () => {
    const c = new WorldClock(FREEZE);
    for (let i = 0; i < 3000; i++) {
      c.step(DT, i / 3000);
      expect(c.dt).toBeGreaterThanOrEqual(0);
    }
  });
  it('runs on afterwards, and starts over when you walk back', () => {
    const c = new WorldClock(FREEZE);
    walk(c, 0.2, 0.7, 20);
    expect(walk(c, 0.7, 0.8, 3)).toContain('go');
    expect(c.show).toBeGreaterThan(FREEZE + 1);
    walk(c, 0.8, 0.2, 5);
    expect(c.phase).toBe('before');
    expect(c.show).toBe(FREEZE - FUSE);
  });
  it('points both hands straight up while it lasts', () => {
    for (const t of [MIDNIGHT.first, 0.5, 0.7]) expect(handAngles(minutesAt(t))).toEqual({ hour: 0, minute: 0 });
    expect(minutesAt(0)).toBeLessThan(0);
    expect(minutesAt(1)).toBeGreaterThan(0);
  });
});

describe('the campus', () => {
  const rail = new Rail(RAIL);
  const steps = Array.from({ length: 401 }, (_, i) => rail.sample(i / 400, new Pose()).pos);
  it('keeps your eyes above the snow', () => {
    for (const p of steps) expect(p.y - groundAt(p.x, p.z).y).toBeGreaterThan(1.4);
  });
  it('leads round lamps and trees', () => {
    for (const p of steps.filter((p) => p.y < 5)) {
      for (const l of LANTERNS) expect(Math.hypot(p.x - l.x, p.z - l.z)).toBeGreaterThan(1.5);
      for (const t of TREES) expect(Math.hypot(p.x - t.x, p.z - t.z)).toBeGreaterThan(2);
    }
  });
  it('ends at the globe under the bell', () => {
    const end = steps.at(-1)!;
    expect(Math.hypot(end.x - GLOBE[0], end.y - GLOBE[1], end.z - GLOBE[2])).toBeLessThan(0.7);
  });
  it('keeps its distances: 267 m from the library corner to the tower', () => {
    expect(13.3 - TOWER.x).toBeCloseTo(266.9, 0);
    expect(DISC).toBeGreaterThan(Math.abs(UNION.x) + UNION.half);
  });
  it('plants no tree in the road, and finds the one that lets go of its snow', () => {
    for (const t of TREES) expect(Math.abs(t.z - AVENUE.z)).toBeGreaterThan(AVENUE.half + 1);
    expect(TREES[LOOSE_TREE]?.kind).toBe('maple');
  });
  it('builds no house in the avenue', () => {
    expect(TOWN).toHaveLength(391);
    for (const [x, z, w, d] of TOWN) {
      expect(w * d).toBeGreaterThan(10);
      if (x < 90 && x > -540) expect(Math.abs(z - AVENUE.z), `${x},${z}`).toBeGreaterThan(AVENUE.half);
    }
  });
  it('leads past the traveller, near enough to see them and not through them', () => {
    const near = Math.min(...steps.map((p) => Math.hypot(p.x - FIGURE.x, p.z - FIGURE.z)));
    expect(near).toBeGreaterThan(2);
    expect(near).toBeLessThan(8);
  });
});

it('hangs sparks all round the path', () => {
  const show = planShow('kingston', 'medium', { origin: [-178, 4, 3], yaw: Math.PI / 2, seed: 12 });
  const open = show.launches.filter((l) => l.burst < show.freezeAt && l.burst > show.freezeAt - 3);
  expect(open.length).toBeGreaterThan(18);
  expect(open.some((l) => l.at[2] > 14)).toBe(true);
  expect(open.some((l) => l.at[0] < -240)).toBe(true);
});
