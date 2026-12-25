import * as THREE from 'three/webgpu';
import { noise } from '../../materials/noise';
import {
  type N, Fn, If, abs, cameraPosition, clamp, dot, exp, float, fog, length, lights, max, min, mix, normalWorld, normalize,
  positionView, positionWorld, pow, reflect, smoothstep, texture, uniform, uniformArray, vec2, vec3, vec4,
} from '../../core/tsl';
import { CAMP, DISC, DOME, KHAFRE, KHUFU_P, MENKAURE, MOON, type Pyramid } from './plan';

/** Fires and lanterns whose light is worked out by hand. The first is the camp fire. */
export const FLAMES = 11;
/** Side of the square around the camp whose small lamps are kept in a picture, its middle, and the picture's size. */
const GLOW_SIDE = 150;
const GLOW_AT = { x: 0, z: -30 } as const;
const GLOW_PIXELS = 160;
/** Direction to the brightest part of Cairo's glow: north-east. */
const CAIRO = new THREE.Vector3(0.8, 0, -0.6);

/**
 * Light, air and the growing ground of the plateau, shared by everything in it.
 *
 * Only four things give light: the moon, flames, the glow of Cairo in the haze, and floodlights
 * somebody can switch on. The moon is a real light with a shadow map around the camp. The shadows of
 * the three big pyramids are far too large for such a map, so they are worked out with arithmetic.
 */
export class EgyptSpace {
  readonly time = uniform(0);
  readonly presence = uniform(0);
  readonly storm = uniform(0.1);
  /** how much sand hangs in the air around you, 0..1 */
  readonly dust = uniform(0);
  /** 1 = reduced motion: nothing flashes */
  readonly calm = uniform(0);
  /** things further than this are drawn smaller and nearer, so the camera can still see them */
  readonly reach = uniform(1290);
  /** how clearly the glass of the globe shows in the sky */
  readonly glassy = uniform(0.05);
  readonly fogStart = uniform(0);
  readonly deskLight = uniform(0);
  /** xyz position, w brightness */
  readonly flames = uniformArray(Array.from({ length: FLAMES }, () => new THREE.Vector4(0, -999, 0, 0)));
  /** floodlights on Khufu, Khafre and Menkaure, 0..1 */
  readonly flood = uniform(new THREE.Vector3());
  readonly moon = new THREE.DirectionalLight(new THREE.Color(0.62, 0.75, 1), 2);
  readonly lightsNode: N = lights([this.moon]);
  readonly flameColor = vec3(1, 0.46, 0.15);

  /**
   * Strings of bulbs and dozens of lanterns are too many to work out one by one for every pixel.
   * Their light changes little, so it is added up once and stored as a picture seen from above.
   */
  private readonly lampData = new Uint8Array(GLOW_PIXELS * GLOW_PIXELS * 4);
  readonly lampMap = new THREE.DataTexture(this.lampData, GLOW_PIXELS, GLOW_PIXELS);
  /** @param lamps x, z, height above the sand, brightness */
  layLamps(lamps: readonly (readonly [number, number, number, number])[]): void {
    for (let j = 0; j < GLOW_PIXELS; j++)
      for (let i = 0; i < GLOW_PIXELS; i++) {
        const x = GLOW_AT.x + ((i + 0.5) / GLOW_PIXELS - 0.5) * GLOW_SIDE;
        const z = GLOW_AT.z + ((j + 0.5) / GLOW_PIXELS - 0.5) * GLOW_SIDE;
        let sum = 0;
        for (const [lx, lz, h, w] of lamps) sum += (w * (h + 0.6)) / ((x - lx) ** 2 + (z - lz) ** 2 + h * h + 0.5) ** 1.5;
        this.lampData[(j * GLOW_PIXELS + i) * 4] = Math.min(255, 255 * Math.sqrt(sum / 2));
      }
    this.lampMap.magFilter = this.lampMap.minFilter = THREE.LinearFilter;
    this.lampMap.needsUpdate = true;
  }
  /** Light of all the small lamps at a point, stored as a square root to keep the dim parts smooth. */
  private lamps(p: N): N {
    const v = texture(this.lampMap, p.xz.sub(vec2(GLOW_AT.x, GLOW_AT.z)).div(GLOW_SIDE).add(0.5)).level(0).r;
    return v.mul(v).mul(2).mul(smoothstep(7, 2, p.y));
  }

  // ------------------------------------------------------------------ the growing ground

