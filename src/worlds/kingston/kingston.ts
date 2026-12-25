import * as THREE from 'three/webgpu';
import { clamp, lerp, Rail, smoothstep, type Pose } from '../../core/math';
import { type N, Fn, abs, atan, exp, float, max, mix, normalize, pow, smoothstep as sstep, uniform, vec2, vec3 } from '../../core/tsl';
import { AssetScope, disposeTree } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { nightAmbience } from '../city';
import { Crowd } from '../crowd/crowd';
import { Fireworks } from '../fireworks';
import { Giant } from '../giant';
import { skyDome, steamVents } from '../street/props';
import { Signs } from '../street/sign';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from '../types';
import { type Belfry, belfry } from './belfry';
import { FUSE, handAngles, MIDNIGHT, minutesAt, WorldClock } from './clock';
import { ClockFaces } from './clockface';
import { furniture, halos, lenses, trees } from './furniture';
import { buildGround } from './ground';
import { halls } from './halls';
import { Builder, type Key } from './masonry';
import { campusMaterials } from './materials';
import { DISC, DOME, GLOBE, groundAt, RAIL, STAND, TOWER } from './plan';
import { Breath, Flakes, Powder, squall } from './snow';
import { CampusSpace } from './space';
import { stauffer } from './stauffer';
import { life, Plough, smallLights } from './life';
import { CampusTouch } from './touch';
import { Umbrella } from './umbrella';

/** Which materials throw moon shadows. Thin or shiny things are not worth drawing twice. */
const SOLID = new Set<Key>(['pale', 'rock', 'tan', 'brick', 'concrete', 'slate', 'copper']);
/** Roofs inside the globe, for flakes to land on: x0, x1, z0, z1, height. */
const ROOFS = [[8, 20, -16, -2, 17.6], [10, 31, -34, -15, 12.6], [20, 46, -19, -11, 13.5], [0, 9, -48, -19, 10.2], [3, 24, -17, 5, 5.3]] as const;

/**
 * World 2: Queen's University in Kingston, Ontario, on New Year's Eve, a few minutes to midnight.
 *
 * You arrive over the corner of Union Street in front of Stauffer Library, walk south along University
 * Avenue, and reach the clock tower as it strikes. On the twelfth stroke time stops. Snow, breath and
 * fireworks hang in the air while you walk on between them; then everything falls again.
 *
 * What a photo of this would show: grey limestone with darker blocks, and snow caught on its rough
 * courses; a tower with small dark dials, a red rim and three narrow arches on each side; a pale modern
 * library with a bunch of steel rods on every chimney; an avenue of small paving stones, trodden and
 * gritted between shovelled banks and bare maples; gooseneck lamps with banners, and at the end of the
 * street the frozen lake with the red lights of the wind turbines on Wolfe Island.
 *
 * One number drives all of it: see WorldClock. Where things stand, and why: plan.ts and REFERENCE.md.
 */
export class KingstonWorld implements World {
  readonly id = 'kingston' as const;
  readonly scene = new THREE.Scene();
  readonly dome = { centre: new THREE.Vector3(0, DOME.y, 0), radius: DOME.r };
  readonly look = { exposure: 1.5, aperture: 0.05, saturation: 1.02, tint: [1, 1, 1] as const };
  readonly gate = { kind: 'globe' as const, stand: new THREE.Vector3(...GLOBE), radius: 0.09, yaw: Math.PI };
  readonly probe = new THREE.Vector3(-16, 6, 16);
  readonly gateProbe = new THREE.Vector3(GLOBE[0], GLOBE[1] + 0.12, GLOBE[2]);
  readonly rail = new Rail(RAIL);
  cue?: SoundCue;
  giant!: Giant;

  private readonly scope = new AssetScope();
  private fireworks!: Fireworks;
  private space!: CampusSpace;
  private clock!: WorldClock;
  private readonly core = new THREE.Group();
  private readonly far = new THREE.Group();
  private crowds: Crowd[] = [];
  private flakes!: Flakes;
  private breath!: Breath;
  private squall!: THREE.Mesh;
  private plough!: Plough;
  private twigs!: (eye: THREE.Vector3) => void;
  private faces!: ClockFaces;
  private room!: Belfry;
  private umbrella!: Umbrella;
  private touch!: CampusTouch;
  private signs: Signs | null = null;
  private signal!: { value: number };
  private sky!: THREE.Mesh;
  private plate!: THREE.Mesh;
  /** brightness of the lights on the island */
  private readonly beacon = uniform(0);
  /** real seconds, for the one thing that does not stop */
  private real = 0;
  private warm = false;

