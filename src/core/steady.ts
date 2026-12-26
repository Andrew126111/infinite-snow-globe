import type * as THREE from 'three/webgpu';

/**
 * Hangs every light directly in the scene. The set of lights is part of every shader in a scene, so a
 * lamp in a group that is hidden at first would rebuild the whole world in one frame when it appears.
 */
export function steadyLights(scene: THREE.Scene): void {
  const inside: THREE.Light[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight && o.parent !== scene) inside.push(o as THREE.Light);
  });
  for (const light of inside) scene.attach(light);
}
