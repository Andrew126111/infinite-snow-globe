import * as THREE from 'three/webgpu';
import { Rail } from '../core/math';
import { disposeTree } from '../materials/assets';
import { vec3, type N } from '../core/tsl';
import type { World } from './types';

/** Placeholder for worlds that are not built yet: a few blocks on snow. */
export class StubWorld implements World {
  readonly scene = new THREE.Scene();
  readonly dome = { centre: new THREE.Vector3(0, 20, 0), radius: 44 };
  readonly look = { exposure: 1, aperture: 0.6, saturation: 1, tint: [1, 1, 1] as const };
  readonly gate = { kind: 'globe' as const, stand: new THREE.Vector3(0, 0, -30), radius: 2 };
  readonly probe = new THREE.Vector3(0, 6, 20);
  readonly rail = new Rail([
    { t: 0, pos: [0, 6, 22], look: [0, 5, 0] },
    { t: 1, pos: [0, 3, -18], look: [0, 3, -30] },
  ]);
  constructor(readonly id: World['id']) {}
  async preload(): Promise<void> {
    const snow = new THREE.MeshStandardNodeMaterial({ color: 0xdde6f0, roughness: 0.9 });
    const g = new THREE.Mesh(new THREE.CylinderGeometry(39, 39, 1, 64), snow);
    g.position.y = -0.5;
    this.scene.add(g, new THREE.HemisphereLight(0x99aacc, 0x554433, 2), new THREE.DirectionalLight(0xffcc99, 2));
    for (let i = 0; i < 12; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(9, 14 + (i % 4) * 3, 11), new THREE.MeshStandardNodeMaterial({ color: [0x7a3b2c, 0x9a7a55, 0x555a62][i % 3], roughness: 0.8 }));
      b.position.set(i % 2 ? 15 : -15, 7, -30 + Math.floor(i / 2) * 12);
      this.scene.add(b);
    }
  }
  heightAt(x: number, z: number): number {
    return Math.abs(Math.abs(x) - 15) < 4.5 && Math.abs(z) < 36 ? 15 : 0;
  }
  flakeLight(): N {
    return vec3(0.9, 0.95, 1);
  }
  enter(): void {}
  update(): void {}
  exit(): void {}
  dispose(): void {
    disposeTree(this.scene);
  }
}
