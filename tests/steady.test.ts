import { DirectionalLight, Group, type Light, type Object3D, PointLight, Scene, SpotLight, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { steadyLights } from '../src/core/steady';

describe('steadyLights', () => {
  /** A scene with a sun of its own, a lamp in a moved and turned room, and one deeper inside, in a hidden cupboard. */
  const build = () => {
    const scene = new Scene();
    const sun = new DirectionalLight();
    sun.position.set(5, 9, -2);
    const room = new Group();
    room.position.set(3, -1, 7);
    room.rotation.set(0.2, 1.1, -0.4);
    const lamp = new PointLight();
    lamp.position.set(0.5, 2, -1);
    const cupboard = new Group();
    cupboard.position.set(-2, 0.3, 4);
    cupboard.rotation.y = -0.8;
    cupboard.visible = false;
    const torch = new SpotLight();
    torch.position.set(0, 1, 0.25);
    scene.add(sun, room);
    room.add(lamp, cupboard);
    cupboard.add(torch);
    return { scene, sun, room, lamp, cupboard, torch, lights: [sun, lamp, torch] };
  };
  const seen = (scene: Scene): Set<Object3D> => {
    const found = new Set<Object3D>();
    scene.traverseVisible((o) => {
      if ((o as Light).isLight) found.add(o);
    });
    return found;
  };

  it('hangs every light in the scene, also from nested and hidden groups', () => {
    const { scene, room, cupboard, lights } = build();
    steadyLights(scene);
    for (const light of lights) {
      expect(light.parent).toBe(scene);
      expect(scene.children.filter((o) => o === light)).toHaveLength(1);
    }
    expect(room.children).toEqual([cupboard]);
    expect(cupboard.children).toEqual([]);
  });
  it('leaves every light where it was in the world', () => {
    const { scene, lights } = build();
    const before = lights.map((l) => l.getWorldPosition(new Vector3()));
    steadyLights(scene);
    lights.forEach((l, i) => {
      expect(l.getWorldPosition(new Vector3()).distanceTo(before[i]!)).toBeLessThan(1e-9);
      expect(l.position.distanceTo(before[i]!)).toBeLessThan(1e-9);
    });
  });
  it('does not touch a light that already hangs in the scene', () => {
    const { scene, sun } = build();
    steadyLights(scene);
    expect(scene.children[0]).toBe(sun);
    expect(sun.position.toArray()).toEqual([5, 9, -2]);
  });
  it('keeps the set of lights the same when a group is shown or hidden', () => {
    const { scene, room, cupboard, lights } = build();
    expect(seen(scene).size).toBe(2); // the trap: the light in the cupboard is missing
    steadyLights(scene);
    for (const visible of [true, false]) {
      room.visible = cupboard.visible = visible;
      expect(seen(scene)).toEqual(new Set(lights));
    }
  });
});
