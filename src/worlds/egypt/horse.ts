import * as THREE from 'three/webgpu';
import { clamp, lerp, rng, smoothstep as step01 } from '../../core/math';
import {
  type N, Fn, attribute, cameraPosition, clamp as clampN, cos, cross, dot, exp, float, floor, fract, length, max, min, mix, mod, normalize, sin, smoothstep, step, texture, uniform, uv, varyingProperty, vec2, vec3, vec4,
} from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { noise } from '../../materials/noise';
import type { SoundCue } from '../types';
import type { Desert } from './desert';
import {
  BONE_COUNT, BONES, carrier, CHEST, copied, fromStatue, gallop, HEAD, hold, isCopied, keep, LANDS, LEGS, NAPE, NECK, PELVIS, STATUE, STRIDE, TAIL, TAIL_BONES, TAIL_STEP,
} from './gait';
import { BREAK, groundAt, HORSE_SCALE, metresAt, MOON, placeAt, RISE, RUN_END } from './plan';
import { type EgyptSpace } from './space';

/**
 * The statue has a carved mane and forelock that stand out like horns once it lies down into a
 * gallop. This presses them close to the neck; the streaming grains draw a better mane.
 */
function smooth(p: [number, number, number], bone: number): void {
  if (bone !== NECK && bone !== NAPE) return;
  const { a, b, r } = BONES[bone]!;
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const t = clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2));
  const c = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t] as const;
  const far = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) / r;
  const most = 1.2;
  if (far <= most) return;
  const k = (most + (far - most) * 0.22) / far;
  for (const i of [0, 1, 2] as const) p[i] = c[i] + (p[i] - c[i]) * k;
}

/** moments of one stride, and moments of the whole run, that are worked out ahead */
const PHASES = 64;
const STEPS = 512;
const START = -RISE - 0.1;
/** seconds of thunder in the ground before the first grain moves */
export const WARNING = 2.4;

interface Hit {
  time: number;
  at: THREE.Vector3;
}

/**
 * The horse of sand: the one impossible thing in this place.
 *
 * There is no solid horse. There are only grains, and every grain knows one place on the skin of a
 * horse. Its life is a short loop: it sits on the skin and rides along with its bone, then the wind
 * pulls it off, it stays behind, sinks, and starts again. Mane, tail and back lose their grains
 * quickly and leave long streamers; the legs and the head hold them longer, so the shape stays clear.
 *
 * The graphics chip needs no memory for that. The place of a grain follows from the clock alone:
 * "where was my spot on the skin when I let go, and how far have I drifted since?" So it looks the
 * same at any frame rate and can be shown from any moment.
 */
export class SandHorse {
  readonly group = new THREE.Group();
  /** middle of the body, for the camera and for sounds */
  readonly centre = new THREE.Vector3();
  /** seconds since it stood up; far below zero = nothing there */
  time = -999;
  private readonly clock = uniform(-999);
  private readonly pixel = uniform(0.0012);
  private readonly gait: THREE.DataTexture;
  private readonly path: THREE.DataTexture;
  private readonly hits: Hit[] = [];
  private grains!: THREE.Mesh;
  private puffs!: THREE.Sprite;
  private heard = 0;
  private fell = false;

