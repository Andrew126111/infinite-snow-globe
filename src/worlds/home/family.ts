import * as THREE from 'three/webgpu';
import { clamp, damp, lerp, smoothstep } from '../../core/math';
import { type N, abs, attribute, float, floor, sin, step, varying } from '../../core/tsl';
import { G, type Rooms } from './house';
import { KIND, Maker, type Paint } from './maker';
import type { HomeSpace, Room } from './space';
import { glass, hat, type V3 } from './things';

/**
 * The people of this house. You come close to them, so they are not the figures of the crowds outside but toys,
 * like everything in a snow globe: round wooden heads, dots for eyes, a painted smile, knitted clothes.
 */
type Hair = 'short' | 'long' | 'bun' | 'tails' | 'thin' | 'curls';
type Arm = 'down' | 'toast' | 'wave' | 'table' | 'around' | 'lap' | 'shoulder';
export interface Relative {
  room: 'hall' | 'living' | 'kitchen';
  x: number; z: number;
  /** where the body faces: 0 = +z, a quarter turn = +x */
  yaw: number;
  /** what they look at when they do not look at you */
  look: readonly [number, number];
  /** size compared with other grown-ups or other children */
  scale: number;
  child?: boolean;
  /** height of the seat over the floor, metres, for those who sit */
  seat?: number;
  /** left and right */
  arms: readonly [Arm, Arm];
  hat?: number;
  hair: Hair; hairColour: number; skin: number;
  /** dots, or closed with laughing */
  eyes: 'dots' | 'happy';
  mouth: 'smile' | 'laugh';
  beard?: boolean; spectacles?: boolean;
  top: number; trim: number; legs: number;
  skirt?: boolean;
}
const E = Math.PI / 2;
/** Everybody who is up. The last one is the traveller, in the chair that was kept free, still in their winter coat. */
export const FAMILY: readonly Relative[] = [
  { room: 'hall', x: -13.68, z: -2.42, yaw: E - 0.1, look: [-13.7, -1.8], scale: 0.97, arms: ['down', 'wave'], hat: 0, hair: 'long', hairColour: 0x4a2c1a, skin: 0xe0ac86, eyes: 'dots', mouth: 'smile', top: 0xa63a2a, trim: 0xe6d9bd, legs: 0x2b3448, skirt: true },
  { room: 'hall', x: -13.76, z: -1.86, yaw: E - 0.05, look: [-13.6, -2.4], scale: 1.0, child: true, arms: ['down', 'down'], hat: 3, hair: 'short', hairColour: 0x4a2c1a, skin: 0xe0ac86, eyes: 'dots', mouth: 'laugh', top: 0xd0a03c, trim: 0x34568a, legs: 0x3a4a5c },
  { room: 'living', x: -10.36, z: 2.12, yaw: E + 0.2, look: [-4, 0.4], scale: 1.0, arms: ['wave', 'down'], hair: 'short', hairColour: 0x1c1310, skin: 0x9a6442, eyes: 'dots', mouth: 'smile', top: 0x2f6a58, trim: 0xd8cdb4, legs: 0x4a3a2c },
  { room: 'living', x: -12.42, z: 3.24, yaw: Math.PI + 0.05, look: [-12.0, 2.9], scale: 0.97, seat: 0.5, arms: ['lap', 'around'], hair: 'curls', hairColour: 0x1c1310, skin: 0x9a6442, eyes: 'happy', mouth: 'smile', top: 0x4f7088, trim: 0xe0d4b8, legs: 0x3a4a5c },
  { room: 'living', x: -12.08, z: 3.2, yaw: Math.PI + 0.12, look: [-10.72, 1.35], scale: 0.95, child: true, seat: 0.5, arms: ['lap', 'lap'], hat: 4, hair: 'tails', hairColour: 0x1c1310, skin: 0xa87150, eyes: 'dots', mouth: 'laugh', top: 0xb84a34, trim: 0xe6d9bd, legs: 0x4a4650 },
  { room: 'kitchen', x: -17.5, z: 1.86, yaw: E + 0.05, look: [-15.98, 2.35], scale: 1.0, seat: 0.47, arms: ['table', 'toast'], hat: 0, hair: 'thin', hairColour: 0xd8d2c6, skin: 0xe8bd9c, eyes: 'happy', mouth: 'smile', beard: true, top: 0x55694e, trim: 0xd8cdb4, legs: 0x3a322a },
  { room: 'kitchen', x: -16.84, z: 2.46, yaw: Math.PI - 0.1, look: [-16.4, 1.68], scale: 1.0, child: true, seat: 0.56, arms: ['table', 'table'], hat: 2, hair: 'tails', hairColour: 0xa8763c, skin: 0xe8bd9c, eyes: 'dots', mouth: 'laugh', top: 0xc87a8a, trim: 0xf0e4cc, legs: 0x34568a },
  { room: 'kitchen', x: -17.16, z: 2.9, yaw: Math.PI - 0.55, look: [-16.45, 2.8], scale: 1.05, arms: ['down', 'toast'], hat: 3, hair: 'short', hairColour: 0x7a3c1e, skin: 0xe8bd9c, eyes: 'dots', mouth: 'smile', top: 0x3a5a80, trim: 0xe0d4b8, legs: 0x2e2a28 },
  { room: 'kitchen', x: -16.42, z: 2.84, yaw: Math.PI + 0.2, look: [-17.5, 1.9], scale: 0.95, arms: ['down', 'toast'], hat: 4, hair: 'long', hairColour: 0x22160f, skin: 0xc98f66, eyes: 'happy', mouth: 'smile', top: 0x8a2c40, trim: 0xe6c9a0, legs: 0x3a2a30, skirt: true },
  { room: 'kitchen', x: -16.0, z: 2.49, yaw: Math.PI + 0.15, look: [-17.5, 1.86], scale: 0.92, seat: 0.47, arms: ['toast', 'table'], hat: 1, hair: 'bun', hairColour: 0xcfcac0, skin: 0xe8bd9c, eyes: 'dots', mouth: 'smile', spectacles: true, top: 0x8a82a8, trim: 0xe6d9bd, legs: 0x4a4450 },
  { room: 'kitchen', x: -16.92, z: 1.06, yaw: 0.95, look: [-16.4, 2.2], scale: 1.0, seat: 0.47, arms: ['toast', 'table'], hat: 1, hair: 'short', hairColour: 0x2a1a12, skin: 0xc08a62, eyes: 'happy', mouth: 'laugh', top: 0x23262f, trim: 0xb01a14, legs: 0x1c1e26 },
];

