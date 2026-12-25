import * as THREE from 'three/webgpu';
import { clamp, smoothstep } from '../../core/math';
import { BODY, BONE } from './pose';

/**
 * winter: heavy coats, hats, gloves. mild: a cool evening (about 10 C): jackets, jumpers, open coats,
 * long robes. warm: a summer night: shirts, dresses, shorts.
 */
export type Outfit = 'winter' | 'mild' | 'warm';

/** How the main garment is cut; decides quilting, fronts and necklines in the shader. */
export const STYLE = { plain: 0, quilted: 1, open: 2, buttoned: 3, robe: 4 } as const;

/**
 * Parts of the body mesh. Every person draws the same mesh; parts someone does not wear are folded
 * into a single point by the vertex shader, which costs next to nothing and saves draw calls.
 */
export const PART = {
  coat: 0, sleeve: 1, trousers: 2, shoe: 3, skin: 4, hand: 5, hair: 6, hairLong: 7, hat: 8, pom: 9, hood: 10, scarf: 11, collar: 12, bag: 13, phone: 14, stick: 15, ear: 16,
} as const;

/** Optional parts and their bit in a person's "wearing" number. */
export const WEAR = { hair: 1, hairLong: 2, hat: 4, pom: 8, hood: 16, scarf: 32, collar: 64, bag: 128, phone: 256, stick: 512, ear: 1024 } as const;
const BIT: Partial<Record<number, number>> = {
  [PART.hair]: WEAR.hair, [PART.hairLong]: WEAR.hairLong, [PART.hat]: WEAR.hat, [PART.pom]: WEAR.pom, [PART.hood]: WEAR.hood,
  [PART.scarf]: WEAR.scarf, [PART.collar]: WEAR.collar, [PART.bag]: WEAR.bag, [PART.phone]: WEAR.phone, [PART.stick]: WEAR.stick, [PART.ear]: WEAR.ear,
};

/** Which colour of a person paints a part: columns of the "looks" table. */
export const PAINT = { coat: 0, trousers: 1, head: 2, skin: 3, scarf: 4, hair: 5, shoe: 6, glove: 7 } as const;

/** Lengths that differ per person: everything below `anchor` is squeezed towards it. */
export const STRETCH = { none: 0, hem: 1, sleeve: 2, legs: 3 } as const;
export const ANCHOR = [0, 0.93, BODY.shoulder, 0.95] as const;

interface Ring {
  y: number;
  /** half width and half depth */
  x: number;
  z: number;
  /** centre */
  cx?: number;
  cz?: number;
  dark?: number;
}

/** Which bones move a vertex: `a` above the joint, `b` below it (or the other way round for the spine). */
interface Rig {
  a: number;
  b: number;
  joint: number;
  blend: number;
  most: number;
}

interface PartOptions {
  part: number;
  paint: number;
  stretch?: number;
  /** segments round and rings along */
  round: number;
  along: number;
  /** 2 = ellipse, higher = squarer */
  square?: number;
  capTop?: boolean;
  capEnd?: boolean;
  rig: (p: THREE.Vector3) => Rig;
  shape?: (p: THREE.Vector3, angle: number, t: number) => void;
}

/** Collects lofted parts into one geometry. */
class Tailor {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly rig: number[] = [];
  readonly info: number[] = [];
  readonly fit: number[] = [];
  readonly index: number[] = [];

