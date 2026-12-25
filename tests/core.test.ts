import { Quaternion, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { Journey } from '../src/core/journey';
import { hermite, lookQuat, Pose, Rail, Spring } from '../src/core/math';
import { Portal } from '../src/core/portal';
import { fractureSphere, sphericalArea } from '../src/globe/fracture';

describe('Portal', () => {
  const portal = new Portal(0.08, new Vector3(0, 20, 0), 44);
  portal.position.set(0.3, 0.125, -0.2);
  portal.orientation.setFromAxisAngle(new Vector3(0.3, 1, 0.2).normalize(), 0.7);
  portal.update();

  it('maps the glass onto the dome', () => {
    const onGlass = new Vector3(0, 0, 0.08).add(portal.position).applyMatrix4(portal.toInner);
    expect(onGlass.distanceTo(new Vector3(0, 20, 0))).toBeCloseTo(44, 6);
  });
  it('gives the same picture on both sides of the glass', () => {
    // a point must appear in the same camera direction whichever world we measure it in
    const outer = new Pose();
    outer.pos.set(0.4, 0.3, 0.5);
    outer.quat.setFromAxisAngle(new Vector3(0, 1, 0), 0.5);
    const inner = portal.poseToInner(outer, new Pose());
    const point = new Vector3(0.32, 0.14, -0.21);
    const seenOuter = point.clone().sub(outer.pos).applyQuaternion(outer.quat.clone().invert()).normalize();
    const seenInner = point.clone().applyMatrix4(portal.toInner).sub(inner.pos).applyQuaternion(inner.quat.clone().invert()).normalize();
    expect(seenOuter.distanceTo(seenInner)).toBeLessThan(1e-9);
  });
  it('round-trips a pose', () => {
    const p = new Pose();
    p.pos.set(1, 2, 3);
    p.quat.setFromAxisAngle(new Vector3(1, 0, 0), 0.4);
    const back = portal.poseToOuter(portal.poseToInner(p, new Pose()), new Pose());
    expect(back.pos.distanceTo(p.pos)).toBeLessThan(1e-9);
    expect(Math.abs(back.quat.dot(p.quat))).toBeCloseTo(1, 9);
  });
});

describe('Journey', () => {
  const free = { min: 0, max: Infinity };
  it('locate and positionOf are inverses, across loops', () => {
    const j = new Journey([10, 20, 30]);
    for (const s of [0, 5, 10.5, 17, 40, 71, 100, 250]) expect(j.positionOf(j.locate(s))).toBeCloseTo(s, 6);
    expect(j.locate(10 + CONFIG.journey.diveSeconds + 1)).toMatchObject({ step: 1, phase: 'world' });
  });
  it('a dive finishes by itself, and runs backwards after a push back', () => {
    const j = new Journey([10, 20]);
    j.position = 9.9;
    j.push(1);
    for (let i = 0; i < 60 * 12; i++) j.step(1 / 60, free);
    expect(j.locate()).toMatchObject({ step: 1, phase: 'world' });
    j.position = j.positionOf({ step: 0, phase: 'dive', t: 0.6 });
    j.push(-1);
    for (let i = 0; i < 60 * 12; i++) j.step(1 / 60, free);
    expect(j.locate()).toMatchObject({ step: 0, phase: 'world' });
  });
  it('never leaves the loaded range', () => {
    const j = new Journey([10, 20]);
    j.push(99);
    for (let i = 0; i < 600; i++) j.step(1 / 60, { min: 0, max: 3 });
    expect(j.position).toBeLessThanOrEqual(3);
  });
});

describe('camera maths', () => {
  it('monotone hermite never overshoots', () => {
    const ts = [0, 0.3, 0.5, 1];
    const vs = [200, 50, 44, 5];
    let last = Infinity;
    for (let t = 0; t <= 1; t += 0.01) {
      const v = hermite(ts, vs, t, true);
      expect(v).toBeLessThanOrEqual(last + 1e-9);
      last = v;
    }
  });
  it('lookQuat points -Z at the target', () => {
    const q = new Quaternion();
    for (const target of [[0, 0, -5], [3, 1, 2], [-4, -2, 7], [0, 9, 0.1]]) {
      const tv = new Vector3(...(target as [number, number, number]));
      lookQuat(new Vector3(), tv, q);
      expect(new Vector3(0, 0, -1).applyQuaternion(q).distanceTo(tv.normalize())).toBeLessThan(1e-6);
    }
  });
  it('rail hits its keys', () => {
    const pose = new Rail([
      { t: 0, pos: [0, 0, 0], look: [0, 0, -1] },
      { t: 0.4, pos: [1, 2, 3], look: [0, 0, -1] },
      { t: 1, pos: [4, 4, 4], look: [0, 0, -1] },
    ]).sample(0.4, new Pose());
    expect(pose.pos.toArray()).toEqual([1, 2, 3]);
  });
  it('spring settles on its target even with long frames', () => {
    const s = new Spring(0, 60, 9);
    s.target = 1;
    for (let i = 0; i < 40; i++) s.step(0.1);
    expect(s.value).toBeCloseTo(1, 4);
  });
});

describe('fracture', () => {
  const cells = fractureSphere(new Vector3(0, 0.3, 1), 170);
  it('covers the whole sphere without gaps or overlaps', () => {
    const total = cells.reduce((sum, c) => sum + sphericalArea(c.center, c.corners), 0);
    expect(total).toBeCloseTo(4 * Math.PI, 1);
  });
  it('makes small shards near the impact and large ones far away', () => {
    const mean = (list: typeof cells): number => list.reduce((s, c) => s + sphericalArea(c.center, c.corners), 0) / list.length;
    expect(mean(cells.filter((c) => c.angle > 1.2))).toBeGreaterThan(6 * mean(cells.filter((c) => c.angle < 0.35)));
  });
  it('is the same every time', () => {
    expect(fractureSphere(new Vector3(0, 0.3, 1), 40)[5]!.center).toEqual(fractureSphere(new Vector3(0, 0.3, 1), 40)[5]!.center);
  });
});

describe('travelling', () => {
  const open = { min: 0, max: 1e6 };
  /** wheel notches (100 pixels each, eight a second) until a 34 second world has been crossed */
  const notches = (speed?: number): number => {
    const j = new Journey([34, 34]);
    let n = 0;
    for (let frame = 0; j.locate().phase === 'world' && frame < 60 * 300; frame++) {
      if (frame % 8 === 0) {
        j.push(100 * CONFIG.journey.wheel);
        n++;
      }
      j.step(1 / 60, speed === undefined ? open : { ...open, speed });
    }
    return n;
  };
  it('takes a comfortable amount of scrolling to cross a world', () => {
    expect(notches()).toBeGreaterThan(30);
    expect(notches()).toBeLessThan(100);
  });
  it('slows you down for the big moments', () => expect(notches(CONFIG.journey.awe)).toBeGreaterThan(notches() * 1.5));
});
