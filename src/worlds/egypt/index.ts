import * as THREE from 'three/webgpu';
import { clamp, damp, noise1, type Pose, type PoseKey, Rail, smoothstep } from '../../core/math';
import { type N, mix, smoothstep as sstep, vec3, vec4 } from '../../core/tsl';
import { AssetScope, disposeTree } from '../../materials/assets';
import { nightAmbience } from '../city';
import { Crowd } from '../crowd/crowd';
import { Giant } from '../giant';
import { Signs } from '../street/sign';
import type { StreetSpace } from '../street/space';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from '../types';
import { SandAir } from './air';
import { Camp } from './camp';
import { creepingSand, Desert } from './desert';
import { SandHorse, WARNING } from './horse';
import { BREAK, CAMP, DISC, DOME, KHAFRE, KHUFU_P, MENKAURE, MOON, placeAt, PYRAMIDS, RISE } from './plan';
import { buildPyramids } from './pyramids';
import { City } from './city';
import { Gathering } from './gathering';
import { Herd } from './herd';
import { Sky, SKY, SKY_NEAR } from './sky';
import { EgyptSpace } from './space';
import { redUmbrella } from './umbrella';

/** Part of the walk after which the sand begins to move. */
const STIRS = 0.2;

/** A camera path that trembles when something very heavy comes near. */
class ShakingRail extends Rail {
  shake = 0;
  clock = 0;
  constructor(keys: readonly PoseKey[]) {
    super(keys);
  }
  override sample(t: number, out: Pose): Pose {
    super.sample(t, out);
    if (this.shake > 0.001) {
      out.pos.y += noise1(this.clock * 17, 1) * 0.02 * this.shake;
      out.pos.x += noise1(this.clock * 14, 2) * 0.011 * this.shake;
    }
    return out;
  }
}

/**
 * The Giza plateau at New Year's midnight.
 *
 * What a photo of this shows, and what is therefore here:
 *  1. Khafre's smooth cap of old casing stones catches more moonlight than the ragged courses below it.
 *  2. Cairo is close: its orange haze, its lamps and blocks of flats begin right behind the plateau.
 *  3. Sand with wind ripples, broken by tyre tracks, camel prints, footprints and white chips of stone.
 *  4. The feet of the pyramids are not neat: fallen blocks and drifted sand lie against them.
 *  5. A fire lights a few metres, then the dark begins.
 */
export class EgyptWorld implements World {
  readonly id = 'egypt' as const;
  readonly scene = new THREE.Scene();
  readonly dome = DOME;
  readonly look = { exposure: 1.5, aperture: 0.004, saturation: 1.0, tint: [1, 0.99, 0.97] as const };
  readonly rail = new ShakingRail([
    { t: 0, pos: [235, 215, 250], look: [170, 0, -480], fov: 55 },
    { t: 0.07, pos: [62, 58, 66], look: [70, 10, -400], fov: 54 },
    { t: 0.14, pos: [6, 7.5, 24], look: [48, 22, -250], fov: 52 },
    { t: 0.2, pos: [-6, 2.1, 4], look: [44, 36, -250], fov: 52 },
    { t: 0.3, pos: [-7.2, 1.75, -2], look: [44, 40, -250], fov: 54 },
    { t: 0.62, pos: [-7, 1.72, -5.6], look: [30, 25, -180], fov: 54 },
    { t: 0.71, pos: [-3.2, 1.68, -8.8], look: [9, 2.5, -30], fov: 50 },
    { t: 0.81, pos: [2.4, 1.62, -10.6], look: [7.0, 1.1, -16.4], fov: 47 },
    { t: 0.91, pos: [5.9, 1.35, -13.4], look: [7.1, 0.76, -16.1], fov: 43 },
    { t: 1, pos: [7.13, 0.78, -15.3], look: [7.1, 0.66, -16.1], fov: 38 },
  ]);
  gate = { kind: 'globe' as const, stand: new THREE.Vector3(CAMP.table.x, CAMP.tableTop, CAMP.table.z), radius: CAMP.glass, yaw: 0 };
  readonly probe = new THREE.Vector3(0, 60, -20);
  readonly gateProbe = new THREE.Vector3(7.1, 0.95, -15.7);
  readonly attention = { point: new THREE.Vector3(), weight: 0 };
  cue?: SoundCue;
  giant!: Giant;

