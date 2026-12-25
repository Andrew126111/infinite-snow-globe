import * as THREE from 'three/webgpu';
import { CONFIG } from './config';
import { type Gpu, prepareCamera } from './core/gpu';
import { Journey, type Place } from './core/journey';
import { clamp, damp, lerp, lookQuat, noise1, Pose, smoothstep, Spring } from './core/math';
import { Portal } from './core/portal';
import { DivePath, diveState, type DiveState } from './globe/dive';
import { GlobeFlakes, heightTexture } from './globe/flakes';
import { Globe } from './globe/globe';
import { AssetScope } from './materials/assets';
import { Lens } from './post/lens';
import type { GlobeCard } from './share/link';
import type { Look, World, WorldId } from './worlds/types';

/** One loaded world. */
interface Slot {
  step: number;
  world: World;
  /** the world's surroundings, photographed once: reflections on glass and shards, and the "giant room" in the sky */
  cube: THREE.CubeRenderTarget;
  /** the same from where the next globe stands */
  gateCube: THREE.CubeRenderTarget;
}

/** The glass between two loaded worlds. */
interface Link {
  outer: Slot;
  inner: Slot;
  scope: AssetScope;
  globe: Globe;
  flakes: GlobeFlakes;
  path: DivePath;
  /** the portal with the globe standing still, used to plan the camera path */
  rest: Portal;
}

export interface EngineOptions {
  worlds: { id: WorldId; make: () => World; seconds: number }[];
  card: GlobeCard | null;
  reducedMotion: boolean;
}

const pause = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/**
 * Runs the endless shot: keeps the right two worlds loaded, moves the camera along the track,
 * draws the inner world for the glass, then the world you are in, then the lens.
 */
export class Engine {
  readonly journey: Journey;
  reducedMotion: boolean;
  place: Place = { step: 0, phase: 'world', t: 0 };
  dive: DiveState = diveState(0);
  storm = 0.12;
  time = 0;
  onChange: (id: WorldId, phase: Place['phase']) => void = () => {};

