import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { breathe } from '../../core/slices';
import {
  type N, Fn, attribute, cameraPosition, clamp, exp, float, floor, fract, fwidth, hash, length, mix, pow, sin, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4,
} from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import type { MaterialKey } from '../street/buildings';
import type { Mesher } from '../street/mesher';
import { TOWER, type StreetSpace } from '../street/space';
import { GLYPH, lampWidth, writeLamps } from './font';

type V3 = [number, number, number];
/** Heights in metres. It must stay well under 74, or it would touch the pavement when the street folds over. */
const H = { base: 9, band: 10.7, shaft: 44, crown: 46.8, mast: 58.6 } as const;
/** 12.5 feet across, as the real one has been since 2025 */
const BALL = { r: 1.9, top: 56.4, bottom: 51.6 } as const;
/** the countdown board, in lamps */
const BOARD = { w: 62, h: 34, lamp: 0.134, y: 19.6 } as const;
const YEAR_Z = TOWER.z + TOWER.d * 0.3 + 0.35;
/** the news band that runs round the tower */
const BAND = { h: 7, lamp: 0.165, y: H.base + 0.28 } as const;
/** the year on the roof, seven feet high, dark until midnight */
const YEAR = { w: lampWidth('2027'), lamp: 0.305, y: H.crown + 0.35 } as const;

/**
 * A slim tower where the avenue splits, after One Times Square: its narrow front is one stack of
 * screens (see billboards.ts) with the countdown among them; on the roof stand the year and a mast
 * with a ball. About half as high as the real one, or it would hit the ground when the street folds.
 * It is made of the same materials as the houses, so it folds, snows in and lights up with them.
 */
