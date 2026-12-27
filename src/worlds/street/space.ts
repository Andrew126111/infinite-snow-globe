import * as THREE from 'three/webgpu';
import { noise } from '../../materials/noise';
import {
  type N, Discard, Fn, If, abs, cameraPosition, clamp, cos, cross, dot, exp, float, fog, length, lights, log2, max, min, mix, normalLocal, normalWorld,
  normalize, positionLocal, positionView, positionWorld, pow, reflect, round, select, sign, sin, smoothstep, step, texture, uniform, varyingProperty, vec2, vec3, vec4,
} from '../../core/tsl';

/** Layout of the street, metres. It runs along z; the camera travels towards -z. */
export const STREET = {
  road: 5,
  kerb: 0.14,
  /** x of the building fronts */
  front: 8.6,
  lampX: 5.75,
  lampHeight: 4.62,
  lampGap: 18,
  storey: 3.2,
  groundFloor: 4.1,
  /** extent of the built street */
  zNear: 92,
  zFar: -330,
  /** half length of the part that fits inside the globe */
  core: 30,
} as const;

/** The tower with the countdown, where the avenue splits. Width, depth and z of its middle, metres. */
export const TOWER = { z: -192, w: 8.8, d: 14 } as const;

/** Radius of the round plate the model stands on, metres. */
export const DISC = 39.2;

/** The facade light map covers the fronts of both sides: z along x, height along y. */
const MAP_Z = { from: STREET.zFar - 10, to: STREET.zNear + 10 };
const MAP_H = 28;

/**
 * Space and light shared by everything in a street.
 *
 * The street can fold up into the sky. The fold is a vertex deformation, but all lighting is done
 * with the ORIGINAL, unfolded positions and directions. So a lamp keeps lighting its own bit of
 * pavement even when both hang upside down above you, and nothing has to be recomputed on the CPU.
 */
export class StreetSpace {
  /** half the width that is open to the sky, for snow in the air */
  readonly open: number = STREET.front;
  /** fold curvature, 1/metres. 0 = flat street */
  readonly curl = uniform(0);
  /** z where the fold begins */
  readonly curlStart = uniform(0);
  /** how far the houses lean over the street in the folded part, radians */
  readonly lean = uniform(0);
  readonly presence = uniform(0);
  readonly time = uniform(0);
  readonly storm = uniform(0.12);
  readonly lampPower = uniform(1);
  /** one lamp can be knocked out: (row number, side, 0..1 how dark) */
  readonly deadLamp = uniform(new THREE.Vector3(999, 1, 0));
  /** car whose alarm is going off: position and brightness of its indicators */
  readonly alarm = uniform(new THREE.Vector4(0, 0, 999, 0));
  /** window somebody was called to: its seed, and how present they are */
  readonly guest = uniform(new THREE.Vector2(-1, 0));
  readonly fogColor = uniform(new THREE.Color(0.03, 0.041, 0.068));
  readonly fogDensity = uniform(0.0098);
  /** distance in front of the globe that has no fog, while we look in from outside */
  readonly fogStart = uniform(0);
  readonly lampColor = uniform(new THREE.Color(1, 0.55, 0.22));
  /** the tram: x, height of its lamp, z, and how bright. It lights the road ahead and the snow beside it. */
  readonly tram = uniform(new THREE.Vector4(2.35, 1.1, -400, 0));
  /** warm light from the desk lamp of the world outside, only while this is a model in a globe */
  readonly deskLight = uniform(1);
  /** light of the countdown board and the ball on the street, seen from the north */
  readonly beacon = uniform(new THREE.Vector3());
  /** light from the sky: fireworks */
  readonly flash = uniform(new THREE.Vector3());
  /** cool light of all the big screens round the square */
  readonly screens = uniform(new THREE.Vector3());
  /** paper lying on the ground, 0..1 */
  readonly litter = uniform(0);
  readonly moon = new THREE.DirectionalLight(new THREE.Color(0.5, 0.66, 1), 0.6);
  readonly lightsNode: N;
  /** glow of the lit windows of each side, with mips = blurrier */
  readonly facadeLight: THREE.DataTexture;
  private readonly facadeData: Float32Array;
  private readonly mapW = 1024;
  private readonly mapH = 64;

