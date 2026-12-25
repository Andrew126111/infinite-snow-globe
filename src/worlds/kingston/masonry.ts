import { rng } from '../../core/math';
import { Mesher } from '../street/mesher';

/** Everything a building here can be made of. */
export type Key =
  | 'pale' // split-faced limestone of the library
  | 'rock' // rough grey Kingston limestone of the old halls
  | 'tan' // smoother brown-grey limestone of the fifties
  | 'dressed' // cut stone: sills, arches, pilasters
  | 'brick'
  | 'concrete'
  | 'slate'
  | 'copper' // green patina
  | 'metal' // dark grey sheet
  | 'iron' // rails, rods, window frames
  | 'white' // painted wood
  | 'door'
  | 'glass' // windows with rooms behind them
  | 'curtain' // big sheets of glass between steel mullions
  | 'banner' // cloth on the lamp posts
  | 'yellow' // traffic signals
  | 'bulb' // lamp glass
  | 'paint' // anything small: its colour, and how much it glows, are in the tag
  | 'snow';

type V3 = readonly [number, number, number];
export type Part = Partial<Record<Key, Mesher>>;

export interface Opening {
  /** centre along the wall, sill height, width, total height */
  s: number;
  y: number;
  w: number;
  h: number;
  /** round or pointed top; it is part of `h` */
  top?: 'round' | 'pointed';
  /** how deep the glass sits */
  deep?: number;
  /** glazing bars: columns, rows */
  bars?: readonly [number, number];
  /** 0..1.25 brightness of the room; undefined = by chance */
  lit?: number;
  fill?: 'glass' | 'curtain' | 'door' | 'none';
  /** one big lit room behind it instead of a small private one */
  hall?: boolean;
  /** far away: only the pane, no frame */
  simple?: boolean;
  /** width of the cut-stone border; 0 = none */
  trim?: number;
}

/** Height of an arch at `u`, 0..1 across its width, as a fraction of the width. */
export function archAt(top: Opening['top'], u: number): number {
  if (!top) return 0;
  const x = Math.abs(u - 0.5);
  if (top === 'round') return Math.sqrt(Math.max(0, 0.25 - x * x));
  // pointed: two arcs as wide as the opening, each centred on the opposite springing
  return Math.sqrt(Math.max(0, 1 - (x + 0.5) ** 2));
}
const ARCH = { round: 0.5, pointed: 0.866 } as const;

/**
 * Draws buildings wall by wall.
 *
 * Call `face` to choose a wall by its two ends; the outside is on your right as you go from the
 * first to the second. After that everything is given in metres along the wall, up, and out of it.
 */
export class Builder {
  readonly parts = new Map<string, Part>();
  readonly random = rng(4711);
  /** chance that a window is lit, and how brightly */
  litChance = 0.2;
  width = 0;
  /** windows you can knock on: where they are and which room is behind them */
  readonly windows: { at: [number, number, number]; size: number; seed: number }[] = [];
  private part!: Part;
  private origin: V3 = [0, 0, 0];
  private sDir: V3 = [1, 0, 0];
  private oDir: V3 = [0, 0, 1];
  private home = 0;
  private shade = 1;

  /** Starts a building. `home` is its distance from the middle of the globe; 0 = it stands inside the globe. */
  begin(part: string, home: number, shade = 1): this {
    let p = this.parts.get(part);
    if (!p) this.parts.set(part, (p = {}));
    this.part = p;
    this.home = home;
    this.shade = shade;
    return this;
  }
  m(key: Key): Mesher {
    const m = (this.part[key] ??= new Mesher());
    m.origin = this.origin;
    m.sDir = this.sDir;
    m.oDir = this.oDir;
    m.home = this.home;
    m.shade = this.shade;
    return m;
  }

