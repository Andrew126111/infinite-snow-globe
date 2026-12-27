import * as THREE from 'three/webgpu';
import { Rail, smoothstep } from '../core/math';
import { type N, float, mix, smoothstep as sstep, vec3 } from '../core/tsl';
import { AssetScope, disposeTree } from '../materials/assets';
import { nightAmbience } from './city';
import { Giant } from './giant';
import { Bubbles, kelp, MOON, Shoal, shafts, surfaceFromBelow } from './sea/water';
import { Whale } from './sea/whale';
import type { StreetPlan } from './street/buildings';
import { buildGround } from './street/ground';
import { buildHouses } from './street/houses';
import { Moonlight, patchFor } from './street/moonlight';
import { Buried } from './street/stretches';
import { AirParticles, clutter, ironwork, lamps, skyDome, tram } from './street/props';
import { Signs } from './street/sign';
import { DISC, STREET, StreetSpace } from './street/space';
import { StreetTouch } from './street/touch';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from './types';

const VENTS = [new THREE.Vector3(-3.2, 0.1, -14), new THREE.Vector3(4.6, 0.1, -39), new THREE.Vector3(-1.5, 0.1, -96), new THREE.Vector3(3.4, 0.1, -131), new THREE.Vector3(2.2, 0.1, 9)];

/**
 * World 2: the same kind of street, long after the sea came.
 *
 * What a photo of this would show: everything beyond thirty metres melting into blue-green; beams
 * of light that come and go; a net of light crawling over every upward face; silt lying where snow
 * would lie, and hanging in front of the lens; reds gone, only greens and greys left.
 */
export class DrownedWorld implements World {
  readonly id = 'drowned' as const;
  readonly scene = new THREE.Scene();
  readonly dome = { centre: new THREE.Vector3(0, 20, 0), radius: 44 };
  readonly look = { exposure: 1.55, aperture: 0.24, saturation: 1.0, tint: [0.96, 1, 1] as const };
  readonly gate = { kind: 'bubble' as const, stand: new THREE.Vector3(0.2, 3.1, -150), radius: 1.15 };
  readonly probe = new THREE.Vector3(0, 8, 20);
  readonly gateProbe = new THREE.Vector3(0.2, 3.1, -148);
  readonly rail = new Rail([
    { t: 0, pos: [0.4, 15, 25], look: [0, 8, -8], fov: 56 },
    { t: 0.13, pos: [0.8, 7.6, 6], look: [0, 5.5, -24], fov: 54 },
    { t: 0.28, pos: [-1.4, 3.0, -27], look: [0.2, 5.2, -62], fov: 54 },
    { t: 0.45, pos: [-1.0, 3.9, -67], look: [0.6, 8, -98], fov: 60 },
    { t: 0.6, pos: [1.0, 7.2, -92], look: [0, 6.4, -124], fov: 56 },
    { t: 0.78, pos: [-1.0, 5.0, -122], look: [0.1, 3.6, -150], fov: 50 },
    { t: 0.92, pos: [0.0, 3.6, -143], look: [0.2, 3.1, -150], fov: 46 },
    { t: 1, pos: [0.3, 3.55, -146.9], look: [0.2, 3.1, -150], fov: 44 },
  ]);
  readonly liquid = [0.018, 0.14, 0.14, 0.5] as const;
  readonly attention = { point: new THREE.Vector3(), weight: 0 };
  cue?: SoundCue;
  giant!: Giant;

  private readonly scope = new AssetScope();
  private readonly space = new StreetSpace(true);
  private readonly far = new THREE.Group();
  private readonly near = new THREE.Group();
  private readonly whale = new Whale(this.space);
  private plan!: StreetPlan;
  private signs: Signs | null = null;
  private touch!: StreetTouch;
  private air!: AirParticles;
  private shoal!: Shoal;
  private bubbles!: Bubbles;
  private sky!: THREE.Mesh;
  private plate!: THREE.Mesh;
  private sang = false;

