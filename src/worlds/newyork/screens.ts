import { type Advert } from './adverts';
import { frontAt, ROOF, STREETS, TIMES } from './plan';

/**
 * A screen follows a line on the plan, so it can run round a corner or along a curve.
 * Seen from the front its first point is on the left.
 */
export interface Screen {
  path: readonly (readonly [x: number, z: number])[];
  y0: number;
  y1: number;
  shows: readonly [Advert, Advert];
  /** what it turns to at midnight */
  party: Advert;
  power: number;
  /** part of the model in the globe */
  core: boolean;
  /** hangs on the tower */
  tower: boolean;
}

export const lengthOf = (s: Pick<Screen, 'path'>): number => s.path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - s.path[i]![0], p[1] - s.path[i]![1]), 0);

const PROUD = 0.55; // how far they stand off the wall

export function planScreens(): Screen[] {
  const out: Screen[] = [];
  let n = 0;
  const add = (path: Screen['path'], y0: number, y1: number, a: Advert, b: Advert, o: Partial<Screen> = {}): void => {
    const shape = lengthOf({ path }) / (y1 - y0);
    const party: Advert = shape > 4.5 ? 'bandyear' : shape < 0.85 ? (n % 4 === 3 ? a : 'cheers') : (['midnight', 'toast', b, 'midnight'] as const)[n % 4]!;
    n++;
    out.push({ path, y0, y1, shows: [a, b], party, power: 1, core: path.every((p) => p[1] > -20), tower: false, ...o });
  };
  const at = (side: number, z: number, out = PROUD): readonly [number, number] => [side * (frontAt(z) - out), z];
  /** along the front of the houses */
  const flat = (side: -1 | 1, z1: number, z0: number, y0: number, y1: number, a: Advert, b: Advert, off = PROUD): void =>
    add(side > 0 ? [at(1, z0, off), at(1, z1, off)] : [at(-1, z1, off), at(-1, z0, off)], y0, y1, a, b);
  /** round the north corner of a block: this is the side you walk towards */
  const corner = (side: -1 | 1, z1: number, along: number, back: number, y0: number, y1: number, a: Advert, b: Advert): void => {
    const [x] = at(side, z1);
    const bow = 1.6;
    const z = z1 + PROUD;
    // a rounded corner, as the newer screens have
    const round = [0, 0.33, 0.67, 1].map((k) => (k * Math.PI) / 2);
    const cx = side * (Math.abs(x) + bow);
    const arc = round.map((q): readonly [number, number] => [cx - side * Math.cos(q) * bow, z - bow + Math.sin(q) * bow]);
    const path = [at(side, z1 - along), ...arc, [side * (Math.abs(x) + back), z] as const];
    add(side > 0 ? path : path.reverse(), y0, y1, a, b);
  };
  /** a sign that sticks out over the pavement and faces up the square */
  const blade = (side: -1 | 1, z: number, w: number, y0: number, y1: number, a: Advert, b: Advert): void => {
    const x = frontAt(z) - 0.8;
    add(side > 0 ? [[x - w, z], [x, z]] : [[-x, z], [-x + w, z]], y0, y1, a, b);
  };

  // right, 47th to 46th: a pile of screens on the roofs of the little theatre houses
  corner(1, 30.5, 9, 8, 7, 14, 'orchard', 'coats');
  flat(1, 14.4, 0.6, 6.4, 13.2, 'glass', 'tide');
  flat(1, 14, 1, 15, 32, 'reef', 'dunes', 1.2);
  flat(1, -0.8, -14.6, 6.2, 15.6, 'moon', 'kingston');
  blade(1, -0.4, 4.2, 7, 21, 'umbrella', 'swan');
  // 46th to 45th: the widest screen of the square goes round the corner of the great hotel
  corner(1, -26.5, 40, 13, 9.5, 25.5, 'harbour', 'airways');
  flat(1, -30, -72, 5.9, 9.2, 'bandaurora', 'bandnews');
  blade(1, -50, 4.2, 27.5, 40, 'silk', 'dunes');
  // 45th to 44th
  corner(1, -85.5, 13, 14, 9, 23, 'comet', 'skates');
  flat(1, -101, -116, 7, 14.6, 'coats', 'books');
  flat(1, -101, -116, 15.1, 22.6, 'glass', 'harbour');
  blade(1, -117.5, 4, 7.5, 21, 'lasttaxi', 'solstice');
  flat(1, -119, -131.5, 7, 15, 'pretzel', 'cocoa');
  flat(1, -87, -131, 25.2, 29.5, 'bandnews', 'bandaurora', 1);
  // 44th to 43rd
  corner(1, -143.5, 10, 9, 7, 13.5, 'letters', 'moon');
  blade(1, -156, 3.6, 7.5, 20, 'lantern', 'watch');
  flat(1, -160, -176, 8, 17, 'kingston', 'glass');
  flat(1, -179, -189, 8, 22, 'watch', 'dunes');
  // 43rd to 42nd
  corner(1, -201.5, 22, 17, 9, 29, 'airways', 'harbour');
  corner(1, -201.5, 10, 9, 33, 62, 'silk', 'fern');
  flat(1, -226, -250, 8, 24, 'cocoa', 'comet');

  // left, 47th to 46th: one tall wall of light up the corner
  corner(-1, 30.5, 12, 10, 6.6, 26, 'skates', 'orchard');
  flat(-1, 8.6, -3.6, 6.4, 13.6, 'books', 'toast');
  flat(-1, 8, -3, 17.4, 31, 'solstice', 'dunes', 1.2);
  flat(-1, -4.6, -15, 5.9, 11.6, 'pretzel', 'moon');
  blade(-1, 8.8, 4.7, 7, 22, 'lasttaxi', 'fern');
  // 46th to 45th
  corner(-1, -26.5, 12, 9, 6.6, 12.4, 'letters', 'kingston');
  flat(-1, -27.5, -39.4, 14.6, 31, 'lantern', 'records', 1);
  corner(-1, -40, 24, 5, 14, 27, 'harbour', 'coats');
  blade(-1, -41, 5, 15, 31, 'swan', 'reef');
  flat(-1, -42, -73, 7, 12.4, 'bandtickets', 'bandaurora');
  // 45th to 44th
  corner(-1, -85.5, 17, 13, 7.2, 20, 'airways', 'comet');
  blade(-1, -104, 4.7, 8, 23, 'records', 'silk');
  flat(-1, -106, -131, 7, 21, 'skates', 'tide');
  corner(-1, -104.5, 20, 3, 22.4, 25.6, 'bandnews', 'bandtickets');
  // 44th to 43rd: the bar is on this roof, so nothing stands in front of it
  corner(-1, ROOF.z1, 22, 10, 7.4, 17.6, 'cocoa', 'moon');
  flat(-1, -170, -189, 8, 22, 'kingston', 'airways');
  blade(-1, -169.4, 3.4, 8, 19, 'umbrella', 'lantern');
  // 43rd to 42nd: a round tower of light on the corner
  corner(-1, -201.5, 20, 16, 9, 31, 'comet', 'glass');
  corner(-1, -201.5, 13, 14, 35, 74, 'dunes', 'swan');
  flat(-1, -224, -250, 8, 26, 'coats', 'pretzel');

  // the last blocks close the view on both sides of the tower
  corner(1, STREETS.s42 - 6, 20, 14, 10, 32, 'toast', 'skates');
  corner(-1, STREETS.s42 - 6, 20, 14, 10, 29, 'orchard', 'airways');

  // One Times Square: its narrow front is nothing but screens. The countdown has the gap between the first two.
  const front = TIMES.front + 0.4;
  const half = TIMES.w / 2 - 0.35;
  const tower = (y0: number, y1: number, a: Advert, b: Advert, party: Advert): void => add([[-half, front], [half, front]], y0, y1, a, b, { party, tower: true, power: 1.1 });
  tower(13.4, 18.6, 'airways', 'letters', 'midnight');
  tower(26.4, 43.6, 'umbrella', 'silk', 'cheers');
  tower(44.2, 49.4, 'glass', 'comet', 'toast');
  tower(50, 66, 'lasttaxi', 'swan', 'cheers');
  tower(66.6, 71.8, 'tide', 'harbour', 'midnight');
  // and both flanks, which get wider towards the back
  const flank = (side: -1 | 1, k0: number, k1: number, y0: number, y1: number, a: Advert, b: Advert): void => {
    const p = (k: number): readonly [number, number] => [side * ((TIMES.w + (TIMES.wBack - TIMES.w) * k) / 2 + 0.4), TIMES.front + (TIMES.back - TIMES.front) * k];
    add(side > 0 ? [p(k1), p(k0)] : [p(k0), p(k1)], y0, y1, a, b, { tower: true });
  };
  flank(-1, 0.05, 0.4, 16, 38, 'reef', 'solstice');
  flank(1, 0.05, 0.4, 16, 38, 'watch', 'records');
  flank(-1, 0.05, 0.5, 40, 52, 'moon', 'kingston');
  flank(1, 0.05, 0.5, 40, 52, 'books', 'orchard');
  return out;
}
