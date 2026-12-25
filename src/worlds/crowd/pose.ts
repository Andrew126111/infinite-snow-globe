import { clamp } from '../../core/math';

/**
 * The skeleton: thirteen bones, solved on the CPU, 300 people in well under a millisecond.
 *
 * All poses are in "body space": metres for a person 1.74 m tall, feet at y = 0, facing +z, and +x
 * is the person's left. The vertex shader scales, turns and places the result.
 *
 * In the rest pose every limb hangs straight down and no bone is turned. A bone is therefore only
 * "where is its joint now" plus "how is it turned", eight numbers, two texels.
 */
export const BONE = {
  pelvis: 0, chest: 1, head: 2,
  upperArmL: 3, foreArmL: 4, upperArmR: 5, foreArmR: 6,
  thighL: 7, shinL: 8, footL: 9, thighR: 10, shinR: 11, footR: 12,
} as const;
export const BONES = 13;
/** floats written for one person */
export const POSE_FLOATS = BONES * 8;

export const BODY = {
  height: 1.74,
  hip: 0.92, hipX: 0.092, knee: 0.5, ankle: 0.085,
  waist: 1.06, neck: 1.5,
  shoulder: 1.4, shoulderX: 0.176, elbow: 1.12, wrist: 0.865,
  /** ball of the foot and heel, measured forwards from the ankle */
  ball: 0.13, heel: -0.055,
} as const;

/** Joint positions in the rest pose, indexed by bone. */
export const REST: readonly (readonly [number, number, number])[] = [
  [0, BODY.hip, 0], [0, BODY.waist, 0], [0, BODY.neck, 0],
  [BODY.shoulderX, BODY.shoulder, 0], [BODY.shoulderX, BODY.elbow, 0], [-BODY.shoulderX, BODY.shoulder, 0], [-BODY.shoulderX, BODY.elbow, 0],
  [BODY.hipX, BODY.hip, 0], [BODY.hipX, BODY.knee, 0], [BODY.hipX, BODY.ankle, 0], [-BODY.hipX, BODY.hip, 0], [-BODY.hipX, BODY.knee, 0], [-BODY.hipX, BODY.ankle, 0],
];

/** Everything that shapes a pose. Reused every frame, so nothing is allocated. */
export interface PoseInput {
  /** pelvis: sideways shift, height, turn and tilt */
  swayX: number; hipY: number; hipYaw: number; hipRoll: number;
  /** chest relative to the world: forward lean, turn, side lean */
  lean: number; chestYaw: number; chestRoll: number;
  /** head: up is positive pitch */
  headPitch: number; headYaw: number;
  /** ankles, and how far each foot is tipped (positive = heel up) and turned */
  footL: Float64Array; footR: Float64Array;
  /** wrists, relative to the chest at rest */
  handL: Float64Array; handR: Float64Array;
}
export const poseInput = (): PoseInput => ({
  swayX: 0, hipY: 0.9, hipYaw: 0, hipRoll: 0, lean: 0, chestYaw: 0, chestRoll: 0, headPitch: 0, headYaw: 0,
  // x, y, z, tip, turn
  footL: new Float64Array([BODY.hipX, BODY.ankle, 0, 0, 0]), footR: new Float64Array([-BODY.hipX, BODY.ankle, 0, 0, 0]),
  handL: new Float64Array([0.24, 0.9, 0.03]), handR: new Float64Array([-0.24, 0.9, 0.03]),
});

/** Quaternion for "turn by yaw, then pitch, then roll" (Y * X * Z). */
function euler(out: Float32Array, o: number, pitch: number, yaw: number, roll: number): void {
  const cx = Math.cos(pitch / 2), sx = Math.sin(pitch / 2);
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2);
  const cz = Math.cos(roll / 2), sz = Math.sin(roll / 2);
  out[o] = sx * cy * cz + cx * sy * sz;
  out[o + 1] = cx * sy * cz - sx * cy * sz;
  out[o + 2] = cx * cy * sz - sx * sy * cz;
  out[o + 3] = cx * cy * cz + sx * sy * sz;
}

const r = new Float64Array(3);
/** Rotates (x, y, z) by the quaternion stored at `o`; the result is in `r`. */
function rotate(q: Float32Array, o: number, x: number, y: number, z: number): void {
  const a = q[o]!, b = q[o + 1]!, c = q[o + 2]!, w = q[o + 3]!;
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  r[0] = x + w * tx + b * tz - c * ty;
  r[1] = y + w * ty + c * tx - a * tz;
  r[2] = z + w * tz + a * ty - b * tx;
}

