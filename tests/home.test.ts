import type { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { Rail } from '../src/core/math';
import { Pose } from '../src/core/math';
import { SHARE_WORLDS } from '../src/share/link';
import { HomeWorld } from '../src/worlds/home';
import { FAMILY, holdPose } from '../src/worlds/home/family';
import { poseInput } from '../src/worlds/crowd/pose';
import { BEATS, DESK, DOME, DOOR, eyeAt, groundAt, HALL, HOUSE, HOUSES, MID, POSTCARD, STAIRS, stairAt, STAND, TREMBLE, whirlAt, WINDOW } from '../src/worlds/home/plan';

const YOU = { yaw: 0.05, pitch: -0.04 };

describe('the house', () => {
  it('has stairs somebody could climb', () => {
    const rise = (HOUSE.upper - HOUSE.ground) / STAIRS.risers;
    const run = (STAIRS.top - STAIRS.foot) / (STAIRS.risers - 1);
    expect(rise).toBeLessThanOrEqual(0.197);
    expect(run).toBeGreaterThanOrEqual(0.254);
    expect(STAIRS.z1 - STAIRS.z0).toBeGreaterThan(0.9);
    expect(stairAt(STAIRS.foot - 1)).toBe(HOUSE.ground);
    expect(stairAt(STAIRS.top + 0.1)).toBeCloseTo(HOUSE.upper);
  });
  it('is walked through its doors and not through its walls', () => {
    const rail: Rail = new HomeWorld().rail;
    const pose = new Pose();
    let before: Vector3 | null = null;
    for (let t = 0.2; t <= 1; t += 0.0005) {
      rail.sample(t, pose);
      const p = pose.pos.clone();
      if (before) {
        const crosses = (a: number, b: number, at: number): boolean => (a - at) * (b - at) < 0;
        if (crosses(before.x, p.x, HOUSE.front)) expect(Math.abs(p.z - DOOR.z)).toBeLessThan(DOOR.width / 2 - 0.12);
        if (p.x < HOUSE.front && crosses(before.z, p.z, HALL)) {
          const gaps = p.y > 4 ? [[-13.35, -12.35]] : [[-12.7, -10.7], [-18.3, -16.9]];
          expect(gaps.some(([a, b]) => p.x > a! + 0.15 && p.x < b! - 0.15)).toBe(true);
        }
        if (p.y < 3 && p.z > HALL && crosses(before.x, p.x, MID)) expect(p.z > 0.05 && p.z < 2.35).toBe(true);
      }
      if (p.x < HOUSE.front - 0.3 && p.x > HOUSE.back) expect(p.y - (p.y > 4 ? HOUSE.upper : HOUSE.ground)).toBeGreaterThan(0.7);
      before = p;
    }
  });
  it('fills a small street inside its glass, and nobody shovels indoors', () => {
    for (const h of HOUSES) expect(Math.hypot(h.x - DOME.centre.x, h.z - DOME.centre.z)).toBeLessThan(DOME.radius + 2);
    expect(groundAt(0, 0)).toBeLessThan(HOUSE.ground);
  });
  it('keeps room beside the globe for a postcard of 16 by 11 centimetres', () => {
    const [x, y, z] = POSTCARD.pos;
    expect(y).toBe(DESK.y);
    expect(z + 0.075).toBeLessThan(STAND.z - 0.1);
    expect(z - 0.095).toBeGreaterThan(DESK.z - DESK.w / 2);
    expect(Math.abs(x - DESK.x) + 0.06).toBeLessThan(DESK.d / 2);
  });
});

describe('the family', () => {
  it('leaves the way free, and nobody stands in anybody', () => {
    const rail: Rail = new HomeWorld().rail;
    const pose = new Pose();
    for (let t = 0.28; t <= 0.7; t += 0.002) {
      rail.sample(t, pose);
      if (pose.pos.y > 3.2) continue;
      for (const p of FAMILY) expect(Math.hypot(p.x - pose.pos.x, p.z - pose.pos.z), `${p.room} ${p.doing} at ${t.toFixed(3)}`).toBeGreaterThan(1.3);
    }
    FAMILY.forEach((a, i) => FAMILY.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.4)));
  });
  it('sits on its seats and keeps its feet above the floor', () => {
    FAMILY.forEach((p, i) => {
      for (const time of [0, 3.3, 9.1]) {
        const { hipY, footL, footR } = holdPose(p, i, time, 1, false, poseInput());
        if (p.seat !== undefined) expect(hipY * p.scale).toBeGreaterThan(p.seat);
        expect(Math.min(footL[1]!, footR[1]!)).toBeGreaterThan(0.08);
      }
    });
  });
});

describe('the one at the window', () => {
  it('comes only after the shadow, and is outside the glass', () => {
    expect(eyeAt(BEATS.shadow, YOU).near).toBe(0);
    expect(eyeAt(BEATS.there, YOU).near).toBe(1);
    expect(TREMBLE).toBeGreaterThan(0.7);
    expect(WINDOW.w).toBeGreaterThan(2);
  });
  it('looks for you, finds you, smiles, and blinks slowly', () => {
    const away = eyeAt(BEATS.search + 0.5, YOU), found = eyeAt(BEATS.found + 0.6, YOU);
    expect(Math.abs(away.yaw - YOU.yaw)).toBeGreaterThan(0.2);
    expect(Math.abs(found.yaw - YOU.yaw)).toBeLessThan(0.02);
    expect(eyeAt(BEATS.found, YOU).smile).toBe(0);
    expect(eyeAt(BEATS.smile + 2, YOU).smile).toBe(1);
    expect(eyeAt(BEATS.blink + 0.44, YOU).blink).toBeGreaterThan(0.95);
  });
  it('has a pupil that narrows at the light and widens when it sees you', () => {
    const bright = eyeAt(BEATS.there + 1.1, YOU).pupil;
    expect(bright).toBeLessThan(eyeAt(BEATS.arrive, YOU).pupil);
    expect(eyeAt(BEATS.found + 2, YOU).pupil).toBeGreaterThan(bright + 0.6);
    for (let t = 0; t < 60; t += 0.1) {
      const { pupil, blink } = eyeAt(t, YOU);
      expect(pupil).toBeGreaterThan(1.4);
      expect(pupil).toBeLessThan(4.6);
      expect(blink).toBeGreaterThanOrEqual(0);
    }
  });
  it('whirls the snow at once, and gently for those who want less motion', () => {
    expect(whirlAt(0.2, false)).toEqual([0, 0]);
    expect(whirlAt(3, false)[0]).toBeGreaterThan(3);
    expect(whirlAt(3, true)[0]).toBeLessThan(1.2);
  });
});

it('can be put in a made globe', () => {
  expect(SHARE_WORLDS).toContain('home');
  expect(SHARE_WORLDS.indexOf('tokyo')).toBe(5);
});
