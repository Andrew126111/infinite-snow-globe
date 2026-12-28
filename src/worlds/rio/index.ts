import * as THREE from 'three/webgpu';
import { clamp, damp, Rail, smoothstep } from '../../core/math';
import { type N, Fn, cameraPosition, normalize, positionWorld, smoothstep as sstep, step, vec2, vec3, vec4, hash, floor } from '../../core/tsl';
import { STAND } from '../../globe/globe';
import { AssetScope, disposeTree } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { countAt } from '../../places';
import { nightAmbience } from '../city';
import type { Person } from '../crowd/cast';
import { Crowd, type CrowdOptions } from '../crowd/crowd';
import type { EgyptSpace } from '../egypt/space';
import { redUmbrella } from '../egypt/umbrella';
import { Fireworks } from '../fireworks';
import { Giant } from '../giant';
import { Signs } from '../street/sign';
import type { StreetSpace } from '../street/space';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from '../types';
import { Drift } from './air';
import { BEAT, bend, BERTH, DOME, EDGE, GLASS, groundAt, jumpAt, KEPT_FREE, KIOSK, PROMENADE, RISEN, risen, SETTLE, WATERLINE, WAVES } from './plan';
import { Sea } from './sea';
import { ground, openCoconut, Small, standing } from './shore';
import { PICTURE, RioSpace } from './space';
import { Throng } from './throng';
import { town } from './town';

/** Parts of the walk: the count, midnight, by when the wall must stand, and when the sea lies down again. */
export const COUNT = { from: 0.155, at: 0.24 } as const;
const STANDS = 0.5;
const REST = { from: 0.6, to: 0.72 } as const;
const EYE = 1.68;
const eye = (x: number, z: number): [number, number, number] => [x, groundAt(x, z) + EYE, z];
const sea = [40, 300] as const;
const bar = [KIOSK.x, KIOSK.z] as const;
/** the lane up the beach runs a little askew; so do the people along it */
const lane = -0.2;
/** Who stands where, and from when to when they are drawn. Nobody closer than two and a half metres to your eyes. */
export const PARTY: { o: Pick<CrowdOptions, 'seed' | 'count' | 'phones' | 'paths' | 'areas'>; from: number; to: number; jumps: boolean }[] = [
  // in the shallows, jumping the waves
  { from: 0.06, to: 0.62, jumps: true, o: { seed: 51, count: 120, phones: 0.06, areas: [{ centre: [2, 68.8], size: [42, 7], facing: sea }] } },
  { from: 0.08, to: 0.74, jumps: true, o: { seed: 56, count: 150, phones: 0.06, areas: [{ centre: [42, 69], size: [36, 8], facing: sea }, { centre: [61, 58.5], size: [15, 12], facing: sea, weight: 1.4 }] } },
  // on the wet sand between you and the town
  { from: 0.06, to: 0.6, jumps: true, o: { seed: 52, count: 125, phones: 0.16, areas: [{ centre: [-6, 54.2], size: [32, 5.4], facing: sea, weight: 2 }, { centre: [-6, 47], size: [36, 8], facing: sea, weight: 0.7 }] } },
  { from: 0.1, to: 0.69, jumps: true, o: { seed: 57, count: 135, phones: 0.16, areas: [{ centre: [24, 54.2], size: [28, 5.4], facing: sea, weight: 2 }, { centre: [27, 47], size: [30, 8], facing: sea, weight: 0.8 }] } },
  // who walks along the water, past you
  { from: 0.1, to: 0.66, jumps: false, o: { seed: 58, count: 44, phones: 0.05, paths: [
    { points: [[-42, 57.9], [33, 58], [39, 54.5], [43, 46]], width: 1.5, weight: 1 }, { points: [[-12, 65], [38, 65.2], [56, 66]], width: 0.75, weight: 1 },
  ] } },
  // up the beach, on both sides of the lane they leave you
  { from: 0.44, to: 0.9, jumps: true, o: { seed: 53, count: 150, phones: 0.18, areas: [{ centre: [48.6, 30], size: [7.4, 40], turn: lane, facing: sea, weight: 1.6 }, { centre: [39, 32], size: [11, 32], turn: lane, facing: sea, weight: 0.7 }] } },
  { from: 0.44, to: 1, jumps: true, o: { seed: 55, count: 130, phones: 0.18, areas: [{ centre: [63.2, 31.5], size: [7.4, 38], turn: lane, facing: sea, weight: 1.6 }, { centre: [73, 31], size: [11, 34], turn: lane, facing: sea, weight: 0.7 }] } },
  // the promenade: a circle of dancers, the queue at the counter, the stream along the kerb
  { from: 0.62, to: 1, jumps: false, o: { seed: 54, count: 140, phones: 0.14, areas: [
    { centre: [47.4, 2.2], size: [17, 12], facing: [48, 2], weight: 1.2 }, { centre: [61, -6.6], size: [22, 3.4], facing: [61, 10], weight: 1.3 }, { centre: [32, 1], size: [12, 12], facing: sea, weight: 0.6 },
  ] } },
  { from: 0.62, to: 1, jumps: false, o: { seed: 59, count: 135, phones: 0.14, paths: [{ points: [[-20, -11], [140, -11], [140, -14.4], [-20, -14.4]], width: 2.2, closed: true, weight: 0.8 }], areas: [
    { centre: [67, 9.6], size: [9, 3.6], facing: bar, weight: 2.4 }, { centre: [73.6, 3.4], size: [5, 11], facing: bar, weight: 2 }, { centre: [86, 1.5], size: [18, 12], facing: sea },
  ] } },
];
/** clothes of this night: white, broken white, linen, and now and then yellow for money, pink for love, red for passion */
const WHITES = [0xf4f3ef, 0xefede6, 0xf7f6f3, 0xe9e5da, 0xf2efe8, 0xece9e2, 0xf5f4f1, 0xe6e8ea, 0xf0ebdf, 0xf6f5f2, 0xe2ddd0, 0xf3f2ee, 0xe0ad2e, 0xd9738c, 0xb3262b, 0xf1f0ec];
const LEGS = [0xf0eee7, 0xe6e2d6, 0xefede8, 0xd9cfb8, 0xc9b894, 0x8fa3b8, 0xf4f2ee, 0xe9e6de, 0x3b4a5c];