/** Measures of the toy, metres: a child is not a small grown-up. */
const GROWN = { hip: 0.82, waist: 0.98, shoulder: 1.33, wide: 0.155, head: 1.585, r: 0.132, thigh: 0.4, upper: 0.265, fore: 0.25, fat: 1 };
const SMALL = { hip: 0.4, waist: 0.5, shoulder: 0.715, wide: 0.105, head: 0.925, r: 0.138, thigh: 0.2, upper: 0.155, fore: 0.15, fat: 0.72 };
const TABLE_TOP = 0.79;

const v3 = (a: V3): THREE.Vector3 => new THREE.Vector3(...a);
/** A soft limb through some points, thinner towards its end. */
function limb(k: Maker, paint: Paint, points: readonly THREE.Vector3[], radii: readonly number[], steps = 22, round = 14): void {
  const curve = new THREE.CatmullRomCurve3([...points], false, 'centripetal');
  const g = new THREE.TubeGeometry(curve, steps, 1, round);
  const p = g.attributes.position!, c = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, c);
    const f = (i / steps) * (radii.length - 1), a = Math.min(radii.length - 2, Math.floor(f)), r = lerp(radii[a]!, radii[a + 1]!, f - a);
    for (let j = 0; j <= round; j++) {
      const n = i * (round + 1) + j;
      o.fromBufferAttribute(p, n).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(n, o.x, o.y, o.z);
    }
  }
  k.add(g, paint);
  k.ball(paint, radii[0]!, points[0]!.x, points[0]!.y, points[0]!.z, [1, 1, 1], round);
  const end = points[points.length - 1]!, last = radii[radii.length - 1]!;
  k.ball(paint, last, end.x, end.y, end.z, [1, 1, 1], round);
}
/** Where the elbow is, for a hand that has to be somewhere. */
function elbow(from: THREE.Vector3, hand: THREE.Vector3, a: number, b: number, bend: V3): THREE.Vector3 {
  const d = hand.clone().sub(from), long = Math.min(d.length(), (a + b) * 0.985);
  d.normalize();
  hand.copy(from).addScaledVector(d, long);
  const along = (a * a + long * long - b * b) / (2 * long), off = Math.sqrt(Math.max(0, a * a - along * along));
  const side = v3(bend);
  side.addScaledVector(d, -side.dot(d)).normalize();
  return from.clone().addScaledVector(d, along).addScaledVector(side, off);
}

