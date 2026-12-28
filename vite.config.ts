import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths, so the build works from any sub-folder (GitHub Pages included).
  base: './',
  // other checkouts of this project may live in there; their files must not reload this page
  server: { watch: { ignored: ['**/.claude/**'] } },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  test: { include: ['tests/**/*.test.ts'] },
});
