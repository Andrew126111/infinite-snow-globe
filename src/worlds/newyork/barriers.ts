import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { breathe } from '../../core/slices';
import { type N, float, mix, smoothstep, step, texture, uv, vec3 } from '../../core/tsl';
import type { AssetScope } from '../../materials/assets';
import { noise } from '../../materials/noise';
import { CROSSING } from '../street/buildings';
import { Mesher } from '../street/mesher';
import { STREET, type StreetSpace } from '../street/space';
import { stretches } from '../street/stretches';
import { FENCE, groundAt, SECTIONS, SQUARE } from './kerbside';

/** Street signs and police sawhorses share one small painted atlas. */
function paintedSigns(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#24425f';
  g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#d9dcd6';
  g.font = '700 62px Helvetica, Arial, sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillText('POLICE LINE   DO NOT CROSS', 512, 68, 960);
  g.fillStyle = '#0f5a3a';
  g.fillRect(0, 128, 1024, 128);
  g.strokeStyle = g.fillStyle = '#dfe5df';
  g.lineWidth = 6;
  for (const [x, text] of [[0, 'W 44 ST'], [512, 'BROADWAY']] as const) {
    g.strokeRect(x + 10, 138, 492, 108);
    g.fillText(text, x + 256, 196, 450);
  }
  // knocks and rust
  const random = rng(5);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = random() < 0.5 ? 'rgba(70,45,30,.35)' : 'rgba(210,214,210,.16)';
    g.fillRect(random() * 1024, random() * 256, 1 + random() * 14, 1 + random() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Blue police sawhorses along both kerbs, and the two green signs at the corner. */
export async function barriers(scope: AssetScope, space: StreetSpace): Promise<{ core: THREE.Group; far: THREE.Group }> {
  const random = rng(44);
  const parts = { core: new Mesher(), far: new Mesher() };
  const plank = (m: Mesher, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, v0: number, v1: number, u0 = 0, u1 = 1): void => {
    // text on both long faces, plain paint on the edges
    m.quad([s0, y0, o1], [s1, y0, o1], [s1, y1, o1], [s0, y1, o1], [0, 0, 1], [u0, v0, u1, v0, u1, v1, u0, v1]);
    m.quad([s0, y0, o0], [s1, y0, o0], [s1, y1, o0], [s0, y1, o0], [0, 0, -1], [u1, v0, u0, v0, u0, v1, u1, v1]);
    const e = (v0 + v1) / 2;
    m.quad([s0, y1, o0], [s1, y1, o0], [s1, y1, o1], [s0, y1, o1], [0, 1, 0], [0.004, e, 0.004, e, 0.004, e, 0.004, e]);
    m.quad([s0, y0, o0], [s1, y0, o0], [s1, y0, o1], [s0, y0, o1], [0, -1, 0], [0.004, e, 0.004, e, 0.004, e, 0.004, e]);
    for (const [s, d] of [[s0, -1], [s1, 1]] as const) m.quad([s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0], [d, 0, 0], [0.004, e, 0.004, e, 0.004, e, 0.004, e]);
  };
  /** One sawhorse with its middle at x, z. `turn` 0 runs along the street, a quarter turn across it. */
  const horse = (x: number, z: number, turn: number): void => {
    if (random() < 0.04) return;
    const m = z > -STREET.core ? parts.core : parts.far;
    const a = turn + (random() - 0.5) * 0.09;
    m.origin = [x + (random() - 0.5) * 0.06, groundAt(x, z) - 0.01, z + (random() - 0.5) * 0.12];
    m.sDir = [-Math.sin(a), 0, -Math.cos(a)]; // s, up and o must stay right-handed, or the text is mirrored
    m.oDir = [Math.cos(a), 0, -Math.sin(a)];
    m.shade = 0.8 + random() * 0.35;
    plank(m, -1.2, 1.2, 0.72, 0.94, -0.022, 0.022, 0.52, 0.98);
    for (const s of [-0.95, 0.95])
      for (const o of [-1, 1]) {
        // splayed legs: a thin leaning plank each
        const [a, b, w] = [o * 0.03, o * 0.3, 0.045];
        for (const [f, n] of [[w, 1], [-w, -1]] as const) m.quad([s + f, 0, b - 0.03], [s + f, 0, b + 0.03], [s + f, 0.9, a + 0.03], [s + f, 0.9, a - 0.03], [n, 0, 0], [0.004, 0.75, 0.006, 0.75, 0.006, 0.76, 0.004, 0.76]);
        m.quad([s - w, 0, b + o * 0.03], [s + w, 0, b + o * 0.03], [s + w, 0.9, a + o * 0.03], [s - w, 0.9, a + o * 0.03], [0, 0, o], [0.004, 0.75, 0.006, 0.75, 0.006, 0.76, 0.004, 0.76]);
      }
  };
  for (const { side, from, to, kind } of SECTIONS) {
    const n = Math.floor((from - to) / 2.6);
    for (let i = 0; i < n; i++) horse(side * FENCE[kind], from - ((i + 0.5) * (from - to)) / n, 0);
    // the short ends of a pen, between the road and the kerb
    if (kind === 'pen') for (const z of [from, to]) horse(side * (FENCE.pen + 1.2), z, Math.PI / 2);
  }
  // and one row straight across the road, where the square begins
  for (const x of [-3.9, -1.3, 1.3, 3.9]) horse(x, SQUARE.from + 0.5, Math.PI / 2);
  // corner signs, one for each street, on the traffic light side
  const m = parts.far;
  m.shade = 1;
  m.origin = [STREET.road + 0.75, 0, CROSSING.z + CROSSING.half + 0.8];
  m.sDir = [1, 0, 0];
  m.oDir = [0, 0, 1];
  plank(m, -0.62, 0.62, 3.3, 3.58, -0.012, 0.012, 0.03, 0.47, 0.012, 0.488);
  m.sDir = [0, 0, -1];
  m.oDir = [1, 0, 0];
  plank(m, -0.62, 0.62, 3.62, 3.9, -0.012, 0.012, 0.03, 0.47, 0.512, 0.988);

  await breathe();
  const map = scope.own(paintedSigns());
  await breathe();
  const material = (far: boolean): THREE.Material => {
    const paint = texture(map, uv()).rgb;
    const p = space.flat;
    const worn = smoothstep(0.62, 0.74, noise(p.zy.mul(1.3).add(p.x)).r);
    const cover: N = space.snowCover(float(1));
    const wood = mix(paint, vec3(0.2, 0.15, 0.1), worn.mul(0.6).mul(step(p.y, 2)));
    return space.finish(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), { albedo: mix(wood, vec3(0.76, 0.82, 0.9), cover), rough: float(0.6), far });
  };
  const build = async (key: 'core' | 'far'): Promise<THREE.Group> => {
    const mesh = new THREE.Mesh(await parts[key].build(), material(key === 'far'));
    mesh.castShadow = mesh.receiveShadow = true;
    return new THREE.Group().add(...(key === 'far' ? await stretches(mesh, 40) : [mesh]));
  };
  return { core: await build('core'), far: await build('far') };
}
