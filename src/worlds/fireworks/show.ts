import type { QualityLevel } from '../../config';
import { rng } from '../../core/math';
import { climbTime, type Point, type Rgb, SALTS, SHELLS, type ShellType } from './shells';

export type FireworkStyle = 'new-york' | 'rio' | 'reykjavik' | 'kingston';

/** One shell from lift to last spark. Everything the shader draws follows from these numbers. */
export interface Launch {
  type: ShellType;
  /** where it is fired, and where it bursts */
  from: Point;
  at: Point;
  /** show time of the burst, seconds */
  burst: number;
  /** seconds from lift to burst */
  climb: number;
  /** size of the opened ball, metres */
  radius: number;
  /** star colour, the colour it changes to, and the colour of the inner ball */
  a: Rgb;
  b: Rgb;
  core: Rgb;
  /** when the colour changes, as a fraction of the spark's life; above 1 = never */
  change: number;
  /** picks all the random details; below 2^20 so it survives a trip through a float */
  seed: number;
  /** 1 = opens with a blink, 0 = only swells up */
  flash: number;
  sparks: number;
  smoke: number;
}

/** Sparks are handed out in blocks of this many. */
export const BLOCK = 32;
/** Most shells the shader can hold at once. */
export const SLOTS = 64;
export const SMOKE_SLOTS = 48;

/** Upper limits per quality level. `density` scales how many sparks one shell gets, `rows` is how finely a trail bends. */
export const FIREWORKS = {
  low: { sparks: 5120, density: 0.55, rows: 5, puffs: 4 },
  medium: { sparks: 12288, density: 1, rows: 7, puffs: 6 },
  high: { sparks: 24576, density: 1.7, rows: 9, puffs: 10 },
} as const satisfies Record<QualityLevel, { sparks: number; density: number; rows: number; puffs: number }>;

/** Share of the sparks a planned show leaves free for shells the visitor fires. */
const RESERVE = 0.15;
/** Bright blinks of the show are at least this far apart; the visitor's own shells likewise. Together: at most 2 in any second. */
export const FLASH_GAP = 1.05;
/** Shells opening this close together count as one blink. */
const SALVO = 0.06;

export interface ShowOptions {
  seed?: number;
  /** centre of the firing line, in world metres; heights are measured from here */
  origin?: Point;
  /** turns the firing line, radians around y. At 0 it runs along x. */
  yaw?: number;
  /** scales distances and shell sizes */
  scale?: number;
}

export interface Show {
  style: FireworkStyle;
  /** the show repeats after this many seconds, without a seam */
  period: number;
  launches: Launch[];
  /** a good moment to stop time: many balls open at different ages */
  freezeAt: number;
}

type Look = readonly [ShellType, Rgb, Rgb, Rgb, number];
const { strontium, calcium, charcoal, sodium, barium, copper, magnesium, titanium } = SALTS;

/** Type, colour, second colour, inner colour, moment of the change. */
const LOOKS: Record<FireworkStyle, readonly Look[]> = {
  'new-york': [
    ['peony', strontium, titanium, magnesium, 0.62],
    ['peony', copper, copper, sodium, 2],
    ['peony', barium, sodium, strontium, 0.55],
    ['peony', titanium, strontium, strontium, 0.5],
    ['willow', charcoal, charcoal, charcoal, 2],
    ['crackle', charcoal, titanium, charcoal, 0.8],
    ['palm', titanium, charcoal, charcoal, 0.3],
    ['crackle', strontium, titanium, charcoal, 0.8],
  ],
  rio: [
    ['willow', charcoal, charcoal, charcoal, 2],
    ['palm', sodium, charcoal, charcoal, 0.4],
    ['crackle', charcoal, titanium, charcoal, 0.8],
    ['peony', charcoal, titanium, titanium, 0.6],
    ['peony', titanium, charcoal, barium, 0.4],
    ['willow', sodium, charcoal, charcoal, 0.3],
  ],
  reykjavik: [
    ['rocket', strontium, strontium, titanium, 2],
    ['rocket', barium, barium, titanium, 2],
    ['rocket', titanium, titanium, titanium, 2],
    ['rocket', charcoal, titanium, titanium, 0.6],
    ['rocket', calcium, sodium, titanium, 0.6],
    ['rocket', copper, titanium, titanium, 0.7],
    ['crackle', charcoal, titanium, charcoal, 0.78],
    ['palm', charcoal, charcoal, charcoal, 2],
  ],
  // blue, gold and red are the colours of Queen's University
  kingston: [
    ['peony', charcoal, titanium, strontium, 0.7],
    ['peony', copper, copper, sodium, 2],
    ['peony', strontium, charcoal, titanium, 0.62],
    ['palm', charcoal, charcoal, charcoal, 2],
    ['willow', charcoal, charcoal, charcoal, 2],
    ['crackle', sodium, titanium, charcoal, 0.8],
  ],
};

