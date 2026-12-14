import { expect, test } from '@playwright/test';
import { editFingerprint } from '@planedaro/kit/edit';
import { fingerprint, livingFingerprint } from '@planedaro/kit/mixer';

// The same seed must give the same recipe on every device. The page computes the kit's
// fingerprints in the browser (deterministic maths + 20 mixed planets, then 400 editor
// operations); they must equal Node's.
test('the browser computes recipes bit for bit like Node', async ({ page }) => {
  await page.goto('fingerprint.html');
  const out = page.locator('#out');
  await expect(out).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
  expect(await out.textContent()).toBe(`${fingerprint()} ${editFingerprint()}`);
});

// K7: where the dwellers walk is worked out from the recipe on every device, so it must match
// Node too (routes use exact maths only).
test('the browser works out the dwellers routes bit for bit like Node', async ({ page }) => {
  await page.goto('fingerprint.html');
  const living = page.locator('#living');
  await expect(living).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
  expect(await living.textContent()).toBe(livingFingerprint());
});
