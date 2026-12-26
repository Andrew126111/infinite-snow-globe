import * as THREE from 'three/webgpu';
import { breathe } from '../../core/slices';
import { clamp, damp, lookQuat, smoothstep } from '../../core/math';
import {
  type N, Fn, abs, acos, atan, clamp as sclamp, dot, float, length, max, mix, normalLocal, normalize, positionLocal, pow, sin, smoothstep as sstep, step, uniform, varyingProperty, vec2, vec3, vec4,
} from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { noise } from '../../materials/noise';
import type { StreetSpace } from '../street/space';

const LENGTH = 13.5;

/** Middle line of the statue from nose to fluke tips, as [z, y] in the scan's own units. */
const SPINE: [number, number][] = [[0.546, 0.94], [0.444, 0.9], [0.24, 0.788], [0.002, 0.69], [-0.27, 0.66], [-0.44, 0.672], [-0.61, 0.735], [-0.73, 0.84], [-0.775, 0.955], [-0.812, 1.075]];

/** Height of the belly in the scan's units; everything below it, except the flippers, is plinth. */
const CUT = 0.507;
/** The statue does not stand exactly in the middle of its file. */
const OFF_CENTRE = 0.034;

/**
 * The scan is a bronze statue: a whale arched over a wave on a plinth. This turns it back into an
 * animal. The plinth is thrown away, the arched spine is straightened so the swimming motion can
 * bend it again, and the coarse surface is smoothed.
 *
 * Result: nose towards +z, y up, metres, centre of the body near the origin.
 */
export async function whaleGeometry(statue: THREE.BufferGeometry, world: THREE.Matrix4): Promise<THREE.BufferGeometry> {
  const src = statue.clone().applyMatrix4(world);
  await breathe();
  const p = src.attributes.position!;
  const index = src.index!;
  // weld vertices that share a place
  const ids = new Map<string, number>();
  const points: THREE.Vector3[] = [];
  const weld = new Int32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    if (i % 500 === 499) await breathe();
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const key = `${Math.round(v.x * 4000)},${Math.round(v.y * 4000)},${Math.round(v.z * 4000)}`;
    let id = ids.get(key);
    if (id === undefined) {
      ids.set(key, (id = points.length));
      points.push(v);
    }
    weld[i] = id;
  }
  await breathe();
  let faces: number[][] = [];
  for (let i = 0; i < index.count; i += 3) {
    const f = [weld[index.getX(i)]!, weld[index.getX(i + 1)]!, weld[index.getX(i + 2)]!];
    if (f[0] !== f[1] && f[1] !== f[2] && f[0] !== f[2]) faces.push(f);
  }
  // saw through the wave just under the belly, then keep only the piece that holds the tail
  faces = faces.filter((f) => f.every((i) => points[i]!.y > CUT || (Math.abs(points[i]!.x) > 0.16 && points[i]!.y > 0.44)));
  const parent = points.map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  for (const [a, b, c] of faces as [number, number, number][]) {
    parent[root(a)] = root(b);
    parent[root(b)] = root(c);
  }
  const tail = root(points.reduce((best, v, i) => (v.y > points[best]!.y ? i : best), 0));
  faces = faces.filter((f) => root(f[0]!) === tail);
  await breathe();
  closeHoles(points, faces);
  await breathe();

  // straighten
  const curve = new THREE.SplineCurve(SPINE.map(([z, y]) => new THREE.Vector2(z, y)));
  const samples = curve.getSpacedPoints(400);
  const total = curve.getLength();
  const k = LENGTH / total;
  const straighten = (v: THREE.Vector3): THREE.Vector3 => {
    let best = 0;
    let bd = 9;
    samples.forEach((s, i) => {
      const d = (s.x - v.z) ** 2 + (s.y - v.y) ** 2;
      if (d < bd) [bd, best] = [d, i];
    });
    const a = samples[Math.max(0, best - 3)]!;
    const b = samples[Math.min(400, best + 3)]!;
    const t = b.clone().sub(a).normalize(); // towards the tail
    const rel = new THREE.Vector2(v.z, v.y).sub(samples[best]!);
    const s = (best / 400) * total + rel.dot(t);
    const up = rel.x * t.y - rel.y * t.x;
    return new THREE.Vector3((v.x + OFF_CENTRE) * k, up * k, LENGTH * 0.42 - s * k);
  };
  const straight: THREE.Vector3[] = [];
  for (const [i, v] of points.entries()) {
    straight.push(straighten(v));
    if (i % 200 === 199) await breathe();
  }
  const once = await smooth({ points: straight, faces });
  await breathe();
  const out = await smooth(once);
  await breathe();
  const used = new Float32Array(out.points.length * 3);
  out.points.forEach((v, i) => v.toArray(used, i * 3));
  await breathe();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(used, 3));
  g.setIndex(out.faces.flat());
  await breathe();
  await vertexNormals(g);
  return g;
}

