/**
 * The dragon as a piece of folded paper. No graphics here: this file only moves corners.
 *
 * Its body is one long strip. On the poster the strip is folded flat, corner over corner, into a
 * dragon's bends. Every fold is a real hinge: the part behind it turns round the crease as a stiff
 * whole, from 180 degrees to 0, one crease after the other. Only then is the strip pushed open from a
 * flat ribbon into a tube with six sides, and the small flaps (horns, mane, legs, fins, tail) are
 * turned out, again each around its own crease. Nothing is ever blended from one shape into another.
 */
import { clamp, lerp, smoothstep } from '../../core/math';
import { LIFT_ANGLE, type Way } from './plan';

type V = [number, number, number];
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Turns v by `angle` around the unit axis k. */
const spin = (v: V, k: V, angle: number): V => {
  const c = Math.cos(angle), s = Math.sin(angle);
  const x = cross(k, v);
  const d = dot(k, v) * (1 - c);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
};
/** Turns point p by `angle` around the line from a to b. */
const hinge = (p: V, a: V, b: V, angle: number): V => add(a, spin(sub(p, a), unit(sub(b, a)), angle));

/** Presses a point down onto the plane through `a` that faces along s: 0 = lies in it, 1 = free. */
const press = (p: V, a: V, s: V, free: number): V => add(p, s, -dot(sub(p, a), s) * (1 - free) * 0.97);

const deg = Math.PI / 180;
/** The runs of the flat strip from tail to head: direction in the poster, and length in body heights. */
export const RUNS: readonly (readonly [number, number])[] = [
  [LIFT_ANGLE / deg, 2.8], [158, 3.4], [17, 4.5], [163, 4.8], [22, 4.3], [146, 3.3], [12, 2.1],
];
export const FOLDS = RUNS.length - 1;
const PLEATS = 6; // rings per run
export const RINGS = RUNS.length * PLEATS + 1;
/** Body heights along the strip at each ring, its slant (how far the top leans forward), and its size. */
const AT: number[] = [];
const SLANT: number[] = [];
const SIZE: number[] = [];
const CREASE: number[] = []; // angle between strip and crease at each fold
{
  let s = 0;
  const slantOf = (i: number): number => {
    if (i < 0 || i >= FOLDS) return 0;
    // crease direction halves the angle between the old and the new run, seen in the strip itself
    const turn = (RUNS[i + 1]![0] - RUNS[i]![0]) * deg;
    return Math.cos(turn / 2) / Math.sin(turn / 2);
  };
  // every second run lies on its back, so its creases lean the other way
  const lean = (i: number): number => slantOf(i) * (i % 2 === 0 ? 1 : -1);
  RUNS.forEach(([, length], r) => {
    for (let k = 0; k < PLEATS; k++) {
      AT.push(s + (length * k) / PLEATS);
      SLANT.push(lerp(lean(r - 1), lean(r), k / PLEATS));
    }
    s += length;
    if (r < FOLDS) CREASE.push(Math.atan2(1, lean(r)));
  });
  AT.push(s);
  SLANT.push(0);
}
export const LENGTH = AT[RINGS - 1]!;
{
  for (let i = 0; i < RINGS; i++) {
    const u = AT[i]! / LENGTH;
    const body = 0.24 + 0.76 * smoothstep(0, 0.36, u) - 0.26 * smoothstep(0.7, 0.93, u);
    // every second ring is a little smaller: the pleats of a paper lantern
    SIZE.push(body * (i % 2 && i < RINGS - 1 ? 0.86 : 1));
  }
}
/** Half of the six-sided cross-section: a short upright side between two slanting ones. */
const SIDE = 0.2;
const SLOPE = (1 - SIDE) / 2;
/** Upright and sideways place of the six corners: ridge, shoulder, flank, belly, flank, shoulder. */
function section(open: number): (readonly [number, number])[] {
  const a = open * 62 * deg;
  const [c, s] = [Math.cos(a) * SLOPE, Math.sin(a) * SLOPE];
  const h = SIDE / 2;
  return [[h + c, 0], [h, s], [-h, s], [-h - c, 0], [-h, -s], [h, -s]];
}

