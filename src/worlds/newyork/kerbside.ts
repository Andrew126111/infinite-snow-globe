import { smoothstep } from '../../core/math';
import { noiseAt } from '../../materials/noise';
import { CROSSING } from '../street/buildings';
import { STREET } from '../street/space';

/**
 * Who gets the parking lane. Pens full of people reach out into the road, as the police really do it
 * for New Year; between them are gaps with taxis, food carts and forgotten cars.
 */
export interface Section { side: -1 | 1; from: number; to: number; kind: 'pen' | 'park' }

const row = (side: -1 | 1, from: number, list: readonly (readonly [Section['kind'], number])[]): Section[] => {
  let z = from;
  return list.map(([kind, to]) => {
    const s = { side, from: z, to, kind };
    z = to;
    return s;
  });
};
export const SECTIONS: readonly Section[] = [
  ...row(-1, 22, [['park', 10], ['pen', -7], ['park', -16], ['pen', -33], ['park', -42], ['pen', -59]]),
  ...row(1, 22, [['pen', 5], ['park', -4], ['pen', -23], ['park', -32.5], ['pen', -50], ['park', -59]]),
  ...row(-1, CROSSING.z - 12, [['park', -108], ['pen', -124], ['park', -138]]),
  ...row(1, CROSSING.z - 12, [['park', -112], ['pen', -138]]),
];
/** From here to the tower the whole road belongs to the people. */
export const SQUARE = { from: -139, to: -172 } as const;

/** Distance of the barricades from the middle of the road: round the pens, or along the kerb. */
export const FENCE = { pen: 3.86, park: STREET.road + 0.36 } as const;

export const penAt = (side: number, z: number, margin = 0): boolean => SECTIONS.some((s) => s.kind === 'pen' && s.side === side && z < s.from + margin && z > s.to - margin);
/** Nobody parks inside a pen or on the square. */
export const parkingAllowed = (side: number, z: number): boolean => !penAt(side, z, 2.6) && !(z < SQUARE.from + 3 && z > SQUARE.to - 12);

/** Height of the snow, metres, without ruts and footprints. The ground mesh uses it too, see `surfaceAt` in ground.ts. */
export function groundAt(x: number, z: number): number {
  const ax = Math.abs(x);
  const lump = noiseAt(x * 0.043, z * 0.043)[0];
  const fine = noiseAt(x * 0.21, z * 0.21)[1];
  const cross = 1 - smoothstep(CROSSING.half, CROSSING.half - 1.4, Math.abs(z - CROSSING.z));
  const bank = smoothstep(1, 0, Math.abs(ax - 4.75)) * (lump * 0.75 + 0.05) * 0.62;
  const walk = ax >= STREET.road ? STREET.kerb : 0;
  const drift = smoothstep(STREET.front - 1.1, STREET.front - 0.1, ax) * lump * 0.35;
  return Math.max(bank, walk) * cross + drift * cross + fine * 0.05;
}
