import * as TSL from 'three/tsl';
import * as THREE from 'three/webgpu';
import {
  type N, Discard, Fn, If, abs, attribute, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, exp, faceDirection, float, floor, fract, hash, int, interleavedGradientNoise, length, max, mix, mod, normalLocal, normalView,
  min, normalize, positionLocal, positionView, pow, screenCoordinate, sign, sin, smoothstep, step, uv, uniform, uniformArray, varyingProperty, vec2, vec3, vec4, atan, cos,
} from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { noise } from '../../materials/noise';
import { ANCHOR, PAINT, PART, PHONE_AT, SPARK_AT, STYLE, WEAR, type Outfit } from './body';
import { LOOK_COLUMNS } from './cast';
import { BODY, BONE, BONES, REST } from './pose';

const { textureLoad, ivec2 } = TSL as unknown as Record<string, N>;

/** columns of the live table: two per bone, then place, state and extra */
export const LIVE_COLUMNS = BONES * 2 + 3;
const PLACE = BONES * 2;
const STATE = PLACE + 1;
const EXTRA = PLACE + 2;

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

/**
 * 0..1 where hair grows on a head, from the place on the skull: over the forehead, down in front of
 * the ear, round it, and down to the neck. Used to colour the head and to push the hair out.
 */
const hairline = (q: N, rough: N, own: N): N => {
  const round = abs(atan(q.x, q.z.add(0.005)));
  const edge = own.mul(0.02).add(1.708)
    .sub(smoothstep(0.75, 1.25, round).mul(0.082))
    .add(smoothstep(1.4, 1.62, round).mul(smoothstep(2.0, 1.75, round)).mul(0.03))
    .sub(smoothstep(1.85, 2.5, round).mul(0.07));
  return smoothstep(-0.005, 0.007, q.y.sub(edge).add(rough));
};

/**
 * Height of a face over the smooth head, metres: what you can still read from six metres. Brow over
 * deep eye sockets, nose with cheeks beside it, the mouth on its small mound, chin.
 */
const faceRelief = (q: N): N => {
  const x = abs(q.x);
  const hill = (cx: number, cy: number, w: number, h: number): N => {
    const d = vec2(x.sub(cx).div(w), q.y.sub(cy).div(h));
    return exp(dot(d, d).negate());
  };
  const ridge = exp(x.div(0.0105).pow(2).negate()).mul(smoothstep(1.66, 1.612, q.y)).mul(smoothstep(1.598, 1.606, q.y));
  return ridge.mul(0.016)
    .add(hill(0.024, 1.663, 0.024, 0.008).mul(0.0065))
    .sub(hill(0.031, 1.645, 0.0165, 0.01).mul(0.011))
    .add(hill(0.03, 1.642, 0.011, 0.006).mul(0.004))
    .add(hill(0.046, 1.622, 0.018, 0.014).mul(0.006))
    .add(hill(0, 1.584, 0.024, 0.014).mul(0.005))
    .add(hill(0, 1.579, 0.016, 0.004).mul(0.0025))
    .sub(hill(0, 1.569, 0.015, 0.005).mul(0.004))
    .add(hill(0, 1.553, 0.018, 0.011).mul(0.006));
};

/**
 * Clothes, skin and hair of everybody, in one material.
 * @param fading for people at the open end of a path: they dissolve into fine dots. Kept out of the
 * normal material, because throwing pixels away makes a surface slower to draw.
 */
