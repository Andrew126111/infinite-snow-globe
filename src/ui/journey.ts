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

/** Everything the page says about the journey: where you are, the count, the greeting, the list of places and the postcards. */
export class JourneyUi {
  private readonly arrival = el('div', { class: 'arrival', role: 'status' });
  private readonly count = el('div', { class: 'count-down', 'aria-hidden': 'true' });
  private readonly greeting = el('div', { class: 'greeting', role: 'status' });
  private readonly here = el('button', { type: 'button', class: 'here', 'aria-haspopup': 'dialog' });
  private readonly offered = el('button', { type: 'button', class: 'offered', tabindex: '-1', 'aria-hidden': 'true' });
  private offeredId: WorldId | null = null;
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
    this.places = el('dialog', { 'aria-labelledby': 'd-places' }, close, el('h2', { id: 'd-places' }, 'New Year around the world'), this.list, el('p', { class: 'note' }, 'Every globe has a postcard beside it. Pick it up and it is yours to keep.'));
    close.addEventListener('click', () => this.places.close());
    for (const d of [this.places, this.postcard]) d.addEventListener('click', (e) => e.target === d && d.close());
    this.here.addEventListener('click', () => {
      this.fill();
      this.places.showModal();
    });
    this.offered.addEventListener('click', () => this.offeredId && this.read(this.offeredId));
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

  /** A small picture of the postcard while its globe is near: on a narrow screen the card itself may be out of sight, and keys cannot reach it. */
  offer(id: WorldId | null): void {
    const p = id && PLACES[id];
    const next = p ? id : null;
    if (next === this.offeredId) return;
    this.offeredId = next;
    this.offered.classList.toggle('on', !!p);
    this.offered.tabIndex = p ? 0 : -1;
    this.offered.setAttribute('aria-hidden', String(!p));
    if (!p) return;
    this.offered.setAttribute('aria-label', `Read the postcard from ${p.name}`);
    this.offered.replaceChildren(el('img', { src: this.painting(next!), alt: '' }));
  }

  private painting(id: WorldId): string {
    let url = this.paintings.get(id);
    if (!url) this.paintings.set(id, (url = paintCard(id, PLACES[id]!.name).toDataURL('image/jpeg', 0.88)));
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

  /** Opens the postcard, and keeps it. */
  read(id: WorldId): void {
    const p = PLACES[id];
    if (!p) return;
    this.kept.add(id);
    remember(KEPT, [...this.kept].join(','));
    const close = el('button', { type: 'button', class: 'close', 'aria-label': 'Close' }, '×');
    close.addEventListener('click', () => this.postcard.close());
    const send = el('button', { type: 'button', class: 'main' }, 'Send it with a globe');
    let words: HTMLTextAreaElement | null = null;
    if (id === 'home') {
      words = el('textarea', { rows: '3', maxlength: '80', 'aria-label': 'What does your family do?', placeholder: 'What does your family do? Write it here' });
      words.value = recall(TRADITION);
      words.addEventListener('input', () => remember(TRADITION, words!.value));
    }
    send.addEventListener('click', () => {
      this.postcard.close();
      if (this.places.open) this.places.close();
      this.on.send(id, words?.value ?? '');
    });
    const { greeting } = p;
    this.postcard.replaceChildren(close,
      el('img', { class: 'front', src: this.painting(id), width: String(CARD_W), height: String(CARD_H), alt: `Painted postcard of ${p.name}` }),
      el('div', { class: 'back' },
        el('h2', {}, id === 'home' ? 'Home' : `${p.name}, ${p.country}`),
        el('p', {}, p.celebrate),
        words ?? el('p', {}, el('b', {}, 'Try it. '), p.tryIt),
        ...(greeting.say ? [el('p', { class: 'wish-line' }, el('b', { lang: greeting.lang, dir: 'auto' }, greeting.text), el('small', {}, `“${greeting.say}”, Happy New Year in ${greeting.language}`))] : []),
        send));
    if (!this.postcard.open) this.postcard.showModal();
  }
}
