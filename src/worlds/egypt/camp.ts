import * as THREE from 'three/webgpu';
import { damp, noise1, rng } from '../../core/math';
import { STAND } from '../../globe/globe';
import { GLOW } from '../../materials/glow';
import {
  type N, Fn, abs, attribute, cameraPosition, clamp, dot, float, floor, fract, hash, instanceIndex, int, length, max, mix, normalMap, normalWorld, normalize, positionGeometry, positionLocal, positionWorld, pow,
  sin, smoothstep, step, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4,
} from '../../core/tsl';
import type { AssetScope, TextureSet } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { AWNINGS, CAMP, FIRES, MOON } from './plan';
import type { EgyptSpace } from './space';

type Ground = (x: number, z: number) => number;

/** Where the lanterns stand or hang: x, height above the sand, z, turn. The one on the table lights the hourglass. */
const LANTERNS = [
  { x: 4.75, y: 1.72, z: -14.6, hangs: true },
  { x: 10.35, y: 1.72, z: -14.6, hangs: true },
  { x: 7.62, y: CAMP.tableTop, z: -16.32, hangs: false },
  { x: 5.15, y: 0.02, z: -17.3, hangs: false },
  { x: 3.3, y: 0, z: -14.1, hangs: false },
] as const;
/** More lanterns, further off: x, height, z. Their light is part of the lamp picture. */
export const FAR_LANTERNS: readonly (readonly [number, number, number])[] = [
  [-9.6, 0, -10.3], [-7.6, 0, -23.2], [-3.9, 0, -23.6], [-18.6, 0.42, -28.6], [-20.4, 2.3, -26.2], [-15.6, 2.3, -28.1], [17.6, 0.42, -38.6], [14.4, 2.8, -37.8], [20.9, 2.8, -36.6], [36.2, 0.42, -21], [34.3, 2.1, -22.2],
  [-37.7, 0.42, -20.2], [-3.6, 0.42, -51.6], [-6.8, 2.5, -48.6], [0.2, 2.5, -48.3], [12.2, 0, -34.4], [-26.4, 0, -33.6], [6.6, 0, -34.9], [-16.2, 0, -15.6], [11.6, 0.42, -10.4], [-5.2, 0, -11.9], [0.1, 0, -4.4], [-1.6, 0, -6.9],
];
/** Which entry of the flame list belongs to which fire: the lanterns above take 1 to 5. */
const FIRE_FLAME = [0, 6, 7, 8, 9] as const;

const UP = new THREE.Vector3(0, 1, 0);

/**
 * The camp of a desert party on New Year's Eve: an awning of appliqued tent cloth from Cairo's Street of the
 * Tentmakers, rugs, cushions, brass lanterns, a fire in a ring of stones, tea, and an hourglass.
 */
export class Camp {
  readonly group = new THREE.Group();
  /** dress of the next globe: it turns the globe into the lower half of an hourglass */
  readonly hourglass = new THREE.Group();
  readonly lanterns: THREE.Vector3[] = [];
  /** extra heat from someone touching the fire, 0..1 */
  private readonly stir = uniform(0);
  private readonly power = LANTERNS.map(() => 1);
  private readonly wake = LANTERNS.map(() => 0);
  private swing = 0;

  /** middle of each fire on the sand */
  private readonly hearths: N;

  constructor(private readonly space: EgyptSpace, private readonly ground: Ground) {
    this.hearths = uniformArray(FIRES.map(([x, z]) => new THREE.Vector3(x, ground(x, z), z)));
  }

  async build(scope: AssetScope, breathe: () => Promise<void>): Promise<void> {
    const { group, ground } = this;
    const y = (x: number, z: number): number => ground(x, z);
    for (const l of LANTERNS) this.lanterns.push(new THREE.Vector3(l.x, (l.hangs || l.y > 0.1 ? y(CAMP.table.x, CAMP.table.z) : y(l.x, l.z)) + l.y + 0.1, l.z));
    const wood = await scope.textures('dark_wood');
    await breathe();
    group.add(this.canopy(scope), this.timber(wood));
    await breathe();
    group.add(this.rugs(scope));
    await breathe();
    const put = (x: number, h: number, z: number, turn = 0, size = 1): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(x, y(x, z) + h, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(size, size, size));
    const base = y(CAMP.table.x, CAMP.table.z);
    group.add(
      ...(await this.model(scope, 'Lantern_01', LANTERNS.map((_, i) => new THREE.Matrix4().compose(this.lanterns[i]!.clone().add(new THREE.Vector3(0, -0.1, 0)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.7), new THREE.Vector3(1.25, 1.25, 1.25))), { gloss: 1 })),
      ...(await this.model(scope, 'stone_fire_pit', FIRES.slice(0, 1).map(([x, z]) => put(x, 0.03, z, 0.6)), { sooty: true })),
    );
    await breathe();
    group.add(
      ...(await this.model(scope, 'throw_pillows_01', [put(9.2, 0.07, -18.0, -0.5), put(5.7, 0.07, -18.35, 0.25), put(9.75, 0.07, -15.8, -1.35), put(2.75, 0.05, -16.6, 0.9, 0.9),
        put(-11.6, 0.05, -10.6, 0.8), put(-7.4, 0.05, -14.0, 0.3), put(-5.4, 0.05, -14.2, -0.5), put(2.3, 0.05, -4.9, -1.2), put(-9.2, 0.05, -12.3, -0.4), put(12.9, 0.05, -9.6, -1.2), put(-20.6, 0.05, -30.4, 0.6), put(-17, 0.05, -30.9, -0.2), put(-15.7, 0.05, -29.4, -1.1), put(20.2, 0.05, -40.2, -1), put(15.6, 0.05, -41, 0.2),
        put(37.8, 0.05, -22.6, -0.8), put(-39.6, 0.05, -20.9, 1.2), put(-1.6, 0.05, -53.4, -0.7), put(-5.6, 0.05, -53.6, 0.3)], { cloth: true, small: true })),
      ...(await this.model(scope, 'brass_pot_01', [put(1.35, 0.02, -14.35, 0.4, 0.8), new THREE.Matrix4().makeScale(0.55, 0.55, 0.55).setPosition(6.62, base + CAMP.tableTop, -16.32)], { gloss: 1 })),
      ...(await this.model(scope, 'covered_car', [put(CAMP.car.x, 0, CAMP.car.z, 0.12, 1.08), put(67, 0, -34, 1.9, 1.08), put(-56, 0, -34, -0.5, 1.08)], { cloth: true })),
    );
    await breathe();
    group.add(this.logs(), this.fire(), this.smoke(), this.halos());
    this.dressGlobe(wood);
    await breathe();
  }

