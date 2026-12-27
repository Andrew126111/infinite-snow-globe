import * as THREE from 'three/webgpu';
import { lerp, Rail, smoothstep } from '../core/math';
import { type N, dot, float, max, mix, normalize, positionLocal, pow, smoothstep as sstep, uniform, vec2, vec3 } from '../core/tsl';
import { AssetScope, disposeTree } from '../materials/assets';
import { noise } from '../materials/noise';
import { Giant } from './giant';
import { apartment, roomGlobe, windowInView } from './street/apartment';
import type { StreetPlan } from './street/buildings';
import { buildGround } from './street/ground';
import { buildHouses } from './street/houses';
import { Moonlight, patchFor } from './street/moonlight';
import { Buried } from './street/stretches';
import { AirParticles, blizzard, clutter, ironwork, lamps, skyDome, steamVents } from './street/props';
import { Signs } from './street/sign';
import { DISC, STREET, StreetSpace } from './street/space';
import { alarmLights, StreetTouch } from './street/touch';
import { Fireworks } from './fireworks';
import { barriers } from './newyork/barriers';
import { Billboards, planScreens } from './newyork/billboards';
import { bus } from './newyork/bus';
import { Confetti } from './newyork/confetti';
import { ballDrop, flow, newYear, NIGHT, secondsLeft, showTime } from './newyork/midnight';
import { parkingAllowed } from './newyork/kerbside';
import { People } from './newyork/people';
import { skyline } from './newyork/skyline';
import { TowerLights } from './newyork/tower';
import { STACKS, traffic } from './newyork/traffic';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from './types';

/** When the street folds, as fractions of this world's track. */
const FOLD = { start: 0.33, full: 0.47, hold: 0.58, end: 0.69 };

/** Seconds this world lasts at walking speed; `main.ts` uses it for the track. */
export const CITY_SECONDS = 38;
/** The moment of the show that hangs in the sky: four seconds before its biggest shells. */
const FREEZE = 52.4;

const globeAt = roomGlobe();

/**
 * World 1: New York, in the last minute of the year.
 *
 * The seconds pass only while you travel. At "1" they stop: snow and paper hang in the air, the
 * street folds up into the sky, and the tower with the countdown hangs down towards you. Midnight
 * strikes when the street lies flat again.
 *
 * What a photo of this would show: wheel tracks and grey slush with lamp light smeared in the wet
 * parts; snow on every ledge, thicker where wind drops it; a few warm windows in dark walls with
 * someone awake behind one; soft halos round the lamps; steam bending with the wind.
 */
