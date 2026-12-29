import { expect, test } from '@playwright/test';

// K6a: screenshot tests of the golden planets (fixtures/golden-planets.json). They run only in
// the "visual" project (PLANEDARO_VISUAL=1), which CI runs on Linux: a picture depends on the
// operating system and the browser build, so the reference images are made there too (they
// carry "-linux" in their name). Textures are byte-exact everywhere (paint-fingerprint.spec.ts);
// these pictures add what a hash cannot see: light, shadow, placement, the finished look.
//
// The same run checks the real draw calls of every golden planet, shadows included (plan,
// section 10: at most 120 for one planet up close).

const COUNT = 20;
// A picture may differ in at most 0.2% of its pixels (anti-aliased edges of the software
// rasteriser); anything a person would notice is far above that. Fixed here, never raised to pass.
const MAX_DIFF = 0.002;
// How far one pixel's colour may move before it counts as different (Playwright's YIQ distance,
// 0..1). Playwright's default, 0.2, let a whole planet turn about a third brighter pass unseen
// (PR #17: brighter dusk and night, 0 pixels over 0.2). At 0.05 that change fails clearly (every
// changed picture at least 2.7% of its pixels, limit 0.2%), while renders on one machine are
// byte-identical, so nothing but a real change can cross it. Fixed here, never raised to pass.
const PIXEL_THRESHOLD = 0.05;

test.describe.configure({ mode: 'serial' });

test('golden planets look as recorded and stay within 120 draw calls', async ({ page }) => {
  test.setTimeout(COUNT * 60_000);
  await page.setViewportSize({ width: 640, height: 700 });
  await page.goto('golden.html?webgl');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  expect(await page.evaluate(() => window.goldenCount)).toBe(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const r = await page.evaluate((n) => window.showGolden(n), i);
    expect(r.calls, `${r.name} draw calls`).toBeLessThanOrEqual(120);
    expect(r.triangles, `${r.name} triangles`).toBeLessThanOrEqual(150_000);
    // The picture comes from the canvas itself (see golden.ts), not from a screenshot of the
    // page: a screenshot waits for the browser to show a frame, and headless Chromium on CI did
    // not within 5 s. The pixels compared and the threshold are the same.
    const png = Buffer.from(r.image.replace(/^data:image\/png;base64,/, ''), 'base64');
    expect(png, r.name).toMatchSnapshot(`golden-${String(i + 1).padStart(2, '0')}.png`, {
      maxDiffPixelRatio: MAX_DIFF,
      threshold: PIXEL_THRESHOLD,
    });
  }
});

// K6b: one frozen planet per style (fixtures/style-planets.json), same threshold and draw-call
// limit. A change to a style's shapes or materials shows up here as a picture to look at.
const STYLE_COUNT = 8;

test('style planets look as recorded and stay within 120 draw calls', async ({ page }) => {
  test.setTimeout(STYLE_COUNT * 60_000);
  await page.setViewportSize({ width: 640, height: 700 });
  await page.goto('golden.html?webgl&set=styles');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  expect(await page.evaluate(() => window.goldenCount)).toBe(STYLE_COUNT);
  for (let i = 0; i < STYLE_COUNT; i++) {
    const r = await page.evaluate((n) => window.showGolden(n), i);
    expect(r.calls, `${r.name} draw calls`).toBeLessThanOrEqual(120);
    expect(r.triangles, `${r.name} triangles`).toBeLessThanOrEqual(150_000);
    const png = Buffer.from(r.image.replace(/^data:image\/png;base64,/, ''), 'base64');
    expect(png, r.name).toMatchSnapshot(`style-${String(i + 1).padStart(2, '0')}.png`, {
      maxDiffPixelRatio: MAX_DIFF,
      threshold: PIXEL_THRESHOLD,
    });
  }
});

// K6d: one frozen planet per topic plus four more (fixtures/topic-planets.json), every style at
// least twice, same threshold and draw-call limit. Shows how each topic's town, filled tables and
// window boxes look.
const TOPIC_COUNT = 20;

