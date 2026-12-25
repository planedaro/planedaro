import { expect, test } from '@playwright/test';
import { openWorkshop } from './helpers';

// In a window about 1000 px wide the side panel is narrow: every tab must still show its whole
// name (a long one wraps onto a second line) instead of the last tab being cut off.
for (const width of [900, 1000, 1100, 1280])
  for (const lang of ['tr', 'en'])
    test(`all four tabs fit at ${width} px (${lang})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await openWorkshop(page, `&lang=${lang}`);
      const fit = await page.evaluate(() => {
        const list = window.workshop.shadowRoot!.querySelector('.tabs') as HTMLElement;
        const box = list.getBoundingClientRect();
        const tabs = [...list.querySelectorAll<HTMLElement>('[role=tab]')].map((t) => {
          const r = t.getBoundingClientRect();
          return { name: t.textContent, inside: r.left >= box.left - 0.5 && r.right <= box.right + 0.5 };
        });
        return { overflow: list.scrollWidth - list.clientWidth, tabs };
      });
      expect(fit.tabs).toHaveLength(4);
      expect(fit.overflow).toBeLessThanOrEqual(0);
      for (const t of fit.tabs) expect(t.inside, `${t.name}`).toBe(true);
    });
