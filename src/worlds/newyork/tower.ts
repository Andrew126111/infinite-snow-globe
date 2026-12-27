import * as THREE from 'three/webgpu';
import { breathe } from '../../core/slices';
import {
  type N, Fn, attribute, cameraPosition, clamp, exp, float, floor, fract, fwidth, hash, length, mix, pow, sin, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4,
} from '../../core/tsl';
import { GLOW } from '../../materials/glow';
import { GLYPH, lampWidth, writeLamps } from './font';
import { Kit, type Paint } from './kit';
import { TIMES } from './plan';
import type { SquareSpace } from './space';

type V3 = [number, number, number];
const MID = (TIMES.front + TIMES.back) / 2;
/** 12.5 feet across, as the real one has been since 2025 */
const BALL = { r: 1.9, top: TIMES.mast - 3, bottom: TIMES.roof + 6.2 } as const;
/** the countdown board, in lamps */
const BOARD = { w: 62, h: 34, lamp: 0.138, y: 22.6 } as const;
const YEAR_Z = TIMES.front + 0.6;
/** the news band that runs round the tower */
const BAND = { h: 7, lamp: 0.2, y: TIMES.base + 0.35 } as const;
/** the year on the roof, seven feet high, dark until midnight */
const YEAR = { w: lampWidth('2027'), lamp: 0.36, y: TIMES.roof + 1 } as const;

/**
 * One Times Square: a slim tower on a plot like a wedge, almost without windows, because its front
 * is one stack of screens (see screens.ts). On the roof stand the year and a tall mast with the ball.
 */
export async function buildTower(space: SquareSpace): Promise<THREE.Group> {
  const kit = new Kit();
  const dark: Paint = { color: 0x1b1d20, rough: 0.5, snow: 0.8 };
  const panel: Paint = { color: 0x35383c, rough: 0.55, snow: 0.8 };
  const steel: Paint = { color: 0x7d8287, rough: 0.35, snow: 0.7 };
  const half = (z: number): number => (TIMES.w + ((TIMES.wBack - TIMES.w) * (TIMES.front - z)) / (TIMES.front - TIMES.back)) / 2;
  const slab = (paint: Paint, y0: number, y1: number, more: number, rows: number): void => {
    const g = new THREE.BoxGeometry(1, 1, 1, 2, rows, 4);
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const z = MID + p.getZ(i) * (TIMES.front - TIMES.back + more * 2);
      p.setXYZ(i, p.getX(i) * 2 * (half(z) + more), y0 + (p.getY(i) + 0.5) * (y1 - y0), z);
    }
    g.computeVertexNormals();
    kit.add(g, paint);
  };
  slab(panel, 0, TIMES.roof, 0, 16);
  slab(dark, TIMES.base, TIMES.band, 0.35, 1);
  slab(dark, TIMES.roof - 1, TIMES.roof + 0.7, 0.3, 1);
  for (const y of [25.9, 43.9, 49.7, 66.3]) slab(dark, y - 0.25, y + 0.25, 0.25, 1);
  await breathe();
  // shop windows at the foot
  for (let i = 0; i < 3; i++) kit.box({ color: 0xffffff, glow: 0xffe9cc, power: 1.1 }, 2.4, 6.6, 0.1, -2.9 + i * 2.9, 4, TIMES.front + 0.04);
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
    const z = TIMES.front - 3 - i * 3.9;
    kit.box({ color: 0xffffff, glow: i % 3 ? 0xffe2bd : 0xd8e8ff, power: 0.9 }, 0.1, 6.4, 2.9, s * (half(z) + 0.02), 3.9, z);
  }
  // window rows on the flanks above and behind the screens
  for (const s of [-1, 1]) for (let j = 0; j < 16; j++) for (let i = 0; i < 5; i++) {
    const [z, y] = [TIMES.front - 17 - i * 2.8, 17 + j * 3.8];
    const lit = (i * 7 + j * 11 + s) % 5 < 2;
    kit.box(lit ? { color: 0x222222, glow: 0xffdfae, power: 0.5 } : { color: 0x07090c, rough: 0.08 }, 0.08, 2.1, 1.7, s * (half(z) + 0.02), y, z);
  }
  await breathe();
  // frame of the countdown
  const [bw, bh] = [(BOARD.w * BOARD.lamp) / 2, (BOARD.h * BOARD.lamp) / 2];
  kit.box(dark, bw * 2 + 0.3, bh * 2 + 0.3, 0.42, 0, BOARD.y, TIMES.front + 0.25);
  // feet and rails for the big figures
  const yw = (YEAR.w * YEAR.lamp) / 2;
  for (const y of [YEAR.y - 0.1, YEAR.y + GLYPH.h * YEAR.lamp + 0.1]) kit.box(steel, yw * 2 + 0.4, 0.12, 0.12, 0, y, YEAR_Z - 0.18);
  for (let i = 0; i <= 6; i++) kit.bar(steel, [-yw + (i / 6) * yw * 2, TIMES.roof, YEAR_Z - 0.18], [-yw + (i / 6) * yw * 2, YEAR.y + GLYPH.h * YEAR.lamp, YEAR_Z - 0.18], 0.06);
  // the mast, a lattice that gets thinner, with rings and stays
  const top = TIMES.mast;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    kit.bar(steel, [x * 0.55, TIMES.roof, MID + z * 0.55], [x * 0.16, top, MID + z * 0.16], 0.07);
    kit.bar(steel, [x * 4, TIMES.roof + 0.6, MID + z * 5], [0, TIMES.roof + 13, MID], 0.035);
  }
  for (let y = TIMES.roof + 1; y < top; y += 1.6) {
    const r = 0.55 - (0.39 * (y - TIMES.roof)) / (top - TIMES.roof);
    kit.box(steel, r * 2, 0.06, 0.06, 0, y, MID + r).box(steel, r * 2, 0.06, 0.06, 0, y, MID - r).box(steel, 0.06, 0.06, r * 2, r, y, MID).box(steel, 0.06, 0.06, r * 2, -r, y, MID);
  }
  kit.add(new THREE.CylinderGeometry(2.6, 3, 0.7, 24), dark, 0, BALL.bottom - BALL.r - 0.5, MID);
  return kit.build(space, true, undefined);
}

