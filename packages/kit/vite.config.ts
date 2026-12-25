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
        materials: 'src/materials/index.ts',
        shapes: 'src/shapes/index.ts',
        craft: 'src/craft/index.ts',
        mixer: 'src/mixer/index.ts',
        edit: 'src/edit/index.ts',
        planet: 'src/planet/index.ts',
        card: 'src/card/index.ts',
        'card-font': 'src/card/font.ts',
        export: 'src/export/index.ts',
        view: 'src/view/index.ts',
        galaxy: 'src/galaxy/index.ts',
        element: 'src/element/index.ts',
        'packs-cute': 'src/packs/cute/index.ts',
        'paint-worker': 'src/materials/paint-worker.ts',
      },
      formats: ['es'],
    },
    rollupOptions: {
      // three is a peer dependency: never bundle it.
      external: [/^three(\/.*)?$/, 'manifold-3d', 'fflate'],
    },
  },
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    // Vitest's default is 5 s per test. Our property tests run 20,000-100,000 cases and take
    // 2-4 s on a CI machine but 5-11 s on a busy desktop (measured, K6a); the limit only guards
    // against a test that hangs, so it fits the slowest machine. Never raise it to hide a slowdown.
    testTimeout: 30_000,
  },
});
