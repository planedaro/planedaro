import { expect, test } from '@playwright/test';
import { familySpec } from '@planedaro/kit/mixer';
import { workshop } from './helpers';
import { builtFor, openEditTab, recipe, selected, sound, status } from './edit-helpers';

// K13: "What fits on it?", the slot table as buttons for the selected object.

test('an object with free slots offers what fits on it; each press puts one there, undo takes it back', async ({
  page,
}) => {
  const errors = await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  const list = panel.getByRole('group', { name: 'What fits on it?' });

  // Nothing is selected: no list.
  await expect(list).toBeHidden();

  await panel.getByRole('searchbox', { name: 'Find an object' }).fill('desk');
  await panel.locator('.families [data-family=desk]').click();
  await expect.poll(() => selected(page)).not.toBe('');
  const desk = await selected(page);
  const before = await sound(page);
  await expect(list).toBeVisible();

  const mug = list.locator('[data-on=mug]');
  await expect(mug).toBeVisible();
  await expect(list.locator('[data-on=house]')).toHaveCount(0);
  await mug.click();
  await expect.poll(async () => (await recipe(page)).nodes.length).toBe(before.nodes.length + 1);
  await expect(status(page)).toHaveText('Mug added.');
  // The desk stays selected, so the next thing can go on it at once.
  expect(await selected(page)).toBe(desk);
  const set = await sound(page);
  const on = Object.values(set.nodes.find((n) => n.id === desk)!.slots).flat();
  expect(on).toHaveLength(1);
  expect(set.nodes.find((n) => n.id === on[0])?.family).toBe('mug');
  await builtFor(page);

  await page.evaluate(() => window.workshop.undo());
  expect((await recipe(page)).nodes).toEqual(before.nodes);

  // An object that carries nothing has no list.
  const bare = before.nodes.find((n) => n.at && !familySpec(n.family)?.slots)!;
  await panel.locator('#ed-objects').selectOption(bare.id);
  await expect(list).toBeHidden();
  expect(errors).toEqual([]);
});
