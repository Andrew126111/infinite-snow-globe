import * as THREE from 'three/webgpu';
import { smoothstep } from '../../core/math';
import { type N, Fn, attribute, float, length, smoothstep as sstep, uv, vec2, vec3, vec4 } from '../../core/tsl';
import type { SoundCue, Tap } from '../types';
import type { StreetPlan } from './buildings';
import { STREET, type StreetSpace } from './space';
import { GLOW } from '../../materials/glow';

type Target =
  | { kind: 'lamp'; at: THREE.Vector3; size: number; row: number; side: number }
  | { kind: 'car'; at: THREE.Vector3; size: number }
  | { kind: 'window'; at: THREE.Vector3; size: number; seed: number }
  | { kind: 'vent'; at: THREE.Vector3; size: number }
  | { kind: 'tram'; at: THREE.Vector3; size: number };

/**
 * What happens when you touch things in the street.
 *
 *  - a street lamp buzzes, goes dark, and struggles back on
 *  - a parked car's alarm goes off under the snow
 *  - behind a window a light comes on and someone looks out
 *  - steam vents sigh, the bus honks (under water: bubbles)
 *
 * Nothing here has a collider. Each thing is a point with a size; the tap is compared with where
 * that point lands on screen, after the street's fold has been applied.
 */
export class StreetTouch {
  steam = 0;
  /** called with every touch, so a world can add its own reaction */
  onTouch: (kind: Target['kind'], at: THREE.Vector3) => void = () => {};
  private readonly targets: Target[] = [];
  private readonly tramTarget: Target = { kind: 'tram', at: new THREE.Vector3(), size: 2.6 };
  private lampAge = 99;
  private alarmAge = 99;
  private guestAge = 99;
  private readonly v = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  constructor(private readonly space: StreetSpace, plan: StreetPlan, cars: THREE.Vector3[], vents: THREE.Vector3[]) {
    for (const side of [-1, 1])
      for (let row = -18; row < 5; row++)
        this.targets.push({ kind: 'lamp', row, side, size: 0.75, at: new THREE.Vector3(side * STREET.lampX, STREET.lampHeight - 0.1, row * STREET.lampGap + (side < 0 ? 0 : STREET.lampGap / 2)) });
    for (const c of cars) this.targets.push({ kind: 'car', at: c.clone(), size: 1.5 });
    for (const w of plan.windows) this.targets.push({ kind: 'window', at: new THREE.Vector3(w.side * STREET.front, w.y, w.z), size: Math.max(w.w, w.h) * 0.55, seed: w.seed });
    for (const p of vents) this.targets.push({ kind: 'vent', at: p.clone().add(new THREE.Vector3(0, 0.8, 0)), size: 1.1 });
  }

  /** The thing under the pointer, nearest first. */
  find(tap: Tap): Target | null {
    const { camera } = tap;
    this.tramTarget.at.set(this.space.tram.value.x, 1.6, this.space.tram.value.z - 2);
    let best: Target | null = null;
    let bestDepth = 90;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    for (const t of [...this.targets, this.tramTarget]) {
      const p = this.space.bendCpu(this.v.copy(t.at));
      this.eye.copy(p).applyMatrix4(camera.matrixWorldInverse);
      const depth = -this.eye.z;
      if (depth < 0.8 || depth > bestDepth) continue;
      const dx = (this.eye.x / depth / half - tap.x * tap.aspect);
      const dy = this.eye.y / depth / half - tap.y;
      // small far things still get a finger-sized target
      if (Math.hypot(dx, dy) > Math.max(t.size / depth / half, 0.028)) continue;
      best = t;
      bestDepth = depth;
    }
    return best;
  }

  tap(tap: Tap, cue?: SoundCue): boolean {
    const t = this.find(tap);
    if (!t) return false;
    const s = this.space;
    const heard = s.bendCpu(t.at.clone());
    if (t.kind === 'lamp') {
      s.deadLamp.value.set(t.row, t.side, 0);
      this.lampAge = 0;
    } else if (t.kind === 'car') {
      s.alarm.value.set(t.at.x, t.at.y, t.at.z, 0);
      this.alarmAge = 0;
    } else if (t.kind === 'window') {
      s.guest.value.set(t.seed, 0);
      this.guestAge = 0;
    } else if (t.kind === 'vent') this.steam = 1.6;
    this.onTouch(t.kind, heard);
    cue?.(!s.sea ? (t.kind === 'tram' ? 'bus' : t.kind) : t.kind === 'lamp' ? 'glow' : 'bubbles', heard, 1);
    return true;
  }

  /** @param calm reduced motion: lights fade instead of stuttering or blinking */
  update(dt: number, calm = false): void {
    this.steam = Math.max(0, this.steam - dt * 0.35);
    const s = this.space;
    this.lampAge += dt;
    this.alarmAge += dt;
    this.guestAge += dt;
    // lamp: stutters out, stays dark, stutters back on
    const a = this.lampAge;
    const stutter = (x: number): number => (Math.sin(x * 47) + Math.sin(x * 31.7) > 0.1 ? 1 : 0);
    if (s.sea) {
      // under water a touched lamp does not go out: whatever lives in it lights up, breathing
      s.deadLamp.value.z = smoothstep(0, 1.4, a) * smoothstep(14, 9, a) * (0.8 + 0.2 * Math.sin(a * 2.3));
      return;
    }
    const b = this.alarmAge;
    const g = this.guestAge;
    if (calm) {
      s.deadLamp.value.z = smoothstep(0, 1.2, a) * smoothstep(6.5, 5, a);
      s.alarm.value.w = smoothstep(0, 1.2, b) * smoothstep(7, 5, b) * 0.6;
      s.guest.value.y = smoothstep(0, 1, g) * smoothstep(11, 10, g);
      return;
    }
    s.deadLamp.value.z = a < 0.55 ? stutter(a) * 0.9 : a < 5 ? 1 : a < 6.1 ? 1 - stutter(a) * 0.8 : 0;
    // alarm: slow double blink, getting tired
    s.alarm.value.w = b < 7 ? smoothstep(-0.1, 0.35, Math.sin(b * 7.5)) * smoothstep(7, 5.5, b) : 0;
    s.guest.value.y = g < 11 ? (g < 0.25 ? stutter(g + 2) : 1) * smoothstep(11, 10.6, g) : 0;
  }
}

/** Indicator lights of the car whose alarm is going off. */
export function alarmLights(space: StreetSpace): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('corner', new THREE.InstancedBufferAttribute(new Float32Array([-0.72, -0.25, 1.95, 0.72, -0.25, 1.95, -0.72, -0.2, -1.95, 0.72, -0.2, -1.95]), 3));
  const m = new THREE.SpriteNodeMaterial(GLOW);
  m.fog = false;
  const p: N = space.alarm.xyz.add(attribute('corner', 'vec3'));
  m.positionNode = Fn(() => space.bendPoint(p))();
  m.scaleNode = vec2(1.5);
  m.colorNode = Fn(() => {
    const d = length(uv().sub(0.5)).mul(2);
    const glow = float(0.012).div(d.mul(d).add(0.006)).sub(0.0119).max(0);
    return vec4(vec3(1, 0.36, 0.04).mul(glow).mul(space.alarm.w).mul(2.4).mul(sstep(1, 0.7, d)), 1);
  })();
  const mesh = new THREE.Mesh(geo, m);
  (mesh as unknown as { count: number }).count = 4;
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  return mesh;
}
