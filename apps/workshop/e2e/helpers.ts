import type { Page } from '@playwright/test';

// Shared by the K12a specs (tabs, history, sheet, theme). The older specs keep their own copies.

/** Opens the workshop on the WebGL 2 path, waits for the first planet and collects page errors. */
export async function openWorkshop(page: Page, query = '&lang=en'): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?webgl${query}`);
  await builtNow(page);
  return errors;
}

/** Waits until the planet on show is built from the recipe the workshop holds. */
export async function builtNow(page: Page): Promise<void> {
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

export const workshop = (page: Page) => page.locator('planedaro-workshop');

/** The parts of the recipe the tests compare. */
export const recipeOf = (page: Page) =>
  page.evaluate(() => {
    const r = window.workshop.recipe as unknown as {
      seed: number;
      name: string;
      mix: Record<string, unknown>;
      rings: unknown[];
      nodes: unknown[];
    };
    return { seed: r.seed, name: r.name, mix: r.mix, rings: r.rings.length, nodes: r.nodes.length };
  });
