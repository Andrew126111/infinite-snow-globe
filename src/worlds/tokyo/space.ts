import * as THREE from 'three/webgpu';
import {
  type N, Fn, If, abs, cameraPosition, clamp, dot, exp, float, floor, fog, length, lights, max, min, normalWorld, normalize,
  positionView, positionWorld, pow, reflect, select, sign, smoothstep, step, texture, uniform, uniformArray, vec2, vec3, vec4,
} from '../../core/tsl';
import { noise } from '../../materials/noise';
import { DISC, DOME, GATE, HALL, HOZOMON, PAGODA, STREET, ROWS, STALL } from './plan';

/** The square of ground whose lamps are kept in a picture seen from above: x and z ranges, and its size. */
const MAP = { x: -45, z: 32, w: 90, d: 330, px: 90, pz: 330 } as const;
/** Spotlights that light the red buildings from below, as in every photo of the temple at night. */
const FLOODS: readonly { at: readonly [number, number, number]; colour: readonly [number, number, number]; power: number }[] = [
  { at: [-6.5, 0.8, 11], colour: [1, 0.72, 0.48], power: 48 },
  { at: [6.5, 0.8, 11], colour: [1, 0.72, 0.48], power: 48 },
  { at: [-9, 1, HOZOMON.z + 17], colour: [1, 0.74, 0.5], power: 175 },
  { at: [9, 1, HOZOMON.z + 17], colour: [1, 0.74, 0.5], power: 175 },
  { at: [PAGODA.x + 17, 5.5, PAGODA.z + 20], colour: [1, 0.72, 0.44], power: 330 },
  { at: [PAGODA.x + 19, 6, PAGODA.z - 15], colour: [1, 0.72, 0.44], power: 280 },
  { at: [-12, 3, HALL.z + 33], colour: [1, 0.72, 0.46], power: 260 },
  { at: [12, 3, HALL.z + 33], colour: [1, 0.72, 0.46], power: 260 },
];
export const DRAGON_LAMPS = 4;

/** Light, air and wet stone of the temple street, shared by everything in it. */
export class TokyoSpace {
  readonly time = uniform(0);
  readonly presence = uniform(0);
  readonly storm = uniform(0.1);
  readonly calm = uniform(0);
  readonly fogStart = uniform(0);
  readonly deskLight = uniform(0);
  /** where the camera is, for things that must keep a size on screen */
  readonly eye = uniform(new THREE.Vector3());
  /** a few places along the dragon's body that shine: xyz, w = power */
  readonly dragon = uniformArray(Array.from({ length: DRAGON_LAMPS }, () => new THREE.Vector4(0, -500, 0, 0)));
  readonly dragonColour = vec3(1, 0.66, 0.3);
  /** the lamp over the stall */
  readonly stallLamp = uniform(1);
  readonly moon = new THREE.DirectionalLight(new THREE.Color(0.55, 0.68, 1), 0.34);
  readonly lightsNode: N = lights([this.moon]);

  private readonly lampData = new Uint8Array(MAP.px * MAP.pz * 4);
  readonly lampMap = new THREE.DataTexture(this.lampData, MAP.px, MAP.pz);

  constructor() {
    this.moon.position.set(-60, 90, 40);
  }

