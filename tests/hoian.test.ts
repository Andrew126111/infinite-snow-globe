import { expect, test } from 'vitest';
import { Pose } from '../src/core/math';
import { Vector3 } from 'three/webgpu';
import { SHARE_WORLDS } from '../src/share/link';
import { WORDS } from '../src/worlds/hoian/life';
import { walks, whereabouts } from '../src/worlds/hoian/people';
import { ALL_LIT, BENCH, clockAt, COUNT, countAt, groundAt, HOUSES, MIDNIGHT, onLand, POSTCARD, QUAY, SWAP, TURN, turned, TurningRail } from '../src/worlds/hoian/plan';

test('made globes keep their numbers', () => {
  expect(SHARE_WORLDS.slice(0, 7)).toEqual(['city', 'drowned', 'egypt', 'chongqing', 'kingston', 'tokyo', 'hoian']);
});

test('the river lies between two quays and the houses stand on land', () => {
  expect(onLand(-104, 52)).toBe(false);
  expect(onLand(-104, 0)).toBe(false);
  expect(onLand(BENCH.x, BENCH.z)).toBe(true);
  expect(groundAt(-60, 80)).toBeGreaterThan(QUAY);
  for (const h of HOUSES) expect(onLand(h.x, h.z), `house ${h.seed}`).toBe(true);
});

test('the count runs from ten to nought and nobody can skip it', () => {
  expect(countAt(clockAt(COUNT - 0.01))).toBeNull();
  const seen: (number | null)[] = [];
  for (let t = COUNT; t <= MIDNIGHT + 0.001; t += 0.0005) {
    const n = countAt(clockAt(t));
    if (n !== seen[seen.length - 1]) seen.push(n);
  }
  expect(seen).toEqual([null, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
  expect(clockAt(MIDNIGHT)).toBeCloseTo(0);
  expect(clockAt(SWAP)).toBeGreaterThanOrEqual(ALL_LIT);
});

test('the picture turns over without a tilt of the horizon and without a visible jump', () => {
  const rail = new TurningRail();
  const p = new Pose();
  const right = new Vector3();
  let last = -1;
  for (let t = TURN.from; t <= TURN.to; t += 0.001) {
    rail.sample(t, p);
    expect(Math.abs(right.set(1, 0, 0).applyQuaternion(p.quat).y)).toBeLessThan(0.01);
    expect(turned(t)).toBeGreaterThanOrEqual(last);
    last = turned(t);
    expect(p.pos.y).toBeGreaterThan(0.25);
  }
  const e = 1e-6;
  const down = new Vector3(0, 0, -1).applyQuaternion(rail.sample(SWAP - e, p).quat).clone();
  const side = new Vector3(1, 0, 0).applyQuaternion(p.quat).clone();
  const y = p.pos.y;
  const up = new Vector3(0, 0, -1).applyQuaternion(rail.sample(SWAP + e, p).quat);
  expect(down.y).toBeLessThan(-0.999);
  expect(up.y).toBeGreaterThan(0.999);
  expect(side.dot(new Vector3(1, 0, 0).applyQuaternion(p.quat))).toBeGreaterThan(0.999);
  expect(p.pos.y).toBeCloseTo(y, 3);
  // nobody near enough to the way to show at the edge of the picture then
  for (const h of HOUSES) expect(Math.hypot(h.x - TURN.x, h.z - TURN.z)).toBeGreaterThan(18);
});

test('calm mode never turns over', () => {
  const rail = new TurningRail();
  rail.calm = true;
  for (let t = TURN.from; t <= TURN.to; t += 0.005) expect(new Vector3(0, 0, -1).applyQuaternion(rail.sample(t, new Pose()).quat).y).toBeGreaterThan(-0.3);
});

test('you walk on stone or glide over water, never through a house', () => {
  const rail = new TurningRail();
  const p = new Pose();
  for (let t = 0.2; t <= 1; t += 0.002) {
    rail.sample(t, p);
    for (const h of HOUSES) {
      const [dx, dz] = [p.pos.x - h.x, p.pos.z - h.z];
      const out = dx * Math.sin(h.turn) + dz * Math.cos(h.turn), side = dx * Math.cos(h.turn) - dz * Math.sin(h.turn);
      expect(Math.abs(side) < h.wide / 2 && out < 0.9 && out > -h.deep, `t ${t.toFixed(3)} house ${h.seed}`).toBe(false);
    }
  }
});

test('the people of long ago come out of doors and never walk on water', () => {
  const all = walks(100);
  expect(all.length).toBe(100);
  for (const w of all) {
    for (let c = w.from; c < 90; c += 0.5) {
      const { x, z } = whereabouts(w, c);
      expect(groundAt(x, z)).toBeGreaterThan(1);
    }
    // the first step is taken behind the door
    const door = whereabouts(w, w.from);
    expect(HOUSES.some((h) => Math.hypot(h.x - door.x, h.z - door.z) < 1.7)).toBe(true);
  }
});

test('a card fits on the bench, and the shops have few, written out names', () => {
  expect(Math.abs(POSTCARD.pos[0] - BENCH.x)).toBeGreaterThan(0.2 + 0.08);
  expect(POSTCARD.pos[1]).toBe(BENCH.y);
  expect(WORDS.join('').normalize('NFC')).toBe(WORDS.join(''));
  expect(WORDS).toContain('Chúc Mừng Năm Mới');
});
