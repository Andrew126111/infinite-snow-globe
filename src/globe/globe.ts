import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { Spring } from '../core/math';
import { Portal } from '../core/portal';
import { type AssetScope, disposeTree, pbr } from '../materials/assets';
import { noise } from '../materials/noise';
import { type N, float, mix, positionLocal, smoothstep, texture, uv, vec2, vec3 } from '../core/tsl';
import { GlassOptics, smudgeTexture } from './glass';

/** Height of the sphere centre above the surface the globe stands on, in globe radii. */
export const STAND = 1.33;

export interface GlobeOptions {
  /** point on the desk the globe stands on */
  stand: THREE.Vector3;
  radius: number;
  /** which way the front faces */
  yaw: number;
  inner: { centre: THREE.Vector3; radius: number };
  innerTarget: THREE.RenderTarget;
  roomCube: THREE.CubeTexture;
  engraving: string;
  /** the place inside, in larger letters above the engraving */
  title?: string;
}

/** What the engine needs from a way into the next world, be it a glass globe or an air bubble. */
export interface Gate {
  readonly group: THREE.Group;
  readonly portal: Portal;
  readonly optics: GlassOptics;
  readonly glass: THREE.Mesh;
  readonly hole: THREE.Mesh;
  /** refractive index going in: water in glass, or air in water */
  readonly ior: number;
  /** true when the gate moves during the dive and takes the camera with it */
  readonly rides: boolean;
  readonly held: boolean;
  energy: number;
  thump: number;
  readonly localSpin: THREE.Vector3;
  readonly localDown: THREE.Vector3;
  readonly localSlosh: THREE.Vector3;
  grab(): void;
  drag(dx: number, dy: number, right: THREE.Vector3, up: THREE.Vector3): void;
  release(): void;
  jolt(strength?: number): void;
  /**
   * @param settle 0..1, pulls the gate to its resting place during a dive
   * @param u progress of the dive
   * @param approach progress through the world in front of the gate
   */
  update(dt: number, settle: number, u: number, approach?: number): void;
  dispose(): void;
}

/**
 * The physical object: glass, brass and walnut, and how it moves in your hand.
 * It hangs on springs: a grabbed globe follows the pointer with weight, a released one
 * swings upright and settles back on the desk.
 */
export class Globe implements Gate {
  readonly group = new THREE.Group();
  readonly portal: Portal;
  readonly optics: GlassOptics;
  readonly glass: THREE.Mesh;
  readonly hole: THREE.Mesh;
  readonly ior = CONFIG.globe.ior;
  readonly rides = false;
  held = false;

  private readonly rest = new THREE.Vector3();
  private readonly restTurn = new THREE.Quaternion();
  private readonly lift = new Spring(0, CONFIG.globe.liftStiffness, CONFIG.globe.liftDamping);
  private readonly slideX = new Spring(0, 90, 12);
  private readonly slideY = new Spring(0, 90, 12);
  private readonly spin = new THREE.Vector3();
  private readonly liquid = new THREE.Vector3();
  private readonly lastPos = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly lastVelocity = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  /** 0 calm .. 1+ violent */
  energy = 0;
  /** how loudly it just landed, read and cleared by the sound code */
  thump = 0;

  // values the flakes read, in the globe's own frame
  readonly localSpin = new THREE.Vector3();
  readonly localDown = new THREE.Vector3(0, -1, 0);
  readonly localSlosh = new THREE.Vector3();

  constructor(
    scope: AssetScope,
    private readonly o: GlobeOptions,
    wood: Awaited<ReturnType<AssetScope['textures']>>,
  ) {
    const r = o.radius;
    this.rest.copy(o.stand).add(this.v.set(0, STAND * r, 0));
    this.restTurn.setFromAxisAngle(UP, o.yaw);
    this.group.quaternion.copy(this.restTurn);
    this.portal = new Portal(r, o.inner.centre, o.inner.radius);
    this.optics = new GlassOptics(o.innerTarget.texture, o.innerTarget.depthTexture!, o.roomCube, smudgeTexture(), STAND * r);
    this.optics.bubble.value.multiplyScalar(r / 0.08);
    this.optics.bubbleRadius.value *= r / 0.08;

    const sphere = new THREE.SphereGeometry(r, 128, 96);
    this.glass = new THREE.Mesh(sphere, this.optics.glassMaterial());
    this.glass.receiveShadow = this.glass.castShadow = false;
    this.hole = new THREE.Mesh(new THREE.SphereGeometry(r * 0.996, 96, 64), this.optics.holeMaterial());
    this.hole.visible = false;
    this.group.add(this.glass, this.hole, this.buildStand(r, wood, scope));
    this.group.position.copy(this.rest);
    this.lastPos.copy(this.rest);
    this.sync();
  }

