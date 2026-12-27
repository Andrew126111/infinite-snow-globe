import * as THREE from 'three/webgpu';
import {
  type N, Fn, If, abs, attribute, cameraPosition, clamp, cross, dot, exp, float, floor, fog, fract, length, lights, max, min, mix, normalWorld, normalize, positionGeometry, positionView, positionWorld,
  pow, screenUV, select, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vec4,
} from '../../core/tsl';
import { noise } from '../../materials/noise';
import { DOME, FIRST_LAMP } from './plan';
import { KIND } from './shape';

/** The two times this place can show. */
export type Era = 'now' | 'then';
/** Area around the walk whose lamp light is kept in a picture seen from above: west, north, width, depth in metres. */
const FIELD = { x: -200, z: -56, w: 320, d: 208, px: 480, pz: 312 } as const;
/** Most light the picture can hold. */
const BRIGHTEST = 3;
/** Where the moon of the old time stands: exactly beside the way you face, so it stays put when the picture turns. */
const MOON = new THREE.Vector3(-0.78, 0.62, 0).normalize();

export interface Glow { x: number; y: number; z: number; color: number; power: number; now: boolean; old: boolean }

/**
 * Light, air and time, shared by everything in Hoi An.
 *
 * The town exists once. Before each drawing `era()` says which time it is to show: today with its silk
 * lanterns under a low cloud, or a night of about 1800, with stars and paper lamps. So the river can show
 * one time while the street above it shows the other.
 *
 * Hundreds of lanterns light the street. Their light hardly changes, so it is added up once per time and
 * kept as a picture seen from above, in colour.
 */
export class HoiAnSpace {
  readonly time = uniform(0);
  readonly presence = uniform(0);
  readonly storm = uniform(0.1);
  readonly calm = uniform(0);
  readonly deskLight = uniform(0);
  readonly fogStart = uniform(0);
  /** 0 today, 1 long ago */
  readonly past = uniform(0);
  /** strength of every lamp in this drawing, for the moments when one time gives way to the other */
  readonly power = uniform(1);
  /** seconds since midnight, for the lamps of long ago */
  readonly clock = uniform(99);
  /** 0 low cloud, 1 stars */
  readonly clear = uniform(0);
  /** direction the picture turns over in; z = 1 while the sky is seen in the water */
  readonly flip = uniform(new THREE.Vector3(0, 1, 0));
  /** 0 the river as it always is, 1 a perfect mirror */
  readonly still = uniform(0);
  /** 0 while there is no mirror picture */
  readonly mirrored = uniform(0);
  /** the cloud lit from below; the same in both times, all the rest is worked out here */
  readonly cloud = new THREE.DirectionalLight(new THREE.Color(0.6, 0.7, 0.9), 0.16);
  readonly lightsNode: N = lights([this.cloud]);

  private readonly fields = [new Uint8Array(FIELD.px * FIELD.pz * 4), new Uint8Array(FIELD.px * FIELD.pz * 4)] as const;
  private readonly maps = this.fields.map((f) => {
    const t = new THREE.DataTexture(f, FIELD.px, FIELD.pz);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    return t;
  });
  private readonly blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private mirror: N = null;

  constructor() {
    this.cloud.position.set(0.2, 1, 0.5);
    this.blank.needsUpdate = true;
  }

  /** Which time the next drawing shows, how strong its lamps are and how clear its sky is. */
  era(which: Era, power: number, clear: number, inWater: boolean): void {
    this.past.value = which === 'then' ? 1 : 0;
    this.power.value = power;
    this.clear.value = clear;
    (this.flip.value as THREE.Vector3).z = inWater ? 1 : 0;
  }

