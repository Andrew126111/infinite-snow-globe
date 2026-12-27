import * as THREE from 'three/webgpu';
import { lerp, Rail, smoothstep } from '../core/math';
import { type N, dot, float, max, mix, normalize, positionLocal, pow, smoothstep as sstep, uniform, vec2, vec3 } from '../core/tsl';
import { AssetScope, disposeTree } from '../materials/assets';
import { noise } from '../materials/noise';
import { Giant } from './giant';
import { redUmbrella } from './egypt/umbrella';
import type { EgyptSpace } from './egypt/space';
import { Fireworks } from './fireworks';
import { Billboards } from './newyork/billboards';
import { Confetti } from './newyork/confetti';
import { globeModel } from './newyork/model';
import { houses, redSteps } from './newyork/houses';
import { ballDrop, flow, newYear, NIGHT, secondsLeft, showTime } from './newyork/midnight';
import { paving } from './newyork/paving';
import { People } from './newyork/people';
import { frontAt, GLOBE, groundAt, TIMES, UMBRELLA, type Volume } from './newyork/plan';
import { skyline } from './newyork/skyline';
import { SquareSpace } from './newyork/space';
import { terrace } from './newyork/terrace';
import { SquareTouch } from './newyork/touch';
import { buildTower, TowerLights } from './newyork/tower';
import { furniture, STACKS } from './newyork/traffic';
import { AirParticles, blizzard, skyDome, steamVents } from './street/props';
import { breakLines, Signs } from './street/sign';
import { DISC } from './street/space';
import { Buried } from './street/stretches';
import { alarmLights } from './street/touch';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from './types';

/** When the street folds, as fractions of this world's track. */
const FOLD = { start: 0.33, full: 0.47, hold: 0.58, end: 0.69 };

/** Seconds this world lasts at walking speed; `main.ts` uses it for the track. */
export const CITY_SECONDS = 38;
/** The moment of the show that hangs in the sky: four seconds before its biggest shells. */
const FREEZE = 52.4;

/** the way your eyes point at the end: over the globe to the tower */
const SIGHT = Math.atan2(GLOBE.x, GLOBE.z - TIMES.front);
const beside = (away: number, up: number): [number, number, number] => [GLOBE.x + Math.sin(SIGHT) * away, GLOBE.y + up, GLOBE.z + Math.cos(SIGHT) * away];

/**
 * World 1: Times Square, New York, in the last minute of the year.
 *
 * The seconds pass only while you travel. At "1" they stop: snow and paper hang in the air, and the
 * square folds up over you, until its walls of screens are a tunnel of light. Midnight strikes when
 * it opens again. The way out is a bar on a roof, with the square behind the globe.
 *
 * What a photo of this shows: one slim tower at the end with the ball on its pole; screens stacked
 * on both sides from above the shops to high up; red glass steps full of people; pens of packed
 * crowd behind steel barriers with an empty wet lane between them; and everything, faces, asphalt,
 * steam and snow, lit by the screens alone.
 */
export class CityWorld implements World {
  readonly id = 'city' as const;
  readonly scene = new THREE.Scene();
  readonly dome = { centre: new THREE.Vector3(0, 20, 0), radius: 44 };
  readonly look = { exposure: 1.15, aperture: 0.2, saturation: 1.02, tint: [1, 1, 1] as const };
  readonly gate = { kind: 'globe' as const, stand: GLOBE, radius: 0.09, yaw: SIGHT };
  readonly probe = new THREE.Vector3(0, 8, 4);
  readonly gateProbe = GLOBE.clone().add(new THREE.Vector3(0, 0.12, 0));
  readonly rail = new Rail([
    // down the gap in the red steps
    { t: 0, pos: [0.5, 11, 28], look: [0, 9, -30], fov: 58 },
    { t: 0.07, pos: [0.1, 7.1, 13], look: [0, 12, -40], fov: 56 },
    { t: 0.14, pos: [-0.2, 3.5, -3], look: [0, 13, -52], fov: 58 },
    { t: 0.23, pos: [-0.9, 2.5, -24], look: [0, 15, -76], fov: 60 },
    { t: 0.33, pos: [-0.6, 2.8, -47], look: [0, 17, -98], fov: 62 },
    // the last second: the walls come over you, and the square ahead climbs into the sky
    { t: 0.41, pos: [0, 4.6, -63], look: [0, 17, -98], fov: 70 },
    { t: 0.49, pos: [0, 7, -80], look: [0, 27, -112], fov: 80, roll: 0.05 },
    { t: 0.57, pos: [0, 8, -97], look: [0, 30, -128], fov: 80, roll: -0.1 },
    { t: 0.64, pos: [0.4, 6, -110], look: [0, 26, -150], fov: 70, roll: -0.05 },
    // midnight, down among the people
    { t: 0.7, pos: [0.4, 3.9, -117], look: [0, 42, -212], fov: 68 },
    { t: 0.77, pos: [0.2, 4.4, -123], look: [-1, 42, -212], fov: 66 },
    // and up to the bar on the roof
    { t: 0.85, pos: [-9, 19, -130], look: [-13, 28, -190], fov: 60, roll: 0.03 },
    { t: 0.915, pos: [-24, 23.6, -140], look: [-20, 23, -176], fov: 52 },
    { t: 0.965, pos: beside(4.2, 1), look: [GLOBE.x + 1.4, GLOBE.y + 0.75, GLOBE.z - 4], fov: 44 },
    { t: 1, pos: beside(0.47, 0.2), look: [GLOBE.x, GLOBE.y + 0.115, GLOBE.z], fov: 36 },
  ]);