export async function buildTower(get: (k: MaterialKey) => Mesher): Promise<void> {
  const random = rng(1904);
  const cz = TOWER.z;
  const faces = (w: number, d: number): { origin: V3; s: V3; o: V3; long: number }[] => [
    { origin: [-w / 2, 0, cz + d / 2], s: [1, 0, 0], o: [0, 0, 1], long: w },
    { origin: [w / 2, 0, cz + d / 2], s: [0, 0, -1], o: [1, 0, 0], long: d },
    { origin: [w / 2, 0, cz - d / 2], s: [-1, 0, 0], o: [0, 0, -1], long: w },
    { origin: [-w / 2, 0, cz - d / 2], s: [0, 0, 1], o: [-1, 0, 0], long: d },
  ];
  const aim = (f: { origin: V3; s: V3; o: V3 }): void => {
    for (const k of ['stone', 'glass', 'iron', 'snow'] as const) {
      const m = get(k);
      m.origin = f.origin;
      m.sDir = f.s;
      m.oDir = f.o;
      m.shade = 1;
    }
  };
  const stone = get('stone');
  const glass = get('glass');
  const iron = get('iron');
  const snow = get('snow');

  const windowBay = (s0: number, s1: number, y0: number, y1: number, inset: number, lit: number): void => {
    const D = 0.34;
    const a = s0 + inset;
    const b = s1 - inset;
    const lo = y0 + (y1 - y0) * 0.2;
    const hi = y1 - (y1 - y0) * 0.14;
    stone.wall(s0, a, y0, y1, 0);
    stone.wall(b, s1, y0, y1, 0);
    // the panels between the piers lie a little deeper, which draws long vertical lines
    stone.wall(a, b, y0, lo, -0.12, 0.85);
    stone.wall(a, b, hi, y1, -0.12, 0.85);
    stone.quad([a, y0, 0], [a, y0, -D], [a, y1, -D], [a, y1, 0], [1, 0, 0], [0, y0, D, y0, D, y1, 0, y1], [0.8, 0.5, 0.5, 0.8]);
    stone.quad([b, y0, 0], [b, y0, -D], [b, y1, -D], [b, y1, 0], [-1, 0, 0], [0, y0, D, y0, D, y1, 0, y1], [0.8, 0.5, 0.5, 0.8]);
    stone.quad([a, lo, -0.12], [b, lo, -0.12], [b, lo, -D], [a, lo, -D], [0, 1, 0], [a, 0, b, 0, b, D, a, D], [0.8, 0.8, 0.5, 0.5]);
    stone.quad([a, hi, -0.12], [b, hi, -0.12], [b, hi, -D], [a, hi, -D], [0, -1, 0], [a, 0, b, 0, b, D, a, D], [0.5, 0.5, 0.3, 0.3]);
    const w = b - a;
    glass.tag = [random(), lit, w, hi - lo];
    glass.quad([a, lo, -D], [b, lo, -D], [b, hi, -D], [a, hi, -D], [0, 0, 1], [-w / 2, 0, w / 2, 0, w / 2, hi - lo, -w / 2, hi - lo]);
    iron.box((a + b) / 2 - 0.03, (a + b) / 2 + 0.03, lo, hi, -D, -D + 0.06, 'ktb', 0.8);
    iron.box(a, b, (lo + hi) / 2 - 0.03, (lo + hi) / 2 + 0.03, -D, -D + 0.07, 'klr', 0.8);
    snow.snow(a, b, lo, -D + 0.05, -0.02, 0.07, random, 3);
  };
  const block = async (w: number, d: number, y0: number, y1: number, storeys: number, cornice: number, blind = false): Promise<void> => {
    for (const [k, f] of faces(w, d).entries()) {
      aim(f);
      if (blind && k === 0) {
        // behind the screens there is nothing but wall
        iron.wall(0, w, y0, y1, 0, 0.8);
        continue;
      }
      const bays = Math.max(2, Math.round(f.long / 2.25));
      const bw = f.long / bays;
      const h = (y1 - y0) / storeys;
      for (let j = 0; j < storeys; j++) for (let i = 0; i < bays; i++) windowBay(i * bw, (i + 1) * bw, y0 + j * h, y0 + (j + 1) * h, bw * 0.24, random() < 0.42 ? 0.6 + random() * 0.6 : 0);
      // finials on the piers and a cornice under them
      stone.moulding(-cornice, f.long + cornice, y1 - 0.9, 0, [[0, 0], [0.12, 0.1], [0.14, 0.35], [cornice, 0.6], [cornice, 0.85], [0, 0.9]]);
      snow.snow(-cornice + 0.02, f.long + cornice - 0.02, y1, 0, cornice - 0.02, 0.14, random, 3);
      for (let i = 0; i <= bays; i++) stone.box(i * bw - 0.16, i * bw + 0.16, y1, y1 + 0.75, -0.34, 0.02, 'b');
      await breathe();
    }
    aim({ origin: [-w / 2, 0, cz + d / 2], s: [1, 0, 0], o: [0, 0, 1] });
    snow.snow(0.1, w - 0.1, y1 - 0.02, -d + 0.1, -0.1, 0.3, random, 4);
  };

  // ground floor: tall shop windows between heavy piers
  for (const f of faces(TOWER.w, TOWER.d)) {
    aim(f);
    const bays = Math.round(f.long / 3);
    const bw = f.long / bays;
    for (let i = 0; i < bays; i++) windowBay(i * bw, (i + 1) * bw, 0, H.base, 0.5, 1.15);
    // dark iron box that carries the news band
    iron.box(-0.42, f.long + 0.42, H.base, H.band, -0.1, 0.42, 'k', 0.9);
    snow.snow(-0.42, f.long + 0.42, H.band, -0.05, 0.42, 0.12, random, 3);
    await breathe();
  }
  await block(TOWER.w, TOWER.d, H.band, H.shaft, 10, 0.3, true);
  await block(TOWER.w * 0.84, TOWER.d * 0.6, H.shaft, H.crown, 1, 0.2);

  // frame of the countdown board, on the front
  aim(faces(TOWER.w, TOWER.d)[0]!);
  const bw = (BOARD.w * BOARD.lamp) / 2;
  const bh = (BOARD.h * BOARD.lamp) / 2;
  const mid = TOWER.w / 2;
  iron.box(mid - bw - 0.22, mid + bw + 0.22, BOARD.y - bh - 0.22, BOARD.y + bh + 0.22, 0, 0.5, 'k', 0.9);
  snow.snow(mid - bw - 0.22, mid + bw + 0.22, BOARD.y + bh + 0.22, 0.02, 0.5, 0.16, random, 4);

  // feet and rails for the big figures on the roof
  const yw = (YEAR.w * YEAR.lamp) / 2;
  iron.origin = [0, 0, YEAR_Z - 0.12];
  iron.sDir = [1, 0, 0];
  iron.oDir = [0, 0, 1];
  for (const y of [YEAR.y - 0.12, YEAR.y + GLYPH.h * YEAR.lamp]) iron.box(-yw - 0.15, yw + 0.15, y, y + 0.1, -0.05, 0.05, '');
  for (let i = 0; i <= 6; i++) iron.box(-yw + (i / 6) * yw * 2 - 0.04, -yw + (i / 6) * yw * 2 + 0.04, H.crown - 0.1, YEAR.y + GLYPH.h * YEAR.lamp, -0.12, -0.04, '');

  // the mast with its stays
  iron.origin = [0, 0, cz];
  iron.sDir = [0, 0, 1];
  iron.oDir = [1, 0, 0];
  iron.rod([0, H.crown, 0], [0, H.mast, 0], 0.13, 8);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) iron.rod([a * 1.8, H.crown, b * 1.5], [0, 49.4, 0], 0.03, 4);
  for (let y = H.crown + 0.8; y < H.mast - 1; y += 0.8) iron.rod([0, y, -0.28], [0, y, 0.28], 0.02, 4);
}

