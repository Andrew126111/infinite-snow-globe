import * as THREE from 'three/webgpu';
import { noise } from '../../materials/noise';
import {
  type N, Fn, If, abs, clamp, cross, dot, exp, float, fog, length, max, min, mix, normalLocal, normalWorld, normalize, positionLocal, positionView, positionWorld, pow, reflect, smoothstep, texture, uniformArray, vec2, vec3,
} from '../../core/tsl';
import type { Fireworks } from '../fireworks';
import { StreetSpace } from '../street/space';
import { DISC, LAMPS } from './plan';

/** The lamp map covers this rectangle, in cells of 3 m. */
const MAP = { x0: -555, x1: 96, z0: -72, z1: 84, cell: 3 };
const W = (MAP.x1 - MAP.x0) / MAP.cell;
const H = (MAP.z1 - MAP.z0) / MAP.cell;

/**
 * The street's light and snow, for a place where lamps do not stand in a pattern.
 *
 * In the snow city the nearest lamps are found with arithmetic. Here a small map says, for every
 * 3 x 3 m of ground, which four lamps matter there, and each pixel adds up just those four. Any
 * number of lamps costs the same.
 *
 * Everything else (materials, props, window glass) works with either, because this class keeps the
 * street's interface. There is no fold here, so those functions do nothing.
 */
export class CampusSpace extends StreetSpace {
  /** place and strength of every lamp; the last one is dark and stands for "none" */
  private readonly lampAt = uniformArray([...LAMPS.map((l) => new THREE.Vector4(l.x, l.y, l.z, l.power)), new THREE.Vector4(0, -99, 0, 0)]);
  /** colour and kind */
  private readonly lampKind = uniformArray([...LAMPS.map((l) => new THREE.Vector4(...l.colour, l.mode)), new THREE.Vector4()]);
  /** the tree that stands in its light: x, z, trunk radius; and how far the lamp reaches */
  private readonly lampTree: N;
  private readonly trees = [...LAMPS.map((l) => new THREE.Vector4(999, 999, 0, l.range)), new THREE.Vector4(999, 999, 0, 1)];
  private readonly map: THREE.DataTexture;
  readonly moonDir = new THREE.Vector3(-0.46, 0.5, -0.62).normalize();

  constructor(private readonly fireworks: Fireworks) {
    super(false);
    this.lampTree = uniformArray(this.trees);
    this.lampColor.value.setRGB(1, 0.68, 0.4);
    this.fogColor.value.setRGB(0.024, 0.032, 0.054);
    this.fogDensity.value = 0.0021;
    this.curlStart.value = -9999;
    this.tram.value.set(0, 0, 9999, 0);
    const data = new Float32Array(W * H * 4).fill(LAMPS.length);
    this.map = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
    this.map.minFilter = this.map.magFilter = THREE.NearestFilter;
    this.map.needsUpdate = true;
  }

  /** Works out the lamp map. */
  async prepare(rest: () => Promise<void>): Promise<void> {
    const dark = LAMPS.length;
    const data = this.map.image.data as Float32Array;
    for (let j = 1; j < H - 1; j++) {
      await rest();
      for (let i = 1; i < W - 1; i++) {
        const x = MAP.x0 + (i + 0.5) * MAP.cell;
        const z = MAP.z0 + (j + 0.5) * MAP.cell;
        const best = LAMPS.map((l, k) => {
          const d = Math.max(0, Math.hypot(l.x - x, l.z - z) - MAP.cell * 0.7);
          return { k, w: d > l.range ? 0 : (l.power * (1 - (d / l.range) ** 2) ** 2) / (d * d + 6) };
        }).filter((b) => b.w > 0).sort((a, b) => b.w - a.w);
        for (let n = 0; n < 4; n++) data[(j * W + i) * 4 + n] = best[n]?.k ?? dark;
      }
    }
    this.map.needsUpdate = true;
  }

  /** Tells the lanterns which trunks stand in their light. The nearest one throws a shadow over the snow. */
  setTrunks(trunks: readonly { x: number; z: number; r: number }[]): void {
    LAMPS.forEach((l, i) => {
      if (l.mode === 1) return;
      const gap = (t: { x: number; z: number }): number => Math.hypot(t.x - l.x, t.z - l.z);
      const near = trunks.filter((t) => gap(t) > 1).sort((a, b) => gap(a) - gap(b))[0];
      if (near && gap(near) < 13) this.trees[i]!.set(near.x, near.z, near.r, l.range);
    });
  }

  // ------------------------------------------------------------------ no fold

  override bendPoint(p: N): N {
    return p;
  }
  override bendDir(d: N): N {
    return d;
  }
  override unbendDir(d: N): N {
    return d;
  }
  override bendCpu(p: THREE.Vector3): THREE.Vector3 {
    return p;
  }

  // ------------------------------------------------------------------ inside the globe and out

