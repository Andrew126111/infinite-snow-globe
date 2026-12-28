import { CLOSING, LETTERS, NOTE } from '../letters';
import { PLACES, type PlaceInfo } from '../places';
import type { WorldId } from '../worlds/types';
import { CARD_H, CARD_W, paintCard } from './paintings';
import { el } from './el';

const KEPT = 'isg-postcards';
const TRADITION = 'isg-tradition';

export interface JourneyEvents {
  jump(id: WorldId): void;
  /** make a globe of this place for somebody */
  send(id: WorldId, words: string): void;
}

function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private windows may refuse storage */
  }
}
function recall(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

/** What lies in the corner to be read: the note from the desk, the card of a place, or at the end a card for you to write. */
export type Slip = WorldId | 'note';

/** Everything the page says about the journey: where you are, the count, the greeting, the list of places and the postcards. */
export class JourneyUi {
  private readonly arrival = el('div', { class: 'arrival', role: 'status' });
  private readonly count = el('div', { class: 'count-down', 'aria-hidden': 'true' });
  private readonly greeting = el('div', { class: 'greeting', role: 'status' });
  private readonly here = el('button', { type: 'button', class: 'here', 'aria-haspopup': 'dialog' });
  private readonly offered = el('button', { type: 'button', class: 'offered', tabindex: '-1', 'aria-hidden': 'true' });
  private slip: Slip | null = null;
  private readonly list = el('ol', { class: 'places' });
  private readonly places: HTMLDialogElement;
  private readonly postcard = el('dialog', { class: 'postcard', 'aria-label': 'Postcard' });
  private readonly kept = new Set(recall(KEPT).split(',').filter(Boolean));
  private readonly paintings = new Map<WorldId, string>();
  private current: WorldId = 'desk';
  private shown: number | null = null;
  private timers: Record<string, number> = {};

  constructor(root: HTMLElement, private readonly route: readonly WorldId[], private readonly on: JourneyEvents) {
    const close = el('button', { type: 'button', class: 'close', 'aria-label': 'Close' }, '×');
    this.places = el('dialog', { 'aria-labelledby': 'd-places' }, close, el('h2', { id: 'd-places' }, 'New Year around the world'), this.list, el('p', { class: 'note' }, 'Beside every globe stands a postcard from the one with the red umbrella. Pick it up and it is yours to keep.'));
    close.addEventListener('click', () => this.places.close());
    for (const d of [this.places, this.postcard]) d.addEventListener('click', (e) => e.target === d && d.close());
    this.here.addEventListener('click', () => {
      this.fill();
      this.places.showModal();
    });
    this.offered.addEventListener('click', () => this.slip && this.slip !== 'note' && this.read(this.slip));
    root.append(this.offered, this.arrival, this.count, this.greeting, this.here, this.places, this.postcard);
    this.at('desk');
  }

  private flash(name: string, e: HTMLElement, seconds: number): void {
    clearTimeout(this.timers[name]);
    e.classList.add('on');
    this.timers[name] = window.setTimeout(() => e.classList.remove('on'), seconds * 1000);
  }

  /** Keeps the corner up to date. */
  at(id: WorldId): void {
    this.current = id;
    const i = this.route.indexOf(id);
    const next = PLACES[this.route[(i + 1) % this.route.length]!];
    const name = PLACES[id]?.name ?? 'Your desk';
    this.here.replaceChildren(el('b', {}, name), el('span', {}, next ? `Next: ${next.name}` : 'Next: back to the desk'));
    this.here.setAttribute('aria-label', `${name}. Show all places`);
  }

  arrive(id: WorldId): void {
    this.at(id);
    const p = PLACES[id];
    if (!p) return;
    this.greeting.classList.remove('on');
    this.arrival.replaceChildren(el('p', { class: 'where' }, id === 'home' ? p.name : `${p.name}, ${p.country}`), el('p', { class: 'spot' }, id === 'home' ? p.spot : `${p.spot} · 31 December, almost midnight`));
    this.flash('arrival', this.arrival, 4.5);
  }

  /** Shows a new number; returns true when it changed to a lower one. */
  counting(left: number | null): boolean {
    if (left === this.shown) return false;
    const before = this.shown;
    this.shown = left;
    if (left === null || left === 0 || left > 10 || (before !== null && left > before)) {
      this.count.classList.remove('on');
      return false;
    }
    this.arrival.classList.remove('on');
    this.count.textContent = String(left);
    this.count.classList.remove('on');
    void this.count.offsetWidth; // starts the animation again
    this.flash('count', this.count, 1.3);
    return true;
  }

  greet(p: PlaceInfo): void {
    const { text, lang, say, language } = p.greeting;
    this.arrival.classList.remove('on');
    this.greeting.replaceChildren(el('p', { class: 'wish', lang, dir: 'auto' }, text), ...(say ? [el('p', { class: 'say' }, `“${say}” · Happy New Year in ${language}`)] : []));
    this.flash('greeting', this.greeting, 6.5);
  }

  /**
   * Puts the traveller's words in the corner while their card is near, so that nobody has to pick it up to follow the
   * story, and so that keys and narrow screens reach it too. `desk` is the card at the end, which is yours to write.
   */
  offer(slip: Slip | null): void {
    const words = slip && (slip === 'note' ? NOTE : slip === 'desk' ? CLOSING : LETTERS[slip]);
    const next = words ? slip : null;
    if (next === this.slip) return;
    this.slip = next;
    this.offered.classList.toggle('on', !!next);
    const opens = !!next && next !== 'note';
    this.offered.tabIndex = opens ? 0 : -1;
    this.offered.setAttribute('aria-hidden', String(!next));
    if (!next || !words) return;
    this.offered.classList.toggle('note', !opens);
    this.offered.replaceChildren(
      ...(opens ? [el('img', { src: this.painting(next), alt: '' })] : []),
      el('span', { class: 'hand' }, words),
      ...(opens ? [el('small', {}, next === 'desk' ? 'Write the last card' : next === 'home' ? 'Their last postcard' : `Postcard from ${PLACES[next]!.name}`)] : []));
  }

  private painting(id: WorldId): string {
    let url = this.paintings.get(id);
    if (!url) this.paintings.set(id, (url = paintCard(id === 'desk' ? 'home' : id, PLACES[id]?.name ?? 'Your home').toDataURL('image/jpeg', 0.88)));
    return url;
  }

  private fill(): void {
    this.list.replaceChildren(...this.route.filter((id) => PLACES[id]).map((id) => {
      const p = PLACES[id]!;
      const go = el('button', { type: 'button', class: 'go' }, el('b', {}, p.name), el('small', {}, id === this.current ? 'You are here' : id === 'home' ? 'The way back' : `${p.spot}, ${p.country}`));
      if (id === this.current) go.setAttribute('aria-current', 'location');
      go.addEventListener('click', () => {
        this.places.close();
        if (id !== this.current) this.on.jump(id);
      });
      const row = el('li', {}, go);
      if (this.kept.has(id)) {
        const card = el('button', { type: 'button', class: 'mini', 'aria-label': `Postcard from ${p.name}` }, el('img', { src: this.painting(id), alt: '' }));
        card.addEventListener('click', () => this.read(id));
        row.append(card);
      }
      return row;
    }));
  }

  /** Opens the postcard, and keeps it. The one from the desk is empty: it is yours to write. */
  read(id: WorldId): void {
    const p = PLACES[id];
    if (!p && id !== 'desk') return;
    if (p) {
      this.kept.add(id);
      remember(KEPT, [...this.kept].join(','));
    }
    const close = el('button', { type: 'button', class: 'close', 'aria-label': 'Close' }, '×');
    close.addEventListener('click', () => this.postcard.close());
    const send = el('button', { type: 'button', class: 'main' }, 'Send it with a globe');
    let words: HTMLTextAreaElement | null = null;
    if (!p) {
      words = el('textarea', { class: 'hand', rows: '4', maxlength: '80', 'aria-label': 'What does your family do?', placeholder: 'At our house, we…' });
      words.value = recall(TRADITION);
      words.addEventListener('input', () => remember(TRADITION, words!.value));
    }
    send.addEventListener('click', () => {
      this.postcard.close();
      if (this.places.open) this.places.close();
      this.on.send(p ? id : 'home', words?.value ?? '');
    });
    const letter = LETTERS[id];
    this.postcard.replaceChildren(close,
      el('img', { class: 'front', src: this.painting(id), width: String(CARD_W), height: String(CARD_H), alt: `Painted postcard of ${p?.name ?? 'your home'}` }),
      el('div', { class: 'back' },
        el('h2', {}, !p ? 'The last card is yours' : id === 'home' ? 'Home' : `${p.name}, ${p.country}`),
        ...(letter ? [el('p', { class: 'hand' }, letter)] : []),
        el('p', { class: letter ? 'fact' : '' }, p?.celebrate ?? PLACES.home!.celebrate),
        ...(words ? [words] : p?.tryIt ? [el('p', { class: 'fact' }, el('b', {}, 'Try it. '), p.tryIt)] : []),
        ...(p?.greeting.say ? [el('p', { class: 'wish-line' }, el('b', { lang: p.greeting.lang, dir: 'auto' }, p.greeting.text), el('small', {}, `“${p.greeting.say}”, Happy New Year in ${p.greeting.language}`))] : []),
        send));
    if (!this.postcard.open) this.postcard.showModal();
  }
}
