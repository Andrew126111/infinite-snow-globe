import * as THREE from 'three/webgpu';
import {
  type N, Fn, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, fog, fract, hash, length, lights, max, min, mix, normalMap, normalWorld, normalize, positionView, positionWorld, pow, reflect, select, sin, smoothstep, step,
  texture, uniform, uniformArray, varying, vec2, vec3, vec4,
} from '../../core/tsl';
import type { TextureSet } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { DOME, LAMPS } from './plan';

/** A room: its box, for the soft dark in its corners, and the lamps that reach into it. */
export interface Room { min: readonly [number, number, number]; max: readonly [number, number, number]; lightsNode: N; ambient: N }

/** Light and air shared by everything in and around the house. */
export class HomeSpace {
  readonly time = uniform(0);
  readonly presence = uniform(0);
  readonly storm = uniform(0.1);
  /** lamp of the room outside: strong while the globe is small, and again when the glass is noticed */
  readonly deskLight = uniform(0);
  readonly fogStart = uniform(0);
  /** 0 = an ordinary night, 1 = the sky is glass and there is a room behind it */
  readonly reveal = uniform(0);
  /** a shadow as wide as the street: where it is (x) and how dark */
  readonly shadow = uniform(new THREE.Vector2(200, 0));
  /** strength of the trembling, metres */
  readonly tremble = uniform(0);
  /** 0..1 brightness of the lights on the tree and of the television */
  readonly fairy = uniform(1);
  readonly telly = uniform(1);
  /** what stands in the falling snow: warm light of the lamps, sky light */
  readonly warm = vec3(1, 0.56, 0.24);
  readonly sky = vec3(0.062, 0.078, 0.118);
  readonly night = new THREE.DirectionalLight(new THREE.Color(0.42, 0.55, 0.85), 0.32);
  readonly outdoors: N = lights([this.night]);
  private readonly lampAt = uniformArray(LAMPS.map((l) => new THREE.Vector4(l.x + (l.x < -20 ? 1.1 : l.x < 0 ? 1.1 : -1.1), l.y - 0.1, l.z, 1)));

  constructor() {
    this.night.position.set(0.5, 1, 0.35);
  }

  /** The great shadow gliding over the street. */
  private shaded(p: N): N {
    const d = p.x.sub(this.shadow.x).div(15);
    return exp(d.mul(d).negate()).mul(this.shadow.y).oneMinus();
  }
  /** Everything that lights a surface outside besides Three's own light. The ground has its lamps in a picture instead. */
  outdoor(p: N, n: N, albedo: N, gloss: N = float(0), sky: N = float(1), lamps = true): N {
    return Fn(() => {
      const total = this.sky.mul(n.y.mul(0.4).add(0.62)).mul(sky).mul(this.shaded(p)).toVar();
      const v = normalize(cameraPosition.sub(p)).toVar();
      const shine = vec3(0).toVar();
      if (lamps) LAMPS.forEach((_, i) => {
        const l = this.lampAt.element(i);
        const to = l.xyz.sub(p).toVar();
        const d2 = dot(to, to).toVar();
        const dir = to.div(d2.sqrt()).toVar();
        const power = float(11).div(d2.add(1.5)).mul(smoothstep(500, 120, d2)).toVar();
        total.addAssign(this.warm.mul(power).mul(clamp(dot(n, dir).mul(0.88).add(0.12), 0, 1)));
        shine.addAssign(this.warm.mul(power).mul(pow(max(dot(reflect(v.negate(), n), dir), 0), 40)));
      });
      const desk = normalize(vec3(0.5, 0.72, -0.35));
      total.addAssign(vec3(1, 0.7, 0.42).mul(clamp(dot(n, desk).mul(0.85).add(0.15), 0, 1)).mul(this.deskLight).mul(this.shaded(p)));
      return albedo.mul(total).add(shine.mul(gloss));
    })();
  }

  haze(d: N): N {
    const low = exp(max(d.y, 0).mul(-5));
    return mix(mix(vec3(0.011, 0.015, 0.027), vec3(0.052, 0.049, 0.055), low), vec3(0.05, 0.034, 0.024), this.reveal.mul(0.75));
  }
  fogNode(): N {
    const d = max(length(positionView).sub(this.fogStart), 0);
    const density = this.storm.mul(this.storm).mul(0.01).add(0.0056).mul(this.presence.mul(0.8).add(0.2)).mul(this.reveal.mul(0.85).oneMinus());
    return fog(this.haze(normalize(positionWorld.sub(cameraPosition))), float(1).sub(exp(d.mul(density).negate())));
  }
  /** How far a point is from the glass, metres. */
  toGlass(p: N): N {
    return float(DOME.radius).sub(length(p.sub(vec3(DOME.centre.x, DOME.centre.y, DOME.centre.z))));
  }

