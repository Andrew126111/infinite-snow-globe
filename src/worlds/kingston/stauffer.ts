import { ROTUNDA } from './plan';
import type { Builder } from './masonry';
import { row } from './masonry';

/**
 * Stauffer Library, seen from the crossing: the picture everyone at Queen's carries around.
 *
 * What makes it itself, in order of size:
 *  1. a pale stone block set diagonally across the corner, with two tall slots and a split chimney on top;
 *  2. two shafts of glass beside it, then two thinner chimneys, all tipped with bundles of steel rods;
 *  3. a drum of dark mesh and two big plain stone towers rising behind;
 *  4. a green glass canopy that runs round the corner at the height of a bus;
 *  5. two long wings: low, with a colonnade of square piers, along Union Street; taller, with buttresses
 *     and slanting tops, along University Avenue.
 */
export async function stauffer(b: Builder, rest: () => Promise<void>): Promise<void> {
  corner(b);
  await rest();
  unionWing(b, 0, 7);
  await rest();
  avenueWing(b, 0, 3);
  body(b);
  await rest();
  b.begin('library', 58, 1);
  unionWing(b, 7, 13);
  await rest();
  avenueWing(b, 3, 10);
  await rest();
  farBody(b);
}

/** Three or five steel rods in a bunch, the library's signature. */
function rods(b: Builder, s: number, o: number, y: number, h: number, spread: number, n = 5): void {
  for (let i = 0; i < n; i++) {
    const k = n > 1 ? i / (n - 1) - 0.5 : 0;
    b.rod([s + k * spread, y - 1.2, o], [s + k * spread, y + h * (1 - Math.abs(k) * 0.55), o], 0.055, 'metal', 5);
  }
}
/** Chimney with a stepped top. */
function chimney(b: Builder, s: number, w: number, o0: number, o1: number, y0: number, y1: number, h: number): void {
  b.m('pale').box(s - w / 2, s + w / 2, y0, y1, o0, o1, 'b');
  const c = b.m('pale');
  c.box(s - w * 0.36, s - w * 0.06, y1, y1 + 0.9, o0 + 0.25, o1 - 0.12, 'b');
  c.box(s + w * 0.06, s + w * 0.36, y1, y1 + 1.25, o0 + 0.25, o1 - 0.12, 'b');
  c.box(s - w * 0.12, s + w * 0.12, y1, y1 + 0.55, o0 + 0.1, o1 - 0.3, 'b');
  b.m('snow').box(s - w / 2 + 0.03, s + w / 2 - 0.03, y1, y1 + 0.09, o0 + 0.03, o1 - 0.03, 'b');
  rods(b, s, o1 - 0.1, y1 + 0.9, h, w * 0.75, w > 2 ? 5 : 3);
}
/** Tall stone tower with a slanting top. */
function tower(b: Builder, s0: number, s1: number, o0: number, o1: number, y0: number, y1: number, slant: number): void {
  const m = b.m('pale');
  m.box(s0, s1, y0, y1 - slant, o0, o1, 'bt');
  const y = y1 - slant;
  b.poly('pale', [s0, y, o0], [s1, y, o0], [s1, y1, o0], [s0, y1, o0], [0, 0, -1]);
  b.poly('pale', [s0, y, o0], [s0, y, o1], [s0, y1, o0], [s0, y1, o0], [-1, 0, 0]);
  b.poly('pale', [s1, y, o0], [s1, y, o1], [s1, y1, o0], [s1, y1, o0], [1, 0, 0]);
  b.poly('snow', [s0 - 0.08, y - 0.02, o1 + 0.08], [s1 + 0.08, y - 0.02, o1 + 0.08], [s1 + 0.08, y1 + 0.05, o0 - 0.08], [s0 - 0.08, y1 + 0.05, o0 - 0.08], [0, 1, 0.4]);
}