  constructor(private readonly space: EgyptSpace) {
    // the gallop as a picture: one column per bone, one row per moment, a turn and a shift in each dot
    const g = new Float32Array(BONE_COUNT * PHASES * 4);
    for (let i = 0; i < PHASES; i++) gallop(i / PHASES).forEach((j, b) => g.set(carrier(b, j), (i * BONE_COUNT + b) * 4));
    this.gait = SandHorse.table(g, BONE_COUNT, PHASES);
    // the run: x, y, z, heading in the first row; lean and strides run in the second
    const p = new Float32Array(STEPS * 2 * 4);
    let turned = placeAt(START).heading;
    for (let i = 0; i < STEPS; i++) {
      const t = lerp(START, RUN_END, i / (STEPS - 1));
      const at = placeAt(Math.min(t, BREAK + 1.6));
      while (at.heading - turned > Math.PI) at.heading -= Math.PI * 2;
      while (at.heading - turned < -Math.PI) at.heading += Math.PI * 2;
      turned = at.heading;
      p.set([at.x, at.y, at.z, at.heading], i * 4);
      p.set([at.lean, SandHorse.stride(t), 0, 0], (STEPS + i) * 4);
    }
    this.path = SandHorse.table(p, STEPS, 2);
    // every hoof that comes down, and where
    const last = Math.floor(SandHorse.stride(BREAK) + 1);
    const feet = [LANDS.leftHind, LANDS.rightHind, LANDS.leftFore, LANDS.rightFore];
    for (let k = 0; k <= last; k++)
      feet.forEach((land, i) => {
        let t = START;
        while (SandHorse.stride(t) < k + land && t < BREAK) t += 0.01;
        const at = placeAt(t);
        const ground = groundAt(at.x, at.z);
        if (t <= START + 0.02 || t >= BREAK || at.y - ground > 7) return;
        const along = (i < 2 ? 0.2 : 1.1) * HORSE_SCALE;
        const side = (i % 2 ? 1 : -1) * 0.18 * HORSE_SCALE;
        const x = at.x + Math.cos(at.heading) * along + Math.sin(at.heading) * side;
        const z = at.z - Math.sin(at.heading) * along + Math.cos(at.heading) * side;
        this.hits.push({ time: t, at: new THREE.Vector3(x, groundAt(x, z), z) });
      });
    this.hits.sort((a, b) => a.time - b.time);
  }
  private static table(data: Float32Array, w: number, h: number): THREE.DataTexture {
    const t = new THREE.DataTexture(data as unknown as Float32Array<ArrayBuffer>, w, h, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  }
  /** Strides made so far. */
  static stride(time: number): number {
    return metresAt(time) / (STRIDE * HORSE_SCALE);
  }

  async build(scope: AssetScope, count: number, breathe: () => Promise<void>): Promise<void> {
    const geo = await this.scatter(scope, count, breathe);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const tint = varyingProperty('vec3', 'vGrain');
    m.positionNode = Fn(() => this.place(tint))();
    m.colorNode = vec4(tint, 1);
    this.grains = new THREE.Mesh(geo, m);
    this.grains.frustumCulled = false;
    this.grains.name = 'horse';
    await breathe();
    this.puffs = this.dust();
    this.group.add(this.grains, this.puffs);
    this.group.visible = false;
  }

  /** Picks a spot on the skin for every grain, and the bones that carry it. */
  private async scatter(scope: AssetScope, count: number, breathe: () => Promise<void>): Promise<THREE.InstancedBufferGeometry> {
    const random = rng(1609);
    const model = await scope.model('horse_statue_01');
    const v = new THREE.Vector3();
    type P3 = [number, number, number];
    const triangles: P3[][] = [];
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const p = mesh.geometry.attributes.position!;
      const at = (i: number): P3 => v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).toArray() as P3;
      const index = mesh.geometry.index!;
      for (let i = 0; i < index.count; i += 3) triangles.push([at(index.getX(i)), at(index.getX(i + 1)), at(index.getX(i + 2))]);
    });
    await breathe();
    const skin: P3[][] = [];
    for (const t of triangles) {
      if (!t.every((p) => keep(...p))) continue;
      skin.push(t);
      if (t.every((p) => isCopied(...p))) skin.push([t[0]!, t[2]!, t[1]!].map((p) => copied(...p)));
    }
    // small but telling parts get more grains than their size alone would give them
    const weight: number[] = [];
    const normal: P3[] = [];
    let total = 0;
    for (let i = 0; i < skin.length; i++) {
      const [a, b, c] = skin[i]!.map((p) => fromStatue(...p)) as [P3, P3, P3];
      const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
      const s = skin[i]!;
      const h = hold((s[0]![0] + s[1]![0] + s[2]![0]) / 3, (s[0]![1] + s[1]![1] + s[2]![1]) / 3, (s[0]![2] + s[1]![2] + s[2]![2]) / 3);
      const share = h.bone === HEAD ? 2.6 : h.bone >= LEGS[0] ? ((h.bone - 5) % 4 === 0 ? 1.1 : 2.1) : h.bone === NAPE || h.bone === NECK ? 1.35 : 0.85;
      total += n.length() * share;
      weight.push(total);
      normal.push(n.normalize().toArray() as P3);
      if (i % 700 === 0) await breathe();
    }
    const spot = new Float32Array(count * 4);
    const facing = new Float32Array(count * 4);
    const ride = new Float32Array(count * 3);
    const tail = Math.floor(count * 0.1);
    for (let i = 0; i < count; i++) {
      const seed = random();
      if (i % 2500 === 0) await breathe();
      if (i < tail) {
        // the tail: a spindle of hair lying straight back from the dock
        const s = random() ** 0.85 * TAIL_BONES * TAIL_STEP * 0.999;
        const bone = Math.min(TAIL_BONES - 1, Math.floor(s / TAIL_STEP));
        const thick = 0.115 * Math.sin(Math.PI * clamp((s / (TAIL_BONES * TAIL_STEP)) * 0.85 + 0.12)) + 0.012;
        const a = random() * 6.283;
        const r = thick * Math.sqrt(random());
        spot.set([-s, Math.cos(a) * r, Math.sin(a) * r * 0.75, seed], i * 4);
        facing.set([0, Math.cos(a), Math.sin(a), 0.55 + 0.4 * (s / (TAIL_BONES * TAIL_STEP))], i * 4);
        const part = (s / TAIL_STEP) % 1;
        ride.set([TAIL + bone, TAIL + Math.min(TAIL_BONES - 1, bone + 1), step01(0.4, 1, part) * 0.5], i * 3);
        continue;
      }
      const pick = random() * total;
      let lo = 0;
      let hi = weight.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (weight[mid]! < pick) lo = mid + 1;
        else hi = mid;
      }
      let u = random();
      let w = random();
      if (u + w > 1) [u, w] = [1 - u, 1 - w];
      const [a, b, c] = skin[lo]!;
      const s = [0, 1, 2].map((k) => a![k]! + (b![k]! - a![k]!) * u + (c![k]! - a![k]!) * w) as P3;
      const h = hold(...s);
      smooth(s, h.bone);
      const n = normal[lo]!;
      const upper = h.bone === NECK || h.bone === NAPE;
      const limb = h.bone >= LEGS[0];
      const loose = upper && n[1] > 0.1 ? (h.bone === NECK ? 0.75 : 0.34) : h.bone === HEAD ? 0.05 : limb ? ((h.bone - 5) % 4 >= 2 ? 0.2 : 0.12) : h.bone === PELVIS || h.bone === CHEST ? 0.2 + 0.36 * Math.max(0, n[1]) + 0.12 * random() : 0.16;
      spot.set([...fromStatue(...s), seed], i * 4);
      facing.set([...n, loose], i * 4);
      ride.set([h.bone, h.other, h.mix], i * 3);
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('spot', new THREE.InstancedBufferAttribute(spot, 4));
    geo.setAttribute('facing', new THREE.InstancedBufferAttribute(facing, 4));
    geo.setAttribute('ride', new THREE.InstancedBufferAttribute(ride, 3));
    geo.instanceCount = count;
    return geo;
  }

  // ------------------------------------------------------------------ on the graphics chip

  private static dot(t: THREE.DataTexture, column: N, row: N): N {
    const { width, height } = t.image;
    return texture(t, vec2(column.add(0.5).div(width), row.add(0.5).div(height))).level(0);
  }
  /** x, y, z, heading and lean, strides at a moment of the run. */
  private run(time: N): { at: N; more: N } {
    const x = clampN(time.sub(START).div(RUN_END - START), 0, 1).mul(STEPS - 1.001).toVar();
    const i = floor(x).toVar();
    const f = x.sub(i).toVar();
    return {
      at: mix(SandHorse.dot(this.path, i, float(0)), SandHorse.dot(this.path, i.add(1), float(0)), f).toVar(),
      more: mix(SandHorse.dot(this.path, i, float(1)), SandHorse.dot(this.path, i.add(1), float(1)), f).toVar(),
    };
  }
  private bone(b: N, phase: N): N {
    const x = fract(phase).mul(PHASES).toVar();
    const i = floor(x).toVar();
    return mix(SandHorse.dot(this.gait, b, mod(i, PHASES)), SandHorse.dot(this.gait, b, mod(i.add(1), PHASES)), x.sub(i));
  }

  /** Works out one grain: writes its colour, returns the corner of its little square. */
  private place(tint: N): N {
    const spot = attribute('spot', 'vec4');
    const facing = attribute('facing', 'vec4');
    const ride = attribute('ride', 'vec3');
    const seed = spot.w;
    const r1 = fract(seed.mul(173.31)).toVar();
    const r2 = fract(seed.mul(719.17)).toVar();
    const r3 = fract(seed.mul(1931.7)).toVar();
    const now = this.clock;
    const loose = facing.w;

    // one round of this grain's life: riding first, then flying for `flight` seconds
    const flight = mix(float(0.55), float(1.5), loose).mul(r1.mul(0.7).add(0.65)).toVar();
    const riding = mix(float(3.2), float(0.35), loose.sqrt()).mul(r2.mul(0.8).add(0.6)).toVar();
    const round = flight.add(riding);
    const into = fract(now.div(round).add(r3)).mul(round).toVar();
    const fallAt = float(BREAK).add(r1.mul(0.5)).add(spot.x.mul(-0.17)).toVar(); // the nose goes first, the tail last
    const falling = max(now.sub(fallAt), 0).toVar();
    // once it is falling apart nobody gets back on
    const age = max(into.sub(riding), 0).mul(step(falling, 0.0001)).toVar();
    const then = min(now.sub(age), fallAt).toVar();

    const { at, more } = this.run(then);
    const a = this.bone(ride.x, more.y).toVar();
    const b = this.bone(ride.y, more.y).toVar();
    const carry = (m: N, p: N): N => vec2(m.x.mul(p.x).sub(m.y.mul(p.y)), m.y.mul(p.x).add(m.x.mul(p.y)));
    const flat = mix(carry(a, spot.xy).add(a.zw), carry(b, spot.xy).add(b.zw), ride.z).toVar();
    const nn = mix(carry(a, facing.xy), carry(b, facing.xy), ride.z).toVar();
    // lean into the bend, then turn to where it is heading
    const cl = cos(more.x), sl = sin(more.x);
    const lean = (p: N): N => vec3(p.x, p.y.mul(cl).sub(p.z.mul(sl)), p.y.mul(sl).add(p.z.mul(cl)));
    const ch = cos(at.w).toVar(), sh = sin(at.w).toVar();
    const turn = (p: N): N => vec3(p.x.mul(ch).add(p.z.mul(sh)), p.y, p.z.mul(ch).sub(p.x.mul(sh)));
    const skin = turn(lean(vec3(flat, spot.z)).mul(HORSE_SCALE)).add(at.xyz).toVar();
    const n = normalize(turn(lean(vec3(nn, facing.z)))).toVar();
    // the skin itself is never still: ridges of sand run backwards over it like ripples over a dune
    const flowing = noise(vec2(spot.x.mul(0.19).add(now.mul(0.23)), spot.y.mul(0.42).add(spot.z.mul(0.3)))).level(0).toVar();
    const ridge = smoothstep(0.38, 0.66, flowing.g).toVar();
    skin.addAssign(n.mul(ridge.sub(0.45).mul(smoothstep(0.02, 0.2, loose)).add(r1.sub(0.5).mul(0.35)).mul(1.25)));
    const ahead = vec3(ch, 0, sh.negate());

    // off the skin: carried on a little by its own speed, spread by eddies, sinking
    const speed = smoothstep(-RISE, 0.5, then);
    const eddy = noise(vec2(skin.x.add(skin.z).div(46), skin.y.div(37).add(then.mul(0.21))).add(r2.mul(0.05))).level(0).rgb.sub(0.5).toVar();
    const slip = float(1).sub(exp(age.mul(-2.6))).div(2.6);
    const off = ahead.mul(slip.mul(30).mul(speed)).add(n.mul(slip.mul(4.5))).add(vec3(eddy.x, eddy.y.mul(0.8).add(0.06), eddy.g).mul(age.mul(age.mul(0.8).add(0.5)).mul(15)));
    const flying = skin.add(off).sub(vec3(0, age.mul(age).mul(1.7), 0)).toVar();

    // the end: every grain keeps its speed for a moment, then the air stops it and it rains down
    const k = 0.85;
    const glide = float(1).sub(exp(falling.mul(-k))).div(k);
    const out = vec3(r1.sub(0.5), r2.sub(0.35).mul(0.8), r3.sub(0.5)).mul(26).add(n.mul(8));
    const sink = r2.mul(6).add(8).mul(falling.sub(glide));
    const rain = ahead.mul(24).add(vec3(0, 3, 15)).add(out).mul(glide).sub(vec3(0, sink, 0));
    const p = flying.add(rain).toVar();

    // the beginning: grains creep together over the sand and climb up in a twist
    const born = r3.mul(1.7).add(clampN(flat.y.div(2.1), 0, 1).mul(1.1)).sub(RISE).toVar();
    const up = smoothstep(0, 1.15, now.sub(born)).toVar();
    const swirl = r1.mul(6.283).add(now.mul(1.3)).toVar();
    const wide = r2.sqrt().mul(46).add(3);
    const floorAt = vec3(at.x.add(cos(swirl).mul(wide)), at.y.add(0.12), at.z.add(sin(swirl).mul(wide)));
    p.assign(mix(floorAt, p, up.mul(up)));
    const lift = up.mul(up.oneMinus()).mul(4);
    p.assign(p.add(vec3(cos(swirl.mul(2)), 0.1, sin(swirl.mul(2))).mul(lift.mul(9))));

    // light: the moon, a breath of city glow on the far side, and the camp fire when it is close
    const loosened = clampN(age.div(0.5), 0, 1).max(clampN(falling.mul(1.4), 0, 1)).max(up.oneMinus()).toVar();
    const lit = mix(smoothstep(-0.12, 1, dot(n, vec3(MOON.x, MOON.y, MOON.z))), float(0.42), loosened.mul(0.75));
    // folds: the belly, the inside of the legs and the hollow behind the elbow see less sky
    const inner = smoothstep(-0.9, 0.5, n.y).mul(0.75).add(0.25);
    const albedo = vec3(0.66, 0.42, 0.215).mul(r2.mul(r2).mul(1.05).add(0.45)).mul(ridge.mul(0.45).add(0.75));
    const moon = vec3(0.72, 0.8, 1).mul(lit.mul(1.45)).mul(this.space.moonlit(p));
    const sky = vec3(0.045, 0.058, 0.09).mul(inner);
    const city = vec3(0.085, 0.045, 0.021).mul(clampN(dot(n, vec3(0.8, 0.05, -0.6)), 0, 1));
    // the fires and lanterns of the camp light the side it turns to you, stronger the closer it comes
    const camp = vec3(-2, 3, -24).sub(p).toVar();
    const reach = length(camp).toVar();
    const fires = vec3(1, 0.5, 0.18).mul(clampN(dot(n, camp.div(reach)).mul(0.75).add(0.25), 0, 1)).mul(smoothstep(230, 25, reach).mul(0.62).add(0.03));
    tint.assign(albedo.mul(moon.add(sky).add(city).add(fires)).add(albedo.mul(this.space.warmAir(p)).mul(5)));

    // a little square that faces the camera, turned at random. Never thinner than about a pixel.
    const away = p.sub(cameraPosition).toVar();
    const far = length(away).toVar();
    const fades = smoothstep(flight, flight.mul(0.35), age).mul(smoothstep(8.6, 5, falling)).mul(step(-RISE, now)).mul(step(-6, p.y));
    const close = smoothstep(4, 70, far).mul(0.8).add(0.2);
    const fine = clampN(falling.mul(0.7), 0, 1).mul(0.72).oneMinus();
    const size = max(r1.mul(0.17).add(0.17).mul(close).mul(fine), far.mul(this.pixel).mul(1.15)).mul(fades).mul(smoothstep(0.6, 3, far)).mul(mix(float(1), float(0.72), loosened)).toVar();
    const forward = away.div(far).toVar();
    const right = normalize(cross(forward, vec3(0.01, 1, 0))).toVar();
    const above = cross(right, forward);
    const corner = attribute('position', 'vec3');
    // while it rains down a grain is seen as a short thread
    const thread = clampN(falling.mul(0.8), 0, 1).toVar();
    const spin = r3.mul(6.283).mul(thread.oneMinus());
    const c = cos(spin), s = sin(spin);
    const long = thread.mul(5).add(1);
    return p.add(right.mul(corner.x.mul(c).sub(corner.y.mul(s)).mul(size))).add(above.mul(corner.x.mul(s).add(corner.y.mul(c)).mul(size).mul(long)));
  }

  /** Clouds of dust: a burst under every hoof, and the big one when it all comes down. */
  private dust(): THREE.Sprite {
    const list: number[] = [];
    const random = rng(6);
    for (const h of this.hits) for (let i = 0; i < 4; i++) list.push(h.at.x + (random() - 0.5) * 7, h.at.y, h.at.z + (random() - 0.5) * 7, h.time);
    const end = placeAt(BREAK + 0.6);
    for (let i = 0; i < 26; i++) {
      const a = random() * 6.283;
      const r = 14 + random() * 52;
      list.push(end.x + 14 + Math.cos(a) * r, end.y - 24, end.z + Math.sin(a) * r * 0.8, BREAK + 2.2 + random() * 1.6);
    }
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('hit', new THREE.InstancedBufferAttribute(new Float32Array(list), 4));
    const h = attribute('hit', 'vec4');
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const age = this.clock.sub(h.w);
    const live = step(0, age);
    const id = fract(h.w.mul(13.7).add(h.x.mul(0.37)));
    const grow = float(1).sub(exp(age.max(0).mul(-1.1)));
    const size = grow.mul(id.mul(9).add(13)).add(2).mul(live);
    const at = vec3(h.x.add(age.mul(1.6)), h.y.add(size.mul(0.24)).add(grow.mul(2.5)), h.z.add(age.mul(2)));
    m.positionNode = at;
    m.scaleNode = vec2(size, size.mul(0.72));
    const q = uv().sub(0.5).mul(2);
    const cloud = noise(uv().mul(0.42).add(id.mul(7)).add(vec2(age.mul(-0.012), age.mul(-0.02)))).r;
    const thick = smoothstep(1, 0.15, length(q)).mul(smoothstep(0.3, 0.72, cloud));
    const near = smoothstep(5, 30, length(at.sub(cameraPosition)));
    const light = q.x.mul(-0.32).add(q.y.mul(0.3)).add(cloud.sub(0.5).mul(1.1)).add(0.62).clamp(0.2, 1.2);
    m.colorNode = vec4(vec3(0.15, 0.15, 0.17).mul(light).mul(this.space.moonlit(at)).add(this.space.warmAir(at).mul(0.4)), thick.mul(near).mul(smoothstep(0, 0.25, age)).mul(smoothstep(5.5, 1, age)).mul(0.46).mul(live));
    const s = new THREE.Sprite(m);
    s.geometry = geo;
    s.count = list.length / 4;
    s.frustumCulled = false;
    s.renderOrder = 4;
    return s;
  }

  // ------------------------------------------------------------------ per frame

  /** How much sand rains on someone standing at the camp, 0..1. */
  get raining(): number {
    return step01(BREAK + 0.7, BREAK + 2.2, this.time) * (1 - step01(BREAK + 4.6, BREAK + 8.6, this.time));
  }
  /** How strongly it asks for your eyes. */
  get weight(): number {
    const t = this.time;
    return step01(-RISE - 0.6, -RISE + 1.6, t) * (1 - step01(BREAK + 0.9, BREAK + 3.4, t));
  }

  reset(): void {
    this.time = -999;
    this.heard = 0;
    this.fell = false;
  }

  /** @param pixel size of a pixel at one metre, so far grains stay visible */
  update(time: number, desert: Desert, pixel: number, cue?: SoundCue): void {
    this.time = time;
    this.clock.value = time;
    this.pixel.value = pixel;
    const on = time > -RISE - 0.05 && time < RUN_END;
    this.group.visible = on;
    const at = placeAt(clamp(time, START, BREAK + 0.5));
    // it seems to rise with the eye: first the ground, then the body
    this.centre.set(at.x + Math.cos(at.heading) * 6, at.y + lerp(5, 29, step01(-RISE, -0.6, time)) - 12 * step01(BREAK, BREAK + 2.6, time), at.z - Math.sin(at.heading) * 6);
    while (this.heard < this.hits.length && this.hits[this.heard]!.time <= time) {
      const h = this.hits[this.heard++]!;
      if (time - h.time < 0.2) cue?.('hoof', h.at, 1);
    }
    if (!this.fell && time > BREAK) {
      this.fell = true;
      if (time < BREAK + 0.5) cue?.('sandfall', this.centre, 1);
    }
    this.cast(desert, time, on ? step01(-RISE + 1.4, -0.4, time) * (1 - step01(BREAK, BREAK + 1.1, time)) : 0);
  }

  /** Hands the pose to the sand, which works out the shadow. */
  private cast(desert: Desert, time: number, solid: number): void {
    const at = placeAt(clamp(time, START, BREAK + 0.5));
    (desert.horseAt.value as THREE.Vector4).set(at.x, at.y, at.z, solid);
    if (solid <= 0) return;
    (desert.horseDir.value as THREE.Vector2).set(Math.cos(at.heading), -Math.sin(at.heading));
    const pose = gallop(SandHorse.stride(time));
    const bones = (desert.horseBones as unknown as { array: THREE.Vector4[] }).array;
    const S = HORSE_SCALE;
    const end = (i: number): [number, number] => {
      const b = BONES[i]!;
      const l = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]) * STATUE;
      return [pose[i]!.x + Math.cos(pose[i]!.angle) * l, pose[i]!.y + Math.sin(pose[i]!.angle) * l];
    };
    const set = (k: number, a: { x: number; y: number }, b: [number, number], drop = 0): void => void bones[k]!.set(a.x * S, (a.y - drop) * S, b[0] * S, (b[1] - drop) * S);
    set(0, pose[PELVIS]!, end(PELVIS), 0.08);
    set(1, pose[CHEST]!, end(CHEST), 0.08);
    set(2, pose[PELVIS]!, end(CHEST), 0.2);
    set(3, pose[NECK]!, end(NECK));
    set(4, pose[NAPE]!, end(NAPE));
    set(5, pose[HEAD]!, end(HEAD));
    LEGS.forEach((first, i) => {
      set(6 + i * 2, pose[first + 1]!, end(first + 1));
      set(7 + i * 2, pose[first + 2]!, end(first + 2));
    });
  }

  /** How hard the ground shakes under you, 0..1. */
  tremble(eye: THREE.Vector3): number {
    let sum = 0;
    for (const h of this.hits) {
      const since = this.time - h.time;
      if (since > 0 && since < 0.6) sum += Math.exp(-since * 9) * (26 / (26 + h.at.distanceTo(eye) * 0.35));
    }
    return Math.min(1, sum);
  }

  dispose(): void {
    this.gait.dispose();
    this.path.dispose();
  }
}
