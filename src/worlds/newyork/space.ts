import * as THREE from 'three/webgpu';
import { type N, abs, clamp, cos, dot, exp, float, length, log2, max, min, mix, normalize, pow, reflect, select, sign, sin, smoothstep, step, texture, vec2, vec3, If } from '../../core/tsl';
import { StreetSpace } from '../street/space';
import { TIMES, WAIST } from './plan';

/** The light map covers both rows of screens: z along x, height along y. */
const MAP = { z0: -270, z1: 60, high: 48, w: 1024, h: 64 } as const;
/** a wall bends until it has turned this far, radians. Under a right angle, so a slit of sky stays open. */
const ARCH = 1.22;

/**
 * Space and light of Times Square.
 *
 * Two things are different from an ordinary street. The square is a bow tie, so the line of the
 * houses depends on where you are. And there are no lamps to speak of: everything is lit by the
 * screens. They are painted into a map, wall by wall; blurred a little it is what wet asphalt and
 * glass mirror, blurred a lot it is the light on a face.
 *
 * The fold has two parts: the square curls up ahead of you as the street did, and its walls bend
 * over like the ribs of a ship until they are a tunnel.
 */
export class SquareSpace extends StreetSpace {
  override readonly open = 24;
  private readonly walls = new Float32Array(MAP.w * MAP.h * 2 * 4);
  readonly screenLight: THREE.DataTexture;

