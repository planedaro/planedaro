import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { validatePlanet } from '@planedaro/kit/core';
import { placementProblems } from '@planedaro/kit/edit';

type Node = { id: string; family: string; at?: [number, number]; slots: Record<string, string[]> };
type Recipe = { nodes: Node[]; show: unknown[] };
type Edit = {
  on(v: boolean): void;
  selected(): string;
  recipe(): Recipe;
  screenOf(id: string): { x: number; y: number } | null;
  pickTimes(): number[];
  canUndo(): boolean;
  showing(): boolean;
};
type W = { labMixer: { edit: Edit; frames(): number } };

const edit = <T>(page: Page, fn: (e: Edit) => T): Promise<T> =>
  page.evaluate<T>(`(${fn.toString()})(window.labMixer.edit)`);

async function ready(page: Page) {
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
}

/** Clicks visible objects until one gets selected; returns its id and screen point. */
async function selectSomething(page: Page, family?: string) {
  const pts = await edit(page, (e) =>
    e
      .recipe()
      .nodes.filter((n) => n.at && n.family !== 'pipe')
      .map((n) => ({ id: n.id, family: n.family, p: e.screenOf(n.id) })),
  );
  const vp = page.viewportSize()!;
  for (const v of pts) {
    if (family && v.family !== family) continue;
    if (!v.p || v.p.x < 360 || v.p.x > vp.width - 20 || v.p.y < 40 || v.p.y > vp.height - 40) continue;
    await page.mouse.click(v.p.x, v.p.y);
    await page.waitForTimeout(120);
    const sel = await edit(page, (e) => e.selected());
    if (sel) return { id: sel, p: v.p };
  }
  throw new Error('nothing could be selected');
}

/**
 * Opens the mixer in edit mode. The journey is split in three tests (each with its own time
 * budget): software rendering in CI draws a frame in about half a second, and one long test ran
 * past the default 60 s although every check passed.
 */
async function openEditor(page: Page, info: TestInfo) {
  const query = (info.project.metadata as { query?: string }).query ?? '';
  test.skip(query === '' && !process.env.PLANEDARO_REAL_GPU, 'WebGPU project needs a real GPU');
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`mixer.html${query}`);
  await ready(page);
  await edit(page, (e) => e.on(true));
  await expect(page.locator('#edit')).toBeVisible();

  const sound = async () => {
    const r = await edit(page, (e) => e.recipe());
    expect(validatePlanet(r).warnings).toEqual([]);
    expect(placementProblems(r.nodes as never)).toEqual([]);
    return r;
  };
  return { errors, sound };
}

test('K4 edit: select and drag — every rule holds @timing', async ({ page }, info) => {
  const { errors, sound } = await openEditor(page, info);

  // Select: tapping an object selects it, and picking is fast enough without a BVH.
  const first = await selectSomething(page);
  await expect(page.locator('#ed-name')).toContainText(first.id);
  // One tap is one timing, and one timing can land on a busy moment of the machine (CI failed
  // once at 18 ms on 2026-12-16, 2-3 ms in the cloud). Tapping the selected object keeps it
  // selected, so tap it until there are at least 5 timings and judge the median.
  for (let i = (await edit(page, (e) => e.pickTimes())).length; i < 5; i++) {
    await page.mouse.click(first.p.x, first.p.y);
    await page.waitForTimeout(120);
  }
  await expect(page.locator('#ed-name')).toContainText(first.id);
  const picks = await edit(page, (e) => e.pickTimes());
  const median = [...picks].sort((x, y) => x - y)[Math.floor(picks.length / 2)]!;
  info.annotations.push({ type: 'pick ms', description: picks.map((x) => x.toFixed(1)).join(' ') });
  console.log(`edit pick times: ${picks.map((x) => x.toFixed(1)).join(' ')} ms, median ${median.toFixed(1)}`);
  expect(picks.length).toBeGreaterThanOrEqual(5);
  expect(median).toBeLessThan(16);

  // Drag: press on the selected object, move, release — it moves (or is refused and stays).
  const before = (await sound()).nodes.find((n) => n.id === first.id)!.at!;
  await page.mouse.move(first.p.x, first.p.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(first.p.x + i * 6, first.p.y + i * 3);
  await page.mouse.up();
  await ready(page);
  const moved = (await sound()).nodes.find((n) => n.id === first.id)!;
  const note = await page.locator('#notes').textContent();
  expect(
    JSON.stringify(moved.at) !== JSON.stringify(before) || (note ?? '').length > 0,
    'moved, or told why not',
  ).toBe(true);
  expect(errors).toEqual([]);
});

test('K4 edit: delete, undo and add — every rule holds', async ({ page }, info) => {
  const { errors, sound } = await openEditor(page, info);
  await selectSomething(page);

  // Delete with the key, undo with Ctrl+Z: the very same recipe comes back.
  const count = (await sound()).nodes.length;
  const snapshot = JSON.stringify(await edit(page, (e) => e.recipe()));
  await page.keyboard.press('Delete');
  await ready(page);
  expect((await sound()).nodes.length).toBeLessThan(count);
  await page.keyboard.press('Control+z');
  await ready(page);
  expect(JSON.stringify(await edit(page, (e) => e.recipe()))).toBe(snapshot);

  // Add a crate from the list: one more object, selected, rules intact.
  await page.locator('#add button[data-family="crate"]').click();
  await ready(page);
  const added = await sound();
  expect(added.nodes.length).toBe(count + 1);
  await expect(page.locator('#ed-name')).toContainText('crate');
  expect(errors).toEqual([]);
});

test('K4 edit: the poke show plays, ends by itself, then the page is idle', async ({ page }, info) => {
  const { errors } = await openEditor(page, info);

  // Poke: with looping motion off the planet is idle; the show still plays, then ends by itself.
  await page.locator('#play').uncheck();
  await page.waitForTimeout(300);
  const f0 = await page.evaluate(() => (window as unknown as W).labMixer.frames());
  await page.locator('#poke').click();
  await expect.poll(() => edit(page, (e) => e.showing())).toBe(true);
  // Frames are drawn while it plays (software rendering in CI draws only a few per second).
  await expect
    .poll(() => page.evaluate(() => (window as unknown as W).labMixer.frames()), { timeout: 10_000 })
    .toBeGreaterThan(f0 + 3);
  await expect.poll(() => edit(page, (e) => e.showing()), { timeout: 20_000 }).toBe(false);
  // ...and then it is idle again: no frames while nothing moves.
  await page.waitForTimeout(600);
  const f1 = await page.evaluate(() => (window as unknown as W).labMixer.frames());
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as unknown as W).labMixer.frames())).toBe(f1);

  await page.screenshot({ path: info.outputPath('edit.png') });
  expect(errors).toEqual([]);
});
