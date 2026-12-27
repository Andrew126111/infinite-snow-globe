import * as THREE from 'three/webgpu';
import { clamp, damp, noise1, type Pose, Rail, smoothstep } from '../../core/math';
import { type N, exp, normalWorld, positionWorld, uniform, vec3 } from '../../core/tsl';
import { AssetScope, disposeTree } from '../../materials/assets';
import { nightAmbience } from '../city';
import { Crowd, type CrowdOptions } from '../crowd/crowd';
import { ambience } from '../desk';
import type { EgyptSpace } from '../egypt/space';
import { redUmbrella } from '../egypt/umbrella';
import { Fireworks } from '../fireworks/fireworks';
import { Giant } from '../giant';
import { Signs } from '../street/sign';
import type { StreetSpace } from '../street/space';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from '../types';
import { Eye } from './eye';
import { Family } from './family';
import { ground } from './ground';
import { G, house, type HouseParts, type Lamps, lampsAndRooms, U } from './house';
import { BEATS, CARD, DOME, EYE, eyeAt, groundAt, STAND, TREMBLE, UMBRELLA, whirlAt, WINDOW } from './plan';
import { CAT, CUP, type Living, rooms, TREE } from './rooms';
import { glassDome, sky, Snowfall } from './sky';
import { HomeSpace } from './space';
import { Lights, street, type StreetParts } from './street';
import { DESK_CUP, DESK_LAMP, upstairs } from './upstairs';

/** Eye height on the two floors. */
const [LOW, HIGH] = [G + 1.6, U + 1.6];
/** Part of the walk where you are through the front door. */
const IN_DOORS = 0.31;

/** The way through the house; while the house trembles, so do you. */
class ShakingRail extends Rail {
  shake = 0;
  clock = 0;
  override sample(t: number, out: Pose): Pose {
    super.sample(t, out);
    if (this.shake > 0.001) {
      out.pos.y += noise1(this.clock * 15, 1) * 0.006 * this.shake;
      out.pos.z += noise1(this.clock * 13, 2) * 0.004 * this.shake;
    }
    return out;
  }
}

/**
 * Home, a few minutes after midnight on New Year's morning. No real street, but any of them.
 *
 * What photos of this show, and what is therefore here:
 *  1. Lamps make warm pools on blue snow, and the sky over a town is brown, not black.
 *  2. Snow is never flat: it lies on every rail and wire, and heaps up along the cleared path.
 *  3. Rooms are lit from low, small lamps; the corners are dark and the ceiling is only half lit.
 *  4. After a party nothing is thrown about: it stands where a hand let go of it.
 *  5. An eye close by is wet and layered: a dark ring, amber threads, a window mirrored across it.
 *
 * The impossible moment: you find out what this street stands in, and who has been carrying it.
 */
