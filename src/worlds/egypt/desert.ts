import * as THREE from 'three/webgpu';
import { clamp, rng } from '../../core/math';
import {
  type N, Fn, If, abs, cameraPosition, clamp as clampN, cos, dot, exp, float, fwidth, length, max, min, mix, normalWorld, normalize, positionLocal, positionWorld, sin,
  smoothstep, texture, uniform, uniformArray, varying, vec2, vec3,
} from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { townAt } from './city';
import { CAMP, DISC, DOME, FIRES, groundAt, MOON } from './plan';
import { chipped, stoneSmall, viewOf } from './pyramids';
import type { EgyptSpace } from './space';

/** Capsules that stand in for the horse when its shadow is worked out. */
export const SHADOW_BONES = 14;

/**
 * The sand. One sheet whose squares are half a metre wide at the camp and grow with distance.
 * Ripples and footprints are far too fine for a mesh: they are bumps in the shading.
 */
export class Desert {
  readonly group = new THREE.Group();
  /** the horse's bones seen from the side: start x, y, end x, y in metres from the point below its middle */
  readonly horseBones = uniformArray(Array.from({ length: SHADOW_BONES }, () => new THREE.Vector4()));
  /** x, ground height, z of the horse, and how solid it is */
  readonly horseAt = uniform(new THREE.Vector4(0, 0, 0, 0));
  readonly horseDir = uniform(new THREE.Vector2(1, 0));
  private readonly n: number;
  private readonly heights: Float32Array;

  constructor(private readonly space: EgyptSpace, low: boolean) {
    this.n = low ? 170 : 208;
    this.heights = new Float32Array((this.n + 1) ** 2);
  }

  /** Grid line number (from -1 to 1) to metres, and back. */
  private static out(u: number): number {
    return Math.sign(u) * (58 * Math.abs(u) + 1750 * Math.abs(u) ** 5);
  }
  private static back(x: number): number {
    let u = clamp(Math.abs(x) / 58, 0, 1);
    for (let i = 0; i < 12; i++) u -= (58 * u + 1750 * u ** 5 - Math.abs(x)) / (58 + 8750 * u ** 4);
    return Math.sign(x) * u;
  }

  /** Height of the drawn sand itself. Feet and objects near the camp use this, so nothing sinks or floats. */
  readonly surfaceAt = (x: number, z: number): number => {
    const { n } = this;
    const gx = (Desert.back(x) * 0.5 + 0.5) * n;
    const gz = (Desert.back(z) * 0.5 + 0.5) * n;
    const i = clamp(Math.floor(gx), 0, n - 1);
    const j = clamp(Math.floor(gz), 0, n - 1);
    const line = (k: number): number => Desert.out((k / n) * 2 - 1);
    const u = clamp((x - line(i)) / (line(i + 1) - line(i)));
    const v = clamp((z - line(j)) / (line(j + 1) - line(j)));
    const h = (a: number, b: number): number => this.heights[(j + b) * (n + 1) + i + a]!;
    // each square is two triangles, split from its near-left to its far-right corner
    return u > v ? h(0, 0) + (h(1, 0) - h(0, 0)) * u + (h(1, 1) - h(1, 0)) * v : h(0, 0) + (h(1, 1) - h(0, 1)) * u + (h(0, 1) - h(0, 0)) * v;
  };

