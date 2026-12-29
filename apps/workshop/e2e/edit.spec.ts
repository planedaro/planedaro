import { expect, test } from '@playwright/test';
import { familySpec } from '@planedaro/kit/mixer';
import { workshop } from './helpers';
import {
  builtFor,
  groundPoint,
  objectPoints,
  openEditTab,
  recipe,
  selectSomething,
  selected,
  sound,
  status,
  type Node,
} from './edit-helpers';

// K12b: the Edit tab. Every edit goes through the kit's editor (every placement rule holds) and
// is one step of the workshop's own undo history, mixed in order with the cards' steps.

const big = (n: Node) => !familySpec(n.family)?.small && !familySpec(n.family)?.creature;

test('tap selects an object, dragging moves it, the rules hold, undo puts it back', async ({ page }) => {
  const errors = await openEditTab(page);
  const before = await sound(page);
  // while editing, a tap selects: it does not poke the planet
  await page.evaluate(() => {
    const w = window as unknown as { pokes: number };
    w.pokes = 0;
    window.workshop.addEventListener('poke', () => w.pokes++);
  });
  const { id, p, node } = await selectSomething(page, big);
  expect(await page.evaluate(() => (window as unknown as { pokes: number }).pokes)).toBe(0);
  await expect(workshop(page).locator('[data-sel]')).toContainText(id);

  // drag it a little; the ghost follows, the edit is applied on release
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(p.x + i * 4, p.y + i * 2);
  await page.mouse.up();
  await expect.poll(async () => (await recipe(page)).nodes.find((n) => n.id === id)?.at).not.toEqual(node.at);
  const moved = await sound(page);
  const m = moved.nodes.find((n) => n.id === id)!;
  expect(m.kept).toBe(true);
  expect(moved.nodes.length).toBe(before.nodes.length);
  expect(await selected(page)).toBe(id);
  await builtFor(page);

  // one undo step gives the planet back exactly as it was
  await page.evaluate(() => window.workshop.undo());
  expect((await recipe(page)).nodes).toEqual(before.nodes);
  await builtFor(page);
  expect(errors).toEqual([]);
});

test('dropping an object onto another one is refused: nothing changes and the reason is said', async ({
  page,
}) => {
  await openEditTab(page);
  const pts = await objectPoints(page);
  const { id, p } = await selectSomething(page, big);
  const before = await recipe(page);
  const canUndo = await page.evaluate(() => window.workshop.canUndo);
  // the other big object nearest on screen
  const other = before.nodes
    .filter((n) => n.id !== id && pts[n.id] && n.at && !n.link && big(n))
    .map((n) => ({ n, d: Math.hypot(pts[n.id]!.x - p.x, pts[n.id]!.y - p.y) }))
    .sort((a, b) => a.d - b.d)[0]!;
  const to = await groundPoint(page, other.n.at!);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++)
    await page.mouse.move(p.x + ((to.x - p.x) * i) / 10, p.y + ((to.y - p.y) * i) / 10);
  await page.mouse.up();
  await expect(status(page)).toHaveText(/Something is in the way\.|Three objects already stand here\./);
  expect((await recipe(page)).nodes).toEqual(before.nodes);
  expect(await page.evaluate(() => window.workshop.canUndo)).toBe(canUndo);
});