export class HomeWorld implements World {
  readonly id = 'home' as const;
  readonly scene = new THREE.Scene();
  readonly dome = DOME;
  readonly look = { exposure: 1.3, aperture: 0.004, saturation: 1, tint: [1, 1, 1] as const };
  readonly rail = new ShakingRail([
    { t: 0, pos: [-20, 19, 42], look: [-2, 3, 0], fov: 50 },
    { t: 0.07, pos: [-5, 12, 26], look: [-2, 3, -6], fov: 52 },
    { t: 0.13, pos: [0, 4.5, 13], look: [-1.5, 3, -6], fov: 55 },
    { t: 0.18, pos: [1.2, 2.2, 5.5], look: [-6, 3, -2], fov: 56 },
    { t: 0.23, pos: [-3, 1.95, -0.6], look: [-9.5, 2.1, -2.3], fov: 55 },
    { t: 0.27, pos: [-7.3, 2.05, -2.25], look: [-12, 2, -2.5], fov: 56 },
    { t: 0.305, pos: [-9.6, LOW, -2.35], look: [-12.6, 1.8, -3], fov: 58 },
    { t: 0.345, pos: [-11.3, LOW, -2.05], look: [-12.6, 1.45, 1.6], fov: 60 },
    { t: 0.385, pos: [-11.75, LOW, -0.4], look: [-12.1, 1.15, 2.4], fov: 60 },
    { t: 0.425, pos: [-12, LOW, 0.4], look: [-10.5, 1.2, 2.6], fov: 60 },
    { t: 0.465, pos: [-13, LOW, 0.95], look: [-16.4, 1.35, 1.6], fov: 60 },
    { t: 0.505, pos: [-14.6, LOW, 0.75], look: [-16.7, 1.3, 1.7], fov: 60 },
    { t: 0.54, pos: [-16.2, LOW, 0.25], look: [-18.4, 1.9, 1.7], fov: 60 },
    { t: 0.565, pos: [-17.35, LOW, -0.55], look: [-17.9, 1.9, -3], fov: 60 },
    { t: 0.59, pos: [-17.75, LOW, -2.1], look: [-16.4, 2.1, -3.6], fov: 60 },
    { t: 0.608, pos: [-17.45, LOW + 0.05, -3.35], look: [-15.2, 2.7, -3.75], fov: 60 },
    { t: 0.64, pos: [-15.6, 3.42, -3.4], look: [-13.9, 4.2, -3.8], fov: 60 },
    { t: 0.668, pos: [-13.75, 4.86, -3.3], look: [-12.5, 4.75, -1.8], fov: 60 },
    { t: 0.688, pos: [-12.98, HIGH, -2.2], look: [-12.5, 4.7, 0.5], fov: 60 },
    { t: 0.706, pos: [-12.8, HIGH, -0.8], look: [-10.6, 4.6, 1.4], fov: 60 },
    { t: 0.735, pos: [-12.25, HIGH, 0.85], look: [-9.5, 4.85, 1.5], fov: 58 },
    { t: 0.83, pos: [-11.75, HIGH, 1.25], look: [0, 5.7, 1.7], fov: 56 },
    { t: 0.915, pos: [-11.3, HIGH, 1.3], look: [0, 5.7, 1.7], fov: 54 },
    { t: 0.965, pos: [-10.62, U + 1.12, 1.32], look: [-9.9, U + 0.85, 1.32], fov: 46 },
    { t: 1, pos: [STAND.x - 0.5, STAND.y + 0.13, STAND.z], look: [STAND.x, STAND.y + 0.075, STAND.z], fov: 38 },
  ]);
  readonly gate = { kind: 'globe' as const, stand: STAND, radius: 0.08, yaw: -Math.PI / 2 };
  readonly probe = new THREE.Vector3(1, 4, 6);
  readonly gateProbe = new THREE.Vector3(STAND.x - 0.35, STAND.y + 0.35, STAND.z);
  readonly attention = { point: new THREE.Vector3(), weight: 0 };
  /** the kitchen clock: twenty past twelve */
  readonly hums = [{ kind: 'clock' as const, point: new THREE.Vector3(-18.6, G + 2.18, 1.2), loud: 0 }];
  readonly cardSpot = CARD;
  cue?: SoundCue;
  giant!: Giant;
  /** seconds since the first tremble; -99 before it */
  clock = -99;
  /** for pictures: holds the clock of the moment still */
  hold: number | null = null;

  private readonly scope = new AssetScope();
  private readonly space = new HomeSpace();
  private readonly mine = new Set<THREE.Object3D>();
  private readonly hand = new THREE.Group();
  private readonly near = new THREE.Group();
  private eye!: Eye;
  private snow!: Snowfall;
  private skyMesh!: THREE.Mesh;
  private glass!: THREE.Mesh;
  private floor!: Awaited<ReturnType<typeof ground>>;
  private street!: StreetParts;
  private house!: HouseParts;
  private living!: Living;
  private downstairs!: THREE.Group;
  private upstairs!: THREE.Group;
  private family!: Family;
  private lamps!: Lamps;
  private readonly bright: { lamp: THREE.PointLight; power: number }[] = [];
  private fireworks!: Fireworks;
  private signs: Signs | null = null;
  private readonly crowds: Crowd[] = [];
  private readonly glow = uniform(1);
  /** things touched: when, and what is on */
  private treeOn = 1;
  private deskOn = 1;
  private petted = 0;
  private stirred = 0;
  private winked = -99;
  private opened = 0;
  private lastT = 0;
  private lastClock = -99;

