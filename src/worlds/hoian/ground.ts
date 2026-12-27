import * as THREE from 'three/webgpu';
import { type N, Discard, Fn, abs, cameraPosition, dot, float, floor, fract, max, min, mix, normalize, positionWorld, pow, reflect, smoothstep, vec2, vec3, vec4 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import { LANDS, OLD_BANK, type P2, QUAY, SOUTH_BANK, WEST_BANK } from './plan';
import type { Shape } from './shape';
import { KIND, type Paint } from './shape';
import type { HoiAnSpace } from './space';

/** The streets: old stone slabs and patched cement, wet from the rain that has just stopped. */
export function ground(space: HoiAnSpace): THREE.Mesh {
  const g = new THREE.ShapeGeometry(LANDS.map((l) => new THREE.Shape(l.map(([x, z]) => new THREE.Vector2(x, -z)))));
  g.rotateX(-Math.PI / 2).translate(0, QUAY, 0);
  const m = new THREE.MeshBasicNodeMaterial();
  m.colorNode = Fn(() => {
    const p = positionWorld;
    Discard(space.within(p).lessThan(0.5));
    // slabs lie along the river
    const q = vec2(p.x.mul(0.898).add(p.z.mul(0.44)), p.z.mul(0.898).sub(p.x.mul(0.44))).toVar();
    const row = floor(q.y.div(0.46)).toVar();
    const st = vec2(q.x.div(0.92).add(fract(row.mul(0.417))), q.y.div(0.46)).toVar();
    const cell = floor(st).toVar();
    const f = fract(st).sub(0.5).abs().toVar();
    const gap = min(f.x.oneMinus().sub(0.5).mul(0.92), f.y.oneMinus().sub(0.5).mul(0.46)).toVar();
    const each = noise(cell.mul(0.0273).add(0.002)).level(0).b.toVar();
    const wide = noise(p.xz.div(9.7)).toVar();
    const fine = noise(p.xz.div(1.13)).toVar();
    const away = cameraPosition.sub(p).toVar();
    const far = away.length().toVar();
    const joint = smoothstep(0.004, 0.02, gap).mul(0.6).add(0.4);
    const seams = mix(joint, float(0.86), smoothstep(14, 40, far));
    const albedo = mix(vec3(0.125, 0.115, 0.1), vec3(0.075, 0.073, 0.07), wide.r).mul(each.mul(0.45).add(0.72)).mul(fine.g.mul(0.6).add(0.62)).mul(seams).toVar();
    // water stands where the stones have sunk
    const pool = smoothstep(0.47, 0.6, wide.g.mul(0.6).add(fine.r.mul(0.28)).add(each.mul(0.09))).toVar();
    const tilt = vec2(each.sub(0.5).mul(0.03), fine.g.sub(0.5).mul(0.09)).mul(pool.mul(-0.93).add(1)).toVar();
    const n = normalize(vec3(tilt.x, 1, tilt.y.add(fine.r.sub(0.5).mul(0.07).mul(pool.oneMinus())))).toVar();
    const v = away.div(far).toVar();
    const fresnel = pow(max(dot(n, v), 0).oneMinus(), 4.2).mul(0.9).add(0.045).toVar();
    const r = reflect(v.negate(), n).toVar();
    r.y.assign(abs(r.y).max(0.02));
    const blur = mix(float(3.2), float(0.4), pool);
    const seen: N = space.wetReflection(p, r, blur).toVar();
    const plain = space.haze(r).mul(1.2).add(space.lamps(vec3(p.x.add(r.x.mul(4)), 2, p.z.add(r.z.mul(4)))).mul(0.24));
    const back = mix(plain, seen.rgb, seen.a);
    const wet = mix(float(0.5), float(1), pool).mul(seams);
    return vec4(space.light(p, n, albedo.mul(mix(float(1), float(0.55), pool))).add(back.mul(fresnel).mul(wet)), 1);
  })();
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'ground';
  mesh.frustumCulled = false;
  return mesh;
}

/** The river walls with their edge of long stones, the round stone posts and the steps of the landings. */
export async function quays(s: Shape, breathe: () => Promise<void>): Promise<void> {
  const stone: Paint = { color: 0x6a6456, kind: KIND.stone, gloss: 0.4 };
  const edge: Paint = { color: 0x8a8373, kind: KIND.stone, gloss: 0.5 };
  for (const bank of [OLD_BANK, WEST_BANK, SOUTH_BANK] as readonly (readonly P2[])[])
    for (let i = 0; i + 1 < bank.length; i++) {
      await breathe();
      const [a, b] = [bank[i]!, bank[i + 1]!];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [dx, dz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const [nx, nz] = [dz, -dx];
      const n = Math.max(1, Math.round(len / 14));
      for (let k = 0; k < n; k++) {
        const p = (t: number, out: number, y: number) => [a[0] + dx * t + nx * out, y, a[1] + dz * t + nz * out] as const;
        const [t0, t1] = [(len * k) / n, (len * (k + 1)) / n];
        const uv = [[t0, 0], [t1, 0], [t1, QUAY], [t0, QUAY]] as const;
        s.at().quad(stone, p(t0, 0.12, 0), p(t1, 0.12, 0), p(t1, 0, QUAY), p(t0, 0, QUAY), uv, [nx, 0, nz]);
        s.quad(edge, p(t0, 0.1, QUAY - 0.12), p(t1, 0.1, QUAY - 0.12), p(t1, 0.1, QUAY + 0.09), p(t0, 0.1, QUAY + 0.09), null, [nx, 0, nz]);
        s.quad(edge, p(t0, 0.1, QUAY + 0.09), p(t1, 0.1, QUAY + 0.09), p(t1, -0.34, QUAY + 0.09), p(t0, -0.34, QUAY + 0.09), null, [0, 1, 0]);
        s.quad(edge, p(t0, -0.34, QUAY), p(t1, -0.34, QUAY), p(t1, -0.34, QUAY + 0.09), p(t0, -0.34, QUAY + 0.09), null, [-nx, 0, -nz]);
      }
      // low round posts, as along Bach Dang street
      for (let t = 2; t < len - 1; t += 4.4) {
        const [x, z] = [a[0] + dx * t - nx * 0.16, a[1] + dz * t - nz * 0.16];
        if (Math.hypot(x + 62, z - 52) > 150) continue;
        s.at(x, QUAY + 0.09, z).turned({ color: 0xa39c8a, kind: KIND.plaster, gloss: 0.2 }, [[0.12, 0], [0.12, 0.2], [0.17, 0.24], [0.17, 0.34], [0.1, 0.4], [0, 0.41]], 0, 0, 0, 10);
      }
    }
}

/** Stone steps down to the boats. (x, z) is a point on the edge, `turn` looks out over the water. */
export function steps(s: Shape, x: number, z: number, turn: number, wide: number): void {
  s.at(x, 0, z, turn);
  const p: Paint = { color: 0x777061, kind: KIND.stone, gloss: 0.5 };
  for (let i = 0; i < 6; i++) s.box(p, -wide / 2, -0.01, i * 0.34 - 0.1, wide / 2, QUAY - (i + 0.4) * 0.19, i * 0.34 + 0.26, 'bk');
}
