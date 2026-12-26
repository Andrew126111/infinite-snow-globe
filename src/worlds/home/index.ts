import * as THREE from 'three/webgpu';
import { Rail } from '../../core/math';
import { type N, vec3 } from '../../core/tsl';
import { disposeTree } from '../../materials/assets';
import type { FrameInfo, World, WorldContext } from '../types';
import { Eye } from './eye';
import { DOME, eyeAt, groundAt, STAND } from './plan';
import { glassDome, sky, Snowfall } from './sky';
import { HomeSpace } from './space';

export class HomeWorld implements World {
  readonly id = 'home' as const;
  readonly scene = new THREE.Scene();
  readonly dome = DOME;
  readonly look = { exposure: 1.3, aperture: 0.004, saturation: 1, tint: [1, 1, 1] as const };
  readonly rail = new Rail([{ t: 0, pos: [-20, 19, 42], look: [-2, 3, 0], fov: 50 }, { t: 1, pos: [-12, 4.9, 1.4], look: [0, 5.6, 1.6], fov: 50 }]);
  readonly gate = { kind: 'globe' as const, stand: STAND, radius: 0.08, yaw: -Math.PI / 2 };
  readonly probe = new THREE.Vector3(0, 4, 4);
  clock = 0;
  /** for pictures: holds the clock of the moment still */
  hold: number | null = null;
  private readonly space = new HomeSpace();
  private eye!: Eye;
  private snow!: Snowfall;
  private skyMesh!: THREE.Mesh;
  async preload(ctx: WorldContext): Promise<void> {
    this.scene.fogNode = this.space.fogNode();
    this.eye = new Eye(ctx.gpu.level === 'low');
    this.snow = new Snowfall(this.space, 5000);
    this.skyMesh = sky(this.space);
    this.scene.add(this.skyMesh, glassDome(this.space), this.eye.group, this.snow.mesh, this.space.night);
  }
  heightAt(x: number, z: number): number { return groundAt(x, z); }
  flakeLight(): N { return vec3(0.4); }
  enter(): void {}
  exit(): void {}
  update(f: FrameInfo): void {
    const s = this.space;
    s.time.value = f.time; s.presence.value = f.presence; s.reveal.value = 1;
    this.skyMesh.position.copy(f.pose.pos); this.skyMesh.scale.setScalar(1300);
    const st = eyeAt(this.hold ?? this.clock, Eye.towards(f.pose.pos));
    this.eye.light.value = 1;
    this.eye.update(st, f.pose.pos, 0, f.time);
    this.snow.update(f.simDt, f.pose.pos, f.storm, 1);
  }
  dispose(): void { disposeTree(this.scene); }
}