  async build(scope: AssetScope, breathe: () => Promise<void>, low: boolean): Promise<void> {
    const { n, heights } = this;
    const pos = new Float32Array((n + 1) ** 2 * 3);
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const x = Desert.out((i / n) * 2 - 1);
        const z = Desert.out((j / n) * 2 - 1);
        const k = j * (n + 1) + i;
        heights[k] = groundAt(x, z);
        pos.set([x, heights[k]!, z], k * 3);
      }
      if (j % 12 === 0) await breathe();
    }
    const index = new Uint32Array(n * n * 6);
    for (let j = 0, k = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        for (const q of [a, a + n + 2, a + 1, a, a + n + 1, a + n + 2]) index[k++] = q;
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeVertexNormals();
    await breathe();
    const marks = scope.own(await footprints(low ? 1024 : 2048, breathe));
    const sand = new THREE.Mesh(geo, await this.material(scope, marks));
    sand.frustumCulled = false;
    sand.receiveShadow = true;
    sand.name = 'sand';

    // the thick edge of the plate, seen only from outside the globe
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(DISC - 2, DISC - 40, 110, 128, 1, true), new THREE.MeshStandardNodeMaterial({ color: 0x9a744c, roughness: 1 }));
    plate.position.set(DOME.centre.x, -95, DOME.centre.z);
    plate.name = 'plate';

    // white chips of limestone lie scattered everywhere
    const random = rng(19);
    const count = low ? 500 : 1500;
    const chips = new THREE.InstancedMesh(chipped(1), stoneSmall(this.space), count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < count; i++) {
      const a = random() * 6.283;
      const r = 3 + random() ** 1.4 * 190;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r - 14;
      // mostly chips; every now and then a block that rolled away from the pyramids
      const s = (0.01 + random() ** 7 * 0.13) * (1 + r * 0.01) + (r > 28 && random() < 0.16 ? 0.12 + random() ** 2 * 0.75 : 0);
      q.setFromEuler(new THREE.Euler(random() * 0.6, random() * 6.283, random() * 0.6));
      const inTent = Math.abs(x - CAMP.tent.x) < 4 && Math.abs(z - CAMP.tent.z) < 3.2;
      m.compose(new THREE.Vector3(x, this.surfaceAt(x, z) + s * 0.12 - (inTent ? 5 : 0), z), q, new THREE.Vector3(s * 1.3, s * 0.7, s));
      chips.setMatrixAt(i, m);
    }
    chips.frustumCulled = false;
    chips.receiveShadow = true;
    this.group.add(sand, plate, chips);
    this.plate = plate;
    this.chips = chips;
  }
  plate!: THREE.Mesh;
  chips!: THREE.Mesh;

  /**
   * Shadow of the galloping horse on the sand. The horse is thin compared with its length, so it is
   * treated as a cut-out standing upright: follow the moonlight from the sand up to that cut-out and
   * ask how far the nearest bone is.
   */
  private horseShade(p: N): N {
    return Fn(() => {
      const lit = float(1).toVar();
      const h = this.horseAt;
      const o = p.sub(h.xyz).toVar();
      If(h.w.greaterThan(0.01).and(length(o.xz).lessThan(150)), () => {
        const d = this.horseDir;
        const side = vec2(d.y.negate(), d.x);
        const m = vec3(MOON.x, MOON.y, MOON.z);
        const speed = dot(m.xz, side).toVar();
        // when moonlight runs along the horse there is no cut-out to hit; its width still blocks some
        const safe = mix(float(0.22), abs(speed), smoothstep(0.05, 0.25, abs(speed))).mul(speed.lessThan(0).select(-1, 1));
        const t = dot(o.xz, side).negate().div(safe).toVar();
        const at = vec2(dot(o.xz.add(m.xz.mul(t)), d), o.y.add(m.y.mul(t))).toVar();
        const near = float(99).toVar();
        for (let i = 0; i < SHADOW_BONES; i++) {
          const b = this.horseBones.element(i);
          const ab = b.zw.sub(b.xy).toVar();
          const ap = at.sub(b.xy).toVar();
          const k = clampN(dot(ap, ab).div(dot(ab, ab).max(0.01)), 0, 1);
          near.assign(min(near, length(ap.sub(ab.mul(k))).sub(i < 3 ? 5 : i < 6 ? 3 : 1.4)));
        }
        lit.assign(mix(float(1), smoothstep(-1, 3.2, near), h.w.mul(smoothstep(0, 4, t))));
      });
      return lit;
    })();
  }

  private async material(scope: AssetScope, marks: THREE.Texture): Promise<THREE.MeshStandardNodeMaterial> {
    const { space } = this;
    const set = await scope.textures('sand_03');
    const m = new THREE.MeshStandardNodeMaterial();
    const home = varying(positionLocal.xz);
    const flat = varying(normalWorld);
    const p = home;
    const away = length(positionWorld.sub(cameraPosition));

    // wind ripples run across the wind, which comes from the west and north-west. `line` counts them, noise bends them.
    const wander = noise(p.div(9.3)).r.sub(0.5).mul(5.2).add(noise(p.div(2.1)).g.sub(0.5).mul(1.5));
    const wind = vec2(0.86, 0.51);
    const ripple = (metres: number, bend: number): { slope: N; crest: N } => {
      const line = dot(p, wind).div(metres).add(wander.mul(bend)).mul(6.2832);
      const seen = smoothstep(2.4, 0.7, fwidth(line));
      // steep on the sheltered side, gentle on the other
      return { slope: cos(line.add(sin(line).mul(0.45))).mul(seen), crest: sin(line).mul(seen) };
    };
    const small = ripple(0.13, 1);
    const wide = ripple(1.9, 0.32);
    const calm = smoothstep(0.32, 0.6, noise(p.div(31)).r);

    // footprints and wheel tracks around the camp, stored as heights
    const st = p.sub(vec2(0, -12)).div(CAMP.tracks * 2).add(0.5);
    const inside = smoothstep(0.5, 0.46, max(abs(st.x.sub(0.5)), abs(st.y.sub(0.5))));
    const e = 1.4 / 2048;
    const h0 = texture(marks, st).r;
    const hx = texture(marks, st.add(vec2(e, 0))).r.sub(h0);
    const hz = texture(marks, st.add(vec2(0, e))).r.sub(h0);
    const trodden = smoothstep(0.03, 0.2, abs(h0.sub(0.5))).mul(inside);
    const deep = smoothstep(0.5, 0.25, h0).mul(inside);

    const bumps = texture(set.normal, p.div(1.9)).xy.sub(0.5).mul(smoothstep(26, 5, away).mul(0.9));
    const lumps = vec2(noise(p.div(3.4)).g.sub(noise(p.div(3.4).add(vec2(0.013, 0))).g), noise(p.div(3.4)).g.sub(noise(p.div(3.4).add(vec2(0, 0.013))).g)).mul(smoothstep(140, 30, away).mul(2.6));
    const worn = trodden.oneMinus().mul(calm.mul(0.75).add(0.25));
    const slope = wind.mul(small.slope.mul(0.36).mul(worn).add(wide.slope.mul(0.09).mul(smoothstep(110, 35, away))))
      .add(vec2(hx, hz).mul(inside).mul(5.5)).add(bumps.mul(0.55)).add(lumps);
    const n = normalize(flat.sub(vec3(slope.x, 0, slope.y)));

    // the scanned grains repeat every 2.7 m. From further off only their average colour is used, or a grid would show.
    const grain = mix(texture(set.map, p.div(2.7)).rgb, texture(set.map, p.div(2.7)).level(9).rgb, smoothstep(12, 70, away));
    // three patterns whose sizes never line up, so the picture does not repeat even from high above
    const turned = vec2(p.x.mul(0.8).sub(p.y.mul(0.6)), p.x.mul(0.6).add(p.y.mul(0.8)));
    const broad = noise(p.div(613)).r.mul(0.5).add(noise(turned.div(171)).g.mul(0.3)).add(noise(p.div(47)).r.mul(0.2));
    const patches = smoothstep(0.5, 0.62, noise(turned.div(530).add(0.3)).r.mul(0.6).add(noise(p.div(229)).g.mul(0.4)));
    const paler = smoothstep(0.5, 0.7, noise(turned.div(39)).r.mul(0.6).add(noise(p.div(11.3)).g.mul(0.4))).mul(patches.mul(0.8).add(0.2)).mul(smoothstep(700, 120, away).mul(0.75).add(0.25));
    let albedo = grain.mul(vec3(1.36, 1.0, 0.68)).mul(broad.mul(0.75).add(0.6));
    albedo = mix(albedo, vec3(0.63, 0.5, 0.36), paler.mul(0.32)); // bare limestone shows through
    albedo = albedo.mul(small.crest.mul(0.09).mul(worn).add(1)).mul(deep.mul(-0.3).add(1));
    // dark ash around the fire
    const ash = FIRES.map(([x, z]) => smoothstep(1.7, 0.7, length(p.sub(vec2(x, z))).add(noise(p.mul(0.7)).g.mul(0.5)))).reduce((a, b) => a.max(b));
    albedo = mix(albedo, vec3(0.05, 0.043, 0.038), ash.mul(0.75));
    const glint = smoothstep(0.965, 1, noise(p.mul(1.93)).b).mul(smoothstep(9, 2, away)).mul(0.5);

    // beyond the edge of the plateau the ground is Cairo's: dark asphalt under orange street light
    const town = townAt(p);
    const asphalt = mix(albedo, vec3(0.055, 0.047, 0.042), town);
    const street = vec3(1, 0.5, 0.19).mul(noise(p.div(61)).r.mul(0.2).add(noise(p.div(410)).g.mul(0.12))).mul(town).mul(smoothstep(0.6, 1, space.presence));
    space.finish(m, { albedo: asphalt, rough: float(0.94), normal: n, gloss: glint, extra: street, ao: space.under(positionWorld), vast: true });
    m.receivedShadowNode = Fn(([shadow]: [N]) => shadow.mul(space.moonlit(positionWorld)).mul(this.horseShade(positionWorld)));
    m.normalNode = Fn(() => normalize(viewOf(n)))();
    m.positionNode = space.flow(positionLocal);
    return m;
  }
}

