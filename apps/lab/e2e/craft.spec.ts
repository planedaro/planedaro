import { expect, test } from '@playwright/test';
import { BODY_MATERIALS } from '@planedaro/kit/core';

type Craft = {
  frames(): number;
  setView(v: string): Promise<void>;
  setNight(on: boolean): void;
  paintStats(id: string): Promise<{ color: number; tilt: number; ms: number; glow: boolean }>;
};

test('K2 craft bench builds every view and paints every material', async ({ page }, info) => {
  const query = (info.project.metadata as { query?: string }).query ?? '';
  test.skip(query === '' && !process.env.PLANEDARO_REAL_GPU, 'WebGPU project needs a real GPU');
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`craft.html${query}`);
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  await page.waitForTimeout(800);
  const showcaseCalls = Number(await page.locator('#calls').textContent());
  info.annotations.push({ type: 'showcase draw calls', description: String(showcaseCalls) });
  expect(showcaseCalls).toBeGreaterThan(5);
  expect(showcaseCalls).toBeLessThan(120); // performance budget for one detailed planet

  // Render on demand: a still planet draws no new frames. Counted directly, not read from the
  // fps label, so the check does not depend on how often the browser runs the frame loop.
  const craftFrames = () => page.evaluate(() => (window as unknown as { __craft: Craft }).__craft.frames());
  await page.waitForTimeout(500); // let the camera damping settle
  const before = await craftFrames();
  await page.waitForTimeout(1500);
  expect(await craftFrames(), 'frames drawn while idle').toBe(before);

  // The planet starts still; a tap on it starts the spin, a drag does not.
  const spin = page.locator('#spin');
  await expect(spin).not.toBeChecked();
  const box = (await page.locator('#stage').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy + 10, { steps: 5 });
  await page.mouse.up();
  await expect(spin).not.toBeChecked();
  await page.mouse.click(cx, cy);
  await expect(spin).toBeChecked();
  await page.mouse.click(cx, cy);
  await expect(spin).not.toBeChecked();

  for (const view of ['shapes', 'hull']) {
    await page.evaluate((v) => (window as unknown as { __craft: Craft }).__craft.setView(v), view);
    await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready');
  }
  await page.evaluate(() => (window as unknown as { __craft: Craft }).__craft.setNight(true));
  await page.waitForTimeout(1500);

  // Every material paints something with real variation in colour, and the relief its nature
  // calls for. Relief is the mean tilt of the normal map (x and y read separately, so slopes in
  // different directions cannot cancel out). Gas has no surface and polished brass is smooth:
  // those must stay smooth, so adding bumps to them by mistake fails too.
  const SMOOTH = new Set(['gas-bands', 'brass']);
  for (const id of BODY_MATERIALS) {
    const s = await page.evaluate((m) => (window as unknown as { __craft: Craft }).__craft.paintStats(m), id);
    info.annotations.push({
      type: id,
      description: `colour σ ${s.color.toFixed(1)}, tilt ${s.tilt.toFixed(2)}, ${Math.round(s.ms)} ms`,
    });
    expect(s.color, `${id} colour variation`).toBeGreaterThan(3);
    if (SMOOTH.has(id)) expect(s.tilt, `${id} stays smooth`).toBeLessThan(1.5);
    else expect(s.tilt, `${id} relief`).toBeGreaterThan(1.5);
    if (id === 'lava-crust') expect(s.glow).toBe(true);
  }
  expect(errors).toEqual([]);
});
