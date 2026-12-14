import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Single-file build for any web site: dist-embed/planedaro-workshop.js, three.js and the paint
 * worker inside, plus LICENSE.txt with the licenses of everything bundled. A site copies both
 * files and writes:
 *
 *   <script type="module" src="/planedaro/planedaro-workshop.js"></script>
 *   <planedaro-workshop lang="en"></planedaro-workshop>
 */
const require = createRequire(import.meta.url);
const kitRequire = createRequire(require.resolve('@planedaro/kit/package.json'));

/**
 * License text of a package as installed (fflate is resolved from the kit, which owns it).
 * Walks up from the package's entry file, since not every package exports its package.json.
 */
function licenseOf(name: string, from = kitRequire): string {
  let dir = dirname(from.resolve(name));
  while (!existsSync(join(dir, 'LICENSE'))) {
    const up = dirname(dir);
    if (up === dir) throw new Error(`No LICENSE found for ${name}`);
    dir = up;
  }
  return readFileSync(join(dir, 'LICENSE'), 'utf8').trim();
}

const BANNER = `/*! Planedaro workshop. MIT License, Copyright (c) The Planedaro Authors.
 * Includes three.js (MIT, Copyright (c) three.js authors) and fflate (MIT, Copyright (c) Arjun Barrett).
 * License texts: LICENSE.txt next to this file. */`;

/** Writes LICENSE.txt next to the bundle. */
function licenses(): Plugin {
  return {
    name: 'planedaro-licenses',
    apply: 'build',
    generateBundle() {
      const own = readFileSync(new URL('../../LICENSE', import.meta.url), 'utf8').trim();
      const parts = [
        `Planedaro (@planedaro/kit, @planedaro/workshop)\n\n${own}`,
        `three.js\n\n${licenseOf('three', require)}`,
        `fflate\n\n${licenseOf('fflate')}`,
      ];
      this.emitFile({ type: 'asset', fileName: 'LICENSE.txt', source: parts.join('\n\n---\n\n') + '\n' });
    },
  };
}

export default defineConfig({
  plugins: [licenses()],
  build: {
    target: 'es2022',
    outDir: 'dist-embed',
    emptyOutDir: true,
    sourcemap: false,
    minify: true,
    lib: {
      entry: { 'planedaro-workshop': 'src/index.ts' },
      formats: ['es'],
    },
    rollupOptions: {
      // Planets never carve, so manifold-3d (only `carve` needs it) stays out.
      external: ['manifold-3d'],
      // Library mode keeps whitespace in ES output by default; this file is for browsers only.
      output: { codeSplitting: false, postBanner: BANNER, minify: true },
    },
  },
});