/** What a facet is made of, for the painter: body side, belly, head, red flap, ink, inside. */
export const KIND = { body: 0, belly: 1, head: 2, red: 3, ink: 4, tail: 5 } as const;

/** Seconds of the unfolding, counted from the stroke of the bell. */
export const TIMES = {
  lift: 0.5,
  /** the first big fold, the time between two folds, and how long one takes */
  fold: 1.5, next: 0.5, turn: 0.78,
  head: 4.5, open: 4.7, flaps: 5.1, fly: 5.3, done: 7.4,
} as const;
/** When each fold starts to open: from the head back to the tail. */
export const foldStart = (i: number): number => TIMES.fold + (FOLDS - 1 - i) * TIMES.next;
/** 1 = folded shut, 0 = flat. Paper resists, gives way with a snap, and settles. */
export function folded(i: number, time: number): number {
  const u = clamp((time - foldStart(i)) / TIMES.turn);
  const e = u * u * (3 - 2 * u);
  return 1 - (0.35 * u * u + 0.65 * e * e * (3 - 2 * e));
}
const snap = (time: number, at: number, long = 0.45): number => {
  const u = clamp((time - at) / long);
  return clamp(1 - (1 - u) ** 2.4 * Math.cos(u * 5.2));
};
/** How far the strip has been pushed open into a tube at a place along it (0 = tail, 1 = head). */
const opened = (u: number, time: number): number => snap(time, TIMES.open + (1 - u) * 1.1, 0.5);

export interface Frame { at: V; t: V; u: V; s: V }

/** A triangle list that is filled again every frame. */
export class PaperDragon {
  /** corners, flat normals */
  readonly position: Float32Array;
  readonly normal: Float32Array;
  /** never change: place on the paper x, y; kind; distance along the body 0..1 */
  readonly sheet: Float32Array;
  /** never change: distance to the three edges, for the crease lines */
  readonly edge: Float32Array;
  readonly triangles: number;
  /** the spine after the last call, one entry per ring */
  readonly spine: Frame[] = [];
  readonly head: V = [0, 0, 0];
  private n = 0;
  private readonly first: { sheet: number[]; edge: number[] } | null = { sheet: [], edge: [] };
  private kind: number = KIND.body;
  private along = 0;

  constructor(private readonly way: Way | null, private readonly start: V) {
    // the first pass only counts
    this.position = new Float32Array(0);
    this.normal = new Float32Array(0);
    this.pose(0, 0.17, 0, 0);
    this.triangles = this.n;
    this.sheet = new Float32Array(this.first!.sheet);
    this.edge = new Float32Array(this.first!.edge);
    this.first = null;
    this.position = new Float32Array(this.triangles * 9);
    this.normal = new Float32Array(this.triangles * 9);
    this.pose(0, 0.17, 0, 0);
  }

  /** One facet. `flat` gives its corners on the sheet of paper; `lines` says which edges are creases. */
  private tri(a: V, b: V, c: V, flat: readonly [readonly [number, number], readonly [number, number], readonly [number, number]], lines: readonly [number, number, number] = [1, 1, 1]): void {
    if (this.first) {
      const area = Math.abs((flat[1][0] - flat[0][0]) * (flat[2][1] - flat[0][1]) - (flat[2][0] - flat[0][0]) * (flat[1][1] - flat[0][1]));
      flat.forEach((p, i) => {
        this.first!.sheet.push(p[0], p[1], this.kind, this.along);
        const o = [flat[(i + 1) % 3]!, flat[(i + 2) % 3]!];
        const h = area / (Math.hypot(o[0]![0] - o[1]![0], o[0]![1] - o[1]![1]) || 1);
        // height over the opposite edge; edges that are no creases stay far away
        for (let k = 0; k < 3; k++) this.first!.edge.push(k === i ? h : lines[k] ? 0 : 9);
      });
    } else {
      const m = unit(cross(sub(b, a), sub(c, a)));
      [a, b, c].forEach((p, i) => {
        const o = this.n * 9 + i * 3;
        for (let k = 0; k < 3; k++) {
          this.position[o + k] = p[k]!;
          this.normal[o + k] = m[k]!;
        }
      });
    }
    this.n++;
  }
  /** A long flap folded along its middle: root a-b, tip c. `rise` lifts the middle crease. */
  private flap(a: V, b: V, tip: V, up: V, rise: number, size: number): void {
    const mid = add(add(a, sub(b, a), 0.5), up, rise);
    const w = Math.hypot(...sub(b, a)) / size;
    const l = Math.hypot(...sub(tip, mid)) / size;
    this.tri(a, mid, tip, [[0, -w / 2], [0, 0], [l, 0]]);
    this.tri(mid, b, tip, [[0, 0], [0, w / 2], [l, 0]]);
  }

