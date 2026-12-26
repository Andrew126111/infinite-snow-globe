import * as THREE from 'three/webgpu';
import { attribute, float, texture, uv } from '../../core/tsl';
import { Mesher } from '../street/mesher';
import { TOWER } from './plan';
import type { CampusSpace } from './space';

const SIDES = [[0, -1], [0, 1], [1, 0], [-1, 0]] as const;
const HOME = Math.hypot(TOWER.x, TOWER.z);

/** The four dials: nearly black, pale Roman numerals, a thin red rim, as on the real tower. */
export class ClockFaces {
  readonly group = new THREE.Group();
  private hour!: THREE.InstancedMesh;
  private minute!: THREE.InstancedMesh;
  private shown = NaN;

  private constructor() {}
  static async create(space: CampusSpace, rest: () => Promise<void>): Promise<ClockFaces> {
    const faces = new ClockFaces();
    await faces.build(space, rest);
    return faces;
  }

  private async build(space: CampusSpace, rest: () => Promise<void>): Promise<void> {
    const map = new THREE.CanvasTexture(drawDial());
    await rest();
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const g = new Mesher();
    g.home = HOME;
    const R = TOWER.dial;
    for (const [nx, nz] of SIDES) {
      g.origin = [TOWER.x + nx * (TOWER.half + 0.05), TOWER.dialY, TOWER.z + nz * (TOWER.half + 0.05)];
      g.oDir = [nx, 0, nz];
      g.sDir = [nz, 0, -nx]; // to the right for someone looking at it
      const n = 48;
      for (let i = 0; i < n; i++) {
        const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
        const p = (t: number, r: number): [number, number, number] => [Math.cos(t) * r, Math.sin(t) * r, 0];
        const q = (t: number, r: number): [number, number] => [0.5 + Math.cos(t) * r * 0.5, 0.5 + Math.sin(t) * r * 0.5];
        g.quad(p(a, 0), p(a, R), p(b, R), p(b, 0), [0, 0, 1], [...q(a, 0), ...q(a, 1), ...q(b, 1), ...q(b, 0)] as [number, number, number, number, number, number, number, number]);
      }
    }
    const face = new THREE.MeshStandardNodeMaterial();
    const paint = texture(map, uv()).rgb;
    space.finish(face, { albedo: paint, rough: float(0.45), far: true, home: attribute('home', 'float'), extra: paint.mul(0.42) });
    this.group.add(new THREE.Mesh(await g.build(), face));

    const hand = async (length: number, width: number, lift: number): Promise<THREE.InstancedMesh> => {
      const h = new Mesher();
      h.home = HOME;
      h.sDir = [1, 0, 0];
      h.oDir = [0, 0, 1];
      // spade-shaped, with a short tail
      const outline = [[-0.22, 0.6], [0, 1], [0.62, 0.55], [0.74, 1.5], [0.84, 0.9], [1, 0.06]] as const;
      for (let i = 0; i < outline.length - 1; i++) {
        const [y0, w0] = outline[i]!;
        const [y1, w1] = outline[i + 1]!;
        h.quad([-w0 * width, y0 * length, lift], [w0 * width, y0 * length, lift], [w1 * width, y1 * length, lift], [-w1 * width, y1 * length, lift], [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1]);
      }
      const m = new THREE.MeshStandardNodeMaterial();
      const pale = float(0.62).toVec3();
      space.finish(m, { albedo: pale, rough: float(0.5), far: true, home: attribute('home', 'float'), extra: pale.mul(0.5) });
      const mesh = new THREE.InstancedMesh(await h.build(), m, 4);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    this.hour = await hand(0.66, 0.062, 0.05);
    this.minute = await hand(1.02, 0.045, 0.085);
    this.set(0, 0);
  }

  /** Angles clockwise from twelve. */
  set(hour: number, minute: number): void {
    const key = hour * 100 + minute;
    if (key === this.shown) return;
    this.shown = key;
    const m = new THREE.Matrix4();
    const turn = new THREE.Matrix4();
    SIDES.forEach(([nx, nz], i) => {
      const at = new THREE.Vector3(TOWER.x + nx * (TOWER.half + 0.05), TOWER.dialY, TOWER.z + nz * (TOWER.half + 0.05));
      for (const [mesh, angle] of [[this.hour, hour], [this.minute, minute]] as const) {
        m.makeRotationY(Math.atan2(nx, nz)).setPosition(at).multiply(turn.makeRotationZ(-angle));
        mesh.setMatrixAt(i, m);
        mesh.instanceMatrix.needsUpdate = true;
      }
    });
  }
}

function drawDial(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#10151d';
  g.fillRect(0, 0, 512, 512);
  g.translate(256, 256);
  g.strokeStyle = '#8c2a20';
  g.lineWidth = 9;
  g.beginPath();
  g.arc(0, 0, 246, 0, 7);
  g.stroke();
  g.strokeStyle = g.fillStyle = '#d8d6c8';
  g.lineWidth = 3;
  for (const r of [232, 208]) {
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.stroke();
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => {
    g.save();
    g.rotate((i / 12) * Math.PI * 2);
    g.font = '700 68px "Times New Roman", Georgia, serif';
    g.scale(n.length > 3 ? 0.74 : 0.95, 1);
    g.fillText(n, 0, -168);
    g.restore();
  });
  for (let i = 0; i < 60; i++) {
    g.save();
    g.rotate((i / 60) * Math.PI * 2);
    g.fillRect(i % 5 ? -2 : -5, -230, i % 5 ? 4 : 10, 20);
    g.restore();
  }
  // weather
  for (let i = 0; i < 70; i++) {
    const a = i * 2.4;
    g.fillStyle = `rgba(${i % 2 ? '10,14,18' : '120,125,120'},0.05)`;
    g.beginPath();
    g.ellipse(Math.cos(a) * i * 3.3, Math.sin(a) * i * 3.3, 14 + (i % 7) * 5, 30 + (i % 5) * 9, 0, 0, 7);
    g.fill();
  }
  return c;
}
