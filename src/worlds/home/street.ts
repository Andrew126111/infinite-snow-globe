import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { type N, Fn, abs, attribute, cameraPosition, cross, dot, float, floor, hash, length, max, mix, normalWorld, normalize, positionWorld, sin, smoothstep, step, uv, varying, vec2, vec3, vec4 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import { maple, spruce } from '../kingston/furniture';
import { Maker, type Paint } from './maker';
import { CARS, FIR, groundAt, type House, HOUSES, LAMPS, SNOWMAN, TREES } from './plan';
import { halos } from './sky';
import type { HomeSpace } from './space';

const SNOW: Paint = { c: 0xcdd6e2, rough: 0.9, snow: 1 };
type V3 = readonly [number, number, number];

/** Small lamps gathered from all over the street, drawn in one go. */
export class Lights {
  readonly spots: number[] = [];
  readonly hues: number[] = [];
  add(p: THREE.Vector3 | V3, size: number, hue: V3, power: number): void {
    this.spots.push(...(p instanceof THREE.Vector3 ? p.toArray() : p), size);
    this.hues.push(...hue, power);
  }
  build(power: N): THREE.Mesh {
    return halos(new Float32Array(this.spots), new Float32Array(this.hues), power);
  }
}
const WARM: V3 = [1, 0.55, 0.22];
const FAIRY: readonly V3[] = [[1, 0.6, 0.25], [1, 0.32, 0.12], [1, 0.72, 0.4], [0.45, 0.75, 0.4]];

/** Panes of glass with a lit room behind them. */
export class Panes {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly st: number[] = [];
  private readonly own: number[] = [];
  add(at: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number, seed: number, lit: number): void {
    const v = new THREE.Vector3(), n = new THREE.Vector3(0, 0, 1).transformDirection(at);
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
      v.set(x + (a - 0.5) * w, y + (b - 0.5) * h, z).applyMatrix4(at);
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(n.x, n.y, n.z);
      this.st.push(a, b);
      this.own.push(seed, lit);
    }
  }
  build(space: HomeSpace): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.st), 2));
    g.setAttribute('own', new THREE.BufferAttribute(new Float32Array(this.own), 2));
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const own = varying(attribute('own', 'vec2'));
    m.colorNode = Fn(() => {
      const n = normalize(normalWorld).toVar();
      const right = normalize(cross(vec3(0, 1, 0), n));
      const v = normalize(positionWorld.sub(cameraPosition)).toVar();
      const seed = floor(own.x.add(0.5));
      const room = space.windowRoom(uv(), seed, vec3(dot(v, right), v.y, dot(v, n))).toVar();
      // curtains, drawn further in some rooms than in others; now and then a blue television
      const side = abs(uv().x.sub(0.5)).mul(2);
      const drawn = hash(seed.add(41)).mul(0.62).oneMinus();
      const fold = sin(uv().x.mul(64).add(noise(uv().mul(vec2(0.3, 0.1))).r.mul(9))).mul(0.22).add(0.8);
      const cloth = mix(vec3(0.62, 0.3, 0.13), vec3(0.75, 0.5, 0.28), hash(seed.add(77))).mul(fold).mul(0.6);
      // somebody stands behind some of the windows, and lifts a glass to the street (not in our house: there you see the real rooms)
      const who = hash(seed.add(131)), at = vec2(dot(v, right), v.y).div(max(abs(dot(v, n)), 0.2)).mul(0.22).add(uv().sub(0.5));
      const tall = hash(seed.add(133)).mul(0.14), hx = at.x.sub(who.sub(0.8).mul(1.6)).add(sin(space.time.mul(0.7).add(seed)).mul(0.012));
      const blob = (x: number, y: number, w: number, h: number, sway: N = float(0)): N => smoothstep(1.08, 0.94, length(vec2(hx.sub(x).sub(sway).div(w), at.y.sub(tall).sub(y).div(h))));
      const arm = sin(space.time.mul(2.1).add(seed)).mul(0.02);
      const body = max(max(blob(0, 0.13, 0.085, 0.095), blob(0, -0.33, 0.21, 0.36)), max(blob(0.22, -0.02, 0.045, 0.15, arm), blob(0.23, 0.17, 0.035, 0.045, arm)));
      const jumper = mix(vec3(0.2, 0.07, 0.045), vec3(0.06, 0.09, 0.1), hash(seed.add(137))).mul(smoothstep(-0.4, 0.2, at.y).mul(0.8).add(0.5));
      room.assign(mix(room, mix(jumper, vec3(0.34, 0.19, 0.11), smoothstep(0.03, 0.05, at.y.sub(tall))), body.mul(step(0.6, who)).mul(step(seed, 8999))));
      const seen = mix(room, cloth, smoothstep(drawn.sub(0.02), drawn.add(0.02), side)).toVar();
      const blue = vec3(0.16, 0.24, 0.42).mul(noise(vec2(space.time.mul(0.04).add(seed), 0.3)).g.mul(1.4).add(0.1));
      seen.assign(mix(seen, seen.mul(0.35).add(blue), step(0.86, hash(seed.add(15)))));
      const dark = vec3(0.016, 0.021, 0.034);
      const frost = smoothstep(0.75, 1.5, side.pow(5).add(abs(uv().y.sub(0.5)).mul(2).pow(5)).add(noise(uv().mul(0.9)).g.mul(0.5)));
      return vec4(mix(dark, seen.mul(1.25), own.y).add(vec3(0.05, 0.055, 0.075).mul(frost)), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'panes';
    return mesh;
  }
}

/** A slope of thick settled snow with a rounded, uneven lip. a..b along the eaves, c..d along the ridge. */
export function roofSnow(k: Maker, a: V3, b: V3, c: V3, d: V3, thick: number, seed: number, nu = 18, nv = 6): void {
  const [A, B, C, D] = [a, b, c, d].map((p) => new THREE.Vector3(...p)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const n = B.clone().sub(A).cross(C.clone().sub(A)).normalize();
  if (n.y < 0) n.negate();
  k.sheet(SNOW, nu, nv, (u, v) => {
    const e = Math.min(u, 1 - u) * nu, f = v * nv;
    const lip = Math.min(1, Math.sqrt(Math.min(1, e * 0.8 + 0.02)) * Math.sqrt(Math.min(1, f * 0.8 + 0.02)));
    const h = thick * lip * (0.86 + 0.16 * Math.sin(u * 9 + seed) + 0.1 * Math.sin(u * 23 + v * 5 + seed * 3));
    const p = A.clone().lerp(B, u).lerp(C.clone().lerp(D, u), v).addScaledVector(n, h);
    if (v === 0) p.y -= 0.03 + 0.03 * Math.sin(u * Math.min(31, nu * 1.1) + seed);
    return [p.x, p.y, p.z];
  });
}

/** One sash window with frame, bars, sill and the snow on it. Local z points out of the wall. */
export function windowAt(k: Maker, panes: Panes | null, trim: Paint, x: number, y: number, z: number, w: number, h: number, seed: number, lit: number, fine: boolean): void {
  if (panes) panes.add(k.at, x, y, z + 0.012, w, h, seed, lit);
  const t = 0.085;
  k.box(trim, w + t * 2, t, 0.07, x, y + h / 2 + t / 2, z + 0.03).box(trim, t, h, 0.07, x - w / 2 - t / 2, y, z + 0.03).box(trim, t, h, 0.07, x + w / 2 + t / 2, y, z + 0.03);
  k.box(trim, w + 0.28, 0.05, 0.15, x, y - h / 2 - 0.025, z + 0.06);
  if (panes) k.box(trim, w, 0.045, 0.045, x, y, z + 0.03);
  if (!fine) return;
  k.box(trim, 0.028, h, 0.03, x, y, z + 0.028);
  k.ball(SNOW, 0.5, x, y - h / 2, z + 0.08, [w * 1.05, 0.13, 0.13], 10);
}

function neighbour(k: Maker, panes: Panes, lights: Lights, h: House): void {
  const r = rng(h.seed * 31 + 5);
  const fine = h.near === 2;
  const wall: Paint = { c: h.wall, rough: 0.85, kind: h.skin === 'boards' ? 'boards' : h.skin === 'brick' ? 'brick' : 'plain' };
  const trim: Paint = { c: h.trim, rough: 0.6, snow: 0.35 };
  const roof: Paint = { c: 0x2c2a2c, rough: 0.9 };
  const [w, d, e, top] = [h.wide, h.deep, h.eaves, h.ridge];
  const over = 0.42;
  k.group(h.x, 0.1, h.z, (h.face * Math.PI) / 2, () => k.group(0, 0, 0, [h.tilt * h.face, 0, h.tilt * 0.7], () => {
    k.span(wall, [-w / 2, -0.6, -d], [w / 2, e, 0]);
    k.span({ c: 0x55524e, rough: 0.95, kind: 'brick' }, [-w / 2 - 0.04, -0.6, -d - 0.04], [w / 2 + 0.04, 0.42, 0.04]);
    for (const x of [-w / 2, w / 2]) if (h.skin === 'boards') k.box(trim, 0.13, e - 0.4, 0.13, x, e / 2 + 0.2, 0);
    // two slopes; the ridge runs away from the street (gable) or along it
    const long = h.gable ? d : w, wide = h.gable ? w : d;
    const P = (across: number, y: number, along: number): V3 => (h.gable ? [across, y, -d / 2 + along] : [along, y, -d / 2 + across]);
    const rise = (top - e) / (wide / 2);
    for (const s of [-1, 1]) {
      const eave = s * (wide / 2 + over), ey = e - over * rise;
      const [a, b] = [P(eave, ey, -long / 2 - over), P(eave, ey, long / 2 + over)], [c, q] = [P(0, top, -long / 2 - over), P(0, top, long / 2 + over)];
      k.sheet(roof, 1, 1, (u, v) => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * u + (c[i]! + (q[i]! - c[i]!) * u - (a[i]! + (b[i]! - a[i]!) * u)) * v) as unknown as V3);
      k.bar(trim, a, b, 0.07, 0.07, 5);
      roofSnow(k, a, b, c, q, fine ? 0.3 : 0.26, h.seed + s, fine ? 26 : 10, fine ? 7 : 4);
      if (fine) for (let i = 0; i < 26; i++) {
        const u = r(), l = 0.12 + r() ** 3 * 0.55;
        const at = P(eave, ey - 0.05 - l / 2, -long / 2 - over + u * (long + over * 2));
        k.add(new THREE.ConeGeometry(0.02 + l * 0.02, l, 4), { c: 0xa9bccd, rough: 0.15 }, ...at, [Math.PI, 0, 0]);
      }
      // the triangle under the roof
      k.sheet(wall, 1, 5, (u, v) => P((u - 0.5) * wide * (1 - v), e + v * (top - e), (s * long) / 2));
      k.bar(trim, P(-wide / 2 - over, ey, s * (long / 2 + over)), P(0, top, s * (long / 2 + over)), 0.075, 0.075, 4).bar(trim, P(wide / 2 + over, ey, s * (long / 2 + over)), P(0, top, s * (long / 2 + over)), 0.075, 0.075, 4);
    }
    // windows and door on the street side, some at the sides
    const door = h.seed % 2 ? -0.28 : 0.28;
    const storeys = e > 4.6 ? 2 : 1;
    let n = h.seed * 100;
    for (let s = 0; s < storeys; s++) for (const a of [-0.3, 0, 0.3]) {
      if (s === 0 && Math.sign(a || 9) === Math.sign(door)) continue;
      if (a === 0 && s === 0) continue;
      const big = s === 0;
      windowAt(k, panes, trim, a * w, s * 2.75 + 1.95, 0, big ? 1.5 : 0.95, big ? 1.45 : 1.25, n++, big || r() < 0.55 ? 1 : 0, fine);
    }
    if (h.gable || storeys === 1) if (h.gable) windowAt(k, panes, trim, 0, e + (top - e) * 0.34, 0, 0.8, 0.95, n++, r() < 0.6 ? 1 : 0, fine);
    for (const s of [-1, 1]) k.group((s * w) / 2, 0, 0, (s * Math.PI) / 2, () => {
      for (const z of [-0.25, -0.68]) for (let f = 0; f < storeys; f++) windowAt(k, panes, trim, -s * z * d, f * 2.75 + 1.95, 0, 0.9, 1.25, n++, r() < 0.5 ? 1 : 0, false);
    });
    k.group(0, 0, -d, Math.PI, () => {
      for (const a of [-0.28, 0.24]) for (let f = 0; f < storeys; f++) windowAt(k, panes, trim, a * w, f * 2.75 + 1.95, 0, 1.0, 1.25, n++, r() < 0.55 ? 1 : 0, false);
    });
    // door with a wreath, steps, a roof on posts and its lamp
    const x = door * w;
    const paint = [0x5c1e1a, 0x1f3a33, 0x26364c, 0x6b4a22][h.seed % 4]!;
    k.box({ c: paint, rough: 0.45 }, 0.95, 2.05, 0.07, x, 1.45, 0.03).box(trim, 1.2, 0.11, 0.1, x, 2.54, 0.04).box(trim, 0.11, 2.1, 0.1, x - 0.54, 1.45, 0.04).box(trim, 0.11, 2.1, 0.1, x + 0.54, 1.45, 0.04);
    panes.add(k.at, x, 2.05, 0.075, 0.5, 0.42, n++, 1);
    for (let i = 0; i < 3; i++) k.span({ c: 0x6a6762, rough: 0.95, snow: 0.8 }, [x - 0.8, -0.4, 0], [x + 0.8, 0.42 - i * 0.16, 0.7 + i * 0.3], 0.02);
    if (!fine) return;
    k.add(new THREE.TorusGeometry(0.2, 0.055, 6, 14), { c: 0x1c3320, rough: 0.9, snow: 0.4 }, x, 1.65, 0.1);
    k.ball({ c: 0x8c1c18, rough: 0.6 }, 0.05, x, 1.45, 0.14);
    for (const s of [-0.85, 0.85]) k.box(trim, 0.11, 2.35, 0.11, x + s, 1.55, 0.95);
    k.box(trim, 2.1, 0.12, 1.25, x, 2.78, 0.55);
    roofSnow(k, [x - 1.1, 2.82, 1.2], [x + 1.1, 2.82, 1.2], [x - 1.1, 3.05, 0], [x + 1.1, 3.05, 0], 0.24, h.seed * 2, 12, 5);
    k.box({ c: 0x1b1a1a, rough: 0.5 }, 0.12, 0.2, 0.12, x + 0.72, 2.0, 0.1).box({ c: 0xffb060, glow: 4 }, 0.08, 0.13, 0.08, x + 0.72, 2.0, 0.13);
    lights.add(new THREE.Vector3(x + 0.72, 2.0, 0.24).applyMatrix4(k.at), 1.5, WARM, 0.55);
    // fairy lights along the eaves, a little slack
    if (h.seed % 3) for (let i = 0; i < 24; i++) {
      const u = i / 23;
      const p = h.gable ? new THREE.Vector3((u - 0.5) * (w + over * 2), e - over * rise + (1 - Math.abs(2 * u - 1)) * (top - e + over * rise) - 0.14, over + 0.06) : new THREE.Vector3((u - 0.5) * (w + over * 2), e - over * rise - 0.1 - 0.04 * Math.abs(Math.sin(u * 19)), over + 0.05);
      lights.add(p.applyMatrix4(k.at), 0.26, h.seed % 2 ? FAIRY[0]! : FAIRY[i % 4]!, 1.6);
    }
  }));
  // chimney
  const cx = h.x - h.face * h.deep * 0.5, cz = h.z + (h.gable ? 0.9 : h.wide * 0.27);
  k.box({ c: 0x6e3f33, rough: 0.95, kind: 'brick' }, 0.7, 2.4, 0.6, cx, top - 0.05, cz).ball(SNOW, 0.42, cx, top + 1.17, cz, [1, 0.4, 0.9], 8);
}

function car(k: Maker, x: number, z: number, way: number, seed: number): void {
  const r = rng(seed + 60);
  const paint: Paint = { c: [0x3a4a5a, 0x6e2a24, 0x8b8a84, 0x2e3a30, 0x24262b][seed % 5]!, rough: 0.35, snow: 0.5 };
  const dark: Paint = { c: 0x0c0e12, rough: 0.12, snow: 0.3 };
  k.group(x, groundAt(0.9, z) - 0.02, z, way > 0 ? 0 : Math.PI, () => {
    // side line of the body, then of the cabin; both pulled in towards the top
    const loft = (p: Paint, side: readonly V3[], n: number): void => void k.sheet(p, 10, n, (u, v) => {
      const i = Math.min(side.length - 2, Math.floor(v * (side.length - 1))), f = v * (side.length - 1) - i;
      const [zz, low, high] = [0, 1, 2].map((c) => side[i]![c]! + (side[i + 1]![c]! - side[i]![c]!) * f) as [number, number, number];
      const a = Math.PI * u, c = Math.cos(a), s = Math.sin(a);
      return [-Math.sign(c) * Math.abs(c) ** 0.28 * (p === dark ? 0.72 - s * 0.05 : 0.88), low + (high - low) * s ** 0.32, zz];
    });
    loft(paint, [[-2.2, 0.35, 0.36], [-2.16, 0.3, 0.86], [-1.2, 0.26, 0.95], [0.9, 0.26, 0.97], [1.9, 0.28, 0.86], [2.12, 0.32, 0.72], [2.15, 0.36, 0.37]], 18);
    loft(dark, [[-1.75, 0.85, 0.87], [-1.05, 0.85, 1.4], [0.15, 0.85, 1.45], [1.0, 0.85, 0.9]], 9);
    k.sheet(SNOW, 12, 14, (u, v) => { const a = Math.PI * u, e = Math.min(1, Math.min(v, 1 - v) * 7); return [-Math.cos(a) * 0.72, 1.33 + Math.sin(a) ** 0.6 * 0.27 * Math.sqrt(e) * (0.9 + 0.15 * Math.sin(v * 8 + seed)), -1.15 + v * 1.45]; });
    k.sheet(SNOW, 12, 10, (u, v) => { const a = Math.PI * u, e = Math.min(1, Math.min(v, 1 - v) * 6); return [-Math.cos(a) * 0.82, 0.83 + Math.sin(a) ** 0.6 * 0.27 * Math.sqrt(e), 0.85 + v * 1.25]; });
    for (const s of [-0.8, 0.8]) for (const w of [-1.38, 1.32]) k.add(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 14).rotateZ(Math.PI / 2), { c: 0x101010, rough: 0.9, snow: 0.6 }, s, 0.3, w).add(new THREE.CylinderGeometry(0.18, 0.18, 0.22, 10).rotateZ(Math.PI / 2), { c: 0x8a8c90, rough: 0.4 }, s, 0.3, w);
    for (const s of [-0.62, 0.62]) k.box({ c: 0x6a0d08, rough: 0.2 }, 0.3, 0.13, 0.06, s, 0.72, -2.17).box({ c: 0xb9c0c4, rough: 0.1 }, 0.32, 0.13, 0.06, s, 0.63, 2.1);
    if (r() < 0.5) k.box({ c: 0x20160f }, 0.03, 0.03, 1.1, 0.3, 1.5, -0.2, [0.1, 0.3, 0]);
  });
}

