import { expect, test } from '@playwright/test';
import { builtNow, openWorkshop, recipeOf, workshop } from './helpers';

// K12a: undo and redo. Every step that changes the planet can be undone; locks and view buttons
// are not steps; Ctrl+Z inside the name box belongs to the text.

test('undo brings back the planet before a mix, redo the mixed one', async ({ page }) => {
  const errors = await openWorkshop(page);
  const undo = workshop(page).getByRole('button', { name: 'Undo' });
  const redo = workshop(page).getByRole('button', { name: 'Redo' });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  const events: unknown[] = [];
  await page.exposeFunction('historyEvent', (d: unknown) => events.push(d));
  await page.evaluate(() =>
    window.workshop.addEventListener('history', (e) =>
      (window as unknown as { historyEvent(d: unknown): void }).historyEvent((e as CustomEvent).detail),
    ),
  );

  const first = await recipeOf(page);
  await workshop(page).getByRole('button', { name: 'Mix', exact: true }).click();
  const mixed = await recipeOf(page);
  expect(mixed.seed).not.toBe(first.seed);
  await expect(undo).toBeEnabled();

  await undo.click();
  expect(await recipeOf(page)).toEqual(first);
  await expect(undo).toBeDisabled();
  await expect(redo).toBeEnabled();
  await builtNow(page);

  await redo.click();
  expect(await recipeOf(page)).toEqual(mixed);
  await expect(redo).toBeDisabled();
  await builtNow(page);
  await expect.poll(() => events.length).toBe(3);
  expect(events.at(-1)).toEqual({ canUndo: true, canRedo: false });
  expect(errors).toEqual([]);
});

test('cards, rings and an opened planet are steps; the keys undo and redo them', async ({ page }) => {
  await openWorkshop(page);
  const first = await recipeOf(page);
  await workshop(page)
    .getByRole('combobox', { name: 'Time and weather', exact: true })
    .selectOption('night-lamp');
  // a slider dragged through three values is one step, however slowly it is dragged
  const rings = workshop(page).getByRole('slider', { name: 'Rings' });
  const box = (await rings.boundingBox())!;
  const at = (value: number) => box.x + box.height / 2 + ((box.width - box.height) * value) / 3;
  const y = box.y + box.height / 2;
  await page.mouse.move(at(0), y);
  await page.mouse.down();
  for (const value of [1, 2, 3]) {
    await page.mouse.move(at(value), y, { steps: 4 });
    await expect(rings).toHaveValue(String(value));
    // a pause longer than a busy machine's longest frame: the drag is still one step
    await page.waitForTimeout(1200);
  }
  await page.mouse.up();
  const ringed = await recipeOf(page);
  expect(ringed.rings).toBe(3);
  // a planet opened from code (the element's own `open`, as the share box does)
  await page.evaluate(async () => {
    const r = structuredClone(window.workshop.recipe) as { seed: number; name: string };
    r.seed = 4242;
    r.name = 'Opened';
    await window.workshop.open(r as never);
  });
  expect((await recipeOf(page)).name).toBe('Opened');

  // keys work wherever the focus is in the workshop, except in a text box
  await workshop(page).getByRole('button', { name: 'Mix', exact: true }).focus();
  await page.keyboard.press('Control+z');
  expect(await recipeOf(page)).toEqual(ringed);
  await page.keyboard.press('Control+z');
  const night = await recipeOf(page);
  expect(night.rings).toBe(0);
  expect(night.mix.mood).toBe('night-lamp');
  await page.keyboard.press('Control+z');
  expect(await recipeOf(page)).toEqual(first);
  await page.keyboard.press('Control+Shift+z');
  expect(await recipeOf(page)).toEqual(night);
  await page.keyboard.press('Control+y');
  expect(await recipeOf(page)).toEqual(ringed);
  await builtNow(page);
});

test('locks stay as they are when a step is undone', async ({ page }) => {
  await openWorkshop(page);
  const lock = workshop(page).getByRole('button', { name: 'Lock the topic card' });
  await workshop(page).getByRole('button', { name: 'Mix', exact: true }).click();
  await lock.click();
  await expect(lock).toHaveAttribute('aria-pressed', 'true');
  await workshop(page).getByRole('button', { name: 'Undo' }).click();
  await expect(lock).toHaveAttribute('aria-pressed', 'true');
  await builtNow(page);
});

test('Ctrl+Z in the name box undoes the typing, not the planet', async ({ page }) => {
  await openWorkshop(page);
  await workshop(page).getByRole('button', { name: 'Mix', exact: true }).click();
  const mixed = await recipeOf(page);
  const name = workshop(page).getByRole('textbox', { name: 'Name' });
  await name.fill('');
  await name.pressSequentially('Ay');
  await name.press('Control+z');
  // the planet was not undone: nothing to redo, the mixed planet still on show
  expect(await page.evaluate(() => window.workshop.canRedo)).toBe(false);
  expect((await recipeOf(page)).seed).toBe(mixed.seed);
  // the typing itself was one step: one undo button press brings the mixed name back
  await name.fill('Yeni ad');
  await workshop(page).getByRole('button', { name: 'Undo' }).click();
  expect((await recipeOf(page)).seed).toBe(mixed.seed);
  await builtNow(page);
});
