import * as THREE from 'three/webgpu';
import {
  type N, Fn, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, fog, fract, length, lights, max, min, mix, normalWorld, normalize, positionView, positionWorld, pow, reflect, select, smoothstep,
  texture, uniform, uniformArray, varying, vec2, vec3, vec4,
} from '../../core/tsl';
import { noise } from '../../materials/noise';
import { DOME, WATER } from './plan';

/** Small lamps whose light is worked out one by one: lanterns of the stair and the terrace. */
export const LAMPS = 10;
/** What the two mirror pictures show: metres to each side, and from which height to which. */
export const PICTURE = { half: 300, low: -12, high: 214, south: -4, north: 640 } as const;
/** And the picture from above. */
export const PLAN_VIEW = { x: 0, z: 0, half: 160, deep: 80 } as const;

/**
 * Light, mist and mirrors shared by everything in Chongqing.
 *
 * There is no sun or moon: a low cloud holds the light of the city. The houses are lit by thousands of
 * lamps under their eaves, far too many to work out, so their light is a simple field that fades with
 * the distance from the hillside. Everything wet shows the houses again: they are photographed three
 * times while the place loads (from the river, from the far bank, from above), and water and wet stone
 * look their mirrored rays up in those pictures.
 */
export class RiverSpace {
  readonly time = uniform(0);
  readonly presence = uniform(0);
  readonly storm = uniform(0.1);
  readonly deskLight = uniform(0);
  readonly fogStart = uniform(0);
  /** seconds since the river began to rise; negative before */
  readonly clock = uniform(-99);
  /** 0..1 how much of the river hangs overhead */
  readonly over = uniform(0);
  readonly calm = uniform(0);
  readonly lamps = uniformArray(Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -999, 0, 0)));
  /** the cloud lit from below, as one very soft light from the river side */
  readonly cloud = new THREE.DirectionalLight(new THREE.Color(0.62, 0.72, 0.86), 0.5);
  readonly lightsNode: N = lights([this.cloud]);
  readonly gold = vec3(1, 0.55, 0.155);

  readonly south = picture(1536, 580);
  readonly north = picture(1024, 386);
  readonly above = picture(1024, 512);

  /** stand-in for the pictures while they are being taken: nothing may read what it is drawn into */
  private readonly blank = picture(4, 4);
  private readonly views = { south: texture(this.blank.texture), north: texture(this.blank.texture), above: texture(this.blank.texture) };
  /** Lets everything wet see the pictures, or not. */
  showPictures(on: boolean): void {
    for (const k of ['south', 'north', 'above'] as const) this.views[k].value = (on ? this[k] : this.blank).texture;
  }

  constructor() {
    this.cloud.position.set(0.25, 1, 0.55);
  }

  // ------------------------------------------------------------------ the globe opens

  private edge(): N {
    return float(DOME.radius * 0.93).div(this.presence.oneMinus().max(0.0005));
  }
  /** 0 = not there yet, 1 = standing. Things outside the glass rise out of the ground. */
  grown(p: N): N {
    return smoothstep(this.edge(), this.edge().mul(0.86), length(p.xz.sub(vec2(DOME.centre.x, DOME.centre.z))));
  }
  /** Pulls ground that would lie outside the glass in to its rim, so it flows outwards as the globe opens. */
  flow(p: N): N {
    const m = vec2(DOME.centre.x, DOME.centre.z);
    const d = length(p.xz.sub(m)).max(0.01).toVar();
    const k = min(d, this.edge()).div(d).toVar();
    const at = m.add(p.xz.sub(m).mul(k));
    return vec3(at.x, p.y.sub(k.oneMinus().mul(60)), at.y);
  }

  // ------------------------------------------------------------------ light

  /** Gold light of the hillside on a surface: strong at the foot of the houses, gone across the river. */
  hillside(p: N, n: N): N {
    const out = max(p.z, 0);
    const along = smoothstep(210, 70, abs(p.x));
    const facing = clamp(dot(n, vec3(0, 0.32, -0.95)).mul(0.55).add(0.45), 0, 1);
    const front = exp(out.div(-24)).mul(0.62).add(exp(out.div(-150)).mul(0.1)).mul(facing);
    const inside = n.y.mul(0.2).add(0.32);
    return mix(inside, front, smoothstep(-3, 3, p.z)).mul(along).mul(exp(max(p.y.sub(20), 0).div(-46)));
  }
  /** Light that comes down through the river overhead: soft moving lines, as on the floor of a pool. */
  throughWater(p: N, n: N): N {
    return Fn(() => {
      const q = p.xz.add(p.y.mul(vec2(0.5, 0.35)));
      const t = this.time;
      const a = noise(q.div(23).add(vec2(t.mul(0.011), t.mul(0.006)))).r;
      const b = noise(q.div(17).sub(vec2(t.mul(0.007), t.mul(-0.012))).add(a.mul(0.18))).r;
      const line = pow(float(1).sub(abs(a.add(b).sub(1)).mul(3.4)).clamp(0, 1), 5);
      const near = smoothstep(190, 40, length(p.xz.sub(vec2(10, 20))));
      return vec3(0.2, 0.33, 0.35).mul(line.mul(1.25).add(0.12)).add(vec3(0.3, 0.17, 0.06).mul(line).mul(0.5)).mul(clamp(n.y.mul(0.75).add(0.32), 0, 1)).mul(near).mul(this.over);
    })();
  }
  /** Everything that lights a surface besides Three's own light. */
  light(p: N, n: N, albedo: N, gloss: N = float(0)): N {
    return Fn(() => {
      const v = normalize(cameraPosition.sub(p)).toVar();
      const total = this.gold.mul(this.hillside(p, n)).toVar();
      const shine = vec3(0).toVar();
      for (let i = 0; i < LAMPS; i++) {
        const l = this.lamps.element(i).toVar();
        const to = l.xyz.sub(p).toVar();
        const d2 = dot(to, to).toVar();
        const dir = to.div(d2.sqrt());
        const power = l.w.div(d2.add(0.35)).mul(smoothstep(260, 90, d2)).toVar();
        total.addAssign(vec3(1, 0.47, 0.17).mul(power.min(2.4)).mul(clamp(dot(n, dir).mul(0.8).add(0.2), 0, 1)));
        shine.addAssign(vec3(1, 0.5, 0.2).mul(power.min(2.4)).mul(pow(clamp(dot(reflect(v.negate(), n), dir), 0, 1), 30)));
      }
      total.addAssign(this.throughWater(p, n));
      const desk = normalize(vec3(-0.45, 0.75, 0.4));
      total.addAssign(vec3(1, 0.7, 0.42).mul(clamp(dot(n, desk), 0, 1).mul(0.8).add(0.06)).mul(this.deskLight));
      return albedo.mul(total).add(shine.mul(gloss));
    })();
  }
  /** The same for people, whose material brings its own colours. */
  onPeople(albedo: N): N {
    return this.light(positionWorld, normalWorld, albedo).mul(0.95);
  }

  /** Finishes a material that stands in this light. `normal` is in world space. */
  finish(m: THREE.MeshStandardNodeMaterial, o: { albedo: N; rough: N; normal?: N; extra?: N; gloss?: N; ao?: N }): THREE.MeshStandardNodeMaterial {
    const n = o.normal ?? normalWorld;
    m.lightsNode = this.lightsNode;
    m.colorNode = vec4(o.albedo, 1);
    m.roughnessNode = o.rough;
    if (o.ao) m.aoNode = o.ao;
    let glow = this.light(positionWorld, n, o.albedo, o.gloss ?? float(0)).mul(o.ao ?? 1);
    if (o.extra) glow = glow.add(o.extra);
    m.emissiveNode = glow;
    return m;
  }

  /** Painted things made of quads: colour, own light and polish come with every point. */
  painted(far = false): THREE.MeshStandardNodeMaterial {
    const tag = varying(attribute('tag', 'vec4'));
    const glow = floor(tag.w.add(0.002)).div(10);
    const polish = fract(tag.w.add(0.002));
    const p = positionWorld;
    const worn = far ? float(1) : noise(vec2(p.x.add(p.z), p.y).div(2.7)).r.mul(0.5).add(noise(vec2(p.x.sub(p.z), p.y.mul(0.3)).div(0.9)).g.mul(0.4)).add(0.55);
    // rain and damp darken whatever looks up
    const wet = smoothstep(0.6, 1, normalWorld.y);
    return this.finish(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), {
      albedo: tag.rgb.mul(worn).mul(mix(float(1), float(0.62), wet)), rough: mix(mix(float(0.85), float(0.42), polish), float(0.42), wet.mul(0.6)), gloss: polish.mul(1.4).add(wet.mul(0.25)), extra: tag.rgb.mul(glow),
    });
  }

  // ------------------------------------------------------------------ mirrors

  /** What a mirrored ray meets: the houses, the far bank, the streets below, or mist. */
  mirror(p: N, r: N, blur: N): N {
    return Fn(() => {
      const across = select(r.z.lessThan(0), min(r.z, -0.02), max(r.z, 0.02)).toVar();
      const south = r.z.lessThan(0);
      const plane = select(south, min(float(PICTURE.south), p.z.sub(6)), float(PICTURE.north));
      const t = plane.sub(p.z).div(across).toVar();
      const hit = p.add(r.mul(t)).toVar();
      const st = vec2(hit.x.div(PICTURE.half * 2).add(0.5), hit.y.sub(PICTURE.low).div(PICTURE.high - PICTURE.low)).toVar();
      const seen = smoothstep(0.5, 0.44, abs(st.x.sub(0.5))).mul(smoothstep(1, 0.86, st.y)).toVar();
      const a = this.views.south.sample(vec2(st.x, st.y.oneMinus())).level(blur);
      // the far bank was photographed the other way round
      const b = this.views.north.sample(vec2(st.x.oneMinus(), st.y.oneMinus())).level(blur);
      const c = mix(b, a, select(south, float(1), float(0))).toVar();
      const mist = this.haze(r).toVar();
      const wall = mix(mist, c.rgb.add(mist.mul(c.a.oneMinus())), seen).toVar();
      // rays that go down meet roofs and streets first
      const down = min(r.y, -0.03);
      const g = p.add(r.mul(float(14).sub(p.y).div(down))).toVar();
      const uvg = vec2(g.x.sub(PLAN_VIEW.x).div(PLAN_VIEW.half * 2).add(0.5), g.z.sub(PLAN_VIEW.z).div(PLAN_VIEW.deep * 2).add(0.5));
      const inPlan = smoothstep(0.5, 0.42, abs(uvg.x.sub(0.5))).mul(smoothstep(0.5, 0.42, abs(uvg.y.sub(0.5)))).mul(smoothstep(-0.03, -0.2, r.y)).mul(smoothstep(20, 34, p.y));
      const floorLight = this.views.above.sample(uvg).level(blur).rgb;
      return mix(wall, floorLight, inPlan);
    })();
  }

  // ------------------------------------------------------------------ air

  /** Mist: cool grey, warm where the city shines into it from below. */
  haze(d: N): N {
    const low = exp(max(d.y, 0).mul(-4.2));
    const south = smoothstep(0.25, -0.9, d.z);
    return mix(vec3(0.013, 0.017, 0.024), vec3(0.036, 0.044, 0.055), low).add(vec3(0.05, 0.027, 0.01).mul(low).mul(south.mul(0.8).add(0.2)));
  }
  fogNode(): N {
    const d = max(length(positionView).sub(this.fogStart), 0);
    // thickest over the river, thin above the roofs
    const thin = exp(max(positionWorld.y.sub(WATER), 0).mul(-0.011)).mul(0.8).add(0.2);
    const density = this.storm.mul(this.storm).mul(0.003).add(0.0019).mul(this.presence.mul(0.85).add(0.15)).mul(thin);
    return fog(this.haze(normalize(positionWorld.sub(cameraPosition))), float(1).sub(exp(d.mul(density).negate())));
  }

  dispose(): void {
    for (const t of [this.south, this.north, this.above, this.blank]) t.dispose();
  }
}

function picture(w: number, h: number): THREE.RenderTarget {
  const t = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
  return t;
}