const between = (random: () => number, a: number, b: number): number => a + (b - a) * random();

/**
 * Writes the whole show down in advance. The same seed always gives the same list, and nothing
 * else about the show is random, so one number (the time) decides the entire picture.
 */
export function planShow(style: FireworkStyle, level: QualityLevel, options: ShowOptions = {}): Show {
  const { seed = 2027, origin = [0, 0, 0], yaw = 0, scale = 1 } = options;
  const random = rng(seed);
  const launches: Launch[] = [];
  const looks = LOOKS[style];
  let last = -1;
  /** a look that differs from the one before */
  const pick = (): Look => {
    let i = Math.floor(random() * looks.length);
    if (i === last) i = (i + 1) % looks.length;
    last = i;
    return looks[i]!;
  };
  /** x runs along the firing line, z away from it */
  const add = (burst: number, look: Look, x: number, y: number, z: number, radius: number, lean = 0.06): void => {
    const place = (px: number, py: number, pz: number): Point => [
      origin[0] + (px * Math.cos(yaw) + pz * Math.sin(yaw)) * scale,
      origin[1] + py * scale,
      origin[2] + (pz * Math.cos(yaw) - px * Math.sin(yaw)) * scale,
    ];
    const [type, a, b, core, change] = look;
    const from = place(x + (random() - 0.5) * y * lean * 2, 0, z + (random() - 0.5) * y * lean);
    launches.push(makeLaunch(type, from, place(x, y, z), burst, radius * scale, Math.floor(random() * 2 ** 20), { a, b, core, change }));
  };

  let period: number;
  let freezeAt: number;
  if (style === 'new-york') {
    // Three layers, as over a river: big shells high up, smaller ones below them, and salvos that
    // walk along the line. It builds up to a finale and then lets the smoke clear.
    period = 64;
    for (let t = 1; t < 46; t += between(random, 1.5, 2.6)) add(t, pick(), between(random, -95, 95), between(random, 165, 225), between(random, -25, 25), between(random, 52, 74));
    for (let t = 2; t < 50; t += between(random, 0.9, 1.9)) add(t, pick(), between(random, -130, 130), between(random, 85, 135), between(random, -25, 25), between(random, 24, 38));
    for (const t of [10, 21, 32, 41]) {
      const look = looks[Math.floor(random() * 4)]!;
      const way = random() < 0.5 ? -1 : 1;
      for (let k = 0; k < 5; k++) add(t + k * 0.24, look, way * (k - 2) * 58, 128 + 8 * (k % 2), 0, 33);
    }
    for (let t = 50; t < 56; t += between(random, 0.24, 0.42)) add(t, pick(), between(random, -140, 140), between(random, 90, 220), between(random, -30, 30), between(random, 30, 66));
    add(56.6, looks[4]!, 0, 215, 0, 92);
    add(56.62, looks[4]!, -105, 185, 0, 72);
    add(56.64, looks[4]!, 105, 185, 0, 72);
    freezeAt = 33.3;
  } else if (style === 'rio') {
    // Barges anchored in a long row off the beach. Slow, wide and nearly all gold.
    period = 60;
    for (let t = 1; t < 53; t += between(random, 2, 3.2)) add(t, pick(), between(random, -230, 230), between(random, 130, 190), between(random, -20, 20), between(random, 48, 72));
    for (const t of [6, 17, 28, 38, 47]) {
      const look = looks[t % 2 ? 1 : 0]!;
      // Roughly the same shell from every barge, opening from the middle outwards. Barges drift on
      // their anchors, fuses burn unevenly and no two shells are packed alike.
      const n = 5 + Math.floor(random() * 3);
      const middle = between(random, -50, 50);
      let x = middle - (n - 1) * 43;
      for (let k = 0; k < n; k++) {
        const other = random() < 0.25 ? pick() : look;
        add(t + (Math.abs(x - middle) / 86) * 0.32 + between(random, 0, 0.34), other, x, between(random, 84, 152), between(random, -45, 45), between(random, 28, 57));
        x += between(random, 52, 122);
      }
    }
    add(53.5, looks[0]!, -118, 196, 20, 92);
    add(53.9, looks[0]!, 74, 168, -30, 71);
    freezeAt = 30.2;
  } else if (style === 'reykjavik') {
    // No firing line and no plan: every back garden lights its own, all round the visitor.
    period = 48;
    for (let t = 0; t < period; t += between(random, 0.03, 0.16)) {
      const angle = random() * Math.PI * 2;
      const far = 22 + 130 * random() ** 1.2;
      const look = random() < 0.95 ? looks[Math.floor(random() * 6)]! : pick();
      const big = look[0] !== 'rocket';
      add(t, look, Math.cos(angle) * far, between(random, 26, 60) * (big ? 1.35 : 1), Math.sin(angle) * far, big ? between(random, 15, 24) : between(random, 8, 16), 0.26);
    }
    freezeAt = 21;
  } else {
    // Low and close: small shells opening just above the heads of the people below, all caught at
    // different ages at `freezeAt`, so the visitor can walk in between the sparks.
    period = 40;
    const spots = [
      // seconds before the freeze, x, y, z, radius, look
      [0.55, -4.5, 5.2, -7, 6.2, 0], [1.15, 6.5, 7.6, -13, 7.5, 2], [0.3, 1.5, 9.5, -22, 7, 1], [1.7, -9, 10.5, -20, 9, 3],
      [2.3, 9.5, 13, -29, 11, 4], [0.8, -13, 12, -36, 9, 5], [1.35, 3, 16, -42, 11, 0], [0.45, 14, 9, -4, 6.5, 5], [1.9, -14, 14, 6, 10, 4], [0.95, 5, 11, 12, 8, 2],
      // round the path itself: beside, above and ahead of someone walking down the middle of the road
      [0.5, 3, 5.5, -17, 5.5, 1], [0.85, -11, 11.5, -27, 7.5, 2], [0.4, 0, 6.5, -33, 6, 2], [1.1, -4, 12.5, -45, 8, 0],
      [0.7, 5, 8, -46, 7, 1], [1.3, -3, 13, -57, 9, 2], [0.6, 4, 9, -61, 7.5, 0], [0.35, 12, 7.5, -38, 6, 5],
      [0.65, -25, 13, -48, 4.6, 1], [0.45, -1, 10, -74, 7, 1], [0.3, -3, 5, -52, 4.5, 0], [0.9, -17, 16, -38, 6.5, 2],
    ] as const;
    freezeAt = 16;
    // When time runs on, everything that was held back goes up at once: higher and wider, beyond the tower.
    for (let t = freezeAt + 0.5, side = 1; t < freezeAt + 20; t += between(random, 0.5, 0.95), side = -side)
      add(t, pick(), side < 0 ? between(random, -78, -52) : between(random, -26, 26), between(random, 30, 52), between(random, -150, -84), between(random, 11, 17), 0.12);
    for (const [ago, x, y, z, r, look] of spots) add(freezeAt - ago, looks[look]!, x, y, z, r, 0.1);
    for (let t = 1; t < period - 1; t += between(random, 0.9, 1.7)) {
      if (Math.abs(t - freezeAt) < 3.2) continue; // the still picture is composed by hand
      add(t, pick(), between(random, -22, 22), between(random, 14, 26), between(random, -48, 14), between(random, 6, 11), 0.12);
    }
  }
  launches.sort((p, q) => p.burst - q.burst);
  limitFlashes(launches, period);
  fitBudget(launches, period, level);
  return { style, period, launches, freezeAt };
}

