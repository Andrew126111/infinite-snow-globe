import * as THREE from 'three/webgpu';
import { clamp, damp, lerp, noise1 } from '../core/math';
import {
  type N, Break, Discard, Fn, If, Loop, abs, cameraPosition, cubeTexture, dot, float, length, max, min, mix, normalize, positionWorld, pow, sin, smoothstep, uniform, uniformArray, vec2, vec3, vec4,
} from '../core/tsl';
import { noise } from '../materials/noise';

/** Direction from inside the globe towards the hand: ahead of you and high up. */
const UP = new THREE.Vector3(0.06, 0.8, -0.6).normalize();
const SEGMENTS = 15;

/**
 * You, seen from inside the globe: the glass dome in the sky, the room beyond it, and your own hand.
 *
 * Everything here is in the OUTER world's metres, measured from the centre of the globe. Compared
 * with the hand you are about as big as a grain of rice, so your own position hardly matters and
 * only the direction you look in counts.
 *
 * The hand has no mesh. It is a distance field: 15 tapered capsules for fingers and forearm plus a
 * palm, melted together where they meet, found by walking along each view ray ("ray marching").
 * The finger joints are worked out on the CPU, so the fingers can really close around the glass.
 */
export class Giant {
  readonly mesh: THREE.Mesh;
  /** 0 = hovering near the glass, 1 = holding it */
  grip = 0;
  /** -1..1, follows your pointer */
  readonly pointer = new THREE.Vector2();
  readonly presence = uniform(0);

  private readonly room = cubeTexture(blackCube());
  private readonly roomPower = uniform(0);
  /** how clearly you see the room outside in the sky, 0..1. A world may fade it once you are well inside. */
  readonly outside = uniform(1);
  private readonly bones = uniformArray(Array.from({ length: SEGMENTS * 2 }, () => new THREE.Vector4()));
  private readonly toHand = uniform(new THREE.Matrix4());
  private readonly blur = uniform(0.02);
  private readonly solid = uniform(1);
  private readonly smooth = new THREE.Vector2();
  private clock = 0;
  private away = 0;

