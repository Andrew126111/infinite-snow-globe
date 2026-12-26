import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../../core/math';
import { type N, Fn, abs, attribute, cos, max, normalLocal, positionGeometry, sin, smoothstep, uniformArray, vec3 } from '../../core/tsl';
import { Mass, type Paint, type V3 } from './mass';
import { STAIR, stairAt, TERRACE } from './plan';
import type { RiverSpace } from './space';

/** Somebody standing in winter clothes, 1.7 m tall, feet at y, looking along `turn`. `lean`: forearms on a railing in front. */
export function figure(m: Mass, x: number, y: number, z: number, turn: number, seed: number, lean = false): void {
  const random = rng(seed * 37 + 11);
  const pick = (list: readonly number[]): number => list[Math.floor(random() * list.length)]!;
  const coat: Paint = { color: pick([0x1d2430, 0x6b1f1c, 0x39412d, 0x7a5630, 0x2b2b2e, 0x85807a, 0x243c4c, 0x94703a, 0x4a2a45]) };
  const skin: Paint = { color: pick([0xc08a63, 0xb27b56, 0xcb9a74]) };
  const hair: Paint = { color: 0x0f0c0b }, legs: Paint = { color: pick([0x16181d, 0x23242b, 0x2f2a25, 0x25324a]) }, shoe: Paint = { color: pick([0x100f0e, 0x4b4a48]) };
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  const p = (side: number, up: number, front: number): V3 => [x + side * c + front * s, y + up, z - side * s + front * c];
  const put = (paint: Paint, g: THREE.BufferGeometry, at: V3, size: V3, tilt = 0): void => void m.add(paint, g, ...at, [tilt, turn, 0], size);
  const f = lean ? 0.16 : 0.02;
  const long = random() < 0.45;
  put(coat, new THREE.CylinderGeometry(0.21, long ? 0.27 : 0.23, long ? 0.86 : 0.6, 12, 3), p(0, long ? 1.0 : 1.12, f * 0.5), [1, 1, 0.72], lean ? 0.2 : 0);
  put(coat, new THREE.SphereGeometry(0.225, 12, 8), p(0, 1.4, f), [1.04, 0.52, 0.74]);
  put(random() < 0.6 ? { color: pick([0x9a2a22, 0xb9ac94, 0x2c4a55, 0xa87a2a]) } : coat, new THREE.TorusGeometry(0.078, 0.042, 6, 12).rotateX(Math.PI / 2), p(0, 1.485, f + 0.01), [1, 1.2, 1]);
  const head = p((random() - 0.5) * 0.02, 1.625, f + 0.03);
  put(skin, new THREE.SphereGeometry(0.098, 12, 9), head, [0.86, 1.14, 0.98]);
  const cap = random();
  if (cap < 0.3) put(coat, new THREE.SphereGeometry(0.14, 12, 9, 0, 6.2832, 0, 2.3), [head[0] - s * 0.03, head[1] + 0.005, head[2] - c * 0.03], [0.95, 1.05, 1], -0.25);
  else {
    put(hair, new THREE.SphereGeometry(0.108, 12, 8, 0, 6.2832, 0, 1.9), [head[0] - s * 0.018, head[1] + 0.016, head[2] - c * 0.018], [0.92, 1.1, 1.02], -0.3);
    if (cap < 0.62) put({ color: pick([0x7a2320, 0x2b3442, 0xa89a80]) }, new THREE.SphereGeometry(0.116, 12, 6, 0, 6.2832, 0, 1.45), [head[0] - s * 0.012, head[1] + 0.028, head[2] - c * 0.012], [0.94, 1.1, 1.02]);
    else if (cap < 0.85) put(hair, new THREE.CapsuleGeometry(0.075, 0.16, 3, 8), p(0, 1.5, f - 0.07), [1.1, 1, 0.6]);
  }
  for (const k of [-1, 1]) {
    put(legs, new THREE.CylinderGeometry(0.088, 0.066, 0.8, 8, 3), p(k * 0.095, 0.47, 0), [1, 1, 1]);
    put(shoe, new THREE.BoxGeometry(0.1, 0.09, 0.27), p(k * 0.1, 0.045, 0.045), [1, 1, 1]);
    const elbow = p(k * 0.29, lean ? 1.14 : 1.13, lean ? f + 0.16 : -0.02);
    put(coat, new THREE.SphereGeometry(0.08, 8, 6), p(k * 0.215, 1.38, f), [1, 1, 1]);
    m.bar(coat, p(k * 0.225, 1.39, f), elbow, 0.115, 0.115);
    const hand = lean ? p(k * 0.1, 1.12, f + 0.36) : p(k * 0.27, 0.89, 0.09);
    m.bar(coat, elbow, hand, 0.092, 0.092);
    put(skin, new THREE.SphereGeometry(0.045, 6, 5), hand, [0.9, 1.1, 0.9]);
  }
  if (!lean && random() < 0.5) put({ color: pick([0x2a2f38, 0x6a4a22, 0x3a1a1a]) }, new THREE.BoxGeometry(0.3, 0.42, 0.16, 2, 2, 2), p(0, 1.18, -0.23), [1, 1, 1]);
}

