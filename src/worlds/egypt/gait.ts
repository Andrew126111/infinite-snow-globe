/**
 * The bones and the gallop of the sand horse. Pure numbers, no graphics, so tests can check them.
 *
 * The body comes from a CC0 porcelain statue of a rearing horse. BONES says where the joints are in
 * that statue. `gallop()` says where the same joints are at any moment of a gallop. The difference
 * between the two moves every grain of sand with "its" bone.
 *
 * Horse space: x forwards, y up, z to its right, in metres of a horse 1.6 m tall at the withers.
 */
import { clamp, lerp, smoothstep } from '../../core/math';

/** statue metres to horse metres */
export const STATUE = 14.3;
type P3 = readonly [number, number, number];
/** The statue looks along -x; ours looks along +x. */
export const fromStatue = (x: number, y: number, z: number): [number, number, number] => [-x * STATUE, y * STATUE, -(z + 0.002) * STATUE];

interface Bone {
  /** start and end of the bone in the statue */
  a: P3;
  b: P3;
  /** how thick the flesh around it is, statue metres */
  r: number;
  /** bones it blends with at its joints */
  near: readonly number[];
}

export const PELVIS = 0;
export const CHEST = 1;
export const NECK = 2;
export const NAPE = 3;
export const HEAD = 4;
/** first bone of each leg: left fore, right fore, left hind, right hind */
export const LEGS = [5, 9, 13, 17] as const;
export const TAIL = 21;
export const TAIL_BONES = 5;
export const BONE_COUNT = TAIL + TAIL_BONES;

const leg = (first: number, trunk: number, joints: readonly P3[], r: readonly number[]): Bone[] =>
  [0, 1, 2, 3].map((i) => ({ a: joints[i]!, b: joints[i + 1]!, r: r[i]!, near: i === 0 ? [trunk, first + 1] : i === 3 ? [first + 2] : [first + i - 1, first + i + 1] }));
// the statue's left hind leg is wrapped in its tail, so the right one is used twice, mirrored
const HIND: readonly P3[] = [[0.045, 0.092, -0.012], [0.017, 0.078, -0.014], [0.028, 0.0445, -0.006], [0.0, 0.0358, -0.0125], [-0.008, 0.0225, -0.0145]];
const mirrored = (p: P3): P3 => [p[0], p[1], -0.004 - p[2]];

export const BONES: readonly Bone[] = [
  { a: [0.052, 0.088, -0.002], b: [0.025, 0.1, -0.002], r: 0.02, near: [CHEST, 13, 17] },
  { a: [0.025, 0.1, -0.002], b: [-0.018, 0.128, -0.002], r: 0.021, near: [PELVIS, NECK, 5, 9] },
  { a: [-0.012, 0.14, -0.004], b: [-0.014, 0.168, 0.002], r: 0.014, near: [CHEST, NAPE] },
  { a: [-0.014, 0.168, 0.002], b: [-0.023, 0.191, 0.012], r: 0.011, near: [NECK, HEAD] },
  { a: [-0.026, 0.19, 0.015], b: [-0.056, 0.174, 0.012], r: 0.009, near: [NAPE] },
  ...leg(5, CHEST, [[-0.012, 0.142, 0.014], [-0.032, 0.125, 0.015], [-0.056, 0.137, 0.0205], [-0.068, 0.1135, 0.021], [-0.066, 0.1, 0.02]], [0.013, 0.007, 0.004, 0.005]),
  ...leg(9, CHEST, [[-0.012, 0.142, -0.016], [-0.031, 0.127, -0.014], [-0.055, 0.148, -0.013], [-0.0778, 0.1365, -0.0105], [-0.0805, 0.123, -0.0085]], [0.013, 0.007, 0.004, 0.005]),
  ...leg(13, PELVIS, HIND.map(mirrored), [0.016, 0.009, 0.0045, 0.005]),
  ...leg(17, PELVIS, HIND, [0.016, 0.009, 0.0045, 0.005]),
];

/** Length of a bone in horse metres, seen from the side. */
const lengthOf = (i: number): number => Math.hypot(BONES[i]!.b[0] - BONES[i]!.a[0], BONES[i]!.b[1] - BONES[i]!.a[1]) * STATUE;
const angleOf = (i: number): number => Math.atan2(BONES[i]!.b[1] - BONES[i]!.a[1], -(BONES[i]!.b[0] - BONES[i]!.a[0]));
const BIND = BONES.map((b, i) => ({ x: -b.a[0] * STATUE, y: b.a[1] * STATUE, angle: angleOf(i), length: lengthOf(i) }));

