import * as THREE from 'three/webgpu';
import type { QualityLevel } from '../../config';
import { clamp } from '../../core/math';
import type { SoundCue, Tap } from '../types';
import { bodyGeometry, type Outfit } from './body';
import { castPeople, dressPeople, type Person, type StandingArea, type WalkingPath } from './cast';
import { bodyMaterial, type CrowdLighting, glowMaterial, LIVE_COLUMNS, makeTables, quads, shadeMaterial, type Tables, uniforms } from './look';
import { type Mood, movePerson, WAVE_SECONDS } from './motion';
import { BODY, solvePose } from './pose';

/** How big a crowd may be at each quality level. `near` people use the detailed body. */
export const CROWD_QUALITY: Record<QualityLevel, { most: number; near: number; nearDistance: number }> = {
  low: { most: 110, near: 10, nearDistance: 11 },
  medium: { most: 220, near: 22, nearDistance: 15 },
  high: { most: 300, near: 24, nearDistance: 17 },
};

/** Cheering runs through a crowd at about this speed, m/s. */
const WAVE_SPEED = 11;
/** the cheer amount is remembered in steps this long, for this many steps */
const MEMORY_STEP = 0.05;
const MEMORY = 200;

export interface CrowdOptions {
  seed: number;
  /** people wanted. Fewer come when the quality level or the space does not allow it: see `people.length`. */
  count: number;
  outfit: Outfit;
  paths?: readonly WalkingPath[];
  areas?: readonly StandingArea[];
  /** height of the ground at x, z. Default 0 everywhere. */
  ground?: (x: number, z: number) => number;
  level?: QualityLevel;
  /** shares of the crowd, 0..1 */
  phones?: number;
  sparklers?: number;
  hoods?: number;
  /** colours of coats, shirts and dresses, instead of the outfit's own mix */
  colours?: readonly number[];
  /** colours of trousers and shorts, and the share of people without shoes (warm outfit) */
  trousers?: readonly number[];
  barefoot?: number;
  /** 0..1 snow lying on hats and shoulders */
  snow?: number;
  lighting?: CrowdLighting;
  /** bodies throw real shadows (draws them once more per shadow map). Soft contact shade is always there. */
  shadows?: boolean;
  /** reduced motion: slower gestures, sparklers glow without flicker */
  calm?: boolean;
  /** pause between building steps, from the world's context */
  breathe?: () => Promise<void>;
}

/**
 * People at real size, four or five draw calls for all of them: the detailed bodies near you, the simple
 * ones further away, the shade under their feet, the glow of sparklers and phones, and, on open paths, whoever is
 * just appearing or leaving.
 *
 * Positions are world metres, so add `crowd.group` to the scene without moving or turning it.
 */
export class Crowd {
  readonly group = new THREE.Group();
  /** how much the crowd cheers, 0..1. A change spreads out from `cheerFrom` like a wave. */
  cheer = 0;
  readonly cheerFrom = new THREE.Vector3();
  calm: boolean;

  private readonly memory = new Float32Array(MEMORY);
  private memoryAt = 0;
  private memoryTime = 0;
  private readonly live: Float32Array;
  private readonly tables: Tables;
  private readonly u = uniforms();
  private readonly mood: Mood;
  private readonly order: Int32Array;
  private readonly gaps: Float32Array;
  private readonly near: THREE.Mesh;
  private readonly far: THREE.Mesh;
  /** people dissolving at the open end of a path. Only there when a crowd has open paths. */
  private readonly fading: THREE.Mesh[] = [];
  private readonly shade: THREE.Mesh;
  private readonly glow: THREE.Mesh;
  private readonly v = new THREE.Vector3();
  private readonly foot = new THREE.Vector3();
  private readonly quality: (typeof CROWD_QUALITY)[QualityLevel];
  private readonly bend: ((p: THREE.Vector3) => THREE.Vector3) | undefined;
  private started = false;

  static async create(o: CrowdOptions): Promise<Crowd> {
    const breathe = o.breathe ?? (async () => {});
    const quality = CROWD_QUALITY[o.level ?? 'medium'];
    const cast = { ...o, count: Math.min(o.count, quality.most) };
    const people = castPeople(cast);
    await breathe();
    const looks = dressPeople(people, cast);
    const fine = bodyGeometry(o.outfit, true);
    await breathe();
    const coarse = bodyGeometry(o.outfit, false);
    await breathe();
    return new Crowd(people, looks, fine, coarse, o);
  }