  /** How far the plateau reaches: a round plate in the globe, endless once you are inside. */
  private edge(): N {
    return float(DISC).div(this.presence.oneMinus().max(0.0005));
  }
  private fromMiddle(p: N): N {
    return length(p.xz.sub(vec2(DOME.centre.x, DOME.centre.z)));
  }
  /**
   * Sand does not fade in, it flows. Every part of the ground that would lie outside the plate is
   * gathered at its rim. As the glass breaks the rim runs outwards and lays the dunes down behind it.
   */
  flow(p: N): N {
    const m = vec2(DOME.centre.x, DOME.centre.z);
    const d = this.fromMiddle(p).max(0.01).toVar();
    const k = min(d, this.edge()).div(d).toVar();
    const at = m.add(p.xz.sub(m).mul(k));
    // what is gathered at the rim hangs down as a steep edge, so the plate looks thick
    return vec3(at.x, p.y.sub(k.oneMinus().mul(120)), at.y);
  }
  /** 0 = still below the sand, 1 = standing. For things beyond the plate: houses of the city. */
  grown(p: N): N {
    return smoothstep(this.edge().sub(30), this.edge().sub(160), this.fromMiddle(p));
  }

  // ------------------------------------------------------------------ light

  /** Is the moon behind a pyramid, seen from here? 1 = in moonlight, 0 = in the shadow. Soft at the edges. */
  moonlit(p: N): N {
    return Fn(() => {
      const lit = float(1).toVar();
      for (const q of [KHUFU_P, KHAFRE, MENKAURE]) lit.mulAssign(this.clearOf(p, q));
      return lit;
    })();
  }
  /**
   * A pyramid is the space under four planes. Walking from p towards the moon, each plane is crossed
   * once, going in or going out. If the last way in comes after the first way out, the ray missed.
   */
  private clearOf(p: N, q: Pyramid): N {
    const slope = q.peak / (q.base / 2);
    const o = p.sub(vec3(q.x, q.y, q.z)).toVar();
    const near = float(0.8).toVar(); // start a little way off, so a face does not shade itself
    const far = float(2000).toVar();
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      // inside means: y + slope * side - peak < 0
      const start = o.y.add(o.x.mul(nx).add(o.z.mul(nz)).mul(slope)).sub(q.peak - 3);
      const speed = MOON.y + (MOON.x * nx + MOON.z * nz) * slope;
      const cross = start.negate().div(speed);
      if (speed > 0) far.assign(min(far, cross));
      else near.assign(max(near, cross));
    }
    // the moon is half a degree wide, so the edge of a long shadow is soft
    const depth = far.sub(near);
    return smoothstep(0, 1.5, depth.div(near.mul(0.012).add(0.5))).oneMinus();
  }

  /** Light of fire and lanterns on a surface, plus the room outside while this is a model. */
  warm(p: N, n: N, albedo: N, gloss: N = float(0)): N {
    return Fn(() => {
      const total = vec3(0).toVar();
      const v = normalize(cameraPosition.sub(p)).toVar();
      // far from the camp there is nothing to add up
      If(length(p.xz.sub(vec2(GLOW_AT.x, GLOW_AT.z))).lessThan(GLOW_SIDE * 0.49), () => {
        for (let i = 0; i < FLAMES; i++) {
          const f = this.flames.element(i).toVar();
          const to = f.xyz.sub(p).toVar();
          const d2 = dot(to, to).toVar();
          const l = to.div(d2.sqrt()).toVar();
          // flames are not points: light creeps a little around edges
          const facing = clamp(dot(n, l).mul(0.85).add(0.15), 0, 1);
          const shine = pow(clamp(dot(reflect(v.negate(), n), l), 0, 1), 24).mul(gloss).mul(2);
          total.addAssign(albedo.mul(0.318).mul(facing).add(shine).mul(f.w).div(d2.add(0.12)));
        }
        total.addAssign(albedo.mul(this.lamps(p)).mul(vec3(1, 1.25, 1.6)));
      });
      const desk = normalize(vec3(-0.45, 0.75, 0.4));
      return total.mul(this.flameColor).add(albedo.mul(vec3(1, 0.7, 0.42)).mul(clamp(dot(n, desk), 0, 1).mul(0.9).add(0.06)).mul(this.deskLight));
    })();
  }
  /** Light of fire and lanterns on people, whose material brings its own colours. */
  warmOn(albedo: N): N {
    return this.warm(positionWorld, normalWorld, albedo).add(albedo.mul(this.ambient(normalWorld)));
  }
  /** The same light on dust, smoke or grains, which have no side that faces it. */
  warmAir(p: N): N {
    return Fn(() => {
      const total = float(0).toVar();
      for (let i = 0; i < FLAMES; i++) {
        const f = this.flames.element(i);
        const to = f.xyz.sub(p);
        total.addAssign(f.w.div(dot(to, to).add(0.35)));
      }
      return this.flameColor.mul(total).mul(0.12);
    })();
  }

  /** Orange light of the city in the haze over the horizon, by direction. */
  cityGlow(d: N): N {
    const flat = normalize(vec3(d.x, 0.0001, d.z));
    const side = dot(flat, vec3(CAIRO.x, 0, CAIRO.z)).mul(0.5).add(0.5);
    const low = exp(max(d.y, 0).mul(-7.5));
    const lower = exp(max(d.y, 0).mul(-26));
    return vec3(1, 0.58, 0.29).mul(low.mul(0.07).add(lower.mul(0.15))).mul(pow(side, 1.7).mul(0.92).add(0.08));
  }
  /** Glow of the city on surfaces that face it. The blue of the night sky comes from the environment map. */
  ambient(n: N): N {
    return vec3(0.055, 0.03, 0.015).mul(clamp(dot(n, vec3(CAIRO.x, 0.1, CAIRO.z)).mul(0.8).add(0.2), 0, 1));
  }

  /** Finishes a material that stands in this light. Give `normal` in world space. */
  finish(m: THREE.MeshStandardNodeMaterial, o: { albedo: N; rough: N; normal?: N; extra?: N; gloss?: N; ao?: N; vast?: boolean }): THREE.MeshStandardNodeMaterial {
    const ao = o.ao ?? float(1);
    const n = o.normal ?? normalWorld;
    m.lightsNode = this.lightsNode;
    m.colorNode = vec4(o.albedo, 1);
    m.roughnessNode = o.rough;
    m.aoNode = ao;
    let glow = this.warm(positionWorld, n, o.albedo, o.gloss ?? float(0)).add(o.albedo.mul(this.ambient(n)).mul(ao));
    if (o.extra) glow = glow.add(o.extra);
    m.emissiveNode = glow;
    // multiply the shadow map with the worked-out shadows of the pyramids
    if (o.vast) m.receivedShadowNode = Fn(([shadow]: [N]) => shadow.mul(this.moonlit(positionWorld)));
    return m;
  }

  // ------------------------------------------------------------------ air

  /**
   * The city goes on for kilometres, but the camera sees only 1.5 km. Whatever lies beyond `reach` is
   * pulled towards the eye and shrunk by the same amount. On screen that looks exactly the same.
   */
  pulled(p: N, middle: N): N {
    const far = length(middle.sub(cameraPosition));
    const near = this.reach.add(float(110).mul(float(1).sub(exp(far.sub(this.reach).max(0).div(-2600)))));
    return cameraPosition.add(p.sub(cameraPosition).mul(min(near.div(far), 1)));
  }

  /** What distance fades into: night blue above, sand-coloured towards the city. */
  haze(d: N): N {
    return vec3(0.017, 0.022, 0.034).add(this.cityGlow(vec3(d.x, max(d.y, 0.02), d.z)).mul(0.55)).add(vec3(0.05, 0.036, 0.024).mul(this.dust.add(this.storm.mul(this.storm).mul(0.4))));
  }
  fogNode(): N {
    const d = max(length(positionView).sub(this.fogStart), 0);
    const thin = exp(max(positionWorld.y, 0).mul(-0.006));
    const density = this.storm.mul(this.storm).mul(0.0022).add(0.00034).add(this.dust.mul(0.011)).mul(this.presence).mul(thin);
    return fog(this.haze(normalize(positionWorld.sub(cameraPosition))), float(1).sub(exp(d.mul(density).negate())));
  }

  /** How open the sky is under the awning, 0..1. Cheap stand-in for real bounced light. */
  under(p: N): N {
    const q = abs(p.xz.sub(vec2(CAMP.tent.x, CAMP.tent.z))).sub(vec2(CAMP.half.x, CAMP.half.z));
    const out = max(q.x, q.y);
    return mix(float(0.35), float(1), smoothstep(-1.6, 0.9, out).max(smoothstep(2.5, 2.8, p.y)));
  }

}

/** Soft and fine noise in metres. Two scales hide that the picture repeats. */
export const mottled = (st: N, size: number): N => noise(st.div(size)).r.mul(0.6).add(noise(st.div(size * 0.37).add(0.31)).g.mul(0.4));
