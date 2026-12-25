import { expect, test, type Page } from '@playwright/test';
import { workshop } from './helpers';
import { builtFor, openEditTab } from './edit-helpers';

// An edit builds the planet again. What did not change must be reused: the shader programs, and
// the studio light, which the renderer filters into an 8 x 8 cube face by cube face.

type Work = { links: number; light: number; drawn: number };

test('a small edit compiles no shader and does not filter the studio light again', async ({ page }) => {
  await page.addInitScript(() => {
    const work = { links: 0, light: 0, drawn: 0 };
    Object.assign(window, { gpuWork: work });
    /** Calls `count` before every call of the browser's own method. */
    const watch = (proto: object, name: string, count: (self: unknown) => void) => {
      const own = Reflect.get(proto, name) as (...args: unknown[]) => unknown;
      Reflect.set(proto, name, function (this: unknown, ...args: unknown[]) {
        count(this);
        return own.apply(this, args);
      });
    };
    watch(WebGL2RenderingContext.prototype, 'linkProgram', () => work.links++);
    watch(WebGL2RenderingContext.prototype, 'drawElements', (self) => {
      const gl = self as WebGL2RenderingContext;
      if ((gl.getParameter(gl.VIEWPORT) as Int32Array)[2] === 8) work.light++;
    });
    // Each finished frame is copied into the element's own canvas.
    watch(CanvasRenderingContext2D.prototype, 'drawImage', () => work.drawn++);
  });
  const work = (p: Page) => p.evaluate(() => ({ ...(window as unknown as { gpuWork: Work }).gpuWork }));

  /** Sets the glow and waits until the planet with it was built and drawn. */
  const glow = async (value: string) => {
    await workshop(page).getByLabel('Glow strength').fill(value);
    await page.waitForFunction(
      (v) => {
        const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
          built: unknown;
          recipe: { atmosphere: { glow: number } } | null;
        } | null;
        return !!p?.built && p.recipe?.atmosphere.glow === v;
      },
      Number(value),
      { timeout: 150_000 },
    );
    const { drawn } = await work(page);
    await page.evaluate(() => {
      const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
        redraw(): void;
      };
      p.redraw();
    });
    await expect.poll(async () => (await work(page)).drawn, { timeout: 30_000 }).toBeGreaterThan(drawn);
  };

  const errors = await openEditTab(page);
  await builtFor(page);
  await glow('0.8');
  const first = await work(page);
  expect(first.links).toBeGreaterThan(0);
  expect(first.light).toBeGreaterThan(0);
  await glow('0.4');
  await glow('0.6');
  const last = await work(page);
  expect({ links: last.links, light: last.light }).toEqual({ links: first.links, light: first.light });
  expect(errors).toEqual([]);
});
