import * as THREE from 'three/webgpu';
import { clamp, damp, Rail, smoothstep } from '../../core/math';
import { type N, Fn, cameraPosition, exp, max, mix, normalize, positionWorld, smoothstep as sstep, vec2, vec3, vec4 } from '../../core/tsl';
import { AssetScope, disposeTree } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { nightAmbience } from '../city';
import { Crowd, type CrowdOptions } from '../crowd/crowd';
import type { EgyptSpace } from '../egypt/space';
import { redUmbrella } from '../egypt/umbrella';
import { STAND } from '../../globe/globe';
import { Giant } from '../giant';
import { Signs } from '../street/sign';
import type { StreetSpace } from '../street/space';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from '../types';
import { Drift, mistBanks } from './air';
import { bridge } from './bridge';
import { visitorAt } from './climbers';
import { Houses } from './houses';
import { BERTH, DOME, groundAt, HOUSES, FLOOR, RISEN, risen, stairAt, TERRACE, TOP_STREET, WATER } from './plan';
import { River } from './river';
import { cars, ground, plate, quay, riverbed } from './shore';
import { signs } from './signs';
import { PICTURE, PLAN_VIEW, RiverSpace } from './space';
import { Street } from './street';
import { towers } from './towers';

/** Part of the walk after which midnight strikes, and by when the river must hang overhead. */
const MIDNIGHT = 0.235;
const OVERHEAD = 0.6;
/** Seconds the lantern boat takes to come down. */
const DESCENT = 13;
const GLASS = 0.13;
const EYE = 1.72;

/**
 * Hongyadong in Chongqing at New Year's midnight.
 *
 * What a photo of this shows, and what is therefore here:
 *  1. The roofs themselves are gold: lamps under every eave rake across rows of wet tiles.
 *  2. House stands on house, eleven storeys up a cliff, with a street at the bottom and another at the top.
 *  3. The red truss of the bridge runs straight into the picture at the height of the middle floors.
 *  4. Plain dark towers with few lit windows stand close behind and are far taller than all of it.
 *  5. The riverside road is packed: a queue of cars, and people shoulder to shoulder, filming.
 */
export class ChongqingWorld implements World {
  readonly id = 'chongqing' as const;
  readonly scene = new THREE.Scene();
  readonly dome = DOME;
  readonly look = { exposure: 1.35, aperture: 0.004, saturation: 0.98, tint: [1, 0.995, 0.985] as const };
  readonly rail = new Rail([
    { t: 0, pos: [16, 64, 318], look: [-34, 16, 0], fov: 55 },
    { t: 0.07, pos: [10, 30, 150], look: [-6, 22, -10], fov: 55 },
    { t: 0.13, pos: [-10, 9, 52], look: [2, 16, -10], fov: 56 },
    { t: 0.18, pos: [-17, 2.5, 22], look: [8, 11, 0], fov: 57 },
    { t: 0.25, pos: [-12, 1.86, 20.9], look: [40, 10, 12], fov: 57 },
    { t: 0.42, pos: [6, 1.86, 20.8], look: [60, 13, 14], fov: 57 },
    { t: 0.5, pos: [24, 1.8, 17.2], look: [37, 7, -4], fov: 56 },
    { t: 0.56, pos: [35.6, 1.76, 8], look: [36.9, 7, -10], fov: 56 },
    { t: 0.62, pos: [36.9, 0.14 + EYE, -1.2], look: [36.9, 9.5, -14], fov: 56 },
    { t: 0.72, pos: [36.9, stairAt(-13.1) + EYE, -13.1], look: [36.9, 20, -24], fov: 57 },
    { t: 0.8, pos: [37.1, TERRACE.y + EYE, -24.9], look: [44, 15.6, -17], fov: 56 },
    { t: 0.86, pos: [43, TERRACE.y + EYE, -18.4], look: [51, 17.5, 0], fov: 56 },
    { t: 0.92, pos: [50.6, TERRACE.y + 1.6, -9], look: [53, 15.2, 0], fov: 52 },
    { t: 0.97, pos: [53, BERTH.y + 0.42, -3.2], look: [53, BERTH.y + 0.2, -1], fov: 46 },
    { t: 1, pos: [53, BERTH.y + GLASS * STAND + 0.05, BERTH.z - 0.78], look: [53, BERTH.y + GLASS * STAND - 0.01, BERTH.z], fov: 38 },
  ]);
  readonly gate = { kind: 'globe' as const, stand: BERTH, radius: GLASS, yaw: Math.PI };
  readonly probe = new THREE.Vector3(6, 34, 90);
  readonly gateProbe = new THREE.Vector3(BERTH.x, BERTH.y + 0.5, BERTH.z - 0.5);
  readonly attention = { point: new THREE.Vector3(), weight: 0 };
  cue?: SoundCue;
  giant!: Giant;