  /** Copies of a scanned object in the light of this place. */
  private async model(scope: AssetScope, id: string, places: THREE.Matrix4[], o: { gloss?: number; cloth?: boolean; sooty?: boolean; small?: boolean }): Promise<THREE.Mesh[]> {
    const scene = await scope.model(id);
    const out: THREE.Mesh[] = [];
    scene.traverse((part) => {
      const mesh = part as THREE.Mesh;
      if (!mesh.isMesh) return;
      const from = mesh.material as THREE.MeshStandardMaterial;
      const m = new THREE.MeshStandardNodeMaterial();
      const st = uv();
      let albedo: N = (from.map ? texture(from.map, st).rgb : vec3(0.8, 0.7, 0.5)).mul(o.cloth ? 0.95 : 1);
      if (o.sooty) albedo = mix(albedo.mul(vec3(1.1, 0.9, 0.72)), vec3(0.03), smoothstep(0.42, 0.2, length(positionGeometry.xz)).mul(0.8));
      const arm = from.roughnessMap ? texture(from.roughnessMap, st) : vec4(1, 0.8, 0, 1);
      if (from.normalMap) m.normalNode = normalMap(texture(from.normalMap, st));
      const pane = from.name.includes('glass');
      this.space.finish(m, { albedo, rough: arm.g, gloss: float(o.gloss ?? 0).mul(arm.g.oneMinus()), ao: this.space.under(positionWorld) });
      m.metalnessNode = arm.b.mul(0.75);
      if (pane) {
        m.transparent = true;
        m.depthWrite = false;
        m.opacityNode = float(0.18);
      }
      const copies = new THREE.InstancedMesh(mesh.geometry, m, places.length);
      places.forEach((at, i) => copies.setMatrixAt(i, at.clone().multiply(mesh.matrixWorld)));
      copies.computeBoundingSphere();
      copies.castShadow = !pane && !o.small;
      copies.receiveShadow = true;
      out.push(copies);
    });
    return out;
  }

  // ------------------------------------------------------------------ cloth

