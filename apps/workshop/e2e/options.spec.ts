import { expect, test, type Page } from '@playwright/test';

// Options for a site that embeds the workshop: `hide-title` (the page has its own title) and the
// line icons on the dice and lock buttons (they take the theme's text colour).

async function open(page: Page, query = ''): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?webgl&lang=en${query}`);
  await page.waitForFunction(
    () =>
      !!(window.workshop?.shadowRoot?.querySelector('planedaro-planet') as { built?: unknown } | null)?.built,
    undefined,
    { timeout: 150_000 },
  );
  return errors;
}

const shadow = (page: Page) => page.locator('planedaro-workshop');

test('hide-title leaves out the heading and can be switched while shown', async ({ page }) => {
  const errors = await open(page);
  const heading = shadow(page).getByRole('heading', { name: 'Planet workshop' });
  await expect(heading).toBeVisible();
  await page.evaluate(() => window.workshop.setAttribute('hide-title', ''));
  await expect(heading).toBeHidden();
  // A language switch redraws the element: the heading stays hidden.
  await page.evaluate(() => window.workshop.setAttribute('lang', 'tr'));
  await expect(shadow(page).getByRole('button', { name: 'Karıştır' })).toBeVisible();
  await expect(shadow(page).getByRole('heading', { name: 'Gezegen atölyesi' })).toBeHidden();
  await page.evaluate(() => window.workshop.removeAttribute('hide-title'));
  await expect(shadow(page).getByRole('heading', { name: 'Gezegen atölyesi' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('dice and lock buttons show line icons, and the lock closes when pressed', async ({ page }) => {
  const errors = await open(page);
  const icons = await page.evaluate(() =>
    [...window.workshop.shadowRoot!.querySelectorAll('button.icon')].map((b) => ({
      text: b.textContent?.trim() ?? '',
      svg: b.querySelector('svg')?.getAttribute('class') ?? '',
      label: b.getAttribute('aria-label') ?? '',
    })),
  );
  const cardButtons = icons.filter((i) => /^(Roll|Lock) /.test(i.label));
  expect(cardButtons.length).toBeGreaterThan(10);
  for (const i of cardButtons) {
    expect(i.text, i.label).toBe(''); // no emoji or other text
    expect(i.svg, i.label).toBe(i.label.startsWith('Roll') ? 'i-dice' : 'i-lock');
  }
  const lock = shadow(page).getByRole('button', { name: 'Lock the topic card' });
  const shackle = (sel: string) =>
    lock.evaluate((b, s) => getComputedStyle(b.querySelector(s)!).display, sel);
  expect(await shackle('.open')).not.toBe('none');
  expect(await shackle('.shut')).toBe('none');
  await lock.click();
  await expect(lock).toHaveAttribute('aria-pressed', 'true');
  expect(await shackle('.open')).toBe('none');
  expect(await shackle('.shut')).not.toBe('none');
  // The icon is drawn in the button's text colour, so a site's theme colours it.
  const colours = await lock.evaluate((b) => [
    getComputedStyle(b).color,
    getComputedStyle(b.querySelector('rect')!).stroke,
  ]);
  expect(colours[1]).toBe(colours[0]);
  expect(errors).toEqual([]);
});
