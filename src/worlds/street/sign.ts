import * as THREE from 'three/webgpu';
import { clamp } from '../../core/math';
import { breathe } from '../../core/slices';
import { type N, Discard, Fn, abs, attribute, cos, float, length, max, mix, positionLocal, pow, sin, smoothstep, step, texture, uniform, uniformArray, uv, vec2, vec3, vec4 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import { STREET, type StreetSpace } from './space';

/** At most this many lines hang in the street. */
export const MAX_LINES = 6;
const PX = 96; // letter size on the canvas
const METRE = 1.25 / PX; // and in the street
const FIRST_Z = -3;
const GAP = 7.4;

/** Metres before a line where it lets go: near enough to have been read, far enough to still be in view. */
const CRUMBLE_AT = 17;

/** Breaks a message into short lines, keeping words whole where they fit. */
export function breakLines(message: string, max = MAX_LINES): string[] {
  const words = message.split(' ').filter(Boolean);
  for (let width = 11; ; width++) {
    const lines: string[] = [];
    for (const w of words.flatMap((x) => chunk(x, Math.max(width, 14)))) {
      const last = lines[lines.length - 1];
      if (last !== undefined && Array.from(`${last} ${w}`).length <= width) lines[lines.length - 1] = `${last} ${w}`;
      else lines.push(w);
    }
    if (lines.length <= max || width > 90) return lines.slice(0, max);
  }
}
function chunk(word: string, n: number): string[] {
  const letters = Array.from(word);
  return Array.from({ length: Math.ceil(letters.length / n) }, (_, i) => letters.slice(i * n, i * n + n).join(''));
}

/**
 * Someone's words, hung across the street as old fairground letters: steel boxes set with bulbs.
 *
 * Each line comes apart as you reach it. A bulb lets go, dims from lamp-warm to snow-white, and the
 * wind takes it like any other flake; go back and the letters gather again.
 * The text is only ever drawn onto a canvas, so nothing in a link can become code or markup.
 */
export class Signs {
  readonly group = new THREE.Group();
  onCrumble: (at: THREE.Vector3) => void = () => {};
  private readonly state = uniformArray(new Array<number>(MAX_LINES).fill(0));
  private readonly progress: number[] = [];
  private readonly spots: THREE.Vector3[] = [];
  private readonly power = uniform(1);
  private readonly textures: THREE.Texture[] = [];

  /** @param size of the letters, 1 = right for an ordinary street
   *  @param slope metres each line hangs lower than the one before, so they read from top to bottom when seen from above */
  constructor(private readonly space: StreetSpace, message: string, height: number, slope = 0, private readonly size = 1) {
    const bulbs: number[] = [];
    breakLines(message).forEach((text, i) => this.hang(text, i, height - i * slope, bulbs));
    if (bulbs.length) this.group.add(this.lamps(new Float32Array(bulbs)));
  }
  /** The same, with a pause after every line. */
  static async create(space: StreetSpace, message: string, height: number, slope = 0, size = 1): Promise<Signs> {
    const signs = new Signs(space, '', height, 0, size);
    const bulbs: number[] = [];
    for (const [i, text] of breakLines(message).entries()) {
      signs.hang(text, i, height - i * slope, bulbs);
      await breathe();
    }
    if (bulbs.length) signs.group.add(signs.lamps(new Float32Array(bulbs)));
    return signs;
  }

  private hang(text: string, i: number, height: number, bulbs: number[]): void {
    const at = new THREE.Vector3(i % 2 ? 0.25 : -0.25, Math.max(3.4, height) + (i % 3) * 0.12, FIRST_Z - i * GAP);
    this.progress.push(0);
    this.spots.push(at);
    const drawn = this.draw(text);
    const scale = Math.min(1, (STREET.front * 2 - 2.6) / (drawn.width * METRE * this.size)) * METRE * this.size;
    for (const [x, y] of drawn.bulbs) bulbs.push(at.x + (x - drawn.width / 2) * scale, at.y + (drawn.height / 2 - y) * scale, at.z + 0.1, i);
    this.group.add(this.board(drawn, at, scale, i), this.cables(at, drawn.height * scale));
  }

  private draw(text: string): { canvas: HTMLCanvasElement; width: number; height: number; bulbs: [number, number][] } {
    const font = `800 ${PX}px "Avenir Next", Futura, "Trebuchet MS", system-ui, sans-serif`;
    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    const spaced = 'letterSpacing' in g;
    const setup = (): void => {
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (spaced) g.letterSpacing = '7px';
    };
    setup();
    const width = Math.ceil(g.measureText(text).width) + 48;
    const height = Math.ceil(PX * 1.55);
    canvas.width = width;
    canvas.height = height;
    setup();
    // plain letters first, to find out where bulbs go
    g.fillStyle = '#fff';
    g.fillText(text, width / 2, height / 2);
    const ink = g.getImageData(0, 0, width, height).data;
    const solid = (x: number, y: number): boolean => (ink[(Math.round(y) * width + Math.round(x)) * 4 + 3] ?? 0) > 150;
    const bulbs: [number, number][] = [];
    const step = 8.5;
    for (let y = 4; y < height - 4; y += step)
      for (let x = 4; x < width - 4; x += step) {
        // stay off the edge of the stroke
        if (solid(x, y) && [[-4, 0], [4, 0], [0, -4], [0, 4]].filter(([a, b]) => solid(x + a!, y + b!)).length >= 3) bulbs.push([x, y]);
      }
    // red: face of the letter, green: light spilling from the bulbs, alpha: the steel box around it
    g.clearRect(0, 0, width, height);
    g.lineJoin = 'round';
    g.lineWidth = 11;
    g.strokeStyle = g.fillStyle = 'rgb(0,60,0)';
    g.strokeText(text, width / 2, height / 2);
    g.fillStyle = 'rgb(255,190,0)';
    g.fillText(text, width / 2, height / 2);
    return { canvas, width, height, bulbs };
  }

  private board(d: { canvas: HTMLCanvasElement; width: number; height: number }, at: THREE.Vector3, scale: number, line: number): THREE.Mesh {
    const map = new THREE.CanvasTexture(d.canvas);
    map.anisotropy = 8;
    this.textures.push(map);
    // a few sheets close together give the letters real depth
    const sheets = 5;
    const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(d.width * scale, d.height * scale) as unknown as THREE.InstancedBufferGeometry);
    geo.setAttribute('sheet', new THREE.InstancedBufferAttribute(Float32Array.from({ length: sheets }, (_, i) => i / (sheets - 1)), 1));
    geo.instanceCount = sheets;
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const t = texture(map, uv());
    const sheet = attribute('sheet', 'float');
    const front = step(0.9, sheet);
    const rust = noise(uv().mul(vec2(2, 0.5)).add(line * 0.3)).g;
    m.positionNode = positionLocal.add(vec3(at.x, at.y, float(at.z).add(sheet.mul(0.09)).sub(0.01)));
    m.colorNode = Fn(() => {
      Discard(t.a.lessThan(0.5));
      const gone = this.state.element(line);
      Discard(noise(uv().mul(vec2(3, 0.9)).add(line * 0.17)).g.mul(0.8).add(uv().x.mul(0.35)).lessThan(gone.mul(1.5).sub(0.15)));
      return vec4(mix(vec3(0.05, 0.052, 0.055), vec3(0.42, 0.05, 0.035), t.r.mul(front)).mul(rust.mul(0.7).add(0.6)), 1);
    })();
    m.roughnessNode = rust.mul(0.4).add(0.4);
    m.metalnessNode = float(0.2);
    m.emissiveNode = this.glow().mul(t.g.mul(front).mul(0.34).add(0.01)).mul(this.state.element(line).oneMinus());
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    return mesh;
  }

  private glow(): N {
    return (this.space.sea ? vec3(0.42, 1, 0.72) : vec3(1, 0.56, 0.22)).mul(this.power);
  }

  private lamps(data: Float32Array): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('bulb', new THREE.InstancedBufferAttribute(data, 4));
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    const b = attribute('bulb', 'vec4');
    const sea = this.space.sea;
    const r = (k: number): N => noise(vec2(b.x.mul(3.17).add(b.w.mul(0.31)).add(k), b.y.mul(5.31).add(k * 0.7))).b;
    const r1 = r(0.13);
    const r2 = r(0.57);
    const r3 = r(0.81);
    const gone = this.state.element(b.w.toInt());
    // bulbs let go one after another, from left to right with some disorder
    const age = max(gone.mul(6.5).sub(b.x.div(STREET.front).add(1).mul(1.1)).sub(r1.mul(1.4)), 0).toVar();
    const loose = smoothstep(0, 0.6, age);
    const t = this.space.time;
    const swirl = vec3(sin(age.mul(2.1).add(r2.mul(30))), cos(age.mul(1.7).add(r3.mul(30))).mul(0.5), cos(age.mul(2.4).add(r1.mul(30))));
    const wind = sea ? vec3(0.25, 0.5, 0.35) : vec3(0.5, -0.95, 0.75);
    m.positionNode = b.xyz.add(wind.mul(age).mul(r2.mul(0.7).add(0.6))).add(swirl.mul(age).mul(0.16)).add(vec3(0, 0, r3.mul(age).mul(0.7)));
    m.scaleNode = vec2(mix(float(0.3), r2.mul(0.05).add(0.045), loose));
    m.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      const flicker = step(0.03, abs(sin(t.mul(r1.mul(1.3).add(0.4)).add(r2.mul(90))))).mul(0.25).add(0.75);
      const bead = smoothstep(0.32, 0.2, d);
      const halo = pow(smoothstep(1, 0, d), 3).mul(0.5);
      const lit = this.glow().mul(bead.mul(3.6).add(halo)).mul(flicker);
      const flake = smoothstep(1, 0.2, d);
      const fade = smoothstep(6, 3.5, age);
      const cold = (sea ? vec3(0.3, 0.8, 0.7) : vec3(0.4, 0.36, 0.34)).mul(flake);
      return vec4(mix(lit, cold, loose).mul(fade), mix(bead, flake, loose).mul(fade));
    })();
    const mesh = new THREE.Mesh(geo, m);
    (mesh as unknown as { count: number }).count = data.length / 4;
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    return mesh;
  }

  /** Two steel ropes from house to house carry each line. */
  private cables(at: THREE.Vector3, h: number): THREE.Mesh {
    const { open = 8.6 } = this.space as Partial<StreetSpace>; // worlds without a street hand over only a few values
    const w = open * 2;
    const parts = [h * 0.3, -h * 0.3].map((dy) => new THREE.CylinderGeometry(0.011, 0.011, w, 5).rotateZ(Math.PI / 2).translate(0, at.y + dy, at.z - 0.02));
    const geo = parts[0]!;
    const all = new Float32Array(parts.flatMap((p) => Array.from((p.index ? p.toNonIndexed() : p).attributes.position!.array)));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(all, 3));
    g.computeVertexNormals();
    geo.dispose();
    return new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({ color: 0x15171a, roughness: 0.6 }));
  }

  /** @param camera null while the world is still a model in a globe */
  update(dt: number, camera: THREE.Vector3 | null): void {
    this.spots.forEach((at, i) => {
      const before = this.progress[i]!;
      const reached = camera !== null && camera.z - at.z < CRUMBLE_AT;
      const k = clamp(before + (dt / 4.2) * (reached ? 1 : -2));
      if (reached && before === 0) this.onCrumble(at);
      this.progress[i] = k;
      (this.state.array as number[])[i] = k;
    });
  }

  dispose(): void {
    for (const t of this.textures) t.dispose();
  }
}
