import { CONFIG } from '../config';
import { cleanText, encodeCard, type GlobeCard, SHARE_WORLDS, type ShareWorld } from '../share/link';

export interface Settings {
  quality: 'auto' | 'low' | 'medium' | 'high';
  muted: boolean;
  /** null = follow the system setting */
  calm: boolean | null;
}
const KEY = 'isg-settings';

export function loadSettings(): Settings {
  const fallback: Settings = { quality: 'auto', muted: false, calm: null };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return {
      quality: (['auto', 'low', 'medium', 'high'] as const).find((q) => q === s.quality) ?? fallback.quality,
      muted: s.muted === true,
      calm: typeof s.calm === 'boolean' ? s.calm : null,
    };
  } catch {
    return fallback; // private windows may refuse storage
  }
}
export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* not important enough to bother anyone */
  }
}

type Child = Node | string;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string | boolean> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'boolean') e.toggleAttribute(k, v);
    else e.setAttribute(k, v);
  }
  e.append(...children); // strings become text nodes, never markup
  return e;
}
function icon(path: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', path);
  s.append(p);
  return s;
}
const ICONS = {
  sound: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM15 9a4.2 4.2 0 0 1 0 6M17.5 6.5a7.7 7.7 0 0 1 0 11',
  silent: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9.5l5 5M20.5 9.5l-5 5',
  globe: 'M12 3.5a7 7 0 0 1 4.6 12.3H7.4A7 7 0 0 1 12 3.5zM6.6 16h10.8l1.4 4.5H5.2z',
  settings: 'M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9M15 5.5v4M9 14.5v4',
};
const WORLD_NAMES: Record<ShareWorld, [string, string]> = {
  city: ['Snow city', 'Two in the morning, still snowing'],
  drowned: ['Drowned city', 'The same streets, under the sea'],
  egypt: ['Giza', 'Midnight beside the pyramids'],
  chongqing: ['Chongqing', 'Midnight under the river'],
  kingston: ['Kingston at midnight', 'New Year on a snowy campus'],
  tokyo: ['Asakusa', 'The first temple bell of the year'],
  home: ['Home', 'A quiet street, a little after midnight'],
};

export interface UiEvents {
  mute(muted: boolean): void;
  calm(on: boolean): void;
  /** settings that need the page to start again */
  restart(): void;
}

/** The few things that are not in the scene: hints that fade, three small buttons, two dialogs. */
export class Ui {
  private readonly hint = el('p', { class: 'hint', role: 'status' });
  private readonly bar: HTMLElement;
  private readonly soundButton: HTMLButtonElement;
  private hintTimer = 0;
  private barTimer = 0;

  constructor(root: HTMLElement, private readonly settings: Settings, calmNow: boolean, private readonly on: UiEvents) {
    const button = (label: string, path: string, click: () => void): HTMLButtonElement => {
      const b = el('button', { type: 'button', 'aria-label': label, title: label }, icon(path));
      b.addEventListener('click', click);
      return b;
    };
    this.soundButton = button('Sound', ICONS.sound, () => this.setMuted(!this.settings.muted));
    const maker = this.maker();
    const options = this.options(calmNow);
    this.bar = el('div', { class: 'bar' }, button('Make your own globe', ICONS.globe, () => maker.showModal()), button('Settings', ICONS.settings, () => options.showModal()), this.soundButton);
    root.append(this.hint, this.bar, maker, options);
    this.showSound();
    const wake = (): void => {
      this.bar.classList.add('awake');
      clearTimeout(this.barTimer);
      this.barTimer = window.setTimeout(() => this.bar.classList.remove('awake'), 3200);
    };
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    wake();
  }

  /** Shows a line at the bottom for a while. */
  say(text: string, seconds = 5): void {
    clearTimeout(this.hintTimer);
    this.hint.textContent = text;
    this.hint.classList.add('on');
    this.hintTimer = window.setTimeout(() => this.hush(), seconds * 1000);
  }
  hush(): void {
    this.hint.classList.remove('on');
  }

  setMuted(m: boolean): void {
    this.settings.muted = m;
    saveSettings(this.settings);
    this.showSound();
    this.on.mute(m);
  }
  private showSound(): void {
    const m = this.settings.muted;
    this.soundButton.replaceChildren(icon(m ? ICONS.silent : ICONS.sound));
    this.soundButton.setAttribute('aria-pressed', String(!m));
    this.soundButton.title = m ? 'Sound is off (M)' : 'Sound is on (M)';
  }

  private dialog(title: string, ...children: Child[]): HTMLDialogElement {
    const close = el('button', { type: 'button', class: 'close', 'aria-label': 'Close' }, '×');
    const id = `d-${title.replace(/\W+/g, '-').toLowerCase()}`;
    const d = el('dialog', { 'aria-labelledby': id }, close, el('h2', { id }, title), ...children);
    close.addEventListener('click', () => d.close());
    d.addEventListener('click', (e) => {
      if (e.target === d) d.close(); // the backdrop counts as the dialog itself
    });
    return d;
  }