  async preload(ctx: WorldContext): Promise<void> {
    const { scene, scope, space } = this;
    space.fogColor.value.setRGB(0.0075, 0.044, 0.05);
    space.fogDensity.value = 0.0165;
    space.tram.value.set(2.35, 1.1, -108, 0); // stopped for good
    space.curlStart.value = -9999;
    scene.fogNode = space.fogNode();
    scene.environment = scope.own(nightAmbience(ctx.gpu.renderer, true)).texture;
    scene.environmentIntensity = 1.1;

    this.plan = await buildHouses(ctx, scope, space, { seed: 408, lit: 0 }, { core: scene, far: this.far, near: this.near });
    const ground = await buildGround(scope, space, true);
    for (const c of [...ground.children]) (c.name === 'core' ? scene : c.name === 'near' ? this.near : this.far).add(c);
    await ctx.breathe();
    const lampSets = await lamps(scope, space, true);
    const things = await clutter(scope, space, true);
    await ctx.breathe();
    const iron = await ironwork(space, true);
    await ctx.breathe();
    scene.add(lampSets.core, things.core, iron.core, kelp(space, false, 150));
    await ctx.breathe();
    this.far.add(lampSets.far, things.far, iron.far);
    this.buried = new Buried(...this.far.children);
    this.far.add(await tram(space, true));
    await ctx.breathe();
    this.far.add(kelp(space, true, 420));
    await ctx.breathe();
    await this.whale.load(scope);
    await ctx.breathe();

    const high = ctx.gpu.quality;
    this.shoal = new Shoal(space, high.airParticles > 100000 ? 900 : high.airParticles > 20000 ? 520 : 240);
    this.bubbles = new Bubbles(space, VENTS);
    this.near.add(this.whale.group, this.shoal.mesh, this.bubbles.mesh, shafts(space, high.airParticles > 20000 ? 34 : 16));
    await ctx.breathe();

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(DISC, DISC - 1.5, 5, 96, 1, true), new THREE.MeshStandardNodeMaterial({ color: 0x6b6b52, roughness: 1 }));
    plate.position.y = -2.45;
    this.plate = plate;
    const moon = space.moon;
    moon.color.setRGB(0.34, 0.95, 0.88);
    moon.castShadow = true;
    moon.shadow.mapSize.setScalar(high.shadowMap);
    moon.shadow.camera.left = moon.shadow.camera.bottom = -52;
    moon.shadow.camera.right = moon.shadow.camera.top = 52;
    moon.shadow.camera.near = 10;
    moon.shadow.camera.far = 230;
    moon.shadow.bias = -0.0012;
    moon.shadow.normalBias = 0.06;
    moon.shadow.radius = 6;
    moon.intensity = 1.9;
    this.moonlight = new Moonlight(moon, MOON.clone().multiplyScalar(120));

    this.sky = skyDome((d) => surfaceFromBelow(d, space.time, space.fogColor), space.presence.mul(2).min(1));
    this.air = new AirParticles(Math.round(high.airParticles * 0.6), space, true, (p) => vec3(0.075, 0.2, 0.19).mul(space.caustics().mul(0.25).add(0.7)).add(space.air(p).mul(0.5)));
    this.giant = new Giant(ctx.gpu.level === 'low' ? 22 : 36, [0.03, 0.12, 0.12], (d, c) => mix(space.fogColor.mul(1.5), c.mul(vec3(0.35, 0.75, 0.7)), sstep(0.1, 0.9, d.y).mul(0.7).add(0.05)));
    scene.add(plate, moon, moon.target, this.sky, this.giant.mesh, this.air.mesh, this.far, this.near);
    await ctx.breathe();

    if (ctx.card?.world === this.id) {
      this.signs = await Signs.create(space, ctx.card.message || ctx.card.name, 9.6, 1.6);
      this.signs.onCrumble = (at) => this.cue?.('letters', at, 1);
      scene.add(this.signs.group);
    }