  /** unfolded position and normal, handed from vertex to fragment */
  readonly flat: N = varyingProperty('vec3', 'vFlat');

  /** @param sea the same street at the bottom of the sea: dead lamps, moonlight focused by waves */
  constructor(readonly sea = false) {
    if (sea) this.lampColor.value.setRGB(0.2, 1, 0.72);
    this.lightsNode = lights([this.moon]);
    // two sides stacked in one texture: left in the lower half, right in the upper
    this.facadeData = new Float32Array(this.mapW * this.mapH * 2 * 4);
    this.facadeLight = new THREE.DataTexture(this.facadeData, this.mapW, this.mapH * 2, THREE.RGBAFormat, THREE.FloatType);
    this.facadeLight.minFilter = THREE.LinearMipmapLinearFilter;
    this.facadeLight.magFilter = THREE.LinearFilter;
    this.facadeLight.generateMipmaps = true;
    this.facadeLight.anisotropy = 4;
  }

  /** Records a lit window (or shop front) so wet ground, cars and other windows can reflect it. */
  addGlow(side: number, z0: number, z1: number, y0: number, y1: number, r: number, g: number, b: number): void {
    if (this.sea) return; // nobody is home
    const toX = (z: number): number => ((z - MAP_Z.from) / (MAP_Z.to - MAP_Z.from)) * this.mapW;
    const toY = (y: number): number => (y / MAP_H) * this.mapH;
    const x0 = toX(Math.min(z0, z1));
    const x1 = toX(Math.max(z0, z1));
    const ya = toY(y0);
    const yb = toY(y1);
    for (let j = Math.floor(ya); j <= Math.min(this.mapH - 1, Math.floor(yb)); j++)
      for (let i = Math.max(0, Math.floor(x0)); i <= Math.min(this.mapW - 1, Math.floor(x1)); i++) {
        const cover = Math.max(0, Math.min(i + 1, x1) - Math.max(i, x0)) * Math.max(0, Math.min(j + 1, yb) - Math.max(j, ya));
        const k = ((j + (side > 0 ? this.mapH : 0)) * this.mapW + i) * 4;
        this.facadeData[k]! += r * cover;
        this.facadeData[k + 1]! += g * cover;
        this.facadeData[k + 2]! += b * cover;
      }
  }
  finishGlow(): void {
    for (let i = 3; i < this.facadeData.length; i += 4) this.facadeData[i] = 1;
    this.facadeLight.needsUpdate = true;
  }

  // ------------------------------------------------------------------ fold

  /** fold angle at a street position */
  protected turn(z: N): N {
    return min(max(this.curlStart.sub(z), 0).mul(this.curl), 4.1);
  }
  protected tilt(p: N): N {
    const d = max(this.curlStart.sub(p.z), 0);
    // the house and whatever hangs on it above the lamps: fire escapes, the people on them, signs
    const ax = abs(p.x);
    const part = max(step(STREET.front - 0.4, ax), step(STREET.front - 2.6, ax).mul(step(6.9, p.y)));
    return this.lean.mul(smoothstep(0, 70, d)).mul(sign(p.x)).mul(part);
  }