test('add, duplicate and delete from the panel; undo walks back through cards and edits in order', async ({
  page,
}) => {
  const errors = await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  const start = await recipe(page);

  // a card first (Mix tab), then three edits
  await workshop(page).getByRole('tab', { name: 'Mix' }).click();
  const style = workshop(page).getByRole('combobox', { name: 'Style' });
  const styles = await style
    .locator('option')
    .evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value));
  const current = await style.inputValue();
  await style.selectOption(styles.find((s) => s !== current)!);
  await builtFor(page);
  const afterCard = await recipe(page);
  expect(afterCard).not.toEqual(start);
  await workshop(page).getByRole('tab', { name: 'Edit' }).click();

  await panel.getByRole('searchbox', { name: 'Find an object' }).fill('lantern');
  const lantern = panel.locator('[data-family=lantern]');
  await expect(lantern).toBeVisible();
  await expect(panel.locator('.families button:not([hidden])')).toHaveCount(1);
  await lantern.click();
  await expect.poll(async () => (await recipe(page)).nodes.length).toBe(afterCard.nodes.length + 1);
  const added = await sound(page);
  const id = await selected(page);
  expect(added.nodes.find((n) => n.id === id)?.family).toBe('lantern');
  await expect(status(page)).toHaveText('Lantern added.');

  await panel.getByRole('button', { name: 'Duplicate' }).click();
  await expect.poll(async () => (await recipe(page)).nodes.length).toBe(afterCard.nodes.length + 2);
  const copy = await selected(page);
  expect(copy).not.toBe(id);
  await sound(page);

  await panel.getByRole('button', { name: 'Delete' }).click();
  await expect.poll(async () => (await recipe(page)).nodes.length).toBe(afterCard.nodes.length + 1);
  expect(await selected(page)).toBe('');
  await sound(page);

  // undo: the delete, the duplicate, the add, then the card
  const undo = () => page.evaluate(() => window.workshop.undo());
  await undo();
  expect((await recipe(page)).nodes.length).toBe(afterCard.nodes.length + 2);
  await undo();
  expect((await recipe(page)).nodes).toEqual(added.nodes);
  await undo();
  expect((await recipe(page)).nodes).toEqual(afterCard.nodes);
  await undo();
  expect(await recipe(page)).toEqual(start);
  // and redo comes back the same way
  await page.evaluate(() => window.workshop.redo());
  expect(await recipe(page)).toEqual(afterCard);
  await builtFor(page);
  expect(errors).toEqual([]);
});

test('objects edited by hand stay when a card changes; Sample starts afresh', async ({ page }) => {
  await openEditTab(page);
  const { id } = await selectSomething(page, big);
  await workshop(page)
    .getByRole('tabpanel', { name: 'Edit' })
    .getByRole('button', { name: 'Turn right' })
    .click();
  await expect.poll(async () => (await recipe(page)).nodes.find((n) => n.id === id)?.kept).toBe(true);
  const edited = (await recipe(page)).nodes.find((n) => n.id === id)!;

  await workshop(page).getByRole('tab', { name: 'Mix' }).click();
  const topic = workshop(page).getByRole('combobox', { name: 'Topic' });
  const topics = await topic
    .locator('option')
    .evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value));
  const was = await topic.inputValue();
  await topic.selectOption(topics.find((t) => t !== was)!);
  const remixed = await sound(page);
  const kept = remixed.nodes.find(
    (n) => n.family === edited.family && n.kept && n.at?.join() === edited.at?.join(),
  );
  expect(kept, 'the edited object stands where it was').toBeTruthy();
  expect(kept!.rot).toBe(edited.rot);

  await workshop(page).getByRole('button', { name: 'Sample' }).click();
  const sample = await recipe(page);
  expect(sample.nodes.some((n) => n.kept)).toBe(false);
});

test('join two objects with a pipe, a fence or a bridge', async ({ page }) => {
  const errors = await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  const pts = await objectPoints(page);
  const r = await recipe(page);
  const links = r.nodes.filter((n) => n.link).length;
  const standing = r.nodes.filter((n) => pts[n.id] && n.at && !n.link && big(n));
  // pairs nearest on screen first: a pipe has a length limit
  const pairs = standing
    .flatMap((a, i) =>
      standing
        .slice(i + 1)
        .map((b) => ({ a, b, d: Math.hypot(pts[a.id]!.x - pts[b.id]!.x, pts[a.id]!.y - pts[b.id]!.y) })),
    )
    .filter((x) => !r.nodes.some((n) => n.link && n.link.includes(x.a.id) && n.link.includes(x.b.id)))
    .sort((x, y) => x.d - y.d)
    .slice(0, 8);
  let joined = false;
  for (const { a, b } of pairs) {
    await page.mouse.click(pts[a.id]!.x, pts[a.id]!.y);
    await expect.poll(() => selected(page)).toBe(a.id);
    await panel.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(status(page)).toHaveText(/Tap the second object for the /);
    await page.mouse.click(pts[b.id]!.x, pts[b.id]!.y);
    await expect(status(page)).not.toHaveText(/Tap the second object/);
    if ((await recipe(page)).nodes.filter((n) => n.link).length === links + 1) {
      joined = true;
      break;
    }
  }
  expect(joined, 'one of the nearest pairs can be joined').toBe(true);
  const after = await sound(page);
  const link = after.nodes.find((n) => n.link && !r.nodes.some((o) => o.id === n.id))!;
  expect(link.family).toBe('pipe');
  await builtFor(page);
  expect(errors).toEqual([]);
});

