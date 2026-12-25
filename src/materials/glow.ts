import * as THREE from 'three/webgpu';

/**
 * Material settings for things that only add light: halos, sparks, beams.
 *
 * three's own additive blending also adds to the picture's opacity. Inside a globe that makes the
 * whole square around a glow count as solid, and the room behind the glass turns black there.
 */
export const GLOW = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const;
