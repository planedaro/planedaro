import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// The galaxy window's own files: card PNG/SVG, a picture of the view and the galaxy file.
// Every file but the SVG opens the same galaxy again through "Open a file"; a galaxy code opens
// it through the code box; and the galaxy's planets can be put back on the shelf.

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?webgl&lang=en');
  await built(page);
  return errors;
}

/** Waits until the planet on show is built from the recipe the workshop holds. */
async function built(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const w = window.workshop;
      const p = w?.shadowRoot?.querySelector('planedaro-planet') as
        (HTMLElement & { built: unknown; recipe: { seed: number; mix: unknown } | null }) | null;
      return (
        !!p?.built &&
        p.recipe?.seed === w.recipe.seed &&
        JSON.stringify(p.recipe?.mix) === JSON.stringify(w.recipe.mix)
      );
    },
    undefined,
    { timeout: 150_000 },
  );
}

const shadow = (page: Page) => page.locator('planedaro-workshop');
const galaxyStatus = (page: Page) => shadow(page).locator('dialog .gstatus');
const shelfButtons = (page: Page) => shadow(page).getByRole('button', { name: /^Remove .* from the shelf$/ });

/** Resolves with the planet count of the next galaxy that is ready in the workshop. */
const nextGalaxy = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((done) =>
        window.workshop.shadowRoot!.addEventListener('ready', (e) => {
          const d = (e as CustomEvent<{ planets?: number }>).detail;
          if (typeof d.planets === 'number') done(d.planets);
        }),
      ),
  );

/**
 * Resolves when the next galaxy is ready, with its planet count and the galaxy window's message at
 * the moment the galaxy was added to the window; or at once, with 0 planets, when the workshop
 * says it found no galaxy to open.
 */
const openedGalaxy = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ planets: number; status: string }>((done) => {
        const root = window.workshop.shadowRoot!;
        const dialog = root.querySelector('dialog')!;
        let added: string | null = null;
        new MutationObserver(() => {
          if (added === null && dialog.querySelector('planedaro-galaxy'))
            added = dialog.querySelector('.gstatus')?.textContent ?? '';
        }).observe(dialog, { childList: true });
        root.addEventListener('ready', (e) => {
          const d = (e as CustomEvent<{ planets?: number }>).detail;
          if (typeof d.planets === 'number') done({ planets: d.planets, status: added ?? '' });
        });
        const box = root.querySelector('.status');
        if (box)
          new MutationObserver(() => {
            if (/found/.test(box.textContent ?? '')) done({ planets: 0, status: box.textContent ?? '' });
          }).observe(box, { childList: true, characterData: true, subtree: true });
      }),
  );

/** Two planets on a fresh shelf, then the galaxy window open on them. */
async function shelfGalaxy(page: Page): Promise<void> {
  await page.evaluate(() => localStorage.removeItem('planedaro-shelf'));
  await page.reload();
  await built(page);
  await shadow(page).getByRole('tab', { name: 'Shelf and galaxy' }).click();
  await shadow(page).getByRole('button', { name: 'Put on shelf' }).click();
  await expect(shelfButtons(page)).toHaveCount(1);
  await shadow(page).getByRole('button', { name: 'Mix', exact: true }).click();
  await built(page);
  await shadow(page).getByRole('button', { name: 'Put on shelf' }).click();
  await expect(shelfButtons(page)).toHaveCount(2);
  const ready = nextGalaxy(page);
  await shadow(page).getByRole('button', { name: 'See as a galaxy' }).click();
  expect(await ready).toBe(2);
}

