import * as THREE from 'three/webgpu';
import { damp, rng } from '../../core/math';
import {
  type N, Fn, abs, attribute, cameraPosition, cameraViewMatrix, clamp, cross, dot, exp, float, floor, fract, hash, instanceIndex, length, max, mix, normalize, positionGeometry, pow, reflect, round, screenUV, select, sin, smoothstep, step, uv, varying, varyingProperty, vec2, vec3, vec4, viewportSharedTexture,
} from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { Mass, type Paint } from '../chongqing/mass';
import { ARCH, BEAT, waterAt } from './plan';
import type { RioSpace } from './space';

const FAR = 112;
/** The same as groundAt in plan.ts, for sand and sea only. */
export const sandY = (q: N): N => select(q.lessThan(42), mix(float(2.9), float(2.3), q.sub(8).div(34)), select(q.lessThan(66), pow(max(float(66).sub(q).div(24), 0.0001), 1.15).mul(2.3), float(66).sub(q).mul(0.045)));

/** The sea, the seven waves, the wall and arch they become, and what swims in it. */
export class Sea {
  readonly group = new THREE.Group();
  /** only while you are inside: fish, drops */
  readonly close = new THREE.Group();
  readonly boats: THREE.Vector3[] = [];
  private readonly swash: THREE.Mesh;
  private readonly wall: THREE.Mesh;
  private readonly boatMesh: THREE.InstancedMesh;
  private readonly glowMesh: THREE.Mesh;
  private readonly glowAt: THREE.InstancedBufferAttribute;
  private readonly plan: { x: number; v: number; turn: number; lit: number; push: number; vx: number }[] = [];

  constructor(private readonly space: RioSpace, low: boolean) {
    const sheet = this.sheet(low ? 90 : 170, low ? 26 : 44);
    this.swash = new THREE.Mesh(sheet, this.waterMaterial(false));
    this.wall = new THREE.Mesh(sheet, this.waterMaterial(true));
    this.swash.name = 'swash';
    this.wall.name = 'wall of water';
    this.swash.renderOrder = 2;
    this.wall.renderOrder = 8;
    for (const m of [this.swash, this.wall]) m.frustumCulled = false;
    this.group.add(this.ocean(low), this.swash, this.wall);
    const [boats, glow, at] = this.offerings(low ? 26 : 44);
    this.boatMesh = boats;
    this.glowMesh = glow;
    this.glowAt = at;
    this.group.add(boats, glow);
    this.close.add(this.fish(low ? 50 : 120), this.drops(low ? 200 : 560));
  }

  // ------------------------------------------------------------------ shape

  private swell(p: N): N {
    const t = this.space.time;
    const deep = smoothstep(66, 130, p.y);
    return sin(p.y.mul(0.21).add(t.mul(0.95)).add(sin(p.x.mul(0.03)).mul(1.4))).mul(0.16).add(sin(p.y.mul(0.09).add(p.x.mul(0.05)).add(t.mul(0.6))).mul(0.2)).mul(deep);
  }
  /** The same as waterAt in plan.ts. x along the beach, v from sea to edge. */
  private water(x: N, v: N): N {
    const s = this.space;
    const here = s.rise.mul(smoothstep(235, 70, abs(x.sub(ARCH.x)))).toVar();
    const up = smoothstep(0, 0.55, here), over = smoothstep(0.4, 1, here);
    const fz = mix(float(FAR), s.edge.add(sin(x.mul(0.11).add(s.time.mul(0.3))).mul(1.1)).add(sin(x.mul(0.31)).mul(0.5)), v).toVar();
    const flat = vec2(fz, max(0, sandY(fz)).add(0.03).add(this.swell(vec2(x, fz))));
    const stand = vec2(float(91).sub(sin(v.mul(2.6)).mul(3.5)), v.mul(13).add(ARCH.base));
    const d = x.sub(ARCH.x).div(ARCH.apart).toVar();
    const near = abs(d.sub(round(d.sub(0.5))).sub(0.5)).mul(ARCH.apart);
    const a = v.mul(mix(float(1.98), float(3.02), smoothstep(25, 4, near))).toVar();
    // the standing water breathes
    const alive = sin(x.mul(0.09).add(s.time.mul(0.5)).add(a.mul(2))).mul(0.35).add(sin(x.mul(0.23).sub(s.time.mul(0.8)).add(a.mul(5))).mul(0.12)).mul(sin(a.min(3.1)));
    const arch = vec2(a.cos().mul(alive.add(ARCH.wide)).add(ARCH.z), a.sin().mul(alive.add(ARCH.high)).add(ARCH.base).add(v.mul(1.2)));
    const zy = mix(mix(flat, stand, up), arch, over).toVar();
    return vec3(x, zy.y, zy.x.add(s.bend(x)));
  }

