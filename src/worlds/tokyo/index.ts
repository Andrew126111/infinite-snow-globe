import * as THREE from 'three/webgpu';
import { clamp, Rail, smoothstep } from '../../core/math';
import { type N, mix, positionWorld, smoothstep as sstep, uniform, vec3, vec4 } from '../../core/tsl';
import { AssetScope, disposeTree } from '../../materials/assets';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { nightAmbience } from '../city';
import { Giant } from '../giant';
import { Signs } from '../street/sign';
import type { StreetSpace } from '../street/space';
import type { FrameInfo, SoundCue, Tap, World, WorldContext } from '../types';
import { Snowfall, type Vapour, Vapours } from './air';
import { paintSheet } from './art';
import { Batch } from './batch';
import { Dragon, noticeBoard, poster, posterPrint } from './dragon';
import { People } from './people';
import { BELL, BURNER, DISC, DOME, GATE, HALL, HOZOMON, PAGODA, POSTER, STALL } from './plan';
import { makeTouches, Prints, Sheet, TOUCHES, write } from './prints';
import { Sky, SKY, SKY_NEAR } from './sky';
import { TokyoSpace } from './space';
import { GLASS, stall } from './stall';
import { dressStreet, nightSigns, type Touchables } from './street';
import { innerGate, mainHall, outerGate, pagoda, yard } from './temple';
import { painted, Town } from './town';
import { redUmbrella } from './umbrella';

/** Part of the walk at which the temple bell is struck for the first time, and seconds between two strokes. */
const STRIKES = 0.3;
const BELL_EVERY = 11;
/** Where the words of a made globe hang. */
const WORDS = 7;

/**
 * Asakusa at New Year's midnight: from the gate with the great red lantern, along the street of small
 * shops, through the inner gate, to the hall of Senso-ji.
 *
 * What a photo of this shows, and what is therefore here:
 *  1. Two unbroken bands of white lit shop signs that run to one point, box signs standing on top.
 *  2. Floodlit red gates with row upon row of white rafter ends under black roofs.
 *  3. Dark granite slabs that mirror all this light in long smears.
 *  4. Rows of white paper lanterns with black writing, and one enormous red one.
 *  5. The crowd as dark coats against shops crammed with small bright things.
 */
export class TokyoWorld implements World {
  readonly id = 'tokyo' as const;
  readonly scene = new THREE.Scene();
  readonly dome = DOME;
  readonly look = { exposure: 1.35, aperture: 0.004, saturation: 1.02, tint: [1, 0.99, 0.97] as const };
  readonly rail = new Rail([
    { t: 0, pos: [3, 44, 66], look: [-3, 6, -96], fov: 54 },
    { t: 0.07, pos: [1.2, 23, 41], look: [-1.5, 6, -60], fov: 54 },
    { t: 0.135, pos: [0, 3.2, 23.5], look: [0, 4.6, 0], fov: 50 },
    { t: 0.185, pos: [0, 1.95, 3.6], look: [0, 3.5, -12], fov: 54 },
    { t: 0.235, pos: [0, 3.8, -12], look: [-0.5, 3.4, -46], fov: 52 },
    { t: 0.3, pos: [-0.5, 3.95, -35.2], look: [-2.35, 3, -43.2], fov: 38 },
    { t: 0.37, pos: [0.2, 4.2, -36.4], look: [-0.4, 5.4, -56], fov: 55 },
    { t: 0.45, pos: [0.3, 4.3, -39], look: [-0.4, 5.6, -60], fov: 55 },
    { t: 0.53, pos: [0.2, 4.4, -68], look: [0, 5.8, -100], fov: 54 },
    { t: 0.61, pos: [0, 4.5, -124], look: [0, 6, -165], fov: 54 },
    { t: 0.67, pos: [0, 4.4, -184], look: [0, 9, -216], fov: 56 },
    { t: 0.71, pos: [0, 2.35, -211], look: [-1, 3.4, -240], fov: 55 },
    { t: 0.775, pos: [3.6, 3.1, -232], look: [-40, 15, -233], fov: 60 },
    { t: 0.85, pos: [5.4, 3, -243.5], look: [1, 7.4, -285], fov: 56 },
    { t: 0.915, pos: [8.6, 1.9, -243.9], look: [17, 3.1, -241.8], fov: 50 },
    { t: 0.965, pos: [11.5, 1.36, -243.15], look: [13.9, 1.2, -242.98], fov: 42 },
    { t: 1, pos: [12.44, 1.2, -243.04], look: [13.2, 1.13, -243], fov: 38 },
  ]);
  readonly gate = { kind: 'globe' as const, stand: new THREE.Vector3(STALL.x, STALL.top + 0.006, STALL.z), radius: GLASS, yaw: -Math.PI / 2 };
  readonly probe = new THREE.Vector3(0, 24, -100);
  readonly gateProbe = new THREE.Vector3(STALL.x - 0.55, 1.25, STALL.z);
  readonly attention = { point: new THREE.Vector3(), weight: 0 };
  cue?: SoundCue;
  giant!: Giant;

