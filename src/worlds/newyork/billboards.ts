import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { breathe } from '../../core/slices';
import {
  type N, Fn, attribute, dFdx, dFdy, dot, float, floor, fract, fwidth, length, mix, sin, smoothstep, step, texture, uniform, uv, vec3, vec4,
} from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { CROSSING, HERO, type StreetPlan } from '../street/buildings';
import { STREET, type StreetSpace, TOWER } from '../street/space';
import { type Advert, advertSheet, place, TALL, WIDE } from './adverts';
import { Kit } from './kit';

type V3 = readonly [number, number, number];
/** A lit rectangle. `turn` 0 faces north (+z), towards you as you come down the street. */
export interface Screen { at: V3; w: number; h: number; turn: number; shows: readonly [Advert, Advert]; power: number; on: 'wall' | 'roof' | 'blade' | 'tower' }

/** Screens only hang near the square, as in the real place: the blocks before it are dark stone and brick. */
const FROM = CROSSING.z - CROSSING.half - 4;
const TO = TOWER.z - 14;
/** Screens are cut into this many tiles each way. A big rectangle does not stay flat when the street folds, and its box must bend with it. */
const TILES = 6;

/** The street curls round a line 37 m above it. Whatever reaches past that line turns inside out, so roof signs end below it. */
const LOW = 35.6;

/** The front of the tower, from bottom to top; the countdown board has the gap between the first two. */
export const TOWER_SCREENS: readonly { y0: number; y1: number }[] = [{ y0: 11.0, y1: 16.7 }, { y0: 22.5, y1: 38.7 }, { y0: 39.1, y1: 43.6 }];

/**
 * Decides which house carries what. Houses with people on their fire escape keep their front, and so
 * does the one you will fly into.
 */
export function planScreens(plan: Pick<StreetPlan, 'buildings' | 'landings'>): Screen[] {
  const random = rng(42);
  const out: Screen[] = [];
  // always the advert that hangs furthest away, so that no two neighbours show the same
  const used: { ad: Advert; side: number; z: number; slot: number }[] = [];
  const pick = (from: readonly Advert[], side: number, z: number): readonly [Advert, Advert] => {
    const best = (slot: number, not?: Advert): Advert => {
      const far = (ad: Advert): number => Math.min(400, ...used.filter((o) => o.ad === ad).map((o) => Math.abs(o.z - z) + (o.side === side ? 0 : 3) + (o.slot === slot ? 0 : 2)));
      const ad = from.filter((o) => o !== not).reduce((a, b) => (far(b) > far(a) + 0.01 ? b : a));
      used.push({ ad, side, z, slot });
      return ad;
    };
    const first = best(0);
    return [first, best(1, first)];
  };
  const houses = plan.buildings.filter((b) => b.z1 < FROM && b.z0 > TO).sort((a, b) => b.z1 - a.z1 || a.side - b.side);
  const count = { '-1': 0, '1': 0 };
  for (const b of houses) {
    const W = b.z1 - b.z0;
    const mid = (b.z0 + b.z1) / 2;
    const n = count[`${b.side}`]++;
    const hero = b.side < 0 && b.z0 < HERO.z && b.z1 > HERO.z;
    // the camera drifts along the left houses on its way to the window
    const flightPath = b.side < 0 && mid < -143 && mid > -180;
    const people = plan.landings.some((l) => l.side === b.side && l.z > b.z0 && l.z < b.z1);
    const face = -b.side * (Math.PI / 2);
    const x = b.side * (STREET.front - 0.3);
    const nextTall = (): readonly [Advert, Advert] => pick(TALL.slice(0, 7), b.side, mid);
    const nextWide = (): readonly [Advert, Advert] => pick(WIDE.slice(0, 6), b.side, mid);
    if (!hero && !people) {
      const y0 = 5.6;
      const room = b.height - 1.6 - y0;
      const w = Math.min(W - 1.3, 12);
      if (n % 2) {
        const h = Math.min(room, w * 1.9);
        out.push({ at: [x, y0 + h / 2, mid], w: Math.min(w, h / 1.8), h, turn: face, shows: nextTall(), power: 1, on: 'wall' });
      } else {
        const h = Math.min(w / 1.9, room / 2 - 0.2);
        for (let k = 0; k < 2; k++) out.push({ at: [x, y0 + h * (k + 0.5) + k * 0.4, mid], w, h, turn: face, shows: nextWide(), power: 1, on: 'wall' });
      }
    }
    if (!flightPath && n % 2 === 0) out.push({ at: [b.side * (STREET.front - 1.3), 11.4, b.z1 - 0.7], w: 2.4, h: 5.1, turn: 0, shows: nextTall(), power: 1.05, on: 'blade' });
    if (!hero && n % 2 === (b.side < 0 ? 0 : 1)) {
      const h = Math.min(11 + random() * 8, LOW - b.height - 1.6);
      const w = Math.min(h * 0.53, 9);
      out.push({ at: [b.side * (STREET.front + 0.9 + w / 2), b.height + 1.6 + h / 2, mid + 1], w, h, turn: -b.side * 0.32, shows: nextTall(), power: 1.1, on: 'roof' });
    } else if (!hero && random() < 0.6) {
      const w = 8 + random() * 2;
      out.push({ at: [b.side * (STREET.front + 0.9 + w / 2), b.height + 1.3 + w / 4, mid], w, h: w / 2, turn: -b.side * 0.4, shows: nextWide(), power: 1.1, on: 'roof' });
    }
  }
  const front = TOWER.z + TOWER.d / 2 + 0.36;
  const w = TOWER.w - 0.5;
  TOWER_SCREENS.forEach((s, i) => out.push({ at: [0, (s.y0 + s.y1) / 2, front], w, h: s.y1 - s.y0, turn: 0, shows: i === 1 ? ['umbrella', 'dunes'] : i ? ['glass', 'moon'] : ['airways', 'kingston'], power: 1.15, on: 'tower' }));
  for (const side of [-1, 1]) out.push({ at: [side * (TOWER.w / 2 + 0.36), 30.6, front - 4.7], w: 8, h: 16.2, turn: side * (Math.PI / 2), shows: side < 0 ? ['reef', 'solstice'] : ['watch', 'records'], power: 1, on: 'tower' });
  return out;
}