  /** The place on its way after `metres`. The last part repeats for ever. */
  private wayAt(metres: number): { at: V; t: V } {
    const w = this.way!;
    let s = Math.max(metres, 0);
    if (s > w.length) s = w.loop + ((s - w.loop) % (w.length - w.loop));
    const x = Math.min(s / w.step, w.count - 1.001);
    const i = Math.floor(x);
    const f = x - i;
    const g = (a: Float32Array): V => [0, 1, 2].map((k) => lerp(a[i * 3 + k]!, a[i * 3 + 3 + k]!, f)) as V;
    const at = g(w.point);
    if (metres < 0) at.forEach((_, k) => (at[k]! += w.tangent[k]! * metres));
    return { at, t: unit(g(w.tangent)) };
  }

  /**
   * @param time seconds since the stroke of the bell
   * @param size metres for one body height
   * @param metres how far the tail has flown
   * @param wave running time for the small movements in flight
   */
  pose(time: number, size: number, metres: number, wave: number): void {
    this.n = 0;
    const away = smoothstep(TIMES.lift, TIMES.lift + 1, time);
    const dir: V = [Math.cos(LIFT_ANGLE), Math.sin(LIFT_ANGLE), 0];
    const f: Frame = { at: add(this.start, [0, 0, 1], 0.42 * away * (1 - smoothstep(TIMES.fly, TIMES.fly + 1.4, time))), t: dir, u: [-dir[1], dir[0], 0], s: [0, 0, 1] };
    if (time < TIMES.fly + 1 && away > 0) {
      // it hangs in the air and rocks, like a sheet held by one corner
      const rock = 0.07 * away * Math.sin(wave * 2.1) * (1 - smoothstep(TIMES.open, TIMES.fly, time));
      for (const k of ['t', 'u', 's'] as const) f[k] = spin(f[k], [0, 1, 0], rock);
    }
    const straight = time >= TIMES.fly && this.way;
    this.spine.length = 0;
    for (let i = 0; i < RINGS; i++) {
      if (straight) {
        const { at, t } = this.wayAt(metres + AT[i]! * size);
        const s = unit(cross(t, [0, 1, 0]));
        // in flight a slow wave runs through the body, small at the neck
        const k = smoothstep(TIMES.fly + 0.5, TIMES.done + 2, time) * size;
        const x = AT[i]!;
        const side = Math.sin(x * 0.52 - wave * 2.3) * 0.55 * k * (1 - 0.6 * (x / LENGTH) ** 3);
        const high = Math.sin(x * 0.4 - wave * 1.9 + 1) * 0.3 * k;
        const u = cross(s, t);
        const settle = 0.42 * (1 - smoothstep(TIMES.fly, TIMES.fly + 1.4, time));
        this.spine.push({ at: add(add(add(at, s, side), u, high), [0, 0, 1], settle), t, u, s });
        continue;
      }
      if (i > 0) {
        f.at = add(f.at, f.t, (AT[i]! - AT[i - 1]!) * size);
        const r = i / PLEATS;
        if (Number.isInteger(r) && r <= FOLDS) {
          const shut = folded(r - 1, time);
          if (shut > 0) {
            const c = CREASE[r - 1]!;
            const axis: V = unit(add([f.t[0] * Math.cos(c), f.t[1] * Math.cos(c), f.t[2] * Math.cos(c)], f.u, Math.sin(c)));
            // all of them swing out towards the street, never into the board
            const way = r % 2 === 1 ? 1 : -1;
            const turned = spin(f.t, axis, 0.4);
            const sign = (turned[2] - f.t[2]) * 1 >= 0 ? 1 : -1;
            const angle = shut * Math.PI * (Math.abs(turned[2] - f.t[2]) > 1e-3 ? sign : way);
            f.t = spin(f.t, axis, angle);
            f.u = spin(f.u, axis, angle);
            f.s = spin(f.s, axis, angle);
            // layers of paper lie on each other, they do not share one plane
            f.at = add(f.at, [0, 0, 1], 0.02 * size * shut);
          }
        }
      }
      this.spine.push({ at: [...f.at], t: [...f.t], u: [...f.u], s: [...f.s] });
    }
    this.body(time, size, wave);
    const neck = this.spine[RINGS - 1]!;
    this.headAt(neck, time, size, wave);
  }

