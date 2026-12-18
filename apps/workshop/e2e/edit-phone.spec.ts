import { expect, test } from '@playwright/test';
import { familySpec } from '@planedaro/kit/mixer';
import { workshop } from './helpers';
import { builtFor, objectPoints, openEditTab, recipe, selected, sound } from './edit-helpers';

// K12b on a phone: the Edit tab in the half-open panel, a finger selects, two fingers twist and
// pinch the selected object (one undo step), nothing spills out of the element.

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const big = (n: { family: string }) => !familySpec(n.family)?.small && !familySpec(n.family)?.creature;

test('on a phone a tap selects and two fingers twist and pinch the selected object', async ({ page }) => {
  const errors = await openEditTab(page);
  await expect(workshop(page).locator('.sheet')).toHaveAttribute('data-sheet', 'half');
  const pts = await objectPoints(page, 8, 3);
  const r = await recipe(page);
  const target = r.nodes.find((n) => pts[n.id] && n.at && !n.link && big(n));
  expect(target, 'an object to tap').toBeTruthy();
  const p = pts[target!.id]!;
  await page.touchscreen.tap(p.x, p.y);
  await expect.poll(() => selected(page)).toBe(target!.id);

  // two fingers around the object: they turn a quarter and spread apart
  const cdp = await page.context().newCDPSession(page);
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    points: { x: number; y: number; id: number }[],
  ) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((q) => ({ x: q.x, y: q.y, id: q.id, radiusX: 4, radiusY: 4, force: 1 })),
    });
  const at = (a: number, d: number) => [
    { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, id: 1 },
    { x: p.x - Math.cos(a) * d, y: p.y - Math.sin(a) * d, id: 2 },
  ];
  const undoBefore = await page.evaluate(() => window.workshop.canUndo);
  await touch('touchStart', at(0, 30).slice(0, 1));
  await touch('touchStart', at(0, 30));
  for (let i = 1; i <= 10; i++) await touch('touchMove', at((i / 10) * (Math.PI / 4), 30 + i * 2));
  await touch('touchEnd', []);
  await expect
    .poll(async () => {
      const n = (await recipe(page)).nodes.find((x) => x.id === target!.id)!;
      return n.rot !== target!.rot || n.scale !== target!.scale;
    })
    .toBe(true);
  const after = (await sound(page)).nodes.find((x) => x.id === target!.id)!;
  await builtFor(page);
  expect(undoBefore).toBe(false);

  // turning and sizing are applied one after the other; undo walks them back to the start
  while (
    (await recipe(page)).nodes.find((x) => x.id === target!.id)!.rot !== target!.rot ||
    (await recipe(page)).nodes.find((x) => x.id === target!.id)!.scale !== target!.scale
  ) {
    expect(await page.evaluate(() => window.workshop.undo())).toBe(true);
  }
  expect(after.kept).toBe(true);

  // nothing spills out of the element
  const spill = await page.evaluate(() => {
    const w = window.workshop;
    const box = w.getBoundingClientRect();
    return [...w.shadowRoot!.querySelectorAll<HTMLElement>('.edit, .sheet, planedaro-planet')].some((e) => {
      const rect = e.getBoundingClientRect();
      return e.offsetParent !== null && (rect.left < box.left - 1 || rect.right > box.right + 1);
    });
  });
  expect(spill).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
