import { defineConfig } from 'vitest/config';

/**
 * The workshop as a page of its own (dist/index.html). `base: './'` lets the folder be served
 * from any path. The single-file build for other sites is vite.embed.config.ts.
 */
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    // three.js alone is ~700 KB; the page loads one chunk on purpose (see README).
    chunkSizeWarningLimit: 2000,
  },
  server: { port: 5174 },
  preview: { port: 4174 },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
});
