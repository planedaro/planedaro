import { expect, test } from '@playwright/test';
import { EVENT_SECONDS } from '@planedaro/kit/planet';
import { workshop } from './helpers';
import { builtFor, openEditTab } from './edit-helpers';

/** The event in the recipe the workshop holds (null: none). */
const eventOf = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window.workshop.recipe as { event?: string }).event ?? null);

// K15: the event the whole planet plays first when poked, chosen in the Edit tab.

/** The planet on show, built from a recipe with this event (or none). */
async function builtWithEvent(page: import('@playwright/test').Page, event: string | null): Promise<void> {
  await page.waitForFunction(
    (want) => {
      const w = window.workshop;
      const p = w.shadowRoot!.querySelector('planedaro-planet') as
        (HTMLElement & { built: { eventLength: number } | null; recipe: { event?: string } | null }) | null;
      return !!p?.built && (p.recipe?.event ?? null) === want && (w.recipe.event ?? null) === want;
    },
    event,
    { timeout: 150_000 },
  );
}

test('an event chosen in the Edit tab is saved, plays first when poked, and undo takes it away', async ({
  page,
}) => {
  const errors = await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  const event = panel.getByRole('combobox', { name: 'Event' });
  await expect(event).toHaveValue('');
  const showBefore = await page.evaluate(() => {
    const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
      built: { showLength: number };
    };
    return p.built.showLength;
  });

  // The listener is set (awaited) before the choice: choosing an event pokes the rebuilt planet.
  await page.evaluate(() => {
    (window as unknown as { poked: Promise<number> }).poked = new Promise<number>((done) => {
      window.workshop.addEventListener(
        'poke',
        (e) => done((e as CustomEvent<{ length: number }>).detail.length),
        { once: true },
      );
    });
  });
  await event.selectOption('shatter');
  await expect.poll(() => eventOf(page)).toBe('shatter');
  await builtWithEvent(page, 'shatter');
  const length = await page.evaluate(() => (window as unknown as { poked: Promise<number> }).poked);
  expect(length).toBeCloseTo(showBefore + EVENT_SECONDS.shatter!, 3);

  // Halfway through the event the objects are away from their places; after it, back exactly.
  const moved = await page.evaluate((half) => {
    const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
      built: {
        object: import('three').Object3D;
        seek(t: { show?: number }): void;
      };
    };
    const verts = () => {
      const out: number[] = [];
      p.built.object.getObjectByName('site')!.traverse((o) => {
        const m = o as import('three').Mesh;
        if (m.isMesh) out.push(...(m.geometry.getAttribute('position').array as Float32Array));
      });
      return out;
    };
    p.built.seek({ show: -1 });
    const rest = verts();
    p.built.seek({ show: half });
    const mid = verts();
    p.built.seek({ show: -1 });
    const after = verts();
    return {
      mid: mid.some((x, i) => Math.abs(x - rest[i]!) > 1e-3),
      back: after.every((x, i) => x === rest[i]),
    };
  }, EVENT_SECONDS.shatter! / 2);
  expect(moved).toEqual({ mid: true, back: true });

  // The show slider covers the event too.
  const slider = panel.getByRole('slider', { name: 'Show time' });
  expect(Number(await slider.getAttribute('max'))).toBeGreaterThan(12);

  // One undo step takes the event away.
  await page.keyboard.press('Control+z');
  await expect.poll(() => eventOf(page)).toBe(null);
  await expect(event).toHaveValue('');
  await builtWithEvent(page, null);
  await builtFor(page);
  expect(errors).toEqual([]);
});

test('mixing again keeps the event; a new sample starts without one', async ({ page }) => {
  await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  await panel.getByRole('combobox', { name: 'Event' }).selectOption('sprout');
  await builtWithEvent(page, 'sprout');
  await workshop(page).getByRole('button', { name: 'Mix', exact: true }).click();
  await expect.poll(() => eventOf(page)).toBe('sprout');
  await builtWithEvent(page, 'sprout');
  await workshop(page).getByRole('button', { name: 'Sample planet' }).click();
  await expect.poll(() => eventOf(page)).toBe(null);
  await builtWithEvent(page, null);
});

test('with reduced motion the event is a short, calm breath', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openEditTab(page);
  const panel = workshop(page).getByRole('tabpanel', { name: 'Edit' });
  await panel.getByRole('combobox', { name: 'Event' }).selectOption('atomize');
  await builtWithEvent(page, 'atomize');
  const length = await page.evaluate(() => {
    const p = window.workshop.shadowRoot!.querySelector('planedaro-planet') as unknown as {
      built: { eventLength: number; object: import('three').Object3D };
    };
    return { event: p.built.eventLength, dust: !!p.built.object.getObjectByName('event-dust') };
  });
  expect(length).toEqual({ event: 1.2, dust: false });
});