  private corner(i: number, k: number, time: number, size: number): V {
    const f = this.spine[i]!;
    const [up, side] = section(opened(AT[i]! / LENGTH, time))[k]!;
    const z = SIZE[i]! * size;
    // slanted creases stay slanted: they are what is left of the folds
    return add(add(add(f.at, f.u, up * z), f.s, side * z), f.t, SLANT[i]! * up * z * 0.999);
  }

  private body(time: number, size: number, wave: number): void {
    const flatY = [0.5, 0.1, -0.1, -0.5, -0.1, 0.1];
    const rings: V[][] = [];
    for (let i = 0; i < RINGS; i++) rings.push([0, 1, 2, 3, 4, 5].map((k) => this.corner(i, k, time, size)));
    for (let i = 0; i < RINGS - 1; i++) {
      this.along = AT[i]! / LENGTH;
      const [a, b] = [rings[i]!, rings[i + 1]!];
      for (let k = 0; k < 6; k++) {
        const j = (k + 1) % 6;
        this.kind = k === 2 || k === 3 ? KIND.belly : KIND.body;
        const side = k < 3 ? 0 : 3;
        const p = (r: number, c: number, wrap = false): [number, number] => {
          const y = wrap ? (c === 0 ? 0.5 : flatY[c]!) : flatY[c]!;
          return [AT[r]! + SLANT[r]! * y, y + side];
        };
        const [pa, pb, qa, qb] = [p(i, k), p(i + 1, k), p(i, j, true), p(i + 1, j, true)];
        // the diagonal changes sides from pleat to pleat, as in a folded lantern
        if ((i + k) % 2) {
          this.tri(a[k]!, a[j]!, b[j]!, [pa, qa, qb], [1, 1, 1]);
          this.tri(a[k]!, b[j]!, b[k]!, [pa, qb, pb], [1, 1, 1]);
        } else {
          this.tri(a[k]!, a[j]!, b[k]!, [pa, qa, pb], [1, 1, 1]);
          this.tri(a[j]!, b[j]!, b[k]!, [qa, qb, pb], [1, 1, 1]);
        }
      }
    }
    // fins along the back: triangles that lie flat against the side until they are turned up
    this.kind = KIND.red;
    for (let i = 2; i < RINGS - 2; i += 1) {
      const [a, b] = [rings[i]![0]!, rings[i + 1]![0]!];
      const u = AT[i]! / LENGTH;
      this.along = u;
      const f = this.spine[i]!;
      const high = (0.34 + 0.2 * Math.sin(u * Math.PI)) * size * (i % 2 ? 0.78 : 1);
      const up = snap(time, TIMES.flaps + (1 - u) * 1.3, 0.42);
      const tip0 = add(add(add(a, sub(b, a), 0.1), f.u, high), f.t, -0.3 * size * SIZE[i]!);
      const tip = press(hinge(tip0, a, b, (1 - up) * 168 * deg + 0.1 * Math.sin(wave * 3 - i * 0.6) * up), a, f.s, up);
      const w = Math.hypot(...sub(b, a)) / size;
      this.tri(a, b, tip, [[0, 0], [w, 0], [-0.2, high / size]]);
    }
    for (const [at, front] of [[Math.round(RINGS * 0.72), true], [Math.round(RINGS * 0.4), false]] as const) for (const side of [1, -1]) this.leg(at, side, front, rings, time, size, wave);
    this.tail(time, size, wave, rings[0]!);
  }

