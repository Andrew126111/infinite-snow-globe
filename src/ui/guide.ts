import type { Engine } from '../engine';
import type { WorldId } from '../worlds/types';
import type { GlobeCard } from '../share/link';
import { countAt, PLACES } from '../places';
import type { JourneyUi } from './journey';
import type { Ui } from './ui';

/** Says the right few words at the right moment, each of them once. */
export class Guide {
  private readonly said = new Set<string>();
  private idle = 0;
  private place = '';
  private stay = 0;
  /** last step whose name was shown, and whose new year was wished */
  private arrived = 0;
  private wished = -1;
  private readonly touch = matchMedia('(pointer: coarse)').matches;

  constructor(private readonly engine: Engine, private readonly ui: Ui, private readonly journey: JourneyUi, private readonly card: GlobeCard | null) {}

  private once(key: string, text: string, seconds?: number): void {
    if (this.said.has(key)) return;
    this.said.add(key);
    this.ui.say(text, seconds);
  }

  touched(): void {
    this.said.add('touch');
  }

  /** Name of the place on arrival, the count with the crowd, and the wish at midnight. */
  private newYear(id: WorldId, phase: string, t: number, step: number): void {
    const { engine, journey } = this;
    if (engine.jumping) return;
    const inside = phase === 'world';
    if (inside && step !== this.arrived) {
      this.arrived = step;
      this.wished = -1;
      if (t < 0.5) journey.arrive(id);
      else journey.at(id);
    }
    // the note waits until the title is gone; back at the desk the last card is yours
    const atDesk = id === 'desk' && inside && (step > 0 || t < 0.9);
    journey.offer(atDesk ? (step > 0 ? 'desk' : this.stay > 5 ? 'note' : null) : inside && t > 0.86 && engine.next !== 'desk' ? engine.next : null);
    const info = PLACES[id];
    if (!info || !inside) return void journey.counting(null);
    const world = engine.world;
    const left = world?.countdown !== undefined ? world.countdown : info.count ? countAt(info.count, t) : id === 'home' && this.stay > 5 ? 0 : null;
    if (left === null || left > 10) this.wished = -1; // walked back to before midnight
    if (journey.counting(left)) world?.cue?.('count', undefined, 0.6 + (10 - left!) * 0.05);
    if (left === 0 && this.wished !== step) {
      this.wished = step;
      if (t < 0.9) journey.greet(info);
      if (info.count && id !== 'chongqing' && t < 0.9) world?.cue?.('hurray');
    }
  }

  update(dt: number): void {
    const { engine } = this;
    const { phase, t, step } = engine.place;
    const id = engine.world?.id ?? 'desk';
    const here = `${step}${phase}`;
    if (here !== this.place) {
      this.place = here;
      this.stay = 0;
      if (phase === 'dive') this.ui.hush();
    }
    this.stay += dt;
    this.idle = Math.abs(engine.journey.velocity) > 0.05 ? 0 : this.idle + dt;
    this.newYear(id, phase, t, step);
    if (phase === 'dive') return;

    if (id === 'desk') {
      const globe = engine.globe;
      if (globe?.held) this.said.add('shake');
      if (globe && this.stay > 1.6 && step === 0) this.once('shake', this.card?.name ? `A globe for ${this.card.name}. Pick it up and shake it` : 'Pick it up. Shake it', 6);
      if (this.said.has('shake') && !globe?.held && this.idle > (globe && globe.energy > 0.3 ? 1.5 : 8)) this.once('enter', this.touch ? 'Now swipe up, and go inside' : 'Now scroll, and go inside', 7);
    } else {
      if (this.stay > 3 && t < 0.3) this.once('go', this.touch ? 'Swipe up to walk. Swipe sideways to look' : 'Keep scrolling to walk. Drag to look around', 6);
      if (this.said.has('go') && this.idle > 5) this.once('touch', 'Things here notice when you touch them', 5);
      if (this.said.has('touch') && this.idle > 14) this.once('sky', this.touch ? 'Look up, and tap the sky' : 'Look up. Then press Space', 6);
      if (t > 0.97 && this.idle > 1.5 && id !== 'drowned') this.once('postcard', this.touch ? 'The postcard is for you. Tap it' : 'The postcard is for you. Click it', 6);
      if (t > 0.985 && this.idle > 9) this.once(`next${id}`, id === 'drowned' ? 'Into the bubble' : 'There is another one', 5);
    }
  }
}
