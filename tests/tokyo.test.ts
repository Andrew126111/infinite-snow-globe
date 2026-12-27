import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SHARE_WORLDS } from '../src/share/link';
import { folded, FOLDS, foldStart, LENGTH, PaperDragon, RINGS, TIMES } from '../src/worlds/tokyo/paper';
import { dragonSize, dragonWay, flown, groundAt, HALL, HOZOMON, PAGODA, placeOnStreet, ROWS, STREET } from '../src/worlds/tokyo/plan';

const start = new Vector3(-3.2, 1.9, -43.2);

describe('the street to the temple', () => {
  it('has gate, shops, inner gate and hall in the order of the map', () => {
    const order = [0, ...ROWS.filter((r) => r.side === 1).map((r) => r.from), HOZOMON.z, HALL.z];
    expect(order).toEqual([...order].sort((a, b) => b - a));
    expect(PAGODA.x).toBeLessThan(-40); // left of somebody walking to the temple
  });
  it('leaves out only the two recorded stretches', () => {
    expect(placeOnStreet(60)).toBe(-60);
    expect(placeOnStreet(150)).toBeNull();
    expect(placeOnStreet(312)).toBe(HOZOMON.z);
    expect(placeOnStreet(400)).toBe(HALL.z);
  });
  it('has shops only on the right after the crossing', () => {
    expect(ROWS.filter((r) => r.from < -112).every((r) => r.side === 1)).toBe(true);
    expect(groundAt(0, -60)).toBe(0);
    expect(groundAt(0, HALL.z)).toBeGreaterThan(2);
  });
});

describe('the folded dragon', () => {
  const way = dragonWay(start);
  const at = (time: number): PaperDragon => {
    const d = new PaperDragon(way, [start.x, start.y, start.z]);
    d.pose(time, dragonSize(time), flown(time - TIMES.fly), time);
    return d;
  };
  it('opens one crease after the other, from the head to the tail', () => {
    for (let i = 1; i < FOLDS; i++) expect(foldStart(i)).toBeLessThan(foldStart(i - 1));
    expect(folded(2, 0)).toBe(1);
    expect(folded(2, 60)).toBe(0);
  });
  it('lies flat on the poster at first', () => {
    const { position } = at(0);
    const z = Array.from({ length: position.length / 3 }, (_, i) => position[i * 3 + 2]!);
    expect(Math.max(...z) - Math.min(...z)).toBeLessThan(0.12);
  });
  it('never stretches its paper: the strip keeps its length while it unfolds', () => {
    for (const t of [0, 2, 3, 4, TIMES.fly - 0.01]) {
      const { spine } = at(t);
      let long = 0;
      for (let i = 1; i < RINGS; i++) long += Math.hypot(...[0, 1, 2].map((k) => spine[i]!.at[k]! - spine[i - 1]!.at[k]!));
      expect(long / dragonSize(t) / LENGTH).toBeCloseTo(1, 1);
    }
  });
  it('makes no jump when it lets go of the poster, nor anywhere on its way', () => {
    for (let t = 0; t < 150; t += t < 12 ? 1 / 30 : 0.7) {
      const [a, b] = [at(t), at(t + 1 / 60)];
      const far = (k: number): number => Math.hypot(...[0, 1, 2].map((j) => a.spine[k]!.at[j]! - b.spine[k]!.at[j]!));
      expect(Math.max(far(0), far(20), far(RINGS - 1)), `at ${t.toFixed(2)} s`).toBeLessThan(0.75);
    }
  }, 60000);
  it('stays above the heads of the crowd and between the roofs in the street', () => {
    for (let i = 0; i < way.count; i++) {
      const [x, y, z] = [way.point[i * 3]!, way.point[i * 3 + 1]!, way.point[i * 3 + 2]!];
      if (z > -52 || z < STREET.end) continue;
      expect(y).toBeGreaterThan(4.8);
      if (y < 7) expect(Math.abs(x)).toBeLessThan(2.4); // the eaves begin at 3.15
    }
  });
  it('circles the pagoda without touching its roofs', () => {
    for (let s = way.loop; s < way.length; s += 1) {
      const i = Math.min(Math.round(s / way.step), way.count - 1);
      expect(Math.hypot(way.point[i * 3]! - PAGODA.x, way.point[i * 3 + 2]! - PAGODA.z)).toBeGreaterThan(14);
    }
  });
});

it('links keep every place at its number', () => {
  expect(SHARE_WORLDS.slice(0, 6)).toEqual(['city', 'drowned', 'egypt', 'chongqing', 'kingston', 'tokyo']);
});