  face(x0: number, z0: number, x1: number, z1: number): this {
    this.width = Math.hypot(x1 - x0, z1 - z0);
    const s: V3 = [(x1 - x0) / this.width, 0, (z1 - z0) / this.width];
    this.origin = [x0, 0, z0];
    this.sDir = s;
    this.oDir = [s[2], 0, -s[0]];
    return this;
  }
  /** Same, but from a point and the way out of the wall; s = 0 is at the point. */
  facing(x: number, z: number, nx: number, nz: number): this {
    const l = Math.hypot(nx, nz);
    this.origin = [x, 0, z];
    this.oDir = [nx / l, 0, nz / l];
    this.sDir = [-nz / l, 0, nx / l];
    return this;
  }
  /** Plain world axes: s = x, o = z. */
  world(): this {
    this.origin = [0, 0, 0];
    this.sDir = [1, 0, 0];
    this.oDir = [0, 0, 1];
    return this;
  }

  /** Any flat four-sided (or, with c = d, three-sided) surface; `out` tells which side is outside. */
  poly(key: Key, a: V3, b: V3, c: V3, d: V3, out: V3, ao = 1): void {
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n: [number, number, number] = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) || 1;
    n = [n[0] / len, n[1] / len, n[2] / len];
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = [-n[0], -n[1], -n[2]];
    const lu = Math.hypot(...u) || 1;
    const e: V3 = [u[0] / lu, u[1] / lu, u[2] / lu];
    const f: V3 = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]];
    const st = (p: V3): [number, number] => {
      const q: V3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
      return [q[0] * e[0] + q[1] * e[1] + q[2] * e[2], Math.abs(q[0] * f[0] + q[1] * f[1] + q[2] * f[2])];
    };
    this.m(key).quad(a, b, c, d, n, [...st(a), ...st(b), ...st(c), ...st(d)] as [number, number, number, number, number, number, number, number], [ao, ao, ao, ao]);
  }

  /**
   * A wall with holes in it. `roof` gives the height of its top edge along the wall, for gables.
   * The wall is cut into upright strips at every edge of every opening; each strip is then filled
   * between the openings that cross it.
   */
  wall(key: Key, s0: number, s1: number, y0: number, y1: number, openings: readonly Opening[] = [], o = 0, roof?: { peak: number; ridge: number }): void {
    const m = this.m(key);
    const top = (s: number): number => (roof ? y1 + (roof.ridge - y1) * Math.max(0, s < roof.peak ? (s - s0) / (roof.peak - s0) : (s1 - s) / (s1 - roof.peak)) : y1);
    const cuts = new Set<number>([s0, s1]);
    if (roof) cuts.add(roof.peak);
    for (const w of openings) cuts.add(w.s - w.w / 2).add(w.s + w.w / 2);
    const xs = [...cuts].filter((s) => s >= s0 - 1e-6 && s <= s1 + 1e-6).sort((a, b) => a - b);
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i]!;
      const b = xs[i + 1]!;
      if (b - a < 1e-4) continue;
      const mid = (a + b) / 2;
      const holes = openings.filter((w) => Math.abs(w.s - mid) < w.w / 2).sort((p, q) => p.y - q.y);
      let y = y0;
      for (const w of holes) {
        m.wall(a, b, y, w.y, o, y < 0.6 ? 0.7 : 1, 1);
        y = w.y + w.h;
      }
      const [ta, tb] = [top(a), top(b)];
      if (Math.min(ta, tb) > y || roof) m.quad([a, y, o], [b, y, o], [b, tb, o], [a, ta, o], [0, 0, 1], [a, y, b, y, b, tb, a, ta], [y < 0.6 ? 0.7 : 1, y < 0.6 ? 0.7 : 1, 1, 1]);
    }
    for (const w of openings) this.opening(key, w, o);
  }

  private opening(wallKey: Key, w: Opening, o: number): void {
    const deep = w.deep ?? 0.28;
    const half = w.w / 2;
    const rise = w.top ? ARCH[w.top] * w.w : 0;
    const spring = w.y + w.h - rise;
    const steps = w.top ? 10 : 1;
    const arc: [number, number][] = [];
    for (let i = 0; i <= steps; i++) arc.push([w.s - half + (w.w * i) / steps, w.top ? spring + archAt(w.top, i / steps) * w.w : w.y + w.h]);
    const wall = this.m(wallKey);
    const trim = w.trim ?? 0.16;
    const cut = this.m(trim > 0 ? 'dressed' : wallKey);
    const end = w.y + w.h;
    // the corners between a curved top and its square hole
    if (w.top)
      for (let i = 0; i < steps; i++) {
        const [a, b] = [arc[i]!, arc[i + 1]!];
        wall.quad([a[0], a[1], o], [b[0], b[1], o], [b[0], end, o], [a[0], end, o], [0, 0, 1], [a[0], a[1], b[0], b[1], b[0], end, a[0], end]);
      }
    // sides, sill and underside of the arch
    cut.quad([w.s - half, w.y, o - deep], [w.s - half, w.y, o], [w.s - half, spring, o], [w.s - half, spring, o - deep], [1, 0, 0], [0, w.y, deep, w.y, deep, spring, 0, spring], [0.5, 1, 1, 0.5]);
    cut.quad([w.s + half, w.y, o - deep], [w.s + half, w.y, o], [w.s + half, spring, o], [w.s + half, spring, o - deep], [-1, 0, 0], [0, w.y, deep, w.y, deep, spring, 0, spring], [0.5, 1, 1, 0.5]);
    for (let i = 0; i < steps; i++) {
      const [a, b] = [arc[i]!, arc[i + 1]!];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      cut.quad([a[0], a[1], o - deep], [b[0], b[1], o - deep], [b[0], b[1], o], [a[0], a[1], o], [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, 0], [a[0], 0, b[0], 0, b[0], deep, a[0], deep], [0.4, 0.4, 0.7, 0.7]);
    }
    if (trim > 0) {
      const proud = 0.05;
      if (w.top) {
        // ring of wedge-shaped stones
        const centre = w.s;
        for (let i = 0; i < steps; i++) {
          const [a, b] = [arc[i]!, arc[i + 1]!];
          const push = (p: [number, number]): [number, number] => {
            const dx = p[0] - centre;
            const dy = p[1] - spring + (w.top === 'pointed' ? w.w * 0.15 : 0);
            const l = Math.hypot(dx, dy) || 1;
            return [p[0] + (dx / l) * trim * 1.4, p[1] + (dy / l) * trim * 1.4];
          };
          const [c, d] = [push(b), push(a)];
          cut.quad([a[0], a[1], o + proud], [b[0], b[1], o + proud], [c[0], c[1], o + proud], [d[0], d[1], o + proud], [0, 0, 1], [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]]);
          const l = Math.hypot(c[0] - d[0], c[1] - d[1]) || 1;
          cut.quad([d[0], d[1], o + proud], [c[0], c[1], o + proud], [c[0], c[1], o], [d[0], d[1], o], [-(c[1] - d[1]) / l, (c[0] - d[0]) / l, 0], [d[0], 0, c[0], 0, c[0], proud, d[0], proud]);
        }
      } else cut.box(w.s - half - trim, w.s + half + trim, end, end + trim * 1.5, o, o + proud, 'k');
      cut.box(w.s - half - trim, w.s + half + trim, w.y - 0.14, w.y, o, o + 0.1, 'k');
      if (w.w > 0.5 && this.home === 0) this.m('snow').snow(w.s - half - trim, w.s + half + trim, w.y, o - 0.05, o + 0.1, 0.07, this.random, 3);
      else if (w.w > 0.5) this.m('snow').box(w.s - half - trim + 0.03, w.s + half + trim - 0.03, w.y, w.y + 0.05, o - 0.1, o + 0.09, 'kb');
    }

    const fill = w.hall ? 'curtain' : (w.fill ?? 'glass');
    if (fill === 'none') return;
    const pane = this.m(fill);
    const back = o - deep;
    if (fill !== 'door') pane.tag = [this.random(), w.lit ?? (this.random() < this.litChance ? 0.45 + this.random() * 0.6 : 0.012), w.hall ? 1 : w.w, w.h];
    if (fill === 'glass') this.windows.push({ at: [this.origin[0] + this.sDir[0] * w.s, w.y + w.h / 2, this.origin[2] + this.sDir[2] * w.s], size: Math.max(w.w, w.h) * 0.6, seed: pane.tag![0] });
    // the pane, in strips so it follows the arch
    const uv = (s: number, y: number): [number, number] => (fill === 'curtain' ? [s, y] : [s - w.s, y - w.y]);
    for (let i = 0; i < steps; i++) {
      const [a, b] = [arc[i]!, arc[i + 1]!];
      pane.quad([a[0], w.y, back], [b[0], w.y, back], [b[0], b[1], back], [a[0], a[1], back], [0, 0, 1], [...uv(a[0], w.y), ...uv(b[0], w.y), ...uv(b[0], b[1]), ...uv(a[0], a[1])] as [number, number, number, number, number, number, number, number]);
    }
    if ((fill !== 'glass' && !w.hall) || w.simple) return;
    // frame and glazing bars
    const [columns, rows] = w.bars ?? [w.w > 1 ? 2 : 1, 2];
    const bar = this.m('white');
    const f = 0.06;
    const g = 0.022;
    bar.box(w.s - half, w.s - half + f, w.y, spring, back, back + 0.05, 'kbt');
    bar.box(w.s + half - f, w.s + half, w.y, spring, back, back + 0.05, 'kbt');
    bar.box(w.s - half, w.s + half, w.y, w.y + f, back, back + 0.05, 'kblr');
    if (!w.top) bar.box(w.s - half, w.s + half, end - f, end, back, back + 0.05, 'ktlr');
    for (let i = 1; i < columns; i++) {
      const u = i / columns;
      const s = w.s - half + w.w * u;
      bar.box(s - g, s + g, w.y, spring + archAt(w.top, u) * w.w, back, back + 0.04, 'kbt');
    }
    for (let j = 1; j < rows; j++) {
      const y = w.y + ((spring - w.y) * j) / (w.top ? rows - 1 : rows);
      bar.box(w.s - half, w.s + half, y - (j === rows >> 1 ? 0.035 : g), y + g, back, back + 0.045, 'klr');
    }
  }

  /** Straight box in world axes with snow on its flat top. */
  block(key: Key, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, snow = 0.3, skip = 'b'): void {
    this.world();
    this.m(key).box(x0, x1, y0, y1, z0, z1, skip + (snow ? 't' : ''));
    if (snow) this.flatRoof(x0, x1, z0, z1, y1, snow);
  }
  /** Snow lying behind a low parapet. */
  flatRoof(x0: number, x1: number, z0: number, z1: number, y: number, depth = 0.3): void {
    this.world();
    this.m('snow').box(x0 + 0.05, x1 - 0.05, y - 0.3, y - 0.45 + depth, z0 + 0.05, z1 - 0.05, 'b');
    const cope = this.m('dressed');
    for (const [a, b, c, d] of [[x0 - 0.08, x1 + 0.08, z0 - 0.08, z0 + 0.3], [x0 - 0.08, x1 + 0.08, z1 - 0.3, z1 + 0.08], [x0 - 0.08, x0 + 0.3, z0, z1], [x1 - 0.3, x1 + 0.08, z0, z1]] as const) cope.box(a, b, y - 0.35, y + 0.08, c, d, '');
  }

  /** Two slopes and an overhang. `along` is the direction of the ridge. */
  gableRoof(x0: number, x1: number, z0: number, z1: number, eave: number, ridge: number, along: 'x' | 'z', over = 0.35, key: Key = 'slate'): void {
    this.world();
    const P = (a: number, y: number, b: number): V3 => (along === 'x' ? [a, y, b] : [b, y, a]);
    const [a0, a1, b0, b1] = along === 'x' ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
    const mid = (b0 + b1) / 2;
    const drop = ((ridge - eave) / (mid - b0)) * over;
    const lift = 0.12;
    for (const [b, dir] of [[b0 - over, -1], [b1 + over, 1]] as const) {
      const low = eave - drop + lift;
      this.poly(key, P(a0 - over, low, b), P(a1 + over, low, b), P(a1 + over, ridge + lift, mid), P(a0 - over, ridge + lift, mid), P(0, 1, dir * 0.6));
      this.poly('dressed', P(a0 - over, low - 0.16, b), P(a1 + over, low - 0.16, b), P(a1 + over, low, b), P(a0 - over, low, b), P(0, 0, dir), 0.8);
      // underside of the overhang
      this.poly('dressed', P(a0 - over, low - 0.16, b), P(a1 + over, low - 0.16, b), P(a1 + over, eave - 0.05, mid + (b - mid) * 0.96), P(a0 - over, eave - 0.05, mid + (b - mid) * 0.96), P(0, -1, 0), 0.4);
    }
  }
  /** Stone edge on top of a gable. Call after `face`. */
  coping(s0: number, s1: number, eave: number, ridge: number, peak = (s0 + s1) / 2, thick = 0.4, rise = 0.35): void {
    for (const [a, b] of [[s0, peak], [s1, peak]] as const) {
      const dir = Math.sign(b - a);
      const p: V3[] = [[a - dir * 0.2, eave - 0.1, 0.1], [b, ridge, 0.1], [b, ridge + rise * 1.3, 0.1], [a - dir * 0.2, eave + rise, 0.1]];
      const q = p.map((v): V3 => [v[0], v[1], -thick]);
      this.poly('dressed', p[0]!, p[1]!, p[2]!, p[3]!, [0, 0, 1]);
      this.poly('dressed', q[0]!, q[1]!, q[2]!, q[3]!, [0, 0, -1]);
      this.poly('dressed', p[3]!, p[2]!, q[2]!, q[3]!, [0, 1, 0]);
      this.poly('dressed', p[0]!, p[1]!, q[1]!, q[0]!, [0, -1, 0], 0.5);
      this.poly('dressed', p[0]!, p[3]!, q[3]!, q[0]!, [-dir, 0, 0]);
    }
  }
  /** Roof with four slopes; the ridge runs along the longer side. */
  hipRoof(x0: number, x1: number, z0: number, z1: number, eave: number, ridge: number, over = 0.5, key: Key = 'slate'): void {
    this.world();
    const [a, b, c, d] = [x0 - over, x1 + over, z0 - over, z1 + over];
    const half = Math.min(b - a, d - c) / 2;
    const [r0, r1]: [V3, V3] = b - a > d - c ? [[a + half, ridge, (c + d) / 2], [b - half, ridge, (c + d) / 2]] : [[(a + b) / 2, ridge, c + half], [(a + b) / 2, ridge, d - half]];
    const long = b - a > d - c;
    const A: V3 = [a, eave, c];
    const B: V3 = [b, eave, c];
    const C: V3 = [b, eave, d];
    const D: V3 = [a, eave, d];
    this.poly(key, A, B, long ? r1 : r0, r0, [0, 1, -0.5]);
    this.poly(key, D, C, long ? r1 : r1, long ? r0 : r1, [0, 1, 0.5]);
    this.poly(key, A, D, long ? r0 : r1, r0, [-0.5, 1, 0]);
    this.poly(key, B, C, r1, long ? r1 : r0, [0.5, 1, 0]);
    this.poly('dressed', A, B, C, D, [0, -1, 0], 0.4);
    this.m('dressed').box(a, b, eave - 0.2, eave, c, d, 'tb');
  }
  /** Round or many-sided tower: wall, or cone when r1 = 0. */
  drum(key: Key, x: number, z: number, r0: number, r1: number, y0: number, y1: number, sides = 14): void {
    this.world();
    const m = this.m(key);
    const slope = Math.hypot(y1 - y0, r0 - r1) || 1;
    for (let i = 0; i < sides; i++) {
      const [a, b] = [(i / sides) * Math.PI * 2, ((i + 1) / sides) * Math.PI * 2];
      const c = (a + b) / 2;
      const p = (r: number, t: number, y: number): V3 => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
      const k = (y1 - y0) / slope;
      const l = r0 * (Math.PI * 2) / sides;
      m.quad(p(r0, a, y0), p(r0, b, y0), p(r1, b, y1), p(r1, a, y1), [Math.cos(c) * k, (r0 - r1) / slope, Math.sin(c) * k], [i * l, y0, (i + 1) * l, y0, (i + 1) * l, y0 + slope, i * l, y0 + slope]);
    }
  }
  rod(a: V3, b: V3, r: number, key: Key = 'iron', sides = 5): void {
    this.m(key).rod(a, b, r, sides);
  }
}

/** Evenly spaced copies of one opening. */
export const row = (n: number, from: number, step: number, o: Omit<Opening, 's'>): Opening[] => Array.from({ length: n }, (_, i) => ({ ...o, s: from + i * step }));
