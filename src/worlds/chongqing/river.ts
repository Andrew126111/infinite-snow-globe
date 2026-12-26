import * as TSL from 'three/tsl';
import * as THREE from 'three/webgpu';
import { clamp as clampN, rng } from '../../core/math';
import {
  type N, Discard, Fn, abs, attribute, cameraPosition, clamp, cos, cross, dot, exp, float, floor, fract, hash, instanceIndex, int, length, max, mix, normalLocal, normalize, positionGeometry, positionWorld, pow,
  reflect, sin, smoothstep, step, uniform, uv, varyingProperty, vec2, vec3, vec4,
} from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { lanternGeometry, lanternLight } from './houses';
import { Mass, type V3 } from './mass';
import { DOME, FAR_BANK, LAG, LIFT, NEAR_BANK, stations, type Station, WATER } from './plan';
import type { RiverSpace } from './space';

const { textureLoad, ivec2 } = TSL as unknown as Record<string, N>;

/** Points stored along the river, and how it lies in its bed. */
const K = 512;
const BED_HALF = (FAR_BANK - NEAR_BANK) / 2;
const BED_MID = (FAR_BANK + NEAR_BANK) / 2;
const REACH = 1500;
/** metres per second in the middle */
const FLOW = 2.2;

/**
 * The Jialing, in its bed and in the sky.
 *
 * It is one closed skin: top, rounded edges and underside. Every point knows how far along (s) and
 * across (q) it is. Two shapes are stored in a small texture, the river on the map and the bend over
 * the houses, and the skin moves from one to the other, upstream first. Lanterns, boats and drops ask
 * the same function where the water is, so they ride on it exactly.
 *
 * The water is opaque to the renderer. What you see through it is worked out along the bent view ray:
 * fish half way up, lanterns and hulls on the far surface, lines of light where ripples act as lenses.
 */
export class River {
  readonly group = new THREE.Group();
  /** things that only matter once you stand below it */
  readonly close = new THREE.Group();
  readonly points: Station[] = stations(K);
  private readonly shape: THREE.DataTexture;
  private readonly drops: THREE.Mesh;
  private readonly hung: THREE.Mesh;
  readonly beads: THREE.Vector3[] = [];
  private readonly burst = new Float32Array(64).fill(99);
  private readonly burstAt: THREE.InstancedBufferAttribute;
  private readonly boats: THREE.InstancedMesh;
  private readonly boatSpots: { s: number; q: number; turn: number }[] = [];
  /** 1 while the shape on the water should move at all */
  readonly flow = uniform(1);

  constructor(private readonly space: RiverSpace, low: boolean) {
    const data = new Float32Array(K * 3 * 4);
    this.points.forEach((p, i) => {
      data.set([p.at.x, p.at.y, p.at.z, p.half], i * 4);
      data.set([p.up.x, p.up.y, p.up.z, p.thick], (K + i) * 4);
      data.set([p.side.x, p.side.y, p.side.z, 0], (2 * K + i) * 4);
    });
    this.shape = new THREE.DataTexture(data, K, 3, THREE.RGBAFormat, THREE.FloatType);
    this.shape.minFilter = this.shape.magFilter = THREE.NearestFilter;
    this.shape.needsUpdate = true;

    this.group.add(this.skin(low), this.lanterns(low ? 260 : 620));
    this.boats = this.wooden();
    this.group.add(this.boats);
    this.drops = this.spray(low ? 1100 : 3400);
    const beads = this.hanging();
    this.hung = beads.mesh;
    this.burstAt = beads.age;
    this.close.add(this.drops, this.hung, this.mist(low ? 150 : 420));
  }

  // ------------------------------------------------------------------ where the water is