  private buildStand(r: number, wood: Awaited<ReturnType<AssetScope['textures']>>, scope: AssetScope): THREE.Group {
    const g = new THREE.Group();
    const profile = (points: [number, number][]): THREE.LatheGeometry => {
      const shape = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x * r, y * r)));
      const geo = new THREE.LatheGeometry(shape.getPoints(points.length * 8).reverse(), 128);
      // uv in metres so the wood grain has its real size
      const st = geo.attributes.uv!;
      for (let i = 0; i < st.count; i++) st.setXY(i, st.getX(i) * Math.PI * 2 * r * 1.1, st.getY(i) * r * 1.4);
      return geo;
    };
    const walnut = pbr(wood, { size: 0.16, tint: 0x9a6a4c, roughness: 0.62, normal: 0.5, coat: 0.55 });
    // worn edges: the varnish has rubbed off where hands and desks touch it
    const edge = smoothstep(-1.29 * r, -1.325 * r, positionLocal.y).add(smoothstep(0.012 * r, 0, positionLocal.y.add(1.005 * r).abs()).mul(0.6));
    const worn = edge.mul(noise(uv().mul(9)).g.mul(1.6)).clamp(0, 0.75);
    walnut.colorNode = mix(walnut.colorNode as N, vec3(0.26, 0.15, 0.085), worn.mul(0.4));
    const body = new THREE.Mesh(
      profile([[0.0, -0.6], [0.8, -0.61], [0.9, -0.63], [0.93, -0.67], [0.9, -0.72], [0.86, -0.77], [0.9, -0.83], [1.0, -0.87], [1.02, -0.92], [1.02, -1.06], [1.05, -1.1], [1.13, -1.15], [1.17, -1.2], [1.17, -1.29], [1.15, -1.33], [0, -1.33]]),
      walnut,
    );
    const brass = new THREE.MeshPhysicalNodeMaterial({ metalness: 1 });
    const patina = noise(uv().mul(vec2(14, 22))).r;
    const fine = noise(uv().mul(vec2(3, 160))).g;
    brass.colorNode = mix(vec3(0.83, 0.58, 0.25), vec3(0.3, 0.19, 0.09), smoothstep(0.45, 0.75, patina).mul(0.75));
    brass.roughnessNode = float(0.2).add(smoothstep(0.35, 0.8, patina).mul(0.34)).add(fine.sub(0.5).mul(0.16)).clamp(0.08, 1);
    const ring = new THREE.Mesh(profile([[0.835, -0.545], [0.85, -0.528], [0.872, -0.524], [0.897, -0.54], [0.915, -0.575], [0.9, -0.615], [0.85, -0.63], [0.79, -0.63]]), brass);
    const bead = new THREE.Mesh(new THREE.TorusGeometry(1.035 * r, 0.018 * r, 16, 160), brass);
    bead.rotation.x = Math.PI / 2;
    bead.position.y = -1.085 * r;

    const plate = scope.own(this.engrave(this.o.engraving, this.o.title));
    const plateMat = new THREE.MeshPhysicalNodeMaterial({ metalness: 1 });
    const cut = texture(plate, uv()).r;
    plateMat.colorNode = mix(vec3(0.8, 0.57, 0.26).mul(noise(uv().mul(vec2(2.3, 0.6))).r.mul(0.5).add(0.7)), vec3(0.012, 0.007, 0.004), cut.mul(1.6).clamp(0, 1));
    plateMat.roughnessNode = float(0.3).add(noise(uv().mul(vec2(1, 9))).g.sub(0.5).mul(0.25)).add(cut.mul(0.4));
    // the plate faces away from the lamp; a touch of light from the reader's side keeps it legible
    plateMat.emissiveNode = vec3(0.2, 0.125, 0.05).mul(cut.mul(1.6).clamp(0, 1).oneMinus()).mul(noise(uv().mul(vec2(2.3, 0.6))).r.add(0.3)).mul(0.75);
    const label = new THREE.Mesh(new THREE.CylinderGeometry(1.031 * r, 1.031 * r, 0.13 * r, 48, 1, true, -0.42, 0.84), plateMat);
    label.position.y = -0.99 * r;

    for (const m of [body, ring, bead, label]) {
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    return g;
  }

  /** Engraved lettering for the brass plate, drawn as plain text. */
  private engrave(text: string, title?: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 158;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = g.strokeStyle = '#fff';
    g.lineWidth = 2.5;
    g.strokeRect(14, 14, c.width - 28, c.height - 28);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const line = (words: string, y: number, largest: number): void => {
      let size = largest;
      do g.font = `500 ${size--}px "Iowan Old Style", Palatino, Georgia, serif`;
      while (g.measureText(words).width > c.width - 110 && size > 20);
      g.fillText(words, c.width / 2, y);
    };
    if (title) {
      line(title.toUpperCase(), 63, 72);
      line(text, 119, 40);
    } else line(text, c.height / 2 + 4, 74);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
    return t;
  }

  grab(): void {
    this.held = true;
    this.lift.target = 1;
  }

  /** Pointer movement in pixels while held. `right` and `up` are the camera axes. */
  drag(dx: number, dy: number, right: THREE.Vector3, up: THREE.Vector3): void {
    const k = CONFIG.globe.dragToSpin * 14;
    this.spin.addScaledVector(up, dx * k * 0.1);
    this.spin.addScaledVector(right, dy * k * 0.1);
    this.slideX.target = THREE.MathUtils.clamp(this.slideX.target + dx * 0.00034, -0.075, 0.075);
    this.slideY.target = THREE.MathUtils.clamp(this.slideY.target - dy * 0.00034, -0.03, 0.06);
  }

  release(): void {
    this.held = false;
    this.lift.target = 0;
    this.slideX.target = this.slideY.target = 0;
  }

  /** One firm shake from the keyboard or a button. */
  jolt(strength = 1): void {
    const s = strength * 9;
    this.spin.x += (Math.random() - 0.5) * s;
    this.spin.y += (Math.random() < 0.5 ? -1 : 1) * s * 0.8;
    this.spin.z += (Math.random() - 0.5) * s;
    this.lift.velocity += 3.2 * strength;
    this.slideX.velocity += (Math.random() - 0.5) * 1.6 * strength;
    this.energy = Math.min(1.6, this.energy + 0.55 * strength);
  }

  /** @param settle 0..1, forces the globe to its resting place during a dive */
  update(dt: number, settle: number): void {
    const c = CONFIG.globe;
    if (dt <= 0) return;
    // turn
    const decay = this.held ? c.spinDamping * 2.6 : c.uprightDamping;
    this.spin.multiplyScalar(Math.exp(-decay * dt));
    if (!this.held) {
      // torque that turns the globe's own "up" back to the world's "up", like a weighted base
      const upNow = this.v.set(0, 1, 0).applyQuaternion(this.group.quaternion);
      this.w.crossVectors(upNow, UP);
      if (upNow.y < -0.98) this.w.set(1, 0, 0);
      this.spin.addScaledVector(this.w, c.uprightStiffness * dt * 2.4);
      // and slowly bring the front round again
      const yaw = 2 * Math.atan2(this.group.quaternion.y, this.group.quaternion.w) - this.o.yaw;
      this.spin.y -= Math.atan2(Math.sin(yaw), Math.cos(yaw)) * 1.8 * dt;
    }
    const speed = this.spin.length();
    if (speed > 1e-5) this.group.quaternion.premultiply(this.q.setFromAxisAngle(this.v.copy(this.spin).divideScalar(speed), speed * dt)).normalize();
    if (settle > 0) this.group.quaternion.slerp(this.restTurn, 1 - Math.exp(-settle * 9 * dt));

    // move
    const before = this.lift.value;
    this.lift.step(dt);
    if (this.lift.value < 0) {
      // the desk is solid: a soft bounce and a knock
      if (before > 0.004) this.thump = Math.max(this.thump, Math.min(1, -this.lift.velocity * 0.3));
      this.lift.value = 0;
      this.lift.velocity *= -0.16;
    }
    // it cannot tip through the desk, so lean lifts it a little
    const lean = 1 - Math.max(0, this.v.set(0, 1, 0).applyQuaternion(this.group.quaternion).y);
    this.group.position.set(
      this.rest.x + this.slideX.step(dt),
      this.rest.y + this.lift.value * c.lift + Math.max(0, this.slideY.step(dt)) + lean * this.o.radius * 0.3,
      this.rest.z + this.lift.value * c.lift * 0.4,
    );
    if (settle > 0) this.group.position.lerp(this.rest, 1 - Math.exp(-settle * 9 * dt));

    // what the liquid feels
    this.velocity.subVectors(this.group.position, this.lastPos).divideScalar(dt);
    const jerk = this.v.subVectors(this.velocity, this.lastVelocity).length();
    this.lastVelocity.copy(this.velocity);
    this.lastPos.copy(this.group.position);
    this.liquid.lerp(this.spin, 1 - Math.exp(-(speed > this.liquid.length() ? c.liquidGrip : c.liquidDecay) * dt));
    this.energy += (Math.min(speed, 14) * 0.05 + jerk * 0.5) * c.energyGain * dt * 60 * (this.held ? 1 : 0.25);
    this.energy = Math.min(1.6, this.energy * Math.exp(-c.energyDecay * dt));

    this.q.copy(this.group.quaternion).invert();
    this.localSpin.subVectors(this.liquid, this.spin).applyQuaternion(this.q).clampLength(0, 5);
    this.localDown.set(0, -1, 0).applyQuaternion(this.q);
    this.localSlosh.copy(this.velocity).multiplyScalar(-1.4).applyQuaternion(this.q).clampLength(0, 1.2);
    this.sync();
  }

  private sync(): void {
    this.group.updateMatrixWorld(true);
    this.portal.position.copy(this.group.position);
    this.portal.orientation.copy(this.group.quaternion);
    this.portal.update();
  }

  dispose(): void {
    disposeTree(this.group);
  }
}

const UP = new THREE.Vector3(0, 1, 0);
