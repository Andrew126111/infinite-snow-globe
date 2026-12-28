import { describe, expect, it } from 'vitest';
import type { Place } from '../src/core/journey';
import { Journey } from '../src/core/journey';
import { CONFIG } from '../src/config';
import { cutUp } from '../src/story/cut';
import { EPILOGUE, secondsFor, STORY } from '../src/story/script';
import { type Speaker, Teller } from '../src/story/teller';
import type { WorldId } from '../src/worlds/types';

const DT = 1 / 30;
/** the recordings as base64, by the name of their passage */
const RECORDINGS = new Map(Object.entries(import.meta.glob<string>('../src/story/recordings/*.*', { query: '?inline', import: 'default', eager: true })).map(([path, data]) => [path.replace(/^.*\/|\.\w+$/g, ''), data]));
class Fake implements Speaker {
  said: string[] = [];
  left = 0;
  cut = 0;
  /** stopped in the middle of a sentence */
  cutShort = 0;
  get busy(): boolean {
    return this.left > 0;
  }
  say(id: string, sentences: readonly string[], index: number): void {
    this.said.push(`${id}.${index}`);
    this.left = secondsFor(sentences[index]!);
  }
  stop(): void {
    this.cut++;
    if (this.busy) this.cutShort++;
    this.left = 0;
  }
}
/** Takes as long as the recordings do: they are mp3 files of 64 kbit/s, so 8000 bytes are one second. Others count as captions. */
class Recorded extends Fake {
  override say(id: string, sentences: readonly string[], index: number): void {
    super.say(id, sentences, index);
    const all = sentences.reduce((sum, s) => sum + secondsFor(s), 0);
    const [type, data] = RECORDINGS.get(id)!.split(',');
    if (type!.includes('audio/mpeg')) this.left *= (data!.length * 0.75) / 8000 / all;
  }
}
const run = (teller: Teller, voice: Fake, id: WorldId, place: Place, seconds: number): void => {
  for (let t = 0; t < seconds; t += DT) {
    voice.left -= DT;
    teller.update(DT, id, place);
  }
};

describe('the script', () => {
  it('tells every place in order, from start to end', () => {
    for (const passages of [...Object.values(STORY), EPILOGUE]) {
      expect(passages.length).toBeGreaterThan(0);
      passages.forEach((p, i) => {
        expect(p.at).toBeLessThan(0.9);
        if (i) expect(p.at).toBeGreaterThan(passages[i - 1]!.at);
      });
    }
  });
  it('has one recording for every passage, and none too many', () => {
    const names = [...Object.entries(STORY), ['epilogue', EPILOGUE] as const].flatMap(([id, ps]) => ps.map((_, i) => `${id}-${i + 1}`));
    expect([...RECORDINGS.keys()].sort()).toEqual(names.sort());
    expect(RECORDINGS.get('city-1')).toMatch(/^data:audio\/\w+;base64,/);
  });
  it('keeps every sentence short enough for one caption and one breath', () => {
    for (const p of [...Object.values(STORY).flat(), ...EPILOGUE]) for (const s of p.text) {
      expect(s.length, s).toBeLessThanOrEqual(150);
      expect(secondsFor(s), s).toBeLessThan(14);
    }
  });
  it('gives one gift in each of the seven midnights, and names them all at home', () => {
    const words = (id: WorldId): string => STORY[id].flatMap((p) => p.text).join(' ').toLowerCase();
    const gifts: [WorldId, string][] = [['city', 'one second'], ['tokyo', 'lightness'], ['kingston', 'stillness'], ['rio', 'a wish'], ['chongqing', 'courage'], ['hoian', 'memory'], ['egypt', 'patience']];
    for (const [id, gift] of gifts) {
      expect(words(id)).toContain(gift);
      expect(words('home')).toContain(gift);
    }
  });
});