  async preload(ctx: WorldContext): Promise<void> {
    const { scene, scope, space, near, hand } = this;
    const { level, renderer } = ctx.gpu;
    const low = level === 'low';
    scene.fogNode = space.fogNode();
    scene.environment = scope.own(nightAmbience(renderer)).texture;
    scene.environmentIntensity = 0.35;
    const warm = scope.own(ambience(renderer, 1, 0.5)).texture;
    await ctx.breathe();
    const { lamps, rooms: set } = lampsAndRooms(low);
    this.lamps = lamps;
    for (const lamp of Object.values(lamps) as THREE.PointLight[]) {
      this.bright.push({ lamp, power: lamp.intensity });
      scene.add(lamp);
    }
    this.eye = new Eye(low);
    await ctx.breathe();
    this.snow = new Snowfall(space, low ? 3200 : 12000);
    this.skyMesh = sky(space);
    this.glass = glassDome(space);
    await ctx.breathe();
    this.floor = await ground(space, await scope.textures('snow_02'), ctx.breathe, low);
    this.street = await street(space, ctx.breathe, low);
    const small = new Lights();
    this.house = await house(space, scope, set, small, ctx.breathe);
    const { group, living } = await rooms(space, scope, set, small, ctx.breathe);
    this.downstairs = group;
    this.living = living;
    this.upstairs = await upstairs(space, scope, set, small, ctx.breathe);
    this.family = await Family.create(space, set, level, ctx.breathe);
    this.downstairs.add(this.family.group);
    await ctx.breathe();
    const fairy = small.build(this.glow.mul(space.fairy.mul(0.85).add(0.15)));
    fairy.name = 'small lights';
    for (const o of [this.house.inside, this.downstairs, this.upstairs]) o.traverse((c) => {
      const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.isMeshStandardMaterial) {
        m.envMap = warm;
        m.envMapIntensity = 0.32;
      }
    });
    this.giant = new Giant(low ? 22 : 36, [0.16, 0.09, 0.035], (d, colour) => space.haze(d).add(colour.mul(0.06)));
    this.giant.mesh.scale.setScalar(1.6);
    hand.add(this.giant.mesh);
    this.fireworks = new Fireworks('reykjavik', level, { origin: [10, 0, -190], seed: 24, scale: 0.7 });
    this.fireworks.onSound = (e) => this.cue?.(e.name, new THREE.Vector3(e.position.x, e.position.y, e.position.z), e.strength * (this.lastT > IN_DOORS ? 0.16 : 0.55));
    await ctx.breathe();
    const umbrella = redUmbrella(space as unknown as EgyptSpace, () => 0);
    umbrella.position.set(UMBRELLA.x, groundAt(UMBRELLA.x, UMBRELLA.z), UMBRELLA.z);
    umbrella.rotation.y = -1.9;
    near.add(umbrella, this.fireworks.group);
    scene.add(this.skyMesh, this.glass, this.eye.group, this.floor.mesh, this.street.group, this.house.shell, this.house.inside, this.downstairs, this.upstairs, fairy, this.snow.mesh, space.night, hand, near);
    if (ctx.card?.world === this.id) this.hangWords(ctx.card.message || ctx.card.name);
    await ctx.breathe();
    await this.neighbours(ctx);
    for (const o of scene.children) this.mine.add(o);
  }

  /** The words of a made globe, on wires across the street, facing you as you come down. */
  private hangWords(words: string): void {
    this.signs = new Signs({ sea: false, open: 8.6, time: this.space.time } as unknown as StreetSpace, words, 9.3, 3);
    const g = this.signs.group;
    g.position.set(0, 0.2, 3);
    this.signs.onCrumble = (at) => this.cue?.('letters', at.clone().applyMatrix4(g.matrixWorld), 1);
    this.near.add(g);
  }

  /** Neighbours who came out for the fireworks. Nobody stands within six metres of the way. */
  private async neighbours(ctx: WorldContext): Promise<void> {
    const common: Pick<CrowdOptions, 'outfit' | 'ground' | 'level' | 'lighting' | 'calm' | 'breathe' | 'hoods'> = {
      outfit: 'winter', ground: groundAt, level: ctx.gpu.level, calm: ctx.reducedMotion, breathe: ctx.breathe, hoods: 0.2,
      lighting: { lightsNode: this.space.outdoors, light: ({ albedo }) => this.space.outdoor(positionWorld, normalWorld, albedo) },
    };
    for (const o of [
      { seed: 51, count: 26, phones: 0.1, sparklers: 0.3, paths: [], areas: [{ centre: [12.4, 0.6], size: [5, 5], facing: [0, -60], weight: 1 }, { centre: [10.4, 6.8], size: [3.4, 3], facing: [0, -40], weight: 1 }] },
      { seed: 52, count: 34, phones: 0.12, sparklers: 0.22, paths: [{ points: [[-5.1, -17], [-5.1, -34]], width: 1, closed: false, weight: 0.5 }], areas: [{ centre: [0, -21], size: [5, 9], facing: [0, -90], weight: 1 }] },
    ] as const) {
      const crowd = await Crowd.create({ ...common, ...(o as unknown as Pick<CrowdOptions, 'seed' | 'count' | 'phones' | 'sparklers' | 'paths' | 'areas'>) });
      this.crowds.push(crowd);
      this.near.add(crowd.group);
      await ctx.breathe();
    }
  }

  heightAt(x: number, z: number): number {
    return groundAt(x, z);
  }
  /** Flakes in the globe: blue above, gold near the lamps. */
  flakeLight(p: N): N {
    return vec3(1, 0.8, 0.6).mul(this.space.deskLight).mul(0.3).add(vec3(0.1, 0.12, 0.16)).add(vec3(1, 0.56, 0.24).mul(exp(p.x.abs().mul(-0.12))).mul(0.3));
  }

  enter(): void {
    this.clock = this.lastClock = -99;
    this.lastT = 0;
  }
  exit(): void {
    this.enter();
  }

  update(f: FrameInfo): void {
    const s = this.space;
    const p = f.presence, inside = p >= 1;
    const photo = f.dt === 0 && inside && f.t === 0;
    const eye = f.pose.pos;
    s.time.value = f.time;
    s.presence.value = p;
    s.storm.value = f.storm;
    s.deskLight.value = 0.3 * (1 - smoothstep(0.15, 0.95, p));
    s.fogStart.value = p < 1 ? Math.max(0, eye.distanceTo(DOME.centre) - 120) : 0;
    this.look.aperture = 0.004 + 0.07 * smoothstep(0.93, 0.99, f.t);

    this.moment(f, inside && !photo);
    this.skyMesh.visible = p > 0.01;
    this.skyMesh.position.copy(photo ? this.probe : eye);
    this.skyMesh.scale.setScalar(photo ? 860 : 1300);
    const seen = inside && !photo && f.t > 0.118;
    const out = f.t < 0.5 || f.t > 0.63;
    this.house.blinds.visible = f.t < 0.165 || !inside;
    this.house.blindness.value = inside ? 1 - smoothstep(0.125, 0.16, f.t) : 1;
    this.house.inside.visible = seen;
    this.downstairs.visible = seen && f.t < 0.705;
    this.upstairs.visible = seen && (f.t < 0.24 || f.t > 0.52);
    this.street.group.visible = this.floor.mesh.visible = out;
    this.near.visible = inside && f.t < 0.5;
    this.hand.visible = inside && !photo && f.t < 0.29;
    this.giant.outside.value = 0.6 * (1 - smoothstep(0.03, 0.13, f.t));
    this.giant.mesh.position.copy(eye);
    this.snow.mesh.visible = p > 0.3 && out;
    const deep = clamp(this.clock / 4);
    this.snow.update(f.simDt, eye, f.storm, 1 - 0.75 * deep);
    s.fairy.value = this.treeOn;
    this.glow.value = seen ? 1 : 0.8;
    if (!inside) return;
    this.holdGlobe(photo || f.t > 0.6);

    // the front door opens when you are on the steps
    const wide = smoothstep(0.255, 0.292, f.t);
    this.house.door.rotation.y = -1.62 * wide;
    if (!photo && f.dt > 0) {
      if (this.opened < 0.02 && wide >= 0.02 && this.lastT < 0.27) {
        this.cue?.('door', new THREE.Vector3(-9.5, 1.6, -2.4), 1);
        this.cue?.('voices', new THREE.Vector3(-17, 1.6, -8), 0.6);
      }
      this.opened = wide;
    }
    if (!photo && f.dt > 0 && this.lastT < 0.435 && f.t >= 0.435 && f.t < 0.52) {
      // the kitchen: everybody at once, and glasses
      const table = new THREE.Vector3(-16.4, 1.7, 1.7);
      this.cue?.('voices', table, 0.8);
      this.cue?.('cup', table, 1);
    }
    this.lastT = f.t;
    if (this.downstairs.visible && !photo) this.family.update(f.simDt, f.time, eye, f.calm);
    this.hums[0]!.loud = smoothstep(0.29, 0.34, f.t) * (1 - 0.6 * smoothstep(0.6, 0.72, f.t));

    // the blanket over two laps breathes a little; the cat is asleep
    const breath = Math.sin(f.time * 1.35), purr = Math.exp(-this.petted * 0.5);
    this.petted += f.simDt;
    this.stirred += f.simDt;
    this.living.blanket.scale.set(1, 1 + 0.012 * breath, 1);
    this.living.cat.scale.set(1 + 0.008 * Math.sin(f.time * 2.1), 1 + 0.028 * Math.sin(f.time * 2.1) + 0.07 * purr * (0.6 + 0.4 * Math.sin(f.time * 5)), 1);
    for (const m of this.living.steams) m.scale.set(1 + 0.8 * Math.exp(-this.stirred * 0.7) * smoothstep(0, 0.3, this.stirred), 1, 1);
    const knock = (f.time * 0.13) % 1;
    this.living.hand.value = smoothstep(0, 0.09, knock) * (1 - smoothstep(0.5, 0.66, knock));

    const l = this.lamps;
    for (const { lamp, power } of this.bright) lamp.intensity = power;
    l.tree.intensity *= this.treeOn;
    l.desk.intensity *= 0.06 + 0.94 * this.deskOn;
    l.telly.intensity *= f.calm ? 1 : 0.8 + 0.25 * noise1(f.time * 1.3, 7);
    s.telly.value = 1;
    l.outside.intensity = 5 * smoothstep(BEATS.arrive, BEATS.there + 1, this.clock);

    // the shoveller at the end of the street: push, lift, throw
    const beat = (f.time * 0.36) % 1, lift = smoothstep(0.42, 0.62, beat) * (1 - smoothstep(0.75, 0.97, beat));
    this.street.shoveller.rotation.set(-0.2 * lift, 2.2 + 0.85 * lift, 0);
    this.street.shoveller.position.y = groundAt(5.1, -10.4) + 0.03 * lift;
    this.signs?.update(f.simDt, f.t > 0.02 ? new THREE.Vector3(0, 0, -60) : null);
    this.fireworks.fade.value = photo ? 0 : smoothstep(0.045, 0.1, f.t) * (1 - smoothstep(0.42, 0.5, f.t));
    if (this.near.visible && !photo) this.fireworks.update(f.time, eye, f.calm);
    for (const c of this.crowds) {
      c.group.visible = !photo && f.t > 0.035 && f.t < 0.3;
      if (!c.group.visible) continue;
      c.calm = f.calm;
      c.cheerFrom.set(0, 0, -40);
      c.cheer = 0.25;
      c.update(f.simDt, f.time, eye);
    }
  }

  /** Runs the clock of the moment. It starts by itself and never lags behind somebody who hurries. */
  private moment(f: FrameInfo, live: boolean): void {
    const s = this.space;
    if (!live || f.t < 0.6) this.clock = -99;
    else if (this.hold !== null) this.clock = this.hold;
    else if (f.t >= TREMBLE || this.clock > -1) {
      const least = smoothstep(TREMBLE, 0.93, f.t) * (BEATS.smile + 2);
      this.clock = Math.max(this.clock < 0 ? 0 : this.clock + f.simDt, least);
    }
    const c = this.clock;
    const beat = (at: number, name: string, point?: THREE.Vector3): void => {
      if (live && this.lastClock < at && c >= at && c < at + 1.5) this.cue?.(name, point, 1);
    };
    beat(0.001, 'tremble');
    beat(BEATS.whirl, 'swirl');
    beat(BEATS.found - 0.2, 'eye');
    beat(BEATS.smile, 'smile');
    this.lastClock = c;

    const { near, ...rest } = eyeAt(c, Eye.towards(f.pose.pos));
    this.winked += f.dt;
    const wink = smoothstep(0, 0.11, this.winked) * (1 - smoothstep(0.17, 0.42, this.winked));
    const state = { near, ...rest, blink: Math.max(rest.blink, wink), pupil: rest.pupil + 0.7 * (1 - this.deskOn) };
    this.eye.light.value = smoothstep(BEATS.arrive, BEATS.there, c);
    this.eye.update(state, f.pose.pos, 52 * (1 - near), f.time);
    s.reveal.value = smoothstep(BEATS.shadow, BEATS.there, c);
    this.glass.visible = s.reveal.value > 0.001 || f.presence >= 1;
    // a warm shadow comes over the roofs from behind the houses
    s.shadow.value.set(62 - 74 * smoothstep(BEATS.shadow - 0.6, BEATS.there, c), 0.75 * smoothstep(BEATS.shadow - 0.8, BEATS.shadow + 0.6, c) * (1 - 0.72 * smoothstep(BEATS.arrive + 1.5, BEATS.there + 1, c)));
    const [turn, up] = whirlAt(c, f.calm);
    this.snow.whirl.value.set(turn, up);
    const shake = f.calm || c < 0 ? 0 : smoothstep(0, 0.5, c) * (1 - smoothstep(4.5, 8, c));
    s.tremble.value = shake;
    this.rail.shake = shake;
    this.rail.clock = c;
    const { attention } = this;
    attention.point.copy(EYE.centre);
    const want = c > 0 ? 0.55 * smoothstep(0.5, 3, c) * (1 - smoothstep(0.915, 0.945, f.t)) : 0;
    attention.weight = f.dt > 0 ? damp(attention.weight, want, 2.4, f.dt) : want;
    if (want === 0 && attention.weight < 0.002) attention.weight = 0;
  }

  /** The globe on the desk is not drawn while no window or door leads to it. */
  private holdGlobe(ready: boolean): void {
    for (const o of this.scene.children) if (!this.mine.has(o)) {
      if (ready && o.userData.waiting) {
        o.userData.waiting = false;
        o.visible = true;
      } else if (!ready && o.visible && o.position.distanceTo(STAND) < 1) {
        o.visible = false;
        o.userData.waiting = true;
      }
    }
  }

  // ------------------------------------------------------------------ touch

  private over(t: Tap, at: THREE.Vector3, size: number): number {
    const eye = at.clone().applyMatrix4(t.camera.matrixWorldInverse);
    const depth = -eye.z;
    if (depth < 0.2 || depth > 9) return Infinity;
    const half = Math.tan((t.camera.fov * Math.PI) / 360);
    return Math.hypot(eye.x / depth / half - t.x * t.aspect, eye.y / depth / half - t.y) < Math.max(size / depth / half, 0.025) ? depth : Infinity;
  }
  private find(t: Tap): { kind: 'tree' | 'cat' | 'cup' | 'lamp' | 'pane' | 'person'; at: THREE.Vector3; crowd?: Crowd; who?: number } | null {
    const T = this.lastT;
    let best: ReturnType<HomeWorld['find']> = null, near = Infinity;
    const look = (kind: 'tree' | 'cat' | 'cup' | 'lamp', at: THREE.Vector3, size: number): void => {
      const d = this.over(t, at, size);
      if (d < near) [near, best] = [d, { kind, at }];
    };
    if (T > IN_DOORS && T < 0.5) {
      for (const [h, r] of [[0.45, 0.5], [1.1, 0.36], [1.7, 0.2]] as const) look('tree', new THREE.Vector3(TREE.x, TREE.y + h, TREE.z), r);
      look('cat', CAT, 0.24);
    }
    if (T > 0.26 && T < 0.6 && !best) for (const { who, at } of this.family.spots()) {
      const d = this.over(t, at, 0.24);
      if (d < near) [near, best] = [d, { kind: 'person', at, who }];
    }
    if (T > 0.42 && T < 0.58) look('cup', CUP, 0.12);
    if (T > 0.69) {
      look('lamp', DESK_LAMP, 0.13);
      look('cup', DESK_CUP, 0.08);
      if (!best) {
        // the window, as a plane
        const ray = new THREE.Vector3(t.x, t.y, 0.5).unproject(t.camera);
        const from = new THREE.Vector3().setFromMatrixPosition(t.camera.matrixWorld);
        ray.sub(from);
        const k = (-9.58 - from.x) / ray.x, at = from.clone().addScaledVector(ray, k);
        if (k > 0 && Math.abs(at.z - WINDOW.z) < WINDOW.w / 2 && Math.abs(at.y - WINDOW.y) < WINDOW.h / 2) best = { kind: 'pane', at };
      }
    }
    if (best) return best;
    for (const crowd of this.crowds) {
      const person = crowd.group.visible ? crowd.find(t) : null;
      if (person) return { kind: 'person', at: new THREE.Vector3(person.x, person.ground + 1.5, person.z), crowd };
    }
    return null;
  }
  tap(t: Tap): boolean {
    const hit = this.find(t);
    if (!hit) return false;
    if (hit.who !== undefined) {
      this.family.greet(hit.who);
      this.cue?.('person', hit.at, 1);
      return true;
    }
    if (hit.kind === 'person') return hit.crowd!.tap(t, this.cue) !== null;
    if (hit.kind === 'cat') this.petted = 0;
    else if (hit.kind === 'cup') this.stirred = 0;
    else if (hit.kind === 'tree') this.treeOn = 1 - this.treeOn;
    else if (hit.kind === 'lamp') this.deskOn = 1 - this.deskOn;
    else if (this.clock > BEATS.there) this.winked = 0;
    this.cue?.(({ tree: 'switch', lamp: 'switch', cat: 'pet', cup: 'cup', pane: 'pane' } as const)[hit.kind], hit.at, 1);
    return true;
  }
  touchable(t: Tap): boolean {
    return this.find(t) !== null;
  }

  dispose(): void {
    this.signs?.dispose();
    this.fireworks.dispose();
    for (const c of this.crowds) c.dispose();
    this.family.dispose();
    this.floor.picture.dispose();
    for (const { lamp } of this.bright) lamp.dispose();
    disposeTree(this.scene);
    this.scope.dispose();
  }
}