/** Somebody made of a few turned shapes, seen from twelve metres or more. Feet at the origin, facing +z. */
function figure(k: Maker, coat: number, hat: number, tall = 1, bend = 0): void {
  const c: Paint = { c: coat, rough: 0.95, kind: 'cloth' };
  for (const s of [-0.1, 0.1]) k.bar({ c: 0x17191f, rough: 0.95 }, [s, 0.05, 0], [s * 0.8, 0.86 * tall, -bend * 0.1], 0.075, 0.095).ball({ c: 0x15110e }, 0.09, s, 0.06, 0.05, [0.9, 0.6, 1.5], 8);
  k.group(0, 0.84 * tall, 0, [bend, 0, 0], () => {
    k.turned(c, [[0.17, -0.12], [0.2, 0], [0.18, 0.2], [0.215, 0.45], [0.16, 0.6], [0.06, 0.66]], 0, 0, 0, 12);
    k.ball({ c: 0x9a6b52, rough: 0.7 }, 0.1, 0, 0.78, 0.01, [0.9, 1.15, 1], 10).ball({ c: hat, rough: 1, kind: 'knit' }, 0.112, 0, 0.83, -0.008, [1, 0.95, 1], 10).ball({ c: hat, rough: 1 }, 0.035, 0, 0.95, 0, [1, 1, 1], 6);
    k.add(new THREE.TorusGeometry(0.085, 0.036, 6, 12).rotateX(Math.PI / 2), { c: hat, rough: 1, kind: 'knit' }, 0, 0.66, 0.01);
  });
}

