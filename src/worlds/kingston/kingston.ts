import * as THREE from 'three/webgpu';
import { clamp, lerp, Rail, smoothstep, type Pose } from '../../core/math';
import { type N, Fn, abs, atan, exp, float, max, mix, normalize, pow, smoothstep as sstep, uniform, vec2, vec3 } from '../../core/tsl';
import { AssetScope, disposeTree } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { nightAmbience } from '../city';
import { Fireworks } from '../fireworks';
import { Giant } from '../giant';
import { skyDome, steamVents } from '../street/props';
import { Signs } from '../street/sign';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from '../types';
import { type Belfry, belfry, LAMP } from './belfry';
import { FUSE, handAngles, MIDNIGHT, minutesAt, WorldClock } from './clock';
import { ClockFaces } from './clockface';
import { furniture, halos, lenses, trees } from './furniture';
import { buildGround } from './ground';
import { halls } from './halls';
import { Builder, type Key } from './masonry';
import { campusMaterials } from './materials';
import { DISC, DOME, GLOBE, groundAt, RAIL, STAND, TOWER } from './plan';
import { People } from './people';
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
  private people!: People;
  private flakes!: Flakes;
  private breath!: Breath;
  private squall!: THREE.Mesh;
  private plough!: Plough;
  private twigs!: Awaited<ReturnType<typeof trees>>['update'];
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
  /** everything outside the globe, with the distance of its nearest point: not drawn until the dive gets there */
  private readonly buried: { o: THREE.Object3D; from: number }[] = [];
  /** for which place the moon's shadows were last drawn, and how many frames ago */
  private readonly shade = { key: '', age: 0 };
  private warm = false;
  /** the show's own strength of light */
  private flash = 1;

  async preload(ctx: WorldContext): Promise<void> {
    const { scene, scope } = this;
    const { level, quality } = ctx.gpu;
    // the show's own "away from you" is -z; here you walk towards -x
    this.fireworks = new Fireworks('kingston', level, { origin: [-178, 4, 3], yaw: Math.PI / 2, seed: 12 });
    this.fireworks.onSound = (e) => this.cue?.(e.name, new THREE.Vector3(e.position.x, e.position.y, e.position.z), e.strength);
    this.flash = this.fireworks.lightPower.value as number;
    this.clock = new WorldClock(this.fireworks.show.freezeAt);
    await ctx.breathe();
    const space = (this.space = new CampusSpace(this.fireworks));
    await space.prepare(ctx.breathe);
    scene.fogNode = space.fogNode();
    scene.environment = scope.own(nightAmbience(ctx.gpu.renderer)).texture;
    scene.environmentIntensity = 0.8;
    await ctx.breathe();

    const b = new Builder();
    for (const build of [stauffer, halls, furniture, life]) {
      await build(b, ctx.breathe);
      await ctx.breathe();
    }
    const wood = await trees(space, ctx.breathe);
    await ctx.breathe();
    this.twigs = wood.update;
    const bulbs = await smallLights(space, b, wood.crown, ctx.breathe);
    const materials = await campusMaterials(scope, space);
    const sets = { core: materials(false), far: materials(true) };
    for (const [name, part] of b.parts)
      for (const [key, mesher] of Object.entries(part) as [Key, NonNullable<(typeof part)[Key]>][]) {
        if (mesher.empty) continue;
        const inside = name === 'core';
        const mesh = new THREE.Mesh(await mesher.build(), sets[inside ? 'core' : 'far'][key]);
        mesh.name = `${name} ${key}`;
        mesh.castShadow = SOLID.has(key) && !name.startsWith('town') && name !== 'beyond';
        mesh.receiveShadow = true;
        (inside ? this.core : this.far).add(mesh);
        if (!inside) this.buried.push({ o: mesh, from: (mesh.geometry.attributes.home!.array as Float32Array).reduce((a, h) => Math.min(a, h), Infinity) });
        await ctx.breathe();
      }

    const ground = await buildGround(scope, space, ctx.breathe);
    space.setTrunks(wood.trunks);
    await ctx.breathe();
    const lens = await lenses(space);
    await ctx.breathe();
    this.signal = lens.phase;
    this.faces = await ClockFaces.create(space, ctx.breathe);
    this.umbrella = await Umbrella.create(space);
    this.plough = await Plough.create(space, ctx.breathe);
    const vents = [[-1, 12.6, -26], [27, 18.8, -25], [-66, 14.2, -24], [-98, 9.4, -25], [-192, 12.6, -30], [-236, 13.2, -28], [-30.5, 0.1, 9.5], [-128, 0.1, 15], [STAND.x + 0.3, 1.9, STAND.z - 0.9]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    this.core.add(ground.core, wood.core, lens.mesh, halos(space), bulbs);
    this.far.add(this.plough.group, steamVents(space, vents, uniform(0)));
    this.far.add(ground.far, wood.far, this.faces.group, this.umbrella.group);
    this.buried.push(...ground.reach, { o: this.faces.group, from: 190 }, { o: this.umbrella.group, from: 190 });
    await ctx.breathe();

    const powder = new Powder(space);
    await ctx.breathe();
    this.touch = new CampusTouch(space, powder, wood.bare, b.windows);
    this.far.add(powder.mesh);
    this.room = await belfry(scope, ctx.breathe);
    this.far.add(this.room.group);
    // The lamp stays in the scene for good and is only turned down: a light that comes or goes makes every
    // material compile again. The group stands still, so its place is worked out once.
    this.room.group.updateWorldMatrix(true, true);
    scene.attach(this.room.lamp);
    this.people = await People.create(space, level, ctx.breathe);
    this.breath = new Breath(space);
    this.core.add(...this.people.groups, this.breath.mesh);
    await ctx.breathe();

    if (ctx.card?.world === this.id) {
      // hung over the crossing, one line behind the other
      this.signs = new Signs(space, ctx.card.message || ctx.card.name, 8.2, 0.35);
      // beside the library; on an upright screen there is no room beside it, so in front
      if (innerHeight > innerWidth) this.signs.group.position.set(-5.5, 0, 9);
      else this.signs.group.position.set(-11.5, 0, 10.5);
      this.signs.group.rotation.y = -0.38; // square to you as you come down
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

    // the room outside is clear just after the dive and forgotten before midnight
    this.giant.outside.value = lerp(1, 0.12, smoothstep(0.04, 0.2, t)) * (1 - smoothstep(0.38, 0.46, t));
    // While time stands still the current in the lamps runs low too, and the street is lit by the sparks.
    const spell = p < 1 ? 0 : this.clock.still;
    s.lampPower.value = 1 - 0.55 * spell;
    this.fireworks.lightPower.value = this.flash * lerp(3, 4.5, spell);
    s.time.value = time;
    s.presence.value = p;
    s.storm.value = f.storm;
    s.deskLight.value = 0.62 * (1 - smoothstep(0.15, 0.95, p));
    s.fogStart.value = p < 1 ? Math.max(0, f.pose.pos.distanceTo(this.dome.centre) - 46) : 0;
    // bent so close over the next globe that it fills the picture: the town behind it is not needed
    const lost = p >= 1 && f.pose.pos.distanceTo(this.gateProbe) < this.gate.radius * 1.35;
    this.far.visible = p > 0.02;
    const risen = s.risenTo(p);
    for (const { o, from } of this.buried) o.visible = from < risen && !lost;
    this.plate.visible = p < 0.9;
    this.core.visible = !lost;
    this.sky.visible = p > 0.01 && !lost;
    this.sky.position.copy(f.pose.pos); // the lake is further away than the sky dome is wide
    const indoors = p < 1 ? 0 : smoothstep(0.9, 0.935, t);
    this.squall.visible = p >= 1 && f.storm > 0.36 && indoors < 0.5;
    this.flakes.update(dt, f.pose.pos, f.storm, indoors);
    if (p < 0.5) this.flakes.mesh.visible = false; // until then the globe's own flakes are the snow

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
    this.twigs(f.pose.pos, p < 1 ? null : this.ahead.set(0, 0, -1).applyQuaternion(f.pose.quat), risen);
    this.plough.update(p < 1 ? 0 : dt, time, f.pose.pos.x, calm);
    this.room.ring(Math.min(this.clock.ringing, this.touch.clockAge));
    // shown once at the very start too, so its materials and shadow are ready before you arrive
    const here = p >= 1 && (t > 0.72 || !this.warm);
    if (p >= 1) this.warm = true;
    if (here && !this.room.group.visible) this.room.lamp.shadow.needsUpdate = true;
    this.room.group.visible = here;
    this.room.lamp.intensity = here ? LAMP : 0;
    this.umbrella.update(this.real);
    this.beacon.value = calm ? 0.45 : 0.08 + smoothstep(0.55, 0.9, Math.sin(time * 2.1));
    const cycle = time % 38;
    this.signal.value = cycle < 17 ? 0 : cycle < 20 ? 1 : 2;

    const joy = this.clock.phase === 'after' ? 1 : this.clock.phase === 'fuse' ? 0.75 : t > MIDNIGHT.first ? 0.25 : 0;
    this.people.update(dt, time, f.pose.pos, p < 1, joy, calm, p >= 1 && t > 0.96);
    this.breath.mesh.visible = p >= 1 && indoors < 1;
    this.breath.update(dt, this.people.near(f.pose.pos.x), f.pose.pos);
    this.signs?.update(f.simDt, p >= 1 ? this.signs.group.worldToLocal(f.pose.pos.clone()) : null);
    this.follow(f.pose, p);
  }

  tap(tap: Tap): boolean {
    if (this.touch.tap(tap, this.cue)) return true;
    if (this.people.tap(tap, this.cue)) return true;
    // once the show has begun the sky answers with a shell of your own; before that it is your giant hand
    if (this.clock.phase === 'before') return false;
    const at = Fireworks.aim(tap, 150);
    if (!at) return false;
    this.fireworks.launchAt(at, this.clock.show, { type: 'palm', radius: 40 });
    return true;
  }
  touchable(tap: Tap): boolean {
    return this.touch.find(tap) !== null || this.people.find(tap);
  }

  private readonly ahead = new THREE.Vector3();
  /** Keeps the moon's shadow map on the part of the campus in front of you. */
  private follow(pose: Pose, presence: number): void {
    const { moon, moonDir } = this.space;
    this.ahead.set(0, 0, -1).applyQuaternion(pose.quat).setY(0).normalize().multiplyScalar(34).add(pose.pos);
    // Nothing that throws a moon shadow moves, so the map is only drawn again every few steps, and the
    // light goes on by a whole number of its texels: the shadows themselves stay where they are.
    const snap = (116 / moon.shadow.mapSize.x) * 48;
    const x = presence < 1 ? 0 : clamp(this.ahead.x, -340, 60);
    const z = presence < 1 ? 0 : clamp(this.ahead.z, -40, 50);
    const [i, j] = [Math.round(x / snap), Math.round(z / snap)];
    const key = `${i} ${j} ${presence < 1 ? Math.floor(presence * 12) : 1}`;
    const { shade } = this;
    moon.shadow.autoUpdate = false;
    if (key !== shade.key || shade.age++ > 40) {
      shade.key = key;
      shade.age = 0;
      moon.shadow.needsUpdate = true;
      moon.target.position.set(i * snap, 0, j * snap);
      moon.position.copy(moon.target.position).addScaledVector(moonDir, 130);
    }
    moon.intensity = 0.62;
  }

  dispose(): void {
    this.people.dispose();
    this.fireworks.dispose();
    this.signs?.dispose();
    disposeTree(this.scene);
    this.space.dispose();
    this.scope.dispose();
  }
}