  /** How far the ground reaches: a plate in the globe, endless once you are inside. */
  private reachOut(): N {
    return float(DISC).div(this.presence.oneMinus().max(0.0005));
  }
  /** What stands further out than this is still wholly under the plate. */
  risenTo(presence: number): number {
    return presence >= 1 ? Infinity : DISC / (1 - presence) - 8;
  }
  override grown(distance: N): N {
    return smoothstep(this.reachOut().sub(8), this.reachOut().sub(28), distance);
  }
  /** Nothing to cut: whatever lies beyond the edge is pulled in under the plate instead, in the vertex shader. */
  override cutOff(): void {}

  override vertex(move?: (p: N) => N, relief = false, far = false, home?: N): N {
    return Fn(() => {
      const start = positionLocal.toVar();
      const p = (move ? move(start) : start).toVar();
      this.flat.assign(p);
      if (move && relief) {
        const e = 0.09;
        const dx = move(start.add(vec3(e, 0, 0))).sub(p);
        const dz = move(start.add(vec3(0, 0, e))).sub(p);
        normalLocal.assign(normalize(cross(dz, dx)));
      }
      if (!far) return p;
      // houses beyond the plate wait under the snow and rise as the ground grows past them
      const up = this.grown(home ?? length(p.xz)).toVar();
      const y = max(p.y.sub(up.oneMinus().mul(34)), min(p.y, -0.8));
      const pull = min(float(1), this.reachOut().sub(0.6).div(length(p.xz).max(1)));
      return vec3(p.x.mul(pull), y, p.z.mul(pull));
    })();
  }
  /** People and other things that place themselves: up with the ground they stand on. */
  risen(p: N): N {
    return vec3(p.x, p.y.sub(this.grown(length(p.xz)).oneMinus().mul(34)), p.z);
  }
  /** The same for the ground itself: it ends in a clean round edge. */
  groundVertex(): N {
    return Fn(() => {
      const p = positionLocal.toVar();
      this.flat.assign(p);
      const pull = min(float(1), this.reachOut().div(length(p.xz).max(1))).toVar();
      return vec3(p.x.mul(pull), mix(float(-0.6), p.y, smoothstep(0.985, 1, pull)), p.z.mul(pull));
    })();
  }

  // ------------------------------------------------------------------ light

  override glow(): N {
    return vec3(0);
  }

  /** What glossy things see: a dark horizon with the odd light, and the sky. */
  override mirror(p: N, r: N, rough: N): N {
    const up = smoothstep(-0.02, 0.5, r.y);
    const lights = pow(noise(vec2(r.x.sub(r.z).mul(0.9).add(p.x.mul(0.01)), r.y.mul(0.7))).g, 9).mul(smoothstep(0.35, 0.05, abs(r.y))).mul(rough.oneMinus());
    return mix(this.fogColor.mul(0.7), this.fogColor.mul(2.1), up).add(this.lampColor.mul(lights).mul(1.4));
  }

  /** Numbers of the four lamps that matter at a point. */
  private lampsNear(p: N): N[] {
    const ids = texture(this.map, vec2(p.x.sub(MAP.x0).div(MAP.x1 - MAP.x0), p.z.sub(MAP.z0).div(MAP.z1 - MAP.z0))).level(0).toVar();
    return [ids.x, ids.y, ids.z, ids.w].map((v) => v.add(0.5).toInt());
  }
  /** Brightness of one lamp at a point, before the angle of the surface. */
  private reach(lamp: N, kind: N, range: N, d2: N, l: N): N {
    const fade = clamp(float(1).sub(d2.div(range.mul(range))), 0, 1);
    const flood = kind.sub(1).abs().lessThan(0.5);
    // a lantern's cap shades what is above it; a floodlight only shines up
    const cap = flood.select(smoothstep(0.02, 0.4, l.y.negate()), kind.lessThan(0.5).select(smoothstep(-0.35, 0.25, l.y), float(1)));
    return lamp.w.mul(fade.mul(fade)).mul(cap).mul(flood.select(float(95).div(d2.add(30)), float(30).div(d2.add(0.8))));
  }