  /** Moves a point from the flat street to the folded one. */
  bendPoint(p: N): N {
    const phi = this.tilt(p).toVar();
    const px = sign(p.x).mul(STREET.front);
    const dx = p.x.sub(px);
    const x = px.add(dx.mul(cos(phi))).sub(p.y.mul(sin(phi)));
    const y = dx.mul(sin(phi)).add(p.y.mul(cos(phi)));
    const k = max(this.curl, 1e-5);
    const a = this.turn(p.z).toVar();
    const along = a.div(k);
    const rest = max(this.curlStart.sub(p.z), 0).sub(along); // beyond the end of the curl: straight on
    const s = sin(a);
    const c = cos(a);
    const flat = p.z.greaterThan(this.curlStart);
    const y2 = y.mul(c).add(c.oneMinus().div(k)).add(rest.mul(s));
    const z2 = this.curlStart.sub(s.div(k)).add(y.mul(s)).sub(rest.mul(c));
    return vec3(x, select(flat, y, y2), select(flat, p.z, z2));
  }
  /** Turns a direction from the flat street to the folded one. */
  bendDir(d: N, p: N): N {
    const phi = this.tilt(p);
    const x = d.x.mul(cos(phi)).sub(d.y.mul(sin(phi)));
    const y = d.x.mul(sin(phi)).add(d.y.mul(cos(phi)));
    const a = this.turn(p.z);
    return vec3(x, y.mul(cos(a)).sub(d.z.mul(sin(a))), y.mul(sin(a)).add(d.z.mul(cos(a))));
  }
  /** The other way round. */
  unbendDir(d: N, p: N): N {
    const a = this.turn(p.z);
    const y = d.y.mul(cos(a)).add(d.z.mul(sin(a)));
    const z = d.z.mul(cos(a)).sub(d.y.mul(sin(a)));
    const phi = this.tilt(p);
    return vec3(d.x.mul(cos(phi)).add(y.mul(sin(phi))), y.mul(cos(phi)).sub(d.x.mul(sin(phi))), z);
  }
  /** Same maths on the CPU, for picking and sound positions. */
  bendCpu(p: THREE.Vector3): THREE.Vector3 {
    const k = Math.max(this.curl.value, 1e-5);
    const d = Math.max(this.curlStart.value - p.z, 0);
    if (d === 0) return p;
    const a = Math.min(d * k, 4.1);
    const rest = d - a / k;
    const y = p.y * Math.cos(a) + (1 - Math.cos(a)) / k + rest * Math.sin(a);
    p.z = this.curlStart.value - Math.sin(a) / k + p.y * Math.sin(a) - rest * Math.cos(a);
    p.y = y;
    return p;
  }

  /** How far the ground reaches: a plate in the globe, endless once you are inside. */
  protected edge(): N {
    return float(DISC).div(this.presence.oneMinus().max(0.0005));
  }
  /** 0 = still under the snow, 1 = fully risen, for something this far from the globe's middle */
  grown(distance: N): N {
    return smoothstep(this.edge().sub(9), this.edge().sub(26), distance);
  }
  /**
   * The part of the street that does not fit in the globe waits under the snow. As the glass breaks
   * it rises house by house, outwards, just behind the growing edge of the ground.
   */
  protected rise(p: N, home: N): N {
    return vec3(p.x, max(p.y.sub(this.grown(home).oneMinus().mul(55)), min(p.y, -0.4)), p.z);
  }

  /** Vertex stage for every street material. `move` can displace the point first (cloth, trams). */
  vertex(move?: (p: N) => N, relief = false, far = false, home?: N): N {
    return Fn(() => {
      const start = positionLocal.toVar();
      const p = (move ? move(start) : start).toVar();
      this.flat.assign(p);
      const n = normalLocal.toVar();
      if (move && relief) {
        // the surface was pushed up and down: measure the slope from two neighbours
        const e = 0.09;
        const dx = move(start.add(vec3(e, 0, 0))).sub(p);
        const dz = move(start.add(vec3(0, 0, e))).sub(p);
        n.assign(normalize(cross(dz, dx)));
      }
      normalLocal.assign(this.bendDir(n, p));
      return this.bendPoint(far ? this.rise(p, home ?? length(p.xz)) : p);
    })();
  }

  // ------------------------------------------------------------------ light

  /** Direction to the viewer in unfolded space. */
  view(): N {
    return normalize(this.unbendDir(cameraPosition.sub(positionWorld), this.flat));
  }
  /** Shading normal (with bumps) in unfolded space. */
  normal(): N {
    return normalize(this.unbendDir(normalWorld, this.flat));
  }

  /** Light of the lit windows on one side, looked up on the facade map. `blur` is in metres. */
  glow(side: N, y: N, z: N, blur: N): N {
    const u = z.sub(MAP_Z.from).div(MAP_Z.to - MAP_Z.from);
    const v = clamp(y.div(MAP_H), 0.01, 0.97).mul(0.5).add(select(side.greaterThan(0), float(0.5), float(0)));
    const level = log2(max(blur.mul(this.mapW / (MAP_Z.to - MAP_Z.from)), 1));
    const inside = smoothstep(MAP_H, MAP_H - 6, y).mul(smoothstep(-0.5, 0.2, y));
    return texture(this.facadeLight, vec2(u, v)).level(min(level, 5)).rgb.mul(inside);
  }

