import { clamp, smoothstep } from '../../core/math';

/**
 * The last minute of the year, as fractions of this world's track.
 *
 * You are the clock: the seconds only pass while you travel. At "1" everything stops, and the last
 * second holds for as long as the street is folded. Midnight strikes when you come out of it.
 */
export const NIGHT = { count: 0.04, stop: 0.325, strike: 0.7 } as const;

const counted = (t: number): number => clamp((t - NIGHT.count) / (NIGHT.stop - NIGHT.count));

/** What the clock on the tower shows: 59 .. 1, then 0 = the new year. */
export const secondsLeft = (t: number): number => (t >= NIGHT.strike ? 0 : Math.max(1, Math.ceil(59 - 58 * counted(t))));

/** Speed of everything that moves by itself: 1 = normal, almost 0 in the last second. */
export const flow = (t: number): number => 1 - 0.985 * smoothstep(NIGHT.stop - 0.012, NIGHT.stop + 0.02, t) * (1 - smoothstep(NIGHT.strike - 0.012, NIGHT.strike, t));

/**
 * Which moment of the firework show you see. Somebody always starts too early: the first shells open
 * during the last seconds, bound to your steps like the countdown, and hang there until midnight.
 * @param seconds length of the track, @param after world seconds since the freeze
 */
export const showTime = (t: number, seconds: number, freeze: number, after: number): number => (t < NIGHT.stop ? freeze - (NIGHT.stop - t) * seconds : freeze + after);

/** The ball's way down its mast: 0 = top, 1 = landed. */
export const ballDrop = (t: number): number => 0.93 * counted(t) + 0.07 * smoothstep(NIGHT.strike - 0.008, NIGHT.strike + 0.004, t);

/** The new year this site is counting towards. In the first months it still shows the one that just began. */
export const newYear = (now: Date): number => now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0);
