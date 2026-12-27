import { el } from './el';

/** The keeper's words at the bottom of the picture, and the invitation on the desk. */
export class StoryUi {
  private readonly line = el('p', { class: 'caption' });
  private readonly start = el('button', { type: 'button', class: 'begin', tabindex: '-1', 'aria-hidden': 'true' }, el('b', {}, 'Tell me the story'), el('small', {}, 'It walks for you. Scroll whenever you like'));
  private text: string | null = null;
  private invited = false;

  constructor(private readonly root: HTMLElement, begin: () => void) {
    this.start.addEventListener('click', () => {
      begin();
      this.start.blur();
    });
    root.append(this.line, this.start);
  }

  invite(on: boolean): void {
    if (on === this.invited) return;
    this.invited = on;
    this.start.classList.toggle('on', on);
    this.root.classList.toggle('inviting', on);
    this.start.tabIndex = on ? 0 : -1;
    this.start.setAttribute('aria-hidden', String(!on));
  }

  caption(text: string | null): void {
    if (text === this.text) return;
    this.text = text;
    this.root.classList.toggle('telling', text !== null);
    this.line.classList.remove('on');
    if (text === null) return;
    this.line.textContent = text;
    void this.line.offsetWidth; // starts the fade again
    this.line.classList.add('on');
  }
}
