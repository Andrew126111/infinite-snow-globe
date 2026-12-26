import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import { breathe } from '../../core/slices';

/**
 * What the big screens show: sixteen adverts for things that only exist in this globe. All of them
 * are drawn here; no real company, product or show appears.
 *
 * One sheet of 2048 x 1024: eight tall ones on the left (256 x 512), eight wide ones on the right
 * (512 x 256).
 */
export const TALL = ['umbrella', 'solstice', 'watch', 'reef', 'dunes', 'records', 'fern', 'cheers'] as const;
export const WIDE = ['airways', 'books', 'moon', 'pretzel', 'glass', 'kingston', 'toast', 'midnight'] as const;
export type Advert = (typeof TALL)[number] | (typeof WIDE)[number];

/** Where an advert lies on the sheet: left, bottom, width, height, 0..1. */
export function place(name: Advert): readonly [number, number, number, number] {
  const t = (TALL as readonly string[]).indexOf(name);
  if (t >= 0) return [(t % 4) / 8, t < 4 ? 0.5 : 0, 1 / 8, 0.5];
  const w = (WIDE as readonly string[]).indexOf(name);
  return [0.5 + (w % 2) / 4, 0.75 - Math.floor(w / 2) / 4, 1 / 4, 1 / 4];
}

const SERIF = 'Didot, "Bodoni MT", Georgia, serif';
const SANS = '"Avenir Next", "Gill Sans", "Trebuchet MS", sans-serif';
const HEAVY = '"Avenir Next Condensed", "Arial Narrow", Impact, sans-serif';
type G = CanvasRenderingContext2D;