test('the keyboard path: pick from the list, nudge, turn, delete, let go', async ({ page }) => {
  await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  const r = await recipe(page);
  const target = r.nodes.find((n) => n.at && !n.link && big(n))!;
  await panel.getByRole('combobox', { name: 'Objects' }).selectOption(target.id);
  expect(await selected(page)).toBe(target.id);

  const planet = workshop(page).locator('planedaro-planet');
  await planet.focus();
  const turnBefore = await page.evaluate(
    () =>
      (
        window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
          built: { object: { rotation: { y: number } } };
        }
      ).built.object.rotation.y,
  );
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(async () => (await recipe(page)).nodes.find((n) => n.id === target.id)?.at)
    .not.toEqual(target.at);
  await builtFor(page);
  // the arrow moved the object, not the view
  const turnAfter = await page.evaluate(
    () =>
      (
        window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
          built: { object: { rotation: { y: number } } };
        }
      ).built.object.rotation.y,
  );
  expect(turnAfter).toBe(turnBefore);
  await page.keyboard.press('r');
  await expect
    .poll(async () => (await recipe(page)).nodes.find((n) => n.id === target.id)?.rot)
    .not.toBe(target.rot);
  await sound(page);
  await page.keyboard.press('Escape');
  expect(await selected(page)).toBe('');

  await panel.getByRole('combobox', { name: 'Objects' }).selectOption(target.id);
  await planet.focus();
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await recipe(page)).nodes.some((n) => n.id === target.id)).toBe(false);
  await sound(page);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await recipe(page)).nodes.some((n) => n.id === target.id)).toBe(true);
});

test('a share link opens the edited planet as it was edited', async ({ page, context }) => {
  await openEditTab(page);
  await selectSomething(page, big);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  await panel.getByRole('button', { name: 'Turn right' }).click();
  await expect.poll(async () => (await recipe(page)).nodes.some((n) => n.kept)).toBe(true);
  const edited = await sound(page);
  await workshop(page).getByRole('tab', { name: 'Share and download' }).click();
  await workshop(page).getByRole('button', { name: 'Copy link' }).click();
  await expect(status(page)).toHaveText('Link copied.');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const other = await context.newPage();
  await other.goto(link);
  await expect
    .poll(() => other.evaluate(() => window.workshop?.recipe?.nodes.some((n) => n.kept) ?? false), {
      timeout: 60_000,
    })
    .toBe(true);
  expect((await recipe(other)).nodes).toEqual(edited.nodes);
});

test('outside the Edit tab a tap pokes the planet again', async ({ page }) => {
  await openEditTab(page);
  const planet = workshop(page).locator('planedaro-planet');
  await expect(planet).toHaveAttribute('editing', '');
  await workshop(page).getByRole('tab', { name: 'Mix' }).click();
  await expect(planet).not.toHaveAttribute('editing', '');
  const box = (await planet.boundingBox())!;
  // The listener is set (awaited) BEFORE the click: an un-awaited page.evaluate does not promise
  // that, and on a slow machine the event came first and was missed (K12b flake, 2026-12-21).
  await page.evaluate(() => {
    (window as unknown as { poked: Promise<boolean> }).poked = new Promise<boolean>((done) => {
      window.workshop.addEventListener('poke', () => done(true), { once: true });
      setTimeout(() => done(false), 10_000);
    });
  });
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(await page.evaluate(() => (window as unknown as { poked: Promise<boolean> }).poked)).toBe(true);
});