/** Thin veils of sand that creep over the ground in front of the wind. */
export function creepingSand(space: EgyptSpace): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(140, 140, 40, 40).rotateX(-Math.PI / 2);
  const p = geo.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i) - 50;
    p.setXYZ(i, x, groundAt(x, z) + 0.1, z);
  }
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const at = positionWorld.xz;
  const go = vec2(0.62, 0.785).mul(space.time);
  const strands = noise(vec2(dot(at, vec2(0.62, 0.785)).mul(0.012).sub(space.time.mul(0.045)), dot(at, vec2(-0.785, 0.62)).mul(0.085)).add(noise(at.div(37)).r.mul(0.2))).r;
  const gust = smoothstep(0.45, 0.72, noise(at.sub(go.mul(3.2)).div(90)).r);
  const away = length(positionWorld.sub(cameraPosition));
  const veil = smoothstep(0.5, 0.75, strands).mul(gust).mul(smoothstep(66, 40, away)).mul(smoothstep(3, 12, away));
  m.colorNode = vec3(0.085, 0.08, 0.088).mul(space.moonlit(positionWorld)).add(space.warmAir(positionWorld));
  m.opacityNode = veil.mul(space.storm.add(space.dust).mul(0.3).add(0.12)).mul(exp(away.mul(-0.01)));
  const mesh = new THREE.Mesh(geo, m);
  mesh.renderOrder = 3;
  return mesh;
}