/**
 * Copacabana on New Year's night.
 *
 * What a photo of this shows, and what is therefore here:
 *  1. Cold floodlight from tall masts on pale trampled sand, brighter than anything else before midnight.
 *  2. The sand is covered with people in white as far as the bay curves, down into the water.
 *  3. A row of barges and lit cruise ships lies off the beach; the bursts stand side by side above them.
 *  4. The curve of the bay drawn by lamps and a closed front of hotels, with dark round hills behind.
 *  5. Candles in hollows in the sand, white flowers and little boats at the edge of the water.
 */
export class RioWorld implements World {
  readonly id = 'rio' as const;
  readonly scene = new THREE.Scene();
  readonly dome = DOME;
  readonly look = { exposure: 1.3, aperture: 0.004, saturation: 1.0, tint: [1, 0.995, 0.98] as const };
  readonly rail = new Rail([
    { t: 0, pos: [-66, 62, 338], look: [20, 6, 20], fov: 55 },
    { t: 0.07, pos: [-50, 24, 186], look: [24, 8, 10], fov: 55 },
    { t: 0.125, pos: [-36, 6.4, 98], look: [36, 5, 30], fov: 56 },
    { t: 0.15, pos: [-31.5, 2.7, 75], look: [38, 5, 36], fov: 57 },
    { t: 0.175, pos: eye(-27, 64), look: [40, 5, 42], fov: 57 },
    { t: 0.205, pos: eye(-21.5, 61.8), look: [44, 5, 53], fov: 57 },
    { t: 0.24, pos: eye(-15, 61.5), look: [50, 5, 66], fov: 57 },
    { t: 0.5, pos: eye(22, 61.5), look: [90, 7, 70], fov: 58 },
    { t: 0.62, pos: eye(42, 60), look: [92, 4, 74], fov: 58 },
    { t: 0.68, pos: eye(50.5, 51), look: [84, 4, 36], fov: 57 },
    { t: 0.74, pos: eye(55, 36), look: [66, 6, -4], fov: 57 },
    { t: 0.82, pos: [59.5, 5.5, 11], look: [65, 3.7, -8], fov: 58 },
    { t: 0.87, pos: [62.4, 5.3, 0.5], look: [67, 4.5, 1], fov: 56 },
    { t: 0.93, pos: [65.6, PROMENADE + 1.6, 0.3], look: [67, PROMENADE + 1.3, 3], fov: 50 },
    { t: 1, pos: [KIOSK.x, KIOSK.high + GLASS * STAND + 0.055, BERTH.z - 0.46], look: [KIOSK.x, KIOSK.high + GLASS * STAND + 0.005, BERTH.z], fov: 38 },
  ]);
  readonly gate = { kind: 'globe' as const, stand: BERTH, radius: GLASS, yaw: Math.PI };
  readonly probe = new THREE.Vector3(0, 30, 120);
  readonly gateProbe = new THREE.Vector3(BERTH.x, BERTH.y + 0.35, BERTH.z - 0.45);
  readonly attention = { point: new THREE.Vector3(), weight: 0 };
  countdown: number | null = null;
  cue?: SoundCue;
  giant!: Giant;

