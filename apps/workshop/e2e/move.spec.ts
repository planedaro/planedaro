import { inflateRawSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { builtNow, openWorkshop, workshop } from './helpers';

// The workshop draws its panels again when a pack or another language comes, and moves the planet
// into the new page. A moved planet keeps its renderer: starting a new one compiled every shader
// again and froze a page without a graphics card for seconds.

/** Counts the GPU contexts the page makes (one per canvas that gets one). */
async function countContexts(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const seen = new Set<HTMLCanvasElement>();
    Object.assign(window, { gpuCanvases: seen });
    const get = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')!.value as (
      this: HTMLCanvasElement,
      ...a: unknown[]
    ) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) {
      const ctx = get.apply(this, a);
      if (ctx && a[0] !== '2d') seen.add(this);
      return ctx;
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  return () =>
    page.evaluate(() => (window as unknown as { gpuCanvases: Set<HTMLCanvasElement> }).gpuCanvases.size);
}

test('a new pack and another language keep the renderer of the planet on show', async ({ page }) => {
  const contexts = await countContexts(page);
  const errors = await openWorkshop(page);
  const w = workshop(page);
  expect(await contexts()).toBe(1);

  await w.getByRole('button', { name: 'Cute and toys' }).click();
  await expect(w.locator('#card-topic option[value=candy-land]')).toBeAttached();
  await builtNow(page);
  expect(await contexts()).toBe(1);

  await page.evaluate(() => window.workshop.setAttribute('lang', 'tr'));
  await expect(w.getByRole('tab', { name: 'Düzenle' })).toBeVisible();
  await builtNow(page);
  expect(await contexts()).toBe(1);
  expect(errors).toEqual([]);
});

test('a moved planet stays built; what changed on the way is applied; a removed one lets go', async ({
  page,
}) => {
  const contexts = await countContexts(page);
  const errors = await openWorkshop(page);
  const moved = await page.evaluate(async () => {
    const p = window.workshop.shadowRoot!.querySelector('planedaro-planet')!;
    const built = p.built;
    const label = p.getAttribute('aria-label');
    const box = document.createElement('div');
    p.parentElement!.append(box);
    p.remove();
    p.setAttribute('lang', 'tr');
    box.append(p);
    await new Promise((ok) => setTimeout(ok, 0));
    return { same: built !== null && p.built === built, relabelled: p.getAttribute('aria-label') !== label };
  });
  expect(moved).toEqual({ same: true, relabelled: true });
  expect(await contexts()).toBe(1);

  const gone = await page.evaluate(async () => {
    const p = window.workshop.shadowRoot!.querySelector('planedaro-planet')!;
    p.remove();
    await new Promise((ok) => setTimeout(ok, 0));
    return { built: p.built, recipe: p.recipe };
  });
  expect(gone).toEqual({ built: null, recipe: null });
  expect(errors).toEqual([]);
});

test('the link in the address holds the last edit at once', async ({ page }) => {
  // Timers of the address never fire here: what the test reads was written without waiting.
  await page.addInitScript(() => {
    const timer = window.setTimeout.bind(window);
    window.setTimeout = ((run: TimerHandler, ms?: number, ...a: unknown[]) =>
      ms === 400 ? 0 : timer(run, ms, ...a)) as typeof window.setTimeout;
  });
  const errors = await openWorkshop(page);
  const w = workshop(page);
  await w.getByRole('tab', { name: 'Edit' }).click();
  await w.locator('[data-wear=headphones]').click();
  await w.locator('[data-wear=scarf]').click();
  const worn = async () => {
    const code = await page.evaluate(() => location.hash.slice('#p2.'.length));
    if (!code) return [];
    const recipe = JSON.parse(inflateRawSync(Buffer.from(code, 'base64url')).toString()) as {
      accessories?: { kind: string }[];
    };
    return (recipe.accessories ?? []).map((a) => a.kind);
  };
  await expect.poll(worn).toEqual(['headphones', 'scarf']);
  expect(errors).toEqual([]);
});