  private canopy(scope: AssetScope): THREE.Group {
    const { tent, half } = CAMP;
    const base = this.ground(tent.x, tent.z);
    const nx = 36;
    const nz = 26;
    // three sheets: the roof, a wall on the lee side, and a short scalloped border along the front
    const roof = new THREE.PlaneGeometry(half.x * 2 + 0.5, half.z * 2 + 0.5, nx, nz).rotateX(-Math.PI / 2);
    const sag = (u: number, v: number): number => 0.34 * (1 - u * u) * (1 - v * v) + 0.1 * (1 - u * u) * v * v + 0.08 * (1 - v * v) * u * u;
    const p = roof.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / (half.x + 0.25);
      const v = p.getZ(i) / (half.z + 0.25);
      p.setY(i, half.y + 0.42 * (1 - Math.abs(v)) - sag(u, v));
    }
    const wall = new THREE.PlaneGeometry(half.z * 2, half.y, 30, 8).rotateY(-Math.PI / 2).translate(half.x + 0.08, half.y / 2, 0);
    const w = wall.attributes.position!;
    for (let i = 0; i < w.count; i++) w.setX(i, w.getX(i) + Math.sin(w.getZ(i) * 4.2) * 0.07 * (1 - w.getY(i) / half.y) + Math.sin(w.getZ(i) * 9) * 0.025);
    const border = new THREE.PlaneGeometry(half.x * 2 + 0.5, 0.34, 40, 2).translate(0, half.y - 0.17, half.z + 0.25);
    const pieces = [[roof, 0], [wall, 1], [border, 2]] as const;
    const geo = new THREE.BufferGeometry();
    const pos: number[] = [];
    const st: number[] = [];
    const kind: number[] = [];
    const index: number[] = [];
    for (const [g, k] of pieces) {
      const first = pos.length / 3;
      pos.push(...g.attributes.position!.array);
      const t = g.attributes.uv!;
      for (let i = 0; i < t.count; i++) {
        const [a, b] = [t.getX(i), t.getY(i)];
        if (k === 0) st.push(a * 3, b * 2);
        else if (k === 1) st.push(a * 2, b);
        else st.push(a * 7, 0.02 + b * 0.18);
        kind.push(k);
      }
      for (const i of g.index!.array) index.push(first + i);
      g.dispose();
    }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(st), 2));
    geo.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(kind), 1));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const map = scope.own(khayamiya());
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const colour = texture(map, uv());
    const weave = noise(uv().mul(31)).b.mul(0.16).add(0.92);
    const albedo = colour.rgb.mul(weave).mul(0.8);
    // lantern light shines through the cotton a little
    const through = albedo.mul(this.space.warmAir(positionWorld.sub(normalWorld.mul(0.25)))).mul(1.3);
    this.space.finish(m, { albedo, rough: float(0.92), extra: through });
    m.positionNode = Fn(() => {
      const q = positionLocal.toVar();
      const t = this.space.time;
      const gust = this.space.storm.mul(0.06).add(this.space.dust.mul(0.16)).add(0.014);
      const free = smoothstep(0, 1.2, abs(q.x).sub(half.x).abs()).mul(0.7).add(0.3);
      const flap = sin(q.x.mul(2.1).add(t.mul(2.3))).mul(sin(q.z.mul(1.7).sub(t.mul(1.7)))).mul(gust).mul(free);
      return q.add(vec3(flap.mul(0.6), flap, flap.mul(0.8)));
    })();
    // the same cloth again for the other awnings of the camp, larger and turned
    const g = new THREE.Group();
    const first = new THREE.Mesh(geo, m);
    first.position.set(tent.x, base, tent.z);
    const more = new THREE.InstancedMesh(geo, m, AWNINGS.length - 1);
    AWNINGS.slice(1).forEach(([x, z, turn, size], i) => more.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, this.ground(x, z), z), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(size, size, size))));
    more.computeBoundingSphere();
    for (const mesh of [first, more]) mesh.castShadow = mesh.receiveShadow = true;
    g.add(first, more);
    return g;
  }

  /** Poles, guy ropes, pegs, the low table and what stands on it. */
  private timber(set: TextureSet): THREE.Group {
    const { tent, half } = CAMP;
    const g = new THREE.Group();
    const base = this.ground(tent.x, tent.z);
    const m = new THREE.MeshStandardNodeMaterial();
    const grain = texture(set.map, uv().mul(vec2(1, 3))).rgb;
    this.space.finish(m, { albedo: mix(grain, vec3(dot(grain, vec3(0.33))), 0.55).mul(vec3(0.95, 0.88, 0.72)), rough: texture(set.arm, uv().mul(vec2(1, 3))).g.mul(0.9), gloss: float(0.15), ao: this.space.under(positionWorld) });
    const place: THREE.Matrix4[] = [];
    const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number): void => {
      const d = b.clone().sub(a);
      place.push(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(r, d.length(), r)));
    };
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const x = tent.x + sx * half.x;
        const z = tent.z + sz * half.z;
        rod(new THREE.Vector3(x, base - 0.2, z), new THREE.Vector3(x, base + half.y + 0.12, z), 0.034);
        const px = x + sx * 1.7;
        const pz = z + sz * 1.3;
        rod(new THREE.Vector3(x, base + half.y, z), new THREE.Vector3(px, this.ground(px, pz) + 0.05, pz), 0.006);
        rod(new THREE.Vector3(px - sx * 0.03, this.ground(px, pz) - 0.1, pz), new THREE.Vector3(px + sx * 0.05, this.ground(px, pz) + 0.14, pz), 0.014);
      }
    for (const s of [-1, 1]) rod(new THREE.Vector3(tent.x + s * half.x, base, tent.z), new THREE.Vector3(tent.x + s * half.x, base + half.y + 0.42, tent.z), 0.034);
    rod(new THREE.Vector3(tent.x - half.x - 0.2, base + half.y + 0.4, tent.z), new THREE.Vector3(tent.x + half.x + 0.2, base + half.y + 0.4, tent.z), 0.026);
    for (const [tx, tz, turn, size] of AWNINGS.slice(1)) {
      const low = this.ground(tx, tz);
      const c = Math.cos(turn), s = Math.sin(turn);
      const at = (x: number, h: number, z: number): THREE.Vector3 => new THREE.Vector3(tx + (x * c + z * s) * size, low + h * size, tz + (z * c - x * s) * size);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          rod(at(sx * half.x, -0.3, sz * half.z), at(sx * half.x, half.y + 0.12, sz * half.z), 0.04);
          rod(at(sx * half.x, half.y, sz * half.z), at(sx * (half.x + 1.7), 0, sz * (half.z + 1.3)), 0.009);
        }
        rod(at(sx * half.x, 0, 0), at(sx * half.x, half.y + 0.42, 0), 0.04);
      }
      rod(at(-half.x - 0.2, half.y + 0.4, 0), at(half.x + 0.2, half.y + 0.4, 0), 0.03);
    }
    // two hooks for the hanging lanterns
    for (const l of LANTERNS) if (l.hangs) rod(new THREE.Vector3(l.x, base + l.y + 0.35, l.z), new THREE.Vector3(l.x, base + half.y + 0.02, l.z), 0.004);
    // the low table: a round top on six short legs
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.283 + 0.3;
      rod(new THREE.Vector3(CAMP.table.x + Math.cos(a) * 0.4, base, CAMP.table.z - 0.12 + Math.sin(a) * 0.4), new THREE.Vector3(CAMP.table.x + Math.cos(a) * 0.46, base + CAMP.tableTop - 0.03, CAMP.table.z - 0.12 + Math.sin(a) * 0.46), 0.024);
    }
    const rods = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10), m, place.length);
    place.forEach((at, i) => rods.setMatrixAt(i, at));
    rods.computeBoundingSphere();
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.66, 0.035, 64), m);
    top.position.set(CAMP.table.x, base + CAMP.tableTop - 0.0175, CAMP.table.z - 0.12);

    // tea glasses with dark sweet tea
    const glass = new THREE.MeshStandardNodeMaterial({ transparent: true });
    const h = positionGeometry.y;
    const tea = step(h, 0.018);
    this.space.finish(glass, { albedo: mix(vec3(0.5), vec3(0.16, 0.035, 0.008), tea), rough: float(0.12), gloss: float(1) });
    glass.opacityNode = mix(float(0.25), float(0.94), tea);
    const cups = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.022, 0.08, 20), glass, 4);
    [[6.86, -15.86], [7.42, -15.82], [6.72, -16.02], [7.3, -16.55]].forEach(([x, z], i) => cups.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x!, base + CAMP.tableTop + 0.04, z!)));
    for (const mesh of [rods, top]) mesh.castShadow = mesh.receiveShadow = true;
    g.add(rods, top, cups);
    return g;
  }

  private rugs(scope: AssetScope): THREE.Group {
    const g = new THREE.Group();
    const all = new Quilt();
    const map = scope.own(kilim());
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const wool = noise(uv().mul(vec2(43, 61))).b.mul(0.3).add(0.8);
    // sand trodden into the wool: thin, uneven, grainy, with no edge anywhere
    const dusty = noise(positionWorld.xz.div(2.7)).r.mul(0.7).add(noise(positionWorld.xz.div(0.31)).b.mul(0.5)).sub(0.25).clamp(0, 1);
    const albedo = mix(texture(map, uv()).rgb.mul(wool).mul(0.78), vec3(0.5, 0.36, 0.22), dusty.mul(0.34));
    this.space.finish(m, { albedo, rough: float(0.97), ao: this.space.under(positionWorld) });
    for (const [x, z, w, d, turn, lift] of [[7.4, -17.1, 5.4, 3.4, 0.03, 0.05], [5.7, -14.0, 2.6, 1.5, 0.22, 0.03], [2.6, -16.9, 2.3, 1.45, 0.75, 0.03], [-6.4, -13.2, 2.8, 1.8, -0.25, 0.03], [1.2, -5.4, 2.7, 1.7, 0.4, 0.03],
      [-10.4, -11.2, 3.2, 2.1, 0.5, 0.03], [-5.8, -22.2, 5, 3, 0.05, 0.04], [11.6, -10.2, 2.6, 1.7, -0.5, 0.03], [-18.6, -29, 7, 4.4, 0.4, 0.05], [-14.9, -19.9, 2.2, 1.4, 0.4, 0.03], [-11.2, -17.7, 2.2, 1.4, 1.4, 0.03], [17.6, -39, 8, 5.4, -0.35, 0.05],
      [15.8, -29, 2.3, 1.5, -0.5, 0.03], [12.3, -31.6, 2.3, 1.5, 1.2, 0.03], [36.5, -21, 6, 4, -0.8, 0.05], [-38, -20, 6, 3.8, 0.9, 0.05], [-22, -37.4, 2.4, 1.5, 0.5, 0.03], [-25.6, -34.4, 2.4, 1.5, 1, 0.03], [2.2, -39, 2.4, 1.5, 0.6, 0.03], [6, -39.1, 2.4, 1.5, -0.6, 0.03], [-3.5, -52, 7.4, 4.8, 0.1, 0.05]] as const) {
      const geo = new THREE.PlaneGeometry(w, d, Math.ceil(w * 4.6), Math.ceil(d * 5)).rotateX(-Math.PI / 2);
      const p = geo.attributes.position!;
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i);
        const lz = p.getZ(i);
        const wx = x + lx * Math.cos(turn) + lz * Math.sin(turn);
        const wz = z - lx * Math.sin(turn) + lz * Math.cos(turn);
        const edge = Math.max(Math.abs(lx) / (w / 2), Math.abs(lz) / (d / 2));
        p.setXYZ(i, wx, this.ground(wx, wz) + lift + 0.012 * Math.sin(lx * 5 + z) * Math.sin(lz * 4) - (edge > 0.97 ? lift + 0.02 : 0), wz);
      }
      geo.computeVertexNormals();
      all.add(geo);
    }
    const mesh = new THREE.Mesh(all.geometry(), m);
    mesh.receiveShadow = true;
    g.add(mesh);
    return g;
  }

  // ------------------------------------------------------------------ fire

  private logs(): THREE.Mesh {
    const m = new THREE.MeshStandardNodeMaterial();
    const p = positionWorld;
    const cracks = noise(vec2(p.x.add(p.z).mul(1.7), p.y.mul(3.3))).a;
    const breathing = noise(p.xz.mul(0.8).add(this.space.time.mul(0.03))).r;
    const heat = smoothstep(0.42, 0.75, varying(length(positionLocal.xz.sub(attribute('hearth', 'vec2'))))).oneMinus();
    const ember = smoothstep(0.42, 0.05, cracks).mul(smoothstep(0.35, 0.7, breathing)).mul(heat).mul(this.stir.mul(1.5).add(1));
    this.space.finish(m, { albedo: mix(vec3(0.03, 0.026, 0.024), vec3(0.2, 0.13, 0.08), heat.oneMinus()), rough: float(0.95), extra: vec3(1, 0.24, 0.03).mul(ember).mul(3.4) });
    const logs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.055, 0.85, 9, 3), m, 7 * FIRES.length);
    const hearth = new Float32Array(FIRES.length * 14);
    for (let k = 0; k < logs.count; k++) {
      const i = k % 7;
      const [fx, fz] = FIRES[Math.floor(k / 7)]!;
      hearth.set([fx, fz], k * 2);
      const base = this.ground(fx, fz);
      const a = i * 0.93 + 0.2;
      const lean = i < 5 ? 0.95 : 1.45;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), lean);
      logs.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(fx + Math.cos(a) * 0.23, base + (i < 5 ? 0.24 : 0.09), fz + Math.sin(a) * 0.23), q, new THREE.Vector3(1, 0.9 + 0.2 * Math.sin(i * 7), 1)));
    }
    logs.geometry.setAttribute('hearth', new THREE.InstancedBufferAttribute(hearth, 2));
    logs.computeBoundingSphere();
    logs.castShadow = true;
    return logs;
  }

  /** Tongues of flame and sparks: soft sprites that are born, rise, thin out and die, each on its own clock. */
  private fire(): THREE.Sprite {
    const tongues = 34;
    const sparks = 70;
    const every = tongues + sparks;
    const which = floor(float(instanceIndex).div(every));
    const spark = step(tongues - 0.5, float(instanceIndex).sub(which.mul(every)));
    const r = (k: number): N => hash(instanceIndex.add(k));
    const t = this.space.time;
    const life = fract(t.mul(mix(r(1).mul(0.7).add(0.9), r(1).mul(0.25).add(0.22), spark)).add(r(2)));
    const base = this.hearths.element(int(which)).add(vec3(0, 0.12, 0));
    const a = r(3).mul(6.283);
    const reach = r(4).sqrt().mul(0.27);
    const lean = vec2(0.62, 0.785).mul(this.space.storm.mul(0.9).add(0.12)).mul(life.mul(life));
    const curl = vec2(sin(t.mul(3.1).add(r(5).mul(40))), sin(t.mul(2.7).add(r(6).mul(40)))).mul(0.05).mul(life);
    const inward = life.mul(0.75).oneMinus();
    const tongue = vec3(a.cos().mul(reach).mul(inward).add(lean.x).add(curl.x), life.mul(r(7).mul(0.38).add(0.5)).mul(reach.mul(-1.6).add(1.15)), a.sin().mul(reach).mul(inward).add(lean.y).add(curl.y));
    const drift = vec3(sin(life.mul(9).add(r(8).mul(30))).mul(0.24).add(life.mul(life).mul(1.6)).add(curl.x), life.mul(r(9).mul(1.9).add(1.2)), sin(life.mul(7).add(r(10).mul(30))).mul(0.24).add(life.mul(life).mul(1.9)));
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    m.fog = false;
    m.positionNode = base.add(mix(tongue, drift, spark));
    const wide = mix(sin(life.mul(0.85).add(0.15).mul(3.1416)).mul(r(11).mul(0.12).add(0.15)), float(0.007), spark);
    m.scaleNode = vec2(wide, wide.mul(mix(float(2.1), float(1), spark)));
    m.colorNode = Fn(() => {
      const q = uv().sub(0.5).mul(2);
      const lick = noise(vec2(q.x.mul(0.16).add(r(12)), q.y.mul(0.13).sub(t.mul(0.62)).add(r(13)))).g.sub(0.5);
      const body = smoothstep(1, 0.05, length(vec2(q.x.add(lick.mul(q.y.add(1)).mul(0.9)), q.y.add(0.15)).mul(vec2(1.15, 0.95))));
      const hot = body.mul(life.oneMinus());
      const colour = mix(vec3(1, 0.17, 0.02), vec3(1, 0.62, 0.2), smoothstep(0.12, 0.72, hot));
      const dies = smoothstep(1, 0.72, life).mul(step(r(14), this.stir.mul(0.72).add(0.28)));
      return vec4(mix(colour.mul(1.5), vec3(1, 0.42, 0.1).mul(3.4), spark), mix(body.mul(body).mul(smoothstep(0, 0.12, life)).mul(smoothstep(1, 0.5, life)).mul(0.62), smoothstep(1, 0.2, length(q)).mul(dies), spark));
    })();
    const s = new THREE.Sprite(m);
    s.count = every * FIRES.length;
    s.frustumCulled = false;
    s.renderOrder = 7;
    return s;
  }

  private smoke(): THREE.Sprite {
    const r = (k: number): N => hash(instanceIndex.add(k + 200));
    const t = this.space.time;
    const life = fract(t.mul(0.075).add(float(instanceIndex).div(14)));
    const at = this.hearths.element(int(floor(float(instanceIndex).div(14)))).add(vec3(0, 0.7, 0)).add(vec3(life.mul(life).mul(4.6).add(sin(life.mul(5).add(r(1).mul(6))).mul(0.3)), life.mul(6.4), life.mul(life).mul(5.6)));
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    m.positionNode = at;
    m.scaleNode = vec2(life.mul(2.5).add(0.4));
    const q = uv().sub(0.5).mul(2);
    const puff = noise(uv().mul(0.33).add(r(4)).add(vec2(0, t.mul(-0.015)))).r;
    m.colorNode = vec4(vec3(0.05, 0.054, 0.066).add(this.space.warmAir(varying(at)).mul(0.8)), smoothstep(1, 0.1, length(q)).mul(smoothstep(0.32, 0.75, puff)).mul(smoothstep(0, 0.15, life)).mul(smoothstep(1, 0.4, life)).mul(0.2));
    const s = new THREE.Sprite(m);
    s.count = 14 * FIRES.length;
    s.frustumCulled = false;
    s.renderOrder = 6;
    return s;
  }

  /** The flame inside each lantern and its small halo in the dusty air. */
  private halos(): THREE.Sprite {
    const m = new THREE.SpriteNodeMaterial({ ...GLOW });
    m.fog = false;
    const far = FAR_LANTERNS.map(([x, h, z]) => new THREE.Vector4(x, this.ground(x, z) + h + 0.12, z, 0.62));
    const own = uniformArray(far);
    const f = instanceIndex.lessThan(LANTERNS.length).select(this.space.flames.element(int(instanceIndex.add(1).min(LANTERNS.length))), own.element(int(instanceIndex.max(LANTERNS.length).sub(LANTERNS.length)))).toVar();
    m.positionNode = f.xyz;
    m.scaleNode = vec2(0.62);
    const q = uv().sub(0.5).mul(2);
    const flame = smoothstep(0.075, 0.0, length(vec2(q.x.mul(2.1), q.y.add(0.02)))).mul(5.5);
    const halo = pow(clamp(length(q).oneMinus(), 0, 1), 4).mul(0.2);
    m.colorNode = vec4(this.space.flameColor.mul(vec3(1, 1.15, 1.3)).mul(f.w).mul(flame.add(halo)).mul(2.2), 1);
    const s = new THREE.Sprite(m);
    s.count = LANTERNS.length + FAR_LANTERNS.length;
    s.frustumCulled = false;
    s.renderOrder = 7;
    return s;
  }

  // ------------------------------------------------------------------ the hourglass

  /**
   * The next globe is the lower bulb of an hourglass. Everything here stands around it and leaves the
   * front free: two wooden plates, three posts, a neck, and an upper bulb whose sand runs down.
   * Measured in globe radii from the middle of the globe.
   */
  private dressGlobe(set: TextureSet): void {
    const r = CAMP.glass;
    const g = this.hourglass;
    const wood = new THREE.MeshStandardNodeMaterial();
    const st = uv().mul(vec2(2, 1));
    this.space.finish(wood, { albedo: texture(set.map, st).rgb.mul(vec3(1.0, 0.95, 0.75)), rough: texture(set.arm, st).g.mul(0.65), gloss: float(0.5), ao: this.space.under(positionWorld) });
    const lathe = (points: readonly (readonly [number, number])[], seg = 72): THREE.LatheGeometry => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x * r, y * r)), seg);
    const top = 3.42;
    const plate = lathe([[0, top - 0.12], [1.42, top - 0.12], [1.5, top - 0.06], [1.46, top + 0.02], [1.3, top + 0.06], [1.22, top + 0.13], [0, top + 0.15]].map(([a, b]) => [a!, b!] as const));
    const foot = lathe([[1.12, -STAND], [1.5, -STAND], [1.53, -1.27], [1.47, -1.2], [1.12, -1.17]]);
    const post = lathe([[0.05, -1.24], [0.11, -1.1], [0.055, -0.95], [0.062, -0.2], [0.1, 0.35], [0.062, 0.75], [0.055, 1.05], [0.12, 1.2], [0.055, 1.35], [0.062, 2.0], [0.095, 2.5], [0.055, 3.1], [0.11, 3.22], [0.05, top - 0.1]], 20);
    const posts = new THREE.InstancedMesh(post, wood, 4);
    [0.98, 2.35, -2.35, -0.98].forEach((a, i) => posts.setMatrixAt(i, new THREE.Matrix4().makeTranslation(Math.sin(a) * 1.36 * r, 0, Math.cos(a) * 1.36 * r)));
    const woods = [new THREE.Mesh(plate, wood), new THREE.Mesh(foot, wood), posts];
    for (const m of woods) m.castShadow = m.receiveShadow = true;

    // blown glass: almost nothing in the middle, bright where you look along its side
    const glass = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const v = normalize(cameraPosition.sub(positionWorld));
    const n = normalWorld;
    const rim = pow(abs(dot(n, v)).oneMinus(), 2.6);
    const lamp = max(dot(normalize(v.add(normalize(vec3(0.5, 0.1, -0.3)))), n.mul(dot(n, v).sign())), 0);
    const moon = max(dot(normalize(v.add(vec3(MOON.x, MOON.y, MOON.z))), n.mul(dot(n, v).sign())), 0);
    glass.colorNode = vec4(vec3(0.1, 0.105, 0.11).add(this.space.warmAir(positionWorld).mul(0.35)).mul(rim).add(vec3(1, 0.55, 0.22).mul(pow(lamp, 160)).mul(0.7)).add(vec3(0.6, 0.75, 1).mul(pow(moon, 420)).mul(1.4)), rim.mul(0.5).add(pow(lamp, 160)).add(0.035).clamp(0, 1));
    const bulb: [number, number][] = [[0.17, 0.985], [0.1, 1.06], [0.075, 1.14], [0.1, 1.22]];
    for (let i = 1; i <= 26; i++) {
      const a = -Math.PI / 2 + 0.16 + (i / 26) * (Math.PI - 0.55);
      bulb.push([Math.cos(a) * 1.0, 2.22 + Math.sin(a) * 1.0]);
    }
    bulb.push([0.36, top - 0.13]);
    const shell = new THREE.Mesh(lathe(bulb, 64), glass);
    shell.renderOrder = 5;

    // the sand that is left in the upper bulb, sunk in the middle, and the thread that runs out of it
    const level = 2.05;
    const heap: [number, number][] = [[0, 1.2], [0.055, 1.22]];
    for (let y = 1.3; y <= level; y += 0.08) heap.push([Math.sqrt(Math.max(0, 0.95 ** 2 - (y - 2.22) ** 2)), y]);
    heap.push([0.9, level + 0.02], [0.45, level - 0.1], [0, level - 0.28]);
    const sand = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    this.space.finish(sand, { albedo: vec3(0.72, 0.47, 0.25).mul(noise(positionGeometry.xy.mul(37)).b.mul(0.35).add(0.75)), rough: float(0.95) });
    const thread = new THREE.CylinderGeometry(0.018 * r, 0.026 * r, 0.24 * r, 8).translate(0, 1.1 * r, 0);
    const full = new THREE.Mesh(lathe(heap, 48), sand);
    g.add(...woods, full, new THREE.Mesh(thread, sand), shell);
    g.position.copy(this.globeRest());
  }
  private globeRest(): THREE.Vector3 {
    return this.stand().add(new THREE.Vector3(0, STAND * CAMP.glass, 0));
  }
  /** Point on the table under the hourglass. */
  stand(): THREE.Vector3 {
    return new THREE.Vector3(CAMP.table.x, this.ground(CAMP.table.x, CAMP.table.z) + CAMP.tableTop, CAMP.table.z);
  }

  // ------------------------------------------------------------------ life

  /** A lantern somebody touched flares up and swings. */
  touchLantern(i: number): void {
    this.wake[i] = 1;
  }
  stirFire(): void {
    this.stir.value = 1;
  }

  update(dt: number, time: number, calm: boolean, wind: number): void {
    const s = this.stir.value as number;
    this.stir.value = damp(s, 0, 0.45, dt);
    this.swing += dt;
    const flicker = (k: number, rate: number, depth: number): number => (calm ? 1 + noise1(time * 0.4, k) * 0.04 : 1 + noise1(time * rate, k) * depth + noise1(time * rate * 2.7, k + 9) * depth * 0.45);
    const flames = (this.space.flames as unknown as { array: THREE.Vector4[] }).array;
    const { fire } = CAMP;
    flames[0]!.set(fire.x + noise1(time * 3, 4) * 0.05, this.ground(fire.x, fire.z) + 0.55, fire.z + noise1(time * 3.3, 5) * 0.05, 11 * flicker(1, 5.5, 0.17 + wind * 0.1) * (1 + s * (calm ? 0.25 : 0.9)));
    for (let i = 1; i < FIRES.length; i++) {
      const [x, z] = FIRES[i]!;
      flames[FIRE_FLAME[i]!]!.set(x + noise1(time * 3, 4 + i * 5) * 0.05, this.ground(x, z) + 0.6, z + noise1(time * 3.3, 5 + i * 5) * 0.05, 13 * flicker(40 + i, 5.5, 0.17 + wind * 0.1));
    }
    LANTERNS.forEach((_, i) => {
      this.wake[i] = damp(this.wake[i]!, 0, 0.5, dt);
      this.power[i] = (i === 2 ? 0.62 : 0.8) * flicker(20 + i, 2.6, 0.06 + wind * 0.08) * (1 + this.wake[i]! * 1.5);
      const at = this.lanterns[i]!;
      const w = this.wake[i]! * 0.05;
      flames[i + 1]!.set(at.x + Math.sin(this.swing * 4.4) * w, at.y + 0.02, at.z + Math.cos(this.swing * 3.7) * w, this.power[i]!);
    });
  }
}