describe('the teller', () => {
  it('tells a passage once, sentence by sentence, and waits for the next spot', () => {
    const v = new Fake(), t = new Teller(v);
    run(t, v, 'tokyo', { step: 2, phase: 'world', t: 0.03 }, 60);
    expect(v.said).toEqual(['tokyo-1.0', 'tokyo-1.1']);
    run(t, v, 'tokyo', { step: 2, phase: 'world', t: 0.15 }, 40);
    expect(v.said.slice(2)).toEqual(['tokyo-2.0', 'tokyo-2.1']);
    run(t, v, 'tokyo', { step: 2, phase: 'world', t: 0.03 }, 40); // walking back
    expect(v.said).toHaveLength(4);
  });
  it('never cuts a sentence, but leaves out what a hurried visitor has passed', () => {
    const v = new Fake(), t = new Teller(v);
    run(t, v, 'city', { step: 1, phase: 'world', t: 0.03 }, 1);
    expect(v.said).toEqual(['city-1.0']);
    run(t, v, 'city', { step: 1, phase: 'world', t: 0.72 }, 40);
    expect(v.said).toEqual(['city-1.0', 'city-6.0', 'city-6.1']);
    expect(v.cut).toBe(2); // both only once their sentence was over
  });
  it('stops a recording when its passage is dropped, so that two never sound at once', () => {
    const v = new Fake(), t = new Teller(v);
    run(t, v, 'city', { step: 1, phase: 'world', t: 0.03 }, 1);
    run(t, v, 'tokyo', { step: 2, phase: 'world', t: 0 }, DT); // through the glass, in the middle of a word
    expect(v.cut).toBe(1);
    run(t, v, 'tokyo', { step: 2, phase: 'world', t: 0.03 }, 3);
    expect(v.said).toEqual(['city-1.0', 'tokyo-1.0']);
  });
  it('waits until somebody who races past slows down', () => {
    const v = new Fake(), t = new Teller(v), place: Place = { step: 1, phase: 'world', t: 0.4 };
    for (let i = 0; i < 90; i++) t.update(DT, 'city', place, 5);
    expect(v.said).toEqual([]);
    for (let i = 0; i < 9; i++) t.update(DT, 'city', place, 1.5);
    expect(v.said).toHaveLength(1);
  });
  it('says nothing new while the glass breaks', () => {
    const v = new Fake(), t = new Teller(v);
    run(t, v, 'city', { step: 1, phase: 'dive', t: 0.5 }, 20);
    expect(v.said).toEqual([]);
  });
  it('ends differently when you are back at the desk', () => {
    const v = new Fake(), t = new Teller(v);
    run(t, v, 'desk', { step: 9, phase: 'world', t: 0.1 }, 90);
    expect(v.said).toHaveLength(EPILOGUE[0]!.text.length);
    expect(t.finished).toBe(true);
  });
  it.each(['captions', 'the recorded voice'])('can walk the whole way by itself and leaves nothing out, with %s', (who) => {
    const route: WorldId[] = ['desk', 'city', 'tokyo', 'kingston', 'rio', 'chongqing', 'hoian', 'egypt', 'home'];
    const seconds = [4, 38, 70, 56, 72, 52, 66, 50, 64];
    const j = new Journey(seconds), v = who === 'captions' ? new Fake() : new Recorded(), t = new Teller(v);
    let clock = 0;
    for (; clock < 1500 && !(j.locate().step === 9 && t.finished && v.said.at(-1)!.startsWith('epilogue-1.4')); clock += DT) {
      const place = j.locate(), k = place.step % route.length;
      v.left -= DT;
      t.update(DT, route[k]!, place);
      const want = t.pace(place, seconds[k]!, CONFIG.journey.pull);
      if (place.step < 9 && j.velocity < want) j.push(Math.min(want - j.velocity, (want * CONFIG.journey.friction + (want - j.velocity) * 1.5) * DT));
      j.step(DT, { min: 0, max: 1e9 });
    }
    const all = [...route.map((id) => STORY[id]), EPILOGUE].flat().reduce((n, p) => n + p.text.length, 0);
    expect(v.said).toHaveLength(all);
    expect(v.cutShort).toBe(0);
    expect(clock / 60).toBeLessThan(16);
    console.info(`with ${who} the whole story takes ${(clock / 60).toFixed(1)} minutes`);
  });
});

describe('a recording', () => {
  const RATE = 8000;
  /** seconds of silence and of voice, in turns, over a quiet hiss */
  const take = (...parts: number[]): Float32Array => {
    const out: number[] = [];
    parts.forEach((s, i) => {
      for (let k = 0; k < s * RATE; k++) out.push(0.0008 * Math.sin(k * 2.1) + (i % 2 ? 0.3 * Math.sin(k * 0.2) * (0.6 + 0.4 * Math.sin(k * 0.004)) : 0));
    });
    return new Float32Array(out);
  };
  it('is cut in the pauses, not where the words are counted', () => {
    const { from, to, ends } = cutUp(take(1, 3, 0.8, 2, 0.7, 4, 1.5), RATE, [3.6, 1.6, 4.4]);
    expect(from).toBeGreaterThan(0.8);
    expect(from).toBeLessThan(1);
    expect(from + ends[0]!).toBeCloseTo(4.4, 0);
    expect(from + ends[1]!).toBeCloseTo(7.15, 0);
    expect(to).toBeGreaterThan(11.5);
    expect(to).toBeLessThan(12);
    expect(ends[2]).toBeCloseTo(to - from, 5);
  });
  it('is made as loud as any other', () => {
    const near = take(0.5, 4, 0.5), far = near.map((x) => x / 5);
    expect(cutUp(far, RATE, [1]).gain / cutUp(near, RATE, [1]).gain).toBeCloseTo(5, 1);
  });
  it('keeps the order even without any pause, and survives silence', () => {
    const { ends } = cutUp(take(0, 9), RATE, [1, 1, 1]);
    expect(ends).toHaveLength(3);
    expect(ends[0]).toBeLessThan(ends[1]!);
    expect(ends[1]).toBeLessThan(ends[2]!);
    expect(cutUp(new Float32Array(RATE * 2), RATE, [1, 1]).ends).toEqual([1, 2]);
  });
});