  async preload(ctx: WorldContext): Promise<void> {
    const { scene, scope } = this;
    const { level, quality } = ctx.gpu;
    // the show's own "away from you" is -z; here you walk towards -x
    this.fireworks = new Fireworks('kingston', level, { origin: [-178, 4, 3], yaw: Math.PI / 2, seed: 12 });
    this.fireworks.onSound = (e) => this.cue?.(e.name, new THREE.Vector3(e.position.x, e.position.y, e.position.z), e.strength);
    this.fireworks.lightPower.value *= 2.2; // snow and limestone take the colour of every burst
    this.clock = new WorldClock(this.fireworks.show.freezeAt);
    const space = (this.space = new CampusSpace(this.fireworks));
    scene.fogNode = space.fogNode();
    scene.environment = scope.own(nightAmbience(ctx.gpu.renderer)).texture;
    scene.environmentIntensity = 0.8;

    const b = new Builder();
    for (const build of [stauffer, halls, furniture, life]) {
      build(b);
      await ctx.breathe();
    }
    const wood = trees(space);
    await ctx.breathe();
    this.twigs = wood.update;
    const bulbs = smallLights(space, b, wood.crown);
    const materials = await campusMaterials(scope, space);
    const sets = { core: materials(false), far: materials(true) };
    for (const [name, part] of b.parts)
      for (const [key, mesher] of Object.entries(part) as [Key, NonNullable<(typeof part)[Key]>][]) {
        if (mesher.empty) continue;
        const inside = name === 'core';
        const mesh = new THREE.Mesh(mesher.build(), sets[inside ? 'core' : 'far'][key]);
        mesh.name = `${name} ${key}`;
        mesh.castShadow = SOLID.has(key) && name !== 'town' && name !== 'beyond';
        mesh.receiveShadow = true;
        (inside ? this.core : this.far).add(mesh);
        await ctx.breathe();
      }

    const ground = await buildGround(scope, space, ctx.breathe);
    space.setTrunks(wood.trunks);
    await ctx.breathe();
    const lens = lenses(space);
    this.signal = lens.phase;
    this.faces = new ClockFaces(space);
    this.umbrella = new Umbrella(space);
    this.plough = new Plough(space);
    const vents = [[-1, 12.6, -26], [27, 18.8, -25], [-66, 14.2, -24], [-98, 9.4, -25], [-192, 12.6, -30], [-236, 13.2, -28], [-30.5, 0.1, 9.5], [-128, 0.1, 15], [STAND.x + 0.3, 1.9, STAND.z - 0.9]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    this.core.add(ground.core, wood.core, lens.mesh, halos(space), bulbs);
    this.far.add(this.plough.group, steamVents(space, vents, uniform(0)));
    this.far.add(ground.far, wood.far, this.faces.group, this.umbrella.group);
    await ctx.breathe();

    const powder = new Powder(space);
    this.touch = new CampusTouch(space, powder, wood.bare, b.windows);
    this.far.add(powder.mesh);
    this.room = await belfry(scope, ctx.breathe);
    this.far.add(this.room.group);
    this.crowds = await this.people(ctx);
    this.breath = new Breath(space);
    this.core.add(...this.crowds.map((c) => c.group), this.breath.mesh);
    await ctx.breathe();

    if (ctx.card?.world === this.id) {
      // hung over the crossing, one line behind the other
      this.signs = new Signs(space, ctx.card.message || ctx.card.name, 8.2, 0.35);
      this.signs.group.position.set(-17, 0, 14);
      this.signs.onCrumble = (at) => this.cue?.('letters', this.signs!.group.localToWorld(at.clone()), 1);
      this.core.add(this.signs.group);
    }

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(DISC, DISC - 1.5, 5, 96, 1, true), new THREE.MeshStandardNodeMaterial({ color: 0xcfd6de, roughness: 0.8 }));
    plate.position.y = -2.5;
    this.plate = plate;

    const moon = space.moon;
    moon.castShadow = true;
    moon.shadow.mapSize.setScalar(quality.shadowMap);
    const cam = moon.shadow.camera;
    cam.left = cam.bottom = -58;
    cam.right = cam.top = 58;
    cam.near = 10;
    cam.far = 260;
    moon.shadow.bias = -0.0012;
    moon.shadow.normalBias = 0.07;
    moon.shadow.radius = 3;

    this.sky = skyDome((d) => Fn(() => this.skyColour(d))(), space.presence.mul(2).min(1));
    this.flakes = new Flakes(quality.airParticles, space);
    this.squall = squall(space);
    this.giant = new Giant(level === 'low' ? 22 : 36, [0.09, 0.075, 0.07], (d, c) => mix(space.fogColor.mul(1.4), c.mul(0.5), sstep(0.05, 0.75, d.y).mul(0.75).add(0.1)));
    scene.add(this.sky, this.giant.mesh, plate, moon, moon.target, this.core, this.far, this.fireworks.group, this.flakes.mesh, this.squall);
  }

