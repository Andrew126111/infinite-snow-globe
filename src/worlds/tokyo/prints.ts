import * as THREE from 'three/webgpu';
import { type N, Fn, abs, attribute, cos, exp, float, length, max, mix, positionLocal, positionWorld, sin, smoothstep, texture, uniformArray, uv, vec2, vec3 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import type { TokyoSpace } from './space';

/** A place on the big sheet: left, bottom, right, top in 0..1. */
export type Spot = readonly [number, number, number, number];
/** Heavy brush and book faces that come with common systems. The letters are drawn, never shipped. */
const BRUSH = '"Toppan Bunkyu Midashi Mincho","Hiragino Mincho ProN W6","Hiragino Mincho ProN","Yu Mincho Demibold","Yu Mincho","Noto Serif CJK JP","Noto Serif JP",serif';
const PLAIN = '"Hiragino Maru Gothic ProN","Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans CJK JP","Noto Sans JP",sans-serif';
type Ctx = CanvasRenderingContext2D;

const SIZE = 4096;
const TALL = 2560;
/** One big picture with everything that is written or painted here, filled from top to bottom. */
export class Sheet {
  readonly canvas = Object.assign(document.createElement('canvas'), { width: SIZE, height: TALL });
  private readonly g = this.canvas.getContext('2d')!;
  private x = 0;
  private y = 0;
  private row = 0;

  add(w: number, h: number, draw: (g: Ctx, w: number, h: number) => void): Spot {
    if (this.x + w > SIZE) [this.x, this.y, this.row] = [0, this.y + this.row + 4, 0];
    if (this.y + h > TALL) throw new Error('the sheet of signs is full');
    const { g, x, y } = this;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    draw(g, w, h);
    g.restore();
    this.x += w + 4;
    this.row = Math.max(this.row, h);
    // half a pixel inside, so neighbours never shine through
    return [(x + 1) / SIZE, 1 - (y + h - 1) / TALL, (x + w - 1) / SIZE, 1 - (y + 1) / TALL];
  }
}
interface Write { ink: string; size: number; line?: string; wide?: number; font?: 'brush' | 'plain'; bold?: number }
/** Writes letters one by one: across, or from top to bottom. `at` is the middle. */
export function write(g: Ctx, text: string, x: number, y: number, o: Write & { down?: boolean; step?: number }): void {
  const letters = Array.from(text);
  g.font = `${o.font === 'plain' ? 700 : 600} ${o.size}px ${o.font === 'plain' ? PLAIN : BRUSH}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const step = o.step ?? o.size * 1.04;
  letters.forEach((c, i) => {
    const d = (i - (letters.length - 1) / 2) * step;
    const [px, py] = o.down ? [x, y + d] : [x + d, y];
    if (o.line) {
      g.strokeStyle = o.line;
      g.lineWidth = (o.wide ?? 8) + (o.bold ?? 0);
      g.strokeText(c, px, py);
    }
    g.fillStyle = o.ink;
    if (o.bold) {
      g.strokeStyle = o.ink;
      g.lineWidth = o.bold;
      g.strokeText(c, px, py);
    }
    g.fillText(c, px, py);
  });
}

/** Everything printed: signs, lanterns, curtains, plaques. One material, one draw call. */
export class Prints {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly st: number[] = [];
  private readonly lit: number[] = [];
  private readonly hang: number[] = [];

  /** @param lit how brightly it glows from inside @param pivot where it hangs, with the amount it may swing */
  add(geo: THREE.BufferGeometry, spot: Spot, lit: number | ((y: number) => number), at: THREE.Matrix4, pivot: readonly [number, number, number, number] = [0, 0, 0, 0]): void {
    const flat = geo.index ? geo.toNonIndexed() : geo;
    const p = flat.attributes.position!, n = flat.attributes.normal!, t = flat.attributes.uv!;
    const nm = new THREE.Matrix3().getNormalMatrix(at);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const y = v.y;
      this.pos.push(...v.applyMatrix4(at).toArray());
      this.nor.push(...v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray());
      this.st.push(spot[0] + (spot[2] - spot[0]) * t.getX(i), spot[1] + (spot[3] - spot[1]) * t.getY(i));
      this.lit.push(typeof lit === 'number' ? lit : lit(y));
      this.hang.push(...pivot);
    }
  }
  /** A flat sign, w by h, facing +z before it is turned. */
  sign(spot: Spot, w: number, h: number, x: number, y: number, z: number, turn: number, lit: number, tilt = 0, swing = 0): void {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, turn, 0, 'YXZ')).setPosition(x, y, z);
    this.add(new THREE.PlaneGeometry(w, h, 1, swing ? 3 : 1), spot, lit, m, [x, y + h / 2, z, swing]);
  }
  /** A paper lantern: ribs all the way round, narrower at both ends. */
  lantern(spot: Spot, r: number, h: number, x: number, y: number, z: number, turn: number, lit: number, o: { ribs?: number; sides?: number; round?: number; swing?: number; cord?: number } = {}): void {
    const { ribs = 10, sides = 16, round = 0.42, swing = 1, cord = 0.12 } = o;
    const points: THREE.Vector2[] = [];
    for (let i = 0; i <= ribs * 2; i++) {
      const v = i / (ribs * 2);
      const belly = (1 - Math.abs(v * 2 - 1) ** 3.2) ** 0.5;
      const pleat = i % 2 ? 1 : 0.972;
      points.push(new THREE.Vector2(r * (1 - round + round * belly) * pleat, (v - 0.5) * h));
    }
    const geo = new THREE.LatheGeometry(points, sides);
    // lathe pictures begin at +z; turn them so the middle of the picture faces +z
    geo.rotateY(Math.PI);
    const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
    this.add(geo, spot, (py) => lit * (0.62 + 0.5 * Math.exp(-(((py / h) * 2.6) ** 2))), m, [x, y + h / 2 + cord, z, swing]);
  }

  async mesh(space: TokyoSpace, map: THREE.Texture, touches: N, breathe: () => Promise<void>): Promise<THREE.Mesh> {
    const g = new THREE.BufferGeometry();
    const set = (name: string, a: number[], k: number): void => void g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), k));
    for (const [name, a, k] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.st, 2], ['lit', this.lit, 1], ['hang', this.hang, 4]] as const) { set(name, a, k); await breathe(); }
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const hang = attribute('hang', 'vec4');
    m.positionNode = Fn(() => {
      const p = positionLocal.toVar();
      const seed = hang.x.mul(1.7).add(hang.z.mul(2.3));
      const breeze = sin(space.time.mul(1.1).add(seed)).mul(0.022).add(sin(space.time.mul(0.37).add(hang.z.mul(0.3))).mul(0.02)).mul(space.storm.mul(2).add(1));
      const pushed = touched(hang.xyz, touches, true);
      const a = breeze.add(pushed.x).mul(hang.w);
      const b = sin(space.time.mul(0.9).add(seed.mul(2.1))).mul(0.015).add(pushed.y).mul(hang.w);
      const down = p.sub(hang.xyz).toVar();
      // small turns around the hook, first one way and then the other
      down.assign(vec3(down.x.mul(cos(a)).sub(down.y.mul(sin(a))), down.x.mul(sin(a)).add(down.y.mul(cos(a))), down.z));
      down.assign(vec3(down.x, down.y.mul(cos(b)).sub(down.z.mul(sin(b))), down.y.mul(sin(b)).add(down.z.mul(cos(b)))));
      return mix(p, hang.xyz.add(down), hang.w.min(1).ceil());
    })();
    const c = texture(map, uv()).rgb.toVar();
    const flicker = noise(vec2(hang.x.mul(0.37).add(space.time.mul(0.045)), hang.z.mul(0.19))).r.sub(0.5).mul(0.3).mul(space.calm.oneMinus()).add(1);
    const bright = Fn(() => touched(hang.xyz, touches, false).x)().mul(hang.w);
    const paper = noise(positionWorld.xy.mul(1.9).add(positionWorld.zx.mul(1.3))).g.mul(0.35).add(0.82);
    const lit = attribute('lit', 'float');
    space.finish(m, { albedo: c.mul(paper).mul(0.8), rough: float(0.78), extra: c.mul(lit).mul(mix(float(1), flicker, hang.w.min(1))).mul(bright.mul(0.9).add(1)).mul(vec3(1, 0.88, 0.68)).mul(paper) });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    return mesh;
  }
}

/** The last few things that were touched: place, and seconds since then in w. */
export const TOUCHES = 4;
export const makeTouches = (): N => uniformArray(Array.from({ length: TOUCHES }, () => new THREE.Vector4(0, -99, 0, 99)));
/** How strongly a touch near by still moves (two directions) or lights a thing at `at`. */
export function touched(at: N, touches: N, swing: boolean): N {
  const sum = vec2(0).toVar();
  for (let i = 0; i < TOUCHES; i++) {
    const t = touches.element(i);
    const d = length(at.sub(t.xyz));
    // the push runs along the row to the neighbours
    const age = max(t.w.sub(d.mul(0.16)), 0);
    const near = exp(d.mul(d).mul(-0.32));
    if (swing) sum.addAssign(vec2(sin(age.mul(4.6)), cos(age.mul(4.1)).mul(0.5).mul(smoothstep(0, 0.4, age))).mul(near).mul(exp(age.mul(-0.55))).mul(0.42));
    else sum.addAssign(vec2(near.mul(smoothstep(0, 0.25, age)).mul(exp(age.mul(-0.32))), 0));
  }
  return sum;
}
/** Things that are lit only on one side of the street use this. */
export const facing = (n: N): N => abs(n);