  /** A tube through elliptical rings. Rings are resampled on a smooth curve, so few numbers give a soft shape. */
  loft(rings: Ring[], o: PartOptions): void {
    const points: THREE.Vector3[] = [];
    const dark: number[] = [];
    const n = o.along;
    const at = (key: 'y' | 'x' | 'z' | 'cx' | 'cz' | 'dark', t: number): number => {
      const f = t * (rings.length - 1);
      const i = Math.min(rings.length - 2, Math.floor(f));
      const v = (k: number): number => rings[clamp(k, 0, rings.length - 1)]![key] ?? (key === 'dark' ? 1 : 0);
      const u = f - i;
      const [a, b, c, d] = [v(i - 1), v(i), v(i + 1), v(i + 2)];
      return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
    };
    const e = 2 / (o.square ?? 2);
    const soft = (v: number): number => Math.sign(v) * Math.abs(v) ** e;
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      for (let i = 0; i < o.round; i++) {
        const angle = (i / o.round) * Math.PI * 2; // 0 = front
        const p = new THREE.Vector3(at('cx', t) + soft(Math.sin(angle)) * at('x', t), at('y', t), at('cz', t) + soft(Math.cos(angle)) * at('z', t));
        o.shape?.(p, angle, t);
        points.push(p);
        dark.push(at('dark', t));
      }
    }
    const faces: number[] = [];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < o.round; i++) {
        const a = j * o.round + i;
        const b = j * o.round + ((i + 1) % o.round);
        faces.push(a, a + o.round, b, b, a + o.round, b + o.round);
      }
    const cap = (row: number, flip: boolean): void => {
      const centre = new THREE.Vector3();
      for (let i = 0; i < o.round; i++) centre.addScaledVector(points[row * o.round + i]!, 1 / o.round);
      points.push(centre);
      dark.push(dark[row * o.round]!);
      for (let i = 0; i < o.round; i++) {
        const a = row * o.round + i;
        const b = row * o.round + ((i + 1) % o.round);
        if (flip) faces.push(a, points.length - 1, b);
        else faces.push(points.length - 1, a, b);
      }
    };
    if (o.capTop ?? true) cap(0, false);
    if (o.capEnd ?? true) cap(n, true);
    this.add(points, faces, dark, o);
  }

  add(points: THREE.Vector3[], faces: number[], dark: number[], o: Pick<PartOptions, 'part' | 'paint' | 'stretch' | 'rig'>): void {
    const base = this.position.length / 3;
    const normals = points.map(() => new THREE.Vector3());
    const u = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < faces.length; i += 3) {
      const [a, b, c] = [faces[i]!, faces[i + 1]!, faces[i + 2]!];
      u.subVectors(points[b]!, points[a]!);
      v.subVectors(points[c]!, points[a]!);
      u.cross(v);
      for (const k of [a, b, c]) normals[k]!.add(u);
    }
    points.forEach((p, i) => {
      const n = normals[i]!.normalize();
      const r = o.rig(p);
      this.position.push(p.x, p.y, p.z);
      this.normal.push(n.x, n.y, n.z);
      this.rig.push(r.a, r.b, r.joint, r.blend);
      this.info.push(o.part, o.paint, BIT[o.part] ?? 0, dark[i]!);
      this.fit.push(o.stretch ?? 0, r.most);
    });
    for (const f of faces) this.index.push(base + f);
  }

  finish(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const set = (name: string, data: number[], size: number): unknown => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(data), size));
    set('position', this.position, 3);
    set('normal', this.normal, 3);
    set('rig', this.rig, 4);
    set('info', this.info, 4);
    set('fit', this.fit, 2);
    g.setIndex(this.index);
    return g;
  }
}

const stiff = (bone: number) => (): Rig => ({ a: bone, b: bone, joint: 0, blend: 1, most: 0 });
const limb = (a: number, b: number, joint: number, blend: number) => (): Rig => ({ a, b, joint, blend, most: 1 });
const neck = (): Rig => ({ a: BONE.head, b: BONE.chest, joint: 1.485, blend: 0.05, most: 1 });

/**
 * Above the hips the spine bends. Below them (`most` above 1 marks this) the shader blends pelvis and
 * BOTH thighs, left into right across the front, so a coat opens and closes over walking legs without
 * tearing in the middle.
 */
const torsoRig = (p: THREE.Vector3): Rig =>
  p.y > BODY.hip + 0.02
    ? { a: BONE.chest, b: BONE.pelvis, joint: 1.08, blend: 0.12, most: 1 }
    : { a: BONE.pelvis, b: BONE.pelvis, joint: 0.76, blend: 0.2, most: 2 };

/** Repeatable wobble for folds in cloth. */
const wave = (a: number, b: number): number => Math.sin(a * 2.1 + b * 1.3) * 0.5 + Math.sin(a * 4.7 - b * 2.9 + 1.7) * 0.3 + Math.sin(a * 1.3 + b * 5.3 + 0.6) * 0.2;