  /** Adds up the light of all lamps. */
  async layLamps(lamps: readonly Glow[], breathe: () => Promise<void>): Promise<void> {
    const c = new THREE.Color();
    for (const [k, field] of this.fields.entries()) {
      const sum = new Float32Array(FIELD.px * FIELD.pz * 3);
      for (const l of lamps) {
        if (k === 0 ? !l.now : !l.old) continue;
        c.setHex(l.color);
        const h = Math.max(l.y - 1.2, 0.5);
        const reach = 11;
        const [mx, mz] = [((l.x - FIELD.x) / FIELD.w) * FIELD.px, ((l.z - FIELD.z) / FIELD.d) * FIELD.pz];
        const [rx, rz] = [(reach / FIELD.w) * FIELD.px, (reach / FIELD.d) * FIELD.pz];
        for (let j = Math.max(0, Math.floor(mz - rz)); j < Math.min(FIELD.pz, mz + rz); j++)
          for (let i = Math.max(0, Math.floor(mx - rx)); i < Math.min(FIELD.px, mx + rx); i++) {
            const dx = ((i + 0.5 - mx) / FIELD.px) * FIELD.w, dz = ((j + 0.5 - mz) / FIELD.pz) * FIELD.d;
            const d2 = dx * dx + dz * dz;
            if (d2 > reach * reach) continue;
            const w = (l.power * (1 - d2 / (reach * reach))) / (d2 + h * h * 0.7 + 0.6);
            const at = (j * FIELD.px + i) * 3;
            sum[at]! += c.r * w;
            sum[at + 1]! += c.g * w;
            sum[at + 2]! += c.b * w;
          }
        await breathe();
      }
      for (let i = 0; i < FIELD.px * FIELD.pz; i++) {
        for (let n = 0; n < 3; n++) field[i * 4 + n] = Math.min(255, 255 * Math.sqrt(sum[i * 3 + n]! / BRIGHTEST));
        field[i * 4 + 3] = 255;
        if (i % 6000 === 0) await breathe();
      }
      this.maps[k]!.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------------ the globe opens

  private edge(): N {
    return float(DOME.radius * 0.955).div(this.presence.oneMinus().max(0.0005));
  }
  private middle(p: N): N {
    return length(p.xz.sub(vec2(DOME.centre.x, DOME.centre.z)));
  }
  /** 0 = not there yet, 1 = standing. Things outside the glass rise out of the ground. */
  grown(p: N): N {
    return smoothstep(this.edge(), this.edge().mul(0.88), this.middle(p));
  }
  /** 1 inside the round plate the town stands on while it is a model. */
  within(p: N): N {
    return step(this.middle(p), this.edge());
  }

  // ------------------------------------------------------------------ light

  /** 0..1, has the lamp at this place been lit yet? Long ago they are lit one after the other, starting at the covered bridge. */
  lit(p: N, own: N): N {
    const far = length(p.xz.sub(vec2(-104, -4))).div(150).min(1);
    const from = float(FIRST_LAMP).add(pow(far, 0.75).mul(6)).add(own.mul(1.3));
    return mix(float(1), smoothstep(from, from.add(0.9), this.clock), this.past);
  }
  /** Coloured light of all the lanterns at a point. */
  lamps(p: N): N {
    const st = vec2(p.x.sub(FIELD.x).div(FIELD.w), p.z.sub(FIELD.z).div(FIELD.d));
    const a = texture(this.maps[0]!, st).level(0).rgb;
    const b = texture(this.maps[1]!, st).level(0).rgb;
    const v = mix(a, b, this.past);
    const near = step(0, st.x).mul(step(st.x, 1)).mul(step(0, st.y)).mul(step(st.y, 1));
    return v.mul(v).mul(BRIGHTEST).mul(near).mul(this.power).mul(this.lit(p, float(0.5)));
  }
  /** Everything that lights a surface. `open`: how much of it reaches this corner. */
  light(p: N, n: N, albedo: N, open: N = float(1)): N {
    return Fn(() => {
      const high = exp(max(p.y.sub(4.6), 0).div(-2.6));
      const facing = n.y.mul(-0.16).add(0.84).sub(smoothstep(0.4, 1, n.y).mul(smoothstep(2.6, 4, p.y)).mul(0.62));
      const total = this.lamps(p).mul(high).mul(facing).mul(3.4).toVar();
      // today a cloud full of town light, long ago the moon
      const cloud = vec3(0.08, 0.07, 0.066).mul(n.y.mul(0.4).add(0.6)).mul(this.power.mul(0.75).add(0.25));
      const moon = vec3(0.2, 0.28, 0.42).mul(max(dot(n, vec3(MOON.x, MOON.y, MOON.z)), 0)).mul(0.62).add(vec3(0.02, 0.029, 0.045).mul(n.y.mul(0.35).add(0.65)));
      total.addAssign(mix(cloud, moon, this.clear).mul(open));
      const desk = normalize(vec3(-0.45, 0.75, 0.4));
      total.addAssign(vec3(1, 0.7, 0.42).mul(clamp(dot(n, desk), 0, 1).mul(0.8).add(0.06)).mul(this.deskLight));
      return albedo.mul(total).mul(open.mul(0.45).add(0.55));
    })();
  }
  /** The same for people, whose material brings its own colours. */
  onPeople(albedo: N): N {
    return this.light(positionWorld, normalWorld, albedo);
  }

  /** Takes a thing away in the time it does not belong to. Era: 0 both, 1 only today, 2 only long ago, 3 long ago once the lamps are lit. */
  timed(at: N, era: N): N {
    const wrong = step(0.5, era).mul(step(era, 1.5)).mul(this.past).add(step(1.5, era).mul(this.past.oneMinus())).add(step(2.5, era).mul(this.past).mul(step(this.clock, FIRST_LAMP + 2)));
    return mix(at, vec3(DOME.centre.x, -60, DOME.centre.z), wrong);
  }

  /** The one material of houses, bridges, boats and things. `place`: moves points, for things that sway. */
  town(o: { place?: (p: N) => N; side?: THREE.Side; still?: boolean } = {}): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ side: o.side ?? THREE.DoubleSide });
    const tag = varying(attribute('tag', 'vec4'));
    const more = attribute('more', 'vec4');
    const kind = varying(more.x);
    const open = varying(more.z);
    const own = varying(more.w);
    m.positionNode = Fn(() => {
      const p = (o.place ? o.place(positionGeometry) : positionGeometry).toVar();
      const up = this.grown(p);
      return this.timed(vec3(p.x, p.y.mul(up).sub(up.oneMinus().mul(3)), p.z), more.y);
    })();
    const p = positionWorld;
    const st = uv();
    const glow = floor(tag.w.add(0.002)).div(10);
    const polish = fract(tag.w.add(0.002));
    const is = (k: number): N => abs(kind.sub(k)).lessThan(0.4);
    // colour in rgb, roughness in a
    const surface = Fn(() => {
      const c = tag.rgb.toVar();
      const rough = mix(float(0.86), float(0.3), polish).toVar();
      const cloudy = noise(st.div(3.3).add(own.mul(7))).toVar();
      If(is(KIND.plaster), () => {
        // lime wash over older lime wash: rain runs, damp feet, patches that have come off
        const runs = noise(vec2(st.x.div(3.4), st.y.div(26)).add(own.mul(3))).g;
        const fine = noise(st.div(0.7).add(own)).toVar();
        const foot = smoothstep(1.5, 0.1, p.y.sub(1.15)).mul(fine.r.mul(1.2));
        const old = vec3(0.56, 0.5, 0.4).mul(c.g.mul(0.5).add(0.72));
        c.assign(mix(c, old, this.past.mul(0.8)));
        c.mulAssign(cloudy.r.mul(0.5).add(0.85));
        c.mulAssign(smoothstep(0.66, 0.4, runs).mul(0.28).add(0.76));
        c.assign(mix(c, vec3(0.05, 0.05, 0.038), foot.mul(0.6)));
        c.assign(mix(c, vec3(0.42, 0.38, 0.31), smoothstep(0.62, 0.66, cloudy.g.mul(0.7).add(fine.g.mul(0.3))).mul(0.6)));
        rough.assign(float(0.9).sub(foot.mul(0.35)));
      }).ElseIf(is(KIND.timber), () => {
        const grain = noise(vec2(st.x.div(1.9), st.y.div(0.11)).add(own.mul(5))).r.mul(0.6).add(noise(vec2(st.x.div(3.7), st.y.div(0.27)).add(own)).g.mul(0.4));
        c.mulAssign(grain.mul(1.1).add(0.45));
        rough.subAssign(grain.mul(0.2));
      }).ElseIf(is(KIND.tile), () => {
        // rows of small half-round tiles, wet, with moss in the troughs and black mould
        const rib = abs(fract(st.x.div(0.24)).sub(0.5)).mul(2).toVar();
        const lap = fract(st.y.div(0.17));
        c.mulAssign(cloudy.g.mul(0.9).add(0.5)).mulAssign(rib.mul(0.75).add(0.35)).mulAssign(lap.mul(0.35).add(0.72));
        const moss = smoothstep(0.5, 0.68, cloudy.r.add(rib.oneMinus().mul(0.1))).mul(this.past.mul(-0.6).add(1));
        c.assign(mix(c, vec3(0.035, 0.055, 0.018), moss.mul(0.7)));
        rough.assign(mix(float(0.42), float(0.9), moss));
      }).ElseIf(is(KIND.stone), () => {
        const row = floor(st.y.div(0.36));
        const col = st.x.div(0.62).add(fract(row.mul(0.37)));
        const gap = min(abs(fract(col).sub(0.5)).oneMinus().sub(0.5).mul(0.62), abs(fract(st.y.div(0.36)).sub(0.5)).oneMinus().sub(0.5).mul(0.36));
        const each = noise(vec2(floor(col).mul(0.137), row.mul(0.211))).b;
        c.mulAssign(each.mul(0.5).add(0.6)).mulAssign(cloudy.g.mul(0.8).add(0.5)).mulAssign(smoothstep(0, 0.03, gap).mul(0.6).add(0.4));
        // the tide leaves a dark green band
        c.assign(mix(vec3(0.018, 0.024, 0.013), c, smoothstep(0.12, 0.62, p.y.add(cloudy.r.mul(0.3)))));
        rough.assign(0.55);
      }).ElseIf(is(KIND.room), () => {
        c.assign(vec3(0.03, 0.022, 0.016)); // its light comes from inside
        rough.assign(0.5);
      }).ElseIf(is(KIND.leaf), () => {
        c.mulAssign(noise(p.xz.add(p.y).mul(1.7)).g.mul(1.3).add(0.35));
        rough.assign(0.5);
      }).ElseIf(is(KIND.cloth), () => {
        c.mulAssign(cloudy.r.mul(0.4).add(0.75));
        rough.assign(0.8);
      }).Else(() => {
        c.mulAssign(cloudy.r.mul(0.5).add(0.7));
      });
      return vec4(c, rough);
    })().toVar();

