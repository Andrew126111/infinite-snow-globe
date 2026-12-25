import * as TSL from 'three/tsl';
import * as THREE from 'three/webgpu';
import {
  type N, Fn, abs, attribute, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, exp, faceDirection, float, floor, fract, hash, int, length, max, mix, mod, normalLocal, normalView,
  min, normalize, positionLocal, positionView, pow, sign, sin, smoothstep, step, uv, uniform, uniformArray, varyingProperty, vec2, vec3, vec4, atan, cos,
} from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { ANCHOR, PAINT, PART, PHONE_AT, SPARK_AT, WEAR, type Outfit } from './body';
import { LOOK_COLUMNS } from './cast';
import { BONE, BONES, REST } from './pose';

const { textureLoad, ivec2 } = TSL as unknown as Record<string, N>;

/** columns of the live table: two per bone, then place and state */
export const LIVE_COLUMNS = BONES * 2 + 2;
const PLACE = BONES * 2;
const STATE = PLACE + 1;

/** Lets a world bend and light the crowd its own way. All functions are called while a shader is being built. */
export interface CrowdLighting {
  /**
   * Light the world works out itself (street lamps as formulas), added to what Three's lights give.
   * Albedo and roughness are shader nodes; return a colour.
   */
  light?: (surface: { albedo: N; roughness: N }) => N;
  /** limits which of the scene's lights are used, like `material.lightsNode` */
  lightsNode?: N;
  /** Bends the world, e.g. a street that folds up. Runs after everything else, on world positions. */
  bend?: CrowdBend;
}

export interface CrowdBend {
  /** flat position to bent position: `(p) => space.bendPoint(p)` */
  position: (p: N) => N;
  /** flat normal to bent normal: `(n, p) => space.bendDir(n, p)` */
  normal?: (n: N, p: N) => N;
  /** a varying that receives the flat position, so light can be worked out there: `space.flat` */
  flat?: N;
  /** the same bend on the CPU, so taps land right: `(p) => space.bendCpu(p)`. May change the point it gets. */
  point?: (p: THREE.Vector3) => THREE.Vector3;
}

export interface Tables {
  live: THREE.DataTexture;
  looks: THREE.DataTexture;
}

const table = (data: Float32Array, columns: number, rows: number): THREE.DataTexture => {
  const t = new THREE.DataTexture(data, columns, rows, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
};
export const makeTables = (live: Float32Array, looks: Float32Array, rows: number): Tables => ({ live: table(live, LIVE_COLUMNS, rows), looks: table(looks, LOOK_COLUMNS, rows) });

/** Turns v by the unit quaternion q. */
const turn = (q: N, v: N): N => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

/** Shared by all crowd shaders: reads one person's row. */
function reader(tables: Tables) {
  const who = attribute('who', 'float');
  const rest = uniformArray(REST.map((r) => new THREE.Vector3(...r)), 'vec3');
  const live = (column: N): N => textureLoad(tables.live, ivec2(int(column), int(who)));
  const looks = (column: N): N => textureLoad(tables.looks, ivec2(int(column), int(who)));
  const place = live(float(PLACE)).toVar();
  const state = live(float(STATE)).toVar();
  return {
    who, live, looks, place, state,
    /** moves a rest-pose point with a bone */
    bone(index: N, p: N): N {
      const q = live(index.mul(2));
      const at = live(index.mul(2).add(1));
      return turn(q, p.sub(rest.element(int(index)))).add(at.xyz);
    },
    spin: (index: N, n: N): N => turn(live(index.mul(2)), n),
    /** body space to world */
    toWorld(p: N): N {
      const c = cos(place.w);
      const s = sin(place.w);
      const v = p.mul(state.x);
      return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))).add(place.xyz);
    },
    toWorldDir(n: N): N {
      const c = cos(place.w);
      const s = sin(place.w);
      return vec3(n.x.mul(c).add(n.z.mul(s)), n.y, n.z.mul(c).sub(n.x.mul(s)));
    },
  };
}

export const SPARK_COLOR = [1, 0.62, 0.27] as const;
const PHONE_COLOR = [0.62, 0.78, 1] as const;

