import { CONFIG } from '../config';

/**
 * Decides how many pixels to draw. It steps down when frames stay slow and steps back up when they
 * keep pace with the screen. A screen never shows frames faster than it refreshes, so there is no way
 * to see how much time is left over: stepping up is a try, and each failed try makes the next one wait longer.
 */
export class Sharpness {
  scale = 1;
  private slow = 0;
  private good = 0;
  private wait: number = CONFIG.adapt.retrySeconds;
  private sinceRaise = Infinity;

  /** @param hold true during a dive: a short heavy moment says nothing about the place itself. Returns true when the scale changed. */
  step(frameMs: number, dt: number, hold = false): boolean {
    const a = CONFIG.adapt;
    if (hold) {
      this.slow = this.good = 0;
      return false;
    }
    this.sinceRaise += dt;
    this.slow = frameMs > a.slowMs ? this.slow + dt : Math.max(0, this.slow - dt);
    this.good = frameMs < a.goodMs ? this.good + dt : 0;
    if (this.slow > a.settleSeconds && this.scale > a.minScale) {
      this.wait = this.sinceRaise < a.retrySeconds * 2 ? Math.min(a.maxRetrySeconds, this.wait * 3) : a.retrySeconds;
      this.scale = Math.max(a.minScale, this.scale * a.step);
      this.slow = this.good = 0;
      return true;
    }
    if (this.good > this.wait && this.scale < 1) {
      this.scale = Math.min(1, this.scale / a.step);
      this.slow = this.good = this.sinceRaise = 0;
      return true;
    }
    return false;
  }
}
