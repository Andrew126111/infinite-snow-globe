import * as THREE from 'three/webgpu';
import { clamp, lerp, rng } from '../../core/math';
import { WEAR, type Outfit } from './body';
import { BODY, poseInput, type PoseInput } from './pose';

/** A route people walk along. Closed routes loop; on open ones people reappear at the start, so hide both ends. */
export interface WalkingPath {
  points: readonly (readonly [number, number])[];
  /** usable width, metres. People keep to lanes 0.75 m apart. */
  width: number;
  closed?: boolean;
  /** how full it is, relative to the other paths */
  weight?: number;
  /** true: everyone goes from the first point to the last */
  oneWay?: boolean;
}

/** A place where people stand. A box, or an ellipse with `round`. */
export interface StandingArea {
  centre: readonly [number, number];
  size: readonly [number, number];
  /** turn of the box, radians */
  turn?: number;
  round?: boolean;
  /** what most of them look at, e.g. where the fireworks go up */
  facing?: readonly [number, number];
  weight?: number;
}

export interface CastOptions {
  seed: number;
  count: number;
  outfit: Outfit;
  paths?: readonly WalkingPath[];
  areas?: readonly StandingArea[];
  /** shares of the crowd, 0..1 */
  phones?: number;
  sparklers?: number;
  /** share of covered hair: an ordinary headscarf in the warm set, a coat hood in the winter set */
  hoods?: number;
}

export type Holds = 'nothing' | 'phone' | 'sparkler';

export interface Person {
  index: number;
  /** size compared with 1.74 m */
  scale: number;
  holds: Holds;
  /** 0..1, how easily this one gets carried away */
  spirit: number;
  /** five random numbers that never change */
  r: readonly number[];
  x: number; z: number; yaw: number; ground: number;
  /** lane this person walks in, or null for someone who stands */
  lane: Lane | null;
  /** metres along the lane when time was 0 */
  along: number;
  stride: number;
  /** place in the step cycle, 0..1, when time was 0 */
  phase: number;
  resting: 'hang' | 'pockets' | 'clasped';
  /** 0..1 how many others stand close by */
  packed: number;
  joy: number;
  look: number;
  /** seconds since tapped */
  greeted: number;
  /** seconds this sparkler has burnt, and how brightly it burns now */
  burn: number;
  lit: number;
  pose: PoseInput;
}

/** One line of walkers who all move at the same speed, so nobody ever walks through anybody. */
export class Lane {
  readonly length: number;
  private readonly closed: boolean;
  private readonly at: number[] = [0];
  private readonly pts: THREE.Vector2[];
  constructor(path: WalkingPath, offset: number, readonly direction: 1 | -1, readonly speed: number) {
    this.closed = path.closed ?? false;
    this.pts = path.points.map(([x, z]) => new THREE.Vector2(x, z));
    if (path.closed) this.pts.push(this.pts[0]!.clone());
    // round the corners: three passes of cutting them (Chaikin)
    for (let k = 0; k < 3 && this.pts.length > 2; k++) {
      const out: THREE.Vector2[] = path.closed ? [] : [this.pts[0]!];
      for (let i = 0; i < this.pts.length - 1; i++) {
        const [a, b] = [this.pts[i]!, this.pts[i + 1]!];
        if (path.closed || i > 0) out.push(a.clone().lerp(b, 0.25));
        if (path.closed || i < this.pts.length - 2) out.push(a.clone().lerp(b, 0.75));
      }
      out.push(path.closed ? out[0]!.clone() : this.pts[this.pts.length - 1]!);
      this.pts = out;
    }
    // shift the line sideways to this lane, so distances are those the walker really covers
    const middle = this.pts;
    const last = middle.length - 1;
    this.pts = middle.map((p, i) => {
      const a = middle[i > 0 ? i - 1 : path.closed ? last - 1 : 0]!;
      const b = middle[i < last ? i + 1 : path.closed ? 1 : last]!;
      const d = b.clone().sub(a).normalize();
      return new THREE.Vector2(p.x - d.y * offset, p.y + d.x * offset);
    });
    for (let i = 1; i < this.pts.length; i++) this.at.push(this.at[i - 1]! + this.pts[i]!.distanceTo(this.pts[i - 1]!));
    this.length = this.at[this.at.length - 1]!;
  }
  /** Point at a distance along the lane. Closed lanes wrap; open ones go on straight past their ends. */
  private point(along: number, out: Float64Array, o: number): void {
    let s = this.direction < 0 ? this.length - along : along;
    if (this.closed) s = ((s % this.length) + this.length) % this.length;
    let lo = 0;
    let hi = this.at.length - 2;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.at[m]! <= s) lo = m;
      else hi = m - 1;
    }
    const a = this.pts[lo]!, b = this.pts[lo + 1]!;
    const t = (s - this.at[lo]!) / (this.at[lo + 1]! - this.at[lo]! || 1);
    out[o] = a.x + (b.x - a.x) * t;
    out[o + 1] = a.y + (b.y - a.y) * t;
  }
  private readonly ends = new Float64Array(4);
  /** Writes x, z and heading at a distance along the lane into `out`. The heading looks 0.7 m far, so bends are smooth. */
  sample(along: number, out: Float64Array): void {
    this.point(along - 0.35, this.ends, 0);
    this.point(along + 0.35, this.ends, 2);
    this.point(along, out, 0);
    out[2] = Math.atan2(this.ends[2]! - this.ends[0]!, this.ends[3]! - this.ends[1]!);
  }
}

