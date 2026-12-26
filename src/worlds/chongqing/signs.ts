import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, mix, normalWorld, positionLocal, positionWorld, smoothstep, step, texture, uv, varying, vec3 } from '../../core/tsl';
import { noise } from '../../materials/noise';
import { Mass, type V3 } from './mass';
import { TERRACE, TOP_STREET } from './plan';
import type { RiverSpace } from './space';

/** kind: 0 = gold letters on dark lacquer, 1 = white-gold on red, 2 = lit letters without a board */
interface Sign { text: string; at: V3; high: number; turn?: number; down?: boolean; kind: 0 | 1 | 2 }

/**
 * Every written word of the place. Simplified Chinese; the shops are invented:
 *  洪崖洞 Hongyadong, the name of the place itself · 山城灯火 lights of the mountain city
 *  雾灯茶馆 Mist Lamp Teahouse · 听雾火锅 Listening-to-the-Mist Hotpot · 灯船小面 Lantern Boat Noodles
 *  江声酒家 River Voice Restaurant · 石阶酸辣粉 Stone Steps hot and sour noodles · 竹影糍粑 Bamboo Shade rice cakes
 *  新年快乐 Happy New Year · 茶 tea
 */
const SIGNS: readonly Sign[] = [
  { text: '洪崖洞', at: [86.5, 49.2, -23.4], high: 3.6, kind: 1 },
  { text: '山城灯火', at: [80.4, 64, -20.0], high: 13, down: true, kind: 0 },
  { text: '江声酒家', at: [-51, 9.6, 1.9], high: 1.7, kind: 0 },
  { text: '听雾火锅', at: [4, 5.2, 1.6], high: 1.4, kind: 1 },
  { text: '灯船小面', at: [25, 5.35, 1.75], high: 1.25, kind: 0 },
  { text: '新年快乐', at: [56, 9.4, -1.7], high: 1.7, kind: 1 },
  { text: '听雾火锅', at: [-22.6, 9, 1.1], high: 6.4, down: true, kind: 1 },
  { text: '江声酒家', at: [81, 9.6, 0.9], high: 6.4, down: true, kind: 0 },
  { text: '石阶酸辣粉', at: [35.1, 7.0, -7.6], high: 3.2, down: true, turn: 0, kind: 1 },
  { text: '竹影糍粑', at: [38.7, 12.4, -17.6], high: 2.9, down: true, kind: 0 },
  { text: '灯船小面', at: [35.2, 15.6, -21.4], high: 2.8, down: true, kind: 0 },
  { text: '雾灯茶馆', at: [56.5, TERRACE.y + 4.5, -25.3], high: 1.25, kind: 0 },
  { text: '茶', at: [43.5, TERRACE.y + 3.1, -24.2], high: 1.0, kind: 1 },
  { text: '雾灯茶馆', at: [-17, TOP_STREET + 3.6, -46], high: 1.8, kind: 2 },
  { text: '新年快乐', at: [36, TOP_STREET + 3.8, -46], high: 1.9, kind: 2 },
];
const FONT = '"Kaiti SC", STKaiti, KaiTi, "Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", "PingFang SC", "Microsoft YaHei", serif';

/** All signs in one mesh with one picture. */
export function signs(space: RiverSpace): THREE.Mesh {
  const S = 2048;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, 1024);
  const m = new Mass();
  const drawn = new Map<string, readonly [number, number, number, number]>();
  let row = 0, x = 0, column = 0;
  for (const s of SIGNS) {
    const letters = Array.from(s.text);
    const key = `${s.text}${s.down ? 1 : 0}${s.kind}`;
    const unit = 118;
    const long = letters.length * unit + 26;
    let r = drawn.get(key);
    if (!r) {
      const [w, h] = s.down ? [unit + 22, long] : [long, unit + 22];
      if (s.down) { r = [column, 350, w, h]; column += w + 6; }
      else {
        if (x + w > S) { x = 0; row += h + 6; }
        r = [x, row, w, h];
        x += w + 6;
      }
      drawn.set(key, r);
      // red channel: letters, green: the lit frame, blue: the board
      g.fillStyle = s.kind === 2 ? '#000' : 'rgb(0,0,255)';
      g.fillRect(r[0], r[1], r[2], r[3]);
      if (s.kind !== 2) {
        g.strokeStyle = 'rgb(0,255,255)';
        g.lineWidth = 5;
        g.strokeRect(r[0] + 7, r[1] + 7, r[2] - 14, r[3] - 14);
      }
      g.font = `700 ${unit * 0.86}px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      letters.forEach((l, i) => {
        const along = 13 + unit * (i + 0.5);
        g.fillStyle = 'rgb(255,0,255)';
        g.fillText(l, r![0] + (s.down ? r![2] / 2 : along), r![1] + (s.down ? along : r![3] / 2) + 3);
      });
    }
    const [a, b, w, h] = r;
    const high = s.high, wide = (high * w) / h;
    const t = s.turn ?? 0;
    const p = (i: number, j: number, o: number): V3 => [s.at[0] + Math.cos(t) * i * wide * 0.5 + Math.sin(t) * o, s.at[1] + j * high * 0.5, s.at[2] - Math.sin(t) * i * wide * 0.5 + Math.cos(t) * o];
    m.quad(p(-1, -1, 0), p(1, -1, 0), p(1, 1, 0), p(-1, 1, 0), [[a / S, (b + h) / 1024], [(a + w) / S, (b + h) / 1024], [(a + w) / S, b / 1024], [a / S, b / 1024]], [s.kind, 0, 0, 0], [Math.sin(t), 0, Math.cos(t)]);
    if (s.kind !== 2) for (const [i0, j0, i1, j1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]] as const) m.quad(p(i0, j0, 0), p(i1, j1, 0), p(i1, j1, -0.18), p(i0, j0, -0.18), [[0.999, 0.999], [0.999, 0.999], [0.999, 0.999], [0.999, 0.999]], [s.kind, 0, 0, 0]);
  }
  const map = new THREE.CanvasTexture(c);
  map.flipY = false;
  map.anisotropy = 8;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, transparent: true });
  const kind = varying(attribute('tag', 'vec4')).x;
  // from behind a sign is a plain board, not mirrored writing
  const front = step(0, varying(attribute('normal', 'vec3')).dot(cameraPosition.sub(positionWorld)));
  const t = texture(map, uv()).mul(front);
  const board = mix(vec3(0.03, 0.014, 0.01), vec3(0.34, 0.02, 0.014), smoothstep(0.5, 0.6, kind).mul(smoothstep(1.5, 1.4, kind)));
  const uneven = noise(positionWorld.xy.div(3.3)).r.mul(0.5).add(0.72);
  const letters = mix(vec3(1, 0.56, 0.17), vec3(1, 0.78, 0.5), smoothstep(0.5, 0.6, kind)).mul(t.r).mul(uneven).mul(1.75);
  space.finish(mat, { albedo: board, rough: float(0.35), gloss: float(0.4), normal: normalWorld, extra: letters.add(vec3(1, 0.45, 0.12).mul(t.g).mul(0.95)).add(board.mul(0.7)) });
  mat.opacityNode = Fn(() => mix(float(1), t.r, smoothstep(1.4, 1.6, kind)))();
  mat.positionNode = positionLocal;
  const mesh = new THREE.Mesh(m.geometry(), mat);
  mesh.name = 'signs';
  mesh.renderOrder = 2;
  return mesh;
}
