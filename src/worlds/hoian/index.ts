import * as THREE from 'three/webgpu';
import { clamp, damp, Pose, smoothstep } from '../../core/math';
import { type N, Fn, cameraPosition, exp, mix, normalize, positionWorld, smoothstep as sstep, vec3, vec4 } from '../../core/tsl';
import { AssetScope, disposeTree } from '../../materials/assets';
import { nightAmbience } from '../city';
import { Crowd, type CrowdOptions } from '../crowd/crowd';
import { Giant } from '../giant';
import { Signs } from '../street/sign';
import type { StreetSpace } from '../street/space';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from '../types';
import { Drift } from './air';
import { Boats } from './boats';
import { coveredBridge, footbridges } from './bridges';
import { ground, quays } from './ground';
import { behind, house } from './houses';
import { Candles, glows, hang, Lanterns } from './lanterns';
import { Shell, signs, things } from './life';
import { redUmbrella, strolls, Walkers, walks } from './people';
import { ALL_LIT, backRows, BENCH, clockAt, COUNT, countAt, DOME, FIRST_LAMP, GLASS, groundAt, HOUSES, MOUTH, onLand, QUAY, STILL, SWAP, TURN, TurningRail } from './plan';
import { Shape } from './shape';
import { type Era, type Glow, HoiAnSpace } from './space';
import { River } from './water';

/**
 * The old town of Hoi An on the evening of 31 December.
 *
 * What a night photo of it shows, and what is therefore here:
 *  1. The river is as bright as the street: every lamp stands in it again as a long shaking streak.
 *  2. Silk lanterns in every colour, brightest where you look through to the bulb; the walls get their light from them.
 *  3. Low houses of one or two floors, yellow lime wash with dark rain stains, open warm shops at the bottom.
 *  4. Narrow boats with one lamp or two rows of them, low people inside, a rower at the end.
 *  5. The sky is a dull warm grey, the roofs are nearly black, and the stones are wet.
 *
 * At midnight the river lies perfectly still and stops copying: the same quay, about 1800, with nobody on it.
 * Lamps are lit there one after the other and people come out of the doors. Then the picture turns over.
 */
export class HoiAnWorld implements World {
  readonly id = 'hoian' as const;
  readonly scene = new THREE.Scene();
  readonly dome = DOME;
  readonly look = { exposure: 1.55, aperture: 0.004, saturation: 1, tint: [1, 0.995, 0.985] as const };
  readonly rail = new TurningRail();
  readonly gate = { kind: 'globe' as const, stand: BENCH, radius: GLASS, yaw: 0 };
  readonly probe = new THREE.Vector3(-78, 16, 60);
  readonly gateProbe = new THREE.Vector3(BENCH.x, BENCH.y + 0.5, BENCH.z + 0.7);
  readonly attention = { point: new THREE.Vector3(), weight: 0 };
  readonly cardSpot = { angle: 70, away: 2.75 };
  countdown: number | null = null;
  cue?: SoundCue;
  giant!: Giant;

  private readonly scope = new AssetScope();
  private readonly space = new HoiAnSpace();
  private readonly mine = new Set<THREE.Object3D>();
  private readonly near = new THREE.Group();
  private readonly hand = new THREE.Group();
  private readonly crowds: { crowd: Crowd; from: number; to: number; wet: number; below: number; sphere: THREE.Sphere }[] = [];
  private readonly level = new Pose();
  /** things that are not drawn into the picture in the water */
  private dry: THREE.Object3D[] = [];
  private sky!: THREE.Mesh;
  private river!: River;
  private boats!: Boats;
  private lanterns!: Lanterns;
  private candles!: Candles;
  private old!: Walkers;
  private strollers!: Walkers;
  private shell!: Shell;
  private drift!: Drift;
  private signs: Signs | null = null;
  private readonly parts: THREE.Mesh[] = [];
  private inside = false;
  private whole = false;
  private readonly eye = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private clock = -99;