  /** Thigh, shin and a foot with four claws, each turned out of the one before. */
  private leg(i: number, side: number, front: boolean, rings: V[][], time: number, size: number, wave: number): void {
    const f = this.spine[i]!;
    const k = side > 0 ? 2 : 4;
    const [a, b] = [rings[i - 1]![k]!, rings[i + 1]![k]!];
    const at = TIMES.flaps + (front ? 0.5 : 0.85) + (side > 0 ? 0 : 0.12);
    const [o1, o2, o3] = [snap(time, at, 0.4), snap(time, at + 0.25, 0.4), snap(time, at + 0.45, 0.35)];
    this.along = AT[i]! / LENGTH;
    this.kind = KIND.body;
    const back = (v: V, x: number, y: number, z: number): V => add(add(add(v, f.t, x * size), f.u, y * size), f.s, z * size * side);
    const swim = Math.sin(wave * 1.7 + (front ? 0 : 2.4) + (side > 0 ? 0 : 1.6)) * 0.3;
    // thigh: a kite hanging from the flank; shut, it lies against the body
    const mid = add(a, sub(b, a), 0.5);
    let knee = back(mid, -0.42 + swim * 0.3, -0.5, 0.1);
    let in1 = back(mid, 0.12 + swim * 0.2, -0.36, 0.1);
    const out = (1 - o1) * -165 * deg * side + 34 * deg * side * o1;
    knee = press(hinge(knee, a, b, out), a, f.s, o1);
    in1 = press(hinge(in1, a, b, out), a, f.s, o1);
    const w = Math.hypot(...sub(b, a)) / size;
    this.tri(a, b, in1, [[0, 0], [w, 0], [w * 0.7, 0.4]]);
    this.tri(a, in1, knee, [[0, 0], [w * 0.7, 0.4], [0, 0.65]]);
    // shin
    const down = unit(add(sub(knee, mid), f.t, 0.9 * size));
    let ankle = add(knee, down, 0.62 * size);
    ankle = press(hinge(ankle, in1, knee, (1 - o2) * 170 * deg * side), knee, f.s, o2);
    let heel = add(add(knee, down, 0.5 * size), f.t, -0.13 * size);
    heel = press(hinge(heel, in1, knee, (1 - o2) * 170 * deg * side), knee, f.s, o2);
    this.tri(in1, ankle, knee, [[0.4, 0], [0, 0.7], [0, 0]]);
    this.tri(knee, ankle, heel, [[0, 0], [0.7, 0], [0.55, 0.13]]);
    // claws: a small fan that spreads
    this.kind = KIND.red;
    const fwd = unit(add(down, f.t, 0.8));
    const across = unit(cross(fwd, f.s));
    const wide = unit(cross(fwd, across));
    for (let c = 0; c < 4; c++) {
      const spread = (c - 1.5) * 0.55 * o3;
      const d = unit(add(add(fwd, wide, spread), across, -0.25 * o3));
      const root = add(ankle, wide, (c - 1.5) * 0.05 * size);
      this.tri(add(root, wide, -0.05 * size), add(root, wide, 0.05 * size), press(add(root, d, 0.36 * size), root, f.s, o3), [[0, 0], [0.1, 0], [0.05, 0.36]]);
    }
  }

  /** The end of the strip, pleated like a hand fan and spread. */
  private tail(time: number, size: number, wave: number, ring: V[]): void {
    const f = this.spine[0]!;
    this.kind = KIND.tail;
    this.along = 0;
    const o = snap(time, TIMES.flaps + 1.3, 0.8);
    const n = 8;
    const middle = add(ring[0]!, sub(ring[3]!, ring[0]!), 0.5);
    let before: V | null = null;
    for (let i = 0; i <= n; i++) {
      const a = (i / n - 0.5) * (0.24 + 2.0 * o) + 0.1 * Math.sin(wave * 2.2) * o;
      const long = (1.15 + 0.4 * Math.cos((i / n - 0.5) * 2.6)) * (i % 2 ? 0.84 : 1) * size;
      const tip = add(add(add(middle, f.t, -Math.cos(a) * long), f.u, Math.sin(a) * long), f.s, (i % 2 ? 0.07 : -0.07) * size * o);
      if (before) this.tri(middle, before, tip, [[0, 0], [1.3, i * 0.3 - 0.3], [1.3, i * 0.3]]);
      before = tip;
    }
  }

