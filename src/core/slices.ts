/**
 * Building a world takes about a second of work. Done in one go it would freeze the picture, so it is
 * cut into slices: builders call `breathe()` often, and once a slice has used up its few
 * milliseconds, the rest waits until the next frame has been drawn.
 */
let started = 0;
let budget = 40;
let pace = 16;
/** Milliseconds between two frames that count as slow: under 36 per second. */
const SLOW = 28;

/** Milliseconds of building per frame: plenty before the first picture, little while someone is flying. */
export function setSlice(ms: number): void {
  budget = ms;
}

export async function breathe(): Promise<void> {
  const now = performance.now();
  // Where frames stay slow, tiny slices would make loading take minutes, so work as long as the drawing does.
  if (now - started < (pace > SLOW ? Math.max(budget, Math.min(pace, 40)) : budget)) return;
  await nextFrame();
  started = performance.now();
  pace += (Math.min(started - now, 200) - pace) * 0.1; // one late frame changes little
}

/** After the next frame has been drawn. Hidden tabs draw nothing, so a timer keeps them loading. */
export function nextFrame(): Promise<void> {
  return new Promise((done) => {
    const timer = setTimeout(done, 120);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      setTimeout(done, 0);
    });
  });
}