  /** What a mirror-like surface in the street sees along a direction: lit windows, or the dim sky. */
  mirror(p: N, r: N, rough: N): N {
    const side = sign(r.x);
    const t = side.mul(STREET.front).sub(p.x).div(select(abs(r.x).lessThan(0.001), float(0.001), r.x)).max(0.01).toVar();
    const y = p.y.add(r.y.mul(t));
    const z = p.z.add(r.z.mul(t));
    const blur = t.mul(rough).mul(1.1).add(0.12);
    const far = exp(t.mul(-0.012));
    const sky = this.fogColor.mul(smoothstep(8, 40, y).mul(0.8).add(0.35));
    return sky.add(this.glow(side, y, z, blur).mul(far).mul(0.62));
  }

  /**
   * Street lamps, window glow and reflections on a surface. The lamps stand in a regular pattern, so
   * the nearest six are found with arithmetic. The street can be any length for the same cost.
   */
  lamps(albedo: N, rough: N, reflectivity: N = float(0.04)): N {
    return Fn(() => this.lampSum(albedo, rough, reflectivity))();
  }
  protected lampSum(colour: N, roughness: N, mirroring: N): N {
    // Lights that are off are skipped, not multiplied by zero. What the branches share is worked out before them.
    const albedo = vec3(colour).toVar();
    const rough = float(roughness).toVar();
    const reflectivity = float(mirroring).toVar();
    const p = this.flat;
    const n = this.normal().toVar();
    const v = this.view().toVar();
    const total = vec3(0).toVar();
    const gap = STREET.lampGap;
    const a = rough.mul(rough).max(0.002).toVar();
    const a2 = a.mul(a);
    const rows = (): void => {
      for (const side of [-1, 1]) {
        const shift = side < 0 ? 0 : gap / 2;
        const nearest = round(p.z.sub(shift).div(gap)).toVar();
        for (const k of [-1, 0, 1]) {
          const row = nearest.add(k).toVar();
          const lamp = vec3(side * STREET.lampX, STREET.lampHeight, row.mul(gap).add(shift));
          const to = lamp.sub(p).toVar();
          const d2 = dot(to, to).toVar();
          const l = to.div(d2.sqrt()).toVar();
          const nl = clamp(dot(n, l), 0, 1).toVar();
          const h = normalize(l.add(v));
          const nh = clamp(dot(n, h), 0, 1);
          const denom = nh.mul(nh).mul(a2.sub(1)).add(1);
          const spec = a2.div(denom.mul(denom).mul(3.1416)).mul(0.25).div(max(nl.max(dot(n, v)).mul(0.9), 0.08)).min(60);
          const fresnel = reflectivity.add(reflectivity.oneMinus().mul(pow(clamp(float(1).sub(dot(h, v)), 0, 1), 5)));
          const dead = this.deadLamp;
          const alive = this.lampOn(step(abs(row.sub(dead.x)), 0.5).mul(dead.y.mul(side).greaterThan(0)));
          // the metal cap of the lamp shades everything above it
          const cap = smoothstep(0.75, 0.05, l.y.negate());
          const power = float(30).div(d2.add(0.8)).mul(cap).mul(alive);
          total.addAssign(albedo.mul(0.318).add(spec.mul(fresnel)).mul(nl).mul(power));
        }
      }
    };
    if (this.sea) If(this.deadLamp.z.greaterThan(0), rows); // down there only the lamp you touched
    else rows();
    total.mulAssign(this.lampColor.mul(this.lampPower));
    If(this.tram.w.greaterThan(0), () => {
      total.addAssign(albedo.mul(this.tramLight(p, n)));
    });
    If(this.alarm.w.greaterThan(0), () => {
      const toCar = this.alarm.xyz.sub(p).toVar();
      const carGap = dot(toCar, toCar).toVar();
      total.addAssign(albedo.mul(vec3(1, 0.36, 0.04)).mul(this.alarm.w).mul(clamp(dot(n, toCar.div(carGap.sqrt())).mul(0.6).add(0.4), 0, 1)).mul(float(5).div(carGap.add(1.6))));
    });
    // soft spill from windows across the street and next door: very blurry lookups of the same map
    const facing = clamp(n.x.mul(0.5).add(0.5), 0, 1);
    const spill = mix(this.glow(float(-1), p.y.mul(0.5).add(2), p.z, float(9)), this.glow(float(1), p.y.mul(0.5).add(2), p.z, float(9)), facing);
    total.addAssign(albedo.mul(spill).mul(0.2));
    // sharp-ish reflections on wet and glossy things
    const f = reflectivity.add(reflectivity.oneMinus().mul(pow(clamp(float(1).sub(dot(n, v)), 0, 1), 5))).mul(rough.oneMinus().mul(rough.oneMinus())).toVar();
    const bounce = reflect(v.negate(), n).toVar();
    total.addAssign(this.mirror(p, bounce, rough).mul(f));
    if (!this.sea) {
      If(max(this.flash.x, max(this.flash.y, this.flash.z)).greaterThan(0), () => {
        total.addAssign(albedo.mul(this.flash).mul(n.y.mul(0.35).add(0.65)));
        total.addAssign(this.flash.mul(f).mul(smoothstep(0.05, 0.5, bounce.y)));
      });
      // the screens hang everywhere round the square, so their light has no direction, only a place
      const square = smoothstep(-74, -122, p.z).mul(smoothstep(-232, -204, p.z)).mul(exp(p.y.max(0).mul(-0.022)));
      total.addAssign(albedo.mul(this.screens).mul(square).mul(n.y.mul(0.2).add(n.z.mul(0.25)).add(0.7)));
      const to = vec3(0, 21, TOWER.z + 8).sub(p).toVar();
      const gap2 = dot(to, to).toVar();
      const front = smoothstep(0, 4, to.z.negate());
      total.addAssign(albedo.mul(this.beacon).mul(clamp(dot(n, to.div(gap2.sqrt())).mul(0.7).add(0.3), 0, 1)).mul(float(900).div(gap2.add(500))).mul(front));
      // the board mirrored in the wet road: a long warm streak, wider the rougher the ground is
      const run = to.z.div(bounce.z.min(-0.04)).toVar();
      const hit = p.add(bounce.mul(run)).toVar();
      const soft = rough.mul(run).mul(0.35).add(0.6).toVar();
      const seen = smoothstep(soft.add(4.3), max(float(4.3).sub(soft), 0), abs(hit.x)).mul(smoothstep(soft.mul(2.2).add(2.6), 0, abs(hit.y.sub(19.6))));
      total.addAssign(this.beacon.mul(seen).mul(float(4.3).div(soft.add(4.3))).mul(9).mul(f).mul(front).mul(step(bounce.z, -0.04)));
    }
    // the lamp of the room outside shines into the globe
    const desk = normalize(vec3(-0.45, 0.75, 0.4));
    total.addAssign(albedo.mul(vec3(1, 0.66, 0.38)).mul(clamp(dot(n, desk), 0, 1).mul(0.8).add(0.1)).mul(this.deskLight));
    return total;
  }