/** The part of an advert that fills a screen of this shape, without stretching it. */
function crop(name: Advert, w: number, h: number): readonly [number, number, number, number] {
  const [u, v, pw, ph] = place(name);
  const shape = (pw * 2) / ph; // the sheet is twice as wide as it is high
  const want = w / h;
  const kx = Math.min(1, want / shape) * 0.985;
  const ky = Math.min(1, shape / want) * 0.985;
  return [u + (pw * (1 - kx)) / 2, v + (ph * (1 - ky)) / 2, pw * kx, ph * ky];
}

/** What a screen turns to when the ball lands. A few advertisers paid for every second and keep theirs. */
function atMidnight(s: Screen, i: number): Advert {
  if (s.h > s.w * 1.15) return s.on === 'tower' || i % 3 ? 'cheers' : s.shows[0];
  return s.on === 'tower' ? 'midnight' : (['midnight', 'toast', s.shows[1]] as const)[i % 3]!;
}

/** All big screens round the square, with the steel that carries them. */
export class Billboards {
  readonly group = new THREE.Group();
  /** 0 = adverts, 1 = most screens show the new year */
  private readonly fresh = uniform(0);

  private constructor(readonly screens: readonly Screen[]) {}

  static async create(scope: AssetScope, space: StreetSpace, year: number, screens: readonly Screen[]): Promise<Billboards> {
    const all = new Billboards(screens);
    await all.build(scope, space, year);
    return all;
  }

