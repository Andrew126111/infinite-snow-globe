import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { GLOW } from '../../materials/glow';
import { type N, Fn, attribute, float, length, sin, smoothstep, uniform, uv, vec2, vec3, vec4 } from '../../core/tsl';
import { Mesher } from '../street/mesher';
import type { Builder } from './masonry';
import { painted } from './materials';
import { AVENUE, groundAt, LANTERN, LANTERNS, STAND, TREES, UNION } from './plan';
import type { CampusSpace } from './space';

type RGB = readonly [number, number, number];
const RED: RGB = [0.42, 0.03, 0.025];
const WHITE: RGB = [0.68, 0.68, 0.66];
const DARK: RGB = [0.02, 0.021, 0.024];
const ORANGE: RGB = [0.62, 0.19, 0.02];

/** Draws in one plain colour. The fourth number makes it shine. */
const paint = (b: Builder, c: RGB, glow = 0): Mesher => {
  const m = b.m('paint');
  m.tag = [c[0], c[1], c[2], glow];
  return m;
};
/** Starts something that stands at x, z and returns the height of the snow there. */
const stand = (b: Builder, x: number, z: number): number => {
  const d = Math.hypot(x, z);
  b.begin(d < 42 ? 'core' : 'street', d < 42 ? 0 : d, 1);
  b.world();
  return groundAt(x, z).y;
};

/**
 * What people brought and left on New Year's Eve, and what always stands there.
 * On the map: the three bus stops. For the party: the stand, the snowmen, the lights, the lost mittens.
 */
export async function life(b: Builder, rest: () => Promise<void>): Promise<void> {
  const r = rng(3112);
  bus(b, 27, AVENUE.z - 2.5);
  await rest();
  for (const [x, z] of [[24, 5.6], [-196, 6.2], [-216, 18.1]] as const) stop(b, x, z);
  chocolate(b);
  await rest();
  snowman(b, -57, 28.5, 1.1, RED, r);
  snowman(b, -236, 27.5, 1.25, [0.03, 0.07, 0.3], r);
  snowman(b, -233.8, 28.3, 0.8, [0.5, 0.33, 0.03], r);
  snowman(b, -8, 24.6, 0.95, [0.5, 0.33, 0.03], r);
  snowman(b, 3, 7.4, 0.9, [0.03, 0.07, 0.3], r);
  await rest();
  blades(b);

  // a sledge against the wall and shovels stuck in the bank where someone gave up
  for (const [x, z] of [[-83.4, 1.2], [-251, 20.6], [-131.6, 1.1], [-3.5, 22.8]] as const) {
    const y = stand(b, x, z);
    b.rod([x, y + 0.1, z], [x + 0.12, y + 1.25, z + 0.1], 0.016, 'door', 5);
    paint(b, RED).box(x - 0.2, x + 0.2, y - 0.1, y + 0.32, z - 0.03, z + 0.02, '');
  }
  // mittens, paper cups, hats: things you only miss at home
  for (let i = 0; i < 46; i++) {
    await rest();
    const right = r() < 0.5;
    const x = i < 14 ? 10 - r() * 30 : -30 - r() * 225;
    const z = right ? 18 + r() * 4 : 2 + r() * 4;
    const y = stand(b, x, z);
    const c = ([RED, [0.03, 0.08, 0.32], [0.5, 0.33, 0.03], [0.05, 0.22, 0.12], [0.35, 0.33, 0.3]] as const)[Math.floor(r() * 5)]!;
    if (r() < 0.45) {
      // paper cup on its side
      const a = r() * 6;
      paint(b, WHITE).rod([x, y + 0.04, z], [x + Math.cos(a) * 0.1, y + 0.045, z + Math.sin(a) * 0.1], 0.038, 7);
      paint(b, RED).rod([x + Math.cos(a) * 0.03, y + 0.042, z + Math.sin(a) * 0.03], [x + Math.cos(a) * 0.07, y + 0.044, z + Math.sin(a) * 0.07], 0.041, 7);
    } else {
      const g = new THREE.SphereGeometry(0.065, 8, 6).applyMatrix4(new THREE.Matrix4().makeRotationY(r() * 6).scale(new THREE.Vector3(1.5, 0.45, 0.9)).setPosition(x, y + 0.03, z));
      paint(b, c).append(g);
      paint(b, c).append(new THREE.SphereGeometry(0.03, 6, 5).applyMatrix4(new THREE.Matrix4().makeScale(1.5, 0.6, 0.8).setPosition(x + 0.03, y + 0.035, z + 0.06)));
    }
  }
}

