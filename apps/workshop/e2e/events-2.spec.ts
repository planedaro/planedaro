import { expect, test, type Page } from '@playwright/test';
import { EVENT_SECONDS } from '@planedaro/kit/planet';
import { workshop } from './helpers';
import { openEditTab } from './edit-helpers';

// K15b: events that change the light. The kit's unit tests check the numbers; here the picture.

/** Mean brightness (0..255) of the planet element as the visitor sees it. */
async function brightness(page: Page): Promise<number> {
  const png = await workshop(page).locator('planedaro-planet').screenshot();
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d')!;
    c.drawImage(bmp, 0, 0);
    const d = c.getImageData(0, 0, bmp.width, bmp.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += (d[i]! + d[i + 1]! + d[i + 2]!) / 3;
    return sum / (d.length / 4);
  }, png.toString('base64'));
}

test('an eclipse darkens the picture for a moment and gives the light back', async ({ page }) => {
  const errors = await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  await panel.getByRole('combobox', { name: 'Event' }).selectOption('eclipse');
  await page.waitForFunction(
    () => {
      const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
        built: { eventLength: number } | null;
        recipe: { event?: string } | null;
      } | null;
      return p?.recipe?.event === 'eclipse' && !!p.built?.eventLength;
    },
    undefined,
    { timeout: 150_000 },
  );

  // Choosing the event pokes the planet; wait until that show is over, so nothing moves by itself.
  await page.waitForFunction(
    () => {
      const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
        built: { showing: boolean };
      };
      return !p.built.showing;
    },
    undefined,
    { timeout: 60_000 },
  );

  /** Holds the show at a moment and asks for a frame; returns the night there. */
  const hold = (show: number) =>
    page.evaluate((t) => {
      const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
        built: { night: number; seek(t: { show?: number }): void };
        redraw(): void;
      };
      p.built.seek({ show: t });
      p.redraw();
      return p.built.night;
    }, show);

  // The frame loop rests after a slow frame (no GPU here), so the picture is polled, not awaited.
  const own = await hold(-1);
  const before = await brightness(page);
  expect(before).toBeGreaterThan(5);
  expect(await hold(EVENT_SECONDS.eclipse! * 0.53)).toBeGreaterThan(0.95);
  await expect.poll(() => brightness(page), { timeout: 20_000 }).toBeLessThan(before * 0.85);
  expect(await hold(-1)).toBe(own);
  await expect
    .poll(async () => Math.abs((await brightness(page)) - before), { timeout: 20_000 })
    .toBeLessThan(before * 0.02);
  expect(errors).toEqual([]);
});
