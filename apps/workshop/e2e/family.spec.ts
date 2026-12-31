import { expect, test, type Page } from '@playwright/test';
import { builtNow, openWorkshop, workshop } from './helpers';

// 0.4: planet of the day, crossing locks and the family tree.

const recipe = (page: Page) =>
  page.evaluate(
    () =>
      window.workshop.recipe as unknown as {
        name: string;
        born: string | null;
        mix: Record<string, unknown>;
        palette: unknown;
        parentIds?: string[];
      },
  );

test('the planet of the day: today, a day by its date, one day back; undo goes back', async ({ page }) => {
  const errors = await openWorkshop(page);
  const ws = workshop(page);
  const first = (await recipe(page)).name;
  await ws.getByRole('button', { name: 'Today’s planet' }).click();
  const today = await recipe(page);
  await expect(ws.locator('.status')).toContainText(today.name);
  await expect(ws.getByRole('button', { name: 'One day on' })).toBeDisabled();

  const day = ws.getByLabel('Day', { exact: true });
  await day.fill('1998-11-25');
  await expect.poll(async () => (await recipe(page)).born).toBe('1998-11-25T00:00');
  const that = await recipe(page);
  await expect(ws.locator('.status')).toContainText('25 November 1998');
  await ws.getByRole('button', { name: 'One day back' }).click();
  await expect.poll(async () => (await recipe(page)).born).toBe('1998-11-24T00:00');
  await ws.getByRole('button', { name: 'One day on' }).click();
  await expect.poll(() => recipe(page)).toEqual(that);

  for (let i = 0; i < 4; i++) await ws.getByRole('button', { name: 'Undo' }).click();
  expect((await recipe(page)).name).toBe(first);
  expect(errors).toEqual([]);
});

test('a locked style and colours come from that parent each time; the child joins the family tree', async ({
  page,
}) => {
  const errors = await openWorkshop(page);
  const ws = workshop(page);
  const parents = [];
  for (const [i, date] of ['2026-02-01', '2026-02-04'].entries()) {
    await ws.getByLabel('Day', { exact: true }).fill(date);
    await expect.poll(async () => (await recipe(page)).born).toBe(`${date}T00:00`);
    parents.push(await recipe(page));
    await ws.getByRole('tab', { name: 'Shelf and galaxy' }).click();
    await ws.getByRole('button', { name: 'Put on shelf' }).click();
    await expect(ws.locator('[data-parent]')).toHaveCount(i + 1);
    if (!i) await ws.getByRole('tab', { name: 'Mix' }).click();
  }
  const [a, b] = parents as [(typeof parents)[0], (typeof parents)[0]];
  expect(a!.mix.style).not.toBe(b!.mix.style);

  // Nobody is related yet, and there is nothing to lock before two parents are picked.
  await ws.getByRole('button', { name: 'Family tree' }).click();
  await expect(ws.locator('.status')).toContainText('No planets on the shelf are related');
  const locks = ws.locator('details.inherit');
  await expect(locks).toBeHidden();
  await ws.locator('[data-parent="0"]').click();
  await ws.locator('[data-parent="1"]').click();
  await locks.locator('summary').click();
  // By keyboard: from "chance" to the left is the first parent, to the right the second.
  await locks.getByRole('group', { name: 'Style' }).getByRole('radio', { name: 'Chance' }).focus();
  await page.keyboard.press('ArrowLeft');
  await locks.getByRole('group', { name: 'Colours' }).getByRole('radio', { name: 'Chance' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(locks.locator('[data-locks]')).toHaveText('2 locked');

  for (let i = 0; i < 4; i++) {
    await ws.getByRole('button', { name: 'Cross', exact: true }).click();
    await expect.poll(async () => (await recipe(page)).parentIds?.length).toBe(2);
    const child = await recipe(page);
    expect(child.mix.style).toBe(a!.mix.style);
    expect(child.palette).toEqual(b!.palette);
    await ws.getByRole('button', { name: 'Undo' }).click();
  }
  await ws.getByRole('button', { name: 'Redo' }).click();
  // Changing a card keeps the family.
  await ws.getByRole('tab', { name: 'Mix' }).click();
  await ws.getByRole('button', { name: 'Mix', exact: true }).click();
  expect((await recipe(page)).parentIds).toHaveLength(2);
  await ws.getByRole('textbox', { name: 'Name', exact: true }).fill('Can');
  await builtNow(page);
  await ws.getByRole('tab', { name: 'Shelf and galaxy' }).click();
  await ws.getByRole('button', { name: 'Put on shelf' }).click();
  await expect(ws.locator('[data-parent]')).toHaveCount(3);
  await ws.getByRole('button', { name: 'Family tree' }).click();
  await expect(ws.locator('dialog .gstatus')).toContainText(`Can: ${a!.name} × ${b!.name}`);
  expect(errors).toEqual([]);
});