  /** How far the water at s has risen, 0..1. */
  private rise(s: N): N {
    return clamp(this.space.clock.sub(clamp(s.sub(0.2).div(0.6), 0, 1).mul(LAG)).div(LIFT), 0, 1);
  }
  /** Long swells on the skin: height in metres, and its slope along and across. `x` metres along, `q` -1..1. */
  private swell(x: N, q: N): N {
    const t = this.space.time;
    const sum = vec3(0).toVar();
    for (const [k, w, across, high] of [[0.05, 0.5, 1.2, 1.1], [0.093, 0.83, -3.1, 0.75], [0.17, 1.24, 4.6, 0.42], [0.31, 1.7, -7.5, 0.2]] as const) {
      const a = x.mul(k).add(q.mul(across)).sub(t.mul(w)).toVar();
      sum.addAssign(vec3(sin(a).mul(high), cos(a).mul(high * k), cos(a).mul((high * across) / 37)));
    }
    return sum;
  }
  /** Position and directions at s (0..1 downstream), q (-1..1 across, towards the far bank), h (metres up from the middle). */
  private frame(s: N, q: N, h: N): { p: N; up: N; side: N; half: N; thick: N; e: N } {
    const at = s.clamp(0, 0.99999).mul(K - 1).toVar();
    const i = int(floor(at)).toVar();
    const f = fract(at);
    const get = (row: number): N => mix(textureLoad(this.shape, ivec2(i, row)), textureLoad(this.shape, ivec2(i.add(1), row)), f);
    const a = get(0).toVar(), b = get(1).toVar(), c = get(2).toVar();
    const e = this.rise(s).toVar();
    const e1 = smoothstep(0.08, 1, e).toVar(); // sideways
    const e2 = smoothstep(0, 0.8, e).toVar(); // up: it leaves the bed before it gathers
    const bed = vec3(mix(float(REACH), float(-REACH), s), WATER, BED_MID);
    const mid = vec3(mix(bed.x, a.x, e1), mix(bed.y, a.y, e2), mix(bed.z, a.z, e1)).toVar();
    const up = normalize(mix(vec3(0, 1, 0), b.xyz, e1)).toVar();
    const side = normalize(mix(vec3(0, 0, 1), c.xyz, e1)).toVar();
    const half = mix(float(BED_HALF), a.w, e1).toVar();
    const thick = mix(float(1), b.w, e1).add(sin(e.mul(3.1416)).mul(4)).toVar();
    // slow swell, and edges that hang and curl while it rises
    const t = this.space.time;
    const swell = this.swell(s.mul(REACH * 2), q).x.mul(e1);
    // tongues of water reach out of the rims and are pulled back
    const rim = q.mul(q).mul(q.abs()).mul(q.sign()).mul(e1).mul(sin(s.mul(460).sub(t.mul(0.55)).add(q.mul(3))).mul(sin(s.mul(97)).mul(0.9).add(1.3)).add(sin(s.mul(730).sub(t.mul(1.1)).add(q.mul(5))).mul(sin(s.mul(151).add(2)).mul(0.6).add(0.6))));
    const sag = q.mul(q).mul(e.mul(e.oneMinus())).mul(-34);
    // while it tears loose the rims whip: long waves run along them, and water hangs down in tongues
    const loose = e.mul(e.oneMinus()).mul(4).mul(smoothstep(0.55, 1, q.abs())).toVar();
    const whip = sin(s.mul(210).sub(t.mul(1.3)).add(q.mul(4))).mul(3.6).add(sin(s.mul(470).sub(t.mul(1.7)).add(q.mul(3))).mul(1.5)).mul(loose);
    const p = mid.add(side.mul(q.mul(half).add(rim).add(whip.mul(q).mul(1.3)))).add(up.mul(h.mul(thick).add(swell).add(sag).add(whip))).toVar();
    return { p, up, side, half, thick, e };
  }

  // ------------------------------------------------------------------ the skin

