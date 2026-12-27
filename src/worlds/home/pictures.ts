import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { breathe } from '../../core/slices';

/** Small paintings of the places the journey went through: souvenirs, in the order of the stairs. Eight of them side by side in one picture, 4 x 2. */
export const SOUVENIRS = ['city', 'tokyo', 'kingston', 'drowned', 'chongqing', 'egypt', 'hoian', 'desk'] as const;
const W = 256, H = 192;

export async function souvenirs(): Promise<THREE.CanvasTexture> {
  const c = document.createElement('canvas');
  c.width = W * 4;
  c.height = H * 2;
  const g = c.getContext('2d')!;
  const random = rng(5);
  const sky = (...stops: string[]): void => {
    const s = g.createLinearGradient(0, 0, 0, H);
    stops.forEach((x, i) => s.addColorStop(i / (stops.length - 1), x));
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
  };
  const shape = (fill: string, ...p: number[]): void => {
    g.fillStyle = fill;
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
    g.fill();
  };
  const dots = (n: number, x: number, y: number, w: number, h: number, size: number, ...colours: string[]): void => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = colours[Math.floor(random() * colours.length)]!;
      g.beginPath();
      g.arc(x + random() * w, y + random() * h, size * (0.6 + random() * 0.7), 0, 7);
      g.fill();
    }
  };
  /** the small figure with the red umbrella, in every picture */
  const walker = (x: number, y: number, s: number): void => {
    g.fillStyle = '#16161c';
    g.fillRect(x - s * 0.12, y - s * 0.75, s * 0.24, s * 0.75);
    g.fillStyle = '#b3201a';
    g.beginPath();
    g.ellipse(x, y - s * 0.7, s * 0.5, s * 0.36, 0, Math.PI, 0);
    g.fill();
  };
  const paint: Record<(typeof SOUVENIRS)[number], () => void> = {
    city: () => {
      sky('#0d1426', '#33405f', '#a7795a');
      for (let i = 0; i < 9; i++) { const x = i < 5 ? i * 24 : W - (i - 4) * 26, h = 90 + random() * 80 - Math.abs(i - 4) * 4; shape('#1a1f2f', x, H, x, H - h, x + 25, H - h, x + 25, H); dots(26, x + 3, H - h + 6, 18, h - 20, 1.5, '#ffca7a', '#f0a050', '#7a86a8'); }
      shape('#ece4d8', 96, H, 122, 120, 138, 120, 176, H);
      dots(1, 128, 44, 2, 2, 9, '#fff0c4');
      walker(132, 172, 24);
    },
    tokyo: () => {
      sky('#141a30', '#3d3a56', '#c07a4e');
      shape('#8e2a1e', 60, H - 22, 60, 104, 196, 104, 196, H - 22);
      shape('#2d2a30', 34, 108, 62, 78, 194, 78, 222, 108);
      shape('#2d2a30', 56, 78, 82, 52, 174, 52, 200, 78);
      shape('#e0b274', 86, H - 22, 86, 122, 170, 122, 170, H - 22);
      g.fillStyle = '#c2301e'; g.beginPath(); g.ellipse(128, 134, 17, 24, 0, 0, 7); g.fill();
      dots(20, 10, 20, 236, 60, 3, '#f4efe2');
      walker(208, 184, 26);
    },
    kingston: () => {
      sky('#101a34', '#3a4d74', '#8fa0b8');
      shape('#8c8478', 108, H - 24, 108, 48, 144, 48, 144, H - 24);
      shape('#4b4a50', 102, 50, 126, 10, 150, 50);
      dots(1, 125, 70, 2, 2, 11, '#fbe9bd');
      shape('#6f6a62', 0, H - 24, 0, 118, 90, 112, 108, 120, 108, H - 24);
      shape('#e9edf4', 0, H, 0, H - 28, W, H - 24, W, H);
      dots(60, 0, 0, W, H, 1.6, '#ffffff');
      walker(182, 180, 26);
    },
    drowned: () => {
      sky('#2c8a94', '#12525f', '#06222c');
      shape('#0a3038', 0, H, 0, 70, 44, 74, 44, H); shape('#0a3038', W - 50, H, W - 50, 58, W, 60, W, H);
      g.fillStyle = '#123f4b'; g.beginPath(); g.ellipse(130, 74, 66, 18, -0.12, 0, 7); g.fill();
      shape('#123f4b', 190, 66, 224, 44, 216, 66, 226, 80);
      dots(36, 0, 0, W, H, 2, '#8fd6cf', '#cfeee0');
      walker(128, 182, 24);
    },
    chongqing: () => {
      sky('#1d3448', '#0d1520', '#1b1614');
      g.strokeStyle = '#5f97a4'; g.lineWidth = 24; g.beginPath(); g.moveTo(-10, 44); g.quadraticCurveTo(120, -10, 270, 56); g.stroke();
      dots(20, 20, 14, 220, 30, 2.4, '#ffbf63');
      for (let i = 0; i < 6; i++) { const y = H - 14 - i * 21, x = 46 + i * 9; shape('#3a1c10', x, y, W - x, y, W - x, y - 14, x, y - 14); dots(18, x + 4, y - 10, W - 2 * x - 8, 7, 2, '#ffc868', '#ff9c3c'); shape('#d08a34', x - 10, y - 14, W - x + 10, y - 14, W - x, y - 21, x, y - 21); }
      walker(30, 186, 24);
    },
    egypt: () => {
      sky('#0f1836', '#3b3f68', '#c98d55');
      shape('#b98a50', 86, H - 40, 160, 48, 240, H - 40); shape('#7d5c3a', 160, 48, 186, H - 40, 240, H - 40);
      shape('#a47a48', 12, H - 40, 62, 88, 116, H - 40);
      shape('#caa066', 0, H, 0, H - 42, W, H - 38, W, H);
      dots(30, 0, 0, W, 60, 1.3, '#fff6dd');
      walker(66, 182, 24);
    },
    hoian: () => {
      sky('#171a30', '#4a3a40', '#b9803e');
      for (let i = 0; i < 5; i++) { shape(i % 2 ? '#c99a3a' : '#b98530', i * 52, 128, i * 52, 70 + (i % 3) * 8, i * 52 + 50, 70 + (i % 3) * 8, i * 52 + 50, 128); shape('#4a2a20', i * 52 - 3, 74 + (i % 3) * 8, i * 52 + 25, 56 + (i % 3) * 8, i * 52 + 53, 74 + (i % 3) * 8); }
      shape('#1c2a36', 0, H, 0, 128, W, 128, W, H);
      dots(46, 0, 60, W, 60, 5, '#ff8a3c', '#ffd069', '#e2493a', '#e88aa0');
      dots(40, 0, 132, W, 54, 2.6, '#ffb75a');
      walker(222, 186, 26);
    },
    desk: () => {
      sky('#17141a', '#2a2320', '#4a2f1c');
      shape('#6b4326', 0, H, 0, 140, W, 140, W, H);
      const l = g.createRadialGradient(80, 50, 4, 100, 90, 110); l.addColorStop(0, 'rgba(255,205,130,.95)'); l.addColorStop(1, 'rgba(255,170,80,0)'); g.fillStyle = l; g.fillRect(0, 0, W, H);
      shape('#1f3a2c', 48, 50, 74, 22, 96, 34, 104, 58);
      g.fillStyle = 'rgba(150,185,215,.85)'; g.beginPath(); g.arc(150, 112, 36, 0, 7); g.fill();
      shape('#3a2214', 122, 158, 130, 138, 170, 138, 178, 158);
      shape('#5a6a78', 136, 128, 136, 106, 148, 96, 160, 106, 160, 128); dots(3, 142, 112, 12, 10, 2, '#ffd27a');
      dots(16, 122, 84, 54, 40, 1.6, '#ffffff');
    },
  };
  for (const [i, name] of SOUVENIRS.entries()) {
    g.save();
    g.beginPath();
    g.rect((i % 4) * W, Math.floor(i / 4) * H, W, H);
    g.clip();
    g.translate((i % 4) * W, Math.floor(i / 4) * H);
    paint[name]();
    // brush marks, and paper that has yellowed a little
    g.globalAlpha = 0.1;
    for (let k = 0; k < 90; k++) { g.fillStyle = k % 2 ? '#fff0d0' : '#20140c'; g.fillRect(random() * W, random() * H, 8 + random() * 34, 1 + random() * 2.5); }
    g.globalAlpha = 0.12; g.fillStyle = '#e0a850'; g.fillRect(0, 0, W, H);
    g.restore();
    await breathe();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
