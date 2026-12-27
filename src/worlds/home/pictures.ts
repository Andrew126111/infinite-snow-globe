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

export const FAMILY_PICTURES = 12;
/** Simple paintings of the people of this house, 4 x 3 in one picture: somebody in the family paints. */
export async function familyPictures(): Promise<THREE.CanvasTexture> {
  const S = 192, c = document.createElement('canvas');
  c.width = S * 4;
  c.height = S * 3;
  const g = c.getContext('2d')!;
  const random = rng(77);
  const back = (a: string, b: string, line = 0.62): void => {
    g.fillStyle = a; g.fillRect(0, 0, S, S);
    g.fillStyle = b; g.fillRect(0, S * line, S, S);
  };
  const oval = (fill: string, x: number, y: number, rx: number, ry: number, turn = 0): void => {
    g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, turn, 0, 7); g.fill();
  };
  const shape = (fill: string, ...p: number[]): void => {
    g.fillStyle = fill; g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
    g.fill();
  };
  /** head and shoulders, `s` pixels across the face */
  const bust = (x: number, y: number, s: number, skin: string, hair: string, top: string, long = false): void => {
    if (long) oval(hair, x, y + s * 0.35, s * 0.72, s * 1.05);
    oval(top, x, y + s * 2.05, s * 1.25, s * 1.15);
    shape(skin, x - s * 0.2, y + s * 0.4, x + s * 0.2, y + s * 0.4, x + s * 0.24, y + s * 1.15, x - s * 0.24, y + s * 1.15);
    oval(skin, x, y, s * 0.5, s * 0.64);
    g.fillStyle = hair; g.beginPath(); g.ellipse(x, y - s * 0.16, s * 0.57, s * 0.56, 0, Math.PI, 0); g.quadraticCurveTo(x + s * 0.1, y - s * 0.42, x - s * 0.57, y - s * 0.16); g.fill();
    for (const k of [-1, 1]) oval('#241a16', x + k * s * 0.19, y + s * 0.02, s * 0.045, s * 0.06);
    g.strokeStyle = '#8a3a30'; g.lineWidth = Math.max(1, s * 0.05); g.beginPath(); g.arc(x, y + s * 0.18, s * 0.17, 0.35, Math.PI - 0.35); g.stroke();
  };
  /** somebody small and whole, `s` pixels tall */
  const figure = (x: number, y: number, s: number, skin: string, hair: string, top: string, legs = '#2b3140'): void => {
    for (const k of [-1, 1]) { g.fillStyle = legs; g.fillRect(x + k * s * 0.07 - s * 0.045, y - s * 0.42, s * 0.09, s * 0.42); oval(top, x + k * s * 0.17, y - s * 0.58, s * 0.05, s * 0.18, k * -0.3); }
    oval(top, x, y - s * 0.58, s * 0.15, s * 0.23);
    oval(skin, x, y - s * 0.88, s * 0.085, s * 0.11);
    oval(hair, x, y - s * 0.94, s * 0.09, s * 0.06);
  };
  const [pale, tan, brown] = ['#e6bc9c', '#cf9a72', '#a87150'];
  const paint: (() => void)[] = [
    () => { back('#6f8a92', '#59707a'); bust(66, 74, 40, pale, '#4a2417', '#34506e'); bust(126, 82, 38, tan, '#1c1512', '#8c2a3c', true); }, // the two of them
    () => { back('#b9a06a', '#a58a58'); bust(96, 78, 52, brown, '#14100e', '#a8402f'); }, // the little one
    () => { back('#a9bccb', '#e8edf2', 0.5); shape('#d3dde6', 0, 96, 70, 62, 150, 104, 192, 84, 192, 130, 0, 130); figure(70, 160, 84, pale, '#4a2417', '#b03024'); shape('#7a4a26', 96, 166, 164, 158, 166, 164, 98, 172); figure(130, 160, 52, tan, '#2a1d15', '#d0a03c'); }, // sledging
    () => { back('#c8b48c', '#8c5a44', 0.7); oval('#b06a30', 92, 122, 48, 32); oval('#b06a30', 134, 92, 24, 22); shape('#b06a30', 114, 84, 118, 54, 134, 74); shape('#b06a30', 138, 74, 152, 56, 156, 86); for (const x of [126, 143]) oval('#1f2a16', x, 90, 3, 4); shape('#d8705a', 131, 98, 138, 98, 134.5, 102); g.strokeStyle = '#7a3f18'; g.lineWidth = 6; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(62 + i * 17, 124, 26, -2, -1.2); g.stroke(); } g.lineWidth = 11; g.strokeStyle = '#b06a30'; g.beginPath(); g.arc(50, 106, 30, 1.7, 3.6); g.stroke(); }, // the cat
    () => { back('#d9a45e', '#3f6a78', 0.5); oval('#f3dc9a', 138, 78, 17, 17); shape('#4a5a4a', 0, 98, 50, 74, 110, 98); shape('#7a3a26', 40, 128, 150, 128, 132, 150, 58, 150); figure(76, 134, 44, pale, '#8a8580', '#e9e2d0'); figure(112, 134, 38, pale, '#4a2417', '#34568a'); g.strokeStyle = '#2a1d15'; g.lineWidth = 2; g.beginPath(); g.moveTo(118, 112); g.lineTo(168, 88); g.lineTo(170, 146); g.stroke(); }, // fishing
    () => { back('#7a6a5a', '#6a5a4c'); bust(64, 78, 40, pale, '#a8a49c', '#4c5a48'); bust(128, 84, 38, pale, '#c8c4ba', '#6f7f9a', true); }, // grandparents
    () => { back('#24304c', '#dfe6ee', 0.66); shape('#7b8a80', 52, 140, 52, 84, 140, 84, 140, 140); shape('#e8edf2', 42, 88, 96, 44, 150, 88); shape('#8c2c24', 88, 140, 88, 108, 104, 108, 104, 140); for (const x of [62, 114]) { g.fillStyle = '#ffce7a'; g.fillRect(x, 98, 17, 18); } for (let i = 0; i < 40; i++) oval('#ffffff', random() * S, random() * S, 1.6, 1.6); }, // this house
    () => { back('#8aa0a8', '#6a8a5a', 0.6); figure(42, 160, 96, pale, '#4a2417', '#34506e'); figure(78, 160, 88, tan, '#1c1512', '#8c2a3c'); figure(112, 160, 56, pale, '#85633d', '#d49aa4'); figure(142, 160, 50, tan, '#2a1d15', '#d0a03c'); oval('#c79a5a', 168, 150, 13, 8); oval('#c79a5a', 178, 140, 6, 6); }, // all of them, and a dog that was before the cat
    () => { back('#40524a', '#364840'); bust(96, 76, 50, tan, '#1c1512', '#d2c2a0', true); }, // a daughter
    () => { back('#e2d8c0', '#c8b48c', 0.72); shape('#3e5a68', 76, 152, 116, 152, 122, 112, 70, 112); for (const [x, y, k] of [[96, 60, '#b03024'], [70, 76, '#d0a03c'], [122, 78, '#c07a8a'], [84, 92, '#e9e2d0'], [110, 98, '#b03024']] as const) { g.strokeStyle = '#4a6a3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(96, 114); g.lineTo(x, y); g.stroke(); for (let i = 0; i < 6; i++) oval(k, x + Math.cos(i) * 8, y + Math.sin(i) * 8, 7, 7); oval('#7a4a26', x, y, 4, 4); } }, // flowers
    () => { back('#93a9b4', '#b9b09a', 0.58); shape('#66757c', 10, 112, 70, 34, 126, 112); shape('#e8edf2', 52, 58, 70, 34, 86, 58, 70, 66); shape('#566469', 90, 112, 138, 54, 186, 112); figure(80, 166, 62, brown, '#14100e', '#2f5a50'); figure(106, 166, 58, tan, '#1c1512', '#b8683c'); }, // a walk in the mountains
    () => { back('#5c3c34', '#6b4326', 0.6); oval('#eee4d0', 96, 132, 42, 14); g.fillStyle = '#eee4d0'; g.fillRect(56, 104, 80, 28); oval('#f6efe0', 96, 104, 40, 13); for (let i = 0; i < 5; i++) { g.fillStyle = '#34568a'; g.fillRect(70 + i * 12, 80, 4, 24); oval('#ffd27a', 72 + i * 12, 74, 4, 7); } bust(150, 62, 26, pale, '#85633d', '#c07a8a'); }, // a birthday
  ];
  for (const [i, make] of paint.entries()) {
    g.save();
    g.translate((i % 4) * S, Math.floor(i / 4) * S);
    g.beginPath(); g.rect(0, 0, S, S); g.clip();
    make();
    g.globalAlpha = 0.1;
    for (let k = 0; k < 80; k++) { g.fillStyle = k % 2 ? '#fff0d0' : '#20140c'; g.fillRect(random() * S, random() * S, 6 + random() * 24, 1 + random() * 3); }
    g.restore();
    await breathe();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