  private skin(low: boolean): THREE.Mesh {
    const along = low ? 300 : 640;
    const around = low ? 28 : 40;
    const pos: number[] = [];
    const index: number[] = [];
    // more rings where the river is in the air
    const spread = (k: number): number => 0.5 + (k - 0.5) * (0.45 + 0.55 * (2 * Math.abs(k - 0.5)) ** 2);
    for (let i = 0; i <= along; i++)
      for (let j = 0; j < around; j++) {
        const a = (j / around) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        // flat above, rounder below, blunt edges
        const q = Math.sign(c) * Math.abs(c) ** 0.62;
        const h = s > 0 ? 0.16 * s ** 0.8 : -0.84 * Math.abs(s) ** 0.72;
        pos.push(spread(i / along), q, h);
        if (i < along) {
          const p = i * around + j, p2 = i * around + ((j + 1) % around);
          index.push(p, p + around, p2, p2, p + around, p2 + around);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(index);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const vN = varyingProperty('vec3', 'vRiverUp');
    const vB = varyingProperty('vec3', 'vRiverSide');
    const vS = varyingProperty('vec4', 'vRiverAt'); // metres along, metres across, q, risen
    const vH = varyingProperty('vec2', 'vRiverThick');
    m.positionNode = Fn(() => {
      const o = positionGeometry;
      const f = this.frame(o.x, o.y, o.z);
      vN.assign(f.up);
      vB.assign(f.side);
      vS.assign(vec4(o.x.mul(REACH * 2), o.y.mul(f.half), o.y, f.e));
      vH.assign(vec2(f.thick, o.z));
      return f.p;
    })();
    m.colorNode = Fn(() => this.water(positionWorld, normalize(vN), normalize(vB), vS, vH))();
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.name = 'river';
    return mesh;
  }

  private water(p: N, up: N, side: N, at: N, body: N): N {
    const { space } = this;
    // inside the globe the river ends at the glass
    const out = length(p.sub(vec3(DOME.centre.x, WATER, DOME.centre.z))).sub(float(DOME.radius * 0.93).div(space.presence.oneMinus().max(0.0005)));
    Discard(out.greaterThan(0));
    const t = space.time;
    const e = at.w.toVar();
    const q = at.z.toVar();
    const v = normalize(p.sub(cameraPosition)).toVar();
    // the rims are torn: gaps open and close as they run along with the stream
    const torn = noise(vec2(at.x.sub(t.mul(1.5)).div(23), q.sign().mul(3).add(at.y.div(19)))).r.mul(0.62).add(noise(vec2(at.x.sub(t.mul(1.9)).div(6.1), at.y.div(5.3))).g.mul(0.38)).toVar();
    Discard(q.abs().sub(0.92).div(0.08).mul(smoothstep(0, 0.35, e)).greaterThan(torn.mul(1.75).add(0.05)));
    const away = length(p.sub(cameraPosition)).toVar();
    // which skin are we looking at? The edges turn from one into the other.
    const sideways = q.abs().sub(0.86).max(0).div(0.14).toVar();
    const top = step(0, body.y);
    const along = normalize(cross(side, up)).toVar();
    // the belly is round: thick in the middle, thin at the rims
    const hang = q.mul(mix(float(0.62), float(0.12), top)).add(sideways.mul(q.sign()).mul(1.6));
    const roll = this.swell(at.x, q).mul(e).toVar();
    const face = normalize(up.mul(top.mul(2).sub(1)).add(side.mul(hang)).add(along.mul(roll.y).add(side.mul(roll.z)).mul(1.5))).toVar();
    const below = step(dot(v, up), 0).oneMinus().toVar(); // 1 = seen from underneath
    const ng = normalize(mix(face, v.negate(), 0.02)).toVar();

    // ripples: three sizes, drawn along with the current, which is slower at the edges
    const pace = float(FLOW).mul(q.mul(q).mul(-0.55).add(1));
    const st = vec2(at.x.sub(t.mul(FLOW)), at.y).toVar();
    const wide = noise(st.div(vec2(47, 31)).add(vec2(0, t.mul(0.012)))).rg.sub(0.5);
    const mid = noise(st.div(vec2(13.7, 8.3)).add(wide.mul(0.35)).add(vec2(t.mul(-0.03), t.mul(0.02)))).rg.sub(0.5).toVar();
    const small = noise(st.div(vec2(4.1, 2.9)).add(vec2(t.mul(0.07), t.mul(-0.05)))).rg.sub(0.5);
    const strand = vec2(at.x.sub(t.mul(pace)).div(71).add(mid.x.mul(0.05)), at.y.div(5.7).add(wide.y.mul(1.3)));
    const lines = noise(strand).rg.sub(0.5).toVar();
    const calmDown = exp(away.mul(-0.006)).mul(0.75).add(0.25);
    const slope = wide.mul(0.34).add(vec2(lines.x.mul(0.1), lines.y.mul(0.62))).add(mid.mul(0.5)).add(small.mul(0.32).mul(exp(away.mul(-0.02)))).mul(calmDown).mul(mix(float(0.3), float(1), e)).toVar();
    const n = normalize(ng.add(along.mul(slope.x)).add(side.mul(slope.y))).toVar();

    // mirrored city
    const facing = clamp(abs(dot(v, n)), 0, 1);
    const f = pow(facing.oneMinus(), 5).mul(0.95).add(mix(float(0.045), float(0.3), below)).toVar();
    const r = reflect(v, n).toVar();
    const blur = mix(float(1.2), float(2.6), smoothstep(20, 300, away));
    const mirrored = space.mirror(p, r, blur).toVar();

    // the ray inside the water, bent towards the normal, in the river's own directions
    const inside = normalize(v.sub(n.mul(dot(v, n))).mul(0.75).sub(n.mul(0.72))).toVar();
    const climb = abs(dot(inside, up)).max(0.3);
    const step1 = vec2(dot(inside, along), dot(inside, side)).div(climb).toVar();
    const deep = body.x.mul(q.mul(q).oneMinus().max(0.05).sqrt()).mul(below).toVar();
    const onTop = st.add(step1.mul(deep)).add(slope.mul(deep).mul(0.55)).toVar();
    const halfway = st.add(step1.mul(deep.mul(0.45))).add(slope.mul(deep).mul(0.3)).toVar();

    // floating lanterns: some on the upper surface, some drawn down into the water. They gather in lanes
    // and clusters as things do in a stream; each has a small bright heart and a wide soft halo.
    const lights = (where: N, cell: number, seed: number, crowd: number, soft: number): N => {
      const grid = where.div(cell).toVar();
      const id = floor(grid).toVar();
      const r1 = hash(id.x.add(id.y.add(300).mul(1327)).add(20000 + seed)).toVar();
      const r2 = hash(id.x.mul(3).add(id.y.add(300).mul(911)).add(50000 + seed)).toVar();
      const spot = fract(grid).sub(0.5).sub(vec2(r1, r2).sub(0.5).mul(0.5)).mul(cell).toVar();
      const dist = length(spot).div(soft).toVar();
      const lane = noise(vec2(id.x.mul(cell).div(310), id.y.mul(cell).div(47)).add(seed * 0.013)).g.mul(0.6).add(noise(id.mul(cell).div(vec2(88, 60)).add(seed * 0.021)).r.mul(0.4));
      const there = step(hash(id.x.mul(7).add(id.y.add(300).mul(77)).add(90000 + seed)), mix(float(0.12), smoothstep(0.46, 0.64, lane).mul(crowd).add(0.02), below)).mul(smoothstep(0.95, 0.84, q.abs()));
      const flame = sin(t.mul(r1.mul(1.4).add(1.1)).add(r2.mul(40))).mul(0.12).add(0.9);
      const own = r2.mul(r2).mul(1.1).add(0.45);
      return mix(vec3(1, 0.36, 0.07), vec3(1, 0.58, 0.2), r1).mul(exp(dist.mul(-1.45)).mul(0.42).add(exp(dist.mul(dist).mul(-8)).mul(2.7 / soft))).mul(smoothstep(2.1 / soft, 1, dist)).mul(there).mul(flame).mul(own);
    };
    const lanterns = lights(onTop, 4.4, 0, 0.95, 1).add(lights(halfway.add(vec2(t.mul(FLOW * 0.35), 0)), 7.3, 7000, 0.75, 1.7).mul(vec3(0.75, 0.6, 0.5)).mul(e)).mul(mix(float(0.4), float(1.1), below)).toVar();

    // hulls: long dark leaves against the light, each with its own lamp
    const cellB = vec2(74, 25);
    const gb = onTop.div(cellB);
    const ib = floor(gb);
    const hb = hash(ib.x.add(ib.y.add(40).mul(37)).add(7000));
    const o = fract(gb).sub(0.5).mul(cellB).sub(vec2(hb.sub(0.5).mul(40), hb.mul(7).fract().sub(0.5).mul(9))).toVar();
    const turned = vec2(o.x.add(o.y.mul(0.25)), o.y.sub(o.x.mul(0.25)));
    const hull = smoothstep(0.12, -0.12, abs(turned.y).sub(float(1.15).mul(pow(max(float(1).sub(turned.x.div(4.4).pow(2)), 0), 0.7)))).mul(step(abs(turned.x), 4.4)).mul(step(hb, 0.6)).mul(below).mul(e).toVar();
    const wake = exp(length(turned.div(vec2(2.2, 1))).mul(-0.9)).mul(step(hb, 0.6)).mul(below).mul(e);

    // fish, half way up, swimming against the stream in loose lines
    const fishy = halfway.add(vec2(t.mul(FLOW + 0.7), 0)).toVar();
    const cellF = vec2(5.2, 2.3);
    const gf = fishy.div(cellF);
    const kf = floor(gf);
    const hf = hash(kf.x.add(kf.y.add(200).mul(531)).add(300000));
    const w = fract(gf).sub(0.5).mul(cellF).sub(vec2(hf.sub(0.5).mul(2), hf.mul(13).fract().sub(0.5).mul(0.9))).toVar();
    const wag = sin(t.mul(hf.mul(3).add(6)).add(w.x.mul(3.2)).add(hf.mul(50))).mul(smoothstep(0.5, -1, w.x)).mul(0.11);
    const wy = abs(w.y.add(wag)).toVar();
    const shoal = smoothstep(0.5, 0.62, noise(kf.div(vec2(21, 9))).r);
    const long = hf.mul(0.35).add(0.6);
    const trunk = smoothstep(0.05, -0.02, wy.sub(float(0.17).mul(pow(max(float(1).sub(w.x.div(long).pow(2)), 0), 0.8)))).mul(step(abs(w.x), long));
    const tail = smoothstep(0.05, -0.02, wy.sub(w.x.negate().sub(long.mul(0.9)).mul(0.75))).mul(step(w.x, long.mul(-0.9))).mul(step(long.mul(-1.38), w.x));
    const fish = max(trunk, tail).mul(shoal).mul(below).mul(e).mul(smoothstep(150, 60, away)).toVar();

    // light that ripples focus: smooth bright loops that open, close and slide, in two sizes
    const loops = (size: number, speed: number, thin: number): N => {
      const w = halfway.add(mid.mul(1.6)).div(size).toVar();
      const k = t.mul(speed);
      const a = sin(w.x.add(sin(w.y.mul(1.3).add(k)).mul(1.15)).add(sin(w.y.mul(0.37)).mul(2.1))).add(sin(w.y.mul(1.12).add(sin(w.x.mul(0.83).sub(k.mul(0.8))).mul(1.25)).add(sin(w.x.mul(0.29)).mul(1.7))));
      return exp(abs(a).mul(-thin));
    };
    const calmPatch = smoothstep(0.38, 0.66, noise(halfway.div(vec2(230, 150))).b);
    const threads = loops(3.4, 0.34, 7).mul(0.65).add(loops(1.55, 0.47, 5).mul(0.4)).mul(calmPatch.mul(0.85).add(0.15)).mul(smoothstep(330, 60, away)).toVar();

    // colour of the water itself: grey-green like the Jialing, thinner and paler towards the edges
    const thin = smoothstep(0.55, 1, q.abs());
    const patch = noise(st.div(vec2(90, 40))).r;
    const depth = q.mul(q).oneMinus().max(0).sqrt().mul(below).toVar(); // how much water the light came through
    const murk = mix(vec3(0.008, 0.017, 0.02), vec3(0.018, 0.036, 0.039), patch).mul(mix(float(1), float(0.5), depth));
    const strands = smoothstep(-0.02, 0.2, lines.x).mul(0.75).add(0.35);
    const clear = exp(depth.mul(-1.7));
    const glowing = vec3(0.05, 0.1, 0.105).mul(threads.mul(1.35).add(0.05)).add(vec3(0.12, 0.062, 0.02).mul(threads.mul(0.5).add(0.05))).mul(below).mul(strands).add(vec3(0.075, 0.12, 0.125).mul(clear.mul(thin)).mul(0.55).mul(below));
    const wash = space.gold.mul(noise(onTop.div(vec2(88, 17))).r.sub(0.36).max(0).mul(0.3)).mul(below);
    // the gold houses, bent and broken by the underside: a long glitter that follows you
    const toHouses = normalize(vec3(p.x.mul(0.35).clamp(-60, 60), 18, -14).sub(p)).toVar();
    const lean = dot(r, toHouses).max(0).toVar();
    const glitter = space.gold.mul(pow(lean, 7).mul(0.17).add(pow(lean, 42).mul(0.95))).mul(smoothstep(330, 90, length(p.xz))).mul(below).mul(e).mul(strands).toVar();
    const through = murk.add(glowing).add(wash).add(lanterns).add(vec3(0.9, 0.42, 0.12).mul(wake).mul(0.5)).mul(hull.mul(0.86).oneMinus()).mul(fish.mul(0.74).oneMinus()).toVar();

    // foam: a broken line where the edge folds over, and streaks that follow the stream
    const lace = noise(vec2(at.x.sub(t.mul(pace)).div(9), at.y.div(5)).add(mid.mul(0.3))).g.mul(0.6).add(noise(vec2(at.x.sub(t.mul(pace)).div(2.3), at.y.div(1.7))).r.mul(0.5));
    const edge = smoothstep(0.8, 0.99, q.abs()).mul(e.mul(0.8).add(0.2));
    const streak = smoothstep(0.66, 0.78, noise(vec2(st.x.div(31), st.y.div(3.3)).add(mid.mul(0.2))).r).mul(0.3).mul(e);
    const foam = smoothstep(0.6, 0.84, lace.add(edge.mul(0.4))).mul(edge.mul(0.9).add(streak)).clamp(0, 1).toVar();
    const lit = vec3(0.2, 0.225, 0.235).add(space.gold.mul(space.hillside(vec3(p.x, p.y.mul(0.25), p.z), face).mul(0.55))).toVar();
    // a sharp glint of the lit cloud on the ripples
    const glint = pow(clamp(r.y.mul(below.oneMinus()), 0, 1), 6).mul(0.02);
    return vec4(mix(mix(through, mirrored, f.clamp(0, 1)).add(glint).add(glitter), lit, foam.mul(0.72)), 1);
  }

  // ------------------------------------------------------------------ what floats on it

  /** Lanterns that ride along the two rims, where they can be seen from below, and some that have drifted off into the air. */
  private lanterns(count: number): THREE.Mesh {
    const g = lanternGeometry(8);
    const i = instanceIndex;
    const m = new THREE.MeshBasicNodeMaterial();
    const r1 = hash(i.add(11)), r2 = hash(i.add(5003)), r3 = hash(i.add(9001)), r4 = hash(i.add(17011));
    const power = varyingProperty('float', 'vLanternPower');
    m.positionNode = Fn(() => {
      const t = this.space.time;
      // most of them in the stretch over the houses
      const s = fract(r1.mul(0.42).add(0.29).add(t.mul(FLOW / (REACH * 2)).mul(0.4))).toVar();
      const free = step(0.72, r4).toVar();
      const inner = r2.sub(0.5).mul(1.7);
      const rim = mix(inner.sign().mul(float(0.97).add(r3.mul(0.07))), inner, step(0.66, r3));
      const f = this.frame(s, mix(rim, inner.mul(1.5), free), float(0.2));
      // the free ones wander below and beside the river
      const down = free.mul(f.e).mul(r3.mul(26).add(4).add(sin(t.mul(0.21).add(r2.mul(30))).mul(2)));
      const at = f.p.sub(vec3(0, down, 0)).add(vec3(sin(t.mul(0.17).add(r1.mul(60))), 0, cos(t.mul(0.14).add(r3.mul(60)))).mul(free).mul(3)).add(vec3(0, free.oneMinus().mul(0.35), 0)).toVar();
      const inGlass = step(length(at.xz.sub(vec2(DOME.centre.x, DOME.centre.z))), float(DOME.radius * 0.9).div(this.space.presence.oneMinus().max(0.0005)));
      // while the river lies in its bed the free ones float on it too
      const size = r2.mul(0.22).add(0.42).mul(inGlass);
      power.assign(sin(t.mul(r1.mul(1.7).add(0.8)).add(r2.mul(50))).mul(0.12).add(0.88));
      normalLocal.assign(normalLocal);
      return positionGeometry.mul(vec3(size, size.mul(0.95), size)).add(at);
    })();
    m.colorNode = Fn(() => lanternLight(power).mul(vec3(1.05, 1.5, 1.4)))();
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.name = 'river lanterns';
    return mesh;
  }

  /** Wooden river boats with a mat roof and a lamp at each end. */
  private wooden(): THREE.InstancedMesh {
    const spots = [[0.462, -0.93], [0.487, -0.97], [0.507, 0.94], [0.522, -0.95], [0.54, -0.9], [0.446, 0.9], [0.43, -0.92], [0.57, 0.95]] as const;
    for (const [s, q] of spots) this.boatSpots.push({ s, q, turn: Math.sin(s * 900) * 0.4 });
    const m = this.space.painted();
    const mesh = new THREE.InstancedMesh(woodenBoat(), m, spots.length);
    mesh.frustumCulled = false;
    mesh.name = 'river boats';
    return mesh;
  }

  /** The same place as in the shader, for the few things moved by hand. */
  placeAt(s: number, q: number, clock: number, out: THREE.Matrix4): THREE.Matrix4 {
    const x = clampN(s, 0, 0.9999) * (K - 1);
    const p = this.points[Math.round(x)]!;
    const e = clampN((clock - clampN((s - 0.2) / 0.6) * LAG) / LIFT);
    const ss = (a: number, b: number): number => { const k = clampN((e - a) / (b - a)); return k * k * (3 - 2 * k); };
    const [e1, e2] = [ss(0.08, 1), ss(0, 0.8)];
    const up = new THREE.Vector3(0, 1, 0).lerp(p.up, e1).normalize();
    const side = new THREE.Vector3(0, 0, 1).lerp(p.side, e1).normalize();
    const half = BED_HALF + (p.half - BED_HALF) * e1;
    const at = new THREE.Vector3(REACH - 2 * REACH * s, WATER, BED_MID);
    at.set(at.x + (p.at.x - at.x) * e1, at.y + (p.at.y - at.y) * e2, at.z + (p.at.z - at.z) * e1);
    at.addScaledVector(side, q * half).addScaledVector(up, 0.5 - q * q * e * (1 - e) * 34);
    const along = side.clone().cross(up).normalize();
    return out.makeBasis(along, up, along.clone().cross(up)).setPosition(at);
  }

  // ------------------------------------------------------------------ drops

  /** Water that falls from the rims and the underside: a curtain while the river rises, single drops afterwards. */
  private spray(count: number): THREE.Mesh {
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    const i = instanceIndex;
    const r1 = hash(i.add(301)), r2 = hash(i.add(7301)), r3 = hash(i.add(19301)), r4 = hash(i.add(40301));
    const show = varyingProperty('float', 'vDrop');
    const T = 3.4;
    const t = this.space.time;
    const age = fract(t.div(T).add(r1)).mul(T).toVar();
    m.positionNode = Fn(() => {
      const s = r2.mul(0.13).add(0.435);
      const rim = r3.sub(0.5).sign().mul(0.985);
      const f = this.frame(s, mix(rim, r3.sub(0.5).mul(1.9), step(0.6, r4)), float(-0.6));
      const pouring = sin(f.e.mul(3.1416)).toVar();
      const keep = step(hash(i.add(77001)), pouring.mul(0.95).add(smoothstep(0.9, 1, f.e).mul(0.3)));
      const p = f.p.sub(vec3(r4.sub(0.5).mul(age).mul(1.2), age.mul(age).mul(4.6), r1.sub(0.5).mul(age).mul(1.2))).toVar();
      const away = length(p.sub(cameraPosition));
      show.assign(keep.mul(step(0.001, f.e)).mul(smoothstep(0, 0.25, age)).mul(smoothstep(T, T - 0.4, age)).mul(smoothstep(1.5, 4, away)).mul(step(0, p.y)));
      return p;
    })();
    m.scaleNode = vec2(r4.mul(0.05).add(0.035), age.mul(0.5).add(0.12)).mul(step(0.01, show));
    m.colorNode = Fn(() => {
      const c = uv().sub(0.5).mul(2);
      const a = smoothstep(1, 0.2, abs(c.x)).mul(smoothstep(1, 0.3, abs(c.y)));
      return vec4(mix(vec3(0.3, 0.38, 0.42), vec3(0.85, 0.5, 0.2), step(0.62, r1)).mul(a).mul(show).mul(0.55), 1);
    })();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    mesh.name = 'falling drops';
    return mesh;
  }

  /** Fine spray torn off the rims, drifting down beside the river. */
  private mist(count: number): THREE.Mesh {
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const i = instanceIndex;
    const [r1, r2, r3] = [hash(i.add(61)), hash(i.add(8061)), hash(i.add(23061))];
    const life = fract(this.space.time.mul(0.07).add(r1)).toVar();
    const look = varyingProperty('vec3', 'vSpray');
    m.positionNode = Fn(() => {
      const f = this.frame(r2.mul(0.36).add(0.3), r3.sub(0.5).sign().mul(r1.mul(0.1).add(0.93)), float(0));
      look.assign(vec3(life, r3, f.e));
      return f.p.add(f.side.mul(r3.sub(0.5).sign().mul(life.mul(5)))).sub(vec3(0, life.mul(life).mul(13), 0));
    })();
    // broad curtains while the river tears loose, wisps afterwards
    const loose = this.space.clock.div(LIFT + LAG).clamp(0, 1).oneMinus();
    m.scaleNode = vec2(life.mul(9).add(r3.mul(4)).add(3)).mul(loose.mul(1.6).add(1));
    m.colorNode = Fn(() => {
      const c = uv().sub(0.5);
      const puff = noise(c.mul(0.7).add(vec2(look.y.mul(17), look.x.mul(0.3)))).r;
      const a = smoothstep(0.5, 0.05, length(c)).mul(smoothstep(0.38, 0.72, puff)).mul(sin(look.x.mul(3.1416))).mul(look.z).mul(0.3);
      return vec4(vec3(0.085, 0.1, 0.108).add(this.space.gold.mul(0.05)), a);
    })();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    mesh.name = 'spray';
    return mesh;
  }

  /** Drops that stopped falling and hang in the air at head height. Touch one and it bursts. */
  private hanging(): { mesh: THREE.Mesh; age: THREE.InstancedBufferAttribute } {
    const random = rng(612);
    const n = 64;
    const at = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const terrace = i < 38;
      const x = terrace ? 45 + random() * 17 : 2 + random() * 32;
      const z = terrace ? -11 + random() * 13 : 27 + random() * 7;
      const y = (terrace ? 13.6 : 1.3) + random() * 2.7;
      // nothing right in front of the globe
      const p = new THREE.Vector3(x, terrace && Math.abs(x - 53) < 1.6 ? y + 2.2 : y, z);
      this.beads.push(p);
      at.set([p.x, p.y, p.z, 0.024 + random() ** 2 * 0.06], i * 4);
    }
    const g = new THREE.IcosahedronGeometry(1, 3);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
    const age = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(99), 1);
    age.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('age', age);
    const m = new THREE.MeshBasicNodeMaterial();
    const a = attribute('at', 'vec4');
    const N0 = varyingProperty('vec3', 'vBead');
    m.positionNode = Fn(() => {
      const t = this.space.time;
      const own = hash(instanceIndex.add(5));
      const q = positionGeometry;
      const old = attribute('age', 'float');
      // it wobbles like a drop in free fall; touched, it opens into a ring and is gone, and slowly grows back
      const wob = sin(t.mul(3.1).add(own.mul(40))).mul(0.07).add(exp(old.mul(-3)).mul(sin(old.mul(24))).mul(0.4));
      const open = smoothstep(0, 0.35, old).mul(smoothstep(0.5, 0.42, old)).mul(2.6);
      const gone = smoothstep(0.35, 0.5, old).mul(smoothstep(9, 6, old)).oneMinus();
      const come = smoothstep(0.75, 1, this.space.over);
      const shape = vec3(q.x.mul(wob.add(1).add(open)), q.y.mul(float(1).sub(wob).mul(open.mul(0.3).oneMinus().max(0.1))), q.z.mul(wob.add(1).add(open)));
      N0.assign(normalize(q));
      return shape.mul(a.w).mul(gone).mul(come).add(a.xyz).add(vec3(0, sin(t.mul(0.4).add(own.mul(30))).mul(0.05), 0));
    })();
    m.colorNode = Fn(() => {
      const nrm = normalize(N0);
      const v = normalize(positionWorld.sub(cameraPosition));
      // a ball of water shows the world upside down
      const bent = normalize(v.sub(nrm.mul(dot(v, nrm).mul(1.35)))).toVar();
      const seen = this.space.mirror(positionWorld, vec3(bent.x, bent.y.negate(), bent.z), float(3));
      const f = pow(float(1).sub(abs(dot(v, nrm))), 3);
      const spark = pow(max(dot(reflect(v, nrm), normalize(vec3(0.2, 0.8, -0.5))), 0), 60);
      return vec4(seen.mul(1.15).add(vec3(0.03, 0.045, 0.05)).add(vec3(0.5, 0.42, 0.3).mul(f).mul(0.5)).add(vec3(1, 0.7, 0.4).mul(spark).mul(1.6)), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = n;
    mesh.frustumCulled = false;
    mesh.name = 'hanging drops';
    return { mesh, age };
  }
  touch(i: number): void {
    this.burst[i] = 0;
  }

  // ------------------------------------------------------------------ per frame

  update(dt: number, clock: number, time: number): void {
    const m = new THREE.Matrix4();
    const sway = new THREE.Matrix4();
    this.boatSpots.forEach((b, i) => {
      this.placeAt(b.s, b.q, clock, m);
      sway.makeRotationFromEuler(new THREE.Euler(Math.sin(time * 0.7 + i) * 0.05, b.turn, Math.sin(time * 0.53 + i * 2) * 0.04));
      this.boats.setMatrixAt(i, m.multiply(sway));
    });
    this.boats.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.burst.length; i++) this.burst[i] = Math.min(99, this.burst[i]! + dt);
    (this.burstAt.array as Float32Array).set(this.burst);
    this.burstAt.needsUpdate = true;
  }
  dispose(): void {
    this.shape.dispose();
  }
}

/** A river boat 7 m long, bow along +x: planks bent round ribs, a roof of woven mats, lamps, an oar. */
export function woodenBoat(): THREE.BufferGeometry {
  const m = new Mass();
  const wood = { color: 0x5a3820 }, dark = { color: 0x2c1a10 }, mat = { color: 0x7d6238 };
  const n = 14;
  const half = 3.5;
  const ring = (k: number): V3[] => {
    const x = (k * 2 - 1) * half;
    const e = Math.abs(k * 2 - 1);
    const w = 0.78 * (1 - e ** 3.2) + 0.12;
    const lift = 0.55 * e ** 3;
    return [[x, 0.42 + lift, -w], [x, 0.05 + lift, -w * 0.82], [x, -0.18 + lift, -w * 0.4], [x, -0.18 + lift, w * 0.4], [x, 0.05 + lift, w * 0.82], [x, 0.42 + lift, w]];
  };
  const c = new THREE.Color(wood.color), d = new THREE.Color(dark.color);
  for (let i = 0; i < n; i++) {
    const [a, b] = [ring(i / n), ring((i + 1) / n)];
    for (let k = 0; k < 5; k++) {
      m.quad(a[k]!, b[k]!, b[k + 1]!, a[k + 1]!, [[0, 0], [1, 0], [1, 1], [0, 1]], [c.r, c.g, c.b, 0.3], [0, k === 2 ? -1 : -0.3, k < 2 ? -1 : k > 2 ? 1 : 0]);
      const inn = (p: V3): V3 => [p[0], p[1] + 0.05, p[2] * 0.93];
      m.quad(inn(a[k]!), inn(b[k]!), inn(b[k + 1]!), inn(a[k + 1]!), [[0, 0], [1, 0], [1, 1], [0, 1]], [d.r, d.g, d.b, 0], [0, 1, k < 2 ? 1 : k > 2 ? -1 : 0]);
    }
    for (const k of [0, 5]) m.bar(dark, a[k]!, b[k]!, 0.07, 0.06);
  }
  for (const x of [-2.2, -1.5, 1.25, 2.1]) m.box(wood, x - 0.14, 0.3, -0.66, x + 0.14, 0.35, 0.66);
  m.box(wood, -1.2, 0.1, -0.6, 1.0, 0.13, 0.6);
  // the mat roof over the stern half
  const arch = 9;
  for (let i = 0; i < arch; i++) {
    const p = (k: number): readonly [number, number] => [Math.cos((k / arch) * Math.PI) * 0.8, 0.4 + Math.sin((k / arch) * Math.PI) * 0.92];
    const [a, b] = [p(i), p(i + 1)];
    m.quad([-2.6, a[1], a[0]], [-0.3, a[1], a[0]], [-0.3, b[1], b[0]], [-2.6, b[1], b[0]], [[0, 0], [2, 0], [2, 1], [0, 1]], [0.2, 0.125, 0.045, 0], [0, a[1] + b[1] - 0.8, a[0] + b[0]]);
    m.quad([-2.6, a[1] - 0.03, a[0] * 0.96], [-0.3, a[1] - 0.03, a[0] * 0.96], [-0.3, b[1] - 0.03, b[0] * 0.96], [-2.6, b[1] - 0.03, b[0] * 0.96], [[0, 0], [2, 0], [2, 1], [0, 1]], [0.36, 0.17, 0.05, 6], [0, -1, 0]);
    if (i % 3 === 0) m.bar(mat, [-2.65, a[1], a[0]], [-0.25, a[1], a[0]], 0.05);
  }
  const lamp = (x: number, y: number): void => {
    m.bar(dark, [x, y - 0.75, 0], [x, y + 0.24, 0], 0.045);
    m.bar(dark, [x, y + 0.22, 0], [x + 0.24 * Math.sign(x), y + 0.22, 0], 0.035);
    m.add({ color: 0xff7a28, glow: 2.2 }, new THREE.SphereGeometry(0.15, 10, 7), x + 0.24 * Math.sign(x), y, 0, [0, 0, 0], [1, 1.15, 1]);
  };
  lamp(3.0, 1.55);
  lamp(-3.1, 1.6);
  m.bar(wood, [-3.3, 0.9, 0.2], [-4.9, -0.5, 0.8], 0.05, 0.07);
  return m.geometry();
}
