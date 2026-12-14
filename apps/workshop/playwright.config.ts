import { defineConfig } from '@playwright/test';

const realGpu = Boolean(process.env.PLANEDARO_REAL_GPU);
// Without a real GPU (CI, cloud), force software rendering so WebGL 2 works headless.
const gpuFlags = realGpu
  ? ['--enable-unsafe-webgpu']
  : ['--enable-unsafe-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

/**
 * The workshop's browser tests. They run on the WebGL 2 path (`?webgl`), the one every machine
 * has; the kit's own e2e (apps/lab) covers WebGPU. Port 4174, so the lab (4173) can run beside it.
 */
export default defineConfig({
  testDir: 'e2e',
  // Without a GPU the CPU draws every frame; building a planet takes seconds, not milliseconds.
  timeout: realGpu ? 60_000 : 180_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4174/',
    trace: 'off',
    headless: !realGpu,
    browserName: 'chromium',
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
    launchOptions: {
      args: gpuFlags,
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    },
  },
  projects: [{ name: 'webgl2-fallback' }],
  webServer: {
    command: 'pnpm build && pnpm preview',
    url: 'http://localhost:4174/',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