  private readonly scope = new AssetScope();
  private readonly space = new EgyptSpace();
  private readonly mine = new Set<THREE.Object3D>();
  /** only while you are inside at full size */
  private readonly near = new THREE.Group();
  private desert!: Desert;
  private camp!: Camp;
  private sky!: Sky;
  private town!: City;
  private herd!: Herd;
  private horse!: SandHorse;
  private air!: SandAir;
  private signs: Signs | null = null;
  private crowd: Crowd | null = null;
  private renderer!: THREE.WebGPURenderer;
  private readonly size = new THREE.Vector2();
  private readonly floodTarget = new THREE.Vector3();
  private warned = 0;

  async preload(ctx: WorldContext): Promise<void> {
    const { scene, scope, space, near } = this;
    const { quality, level } = ctx.gpu;
    const low = level === 'low';
    this.renderer = ctx.gpu.renderer;
    scene.fogNode = space.fogNode();
    scene.environment = scope.own(nightAmbience(ctx.gpu.renderer)).texture;
    scene.environmentIntensity = 0.3;

    this.desert = new Desert(space, low);
    await this.desert.build(scope, ctx.breathe, low);
    const ground = this.desert.surfaceAt;
    const pyramids = await buildPyramids(space, scope, ctx.breathe, low);
    await ctx.breathe();
    this.camp = new Camp(space, ground);
    await this.camp.build(scope, ctx.breathe);
    this.gate.stand.copy(this.camp.stand());
    this.sky = new Sky(space, low);
    this.town = new City(space, low);
    await ctx.breathe();
    const gathering = new Gathering(space, ground);
    await ctx.breathe();
    this.herd = new Herd(space, ground);
    await ctx.breathe();
    this.horse = new SandHorse(space);
    await ctx.breathe();
    await this.horse.build(scope, low ? 30000 : level === 'medium' ? 100000 : 220000, ctx.breathe);
    this.air = new SandAir(Math.round(quality.airParticles * 0.35), space);

    const moon = space.moon;
    moon.castShadow = true;
    moon.shadow.mapSize.setScalar(quality.shadowMap);
    const c = moon.shadow.camera;
    c.left = c.bottom = -36;
    c.right = c.top = 36;
    c.near = 10;
    c.far = 200;
    moon.shadow.bias = -0.0006;
    moon.shadow.normalBias = 0.03;
    moon.shadow.radius = 2.5;
    moon.target.position.set(3, 0, -16);
    moon.position.copy(moon.target.position).addScaledVector(MOON, 100);

    this.giant = new Giant(low ? 22 : 36, [0.1, 0.075, 0.05], (d, colour) => mix(vec3(0.008, 0.013, 0.03), colour.mul(0.05), sstep(0.05, 0.75, d.y).mul(0.75).add(0.1)));
    // the room outside may shimmer in the sky, but must not outshine the night over the desert
    const seen = this.giant.mesh.material as THREE.MeshBasicNodeMaterial;
    const all = seen.colorNode as N;
    seen.colorNode = vec4(all.rgb.mul(mix(space.glassy, 1, all.a)), all.a);
    this.giant.mesh.scale.setScalar(1.6);
    this.camp.group.add(gathering.group);
    near.add(this.herd.group, redUmbrella(space, ground), creepingSand(space), this.horse.group);
    scene.add(this.sky.group, this.desert.group, pyramids, this.town.group, this.camp.group, this.camp.hourglass, moon, moon.target, this.giant.mesh, this.air.mesh, near);

    if (ctx.card?.world === this.id) this.hangWords(ctx.card.message || ctx.card.name, ground);
    await ctx.breathe();
    await this.connectCrowd(ctx, ground);
    for (const o of scene.children) this.mine.add(o);
  }

