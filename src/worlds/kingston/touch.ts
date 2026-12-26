import * as THREE from 'three/webgpu';
import { smoothstep } from '../../core/math';
import type { SoundCue, Tap } from '../types';
import type { Builder } from './masonry';
import { groundAt, LOOSE_TREE, TOWER, TREES } from './plan';
import type { Powder } from './snow';
import type { CampusSpace } from './space';

type Target = { kind: 'clock' | 'maple' | 'window'; at: THREE.Vector3; size: number; seed?: number };

/**
 * Three things that answer when you touch them.
 *
 *  - the tower clock: the bell sounds once and the minute hand shivers
 *  - a maple beside Grant Hall: its snow comes down. Touch it while time stands still and the
 *    snow lets go, but does not fall until the clock moves on
 *  - any window: a light comes on and someone looks out
 *
 * As in the snow city there are no colliders: each thing is a point with a size on the screen.
 */
export class CampusTouch {
  /** seconds since the clock was touched, in real time */
  clockAge = 99;
  private guestAge = 99;
  private readonly targets: Target[] = [];
  private readonly eye = new THREE.Vector3();

  constructor(private readonly space: CampusSpace, private readonly powder: Powder, private readonly bare: { value: number }, windows: Builder['windows']) {
    for (const [x, z] of [[TOWER.x, TOWER.z - TOWER.half], [TOWER.x + TOWER.half, TOWER.z]] as const) this.targets.push({ kind: 'clock', at: new THREE.Vector3(x, TOWER.dialY, z), size: 1.9 });
    const t = TREES[LOOSE_TREE]!;
    this.targets.push({ kind: 'maple', at: new THREE.Vector3(t.x, 4.6, t.z), size: 2.6 });
    for (const w of windows) this.targets.push({ kind: 'window', at: new THREE.Vector3(...w.at), size: w.size, seed: w.seed });
  }

  find(tap: Tap): Target | null {
    const { camera } = tap;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    let best: Target | null = null;
    let bestDepth = 95;
    for (const t of this.targets) {
      this.eye.copy(t.at).applyMatrix4(camera.matrixWorldInverse);
      const depth = -this.eye.z;
      if (depth < 1 || depth > bestDepth) continue;
      const gap = Math.hypot(this.eye.x / depth / half - tap.x * tap.aspect, this.eye.y / depth / half - tap.y);
      if (gap > Math.max(t.size / depth / half, t.kind === 'window' ? 0.02 : 0.035)) continue;
      best = t;
      bestDepth = depth;
      if (t.kind !== 'window') break; // the clock and the tree win over windows behind them
    }
    return best;
  }

  tap(tap: Tap, cue?: SoundCue): boolean {
    const t = this.find(tap);
    if (!t) return false;
    if (t.kind === 'clock') {
      this.clockAge = 0;
      cue?.('toll', t.at.clone(), 0.8);
    } else if (t.kind === 'maple') {
      if (this.powder.seconds > 8) this.powder.start(new THREE.Vector3(t.at.x, groundAt(t.at.x, t.at.z).y, t.at.z));
      cue?.('branch', t.at.clone(), 1);
    } else {
      this.space.guest.value.set(t.seed!, 0);
      this.guestAge = 0;
      cue?.('window', t.at.clone(), 1);
    }
    return true;
  }

  /** @param dt real seconds @param worldDt seconds on the world's clock */
  update(dt: number, worldDt: number, calm: boolean): void {
    this.clockAge += dt;
    this.guestAge += dt;
    this.powder.update(worldDt);
    const a = this.powder.seconds;
    this.bare.value = a < 60 ? smoothstep(0, 1.2, a) * 0.9 : Math.max(0, this.bare.value - worldDt * 0.05);
    const g = this.guestAge;
    this.space.guest.value.y = calm ? smoothstep(0, 1, g) * smoothstep(11, 10, g) : g < 11 ? (g < 0.25 ? (Math.sin(g * 90) > 0 ? 1 : 0) : 1) * smoothstep(11, 10.6, g) : 0;
  }
}
