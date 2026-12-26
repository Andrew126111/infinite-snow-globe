import { type Sheet, type Spot, write } from './prints';

type G = CanvasRenderingContext2D;

/**
 * Invented shops: a kind of goods, or goods and a made-up name. Each name was looked up on the web and
 * no business of that name turned up (see REFERENCE.md).
 */
export const SHOPS = ['飴 初霜飴', '豆菓子 こがらし庵', '扇子 月待堂', '和紙 柊紙堂', 'あられ 風待屋', 'だるま 七転堂', '手ぬぐい 水面染', '人形焼', '玩具 千鳥玩具', '羽子板', '縁起物 雪待屋', '櫛 かんざし'] as const;
/** Wishes on the white lanterns. The real ones carry the names of people and firms who gave them. */
const WISHES = ['家内安全', '無病息災', '開運招福', '商売繁盛', '心願成就', '五穀豊穣'] as const;
/** Food stalls in the temple yard. */
const FOOD = ['たこ焼き', '甘酒', '焼きそば', 'りんご飴', 'お好み焼き', '焼きとうもろこし'] as const;

export interface Art {
  raimon: Spot; kobuna: Spot; hall: Spot; side: Spot; wish: Spot[]; red: Spot; nakaL: Spot; nakaR: Spot; shops: Spot[]; corner: Spot; stripe: Spot;
  plaqueGate: Spot; plaqueHozo: Spot; plaqueHall: Spot; stone: Spot; noren: Spot[]; food: Spot[]; cloth: Spot[]; shutter: Spot[]; goods: Spot[]; stall: Spot; spring: Spot; ema: Spot; post: Spot[]; bulb: Spot; night: Spot[];
}

const noiseDots = (g: G, w: number, h: number, colour: string, n: number, r: number, seed = 1): void => {
  g.fillStyle = colour;
  let s = seed * 7919;
  const next = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) g.fillRect(next() * w, next() * h, r * (0.4 + next()), r * (0.4 + next()));
};
/** Paper stretched over rings: a fine dark line at every rib. */
const ribs = (g: G, w: number, h: number, n: number, a = 0.16): void => {
  g.fillStyle = `rgba(30,0,0,${a})`;
  for (let i = 0; i <= n; i++) g.fillRect(0, (i / n) * h - 1, w, 2.4);
};

