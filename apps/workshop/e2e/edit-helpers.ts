import { expect, type Page } from '@playwright/test';
import { validatePlanet } from '@planedaro/kit/core';
import { placementProblems } from '@planedaro/kit/edit';
import { openWorkshop, workshop } from './helpers';

// Shared by the K12b specs (edit, edit-show, edit-phone).

export type Node = {
  id: string;
  family: string;
  at?: [number, number];
  rot: number;
  scale: number;
  link?: [string, string];
  motion: string[];
  kept?: boolean;
  slots: Record<string, string[]>;
};
export type Recipe = { seed: number; nodes: Node[]; show: { t: number; node: string; do: string }[] };

/** The recipe the workshop holds (a copy). */
export const recipe = (page: Page): Promise<Recipe> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.workshop.recipe)) as Recipe);

/** Opens the workshop on the Edit tab with the planet standing still (spin off), built. */
export async function openEditTab(page: Page): Promise<string[]> {
  const errors = await openWorkshop(page);
  // A spinning planet moves its objects under the pointer; the tests hold it still.
  const spin = workshop(page).getByRole('button', { name: 'Spin' });
  if ((await spin.getAttribute('aria-pressed')) === 'true') await spin.click();
  await workshop(page).getByRole('tab', { name: 'Edit' }).click();
  await expect(workshop(page).getByRole('tabpanel', { name: 'Edit' })).toBeVisible();
  await builtFor(page);
  return errors;
}

/** Waits until the planet on show was built from the objects the workshop holds now. */
export async function builtFor(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const w = window.workshop;
      const p = w.shadowRoot!.querySelector('planedaro-planet') as unknown as {
        built: unknown;
        recipe: { nodes: { id: string; at?: number[]; rot: number; scale: number }[] } | null;
      } | null;
      if (!p?.built || !p.recipe) return false;
      const key = (ns: { id: string; at?: number[]; rot: number; scale: number }[]) =>
        ns.map((n) => `${n.id}:${n.at?.join(',') ?? '-'}:${n.rot}:${n.scale}`).join('|');
      return key(p.recipe.nodes) === key(w.recipe.nodes);
    },
    undefined,
    { timeout: 150_000 },
  );
}

/** The selected object's id ('' for none), as the Edit panel shows it. */
export const selected = (page: Page): Promise<string> =>
  page.evaluate(
    () => window.workshop.shadowRoot!.querySelector<HTMLElement>('.edit')?.dataset.selected ?? '',
  );

/**
 * Screen points (client pixels) of the objects one can tap: a grid over the planet is picked with
 * the element's public `rayAt()` and `built.pick()`, and each object gets the middle of its hits
 * (checked to pick that object again). Objects with fewer than `minHits` hits are left out.
 */
export function objectPoints(
  page: Page,
  gridStep = 10,
  minHits = 4,
): Promise<Record<string, { x: number; y: number; base: { x: number; y: number } }>> {
  return page.evaluate(
    ([step, min]) => {
      const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as HTMLElement & {
        built: { pick(r: unknown): { id: string } | null } | null;
        rayAt(x: number, y: number): unknown;
      };
      const b = p.built!;
      const r = p.getBoundingClientRect();
      const sum: Record<string, { x: number; y: number; n: number; hits: [number, number][] }> = {};
      for (let y = r.top + step; y < r.bottom - step; y += step)
        for (let x = r.left + step; x < r.right - step; x += step) {
          const hit = b.pick(p.rayAt(x, y));
          if (!hit) continue;
          const s = (sum[hit.id] ??= { x: 0, y: 0, n: 0, hits: [] });
          s.x += x;
          s.y += y;
          s.n++;
          s.hits.push([x, y]);
        }
      const out: Record<string, { x: number; y: number; base: { x: number; y: number } }> = {};
      for (const [id, s] of Object.entries(sum)) {
        if (s.n < min) continue;
        const x = s.x / s.n;
        const y = s.y / s.n;
        if (b.pick(p.rayAt(x, y))?.id !== id) continue;
        // its foot: the lowest hit near the middle column (where it meets the ground)
        const foot = s.hits.filter(([hx]) => Math.abs(hx - x) <= step).sort((a, c) => c[1] - a[1])[0] ?? [
          x,
          y,
        ];
        out[id] = { x, y, base: { x: foot[0], y: foot[1] } };
      }
      return out;
    },
    [gridStep, minHits] as const,
  );
}

/**
 * The screen point (client pixels) over a ground position, from the element's public `groundAt()`.
 * It does not depend on what is seen: how far the planet turned before it was stopped decides
 * which objects stand in front of others, so an object's foot can be hidden.
 */
export function groundPoint(page: Page, at: [number, number], step = 4): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([target, grid]) => {
      const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as HTMLElement & {
        groundAt(x: number, y: number): [number, number] | null;
      };
      // Positions are [longitude 0..1, latitude 0..1]; compared as points on a unit sphere.
      const point = ([u, v]: [number, number]) => {
        const lon = u * Math.PI * 2;
        const lat = (v - 0.5) * Math.PI;
        return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)] as const;
      };
      const t = point(target);
      const r = p.getBoundingClientRect();
      let best = { x: 0, y: 0 };
      let nearest = Infinity;
      for (let y = r.top + grid; y < r.bottom; y += grid)
        for (let x = r.left + grid; x < r.right; x += grid) {
          const g = p.groundAt(x, y);
          if (!g) continue;
          const q = point(g);
          const d = Math.hypot(q[0] - t[0], q[1] - t[1], q[2] - t[2]);
          if (d < nearest) {
            nearest = d;
            best = { x, y };
          }
        }
      return best;
    },
    [at, step] as const,
  );
}

/** Every rule of the kit holds for the recipe on show. */
export async function sound(page: Page): Promise<Recipe> {
  const r = await recipe(page);
  expect(validatePlanet(r as never).warnings).toEqual([]);
  expect(placementProblems(r.nodes as never)).toEqual([]);
  return r;
}

/** Taps objects until one gets selected (standing on the ground, not a connector); returns it. */
export async function selectSomething(
  page: Page,
  accept: (n: Node) => boolean = () => true,
): Promise<{ id: string; p: { x: number; y: number }; node: Node }> {
  const pts = await objectPoints(page);
  const r = await recipe(page);
  for (const n of r.nodes) {
    const p = pts[n.id];
    if (!p || !n.at || n.link || !accept(n)) continue;
    await page.mouse.click(p.x, p.y);
    await expect.poll(() => selected(page), { timeout: 5_000 }).not.toBe('');
    if ((await selected(page)) === n.id) return { id: n.id, p, node: n };
  }
  throw new Error('nothing could be selected');
}

/** The status line under the planet. */
export const status = (page: Page) => workshop(page).locator('.status');