  async preload(ctx: WorldContext): Promise<void> {
    const { scene, scope, space, near } = this;
    const { level, renderer } = ctx.gpu;
    const { breathe } = ctx;
    const low = level === 'low';
    scene.fogNode = space.fogNode();
    scene.environment = scope.own(nightAmbience(renderer)).texture;
    scene.environmentIntensity = 0.3;
    this.river = new River(space, ctx.gpu);
    this.sky = sky(space);

    const { lanterns, strings } = hang();
    await breathe();
    await space.layLamps([...glows(lanterns), ...(await laneLamps(breathe))], breathe);
    const { parts } = this;
    const material = space.town();
    const finish = async (s: Shape, name: string): Promise<void> => {
      for (const g of await s.pieces(84, breathe)) {
        const mesh = new THREE.Mesh(g, material);
        mesh.name = name;
        parts.push(mesh);
      }
      await breathe();
    };
    let s = new Shape();
    for (const h of HOUSES) {
      house(s, h);
      await breathe();
    }
    await finish(s, 'houses');
    s = new Shape();
    await behind(s, breathe, low ? 0.6 : 1);
    await finish(s, 'roofs');
    s = new Shape();
    await quays(s, breathe);
    await breathe();
    coveredBridge(s);
    await breathe();
    footbridges(s);
    await breathe();
    redUmbrella(s, -105.2, MOUTH.y, 25.2, 0.35);
    await things(s, strings, breathe);
    await finish(s, 'quay');
    this.boats = await Boats.create(space, breathe);
    await breathe();
    this.old = await Walkers.create(space, walks(low ? 36 : 100), 2, 3.4, breathe);
    await breathe();
    this.strollers = await Walkers.create(space, strolls(low ? 16 : 42), 1, 4, breathe);
    await breathe();
    this.lanterns = new Lanterns(space, lanterns);
    await breathe();
    this.candles = new Candles(space, low ? 240 : 640);
    this.shell = new Shell(space);
    const words = signs(space);
    await breathe();
    const land = ground(space);
    this.drift = new Drift(space, low ? 150 : 320, low ? 60 : 140);
    this.giant = new Giant(low ? 22 : 36, [0.14, 0.075, 0.03], (d, colour) => mix(space.haze(d), colour.mul(0.06), sstep(0.3, 0.85, d.y).mul(0.8)));
    this.giant.mesh.scale.setScalar(1.3);
    this.hand.add(this.giant.mesh);
    await breathe();
    near.add(this.old.mesh, this.strollers.mesh, this.drift.group);
    scene.add(this.sky, ...parts, words, this.boats.group, this.lanterns.group, this.candles.mesh, this.shell.mesh, land, this.river.mesh, this.hand, space.cloud, near);
    if (ctx.card?.world === this.id) this.hangWords(ctx.card.message || ctx.card.name);
    this.dry = [land, this.river.mesh, this.hand, this.drift.group, this.shell.mesh];
    await this.fill(ctx);
    // the picture in the water has its own size and format, so its shaders are made ready here
    space.presence.value = 1;
    scene.updateMatrixWorld(true);
    const all: THREE.Object3D[] = [];
    scene.traverse((o) => void ((o as THREE.Mesh).isMesh && !this.dry.some((d) => under(o, d)) && all.push(o)));
    for (const o of all) {
      await this.river.compile(o, scene);
      await breathe();
    }
    for (const o of scene.children) this.mine.add(o);
  }

  /** The words of a made globe, on wires over the river where you come in. */
  private hangWords(words: string): void {
    this.signs = new Signs({ sea: false, time: this.space.time } as unknown as StreetSpace, words, 5.2, 1.5);
    const g = this.signs.group;
    g.position.set(-15, 0.2, 84);
    g.scale.setScalar(1.7);
    g.rotation.y = 1.18;
    this.signs.onCrumble = (at) => this.cue?.('letters', at.clone().applyMatrix4(g.matrixWorld), 1);
    this.near.add(g);
  }

