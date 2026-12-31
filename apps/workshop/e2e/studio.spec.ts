import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { openWorkshop, workshop } from './helpers';

// 0.4: the photo and video window.

const openStudio = async (page: Page) => {
  await workshop(page).getByRole('toolbar').getByRole('button', { name: 'Photo and video' }).click();
  const d = workshop(page).getByRole('dialog', { name: 'Photo and video' });
  await expect(d).toBeVisible();
  return d;
};
const save = async (page: Page, name: string) => {
  const wait = page.waitForEvent('download');
  await workshop(page).getByRole('button', { name }).click();
  const file = await wait;
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) };
};

/** Colour of the preview's middle and of its top left corner, and a sum of all its pixels. */
const look = (page: Page) =>
  page.evaluate(async () => {
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    const c = window.workshop.shadowRoot!.querySelector<HTMLCanvasElement>('canvas.shot')!;
    const ctx = c.getContext('2d')!;
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum = (sum * 31 + px[i]! + px[i + 1]! * 3 + px[i + 2]! * 7) >>> 0;
    const mid = (c.width * (c.height >> 1) + (c.width >> 1)) * 4;
    return { corner: Array.from(px.slice(0, 4)), middle: Array.from(px.slice(mid, mid + 4)), sum };
  });

test('a photo has the size and backdrop chosen, and opens the planet again', async ({ page }) => {
  const errors = await openWorkshop(page);
  const d = await openStudio(page);
  await d.getByRole('radio', { name: /^This screen/ }).focus();
  await page.keyboard.press('Home');
  await d.getByRole('radio', { name: /^Story/ }).check({ force: true });
  await d.getByRole('radio', { name: 'Transparent' }).check({ force: true });
  await expect.poll(async () => (await look(page)).corner[3]).toBe(0);
  expect((await look(page)).middle[3]).toBe(255);
  const photo = await save(page, 'Download the photo');
  expect(photo.name).toMatch(/-story\.png$/);
  expect([photo.bytes.readUInt32BE(16), photo.bytes.readUInt32BE(20)]).toEqual([1080, 1920]);
  await expect(d.getByRole('status')).toContainText('downloaded');

  // The planet comes back out of the picture, and the workshop goes on as before.
  await page.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
  await expect(
    workshop(page).getByRole('toolbar').getByRole('button', { name: 'Photo and video' }),
  ).toBeFocused();
  const seed = await page.evaluate(() => window.workshop.recipe.seed);
  const text = photo.bytes.toString('latin1');
  const code = /p2\.[A-Za-z0-9_-]+/.exec(text)?.[0];
  expect(code).toBeTruthy();
  await page.evaluate((c) => (location.hash = c), code!);
  await expect.poll(() => page.evaluate(() => window.workshop.recipe.seed)).toBe(seed);
  expect(errors).toEqual([]);
});

test('everything works from the keyboard: turn, tilt, height, closeness change the picture', async ({
  page,
}) => {
  await openWorkshop(page);
  const d = await openStudio(page);
  await d.getByRole('radio', { name: 'Plain colour' }).check({ force: true });
  let before = (await look(page)).sum;
  for (const name of ['Closeness', 'Turn', 'Tilt', 'Height']) {
    const slider = d.getByRole('slider', { name });
    await slider.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await look(page)).sum, name).not.toBe(before);
    before = (await look(page)).sum;
  }
  await d.getByRole('button', { name: 'Start over' }).click();
  await expect(d.getByRole('slider', { name: 'Tilt' })).toHaveValue('0');
});

test('a video plays in the browser, has its length and loops, and can be stopped', async ({ page }) => {
  const errors = await openWorkshop(page);
  // The same film with fewer and smaller pictures: without a GPU, full HD takes a minute or two.
  await page.evaluate(() => {
    type Studio = { film(o: object): Promise<unknown> };
    const planet = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
      studio(): Promise<Studio>;
    };
    const open = planet.studio.bind(planet);
    planet.studio = async () => {
      const studio = await open();
      const film = studio.film.bind(studio);
      studio.film = (o) => film({ ...o, width: 270, height: 270, fps: 15 });
      return studio;
    };
  });
  const d = await openStudio(page);
  await d.getByRole('radio', { name: 'Video' }).check({ force: true });
  await d.getByRole('radio', { name: /^Square/ }).check({ force: true });
  await d.getByLabel('Length').selectOption('4');

  // Stopped half way: no file, and the planet is still there.
  await d.getByRole('button', { name: 'Download the video' }).click();
  await d.getByRole('button', { name: 'Cancel' }).click();
  await expect(d.getByRole('status')).toContainText('no file was saved');
  await expect(d.getByRole('button', { name: 'Download the video' })).toBeFocused();

  const video = await save(page, 'Download the video');
  expect(video.name).toMatch(/-square\.(mp4|webm)$/);
  const played = await page.evaluate(
    async ([data, type]) => {
      const v = document.createElement('video');
      v.muted = true;
      v.src = `data:${type};base64,${data}`;
      await new Promise((ok, no) => {
        v.onloadeddata = ok;
        v.onerror = () => no(new Error(v.error?.message));
      });
      const at = async (t: number) => {
        v.currentTime = t;
        await new Promise((ok) => (v.onseeked = ok));
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(v, 0, 0, 64, 64);
        return ctx.getImageData(0, 0, 64, 64).data;
      };
      const [first, second, half, last] = [await at(0.01), await at(0.1), await at(2), await at(3.95)];
      const gap = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
        a.reduce((n, x, i) => n + Math.abs(x - b[i]!), 0) / a.length;
      return {
        size: [v.videoWidth, v.videoHeight],
        seconds: v.duration,
        moved: gap(first, half),
        step: gap(first, second),
        seam: gap(first, last),
      };
    },
    [video.bytes.toString('base64'), video.name.endsWith('mp4') ? 'video/mp4' : 'video/webm'] as const,
  );
  expect(played.size).toEqual([270, 270]);
  expect(played.seconds).toBeCloseTo(4, 1);
  // Half a turn shows the other side; from the last picture to the first is a step like any other.
  expect(played.moved).toBeGreaterThan(4);
  expect(played.step).toBeGreaterThan(0.5);
  expect(played.seam).toBeLessThan(played.step * 1.35);
  expect(errors).toEqual([]);
});

test('closing the window during a video stops it; with reduced motion nothing plays by itself', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await openWorkshop(page);
  const d = await openStudio(page);
  await d.getByRole('radio', { name: 'Video' }).check({ force: true });
  await expect(d.getByRole('button', { name: 'Play' })).toHaveAttribute('aria-pressed', 'false');
  const still = (await look(page)).sum;
  await page.waitForTimeout(500);
  expect((await look(page)).sum).toBe(still);
  await d.getByRole('button', { name: 'Download the video' }).click();
  await expect(d.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await d.getByRole('button', { name: 'Close' }).click();
  await expect(d).toHaveCount(0);
  // The planet is the element's again: it draws and answers.
  expect(
    await page.evaluate(() => {
      const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
        poke(): number;
      };
      return p.poke();
    }),
  ).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