  /** The dark in the corners of a room, where less of it shines in. */
  corners(room: Room, p: N, n: N): N {
    const lo = p.sub(vec3(...room.min));
    const hi = vec3(...room.max).sub(p);
    // a wall does not darken itself, only what stands at right angles to it
    const side = (d: N, along: N): N => mix(float(1), smoothstep(-0.12, 0.62, d).mul(0.5).add(0.5), along.abs().oneMinus());
    return side(lo.x, n.x).mul(side(hi.x, n.x)).mul(side(lo.y, n.y)).mul(side(hi.y, n.y)).mul(side(lo.z, n.z)).mul(side(hi.z, n.z));
  }

  /** Lights a finished material for one room. */
  indoors<T extends THREE.MeshStandardNodeMaterial>(m: T, room: Room, albedo: N = m.colorNode as N): T {
    m.lightsNode = room.lightsNode;
    const ao = this.corners(room, positionWorld, normalWorld).toVar();
    m.colorNode = vec4(albedo.rgb.mul(ao.mul(0.55).add(0.45)), 1);
    const up = normalWorld.y.mul(0.16).add(0.84);
    const own = albedo.rgb.mul(room.ambient).mul(ao).mul(up);
    m.emissiveNode = m.emissiveNode ? (m.emissiveNode as N).add(own) : own;
    m.fog = false;
    return m;
  }

