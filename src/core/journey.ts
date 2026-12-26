import { CONFIG } from '../config';
import { clamp } from './math';

export interface Place {
  /** how many worlds have been entered since the start; worldIndex modulo the world count picks the world */
  step: number;
  phase: 'world' | 'dive';
  /** 0..1 within the phase */
  t: number;
}

/**
 * The whole site is one long track: world, dive, world, dive, ... repeating for ever.
 * This class turns pushes (wheel, swipe, keys) into a smooth position on that track.
 * Inside a world you drift with weight. Inside a dive the shot takes over and plays to its end in
 * the direction you were going, so it never stops half way through the glass by accident.
 */
export class Journey {
  position = 0;
  velocity = 0;
  /** direction of the last deliberate push: +1 deeper, -1 back out */
  heading = 1;
  private readonly loopLength: number;

  /** @param lengths seconds each world's track takes at speed 1 */
  constructor(private readonly lengths: readonly number[]) {
    this.loopLength = lengths.reduce((a, b) => a + b + CONFIG.journey.diveSeconds, 0);
  }

  locate(s = this.position): Place {
    const loops = Math.floor(s / this.loopLength);
    let rest = s - loops * this.loopLength;
    for (let i = 0; i < this.lengths.length; i++) {
      const step = loops * this.lengths.length + i;
      const len = this.lengths[i]!;
      if (rest < len) return { step, phase: 'world', t: rest / len };
      rest -= len;
      if (rest < CONFIG.journey.diveSeconds) return { step, phase: 'dive', t: rest / CONFIG.journey.diveSeconds };
      rest -= CONFIG.journey.diveSeconds;
    }
    return { step: (loops + 1) * this.lengths.length, phase: 'world', t: 0 };
  }

  /** Track position of a place; the inverse of `locate`. */
  positionOf(p: Place): number {
    const n = this.lengths.length;
    const loops = Math.floor(p.step / n);
    let s = loops * this.loopLength;
    const k = p.step - loops * n;
    for (let i = 0; i < k; i++) s += this.lengths[i]! + CONFIG.journey.diveSeconds;
    return p.phase === 'world' ? s + p.t * this.lengths[k]! : s + this.lengths[k]! + p.t * CONFIG.journey.diveSeconds;
  }

  push(amount: number): void {
    if (amount === 0) return;
    this.heading = Math.sign(amount);
    this.velocity = clamp(this.velocity + amount, -CONFIG.journey.maxSpeed, CONFIG.journey.maxSpeed);
  }

  /**
   * @param limits track range that is currently allowed; the ends move once worlds finish loading.
   *   `speed` eases you down to a limit, so you cannot rush past a big moment.
   */
  step(dt: number, limits: { min: number; max: number; speed?: number }): void {
    const place = this.locate();
    if (place.phase === 'dive') {
      // Hand the speed over to the shot.
      const c = CONFIG.journey;
      this.velocity = clamp(this.velocity, -c.diveRush, c.diveRush);
      const k = 1 - Math.exp(-(this.velocity * this.heading > 1 ? c.rushGrip : c.diveGrip) * dt);
      this.velocity += (this.heading - this.velocity) * k;
    } else {
      this.velocity *= Math.exp(-CONFIG.journey.friction * dt);
      const cap = limits.speed ?? CONFIG.journey.maxSpeed;
      const over = Math.abs(this.velocity) - cap;
      if (over > 0) this.velocity -= Math.sign(this.velocity) * over * (1 - Math.exp(-5 * dt));
      // Turned back right after arriving: the glass is still close, so it pulls you in.
      const start = this.positionOf({ ...place, t: 0 });
      if (this.heading < 0 && start > 0 && this.position - start < 0.5) this.velocity = Math.min(this.velocity, -0.25);
      // Moving, and close in front of the next globe: it draws you in. Standing still you can stay and play with it.
      const end = this.positionOf({ ...place, t: 1 });
      if (this.velocity > 0.12 && end - this.position < CONFIG.journey.pull) this.velocity = Math.max(this.velocity, Math.min(this.velocity + 3 * dt, CONFIG.journey.pullSpeed));
      if (Math.abs(this.velocity) < 1e-4) this.velocity = 0;
    }
    const next = this.position + this.velocity * dt;
    this.position = clamp(next, limits.min, limits.max);
    if (this.position !== next) this.velocity = 0;
  }
}