/** metres one stride covers, and the part of it each foot spends on the ground */
export const STRIDE = 5.4;
export const DUTY = 0.22;
/** Moment each foot lands, as a part of the stride: hind, hind, fore, fore, then all four in the air. */
export const LANDS = { leftHind: 0, rightHind: 0.11, leftFore: 0.32, rightFore: 0.46 } as const;
const PHASES = [LANDS.leftFore, LANDS.rightFore, LANDS.leftHind, LANDS.rightHind];

/** One bone at one moment: where it starts and which way it points, seen from the side. */
export interface Joint {
  x: number;
  y: number;
  angle: number;
}
const D = Math.PI / 180;
const wave = (phase: number, peak: number): number => Math.cos((phase - peak) * Math.PI * 2);
const end = (j: Joint, length: number): { x: number; y: number } => ({ x: j.x + Math.cos(j.angle) * length, y: j.y + Math.sin(j.angle) * length });

/** A point that is fixed to one bone in the statue, carried along by that bone. */
function carried(bone: number, pose: Joint, p: { x: number; y: number }): { x: number; y: number } {
  const b = BIND[bone]!;
  const turn = pose.angle - b.angle;
  const dx = p.x - b.x;
  const dy = p.y - b.y;
  return { x: pose.x + dx * Math.cos(turn) - dy * Math.sin(turn), y: pose.y + dx * Math.sin(turn) + dy * Math.cos(turn) };
}

/**
 * Where a hoof is, compared with the point below its shoulder or hip.
 * On the ground it moves backwards exactly as fast as the horse moves forwards, so it never slides.
 */
export function hoof(phase: number, lift: number, reach: number): { x: number; y: number; stance: number; swing: number } {
  const p = phase - Math.floor(phase);
  const back = reach - STRIDE * DUTY;
  if (p < DUTY) return { x: reach - STRIDE * p, y: 0, stance: p / DUTY, swing: 0 };
  const s = (p - DUTY) / (1 - DUTY);
  // it leaves and arrives with some of the ground's speed: that is the paw-like curl of a real gallop
  const m = -STRIDE * (1 - DUTY) * 0.55;
  const s2 = s * s;
  const s3 = s2 * s;
  const x = (2 * s3 - 3 * s2 + 1) * back + (s3 - 2 * s2 + s) * m + (-2 * s3 + 3 * s2) * reach + (s3 - s2) * m;
  return { x, y: lift * Math.sin(Math.PI * s ** 0.85) ** 1.5, stance: -1, swing: s };
}

/** Every joint at a moment of the stride, 0..1. */
export function gallop(phase: number): Joint[] {
  const out: Joint[] = [];
  // The back rocks: front up while the hind legs push, front down over the fore legs. It bends when all legs gather.
  const pitch = 8 * wave(phase, 0.12);
  const flex = 7 * wave(phase, 0.93);
  const loin = { x: 0, y: 1.15 + 0.045 * wave(phase, 0.9) };
  out[CHEST] = { ...loin, angle: (0.5 + pitch - flex * 0.35) * D };
  const croup = (pitch * 0.55 + flex) * D;
  const pelvisLength = BIND[PELVIS]!.length;
  out[PELVIS] = { x: loin.x - Math.cos(croup) * pelvisLength, y: loin.y - Math.sin(croup) * pelvisLength, angle: croup };
  // the neck stretches down and forward as the fore legs land, and comes back up
  const nod = 7 * wave(phase, 0.98);
  const base = carried(CHEST, out[CHEST], BIND[NECK]!);
  out[NECK] = { ...base, angle: (38 + nod) * D };
  out[NAPE] = { ...end(out[NECK], BIND[NECK]!.length), angle: (28 + nod * 1.3) * D };
  const skull = carried(NAPE, out[NAPE], BIND[HEAD]!);
  out[HEAD] = { ...skull, angle: (-35 + nod * 0.7) * D };

  LEGS.forEach((first, i) => {
    const fore = i < 2;
    const trunk = fore ? CHEST : PELVIS;
    const top = carried(trunk, out[trunk]!, BIND[first]!);
    const h = hoof(phase - PHASES[i]!, fore ? 0.62 : 0.5, fore ? 0.6 : 0.8);
    const swingOut = h.swing > 0 ? Math.sin(Math.PI * h.swing) : 0;
    const foot = { x: (fore ? 0.6 : -0.42) + h.x, y: h.y };
    if (fore && h.stance >= 0) {
      // a horse has no collarbone: the shoulder blade slides down and along the ribs while the leg carries
      const load = Math.sin(Math.PI * h.stance);
      top.y -= 0.05 + 0.05 * load;
      top.x += 0.1 * h.x;
    } else if (fore) {
      const settle = Math.max(1 - h.swing * 6, 1 - (1 - h.swing) * 6, 0);
      top.y -= 0.05 * settle;
      top.x += 0.1 * h.x * settle;
    }
    const upper: Joint = { ...top, angle: (fore ? -78 + 24 * clamp(h.x, -1, 1) + 10 * swingOut : -60 + 20 * clamp(h.x, -1, 1) + 16 * swingOut) * D };
    const elbow = end(upper, BIND[first]!.length);
    // the last joint: springy under load, rolls over the toe, folds up in the air, reaches again
    let toe: number;
    if (h.stance >= 0) toe = lerp(-52, fore ? -82 : -78, smoothstep(0.45, 1, h.stance));
    else toe = lerp(lerp(fore ? -82 : -78, fore ? -205 : -170, smoothstep(0, 0.3, h.swing)), -52, smoothstep(0.42, 0.95, h.swing));
    toe *= D;
    const l3 = BIND[first + 3]!.length;
    const fetlock = { x: foot.x - Math.cos(toe) * l3, y: foot.y - Math.sin(toe) * l3 };
    // two bones left between two known points: the law of cosines gives the bend
    const l1 = BIND[first + 1]!.length;
    const l2 = BIND[first + 2]!.length;
    const dx = fetlock.x - elbow.x;
    const dy = fetlock.y - elbow.y;
    const d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.002);
    const bend = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
    const lower: Joint = { ...elbow, angle: Math.atan2(dy, dx) + (fore ? bend : -bend) }; // knees point forwards, hocks backwards
    const knee = end(lower, l1);
    const cannon: Joint = { ...knee, angle: Math.atan2(fetlock.y - knee.y, fetlock.x - knee.x) };
    out[first] = upper;
    out[first + 1] = lower;
    out[first + 2] = cannon;
    out[first + 3] = { ...end(cannon, l2), angle: toe };
  });

  // The tail streams behind and waves; its bones are bound lying straight back from the dock.
  let at = carried(PELVIS, out[PELVIS], { x: -0.063 * STATUE, y: 0.094 * STATUE });
  for (let i = 0; i < TAIL_BONES; i++) {
    const angle = (180 - 16 + i * 9 + 9 * Math.sin((phase - i * 0.13) * Math.PI * 2)) * D;
    out[TAIL + i] = { ...at, angle };
    at = end(out[TAIL + i]!, TAIL_STEP);
  }
  return out;
}
/** length of one tail bone, metres */
export const TAIL_STEP = 0.24;

