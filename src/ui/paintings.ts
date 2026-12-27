import { rng } from '../core/math';
import type { WorldId } from '../worlds/types';

export const CARD_W = 900;
export const CARD_H = 630;
type G = CanvasRenderingContext2D;
type P = readonly (readonly [number, number])[];

const shape = (g: G, fill: string, pts: P): void => {
  g.fillStyle = fill;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.fill();
};
const box = (g: G, fill: string, x: number, y: number, w: number, h: number): void => {
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);
};
const dot = (g: G, fill: string, x: number, y: number, r: number, ry = r): void => {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, r, ry, 0, 0, 7);
  g.fill();
};

function sky(g: G, top: string, low: string, r: () => number, stars = 60): void {
  const s = g.createLinearGradient(0, 0, 0, CARD_H * 0.8);
  s.addColorStop(0, top);
  s.addColorStop(1, low);
  g.fillStyle = s;
  g.fillRect(0, 0, CARD_W, CARD_H);
  for (let i = 0; i < stars; i++) dot(g, `rgba(255,244,220,${0.25 + r() * 0.5})`, r() * CARD_W, r() * 300, 0.8 + r() * 1.5);
}
function burst(g: G, x: number, y: number, size: number, colour: string, r: () => number): void {
  g.strokeStyle = colour;
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + r() * 0.1;
    const far = size * (0.75 + r() * 0.25);
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * far * 0.35, y + Math.sin(a) * far * 0.35);
    g.quadraticCurveTo(x + Math.cos(a) * far * 0.8, y + Math.sin(a) * far * 0.78, x + Math.cos(a) * far, y + Math.sin(a) * far + size * 0.12);
    g.stroke();
  }
}
/** A row of people from behind; some raise an arm. */
function crowd(g: G, y: number, colours: readonly string[], r: () => number, size = 1): void {
  for (let x = -10; x < CARD_W + 20; x += (21 + r() * 9) * size) {
    const top = y + r() * 16 * size;
    const c = colours[Math.floor(r() * colours.length)]!;
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(x - 13 * size, CARD_H);
    g.lineTo(x - 12 * size, top + 24 * size);
    g.quadraticCurveTo(x, top + 9 * size, x + 12 * size, top + 24 * size);
    g.lineTo(x + 13 * size, CARD_H);
    g.fill();
    dot(g, r() < 0.5 ? '#2a1d18' : '#4a3025', x, top + 4 * size, 7.5 * size, 8.5 * size);
    if (r() < 0.3) {
      g.strokeStyle = c;
      g.lineWidth = 6 * size;
      g.beginPath();
      g.moveTo(x + 9 * size, top + 24 * size);
      g.lineTo(x + 17 * size, top - 12 * size);
      g.stroke();
    }
  }
}
const windows = (g: G, x: number, y: number, w: number, h: number, r: () => number, lit = '#f6cf85', step = 17): void => {
  for (let i = x + 7; i < x + w - 8; i += step) for (let j = y + 9; j < y + h - 10; j += step * 1.35) if (r() < 0.55) box(g, lit, i, j, 7, 10);
};