  private readonly scope = new AssetScope();
  private lights!: TowerLights;
  private billboards!: Billboards;
  private confetti!: Confetti;
  private fireworks!: Fireworks;
  private people!: People;
  /** world seconds the show has run since it was frozen */
  private after = 0;
  /** when the last extra shell went up, on the same clock */
  private extra = 0;
  private readonly flash = new THREE.Vector3();
  /** world seconds lost while time stood still */
  private lost = 0;
  private left = 60;
  countdown: number | null = null;
  /** seconds since midnight struck, -1 before */
  private since = -1;
  private readonly space = new SquareSpace();
  private volumes: readonly Volume[] = [];
  private signs: Signs | null = null;
  private far = new THREE.Group();
  private near = new THREE.Group();
  private room!: Awaited<ReturnType<typeof terrace>>;
  private air!: AirParticles;
  private model!: THREE.Group;
  private steamBoost!: N;
  private touch!: SquareTouch;
  cue?: SoundCue;
  giant!: Giant;

  async preload(ctx: WorldContext): Promise<void> {
    const { scene, scope, space } = this;
    scene.fogNode = space.fogNode();
    scene.environment = scope.own(nightAmbience(ctx.gpu.renderer)).texture;
    scene.environmentIntensity = 0.45;

    const town = await houses(space);
    this.volumes = town.list;
    const floor = await paving(scope, space);
    await ctx.breathe();
    const year = newYear(new Date());
    this.billboards = await Billboards.create(scope, space, year);
    await ctx.breathe();
    const things = await furniture(space);
    await ctx.breathe();
    scene.add(town.core, floor.core, this.billboards.core, things.core, await redSteps(space));
    this.model = await globeModel(space, town.wall, this.billboards);
    scene.add(this.model);
    this.far.add(town.far, floor.far, this.billboards.far, things.far, await buildTower(space));
    this.buried = new Buried(...this.far.children);

    await ctx.breathe();
    this.lights = new TowerLights(space, year);
    await ctx.breathe();
    this.far.add(this.lights.group, await skyline(space));
    await ctx.breathe();
    this.fireworks = new Fireworks('new-york', ctx.gpu.level, { origin: [0, 0, -470], scale: 1.5 });
    this.fireworks.onSound = (e) => this.cue?.(e.name, new THREE.Vector3(e.position.x, e.position.y, e.position.z), e.strength);
    this.far.add(this.fireworks.group);
    await ctx.breathe();
    this.people = await People.create(space, ctx.gpu.level, scene, () => ctx.breathe());
    await ctx.breathe();

    this.steamBoost = uniform(0);
    const vents = [...STACKS.map((s) => new THREE.Vector3(s.x, 2.45, s.z)), new THREE.Vector3(-3.6, 0.05, -78), new THREE.Vector3(3.4, 0.05, -21), new THREE.Vector3(12, 0.05, -138)];
    this.near.add(steamVents(space, [...vents, ...things.steam], this.steamBoost), alarmLights(space));
    const umbrella = redUmbrella(space as unknown as EgyptSpace, () => 0);
    umbrella.position.set(UMBRELLA.x, 0.02, UMBRELLA.z);
    this.near.add(umbrella);
    this.blizzard = blizzard(space, (p) => space.air(p).mul(0.6).add(space.fogColor.mul(2.2)));
    this.near.add(this.blizzard);
    this.touch = new SquareTouch(space, things.cars, vents, this.billboards.screens);
    this.touch.onScreen = () => this.billboards.next();
    await ctx.breathe();

    if (ctx.card?.world === this.id) {
      // you come from above: every line hangs lower than the one before, so none covers the next
      const words = ctx.card.message || ctx.card.name;
      this.signs = await Signs.create(space, words, 12, Math.min(2.6, 9 / Math.max(1, breakLines(words).length - 1)), 1.5);
      this.signs.onCrumble = (at) => this.cue?.('letters', at, 1);
      scene.add(this.signs.group);
    }

    // the plate the model city stands on, seen from outside
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(DISC, DISC - 1.5, 5, 96, 1, true), new THREE.MeshStandardNodeMaterial({ color: 0xcfd6de, roughness: 0.8 }));
    plate.position.y = -2.45;
    plate.name = 'plate';
    this.plate = plate;
    scene.add(plate);

