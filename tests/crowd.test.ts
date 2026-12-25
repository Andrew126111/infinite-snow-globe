import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { bodyGeometry, type Outfit } from '../src/worlds/crowd/body';
import { castPeople, type CastOptions } from '../src/worlds/crowd/cast';
import { Crowd, CROWD_QUALITY } from '../src/worlds/crowd/crowd';
import { movePerson } from '../src/worlds/crowd/motion';
import { BODY, BONE, onBone, POSE_FLOATS, solvePose, STANCE } from '../src/worlds/crowd/pose';

const options: CastOptions = {
  seed: 7, count: 200, outfit: 'winter',
  paths: [{ points: [[-20, 0], [20, 0], [20, 30], [-20, 30]], width: 3, closed: true }],
  areas: [{ centre: [0, 15], size: [24, 18], facing: [0, 100] }],
};
const bones = new Float32Array(POSE_FLOATS);
const mood = { dt: 1 / 60, time: 0, cheer: 0, calm: false, ground: (): number => 0 };

describe('crowd', () => {
  it('is the same for the same seed, adult sized, and nobody stands inside somebody else', () => {
    const a = castPeople(options);
    expect(castPeople(options).map((p) => [p.x, p.z, p.scale])).toEqual(a.map((p) => [p.x, p.z, p.scale]));
    expect(a.length).toBeGreaterThan(150);
    for (const p of a) {
      expect(p.scale * BODY.height).toBeGreaterThanOrEqual(1.499);
      expect(p.scale * BODY.height).toBeLessThanOrEqual(1.951);
      for (const q of a) if (q !== p) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.4);
    }
  });

  it('keeps a foot that carries weight still on the ground, also in bends', () => {
    const walkers = castPeople({ ...options, areas: [] }).slice(0, 40);
    const at = new Float64Array(3);
    let worst = 0;
    let checks = 0;
    for (const p of walkers) {
      let last: [number, number] | null = null;
      for (let i = 0; i < 400; i++) {
        movePerson(p, { ...mood, time: i / 60 });
        solvePose(p.pose, bones, 0);
        const phase = (p.phase + (p.lane!.speed * i) / 60 / p.stride) % 1;
        // the ball of the left foot, while the foot is flat or rolling over it
        const flat = phase > STANCE * 0.2 && phase < STANCE * 0.95;
        onBone(bones, 0, BONE.footL, BODY.hipX, 0, BODY.ball, at);
        const x = p.x + (at[0]! * Math.cos(p.yaw) + at[2]! * Math.sin(p.yaw)) * p.scale;
        const z = p.z + (at[2]! * Math.cos(p.yaw) - at[0]! * Math.sin(p.yaw)) * p.scale;
        if (flat && last && i > 1) {
          worst = Math.max(worst, Math.hypot(x - last[0], z - last[1]) * 60);
          checks++;
        }
        last = flat ? [x, z] : null;
      }
    }
    expect(checks).toBeGreaterThan(1000);
    // metres per second; the walkers do about 1
    expect(worst).toBeLessThan(0.02);
  });

  it('never tears a limb: every bone ends where the next one starts', () => {
    const at = new Float64Array(3);
    for (const p of castPeople(options)) {
      for (let i = 0; i < 60; i++) movePerson(p, { ...mood, time: i / 10, dt: 0.1, cheer: i > 30 ? 1 : 0 });
      solvePose(p.pose, bones, 0);
      for (const v of bones) expect(Number.isFinite(v)).toBe(true);
      onBone(bones, 0, BONE.upperArmL, BODY.shoulderX, BODY.elbow, 0, at);
      expect(Math.hypot(at[0]! - bones[BONE.foreArmL * 8 + 4]!, at[1]! - bones[BONE.foreArmL * 8 + 5]!, at[2]! - bones[BONE.foreArmL * 8 + 6]!)).toBeLessThan(1e-4);
      onBone(bones, 0, BONE.shinR, -BODY.hipX, BODY.ankle, 0, at);
      expect(Math.hypot(at[0]! - bones[BONE.footR * 8 + 4]!, at[1]! - bones[BONE.footR * 8 + 5]!, at[2]! - bones[BONE.footR * 8 + 6]!)).toBeLessThan(1e-4);
    }
  });

  it('cheers as a wave, near people first', async () => {
    const crowd = await Crowd.create({ ...options, paths: [], areas: [{ centre: [0, 0], size: [80, 6] }] });
    crowd.cheerFrom.set(-40, 0, 0);
    crowd.cheer = 1;
    for (let i = 0; i < 120; i++) crowd.update(1 / 60, i / 60);
    const near = crowd.people.filter((p) => p.x < -30);
    const far = crowd.people.filter((p) => p.x > 20);
    expect(Math.min(...near.map((p) => crowd.cheerAt(p)))).toBe(1);
    expect(Math.max(...far.map((p) => crowd.cheerAt(p)))).toBe(0);
    crowd.dispose();
  });

  it('holds every pose exactly while the world stands still, and walks as a formula of time', async () => {
    const make = (): Promise<Crowd> => Crowd.create({ ...options, count: 60 });
    const [a, b] = [await make(), await make()];
    const where = (c: Crowd): number[] => c.people.flatMap((p) => [p.x, p.z, p.yaw]);
    for (let i = 1; i <= 60; i++) a.update(1 / 60, i / 60);
    const before = JSON.stringify(a.people);
    for (let i = 0; i < 10; i++) a.update(0, 1);
    expect(JSON.stringify(a.people)).toBe(before);
    b.update(1, 1); // one big step ends in the same place as sixty small ones
    expect(where(b)).toEqual(where(a));
    a.dispose();
    b.dispose();
  });

  it('finds the person you tap, and lets them react', async () => {
    const crowd = await Crowd.create({ ...options, count: 30 });
    const camera = new PerspectiveCamera(45, 16 / 9, 0.1, 200);
    const target = crowd.people[12]!;
    camera.position.set(target.x, 1.6, target.z + 3);
    camera.lookAt(target.x, 1, target.z);
    camera.updateMatrixWorld(true);
    const p = new Vector3(target.x, 1, target.z).project(camera);
    const nearest = crowd.tap({ x: p.x, y: p.y, camera, aspect: 16 / 9 })!;
    expect(nearest).not.toBeNull();
    expect(new Vector3(nearest.x, 1, nearest.z).distanceTo(camera.position)).toBeLessThanOrEqual(new Vector3(target.x, 1, target.z).distanceTo(camera.position) + 1e-6);
    expect(nearest.greeted === 0 || nearest.burn === 0 || nearest.lit > 0.5).toBe(true);
    expect(crowd.find({ x: 0, y: 0.99, camera, aspect: 16 / 9 })).toBeNull();
    crowd.dispose();
  });

  it('lets walkers on an open path fade out before they jump back to its start', () => {
    const walkers = castPeople({ ...options, areas: [], paths: [{ points: [[0, 0], [0, 30]], width: 3 }] });
    let jumps = 0;
    for (const p of walkers) {
      let last = { z: 0, fade: 0 };
      for (let i = 0; i < 2400; i++) {
        movePerson(p, { ...mood, time: i / 30 });
        if (i && Math.abs(p.z - last.z) > 5) {
          jumps++;
          expect(Math.max(p.fade, last.fade)).toBe(0);
        } else if (i) expect(Math.abs(p.fade - last.fade)).toBeLessThan(0.05);
        last = { z: p.z, fade: p.fade };
      }
    }
    expect(jumps).toBeGreaterThan(10);
  });

  it('stays inside its triangle budget', () => {
    const count = (outfit: Outfit, fine: boolean): number => bodyGeometry(outfit, fine).index!.count / 3;
    const { most, near } = CROWD_QUALITY.high;
    for (const outfit of ['winter', 'mild', 'warm'] as const) expect(near * count(outfit, true) + (most - near) * count(outfit, false)).toBeLessThan(345_000);
  });
});