const COUNT = 15;
/** Nobody comes nearer to the visitor than this, metres. */
const AHEAD = 5.8;
/** Metres from the foot of the stairs to the turn at their head. */
const TURN = STAIR.foot - STAIR.head + 2.4;

/** Where somebody is who has walked d metres: up the stairs in lane x, then along the lane at the top. */
export function routeAt(d: number, lane: number): { x: number; y: number; z: number; turn: number } {
  if (d < TURN) return { x: lane, y: stairAt(STAIR.foot - d, true) + 0.13, z: STAIR.foot - d, turn: Math.PI };
  return { x: lane + (d - TURN), y: TERRACE.y, z: STAIR.head - 2.4, turn: Math.PI / 2 };
}
/** How far the visitor has come along the same route at rail position z; after the stairs, `on` metres further. */
export const visitorAt = (z: number, on: number): number => (z > 6 ? -8 : STAIR.foot - Math.max(z, STAIR.head)) + on;

/** People on the stair street, seen from behind. They stop at the stalls and climb on before you reach them. */
export class Climbers {
  readonly mesh: THREE.Mesh;
  private readonly spots = uniformArray(Array.from({ length: COUNT }, () => new THREE.Vector4()));
  private readonly steps = uniformArray(Array.from({ length: COUNT }, () => new THREE.Vector4()));
  private readonly gone: number[] = [];

  constructor(space: RiverSpace) {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < COUNT; i++) {
      const m = new Mass();
      figure(m, 0, 0, 0, 0, 300 + i * 3);
      const g = m.geometry();
      g.setAttribute('who', new THREE.BufferAttribute(new Float32Array(g.attributes.position!.count).fill(i), 1));
      parts.push(g);
      this.gone.push(this.home(i));
    }
    const mat = space.painted();
    mat.positionNode = Fn(() => {
      const who = attribute('who', 'float');
      const at: N = this.spots.element(who.add(0.5).toInt()).toVar();
      const step: N = this.steps.element(who.add(0.5).toInt()).toVar(); // phase, how much they walk, turn of the head
      const p = positionGeometry.toVar();
      const side = p.x.sign();
      const swing = sin(step.x.add(side.mul(1.5708))).mul(step.y);
      const low = smoothstep(0.92, 0.5, p.y).mul(max(p.y.oneMinus(), 0));
      p.z.addAssign(swing.mul(low).mul(0.42));
      p.y.addAssign(max(swing, 0).mul(low).mul(0.2)); // the knee comes up on stairs
      p.z.subAssign(swing.mul(smoothstep(0.2, 0.25, abs(p.x))).mul(smoothstep(1.35, 0.9, p.y)).mul(0.13)); // arms the other way
      p.y.addAssign(abs(sin(step.x)).mul(0.03).mul(step.y));
      p.x.addAssign(step.z.mul(p.y).mul(0.02));
      const [c, s] = [cos(at.w), sin(at.w)];
      const spin = (v: N): N => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
      normalLocal.assign(spin(normalLocal));
      return spin(p).add(at.xyz);
    })();
    this.mesh = new THREE.Mesh(mergeGeometries(parts), mat);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'climbers';
  }
  private home(i: number): number {
    return 3 + i * 1.35;
  }
  private lane(i: number): number {
    return [35.95, 37.75, 36.8, 38.05, 35.8][i % 5]!;
  }

  update(dt: number, time: number, visitor: number, reset: boolean): void {
    for (let i = 0; i < COUNT; i++) {
      const goal = Math.max(this.home(i), visitor + AHEAD + i * 0.95);
      const was = reset ? goal : this.gone[i]!;
      // a calm pace, and never slower than whoever comes up behind
      let now = Math.min(goal, was + dt * 1.15);
      now = Math.max(now, visitor + AHEAD - 0.5 + i * 0.3);
      this.gone[i] = now;
      const r = routeAt(now, this.lane(i));
      const walking = reset ? 0 : Math.min(1, (now - was) / Math.max(dt, 0.001) / 0.8);
      const old = this.steps.array[i] as THREE.Vector4;
      const busy = old.y + (walking - old.y) * Math.min(1, dt * 6);
      // waiting, they look at the stall beside them or up at the water
      const wait = (1 - busy) * (now < TURN ? Math.sin(time * 0.13 + i * 2.1) * 0.9 : 0.4);
      (this.spots.array[i] as THREE.Vector4).set(r.x, r.y, r.z, r.turn + wait);
      old.set(now * 4.1, busy, Math.sin(time * 0.7 + i), 0);
    }
  }
}