/** Clothes, skin and hair of everybody, in one material. */
export function bodyMaterial(tables: Tables, outfit: Outfit, snow: N, lighting: CrowdLighting): THREE.MeshStandardNodeMaterial {
  const winter = outfit === 'winter';
  const m = new THREE.MeshStandardNodeMaterial();
  // handed from vertex to fragment
  const vRest = varyingProperty('vec3', 'vCrowdRest');
  const vPaint = varyingProperty('vec3', 'vCrowdPaint');
  /** part number, darkness in folds, quilted, a random number per person */
  const vPart = varyingProperty('vec4', 'vCrowdPart');
  const vOwn = varyingProperty('vec3', 'vCrowdOwn');
  /** how much a surface faces up, before the world bends */
  const vUp = varyingProperty('float', 'vCrowdUp');

  m.positionNode = Fn(() => {
    const rig = attribute('rig', 'vec4');
    const info = attribute('info', 'vec4');
    const fit = attribute('fit', 'vec2');
    const row = reader(tables);
    const part = info.x;
    const paint = row.looks(info.y).toVar();
    const coat = row.looks(float(PAINT.coat));
    const legs = row.looks(float(PAINT.trousers));
    const wear = row.looks(float(PAINT.head)).w.toVar();
    const female = row.looks(float(PAINT.skin)).w.toVar();
    const quilt = row.looks(float(PAINT.scarf)).w;
    const sleeve = row.looks(float(PAINT.hair)).w;
    const bulk = row.looks(float(PAINT.shoe)).w;
    const packed = row.looks(float(PAINT.glove)).w;

    const p = positionLocal.toVar();
    const n = normalLocal.toVar();
    // 1. cut: shorten coat, sleeves or trousers by squeezing everything below their anchor
    const is = (k: number): N => step(abs(fit.x.sub(k)), 0.5);
    const anchor = is(1).mul(ANCHOR[1]).add(is(2).mul(ANCHOR[2])).add(is(3).mul(ANCHOR[3]));
    const long = is(1).mul(coat.w).add(is(2).mul(sleeve)).add(is(3).mul(legs.w)).add(is(0));
    const below = max(anchor.sub(p.y), 0);
    p.y.addAssign(below.mul(long.oneMinus()));
    // 2. build: shoulders, waist and hips differ, some people are rounder, and long skirts flare
    const trunk = step(part, 0.5);
    const cloth = step(part, 2.5);
    const waist = smoothstep(0.16, 0.0, abs(p.y.sub(1.09)));
    const chest = smoothstep(1.2, 1.4, p.y);
    p.x.mulAssign(float(1).sub(female.mul(trunk).mul(chest.mul(0.09).add(waist.mul(0.1)))));
    p.addAssign(vec3(n.x, 0, n.z).mul(bulk.mul(0.045).mul(trunk.mul(smoothstep(1.46, 1.2, p.y).mul(0.75).add(0.25))).add(cloth.mul(bulk).mul(0.012)).add(quilt.mul(0.012).mul(step(part, 1.5)))));
    if (!winter) p.addAssign(vec3(n.x, 0, n.z).mul(trunk).mul(below.mul(long)).mul(max(coat.w.sub(0.5), 0)).mul(0.13));
    // squeezing keeps the wide hem of a long coat, so short ones are drawn in again
    const draw = float(1).sub(is(1).mul(smoothstep(0, 0.12, below)).mul(long.oneMinus().clamp(0, 1)).mul(winter ? 0.13 : 0.2));
    p.x.mulAssign(draw);
    p.z.mulAssign(draw);
    // legs and arms get thinner where clothes cover them, so they do not poke through when they bend
    const kind = (k: number): N => step(abs(part.sub(k)), 0.5);
    const hemAt = float(ANCHOR[1]).sub(coat.w.mul(ANCHOR[1] - 0.452));
    const under = kind(PART.trousers).mul(smoothstep(-0.02, 0.05, p.y.sub(hemAt)));
    const cuffAt = float(ANCHOR[2]).sub(sleeve.mul(ANCHOR[2] - 0.862));
    const kneeAt = min(float(ANCHOR[3]).sub(legs.w.mul(ANCHOR[3] - 0.074)), hemAt.max(0.2));
    const bare = kind(PART.skin).mul(step(p.y, 1.3)).mul(smoothstep(-0.02, 0.04, p.y.sub(mix(kneeAt, cuffAt, step(0.78, p.y)))));
    // hair is pressed flat by a hat
    const pressed = kind(PART.hair).add(kind(PART.hairLong)).mul(mod(floor(wear.div(WEAR.hat)), 2)).mul(smoothstep(1.64, 1.68, p.y));
    p.subAssign(n.mul(pressed.mul(0.016)));
    p.subAssign(vec3(n.x, 0, n.z).mul(under.mul(0.036).add(bare.mul(0.027))));
    vRest.assign(p);
    // 3. pose: every vertex follows one or two bones
    const toB = smoothstep(rig.z.add(rig.w), rig.z.sub(rig.w), p.y).mul(fit.y).toVar();
    const moved = mix(row.bone(rig.x, p), row.bone(rig.y, p), toB).toVar();
    const facing = normalize(mix(row.spin(rig.x, n), row.spin(rig.y, n), toB)).toVar();
    // 4. what this person does not wear shrinks to a point inside the body
    const worn = max(mod(floor(wear.div(max(info.z, 1))), 2), step(info.z, 0.5));
    moved.assign(mix(row.live(float(BONE.chest * 2 + 1)).xyz, moved, worn));

    // light of the phone or sparkler in this person's own hand
    const spark = row.state.y;
    const phone = row.state.z;
    const lamp = row.bone(float(BONE.foreArmR), mix(vec3(...PHONE_AT), vec3(...SPARK_AT), step(0.0001, spark)));
    const to = lamp.sub(moved).toVar();
    const gap2 = dot(to, to).toVar();
    const wrap = clamp(dot(facing, to.div(gap2.sqrt().max(0.01))).mul(0.8).add(0.2), 0, 1);
    vOwn.assign(vec3(...SPARK_COLOR).mul(spark.mul(0.95).div(gap2.add(0.05))).add(vec3(...PHONE_COLOR).mul(phone.mul(0.022).div(gap2.add(0.02)))).mul(wrap));

    const world = row.toWorld(moved).toVar();
    const worldN = row.toWorldDir(facing).toVar();
    vPaint.assign(paint.xyz);
    // people who stand packed together shade each other from the waist down
    const crowdShade = float(1).sub(packed.mul(0.6).mul(smoothstep(1.35, 0.35, moved.y)));
    vPart.assign(vec4(part, info.w.mul(crowdShade), quilt, row.state.w));
    vUp.assign(worldN.y);
    lighting.bend?.flat?.assign(world);
    normalLocal.assign(lighting.bend?.normal?.(worldN, world) ?? worldN);
    return lighting.bend?.position(world) ?? world;
  })();

  const at = (k: number): N => step(abs(vPart.x.sub(k)), 0.5);
  const seed = vPart.w;
  // ------------------------------------------------------------------ cloth relief
  // Height of the surface in metres, read from the shared noise texture: folds, knit and quilting.
  const q = vRest;
  const round = vec2(atan(q.x, q.z).mul(0.11), q.y);
  const folds = noise(round.mul(vec2(2.1, 0.7)).add(seed)).r.sub(0.5).mul(0.034).add(noise(vec2(q.x.add(q.z.mul(0.6)).mul(0.9), q.y.mul(1.5)).add(seed.mul(3))).r.sub(0.5).mul(0.014));
  const quiltY = fract(q.y.mul(13.5));
  const tubes = pow(abs(sin(quiltY.mul(Math.PI))).max(0.001), 0.5).mul(0.011);
  const knit = abs(sin(atan(q.x, q.z).mul(26))).mul(0.0016);
  const fabric = at(PART.coat).add(at(PART.sleeve)).add(at(PART.trousers)).clamp(0, 1);
  const puffy = at(PART.coat).add(at(PART.sleeve)).mul(vPart.z);
  const woolly = at(PART.hat).add(at(PART.scarf)).add(at(PART.pom)).clamp(0, 1);
  const hairy = at(PART.hair).add(at(PART.hairLong)).clamp(0, 1);
  const strands = noise(vec2(atan(q.x, q.z.add(0.01)).mul(1.9), q.y.mul(0.7)).add(seed)).g;
  const height = folds.mul(fabric).mul(puffy.mul(0.6).oneMinus()).add(tubes.mul(puffy)).add(knit.mul(woolly)).add(folds.mul(0.5).mul(at(PART.scarf).add(at(PART.hood)))).add(strands.mul(0.003).mul(hairy));
  m.normalNode = bump(height);

  // ------------------------------------------------------------------ colour
  const albedo = Fn(() => {
    const c = vPaint.toVar();
    const weave = noise(vec2(q.x.add(q.z), q.y).mul(2.3).add(seed.mul(7))).g.sub(0.5);
    c.mulAssign(float(1).add(weave.mul(0.55).mul(fabric)).add(weave.mul(0.35).mul(woolly)));
    // the line where a coat is buttoned or zipped, and the seams of quilting
    const front = at(PART.coat).mul(step(0, q.z)).mul(smoothstep(0.008, 0.002, abs(q.x))).mul(winter ? 1 : step(seed, 0.3));
    c.mulAssign(float(1).sub(front.mul(0.55)));
    c.mulAssign(float(1).sub(puffy.mul(smoothstep(0.13, 0.0, quiltY.min(quiltY.oneMinus()))).mul(0.45)));
    // some scarves are striped
    c.assign(mix(c, c.mul(0.35), at(PART.scarf).mul(step(0.62, seed)).mul(step(0.5, fract(q.y.mul(17).add(q.x.mul(3)))))));
    // hair: darker at the roots, strands
    c.mulAssign(float(1).add(strands.sub(0.5).mul(1.1).mul(hairy)));
    // a face as seen from six metres: brows, eyes, lips, warmer cheeks
    const face = at(PART.skin).mul(step(0.02, q.z)).mul(step(1.5, q.y));
    const blob = (x: number, y: number, w: number, h: number): N => {
      const d = vec2(abs(q.x).sub(x).div(w), q.y.sub(y).div(h));
      return exp(dot(d, d).negate());
    };
    c.mulAssign(float(1).sub(face.mul(blob(0.031, 1.643, 0.013, 0.006).mul(0.75).add(blob(0.032, 1.664, 0.017, 0.0045).mul(0.55)).add(blob(0, 1.61, 0.01, 0.005).mul(0.3)).clamp(0, 0.85))));
    c.assign(mix(c, c.mul(vec3(0.85, 0.5, 0.48)), face.mul(blob(0, 1.585, 0.019, 0.006)).mul(0.75)));
    c.assign(mix(c, c.mul(vec3(1.12, 0.84, 0.8)), face.mul(blob(0.04, 1.61, 0.02, 0.018).add(blob(0, 1.622, 0.012, 0.012))).mul(winter ? 0.55 : 0.25)));
    // the phone: black glass
    c.assign(mix(c, vec3(0.012), at(PART.phone)));
    // snow that stays on hats and shoulders
    const lies = smoothstep(0.55, 0.9, vUp.add(noise(q.xz.mul(1.7).add(seed)).r.sub(0.5).mul(0.9))).mul(smoothstep(1.2, 1.35, q.y)).mul(at(PART.skin).oneMinus()).mul(at(PART.phone).add(at(PART.stick)).oneMinus()).mul(snow);
    c.assign(mix(c, vec3(0.78, 0.83, 0.9), lies.clamp(0, 0.9)));
    return c.mul(vPart.y);
  })();
  const roughness = mix(mix(float(0.92), float(0.5), puffy.max(at(PART.shoe))), float(0.52), at(PART.skin).add(hairy).clamp(0, 1)).mul(at(PART.phone).mul(0.7).oneMinus());

  // the lit side of a phone, visible when you look at it from behind its owner
  const screen = at(PART.phone).mul(step(0.0485, q.z)).mul(step(abs(q.x.add(0.164)), 0.033)).mul(step(abs(q.y.sub(0.7)), 0.071));
  const picture = noise(vec2(q.x, q.y).mul(2.6).add(seed)).r.mul(1.1).add(0.25);
  const screenLight = vec3(...PHONE_COLOR).mul(picture).mul(screen).mul(2.4);

  if (lighting.lightsNode) m.lightsNode = lighting.lightsNode;
  m.colorNode = vec4(albedo, 1);
  m.roughnessNode = roughness;
  const own = albedo.mul(vOwn).add(screenLight);
  m.emissiveNode = lighting.light ? own.add(lighting.light({ albedo, roughness })) : own;
  return m;
}

