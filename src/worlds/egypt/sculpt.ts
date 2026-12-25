import * as THREE from 'three/webgpu';
import { type N, Fn, abs, attribute, cos, float, fract, hash, instanceIndex, max, mix, normalGeometry, normalLocal, normalWorld, positionGeometry, sin, smoothstep, step, varying, vec2, vec3 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import type { EgyptSpace } from './space';

/** How a part of a sculpted thing looks and moves. */
export interface Skin {
  colour: number;
  /** 1 = takes the colour of the copy (a robe, a car) instead of its own */
  tint?: number;
  gloss?: number;
  /** gives light itself */
  glow?: number;
  /** woven stripes */
  weave?: number;
  /** leg it belongs to: joint x, joint y, place in the stride 0..1. Without one it does not walk. */
  leg?: readonly [number, number, number];
  /** 1 = hands that beat time */
  beat?: number;
}
/** A ring of a tube: middle x, y, z, half width to the side, half width in the plane of the tube. */
export type Ring = readonly [number, number, number, number, number];

/**
 * Builds small things out of tubes with changing thickness, turned shapes and boxes, all in one
 * mesh, so a camel with its saddle or a table with its supper is a single draw call for all copies.
 */
export class Sculpt {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly look: number[] = [];
  private readonly leg: number[] = [];
  private readonly index: number[] = [];

  /** Adds any geometry, moved into place, with one skin. */
  add(g: THREE.BufferGeometry, skin: Skin, at?: THREE.Matrix4): this {
    if (at) g.applyMatrix4(at);
    const first = this.pos.length / 3;
    const p = g.attributes.position!;
    const n = g.attributes.normal!;
    const c = new THREE.Color(skin.colour);
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(c.r, c.g, c.b);
      this.look.push(skin.tint ?? 0, skin.gloss ?? 0, skin.glow ?? 0, skin.weave ?? 0);
      this.leg.push(...(skin.leg ?? [0, 0, -1]), skin.beat ?? 0);
    }
    if (g.index) for (const i of g.index.array) this.index.push(first + i);
    else for (let i = 0; i < p.count; i++) this.index.push(first + i);
    g.dispose();
    return this;
  }

  /** A tube through rings, closed at both ends. Rings between the given ones are rounded. */
  tube(rings: readonly Ring[], skin: Skin, sides = 12, steps = 3): this {
    const path = new THREE.CatmullRomCurve3(rings.map((r) => new THREE.Vector3(r[0], r[1], r[2])));
    const n = (rings.length - 1) * steps;
    const pos: number[] = [];
    const index: number[] = [];
    const lateral = new THREE.Vector3();
    const other = new THREE.Vector3();
    const size = (t: number, k: 3 | 4): number => {
      const i = Math.min(rings.length - 2, Math.floor(t));
      const f = t - i;
      const get = (j: number): number => rings[Math.max(0, Math.min(rings.length - 1, j))]![k];
      // the same rounding as the path, for the thickness
      const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
      return Math.max(0.002, 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f));
    };
    for (let j = 0; j <= n; j++) {
      const at = path.getPoint(j / n);
      const along = path.getTangent(j / n);
      lateral.set(0, 0, 1).addScaledVector(along, -along.z);
      if (lateral.lengthSq() < 0.05) lateral.set(1, 0, 0).addScaledVector(along, -along.x);
      lateral.normalize();
      other.crossVectors(along, lateral);
      const [w, h] = [size(j / steps, 3), size(j / steps, 4)];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        pos.push(at.x + lateral.x * Math.cos(a) * w + other.x * Math.sin(a) * h, at.y + lateral.y * Math.cos(a) * w + other.y * Math.sin(a) * h, at.z + lateral.z * Math.cos(a) * w + other.z * Math.sin(a) * h);
        if (j < n) {
          const [p, q] = [j * sides + i, j * sides + ((i + 1) % sides)];
          index.push(p, q, p + sides, q, q + sides, p + sides);
        }
      }
    }
    for (let i = 1; i < sides - 1; i++) index.push(0, i + 1, i, n * sides, n * sides + i, n * sides + i + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return this.add(g, skin);
  }
  /** A ball or egg. */
  ball(x: number, y: number, z: number, w: number, h: number, d: number, skin: Skin, detail = 10): this {
    return this.add(new THREE.SphereGeometry(1, detail, Math.ceil(detail * 0.7)), skin, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(w, h, d)));
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, skin: Skin, turn: readonly [number, number, number] = [0, 0, 0]): this {
    return this.add(new THREE.BoxGeometry(w, h, d), skin, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)));
  }
  /** A turned shape: radius and height from bottom to top. */
  turned(x: number, y: number, z: number, points: readonly (readonly [number, number])[], skin: Skin, seg = 14, turn: readonly [number, number, number] = [0, 0, 0]): this {
    return this.add(new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), seg), skin, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)));
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const set = (name: string, list: number[], size: number): void => void g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
    set('position', this.pos, 3);
    set('normal', this.nor, 3);
    set('paint', this.col, 3);
    set('look', this.look, 4);
    set('leg', this.leg, 4);
    g.setIndex(this.index);
    return g;
  }
}

/**
 * The material of everything sculpted: its own colour or the copy's, with fibre, dust and wear from
 * noise, in the light of this place. Every copy has a place (x, y, z, turn) and a colour and size.
 * Legs swing from their joints when `pace` is given: strides per second. Hands with `beat` play.
 */
