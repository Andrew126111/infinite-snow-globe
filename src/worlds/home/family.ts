import * as THREE from 'three/webgpu';
import type { QualityLevel } from '../../config';
import { clamp, damp, lerp, smoothstep } from '../../core/math';
import { bodyGeometry, STYLE, WEAR } from '../crowd/body';
import { LOOK_COLUMNS } from '../crowd/cast';
import { bodyMaterial, LIVE_COLUMNS, makeTables, quads, shadeMaterial, uniforms } from '../crowd/look';
import { BODY, BONE, onBone, poseInput, type PoseInput, solvePose } from '../crowd/pose';
import { type N, normalWorld, positionWorld } from '../../core/tsl';
import { G, type Rooms } from './house';
import { Maker } from './maker';
import type { HomeSpace } from './space';
import { glass, hat } from './things';

/** toast: a glass held up. cheer: both arms. welcome: a hand out to you. wave: out of the window. cuddle: an arm round the one beside. lean: against that one. */
type Doing = 'toast' | 'cheer' | 'welcome' | 'wave' | 'cuddle' | 'lean';
export interface Relative {
  room: 'hall' | 'living' | 'kitchen';
  x: number; z: number;
  /** where they look: 0 = +z, a quarter turn = +x */
  yaw: number;
  /** compared with 1.74 m */
  scale: number;
  /** height of the seat over the floor, metres, for those who sit */
  seat?: number;
  doing: Doing;
  /** which party hat, and is there a glass in the right hand */
  hat?: number; glass?: boolean;
  woman?: boolean; beard?: number; long?: boolean;
  /** 0.2 = a jumper, 0.8 = a dress or a long cardigan */
  hem: number;
  top: number; legs: number; hair: number; skin: number;
  style?: number;
}
const E = Math.PI / 2;
/** Everybody who is up. The chair on the near side of the table is empty: it is yours. */
export const FAMILY: readonly Relative[] = [
  { room: 'hall', x: -12.95, z: -2.62, yaw: E - 0.12, scale: 0.97, doing: 'welcome', woman: true, long: true, hem: 0.3, top: 0x9c3526, legs: 0x2b3140, hair: 0x3d2a1c, skin: 0xd9a47e, hat: 0 },
  { room: 'hall', x: -13.3, z: -1.95, yaw: E - 0.2, scale: 0.66, doing: 'cheer', hem: 0.24, top: 0xc99a35, legs: 0x3a4a5c, hair: 0x2a1d15, skin: 0xd9a47e, hat: 3 },
  { room: 'living', x: -10.36, z: 2.12, yaw: E + 0.25, scale: 1.0, doing: 'wave', hem: 0.24, top: 0x2f5a50, legs: 0x3a3128, hair: 0x1c1512, skin: 0xa87150, beard: 0.7 },
  { room: 'living', x: -12.42, z: 3.2, yaw: Math.PI + 0.12, scale: 0.98, seat: 0.5, doing: 'cuddle', woman: true, long: true, hem: 0.26, top: 0x54687a, legs: 0x3a4a5c, hair: 0x14100e, skin: 0xa87150 },
  { room: 'living', x: -12.0, z: 3.17, yaw: Math.PI + 0.1, scale: 0.66, seat: 0.5, doing: 'lean', hem: 0.24, top: 0xa8402f, legs: 0x4a4650, hair: 0x14100e, skin: 0xa87150, hat: 4 },
  { room: 'kitchen', x: -17.52, z: 1.72, yaw: E - 0.1, scale: 1.0, seat: 0.47, doing: 'toast', hem: 0.27, top: 0x4c5a48, legs: 0x332c26, hair: 0x6a6560, skin: 0xe6bc9c, beard: 0.95, hat: 0, glass: true, style: STYLE.open },
  { room: 'kitchen', x: -16.8, z: 2.42, yaw: Math.PI - 0.15, scale: 0.68, seat: 0.47, doing: 'cheer', woman: true, long: true, hem: 0.3, top: 0xc07a8a, legs: 0x34568a, hair: 0x85633d, skin: 0xe6bc9c, hat: 2 },
  { room: 'kitchen', x: -17.3, z: 2.72, yaw: Math.PI - 0.6, scale: 1.02, doing: 'toast', hem: 0.24, top: 0x34506e, legs: 0x2a2826, hair: 0x4a2417, skin: 0xe6bc9c, beard: 0.5, hat: 3, glass: true },
  { room: 'kitchen', x: -16.4, z: 2.72, yaw: Math.PI + 0.1, scale: 0.95, doing: 'toast', woman: true, long: true, hem: 0.85, top: 0x7c2338, legs: 0x201c1c, hair: 0x1c1512, skin: 0xc68c65, hat: 4, glass: true },
  { room: 'kitchen', x: -15.94, z: 2.42, yaw: Math.PI + 0.2, scale: 0.92, seat: 0.47, doing: 'toast', woman: true, hem: 0.32, top: 0x6f7f9a, legs: 0x3a3540, hair: 0x7a756e, long: true, skin: 0xe6bc9c, hat: 1, glass: true, style: STYLE.buttoned },
  { room: 'kitchen', x: -18.02, z: 2.42, yaw: E + 0.35, scale: 1.0, doing: 'toast', hem: 0.24, top: 0xb98a3a, legs: 0x2b3140, hair: 0x14100e, skin: 0x8a583c, hat: 2, glass: true },
];

