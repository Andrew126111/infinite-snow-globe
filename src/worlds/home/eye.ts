import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import {
  type N, Fn, abs, atan, attribute, clamp, cos, cross, dot, exp, float, fract, length, max, min, mix, normalize, positionGeometry, pow, reflect, refract, sin, smoothstep, sqrt, step, uniform, varying, varyingProperty, vec2, vec3, vec4,
} from '../../core/tsl';
import { noise } from '../../materials/noise';
import { EYE, type EyeState } from './plan';

/** Everything here is in the millimetres of a real eye. x = to the visitor's right, y = up, z = towards the visitor. */
const BALL = 12;
const CORNEA = 7.8;
/** centre of the clear bulge in front, and radius where it meets the white */
const BULGE = 5.35;
const LIMBUS = 5.9;
/** depth of the iris behind the clear bulge */
const IRIS_Z = 9.95;
/** A soft hump, 1 at zero. (Squared by hand: pow() of a negative number is undefined on graphics chips.) */
const bell = (d: N): N => exp(d.mul(d).negate());
const LAMP = new THREE.Vector3(-0.5, 0.62, 0.6).normalize();

/**
 * An eye as large as a street, looking in.
 *
 * Three soft things and one wet one. The ball is a lathe with a clear bulge: a view ray is bent at
 * the bulge and followed to the iris behind it, so the iris really lies deeper than the glint on top
 * of it and shifts when you move. The skin is a height field around the opening; closing the lid
 * pulls the same field down over the ball, so folds stretch as skin does. The lashes grow out of the
 * edge of the lids and go with them. All light comes from the desk lamp of the room outside, from a
 * window on the other side, and from below, where our own small street shines up at the face.
 */
export class Eye {
  readonly group = new THREE.Group();
  private readonly blink = uniform(0);
  private readonly smile = uniform(0);
  private readonly pupil = uniform(3);
  /** 0..1 how far the light of the globe and the room reaches the face */
  readonly light = uniform(0);
  private readonly down = uniform(0);
  private readonly gaze = uniform(new THREE.Matrix3());
  /** camera, in the frame of the face */
  private readonly eyeAt = uniform(new THREE.Vector3(0, 0, 40));
  private readonly m = new THREE.Matrix4();

  constructor(low: boolean) {
    this.group.position.copy(EYE.centre);
    this.group.rotation.y = -Math.PI / 2;
    this.group.scale.setScalar(EYE.scale);
    this.group.add(this.ball(), this.skin(low), this.rims(), this.lashes(low), this.brow(low), this.caruncle());
    this.group.traverse((o) => (o.frustumCulled = false));
    this.group.visible = false;
  }

  // ------------------------------------------------------------------ shape of the lids

  private e(x: N): N {
    return x.add(0.5).div(13.7);
  }
  private middle(x: N): N {
    return mix(float(-1.3), float(0.9), clamp(this.e(x).mul(0.5).add(0.5), 0, 1));
  }
  private arch(x: N): N {
    const e = this.e(x);
    return max(e.mul(e).oneMinus(), 0);
  }
  private lowEdge(x: N): N {
    const k = this.arch(x);
    return this.middle(x).sub(pow(k, 0.8).mul(this.e(x).mul(0.16).add(4.5))).add(this.smile.mul(pow(k, 0.7)).mul(1.9)).add(this.blink.mul(k).mul(0.5)).add(this.down.mul(k).mul(-0.5));
  }
  private openEdge(x: N): N {
    const k = this.arch(x);
    return this.middle(x).add(pow(k, 0.68).mul(this.e(x).mul(-0.32).add(5.5))).sub(this.smile.mul(k).mul(0.75)).sub(this.down.mul(k).mul(1.5));
  }
  private highEdge(x: N): N {
    return mix(this.openEdge(x), this.lowEdge(x).add(0.12), this.blink);
  }