  /**
   * The one material for all small painted things. Colour, roughness, own light and the kind of
   * surface come with every point, so a whole room of clutter is a single draw.
   */
  painted(room: Room | null): THREE.MeshStandardNodeMaterial {
    const tint = varying(attribute('tint', 'vec4'));
    const extra = varying(attribute('extra', 'vec4'));
    const st = varying(attribute('uv', 'vec2'));
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const p = positionWorld;
    const kind = floor(extra.y.add(0.5));
    const is = (k: number): N => step(abs(kind.sub(k)), 0.5);
    const cloud = noise(vec2(p.x.add(p.y.mul(0.7)), p.z.sub(p.y.mul(0.6))).mul(0.9)).r;
    const fine = noise(st.mul(1.7)).g;
    // cloth: threads and a soft nap; wood: long grain; boards: a shadow under every plank; knitting: rows of small v
    const weave = sin(st.x.mul(1900)).mul(sin(st.y.mul(1900))).mul(0.1).add(noise(st.mul(2.6)).g.sub(0.5).mul(0.5));
    const grain = noise(vec2(st.x.mul(0.5), st.y.mul(9))).g.sub(0.5).mul(0.9).add(noise(vec2(st.x.mul(2), st.y.mul(43))).r.sub(0.5).mul(0.5));
    const plank = fract(st.y.div(0.145));
    const board = smoothstep(0, 0.1, plank).mul(0.55).add(0.45).mul(hash(floor(st.y.div(0.145)).add(300)).mul(0.14).add(0.9));
    const knit = sin(st.x.mul(700).add(abs(sin(st.y.mul(340))).mul(2.2))).mul(0.16).add(sin(st.y.mul(680)).mul(0.1));
    const course = fract(st.y.div(0.075));
    const brick = vec2(fract(st.x.div(0.225).add(floor(st.y.div(0.075)).mul(0.5))), course);
    const joint = smoothstep(0, 0.05, brick.x).mul(smoothstep(0, 0.13, brick.y));
    const brickTone = hash(floor(st.x.div(0.225).add(floor(st.y.div(0.075)).mul(0.5))).add(floor(st.y.div(0.075)).mul(57)).add(9000)).mul(0.5).add(0.72);
    const worn = cloud.mul(0.34).add(fine.mul(0.2)).add(0.73);
    const pattern = float(1).add(is(1).mul(weave)).add(is(2).mul(grain.mul(0.7))).add(is(3).mul(board.sub(1))).add(is(4).mul(knit)).add(is(5).mul(joint.mul(brickTone).sub(1).add(joint.oneMinus().mul(0.9))));
    let albedo: N = tint.rgb.mul(worn).mul(pattern);
    let rough: N = tint.w.add(fine.sub(0.5).mul(0.16)).clamp(0.05, 1);
    const own = tint.rgb.mul(extra.x);
    m.metalnessNode = extra.w;
    if (room) {
      m.colorNode = albedo;
      m.roughnessNode = rough;
      m.emissiveNode = own;
      this.indoors(m, room);
      m.userData.clear = (): THREE.Material => {
        const g = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, roughness: 0.06 });
        const v = normalize(cameraPosition.sub(positionWorld));
        const rim = pow(float(1).sub(abs(dot(normalWorld, v))).max(0.001), 2.4);
        g.colorNode = vec3(0.62, 0.66, 0.62);
        g.opacityNode = rim.mul(0.62).add(0.07);
        return this.indoors(g, room, vec3(0.62, 0.66, 0.62));
      };
      return m;
    }
    // outside: snow has settled on everything that looks up
    const cover = smoothstep(0.35, 0.75, normalWorld.y.add(noise(p.xz.mul(0.7)).g.sub(0.5).mul(0.5))).mul(extra.z);
    albedo = mix(albedo, vec3(0.74, 0.79, 0.86), cover);
    rough = mix(rough, float(0.85), cover);
    return this.outside(m, albedo, rough, own.mul(cover.oneMinus()), tint.w.oneMinus().mul(0.8));
  }

  outside(m: THREE.MeshStandardNodeMaterial, albedo: N, rough: N, own: N = vec3(0), gloss: N = float(0), normal: N = normalWorld, sky: N = float(1)): THREE.MeshStandardNodeMaterial {
    m.lightsNode = this.outdoors;
    m.colorNode = vec4(albedo, 1);
    m.roughnessNode = rough;
    m.emissiveNode = this.outdoor(positionWorld, normal, albedo, gloss, sky).add(own);
    return m;
  }

  /** The same for things made elsewhere, such as the red umbrella. */
  finish<T extends THREE.MeshStandardNodeMaterial>(m: T, o: { albedo: N; rough?: N; gloss?: N }): T {
    this.outside(m, o.albedo, o.rough ?? float(0.8), vec3(0), o.gloss ?? float(0));
    return m;
  }

  /** A scanned surface inside a room. UVs are metres. */
  scanned(set: TextureSet, room: Room, o: { size: number; tint: number; rough?: number; normal?: number; turn?: boolean }): THREE.MeshStandardNodeMaterial {
    const raw = varying(attribute('uv', 'vec2'));
    const st = (o.turn ? vec2(raw.y, raw.x) : raw).div(o.size);
    const c = new THREE.Color(o.tint);
    const arm = texture(set.arm, st);
    const m = new THREE.MeshStandardNodeMaterial();
    m.roughnessNode = arm.g.mul(o.rough ?? 1).clamp(0.05, 1);
    m.normalNode = normalMap(texture(set.normal, st), vec2(o.normal ?? 0.7));
    const stains = noise(raw.mul(0.21)).r.mul(0.4).add(0.8);
    m.colorNode = texture(set.map, st).rgb.mul(vec3(c.r, c.g, c.b)).mul(stains).mul(arm.r.mul(0.6).add(0.4));
    return this.indoors(m, room);
  }

  /** What is seen through the window of a neighbour: a lit room with a back wall, a lamp and somebody's furniture. */
  windowRoom(st: N, seed: N, view: N): N {
    const deep = float(0.55);
    // a box behind the pane: follow the look into it
    const q = st.sub(0.5).mul(2);
    const d = view;
    const tx = float(1).sub(q.x.mul(d.x.sign())).div(max(abs(d.x), 0.001));
    const ty = float(1).sub(q.y.mul(d.y.sign())).div(max(abs(d.y), 0.001));
    const tz = deep.mul(2).div(max(abs(d.z), 0.05));
    const t = min(min(tx, ty), tz);
    const hit = q.add(d.xy.mul(t));
    const back = step(tz, min(tx, ty));
    const lamp = exp(length(hit.sub(vec2(hash(seed.add(3)).sub(0.5).mul(1.2), hash(seed.add(9)).mul(0.5).add(0.1)))).mul(-2.6));
    const tone = mix(vec3(1, 0.5, 0.19), vec3(1, 0.66, 0.36), hash(seed.add(5)));
    const things = smoothstep(0.02, -0.02, hit.y.add(0.35).sub(noise(vec2(hit.x.mul(0.21).add(seed.mul(0.37)), seed)).r.sub(0.4).mul(1.7))).mul(back);
    const wall = mix(float(0.26), float(0.42), back).mul(select(ty.lessThan(min(tx, tz)), float(0.7), float(1)));
    return tone.mul(wall.add(lamp.mul(1.7))).mul(things.mul(-0.72).add(1));
  }
}