const HAND = [-BODY.shoulderX + 0.004, 0.79, 0.05] as const;
const at = new Float64Array(3);

function dress(people: readonly Relative[]): Float32Array {
  const out = new Float32Array(people.length * LOOK_COLUMNS * 4);
  const c = new THREE.Color();
  people.forEach((p, i) => {
    let o = i * LOOK_COLUMNS * 4;
    const put = (hex: number, extra: number): void => {
      c.setHex(hex);
      out.set([c.r, c.g, c.b, extra], o);
      o += 4;
    };
    put(p.top, p.hem);
    put(p.legs, 1);
    put(p.top, (p.long ? WEAR.hairLong : WEAR.ear) | WEAR.collar);
    put(p.skin, p.woman ? 0.9 : p.beard ? -p.beard : 0.1);
    put(p.top, p.style ?? STYLE.plain);
    put(p.hair, 1);
    put(0x241a14, i % 3 === 0 ? 0.4 : 0.08);
    put(0xd8cdb4, 0);
  });
  return out;
}

/** Where a hand goes, seen from the body; `side` 1 = left. */
const reach = (hand: Float64Array, side: number, x: number, y: number, z: number): void => void hand.set([x * side, y, z]);

/** One person's pose at a moment. `joy` 0..1 swells when you come in or tap them. Exported for tests. */
export function holdPose(p: Relative, i: number, time: number, joy: number, calm: boolean, pose: PoseInput): PoseInput {
  const own = i * 2.399, slow = calm ? 0.45 : 1;
  const breath = Math.sin(time * 1.5 + own) * 0.006;
  const beat = joy * (0.5 + 0.5 * Math.sin(time * 5.2 * slow + own)) * (calm ? 0.3 : 1);
  const turn = Math.sin(time * 0.37 + own * 3) * 0.24 + Math.sin(time * 0.19 + own) * 0.12;
  pose.headYaw = turn;
  pose.headPitch = 0.03 + 0.05 * Math.sin(time * 0.8 + own) + 0.12 * joy;
  pose.chestYaw = turn * 0.3;
  pose.chestRoll = 0.02 * Math.sin(time * 0.6 + own);
  pose.hipYaw = 0;
  if (p.seat !== undefined) {
    // hips on the seat, thighs forward, feet on the floor if the legs are long enough
    pose.hipY = p.seat / p.scale + 0.085;
    pose.lean = p.doing === 'toast' ? 0.1 : -0.12;
    pose.swayX = 0;
    pose.hipRoll = 0;
    const floor = Math.max(BODY.ankle, pose.hipY - 0.44);
    const swing = floor > 0.1 ? 0.05 * Math.sin(time * 2.1 * slow + own) : 0;
    pose.footL.set([0.1, floor, 0.44 + swing, 0, 0.1]);
    pose.footR.set([-0.1, floor, 0.4 - swing, 0, -0.08]);
  } else {
    const leg = i % 2 ? 1 : -1, w = leg * (0.65 + 0.3 * Math.sin(time * 0.31 + own)) * (1 - 0.6 * joy);
    pose.swayX = w * 0.045;
    pose.hipRoll = w * 0.08;
    pose.hipY = BODY.hip * 0.975 - 0.02 * joy + beat * 0.02;
    pose.lean = 0.03 - 0.05 * joy;
    pose.footL.set([0.1 + (leg < 0 ? 0.05 : 0), BODY.ankle, leg < 0 ? 0.09 : 0, 0, 0.22]);
    pose.footR.set([-0.1 - (leg > 0 ? 0.05 : 0), BODY.ankle, leg > 0 ? 0.09 : 0, 0, -0.22]);
  }
  const rest = p.seat === undefined ? [0.225, 0.89, 0.05] as const : [0.13, 1.0, 0.3] as const;
  reach(pose.handL, 1, rest[0], rest[1] + breath, rest[2]);
  reach(pose.handR, -1, rest[0], rest[1] + breath, rest[2]);
  if (p.doing === 'toast') {
    reach(pose.handR, -1, 0.35 + 0.04 * Math.sin(own), lerp(1.36, 1.62, joy) + breath + beat * 0.05, 0.3);
    if (i % 3 === 0) reach(pose.handL, 1, 0.3, 1.3 + 0.25 * joy, 0.2);
  } else if (p.doing === 'cheer') {
    const up = 0.35 + 0.65 * joy;
    for (const [hand, s] of [[pose.handL, 1], [pose.handR, -1]] as const) reach(hand, s, 0.4, lerp(1.1, 1.74, up) + beat * 0.07, 0.16);
  } else if (p.doing === 'welcome') {
    // one arm open towards the room, the other hand waves you in
    reach(pose.handL, 1, 0.42, 1.02 + 0.02 * Math.sin(time * 1.1), 0.22);
    reach(pose.handR, -1, 0.42 + 0.05 * Math.sin(time * 5 * slow), lerp(1.1, 1.62, joy), 0.17);
  } else if (p.doing === 'wave') {
    reach(pose.handR, -1, 0.42 + 0.07 * Math.sin(time * 6 * slow), 1.68, 0.16);
  } else if (p.doing === 'cuddle') {
    reach(pose.handR, -1, 0.44, 1.14, 0.1);
    reach(pose.handL, 1, 0.04, 1.03 + breath, 0.28);
    pose.chestRoll = 0.08;
    pose.headYaw = -0.35 + 0.15 * turn;
    pose.headPitch = -0.2;
  } else {
    pose.chestRoll = -0.15;
    pose.headYaw = turn * 0.6;
  }
  return pose;
}