  /** Depth of the skin at x, y. */
  private height(x: N, y: N): N {
    const g = (d: N, w: number): N => bell(d.div(w));
    const over = sqrt(max(float(13.15 * 13.15).sub(x.mul(x).mul(0.9)).sub(y.mul(y).mul(0.97)), 1));
    const outer = max(x.sub(4), 0);
    const inner = max(x.add(13).negate(), 0);
    const face = float(7.2).sub(outer.mul(outer).mul(0.017)).add(inner.mul(inner).mul(0.028).min(9))
      .add(g(y.sub(19), 7.5).mul(5.6)).add(g(y.add(19), 9).mul(3)).add(this.smile.mul(g(y.add(11), 4.6)).mul(1.7)).sub(max(y.sub(25), 0).mul(0.12));
    const k = float(4.5);
    const h = max(k.sub(abs(over.sub(face))), 0).div(k);
    const base = max(over, face).add(h.mul(h).mul(k).mul(0.25));
    // the crease the upper lid folds into, and the fuller skin that hangs over it
    const open = this.blink.oneMinus();
    const crease = y.sub(this.openEdge(x)).sub(pow(this.arch(x), 0.5).mul(2.6).add(1.2));
    const wide = smoothstep(-17, -11, x).mul(smoothstep(20, 13, x));
    const fold = g(crease, 0.42).mul(-0.75).mul(open.mul(0.85).add(0.15)).add(smoothstep(0, 0.9, crease).mul(exp(max(crease, 0).mul(-0.33))).mul(0.95).mul(open)).mul(wide);
    // two soft lines under the eye
    const under = y.sub(this.lowEdge(x));
    const bag = g(under.add(3), 0.5).mul(-0.3).add(g(under.add(1.7), 1).mul(this.smile.mul(0.8).add(0.35))).add(g(under.add(6.2).add(x.mul(0.08)), 0.7).mul(-0.28).mul(this.smile.mul(0.8).add(0.4))).mul(wide);
    return base.add(fold).add(bag);
  }

  /** Fine relief: laughter lines, creases, pores. Only light sees it. */
  private relief(x: N, y: N): N {
    const q = vec2(x.sub(12.2), y.sub(0.8));
    const r = length(q);
    const a = atan(q.y, q.x.max(0.01)).add(noise(q.mul(0.024)).r.sub(0.5).mul(0.5));
    const reach = smoothstep(1.5, 4.5, r).mul(smoothstep(17, 7, r)).mul(step(0, q.x));
    let lines: N = float(0);
    for (const [at, w, deep] of [[-0.62, 0.05, 0.7], [-0.36, 0.06, 1], [-0.1, 0.05, 0.9], [0.14, 0.055, 1], [0.4, 0.05, 0.75], [0.66, 0.06, 0.45]] as const) lines = lines.add(bell(a.sub(at).div(w)).mul(deep));
    const crow = lines.mul(reach).mul(this.smile.mul(0.75).add(0.2)).mul(r.mul(0.05).add(0.25)).mul(-0.62);
    const a1 = x.mul(0.83).add(y.mul(0.56));
    const a2 = x.mul(-0.6).add(y.mul(0.8));
    const folds = noise(vec2(a1.mul(0.03), a2.mul(0.075))).g.add(noise(vec2(a2.mul(0.027), a1.mul(0.066)).add(0.4)).g).sub(1).mul(0.24);
    const pores = noise(vec2(x, y).mul(0.105)).a.sub(0.5).mul(0.1).add(noise(vec2(x, y).mul(0.31)).g.sub(0.5).mul(0.09));
    return crow.add(folds).add(pores);
  }

  // ------------------------------------------------------------------ light

  /** Light on something soft. `wrap` lets it creep round the edge, red furthest: that is what skin does. */
  private lit(n: N, wrap: N): N {
    const key = clamp(dot(n, vec3(LAMP.x, LAMP.y, LAMP.z)).add(wrap).div(wrap.add(1)), 0, 1);
    const window = clamp(dot(n, normalize(vec3(0.85, 0.25, 0.4))).mul(0.75).add(0.25), 0, 1);
    const below = clamp(dot(n, normalize(vec3(0.05, -0.5, 0.8))).mul(0.8).add(0.2), 0, 1);
    return vec3(1, 0.72, 0.46).mul(key.mul(key).mul(0.75)).add(vec3(0.3, 0.42, 0.66).mul(window).mul(0.13)).add(vec3(1, 0.56, 0.27).mul(below).mul(0.24)).add(0.02).mul(this.light);
  }

