import { defineConfig } from 'vite';

/**
 * Single-file build of `<planedaro-planet>` for a plain script tag, three.js included:
 *
 *   <script type="module" src="https://…/planedaro-element.js"></script>
 *   <planedaro-planet code="p2.…" spin></planedaro-planet>
 *
 * The normal entries (vite.config.ts) leave three.js to the user's bundler; this one cannot.
 * manifold-3d stays out: only `carve` uses it and planets never carve.
 */
export default defineConfig({
  build: {
    target: 'es2022',
    sourcemap: true,
    emptyOutDir: false,
    minify: true,
    lib: {
      entry: { 'planedaro-element': 'src/element/index.ts' },
      formats: ['es'],
    },
    rollupOptions: {
      external: ['manifold-3d'],
      output: { codeSplitting: false },
    },
  },
});
