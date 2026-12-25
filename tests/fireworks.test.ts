import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { Fireworks } from '../src/worlds/fireworks';
import { Frame } from '../src/worlds/fireworks/frame';
import { burstGlow, flight, SHELLS } from '../src/worlds/fireworks/shells';
import { ageOf, BLOCK, blocksOf, FIREWORKS, type FireworkStyle, planShow, type Show, SLOTS } from '../src/worlds/fireworks/show';
import { airCutoff, arrives, bang, crackling, type SoundEvent, whistle } from '../src/worlds/fireworks/sounds';

const STYLES: FireworkStyle[] = ['new-york', 'rio', 'reykjavik', 'kingston'];
const LEVELS = ['low', 'medium', 'high'] as const;
const EYE = { x: 0, y: 1.7, z: 0 };
const list = (s: Show) => [{ launches: s.launches, period: s.period }];

describe('flight of a spark', () => {
  it('solves the equation of motion with drag', () => {
    // small steps of dv/dt = -k (v - drift) must end up in the same place
    let x = 0;
    let v = 90;
    const h = 1e-5;
    for (let t = 0; t < 2; t += h) {
      x += v * h;
      v += -1.7 * (v + 5.6) * h;
    }
    expect(flight(90, -5.6, 1.7, 2)).toBeCloseTo(x, 1);
    expect(flight(90, -5.6, 1.7, 0)).toBe(0);
  });
});

