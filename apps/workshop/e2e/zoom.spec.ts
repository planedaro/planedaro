import { expect, test, type Page } from '@playwright/test';
import { openWorkshop, workshop } from './helpers';
import { openEditTab, recipe, selectSomething } from './edit-helpers';

// 0.2.1: the workshop's planet is `zoomable`: the wheel, two fingers and + / − bring it closer
// (up to PLANET_ZOOM.max, 2), 0 goes back; with an object selected on the Edit tab, + / − size it.

type Zoomable = HTMLElement & {
  zoom: number;
  rayAt(x: number, y: number): { ray: { origin: { length(): number } } } | null;
  groundAt(x: number, y: number): [number, number] | null;
};

/** The planet's zoom, the camera's distance from the planet's centre and how much ground it shows. */
const view = (page: Page) =>
  page.evaluate(() => {
    const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as Zoomable;
    const r = p.getBoundingClientRect();
    let ground = 0;
    for (let y = r.top + 8; y < r.bottom; y += 16)
      for (let x = r.left + 8; x < r.right; x += 16) if (p.groundAt(x, y)) ground++;
    return {
      zoom: p.zoom,
      distance: p.rayAt(r.left + r.width / 2, r.top + r.height / 2)!.ray.origin.length(),
      ground,
    };
  });

/** Only the zoom (readable during a rebuild too, when `rayAt` has no planet). */
const zoomOf = (page: Page) =>
  page.evaluate(
    () => (window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as Zoomable).zoom,
  );

const centre = async (page: Page) => {
  const box = (await workshop(page).locator('planedaro-planet').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test('the wheel and the + / − / 0 keys bring the planet closer and back', async ({ page }) => {
  const errors = await openWorkshop(page);
  const start = await view(page);
  expect(start.zoom).toBe(1);

  const c = await centre(page);
  await page.mouse.move(c.x, c.y);
  const scrollBefore = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, -300);
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(1.4);
  const near = await view(page);
  expect(near.distance).toBeLessThan(start.distance * 0.75);
  expect(near.ground).toBeGreaterThan(start.ground);
  // the page did not scroll while the planet took the wheel
  expect(await page.evaluate(() => scrollY)).toBe(scrollBefore);

  // never closer than the limit
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -400);
  await expect.poll(() => zoomOf(page)).toBe(2);

  await workshop(page).locator('planedaro-planet').focus();
  await page.keyboard.press('0');
  await expect.poll(() => zoomOf(page)).toBe(1);
  expect((await view(page)).distance).toBeCloseTo(start.distance, 5);
  await page.keyboard.press('+');
  await expect.poll(() => zoomOf(page)).toBeCloseTo(1.25, 5);
  await page.keyboard.press('-');
  await page.keyboard.press('-');
  await expect.poll(() => zoomOf(page)).toBe(1);

  // a new planet keeps the zoom
  await page.keyboard.press('+');
  await workshop(page).getByRole('button', { name: 'Mix', exact: true }).click();
  await expect.poll(() => zoomOf(page)).toBeCloseTo(1.25, 5);

  // without the attribute the planet goes back to the standard view and the wheel is the page's
  await page.evaluate(() =>
    window.workshop.shadowRoot!.querySelector('planedaro-planet')!.removeAttribute('zoomable'),
  );
  await expect.poll(() => zoomOf(page)).toBe(1);
  await page.mouse.move(c.x, c.y);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(200);
  expect(await zoomOf(page)).toBe(1);
  expect(errors).toEqual([]);
});

test('on the Edit tab + sizes the selected object, and zooms when nothing is selected', async ({ page }) => {
  const errors = await openEditTab(page);
  const { id, node } = await selectSomething(page);
  await workshop(page).locator('planedaro-planet').focus();
  await page.keyboard.press('+');
  await expect
    .poll(async () => (await recipe(page)).nodes.find((n) => n.id === id)!.scale)
    .toBeGreaterThan(node.scale);
  expect(await zoomOf(page)).toBe(1);

  await page.keyboard.press('Escape');
  await page.keyboard.press('+');
  await expect.poll(() => zoomOf(page)).toBeCloseTo(1.25, 5);
  expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  test('two fingers spreading apart bring the planet closer', async ({ page }) => {
    const errors = await openWorkshop(page);
    const before = await recipe(page);
    const c = await centre(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', gap: number, fingers = 2) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          type === 'touchEnd'
            ? []
            : [
                { x: c.x - gap, y: c.y, id: 1, radiusX: 4, radiusY: 4, force: 1 },
                { x: c.x + gap, y: c.y, id: 2, radiusX: 4, radiusY: 4, force: 1 },
              ].slice(0, fingers),
      });
    await touch('touchStart', 30, 1);
    await touch('touchStart', 30);
    for (let i = 1; i <= 10; i++) await touch('touchMove', 30 + i * 2);
    await touch('touchEnd', 0);
    // the fingers went from 60 px to 100 px apart
    await expect.poll(() => zoomOf(page)).toBeCloseTo(100 / 60, 1);
    // a pinch neither pokes nor changes the planet
    expect(JSON.stringify(await recipe(page))).toBe(JSON.stringify(before));
    expect(errors).toEqual([]);
  });
});