  /** Adds up the light of hundreds of small lamps once, as a picture seen from above. */
  async layLamps(breathe: () => Promise<void>): Promise<void> {
    const lamps: [number, number, number, number, number, number][] = [];
    const white = [1, 0.9, 0.76] as const;
    const warm = [1, 0.62, 0.32] as const;
    const put = (x: number, z: number, h: number, w: number, c: readonly [number, number, number]): void => void lamps.push([x, z, h, w * c[0], w * c[1], w * c[2]]);
    for (const r of ROWS)
      for (let z = r.from - 1; z > r.to; z -= 1.9) {
        put(r.side * (STREET.front - 0.2), z, 2.6, 0.95, white); // lit shop signs and bulbs under them
        if (r.side < 0) put(0, z, 3.6, 2.4, white); // both together, in the middle of the street
        put(r.side * (STREET.front + 1.6), z, 2.3, 0.6, warm); // the shop itself
        put(r.side * (STREET.back + 0.8), z, 2.6, 0.12, warm);
      }
    for (let z = -120; z > -176; z -= 1.6) put(-5, z, 3.2, 0.95, warm);
    for (const x of [-11, 11]) for (let z = 26; z > 3; z -= 5) put(x, z, 3.6, 2.6, warm);
    for (const z of [6, 13, 20]) put(0, z, 4, 1.5, warm);
    for (const x of [-13, 13]) for (let z = -180; z > -208; z -= 6) put(x, z, 3.2, 1.1, warm);
    for (let z = -226; z > -278; z -= 5) for (const [x, w] of [[-13, 5.5], [13, 5.5], [0, 4.4], [-30, 3], [28, 3]] as const) put(x, z, 3.2, w, warm);
    for (const x of [-2.6, 2.6]) put(x, 0, 3, 1.1, warm);
    for (const x of [-6, 0, 6]) { put(x, HOZOMON.z, 3.4, 1.3, warm); put(x * 1.6, HALL.z + 18, 5, 2.2, warm); }
    for (let j = 0; j < MAP.pz; j++) {
      const z = MAP.z - ((j + 0.5) / MAP.pz) * MAP.d;
      const near = lamps.filter((l) => Math.abs(l[1] - z) < 16);
      for (let i = 0; i < MAP.px; i++) {
        const x = MAP.x + ((i + 0.5) / MAP.px) * MAP.w;
        let [r, g, b] = [0, 0, 0];
        for (const [lx, lz, h, cr, cg, cb] of near) {
          const k = (h + 0.6) / ((x - lx) ** 2 + (z - lz) ** 2 + h * h * 0.6 + 0.7) ** 1.5;
          r += cr * k; g += cg * k; b += cb * k;
        }
        const o = (j * MAP.px + i) * 4;
        const store = (v: number): number => Math.min(255, 255 * Math.sqrt(v / 3));
        this.lampData[o] = store(r); this.lampData[o + 1] = store(g); this.lampData[o + 2] = store(b); this.lampData[o + 3] = 255;
      }
      if (j % 2 === 0) await breathe();
    }
    this.lampMap.magFilter = this.lampMap.minFilter = THREE.LinearFilter;
    this.lampMap.needsUpdate = true;
  }
  /** Light of the small lamps at a point. Above the shop signs it soon ends. */
  lamps(p: N): N {
    const st = vec2(p.x.sub(MAP.x).div(MAP.w), float(MAP.z).sub(p.z).div(MAP.d));
    const inside = step(0, st.x).mul(step(st.x, 1)).mul(step(0, st.y)).mul(step(st.y, 1));
    const v = texture(this.lampMap, st).level(0).rgb;
    const height = smoothstep(8.5, 2.6, p.y).mul(0.9).add(0.04).mul(smoothstep(24, 6, p.y));
    return v.mul(v).mul(3).mul(height).mul(inside);
  }