  /** @param glow colour of the light the city or the water throws up at the palm */
  constructor(steps: number, glow: readonly [number, number, number], private readonly haze: (dir: N, colour: N) => N) {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false });
    m.fog = false;
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.colorNode = this.shade(steps, vec3(...glow));
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(880, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.49), m);
    this.mesh.renderOrder = -9;
    this.mesh.frustumCulled = false;
  }

  /** The surroundings of the globe this world sits in. */
  setRoom(cube: THREE.Texture | null): void {
    if (cube) this.room.value = cube;
    this.roomPower.value = cube ? 1 : 0;
  }

  private distance(p: N): N {
    // round cone between two joints, radius in w
    const bone = (i: number): N => {
      const a = this.bones.element(i * 2);
      const b = this.bones.element(i * 2 + 1);
      const ba = b.xyz.sub(a.xyz);
      const pa = p.sub(a.xyz);
      const h = dot(pa, ba).div(dot(ba, ba)).clamp(0, 1);
      return length(pa.sub(ba.mul(h))).sub(mix(a.w, b.w, h));
    };
    const melt = (a: N, b: N, k: number): N => {
      const h = max(float(k).sub(abs(a.sub(b))), 0).div(k);
      return min(a, b).sub(h.mul(h).mul(k * 0.25));
    };
    // palm: a rounded slab, thicker at the base of the thumb
    const q = abs(p.sub(vec3(0, 0.002, 0))).sub(vec3(0.026, 0.034, 0.003));
    const palm = length(max(q, 0)).add(min(max(q.x, max(q.y, q.z)), 0)).sub(0.0125);
    const heel = length(p.sub(vec3(0.02, -0.018, 0.006)).mul(vec3(1, 0.72, 1.15))).sub(0.017);
    let hand = melt(palm, heel, 0.016);
    for (let finger = 0; finger < 4; finger++) {
      const k = finger * 3;
      const one = min(bone(k), min(bone(k + 1), bone(k + 2)));
      hand = melt(hand, one, 0.009);
    }
    hand = melt(hand, bone(12), 0.018);
    hand = melt(hand, bone(13), 0.006);
    return melt(hand, bone(14), 0.024);
  }

  private shade(steps: number, glow: N): N {
    return Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)).toVar();
      Discard(d.y.lessThan(0.02));
      const above = smoothstep(0.12, 0.55, d.y);

      // the dome: a dim, soft picture of the giant room, and lamp light sliding along the curved glass
      const room = this.room.sample(vec3(d.x, d.y.mul(0.6).add(0.08), d.z)).level(2.6).rgb;
      const lampSide = normalize(vec3(-0.45, 0.62, -0.64));
      const across = dot(d, normalize(vec3(0.82, 0, -0.57)));
      const arc = smoothstep(0.05, 0, abs(length(vec2(across.add(0.2), d.y.sub(0.52))).sub(0.3))).mul(smoothstep(0.35, 0.95, dot(d, lampSide)));
      const scratches = pow(noise(vec2(across.mul(0.8).add(d.y.mul(0.13)), d.y.mul(0.05).add(across.mul(0.02)))).g, 5).mul(6);
      const sheen = pow(max(dot(d, lampSide), 0), 26).mul(0.35).mul(scratches.mul(0.7).add(0.5));
      const glass = room.mul(0.5).mul(this.roomPower).mul(this.outside).add(vec3(1, 0.72, 0.42).mul(arc.mul(0.05).add(sheen.mul(0.16)))).mul(above).toVar();

      // the hand
      const ro = this.toHand.mul(vec4(0, 0, 0, 1)).xyz.toVar();
      const rd = normalize(this.toHand.mul(vec4(d, 0)).xyz).toVar();
      const t = float(0.05).toVar();
      const closest = float(1).toVar();
      const hit = float(0).toVar();
      Loop(steps, () => {
        const s = this.distance(ro.add(rd.mul(t))).toVar();
        // measured in angle: this gives the soft edge of something out of focus
        const angle = s.div(t).toVar();
        If(angle.lessThan(closest), () => {
          closest.assign(angle);
          hit.assign(t);
        });
        If(s.lessThan(0.0006).or(t.greaterThan(0.6)), () => {
          Break();
        });
        t.addAssign(max(s, 0.0008));
      });
      const cover = smoothstep(this.blur, this.blur.mul(0.4), closest).mul(this.solid).toVar();
      const skin = vec3(0).toVar();
      If(cover.greaterThan(0.003), () => {
        const p = ro.add(rd.mul(hit)).toVar();
        const e = 0.0022;
        const k0 = vec3(1, -1, -1);
        const k1 = vec3(-1, -1, 1);
        const k2 = vec3(-1, 1, -1);
        const k3 = vec3(1, 1, 1);
        const local = normalize(
          k0.mul(this.distance(p.add(k0.mul(e)))).add(k1.mul(this.distance(p.add(k1.mul(e))))).add(k2.mul(this.distance(p.add(k2.mul(e))))).add(k3.mul(this.distance(p.add(k3.mul(e))))),
        );
        const n = normalize(vec4(local, 0).mul(this.toHand).xyz).toVar(); // row vector times matrix = inverse rotation
        const lines = noise(p.xy.mul(vec2(2.1, 5.2))).g.mul(noise(p.yx.mul(vec2(9, 3))).r);
        // the three big lines of a palm, and folds where the fingers bend
        const crease = (dist: N, w: number): N => smoothstep(w, 0, abs(dist));
        const wander = noise(p.xy.mul(2.4)).r.sub(0.5).mul(0.012);
        const heart = crease(p.y.sub(0.019).sub(p.x.mul(p.x).mul(7)).add(p.x.mul(0.16)).add(wander), 0.0016).mul(smoothstep(-0.034, -0.022, p.x));
        const head = crease(p.y.sub(0.004).sub(p.x.mul(0.36)).add(wander), 0.0014).mul(smoothstep(-0.026, -0.01, p.x));
        const life = crease(length(p.xy.sub(vec2(0.036, -0.02)).mul(vec2(1, 0.78))).sub(0.027).add(wander.mul(0.7)), 0.0018).mul(smoothstep(-0.05, -0.03, p.y));
        const joints = crease(p.y.sub(0.0465).add(p.x.mul(p.x).mul(5)), 0.0016).add(crease(p.y.sub(0.078).add(p.x.mul(p.x).mul(12)), 0.0012));
        const folds = min(heart.add(head).add(life).add(joints), 1).mul(smoothstep(-0.004, 0.006, p.z));
        const tint = mix(vec3(0.62, 0.36, 0.26), vec3(0.7, 0.34, 0.27), noise(p.xy.mul(3)).r).mul(lines.mul(0.9).add(0.62)).mul(folds.mul(0.42).oneMinus());
        const lamp = normalize(vec3(-0.55, 0.62, 0.35));
        const key = max(dot(n, lamp).add(0.32).div(1.32), 0);
        const rim = pow(float(1).sub(max(dot(d.negate(), n), 0)), 2.6);
        // thin flesh lets lamp light through: fingers glow red where they are narrow
        const through = smoothstep(0.03, 0.005, abs(this.distance(p.add(d.mul(0.012))).negate())).mul(max(dot(d, lamp), 0).mul(0.6).add(0.25));
        const below = max(dot(n, d).negate(), 0).mul(0.6).add(0.25);
        skin.assign(tint.mul(vec3(1, 0.66, 0.38).mul(key.mul(0.72).add(rim.mul(0.2))).add(glow.mul(below))).add(vec3(0.5, 0.1, 0.035).mul(through).mul(0.05)));
        // the cuff of a dark wool sweater
        const wool = vec3(0.045, 0.05, 0.065).mul(sin(p.x.mul(900)).mul(0.1).add(0.8)).mul(key.add(rim).add(0.35));
        skin.assign(mix(skin, wool, smoothstep(-0.1, -0.104, p.y)));
      });
      const veiled = this.haze(d, skin).mul(cover);
      const a = cover.mul(above).mul(this.presence);
      return vec4(glass.mul(cover.oneMinus()).add(veiled.mul(above)).mul(this.presence), a);
    })();
  }

  /** Puts the joints in place for the current grip. */
  private pose(): void {
    const g = this.grip;
    const t = this.clock;
    const set = (i: number, a: THREE.Vector3, ra: number, b: THREE.Vector3, rb: number): void => {
      (this.bones.array[i * 2] as THREE.Vector4).set(a.x, a.y, a.z, ra);
      (this.bones.array[i * 2 + 1] as THREE.Vector4).set(b.x, b.y, b.z, rb);
    };
    const X = [0.0295, 0.0105, -0.0095, -0.028];
    const Y = [0.04, 0.045, 0.042, 0.034];
    const L = [0.076, 0.084, 0.078, 0.061];
    const R = [0.0092, 0.0096, 0.009, 0.0078];
    for (let f = 0; f < 4; f++) {
      const curl = lerp(0.3 + 0.12 * noise1(t * 0.4, f + 3) + f * 0.05, 0.62 + f * 0.04, g);
      const fan = lerp(0.2, 0.3, g) * (0.5 - f / 3) + 0.03;
      let a = new THREE.Vector3(X[f], Y[f], 0);
      let bend = 0;
      [[0.44, 0.62], [0.31, 0.95], [0.25, 0.6]].forEach(([share, amount], j) => {
        bend += curl * amount!;
        const along = Math.cos(bend);
        const dir = new THREE.Vector3(Math.sin(fan) * along, Math.cos(fan) * along, Math.sin(bend));
        const b = a.clone().addScaledVector(dir, L[f]! * share!);
        set(f * 3 + j, a, R[f]! * (1 - j * 0.09), b, R[f]! * (0.91 - j * 0.09));
        a = b;
      });
    }
    const open = lerp(0.2 + 0.1 * noise1(t * 0.35, 9), 0.55, g);
    const knuckle = new THREE.Vector3(0.05, 0.012, 0.012 + 0.018 * open);
    const tip = knuckle.clone().add(new THREE.Vector3(0.016, 0.032, 0.006 + 0.03 * open));
    set(12, new THREE.Vector3(0.027, -0.022, 0.004), 0.0155, knuckle, 0.0115);
    set(13, knuckle, 0.0115, tip, 0.0088);
    set(14, new THREE.Vector3(0, -0.04, -0.002), 0.021, new THREE.Vector3(-0.004, -0.27, -0.02), 0.043);
  }

  /** @param shy 1 = pull the hand away, out of sight */
  update(dt: number, presence: number, shy: number): void {
    this.away = damp(this.away, shy > 0.02 ? 1 : 0, 0.9, dt);
    this.clock += dt;
    this.presence.value = presence;
    this.mesh.visible = presence > 0.01;
    if (!this.mesh.visible) return;
    this.smooth.x = damp(this.smooth.x, this.pointer.x, 1.6, dt);
    this.smooth.y = damp(this.smooth.y, this.pointer.y, 1.6, dt);
    this.pose();
    const g = this.grip;
    const free = 1 - g;
    // hover: follows your real hand, with a little life of its own
    const at = UP.clone().add(new THREE.Vector3((this.smooth.x * 0.32 + noise1(this.clock * 0.23, 1) * 0.1) * free, 0, (-this.smooth.y * 0.28 + noise1(this.clock * 0.2, 2) * 0.1) * free)).normalize();
    const away = lerp(0.25 + noise1(this.clock * 0.27, 5) * 0.016, 0.118, g) + this.away * 0.12;
    this.solid.value = 1 - this.away;
    const z = at.clone().negate(); // palm faces the globe
    const y = new THREE.Vector3(0.12 * free, 0.6, 0.8).addScaledVector(z, -new THREE.Vector3(0.12 * free, 0.6, 0.8).dot(z)).normalize(); // fingers point over your head
    const x = new THREE.Vector3().crossVectors(y, z);
    const pose = new THREE.Matrix4().makeBasis(x, y, z).setPosition(at.multiplyScalar(away));
    this.toHand.value.copy(pose).invert();
    this.blur.value = lerp(0.06, 0.02, clamp(g));
  }
}

/** Where to look to see the hand. */
export const HAND_DIRECTION = UP;

/** Shared by every giant; it stays loaded for the whole visit. */
let black: THREE.CubeTexture | null = null;
function blackCube(): THREE.CubeTexture {
  if (black) return black;
  const face = (): HTMLCanvasElement => {
    const c = Object.assign(document.createElement('canvas'), { width: 4, height: 4 });
    c.getContext('2d')!.fillRect(0, 0, 4, 4); // a canvas without a context cannot be uploaded
    return c;
  };
  const c = new THREE.CubeTexture(Array.from({ length: 6 }, face));
  c.needsUpdate = true;
  return (black = c);
}