  constructor() {
    super();
    const t = new THREE.DataTexture(this.walls, MAP.w, MAP.h * 2, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    this.screenLight = t;
    for (let i = 3; i < this.walls.length; i += 4) this.walls[i] = 1;
  }

  /** Paints a lit rectangle of the wall. `colour` gets 0..1 across (growing with z) and up. */
  paint(side: number, z0: number, z1: number, y0: number, y1: number, colour: (u: number, v: number) => readonly [number, number, number]): void {
    const x = (z: number): number => ((z - MAP.z0) / (MAP.z1 - MAP.z0)) * MAP.w;
    const y = (h: number): number => (h / MAP.high) * MAP.h;
    for (let j = Math.max(0, Math.floor(y(y0))); j < Math.min(MAP.h, y(y1)); j++)
      for (let i = Math.max(0, Math.floor(x(z0))); i < Math.min(MAP.w, x(z1)); i++) {
        const c = colour(clampOne((i + 0.5 - x(z0)) / (x(z1) - x(z0))), clampOne((j + 0.5 - y(y0)) / (y(y1) - y(y0))));
        const k = ((j + (side > 0 ? MAP.h : 0)) * MAP.w + i) * 4;
        for (let n = 0; n < 3; n++) this.walls[k + n] = Math.max(this.walls[k + n]!, c[n]!);
      }
  }
  painted(): void {
    this.screenLight.needsUpdate = true;
  }

  front(z: N): N {
    return abs(z.sub(WAIST.z)).mul(WAIST.spread).add(WAIST.half);
  }

  // ------------------------------------------------------------------ fold

  /** What bends with the walls: the houses, and what hangs on them above the heads of the people. 0..1 */
  private arch(p: N): N {
    const f = this.front(p.z);
    const ax = abs(p.x);
    const wall = max(step(f.sub(0.45), ax), step(f.sub(8), ax).mul(step(5.6, p.y)));
    const ahead = smoothstep(-26, 12, this.curlStart.sub(p.z));
    // round the tower the square stays open, or the tower would stand in the way
    return this.lean.mul(wall).mul(ahead).mul(smoothstep(TIMES.front - 4, TIMES.front + 34, p.z));
  }
  /** length along the bent wall: whatever is higher than the arch is squeezed into its end */
  private climb(y: N, f: N, k: N): N {
    const most = f.mul(ARCH);
    return mix(y, most.mul(float(1).sub(exp(y.div(most).negate()))), k.min(1));
  }
  protected override tilt(p: N): N {
    const f = this.front(p.z);
    const k = this.arch(p);
    return this.climb(max(p.y, 0), f, k).mul(k).div(f).mul(sign(p.x));
  }
  override bendPoint(p: N): N {
    const f = this.front(p.z).toVar();
    const lean = this.arch(p).toVar();
    const bow = max(lean.div(f), 1e-6).toVar();
    const s = this.climb(max(p.y, 0), f, lean).toVar();
    const a = s.mul(bow).toVar();
    const half = sin(a.mul(0.5));
    const out = abs(p.x).sub(f).toVar();
    const bent = lean.greaterThan(0.0005);
    const x = select(bent, sign(p.x).mul(f.sub(half.mul(half).mul(2).div(bow)).add(out.mul(cos(a)))), p.x).toVar();
    const y = select(bent, sin(a).div(bow).add(out.mul(sin(a))).add(min(p.y, 0)), p.y).toVar();
    // and then the whole square curls up ahead of you, as the street does
    const k = max(this.curl, 1e-5);
    const t = this.turn(p.z).toVar();
    const rest = max(this.curlStart.sub(p.z), 0).sub(t.div(k));
    const flat = p.z.greaterThan(this.curlStart);
    const h = sin(t.mul(0.5));
    const y2 = y.mul(cos(t)).add(h.mul(h).mul(2).div(k)).add(rest.mul(sin(t)));
    const z2 = this.curlStart.sub(sin(t).div(k)).add(y.mul(sin(t))).sub(rest.mul(cos(t)));
    return vec3(x, select(flat, y, y2), select(flat, p.z, z2));
  }
  /** Towers of 170 metres have to disappear completely. */
  protected override rise(p: N, home: N): N {
    return vec3(p.x, max(p.y.sub(this.grown(home).oneMinus().mul(190)), min(p.y, -0.4)), p.z);
  }

  // ------------------------------------------------------------------ light

  /** Light of the screens on one side, `blur` metres across. */
  override glow(side: N, y: N, z: N, blur: N): N {
    const u = z.sub(MAP.z0).div(MAP.z1 - MAP.z0);
    const v = clamp(y.div(MAP.high), 0.012, 0.985).mul(0.5).add(select(side.greaterThan(0), float(0.5), float(0)));
    const level = log2(max(blur.mul(MAP.w / (MAP.z1 - MAP.z0)), 1));
    const inside = smoothstep(MAP.high + 4, MAP.high - 5, y).mul(smoothstep(-0.5, 0.2, y));
    return texture(this.screenLight, vec2(u, v)).level(min(level, 5)).rgb.mul(inside).mul(this.screens);
  }
  override mirror(p: N, r: N, rough: N): N {
    const side = sign(r.x);
    const run = select(abs(r.x).lessThan(0.001), float(0.001), r.x);
    const near = side.mul(this.front(p.z)).sub(p.x).div(run).max(0.01);
    // the walls are not parallel: look again from where the first guess hits
    const t = side.mul(this.front(clamp(p.z.add(r.z.mul(near)), MAP.z0, MAP.z1))).sub(p.x).div(run).max(0.01).toVar();
    const y = p.y.add(r.y.mul(t));
    const far = exp(t.mul(-0.006));
    const sky = this.fogColor.mul(smoothstep(8, 60, y).mul(0.7).add(0.4));
    return sky.add(this.glow(side, y, p.z.add(r.z.mul(t)), t.mul(rough).mul(1.1).add(0.15)).mul(far));
  }

  /** Light of both walls at a point. `facing` -1..1 says to which side the surface looks. */
  private wash(p: N, facing: N): N {
    const f = this.front(p.z);
    const one = (side: number): N => {
      const away = f.sub(p.x.mul(side)).max(0.5);
      const close = float(1).div(away.mul(away).mul(0.0035).add(1));
      const low = this.glow(float(side), p.y.mul(0.6).add(9), p.z, float(13));
      // high above the screens it is night again
      return low.mul(close).mul(exp(p.y.sub(16).max(0).mul(-0.04))).mul(facing.mul(side).mul(0.5).add(0.5).pow(1.4).mul(0.85).add(0.15));
    };
    return one(-1).add(one(1));
  }

  protected override lampSum(colour: N, roughness: N, mirroring: N): N {
    const albedo = vec3(colour).toVar();
    const rough = float(roughness).toVar();
    const reflectivity = float(mirroring).toVar();
    const p = this.flat;
    const n = this.normal().toVar();
    const v = this.view().toVar();
    const total = vec3(0).toVar();
    // the ground sees both walls, a face mostly one of them
    total.addAssign(albedo.mul(this.wash(p, n.x)).mul(n.y.abs().mul(0.3).add(1)).mul(1.75));
    // what comes from everywhere: haze and snow full of light, less of it higher up
    total.addAssign(albedo.mul(this.screens).mul(vec3(0.75, 0.86, 1.05)).mul(exp(p.y.max(0).mul(-0.045)).mul(0.17).add(0.006)).mul(n.y.mul(0.25).add(0.75)));
    If(this.alarm.w.greaterThan(0), () => {
      const toCar = this.alarm.xyz.sub(p).toVar();
      const gap = dot(toCar, toCar).toVar();
      total.addAssign(albedo.mul(vec3(1, 0.36, 0.04)).mul(this.alarm.w).mul(clamp(dot(n, toCar.div(gap.sqrt())).mul(0.6).add(0.4), 0, 1)).mul(float(5).div(gap.add(1.6))));
    });
    const f = reflectivity.add(reflectivity.oneMinus().mul(pow(clamp(float(1).sub(dot(n, v)), 0, 1), 5))).mul(rough.oneMinus().mul(rough.oneMinus())).toVar();
    const bounce = reflect(v.negate(), n).toVar();
    // a little more than a real puddle gives back: what one remembers of a wet night
    total.addAssign(this.mirror(p, bounce, rough).mul(f).mul(2));
    If(max(this.flash.x, max(this.flash.y, this.flash.z)).greaterThan(0), () => {
      total.addAssign(albedo.mul(this.flash).mul(n.y.mul(0.35).add(0.65)));
      total.addAssign(this.flash.mul(f).mul(smoothstep(0.05, 0.5, bounce.y)));
    });
    // the tower with its stack of screens, seen from the north
    const to = vec3(0, 30, TIMES.front + 1).sub(p).toVar();
    const gap2 = dot(to, to).toVar();
    const ahead = smoothstep(0, 4, to.z.negate());
    total.addAssign(albedo.mul(this.beacon).mul(clamp(dot(n, to.div(gap2.sqrt())).mul(0.7).add(0.3), 0, 1)).mul(float(1500).div(gap2.add(900))).mul(ahead));
    // the same tower mirrored in the wet ground: a long streak, wider the rougher it is
    const run = to.z.div(bounce.z.min(-0.04)).toVar();
    const hit = p.add(bounce.mul(run)).toVar();
    const soft = rough.mul(run).mul(0.35).add(0.6).toVar();
    const half = TIMES.w / 2;
    const seen = smoothstep(soft.add(half), max(float(half).sub(soft), 0), abs(hit.x)).mul(smoothstep(-2, 12, hit.y)).mul(smoothstep(90, 60, hit.y));
    total.addAssign(this.beacon.mul(seen).mul(float(half).div(soft.add(half))).mul(3).mul(f).mul(ahead).mul(step(bounce.z, -0.04)));
    const desk = normalize(vec3(-0.45, 0.75, 0.4));
    total.addAssign(albedo.mul(vec3(1, 0.66, 0.38)).mul(clamp(dot(n, desk), 0, 1).mul(0.8).add(0.1)).mul(this.deskLight));
    return total;
  }

  /** Light on snow, paper and steam. */
  protected override airSum(p: N): N {
    const both = this.wash(p, float(0)).mul(0.75);
    const tower = length(p.xz.sub(vec2(0, TIMES.front)));
    return both.add(this.screens.mul(0.07)).add(this.beacon.mul(float(7).div(tower.add(20))).mul(0.5));
  }

  override dispose(): void {
    super.dispose();
    this.screenLight.dispose();
  }
}
const clampOne = (v: number): number => Math.min(1, Math.max(0, v));
