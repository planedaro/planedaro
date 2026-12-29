// 0.4: the "Form and land" box on the Mix tab.
import { expect, test, type Page } from '@playwright/test';
import { builtNow, openWorkshop, workshop } from './helpers';

const landOf = (page: Page) =>
  page.evaluate(() => {
    const r = window.workshop.recipe;
    return { seed: r.seed, form: r.form?.kind ?? 'round', land: r.terrain?.kind ?? 'smooth' };
  });

test('a form and a land picked from the lists change the planet, and undo takes them back', async ({
  page,
}) => {
  const errors = await openWorkshop(page);
  const w = workshop(page);
  // Smooth ground has no height: its sliders are away.
  await expect(w.locator('[data-range=height]')).toBeHidden();
  await w.locator('#land').selectOption('mountains');
  await expect(w.locator('[data-range=height]')).toBeVisible();
  await w.locator('#form').selectOption('egg');
  await builtNow(page);
  expect(await landOf(page)).toMatchObject({ form: 'egg', land: 'mountains' });
  // selectOption() leaves the focus where it was; someone picking from the list has it there.
  await w.locator('#form').focus();
  await page.keyboard.press('Control+z');
  await expect(w.locator('#form')).toHaveValue('round');
  await expect(w.locator('#land')).toHaveValue('mountains');
  expect(await landOf(page)).toMatchObject({ form: 'round', land: 'mountains' });
  expect(errors).toEqual([]);
});

test('the lock keeps the land when mixing, and the dice changes only form and land', async ({ page }) => {
  await openWorkshop(page);
  const w = workshop(page);
  await w.locator('#land').selectOption('craters');
  const lock = w.getByRole('button', { name: 'Lock the form and the land' });
  await lock.click();
  await expect(lock).toHaveAttribute('aria-pressed', 'true');
  const before = await landOf(page);
  await w.getByRole('button', { name: 'Mix', exact: true }).click();
  await builtNow(page);
  const mixed = await landOf(page);
  expect(mixed.seed).not.toBe(before.seed);
  expect(mixed.land).toBe('craters');
  await w.getByRole('button', { name: 'Roll the form and the land again' }).click();
  expect((await landOf(page)).seed).toBe(mixed.seed);
});