  /** The words of a made globe, on wires between tall poles just north of the camp. */
  private hangWords(words: string, ground: (x: number, z: number) => number): void {
    this.signs = new Signs({ sea: false, time: this.space.time } as unknown as StreetSpace, words, 7.4, -0.35);
    const g = this.signs.group;
    g.position.set(-2, 0, -20);
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.07, 9.5, 8), new THREE.MeshStandardNodeMaterial({ color: 0x4a3524, roughness: 0.9 }), 12);
    for (let i = 0; i < 12; i++) {
      const x = i % 2 ? 8.6 : -8.6;
      const z = -3 - Math.floor(i / 2) * 7.4;
      poles.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, ground(x - 2, z - 20) + 4.5, z));
    }
    g.add(poles);
    this.signs.onCrumble = (at) => this.cue?.('letters', at.clone().add(g.position), 1);
    this.near.add(g);
  }

  /**
   * People: the only place where the shared crowd is joined to this world. They stand round the camp
   * looking at the pyramids, and walk along the old camel track. Nobody comes closer than six metres
   * to the camera path.
   */
  private async connectCrowd(ctx: WorldContext, ground: (x: number, z: number) => number): Promise<void> {
    this.crowd = await Crowd.create({
      seed: 2026,
      count: 300, // as many as the quality level allows
      outfit: 'mild',
      hoods: 0.6,
      // darker and lighter than sand, so nobody melts into it
      colours: [0x16203a, 0x1d2b4d, 0x4c1220, 0x5e1a1c, 0x123c3a, 0x1b1c22, 0xe4e2da, 0xd9dde0, 0xc4d0dc, 0x3a5578, 0x2a2440, 0x20402f],
      phones: 0.12,
      sparklers: 0.14,
      paths: [
        { points: [[-27, -16], [-10, -25.4], [6, -28.4], [21, -25.6], [31, -29], [25, -44], [1, -43], [-19, -46], [-33, -36]], width: 2.6, weight: 0.8, closed: true },
        { points: [[-100, -72], [-46, -62], [0, -63.5], [44, -62], [104, -72]], width: 3.2, weight: 0.6 },
      ],
      // thick around the fires and the music, thinner outwards
      areas: [
        { centre: [1.2, -21.6], size: [6, 2.2], round: true, facing: [-6, -22], weight: 1.1 },
        { centre: [-19, -18.6], size: [4.4, 6], round: true, facing: [-13.5, -17.5], weight: 1.2 },
        { centre: [-9.4, -31.2], size: [8, 4], round: true, facing: [30, -200], weight: 1.3 },
        { centre: [19, -31.2], size: [3.4, 4], round: true, facing: [14.5, -31], weight: 0.9 },
        { centre: [10.4, -39], size: [5, 5], round: true, facing: [30, -200], weight: 1.1 },
        { centre: [-15, -39.4], size: [9, 4], round: true, facing: [30, -200], weight: 1.1 },
        { centre: [25, -9], size: [7, 5], round: true, facing: [30, -200], weight: 0.8 },
        { centre: [35, -28.6], size: [6, 4], round: true, facing: [30, -200], weight: 0.7 },
        { centre: [-29, -21.5], size: [4, 5], round: true, facing: [-13, -18], weight: 0.6 },
        { centre: [4, -57], size: [22, 5], round: true, facing: [30, -200], weight: 0.7 },
        { centre: [-60, -54], size: [18, 7], round: true, facing: [30, -200], weight: 0.35 },
        { centre: [64, -52], size: [16, 7], round: true, facing: [30, -200], weight: 0.35 },
      ],
      ground,
      level: ctx.gpu.level,
      lighting: { lightsNode: this.space.lightsNode, light: ({ albedo }) => this.space.warmOn(albedo) },
      shadows: true,
      calm: ctx.reducedMotion,
      breathe: ctx.breathe,
    });
    this.near.add(this.crowd.group);
  }

  heightAt(x: number, z: number): number {
    for (const p of PYRAMIDS) {
      const d = Math.max(Math.abs(x - p.x), Math.abs(z - p.z));
      if (d < p.base / 2) return p.y + Math.min(p.height, p.peak * (1 - d / (p.base / 2))) + 1;
    }
    return Math.hypot(x - DOME.centre.x, z - DOME.centre.z) < DISC ? this.desert.surfaceAt(x, z) + 1 : -200;
  }
  flakeLight(p: N): N {
    return vec3(1, 0.8, 0.6).mul(this.space.deskLight).mul(0.35).add(vec3(0.13, 0.12, 0.115)).mul(p.y.mul(0.0006).add(1));
  }

  enter(): void {
    this.horse.reset();
    this.warned = 0;
  }
  exit(): void {
    this.horse.reset();
  }

  update(f: FrameInfo): void {
    const s = this.space;
    const p = f.presence;
    const inside = p >= 1;
    const photo = f.dt === 0 && inside && f.t === 0; // the surroundings are being photographed for the glass
    s.time.value = f.time;
    s.presence.value = p;
    s.storm.value = f.storm;
    s.deskLight.value = 0.5 * (1 - smoothstep(0.15, 0.95, p));
    s.fogStart.value = p < 1 ? Math.max(0, f.pose.pos.distanceTo(this.dome.centre) - 700) : 0;
    s.moon.intensity = 3.1;
    // a wide sharp view of the plateau; close to the hourglass the background may go soft
    this.look.aperture = 0.004 + 0.15 * smoothstep(0.84, 0.98, f.t);
    this.desert.plate.visible = p < 0.9;
    this.town.group.visible = p > 0.35;
    if (this.town.group.visible) this.town.update(f.time);
    if (inside) this.herd.update(f.time);
    s.calm.value = f.calm ? 1 : 0;
    s.reach.value = photo ? 700 : 1290;
    this.sky.group.visible = p > 0.01;
    this.air.mesh.visible = inside;
    this.near.visible = inside;
    this.camp.group.visible = p > 0.02;
    this.sky.follow(photo ? this.probe : f.pose.pos, photo ? SKY_NEAR : SKY);
    this.giant.mesh.position.copy(photo ? this.probe : f.pose.pos);

    const flood = s.flood.value as THREE.Vector3;
    flood.set(damp(flood.x, this.floodTarget.x, 0.7, f.simDt), damp(flood.y, this.floodTarget.y, 0.7, f.simDt), damp(flood.z, this.floodTarget.z, 0.7, f.simDt));
    this.camp.update(f.simDt, f.time, f.calm, f.storm);
    this.followGlobe();
    this.gallop(f, inside);
    this.air.update(f.simDt, f.pose.pos, f.storm, this.horse.raining);
    this.signs?.update(f.simDt, inside ? new THREE.Vector3(0, 0, this.horse.time > -RISE - WARNING ? -20 : 40) : null);
    if (inside && this.crowd) {
      const c = this.crowd;
      c.calm = f.calm;
      c.cheerFrom.copy(this.horse.centre);
      c.cheer = clamp(0.12 + this.horse.weight * 0.35 + this.horse.raining * 0.9);
      c.update(f.simDt, f.time, f.pose.pos);
    }
  }

  /** Runs the horse's clock. It starts when you reach the camp and hurries a little if you do. */
  private gallop(f: FrameInfo, inside: boolean): void {
    const { horse, attention, rail } = this;
    if (!inside || f.t < 0.12) {
      if (horse.time > -900) horse.reset();
      this.warned = 0;
      attention.weight = rail.shake = 0;
      this.space.dust.value = damp(this.space.dust.value as number, 0, 1, f.simDt);
      if (horse.group.visible) horse.group.visible = false;
      return;
    }
    let time = horse.time;
    if (time < -900 && f.t >= STIRS && f.t < 0.7) time = -RISE - WARNING;
    if (time > -900) time += f.simDt * (1 + 0.35 * smoothstep(0.5, 0.7, f.t));
    const half = Math.tan((f.pose.fov * Math.PI) / 360);
    this.renderer.getDrawingBufferSize(this.size);
    horse.update(time, this.desert, (2 * half) / Math.max(1, this.size.y), this.cue);

    // hooves far away, felt before anything can be seen: slow and soft first
    let tremble = horse.tremble(f.pose.pos);
    if (time > -RISE - WARNING && time < -0.5) {
      const beats = Math.floor((time + RISE + WARNING) * 2.1);
      const since = (time + RISE + WARNING) * 2.1 - beats;
      if (beats > this.warned) {
        this.warned = beats;
        const at = placeAt(-RISE);
        this.cue?.('hoof', new THREE.Vector3(at.x, at.y, at.z).multiplyScalar(0.55), 0.35 + beats * 0.05);
      }
      tremble = Math.max(tremble, Math.exp(-since * 5) * 0.12 * Math.min(1, beats));
    }
    rail.clock = f.time;
    rail.shake = f.calm ? 0 : tremble;
    const close = 1 - Math.min(1, horse.centre.distanceTo(f.pose.pos) / 150);
    const cloud = Math.max(horse.raining * 0.62, time > -RISE && time < BREAK + 2 ? 0.1 * close : 0);
    this.space.dust.value = damp(this.space.dust.value as number, cloud, 1.4, f.simDt);
    attention.point.copy(horse.centre);
    this.space.glassy.value = 0.14 * (1 - 0.85 * horse.weight); // the glass far above you must not compete with the horse
    // you never bend your neck further back than a person can
    const flat = Math.hypot(attention.point.x - f.pose.pos.x, attention.point.z - f.pose.pos.z);
    attention.point.y = Math.min(attention.point.y, f.pose.pos.y + Math.max(flat, 6) * 0.95);
    attention.weight = horse.weight * (1 - smoothstep(0.76, 0.86, f.t));
  }

  /** The wooden frame belongs to the hourglass, so when you pick up the globe the frame comes along. */
  private followGlobe(): void {
    const globe = this.scene.children.find((o) => !this.mine.has(o) && o instanceof THREE.Group);
    if (!globe || globe.position.distanceTo(this.gate.stand) > 1.5) return;
    this.camp.hourglass.position.copy(globe.position);
    this.camp.hourglass.quaternion.copy(globe.quaternion);
  }

  // ------------------------------------------------------------------ touch

  private over(t: Tap, at: THREE.Vector3, size: number): boolean {
    const eye = at.clone().applyMatrix4(t.camera.matrixWorldInverse);
    const depth = -eye.z;
    if (depth < 0.4) return false;
    const half = Math.tan((t.camera.fov * Math.PI) / 360);
    return Math.hypot(eye.x / depth / half - t.x * t.aspect, eye.y / depth / half - t.y) < Math.max(size / depth / half, 0.03);
  }
  /** What is under the pointer: something in the camp first, then people, then a pyramid. */
  private find(t: Tap): { kind: 'lantern' | 'fire' | 'person' | 'pyramid'; index: number; at: THREE.Vector3 } | null {
    const lantern = this.camp.lanterns.findIndex((at) => this.over(t, at, 0.24));
    if (lantern >= 0) return { kind: 'lantern', index: lantern, at: this.camp.lanterns[lantern]! };
    const fire = CAMP.fire.clone().setY(0.4);
    if (this.over(t, fire, 0.75)) return { kind: 'fire', index: 0, at: fire };
    const person = this.crowd?.find(t);
    if (person) return { kind: 'person', index: person.index, at: new THREE.Vector3(person.x, person.ground + 1.5, person.z) };
    const big = [MENKAURE, KHAFRE, KHUFU_P];
    const i = big.findIndex((q) => this.over(t, new THREE.Vector3(q.x, q.y + q.height * 0.36, q.z), q.base * 0.3));
    return i < 0 ? null : { kind: 'pyramid', index: 2 - i, at: new THREE.Vector3(big[i]!.x, 20, big[i]!.z) };
  }
  tap(t: Tap): boolean {
    const hit = this.find(t);
    if (!hit) return false;
    if (hit.kind === 'person') return this.crowd!.tap(t, this.cue) !== null;
    if (hit.kind === 'lantern') this.camp.touchLantern(hit.index);
    else if (hit.kind === 'fire') this.camp.stirFire();
    else {
      // the lamps of the evening show: tap again to switch them off
      const k = (['x', 'y', 'z'] as const)[hit.index]!;
      this.floodTarget[k] = this.floodTarget[k] > 0.5 ? 0 : 1;
      hit.at.sub(t.camera.position).setLength(24).add(t.camera.position); // a big switch, heard across the plateau
    }
    this.cue?.(hit.kind === 'pyramid' ? 'flood' : hit.kind === 'fire' ? 'embers' : 'lantern', hit.at, 1);
    return true;
  }
  touchable(t: Tap): boolean {
    return this.find(t) !== null;
  }

  dispose(): void {
    this.signs?.dispose();
    this.crowd?.dispose();
    this.horse.dispose();
    disposeTree(this.scene);
    this.scope.dispose();
  }
}
