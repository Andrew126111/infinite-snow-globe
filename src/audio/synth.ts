/**
 * Sounds made from numbers. Each function fills a buffer, so there are no audio files to download
 * and the same breaking glass can be played backwards when the globe puts itself together.
 */
import { rng } from '../core/math';

const TAU = Math.PI * 2;

export function whiteNoise(rate: number, seconds: number, seed = 1): Float32Array<ArrayBuffer> {
  const random = rng(seed);
  return Float32Array.from({ length: Math.floor(rate * seconds) }, () => random() * 2 - 1);
}

/** Deep, soft noise: every sample stays close to the one before. Fades into itself so it loops without a click. */
export function brownNoise(rate: number, seconds: number, seed = 2): Float32Array<ArrayBuffer> {
  const n = Math.floor(rate * seconds);
  const fade = Math.floor(rate * 0.5);
  const raw = whiteNoise(rate, seconds + 0.5, seed);
  let last = 0;
  for (let i = 0; i < raw.length; i++) raw[i] = last = (last + 0.02 * raw[i]!) / 1.02;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = 3.4 * (i < fade ? raw[i]! * (i / fade) + raw[n + i]! * (1 - i / fade) : raw[i]!);
  return out;
}

/** Echo of a room: noise that dies away, darker the later it arrives. */
export function impulse(rate: number, seconds: number, seed: number): Float32Array<ArrayBuffer> {
  const out = whiteNoise(rate, seconds, seed);
  let low = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    const open = 0.75 * (1 - t) ** 2 + 0.04;
    low += (out[i]! - low) * open;
    out[i] = low * Math.exp(-5.5 * t) * Math.min(1, i / (rate * 0.012));
  }
  return out;
}

/** One hairline crack: a dry click with a few glassy tones ringing in it. */
export function crack(rate: number, seed: number): Float32Array<ArrayBuffer> {
  const random = rng(seed);
  const out = new Float32Array(Math.floor(rate * 0.5));
  const tones = Array.from({ length: 7 }, () => ({ f: 1900 + random() * 6200, d: 30 + random() * 80, a: 0.3 + random() * 0.5, at: random() * 0.05 }));
  const clicks = Array.from({ length: 9 }, () => ({ at: random() ** 2 * 0.16, a: 0.4 + random() * 0.6 }));
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    let v = 0;
    for (const c of clicks) if (t > c.at) v += (random() * 2 - 1) * c.a * Math.exp(-(t - c.at) * 900);
    for (const o of tones) if (t > o.at) v += Math.sin(TAU * o.f * (t - o.at)) * o.a * 0.13 * Math.exp(-(t - o.at) * o.d);
    out[i] = v * 0.55;
  }
  return out;
}

/** The globe breaking: a blow, a burst of noise, then hundreds of splinters ringing at their own pitch. */
export function shatter(rate: number, seed = 5): Float32Array<ArrayBuffer> {
  const random = rng(seed);
  const seconds = 3.4;
  const out = new Float32Array(Math.floor(rate * seconds));
  for (let i = 0; i < rate * 0.7; i++) {
    const t = i / rate;
    out[i]! += Math.sin(TAU * (62 * t - 26 * t * t)) * Math.exp(-t * 7) * 0.75 * Math.min(1, t * 400);
    out[i]! += (random() * 2 - 1) * (0.5 * Math.exp(-t * 38) + 0.16 * Math.exp(-t * 9));
  }
  for (let k = 0; k < 420; k++) {
    const at = random() ** 2.6 * 2.6;
    const f = 1500 + random() ** 1.6 * 8500;
    const decay = 14 + random() * 60;
    const loud = (0.02 + random() ** 3 * 0.17) * (1 - at / 3.4);
    const start = Math.floor(at * rate);
    const n = Math.min(out.length - start, Math.floor((rate * 5) / decay));
    // splinters are little plates; plates ring at several unrelated pitches at once
    const f2 = f * (1.4 + random() * 0.9);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      out[start + i]! += (Math.sin(TAU * f * t) + 0.55 * Math.sin(TAU * f2 * t)) * loud * Math.exp(-t * decay);
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]! * 1.1);
  return out;
}

export function reversed(a: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  return a.slice().reverse();
}