  /** People along the houses, on the bridge and on both banks. */
  private async fill(ctx: WorldContext): Promise<void> {
    const common: Pick<CrowdOptions, 'outfit' | 'ground' | 'level' | 'lighting' | 'calm' | 'breathe' | 'sparklers' | 'hoods'> = {
      outfit: 'mild', ground: groundAt, level: ctx.gpu.level, calm: ctx.reducedMotion, breathe: ctx.breathe, sparklers: 0, hoods: 0.05,
      lighting: { lightsNode: this.space.lightsNode, light: ({ albedo }) => this.space.onPeople(albedo).mul(0.82) },
    };
    /** a strip in front of a row of houses, `out` metres from the walls */
    const strip = (a: readonly [number, number], b: readonly [number, number], out: number, deep: number, weight: number, facing: readonly [number, number]) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [dx, dz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      return { centre: [(a[0] + b[0]) / 2 + dz * out, (a[1] + b[1]) / 2 - dx * out] as const, size: [len, deep] as const, turn: Math.atan2(-dz, dx), facing, weight };
    };
    const river = [-104, 60] as const;
    // the quay: `along` metres from the bridge head on, `e` metres from the edge
    const q = (along: number, e: number): readonly [number, number] => [-41.2 - along * 0.887 + e * 0.462, 60.4 - along * 0.461 - e * 0.887];
    const row = (from: number, to: number, e0: number, e1: number, weight: number, facing: readonly [number, number]) => {
      const c = q((from + to) / 2, (e0 + e1) / 2);
      return { centre: c, size: [to - from, e1 - e0] as const, turn: Math.PI - 0.48, facing, weight };
    };
    const list: { o: Pick<CrowdOptions, 'seed' | 'count' | 'phones' | 'paths' | 'areas'>; from: number; to: number; wet: number; below: number }[] = [
      // the quay east of the bridge, thick up to the edge, as you see it from the river
      { from: 0.03, to: 0.3, wet: 2, below: 2, o: { seed: 71, count: 220, phones: 0.3, areas: [
        strip([22.5, 77], [-23, 57], 5.6, 7, 1.6, [-20, 110]), strip([60, 82.2], [23.6, 77.4], 5, 7, 0.7, [20, 110]),
      ] } },
      // from the bridge on: a stream of people both ways between you and the houses, others in front of the shops
      { from: 0.08, to: 0.43, wet: 2, below: 2, o: { seed: 74, count: 220, phones: 0.32,
        paths: [{ points: [q(-3, 7), q(27, 7), q(27, 8.4), q(-3, 8.4)], width: 0.8, closed: true, weight: 1 }],
        areas: [row(-4, 26, 9, 10.1, 3, river), { centre: [-59.6, 77], size: [3.8, 38], turn: 0.153, facing: river, weight: 1.5 }, row(-4, 8, 1.3, 2, 0.8, [-60, 90]), row(21, 27, 1.2, 2, 1, [-80, 70])] } },
      // and on to the canal
      { from: 0.08, to: 0.5, wet: 0.45, below: 0.76, o: { seed: 72, count: 220, phones: 0.34,
        paths: [{ points: [q(30, 7), q(60, 7), q(60, 8.4), q(30, 8.4)], width: 0.8, closed: true, weight: 1 }],
        areas: [row(27, 57, 9, 10.1, 2.6, river), row(30, 48, 1.2, 1.9, 1, [-90, 70]), row(56, 63, 1.2, 9, 1.8, river)] } },
      // round the canal and west of it
      { from: 0.09, to: SWAP, wet: 0.42, below: 0.945, o: { seed: 75, count: 220, phones: 0.34, areas: [
        strip([-124, 20.4], [-184, 3.4], 4.4, 6, 1.1, river), strip([-118.2, -8], [-120, 19.4], 3.8, 4.6, 1.5, [-104, 30]),
        strip([-91.4, 19], [-90.6, -8], 3.4, 4.6, 1.4, [-104, 30]), { centre: [-105, -12], size: [14, 2], facing: [-104, 30], weight: 1.6 }, { centre: [-119, 24.6], size: [9, 5], facing: river, weight: 2.2 },
      ] } },
      // An Hoi on the other side
      { from: 0.02, to: 0.3, wet: 2, below: 2, o: { seed: 73, count: 220, phones: 0.25, areas: [
        strip([-159, 75.4], [-92, 95.4], 5, 5.4, 1, [-104, 30]), strip([-88, 97], [-70, 104.4], 5, 5, 1, [-80, 40]), strip([-54, 104], [-12, 116.6], 5, 5.4, 1, [-40, 60]), strip([-11, 117], [58, 142.4], 5, 5, 0.5, [0, 70]),
      ] } },
    ];
    for (const { o, from, to, wet, below } of list) {
      const crowd = await Crowd.create({ ...common, ...o });
      const box = new THREE.Box3();
      for (const p of crowd.people) box.expandByPoint(new THREE.Vector3(p.x, 2, p.z));
      this.crowds.push({ crowd, from, to, wet, below, sphere: box.getBoundingSphere(new THREE.Sphere()) });
      this.near.add(crowd.group);
      await ctx.breathe();
    }
  }

