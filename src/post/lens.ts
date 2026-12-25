import * as THREE from 'three/webgpu';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { CONFIG } from '../config';
import { CameraUniforms, type Gpu } from '../core/gpu';
import {
  type N, Break, Fn, If, Loop, clamp, dot, float, fract, int, interleavedGradientNoise, length, max, mix, renderOutput, screenCoordinate, select,
  smoothstep, texture, uniform, uv, vec2, vec3, vec4, cos, sin, sqrt, luminance,
} from '../core/tsl';

const GOLDEN = 2.39996323;

/**
 * Everything a real lens and film would do to the picture.
 *
 * Pass 1 gathers depth of field and motion blur together: every pixel looks at a spiral of
 * neighbours, stretched along the direction that point of the scene moved since the last frame.
 * Pass 2 adds bloom, exposure, vignette, tone mapping and grain.
 */
export class Lens {
  readonly camera = new CameraUniforms();
  readonly focus = uniform(0.5);
  /** blur circle growth; 0 is a pinhole camera */
  readonly aperture = uniform(1);
  readonly exposure = uniform(1);
  readonly shutter = uniform(CONFIG.post.shutter);
  readonly saturation = uniform(1);
  readonly tint = uniform(new THREE.Color(1, 1, 1));
  readonly vignette = uniform(CONFIG.post.vignette);
  readonly grain = uniform(CONFIG.post.grain);
  readonly fade = uniform(1);
  private readonly aspect = uniform(1.7);
  private readonly time = uniform(0);
  private readonly previousViewProjection = uniform(new THREE.Matrix4());
  private readonly current = new THREE.Matrix4();
  private readonly gathered: THREE.RenderTarget;
  private readonly gatherQuad: THREE.QuadMesh;
  private readonly pipeline: THREE.RenderPipeline;
  private readonly colorNode: N;
  private readonly depthNode: N;

  constructor(
    private readonly gpu: Gpu,
    main: THREE.RenderTarget,
  ) {
    this.gathered = new THREE.RenderTarget(main.width, main.height, { type: THREE.HalfFloatType, depthBuffer: false });
    this.colorNode = texture(main.texture);
    this.depthNode = texture(main.depthTexture!);
    const material = new THREE.NodeMaterial();
    material.fragmentNode = this.buildGather();
    material.depthTest = false;
    material.depthWrite = false;
    this.gatherQuad = new THREE.QuadMesh(material);
    this.pipeline = new THREE.RenderPipeline(gpu.renderer);
    this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = this.buildFinish();
  }

  private buildGather(): N {
    const q = this.gpu.quality;
    const taps = q.bokehTaps;
    const cam = this.camera;
    // radius of the blur disc, as a fraction of picture height
    const coc = (distance: N): N =>
      clamp(distance.sub(this.focus).abs().div(distance).mul(this.aperture).mul(0.02), 0, CONFIG.post.maxCoc);

    return Fn(() => {
      const st = uv();
      const depth = this.depthNode.sample(st).r;
      const distance = cam.viewDistance(depth).toVar();
      const centreCoc = coc(distance).toVar();

      // where was this point one frame ago?
      const ndc = vec2(st.x.mul(2).sub(1), float(1).sub(st.y.mul(2)));
      const viewPoint = vec4(ndc.mul(cam.tan).mul(distance), distance.negate(), 1);
      const worldPoint = cam.world.mul(viewPoint);
      const before = this.previousViewProjection.mul(vec4(worldPoint.xyz, 1));
      const beforeUv = vec2(before.x.div(before.w).mul(0.5).add(0.5), float(0.5).sub(before.y.div(before.w).mul(0.5)));
      const velocity = st.sub(beforeUv).mul(this.shutter).toVar();
      velocity.assign(select(before.w.greaterThan(1e-5), velocity, vec2(0)));
      const speed = length(velocity);
      velocity.mulAssign(CONFIG.post.maxBlurUv).divAssign(max(speed, CONFIG.post.maxBlurUv));

      const centre = this.colorNode.sample(st).rgb.toVar();
      const jitter = interleavedGradientNoise(screenCoordinate.xy.add(fract(this.time).mul(60).floor().mul(5.588))).toVar();
      const blurred = smoothstep(0.0004, 0.0022, centreCoc).toVar();

      // Two loops, and most pixels need at most one of them: sharp ones skip the disc, blurry ones
      // skip the streak, and sharp still ones skip both.
      const bokeh = centre.toVar();
      If(blurred.greaterThan(0), () => {
        const total = centre.toVar();
        const weight = float(1).toVar();
        const maxR = max(centreCoc, 0.0015).toVar();
        // a small blur needs a small search and few samples
        const search = centreCoc.mul(2).add(0.002).min(CONFIG.post.maxCoc).toVar();
        const count = search.div(CONFIG.post.maxCoc).mul(taps).max(Math.min(9, taps)).ceil().toVar();
        Loop({ start: int(1), end: int(taps), type: 'int' }, ({ i }: { i: N }) => {
          If(float(i).greaterThan(count), () => {
            Break();
          });
          const f = float(i).sub(jitter).div(count).toVar();
          const angle = float(i).mul(GOLDEN).add(jitter.mul(6.283));
          const radius = sqrt(f).mul(search).toVar();
          const offset = vec2(cos(angle).div(this.aspect), sin(angle)).mul(radius);
          const tap = st.add(offset).add(velocity.mul(f.sub(0.5))).toVar();
          const tapDistance = cam.viewDistance(this.depthNode.sample(tap).level(0).r).toVar();
          const tapCoc = coc(tapDistance).toVar();
          // things behind the subject may not blur over it
          tapCoc.assign(select(tapDistance.greaterThan(distance), tapCoc.min(maxR.mul(2)), tapCoc));
          const m = smoothstep(radius.sub(0.0012), radius.add(0.0012), tapCoc);
          const c = this.colorNode.sample(tap).level(0).rgb;
          total.addAssign(mix(total.div(weight), c, m));
          weight.addAssign(1);
        });
        bokeh.assign(total.div(weight));
      });

      // plain streak for the part of the picture that is sharp but moving
      const streak = centre.toVar();
      If(blurred.lessThan(1).and(length(velocity).greaterThan(0.0005)), () => {
        Loop({ start: int(1), end: int(q.motionTaps), type: 'int' }, ({ i }: { i: N }) => {
          const f = float(i).sub(jitter).div(q.motionTaps).sub(0.5);
          streak.addAssign(this.colorNode.sample(st.add(velocity.mul(f))).level(0).rgb);
        });
        streak.divAssign(q.motionTaps);
      });
      return vec4(mix(streak, bokeh, blurred), max(centreCoc, smoothstep(0.1, 0.6, length(bokeh.sub(centre))).mul(blurred).mul(0.004)));
    })();
  }

