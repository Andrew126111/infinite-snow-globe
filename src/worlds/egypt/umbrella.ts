import * as THREE from 'three/webgpu';
import { type N, abs, float, fract, mix, positionGeometry, smoothstep, vec3 } from '../../core/tsl';
import type { EgyptSpace } from './space';

/** Where the traveller stands: at the edge of the camp, looking at the pyramids. */
export const UMBRELLA = { x: -4.6, z: -17.4 } as const;

/** One small person in a long coat, with a red umbrella in a place without rain. They are the traveller of the story, and every place has them. */
export function redUmbrella(space: EgyptSpace, ground: (x: number, z: number) => number): THREE.Group {
  const g = new THREE.Group();
  const lathe = (points: readonly (readonly [number, number])[], seg: number): THREE.LatheGeometry => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  const body = new THREE.MeshStandardNodeMaterial();
  const y = positionGeometry.y;
  const coat: N = mix(vec3(0.035, 0.04, 0.06), vec3(0.42, 0.28, 0.2), smoothstep(1.47, 1.5, y));
  space.finish(body, { albedo: mix(vec3(0.02), coat, smoothstep(0.1, 0.12, y)), rough: float(0.9) });
  const person = new THREE.Mesh(lathe([[0, 0], [0.1, 0], [0.11, 0.1], [0.1, 0.45], [0.23, 0.5], [0.2, 0.85], [0.17, 1.05], [0.21, 1.3], [0.19, 1.4], [0.07, 1.47], [0.06, 1.52], [0.1, 1.6], [0.105, 1.68], [0.07, 1.76], [0, 1.78]], 14), body);
  person.scale.z = 0.72;

  // eight panels of cloth, pulled in between the ribs
  const cloth = lathe([[0.01, 0.3], [0.2, 0.275], [0.4, 0.2], [0.55, 0.09], [0.6, 0]], 48);
  const p = cloth.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const pull = Math.abs(Math.sin(a * 4)) * 0.07;
    const r = Math.hypot(p.getX(i), p.getZ(i)) / 0.6;
    p.setXYZ(i, p.getX(i) * (1 - pull * r), p.getY(i) + pull * r * 0.45, p.getZ(i) * (1 - pull * r));
  }
  cloth.computeVertexNormals();
  const red = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const seam = smoothstep(0.04, 0.0, abs(fract(positionGeometry.z.atan(positionGeometry.x).div(0.7854)).sub(0.5)).sub(0.46).abs());
  space.finish(red, { albedo: vec3(0.72, 0.028, 0.022).mul(seam.mul(-0.4).add(1)), rough: float(0.55), gloss: float(0.2) });
  const umbrella = new THREE.Mesh(cloth, red);
  umbrella.position.set(0.12, 1.72, 0.05);
  umbrella.rotation.z = -0.13;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.0, 6), body);
  pole.position.set(0.17, 1.5, 0.05);
  pole.rotation.z = -0.13;
  g.add(person, umbrella, pole);
  g.position.set(UMBRELLA.x, ground(UMBRELLA.x, UMBRELLA.z), UMBRELLA.z);
  g.rotation.y = 0.9;
  g.name = 'traveller';
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return g;
}