  private readonly scope = new AssetScope();
  private space!: RioSpace;
  private fireworks!: Fireworks;
  /** only while you are inside at full size */
  private readonly near = new THREE.Group();
  private sky!: THREE.Mesh;
  private sea!: Sea;
  private fleet!: THREE.Mesh;
  private small!: Small;
  private throng!: Throng;
  private drift!: Drift;
  private plate!: THREE.Mesh;
  private signs: Signs | null = null;
  private readonly crowds: { crowd: Crowd; from: number; to: number; jumps: boolean; feet: Float32Array; middle: THREE.Vector3; size: number }[] = [];
  private behind: THREE.Object3D[] = [];
  private readonly ahead = new THREE.Vector3();
  private clock = -99;
  private rest = -1;
  private wave = 0;
  private bulbsAt = new THREE.Vector3();

  async preload(ctx: WorldContext): Promise<void> {
    const { scene, scope, near } = this;
    const { level, renderer, quality } = ctx.gpu;
    const low = level === 'low';
    this.fireworks = new Fireworks('rio', level, { origin: [230, 1, 440], scale: 1.3, seed: 31 });
    this.fireworks.brightness.value = 2.2;
    this.fireworks.onSound = (e) => this.cue?.(e.name, new THREE.Vector3(e.position.x, e.position.y, e.position.z), e.strength);
    this.fireworks.fade.value = 0;
    await ctx.breathe();
    const space = (this.space = new RioSpace(this.fireworks));
    scene.fogNode = space.fogNode();
    scene.environment = scope.own(nightAmbience(renderer)).texture;
    scene.environmentIntensity = 0.3;
    this.sky = nightSky(space);
    const place = await town(space, ctx.breathe);
    this.fleet = place.sea;
    await ctx.breathe();
    const floor = await ground(space, scope, ctx.breathe);
    await ctx.breathe();
    const things = await standing(space, ctx.breathe);
    await ctx.breathe();
    this.throng = await new Throng().build(space, low ? 1000 : 1550, low ? 2600 : level === 'medium' ? 5600 : 11000, ctx.breathe);
    await ctx.breathe();
    this.sea = new Sea(space, low);
    await ctx.breathe();
    this.small = await new Small(space).build(ctx.breathe);
    await ctx.breathe();
    this.drift = new Drift(space, low ? 420 : 1700, Math.round(quality.airParticles * 0.06));
    this.giant = new Giant(low ? 22 : 36, [0.12, 0.12, 0.11], (d, colour) => space.sky(d).add(colour.mul(0.05).mul(sstep(0.2, 0.7, d.y))));
    this.giant.mesh.scale.setScalar(1.6);
    this.plate = plate(space);
    await ctx.breathe();
    const nut = new THREE.Mesh(openCoconut(BERTH, GLASS).geometry(), space.painted({ small: true }));
    nut.name = 'open coconut';
    const umbrella = redUmbrella(space as unknown as EgyptSpace, () => 0);
    umbrella.position.set(48.5, groundAt(48.5, 59.8), 59.8);
    umbrella.rotation.y = 0.5;
    near.add(this.small.group, nut, this.sea.close, this.drift.group, umbrella);
    scene.add(this.sky, place.group, this.fleet, place.lamps, floor, ...things, this.throng.mesh, this.sea.group, this.plate, this.giant.mesh, this.fireworks.group, space.night, near);
    this.behind = [place.group, ...things.filter((o) => o.name === 'palms')];
    if (ctx.card?.world === this.id) this.hangWords(ctx.card.message || ctx.card.name);
    await ctx.breathe();
    await this.photograph(renderer, ctx.breathe, [place.group, place.lamps]);
    await this.gather(ctx);
  }