  heightAt(x: number, z: number): number {
    if (Math.hypot(x - DOME.centre.x, z - DOME.centre.z) > DOME.radius * 0.92) return -200;
    for (const h of HOUSES) {
      const [dx, dz] = [x - h.x, z - h.z];
      const out = dx * Math.sin(h.turn) + dz * Math.cos(h.turn), side = dx * Math.cos(h.turn) - dz * Math.sin(h.turn);
      if (Math.abs(side) < h.wide / 2 && out < 0.8 && out > -h.deep) return QUAY + 5.6;
    }
    return onLand(x, z) ? QUAY : 0;
  }
  /** Petals in the globe: rose, lit from the lanterns below. */
  flakeLight(p: N): N {
    return vec3(1, 0.72, 0.5).mul(this.space.deskLight).mul(0.3).add(vec3(0.13, 0.06, 0.08)).add(vec3(0.5, 0.2, 0.14).mul(exp(p.y.mul(-0.09))).mul(0.5));
  }

  enter(): void {
    this.inside = true;
    this.clock = -99;
    this.countdown = null;
  }
  exit(): void {
    this.enter();
    this.inside = false;
    this.space.mirrored.value = 0;
  }

  update(f: FrameInfo): void {
    const s = this.space;
    const p = f.presence;
    const full = p >= 1;
    const photo = f.dt === 0 && full && f.t === 0;
    const { t } = f;
    this.rail.calm = f.calm;
    s.time.value = f.time;
    s.presence.value = p;
    s.storm.value = f.storm;
    s.calm.value = f.calm ? 1 : 0;
    s.deskLight.value = 0.3 * (1 - smoothstep(0.15, 0.95, p));
    s.fogStart.value = p < 1 ? Math.max(130, f.pose.pos.distanceTo(DOME.centre) - 260) : 130 * (1 - smoothstep(0.03, 0.12, t));
    this.look.aperture = 0.004 + 0.12 * smoothstep(0.94, 0.995, t);
    this.midnight(f, full && !photo);
    const c = this.clock;
    s.clock.value = c;
    // the wind drops at midnight; four seconds later there is not one wave left
    s.still.value = c > 0 ? Math.max(smoothstep(0.4, STILL, c), smoothstep(TURN.from - 0.01, TURN.from + 0.02, t)) * (1 - 0.75 * smoothstep(TURN.to, TURN.to + 0.08, t)) : 0;
    this.holdStill(f);

    const past = full && !photo && t >= SWAP;
    const turning = smoothstep(TURN.from - 0.01, TURN.from + 0.02, t) * (1 - smoothstep(TURN.to - 0.01, TURN.to + 0.02, t));
    this.drift.update(f.simDt, f.pose.pos, f.storm, 1 - turning);
    this.boats.update(f.simDt, s.still.value as number);
    this.candles.update(f.simDt, s.still.value as number);
    this.near.visible = full;
    this.whole = full && !photo;
    this.eye.copy(f.pose.pos);
    this.ahead.set(0, 0, -1).applyQuaternion(f.pose.quat);
    // while the town is a model its points are moved, so nothing may be left out by where it stands
    for (const o of this.parts) o.frustumCulled = full;
    this.hand.visible = !full || t < 0.2;
    this.giant.outside.value = 0.6 * (1 - smoothstep(0.04, 0.16, t));
    this.giant.mesh.position.copy(photo ? this.probe : f.pose.pos);
    this.shell.mesh.visible = p > 0.5;
    this.shell.open(photo ? 1 : smoothstep(0.895, 0.955, t));
    this.holdGlobe(photo || t > 0.88);
    if (full) {
      if (c > 0) this.old.update(f.simDt, c, f.pose.pos);
      if (t > 0.08 && t < 0.6) this.strollers.update(f.simDt, f.time, f.pose.pos);
      if (this.signs) {
        const g = this.signs.group;
        g.visible = t < 0.3;
        this.signs.update(f.simDt, t > 0.02 ? g.worldToLocal(f.pose.pos.clone()) : null);
      }
      for (const o of this.crowds) {
        if (photo || !((t >= o.from && t <= o.to) || (t >= o.wet && t <= o.below)) || !this.sees(o.sphere)) continue;
        o.crowd.calm = f.calm;
        o.crowd.cheerFrom.set(-60, 0, 60);
        // they count, they shout, and then they see the water and fall silent
        o.crowd.cheer = clamp(0.08 + 0.3 * smoothstep(-10, -1, c) + 0.6 * smoothstep(-0.2, 0.5, c) - 0.86 * smoothstep(3.2, 6.5, c) + 0.3 * smoothstep(0.74, 0.8, t));
        o.crowd.update(f.simDt, f.time, f.pose.pos);
      }
    }

    // ---- the picture in the water, then the town itself
    const dim = f.calm ? 1 - Math.exp(-(((t - SWAP) / 0.022) ** 2)) : 1;
    const veil = f.calm ? Math.exp(-(((t - SWAP) / 0.034) ** 2)) : 0;
    const seen = this.inside && !photo ? smoothstep(0.015, 0.06, t) * (1 - smoothstep(0.945, 0.965, t)) : 0;
    s.mirrored.value = seen;
    if (seen > 0) {
      const head = Math.atan2(0.4, 62); // the way you face when the picture turns
      (s.flip.value as THREE.Vector3).set(-Math.sin(head), -Math.cos(head), 1);
      const [gone, night] = [smoothstep(STILL, STILL + 1, c), smoothstep(STILL + 0.6, FIRST_LAMP - 0.3, c)];
      const then = !past && gone >= 1;
      this.show(then ? 'then' : 'now', (then ? 1 : 1 - gone * (past ? 0 : 1)) * dim, past ? veil : night, true, t);
      const shown = this.dry.map((o) => o.visible);
      this.dry.forEach((o) => (o.visible = false));
      this.sky.position.set(f.pose.pos.x, -f.pose.pos.y, f.pose.pos.z);
      const waves = t < 0.445;
      // on the quay only a strip of the river is left in the picture
      const quay = t > 0.215 && t < 0.42;
      this.river.sharp = quay ? 0.2 : waves ? 0.3 : 0.44;
      this.river.far = quay ? 70 : waves ? 150 : 1500;
      this.sky.scale.setScalar(this.river.far * 0.92);
      this.river.draw(this.scene, f.pose);
      this.dry.forEach((o, i) => (o.visible = shown[i]!));
    }
    this.show(past ? 'then' : 'now', dim, past ? 1 : veil, false, t);
    this.sky.visible = p > 0.01;
    this.sky.position.copy(photo ? this.probe : f.pose.pos);
    this.sky.scale.setScalar(photo ? 860 : 1380);
  }

