import { clamp, smoothstep } from '../../core/math';

/** The kinds of firework. */
export type ShellType = 'peony' | 'willow' | 'crackle' | 'palm' | 'rocket';
export type Rgb = readonly [number, number, number];
export type Point = readonly [number, number, number];

/**
 * Colours of burning metal salts, in linear light. A flame can only make some colours: strontium
 * is red, barium is green, and copper blue is always the dimmest, because the salt breaks up when
 * it burns any hotter. There is no strong purple or cyan here for the same reason.
 */
export const SALTS = {
  strontium: [1, 0.085, 0.045],
  calcium: [1, 0.3, 0.05],
  charcoal: [1, 0.43, 0.115],
  sodium: [1, 0.62, 0.15],
  barium: [0.2, 0.92, 0.24],
  copper: [0.13, 0.29, 0.8],
  magnesium: [0.9, 0.94, 1],
  titanium: [1, 0.86, 0.66],
} as const satisfies Record<string, Rgb>;

export interface ShellKind {
  /** sparks at medium quality, before the show is fitted into the budget */
  sparks: number;
  /** seconds a spark burns */
  life: number;
  /** air drag, 1/s: how fast a spark loses its speed */
  drag: number;
  /** speed at which gravity and drag balance, m/s */
  fall: number;
  /** seconds of its own path a spark drags behind it as glowing embers */
  trail: number;
  /** how quickly those embers fade, over the length of the trail */
  cooling: number;
  /** 1 = the embers are charcoal gold whatever colour the star has */
  gold: number;
  /** share of the sparks that form a smaller ball of another colour in the middle */
  pistil: number;
  /** palms throw their sparks along a few thick arms; 0 = an even ball */
  arms: number;
  /** how untidy the ball is, 0..1 */
  jitter: number;
  /** slowest spark, as a fraction of the fastest */
  slowest: number;
  /** each star breaks into this many crackling pieces at the end */
  split: number;
  /** brightness of the light it throws on its surroundings, 1 = peony */
  glow: number;
  /** seconds its smoke hangs in the air */
  smoke: number;
}

export const SHELLS: Record<ShellType, ShellKind> = {
  peony: { sparks: 420, life: 2.5, drag: 1.75, fall: 5.6, trail: 0.32, cooling: 2.2, gold: 0, pistil: 0.24, arms: 0, jitter: 0.12, slowest: 0.84, split: 1, glow: 1, smoke: 11 },
  willow: { sparks: 330, life: 5.4, drag: 1.25, fall: 7.8, trail: 1.5, cooling: 2.1, gold: 1, pistil: 0, arms: 0, jitter: 0.22, slowest: 0.72, split: 1, glow: 0.62, smoke: 13 },
  crackle: { sparks: 480, life: 2.7, drag: 1.6, fall: 5.2, trail: 0.34, cooling: 2.4, gold: 0.8, pistil: 0, arms: 0, jitter: 0.16, slowest: 0.8, split: 4, glow: 0.8, smoke: 11 },
  palm: { sparks: 260, life: 3.7, drag: 1.15, fall: 7.2, trail: 0.85, cooling: 1.9, gold: 0.85, pistil: 0, arms: 13, jitter: 0.05, slowest: 0.45, split: 1, glow: 0.7, smoke: 12 },
  rocket: { sparks: 150, life: 2, drag: 2.1, fall: 3.6, trail: 0.26, cooling: 2.2, gold: 0.15, pistil: 0, arms: 0, jitter: 0.5, slowest: 0.45, split: 1, glow: 1, smoke: 4 },
};

/**
 * Where a spark is, `t` seconds after the burst, along one axis.
 *
 * Air drag slows it towards the speed at which it would just drift (falling, or carried by wind):
 * dv/dt = -k (v - drift). That has an exact solution, so no simulation is needed:
 *
 *   offset(t) = v0 * s + drift * (t - s)     with  s = (1 - e^(-k t)) / k
 *
 * The shader uses the same line. Any moment can be drawn directly, in any order.
 */
export function flight(v0: number, drift: number, k: number, t: number): number {
  const s = (1 - Math.exp(-k * t)) / k;
  return v0 * s + drift * (t - s);
}

/** Starting speed that makes the ball reach its radius when about two thirds of its life is over. */
export const muzzle = (radius: number, kind: ShellKind): number => (radius * kind.drag) / (1 - Math.exp(-kind.drag * kind.life * 0.65));

/** Seconds a shell takes to climb. Rockets push themselves up and are faster. */
export const climbTime = (height: number, type: ShellType = 'peony'): number => (type === 'rocket' ? 0.4 + 0.11 * Math.sqrt(Math.max(height, 0)) : 0.7 + 0.2 * Math.sqrt(Math.max(height, 0)));

/**
 * Light a burst throws on its surroundings, `age` seconds after it opened.
 *
 * `flash` 1: the bursting charge gives a sharp blink first. `flash` 0: the light only swells up,
 * which is what calm mode uses, and what shells use that would blink too soon after another one.
 */
export function burstGlow(kind: ShellKind, age: number, flash: number): number {
  if (age <= 0) return 0;
  // squared: the slow version also STARTS slowly, so several shells opening together cannot blink either
  const rise = flash > 0 ? 1 - Math.exp(-age / 0.07) : (1 - Math.exp(-age / 0.65)) ** 2;
  const swell = rise * (1 - smoothstep(kind.life * 0.3, kind.life * 1.05, age));
  return kind.glow * (0.55 * swell + 1.1 * flash * Math.exp(-age / 0.11));
}

/** Colour of that light: white-hot at first, then the stars' own colours and their trails. */
export function burstColour(kind: ShellKind, a: Rgb, b: Rgb, change: number, age: number, flash: number, out: [number, number, number]): void {
  const hot = flash * Math.exp(-age / 0.16) * 0.8;
  const m = smoothstep(change - 0.12, change + 0.12, clamp(age / kind.life));
  for (let i = 0; i < 3; i++) {
    // long golden trails outshine the stars that leave them
    const own = a[i]! + (b[i]! - a[i]!) * m;
    const c = own + (SALTS.charcoal[i]! - own) * kind.gold * 0.8;
    out[i] = c + (SALTS.titanium[i]! - c) * hot;
  }
}
