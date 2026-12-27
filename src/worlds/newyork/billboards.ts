import * as THREE from 'three/webgpu';
import { breathe } from '../../core/slices';
import { type N, Fn, attribute, dFdx, dFdy, dot, float, floor, fract, fwidth, length, min, mix, sin, smoothstep, step, texture, uniform, uv, vec3, vec4 } from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { type Advert, advertSheet, place } from './adverts';
import { Kit } from './kit';
import { frontAt } from './plan';
import { lengthOf, planScreens, type Screen } from './screens';
import type { SquareSpace } from './space';

/** adverts are made to fit: up to this much wider or higher than drawn */
export const STRETCH = 1.4;
/** The part of an advert that fills a screen of this shape. */
export function crop(name: Advert, w: number, h: number): readonly [number, number, number, number] {
  const [u, v, pw, ph] = place(name);
  const shape = pw / ph;
  const real = w / h;
  const want = real > shape ? Math.max(shape, real / STRETCH) : Math.min(shape, real * STRETCH);
  const kx = Math.min(1, want / shape) * 0.985;
  const ky = Math.min(1, shape / want) * 0.985;
  return [u + (pw * (1 - kx)) / 2, v + (ph * (1 - ky)) / 2, pw * kx, ph * ky];
}

/** All big screens round the square, and the light they throw. */
export class Billboards {
  readonly core = new THREE.Group();
  readonly far = new THREE.Group();
  readonly screens = planScreens();
  /** 0 = adverts, 1 = most screens show the new year */
  private readonly fresh = uniform(0);
  /** pushes every screen on to its next advert */
  private readonly skip = uniform(0);
  private wanted = 0;
  private paper!: THREE.Material;

  static async create(scope: AssetScope, space: SquareSpace, year: number): Promise<Billboards> {
    const all = new Billboards();
    const sheet = scope.own(await advertSheet(year));
    await breathe();
    await all.lightWalls(space, sheet.image as HTMLCanvasElement);
    const m = all.material(space, sheet);
    all.paper = m[0]!;
    all.core.add(await all.build(space, all.screens.filter((s) => s.core), m[0]!, false));
    // the ones near you and the ones at the far end are drawn apart, so that those behind you can rest
    const z = (s: Screen): number => s.path[0]![1];
    for (const [a, b] of [[60, -60], [-60, -100], [-100, -150], [-150, -400]] as const) {
      const some = all.screens.filter((s) => !s.core && z(s) <= a && z(s) > b);
      if (some.length) all.far.add(await all.build(space, some, m[1]!, true));
    }
    return all;
  }

  /** The same screens for the little model in the globe. */
  model(space: SquareSpace, screens: readonly Screen[]): Promise<THREE.Group> {
    return this.build(space, screens, this.paper, false);
  }

  /** Paints every screen, small, into the light map of the square. */
  private async lightWalls(space: SquareSpace, sheet: HTMLCanvasElement): Promise<void> {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    // made small by the browser in its own time; reading the big sheet back would hold up a frame
    const small = await createImageBitmap(sheet, { resizeWidth: size, resizeHeight: size });
    await breathe();
    g.drawImage(small, 0, 0);
    small.close();
    const px = g.getImageData(0, 0, size, size).data;
    await breathe();
    const linear = (v: number): number => (v / 255) ** 2.2;
    for (const s of this.screens) {
      if (s.tower) continue;
      const side = Math.sign(s.path[0]![0]);
      const zs = s.path.map((p) => p[1]);
      let [z0, z1] = [Math.min(...zs), Math.max(...zs)];
      // signs that face up the square still light the wall they hang on
      if (z1 - z0 < 2) [z0, z1] = [z0 - 1.5, z0 + 1.5];
      const r = crop(s.shows[0], z1 - z0, s.y1 - s.y0);
      space.paint(side, z0, z1, s.y0, s.y1, (u, v) => {
        // from the street the left wall runs the other way
        const across = side > 0 ? u : 1 - u;
        const x = Math.min(size - 1, Math.floor((r[0] + r[2] * across) * size));
        const y = Math.min(size - 1, Math.floor((1 - r[1] - r[3] * v) * size));
        const k = (y * size + x) * 4;
        const [R, G, B] = [linear(px[k]!), linear(px[k + 1]!), linear(px[k + 2]!)];
        const calm = 1 - (R * 0.3 + G * 0.5 + B * 0.2) * 0.5;
        return [R * calm * 1.7 + 0.02, G * calm * 1.7 + 0.02, B * calm * 1.7 + 0.025];
      });
      await breathe();
    }
    // shop windows are one long band of light at the feet of the houses
    for (const side of [-1, 1]) for (let z = 30; z > -252; z -= 3.9) {
      const [warm, on] = [Math.abs(Math.sin(z * 12.9 + side)) * 0.6, 0.14 + Math.abs(Math.sin(z * 3.1)) * 0.3];
      if (Math.abs(((z + 80 + 29) % 58) - 29) > 5.5) space.paint(side, z - 1.7, z + 1.7, 0.5, 4.3, () => [on, on * (0.95 - warm * 0.5), on * (0.9 - warm)]);
    }
    space.painted();
  }