/** The same sums as `computeVertexNormals`, in slices: a whale takes longer than a frame. */
async function vertexNormals(g: THREE.BufferGeometry): Promise<void> {
  const p = g.attributes.position!;
  const index = g.index!;
  const n = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  const [a, b, c, sum] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < index.count; i += 3) {
    if (i % 12000 === 11997) await breathe();
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const;
    a.fromBufferAttribute(p, corners[0]);
    b.fromBufferAttribute(p, corners[1]);
    c.fromBufferAttribute(p, corners[2]).sub(b).cross(a.sub(b));
    for (const k of corners) {
      sum.fromBufferAttribute(n, k).add(c);
      n.setXYZ(k, sum.x, sum.y, sum.z);
    }
  }
  g.setAttribute('normal', n);
  await breathe();
  g.normalizeNormals();
}

/** Edges used by only one triangle form rings around holes. Each ring gets a middle point and a fan. */
function closeHoles(points: THREE.Vector3[], faces: number[][]): void {
  const next = new Map<number, number>();
  const edges = new Set(faces.flatMap(([a, b, c]) => [`${a},${b}`, `${b},${c}`, `${c},${a}`]));
  for (const f of faces)
    for (let k = 0; k < 3; k++) {
      const a = f[k]!;
      const b = f[(k + 1) % 3]!;
      if (!edges.has(`${b},${a}`)) next.set(b, a);
    }
  while (next.size) {
    const start = next.keys().next().value!;
    const ring: number[] = [];
    for (let i: number | undefined = start; i !== undefined && next.has(i); ) {
      ring.push(i);
      const j: number = next.get(i)!;
      next.delete(i);
      i = j;
    }
    if (ring.length < 3) continue;
    const middle = ring.reduce((sum, i) => sum.add(points[i]!), new THREE.Vector3()).divideScalar(ring.length);
    points.push(middle);
    ring.forEach((a, k) => faces.push([a, ring[(k + 1) % ring.length]!, points.length - 1]));
  }
}

interface Net {
  points: THREE.Vector3[];
  faces: number[][];
}

