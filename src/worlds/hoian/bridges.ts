import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { roof } from './houses';
import { AN_HOI, anHoiDeck, COVERED, coveredDeck, MOUTH, QUAY } from './plan';
import { KIND, type Paint, type Shape, type V3 } from './shape';

const RED: Paint = { color: 0x4a1a12, kind: KIND.timber, gloss: 0.4 };
const DARK: Paint = { color: 0x32180f, kind: KIND.timber, gloss: 0.35 };
const PINK: Paint = { color: 0xa8685a, kind: KIND.plaster };
const PIER: Paint = { color: 0x7d6f5c, kind: KIND.stone };
const TILES: Paint = { color: 0x7a5a48, kind: KIND.tile, gloss: 0.5 };
const GLAZE: Paint = { color: 0x7fa39a, gloss: 0.7 };

/** An arch between two piers: the wall above a half circle. */
function arch(s: Shape, x0: number, x1: number, spring: number, top: (x: number) => number, z: number, face: number): void {
  const n = 7;
  const mid = (x0 + x1) / 2, r = (x1 - x0) / 2;
  for (let i = 0; i < n; i++) {
    const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n];
    const y = (x: number): number => spring + Math.sqrt(Math.max(0, r * r - (x - mid) ** 2)) * 0.8;
    s.quad(PIER, [a, y(a), z], [b, y(b), z], [b, top(b), z], [a, top(a), z], [[a, y(a)], [b, y(b)], [b, top(b)], [a, top(a)]], [0, 0, face]);
    if (face > 0) s.quad({ ...PIER, open: 0.35 }, [a, y(a), z], [b, y(b), z], [b, y(b), -z], [a, y(a), -z], null, [mid - (a + b) / 2, -1, 0]);
  }
}

/** Curling ridge ornaments of broken china in mortar: a wave with a tail at each end. */
function flourish(s: Shape, x: number, y: number, z: number, dir: number, size: number): void {
  const g = (r: number, t: number, a: number, from: number): THREE.BufferGeometry => new THREE.TorusGeometry(r, t, 5, 9, a).rotateZ(from);
  s.add(GLAZE, g(0.2 * size, 0.055 * size, 4.4, dir > 0 ? -1 : -0.2), x, y + 0.24 * size, z);
  s.add(PINK, g(0.32 * size, 0.045 * size, 2.2, dir > 0 ? 0.2 : 0.8), x + dir * 0.26 * size, y + 0.2 * size, z);
  s.add(GLAZE, g(0.12 * size, 0.04 * size, 4.8, dir > 0 ? 0 : 1), x + dir * 0.5 * size, y + 0.42 * size, z);
  s.bar(PINK, [x - dir * 0.1, y, z], [x + dir * 0.7 * size, y + 0.62 * size, z], 0.07 * size);
}