/**
 * Bends the shading normal by the slope of a height field, without tangents (Mikkelsen 2010): how
 * height and position change between neighbouring pixels is enough to know the slope.
 */
function bump(height: N): N {
  return Fn(() => {
    const n = normalView;
    const px = dFdx(positionView).toVar();
    const py = dFdy(positionView).toVar();
    const r1 = cross(py, n).toVar();
    const r2 = cross(n, px);
    const det = dot(px, r1).mul(faceDirection).toVar();
    const slope = r1.mul(dFdx(height)).add(r2.mul(dFdy(height))).mul(sign(det));
    return normalize(abs(det).mul(n).sub(slope));
  })();
}

/** `count` unit quads; z says which one a corner belongs to. */
export function quads(count: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const position: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  for (let k = 0; k < count; k++) {
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      position.push(x * 2 - 1, y * 2 - 1, k);
      at.push(x, y);
    }
    const b = k * 4;
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(at), 2));
  g.setIndex(index);
  return g;
}

/** A corner of a quad lying on the ground under a person, a hand's width above it so rough ground does not cut it. */
const lying = (place: N, corner: N, half: N): N => place.xyz.add(vec3(corner.x.mul(half), 0.04, corner.y.negate().mul(half)));

/** Soft dark patch under the feet: where a body stands, less sky light reaches the ground. */
export function shadeMaterial(tables: Tables, lighting: CrowdLighting): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  m.fog = false;
  m.positionNode = Fn(() => {
    const p = lying(reader(tables).place, positionLocal.toVar(), float(0.52)).toVar();
    return lighting.bend?.position(p) ?? p;
  })();
  m.colorNode = Fn(() => {
    const r = length(uv().sub(0.5)).mul(2);
    return vec4(vec3(0.006, 0.007, 0.011), exp(r.mul(r).mul(-3.5)).mul(0.62).mul(smoothstep(1, 0.7, r)));
  })();
  return m;
}