  private sheet(nx: number, nv: number): THREE.BufferGeometry {
    const pos = new Float32Array((nx + 1) * (nv + 1) * 3);
    const index: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nx; i++) {
        const u = (i / nx) * 2 - 1;
        // close together where you walk; the ends reach along the whole beach
        pos.set([ARCH.x + 130 * u + 1500 * u ** 7, 0, j / nv], (j * (nx + 1) + i) * 3);
        if (i < nx && j < nv) {
          const p = j * (nx + 1) + i;
          index.push(p, p + 1, p + nx + 1, p + 1, p + nx + 2, p + nx + 1);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(index);
    return g;
  }

  /** Small waves in the shading normal, calmer the further away they are. */
  private ripples(st: N, away: N): N {
    const t = this.space.time;
    const a = noise(st.div(9).add(vec2(t.mul(0.021), t.mul(0.03)))).rg.sub(0.5);
    const b = noise(st.div(2.6).add(vec2(t.mul(-0.05), t.mul(0.06)))).rg.sub(0.5);
    return a.mul(0.5).add(b.mul(0.34).mul(exp(away.div(-60)))).mul(exp(away.div(-900)).mul(0.7).add(0.3));
  }

  private waterMaterial(glass: boolean): THREE.MeshBasicNodeMaterial {
    const s = this.space;
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
    const at = varyingProperty('vec3', 'vWaterAt'), nor = varyingProperty('vec3', 'vWaterN'), st = varyingProperty('vec2', 'vWaterSt');
    m.positionNode = Fn(() => {
      const g = positionGeometry;
      const p = this.water(g.x, g.z).toVar();
      const e = 0.012;
      const du = this.water(g.x.add(0.6), g.z).sub(p);
      const dv = this.water(g.x, g.z.add(e)).sub(this.water(g.x, g.z.sub(e)));
      nor.assign(normalize(cross(du, dv)));
      st.assign(vec2(g.x, g.z));
      const q = s.flow(p).toVar();
      at.assign(q);
      return s.pull(q);
    })();
    m.colorNode = Fn(() => {
      const p = at.toVar();
      const view = p.sub(cameraPosition).toVar();
      const away = length(view).toVar();
      const v = view.div(away).toVar();
      const here = s.rise.mul(smoothstep(235, 70, abs(st.x.sub(ARCH.x)))).toVar();
      const up = smoothstep(0.03, 0.5, here).toVar();
      const long = vec2(st.x, st.y.mul(46)).toVar();
      const rip = this.ripples(long, away).toVar();
      const n0 = normalize(nor).toVar();
      const side = vec3(1, 0, 0);
      const n = normalize(n0.add(side.mul(rip.x.mul(0.5))).add(cross(n0, side).mul(rip.y.mul(0.5)))).toVar();
      n.assign(select(dot(n, v).greaterThan(0), n.negate(), n));
      const facing = clamp(dot(n, v).negate(), 0, 1);
      const f = pow(facing.oneMinus(), 5).mul(0.9).add(0.03).toVar();
      const q = p.z.sub(s.bend(p.x)).toVar();
      const depth = max(p.y.sub(sandY(q)), 0).toVar();
      const light = s.floods(p, vec3(0, 1, 0)).add(s.bursts(p, null).mul(0.8)).toVar();
      const sheen = s.mirror(p, reflect(v, n), away.div(50).add(1.4).min(5), float(170)).toVar();
      // foam: torn lines that run up the sand, the lip of the wall, its foot
      const t = s.time;
      const torn = noise(long.div(vec2(7, 3.4)).add(vec2(0, t.mul(-0.03)))).r.mul(0.62).add(noise(long.div(1.7).add(vec2(t.mul(0.02), 0))).g.mul(0.38)).toVar();
      const from = st.y.oneMinus().mul(46);
      const run = fract(from.div(13).add(t.div(BEAT * 3.2)).add(sin(st.x.mul(0.05)).mul(0.25)));
      const lines = smoothstep(0.16, 0.0, run).add(smoothstep(0.75, 1, run).mul(0.35)).mul(smoothstep(30, 6, from)).mul(up.oneMinus());
      const rim = smoothstep(2.4, 0, from).mul(0.9);
      const lace = s.foam.mul(smoothstep(30, 8, from)).mul(0.4);
      const base = smoothstep(0.07, 0, st.y).mul(up).mul(0.8);
      const foam = smoothstep(0.62, 0.3, torn.add(0.42).sub(max(max(lines, rim), max(lace, base)).mul(0.62))).toVar();
      const white = vec3(0.86, 0.92, 0.95).mul(light.mul(0.95).add(vec3(0.05, 0.06, 0.07)));
      if (!glass) {
        const body = vec3(0.012, 0.045, 0.052).mul(light.mul(1.6).add(0.35));
        const solid = smoothstep(0, 1.6, depth).mul(0.92).add(0.05);
        const col = mix(body.mul(solid), sheen, f);
        const a = clamp(solid.add(f), 0, 1);
        return vec4(mix(col.div(a.max(0.05)), white, foam), max(a, foam.mul(s.foam.mul(-0.4).add(0.93))).mul(smoothstep(0, s.foam.mul(0.2).add(0.02), st.y.oneMinus().sub(torn.mul(s.foam).mul(0.08)))));
      }
      // standing water: the night, the bursts and the ships are bent, tinted and brightened by it
      const eye = cameraViewMatrix.mul(vec4(n, 0)).xyz;
      const lens = eye.xy.mul(mix(float(0.012), float(0.045), up));
      const seen = viewportSharedTexture(clamp(screenUV.add(vec2(lens.x, lens.y.negate())), 0.002, 0.998)).rgb.toVar();
      const thick = mix(smoothstep(0, 1.6, depth), float(0.27).add(pow(facing.oneMinus(), 2).mul(0.45)), up).toVar();
      const deep = vec3(0.018, 0.11, 0.115);
      const veins = noise(long.div(vec2(10, 9)).add(vec2(t.mul(0.018), t.mul(0.045)))).r.add(noise(long.div(vec2(7.5, 11)).sub(vec2(t.mul(0.02), t.mul(-0.03)))).r).sub(1);
      const line = pow(float(1).sub(abs(veins).mul(3)).clamp(0, 1), 3).toVar();
      // broad slow folds that the light gathers in, as in thick clear glass
      const fold = noise(long.div(vec2(24, 70)).add(vec2(t.mul(0.008), t.mul(0.012)))).g.toVar();
      const glow = vec3(0.10, 0.36, 0.34).mul(line.mul(noise(long.div(43)).g.sub(0.3).max(0).mul(0.55)).add(fold.mul(fold).mul(0.55)).add(0.05)).mul(light.mul(1.5).add(0.32)).mul(up);
      const through = seen.mul(mix(vec3(1), vec3(0.62, 0.93, 0.92), thick)).mul(mix(float(1), float(1.12), up));
      const col = through.mul(thick.mul(0.45).oneMinus()).add(deep.mul(light.mul(1.4).add(0.3)).mul(thick)).add(glow).add(sheen.mul(f)).toVar();
      // the crest catches the light
      const lip = smoothstep(0.9, 1, st.y).mul(up);
      const crest = smoothstep(0.7, 0.25, torn.add(0.5).sub(lip.mul(0.62)));
      col.assign(mix(col, white.add(vec3(0.03, 0.09, 0.09)), max(foam, crest.mul(up)).mul(0.88)));
      return vec4(col, smoothstep(0, 0.012, st.y.oneMinus()).mul(mix(smoothstep(0, 0.05, depth).max(foam), float(1), up)));
    })();
    m.fog = false;
    return m;
  }

  private ocean(low: boolean): THREE.Mesh {
    const s = this.space;
    const nx = low ? 60 : 110, nz = low ? 44 : 80;
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3), nor = new Float32Array(pos.length);
    const index: number[] = [];
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const u = (i / nx) * 2 - 1, k = j / nz, o = (j * (nx + 1) + i) * 3;
        pos.set([ARCH.x + 300 * u + 4200 * u ** 5, 0, 60 * k + 5200 * k ** 4], o);
        nor[o + 1] = 1;
        if (i < nx && j < nz) {
          const p = j * (nx + 1) + i;
          index.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(index);
    const m = new THREE.MeshBasicNodeMaterial();
    const at = varyingProperty('vec3', 'vSeaAt');
    m.positionNode = Fn(() => {
      const p = positionGeometry;
      const up = smoothstep(0, 0.55, s.rise.mul(smoothstep(235, 70, abs(p.x.sub(ARCH.x)))));
      const near = mix(float(FAR), float(91), up);
      const z = p.z.add(near);
      const q = s.flow(vec3(p.x, this.swell(vec2(p.x, z)).add(0.03), z.add(s.bend(p.x)))).toVar();
      at.assign(q);
      return s.pull(q);
    })();
    m.colorNode = Fn(() => {
      const p = at.toVar();
      const view = p.sub(cameraPosition).toVar();
      const away = length(view).toVar();
      const v = view.div(away).toVar();
      const rip = this.ripples(p.xz, away).toVar();
      const n = normalize(vec3(rip.x.mul(0.5), 1, rip.y.mul(0.62))).toVar();
      const facing = clamp(dot(n, v).negate(), 0, 1);
      const f = pow(facing.oneMinus(), 5).mul(0.92).add(0.03);
      const r = reflect(v, n).toVar();
      const sheen = s.mirror(p, vec3(r.x, abs(r.y).add(0.01), r.z), away.div(60).add(1).min(4.5), float(150));
      const light = s.floods(p, vec3(0, 1, 0)).add(s.bursts(p, null).mul(0.8));
      // breakers beyond the arch: long uneven lines of white
      const q = p.z.sub(s.bend(p.x));
      const run = fract(q.div(26).add(s.time.div(BEAT * 4)).add(sin(p.x.mul(0.021)).mul(0.5)));
      const crest = smoothstep(0.2, 0, run).mul(smoothstep(0.93, 1, run).add(smoothstep(0, 0.03, run)).min(1)).mul(smoothstep(165, 112, q)).mul(smoothstep(0.4, 0.75, noise(vec2(p.x.div(74), q.div(120))).r));
      const torn = noise(p.xz.div(vec2(5, 2))).g;
      const foam = smoothstep(0.2, 1, crest.mul(1.2).sub(torn.mul(0.45))).mul(0.55);
      return vec4(mix(vec3(0.007, 0.026, 0.034).mul(light.mul(2).add(0.5)).add(sheen.mul(f)), vec3(0.8, 0.88, 0.92).mul(light.add(0.06)), foam), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.name = 'sea';
    return mesh;
  }

  // ------------------------------------------------------------------ what swims

  /** Little wooden boats painted white and blue, heaped with white flowers, one candle in each. */
  private offerings(count: number): [THREE.InstancedMesh, THREE.Mesh, THREE.InstancedBufferAttribute] {
    const random = rng(7);
    const mesh = new THREE.InstancedMesh(offering(), this.space.painted(), count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.name = 'offering boats';
    const at = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    at.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) {
      this.plan.push({ x: i < count * 0.6 ? -34 + random() * 120 : -120 + random() * 300, v: 0.24 + random() * 0.5, turn: random() * 6.28, lit: 0, push: 0, vx: 0 });
      this.boats.push(new THREE.Vector3());
    }
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('at', at);
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    const a = attribute('at', 'vec4');
    m.positionNode = a.xyz;
    m.scaleNode = vec2(a.w.mul(0.75).add(1.5).mul(this.space.grown(a.xyz)));
    m.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      const w = varying(a.w);
      const own = varying(hash(instanceIndex));
      const flick = sin(this.space.time.mul(7).add(own.mul(90))).mul(0.08).mul(this.space.calm.oneMinus()).add(0.95);
      return vec4(vec3(1, 0.55, 0.2).mul(exp(d.mul(d).mul(-55)).mul(2.6).add(exp(d.mul(-5.5)).mul(0.4))).mul(smoothstep(1, 0.6, d)).mul(w.mul(0.8).add(0.75)).mul(flick), 1);
    })();
    const glow = new THREE.Mesh(g, m);
    (glow as unknown as { count: number }).count = count;
    glow.frustumCulled = false;
    glow.renderOrder = 9;
    glow.name = 'offering lights';
    return [mesh, glow, at];
  }

  private fish(count: number): THREE.Mesh {
    const s = this.space;
    // a body of five rings, flat like a real one, and a forked tail
    const m0 = new Mass();
    const rings = [[-0.5, 0.012, 0.03], [-0.28, 0.035, 0.08], [0.05, 0.06, 0.15], [0.32, 0.05, 0.11], [0.5, 0.005, 0.015]] as const;
    for (let i = 0; i < rings.length - 1; i++) {
      const [x0, w0, h0] = rings[i]!, [x1, w1, h1] = rings[i + 1]!;
      for (const z of [1, -1]) for (const y of [1, -1]) m0.quad([x0, 0, z * w0], [x1, 0, z * w1], [x1, y * h1, 0], [x0, y * h0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [y, 0, 0, 0], [0, y * 0.5, z]);
    }
    for (const y of [1, -1]) m0.quad([-0.48, 0, 0], [-0.74, y * 0.19, 0], [-0.66, y * 0.05, 0], [-0.48, y * 0.03, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [y, 0, 0, 0], [0, 0, 1]);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const at = varyingProperty('vec3', 'vFishAt'), nn = varyingProperty('vec3', 'vFishN'), tone = varyingProperty('float', 'vFishTone');
    m.positionNode = Fn(() => {
      const i = instanceIndex;
      const school = floor(float(i).div(12));
      const r = (k: number): N => hash(i.add(k));
      const h = (k: number): N => hash(school.add(k));
      const way = select(h(5).greaterThan(0.45), float(1), float(-1));
      const speed = h(9).mul(1.1).add(0.9);
      const roam = fract(h(1).add(s.time.mul(speed).mul(way).div(210))).sub(0.5).mul(210).add(ARCH.x);
      const x = roam.add(r(40).sub(0.5).mul(11)).toVar();
      const v = clamp(h(2).mul(0.62).add(0.2).add(r(80).sub(0.5).mul(0.13)).add(sin(s.time.mul(0.35).add(h(3).mul(30))).mul(0.05)), 0.08, 0.93).toVar();
      const p = this.water(x, v).toVar();
      const tv = normalize(this.water(x, v.add(0.01)).sub(this.water(x, v.sub(0.01)))).toVar();
      const out = cross(vec3(1, 0, 0), tv);
      const size = r(120).mul(0.5).add(0.62);
      const g = positionGeometry.mul(size).toVar();
      const wag = sin(s.time.mul(6).add(r(160).mul(6.28)).add(g.x.mul(-5))).mul(smoothstep(0.35, -0.7, positionGeometry.x)).mul(0.09);
      // the upper side of a fish is the side of the sky
      const q = p.add(vec3(way.mul(g.x), 0, 0)).add(tv.mul(g.y)).add(out.mul(g.z.add(wag).sub(0.35))).toVar();
      at.assign(q);
      nn.assign(out);
      tone.assign(attribute('tag', 'vec4').x.mul(0.5).add(0.5));
      return mix(vec3(0, -50, 0), q, step(0.6, s.rise.mul(smoothstep(235, 70, abs(x.sub(ARCH.x))))));
    })();
    m.colorNode = Fn(() => {
      const light = s.bursts(at, nn, 0.6).add(s.throughWater(at, vec3(0, 1, 0)).mul(1.3)).add(vec3(0.05, 0.09, 0.1));
      return vec4(mix(vec3(0.16, 0.24, 0.27), vec3(0.85, 0.9, 0.85), tone).mul(light).mul(1.1), 1);
    })();
    const mesh = new THREE.Mesh(m0.geometry(), m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    mesh.name = 'fish';
    return mesh;
  }

  /** Drops that let go of the crest and sink slowly, lit by whatever bursts behind them. */
  private drops(count: number): THREE.Mesh {
    const s = this.space;
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    const i = instanceIndex;
    const life = fract(hash(i).add(s.time.mul(0.16)));
    const x = hash(i.add(9000)).sub(0.5).mul(190).add(ARCH.x);
    const p = Fn(() => {
      const from = this.water(x, float(0.995)).toVar();
      return from.add(vec3(sin(life.mul(9).add(hash(i.add(70)).mul(6))).mul(0.3), life.mul(life).mul(-13), hash(i.add(500)).sub(0.7).mul(3)));
    })();
    const seen = varying(vec2(life, s.rise));
    const at = varying(p);
    m.positionNode = p;
    m.scaleNode = vec2(hash(i.add(77)).mul(0.035).add(0.02));
    m.colorNode = Fn(() => {
      const a = smoothstep(1, 0.1, length(uv().sub(0.5)).mul(2)).mul(smoothstep(0, 0.1, seen.x)).mul(smoothstep(1, 0.75, seen.x)).mul(smoothstep(0.7, 1, seen.y));
      return vec4(vec3(0.4, 0.62, 0.62).mul(s.bursts(at, null).add(0.24)).mul(a), 1);
    })();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    (mesh as unknown as { count: number }).count = count;
    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    mesh.name = 'drops';
    return mesh;
  }

  /** From the town only the lights of the little boats can be seen, not the boats. */
  offeringsNear(on: boolean): void {
    this.boatMesh.visible = on;
  }

  /** A push of the hand: it drifts on and its candle burns brighter. */
  touch(i: number): void {
    const b = this.plan[i]!;
    b.lit = 1;
    b.push = b.push > 0 ? -1 : 1;
  }

  private readonly side = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly mat = new THREE.Matrix4();
  private readonly spin = new THREE.Quaternion();
  private static readonly UP = new THREE.Vector3(0, 1, 0);

  update(dt: number, time: number, k: number, edge: number, inside: boolean): void {
    const stands = k > 0.004;
    this.wall.visible = stands;
    this.swash.visible = !stands;
    this.close.visible = inside && k > 0.3;
    this.plan.forEach((b, i) => {
      b.vx = damp(b.vx, b.push * b.lit * 1.6, 1.5, dt);
      b.x += b.vx * dt;
      b.lit = damp(b.lit, 0, 0.16, dt);
      const x = b.x + Math.sin(time * 0.05 + i) * 2.5, v = b.v + Math.sin(time * 0.08 + i * 2.1) * 0.03;
      const at = waterAt(x, v, k, edge, this.boats[i]!);
      waterAt(x, v + 0.01, k, edge, this.ahead).sub(waterAt(x, v - 0.01, k, edge, this.up)).normalize();
      // outward from the water: the boats sail on its outer side, over your head
      this.up.crossVectors(this.ahead, this.side.set(1, 0, 0)).normalize();
      if (k < 0.3 && this.up.y < 0) this.up.negate();
      this.up.x += Math.sin(time * 0.9 + i) * 0.07;
      this.up.normalize();
      at.y += Math.sin(time * 0.95 + at.z * 0.21) * 0.1 * (1 - k);
      this.q.setFromUnitVectors(Sea.UP, this.up);
      this.spin.setFromAxisAngle(Sea.UP, b.turn + Math.sin(time * 0.11 + i) * 0.5);
      const size = 1.25 + 0.6 * k;
      this.boatMesh.setMatrixAt(i, this.mat.compose(at, this.q.multiply(this.spin), this.side.set(size, size, size)));
      this.glowAt.setXYZW(i, at.x + this.up.x * 0.4, at.y + this.up.y * 0.4, at.z + this.up.z * 0.4, b.lit * 1.6 + k * 0.7);
    });
    this.boatMesh.instanceMatrix.needsUpdate = true;
    this.glowAt.needsUpdate = true;
    this.glowMesh.visible = true;
  }

  dispose(): void {
    this.boatMesh.dispose();
  }
}

/** One boat with its flowers and candle, 0.8 m long; also stands on the sand. */
export function offering(): THREE.BufferGeometry {
  const m = new Mass();
  const blue: Paint = { color: 0x3f7fae, gloss: 0.3 }, wood: Paint = { color: 0x7a5a3c };
  const line = (k: number): readonly [number, number] => [0.4 * k, 0.16 * Math.sqrt(Math.max(0, 1 - k * k * 0.96))];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const [x0, w0] = line((i / n) * 2 - 1), [x1, w1] = line(((i + 1) / n) * 2 - 1);
    const rise = (x: number): number => 0.13 + 0.32 * x * x;
    for (const s of [1, -1]) {
      const tag = i % 2 ? [0.86, 0.88, 0.89, 0.3] : [0.84, 0.87, 0.88, 0.3];
      m.quad([x0 * 0.9, 0, s * w0 * 0.55], [x1 * 0.9, 0, s * w1 * 0.55], [x1, rise(x1), s * w1], [x0, rise(x0), s * w0], [[0, 0], [1, 0], [1, 1], [0, 1]], tag as [number, number, number, number], [0, 0.1, s]);
      m.bar(blue, [x0, rise(x0), s * w0], [x1, rise(x1), s * w1], 0.022);
    }
  }
  m.box(wood, -0.3, 0.05, -0.1, 0.3, 0.07, 0.1);
  bouquet(m, 0, 0.1, 0, 0.24, 0.1, 15, 3);
  m.add({ color: 0xf4ead2, glow: 4 }, new THREE.CylinderGeometry(0.018, 0.018, 0.14, 6), 0.02, 0.24, 0.02);
  m.add({ color: 0xffb35a, glow: 40 }, new THREE.SphereGeometry(0.014, 5, 4), 0.02, 0.335, 0.02, [0, 0, 0], [1, 2, 1]);
  return m.geometry();
}

/** A heap of white roses and daisies (the flowers people bring), with leaves between them. */
export function bouquet(m: Mass, x: number, y: number, z: number, long: number, wide: number, n: number, seed: number, size = 1): void {
  const random = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = random() * 6.28, r = Math.sqrt(random());
    const px = x + Math.cos(a) * r * long, pz = z + Math.sin(a) * r * wide, py = y + ((1 - r * r) * 0.07 + random() * 0.03) * size;
    flower(m, px, py, pz, (0.036 + random() * 0.022) * size, random, random() < 0.6 ? 2 : 1);
    if (i % 2) leaf(m, px, py - 0.012 * size, pz, random() * 6.28, 0.09 * size);
  }
}
const tone = new THREE.Color();
/** One open flower: rings of cupped petals around a heart, a rose with two rings, a daisy with one. */
export function flower(m: Mass, x: number, y: number, z: number, s: number, random: () => number, rings: number): void {
  const pick = random();
  tone.setHex(pick < 0.86 ? 0xf3f1ea : pick < 0.94 ? 0xeed98a : 0xe3aeb4);
  const { r, g, b } = tone;
  const tx = (random() - 0.5) * 0.7, tz = (random() - 0.5) * 0.7;
  for (let k = 0; k < rings; k++) {
    const petals = rings === 1 ? 7 : 6 - k * 2, out = s * (1 - k * 0.42), high = s * (0.25 + k * 0.55), wide = Math.PI / petals * (rings === 1 ? 0.8 : 1.15);
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * 6.2832 + k * 0.5 + x * 40;
      const at = (ang: number, d: number, h: number): [number, number, number] => {
        const u = Math.cos(ang) * d, v = Math.sin(ang) * d;
        return [x + u, y + h + u * tx + v * tz, z + v];
      };
      const d = 0.86 + ((i * 7) % 3) * 0.07;
      m.quad(at(a, 0, 0), at(a - wide, out * 0.72, high * 0.75), at(a, out, high), at(a + wide, out * 0.72, high * 0.75), [[0, 0], [1, 0], [1, 1], [0, 1]], [r * d, g * d, b * d, 0.05], [0, 1, 0]);
    }
  }
  if (rings === 1) m.add({ color: 0xd8a22a }, new THREE.SphereGeometry(s * 0.2, 6, 4), x, y + s * 0.12, z, [0, 0, 0], [1, 0.6, 1]);
}
export function leaf(m: Mass, x: number, y: number, z: number, a: number, L: number): void {
  const c = Math.cos(a), s = Math.sin(a), w = L * 0.22;
  m.quad([x, y, z], [x + c * L * 0.5 - s * w, y + L * 0.12, z + s * L * 0.5 + c * w], [x + c * L, y, z + s * L], [x + c * L * 0.5 + s * w, y + L * 0.12, z + s * L * 0.5 - c * w], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.06, 0.13, 0.045, 0.3], [0, 1, 0]);
}