/** Quaternion of the frame whose y axis is (yx, yy, yz), a unit vector, and whose z axis is as close as possible to z. */
function frame(out: Float32Array, o: number, yx: number, yy: number, yz: number, zx: number, zy: number, zz: number): void {
  let xx = yy * zz - yz * zy, xy = yz * zx - yx * zz, xz = yx * zy - yy * zx;
  const n = 1 / (Math.hypot(xx, xy, xz) || 1);
  xx *= n; xy *= n; xz *= n;
  const cx = xy * yz - xz * yy, cy = xz * yx - xx * yz, cz = xx * yy - xy * yx;
  const tr = xx + yy + cz;
  let a: number, b: number, c: number, w: number;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    w = 0.25 / s; a = (yz - cy) * s; b = (cx - xz) * s; c = (xy - yx) * s;
  } else if (xx > yy && xx > cz) {
    const s = 2 * Math.sqrt(1 + xx - yy - cz);
    w = (yz - cy) / s; a = 0.25 * s; b = (yx + xy) / s; c = (cx + xz) / s;
  } else if (yy > cz) {
    const s = 2 * Math.sqrt(1 + yy - xx - cz);
    w = (cx - xz) / s; a = (yx + xy) / s; b = 0.25 * s; c = (cy + yz) / s;
  } else {
    const s = 2 * Math.sqrt(1 + cz - xx - yy);
    w = (xy - yx) / s; a = (cx + xz) / s; b = (cy + yz) / s; c = 0.25 * s;
  }
  out[o] = a; out[o + 1] = b; out[o + 2] = c; out[o + 3] = w;
}

const put = (out: Float32Array, bone: number, base: number, x: number, y: number, z: number): void => {
  const o = base + bone * 8 + 4;
  out[o] = x; out[o + 1] = y; out[o + 2] = z;
};

/** where the last solved limb really ended */
const end = new Float64Array(3);

/**
 * Two-bone reach. Root and target are known; elbow or knee sits on a circle around the line between
 * them, and `bend` says on which side. `front` is +1 when the joint bends out of the front of the
 * limb (knee) and -1 when it bends out of the back (elbow).
 */
function reach(
  out: Float32Array, base: number, upper: number, l1: number, l2: number, front: number,
  rx: number, ry: number, rz: number, tx: number, ty: number, tz: number, bx: number, by: number, bz: number,
): void {
  let dx = tx - rx, dy = ty - ry, dz = tz - rz;
  const want = Math.hypot(dx, dy, dz) || 1e-5;
  const d = clamp(want, Math.abs(l1 - l2) + 0.09, (l1 + l2) * 0.998);
  dx /= want; dy /= want; dz /= want;
  const along = (l1 * l1 + d * d - l2 * l2) / (2 * d);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const k = bx * dx + by * dy + bz * dz;
  bx -= dx * k; by -= dy * k; bz -= dz * k;
  const n = 1 / (Math.hypot(bx, by, bz) || 1);
  bx *= n; by *= n; bz *= n;
  const mx = rx + dx * along + bx * off, my = ry + dy * along + by * off, mz = rz + dz * along + bz * off;
  end[0] = rx + dx * d; end[1] = ry + dy * d; end[2] = rz + dz * d;
  put(out, upper, base, rx, ry, rz);
  frame(out, base + upper * 8, (rx - mx) / l1, (ry - my) / l1, (rz - mz) / l1, bx * front, by * front, bz * front);
  put(out, upper + 1, base, mx, my, mz);
  frame(out, base + upper * 8 + 8, (mx - end[0]!) / l2, (my - end[1]!) / l2, (mz - end[2]!) / l2, bx * front, by * front, bz * front);
}

const THIGH = BODY.hip - BODY.knee;
const SHIN = BODY.knee - BODY.ankle;
export const LEG = THIGH + SHIN;
const UPPER = BODY.shoulder - BODY.elbow;
const FORE = BODY.elbow - BODY.wrist;

/** Highest the hips can be so that this ankle is still in reach. */
export const hipLimit = (foot: Float64Array, hipX: number): number =>
  foot[1]! + Math.sqrt(Math.max(0.2, (LEG * 0.985) ** 2 - foot[2]! ** 2 - (foot[0]! - hipX) ** 2));

