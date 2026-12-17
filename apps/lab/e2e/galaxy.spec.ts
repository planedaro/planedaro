import { expect, test, type CDPSession, type Page } from '@playwright/test';

/**
 * K9: a galaxy of 100 planets. Budgets from the plan ("100 planets smooth on a mid phone"):
 *   overview  all planets far, ≤ 50 draw calls, JS frame ≤ 16 ms with the CPU slowed 4×
 *             (Chrome's own throttling, the usual stand-in for a mid phone)
 *   close up  ≤ 3 full planets, ≤ 450 draw calls
 *   memory    flying to ten planets and back twice does not grow the GPU objects
 * Plus the keyboard, poking, the idle frame loop and `<planedaro-galaxy>` from a code.
 */

const stats = (page: Page) => page.evaluate(() => window.galaxyStats());

/**
 * Median JS time of `n` frames drawn back to back (view.frame() = update + render call). The clock
 * moves 1/60 s per frame, so planets, the centre and the dust really move (a paused galaxy would
 * skip work and measure too little).
 */
const frameMedian = (page: Page, n: number) =>
  page.evaluate((count) => {
    const t: number[] = [];
    const t0 = window.galaxyView.time;
    for (let i = 0; i < count; i++) {
      window.galaxyView.seek(t0 + (i + 1) / 60);
      window.galaxyView.frame();
      t.push(window.galaxyView.stats().frameMs);
    }
    t.sort((a, b) => a - b);
    return t[Math.floor(t.length / 2)]!;
  }, n);

/**
 * Diagnostics: stops the CPU profile and lists the 12 functions with the most self time
 * (`name url:line ms`), or why it could not.
 */
async function topSelfTime(cdp: CDPSession): Promise<string> {
  try {
    const stop = cdp.send('Profiler.stop');
    const late = new Promise<never>((_, no) => setTimeout(() => no(new Error('stop timed out')), 20_000));
    const { profile } = await Promise.race([stop, late]);
    const self = new Map<number, number>();
    const dt = profile.timeDeltas ?? [];
    (profile.samples ?? []).forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (dt[i] ?? 0)));
    const total = new Map<string, number>();
    for (const n of profile.nodes) {
      const f = n.callFrame;
      const key = `${f.functionName || '(anonymous)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`;
      total.set(key, (total.get(key) ?? 0) + (self.get(n.id) ?? 0) / 1000);
    }
    const span = (profile.endTime - profile.startTime) / 1000;
    const top = [...total].sort((x, y) => y[1] - x[1]).slice(0, 12);
    return `${span.toFixed(0)} ms: ${top.map(([k, ms]) => `${k} ${ms.toFixed(0)}`).join(' | ')}`;
  } catch (e) {
    return `unavailable (${(e as Error).message})`;
  }
}

/**
 * Waits until the GPU has finished everything the page sent it so far and returns how long that
 * took (ms), or -1 when there is no WebGL2 context to ask (the WebGPU project). A fence is put at
 * the end of the GPU queue and its status is read between tasks, so the page stays free meanwhile
 * and no renderer state is touched. Gives up after 60 s (returns the time waited, the test goes on).
 */
const gpuDrain = (page: Page) =>
  page.evaluate(async () => {
    const gl = document.querySelector<HTMLCanvasElement>('#sky canvas')?.getContext('webgl2');
    if (!gl) return -1;
    const t0 = performance.now();
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return -1;
    gl.flush();
    while (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - t0 < 60_000) {
      await new Promise((res) => setTimeout(res, 20));
    }
    gl.deleteSync(fence);
    return performance.now() - t0;
  });

/** Waits until the focused planet is built and nothing is queued. */
const settle = (page: Page) =>
  expect
    .poll(
      async () => {
        const s = await stats(page);
        return s.lods.focus === 1 && s.queued === 0 && s.built > 0;
      },
      { timeout: 150_000, intervals: [500] },
    )
    .toBe(true);