  /** Headlight beam ahead of the tram and window light spilling out of its sides. */
  protected tramLight(p: N, n: N | null): N {
    const to = this.tram.xyz.sub(p).toVar();
    const ahead = to.z.negate().toVar(); // the tram drives towards +z
    const wide = abs(to.x).div(ahead.max(0.1));
    const beam = smoothstep(0.55, 0.05, wide).mul(smoothstep(0.2, 1.6, ahead)).mul(float(5).div(ahead.mul(ahead).mul(0.12).add(1.2)));
    const along = smoothstep(7.4, 6.2, abs(to.z.add(-7)));
    const out = abs(to.x).sub(1.2);
    const spill = along.mul(step(0, out)).mul(float(0.85).div(out.mul(out).mul(0.55).add(0.7))).mul(smoothstep(4.5, 1.5, p.y));
    const facing = n ? clamp(dot(n, normalize(to.add(vec3(0, 0.6, 0)))).mul(0.7).add(0.3), 0, 1) : float(0.5);
    return vec3(1, 0.8, 0.55).mul(beam.add(spill)).mul(facing).mul(this.tram.w);
  }

  /** Brightness of a lamp, given whether it is the one that was touched: that one goes out, or under water, wakes up. */
  lampOn(touched: N): N {
    return this.sea ? this.deadLamp.z.mul(touched) : float(1).sub(this.deadLamp.z.mul(touched));
  }