/** Splits every triangle in four and pulls the new points onto the curved surface the normals suggest. */
async function smooth({ points, faces }: Net): Promise<Net> {
  const normals = points.map(() => new THREE.Vector3());
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (const f of faces as [number, number, number][]) {
    a.subVectors(points[f[1]]!, points[f[0]]!);
    b.subVectors(points[f[2]]!, points[f[0]]!);
    a.cross(b);
    for (const i of f) normals[i]!.add(a);
  }
  for (const n of normals) n.normalize();
  await breathe();
  const next = points.map((p) => p.clone());
  const mids = new Map<string, number>();
  const mid = (i: number, j: number): number => {
    const key = i < j ? `${i},${j}` : `${j},${i}`;
    let id = mids.get(key);
    if (id === undefined) {
      const m = points[i]!.clone().add(points[j]!).multiplyScalar(0.5);
      const pull = new THREE.Vector3();
      for (const q of [i, j]) pull.addScaledVector(normals[q]!, -m.clone().sub(points[q]!).dot(normals[q]!) * 0.5);
      mids.set(key, (id = next.length));
      next.push(m.addScaledVector(pull, 0.7));
    }
    return id;
  };
  const split: number[][] = [];
  for (const [n, [i, j, k]] of (faces as [number, number, number][]).entries()) {
    if (n % 500 === 499) await breathe();
    const ij = mid(i, j);
    const jk = mid(j, k);
    const ki = mid(k, i);
    split.push([i, ij, ki], [ij, j, jk], [ki, jk, k], [ij, jk, ki]);
  }
  return { points: next, faces: split };
}

/**
 * A humpback whale, alive.
 *
 * It swims along a path between the towers. How far along depends on where YOU are: it hurries or
 * dawdles a little so that it always passes right above you, whatever speed you travel at.
 */
export class Whale {
  readonly group = new THREE.Group();
  /** world position of the eye nearest to you */
  readonly eye = new THREE.Vector3();
  /** 0..1, how much it holds your attention */
  presence = 0;
  readonly centre = new THREE.Vector3(0, 40, -999);