  /** Is any of this in the picture, or in its mirror picture? A little generous at the sides. */
  private sees({ center, radius }: THREE.Sphere): boolean {
    const [x, z] = [center.x - this.eye.x, center.z - this.eye.z];
    const d = Math.hypot(x, z);
    // looking steeply up or down, everything around may be seen
    const flat = Math.hypot(this.ahead.x, this.ahead.z);
    if (d < radius || flat < 0.8) return true;
    return Math.acos(clamp((x * this.ahead.x + z * this.ahead.z) / d / flat, -1, 1)) < 0.86 + Math.asin(Math.min(1, radius / d));
  }

  /** Sets the town to one of its two times for the next drawing. */
  private show(which: Era, power: number, clear: number, inWater: boolean, t: number): void {
    this.space.era(which, power, clear, inWater);
    this.strollers.mesh.visible = which === 'now' && t > 0.09 && !inWater && t < 0.5;
    this.old.mesh.visible = which === 'then' && this.clock > FIRST_LAMP - 2;
    for (const o of this.parts) o.visible = o.geometry.userData.era === 0 || (o.geometry.userData.era === 2) === (which === 'then');
    if (inWater && t < 0.445) for (const o of this.parts) if (o.name === 'roofs') o.visible = false;
    this.boats.show(which, this.whole);
    this.lanterns.show(which === 'then', inWater, this.eye, this.whole);
    for (const o of this.crowds) o.crowd.group.visible = which === 'now' && t >= (inWater ? o.wet : o.from) && t <= (inWater ? o.below : o.to) && this.sees(o.sphere);
  }