export class CityWorld implements World {
  readonly id = 'city' as const;
  readonly scene = new THREE.Scene();
  readonly dome = { centre: new THREE.Vector3(0, 20, 0), radius: 44 };
  readonly look = { exposure: 1.5, aperture: 0.28, saturation: 1.02, tint: [1, 1, 1] as const };
  readonly gate = { kind: 'globe' as const, stand: globeAt, radius: 0.09, yaw: Math.PI / 2 };
  readonly probe = new THREE.Vector3(0, 7, 22);
  readonly gateProbe = globeAt.clone().add(new THREE.Vector3(0, 0.12, 0));
  readonly rail = new Rail([
    { t: 0, pos: [0.6, 5.4, 25], look: [0, 4.2, -2], fov: 56 },
    { t: 0.07, pos: [0.1, 2.1, 12], look: [0, 4.4, -16], fov: 52 },
    { t: 0.21, pos: [-1.3, 1.72, -15], look: [0, 6.2, -46], fov: 48 },
    { t: 0.33, pos: [-0.9, 2.3, -40], look: [0, 9.5, -76], fov: 50 },
    // the last second: tip the head back and follow the street over the top, to the tower hanging above
    { t: 0.41, pos: [-0.2, 5.4, -60], look: [0, 23, -92], fov: 62 },
    { t: 0.49, pos: [0, 9, -79], look: [0, 60, -104], fov: 76, roll: 0.05 },
    { t: 0.57, pos: [0, 11.5, -99], look: [0, 66, -124], fov: 78, roll: -0.12 },
    { t: 0.64, pos: [0.6, 7.6, -115], look: [0, 27, -152], fov: 66, roll: -0.07 },
    // midnight, down among the people
    { t: 0.7, pos: [0.4, 3.6, -122], look: [0, 24, -190], fov: 66 },
    { t: 0.77, pos: [0.5, 3.5, -130], look: [0, 24.5, -190], fov: 66 },
    { t: 0.84, pos: [2.6, 9.6, -147], look: [-7.5, 9.6, -167], fov: 50, roll: 0.03 },
    { t: 0.905, pos: [0.4, 9.0, -162.5], look: [-9, 8.8, -168], fov: 47 },
    { t: 0.962, pos: [-8.3, 8.95, -168], look: [-12.2, 8.35, -167.98], fov: 44 },
    { t: 1, pos: [globeAt.x + 0.47, globeAt.y + 0.2, globeAt.z + 0.03], look: [globeAt.x, globeAt.y + 0.115, globeAt.z], fov: 36 },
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
  /** seconds since midnight struck, -1 before */
  private since = -1;
  private readonly space = new StreetSpace();
  private plan!: StreetPlan;
  private signs: Signs | null = null;
  private far = new THREE.Group();
  private near = new THREE.Group();
  private room!: Awaited<ReturnType<typeof apartment>>;
  private air!: AirParticles;
  private steamBoost!: N;
  private signalPhase!: N;
  private tramZ = -210;
  private touch!: StreetTouch;
  cue?: SoundCue;
  giant!: Giant;
  readonly hums = [{ kind: 'tram' as const, point: new THREE.Vector3(), loud: 0 }];

  async preload(ctx: WorldContext): Promise<void> {
    const { scene, scope, space } = this;
    scene.fogNode = space.fogNode();
    scene.environment = scope.own(nightAmbience(ctx.gpu.renderer)).texture;
    scene.environmentIntensity = 0.85;

    this.plan = await buildHouses(ctx, scope, space, { seed: 2025, lit: 0.55 }, { core: scene, far: this.far, near: this.near });
    const ground = await buildGround(scope, space, false);
    for (const c of [...ground.children]) (c.name === 'core' ? scene : c.name === 'near' ? this.near : this.far).add(c);
    await ctx.breathe();
    const lampSets = await lamps(scope, space, false);
    const cars = await traffic(space);
    const things = await clutter(scope, space, false, (side, z) => parkingAllowed(side, z) && !cars.busy(side, z));
    await ctx.breathe();
    const iron = await ironwork(space, false);
    this.signalPhase = iron.phase;
    scene.add(lampSets.core, things.core, iron.core, cars.core);
    this.far.add(lampSets.far, things.far, iron.far, cars.far);
    this.buried = new Buried(...this.far.children);
    this.far.add(await bus(space));

    await ctx.breathe();
    this.lights = new TowerLights(space, newYear(new Date()));
    await ctx.breathe();
    this.billboards = await Billboards.create(scope, space, newYear(new Date()), planScreens(this.plan));
    this.far.add(this.lights.group, await skyline(space), this.billboards.group);
    await ctx.breathe();
    this.fireworks = new Fireworks('new-york', ctx.gpu.level, { origin: [0, 0, -430], scale: 1.4 });
    this.fireworks.onSound = (e) => this.cue?.(e.name, new THREE.Vector3(e.position.x, e.position.y, e.position.z), e.strength);
    this.far.add(this.fireworks.group);
    await ctx.breathe();
    this.people = await People.create(space, ctx.gpu.level, this.plan, scene, () => ctx.breathe());
    const fence = await barriers(scope, space);
    scene.add(fence.core);
    this.far.add(fence.far);
    await ctx.breathe();

    this.steamBoost = uniform(0);
    const vents = [new THREE.Vector3(-1.1, 0.02, -9), new THREE.Vector3(3.4, 0.02, 14), new THREE.Vector3(STACKS[0]!.x, 2.45, STACKS[0]!.z), new THREE.Vector3(STACKS[1]!.x, 2.45, STACKS[1]!.z), new THREE.Vector3(-2.2, 0.02, -126), new THREE.Vector3(4.4, 0.1, -152)];
    const hot = cars.steam;
    scene.add(steamVents(space, [...vents.slice(0, 2), ...hot.filter((p) => p.z > -STREET.core)], this.steamBoost));
    this.far.add(steamVents(space, [...vents.slice(2), ...hot.filter((p) => p.z <= -STREET.core)], this.steamBoost));
    this.near.add(alarmLights(space));
    this.blizzard = blizzard(space, (p) => space.air(p).mul(0.6).add(space.fogColor.mul(2.2)));
    this.near.add(this.blizzard);
    this.touch = new StreetTouch(space, this.plan, things.cars, vents);
    await ctx.breathe();

    if (ctx.card?.world === this.id) {
      this.signs = await Signs.create(space, ctx.card.message || ctx.card.name, 6.3);
      this.signs.onCrumble = (at) => this.cue?.('letters', at, 1);
      scene.add(this.signs.group);
    }

    // the plate the model city stands on, seen from outside
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(DISC, DISC - 1.5, 5, 96, 1, true), new THREE.MeshStandardNodeMaterial({ color: 0xcfd6de, roughness: 0.8 }));
    plate.position.y = -2.45;
    plate.name = 'plate';
    this.plate = plate;
    scene.add(plate);

    // moonlight through thin cloud
    const moon = space.moon;
    moon.castShadow = true;
    moon.shadow.mapSize.setScalar(ctx.gpu.quality.shadowMap);
    moon.shadow.camera.left = moon.shadow.camera.bottom = -52;
    moon.shadow.camera.right = moon.shadow.camera.top = 52;
    moon.shadow.camera.near = 10;
    moon.shadow.camera.far = 230;
    moon.shadow.bias = -0.0012;
    moon.shadow.normalBias = 0.06;
    moon.shadow.radius = 3;
    moon.intensity = 0.62;
    this.moonlight = new Moonlight(moon, new THREE.Vector3(55, 92, -62));
    scene.add(moon, moon.target);

    this.sky = skyDome((d) => this.skyColor(d), space.presence.mul(2).min(1));
    this.air = new AirParticles(ctx.gpu.quality.airParticles, space, false, (p) => space.air(p).mul(0.8).add(space.fogColor.mul(2.6)));
    this.confetti = new Confetti({ low: 2200, medium: 7000, high: 14000 }[ctx.gpu.level], space, (p) => space.air(p).mul(0.75).add(space.fogColor.mul(2.2)).add(space.beacon.mul(0.05)));
    this.near.add(this.confetti.mesh);
    this.giant = new Giant(ctx.gpu.level === 'low' ? 22 : 36, [0.09, 0.075, 0.07], (d, c) => mix(space.fogColor.mul(1.4), c.mul(0.5), sstep(0.05, 0.75, d.y).mul(0.75).add(0.1)));
    scene.add(this.sky, this.giant.mesh, this.air.mesh, this.far, this.near);
    await ctx.breathe();

    this.room = await apartment(ctx, scope, space.time, newYear(new Date()));
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) this.street.push(o);
    });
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
    for (const b of this.plan.buildings) {
      const a = Math.abs(x);
      if (Math.sign(x) === b.side && a > STREET.front && a < STREET.front + b.depth && z > b.z0 && z < b.z1) return b.height + 0.35;
    }
    return Math.abs(x) > STREET.road ? 0.25 : 0.12;
  }
  flakeLight(p: N): N {
    return vec3(1, 0.8, 0.6).mul(this.space.deskLight).mul(0.42).add(this.space.air(p).mul(0.7)).add(vec3(0.05, 0.06, 0.085));
  }

  enter(): void {
    this.tramZ = -134;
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
    const risen = this.buried.update(p);
    this.blizzard.visible = f.storm > 0.36 && f.t < 0.9;
    this.setCulling(s.curl.value < 1e-4);
    this.plate.visible = p < 0.9;
    // from above it is 170 metres away behind a wall, and a hundred separate things
    this.showRoom(p >= 1 && (t < 0.3 || t > 0.6));
    this.sky.visible = p > 0.01;
    this.air.mesh.visible = p > 0.3;

    // the fold: it follows the camera, so you always stand on a flat piece of street
    const fold = p < 1 ? 0 : smoothstep(FOLD.start, FOLD.full, t) * (1 - smoothstep(FOLD.hold, FOLD.end, t));
    s.curl.value = Math.max(1e-5, fold / 37);
    s.fogDensity.value = lerp(0.0074, 0.0052, fold);
    // eyes adjust from the dark street to the lit room
    this.look.exposure = p < 1 ? 1.5 : lerp(1.5, 1.2, smoothstep(0.88, 0.97, t));
    // midnight is a wide picture: people in front and the sky behind them, both fairly sharp
    this.look.aperture = lerp(0.28, 0.09, smoothstep(0.62, 0.69, t) * (1 - smoothstep(0.8, 0.87, t)));
    s.lean.value = 0.3 * fold;
    s.curlStart.value = f.pose.pos.z - lerp(26, 7, smoothstep(0, 1, fold));

    // the last bus comes towards you, passes on the right, then waits out of sight
    if (p >= 1) this.tramZ = Math.min(this.tramZ + dt * 8.5, STREET.zNear + 20);
    s.tram.value.z = this.tramZ;
    this.hums[0]!.point.set(s.tram.value.x, 1.2, this.tramZ);
    this.hums[0]!.loud = p >= 1 && this.tramZ < STREET.zNear ? pace : 0;
    s.tram.value.w = p >= 1 && this.tramZ < STREET.zNear ? 1 : 0;

    // traffic light: green, amber, red
    const cycle = s.time.value % 17;
    this.signalPhase.value = cycle < 7 ? 2 : cycle < 9 ? 1 : 0;
    this.touch.update(f.simDt, f.calm);
    this.midnight(f, t, dt);
    this.signs?.update(f.simDt, p >= 1 ? f.pose.pos : null);
    this.steamBoost.value = this.touch.steam;

    this.air.update(dt, f.pose.pos);
    const bus = p >= 1 && this.tramZ < STREET.zNear ? [this.tramZ] : [];
    this.moonlight.follow(patchFor(f.pose.pos.z, p >= 1), bus, `${this.far.visible} ${this.near.visible} ${risen} ${this.roomShown} ${fold > 0 ? f.time : ''}`);
    // a shadow that still has to be drawn needs the houses that throw it
    this.showStreet(p < 1 || windowInView(f.pose) || this.moonlight.due);
    this.room.lamp.intensity = 3.9 * (1 + 0.025 * Math.sin(f.time * 13.1) * Math.sin(f.time * 3.7));
  }

  /** Countdown, ball, paper and the light they throw on the street. */
  private midnight(f: FrameInfo, t: number, dt: number): void {
    const inside = f.presence >= 1;
    const left = secondsLeft(t);
    this.lights.update(left, ballDrop(t), f.calm);
    if (inside && left !== this.left && this.left - left === 1) {
      if (left === 0) this.cue?.('midnight', this.lights.ballAt, 1);
      else if (left <= 10) this.cue?.('count', this.lights.ballAt, 0.4 + (10 - left) * 0.06);
    }
    this.left = left;
    // they get louder with every number; at midnight the wave starts just ahead of you
    if (left === 0 && this.since < 0) this.people.cheerFrom(f.pose.pos.z - 14);
    const cheer = left === 0 ? 0.35 + 0.65 * Math.exp(-Math.max(this.since, 0) / 9) : inside && left <= 10 ? 0.1 + (10 - left) * 0.03 : 0;
    if (this.streetShown) this.people.update(dt, this.space.time.value as number, f.pose.pos, f.presence, cheer, f.calm);
    this.space.litter.value = f.presence * (0.1 + 0.3 * smoothstep(0.1, 0.3, t) + 0.35 * smoothstep(0, 6, this.since));
    this.since = left === 0 ? (this.since < 0 ? 0 : this.since + dt) : -1;
    // the room's window is all you see at the end, so the street may go quiet by then
    const party = left === 0 ? 1 : 0;
    this.space.beacon.value.set(1, 0.68, 0.4).multiplyScalar(f.presence * (0.85 + 0.75 * party));
    this.billboards.update(left === 0, dt);
    this.space.screens.value.set(0.3, 0.33, 0.4).multiplyScalar(f.presence * (1 + 0.35 * party));
    this.giant.outside.value = lerp(1, 0.35, smoothstep(0.04, 0.2, t));
    this.fireSky(f, t, dt, inside);
    this.space.flash.value.copy(this.flash);
    const early = 0.3 * smoothstep(0.12, 0.3, t);
    this.confetti.update(dt, inside && t < 0.965 ? Math.min(1, early + party * 0.78 * smoothstep(0, 1.2, this.since)) : 0, f.pose.pos);
    // look up at midnight, and do not rush past it
    // at the board, not the ball: then the sky above and the people below are both in the picture
    this.attention.point.set(0, 25, this.lights.ballAt.z);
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
    for (const c of this.far.children) c.traverse((o) => {
      // things that place themselves in the shader (ball, tram, halos) must never be culled
      o.userData.cull ??= o.frustumCulled;
      if (!(o as THREE.InstancedMesh).isInstancedMesh) o.frustumCulled = on && o.userData.cull;
    });
  }

  private moonlight!: Moonlight;
  private buried!: Buried;
  /** everything that is not the room */
  private readonly street: THREE.Object3D[] = [];
  private streetShown = true;
  /** At the desk your back is to the window: then nobody sees the street, and it need not be drawn. */
  private showStreet(on: boolean): void {
    if (on === this.streetShown) return;
    this.streetShown = on;
    for (const o of this.street) {
      if (on) o.layers.enable(0);
      else o.layers.disable(0);
    }
  }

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