/** Detail of the two versions of the mesh, as [segments round, rings along]. */
const FINE = {
  torso: [18, 18], sleeve: [9, 11], leg: [9, 11], shoe: [8, 6], head: [20, 17], hand: [6, 5], thumb: [4, 2], hair: [12, 9], hat: [13, 8], hood: [14, 9], scarf: [14, 5], tail: [6, 5], collar: [12, 3], arm: [8, 7], pom: [6, 4],
} as const;
const COARSE = {
  torso: [7, 6], sleeve: [4, 3], leg: [4, 4], shoe: [4, 3], head: [7, 6], hand: [3, 2], thumb: [0, 0], hair: [5, 4], hat: [6, 3], hood: [6, 4], scarf: [6, 2], tail: [0, 0], collar: [0, 0], arm: [3, 3], pom: [0, 0],
} as const;

/** One adult in clothes, in the rest pose. `fine` is for people close to the camera. */
export function bodyGeometry(outfit: Outfit, fine: boolean): THREE.BufferGeometry {
  const t = new Tailor();
  const winter = outfit === 'winter';
  const warm = outfit === 'warm';
  const d = fine ? FINE : COARSE;
  const size = (k: keyof typeof FINE): { round: number; along: number } => ({ round: d[k][0], along: d[k][1] });
  /** 0 = room for padding, 1 = a thin shirt on the body */
  const thin = winter ? 0 : warm ? 1 : 0.5;

  // The main garment, from neck to hem. Two profiles, thick coat and thin shirt, mixed by `thin`.
  // [height, coat half width, coat half depth, shirt half width, shirt half depth, centre z, darkness]
  const trunk: [number, number, number, number, number, number, number][] = [
    [1.515, 0.055, 0.055, 0.05, 0.052, -0.014, 0.6],
    [1.482, 0.08, 0.074, 0.07, 0.062, -0.018, 0.95],
    [1.445, 0.128, 0.092, 0.13, 0.076, -0.02, 1],
    [1.39, 0.164, 0.115, 0.163, 0.098, -0.012, 1],
    [1.29, 0.172, 0.134, 0.162, 0.115, 0, 1],
    [1.17, 0.165, 0.133, 0.151, 0.111, 0.004, 1],
    [1.05, 0.163, 0.13, 0.148, 0.108, 0.002, 1],
    [0.93, 0.181, 0.145, 0.17, 0.13, -0.004, 1],
    [0.79, 0.193, 0.153, 0.19, 0.147, -0.002, 1],
    [0.62, 0.202, 0.164, 0.2, 0.156, 0, 1],
    [0.46, 0.212, 0.174, 0.212, 0.17, 0, 0.92],
    [0.452, 0.194, 0.158, 0.2, 0.158, 0, 0.3],
    [0.56, 0.17, 0.13, 0.17, 0.13, 0, 0.12],
  ];
  const mixed = (a: number, b: number): number => a + (b - a) * thin;
  // the last two rings fold inwards, so the hem has thickness and is dark below
  t.loft(trunk.map(([y, x, z, x1, z1, cz, dark]) => ({ y, x: mixed(x, x1), z: mixed(z, z1), cz, dark })), {
    part: PART.coat, paint: PAINT.coat, stretch: STRETCH.hem, ...size('torso'), square: 2.15, rig: torsoRig,
    shape: (p, a) => {
      // drapes: long soft folds that grow towards the hem, small creases at the waist. Thin cloth
      // also hangs in folds from the chest down.
      const low = clamp((0.98 - p.y) / 0.5);
      const hang = thin * clamp((1.3 - p.y) / 0.35) * clamp((p.y - 0.4) / 0.2);
      const fold = 1 + low * 0.055 * Math.sin(a * 5 + Math.sin(a * 2 + 1) * 1.4) + 0.018 * wave(a * 2, p.y * 16) + hang * 0.035 * Math.sin(a * 7 + Math.sin(a * 3) * 1.1 + p.y * 3);
      p.x *= fold;
      p.z *= fold;
    },
  });
  // seat of the trousers, seen under short jackets and shirts
  t.loft(
    [{ y: 0.98, x: 0.12, z: 0.08 }, { y: 0.92, x: 0.148, z: 0.1, cz: -0.008 }, { y: 0.84, x: 0.16, z: 0.106, cz: -0.012 }, { y: 0.77, x: 0.12, z: 0.075, dark: 0.6 }],
    { part: PART.trousers, paint: PAINT.trousers, round: fine ? 10 : 5, along: fine ? 4 : 1, capTop: false, rig: stiff(BONE.pelvis) },
  );

  for (const side of [1, -1]) {
    const [upper, fore, thigh, shin, foot] = side > 0
      ? [BONE.upperArmL, BONE.foreArmL, BONE.thighL, BONE.shinL, BONE.footL]
      : [BONE.upperArmR, BONE.foreArmR, BONE.thighR, BONE.shinR, BONE.footR];
    const sx = side * BODY.shoulderX;
    const hx = side * BODY.hipX;
    const armRig = limb(upper, fore, BODY.elbow, 0.055);
    const legRig = limb(thigh, shin, BODY.knee, 0.07);

    // sleeve. Its top reaches in to the slope of the shoulder, so neck, shoulder and arm make one line.
    const w = (coat: number, shirt: number): number => mixed(coat, shirt);
    t.loft(
      [
        { y: 1.468, x: w(0.022, 0.018), z: w(0.036, 0.03), cx: sx - side * w(0.056, 0.064) },
        { y: 1.445, x: w(0.046, 0.034), z: w(0.058, 0.046), cx: sx - side * w(0.034, 0.038) },
        { y: 1.405, x: w(0.058, 0.044), z: w(0.069, 0.055), cx: sx - side * w(0.015, 0.018) },
        { y: 1.34, x: w(0.06, 0.047), z: w(0.071, 0.058), cx: sx - side * w(0.002, 0.004) },
        { y: 1.24, x: w(0.058, 0.046), z: w(0.066, 0.054), cx: sx, dark: 0.92 },
        { y: 1.13, x: w(0.057, 0.045), z: w(0.062, 0.05), cx: sx, cz: -0.004, dark: 0.84 },
        { y: 1.0, x: w(0.057, 0.043), z: w(0.06, 0.047), cx: sx },
        { y: 0.868, x: w(0.052, 0.036), z: w(0.055, 0.04), cx: sx },
        { y: 0.862, x: w(0.044, 0.031), z: w(0.047, 0.035), cx: sx, dark: 0.35 },
        { y: 0.9, x: w(0.036, 0.028), z: w(0.038, 0.031), cx: sx, dark: 0.2 },
      ],
      {
        part: PART.sleeve, paint: PAINT.coat, stretch: STRETCH.sleeve, ...size('sleeve'), rig: armRig,
        shape: (p, a) => {
          const k = 1 + (0.06 + thin * 0.03) * wave(a + side, p.y * 34) * (p.y < 1.33 && p.y > 0.88 ? 1 : 0);
          p.x = sx + (p.x - sx) * k;
          p.z *= k;
        },
      },
    );
    if (warm)
      t.loft(
        [
          { y: 1.3, x: 0.038, z: 0.042, cx: sx }, { y: 1.25, x: 0.044, z: 0.05, cx: sx }, { y: 1.16, x: 0.039, z: 0.043, cx: sx }, { y: 1.11, x: 0.037, z: 0.04, cx: sx, cz: -0.004 },
          { y: 1.05, x: 0.041, z: 0.044, cx: sx }, { y: 0.96, x: 0.034, z: 0.037, cx: sx }, { y: 0.89, x: 0.026, z: 0.029, cx: sx }, { y: 0.85, x: 0.024, z: 0.03, cx: sx },
        ],
        { part: PART.skin, paint: PAINT.skin, ...size('arm'), rig: armRig },
      );
    // hand: a mitten shape, thicker in gloves, a little curled
    const g = winter ? 1.12 : 0.92;
    t.loft(
      [
        { y: 0.885, x: 0.026 * g, z: 0.028 * g, cx: sx },
        { y: 0.845, x: 0.023 * g, z: 0.034 * g, cx: sx },
        { y: 0.795, x: 0.021 * g, z: 0.044 * g, cx: sx - side * 0.004, cz: 0.004 },
        { y: 0.745, x: 0.018 * g, z: 0.04 * g, cx: sx - side * 0.014, cz: 0.008 },
        { y: 0.71, x: 0.015 * g, z: 0.032 * g, cx: sx - side * 0.03, cz: 0.012 },
        { y: 0.69, x: 0.008 * g, z: 0.016 * g, cx: sx - side * 0.037, cz: 0.013 },
      ],
      { part: PART.hand, paint: winter ? PAINT.glove : PAINT.skin, ...size('hand'), rig: stiff(fore) },
    );
    if (fine)
      t.loft(
        [{ y: 0.835, x: 0.012 * g, z: 0.014 * g, cx: sx, cz: 0.03 }, { y: 0.79, x: 0.012 * g, z: 0.013 * g, cx: sx - side * 0.012, cz: 0.056 }, { y: 0.755, x: 0.008 * g, z: 0.009 * g, cx: sx - side * 0.02, cz: 0.062 }],
        { part: PART.hand, paint: winter ? PAINT.glove : PAINT.skin, ...size('thumb'), rig: stiff(fore) },
      );

    // trousers, resting in creases on the shoe
    t.loft(
      [
        { y: 0.89, x: 0.072, z: 0.088, cx: hx * 0.9, dark: 0.6 },
        { y: 0.8, x: 0.082, z: 0.094, cx: hx * 0.98, dark: 0.75 },
        { y: 0.66, x: 0.08, z: 0.09, cx: hx, dark: 0.9 },
        { y: 0.5, x: 0.067, z: 0.073, cx: hx, cz: 0.004 },
        { y: 0.36, x: 0.066, z: 0.074, cx: hx, cz: -0.012 },
        { y: 0.2, x: 0.062, z: 0.068, cx: hx, cz: -0.008 },
        { y: 0.08, x: 0.065, z: 0.074, cx: hx, cz: 0.004 },
        { y: 0.074, x: 0.053, z: 0.06, cx: hx, cz: 0.004, dark: 0.3 },
      ],
      {
        part: PART.trousers, paint: PAINT.trousers, stretch: STRETCH.legs, ...size('leg'), rig: legRig,
        shape: (p, a) => {
          // creases bunch up behind the knee and over the shoe
          const bunch = smoothstep(0.34, 0.12, p.y) + 0.8 * smoothstep(0.12, 0, Math.abs(p.y - 0.5));
          const k = 1 + (0.035 + 0.055 * bunch) * wave(a - side, p.y * 30);
          p.x = hx + (p.x - hx) * k;
          p.z *= k;
        },
      },
    );
    if (warm)
      // thigh, knee, calf: the calf sits behind the bone and is fullest a hand below the knee
      t.loft(
        [
          { y: 0.78, x: 0.074, z: 0.084, cx: hx }, { y: 0.66, x: 0.071, z: 0.079, cx: hx, cz: 0.002 }, { y: 0.56, x: 0.057, z: 0.063, cx: hx, cz: 0.002 }, { y: 0.49, x: 0.052, z: 0.056, cx: hx, cz: 0.002 },
          { y: 0.4, x: 0.052, z: 0.06, cx: hx, cz: -0.015 }, { y: 0.32, x: 0.05, z: 0.057, cx: hx, cz: -0.018 }, { y: 0.2, x: 0.036, z: 0.042, cx: hx, cz: -0.012 }, { y: 0.07, x: 0.032, z: 0.041, cx: hx, cz: -0.004 },
        ],
        { part: PART.skin, paint: PAINT.skin, ...size('arm'), rig: legRig },
      );
    // shoe or boot: rings run from the shaft down and forward to the toe
    const b = winter ? 1.1 : 0.94;
    shoe(t, hx, side, foot, b, winter, size('shoe'));
  }

  head(t, size('head'));

  // Short hair is not a part: the shader paints it on the head and pushes the scalp out (see `hairline`).
  // Long hair adds what hangs: it starts behind the hairline, leaves the face free and falls on the back.
  t.loft(
    [
      ...skull(0.014, 1.6),
      { y: 1.55, x: 0.085, z: 0.056, cz: -0.044 }, { y: 1.47, x: 0.094, z: 0.042, cz: -0.075 }, { y: 1.38, x: 0.088, z: 0.03, cz: -0.11 }, { y: 1.3, x: 0.06, z: 0.018, cz: -0.122 },
    ],
    {
      part: PART.hairLong, paint: PAINT.hair, ...size('hair'), along: fine ? 13 : 5, rig: neck,
      shape: (p, a) => {
        // cut back from the forehead to the temples, further down to behind the ears
        const front = Math.cos(a);
        if (front > 0) p.z = Math.min(p.z, 0.052 - 0.06 * smoothstep(1.715, 1.62, p.y));
        // locks of different length instead of one smooth curtain
        const loose = smoothstep(1.62, 1.4, p.y);
        const k = 1 + (0.03 + 0.07 * loose) * wave(a * 3.1, p.y * 7);
        p.x *= k;
        p.z += loose * 0.012 * Math.sin(a * 6);
        p.y += loose * 0.035 * wave(a * 4, 1);
      },
    },
  );
  if (fine)
    for (const side of [1, -1])
      t.loft(
        [{ y: 1.652, x: 0.004, z: 0.007, cx: side * 0.076, cz: -0.012 }, { y: 1.645, x: 0.009, z: 0.017, cx: side * 0.081, cz: -0.014 }, { y: 1.615, x: 0.007, z: 0.013, cx: side * 0.077, cz: -0.009 }, { y: 1.598, x: 0.003, z: 0.005, cx: side * 0.071, cz: -0.004 }],
        { part: PART.ear, paint: PAINT.skin, round: 5, along: 3, rig: stiff(BONE.head) },
      );
  // knitted hat with a turned-up brim
  t.loft(
    [
      { y: 1.812, x: 0.012, z: 0.014, cz: -0.03 }, { y: 1.8, x: 0.05, z: 0.058, cz: -0.024 }, { y: 1.765, x: 0.082, z: 0.098, cz: -0.014 }, { y: 1.72, x: 0.093, z: 0.112, cz: -0.006 },
      { y: 1.7, x: 0.094, z: 0.113, cz: -0.004, dark: 0.7 }, { y: 1.694, x: 0.101, z: 0.12, cz: -0.004 }, { y: 1.655, x: 0.1, z: 0.119, cz: -0.004 }, { y: 1.648, x: 0.086, z: 0.104, cz: -0.004, dark: 0.4 },
    ],
    { part: PART.hat, paint: PAINT.head, ...size('hat'), rig: stiff(BONE.head), shape: (p) => void (p.y -= clamp(-p.z / 0.1) * 0.03) },
  );
  if (d.pom[0]) t.loft([{ y: 1.862, x: 0.012, z: 0.012, cz: -0.036 }, { y: 1.845, x: 0.034, z: 0.034, cz: -0.036 }, { y: 1.815, x: 0.036, z: 0.036, cz: -0.036 }, { y: 1.795, x: 0.014, z: 0.014, cz: -0.036 }], { part: PART.pom, paint: PAINT.scarf, ...size('pom'), rig: stiff(BONE.head) });
  // hood of a coat; in the other sets the same shape, closer and longer, is a headscarf
  t.loft(
    [
      { y: 1.8, x: 0.02, z: 0.03, cz: -0.03 }, { y: 1.785, x: 0.07, z: 0.085, cz: -0.022 }, { y: 1.72, x: 0.102, z: 0.122, cz: -0.014 }, { y: 1.64, x: 0.106, z: 0.128, cz: -0.014 },
      { y: 1.56, x: 0.1, z: 0.118, cz: -0.012 }, { y: 1.49, x: 0.108, z: 0.104, cz: -0.01 }, { y: 1.43, x: 0.16, z: 0.13, cz: -0.012 }, { y: 1.4, x: 0.13, z: 0.1, cz: -0.012 },
    ],
    {
      part: PART.hood, paint: PAINT.head, ...size('hood'), rig: neck,
      shape: (p, a) => {
        // the opening: the front is cut back to a plane just behind the cheeks
        const open = Math.cos(a) > 0 && p.y > 1.535 && p.y < 1.745;
        if (open) p.z = Math.min(p.z, (winter ? 0.058 : 0.04) - 0.02 * Math.cos(a * 2));
        if (winter && !open) p.multiplyScalar(1.004);
      },
    },
  );
  // scarf: a thick roll round the neck and one end hanging down the front
  const roll = (y: number, r: number, dark = 1): Ring => ({ y, x: 0.075 + r, z: 0.075 + r, cz: 0.002, dark });
  t.loft([roll(1.555, -0.012, 0.5), roll(1.562, 0.018), roll(1.535, 0.045), roll(1.49, 0.056), roll(1.455, 0.04), roll(1.45, 0.0, 0.5)], {
    part: PART.scarf, paint: PAINT.scarf, ...size('scarf'), rig: () => ({ a: BONE.head, b: BONE.chest, joint: 1.55, blend: 0.06, most: 1 }),
    shape: (p, a) => {
      p.y += 0.012 * Math.sin(a * 2 + 0.7) - 0.018 * Math.cos(a);
      const k = 1 + 0.06 * wave(a * 1.7, p.y * 40);
      p.x *= k;
      p.z *= k;
    },
  });
  if (d.tail[0])
    t.loft([{ y: 1.5, x: 0.04, z: 0.018, cx: 0.045, cz: 0.115 }, { y: 1.4, x: 0.05, z: 0.016, cx: 0.055, cz: 0.146 }, { y: 1.25, x: 0.054, z: 0.014, cx: 0.06, cz: 0.158 }, { y: 1.1, x: 0.058, z: 0.012, cx: 0.062, cz: 0.153 }], {
      part: PART.scarf, paint: PAINT.scarf, ...size('tail'), square: 3, rig: stiff(BONE.chest),
    });
  if (d.collar[0])
    t.loft([{ y: 1.52, x: 0.06, z: 0.062, cz: -0.012, dark: 0.4 }, { y: 1.532, x: 0.076, z: 0.08, cz: -0.012 }, { y: 1.5, x: 0.084, z: 0.086, cz: -0.012 }, { y: 1.455, x: 0.112, z: 0.094, cz: -0.012 }], {
      part: PART.collar, paint: PAINT.coat, ...size('collar'), capTop: false, capEnd: false, rig: stiff(BONE.chest), shape: (p, a) => void (p.y -= 0.028 * Math.max(0, Math.cos(a))),
    });
  // backpack
  t.loft([{ y: 1.43, x: 0.09, z: 0.035, cz: -0.17 }, { y: 1.4, x: 0.13, z: 0.07, cz: -0.19 }, { y: 1.2, x: 0.145, z: 0.09, cz: -0.205 }, { y: 1.03, x: 0.14, z: 0.085, cz: -0.2 }, { y: 1.0, x: 0.1, z: 0.05, cz: -0.185, dark: 0.6 }], {
    part: PART.bag, paint: PAINT.shoe, round: fine ? 10 : 4, along: fine ? 6 : 2, square: 3.4, rig: stiff(BONE.chest),
  });
  // phone and sparkler, in the right hand. A raised forearm turns the rest pose's front towards the face.
  const hx = -BODY.shoulderX + 0.012;
  box(t, [hx, 0.7, 0.045], [0.037, 0.076, 0.0045], PART.phone, BONE.foreArmR);
  t.loft([{ y: 0.79, x: 0.002, z: 0.002, cx: hx, cz: 0.03 }, { y: 0.6, x: 0.002, z: 0.002, cx: hx, cz: 0.05 }, { y: 0.42, x: 0.0035, z: 0.0035, cx: hx, cz: 0.07 }], { part: PART.stick, paint: PAINT.shoe, round: 3, along: 1, rig: stiff(BONE.foreArmR) });
  return t.finish();
}

