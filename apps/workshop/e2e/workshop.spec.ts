import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** Opens the workshop on the WebGL 2 path and collects page errors. */
async function open(page: Page, query = '', hash = ''): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?webgl${query}${hash}`);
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
const recipe = (page: Page) =>
  page.evaluate(
    () =>
      window.workshop.recipe as unknown as {
        seed: number;
        name: string;
        born: string | null;
        mix: Record<string, string>;
      },
  );

test('opens with the sample planet, in the page language, without errors', async ({ page }) => {
  const errors = await open(page, '&lang=tr');
  expect((await recipe(page)).name).toBe('Buhar Dairesi');
  await expect(shadow(page).getByRole('heading', { name: 'Gezegen atölyesi' })).toBeVisible();
  await expect(shadow(page).locator('.status')).toContainText('hazır');
  expect(errors).toEqual([]);
});

test('every control has a name a screen reader can say', async ({ page }) => {
  await open(page, '&lang=en');
  const unnamed = await page.evaluate(() => {
    const root = window.workshop.shadowRoot!;
    const bad: string[] = [];
    const describe = (e: Element) =>
      `<${e.tagName.toLowerCase()} class="${e.className}" ${e.getAttribute('type') ?? ''}>`;
    for (const b of root.querySelectorAll('button'))
      if (!(b.textContent?.trim() || b.getAttribute('aria-label'))) bad.push(describe(b));
    for (const i of root.querySelectorAll('input, select')) {
      const id = i.id;
      const labelled =
        i.getAttribute('aria-label') ||
        (id && root.querySelector(`label[for="${id}"]`)) ||
        i.closest('label');
      if (!labelled) bad.push(describe(i));
    }
    return bad;
  });
  expect(unnamed).toEqual([]);
});

test('mix gives a new planet and writes it into the address', async ({ page }) => {
  await open(page, '&lang=en');
  const before = await recipe(page);
  await shadow(page).getByRole('button', { name: 'Mix', exact: true }).click();
  await built(page);
  const after = await recipe(page);
  expect(after.seed).not.toBe(before.seed);
  await expect.poll(() => page.evaluate(() => location.hash.startsWith('#p2.'))).toBe(true);
});

test('locked cards stay when mixing again', async ({ page }) => {
  await open(page, '&lang=en');
  await shadow(page).getByRole('button', { name: 'Lock the topic card' }).click();
  await shadow(page).getByRole('button', { name: 'Lock the style card' }).click();
  const first = await recipe(page);
  for (let i = 0; i < 3; i++) {
    await shadow(page).getByRole('button', { name: 'Mix', exact: true }).click();
    const r = await recipe(page);
    expect(r.mix.topic).toBe(first.mix.topic);
    expect(r.mix.style).toBe(first.mix.style);
  }
  await built(page);
});

test('choosing a card value rebuilds the planet with it', async ({ page }) => {
  await open(page, '&lang=en');
  await shadow(page)
    .getByRole('combobox', { name: 'Time and weather', exact: true })
    .selectOption('night-lamp');
  await built(page);
  expect((await recipe(page)).mix.mood).toBe('night-lamp');
});

test('a share link opens the same planet', async ({ page, context }) => {
  await open(page, '&lang=en');
  await shadow(page).getByRole('button', { name: 'Mix', exact: true }).click();
  await built(page);
  await shadow(page).getByRole('tab', { name: 'Share and download' }).click();
  await shadow(page).getByRole('button', { name: 'Copy link' }).click();
  await expect(shadow(page).locator('.status')).toHaveText('Link copied.');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const r = await recipe(page);
  expect(r.born).not.toBeNull(); // sharing gives the planet its birth time
  const other = await context.newPage();
  await other.goto(link.replace(/\?[^#]*/, '?webgl&lang=en'));
  await built(other);
  expect(await recipe(other)).toEqual(r);
});

test('a broken code in the address shows a message and the sample planet', async ({ page }) => {
  const errors = await open(page, '&lang=en', '#p2.not-a-planet');
  await expect(shadow(page).locator('.status')).toContainText(/ready|No planet/);
  expect((await recipe(page)).name).toBe('Buhar Dairesi');
  expect(errors).toEqual([]);
});

test('downloads carry the planet: card PNG, JSON and GLB open it again', async ({ page }) => {
  await open(page, '&lang=en');
  await shadow(page).getByRole('tab', { name: 'Share and download' }).click();
  const r = await recipe(page);
  expect(r.born).toBeNull();
  const files: Record<string, Buffer> = {};
  for (const label of ['Birth card (PNG)', 'Recipe (JSON)', '3D model (GLB)', 'Birth card (SVG)']) {
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      shadow(page).getByRole('button', { name: label }).click(),
    ]);
    files[dl.suggestedFilename()] = readFileSync(await dl.path());
  }
  expect(Object.keys(files).sort()).toEqual(
    [
      'buhar-dairesi-card.png',
      'buhar-dairesi-card.svg',
      'buhar-dairesi.glb',
      'buhar-dairesi.planet.json',
    ].sort(),
  );
  // Every file but the SVG holds the planet: opening it in the workshop gives the same recipe.
  const bornRecipe = await recipe(page);
  expect(bornRecipe.born).not.toBeNull();
  await shadow(page).getByRole('tab', { name: 'Share and download' }).click();
  const types: Record<string, string> = {
    png: 'image/png',
    glb: 'model/gltf-binary',
    json: 'application/json',
  };
  for (const name of ['buhar-dairesi-card.png', 'buhar-dairesi.glb', 'buhar-dairesi.planet.json']) {
    await page.evaluate(() => (window.workshop.shadowRoot!.querySelector('.status')!.textContent = ''));
    await shadow(page)
      .locator('input[type=file]')
      .setInputFiles({ name, mimeType: types[name.split('.').pop()!]!, buffer: files[name]! });
    await expect(shadow(page).locator('.status')).toHaveText('Buhar Dairesi is open.');
    expect(await recipe(page)).toEqual(bornRecipe);
  }
  const json = JSON.parse(files['buhar-dairesi.planet.json']!.toString('utf8')) as {
    name: string;
    born: string | null;
  };
  expect(json.name).toBe(r.name);
  expect(json.born).not.toBeNull();
  expect(files['buhar-dairesi-card.svg']!.toString('utf8')).toContain('Buhar Dairesi');
});

test('the shelf keeps planets across visits and shows them as a galaxy', async ({ page }) => {
  await open(page, '&lang=en');
  await page.evaluate(() => localStorage.removeItem('planedaro-shelf'));
  await shadow(page).getByRole('tab', { name: 'Shelf and galaxy' }).click();
  await shadow(page).getByRole('button', { name: 'Put on shelf' }).click();
  await expect(shadow(page).locator('.status')).toContainText('on the shelf');
  await shadow(page).getByRole('button', { name: 'Mix', exact: true }).click();
  await built(page);
  await shadow(page).getByRole('button', { name: 'Put on shelf' }).click();
  // Saving is async (the planet code is made first): wait until both are on the shelf, then reload.
  await expect(shadow(page).getByRole('button', { name: /^Remove .* from the shelf$/ })).toHaveCount(2);
  await page.reload();
  await built(page);
  await shadow(page).getByRole('tab', { name: 'Shelf and galaxy' }).click();
  await expect(shadow(page).getByRole('button', { name: /^Remove .* from the shelf$/ })).toHaveCount(2);
  // The listener is set (awaited) BEFORE the click: an un-awaited page.evaluate does not promise
  // that, and on a slow machine the event came first and was missed (K12b flake, 2026-12-21).
  await page.evaluate(() => {
    (window as unknown as { galaxyReady: Promise<{ planets: number }> }).galaxyReady = new Promise<{
      planets: number;
    }>((done) =>
      window.workshop.shadowRoot!.addEventListener('ready', (e) => {
        const d = (e as CustomEvent<{ planets?: number }>).detail;
        if (typeof d.planets === 'number') done({ planets: d.planets });
      }),
    );
  });
  await shadow(page).getByRole('button', { name: 'See as a galaxy' }).click();
  expect(
    (
      await page.evaluate(
        () => (window as unknown as { galaxyReady: Promise<{ planets: number }> }).galaxyReady,
      )
    ).planets,
  ).toBe(2);
  await shadow(page).getByRole('button', { name: 'Close' }).click();
  await expect(shadow(page).locator('planedaro-galaxy')).toHaveCount(0);
});

test('perf mode measures a galaxy of 100 planets with live numbers', async ({ page }) => {
  await open(page, '&lang=en&perf');
  // The listener is set (awaited) BEFORE the click: an un-awaited page.evaluate does not promise
  // that, and on a slow machine the event came first and was missed (K12b flake, 2026-12-21).
  await page.evaluate(() => {
    (window as unknown as { galaxyReady: Promise<{ planets: number }> }).galaxyReady = new Promise<{
      planets: number;
    }>((done) =>
      window.workshop.shadowRoot!.addEventListener('ready', (e) => {
        const d = (e as CustomEvent<{ planets?: number }>).detail;
        if (typeof d.planets === 'number') done({ planets: d.planets });
      }),
    );
  });
  // No shelf needed in perf mode: the galaxy is made of 100 fixed-seed planets.
  await shadow(page).getByRole('tab', { name: 'Shelf and galaxy' }).click();
  await shadow(page).getByRole('button', { name: 'See as a galaxy' }).click();
  expect(
    (
      await page.evaluate(
        () => (window as unknown as { galaxyReady: Promise<{ planets: number }> }).galaxyReady,
      )
    ).planets,
  ).toBe(100);
  const line = shadow(page).locator('[data-perf]');
  await expect(line).toContainText('fps', { timeout: 60_000 });
  await expect(line).toContainText('draw calls');
  await expect(line).toContainText('webgl2');
});

test('on a phone the workshop fits the screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, '&lang=tr');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  // touch targets: every button is at least 36 px high
  const small = await page.evaluate(() =>
    [...window.workshop.shadowRoot!.querySelectorAll('button')]
      .filter((b) => b.offsetParent !== null && b.getBoundingClientRect().height < 36)
      .map((b) => b.textContent),
  );
  expect(small).toEqual([]);
});

test('switching the language redraws the words, not the planet', async ({ page }) => {
  await open(page, '&lang=en');
  const r = await recipe(page);
  await page.evaluate(() => window.workshop.setAttribute('lang', 'tr'));
  await expect(shadow(page).getByRole('heading', { name: 'Gezegen atölyesi' })).toBeVisible();
  await expect(shadow(page).getByRole('button', { name: 'Karıştır' })).toBeVisible();
  expect((await recipe(page)).seed).toBe(r.seed);
});

test('the single-file build works on a plain page with no bundler', async ({ page }) => {
  // dist-embed/planedaro-workshop.js is what a static site copies; serve it from a made-up local
  // site and load it with nothing but a script tag.
  const file = readFileSync(new URL('../dist-embed/planedaro-workshop.js', import.meta.url));
  await page.route('http://plain-site.localhost/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/planedaro/planedaro-workshop.js')
      return route.fulfill({ body: file, contentType: 'text/javascript' });
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html lang="tr"><body>
        <script type="module" src="/planedaro/planedaro-workshop.js"></script>
        <planedaro-workshop webgl no-hash></planedaro-workshop></body></html>`,
    });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://plain-site.localhost/atolye/');
  await expect(page.locator('planedaro-workshop').locator('.status')).toContainText('Buhar Dairesi hazır', {
    timeout: 150_000,
  });
  await expect(
    page.locator('planedaro-workshop').getByRole('heading', { name: 'Gezegen atölyesi' }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