/** A city bus waiting at the stop by the library, lit inside. No operator's name or colours. */
function bus(b: Builder, x: number, z: number): void {
  stand(b, x, z);
  const [L, W] = [6.1, 1.28];
  // the road here is bare, so it stands on the wheels at road level
  for (const dx of [-3.9, 3.2]) for (const s of [-1, 1]) {
    b.m('iron').append(new THREE.CylinderGeometry(0.48, 0.48, 0.3, 20).rotateX(Math.PI / 2).translate(x + dx, 0.48, z + s * (W - 0.16)));
    paint(b, [0.3, 0.3, 0.31]).append(new THREE.CylinderGeometry(0.24, 0.27, 0.32, 14).rotateX(Math.PI / 2).translate(x + dx, 0.48, z + s * (W - 0.15)));
  }
  paint(b, WHITE).box(x - L, x + L, 0.36, 1.12, z - W, z + W, 't');
  paint(b, [0.03, 0.1, 0.2]).box(x - L - 0.012, x + L + 0.012, 0.36, 0.72, z - W - 0.012, z + W + 0.012, 'tb');
  paint(b, WHITE).box(x - L, x + L, 2.55, 2.98, z - W, z + W, 'b');
  // rounded edge of the roof
  for (const s of [-1, 1]) b.poly('paint', [x - L, 2.98, z + s * W], [x + L, 2.98, z + s * W], [x + L, 3.12, z + s * (W - 0.25)], [x - L, 3.12, z + s * (W - 0.25)], [0, 1, s]);
  b.m('snow').snow(x - L + 0.1, x + L - 0.1, 3.0, z - W + 0.12, z + W - 0.12, 0.3, b.random, 8);
  const glass = b.m('curtain');
  glass.tag = [0.77, 0.95, 1, 0];
  const side = (dir: number): void => {
    b.facing(x, z, 0, dir);
    const m = b.m('curtain');
    m.tag = [0.77 + dir * 0.1, 0.95, 1, 0];
    m.quad([-L, 1.12, W - 0.02], [L, 1.12, W - 0.02], [L, 2.55, W - 0.02], [-L, 2.55, W - 0.02], [0, 0, 1], [0, 0.55, L * 2, 0.55, L * 2, 1.98, 0, 1.98]);
    for (const s of [-L, -4.4, -2.7, -1.0, 0.7, 2.4, 4.1, L]) paint(b, DARK).box(Math.max(-L, s - 0.06), Math.min(L, s + 0.06), 1.12, 2.55, W - 0.03, W + 0.005, 'ktb');
    if (dir < 0) for (const s of [-4.9, 1.6]) paint(b, DARK).box(s - 0.03, s + 0.03, 0.42, 2.5, W, W + 0.02, 'k'); // doors on the kerb side
  };
  side(1);
  side(-1);
  for (const dir of [-1, 1]) {
    b.facing(x, z, dir, 0);
    const m = b.m('curtain');
    m.tag = [0.5, dir < 0 ? 0.5 : 0.7, 1, 0];
    m.quad([-W + 0.08, 1.05, L - 0.02], [W - 0.08, 1.05, L - 0.02], [W - 0.08, 2.5, L - 0.02], [-W + 0.08, 2.5, L - 0.02], [0, 0, 1], [0, 0.5, 2.4, 0.5, 2.4, 1.95, 0, 1.95]);
    for (const s of [-1, 1]) {
      paint(b, WHITE).box(s > 0 ? W - 0.08 : -W, s > 0 ? W : -W + 0.08, 1.05, 2.55, L - 0.4, L, 'tb');
      if (dir < 0) paint(b, [1, 0.86, 0.66], 4).box(s * 0.92 - 0.14, s * 0.92 + 0.14, 0.72, 0.88, L, L + 0.02, 'k');
      else paint(b, [0.9, 0.03, 0.02], 1.6).box(s * 1.05 - 0.08, s * 1.05 + 0.08, 0.8, 1.05, L, L + 0.02, 'k');
    }
    if (dir < 0) paint(b, [1, 0.45, 0.06], 0.7).box(-0.7, 0.7, 2.66, 2.86, L, L + 0.01, 'k'); // destination sign, unreadable at this size
  }
}

