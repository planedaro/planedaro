import { expect, test } from '@playwright/test';
import { familySpec } from '@planedaro/kit/mixer';
import { workshop } from './helpers';
import { builtFor, openEditTab, recipe, selectSomething, sound, status } from './edit-helpers';

// K12b: motion and the poke show from the Edit tab (K7 in the workshop).

const still = (n: { family: string }) => !familySpec(n.family)?.small && !familySpec(n.family)?.creature;

test('a motion for the selected object turns "living" on so it can be seen', async ({ page }) => {
  const errors = await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  const living = workshop(page).getByRole('button', { name: 'Living' });
  if ((await living.getAttribute('aria-pressed')) === 'true') await living.click();
  const { id } = await selectSomething(page, still);
  await panel.getByRole('combobox', { name: 'Motion' }).selectOption('bob');
  await expect.poll(async () => (await recipe(page)).nodes.find((n) => n.id === id)?.motion).toEqual(['bob']);
  await expect(living).toHaveAttribute('aria-pressed', 'true');
  await sound(page);
  await builtFor(page);
  expect(errors).toEqual([]);
});

test('with reduced motion the motion is saved and the user is told it does not play', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  const { id } = await selectSomething(page, still);
  await panel.getByRole('combobox', { name: 'Motion' }).selectOption('sway');
  await expect
    .poll(async () => (await recipe(page)).nodes.find((n) => n.id === id)?.motion)
    .toEqual(['sway']);
  await expect(status(page)).toHaveText(/reduced motion is on/);
});

test('a step added to the poke show plays when poked and can be removed', async ({ page }) => {
  const errors = await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  const { id } = await selectSomething(page, still);
  const before = (await recipe(page)).show.length;

  const time = panel.getByRole('slider', { name: 'Show time' });
  await time.fill('1');
  const action = panel.getByRole('combobox', { name: 'Action' });
  await action.selectOption('jump');
  await panel.getByRole('button', { name: 'Add at this moment' }).click();
  await expect.poll(async () => (await recipe(page)).show.length).toBe(before + 1);
  const show = (await recipe(page)).show;
  expect(show.some((c) => c.node === id && c.do === 'jump' && c.t === 1)).toBe(true);
  await expect(panel.locator('[data-cues] li')).toHaveCount(before + 1);
  await sound(page);
  await builtFor(page);

  // The listener is set (awaited) BEFORE the click: an un-awaited page.evaluate does not promise
  // that, and on a slow machine the event came first and was missed (K12b flake, 2026-12-21).
  await page.evaluate(() => {
    (window as unknown as { poked: Promise<number> }).poked = new Promise<number>((done) => {
      window.workshop.addEventListener(
        'poke',
        (e) => done((e as CustomEvent<{ length: number }>).detail.length),
        {
          once: true,
        },
      );
      setTimeout(() => done(-1), 10_000);
    });
  });
  await panel.getByRole('button', { name: 'Play the show' }).click();
  const len = await page.evaluate(() => (window as unknown as { poked: Promise<number> }).poked);
  expect(len).toBeGreaterThan(1);
  // the show is as long as its last step (1 s) plus one action
  const showLength = await page.evaluate(
    () =>
      (
        window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
          built: { showLength: number };
        }
      ).built.showLength,
  );
  expect(len).toBe(showLength);

  const index = (await recipe(page)).show.findIndex((c) => c.node === id && c.do === 'jump' && c.t === 1);
  await panel.getByRole('button', { name: `Remove step ${index + 1}` }).click();
  await expect.poll(async () => (await recipe(page)).show.length).toBe(before);
  expect(errors).toEqual([]);
});
