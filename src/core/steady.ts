import type * as THREE from 'three/webgpu';

// Things that must not change once a world's shaders have been built, or Three builds them again.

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

/**
 * Three builds a different shader for a mesh that draws one copy or none than for one that draws several.
 * A crowd that is empty while it loads would therefore be prepared for nothing and built again when
 * people appear, so give it a few copies while it is being prepared. Returns how to undo that.
 */
export function several(o: THREE.Object3D): () => void {
  const mesh = o as THREE.Object3D & { count?: number };
  const { count } = mesh;
  if (count === undefined || count > 1 || (o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.Sprite).isSprite) return () => undefined;
  mesh.count = 2;
  return () => {
    mesh.count = count;
  };
}