function stop(b: Builder, x: number, z: number): void {
  const y = stand(b, x, z) - 0.05;
  b.rod([x, y, z], [x, y + 2.75, z], 0.032, 'metal', 6);
  paint(b, [0.03, 0.12, 0.3]).box(x - 0.24, x + 0.24, y + 2.1, y + 2.7, z - 0.012, z + 0.012, '');
  for (const s of [-1, 1]) {
    // a little white bus on the sign
    paint(b, WHITE).box(x - 0.14, x + 0.14, y + 2.36, y + 2.54, s > 0 ? z + 0.012 : z - 0.016, s > 0 ? z + 0.016 : z - 0.012, '');
  }
  b.m('snow').box(x - 0.24, x + 0.24, y + 2.7, y + 2.76, z - 0.03, z + 0.03, 'b');
}

/** Street names at the crossing, as on any corner: white letters on a small dark plate. */
function blades(b: Builder): void {
  for (const [x, z] of [[UNION.x + 8.4, AVENUE.z - 7.2], [UNION.x - 8.4, AVENUE.z + 7.2]] as const) {
    stand(b, x, z);
    paint(b, [0.02, 0.06, 0.16]).box(x - 0.45, x + 0.45, 3.95, 4.15, z - 0.015, z + 0.015, '');
    paint(b, [0.02, 0.06, 0.16]).box(x - 0.015, x + 0.015, 4.2, 4.4, z - 0.45, z + 0.45, '');
    b.m('snow').box(x - 0.45, x + 0.45, 4.15, 4.2, z - 0.025, z + 0.025, 'b');
  }
}

/** A wooden hut with a striped awning, two urns, a chalkboard and a string of paper cups. */
function chocolate(b: Builder): void {
  const { x, z } = STAND;
  const y = stand(b, x, z) - 0.25;
  const [w, d] = [1.7, 1.15];
  const wood = b.m('door');
  wood.box(x - w, x + w, y, y + 1.15, z - d, z + d, 'tb');
  wood.box(x - w, x + w, y, y + 2.5, z + d - 0.05, z + d, 'tb');
  for (const s of [-1, 1]) wood.box(x + s * w - 0.05, x + s * w + 0.05, y, y + 2.5, z - d, z + d, 'tb');
  wood.box(x - w - 0.12, x + w + 0.12, y + 1.15, y + 1.21, z - d - 0.3, z - d + 0.35, '');
  paint(b, [0.7, 0.42, 0.2], 0.5).box(x - w + 0.05, x + w - 0.05, y + 1.2, y + 2.45, z + d - 0.08, z + d - 0.05, 'k'); // the back wall in lamplight
  for (const h of [1.55, 1.95]) for (let i = 0; i < 11; i++) paint(b, i % 3 ? WHITE : RED, 0.25).append(new THREE.CylinderGeometry(0.045, 0.035, 0.12, 8).translate(x - 1.4 + i * 0.28, y + h, z + d - 0.18));
  // roof with a load of snow, and the awning
  b.poly('slate', [x - w - 0.25, y + 2.5, z - d - 0.15], [x + w + 0.25, y + 2.5, z - d - 0.15], [x + w + 0.25, y + 2.95, z + d + 0.2], [x - w - 0.25, y + 2.95, z + d + 0.2], [0, 1, 0]);
  b.m('snow').snow(x - w - 0.22, x + w + 0.22, y + 2.62, z - d - 0.1, z + d + 0.1, 0.42, b.random, 8);
  wood.box(x - w - 0.2, x + w + 0.2, y + 2.4, y + 2.52, z - d - 0.12, z - d - 0.06, '');
  const n = 12;
  for (let i = 0; i < n; i++) {
    const [s0, s1] = [x - w - 0.15 + ((w * 2 + 0.3) * i) / n, x - w - 0.15 + ((w * 2 + 0.3) * (i + 1)) / n];
    paint(b, i % 2 ? RED : WHITE, 0.06);
    b.poly('paint', [s0, y + 2.42, z - d - 0.1], [s1, y + 2.42, z - d - 0.1], [s1, y + 2.08, z - d - 1.05], [s0, y + 2.08, z - d - 1.05], [0, 1, -0.4]);
    b.poly('paint', [s0, y + 2.41, z - d - 0.1], [s1, y + 2.41, z - d - 0.1], [s1, y + 2.07, z - d - 1.05], [s0, y + 2.07, z - d - 1.05], [0, -1, 0.4], 0.7);
    b.poly('paint', [s0, y + 2.08, z - d - 1.05], [s1, y + 2.08, z - d - 1.05], [s1, y + 1.92, z - d - 1.06], [s0, y + 1.92, z - d - 1.06], [0, 0, -1]);
  }
  for (const s of [-0.75, 0.2]) {
    b.m('metal').append(new THREE.CylinderGeometry(0.17, 0.17, 0.46, 18).translate(x + s, y + 1.44, z - d + 0.05));
    paint(b, [0.75, 0.75, 0.72], 0.04).append(new THREE.SphereGeometry(0.165, 16, 6, 0, 7, 0, 1.4).scale(1, 0.4, 1).translate(x + s, y + 1.67, z - d + 0.05));
  }
  for (let i = 0; i < 7; i++) paint(b, WHITE, 0.05).append(new THREE.CylinderGeometry(0.042, 0.033, 0.11, 9).translate(x + 0.75 + (i % 4) * 0.12, y + 1.265, z - d - 0.14 + Math.floor(i / 4) * 0.13));
  // chalkboard leaning on a snowbank
  const by = stand(b, x - 2.6, z - 1.5);
  b.poly('door', [x - 2.95, by, z - 1.6], [x - 2.25, by, z - 1.6], [x - 2.25, by + 1.05, z - 1.42], [x - 2.95, by + 1.05, z - 1.42], [0, 0.2, -1]);
  paint(b, DARK);
  b.poly('paint', [x - 2.89, by + 0.1, z - 1.6], [x - 2.31, by + 0.1, z - 1.6], [x - 2.31, by + 0.99, z - 1.445], [x - 2.89, by + 0.99, z - 1.445], [0, 0.2, -1]);
  for (let i = 0; i < 5; i++) {
    paint(b, [0.6, 0.6, 0.56]);
    const h = 0.25 + i * 0.14;
    b.poly('paint', [x - 2.8, by + h, z - 1.6 + h * 0.166], [x - 2.4 - (i % 2) * 0.12, by + h, z - 1.6 + h * 0.166], [x - 2.4 - (i % 2) * 0.12, by + h + 0.035, z - 1.594 + h * 0.166], [x - 2.8, by + h + 0.035, z - 1.594 + h * 0.166], [0, 0.2, -1]);
  }
}

