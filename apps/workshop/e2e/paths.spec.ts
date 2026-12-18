import { expect, test, type Page } from '@playwright/test';
import { toVec, validatePlanet, type PlanetRecipe } from '@planedaro/kit/core';
import { footprintOf, placementProblems } from '@planedaro/kit/edit';
import { HULL_RADIUS, resolvePath, angle } from '@planedaro/kit/mixer';
import { openWorkshop, workshop } from './helpers';
import { objectPoints, openEditTab, status } from './edit-helpers';

// K12c: roads, trails and rivers. Drawn by hand in the Edit tab (tidied by the kit, ends tied to
// objects), rubbed out with the eraser, laid by the mixer with "Roads and water", and undone like
// every other step.

const full = (page: Page): Promise<PlanetRecipe> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.workshop.recipe)) as PlanetRecipe);

/** Waits until the planet on show was built from the paths (and objects) the workshop holds. */
async function builtWithPaths(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const w = window.workshop;
      const p = w.shadowRoot!.querySelector('planedaro-planet') as unknown as {
        built: { object: { getObjectByName(n: string): unknown } } | null;
        recipe: {
          nodes: { id: string; at?: number[]; rot: number; scale: number }[];
          paths?: unknown[];
        } | null;
      } | null;
      if (!p?.built || !p.recipe) return false;
      // (nodes compared by place, as builtFor does: the two copies list their keys in other orders)
      const key = (ns: { id: string; at?: number[]; rot: number; scale: number }[]) =>
        ns.map((n) => `${n.id}:${n.at?.join(',') ?? '-'}:${n.rot}:${n.scale}`).join('|');
      const same =
        JSON.stringify(p.recipe.paths ?? []) === JSON.stringify(w.recipe.paths ?? []) &&
        key(p.recipe.nodes) === key(w.recipe.nodes);
      const drawn = !!p.built.object.getObjectByName('paths');
      return same && drawn === !!w.recipe.paths?.length;
    },
    undefined,
    { timeout: 150_000 },
  );
}

/** Every rule of the kit holds. */
async function sound(page: Page): Promise<PlanetRecipe> {
  const r = await full(page);
  expect(validatePlanet(r).warnings).toEqual([]);
  expect(placementProblems(r.nodes)).toEqual([]);
  return r;
}

/** The planet's box on screen and a point on its ground (fractions of the box). */
async function planetBox(page: Page) {
  const box = (await workshop(page).locator('planedaro-planet').boundingBox())!;
  return { box, at: (fx: number, fy: number) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy }) };
}

async function drag(page: Page, points: { x: number; y: number }[]): Promise<void> {
  await page.mouse.move(points[0]!.x, points[0]!.y);
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(p.x, p.y, { steps: 3 });
  await page.mouse.up();
}

test('a road drawn from a building is smooth, tied to it, drawn on the planet and undone in one step', async ({
  page,
}) => {
  const errors = await openEditTab(page);
  const before = await full(page);
  expect(before.paths).toBeUndefined();
  // Draw on first: it brings the planet into view, so the screen points are taken after it.
  await workshop(page).getByRole('button', { name: 'Draw' }).click();
  await expect(workshop(page).getByRole('button', { name: 'Draw' })).toHaveAttribute('aria-pressed', 'true');
  // Start at the foot of a big object on screen, so the road is tied to it.
  const pts = await objectPoints(page);
  const start =
    before.nodes.find((n) => n.at && !n.link && pts[n.id] && n.family === 'house') ??
    before.nodes.find((n) => n.at && !n.link && pts[n.id])!;
  const foot = pts[start.id]!.base;
  const { at } = await planetBox(page);
  const end = at(0.5, 0.72);
  // a shaky line: small zigzags on the way
  const line = Array.from({ length: 16 }, (_, i) => ({
    x: foot.x + ((end.x - foot.x) * i) / 15 + (i % 2 ? 2 : -2),
    y: foot.y + ((end.y - foot.y) * i) / 15,
  }));
  await drag(page, line);

  await expect.poll(async () => (await full(page)).paths?.length ?? 0).toBe(1);
  const r = await sound(page);
  const path = r.paths![0]!;
  expect(path.kind).toBe('road');
  expect(path.kept).toBe(true);
  expect(path.ends?.[0]).toBe(start.id);
  // tidied: far fewer points than were drawn, evenly spaced, no zigzag left
  // (the line was drawn as 46 pointer moves; the path keeps points about 0.03 rad apart)
  expect(path.pts.length).toBeGreaterThanOrEqual(2);
  expect(path.pts.length).toBeLessThan(46);
  const v = path.pts.map(([lon, lat]) => toVec(lon, lat));
  for (let i = 1; i < v.length - 1; i++) {
    const step = angle(v[i - 1]!, v[i]!);
    expect(step).toBeGreaterThan(0.02);
    expect(step).toBeLessThan(0.04);
  }
  // the tied end starts at the edge of its object (just inside its footprint, so no gap shows)
  const line3 = resolvePath(r.nodes, path);
  const node = r.nodes.find((n) => n.id === start.id)!;
  const fromCentre = angle(line3[0]!, toVec(node.at![0], node.at![1])) * HULL_RADIUS;
  expect(fromCentre).toBeCloseTo(footprintOf(node) * 0.85, 2);
  await builtWithPaths(page);
  await expect(workshop(page).locator('[data-paths] li')).toHaveCount(1);
  await expect(workshop(page).locator('[data-paths] li').first()).toContainText('Road · w1');

  // one undo step removes it
  await page.evaluate(() => window.workshop.undo());
  expect((await full(page)).paths).toBeUndefined();
  await builtWithPaths(page);
  expect(errors).toEqual([]);
});