describe('a planned show', () => {
  it('is the same every time for one seed, and different for another', () => {
    for (const s of STYLES) {
      expect(planShow(s, 'medium', { seed: 5 })).toEqual(planShow(s, 'medium', { seed: 5 }));
      expect(planShow(s, 'medium', { seed: 5 }).launches).not.toEqual(planShow(s, 'medium', { seed: 6 }).launches);
    }
  });
  it('never needs more sparks or shells than there are', () => {
    for (const s of STYLES)
      for (const level of LEVELS) {
        const show = planShow(s, level);
        for (let t = 0; t < show.period; t += 0.05) {
          let blocks = 0;
          let shells = 0;
          for (const l of show.launches) {
            const b = blocksOf(l, ageOf(l, t, show.period));
            blocks += b.climb + b.ball;
            if (b.climb + b.ball) shells++;
          }
          expect(blocks * BLOCK).toBeLessThanOrEqual(FIREWORKS[level].sparks);
          expect(shells).toBeLessThanOrEqual(SLOTS);
        }
      }
  });
  it('has something in the air when time is stopped', () => {
    for (const s of STYLES) {
      const show = planShow(s, 'medium');
      const open = show.launches.filter((l) => ageOf(l, show.freezeAt, show.period) > 0.2 && blocksOf(l, ageOf(l, show.freezeAt, show.period)).ball > 0);
      expect(open.length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('one moment of a show', () => {
  it('depends on the time alone: forwards, backwards or after a jump', () => {
    const show = planShow('new-york', 'medium');
    const at = (path: number[]): Frame => {
      const f = new Frame(FIREWORKS.medium.sparks);
      for (const t of path) f.fill(list(show), t, false, EYE);
      return f;
    };
    const direct = at([33.3]);
    const back = at([20, 33.3, 41, 33.3]);
    const used = direct.shellCount * 36;
    expect(back.shells.slice(0, used)).toEqual(direct.shells.slice(0, used));
    expect(back.blocks.slice(0, direct.blockCount * 4)).toEqual(direct.blocks.slice(0, direct.blockCount * 4));
    expect(back.lightColour).toEqual(direct.lightColour);
    // and the end joins the beginning
    expect(at([33.3 + show.period]).shellCount).toBe(direct.shellCount);
  });
  it('lights the surroundings without jumps when bursts change places', () => {
    const show = planShow('reykjavik', 'medium');
    const f = new Frame(FIREWORKS.medium.sparks);
    /** light arriving at the visitor's feet in calm mode, where nothing at all may jump */
    const light = (t: number): number => {
      f.fill(list(show), t, true, EYE);
      let sum = f.ambient[0] + f.ambient[1] + f.ambient[2];
      for (let i = 0; i < 16; i += 4) {
        const d2 = (f.lightAt[i]! - EYE.x) ** 2 + (f.lightAt[i + 1]! - EYE.y) ** 2 + (f.lightAt[i + 2]! - EYE.z) ** 2 + f.lightAt[i + 3]!;
        sum += (f.lightColour[i]! + f.lightColour[i + 1]! + f.lightColour[i + 2]!) / Math.max(d2, 0.01);
      }
      return sum;
    };
    let before = light(0);
    let most = 0;
    let peak = 0;
    for (let t = 0.01; t < show.period; t += 0.01) {
      const now = light(t);
      most = Math.max(most, Math.abs(now - before));
      peak = Math.max(peak, now);
      before = now;
    }
    expect(most).toBeLessThan(peak * 0.05);
  });
});

describe('flashes', () => {
  /** Sudden jumps in the light of all bursts together: more than a tenth of the brightest moment within 0.1 s. */
  const jumps = (show: Show, calm: boolean): number[] => {
    const step = 0.02;
    const signal = Array.from({ length: Math.ceil((show.period + 2) / step) }, (_, i) =>
      show.launches.reduce((sum, l) => sum + burstGlow(SHELLS[l.type], ageOf(l, i * step, show.period), calm ? 0 : l.flash) * l.radius ** 2, 0));
    const peak = Math.max(...signal);
    const out: number[] = [];
    for (let i = 5; i < signal.length; i++) if (signal[i]! - signal[i - 5]! > peak * 0.1 && (out.length === 0 || i * step - out[out.length - 1]! > 0.12)) out.push(i * step);
    return out;
  };
  it('stay under three in any second', () => {
    for (const s of STYLES)
      for (const seed of [1, 2027, 77]) {
        const at = jumps(planShow(s, 'medium', { seed }), false);
        expect(at.length).toBeGreaterThan(0);
        for (const t of at) expect(at.filter((u) => u >= t && u < t + 1).length).toBeLessThan(3);
      }
  });
  it('do not happen in calm mode', () => {
    for (const s of STYLES) expect(jumps(planShow(s, 'medium'), true)).toEqual([]);
  });
});

describe('the show in a scene', () => {
  it('opens a tapped shell where the visitor pointed, with the type that was asked for', () => {
    const f = new Fireworks('rio', 'low');
    const l = f.launchAt(new Vector3(3, 60, -80), 10, { type: 'palm', radius: 30 });
    expect(l).toMatchObject({ type: 'palm', at: [3, 60, -80], radius: 30 });
    expect(l.burst).toBeGreaterThan(10);
    expect(l.burst).toBeLessThanOrEqual(11);
    // tapping fast does not make the sky blink fast
    expect(f.launchAt(new Vector3(3, 60, -80), 10.3).flash).toBe(0);
    f.dispose();
    expect(f.group.children).toHaveLength(0);
  });
  it('reports each bang once, as late as its distance says, and none while time stands still', () => {
    const f = new Fireworks('rio', 'low');
    const heard: { at: number; e: SoundEvent }[] = [];
    let t = 8;
    f.onSound = (e) => heard.push({ at: t, e });
    const l = f.launchAt(new Vector3(0, 0, -686), t, { type: 'peony', radius: 33.33 });
    const ear = new Vector3();
    for (; t < 13; t += 1 / 60) f.update(t, ear);
    const mine = heard.filter((h) => h.e.position.z === -686);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.at - l.burst).toBeCloseTo(2, 1);
    expect(mine[0]!.e.delay).toBeCloseTo(2, 5);
    const n = heard.length;
    for (let i = 0; i < 100; i++) f.update(13, ear);
    expect(heard.length).toBe(n);
    f.dispose();
  });
});

describe('firework sounds', () => {
  const RATE = 22050;
  const peak = (a: Float32Array): number => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  it('are finite, audible and never clip', () => {
    for (const s of [bang(RATE, 1), bang(RATE, 0), crackling(RATE), whistle(RATE), bang(48000, 0.5, 3)]) {
      expect(s.every(Number.isFinite)).toBe(true);
      expect(peak(s)).toBeGreaterThan(0.15);
      expect(peak(s)).toBeLessThan(1);
      // they start and end in silence, so there is no click
      expect(Math.abs(s[s.length - 1]!)).toBeLessThan(0.02);
    }
  });
  it('has big shells ring longer than garden rockets', () => expect(bang(RATE, 1).length).toBeGreaterThan(3 * bang(RATE, 0).length));
  it('travels at the speed of sound and loses its treble', () => {
    expect(arrives(0.99, 1.01, 343, 343)).toBe(true);
    expect(arrives(1.01, 1.03, 343, 343)).toBe(false);
    expect(airCutoff(400)).toBeLessThan(airCutoff(20) / 5);
  });
});
