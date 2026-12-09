import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // three.js alone is ~700 KB; the lab is a dev bench, so a single chunk is fine here.
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { port: 5173 },
});