  /** The clock of the evening. It ticks by itself from the count on and never lags behind somebody who hurries. */
  private midnight(f: FrameInfo, live: boolean): void {
    const before = this.clock;
    if (!live || f.t < COUNT - 0.05) this.clock = -99;
    else if (f.t >= COUNT || before > -90) {
      const least = clockAt(f.t);
      // the count itself lasts ten seconds; whoever runs still hears it in five
      this.clock = Math.max(before > -90 ? before + f.simDt : -10.5, least);
      if (this.clock > ALL_LIT + 400) this.clock = ALL_LIT + 400;
    }
    const n = this.clock > -90 ? countAt(this.clock) : null;
    if (n !== this.countdown) {
      if (n === 0 && before < 0 && f.dt > 0) this.cue?.('midnight');
      else if (n) this.cue?.('count', undefined, 0.8);
      this.countdown = n;
    }
    if (before < STILL - 1 && this.clock >= STILL - 1 && f.dt > 0 && f.t < TURN.to) this.cue?.('stillness');
    // look down into the water, where the first lamp is lit
    const { attention } = this;
    const c = this.clock;
    const canal = smoothstep(0.4, 0.45, f.t);
    attention.point.set(-86 - 15 * canal, -1.7, 64 - 42 * canal);
    const want = c > 0 && f.t < 0.55 ? 0.8 * smoothstep(1.4, 4, c) * (1 - smoothstep(13, 17, c)) * (1 - smoothstep(0.5, 0.55, f.t)) : 0;
    attention.weight = f.dt > 0 ? damp(attention.weight, want, 2, f.dt) : want;
    if (want === 0 && (attention.weight < 0.002 || f.t > TURN.from)) attention.weight = 0;
  }

  /** While the picture turns over, your own looking about fades, so that the way through the surface is exact. */
  private holdStill(f: FrameInfo): void {
    if (f.presence < 1 || f.calm) return;
    const k = smoothstep(TURN.from, TURN.from + 0.035, f.t) * (1 - smoothstep(TURN.to - 0.035, TURN.to, f.t));
    if (k <= 0) return;
    this.rail.sample(f.t, this.level);
    f.pose.quat.slerp(this.level.quat, k);
    f.pose.pos.lerp(this.level.pos, k);
  }

  /** The next globe stands under its lantern and need not be drawn before that is lifted. */
  private holdGlobe(ready: boolean): void {
    for (const o of this.scene.children) {
      if (this.mine.has(o)) continue;
      if (ready && o.userData.waiting) {
        o.userData.waiting = false;
        o.visible = true;
      } else if (!ready && o.visible && o.position.distanceTo(BENCH) < 1.5) {
        o.visible = false;
        o.userData.waiting = true;
      }
    }
  }

  // ------------------------------------------------------------------ touch

