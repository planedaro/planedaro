import { defineConfig } from '@playwright/test';

const realGpu = Boolean(process.env.PLANEDARO_REAL_GPU);
// Without a real GPU (CI, cloud), force software rendering so WebGL 2 works headless.
const gpuFlags = realGpu
  ? ['--enable-unsafe-webgpu']
  : ['--enable-unsafe-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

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
  projects: [
    { name: 'webgpu', use: { browserName: 'chromium' } },
    { name: 'webgl2-fallback', use: { browserName: 'chromium' }, metadata: { query: '?webgl' } },
  ],
  webServer: {
    command: 'pnpm build && pnpm preview',
    url: 'http://localhost:4173/',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