  private material(space: SquareSpace, sheet: THREE.Texture): THREE.Material[] {
    return [false, true].map((far) => {
      const m = new THREE.MeshBasicNodeMaterial();
      m.positionNode = space.vertex(undefined, false, far, attribute('home', 'float'));
      m.colorNode = Fn(() => {
        if (far) space.cutOff();
        const p = uv().toVar();
        const i = attribute('info', 'vec4').toVar();
        const metres = p.mul(i.xy);
        const look = (at: N): N => texture(sheet, at).grad(dFdx(at), dFdy(at)).rgb;
        // two adverts take turns; the change runs across the screen like a blind
        const turn = space.time.div(8).add(i.z).add(this.skip).toVar();
        const drift = sin(space.time.mul(0.13).add(i.z.mul(9))).mul(0.03).add(0.96).toVar();
        const q = p.sub(0.5).mul(drift).add(0.5);
        const rect = (r: N): N => look(r.xy.add(r.zw.mul(q)));
        const wipe = smoothstep(0, 0.02, fract(turn).mul(12).sub(fract(metres.x.div(1.6)).mul(0.35)).sub(p.x.mul(0.65)));
        const even = floor(turn).mod(2);
        const one = rect(attribute('first', 'vec4')).toVar();
        const two = rect(attribute('second', 'vec4')).toVar();
        const pic = mix(mix(two, one, even), mix(one, two, even), wipe).toVar();
        const party = rect(attribute('party', 'vec4')).mul(sin(space.time.mul(2.1).sub(p.y.mul(5)).add(i.z.mul(6))).mul(0.14).add(1));
        const show = mix(pic, party, smoothstep(0, 0.12, this.fresh.mul(1.2).sub(p.y.oneMinus().mul(0.8)).sub(0.1))).toVar();
        // a screen that is all white is turned down, as they are at night
        show.mulAssign(dot(show, vec3(0.3, 0.5, 0.2)).mul(0.5).oneMinus());
        // a slow gleam wanders over it, so that no picture stands quite still
        show.mulAssign(smoothstep(0.3, 0, fract(p.x.mul(0.5).add(p.y.mul(0.22)).sub(space.time.mul(0.05)).add(i.z)).sub(0.5).abs()).mul(0.22).add(0.92));
        const grid = metres.div(0.05);
        const far2 = smoothstep(0.25, 0.7, fwidth(grid.x).max(fwidth(grid.y)));
        const lamp = mix(smoothstep(0.62, 0.3, length(fract(grid).sub(0.5))).mul(1.35).add(0.1), float(0.82), far2);
        // seams between the cabinets the wall is built of
        const seam = fract(metres.div(0.96).add(0.5));
        const joint = mix(step(0.012, min(seam.x, seam.y)).mul(0.25).add(0.75), float(1), smoothstep(0.004, 0.012, fwidth(metres.x)));
        return vec4(show.mul(lamp).mul(joint).mul(i.w).mul(2.5).add(0.004), 1);
      })();
      return m;
    });
  }