/** A ball whose surface is moved in and out: hair, beards. `f` gives the radius for a direction: turn from the front, height, both in radians. */
function shell(k: Maker, paint: Paint, squash: V3, f: (turn: number, up: number) => number, nu = 44, nv = 30): void {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const turn = -(p.getX(i) + 0.5) * Math.PI * 2 + Math.PI, up = p.getY(i) * Math.PI, r = f(turn, up);
    p.setXYZ(i, Math.sin(turn) * Math.cos(up) * r * squash[0], Math.sin(up) * r * squash[1], Math.cos(turn) * Math.cos(up) * r * squash[2]);
  }
  g.computeVertexNormals();
  // the seam runs down the back of the head: both sides of it get the same normal
  const n = g.attributes.normal!, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) {
    const [l, r] = [j * (nu + 1), j * (nu + 1) + nu];
    a.fromBufferAttribute(n, l).add(b.fromBufferAttribute(n, r)).normalize();
    n.setXYZ(l, a.x, a.y, a.z);
    n.setXYZ(r, a.x, a.y, a.z);
  }
  k.add(g, paint);
}

const mixed = (a: number, b: number, t: number): number => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

/** The head, its middle at 0, looking at +z. */
function headOf(k: Maker, p: Relative, r: number): void {
  const skin: Paint = { c: p.skin, rough: 0.62 }, hair: Paint = { c: p.hairColour, rough: 0.8 };
  const line: Paint = { c: 0x1d1412, rough: 0.35 }, lip: Paint = { c: mixed(p.skin, 0x8c2418, 0.78), rough: 0.5 };
  const S: V3 = [0.98, 1.05, 0.97];
  /** a place on the face */
  const on = (turn: number, up: number, out = 1): V3 => [Math.sin(turn) * Math.cos(up) * r * out * S[0], Math.sin(up) * r * out * S[1], Math.cos(turn) * Math.cos(up) * r * out * S[2]];
  const stroke = (paint: Paint, thick: number, f: (u: number) => readonly [number, number], out = 1.004): void => {
    limb(k, paint, Array.from({ length: 9 }, (_, i) => v3(on(...f(i / 4 - 1), out))), [thick * 0.7, thick, thick, thick * 0.7], 16, 7);
  };
  const patch = (paint: Paint, turn: number, up: number, a: number, b: number, out: number): void => void k.sheet(paint, 18, 5, (u, v) => on(turn + Math.cos(u * Math.PI * 2) * a * v, up + Math.sin(u * Math.PI * 2) * b * v, out));
  shell(k, skin, S, () => r);
  patch({ c: mixed(p.skin, 0xd8513a, 0.3), rough: 0.8 }, 0.62, -0.24, 0.17, 0.13, 1.006);
  patch({ c: mixed(p.skin, 0xd8513a, 0.3), rough: 0.8 }, -0.62, -0.24, 0.17, 0.13, 1.006);
  k.ball({ c: mixed(p.skin, 0xd8513a, 0.16), rough: 0.6 }, r * 0.125, ...on(0, -0.13, 1.03), [1, 0.9, 0.9], 14);
  for (const s of [-1, 1]) {
    k.ball(skin, r * 0.2, ...on(s * 1.52, -0.07, 1.0), [0.5, 1.05, 0.85], 12);
    if (p.eyes === 'dots') {
      k.ball(line, r * 0.095, ...on(s * 0.36, 0.06, 0.985), [0.85, 1.15, 0.5], 14);
      k.ball({ c: 0xffffff, glow: 0.5 }, r * 0.026, ...on(s * 0.36 + 0.03, 0.1, 1.035), [1, 1, 1], 7);
    } else stroke(line, r * 0.032, (u) => [s * 0.37 + u * 0.13, 0.02 + 0.1 * (1 - u * u)]);
    stroke({ c: mixed(p.hairColour, 0x3a2418, 0.35), rough: 0.8 }, r * 0.03, (u) => [s * 0.38 + u * 0.13, 0.32 + 0.045 * (1 - u * u) - s * u * 0.02]);
  }
  if (p.mouth === 'smile') stroke(lip, r * 0.034, (u) => [u * 0.36, -0.52 + 0.15 * u * u]);
  else {
    k.sheet({ c: 0x7a1f1a, rough: 0.6 }, 16, 5, (u, v) => { const x = u * 2 - 1; return on(x * 0.32, -0.36 - v * 0.24 * Math.sqrt(Math.max(0, 1 - x * x)), 1.008); });
    k.sheet({ c: 0xd8685a, rough: 0.6 }, 12, 3, (u, v) => { const x = u * 2 - 1; return on(x * 0.17, -0.595 + v * 0.09 * (1 - x * x) + 0.03 * x * x, 1.013); });
  }
  if (p.spectacles) {
    for (const s of [-1, 1]) k.add(new THREE.TorusGeometry(r * 0.25, r * 0.022, 7, 26), { c: 0x8a5a2a, rough: 0.35, metal: 0.4 }, ...on(s * 0.38, 0.03, 1.08), [0, s * 0.3, 0]);
    stroke({ c: 0x8a5a2a, rough: 0.35 }, r * 0.022, (u) => [u * 0.14, 0.07], 1.11);
  }

  // hair grows above a line: over the forehead, in front of the ears, down to the neck
  const low = p.hair === 'long' || p.hair === 'curls' ? -0.85 : -0.62;
  const edge = (turn: number): number => {
    const a = Math.abs(turn);
    const front = p.hair === 'thin' ? 1.15 : 0.6 + 0.12 * Math.cos((turn - 0.35) * 2.2);
    return lerp(lerp(front, 0.1, smoothstep(0.75, 1.25, a)), low, smoothstep(1.6, 2.2, a));
  };
  shell(k, hair, S, (turn, up) => {
    const there = smoothstep(-0.03, 0.12, up - edge(turn));
    const wave = p.hair === 'curls' ? 0.045 * Math.sin(turn * 9) * Math.sin(up * 9) * Math.cos(up) + 0.06 : 0.008 * Math.sin(turn * 14 + up * 3) * Math.cos(up);
    return r * lerp(0.955, 1.085 + wave, there);
  }, 60, 34);
  if (p.hair === 'long') {
    // a bob to the shoulders, turned in at the ends
    k.ball(hair, r, 0, -r * 0.4, -r * 0.3, [1.08, 1.06, 0.84], 26);
    for (const s of [-1, 1]) limb(k, hair, [v3(on(s * 1.35, 0.3, 1.02)), v3([s * r * 0.98, -r * 0.35, -r * 0.02]), v3([s * r * 0.84, -r * 1.02, -r * 0.1])], [r * 0.2, r * 0.3, r * 0.26], 14, 12);
  } else if (p.hair === 'curls') {
    for (let i = 0; i < 26; i++) { const a = 1.25 + (i / 25) * (Math.PI * 2 - 2.5), u = 0.35 - (i % 3) * 0.42; k.ball(hair, r * 0.27, ...on(a, u, 1.08), [1, 1, 1], 11); }
  } else if (p.hair === 'bun') k.ball(hair, r * 0.44, 0, r * 0.62, -r * 0.98, [1, 0.95, 0.9], 18).add(new THREE.TorusGeometry(r * 0.3, r * 0.05, 7, 20), { c: 0x8c2c24, rough: 0.8 }, 0, r * 0.52, -r * 0.72, [0.6, 0, 0]);
  else if (p.hair === 'tails') for (const s of [-1, 1]) {
    k.ball({ c: p.trim, rough: 0.8 }, r * 0.15, ...on(s * 1.85, 0.05, 1.13), [1, 1, 1], 10);
    limb(k, hair, [v3(on(s * 1.85, 0.02, 1.22)), v3([s * r * 1.42, -r * 0.35, -r * 0.34]), v3([s * r * 1.32, -r * 0.92, -r * 0.24])], [r * 0.17, r * 0.24, r * 0.07], 14, 12);
  }
  if (p.beard) {
    shell(k, hair, S, (turn, up) => {
      const a = Math.abs(turn), top = lerp(-0.72, 0.0, smoothstep(0.25, 1.15, a));
      return r * lerp(0.95, 1.13 + 0.012 * Math.sin(turn * 13), smoothstep(0.02, -0.14, up - top) * smoothstep(1.62, 1.35, a));
    }, 60, 34);
    for (const s of [-1, 1]) limb(k, hair, [v3(on(0, -0.32, 1.05)), v3(on(s * 0.2, -0.33, 1.07)), v3(on(s * 0.42, -0.42, 1.03))], [r * 0.09, r * 0.1, r * 0.03], 10, 9);
  }
  if (p.hat !== undefined) k.group(0.01, r * 0.98, -r * 0.1, [-0.1, 0, p.x * 7 % 0.2 - 0.05], () => hat(k, 0, 0, 0, p.hat!), 0.95);
}

