import { DirectionalLight, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { Moonlight, MOON_PATCH, patchFor } from '../src/worlds/street/moonlight';

describe('Moonlight', () => {
  const make = () => {
    const moon = new DirectionalLight();
    moon.shadow.mapSize.setScalar(2048);
    const light = new Moonlight(moon, new Vector3(55, 92, -62));
    /** follows, and says if the shadow had to be drawn */
    const drawn = (z: number, moving: number[] = [], state = ''): boolean => {
      light.follow(z, moving, state);
      const { needsUpdate } = moon.shadow;
      moon.shadow.needsUpdate = false;
      return needsUpdate;
    };
    return { moon, drawn };
  };
  it('draws once and then only when the patch steps along', () => {
    const { moon, drawn } = make();
    expect(drawn(0)).toBe(true);
    expect(drawn(0.3)).toBe(false);
    expect(drawn(-3)).toBe(true);
    expect(drawn(-3.2)).toBe(false);
    const texel = MOON_PATCH / 2048;
    expect(Math.abs(moon.target.position.z / texel - Math.round(moon.target.position.z / texel))).toBeLessThan(1e-6);
  });
  it('keeps drawing while something moves near it, or when the scene changes', () => {
    const { drawn } = make();
    drawn(0);
    expect(drawn(0, [20])).toBe(true);
    expect(drawn(0, [20])).toBe(true);
    expect(drawn(0, [-134])).toBe(false);
    expect(drawn(0, [], 'far')).toBe(true);
  });
  it('stays with the model while the city is still in the globe', () => {
    expect(patchFor(-150, false)).toBe(0);
    expect(patchFor(-100, true)).toBe(-124);
  });
});
