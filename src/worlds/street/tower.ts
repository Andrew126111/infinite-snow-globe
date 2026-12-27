import { rng } from '../../core/math';
import { breathe } from '../../core/slices';
import type { MaterialKey } from './buildings';
import type { Mesher } from './mesher';
import { TOWER } from './space';
import { GLYPH, lampWidth } from '../newyork/font';

type V3 = [number, number, number];
/** Heights in metres. It must stay well under 74, or it would touch the pavement when the street folds over. */
const H = { base: 9, band: 10.7, shaft: 44, crown: 46.8, mast: 58.6 } as const;
/** the countdown board, in lamps */
const BOARD = { w: 62, h: 34, lamp: 0.134, y: 19.6 } as const;
const YEAR_Z = TOWER.z + TOWER.d * 0.3 + 0.35;
/** the year on the roof, seven feet high, dark until midnight */
const YEAR = { w: lampWidth('2027'), lamp: 0.305, y: H.crown + 0.35 } as const;

/**
 * A slim tower where the avenue splits, after One Times Square: its narrow front is one stack of
 * screens (see billboards.ts) with the countdown among them; on the roof stand the year and a mast
 * with a ball. About half as high as the real one, or it would hit the ground when the street folds.
 * It is made of the same materials as the houses, so it folds, snows in and lights up with them.
 */