  /** The words of a made globe, on wires over the sand, facing you as you come out of the sea. */
  private hangWords(words: string): void {
    this.signs = new Signs({ sea: false, time: this.space.time } as unknown as StreetSpace, words, 9, 1.7);
    const g = this.signs.group;
    g.position.set(-2, groundAt(-2, 47), 47);
    g.rotation.y = -1.12;
    g.scale.setScalar(1.2);
    this.signs.onCrumble = (at) => this.cue?.('letters', at.clone().applyMatrix4(g.matrixWorld), 1);
    this.near.add(g);
  }

  /** One picture of the lit town, in which water and wet sand look up what they mirror. */
  private async photograph(renderer: THREE.WebGPURenderer, breathe: () => Promise<void>, town: THREE.Object3D[]): Promise<void> {
    const { space, scene } = this;
    const camera = new THREE.OrthographicCamera(-PICTURE.half, PICTURE.half, PICTURE.high, PICTURE.low, 1, 700);
    camera.position.set(0, 0, 60);
    camera.updateMatrixWorld(true);
    const shown = scene.children.map((o) => o.visible);
    space.presence.value = 1;
    space.showPicture(false);
    const before = renderer.getRenderTarget();
    for (const o of town.flatMap((o) => (o.children.length ? o.children : [o]))) {
      renderer.setRenderTarget(space.town);
      const done = renderer.compileAsync(o, camera, scene);
      renderer.setRenderTarget(before);
      await done;
      await breathe();
    }
    // one part after the other into the same picture, so that no single step is long
    const parts = town.flatMap((o) => (o.children.length ? o.children : [o]));
    for (const [i, part] of parts.entries()) {
      scene.children.forEach((o) => (o.visible = town.includes(o)));
      parts.forEach((o) => (o.visible = o === part));
      space.presence.value = 1;
      const clears = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(space.town);
      if (i === 0) renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(before);
      renderer.autoClear = clears;
      parts.forEach((o) => (o.visible = true));
      scene.children.forEach((o, k) => (o.visible = shown[k]!));
      await breathe();
    }
    space.showPicture(true);
    await breathe();
  }

  /** The people near the way, thick on both sides. Nobody within six metres of it. */
  private async gather(ctx: WorldContext): Promise<void> {
    const low = ctx.gpu.level === 'low';
    const common: Pick<CrowdOptions, 'outfit' | 'ground' | 'level' | 'lighting' | 'calm' | 'breathe' | 'sparklers' | 'hoods' | 'colours' | 'trousers' | 'barefoot'> = {
      outfit: 'warm', ground: groundAt, level: ctx.gpu.level, calm: ctx.reducedMotion, breathe: ctx.breathe, sparklers: 0.05, hoods: 0.02, colours: WHITES, trousers: LEGS, barefoot: 0.8,
      lighting: { lightsNode: this.space.lightsNode, light: ({ albedo }) => this.space.onPeople(albedo) },
    };
    for (const { o, from, to, jumps } of PARTY) {
      const crowd = await Crowd.create({ ...common, ...o, count: Math.round(o.count * (low ? 0.4 : 1)) });
      settle(crowd.people);
      // the ball around them, to know when none of them can be seen
      const middle = new THREE.Vector3(), xs = crowd.people.map((p) => p.x), zs = crowd.people.map((p) => p.z);
      middle.set((Math.min(...xs) + Math.max(...xs)) / 2, 2.5, (Math.min(...zs) + Math.max(...zs)) / 2);
      const size = o.paths ? 1e4 : 1.5 + Math.max(...crowd.people.map((p) => Math.hypot(p.x - middle.x, p.z - middle.z)));
      this.crowds.push({ crowd, from, to, jumps, feet: Float32Array.from(crowd.people, (p) => p.ground), middle, size });
      this.near.add(crowd.group);
      await ctx.breathe();
    }
  }

  heightAt(x: number, z: number): number {
    if (Math.hypot(x - DOME.centre.x, z - DOME.centre.z) > DOME.radius * 0.92) return -200;
    const q = z - bend(x);
    if (q > WATERLINE) return 0;
    return q < EDGE.houses ? PROMENADE + 34 : groundAt(x, z);
  }
  /** Petals in the globe: pale, lit by the floodlights and the desk. */
  flakeLight(p: N): N {
    return vec3(1, 0.82, 0.62).mul(this.space.deskLight).mul(0.3).add(vec3(0.12, 0.13, 0.15)).add(this.space.floods(p, vec3(0, 1, 0)).mul(0.5));
  }

