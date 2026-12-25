import { clamp, damp, lerp, smoothstep } from '../../core/math';
import type { Person } from './cast';
import { BODY, footRoll, hipLimit, STANCE } from './pose';

const roll = new Float64Array(3);
const spot = new Float64Array(3);

export interface Mood {
  /** time since the last frame, only for moods that fade in and out */
  dt: number;
  time: number;
  /** what the cheer amount is at this person right now */
  cheer: number;
  calm: boolean;
  ground: (x: number, z: number) => number;
}

/** Moves a hand target towards (x, y, z) by `k`. `side` mirrors it to the right hand. */
function to(hand: Float64Array, side: number, x: number, y: number, z: number, k: number): void {
  hand[0] = lerp(hand[0]!, x * side, k);
  hand[1] = lerp(hand[1]!, y, k);
  hand[2] = lerp(hand[2]!, z, k);
}

/** Seconds a wave to the camera lasts. */
export const WAVE_SECONDS = 3.6;
/** a sparkler burns this long; then its owner needs a while to light the next */
const BURN = 38;
const PAUSE = 24;

/** Advances one person and fills in the pose for this frame. */
export function movePerson(p: Person, m: Mood): void {
  const { dt, time, calm } = m;
  const [r0, r1, r2, r3, r4] = p.r as [number, number, number, number, number];
  const pose = p.pose;
  p.greeted += dt;
  p.joy = damp(p.joy, m.cheer * smoothstep(-0.25, 0.5, p.spirit + m.cheer * 0.8 - 0.35), 2.2 + 2.5 * r3, dt);
  const joy = p.joy;

  // everyone looks up now and then; when the crowd cheers, all of them do
  const glance = smoothstep(0.35, 0.8, Math.sin(time * (0.16 + 0.1 * r0) + r1 * 40));
  p.look = damp(p.look, Math.max(joy, glance * (p.lane ? 0.25 : 0.75)), 1.6, dt);

  // slow tempo of the body, different for everyone
  const beat = time * (0.5 + 0.35 * r2) + r0 * 50;
  let swing = 0;
  let bounce = 0;
  if (p.lane) {
    swing = walk(p, m);
    pose.lean = 0.045 + 0.03 * r2 - 0.09 * p.look;
  } else {
    // standing: weight wanders from one leg to the other, feet stay where they are
    const shift = Math.sin(beat * 0.55) + 0.45 * Math.sin(beat * 1.27 + r3 * 9);
    const lean = clamp(shift * 1.1, -1, 1);
    const tempo = calm ? 3.2 : 6.6 + 2.4 * r1;
    bounce = joy * (0.5 + 0.5 * Math.sin(time * tempo + r0 * 30)) * (calm ? 0.35 : 1);
    pose.swayX = lean * 0.032;
    pose.hipY = BODY.hip * 0.985 - 0.014 * Math.abs(lean) - 0.022 * joy + bounce * 0.05;
    pose.hipRoll = lean * 0.05;
    pose.hipYaw = 0.07 * Math.sin(beat * 0.31 + 2);
    pose.lean = 0.02 + 0.06 * (r2 - 0.4) - 0.11 * p.look + 0.008 * Math.sin(beat * 2.6);
    pose.chestYaw = pose.hipYaw * 1.6 + 0.08 * Math.sin(beat * 0.43 + r4 * 8);
    pose.chestRoll = -lean * 0.035;
    const wide = 0.085 + 0.06 * r3;
    const heel = bounce * 0.32; // up on the toes at the top of each bounce
    for (let k = 0; k < 2; k++) {
      const foot = k ? pose.footR : pose.footL;
      const side = k ? -1 : 1;
      foot[0] = side * wide;
      foot[1] = BODY.ankle * Math.cos(heel) + BODY.ball * Math.sin(heel);
      foot[2] = (k ? r4 - 0.5 : 0.5 - r4) * 0.26 + BODY.ball * (1 - Math.cos(heel)) + BODY.ankle * Math.sin(heel);
      foot[3] = heel;
      foot[4] = side * (0.12 + 0.2 * r1);
    }
  }

  // head
  const wander = Math.sin(beat * 0.37 + r2 * 20) * 0.6 + Math.sin(beat * 0.83 + r4 * 30) * 0.4;
  pose.headYaw = pose.chestYaw * 0.4 + wander * (p.lane ? 0.3 : 0.5) * (1 - 0.6 * p.look);
  pose.headPitch = -0.05 + 0.05 * Math.sin(beat * 0.6 + r3 * 12) + p.look * (0.3 + 0.24 * r4);

  // hands: start from where they rest, then let each mood pull them somewhere else
  const rock = Math.sin(beat * 0.9) * 0.012;
  for (let k = 0; k < 2; k++) {
    const hand = k ? pose.handR : pose.handL;
    const side = k ? -1 : 1;
    hand[0] = side * 0.235;
    // walking: arm and leg of the same side swing against each other
    hand[1] = 0.885 + 0.035 * swing * swing;
    hand[2] = 0.045 + rock - side * swing * 0.19;
    if (p.resting === 'pockets') to(hand, side, 0.15, 1.0, 0.005, 1); // the hand itself disappears into the coat
    else if (p.resting === 'clasped') to(hand, side, 0.045, 1.13 + rock, 0.235, 1);
    // cheering: some raise both arms, some one, some clap their hands in front of them
    const eager = p.spirit * 0.75 + r3 * 0.35;
    const mine = k === 0 ? smoothstep(0.42, 0.55, eager) : smoothstep(0.18, 0.3, eager);
    const up = smoothstep(0.15, 0.75, joy) * mine;
    const pump = bounce * 0.06 + 0.03 * Math.sin(time * (calm ? 1.6 : 4 + r1 * 2) + k * 1.4 + r2 * 20);
    to(hand, side, 0.14 + 0.32 * r4, 1.62 + 0.28 * (k ? r0 : r3) + pump, 0.05 + 0.25 * r2, up);
    const clap = smoothstep(0.2, 0.6, joy) * (1 - mine) * (p.holds === 'nothing' ? 1 : 0);
    to(hand, side, 0.055 + 0.05 * Math.abs(Math.sin(time * (calm ? 2 : 6) + r0 * 9)), 1.27, 0.3, clap);
  }
  const right = pose.handR;
  if (p.holds === 'phone') {
    // read at chest height, or held up high to film when there is something to see
    const film = Math.max(p.look * 0.8, joy);
    to(right, -1, 0.07 + 0.04 * r4, 1.33 + 0.33 * film + rock, 0.23 + 0.1 * film, 1);
    if (film < 0.4 && !p.lane) pose.headPitch -= 0.28 * (1 - film / 0.4);
  }
  p.lit = damp(p.lit, sparkling(p, dt), 3, dt);
  if (p.holds === 'sparkler') {
    const high = 1.28 + 0.12 * r1 + 0.36 * joy;
    const circle = (0.03 + 0.07 * joy) * p.lit * (calm ? 0.4 : 1);
    to(right, -1, 0.27 + circle * Math.sin(time * 2.3 + r2 * 9), high + circle * Math.cos(time * 2.3 + r2 * 9), 0.27, 0.25 + 0.75 * p.lit);
  }
  // tapped: wave with the free hand
  const g = p.greeted;
  if (g < WAVE_SECONDS) {
    const k = smoothstep(0, 0.45, g) * smoothstep(WAVE_SECONDS, WAVE_SECONDS - 0.7, g);
    const free = p.holds === 'nothing';
    to(free ? right : pose.handL, free ? -1 : 1, 0.33 + 0.1 * Math.sin(g * (calm ? 4 : 9)), 1.72, 0.12, k);
    pose.headPitch = lerp(pose.headPitch, 0.02, k);
  }
}