/** Body, moving arm and head of one person, all in metres, feet at 0. */
function partsOf(p: Relative): { body: Maker; arm: Maker; head: Maker; pivot: THREE.Vector3; neck: number; lift: number; moving: 0 | 1 } {
  const M = p.child ? SMALL : GROWN, f = M.fat;
  const body = new Maker(), arm = new Maker(), head = new Maker();
  const wool: Paint = { c: p.top, rough: 0.95, kind: 'knit' }, trim: Paint = { c: p.trim, rough: 0.95, kind: 'knit' }, cloth: Paint = { c: p.legs, rough: 0.9 }, skin: Paint = { c: p.skin, rough: 0.62 };
  const lift = p.seat === undefined ? 0 : p.seat / p.scale + 0.085 * f - M.hip;
  const turned = (paint: Paint, points: readonly (readonly [number, number])[]): void => void body.add(new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a * f, b)), 32).scale(1, 1, 0.76), paint);
  const top = M.shoulder;
  // jumper: a soft barrel with a ribbed edge, a broad band of another colour and a rolled collar
  const [y0, y1] = [M.hip - 0.02 * f, M.waist];
  turned(wool, [[0.02, y0 + 0.02], [0.15, y0 + 0.02], [0.168, y0 + 0.07 * f], [0.162, y1], [0.17, lerp(y1, top, 0.45)], [0.17, lerp(y1, top, 0.75)], [0.158, top - 0.015 * f], [0.118, top + 0.035 * f], [0.08, top + 0.065 * f], [0.04, top + 0.08 * f]]);
  turned(trim, [[0.1, y0 - 0.005], [0.158, y0], [0.17, y0 + 0.025 * f], [0.166, y0 + 0.05 * f]]);
  // round shoulders that run into the sleeves
  body.ball(wool, 0.1 * f, 0, top - 0.055 * f, 0, [(M.wide / f + 0.03) / 0.1, 0.66, 0.72], 26);
  if (p.hair === 'bun' || p.hair === 'thin') {
    // a cardigan
    const at = (u: number, out: number): THREE.Vector3 => {
      const y = lerp(y0 + 0.01, top + 0.02, u), r = u < 0.18 ? lerp(0.17, 0.164, u / 0.18) : u < 0.8 ? 0.17 : lerp(0.17, 0.128, ((u - 0.8) / 0.2) ** 1.6);
      return new THREE.Vector3(0, y, r * 0.76 * f + out);
    };
    body.sheet(trim, 2, 24, (u, v) => { const q = at(v, 0.005); return [(u - 0.5) * 0.034, q.y, q.z]; });
    for (let i = 0; i < 5; i++) { const q = at(0.1 + i * 0.19, 0.007); body.ball({ c: 0x5a3a24, rough: 0.4 }, 0.011, 0, q.y, q.z, [1, 1, 0.5], 10); }
  } else if (p.hair !== 'long') {
    const band = lerp(y1, top, 0.55);
    turned(trim, [[0.166, band - 0.028], [0.1745, band - 0.02], [0.1745, band + 0.02], [0.166, band + 0.028]]);
  }
  body.turned(trim, [[0.052 * f, top + 0.04 * f], [0.078 * f, top + 0.05 * f], [0.074 * f, top + 0.095 * f], [0.05 * f, top + 0.1 * f]], 0, 0, 0, 22);
  body.bar(skin, [0, top, 0], [0, M.head - lift * 0, 0.005], 0.046 * f, 0.044 * f, 14);
  if (p.skirt) turned(cloth, [[0.15, M.hip + 0.03], [0.185, M.hip - 0.08], [0.235, M.hip - 0.34], [0.23, M.hip - 0.36], [0.15, M.hip - 0.3]]);
  const shoe: Paint = { c: p.child ? 0x7a3a2c : 0x3a281c, rough: 0.6 };
  for (const s of [-1, 1]) {
    const x = s * 0.08 * f, hip = new THREE.Vector3(x, M.hip + 0.03, 0);
    let foot: V3;
    if (p.seat === undefined) {
      foot = [s * 0.1 * f, 0.07, s * 0.015];
      limb(body, p.skirt ? { c: 0x3a3436, rough: 0.9 } : cloth, [hip, new THREE.Vector3(s * 0.09 * f, M.hip * 0.55, 0.012), v3(foot)], [0.082 * f, 0.07 * f, 0.052 * f]);
    } else {
      const ankle = p.child ? Math.max(0.07 - lift, M.hip - M.thigh) : 0.07 - lift;
      foot = [s * 0.1 * f, ankle, M.thigh * 1.02];
      limb(body, cloth, [hip, new THREE.Vector3(s * 0.095 * f, M.hip + 0.025, M.thigh * 0.62), new THREE.Vector3(s * 0.1 * f, M.hip - 0.035, M.thigh * 0.98), new THREE.Vector3(s * 0.1 * f, (M.hip + ankle) / 2, M.thigh * 1.02), v3(foot)], [0.085 * f, 0.08 * f, 0.07 * f, 0.06 * f, 0.05 * f], 30);
    }
    body.ball(shoe, 0.055 * f, foot[0], foot[1] - 0.022 * f, foot[2] + 0.045 * f, [0.95, 0.75, 1.75], 16);
  }

  // arms: one of them moves, from its shoulder, or from the elbow when it waves
  const moving: 0 | 1 = p.arms[0] === 'toast' || p.arms[0] === 'wave' ? 0 : 1;
  let pivot = new THREE.Vector3();
  p.arms.forEach((doing, n) => {
    const s = n ? -1 : 1, from = new THREE.Vector3(s * (M.wide + 0.004), top - 0.058 * f, 0);
    const up = (TABLE_TOP + 0.02) / p.scale - lift;
    const [to, bend]: [V3, V3] = {
      down: [[s * 0.225 * f, M.hip + 0.02, 0.07 * f], [s * 0.4, 0, -1]] as [V3, V3],
      toast: [[s * 0.13 * f, top - 0.045 * f, 0.31 * f], [s * 0.55, -1, -0.1]] as [V3, V3],
      wave: [[s * 0.36 * f, top + 0.09 * f, 0.13 * f], [s * 0.5, -1, 0]] as [V3, V3],
      table: [[s * 0.13 * f, Math.min(up, top - 0.05), 0.33 * (p.child ? 0.85 : 1)], [s * 0.8, -0.6, -0.3]] as [V3, V3],
      around: [[s * 0.505, top - 0.2, 0.035], [s * 0.1, 0.15, -1]] as [V3, V3],
      lap: [[s * 0.07 * f, M.hip + 0.13 * f, 0.24 * f], [s * 0.8, -0.3, -0.5]] as [V3, V3],
      shoulder: [[s * 0.4, top - 0.02, 0.1], [s * 0.2, -1, -0.4]] as [V3, V3],
    }[doing];
    const hand = v3(to), bent = elbow(from, hand, M.upper, M.fore, bend);
    const dir = hand.clone().sub(bent).normalize();
    const wrist = hand.clone().addScaledVector(dir, -0.045 * f);
    const at = doing === 'wave' ? bent : from;
    if (n === moving) pivot = at.clone();
    const own = n === moving ? arm : body, less = n === moving ? at : new THREE.Vector3();
    const P = (q: THREE.Vector3): THREE.Vector3 => q.clone().sub(less);
    const [r1, r2, r3] = [0.062 * f, 0.05 * f, 0.042 * f];
    if (doing === 'wave') {
      limb(body, wool, [from, from.clone().lerp(bent, 0.5), bent], [r1, r2 * 1.06, r2], 14);
      limb(own, wool, [P(bent), P(bent.clone().lerp(wrist, 0.5)), P(wrist)], [r2, r2 * 0.95, r3], 14);
    } else limb(own, wool, [P(from), P(from.clone().lerp(bent, 0.55)), P(bent), P(bent.clone().lerp(wrist, 0.5)), P(wrist)], [r1, r2 * 1.06, r2, r2 * 0.95, r3], 30);
    // cuff, mitten hand, thumb
    limb(own, trim, [P(wrist.clone().addScaledVector(dir, -0.018 * f)), P(wrist), P(wrist.clone().addScaledVector(dir, 0.008 * f))], [r3 * 1.1, r3 * 1.12, r3 * 1.04], 4);
    const h = P(hand), palm = 0.043 * f * (p.child ? 1.08 : 1);
    if (doing === 'toast') {
      // a fist round the stem
      own.ball(skin, palm, h.x, h.y, h.z, [0.95, 0.92, 1], 16);
      const g = [h.x - s * palm * 0.35, h.y, h.z + palm * 0.72] as const;
      glass(own, g[0], g[1] - 0.085, g[2], 0.55);
      for (let i = 0; i < 3; i++) own.ball(skin, palm * 0.4, g[0] - s * palm * 0.1, g[1] + palm * (0.42 - i * 0.42), g[2] + palm * 0.22, [1.35, 0.8, 0.9], 10);
      own.ball(skin, palm * 0.36, g[0] + s * palm * 0.32, g[1] + palm * 0.55, g[2] - palm * 0.05, [0.9, 1.1, 1.1], 10);
    } else {
      const tip = h.clone().addScaledVector(dir, palm * 0.95), flat = doing === 'table' || doing === 'lap';
      if (flat) tip.y = h.y - palm * 0.2;
      limb(own, skin, [h.clone().addScaledVector(dir, -palm * 0.4), h, tip], [palm * 0.7, palm * 0.92, palm * 0.6], 10, 12);
      // the thumb is on the side of the body, or points up to the ear when waving
      const thumb = new THREE.Vector3(-s, 0, 0).addScaledVector(dir, 0.5).normalize();
      limb(own, skin, [h.clone().addScaledVector(thumb, palm * 0.4), h.clone().addScaledVector(thumb, palm * 1.25)], [palm * 0.36, palm * 0.28], 5, 9);
    }
  });
  headOf(head, p, M.r);
  return { body, arm, head, pivot, neck: M.head, lift, moving };
}