  private over(t: Tap, at: THREE.Vector3, size: number, most = 60): number {
    const eye = at.clone().applyMatrix4(t.camera.matrixWorldInverse);
    const depth = -eye.z;
    if (depth < 0.4 || depth > most) return Infinity;
    const half = Math.tan((t.camera.fov * Math.PI) / 360);
    return Math.hypot(eye.x / depth / half - t.x * t.aspect, eye.y / depth / half - t.y) < Math.max(size / depth / half, 0.022) ? depth : Infinity;
  }
  private find(t: Tap): { kind: 'lantern' | 'candle' | 'water' | 'person' | 'elder'; index: number; at: THREE.Vector3; crowd?: Crowd } | null {
    if (!this.near.visible) return null;
    const then = (this.space.past.value as number) > 0.5;
    let best: ReturnType<HoiAnWorld['find']> = null;
    let near = Infinity;
    const look = (kind: 'lantern' | 'candle' | 'elder', at: THREE.Vector3, index: number, size: number): void => {
      const d = this.over(t, at, size);
      if (d < near) [near, best] = [d, { kind, index, at }];
    };
    this.lanterns.spots.forEach((at, i) => {
      const { era, size } = this.lanterns.all[i]!;
      if (era === 0 || (era === 2) === then) look('lantern', at, i, 0.24 * size);
    });
    this.candles.homes.forEach((at, i) => look('candle', at, i, 0.5));
    if (then) this.old.heads.forEach((at, i) => look('elder', at, i, 0.45));
    if (best) return best;
    if (!then) for (const { crowd } of this.crowds) {
      const who = crowd.group.visible ? crowd.find(t) : null;
      if (who) return { kind: 'person', index: who.index, at: new THREE.Vector3(who.x, who.ground + 1.5, who.z), crowd };
    }
    // the river itself, where nothing stands in front of it
    const half = Math.tan((t.camera.fov * Math.PI) / 360);
    const ray = new THREE.Vector3(t.x * t.aspect * half, t.y * half, -1).transformDirection(t.camera.matrixWorld);
    const eye = new THREE.Vector3().setFromMatrixPosition(t.camera.matrixWorld);
    if (ray.y > -0.02) return null;
    const at = (y: number): THREE.Vector3 => eye.clone().addScaledVector(ray, (y - eye.y) / ray.y);
    const [edge, water] = [at(QUAY), at(0)];
    if (onLand(edge.x, edge.z) || onLand(water.x, water.z) || water.distanceTo(eye) > 45 || groundAt(edge.x, edge.z) > 1.2) return null;
    return { kind: 'water', index: 0, at: water };
  }
  tap(t: Tap): boolean {
    const hit = this.find(t);
    if (!hit) return false;
    const { x, z } = hit.at;
    if (hit.kind === 'person') return hit.crowd!.tap(t, this.cue) !== null;
    if (hit.kind === 'elder') this.old.greet(hit.index);
    else if (hit.kind === 'lantern') this.lanterns.touch(hit.index);
    else {
      this.river.touch(x, z, hit.kind === 'water' ? 1 : 0.7);
      this.candles.push(x, z);
    }
    this.cue?.(hit.kind === 'elder' ? 'person' : hit.kind === 'lantern' ? 'lantern' : 'ripple', hit.at, 1);
    return true;
  }
  touchable(t: Tap): boolean {
    return this.find(t) !== null;
  }

  dispose(): void {
    this.signs?.dispose();
    for (const o of this.crowds) o.crowd.dispose();
    this.river.dispose();
    this.space.dispose();
    disposeTree(this.scene);
    this.scope.dispose();
  }
}

/** Lamps nobody sees, in the lanes behind the first houses: only their light on the walls shows from above. */
async function laneLamps(breathe: () => Promise<void>): Promise<Glow[]> {
  return (await backRows(breathe)).map(([x, z, turn, , deep], i) => ({ x: x + Math.sin(turn) * (deep / 2 + 1.6), y: QUAY + 3, z: z + Math.cos(turn) * (deep / 2 + 1.6), color: [0xffb765, 0xffa24e, 0xffc98a][i % 3]!, power: 2.6, now: true, old: false }));
}
function under(o: THREE.Object3D, top: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === top) return true;
  return false;
}
function sky(space: HoiAnSpace): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  m.fog = false;
  m.colorNode = Fn(() => vec4(space.sky(normalize(positionWorld.sub(cameraPosition))), 1))();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), m);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.name = 'sky';
  return mesh;
}
