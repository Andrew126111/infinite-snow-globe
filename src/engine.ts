import * as THREE from 'three/webgpu';
import { CONFIG } from './config';
import { type Gpu, prepareCamera } from './core/gpu';
import { breathe, nextFrame, setSlice } from './core/slices';
import { Journey, type Place } from './core/journey';
import { steadyLights } from './core/steady';
import { clamp, damp, lerp, lookQuat, noise1, Pose, pullFocus, smoothstep, Spring } from './core/math';
import { Portal } from './core/portal';
import { DivePath, diveState, type DiveState } from './globe/dive';
import { GlobeFlakes, heightTexture } from './globe/flakes';
import { Bubble } from './globe/bubble';
import { type Gate, Globe } from './globe/globe';
import { Shards, ShardUniforms } from './globe/shards';
import { AssetScope, disposeTree, setUploader } from './materials/assets';
import { Lens } from './post/lens';
import type { GlobeCard } from './share/link';
import { Postcard } from './globe/postcard';
import type { GlobeAudio } from './audio/audio';
import { HAND_DIRECTION } from './worlds/giant';
import type { Look, Tap, World, WorldId } from './worlds/types';

/** One loaded world. */
interface Slot {
  step: number;
  world: World;
  /** the world's surroundings, photographed once: reflections on glass and shards, and the "giant room" in the sky */
  cube: THREE.CubeRenderTarget;
  /** the same from where the next globe stands */
  gateCube: THREE.CubeRenderTarget;
  /** a globe full of whirling snow that stands in until the next world is ready */
  standIn: { globe: Globe; scope: AssetScope } | null;
  /** surroundings of the globe this world sits in; outlives the world outside, because it stays in the sky */
  sky: THREE.CubeRenderTarget | null;
}

/** The glass between two loaded worlds. */
interface Link {
  outer: Slot;
  inner: Slot;
  scope: AssetScope;
  globe: Gate;
  flakes: GlobeFlakes;
  path: DivePath;
  shardState: ShardUniforms;
  /** broken glass drawn while the camera is still outside, and once it is inside */
  outerShards: Shards;
  innerShards: Shards;
  /** the portal with the globe standing still, used to plan the camera path */
  rest: Portal;
  card: Postcard | null;
}

export interface WorldSpec {
  id: WorldId;
  make: () => World;
  /** how long its track takes at normal speed */
  seconds: number;
  /** words on the brass plate of the globe it is in */
  engraving: string;
  /** name of the place, also on the plate and on its postcard */
  title?: string;
}

export interface EngineOptions {
  worlds: WorldSpec[];
  card: GlobeCard | null;
  reducedMotion: boolean;
  audio: GlobeAudio;
}

/** Weather when nobody shakes anything. */
const CALM = 0.12;
/** How long the giant hand takes to come, shake and leave. */
const QUAKE = 6;


/** How many shadow casters are prepared in one go while a world loads. */
const SHADOWS_AT_ONCE = 8;

/**
 * Runs the endless shot: keeps the right two worlds loaded, moves the camera along the track,
 * draws the inner world for the glass, then the world you are in, then the lens.
 */
export class Engine {
  readonly journey: Journey;
  reducedMotion: boolean;
  place: Place = { step: 0, phase: 'world', t: 0 };
  dive: DiveState = diveState(0);
  /** weather in the world you are in, and in the globe in front of you */
  storm = CALM;
  private stir = CALM;
  /** seconds since the giant hand was called */
  private quake = 99;
  time = 0;
  onChange: (id: WorldId, phase: Place['phase']) => void = () => {};