    // what little the moon adds between so many screens. No shadows: the light here comes from all sides
    const { moon } = space;
    moon.intensity = 0.16;
    moon.position.set(55, 92, -62);
    scene.add(moon, moon.target);

    this.sky = skyDome((d) => this.skyColor(d), space.presence.mul(2).min(1));
    this.air = new AirParticles(ctx.gpu.quality.airParticles, space, false, (p) => space.air(p).mul(0.8).add(space.fogColor.mul(2.6)));
    this.confetti = new Confetti({ low: 2200, medium: 8000, high: 16000 }[ctx.gpu.level], space, (p) => space.air(p).mul(0.75).add(space.fogColor.mul(2.2)), 42);
    this.near.add(this.confetti.mesh);
    this.giant = new Giant(ctx.gpu.level === 'low' ? 22 : 36, [0.09, 0.075, 0.07], (d, c) => mix(space.fogColor.mul(1.4), c.mul(0.07), sstep(0.25, 0.85, d.y).mul(0.75)));
    scene.add(this.sky, this.giant.mesh, this.air.mesh, this.far, this.near);
    await ctx.breathe();

    this.room = await terrace(ctx, scope, space);
    this.far.add(this.room.group);
  }
  private blizzard!: THREE.Mesh;
  private plate!: THREE.Mesh;
  private sky!: THREE.Mesh;

  /** Low cloud lit from below by the city, with the moon behind it. */
  private skyColor(d: N): N {
    const up = max(d.y, 0);
    const glow = this.space.fogColor.mul(mix(float(1.0), float(0.34), pow(up, 0.55)));
    const q = vec2(d.x, d.z).div(up.add(0.32)).mul(0.13);
    const cloud = noise(q.add(this.space.time.mul(0.0006))).r.mul(0.65).add(noise(q.mul(2.7).add(this.space.time.mul(0.0011))).g.mul(0.35));
    const m = normalize(vec3(0.42, 0.62, -0.55));
    const near = max(dot(d, m), 0);
    const moon = sstep(0.99965, 0.9998, near).mul(2.2).add(pow(near, 260).mul(0.34)).add(pow(near, 18).mul(0.055));
    const veil = sstep(0.7, 0.4, cloud).mul(0.8).add(0.2);
    return glow.mul(cloud.mul(0.9).add(0.55)).add(vec3(0.62, 0.74, 1).mul(moon).mul(veil).mul(sstep(0.02, 0.2, d.y)));
  }

  heightAt(x: number, z: number): number {
    for (const v of this.volumes) {
      const d = Math.abs(x) - frontAt(z) - v.out;
      if (v.core && v.look !== 'shop' && Math.sign(x) === v.side && d > 0 && d < v.depth && z > v.z0 && z < v.z1) return v.y1 + 0.3;
    }
    return groundAt(x, z) + 0.05;
  }
  flakeLight(p: N): N {
    return vec3(1, 0.8, 0.6).mul(this.space.deskLight).mul(0.42).add(this.space.air(p).mul(0.7)).add(vec3(0.05, 0.06, 0.085));
  }

  enter(): void {
    this.left = 60;
  }
  exit(): void {}

  update(f: FrameInfo): void {
    const s = this.space;
    const p = f.presence;
    const t = p < 1 ? 0 : f.t;
    const pace = flow(t);
    const dt = f.simDt * pace;
    this.lost += f.simDt - dt;
    s.time.value = f.time - this.lost;
    s.presence.value = p;
    s.storm.value = f.storm;
    s.deskLight.value = 0.62 * (1 - smoothstep(0.15, 0.95, p));
    s.fogStart.value = p < 1 ? Math.max(0, f.pose.pos.distanceTo(this.dome.centre) - 40) : 0;
    this.far.visible = p > 0.02;
    this.near.visible = p >= 1;
    this.buried.update(p);
    // the little square of the globe goes under the snow while the real one rises round it
    this.model.visible = p < 0.7;
    this.model.position.y = -42 * smoothstep(0.12, 0.7, p);
    this.blizzard.visible = f.storm > 0.36 && f.t < 0.9;
    this.setCulling(s.curl.value < 1e-4);
    this.plate.visible = p < 0.9;
    // the roof is not on the route before midnight, and it cannot bend
    this.showRoom(p >= 1 && t > 0.7);
    this.sky.visible = p > 0.01;
    this.air.mesh.visible = p > 0.3;

    // the fold: it follows the camera, so you always stand on a flat piece of street
    const fold = p < 1 ? 0 : smoothstep(FOLD.start, FOLD.full, t) * (1 - smoothstep(FOLD.hold, FOLD.end, t));
    s.curl.value = Math.max(1e-5, fold / 78);
    s.fogDensity.value = lerp(0.0024, 0.0016, fold);
    // eyes adjust from the dark street to the lit room
    this.look.exposure = lerp(1.15, 1, smoothstep(0.88, 0.97, t));
    // midnight is a wide picture: people in front and the sky behind them, both fairly sharp
    this.look.aperture = lerp(0.2, 0.09, smoothstep(0.62, 0.69, t) * (1 - smoothstep(0.8, 0.87, t)));
    s.lean.value = fold;
    s.curlStart.value = f.pose.pos.z - lerp(40, 14, fold);

    this.touch.update(f.simDt, f.calm);
    this.midnight(f, t, dt);
    this.signs?.update(f.simDt, p >= 1 ? f.pose.pos : null);
    this.steamBoost.value = this.touch.steam;

    this.air.update(dt, f.pose.pos);
    this.room.lamp.intensity = 3.9 * (1 + 0.025 * Math.sin(f.time * 13.1) * Math.sin(f.time * 3.7));
  }

  /** Countdown, ball, paper and the light they throw on the street. */
  private midnight(f: FrameInfo, t: number, dt: number): void {
    const inside = f.presence >= 1;
    const left = secondsLeft(t);
    this.lights.update(left, ballDrop(t), f.calm);
    if (inside && left !== this.left && this.left - left === 1) {
      if (left === 0) this.cue?.('midnight', this.lights.ballAt, 1);
    }
    this.left = left;
    this.countdown = inside ? left : null;
    // they get louder with every number; at midnight the wave starts just ahead of you
    if (left === 0 && this.since < 0) this.people.cheerFrom(f.pose.pos.z - 14);
    const cheer = left === 0 ? 0.35 + 0.65 * Math.exp(-Math.max(this.since, 0) / 9) : inside && left <= 10 ? 0.1 + (10 - left) * 0.03 : 0;
    this.people.update(dt, this.space.time.value as number, f.pose.pos, f.presence, cheer, f.calm);
    if (t > 0.975) this.people.hide();
    this.space.litter.value = f.presence * (0.1 + 0.3 * smoothstep(0.1, 0.3, t) + 0.35 * smoothstep(0, 6, this.since));
    this.since = left === 0 ? (this.since < 0 ? 0 : this.since + dt) : -1;
    // the room's window is all you see at the end, so the street may go quiet by then
    const party = left === 0 ? 1 : 0;
    this.space.beacon.value.set(0.8, 0.72, 0.66).multiplyScalar(f.presence * (0.85 + 0.75 * party));
    this.billboards.update(left === 0, dt);
    // at midnight most pictures turn to gold, and so does their light
    this.space.screens.value.set(1 + 0.45 * party, 1 + 0.12 * party, 1 - 0.2 * party).multiplyScalar(0.55 + 0.45 * f.presence);
    this.giant.outside.value = 1 - smoothstep(0.04, 0.2, t);
    this.fireSky(f, t, dt, inside);
    this.space.flash.value.copy(this.flash);
    const early = 0.12 * smoothstep(0.12, 0.3, t);
    this.confetti.update(dt, inside && t < 0.965 ? Math.min(1, early + party * 0.78 * smoothstep(0, 1.2, this.since)) : 0, f.pose.pos);
    // look up at midnight, and do not rush past it
    // at the board, not the ball: then the sky above and the people below are both in the picture
    this.attention.point.set(0, 48, this.lights.ballAt.z);
    this.attention.weight = inside ? 0.5 * smoothstep(0.66, 0.7, t) * (1 - smoothstep(0.76, 0.81, t)) : 0;
  }
  /** Fireworks behind the tower, and how much of their light reaches the street. */
  private fireSky(f: FrameInfo, t: number, dt: number, inside: boolean): void {
    const fw = this.fireworks;
    this.after = t < NIGHT.stop ? 0 : this.after + dt;
    // the written show ends with its biggest shells and then lets the smoke clear; tonight nobody waits
    if (this.after > 5.5 && this.after < 12 && this.after > this.extra + 0.55) {
      this.extra = this.after;
      const i = Math.round(this.after * 7);
      fw.launchAt(new THREE.Vector3(Math.sin(i * 2.4) * 150, 215 + Math.sin(i * 5.1) * 70, -430), FREEZE + this.after);
    }
    if (this.after === 0) this.extra = 0;
    fw.fade.value = inside ? smoothstep(0.255, 0.275, t) : 0;
    fw.update(showTime(t, CITY_SECONDS, FREEZE, this.after), f.pose.pos, f.calm);
    this.flash.copy(fw.lightAmbient.value);
    const at = fw.lightAt.array as THREE.Vector4[];
    const colour = fw.lightColour.array as THREE.Vector4[];
    at.forEach((p, i) => {
      const c = colour[i]!;
      const d2 = (p.x - f.pose.pos.x) ** 2 + (p.y - f.pose.pos.y) ** 2 + (p.z - f.pose.pos.z) ** 2 + p.w;
      this.flash.add(new THREE.Vector3(c.x, c.y, c.z).divideScalar(Math.max(d2, 1)));
    });
    // stronger than the real thing: what the eye remembers is the street changing colour
    this.flash.multiplyScalar((fw.lightPower.value as number) * fw.fade.value * 2.6);
    // bends over like film, so a big shell lights the street without bleaching it
    this.flash.divideScalar(1 + 0.6 * Math.max(this.flash.x, this.flash.y, this.flash.z));
  }
  readonly attention = { point: new THREE.Vector3(), weight: 0 };

  tap(t: Tap): boolean {
    if (this.people.tap(t, this.cue) || this.touch.tap(t, this.cue)) return true;
    // after midnight the sky is yours: a tap sends up a shell. Before that it calls the giant hand.
    const at = this.since > 0 ? Fireworks.aim(t, 330) : null;
    if (!at) return false;
    this.fireworks.launchAt(at, FREEZE + this.after, { from: new THREE.Vector3(at.x * 0.8, 0, at.z) });
    return true;
  }
  touchable(t: Tap): boolean {
    return this.people.find(t) || this.touch.find(t) !== null;
  }

  private roomShown = true;
  /** Nothing is culled while the street folds, and the furniture behind the far window cannot be seen then. */
  private showRoom(on: boolean): void {
    if (on === this.roomShown) return;
    this.roomShown = on;
    // drawn once, and only now is there anything to throw a shadow
    if (on) this.room.lamp.shadow.needsUpdate = true;
    // meshes only: switching the lamp off would make every material in the room compile again
    this.room.group.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      if (on) o.layers.enable(0);
      else o.layers.disable(0);
    });
  }

  private culled = true;
  /** Bounding spheres are wrong while the street is folded, so culling pauses during the fold. */
  private setCulling(on: boolean): void {
    if (on === this.culled) return;
    this.culled = on;
    for (const c of [...this.far.children, this.people.throng.group]) c.traverse((o) => {
      // things that place themselves in the shader (ball, tram, halos) must never be culled
      o.userData.cull ??= o.frustumCulled;
      if (!(o as THREE.InstancedMesh).isInstancedMesh) o.frustumCulled = on && o.userData.cull;
    });
  }

  private buried!: Buried;

  dispose(): void {
    this.signs?.dispose();
    this.lights.dispose();
    this.fireworks.dispose();
    this.people.dispose();
    disposeTree(this.scene);
    this.space.dispose();
    this.scope.dispose();
  }
}

/** Light from a cloudy night sky over a lit city: dim blue-grey above, a breath of warmth from the street. */
export function nightAmbience(renderer: THREE.WebGPURenderer, sea = false): THREE.RenderTarget {
  const s = new THREE.Scene();
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  const d = normalize(positionLocal);
  m.colorNode = sea
    ? mix(vec3(0.004, 0.022, 0.03), vec3(0.05, 0.24, 0.27), sstep(-0.4, 1, d.y))
    : mix(vec3(0.085, 0.066, 0.05), vec3(0.075, 0.1, 0.165), sstep(-0.35, 0.35, d.y));
  s.add(new THREE.Mesh(new THREE.SphereGeometry(5, 32, 24), m));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(s, 0.04);
  pmrem.dispose();
  disposeTree(s);
  return rt;
}