  private readonly scope = new AssetScope();
  private readonly space = new RiverSpace();
  private readonly mine = new Set<THREE.Object3D>();
  /** only while you are inside at full size */
  private readonly near = new THREE.Group();
  private sky!: THREE.Mesh;
  private river!: River;
  private street!: Street;
  private bed!: THREE.Mesh;
  private plate!: THREE.Mesh;
  private mist!: THREE.Mesh;
  private drift!: Drift;
  /** what a globe on a table does not need */
  private queue!: THREE.Mesh;
  private trees!: THREE.Mesh & { count: number };
  private allTrees = 0;
  /** everything that lies behind you on the last step */
  private readonly behind: THREE.Object3D[] = [];
  private signs: Signs | null = null;
  private readonly crowds: { crowd: Crowd; from: number; to: number }[] = [];
  private clock = -99;
  private landed = 0;

  async preload(ctx: WorldContext): Promise<void> {
    const { scene, scope, space, near } = this;
    const { quality, level, renderer } = ctx.gpu;
    const low = level === 'low';
    scene.fogNode = space.fogNode();
    scene.environment = scope.own(nightAmbience(renderer)).texture;
    scene.environmentIntensity = 0.42;
    this.sky = cloudySky(space);
    const houses = new Houses(space);
    await houses.build(ctx.breathe, low);
    const city = towers(space);
    await ctx.breathe();
    const span = bridge(space);
    await ctx.breathe();
    const floor = await ground(space, scope, ctx.breathe);
    this.bed = await riverbed(space, ctx.breathe, low);
    this.plate = plate(space);
    const wall = await quay(space, ctx.breathe);
    await ctx.breathe();
    const queue = (this.queue = cars(space));
    this.trees = wall.getObjectByName('trees') as THREE.Mesh & { count: number };
    this.allTrees = this.trees.count;
    await ctx.breathe();
    this.river = new River(space, low);
    await ctx.breathe();
    this.street = new Street(space);
    await this.street.build(ctx.breathe);
    await ctx.breathe();
    const words = signs(space);
    await ctx.breathe();
    this.mist = mistBanks(space, low);
    this.drift = new Drift(space, low ? 260 : 620, Math.round(quality.airParticles * 0.06));
    this.giant = new Giant(low ? 22 : 36, [0.16, 0.09, 0.035], (d, colour) => mix(space.haze(d), colour.mul(0.06), sstep(0.3, 0.85, d.y).mul(0.8)));
    this.giant.mesh.scale.setScalar(1.6);

    await ctx.breathe();
    const umbrella = redUmbrella(space as unknown as EgyptSpace, () => 0);
    umbrella.position.set(17.6, groundAt(17.6, 23.3), 23.3);
    umbrella.rotation.y = 2.4;
    near.add(this.street.group, this.street.boat, this.river.close, this.drift.group, umbrella);
    scene.add(this.sky, houses.group, city, span, floor, this.bed, this.plate, wall, queue, words, this.river.group, this.mist, this.giant.mesh, space.cloud, near);
    this.behind.push(houses.group, words);
    if (ctx.card?.world === this.id) this.hangWords(ctx.card.message || ctx.card.name);
    await ctx.breathe();
    await this.photograph(renderer, ctx.breathe);
    await this.connectCrowds(ctx);
    for (const o of scene.children) this.mine.add(o);
  }