    this.touch = new StreetTouch(space, this.plan, things.cars, VENTS);
    this.touch.onTouch = (kind, at) => {
      if (kind !== 'lamp') this.bubbles.burst(at);
    };
  }

  heightAt(x: number, z: number): number {
    for (const b of this.plan.buildings) {
      const a = Math.abs(x);
      if (Math.sign(x) === b.side && a > STREET.front && a < STREET.front + b.depth && z > b.z0 && z < b.z1) return b.height + 0.1;
    }
    return 0.1;
  }
  flakeLight(p: N): N {
    return vec3(1, 0.8, 0.6).mul(this.space.deskLight).mul(0.22).add(vec3(0.09, 0.2, 0.19)).mul(float(1).add(p.y.mul(0.012)));
  }

  enter(): void {
    this.sang = false;
  }
  exit(): void {}

  update(f: FrameInfo): void {
    const s = this.space;
    const p = f.presence;
    s.time.value = f.time;
    s.presence.value = p;
    s.storm.value = f.storm;
    s.deskLight.value = 0.4 * (1 - smoothstep(0.15, 0.95, p));
    s.fogStart.value = p < 1 ? Math.max(0, f.pose.pos.distanceTo(this.dome.centre) - 40) : 0;
    this.far.visible = p > 0.02;
    this.near.visible = p >= 1;
    const risen = this.buried.update(p);
    this.plate.visible = p < 0.9;
    this.sky.visible = p > 0.01;
    this.air.mesh.visible = p > 0.3;
    this.touch.update(f.simDt, f.calm);
    this.signs?.update(f.simDt, p >= 1 ? f.pose.pos : null);
    this.air.update(f.simDt, f.pose.pos);
    this.moonlight.follow(patchFor(f.pose.pos.z, p >= 1), p >= 1 && this.whale.group.visible ? [this.whale.centre.z] : [], `${this.far.visible} ${this.near.visible} ${risen}`);
    if (p < 1) return;
    this.shoal.update(f.simDt, f.pose.pos);
    this.bubbles.update(f.simDt);
    this.whale.update(f.simDt, f.t, f.pose.pos);
    this.attention.point.copy(this.whale.eye);
    this.attention.weight = smoothstep(0.1, 0.75, this.whale.presence) * 0.8;
    if (!this.sang && this.whale.presence > 0.05) {
      this.sang = true;
      this.cue?.('whale', this.whale.centre, 1);
    }
  }

  private moonlight!: Moonlight;
  private buried!: Buried;

  /** Is the pointer on something round, given its centre and size in metres? */
  private over(t: Tap, at: THREE.Vector3, size: number): boolean {
    const eye = at.clone().applyMatrix4(t.camera.matrixWorldInverse);
    const depth = -eye.z;
    if (depth < 0.5) return false;
    const half = Math.tan((t.camera.fov * Math.PI) / 360);
    return Math.hypot(eye.x / depth / half - t.x * t.aspect, eye.y / depth / half - t.y) < size / depth / half;
  }
  private whaleHit(t: Tap): boolean {
    return this.whale.centre.distanceTo(t.camera.position) < 60 && (this.over(t, this.whale.centre, 3.4) || this.over(t, this.whale.eye, 1.4));
  }
  tap(t: Tap): boolean {
    if (this.whaleHit(t)) {
      this.whale.greet();
      this.bubbles.burst(this.whale.eye);
      this.cue?.('whale', this.whale.centre, 1);
      return true;
    }
    if (this.over(t, this.shoal.centre.value, 2.4)) {
      this.shoal.scatter();
      this.cue?.('shoal', this.shoal.centre.value, 1);
      return true;
    }
    return this.touch.tap(t, this.cue);
  }
  touchable(t: Tap): boolean {
    return this.whaleHit(t) || this.over(t, this.shoal.centre.value, 2.4) || this.touch.find(t) !== null;
  }

  dispose(): void {
    this.signs?.dispose();
    disposeTree(this.scene);
    this.space.dispose();
    this.scope.dispose();
  }
}
