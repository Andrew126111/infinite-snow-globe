import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { clamp, damp, noise1 } from '../core/math';
import { Portal } from '../core/portal';
import {
  type N, Discard, Fn, acos, clamp as sclamp, dot, float, length, max, mix, normalLocal, normalize, positionLocal, positionWorld, pow, refract, reflect, select, sin, smoothstep, uniform, vec3, vec4,
  cameraPosition,
} from '../core/tsl';
import { type AssetScope, disposeTree } from '../materials/assets';
import { noise } from '../materials/noise';
import { GlassOptics, smudgeTexture } from './glass';
import type { Gate, GlobeOptions } from './globe';

/**
 * A big wobbling air bubble with the next world inside: the way out of the drowned city.
 *
 * It is a portal like the globe, but the optics are the other way round. Light goes from water into
 * air, so the bubble works as a weak wide-angle lens, and beyond about 48 degrees nothing gets
 * through at all: the rim becomes a perfect silver mirror, as on real bubbles.
 * It does not shatter. The skin opens from the point you touch and slides away over the sides.
 */
export class Bubble implements Gate {
  readonly group = new THREE.Group();
  readonly portal: Portal;
  readonly optics: GlassOptics;
  readonly glass: THREE.Mesh;
  readonly hole: THREE.Mesh;
  readonly ior = 1 / 1.333;
  readonly rides = true;
  held = false;
  energy = 0;
  thump = 0;
  readonly localSpin = new THREE.Vector3();
  readonly localDown = new THREE.Vector3(0, -1, 0);
  readonly localSlosh = new THREE.Vector3();
  /** how far the skin has opened, radians from the point of contact */
  readonly opened = uniform(0);
  private readonly time = uniform(0);
  private readonly wobble = uniform(0.012);
  private readonly impact = uniform(new THREE.Vector3(...CONFIG.dive.impactDir).normalize());
  private clock = 0;
  private readonly rest = new THREE.Vector3();

  constructor(scope: AssetScope, o: GlobeOptions) {
    const r = o.radius;
    this.rest.copy(o.stand);
    this.portal = new Portal(r, o.inner.centre, o.inner.radius);
    this.optics = new GlassOptics(o.innerTarget.texture, o.innerTarget.depthTexture!, o.roomCube, scope.own(smudgeTexture()), r * 3);
    this.optics.ior.value = this.ior;
    const sphere = new THREE.SphereGeometry(r, 128, 96);
    this.glass = new THREE.Mesh(sphere, this.skin());
    this.hole = new THREE.Mesh(new THREE.SphereGeometry(r * 0.996, 96, 64), this.optics.holeMaterial());
    this.hole.visible = false;
    this.glass.renderOrder = 20;
    this.group.add(this.glass, this.hole);
    this.group.position.copy(this.rest);
    this.sync();
  }

  private skin(): THREE.NodeMaterial {
    const { optics, impact, opened, time, wobble } = this;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true });
    m.fog = false;
    const swell = (d: N): N => sin(d.y.mul(4.2).add(time.mul(2.1))).add(sin(d.x.mul(5.1).sub(time.mul(1.7)))).add(sin(d.z.mul(3.4).add(d.y.mul(3)).add(time.mul(2.6)))).mul(wobble);
    m.positionNode = Fn(() => positionLocal.mul(swell(normalLocal).mul(0.5).add(1)))();
    m.colorNode = Fn(() => {
      const point = positionWorld;
      const round = normalize(point.sub(optics.centre)).toVar();
      // the edge of the opening is thick water pulled back by surface tension
      const angle = acos(sclamp(dot(round, impact), -1, 1)).add(noise(round.xy.mul(0.6).add(time.mul(0.03))).r.sub(0.5).mul(0.16)).toVar();
      const past = angle.sub(opened).toVar();
      Discard(past.lessThan(0).and(opened.greaterThan(0.001)));
      const lip = smoothstep(0.045, 0, past).mul(smoothstep(0, 0.02, opened));
      const e = 0.05;
      const s0 = swell(round);
      const bump = vec3(swell(round.add(vec3(e, 0, 0))).sub(s0), swell(round.add(vec3(0, e, 0))).sub(s0), swell(round.add(vec3(0, 0, e))).sub(s0)).div(e);
      const n = normalize(round.sub(bump.mul(1.4)).add(impact.mul(lip.mul(0.9)))).toVar();
      const view = normalize(point.sub(cameraPosition)).toVar();
      const facing = sclamp(dot(view.negate(), n), 0.001, 1).toVar();
      const bent = refract(view, n, float(1 / this.ior)).toVar();
      const passes = smoothstep(0.02, 0.2, length(bent)).toVar();
      const inside = normalize(mix(select(length(bent).lessThan(0.1), view, bent), view, optics.open)).toVar();
      const chord = max(dot(inside.negate(), n), 0.05).mul(2).mul(optics.radius);
      const seen = optics.trace(optics.toInner.mul(vec4(point, 1)).xyz, normalize(optics.toInner.mul(vec4(inside, 0)).xyz), chord.mul(optics.scale));
      // total reflection starts at 48.6 degrees; close to it the surface already mirrors a lot
      const mirror = max(passes.oneMinus(), pow(smoothstep(0.98, 0.64, facing), 3).mul(0.85).add(0.03)).toVar();
      const around = optics.room(point, reflect(view, n)).mul(1.5).add(vec3(0.01, 0.045, 0.045));
      const up = pow(max(n.y, 0), 3).mul(0.35);
      const glint = pow(max(dot(reflect(view, n), normalize(vec3(0.3, 0.9, -0.32))), 0), 180).mul(5);
      const c = seen.rgb.mul(mirror.oneMinus()).add(around.mul(mirror)).add(vec3(0.3, 0.9, 0.86).mul(up.mul(mirror).add(glint).add(lip.mul(0.16))));
      return vec4(c, 1);
    })();
    return m;
  }

  grab(): void {
    this.poke(0.03);
  }
  drag(dx: number, dy: number): void {
    this.poke(Math.hypot(dx, dy) * 0.0005);
  }
  release(): void {}
  jolt(strength = 1): void {
    this.poke(0.05 * strength);
  }
  private poke(k: number): void {
    this.wobble.value = Math.min(0.075, this.wobble.value + k);
  }

  /** @param u progress of the dive: the bubble lets go of the street and carries you up */
  update(dt: number, _settle: number, u: number, approach = 1): void {
    this.clock += dt;
    this.time.value = this.clock;
    this.wobble.value = damp(this.wobble.value, 0.012 + 0.01 * u, 1.1, dt);
    const still = 1 - clamp((approach - 0.85) / 0.13); // holds its breath when you are close
    this.group.position.set(
      this.rest.x + noise1(this.clock * 0.3, 4) * 0.22 * still,
      this.rest.y + noise1(this.clock * 0.4, 5) * 0.3 * still + 15 * u * u * (1.6 - 0.6 * u),
      this.rest.z + noise1(this.clock * 0.26, 6) * 0.2 * still,
    );
    this.opened.value = u <= CONFIG.dive.impact - 0.05 ? 0 : 3.3 * clamp((u - CONFIG.dive.impact + 0.05) / 0.3) ** 1.6;
    this.sync();
  }

  private sync(): void {
    this.group.updateMatrixWorld(true);
    this.portal.position.copy(this.group.position);
    this.portal.update();
  }
  dispose(): void {
    disposeTree(this.group);
  }
}