function corner(b: Builder): void {
  b.begin('core', 0, 1.04);
  const D = [-0.707, 0.707] as const;
  const f = (): Builder => b.facing(ROTUNDA.x, ROTUNDA.z, D[0], D[1]);
  f();
  const pale = b.m('pale');
  // the block on the corner, hung above the entrance
  b.wall('pale', -3.7, 3.7, 5.3, 17.4, row(2, -1.85, 3.7, { y: 7.2, w: 0.95, h: 8.4, deep: 0.55, fill: 'curtain', trim: 0, lit: 0.8 }), 7.2);
  pale.quad([-3.7, 5.3, 1.5], [-3.7, 5.3, 7.2], [-3.7, 17.4, 7.2], [-3.7, 17.4, 1.5], [-1, 0, 0], [0, 5.3, 5.7, 5.3, 5.7, 17.4, 0, 17.4]);
  pale.quad([3.7, 5.3, 1.5], [3.7, 5.3, 7.2], [3.7, 17.4, 7.2], [3.7, 17.4, 1.5], [1, 0, 0], [0, 5.3, 5.7, 5.3, 5.7, 17.4, 0, 17.4]);
  pale.quad([-3.7, 5.3, 1.5], [3.7, 5.3, 1.5], [3.7, 5.3, 7.2], [-3.7, 5.3, 7.2], [0, -1, 0], [0, 0, 7.4, 0, 7.4, 5.7, 0, 5.7], [0.5, 0.5, 0.7, 0.7]);
  b.m('metal').box(-3.78, 3.78, 17.4, 17.52, 1.4, 7.28, 'b');
  b.m('snow').box(-3.7, 3.7, 17.52, 17.68, 1.5, 7.2, 'b');
  b.m('dressed').box(-2.5, 2.5, 6.85, 7.05, 7.2, 7.32, 'k');
  // the joint that runs from the entrance to the chimney tops
  b.m('metal').box(-0.03, 0.03, 5.3, 17.4, 7.2, 7.205, 'kbt');
  // split chimney
  for (const side of [-1, 1]) chimney(b, side * 0.93, 1.78, 4.7, 7.15, 17.4, side < 0 ? 25.4 : 26.0, 2.6);
  // glass shafts: two facets on each side
  for (const side of [-1, 1]) {
    const pts = [[3.7, 6.5], [5.7, 5.4], [6.9, 3.4]] as const;
    for (let i = 0; i < 2; i++) {
      const [p, q] = [pts[i]!, pts[i + 1]!];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const n = [((p[1] - q[1]) / len) * side, 0, (q[0] - p[0]) / len] as const;
      const c = b.m('curtain');
      c.tag = [0.3 + i * 0.2, i === 0 ? 0.07 : 0.16, 1, 0];
      c.quad([p[0] * side, 5.3, p[1]], [q[0] * side, 5.3, q[1]], [q[0] * side, 16.7, q[1]], [p[0] * side, 16.7, p[1]], n, [0, 0, len, 0, len, 11.4, 0, 11.4]);
      // the shaft is as much sheet metal as glass: a dark band at every transom
      for (let k = 0; k <= 8; k++) {
        const [y, h] = [5.3 + k * 1.36, k === 8 ? 0.5 : 0.52];
        const [ox, oz] = [n[0] * 0.06, n[2] * 0.06];
        b.m('metal').quad([p[0] * side + ox, y, p[1] + oz], [q[0] * side + ox, y, q[1] + oz], [q[0] * side + ox, y + h, q[1] + oz], [p[0] * side + ox, y + h, p[1] + oz], n, [0, 0, len, 0, len, h, 0, h]);
      }
      b.rod([q[0] * side, 4.9, q[1] + 0.05], [q[0] * side, 18.6, q[1] + 0.05], 0.09, 'metal', 6);
    }
    b.poly('metal', [3.7 * side, 16.7, 6.5], [5.7 * side, 16.7, 5.4], [6.9 * side, 16.7, 3.4], [3.7 * side, 16.7, 2], [0, 1, 0]);
    b.poly('snow', [3.7 * side, 16.82, 6.4], [5.65 * side, 16.82, 5.3], [6.8 * side, 16.82, 3.4], [3.7 * side, 16.82, 2], [0, 1, 0]);
    // the thinner chimneys, standing free from the ground up
    b.m('pale').box(side * 7.9 - 0.95, side * 7.9 + 0.95, 0, 16.2, 1.2, 3.6, 'b');
    b.m('snow').box(side * 7.9 - 0.92, side * 7.9 + 0.92, 16.2, 16.32, 1.23, 3.57, 'b');
    chimney(b, side * 7.9, 1.25, 1.9, 3.5, 16.2, side < 0 ? 23.6 : 24.4, 2.4);
  }
  // drum of dark mesh round the air plant
  const n = 26;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const [s, o] = [Math.cos(a) * 5.5, Math.sin(a) * 5.5 - 0.8];
    b.rod([s, 16.6, o], [s, 22.6, o], 0.045, 'metal', 4);
  }
  for (const y of [17.9, 19.4, 20.9, 22.5])
    for (let i = 0; i < n; i++) {
      const [a, c] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
      b.rod([Math.cos(a) * 5.5, y, Math.sin(a) * 5.5 - 0.8], [Math.cos(c) * 5.5, y, Math.sin(c) * 5.5 - 0.8], y > 22 ? 0.1 : 0.06, 'metal', 4);
    }
  const inner = 4.3;
  for (let i = 0; i < 16; i++) {
    const [a, c] = [(i / 16) * Math.PI * 2, ((i + 1) / 16) * Math.PI * 2];
    b.poly('metal', [Math.cos(a) * inner, 15, Math.sin(a) * inner - 0.8], [Math.cos(c) * inner, 15, Math.sin(c) * inner - 0.8], [Math.cos(c) * inner, 20.4, Math.sin(c) * inner - 0.8], [Math.cos(a) * inner, 20.4, Math.sin(a) * inner - 0.8], [Math.cos(a), 0, Math.sin(a)]);
    b.poly('snow', [0, 20.4, -0.8], [Math.cos(a) * inner, 20.4, Math.sin(a) * inner - 0.8], [Math.cos(c) * inner, 20.4, Math.sin(c) * inner - 0.8], [Math.cos(c) * inner, 20.4, Math.sin(c) * inner - 0.8], [0, 1, 0]);
  }
  // two big towers behind, their slanting tops towards the corner
  tower(b, -7.4, -2.2, -8.4, -3.4, 10, 28.6, 1.7);
  tower(b, 3.2, 8.6, -9.2, -4.4, 10, 27.6, 1.7);
  rods(b, -2.3, -3.4, 27, 2.6, 0.4, 2);
  rods(b, 8.5, -4.4, 26, 2.6, 0.4, 2);

  // entrance: thick piers and a lit lobby behind glass
  const lobby = b.m('curtain');
  lobby.tag = [0.8, 1, 0, 0];
  for (const [p, q] of [[[-7.4, 1.4], [-3.2, 4.6]], [[-3.2, 4.6], [3.2, 4.6]], [[3.2, 4.6], [7.4, 1.4]]] as const) {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    lobby.quad([p[0], 0.1, p[1]], [q[0], 0.1, q[1]], [q[0], 4.9, q[1]], [p[0], 4.9, p[1]], [(p[1] - q[1]) / len, 0, (q[0] - p[0]) / len], [0, 0, len, 0, len, 4.8, 0, 4.8]);
  }
  for (const s of [-3, 3]) pale.box(s - 0.75, s + 0.75, 0, 5.3, 4.9, 6.9, 'bt');
  for (const s of [-6, 6]) pale.box(s - 0.55, s + 0.55, 0, 5.3, 2.9, 4.2, 'bt');
  // double doors in the lobby glass
  for (const s of [-0.95, 0.95]) {
    b.m('door').box(s - 0.88, s + 0.88, 0.1, 2.5, 4.62, 4.68, 'k');
    b.m('curtain').box(s - 0.72, s + 0.72, 0.3, 2.35, 4.68, 4.69, 'klrtb');
  }

  // canopy: a fan of glass on steel ribs, hung from the walls
  const ribs = 17;
  const [r0, r1] = [5.4, 11.2];
  const spot = (i: number, r: number): readonly [number, number] => {
    const a = ((i / ribs) * 2 - 1) * 1.92 + Math.PI / 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  for (let i = 0; i < ribs; i++) {
    const [a, c, d, e] = [spot(i, r0), spot(i + 1, r0), spot(i + 1, r1), spot(i, r1)];
    b.poly('copper', [a[0], 5.0, a[1]], [c[0], 5.0, c[1]], [d[0], 5.22, d[1]], [e[0], 5.22, e[1]], [0, -1, 0], 0.9);
    b.poly('snow', [a[0], 5.1, a[1]], [c[0], 5.1, c[1]], [d[0], 5.34, d[1]], [e[0], 5.34, e[1]], [0, 1, 0]);
    b.rod([d[0], 5.2, d[1]], [e[0], 5.2, e[1]], 0.1, 'copper', 5);
  }
  for (let i = 0; i <= ribs; i++) {
    const [a, c] = [spot(i, r0), spot(i, r1 + 0.25)];
    b.rod([a[0], 4.86, a[1]], [c[0], 5.1, c[1]], 0.07, 'copper', 5);
    if (i % 3 === 1) {
      const [p, q] = [spot(i, 9.6), spot(i, 7.3)];
      b.rod([p[0], 5.2, p[1]], [q[0], 8.6, q[1]], 0.03, 'metal', 4);
    }
  }
}

