import { expect, test } from '@playwright/test';
import { builtNow, openWorkshop, workshop } from './helpers';

// K16: crossing two planets from the shelf.

const parentsOf = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window.workshop.recipe as { parents?: [string, string] }).parents ?? null);

test('two shelf planets crossed give a child with both names as parents; undo goes back', async ({
  page,
}) => {
  const errors = await openWorkshop(page);
  await page.evaluate(() => localStorage.removeItem('planedaro-shelf'));
  const ws = workshop(page);
  await ws.getByRole('tab', { name: 'Shelf and galaxy' }).click();
  const cross = ws.getByRole('button', { name: 'Cross', exact: true });
  await expect(cross).toBeDisabled();

  // Parent one: the sample. Parent two: a new mix with its own name.
  const first = await page.evaluate(() => window.workshop.recipe.name);
  await ws.getByRole('button', { name: 'Put on shelf' }).click();
  await expect(ws.getByRole('button', { name: /^Remove .* from the shelf$/ })).toHaveCount(1);
  await ws.getByRole('tab', { name: 'Mix' }).click();
  await ws.getByRole('button', { name: 'Mix', exact: true }).click();
  await builtNow(page);
  await ws.getByRole('textbox', { name: 'Name', exact: true }).fill('Kandil');
  await expect.poll(() => page.evaluate(() => window.workshop.recipe.name)).toBe('Kandil');
  await ws.getByRole('tab', { name: 'Shelf and galaxy' }).click();
  await ws.getByRole('button', { name: 'Put on shelf' }).click();
  await expect(ws.getByRole('button', { name: /^Remove .* from the shelf$/ })).toHaveCount(2);

  const before = await page.evaluate(() => JSON.stringify(window.workshop.recipe));
  await ws.getByRole('button', { name: `Pick ${first} as a parent` }).click();
  await expect(cross).toBeDisabled();
  await ws.getByRole('button', { name: 'Pick Kandil as a parent' }).click();
  await expect(ws.getByRole('button', { name: 'Pick Kandil as a parent' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(cross).toBeEnabled();
  await cross.click();
  await expect.poll(() => parentsOf(page)).toEqual([first, 'Kandil']);
  await expect(ws.locator('.status')).toContainText('a new planet is born');
  await builtNow(page);
  const topic = await page.evaluate(() => window.workshop.recipe.mix.topic);
  expect(topic).toBeTruthy();

  // Another press, another child (a new seed), same parents.
  const seed1 = await page.evaluate(() => window.workshop.recipe.seed);
  await cross.click();
  await expect.poll(() => page.evaluate(() => window.workshop.recipe.seed)).not.toBe(seed1);
  await expect.poll(() => parentsOf(page)).toEqual([first, 'Kandil']);

  // Two undo steps: back to the planet that was on show.
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect.poll(() => page.evaluate(() => JSON.stringify(window.workshop.recipe))).toBe(before);
  await builtNow(page);
  expect(errors).toEqual([]);
});