export function makeLaunch(type: ShellType, from: Point, at: Point, burst: number, radius: number, seed: number, colours: Pick<Launch, 'a' | 'b' | 'core' | 'change'>): Launch {
  const kind = SHELLS[type];
  const { a, b, core, change } = colours; // only these: `colours` may be a whole other launch
  return { type, from, at, burst, climb: climbTime(at[1] - from[1], type), radius, seed, a, b, core, change, flash: 1, sparks: kind.sparks, smoke: kind.smoke };
}

/** Age of a shell since its burst; negative while it climbs. In a repeating show, shells reach across the seam. */
export function ageOf(l: Launch, time: number, period: number): number {
  if (!Number.isFinite(period)) return time - l.burst;
  const since = time - l.burst + l.climb;
  return since - Math.floor(since / period) * period - l.climb;
}

/** Seconds after the burst until the last ember is dark. */
export const sparkEnd = (l: Launch): number => SHELLS[l.type].life * 1.05 + SHELLS[l.type].trail;

/** Blocks a shell occupies: one for the climb and its falling embers, the rest for the ball. */
export function blocksOf(l: Launch, age: number): { climb: number; ball: number } {
  if (age < -l.climb || age > sparkEnd(l)) return { climb: 0, ball: 0 };
  return { climb: age < 0.9 ? 1 : 0, ball: age >= 0 ? Math.max(1, Math.round(l.sparks / BLOCK)) : 0 };
}

