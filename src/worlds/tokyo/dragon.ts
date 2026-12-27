import * as THREE from 'three/webgpu';
import { clamp, damp, smoothstep } from '../../core/math';
import { type N, Fn, abs, attribute, cameraPosition, dot, float, min, mix, normalView, normalWorld, normalize, positionWorld, pow, select, sin, smoothstep as sstep, uniform, vec2, vec3 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import type { SoundCue } from '../types';
import type { Batch, Paint } from './batch';
import { foldStart, FOLDS, KIND, PaperDragon, RINGS, TIMES } from './paper';
import { dragonSize, dragonWay, flown, POSTER } from './plan';
import type { Prints, Sheet, Spot } from './prints';
import { DRAGON_LAMPS, type TokyoSpace } from './space';

/** Lies on the paper: a hair in front of it. */
const LIES = POSTER.z + 0.012;

/** The flat dragon, measured where its tail is at 0, 0. */
function flatBox(d: PaperDragon): THREE.Box2 {
  const box = new THREE.Box2();
  for (let i = 0; i < d.position.length; i += 3) box.expandByPoint(new THREE.Vector2(d.position[i], d.position[i + 1]));
  return box;
}

/**
 * The folded paper dragon: a drawing on a poster until the first stroke of the temple bell.
 * All corners are moved on the processor (paper.ts); this file gives them paper, light and sound.
 */
export class Dragon {
  readonly mesh: THREE.Mesh;
  /** seconds since the first stroke; below 0 it is still a drawing */
  time = -1;
  readonly head = new THREE.Vector3();
  /** middle of what you should look at, and how much it matters */
  readonly look = new THREE.Vector3();
  weight = 0;
  private readonly lit = uniform(0);
  private readonly loose = uniform(0);
  private heard = 0;
  /** metres it has hurried ahead of (or hung back from) its usual way, to stay in front of you */
  private extra = 0;
  private haste = 0;
  private flap = 0;

  static async create(space: TokyoSpace, breathe: () => Promise<void>): Promise<Dragon> {
    const middle = flatBox(new PaperDragon(null, [0, 0, 0])).getCenter(new THREE.Vector2());
    const start = new THREE.Vector3(POSTER.x - middle.x, POSTER.y - 0.06 - middle.y, LIES);
    await breathe();
    const way = dragonWay(start);
    await breathe();
    const paper = new PaperDragon(way, start.toArray());
    await breathe();
    return new Dragon(space, paper);
  }
  private constructor(private readonly space: TokyoSpace, private readonly paper: PaperDragon) {
    const g = new THREE.BufferGeometry();
    const p = this.paper;
    for (const [name, data] of [['position', p.position], ['normal', p.normal]] as const) g.setAttribute(name, new THREE.BufferAttribute(data, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('sheet', new THREE.BufferAttribute(p.sheet, 4));
    g.setAttribute('crease', new THREE.BufferAttribute(p.edge, 3));
    this.mesh = new THREE.Mesh(g, this.material());
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.reset();
  }

  /** Mulberry paper with a lamp in it: every facet is flat and shines through as much as it faces you. */
  private material(): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const { space, lit, loose } = this;
    const sheet = attribute('sheet', 'vec4');
    const kind = sheet.z;
    const is = (k: number): N => sstep(0.5, 0.4, abs(kind.sub(k)));
    const e = attribute('crease', 'vec3');
    const near = min(e.x, min(e.y, e.z));
    const at = sheet.xy;
    // long fibres in two directions, and specks of bark
    const fibres = pow(abs(noise(vec2(at.x.mul(0.42), at.y.mul(3.1))).g.sub(0.5)).mul(2), 0.6).mul(0.6).add(pow(abs(noise(vec2(at.x.mul(2.3).add(at.y), at.y.mul(0.37).sub(at.x.mul(0.6)))).r.sub(0.5)).mul(2), 0.7).mul(0.4)).toVar();
    const specks = sstep(0.86, 0.96, noise(at.mul(0.9)).b.mul(noise(at.mul(0.31)).r.add(0.45)));
    const crease = sstep(0.028, 0.006, near).toVar();
    // printed scales: rows of small arcs along the flanks
    const cell = vec2(at.x.mul(5.2), at.y.mul(6.4)).toVar();
    const row = cell.y.floor();
    const q = vec2(cell.x.add(row.mod(2).mul(0.5)).fract().sub(0.5), cell.y.fract());
    const arc = sstep(0.09, 0.02, abs(q.length().sub(0.52))).mul(is(KIND.body)).mul(0.62);
    const stripes = sstep(0.62, 0.8, sin(at.x.mul(15)).mul(0.5).add(0.5)).mul(is(KIND.belly)).mul(0.25);
    const cream = vec3(0.86, 0.79, 0.64);
    const red = vec3(0.68, 0.085, 0.045);
    const base = mix(mix(mix(cream, vec3(0.88, 0.68, 0.42), is(KIND.belly).mul(0.7)), red, is(KIND.red)), mix(red, vec3(0.84, 0.42, 0.12), sstep(0.2, 1.3, at.x)), is(KIND.tail));
    const ink = vec3(0.04, 0.03, 0.045);
    const colour = mix(mix(base, ink, arc.add(stripes).min(0.7)), ink, is(KIND.ink)).mul(fibres.mul(0.3).add(0.72)).mul(specks.mul(-0.35).add(1)).toVar();
    // the printed drawing keeps its creases faint until the paper has moved
    const line = crease.mul(mix(float(0.35), float(0.62), loose));
    const albedo = colour.mul(line.mul(0.72).oneMinus());
    m.lightsNode = space.lightsNode;
    m.colorNode = albedo;
    m.roughnessNode = float(0.92);
    m.emissiveNode = Fn(() => {
      const v = normalize(cameraPosition.sub(positionWorld));
      const n = select(dot(normalWorld, v).lessThan(0), normalWorld.negate(), normalWorld).toVar();
      const facing = abs(normalView.z);
      // the lamp inside: strongest through the middle of the body, weak where paper lies double
      const flicker = noise(vec2(sheet.w.mul(1.7).sub(space.time.mul(0.12)), space.time.mul(0.07))).r.mul(0.5).add(0.72);
      const hollow = is(KIND.red).add(is(KIND.tail)).min(1);
      const through = facing.pow(1.7).mul(0.85).add(0.2).mul(mix(float(1), float(0.62), hollow)).mul(flicker);
      // the lamp hangs in the middle: pale gold where you look straight through one sheet, ember red where sheets lie at an angle
      const core = mix(vec3(1, 0.4, 0.12), vec3(1, 0.76, 0.42), sstep(0.25, 0.95, facing));
      const close = sstep(34, 7, cameraPosition.sub(positionWorld).length()).mul(0.35).add(1);
      const glow = colour.mul(core).mul(close).mul(through).mul(fibres.mul(0.34).add(0.78)).mul(crease.mul(-0.72).add(1)).mul(lit).mul(is(KIND.belly).mul(0.9).add(2.8))
        // on the board it is lit like the print round it
        .add(albedo.mul(loose.oneMinus().mul(0.5)));
      return space.warm(positionWorld, n, albedo).mul(0.9).add(glow);
    })();
    return m;
  }

  reset(): void {
    this.time = -1;
    this.heard = this.extra = this.haste = 0;
    this.weight = 0;
    this.lit.value = this.loose.value = 0;
    this.pose();
    for (let i = 0; i < DRAGON_LAMPS; i++) (this.space.dragon.array[i] as THREE.Vector4).set(0, -500, 0, 0);
  }
  get flying(): boolean {
    return this.time > TIMES.fly;
  }
  /** The first stroke of the bell. */
  wake(): void {
    if (this.time < 0) this.time = 0;
  }

  private pose(): void {
    const t = Math.max(this.time, 0);
    this.paper.pose(t, dragonSize(t), flown(t - TIMES.fly) + this.extra, t);
    for (const name of ['position', 'normal'] as const) this.mesh.geometry.attributes[name]!.needsUpdate = true;
    this.head.fromArray(this.paper.head);
  }

  update(dt: number, calm: boolean, eye: THREE.Vector3, cue?: SoundCue): void {
    if (this.time < 0) return;
    const before = this.time;
    this.time += dt;
    const t = this.time;
    // it keeps the visitor company down the street: hurries when it is behind, takes its time when far ahead
    const lead = eye.z - this.head.z;
    const street = smoothstep(8, 9.5, t) * smoothstep(-186, -172, this.head.z);
    const late = eye.z < -192 && this.head.x > -20 ? 1 : 0;
    const want = late ? 1.6 : street * (1.5 * smoothstep(20, 6, lead) - 0.5 * smoothstep(26, 44, lead));
    this.haste = damp(this.haste, want, 2.2, dt);
    this.extra += this.haste * 8.4 * dt;
    if (dt > 0) this.pose();
    this.loose.value = smoothstep(TIMES.lift, TIMES.lift + 0.8, t);
    // every crease that opens lets a little more light into the paper
    const glow = 0.42 * smoothstep(TIMES.lift, TIMES.open, t) + 0.58 * smoothstep(TIMES.open - 0.2, TIMES.open + 1.6, t);
    this.lit.value = damp(this.lit.value as number, glow * (calm ? 0.9 : 1), 4, dt);
    // sound: the paper comes loose, every crease snaps, the body fills, the flaps open
    const beats = [TIMES.lift, ...Array.from({ length: FOLDS }, (_, i) => foldStart(FOLDS - 1 - i) + 0.12), TIMES.open, TIMES.flaps, TIMES.flaps + 0.4, TIMES.flaps + 0.9, TIMES.flaps + 1.4];
    while (this.heard < beats.length && t > beats[this.heard]!) {
      if (before < beats[this.heard]! + 0.3) cue?.(this.heard === 0 ? 'paperlift' : 'crease', this.head.clone(), this.heard === 0 ? 0.7 : 0.6 + this.heard * 0.05);
      this.heard++;
    }
    if (t > TIMES.done && t - this.flap > 1.7) {
      this.flap = t;
      cue?.('paperfly', this.head.clone(), 0.55);
    }
    const spine = this.paper.spine;
    for (let i = 0; i < DRAGON_LAMPS; i++) {
      const [x, y, z] = spine[Math.round(((i + 0.75) / DRAGON_LAMPS) * (RINGS - 1))]!.at;
      (this.space.dragon.array[i] as THREE.Vector4).set(x, y, z, glow * (4 + 48 * smoothstep(5, 10, t)));
    }
    const mid = spine[Math.floor(RINGS * 0.55)]!.at;
    this.look.set((this.head.x + mid[0]) / 2, (this.head.y + mid[1]) / 2, (this.head.z + mid[2]) / 2);
    this.weight = smoothstep(0, 1, t) * (1 - 0.5 * smoothstep(20, 25, t)) * clamp((70 - t) / 12);
  }
  dispose(): void {
    this.mesh.geometry.dispose();
  }
}

/** The notice board under its little roof. */
export function noticeBoard(b: Batch, p: Prints, spot: Spot): void {
  const { x, y, z, width, height } = POSTER;
  const wood: Paint = { c: 0x4a3122, rough: 0.8 };
  for (const s of [-1, 1]) b.box(wood, 0.12, 3.75, 0.12, x + s * (width / 2 + 0.13), 0, z - 0.06);
  b.box(wood, width + 0.3, height + 0.14, 0.05, x, y - height / 2 - 0.07, z - 0.06);
  b.box(wood, width + 0.5, 0.1, 0.1, x, y + height / 2 + 0.07, z - 0.04);
  for (const s of [1, -1]) b.quad([x - width / 2 - 0.4, 3.66, z - 0.06 + s * 0.42], [x + width / 2 + 0.4, 3.66, z - 0.06 + s * 0.42], [x + width / 2 + 0.4, 3.98, z - 0.06], [x - width / 2 - 0.4, 3.98, z - 0.06]);
  b.box(wood, width + 0.9, 0.08, 0.12, x, 3.95, z - 0.06);
  // a small lamp under the roof
  b.box({ c: 0xffe2b0, glow: 0xffd9a0, power: 3 }, width * 0.8, 0.03, 0.05, x, 3.6, z + 0.2);
  p.sign(spot, width, height, x, y, z, 0, 0.42);
}
/** The poster as it is without the dragon: a blank in its shape. */
export function poster(sheet: Sheet, write: (g: CanvasRenderingContext2D, w: number, h: number) => void): Spot {
  const { width, height } = POSTER;
  const d = new PaperDragon(null, [0, 0, 0]);
  const box = flatBox(d);
  const c = box.getCenter(new THREE.Vector2());
  return sheet.add(520, Math.round((520 * height) / width), (g, w, h) => {
    write(g, w, h);
    const k = w / width;
    // bare paper where the drawing was, with the faint marks of the folds
    const outline = (grow: number, style: string): void => {
      g.fillStyle = g.strokeStyle = style;
      g.lineJoin = 'round';
      g.lineWidth = grow;
      for (let i = 0; i < d.triangles; i++) {
        g.beginPath();
        for (let v = 0; v < 3; v++) g.lineTo(w / 2 + (d.position[i * 9 + v * 3]! - c.x) * k, h / 2 + 0.06 * k - (d.position[i * 9 + v * 3 + 1]! - c.y) * k);
        g.closePath();
        g.fill();
        g.stroke();
      }
    };
    outline(9, '#14182b');
    outline(4, '#efe6d0');
    g.strokeStyle = 'rgba(120,100,70,.3)';
    g.lineWidth = 0.8;
    for (let i = 0; i < d.triangles; i += 3) {
      g.beginPath();
      for (let v = 0; v < 3; v++) g.lineTo(w / 2 + (d.position[i * 9 + v * 3]! - c.x) * k, h / 2 + 0.06 * k - (d.position[i * 9 + v * 3 + 1]! - c.y) * k);
      g.stroke();
    }
  });
}
/** What is printed on the poster round the dragon: night sky, snow, waves of cloud, and its title. */
export function posterPrint(g: CanvasRenderingContext2D, w: number, h: number, letters: (text: string, x: number, y: number, size: number, ink: string, down?: boolean) => void): void {
  g.fillStyle = '#e9dfc6';
  g.fillRect(0, 0, w, h);
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#1b2547');
  sky.addColorStop(0.72, '#2f4f7e');
  sky.addColorStop(1, '#88a3b4');
  g.fillStyle = sky;
  g.fillRect(16, 16, w - 32, h - 32);
  g.save();
  g.beginPath();
  g.rect(16, 16, w - 32, h - 32);
  g.clip();
  // clouds as bands with round ends, the way old prints draw them
  for (const [x, y, l, c] of [[-20, 0.2, 150, '#54709a'], [340, 0.34, 240, '#4a6793'], [-30, 0.66, 170, '#7793ad'], [330, 0.74, 260, '#86a0b2'], [60, 0.95, 460, '#a9bcc0']] as const) {
    g.fillStyle = c;
    for (const [dx, dy] of [[0, 0], [28, 15], [-22, 29]] as const) {
      g.beginPath();
      g.roundRect(x + dx, h * y + dy, l, 15, 8);
      g.fill();
    }
  }
  g.fillStyle = '#f3eedf';
  let s = 91;
  for (let i = 0; i < 120; i++) {
    s = (s * 16807) % 2147483647;
    const u = s / 2147483647;
    s = (s * 16807) % 2147483647;
    g.beginPath();
    g.arc(16 + u * (w - 32), 16 + (s / 2147483647) * (h - 32), 1.2 + (i % 4) * 0.7, 0, 7);
    g.fill();
  }
  g.restore();
  g.fillStyle = '#b3241a';
  g.fillRect(w - 86, 34, 54, 128);
  letters('初夢', w - 59, 98, 44, '#f6ecd8', true);
}
