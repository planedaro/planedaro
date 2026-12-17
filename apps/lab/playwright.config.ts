import { defineConfig } from '@playwright/test';

const realGpu = Boolean(process.env.PLANEDARO_REAL_GPU);
// Firefox and WebKit (Safari's engine) run the determinism checks only (recipes and textures): no GPU. Set
// PLANEDARO_ALL_BROWSERS=1 after `playwright install firefox webkit` (CI does both).
const allBrowsers = Boolean(process.env.PLANEDARO_ALL_BROWSERS);
// Screenshot tests of the golden planets (K6a). Reference images are made on Linux in CI, so they
// run only where PLANEDARO_VISUAL=1 (CI sets it); `pnpm e2e` on another machine skips them.
const visual = Boolean(process.env.PLANEDARO_VISUAL);
// Without a real GPU (CI, cloud), force software rendering so WebGL 2 works headless.
const gpuFlags = realGpu
  ? ['--enable-unsafe-webgpu']
  : ['--enable-unsafe-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

// Tests with @timing in their title check time budgets (frame time, pick time). A budget is only
// fair when nothing else runs on the machine, so `pnpm e2e` runs them last, one at a time, after
// the rest (`--grep-invert @timing`, then `--grep @timing --workers=1`). The budgets are the same.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/',
    trace: 'off',
    headless: !realGpu,
    launchOptions: {
      args: gpuFlags,
      // Use a preinstalled Chromium when one is provided (for example in CI images).
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    },
  },
  // Reference images live next to the spec, named after the test and the platform.
  snapshotPathTemplate: '{testDir}/{testFileName}-snapshots/{arg}-{platform}{ext}',
  projects: [
    { name: 'webgpu', use: { browserName: 'chromium' }, testIgnore: 'visual.spec.ts' },
    {
      name: 'webgl2-fallback',
      use: { browserName: 'chromium' },
      metadata: { query: '?webgl' },
      testIgnore: 'visual.spec.ts',
      // Without a GPU the CPU draws every frame (about 0.4 s each), and shared CI machines vary
      // 3-4x from run to run: the checks are the same, only the time budget fits the machine.
      ...(realGpu ? {} : { timeout: 180_000 }),
    },
    ...(visual
      ? [
          {
            name: 'visual',
            testMatch: 'visual.spec.ts',
            use: { browserName: 'chromium' as const, deviceScaleFactor: 1 },
          },
        ]
      : []),
    ...(allBrowsers
      ? [
          {
            name: 'firefox',
            testMatch: /fingerprint\.spec\.ts$/,
            use: { browserName: 'firefox' as const, launchOptions: {} },
          },
          {
            name: 'webkit',
            testMatch: /fingerprint\.spec\.ts$/,
            use: { browserName: 'webkit' as const, launchOptions: {} },
          },
        ]
      : []),
  ],
  webServer: {
    command: 'pnpm build && pnpm preview',
    url: 'http://localhost:4173/',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