    const n = normalWorld;
    const ribbed = normalize(n.add(normalize(cross(vec3(0, 1, 0), n).add(vec3(0.0001, 0, 0))).mul(sin(st.x.mul(Math.PI * 2 / 0.24)).mul(0.55))));
    const bent = select(is(KIND.tile), ribbed, n);
    const shine = Fn(() => {
      const on = this.lit(p, own);
      const plain = tag.rgb.mul(glow).mul(on).mul(this.power).toVar();
      If(is(KIND.room), () => {
        // a deep warm room seen through an open front: shelves, bolts of cloth, a lamp somewhere inside
        const v = normalize(p.sub(cameraPosition));
        const deep = st.add(vec2(v.x.add(v.z).mul(0.5), v.y).mul(1.3)).toVar();
        const lamp = exp(length(vec2(fract(deep.x.div(2.3).add(own)).sub(0.5).mul(2.3), deep.y.sub(2.0))).mul(-1.5));
        const shelf = smoothstep(0.05, 0.08, abs(fract(deep.y.div(0.62)).sub(0.5)).oneMinus().sub(0.5)).mul(smoothstep(0.02, 0.035, abs(fract(deep.x.div(1.3)).sub(0.5)).oneMinus().sub(0.5)));
        const goods = noise(vec2(floor(deep.x.div(0.13)).mul(0.0391), floor(deep.y.div(0.62)).mul(0.0586)).add(own)).level(0).toVar();
        const tall = step(fract(deep.y.div(0.62)), goods.r.mul(0.9).add(0.15).mul(step(goods.b, own.mul(0.5).add(0.32))));
        const cloth = mix(vec3(0.62, 0.3, 0.12), mix(vec3(0.7, 0.1, 0.05), mix(vec3(0.75, 0.55, 0.2), vec3(0.14, 0.32, 0.3), step(0.56, goods.g)), step(0.48, goods.b)), 0.8).mul(goods.g.mul(1.1).add(0.3));
        const wall = vec3(0.6, 0.36, 0.15);
        const inside = mix(vec3(0.07, 0.03, 0.012), mix(wall.mul(0.45), cloth, tall), shelf);
        const warm = mix(vec3(1, 0.72, 0.4), vec3(1, 0.55, 0.22).mul(0.45), this.past);
        plain.assign(inside.mul(lamp.mul(2.6).add(0.42)).add(vec3(1, 0.6, 0.24).mul(pow(lamp, 5).mul(1.6))).mul(warm).mul(glow).mul(on).mul(this.power));
      }).ElseIf(is(KIND.silk), () => {
        // brightest where you look straight through at the bulb
        const face = abs(dot(n, normalize(cameraPosition.sub(p))));
        plain.mulAssign(pow(face, 1.7).mul(1.25).add(0.22)).mulAssign(smoothstep(0, 0.08, abs(fract(st.x.mul(12)).sub(0.5)).oneMinus().sub(0.5)).mul(0.3).add(0.7));
      });
      return plain;
    })();
    m.lightsNode = this.lightsNode;
    m.colorNode = vec4(surface.rgb, 1);
    m.roughnessNode = surface.a;
    m.emissiveNode = this.light(p, bent, surface.rgb, open).add(shine);
    m.aoNode = open;
    return m;
  }

  // ------------------------------------------------------------------ mirror

  /** Hands over the picture of the town seen from below the water. */
  useMirror(t: THREE.Texture): void {
    this.mirror = texture(t);
  }
  /** What the still water shows at a place on the screen, moved by `off` (fractions of the picture). */
  reflection(off: N, blur: N = float(0)): N {
    return this.mirror.sample(vec2(screenUV.x.oneMinus().sub(off.x), screenUV.y.add(off.y)).clamp(0.001, 0.999)).level(blur).rgb;
  }

  readonly mirrorView = uniform(new THREE.Matrix4());
  /** What wet stone shows: the ray is followed for some metres, and that place is looked up in the same picture. */
  wetReflection(p: N, r: N, blur: N): N {
    const hit = p.add(r.mul(float(8).div(length(r.xz).max(0.12))));
    const c = this.mirrorView.mul(vec4(hit, 1)).toVar();
    const st = vec2(c.x.div(c.w).mul(0.5).add(0.5), float(0.5).sub(c.y.div(c.w).mul(0.5))).toVar();
    const seen = step(0.01, c.w).mul(smoothstep(0, 0.06, st.x)).mul(smoothstep(1, 0.94, st.x)).mul(smoothstep(0, 0.06, st.y)).mul(smoothstep(1, 0.94, st.y));
    return vec4(this.mirror.sample(st.clamp(0.001, 0.999)).level(blur).rgb, seen.mul(this.mirrored));
  }

  // ------------------------------------------------------------------ air

  /** Damp air: warm over today's town, blue in the old night. */
  haze(d: N): N {
    const low = exp(max(d.y, 0).mul(-5));
    const now = vec3(0.0105, 0.0105, 0.0135).add(vec3(0.034, 0.024, 0.0155).mul(low)).mul(this.power.mul(0.6).add(0.4));
    const then = vec3(0.0055, 0.0095, 0.019).add(vec3(0.011, 0.019, 0.031).mul(low));
    return mix(now, then, this.clear);
  }
  fogNode(): N {
    const d = max(length(positionView).sub(this.fogStart), 0);
    const density = this.storm.mul(this.storm).mul(0.003).add(mix(0.0033, 0.0026, this.past)).mul(this.presence.mul(0.8).add(0.2));
    return fog(this.haze(normalize(positionWorld.sub(cameraPosition))), float(1).sub(exp(d.mul(density).negate())));
  }

  /** The whole sky by direction. In the water it is turned about, so that nothing moves when the picture turns over. */
  sky(world: N): N {
    return Fn(() => {
      const f = this.flip;
      const d = vec3(world).toVar();
      const along = d.x.mul(f.x).add(d.z.mul(f.y)).mul(2).mul(f.z);
      d.assign(vec3(d.x.sub(along.mul(f.x)), d.y, d.z.sub(along.mul(f.y))));
      const up = max(d.y, 0).toVar();
      const flat = d.xz.div(up.add(0.24)).toVar();
      const slow = this.time.mul(0.0011);
      const a = noise(flat.mul(0.11).add(vec2(slow, 0))).toVar();
      const b = noise(flat.mul(0.37).add(vec2(slow.mul(1.7), 0.3))).toVar();
      const cloud = a.r.mul(0.62).add(b.g.mul(0.38)).toVar();
      const base = this.haze(d);
      const now = base.mul(mix(float(1), cloud.mul(1.3).add(0.4), smoothstep(0, 0.16, d.y))).add(vec3(0.017, 0.013, 0.011).mul(smoothstep(0.44, 0.66, cloud)).mul(smoothstep(0, 0.16, d.y)).mul(this.power));
      const then = base.toVar();
      If(this.clear.greaterThan(0.01), () => {
        const star = vec3(0).toVar();
        for (const [k, size, most] of [[0, 34, 0.9], [1, 78, 0.955]] as const) {
          const g = d.xz.div(up.add(1)).mul(size).add(k * 17.3);
          const cell = floor(g);
          const r = noise(cell.mul(0.00390625 * 7).add(0.001953)).level(0).toVar();
          const spot = fract(g).sub(0.5).sub(vec2(r.r.sub(0.5), r.g.sub(0.5)).mul(1.1));
          const big = step(most, r.b).mul(r.b.sub(most).div(1 - most).mul(1.6).add(0.35));
          const blink = sin(this.time.mul(r.r.mul(5).add(1)).add(r.g.mul(60))).mul(this.calm.oneMinus()).mul(0.22).add(0.85);
          star.addAssign(mix(vec3(0.75, 0.85, 1), vec3(1, 0.86, 0.68), r.r).mul(exp(dot(spot, spot).mul(-620)).mul(big).mul(blink)));
        }
        const veil = smoothstep(0.42, 0.66, cloud).toVar();
        const band = exp(pow(abs(d.x.mul(0.8).sub(d.z.mul(0.35)).add(0.05)).mul(3.2), 2).negate()).mul(noise(d.xz.mul(1.3)).r).mul(0.03);
        const moon = dot(d, vec3(MOON.x, MOON.y, MOON.z)).toVar();
        then.addAssign(star.mul(2.6).add(vec3(0.6, 0.75, 1).mul(band)).mul(veil.oneMinus()).mul(smoothstep(0.02, 0.3, d.y)));
        then.addAssign(vec3(0.03, 0.042, 0.062).mul(veil).mul(pow(max(moon, 0), 3).mul(1.6).add(0.35)));
        then.addAssign(vec3(1, 0.94, 0.8).mul(smoothstep(0.99985, 0.99992, moon).mul(2.4).add(pow(max(moon, 0), 600).mul(0.3)).add(pow(max(moon, 0), 40).mul(0.05))));
      });
      return mix(now, then, this.clear);
    })();
  }

  dispose(): void {
    for (const t of this.maps) t.dispose();
    this.blank.dispose();
  }
}
