import { expect, test, type Page } from '@playwright/test';
import { workshop } from './helpers';
import { openEditTab } from './edit-helpers';

// K14b: the glow colour and strength, polar lights and ring styles, set in the Edit tab's
// "Light and rings" box.

type Air = { glow: number; tint: string | null; aurora?: number };
const air = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.workshop.recipe.atmosphere)) as Air);
const rings = (page: Page) =>
  page.evaluate(() => window.workshop.recipe.rings.map((r) => ({ style: r.style, color: r.color })));

test('glow, polar lights and ring styles change from the Edit tab, and Mix keeps them', async ({ page }) => {
  const errors = await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  await expect(panel.getByRole('heading', { name: 'Light and rings' })).toBeVisible();

  // Two rings, from the Mix tab's slider.
  await expect(panel.getByText('No rings.', { exact: false })).toBeVisible();
  await workshop(page).getByRole('tab', { name: 'Mix' }).click();
  await workshop(page).getByLabel('Rings').fill('2');
  await workshop(page).getByRole('tab', { name: 'Edit' }).click();
  await expect(panel.getByLabel('Style of ring 2')).toBeVisible();
  const before = await rings(page);
  expect(before).toHaveLength(2);

  await panel.getByLabel('Glow colour').fill('#ff3399');
  await expect.poll(async () => (await air(page)).tint).toBe('#ff3399');
  await panel.getByLabel('Glow strength').fill('0.8');
  await expect.poll(async () => (await air(page)).glow).toBe(0.8);
  await panel.getByLabel('Polar lights').fill('0.6');
  await expect.poll(async () => (await air(page)).aurora).toBe(0.6);

  await panel.getByLabel('Style of ring 1').selectOption({ label: 'Ticker' });
  await panel.getByLabel('Colour of ring 2').fill('#44ddaa');
  await expect
    .poll(() => rings(page))
    .toEqual([
      { style: 'ticker', color: before[0]!.color },
      { style: before[1]!.style, color: '#44ddaa' },
    ]);

  // The planet on show is rebuilt with the polar lights.
  await page.waitForFunction(
    () => {
      const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as
        (HTMLElement & { built: { object: { getObjectByName(n: string): unknown } } | null }) | null;
      return !!p?.built?.object.getObjectByName('aurora');
    },
    undefined,
    { timeout: 150_000 },
  );

  // Undo takes back the ring colour in one step.
  await workshop(page).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await rings(page))[1]!.color).toBe(before[1]!.color);

  // A change on the Mix tab that keeps the rings (one moon more) keeps the hand-picked ring style.
  await workshop(page).getByRole('tab', { name: 'Mix' }).click();
  await workshop(page).getByLabel('Moons').fill('1');
  await expect.poll(() => page.evaluate(() => window.workshop.recipe.moons.length)).toBe(1);
  expect((await rings(page)).map((r) => r.style)).toEqual(['ticker', before[1]!.style]);
  // Mixing again (it may roll the rings away) keeps the glow colour and the polar lights.
  await workshop(page).getByRole('button', { name: 'Mix', exact: true }).click();
  await expect.poll(async () => (await air(page)).tint).toBe('#ff3399');
  expect((await air(page)).aurora).toBe(0.6);
  await workshop(page).getByRole('tab', { name: 'Edit' }).click();

  // "From the palette" lets the glow follow the palette again; no polar lights leaves no field.
  await panel.getByRole('button', { name: 'From the palette' }).click();
  await expect.poll(async () => (await air(page)).tint).toBeNull();
  await panel.getByLabel('Polar lights').fill('0');
  await expect.poll(async () => 'aurora' in (await air(page))).toBe(false);
  expect(errors).toEqual([]);
});