/** Decides who is there, where they stand or walk, and what they carry. The same seed gives the same crowd. */
export function castPeople(o: CastOptions): Person[] {
  const random = rng(o.seed);
  const people: Person[] = [];
  const winter = o.outfit === 'winter';
  const spot = new Float64Array(3);
  const add = (x: number, z: number, yaw: number, lane: Lane | null, along: number): void => {
    const r = Array.from({ length: 5 }, random);
    const hold = random();
    const phones = o.phones ?? 0.16;
    const holds: Holds = hold < phones ? 'phone' : hold < phones + (o.sparklers ?? 0.14) ? 'sparkler' : 'nothing';
    const rest = random();
    // 1.5 to 1.95 m, most of them near the middle
    const tall = clamp(((random() + random() + random()) / 3) * 1.15 - 0.075);
    const scale = (1.5 + 0.45 * tall) / BODY.height;
    people.push({
      index: people.length, scale, holds, spirit: random(), r, x, z, yaw, ground: 0, lane, along,
      stride: scale * (1.12 + 0.12 * r[1]!), phase: random(),
      resting: rest < (winter ? 0.45 : 0.15) ? 'pockets' : rest < (winter ? 0.68 : 0.35) && !lane ? 'clasped' : 'hang',
      packed: 0, joy: 0, look: 0, greeted: 99, burn: random() * 60, lit: 0, pose: poseInput(),
    });
  };

  const paths = o.paths ?? [];
  const areas = o.areas ?? [];
  // lanes, in neighbouring pairs of equal speed so couples stay side by side
  const lanes: { lane: Lane; weight: number }[] = [];
  for (const p of paths) {
    const n = Math.max(1, Math.floor(p.width / 0.75));
    let speed = 1;
    let way: 1 | -1 = 1;
    for (let i = 0; i < n; i++) {
      if (i % 2 === 0) {
        speed = lerp(0.85, 1.25, random());
        way = p.oneWay || i < n / 2 ? 1 : -1;
      }
      lanes.push({ lane: new Lane(p, (i - (n - 1) / 2) * 0.75, way, speed), weight: p.weight ?? 1 });
    }
  }
  const walkShare = !areas.length ? 1 : !lanes.length ? 0 : 0.35;
  const metres = lanes.reduce((s, l) => s + l.lane.length * l.weight, 0);
  const walkers = Math.round(o.count * walkShare);
  for (const { lane, weight } of lanes) {
    const n = Math.min(Math.floor(lane.length / 1.3), Math.round((walkers * lane.length * weight) / metres));
    const gap = lane.length / Math.max(n, 1);
    // uneven gaps, but never closer than a step
    for (let i = 0; i < n && people.length < o.count; i++) {
      const along = (i + 0.5 + (random() - 0.5) * Math.max(0, 1 - 1.2 / gap)) * gap;
      lane.sample(along, spot);
      add(spot[0]!, spot[1]!, spot[2]!, lane, along);
    }
  }

  // people who stand come in small groups, not evenly spread
  const free = (x: number, z: number): boolean => {
    for (const q of people) if (!q.lane && (q.x - x) ** 2 + (q.z - z) ** 2 < 0.3) return false;
    for (const p of paths)
      for (let i = 0; i < p.points.length - (p.closed ? 0 : 1); i++) {
        const [ax, az] = p.points[i]!;
        const [bx, bz] = p.points[(i + 1) % p.points.length]!;
        const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1));
        if (Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) < p.width / 2 + 0.35) return false;
      }
    return true;
  };
  const room = (a: StandingArea): number => a.size[0] * a.size[1] * (a.weight ?? 1);
  const surface = areas.reduce((s, a) => s + room(a), 0);
  const standing = o.count - people.length;
  for (const a of areas) {
    const share = Math.round((standing * room(a)) / surface);
    const stop = Math.min(o.count, people.length + share);
    const c = Math.cos(a.turn ?? 0), s = Math.sin(a.turn ?? 0);
    for (let tries = 0; people.length < stop && tries < share * 40; tries++) {
      const angle = random() * Math.PI * 2;
      const far = Math.sqrt(random());
      const u = (a.round ? Math.cos(angle) * far : random() * 2 - 1) * a.size[0] * 0.5;
      const v = (a.round ? Math.sin(angle) * far : random() * 2 - 1) * a.size[1] * 0.5;
      const gx = a.centre[0] + u * c + v * s;
      const gz = a.centre[1] - u * s + v * c;
      const toward = a.facing ? Math.atan2(a.facing[0] - gx, a.facing[1] - gz) : random() * 6.28;
      const n = 1 + Math.floor(random() * random() * 5);
      const chatting = n > 1 && random() < 0.3;
      for (let i = 0; i < n && people.length < stop; i++) {
        const turn = chatting ? (i / n) * Math.PI * 2 + random() * 0.5 : 0;
        const reach = n === 1 ? 0 : 0.42 + n * 0.07;
        const x = gx + (chatting ? Math.sin(turn) * reach : Math.cos(toward) * (i - (n - 1) / 2) * 0.62 + (random() - 0.5) * 0.2);
        const z = gz + (chatting ? Math.cos(turn) * reach : -Math.sin(toward) * (i - (n - 1) / 2) * 0.62 + (random() - 0.5) * 0.3);
        if (free(x, z)) add(x, z, chatting ? turn + Math.PI + (random() - 0.5) * 0.5 : toward + (random() - 0.5) * 0.7, null, 0);
      }
    }
  }
  for (const p of people) {
    let near = 0;
    for (const q of people) if (q !== p && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 1.7) near++;
    p.packed = p.lane ? 0 : clamp(near / 5);
  }
  return people;
}