function snowman(b: Builder, x: number, z: number, size: number, scarf: RGB, r: () => number): void {
  const y = stand(b, x, z) - 0.12;
  const s = size;
  const ball = (h: number, rad: number, dx = 0): THREE.BufferGeometry => {
    const g = new THREE.SphereGeometry(rad * s, 20, 14);
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.05 * Math.sin(p.getX(i) * 9 + h * 7) * Math.sin(p.getY(i) * 8) * Math.sin(p.getZ(i) * 10);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.94, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g.translate(x + dx * s, y + h * s, z);
  };
  const m = b.m('snow');
  m.append(ball(0.36, 0.42));
  m.append(ball(0.95, 0.31, 0.02));
  m.append(ball(1.38, 0.21, -0.01));
  // it looks towards the avenue
  const f = z > AVENUE.z ? -1 : 1;
  paint(b, scarf).append(new THREE.TorusGeometry(0.19 * s, 0.05 * s, 7, 20).rotateX(Math.PI / 2).translate(x, y + 1.2 * s, z));
  paint(b, scarf).box(x + 0.08 * s, x + 0.19 * s, y + 0.82 * s, y + 1.2 * s, z + f * 0.3 * s - 0.02, z + f * 0.3 * s + 0.02, '');
  paint(b, ORANGE).append(new THREE.ConeGeometry(0.03 * s, 0.2 * s, 8).rotateX((f * Math.PI) / 2).translate(x, y + 1.38 * s, z + f * 0.28 * s));
  for (const [dx, h, d] of [[-0.07, 1.44, 0.19], [0.07, 1.44, 0.19], [0, 1.03, 0.31], [0.01, 0.89, 0.31]] as const) paint(b, DARK).append(new THREE.SphereGeometry(0.022 * s, 6, 5).translate(x + dx * s, y + h * s, z + f * d * s));
  for (const k of [-1, 1]) {
    const tip = [x + k * 0.72 * s, y + (1.2 + r() * 0.35) * s, z + f * 0.1] as const;
    b.rod([x + k * 0.26 * s, y + 1.0 * s, z], tip, 0.013, 'iron', 4);
    b.rod([x + k * 0.55 * s, y + 1.12 * s, z + f * 0.06], [x + k * 0.62 * s, y + 1.42 * s, z], 0.008, 'iron', 3);
  }
  paint(b, scarf).append(new THREE.SphereGeometry(0.2 * s, 14, 6, 0, 7, 0, 1.35).translate(x, y + 1.42 * s, z));
  paint(b, WHITE).append(new THREE.SphereGeometry(0.055 * s, 8, 6).translate(x, y + 1.64 * s, z));
}