  private async build(space: SquareSpace, screens: readonly Screen[], m: THREE.Material, far: boolean): Promise<THREE.Group> {
    const kit = new Kit();
    const lists: Record<'position' | 'normal' | 'uv' | 'first' | 'second' | 'party' | 'info' | 'home', number[]> = { position: [], normal: [], uv: [], first: [], second: [], party: [], info: [], home: [] };
    for (const s of screens) {
      const w = lengthOf(s);
      const h = s.y1 - s.y0;
      const rects = [crop(s.shows[0], w, h), crop(s.shows[1], w, h), crop(s.party, w, h)] as const;
      const rows = Math.max(1, Math.ceil(h / 4));
      const home = Math.hypot(s.path[0]![0], s.path[0]![1]) + 4;
      const known = this.screens.indexOf(s);
      const id = ((known < 0 ? screens.indexOf(s) : known) * 0.37) % 7;
      let run = 0;
      for (let k = 1; k < s.path.length; k++) {
        const [a, b] = [s.path[k - 1]!, s.path[k]!];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [dx, dz] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
        const parts = Math.max(1, Math.ceil(long / 5));
        for (let i = 0; i < parts; i++) for (let j = 0; j < rows; j++) for (const [du, dv] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
          const e = ((i + du) / parts) * long;
          const v = (j + dv) / rows;
          lists.position.push(a[0] + dx * e, s.y0 + v * h, a[1] + dz * e);
          lists.normal.push(-dz, 0, dx);
          lists.uv.push((run + e) / w, v);
          lists.first.push(...rects[0]);
          lists.second.push(...rects[1]);
          lists.party.push(...rects[2]);
          lists.info.push(w, h, id, s.power);
          lists.home.push(home);
        }
        this.mount(kit, s, a, [dx, dz], long, parts, rows, [k === 1, k === s.path.length - 1]);
        run += long;
      }
      await breathe();
    }
    const g = new THREE.BufferGeometry();
    for (const [name, list] of Object.entries(lists)) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), { uv: 2, info: 4, first: 4, second: 4, party: 4, home: 1 }[name as string] ?? 3));
    await breathe();
    const group = new THREE.Group();
    group.add(new THREE.Mesh(g, m), await kit.build(space, far));
    return group;
  }

  /** The box behind one straight piece of a screen, its frame and what holds it. */
  private mount(kit: Kit, s: Screen, a: readonly [number, number], d: readonly [number, number], long: number, parts: number, rows: number, ends: readonly [boolean, boolean]): void {
    const box = { color: 0x0b0c0e, rough: 0.45, snow: 0.9 };
    const h = s.y1 - s.y0;
    const mid = [a[0] + (d[0] * long) / 2, a[1] + (d[1] * long) / 2] as const;
    kit.at.makeRotationY(Math.atan2(-d[1], d[0])).setPosition(mid[0], (s.y0 + s.y1) / 2, mid[1]);
    kit.add(new THREE.BoxGeometry(long, h, 0.4, parts, rows, 1), box, 0, 0, -0.24);
    for (const y of [-1, 1]) kit.add(new THREE.BoxGeometry(long, 0.16, 0.6, parts, 1, 1), box, 0, y * (h / 2 + 0.08), -0.2);
    for (const x of [-1, 1] as const) if (ends[x < 0 ? 0 : 1]) kit.add(new THREE.BoxGeometry(0.14, h, 0.6, 1, rows, 1), box, x * (long / 2 + 0.05), 0, -0.2);
    // on a roof it needs legs
    const wall = Math.abs(mid[0]) < frontAt(mid[1]) - 0.9 && !s.tower && Math.abs(d[1]) > 0.5 && s.y0 > 12;
    if (wall) for (let x = -long / 2 + 0.4; x < long / 2; x += 2.6) {
      const steel = { color: 0x35393e, rough: 0.5, snow: 0.6 };
      kit.bar(steel, [x, -h / 2 - 2.4, -1.4], [x, h / 2, -0.5], 0.09).bar(steel, [x, -h / 2, -0.5], [x, -h / 2 - 2.4, -3], 0.07);
    }
  }

  next(): void {
    this.wanted += 1;
  }
  update(midnight: boolean, dt: number): void {
    this.fresh.value = midnight ? Math.min(1, (this.fresh.value as number) + dt / 0.9) : 0;
    this.skip.value = Math.min(this.wanted, (this.skip.value as number) + dt * 1.6);
  }
}
