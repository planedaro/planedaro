import { expect, test } from '@playwright/test';

// K8: forty <planedaro-planet> elements share one GPU context and one frame loop; at most six
// move at once; a planet is built only when it comes near the screen; taps, keys and events work;
// a bad code reports "failed" instead of breaking the page; leaving the page frees the renderer.
test('planet element: 40 planets, one GPU context, events, clean up', async ({ page }, info) => {
  const q = (info.project.metadata as { query?: string }).query ?? '';
  test.skip(q === '' && !process.env.PLANEDARO_REAL_GPU, 'WebGPU project needs a real GPU');
  // Diagnostics only (CI #53, #54): page errors and the page's long tasks, printed if the last
  // check fails, so a failure on the CI machine says what the page was busy with.
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') pageErrors.push(m.text());
  });
  await page.addInitScript(() => {
    const d = window as unknown as { longTasks: number[][] };
    d.longTasks = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          d.longTasks.push([Math.round(e.startTime), Math.round(e.duration)]);
      }).observe({ type: 'longtask', buffered: true });
    } catch {
      // No long task timing in this browser: the diagnostics just stay empty.
    }
  });
  await page.addInitScript(() => {
    const w = window as unknown as { gpuContexts: string[] };
    w.gpuContexts = [];
    // Counts the GPU contexts the page makes (one per canvas): the original method is taken from
    // its descriptor and called with the canvas as `this`.
    const get = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')!.value as (
      this: HTMLCanvasElement,
      ...a: unknown[]
    ) => unknown;
    let next = 0;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      const ctx = get.call(this, type, ...rest);
      if (ctx && type !== '2d' && !w.gpuContexts.includes(type + '#' + (this.dataset.n ??= String(next++))))
        w.gpuContexts.push(type + '#' + this.dataset.n);
      return ctx;
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto(`element.html${q}`);
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
  await expect
    .poll(() => page.evaluate(() => window.elementStats().ready), { timeout: 150_000 })
    .toBeGreaterThanOrEqual(4);
  const s = await page.evaluate(() => window.elementStats());
  expect(s.elements).toBe(40);
  expect(s.errors).toEqual([]);
  // Built lazily: the planets far below the screen are not built yet.
  expect(s.rendererUsers).toBeLessThan(40);
  expect(s.loop.live).toBeLessThanOrEqual(6);
  expect(await page.evaluate(() => (window as unknown as { gpuContexts: string[] }).gpuContexts.length)).toBe(
    1,
  );

  // The first planet has drawn something (not an empty canvas).
  const first = page.locator('planedaro-planet').first();
  await expect
    .poll(() => first.evaluate((el) => (el as unknown as { built: unknown }).built !== null), {
      timeout: 150_000,
    })
    .toBe(true);
  await expect(first).toHaveAttribute('aria-label', /.+/);
  const lit = await first.evaluate((el) => {
    const c = el.shadowRoot!.querySelector('canvas')!;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! + d[i + 1]! + d[i + 2]! > 90) n++;
    return n / (d.length / 4);
  });
  expect(lit).toBeGreaterThan(0.05);

  // Keyboard poke and the poke event.
  // The listener is in place before the key is pressed (an un-awaited evaluate would race it).
  await first.evaluate((el) => {
    const w = window as unknown as { pokeLength: number };
    w.pokeLength = -1;
    el.addEventListener(
      'poke',
      (e) => (w.pokeLength = (e as CustomEvent<{ length: number }>).detail.length),
      { once: true },
    );
  });
  await first.focus();
  await page.keyboard.press('Enter');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pokeLength: number }).pokeLength))
    .toBeGreaterThan(0);

  // A bad code: a "failed" event and a message, the rest of the page goes on.
  const failed = await page.evaluate(
    () =>
      new Promise<string>((ok) => {
        const el = document.createElement('planedaro-planet');
        el.addEventListener('failed', (e) => ok((e as CustomEvent<{ message: string }>).detail.message), {
          once: true,
        });
        el.setAttribute('code', 'p2.not-a-planet');
        document.body.prepend(el);
      }),
  );
  expect(failed).toMatch(/no planet/);

  // Removing every element releases the shared renderer and stops the loop.
  // Diagnostics only: a CPU profile of the seconds after the removal (Chromium), printed on failure.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  await cdp.send('Profiler.start');
  const removeStart = Date.now();
  const removedAt = await page.evaluate(() => {
    document.querySelectorAll('planedaro-planet').forEach((el) => el.remove());
    return performance.now();
  });
  const removeMs = Date.now() - removeStart;
  try {
    await expect.poll(() => page.evaluate(() => window.elementStats().rendererUsers)).toBe(0);
    await expect.poll(() => page.evaluate(() => window.elementStats().loop.views)).toBe(0);
    await cdp.send('Profiler.stop').catch(() => undefined);
  } catch (err) {
    const top = await Promise.race([
      cdp.send('Profiler.stop').then(({ profile }) => topFunctions(profile)),
      new Promise((ok) => setTimeout(() => ok('no profile within 15 s'), 15_000)),
    ]).catch((e: unknown) => String(e));
    console.log('element profile (ms, function url:line:col):', JSON.stringify(top));
    // Diagnostics only: what the page did around the removal, then the same failure.
    const late = await Promise.race([
      page.evaluate(
        (at) => ({
          sinceRemovalMs: Math.round(performance.now() - at),
          stats: window.elementStats(),
          longTasks: (window as unknown as { longTasks: number[][] }).longTasks
            .filter(([start, length]) => start! + length! > at - 10_000)
            .map(([start, length]) => [Math.round(start! - at), length]),
        }),
        removedAt,
      ),
      new Promise((ok) => setTimeout(() => ok('the page did not answer within 15 s'), 15_000)),
    ]);
    console.log(
      'element diagnostics:',
      JSON.stringify({ removeMs, late, pageErrors: pageErrors.slice(-10) }),
    );
    throw err;
  }
});

/** Diagnostics only: the functions that took the most time in a CPU profile (self and total). */
function topFunctions(profile: {
  nodes: {
    id: number;
    callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number };
    children?: number[];
  }[];
  samples?: number[];
  timeDeltas?: number[];
}) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const name = (id: number) => {
    const f = byId.get(id)!.callFrame;
    return `${f.functionName || '(anonymous)'} ${f.url.split('/').pop()}:${f.lineNumber}:${f.columnNumber}`;
  };
  const self = new Map<string, number>();
  const total = new Map<string, number>();
  const samples = profile.samples ?? [];
  const deltas = profile.timeDeltas ?? [];
  samples.forEach((id, i) => {
    const ms = (deltas[i] ?? 0) / 1000;
    self.set(name(id), (self.get(name(id)) ?? 0) + ms);
    const seen = new Set<string>();
    for (let at: number | undefined = id; at !== undefined; at = parent.get(at)) {
      const k = name(at);
      if (seen.has(k)) continue;
      seen.add(k);
      total.set(k, (total.get(k) ?? 0) + ms);
    }
  });
  return { self: best(self, 12), total: best(total, 25) };
}

/** The `n` largest entries of a time map, as "ms name" lines. */
function best(m: Map<string, number>, n: number): string[] {
  return [...m]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k, v]) => `${Math.round(v)} ${k}`);
}
