import { expect, test } from '@playwright/test';
import { builtNow, openWorkshop, recipeOf, workshop } from './helpers';

// K17: the cute pack in the workshop. It is off until asked for, and a link that uses it opens anyway.

const ready = 'The “Cute and toys” pack is ready: its cards and objects are in the lists.';

test('the pack button brings its cards, objects and faces; the planet on show stays; a link carries it', async ({
  page,
  context,
}) => {
  const errors = await openWorkshop(page);
  const w = workshop(page);
  const topic = w.locator('#card-topic');
  const before = await recipeOf(page);
  await expect(topic.locator('option[value=candy-land]')).toHaveCount(0);

  const button = w.getByRole('button', { name: 'Cute and toys' });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button).toBeFocused();
  await builtNow(page);
  await expect(w.locator('[role=status]').first()).toHaveText(ready);
  expect(await recipeOf(page)).toEqual(before);

  await topic.selectOption('candy-land');
  await w.locator('#card-style').selectOption('candy');
  await builtNow(page);
  await page.waitForFunction(() => (window.workshop.recipe.packs ?? [])[0]?.id === 'cute');

  await w.getByRole('tab', { name: 'Edit' }).click();
  await w.locator('[data-wear=face-smile]').click();
  await expect(w.locator('[data-worn-kind=face-smile]')).toBeVisible();
  await w.locator('[data-wear=face-wink]').click();
  await expect(w.locator('[data-worn-kind=face-smile]')).toHaveCount(0);
  await expect(w.locator('.families [data-family=carousel]')).toBeAttached();
  await builtNow(page);

  // The link opens on a page that never touched the pack button.
  const recipe = await page.evaluate(() => window.workshop.recipe);
  await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#p2\./);
  const url = await page.evaluate(() => location.href);
  const other = await context.newPage();
  await other.goto(url);
  await builtNow(other);
  expect(await other.evaluate(() => window.workshop.recipe)).toEqual(recipe);
  await expect(workshop(other).locator('#card-topic')).toHaveValue('candy-land');
  expect(errors).toEqual([]);
});

test('a face kept from a pack names the pack, also after the planet is mixed from the kit’s own cards', async ({
  page,
}) => {
  await openWorkshop(page);
  const w = workshop(page);
  await w.getByRole('button', { name: 'Cute and toys' }).click();
  await builtNow(page);
  await w.getByRole('tab', { name: 'Edit' }).click();
  await w.locator('[data-wear=face-wow]').click();
  await w.getByRole('tab', { name: 'Mix' }).click();
  await w.locator('#card-topic').selectOption('garden');
  const packs = () => page.evaluate(() => (window.workshop.recipe.packs ?? []).map((p) => p.id));
  expect(await packs()).toEqual(['cute']);
  await w.getByRole('tab', { name: 'Edit' }).click();
  await w.locator('[data-wear=face-wow]').click();
  expect(await packs()).toEqual([]);
});

test('`packs` loads a pack at the start, or takes the box away', async ({ page }) => {
  await openWorkshop(page);
  const make = (packs: string) =>
    page.evaluate((value) => {
      const next = document.createElement('planedaro-workshop');
      for (const [k, v] of [
        ['lang', 'en'],
        ['webgl', ''],
        ['no-hash', ''],
        ['packs', value],
      ] as const)
        next.setAttribute(k, v);
      window.workshop.replaceWith(next);
      window.workshop = next as typeof window.workshop;
    }, packs);
  await make('none');
  await builtNow(page);
  await expect(workshop(page).locator('[data-packs]')).toHaveCount(0);
  await expect(workshop(page).locator('#card-topic option[value=toy-room]')).toHaveCount(0);
  await make('cute');
  await builtNow(page);
  await expect(workshop(page).locator('[data-pack=cute]')).toHaveAttribute('aria-pressed', 'true');
  await expect(workshop(page).locator('#card-topic option[value=toy-room]')).toHaveCount(1);
});