/** Where light comes from, in the rest pose, on the right forearm. */
export const PHONE_AT = [-BODY.shoulderX + 0.012, 0.7, 0.06] as const;
export const SPARK_AT = [-BODY.shoulderX + 0.012, 0.44, 0.068] as const;

/** Rings over the skull, `out` metres above the skin, down to height `end`. */
function skull(out: number, end: number): Ring[] {
  const rows: [number, number, number, number][] = [[1.758, 0.012, 0.016, -0.014], [1.748, 0.046, 0.058, -0.014], [1.712, 0.07, 0.089, -0.012], [1.665, 0.077, 0.097, -0.01], [1.62, 0.075, 0.094, -0.01], [end, 0.068, 0.084, -0.014]];
  return rows.map(([y, x, z, cz]) => ({ y: y + (y > 1.64 ? out * ((y - 1.64) / 0.11) : 0), x: x + out * (x < 0.02 ? 0.3 : 0.9), z: z + out * (x < 0.02 ? 0.3 : 0.9), cz }));
}

/**
 * Head and neck. The big forms are geometry: forehead, narrower temples, cheekbones, jaw, chin. The
 * finer relief (sockets, nose, lips) is added to the shading normal, see `faceRelief`.
 */
function head(t: Tailor, detail: { round: number; along: number }): void {
  t.loft(
    [
      { y: 1.757, x: 0.014, z: 0.018, cz: -0.016 }, { y: 1.746, x: 0.046, z: 0.058, cz: -0.015 }, { y: 1.712, x: 0.068, z: 0.087, cz: -0.011 }, { y: 1.67, x: 0.074, z: 0.094, cz: -0.007 },
      { y: 1.635, x: 0.0715, z: 0.09, cz: -0.004 }, { y: 1.605, x: 0.0695, z: 0.086, cz: 0.001 }, { y: 1.572, x: 0.061, z: 0.079, cz: 0.009 }, { y: 1.545, x: 0.047, z: 0.066, cz: 0.02, dark: 0.92 }, { y: 1.532, x: 0.044, z: 0.052, cz: 0.012, dark: 0.55 },
      { y: 1.49, x: 0.05, z: 0.054, cz: -0.012, dark: 0.62 }, { y: 1.44, x: 0.066, z: 0.058, cz: -0.016, dark: 0.75 },
    ],
    {
      part: PART.skin, paint: PAINT.skin, ...detail, rig: neck,
      shape: (p, a) => {
        const f = Math.cos(a);
        if (f < 0.2 || p.y < 1.535) return;
        const bump = (x: number, y: number, w: number, h: number): number => Math.exp(-(((Math.abs(p.x) - x) / w) ** 2) - ((p.y - y) / h) ** 2);
        p.z += 0.021 * bump(0, 1.618, 0.013, 0.02) + 0.006 * bump(0.02, 1.664, 0.03, 0.011) + 0.008 * bump(0, 1.549, 0.018, 0.011) - 0.009 * bump(0.031, 1.644, 0.015, 0.011);
        p.x *= 1 + 0.05 * Math.exp(-(((p.y - 1.618) / 0.016) ** 2)) * f;
      },
    },
  );
}