  private readonly scope = new AssetScope();
  private readonly space = new TokyoSpace();
  private readonly near = new THREE.Group();
  private readonly town = new Town();
  private readonly people = new People();
  private readonly touches: N = makeTouches();
  private touchAt = 0;
  private things: Touchables = { lanterns: [], chimes: [] };
  private dragon!: Dragon;
  private sky!: Sky;
  private snow!: Snowfall;
  private vapours!: Vapours;
  private signs: Signs | null = null;
  private struck = -1;
  private readonly clear = uniform(1);

  async preload(ctx: WorldContext): Promise<void> {
    const { scene, scope, space, near } = this;
    const { breathe } = ctx;
    scene.fogNode = space.fogNode();
    scene.environment = scope.own(nightAmbience(ctx.gpu.renderer)).texture;
    scene.environmentIntensity = 0.32;
    await space.layLamps(breathe);
    scope.own(space.lampMap);

    const sheet = new Sheet();
    const blank = poster(sheet, (g, w, h) => posterPrint(g, w, h, (text, x, y, size, ink, down) => write(g, text, x, y, { ink, size, ...(down ? { down } : {}), bold: 2 })));
    const art = await paintSheet(sheet, breathe);
    const prints = new Prints();
    const temple = new Batch();
    await outerGate(temple, prints, art, breathe);
    await breathe();
    await innerGate(temple, prints, art, breathe);
    await breathe();
    await pagoda(temple, breathe);
    await breathe();
    await mainHall(temple, prints, art, breathe);
    await breathe();
    yard(temple);
    await breathe();
    const street = new Batch();
    const steam: Vapour[] = [];
    this.things = await dressStreet(street, prints, art, steam, breathe);
    await breathe();
    nightSigns(street, prints, art);
    noticeBoard(street, prints, blank);
    await breathe();
    near.add(stall(street, prints, art, space));
    await breathe();

    const map = scope.own(new THREE.CanvasTexture(sheet.canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    ctx.gpu.renderer.initTexture(map);
    await breathe();
    const paint = painted(space);
    for (const b of [temple, street]) {
      const mesh = new THREE.Mesh(await b.cut(breathe), paint);
      scene.add(mesh);
      await breathe();
    }
    scene.add(await prints.mesh(space, map, this.touches, breathe));
    await breathe();
    await this.town.build(space, breathe);
    this.sky = new Sky(space);
    this.dragon = await Dragon.create(space, breathe);
    this.snow = new Snowfall(Math.round(ctx.gpu.quality.airParticles * 0.4), space);
    await breathe();
    const breath = await this.people.build(ctx, space, near);
    this.vapours = new Vapours(space, [...steam, ...breath]);
    near.add(redUmbrella(space, () => 0), this.vapours.mesh, this.snow.mesh, this.town.beyond);

    this.giant = new Giant(ctx.gpu.level === 'low' ? 22 : 36, [0.12, 0.08, 0.05], (d, colour) => mix(space.haze(d), colour.mul(0.018), sstep(0.3, 0.85, d.y).mul(0.75)));
    this.giant.mesh.scale.setScalar(1.6);
    // lamp light on the glass far above: it steps back where the dragon has the sky
    const above = this.giant.mesh.material as THREE.MeshBasicNodeMaterial;
    above.colorNode = (above.colorNode as N).mul(this.clear);
    scene.add(this.sky.group, this.litAir(), this.town.group, this.dragon.mesh, space.moon, this.giant.mesh, near);
    if (ctx.card?.world === this.id) await this.hangWords(ctx.card.message || ctx.card.name);
  }

  /** The words of a made globe, one line under the other between two tall bamboo poles above the gate. */
  private async hangWords(words: string): Promise<void> {
    this.signs = await Signs.create({ sea: false, time: this.space.time } as unknown as StreetSpace, words, 14.2, 1.75);
    const g = this.signs.group;
    // the lines were made to hang one behind the other; pressed together they become a banner
    g.scale.set(1.75, 1.75, 0.06);
    g.position.set(0, 1.5, WORDS);
    // the poles stand close to the longest line
    const wide = new THREE.Box3();
    // a board and its cables take turns, the bulbs come last; the cables reach right across the street
    g.children.slice(0, -1).forEach((o, i) => i % 2 || wide.expandByObject(o));
    const half = Math.min(13, Math.max(Math.abs(wide.min.x), Math.abs(wide.max.x)) + 0.7);
    const poles = new Batch();
    for (const x of [-1, 1]) {
      poles.post({ c: 0x6b7a42, rough: 0.5 }, 0.13, 29, x * half, 0, WORDS - 0.6, 10, 0.05);
      for (let i = 0; i < 9; i++) poles.bar({ c: 0x4f6a35, rough: 0.8, snow: 0.4 }, [x * half, 20 + i, WORDS - 0.6], [x * (half + Math.sin(i * 2.4) * 1.5), 20.7 + i, WORDS - 0.6 + Math.cos(i * 2.4) * 1.5], 0.05);
    }
    this.signs.onCrumble = (at) => this.cue?.('letters', new THREE.Vector3(at.x, at.y * 1.75, WORDS), 1);
    this.near.add(g, new THREE.Mesh(poles.geometry(), painted(this.space)));
  }
  /** From high up you see the lit air between the roofs rather than the lamps that light it. */
  private litAir(): THREE.Mesh {
    const m = new THREE.MeshBasicNodeMaterial({ ...GLOW });
    m.fog = false;
    const p = positionWorld;
    const along = sstep(-178, -166, p.z).mul(sstep(-12, -16, p.z));
    const soft = sstep(5, 3.2, p.x.abs());
    // heads and shoulders are dark specks in it, the lit signs its two bright banks
    const specks = sstep(0.62, 0.4, noise(p.xz.mul(0.31)).b).mul(0.55).add(0.45);
    const banks = sstep(1.1, 0, p.x.abs().sub(3)).mul(sstep(1.8, 2.7, p.x.abs())).mul(0.9);
    m.colorNode = vec4(vec3(1, 0.74, 0.44).mul(specks.mul(0.55).add(banks.mul(1.25))), along.mul(soft).mul(sstep(9, 30, this.space.eye.y)));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 168).rotateX(-Math.PI / 2).translate(0, 3.3, -94), m);
    mesh.renderOrder = 3;
    return mesh;
  }