function pngSize(b: Buffer): { width: number; height: number } {
  expect(b.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

test('the galaxy window saves the galaxy, and every file opens it again', async ({ page }) => {
  const errors = await open(page);
  await shelfGalaxy(page);
  const files: Record<string, Buffer> = {};
  for (const label of [
    'Galaxy card (PNG)',
    'Galaxy card (SVG)',
    'Galaxy picture (PNG)',
    'Galaxy file (JSON)',
  ]) {
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      shadow(page).getByRole('button', { name: label }).click(),
    ]);
    files[dl.suggestedFilename()] = readFileSync(await dl.path());
    await expect(galaxyStatus(page)).toContainText('downloaded');
  }
  expect(Object.keys(files).sort()).toEqual(
    [
      'my-shelf-galaxy-galaxy-card.png',
      'my-shelf-galaxy-galaxy-card.svg',
      'my-shelf-galaxy-galaxy.png',
      'my-shelf-galaxy.galaxy.json',
    ].sort(),
  );
  const json = JSON.parse(files['my-shelf-galaxy.galaxy.json']!.toString('utf8')) as {
    kind: string;
    name: string;
    orbits: unknown[];
  };
  expect(json.kind).toBe('galaxy');
  expect(json.name).toBe('My shelf galaxy');
  expect(json.orbits).toHaveLength(2);
  expect(files['my-shelf-galaxy-galaxy-card.svg']!.toString('utf8')).toContain('My shelf galaxy');
  // The picture is the window's view: as big as the canvas, and not one flat colour.
  const pic = pngSize(files['my-shelf-galaxy-galaxy.png']!);
  expect(pic.width).toBeGreaterThan(300);
  expect(pic.height).toBeGreaterThan(200);
  const colours = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, 64, 64);
    const d = ctx.getImageData(0, 0, 64, 64).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4)
      seen.add((d[i]! >> 4) * 256 + (d[i + 1]! >> 4) * 16 + (d[i + 2]! >> 4));
    return seen.size;
  }, files['my-shelf-galaxy-galaxy.png']!.toString('base64'));
  expect(colours).toBeGreaterThan(8);

  await shadow(page).getByRole('button', { name: 'Close' }).click();
  await expect(shadow(page).locator('planedaro-galaxy')).toHaveCount(0);
  await shadow(page).getByRole('tab', { name: 'Share and download' }).click();
  const types: Record<string, string> = { png: 'image/png', json: 'application/json' };
  for (const name of [
    'my-shelf-galaxy-galaxy-card.png',
    'my-shelf-galaxy-galaxy.png',
    'my-shelf-galaxy.galaxy.json',
  ]) {
    const opened = openedGalaxy(page);
    await shadow(page)
      .locator('input[type=file]')
      .setInputFiles({ name, mimeType: types[name.split('.').pop()!]!, buffer: files[name]! });
    // Wait for the galaxy itself (without a GPU its first frame can keep the page busy for
    // seconds), then check the order: the message was shown before the galaxy was added.
    const { planets, status } = await opened;
    expect(status, name).toBe('The galaxy My shelf galaxy is open.');
    expect(planets, name).toBe(2);
    await expect(galaxyStatus(page), name).toHaveText('The galaxy My shelf galaxy is open.');
    await shadow(page).getByRole('button', { name: 'Close' }).click();
  }
  expect(errors).toEqual([]);
});

test('a galaxy code opens in the galaxy window and its planets go back on the shelf', async ({ page }) => {
  const errors = await open(page);
  await shelfGalaxy(page);
  const code = await page.evaluate(async () => {
    const g = window.workshop.shadowRoot!.querySelector('planedaro-galaxy')!;
    return g.getAttribute('code')!;
  });
  expect(code.startsWith('g1.')).toBe(true);
  await shadow(page).getByRole('button', { name: 'Close' }).click();

  // An empty shelf, then the code: both planets come back from the galaxy.
  for (const _ of [0, 1]) await shelfButtons(page).first().click();
  await expect(shelfButtons(page)).toHaveCount(0);
  await shadow(page).getByRole('tab', { name: 'Share and download' }).click();
  await shadow(page).getByRole('textbox', { name: 'share code or link' }).fill(code);
  const ready = nextGalaxy(page);
  await shadow(page).getByRole('button', { name: 'Open', exact: true }).click();
  expect(await ready).toBe(2);
  await shadow(page).getByRole('button', { name: 'Put its planets on the shelf' }).click();
  await expect(galaxyStatus(page)).toHaveText('2 planets are on the shelf now.');
  await shadow(page).getByRole('button', { name: 'Put its planets on the shelf' }).click();
  await expect(galaxyStatus(page)).toHaveText('These planets are all on the shelf already.');
  await shadow(page).getByRole('button', { name: 'Close' }).click();
  await expect(shelfButtons(page)).toHaveCount(2);
  // The shelf is kept in the browser: it is still there after a reload.
  await page.reload();
  await built(page);
  await shadow(page).getByRole('tab', { name: 'Shelf and galaxy' }).click();
  await expect(shelfButtons(page)).toHaveCount(2);
  expect(errors).toEqual([]);
});