  private readonly path = new THREE.CatmullRomCurve3([
    [5, 27, -150], [4.5, 21, -128], [1.5, 14.5, -106], [1.6, 11.2, -88], [3.0, 9.7, -70], [2.6, 10.6, -50], [0.5, 14, -26], [-1, 19, 4], [0, 27, 40],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
  private readonly metres = this.path.getLength();
  private readonly meet: number;
  private along = 0;
  private roll = 0;
  private curious = 0;
  private blinkAt = 3;
  private stroke = 0;

  private readonly matrix = uniform(new THREE.Matrix4());
  private readonly phase = uniform(0);
  private readonly gaze = uniform(new THREE.Vector3(1, 0, 0));
  private readonly gazeOther = uniform(new THREE.Vector3(-1, 0, 0));
  private readonly lid = uniform(1);
  private readonly eyeAt = new THREE.Vector3(1.05, -0.15, 2.9);
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();

  constructor(private readonly space: StreetSpace) {
    // where on the path is it right above the street at z = -70?
    let best = 0;
    for (let i = 0; i <= 200; i++) if (Math.abs(this.path.getPointAt(i / 200).z + 70) < Math.abs(this.path.getPointAt(best).z + 70)) best = i / 200;
    this.meet = best;
  }

  /** Body wave: the tail beats up and down, the head hardly moves. */
  private swim(p: N, n: N | null): N {
    const back = float(LENGTH * 0.42).sub(p.z).div(LENGTH).clamp(0, 1.1).toVar();
    const wave = this.phase.sub(back.mul(2.6)).toVar();
    const size = back.mul(back).mul(0.95).add(0.05).toVar();
    const lift = sin(wave).mul(size);
    // slope of the wave, to lean the normals with it
    const slope = sin(wave.add(1.5708)).mul(size).mul(2.6 / LENGTH).sub(sin(wave).mul(back).mul(1.9 / LENGTH));
    // the long flippers steer: they rise and fall slowly, tips last
    const reach = max(abs(p.x).sub(1.0), 0);
    const flipper = sstep(-2.6, -0.6, p.z).mul(sstep(4.2, 2.2, p.z)).mul(reach);
    const wing = sin(this.phase.mul(0.5).sub(reach.mul(0.35))).mul(flipper).mul(0.17);
    if (n) n.assign(normalize(vec3(n.x, n.y, n.z.sub(slope.mul(n.y)))));
    return p.add(vec3(0, lift.add(wing), 0));
  }
  private place(o: { offset?: THREE.Vector3 } = {}): N {
    return Fn(() => {
      const n = normalLocal.toVar();
      const base = o.offset ? vec3(o.offset.x, o.offset.y, o.offset.z) : positionLocal;
      let p = this.swim(base, o.offset ? null : n);
      if (o.offset) p = p.add(positionLocal);
      const at = this.matrix.mul(vec4(p, 1)).xyz.toVar();
      this.space.flat.assign(at);
      normalLocal.assign(this.matrix.mul(vec4(n, 0)).xyz);
      return at;
    })();
  }

  async load(scope: AssetScope): Promise<void> {
    const statue = await scope.model('bronze_whale_statue');
    let mesh: THREE.Mesh | null = null;
    statue.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
    });
    const source = mesh! as THREE.Mesh;
    const geo = await whaleGeometry(source.geometry, source.matrixWorld);
    await breathe();
    this.findEye(geo);

    const { space } = this;
    const local = varyingProperty('vec3', 'vWhale');
    const skin = new THREE.MeshStandardNodeMaterial();
    const p = local;
    const mottled = noise(p.zy.mul(0.09).add(p.x.mul(0.05))).r;
    const fine = noise(p.zx.mul(0.5).add(p.y.mul(0.3))).g;
    // dark back, pale throat and belly with a ragged border
    const pale = sstep(-0.25, -0.95, p.y.add(mottled.sub(0.5).mul(1.6)).add(sstep(1.2, 2.6, abs(p.x)).mul(0.6)));
    const under = sstep(1.3, 2.4, abs(p.x)).mul(sstep(0.1, -0.2, normalLocal.y)); // white under the flippers
    const back = mix(vec3(0.03, 0.04, 0.047), vec3(0.085, 0.1, 0.105), mottled.mul(fine).mul(1.6));
    const belly = vec3(0.42, 0.45, 0.42).mul(fine.mul(0.5).add(0.65));
    // pleats: long grooves from the chin to the navel
    const around = atan(p.x, p.y.negate().add(0.2));
    const inPleats = sstep(-0.9, 0.2, p.z).mul(sstep(0.35, -0.25, p.y)).mul(sstep(1.75, 1.3, abs(p.x)));
    const groove = pow(abs(sin(around.mul(13).add(noise(vec2(p.z.mul(0.04), 0.3)).r.mul(3)))), 0.6);
    // the mouth is a long line that turns down before the eye
    const mouth = sstep(0.05, 0.015, abs(p.y.sub(p.z.sub(3).mul(0.055)).add(0.02).add(sstep(3.4, 2.8, p.z).mul(0.28)))).mul(sstep(2.6, 2.9, p.z));
    // barnacles sit on the chin, the knobbly head and the front of the flippers
    const cell = noise(vec2(p.z.add(p.x), p.y.add(p.x.mul(0.6))).mul(0.42)).a;
    const colony = sstep(0.55, 0.68, noise(p.zy.mul(0.13).add(0.37)).g.add(sstep(2.6, 5.2, p.z).mul(0.12)).add(sstep(1.6, 3, abs(p.x)).mul(0.06)));
    const barnacle = sstep(0.3, 0.16, cell).mul(colony);
    const scars = sstep(0.71, 0.74, noise(vec2(p.z.mul(0.05).add(p.y.mul(0.21)), p.y.mul(0.5).add(p.x.mul(0.2)))).g).mul(0.35);
    const base = mix(mix(back, vec3(0.3, 0.33, 0.32), scars), belly, max(pale, under));
    // folds of skin around the eye: a dark socket and two creases that follow its almond shape
    const toEye = vec2(p.z.sub(this.eyeAt.z).mul(0.72), p.y.sub(this.eyeAt.y)).toVar();
    const ring = length(toEye).add(fine.sub(0.5).mul(0.03)).toVar();
    const folds = sstep(0.03, 0.0, abs(ring.sub(0.2))).mul(0.55).add(sstep(0.025, 0.0, abs(ring.sub(0.29))).mul(0.35)).add(sstep(0.24, 0.1, ring).mul(0.45)).mul(sstep(0.3, 0.6, abs(p.x)));
    const albedo = mix(mix(base, back.mul(0.8), sstep(0.62, 0.2, ring)).mul(folds.oneMinus()).mul(mix(float(1), groove.mul(0.75).add(0.25), inPleats)).mul(mouth.mul(0.8).oneMinus()), vec3(0.4, 0.4, 0.34).mul(cell.mul(1.4).add(0.6)), barnacle.mul(0.85));
    space.finish(skin, { albedo, rough: mix(float(0.42), float(0.9), barnacle).add(fine.mul(0.14)), reflectivity: float(0.03), extra: albedo.mul(vec3(0.1, 0.27, 0.26)).mul(0.9) });
    skin.positionNode = Fn(() => {
      local.assign(positionLocal);
      return this.place();
    })();
    await breathe();
    const bodyMesh = new THREE.Mesh(geo, skin);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    this.group.add(bodyMesh, this.eyeball(1), this.eyeball(-1));
    this.group.traverse((o) => (o.frustumCulled = false));
  }