  enter(): void {
    this.reset();
  }
  exit(): void {
    this.reset();
  }
  private reset(): void {
    this.clock = -99;
    this.rest = -1;
    this.wave = 0;
    this.countdown = null;
  }

  update(f: FrameInfo): void {
    const s = this.space;
    const p = f.presence;
    const inside = p >= 1;
    const photo = f.dt === 0 && inside && f.t === 0;
    const live = inside && !photo;
    s.eye.value.copy(photo ? this.probe : f.pose.pos);
    s.time.value = f.time;
    s.presence.value = p;
    s.storm.value = f.storm;
    s.calm.value = f.calm ? 1 : 0;
    s.deskLight.value = 0.35 * (1 - smoothstep(0.15, 0.95, p));
    s.fogStart.value = p < 1 ? Math.max(0, f.pose.pos.distanceTo(this.dome.centre) - 260) : 0;
    this.look.aperture = 0.004 + 0.1 * smoothstep(0.88, 0.99, f.t);

    const edge = this.midnight(f, live);
    const k = s.rise.value;
    this.sky.visible = p > 0.01;
    this.sky.position.copy(photo ? this.probe : f.pose.pos);
    this.sky.scale.setScalar(1440);
    this.plate.visible = p < 0.9;
    this.near.visible = inside;
    // at the counter you look out to sea, and the whole town is behind your back
    const back = inside && !photo && f.t > 0.9 && forward.set(0, 0, -1).applyQuaternion(f.pose.quat).z > 0.85;
    for (const o of this.behind) o.visible = !back;
    this.sea.offeringsNear(f.t < 0.7);
    this.throng.show(p < 0.5 ? 0.45 : 1);
    for (const o of this.throng.parts) o.mesh.visible = !inside || photo || this.inSight(f, o.middle, o.size);
    this.giant.outside.value = 0.6 * (1 - smoothstep(0.03, 0.13, f.t));
    this.giant.mesh.position.copy(photo ? this.probe : f.pose.pos);
    this.small.update(f.simDt, f.time, f.calm);
    this.sea.update(f.simDt, f.time, k, edge, inside);

    const fw = this.fireworks;
    fw.fade.value = live && this.clock > 0 ? smoothstep(0, 0.6, this.clock) : 0;
    fw.update(this.clock > 0 ? 3.4 + this.clock : 0, f.pose.pos, f.calm);
    // a crowd holds its breath, counts, jumps seven times, and cheers when the seventh wave stays
    const cheer = this.clock > 0 ? clamp(0.62 + 0.38 * smoothstep(13, 17, this.clock)) * (1 - 0.35 * smoothstep(40, 60, this.clock)) : 0.16 + 0.3 * smoothstep(COUNT.from, COUNT.at, f.t);
    this.throng.cheer.value = cheer;
    const soft = f.calm ? 0.5 : 1;
    this.throng.jump.value = jumpAt(this.clock, 0) * soft;
    this.throng.jumpLate.value = jumpAt(this.clock, 1) * soft;
    if (!inside) return;
    this.drift.rain.value = clamp((this.clock - 12) / 6);
    this.drift.update(f.simDt, f.pose.pos, f.storm);
    this.signs?.update(f.simDt, f.t > 0.02 ? new THREE.Vector3(0, 0, 40) : null);
    for (const c of this.crowds) {
      c.crowd.group.visible = !photo && f.t >= c.from && f.t <= c.to && this.inSight(f, c.middle, c.size);
      if (!c.crowd.group.visible) continue;
      if (c.jumps) c.crowd.people.forEach((q, i) => { q.ground = c.feet[i]! + jumpAt(this.clock, q.r[2]!) * soft * (0.55 + 0.6 * q.r[1]!); });
      c.crowd.calm = f.calm;
      c.crowd.cheerFrom.set(f.pose.pos.x + 10, 0, 90);
      c.crowd.cheer = cheer * 0.85;
      c.crowd.update(f.simDt, f.time, f.pose.pos);
    }
  }

