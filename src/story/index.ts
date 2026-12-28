import type { GlobeAudio } from '../audio/audio';
import { CONFIG } from '../config';
import type { Engine, WorldSpec } from '../engine';
import { StoryUi } from '../ui/story';
import { chapter } from './script';
import { Teller } from './teller';
import { Voice } from './voice';

/** The keeper of the globe: tells the story as you travel and, if you ask for it, walks for you. */
export class Story {
  private readonly ui: StoryUi;
  private readonly voice: Voice;
  private readonly teller: Teller;
  private on: boolean;
  private begun = false;
  /** the story walks for you */
  private carrying = false;
  /** seconds since you last did something yourself */
  private still = 99;
  private step = -1;

  constructor(root: HTMLElement, private readonly engine: Engine, private readonly audio: GlobeAudio, private readonly worlds: readonly WorldSpec[], on: boolean, muted: boolean) {
    this.on = on;
    this.ui = new StoryUi(root, () => this.carry());
    this.voice = new Voice(audio, (text) => this.ui.caption(text));
    this.voice.setMuted(muted);
    this.teller = new Teller(this.voice);
  }

  /** the visitor does not need to be told to scroll */
  get walks(): boolean {
    return this.on && this.carrying;
  }
  setMuted(m: boolean): void {
    this.voice.setMuted(m);
  }
  setOn(on: boolean): void {
    this.on = on;
    if (on) return;
    this.carrying = false;
    this.teller.silence();
    this.voice.update(0, false);
  }
  /** a click, a key or a push: the visitor leads */
  touched(): void {
    this.still = 0;
  }
  private carry(): void {
    this.audio.wake();
    this.begun = true;
    this.carrying = true;
    this.still = 99;
  }

  update(dt: number): void {
    const { engine } = this;
    const { place } = engine;
    const { id, seconds } = this.worlds[place.step % this.worlds.length]!;
    this.still += dt;
    if (place.step > 0 || place.phase === 'dive' || this.audio.running) this.begun = true;
    this.ui.invite(this.on && !this.carrying && id === 'desk' && place.phase === 'world' && (place.step === 0 || this.teller.finished));
    if (!this.on || !this.begun) return;
    if (engine.jumping) return this.teller.silence();
    if (place.step !== this.step) {
      this.step = place.step;
      this.voice.prepare(chapter(id, place.step));
      this.voice.prepare(chapter(engine.next, place.step + 1));
    }
    this.teller.update(dt, id, place, engine.journey.velocity);
    this.voice.update(dt, this.teller.telling);
    if (!this.carrying) return;
    if (id === 'desk' && place.step > 0 && this.teller.finished) {
      this.carrying = false; // back where it began: the rest is up to you
      return;
    }
    if (this.still < 2.5 || engine.globe?.held || document.querySelector('dialog[open]')) return;
    const want = this.teller.pace(place, seconds, CONFIG.journey.pull);
    const { velocity } = engine.journey;
    // what friction takes away has to be given on top
    if (velocity >= 0 && velocity < want) engine.journey.push(Math.min(want - velocity, (want * CONFIG.journey.friction + (want - velocity) * 1.5) * dt));
  }
}
