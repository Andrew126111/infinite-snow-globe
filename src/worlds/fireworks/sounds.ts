/**
 * The noises of a firework, made from numbers like everything in src/audio/synth.ts. Each function
 * returns samples between -1 and 1. Distance is not baked in: see `airCutoff`.
 */
import { rng } from '../../core/math';

const TAU = Math.PI * 2;
/** metres per second */
export const SPEED_OF_SOUND = 343;

/** Soft ceiling: loud parts are squeezed instead of cut off. */
const squeeze = (a: Float32Array<ArrayBuffer>, drive: number): Float32Array<ArrayBuffer> => {
  for (let i = 0; i < a.length; i++) a[i] = 0.97 * Math.tanh(a[i]! * drive);
  return a;
};

/**
 * The bursting charge: a pressure wave you feel in the chest, then the sound rolling away.
 * @param size 0 = garden rocket (short, sharp), 1 = big display shell (deep, long)
 */
export function bang(rate: number, size = 1, seed = 7): Float32Array<ArrayBuffer> {
  const random = rng(seed);
  const out = new Float32Array(Math.floor(rate * (0.5 + 1.9 * size)));
  const pitch = 105 - 58 * size;
  const roll = 11 - 7.6 * size;
  let low = 0;
  let deep = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const white = random() * 2 - 1;
    // noise that gets duller while it fades: treble is used up first
    low += (white - low) * (0.05 + 0.6 * Math.exp(-t * 26));
    deep += (low - deep) * 0.035;
    const front = Math.exp(-t * 60) * 0.9 * low;
    // the pressure wave drops in pitch as it spreads
    const body = Math.sin(TAU * (pitch * t + pitch * 0.055 * (1 - Math.exp(-t * 18)))) * Math.exp(-t * (roll + 4)) * 0.85;
    const rumble = deep * 5.5 * Math.exp(-t * roll) * (0.75 + 0.25 * Math.sin(TAU * (3.1 * t + 0.2)));
    out[i] = (front + body + rumble) * Math.min(1, t * 1500) * Math.min(1, (out.length - i) / (rate * 0.06));
  }
  return squeeze(out, 1.5);
}

/** Hundreds of tiny pops, thick at first and then thinning out. */
export function crackling(rate: number, seconds = 1.5, seed = 8): Float32Array<ArrayBuffer> {
  const random = rng(seed);
  const out = new Float32Array(Math.floor(rate * seconds));
  for (let k = 0; k < 230 * seconds; k++) {
    // a crowd of pops early on, with stragglers
    const at = (0.02 + 0.5 * random() * random() + 0.42 * random() ** 3) * seconds;
    const start = Math.floor(at * rate);
    const n = Math.min(out.length - start, Math.floor(rate * 0.012));
    const loud = 0.12 + 0.55 * random() ** 3;
    const fade = 420 + random() * 900;
    const f = 1400 + random() * 3800;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      out[start + i]! += ((random() * 2 - 1) * 0.7 + Math.sin(TAU * f * t) * 0.5) * loud * Math.exp(-t * fade);
    }
  }
  return squeeze(out, 1.25);
}

/** A rocket climbing: a hiss with a breathy whistle that falls in pitch as it slows down. */
export function whistle(rate: number, seconds = 1.3, seed = 9): Float32Array<ArrayBuffer> {
  const random = rng(seed);
  const out = new Float32Array(Math.floor(rate * seconds));
  let phase = 0;
  let wander = 0;
  let last = 0;
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length;
    const white = random() * 2 - 1;
    wander += (white - wander) * 0.004; // the pitch is never quite steady
    phase += (TAU * (2700 - 1150 * u ** 1.5 + wander * 2600 + 26 * Math.sin((TAU * 13 * i) / rate))) / rate;
    const hiss = white - last;
    last = white;
    const shape = Math.min(1, u * 14) * (1 - u) ** 0.8;
    out[i] = (0.3 * Math.sin(phase) + 0.07 * Math.sin(phase * 2.01) + 0.13 * hiss) * shape;
  }
  return squeeze(out, 1.2);
}

/** Air swallows treble: corner frequency (Hz) for a low-pass filter on a sound from this far away. */
export const airCutoff = (metres: number): number => 700 + 15300 * Math.exp(-metres / 95);

export type FireworkSound = 'fw-bang' | 'fw-pop' | 'fw-crackle' | 'fw-whistle';

/** A sound that reaches the listener right now. */
export interface SoundEvent {
  name: FireworkSound;
  /** where it was made */
  position: { x: number; y: number; z: number };
  /** loudness at the source, 0..1 */
  strength: number;
  distance: number;
  /** seconds it travelled */
  delay: number;
}

/**
 * Has the sound reached the listener between two moments?
 *
 * Instead of a queue of timers, compare the size of the growing sound bubble with the distance to
 * the listener, before and after. So it stays right when time slows down or stops, or when you walk.
 * @param before seconds since the sound was made, one frame ago; @param now the same, now
 */
export const arrives = (before: number, now: number, distanceBefore: number, distanceNow: number): boolean =>
  before * SPEED_OF_SOUND < distanceBefore && now * SPEED_OF_SOUND >= distanceNow && now >= 0;
