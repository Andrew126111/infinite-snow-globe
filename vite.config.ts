import { defineConfig } from 'vitest/config';
import { recorder } from './scripts/recorder.mjs';

export default defineConfig({
  // Relative paths, so the build works from any sub-folder (GitHub Pages included).
  base: './',
  plugins: [recorder()],
  // other checkouts of this project may live in there; their files must not reload this page
  server: { watch: { ignored: ['**/.claude/**'] } },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  test: { include: ['tests/**/*.test.ts'] },
});