// ordinary clothes: mostly dark in winter, with a few bright ones between them
const WINTER = [0x1d1f24, 0x23262e, 0x1b2438, 0x2b3348, 0x3a3d42, 0x5a5d61, 0x8b6a45, 0xa48762, 0x454a35, 0x5a2530, 0x3b2a22, 0x74787c, 0x7d1f22, 0x1f4a4c, 0xb8862f, 0xb9b2a4, 0x34465e, 0x53324e];
const WARM = [0xd9d6cd, 0xe6e2d8, 0x8fa7bd, 0x35507a, 0x26292f, 0xa54c3f, 0xc99a45, 0x5b7a62, 0xb87f86, 0x7f8790, 0x2f5f66, 0xc9b79a, 0x54405f, 0x3d4a3a, 0xd0785a];
const TROUSERS = [0x1a1c22, 0x20232b, 0x27344c, 0x2c3b57, 0x3a3a3c, 0x3b322b, 0x57513f, 0x18191c];
const LIGHT_TROUSERS = [0x2c3b57, 0x46597a, 0x8a7c62, 0xb0a48c, 0x26282d, 0x5d6166, 0x4b4437];
const KNIT = [0x23262e, 0x8c2a2c, 0xb8b0a0, 0x38506b, 0x6b6f73, 0xb08a3c, 0x3c5a4a, 0x6b3a4f, 0xd6d1c6, 0x2a2a2c];
const SKIN = [0xf0cdb4, 0xe6bc9c, 0xd9a47e, 0xc68c65, 0xa87150, 0x8a583c, 0x6b432e, 0x4f3123];
const HAIR = [0x14100e, 0x1c1512, 0x2a1d15, 0x3d2a1c, 0x5a3f28, 0x85633d, 0x8a8580, 0x4a2417];
const SHOE = [0x15130f, 0x241a14, 0x3a2719, 0x1c1d20, 0x4d4a46];
const SNEAKER = [0xb9b7b0, 0x1c1d20, 0x5a4632, 0x7c7a75, 0x33405a];