/** A shoe is a tube too, but it turns the corner at the ankle: rings tilt from flat to upright. */
function shoe(t: Tailor, x0: number, side: number, bone: number, k: number, boot: boolean, detail: { round: number; along: number }): void {
  // [centre y, centre z, half width, half height/depth, tilt 0 = lying ring .. 1 = upright ring]
  const top = boot ? 0.145 : 0.1;
  const rows: [number, number, number, number, number][] = [
    [top, -0.004, 0.036, 0.042, 0], [0.105, -0.006, 0.038, 0.046, 0.05], [0.07, 0.006, 0.043, 0.074, 0.42], [0.049, 0.06, 0.044, 0.05, 0.9], [0.038, 0.12, 0.05, 0.038, 1], [0.035, 0.17, 0.047, 0.034, 1], [0.03, 0.2, 0.03, 0.022, 1],
  ];
  const points: THREE.Vector3[] = [];
  const dark: number[] = [];
  const n = Math.min(rows.length - 1, detail.along);
  for (let j = 0; j <= n; j++) {
    const [cy, cz, w, h, tilt] = rows[Math.round((j / n) * (rows.length - 1))]!;
    const angle = (tilt * Math.PI) / 2;
    for (let i = 0; i < detail.round; i++) {
      const a = (i / detail.round) * Math.PI * 2;
      const u = Math.sin(a) * w * k;
      const v = Math.cos(a) * h * k;
      const p = new THREE.Vector3(x0 + u + side * 0.008 * clamp(cz / 0.1), cy * k + v * Math.sin(angle), cz * k * 0.93 + v * Math.cos(angle));
      p.y = Math.max(p.y, 0.002); // flat sole
      points.push(p);
      dark.push(p.y < 0.02 ? 0.45 : 0.95);
    }
  }
  const faces: number[] = [];
  const m = detail.round;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < m; i++) {
      const a = j * m + i;
      const b = j * m + ((i + 1) % m);
      faces.push(a, a + m, b, b, a + m, b + m);
    }
  points.push(new THREE.Vector3(x0, 0.026 * k, 0.198 * k));
  dark.push(0.8);
  for (let i = 0; i < m; i++) faces.push(n * m + i, points.length - 1, n * m + ((i + 1) % m));
  t.add(points, faces, dark, { part: PART.shoe, paint: PAINT.shoe, rig: stiff(bone) });
}

function box(t: Tailor, c: [number, number, number], h: [number, number, number], part: number, bone: number): void {
  const g = new THREE.BoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2).translate(...c);
  const p = g.attributes.position!;
  t.add(Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i)), Array.from(g.index!.array), new Array<number>(p.count).fill(1), { part, paint: PAINT.shoe, rig: stiff(bone) });
  g.dispose();
}
