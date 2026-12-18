import { expect, test, type Page } from '@playwright/test';
import { openWorkshop, workshop } from './helpers';

// K12a: a site themes the workshop with --planedaro-* properties (on the element itself or a
// parent) and ::part(). Before K12a the element's own --accent shadowed a site's --accent, so
// `--planedaro-accent: var(--accent)` on the element came out empty.

const style = (page: Page, sel: string, prop: string) =>
  page.evaluate(
    ([s, p]) => getComputedStyle(window.workshop.shadowRoot!.querySelector(s)!).getPropertyValue(p),
    [sel, prop] as const,
  );

test('custom properties set on the element itself reach inside', async ({ page }) => {
  await openWorkshop(page);
  await page.addStyleTag({
    content: `:root { --accent: rgb(10, 200, 30); --bg: rgb(3, 4, 5); }
      planedaro-workshop { --planedaro-accent: var(--accent); --planedaro-bg: var(--bg); }`,
  });
  expect(await style(page, 'button.primary', 'background-color')).toBe('rgb(10, 200, 30)');
  expect(await page.evaluate(() => getComputedStyle(window.workshop).backgroundColor)).toBe('rgb(3, 4, 5)');
});

test('parts can be styled from the page, the planet inside too', async ({ page }) => {
  await openWorkshop(page);
  await page.addStyleTag({
    content: `planedaro-workshop::part(tab) { color: rgb(1, 2, 3); }
      planedaro-workshop::part(button-primary) { border-radius: 3px; }
      planedaro-workshop::part(planet-canvas) { outline: 3px solid rgb(4, 5, 6); }
      planedaro-workshop::part(toolbar) { gap: 21px; }`,
  });
  expect(await style(page, '[role=tab]', 'color')).toBe('rgb(1, 2, 3)');
  expect(await style(page, 'button.primary', 'border-top-left-radius')).toBe('3px');
  expect(await style(page, '.toolbar', 'column-gap')).toBe('21px');
  const outline = await page.evaluate(() => {
    const planet = window.workshop.shadowRoot!.querySelector('planedaro-planet')!;
    return getComputedStyle(planet.shadowRoot!.querySelector('canvas')!).outlineColor;
  });
  expect(outline).toBe('rgb(4, 5, 6)');
});

test('every button draws its icon in the text colour', async ({ page }) => {
  await openWorkshop(page);
  const bad = await page.evaluate(() =>
    [...window.workshop.shadowRoot!.querySelectorAll('button:not(.handle), .file')]
      .filter((b) => {
        const svg = b.querySelector('svg');
        return !svg || svg.childElementCount === 0 || svg.getAttribute('stroke') !== 'currentColor';
      })
      .map((b) => b.textContent || b.getAttribute('aria-label')),
  );
  expect(bad).toEqual([]);
});

test('--planedaro-height sets the phone height', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWorkshop(page);
  await page.addStyleTag({ content: 'planedaro-workshop { --planedaro-height: 520px; }' });
  const h = await page.evaluate(() => window.workshop.getBoundingClientRect().height);
  expect(h).toBe(520);
  await expect(workshop(page).getByRole('button', { name: 'Mix', exact: true })).toBeVisible();
});
