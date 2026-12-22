import { expect, test, type Page } from '@playwright/test';
import { openWorkshop, workshop } from './helpers';

// K12a: on a phone the planet fills the element and the sections slide up from its bottom. The
// panel stays inside the element: the page around it keeps its own scrolling.

const box = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const e = window.workshop.shadowRoot!.querySelector(s)!;
    const r = e.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
  }, sel);
const stop = (page: Page) =>
  page.evaluate(() => window.workshop.shadowRoot!.querySelector<HTMLElement>('.sheet')!.dataset.sheet);
/** Waits for the panel to finish sliding. */
const settled = (page: Page) =>
  page.waitForFunction(
    () => window.workshop.shadowRoot!.querySelector('.sheet')!.getAnimations().length === 0,
  );

test.use({ viewport: { width: 360, height: 740 } });

test('the panel has three stops and stays inside the element', async ({ page }) => {
  const errors = await openWorkshop(page);
  const handle = workshop(page).getByRole('button', { name: 'Make the panel bigger or smaller' });
  await expect(handle).toBeVisible();
  expect(await stop(page)).toBe('half');
  const host = await page.evaluate(() => {
    const r = window.workshop.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });

  const within = async () => {
    await settled(page);
    const s = await box(page, '.sheet');
    expect(s.bottom).toBeLessThanOrEqual(host.bottom + 0.5);
    expect(s.top).toBeGreaterThanOrEqual(host.top);
    expect(s.left).toBeGreaterThanOrEqual(host.left);
    expect(s.right).toBeLessThanOrEqual(host.right + 0.5);
    return s;
  };
  const half = await within();
  // the planet sits in the part the panel leaves free
  expect((await box(page, '.stage')).bottom).toBeLessThanOrEqual(half.top + 1);

  await handle.click();
  expect(await stop(page)).toBe('closed');
  const closed = await within();
  expect(closed.height).toBeLessThan(half.height);
  // closed, Mix and the tabs are still there
  await expect(workshop(page).getByRole('button', { name: 'Mix', exact: true })).toBeVisible();
  await expect(workshop(page).getByRole('tab', { name: 'Shelf and galaxy' })).toBeVisible();
  expect((await box(page, '.stage')).height).toBeGreaterThan(half.top - host.top);

  // picking a section opens a closed panel
  await workshop(page).getByRole('tab', { name: 'Shelf and galaxy' }).click();
  expect(await stop(page)).toBe('half');

  await handle.focus();
  await page.keyboard.press('ArrowUp');
  expect(await stop(page)).toBe('full');
  const full = await within();
  expect(full.height).toBeGreaterThan(half.height);
  await page.keyboard.press('ArrowUp');
  expect(await stop(page)).toBe('full');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  expect(await stop(page)).toBe('closed');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('dragging the handle settles on the nearest stop', async ({ page }) => {
  await openWorkshop(page);
  const h = await box(page, '.handle');
  const x = (h.left + h.right) / 2;
  const y = (h.top + h.bottom) / 2;
  const drag = async (to: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 10, { steps: 2 });
    await page.mouse.move(x, to, { steps: 6 });
    await page.mouse.up();
    await settled(page);
  };
  await drag(60);
  expect(await stop(page)).toBe('full');
  const top = (await box(page, '.handle')).top;
  await page.mouse.move(x, top + 10);
  await page.mouse.down();
  await page.mouse.move(x, top + 30, { steps: 2 });
  await page.mouse.move(x, 730, { steps: 6 });
  await page.mouse.up();
  await settled(page);
  expect(await stop(page)).toBe('closed');
});

test('the panel scrolls away with the page (it is not fixed to the screen)', async ({ page }) => {
  await openWorkshop(page);
  await page.evaluate(() => {
    const after = document.createElement('div');
    after.style.height = '1200px';
    document.body.append(after);
  });
  const before = await box(page, '.sheet');
  await page.evaluate(() => scrollTo(0, 300));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(300);
  const after = await box(page, '.sheet');
  expect(before.top - after.top).toBeCloseTo(300, 0);
});

test('with reduced motion the panel does not slide', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWorkshop(page);
  const duration = await page.evaluate(
    () => getComputedStyle(window.workshop.shadowRoot!.querySelector('.sheet')!).transitionDuration,
  );
  expect(duration).toBe('0s');
});

test('on a wide screen there is no handle and the tabs sit beside the planet', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openWorkshop(page);
  await expect(workshop(page).getByRole('button', { name: 'Make the panel bigger or smaller' })).toBeHidden();
  const stage = await box(page, '.stage');
  const sheet = await box(page, '.sheet');
  expect(sheet.left).toBeGreaterThan(stage.right);
});