  /** What a wet surface shows of the room: the lamp, a window with four panes, and in front of it all the globe with this street in it. */
  private mirror(d: N): N {
    const q = d.xy.div(d.z.max(0.08)).clamp(-5, 5).toVar();
    // the lamp: a bright disc in a dark shade
    const lampDir = vec3(LAMP.x, LAMP.y, LAMP.z);
    const l = dot(d, lampDir);
    const lamp = smoothstep(0.962, 0.985, l).mul(smoothstep(0.96, 1, l).mul(20).add(16)).add(smoothstep(0.8, 0.99, l).mul(1.1));
    // the window on the other side
    const w = q.sub(vec2(1.0, 0.72)).toVar();
    const frame = smoothstep(0.36, 0.33, abs(w.x)).mul(smoothstep(0.44, 0.41, abs(w.y))).mul(smoothstep(0.018, 0.034, abs(w.x))).mul(smoothstep(0.018, 0.034, abs(w.y.sub(0.08))));
    const panes = vec3(0.62, 0.8, 1.15).mul(frame).mul(5.5);
    // the globe
    const c = q.sub(vec2(0.0, -0.1)).toVar();
    const r = length(c);
    const inside = smoothstep(0.66, 0.64, r);
    const rim = smoothstep(0.075, 0, abs(r.sub(0.63))).mul(smoothstep(-0.5, 0.7, c.y.sub(c.x.mul(0.5)))).mul(3.4);
    // curved by the glass
    const s = c.mul(r.mul(r).mul(0.9).add(1)).mul(0.74).toVar();
    const land = s.y.add(0.2).add(s.x.mul(s.x).mul(0.22)).toVar();
    const snow = smoothstep(0.012, 0, land).mul(exp(land.min(0).mul(2.6)));
    let houses: N = vec3(0.01, 0.014, 0.024).add(vec3(0.42, 0.33, 0.27).mul(snow));
    const house = (x: number, wide: number, high: number, peak: number, power: number): void => {
      const p = vec2(s.x.sub(x), land).toVar();
      const wall = step(abs(p.x), wide).mul(step(0, p.y)).mul(step(p.y, high));
      const slope = float(high + peak).sub(abs(p.x).mul(peak / (wide * 1.18)));
      const roof = step(abs(p.x), wide * 1.18).mul(step(high, p.y)).mul(step(p.y, slope));
      const cell = vec2(fract(p.x.div(wide).add(1)), fract(p.y.div(high / 2))).toVar();
      const pane = step(abs(cell.x.sub(0.5)), 0.22).mul(step(abs(cell.y.sub(0.55)), 0.24)).mul(wall);
      houses = mix(houses, vec3(0.05, 0.04, 0.035), wall);
      houses = mix(houses, vec3(0.3, 0.33, 0.42), roof);
      houses = houses.add(vec3(1, 0.52, 0.18).mul(pane).mul(power));
    };
    house(-0.42, 0.075, 0.12, 0.07, 6);
    house(0.4, 0.08, 0.1, 0.08, 6);
    house(-0.22, 0.075, 0.13, 0.08, 7);
    house(0.21, 0.07, 0.12, 0.07, 6);
    house(0, 0.095, 0.18, 0.11, 15);
    const globe = houses.mul(inside).add(vec3(1, 0.75, 0.5).mul(rim));
    const room = vec3(0.09, 0.062, 0.042).mul(d.y.mul(0.4).add(0.7)).mul(inside.oneMinus());
    return vec3(1, 0.74, 0.46).mul(lamp).add(panes.mul(inside.oneMinus())).add(globe).add(room).mul(step(0, d.z));
  }

  // ------------------------------------------------------------------ the ball

