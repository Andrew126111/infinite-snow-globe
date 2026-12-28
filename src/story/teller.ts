import type { WorldId } from '../worlds/types';
import type { Place } from '../core/journey';
import { chapter, type Passage, secondsFor } from './script';

/** Whoever says the words: a recording, or only captions. */
export interface Speaker {
  readonly busy: boolean;
  /** @param id passage, like `tokyo-3`; also the name of its recording */
  say(id: string, sentences: readonly string[], index: number): void;
  /** says no more of the current passage. @param fade seconds until it is silent */
  stop(fade: number): void;
}

const PAUSE = { sentence: 0.3, passage: 1 };
/** seconds in which the voice fades: when you turn it off, when you leave the place, and between two sentences */
const FADE = { off: 0.2, left: 0.5, passed: 0.12 };
/** faster than this you are rushing past, and the keeper waits until you slow down */
const RUSH = 2.6;
/** speed on the way to the next thing, and while the voice still has a lot to say */
const WALK = { on: 1.9, most: 1.5 };

/**
 * Decides what is told when. The visitor sets the pace: a passage begins at its spot, a sentence is
 * never cut while you are in the place, and somebody who hurries past two spots hears about the one in
 * front of them, once they slow down. There is only ever one voice.
 */
export class Teller {
  private step = -1;
  private name = '';
  private passages: readonly Passage[] = [];
  /** last passage that was told, for every step of the journey, so walking back repeats nothing */
  private readonly told = new Map<number, number>();
  private now: { i: number; s: number } | null = null;
  private pause = 0;

  constructor(private readonly speaker: Speaker) {}

  /** something is being told, or about to be */
  get telling(): boolean {
    return this.now !== null || this.speaker.busy;
  }
  /** everything about this place has been said */
  get finished(): boolean {
    return !this.telling && this.last >= this.passages.length - 1;
  }
  private get last(): number {
    return this.told.get(this.step) ?? -1;
  }
  private reached(t: number): number {
    let i = -1;
    while (i + 1 < this.passages.length && this.passages[i + 1]!.at <= t) i++;
    return i;
  }

  silence(): void {
    this.speaker.stop(FADE.off);
    this.now = null;
    this.pause = PAUSE.passage;
  }

  /** @param speed how fast you travel, 1 is walking */
  update(dt: number, id: WorldId, place: Place, speed = 0): void {
    if (place.step !== this.step) {
      if (this.telling) this.speaker.stop(FADE.left);
      this.step = place.step;
      ({ name: this.name, passages: this.passages } = chapter(id, place.step));
      this.now = null;
      this.pause = Math.max(this.pause, 0.6);
    }
    if (this.speaker.busy) return;
    if ((this.pause -= dt) > 0) return;
    const at = place.phase === 'world' ? this.reached(place.t) : -1;
    if (this.now) {
      const { i, s } = this.now;
      if (place.phase === 'world' && s + 1 < this.passages[i]!.text.length && at < i + 2) return this.say(i, s + 1);
      this.now = null;
      this.speaker.stop(FADE.passed);
      this.pause = PAUSE.passage;
      return;
    }
    if (at > this.last && Math.abs(speed) < RUSH) this.say(at, 0);
  }

  private say(i: number, s: number): void {
    this.now = { i, s };
    this.told.set(this.step, Math.max(this.last, i));
    this.pause = 0;
    this.speaker.say(`${this.name}-${i + 1}`, this.passages[i]!.text, s);
  }

  /**
   * How fast to walk so that you reach the next spot just as this one has been told.
   * @param seconds length of this world's track at speed 1, @param pull its last seconds, where the globe draws you in
   */
  pace(place: Place, seconds: number, pull: number): number {
    if (place.phase !== 'world') return 0;
    const at = this.reached(place.t);
    if (!this.telling && at <= this.last) return WALK.on;
    const next = this.passages[Math.max(at, this.now?.i ?? 0) + 1]?.at ?? 1 - (pull + 0.4) / seconds;
    const text = this.passages[this.now?.i ?? Math.max(at, 0)]?.text ?? [];
    const left = text.slice((this.now?.s ?? -1) + 1).reduce((sum, x) => sum + secondsFor(x) + PAUSE.sentence, 1.5);
    return Math.min(WALK.most, Math.max(0, ((next - 0.004 - place.t) * seconds) / left));
  }
}
