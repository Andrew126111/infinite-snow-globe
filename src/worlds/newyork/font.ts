/** A 5 x 7 lamp alphabet: one number per row, five bits, leftmost lamp first. */
const GLYPHS: Record<string, readonly number[]> = {
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31], '3': [31, 2, 4, 2, 1, 17, 14], '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14], '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8], '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12],
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [28, 18, 17, 17, 17, 18, 28], E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 17, 10, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31], '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], '-': [0, 0, 0, 31, 0, 0, 0], "'": [12, 4, 8, 0, 0, 0, 0], '*': [0, 4, 21, 14, 21, 4, 0], ' ': [0, 0, 0, 0, 0, 0, 0],
};
export const GLYPH = { w: 5, h: 7, step: 6 } as const;

/** Lights the lamps of a text in a board of `w` x `h` lamps. Row 0 is the bottom row, as in a texture. */
export function writeLamps(board: Uint8Array, w: number, h: number, text: string, x: number, y: number, scale = 1): void {
  [...text].forEach((letter, k) => {
    const rows = GLYPHS[letter] ?? GLYPHS[' ']!;
    for (let r = 0; r < GLYPH.h * scale; r++)
      for (let c = 0; c < GLYPH.w * scale; c++) {
        if (!((rows[Math.floor(r / scale)]! >> (4 - Math.floor(c / scale))) & 1)) continue;
        const px = x + k * GLYPH.step * scale + c;
        const py = y + GLYPH.h * scale - 1 - r;
        if (px >= 0 && px < w && py >= 0 && py < h) board[py * w + px] = 255;
      }
  });
}
export const lampWidth = (text: string, scale = 1): number => (text.length * GLYPH.step - 1) * scale;