export function bodyMaterial(tables: Tables, outfit: Outfit, snow: N, lighting: CrowdLighting, fading = false): THREE.MeshStandardNodeMaterial {
  const winter = outfit === 'winter';
  const warm = outfit === 'warm';
  const m = new THREE.MeshStandardNodeMaterial();
  // handed from vertex to fragment
  const vRest = varyingProperty('vec3', 'vCrowdRest');
  const vPaint = varyingProperty('vec3', 'vCrowdPaint');
  /** a second colour: hair on a head, what shows at the neck or under an open coat; w = 1 with visible hair, -1 inside a hood */
  const vSecond = varyingProperty('vec4', 'vCrowdSecond');
  const vFade = varyingProperty('float', 'vCrowdFade');
  /** part number, darkness in folds, cut of the garment (beard on a head), a random number per person */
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
    const skin = row.looks(float(PAINT.skin)).toVar();
    // one number for both: above zero a female figure, below zero a beard
    const female = max(skin.w, 0).toVar();
    const style = row.looks(float(PAINT.scarf)).w.toVar();
    const quilt = step(abs(style.sub(STYLE.quilted)), 0.5);
    const sleeve = row.looks(float(PAINT.hair)).w;
    const bulk = row.looks(float(PAINT.shoe)).w;
    const glove = row.looks(float(PAINT.glove)).toVar();
    const packed = glove.w;
    const wears = (bit: number): N => mod(floor(wear.div(bit)), 2);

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
    if (!winter) p.addAssign(vec3(n.x, 0, n.z).mul(trunk).mul(below.mul(long)).mul(max(coat.w.sub(0.5), 0)).mul(warm ? 0.12 : 0.03));
    // squeezing keeps the wide hem of a long coat, so short ones are drawn in again
    const draw = float(1).sub(is(1).mul(smoothstep(0, 0.12, below)).mul(long.oneMinus().clamp(0, 1)).mul(warm ? 0.1 : winter ? 0.13 : 0.16));
    p.x.mulAssign(draw);
    p.z.mulAssign(draw);
    // short sleeves and shorts stand away from the arm or leg, squeezing had made them tight
    const loose = float(1).add(long.oneMinus().clamp(0, 1).mul(is(2).mul(0.32).mul(smoothstep(0, 0.2, below)).add(is(3).mul(0.38).mul(smoothstep(0.14, 0.34, below)))));
    const middle = sign(p.x).mul(mix(float(BODY.hipX), float(BODY.shoulderX), step(1.0, anchor)));
    p.assign(mix(p, vec3(middle.add(p.x.sub(middle).mul(loose)), p.y, p.z.mul(loose)), is(2).add(is(3))));
    // a robe falls straighter than a coat
    const straight = float(1).sub(trunk.mul(step(abs(style.sub(STYLE.robe)), 0.5)).mul(smoothstep(0, 0.6, below)).mul(0.13));
    p.x.mulAssign(straight);
    p.z.mulAssign(straight);
    // legs and arms get thinner where clothes cover them, so they do not poke through when they bend
    const kind = (k: number): N => step(abs(part.sub(k)), 0.5);
    const hemAt = float(ANCHOR[1]).sub(coat.w.mul(ANCHOR[1] - 0.452));
    const under = kind(PART.trousers).mul(smoothstep(0.03, 0.1, p.y.sub(hemAt)));
    const cuffAt = float(ANCHOR[2]).sub(sleeve.mul(ANCHOR[2] - 0.862));
    const kneeAt = min(float(ANCHOR[3]).sub(legs.w.mul(ANCHOR[3] - 0.074)), hemAt.max(0.2));
    // 1 = arm, 0 = leg; under long sleeves or trousers the whole limb is covered
    const isArm = step(0.8, p.y).mul(step(0.125, abs(p.x)));
    const covered = step(0.9, mix(legs.w, sleeve, isArm));
    const bare = kind(PART.skin).mul(step(p.y, 1.32)).mul(smoothstep(0.03, 0.1, p.y.sub(mix(kneeAt, cuffAt, isArm))).max(covered));
    // hair has thickness; a hat presses it flat, a hood hides it
    const skull = kind(PART.skin).mul(step(1.5, p.y));
    const free = float(1).sub(wears(WEAR.hood));
    const flat = wears(WEAR.hat).mul(smoothstep(1.63, 1.67, p.y));
    p.addAssign(n.mul(skull.mul(hairline(p, float(0), row.state.w)).mul(free).mul(flat.oneMinus()).mul(row.state.w.mul(0.012).add(0.007))));
    p.subAssign(n.mul(kind(PART.hairLong).mul(flat).mul(0.016)));
    // an open coat: the strip in the middle lies deeper, on the jumper
    const gap = smoothstep(0.012, -0.008, abs(p.x.sub(row.state.w.sub(0.5).mul(0.03))).sub(opening(p.y, row.state.w))).mul(step(0.02, p.z)).mul(trunk).mul(step(abs(style.sub(STYLE.open)), 0.5));
    p.z.subAssign(gap.mul(0.018));
    p.subAssign(vec3(n.x, 0, n.z).mul(under.mul(0.044)));
    // covered skin is pulled in towards the middle of the limb, to a third of its thickness
    const limb = sign(p.x).mul(mix(float(BODY.hipX), float(BODY.shoulderX), isArm));
    p.assign(mix(p, vec3(limb.add(p.x.sub(limb).mul(0.35)), p.y, p.z.mul(0.35)), bare));
    vRest.assign(p);
    // 3. pose: every vertex follows one or two bones
    const toB = smoothstep(rig.z.add(rig.w), rig.z.sub(rig.w), p.y).mul(fit.y).toVar();
    const moved = vec3(0).toVar();
    const facing = vec3(0).toVar();
    If(fit.y.greaterThan(1.5), () => {
      // Skirt of a coat, dress or robe: from the hips down more and more thigh. Left and right thigh
      // blend across the front, so in the middle the cloth hangs between them.
      const across = smoothstep(0.12, -0.12, p.x);
      const legs = smoothstep(0.97, 0.74, p.y).mul(0.92).toVar();
      moved.assign(mix(row.bone(float(BONE.pelvis), p), mix(row.bone(float(BONE.thighL), p), row.bone(float(BONE.thighR), p), across), legs));
      facing.assign(mix(row.spin(float(BONE.pelvis), n), mix(row.spin(float(BONE.thighL), n), row.spin(float(BONE.thighR), n), across), legs));
    }).Else(() => {
      moved.assign(mix(row.bone(rig.x, p), row.bone(rig.y, p), toB));
      facing.assign(mix(row.spin(rig.x, n), row.spin(rig.y, n), toB));
    });
    facing.assign(normalize(facing));
    // 4. what this person does not wear shrinks to a point inside the body
    const worn = max(mod(floor(wear.div(max(info.z, 1))), 2), step(info.z, 0.5)).toVar();
    worn.mulAssign(float(1).sub(kind(PART.skin).mul(step(p.y, 1.32)).mul(covered)));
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
    const onHead = kind(PART.skin);
    const hair = row.looks(float(PAINT.hair)).xyz;
    vSecond.assign(vec4(mix(warm ? skin.xyz : glove.xyz, hair, onHead), free.mul(2).sub(1)));
    vPart.assign(vec4(part, info.w.mul(crowdShade), mix(style, max(skin.w.negate(), 0), onHead), row.state.w));
    vFade.assign(row.live(float(EXTRA)).x);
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
  const isHead = at(PART.skin).mul(step(1.5, q.y));
  const styled = (k: number): N => at(PART.coat).mul(step(abs(vPart.z.sub(k)), 0.5));
  const round = vec2(atan(q.x, q.z).mul(0.11), q.y);
  // folds hang: long in height, narrow across
  const folds = noise(round.mul(vec2(2.4, 0.34)).add(seed)).r.sub(0.5).mul(0.04).add(noise(vec2(q.x.add(q.z.mul(0.6)).mul(0.8), q.y.mul(0.55).add(q.x.mul(0.5))).add(seed.mul(3))).r.sub(0.5).mul(0.012));
  const quiltY = fract(q.y.mul(13.5));
  const tubes = pow(abs(sin(quiltY.mul(Math.PI))).max(0.001), 0.5).mul(0.011);
  const knit = abs(sin(atan(q.x, q.z).mul(26))).mul(0.0016);
  const fabric = at(PART.coat).add(at(PART.sleeve)).add(at(PART.trousers)).clamp(0, 1);
  const puffy = at(PART.coat).add(at(PART.sleeve)).mul(step(abs(vPart.z.sub(STYLE.quilted)), 0.5));
  const woolly = at(PART.hat).add(at(PART.scarf)).add(at(PART.pom)).clamp(0, 1);
  const strandNoise = noise(vec2(atan(q.x, q.z.add(0.01)).mul(1.9), q.y.mul(0.7)).add(seed)).g;
  const scalp = isHead.mul(hairline(q, strandNoise.sub(0.5).mul(0.016), seed)).mul(step(0, vSecond.w));
  const hairy = at(PART.hairLong).add(scalp).clamp(0, 1);
  // short, slanting creases where cloth bunches: elbows, knees, above the shoe
  const bends = smoothstep(0.17, 0.02, abs(q.y.sub(BODY.elbow))).mul(at(PART.sleeve)).add(smoothstep(0.16, 0.02, abs(q.y.sub(BODY.knee))).add(smoothstep(0.3, 0.1, q.y)).mul(at(PART.trousers))).clamp(0, 1);
  const creases = noise(vec2(atan(q.x.sub(sign(q.x).mul(0.13)), q.z).mul(0.16).add(q.y.mul(0.9)), q.y.mul(2.3)).add(seed)).r.sub(0.5).mul(0.05).mul(bends);
  const strands = strandNoise;
  const height = folds.mul(fabric).mul(puffy.mul(0.6).oneMinus()).add(tubes.mul(puffy)).add(knit.mul(woolly)).add(folds.mul(0.5).mul(at(PART.scarf).add(at(PART.hood)))).add(strands.mul(0.003).mul(hairy)).add(creases).add(faceRelief(q).mul(isHead).mul(smoothstep(0.03, 0.055, q.z)));
  m.normalNode = bump(height);

  // ------------------------------------------------------------------ colour
  const albedo = Fn(() => {
    const c = vPaint.toVar();
    const weave = noise(vec2(q.x.add(q.z), q.y).mul(4.6).add(seed.mul(7))).g.sub(0.5);
    c.mulAssign(float(1).add(weave.mul(0.2).mul(fabric)).add(weave.mul(0.35).mul(woolly)));
    // the line where a coat is buttoned or zipped, and the seams of quilting
    const ahead = step(0.02, q.z);
    const line = smoothstep(0.008, 0.002, abs(q.x)).mul(ahead);
    const closed = winter ? at(PART.coat) : styled(STYLE.quilted).add(styled(STYLE.buttoned)).add(styled(STYLE.robe).mul(smoothstep(1.14, 1.17, q.y)));
    c.mulAssign(float(1).sub(line.mul(closed).mul(winter ? 0.55 : 0.4)));
    // an open coat shows the jumper down to the hips and darkness between the legs, its edges throw a small shadow
    const edge = abs(q.x.sub(seed.sub(0.5).mul(0.03)).add(folds.mul(0.8))).sub(opening(q.y, seed)).toVar();
    const open = styled(STYLE.open).mul(ahead);
    c.assign(mix(c, vSecond.xyz.mul(float(1).add(weave.mul(0.4))).mul(smoothstep(0, -0.022, edge).mul(0.6).add(0.4)).mul(smoothstep(0.8, 0.83, q.y).mul(0.9).add(0.1)), open.mul(smoothstep(0.002, -0.002, edge))));
    if (warm) {
      // neckline: skin above it, deeper in front
      const neck = float(1.462).sub(ahead.mul(smoothstep(0.055, 0, abs(q.x))).mul(styled(STYLE.buttoned).mul(0.05).add(0.03)));
      const shows = at(PART.coat).mul(smoothstep(-0.002, 0.003, q.y.sub(neck)));
      c.mulAssign(float(1).sub(at(PART.coat).mul(smoothstep(0.012, 0, abs(q.y.sub(neck.sub(0.006))))).mul(0.22)));
      c.assign(mix(c, vSecond.xyz.mul(0.85), shows));
      // a few striped or printed shirts
      const shirt = at(PART.coat).add(at(PART.sleeve)).mul(shows.oneMinus());
      const stripes = step(0.55, fract(q.y.mul(19))).mul(step(abs(seed.sub(0.12)), 0.06));
      const print = smoothstep(0.55, 0.62, noise(vec2(q.x.add(q.z.mul(0.5)), q.y).mul(1.6).add(seed)).g).mul(step(abs(seed.sub(0.86)), 0.07));
      c.assign(mix(c, c.mul(vec3(0.42, 0.45, 0.55)), shirt.mul(stripes.add(print).clamp(0, 1)).mul(0.8)));
    }
    c.mulAssign(float(1).sub(puffy.mul(smoothstep(0.13, 0.0, quiltY.min(quiltY.oneMinus()))).mul(0.45)));
    // some scarves are striped
    c.assign(mix(c, c.mul(0.35), at(PART.scarf).mul(step(0.62, seed)).mul(step(0.5, fract(q.y.mul(17).add(q.x.mul(3)))))));
    // a face as seen from six metres: brows, eyes, lips, warmer cheeks
    const face = isHead.mul(step(0.02, q.z));
    const blob = (x: number, y: number, w: number, h: number): N => {
      const d = vec2(abs(q.x).sub(x).div(w), q.y.sub(y).div(h));
      return exp(dot(d, d).negate());
    };
    // less light reaches the eye sockets, the sides of the nose, under the nose, lip and chin
    const hollow = blob(0.029, 1.648, 0.019, 0.012).mul(0.42).add(blob(0.017, 1.612, 0.006, 0.014).mul(0.2)).add(blob(0, 1.6, 0.013, 0.005).mul(0.42)).add(blob(0, 1.57, 0.016, 0.004).mul(0.25)).add(blob(0.05, 1.59, 0.014, 0.02).mul(0.12));
    c.mulAssign(float(1).sub(face.mul(hollow.clamp(0, 0.7))));
    c.mulAssign(float(1).sub(face.mul(blob(0.031, 1.645, 0.012, 0.0045).mul(0.7).add(blob(0.031, 1.6635, 0.016, 0.0038).mul(0.6)).clamp(0, 0.85))));
    c.assign(mix(c, c.mul(vec3(0.82, 0.5, 0.48)), face.mul(blob(0, 1.582, 0.018, 0.0055)).mul(0.7)));
    c.assign(mix(c, c.mul(vec3(1.12, 0.84, 0.8)), face.mul(blob(0.042, 1.615, 0.02, 0.018).add(blob(0, 1.616, 0.012, 0.01))).mul(winter ? 0.55 : 0.25)));
    // beard: along the jaw and round the mouth
    const around = abs(atan(q.x, q.z));
    const jaw = smoothstep(1.598, 1.58, q.y.sub(smoothstep(0.55, 1.2, around).mul(0.045))).mul(smoothstep(1.5, 1.3, around)).mul(smoothstep(1.53, 1.545, q.y)).mul(blob(0, 1.582, 0.015, 0.005).mul(0.9).oneMinus());
    c.assign(mix(c, vSecond.xyz.mul(0.9), isHead.mul(jaw).mul(vPart.z.clamp(0, 1)).mul(strands.mul(0.5).add(0.6))));
    // the rim of a hood or scarf shades the face behind it
    c.mulAssign(float(1).sub(isHead.mul(step(vSecond.w, 0)).mul(smoothstep(0.55, 1.05, around).max(smoothstep(1.69, 1.715, q.y))).mul(0.6)));
    // short hair is painted on the head; strands
    c.assign(mix(c, vSecond.xyz, scalp));
    c.mulAssign(float(1).add(strands.sub(0.5).mul(1.1).mul(hairy)));
    // the phone: black glass
    c.assign(mix(c, vec3(0.012), at(PART.phone)));
    // snow that stays on hats and shoulders
    const lies = smoothstep(0.55, 0.9, vUp.add(noise(q.xz.mul(1.7).add(seed)).r.sub(0.5).mul(0.9))).mul(smoothstep(1.2, 1.35, q.y)).mul(at(PART.skin).mul(scalp.oneMinus()).oneMinus()).mul(at(PART.ear).oneMinus()).mul(at(PART.phone).add(at(PART.stick)).oneMinus()).mul(snow);
    c.assign(mix(c, vec3(0.78, 0.83, 0.9), lies.clamp(0, 0.9)));
    return c.mul(vPart.y);
  })();
  const roughness = mix(mix(float(0.92), float(0.5), puffy.max(at(PART.shoe))), float(0.52), at(PART.skin).add(hairy).clamp(0, 1)).mul(at(PART.phone).mul(0.7).oneMinus());

  // the lit side of a phone, visible when you look at it from behind its owner
  const screen = at(PART.phone).mul(step(0.0485, q.z)).mul(step(abs(q.x.add(0.164)), 0.033)).mul(step(abs(q.y.sub(0.7)), 0.071));
  const picture = noise(vec2(q.x, q.y).mul(2.6).add(seed)).r.mul(1.1).add(0.25);
  const screenLight = vec3(...PHONE_COLOR).mul(picture).mul(screen).mul(2.4);

  if (lighting.lightsNode) m.lightsNode = lighting.lightsNode;
  m.colorNode = fading
    ? Fn(() => {
        Discard(interleavedGradientNoise(screenCoordinate.xy.add(seed.mul(97).floor())).greaterThan(vFade));
        return vec4(albedo, 1);
      })()
    : vec4(albedo, 1);
  m.roughnessNode = roughness;
  const own = albedo.mul(vOwn).add(screenLight);
  m.emissiveNode = lighting.light ? own.add(lighting.light({ albedo, roughness })) : own;
  return m;
}

/** Half width of the gap in the front of an open coat: wide at the lapels and at the hem. */
const opening = (y: N, seed: N): N => float(0.034).add(seed.mul(0.03)).add(smoothstep(1.2, 1.44, y).mul(0.028)).add(smoothstep(1.05, 0.6, y).mul(0.03));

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
  const vFade = varyingProperty('float', 'vCrowdShadeFade');
  m.positionNode = Fn(() => {
    const row = reader(tables);
    vFade.assign(row.live(float(EXTRA)).x);
    const p = lying(row.place, positionLocal.toVar(), float(0.52)).toVar();
    return lighting.bend?.position(p) ?? p;
  })();
  m.colorNode = Fn(() => {
    const r = length(uv().sub(0.5)).mul(2);
    return vec4(vec3(0.006, 0.007, 0.011), exp(r.mul(r).mul(-3.5)).mul(0.62).mul(vFade).mul(smoothstep(1, 0.7, r)));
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