/** The low wing along Union Street: a stone frame of square piers, their heads standing above the wall. */
function unionWing(b: Builder, from: number, to: number): void {
  if (from === 0) b.begin('core', 0, 1);
  const f = (): Builder => b.face(9.4, -19.8, -1.6, -70.5);
  const bay = 3.97;
  for (let i = from; i < to; i++) {
    f();
    const s = i * bay;
    const p = b.m('pale');
    p.box(s, s + 1.25, 0, 10.7, -0.3, 1.1, 'b');
    b.m('snow').box(s + 0.03, s + 1.22, 10.7, 10.82, -0.27, 1.07, 'b');
    p.box(s + 1.25, s + bay, 4.9, 5.9, -0.3, 0.55, 'klr');
    p.box(s + 1.25, s + bay, 9.0, 9.9, -0.3, 0.55, 'klr');
    b.m('snow').box(s + 1.25, s + bay, 9.9, 10.02, -0.3, 0.55, 'blr');
    b.m('snow').snow(s + 1.27, s + bay - 0.02, 5.9, -0.3, 0.5, 0.12, b.random, 3);
    // glass stands back behind the frame
    const low = b.m('curtain');
    low.tag = [b.random(), 0.75, 0, 0];
    low.wall(s + 0.6, s + bay + 0.6, 0.1, 4.9, -2.6);
    const up = b.m('curtain');
    up.tag = [b.random(), b.random() < 0.45 ? 0.7 : 0.06, 0, 0];
    up.wall(s + 0.6, s + bay + 0.6, 5.9, 9.0, -0.9);
    p.box(s + 1.25, s + bay, 4.85, 4.9, -2.6, 0.5, 'klrft', 0.7);
  }
  f();
  const [s0, s1] = [from * bay, to * bay];
  // the great blank wall behind
  if (from === 0) {
    b.wall('pale', 8.5, s1, 9.6, 22.6, [], -5.2);
    b.m('pale').box(8.5, s1, 9.6, 22.6, -9.5, -5.2, 'bft');
    b.m('metal').box(8.4, s1, 22.6, 22.75, -9.6, -5.05, 'b');
    b.m('snow').box(8.5, s1, 22.75, 22.95, -9.5, -5.1, 'b');
    for (let i = 0; i < 6; i++) b.rod([15.5 + i * 0.9, 20.8, -5.1], [15.5 + i * 0.9, 24.4, -5.1], 0.05, 'metal', 5);
    // window box of steel and tall panes that leans out of it
    b.m('metal').box(10.2, 16.2, 10.6, 11, -5.2, -3.9, 'k');
    b.m('metal').box(10.2, 16.2, 17.2, 17.5, -5.2, -3.9, 'k');
    const c = b.m('curtain');
    c.tag = [0.44, 0.9, 0, 0];
    c.wall(10.2, 16.2, 11, 17.2, -3.95);
    for (let i = 0; i <= 6; i++) b.m('metal').box(10.1 + i, 10.28 + i, 10.6, 18.2, -4.6, -3.75, 'k');
  } else {
    b.m('pale').box(s0, 36, 9.6, 22.6, -9.5, -5.2, 'bt');
    b.m('snow').box(s0, 36, 22.6, 22.9, -9.5, -5.2, 'b');
    // the shaft at its end, one side sheathed in metal
    b.m('pale').box(36, 40, 0, 25.2, -9.5, -4.2, 'b');
    b.m('metal').box(35.96, 36, 9.6, 25, -8.8, -4.6, 'k');
    b.rod([38, 24, -6], [38, 28.6, -6], 0.05, 'metal', 4);
    b.poly('pale', [40, 0, -4.2], [43.5, 0, -4.2], [40, 20, -4.2], [40, 20, -4.2], [0, 0, 1]);
  }
  b.m('pale').box(s0, s1, 0, 10, -9.5, -2.7, 'b');
  b.m('snow').box(s0, s1, 10, 10.25, -9.5, -0.9, 'b');
}