// ------------------------------------------------------------------ small lights

/**
 * Strings of bulbs from lantern to lantern and round a few trees, and the lights of the town behind:
 * one draw call for all of them. Each is a point of light with a small halo.
 */
export async function smallLights(space: CampusSpace, b: Builder, crown: THREE.BufferGeometry, rest: () => Promise<void>): Promise<THREE.Mesh> {
  const r = rng(24);
  const data: number[] = []; // x y z size
  const tone: number[] = []; // r g b twinkle
  const add = (x: number, y: number, z: number, size: number, c: RGB, power: number): void => {
    data.push(x, y, z, size);
    tone.push(c[0] * power, c[1] * power, c[2] * power, r());
  };
  const warm: RGB = [1, 0.6, 0.27];
  for (const arm of [-1, 1] as const) {
    const posts = LANTERNS.filter((l) => l.arm === arm).sort((p, q) => q.x - p.x);
    for (let i = 0; i < posts.length - 1; i++) {
      const [p, q] = [posts[i]!, posts[i + 1]!];
      if (p.x < -340) continue;
      await rest();
      const n = 40;
      let last: readonly [number, number, number] | null = null;
      b.begin('street', Math.hypot(p.x, p.z), 1);
      b.world();
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const at = [p.x + (q.x - p.x) * t, LANTERN.height - 0.75 - 1.35 * 4 * t * (1 - t), p.z + (q.z - p.z) * t] as const;
        if (k % 4 === 0) {
          if (last) b.rod(last, at, 0.008, 'iron', 3);
          last = at;
        }
        if (k > 0 && k < n) add(at[0], at[1] - 0.06, at[2], 0.36, warm, 1);
      }
    }
  }
  // and across the street between the library and Ontario Hall, from side to side
  const [west, east] = [1, -1].map((arm) => LANTERNS.filter((l) => l.arm === arm && l.x > -150));
  b.begin('street', 60, 1);
  b.world();
  for (let i = 0; i < Math.min(west!.length, east!.length); i++)
    for (const q of [east![i]!, east![i + 1]]) {
      const p = west![i]!;
      if (!q) continue;
      await rest();
      let last: readonly [number, number, number] | null = null;
      const n = 30;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const at = [p.x + (q.x - p.x) * t, LANTERN.height + 0.3 - 1.1 * 4 * t * (1 - t), p.z + (q.z - p.z) * t] as const;
        if (k % 3 === 0) {
          if (last) b.rod(last, at, 0.008, 'iron', 3);
          last = at;
        }
        if (k > 0 && k < n) add(at[0], at[1] - 0.06, at[2], 0.36, warm, 1);
      }
    }
  // lights wound round some crowns
  const pos = crown.attributes.position!;
  for (const t of TREES.filter((t) => t.kind === 'maple' && [-45, 33, 4, -131, -238, -250, -178].some((x) => Math.abs(t.x - x) < 1))) {
    const y = groundAt(t.x, t.z).y;
    const turn = t.x * 2.3 + t.z;
    for (let i = 0; i < 130; i++) {
      const k = Math.floor(r() * pos.count);
      if (pos.getY(k) < 1.6) continue;
      const [px, pz] = [pos.getX(k) * t.size, pos.getZ(k) * t.size];
      add(t.x + px * Math.cos(turn) + pz * Math.sin(turn), y + pos.getY(k) * t.size, t.z - px * Math.sin(turn) + pz * Math.cos(turn), 0.32, warm, 0.8);
    }
  }
  await rest();
  // street lamps of the town, in rows along streets that follow the real grid
  const cold: RGB = [1, 0.78, 0.52];
  const line = (x0: number, z0: number, x1: number, z1: number): void => {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 31);
    for (let i = 0; i <= n; i++) {
      const [x, z] = [x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n];
      add(x, groundAt(x, z).y + 7.6, z, 3.4, cold, 0.42);
    }
  };
  line(UNION.x - 8, -175, UNION.x + 40, -560);
  line(UNION.x + 8, 130, UNION.x - 45, 520);
  line(112, 40, 420, 26);
  line(-562, -520, -562, 520);
  line(-330, 175, 330, 210);
  line(-330, -285, 330, -260);
  line(200, -400, 200, 420);
  line(-420, 330, 340, 345);
  line(-600, 19, -790, 19);
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(data), 4));
  geo.setAttribute('tone', new THREE.InstancedBufferAttribute(new Float32Array(tone), 4));
  const m = new THREE.SpriteNodeMaterial(GLOW);
  m.fog = false;
  const spot = attribute('spot', 'vec4');
  const colour = attribute('tone', 'vec4');
  m.positionNode = spot.xyz;
  m.scaleNode = vec2(spot.w);
  m.colorNode = Fn(() => {
    const d = length(uv().sub(0.5)).mul(2).toVar();
    const core = smoothstep(0.16, 0.08, d).mul(2.2);
    const halo = float(0.012).div(d.mul(d).add(0.02)).sub(0.0117).max(0).mul(smoothstep(1, 0.6, d));
    const breathe = sin(space.time.mul(colour.w.add(0.4)).add(colour.w.mul(60))).mul(0.12).add(0.9);
    const here = space.grown(length(spot.xz)).mul(space.presence).add(smoothstep(46, 43, length(spot.xz)).mul(space.presence.oneMinus()));
    return vec4(colour.rgb.mul(core.add(halo)).mul(breathe).mul(here), 1);
  })();
  const mesh = new THREE.Mesh(geo, m);
  (mesh as unknown as { count: number }).count = data.length / 4;
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return mesh;
}

