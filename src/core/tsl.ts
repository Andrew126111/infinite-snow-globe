/**
 * Three's shading language (TSL), re-exported with loose types.
 *
 * The official TSL typings give every node an exact generic type, and long shader expressions
 * quickly turn into type puzzles that say nothing about whether the shader is right. Shader code is
 * checked by the GPU compiler and by the screenshot tests instead. Everything that is NOT shader
 * code stays under full strict typing.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as TSL from 'three/tsl';

/** A shader node of any type. */
export type N = any;
const t = TSL as any;

export const {
  Fn, If, Loop, Break, Discard, select, uniform, attribute, varying, vertexStage, struct, uniformArray,
  float, int, uint, bool, vec2, vec3, vec4, mat3, color,
  positionLocal, positionWorld, positionView, positionGeometry, positionViewDirection,
  normalLocal, normalWorld, normalView, normalGeometry, normalMap, tangentLocal,
  cameraPosition, cameraViewMatrix, cameraProjectionMatrix, modelWorldMatrix, modelViewMatrix,
  screenUV, viewportSharedTexture, screenCoordinate, screenSize, uv, texture, cubeTexture, frontFacing, faceDirection,
  mix, smoothstep, step, clamp, saturate, sin, cos, tan, abs, floor, fract, mod, pow, exp, log2, max, min,
  dot, cross, normalize, length, distance, reflect, refract, sqrt, atan, acos, sign, oneMinus, round, ceil,
  hash, instanceIndex, instancedArray, vertexColor, vertexIndex, dFdx, dFdy, fwidth, lights,
  mx_noise_float, mx_noise_vec3, mx_fractal_noise_float, materialColor, materialRoughness,
  renderOutput, luminance, PI, TWO_PI, interleavedGradientNoise, instancedBufferAttribute, output, materialEmissive, varyingProperty, fog, attributeArray, textureLevel, normalFlat,
} = t as Record<string, any>;
