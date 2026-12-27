import * as THREE from 'three/webgpu';
import { breathe } from '../../core/slices';
import type { Advert } from './adverts';
import type { Billboards } from './billboards';
import { Kit, type Paint } from './kit';
import { LOOKS, type LookName } from './plan';
import type { Screen } from './screens';
import type { SquareSpace } from './space';

/** A block of the model: middle of its front, size, and how far it turns to the middle of the square. */
interface Block { x: number; z: number; w: number; d: number; h: number; turn: number; look: LookName; tone: number; shows: readonly (readonly [y0: number, y1: number, a: Advert, b: Advert])[] }

const L = 0.42;
const BLOCKS: readonly Block[] = [
  { x: -17.5, z: -5, w: 10, d: 8, h: 12, turn: L, look: 'metal', tone: 0.4, shows: [[4, 11, 'harbour', 'airways']] },
  { x: -12.6, z: -15, w: 7.6, d: 7, h: 18.5, turn: L, look: 'hotel', tone: 0.5, shows: [[4, 17.4, 'records', 'lantern']] },
  { x: -21, z: -17, w: 9, d: 7, h: 27, turn: L * 0.8, look: 'glass', tone: 0.4, shows: [[17, 25.4, 'solstice', 'dunes']] },
  { x: -11, z: -26, w: 7, d: 6, h: 24, turn: L * 0.6, look: 'stone', tone: 0.6, shows: [[14.4, 21.6, 'silk', 'lasttaxi']] },
  { x: 17.5, z: -5, w: 10, d: 8, h: 13.5, turn: -L, look: 'metal', tone: 0.4, shows: [[4, 12.4, 'pretzel', 'kingston']] },
  { x: 12.6, z: -15, w: 7.6, d: 7, h: 17, turn: -L, look: 'stone', tone: 0.55, shows: [[4, 15.8, 'dunes', 'umbrella']] },
  { x: 21, z: -17, w: 9, d: 7, h: 24.5, turn: -L * 0.8, look: 'hotel', tone: 0.55, shows: [[15.4, 22.8, 'tide', 'orchard']] },
  { x: 11, z: -26, w: 7, d: 6, h: 27, turn: -L * 0.6, look: 'glass', tone: 0.45, shows: [[17, 25, 'comet', 'silk']] },
];
/** the slim tower in the middle, and the ball on its pole */
const TOWER = { z: -15, w: 5.4, d: 7, h: 27, mast: 34, ball: 31.8 } as const;
/** windows are this much smaller than in the street, so that a block still looks like a high-rise */
const FINE = 1.7;

/**
 * Times Square as a souvenir. The real square is ten times as long as the globe is wide, so only its
 * first houses fit under the glass. This is the picture people have of it, set up between them: the
 * tower with its ball in the middle of a V of screens. It is there only while you look in from outside.
 */
