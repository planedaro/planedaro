import { expect, test } from '@playwright/test';

type Recipe = { seed: number; name: string; mix: { climate: string; topic: string } };
type Mixer = {
  frames(): number;
  recipe(): Recipe;
  remix(seed?: number): Promise<void>;
  build(seed: number): Promise<void>;
  memory(): { geometries: number; textures: number };
  pixels(): Promise<{ planet: number; contrast: number }>;
};
type W = { labMixer: Mixer };

test('K3 mixer builds a planet, keeps locked cards and frees what it replaces', async ({ page }, info) => {
  const query = (info.project.metadata as { query?: string }).query ?? '';
  test.skip(query === '' && !process.env.PLANEDARO_REAL_GPU, 'WebGPU project needs a real GPU');
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  const ready = () =>
    expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });

  await page.goto(`mixer.html${query}`);
  await ready();
  await page.waitForTimeout(800);

  // The sample planet opens first.
  expect((await page.evaluate(() => (window as unknown as W).labMixer.recipe())).name).toBe('Buhar Dairesi');
  await expect(page.locator('#code')).toHaveValue(/p2\./);

  // Performance budget for one detailed planet (plan, section 10), shadows included.
  const calls = Number(await page.locator('#calls').textContent());
  info.annotations.push({ type: 'mixer draw calls', description: String(calls) });
  expect(calls).toBeGreaterThan(5);
  expect(calls).toBeLessThan(120);
  const geometry = Number((await page.locator('#geometry').textContent())!.replace(/,/g, ''));
  expect(geometry).toBeLessThan(150_000);

  // It looks like a planet: it fills a good part of the picture and is not one flat colour.
  const px = await page.evaluate(() => (window as unknown as W).labMixer.pixels());
  info.annotations.push({ type: 'planet share / contrast', description: `${px.planet} / ${px.contrast}` });
  expect(px.planet).toBeGreaterThan(0.2);
  expect(px.contrast).toBeGreaterThan(10);

  // Render on demand: a still planet draws no new frames.
  await page.waitForTimeout(500);
  const before = await page.evaluate(() => (window as unknown as W).labMixer.frames());
  await page.waitForTimeout(1500);
  expect(
    await page.evaluate(() => (window as unknown as W).labMixer.frames()),
    'frames drawn while idle',
  ).toBe(before);

  // A tap starts the spin and frames flow; another tap stops it.
  const spin = page.locator('#spin');
  await expect(spin).not.toBeChecked();
  const box = (await page.locator('#stage').boundingBox())!;
  const cx = box.x + box.width * 0.6;
  const cy = box.y + box.height / 2;
  await page.mouse.click(cx, cy);
  await expect(spin).toBeChecked();
  const spinning = await page.evaluate(() => (window as unknown as W).labMixer.frames());
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as unknown as W).labMixer.frames())).toBeGreaterThan(spinning);
  await page.mouse.click(cx, cy);
  await expect(spin).not.toBeChecked();

  // A locked card survives mixing again; the seed moves on.
  const first = await page.evaluate(() => (window as unknown as W).labMixer.recipe());
  await page.locator('[data-card="climate"] button[aria-pressed]').click();
  for (const seed of [11, 12, 13]) {
    await page.evaluate((s) => (window as unknown as W).labMixer.remix(s), seed);
    await ready();
    const next = await page.evaluate(() => (window as unknown as W).labMixer.recipe());
    expect(next.mix.climate).toBe(first.mix.climate);
    expect(next.seed).not.toBe(first.seed);
  }

  // Rebuilding over and over keeps memory flat: the old planet is freed each time.
  await page.evaluate(() => (window as unknown as W).labMixer.build(101));
  await page.evaluate(() => (window as unknown as W).labMixer.build(202));
  const base = await page.evaluate(() => (window as unknown as W).labMixer.memory());
  // The count must include the planet itself (hull, baked parts, instances), or the comparison
  // below would compare two empty scenes and prove nothing.
  expect(base.geometries, 'geometries counted for the planet').toBeGreaterThanOrEqual(10);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => (window as unknown as W).labMixer.build(101));
    await page.evaluate(() => (window as unknown as W).labMixer.build(202));
  }
  const after = await page.evaluate(() => (window as unknown as W).labMixer.memory());
  info.annotations.push({
    type: 'memory',
    description: `${JSON.stringify(base)} → ${JSON.stringify(after)}`,
  });
  expect(after.geometries).toBe(base.geometries);
  expect(after.textures).toBe(base.textures);

  // The sample button brings the sample back.
  await page.locator('#example').click();
  await ready();
  expect((await page.evaluate(() => (window as unknown as W).labMixer.recipe())).name).toBe('Buhar Dairesi');

  expect(errors).toEqual([]);
});