function snowman(k: Maker): void {
  const [x, z] = [SNOWMAN.x, SNOWMAN.z];
  k.group(x, groundAt(x, z), z, -1.25, () => {
    const s: Paint = { c: 0xd4dbe6, rough: 0.95, snow: 0.4 };
    k.ball(s, 0.5, 0, 0.36, 0, [1, 0.88, 1], 20).ball(s, 0.36, 0.02, 0.98, 0, [1, 0.93, 1], 18).ball(s, 0.25, 0, 1.47, 0.02, [1, 0.97, 1], 18);
    k.add(new THREE.ConeGeometry(0.032, 0.24, 8).rotateX(Math.PI / 2), { c: 0xb8561c, rough: 0.7 }, 0, 1.46, 0.36);
    for (const [a, b, c] of [[-0.085, 1.54, 0.24], [0.085, 1.54, 0.24], [0.02, 1.1, 0.35], [0.01, 0.95, 0.37], [0.03, 0.8, 0.35]] as const) k.ball({ c: 0x101012 }, 0.026, a, b, c, [1, 1, 0.7], 7);
    for (let i = -2; i <= 2; i++) k.ball({ c: 0x101012 }, 0.014, i * 0.036, 1.38 + i * i * 0.007, 0.245, [1, 1, 1], 5);
    k.add(new THREE.TorusGeometry(0.225, 0.05, 7, 20).rotateX(Math.PI / 2), { c: 0x7d2a22, rough: 1, kind: 'knit' }, 0, 1.25, 0.02).box({ c: 0x7d2a22, rough: 1, kind: 'knit' }, 0.11, 0.42, 0.03, 0.13, 1.04, 0.34, [-0.1, 0.2, 0.1], 0.01);
    for (const d of [-1, 1]) k.bar({ c: 0x2c2018 }, [d * 0.28, 1.08, 0], [d * 0.8, 1.42, 0.1], 0.018, 0.012, 5).bar({ c: 0x2c2018 }, [d * 0.66, 1.33, 0.07], [d * 0.72, 1.52, 0.1], 0.01, 0.006, 4);
    // it was at the party too
    k.add(new THREE.ConeGeometry(0.12, 0.3, 16, 1, true), { c: 0xb0852e, rough: 0.5 }, 0.03, 1.83, 0, [0.05, 0, -0.14]).ball({ c: 0x8c1c18 }, 0.035, 0.05, 1.98, 0, [1, 1, 1], 7);
  });
}