  /** Runs the clock of the night. It never lags behind somebody who hurries. Returns how far up the water reaches. */
  private midnight(f: FrameInfo, live: boolean): number {
    const s = this.space;
    if (!live || f.t < COUNT.from) this.reset();
    if (live) this.countdown = this.clock > 0 ? 0 : countAt(COUNT, f.t);
    if (live && f.t >= COUNT.from) {
      const least = smoothstep(COUNT.at, STANDS, f.t) * RISEN;
      if (this.clock < 0 && f.t >= COUNT.at) {
        this.clock = Math.max(0.01, least);
        if (least < 1) this.cue?.('midnight');
      }
      if (this.clock > 0) this.clock = Math.max(this.clock + f.simDt, least);
      const now = this.clock > 0 ? Math.min(WAVES + 1, Math.floor(this.clock / BEAT) + 1) : 0;
      if (now > this.wave) {
        if (now <= WAVES && f.t < STANDS + 0.05) this.cue?.('wave', undefined, now / WAVES);
        else if (now > WAVES && f.t < REST.from) this.cue?.('stands');
        this.wave = now;
      }
      // it stands for as long as you stay under it, and lies down when you turn to the town
      if (this.rest < 0 && f.t >= REST.from && this.clock >= RISEN) {
        this.rest = 0;
        if (f.t < REST.to) this.cue?.('settles');
      }
      if (this.rest >= 0) this.rest = f.t < REST.from - 0.02 ? -1 : Math.max(this.rest + f.simDt, smoothstep(REST.from, REST.to + 0.04, f.t) * (SETTLE + 3));
    }
    const down = this.rest < 0 ? 0 : smoothstep(0, SETTLE, this.rest);
    const k = risen(this.clock) * (1 - down);
    s.clock.value = this.clock;
    s.rise.value = k;
    // the sea draws back before it rises. Later it first sinks back into its bed; only then a thin sheet of foam runs up
    const run = this.rest < 0 ? 0 : smoothstep(SETTLE * 0.72, SETTLE + 4.5, this.rest);
    const lap = Math.sin(f.time * 0.52) * 1.1 + Math.sin(f.time * 0.31 + 1) * 0.6;
    const edge = WATERLINE - 1 + lap + 15 * (1 - run) * (this.rest < 0 ? smoothstep(0, 0.1, k) : 1) - 17 * run * (1 - 0.35 * smoothstep(SETTLE + 7, SETTLE + 20, this.rest));
    s.edge.value = edge;
    s.foam.value = smoothstep(0.1, 0.8, run) * (1 - 0.6 * smoothstep(SETTLE + 10, SETTLE + 26, this.rest));

    // look where it happens: out to sea at the strokes, up along the wall, then round to the town
    const { attention } = this;
    const c = this.clock, a = smoothstep(4, 15, c), e = f.pose.pos;
    attention.point.set(e.x + 26 + 10 * a, 5 + 7 * a, e.z + 34 - 14 * a);
    const want = c > 0 && f.t < REST.to ? 0.8 * smoothstep(0, 2.2, c) * (1 - smoothstep(0.55, 0.66, f.t)) : 0;
    attention.weight = f.dt > 0 ? damp(attention.weight, want, 2.2, f.dt) : want;
    if (want === 0 && attention.weight < 0.002) attention.weight = 0;
    return edge;
  }

  /** Whether a ball may be in the picture. Generous: also right for very wide windows. */
  private inSight(f: FrameInfo, middle: THREE.Vector3, size: number): boolean {
    const to = this.ahead.copy(middle).sub(f.pose.pos), far = to.length();
    if (far < size) return true;
    const along = to.dot(forward.set(0, 0, -1).applyQuaternion(f.pose.quat)) / far;
    return Math.acos(clamp(along, -1, 1)) - Math.asin(size / far) < 1.08;
  }

  // ------------------------------------------------------------------ touch