  /**
   * Two crowds that are never in the picture together at full size: students in front of the library,
   * and everyone else streaming along the avenue to the square of snow under the clock.
   */
  private async people(ctx: WorldContext): Promise<Crowd[]> {
    const { space } = this;
    const loop = (x0: number, x1: number, z0: number, z1: number, weight: number): { points: [number, number][]; width: number; closed: true; weight: number } => ({ points: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], width: 0.8, closed: true, weight });
    const clock: [number, number] = [TOWER.x + 6, TOWER.z - 16];
    const common = {
      outfit: 'winter' as const, level: ctx.gpu.level, snow: 0.5,
      ground: (x: number, z: number) => groundAt(x, z).y,
      lighting: { light: ({ albedo }: { albedo: N }) => space.matt(albedo), lightsNode: space.lightsNode, bend: { position: (p: N) => space.risen(p), point: (p: THREE.Vector3) => p } },
      breathe: ctx.breathe,
    };
    const library = await Crowd.create({
      ...common, seed: 1994, count: 130, phones: 0.2, sparklers: 0.14,
      paths: [loop(-7, 70, 2.6, 4.4, 2.2), loop(-6, 60, 19.6, 21.2, 1), loop(-8.6, -7, -60, -1, 1.2), loop(-30, -95, 2.6, 4.4, 1.2), loop(-32, -95, 21, 22.4, 1.2), loop(-34, -100, 6.2, 8, 2.6), loop(-7.6, -6, 4, 20.5, 1.5), loop(-28, -8, -0.6, 1.1, 1.6), loop(-28.6, -27, 0, 22, 0.8)],
      areas: [
        { centre: [3.5, 1], size: [9, 5], round: true, facing: [-10, 12], weight: 3 },
        { centre: [15, 1.5], size: [9, 5], facing: [14, -8], weight: 2 },
        { centre: [-3.5, -10], size: [6, 9], facing: [6, -6], weight: 2 },
        { centre: [31, 4.6], size: [12, 2.6], facing: [27, 10], weight: 1.6 }, // waiting for the bus
        { centre: [-34, 21], size: [8, 3.5], facing: [-40, 12], weight: 1.4 },
        { centre: [-33.5, 2.5], size: [7, 4], facing: [-60, 10], weight: 1.4 },
        { centre: [-82, 2.2], size: [8, 4], facing: [-80, -10], weight: 1 },
        { centre: [-58, 21], size: [9, 3], facing: [-57, 28], weight: 1 }, // admiring the snowman
      ],
    });
    const square = await Crowd.create({
      ...common, seed: 1841, count: 300, phones: 0.16, sparklers: 0.22,
      paths: [loop(-96, -232, 2.4, 4.2, 1.8), loop(-96, -190, 21, 22.4, 1.8), loop(-100, -238, 6, 7.8, 4.5)],
      areas: [
        { centre: [-226, 23], size: [24, 8], facing: clock, weight: 7 },
        { centre: [-246, 25], size: [16, 8], facing: [-225, 14], weight: 5 },
        { centre: [-270, 13], size: [22, 18], facing: [-235, 16], weight: 7 },
        { centre: [-252, 12], size: [25, 9], facing: clock, weight: 9 },
        { centre: [STAND.x, 21.6], size: [8, 3.4], facing: [STAND.x, STAND.z], weight: 2.4 },
        { centre: [-181, 21.4], size: [12, 4], facing: clock, weight: 2 },
        { centre: [-212, 2], size: [22, 5], facing: clock, weight: 4 },
        { centre: [-168, 2.4], size: [14, 4], facing: clock, weight: 2 },
        { centre: [-134, 21.6], size: [14, 3.6], facing: [-200, 12], weight: 1.5 },
      ],
    });
    return [library, square];
  }

  /** Low cloud with the moon behind it, and along the southern horizon the island and its turbines. */
  private skyColour(d: N): N {
    const { space } = this;
    const up = max(d.y, 0);
    // the town throws a little orange at the underside of the cloud
    const glow = space.fogColor.mul(mix(float(1.0), float(0.34), pow(up, 0.55))).add(vec3(0.03, 0.017, 0.009).mul(exp(up.mul(-5))));
    const q = vec2(d.x, d.z).div(up.add(0.32)).mul(0.13);
    const cloud = noise(q.add(space.time.mul(0.0006))).r.mul(0.65).add(noise(q.mul(2.7).add(space.time.mul(0.0011))).g.mul(0.35));
    const near = max(d.dot(normalize(vec3(space.moonDir.x, space.moonDir.y, space.moonDir.z))), 0);
    const moon = sstep(0.99965, 0.9998, near).mul(2.2).add(pow(near, 260).mul(0.3)).add(pow(near, 18).mul(0.05));
    const veil = sstep(0.7, 0.4, cloud).mul(0.8).add(0.2);
    let c = glow.mul(sstep(0.3, 0.72, cloud).mul(1.25).add(0.45)).add(vec3(0.62, 0.74, 1).mul(moon).mul(veil).mul(sstep(0.02, 0.2, d.y)));
    // Wolfe Island: a low dark line over the ice; the turbines' red lamps all blink together
    const south = sstep(-0.2, -0.6, d.x);
    const across = atan(d.z, d.x.negate()).toVar();
    const land = sstep(0.0015, 0, d.y.sub(noise(vec2(across.mul(0.5), 0.3)).g.mul(0.007))).mul(south);
    c = mix(c, space.fogColor.mul(0.55), land.mul(0.7));
    const lights = vec3(0).toVar();
    for (const [a, h] of [[-0.31, 0.017], [-0.24, 0.019], [-0.13, 0.016], [-0.07, 0.02], [0.04, 0.018], [0.11, 0.016], [0.17, 0.02], [0.29, 0.017], [0.36, 0.019], [0.48, 0.016]] as const) {
      const g = vec2(across.sub(a), d.y.sub(h));
      lights.addAssign(exp(g.dot(g).mul(-900000)).mul(3).add(exp(g.dot(g).mul(-40000)).mul(0.07)));
      // the mast below it, just darker than the sky
      c = c.mul(sstep(0.0007, 0.0002, abs(g.x)).mul(sstep(h, h - 0.001, d.y)).mul(south).mul(0.3).oneMinus());
    }
    return c.add(vec3(1, 0.05, 0.03).mul(lights).mul(south).mul(this.beacon));
  }

  heightAt(x: number, z: number): number {
    for (const [x0, x1, z0, z1, h] of ROOFS) if (x > x0 && x < x1 && z > z0 && z < z1) return h;
    return groundAt(x, z).y + 0.02;
  }
  flakeLight(p: N): N {
    return vec3(1, 0.8, 0.6).mul(this.space.deskLight).mul(0.42).add(this.space.air(p).mul(0.7)).add(vec3(0.05, 0.06, 0.085));
  }

  enter(): void {
    this.plough.reset();
  }
  exit(): void {}

  update(f: FrameInfo): void {
    const s = this.space;
    const p = f.presence;
    const { t, calm } = f;
    this.real += f.dt;

    const event = p < 1 ? null : this.clock.step(f.simDt, t, calm);
    if (p < 1) this.clock.idle(f.simDt);
    const bell = new THREE.Vector3(TOWER.x, 25, TOWER.z);
    if (event === 'stroke') this.cue?.('toll', bell, 1);
    if (event === 'stop') this.cue?.('stop', bell, 1);
    if (event === 'go') this.cue?.('go', f.pose.pos.clone(), 1);
    const { dt, time, show } = this.clock;

    s.time.value = time;
    s.presence.value = p;
    s.storm.value = f.storm;
    s.deskLight.value = 0.62 * (1 - smoothstep(0.15, 0.95, p));
    s.fogStart.value = p < 1 ? Math.max(0, f.pose.pos.distanceTo(this.dome.centre) - 46) : 0;
    this.far.visible = p > 0.02;
    this.plate.visible = p < 0.9;
    this.sky.visible = p > 0.01;
    this.sky.position.copy(f.pose.pos); // the lake is further away than the sky dome is wide
    const indoors = p < 1 ? 0 : smoothstep(0.9, 0.935, t);
    this.squall.visible = p >= 1 && f.storm > 0.36 && indoors < 0.5;
    this.flakes.update(dt, f.pose.pos, f.storm, indoors);
    if (p < 0.3) this.flakes.mesh.visible = false;

    // fireworks only exist from the fuse on; the show then runs on for as long as you stay
    this.fireworks.fade.value = p < 1 || this.clock.phase === 'before' ? 0 : smoothstep(0, 0.7, show - (this.clock.freezeAt - FUSE));
    this.fireworks.update(show, f.pose.pos, calm);
    // sparks have no depth of their own, so the lens is nearly closed while they are the picture
    this.look.aperture = lerp(lerp(0.05, 0.1, smoothstep(MIDNIGHT.stop, MIDNIGHT.stop + 0.04, t) * (1 - smoothstep(MIDNIGHT.go - 0.03, MIDNIGHT.go, t))), 0.25, indoors);
    this.look.exposure = p < 1 ? 1.5 : lerp(1.5, 1.25, indoors);

    this.touch.update(f.dt, dt, calm);
    const a = handAngles(minutesAt(t));
    const shiver = 0.16 * Math.exp(-this.touch.clockAge * 1.3) * Math.sin(this.touch.clockAge * (calm ? 4 : 11));
    this.faces.set(a.hour, a.minute + shiver);
    this.twigs(f.pose.pos);
    this.plough.update(p < 1 ? 0 : dt, time, f.pose.pos.x, calm);
    this.room.ring(Math.min(this.clock.ringing, this.touch.clockAge));
    // shown once at the very start too, so its materials and shadow are ready before you arrive
    const here = p >= 1 && (t > 0.72 || !this.warm);
    if (p >= 1) this.warm = true;
    if (here && !this.room.group.visible) this.room.lamp.shadow.needsUpdate = true;
    this.room.group.visible = here;
    this.umbrella.update(this.real);
    this.beacon.value = calm ? 0.45 : 0.08 + smoothstep(0.55, 0.9, Math.sin(time * 2.1));
    const cycle = time % 38;
    this.signal.value = cycle < 17 ? 0 : cycle < 20 ? 1 : 2;

    const joy = this.clock.phase === 'after' ? 1 : this.clock.phase === 'fuse' ? 0.75 : t > MIDNIGHT.first ? 0.25 : 0;
    const [library, square] = this.crowds as [Crowd, Crowd];
    // the first crowd is left behind when you are well down the street
    library.group.visible = p < 1 || f.pose.pos.x > -118;
    square.group.visible = p >= 1;
    for (const c of this.crowds) {
      if (!c.group.visible) continue;
      c.calm = calm;
      c.cheerFrom.set(TOWER.x + 20, 0, 20);
      c.cheer = joy;
      c.update(dt, time, f.pose.pos);
    }
    this.breath.mesh.visible = p >= 1 && indoors < 1;
    this.breath.update(dt, f.pose.pos.x > -100 ? library.people : square.people, f.pose.pos);
    this.signs?.update(f.simDt, p >= 1 ? this.signs.group.worldToLocal(f.pose.pos.clone()) : null);
    this.follow(f.pose, p);
  }

  tap(tap: Tap): boolean {
    if (this.touch.tap(tap, this.cue)) return true;
    for (const c of this.crowds) if (c.group.visible && c.tap(tap, this.cue)) return true;
    // once the show has begun the sky answers with a shell of your own; before that it is your giant hand
    if (this.clock.phase === 'before') return false;
    const at = Fireworks.aim(tap, 150);
    if (!at) return false;
    this.fireworks.launchAt(at, this.clock.show, { type: 'palm', radius: 40 });
    return true;
  }
  touchable(tap: Tap): boolean {
    return this.touch.find(tap) !== null || this.crowds.some((c) => c.group.visible && c.find(tap) !== null);
  }

  private readonly ahead = new THREE.Vector3();
  /** Keeps the moon's shadow map on the part of the campus in front of you. */
  private follow(pose: Pose, presence: number): void {
    const { moon, moonDir } = this.space;
    this.ahead.set(0, 0, -1).applyQuaternion(pose.quat).setY(0).normalize().multiplyScalar(34).add(pose.pos);
    const snap = 116 / moon.shadow.mapSize.x;
    const x = presence < 1 ? 0 : clamp(this.ahead.x, -340, 60);
    const z = presence < 1 ? 0 : clamp(this.ahead.z, -40, 50);
    moon.target.position.set(Math.round(x / snap) * snap, 0, Math.round(z / snap) * snap);
    moon.position.copy(moon.target.position).addScaledVector(moonDir, 130);
    moon.intensity = 0.62;
  }

  dispose(): void {
    for (const c of this.crowds) c.dispose();
    this.fireworks.dispose();
    this.signs?.dispose();
    disposeTree(this.scene);
    this.space.dispose();
    this.scope.dispose();
  }
}