/** Writes one person's bones into `out` from `base` on. */
export function solvePose(p: PoseInput, out: Float32Array, base: number): void {
  // pelvis
  put(out, BONE.pelvis, base, p.swayX, p.hipY, 0);
  euler(out, base, 0, p.hipYaw, p.hipRoll);
  // legs
  for (let s = 0; s < 2; s++) {
    const foot = s ? p.footR : p.footL;
    const thigh = s ? BONE.thighR : BONE.thighL;
    rotate(out, base, s ? -BODY.hipX : BODY.hipX, 0, 0);
    // knees point forwards and a little the way the toes point
    const turn = foot[4]! * 0.6 + p.hipYaw * 0.4;
    reach(out, base, thigh, THIGH, SHIN, 1, p.swayX + r[0]!, p.hipY + r[1]!, r[2]!, foot[0]!, foot[1]!, foot[2]!, Math.sin(turn), 0.15, Math.cos(turn));
    put(out, thigh + 2, base, end[0]!, end[1]!, end[2]!);
    euler(out, base + (thigh + 2) * 8, foot[3]!, foot[4]!, 0);
  }
  // chest: stands on the pelvis
  const chest = base + 8;
  euler(out, chest, p.lean, p.chestYaw, p.chestRoll);
  rotate(out, base, 0, BODY.waist - BODY.hip, 0);
  const cx = p.swayX + r[0]!, cy = p.hipY + r[1]!, cz = r[2]!;
  put(out, BONE.chest, base, cx, cy, cz);
  // head
  rotate(out, chest, 0, BODY.neck - 0.02 - BODY.waist, 0); // sits a little into the collar
  put(out, BONE.head, base, cx + r[0]!, cy + r[1]!, cz + r[2]!);
  euler(out, base + 16, -p.headPitch, p.headYaw, p.chestRoll * 0.4);
  // arms: targets move with the chest
  for (let s = 0; s < 2; s++) {
    const hand = s ? p.handR : p.handL;
    const side = s ? -1 : 1;
    // a raised arm lifts its shoulder as well
    const lift = clamp((hand[1]! - 1.4) / 0.5) * 0.045;
    rotate(out, chest, side * (BODY.shoulderX - lift * 0.5), BODY.shoulder + lift - BODY.waist, 0);
    const sx = cx + r[0]!, sy = cy + r[1]!, sz = cz + r[2]!;
    rotate(out, chest, hand[0]!, hand[1]! - BODY.waist, hand[2]!);
    const tx = cx + r[0]!, ty = cy + r[1]!, tz = cz + r[2]!;
    // elbows point back when the hand is low, outwards and down when it is high
    const high = clamp((hand[1]! - 1.05) / 0.45);
    rotate(out, chest, side * (0.35 + high * 0.55), -0.15 - high * 0.5, -1 + high * 0.75);
    reach(out, base, s ? BONE.upperArmR : BONE.upperArmL, UPPER, FORE, -1, sx, sy, sz, tx, ty, tz, r[0]!, r[1]!, r[2]!);
  }
}

/** A point fixed to a bone (given in the rest pose), where it is now in body space. */
export function onBone(out: Float32Array, base: number, bone: number, x: number, y: number, z: number, to: Float64Array): void {
  const o = base + bone * 8;
  const h = REST[bone]!;
  rotate(out, o, x - h[0], y - h[1], z - h[2]);
  to[0] = out[o + 4]! + r[0]!;
  to[1] = out[o + 5]! + r[1]!;
  to[2] = out[o + 6]! + r[2]!;
}

/** Fraction of a full cycle (two steps) that a foot spends on the ground. */
export const STANCE = 0.62;

/**
 * Shape of one foot through a step. `phase` 0 = heel touches down, STANCE = toe leaves.
 *
 * On the ground the foot rolls: down from the heel, flat, then up over the ball. Rolling moves the
 * ankle, so the contact point is what stays still and the ankle is worked out from it.
 * Writes [ankle forward offset, ankle height, tip] into `to`.
 */
export function footRoll(phase: number, stride: number, to: Float64Array): void {
  let tip: number;
  let lift = 0;
  if (phase < STANCE) {
    const p = phase / STANCE;
    tip = -0.3 * clamp(1 - p / 0.16) + 0.72 * clamp((p - 0.62) / 0.38) ** 1.7;
  } else {
    // in the air: toe trails, then comes up for the next heel strike
    const s = (phase - STANCE) / (1 - STANCE);
    const e = s * s * (3 - 2 * s);
    tip = 0.72 + (-0.3 - 0.72) * e;
    lift = Math.sin(Math.PI * s) * 0.055 * clamp(stride / 1.1, 0.3, 1);
  }
  tip *= clamp(stride / 1.15, 0.2, 1);
  // pivot: heel while the toes are up, ball of the foot while the heel is up
  const pivot = tip < 0 ? BODY.heel : BODY.ball;
  const c = Math.cos(tip), s = Math.sin(tip);
  to[0] = pivot - pivot * c + BODY.ankle * s;
  to[1] = BODY.ankle * c + pivot * s + lift;
  to[2] = tip;
}