  private constructor(readonly people: readonly Person[], looks: Float32Array, fine: THREE.BufferGeometry, coarse: THREE.BufferGeometry, o: CrowdOptions) {
    const n = Math.max(people.length, 1);
    this.quality = CROWD_QUALITY[o.level ?? 'medium'];
    this.calm = o.calm ?? false;
    this.live = new Float32Array(n * LIVE_COLUMNS * 4);
    this.tables = makeTables(this.live, looks.length ? looks : new Float32Array(32), n);
    this.order = Int32Array.from({ length: people.length }, (_, i) => i);
    this.gaps = new Float32Array(n);
    this.u.snow.value = o.snow ?? 0;
    const ground = o.ground ?? (() => 0);
    this.mood = { dt: 0, time: 0, cheer: 0, calm: this.calm, ground };
    for (const p of people) p.ground = ground(p.x, p.z);

    const lighting = o.lighting ?? {};
    this.bend = lighting.bend?.point;
    const body = bodyMaterial(this.tables, o.outfit, this.u.snow, lighting);
    const make = (g: THREE.BufferGeometry, m: THREE.Material, name: string): THREE.Mesh => {
      const who = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
      who.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('who', who);
      const mesh = new THREE.Mesh(g, m);
      mesh.name = name;
      mesh.frustumCulled = false; // the bodies are placed in the shader, Three cannot know where they are
      this.group.add(mesh);
      return mesh;
    };
    this.near = make(fine, body, 'crowd near');
    this.far = make(coarse, body, 'crowd far');
    if (people.some((p) => p.lane && !p.lane.closed)) {
      // both bodies once more, sharing their vertices, with a material that can dissolve
      const dissolving = bodyMaterial(this.tables, o.outfit, this.u.snow, lighting, true);
      for (const g of [coarse, fine]) {
        const same = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(g.attributes)) if (name !== 'who') same.setAttribute(name, a);
        same.setIndex(g.index);
        this.fading.push(make(same, dissolving, 'crowd fading'));
      }
    }
    this.shade = make(quads(1), shadeMaterial(this.tables, lighting), 'crowd shade');
    this.glow = make(quads(2), glowMaterial(this.tables, this.u.time, this.u.calm, lighting), 'crowd glow');
    this.shade.renderOrder = 1;
    this.glow.renderOrder = 6;
    this.fill(this.shade, people);
    this.fill(this.glow, people.filter((p) => p.holds !== 'nothing'));
    for (const mesh of [this.near, this.far, ...this.fading]) {
      mesh.castShadow = o.shadows ?? false;
      mesh.receiveShadow = true;
    }
    this.update(0, 0);
  }

  /** Tells a mesh which people it draws. */
  private fill(mesh: THREE.Mesh, who: readonly Person[]): void {
    const slot = mesh.geometry.attributes.who!;
    who.forEach((p, i) => slot.setX(i, p.index));
    slot.needsUpdate = true;
    (mesh as unknown as { count: number }).count = who.length;
    mesh.visible = who.length > 0;
  }

  /**
   * All time comes from here. Where people walk and how they stand are formulas of `time`; `dt` only
   * drives moods that fade (cheering, waving, a sparkler burning down). With dt = 0 everybody holds
   * their pose exactly.
   *
   * @param dt world seconds since the last frame, 0 while the world stands still
   * @param time running world time
   * @param eye where the camera is, to give the people near it the detailed body
   */
  update(dt: number, time: number, eye?: THREE.Vector3): void {
    if (dt <= 0 && this.started) {
      if (eye) this.share(eye);
      return;
    }
    const step = Math.min(dt, 0.1);
    this.u.time.value = time;
    this.u.calm.value = this.calm ? 1 : 0;
    this.remember(step);
    const { mood, live } = this;
    mood.dt = step;
    mood.time = time;
    mood.calm = this.calm;
    for (const p of this.people) {
      mood.cheer = this.cheerAt(p);
      movePerson(p, mood);
      const row = p.index * LIVE_COLUMNS * 4;
      solvePose(p.pose, live, row);
      const at = row + (LIVE_COLUMNS - 3) * 4;
      live[at] = p.x;
      live[at + 1] = p.ground;
      live[at + 2] = p.z;
      live[at + 3] = p.yaw;
      live[at + 4] = p.scale;
      // sparklers crackle: small quick changes of brightness, none in calm mode
      const crackle = this.calm ? 1 : 0.88 + 0.12 * Math.sin(time * 31 + p.index * 7) * Math.sin(time * 19.7 + p.index);
      live[at + 5] = p.lit > 0.002 ? p.lit * crackle * p.fade : 0;
      live[at + 6] = p.holds === 'phone' ? p.fade : 0;
      live[at + 7] = p.r[0]!;
      live[at + 8] = p.fade;
    }
    this.tables.live.needsUpdate = true;
    this.share(eye ?? this.eye);
    if (eye) this.eye = (this.eye ?? new THREE.Vector3()).copy(eye);
    this.started = true;
  }

  /** Splits the crowd between the detailed and the simple body: nearest first, up to a limit. */
  private share(eye: THREE.Vector3 | null): void {
    const { order, gaps, people } = this;
    const limit = this.quality.nearDistance;
    for (const p of people) {
      const d = eye ? Math.hypot(p.x - eye.x, p.ground + 1 - eye.y, p.z - eye.z) : 1e6;
      // someone who is already detailed stays so a little longer, so nobody flips back and forth
      gaps[p.index] = this.detailed[p.index]! % 2 === 1 ? d - 0.8 : d;
    }
    order.sort((a, b) => gaps[a]! - gaps[b]!);
    // 0 = simple, 1 = detailed, 2 and 3 = the same while dissolving
    let n = 0;
    while (n < order.length && n < this.quality.near && gaps[order[n]!]! < limit) n++;
    let changed = !this.started;
    for (let i = 0; i < order.length; i++) {
      const is = (i < n ? 1 : 0) + (people[order[i]!]!.fade < 1 ? 2 : 0);
      if (this.detailed[order[i]!] !== is) changed = true;
      this.detailed[order[i]!] = is;
    }
    if (!changed) return;
    this.fill(this.near, people.filter((p) => this.detailed[p.index] === 1));
    this.fill(this.far, people.filter((p) => !this.detailed[p.index]));
    this.fading.forEach((mesh, i) => this.fill(mesh, people.filter((p) => this.detailed[p.index] === 2 + i)));
  }
  /** last known place of the camera */
  private eye: THREE.Vector3 | null = null;
  private readonly detailed: Record<number, number> = {};

  private remember(dt: number): void {
    this.memoryTime += dt;
    while (this.memoryTime >= MEMORY_STEP) {
      this.memoryTime -= MEMORY_STEP;
      this.memoryAt = (this.memoryAt + 1) % MEMORY;
      this.memory[this.memoryAt] = clamp(this.cheer);
    }
  }
  /** The further from the start of the wave, the older the cheer amount someone reacts to. */
  cheerAt(p: Person): number {
    const delay = Math.hypot(p.x - this.cheerFrom.x, p.z - this.cheerFrom.z) / WAVE_SPEED + p.r[2]! * 0.5;
    const back = Math.min(MEMORY - 1, Math.floor(delay / MEMORY_STEP));
    return this.memory[(this.memoryAt - back + MEMORY) % MEMORY]!;
  }

  /** The person under the pointer, nearest first, or null. */
  find(tap: Tap): Person | null {
    const { camera } = tap;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    let best: Person | null = null;
    let bestDepth = 60;
    const flat = (p: THREE.Vector3): number => {
      this.bend?.(p);
      p.applyMatrix4(camera.matrixWorldInverse);
      const depth = -p.z;
      p.set(p.x / depth / half, p.y / depth / half, depth);
      return depth;
    };
    for (const p of this.people) {
      // a person on screen is a line from the feet to the head, with some width
      const depth = flat(this.foot.set(p.x, p.ground + 0.1, p.z));
      if (depth < 0.6 || depth > bestDepth) continue;
      if (flat(this.v.set(p.x, p.ground + BODY.height * p.scale * 0.95, p.z)) < 0.6) continue;
      const dx = this.v.x - this.foot.x, dy = this.v.y - this.foot.y;
      const px = tap.x * tap.aspect - this.foot.x, py = tap.y - this.foot.y;
      const t = clamp((px * dx + py * dy) / (dx * dx + dy * dy || 1));
      // small far people still get a finger-sized target
      if (Math.hypot(px - dx * t, py - dy * t) > Math.max(0.3 / depth / half, 0.028)) continue;
      best = p;
      bestDepth = depth;
    }
    return best;
  }

  /** The nearest person to the tap waves, or lights their sparkler. Returns them, or null if nobody was there. */
  tap(tap: Tap, cue?: SoundCue): Person | null {
    const p = this.find(tap);
    if (!p) return null;
    this.greet(p);
    const at = new THREE.Vector3(p.x, p.ground + 1.5 * p.scale, p.z);
    cue?.(p.holds === 'sparkler' ? 'sparkler' : 'person', this.bend?.(at) ?? at, 1);
    return p;
  }
  /** Makes one person react, as if tapped. */
  greet(p: Person): void {
    if (p.holds === 'sparkler' && p.lit < 0.5) p.burn = 0;
    else if (p.greeted > WAVE_SECONDS) p.greeted = 0;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const mesh of [this.near, this.far, this.shade, this.glow, ...this.fading]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.tables.live.dispose();
    this.tables.looks.dispose();
    this.group.clear();
  }
}
