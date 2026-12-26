import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { rng } from '../core/math';
import {
  type N, Fn, abs, acos, attribute, cameraPosition, cameraViewMatrix, clamp, cross, cubeTexture, dot, exp, float, fwidth, hash, instanceIndex, length, max, mix, normalLocal, normalize,
  positionLocal, positionWorld, pow, reflect, screenUV, select, sin, smoothstep, step, uniform, uv, varyingProperty, vec2, vec3, vec4, viewportSharedTexture,
} from '../core/tsl';
import { GLOW } from '../materials/glow';
import { noise } from '../materials/noise';
import { fractureSphere } from './fracture';
import { type GlassOptics, rotateAround } from './glass';

/** Values shared by both copies of the broken glass. */
export class ShardUniforms {
  /** seconds since the impact, in slow-motion time */
  readonly time = uniform(0);
  /** how far the cracks have run, radians from the impact */
  readonly crack = uniform(0);
  readonly impact = uniform(new THREE.Vector3(0, 0.3, 1).normalize());
  /** fades the last glitter away once you are inside */
  readonly fade = uniform(1);
}

/**
 * The globe's glass as separate pieces.
 *
 * Every shard's flight is a formula of time, not a simulation. So the same moment always looks the
 * same, slow motion is just a slower clock, and scrolling back runs the film backwards until the
 * glass is whole again.
 *
 * Two copies exist, one per world, because the camera is measured in room metres before the glass
 * and in city metres after it. Both read the same uniforms, so they match exactly at the swap.
 */
export class Shards {
  readonly mesh: THREE.Mesh;
  /** glass that has not broken off yet; only seen from outside */
  private readonly whole: THREE.Mesh | null;
  readonly glitter: THREE.Sprite;
  readonly splinters: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;