/** Light around sparklers and phones: the sparks or the glow in the air, and warm light on the ground. Drawn only for people who hold one. */
export function glowMaterial(tables: Tables, time: N, calm: N, lighting: CrowdLighting): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial(GLOW);
  m.fog = false;
  /** spark, phone, which quad, person */
  const v = varyingProperty('vec4', 'vCrowdGlow');
  m.positionNode = Fn(() => {
    const row = reader(tables);
    const corner = positionLocal.toVar();
    const air = corner.z.toVar();
    const spark = row.state.y;
    const phone = row.state.z;
    v.assign(vec4(spark, phone, air, row.who));
    const flat = lying(row.place, corner, step(0.001, spark).mul(POOL)).toVar();
    // the glow turns to the camera, at the tip of the sparkler or on the phone
    const lamp = row.toWorld(row.bone(float(BONE.foreArmR), mix(vec3(...PHONE_AT), vec3(...SPARK_AT), step(0.0001, spark)))).toVar();
    const size = max(spark.mul(0.34), phone.mul(0.16));
    const view = cameraViewMatrix;
    const right = vec3(view.element(0).x, view.element(1).x, view.element(2).x);
    const above = vec3(view.element(0).y, view.element(1).y, view.element(2).y);
    const bend = lighting.bend?.position ?? ((p: N): N => p);
    const facing = bend(lamp).add(right.mul(corner.x).add(above.mul(corner.y)).mul(size));
    return mix(bend(flat), facing, step(0.5, air));
  })();
  m.colorNode = Fn(() => {
    const d = uv().sub(0.5).mul(2).toVar();
    const r = length(d).toVar();
    const [spark, phone] = [v.x, v.y];
    const metres = r.mul(POOL);
    const pool = vec3(...SPARK_COLOR).mul(spark.mul(0.075).div(metres.mul(metres).add(0.9)).mul(smoothstep(1, 0.3, r)));
    // Sparks: thin rays from the tip, a new set 18 times a second. In calm mode a steady star.
    const tick = floor(time.mul(18)).mul(calm.oneMinus());
    const angle = atan(d.y, d.x).div(Math.PI * 2).add(0.5);
    const rays = (count: number, salt: number): N => {
      const a = angle.mul(count);
      const id = floor(a).add(tick.mul(count)).add(v.w.round().mul(131)).add(salt);
      const reach = hash(id).mul(0.75).add(0.2);
      const thin = abs(fract(a).sub(hash(id.add(3.7)).mul(0.6).add(0.2))).mul(r).mul(6.2832 / count);
      const start = hash(id.add(9.1)).mul(0.45).mul(reach);
      return smoothstep(0.012, 0.003, thin).mul(smoothstep(reach, reach.mul(0.7), r)).mul(smoothstep(start.mul(0.6), start.add(0.02), r));
    };
    const core = float(0.006).div(r.mul(r).add(0.0022)).sub(0.006).max(0);
    const star = vec3(1, 0.72, 0.4).mul(rays(23, 0).add(rays(17, 400))).mul(2.1).add(vec3(1, 0.68, 0.36).mul(core).mul(2.2));
    const haze = vec3(...PHONE_COLOR).mul(float(0.02).div(r.mul(r).add(0.06)).sub(0.0188).max(0)).mul(phone).mul(0.9);
    return vec4(mix(pool, star.mul(spark).mul(smoothstep(1, 0.8, r)).add(haze), step(0.5, v.z)), 1);
  })();
  return m;
}
/** half width of the light a sparkler throws on the ground, metres */
const POOL = 1.7;

export const uniforms = (): { time: N; calm: N; snow: N } => ({ time: uniform(0), calm: uniform(0), snow: uniform(0) });
