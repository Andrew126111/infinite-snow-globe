import * as THREE from 'three/webgpu';
import { Mesher } from '../street/mesher';
import { attribute, float, uv, vec3 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import { FIGURE, groundAt } from './plan';
import type { CampusSpace } from './space';

/**
 * Someone under a red umbrella, standing aside and looking up at the clock.
 *
 * Small and out of the light on purpose. When time stops for everything else, this umbrella
 * keeps turning: it runs on real time.
 */
export class Umbrella {
  readonly group = new THREE.Group();
  private canopy!: THREE.Mesh;

  private constructor() {}
  static async create(space: CampusSpace): Promise<Umbrella> {
    const u = new Umbrella();
    await u.build(space);
    return u;
  }

  private async build(space: CampusSpace): Promise<void> {
    const y = groundAt(FIGURE.x, FIGURE.z).y;
    // the figure's light is worked out where it really stands, so its material uses `matt`
    const cloth = (rgb: readonly [number, number, number], vary = 0.4, side: THREE.Side = THREE.FrontSide): THREE.Material => {
      const m = new THREE.MeshStandardNodeMaterial({ side, roughness: 0.85 });
      const c = vec3(...rgb).mul(noise(uv().mul(1.3)).g.mul(vary).add(1 - vary / 2)).mul(attribute('ao', 'float'));
      m.colorNode = c;
      m.lightsNode = space.lightsNode;
      m.emissiveNode = space.matt(c).add(c.mul(float(0.01)));
      return m;
    };
    const lathe = (profile: readonly (readonly [number, number])[], sides: number, wide = 1): Mesher => {
      const m = new Mesher();
      m.sDir = [1, 0, 0];
      m.oDir = [0, 0, 1];
      m.append(new THREE.LatheGeometry(profile.map(([x, h]) => new THREE.Vector2(x, h)), sides), new THREE.Matrix4().makeScale(wide, 1, 1));
      return m;
    };
    const coat = lathe([[0.2, 0.5], [0.255, 0.5], [0.235, 0.8], [0.185, 1.02], [0.2, 1.22], [0.195, 1.36], [0.12, 1.45], [0.07, 1.48]], 18, 1.15);
    for (const s of [-1, 1]) {
      coat.rod([s * 0.21, 1.36, 0], [s * 0.25, 1.08, 0.05], 0.055, 8);
      coat.rod([s * 0.25, 1.08, 0.05], [s * (s > 0 ? 0.12 : 0.24), s > 0 ? 1.2 : 0.84, s > 0 ? 0.24 : 0.1], 0.045, 8);
    }
    const dark = lathe([[0.001, 1.72], [0.06, 1.715], [0.1, 1.67], [0.108, 1.6], [0.09, 1.52], [0.05, 1.46]], 14);
    for (const s of [-1, 1]) {
      dark.rod([s * 0.085, 0.55, 0], [s * 0.085, 0.08, 0.01], 0.06, 8);
      dark.box(s * 0.085 - 0.05, s * 0.085 + 0.05, 0, 0.09, -0.08, 0.17, 'b');
    }
    const red = new Mesher();
    red.sDir = [1, 0, 0];
    red.oDir = [0, 0, 1];
    const ribs = 8;
    const rings = 6;
    const spot = (i: number, j: number): [number, number, number] => {
      const k = j / rings;
      const a = (i / (ribs * 3)) * Math.PI * 2;
      const sag = i % 3 === 0 ? 0 : 0.035 * k * k; // cloth hangs in between the ribs
      const r = 0.56 * Math.sin(k * 1.35) / Math.sin(1.35) - sag * 0.6;
      return [Math.cos(a) * r, 0.24 * Math.cos(k * 1.5) - sag, Math.sin(a) * r];
    };
    for (let i = 0; i < ribs * 3; i++)
      for (let j = 0; j < rings; j++) {
        const [a, b, c, d] = [spot(i, j), spot(i + 1, j), spot(i + 1, j + 1), spot(i, j + 1)];
        const mid = (i + 0.5) / (ribs * 3) * Math.PI * 2;
        const slope = (j + 0.5) / rings;
        red.quad(a, b, c, d, [Math.cos(mid) * slope * 0.9, 1 - slope * 0.55, Math.sin(mid) * slope * 0.9], [i, j, i + 1, j, i + 1, j + 1, i, j + 1]);
      }
    const stick = new Mesher();
    stick.sDir = [1, 0, 0];
    stick.oDir = [0, 0, 1];
    stick.rod([0, -0.72, 0], [0, 0.29, 0], 0.009, 6);
    for (let i = 0; i < ribs; i++) {
      const p = spot(i * 3, rings);
      stick.rod([0, -0.1, 0], [p[0] * 0.55, 0.13, p[2] * 0.55], 0.004, 3);
    }
    const mesh = async (m: Mesher, mat: THREE.Material): Promise<THREE.Mesh> => new THREE.Mesh(await m.build(), mat);
    this.canopy = await mesh(red, cloth([0.52, 0.018, 0.016], 0.25, THREE.DoubleSide));
    const held = new THREE.Group();
    held.position.set(0.12, 1.86, 0.2);
    held.rotation.set(-0.16, 0, 0.1);
    held.add(this.canopy, await mesh(stick, cloth([0.03, 0.03, 0.03])));
    const person = new THREE.Group();
    person.add(await mesh(coat, cloth([0.05, 0.052, 0.062])), await mesh(dark, cloth([0.022, 0.02, 0.02])), held);
    person.position.set(FIGURE.x, y - 0.03, FIGURE.z);
    person.rotation.y = -0.95; // towards the tower
    this.group.add(person);
  }

  /** @param time real seconds, never the clock of this world */
  update(time: number): void {
    this.canopy.rotation.y = time * 0.35 + Math.sin(time * 0.5) * 0.5;
  }
}
