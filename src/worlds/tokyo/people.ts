import type * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { Crowd, type CrowdOptions } from '../crowd/crowd';
import type { WorldContext } from '../types';
import type { Vapour } from './air';
import { groundAt } from './plan';
import type { TokyoSpace } from './space';

type Part = Pick<CrowdOptions, 'paths' | 'areas'> & { count: number; from: number; to: number };

/**
 * New Year's first visit: everybody walks the same way, slowly, shoulder to shoulder, and a few come
 * back. The street is filled in stretches, so only the people near you have to be moved and drawn.
 * Around the places where you fly low, a way of six metres to each side stays free.
 */
const PARTS: readonly Part[] = [
  { // before the outer gate and on the road that is closed to cars tonight
    count: 220, from: 60, to: 2,
    paths: [{ points: [[-60, 31], [-24, 32], [0, 33], [24, 32], [60, 31]], width: 5, weight: 0.8 }],
    areas: [
      { centre: [-11.5, 16], size: [9, 13], facing: [0, 0], weight: 1.5 }, { centre: [11.5, 16], size: [9, 13], facing: [0, 0], weight: 1.5 },
      { centre: [-24, 21], size: [16, 9], facing: [0, 0], weight: 0.8 }, { centre: [24, 21], size: [16, 9], facing: [0, 0], weight: 0.8 },
    ],
  },
  ...([[-15, -43.5], [-46, -77], [-79, -112]] as const).map(([a, b], i): Part => ({
    count: 220, from: a, to: b,
    // two streams, the wide one towards the temple; standing people at the counters
    areas: [
      { centre: [0.9, (a + b) / 2], size: [5.0, a - b], facing: [0, -400], weight: 1.4 },
      { centre: [-3.0, (a + b) / 2 - 1], size: [0.9, a - b - 3], facing: [-9, (a + b) / 2], weight: 0.8 },
      { centre: [3.05, (a + b) / 2 - 1], size: [0.8, a - b - 3], facing: [9, (a + b) / 2], weight: 0.6 },
      ...(i === 0 ? [{ centre: [-12, -42.5] as const, size: [12, 2.4] as const, facing: [0, -42] as const, weight: 0.5 }] : []),
      { centre: [14, b - 1.6], size: [14, 2.4], facing: [0, b], weight: 0.5 },
    ],
    paths: [{ points: [[-1.75, b], [-1.7, (a + b) / 2], [-1.75, a]], width: 0.8, weight: 1, oneWay: true }],
  })),
  {
    count: 220, from: -113, to: -178,
    areas: [
      { centre: [0.8, -145], size: [5.2, 62], facing: [0, -400], weight: 1.3 },
      { centre: [-3.6, -147], size: [1.4, 56], facing: [-6, -147], weight: 0.8 },
      { centre: [-16, -114.2], size: [16, 3.4], facing: [0, -116], weight: 0.6 }, { centre: [16, -114.2], size: [16, 3.4], facing: [0, -116], weight: 0.6 },
    ],
  },
  { // the square before the inner gate
    count: 220, from: -178, to: -210,
    areas: [
      { centre: [0, -184], size: [13, 12], facing: [0, -216], weight: 1.4 },
      { centre: [-10.6, -196], size: [6, 17], facing: [0, -216], weight: 1.2 }, { centre: [10.6, -196], size: [6, 17], facing: [0, -216], weight: 1.2 },
      { centre: [-24, -200], size: [13, 14], facing: [-57, -229], weight: 0.5 }, { centre: [25, -200], size: [13, 14], facing: [0, -216], weight: 0.4 },
    ],
  },
  { // the temple yard: a queue for the hall, people round the smoke, at the stalls and the wish papers
    count: 220, from: -222, to: -300,
    areas: [
      { centre: [-7.4, -233], size: [8, 13], facing: [-57, -229], weight: 1.1 },
      { centre: [-4.6, -262], size: [6.5, 15], facing: [0, -300], weight: 1.4 },
      { centre: [1.5, -267.5], size: [9, 9], facing: [0, -300], weight: 1.4 },
      { centre: [-0.6, -274.6], size: [15, 6], facing: [0, -300], weight: 1.3 },
      { centre: [0, -283.4], size: [15, 3], facing: [0, -304], weight: 0.8 },
      { centre: [21, -236], size: [9, 9], facing: [-57, -229], weight: 0.6 },
      { centre: [22, -252], size: [7, 12], facing: [0, -300], weight: 0.7 }, { centre: [-20, -258], size: [8, 20], facing: [0, -300], weight: 0.7 },
      { centre: [17, -270], size: [14, 5], facing: [0, -300], weight: 0.7 }, { centre: [-36, -226], size: [16, 22], facing: [-57, -229], weight: 0.6 },
    ],
  },
];

export class People {
  readonly crowds: { crowd: Crowd; from: number; to: number }[] = [];

  async build(ctx: WorldContext, space: TokyoSpace, into: THREE.Group): Promise<Vapour[]> {
    const breath: Vapour[] = [];
    const random = rng(3);
    for (const [i, part] of PARTS.entries()) {
      const crowd = await Crowd.create({
        seed: 100 + i,
        count: part.count,
        outfit: 'winter',
        hoods: 0.2,
        // dark winter coats, a few camel, red and white ones between them
        colours: [0x15171c, 0x1b2030, 0x23262b, 0x2c2b2a, 0x141a28, 0x3a2f26, 0x7b5f42, 0x8d877c, 0x5a1a1e, 0x25382f, 0x40485a, 0xb9b2a4],
        phones: 0.24,
        sparklers: 0,
        ...(part.paths ? { paths: part.paths } : {}),
        ...(part.areas ? { areas: part.areas } : {}),
        ground: groundAt,
        snow: 0.16,
        level: ctx.gpu.level,
        lighting: { lightsNode: space.lightsNode, light: ({ albedo }) => space.warmOn(albedo) },
        shadows: false,
        calm: ctx.reducedMotion,
        breathe: ctx.breathe,
      });
      for (const p of crowd.people) if (!p.lane && random() < 0.28) breath.push({ x: p.x + Math.sin(p.yaw) * 0.16, y: p.ground + 1.52 * p.scale, z: p.z + Math.cos(p.yaw) * 0.16, kind: 0 });
      crowd.group.visible = false;
      into.add(crowd.group);
      this.crowds.push({ crowd, from: part.from, to: part.to });
      await ctx.breathe();
    }
    return breath;
  }
  /** Moves and draws the stretches you can see: the one you are in, those ahead, and the next one behind. */
  update(dt: number, time: number, eye: THREE.Vector3, cheer: number, from: THREE.Vector3, calm: boolean, all: boolean): void {
    for (const { crowd, from: a, to: b } of this.crowds) {
      const gap = eye.z > a ? eye.z - a : eye.z < b ? b - eye.z : 0;
      const seen = all || gap < (eye.z > a ? 72 : 34);
      crowd.group.visible = seen;
      if (!seen) continue;
      crowd.calm = calm;
      crowd.cheer = cheer;
      crowd.cheerFrom.copy(from);
      crowd.update(dt, time, eye);
    }
  }
  dispose(): void {
    for (const c of this.crowds) c.crowd.dispose();
  }
}
