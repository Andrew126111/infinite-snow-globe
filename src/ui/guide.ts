import type { Engine } from '../engine';
import type { GlobeCard } from '../share/link';
import type { Ui } from './ui';

/** Says the right few words at the right moment, each of them once. */
export class Guide {
  private readonly said = new Set<string>();
  private idle = 0;
  private place = '';
  private stay = 0;
  private readonly touch = matchMedia('(pointer: coarse)').matches;

  constructor(private readonly engine: Engine, private readonly ui: Ui, private readonly card: GlobeCard | null) {}

  private once(key: string, text: string, seconds?: number): void {
    if (this.said.has(key)) return;
    this.said.add(key);
    this.ui.say(text, seconds);
  }

  touched(): void {
    this.said.add('touch');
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
      if (t > 0.985 && this.idle > 3) this.once(`next${id}`, id === 'drowned' ? 'Into the bubble' : 'There is another one', 5);
    }
  }
}
