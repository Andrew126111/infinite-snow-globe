import { CONFIG } from '../config';

export interface InputEvents {
  /** pointer went down; return true to grab the globe instead of looking around */
  grab(x: number, y: number): boolean;
  drag(dx: number, dy: number): void;
  drop(): void;
  look(dx: number, dy: number): void;
  tap(x: number, y: number): void;
  /** any first gesture; browsers only allow sound after one */
  wake(): void;
  key(key: string): void;
}

/** Mouse, touch and keyboard, reduced to "push along the track", "look", "hold the globe" and "tap". */
export class Input {
  private thrust = 0;
  private readonly down = new Set<string>();
  private pointer: { id: number; x: number; y: number; sx: number; sy: number; time: number; mode: 'globe' | 'look'; touch: boolean } | null = null;
  private readonly abort = new AbortController();

  constructor(canvas: HTMLElement, private readonly on: InputEvents) {
    const o = { signal: this.abort.signal };
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : 1; // Firefox reports lines
      this.thrust += Math.max(-160, Math.min(160, e.deltaY * unit)) * CONFIG.journey.wheel;
      on.wake();
    }, { ...o, passive: false });

    canvas.addEventListener('pointerdown', (e) => {
      if (this.pointer) return;
      on.wake();
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(e.pointerId);
      const mode = on.grab(e.clientX, e.clientY) ? 'globe' : 'look';
      this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, time: performance.now(), mode, touch: e.pointerType === 'touch' };
      canvas.classList.add('holding');
    }, o);
    canvas.addEventListener('pointermove', (e) => {
      const p = this.pointer;
      if (!p || p.id !== e.pointerId) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (p.mode === 'globe') on.drag(dx, dy);
      else if (p.touch) {
        // on a phone: up and down travels, left and right looks
        this.thrust -= dy * CONFIG.journey.swipe;
        on.look(dx * 1.6, 0);
      } else on.look(dx, dy);
    }, o);
    const end = (e: PointerEvent): void => {
      const p = this.pointer;
      if (!p || p.id !== e.pointerId) return;
      this.pointer = null;
      canvas.classList.remove('holding');
      if (p.mode === 'globe') on.drop();
      if (e.type === 'pointerup' && performance.now() - p.time < 320 && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 9) on.tap(e.clientX, e.clientY);
    };
    canvas.addEventListener('pointerup', end, o);
    canvas.addEventListener('pointercancel', end, o);

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(k)) e.preventDefault();
      on.wake();
      if (!e.repeat) on.key(k);
      this.down.add(k);
    }, o);
    window.addEventListener('keyup', (e) => this.down.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key), o);
    window.addEventListener('blur', () => this.down.clear(), o);
  }

  /** Track push collected since the last frame. */
  takeThrust(dt: number): number {
    const has = (...k: string[]): number => (k.some((x) => this.down.has(x)) ? 1 : 0);
    const t = this.thrust + (has('w', 'ArrowUp') - has('s', 'ArrowDown')) * CONFIG.journey.keyThrust * 2.4 * dt;
    this.thrust = 0;
    this.on.look((has('a', 'ArrowLeft') - has('d', 'ArrowRight')) * 420 * dt, 0);
    return t;
  }

  dispose(): void {
    this.abort.abort();
  }
}