/** Draws the ground's memory of the last days as a height picture: grey is untouched, dark is pressed in, light is pushed up. */
async function footprints(size: number, breathe: () => Promise<void>): Promise<THREE.CanvasTexture> {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const k = size / (CAMP.tracks * 2);
  const random = rng(88);
  g.fillStyle = 'rgb(128,128,128)';
  g.fillRect(0, 0, size, size);
  g.setTransform(k, 0, 0, k, size / 2, size / 2 + 12 * k); // from here on in metres, the same x and z as the world

  // tyres: two ruts with raised edges and a tread pattern
  const drive = (points: readonly (readonly [number, number])[]): void => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const path = curve.getSpacedPoints(Math.round(curve.getLength() / 0.11));
    for (const side of [-0.78, 0.78])
      for (const [width, shade] of [[0.36, 'rgba(165,165,165,0.55)'], [0.25, 'rgba(62,62,62,0.75)']] as const) {
        g.beginPath();
        path.forEach((p, i) => {
          const t = curve.getTangent(i / (path.length - 1));
          const l = Math.hypot(t.x, t.z);
          g.lineTo(p.x - (t.z / l) * side, p.z + (t.x / l) * side);
        });
        g.lineWidth = width;
        g.strokeStyle = shade;
        g.stroke();
        if (width < 0.3) {
          g.setLineDash([0.05, 0.06]);
          g.lineWidth = 0.17;
          g.strokeStyle = 'rgba(135,135,135,0.55)';
          g.stroke();
          g.setLineDash([]);
        }
      }
  };
  drive([[22, 34], [19.5, 14], [18.3, 0], [17.5, -9.5]]);
  drive([[-34, -30], [-14, -26.5], [4, -27], [20, -31], [36, -40]]);
  await breathe();

  const step = (x: number, z: number, turn: number, kind: 'shoe' | 'camel'): void => {
    g.save();
    g.translate(x, z);
    g.rotate(turn);
    const [l, w] = kind === 'shoe' ? [0.145, 0.052] : [0.1, 0.085];
    const ring = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    ring.addColorStop(0, 'rgba(48,48,48,0.9)');
    ring.addColorStop(0.62, 'rgba(66,66,66,0.85)');
    ring.addColorStop(0.8, 'rgba(178,178,178,0.7)');
    ring.addColorStop(1, 'rgba(128,128,128,0)');
    g.fillStyle = ring;
    for (const [ox, s] of kind === 'shoe' ? [[0.05, 1], [-0.09, 0.78]] as const : [[0, 1]] as const) {
      g.save();
      g.translate(ox, 0);
      g.scale(l * 0.95 * s, w * 1.65 * s);
      g.beginPath();
      g.arc(0, 0, 1, 0, 7);
      g.fill();
      g.restore();
    }
    if (kind === 'camel') {
      // two toes with a ridge between them
      g.fillStyle = 'rgba(140,140,140,0.8)';
      g.fillRect(-0.01, -0.012, 0.12, 0.024);
    }
    g.restore();
  };
  const walk = (points: readonly (readonly [number, number])[], kind: 'shoe' | 'camel'): void => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const stride = kind === 'shoe' ? 0.68 : 0.72;
    const count = Math.floor(curve.getLength() / stride);
    const line = curve.getSpacedPoints(count);
    line.forEach((p, i) => {
      const t = curve.getTangent(i / count);
      const l = Math.hypot(t.x, t.z);
      const side = (i % 2 ? 1 : -1) * (kind === 'shoe' ? 0.1 : 0.17);
      step(p.x - (t.z / l) * side + (random() - 0.5) * 0.05, p.z + (t.x / l) * side + (random() - 0.5) * 0.05, Math.atan2(t.z, t.x) + side * 0.8, kind);
    });
  };
  // a string of camels passed on the north side, one behind the other
  for (let i = 0; i < 3; i++) walk([[-34, -22 - i * 0.7], [-16, -21 - i * 0.6], [2, -23 - i * 0.4], [18, -24.5 - i * 0.5], [34, -31 - i * 0.8]], 'camel');
  await breathe();
  walk([[-2, 14], [-2.6, 6], [-3.2, 0], [-3, -8], [-1.6, -12.5]], 'shoe');
  walk([[17, -9], [12, -12], [8.5, -13.6]], 'shoe');
  walk([[8.2, -13.4], [12.4, -11.2], [16.7, -8.2]], 'shoe');
  walk([[1.8, -14], [4, -14.4], [6.4, -14.2]], 'shoe');
  walk([[-2, -16], [-9, -21], [-18, -27], [-31, -34]], 'shoe');
  walk([[-30, -35], [-17, -29], [-8, -22.4], [-1.6, -17]], 'shoe');
  for (let i = 0; i < 46; i++) {
    // people going round the fire and to and fro in the tent's mouth
    const a = random() * 6.283;
    const r = 1.8 + random() * 2.4;
    const turn = a + 1.57 + (random() - 0.5) * 1.6;
    const x = CAMP.fire.x + Math.cos(a) * r;
    const z = CAMP.fire.z + Math.sin(a) * r;
    for (let s = 0; s < 4; s++) step(x + Math.cos(turn) * s * 0.55 - Math.sin(turn) * (s % 2 ? 0.1 : -0.1), z + Math.sin(turn) * s * 0.55 + Math.cos(turn) * (s % 2 ? 0.1 : -0.1), turn, 'shoe');
  }
  await breathe();
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.anisotropy = 8;
  return t;
}