  /**
   * @param optics given for the outer copy: unbroken pieces still show the refracted world
   * @param innerCube the new world, reflected in every shard
   */
  constructor(u: ShardUniforms, count: number, radius: number, innerCube: THREE.CubeTexture, optics: GlassOptics | null, geometry?: THREE.BufferGeometry, water = false) {
    this.water = water;
    this.geometry = geometry ?? shardGeometry(count);
    const release = varyingProperty('float', 'vRelease');
    const face = varyingProperty('vec3', 'vFace');
    const rest = varyingProperty('vec3', 'vRest');
    const data = attribute('shard', 'vec4'); // angle from impact, random, random, size
    const centre = attribute('centre', 'vec3');
    const edge = attribute('edge', 'vec2'); // distance from the shard's border, kind of face

    /**
     * Where a piece is right now.
     * @param keep pieces for which this is false shrink to a point, so they cost no pixels at all
     */
    const flight = (keep: (p: N, n: N) => N): N => Fn(() => {
      const p = positionLocal.toVar();
      const n = normalLocal.toVar();
      rest.assign(p);
      const angle = data.x;
      // the break runs outwards ring by ring; far plates only crack and hang on
      const t = max(u.time.sub(angle.mul(0.3)).sub(data.y.mul(0.05)), 0).toVar();
      const reach = smoothstep(1.35, 0.55, angle.add(data.z.mul(0.25))).toVar();
      const moved = t.mul(reach).toVar();
      release.assign(smoothstep(0, 0.045, moved));
      const flat = centre.sub(u.impact.mul(dot(centre, u.impact)));
      const outward = flat.div(max(length(flat), 0.02));
      const push = exp(angle.mul(-1.7));
      // most pieces are punched into the globe along with the camera; some spray back at you
      const forward = select(data.z.greaterThan(0.72), data.y.mul(0.5).add(0.15), data.y.mul(-1.15).sub(0.28));
      const speed = CONFIG.dive.shardSpeed;
      const velocity = outward.mul(data.y.mul(0.75).add(0.4)).add(u.impact.mul(forward)).mul(push).mul(speed);
      const drag = 0.55;
      const travel = velocity.mul(float(1).sub(exp(moved.mul(-drag))).div(drag)).add(vec3(0, -0.11, 0).mul(moved.mul(moved)));
      const axis = normalize(vec3(sin(data.y.mul(91)), sin(data.z.mul(77)), sin(data.y.mul(53).add(data.z.mul(31)))).add(outward.yzx.mul(0.7)));
      const spin = moved.mul(data.z.mul(3.6).add(1.3)).mul(push.add(0.35)).mul(select(data.y.greaterThan(0.5), float(1), float(-1)));
      // cracked but still in place: edges lift a hair, so light catches them
      const loosened = smoothstep(angle, angle.add(0.05), u.crack).mul(data.z.sub(0.5)).mul(0.012);
      const q = rotateAround(p.sub(centre), axis, spin.add(loosened)).add(centre).add(travel);
      face.assign(rotateAround(n, axis, spin.add(loosened.mul(3))));
      normalLocal.assign(face);
      return select(keep(p, n), q, centre).mul(radius);
    })();

    const look = (part: 'whole' | 'flying' | 'both'): N => Fn(() => {
      const view = normalize(positionWorld.sub(cameraPosition)).toVar();
      const kind = edge.y;
      const n0 = normalize(face).toVar();
      const n = select(dot(n0, view).greaterThan(0), n0.negate(), n0).toVar();
      const free = release;
      // the crack front runs over the glass; each crack has its own speed
      const spot = normalize(rest).toVar();
      const reached = acos(clamp(dot(spot, u.impact), -1, 1)).mul(data.y.mul(0.35).add(0.85));
      const cracked = smoothstep(reached, reached.add(0.025), u.crack).toVar();
      const speckle = noise(spot.xy.mul(2.3).add(spot.z)).toVar();

      // a hairline that never gets thinner than a pixel, only fainter
      const pixel = fwidth(edge.x).clamp(1e-5, 0.02);
      const width = speckle.r.mul(speckle.r).mul(0.0008).add(0.00012);
      const hair = smoothstep(width.add(pixel), width.mul(0.4), edge.x).mul(clamp(width.div(pixel).mul(1.6), 0.25, 1)).mul(cracked);
      // the broken face behind it shows as a ribbon on one side, and glints where it happens to face the lamp
      const ribbon = smoothstep(0.013, 0.0, edge.x).mul(step(0.45, data.z)).mul(speckle.g.mul(1.5)).mul(cracked);
      const glintUp = pow(abs(sin(data.y.mul(47).add(dot(spot, vec3(9, 13, 7))))), 6);
      // glass dust right where it was hit
      const crushed = smoothstep(0.1, 0.0, reached.add(speckle.b.mul(0.06))).mul(cracked).mul(speckle.b.mul(0.7).add(0.3));
      const line = clamp(hair.mul(glintUp.mul(0.85).add(0.3)).add(ribbon.mul(glintUp.mul(0.34).add(0.05))).add(crushed.mul(0.5)), 0, 1.4).toVar();

      if (part === 'whole') {
        // not broken off yet: exactly the look of the whole globe, plus the crack lines
        const normal = normalize(positionWorld.sub(optics!.centre)).toVar();
        const whole = optics!.surface(optics!.centre.add(normal.mul(optics!.radius)), normal).toVar();
        // each cracked cell bends the view by a slightly different amount
        whole.mulAssign(cracked.mul(data.z.sub(0.5)).mul(0.26).add(1));
        return vec4(whole.mul(float(1).sub(hair.mul(0.35))).add(line.mul(whole.mul(2.4).add(vec3(0.2, 0.185, 0.165)))), 1);
      }

      // --- a flying shard: thin clear plate, mirror at grazing angles, thick bright rim
      const facing = clamp(abs(dot(n, view)), 0, 1);
      const fresnel = float(0.05).add(float(0.95).mul(pow(facing.oneMinus(), 4))).toVar();
      const tilt = vec3(sin(data.y.mul(40)), sin(data.z.mul(50)), sin(data.y.mul(70))).mul(0.06);
      const mirror = cubeTexture(innerCube, reflect(view, normalize(n.add(tilt)))).rgb.toVar();
      const rim = max(step(0.5, kind), smoothstep(pixel.mul(1.5).add(0.006), 0.0, edge.x)).toVar();
      const spark = pow(clamp(dot(reflect(view, normalize(n.add(tilt).add(noise(spot.xy.mul(3)).rgb.sub(0.5).mul(0.05)))), normalize(vec3(-0.35, 0.75, 0.55))), 0, 1), 220).mul(1.5);
      // what is behind the shard, shifted by its tilt and split a little into colours like a prism
      const lean = cameraViewMatrix.mul(vec4(n.add(tilt), 0)).xy.mul(vec2(0.05, -0.07)).mul(rim.mul(1.6).add(1)).toVar();
      const seen = (k: number): N => viewportSharedTexture(clamp(screenUV.add(lean.mul(k)), 0.002, 0.998)).rgb;
      const through = vec3(seen(0.95).r, seen(1).g, seen(1.05).b);
      const glass = through
        .mul(mix(vec3(0.86, 0.95, 0.93), vec3(0.42, 0.66, 0.6), rim))
        .mul(fresnel.oneMinus())
        .add(mirror.mul(fresnel.mul(1.3).add(rim.mul(0.7)).add(0.12)))
        .add(vec3(1, 0.88, 0.74).mul(spark));
      const alpha = u.fade.mul(smoothstep(0.012, 0.07, length(positionWorld.sub(cameraPosition)).div(radius)));

      if (part === 'flying') return vec4(glass, alpha.mul(free));
      // seen from inside, the unbroken part is a faint cracked dome in the sky
      const dome = mirror.add(vec3(0.1, 0.12, 0.14)).mul(line.mul(1.5).add(0.3));
      return vec4(mix(dome, glass, free), mix(line.mul(0.55).add(cracked.mul(fresnel).mul(0.1)).mul(u.fade), alpha, free));
    })();

    const mesh = (part: 'whole' | 'flying' | 'both', order: number, keep: (p: N, n: N) => N): THREE.Mesh => {
      // front faces only: every piece is a closed plate, so its front always covers its back
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true });
      m.fog = false;
      m.positionNode = flight(keep);
      m.colorNode = look(part);
      const o = new THREE.Mesh(this.geometry, m);
      o.frustumCulled = false;
      o.renderOrder = order;
      o.visible = false;
      return o;
    };
    // Tracing light through whole glass is the most expensive shader on the site. Pieces that have
    // broken off do not need it, so the two looks are drawn separately and only cross for an instant.
    this.whole = optics ? mesh('whole', 19, (p, n) => release.lessThan(1).and(edge.y.lessThan(0.5)).and(dot(p, n).greaterThan(0))) : null;
    this.mesh = optics ? mesh('flying', 20, () => release.greaterThan(0)) : mesh('both', 20, () => float(1).greaterThan(0));

    this.splinters = splinterMesh(u, count * 8, radius, innerCube);

    // droplets of the liquid
    const g = new THREE.SpriteNodeMaterial(GLOW);
    g.fog = false;
    const i = instanceIndex;
    const a = hash(i.add(17)).mul(6.2832);
    const r1 = hash(i.add(2017));
    const r2 = hash(i.add(7013));
    const r3 = hash(i.add(9011));
    const side = normalize(cross(vec3(0, 1, 0), u.impact));
    const over = cross(u.impact, side);
    const spread = side.mul(a.cos()).add(over.mul(a.sin()));
    const t = max(u.time.sub(r1.mul(0.12)), 0);
    const from = normalize(u.impact.add(spread.mul(r1.mul(r1).mul(0.42))));
    const v = spread.mul(r2.mul(1.15).add(0.2)).add(u.impact.mul(r3.mul(1.5).sub(1.05))).mul(0.72);
    const place = from.add(v.mul(float(1).sub(exp(t.mul(-0.9))).div(0.9))).add(vec3(0, -0.1, 0).mul(t.mul(t)));
    g.positionNode = place.mul(radius);
    g.scaleNode = vec2(r2.mul(r2).mul(r2).mul(0.004).add(0.0006).mul(water ? 2.6 : 1).mul(radius));
    g.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      const drop = smoothstep(1, 0.75, d).mul(smoothstep(0.35, 0.95, d)).mul(0.6).add(smoothstep(0.35, 0, length(uv().sub(vec2(0.36, 0.66))).mul(2)));
      const twinkle = pow(sin(t.mul(r3.mul(26).add(6)).add(a.mul(9))).mul(0.5).add(0.5), 5).mul(3).add(0.35);
      const world = cubeTexture(innerCube, normalize(vec3(spread.x, r3.sub(0.3), spread.z))).rgb;
      return vec4(world.mul(1.4).add(vec3(0.42, 0.47, 0.5)).mul(drop).mul(twinkle).mul(smoothstep(0, 0.03, t)).mul(u.fade).mul(smoothstep(4.5, 1.5, t)), 1);
    })();
    this.glitter = new THREE.Sprite(g);
    this.glitter.count = Math.round(count * 3);
    this.glitter.frustumCulled = false;
    this.glitter.renderOrder = 21;
    this.glitter.visible = false;
  }

  /** a bubble has no glass: only droplets fly */
  water = false;

  get parts(): THREE.Object3D[] {
    if (this.water) return [this.glitter];
    return [...(this.whole ? [this.whole] : []), this.mesh, this.splinters, this.glitter];
  }

  /** The same pieces for the other world. */
  get pieces(): THREE.BufferGeometry {
    return this.geometry;
  }

  setVisible(on: boolean): void {
    for (const part of this.parts) part.visible = on;
  }

  dispose(): void {
    (this.mesh.material as THREE.Material).dispose();
    (this.whole?.material as THREE.Material | undefined)?.dispose();
    this.glitter.material.dispose();
    this.splinters.geometry.dispose();
    (this.splinters.material as THREE.Material).dispose();
  }
}