/**
 * What the shader needs for one bone: a turn (cos, sin) and a shift (x, y).
 * point = turn * statue point + shift.
 */
export function carrier(bone: number, j: Joint): [number, number, number, number] {
  const b = bone >= TAIL ? { x: -(bone - TAIL) * TAIL_STEP, y: 0, angle: Math.PI } : BIND[bone]!;
  const c = Math.cos(j.angle - b.angle);
  const s = Math.sin(j.angle - b.angle);
  return [c, s, j.x - (c * b.x - s * b.y), j.y - (s * b.x + c * b.y)];
}

export interface Hold {
  bone: number;
  other: number;
  /** share of `other`, 0..0.5 */
  mix: number;
}

/** Which bones hold a point of the statue. Points near a joint belong to both bones, so the skin bends softly. */
export function hold(x: number, y: number, z: number): Hold {
  const far = BONES.map((b, i) => {
    // limbs only claim their own side
    if (i >= 5 && Math.sign(b.a[2] + 0.002) !== Math.sign(z + 0.002)) return 99;
    const bx = b.b[0] - b.a[0];
    const by = b.b[1] - b.a[1];
    const bz = b.b[2] - b.a[2];
    const px = x - b.a[0];
    const py = y - b.a[1];
    const pz = z - b.a[2];
    const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
    return Math.hypot(px - bx * h, py - by * h, pz - bz * h) / b.r;
  });
  let bone = 0;
  for (let i = 1; i < far.length; i++) if (far[i]! < far[bone]!) bone = i;
  let other = BONES[bone]!.near[0]!;
  for (const n of BONES[bone]!.near) if (far[n]! < far[other]!) other = n;
  const near = far[bone]! ** 5;
  const next = far[other]! ** 5;
  return { bone, other, mix: clamp(near / (near + next + 1e-9), 0, 0.5) };
}

/** Points of the statue that are not horse: the plinth, and the tail that is stuck to it. */
export function keep(x: number, y: number, z: number): boolean {
  if (y < 0.0205) return false;
  if (x > 0.0635 && y < 0.098) return false;
  if (y < 0.083 && x > 0.058) return false;
  if (y < 0.066 && z > -0.002) return false; // left hind leg and tail: replaced by the mirrored right leg
  if (y < 0.062 && x > 0.034) return false;
  return true;
}
/** The part of the right hind leg that is copied to the left. */
export const isCopied = (_x: number, y: number, z: number): boolean => y < 0.066 && z <= -0.002;
export const copied = (x: number, y: number, z: number): [number, number, number] => [x, y, -0.004 - z];