/** Lamps, board, ball: the part of the tower that shines and changes. */
export class TowerLights {
  readonly group = new THREE.Group();
  /** street metres, unfolded */
  readonly ballAt = new THREE.Vector3(0, BALL.top, TOWER.z);
  private readonly pixels = new Uint8Array(BOARD.w * BOARD.h);
  private readonly board: THREE.DataTexture;
  private readonly news: THREE.DataTexture;
  private readonly height = uniform(BALL.top);
  /** 0 = the old year, 1 = the new one */
  private readonly fresh = uniform(0);
  private readonly calm = uniform(0);
  private shown = -1;

  constructor(private readonly space: StreetSpace, private readonly year: number) {
    const lampMap = (data: Uint8Array, w: number, h: number): THREE.DataTexture => {
      const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, w, h, THREE.RedFormat, THREE.UnsignedByteType);
      t.wrapS = THREE.RepeatWrapping;
      t.needsUpdate = true;
      return t;
    };
    this.board = lampMap(this.pixels, BOARD.w, BOARD.h);
    // two lines of news: the lower one for the old year, the upper one for the new
    const before = `ONE MINUTE LEFT OF ${year - 1} * SNOW TILL MORNING * MIND THE STEP * LOST, ONE RED UMBRELLA * STAND CLOSE TO SOMEONE * `;
    const after = 'HAPPY NEW YEAR * '.repeat(Math.ceil(before.length / 17)).slice(0, before.length);
    const long = lampWidth(before) + 1;
    // and the figures on the roof in a third
    const lines = BAND.h * 3;
    const strip = new Uint8Array(long * lines);
    writeLamps(strip, long, lines, before, 0, 0);
    writeLamps(strip, long, lines, after, 0, BAND.h);
    writeLamps(strip, long, lines, String(year), 0, BAND.h * 2);
    this.news = lampMap(strip, long, lines);
    this.group.add(this.lamps(long), this.ball(), this.halo());
    this.show(59);
  }

  private get home(): N {
    return float(-TOWER.z);
  }

  /** Warm filament lamps on black boards: round up close, an even glow from far away. */
  private lamps(newsLong: number): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    const pos: number[] = [];
    const st: number[] = [];
    const kind: number[] = [];
    const quad = (a: V3, along: V3, w: number, h: number, u0: number, u1: number, v1: number, k: number): void => {
      const at = (s: number, y: number): V3 => [a[0] + along[0] * s, a[1] + y, a[2] + along[2] * s];
      for (const [s, y, u, v] of [[0, 0, u0, 0], [w, 0, u1, 0], [w, h, u1, v1], [0, 0, u0, 0], [w, h, u1, v1], [0, h, u0, v1]] as const) {
        pos.push(...at(s, y));
        st.push(u, v);
        kind.push(k);
      }
    };
    const front = TOWER.z + TOWER.d / 2;
    const bw = BOARD.w * BOARD.lamp;
    const bh = BOARD.h * BOARD.lamp;
    quad([-bw / 2, BOARD.y - bh / 2, front + 0.51], [1, 0, 0], bw, bh, 0, BOARD.w, BOARD.h, 0);
    const out = 0.43;
    const long = TOWER.d + out * 2;
    const wide = TOWER.w + out * 2;
    const u = (m: number): number => m / BAND.lamp;
    const bandH = BAND.h * BAND.lamp;
    quad([-TOWER.w / 2 - out, BAND.y, front + out - long], [0, 0, 1], long, bandH, 0, u(long), BAND.h, 1);
    quad([-TOWER.w / 2 - out, BAND.y, front + out], [1, 0, 0], wide, bandH, u(long), u(long + wide), BAND.h, 1);
    quad([TOWER.w / 2 + out, BAND.y, front + out], [0, 0, -1], long, bandH, u(long + wide), u(long * 2 + wide), BAND.h, 1);
    quad([(-YEAR.w * YEAR.lamp) / 2, YEAR.y, YEAR_Z], [1, 0, 0], YEAR.w * YEAR.lamp, GLYPH.h * YEAR.lamp, 0, YEAR.w, GLYPH.h, 2);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).fill(0).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(st), 2));
    g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(kind), 1));
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.positionNode = this.space.vertex(undefined, false, true, this.home);
    m.colorNode = Fn(() => {
      this.space.cutOff();
      const kind = attribute('kind', 'float');
      const isBand = step(0.5, kind);
      const isYear = step(1.5, kind);
      const p = uv().toVar();
      const cell = floor(p).toVar();
      const time = this.space.time;
      const digits = texture(this.board, cell.add(0.5).div(vec2(BOARD.w, BOARD.h))).level(0).r;
      const row = cell.y.add(0.5).add(mix(this.fresh.mul(BAND.h), float(BAND.h * 2), isYear));
      const words = texture(this.news, vec2(cell.x.add(floor(time.mul(11)).mul(isYear.oneMinus())).add(0.5).div(newsLong), row.div(BAND.h * 3))).level(0).r.mul(mix(float(1), this.fresh.mul(1.6).add(0.012), isYear));
      // a border of lamps chases round the board
      const edge = cell.x.min(cell.y).min(float(BOARD.w - 1).sub(cell.x)).min(float(BOARD.h - 1).sub(cell.y));
      const chase = step(0.5, fract(cell.x.add(cell.y).div(4).sub(time.mul(1.6).mul(this.calm.oneMinus())))).mul(step(edge, 0.5));
      const on = mix(digits.max(chase.mul(0.6)), words, isBand);
      const id = hash(cell.x.add(cell.y.mul(131)));
      const far = smoothstep(0.35, 1.1, fwidth(p.x).max(fwidth(p.y)));
      const bulb = mix(smoothstep(0.47, 0.26, length(fract(p).sub(0.5))), float(0.42), far);
      const heat = mix(vec3(1, 0.68, 0.36), vec3(1, 0.82, 0.58), this.fresh);
      const burnt = step(0.985, id).mul(0.85).oneMinus(); // there is always one that does not work
      return vec4(heat.mul(on).mul(bulb).mul(id.mul(0.4).add(0.8)).mul(burnt).mul(mix(float(15), float(8), isBand)).add(vec3(0.012, 0.011, 0.01).mul(bulb.mul(2).add(1))), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Cut crystal over electric light: every facet twinkles by itself. */
  private ball(): THREE.Mesh {
    const g = new THREE.IcosahedronGeometry(BALL.r, 3);
    const m = new THREE.MeshBasicNodeMaterial();
    m.positionNode = this.space.vertex((p) => p.add(vec3(0, this.height, TOWER.z)), false, true, this.home);
    m.colorNode = Fn(() => {
      this.space.cutOff();
      const n = attribute('normal', 'vec3');
      const id = hash(n.x.mul(311).add(n.y.mul(977)).add(n.z.mul(1543)).add(4000).floor()).toVar();
      const speed = mix(id.mul(4).add(1.5), float(0.5), this.calm);
      const twinkle = pow(sin(this.space.time.mul(speed).add(id.mul(80))).mul(0.5).add(0.5), 4);
      const warm = mix(vec3(1, 0.74, 0.44), mix(vec3(0.6, 0.8, 1), vec3(1, 0.5, 0.42), step(0.62, id)), step(0.4, id).mul(0.75));
      return vec4(warm.mul(twinkle.mul(this.fresh.mul(4).add(5)).add(this.fresh.mul(0.5).add(0.45))), 1);
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Snow in the air catches the light round the ball and the board. */
  private halo(): THREE.Mesh {
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('which', new THREE.InstancedBufferAttribute(new Float32Array([0, 1]), 1));
    const which = attribute('which', 'float');
    const m = new THREE.SpriteNodeMaterial(GLOW);
    m.fog = false;
    const spot = mix(vec3(0, this.height, TOWER.z), vec3(0, BOARD.y, TOWER.z + TOWER.d / 2 + 1.5), which).toVar();
    m.positionNode = Fn(() => this.space.bendPoint(spot))();
    m.scaleNode = vec2(mix(float(22), float(26), which));
    m.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      const glow = mix(float(0.0042).div(d.mul(d).add(0.006)).sub(0.0041), pow(clamp(d.oneMinus(), 0, 1), 2.4).mul(0.34), which).max(0);
      const colour = mix(mix(vec3(0.8, 0.88, 1), vec3(1, 0.8, 0.6), 0.45), vec3(1, 0.5, 0.18), which);
      const away = length(this.space.bendPoint(spot).sub(cameraPosition));
      const seen = exp(away.mul(-0.0052)).mul(smoothstep(4, 22, away)).mul(this.space.grown(this.home));
      return vec4(colour.mul(glow).mul(seen).mul(this.fresh.mul(0.9).add(1.3)).mul(smoothstep(1, 0.7, d)), 1);
    })();
    const s = new THREE.Mesh(g, m);
    (s as unknown as { count: number }).count = 2;
    s.frustumCulled = false;
    s.renderOrder = 6;
    return s;
  }

  /** @param left seconds until midnight, 0 = the new year; @param drop 0 = ball at the top, 1 = landed */
  update(left: number, drop: number, calm: boolean): void {
    this.height.value = this.ballAt.y = BALL.top + (BALL.bottom - BALL.top) * drop;
    this.calm.value = calm ? 1 : 0;
    this.fresh.value = left === 0 ? 1 : 0;
    if (left !== this.shown) this.show(left);
  }
  private show(left: number): void {
    this.shown = left;
    this.pixels.fill(0);
    const text = left === 0 ? String(this.year) : String(left);
    const scale = left === 0 ? 2 : 4;
    writeLamps(this.pixels, BOARD.w, BOARD.h, text, Math.round((BOARD.w - lampWidth(text, scale)) / 2), Math.round((BOARD.h - 7 * scale) / 2), scale);
    this.board.needsUpdate = true;
  }

  dispose(): void {
    this.board.dispose();
    this.news.dispose();
  }
}