  /** Moving net of light that waves throw on the sea floor. */
  caustics(): N {
    const p = this.flat;
    const st = p.xz.sub(vec2(0.33, -0.36).mul(p.y)); // follows the slant of the moonlight
    const t = this.time;
    const ridge = (n: N): N => abs(n.mul(2).sub(1)).oneMinus();
    const warp = noise(st.mul(0.05).add(t.mul(0.006))).rg.sub(0.5).mul(0.22);
    const a = ridge(noise(st.mul(0.062).add(warp).add(vec2(t.mul(0.011), t.mul(0.007)))).r);
    const b = ridge(noise(st.mul(0.055).sub(warp).sub(vec2(t.mul(0.008), t.mul(-0.012))).add(0.4)).r);
    return pow(min(a, b), 7).mul(3.4).add(pow(a, 14).mul(0.7));
  }

  /** Lamp light on something without a surface direction: snowflakes, steam. */
  air(p: N): N {
    return Fn(() => this.airSum(p))();
  }
  protected airSum(p: N): N {
    const gap = STREET.lampGap;
    const total = vec3(0).toVar();
    for (const side of [-1, 1]) {
      const shift = side < 0 ? 0 : gap / 2;
      const row = round(p.z.sub(shift).div(gap));
      const to = vec3(side * STREET.lampX, STREET.lampHeight, row.mul(gap).add(shift)).sub(p);
      const d2 = dot(to, to);
      const alive = this.lampOn(step(abs(row.sub(this.deadLamp.x)), 0.5).mul(this.deadLamp.y.mul(side).greaterThan(0)));
      total.addAssign(this.lampColor.mul(float(3.2).div(d2.add(0.5))).mul(alive).mul(smoothstep(-0.9, 0.3, to.y.div(d2.sqrt()))));
    }
    return total.mul(this.lampPower).add(this.tramLight(p, null).mul(0.5));
  }

  // ------------------------------------------------------------------ snow on things

  /** 0..1 how much snow lies here, from which way the surface faces. */
  snowCover(amount: N = float(1)): N {
    const n = this.normal();
    const p = this.flat;
    const patch = noise(p.xz.mul(0.31)).r.add(noise(p.zy.mul(0.83)).g).sub(1).mul(0.5);
    return smoothstep(0.42, 0.72, n.y.add(patch)).mul(amount).clamp(0, 1);
  }

  /** Nothing exists beyond the edge of the ground. Call this inside a colour function. */
  cutOff(): void {
    Discard(length(this.flat.xz).greaterThan(this.edge()));
  }

  /** Finishes a street material: fold, moonlight, lamps. */
  finish(m: THREE.MeshStandardNodeMaterial, o: { albedo: N; rough: N; extra?: N; reflectivity?: N; far?: boolean; home?: N | undefined; move?: (p: N) => N; relief?: boolean; ao?: N }): THREE.MeshStandardNodeMaterial {
    m.positionNode = this.vertex(o.move, o.relief, (o.far ?? false) && !o.relief, o.home);
    m.lightsNode = this.lightsNode;
    const ao = o.ao ?? float(1);
    if (this.sea) o = { ...o, albedo: o.albedo.mul(mix(float(1), this.caustics().add(0.35), smoothstep(-0.1, 0.5, normalWorld.y).mul(0.85).add(0.15))) };
    m.colorNode = o.far
      ? Fn(() => {
          this.cutOff();
          return vec4(o.albedo.mul(ao), 1);
        })()
      : vec4(o.albedo.mul(ao), 1);
    m.roughnessNode = o.rough;
    const lit = this.lamps(o.albedo, o.rough, o.reflectivity ?? float(0.04)).mul(ao);
    m.emissiveNode = o.extra ? lit.add(o.extra) : lit;
    return m;
  }

  fogNode(): N {
    const d = max(length(positionView).sub(this.fogStart), 0);
    const density = this.fogDensity.mul(this.storm.mul(this.storm).mul(2.2).add(0.96)).mul(this.presence);
    const amount = float(1).sub(exp(d.mul(density).negate()));
    // fog near the ground glows a little with the lamps
    const warm = this.lampColor.mul(0.05).mul(exp(positionWorld.y.max(0).mul(-0.09)));
    return fog(this.sea ? this.fogColor : this.fogColor.add(warm.mul(this.lampPower)), amount);
  }

  dispose(): void {
    this.facadeLight.dispose();
  }
}
