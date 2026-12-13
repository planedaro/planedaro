import { expect, test } from '@playwright/test';

// K8: save and share. Every file the kit writes (planet PNG, card PNG, GLB, .planet.json) opens
// the same planet again; three.js's own GLTFLoader reads our GLB with every triangle and the
// spin animation; and the GLB bytes made in the browser equal the bytes made in Node.
test('export: every file opens the planet again, GLB reads in three.js, same bytes as Node', async ({
  page,
}, info) => {
  const q = (info.project.metadata as { query?: string }).query ?? '';
  test.skip(q === '' && !process.env.PLANEDARO_REAL_GPU, 'WebGPU project needs a real GPU');
  await page.goto(`export.html${q}`);
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  const r = await page.evaluate(() => window.exportAll(0));
  expect(r.code.startsWith('p2.')).toBe(true);
  const files = Object.entries(r.files);
  expect(files.map(([name]) => name).sort()).toEqual(
    ['buhar-dairesi-card.png', 'buhar-dairesi.glb', 'buhar-dairesi.planet.json', 'buhar-dairesi.png'].sort(),
  );
  for (const [name, f] of files) {
    expect(f.same, `${name} gives back the same planet`).toBe(true);
    expect(f.source, name).toBe(name.endsWith('.glb') ? 'glb' : name.endsWith('.json') ? 'json' : 'png');
  }
  const glb = r.files['buhar-dairesi.glb']!;
  const loaded = await page.evaluate((b) => window.loadGlb(b), glb.bytes);
  const stats = r.glbStats as { triangles: number; materials: number };
  expect(loaded.triangles).toBe(stats.triangles);
  expect(loaded.meshes).toBe(stats.materials);
  expect(loaded.animations).toEqual(['spin']);
  expect(loaded.textures).toBeGreaterThan(5);
  expect(loaded.extras).toEqual({ planedaro: r.code });
  // Same value as the snapshot of test/glb.test.ts > "is byte-identical run after run" (Node).
  expect(await page.evaluate(() => window.glbFingerprint())).toBe('a9a5beb0654b47d5');
});