/** Several cloths sewn into one mesh, so all rugs are one draw call. */
class Quilt {
  private readonly parts: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry): void {
    this.parts.push(g);
  }
  geometry(): THREE.BufferGeometry {
    const out = new THREE.BufferGeometry();
    const index: number[] = [];
    let first = 0;
    for (const g of this.parts) {
      for (const i of g.index!.array) index.push(first + i);
      first += g.attributes.position!.count;
    }
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
      const all = new Float32Array(first * size);
      let at = 0;
      for (const g of this.parts) {
        all.set(g.attributes[name]!.array, at);
        at += g.attributes[name]!.array.length;
      }
      out.setAttribute(name, new THREE.BufferAttribute(all, size));
    }
    out.setIndex(index);
    for (const g of this.parts) g.dispose();
    return out;
  }
}

/**
 * Tentmakers' applique (khayamiya): cotton shapes sewn on cotton, in the usual reds, blues, ochres and
 * whites. The pattern is an own design of eight-pointed stars and tendrils.
 */
function khayamiya(): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const red = '#8f1f1c', blue = '#1c3566', ochre = '#c98a2e', cream = '#e6d8b8', green = '#2c5a44', dark = '#3a1512';
  g.fillStyle = red;
  g.fillRect(0, 0, size, size);
  const star = (x: number, y: number, r: number, colour: string, points = 8, inner = 0.72, turn = 0): void => {
    g.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = (i / points) * Math.PI + turn;
      const k = i % 2 ? r * inner : r;
      g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
    }
    g.closePath();
    g.fillStyle = colour;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0,0,0,0.28)';
    g.stroke();
  };
  const petal = (x: number, y: number, a: number, l: number, w: number, colour: string): void => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(l * 0.3, -w, l * 0.75, -w * 0.8, l, 0);
    g.bezierCurveTo(l * 0.75, w * 0.8, l * 0.3, w, 0, 0);
    g.fillStyle = colour;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.stroke();
    g.restore();
  };
  const m = size / 2;
  for (const [x, y] of [[m, m], [0, 0], [size, 0], [0, size], [size, size]] as const) {
    star(x, y, 372, cream);
    star(x, y, 344, blue);
    for (let i = 0; i < 16; i++) petal(x + Math.cos((i / 16) * 6.283) * 150, y + Math.sin((i / 16) * 6.283) * 150, (i / 16) * 6.283, 130, i % 2 ? 22 : 34, i % 2 ? ochre : cream);
    star(x, y, 172, cream, 8, 0.76, 0.2);
    star(x, y, 152, red, 8, 0.76, 0.2);
    for (let i = 0; i < 8; i++) petal(x, y, (i / 8) * 6.283 + 0.2, 118, 26, i % 2 ? cream : ochre);
    star(x, y, 34, dark, 12, 0.85);
  }
  for (const [x, y] of [[m, 0], [0, m], [size, m], [m, size]] as const) {
    star(x, y, 128, cream, 4, 0.62, 0.785);
    star(x, y, 106, green, 4, 0.62, 0.785);
    for (let i = 0; i < 4; i++) petal(x, y, (i / 4) * 6.283, 84, 20, cream);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** A flat-woven wool rug: stepped diamonds in madder red, indigo, brown and undyed wool. */
function kilim(): THREE.CanvasTexture {
  const w = 1024;
  const h = 640;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const random = rng(12);
  const colours = ['#7c1f18', '#22304f', '#5a3a22', '#b98a4a', '#d8c7a2', '#8d3b20'];
  const fill = (k: number): void => void (g.fillStyle = colours[k % colours.length]!);
  fill(0);
  g.fillRect(0, 0, w, h);
  const stitch = 8;
  const diamond = (x: number, y: number, r: number, k: number): void => {
    fill(k);
    for (let i = -r; i <= r; i++) g.fillRect(Math.round(x + i * stitch), Math.round(y - (r - Math.abs(i)) * stitch * 0.8), stitch, Math.max(1, (r - Math.abs(i)) * 2 * stitch * 0.8));
  };
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 6; i++) {
      const x = 130 + i * 153;
      const y = 150 + row * 170;
      diamond(x, y, 10, 4);
      diamond(x, y, 9, 1 + ((i + row) % 2) * 4);
      diamond(x, y, 6, 3);
      diamond(x, y, 4, 0);
      diamond(x, y, 2, 4);
    }
  for (const [y, k] of [[0, 2], [22, 4], [30, 1], [58, 4]] as const) for (const yy of [y, h - y - 22]) {
    fill(k);
    g.fillRect(0, yy, w, k === 4 ? 8 : 22);
  }
  for (const [x, k] of [[0, 2], [22, 4], [30, 1], [58, 4]] as const) for (const xx of [x, w - x - 22]) {
    fill(k);
    g.fillRect(xx, 0, k === 4 ? 8 : 22, h);
  }
  // no two rows of hand-dyed wool are quite the same colour
  for (let y = 0; y < h; y += 3) {
    g.fillStyle = random() < 0.5 ? `rgba(0,0,0,${random() * 0.14})` : `rgba(255,235,200,${random() * 0.07})`;
    g.fillRect(0, y, w, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