export async function buildTower(get: (k: MaterialKey) => Mesher): Promise<void> {
  const random = rng(1904);
  const cz = TOWER.z;
  const faces = (w: number, d: number): { origin: V3; s: V3; o: V3; long: number }[] => [
    { origin: [-w / 2, 0, cz + d / 2], s: [1, 0, 0], o: [0, 0, 1], long: w },
    { origin: [w / 2, 0, cz + d / 2], s: [0, 0, -1], o: [1, 0, 0], long: d },
    { origin: [w / 2, 0, cz - d / 2], s: [-1, 0, 0], o: [0, 0, -1], long: w },
    { origin: [-w / 2, 0, cz - d / 2], s: [0, 0, 1], o: [-1, 0, 0], long: d },
  ];
  const aim = (f: { origin: V3; s: V3; o: V3 }): void => {
    for (const k of ['stone', 'glass', 'iron', 'snow'] as const) {
      const m = get(k);
      m.origin = f.origin;
      m.sDir = f.s;
      m.oDir = f.o;
      m.shade = 1;
    }
  };
  const stone = get('stone');
  const glass = get('glass');
  const iron = get('iron');
  const snow = get('snow');

  const windowBay = (s0: number, s1: number, y0: number, y1: number, inset: number, lit: number): void => {
    const D = 0.34;
    const a = s0 + inset;
    const b = s1 - inset;
    const lo = y0 + (y1 - y0) * 0.2;
    const hi = y1 - (y1 - y0) * 0.14;
    stone.wall(s0, a, y0, y1, 0);
    stone.wall(b, s1, y0, y1, 0);
    // the panels between the piers lie a little deeper, which draws long vertical lines
    stone.wall(a, b, y0, lo, -0.12, 0.85);
    stone.wall(a, b, hi, y1, -0.12, 0.85);
    stone.quad([a, y0, 0], [a, y0, -D], [a, y1, -D], [a, y1, 0], [1, 0, 0], [0, y0, D, y0, D, y1, 0, y1], [0.8, 0.5, 0.5, 0.8]);
    stone.quad([b, y0, 0], [b, y0, -D], [b, y1, -D], [b, y1, 0], [-1, 0, 0], [0, y0, D, y0, D, y1, 0, y1], [0.8, 0.5, 0.5, 0.8]);
    stone.quad([a, lo, -0.12], [b, lo, -0.12], [b, lo, -D], [a, lo, -D], [0, 1, 0], [a, 0, b, 0, b, D, a, D], [0.8, 0.8, 0.5, 0.5]);
    stone.quad([a, hi, -0.12], [b, hi, -0.12], [b, hi, -D], [a, hi, -D], [0, -1, 0], [a, 0, b, 0, b, D, a, D], [0.5, 0.5, 0.3, 0.3]);
    const w = b - a;
    glass.tag = [random(), lit, w, hi - lo];
    glass.quad([a, lo, -D], [b, lo, -D], [b, hi, -D], [a, hi, -D], [0, 0, 1], [-w / 2, 0, w / 2, 0, w / 2, hi - lo, -w / 2, hi - lo]);
    iron.box((a + b) / 2 - 0.03, (a + b) / 2 + 0.03, lo, hi, -D, -D + 0.06, 'ktb', 0.8);
    iron.box(a, b, (lo + hi) / 2 - 0.03, (lo + hi) / 2 + 0.03, -D, -D + 0.07, 'klr', 0.8);
    snow.snow(a, b, lo, -D + 0.05, -0.02, 0.07, random, 3);
  };
  const block = async (w: number, d: number, y0: number, y1: number, storeys: number, cornice: number, blind = false): Promise<void> => {
    for (const [k, f] of faces(w, d).entries()) {
      aim(f);
      if (blind && k === 0) {
        // behind the screens there is nothing but wall
        iron.wall(0, w, y0, y1, 0, 0.8);
        continue;
      }
      const bays = Math.max(2, Math.round(f.long / 2.25));
      const bw = f.long / bays;
      const h = (y1 - y0) / storeys;
      for (let j = 0; j < storeys; j++) for (let i = 0; i < bays; i++) windowBay(i * bw, (i + 1) * bw, y0 + j * h, y0 + (j + 1) * h, bw * 0.24, random() < 0.42 ? 0.6 + random() * 0.6 : 0);
      // finials on the piers and a cornice under them
      stone.moulding(-cornice, f.long + cornice, y1 - 0.9, 0, [[0, 0], [0.12, 0.1], [0.14, 0.35], [cornice, 0.6], [cornice, 0.85], [0, 0.9]]);
      snow.snow(-cornice + 0.02, f.long + cornice - 0.02, y1, 0, cornice - 0.02, 0.14, random, 3);
      for (let i = 0; i <= bays; i++) stone.box(i * bw - 0.16, i * bw + 0.16, y1, y1 + 0.75, -0.34, 0.02, 'b');
      await breathe();
    }
    aim({ origin: [-w / 2, 0, cz + d / 2], s: [1, 0, 0], o: [0, 0, 1] });
    snow.snow(0.1, w - 0.1, y1 - 0.02, -d + 0.1, -0.1, 0.3, random, 4);
  };

  // ground floor: tall shop windows between heavy piers
  for (const f of faces(TOWER.w, TOWER.d)) {
    aim(f);
    const bays = Math.round(f.long / 3);
    const bw = f.long / bays;
    for (let i = 0; i < bays; i++) windowBay(i * bw, (i + 1) * bw, 0, H.base, 0.5, 1.15);
    // dark iron box that carries the news band
    iron.box(-0.42, f.long + 0.42, H.base, H.band, -0.1, 0.42, 'k', 0.9);
    snow.snow(-0.42, f.long + 0.42, H.band, -0.05, 0.42, 0.12, random, 3);
    await breathe();
  }
  await block(TOWER.w, TOWER.d, H.band, H.shaft, 10, 0.3, true);
  await block(TOWER.w * 0.84, TOWER.d * 0.6, H.shaft, H.crown, 1, 0.2);

  // frame of the countdown board, on the front
  aim(faces(TOWER.w, TOWER.d)[0]!);
  const bw = (BOARD.w * BOARD.lamp) / 2;
  const bh = (BOARD.h * BOARD.lamp) / 2;
  const mid = TOWER.w / 2;
  iron.box(mid - bw - 0.22, mid + bw + 0.22, BOARD.y - bh - 0.22, BOARD.y + bh + 0.22, 0, 0.5, 'k', 0.9);
  snow.snow(mid - bw - 0.22, mid + bw + 0.22, BOARD.y + bh + 0.22, 0.02, 0.5, 0.16, random, 4);

  // feet and rails for the big figures on the roof
  const yw = (YEAR.w * YEAR.lamp) / 2;
  iron.origin = [0, 0, YEAR_Z - 0.12];
  iron.sDir = [1, 0, 0];
  iron.oDir = [0, 0, 1];
  for (const y of [YEAR.y - 0.12, YEAR.y + GLYPH.h * YEAR.lamp]) iron.box(-yw - 0.15, yw + 0.15, y, y + 0.1, -0.05, 0.05, '');
  for (let i = 0; i <= 6; i++) iron.box(-yw + (i / 6) * yw * 2 - 0.04, -yw + (i / 6) * yw * 2 + 0.04, H.crown - 0.1, YEAR.y + GLYPH.h * YEAR.lamp, -0.12, -0.04, '');

  // the mast with its stays
  iron.origin = [0, 0, cz];
  iron.sDir = [0, 0, 1];
  iron.oDir = [1, 0, 0];
  iron.rod([0, H.crown, 0], [0, H.mast, 0], 0.13, 8);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) iron.rod([a * 1.8, H.crown, b * 1.5], [0, 49.4, 0], 0.03, 4);
  for (let y = H.crown + 0.8; y < H.mast - 1; y += 0.8) iron.rod([0, y, -0.28], [0, y, 0.28], 0.02, 4);
}

