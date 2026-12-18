import { expect, test } from '@playwright/test';
import { familySpec } from '@planedaro/kit/mixer';
import { workshop } from './helpers';
import { builtFor, objectPoints, openEditTab, recipe, selectSomething } from './edit-helpers';

// K12b: the kit's `<planedaro-planet editing>` hook as the workshop uses it: a pointer the editor
// takes does not turn the planet, empty ground still does, and what the editor draws over the
// planet (`overlay`) is never part of a picture or a model.

const big = (n: { family: string }) => !familySpec(n.family)?.small && !familySpec(n.family)?.creature;

// The view's turn as the element holds it (`rayAt` brings the planet's pose up to date first).
const turn = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
      built: { object: { rotation: { y: number } } };
      rayAt(x: number, y: number): unknown;
    };
    p.rayAt(0, 0);
    return p.built.object.rotation.y;
  });

test('dragging the selected object does not turn the planet; dragging empty space does', async ({ page }) => {
  await openEditTab(page);
  const { p } = await selectSomething(page, big);
  const before = await turn(page);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(p.x + i * 3, p.y);
  await page.mouse.up();
  await builtFor(page);
  expect(await turn(page)).toBe(before);

  // empty space: a corner of the canvas, far from the planet
  const box = (await workshop(page).locator('planedaro-planet').boundingBox())!;
  const x = box.x + 12;
  const y = box.y + box.height - 12;
  const ids = await objectPoints(page);
  expect(Object.values(ids).some((q) => Math.hypot(q.x - x, q.y - y) < 20)).toBe(false);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + i * 12, y);
  await page.mouse.up();
  expect(await turn(page)).not.toBe(before);
});

test('the selection ring is never part of the model or the picture', async ({ page }) => {
  await openEditTab(page);
  const r = await recipe(page);
  const files = () =>
    page.evaluate(async () => {
      const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
        overlay: { children: unknown[] };
        toGlb(): Promise<{ bytes: Uint8Array<ArrayBuffer> }>;
        toPng(o: { size: number }): Promise<Uint8Array<ArrayBuffer>>;
      };
      const glb = (await p.toGlb()).bytes;
      const png = await p.toPng({ size: 128 });
      const hash = async (b: Uint8Array<ArrayBuffer>) =>
        [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16)).join('');
      return { overlay: p.overlay.children.length, glb: await hash(glb), png: await hash(png) };
    });
  const plain = await files();
  expect(plain.overlay).toBe(0);
  await selectSomething(page, big);
  const withRing = await files();
  expect(withRing.overlay).toBeGreaterThan(0);
  expect(withRing.glb).toBe(plain.glb);
  expect(withRing.png).toBe(plain.png);
  expect(await recipe(page)).toEqual(r);
});
