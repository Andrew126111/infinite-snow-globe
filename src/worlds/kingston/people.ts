import type * as THREE from 'three/webgpu';
import type { QualityLevel } from '../../config';
import type { N } from '../../core/tsl';
import type { Person, StandingArea, WalkingPath } from '../crowd/cast';
import { Crowd, type CrowdOptions } from '../crowd/crowd';
import type { SoundCue, Tap } from '../types';
import { groundAt, STAND, TOWER } from './plan';
import type { CampusSpace } from './space';

/** One part of the crowd and the camera positions (x) between which it is drawn. */
interface Block { crowd: Crowd; from: number; to: number }

/** Up one line and back along the other, so nobody has to appear or vanish. */
const loop = (x0: number, x1: number, z0: number, z1: number, weight: number): WalkingPath => ({ points: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], width: 0.8, closed: true, weight });
const area = (x: number, z: number, w: number, d: number, facing: readonly [number, number], weight = 1): StandingArea => ({ centre: [x, z], size: [w, d], facing, weight });

/**
 * Everybody on the avenue tonight. The street is long and you only ever see one stretch of it, so there
 * is a crowd for each stretch, and the ones behind you rest. The camera walks at z = 13 to 15; the road
 * is kept clear from z = 9 on until it climbs, so nobody is ever closer than about six metres.
 */
export class People {
  private constructor(private readonly blocks: readonly Block[]) {}

  static async create(space: CampusSpace, level: QualityLevel, breathe: () => Promise<void>): Promise<People> {
    const clock: [number, number] = [TOWER.x + 6, TOWER.z - 16];
    const make = (seed: number, count: number, o: Pick<CrowdOptions, 'areas' | 'paths'> & Partial<CrowdOptions>): Promise<Crowd> =>
      Crowd.create({
        seed, level, outfit: 'winter', snow: 0.5, phones: 0.18, sparklers: 0.18, breathe,
        count: Math.round(count * { low: 0.36, medium: 0.7, high: 1 }[level]),
        ground: (x, z) => groundAt(x, z).y,
        lighting: { light: ({ albedo }: { albedo: N }) => space.matt(albedo), lightsNode: space.lightsNode, bend: { position: (p: N) => space.risen(p), point: (p: THREE.Vector3) => p } },
        ...o,
      });
    const blocks: Block[] = [
      // the corner by the library, and whoever is waiting for the bus
      {
        from: 99, to: -30,
        crowd: await make(1994, 170, {
          sparklers: 0.14,
          paths: [loop(-7, 70, 2.6, 4.4, 2.2), loop(-6, 60, 19.6, 21.2, 1), loop(-8.6, -7, -60, -1, 1.2), loop(-7.6, -6, 4, 20.5, 1.5), loop(-28, -8, -0.6, 1.1, 1.6), loop(-28.6, -27, 0, 22, 0.8)],
          areas: [{ ...area(3.5, 1, 9, 5, [-10, 12], 3), round: true }, area(15, 1.5, 9, 5, [14, -8], 2), area(-3.5, -10, 6, 9, [6, -6], 2), area(31, 4.6, 12, 2.6, [27, 10], 1.6)],
        }),
      },
      // Dunning Hall and Douglas Library: on both pavements and, tonight, in the road
      {
        from: 99, to: -100,
        crowd: await make(1960, 230, {
          paths: [loop(-31, -112, 2.5, 4.1, 1.7), loop(-32, -112, 21, 22.2, 1.6), loop(-34, -114, 7.9, 8.9, 2)],
          areas: [area(-36, 21.4, 8, 3, [-40, 12]), area(-34.5, 2.6, 6, 4, [-60, 10], 1.6), area(-57, 21.6, 9, 3, [-57, 28], 1.8), area(-52, 3, 10, 3.6, [-54, 12]), area(-72, 3, 9, 4, [-80, -10], 1.6), area(-84, 3.2, 8, 4, [-100, 12], 1.8), area(-92, 21.8, 11, 3, [-120, 10], 1.6), area(-101, 3, 12, 4, [-150, 14], 1.6), area(-76, 7.9, 7, 1.4, [-120, 12], 1.5), area(-60, 7.9, 5, 1.4, [-120, 12], 1.5)],
        }),
      },
      // Richardson and Ontario Hall
      {
        from: -8, to: -186,
        crowd: await make(1903, 230, {
          paths: [loop(-114, -192, 2.5, 4.1, 1.6), loop(-114, -188, 21, 22.2, 1.6), loop(-117, -196, 7.9, 8.9, 2)],
          areas: [area(-118, 2.8, 10, 4, clock, 1.5), area(-130, 21.6, 14, 3.2, clock, 1.6), area(-138, 3, 10, 4, clock, 1.5), area(-152, 21.8, 14, 3.2, clock, 1.8), area(-160, 3, 14, 4, clock, 1.8), area(-174, 22, 12, 4, clock, 2), area(-181, 3, 12, 4, clock, 2), area(-140, 7.9, 9, 1.4, clock, 1.5), area(-166, 7.9, 10, 1.4, clock, 1.8)],
        }),
      },
      // Both sides of the last stretch, shoulder to shoulder, and the queue for hot chocolate
      {
        from: -48, to: -999,
        crowd: await make(1905, 285, {
          sparklers: 0.24,
          areas: [area(-209, 4.4, 38, 5.6, clock, 1.1), area(-216, 22.8, 28, 4.6, clock, 1.3), area(STAND.x, 21.8, 8, 3.2, [STAND.x, STAND.z], 1.3)],
        }),
      },
      // and right across the street in front of the tower
      {
        from: -84, to: -999,
        crowd: await make(1841, 300, { sparklers: 0.26, areas: [area(-246, 14, 17, 19, clock), area(-234.5, 24.5, 9, 6, clock, 0.9)] }),
      },
      // on the far side of the tower, seen from the belfry: the way down to the lake
      {
        from: -238, to: -999,
        crowd: await make(2027, 190, {
          sparklers: 0.3,
          paths: [loop(-262, -350, 2.6, 4.2, 1), loop(-262, -350, 20.8, 22, 1)],
          areas: [area(-272, 12, 26, 8, clock, 2.2), area(-300, 12, 22, 7, clock, 1), area(-275, 25.5, 22, 5, clock, 1.6), area(-296, -3.5, 30, 6, clock, 0.9), area(-322, 26, 18, 6, clock, 0.6)],
        }),
      },
    ];
    return new People(blocks);
  }

