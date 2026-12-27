import * as THREE from 'three/webgpu';
import { smoothstep } from '../../core/math';
import type { SoundCue, Tap } from '../types';
import type { Screen } from './screens';
import type { SquareSpace } from './space';

interface Target { kind: 'car' | 'vent' | 'window'; at: THREE.Vector3; size: number }

/**
 * What answers when you touch it, besides the people: the cars blink, the pipes sigh, and a tap on
 * any screen sends all of them on to their next picture. Points and sizes, no colliders.
 */
export class SquareTouch {
  steam = 0;
  onScreen: () => void = () => {};
  private readonly targets: Target[] = [];
  private alarm = 99;
  private readonly eye = new THREE.Vector3();

  constructor(private readonly space: SquareSpace, cars: readonly THREE.Vector3[], vents: readonly THREE.Vector3[], screens: readonly Screen[]) {
    for (const at of cars) this.targets.push({ kind: 'car', at, size: 1.5 });
    for (const p of vents) this.targets.push({ kind: 'vent', at: p.clone().setY(p.y + 0.8), size: 1.1 });
    for (const s of screens) for (let i = 1; i < s.path.length; i++) {
      const [a, b] = [s.path[i - 1]!, s.path[i]!];
      this.targets.push({ kind: 'window', at: new THREE.Vector3((a[0] + b[0]) / 2, (s.y0 + s.y1) / 2, (a[1] + b[1]) / 2), size: Math.min(s.y1 - s.y0, Math.hypot(a[0] - b[0], a[1] - b[1])) / 2 });
    }
  }

  find(tap: Tap): Target | null {
    if ((this.space.curl.value as number) > 1e-3) return null; // nothing is where it was
    const half = Math.tan((tap.camera.fov * Math.PI) / 360);
    let best: Target | null = null;
    let nearest = 160;
    for (const t of this.targets) {
      this.eye.copy(t.at).applyMatrix4(tap.camera.matrixWorldInverse);
      const depth = -this.eye.z;
      if (depth < 0.8 || depth > nearest) continue;
      if (Math.hypot(this.eye.x / depth / half - tap.x * tap.aspect, this.eye.y / depth / half - tap.y) > Math.max(t.size / depth / half, 0.028)) continue;
      best = t;
      nearest = depth;
    }
    return best;
  }
  tap(tap: Tap, cue?: SoundCue): boolean {
    const t = this.find(tap);
    if (!t) return false;
    if (t.kind === 'car') {
      this.space.alarm.value.set(t.at.x, t.at.y, t.at.z, 0);
      this.alarm = 0;
    } else if (t.kind === 'vent') this.steam = 1.6;
    else this.onScreen();
    cue?.(t.kind, t.at.clone(), 1);
    return true;
  }
  update(dt: number, calm: boolean): void {
    this.steam = Math.max(0, this.steam - dt * 0.35);
    this.alarm += dt;
    const b = this.alarm;
    this.space.alarm.value.w = calm ? smoothstep(0, 1.2, b) * smoothstep(7, 5, b) * 0.6 : b < 7 ? smoothstep(-0.1, 0.35, Math.sin(b * 7.5)) * smoothstep(7, 5.5, b) : 0;
  }
}