  private over(t: Tap, at: THREE.Vector3, size: number): number {
    const v = at.clone().applyMatrix4(t.camera.matrixWorldInverse);
    const depth = -v.z;
    if (depth < 0.4 || depth > 70) return Infinity;
    const half = Math.tan((t.camera.fov * Math.PI) / 360);
    return Math.hypot(v.x / depth / half - t.x * t.aspect, v.y / depth / half - t.y) < Math.max(size / depth / half, 0.025) ? depth : Infinity;
  }
  private find(t: Tap): { kind: 'offering' | 'candle' | 'bulbs' | 'person'; index: number; at: THREE.Vector3; crowd?: Crowd } | null {
    let best: ReturnType<RioWorld['find']> = null;
    let near = Infinity;
    const look = (kind: 'offering' | 'candle' | 'bulbs', list: readonly THREE.Vector3[], size: number): void =>
      list.forEach((at, index) => {
        const d = this.over(t, at, size);
        if (d < near) [near, best] = [d, { kind, index, at }];
      });
    look('candle', this.small.hollows, 0.8);
    look('offering', this.sea.boats, 0.7);
    look('bulbs', this.small.bulbs, 0.16);
    if (best) return best;
    for (const { crowd } of this.crowds) {
      const q = crowd.group.visible ? crowd.find(t) : null;
      if (q) return { kind: 'person', index: q.index, at: new THREE.Vector3(q.x, q.ground + 1.5, q.z), crowd };
    }
    return null;
  }
  /** After midnight a tap on the sky sends up a shell of your own. */
  private aim(t: Tap): THREE.Vector3 | null {
    return this.clock > 0 ? Fireworks.aim(t, 380, 60) : null;
  }
  tap(t: Tap): boolean {
    const hit = this.find(t);
    if (!hit) {
      const at = this.aim(t);
      if (!at) return false;
      this.fireworks.launchAt(at, 3.4 + this.clock, { from: new THREE.Vector3(at.x, 1, Math.max(at.z, 170)) });
      return true;
    }
    if (hit.kind === 'person') return hit.crowd!.tap(t, this.cue) !== null;
    if (hit.kind === 'offering') this.sea.touch(hit.index);
    else if (hit.kind === 'candle') this.small.touchCandles(hit.index);
    else this.small.touchString();
    this.cue?.(hit.kind, this.bulbsAt.copy(hit.at), 1);
    return true;
  }
  touchable(t: Tap): boolean {
    return this.find(t) !== null || this.aim(t) !== null;
  }

  dispose(): void {
    this.signs?.dispose();
    for (const c of this.crowds) c.crowd.dispose();
    this.fireworks.dispose();
    this.sea.dispose();
    this.space.dispose();
    disposeTree(this.scene);
    this.scope.dispose();
  }
}

const forward = new THREE.Vector3();

/** Children between the grown-ups, and nobody in the candles, under a sunshade or behind a cart. */
export function settle(people: readonly Person[]): void {
  for (const p of people) {
    if (p.r[4]! < 0.11 && p.holds !== 'phone' && !p.lane) p.scale *= 0.58 + p.r[3]! * 0.2;
    if (p.lane) continue;
    for (const [x, z, r] of KEPT_FREE) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < r) [p.x, p.z] = d > 0.01 ? [x + ((p.x - x) / d) * r, z + ((p.z - z) / d) * r] : [x + r, z];
    }
    p.ground = groundAt(p.x, p.z);
  }
}

/** The underside of the piece of coast that fits in a globe. */
function plate(space: RioSpace): THREE.Mesh {
  const m = new THREE.MeshStandardNodeMaterial();
  space.finish(m, { albedo: vec3(0.1, 0.085, 0.065), rough: vec3(0.9).x });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(DOME.radius * 0.93, DOME.radius * 0.8, 26, 64, 1), m);
  mesh.position.set(DOME.centre.x, -20, DOME.centre.z);
  mesh.name = 'plate';
  return mesh;
}

/** A clear warm night with thin cloud from the sea; a few stars get through the glow. */
function nightSky(space: RioSpace): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  m.fog = false;
  m.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition));
    const flat = d.xz.div(d.y.max(0.05).add(0.2));
    const cloud = noise(flat.mul(0.11).add(vec2(space.time.mul(0.0009), 0))).r.mul(0.65).add(noise(flat.mul(0.37)).g.mul(0.35));
    const veil = sstep(0.46, 0.72, cloud).mul(sstep(0.02, 0.25, d.y));
    const cell = floor(d.mul(210));
    const star = step(0.9982, hash(cell.x.add(cell.y.mul(431)).add(cell.z.mul(1871)).add(900000))).mul(sstep(0.12, 0.5, d.y));
    const burst = vec3(space.fireworks.lightAmbient).mul(space.fireworks.fade).mul(0.6).min(0.08);
    return vec4(space.sky(d).add(vec3(0.02, 0.02, 0.026).add(burst).mul(veil)).add(vec3(0.3, 0.33, 0.38).mul(star).mul(veil.oneMinus())), 1);
  })();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), m);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.name = 'sky';
  return mesh;
}