  private headAt(f: Frame, time: number, size: number, wave: number): void {
    this.along = 1;
    const open = snap(time, TIMES.head, 0.6);
    const jaw = (0.12 + 0.2 * (0.5 + 0.5 * Math.sin(wave * 0.9))) * snap(time, TIMES.head + 0.35, 0.5) + 0.1;
    const nod = 0.12 * Math.sin(wave * 1.3) * smoothstep(TIMES.fly, TIMES.done, time);
    const k = size * 1.18;
    // a flat-folded head is pushed open like the body: what goes sideways comes from its height
    const P = (x: number, y: number, z: number): V => {
      const s = z * lerp(0.03, 1, open);
      const h = y + Math.sign(y || 1) * Math.abs(z) * 0.18 * (1 - open);
      const [c, d] = [Math.cos(nod), Math.sin(nod)];
      const [X, Y] = [x * c - h * d, x * d + h * c];
      return add(add(add(f.at, f.t, X * k), f.u, Y * k), f.s, s * k);
    };
    const tri = (a: V, b: V, c: V, side: number): void => {
      const [A, B, C] = [P(...a), P(...b), P(...c)];
      const flat = [a, b, c].map((p) => [p[0] + 40, p[1] + (Math.abs(p[2]) + 0.0) * 0.9 + side * 3]) as unknown as [[number, number], [number, number], [number, number]];
      if (side > 0) this.tri(A, B, C, flat);
      else this.tri(A, C, B, [flat[0], flat[2], flat[1]]);
    };
    for (const q of [1, -1]) {
      const p = (x: number, y: number, z: number): V => [x, y, z * q];
      const top = p(-0.12, 0.34, 0), up = p(-0.1, 0.09, 0.26), low = p(-0.1, -0.1, 0.26), under = p(-0.05, -0.34, 0);
      const A = p(0.42, 0.42, 0), B = p(0.98, 0.2, 0), C = p(1.5, 0.27, 0), D = p(1.46, 0.13, 0.15), E = p(1.64, 0.0, 0);
      const F = p(0.5, 0.36, 0.27), G = p(0.8, 0.13, 0.2), H = p(0.3, -0.02, 0.42), I = p(1.08, -0.02, 0.2), J = p(0.4, -0.16, 0.27), K = p(0.95, -0.06, 0);
      this.kind = KIND.head;
      const list: [V, V, V][] = [[top, F, A], [top, up, F], [up, H, F], [up, low, H], [low, J, H], [A, F, B], [F, G, B], [F, H, G], [G, H, I], [B, G, I], [B, D, C], [B, I, D], [C, D, E], [D, I, E], [H, J, I]];
      for (const [a, b, c] of list) tri(a, b, c, q);
      this.kind = KIND.red;
      tri(I, K, E, q); // roof of the mouth
      tri(I, J, K, q);
      // the lower jaw turns round the line between its two corners
      const drop = ([x, y, z]: V): V => {
        const [c, s] = [Math.cos(-jaw), Math.sin(-jaw)];
        const [X, Y] = [x - 0.4, y + 0.16];
        return [0.4 + X * c - Y * s, -0.16 + X * s + Y * c, z];
      };
      const L = drop(p(1.36, -0.15, 0)), M = drop(p(0.92, -0.17, 0.17)), N = drop(p(0.9, -0.36, 0)), T = drop(p(0.86, -0.14, 0));
      tri(J, T, M, q);
      tri(M, T, L, q);
      this.kind = KIND.head;
      tri(J, M, N, q);
      tri(M, L, N, q);
      tri(low, under, J, q);
      tri(under, N, J, q);
      // teeth
      for (let i = 0; i < 4; i++) {
        const u = 0.12 + i * 0.22;
        const e: V = [lerp(I[0], E[0], u), lerp(I[1], E[1], u), lerp(I[2], E[2], u)];
        tri(e, [e[0] + 0.045, e[1] - (i === 3 ? 0.17 : 0.1), e[2] * 0.97], [e[0] + 0.09, e[1] + 0.01, e[2] * 0.86], q);
      }
      // eye: dark paper under a pointed lid
      this.kind = KIND.ink;
      const out = 0.012 * q;
      const eye = (x: number, y: number, z: number): V => [x, y, z * q + out];
      tri(eye(0.56, 0.24, 0.262), eye(0.62, 0.13, 0.268), eye(0.75, 0.17, 0.222), q);
      this.kind = KIND.red;
      this.crown(P, q, time, k, f, wave);
    }
    P(1.2, 0, 0).forEach((x, i) => (this.head[i] = x));
  }

