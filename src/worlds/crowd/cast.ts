import * as THREE from 'three/webgpu';
import { clamp, lerp, rng } from '../../core/math';
import { STYLE, WEAR, type Outfit } from './body';
import { BODY, poseInput, type PoseInput } from './pose';

/** A route people walk along. Closed routes loop; on open ones people dissolve over the last metres and appear at the other end. */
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
  /** winter: share of people with their hood up. mild and warm: share of women with a headscarf. */
  hoods?: number;
  /** colours of coats, shirts and dresses, instead of the outfit's own mix */
  colours?: readonly number[];
  /** colours of trousers and shorts, instead of the outfit's own mix */
  trousers?: readonly number[];
  /** warm: share of people without shoes */
  barefoot?: number;
}

/** crossed = arms folded, hip = hand on the hip */
export type Rest = 'hang' | 'pocket' | 'clasped' | 'crossed' | 'hip' | 'strap';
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
  /** what each hand does when nothing happens; left, right */
  resting: readonly [Rest, Rest];
  /** direction of the person they are with, seen from their own body, radians; null when alone */
  friend: number | null;
  /** stands turned towards that person and talks */
  chatting: boolean;
  /** 1 = there, 0 = gone: the ends of open paths */
  fade: number;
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
  readonly closed: boolean;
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