/**
 * Keeps a show from blinking too often. Flashing light can trigger seizures above three flashes a
 * second, so shells that open too soon after a bright one swell up instead of blinking.
 */
export function limitFlashes(launches: Launch[], period: number): void {
  let group = -Infinity;
  const first = launches[0]?.burst ?? 0;
  for (const l of launches) {
    const joins = l.burst - group <= SALVO;
    const free = l.burst - group >= FLASH_GAP && l.burst <= first + period - FLASH_GAP;
    l.flash = joins || free ? 1 : 0;
    if (free && !joins) group = l.burst;
  }
}

/** Thins all shells by the same factor until the busiest moment of the show fits the quality level. */
function fitBudget(launches: Launch[], period: number, level: QualityLevel): void {
  const q = FIREWORKS[level];
  const room = Math.floor((q.sparks * (1 - RESERVE)) / BLOCK);
  const wish = launches.map((l) => l.sparks * q.density);
  const peak = (factor: number): number => {
    launches.forEach((l, i) => (l.sparks = roundSparks(l, wish[i]! * factor)));
    let most = 0;
    // demand only rises when a shell lifts off or opens, so those are the moments to check
    for (const m of launches)
      for (const t of [m.burst - m.climb, m.burst]) {
        let sum = 0;
        for (const l of launches) {
          const b = blocksOf(l, ageOf(l, t + 1e-4, period));
          sum += b.climb + b.ball;
        }
        most = Math.max(most, sum);
      }
    return most;
  };
  let factor = 1;
  while (peak(factor) > room && factor > 0.05) factor *= 0.9;
}

/** Whole blocks, so no spark of a ball is ever missing. */
export function roundSparks(l: Pick<Launch, 'type'>, n: number): number {
  return Math.max(l.type === 'rocket' ? 1 : 3, Math.round(n / BLOCK)) * BLOCK;
}
