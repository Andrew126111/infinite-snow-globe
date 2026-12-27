/** Where the voice begins and ends in a recording, and when each of its sentences is over (seconds after `from`). */
export interface Cut {
  from: number;
  to: number;
  ends: number[];
  /** makes a take from any microphone equally loud */
  gain: number;
}

const STEP = 0.02;
/** loudness of the louder parts of speech after `gain`, as the root of the mean square */
const SPEECH = 0.2;

/**
 * Finds the sentences in a recording: silence at both ends is left out, and every sentence ends in the
 * longest quiet stretch near the place where its share of the words would be over.
 * @param weights how long each sentence takes, in any unit
 */
export function cutUp(samples: Float32Array, rate: number, weights: readonly number[]): Cut {
  const n = Math.floor(rate * STEP);
  const loud: number[] = [];
  for (let i = 0; i + n <= samples.length; i += n) {
    let sum = 0;
    for (let k = i; k < i + n; k++) sum += samples[k]! ** 2;
    loud.push(Math.sqrt(sum / n));
  }
  const voice = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * 0.9)] ?? 0;
  const limit = Math.max(0.002, voice * 0.12);
  const first = loud.findIndex((x) => x > limit);
  if (first < 0) return { from: 0, to: samples.length / rate, ends: weights.map((_, i) => ((i + 1) / weights.length) * (samples.length / rate)), gain: 1 };
  let last = loud.length - 1;
  while (loud[last]! <= limit) last--;
  const a = Math.max(0, first - 6), b = Math.min(loud.length, last + 18);
  const all = weights.reduce((x, y) => x + y, 0);
  const ends: number[] = [];
  let share = 0, before = first;
  weights.slice(0, -1).forEach((w, i) => {
    share += w;
    const guess = first + ((last - first) * share) / all, reach = (Math.min(w, weights[i + 1]!) / all) * (last - first) * 0.45;
    let best = guess, most = 0, run = 0;
    for (let k = Math.max(before + 1, Math.floor(guess - reach)); k <= guess + reach; k++) {
      run = loud[k]! <= limit ? run + 1 : 0;
      if (run > most) [most, best] = [run, k - run / 2];
    }
    before = Math.ceil(best);
    ends.push((best - a) * STEP);
  });
  ends.push((b - a) * STEP);
  return { from: a * STEP, to: b * STEP, ends, gain: Math.min(12, Math.max(0.4, SPEECH / voice)) };
}