/** Lamps, board, ball: the part of the tower that shines and changes. */
export class TowerLights {
  readonly group = new THREE.Group();
  /** street metres, unfolded */
  readonly ballAt = new THREE.Vector3(0, BALL.top, MID);
  private readonly pixels = new Uint8Array(BOARD.w * BOARD.h);
  private readonly board: THREE.DataTexture;
  private readonly news: THREE.DataTexture;
  private readonly height = uniform(BALL.top);
  /** 0 = the old year, 1 = the new one */
  private readonly fresh = uniform(0);
  private readonly calm = uniform(0);
  private shown = -1;

  constructor(private readonly space: SquareSpace, private readonly year: number) {
    const lampMap = (data: Uint8Array, w: number, h: number): THREE.DataTexture => {
      const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, w, h, THREE.RedFormat, THREE.UnsignedByteType);
      t.wrapS = THREE.RepeatWrapping;
      t.needsUpdate = true;
      return t;
    };
    this.board = lampMap(this.pixels, BOARD.w, BOARD.h);
    // two lines of news: the lower one for the old year, the upper one for the new
    const before = `ONE MINUTE LEFT OF ${year - 1} * SNOW TILL MORNING * MIND THE GAP * LOST, ONE RED UMBRELLA * STAND CLOSE TO SOMEONE * `;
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
    return float(-TIMES.front);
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
    const front = TIMES.front;
    const bw = BOARD.w * BOARD.lamp;
    const bh = BOARD.h * BOARD.lamp;
    quad([-bw / 2, BOARD.y - bh / 2, front + 0.51], [1, 0, 0], bw, bh, 0, BOARD.w, BOARD.h, 0);
    const out = 0.43;
    const u = (m: number): number => m / BAND.lamp;
    const bandH = BAND.h * BAND.lamp;
    const [near, far] = [TIMES.w / 2 + out, TIMES.wBack / 2 + out];
    const deep = TIMES.front - TIMES.back;
    const long = Math.hypot(deep, far - near);
    const wide = near * 2;
    const flank: V3 = [(near - far) / long, 0, deep / long];
    quad([-far, BAND.y, front + out - deep], flank, long, bandH, 0, u(long), BAND.h, 1);
    quad([-near, BAND.y, front + out], [1, 0, 0], wide, bandH, u(long), u(long + wide), BAND.h, 1);
    quad([near, BAND.y, front + out], [-flank[0], 0, -flank[2]], long, bandH, u(long + wide), u(long * 2 + wide), BAND.h, 1);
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
    m.positionNode = this.space.vertex((p) => p.add(vec3(0, this.height, MID)), false, true, this.home);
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
    const spot = mix(vec3(0, this.height, MID), vec3(0, BOARD.y, TIMES.front + 1.5), which).toVar();
    m.positionNode = Fn(() => this.space.bendPoint(spot))();
    m.scaleNode = vec2(mix(float(34), float(24), which));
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