export interface StreetParts { group: THREE.Group; shoveller: THREE.Group; halo: THREE.Mesh; triangles: number }

export async function street(space: HomeSpace, breathe: () => Promise<void>, low: boolean): Promise<StreetParts> {
  const group = new THREE.Group();
  const lights = new Lights();
  const panes = new Panes();
  const stuff = space.painted(null);
  const k = new Maker();
  for (const h of HOUSES) {
    neighbour(k, panes, lights, h);
    await breathe();
  }
  group.add(await k.build(stuff, 'neighbours', false), panes.build(space));
  await breathe();

  // --- things in the street
  const p = new Maker();
  CARS.forEach(([x, z, way], i) => car(p, x, z, way, i));
  await breathe();
  snowman(p);
  const wood: Paint = { c: 0x4a3a2e, rough: 0.95, kind: 'wood', snow: 0.7 };
  const iron: Paint = { c: 0x24282a, rough: 0.6, snow: 0.6 };
  LAMPS.forEach((l) => {
    const y = groundAt(l.x, l.z) - 0.2, d = l.x < 0 ? 1 : -1;
    p.bar(wood, [l.x, y, l.z], [l.x, 7.4, l.z], 0.13, 0.1, 9).bar(iron, [l.x, 5, l.z], [l.x + d * 1.1, 5.15, l.z], 0.028).bar(wood, [l.x, 6.9, l.z - 0.7], [l.x, 6.9, l.z + 0.7], 0.045);
    p.turned(iron, [[0.04, 0.16], [0.09, 0.14], [0.24, 0.02], [0.25, 0]], l.x + d * 1.1, 5, l.z, 16).ball({ c: 0xffb469, glow: 9 }, 0.09, l.x + d * 1.1, 5, l.z, [1, 0.9, 1], 10);
    lights.add([l.x + d * 1.1, 4.97, l.z], 4.4, WARM, 0.9);
  });
  // wires from post to post, sagging, white on top
  const near = LAMPS.slice(0, 5).map((l) => l).sort((a, b) => a.z - b.z);
  for (const o of [-0.6, 0.6]) for (let i = 0; i < near.length - 1; i++) {
    const [a, b] = [near[i]!, near[i + 1]!];
    p.tube({ c: 0x15161a, snow: 0.8 }, [0, 0.25, 0.5, 0.75, 1].map((t) => [a.x + (b.x - a.x) * t, 6.95 - Math.sin(t * Math.PI) * 0.75, a.z + o + (b.z - a.z) * t] as V3), 0.016, 14, 4);
  }
  await breathe();
  // picket fences, hedges, letter boxes, bins, a sledge, a bench on the green
  const r = rng(77);
  for (const [x, z0, z1] of [[-6.6, 3.2, 9.6], [-6.6, -9.4, -4], [6.5, 12.4, 15], [6.5, 17.4, 21], [6.5, -22, -18.6], [-6.6, 19, 25], [-6.6, -29.6, -19]] as const) {
    for (let z = z0; z < z1; z += 0.17) { const lean = (r() - 0.5) * 0.06; p.box({ c: 0xb8b2a6, rough: 0.8, snow: 0.9 }, 0.022, 0.85, 0.085, x, groundAt(x, z) + 0.36, z, [lean, 0, lean]); }
    for (const y of [0.22, 0.6]) p.box({ c: 0xaaa498, rough: 0.8, snow: 1 }, 0.035, 0.07, z1 - z0, x - 0.03, groundAt(x, (z0 + z1) / 2) + y, (z0 + z1) / 2);
    p.sheet(SNOW, 40, 3, (u, v) => { const z = z0 + u * (z1 - z0), a = v * Math.PI; return [x - 0.05 * Math.cos(a), groundAt(x, z) + 0.78 + Math.sin(a) * (0.05 + 0.03 * Math.sin(z * 9)), z]; });
    await breathe();
  }
  for (const [x, z, long] of [[-8.2, 9.6, 1.6], [7.9, 11.2, 2.2], [-8.2, -9.8, 1.8], [8.2, -12.4, 2.2], [-8.3, 21.5, 2.4], [15, 0.4, 2.6], [14.6, -5.6, 2.2]] as const) for (let i = 0; i < 5; i++) {
    const q = z + (i / 4 - 0.5) * long;
    p.ball({ c: 0x18251b, rough: 1, snow: 0.95 }, 0.55 + r() * 0.2, x + (r() - 0.5) * 0.3, groundAt(x, q) + 0.35, q, [1, 0.9, 1], 9);
  }
  for (const [x, z] of [[-6.2, 10.6], [6.2, 14.7], [-6.2, -5.2], [6.2, -15.6], [-6.2, 24.6]] as const) p.box(wood, 0.09, 1.1, 0.09, x, groundAt(x, z) + 0.45, z).box({ c: 0x6b2b26, rough: 0.5, snow: 0.9 }, 0.2, 0.22, 0.42, x, groundAt(x, z) + 1.06, z, undefined, 0.05).ball(SNOW, 0.22, x, groundAt(x, z) + 1.18, z, [0.55, 0.45, 1], 8);
  for (const [x, z, c] of [[-7.6, 6.1, 0x2d4436], [-7.6, 6.75, 0x3c3f45], [7.6, 13.6, 0x3c3f45], [7.4, -20.6, 0x2d4436]] as const) p.box({ c, rough: 0.6, snow: 0.3 }, 0.55, 0.95, 0.5, x, groundAt(x, z) + 0.4, z, [0, 0.1, 0], 0.05).ball(SNOW, 0.36, x, groundAt(x, z) + 0.88, z, [0.9, 0.45, 0.85], 10);
  p.group(8.2, groundAt(8.2, -0.6) + 0.03, -0.6, 0.7, () => {
    for (const s of [-0.17, 0.17]) p.tube({ c: 0x7a5a38, rough: 0.6, kind: 'wood' }, [[s, 0.02, -0.5], [s, 0.02, 0.35], [s, 0.16, 0.55], [s, 0.26, 0.45]], 0.016, 14, 5);
    for (let i = 0; i < 4; i++) p.box({ c: 0x8a2c20, rough: 0.6, kind: 'wood', snow: 0.4 }, 0.09, 0.02, 0.95, -0.16 + i * 0.107, 0.2, -0.03);
    p.tube({ c: 0x9c8b6a }, [[-0.15, 0.24, 0.5], [0, 0.03, 0.95], [0.4, 0.02, 1.3], [0.2, 0.02, 1.6]], 0.008, 16, 4);
  });
  p.group(11.8, groundAt(11.8, 1.4), 1.4, -1.35, () => {
    for (const y of [0, 0.1, 0.2]) p.box(wood, 1.6, 0.035, 0.1, 0, 0.45, y - 0.1).box(wood, 1.6, 0.09, 0.03, 0, 0.62 + y * 1.4, -0.24, [-0.15, 0, 0]);
    for (const s of [-0.7, 0.7]) p.bar(iron, [s, 0, 0.05], [s, 0.45, 0.05], 0.025).bar(iron, [s, 0, -0.18], [s, 0.95, -0.28], 0.025);
    p.sheet(SNOW, 14, 5, (u, v) => [(u - 0.5) * 1.62, 0.47 + 0.16 * Math.sqrt(Math.sin(v * Math.PI) * Math.min(1, Math.min(u, 1 - u) * 8)), v * 0.36 - 0.18]);
  });
  await breathe();
  // late guests at two doors, and the neighbours waving them off
  for (const [x, z, turn, coat, hat, tall] of [[-7.4, -16.2, -1.7, 0x4b2a26, 0x8c7a5a, 1], [-6.7, -17.3, 1.35, 0x26364c, 0x7d2a22, 1.03], [-5.7, -16.8, -1.2, 0x3a4236, 0xa8987a, 0.72], [7.0, 16.4, 1.7, 0x5a4a32, 0x2f4a56, 0.98], [6.2, 15.5, 0.4, 0x2c2c34, 0x8c1c18, 1.02], [5.3, 16.5, 0.9, 0x6e3a30, 0xcfc6b0, 0.66]] as const) p.group(x, groundAt(x, z) - 0.02, z, turn, () => {
    figure(p, coat, hat, tall);
    p.bar({ c: coat, rough: 0.95 }, [0.2, 1.36 * tall, 0], [0.42, 1.62 * tall, 0.12], 0.05, 0.045).bar({ c: coat, rough: 0.95 }, [-0.2, 1.36 * tall, 0], [-0.25, 0.95 * tall, 0.1], 0.055, 0.045);
  });
  group.add(await p.build(stuff, 'street things', false));
  await breathe();

  // --- somebody clearing the way at half past twelve because it will not stop snowing
  const shoveller = new THREE.Group();
  const b = new Maker();
  figure(b, 0x33506a, 0xb0852e, 1.02, 0.42);
  b.bar({ c: 0x33506a, rough: 0.95 }, [0.2, 1.26, 0.22], [0.12, 0.98, 0.52], 0.055).bar({ c: 0x33506a, rough: 0.95 }, [-0.2, 1.26, 0.22], [-0.06, 0.85, 0.7], 0.055);
  b.bar({ c: 0x7a5a38, kind: 'wood' }, [0.14, 1.1, 0.4], [-0.16, 0.26, 1.3], 0.016).sheet({ c: 0x7f8b94, rough: 0.4 }, 6, 4, (u, v) => [-0.16 + (u - 0.5) * 0.42, 0.24 - v * 0.14 + (2 * u - 1) ** 2 * 0.05, 1.26 + v * 0.36]).ball(SNOW, 0.17, -0.16, 0.24, 1.45, [1.05, 0.5, 0.9], 9);
  shoveller.add(await b.build(stuff, 'shoveller', false));
  shoveller.position.set(5.1, groundAt(5.1, -10.4), -10.4);
  group.add(shoveller);

  // --- trees
  const bark = new THREE.MeshStandardNodeMaterial();
  const grain = noise(positionWorld.xy.mul(1.3)).g;
  const cover = smoothstep(0.35, 0.8, normalWorld.y.add(noise(positionWorld.xz.mul(0.7)).g.sub(0.5).mul(0.8)));
  space.outside(bark, mix(vec3(0.062, 0.05, 0.043).mul(grain.add(0.5)), vec3(0.74, 0.79, 0.86), cover.mul(0.85)), float(0.9));
  const place = async (g: THREE.BufferGeometry, list: readonly (readonly [number, number, number])[], name: string, m: THREE.Material): Promise<void> => {
    const inst = new THREE.InstancedMesh(g, m, list.length);
    list.forEach(([x, z, s], i) => inst.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, groundAt(x, z) - 0.2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), x * 2.3 + z), new THREE.Vector3().setScalar(s * 0.78))));
    inst.name = name;
    inst.frustumCulled = false;
    group.add(inst);
    await breathe();
  };
  const close = TREES.filter(([x, z]) => Math.abs(z) < 14 && x > -12), rest = TREES.filter((t) => !close.includes(t));
  await place(await maple(breathe, 8, low ? 4 : 5), close, 'trees near', bark);
  await place(await maple(breathe, 21, 4), rest, 'trees', bark);
  const needles = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const white = smoothstep(0.3, 0.7, normalWorld.y.add(noise(positionWorld.xz.mul(0.9)).g.sub(0.5).mul(1.1)));
  const own = vec3(1, 0.5, 0.2).mul(noise(positionWorld.xy.mul(0.45).add(positionWorld.zz.mul(0.3))).g.sub(0.36).max(0)).mul(space.fairy).mul(0.5);
  const green = vec3(0.022, 0.05, 0.032);
  space.outside(needles, mix(green, vec3(0.72, 0.78, 0.85), white.mul(0.8)), float(0.9), own.mul(mix(vec3(0.3, 0.5, 0.3), vec3(1), white)));
  await place(await spruce(breathe, 5), [[FIR.x, FIR.z, 0.58], [16, -15, 0.4], [-22, -2, 0.75], [-27, 12, 0.85], [-60, -2, 0.9]], 'firs', needles);
  const base = groundAt(FIR.x, FIR.z), high = 11 * 0.58 * 0.78;
  for (let i = 0; i < 120; i++) {
    const v = i / 120, a = i * 0.62, q = 0.12 + (1 - v) * 1.42;
    lights.add([FIR.x + Math.cos(a) * q, base + 0.5 + v * (high - 0.6), FIR.z + Math.sin(a) * q], 0.3, FAIRY[i % 3]!, 1.7);
  }
  const halo = lights.build(space.fairy.mul(0.3).add(0.7));
  group.add(halo);
  let triangles = 0;
  group.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g?.index) triangles += g.index.count / 3; });
  return { group, shoveller, halo, triangles };
}