/** Draws everything that is written in this place. Real names appear only where the real place shows them. */
export async function paintSheet(sheet: Sheet, breathe: () => Promise<void>): Promise<Art> {
  const big = (front: string, back: string, size: number, step: number): Spot =>
    sheet.add(1000, 500, (g, w, h) => {
      g.fillStyle = '#d3200f';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#16100e';
      g.fillRect(0, 0, w, h * 0.05);
      g.fillRect(0, h * 0.95, w, h * 0.05);
      // the front is in the middle of the picture, the back is on its seam
      write(g, front, w / 2, h / 2, { ink: '#120d0c', size, line: '#f4ede0', wide: 12, down: true, step, bold: 16 });
      for (const x of [0, w]) write(g, back, x, h / 2, { ink: '#120d0c', size: 92, line: '#f4ede0', wide: 5, down: true, step: 100, bold: 5 });
      ribs(g, w, h, 34);
    });
  const raimon = big('雷門', '風雷神門', 236, 214);
  const kobuna = big('小舟町', '', 168, 146);
  await breathe();
  const hall = big('志ん橋', '', 168, 146);
  const side = sheet.add(500, 250, (g, w, h) => {
    g.fillStyle = '#17120e';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8c873';
    for (let i = 0; i < 4; i++) {
      const x = (i + 0.5) * (w / 4);
      g.beginPath();
      g.ellipse(x, h / 2, 46, 74, 0, 0, 7);
      g.fill();
    }
    ribs(g, w, h, 12, 0.5);
  });
  const wish = WISHES.map((t, i) => sheet.add(360, 230, (g, w, h) => {
    g.fillStyle = '#f7ead0';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b1512';
    g.fillRect(0, 0, w, 9);
    g.fillRect(0, h - 9, w, 9);
    const ink = i === 2 ? '#c1190d' : '#15100e';
    write(g, t, w / 2, h / 2, { ink, size: 50, down: true, step: 51, bold: 4 });
    ribs(g, w, h, 16, 0.12);
  }));
  const red = sheet.add(200, 130, (g, w, h) => {
    g.fillStyle = '#e02413';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff3e2';
    g.fillRect(0, h * 0.6, w, 5);
    for (let x = 0; x < w; x += 25) {
      g.beginPath();
      g.moveTo(x, h * 0.6);
      g.lineTo(x + 12, h * 0.42);
      g.lineTo(x + 25, h * 0.6);
      g.fill();
    }
    g.fillStyle = '#17120e';
    g.fillRect(0, 0, w, 9);
    g.fillRect(0, h - 9, w, 9);
    ribs(g, w, h, 9);
  });
  await breathe();
  // the street's own box signs; on the left they are read from right to left, as in the real street
  const naka = (text: string): Spot => sheet.add(380, 170, (g, w, h) => {
    g.fillStyle = '#f6f8f6';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(80,120,110,.35)';
    g.lineWidth = 2;
    for (let y = -20; y < h + 20; y += 36) for (let x = -20; x < w + 40; x += 62) {
      const o = (Math.round(y / 36) % 2) * 31;
      g.beginPath();
      g.moveTo(x + o, y); g.lineTo(x + 16 + o, y - 18); g.lineTo(x + 46 + o, y - 18); g.lineTo(x + 62 + o, y);
      g.stroke();
    }
    write(g, text, w / 2, h / 2 + 2, { ink: '#0e0d0e', size: 100, step: 112, bold: 9 });
  });
  const nakaR = naka('仲見世');
  const nakaL = naka('世見仲');
  const inks = ['#17151a', '#a01c12', '#17151a', '#23406b'];
  const shops = SHOPS.map((t, i) => sheet.add(500, 84, (g, w, h) => {
    g.fillStyle = i % 5 === 3 ? '#f6ecd2' : '#fbfaf3';
    g.fillRect(0, 0, w, h);
    const [a, name] = t.split(' ');
    if (name) {
      write(g, a!, 104, h / 2, { ink: '#a8231a', size: 34, font: 'plain' });
      write(g, name, 320, h / 2 + 1, { ink: inks[i % 4]!, size: 54, step: 60, bold: 2 });
    } else write(g, a!, w / 2, h / 2 + 1, { ink: inks[i % 4]!, size: 56, step: 82, bold: 2 });
    g.fillStyle = '#8d8a80';
    g.fillRect(0, 0, 4, h);
    g.fillRect(w - 4, 0, 4, h);
  }));
  const corner = sheet.add(120, 84, (g, w, h) => {
    g.fillStyle = '#fbfaf3';
    g.fillRect(0, 0, w, h);
    write(g, '迎春', w / 2, h / 2, { ink: '#b3190e', size: 46, step: 50, bold: 2 });
  });
  const stripe = sheet.add(400, 24, (g, w, h) => {
    ['#2f7d57', '#e9e4d3', '#b98a2f', '#5a3f74', '#e9e4d3'].forEach((c, i) => {
      g.fillStyle = c;
      for (let x = i * 40; x < w; x += 200) g.fillRect(x, 0, 40, h);
    });
  });
  await breathe();
  const plaque = (text: string, w0: number, h0: number, down: boolean, size: number, back: string, ink: string): Spot => sheet.add(w0, h0, (g, w, h) => {
    g.fillStyle = '#b88a35';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d1712';
    g.fillRect(9, 9, w - 18, h - 18);
    g.fillStyle = back;
    g.fillRect(20, 20, w - 40, h - 40);
    write(g, text, w / 2, h / 2, { ink, size, down, step: size * 1.14, bold: 2 });
  });
  const plaqueGate = plaque('山龍金', 320, 150, false, 78, '#0f4a38', '#e8c05a');
  const plaqueHozo = plaque('浅草寺', 150, 300, true, 78, '#caa04c', '#171310');
  const plaqueHall = plaque('施無畏', 320, 130, false, 72, '#22201c', '#e8c05a');
  const stone = sheet.add(100, 500, (g, w, h) => {
    g.fillStyle = '#83827f';
    g.fillRect(0, 0, w, h);
    noiseDots(g, w, h, 'rgba(30,30,34,.35)', 1500, 3);
    noiseDots(g, w, h, 'rgba(230,230,230,.3)', 900, 3, 5);
    write(g, '金龍山浅草寺', w / 2, h / 2, { ink: '#3a3a3a', size: 66, down: true, step: 74, bold: 3 });
  });
  const noren = [['#1f2d52', '福'], ['#7c1d1a', '寿'], ['#2c4a3a', '春']].map(([c, t]) => sheet.add(240, 110, (g, w, h) => {
    g.fillStyle = c!;
    g.fillRect(0, 0, w, h);
    write(g, t!, w / 2, h / 2, { ink: '#f1e8d6', size: 66, bold: 2 });
    g.fillStyle = 'rgba(0,0,0,.55)';
    for (let i = 1; i < 4; i++) g.fillRect((i * w) / 4 - 1, 24, 2, h);
  }));
  const food = FOOD.map((t, i) => sheet.add(480, 104, (g, w, h) => {
    g.fillStyle = ['#c9200f', '#f3e7c9', '#e0a01c', '#c9200f', '#1f5a3d', '#e0a01c'][i]!;
    g.fillRect(0, 0, w, h);
    write(g, t, w / 2, h / 2, { ink: i % 2 && i !== 3 ? '#a3160b' : '#fff6e0', size: t.length > 6 ? 50 : 70, step: t.length > 6 ? 54 : 78, bold: 5, font: 'plain' });
  }));
  await breathe();
  const cloth = [['#c4281a', '#f0e6d2'], ['#2b5b8c', '#eef0ec'], ['#d79b20', '#f4ead0'], ['#2f7a55', '#eef0e4']].map(([a, c]) => sheet.add(200, 60, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? a! : c!;
      g.fillRect((i * w) / 8, 0, w / 8 + 1, h);
    }
  }));
  // roller shutters with painted waves and plants, as on the closed shops
  const shutter = [0, 1].map((k) => sheet.add(300, 250, (g, w, h) => {
    g.fillStyle = k ? '#7f8a87' : '#33507c';
    g.fillRect(0, 0, w, h);
    g.lineWidth = 4;
    for (let i = 0; i < 12; i++) for (let r = 34; r > 6; r -= 10) {
      g.strokeStyle = k ? 'rgba(226,222,205,.7)' : 'rgba(228,214,178,.75)';
      g.beginPath();
      g.arc(((i * 61) % w) + (i % 3) * 9, h - ((i * 37) % (h * 0.7)), r, Math.PI, 0);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,.22)';
    for (let y = 0; y < h; y += 9) g.fillRect(0, y, w, 3);
  }));
  // shelves full of small things, seen from a few metres away
  const goods = [0, 1, 2, 3].map((k) => sheet.add(380, 230, (g, w, h) => {
    g.fillStyle = '#4a2c1a';
    g.fillRect(0, 0, w, h);
    let s = 77 + k * 1331;
    const next = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    const colours = [['#d8301f', '#f2e2c0', '#e6b23a', '#2f6d9c', '#f4f0e6'], ['#efe6cf', '#7a2a5c', '#d8301f', '#3d7a4e', '#e6b23a'], ['#c8281a', '#c8281a', '#f1e9da', '#d9a433', '#222'], ['#e9dcc0', '#b8763a', '#8d3b22', '#f3ead6', '#d8301f']][k]!;
    for (let r = 0; r < 4; r++) {
      const y = (r * h) / 4;
      g.fillStyle = '#ffe9c4';
      g.globalAlpha = 0.32;
      g.fillRect(0, y, w, h / 4);
      g.globalAlpha = 1;
      for (let x = 3; x < w;) {
        const c = 9 + next() * 17;
        const t = 16 + next() * 28;
        g.fillStyle = colours[Math.floor(next() * 5)]!;
        const y1 = y + h / 4 - 6 - t;
        if (k === 2) {
          // round red dolls with a pale face, now and then a white one
          g.fillStyle = next() < 0.16 ? '#efe6d6' : '#b9241a';
          g.beginPath(); g.arc(x + c * 0.7, y + h / 4 - 6 - c * 0.7, c * 0.75, 0, 7); g.fill();
          g.fillStyle = '#f6e6cf';
          g.beginPath(); g.ellipse(x + c * 0.7, y + h / 4 - 8 - c * 0.86, c * 0.42, c * 0.27, 0, 0, 7); g.fill();
          g.fillStyle = '#1a1210';
          // the same stern face as the ones in front: eyes, slanted brows, a golden mark on the belly
          const [fx, fy] = [x + c * 0.7, y + h / 4 - 8 - c * 0.86];
          for (const e of [-1, 1]) {
            g.fillRect(fx + e * c * 0.17 - c * 0.05, fy - c * 0.02, c * 0.1, c * 0.13);
            g.lineWidth = c * 0.09;
            g.strokeStyle = '#1a1210';
            g.beginPath(); g.moveTo(fx + e * c * 0.07, fy - c * 0.08); g.lineTo(fx + e * c * 0.31, fy - c * 0.17); g.stroke();
            g.strokeStyle = '#d2a63e';
            g.lineWidth = c * 0.07;
            g.beginPath(); g.moveTo(fx + e * c * 0.12, fy + c * 0.36); g.lineTo(fx + e * c * 0.3, fy + c * 0.46); g.stroke();
          }
          g.fillStyle = '#d2a63e';
          g.fillRect(fx - c * 0.04, fy + c * 0.36, c * 0.08, c * 0.26);
        } else {
          g.fillRect(x, y1, c, t);
          g.fillStyle = colours[Math.floor(next() * 5)]!;
          g.fillRect(x + 2, y1 + t * 0.3, c - 4, t * 0.25);
          g.fillStyle = 'rgba(0,0,0,.3)';
          g.fillRect(x + c - 2, y1, 2, t);
        }
        x += c + 2 + next() * 3;
      }
      g.fillStyle = '#2c190e';
      g.fillRect(0, y + h / 4 - 6, w, 6);
    }
  }));
  await breathe();
  const stall = sheet.add(500, 96, (g, w, h) => {
    g.fillStyle = '#22325a';
    g.fillRect(0, 0, w, h);
    write(g, '縁起物', 130, h / 2, { ink: '#f3e6c6', size: 56, step: 62, bold: 3 });
    write(g, '雪の玉', 366, h / 2, { ink: '#fff', size: 56, step: 62, bold: 3 }); // "balls of snow"
  });
  const spring = sheet.add(90, 330, (g, w, h) => {
    g.fillStyle = '#b81d10';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f5ecd9';
    g.fillRect(6, 6, w - 12, h - 12);
    write(g, '謹賀新年', w / 2, h / 2, { ink: '#1a1512', size: 60, down: true, step: 74, bold: 3 });
  });
  const ema = sheet.add(120, 90, (g, w, h) => {
    g.fillStyle = '#c99a62';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(90,50,20,.35)';
    for (let y = 8; y < h; y += 13) g.fillRect(0, y, w, 2);
    write(g, '福', w / 2, h / 2, { ink: '#b3190e', size: 54, bold: 2 });
  });
  const post = ['福', '寿', '夢', '笑'].map((t) => sheet.add(90, 90, (g, w, h) => {
    g.fillStyle = '#f7f1e2';
    g.fillRect(0, 0, w, h);
    write(g, t, w / 2, h / 2, { ink: '#1a1512', size: 62, bold: 3 });
  }));
  const bulb = sheet.add(16, 16, (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
  });
  // signs of the houses behind: only kinds of places, no names
  const night = [['酒', '#f0e4c4', '#1a1512'], ['うなぎ', '#8d1a12', '#fff2d8'], ['そば', '#f3efe2', '#1a1512'], ['旅館', '#20406a', '#f2f2ea'], ['天ぷら', '#e3b23c', '#2a1408'], ['喫茶', '#254a35', '#f3ecd8'], ['銭湯', '#efe9dc', '#23406b'], ['寿司', '#20283a', '#f5efe0']].map(([t, a, c]) => sheet.add(74, 230, (g, w, h) => {
    g.fillStyle = a!;
    g.fillRect(0, 0, w, h);
    write(g, t!, w / 2, h / 2, { ink: c!, size: 56, down: true, step: 66, bold: 2, font: 'plain' });
  }));
  return { raimon, kobuna, hall, side, wish, red, nakaL, nakaR, shops, corner, stripe, plaqueGate, plaqueHozo, plaqueHall, stone, noren, food, cloth, shutter, goods, stall, spring, ema, post, bulb, night };
}