  private maker(): HTMLDialogElement {
    const { maxName, maxMessage } = CONFIG.share;
    const name = el('input', { id: 'g-name', maxlength: String(maxName), autocomplete: 'off', placeholder: 'Mia' });
    const message = el('textarea', { id: 'g-message', rows: '2', maxlength: String(maxMessage), placeholder: 'Meet me where the lamps go out' });
    const count = el('span', { class: 'count' }, `0 / ${maxMessage}`);
    const worlds = el('fieldset', {}, el('legend', {}, 'The world inside'), ...SHARE_WORLDS.map((w, i) => el('label', { class: 'world' }, el('input', { type: 'radio', name: 'world', value: w, checked: i === 0 }), el('span', {}, el('b', {}, WORLD_NAMES[w][0]), el('small', {}, WORLD_NAMES[w][1])))));
    const link = el('input', { id: 'g-link', readonly: true, 'aria-label': 'Link to your globe' });
    const copy = el('button', { type: 'button' }, 'Copy link');
    const open = el('button', { type: 'button', class: 'main' }, 'Look inside');
    const result = el('div', { class: 'result', hidden: true }, link, el('div', { class: 'row' }, copy, open));
    const make = el('button', { type: 'submit', class: 'main' }, 'Make the globe');
    const error = el('p', { class: 'error', role: 'alert' });
    const form = el('form', { autocomplete: 'off' },
      el('label', { for: 'g-name' }, 'Who is it for?'), name,
      el('label', { for: 'g-message' }, 'Words to hang over the street', count), message,
      worlds, error, make, result,
      el('p', { class: 'note' }, 'Everything is kept inside the link itself. Nothing is stored on a server, so anyone with the link can read it.'));

    const stale = (): void => {
      count.textContent = `${Array.from(message.value).length} / ${maxMessage}`;
      result.hidden = true;
      make.hidden = false;
      error.textContent = '';
    };
    form.addEventListener('input', (e) => {
      if (e.target !== link) stale();
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const card: GlobeCard = {
        name: cleanText(name.value, maxName),
        message: cleanText(message.value, maxMessage),
        world: SHARE_WORLDS.find((w) => w === new FormData(form).get('world')) ?? 'city',
      };
      if (!card.name && !card.message) {
        error.textContent = 'Write a name or a few words first.';
        name.focus();
        return;
      }
      link.value = `${location.origin}${location.pathname}#g=${encodeCard(card)}`;
      result.hidden = false;
      make.hidden = true;
      link.focus();
      link.select();
    });
    copy.addEventListener('click', () => {
      const done = (): void => {
        copy.textContent = 'Copied';
        setTimeout(() => (copy.textContent = 'Copy link'), 1800);
      };
      navigator.clipboard?.writeText(link.value).then(done, () => link.select());
    });
    open.addEventListener('click', () => {
      history.replaceState(null, '', link.value);
      this.on.restart();
    });
    return this.dialog('Make your own globe', form);
  }

  private options(calmNow: boolean): HTMLDialogElement {
    const quality = el('select', { id: 's-quality' }, ...([['auto', 'Automatic'], ['low', 'Light'], ['medium', 'Balanced'], ['high', 'Full']] as const).map(([v, t]) => el('option', { value: v, selected: this.settings.quality === v }, t)));
    quality.addEventListener('change', () => {
      this.settings.quality = quality.value as Settings['quality'];
      saveSettings(this.settings);
      this.on.restart();
    });
    const calm = el('input', { type: 'checkbox', id: 's-calm', checked: calmNow });
    calm.addEventListener('change', () => {
      this.settings.calm = calm.checked;
      saveSettings(this.settings);
      this.on.calm(calm.checked);
    });
    return this.dialog('Settings',
      el('div', { class: 'line' }, el('label', { for: 's-quality' }, 'Picture quality'), quality),
      el('div', { class: 'line' }, el('label', { for: 's-calm' }, 'Calmer camera, no flashes'), calm),
      el('dl', {},
        el('dt', {}, 'Travel'), el('dd', {}, 'Scroll, swipe up or down, W and S'),
        el('dt', {}, 'Look'), el('dd', {}, 'Drag, or A and D'),
        el('dt', {}, 'Shake'), el('dd', {}, 'Drag the globe, or Space. Inside a world, Space calls a very large hand'),
        el('dt', {}, 'Touch'), el('dd', {}, 'Click lamps, cars, windows, whales'),
        el('dt', {}, 'Sound'), el('dd', {}, 'M')));
  }

  /** Leaves a plain sentence when the 3D view cannot start. */
  static fail(root: HTMLElement, text: string): void {
    root.replaceChildren(el('p', { class: 'fail', role: 'alert' }, text));
  }
}
