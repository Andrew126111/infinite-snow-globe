import { Vector3 } from 'three/webgpu';
import { clamp, noise1, rng } from '../core/math';

/** One piece of broken glass: a patch of the unit sphere with a slightly ragged outline. */
export interface ShardCell {
  center: Vector3;
  /** outline in order, unit length */
  corners: Vector3[];
  /** angle between the impact point and the shard centre */
  angle: number;
  random: number;
}

/** Polar coordinates around the impact: how far from it, and in which direction. */
type Polar = [angle: number, turn: number];

/**
 * Breaks a unit sphere into shards around an impact point, the way real glass goes.
 *
 * Long cracks shoot outwards from the impact and fork as they travel; shorter ones run across
 * between them, never lining up with their neighbours. So the glass is built as wedges. Each wedge
 * is cut into pieces at random distances, and splits into two wedges once it gets too wide. Pieces
 * are tiny splinters near the impact and big plates far away. Some are cut again corner to corner,
 * which gives the sharp triangles you expect in broken glass.
 */
export function fractureSphere(impact: Vector3, count: number, seed = 7): ShardCell[] {
  // the size of the pieces that gives about the requested number
  let grain = 1;
  let cells = cut(impact, grain, seed);
  for (let i = 0; i < 9 && Math.abs(cells.length - count) > count * 0.04; i++) {
    grain *= Math.pow(cells.length / count, 0.62);
    cells = cut(impact, grain, seed);
  }
  return cells;
}

