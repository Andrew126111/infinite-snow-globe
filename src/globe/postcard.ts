import * as THREE from 'three/webgpu';
import type { AssetScope } from '../materials/assets';
import { noise } from '../materials/noise';
import { float, mix, smoothstep, texture, uv, vec2, vec3 } from '../core/tsl';
import { CARD_H, CARD_W, paintCard } from '../ui/paintings';
import type { WorldId } from '../worlds/types';

/** Where the card stands: seen from the visitor, degrees around the globe and distance in glass radii. */
export interface CardSpot {
  angle: number;
  away: number;
}
export const CARD_SPOT: CardSpot = { angle: 62, away: 2.35 };

/**
 * A picture postcard of the place inside the globe, standing in a slotted block of wood next to it.
 * `eye` is where the visitor ends up; the card turns to them.
 */
export class Postcard {
  readonly group = new THREE.Group();
  private readonly card: THREE.Mesh;

  constructor(scope: AssetScope, readonly id: WorldId, name: string, stand: THREE.Vector3, radius: number, eye: THREE.Vector3, spot: CardSpot = CARD_SPOT) {
    const picture = scope.own(new THREE.CanvasTexture(paintCard(id, name)));
    picture.colorSpace = THREE.SRGBColorSpace;
    picture.anisotropy = 8;
    const h = radius * 1.42;
    const w = (h * CARD_W) / CARD_H;

    const paper = new THREE.MeshStandardNodeMaterial({ side: THREE.FrontSide });
    const print = texture(picture, uv()).rgb;
    const worn = smoothstep(0.62, 0.8, noise(uv().mul(vec2(1.3, 0.9))).r).mul(0.12);
    paper.colorNode = mix(print, vec3(0.86, 0.8, 0.68), worn);
    paper.roughnessNode = float(0.55);
    // it faces away from most lamps; a little light of its own keeps the picture readable
    paper.emissiveNode = print.mul(0.07);
    const back = new THREE.MeshStandardNodeMaterial({ color: 0xe6dac0, roughness: 0.9 });
    const wood = new THREE.MeshStandardNodeMaterial({ color: 0x4a2c1c, roughness: 0.55 });

    const lean = new THREE.Group();
    this.card = new THREE.Mesh(new THREE.PlaneGeometry(w, h), paper);
    this.card.position.y = h / 2 + radius * 0.05;
    const reverse = new THREE.Mesh(this.card.geometry, back);
    reverse.position.copy(this.card.position);
    reverse.position.z = -radius * 0.008;
    reverse.rotation.y = Math.PI;
    lean.add(this.card, reverse);
    lean.rotation.x = -0.17;
    const block = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, radius * 0.13, radius * 0.3), wood);
    block.position.y = radius * 0.065;
    this.group.add(lean, block);
    for (const m of [this.card, reverse, block]) m.castShadow = m.receiveShadow = true;

    const to = Math.atan2(eye.x - stand.x, eye.z - stand.z);
    const at = to + (spot.angle * Math.PI) / 180;
    this.group.position.set(stand.x + Math.sin(at) * radius * spot.away, stand.y, stand.z + Math.cos(at) * radius * spot.away);
    this.group.rotation.y = Math.atan2(eye.x - this.group.position.x, eye.z - this.group.position.z);
    this.group.updateMatrixWorld(true);
  }

  hit(ray: THREE.Raycaster): boolean {
    return ray.intersectObject(this.card).length > 0;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
  }
}