export async function globeModel(space: SquareSpace, wall: THREE.Material, billboards: Billboards): Promise<THREE.Group> {
  const group = new THREE.Group();
  const kit = new Kit();
  const screens: Screen[] = [];
  const white: Paint = { color: 0xdfe7f0, rough: 0.9, snow: 1 };
  const dark: Paint = { color: 0x1b1d20, rough: 0.5, snow: 0.6 };
  const steel: Paint = { color: 0x9aa0a6, rough: 0.35, snow: 0.6 };
  const add = (path: Screen['path'], y0: number, y1: number, a: Advert, b: Advert, power = 1.55): void => {
    screens.push({ path, y0, y1, shows: [a, b], party: 'midnight', power, core: true, tower: true });
  };

  for (const [i, b] of BLOCKS.entries()) {
    const at = new THREE.Matrix4().makeRotationY(b.turn).setPosition(b.x, 0, b.z);
    group.add(new THREE.Mesh(house(b, at, i / BLOCKS.length), wall));
    kit.at.copy(at);
    // snow on the roof with a dark edge under it, a tank, and one long shop window at the foot
    kit.box(dark, b.w + 0.5, 0.6, b.d + 0.5, 0, b.h, -b.d / 2).box(white, b.w + 0.3, 0.55, b.d + 0.3, 0, b.h + 0.5, -b.d / 2);
    kit.box(steel, 2, 1.8, 2, b.w * 0.2, b.h + 1.4, -b.d * 0.6).box(white, 2.2, 0.35, 2.2, b.w * 0.2, b.h + 2.4, -b.d * 0.6);
    kit.box({ color: 0xffffff, glow: i % 2 ? 0xffdcae : 0xdcebff, power: 1.3 }, b.w * 0.94, 2.3, 0.1, 0, 1.7, 0.05).box(dark, b.w, 0.35, 1.3, 0, 3.2, 0.6).box(white, b.w, 0.2, 1.3, 0, 3.45, 0.6);
    const end = (x: number): readonly [number, number] => {
      const p = new THREE.Vector3(x, 0, 0.6).applyMatrix4(at);
      return [p.x, p.z];
    };
    for (const [y0, y1, a, c] of b.shows) add([end(-b.w * 0.46), end(b.w * 0.46)], y0, y1, a, c);
    await breathe();
  }

  const { z, w, d, h } = TOWER;
  kit.at.identity();
  kit.box({ color: 0x2c2f33, rough: 0.5 }, w, h, d, 0, h / 2, z - d / 2);
  kit.box(dark, w + 0.8, 0.7, d + 0.8, 0, h, z - d / 2).box(white, w + 0.6, 0.5, d + 0.6, 0, h + 0.55, z - d / 2);
  kit.box({ color: 0xffffff, glow: 0xffe9cc, power: 1.6 }, w * 0.9, 2.6, 0.1, 0, 1.8, z + 0.05);
  kit.box({ color: 0xffffff, glow: 0xffc27a, power: 2.4 }, w + 0.5, 0.5, 0.5, 0, 3.9, z + 0.1);
  const front = (y0: number, y1: number, a: Advert, b: Advert): void => add([[-w * 0.45, z + 0.6], [w * 0.45, z + 0.6]], y0, y1, a, b, 1.5);
  front(4.6, 8.6, 'comet', 'skates');
  front(9.3, 15.3, 'umbrella', 'lasttaxi');
  front(16, 19.6, 'tide', 'toast');
  front(20.3, 26, 'cheers', 'cheers');
  kit.bar(steel, [0, h, z - 3], [0, TOWER.mast, z - 3], 0.24);
  for (const x of [-1, 1]) kit.bar(steel, [x * 2, h + 0.5, z - 3], [0, h + 3.6, z - 3], 0.1);
  kit.add(new THREE.IcosahedronGeometry(1.7, 2), { color: 0xffffff, glow: 0xffc98a, power: 2.6 }, 0, TOWER.ball, z - 3);
  await breathe();
  group.add(await kit.build(space, false), await billboards.model(space, screens));
  return group;
}

/** Four walls and a roof with the windows of the big houses, only smaller. */
function house(b: Block, at: THREE.Matrix4, seed: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(b.w, b.h, b.d).translate(0, b.h / 2, -b.d / 2);
  const [n, p, st] = [g.attributes.normal!, g.attributes.position!, g.attributes.uv!];
  for (let i = 0; i < p.count; i++) st.setXY(i, 200 + (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) + 40 : p.getX(i)) * FINE, p.getY(i) * FINE);
  const kind = Float32Array.from({ length: p.count * 4 }, (_, i) => [LOOKS[b.look], seed, 0.62, b.tone][i % 4]!);
  g.setAttribute('kind', new THREE.BufferAttribute(kind, 4));
  g.setAttribute('home', new THREE.BufferAttribute(new Float32Array(p.count), 1));
  return g.applyMatrix4(at);
}