  heightAt(x: number, z: number): number {
    const over = (a: { x?: number; z: number; w: number; d: number; h: number }): boolean => Math.abs(x - (a.x ?? 0)) < a.w / 2 && Math.abs(z - a.z) < a.d / 2;
    const list = [
      { z: GATE.z, w: 16, d: 11, h: GATE.height }, { z: HOZOMON.z, w: 27, d: 16, h: HOZOMON.height },
      { x: PAGODA.x, z: PAGODA.z, w: 15, d: 15, h: PAGODA.height - 12 }, { z: HALL.z, w: 45, d: 42, h: HALL.height - 6 },
      { x: 6.2, z: -92, w: 5.5, d: 160, h: 5 }, { x: -6.2, z: -62, w: 5.5, d: 98, h: 5 },
    ];
    const hit = list.find(over);
    if (hit) return hit.h;
    return Math.hypot(x - DOME.centre.x, z - DOME.centre.z) < DISC ? 0.4 : -200;
  }
  flakeLight(p: N): N {
    return vec3(1, 0.8, 0.6).mul(this.space.deskLight).mul(0.35).add(vec3(0.15, 0.13, 0.12)).mul(p.y.mul(0.0008).add(1));
  }

  enter(): void {
    this.dragon.reset();
    this.struck = -1;
  }
  exit(): void {
    this.dragon.reset();
  }