  /** Light of the fireworks. Until the first fuse burns there is none, and nothing is worked out. */
  private bursts(p: N, n: N | null = null, wrap = 0.15): N {
    return Fn(() => {
      const c = vec3(0).toVar();
      If(this.fireworks.fade.greaterThan(0.001), () => {
        c.assign(this.fireworks.light(p, n, wrap));
        // red and gold bursts together would turn limestone pink: a good part of it arrives as plain light
        c.assign(mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), 0.25));
      });
      return c;
    })();
  }

  /** @param shadows trunks between a lamp and this point throw shadows; for the ground */
  override lamps(albedo: N, rough: N, reflectivity: N = float(0.04), shadows = false): N {
    return Fn(() => {
      const p = this.flat;
      const n = this.normal().toVar();
      const v = this.view().toVar();
      const total = vec3(0).toVar();
      const a = rough.mul(rough).max(0.002).toVar();
      const a2 = a.mul(a);
      for (const id of this.lampsNear(p)) {
        const lamp = this.lampAt.element(id).toVar();
        const kind = this.lampKind.element(id).toVar();
        const tree = this.lampTree.element(id).toVar();
        const to = lamp.xyz.sub(p).toVar();
        const d2 = dot(to, to).toVar();
        // most of the four are out of reach or behind the surface: then there is nothing to work out
        If(lamp.w.greaterThan(0).and(d2.lessThan(tree.w.mul(tree.w))).and(dot(n, to).greaterThan(0)), () => {
          const l = to.div(d2.sqrt()).toVar();
          const nl = clamp(dot(n, l), 0, 1).toVar();
          const h = normalize(l.add(v));
          const nh = clamp(dot(n, h), 0, 1);
          const denom = nh.mul(nh).mul(a2.sub(1)).add(1);
          const spec = a2.div(denom.mul(denom).mul(3.1416)).mul(0.25).div(max(nl.max(dot(n, v)).mul(0.9), 0.08)).min(30);
          const fresnel = reflectivity.add(reflectivity.oneMinus().mul(pow(clamp(float(1).sub(dot(h, v)), 0, 1), 5)));
          let power = this.reach(lamp, kind.w, tree.w, d2, l);
          if (shadows) {
            // how far is this point from the line that runs from the lamp through the trunk?
            const ray = p.xz.sub(lamp.xz).toVar();
            const len = length(ray).toVar();
            const dir = ray.div(len.max(0.01));
            const to2 = tree.xy.sub(lamp.xz).toVar();
            const along = dot(to2, dir).toVar();
            const off = abs(to2.x.mul(dir.y).sub(to2.y.mul(dir.x)));
            const soft = len.sub(along).max(0).mul(0.03).add(0.02).toVar();
            const shade = smoothstep(tree.z.add(soft), tree.z.sub(soft).max(0), off).mul(smoothstep(0, 0.3, len.sub(along))).mul(smoothstep(0, 0.5, along));
            power = power.mul(shade.mul(0.8).oneMinus());
          }
          total.addAssign(kind.rgb.mul(albedo.mul(0.318).add(spec.mul(fresnel)).mul(nl).mul(power)));
        });
      }
      total.mulAssign(this.lampPower);
      // every burst in the sky colours the snow and the walls
      total.addAssign(albedo.mul(this.bursts(p, n, 0.3)));
      const f = reflectivity.add(reflectivity.oneMinus().mul(pow(clamp(float(1).sub(dot(n, v)), 0, 1), 5))).mul(rough.oneMinus().mul(rough.oneMinus()));
      total.addAssign(this.mirror(p, reflect(v.negate(), n), rough).mul(f));
      // the desk lamp of the room outside shines into the globe
      const desk = normalize(vec3(-0.35, 0.7, 0.62));
      total.addAssign(albedo.mul(vec3(1, 0.66, 0.38)).mul(clamp(dot(n, desk), 0, 1).mul(0.8).add(0.1)).mul(this.deskLight));
      return total;
    })();
  }

  /** Lamp and firework light on something that moves on its own, like people: matt, and from its real position. */
  matt(albedo: N): N {
    return Fn(() => {
      const p = positionWorld;
      const n = normalWorld.toVar();
      const total = vec3(0).toVar();
      for (const id of this.lampsNear(p)) {
        const lamp = this.lampAt.element(id).toVar();
        const kind = this.lampKind.element(id).toVar();
        const to = lamp.xyz.sub(p).toVar();
        const d2 = dot(to, to).toVar();
        const l = to.div(d2.sqrt()).toVar();
        total.addAssign(kind.rgb.mul(this.reach(lamp, kind.w, this.lampTree.element(id).w, d2, l)).mul(clamp(dot(n, l).mul(0.85).add(0.15), 0, 1)));
      }
      return albedo.mul(total.mul(0.318).mul(this.lampPower).add(this.bursts(p, n, 0.35)).add(vec3(1, 0.66, 0.38).mul(this.deskLight).mul(0.3)));
    })();
  }

  /** Lamp light on something without a surface: flakes, breath. */
  override air(p: N): N {
    return Fn(() => {
      const total = vec3(0).toVar();
      for (const id of this.lampsNear(p)) {
        const lamp = this.lampAt.element(id).toVar();
        const kind = this.lampKind.element(id).toVar();
        const to = lamp.xyz.sub(p).toVar();
        const d2 = dot(to, to).toVar();
        total.addAssign(kind.rgb.mul(this.reach(lamp, kind.w, this.lampTree.element(id).w, d2, to.div(d2.sqrt()))).mul(0.107));
      }
      return total.mul(this.lampPower).add(this.bursts(p).mul(0.4));
    })();
  }

  override fogNode(): N {
    const d = max(length(positionView).sub(this.fogStart), 0);
    const density = this.fogDensity.add(this.storm.mul(this.storm).mul(0.012)).mul(this.presence);
    const amount = float(1).sub(exp(d.mul(density).negate())).min(0.94);
    // a town glows a little under low cloud
    const warm = this.lampColor.mul(0.012).mul(exp(positionWorld.y.max(0).mul(-0.05)));
    return fog(this.fogColor.add(warm), amount);
  }

  override dispose(): void {
    this.map.dispose();
    super.dispose();
  }
}
