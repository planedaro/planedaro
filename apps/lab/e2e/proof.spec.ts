import { expect, test } from '@playwright/test';

/** Reads the JSON chunk of a binary glTF (GLB) file. */
function glbJson(buf: Buffer) {
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // "glTF"
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
}

test('K0 proof scene renders and exports a GLB', async ({ page }, info) => {
  const query = (info.project.metadata as { query?: string }).query ?? '';
  // Headless Chromium only has software WebGPU (SwiftShader), which drops its GPU instance in this
  // setup, so real WebGPU runs need a machine with a GPU: PLANEDARO_REAL_GPU=1 pnpm e2e
  test.skip(query === '' && !process.env.PLANEDARO_REAL_GPU, 'WebGPU project needs a real GPU');
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(query);
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 45_000 });

  const backend = await page.locator('#backend').textContent();
  info.annotations.push({ type: 'backend', description: backend ?? '' });
  if (query === '?webgl') expect(backend).toContain('WebGL 2');

  // Let a few frames render, then read the draw-call counter.
  await page.waitForTimeout(1500);
  const calls = Number(await page.locator('#calls').textContent());
  info.annotations.push({ type: 'draw calls', description: String(calls) });
  expect(calls).toBeGreaterThan(0);
  expect(calls).toBeLessThan(40); // hull, atmosphere, 3 batched shapes, trees, shadow pass

  // Render on demand: a still planet draws no new frames (counted directly, see craft.spec.ts).
  const labFrames = () =>
    page.evaluate(() => (window as unknown as { __lab: { frames(): number } }).__lab.frames());
  await page.waitForTimeout(500); // let the camera damping settle
  const before = await labFrames();
  await page.waitForTimeout(1500);
  expect(await labFrames(), 'frames drawn while idle').toBe(before);

  const download = page.waitForEvent('download');
  await page.locator('#export').click();
  const file = await (await download).path();
  const { readFile } = await import('node:fs/promises');
  const buf = await readFile(file);
  const json = glbJson(buf);
  info.annotations.push({ type: 'glb', description: `${buf.length} bytes, ${json.meshes.length} meshes` });
  expect(buf.length).toBeGreaterThan(50_000);
  expect(json.meshes.length).toBeGreaterThanOrEqual(3); // hull, merged batch, trees
  expect(json.extensionsUsed ?? []).toContain('EXT_mesh_gpu_instancing');
  expect(json.images?.length ?? 0).toBeGreaterThanOrEqual(1); // painted hull texture

  await expect(page.locator('#checks .fail')).toHaveCount(0);
  expect(errors).toEqual([]);
});