  update(f: FrameInfo): void {
    const s = this.space;
    const p = f.presence;
    const inside = p >= 1;
    const photo = f.dt === 0 && inside && f.t === 0; // the surroundings are being photographed for the glass
    s.time.value = f.time;
    s.presence.value = p;
    s.storm.value = f.storm;
    s.calm.value = f.calm ? 1 : 0;
    s.deskLight.value = 0.42 * (1 - smoothstep(0.15, 0.95, p));
    s.fogStart.value = p < 1 ? Math.max(0, f.pose.pos.distanceTo(this.dome.centre) - 700) : 0;
    (s.eye.value as THREE.Vector3).copy(photo ? this.probe : f.pose.pos);
    this.look.aperture = 0.004 + 0.13 * smoothstep(0.93, 0.99, f.t);
    this.near.visible = inside;
    this.town.beyond.visible = f.t < 0.975; // bent over the stall you no longer see the far city
    this.sky.group.visible = p > 0.01;
    this.sky.follow(photo ? this.probe : f.pose.pos, photo ? SKY_NEAR : SKY);
    this.clear.value = 1 - 0.85 * smoothstep(0.2, 0.3, f.t);
    this.giant.outside.value = 0.6 * (1 - smoothstep(0.04, 0.16, f.t));
    this.giant.mesh.position.copy(photo ? this.probe : f.pose.pos);
    this.snow.update(f.simDt, f.pose.pos, f.storm);
    this.vapours.stirred.value = Math.max(0, (this.vapours.stirred.value as number) - f.simDt * 0.16);
    for (let i = 0; i < TOUCHES; i++) (this.touches.array[i] as THREE.Vector4).w += f.simDt;
    this.signs?.update(f.simDt, inside ? new THREE.Vector3(f.pose.pos.x, f.pose.pos.y, f.pose.pos.z - WORDS - 6) : null);
    this.fly(f, inside);
    if (inside) {
      const d = this.dragon;
      const awe = d.time < 0 ? 0 : smoothstep(0.8, 5, d.time) * (1 - 0.45 * smoothstep(30, 45, d.time));
      this.people.update(f.simDt, f.time, f.pose, clamp(0.06 + awe * 0.72), d.time < 0 ? new THREE.Vector3(POSTER.x, 0, POSTER.z) : d.head, f.calm, photo);
    }
  }