/** Chua Cau, the covered bridge of about 1593: 18 m of timber over five openings, with a small temple on its north side. */
export function coveredBridge(s: Shape): void {
  const cx = (COVERED.x0 + COVERED.x1) / 2;
  s.at(cx, 0, COVERED.z);
  const half = 2.1;
  const floor = (x: number): number => coveredDeck(x + cx);
  // piers: four in the canal, and the ends in the banks
  const stands = [[-9, -5.1], [-3.95, -3.0], [-1.95, -1.25], [1.95, 2.65], [3.7, 4.65], [5.7, 9]] as const;
  for (const [a, b] of stands) s.box(PIER, a, -0.02, -half, b, floor((a + b) / 2) - 0.25, half, 'tb');
  const under = (x: number): number => floor(x) - 0.12;
  for (const [a, b] of [[-5.1, -3.95], [-3.0, -1.95], [2.65, 3.7], [4.65, 5.7]] as const) for (const f of [-1, 1]) arch(s, a, b, 1.0, under, half * f, f);
  // the middle opening is spanned by beams
  for (const z of [-1.7, -0.6, 0.6, 1.7]) s.bar(DARK, [-1.4, floor(0) - 0.34, z], [2.1, floor(0) - 0.34, z], 0.24);
  const n = 18;
  for (let i = 0; i < n; i++) {
    const [a, b] = [-9 + i, -8 + i];
    s.quad({ ...DARK, open: 0.8 }, [a, floor(a), -half], [b, floor(b), -half], [b, floor(b), half], [a, floor(a), half], [[0, a], [0, b], [4.2, b], [4.2, a]], [0, 1, 0]);
    for (const f of [-1, 1]) s.quad(i > 3 && i < 14 ? { color: 0xb3a78e, kind: KIND.plaster } : PINK, [a, floor(a) - 0.42, half * f + 0.04 * f], [b, floor(b) - 0.42, half * f + 0.04 * f], [b, floor(b) + 0.06, half * f + 0.04 * f], [a, floor(a) + 0.06, half * f + 0.04 * f], null, [0, 0, f]);
    s.quad({ ...DARK, open: 0.4 }, [a, floor(a) - 0.3, -half], [b, floor(b) - 0.3, -half], [b, floor(b) - 0.3, half], [a, floor(a) - 0.3, half], null, [0, -1, 0]);
  }
  // the open part: posts, pale balusters, lintels
  const posts = [-5.6, -3.7, -1.75, 1.75, 3.7, 5.6];
  const eave = 4.42;
  for (const z of [-half + 0.12, half - 0.12]) {
    for (const x of posts) {
      s.box(RED, x - 0.1, floor(x), z - 0.1, x + 0.1, eave, z + 0.1, 'tb');
      s.bar(RED, [x, eave - 0.5, z], [x, eave - 0.05, z + Math.sign(z) * 0.55], 0.08);
    }
    for (let i = 0; i + 1 < posts.length; i++) {
      const [a, b] = [posts[i]! + 0.1, posts[i + 1]! - 0.1];
      for (const [y, h] of [[0.18, 0.07], [0.92, 0.1]] as const) s.bar(RED, [a, floor(a) + y, z], [b, floor(b) + y, z], 0.07, h);
      for (let x = a + 0.1; x < b; x += 0.19) s.box({ color: 0x9c9078, kind: KIND.timber }, x - 0.035, floor(x) + 0.2, z - 0.015, x + 0.035, floor(x) + 0.9 + 0.05 * Math.sin(x * 9), z + 0.015, 'tb');
      s.bar(RED, [a, eave - 0.12, z], [b, eave - 0.12, z], 0.12, 0.24);
      // carved boards between the posts, and a warm glow from the lamps inside
      s.quad({ color: 0x3a1a12, kind: KIND.timber, open: 0.7 }, [a, eave - 0.62, z], [b, eave - 0.62, z], [b, eave - 0.24, z], [a, eave - 0.24, z], null, [0, 0, Math.sign(z)]);
    }
  }
  s.quad({ color: 0x8a4424, kind: KIND.timber, glow: 0.3 }, [-5.6, floor(-5.6), -half + 0.2], [5.6, floor(5.6), -half + 0.2], [5.6, eave, -half + 0.2], [-5.6, eave, -half + 0.2], [[0, 0.2], [11, 0.2], [11, 2.5], [0, 2.5]], [0, 0, 1]);
  // gatehouses at both ends: pink lime wash, one round window
  for (const k of [-1, 1]) {
    const [a, b] = k < 0 ? [-9, -5.7] : [5.7, 9];
    for (const f of [-1, 1]) {
      s.quad(PINK, [a, QUAY - 0.05, half * f + 0.06 * f], [b, QUAY - 0.05, half * f + 0.06 * f], [b, 4.2, half * f + 0.06 * f], [a, 4.2, half * f + 0.06 * f], null, [0, 0, f]);
      s.add({ color: 0x24100c }, new THREE.CircleGeometry(0.34, 16).rotateY(f > 0 ? 0 : Math.PI), (a + b) / 2, 3.0, half * f + 0.075 * f);
      s.add({ color: 0xb9ab92, kind: KIND.plaster }, new THREE.TorusGeometry(0.37, 0.05, 5, 18), (a + b) / 2, 3.0, half * f + 0.07 * f);
      s.box(PINK, k * 9 - 0.2, QUAY, f > 0 ? 1.2 : -half, k * 9 + 0.2, 4.2, f > 0 ? half : -1.2);
    }
    s.box(PINK, k * 9 - 0.2, 3.5, -1.2, k * 9 + 0.2, 4.2, 1.2);
    s.at(cx + (k * 7.4), 0, COVERED.z);
    roof(s, -1.95, 1.95, 2.75, -2.75, 4.18, 5.36, TILES);
    s.at(cx, 0, COVERED.z);
    flourish(s, k * 9.1, 5.4, 0, k, 1);
  }
  // the long roof over the middle rides higher
  roof(s, -5.75, 5.75, 3.0, -3.0, eave - 0.02, 5.95, TILES);
  s.box({ color: 0xb9ab92, kind: KIND.plaster }, -5.7, 6.0, -0.09, 5.7, 6.3, 0.09, 'b');
  for (let x = -5.2; x < 5.3; x += 0.52) s.box(GLAZE, x - 0.17, 6.06, -0.105, x + 0.17, 6.22, 0.105, 'tb');
  for (const k of [-1, 1]) {
    flourish(s, k * 5.5, 6.1, 0, k, 1.25);
    flourish(s, k * 2.2, 6.25, 0, -k, 0.8);
  }
  s.add(GLAZE, new THREE.TorusGeometry(0.24, 0.07, 6, 16), 0, 6.75, 0);
  s.turned(PINK, [[0.14, 0], [0.05, 0.2], [0, 0.5]], 0, 6.9, 0, 8);
  // the temple behind it
  s.box({ color: 0x8c4336, kind: KIND.plaster }, -3.6, QUAY - 1.2, -9.6, 4.4, 4.5, -half, 'b');
  s.at(cx + 0.4, 0, COVERED.z - 5.9);
  roof(s, -4.5, 4.5, 3.4, -4.4, 4.4, 6.5, TILES);
}