  get groups(): THREE.Object3D[] {
    return this.blocks.map((b) => b.crowd.group);
  }
  /** Those who are nearest to the camera, for their breath. */
  near(x: number): readonly Person[] {
    const by = this.blocks.filter((b) => b.crowd.group.visible);
    return (x > -28 ? by.slice(0, 2) : by.slice(0, 3)).flatMap((b) => b.crowd.people);
  }
  /** @param upstairs you bend over the globe in the belfry, where the street is out of sight */
  update(dt: number, time: number, eye: THREE.Vector3, inGlobe: boolean, cheer: number, calm: boolean, upstairs: boolean): void {
    this.blocks.forEach(({ crowd, from, to }, i) => {
      const seen = inGlobe ? i === 0 : !upstairs && eye.x < from && eye.x > to;
      crowd.group.visible = seen;
      if (!seen) return;
      crowd.calm = calm;
      crowd.cheerFrom.set(TOWER.x + 20, 0, 20);
      crowd.cheer = cheer;
      crowd.update(dt, time, eye);
    });
  }
  tap(t: Tap, cue?: SoundCue): boolean {
    return this.blocks.some(({ crowd }) => crowd.group.visible && crowd.tap(t, cue));
  }
  find(t: Tap): boolean {
    return this.blocks.some(({ crowd }) => crowd.group.visible && crowd.find(t) !== null);
  }
  dispose(): void {
    for (const { crowd } of this.blocks) crowd.dispose();
  }
}
