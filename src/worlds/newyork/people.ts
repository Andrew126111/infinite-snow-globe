import type { QualityLevel } from '../../config';
import { smoothstep } from '../../core/math';
import { type N, length, max, step, vec3 } from '../../core/tsl';
import { Crowd } from '../crowd/crowd';
import { CROSSING } from '../street/buildings';
import { STREET, type StreetSpace, TOWER } from '../street/space';

/** Top of the trodden snow on a pavement, metres: the same shape as `snowHeight` in ground.ts, without its small lumps. */
export const pavement = (x: number): number => STREET.kerb + 0.015 + 0.16 * smoothstep(STREET.front - 1.1, STREET.front - 0.1, Math.abs(x));

/**
 * Where they stand, out of the way of lamp posts, trees and shop windows: behind the barricades on
 * both sides. They are thickest where you walk at eye height, and again under the tower. Behind them
 * a line of people is still looking for a place.
 */
const FROM = 24;
const NEAR_END = CROSSING.z + CROSSING.half + 5;
const FAR = [CROSSING.z - CROSSING.half - 48, TOWER.z + 18] as const;
const strip = (side: number, from: number, to: number, weight: number) => ({ centre: [side * 6.65, (from + to) / 2] as const, size: [1.15, from - to] as const, facing: [0, TOWER.z] as const, weight });

export function people(space: StreetSpace, level: QualityLevel, count: number, breathe: () => Promise<void>): Promise<Crowd> {
  /** Waits under the snow beyond the edge of the globe and comes up with the houses. */
  const position = (p: N): N => {
    const up = space.grown(length(p.xz)).toVar();
    // whoever is not there yet folds into one point under the road, where nothing is drawn
    return space.bendPoint(vec3(p.x, max(p.y.sub(up.oneMinus().mul(2.6)), -2), p.z).mul(step(0.001, up)).sub(vec3(0, step(up, 0.001).mul(2), 0)));
  };
  return Crowd.create({
    seed: 31, count, level, outfit: 'winter', breathe,
    areas: [-1, 1].flatMap((side) => [strip(side, FROM - 4, NEAR_END, 1), strip(side, FAR[0], FAR[1], 1.7)]),
    // a thin loop: down the pavement and back, so nobody has to appear or vanish
    paths: [-1, 1].map((side) => ({ points: [[side * 7.75, FROM], [side * 7.75, NEAR_END], [side * 8.15, NEAR_END], [side * 8.15, FROM]] as const, width: 0.4, closed: true })),
    ground: pavement,
    phones: 0.2, sparklers: 0.13, hoods: 0.3, snow: 0.7,
    lighting: {
      light: ({ albedo, roughness }) => space.lamps(albedo, roughness),
      lightsNode: space.lightsNode,
      bend: { position, normal: (n, p) => space.bendDir(n, p), flat: space.flat, point: (p) => space.bendCpu(p) },
    },
  });
}
