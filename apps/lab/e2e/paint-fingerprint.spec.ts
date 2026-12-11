import { expect, test } from '@playwright/test';
import { paintFingerprint } from '@planedaro/kit/materials';

// The same material request must give the same texture bytes on every device (K6: the painters
// rasterise with the kit's own code instead of the browser canvas). The page paints every
// built-in material small and hashes the bytes; the code must equal Node's.
test('the browser paints textures byte for byte like Node', async ({ page }) => {
  await page.goto('fingerprint.html');
  const out = page.locator('#paint');
  await expect(out).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
  expect(await out.textContent()).toBe(paintFingerprint());
});