  /** The bell, and the dragon's own clock. It starts when you can see the poster. */
  private fly(f: FrameInfo, inside: boolean): void {
    const d = this.dragon;
    const { attention } = this;
    if (!inside || f.t < 0.2) {
      if (d.time >= 0) d.reset();
      this.struck = -1;
      attention.weight = 0;
      return;
    }
    if (f.t >= STRIKES && f.dt > 0) d.wake();
    if (d.time >= 0) {
      const stroke = Math.floor(d.time / BELL_EVERY);
      if (stroke > this.struck) {
        this.struck = stroke;
        this.cue?.('templebell', BELL, stroke === 0 ? 1 : 0.7);
      }
    }
    d.update(f.simDt, f.calm, f.pose.pos, this.cue);
    const eye = f.pose.pos;
    const ahead = eye.z - d.look.z;
    const behind = smoothstep(5, -4, ahead);
    // while it turns behind you, you look up the street to where it will come from over your head
    attention.point.copy(d.look).lerp(new THREE.Vector3(eye.x, eye.y + 3.4, eye.z - 14), behind);
    // you never bend your neck further back than a person can, and never turn right round
    const flat = Math.hypot(attention.point.x - eye.x, attention.point.z - eye.z);
    attention.point.y = Math.min(attention.point.y, eye.y + Math.max(flat, 5) * 0.9);
    attention.weight = d.weight * (1 - behind * 0.35) * (1 - smoothstep(0.66, 0.74, f.t) * 0.55) * (1 - smoothstep(0.82, 0.88, f.t));
  }

  // ------------------------------------------------------------------ touch

  private over(t: Tap, x: number, y: number, z: number, size: number): boolean {
    const eye = new THREE.Vector3(x, y, z).applyMatrix4(t.camera.matrixWorldInverse);
    const depth = -eye.z;
    if (depth < 0.4 || depth > 45) return false;
    const half = Math.tan((t.camera.fov * Math.PI) / 360);
    return Math.hypot(eye.x / depth / half - t.x * t.aspect, eye.y / depth / half - t.y) < Math.max(size / depth / half, 0.03);
  }
  private find(t: Tap): { kind: 'chime' | 'lantern' | 'burner' | 'person'; at: THREE.Vector3 } | null {
    const eye = t.camera.position;
    const nearest = <T extends { x: number; y: number; z: number }>(list: readonly T[], size: (v: T) => number): T | undefined =>
      list.filter((v) => this.over(t, v.x, v.y, v.z, size(v))).sort((a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z))[0];
    const chime = nearest(this.things.chimes, () => 0.16);
    if (chime) return { kind: 'chime', at: chime.clone() };
    const big = [new THREE.Vector4(0, 4.42, 0.2, 1.7), new THREE.Vector4(0, 5.05, HOZOMON.z + 0.4, 1.5)];
    const lantern = nearest([...this.things.lanterns, ...big], (v) => v.w);
    if (lantern) return { kind: 'lantern', at: new THREE.Vector3(lantern.x, lantern.y, lantern.z) };
    if (this.over(t, BURNER.x, 1.9, BURNER.z, 1.5)) return { kind: 'burner', at: new THREE.Vector3(BURNER.x, 1.8, BURNER.z) };
    for (const { crowd } of this.people.crowds) {
      const p = crowd.group.visible ? crowd.find(t) : null;
      if (p) return { kind: 'person', at: new THREE.Vector3(p.x, p.ground + 1.5, p.z) };
    }
    return null;
  }
  tap(t: Tap): boolean {
    const hit = this.find(t);
    if (!hit) return false;
    if (hit.kind === 'person') return this.people.crowds.some(({ crowd }) => crowd.group.visible && crowd.tap(t, this.cue) !== null);
    if (hit.kind === 'burner') this.vapours.stirred.value = 1;
    else {
      (this.touches.array[this.touchAt] as THREE.Vector4).set(hit.at.x, hit.at.y, hit.at.z, 0);
      this.touchAt = (this.touchAt + 1) % TOUCHES;
    }
    this.cue?.(hit.kind === 'chime' ? 'windchime' : hit.kind === 'burner' ? 'incense' : 'paperlantern', hit.at, 1);
    return true;
  }
  touchable(t: Tap): boolean {
    return this.find(t) !== null;
  }

  dispose(): void {
    this.signs?.dispose();
    this.people.dispose();
    this.dragon.dispose();
    disposeTree(this.scene);
    this.scope.dispose();
  }
}