  /** Horns, ears, mane, beard and whiskers of one side: all of them flaps with one crease along the middle. */
  private crown(P: (x: number, y: number, z: number) => V, q: number, time: number, k: number, f: Frame, wave: number): void {
    const up = f.u;
    const flap = (root: readonly [V, V], tip: V, at: number, rise = 0.05): void => {
      const o = snap(time, TIMES.flaps + at, 0.4);
      const [a, b] = [P(root[0][0], root[0][1], root[0][2] * q), P(root[1][0], root[1][1], root[1][2] * q)];
      const t0 = P(tip[0], tip[1], tip[2] * q);
      const t = press(hinge(t0, a, b, (1 - o) * 150 * deg * q), a, f.s, o);
      if (q > 0) this.flap(a, b, t, up, rise * k * o, k);
      else this.flap(b, a, t, up, rise * k * o, k);
    };
    this.kind = KIND.head;
    // horn: a long blade and a branch
    flap([[0.5, 0.36, 0.1], [0.3, 0.4, 0.2]], [-0.55, 1.12, 0.42], 0.0, 0.07);
    flap([[0.12, 0.62, 0.17], [-0.02, 0.68, 0.24]], [0.12, 1.1, 0.42], 0.18, 0.04);
    this.kind = KIND.red;
    flap([[0.24, 0.3, 0.27], [0.24, 0.08, 0.34]], [-0.22, 0.34, 0.74], 0.1); // ear
    for (let i = 0; i < 6; i++) {
      const a = (i / 5) * 2.5 - 0.95;
      const [y, z] = [Math.cos(a + 0.9) * 0.34, 0.1 + Math.sin(Math.max(0, a + 0.95) * 0.95 + 0.15) * 0.24];
      const long = 0.85 + 0.22 * Math.sin(i * 2.3);
      const sway = 0.06 * Math.sin(wave * 2.6 + i);
      flap([[0.02, y + 0.09, z], [0.02, y - 0.09, z]], [-0.1 - long, y * 2.0 + sway, z + 0.42], 0.22 + i * 0.13);
    }
    for (let i = 0; i < 2; i++) flap([[0.62 + i * 0.22, -0.34, 0.05], [0.74 + i * 0.22, -0.34, 0.07]], [0.34 + i * 0.22, -0.78, 0.1], 0.9 + i * 0.1, 0.02);
    // whisker: a narrow strip, folded to and fro, that is let out
    const o = snap(time, TIMES.flaps + 1.0, 0.8);
    let a = P(1.38, 0.08, 0.17 * q);
    let b = P(1.42, 0.03, 0.17 * q);
    for (let i = 1; i <= 7; i++) {
      const u = i / 7;
      const x = 1.4 - u * 1.5 * o + (i % 2 ? 0.02 : 0);
      const y = 0.06 + (Math.sin(u * 4.2 + wave * 2) * 0.16 * u - 0.1 * u) * o;
      const z = 0.17 + (0.62 * Math.sin(u * 1.9) + (i % 2 ? 0.05 : -0.02)) * o + u * 0.03;
      const w = 0.028 * (1 - u * 0.8);
      const c = press(P(x, y + w, z * q), f.at, f.s, Math.max(o, 0.05));
      const d = press(P(x, y - w, z * q), f.at, f.s, Math.max(o, 0.05));
      this.tri(a, b, d, [[i, 0], [i, 0.05], [i + 0.2, 0.05]]);
      this.tri(a, d, c, [[i, 0], [i + 0.2, 0.05], [i + 0.2, 0]]);
      [a, b] = [c, d];
    }
  }
}