test('topic planets look as recorded and stay within 120 draw calls', async ({ page }) => {
  test.setTimeout(TOPIC_COUNT * 60_000);
  await page.setViewportSize({ width: 640, height: 700 });
  await page.goto('golden.html?webgl&set=topics');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  expect(await page.evaluate(() => window.goldenCount)).toBe(TOPIC_COUNT);
  for (let i = 0; i < TOPIC_COUNT; i++) {
    const r = await page.evaluate((n) => window.showGolden(n), i);
    expect(r.calls, `${r.name} draw calls`).toBeLessThanOrEqual(120);
    expect(r.triangles, `${r.name} triangles`).toBeLessThanOrEqual(150_000);
    const png = Buffer.from(r.image.replace(/^data:image\/png;base64,/, ''), 'base64');
    expect(png, r.name).toMatchSnapshot(`topic-${String(i + 1).padStart(2, '0')}.png`, {
      maxDiffPixelRatio: MAX_DIFF,
      threshold: PIXEL_THRESHOLD,
    });
  }
});

// K7: living planets (living.html), the planet clock at 0: creatures at home, up close, plus a
// rainy and a festive planet from afar and one moment of an action's finale. Same threshold.
const LIVING: { name: string; o: Record<string, unknown> }[] = [
  { name: 'cat', o: { dweller: 'cat', closeUp: true } },
  { name: 'dog', o: { dweller: 'dog', closeUp: true } },
  { name: 'fox', o: { dweller: 'fox', closeUp: true } },
  { name: 'robot', o: { dweller: 'robot', closeUp: true } },
  { name: 'snail', o: { dweller: 'snail', closeUp: true } },
  { name: 'birds', o: { dweller: 'bird', closeUp: true } },
  { name: 'rainy', o: { dweller: 'cat', mood: 'rainy', topic: 'garden', t: 3 } },
  { name: 'festive', o: { dweller: 'dog', mood: 'festive', topic: 'music', t: 1.2 } },
];

test('living planets look as recorded and stay within 120 draw calls', async ({ page }) => {
  test.setTimeout(LIVING.length * 60_000);
  await page.setViewportSize({ width: 1000, height: 760 });
  await page.goto('living.html?webgl');
  await expect(page.locator('#status')).not.toHaveAttribute('data-state', 'loading', { timeout: 120_000 });
  for (const { name, o } of LIVING) {
    const r = await page.evaluate((x) => window.livingShow(x), o);
    expect(r.calls, `${name} draw calls`).toBeLessThanOrEqual(120);
    expect(r.triangles, `${name} triangles`).toBeLessThanOrEqual(150_000);
    const png = Buffer.from(r.image.replace(/^data:image\/png;base64,/, ''), 'base64');
    expect(png, name).toMatchSnapshot(`living-${name}.png`, {
      maxDiffPixelRatio: MAX_DIFF,
      threshold: PIXEL_THRESHOLD,
    });
  }
});

// K12c: four frozen planets with roads, trails and rivers (fixtures/path-planets.json): a bridge,
// a pond, road lamps at night, a flat-faceted hull. Same threshold and draw-call limit.
const PATH_COUNT = 4;

test('path planets look as recorded and stay within 120 draw calls', async ({ page }) => {
  test.setTimeout(PATH_COUNT * 60_000);
  await page.setViewportSize({ width: 640, height: 700 });
  await page.goto('golden.html?webgl&set=paths');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  expect(await page.evaluate(() => window.goldenCount)).toBe(PATH_COUNT);
  for (let i = 0; i < PATH_COUNT; i++) {
    const r = await page.evaluate((n) => window.showGolden(n), i);
    expect(r.calls, `${r.name} draw calls`).toBeLessThanOrEqual(120);
    expect(r.triangles, `${r.name} triangles`).toBeLessThanOrEqual(150_000);
    const png = Buffer.from(r.image.replace(/^data:image\/png;base64,/, ''), 'base64');
    expect(png, r.name).toMatchSnapshot(`path-${String(i + 1).padStart(2, '0')}.png`, {
      maxDiffPixelRatio: MAX_DIFF,
      threshold: PIXEL_THRESHOLD,
    });
  }
});

// K14a: nine frozen planets wearing accessories (fixtures/wear-planets.json), all twelve kinds,
// every style. The camera steps back for a tall hat as the stage does. Same threshold and limit.
const WEAR_COUNT = 9;