export async function advertSheet(year: number): Promise<THREE.CanvasTexture> {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1024;
  const g = c.getContext('2d')!;
  const random = rng(1904);
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  const sky = (w: number, h: number, ...stops: readonly string[]): void => {
    const f = g.createLinearGradient(0, 0, 0, h);
    stops.forEach((s, i) => f.addColorStop(i / Math.max(stops.length - 1, 1), s));
    g.fillStyle = f;
    g.fillRect(0, 0, w, h);
  };
  const glow = (x: number, y: number, r: number, color: string, clear: string): void => {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, color);
    f.addColorStop(1, clear);
    g.fillStyle = f;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const text = (s: string, x: number, y: number, size: number, font: string, color: string, spread = 0, max?: number): void => {
    g.font = font.replace('{}', `${size}px`);
    g.letterSpacing = `${spread}px`;
    g.fillStyle = color;
    g.fillText(s, x, y, max);
    g.letterSpacing = '0px';
  };
  const dot = (x: number, y: number, r: number, color: string): void => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  const hills = (w: number, h: number, base: number, high: number, color: string, waves: number): void => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    const a = random() * 6;
    for (let x = 0; x <= w; x += 4) g.lineTo(x, base - high * (Math.sin((x / w) * waves * 3 + a) * 0.6 + Math.sin((x / w) * waves * 7 + a * 2) * 0.25));
    g.lineTo(w, h);
    g.fill();
  };
  const snow = (w: number, h: number, n: number, big: number): void => {
    for (let i = 0; i < n; i++) dot(random() * w, random() * h, 0.5 + random() ** 3 * big, `rgba(255,255,255,${0.25 + random() * 0.7})`);
  };

  const draw: Record<Advert, (g: G) => void> = {
    // a musical about the figure who is hidden in every globe
    umbrella: () => {
      sky(256, 512, '#0b1a2f', '#28486b', '#b9c7d2');
      glow(128, 250, 200, 'rgba(255,214,160,.5)', 'rgba(255,214,160,0)');
      snow(256, 512, 170, 2.4);
      g.fillStyle = '#0d1016';
      g.fillRect(118, 300, 20, 92);
      dot(128, 292, 13, '#0d1016');
      g.fillRect(126, 214, 4, 90);
      g.fillStyle = '#c8141a';
      g.beginPath();
      g.arc(128, 250, 88, Math.PI, 0);
      for (let i = 0; i < 4; i++) g.arc(194 - i * 44, 250, 22, 0, Math.PI, true);
      g.fill();
      text('UMBRELLA', 128, 60, 50, `700 {} ${SERIF}`, '#fff', 0, 236);
      text('WEATHER', 128, 108, 50, `700 {} ${SERIF}`, '#fff', 0, 236);
      text('A NEW MUSICAL', 128, 440, 20, `600 {} ${SANS}`, '#0b1a2f', 4);
      text('EIGHT TIMES A WEEK', 128, 470, 14, `600 {} ${SANS}`, '#0b1a2f', 2);
    },
    solstice: () => {
      sky(256, 512, '#7c1512', '#b3241a');
      glow(128, 300, 170, 'rgba(255,170,90,.55)', 'rgba(255,170,90,0)');
      g.fillStyle = '#f7efe2';
      g.beginPath();
      g.moveTo(62, 262);
      g.lineTo(194, 262);
      g.quadraticCurveTo(190, 384, 128, 386);
      g.quadraticCurveTo(66, 384, 62, 262);
      g.fill();
      g.lineWidth = 13;
      g.strokeStyle = '#f7efe2';
      g.beginPath();
      g.arc(200, 302, 26, -1.4, 1.9);
      g.stroke();
      g.fillStyle = '#3b1a0e';
      g.beginPath();
      g.ellipse(128, 264, 62, 9, 0, 0, 7);
      g.fill();
      g.lineWidth = 5;
      g.strokeStyle = 'rgba(255,240,220,.6)';
      for (const x of [104, 130, 156]) {
        g.beginPath();
        g.moveTo(x, 240);
        g.bezierCurveTo(x - 20, 216, x + 22, 196, x, 166);
        g.stroke();
      }
      text('Café Solstice', 128, 78, 42, `italic 600 {} ${SERIF}`, '#fff3df');
      text('OPEN ALL NIGHT', 128, 126, 18, `600 {} ${SANS}`, '#ffd9a8', 4);
      text('Warm up.', 128, 446, 44, `600 {} ${SERIF}`, '#fff3df');
    },
    watch: () => {
      sky(256, 512, '#060709', '#15181d');
      glow(128, 220, 150, 'rgba(210,190,150,.32)', 'rgba(210,190,150,0)');
      g.strokeStyle = '#d9c08a';
      g.lineWidth = 9;
      g.beginPath();
      g.arc(128, 220, 92, 0, 7);
      g.stroke();
      dot(128, 220, 86, '#0d1a2c');
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.lineWidth = i % 3 ? 3 : 7;
        g.beginPath();
        g.moveTo(128 + Math.cos(a) * 66, 220 + Math.sin(a) * 66);
        g.lineTo(128 + Math.cos(a) * 80, 220 + Math.sin(a) * 80);
        g.stroke();
      }
      // one minute to twelve
      g.strokeStyle = '#f3e7cc';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(128, 220);
      g.lineTo(127, 176);
      g.stroke();
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(128, 220);
      g.lineTo(121, 152);
      g.stroke();
      text('HOLLOWAY & SON', 128, 380, 25, `600 {} ${SERIF}`, '#e6d3a4', 1, 236);
      text('There is still a minute.', 128, 424, 21, `italic {} ${SERIF}`, '#c9c3b4');
    },
    reef: () => {
      sky(256, 512, '#59c6cf', '#0a6f93', '#04253f');
      for (let i = 0; i < 5; i++) {
        g.fillStyle = 'rgba(220,255,250,.07)';
        g.beginPath();
        g.moveTo(40 + i * 44, 0);
        g.lineTo(66 + i * 44, 0);
        g.lineTo(150 + i * 52, 512);
        g.lineTo(60 + i * 52, 512);
        g.fill();
      }
      // a whale
      g.fillStyle = '#062438';
      g.beginPath();
      g.moveTo(24, 262);
      g.bezierCurveTo(56, 196, 160, 196, 208, 246);
      g.quadraticCurveTo(226, 240, 240, 212);
      g.quadraticCurveTo(246, 240, 252, 262);
      g.quadraticCurveTo(226, 262, 206, 262);
      g.bezierCurveTo(150, 304, 60, 304, 24, 262);
      g.fill();
      hills(256, 512, 450, 26, '#021421', 2);
      text('THE', 128, 60, 20, `600 {} ${SANS}`, '#e9ffff', 6);
      text('DROWNED CITY', 128, 98, 38, `700 {} ${HEAVY}`, '#e9ffff', 1, 236);
      text('AQUARIUM', 128, 134, 24, `600 {} ${SANS}`, '#e9ffff', 5);
    },
    dunes: () => {
      sky(256, 512, '#141a3f', '#8b3f5e', '#f2a352', '#f7d28c');
      dot(176, 252, 26, '#fff1cc');
      g.fillStyle = '#7a3a24';
      g.beginPath();
      g.moveTo(16, 340);
      g.lineTo(92, 236);
      g.lineTo(170, 340);
      g.fill();
      g.fillStyle = '#4d2219';
      g.beginPath();
      g.moveTo(92, 236);
      g.lineTo(170, 340);
      g.lineTo(108, 340);
      g.fill();
      hills(256, 512, 352, 14, '#c0672f', 1.4);
      hills(256, 512, 410, 20, '#7d3a20', 1.8);
      text('CAIRO', 128, 72, 66, `600 {} ${SERIF}`, '#fff4dc', 4, 236);
      text('already in the new year', 128, 120, 19, `italic {} ${SERIF}`, '#ffe6bd');
      text('NIGHT MAIL AIRWAYS', 128, 474, 17, `600 {} ${SANS}`, '#ffe6bd', 2);
    },
    records: () => {
      sky(256, 512, '#f1b51c', '#e88f12');
      dot(128, 236, 104, '#121212');
      g.strokeStyle = 'rgba(255,255,255,.09)';
      g.lineWidth = 1.5;
      for (let r = 44; r < 102; r += 5) {
        g.beginPath();
        g.arc(128, 236, r, 0, 7);
        g.stroke();
      }
      dot(128, 236, 36, '#c5281c');
      dot(128, 236, 5, '#f1b51c');
      text('LODESTAR', 128, 400, 56, `800 {} ${HEAVY}`, '#121212', 0, 236);
      text('RECORDS', 128, 448, 50, `800 {} ${HEAVY}`, '#121212', 2, 236);
      text('SIDE B OF THE NIGHT', 128, 70, 19, `700 {} ${SANS}`, '#121212', 2);
    },
    fern: () => {
      sky(256, 512, '#f3efe6', '#dfe6d6');
      g.strokeStyle = '#2f5b3a';
      for (const [x, lean, high] of [[128, 0, 300], [92, -0.35, 230], [166, 0.35, 240]] as const) for (let i = 0; i < 26; i++) {
        const k = i / 26;
        const px = x + lean * k * 200;
        const py = 430 - k * high;
        const l = (1 - k) * 46 + 5;
        g.lineWidth = 6 * (1 - k) + 1.5;
        g.beginPath();
        g.moveTo(px - l, py - l * 0.5);
        g.quadraticCurveTo(px, py + 5, px + l, py - l * 0.5);
        g.stroke();
      }
      text('FERN HOUSE', 128, 62, 36, `600 {} ${SERIF}`, '#24462d', 1, 236);
      text('FLOWERS IN JANUARY', 128, 474, 18, `600 {} ${SANS}`, '#24462d', 2);
    },
    // two more faces of midnight, so that the square is not one word repeated
    cheers: () => {
      sky(256, 512, '#050a1c', '#0b1c45', '#142c5e');
      const burst = (x: number, y: number, r: number, color: string): void => {
        for (let i = 0; i < 64; i++) {
          const a = random() * 6.3;
          const l = r * (0.55 + random() * 0.45);
          g.strokeStyle = color;
          g.lineWidth = 0.8 + random() * 1.4;
          g.beginPath();
          g.moveTo(x + Math.cos(a) * l * 0.35, y + Math.sin(a) * l * 0.35);
          g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
          g.stroke();
          dot(x + Math.cos(a) * l, y + Math.sin(a) * l, 1.8, '#fff6dc');
        }
      };
      burst(84, 92, 82, '#f2c14e');
      burst(196, 158, 58, '#f0e2b8');
      burst(150, 446, 66, '#d99a2b');
      text('HAPPY', 128, 246, 62, `600 {} ${SERIF}`, '#ffdf94', 1, 236);
      text('NEW', 128, 306, 62, `600 {} ${SERIF}`, '#ffdf94', 6, 236);
      text('YEAR', 128, 366, 62, `600 {} ${SERIF}`, '#ffdf94', 3, 236);
    },
    airways: () => {
      sky(512, 256, '#0a1c4d', '#1f58b8', '#7fb8ec');
      for (let i = 0; i < 9; i++) glow(random() * 512, 210 + random() * 50, 60 + random() * 50, 'rgba(255,255,255,.75)', 'rgba(255,255,255,0)');
      g.fillStyle = '#fff';
      g.beginPath();
      g.moveTo(330, 112);
      g.lineTo(478, 76);
      g.lineTo(492, 82);
      g.lineTo(420, 116);
      g.lineTo(440, 164);
      g.lineTo(424, 166);
      g.lineTo(386, 126);
      g.lineTo(352, 132);
      g.fill();
      text('NIGHT MAIL', 160, 74, 48, `700 {} ${SANS}`, '#fff', 0, 290);
      text('AIRWAYS', 160, 116, 32, `500 {} ${SANS}`, '#cfe4ff', 8);
      text('Midnight, 24 times a night', 176, 222, 24, `600 {} ${SANS}`, '#0a1c4d', 0, 330);
    },
    books: () => {
      sky(512, 256, '#0f0f12', '#1c1a22');
      const spines = ['#8c2f24', '#d9b36a', '#2f4f63', '#e6dfd0', '#5b6b3e', '#b5602a', '#394a7a', '#c9c2b2'];
      for (let i = 0, x = 306; i < 9; i++) {
        const w = 14 + random() * 12;
        const h = 118 + random() * 60;
        g.fillStyle = spines[i % 8]!;
        g.fillRect(x, 214 - h, w, h);
        g.fillStyle = 'rgba(0,0,0,.25)';
        g.fillRect(x + 3, 214 - h + 18, w - 6, 5);
        x += w + 2;
      }
      g.fillStyle = '#6d5a3c';
      g.fillRect(288, 214, 208, 6);
      text('Night Books', 152, 104, 48, `italic 600 {} ${SERIF}`, '#f2e6cc');
      text('ONE MORE CHAPTER', 152, 160, 20, `600 {} ${SANS}`, '#c9a56a', 3);
    },
    moon: () => {
      sky(512, 256, '#d9e6f2', '#f6f2ea');
      dot(396, 128, 88, '#f3c64b');
      dot(432, 106, 78, '#e6ebee');
      text('THE PAPER MOON', 164, 100, 36, `600 {} ${SERIF}`, '#23304a', 0, 290);
      text('Write to someone.', 164, 152, 28, `italic {} ${SERIF}`, '#23304a');
    },
    pretzel: () => {
      sky(512, 256, '#f6c945', '#f2a91f');
      g.strokeStyle = '#8a4513';
      g.lineWidth = 26;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(66, 190);
      g.bezierCurveTo(230, 150, 236, 40, 176, 46);
      g.bezierCurveTo(140, 52, 140, 104, 126, 130);
      g.bezierCurveTo(112, 104, 112, 52, 76, 46);
      g.bezierCurveTo(16, 40, 22, 150, 186, 190);
      g.stroke();
      g.lineCap = 'butt';
      for (let i = 0; i < 30; i++) dot(60 + random() * 130, 50 + random() * 130, 2.2, 'rgba(255,250,235,.8)');
      text('HOT', 356, 84, 84, `800 {} ${HEAVY}`, '#a11d12', 2);
      text('SALTED', 356, 160, 72, `800 {} ${HEAVY}`, '#a11d12', 1, 260);
      text('ON EVERY CORNER', 356, 216, 21, `700 {} ${SANS}`, '#5a2a08', 2);
    },
    glass: () => {
      sky(512, 256, '#23150d', '#4a2a16');
      glow(120, 124, 130, 'rgba(255,190,110,.6)', 'rgba(255,190,110,0)');
      const f = g.createRadialGradient(96, 88, 6, 120, 116, 84);
      f.addColorStop(0, '#ffffff');
      f.addColorStop(0.25, '#b9d6ea');
      f.addColorStop(1, '#1c3450');
      g.fillStyle = f;
      g.beginPath();
      g.arc(120, 116, 78, 0, 7);
      g.fill();
      g.fillStyle = '#5b3118';
      g.fillRect(66, 184, 108, 34);
      snow(0, 0, 0, 0);
      for (let i = 0; i < 60; i++) {
        const a = random() * 6.3;
        const r = Math.sqrt(random()) * 70;
        dot(120 + Math.cos(a) * r, 116 + Math.sin(a) * r, 1.6, '#fff');
      }
      text('SAND & GLASS', 350, 104, 42, `600 {} ${SERIF}`, '#ffe2b8', 1, 290);
      text('Worlds, made by hand', 350, 154, 25, `italic {} ${SERIF}`, '#e8bd8a');
    },
    toast: () => {
      sky(512, 256, '#e9c56a', '#c98f2c');
      for (let i = 0; i < 90; i++) dot(random() * 512, random() * 256, 1 + random() ** 2 * 9, `rgba(255,248,220,${0.12 + random() * 0.4})`);
      text(`Hello, ${year}.`, 256, 116, 84, `italic 600 {} ${SERIF}`, '#3a2206', 0, 470);
      text('FROM EVERYONE ON THIS STREET', 256, 190, 22, `600 {} ${SANS}`, '#3a2206', 3);
    },
    kingston: () => {
      sky(512, 256, '#10253f', '#3e6d8f', '#e2b48a');
      hills(512, 256, 206, 8, '#22384a', 2);
      // limestone and a clock tower
      g.fillStyle = '#c8bda4';
      g.fillRect(330, 96, 44, 118);
      g.fillRect(276, 146, 170, 68);
      g.fillStyle = '#5d6b6c';
      g.beginPath();
      g.moveTo(322, 98);
      g.lineTo(352, 44);
      g.lineTo(382, 98);
      g.fill();
      dot(352, 118, 12, '#f7edd2');
      g.fillStyle = '#ffcf7a';
      for (let i = 0; i < 6; i++) if (i !== 2 && i !== 3) g.fillRect(286 + i * 27, 166, 12, 26);
      snow(512, 256, 150, 2);
      text('KINGSTON', 142, 92, 46, `600 {} ${SERIF}`, '#fff6e2', 2, 250);
      text('The lake is frozen.', 142, 138, 22, `italic {} ${SERIF}`, '#e9eef0');
      text('Come anyway.', 142, 166, 22, `italic {} ${SERIF}`, '#e9eef0');
    },
    // every screen changes to this one at midnight
    midnight: () => {
      sky(512, 256, '#1b0d2a', '#5b1530', '#a8341f');
      for (let i = 0; i < 260; i++) {
        g.save();
        g.translate(random() * 512, random() * 256);
        g.rotate(random() * 6);
        g.fillStyle = ['#ffd36b', '#fff2cf', '#f0a02c', '#ff7a59', '#9fd0ff'][Math.floor(random() * 5)]!;
        g.fillRect(-4, -2, 3 + random() * 8, 2 + random() * 4);
        g.restore();
      }
      text(String(year), 256, 122, 170, `800 {} ${HEAVY}`, '#fff6dd', 4);
      text('HAPPY NEW YEAR', 256, 218, 30, `700 {} ${SANS}`, '#ffdf96', 6);
    },
  };
  for (const name of [...TALL, ...WIDE]) {
    const [u, v, w, h] = place(name);
    g.save();
    g.translate(u * 2048, (1 - v - h) * 1024);
    g.beginPath();
    g.rect(0, 0, w * 2048, h * 1024);
    g.clip();
    draw[name](g);
    g.restore();
    await breathe();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