  /** The words of a made globe, on wires over the promenade, facing you as you arrive. */
  private hangWords(words: string): void {
    this.signs = new Signs({ sea: false, time: this.space.time } as unknown as StreetSpace, words, 7.6, -1.5);
    const g = this.signs.group;
    g.position.set(6, 0.14, 24);
    g.rotation.y = -Math.PI / 2;
    this.signs.onCrumble = (at) => this.cue?.('letters', at.clone().applyMatrix4(g.matrixWorld), 1);
    this.near.add(g);
  }

  /** Takes the three pictures that all water and wet stone are mirrored from. */
  private async photograph(renderer: THREE.WebGPURenderer, breathe: () => Promise<void>): Promise<void> {
    const { space, scene } = this;
    const { half, low, high } = PICTURE;
    const south = new THREE.OrthographicCamera(-half, half, high, low, 1, 900);
    south.position.set(0, 0, 58);
    const north = new THREE.OrthographicCamera(-half, half, high, low, 1, 900);
    north.position.set(0, 0, 560);
    north.rotation.y = Math.PI;
    const above = new THREE.OrthographicCamera(-PLAN_VIEW.half, PLAN_VIEW.half, PLAN_VIEW.deep, -PLAN_VIEW.deep, 1, 200);
    above.position.set(PLAN_VIEW.x, 120, PLAN_VIEW.z);
    above.rotation.x = -Math.PI / 2;
    const hidden = [this.river.group, this.mist, this.giant.mesh, this.sky, this.near, this.plate, this.bed];
    const shown = hidden.map((o) => o.visible);
    const before = renderer.getRenderTarget();
    const parts: THREE.Object3D[] = [];
    scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !hidden.some((h) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === h) return true; return false; })) parts.push(o); });
    space.presence.value = 1;
    space.fogStart.value = 0;
    space.showPictures(false);
    scene.updateMatrixWorld(true);
    for (const o of parts) {
      renderer.setRenderTarget(space.south);
      const done = renderer.compileAsync(o, south, scene);
      renderer.setRenderTarget(before);
      await done;
      await breathe();
    }
    for (const [camera, target] of [[south, space.south], [north, space.north], [above, space.above]] as const) {
      hidden.forEach((o) => (o.visible = false));
      space.presence.value = 1;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(before);
      hidden.forEach((o, i) => (o.visible = shown[i]!));
      await breathe();
    }
    space.showPictures(true);
  }

  /** People: thick along the promenade and the road, fewer on the terraces. Nobody within six metres of the way. */
  private async connectCrowds(ctx: WorldContext): Promise<void> {
    const common: Pick<CrowdOptions, 'outfit' | 'ground' | 'level' | 'lighting' | 'calm' | 'breathe' | 'sparklers' | 'hoods'> = {
      outfit: 'winter', ground: groundAt, level: ctx.gpu.level, calm: ctx.reducedMotion, breathe: ctx.breathe, sparklers: 0, hoods: 0.12,
      lighting: { lightsNode: this.space.lightsNode, light: ({ albedo }) => this.space.onPeople(albedo) },
    };
    const river = [70, 160] as const;
    const list: { o: Pick<CrowdOptions, 'seed' | 'count' | 'phones' | 'paths' | 'areas'>; from: number; to: number }[] = [
      { from: 0.1, to: 0.5, o: { seed: 31, count: 300, phones: 0.34,
        paths: [{ points: [[46, 13.2], [120, 13.2], [120, 17.6], [46, 17.6]], width: 1.5, closed: true, weight: 0.7 }],
        areas: [
          { centre: [45, 25], size: [28, 5.4], facing: river, weight: 1.6 }, { centre: [82, 25], size: [44, 5.4], facing: river, weight: 0.9 },
          { centre: [59, 4.6], size: [27, 1.5], facing: [40, 60], weight: 1 }, { centre: [100, 3], size: [40, 3.4], facing: [90, 60], weight: 0.6 }, { centre: [80, 15.4], size: [60, 1.6], facing: river, weight: 0.6 },
        ] } },
      { from: 0.045, to: 0.6, o: { seed: 32, count: 300, phones: 0.3,
        paths: [{ points: [[-96, 1.6], [9, 1.6], [9, 4.6], [-96, 4.6]], width: 1.5, closed: true, weight: 1 }],
        areas: [
          { centre: [-42, 24.4], size: [36, 6], facing: [-20, 160], weight: 1.3 }, { centre: [-80, 24], size: [36, 6], facing: [-40, 160], weight: 0.6 },
          { centre: [-2, 14.6], size: [40, 3.4], facing: [30, 120], weight: 3 }, { centre: [-44, 15.5], size: [34, 5], facing: [-20, 160], weight: 0.9 }, { centre: [-21, 27.7], size: [32, 1.3], facing: [10, 160], weight: 5 }, { centre: [3.7, 27.7], size: [11, 1.3], facing: [40, 160], weight: 9 }, { centre: [22, 27.7], size: [19, 1.3], facing: [70, 160], weight: 9 }, { centre: [37, 25.6], size: [8, 5], facing: [90, 130], weight: 1.3 },
        ] } },
      // the street in front of the stairs, seen when you turn towards them
      { from: 0.36, to: 0.7, o: { seed: 34, count: 300, phones: 0.3,
        paths: [{ points: [[72, 1.6], [130, 1.6], [130, 4.4], [72, 4.4]], width: 1.5, closed: true, weight: 0.6 }],
        areas: [
          { centre: [57, 4.6], size: [27, 1.5], facing: [50, 80], weight: 2.6 }, { centre: [15, 4.6], size: [17, 1.5], facing: [30, 80], weight: 1.3 }, { centre: [27.4, 3], size: [3.6, 4], facing: [30, 60], weight: 9 }, { centre: [45.2, 3], size: [3.4, 4], facing: [40, 60], weight: 10 },
          { centre: [56, 14.8], size: [24, 6], facing: [50, 90], weight: 4 }, { centre: [10, 13.4], size: [12, 2.4], facing: [30, 90], weight: 0.8 }, { centre: [90, 14.8], size: [34, 5], facing: [60, 90], weight: 1 },
        ] } },
      { from: 0.6, to: 0.968, o: { seed: 33, count: 260, phones: 0.36, paths: [{ points: [[-80, -45.6], [60, -46.6], [60, -49], [-80, -48]], width: 1.5, closed: true, weight: 0.35 }],
        areas: [
          { centre: [65.6, -9], size: [11, 13], facing: [40, 90], weight: 5 }, { centre: [62.5, -19], size: [16, 9], facing: [40, 90], weight: 4 }, { centre: [42, -5.2], size: [3.4, 5.4], facing: [30, 90], weight: 1.2 }, { centre: [59, -26.2], size: [22, 2.4], facing: [50, 0], weight: 1.4 },
          { centre: [-67, -3.4], size: [11, 3.4], facing: [-10, 90], weight: 3 }, { centre: [-20, -44.8], size: [130, 1.2], facing: [0, 90], weight: 1.2 },
        ] } },
    ];
    for (const { o, from, to } of list) {
      const crowd = await Crowd.create({ ...common, ...o });
      this.crowds.push({ crowd, from, to });
      this.near.add(crowd.group);
      await ctx.breathe();
    }
  }

  heightAt(x: number, z: number): number {
    if (Math.hypot(x - DOME.centre.x, z - DOME.centre.z) > DOME.radius * 0.92) return -200;
    if (z > 28) return WATER;
    let y = z > 0 ? 0 : z < -60 ? TOP_STREET : 0;
    for (const h of HOUSES) if (x > h.x0 && x < h.x1 && z < h.front && z > h.back) y = Math.max(y, (h.from + h.floors) * FLOOR);
    return y;
  }
  /** Mist beads in the globe: cool above, gold near the houses. */
  flakeLight(p: N): N {
    return vec3(1, 0.8, 0.6).mul(this.space.deskLight).mul(0.3).add(vec3(0.1, 0.115, 0.13)).add(this.space.gold.mul(exp(p.z.abs().mul(-0.02))).mul(0.28));
  }

  enter(): void {
    this.clock = -99;
    this.landed = 0;
  }
  exit(): void {
    this.clock = -99;
    this.landed = 0;
  }

  update(f: FrameInfo): void {
    const s = this.space;
    const p = f.presence;
    const inside = p >= 1;
    const photo = f.dt === 0 && inside && f.t === 0;
    s.time.value = f.time;
    s.presence.value = p;
    s.storm.value = f.storm;
    s.calm.value = f.calm ? 1 : 0;
    s.deskLight.value = 0.3 * (1 - smoothstep(0.15, 0.95, p));
    s.fogStart.value = p < 1 ? Math.max(0, f.pose.pos.distanceTo(this.dome.centre) - 260) : 0;
    this.look.aperture = 0.004 + 0.13 * smoothstep(0.88, 0.99, f.t);

    this.midnight(f, inside && !photo);
    this.sky.visible = p > 0.01;
    this.sky.position.copy(photo ? this.probe : f.pose.pos);
    this.sky.scale.setScalar(photo ? 860 : 1440);
    this.plate.visible = p < 0.9;
    this.bed.visible = this.clock > 0;
    this.near.visible = inside;
    this.mist.visible = p > 0.3;
    const leaving = inside && f.t > 0.968;
    for (const o of this.behind) o.visible = !leaving;
    this.queue.visible = p > 0.2 && !leaving;
    this.trees.count = p > 0.6 && !leaving ? this.allTrees : Math.round(this.allTrees / 3);
    this.giant.outside.value = 0.6 * (1 - smoothstep(0.03, 0.13, f.t));
    this.giant.mesh.position.copy(photo ? this.probe : f.pose.pos);
    this.river.update(f.simDt, this.clock, f.time);
    if (!inside) return;
    this.river.close.visible = this.clock > 0;
    this.street.group.visible = photo || f.t > 0.09;
    this.street.update(f.simDt, f.time, photo ? 1 : this.landed);
    this.street.climbers.update(f.simDt, f.time, visitorAt(f.pose.pos.z, smoothstep(0.73, 0.84, f.t) * 14), photo || f.t < 0.4);
    this.holdGlobe(photo || this.landed >= 1);
    this.drift.update(f.simDt, f.pose.pos, f.storm);
    this.signs?.update(f.simDt, f.t > 0.02 ? new THREE.Vector3(0, 0, this.clock > 0 ? -20 : 40) : null);
    for (const c of this.crowds) {
      c.crowd.group.visible = !photo && f.t >= c.from && f.t <= c.to;
      if (!c.crowd.group.visible) continue;
      c.crowd.calm = f.calm;
      c.crowd.cheerFrom.set(120, 0, 24);
      // a gasp when the water goes, then arms and phones in the air
      c.crowd.cheer = clamp(0.1 + 0.8 * smoothstep(1.5, 5, this.clock) * (1 - smoothstep(20, 34, this.clock)) + (this.clock > 0 ? 0.22 : 0));
      c.crowd.update(f.simDt, f.time, f.pose.pos);
    }
  }

  /** Runs the river's clock. It starts by itself at midnight and never lags behind somebody who hurries. */
  private midnight(f: FrameInfo, live: boolean): void {
    const s = this.space;
    if (!live || f.t < 0.12) this.clock = -99;
    else {
      const least = smoothstep(MIDNIGHT, OVERHEAD, f.t) * RISEN + smoothstep(OVERHEAD, 0.85, f.t) * (DESCENT + 2);
      if (this.clock < 0 && f.t >= MIDNIGHT) {
        this.clock = Math.max(0.01, least);
        if (least < 1) {
          this.cue?.('midnight');
          this.cue?.('river-rise');
        }
      }
      if (this.clock > 0) this.clock = Math.max(this.clock + f.simDt, least);
    }
    s.clock.value = this.clock;
    s.over.value = smoothstep(0.45, 1, risen(0.47, this.clock));
    this.landed = this.clock > 0 ? Math.max(clamp((this.clock - RISEN - 2) / DESCENT), smoothstep(0.68, 0.85, f.t)) : 0;
    // look where the water goes: up the river first, then overhead, then back to the way
    const { attention } = this;
    const c = this.clock;
    const a = smoothstep(2.5, 8, c), b = smoothstep(8, 15, c);
    const eye = f.pose.pos;
    attention.point.set(210 - 120 * a, 6 + 34 * a, 190 - 80 * a).lerp(new THREE.Vector3(eye.x + 6, eye.y + 44, eye.z - 44), b);
    const flat = Math.hypot(attention.point.x - f.pose.pos.x, attention.point.z - f.pose.pos.z);
    attention.point.y = Math.min(attention.point.y, f.pose.pos.y + Math.max(flat, 8) * 0.95);
    const want = c > 0 && f.t < 0.55 ? 0.86 * smoothstep(0, 2.5, c) * (1 - smoothstep(21, 27, c)) * (1 - smoothstep(0.44, 0.54, f.t)) : 0;
    attention.weight = f.dt > 0 ? damp(attention.weight, want, 2.2, f.dt) : want;
    if (want === 0 && attention.weight < 0.002) attention.weight = 0;
  }

  /** The real globe waits out of sight until its boat has landed. */
  private holdGlobe(ready: boolean): void {
    if (ready) {
      for (const o of this.scene.children) if (!this.mine.has(o) && o.userData.waiting) {
        o.userData.waiting = false;
        o.visible = true;
      }
      return;
    }
    for (const o of this.scene.children) if (!this.mine.has(o) && o.visible && o.position.distanceTo(BERTH) < 1.5) {
      o.visible = false;
      o.userData.waiting = true;
    }
  }

  // ------------------------------------------------------------------ touch

  private over(t: Tap, at: THREE.Vector3, size: number): number {
    const eye = at.clone().applyMatrix4(t.camera.matrixWorldInverse);
    const depth = -eye.z;
    if (depth < 0.4 || depth > 70) return Infinity;
    const half = Math.tan((t.camera.fov * Math.PI) / 360);
    return Math.hypot(eye.x / depth / half - t.x * t.aspect, eye.y / depth / half - t.y) < Math.max(size / depth / half, 0.025) ? depth : Infinity;
  }
  private find(t: Tap): { kind: 'lantern' | 'drop' | 'steam' | 'person'; index: number; at: THREE.Vector3; crowd?: Crowd } | null {
    let best: ReturnType<ChongqingWorld['find']> = null;
    let near = Infinity;
    const look = (kind: 'lantern' | 'drop' | 'steam', list: readonly THREE.Vector3[], size: number, lift = 0): void =>
      list.forEach((q, index) => {
        const at = lift ? q.clone().setY(q.y + lift) : q;
        const d = this.over(t, at, size);
        if (d < near) [near, best] = [d, { kind, index, at }];
      });
    look('lantern', this.street.lanterns, 0.36);
    look('steam', this.street.pots, 0.34, 0.25);
    if (this.space.over.value > 0.9) look('drop', this.river.beads, 0.1);
    if (best) return best;
    for (const { crowd } of this.crowds) {
      const person = crowd.group.visible ? crowd.find(t) : null;
      if (person) return { kind: 'person', index: person.index, at: new THREE.Vector3(person.x, person.ground + 1.5, person.z), crowd };
    }
    return null;
  }
  tap(t: Tap): boolean {
    const hit = this.find(t);
    if (!hit) return false;
    if (hit.kind === 'person') return hit.crowd!.tap(t, this.cue) !== null;
    if (hit.kind === 'lantern') this.street.touchLantern(hit.index);
    else if (hit.kind === 'steam') this.street.stir(hit.index);
    else this.river.touch(hit.index);
    this.cue?.(hit.kind, hit.at, 1);
    return true;
  }
  touchable(t: Tap): boolean {
    return this.find(t) !== null;
  }

  dispose(): void {
    this.signs?.dispose();
    for (const c of this.crowds) c.crowd.dispose();
    this.river.dispose();
    this.space.dispose();
    disposeTree(this.scene);
    this.scope.dispose();
  }
}

/** Low cloud over a big city: no star gets through, and the light of the streets sits in it. */
function cloudySky(space: RiverSpace): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  m.fog = false;
  m.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition));
    const flat = d.xz.div(max(d.y, 0.05).add(0.22));
    const cloud = noise(flat.mul(0.13).add(vec2(space.time.mul(0.0007), 0))).r.mul(0.65).add(noise(flat.mul(0.41).add(space.time.mul(0.001))).g.mul(0.35));
    const lit = sstep(0.42, 0.68, cloud).mul(sstep(0.02, 0.3, d.y));
    return vec4(space.haze(d).mul(cloud.mul(0.7).add(0.65)).add(vec3(0.021, 0.019, 0.02).mul(lit)), 1);
  })();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), m);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.name = 'sky';
  return mesh;
}
