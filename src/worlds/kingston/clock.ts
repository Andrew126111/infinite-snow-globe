import { clamp, lerp, smoothstep } from '../../core/math';

/**
 * Midnight, as fractions of this world's track.
 *
 * The hour begins at `first`: the bell strikes twelve times on the way to `stop`. From `fuse` on the
 * fireworks are in the air. With the twelfth stroke time stands still, and at `go` it runs on.
 */
export const MIDNIGHT = { first: 0.3, fuse: 0.45, stop: 0.52, go: 0.73 } as const;
export const STROKES = 12;
/** seconds of fireworks before the moment they freeze */
export const FUSE = 4.6;

/** How many of the first eleven strokes should have been heard at this point of the track. */
export function strokesAt(t: number): number {
  if (t < MIDNIGHT.first) return 0;
  return clamp(1 + Math.floor(((t - MIDNIGHT.first) / (MIDNIGHT.stop - 0.01 - MIDNIGHT.first)) * (STROKES - 2) + 1e-6), 1, STROKES - 1);
}

/** What the tower clock shows, in minutes after midnight. */
export function minutesAt(t: number): number {
  if (t < MIDNIGHT.first) return lerp(-3.4, 0, clamp(t / MIDNIGHT.first));
  return t < MIDNIGHT.go ? 0 : 1.6 * ((t - MIDNIGHT.go) / (1 - MIDNIGHT.go));
}

/** Angles of the two hands, clockwise from twelve. */
export function handAngles(minutes: number): { hour: number; minute: number } {
  return { hour: (minutes / 720) * Math.PI * 2, minute: (minutes / 60) * Math.PI * 2 };
}

export type ClockEvent = 'stroke' | 'stop' | 'go' | null;

/**
 * The one clock of this world.
 *
 * Everything that falls, drifts, burns or breathes is a function of `time`. Stop this number and the
 * whole night hangs in the air; nothing else has to know about it. Only the camera, and whatever you
 * touch, live on real time.
 *
 * `show` is the same clock counted from the start of the fireworks. It arrives at `freezeAt` exactly
 * when time stops, however fast you go: it runs normally, but never lags behind your place on the track.
 */
export class WorldClock {
  time = 100;
  /** seconds of world time that passed in the last step */
  dt = 0;
  show: number;
  phase: 'before' | 'fuse' | 'still' | 'after' = 'before';
  /** 0 = time runs, 1 = it stands still */
  still = 0;
  /** 1 just after time started again, then fading: things that hung there make up for it */
  rush = 0;
  /** seconds since the bell was last struck, in real time: its swing dies away even while time stands still */
  ringing = 99;
  private struck = 0;

  constructor(readonly freezeAt: number) {
    this.show = freezeAt - FUSE;
  }

  step(dt: number, t: number, calm = false): ClockEvent {
    this.ringing += dt;
    this.rush *= Math.exp(-1.5 * dt);
    let event: ClockEvent = null;
    if (this.phase !== 'before' && t < MIDNIGHT.first + 0.05) this.reset(); // walked back out of midnight
    if (this.phase === 'before' && t >= MIDNIGHT.fuse) this.phase = 'fuse';

    if (this.phase === 'before') this.dt = dt;
    else if (this.phase === 'fuse') {
      const left = this.freezeAt - this.show;
      // the last half second is stretched, so everything glides to a halt
      const due = this.freezeAt - FUSE + FUSE * smoothstep(MIDNIGHT.fuse, MIDNIGHT.stop + 0.03, t);
      const next = Math.min(this.freezeAt, Math.max(this.show + dt * clamp(left / 0.5, 0.05, 1), due));
      this.dt = next - this.show;
      this.show = next;
      this.still = 1 - clamp((this.freezeAt - next) / 0.5);
      if (this.freezeAt - next < 0.004) {
        this.show = this.freezeAt;
        this.still = 1;
        this.phase = 'still';
        this.struck = STROKES;
        this.ringing = 0;
        event = 'stop';
      }
    } else {
      if (this.phase === 'still' && t >= MIDNIGHT.go) {
        this.phase = 'after';
        this.rush = 1;
        event = 'go';
      }
      if (this.phase === 'still') this.dt = 0;
      else {
        this.still *= Math.exp(-7 * dt);
        this.dt = dt * (1 - this.still) * (1 + this.rush * (calm ? 0.2 : 0.9));
        this.show += this.dt;
      }
    }
    this.time += this.dt;

    if (this.phase === 'before' || this.phase === 'fuse') {
      const due = strokesAt(t);
      if (due < this.struck) this.struck = due;
      // a fast walker still hears separate strokes
      if (due > this.struck && this.ringing > 0.85) {
        this.struck = due;
        this.ringing = 0;
        event ??= 'stroke';
      }
    }
    return event;
  }

  /** Time while this world is still a model in a globe: nothing but the snow is going on. */
  idle(dt: number): void {
    if (this.phase !== 'before') this.reset();
    this.dt = dt;
    this.time += dt;
  }

  private reset(): void {
    this.phase = 'before';
    this.still = this.rush = 0;
    this.struck = 0;
    this.show = this.freezeAt - FUSE;
  }
}
