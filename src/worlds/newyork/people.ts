import type * as THREE from 'three/webgpu';
import type { QualityLevel } from '../../config';
import { type N, length, max, step, vec3 } from '../../core/tsl';
import { Crowd, type CrowdOptions } from '../crowd/crowd';
import type { StandingArea } from '../crowd/cast';
import type { SoundCue, Tap } from '../types';
import { CLOSED, frontAt, groundAt, LANE, penFrom, PENS, ROOF, STEPS, TIMES } from './plan';
import type { SquareSpace } from './space';
import { FRONT_ROWS, Throng } from './throng';
import { STAGE } from './traffic';

/** One part of the crowd and the camera positions (z) from which it is drawn. */
interface Block { crowd: Crowd; from: number; to: number; inGlobe: boolean }

const facing = [0, TIMES.front] as const;
/** the first rows behind the barriers */
const rows = (from: number, to: number): StandingArea[] =>
  PENS.filter((p) => p.from <= from && p.to >= to).map((p) => {
    const mid = (p.from + p.to) / 2;
    return { centre: [p.side * (penFrom(mid) + 0.35 + FRONT_ROWS / 2), mid], size: [FRONT_ROWS - 0.6, p.from - p.to - 1], facing, weight: p.from - p.to };
  });
/** along the houses and back again in a thin loop, so nobody has to appear or vanish */
const stroll = (from: number, to: number): CrowdOptions['paths'] => ([-1, 1] as const).map((side) => ({ points: [[from, 2.2], [to, 2.2], [to, 2.9], [from, 2.9]].map(([z, d]) => [side * (frontAt(z!) - d!), z!] as const), width: 0.4, closed: true, weight: 0.12 }));

/**
 * Everybody in New York tonight. Detailed people stand at the barriers, one crowd for each stretch of
 * the square, and the ones behind you rest. Behind them stands the throng.
 */
export class People {
  private constructor(private readonly blocks: readonly Block[], readonly throng: Throng) {}

  static async create(space: SquareSpace, level: QualityLevel, scene: THREE.Object3D, breathe: () => Promise<void>): Promise<People> {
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
    const uniform = [0x10172a, 0x0d1322, 0x141b30];
    const guard = (side: number, z: number): StandingArea => ({ centre: [side * (LANE - 1), z], size: [0.4, 0.8], facing: [side * 9, z], weight: 1 });
    const stairs = (STEPS.half + STEPS.aisle) / 2;
    const blocks: Block[] = [
      // on the red steps, left and right of the gap
      { crowd: await make(30, 110, { areas: [-1, 1].map((s) => ({ centre: [s * stairs, (STEPS.top + STEPS.bottom) / 2], size: [STEPS.half - STEPS.aisle - 0.8, STEPS.top - STEPS.bottom - 0.6], facing })), phones: 0.3 }), from: 99, to: -14, inGlobe: true },
      { crowd: await make(31, 120, { areas: rows(12, -14) }), from: 99, to: -22, inGlobe: true },
      { crowd: await make(32, 210, { areas: rows(-29, -73), paths: stroll(-30, -72) }), from: 6, to: -82, inGlobe: false },
      { crowd: await make(33, 150, { areas: rows(-87, -131), paths: stroll(-88, -130) }), from: -40, to: -124.5, inGlobe: false },
      { crowd: await make(34, 165, { areas: [...rows(-145, -188), { centre: [0, CLOSED.from - 3.2], size: [LANE * 2 - 0.8, 5.4], facing, weight: 40 }], phones: 0.26, sparklers: 0.14 }), from: -78, to: -999, inGlobe: false },
      { crowd: await make(35, 24, { areas: [guard(-1, -16), guard(1, -25), guard(-1, -51.5), guard(1, -52), guard(-1, -83), guard(1, -109), guard(-1, -132.5), guard(1, -134), guard(-1, -166.5), { centre: [0, STAGE.z], size: [6, 2.4], weight: 0.3 }], colours: uniform, phones: 0, sparklers: 0, hoods: 0 }), from: 99, to: -999, inGlobe: false },
      // guests of the bar, at the railing, looking at the ball
      { crowd: await make(36, 9, { areas: [{ centre: [ROOF.side * (frontAt(-165) + 5.5), -165.4], size: [8, 2.6], facing }], ground: () => ROOF.y, sparklers: 0.3 }), from: -60, to: -999, inGlobe: false },
    ];
    const throng = await Throng.create(space, { low: 0.45, medium: 0.9, high: 1.3 }[level]);
    scene.add(throng.group);
    for (const b of blocks) scene.add(b.crowd.group);
    return new People(blocks, throng);
  }

  update(dt: number, time: number, eye: THREE.Vector3, presence: number, cheer: number, calm: boolean): void {
    this.throng.group.visible = true;
    this.throng.update(eye.z, presence, cheer);
    for (const { crowd, from, to, inGlobe } of this.blocks) {
      const seen = presence < 1 ? inGlobe : eye.z < from && eye.z > to;
      crowd.group.visible = seen;
      crowd.cheer = cheer;
      crowd.calm = calm;
      if (seen) crowd.update(dt, time, eye);
    }
  }
  /** The next cheer starts here and runs through everybody. */
  cheerFrom(z: number): void {
    this.throng.cheerFrom(z);
    for (const { crowd } of this.blocks) crowd.cheerFrom.set(0, 0, z);
  }
  /** at the table nobody sees the street under the roof's edge */
  hide(): void {
    this.throng.group.visible = false;
    for (const { crowd } of this.blocks.slice(0, -1)) crowd.group.visible = false;
  }
  tap(t: Tap, cue?: SoundCue): boolean {
    return this.blocks.some(({ crowd }) => crowd.group.visible && crowd.tap(t, cue));
  }
  find(t: Tap): boolean {
    return this.blocks.some(({ crowd }) => crowd.group.visible && crowd.find(t));
  }
  dispose(): void {
    this.throng.dispose();
    for (const { crowd } of this.blocks) crowd.dispose();
  }
}
