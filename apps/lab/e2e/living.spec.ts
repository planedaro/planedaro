import { expect, test } from '@playwright/test';

// K7: the living planets page. Creatures are built and drawn within the draw-call budget, a tap
// makes one hop, a secret opens exactly once, and the finale can be reached on the show clock.
test('living planets: creatures, taps, a secret that opens once', async ({ page }, info) => {
  const q = (info.project.metadata as { query?: string }).query ?? '';
  test.skip(q === '' && !process.env.PLANEDARO_REAL_GPU, 'WebGPU project needs a real GPU');
  await page.goto(`living.html${q}`);
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  const r = await page.evaluate(() =>
    window.livingShow({ dweller: 'dog', topic: 'clockwork', secret: 'fireflies', seed: 77 }),
  );
  expect(r.creatures.length).toBeGreaterThan(0);
  expect(r.calls).toBeLessThanOrEqual(120);
  expect(await page.evaluate((id) => window.livingTap(id), r.creatures[0]!)).toBe('creature');
  expect(r.keeper).not.toBeNull();
  const first = await page.evaluate(() => window.livingSecret(1));
  expect(first.opened).toBe(true);
  const again = await page.evaluate(() => window.livingSecret(0.1));
  expect(again.opened).toBe(false);
  expect(await page.evaluate(() => window.livingSecrets)).toEqual(['fireflies']);
  // The finale of the show: particles at the hero, creatures cheering.
  const f = await page.evaluate(() => window.livingShow({ dweller: 'cat', action: 'brews', finale: 0.8 }));
  expect(f.calls).toBeLessThanOrEqual(120);
});