  private ball(): THREE.Mesh {
    const profile: THREE.Vector2[] = [];
    for (let i = 0; i <= 22; i++) {
      const r = (i / 22) * LIMBUS;
      profile.push(new THREE.Vector2(r, BULGE + Math.sqrt(CORNEA * CORNEA - r * r)));
    }
    for (let i = 1; i <= 26; i++) {
      const a = Math.asin(LIMBUS / BALL) + (i / 26) * 1.7;
      profile.push(new THREE.Vector2(Math.sin(a) * BALL, Math.cos(a) * BALL));
    }
    const g = new THREE.LatheGeometry(profile, 72).rotateX(Math.PI / 2);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.fog = false;
    const at = varying(positionGeometry);
    m.positionNode = this.gaze.mul(positionGeometry);
    m.colorNode = Fn(() => {
      const p = at.toVar();
      const world = this.gaze.mul(p).toVar();
      const rr = length(p.xy);
      const n = normalize(mix(normalize(p.sub(vec3(0, 0, BULGE))), normalize(p), smoothstep(5.1, 6.9, rr))).toVar();
      const nG = normalize(this.gaze.mul(n)).toVar();
      const v = normalize(world.sub(this.eyeAt)).toVar();
      const vL = normalize(v.mul(this.gaze)).toVar(); // row vector times a rotation = the rotation undone
      const lampL = normalize(vec3(LAMP.x, LAMP.y, LAMP.z).mul(this.gaze)).toVar();

      // through the clear bulge to the iris behind it
      const ray = refract(vL, n, float(1 / 1.336)).toVar();
      const t = float(IRIS_Z).sub(p.z).div(min(ray.z, -0.05)).max(0);
      const q = p.xy.add(ray.xy.mul(t)).toVar();
      const iris = this.iris(q, lampL);

      // the white, which is never white: ivory, pink towards the corners, small veins
      const cornerness = smoothstep(4.5, 13, abs(world.x)).toVar();
      const st = p.xy.mul(0.03).add(p.z.mul(0.011));
      const bent = st.add(noise(st.mul(1.7)).rg.sub(0.5).mul(0.16)).toVar();
      const thread = (scale: number, w: number): N => smoothstep(w, 0, abs(noise(bent.mul(vec2(scale * 0.55, scale))).r.sub(0.5)));
      const veins = thread(1.6, 0.011).mul(0.55).add(thread(3.7, 0.014).mul(0.35)).mul(noise(st.mul(2.4)).g.mul(2.1)).mul(cornerness.mul(0.85).add(0.2)).clamp(0, 1);
      let white: N = mix(vec3(0.8, 0.735, 0.69), vec3(0.76, 0.5, 0.42), cornerness.mul(0.55));
      white = mix(white, vec3(0.62, 0.12, 0.08), veins.mul(0.75));
      white = white.mul(this.lit(nG, float(0.45))).mul(1.12);
      const edge = smoothstep(5.35, 6.35, rr.add(noise(vec2(atan(p.y, p.x).div(6.2832).mul(3), 0.3)).g.sub(0.5).mul(0.35)));
      const body = mix(iris, white, edge).toVar();

      // shade of the lids and lashes on the wet ball
      const high = this.highEdge(world.x).sub(world.y).toVar();
      const low = world.y.sub(this.lowEdge(world.x)).toVar();
      const lashShade = noise(vec2(world.x.mul(0.35), 0.2)).g.mul(0.5).add(0.62);
      const shade = smoothstep(-0.2, 3.4, high.mul(lashShade)).mul(0.72).add(0.28).mul(smoothstep(-0.3, 1.5, low).mul(0.45).add(0.55)).mul(smoothstep(14, 9.5, abs(world.x)).mul(0.5).add(0.5));
      body.mulAssign(shade);

      // the wet surface
      const ripple = noise(world.xy.mul(0.045)).rg.sub(0.5).mul(0.035).mul(smoothstep(5.5, 7, rr));
      const mirrored = reflect(v, normalize(nG.add(vec3(ripple, 0)))).toVar();
      const facing = clamp(dot(v.negate(), nG), 0, 1);
      const fresnel = float(0.026).add(pow(facing.oneMinus(), 5).mul(0.6));
      const wet = this.mirror(mirrored).mul(fresnel).mul(smoothstep(0, 1.2, high)).mul(this.light);
      // tears gather along the lower lid and catch the lamp
      const tear = smoothstep(0.42, 0.2, low).mul(smoothstep(0.02, 0.14, low)).mul(noise(vec2(world.x.mul(0.05), 0.7)).g.mul(1.5)).mul(smoothstep(11, 6, abs(world.x.add(1.5))));
      return vec4(body.add(wet).add(vec3(1, 0.82, 0.62).mul(tear).mul(0.5).mul(this.light)), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'eyeball';
    return mesh;
  }

  /** Warm brown iris: spokes, a frill round the pupil, small hollows, rings where it folds, a dark rim. */
  private iris(q: N, lamp: N): N {
    const r = length(q).toVar();
    const turn = atan(q.y, q.x).div(6.28318).toVar();
    const soft = noise(vec2(turn.mul(6), 0.13)).g.sub(0.5);
    const pupil = this.pupil.add(soft.mul(0.16)).toVar();
    const k = r.sub(pupil).div(float(6.15).sub(pupil)).toVar();
    const relief = (dk: number, da: number): N => {
      const u = turn.add(da);
      const w = k.add(dk);
      const sway = noise(vec2(u.mul(4), w.mul(0.3))).r.sub(0.5).mul(0.035);
      const thick = noise(vec2(u.add(sway).mul(7), w.mul(0.13).add(0.2))).g;
      const thin = noise(vec2(u.add(sway.mul(0.6)).mul(19), w.mul(0.23).add(0.5))).g;
      const strands = thick.mul(0.65).add(thin.mul(0.45));
      // the frill: a raised, wavy ring a third of the way out
      const wave = float(0.3).add(noise(vec2(u.mul(3), 0.8)).g.sub(0.5).mul(0.34));
      const frill = bell(w.sub(wave).div(0.055)).mul(0.4);
      const hollow = smoothstep(0.56, 0.7, noise(vec2(u.mul(5), w.mul(0.42).add(0.31))).g).mul(smoothstep(0.24, 0.36, w)).mul(smoothstep(0.78, 0.5, w));
      const rings = sin(w.mul(34).add(noise(vec2(u.mul(2), 0.4)).r.mul(5))).mul(0.06).mul(smoothstep(0.5, 0.7, w));
      return strands.add(frill).sub(hollow.mul(0.38)).add(rings);
    };
    const h = relief(0, 0).toVar();
    const dr = relief(0.035, 0).sub(h);
    const da = relief(0, 0.006).sub(h);
    // light from the side picks out the strands
    const out = q.div(r.max(0.01));
    const along = vec2(out.y.negate(), out.x);
    const slope = out.mul(dr).add(along.mul(da)).mul(2.3);
    const relit = clamp(float(0.62).sub(dot(slope, lamp.xy).mul(1.5)), 0.06, 2.2);
    // the bulge gathers light on the side away from the lamp
    const pool = clamp(dot(q.div(6), lamp.xy.negate()).mul(0.75).add(0.62), 0.16, 1.6);
    const patch = noise(vec2(turn.mul(2), k.mul(0.2))).r;
    const near = vec3(0.3, 0.09, 0.025);
    const amber = mix(vec3(0.33, 0.118, 0.03), vec3(0.43, 0.185, 0.05), patch);
    const outer = vec3(0.19, 0.075, 0.027);
    let c: N = mix(mix(near, amber, smoothstep(0.12, 0.42, k)), outer, smoothstep(0.55, 0.95, k));
    c = c.mul(pow(clamp(h, 0.05, 1.4), 1.2).mul(1.75).add(0.16));
    c = c.mul(relit).mul(pool);
    c = mix(c, vec3(0.03, 0.014, 0.009), smoothstep(0.7, 1.0, k.add(soft.mul(0.08))).mul(0.9));
    c = c.mul(smoothstep(0.0, 0.07, k)); // a dark frill of pigment at the pupil
    // small dark freckles
    const spot = smoothstep(0.86, 0.95, noise(q.mul(0.021).add(0.37)).g.mul(noise(q.mul(0.06)).r).mul(2.6)).mul(0.6);
    c = c.mul(spot.oneMinus()).mul(1.75);
    const glow = this.light;
    const hole = vec3(0.004, 0.003, 0.003);
    return mix(hole, c.mul(glow), smoothstep(-0.012, 0.03, k));
  }

  // ------------------------------------------------------------------ the skin

  private skin(low: boolean): THREE.Mesh {
    const nx = low ? 90 : 150;
    const nv = low ? 20 : 34;
    const pos: number[] = [];
    const idx: number[] = [];
    const span = [-44, 34] as const;
    for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nx; i++) {
        const a = (i / nx) * 2 - 1;
        const x = (span[0] + span[1]) / 2 + ((span[1] - span[0]) / 2) * (0.62 * a + 0.38 * a ** 3);
        pos.push(x + 0, (j / nv) ** 1.7, side);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i;
        idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: true });
    m.fog = false;
    const at = varyingProperty('vec3', 'vSkin');
    m.positionNode = Fn(() => {
      const x = positionGeometry.x;
      const v = positionGeometry.y;
      const upper = step(0, positionGeometry.z);
      const from = mix(this.lowEdge(x), this.highEdge(x), upper);
      const y = mix(from, mix(float(-32), float(38), upper), v).toVar();
      const p = vec3(x, y, this.height(x, y)).toVar();
      at.assign(p);
      return p;
    })();
    m.colorNode = Fn(() => {
      const { x, y } = at;
      const e = 0.09;
      const full = (a: N, b: N): N => this.height(a, b).add(this.relief(a, b));
      const h = full(x, y).toVar();
      const n = normalize(vec3(h.sub(full(x.add(e), y)), h.sub(full(x, y.add(e))), e)).toVar();
      const flat = normalize(vec3(this.height(x, y).sub(this.height(x.add(0.5), y)), this.height(x, y).sub(this.height(x, y.add(0.5))), 0.5)).toVar();
      const v = normalize(at.sub(this.eyeAt));
      // to the edge of the opening: redder, thinner, damp
      const gap = min(abs(y.sub(this.highEdge(x))), abs(y.sub(this.lowEdge(x))));
      const near = exp(gap.mul(-0.55)).mul(smoothstep(20, 13, abs(x)));
      const blotch = noise(vec2(x, y).mul(0.013)).r;
      const freckle = smoothstep(0.62, 0.74, noise(vec2(x, y).mul(0.047)).g).mul(smoothstep(0.5, 0.66, noise(vec2(x, y).mul(0.011).add(0.4)).r)).mul(smoothstep(-2, -7, y));
      let skin: N = mix(vec3(0.5, 0.31, 0.225), vec3(0.6, 0.385, 0.285), blotch);
      skin = mix(skin, vec3(0.6, 0.27, 0.185), near.mul(0.6));
      skin = mix(skin, vec3(0.43, 0.22, 0.15), bell(y.add(6.5).sub(x.mul(x).mul(0.012)).div(2.6)).mul(0.24)); // tired after a long evening
      skin = skin.mul(freckle.mul(-0.28).add(1));
      // red light creeps furthest under the skin, blue hardly
      const wide = this.lit(normalize(mix(n, flat, 0.75)), float(0.42));
      const mid = this.lit(normalize(mix(n, flat, 0.45)), float(0.26));
      const tight = this.lit(n, float(0.14));
      const light = vec3(wide.r, mid.g, tight.b);
      // deep in a crease hardly any light arrives
      const cave = clamp(this.relief(x, y).mul(1.1).add(1), 0.55, 1.1);
      const lashShadow = smoothstep(0, 1.8, gap).mul(0.22).add(0.78);
      // a thin film of oil and the dampness at the rim
      const half = normalize(vec3(LAMP.x, LAMP.y, LAMP.z).sub(v));
      const damp = near.mul(near);
      const shine = pow(max(dot(n, half), 0), mix(float(26), float(70), damp)).mul(mix(float(0.085), float(0.3), damp));
      const rim = pow(clamp(dot(v, n).add(1), 0, 1), 3).mul(0.12);
      const c = skin.mul(light).mul(1.75).mul(cave).mul(lashShadow).add(vec3(1, 0.85, 0.7).mul(shine).mul(this.light)).add(vec3(1, 0.5, 0.25).mul(rim).mul(this.light));
      // a face this close is sharp only here; away from the eye it melts into the room
      const alpha = smoothstep(33, 21, x).mul(smoothstep(37, 24, y)).mul(smoothstep(-31, -20, y)).mul(smoothstep(-43, -30, x));
      return vec4(c, alpha);
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = 1;
    mesh.name = 'skin';
    return mesh;
  }

  /** The wet pink edge of both lids, as thick as a lid is. */
  private rims(): THREE.Mesh {
    const pos: number[] = [];
    const idx: number[] = [];
    const nx = 110;
    const nv = 5;
    for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nx; i++) pos.push(-14.4 + (i / nx) * 27.8, j / nv, side);
      for (let j = 0; j < nv; j++) for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i;
        idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.fog = false;
    const at = varyingProperty('vec4', 'vRim');
    m.positionNode = Fn(() => {
      const x = positionGeometry.x;
      const k = positionGeometry.y;
      const upper = step(0, positionGeometry.z);
      const y = mix(this.lowEdge(x), this.highEdge(x), upper).toVar();
      const ball = sqrt(max(float(11.9 * 11.9).sub(x.mul(x)).sub(y.mul(y)), 6));
      const round = k.mul(k.oneMinus()).mul(0.5);
      const p = vec3(x, y.add(mix(round, round.negate(), upper)).sub(mix(k.mul(-0.25), k.mul(0.25), upper).negate()), mix(this.height(x, y), ball, k)).toVar();
      at.assign(vec4(p, k));
      return p;
    })();
    m.colorNode = Fn(() => {
      const upper = step(this.middle(at.x), at.y);
      const n = normalize(vec3(0, mix(float(1), float(-1), upper), 0.75));
      const wet = smoothstep(0.35, 0.8, at.w);
      const c = mix(vec3(0.62, 0.33, 0.24), vec3(0.72, 0.29, 0.235), wet).mul(noise(at.xy.mul(0.09)).g.mul(0.5).add(0.75));
      const glint = smoothstep(0.62, 0.72, noise(vec2(at.x.mul(0.09), at.w.mul(0.1))).g).mul(wet).mul(0.35);
      return vec4(c.mul(this.lit(n, float(0.5))).mul(1.5).add(vec3(1, 0.8, 0.6).mul(glint).mul(this.light)), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'lid edges';
    return mesh;
  }

  /** The small pink cushion in the inner corner. */
  private caruncle(): THREE.Mesh {
    const g = new THREE.SphereGeometry(1, 24, 16);
    const m = new THREE.MeshBasicNodeMaterial();
    m.fog = false;
    const at = varying(positionGeometry);
    const pink = positionGeometry.mul(vec3(2.1, this.blink.mul(-0.75).add(1.0), 0.8)).add(vec3(-12.2, this.middle(float(-12)).sub(0.1), 5.1));
    m.positionNode = pink;
    m.colorNode = Fn(() => {
      const n = normalize(at.add(noise(at.xy.mul(0.16)).rgr.sub(0.5).mul(0.7)));
      const v = normalize(vec3(0, 0, -1));
      const shine = pow(max(dot(n, normalize(vec3(LAMP.x, LAMP.y, LAMP.z).sub(v))), 0), 50).mul(0.6);
      return vec4(vec3(0.68, 0.27, 0.21).mul(this.lit(n, float(0.4))).mul(1.3).add(vec3(1, 0.85, 0.7).mul(shine).mul(this.light)), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'corner';
    return mesh;
  }

  // ------------------------------------------------------------------ hairs

  private hairs(count: number, steps: number, data: Float32Array, name: string, path: (l: N, hair: N, extra: N) => N, colour: (l: N, hair: N) => N, width: (l: N, hair: N) => N): THREE.Mesh {
    const g = new THREE.PlaneGeometry(1, 1, 1, steps).translate(0, 0.5, 0);
    g.setAttribute('hair', new THREE.InstancedBufferAttribute(data.subarray(0, count * 4), 4));
    g.setAttribute('more', new THREE.InstancedBufferAttribute(data.subarray(count * 4), 4));
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
    m.fog = false;
    const hair = attribute('hair', 'vec4');
    const more = attribute('more', 'vec4');
    const across = varying(positionGeometry.x);
    const along = varying(positionGeometry.y);
    const own = varying(hair);
    m.positionNode = Fn(() => {
      const l = positionGeometry.y;
      const p = path(l, hair, more).toVar();
      const ahead = path(l.add(0.06), hair, more).sub(p);
      const side = normalize(cross(ahead, p.sub(this.eyeAt)));
      return p.add(side.mul(positionGeometry.x).mul(width(l, hair)));
    })();
    m.colorNode = Fn(() => {
      const round = smoothstep(0.5, 0.2, abs(across));
      return vec4(colour(along, own).mul(this.light), round.mul(smoothstep(1, 0.86, along)).mul(0.94));
    })();
    const mesh = new THREE.Mesh(g, m);
    (mesh as unknown as { count: number }).count = count;
    mesh.name = name;
    mesh.renderOrder = 3;
    return mesh;
  }

  private lashes(low: boolean): THREE.Mesh {
    const random = rng(8);
    const upper = low ? 120 : 190;
    const lower = low ? 60 : 95;
    const n = upper + lower;
    const data = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
      const top = i < upper;
      const u = top ? (i + random() * 1.4) / upper : (i - upper + random() * 1.6) / lower;
      const x = top ? -10.6 + u * 23.2 : -9 + u * 21.4;
      const e = (x + 0.5) / 13.7;
      const long = top ? 6 + 1.7 * Math.max(0, e) - 2 * Math.max(0, -e) ** 1.5 : 3 + 0.9 * e;
      // hairs lean together in small bunches
      const bunch = Math.sin(u * (top ? 163 : 97) + Math.sin(u * 31) * 1.4) * (0.4 + random() * 0.6);
      data.set([x, top ? 1 : -1, long * (0.5 + random() ** 0.6 * 0.55), random()], i * 4);
      data.set([e * 0.85 + bunch * 0.13 + (random() - 0.5) * 0.34, random() * 0.55, 0.85 + random() * 0.35, 0], n * 4 + i * 4);
    }
    const path = (l: N, hair: N, more: N): N => {
      const x = hair.x.add(more.x.mul(0.1));
      const upperSide = step(0, hair.y);
      const y = mix(this.lowEdge(x), this.highEdge(x), upperSide);
      const root = vec3(x, y.add(mix(float(-0.05), float(0.08), upperSide)), this.height(x, y).sub(more.y.mul(0.8)));
      const bow = l.mul(l);
      // upper lashes come out, dip a little and sweep up; when the lid falls they turn down with it
      const turn = this.blink.mul(1.25).add(this.smile.mul(0.12)).add(this.down.mul(0.3));
      const f = l.mul(0.86).sub(bow.mul(0.3));
      const up = l.mul(-0.1).add(bow.mul(0.66).mul(more.z));
      const upperY = up.mul(cos(turn)).sub(f.mul(sin(turn)));
      const upperZ = f.mul(cos(turn)).add(up.mul(sin(turn)));
      const lowerY = l.mul(-0.62).add(bow.mul(0.26)).add(this.smile.mul(l).mul(0.1));
      const lowerZ = l.mul(0.75).sub(bow.mul(0.25));
      const o = vec3(more.x.mul(l.mul(0.55).add(bow.mul(0.45))), mix(lowerY, upperY, upperSide), mix(lowerZ, upperZ, upperSide));
      return root.add(o.mul(hair.z));
    };
    return this.hairs(n, 9, data, 'lashes', path,
      (l, hair) => mix(vec3(0.012, 0.008, 0.006), vec3(0.11, 0.062, 0.034), smoothstep(0.25, 1, l).mul(hair.w.mul(0.6).add(0.4))),
      (l, hair) => pow(l.oneMinus().max(0.02), 0.7).mul(hair.y.mul(0.028).add(0.112)));
  }

  private brow(low: boolean): THREE.Mesh {
    const random = rng(19);
    const n = low ? 260 : 460;
    const data = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
      const u = random();
      const x = -17 + u * 38;
      const mid = 17.2 + 4.2 * Math.sin(Math.min(1, u * 1.25) * 2.1) - 5.5 * Math.max(0, u - 0.62);
      const thick = 2.9 * (1 - u * 0.68);
      const side = (random() + random() - 1) * thick;
      data.set([x, mid + side, 5.2 + random() * 3.4 - u * 1.4, random()], i * 4);
      // inner hairs stand up, outer ones lie along the brow, upper and lower rows meet in the middle
      const lean = 1.15 - u * 1.25 - (side / thick) * 0.55 + (random() - 0.5) * 0.35;
      data.set([Math.cos(lean), Math.sin(lean), 0.5 + random() * 0.6, 0], n * 4 + i * 4);
    }
    const path = (l: N, hair: N, more: N): N => {
      const lift = this.smile.mul(0.9);
      const x = hair.x.add(more.x.mul(l).mul(hair.z));
      const y = hair.y.add(lift).add(more.y.mul(l).mul(hair.z)).sub(l.mul(l).mul(0.8));
      return vec3(x, y, this.height(x, y).add(0.1).add(l.mul(l.oneMinus()).mul(4).mul(more.z)));
    };
    return this.hairs(n, 6, data, 'brow', path,
      (l, hair) => mix(vec3(0.028, 0.017, 0.011), vec3(0.15, 0.085, 0.045), l.mul(hair.w)),
      (l) => pow(l.oneMinus().max(0.02), 0.6).mul(0.17));
  }

  // ------------------------------------------------------------------ per frame

  /** @param s what the eye does now @param camera in world metres @param far metres it is still away */
  update(s: EyeState, camera: THREE.Vector3, far: number, time: number): void {
    const g = this.group;
    g.visible = s.near > 0.01;
    if (!g.visible) return;
    // a head is never still: it breathes
    g.position.set(EYE.centre.x + far, EYE.centre.y + Math.sin(time * 0.71) * 0.16 + far * 0.14, EYE.centre.z + Math.sin(time * 0.43) * 0.2 - far * 0.2);
    g.rotation.set(0, -Math.PI / 2, 0.035 + Math.sin(time * 0.37) * 0.006);
    g.updateMatrixWorld();
    this.eyeAt.value.copy(camera).applyMatrix4(this.m.copy(g.matrixWorld).invert());
    const r = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-s.pitch, s.yaw, 0, 'YXZ'));
    this.gaze.value.setFromMatrix4(r);
    this.blink.value = s.blink;
    this.smile.value = s.smile;
    this.pupil.value = s.pupil;
    this.down.value = clampOne(-s.pitch * 2.4);
  }

  /** Direction from the eye to a point, as the two angles it has to turn. */
  static towards(p: THREE.Vector3): { yaw: number; pitch: number } {
    const [x, y, z] = [p.z - EYE.centre.z, p.y - EYE.centre.y, EYE.centre.x - p.x];
    return { yaw: Math.atan2(x, z), pitch: Math.atan2(y, Math.hypot(x, z)) };
  }
}
const clampOne = (x: number): number => Math.max(0, Math.min(1, x));