/** Thousands of tiny slivers between the big shards. They flash as they tumble. */
function splinterMesh(u: ShardUniforms, count: number, radius: number, innerCube: THREE.CubeTexture): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.4, 0, 0.6, -0.2, 0, -0.1, 0.7, 0]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  m.fog = false;
  const i = instanceIndex;
  const a = hash(i.add(31)).mul(6.2832);
  const [r1, r2, r3, r4, r5] = [101, 3001, 5003, 8009, 12007].map((k) => hash(i.add(k))) as [N, N, N, N, N];
  const facing = varyingProperty('vec3', 'vSplinter');
  const t = max(u.time.sub(r1.mul(0.1)), 0);
  m.positionNode = Fn(() => {
    const side = normalize(cross(vec3(0, 1, 0), u.impact));
    const spread = side.mul(a.cos()).add(cross(u.impact, side).mul(a.sin())).toVar();
    const from = normalize(u.impact.add(spread.mul(r1.mul(r1).mul(0.55).add(0.01))));
    // a cone of splinters goes in with you, a thinner one sprays back
    const forward = select(r5.greaterThan(0.8), r3.mul(0.7).add(0.1), r3.mul(-1.5).sub(0.1));
    const velocity = spread.mul(r2.mul(r2).mul(0.85).add(0.06)).add(u.impact.mul(forward)).mul(0.62);
    const place = from.add(velocity.mul(float(1).sub(exp(t.mul(-0.7))).div(0.7))).add(vec3(0, -0.11, 0).mul(t.mul(t)));
    const axis = normalize(vec3(r2, r3, r4).sub(0.5).add(0.001));
    const spin = t.mul(r4.mul(17).add(4)).add(a.mul(3));
    const size = r4.mul(r4).mul(r4).mul(0.022).add(0.0028);
    const shape = positionLocal.mul(vec3(r5.mul(0.9).add(0.35), r3.mul(1.3).add(0.5), 1)).mul(size).mul(smoothstep(0, 0.02, t));
    facing.assign(rotateAround(vec3(0, 0, 1), axis, spin));
    return place.add(rotateAround(shape, axis, spin)).mul(radius);
  })();
  m.colorNode = Fn(() => {
    const view = normalize(positionWorld.sub(cameraPosition));
    const n0 = normalize(facing);
    const n = select(dot(n0, view).greaterThan(0), n0.negate(), n0);
    const fresnel = float(0.06).add(float(0.94).mul(pow(abs(dot(n, view)).oneMinus(), 3)));
    const bounce = reflect(view, n);
    const flash = pow(clamp(dot(bounce, normalize(vec3(-0.3, 0.7, 0.6))), 0, 1), 160).mul(0.9);
    const close = smoothstep(0.02, 0.09, length(positionWorld.sub(cameraPosition)).div(radius)); // would be a blur right in front of the lens
    const c = cubeTexture(innerCube, bounce).rgb.mul(1.5).add(vec3(0.03, 0.045, 0.045)).add(vec3(1, 0.88, 0.72).mul(flash));
    return vec4(c, clamp(fresnel.mul(0.9).add(flash).add(0.08), 0, 1).mul(u.fade).mul(close));
  })();
  const mesh = new THREE.Mesh(g, m);
  (mesh as unknown as { count: number }).count = count;
  mesh.frustumCulled = false;
  mesh.renderOrder = 21;
  mesh.visible = false;
  return mesh;
}