/**
 * Places someone on their lane and both feet on the ground, from the time alone: nothing is added up
 * from frame to frame, so time can slow down, stop or jump. Returns the arm swing, -1..1.
 */
function walk(p: Person, m: Mood): number {
  const lane = p.lane!;
  const pose = p.pose;
  const walked = lane.speed * m.time;
  const along = (((p.along + walked) % lane.length) + lane.length) % lane.length;
  const cycle = (((p.phase + walked / p.stride) % 1) + 1) % 1;
  lane.sample(along, spot);
  p.x = spot[0]!;
  p.z = spot[1]!;
  p.yaw = spot[2]!;
  p.ground = m.ground(p.x, p.z);
  const s = Math.sin(p.yaw);
  const c = Math.cos(p.yaw);
  let low = 0;
  for (let k = 0; k < 2; k++) {
    const foot = k ? pose.footR : pose.footL;
    const phase = (cycle + k * 0.5) % 1;
    const side = (k ? -1 : 1) * BODY.hipX * 0.72 * p.scale;
    // Where this foot stands. While the body moves on, `along` grows and `phase * stride` grows by
    // the same amount, so the footprint is one fixed point in the WORLD. This is why feet do not
    // slide, whatever the speed or the bend of the path.
    const print = along + p.stride * (STANCE / 2 - phase);
    lane.sample(print, spot);
    let fx = spot[0]! + Math.cos(spot[2]!) * side;
    let fz = spot[1]! - Math.sin(spot[2]!) * side;
    let turn = turnBetween(p.yaw, spot[2]!);
    let fy = m.ground(fx, fz);
    if (phase >= STANCE) {
      // in the air: from the old footprint to the next, one stride ahead
      const q = (phase - STANCE) / (1 - STANCE);
      const e = q * q * (3 - 2 * q);
      lane.sample(print + p.stride, spot);
      const nx = spot[0]! + Math.cos(spot[2]!) * side;
      const nz = spot[1]! - Math.sin(spot[2]!) * side;
      fy = lerp(fy, m.ground(nx, nz), e);
      fx = lerp(fx, nx, e);
      fz = lerp(fz, nz, e);
      turn = lerp(turn, turnBetween(p.yaw, spot[2]!), e);
    }
    footRoll(phase, p.stride / p.scale, roll);
    const dx = (fx - p.x) / p.scale;
    const dz = (fz - p.z) / p.scale;
    turn += k ? -0.1 : 0.1;
    foot[0] = dx * c - dz * s + Math.sin(turn) * roll[0]!;
    foot[1] = (fy - p.ground) / p.scale + roll[1]!;
    foot[2] = dx * s + dz * c + Math.cos(turn) * roll[0]!;
    foot[3] = roll[2]!;
    foot[4] = turn;
    // Hips are as high as both legs allow. They sink in time for the leg that is about to land, not
    // only for the one that stands.
    const early = phase < STANCE ? 0 : ((1 - phase) / (1 - STANCE)) * 0.22;
    low += Math.exp(-SOFT * (hipLimit(foot, k ? -BODY.hipX : BODY.hipX) + early));
  }
  // smallest of three numbers, with the corners rounded off
  pose.hipY = -Math.log(low + Math.exp(-SOFT * BODY.hip * 0.98)) / SOFT;
  const turn = cycle * Math.PI * 2;
  const swing = Math.sin(turn + 0.95);
  pose.swayX = 0.022 * Math.sin(turn - 0.5);
  pose.hipYaw = -0.1 * swing;
  pose.hipRoll = 0.035 * Math.sin(turn - 0.5);
  pose.chestYaw = 0.09 * swing;
  pose.chestRoll = -pose.hipRoll * 0.6;
  return swing;
}
const SOFT = 90;
const turnBetween = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** A sparkler burns down, and after a while its owner lights another one. */
function sparkling(p: Person, dt: number): number {
  if (p.holds !== 'sparkler') return 0;
  p.burn += dt;
  if (p.burn > BURN + PAUSE * (0.6 + p.r[0]!)) p.burn = 0;
  return smoothstep(0, 0.6, p.burn) * smoothstep(BURN, BURN - 2, p.burn);
}