  /** All light this world works out itself, on a surface with a normal. */
  warm(p: N, n: N, albedo: N, gloss: N = float(0)): N {
    return Fn(() => {
      // people and posts are lit from both sides of the street, floors from above
      const wrap = max(n.y, 0).mul(0.5).add(abs(n.x).mul(0.32)).add(0.42).sub(max(n.y.negate(), 0).mul(0.16));
      const total = this.lamps(p).mul(wrap).toVar();
      const flood = (f: (typeof FLOODS)[number]): void => {
        const to = vec3(...f.at).sub(p).toVar();
        const d2 = dot(to, to).toVar();
        If(d2.lessThan(4200), () => {
          const facing = clamp(dot(n, to.div(d2.sqrt())).mul(0.85).add(0.15), 0, 1);
          total.addAssign(vec3(...f.colour).mul(f.power).mul(facing).div(d2.add(30)).mul(smoothstep(4200, 1900, d2)).mul(smoothstep(-0.5, 3, p.y).mul(0.8).add(0.2)));
        });
      };
      // most of the street lies too far from all of them
      If(p.z.greaterThan(-54), () => FLOODS.slice(0, 2).forEach(flood)).ElseIf(p.z.lessThan(-134), () => FLOODS.slice(2).forEach(flood));
      const v = normalize(cameraPosition.sub(p)).toVar();
      const shine = vec3(0).toVar();
      If(this.dragon.element(0).w.greaterThan(0.001), () => { for (let i = 0; i < DRAGON_LAMPS; i++) {
        const l = this.dragon.element(i);
        const to = l.xyz.sub(p).toVar();
        const d2 = dot(to, to).toVar();
        If(d2.lessThan(1500), () => {
          const dir = to.div(d2.sqrt()).toVar();
          total.addAssign(this.dragonColour.mul(l.w).mul(clamp(dot(n, dir).mul(0.75).add(0.25), 0, 1)).div(d2.add(2.5)));
          shine.addAssign(this.dragonColour.mul(l.w).mul(pow(clamp(dot(reflect(v.negate(), n), dir), 0, 1), 26)).mul(gloss).div(d2.sqrt().add(3)).mul(0.5));
        });
      } });
      // the lamp that hangs over the stall
      const s = vec3(STALL.x - 0.35, 2.25, STALL.z + 0.1).sub(p).toVar();
      const s2 = dot(s, s).toVar();
      total.addAssign(vec3(1, 0.7, 0.42).mul(this.stallLamp).mul(clamp(dot(n, s.div(s2.sqrt())).mul(0.8).add(0.2), 0, 1)).mul(1.5).div(s2.add(0.35)));
      const desk = clamp(dot(n, normalize(vec3(-0.45, 0.75, 0.4))), 0, 1).mul(0.7).add(0.1);
      total.addAssign(vec3(1, 0.7, 0.42).mul(desk).mul(this.deskLight));
      return albedo.mul(total).mul(0.62).add(shine);
    })();
  }
  warmOn(albedo: N): N {
    return this.warm(positionWorld, normalWorld, albedo);
  }
  /** The same on snow, breath and smoke, which have no side. */
  warmAir(p: N): N {
    return Fn(() => {
      const total = this.lamps(p).mul(0.42).add(vec3(0.03, 0.036, 0.05)).toVar();
      for (let i = 0; i < DRAGON_LAMPS; i++) {
        const l = this.dragon.element(i);
        const to = l.xyz.sub(p);
        total.addAssign(this.dragonColour.mul(l.w).mul(0.2).div(dot(to, to).add(3)));
      }
      return total;
    })();
  }

  /**
   * What wet paving mirrors: the two bands of lit shop signs, worked out by following the mirrored
   * view ray to the shop fronts, and the lanterns of the gates. Rough stone smears it downwards.
   */
  mirror(p: N, n: N): N {
    return Fn(() => {
      const r = reflect(normalize(p.sub(cameraPosition)), n).toVar();
      const side = select(r.x.lessThan(0), float(-1), float(1)).toVar();
      const t = side.mul(STREET.front - 0.1).sub(p.x).div(select(abs(r.x).lessThan(0.002), side.mul(0.002), r.x)).max(0.02).toVar();
      const y = p.y.add(r.y.mul(t)).toVar();
      const z = p.z.add(r.z.mul(t)).toVar();
      const soft = t.mul(0.09).add(0.12);
      const band = smoothstep(float(2.5).sub(soft), float(2.7).add(soft), y).mul(smoothstep(float(3.35).add(soft.mul(2)), float(3.1).sub(soft.mul(0.4)), y)).div(soft.mul(0.8).add(1));
      const gaps = float(0).toVar();
      for (const row of ROWS) gaps.addAssign(step(abs(side.sub(row.side)), 0.5).mul(smoothstep(row.to - 0.3, row.to + 0.4, z)).mul(smoothstep(row.from + 0.3, row.from - 0.4, z)));
      const cells = noise(vec2(floor(z.div(3.1)).mul(0.173), side.mul(0.31))).b.mul(0.7).add(0.45);
      const shop = smoothstep(0.6, 1.4, y).mul(smoothstep(2.7, 2.2, y)).mul(vec3(1, 0.6, 0.32)).mul(0.35);
      const inStreet = step(abs(p.x), STREET.front);
      return vec3(1, 0.93, 0.82).mul(band).mul(1.5).add(shop).mul(gaps.min(1)).mul(cells).mul(inStreet).mul(step(0.01, r.y));
    })();
  }