test('planets wearing accessories look as recorded and stay within 120 draw calls', async ({ page }) => {
  test.setTimeout(WEAR_COUNT * 60_000);
  await page.setViewportSize({ width: 640, height: 700 });
  await page.goto('golden.html?webgl&set=wear');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  expect(await page.evaluate(() => window.goldenCount)).toBe(WEAR_COUNT);
  for (let i = 0; i < WEAR_COUNT; i++) {
    const r = await page.evaluate((n) => window.showGolden(n), i);
    expect(r.calls, `${r.name} draw calls`).toBeLessThanOrEqual(120);
    expect(r.triangles, `${r.name} triangles`).toBeLessThanOrEqual(150_000);
    const png = Buffer.from(r.image.replace(/^data:image\/png;base64,/, ''), 'base64');
    expect(png, r.name).toMatchSnapshot(`wear-${String(i + 1).padStart(2, '0')}.png`, {
      maxDiffPixelRatio: MAX_DIFF,
      threshold: PIXEL_THRESHOLD,
    });
  }
});

// K14b: eight frozen planets with hand-picked ring styles, glow colours and polar lights
// (fixtures/glow-planets.json), all eight new styles, one at night. Time stands at t = 0, so the
// ticker, the notes and the polar lights hold still. Same threshold and limit.
const GLOW_COUNT = 8;

test('planets with ring styles and polar lights look as recorded and stay within 120 draw calls', async ({
  page,
}) => {
  test.setTimeout(GLOW_COUNT * 60_000);
  await page.setViewportSize({ width: 640, height: 700 });
  await page.goto('golden.html?webgl&set=glow');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  expect(await page.evaluate(() => window.goldenCount)).toBe(GLOW_COUNT);
  for (let i = 0; i < GLOW_COUNT; i++) {
    const r = await page.evaluate((n) => window.showGolden(n), i);
    expect(r.calls, `${r.name} draw calls`).toBeLessThanOrEqual(120);
    expect(r.triangles, `${r.name} triangles`).toBeLessThanOrEqual(150_000);
    const png = Buffer.from(r.image.replace(/^data:image\/png;base64,/, ''), 'base64');
    expect(png, r.name).toMatchSnapshot(`glow-${String(i + 1).padStart(2, '0')}.png`, {
      maxDiffPixelRatio: MAX_DIFF,
      threshold: PIXEL_THRESHOLD,
    });
  }
});

// K17: eight frozen planets of the cute and toy pack (fixtures/cute-planets.json): its three topics,
// four styles and four faces, also mixed with the kit's own. Same threshold and limit.
const CUTE_COUNT = 8;

test('planets of the cute and toy pack look as recorded and stay within 120 draw calls', async ({ page }) => {
  test.setTimeout(CUTE_COUNT * 60_000);
  await page.setViewportSize({ width: 640, height: 700 });
  await page.goto('golden.html?webgl&set=cute');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  expect(await page.evaluate(() => window.goldenCount)).toBe(CUTE_COUNT);
  for (let i = 0; i < CUTE_COUNT; i++) {
    const r = await page.evaluate((n) => window.showGolden(n), i);
    expect(r.calls, `${r.name} draw calls`).toBeLessThanOrEqual(120);
    expect(r.triangles, `${r.name} triangles`).toBeLessThanOrEqual(150_000);
    const png = Buffer.from(r.image.replace(/^data:image\/png;base64,/, ''), 'base64');
    expect(png, r.name).toMatchSnapshot(`cute-${String(i + 1).padStart(2, '0')}.png`, {
      maxDiffPixelRatio: MAX_DIFF,
      threshold: PIXEL_THRESHOLD,
    });
  }
});

// 0.4: eight frozen planets with real land and other forms (fixtures/land-planets.json): all six lands,
// all four forms, every style. Same threshold and limit.
const LAND_COUNT = 8;

test('planets with real land and other forms look as recorded and stay within 120 draw calls', async ({
  page,
}) => {
  test.setTimeout(LAND_COUNT * 60_000);
  await page.setViewportSize({ width: 640, height: 700 });
  await page.goto('golden.html?webgl&set=land');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  expect(await page.evaluate(() => window.goldenCount)).toBe(LAND_COUNT);
  for (let i = 0; i < LAND_COUNT; i++) {
    const r = await page.evaluate((n) => window.showGolden(n), i);
    expect(r.calls, `${r.name} draw calls`).toBeLessThanOrEqual(120);
    expect(r.triangles, `${r.name} triangles`).toBeLessThanOrEqual(150_000);
    const png = Buffer.from(r.image.replace(/^data:image\/png;base64,/, ''), 'base64');
    expect(png, r.name).toMatchSnapshot(`land-${String(i + 1).padStart(2, '0')}.png`, {
      maxDiffPixelRatio: MAX_DIFF,
      threshold: PIXEL_THRESHOLD,
    });
  }
});