export function painted(space: EgyptSpace, pace = 0): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const look = varying(attribute('look', 'vec4'));
  const tint = attribute('tint', 'vec4');
  const place = attribute('place', 'vec4');
  const leg = attribute('leg', 'vec4');
  const p = varying(positionGeometry);
  const fibre = noise(vec2(p.x.add(p.z).mul(2.3), p.y.mul(1.4))).b.mul(0.35).add(0.82);
  const worn = noise(vec2(p.x.sub(p.y).mul(0.61), p.z.add(p.y).mul(0.57))).r.mul(0.7).add(0.65);
  // hand-woven bands: a wide zigzag between narrow plain lines
  const zigzag = abs(fract(p.x.add(p.z.mul(0.35)).mul(5.2)).sub(0.5)).mul(0.5);
  const stripes = smoothstep(0.3, 0.36, abs(fract(p.y.mul(3.1).add(zigzag)).sub(0.5))).mul(0.8).add(smoothstep(0.44, 0.46, abs(fract(p.y.mul(9.3)).sub(0.5))).mul(0.6));
  // robes fall in folds: soft dark lines that run down the cloth
  const folds = smoothstep(0.35, 0.65, noise(vec2(p.x.mul(0.31).sub(p.z.mul(0.52)), p.y.mul(0.07))).g).mul(0.5).add(0.62);
  const base = mix(varying(mix(attribute('paint', 'vec3'), tint.xyz, attribute('look', 'vec4').x)), vec3(0.5, 0.38, 0.2), stripes.mul(look.w).clamp(0, 1));
  // desert dust lies on everything that looks up, and on hems and wheels
  const dust = smoothstep(0.5, 1, normalWorld.y).mul(0.22).add(smoothstep(0.3, 0, p.y).mul(0.3)).mul(look.y.oneMinus());
  const albedo = mix(base.mul(fibre).mul(worn).mul(mix(float(1), folds, look.x.mul(look.y.oneMinus()))), vec3(0.45, 0.33, 0.2), dust);
  space.finish(m, { albedo, rough: mix(float(0.92), float(0.28), look.y), gloss: look.y, extra: base.mul(look.z) });
  m.positionNode = Fn(() => {
    const q = positionGeometry.toVar();
    const n = normalGeometry.toVar();
    const own = hash(instanceIndex.add(3));
    const t = space.time;
    if (pace > 0) {
      const walks = step(0, leg.z);
      const turn = fract(t.mul(pace).add(leg.z).add(own)).mul(6.2832).toVar();
      const swing = sin(turn).mul(0.3).mul(walks).toVar();
      const c = cos(swing), s = sin(swing);
      const o = q.xy.sub(leg.xy).toVar();
      const free = max(cos(turn), 0).mul(walks); // the leg on its way forward is bent and off the ground
      q.assign(vec3(leg.x.add(o.x.mul(c)).sub(o.y.mul(s)), leg.y.add(o.x.mul(s)).add(o.y.mul(c)).add(free.mul(smoothstep(0.7, 0, q.y)).mul(0.14)), q.z));
      // the body rolls and nods twice in a stride
      q.y.addAssign(sin(turn.mul(2)).mul(0.02).mul(walks.oneMinus()).add(sin(t.mul(pace * 12.566).add(own.mul(6.28)).add(q.x)).mul(0.03).mul(walks.oneMinus())));
    } else {
      // people sway a little, and beat time with their hands
      const upper = smoothstep(0.2, 0.9, q.y).mul(smoothstep(-0.5, 1, leg.z).oneMinus());
      q.x.addAssign(sin(t.mul(mix(float(0.7), float(2.4), step(0.001, leg.w))).add(own.mul(6.28))).mul(0.018).mul(upper));
      q.y.addAssign(abs(sin(t.mul(7.2).add(q.z.sign().mul(0.9)))).mul(leg.w).mul(0.07));
    }
    const c = cos(place.w), s = sin(place.w);
    const spin = (v: N): N => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    normalLocal.assign(spin(n));
    return spin(q.mul(tint.w)).add(place.xyz);
  })();
  return m;
}

export interface Spot {
  x: number;
  z: number;
  turn?: number;
  size?: number;
  lift?: number;
  colour?: number;
}
type Ground = (x: number, z: number) => number;

/** Copies of a sculpted thing, all drawn in one call. */
export class Copies extends THREE.Mesh {
  private readonly place: THREE.InstancedBufferAttribute;
  constructor(g: THREE.BufferGeometry, m: THREE.Material, spots: readonly Spot[], ground: Ground, shadow = true) {
    super(g, m);
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(spots.length * 4), 4);
    const tint = new Float32Array(spots.length * 4);
    const c = new THREE.Color();
    const box = new THREE.Box3();
    g.computeBoundingSphere();
    const size = g.boundingSphere!.radius + g.boundingSphere!.center.length();
    spots.forEach((o, i) => {
      c.set(o.colour ?? 0xffffff);
      tint.set([c.r, c.g, c.b, o.size ?? 1], i * 4);
      this.put(i, o.x, ground(o.x, o.z) + (o.lift ?? 0), o.z, o.turn ?? 0);
      box.expandByPoint(new THREE.Vector3(o.x, ground(o.x, o.z), o.z));
    });
    g.setAttribute('place', this.place);
    g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 4));
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    g.boundingSphere.radius += size * 1.7;
    (this as unknown as { count: number }).count = spots.length;
    this.castShadow = shadow;
    this.receiveShadow = true;
  }
  /** Moves one copy. */
  put(i: number, x: number, y: number, z: number, turn: number): void {
    this.place.setXYZW(i, x, y, z, turn);
    this.place.needsUpdate = true;
  }
}