/** How two hands rest. Mostly not the same on both sides, that is what makes someone look at ease. */
function restingHands(rest: number, winter: boolean, walking: boolean, other: number): readonly [Rest, Rest] {
  const cold = winter ? 1 : 0.55;
  if (rest < 0.26 * cold) return ['pocket', 'pocket'];
  if (rest < 0.48 * cold) return other < 0.5 ? ['pocket', 'hang'] : ['hang', 'pocket'];
  if (walking) return other < 0.12 ? ['strap', 'hang'] : ['hang', 'hang'];
  if (rest < 0.62) return ['crossed', 'crossed'];
  if (rest < 0.7) return ['clasped', 'clasped'];
  if (rest < 0.78) return other < 0.5 ? ['hip', 'hang'] : ['hang', 'hip'];
  if (rest < 0.84) return other < 0.5 ? ['strap', 'hang'] : ['hang', 'strap'];
  return ['hang', 'hang'];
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
      resting: restingHands(rest, winter, lane !== null, random()), friend: null, chatting: false, fade: 1,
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
      const n = 1 + Math.floor(random() ** 1.3 * 3.6);
      const chatting = n > 1 && random() < 0.42;
      const first = people.length;
      for (let i = 0; i < n && people.length < stop; i++) {
        const turn = chatting ? (i / n) * Math.PI * 2 + random() * 0.5 : 0;
        const reach = n === 1 ? 0 : 0.42 + n * 0.07;
        const x = gx + (chatting ? Math.sin(turn) * reach : Math.cos(toward) * (i - (n - 1) / 2) * 0.62 + (random() - 0.5) * 0.2);
        const z = gz + (chatting ? Math.cos(turn) * reach : -Math.sin(toward) * (i - (n - 1) / 2) * 0.62 + (random() - 0.5) * 0.3);
        if (free(x, z)) add(x, z, chatting ? turn + Math.PI + (random() - 0.5) * 0.5 : toward + (random() - 0.5) * 0.9, null, 0);
      }
      // who belongs together: everybody knows where the next one of the group stands
      const group = people.slice(first);
      group.forEach((p, i) => {
        const q = group[(i + 1) % group.length]!;
        if (q === p) return;
        const way = Math.atan2(q.x - p.x, q.z - p.z) - p.yaw;
        p.friend = Math.atan2(Math.sin(way), Math.cos(way));
        p.chatting = chatting;
      });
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
const WARM = [0xe9e6de, 0xe4e1da, 0xf0ede6, 0xdcd8cc, 0xe6e2d8, 0xd9d6cd, 0x8fa7bd, 0x35507a, 0x26292f, 0x2b3038, 0xa54c3f, 0xc99a45, 0x5b7a62, 0xb87f86, 0x2f5f66, 0xc9b79a, 0x54405f, 0xc8694c];
const MILD = [0x1f2126, 0x24272e, 0x1f2a3c, 0x33475f, 0x4a5a70, 0x3b3f36, 0x59523d, 0x6d5a44, 0x4a3527, 0x86694a, 0x54575b, 0x7f8182, 0x5a2a2e, 0x2f4a48, 0x9c937f, 0x6b3b2a];
const ROBE = [0xcfcabc, 0xd8d4c8, 0xb8b5aa, 0x8c9296, 0x6f7f8a, 0x8a7a62, 0x5c5247, 0x3d434a];
const INNER = [0xd9d5ca, 0xc9c5ba, 0x8e979e, 0x2a2d33, 0x5b6f86, 0x7c3a35, 0x8c7a5a, 0x3f5148];
/** headscarves are often light or in soft colours */
const VEIL = [0x1b1c20, 0xd8d0c2, 0xb9a48c, 0x8b6f6a, 0x4d5a6e, 0x6e2f3a, 0xa8a49c, 0x47604f];
const TROUSERS = [0x1a1c22, 0x20232b, 0x29323f, 0x323d4e, 0x3a3a3c, 0x3b322b, 0x57513f, 0x18191c];
const LIGHT_TROUSERS = [0x323d4e, 0x4d5b6d, 0x8a7c62, 0xb0a48c, 0x26282d, 0x5d6166, 0x4b4437];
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
  const { outfit } = o;
  const winter = outfit === 'winter';
  const mild = outfit === 'mild';
  const warm = outfit === 'warm';
  const c = new THREE.Color();
  const pick = (list: readonly number[]): number => list[Math.floor(random() * list.length)]!;
  const between = (a: number, b: number): number => a + (b - a) * random();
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
    const woman = random() < 0.5;
    const long = woman ? random() < 0.72 : random() < 0.05;
    const covered = random() < (o.hoods ?? (winter ? 0.14 : mild ? 0.5 : 0.06)) && (winter || woman);
    const hat = (winter && !covered && random() < 0.6) || (mild && !woman && random() < 0.08);
    const cut = random();
    // How the main garment ends: 0 = at the hips, 1 = below the knee, 1.6 = at the ankle.
    let hem: number;
    let style: number = STYLE.plain;
    let shorts = false;
    let dress = false;
    if (winter) {
      hem = cut < 0.42 ? between(0.24, 0.36) : cut < 0.75 ? between(0.45, 0.6) : between(0.7, 1.05);
      if (hem < 0.62 && random() < 0.5) style = STYLE.quilted;
      else if (hem >= 0.45 && random() < 0.3) style = STYLE.open;
    } else if (mild) {
      if (!woman && cut < 0.14) [hem, style] = [between(1.5, 1.62), STYLE.robe];
      else if (woman && cut < 0.22) [hem, style] = [between(1.3, 1.6), random() < 0.5 ? STYLE.open : STYLE.plain];
      else if (cut < 0.5) [hem, style] = [between(0.2, 0.3), random() < 0.6 ? STYLE.open : STYLE.quilted];
      else if (cut < 0.74) hem = between(0.19, 0.26); // jumper
      else [hem, style] = [between(0.45, 0.95), random() < 0.65 ? STYLE.open : STYLE.buttoned];
    } else {
      dress = woman && cut < 0.55;
      shorts = !dress && random() < (woman ? 0.5 : 0.62);
      // sundresses, long loose ones, and shirts worn over the waistband
      hem = dress ? (random() < 0.62 ? between(0.6, 0.92) : between(1.2, 1.52)) : woman ? between(0.17, 0.27) : between(0.25, 0.37);
      const front = random();
      style = dress ? STYLE.plain : front < (woman ? 0.12 : 0.24) ? STYLE.open : front < 0.62 ? STYLE.buttoned : STYLE.plain;
    }
    // warm: straps and vests, short sleeves, sleeves rolled to the elbow, a few long ones
    const arm = random();
    const sleeve = !warm ? 1 : arm < (woman ? 0.5 : 0.16) ? between(0.1, 0.17) : arm < 0.78 ? between(0.36, 0.5) : arm < 0.93 ? between(0.54, 0.66) : 1;
    let wear = 0;
    if (covered) wear |= WEAR.hood;
    else {
      if (long) wear |= WEAR.hairLong;
      if (!long && !hat) wear |= WEAR.ear;
    }
    if (hat) wear |= WEAR.hat | (winter && random() < 0.45 ? WEAR.pom : 0);
    if (!covered && !warm && random() < (winter ? 0.62 : 0.24)) wear |= WEAR.scarf;
    else if (!covered && !warm && style !== STYLE.robe) wear |= WEAR.collar;
    if (random() < (warm ? 0.015 : 0.09) || p.resting.includes('strap')) wear |= WEAR.bag;
    if (p.holds === 'phone') wear |= WEAR.phone;
    if (p.holds === 'sparkler') wear |= WEAR.stick;
    const coat = pick(o.colours ?? (style === STYLE.robe ? ROBE : winter ? WINTER : mild ? MILD : WARM));
    const tone = Math.floor(random() * SKIN.length);
    const beard = !woman && random() < 0.38 ? between(0.45, 1) : 0;
    paint(coat, hem);
    paint(pick(o.trousers ? o.trousers : warm ? LIGHT_TROUSERS : TROUSERS.concat(mild ? LIGHT_TROUSERS : [])), dress ? 0.1 : shorts ? between(0.5, 0.58) : 1);
    paint(covered ? (winter ? coat : pick(VEIL)) : pick(KNIT), wear);
    paint(SKIN[tone]!, woman ? between(0.75, 1) : beard ? -beard : between(0, 0.2), 0.05);
    paint(pick(KNIT), style);
    paint(pick(tone > 2 ? HAIR.slice(0, 4) : HAIR), sleeve);
    const bare = warm && random() < (o.barefoot ?? 0);
    paint(bare ? SKIN[tone]! : pick(warm ? SNEAKER : SHOE), random() * random(), bare ? 0.03 : 0.12);
    // gloves in winter; otherwise what is worn under an open coat
    paint(winter ? (random() < 0.5 ? 0x1b1b1e : pick(KNIT)) : pick(INNER), p.packed);
  }
  return out;
}
