import { Vector3 } from 'three/webgpu';
import { clamp, rng } from '../core/math';

/** One piece of broken glass: a convex polygon on the unit sphere. */
export interface ShardCell {
  center: Vector3;
  /** corners in order, unit length */
  corners: Vector3[];
  /** angle between the impact point and the shard centre */
  angle: number;
  random: number;
}

/**
 * Breaks a unit sphere into uneven shards around an impact point.
 *
 * Real glass breaks into long radial splinters crossed by rings, tiny near the impact and large far
 * away. So seeds are thrown on rings whose spacing grows with distance, with a lot of jitter, and
 * each shard is the Voronoi cell of its seed. A cell is found by starting with a big polygon and
 * cutting it with the bisector plane of every other seed. All planes pass through the sphere centre,
 * so ordinary polygon clipping works directly on direction vectors.
 */
export function fractureSphere(impact: Vector3, count: number, seed = 7): ShardCell[] {
  const random = rng(seed);
  const n = impact.clone().normalize();
  const tangent = new Vector3(0, 1, 0).cross(n);
  if (tangent.lengthSq() < 1e-6) tangent.set(1, 0, 0);
  tangent.normalize();
  const bitangent = new Vector3().crossVectors(n, tangent);

  const seeds: Vector3[] = [];
  const add = (angle: number, turn: number): void => {
    const s = Math.sin(angle);
    seeds.push(
      new Vector3()
        .addScaledVector(n, Math.cos(angle))
        .addScaledVector(tangent, s * Math.cos(turn))
        .addScaledVector(bitangent, s * Math.sin(turn))
        .normalize(),
    );
  };
  for (let i = 0; i < count; i++) {
    const f = (i + 0.5) / count;
    // most seeds crowd the impact; the rest cover the far side with big plates
    const angle = Math.PI * (0.9 * Math.pow(f, 1.75) + 0.1 * f) * (0.85 + 0.3 * random());
    // the golden angle spreads the turns; the snap to rough spokes makes splinters
    const spokes = 11 + Math.floor(angle * 9);
    const turn = i * 2.39996;
    const snapped = (Math.round((turn / (2 * Math.PI)) * spokes) / spokes) * 2 * Math.PI;
    add(clamp(angle, 0.012, Math.PI - 0.02), snapped + (random() - 0.5) * 0.42);
  }

  const cells: ShardCell[] = [];
  const plane = new Vector3();
  const seedT = new Vector3();
  const seedB = new Vector3();
  for (let i = 0; i < seeds.length; i++) {
    const c = seeds[i]!;
    seedT.set(0.31, 0.93, 0.17).cross(c).normalize();
    seedB.crossVectors(c, seedT);
    let poly: Vector3[] = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      poly.push(
        c.clone().multiplyScalar(0.28).addScaledVector(seedT, Math.cos(a)).addScaledVector(seedB, Math.sin(a)).normalize(),
      );
    }
    for (let j = 0; j < seeds.length && poly.length > 2; j++) {
      if (j === i) continue;
      // keep the side that is closer to seed i
      plane.subVectors(c, seeds[j]!);
      if (plane.lengthSq() < 1e-10) continue;
      poly = clipCone(poly, plane);
    }
    if (poly.length < 3) continue;
    const center = new Vector3();
    for (const p of poly) center.add(p);
    center.normalize();
    cells.push({ center, corners: poly, angle: Math.acos(clamp(center.dot(n), -1, 1)), random: random() });
  }
  return cells;
}

/** Clips a convex polygon of directions by a plane through the origin, keeping dot(p, plane) >= 0. */
function clipCone(poly: Vector3[], plane: Vector3): Vector3[] {
  const out: Vector3[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const da = a.dot(plane);
    const db = b.dot(plane);
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) out.push(new Vector3().lerpVectors(a, b, da / (da - db)).normalize());
  }
  return out;
}

/** Solid angle of a convex spherical polygon; the areas of all shards must add up to 4*pi. */
export function sphericalArea(corners: readonly Vector3[]): number {
  let area = 0;
  const a = corners[0]!;
  for (let i = 1; i < corners.length - 1; i++) {
    const b = corners[i]!;
    const c = corners[i + 1]!;
    const triple = Math.abs(a.dot(new Vector3().crossVectors(b, c)));
    area += 2 * Math.atan2(triple, 1 + a.dot(b) + b.dot(c) + c.dot(a));
  }
  return area;
}