  private buildFinish(): N {
    const src = texture(this.gathered.texture);
    const glow = this.gpu.quality.bloom ? bloom(src, CONFIG.post.bloom, CONFIG.post.bloomRadius, CONFIG.post.bloomThreshold) : null;
    return Fn(() => {
      const st = uv();
      const centred = st.sub(0.5);
      const r2 = dot(centred, centred).toVar();
      // a hint of colour fringing in the far corners, like a fast lens
      const fringe = centred.mul(r2.mul(0.0035));
      const middle = src.sample(st).toVar();
      const c = vec3(src.sample(st.sub(fringe)).r, middle.g, src.sample(st.add(fringe)).b).toVar();
      // The gather used few, randomly turned samples. Where the picture is blurry anyway, average a
      // small ring of neighbours to turn that grain into smooth discs.
      If(middle.a.greaterThan(0.0015), () => {
        const soft = c.toVar();
        const spread = middle.a.mul(0.16).clamp(0, 0.0032).toVar();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + 0.3;
          const r = k % 2 ? 1 : 0.55;
          soft.addAssign(src.sample(st.add(vec2(float(Math.cos(a) * r).div(this.aspect), Math.sin(a) * r).mul(spread))).level(0).rgb);
        }
        c.assign(mix(c, soft.div(9), smoothstep(0.0015, 0.004, middle.a)));
      });
      if (glow) c.addAssign((glow as N).rgb);
      const falloff = float(1).sub(r2.mul(this.vignette).mul(1.9)).max(0);
      c.mulAssign(falloff.mul(falloff).mul(this.exposure).mul(this.tint));
      c.assign(mix(vec3(luminance(c)), c, this.saturation).max(0));
      const film = renderOutput(vec4(c, 1), THREE.AgXToneMapping, THREE.SRGBColorSpace).rgb.toVar();
      // AgX is deliberately flat; put a gentle print contrast back
      film.assign(mix(film, film.mul(film).mul(float(3).sub(film.mul(2))), 0.42));
      const n = interleavedGradientNoise(screenCoordinate.xy.add(fract(this.time.mul(7.13)).mul(97).floor().mul(3.31)));
      const n2 = interleavedGradientNoise(screenCoordinate.yx.add(fract(this.time.mul(3.77)).mul(89).floor().mul(7.17)));
      const g = n.add(n2).sub(1);
      film.addAssign(g.mul(this.grain).mul(float(1).sub(luminance(film).mul(0.7))));
      return vec4(film.mul(this.fade), 1);
    })();
  }

  setSize(size: THREE.Vector2): void {
    this.gathered.setSize(size.x, size.y);
    this.aspect.value = size.x / size.y;
  }

  /** Forget the last frame, so a jump does not smear. Pass a matrix when the world units just changed. */
  resetMotion(previous?: THREE.Matrix4): void {
    if (previous) this.current.copy(previous);
    else this.current.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  }

  /** Last frame's view-projection, for carrying motion blur across a change of world. */
  get lastViewProjection(): THREE.Matrix4 {
    return this.current;
  }

  render(camera: THREE.PerspectiveCamera, time: number): void {
    const { renderer } = this.gpu;
    this.previousViewProjection.value.copy(this.current);
    this.camera.update(camera);
    this.current.copy(this.camera.viewProjection.value);
    this.time.value = time;
    renderer.setRenderTarget(this.gathered);
    this.gatherQuad.render(renderer);
    renderer.setRenderTarget(null);
    this.pipeline.render();
  }

  dispose(): void {
    this.gathered.dispose();
    (this.gatherQuad.material as THREE.Material).dispose();
    this.pipeline.dispose();
  }
}
