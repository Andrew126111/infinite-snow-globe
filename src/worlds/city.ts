import * as THREE from 'three/webgpu';
import { clamp, lerp, Rail, smoothstep, type Pose } from '../core/math';
import { type N, dot, float, max, mix, normalize, positionLocal, pow, smoothstep as sstep, uniform, vec2, vec3 } from '../core/tsl';
import { AssetScope, disposeTree } from '../materials/assets';
import { noise } from '../materials/noise';
import { Giant } from './giant';
import { apartment, roomGlobe } from './street/apartment';
import type { StreetPlan } from './street/buildings';
import { buildGround, DISC } from './street/ground';
import { buildHouses } from './street/houses';
import { AirParticles, blizzard, clutter, ironwork, lamps, skyDome, steamVents, tram } from './street/props';
import { Signs } from './street/sign';
import { STREET, StreetSpace } from './street/space';
import { alarmLights, StreetTouch } from './street/touch';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from './types';

/** When the street folds, as fractions of this world's track. */
const FOLD = { start: 0.36, full: 0.52, hold: 0.67, end: 0.79 };

const globeAt = roomGlobe();

/**
 * World 1: a city street at 2 am in the snow.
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
    { t: 0.08, pos: [0.1, 2.1, 12], look: [0, 2.9, -16], fov: 52 },
    { t: 0.24, pos: [-1.5, 1.72, -15], look: [0.5, 2.5, -46], fov: 50 },
    { t: 0.37, pos: [-0.9, 2.3, -40], look: [0, 5.5, -76], fov: 52 },
    // the fold: tip the head back and follow the street over the top
    { t: 0.46, pos: [-0.2, 5.4, -60], look: [0, 19, -92], fov: 60 },
    { t: 0.55, pos: [0, 9, -79], look: [0, 50, -112], fov: 74, roll: 0.05 },
    { t: 0.64, pos: [0, 11.5, -99], look: [0, 60, -124], fov: 76, roll: -0.12 },
    { t: 0.73, pos: [1.2, 11, -122], look: [-3, 20, -160], fov: 60, roll: -0.07 },
    { t: 0.81, pos: [2.6, 9.6, -144], look: [-7.5, 9.6, -167], fov: 50, roll: 0.03 },
    { t: 0.89, pos: [0.4, 9.0, -162.5], look: [-9, 8.8, -168], fov: 47 },
    { t: 0.955, pos: [-8.3, 8.95, -168], look: [-12.2, 8.35, -167.98], fov: 44 },
    { t: 1, pos: [globeAt.x + 0.47, globeAt.y + 0.2, globeAt.z + 0.03], look: [globeAt.x, globeAt.y + 0.115, globeAt.z], fov: 36 },
  ]);

  private readonly scope = new AssetScope();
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

    this.plan = await buildHouses(ctx, scope, space, { seed: 2025, lit: 0.42 }, { core: scene, far: this.far, near: this.near });
    const ground = await buildGround(scope, space, false);
    for (const c of [...ground.children]) (c.name === 'core' ? scene : c.name === 'near' ? this.near : this.far).add(c);
    await ctx.breathe();
    const lampSets = await lamps(scope, space, false);
    const things = await clutter(scope, space, false);
    await ctx.breathe();
    const iron = ironwork(space, false);
    this.signalPhase = iron.phase;
    scene.add(lampSets.core, things.core, iron.core);
    this.far.add(lampSets.far, things.far, iron.far);
    this.far.add(tram(space, false));

    this.steamBoost = uniform(0);
    const vents = [new THREE.Vector3(-1.1, 0.02, -9), new THREE.Vector3(3.4, 0.02, 14), new THREE.Vector3(-3.0, 0.02, -47), new THREE.Vector3(1.0, 0.02, -88), new THREE.Vector3(-2.2, 0.02, -126), new THREE.Vector3(4.4, 0.1, -152)];
    scene.add(steamVents(space, vents.slice(0, 2), this.steamBoost));
    this.far.add(steamVents(space, vents.slice(2), this.steamBoost));
    this.near.add(alarmLights(space));
    this.blizzard = blizzard(space, (p) => space.air(p).mul(0.6).add(space.fogColor.mul(2.2)));
    this.near.add(this.blizzard);
    this.touch = new StreetTouch(space, this.plan, things.cars, vents);

    if (ctx.card?.world === this.id) {
      this.signs = new Signs(space, ctx.card.message || ctx.card.name, 6.3);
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
    scene.add(moon, moon.target);

    this.sky = skyDome((d) => this.skyColor(d), space.presence.mul(2).min(1));
    this.air = new AirParticles(ctx.gpu.quality.airParticles, space, false, (p) => space.air(p).mul(0.8).add(space.fogColor.mul(2.6)));
    this.giant = new Giant(ctx.gpu.level === 'low' ? 22 : 36, [0.09, 0.075, 0.07], (d, c) => mix(space.fogColor.mul(1.4), c.mul(0.5), sstep(0.05, 0.75, d.y).mul(0.75).add(0.1)));
    scene.add(this.sky, this.giant.mesh, this.air.mesh, this.far, this.near);

    this.room = await apartment(ctx, scope, space.time);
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
    this.tramZ = -150;
  }
  exit(): void {}

  update(f: FrameInfo): void {
    const s = this.space;
    const p = f.presence;
    s.time.value = f.time;
    s.presence.value = p;
    s.storm.value = f.storm;
    s.deskLight.value = 0.62 * (1 - smoothstep(0.15, 0.95, p));
    s.fogStart.value = p < 1 ? Math.max(0, f.pose.pos.distanceTo(this.dome.centre) - 40) : 0;
    this.far.visible = p > 0.02;
    this.near.visible = p >= 1;
    this.blizzard.visible = f.storm > 0.36 && f.t < 0.9;
    this.setCulling(s.curl.value < 1e-4);
    this.plate.visible = p < 0.9;
    this.sky.visible = p > 0.01;
    this.air.mesh.visible = p > 0.3;

    // the fold: it follows the camera, so you always stand on a flat piece of street
    const t = f.t;
    const fold = p < 1 ? 0 : smoothstep(FOLD.start, FOLD.full, t) * (1 - smoothstep(FOLD.hold, FOLD.end, t));
    s.curl.value = Math.max(1e-5, fold / 37);
    s.fogDensity.value = lerp(0.0098, 0.0055, fold);
    // eyes adjust from the dark street to the lit room
    this.look.exposure = p < 1 ? 1.5 : lerp(1.5, 1.2, smoothstep(0.86, 0.97, t));
    s.lean.value = 0.3 * fold;
    s.curlStart.value = f.pose.pos.z - lerp(26, 7, smoothstep(0, 1, fold));

    // the tram comes towards you, passes on the right, then waits out of sight
    if (p >= 1) this.tramZ += f.simDt * 8.5;
    if (this.tramZ > STREET.zNear + 20) this.tramZ = -290;
    s.tram.value.z = this.tramZ;
    this.hums[0]!.point.set(s.tram.value.x, 1.2, this.tramZ);
    this.hums[0]!.loud = p >= 1 ? 1 : 0;
    s.tram.value.w = p >= 1 ? smoothstep(-300, -230, this.tramZ) : 0;

    // traffic light: green, amber, red
    const cycle = f.time % 17;
    this.signalPhase.value = cycle < 7 ? 2 : cycle < 9 ? 1 : 0;
    this.touch.update(f.simDt, f.calm);
    this.signs?.update(f.simDt, p >= 1 ? f.pose.pos : null);
    this.steamBoost.value = this.touch.steam;

    this.air.update(f.simDt, f.pose.pos);
    this.follow(f.pose, p);
    this.room.lamp.intensity = 3 * (1 + 0.025 * Math.sin(f.time * 13.1) * Math.sin(f.time * 3.7));
  }

  tap(t: Tap): boolean {
    return this.touch.tap(t, this.cue);
  }
  touchable(t: Tap): boolean {
    return this.touch.find(t) !== null;
  }

  private culled = true;
  /** Bounding spheres are wrong while the street is folded, so culling pauses during the fold. */
  private setCulling(on: boolean): void {
    if (on === this.culled) return;
    this.culled = on;
    for (const c of this.far.children) c.traverse((o) => {
      if (!(o as THREE.InstancedMesh).isInstancedMesh) o.frustumCulled = on;
    });
  }

  /** Keeps the moon's shadow map around the part of the street you can see. */
  private follow(pose: Pose, presence: number): void {
    const moon = this.space.moon;
    const z = presence < 1 ? 0 : clamp(pose.pos.z - 24, STREET.zFar, 40);
    const snap = 104 / moon.shadow.mapSize.x;
    moon.target.position.set(0, 0, Math.round(z / snap) * snap);
    moon.position.copy(moon.target.position).add(new THREE.Vector3(55, 92, -62));
    moon.intensity = 0.62;
  }

  dispose(): void {
    this.signs?.dispose();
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