const SCENES: Partial<Record<WorldId, (g: G, r: () => number) => void>> = {
  city: (g, r) => {
    sky(g, '#101a3a', '#5a4570', r, 30);
    burst(g, 250, 130, 90, '#ffd98a', r);
    burst(g, 690, 100, 75, '#f3a6a0', r);
    for (const [x, y, w, c] of [[0, 170, 130, '#20284a'], [120, 90, 110, '#2a3156'], [225, 220, 110, '#1b2342'], [560, 200, 110, '#1b2342'], [665, 110, 115, '#2a3156'], [775, 160, 130, '#20284a']] as const) {
      box(g, c, x, y, w, 460);
      windows(g, x, y, w, 330, r);
    }
    const ads = ['#c8443a', '#e9b04a', '#3e7f8c', '#d97a4e', '#e8dcc0', '#5a7a4c'];
    [[20, 300, 100, 80], [140, 250, 85, 120], [240, 330, 90, 70], [570, 300, 90, 100], [680, 260, 90, 80], [790, 310, 95, 90], [30, 400, 120, 60], [690, 360, 80, 90]].forEach(([x, y, w, h], i) => box(g, ads[i % ads.length]!, x!, y!, w!, h!));
    shape(g, '#333c66', [[400, 560], [400, 190], [430, 170], [470, 170], [500, 190], [500, 560]]);
    [['#e9b04a', 205, 62], ['#c8443a', 275, 74], ['#e8dcc0', 357, 60], ['#3e7f8c', 425, 74]].forEach(([c, y, h]) => box(g, c as string, 411, y as number, 78, h as number));
    box(g, '#c9cfdd', 447, 50, 6, 122);
    dot(g, '#fff3cf', 450, 98, 27);
    dot(g, '#ffd98a', 443, 91, 11);
    crowd(g, 500, ['#8c2f2b', '#2c4a6b', '#c08a3a', '#31493a', '#5b3a5e'], r, 1.2);
  },
  tokyo: (g, r) => {
    sky(g, '#0f1a35', '#7a4a55', r);
    box(g, '#1d2036', 0, 360, CARD_W, 200);
    windows(g, 0, 360, CARD_W, 90, r, '#e8b870', 24);
    // the way through the gate
    box(g, '#c8352b', 190, 270, 520, 34);
    for (const x of [205, 330, 535, 660]) {
      box(g, '#c8352b', x, 290, 35, 260);
      box(g, '#1c1a1c', x - 3, 525, 41, 26);
    }
    shape(g, '#3b4a5e', [[120, 262], [185, 205], [260, 160], [640, 160], [715, 205], [780, 262], [700, 246], [200, 246]]);
    shape(g, '#27313f', [[245, 164], [260, 142], [640, 142], [655, 164]]);
    dot(g, '#e2483a', 450, 385, 66, 88);
    for (let i = -3; i < 4; i++) box(g, 'rgba(110,15,12,.35)', 386, 385 + i * 22, 128, 2.5);
    box(g, '#1c1a1c', 404, 292, 92, 12);
    box(g, '#1c1a1c', 404, 466, 92, 12);
    g.fillStyle = '#1c1a1c';
    g.font = '700 58px "Hiragino Mincho ProN", serif';
    g.textAlign = 'center';
    g.fillText('雷', 450, 376);
    g.fillText('門', 450, 438);
    // the dragon
    g.lineJoin = 'round';
    for (const [w, c] of [[30, '#f1dcae'], [4, '#d0503f']] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(60, 170);
      g.bezierCurveTo(200, 10, 330, 190, 480, 90);
      g.bezierCurveTo(610, 10, 690, 110, 800, 80);
      g.stroke();
    }
    shape(g, '#f1dcae', [[790, 50], [868, 82], [792, 108]]);
    shape(g, '#d0503f', [[792, 52], [748, 22], [800, 66]]);
    dot(g, '#1c1a1c', 818, 74, 4);
    crowd(g, 520, ['#2c3a5c', '#8c2f2b', '#c9b68c', '#31493a'], r);
  },
  kingston: (g, r) => {
    sky(g, '#131d38', '#51648a', r);
    burst(g, 230, 130, 105, '#ffd98a', r);
    burst(g, 720, 150, 90, '#9fd0e8', r);
    box(g, '#d9e2ee', 0, 470, CARD_W, 160);
    box(g, '#b9ab8d', 90, 330, 720, 150);
    for (let x = 110; x < 790; x += 42) if (x < 390 || x > 480) box(g, '#f3c97c', x, 365, 18, 60);
    shape(g, '#e9eef5', [[70, 335], [120, 290], [780, 290], [830, 335]]);
    box(g, '#c8ba9b', 392, 120, 96, 360);
    shape(g, '#4a5262', [[380, 124], [440, 30], [500, 124]]);
    dot(g, '#fff6df', 440, 185, 35);
    g.strokeStyle = '#2a2420';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(440, 185);
    g.lineTo(440, 157);
    g.moveTo(440, 185);
    g.lineTo(440, 166);
    g.stroke();
    for (const y of [250, 310]) box(g, '#f3c97c', 424, y, 32, 40);
    box(g, '#5a4634', 418, 410, 44, 70);
    for (const x of [40, 850]) {
      shape(g, '#2d4a40', [[x - 55, 500], [x, 290], [x + 55, 500]]);
      shape(g, '#e9eef5', [[x - 20, 368], [x, 290], [x + 20, 368], [x, 350]]);
    }
    crowd(g, 505, ['#7a1f2b', '#22355c', '#d2a23b', '#444a55'], r);
    for (let i = 0; i < 130; i++) dot(g, 'rgba(255,255,255,.85)', r() * CARD_W, r() * CARD_H, 1 + r() * 2.6);
  },
  rio: (g, r) => {
    sky(g, '#0d1c3f', '#a35f62', r);
    burst(g, 200, 130, 100, '#ffe3a3', r);
    burst(g, 470, 85, 85, '#f0a08c', r);
    burst(g, 640, 170, 70, '#a9dccf', r);
    shape(g, '#1b2a40', [[560, 410], [680, 330], [735, 190], [770, 165], [810, 200], [850, 330], [900, 365], [900, 420], [560, 420]]);
    shape(g, '#22344c', [[0, 330], [90, 280], [200, 330], [330, 390], [430, 420], [0, 420]]);
    box(g, '#1f4d66', 0, 408, CARD_W, 110);
    for (let i = 0; i < 70; i++) box(g, 'rgba(255,220,160,.35)', r() * CARD_W, 414 + r() * 85, 20 + r() * 40, 2.5);
    for (const [y, c] of [[470, '#cfe6e4'], [496, '#f4f3ea']] as const) {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= CARD_W; x += 45) g.quadraticCurveTo(x + 22, y + (x % 90 ? 13 : -9), x + 45, y);
      g.lineTo(CARD_W, CARD_H);
      g.lineTo(0, CARD_H);
      g.fill();
    }
    box(g, '#d9bd8c', 0, 512, CARD_W, 120);
    crowd(g, 515, ['#fbf8ef', '#f1ece0', '#ffffff', '#e8e4da'], r, 1.15);
  },
  chongqing: (g, r) => {
    sky(g, '#0e1630', '#4c3a55', r, 20);
    for (let i = 0; i < 15; i++) {
      const h = 160 + r() * 200;
      box(g, i % 2 ? '#1c2440' : '#252e4e', i * 62 - 10, 430 - h, 56, h);
      windows(g, i * 62 - 10, 430 - h, 56, h, r, '#d9b578', 15);
    }
    // the stilt houses, storey on storey
    for (let k = 0; k < 6; k++) {
      const w = 470 - k * 46;
      const y = 398 - k * 43;
      box(g, '#8f4a24', 450 - w / 2, y, w, 34);
      for (let x = 450 - w / 2 + 9; x < 450 + w / 2 - 12; x += 21) box(g, '#ffcf73', x, y + 9, 12, 18);
      shape(g, '#3a2a28', [[450 - w / 2 - 26, y + 3], [450 - w / 2 + 14, y - 12], [450 + w / 2 - 14, y - 12], [450 + w / 2 + 26, y + 3]]);
    }
    box(g, '#17243c', 0, 432, CARD_W, 200);
    for (let i = 0; i < 90; i++) box(g, 'rgba(255,196,105,.45)', 220 + r() * 460, 440 + r() * 130, 14 + r() * 32, 3);
    // the river of lanterns overhead
    for (let i = 0; i < 95; i++) {
      const k = i / 95;
      const x = -20 + k * 940;
      const y = 175 - Math.sin(k * 3.6) * 105 + (r() - 0.5) * 60;
      const s = 4 + r() * 8;
      dot(g, 'rgba(255,170,80,.22)', x, y, s * 2.1);
      dot(g, '#ffc774', x, y, s, s * 1.25);
    }
    crowd(g, 545, ['#7d2620', '#283552', '#4d5a4a', '#a9793a'], r);
  },
  hoian: (g, r) => {
    sky(g, '#16203f', '#8a5a5c', r, 30);
    const walls = ['#e2ab45', '#d9983a', '#e8bb5e', '#cf8d38'];
    for (let i = 0; i < 6; i++) {
      const x = i * 152 - 8;
      const y = 180 + (i % 3) * 24;
      box(g, walls[i % 4]!, x, y, 150, 240);
      shape(g, '#6a3f33', [[x - 12, y + 6], [x + 14, y - 42], [x + 136, y - 42], [x + 162, y + 6]]);
      for (const wx of [18, 62, 106]) box(g, '#4b2f22', x + wx, y + 30, 28, 56);
      box(g, '#4b2f22', x + 30, y + 130, 90, 110);
      box(g, '#ffd58a', x + 42, y + 140, 66, 100);
    }
    const silk = ['#d9483b', '#f0b040', '#5a9a8a', '#d977a0', '#7a6bb0', '#ef7d43'];
    for (let i = 0; i < 26; i++) {
      const x = i * 36 + 4;
      const y = 124 + Math.sin(i * 0.9) * 22 + (i % 2) * 24;
      dot(g, silk[i % 6]!, x, y, 15, 18);
      box(g, '#3a241c', x - 1, y + 17, 2, 12);
      dot(g, 'rgba(255,240,200,.4)', x - 3, y - 3, 6, 9);
    }
    box(g, '#23415a', 0, 418, CARD_W, 220);
    for (let i = 0; i < 120; i++) {
      g.globalAlpha = 0.5;
      box(g, silk[i % 6]!, r() * CARD_W, 424 + r() * 200, 14 + r() * 36, 3);
    }
    g.globalAlpha = 1;
    shape(g, '#3a241c', [[260, 505], [640, 505], [590, 545], [305, 545]]);
    shape(g, '#e9d7a8', [[420, 455], [450, 430], [480, 455]]);
    box(g, '#6d2f3a', 434, 454, 32, 52);
    for (let i = 0; i < 16; i++) {
      const x = r() * CARD_W;
      const y = 455 + r() * 160;
      dot(g, 'rgba(255,190,90,.3)', x, y, 19, 11);
      dot(g, '#ffdf9a', x, y, 7, 6);
    }
  },
  egypt: (g, r) => {
    sky(g, '#0d1734', '#b0694f', r, 110);
    dot(g, 'rgba(190,220,255,.25)', 690, 92, 24);
    dot(g, '#eef6ff', 690, 92, 7);
    for (const [x, y, w] of [[610, 215, 330], [300, 165, 400], [95, 335, 150]] as const) {
      shape(g, '#d8a566', [[x, y], [x - w * 0.62, 460], [x + w * 0.1, 460]]);
      shape(g, '#7d4f3a', [[x, y], [x + w * 0.1, 460], [x + w * 0.62, 460]]);
    }
    shape(g, '#c98f55', [[0, 470], [220, 440], [480, 462], [700, 436], [900, 466], [900, 630], [0, 630]]);
    shape(g, '#a96f43', [[0, 540], [260, 505], [560, 540], [900, 500], [900, 630], [0, 630]]);
    for (const [x, s] of [[640, 1], [745, 0.85]] as const) {
      g.fillStyle = '#4a2c22';
      dot(g, '#4a2c22', x, 478, 34 * s, 17 * s);
      dot(g, '#4a2c22', x - 2, 460, 13 * s, 14 * s);
      for (const l of [-24, -14, 14, 24]) box(g, '#4a2c22', x + l * s, 480, 5 * s, 42 * s);
      shape(g, '#4a2c22', [[x + 26 * s, 480], [x + 48 * s, 436], [x + 66 * s, 440], [x + 62 * s, 449], [x + 52 * s, 450], [x + 38 * s, 490]]);
    }
    dot(g, 'rgba(255,170,70,.3)', 250, 540, 70, 36);
    shape(g, '#ffb84d', [[236, 556], [250, 506], [266, 556]]);
    crowd(g, 566, ['#efe6d2', '#2f4a63', '#8c3a2b', '#5a6b4a'], r);
  },
  home: (g, r) => {
    sky(g, '#111b36', '#4a5a86', r, 50);
    burst(g, 740, 120, 60, '#ffd98a', r);
    for (const [x, y, s, c] of [[90, 330, 0.8, '#6f4a45'], [770, 335, 0.8, '#50617a'], [420, 270, 1.35, '#9a5a45']] as const) {
      const w = 190 * s;
      box(g, c, x - w / 2, y, w, 210 * s);
      shape(g, '#e9eef5', [[x - w / 2 - 20, y + 6], [x, y - 95 * s], [x + w / 2 + 20, y + 6]]);
      for (const k of [-0.28, 0.28]) box(g, '#ffd58a', x + k * w - 20 * s, y + 38 * s, 40 * s, 46 * s);
      box(g, '#3a2a28', x - 17 * s, y + 118 * s, 34 * s, 92 * s);
    }
    shape(g, '#dfe8f3', [[0, 500], [300, 545], [620, 540], [900, 495], [900, 630], [0, 630]]);
    dot(g, '#f7fafd', 650, 520, 36);
    dot(g, '#f7fafd', 650, 468, 24);
    shape(g, '#ef7d43', [[650, 466], [680, 471], [650, 474]]);
    box(g, '#c8443a', 628, 484, 46, 9);
    for (let i = 0; i < 170; i++) dot(g, 'rgba(255,255,255,.9)', r() * CARD_W, r() * CARD_H, 1 + r() * 2.6);
  },
};

/** Paints the front of a postcard: the place, its name, a white border and a little wear. */
export function paintCard(id: WorldId, name: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CARD_W;
  c.height = CARD_H;
  const g = c.getContext('2d')!;
  const r = rng(id.length * 97 + id.charCodeAt(0));
  SCENES[id]?.(g, r);
  // printed ink is never flat
  for (let i = 0; i < 2600; i++) box(g, r() < 0.5 ? 'rgba(255,240,210,.05)' : 'rgba(20,10,20,.06)', r() * CARD_W, r() * CARD_H, 2 + r() * 9, 1 + r() * 2);
  g.strokeStyle = '#f4ecdb';
  g.lineWidth = 44;
  g.strokeRect(0, 0, CARD_W, CARD_H);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  let size = 92;
  do g.font = `italic 600 ${size--}px "Iowan Old Style", Palatino, Georgia, serif`;
  while (g.measureText(name).width > CARD_W - 150 && size > 30);
  g.lineJoin = 'round';
  g.lineWidth = 13;
  g.strokeStyle = 'rgba(40,18,22,.85)';
  g.strokeText(name, CARD_W / 2, 590);
  g.fillStyle = '#fff3d6';
  g.fillText(name, CARD_W / 2, 590);
  return c;
}