function cut(impact: Vector3, grain: number, seed: number): ShardCell[] {
  const random = rng(seed);
  const n = impact.clone().normalize();
  const tangent = new Vector3(0, 1, 0).cross(n);
  if (tangent.lengthSq() < 1e-6) tangent.set(1, 0, 0);
  tangent.normalize();
  const bitangent = new Vector3().crossVectors(n, tangent);

  /** Every crack wanders a little. The wander fades out at the impact and at the far pole. */
  const point = ([angle, turn]: Polar): Vector3 => {
    const s = Math.sin(angle);
    return new Vector3()
      .addScaledVector(n, Math.cos(angle))
      .addScaledVector(tangent, s * Math.cos(turn))
      .addScaledVector(bitangent, s * Math.sin(turn))
      .normalize();
  };
  // Neighbouring pieces share these functions, so their edges fit together exactly.
  const radial = (id: number, turn: number, angle: number): Polar => [
    angle,
    turn + (noise1(angle * 5, id) * 0.09 + noise1(angle * 23, id + 50) * 0.022) * smoothstepUp(angle),
  ];
  /** A crack running across: `angle` away from the impact, between two directions. */
  interface Ring {
    id: number;
    angle: number;
    from: number;
    to: number;
  }
  const ringStep = (angle: number): number => clamp(0.06 / Math.max(Math.sin(angle), 0.05), 0.05, 0.5);
  const onRing = (r: Ring, turn: number): Polar => {
    // ragged in the middle, exact at both ends, where it meets the long cracks
    const edge = clamp(Math.min(turn - r.from, r.to - turn) / ringStep(r.angle));
    return [r.angle * (1 + (noise1(turn * 4, r.id) * 0.07 + noise1(turn * 17, r.id + 90) * 0.03) * edge), turn];
  };

  const cells: ShardCell[] = [];
  const finish = (outline: Polar[]): void => {
    const corners = outline.map(point).filter((p, i, all) => p.distanceToSquared(all[(i + 1) % all.length]!) > 1e-9);
    if (corners.length < 3) return;
    const center = new Vector3();
    // weight by edge length, so many points on one side do not pull the centre over
    corners.forEach((p, i) => {
      const q = corners[(i + 1) % corners.length]!;
      center.addScaledVector(p.clone().add(q), p.distanceTo(q));
    });
    center.normalize();
    cells.push({ center, corners, angle: Math.acos(clamp(center.dot(n), -1, 1)), random: random() });
  };

  interface Line {
    id: number;
    turn: number;
  }
  let nextId = 1;
  /** Points along a long crack between two distances, at every step of a shared grid. */
  const alongRadial = (l: Line, from: number, to: number): Polar[] => {
    const out: Polar[] = [];
    const step = 0.07;
    for (let k = 1; k * step < to - 0.008; k++) if (k * step > from * 1.06 + 0.008) out.push(radial(l.id, l.turn, k * step));
    return out;
  };
  const alongRing = (r: Ring, a: number, b: number): Polar[] => {
    const out: Polar[] = [];
    const step = ringStep(r.angle);
    for (let k = Math.floor(a / step) + 1; k * step < b - step * 0.2; k++) if (k * step > a + step * 0.2) out.push(onRing(r, k * step));
    return out;
  };

  const wedge = (left: Line, right: Line, from: Ring): void => {
    let near = from;
    for (;;) {
      const start = near.angle;
      const width = (right.turn - left.turn) * Math.sin(start);
      const length = grain * (0.03 + 0.2 * Math.min(start, 1.7)) * (0.55 + 1.1 * random());
      let end = start + length;
      if (end > 2.75) end = Math.PI;
      const turnA0 = radial(left.id, left.turn, start)[1];
      const turnB0 = radial(right.id, right.turn, start)[1];
      const a1 = radial(left.id, left.turn, end);
      const b1 = radial(right.id, right.turn, end);
      const far: Ring = { id: nextId++, angle: end, from: a1[1], to: b1[1] };
      const a0 = onRing(near, turnA0);
      const b0 = onRing(near, turnB0);
      const inner = start > 0 ? [a0, ...alongRing(near, turnA0, turnB0), b0] : [a0];
      const rightSide = alongRadial(right, start, end);
      const outer = end < Math.PI ? [b1, ...alongRing(far, a1[1], b1[1]).reverse(), a1] : [b1];
      const leftSide = alongRadial(left, start, end).reverse();
      if (start > 0 && end < Math.PI && random() < 0.42 && width > 0.012) {
        // one more crack, corner to corner
        if (random() < 0.5) {
          finish([...inner, ...rightSide, b1]);
          finish([a0, ...outer, ...leftSide]);
        } else {
          finish([...inner, a1, ...leftSide]);
          finish([b0, ...rightSide, ...outer]);
        }
      } else finish([...inner, ...rightSide, ...outer, ...leftSide]);
      if (end >= Math.PI) return;
      const wide = (right.turn - left.turn) * Math.sin(end);
      if (end < 1.6 && wide > grain * (0.045 + 0.17 * end)) {
        // the crack forks: from here on there are two narrower wedges
        const middle: Line = { id: nextId++, turn: left.turn + (right.turn - left.turn) * (0.36 + 0.28 * random()) };
        wedge(left, middle, far);
        wedge(middle, right, far);
        return;
      }
      near = far;
    }
  };

  const spokes = 9;
  const lines: Line[] = [];
  for (let i = 0; i < spokes; i++) lines.push({ id: nextId++, turn: ((i + (random() - 0.5) * 0.55) / spokes) * Math.PI * 2 });
  for (let i = 0; i < spokes; i++) {
    const a = lines[i]!;
    const b = lines[(i + 1) % spokes]!;
    wedge(a, i === spokes - 1 ? { id: b.id, turn: b.turn + Math.PI * 2 } : b, { id: 0, angle: 0, from: 0, to: 0 });
  }
  return cells;
}

const smoothstepUp = (angle: number): number => {
  const a = clamp(angle / 0.25);
  const b = clamp((Math.PI - angle) / 0.4);
  return a * a * (3 - 2 * a) * b * b * (3 - 2 * b);
};

/** Signed solid angle of a spherical patch seen from its centre; all shards must add up to 4*pi. */
export function sphericalArea(center: Vector3, corners: readonly Vector3[]): number {
  let area = 0;
  for (let i = 0; i < corners.length; i++) {
    const b = corners[i]!;
    const c = corners[(i + 1) % corners.length]!;
    const triple = center.dot(new Vector3().crossVectors(b, c));
    area += 2 * Math.atan2(triple, 1 + center.dot(b) + b.dot(c) + c.dot(center));
  }
  return Math.abs(area);
}