test('a tap with Draw on lays nothing and says the line is too short; Esc turns Draw off', async ({
  page,
}) => {
  await openEditTab(page);
  await workshop(page).getByRole('button', { name: 'Draw' }).click();
  const { at } = await planetBox(page);
  const p = at(0.5, 0.6);
  await page.mouse.click(p.x, p.y);
  await expect(status(page)).toContainText('too short');
  expect((await full(page)).paths).toBeUndefined();
  await workshop(page).locator('planedaro-planet').focus();
  await page.keyboard.press('Escape');
  await expect(workshop(page).getByRole('button', { name: 'Draw' })).toHaveAttribute('aria-pressed', 'false');
});

test('a river and a road: the eraser cuts the road in two, the list follows, Remove takes a path away', async ({
  page,
}) => {
  await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  await panel.locator('#ed-path-kind').selectOption('river');
  await workshop(page).getByRole('button', { name: 'Draw' }).click();
  // (screen points are taken after each click in the panel: the page may have scrolled)
  let { at } = await planetBox(page);
  await drag(page, [at(0.3, 0.62), at(0.4, 0.66), at(0.5, 0.68), at(0.6, 0.66), at(0.7, 0.62)]);
  await expect.poll(async () => (await full(page)).paths?.length ?? 0).toBe(1);
  await panel.locator('#ed-path-kind').selectOption('road');
  ({ at } = await planetBox(page));
  await drag(page, [at(0.5, 0.56), at(0.5, 0.64), at(0.5, 0.72), at(0.5, 0.8)]);
  await expect.poll(async () => (await full(page)).paths?.length ?? 0).toBe(2);
  const two = await sound(page);
  expect(two.paths!.map((p) => p.kind)).toEqual(['river', 'road']);
  await builtWithPaths(page);
  // the road crosses the river: the planet puts a bridge there (part of the ground mesh)
  const bridges = await page.evaluate(() => {
    const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
      built: { object: { getObjectByName(n: string): { children: unknown[] } | undefined } };
    };
    return p.built.object.getObjectByName('paths')?.children.length ?? 0;
  });
  expect(bridges).toBe(2); // ground (with the bridge) and water

  // the eraser across the middle of the road: two pieces, one undo step
  await workshop(page).getByRole('button', { name: 'Eraser' }).click();
  await expect(workshop(page).getByRole('button', { name: 'Draw' })).toHaveAttribute('aria-pressed', 'false');
  ({ at } = await planetBox(page));
  await drag(page, [at(0.45, 0.76), at(0.5, 0.76), at(0.55, 0.76)]);
  await expect.poll(async () => (await full(page)).paths?.length ?? 0).toBe(3);
  const cut = await sound(page);
  expect(cut.paths!.filter((p) => p.kind === 'road')).toHaveLength(2);
  await expect(workshop(page).locator('[data-paths] li')).toHaveCount(3);
  await page.evaluate(() => window.workshop.undo());
  expect((await full(page)).paths).toEqual(two.paths);

  // Remove in the list takes the river away
  await workshop(page).getByRole('button', { name: 'Remove River · w1' }).click();
  await expect.poll(async () => (await full(page)).paths?.map((p) => p.kind)).toEqual(['road']);
  await builtWithPaths(page);
});

test('"Roads and water" lays rivers and roads by itself; Mix keeps the choice; None takes them away', async ({
  page,
}) => {
  const errors = await openWorkshop(page);
  const select = workshop(page).locator('#ways');
  await expect(select).toHaveValue('none');
  expect((await full(page)).paths).toBeUndefined();
  await select.selectOption('both');
  await expect.poll(async () => (await full(page)).paths?.length ?? 0).toBeGreaterThan(0);
  const r = await sound(page);
  expect(r.paths!.some((p) => p.kind === 'river')).toBe(true);
  expect(r.paths!.every((p) => !p.kept)).toBe(true);
  await builtWithPaths(page);

  await workshop(page).getByRole('button', { name: 'Mix', exact: true }).click();
  await expect(select).toHaveValue('both');
  await expect.poll(async () => (await full(page)).seed).not.toBe(r.seed);
  expect((await sound(page)).paths?.length ?? 0).toBeGreaterThan(0);

  await select.selectOption('none');
  await expect.poll(async () => (await full(page)).paths).toBeUndefined();
  await builtWithPaths(page);
  expect(errors).toEqual([]);
});
