import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, abs, dot, float, fract, mix, normalView, normalWorld, positionGeometry, positionViewDirection, pow, smoothstep, vec3, vec4 } from '../../core/tsl';
import type { Art } from './art';
import type { Batch, Paint } from './batch';
import { STALL } from './plan';
import type { Prints } from './prints';
import type { TokyoSpace } from './space';

/** Radius of the globe you can enter. */
export const GLASS = 0.13;
/** Small globes on the shelf: x, y, z, radius. The one in front is not among them. */
const LITTLE = [[0.42, 0.14, -0.52, 0.055], [0.42, 0.14, -0.36, 0.05], [0.44, 0.14, 0.38, 0.06], [0.42, 0.14, 0.56, 0.05], [0.72, 0.34, -0.66, 0.06], [0.72, 0.34, -0.44, 0.055], [0.72, 0.34, -0.2, 0.06], [0.72, 0.34, 0.04, 0.052], [0.72, 0.34, 0.28, 0.06], [0.72, 0.34, 0.52, 0.055], [0.72, 0.34, 0.74, 0.05]] as const;

/**
 * A stall with New Year goods in the temple yard: round red dolls, white arrows, bells, and snow
 * globes. The buyer stands on its left side, so behind it lie the river and the tall tower.
 */
export function stall(b: Batch, p: Prints, art: Art, space: TokyoSpace): THREE.Group {
  const { x, z, top } = STALL;
  const random = rng(17);
  const wood: Paint = { c: 0x6b4427, rough: 0.6 };
  b.place(x, 0, z, 0, () => {
    b.box({ c: 0x4a2f1e, rough: 0.75 }, 1.0, top - 0.05, 2.5, 0.35, 0, 0);
    b.box(wood, 1.12, 0.05, 2.62, 0.34, top - 0.05, 0);
    // the cloth under the globe
    b.box({ c: 0x8d1f18, rough: 0.9 }, 0.62, 0.006, 0.9, 0.06, top, 0);
    // two steps at the back
    b.box(wood, 0.26, 0.1, 2.3, 0.44, top, 0);
    b.box(wood, 0.26, 0.3, 2.3, 0.72, top, 0);
    for (const e of [-1.3, 1.3]) { b.box(wood, 0.07, 2.75, 0.07, -0.2, 0, e); b.box(wood, 0.07, 2.4, 0.07, 1.7, 0, e); }
    b.paint({ c: 0x2a3a63, rough: 0.85, snow: 0.3 });
    b.quad([-0.6, 2.62, -1.5], [-0.6, 2.62, 1.5], [1.9, 2.38, 1.5], [1.9, 2.38, -1.5]);
    b.quad([-0.6, 2.62, 1.5], [-0.6, 2.62, -1.5], [1.9, 2.38, -1.5], [1.9, 2.38, 1.5]);
    // the lamp that lights it all
    b.lathe({ c: 0xffffff, glow: 0xffd9a0, power: 5 }, [[0, -0.06], [0.055, 0], [0.04, 0.07], [0.014, 0.1]], -0.35, 2.25, 0.1, 10);
    b.box({ c: 0x20160f }, 0.012, 0.2, 0.012, -0.35, 2.34, 0.1);
    const doll = (dx: number, y: number, dz: number, k: number, white = false): void => {
      b.lathe({ c: white ? 0xe9e2d4 : 0xb92015, rough: 0.38 }, [[0, 0], [k * 0.7, 0.004], [k * 0.96, k * 0.45], [k, k * 0.9], [k * 0.86, k * 1.45], [k * 0.5, k * 1.85], [0, k * 1.95]], dx, y, dz, 16);
      b.lathe({ c: 0xf2e0c6, rough: 0.6 }, [[0, 0], [k * 0.5, 0], [k * 0.52, k * 0.4], [k * 0.4, k * 0.66], [0, k * 0.68]], dx - k * 0.5, y + k * 0.86, dz, 12);
      for (const e of [-1, 1]) {
        b.box({ c: 0x120e0c }, 0.006, k * 0.16, k * 0.15, dx - k * 1.015, y + k * 1.14, dz + e * k * 0.2);
        b.bar({ c: 0x120e0c }, [dx - k * 0.99, y + k * 1.36, dz + e * k * 0.08], [dx - k * 0.93, y + k * 1.42, dz + e * k * 0.38], k * 0.09);
        b.bar({ c: 0xd2a63e, rough: 0.4 }, [dx - k * 0.92, y + k * 0.5, dz + e * k * 0.2], [dx - k * 0.82, y + k * 0.34, dz + e * k * 0.5], k * 0.06);
      }
      b.box({ c: 0xd2a63e, rough: 0.4 }, 0.006, k * 0.3, k * 0.09, dx - k * 0.97, y + k * 0.38, dz);
    };
    for (let i = 0; i < 6; i++) doll(-0.02 + (i % 2) * 0.14, top + 0.006, -1.16 + i * 0.105, 0.05 + (i % 3) * 0.012, i === 4);
    for (let i = 0; i < 5; i++) doll(0.02 + (i % 2) * 0.13, top + 0.006, 0.68 + i * 0.115, 0.052 + ((i + 1) % 3) * 0.013, i === 1);
    for (let i = 0; i < 4; i++) doll(0.42, top + 0.1, 0.72 + i * 0.12, 0.042);
    for (let i = 0; i < 4; i++) doll(0.42, top + 0.1, -1.08 + i * 0.12, 0.042, i === 2);
    // white arrows with a bell and a tablet in a tall vase
    b.lathe({ c: 0x3b4a5a, rough: 0.35 }, [[0.08, 0], [0.12, 0.1], [0.1, 0.26], [0.115, 0.3]], 0.72, top + 0.3, 0.98, 14);
    for (let i = 0; i < 9; i++) {
      const [a, e]: [number, number, number][] = [[0.72, top + 0.4, 0.98], [0.72 + (random() - 0.5) * 0.28, top + 1.1 + random() * 0.12, 0.98 + (random() - 0.5) * 0.42]];
      b.bar({ c: 0xeee6d6, rough: 0.7 }, a!, e!, 0.012);
      b.bar({ c: 0xf6f1e6, rough: 0.8 }, [e![0], e![1] - 0.14, e![2]], e!, 0.035, 0.008);
      b.lathe({ c: 0xd8ac3c, rough: 0.25 }, [[0, 0], [0.016, 0.014], [0, 0.03]], e![0], e![1] - 0.24, e![2] + 0.02, 8);
      b.bar({ c: 0xc22a1c, rough: 0.8 }, [e![0], e![1] - 0.17, e![2]], [e![0] - 0.02, e![1] - 0.3, e![2] + 0.03], 0.01);
    }
    // wooden feet of the small globes, and a felt ring for the big one
    for (const [dx, y, dz, r] of LITTLE) b.lathe({ c: 0x5b3319, rough: 0.4 }, [[r * 0.95, 0], [r * 0.92, r * 0.35], [r * 0.72, r * 0.62]], dx, top + y - 0.04, dz, 18);
    // paper cranes and small bells on threads from the roof
    for (let i = 0; i < 16; i++) {
      const [dx, dz, y] = [-0.3 + random() * 0.5, -1.2 + i * 0.16, 1.72 + random() * 0.36];
      if (Math.abs(dz) < 0.3) continue;
      b.bar({ c: 0xc9c1ae }, [dx, y, dz], [dx, 2.56, dz], 0.003);
      const c = [0xd23a28, 0xf0e8d8, 0xd9a63a, 0x3f6fa0][i % 4]!;
      b.paint({ c, rough: 0.8 });
      for (const e of [1, -1]) {
        b.tri([dx, y, dz], [dx - 0.02, y + 0.05, dz + e * 0.075], [dx + 0.03, y + 0.01, dz]);
        b.tri([dx, y, dz], [dx + 0.03, y + 0.01, dz], [dx - 0.02, y + 0.05, dz + e * 0.075]);
      }
      b.tri([dx, y, dz - 0.004], [dx - 0.075, y + 0.06, dz], [dx, y, dz + 0.004]).tri([dx, y, dz + 0.004], [dx - 0.075, y + 0.06, dz], [dx, y, dz - 0.004]);
      b.tri([dx, y, dz - 0.004], [dx + 0.08, y + 0.045, dz], [dx, y, dz + 0.004]).tri([dx, y, dz + 0.004], [dx + 0.08, y + 0.045, dz], [dx, y, dz - 0.004]);
    }
  });
  p.sign(art.stall, 2.6, 0.5, x - 0.62, 2.36, z, -Math.PI / 2, 0.8, 0, 0.2);
  p.sign(art.goods[2]!, 2.4, 1.1, x + 1.72, 1.6, z, -Math.PI / 2, 0.3);
  p.lantern(art.wish[2]!, 0.2, 0.52, x - 0.66, 1.75, z - 1.62, -Math.PI / 2, 1.1, { ribs: 7, sides: 20 });
  p.lantern(art.red, 0.2, 0.5, x - 0.66, 1.75, z + 1.62, -Math.PI / 2, 1.5, { ribs: 7, sides: 20 });

  // what is inside the small ones: a hill of snow with a red gate or a green tree, and falling flakes
  const g = new THREE.Group();
  const own = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 16), glass(space), LITTLE.length);
  LITTLE.forEach(([dx, y, dz, r], i) => own.setMatrixAt(i, new THREE.Matrix4().makeScale(r, r, r).setPosition(x + dx, top + y + r * 0.95, z + dz)));
  own.renderOrder = 3;
  g.add(own);
  return g;
}
function glass(space: TokyoSpace): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  m.colorNode = Fn(() => {
    const facing = abs(dot(normalView, positionViewDirection)).toVar();
    const rim = pow(facing.oneMinus(), 2.6);
    const p: N = positionGeometry;
    const snow = smoothstep(-0.18, -0.24, p.y.add(p.x.mul(0.2).sin().mul(0.1)));
    const flake = smoothstep(0.14, 0.05, fract(p.mul(4.6).add(vec3(0, space.time.mul(0.12), 0))).sub(0.5).length());
    const shine = pow(dot(normalWorld, vec3(-0.5, 0.82, 0.12).normalize()).max(0), 60).mul(2.4);
    const lit = vec3(1, 0.78, 0.52).mul(space.stallLamp);
    const c = mix(vec3(0.05, 0.07, 0.11), vec3(0.62, 0.64, 0.68), snow).add(flake.mul(0.28)).mul(lit).mul(0.6).add(lit.mul(rim.mul(0.5).add(shine)));
    return vec4(c, float(0.42).add(snow.mul(0.4)).add(rim.mul(0.5)).add(shine).min(1));
  })();
  return m;
}
