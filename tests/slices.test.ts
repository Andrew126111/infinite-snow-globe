import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { breathe, setSlice } from '../src/core/slices';

/** Does `total` ms of work in steps of 1 ms while frames take `frame` ms; counts the frames it needed. */
async function load(total: number, frame: number): Promise<number> {
  let now = 1000;
  let frames = 0;
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => {
    now += frame;
    frames++;
    f();
  });
  for (let i = 0; i < total; i++) {
    now += 1;
    await breathe();
  }
  return frames;
}

describe('slices', () => {
  beforeEach(() => setSlice(5));
  afterEach(() => vi.unstubAllGlobals());

  it('works about 5 ms per frame while frames are fast', async () => {
    const frames = await load(300, 12);
    expect(frames).toBeGreaterThan(45);
    expect(frames).toBeLessThan(65);
  });
  it('is not thrown off by a single late frame', async () => {
    await load(100, 12);
    await load(5, 60);
    expect(await load(100, 12)).toBeGreaterThan(15);
  });
  it('takes bigger slices where frames are slow, so loading does not drag on', async () => {
    expect(await load(300, 100)).toBeLessThan(18);
  });
});