  /** The eye sits low on the side of the head, just behind the corner of the mouth. */
  private findEye(g: THREE.BufferGeometry): void {
    const p = g.attributes.position!;
    let best = 9;
    for (let i = 0; i < p.count; i++) {
      if (p.getX(i) < 0.4) continue;
      const d = Math.hypot(p.getZ(i) - 2.62, p.getY(i) + 0.32);
      if (d < best) {
        best = d;
        this.eyeAt.set(p.getX(i), p.getY(i), p.getZ(i));
      }
    }
  }

  private eyeball(side: 1 | -1): THREE.Mesh {
    const r = 0.15;
    const m = new THREE.MeshBasicNodeMaterial();
    const at = this.eyeAt.clone();
    at.x = side * (at.x - r * 0.42);
    const dir = varyingProperty('vec3', 'vEye');
    const place = this.place({ offset: at });
    m.positionNode = Fn(() => {
      dir.assign(positionLocal.div(r));
      return place;
    })();
    m.colorNode = Fn(() => {
      const d = normalize(dir).toVar();
      const g = side > 0 ? this.gaze : this.gazeOther;
      const angle = acos(sclamp(dot(d, g), -1, 1)).toVar();
      const h = d.z.sub(g.z);
      const v = d.y.sub(g.y);
      // whales have a wide, bean-shaped pupil
      const pupil = sstep(0.3, 0.24, length(vec2(h.mul(0.62), v.mul(1.35).add(h.mul(h).mul(0.7)))));
      const fibres = noise(vec2(atan(v, h).mul(0.7), angle.mul(0.2))).g;
      const iris = mix(vec3(0.035, 0.02, 0.012), vec3(0.2, 0.115, 0.055), fibres.mul(sstep(0.62, 0.35, angle)));
      const white = vec3(0.1, 0.095, 0.085).mul(sstep(1.35, 0.6, angle).mul(0.5).add(0.5));
      const ball = mix(mix(white, iris, sstep(0.66, 0.6, angle)), vec3(0.002, 0.003, 0.004), pupil);
      // eyelids: heavy skin above and below, closing when it blinks
      const open = this.lid.mul(0.36).add(0.02);
      const lids = sstep(open, open.add(0.07), abs(d.y.add(0.04).add(d.z.mul(d.z).mul(0.2))));
      const crease = sstep(0.0, 0.16, abs(abs(d.y).sub(open).sub(0.13))).mul(0.6).add(0.4);
      const lidSkin = vec3(0.075, 0.09, 0.095).mul(crease);
      const light = space_light(d);
      const wet = pow(max(dot(d, normalize(vec3(side * 0.62, 0.62, 0.36))), 0), 260).mul(2.6).add(pow(max(dot(d, normalize(vec3(side * 0.8, 0.4, -0.2))), 0), 60).mul(0.12));
      return vec4(mix(ball.mul(light).mul(1.6).add(vec3(0.6, 1, 0.95).mul(wet).mul(this.lid)), lidSkin.mul(light), lids), 1);
    })();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), m);
    return mesh;
  }

  /** It noticed you: a roll towards you and a longer look. */
  greet(): void {
    this.curious = 1;
  }

  update(dt: number, t: number, camera: THREE.Vector3): void {
    // where it would like to be for your place on the track
    const want = t < 0.45 ? this.meet * smoothstep(0.06, 0.45, t) : this.meet + (1 - this.meet) * clamp((t - 0.45) / 0.36);
    if (want < 0.08 && this.along > 0.5) this.along = 0; // you went back to the start: it comes round again
    const lead = (want - this.along) * this.metres;
    if (Math.abs(lead) > 48) this.along = clamp(want); // far out of sight: just be in the right place
    const speed = 3.6 * clamp(1 + lead / 7, 0.3, 2.7) * (1 - this.curious * 0.35);
    this.along = clamp(this.along + (speed * dt) / this.metres, 0, 1);
    this.stroke += dt * (0.55 + speed * 0.14);
    this.phase.value = this.stroke;
    this.curious = Math.max(0, this.curious - dt * 0.14);

    const u = clamp(this.along, 0.0005, 0.9995);
    this.path.getPointAt(u, this.centre);
    this.path.getTangentAt(u, this.v);
    // lookQuat points -z forward; the whale's nose is +z
    lookQuat(this.centre, this.w.copy(this.centre).sub(this.v), this.q);
    const ahead = this.path.getTangentAt(Math.min(0.9995, u + 0.03), new THREE.Vector3());
    const toYou = Math.sign(camera.x - this.centre.x) || 1;
    const near = smoothstep(26, 9, camera.distanceTo(this.centre));
    // banks into turns, and tips its near side down to see you better
    const roll = clamp((ahead.x - this.v.x) * 3, -0.5, 0.5) - toYou * near * (0.16 + this.curious * 0.3);
    this.roll = damp(this.roll, roll, 0.9, dt);
    this.q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.roll));
    this.matrix.value.compose(this.centre, this.q, ONE);

    // the eyes: turn towards the camera, as far as an eye can turn
    const inverse = this.matrix.value.clone().invert();
    const local = camera.clone().applyMatrix4(inverse);
    for (const [side, g] of [[1, this.gaze], [-1, this.gazeOther]] as const) {
      const from = new THREE.Vector3(side * this.eyeAt.x, this.eyeAt.y, this.eyeAt.z);
      const dir = local.clone().sub(from).normalize();
      const out = new THREE.Vector3(side, -0.05, 0.12).normalize();
      const angle = out.angleTo(dir);
      const limit = 0.62;
      if (angle > limit) dir.copy(out).applyAxisAngle(new THREE.Vector3().crossVectors(out, dir).normalize(), limit);
      g.value.lerp(dir, 1 - Math.exp(-3.5 * dt)).normalize();
      if (Math.sign(local.x || 1) === side) this.eye.copy(from).applyMatrix4(this.matrix.value);
    }
    this.blinkAt -= dt;
    const b = -this.blinkAt;
    this.lid.value = b > 0 ? 1 - Math.sin(clamp(b / 0.9) * Math.PI) : 1;
    if (b > 0.9) this.blinkAt = 4 + Math.random() * 5;
    this.presence = near * (this.along > 0.985 ? 0 : 1);
    this.group.visible = this.along < 0.999;
  }
}

/** Soft light from the surface on something small and round. */
const space_light = (d: N): N => mix(vec3(0.05, 0.14, 0.15), vec3(0.3, 0.75, 0.75), d.y.mul(0.5).add(0.5)).mul(step(-2, d.y));
const ONE = new THREE.Vector3(1, 1, 1);
