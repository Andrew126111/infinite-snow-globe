import * as THREE from 'three/webgpu';
import { type Gpu, prepareCamera } from '../../core/gpu';
import { clamp, type Pose } from '../../core/math';
import { type N, Discard, Fn, If, cameraPosition, clamp as limit, dot, exp, float, length, max, mix, normalize, positionGeometry, positionWorld, pow, sin, smoothstep, uniformArray, vec2, vec3, vec4 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import { DOME } from './plan';
import type { HoiAnSpace } from './space';

/** Rings on the water that are worked out at the same time. */
const RINGS = 7;

/**
 * The river, and the camera under it.
 *
 * A calm river shows the town as a camera would see it that hangs as far below the surface as your eye is
 * above it. That picture is drawn first, in half size, and the water looks it up. Because it is a drawing of
 * its own, it can show the same town in another time.
 */
export class River {
  readonly mesh: THREE.Mesh;
  readonly target: THREE.RenderTarget;
  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.05, 1500);
  /** xz place, when it began, how strong */
  private readonly rings = uniformArray(Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0)));
  /** size of the picture against the screen; waves need less */
  sharp = 0.5;
  /** how far it sees, metres */
  far = 1500;
  private next = 0;
  private readonly size = new THREE.Vector2();
  private readonly m = new THREE.Matrix4();

  constructor(private readonly space: HoiAnSpace, private readonly gpu: Gpu) {
    this.target = gpu.target(new THREE.Vector2(8, 8));
    this.target.texture.generateMipmaps = true;
    this.target.texture.minFilter = THREE.LinearMipmapLinearFilter;
    space.useMirror(this.target.texture);
    const g = new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(g, this.material());
    this.mesh.frustumCulled = false;
    this.mesh.name = 'river';
  }

  /** A stone in the pond: rings run outwards from here. */
  touch(x: number, z: number, strength = 1): void {
    (this.rings.array[this.next] as THREE.Vector4).set(x, z, this.space.time.value as number, strength);
    this.next = (this.next + 1) % RINGS;
  }

  private material(): THREE.MeshBasicNodeMaterial {
    const { space } = this;
    const m = new THREE.MeshBasicNodeMaterial();
    m.positionNode = Fn(() => {
      const r = float(DOME.radius * 0.955).div(space.presence.oneMinus().max(0.0005)).min(900);
      return vec3(positionGeometry.x.mul(r).add(DOME.centre.x), 0, positionGeometry.z.mul(r).add(DOME.centre.z));
    })();
    m.colorNode = Fn(() => {
      const p = positionWorld;
      Discard(space.within(p).lessThan(0.5));
      const v = cameraPosition.sub(p).toVar();
      const far = length(v).toVar();
      v.divAssign(far);
      const t = space.time;
      const rough = space.still.oneMinus().mul(0.88).add(space.storm.mul(0.4).mul(space.still.mul(-0.8).add(1))).toVar();
      // slope of the small waves, from two layers that slide over each other
      const wave = (scale: number, x: number, z: number): N => {
        const st = p.xz.div(scale).add(vec2(t.mul(x), t.mul(z)));
        const e = 0.011;
        const a = noise(st);
        return vec2(noise(st.add(vec2(e, 0))).g.sub(a.g), noise(st.add(vec2(0, e))).g.sub(a.g)).div(e);
      };
      const slope = wave(21, 0.006, 0.004).mul(0.017).add(wave(8.3, -0.009, 0.007).mul(0.012)).mul(smoothstep(160, 20, far).mul(0.6).add(0.4)).mul(rough).toVar();
      // even a mirror breathes a little
      slope.addAssign(vec2(sin(p.x.mul(0.7).add(t.mul(0.5))), sin(p.z.mul(0.9).add(t.mul(0.43)))).mul(0.0006));
      for (let i = 0; i < RINGS; i++) {
        const ring = this.rings.element(i);
        const to = p.xz.sub(ring.xy).toVar();
        const d = length(to).max(0.01).toVar();
        const age = t.sub(ring.z).toVar();
        const front = age.mul(1.05);
        If(age.lessThan(11), () => {
          const envelope = exp(d.sub(front.mul(0.72)).mul(d.sub(front.mul(0.72))).mul(-2.2).div(age.mul(0.35).add(0.12))).mul(exp(age.mul(-0.42))).mul(smoothstep(0, 0.15, age)).mul(ring.w);
          slope.addAssign(to.div(d).mul(sin(d.mul(11).sub(age.mul(11.5)))).mul(envelope).mul(0.075));
        });
      }
      const n = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
      const see = max(dot(n, v), 0.0);
      const fresnel = pow(see.oneMinus(), 5).mul(0.97).add(0.03);
      // rough water also shows what stands above it when you look down more steeply; a true mirror shows all
      const mirror = mix(fresnel.mul(0.9).add(0.1), float(1), smoothstep(0.45, 1, space.still)).toVar();
      const ahead = normalize(vec2(v.x, v.z).add(0.0001));
      const along = dot(slope, ahead).toVar();
      const across = slope.x.mul(ahead.y).sub(slope.y.mul(ahead.x)).toVar();
      const off = vec2(across.mul(v.y.mul(1.4).add(0.12)), along.mul(1.9)).toVar();
      const seen = vec3(0).toVar();
      // the slopes too small to see draw every light out into a long streak
      const spread = rough.mul(0.17).mul(smoothstep(4, 40, far).mul(0.8).add(0.2)).toVar();
      const jitter = noise(p.xz.div(1.7).add(vec2(t.mul(0.05), t.mul(-0.04)))).g.sub(0.5).toVar();
If(rough.lessThan(0.02), () => {
        // a true mirror needs one look only
        seen.assign(space.reflection(off));
      }).Else(() => {
        for (const [k, w] of [[-1.6, 0.14], [-0.6, 0.23], [0.1, 0.26], [0.9, 0.22], [2.1, 0.15]] as const) seen.addAssign(space.reflection(off.add(vec2(jitter.mul(spread).mul(0.12), spread.mul(jitter.mul(1.4).add(k)))), rough.mul(2.4)).mul(w));
      });
      // drawn out in the waves, a lamp keeps its colour and its strength
      const grey = dot(seen, vec3(0.3, 0.5, 0.2)).toVar();
      seen.assign(mix(seen, max(mix(vec3(grey), seen, 1.45), 0).mul(max(grey.sub(0.05), 0).mul(5).min(1.6).add(1)), rough));
      // without a mirror picture: a dark sky and the lamps of the quay
      const r = vec3(v.x.negate(), v.y, v.z.negate());
      const plain = space.haze(r).mul(1.2).add(space.lamps(vec3(p.x.add(r.x.mul(5)), 2, p.z.add(r.z.mul(5)))).mul(0.32));
      const top = mix(plain, seen, space.mirrored);
      // the river itself: green brown, lit a little by the lamps over it
      const deep = vec3(0.013, 0.0165, 0.012).add(space.lamps(vec3(p.x, 1.2, p.z)).mul(vec3(0.028, 0.032, 0.018)));
      return vec4(mix(deep, top, limit(mirror, 0, 1)), 1);
    })();
    return m;
  }

  /** The camera below the surface that sees what the water shows to `p`. The picture comes out flipped left to right. */
  private aim(p: Pose): void {
    const { camera, m } = this;
    const { renderer } = this.gpu;
    renderer.getDrawingBufferSize(this.size);
    const aspect = this.size.x / this.size.y;
    const [w, h] = [Math.max(8, Math.round(this.size.x * this.sharp)), Math.max(8, Math.round(this.size.y * this.sharp))];
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    const x = new THREE.Vector3(1, 0, 0).applyQuaternion(p.quat), y = new THREE.Vector3(0, 1, 0).applyQuaternion(p.quat), z = new THREE.Vector3(0, 0, 1).applyQuaternion(p.quat);
    for (const a of [x, y, z]) a.y *= -1;
    m.makeBasis(x.negate(), y, z);
    camera.quaternion.setFromRotationMatrix(m);
    camera.position.set(p.pos.x, -p.pos.y, p.pos.z);
    // the same widening for tall screens as the engine's own camera
    const widen = clamp(1.12 / aspect, 1, 1.75);
    camera.fov = (2 * Math.atan(Math.tan((p.fov * Math.PI) / 360) * widen) * 180) / Math.PI;
    camera.aspect = aspect;
    camera.far = this.far;
    prepareCamera(camera, renderer);
  }
  draw(scene: THREE.Scene, p: Pose): void {
    const { renderer } = this.gpu;
    this.aim(p);
    (this.space.mirrorView.value as THREE.Matrix4).multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(scene, this.camera);
    renderer.setRenderTarget(before);
  }
  /** Prepares the shaders of one thing for the mirror picture. */
  compile(o: THREE.Object3D, scene: THREE.Scene): Promise<unknown> {
    const { renderer } = this.gpu;
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    const done = renderer.compileAsync(o, this.camera, scene);
    renderer.setRenderTarget(before);
    return done;
  }

  dispose(): void {
    this.target.dispose();
  }
}