/** The taller wing along University Avenue: buttresses with rods, slanting stone panels, a glass roof behind. */
function avenueWing(b: Builder, from: number, to: number): void {
  if (from === 0) b.begin('core', 0, 1);
  const f = (): Builder => b.face(86, -11.9, 21, -11.9);
  const bay = 6.45;
  const S = (i: number): number => 65 - i * bay; // bays are counted from the corner, so they run against s
  for (let i = from; i < to; i++) {
    f();
    const s1 = S(i);
    const s0 = s1 - bay;
    const p = b.m('pale');
    // a deep fin of stone; its top climbs outwards to a thin post. Seen along the street the fins are the wall
    p.box(s0 - 0.45, s0 + 0.45, 0, 13.2, -2.2, 1.0, 'kbt');
    for (const k of [-0.45, 0.45]) b.poly('pale', [s0 + k, 13.2, -2.2], [s0 + k, 13.2, 1], [s0 + k, 14.8, 1], [s0 + k, 14.8, 1], [k, 0, 0]);
    b.poly('pale', [s0 - 0.45, 13.2, 1], [s0 + 0.45, 13.2, 1], [s0 + 0.45, 14.8, 1], [s0 - 0.45, 14.8, 1], [0, 0, 1]);
    b.poly('snow', [s0 - 0.47, 14.85, 1.02], [s0 + 0.47, 14.85, 1.02], [s0 + 0.47, 13.25, -2.2], [s0 - 0.47, 13.25, -2.2], [0, 1, -0.5]);
    b.rod([s0 + 0.3, 5.2, 1.08], [s0 + 0.3, 16.6, 1.08], 0.06, 'metal', 5);
    // between two fins a panel that stands well back, with one window
    const w = b.random() < 0.55 ? 0.75 : 0.05;
    b.wall('pale', s0 + 0.45, s1 - 0.45, 5.1, 12.2, [{ s: (s0 + s1) / 2, y: 7.4, w: 2.7, h: 3.4, deep: 0.4, fill: 'curtain', trim: 0, lit: w }], -0.8);
    b.poly('snow', [s0 + 0.45, 12.2, -0.78], [s1 - 0.45, 12.2, -0.78], [s1 - 0.45, 12.7, -1.6], [s0 + 0.45, 12.7, -1.6], [0, 1, 0.3]);
    b.m('dressed').box(s0 + 0.45, s1 - 0.45, 5.0, 5.15, -2.2, -1.05, 'klr');
    const low = b.m('curtain');
    low.tag = [b.random(), 0.7, 0, 0];
    low.wall(s0, s1, 0.1, 5.0, -2.2);
    // sloping glass roof over the reading rooms
    b.poly('curtain', [s0, 12.4, -1.7], [s1, 12.4, -1.7], [s1, 14.6, -3.4], [s0, 14.6, -3.4], [0, 0.6, 1]);
  }
  f();
  const [a, c] = [S(to), S(from)];
  b.m('pale').box(a, c, 0, 12.4, -7, -2.3, 'bf');
  b.m('metal').box(a, c, 12.4, 14.6, -7, -3.4, 'b');
  b.m('snow').box(a, c, 14.6, 14.85, -7, -3.4, 'b');
}

function body(b: Builder): void {
  b.begin('core', 0, 0.97);
  b.block('pale', 10, 31, -34, -15, 0, 12.4);
  b.block('metal', 14, 40, -31, -18.5, 12.4, 20.6, 0.35);
}
function farBody(b: Builder): void {
  b.block('pale', 31, 84, -60, -18, 0, 12.4);
  b.block('pale', 8, 31, -76, -34, 0, 13);
  b.block('metal', 53, 70, -36, -18.5, 12.4, 21.2, 0.35);
  b.block('metal', 70, 80, -36, -21, 12.4, 18.6, 0.35);
  b.facing(47, -20, 0, 1);
  tower(b, -3, 2.6, -6, 0.6, 10, 25, 1.5);
  tower(b, 5, 9.4, -7, 0, 10, 24, 1.5);
  rods(b, 2.4, 0.4, 23.6, 2.4, 0.4, 2);
  rods(b, 9.2, -0.2, 22.6, 2.4, 0.4, 2);
}
