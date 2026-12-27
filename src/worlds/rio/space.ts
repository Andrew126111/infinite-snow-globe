import * as THREE from 'three/webgpu';
import {
  type N, Fn, If, Loop, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, fog, fract, length, lights, max, min, mix, normalWorld, normalize, positionView, positionWorld, pow, reflect, select, smoothstep,
  texture, uniform, uniformArray, varying, vec2, vec3, vec4,
} from '../../core/tsl';
import { noise } from '../../materials/noise';
import type { Fireworks } from '../fireworks';
import { ARCH, DOME } from './plan';

/** Small flames whose light is worked out one by one: groups of candles and the lamps of the kiosk. */
export const LAMPS = 7;
/** What the mirror picture of the town shows: metres to each side, and from which height to which. */
export const PICTURE = { half: 340, low: 0, high: 120, plane: -50 } as const;

/**
 * Light, air and mirrors shared by everything in Copacabana.
 *
 * Tall floodlights along the avenue shine over the sand towards the sea; that cool white light is what a
 * night photo of this beach shows first. On top of it come the fireworks, the candles, and, once the
 * sea stands, moving lines of light that fall through the water.
 */
export class RioSpace {
  readonly time = uniform(0);
  readonly presence = uniform(0);
  readonly storm = uniform(0.1);
  readonly deskLight = uniform(0);
  readonly fogStart = uniform(0);
  readonly calm = uniform(0);
  /** seconds since midnight, negative before */
  readonly clock = uniform(-99);
  /** 0..1 how far the sea has risen */
  readonly rise = uniform(0);
  /** how far up the sand the water reaches */
  readonly edge = uniform(66);
  /** 0..1 foam left behind when the sea has lain down */
  readonly foam = uniform(0);
  readonly lamps = uniformArray(Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -999, 0, 0)));
  readonly night = new THREE.HemisphereLight(0x6f86a8, 0x6d6250, 0.34);
  readonly lightsNode = lights([this.night]);

  readonly town = new THREE.RenderTarget(1536, 272, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  private readonly blank = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType });
  private readonly view = texture(this.blank.texture);
  /** Lets everything wet see the picture, or not: nothing may read what it is drawn into. */
  showPicture(on: boolean): void {
    this.view.value = (on ? this.town : this.blank).texture;
  }

  constructor(readonly fireworks: Fireworks) {
    this.night.position.set(0, 1, 0);
  }

  // ------------------------------------------------------------------ the globe opens

  private edgeOfGlass(): N {
    return float(DOME.radius * 0.93).div(this.presence.oneMinus().max(0.0005));
  }
  /** 0 = not there yet, 1 = standing. Things outside the glass rise out of the ground. */
  grown(p: N): N {
    return smoothstep(this.edgeOfGlass(), this.edgeOfGlass().mul(0.86), length(p.xz.sub(vec2(DOME.centre.x, DOME.centre.z))));
  }
  /** Pulls ground that would lie outside the glass in to its rim, so it flows outwards as the globe opens. */
  flow(p: N): N {
    const m = vec2(DOME.centre.x, DOME.centre.z);
    const d = length(p.xz.sub(m)).max(0.01).toVar();
    const k = min(d, this.edgeOfGlass()).div(d).toVar();
    const at = m.add(p.xz.sub(m).mul(k));
    return vec3(at.x, p.y.sub(k.oneMinus().mul(60)), at.y);
  }

  /** where the camera is */
  readonly eye = uniform(new THREE.Vector3());
  /**
   * The bay is four kilometres long and the Sugarloaf stands behind it, but the camera sees 1.5 km. So whatever
   * is further than 850 m is pulled towards the eye along its own line of sight: it covers exactly the same spot.
   */
  pull(p: N): N {
    const way = p.sub(this.eye).toVar();
    const d = length(way).max(1).toVar();
    return select(d.greaterThan(850), this.eye.add(way.mul(d.sub(850).mul(0.13).add(850).min(1385).div(d))), p);
  }

  // ------------------------------------------------------------------ light

  /** The floodlights on the avenue: strong on the sand, spent a good way out over the water. */
  floods(p: N, n: N): N {
    const out = p.z.sub(this.bend(p.x));
    const beach = exp(max(out.sub(6), 0).div(-58)).mul(smoothstep(-22, 4, out).mul(0.85).add(0.15));
    // masts stand apart, so the light comes in wide pools
    const pools = p.x.div(46).mul(6.2832).cos().mul(0.13).mul(smoothstep(60, 10, out)).add(0.95);
    const facing = clamp(dot(n, vec3(0.12, 0.62, -0.78)).mul(0.72).add(0.28), 0, 1);
    const low = exp(max(p.y.sub(7), 0).div(-16));
    return vec3(0.9, 0.96, 1).mul(beach).mul(pools).mul(facing).mul(low).mul(0.62)
      .add(vec3(1, 0.62, 0.32).mul(smoothstep(4, -14, out)).mul(low).mul(0.24).mul(n.y.mul(0.3).add(0.7)));
  }
  bend(x: N): N {
    return x.mul(x).div(select(x.greaterThan(0), float(10000), float(4600)));
  }
  /** Light that falls through standing water: slow moving lines, as on the floor of a pool. */
  throughWater(p: N, n: N): N {
    return Fn(() => {
      const c = vec3(0).toVar();
      If(this.rise.greaterThan(0.02), () => {
        const q = p.xz.add(p.y.mul(vec2(0.4, 0.5)));
        const t = this.time;
        const a = noise(q.div(15).add(vec2(t.mul(0.012), t.mul(0.007)))).r;
        const b = noise(q.div(11).sub(vec2(t.mul(0.008), t.mul(-0.013))).add(a.mul(0.2))).r;
        const line = pow(float(1).sub(abs(a.add(b).sub(1)).mul(2.6)).clamp(0, 1), 3);
        const under = smoothstep(46, 24, abs(p.z.sub(ARCH.z))).mul(smoothstep(190, 90, abs(p.x.sub(ARCH.x))));
        c.assign(vec3(0.3, 0.72, 0.68).mul(line.mul(0.5).add(0.17)).add(vec3(0.5, 0.32, 0.14).mul(line).mul(0.3)).mul(clamp(n.y.mul(0.6).add(0.45), 0, 1)).mul(under).mul(smoothstep(0.35, 1, this.rise)));
      });
      return c;
    })();
  }
  /** Bursts in the sky. Before midnight there are none, and nothing is worked out. */
  bursts(p: N, n: N | null, wrap = 0.3): N {
    return Fn(() => {
      const c = vec3(0).toVar();
      If(this.fireworks.fade.greaterThan(0.001), () => {
        c.assign(this.fireworks.light(p, n, wrap));
      });
      return c;
    })();
  }
  candles(p: N, n: N): N {
    return Fn(() => {
      const total = vec3(0).toVar();
      Loop(LAMPS, ({ i }: { i: N }) => {
        const l = this.lamps.element(i).toVar();
        const to = l.xyz.sub(p).toVar();
        const d2 = dot(to, to).toVar();
        total.addAssign(vec3(1, 0.5, 0.18).mul(l.w.div(d2.add(0.3)).min(2.2)).mul(clamp(dot(n, to.div(d2.sqrt().max(0.01))).mul(0.75).add(0.25), 0, 1)));
      });
      return total;
    })();
  }
  /** Everything that lights a surface besides Three's own light. */
  light(p: N, n: N, o: { small?: boolean; bursts?: boolean } = {}): N {
    let c: N = this.floods(p, n).add(this.throughWater(p, n));
    if (o.bursts !== false) c = c.add(this.bursts(p, n).mul(0.9));
    if (o.small) c = c.add(this.candles(p, n));
    return c.add(vec3(1, 0.72, 0.45).mul(clamp(dot(n, normalize(vec3(-0.45, 0.75, 0.4))), 0, 1).mul(0.6).add(0.06)).mul(this.deskLight));
  }
  /** The same for people, whose material brings its own colours. */
  onPeople(albedo: N): N {
    return albedo.mul(this.light(positionWorld, normalWorld, { small: true }));
  }

  /** Finishes a material that stands in this light. `normal` is in world space. */
  finish(m: THREE.MeshStandardNodeMaterial, o: { albedo: N; rough: N; normal?: N; extra?: N; ao?: N; small?: boolean }): THREE.MeshStandardNodeMaterial {
    m.lightsNode = this.lightsNode;
    m.colorNode = vec4(o.albedo, 1);
    m.roughnessNode = o.rough;
    if (o.ao) m.aoNode = o.ao;
    let glow = o.albedo.mul(this.light(positionWorld, o.normal ?? normalWorld, { small: o.small ?? false })).mul(o.ao ?? 1);
    if (o.extra) glow = glow.add(o.extra);
    m.emissiveNode = glow;
    return m;
  }

  /** Painted things made of quads: colour, own light and polish come with every point (see Mass). */
  painted(o: { small?: boolean; twist?: N } = {}): THREE.MeshStandardNodeMaterial {
    const tag = varying(attribute('tag', 'vec4'));
    const glow = floor(tag.w.add(0.002)).div(10);
    const polish = fract(tag.w.add(0.002));
    const p = positionWorld;
    const worn = noise(vec2(p.x.add(p.z), p.y).div(1.9)).r.mul(0.35).add(noise(vec2(p.x.sub(p.z), p.y.mul(0.3)).div(0.7)).g.mul(0.25)).add(0.72);
    const v = normalize(p.sub(cameraPosition));
    const f = pow(clamp(dot(v, normalWorld).abs().oneMinus(), 0, 1), 4).mul(polish).mul(0.7);
    return this.finish(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), {
      albedo: tag.rgb.mul(worn), rough: mix(float(0.88), float(0.25), polish), extra: tag.rgb.mul(glow).add(this.sky(reflect(v, normalWorld)).mul(f)), small: o.small ?? false,
    });
  }

  // ------------------------------------------------------------------ mirrors

  /** What a mirrored ray meets: the lit town, the bursts over the sea, or the night. */
  mirror(p: N, r: N, blur: N, spread: N): N {
    return Fn(() => {
      const c = this.sky(r).toVar();
      If(r.z.lessThan(-0.012), () => {
        const t = float(PICTURE.plane).add(this.bend(p.x)).sub(p.z).min(-3).div(r.z).toVar();
        const hit = p.add(r.mul(t)).toVar();
        const st = vec2(hit.x.div(PICTURE.half * 2).add(0.5), hit.y.sub(PICTURE.low).div(PICTURE.high - PICTURE.low)).toVar();
        const inside = smoothstep(0.5, 0.42, abs(st.x.sub(0.5))).mul(smoothstep(1, 0.8, st.y));
        const seen = this.view.sample(vec2(st.x, st.y.oneMinus())).level(blur).toVar();
        c.assign(mix(c, seen.rgb.add(c.mul(seen.a.oneMinus())), inside));
      });
      // the standing water, bright and green-blue, with the light that moves in it
      If(this.rise.greaterThan(0.03).and(r.z.greaterThan(0.02)), () => {
        const here = this.rise.mul(smoothstep(235, 70, abs(p.x.sub(ARCH.x))));
        const hit = p.add(r.mul(float(ARCH.z + 17).add(this.bend(p.x)).sub(p.z).max(1).div(r.z))).toVar();
        const top = here.mul(14.5);
        const wave = noise(vec2(hit.x.div(9), hit.y.div(16).add(this.time.mul(0.03)))).r;
        c.assign(mix(c, vec3(0.05, 0.21, 0.2).mul(wave.mul(1.3).add(0.35)), smoothstep(top.add(1.5), top.sub(2.5), hit.y).mul(smoothstep(0.05, 0.4, here)).mul(0.9)));
      });
      If(this.fireworks.fade.greaterThan(0.001), () => {
        const sum = vec3(0).toVar();
        for (let i = 0; i < 4; i++) {
          const at = this.fireworks.lightAt.element(i);
          const to = at.xyz.sub(p).toVar();
          const d2 = dot(to, to).toVar();
          // on wet sand and moving water a light becomes a long streak towards the eye
          const d = to.div(d2.sqrt().max(1)).toVar();
          const aside = r.x.mul(d.z).sub(r.z.mul(d.x)), above = r.y.sub(d.y);
          const near = aside.mul(aside).mul(1.6).add(above.mul(above).mul(0.16)).mul(spread).negate().toVar();
          sum.addAssign(this.fireworks.lightColour.element(i).rgb.mul(exp(near).add(exp(near.mul(0.12)).mul(0.12))).div(d2.add(at.w)));
        }
        c.addAssign(sum.mul(this.fireworks.lightPower).mul(this.fireworks.fade).mul(7).min(3));
      });
      return c;
    })();
  }

  // ------------------------------------------------------------------ air

  /** A warm, damp night: deep blue above, a pale band where the town shines into the haze. */
  sky(d: N): N {
    const low = exp(max(d.y, 0).mul(-5));
    const land = smoothstep(0.35, -0.8, d.z.sub(d.x.mul(0.25)));
    return mix(vec3(0.010, 0.015, 0.03), vec3(0.036, 0.048, 0.07), low).add(vec3(0.085, 0.058, 0.036).mul(low).mul(land.mul(0.85).add(0.15)));
  }
  fogNode(): N {
    const d = max(length(positionView).sub(this.fogStart), 0);
    const density = this.storm.mul(this.storm).mul(0.0025).add(0.00042).mul(this.presence.mul(0.85).add(0.15)).mul(exp(max(positionWorld.y, 0).mul(-0.004)));
    const way = normalize(positionWorld.sub(cameraPosition));
    // smoke and spray take the colour of whatever bursts above them
    return fog(this.sky(way).add(vec3(this.fireworks.lightAmbient).mul(this.fireworks.fade).mul(0.5).min(0.06)), float(1).sub(exp(d.mul(density).negate())));
  }

  dispose(): void {
    this.town.dispose();
    this.blank.dispose();
  }
}
