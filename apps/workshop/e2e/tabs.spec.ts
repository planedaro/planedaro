import { expect, test } from '@playwright/test';
import { openWorkshop, workshop } from './helpers';

// K12a: the sections are tabs (the WAI-ARIA tab pattern), and `tab` picks the one on show.

test('four tabs, one open; arrow keys, Home and End move between them', async ({ page }) => {
  const errors = await openWorkshop(page);
  const tabs = workshop(page).getByRole('tab');
  await expect(tabs).toHaveCount(4);
  await expect(workshop(page).getByRole('tablist', { name: 'Workshop sections' })).toBeVisible();
  const mix = workshop(page).getByRole('tab', { name: 'Mix' });
  const edit = workshop(page).getByRole('tab', { name: 'Edit' });
  const share = workshop(page).getByRole('tab', { name: 'Share and download' });
  const shelf = workshop(page).getByRole('tab', { name: 'Shelf and galaxy' });
  await expect(mix).toHaveAttribute('aria-selected', 'true');
  await expect(workshop(page).getByRole('tabpanel')).toHaveCount(1);
  await expect(workshop(page).getByRole('tabpanel', { name: 'Mix' })).toBeVisible();
  // only the open tab is in the Tab order
  expect(await tabs.evaluateAll((all) => all.map((t) => (t as HTMLElement).tabIndex))).toEqual([
    0, -1, -1, -1,
  ]);

  await mix.focus();
  await page.keyboard.press('ArrowRight');
  await expect(edit).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(share).toBeFocused();
  await expect(share).toHaveAttribute('aria-selected', 'true');
  await expect(workshop(page).getByRole('button', { name: 'Copy link' })).toBeVisible();
  await expect(workshop(page).getByRole('combobox', { name: 'Topic' })).toBeHidden();
  await page.keyboard.press('End');
  await expect(shelf).toBeFocused();
  await expect(workshop(page).getByRole('button', { name: 'Put on shelf' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(mix).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(shelf).toBeFocused();
  await page.keyboard.press('Home');
  await expect(mix).toHaveAttribute('aria-selected', 'true');
  // Mix and Sample stay in reach on every tab
  await shelf.click();
  await expect(workshop(page).getByRole('button', { name: 'Mix', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the tab attribute picks the section, when set first and when changed', async ({ page }) => {
  await openWorkshop(page);
  await page.evaluate(() => window.workshop.setAttribute('tab', 'share'));
  await expect(workshop(page).getByRole('tab', { name: 'Share and download' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // an unknown name changes nothing
  await page.evaluate(() => window.workshop.setAttribute('tab', 'nope'));
  await expect(workshop(page).getByRole('tabpanel', { name: 'Share and download' })).toBeVisible();

  // a second workshop that starts on the shelf (no planet needed to see the tabs)
  const selected = await page.evaluate(() => {
    const w = document.createElement('planedaro-workshop');
    w.setAttribute('tab', 'shelf');
    w.setAttribute('no-hash', '');
    w.setAttribute('webgl', '');
    w.setAttribute('lang', 'en');
    document.body.append(w);
    const open = w.shadowRoot!.querySelector('[role=tab][aria-selected=true]')?.textContent;
    const panel = [...w.shadowRoot!.querySelectorAll<HTMLElement>('[role=tabpanel]')].find(
      (p) => !p.hidden,
    )?.id;
    w.remove();
    return { open, panel };
  });
  expect(selected).toEqual({ open: 'Shelf and galaxy', panel: 'panel-shelf' });
});