/** The ones who are home: the figures of every crowd, but seated, and lit by the lamps of their rooms. */
export class Family {
  readonly group = new THREE.Group();
  private readonly rooms: { people: number[]; live: Float32Array; tables: ReturnType<typeof makeTables> }[] = [];
  private readonly pose = poseInput();
  private readonly joy = new Float32Array(FAMILY.length);
  private readonly greeted = new Float32Array(FAMILY.length).fill(99);
  private readonly things: { who: number; row: number; room: number; hat?: THREE.Mesh; glass?: THREE.Mesh }[] = [];

  static async create(space: HomeSpace, set: Rooms, level: QualityLevel, breathe: () => Promise<void>): Promise<Family> {
    const f = new Family();
    const body = bodyGeometry('mild', level !== 'low');
    await breathe();
    const skin = { hall: space.painted(set.hall), living: space.painted(set.living), kitchen: space.painted(set.kitchen) };
    const k = new Maker();
    glass(k, 0, -0.1, 0, 0.6);
    const cup = await k.build(skin.kitchen, 'raised glass', false);
    const hats: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const h = new Maker();
      hat(h, 0, 0, 0, i);
      hats.push(await h.build(skin.kitchen, 'party hat'));
    }
    for (const room of ['hall', 'living', 'kitchen'] as const) {
      const who = FAMILY.map((_, i) => i).filter((i) => FAMILY[i]!.room === room);
      const people = who.map((i) => FAMILY[i]!);
      const live = new Float32Array(people.length * LIVE_COLUMNS * 4);
      const tables = makeTables(live, dress(people), people.length);
      const own = set[room];
      const lighting = {
        lightsNode: own.lightsNode,
        light: ({ albedo }: { albedo: N }) => albedo.mul(own.ambient).mul(space.corners(own, positionWorld, normalWorld)).mul(normalWorld.y.mul(0.2).add(0.9)),
      };
      const ids = new THREE.InstancedBufferAttribute(Float32Array.from(people, (_, i) => i), 1);
      const draw = (g: THREE.BufferGeometry, m: THREE.Material, name: string): THREE.Mesh => {
        g.setAttribute('who', ids);
        const mesh = new THREE.Mesh(g, m);
        (mesh as unknown as { count: number }).count = people.length;
        mesh.name = name;
        mesh.frustumCulled = false;
        f.group.add(mesh);
        return mesh;
      };
      const same = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(body.attributes)) same.setAttribute(name, a);
      same.setIndex(body.index);
      const material = bodyMaterial(tables, 'mild', uniforms().snow, lighting);
      material.fog = false;
      const mesh = draw(same, material, `family, ${room}`);
      mesh.castShadow = mesh.receiveShadow = true;
      draw(quads(1), shadeMaterial(tables, lighting), `family shade, ${room}`).renderOrder = 1;
      const n = f.rooms.push({ people: who, live, tables }) - 1;
      who.forEach((i, row) => {
        const p = FAMILY[i]!, own: (typeof f.things)[number] = { who: i, row, room: n };
        const wear = (from: THREE.Mesh): THREE.Mesh => {
          const m = new THREE.Mesh(from.geometry, skin[room]);
          m.name = from.name;
          for (const c of from.children) m.add(new THREE.Mesh((c as THREE.Mesh).geometry, (c as THREE.Mesh).material));
          m.castShadow = m.receiveShadow = true;
          f.group.add(m);
          return m;
        };
        if (p.hat !== undefined) own.hat = wear(hats[p.hat % 5]!);
        if (p.glass) own.glass = wear(cup);
        f.things.push(own);
      });
      await breathe();
    }
    f.update(0, 0, new THREE.Vector3(0, 1.6, 0), false);
    return f;
  }

  update(dt: number, time: number, eye: THREE.Vector3, calm: boolean): void {
    this.rooms.forEach(({ people, live, tables }, n) => {
      people.forEach((i, row) => {
        const p = FAMILY[i]!;
        this.greeted[i]! += dt;
        const gap = Math.hypot(p.x - eye.x, p.z - eye.z);
        const swell = 0.5 + 0.5 * Math.sin(time * 0.7 + 0.6 * Math.sin(i));
        const want = Math.max(smoothstep(5.5, 3.2, gap) * (0.55 + 0.45 * swell), smoothstep(3.4, 2.6, this.greeted[i]!));
        this.joy[i] = dt > 0 ? damp(this.joy[i]!, want, 2.2, dt) : want;
        const pose = holdPose(p, i, time, this.joy[i]!, calm, this.pose);
        // now and then they look round at whoever has just come in
        const to = Math.atan2(eye.x - p.x, eye.z - p.z) - p.yaw;
        const you = clamp(Math.atan2(Math.sin(to), Math.cos(to)), -1.05, 1.05);
        if (p.doing !== 'wave') pose.headYaw = lerp(pose.headYaw, you, smoothstep(5.5, 4, gap) * smoothstep(0.1, 0.7, Math.sin(time * 0.5 + i * 1.9) + (p.doing === 'welcome' ? 1 : 0.15)) * 0.85);
        const base = row * LIVE_COLUMNS * 4, end = base + (LIVE_COLUMNS - 3) * 4;
        solvePose(pose, live, base);
        live.set([p.x, G, p.z, p.yaw, p.scale, 0, 0, ((i * 0.618) % 1) * 0.9 + 0.05, 1], end);
      });
      tables.live.needsUpdate = true;
      for (const t of this.things) if (t.room === n) {
        const p = FAMILY[t.who]!, base = t.row * LIVE_COLUMNS * 4;
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
        const place = (m: THREE.Mesh): void => void m.position.set((at[0]! * c + at[2]! * s) * p.scale + p.x, at[1]! * p.scale + G, (at[2]! * c - at[0]! * s) * p.scale + p.z);
        if (t.hat) {
          onBone(live, base, BONE.head, 0.012, 1.722, -0.012, at);
          place(t.hat);
          const o = base + BONE.head * 8;
          t.hat.quaternion.setFromAxisAngle(UP, p.yaw).multiply(turn.set(live[o]!, live[o + 1]!, live[o + 2]!, live[o + 3]!)).multiply(TILT);
          t.hat.scale.setScalar(0.95);
        }
        if (t.glass) {
          onBone(live, base, BONE.foreArmR, ...HAND, at);
          place(t.glass);
          t.glass.rotation.set(0.12 * Math.sin(time * 1.3 + t.who), 0, 0.1 * Math.sin(time * 1.1 + t.who * 2));
        }
      }
    });
  }

  /** Where somebody can be touched: the middle of the chest. */
  spots(): { who: number; at: THREE.Vector3 }[] {
    return FAMILY.map((p, who) => ({ who, at: new THREE.Vector3(p.x, G + (p.seat === undefined ? 1.3 : p.seat + 0.45) * (p.seat === undefined ? p.scale : 1), p.z) }));
  }
  greet(who: number): void {
    this.greeted[who] = 0;
  }
  dispose(): void {
    for (const { tables } of this.rooms) {
      tables.live.dispose();
      tables.looks.dispose();
    }
  }
}
const UP = new THREE.Vector3(0, 1, 0);
const turn = new THREE.Quaternion();
const TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, 0, -0.1));
