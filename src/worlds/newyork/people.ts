import type * as THREE from 'three/webgpu';
import type { QualityLevel } from '../../config';
import { type N, length, max, step, vec3 } from '../../core/tsl';
import { Crowd, type CrowdOptions } from '../crowd/crowd';
import type { StandingArea } from '../crowd/cast';
import type { SoundCue, Tap } from '../types';
import type { StreetPlan } from '../street/buildings';
import { type StreetSpace, TOWER } from '../street/space';
import { FENCE, groundAt, SECTIONS, SQUARE } from './kerbside';
import { STAGE } from './traffic';

/** One part of the crowd and the camera positions (z) from which it is drawn. */
interface Block { crowd: Crowd; from: number; to: number; inGlobe: boolean }

const facing = [0, TOWER.z] as const;
const pens = (from: number, to: number, weight = 1): StandingArea[] =>
  SECTIONS.filter((s) => s.kind === 'pen' && s.from <= from && s.to >= to).map((s) => ({ centre: [s.side * 4.86, (s.from + s.to) / 2], size: [1.3, s.from - s.to - 1], facing, weight }));
/** Up the pavement and back again in a thin loop, so nobody has to appear or vanish. */
const stroll = (from: number, to: number): CrowdOptions['paths'] => [-1, 1].map((side) => ({ points: [[side * 6.75, from], [side * 6.75, to], [side * 7.2, to], [side * 7.2, from]], width: 0.4, closed: true }));

/**
 * Everybody in New York tonight. The street is long and only one stretch of it is in view, so there
 * is a crowd for each stretch, and the ones behind you rest.
 */
export class People {
  private constructor(private readonly blocks: readonly Block[]) {}

  static async create(space: StreetSpace, level: QualityLevel, plan: StreetPlan, scene: THREE.Object3D, breathe: () => Promise<void>): Promise<People> {
    /** Whoever stands beyond the edge of the globe waits under the snow and comes up with the houses. */
    const position = (p: N): N => {
      const up = space.grown(length(p.xz)).toVar();
      // not there yet: folded into one point under the road, where nothing is drawn
      return space.bendPoint(vec3(p.x, max(p.y.sub(up.oneMinus().mul(2.6)), -2), p.z).mul(step(0.001, up)).sub(vec3(0, step(up, 0.001).mul(2), 0)));
    };
    const share = { low: 0.4, medium: 1, high: 1.35 }[level];
    const make = async (seed: number, count: number, o: Pick<CrowdOptions, 'areas' | 'paths'> & Partial<CrowdOptions>): Promise<Crowd> => {
      const crowd = await Crowd.create({
        seed, count: Math.round(count * share), level, outfit: 'winter', breathe, ground: groundAt, phones: 0.2, sparklers: 0.11, hoods: 0.3, snow: 0.7,
        lighting: {
          light: ({ albedo, roughness }) => space.lamps(albedo, roughness),
          lightsNode: space.lightsNode,
          bend: { position, normal: (n, p) => space.bendDir(n, p), flat: space.flat, point: (p) => space.bendCpu(p) },
        },
        ...o,
      });
      await breathe();
      return crowd;
    };
    // a landing of a fire escape is only as wide as the grating, so everybody there has a fixed floor
    const landings = plan.landings.filter((l) => l.z < 24 && l.z > TOWER.z + 20);
    const floor = (x: number, z: number): number => landings.find((l) => l.side === Math.sign(x) && Math.abs(l.z - z) < 1.6)?.y ?? groundAt(x, z);
    const square = (x: number, width: number, weight: number): StandingArea => ({ centre: [x, (SQUARE.from + SQUARE.to) / 2 - 0.6], size: [width, SQUARE.from - SQUARE.to - 1], facing, weight });
    const uniform = [0x10172a, 0x0d1322, 0x141b30];
    const guard = (side: number, z: number): StandingArea => ({ centre: [side * (FENCE.pen - 0.75), z], size: [0.3, 0.5], facing: [side * 9, z], weight: 1 });

    const blocks: Block[] = [
      { crowd: await make(31, 220, { areas: pens(22, -24), paths: stroll(22, -23) }), from: 99, to: -34, inGlobe: true },
      { crowd: await make(32, 190, { areas: pens(-15, -60), paths: stroll(-25, -59) }), from: 99, to: -70, inGlobe: false },
      { crowd: await make(33, 130, { areas: pens(-90, -139) }), from: -45, to: -999, inGlobe: false },
      { crowd: await make(34, 220, { areas: [square(0, 10.2, 1), square(-6.9, 0.9, 0.7), square(6.9, 0.9, 0.7)], phones: 0.26, sparklers: 0.14 }), from: -35, to: -999, inGlobe: false },
      { crowd: await make(35, 22, { areas: [guard(-1, -20), guard(1, -14), guard(-1, -52), guard(1, -44), guard(-1, -119), guard(1, -126), guard(-1, -136.6), guard(1, -136.2), { centre: [0, STAGE.z], size: [6, 2.4], weight: 0.12 }], colours: uniform, phones: 0, sparklers: 0, hoods: 0, snow: 0.3, ground: (x, z) => (z < STAGE.z + 2.4 ? STAGE.height + 0.03 : groundAt(x, z)) }), from: 99, to: -999, inGlobe: false },
      { crowd: await make(36, 44, { areas: landings.map((l) => ({ centre: [l.side * 8.05, l.z], size: [0.4, 1.3], facing })), ground: floor, sparklers: 0.2 }), from: 99, to: -999, inGlobe: false },
    ];
    for (const b of blocks) scene.add(b.crowd.group);
    return new People(blocks);
  }

  update(dt: number, time: number, eye: THREE.Vector3, presence: number, cheer: number, calm: boolean): void {
    for (const { crowd, from, to, inGlobe } of this.blocks) {
      const seen = presence <= 0 ? inGlobe : eye.z < from && eye.z > to;
      crowd.group.visible = seen;
      crowd.cheer = cheer;
      crowd.calm = calm;
      if (seen) crowd.update(dt, time, eye);
    }
  }
  /** The next cheer starts here and runs through everybody. */
  cheerFrom(z: number): void {
    for (const { crowd } of this.blocks) crowd.cheerFrom.set(0, 0, z);
  }
  tap(t: Tap, cue?: SoundCue): boolean {
    return this.blocks.some(({ crowd }) => crowd.group.visible && crowd.tap(t, cue));
  }
  find(t: Tap): boolean {
    return this.blocks.some(({ crowd }) => crowd.group.visible && crowd.find(t));
  }
  dispose(): void {
    for (const { crowd } of this.blocks) crowd.dispose();
  }
}
