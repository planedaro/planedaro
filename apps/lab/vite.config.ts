import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // three.js alone is ~700 KB; the lab is a dev bench, so a single chunk is fine here.
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        main: 'index.html',
        craft: 'craft.html',
        mixer: 'mixer.html',
        fingerprint: 'fingerprint.html',
        golden: 'golden.html',
        gallery: 'gallery.html',
        living: 'living.html',
        element: 'element.html',
        export: 'export.html',
        galaxy: 'galaxy.html',
      },
    },
  },
  // manifold-3d ships its own .wasm next to the JS; let Vite serve it as an asset.
  optimizeDeps: { exclude: ['manifold-3d'] },
  server: { port: 5173 },
});