  private readonly slots = new Map<number, Slot>();
  private link: Link | null = null;
  private loading: number | null = null;
  private main: THREE.RenderTarget;
  private innerTarget: THREE.RenderTarget;
  private lens: Lens;
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1200);
  private readonly innerCamera = new THREE.PerspectiveCamera(40, 1, 0.05, 1500);
  private size = new THREE.Vector2(1, 1);
  private css = { w: 1, h: 1 };

  private readonly yaw = new Spring(0, CONFIG.camera.lookStiffness, 9);
  private readonly pitch = new Spring(0, CONFIG.camera.lookStiffness, 9);
  private readonly outerPose = new Pose();
  private readonly innerPose = new Pose();
  private readonly scratch = new Pose();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  /** step of the world that is currently drawn directly */
  private mainStep = 0;
  private entered = -1;
  private grade: Look = { exposure: 1, aperture: 1, saturation: 1, tint: [1, 1, 1] };
  private focus = 0.5;
  /** fixed camera for inspecting a scene while building it */
  inspect: { pos: [number, number, number]; look: [number, number, number]; fov: number } | null = null;
  stats = { calls: 0, triangles: 0, frameMs: 0 };

  constructor(
    readonly gpu: Gpu,
    private readonly o: EngineOptions,
  ) {
    this.reducedMotion = o.reducedMotion;
    this.journey = new Journey(o.worlds.map((w) => w.seconds));
    this.main = gpu.target(new THREE.Vector2(4, 4));
    this.innerTarget = gpu.target(new THREE.Vector2(4, 4));
    this.lens = new Lens(gpu, this.main);
    gpu.renderer.setClearColor(0x000000, 0);
  }

  private spec(step: number): EngineOptions['worlds'][number] {
    const n = this.o.worlds.length;
    return this.o.worlds[((step % n) + n) % n]!;
  }

  // ---------------------------------------------------------------- loading

  private async loadSlot(step: number): Promise<Slot> {
    const world = this.spec(step).make();
    await world.preload({ gpu: this.gpu, card: this.o.card, reducedMotion: this.reducedMotion, breathe: pause });
    await pause();
    const { renderer } = this.gpu;
    const rail0 = world.rail.sample(0, new Pose());
    rail0.pos.copy(world.probe);
    world.update({ dt: 0, simDt: 0, time: this.time, pose: rail0, presence: 1, t: 0, storm: 0.12 });
    const photograph = async (from: THREE.Vector3): Promise<THREE.CubeRenderTarget> => {
      const cube = new THREE.CubeRenderTarget(this.gpu.level === 'low' ? 256 : 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      const cam = new THREE.CubeCamera(0.02, 900, cube);
      cam.position.copy(from);
      // Build the shaders in the background first, so drawing the cube does not freeze the shot.
      await renderer.compileAsync(world.scene, cam.children[0] as THREE.PerspectiveCamera);
      cam.update(renderer, world.scene);
      return cube;
    };
    const cube = await photograph(world.probe);
    const gateCube = world.gateProbe ? await photograph(world.gateProbe) : cube;
    return { step, world, cube, gateCube };
  }

  private async makeLink(outer: Slot, inner: Slot): Promise<Link> {
    const scope = new AssetScope();
    const wood = await scope.textures('dark_wood');
    const { gate } = outer.world;
    const { dome } = inner.world;
    const globe = new Globe(
      this.gpu, scope,
      { stand: gate.stand, radius: gate.radius, yaw: gate.yaw ?? 0, inner: dome, innerTarget: this.innerTarget, roomCube: outer.gateCube.texture, engraving: gate.engraving ?? '' },
      wood,
    );
    outer.world.scene.add(globe.group);
    const heights = scope.own(heightTexture((x, z) => inner.world.heightAt(x, z), dome.centre, dome.radius));
    const flakes = new GlobeFlakes(this.gpu.quality.globeFlakes, dome.centre, dome.radius, heights, (p) => inner.world.flakeLight(p));
    inner.world.scene.add(flakes.sprite);

    const rest = new Portal(gate.radius, dome.centre, dome.radius);
    rest.position.copy(globe.portal.position);
    rest.orientation.copy(globe.portal.orientation);
    rest.update();
    const start = rest.poseToInner(outer.world.rail.sample(1, new Pose()), new Pose());
    const end = inner.world.rail.sample(0, new Pose());
    const path = new DivePath(start, end, dome.centre, dome.radius, this.v.set(...CONFIG.dive.impactDir).clone());
    return { outer, inner, scope, globe, flakes, path, rest };
  }

  private dropLink(): void {
    const l = this.link;
    if (!l) return;
    l.outer.world.scene.remove(l.globe.group);
    l.inner.world.scene.remove(l.flakes.sprite);
    l.globe.dispose();
    l.flakes.dispose();
    l.scope.dispose();
    this.link = null;
  }

  private dropSlot(step: number): void {
    const s = this.slots.get(step);
    if (!s) return;
    if (this.link && (this.link.outer === s || this.link.inner === s)) this.dropLink();
    s.world.dispose();
    s.cube.dispose();
    s.gateCube.dispose();
    this.slots.delete(step);
  }

  /** The two worlds that should be loaded for a place on the track. */
  private wanted(place: Place): [number, number] {
    if (place.phase === 'dive') return [place.step, place.step + 1];
    // just after a dive the world behind stays loaded, so you can turn round and go back out
    const h = CONFIG.journey.handover;
    const back = place.step > 0 && (place.t < h * 0.5 || (place.t < h && this.slots.has(place.step - 1)) || (place.t < h && this.journey.heading < 0));
    return back ? [place.step - 1, place.step] : [place.step, place.step + 1];
  }

  /** Loads and frees worlds in the background until the wanted pair is ready. */
  private async stream(): Promise<void> {
    if (this.loading !== null) return;
    const [a, b] = this.wanted(this.place);
    if (this.link && this.link.outer.step === a && this.link.inner.step === b) return;
    this.loading = a;
    try {
      for (const step of [...this.slots.keys()]) if (step !== a && step !== b) this.dropSlot(step);
      const first = this.place.step === b ? [b, a] : [a, b];
      for (const step of first) if (!this.slots.has(step)) this.slots.set(step, await this.loadSlot(step));
      this.dropLink();
      this.link = await this.makeLink(this.slots.get(a)!, this.slots.get(b)!);
    } finally {
      this.loading = null;
    }
  }

  /** Loads everything the first picture needs. */
  async start(): Promise<void> {
    this.place = this.journey.locate();
    await this.stream();
  }

  /** Jumps to a place (used by tests, shared links and the shelf). */
  async seek(place: Place): Promise<void> {
    while (this.loading !== null) await pause();
    this.journey.position = this.journey.positionOf({ ...place, t: Math.min(place.t, 0.999) });
    this.journey.velocity = 0;
    this.place = this.journey.locate();
    await this.stream();
    this.lens.resetMotion();
    this.focus = 0;
  }

  // ---------------------------------------------------------------- input

  get globe(): Globe | null {
    return this.place.phase === 'world' && this.link && this.link.outer.step === this.place.step ? this.link.globe : null;
  }
  get world(): World | null {
    return this.slots.get(this.mainStep)?.world ?? null;
  }

  /** Is this screen point on the globe, and is the globe big enough to hold? */
  overGlobe(x: number, y: number): boolean {
    const g = this.globe;
    if (!g) return false;
    const d = this.outerPose.pos.distanceTo(g.portal.position);
    const pixels = (g.portal.outerRadius / d / Math.tan((this.camera.fov * Math.PI) / 360)) * (this.css.h / 2);
    if (pixels < 26) return false;
    this.v.copy(g.portal.position).project(this.camera);
    if (this.v.z > 1 || this.v.z < 0) return false;
    const px = (this.v.x * 0.5 + 0.5) * this.css.w;
    const py = (0.5 - this.v.y * 0.5) * this.css.h;
    return Math.hypot(x - px, (y - py) * 0.86 - pixels * 0.16) < pixels * 1.2;
  }

  dragGlobe(dx: number, dy: number): void {
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.outerPose.quat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.outerPose.quat);
    this.globe?.drag(dx, dy, right, up);
  }

  look(dx: number, dy: number): void {
    const c = CONFIG.camera;
    const k = (0.0032 * this.camera.fov) / 45;
    this.yaw.target = clamp(this.yaw.target + dx * k, -c.lookYaw, c.lookYaw);
    this.pitch.target = clamp(this.pitch.target + dy * k, -c.lookPitch, c.lookPitch);
  }

  tap(x: number, y: number): boolean {
    const world = this.world;
    return world?.tap?.({ x: (x / this.css.w) * 2 - 1, y: 1 - (y / this.css.h) * 2, camera: this.camera, aspect: this.css.w / this.css.h }) ?? false;
  }

  // ---------------------------------------------------------------- frame

  resize(w: number, h: number): void {
    this.css = { w, h };
    const size = this.gpu.resize(w, h);
    if (size.equals(this.size)) return;
    this.size = size;
    this.main.setSize(size.x, size.y);
    this.innerTarget.setSize(size.x, size.y);
    this.lens.setSize(size);
  }

  /** Portrait screens get a wider lens, so the subject still fits. */
  private fitFov(fov: number): number {
    const aspect = this.css.w / this.css.h;
    const widen = clamp(1.12 / aspect, 1, 1.75);
    return (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * widen) * 180) / Math.PI;
  }

  private applyCamera(cam: THREE.PerspectiveCamera, p: Pose, near: number, far: number): void {
    cam.position.copy(p.pos);
    cam.quaternion.copy(p.quat);
    cam.fov = this.fitFov(p.fov);
    cam.aspect = this.size.x / this.size.y;
    cam.near = near;
    cam.far = far;
    prepareCamera(cam, this.gpu.renderer);
  }

  /** Adds free look and the slight sway of a hand-held camera. */
  private humanise(p: Pose, freedom: number): void {
    const c = CONFIG.camera;
    const t = this.time * c.driftRate;
    const drift = c.drift * (this.reducedMotion ? 0.25 : 1);
    this.e.set(
      this.pitch.value * freedom + (noise1(t, 1) + 0.4 * noise1(t * 3.1, 2)) * drift,
      this.yaw.value * freedom + (noise1(t * 0.9, 3) + 0.4 * noise1(t * 2.7, 4)) * drift,
      noise1(t * 0.7, 5) * drift * 0.7,
      'YXZ',
    );
    p.quat.multiply(this.q.setFromEuler(this.e));
  }

  frame(dt: number): void {
    const { renderer } = this.gpu;
    renderer.info.reset();
    this.time += dt;

    // where are we on the track?
    const [a, b] = this.wanted(this.place);
    const ready = this.link !== null && this.link.outer.step === a && this.link.inner.step === b;
    const min = this.journey.positionOf({ step: ready ? a : this.place.step, phase: 'world', t: 0 });
    const max = ready ? this.journey.positionOf({ step: b, phase: 'world', t: 0.999 }) : this.journey.positionOf({ step: this.place.step, phase: 'world', t: 1 }) - 0.01;
    this.journey.step(dt, { min: Math.max(0, min), max });
    this.place = this.journey.locate();
    void this.stream();

    const { place, link } = this;
    const diving = place.phase === 'dive' && link !== null && link.outer.step === place.step;
    this.dive = diveState(diving ? place.t : 0);
    const d = this.dive;
    const simDt = dt * (diving ? d.timeScale : 1);

    // free look relaxes back to the track while you travel
    const moving = Math.min(1, Math.abs(this.journey.velocity));
    this.yaw.target = damp(this.yaw.target, 0, CONFIG.camera.lookReturn * moving + (diving ? 2.5 : 0), dt);
    this.pitch.target = damp(this.pitch.target, 0, CONFIG.camera.lookReturn * moving + (diving ? 2.5 : 0), dt);
    this.yaw.step(dt);
    this.pitch.step(dt);

    // the globe moves first, because the inner camera hangs on it
    if (link) {
      link.globe.update(dt, diving ? smoothstep(0, 0.2, place.t) : 0);
      if (link.outer.step === place.step) this.storm = Math.max(0.12, link.globe.energy);
    }

    // camera poses in both worlds
    let mainStep = place.step;
    if (diving) {
      link.path.sample(place.t, this.scratch);
      if (!this.reducedMotion && d.impact > 0) {
        const k = d.impact * 0.01;
        this.e.set(noise1(this.time * 31, 7) * k, noise1(this.time * 29, 8) * k, noise1(this.time * 23, 9) * k * 1.5);
        this.scratch.quat.multiply(this.q.setFromEuler(this.e));
      }
      link.rest.poseToOuter(this.scratch, this.outerPose);
      this.humanise(this.outerPose, 1);
      link.globe.portal.poseToInner(this.outerPose, this.innerPose);
      const { centre, radius } = link.inner.world.dome;
      if (this.innerPose.pos.distanceTo(centre) < radius * 1.006 || place.t > CONFIG.dive.slowEnd) mainStep = place.step + 1;
    } else {
      const slot = this.slots.get(place.step);
      if (!slot) return;
      slot.world.rail.sample(place.t, this.outerPose);
      this.humanise(this.outerPose, 1);
      if (this.inspect) {
        this.outerPose.pos.set(...this.inspect.pos);
        lookQuat(this.outerPose.pos, this.v.set(...this.inspect.look), this.outerPose.quat);
        this.outerPose.fov = this.inspect.fov;
      }
      if (link && link.outer.step === place.step) link.globe.portal.poseToInner(this.outerPose, this.innerPose);
    }
    const crossed = mainStep !== place.step;

    // at the swap the units change; translate last frame's camera so motion blur carries on smoothly
    if (mainStep !== this.mainStep) {
      if (link && link.outer.step === Math.min(mainStep, this.mainStep) && Math.abs(mainStep - this.mainStep) === 1) {
        this.m.copy(this.lens.lastViewProjection).multiply(mainStep > this.mainStep ? link.globe.portal.toOuter : link.globe.portal.toInner);
        this.lens.resetMotion(this.m.clone());
      } else this.lens.resetMotion();
      this.mainStep = mainStep;
    }
    const mainSlot = this.slots.get(mainStep)!;
    if (this.entered !== mainStep) {
      this.slots.get(this.entered)?.world.exit();
      mainSlot.world.enter();
      this.entered = mainStep;
      this.onChange(mainSlot.world.id, place.phase);
    }

    // update worlds
    const mainPose = crossed ? this.innerPose : this.outerPose;
    if (link) {
      const g = link.globe;
      const nested = !crossed && link.outer.step === mainStep;
      link.inner.world.update({ dt, simDt, time: this.time, pose: link.outer.step === place.step ? this.innerPose : mainPose, presence: link.inner.step === mainStep ? 1 : d.presence, t: 0, storm: this.storm });
      if (nested || crossed) {
        const f = link.flakes;
        f.spin.value.copy(g.localSpin);
        f.down.value.copy(g.localDown);
        f.slosh.value.copy(g.localSlosh);
        f.energy.value = 0.02 + g.energy;
        f.opacity.value = 1 - smoothstep(0.35, 1, d.presence);
        f.size.value = lerp(1, 0.25, d.presence);
        f.sprite.visible = f.opacity.value > 0.01;
        if (f.sprite.visible) f.update(renderer, simDt, this.time);
      } else link.flakes.sprite.visible = false;
      g.group.visible = !crossed;
      g.hole.visible = nested && d.open > 0;
      g.glass.visible = !g.hole.visible;
    }
    if (!link || link.inner !== mainSlot || !diving) {
      if (!(link && link.inner === mainSlot && place.phase === 'dive'))
        mainSlot.world.update({ dt, simDt, time: this.time, pose: mainPose, presence: 1, t: place.phase === 'world' ? place.t : 1, storm: this.storm });
    }

    // draw the inner world for the glass
    const scene = mainSlot.world.scene;
    if (link && link.outer === mainSlot) {
      const R = link.inner.world.dome.radius;
      const away = this.innerPose.pos.distanceTo(link.inner.world.dome.centre);
      this.applyCamera(this.innerCamera, this.innerPose, Math.max(0.05, (away - R) * 0.6), away + R * 1.2 + 1500 * d.presence);
      link.globe.optics.open.value = d.open;
      link.globe.optics.update(link.globe.portal, this.innerCamera);
      renderer.setRenderTarget(this.innerTarget);
      renderer.render(link.inner.world.scene, this.innerCamera);
    }

    // draw the world we are in
    const near = !crossed && link && link.outer === mainSlot ? clamp((this.outerPose.pos.distanceTo(link.globe.portal.position) - link.globe.portal.outerRadius) * 0.4, 0.00004, 0.05) : 0.05;
    this.applyCamera(this.camera, mainPose, near, mainSlot.world.dome.radius < 5 ? 40 : 1500);
    renderer.setRenderTarget(this.main);
    renderer.render(scene, this.camera);

    this.applyLook(dt, mainSlot, crossed, diving);
    this.lens.render(this.camera, this.time);
    this.stats.calls = renderer.info.render.drawCalls;
    this.stats.triangles = renderer.info.render.triangles;
  }

  /** Exposure, focus and colour, blended from one world to the next like a camera operator would. */
  private applyLook(dt: number, slot: Slot, crossed: boolean, diving: boolean): void {
    const { lens, link, dive: d } = this;
    const here = slot.world.look;
    let look = here;
    if (diving && link) {
      const x = link.outer.world.look;
      const y = link.inner.world.look;
      const k = smoothstep(0, 1, d.presence);
      look = {
        exposure: lerp(x.exposure, y.exposure, k),
        aperture: lerp(x.aperture, y.aperture, k),
        saturation: lerp(x.saturation, y.saturation, k),
        tint: [lerp(x.tint[0], y.tint[0], k), lerp(x.tint[1], y.tint[1], k), lerp(x.tint[2], y.tint[2], k)],
      };
    }
    this.grade = look;
    lens.exposure.value = this.grade.exposure;
    lens.saturation.value = look.saturation;
    lens.tint.value.setRGB(...(look.tint as [number, number, number]));

    // focus: on the globe while it is near, otherwise the middle distance
    let target = slot.world.dome.radius < 5 ? 0.7 : 14;
    let aperture = look.aperture;
    if (link && link.outer === slot) {
      const dist = this.outerPose.pos.distanceTo(link.globe.portal.position);
      const near = smoothstep(link.globe.portal.outerRadius * 40, link.globe.portal.outerRadius * 14, dist);
      target = lerp(target, Math.max(dist - link.globe.portal.outerRadius * 0.85, 0.0002), near);
    }
    if (crossed) aperture *= 0.5;
    this.focus = this.focus === 0 || diving ? target : damp(this.focus, target, 3.2, dt);
    lens.focus.value = this.focus;
    lens.aperture.value = aperture;
    lens.shutter.value = this.reducedMotion ? 0 : CONFIG.post.shutter;
  }

  /** Names of the loaded worlds, for the memory check in tests. */
  get loaded(): string[] {
    return [...this.slots.values()].map((s) => `${s.step}:${s.world.id}`);
  }
  get busy(): boolean {
    return this.loading !== null;
  }
}
