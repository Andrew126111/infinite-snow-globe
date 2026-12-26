import { DirectionalLight, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { lookQuat, Pose } from '../src/core/math';
import { roomGlobe, roomOrigin, windowInView } from '../src/worlds/street/apartment';
import { Moonlight, MOON_PATCH, patchFor } from '../src/worlds/street/moonlight';

const eye = (pos: Vector3, look: Vector3, fov = 45): Pose => {
  const p = new Pose();
  p.pos.copy(pos);
  p.fov = fov;
  lookQuat(pos, look, p.quat);
  return p;
};

describe('windowInView', () => {
  const globe = roomGlobe();
  const atDesk = globe.clone().add(new Vector3(0.47, 0.2, 0.03));
  const window = roomOrigin().add(new Vector3(0, 1.6, 0));
  it('is false at the desk, also with the wide lens of the dive', () => {
    expect(windowInView(eye(atDesk, globe, 36))).toBe(false);
    expect(windowInView(eye(globe.clone().add(new Vector3(0.1, 0.1, 0)), globe, 62))).toBe(false);
  });
  it('is true once you look round, on the way in, and in the street', () => {
    expect(windowInView(eye(atDesk, window))).toBe(true);
    expect(windowInView(eye(roomOrigin().add(new Vector3(-0.3, 1.5, 0)), globe))).toBe(true);
    expect(windowInView(eye(new Vector3(0, 2, 0), new Vector3(0, 2, -9)))).toBe(true);
  });
});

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