/** Turns the flat shard polygons into curved plates with thickness. */
/** The pieces are the same for every globe, so they are cut once and kept. */
const cut = new Map<number, THREE.BufferGeometry>();
function shardGeometry(count: number): THREE.BufferGeometry {
  const known = cut.get(count);
  if (known) return known;
  const impact = new THREE.Vector3(...CONFIG.dive.impactDir);
  const cells = fractureSphere(impact, count);
  const random = rng(3);
  const pos: number[] = [];
  const nor: number[] = [];
  const centre: number[] = [];
  const shard: number[] = [];
  const edge: number[] = [];
  const thick = 0.986;
  const v = new THREE.Vector3();
  for (const cell of cells) {
    const { corners, center: c } = cell;
    const size = Math.max(...corners.map((p) => p.distanceTo(c)));
    const data = [cell.angle, cell.random, random(), size];
    const put = (p: THREE.Vector3, n: THREE.Vector3, border: number, kind: number): void => {
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      centre.push(c.x, c.y, c.z);
      shard.push(...data);
      edge.push(border, kind);
    };
    /** Splits a triangle until it follows the curve of the ball. */
    const curved = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, ea: number, eb: number, ed: number, depth: number, inner: boolean): void => {
      if (depth > 0) {
        const ab = a.clone().add(b).normalize();
        const bd = b.clone().add(d).normalize();
        const da = d.clone().add(a).normalize();
        const eab = (ea + eb) / 2;
        const ebd = (eb + ed) / 2;
        const eda = (ed + ea) / 2;
        curved(a, ab, da, ea, eab, eda, depth - 1, inner);
        curved(ab, b, bd, eab, eb, ebd, depth - 1, inner);
        curved(da, bd, d, eda, ebd, ed, depth - 1, inner);
        curved(ab, bd, da, eab, ebd, eda, depth - 1, inner);
        return;
      }
      const list: [THREE.Vector3, number][] = inner ? [[a, ea], [d, ed], [b, eb]] : [[a, ea], [b, eb], [d, ed]];
      for (const [p, e] of list) {
        if (inner) put(v.copy(p).multiplyScalar(thick).clone(), p.clone().negate(), e, 0);
        else put(p, p, e, 0);
      }
    };
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i]!;
      const b = corners[(i + 1) % corners.length]!;
      // distance from the centre of the shard to this border, for the crack line
      const along = b.clone().sub(a).normalize();
      const inset = c.clone().sub(a).addScaledVector(along, -c.clone().sub(a).dot(along)).length();
      const depth = size > 0.7 ? 3 : size > 0.3 ? 2 : size > 0.14 ? 1 : 0;
      // corners were cut anticlockwise around the seed when seen from outside, or the other way round
      const outwards = b.clone().sub(a).cross(c.clone().sub(a)).dot(c) > 0;
      const [p, q] = outwards ? [a, b] : [b, a];
      curved(c, p, q, inset, 0, 0, depth, false);
      curved(c, p, q, inset, 0, 0, depth, true);
      // broken side wall
      const n = c.clone().sub(a).addScaledVector(along, -c.clone().sub(a).dot(along)).negate().normalize();
      const a1 = a.clone().multiplyScalar(thick);
      const b1 = b.clone().multiplyScalar(thick);
      const faces = b.clone().sub(a).cross(b1.clone().sub(a)).dot(n) > 0;
      for (const x of faces ? [a, b, b1, a, b1, a1] : [a, b1, b, a, a1, b1]) put(x, n, 0, 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('centre', new THREE.BufferAttribute(new Float32Array(centre), 3));
  g.setAttribute('shard', new THREE.BufferAttribute(new Float32Array(shard), 4));
  g.setAttribute('edge', new THREE.BufferAttribute(new Float32Array(edge), 2));
  cut.set(count, g);
  return g;
}
