import { expect, test } from '@playwright/test';
import { workshop } from './helpers';
import { openEditTab } from './edit-helpers';

// K14: accessories the whole planet wears, put on in the Edit tab's "Accessories" box.

/** The accessories in the recipe the workshop holds, by kind. */
const wornOf = (page: import('@playwright/test').Page) =>
  page.evaluate(() =>
    ((window.workshop.recipe as { accessories?: { kind: string }[] }).accessories ?? []).map((a) => a.kind),
  );

/** The planet on show, built from a recipe wearing exactly these accessories. */
async function builtWearing(page: import('@playwright/test').Page, kinds: string[]): Promise<void> {
  await page.waitForFunction(
    (want) => {
      const w = window.workshop;
      const p = w.shadowRoot!.querySelector('planedaro-planet') as
        (HTMLElement & { built: { accessories: readonly string[] } | null }) | null;
      return !!p?.built && p.built.accessories.join(',') === want;
    },
    kinds.join(','),
    { timeout: 150_000 },
  );
}

test('accessories go on and off from the Edit tab, one per place, and Mix keeps them', async ({ page }) => {
  const errors = await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  const hat = panel.getByRole('button', { name: 'Top hat', exact: true });
  const crown = panel.getByRole('button', { name: 'Crown', exact: true });
  const scarf = panel.getByRole('button', { name: 'Scarf', exact: true });
  await expect(panel.getByText('The planet wears nothing yet.')).toBeVisible();
  await expect(hat).toHaveAttribute('aria-pressed', 'false');

  await hat.click();
  await expect.poll(() => wornOf(page)).toEqual(['top-hat']);
  await expect(hat).toHaveAttribute('aria-pressed', 'true');
  await scarf.click();
  await expect.poll(() => wornOf(page)).toEqual(['top-hat', 'scarf']);
  await builtWearing(page, ['top-hat', 'scarf']);

  // The crown takes the head: the top hat comes off.
  await crown.click();
  await expect.poll(() => wornOf(page)).toEqual(['scarf', 'crown']);
  await expect(hat).toHaveAttribute('aria-pressed', 'false');
  await expect(crown).toHaveAttribute('aria-pressed', 'true');

  // Its colour and tilt in the list below.
  await panel.getByLabel('Crown colour').fill('#3366ff');
  await expect
    .poll(() =>
      page.evaluate(() => window.workshop.recipe.accessories?.find((a) => a.kind === 'crown')?.color),
    )
    .toBe('#3366ff');
  await panel.getByLabel('Crown tilt').fill('0.05');
  await expect
    .poll(() =>
      page.evaluate(() => window.workshop.recipe.accessories?.find((a) => a.kind === 'crown')?.tilt),
    )
    .toBe(0.05);

  // Undo takes the tilt back; the planet is rebuilt wearing the scarf and the crown.
  await workshop(page).getByRole('button', { name: 'Undo' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => window.workshop.recipe.accessories?.find((a) => a.kind === 'crown')?.tilt),
    )
    .toBe(0);
  await builtWearing(page, ['scarf', 'crown']);

  // Mixing again keeps what the planet wears.
  await workshop(page).getByRole('button', { name: 'Mix', exact: true }).click();
  await expect.poll(() => wornOf(page)).toEqual(['scarf', 'crown']);

  await panel.getByRole('button', { name: 'Take off Scarf' }).click();
  await panel.getByRole('button', { name: 'Take off Crown' }).click();
  await expect.poll(() => wornOf(page)).toEqual([]);
  expect(await page.evaluate(() => 'accessories' in window.workshop.recipe)).toBe(false);
  await builtWearing(page, []);
  expect(errors).toEqual([]);
});