  private async build(scope: AssetScope, space: StreetSpace, year: number): Promise<void> {
    const kit = new Kit();
    const pos: number[] = [];
    const nor: number[] = [];
    const st: number[] = [];
    const a: number[] = [];
    const b: number[] = [];
    const info: number[] = [];
    const party: number[] = [];
    for (const [i, s] of this.screens.entries()) {
      const [c, n] = [Math.cos(s.turn), Math.sin(s.turn)];
      const [ra, rb] = [crop(s.shows[0], s.w, s.h), crop(s.shows[1], s.w, s.h)];
      const rp = crop(atMidnight(s, i), s.w, s.h);
      const face = (flip: 1 | -1): void => {
        for (let k = 0; k < TILES * TILES; k++) for (const [du, dv] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
          const u = ((k % TILES) + du) / TILES;
          const v = (Math.floor(k / TILES) + dv) / TILES;
          const along = (u - 0.5) * s.w * flip;
          const out = 0.02 * flip - (flip < 0 ? 0.34 : 0);
          pos.push(s.at[0] + along * c + out * n, s.at[1] + (v - 0.5) * s.h, s.at[2] - along * n + out * c);
          nor.push(n * flip, 0, c * flip);
          st.push(u, v);
          a.push(...ra);
          b.push(...rb);
          party.push(...rp);
          info.push(s.w, s.h, i * 0.37, s.power);
        }
      };
      face(1);
      if (s.on === 'blade') face(-1);
      this.mount(kit, s);
      if (s.on === 'wall') space.addGlow(Math.sign(s.at[0]), s.at[2] - s.w / 2, s.at[2] + s.w / 2, s.at[1] - s.h / 2, Math.min(s.at[1] + s.h / 2, 27), 0.75, 0.74, 0.8);
      await breathe();
    }
    space.finishGlow();

    const g = new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', st, 2], ['first', a, 4], ['second', b, 4], ['party', party, 4], ['info', info, 4]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
    await breathe();
    const sheet = scope.own(await advertSheet(year));
    const m = new THREE.MeshBasicNodeMaterial();
    m.positionNode = space.vertex(undefined, false, true);
    m.colorNode = Fn(() => {
      space.cutOff();
      const p = uv().toVar();
      const i = attribute('info', 'vec4').toVar();
      const metres = p.mul(i.xy);
      const look = (at: N): N => texture(sheet, at).grad(dFdx(at), dFdy(at)).rgb;
      // two adverts take turns; the change runs across the screen like a blind
      const turn = space.time.div(7).add(i.z).toVar();
      const drift = sin(space.time.mul(0.11).add(i.z.mul(9))).mul(0.02).add(0.97);
      const q = p.sub(0.5).mul(drift).add(0.5);
      const rect = (r: N): N => look(r.xy.add(r.zw.mul(q)));
      const wipe = smoothstep(0, 0.02, fract(turn).mul(12).sub(fract(metres.x.div(1.2)).mul(0.35)).sub(p.x.mul(0.65)));
      const even = floor(turn).mod(2);
      const pic = mix(mix(rect(attribute('second', 'vec4')), rect(attribute('first', 'vec4')), even), mix(rect(attribute('first', 'vec4')), rect(attribute('second', 'vec4')), even), wipe).toVar();
      const party = rect(attribute('party', 'vec4')).mul(sin(space.time.mul(2.1).sub(p.y.mul(5)).add(i.z.mul(6))).mul(0.14).add(1));
      const show = mix(pic, party, smoothstep(0, 0.12, this.fresh.mul(1.2).sub(p.y.oneMinus().mul(0.8)).sub(0.1))).toVar();
      // a screen that is all white is turned down, as they are at night
      show.mulAssign(dot(show, vec3(0.3, 0.5, 0.2)).mul(0.62).oneMinus());
      // round lamps close up, an even picture from further away
      const grid = metres.div(0.045);
      const far = smoothstep(0.25, 0.7, fwidth(grid.x).max(fwidth(grid.y)));
      const lamp = mix(smoothstep(0.62, 0.3, length(fract(grid).sub(0.5))).mul(1.35).add(0.1), float(0.82), far);
      const rim = step(0.004, p.x.min(p.y).min(p.x.oneMinus()).min(p.y.oneMinus()));
      return vec4(show.mul(lamp).mul(i.w).mul(rim).mul(1.9).add(0.004), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    this.group.add(mesh, await kit.build(space, true));
  }

  /** Box, lights and steel behind one screen. */
  private mount(kit: Kit, s: Screen): void {
    const box = { color: 0x0b0c0e, rough: 0.5, snow: 0.9 };
    const steel = { color: 0x2a2d31, rough: 0.55, snow: 0.6 };
    kit.at.makeRotationY(s.turn).setPosition(...s.at);
    const rim = s.on === 'blade' ? 0.1 : 0.16;
    kit.add(new THREE.BoxGeometry(s.w, s.h, 0.2, TILES, TILES, 1), box, 0, 0, -0.17);
    for (const y of [-1, 1]) kit.add(new THREE.BoxGeometry(s.w + rim * 2, rim, 0.38, TILES, 1, 1), box, 0, y * (s.h / 2 + rim / 2), -0.11);
    for (const x of [-1, 1]) kit.add(new THREE.BoxGeometry(rim, s.h, 0.38, 1, TILES, 1), box, x * (s.w / 2 + rim / 2), 0, -0.11);
    if (s.on === 'blade') {
      const wall = Math.sign(s.at[0]);
      for (const y of [-0.36, 0, 0.36]) kit.bar(steel, [wall * (s.w / 2), y * s.h, -0.16], [wall * (s.w / 2 + 0.7), y * s.h, -0.16], 0.05);
    }
    if (s.on !== 'roof') return;
    const foot = -s.h / 2 - 1.8;
    const posts = Math.max(2, Math.round(s.w / 2.6));
    for (let i = 0; i <= posts; i++) {
      const x = (i / posts - 0.5) * s.w;
      kit.bar(steel, [x, foot, -0.45], [x, s.h / 2, -0.45], 0.075);
      kit.bar(steel, [x, foot, -3], [x, s.h * 0.24, -0.45], 0.06);
      if (i < posts) for (const [y0, y1] of [[foot, -s.h / 2], [-s.h / 2, foot]] as const) kit.bar(steel, [x, y0, -0.5], [x + s.w / posts, y1, -0.5], 0.035);
    }
    // the walkway for whoever changes the lamps
    kit.box(steel, s.w + 0.6, 0.06, 0.7, 0, -s.h / 2 - 0.5, 0.2);
    kit.bar(steel, [-s.w / 2 - 0.3, -s.h / 2 + 0.3, 0.52], [s.w / 2 + 0.3, -s.h / 2 + 0.3, 0.52], 0.02);
  }

  update(midnight: boolean, dt: number): void {
    this.fresh.value = midnight ? Math.min(1, (this.fresh.value as number) + dt / 0.9) : 0;
  }
}