test('galaxy: 100 planets, four levels, budgets, keys, element @timing', async ({ page }, info) => {
  const q = (info.project.metadata as { query?: string }).query ?? '';
  test.skip(q === '' && !process.env.PLANEDARO_REAL_GPU, 'WebGPU project needs a real GPU');
  await page.setViewportSize({ width: 1000, height: 760 });
  await page.goto(`galaxy.html${q ? `${q}&` : '?'}n=100&still`);
  await expect
    .poll(() => page.evaluate(() => window.galaxyStats?.().ready ?? false), { timeout: 60_000 })
    .toBe(true);

  // --- overview
  // Paused galaxy: it draws its first frames, then rests (render on demand). Draw one more to read.
  await expect.poll(async () => (await stats(page)).frames, { timeout: 30_000 }).toBeGreaterThan(0);
  await page.evaluate(() => window.galaxyView.frame());
  let s = await stats(page);
  expect(s.planets).toBe(100);
  expect(s.lods).toEqual({ far: 100, mid: 0, near: 0, focus: 0 });
  expect(s.drawCalls).toBeGreaterThan(5);
  expect(s.drawCalls).toBeLessThanOrEqual(50);
  const baseline = s.memory;

  const cdp = await page.context().newCDPSession(page);
  // Diagnostics only: in CI the page sometimes stops answering for 10 s+ right after the frames
  // below. A CPU profile from here to the end of the idle check shows what the page is busy with.
  const before = await page.evaluate(() => {
    const st = window.galaxyStats();
    return { running: st.running, frames: st.frames, drawCalls: st.drawCalls };
  });
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  await cdp.send('Profiler.start');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const overviewMs = await frameMedian(page, 30);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log(`overview frame (4x CPU): ${overviewMs.toFixed(2)} ms, ${s.drawCalls} calls`);
  expect(overviewMs).toBeLessThanOrEqual(16);
  // The 30 frames above are handed to the GPU faster than a CI machine without one (a software
  // GPU) can draw them. The page then waits for that queue at its next GPU call: in CI on
  // 2026-12-16 that was 9 to 15 s of native time with the loop already stopped, so the idle check
  // below timed out. Let the GPU catch up first and print how long it took. With a real GPU this is
  // a few ms. The idle check itself is unchanged.
  const drainMs = await gpuDrain(page);
  console.log(`gpu queue after the frames: ${drainMs.toFixed(0)} ms`);

  // Idle: clock paused, camera at rest → the frame loop stops by itself.
  // Diagnostics only (CI failed here once, 2026-12-15, not reproducible in the cloud): every poll
  // records what the loop was doing, printed as one line whether the check passes or not. Rising
  // `frames` = the loop keeps drawing; flat `frames` while running = a frame is scheduled but never
  // delivered. `raf` = a fresh requestAnimationFrame fired within 1 s (the browser still paints).
  const idle: string[] = [];
  const idleStart = Date.now();
  try {
    await expect
      .poll(
        async () => {
          const d = await page.evaluate(async () => {
            const st = window.galaxyStats();
            const raf = await Promise.race([
              new Promise<boolean>((res) => requestAnimationFrame(() => res(true))),
              new Promise<boolean>((res) => setTimeout(() => res(false), 1000)),
            ]);
            return {
              running: st.running,
              frames: st.frames,
              frameMs: Math.round(st.frameMs),
              queued: st.queued,
              mids: st.mids,
              lods: st.lods,
              visible: document.visibilityState,
              raf,
            };
          });
          idle.push(`${Date.now() - idleStart}ms ${JSON.stringify(d)}`);
          return d.running;
        },
        { timeout: 10_000 },
      )
      .toBe(false);
  } finally {
    console.log(`galaxy idle diagnostics: before ${JSON.stringify(before)} | ${idle.join(' | ')}`);
    console.log(`galaxy idle profile: ${await topSelfTime(cdp)}`);
  }

  // --- close up
  await page.evaluate(() => window.galaxyView.focus(0));
  await settle(page);
  await page.waitForTimeout(1500);
  s = await stats(page);
  expect(s.lods.focus).toBe(1);
  expect(s.lods.near + s.lods.focus).toBeLessThanOrEqual(3);
  expect(s.drawCalls).toBeLessThanOrEqual(450);
  console.log(`close up: ${s.drawCalls} calls, ${s.triangles} triangles, lods ${JSON.stringify(s.lods)}`);

  // Poking the focused planet plays its show (or the centre's when the planet has none).
  const len = await page.evaluate(() => window.galaxyView.poke());
  expect(len).toBeGreaterThan(0);
  expect((await stats(page)).pokes.at(-1)).toBeGreaterThanOrEqual(-1);

  // --- memory: fly to ten planets and back. Caches stay inside their limits. Released, the GPU
  // holds what it held before, plus the few things made once and shared for good (the hull sphere
  // of the middle level, a planet texture cached by the kit). So: tour, release, count; tour again,
  // release, and the count must be exactly the same. One leaked texture per tour would show.
  const tour = async () => {
    for (const i of [5, 17, 33, 48, 60, 71, 80, 88, 94, 99]) {
      await page.evaluate((k) => window.galaxyView.focus(k), i);
      await settle(page);
    }
    await page.evaluate(() => window.galaxyView.focus(-1));
    await expect.poll(async () => (await stats(page)).lods.far, { timeout: 30_000 }).toBe(100);
    await page.evaluate(() => window.galaxyView.frame());
    const full = await stats(page);
    expect(full.built).toBeLessThanOrEqual(6);
    expect(full.mids).toBeLessThanOrEqual(64);
    // Released, and whatever was still being built when it was asked has let go too.
    await page.evaluate(async () => {
      await window.galaxyView.releaseCaches();
      window.galaxyView.frame();
    });
    const released = await stats(page);
    expect(released.built).toBe(0);
    expect(released.mids).toBe(0);
    return { full: full.memory, released: released.memory };
  };
  const one = await tour();
  const two = await tour();
  console.log(
    `memory: start ${JSON.stringify(baseline)}, tour 1 ${JSON.stringify(one)}, tour 2 ${JSON.stringify(two)}`,
  );
  expect(two.released).toEqual(one.released);
  // "Made once and shared" is a handful, not a planet's worth.
  expect(one.released.textures - baseline.textures).toBeLessThanOrEqual(4);
  expect(one.released.geometries - baseline.geometries).toBeLessThanOrEqual(4);

  // --- keyboard: Tab steps to the first planet, Escape goes back, Enter pokes the centre.
  await page.locator('#sky canvas').focus();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => window.galaxyView.focused)).toBe(0);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.galaxyView.focused)).toBe(-1);
  await page.keyboard.press('Enter');
  expect((await stats(page)).pokes.at(-1)).toBe(-1);

  // --- <planedaro-galaxy> from a share code: a "ready" event with the planet count.
  const ready = await page.evaluate(async () => {
    const code = await window.galaxyCode();
    return new Promise<{ name: string; planets: number }>((ok, fail) => {
      const el = document.createElement('planedaro-galaxy');
      el.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:240px';
      el.setAttribute('code', code);
      el.setAttribute('still', '');
      el.addEventListener('ready', (e) => ok((e as CustomEvent<{ name: string; planets: number }>).detail), {
        once: true,
      });
      el.addEventListener(
        'failed',
        (e) => fail(new Error((e as CustomEvent<{ message: string }>).detail.message)),
        { once: true },
      );
      document.body.append(el);
    });
  });
  expect(ready.planets).toBe(100);

  // A bad code fails politely.
  const failed = await page.evaluate(
    () =>
      new Promise<string>((ok) => {
        const el = document.createElement('planedaro-galaxy');
        el.addEventListener('failed', (e) => ok((e as CustomEvent<{ message: string }>).detail.message), {
          once: true,
        });
        el.setAttribute('code', 'g1.not-a-galaxy');
        document.body.append(el);
      }),
  );
  expect(failed).toMatch(/no galaxy/);
});
