import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { breathe } from '../../core/slices';
import { type N, vec3 } from '../../core/tsl';
import { windowGlass } from '../street/materials';
import { Mesher } from '../street/mesher';
import type { StreetSpace } from '../street/space';
import { Kit, type Paint, words } from './kit';

/**
 * A city bus on its last round, forty feet long. No operator's name or livery: white with a dark blue
 * belt. The front is at z = 0 and it drives towards +z; the vertex shader moves it, so lamp and screen
 * light slides over the bodywork as it passes.
 */
export async function bus(space: StreetSpace): Promise<THREE.Group> {
  const L = 12.2;
  const W = 2.55;
  const half = W / 2;
  const shift = (p: N): N => p.add(vec3(space.tram.x, 0, space.tram.z));
  const kit = new Kit();
  const white: Paint = { color: 0xc3c9cc, rough: 0.25, snow: 1.2 };
  const blue: Paint = { color: 0x0e2a5e, rough: 0.22 };
  const black: Paint = { color: 0x08090a, rough: 0.45 };
  const glass: Paint = { color: 0x0b0e12, rough: 0.06 };
  const lamp = (glow: number, power: number): Paint => ({ color: 0xffffff, rough: 0.2, glow, power });

  // body in three layers: skirt, belt, roof; the windows sit between belt and roof
  kit.add(new RoundedBoxGeometry(W, 0.86, L, 3, 0.09), white, 0, 0.78, -L / 2);
  kit.add(new RoundedBoxGeometry(W + 0.012, 0.3, L + 0.012, 2, 0.05), blue, 0, 1.2, -L / 2);
  kit.add(new RoundedBoxGeometry(W, 0.56, L, 4, 0.2), white, 0, 2.86, -L / 2);
  kit.add(new RoundedBoxGeometry(1.7, 0.3, 2.6, 2, 0.08), white, 0, 3.2, -L + 2.2).add(new RoundedBoxGeometry(1.5, 0.22, 2, 2, 0.08), white, 0, 3.17, -3.4);
  await breathe();
  // posts between the windows
  const panes = 8;
  for (const s of [-1, 1]) for (let i = 0; i <= panes; i++) kit.box(black, 0.05, 1.3, i === 0 || i === panes ? 0.16 : 0.07, s * (half - 0.035), 1.95, -0.06 - (i / panes) * (L - 0.14));
  // wheels in dark arches
  for (const s of [-1, 1]) for (const z of [-2.6, -8.9]) {
    kit.add(new THREE.CylinderGeometry(0.56, 0.56, 0.02, 28), black, s * (half - 0.002), 0.55, z, [0, 0, Math.PI / 2]);
    kit.add(new THREE.CylinderGeometry(0.47, 0.47, 0.28, 28), { color: 0x0d0d0e, rough: 0.9 }, s * (half - 0.13), 0.47, z, [0, 0, Math.PI / 2]);
    kit.add(new THREE.CylinderGeometry(0.27, 0.29, 0.03, 20), { color: 0x8a8d90, rough: 0.3 }, s * (half + 0.012), 0.47, z, [0, 0, Math.PI / 2]);
  }
  await breathe();
  // doors on the kerb side
  for (const z of [-1.15, -6.4]) for (const d of [-0.33, 0.33]) kit.add(new RoundedBoxGeometry(0.03, 2.05, 0.6, 1, 0.012), glass, -half - 0.004, 1.42, z + d);
  // face: a big windscreen, where it is going, wipers, bumper, a rack for bicycles
  kit.add(new RoundedBoxGeometry(W - 0.2, 1.24, 0.05, 2, 0.02), glass, 0, 1.86, -0.012);
  kit.box(black, 0.04, 1.2, 0.03, 0, 1.86, 0.012);
  kit.add(new RoundedBoxGeometry(W - 0.3, 0.36, 0.05, 2, 0.02), black, 0, 2.74, 0.004);
  await breathe();
  words(kit, 'HAPPY NEW YEAR', 0.0245, lamp(0xffb040, 5), 0, 2.74, 0.034);
  kit.bar(black, [-0.95, 1.26, 0.05], [-0.25, 1.5, 0.04], 0.013).bar(black, [0.95, 1.26, 0.05], [0.25, 1.5, 0.04], 0.013);
  kit.add(new RoundedBoxGeometry(W, 0.24, 0.2, 2, 0.06), black, 0, 0.42, 0.02);
  for (const x of [-0.8, 0, 0.8]) kit.bar({ color: 0x9a9da0, rough: 0.35 }, [x, 0.55, 0.1], [x, 0.62, 0.62], 0.018);
  for (const z of [0.3, 0.62]) kit.bar({ color: 0x9a9da0, rough: 0.35 }, [-0.85, 0.6, z], [0.85, 0.6, z], 0.018);
  for (const s of [-1, 1]) {
    kit.add(new RoundedBoxGeometry(0.4, 0.17, 0.05, 2, 0.02), lamp(0xfff0d8, 20), s * 0.92, 0.79, 0.004);
    kit.add(new RoundedBoxGeometry(0.16, 0.12, 0.05, 2, 0.02), lamp(0xff9a20, 1.6), s * 1.12, 1.0, 0.004);
    kit.box(lamp(0xff1808, 2.2), 0.16, 0.34, 0.03, s * 1.08, 1.12, -L - 0.004);
    kit.bar(black, [s * half, 2.5, -0.1], [s * (half + 0.24), 2.42, 0.2], 0.018);
    kit.add(new RoundedBoxGeometry(0.17, 0.4, 0.1, 2, 0.03), black, s * (half + 0.24), 2.2, 0.22);
    for (const x of [0.25, 0.45]) kit.box(lamp(0xffa030, 1.8), 0.1, 0.04, 0.03, s * x, 3.06, -0.05);
  }
  kit.add(new RoundedBoxGeometry(W - 0.5, 0.8, 0.04, 2, 0.015), glass, 0, 2.05, -L - 0.004);
  // the shade is placed on the middle of the bus, not on its nose
  kit.at.setPosition(0, 0, -L / 2);
  kit.shade(W + 0.5, L + 0.6);

  await breathe();
  const panesMesh = new Mesher();
  for (const s of [-1, 1] as const) {
    panesMesh.origin = [s * (half - 0.05), 0, 0];
    panesMesh.sDir = [0, 0, -s];
    panesMesh.oDir = [s, 0, 0];
    const w = (L - 0.14) / panes;
    for (let i = 0; i < panes; i++) {
      const a = s > 0 ? 0.06 + i * w : -0.06 - (i + 1) * w;
      panesMesh.tag = [((i * 0.37 + (s > 0 ? 0.11 : 0.63)) % 1) * 0.7 + 0.28, 1.35, w, 1.25];
      panesMesh.quad([a, 1.32, 0], [a + w, 1.32, 0], [a + w, 2.6, 0], [a, 2.6, 0], [0, 0, 1], [-w / 2, 0, w / 2, 0, w / 2, 1.28, -w / 2, 1.28]);
    }
  }
  const group = await kit.build(space, true, shift);
  group.add(new THREE.Mesh(await panesMesh.build(), windowGlass(space, true, false, shift)));
  group.traverse((o) => (o.frustumCulled = false));
  return group;
}