  private readonly slots = new Map<number, Slot>();
  private link: Link | null = null;
  private loading: number | null = null;
  private main: THREE.RenderTarget;
  private innerTarget: THREE.RenderTarget;
  /** stands in where a globe has nothing to show yet; it must not sample a texture that is being drawn */
  private blank: THREE.RenderTarget;
  private lens: Lens;
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1200);
  private readonly innerCamera = new THREE.PerspectiveCamera(40, 1, 0.05, 1500);
  private size = new THREE.Vector2(1, 1);
  private css = { w: 1, h: 1 };

  private readonly yaw = new Spring(0, CONFIG.camera.lookStiffness, 9);
  private readonly pitch = new Spring(0, CONFIG.camera.lookStiffness, 9);
  private readonly outerPose = new Pose();
  private readonly innerPose = new Pose();
  /** where the inner world is photographed from for the glass; see `behindGlass` */
  private readonly glassPose = new Pose();
  private readonly scratch = new Pose();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  private readonly ray = new THREE.Raycaster();
  private readonly at = new THREE.Vector2();
  /** somebody picked up the postcard of this place */
  onPostcard: (id: WorldId) => void = () => {};
  /** step of the world that is currently drawn directly */
  private mainStep = 0;
  private entered = -1;
  private grade: Look = { exposure: 1, aperture: 1, saturation: 1, tint: [1, 1, 1] };
  private focus = 0.5;
  /** fixed camera for inspecting a scene while building it */
  inspect: { pos: [number, number, number]; look: [number, number, number]; fov: number } | null = null;
  /** holds the journey still, for screenshots */
  frozen = false;
  stats = { calls: 0, triangles: 0, frameMs: 0 };

  constructor(
    readonly gpu: Gpu,
    private readonly o: EngineOptions,
  ) {
    this.reducedMotion = o.reducedMotion;
    this.journey = new Journey(o.worlds.map((w) => w.seconds));
    this.main = gpu.target(new THREE.Vector2(4, 4));
    this.innerTarget = gpu.target(new THREE.Vector2(4, 4));
    this.blank = gpu.target(new THREE.Vector2(4, 4));
    this.lens = new Lens(gpu, this.main);
    gpu.renderer.setClearColor(0x000000, 0);
    setUploader((t) => gpu.renderer.initTexture(t));
  }

  private spec(step: number): WorldSpec {
    const n = this.o.worlds.length;
    return this.o.worlds[((step % n) + n) % n]!;
  }

  /** What the plate of the globe standing in a world says. */
  private engraving(step: number): string {
    const next = this.spec(step + 1);
    const { card } = this.o;
    return card?.name && card.world === next.id ? `For ${card.name}` : next.engraving;
  }

  // ---------------------------------------------------------------- loading

  private async loadSlot(step: number): Promise<Slot> {
    const world = this.spec(step).make();
    await world.preload({ gpu: this.gpu, card: this.o.card, reducedMotion: this.reducedMotion, breathe });
    await breathe();
    const { renderer } = this.gpu;
    const rail0 = world.rail.sample(0, new Pose());
    rail0.pos.copy(world.probe);
    world.update({ dt: 0, simDt: 0, time: this.time, pose: rail0, presence: 1, t: 0, storm: 0.12, calm: this.reducedMotion });
    steadyLights(world.scene);
    const photograph = async (from: THREE.Vector3): Promise<THREE.CubeRenderTarget> => {
      const cube = new THREE.CubeRenderTarget(this.gpu.level === 'low' ? 256 : 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      const cam = new THREE.CubeCamera(0.02, 900, cube);
      cam.position.copy(from);
      // Build the shaders in the background first, so drawing the cube does not freeze the shot.
      await this.compile(world.scene, cam.children[0] as THREE.PerspectiveCamera);
      if (from === world.probe) await this.compileShadows(world.scene, cube);
      await nextFrame();
      cam.update(renderer, world.scene);
      return cube;
    };
    const cube = await photograph(world.probe);
    const gateCube = world.gateProbe ? await photograph(world.gateProbe) : cube;
    const slot: Slot = { step, world, cube, gateCube, standIn: null, sky: null };
    world.cue = (name, at, strength) => this.hear(slot, name, at, strength);
    if (world.gate.kind === 'globe') {
      const scope = new AssetScope();
      const { gate } = world;
      const globe = new Globe(
        scope,
        { stand: gate.stand, radius: gate.radius, yaw: gate.yaw ?? 0, inner: { centre: new THREE.Vector3(), radius: 1 }, innerTarget: this.blank, roomCube: gateCube.texture, engraving: this.engraving(step), title: this.spec(step + 1).title },
        await scope.textures('dark_wood'),
      );
      globe.optics.veil.value = 1;
      world.scene.add(globe.group);
      slot.standIn = { globe, scope };
    }
    // The photographs are not multisampled and the screen is, and that needs its own set of pipelines.
    // Without this they are all built at once, at the moment the world first shows: in the middle of the dive.
    if (this.slots.size > 0) await this.compile(world.scene, this.warmCamera(), world.scene, this.main);
    return slot;
  }

  private async makeLink(outer: Slot, inner: Slot): Promise<Link> {
    const scope = new AssetScope();
    const wood = await scope.textures('dark_wood');
    const { gate } = outer.world;
    const { dome } = inner.world;
    const options = { stand: gate.stand, radius: gate.radius, yaw: gate.yaw ?? 0, inner: dome, innerTarget: this.innerTarget, roomCube: outer.gateCube.texture, engraving: this.engraving(outer.step), title: this.spec(outer.step + 1).title };
    const water = gate.kind === 'bubble';
    const globe: Gate = water ? new Bubble(options) : new Globe(scope, options, wood);
    globe.optics.veil.value = water ? 0 : 1;
    globe.optics.liquid.value.set(...(inner.world.liquid ?? [1, 1, 1, 0]));
    if (!inner.sky) {
      inner.sky = outer.cube;
      inner.world.giant?.setRoom(outer.cube.texture);
    }
    const heights = scope.own(heightTexture((x, z) => inner.world.heightAt(x, z), dome.centre, dome.radius));
    const flakes = new GlobeFlakes(water ? 64 : this.gpu.quality.globeFlakes, dome.centre, dome.radius, heights, (p) => inner.world.flakeLight(p));
    if (!water) inner.world.scene.add(flakes.sprite);

    const rest = new Portal(gate.radius, dome.centre, dome.radius);
    rest.position.copy(globe.portal.position);
    rest.orientation.copy(globe.portal.orientation);
    rest.update();
    const start = rest.poseToInner(outer.world.rail.sample(1, new Pose()), new Pose());
    const end = inner.world.rail.sample(0, new Pose());
    const path = new DivePath(start, end, dome.centre, dome.radius, this.v.set(...CONFIG.dive.impactDir).clone());

    const shardState = new ShardUniforms();
    shardState.impact.value.copy(path.impact);
    const outerShards = new Shards(shardState, this.gpu.quality.shards, gate.radius, inner.cube.texture, globe.optics, undefined, water);
    const innerShards = new Shards(shardState, this.gpu.quality.shards, dome.radius, inner.cube.texture, null, outerShards.pieces, water);
    globe.group.add(...outerShards.parts);
    for (const part of innerShards.parts) part.position.copy(dome.centre);
    inner.world.scene.add(...innerShards.parts);
    await this.warm(outer, inner, [outerShards, innerShards], globe, flakes.sprite);
    const next = this.spec(outer.step + 1);
    let card: Postcard | null = null;
    if (next.title && !water) {
      card = new Postcard(scope, next.id, next.title, gate.stand, gate.radius, outer.world.rail.sample(1, new Pose()).pos, outer.world.cardSpot);
      outer.world.scene.add(card.group);
      card.group.visible = false; // until its shaders are ready
      await breathe();
      await this.compile(card.group, this.warmCamera(), outer.world.scene, this.main);
      card.group.visible = true;
    }
    // swap the stand-in for the real globe; both are full of the same blizzard at this moment
    outer.world.scene.add(globe.group);
    if (outer.standIn) outer.standIn.globe.group.visible = false;
    return { outer, inner, scope, globe, flakes, path, rest, shardState, outerShards, innerShards, card };
  }

  /** Builds shaders object by object, so frames keep coming in between. */
  private async compile(root: THREE.Object3D, cam: THREE.PerspectiveCamera, scene = root as THREE.Scene, target: THREE.RenderTarget | null = null): Promise<void> {
    const { renderer } = this.gpu;
    const parts: THREE.Object3D[] = [];
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) parts.push(o);
    });
    for (const o of parts) {
      // show it for the instant this takes, wherever it is; no frame is drawn before it is put back
      const { frustumCulled, visible } = o;
      o.frustumCulled = false;
      o.visible = true;
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      const done = renderer.compileAsync(o, cam, scene);
      renderer.setRenderTarget(before);
      Object.assign(o, { frustumCulled, visible });
      await done;
      await breathe();
    }
  }

  private warmCamera(): THREE.PerspectiveCamera {
    const cam = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
    prepareCamera(cam, this.gpu.renderer);
    return cam;
  }

  /**
   * Draws everything that throws a shadow into the shadow maps, a few things per frame, so that the
   * first real picture does not have to prepare hundreds of them at once. Nothing is hidden or culled
   * here: what the light cannot see now would otherwise stutter when you get there.
   */
  private async compileShadows(scene: THREE.Scene, target: THREE.CubeRenderTarget): Promise<void> {
    const lights: THREE.Light[] = [];
    const lamps: THREE.DirectionalLight[] = [];
    const casters: THREE.Mesh[] = [];
    // A shadow is only drawn for something that is lit by its lamp, so take one thing for every set of lamps.
    const receivers = new Map<unknown, THREE.Mesh>();
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if ((o as THREE.Light).isLight) lights.push(o as THREE.Light);
      if ((o as THREE.Light).isLight && o.castShadow) lamps.push(o as THREE.DirectionalLight);
      if (!mesh.isMesh) return;
      if (mesh.castShadow) casters.push(mesh);
      const material = mesh.material as THREE.NodeMaterial;
      if (mesh.receiveShadow && material.lights && !receivers.has(material.lightsNode)) receivers.set(material.lightsNode, mesh);
    });
    if (!receivers.size || !casters.length || !lamps.length) return;
    const { renderer } = this.gpu;
    const ONLY = 30; // a layer with nothing but the receivers on it
    for (let i = 0; i < casters.length; i += SHADOWS_AT_ONCE) {
      await breathe();
      const batch = new Set(casters.slice(i, i + SHADOWS_AT_ONCE));
      const show = new Set([...batch, ...receivers.values()]);
      const kept = [...show].map((m) => [m, m.visible, m.frustumCulled] as const);
      const masks = lamps.map((l) => l.shadow.camera.layers.mask);
      for (const m of casters) m.castShadow = batch.has(m);
      for (const m of show) {
        m.visible = true;
        m.frustumCulled = false;
      }
      for (const m of receivers.values()) m.layers.enable(ONLY);
      for (const l of lights) l.layers.enable(ONLY); // all of them, they are part of the shader
      for (const l of lamps) {
        l.shadow.camera.layers.mask = 0b11; // its own choice; otherwise it copies the camera's
        l.shadow.needsUpdate = true; // also for lamps that draw their shadow only once
      }
      const cam = this.warmCamera(); // a new one each time: shadows are drawn once per camera and frame
      cam.layers.set(ONLY);
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(target, 0);
      renderer.render(scene, cam);
      renderer.setRenderTarget(before);
      // back to how it was before the next frame is drawn
      for (const m of casters) m.castShadow = true;
      for (const [m, visible, frustumCulled] of kept) Object.assign(m, { visible, frustumCulled });
      for (const m of receivers.values()) m.layers.disable(ONLY);
      for (const l of lights) l.layers.disable(ONLY);
      lamps.forEach((l, k) => {
        l.shadow.camera.layers.mask = masks[k]!;
        l.shadow.needsUpdate = true; // the real one, with everything in it
      });
    }
  }

  /** Builds the dive's shaders ahead of time; compiling them at the moment of impact would stutter. */
  private async warm(outer: Slot, inner: Slot, shards: Shards[], globe: Gate, flakes: THREE.Object3D): Promise<void> {
    const cam = this.warmCamera();
    await this.compile(globe.group, cam, outer.world.scene, this.main);
    for (const part of [...shards[1]!.parts, flakes]) await this.compile(part, cam, inner.world.scene, this.main);
  }

  private dropLink(): void {
    const l = this.link;
    if (!l) return;
    l.outer.world.scene.remove(l.globe.group);
    if (l.outer.standIn) l.outer.standIn.globe.group.visible = true;
    l.inner.world.scene.remove(l.flakes.sprite, ...l.innerShards.parts);
    l.outerShards.dispose();
    l.innerShards.dispose();
    l.globe.dispose();
    l.flakes.dispose();
    l.card?.dispose();
    l.scope.dispose();
    this.link = null;
  }

  private dropSlot(step: number): void {
    const s = this.slots.get(step);
    if (!s) return;
    if (this.link && (this.link.outer === s || this.link.inner === s)) this.dropLink();
    if (s.standIn) {
      s.world.scene.remove(s.standIn.globe.group);
      disposeTree(s.standIn.globe.group);
      s.standIn.scope.dispose();
    }
    s.world.dispose();
    this.slots.delete(step);
    const used = new Set([...this.slots.values()].flatMap((o) => [o.cube, o.gateCube, o.sky]));
    for (const cube of new Set([s.cube, s.gateCube, s.sky])) if (cube && !used.has(cube)) cube.dispose();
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
      for (const step of [...this.slots.keys()])
        if (step !== a && step !== b) {
          this.dropSlot(step);
          await nextFrame(); // freeing a world and starting the next one in the same frame would show
        }
      const first = this.place.step === b ? [b, a] : [a, b];
      for (const step of first) if (!this.slots.has(step)) this.slots.set(step, await this.loadSlot(step));
      this.dropLink();
      this.link = await this.makeLink(this.slots.get(a)!, this.slots.get(b)!);
    } finally {
      this.loading = null;
    }
  }

  /**
   * Loads only the world you start in. The globe on its desk is still a blizzard at that point;
   * frame() keeps streaming the next world, and the snow settles once it has arrived.
   */
  async start(): Promise<void> {
    this.place = this.journey.locate();
    const { step } = this.place;
    this.loading = step;
    this.slots.set(step, await this.loadSlot(step));
    this.loading = null;
    setSlice(5);
  }

  /** Jumps to a place (used by tests, shared links and the shelf). */
  async seek(place: Place): Promise<void> {
    while (this.loading !== null) await nextFrame();
    this.journey.position = this.journey.positionOf({ ...place, t: Math.min(place.t, 0.999) });
    this.journey.velocity = 0;
    this.place = this.journey.locate();
    await this.stream();
    this.lens.resetMotion();
    this.focus = 0;
  }

  /** the place inside the globe in front of you */
  get next(): WorldId {
    return this.spec(this.place.step + 1).id;
  }

  /** on the way to another place, in the dark */
  jumping = false;

  /** Fades out, travels on to the next time this place comes by, and fades in again. */
  async jump(id: WorldId): Promise<void> {
    if (this.jumping) return;
    const n = this.o.worlds.length;
    const ahead = Array.from({ length: n }, (_, i) => i).find((i) => this.spec(this.place.step + i).id === id);
    if (ahead === undefined) return;
    this.jumping = this.frozen = true;
    const fade = this.lens.fade;
    const to = async (goal: number): Promise<void> => {
      const from = fade.value as number;
      const start = performance.now();
      for (let k = 0; k < 1; ) {
        await nextFrame();
        k = Math.min(1, (performance.now() - start) / 450);
        fade.value = lerp(from, goal, k);
      }
    };
    await to(0);
    try {
      await this.seek({ step: this.place.step + ahead, phase: 'world', t: 0 });
    } finally {
      this.frozen = false;
      await to(1);
      this.jumping = false;
    }
  }

  // ---------------------------------------------------------------- input

  get globe(): Gate | null {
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
    const k = clamp(900 / Math.min(this.css.w, this.css.h), 1, 2.4); // a thumb on a phone has less room
    this.globe?.drag(dx * k, dy * k, right, up);
  }

  look(dx: number, dy: number): void {
    const c = CONFIG.camera;
    const k = (0.0032 * this.camera.fov) / 45;
    this.yaw.target = clamp(this.yaw.target + dx * k, -c.lookYaw, c.lookYaw);
    this.pitch.target = clamp(this.pitch.target + dy * k, -c.lookPitch, c.lookPitch);
  }

  private tapAt(x: number, y: number): Tap {
    return { x: (x / this.css.w) * 2 - 1, y: 1 - (y / this.css.h) * 2, camera: this.camera, aspect: this.css.w / this.css.h };
  }

  /** Your giant hand follows your pointer. */
  point(x: number, y: number): void {
    const g = this.world?.giant;
    if (g) g.pointer.set((x / this.css.w) * 2 - 1, 1 - (y / this.css.h) * 2);
  }

  /** What would a click here do? Used for the cursor. */
  /** The postcard under this screen point, if there is one. */
  postcardAt(x: number, y: number): WorldId | null {
    const card = this.place.phase === 'world' && this.link?.outer.step === this.place.step ? this.link.card : null;
    if (!card) return null;
    this.ray.setFromCamera(this.at.set((x / this.css.w) * 2 - 1, 1 - (y / this.css.h) * 2), this.camera);
    return card.hit(this.ray) ? card.id : null;
  }
  hover(x: number, y: number): 'globe' | 'touch' | 'look' {
    if (this.postcardAt(x, y)) return 'touch';
    if (this.overGlobe(x, y)) return 'globe';
    return this.place.phase === 'world' && this.world?.touchable?.(this.tapAt(x, y)) ? 'touch' : 'look';
  }

  /** Shakes the globe in front of you, or when you are inside one, calls your own giant hand to do it. */
  shake(): void {
    const world = this.world;
    if (this.place.phase !== 'world') return;
    const g = this.globe;
    const close = g && this.outerPose.pos.distanceTo(g.portal.position) < g.portal.outerRadius * 14;
    if (g && (close || !world?.giant)) g.jolt();
    else if (world?.giant && this.quake > QUAKE) this.quake = 0;
  }

  /** The hand closes around the sky, tips the world a few times and lets go. */
  private shakeWorld(dt: number, world: World): void {
    const { giant } = world;
    if (!giant || this.quake > QUAKE) return;
    this.quake += dt;
    const a = this.quake;
    giant.grip = smoothstep(0.5, 1.35, a) * (1 - smoothstep(4.1, 5.2, a));
    // look up at it while it comes, look back down when the storm breaks loose
    this.v.copy(this.outerPose.pos).addScaledVector(HAND_DIRECTION, 50);
    const up = smoothstep(0, 1.1, a) * (1 - smoothstep(3.6, 5.6, a)) * (this.reducedMotion ? 0.35 : 0.72);
    this.outerPose.quat.slerp(lookQuat(this.outerPose.pos, this.v, this.q), up);
    const power = smoothstep(1.4, 1.8, a) * (1 - smoothstep(3.2, 4.2, a));
    const k = power * (this.reducedMotion ? 0.12 : 1);
    this.e.set(Math.sin(a * 6.1 + 1) * 0.05 * k, Math.sin(a * 4.3) * 0.045 * k, Math.sin((a - 1.4) * 7.6) * 0.17 * k);
    this.outerPose.quat.multiply(this.q.setFromEuler(this.e));
    this.storm = Math.min(1.5, this.storm + power * dt * 0.95);
    if (a > 1.35 && a - dt <= 1.35) this.o.audio.thump(0.9);
    this.shaking = power;
  }
  private shaking = 0;

  // ---------------------------------------------------------------- sound

  private hear(slot: Slot, name: string, at?: THREE.Vector3, strength = 1): void {
    if (slot.step !== this.mainStep) return;
    this.o.audio.cue(name, at ? at.clone().applyMatrix4(this.camera.matrixWorldInverse) : { x: 0, y: 0, z: -1 }, strength);
  }

  private listen(diving: boolean, crossed: boolean, mainSlot: Slot): void {
    const { audio } = this.o;
    const { link, place, dive: d } = this;
    const worlds: Partial<Record<WorldId, number>> = {};
    if (diving && link) {
      const k = smoothstep(CONFIG.dive.impact - 0.01, CONFIG.dive.cross, place.t);
      worlds[link.outer.world.id] = 1 - k;
      // the closer you get to the glass, the more you hear of what is behind it
      worlds[link.inner.world.id] = Math.max(k, 0.3 * smoothstep(0.05, CONFIG.dive.impact, place.t));
      audio.dive(d.crack, d.shardTime, this.journey.velocity >= 0, link.globe.rides);
    } else worlds[mainSlot.world.id] = 1;
    const wind = diving ? smoothstep(CONFIG.dive.slowEnd - 0.04, CONFIG.dive.slowEnd + 0.05, place.t) * (1 - smoothstep(0.9, 1, place.t)) * 1.7 : 0;
    audio.update({ worlds, muffle: d.muffle, timeScale: diving ? d.timeScale : 1, storm: this.storm, speed: Math.max(Math.abs(this.journey.velocity) / CONFIG.journey.maxSpeed, wind) });
    if (!crossed) for (const h of mainSlot.world.hums ?? []) audio.place(h.kind, this.v.copy(h.point).applyMatrix4(this.camera.matrixWorldInverse), h.loud);
    const g = this.globe;
    if (g) {
      if (g.thump > 0) audio.thump(g.thump);
      g.thump = 0;
      audio.slosh(g.energy, g.held ? g.localSpin.length() : 0);
    } else audio.slosh(this.storm, this.quake < QUAKE ? this.shaking * 7 : 0);
  }

  tap(x: number, y: number): boolean {
    const world = this.world;
    if (this.place.phase !== 'world') return false;
    const card = this.postcardAt(x, y);
    if (card) {
      this.onPostcard(card);
      return true;
    }
    if (world?.tap?.(this.tapAt(x, y))) return true;
    // a tap on the open sky calls the hand
    const d = this.v.set((x / this.css.w) * 2 - 1, 1 - (y / this.css.h) * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    if (!world?.giant || d.y < 0.45) return false;
    this.shake();
    return true;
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

  private applyCamera(cam: THREE.PerspectiveCamera, p: Pose, near: number, far: number, fov = this.fitFov(p.fov)): void {
    cam.position.copy(p.pos);
    cam.quaternion.copy(p.quat);
    cam.fov = fov;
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
    const awe = this.place.phase === 'world' ? (this.slots.get(this.place.step)?.world.attention?.weight ?? 0) : 0;
    if (!this.frozen) this.journey.step(dt, { min: Math.max(0, min), max, speed: lerp(CONFIG.journey.maxSpeed, CONFIG.journey.awe, awe) });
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

    for (const s of this.slots.values()) if (s.standIn) s.standIn.globe.optics.time.value = this.time;
    if (link) {
      const o = link.globe.optics;
      o.time.value = this.time;
      if (link.outer.step === place.step) o.veil.value = Math.max(0, (o.veil.value as number) - dt * (diving ? 2 : 0.55));
    }

    // the globe moves first, because the inner camera hangs on it
    if (link) {
      link.globe.update(dt, diving ? smoothstep(0, 0.2, place.t) : 0, diving ? place.t : link.inner.step === place.step ? 1 : 0, link.outer.step === place.step && !diving ? place.t : 1);
      // a shake is remembered long enough to carry through the glass
      this.stir = Math.max(link.outer.step === place.step ? link.globe.energy : 0, CALM + (this.stir - CALM) * Math.exp(-0.05 * dt));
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
      (link.globe.rides ? link.globe.portal : link.rest).poseToOuter(this.scratch, this.outerPose);
      this.humanise(this.outerPose, 1);
      link.globe.portal.poseToInner(this.outerPose, this.innerPose);
      const { centre, radius } = link.inner.world.dome;
      if (this.innerPose.pos.distanceTo(centre) < radius * 1.006 || place.t > CONFIG.dive.slowEnd) mainStep = place.step + 1;
    } else {
      const slot = this.slots.get(place.step);
      if (!slot) return;
      slot.world.rail.sample(place.t, this.outerPose);
      const pull = slot.world.attention;
      if (pull && pull.weight > 0) this.outerPose.quat.slerp(lookQuat(this.outerPose.pos, pull.point, this.q), pull.weight);
      this.shakeWorld(dt, slot.world);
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
    this.storm = CALM + (this.storm - CALM) * Math.exp(-CONFIG.storm.fade * dt);
    if (mainStep !== this.mainStep) {
      if (mainStep > this.mainStep) this.storm = this.stir;
      this.stir = CALM;
      this.quake = 99;
      if (link && link.outer.step === Math.min(mainStep, this.mainStep) && Math.abs(mainStep - this.mainStep) === 1) {
        this.m.copy(this.lens.lastViewProjection).multiply(mainStep > this.mainStep ? link.globe.portal.toOuter : link.globe.portal.toInner);
        this.lens.resetMotion(this.m.clone());
      } else this.lens.resetMotion();
      this.mainStep = mainStep;
      this.o.audio.leave();
    }
    const mainSlot = this.slots.get(mainStep)!;
    if (this.entered !== mainStep) {
      this.slots.get(this.entered)?.world.exit();
      mainSlot.world.enter();
      this.entered = mainStep;
      this.onChange(mainSlot.world.id, place.phase);
    }

    if (link && !crossed && link.outer.step === mainStep) this.behindGlass(link, smoothstep(CONFIG.dive.crackStart, CONFIG.dive.impact - 0.02, diving ? place.t : 0));

    // update worlds
    const mainPose = crossed ? this.innerPose : this.outerPose;
    if (link) {
      const g = link.globe;
      const nested = !crossed && link.outer.step === mainStep;
      link.inner.world.update({ dt, simDt, time: this.time, pose: crossed || link.outer.step !== mainStep ? mainPose : this.glassPose, presence: link.inner.step === mainStep ? 1 : d.presence, t: 0, storm: nested ? this.stir : this.storm, calm: this.reducedMotion });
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
      // whole glass until the first crack, then separate pieces in front of the open hole
      const broken = diving && d.crack > 0;
      g.hole.visible = nested && broken;
      g.glass.visible = nested && (!broken || g.rides);
      link.shardState.time.value = d.shardTime;
      link.shardState.crack.value = d.crack;
      link.shardState.fade.value = 1 - smoothstep(0.86, 1, place.t);
      link.outerShards.setVisible(nested && broken);
      link.innerShards.setVisible(crossed && place.t < 0.999);
    }
    if (!link || link.inner !== mainSlot || !diving) {
      if (!(link && link.inner === mainSlot && place.phase === 'dive'))
        mainSlot.world.update({ dt, simDt, time: this.time, pose: mainPose, presence: 1, t: place.phase === 'world' ? place.t : 1, storm: this.storm, calm: this.reducedMotion });
    }

    // the hand keeps out of the way when something else deserves the sky
    mainSlot.world.giant?.update(dt, crossed ? smoothstep(CONFIG.dive.slowEnd - 0.1, 1, place.t) : 1, this.quake < QUAKE ? 0 : (mainSlot.world.attention?.weight ?? 0));
    if (link && link.inner !== mainSlot) link.inner.world.giant?.update(dt, 0, 0);

    // draw the inner world for the glass
    const scene = mainSlot.world.scene;
    if (link && link.outer === mainSlot) {
      const R = link.inner.world.dome.radius;
      const away = this.glassPose.pos.distanceTo(link.inner.world.dome.centre);
      link.globe.optics.ior.value = link.globe.ior + (link.globe.rides ? 0 : d.bend);
      this.applyCamera(this.innerCamera, this.glassPose, Math.max(0.05, (away - R) * 0.6), away + R * 1.2 + 1500 * d.presence, this.glassPose.fov);
      link.globe.optics.open.value = d.open;
      link.globe.optics.update(link.globe.portal, this.innerCamera);
      // while you walk down a street, the next globe stands unseen in a room far away
      if (diving || this.globeInView(link.globe)) {
        renderer.setRenderTarget(this.innerTarget);
        renderer.render(link.inner.world.scene, this.innerCamera);
      }
    }

    // draw the world we are in
    const near = !crossed && link && link.outer === mainSlot ? clamp((this.outerPose.pos.distanceTo(link.globe.portal.position) - link.globe.portal.outerRadius) * 0.4, 0.00004, 0.05) : 0.05;
    this.applyCamera(this.camera, mainPose, near, mainSlot.world.dome.radius < 5 ? 40 : 1500);
    renderer.setRenderTarget(this.main);
    renderer.render(scene, this.camera);

    this.applyLook(dt, mainSlot, crossed, diving);
    this.lens.render(this.camera, this.time);
    this.listen(diving, crossed, mainSlot);
    this.stats.calls = renderer.info.render.drawCalls;
    this.stats.triangles = renderer.info.render.triangles;
  }

  /** Could the globe cover more than a few pixels of this frame? */
  private globeInView(globe: Gate): boolean {
    const { portal } = globe;
    const eye = this.outerPose;
    const d = eye.pos.distanceTo(portal.position);
    if (d < portal.outerRadius * 4) return true;
    if ((portal.outerRadius / d) * this.css.h < 1.5) return false;
    const ahead = this.v.set(0, 0, -1).applyQuaternion(eye.quat).dot(this.w.copy(portal.position).sub(eye.pos)) / d;
    return Math.acos(clamp(ahead, -1, 1)) < 1.15 + portal.outerRadius / d;
  }

  /**
   * Chooses where to photograph the inner world from.
   *
   * The curved glass bends your view rays, so inside the ball they no longer come from your eye but
   * from a point further back. Taking the picture from that point means the glass shader finds almost
   * everything it looks for, instead of gaps behind buildings, and that the globe fills the picture
   * even when it is small on screen. By the time the glass breaks, the point is your eye again.
   */
  private behindGlass(link: Link, toEye: number): void {
    const { centre, radius } = link.inner.world.dome;
    const eye = this.innerPose;
    const n = link.globe.optics.ior.value as number;
    const away = this.v.copy(eye.pos).sub(centre);
    const gap = Math.max(away.length() / radius - 1, 1e-3);
    // refraction at a single curved surface: n / virtual = 1 / gap - (n - 1)
    const curve = 1 / gap - (n - 1);
    const virtual = curve > n / 5 ? n / curve : 5;
    const back = lerp(virtual, gap, toEye);
    const g = this.glassPose;
    g.pos.copy(centre).addScaledVector(away.normalize(), radius * (1 + back));
    lookQuat(g.pos, centre, g.quat);
    const aspect = this.size.x / this.size.y;
    const half = Math.asin(1 / (1 + back)) * 1.03;
    const ball = half > 1.35 ? 170 : (Math.atan(Math.tan(half) / Math.min(1, aspect)) * 360) / Math.PI;
    const own = this.fitFov(eye.fov);
    // very close up the ball is wider than the view: keep to what the viewer can see
    const close = Math.max(smoothstep(own * 0.75, own * 1.5, ball), toEye);
    g.quat.slerp(eye.quat, close);
    g.fov = lerp(Math.min(ball, own * 1.25), own, close);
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
    let rate = 3.2;
    if (link && link.outer === slot) {
      const dist = this.outerPose.pos.distanceTo(link.globe.portal.position);
      const near = smoothstep(link.globe.portal.outerRadius * 40, link.globe.portal.outerRadius * 14, dist);
      target = pullFocus(target, Math.max(dist - link.globe.portal.outerRadius * 0.85, 0.0002), near);
      aperture *= lerp(1, 0.5, near); // the room behind goes soft, not to mush
      rate = lerp(rate, 12, near);
    }
    const watch = slot.world.attention;
    if (watch && watch.weight > 0) target = lerp(target, this.outerPose.pos.distanceTo(watch.point), watch.weight);
    if (diving && link) {
      // Up to the glass, focus sits on the cracks. The city behind has the depth of the glass it is
      // seen through, so closing the aperture while the glass opens pulls it into focus.
      const u = this.place.t;
      const pull = smoothstep(CONFIG.dive.impact - 0.02, CONFIG.dive.impact + 0.03, u);
      if (crossed) {
        target = link.inner.world.dome.radius * 0.7;
        aperture *= 0.55 * smoothstep(CONFIG.dive.cross - 0.01, CONFIG.dive.cross + 0.06, u);
      } else {
        const gap = this.outerPose.pos.distanceTo(link.globe.portal.position) - link.globe.portal.outerRadius;
        target = lerp(target, Math.max(gap, 0.0002), smoothstep(0.1, 0.3, u));
        aperture *= lerp(1, 0.35, smoothstep(0.1, 0.3, u)) * (1 - pull);
      }
    } else if (crossed) aperture *= 0.5;
    this.focus = this.focus === 0 || diving ? target : 1 / damp(1 / this.focus, 1 / target, rate, dt);
    lens.focus.value = this.focus;
    lens.aperture.value = aperture;
    lens.shutter.value = this.reducedMotion ? 0 : diving ? CONFIG.post.diveShutter : CONFIG.post.shutter;
  }

  /** Names of the loaded worlds, for the memory check in tests. */
  get loaded(): string[] {
    return [...this.slots.values()].map((s) => `${s.step}:${s.world.id}`);
  }
  get busy(): boolean {
    return this.loading !== null;
  }
}
