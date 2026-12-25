import * as THREE from 'three/webgpu';
import { CONFIG, QUALITY, type QualityLevel, type QualitySettings } from '../config';
import { type N, uniform } from './tsl';

/** Owns the renderer, the quality level and the size of the picture. */
export class Gpu {
  readonly renderer: THREE.WebGPURenderer;
  quality: QualitySettings;
  /** extra resolution scale driven by measured frame time */
  resolution = 1;
  private slow = 0;
  private fast = 0;

  private constructor(
    readonly canvas: HTMLCanvasElement,
    public level: QualityLevel,
    forceWebGL: boolean,
  ) {
    this.quality = QUALITY[level];
    this.renderer = new THREE.WebGPURenderer({ canvas, antialias: false, alpha: false, forceWebGL, reversedDepthBuffer: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NoToneMapping; // tone mapping happens at the end of the lens pass
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false; // several render calls make up one frame
  }

  static async create(canvas: HTMLCanvasElement, level: QualityLevel, forceWebGL: boolean): Promise<Gpu> {
    const gpu = new Gpu(canvas, level, forceWebGL);
    await gpu.renderer.init();
    return gpu;
  }

  get isWebGPU(): boolean {
    return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  }

  resize(width: number, height: number): THREE.Vector2 {
    const affordable = Math.sqrt((this.quality.megapixels * 1e6) / (width * height));
    const ratio = Math.min(window.devicePixelRatio || 1, this.quality.maxPixelRatio, affordable) * this.resolution;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    return this.renderer.getDrawingBufferSize(new THREE.Vector2());
  }

  /** Lowers or raises resolution when frames are consistently slow or fast. Returns true when it changed. */
  adapt(frameMs: number, dt: number): boolean {
    const a = CONFIG.adapt;
    this.slow = frameMs > a.slowMs ? this.slow + dt : Math.max(0, this.slow - dt);
    this.fast = frameMs < a.fastMs ? this.fast + dt : 0;
    if (this.slow > a.settleSeconds && this.resolution > a.minScale) {
      this.resolution = Math.max(a.minScale, this.resolution * a.step);
      this.slow = this.fast = 0;
      return true;
    }
    if (this.fast > a.settleSeconds * 4 && this.resolution < 1) {
      this.resolution = Math.min(1, this.resolution / a.step);
      this.slow = this.fast = 0;
      return true;
    }
    return false;
  }

  /** HDR colour + depth target that later passes can read. */
  target(size: THREE.Vector2): THREE.RenderTarget {
    const rt = new THREE.RenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: this.quality.msaa, depthBuffer: true });
    rt.depthTexture = new THREE.DepthTexture(size.x, size.y, THREE.FloatType);
    rt.texture.generateMipmaps = false;
    return rt;
  }
}

/**
 * The numbers a shader needs to go between screen, depth and world for one camera.
 * Kept separate from Three's built-in camera nodes because shaders here look through TWO cameras.
 */
export class CameraUniforms {
  readonly position = uniform(new THREE.Vector3());
  readonly world = uniform(new THREE.Matrix4());
  readonly viewProjection = uniform(new THREE.Matrix4());
  /** projection terms that turn a depth value back into metres */
  readonly depthTerms = uniform(new THREE.Vector4(0, 1, 1, 0));
  /** tangent of half the field of view, x and y */
  readonly tan = uniform(new THREE.Vector2(1, 1));

  update(camera: THREE.PerspectiveCamera): void {
    const e = camera.projectionMatrix.elements;
    // depth runs 0..1 on WebGPU and with reversed depth, but -1..1 on plain WebGL
    const zeroToOne = camera.coordinateSystem === THREE.WebGPUCoordinateSystem || camera.reversedDepth;
    this.depthTerms.value.set(e[10], e[14], zeroToOne ? 1 : 2, zeroToOne ? 0 : -1);
    this.tan.value.set(1 / e[0]!, 1 / e[5]!);
    this.position.value.copy(camera.position);
    this.world.value.copy(camera.matrixWorld);
    this.viewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  }

  /** Distance along the view axis, in metres, from a raw depth value. */
  viewDistance(depth: N): N {
    const d = this.depthTerms;
    return d.y.div(depth.mul(d.z).add(d.w).add(d.x)).max(1e-5);
  }
}

/** Makes a camera match the renderer's depth convention before its matrices are read. */
export function prepareCamera(camera: THREE.PerspectiveCamera, renderer: THREE.WebGPURenderer): void {
  camera.coordinateSystem = renderer.coordinateSystem;
  (camera as unknown as { _reversedDepth: boolean })._reversedDepth = renderer.reversedDepthBuffer;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}