/** Painted wood and wool, without stains or noise: these faces have to stay clean. */
function toy(space: HomeSpace, room: Room): THREE.MeshStandardNodeMaterial {
  const tint = varying(attribute('tint', 'vec4')), extra = varying(attribute('extra', 'vec4')), st = varying(attribute('uv', 'vec2'));
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const knit = step(abs(floor(extra.y.add(0.5)).sub(KIND.knit)), 0.5);
  const rows = sin(st.x.mul(420).add(abs(sin(st.y.mul(210))).mul(2.2))).mul(0.09).add(sin(st.y.mul(420)).mul(0.06));
  const albedo: N = tint.rgb.mul(float(1).add(rows.mul(knit)));
  m.colorNode = albedo;
  m.roughnessNode = tint.w;
  m.metalnessNode = extra.w;
  // a little of the room's light comes from everywhere, so no side of a face is black
  m.emissiveNode = tint.rgb.mul(extra.x.add(0.05));
  space.indoors(m, room);
  m.userData.clear = space.painted(room).userData.clear as unknown;
  return m;
}

const near = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class Family {
  readonly group = new THREE.Group();
  private readonly people: { p: Relative; root: THREE.Group; trunk: THREE.Group; head: THREE.Mesh; arm: THREE.Mesh; side: number; joy: number; greeted: number }[] = [];

  static async create(space: HomeSpace, set: Rooms, breathe: () => Promise<void>): Promise<Family> {
    const f = new Family();
    const skin = { hall: toy(space, set.hall), living: toy(space, set.living), kitchen: toy(space, set.kitchen) };
    for (const [i, p] of FAMILY.entries()) {
      const { body, arm, head, pivot, neck, lift, moving } = partsOf(p);
      await breathe();
      const root = new THREE.Group(), trunk = new THREE.Group();
      root.name = `family ${i}`;
      root.position.set(p.x, G + lift * p.scale, p.z);
      root.rotation.y = p.yaw;
      root.scale.setScalar(p.scale);
      const b = await body.build(skin[p.room], 'body');
      const a = await arm.build(skin[p.room], 'arm');
      const h = await head.build(skin[p.room], 'head');
      // shadows of hats and lamps would draw lines over the faces
      for (const m of [b, a, h]) m.receiveShadow = false;
      a.position.copy(pivot);
      h.position.set(0, neck, 0.012);
      h.rotation.order = 'YXZ';
      trunk.add(a, h);
      root.add(b, trunk);
      f.group.add(root);
      f.people.push({ p, root, trunk, head: h, arm: a, side: moving ? -1 : 1, joy: 0, greeted: 99 });
      await breathe();
    }
    f.update(0, 0, new THREE.Vector3(0, 1.6, 0), false);
    return f;
  }

  update(dt: number, time: number, eye: THREE.Vector3, calm: boolean): void {
    this.people.forEach((w, i) => {
      const { p, head, arm, side } = w, own = i * 2.399, pace = calm ? 0.45 : 1;
      w.greeted += dt;
      const gap = Math.hypot(p.x - eye.x, p.z - eye.z);
      const want = Math.max(smoothstep(5.5, 3.4, gap) * (0.35 + 0.35 * Math.sin(time * 0.6 + own)), smoothstep(3.2, 2.4, w.greeted));
      w.joy = dt > 0 ? damp(w.joy, want, 2.2, dt) : want;
      // heads: towards each other or the table; now and then, one after the other, towards you
      const aim = (x: number, z: number): number => near(Math.atan2(x - p.x, z - p.z) - p.yaw);
      const you = aim(eye.x, eye.z), seen = smoothstep(1.5, 1.2, Math.abs(you));
      const turn = seen * smoothstep(5.8, 4.2, gap) * Math.max(smoothstep(0.35, 0.75, Math.sin(time * 0.42 + own * 2.1)), smoothstep(3.2, 2.6, w.greeted), p.room === 'hall' ? 0.8 : 0);
      const yaw = lerp(aim(...p.look), you, turn);
      head.rotation.set(0.05 + 0.025 * Math.sin(time * 0.9 + own) - (p.child ? 0.2 * turn : 0) + (p.arms.includes('around') ? 0.16 * (1 - turn) : 0), clamp(yaw, -0.85, 0.85) + 0.04 * Math.sin(time * 0.5 + own), 0.05 * Math.sin(time * 0.7 + own * 1.7));
      const breath = Math.sin(time * 1.5 + own);
      w.trunk.position.y = 0.003 * breath;
      const doing = p.arms[side > 0 ? 0 : 1];
      if (doing === 'wave') arm.rotation.set(0, 0, -side * 0.02 + 0.2 * Math.sin(time * 4.6 * pace) * (0.35 + 0.65 * clamp(w.joy * 1.6)));
      else if (doing === 'toast') arm.rotation.set(-0.16 * w.joy - 0.02 * breath, 0, 0.03 * Math.sin(time * 1.1 + own));
      else arm.rotation.set(0.006 * breath, 0, 0);
    });
  }

  /** Where somebody can be touched: the middle of the chest. */
  spots(): { who: number; at: THREE.Vector3 }[] {
    return this.people.map(({ p, root }, who) => ({ who, at: new THREE.Vector3(p.x, root.position.y + (p.child ? 0.72 : 1.28) * p.scale, p.z) }));
  }
  greet(who: number): void {
    this.people[who]!.greeted = 0;
  }
}