/** columns of the looks table: RGB plus one extra number each */
export const LOOK_COLUMNS = 8;

/** Fills one row per person: eight colours, and in the fourth channels what they wear and how it is cut. */
export function dressPeople(people: readonly Person[], o: CastOptions): Float32Array {
  const random = rng(o.seed * 7 + 5);
  const out = new Float32Array(people.length * LOOK_COLUMNS * 4);
  const winter = o.outfit === 'winter';
  const c = new THREE.Color();
  const pick = (list: readonly number[]): number => list[Math.floor(random() * list.length)]!;
  for (const p of people) {
    let col = p.index * LOOK_COLUMNS * 4;
    /** a colour from a list, never exactly the same twice */
    const paint = (hex: number, extra: number, vary = 0.12): void => {
      c.setHex(hex);
      const k = 1 + (random() - 0.5) * 2 * vary;
      out[col++] = c.r * k * (1 + (random() - 0.5) * vary);
      out[col++] = c.g * k;
      out[col++] = c.b * k * (1 + (random() - 0.5) * vary);
      out[col++] = extra;
    };
    const female = random() < 0.5 ? 0.75 + random() * 0.25 : random() * 0.2;
    const long = female > 0.5 ? random() < 0.72 : random() < 0.06;
    const hooded = random() < (o.hoods ?? (winter ? 0.14 : 0.05)) * (winter || female > 0.5 ? 1 : 0);
    const hat = winter && !hooded && random() < 0.6;
    const cut = random();
    // winter: jacket, parka, long coat. warm: shirt, or a dress that reaches the knee or lower
    const dress = !winter && female > 0.5 && cut < 0.42;
    const hem = winter
      ? cut < 0.42 ? 0.24 + random() * 0.12 : cut < 0.75 ? 0.45 + random() * 0.15 : 0.7 + random() * 0.35
      : dress ? 0.8 + random() * 0.35 : 0.17 + random() * 0.1;
    const quilted = winter && hem < 0.62 && random() < 0.5 ? 1 : 0;
    const shorts = !winter && !dress && random() < 0.3;
    const sleeve = winter ? 1 : random() < 0.62 ? 0.36 + random() * 0.14 : 0.97;
    let wear = 0;
    if (!hooded) wear |= long ? WEAR.hairLong : WEAR.hair;
    if (hooded) wear |= WEAR.hood;
    if (hat) wear |= WEAR.hat | (random() < 0.45 ? WEAR.pom : 0);
    if (winter && !hooded && random() < 0.62) wear |= WEAR.scarf;
    else if (!hooded && winter) wear |= WEAR.collar;
    if (random() < 0.13) wear |= WEAR.bag;
    if (p.holds === 'phone') wear |= WEAR.phone;
    if (p.holds === 'sparkler') wear |= WEAR.stick;
    const coat = pick(winter ? WINTER : WARM);
    paint(coat, hem);
    paint(pick(winter ? TROUSERS : LIGHT_TROUSERS), dress ? 0.12 : shorts ? 0.5 + random() * 0.08 : 1);
    paint(hooded && winter ? coat : pick(KNIT), wear);
    const tone = Math.floor(random() * SKIN.length);
    paint(SKIN[tone]!, female, 0.05);
    paint(pick(KNIT), quilted);
    paint(pick(tone > 2 ? HAIR.slice(0, 4) : HAIR), sleeve);
    paint(pick(winter ? SHOE : SNEAKER), random() * random());
    paint(random() < 0.5 ? 0x1b1b1e : pick(KNIT), p.packed);
  }
  return out;
}