// ------------------------------------------------------------------ the plough

/**
 * A snowplough coming along Union Street. It waits at the light while you turn into the avenue, then
 * crosses behind you. It drives on the world's clock, so at midnight it stops like everything else.
 */
export class Plough {
  readonly group = new THREE.Group();
  /** place of the cab, for sound and light */
  readonly at = new THREE.Vector3(UNION.x - 3.7, 0, -95);
  private readonly offset = uniform(this.at);
  private readonly beacon = uniform(1);
  private speed = 0;

  private constructor() {}
  static async create(space: CampusSpace, rest: () => Promise<void>): Promise<Plough> {
    const p = new Plough();
    await p.build(space, rest);
    return p;
  }

  private async build(space: CampusSpace, rest: () => Promise<void>): Promise<void> {
    const m = new Mesher();
    m.sDir = [1, 0, 0];
    m.oDir = [0, 0, 1];
    const c = (k: RGB, glow = 0): Mesher => {
      m.tag = [k[0], k[1], k[2], glow];
      return m;
    };
    // it drives towards +z
    for (const [z, wide] of [[2.1, 0.32], [-1.5, 0.5], [-2.75, 0.5]] as const) for (const s of [-1, 1]) {
      c(DARK).append(new THREE.CylinderGeometry(0.52, 0.52, wide, 18).rotateZ(Math.PI / 2).translate(s * (1.2 - wide / 2), 0.52, z));
      c([0.32, 0.32, 0.33]).append(new THREE.CylinderGeometry(0.22, 0.22, wide + 0.03, 12).rotateZ(Math.PI / 2).translate(s * (1.2 - wide / 2), 0.52, z));
    }
    c(DARK).box(-0.5, 0.5, 0.55, 0.95, -3.6, 3, '');
    c(ORANGE).box(-1.15, 1.15, 0.95, 1.75, 1.35, 3.15, ''); // bonnet
    c(ORANGE).box(-1.2, 1.2, 0.95, 1.8, -0.2, 1.35, '');
    c([0.02, 0.028, 0.035]).box(-1.16, 1.16, 1.8, 2.55, -0.15, 1.2, 'bt');
    c(ORANGE).box(-1.2, 1.2, 2.55, 2.7, -0.2, 1.3, '');
    for (const x of [-1.17, 1.17]) for (const z of [-0.18, 1.16]) c(ORANGE).box(x - 0.05, x + 0.05, 1.75, 2.6, z - 0.05, z + 0.05, 'tb');
    c([0.3, 0.3, 0.32]).box(-1.22, 1.22, 1.1, 2.25, -3.9, -0.4, 'b'); // salt box
    c([0.75, 0.8, 0.88]).snow(-1.15, 1.15, 2.2, -3.8, -0.5, 0.35, rng(2), 6);
    c(DARK).box(-0.75, 0.75, 1.1, 1.65, 3.15, 3.19, 'k');
    for (const s of [-1, 1]) {
      c([1, 0.9, 0.72], 5).box(s * 0.9 - 0.12, s * 0.9 + 0.12, 1.25, 1.45, 3.15, 3.2, 'k');
      c([1, 0.9, 0.72], 4).box(s * 0.75 - 0.08, s * 0.75 + 0.08, 2.0, 2.12, 3.0, 3.05, '');
      m.rod([s * 0.75, 1.7, 3.0], [s * 0.75, 2.02, 3.0], 0.025, 5);
      c(DARK).box(s * 1.42 - 0.1, s * 1.42 + 0.1, 1.95, 2.35, 1.2, 1.28, '');
    }
    await rest();
    // curved blade, set at an angle
    const steps = 8;
    for (let i = 0; i < steps; i++) {
      const p = (k: number): readonly [number, number] => [0.1 + 0.95 * (k / steps), 0.38 * Math.cos((k / steps) * 2.4 - 1.2)];
      const [[y0, d0], [y1, d1]] = [p(i), p(i + 1)];
      const q = (x: number, y: number, d: number): readonly [number, number, number] => [x, y, 4.35 - d + x * 0.28];
      for (const n of [1, -1]) c(n > 0 ? [0.45, 0.4, 0.33] : ORANGE).quad(q(-1.65, y0, d0), q(1.65, y0, d0), q(1.65, y1, d1), q(-1.65, y1, d1), [0, (d1 - d0) * n, n], [0, y0, 3.3, y0, 3.3, y1, 0, y1]);
    }
    m.tag = [0.75, 0.8, 0.88, 0];
    m.snow(-1.9, 1.9, 0.02, 4.3, 5.3, 0.55, rng(9), 6);
    const body = new THREE.Mesh(await m.build(), painted(space, false, (p: N) => space.risen(p.add(this.offset))));
    body.frustumCulled = false;
    this.group.add(body);

    // lamps you can look into, and the amber beacon on the cab
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array([-0.9, 1.35, 3.4, 3.2, 0.9, 1.35, 3.4, 3.2, 0, 2.85, 0.4, 4.2]), 4));
    geo.setAttribute('tone', new THREE.InstancedBufferAttribute(new Float32Array([1, 0.85, 0.62, 0, 1, 0.85, 0.62, 0, 1, 0.42, 0.04, 1]), 4));
    const g = new THREE.SpriteNodeMaterial(GLOW);
    g.fog = false;
    const spot = attribute('spot', 'vec4');
    const tone = attribute('tone', 'vec4');
    g.positionNode = space.risen(spot.xyz.add(this.offset)); // under the plate until the dive gets there, like the houses
    g.scaleNode = vec2(spot.w);
    g.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2).toVar();
      const halo = float(0.012).div(d.mul(d).add(0.005)).sub(0.0119).max(0).mul(smoothstep(1, 0.5, d));
      return vec4(vec3(tone.rgb).mul(halo).mul(tone.w.mul(this.beacon.sub(1)).add(1)).mul(0.6).mul(space.presence), 1);
    })();
    const glow = new THREE.Mesh(geo, g);
    (glow as unknown as { count: number }).count = 3;
    glow.frustumCulled = false;
    glow.renderOrder = 7;
    this.group.add(glow);
  }

  /** @param dt world seconds @param x where the camera is along the avenue */
  update(dt: number, time: number, x: number, calm: boolean): void {
    const wait = x > -50 && this.at.z < -9 ? Math.max(0, Math.min(1, (-14 - this.at.z) / 16)) : 1;
    this.speed += (6.5 * wait - this.speed) * Math.min(1, dt * 1.4);
    this.at.z += this.speed * dt;
    this.beacon.value = calm ? 0.7 : 0.25 + 1.5 * Math.max(0, Math.sin(time * 6)) ** 3;
    if (this.at.z > 190) this.at.z = -230;
    this.group.visible = this.at.z > -200;
  }
  /** Back to the start of the street, when you come through the glass. */
  reset(): void {
    this.at.z = -75;
    this.speed = 6;
  }
}