/** The footbridge to An Hoi and the small one over the mouth of the canal. */
export function footbridges(s: Shape): void {
  const random = rng(4);
  const now = 1;
  const { a, b, width } = AN_HOI;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const turn = Math.atan2(b[0] - a[0], b[1] - a[1]);
  s.at(a[0], 0, a[1], turn);
  const pale: Paint = { color: 0xb5aa92, kind: KIND.plaster, era: now };
  const n = 24;
  const y = (k: number): number => anHoiDeck(k / n);
  for (let i = 0; i < n; i++) {
    const [z0, z1] = [(len * i) / n, (len * (i + 1)) / n];
    const w = width / 2;
    s.quad({ color: 0x5d584f, kind: KIND.stone, gloss: 0.6, era: now }, [-w, y(i), z0], [w, y(i), z0], [w, y(i + 1), z1], [-w, y(i + 1), z1], null, [0, 1, 0]);
    s.quad({ ...pale, open: 0.4 }, [-w, y(i) - 0.45, z0], [w, y(i) - 0.45, z0], [w, y(i + 1) - 0.45, z1], [-w, y(i + 1) - 0.45, z1], null, [0, -1, 0]);
    for (const k of [-1, 1]) {
      s.quad(pale, [k * (w + 0.05), y(i) - 0.45, z0], [k * (w + 0.05), y(i + 1) - 0.45, z1], [k * (w + 0.05), y(i + 1) + 0.12, z1], [k * (w + 0.05), y(i) + 0.12, z0], null, [k, 0, 0]);
      s.bar(pale, [k * w, y(i) + 0.98, z0], [k * w, y(i + 1) + 0.98, z1], 0.14, 0.1);
      s.bar(pale, [k * w, y(i) + 0.2, z0], [k * w, y(i + 1) + 0.2, z1], 0.1, 0.08);
      for (let j = 0; j < 5; j++) {
        const t = (j + 0.5) / 5;
        s.box(pale, k * w - 0.035, y(i) + (y(i + 1) - y(i)) * t + 0.2, z0 + (z1 - z0) * t - 0.035, k * w + 0.035, y(i) + (y(i + 1) - y(i)) * t + 0.95, z0 + (z1 - z0) * t + 0.035, 'tb');
      }
      if (i % 4 === 0) s.box(pale, k * w - 0.13, y(i), z0 - 0.13, k * w + 0.13, y(i) + 1.2, z0 + 0.13, 'b');
    }
  }
  for (const k of [0.22, 0.42, 0.62, 0.82]) for (const x of [-1.6, 1.6]) s.box(pale, x - 0.3, -0.02, len * k - 0.35, x + 0.3, anHoiDeck(k) - 0.4, len * k + 0.35, 'tb');

  // planks and poles over the mouth of the canal, in both times
  const dx = MOUTH.b[0] - MOUTH.a[0], dz = MOUTH.b[1] - MOUTH.a[1];
  const l = Math.hypot(dx, dz);
  s.at(MOUTH.a[0], 0, MOUTH.a[1], Math.atan2(dx, dz));
  const plank: Paint = { color: 0x6d5338, kind: KIND.timber, gloss: 0.4 };
  for (let z = -0.5; z < l + 0.4; z += 0.22) s.box({ ...plank, color: random() < 0.5 ? 0x6d5338 : 0x5a432c }, -1, MOUTH.y - 0.06, z, 1, MOUTH.y + (random() - 0.5) * 0.015, z + 0.205, 'b');
  for (const x of [-0.95, 0.95]) {
    s.bar(plank, [x, MOUTH.y - 0.16, -0.4], [x, MOUTH.y - 0.16, l + 0.4], 0.16, 0.2);
    s.bar(plank, [x, MOUTH.y + 0.95, 0], [x, MOUTH.y + 0.95, l], 0.08);
    s.bar(plank, [x, MOUTH.y + 0.5, 0], [x, MOUTH.y + 0.5, l], 0.05);
    for (let i = 0; i <= 8; i++) s.bar(plank, [x, MOUTH.y - 0.1, (l * i) / 8], [x, MOUTH.y + 0.98, (l * i) / 8], 0.08);
  }
  for (const k of [0.33, 0.67]) for (const x of [-0.7, 0.7]) s.box(PIER, x - 0.28, -0.02, l * k - 0.28, x + 0.28, MOUTH.y - 0.2, l * k + 0.28, 'tb');
}

/** A string or wire that hangs between two points. */
export function rope(s: Shape, p: Paint, a: V3, b: V3, sag: number, thick = 0.018, parts = 8): void {
  let last = a;
  for (let i = 1; i <= parts; i++) {
    const t = i / parts;
    const q: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    s.bar(p, last, q, thick);
    last = q;
  }
}
