import { defineConfig } from 'vitest/config';

/**
 * Library build. Every public subpath (core, planet, sketch, ...) is its own entry,
 * so users only download what they import. New entries are added as milestones land.
 */
export default defineConfig({
  build: {
    target: 'es2022',
    sourcemap: true,
    emptyOutDir: true,
    lib: {
      entry: {
        core: 'src/core/index.ts',
        locales: 'src/locales/index.ts',
      },
      formats: ['es'],
    },
    rollupOptions: {
      // three is a peer dependency: never bundle it.
      external: [/^three(\/.*)?$/],
    },
  },
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
  },
});