  /** The city's own glow over the rooftops, strongest to the south and west. */
  haze(d: N): N {
    const low = exp(max(d.y, 0).mul(-5.5));
    const west = dot(normalize(vec3(d.x, 0.0001, d.z)), vec3(-0.6, 0, 0.8)).mul(0.3).add(0.7);
    return vec3(0.0052, 0.0075, 0.0145).add(vec3(0.05, 0.036, 0.031).mul(low).mul(west));
  }
  fogNode(): N {
    const d = max(length(positionView).sub(this.fogStart), 0);
    const density = this.storm.mul(this.storm).mul(0.004).add(0.00105).mul(this.presence);
    const thin = exp(max(positionWorld.y.sub(20), 0).mul(-0.009));
    return fog(this.haze(normalize(positionWorld.sub(cameraPosition))), float(1).sub(exp(d.mul(density).mul(thin).negate())));
  }

  /** How far the city reaches: a round plate in the globe, endless once you are inside. */
  edge(): N {
    return float(DISC).div(this.presence.oneMinus().max(0.0005));
  }
  private middle(p: N): N {
    return length(p.xz.sub(vec2(DOME.centre.x, DOME.centre.z)));
  }
  /** Gathers paving that lies outside the plate at its rim, from where it runs outwards. */
  flow(p: N): N {
    const m = vec2(DOME.centre.x, DOME.centre.z);
    const d = this.middle(p).max(0.01).toVar();
    const k = min(d, this.edge()).div(d).toVar();
    const at = m.add(p.xz.sub(m).mul(k));
    return vec3(at.x, p.y.sub(k.oneMinus().mul(60).min(7)), at.y);
  }
  /** 0 = still under the ground, 1 = standing. */
  grown(p: N): N {
    return smoothstep(this.edge().sub(4), this.edge().sub(70), this.middle(p)).max(step(this.middle(p), DISC - 6));
  }

  /** Light snow that stays on what faces the sky, in thin patches. */
  dusted(p: N, n: N, amount: N): N {
    const patch = noise(p.xz.mul(0.21)).r.mul(0.7).add(noise(p.xz.mul(1.3).add(p.y.mul(0.1))).g.mul(0.3));
    return smoothstep(0.45, 0.85, n.y).mul(smoothstep(0.62, 0.36, patch.sub(amount.mul(0.24)))).mul(min(amount.mul(1.6), 0.86));
  }

  finish(m: THREE.MeshStandardNodeMaterial, o: { albedo: N; rough: N; normal?: N; extra?: N; gloss?: N; ao?: N }): THREE.MeshStandardNodeMaterial {
    const n = o.normal ?? normalWorld;
    const ao = o.ao ?? float(1);
    m.lightsNode = this.lightsNode;
    m.colorNode = vec4(o.albedo, 1);
    m.roughnessNode = o.rough;
    m.aoNode = ao;
    let glow = this.warm(positionWorld, n, o.albedo, o.gloss ?? float(0)).mul(ao);
    if (o.extra) glow = glow.add(o.extra);
    m.emissiveNode = glow;
    return m;
  }
}
/** Which side of the street: -1 left, 1 right. */
export const sideOf = (p: N): N => sign(p.x);
export const gateZ = GATE.z;
