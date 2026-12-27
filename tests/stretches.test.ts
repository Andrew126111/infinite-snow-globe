import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three/webgpu';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Buried, nearest, stretches } from '../src/worlds/street/stretches';

// there are no frames to wait for in a test
beforeAll(() => vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0)));
afterAll(() => vi.unstubAllGlobals());

const area = (m: Mesh): number => {
  const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
  const p = g.attributes.position!;
  let sum = 0;
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i + k)) as [Vector3, Vector3, Vector3];
    sum += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return sum;
};
/** a long strip along z, from 0 to -200 */
const strip = (): Mesh => new Mesh(new PlaneGeometry(4, 200, 1, 100).rotateX(-Math.PI / 2).translate(0, 0, -100), new MeshBasicMaterial());

describe('stretches', () => {
  it('cuts a long mesh into short ones without losing a face', async () => {
    const whole = strip();
    whole.castShadow = true;
    const before = area(whole);
    const parts = await stretches(whole, 40);
    expect(parts).toHaveLength(5);
    expect(parts.reduce((s, m) => s + area(m), 0)).toBeCloseTo(before, 3);
    for (const m of parts) {
      m.geometry.computeBoundingBox();
      expect(m.geometry.boundingBox!.max.z - m.geometry.boundingBox!.min.z).toBeLessThan(43);
      expect(m.castShadow).toBe(true);
      expect(Object.keys(m.geometry.attributes)).toEqual(['position', 'normal', 'uv']);
    }
  });
  it('leaves a short mesh alone', async () => {
    const small = new Mesh(new PlaneGeometry(1, 1).translate(0, 0, 5), new MeshBasicMaterial());
    expect(await stretches(small, 40)).toEqual([small]);
  });
});

describe('Buried', () => {
  it('shows a stretch before the edge of the ground reaches it, and everything once you are inside', async () => {
    const parts = await stretches(strip(), 40);
    const buried = new Buried(new Group().add(...parts));
    const shown = (p: number): number => {
      buried.update(p);
      return parts.filter((m) => m.visible).length;
    };
    expect(shown(0)).toBe(1);
    expect(shown(0.5)).toBe(2);
    expect(shown(1)).toBe(5);
    for (let p = 0; p <= 1; p += 0.05) {
      buried.update(p);
      for (const m of parts) if (!m.visible) expect(nearest(m)).toBeGreaterThanOrEqual(39.2 / (1 - p) - 1e-6);
    }
  });
  it('goes by the middle of a house, because houses rise in one piece', () => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, -10, 1, 0, -10, 0, 1, -90]), 3));
    g.setAttribute('home', new BufferAttribute(new Float32Array([60, 60, 75]), 1));
    expect(nearest(new Mesh(g))).toBe(60);
  });
});
